"""SQLite persistence for detected CAN intrusion events."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator


DB_PATH = Path("data/can_ids_events.db")


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    try:
        yield connection
        connection.commit()
    finally:
        connection.close()


def init_db() -> None:
    with _connect() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS attack_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                detected_at TEXT NOT NULL,
                dataset_timestamp TEXT,
                scenario TEXT NOT NULL,
                sequence INTEGER,
                can_id TEXT NOT NULL,
                dlc TEXT,
                payload TEXT NOT NULL,
                source_label TEXT,
                prediction TEXT NOT NULL,
                confidence REAL DEFAULT 0,
                confidence_margin REAL DEFAULT 0,
                is_ambiguous INTEGER DEFAULT 0,
                class_probabilities TEXT DEFAULT '{}',
                affected_ecu TEXT NOT NULL,
                car_part TEXT NOT NULL,
                severity TEXT NOT NULL,
                mitigation TEXT NOT NULL
            )
            """
        )
        columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(attack_events)").fetchall()
        }
        if "confidence" not in columns:
            connection.execute("ALTER TABLE attack_events ADD COLUMN confidence REAL DEFAULT 0")
        if "confidence_margin" not in columns:
            connection.execute("ALTER TABLE attack_events ADD COLUMN confidence_margin REAL DEFAULT 0")
        if "is_ambiguous" not in columns:
            connection.execute("ALTER TABLE attack_events ADD COLUMN is_ambiguous INTEGER DEFAULT 0")
        if "class_probabilities" not in columns:
            connection.execute("ALTER TABLE attack_events ADD COLUMN class_probabilities TEXT DEFAULT '{}'")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_attack_events_detected_at ON attack_events(detected_at)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_attack_events_prediction ON attack_events(prediction)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_attack_events_ecu ON attack_events(affected_ecu)")


