# ECU CAN IDS Executive Demo Guide

Use this guide to present the project as an end-to-end automotive cybersecurity workflow: detect live CAN attacks, score risk, explain vehicle impact, inspect evidence, and export a report.

## Demo Setup

Terminal 1, backend:

```bash
cd /home/haricharan/ecu_lab
source .venv/bin/activate
uvicorn src.backend.app:app --reload --host 127.0.0.1 --port 8000
```

Terminal 2, frontend:

```bash
cd /home/haricharan/ecu_lab/frontend
npm run dev
```

Open the dashboard:

```text
http://127.0.0.1:5173
```

If Vite reports another port, open the URL printed in that terminal.

## Pre-Demo Checks

Run these once before presenting:

```bash
cd /home/haricharan/ecu_lab
source .venv/bin/activate
python3 -m compileall src
```

```bash
cd /home/haricharan/ecu_lab/frontend
npm run build
```

With the backend running:

```bash
curl http://127.0.0.1:8000/health
curl http://127.0.0.1:8000/api/model
curl http://127.0.0.1:8000/api/scenarios
```

Expected readiness signals:

- `/health` returns `status: ok` and phase `23-presentation-readiness`.
- `/api/model` returns the trained model path and attack types.
- `/api/scenarios` returns `normal`, `dos`, `fuzzy`, `rpm`, `gear`, and `mixed`.
- The dashboard setup panel shows backend and model readiness.

## Demo Script

1. Prove readiness.
   Open the collapsed Setup, Scenario Guidance, and Demo Readiness panel. Point to Backend, Model, scenarios, and the Executive Demo Guide.

2. Show clean baseline.
   Select the Baseline preset and click Start. Frames should increase, attacks should stay at zero, and the risk score should remain Low.

3. Trigger an incident.
   Select Mixed Incident for the full story, or DoS Surge for the fastest visible escalation. Click Start and watch the Executive Brief, Risk Score, Incident Triage, Attack Timeline, and car-part impact visualization update.

4. Explain a specific alert.
   Click an Attack Timeline item. Evidence Details should show CAN ID, payload, attack label, model confidence, decision margin, affected ECU, severity, and mitigation.

5. Show persistence and export.
   Scroll to Stored Attack History, click a row to prove persisted evidence, then export CSV or JSON.

## Scenario Talking Points

- Baseline: benign CAN traffic classification with no false incident narrative.
- DoS Surge: gateway flooding, high attack rate, rate-limiting mitigation.
- Mixed Incident: multiple attack classes, multiple affected systems, strongest executive demo path.
- Powertrain: RPM spoofing against Engine ECU and sensor plausibility validation.
- Transmission: gear-state spoofing against Transmission ECU and transition validation.

## Recovery

- If the frontend says backend is offline, restart the backend command and click Check in the setup panel.
- If no attacks appear, use DoS Surge or Mixed Incident rather than Baseline.
- If history is cluttered from earlier practice runs, use Clear in Stored Attack History before the live demo.
