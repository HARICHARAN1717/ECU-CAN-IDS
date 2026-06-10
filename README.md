# AI-Powered Automotive CAN Bus IDS

This repo is being built iteratively.

## Phase 1: ML Model & Data Pipeline

Phase 1 loads the Kaggle Car Hacking Dataset, preprocesses CAN ID, DLC, and payload bytes, trains a baseline Random Forest classifier, maps predictions to affected ECUs, and saves a model bundle.

Expected dataset layout:

```text
archive/
  DoS_dataset.csv
  Fuzzy_dataset.csv
  RPM_dataset.csv
  gear_dataset.csv
  normal_run_data.txt
```

Install dependencies:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Train the Phase 1 baseline:

```bash
python3 -m src.ml.train_baseline
```

For a faster smoke test:

```bash
python3 -m src.ml.train_baseline --max-rows-per-label 5000
```

Outputs:

```text
models/can_ids_random_forest.joblib
reports/phase1_metrics.json
```

The saved joblib file contains:

- `model`: trained scikit-learn pipeline
- `feature_columns`: required inference feature order
- `attack_response_map`: attack-to-ECU and mitigation mapping

## Phase 2: FastAPI Backend & WebSocket Stream

Phase 2 exposes REST endpoints and a WebSocket stream that reads the Kaggle CAN files, classifies each frame with the Phase 1 model, and attaches ECU/mitigation guidance.

Install updated dependencies:

```bash
source .venv/bin/activate
pip install -r requirements.txt
```

Start the backend:

```bash
uvicorn src.backend.app:app --reload --host 127.0.0.1 --port 8000
```

REST endpoints:

```text
GET http://127.0.0.1:8000/health
GET http://127.0.0.1:8000/api/model
GET http://127.0.0.1:8000/api/scenarios
```

WebSocket endpoint:

```text
ws://127.0.0.1:8000/ws/can?scenario=mixed&speed=20&limit=200
```

Valid scenarios:

```text
normal, dos, fuzzy, rpm, gear, mixed
```

In a second terminal, test the WebSocket stream:

```bash
python3 -m src.backend.ws_client
```

## Phase 3: React Live Dashboard

Phase 3 adds a React dashboard that connects to the FastAPI WebSocket and displays live CAN frames, attack alerts, affected ECU details, and mitigation guidance.

Install frontend dependencies:

```bash
cd frontend
npm install
```

Start backend in terminal 1:

```bash
cd /home/haricharan/ecu_lab
source .venv/bin/activate
uvicorn src.backend.app:app --reload --host 127.0.0.1 --port 8000
```

Start frontend in terminal 2:

```bash
cd /home/haricharan/ecu_lab/frontend
npm run dev
```

Open:

```text
http://127.0.0.1:5173
```

For the presentation runbook, use:

```text
DEMO_GUIDE.md
```

## Phase 4: Attack-To-Car-Part Visualization

Phase 4 replaces the experimental car model with focused part-level visuals. The dashboard now shows which physical vehicle part is affected by each attack type, using real-looking photo assets for the CAN gateway, engine system, transmission, and vehicle network. When the WebSocket reports an attack, the matching part photo highlights and shows mitigation advice.

Visualization mapping:

```text
DoS -> Gateway ECU
Fuzzy -> Vehicle Network / Gateway ECU
RPM Spoofing -> Engine ECU
Gear Spoofing -> Transmission ECU
```

If Vite says port `5173` is already in use, open the alternate URL shown in the terminal, for example:

```text
http://127.0.0.1:5174
```

Current part visuals:

```text
CAN Gateway -> DoS / Fuzzy
Engine System -> RPM Spoofing
Transmission -> Gear Spoofing
Vehicle Network -> Fuzzy Injection
```

Photo assets:

```text
frontend/public/parts/engine.png
frontend/public/parts/transmission.png
frontend/public/parts/gateway.png
frontend/public/parts/network.png
```

## Phase 5: SQLite Attack Logging & History

Phase 5 stores detected attack events in a local SQLite database and shows the stored history in the React dashboard.

Generated database:

```text
data/can_ids_events.db
```

History API:

```text
GET http://127.0.0.1:8000/api/attacks?limit=100
GET http://127.0.0.1:8000/api/attacks/stats
```