def log_attack_event(frame: dict[str, Any], analysis: dict[str, Any], scenario: str) -> dict[str, Any]:
    detected_at = datetime.now(timezone.utc).isoformat()
    payload = frame.get("payload", [])
    record = {
        "detected_at": detected_at,
        "dataset_timestamp": str(frame.get("timestamp", "")),
        "scenario": scenario,
        "sequence": int(frame.get("sequence", 0)),
        "can_id": str(frame.get("can_id", "")),
        "dlc": str(frame.get("dlc", "")),
        "payload": payload,
        "source_label": str(frame.get("source_label", "")),
        "prediction": str(analysis.get("prediction", "")),
        "confidence": float(analysis.get("confidence", 0.0)),
        "confidence_margin": float(analysis.get("confidence_margin", 0.0)),
        "is_ambiguous": bool(analysis.get("is_ambiguous", False)),
        "class_probabilities": analysis.get("class_probabilities", {}),
        "affected_ecu": str(analysis.get("affected_ecu", "")),
        "car_part": str(analysis.get("car_part", "")),
        "severity": str(analysis.get("severity", "")),
        "mitigation": str(analysis.get("mitigation", "")),
    }

    with _connect() as connection:
        cursor = connection.execute(
            """
            INSERT INTO attack_events (
                detected_at, dataset_timestamp, scenario, sequence, can_id, dlc, payload,
                source_label, prediction, confidence, confidence_margin, is_ambiguous,
                class_probabilities, affected_ecu, car_part, severity, mitigation
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["detected_at"],
                record["dataset_timestamp"],
                record["scenario"],
                record["sequence"],
                record["can_id"],
                record["dlc"],
                json.dumps(record["payload"]),
                record["source_label"],
                record["prediction"],
                record["confidence"],
                record["confidence_margin"],
                int(record["is_ambiguous"]),
                json.dumps(record["class_probabilities"]),
                record["affected_ecu"],
                record["car_part"],
                record["severity"],
                record["mitigation"],
            ),
        )
        record["id"] = cursor.lastrowid
    return record


def _row_to_event(row: sqlite3.Row) -> dict[str, Any]:
    event = dict(row)
    event["payload"] = json.loads(event["payload"])
    event["class_probabilities"] = json.loads(event.get("class_probabilities") or "{}")
    event["is_ambiguous"] = bool(event.get("is_ambiguous"))
    return event


def _attack_filter_clause(
    *,
    prediction: str | None = None,
    affected_ecu: str | None = None,
    scenario: str | None = None,
    severity: str | None = None,
    min_confidence: float | None = None,
    ambiguous: bool | None = None,
    search: str | None = None,
) -> tuple[str, list[Any]]:
    clauses = []
    params: list[Any] = []

    if prediction:
        clauses.append("prediction = ?")
        params.append(prediction)
    if affected_ecu:
        clauses.append("affected_ecu = ?")
        params.append(affected_ecu)
    if scenario:
        clauses.append("scenario = ?")
        params.append(scenario)
    if severity:
        clauses.append("severity = ?")
        params.append(severity)
    if min_confidence is not None:
        clauses.append("confidence >= ?")
        params.append(min_confidence)
    if ambiguous is not None:
        clauses.append("is_ambiguous = ?")
        params.append(int(ambiguous))
    if search:
        like_value = f"%{search}%"
        clauses.append(
            """
            (
                can_id LIKE ?
                OR payload LIKE ?
                OR prediction LIKE ?
                OR affected_ecu LIKE ?
                OR mitigation LIKE ?
            )
            """
        )
        params.extend([like_value, like_value, like_value, like_value, like_value])

    if not clauses:
        return "", params
    return f"WHERE {' AND '.join(clauses)}", params


def list_attack_events(
    limit: int = 100,
    *,
    prediction: str | None = None,
    affected_ecu: str | None = None,
    scenario: str | None = None,
    severity: str | None = None,
    min_confidence: float | None = None,
    ambiguous: bool | None = None,
    search: str | None = None,
) -> list[dict[str, Any]]:
    where_clause, params = _attack_filter_clause(
        prediction=prediction,
        affected_ecu=affected_ecu,
        scenario=scenario,
        severity=severity,
        min_confidence=min_confidence,
        ambiguous=ambiguous,
        search=search,
    )
    with _connect() as connection:
        rows = connection.execute(
            f"""
            SELECT * FROM attack_events
            {where_clause}
            ORDER BY id DESC
            LIMIT ?
            """,
            [*params, limit],
        ).fetchall()
    return [_row_to_event(row) for row in rows]


def clear_attack_events() -> dict[str, int]:
    with _connect() as connection:
        cursor = connection.execute("DELETE FROM attack_events")
    return {"deleted_events": cursor.rowcount}


def attack_stats(
    *,
    prediction: str | None = None,
    affected_ecu: str | None = None,
    scenario: str | None = None,
    severity: str | None = None,
    min_confidence: float | None = None,
    ambiguous: bool | None = None,
    search: str | None = None,
) -> dict[str, Any]:
    where_clause, params = _attack_filter_clause(
        prediction=prediction,
        affected_ecu=affected_ecu,
        scenario=scenario,
        severity=severity,
        min_confidence=min_confidence,
        ambiguous=ambiguous,
        search=search,
    )
    with _connect() as connection:
        total = connection.execute(
            f"SELECT COUNT(*) AS count FROM attack_events {where_clause}",
            params,
        ).fetchone()["count"]
        by_type = connection.execute(
            f"""
            SELECT prediction, COUNT(*) AS count
            FROM attack_events
            {where_clause}
            GROUP BY prediction
            ORDER BY count DESC
            """,
            params,
        ).fetchall()
        by_ecu = connection.execute(
            f"""
            SELECT affected_ecu, COUNT(*) AS count
            FROM attack_events
            {where_clause}
            GROUP BY affected_ecu
            ORDER BY count DESC
            """,
            params,
        ).fetchall()
        recent = connection.execute(
            f"""
            SELECT * FROM attack_events
            {where_clause}
            ORDER BY id DESC
            LIMIT 5
            """,
            params,
        ).fetchall()

    return {
        "total_attacks": total,
        "by_type": [{"prediction": row["prediction"], "count": row["count"]} for row in by_type],
        "by_ecu": [{"affected_ecu": row["affected_ecu"], "count": row["count"]} for row in by_ecu],
        "recent": [_row_to_event(row) for row in recent],
    }
