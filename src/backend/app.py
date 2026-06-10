"""FastAPI backend with REST endpoints, reports, and CAN WebSocket streaming."""

from __future__ import annotations

import os
from typing import Any

from fastapi import Body, FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from src.backend.ai_analyst import build_incident_summary
from src.backend.database import attack_stats, clear_attack_events, init_db, list_attack_events, log_attack_event
from src.backend.model_service import model_metadata, predict_frame
from src.backend.project_rag import answer_project_question
from src.backend.risk_engine import RiskScorer
from src.backend.simulator import STREAM_FILES, stream_frames


app = FastAPI(
    title="AI-Powered Automotive CAN Bus IDS API",
    version="0.24.0",
    description="Live CAN IDS backend with ML predictions, attack history, reports, and risk scoring.",
)

def frontend_origins() -> list[str]:
    configured = [
        origin.strip()
        for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")
        if origin.strip()
    ]
    return [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        *configured,
    ]


app.add_middleware(
    CORSMiddleware,
    allow_origins=frontend_origins(),
    allow_origin_regex=r"https://.*\.(vercel\.app|netlify\.app)$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup() -> None:
    init_db()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "phase": "24-submission-ready"}


@app.get("/api/model")
def get_model() -> dict[str, Any]:
    return model_metadata()


@app.get("/api/scenarios")
def get_scenarios() -> dict[str, list[str]]:
    return {"scenarios": sorted([*STREAM_FILES.keys(), "mixed"])}


@app.get("/api/attacks")
def get_attacks(
    limit: int = Query(default=100, ge=1, le=1000),
    prediction: str | None = Query(default=None),
    affected_ecu: str | None = Query(default=None),
    scenario: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    min_confidence: float | None = Query(default=None, ge=0.0, le=100.0),
    ambiguous: bool | None = Query(default=None),
    search: str | None = Query(default=None, min_length=1, max_length=80),
) -> list[dict[str, Any]]:
    return list_attack_events(
        limit=limit,
        prediction=prediction,
        affected_ecu=affected_ecu,
        scenario=scenario,
        severity=severity,
        min_confidence=min_confidence,
        ambiguous=ambiguous,
        search=search,
    )


@app.get("/api/attacks/stats")
def get_attack_stats(
    prediction: str | None = Query(default=None),
    affected_ecu: str | None = Query(default=None),
    scenario: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    min_confidence: float | None = Query(default=None, ge=0.0, le=100.0),
    ambiguous: bool | None = Query(default=None),
    search: str | None = Query(default=None, min_length=1, max_length=80),
) -> dict[str, Any]:
    return attack_stats(
        prediction=prediction,
        affected_ecu=affected_ecu,
        scenario=scenario,
        severity=severity,
        min_confidence=min_confidence,
        ambiguous=ambiguous,
        search=search,
    )


@app.get("/api/attacks/report")
def get_attack_report(
    limit: int = Query(default=250, ge=1, le=1000),
    prediction: str | None = Query(default=None),
    affected_ecu: str | None = Query(default=None),
    scenario: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    min_confidence: float | None = Query(default=None, ge=0.0, le=100.0),
    ambiguous: bool | None = Query(default=None),
    search: str | None = Query(default=None, min_length=1, max_length=80),
) -> dict[str, Any]:
    filters = {
        "prediction": prediction,
        "affected_ecu": affected_ecu,
        "scenario": scenario,
        "severity": severity,
        "min_confidence": min_confidence,
        "ambiguous": ambiguous,
        "search": search,
    }
    clean_filters = {key: value for key, value in filters.items() if value}
    stats = attack_stats(**filters)
    events = list_attack_events(limit=limit, **filters)
    return {
        "report_type": "CAN IDS attack evidence report",
        "filters": clean_filters,
        "summary": stats,
        "events": events,
    }


@app.get("/api/ai/incident-summary")
def get_ai_incident_summary(
    limit: int = Query(default=50, ge=1, le=250),
    prediction: str | None = Query(default=None),
    affected_ecu: str | None = Query(default=None),
    scenario: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    min_confidence: float | None = Query(default=None, ge=0.0, le=100.0),
    ambiguous: bool | None = Query(default=None),
    search: str | None = Query(default=None, min_length=1, max_length=80),
) -> dict[str, Any]:
    filters = {
        "prediction": prediction,
        "affected_ecu": affected_ecu,
        "scenario": scenario,
        "severity": severity,
        "min_confidence": min_confidence,
        "ambiguous": ambiguous,
        "search": search,
    }
    stats = attack_stats(**filters)
    events = list_attack_events(limit=limit, **filters)
    return build_incident_summary(events, stats, filters)


@app.post("/api/ai/dingu")
def ask_dingu(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    question = str(payload.get("question", "")).strip()
    context = payload.get("context") if isinstance(payload.get("context"), dict) else {}
    if not question:
        return {
            "answer": "Ask a question about this CAN IDS project.",
            "sources": [],
            "in_scope": False,
        }
    return answer_project_question(question, context)


@app.delete("/api/attacks")
def delete_attacks() -> dict[str, int]:
    return clear_attack_events()


@app.websocket("/ws/can")
async def can_stream(
    websocket: WebSocket,
    scenario: str = Query(default="mixed"),
    speed: float = Query(default=20.0, ge=1.0, le=500.0),
    limit: int = Query(default=200, ge=1, le=10000),
) -> None:
    await websocket.accept()
    try:
        risk_scorer = RiskScorer()
        await websocket.send_json(
            {
                "event": "stream_started",
                "scenario": scenario,
                "speed_frames_per_second": speed,
                "limit": limit,
            }
        )
        async for frame in stream_frames(scenario=scenario, speed=speed, limit=limit):
            prediction = predict_frame(frame)
            is_attack = prediction["prediction"] != "Normal"
            risk = risk_scorer.update(frame, prediction, is_attack)
            persisted_event = log_attack_event(frame, prediction, scenario) if is_attack else None
            await websocket.send_json(
                {
                    "event": "can_frame",
                    "frame": frame,
                    "analysis": prediction,
                    "is_attack": is_attack,
                    "risk": risk,
                    "stored_event": persisted_event,
                }
            )
        await websocket.send_json({"event": "stream_complete"})
        await websocket.close(code=1000)
    except WebSocketDisconnect:
        return
    except Exception as exc:
        await websocket.send_json({"event": "error", "detail": str(exc)})
        await websocket.close(code=1011)
