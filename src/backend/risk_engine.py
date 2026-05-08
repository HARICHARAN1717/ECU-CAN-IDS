"""Live risk scoring for CAN intrusion streams."""

from __future__ import annotations

from collections import Counter, deque
from typing import Any


SEVERITY_WEIGHTS = {
    "none": 0,
    "low": 12,
    "medium": 28,
    "high": 48,
    "critical": 65,
}

ECU_WEIGHTS = {
    "Gateway ECU": 18,
    "Engine ECU": 16,
    "Transmission ECU": 15,
    "Vehicle Network": 12,
    "Unknown ECU": 10,
    "None": 0,
}


class RiskScorer:
    """Stateful risk score for a single live CAN stream."""

    def __init__(self, window_size: int = 40) -> None:
        self.window_size = window_size
        self.total_frames = 0
        self.attack_frames = 0
        self.recent_attacks: deque[bool] = deque(maxlen=window_size)
        self.recent_can_ids: Counter[str] = Counter()

    def update(self, frame: dict[str, Any], analysis: dict[str, Any], is_attack: bool) -> dict[str, Any]:
        self.total_frames += 1
        self.attack_frames += int(is_attack)
        self.recent_attacks.append(is_attack)

        can_id = str(frame.get("can_id", "unknown"))
        if is_attack:
            self.recent_can_ids[can_id] += 1

        severity = str(analysis.get("severity", "none")).lower()
        affected_ecu = str(analysis.get("affected_ecu", "None"))
        recent_attack_rate = sum(self.recent_attacks) / max(len(self.recent_attacks), 1)
        total_attack_rate = self.attack_frames / max(self.total_frames, 1)
        repeated_can_id_count = self.recent_can_ids[can_id] if is_attack else 0

        score = min(
            100,
            round(
                SEVERITY_WEIGHTS.get(severity, SEVERITY_WEIGHTS["medium"])
                + ECU_WEIGHTS.get(affected_ecu, 10)
                + (recent_attack_rate * 24)
                + (total_attack_rate * 10)
                + min(repeated_can_id_count * 2, 12)
            ),
        )

        return {
            "score": score,
            "level": risk_level(score),
            "recent_attack_rate": round(recent_attack_rate * 100, 1),
            "stream_attack_rate": round(total_attack_rate * 100, 1),
            "repeated_can_id_count": repeated_can_id_count,
            "top_repeated_can_ids": [
                {"can_id": item[0], "count": item[1]} for item in self.recent_can_ids.most_common(5)
            ],
            "drivers": risk_drivers(score, severity, affected_ecu, recent_attack_rate, repeated_can_id_count),
        }


def risk_level(score: int) -> str:
    if score >= 80:
        return "Critical"
    if score >= 60:
        return "High"
    if score >= 35:
        return "Medium"
    return "Low"


def risk_drivers(
    score: int,
    severity: str,
    affected_ecu: str,
    recent_attack_rate: float,
    repeated_can_id_count: int,
) -> list[str]:
    drivers = []
    if severity in {"critical", "high"}:
        drivers.append(f"{severity.title()} severity prediction")
    if affected_ecu not in {"None", ""}:
        drivers.append(f"{affected_ecu} affected")
    if recent_attack_rate >= 0.5:
        drivers.append("Attack-heavy recent traffic window")
    if repeated_can_id_count >= 3:
        drivers.append("Repeated malicious CAN ID")
    if not drivers:
        drivers.append("Traffic is currently low risk")
    if score >= 80:
        drivers.append("Immediate analyst action recommended")
    return drivers
