"""Local AI-style incident analyst for CAN IDS evidence.

This module deliberately stays deterministic: it turns model outputs, risk
signals, and stored evidence into an analyst narrative without sending vehicle
telemetry to an external service.
"""

from __future__ import annotations

from collections import Counter
from typing import Any


ATTACK_EXPLANATIONS = {
    "DoS": "High-volume CAN traffic can starve gateway processing and delay legitimate control messages.",
    "Fuzzy": "Randomized IDs or payloads suggest probing for weak message validation on the vehicle network.",
    "RPM Spoofing": "Engine-speed signal manipulation can mislead powertrain logic and driver-facing telemetry.",
    "Gear Spoofing": "Transmission-state manipulation can create unsafe control assumptions during vehicle operation.",
}

NEXT_ACTIONS = {
    "DoS": [
        "Throttle repeated suspicious CAN IDs at the gateway.",
        "Preserve packet evidence before clearing counters.",
        "Check gateway CPU and bus utilization for sustained saturation.",
    ],
    "Fuzzy": [
        "Block unknown CAN IDs until the transmitter is identified.",
        "Compare payload entropy against known-good baselines.",
        "Inspect recent network additions or test tooling connected to the bus.",
    ],
    "RPM Spoofing": [
        "Cross-check RPM with physical sensor plausibility and vehicle speed.",
        "Put powertrain controls into a validated-signal mode.",
        "Review engine ECU logs around the first spoofed frame.",
    ],
    "Gear Spoofing": [
        "Validate gear state against RPM, speed, and shift transition rules.",
        "Temporarily reject implausible transmission-state changes.",
        "Inspect transmission ECU messages near repeated malicious CAN IDs.",
    ],
}


def build_incident_summary(
    events: list[dict[str, Any]],
    stats: dict[str, Any],
    filters: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build a concise incident assessment from persisted attack evidence."""

    filters = filters or {}
    total_attacks = int(stats.get("total_attacks") or len(events))
    if total_attacks == 0:
        return {
            "status": "ready",
            "headline": "No stored attack evidence matches the current view.",
            "assessment": "Run a malicious scenario or loosen the history filters to generate an AI analyst assessment.",
            "confidence_note": "The assistant has no attack evidence to compare yet.",
            "dominant_attack": "None",
            "primary_ecu": "None",
            "recommended_actions": [
                "Start the Mixed Incident preset for full workflow coverage.",
                "Select an evidence row after attacks are stored.",
                "Export a report after the incident history is populated.",
            ],
            "evidence_used": 0,
            "filters": clean_filters(filters),
        }

    dominant_attack = first_label(stats.get("by_type"), "prediction", "Unknown")
    primary_ecu = first_label(stats.get("by_ecu"), "affected_ecu", "Unknown ECU")
    latest = events[0] if events else {}
    severity_counts = Counter(str(event.get("severity", "unknown")).lower() for event in events)
    ambiguous_count = sum(1 for event in events if event.get("is_ambiguous"))
    high_confidence = [
        float(event.get("confidence") or 0.0)
        for event in events
        if float(event.get("confidence") or 0.0) >= 80.0
    ]

    attack_explanation = ATTACK_EXPLANATIONS.get(
        dominant_attack,
        "The stored events indicate anomalous CAN traffic requiring analyst review.",
    )
    assessment = (
        f"{dominant_attack} is the dominant pattern across {total_attacks} stored attack events. "
        f"The main affected target is {primary_ecu}. {attack_explanation}"
    )
    if latest:
        assessment += (
            f" The most recent matching event was CAN ID {latest.get('can_id', 'unknown')} "
            f"with {float(latest.get('confidence') or 0.0):.1f}% model confidence."
        )

    return {
        "status": "generated",
        "headline": incident_headline(dominant_attack, primary_ecu, severity_counts),
        "assessment": assessment,
        "confidence_note": confidence_note(len(events), high_confidence, ambiguous_count),
        "dominant_attack": dominant_attack,
        "primary_ecu": primary_ecu,
        "recommended_actions": actions_for(dominant_attack, ambiguous_count),
        "evidence_used": len(events),
        "severity_mix": dict(severity_counts),
        "filters": clean_filters(filters),
    }


def incident_headline(dominant_attack: str, primary_ecu: str, severity_counts: Counter[str]) -> str:
    if severity_counts.get("critical", 0) > 0:
        return f"Critical {dominant_attack} activity requires immediate containment."
    if severity_counts.get("high", 0) > 0:
        return f"High-risk {dominant_attack} activity is concentrated on {primary_ecu}."
    return f"{dominant_attack} activity is present and should remain under review."


def confidence_note(evidence_count: int, high_confidence: list[float], ambiguous_count: int) -> str:
    if evidence_count == 0:
        return "No evidence was available."
    high_confidence_ratio = len(high_confidence) / evidence_count
    if ambiguous_count:
        return (
            f"{ambiguous_count} of {evidence_count} events had a narrow decision margin; "
            "review class probabilities before final reporting."
        )
    if high_confidence_ratio >= 0.8:
        return "Most stored events are high-confidence model decisions."
    return "Some events have moderate confidence; keep raw CAN evidence attached to the report."


def actions_for(dominant_attack: str, ambiguous_count: int) -> list[str]:
    actions = list(NEXT_ACTIONS.get(dominant_attack, ["Review the selected evidence and preserve raw CAN frames."]))
    if ambiguous_count:
        actions.append("Prioritize ambiguous detections for manual review before escalation.")
    return actions


def first_label(rows: Any, key: str, fallback: str) -> str:
    if not rows:
        return fallback
    first = rows[0]
    return str(first.get(key) or fallback)


def clean_filters(filters: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in filters.items() if value not in {None, "", False}}
