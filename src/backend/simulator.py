"""Dataset-backed CAN traffic simulator for REST and WebSocket streaming."""

from __future__ import annotations

import asyncio
import csv
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Any

from src.ml.train_baseline import ATTACK_FILES, parse_normal_line


DATASET_DIR = Path("archive")

STREAM_FILES = {
    "normal": ("normal_run_data.txt", "Normal"),
    "dos": ("DoS_dataset.csv", "DoS"),
    "fuzzy": ("Fuzzy_dataset.csv", "Fuzzy"),
    "rpm": ("RPM_dataset.csv", "RPM Spoofing"),
    "gear": ("gear_dataset.csv", "Gear Spoofing"),
}

ATTACK_WARMUP_FRAMES = 3

DEMO_PAYLOADS = {
    "Normal": ["00", "12", "00", "00", "00", "00", "00", "00"],
    "DoS": ["FF", "FF", "FF", "FF", "00", "00", "00", "00"],
    "Fuzzy": ["A1", "3C", "7F", "22", "9B", "04", "D0", "11"],
    "RPM Spoofing": ["02", "10", "7D", "00", "00", "00", "00", "00"],
    "Gear Spoofing": ["04", "02", "00", "00", "00", "00", "00", "00"],
}


def _csv_row_to_frame(row: list[str], fallback_attack_label: str, sequence: int) -> dict[str, Any] | None:
    values = [value.strip() for value in row if value and value.strip()]
    if len(values) < 4:
        return None

    payload = values[3:-1][:8]
    flag = values[-1].upper()
    label = fallback_attack_label if flag == "T" else "Normal"

    frame: dict[str, Any] = {
        "sequence": sequence,
        "timestamp": values[0],
        "can_id": values[1],
        "dlc": values[2],
        "flag": flag,
        "source_label": label,
    }
    for idx in range(8):
        frame[f"data_{idx}"] = payload[idx] if idx < len(payload) else "00"
    frame["payload"] = [frame[f"data_{idx}"] for idx in range(8)]
    return frame


def _iter_csv_frames(
    path: Path,
    attack_label: str,
    limit: int | None,
    prioritize_attacks: bool = False,
) -> Iterator[dict[str, Any]]:
    with path.open("r", encoding="utf-8", errors="ignore", newline="") as handle:
        reader = csv.reader(handle)
        yielded = 0
        warmup: list[dict[str, Any]] = []
        for sequence, row in enumerate(reader, start=1):
            frame = _csv_row_to_frame(row, attack_label, sequence)
            if frame is None:
                continue

            if prioritize_attacks and frame["source_label"] == "Normal":
                if len(warmup) < ATTACK_WARMUP_FRAMES:
                    warmup.append(frame)
                continue

            if prioritize_attacks and warmup:
                for warmup_frame in warmup:
                    yield warmup_frame
                    yielded += 1
                    if limit is not None and yielded >= limit:
                        return
                warmup = []

            yield frame
            yielded += 1
            if limit is not None and yielded >= limit:
                break


def _iter_normal_frames(path: Path, limit: int | None) -> Iterator[dict[str, Any]]:
    with path.open("r", encoding="utf-8", errors="ignore") as handle:
        yielded = 0
        for sequence, line in enumerate(handle, start=1):
            parsed = parse_normal_line(line)
            if parsed is None:
                continue
            frame = {
                **parsed,
                "sequence": sequence,
                "flag": "R",
                "source_label": "Normal",
            }
            frame["payload"] = [frame[f"data_{idx}"] for idx in range(8)]
            yield frame
            yielded += 1
            if limit is not None and yielded >= limit:
                break


def _iter_demo_frames(label: str, limit: int | None) -> Iterator[dict[str, Any]]:
    """Fallback stream for hosted demos when large local datasets are absent."""

    total = limit or 200
    payload = DEMO_PAYLOADS.get(label, DEMO_PAYLOADS["Normal"])
    can_id_by_label = {
        "Normal": "120",
        "DoS": "000",
        "Fuzzy": "7DF",
        "RPM Spoofing": "316",
        "Gear Spoofing": "43F",
    }
    for sequence in range(1, total + 1):
        source_label = "Normal" if label == "Normal" or sequence <= ATTACK_WARMUP_FRAMES else label
        frame_payload = DEMO_PAYLOADS.get(source_label, payload)
        frame = {
            "sequence": sequence,
            "timestamp": str(sequence / 1000),
            "can_id": can_id_by_label.get(source_label, "7DF"),
            "dlc": "8",
            "flag": "R" if source_label == "Normal" else "T",
            "source_label": source_label,
            "payload": frame_payload,
        }
        for idx in range(8):
            frame[f"data_{idx}"] = frame_payload[idx]
        yield frame


def iter_frames(scenario: str, limit: int | None = None) -> Iterator[dict[str, Any]]:
    scenario_key = scenario.lower()
    if scenario_key == "mixed":
        ordered_scenarios = ["dos", "fuzzy", "rpm", "gear", "normal"]
        per_file_limit = None if limit is None else max(1, limit // len(ordered_scenarios))
        for child_scenario in ordered_scenarios:
            yield from iter_frames(child_scenario, per_file_limit)
        return

    if scenario_key not in STREAM_FILES:
        valid = ", ".join(sorted([*STREAM_FILES.keys(), "mixed"]))
        raise ValueError(f"Unknown scenario '{scenario}'. Valid scenarios: {valid}")

    filename, label = STREAM_FILES[scenario_key]
    path = DATASET_DIR / filename
    if not path.exists():
        yield from _iter_demo_frames(label, limit)
        return

    if filename.endswith(".txt"):
        yield from _iter_normal_frames(path, limit)
    else:
        attack_label = ATTACK_FILES.get(filename, label)
        yield from _iter_csv_frames(path, attack_label, limit, prioritize_attacks=True)


async def stream_frames(
    scenario: str,
    speed: float,
    limit: int | None = None,
) -> AsyncIterator[dict[str, Any]]:
    delay = 1.0 / max(speed, 1.0)
    for frame in iter_frames(scenario, limit):
        yield frame
        await asyncio.sleep(delay)