Each stored event includes:

```text
detected_at
dataset_timestamp
scenario
sequence
CAN ID
DLC
payload
prediction
affected ECU
car part
severity
mitigation
```

## Phase 6: Analyst Filtering & Evidence Export

Phase 6 turns the stored history into an analyst workflow. The dashboard can filter stored attacks by attack type, affected ECU, scenario, severity, or free-text evidence search, then export the filtered result as a CSV or JSON report.

Filtered history API:

```text
GET http://127.0.0.1:8000/api/attacks?limit=100&prediction=DoS
GET http://127.0.0.1:8000/api/attacks/stats?affected_ecu=Gateway%20ECU
GET http://127.0.0.1:8000/api/attacks/report?scenario=mixed&severity=high
```

Supported filters:

```text
prediction
affected_ecu
scenario
severity
search
```

## Phase 7: Live Risk Scoring

Phase 7 adds a stateful risk engine to the live WebSocket stream. Every streamed CAN frame now includes a risk score from 0 to 100, a risk level, recent attack rate, stream attack rate, repeated malicious CAN ID count, and analyst-facing risk drivers.

Risk fields on each WebSocket `can_frame` event:

```text
risk.score
risk.level
risk.recent_attack_rate
risk.stream_attack_rate
risk.repeated_can_id_count
risk.top_repeated_can_ids
risk.drivers
```

The dashboard shows this as a live risk panel above the car-part visualization. Scores are influenced by prediction severity, affected ECU criticality, recent attack density, stream-wide attack density, and repeated malicious CAN IDs.

Current API phase:

```text
GET http://127.0.0.1:8000/health
```

Risk levels:

```text
Low: 0-34
Medium: 35-59
High: 60-79
Critical: 80-100
```

## Phase 8: Incident Triage Workflow

Phase 8 adds an incident triage panel to the dashboard. It converts the latest alert, current risk level, affected ECU, mitigation guidance, and stored evidence count into a response priority and concrete analyst actions.

Triage priorities:

```text
Critical risk -> Immediate
High risk -> High
Medium risk -> Monitor
Low risk -> Routine
```

The panel updates live as scenarios run. For example, DoS traffic recommends gateway rate limiting, Fuzzy traffic recommends blocking unknown CAN IDs, RPM spoofing recommends sensor plausibility checks, and Gear spoofing recommends validating gear state against speed and RPM.

## Phase 9: Session Summary

Phase 9 adds a run-level summary panel to the dashboard. It tracks the current run state, peak risk score, dominant attack type, primary affected ECU, and a concise analyst note for the whole stream.

The summary is useful after a stream completes because it tells you:

```text
how many frames were processed
how many attacks were detected
which attack type dominated the run
which ECU was most affected
what the strongest observed risk level was
```

The panel resets whenever a new stream starts.

## Phase 10: Attack Timeline

Phase 10 adds a live attack timeline to the dashboard. It records the most recent malicious events in session order so an analyst can quickly explain how the stream evolved.

Each timeline item shows:

```text
attack type
frame sequence
CAN ID
affected ECU
mitigation guidance
```

The timeline resets when a new stream starts and keeps the latest events visible while the stream is running.

## Phase 11: Evidence Drilldown

Phase 11 adds an evidence details panel to the dashboard. Analysts can click a live attack timeline item or a stored attack-history row to inspect the full evidence record.

Evidence details include:

```text
source
detected timestamp
scenario
frame sequence
CAN ID
DLC
payload
prediction
affected ECU
car part
severity
mitigation
```

This makes it easier to explain a specific alert during demos or incident review without searching through the live frame table.

## Phase 12: History Reset Control

Phase 12 adds a controlled reset workflow for stored attack evidence. The dashboard includes a Clear button in the Stored Attack History toolbar, and the backend exposes a matching delete endpoint.

Reset endpoint:

```text
DELETE http://127.0.0.1:8000/api/attacks
```

The reset only clears local SQLite attack history. It does not delete datasets, models, reports, source code, or live session frames already shown on screen.

## Phase 13: Scenario Presets

Phase 13 adds one-click scenario presets to the dashboard so demos can switch quickly between repeatable stream configurations.

Current presets:

