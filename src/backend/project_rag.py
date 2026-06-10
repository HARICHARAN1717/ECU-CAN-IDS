"""Project-only retrieval assistant for Dingu.

The assistant intentionally uses a small curated corpus from this repository
instead of open-ended generation. That keeps answers scoped to the CAN IDS
project and makes out-of-project questions fail closed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any


MIN_RELEVANCE_SCORE = 2
STOP_WORDS = {
    "a",
    "about",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "by",
    "do",
    "does",
    "for",
    "from",
    "how",
    "i",
    "in",
    "is",
    "it",
    "me",
    "of",
    "on",
    "or",
    "our",
    "project",
    "the",
    "this",
    "to",
    "use",
    "what",
    "with",
}


@dataclass(frozen=True)
class KnowledgeChunk:
    title: str
    body: str
    tags: tuple[str, ...]


PROJECT_CORPUS = [
    KnowledgeChunk(
        title="Run Commands",
        tags=("run", "start", "setup", "terminal", "frontend", "backend", "vite", "uvicorn"),
        body=(
            "Start the backend from /home/haricharan/ecu_lab with "
            "`source .venv/bin/activate` and "
            "`uvicorn src.backend.app:app --reload --host 127.0.0.1 --port 8000`. "
            "Start the React frontend from /home/haricharan/ecu_lab/frontend with "
            "`npm run dev`, then open the Vite URL, usually http://127.0.0.1:5173."
        ),
    ),
    KnowledgeChunk(
        title="Architecture",
        tags=("architecture", "flow", "pipeline", "backend", "websocket", "dashboard"),
        body=(
            "The project loads CAN traffic from archive files, extracts CAN ID, DLC, and payload byte features, "
            "classifies frames with a trained Random Forest model, streams results through FastAPI WebSocket, "
            "scores live risk, stores attack evidence in SQLite, and shows impact, history, export, and analyst "
            "views in the React dashboard."
        ),
    ),
    KnowledgeChunk(
        title="Dataset",
        tags=("dataset", "archive", "kaggle", "training", "train"),
        body=(
            "The archive directory contains the CAN traffic sources: DoS_dataset.csv, Fuzzy_dataset.csv, "
            "RPM_dataset.csv, gear_dataset.csv, and normal_run_data.txt. The baseline trainer is "
            "`python3 -m src.ml.train_baseline`, with `--max-rows-per-label 5000` available for a smoke test."
        ),
    ),
    KnowledgeChunk(
        title="Model",
        tags=("model", "ml", "random", "forest", "classifier", "prediction", "confidence"),
        body=(
            "The ML bundle is saved at models/can_ids_random_forest.joblib. It predicts Normal, DoS, Fuzzy, "
            "RPM Spoofing, or Gear Spoofing and returns confidence, decision margin, ambiguity, affected ECU, "
            "car part, severity, and mitigation guidance."
        ),
    ),
    KnowledgeChunk(
        title="Scenarios",
        tags=("scenario", "normal", "dos", "fuzzy", "rpm", "gear", "mixed", "baseline"),
        body=(
            "Valid scenarios are normal, dos, fuzzy, rpm, gear, and mixed. Baseline/normal should stay clean. "
            "DoS affects the Gateway ECU, Fuzzy affects the Vehicle Network or Gateway ECU, RPM Spoofing affects "
            "the Engine ECU, Gear Spoofing affects the Transmission ECU, and mixed exercises multiple attack types."
        ),
    ),
    KnowledgeChunk(
        title="Risk Scoring",
        tags=("risk", "score", "level", "driver", "attack", "rate", "repeated"),
        body=(
            "The risk engine returns a 0-100 score, level, recent attack rate, stream attack rate, repeated "
            "malicious CAN ID count, top repeated CAN IDs, and analyst-facing risk drivers."
        ),
    ),
    KnowledgeChunk(
        title="Evidence And Export",
        tags=("evidence", "history", "export", "report", "csv", "json", "filter", "sqlite"),
        body=(
            "Detected attacks are stored in data/can_ids_events.db. The history workflow filters by attack type, "
            "affected ECU, scenario, severity, confidence, ambiguity, and search text, then exports CSV or JSON "
            "from the filtered report endpoint."
        ),
    ),
    KnowledgeChunk(
        title="APIs",
        tags=("api", "endpoint", "rest", "websocket", "health"),
        body=(
            "Main endpoints are GET /health, GET /api/model, GET /api/scenarios, GET /api/attacks, "
            "GET /api/attacks/stats, GET /api/attacks/report, GET /api/ai/incident-summary, "
            "POST /api/ai/dingu, and WebSocket /ws/can?scenario=mixed&speed=20&limit=200."
        ),
    ),
    KnowledgeChunk(
        title="AI Analyst And Dingu",
        tags=("ai", "analyst", "dingu", "rag", "assistant", "summary"),
        body=(
            "The AI Incident Analyst summarizes stored evidence into an incident assessment and recommended "
            "actions. Dingu is the floating project assistant; it uses project-only retrieval so it answers "
            "questions about this repository instead of general topics."
        ),
    ),
    KnowledgeChunk(
        title="Demo Flow",
        tags=("demo", "presentation", "guide", "show", "readiness"),
        body=(
            "For the demo, first confirm backend, model, and scenario readiness. Then run Baseline for clean "
            "traffic, run Mixed Incident or DoS Surge for malicious traffic, click timeline/history evidence, "
            "and export CSV or JSON proof from Stored Attack History."
        ),
    ),
]


def answer_project_question(question: str, context: dict[str, Any] | None = None) -> dict[str, Any]:
    """Answer a Dingu question using only retrieved project facts."""

    context = context or {}
    ranked_chunks = retrieve_chunks(question)
    if not ranked_chunks:
        return {
            "answer": (
                "Dingu only answers questions about this CAN IDS project: setup, dataset, model, scenarios, "
                "risk, evidence, APIs, exports, demo flow, and the current dashboard session."
            ),
            "sources": [],
            "in_scope": False,
        }

    sources = [chunk.title for chunk, _score in ranked_chunks]
    answer_parts = [chunk.body for chunk, _score in ranked_chunks]
    runtime_answer = runtime_context_answer(question, context)
    if runtime_answer:
        answer_parts.append(runtime_answer)

    return {
        "answer": " ".join(answer_parts),
        "sources": sources,
        "in_scope": True,
    }


def retrieve_chunks(question: str, limit: int = 2) -> list[tuple[KnowledgeChunk, int]]:
    terms = tokenize(question)
    if not terms:
        return []

    scored: list[tuple[KnowledgeChunk, int]] = []
    for chunk in PROJECT_CORPUS:
        chunk_terms = tokenize(" ".join((chunk.title, chunk.body, " ".join(chunk.tags))))
        lexical_score = sum(1 for term in terms if term in chunk_terms)
        tag_score = sum(2 for tag in chunk.tags if tag in terms)
        score = lexical_score + tag_score
        if score >= MIN_RELEVANCE_SCORE:
            scored.append((chunk, score))

    scored.sort(key=lambda item: item[1], reverse=True)
    return scored[:limit]


def runtime_context_answer(question: str, context: dict[str, Any]) -> str:
    terms = tokenize(question)
    asks_for_live_state = bool(terms & {"current", "live", "now", "session", "status", "risk"})
    if not asks_for_live_state:
        return ""

    stats = context.get("stats") or {}
    risk = context.get("risk") or {}
    system_status = context.get("systemStatus") or {}
    history_stats = context.get("historyStats") or {}
    return (
        "Current dashboard context: "
        f"backend={system_status.get('api', 'unknown')}, "
        f"stream={context.get('status', 'unknown')}, "
        f"scenario={context.get('scenario', 'unknown')}, "
        f"frames={stats.get('total', 0)}, "
        f"live_attacks={stats.get('attacks', 0)}, "
        f"stored_attacks={history_stats.get('total_attacks', 0)}, "
        f"risk={risk.get('score', 0)}/100 ({risk.get('level', 'Low')})."
    )


def tokenize(text: str) -> set[str]:
    terms = set()
    for term in re.findall(r"[a-z0-9]+", text.lower()):
        if len(term) <= 1 or term in STOP_WORDS:
            continue
        terms.add(term)
        if term.endswith("s") and len(term) > 3:
            terms.add(term[:-1])
    return terms
