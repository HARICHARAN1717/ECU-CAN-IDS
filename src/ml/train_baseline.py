"""Phase 1: train a baseline CAN-bus attack classifier.

Expected Kaggle Car Hacking Dataset files:
  archive/DoS_dataset.csv
  archive/Fuzzy_dataset.csv
  archive/RPM_dataset.csv
  archive/gear_dataset.csv
  archive/normal_run_data.txt
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from src.ml.attack_mapping import ATTACK_RESPONSE_MAP, response_for_attack


CSV_COLUMNS = [
    "timestamp",
    "can_id",
    "dlc",
    "data_0",
    "data_1",
    "data_2",
    "data_3",
    "data_4",
    "data_5",
    "data_6",
    "data_7",
    "flag",
]

ATTACK_FILES = {
    "DoS_dataset.csv": "DoS",
    "Fuzzy_dataset.csv": "Fuzzy",
    "RPM_dataset.csv": "RPM Spoofing",
    "gear_dataset.csv": "Gear Spoofing",
}

NORMAL_PATTERN = re.compile(
    r"Timestamp:\s+(?P<timestamp>\d+\.\d+)\s+"
    r"ID:\s+(?P<can_id>[0-9a-fA-F]+)\s+\S+\s+"
    r"DLC:\s+(?P<dlc>\d+)\s+"
    r"(?P<payload>(?:[0-9a-fA-F]{2}\s*){0,8})"
)

FEATURE_COLUMNS = [
    "can_id_dec",
    "dlc",
    "data_0",
    "data_1",
    "data_2",
    "data_3",
    "data_4",
    "data_5",
    "data_6",
    "data_7",
    "payload_sum",
    "payload_mean",
    "payload_std",
    "payload_nonzero_count",
]


def hex_to_int(value: object) -> int:
    if pd.isna(value):
        return 0
    text = str(value).strip()
    if not text:
        return 0
    try:
        return int(text, 16)
    except ValueError:
        return 0


def normalize_can_csv_row(row: pd.Series) -> dict[str, object]:
    """Normalize Kaggle CSV rows where DLC controls how many payload bytes exist."""
    values = [str(value).strip() for value in row.tolist() if not pd.isna(value) and str(value).strip()]
    if len(values) < 4:
        raise ValueError("CAN CSV row has too few fields")

    payload = values[3:-1][:8]
    normalized: dict[str, object] = {
        "timestamp": values[0],
        "can_id": values[1],
        "dlc": values[2],
        "flag": values[-1],
    }
    for idx in range(8):
        normalized[f"data_{idx}"] = payload[idx] if idx < len(payload) else "00"
    return normalized


def build_features(frames: pd.DataFrame) -> pd.DataFrame:
    """Convert raw CAN fields into numeric ML features."""
    feature_frame = pd.DataFrame(index=frames.index)
    feature_frame["can_id_dec"] = frames["can_id"].apply(hex_to_int)
    feature_frame["dlc"] = pd.to_numeric(frames["dlc"], errors="coerce").fillna(0).astype(int)

    payload_cols = [f"data_{idx}" for idx in range(8)]
    for col in payload_cols:
        feature_frame[col] = frames[col].apply(hex_to_int) if col in frames else 0

    payload = feature_frame[payload_cols].to_numpy(dtype=np.float32)
    feature_frame["payload_sum"] = payload.sum(axis=1)
    feature_frame["payload_mean"] = payload.mean(axis=1)
    feature_frame["payload_std"] = payload.std(axis=1)
    feature_frame["payload_nonzero_count"] = (payload > 0).sum(axis=1)
    return feature_frame[FEATURE_COLUMNS]


def normalize_attack_chunk(chunk: pd.DataFrame, attack_label: str) -> tuple[pd.DataFrame, pd.Series]:
    chunk = pd.DataFrame(
        [normalize_can_csv_row(row) for _, row in chunk.iterrows()],
        columns=CSV_COLUMNS,
    )
    chunk["flag"] = chunk["flag"].astype(str).str.strip().str.upper()
    labels = np.where(chunk["flag"] == "T", attack_label, "Normal")
    return build_features(chunk), pd.Series(labels, index=chunk.index, name="label")


def load_attack_csv(
    path: Path,
    attack_label: str,
    chunksize: int,
    max_rows_per_label: int,
) -> tuple[pd.DataFrame, pd.Series]:
    samples: dict[str, list[pd.DataFrame]] = {"Normal": [], attack_label: []}
    counts = {"Normal": 0, attack_label: 0}

    for chunk in pd.read_csv(path, names=CSV_COLUMNS, chunksize=chunksize, dtype=str):
        features, labels = normalize_attack_chunk(chunk, attack_label)
        for label in ("Normal", attack_label):
            remaining = max_rows_per_label - counts[label]
            if remaining <= 0:
                continue
            label_features = features.loc[labels == label].head(remaining)
            if not label_features.empty:
                samples[label].append(label_features)
                counts[label] += len(label_features)
        if all(count >= max_rows_per_label for count in counts.values()):
            break

    frames = [frame for label_frames in samples.values() for frame in label_frames]
    if not frames:
        raise ValueError(f"No usable rows were loaded from {path}")

    x_part = pd.concat(frames, ignore_index=True)
    y_values: list[str] = []
    for label, label_frames in samples.items():
        y_values.extend([label] * sum(len(frame) for frame in label_frames))
    return x_part, pd.Series(y_values, name="label")


def parse_normal_line(line: str) -> dict[str, object] | None:
    match = NORMAL_PATTERN.search(line)
    if not match:
        return None

    payload = match.group("payload").split()
    row: dict[str, object] = {
        "timestamp": match.group("timestamp"),
        "can_id": match.group("can_id"),
        "dlc": match.group("dlc"),
    }
    for idx in range(8):
        row[f"data_{idx}"] = payload[idx] if idx < len(payload) else "00"
    return row


def load_normal_txt(path: Path, max_rows: int) -> tuple[pd.DataFrame, pd.Series]:
    rows = []
    with path.open("r", encoding="utf-8", errors="ignore") as handle:
        for line in handle:
            parsed = parse_normal_line(line)
            if parsed is None:
                continue
            rows.append(parsed)
            if len(rows) >= max_rows:
                break

    if not rows:
        raise ValueError(f"No usable normal CAN rows were loaded from {path}")

    features = build_features(pd.DataFrame(rows))
    labels = pd.Series(["Normal"] * len(features), name="label")
    return features, labels


def load_dataset(dataset_dir: Path, chunksize: int, max_rows_per_label: int) -> tuple[pd.DataFrame, pd.Series]:
    feature_parts: list[pd.DataFrame] = []
    label_parts: list[pd.Series] = []

    normal_path = dataset_dir / "normal_run_data.txt"
    if normal_path.exists():
        normal_features, normal_labels = load_normal_txt(normal_path, max_rows_per_label)
        feature_parts.append(normal_features)
        label_parts.append(normal_labels)

    for filename, attack_label in ATTACK_FILES.items():
        path = dataset_dir / filename
        if not path.exists():
            raise FileNotFoundError(f"Missing required dataset file: {path}")
        features, labels = load_attack_csv(path, attack_label, chunksize, max_rows_per_label)
        feature_parts.append(features)
        label_parts.append(labels)

    x_all = pd.concat(feature_parts, ignore_index=True)
    y_all = pd.concat(label_parts, ignore_index=True)
    return x_all, y_all


def train_model(x_data: pd.DataFrame, y_data: pd.Series, seed: int) -> tuple[Pipeline, dict[str, object]]:
    x_train, x_test, y_train, y_test = train_test_split(
        x_data,
        y_data,
        test_size=0.2,
        random_state=seed,
        stratify=y_data,
    )

    model = Pipeline(
        steps=[
            ("scaler", StandardScaler()),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=160,
                    max_depth=None,
                    min_samples_leaf=2,
                    class_weight="balanced_subsample",
                    n_jobs=-1,
                    random_state=seed,
                ),
            ),
        ]
    )
    model.fit(x_train, y_train)
    predictions = model.predict(x_test)

    labels = sorted(y_data.unique())
    metrics = {
        "class_distribution": y_data.value_counts().sort_index().to_dict(),
        "feature_columns": FEATURE_COLUMNS,
        "classification_report": classification_report(
            y_test,
            predictions,
            labels=labels,
            output_dict=True,
            zero_division=0,
        ),
        "confusion_matrix": {
            "labels": labels,
            "matrix": confusion_matrix(y_test, predictions, labels=labels).tolist(),
        },
    }
    return model, metrics


def save_outputs(model: Pipeline, metrics: dict[str, object], model_path: Path, metrics_path: Path) -> None:
    model_path.parent.mkdir(parents=True, exist_ok=True)
    metrics_path.parent.mkdir(parents=True, exist_ok=True)

    bundle = {
        "model": model,
        "feature_columns": FEATURE_COLUMNS,
        "attack_response_map": ATTACK_RESPONSE_MAP,
        "response_for_attack": response_for_attack,
    }
    joblib.dump(bundle, model_path)
    metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train Phase 1 CAN IDS baseline model.")
    parser.add_argument("--dataset-dir", type=Path, default=Path("archive"))
    parser.add_argument("--model-path", type=Path, default=Path("models/can_ids_random_forest.joblib"))
    parser.add_argument("--metrics-path", type=Path, default=Path("reports/phase1_metrics.json"))
    parser.add_argument("--chunksize", type=int, default=100_000)
    parser.add_argument(
        "--max-rows-per-label",
        type=int,
        default=50_000,
        help="Caps rows per class while prototyping. Increase for stronger training.",
    )
    parser.add_argument("--seed", type=int, default=42)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    x_data, y_data = load_dataset(args.dataset_dir, args.chunksize, args.max_rows_per_label)
    model, metrics = train_model(x_data, y_data, args.seed)
    save_outputs(model, metrics, args.model_path, args.metrics_path)

    report = metrics["classification_report"]
    print("Phase 1 training complete")
    print(f"Rows loaded: {len(x_data):,}")
    print(f"Class distribution: {metrics['class_distribution']}")
    print(f"Accuracy: {report['accuracy']:.4f}")
    print(f"Model saved to: {args.model_path}")
    print(f"Metrics saved to: {args.metrics_path}")
    print("Mitigation example for RPM Spoofing:")
    print(response_for_attack("RPM Spoofing"))


if __name__ == "__main__":
    main()