```text
Baseline -> normal, 35 fps, 180 frames
DoS Surge -> dos, 80 fps, 260 frames
Mixed Incident -> mixed, 45 fps, 360 frames
Powertrain -> rpm, 50 fps, 260 frames
Transmission -> gear, 50 fps, 260 frames
```

Selecting a preset updates scenario, speed, and limit, resets the current live session panels, and leaves stored attack history untouched.

## Phase 14: System Status Panel

Phase 14 adds a dashboard status panel that checks backend readiness before a stream starts.

The panel reads:

```text
GET /health
GET /api/scenarios
GET /api/model
```

It shows API status, current project phase, scenario count, attack-type count, and model path. The Check button refreshes the status manually. If the backend is not reachable, the dashboard shows an offline status message.

## Phase 15: Scenario Insights

Phase 15 adds a scenario insight panel to the dashboard. It explains what the selected scenario is expected to demonstrate before a stream starts.

For each selected scenario, the panel shows:

```text
expected attack pattern
expected affected ECU
expected risk level
short analyst note
specific dashboard checks to verify
```

This makes demos easier because the dashboard itself now tells the operator what to watch for when switching between normal, DoS, Fuzzy, RPM spoofing, Gear spoofing, and mixed incident runs.

## Phase 16: Model Confidence

Phase 16 adds prediction confidence to live and stored IDS evidence. The backend reads classifier probabilities from the trained model and attaches the predicted class confidence to each CAN frame analysis.

Confidence appears in:

```text
WebSocket can_frame analysis
Stored attack history
CSV/JSON evidence exports
Incident triage
Attack alerts
Attack timeline
Evidence details
Live CAN frame table
```

The SQLite history table is migrated automatically with a `confidence` column when the backend starts.

## Phase 17: Probability Breakdown

Phase 17 stores and displays the full classifier probability distribution for each detected attack.

Stored attack events now include:

```text
confidence
class_probabilities
```

The Evidence Details panel shows a class probability breakdown with one bar for each model class. CSV/JSON reports also include the probability map, which makes it easier to justify why the Random Forest chose a specific attack label.

The SQLite history table is migrated automatically with a `class_probabilities` column when the backend starts.

## Phase 18: Confidence Margin

Phase 18 adds decision-margin tracking. The backend now calculates the gap between the winning class probability and the runner-up class probability.

New analysis fields:

```text
confidence_margin
is_ambiguous
```

The dashboard shows the margin in Incident Triage, Evidence Details, and Stored Attack History. Evidence is marked ambiguous when the margin is below 20 percentage points. CSV/JSON reports include the margin and ambiguity flag.

The SQLite history table is migrated automatically with `confidence_margin` and `is_ambiguous` columns when the backend starts.

## Phase 19: Confidence Filtering

Phase 19 adds confidence-aware filtering to stored attack history and reports.

New history/report filters:

```text
min_confidence
ambiguous
```

Example API calls:

```text
GET /api/attacks?min_confidence=90
GET /api/attacks?ambiguous=true
GET /api/attacks/report?prediction=DoS&min_confidence=95&ambiguous=false
```

The dashboard Stored Attack History toolbar now includes Min Confidence and Ambiguity controls. These filters also apply to history stats and CSV/JSON exports.

## Phase 20: Demo Readiness

Phase 20 adds a dashboard readiness checklist for project demos and reviews.

The checklist tracks:

```text
backend API status
model availability
live stream activity
attack evidence capture
stored history availability
selected evidence drilldown
```

Each item changes from Pending to Ready as the operator runs the dashboard workflow. This makes it clear when the project is ready to demonstrate end to end.

## Phase 21: Presentation Layout

Phase 21 simplifies the default dashboard view for demos.

Visible by default:

```text
stream controls and presets
headline metrics
live risk score
incident triage
attack timeline
evidence details
car-part impact visualization
stored attack history
```

Collapsed by default:

```text
system status
scenario guidance
demo readiness
session summary
secondary alert/ECU panels
raw live CAN frame table
```

No data was removed. Advanced panels are still available through collapsible sections, but the main view now focuses on the IDS story: detect, score, explain, visualize impact, inspect evidence, and export history.

## Phase 22: Executive Demo Console

Phase 22 improves the first-screen presentation for demos and stakeholder reviews.

