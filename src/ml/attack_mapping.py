"""Attack-to-ECU mapping and mitigation guidance for CAN IDS predictions."""

from __future__ import annotations


ATTACK_RESPONSE_MAP = {
    "Normal": {
        "affected_ecu": "None",
        "car_part": "Vehicle Network",
        "severity": "none",
        "mitigation": "No mitigation required. Continue passive monitoring.",
    },
    "DoS": {
        "affected_ecu": "Gateway ECU",
        "car_part": "CAN Backbone",
        "severity": "critical",
        "mitigation": (
            "Rate-limit the offending CAN ID, isolate the suspected node at the "
            "gateway, and prioritize safety-critical arbitration IDs."
        ),
    },
    "Fuzzy": {
        "affected_ecu": "Gateway ECU",
        "car_part": "Vehicle Network",
        "severity": "high",
        "mitigation": (
            "Drop malformed or unknown CAN IDs, enable strict ID allow-listing, "
            "and trigger a diagnostic scan for compromised transmitters."
        ),
    },
    "RPM Spoofing": {
        "affected_ecu": "Engine ECU",
        "car_part": "Engine",
        "severity": "high",
        "mitigation": (
            "Cross-check RPM signals against crankshaft and throttle sensors, "
            "reject implausible values, and place the powertrain controller in "
            "degraded safe mode if spoofing persists."
        ),
    },
    "Gear Spoofing": {
        "affected_ecu": "Transmission ECU",
        "car_part": "Transmission",
        "severity": "high",
        "mitigation": (
            "Validate gear-state transitions against speed and RPM, ignore "
            "impossible gear commands, and request transmission controller "
            "re-authentication."
        ),
    },
}


def response_for_attack(attack_type: str) -> dict[str, str]:
    """Return ECU, car-part, severity, and mitigation details for a prediction."""
    return ATTACK_RESPONSE_MAP.get(
        attack_type,
        {
            "affected_ecu": "Unknown ECU",
            "car_part": "Unknown",
            "severity": "medium",
            "mitigation": (
                "Quarantine the suspicious CAN source, increase logging, and "
                "require analyst review before restoring normal routing."
            ),
        },
    )