The dashboard now includes an Executive Brief that summarizes:

```text
current threat state
business impact
evidence readiness
latest attack context
```

The headline was updated to "Automotive Cybersecurity Command Center", and the visual hierarchy was refined so the project feels like a product demo rather than a raw engineering console.

## Phase 23: Presentation Readiness

Phase 23 adds a dedicated executive demo guide and aligns the app status with a presentation-ready workflow.

Demo guide:

```text
DEMO_GUIDE.md
```

The dashboard setup panel now includes an Executive Demo Guide with five operator steps:

```text
prove readiness
show clean baseline
trigger incident
explain evidence
export proof
```

Current API phase:

```text
GET http://127.0.0.1:8000/health
phase: 24-submission-ready
```

Pre-demo verification:

```bash
python3 -m compileall src
cd frontend
npm run build
```

## Phase 24: Submission-Ready AI Assistant API

Phase 24 finalizes the project for review by exposing the project-only Dingu assistant through the backend API and aligning the health status with the final submission state.

Current health response:

```text
GET http://127.0.0.1:8000/health
status: ok
phase: 24-submission-ready
```

Dingu project assistant endpoint:

```text
POST http://127.0.0.1:8000/api/ai/dingu
```

Example request:

```json
{
  "question": "How do I run the project?",
  "context": {
    "scenario": "mixed",
    "status": "disconnected"
  }
}
```

Example response fields:

```text
answer
sources
in_scope
```

Final submission highlights:

```text
Random Forest CAN attack classifier
FastAPI REST API and WebSocket stream
Live risk scoring
Attack-to-ECU and attack-to-car-part mapping
Rolls-Royce-style full-dashboard vehicle impact map
BMW M4-style attack start page hero visual
SQLite attack evidence history
CSV and JSON report export
Confidence, probability, and ambiguity evidence
AI incident analyst summary
Dingu project assistant
Executive demo guide
```

Final verification commands:

```bash
cd /home/haricharan/ecu_lab
source .venv/bin/activate
python3 -m compileall src
```

```bash
cd /home/haricharan/ecu_lab/frontend
npm run build
```

## Remote Deployment For External Reviewers

`127.0.0.1` only works on the same machine. To let someone far away open the project, deploy the FastAPI backend first, then deploy the React frontend with the public backend URL.

### Backend Host

Use a Python web host such as Render, Railway, Fly.io, or another service that supports FastAPI and WebSockets.

Render-compatible config is included in:

```text
render.yaml
```

Backend start command:

```bash
uvicorn src.backend.app:app --host 0.0.0.0 --port $PORT
```

Backend build command:

```bash
pip install -r requirements.txt
```

After deployment, verify:

```text
https://YOUR-BACKEND-URL/health
```

Expected response:

```json
{"status":"ok","phase":"24-submission-ready"}
```

### Frontend Host: Vercel Or Netlify

Frontend deployment files are included:

```text
frontend/vercel.json
frontend/netlify.toml
frontend/.env.example
```

Set these frontend environment variables in Vercel or Netlify:

```text
VITE_API_BASE_URL=https://YOUR-BACKEND-URL
VITE_WS_BASE_URL=wss://YOUR-BACKEND-URL
```

If the backend host provides a URL like:

```text
https://can-ids-backend.onrender.com
```

then set:

```text
VITE_API_BASE_URL=https://can-ids-backend.onrender.com
VITE_WS_BASE_URL=wss://can-ids-backend.onrender.com
```

### Backend CORS

The backend already allows Vercel and Netlify preview domains. For a custom frontend domain, set this backend environment variable:

```text
FRONTEND_ORIGINS=https://your-frontend-domain.com
```

Multiple origins can be comma-separated.

### Local Frontend Build Check

```bash
cd /home/haricharan/ecu_lab/frontend
npm run build
```

### Hosted Demo Fallback

The local project uses the trained model and Kaggle archive files when they are present. For remote review deployments, the backend also includes a lightweight fallback mode:

```text
If archive files are missing -> stream built-in demo CAN frames.
If models/can_ids_random_forest.joblib is missing -> classify by demo scenario label.
```

This keeps the remote demo usable without uploading the 900 MB local `archive/` directory. Local development and final offline evaluation should still use the trained model and dataset files when available.
