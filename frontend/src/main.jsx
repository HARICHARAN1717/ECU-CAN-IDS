import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  AlertTriangle,
  BriefcaseBusiness,
  Car,
  CheckCircle2,
  CircleStop,
  Cpu,
  Download,
  Eraser,
  Gauge,
  Info,
  ListChecks,
  Moon,
  PieChart,
  Play,
  Radar,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Sun,
  Timer,
  Wifi,
  WifiOff,
} from "lucide-react";
import CarTopology from "./CarTopology.jsx";
import "./styles.css";

const SCENARIOS = ["mixed", "normal", "dos", "fuzzy", "rpm", "gear"];
const ATTACK_TYPES = ["DoS", "Fuzzy", "RPM Spoofing", "Gear Spoofing"];
const ECU_TYPES = ["Gateway ECU", "Vehicle Network", "Engine ECU", "Transmission ECU"];
const SEVERITIES = ["critical", "high", "medium"];
const MAX_FRAMES = 80;
const MAX_ALERTS = 12;
const MAX_HISTORY = 80;
const CHART_COLORS = ["#2a8bb0", "#c73535", "#2d8a58", "#c88924", "#6657a8", "#526271"];
const SCENARIO_PRESETS = [
  {
    name: "Baseline",
    scenario: "normal",
    speed: 35,
    limit: 180,
  },
  {
    name: "DoS Surge",
    scenario: "dos",
    speed: 80,
    limit: 260,
  },
  {
    name: "Mixed Incident",
    scenario: "mixed",
    speed: 45,
    limit: 360,
  },
  {
    name: "Powertrain",
    scenario: "rpm",
    speed: 50,
    limit: 260,
  },
  {
    name: "Transmission",
    scenario: "gear",
    speed: 50,
    limit: 260,
  },
];
const DEMO_GUIDE_STEPS = [
  {
    title: "1. Prove readiness",
    action: "Open the setup panel and confirm Backend, Model, and scenario checks are ready.",
    outcome: "The reviewer sees the system is connected before live traffic starts.",
  },
  {
    title: "2. Show clean baseline",
    action: "Select Baseline and start the stream for a short normal run.",
    outcome: "Frames increase while attacks stay at zero and risk remains Low.",
  },
  {
    title: "3. Trigger incident",
    action: "Select Mixed Incident or DoS Surge and start the stream.",
    outcome: "Risk, triage, timeline, affected car part, and executive brief update together.",
  },
  {
    title: "4. Explain evidence",
    action: "Click an Attack Timeline item, then a Stored Attack History row.",
    outcome: "Evidence details show CAN ID, payload, confidence, decision margin, ECU, and mitigation.",
  },
  {
    title: "5. Export proof",
    action: "Use CSV or JSON export in Stored Attack History.",
    outcome: "The demo ends with a portable incident evidence report.",
  },
];
const SCENARIO_INSIGHTS = {
  normal: {
    title: "Normal Baseline",
    expectedAttack: "No malicious attack",
    expectedEcu: "No ECU under attack",
    expectedRisk: "Low",
    note: "Use this to prove the dashboard can process benign CAN traffic without raising false alerts.",
    checks: ["Attacks remain at 0", "Attack Timeline stays empty", "Session Summary reports no malicious alerts"],
  },
  dos: {
    title: "DoS Surge",
    expectedAttack: "DoS",
    expectedEcu: "Gateway ECU",
    expectedRisk: "High or Critical",
    note: "Use this to demonstrate flooding behavior, gateway impact, and immediate triage escalation.",
    checks: ["Gateway ECU appears as the primary ECU", "Risk score rises quickly", "Triage recommends gateway rate limiting"],
  },
  fuzzy: {
    title: "Fuzzy Injection",
    expectedAttack: "Fuzzy",
    expectedEcu: "Vehicle Network",
    expectedRisk: "High",
    note: "Use this to show malformed/random CAN traffic probing the vehicle network.",
    checks: ["Vehicle Network is highlighted", "Evidence shows random CAN IDs and payloads", "Triage recommends blocking unknown IDs"],
  },
  rpm: {
    title: "RPM Spoofing",
    expectedAttack: "RPM Spoofing",
    expectedEcu: "Engine ECU",
    expectedRisk: "High",
    note: "Use this to explain powertrain signal spoofing and sensor plausibility checks.",
    checks: ["Engine ECU becomes primary", "Timeline shows RPM Spoofing", "Triage recommends RPM plausibility validation"],
  },
  gear: {
    title: "Gear Spoofing",
    expectedAttack: "Gear Spoofing",
    expectedEcu: "Transmission ECU",
    expectedRisk: "High",
    note: "Use this to explain unsafe drivetrain-state spoofing.",
    checks: ["Transmission ECU becomes primary", "Timeline shows Gear Spoofing", "Triage recommends gear-state validation"],
  },
  mixed: {
    title: "Mixed Incident",
    expectedAttack: "Multiple attack types",
    expectedEcu: "Gateway, Vehicle Network, Engine, and Transmission",
    expectedRisk: "High or Critical",
    note: "Use this as the main demo scenario because it exercises the full dashboard workflow.",
    checks: ["Multiple attack types appear", "Car-part cards receive hit markers", "History export contains mixed evidence"],
  },
};

function emptyRisk() {
  return {
    score: 0,
    level: "Low",
    recent_attack_rate: 0,
    stream_attack_rate: 0,
    repeated_can_id_count: 0,
    top_repeated_can_ids: [],
    drivers: ["Traffic is currently low risk"],
  };
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <main className="app-shell">
          <section className="panel app-error">
            <h1>Dashboard failed to render</h1>
            <p>{this.state.error.message}</p>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

function emptyStats() {
  return {
    total: 0,
    attacks: 0,
    normal: 0,
    byType: {},
    byEcu: {},
  };
}

function emptyHistoryStats() {
  return {
    total_attacks: 0,
    by_type: [],
    by_ecu: [],
    recent: [],
  };
}

function websocketUrl(scenario, speed, limit) {
  return `ws://127.0.0.1:8000/ws/can?scenario=${scenario}&speed=${speed}&limit=${limit}`;
}

function App() {
  const [theme, setTheme] = useState("light");
  const [scenario, setScenario] = useState("mixed");
  const [speed, setSpeed] = useState(30);
  const [limit, setLimit] = useState(300);
  const [status, setStatus] = useState("disconnected");
  const [frames, setFrames] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [stats, setStats] = useState(emptyStats);
  const [risk, setRisk] = useState(emptyRisk);
  const [peakRisk, setPeakRisk] = useState(emptyRisk);
  const [lastAnalysis, setLastAnalysis] = useState(null);
  const [attackHistory, setAttackHistory] = useState([]);
  const [selectedEvidence, setSelectedEvidence] = useState(null);
  const [historyStats, setHistoryStats] = useState(null);
  const [systemStatus, setSystemStatus] = useState({
    api: "checking",
    phase: "unknown",
    scenarios: [],
    attackTypes: [],
    modelPath: "unknown",
    error: "",
  });
  const [historyFilters, setHistoryFilters] = useState({
    prediction: "",
    affected_ecu: "",
    scenario: "",
    severity: "",
    min_confidence: "",
    ambiguous: "",
    search: "",
  });
  const [reportStatus, setReportStatus] = useState("");
  const socketRef = useRef(null);

  const attackRate = useMemo(() => {
    if (stats.total === 0) return "0.0";
    return ((stats.attacks / stats.total) * 100).toFixed(1);
  }, [stats]);

  const triage = useMemo(() => buildTriage(risk, alerts[0], historyStats), [risk, alerts, historyStats]);
  const sessionSummary = useMemo(
    () => buildSessionSummary(stats, alerts, peakRisk, status),
    [stats, alerts, peakRisk, status],
  );
  const scenarioInsight = SCENARIO_INSIGHTS[scenario] || SCENARIO_INSIGHTS.mixed;
  const demoReadiness = useMemo(
    () => buildDemoReadiness(systemStatus, stats, alerts, historyStats, selectedEvidence),
    [systemStatus, stats, alerts, historyStats, selectedEvidence],
  );
  const executiveBrief = useMemo(
    () => buildExecutiveBrief(risk, stats, alerts, selectedEvidence, historyStats),
    [risk, stats, alerts, selectedEvidence, historyStats],
  );
  const severityChartData = useMemo(
    () => countEventsByField(attackHistory, "severity"),
    [attackHistory],
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    fetchSystemStatus();
    fetchAttackHistory();
    return () => {
      socketRef.current?.close();
    };
  }, []);

  async function fetchSystemStatus() {
    setSystemStatus((current) => ({ ...current, api: "checking", error: "" }));
    try {
      const [healthResponse, scenariosResponse, modelResponse] = await Promise.all([
        fetch("http://127.0.0.1:8000/health"),
        fetch("http://127.0.0.1:8000/api/scenarios"),
        fetch("http://127.0.0.1:8000/api/model"),
      ]);
      if (!healthResponse.ok || !scenariosResponse.ok || !modelResponse.ok) {
        throw new Error("Backend status request failed");
      }
      const [health, scenarioData, model] = await Promise.all([
        healthResponse.json(),
        scenariosResponse.json(),
        modelResponse.json(),
      ]);
      setSystemStatus({
        api: health.status || "unknown",
        phase: health.phase || "unknown",
        scenarios: scenarioData.scenarios || [],
        attackTypes: model.attack_types || [],
        modelPath: model.model_path || "unknown",
        error: "",
      });
    } catch (error) {
      setSystemStatus({
        api: "offline",
        phase: "unavailable",
        scenarios: [],
        attackTypes: [],
        modelPath: "unavailable",
        error: error.message,
      });
    }
  }

  function attackQuery(limit = MAX_HISTORY) {
    const query = new URLSearchParams({ limit: String(limit) });
    Object.entries(historyFilters).forEach(([key, value]) => {
      const trimmed = value.trim();
      if (trimmed) query.set(key, trimmed);
    });
    return query;
  }

  async function fetchAttackHistory() {
    try {
      const query = attackQuery(MAX_HISTORY);
      const statsQuery = new URLSearchParams(query);
      statsQuery.delete("limit");
      const [eventsResponse, statsResponse] = await Promise.all([
        fetch(`http://127.0.0.1:8000/api/attacks?${query}`),
        fetch(`http://127.0.0.1:8000/api/attacks/stats?${statsQuery}`),
      ]);
      if (eventsResponse.ok) setAttackHistory(await eventsResponse.json());
      if (statsResponse.ok) setHistoryStats(await statsResponse.json());
    } catch {
      // Backend may not be running yet; the live WebSocket path will still update the UI.
    }
  }

  async function exportAttackReport(format) {
    setReportStatus("Preparing report...");
    try {
      const query = attackQuery(250);
      const response = await fetch(`http://127.0.0.1:8000/api/attacks/report?${query}`);
      if (!response.ok) throw new Error("Report request failed");
      const report = await response.json();
      const timestamp = new Date().toISOString().replaceAll(":", "-");
      if (format === "csv") {
        downloadText(`can-ids-report-${timestamp}.csv`, reportToCsv(report), "text/csv");
      } else {
        downloadText(
          `can-ids-report-${timestamp}.json`,
          JSON.stringify(report, null, 2),
          "application/json",
        );
      }
      setReportStatus(`Exported ${report.events.length} events`);
    } catch (error) {
      setReportStatus(error.message);
    }
  }

  async function clearAttackHistory() {
    const confirmed = window.confirm("Clear all stored attack history from the local SQLite database?");
    if (!confirmed) return;

    setReportStatus("Clearing stored history...");
    try {
      const response = await fetch("http://127.0.0.1:8000/api/attacks", { method: "DELETE" });
      if (!response.ok) throw new Error("Clear history request failed");
      const result = await response.json();
      setAttackHistory([]);
      setHistoryStats(emptyHistoryStats());
      setSelectedEvidence(null);
      setReportStatus(`Cleared ${result.deleted_events} stored events`);
    } catch (error) {
      setReportStatus(error.message);
    }
  }

  function updateHistoryFilter(key, value) {
    setHistoryFilters((current) => ({ ...current, [key]: value }));
  }

  function resetStreamState() {
    setFrames([]);
    setAlerts([]);
    setStats(emptyStats());
    setRisk(emptyRisk());
    setPeakRisk(emptyRisk());
    setLastAnalysis(null);
    setSelectedEvidence(null);
  }

  function startStream() {
    socketRef.current?.close();
    resetStreamState();
    setStatus("connecting");

    const socket = new WebSocket(websocketUrl(scenario, speed, limit));
    socketRef.current = socket;

    socket.onopen = () => setStatus("connected");
    socket.onclose = () => setStatus("disconnected");
    socket.onerror = () => setStatus("error");
    socket.onmessage = (message) => {
      const event = JSON.parse(message.data);

      if (event.event === "can_frame") {
        handleFrame(event);
      }

      if (event.event === "stream_complete") {
        setStatus("complete");
        fetchAttackHistory();
        socket.close();
      }

      if (event.event === "error") {
        setStatus("error");
      }
    };
  }

  function stopStream() {
    socketRef.current?.close();
    setStatus("disconnected");
  }

  function applyPreset(preset) {
    socketRef.current?.close();
    setScenario(preset.scenario);
    setSpeed(preset.speed);
    setLimit(preset.limit);
    resetStreamState();
    setStatus("disconnected");
  }

  function handleFrame(event) {
    const { frame, analysis, is_attack: isAttack, risk: riskUpdate, stored_event: storedEvent } = event;
    setLastAnalysis(analysis);
    if (riskUpdate) {
      setRisk(riskUpdate);
      setPeakRisk((current) => (riskUpdate.score > current.score ? riskUpdate : current));
    }
    setFrames((current) => [{ frame, analysis, isAttack }, ...current].slice(0, MAX_FRAMES));
    setStats((current) => ({
      total: current.total + 1,
      attacks: current.attacks + (isAttack ? 1 : 0),
      normal: current.normal + (isAttack ? 0 : 1),
      byType: {
        ...current.byType,
        [analysis.prediction]: (current.byType[analysis.prediction] || 0) + 1,
      },
      byEcu: {
        ...current.byEcu,
        [analysis.affected_ecu]: (current.byEcu[analysis.affected_ecu] || 0) + 1,
      },
    }));

    if (isAttack) {
      setAlerts((current) => [{ frame, analysis }, ...current].slice(0, MAX_ALERTS));
      if (storedEvent) {
        if (eventMatchesHistoryFilters(storedEvent, historyFilters)) {
          setAttackHistory((current) => [storedEvent, ...current].slice(0, MAX_HISTORY));
          fetchAttackHistory();
        }
      }
    }
  }

  const isConnected = status === "connected";

  return (
    <main className="app-shell">
      <section className="topbar">
        <div>
          <div className="eyebrow">AI-Powered Automotive CAN Bus IDS</div>
          <h1>Automotive Cybersecurity Command Center</h1>
        </div>
        <div className="topbar-actions">
          <button
            className="theme-toggle"
            onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            <span>{theme === "dark" ? "Light" : "Dark"}</span>
          </button>
          <div className={`connection ${status}`}>
            {isConnected ? <Wifi size={18} /> : <WifiOff size={18} />}
            <span>{status}</span>
          </div>
        </div>
      </section>

      <section className={`executive-brief ${risk.level.toLowerCase()}`}>
        <div className="executive-lead">
          <div className="panel-title">
            <BriefcaseBusiness size={18} />
            Executive Brief
          </div>
          <strong>{executiveBrief.headline}</strong>
          <p>{executiveBrief.summary}</p>
        </div>
        <div className="executive-facts">
          <ExecutiveFact label="Threat State" value={executiveBrief.threatState} />
          <ExecutiveFact label="Business Impact" value={executiveBrief.businessImpact} />
          <ExecutiveFact label="Evidence" value={executiveBrief.evidenceState} />
        </div>
      </section>

      <section className="controls">
        <label>
          Scenario
          <select value={scenario} onChange={(event) => setScenario(event.target.value)}>
            {SCENARIOS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          Speed
          <input
            type="number"
            min="1"
            max="500"
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
          />
        </label>
        <label>
          Limit
          <input
            type="number"
            min="1"
            max="10000"
            value={limit}
            onChange={(event) => setLimit(Number(event.target.value))}
          />
        </label>
        <button className="primary-button" onClick={startStream} disabled={isConnected}>
          <Play size={18} />
          Start
        </button>
        <button className="secondary-button" onClick={stopStream}>
          <CircleStop size={18} />
          Stop
        </button>
      </section>

      <section className="preset-strip">
        {SCENARIO_PRESETS.map((preset) => (
          <button
            className={preset.scenario === scenario && preset.speed === speed && preset.limit === limit ? "preset-button active" : "preset-button"}
            key={preset.name}
            onClick={() => applyPreset(preset)}
          >
            <span>{preset.name}</span>
            <strong>
              {preset.scenario} / {preset.speed} fps / {preset.limit}
            </strong>
          </button>
        ))}
      </section>

      <details className="collapsible-panel">
        <summary>
          <Info size={18} />
          Setup, Scenario Guidance, and Demo Readiness
        </summary>
        <section className={`system-status ${systemStatus.api === "ok" ? "online" : systemStatus.api}`}>
          <div className="system-status-title">
            <Server size={18} />
            <strong>System Status</strong>
          </div>
          <SystemFact label="API" value={systemStatus.api} />
          <SystemFact label="Phase" value={systemStatus.phase} />
          <SystemFact label="Scenarios" value={systemStatus.scenarios.length || "0"} />
          <SystemFact label="Attack Types" value={systemStatus.attackTypes.filter((item) => item !== "Normal").length || "0"} />
          <SystemFact label="Model" value={systemStatus.modelPath} />
          <button className="secondary-button" onClick={fetchSystemStatus}>
            <RefreshCw size={18} />
            Check
          </button>
        </section>
        {systemStatus.error ? <div className="system-error">Backend status check failed: {systemStatus.error}</div> : null}

        <section className="panel scenario-insight-panel">
          <div className="panel-title">
            <Info size={18} />
            Scenario Insight
          </div>
          <div className="scenario-insight-layout">
            <div className="scenario-insight-main">
              <span>{scenario}</span>
              <strong>{scenarioInsight.title}</strong>
              <p>{scenarioInsight.note}</p>
            </div>
            <div className="scenario-insight-facts">
              <ScenarioFact label="Expected Attack" value={scenarioInsight.expectedAttack} />
              <ScenarioFact label="Expected ECU" value={scenarioInsight.expectedEcu} />
              <ScenarioFact label="Expected Risk" value={scenarioInsight.expectedRisk} />
            </div>
            <div className="scenario-checks">
              <strong>What to verify</strong>
              {scenarioInsight.checks.map((check) => (
                <span key={check}>{check}</span>
              ))}
            </div>
          </div>
        </section>

        <section className="panel readiness-panel">
          <div className="panel-title">
            <CheckCircle2 size={18} />
            Demo Readiness
          </div>
          <div className="readiness-layout">
            {demoReadiness.map((item) => (
              <div className={item.ready ? "readiness-item ready" : "readiness-item"} key={item.label}>
                <span>{item.label}</span>
                <strong>{item.ready ? "Ready" : "Pending"}</strong>
                <p>{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel demo-guide-panel">
          <div className="panel-title">
            <BriefcaseBusiness size={18} />
            Executive Demo Guide
          </div>
          <div className="demo-guide-layout">
            {DEMO_GUIDE_STEPS.map((step) => (
              <article className="demo-guide-step" key={step.title}>
                <strong>{step.title}</strong>
                <span>{step.action}</span>
                <p>{step.outcome}</p>
              </article>
            ))}
          </div>
        </section>
      </details>

      <section className="metrics-grid">
        <Metric icon={<Activity />} label="Frames" value={stats.total} />
        <Metric icon={<AlertTriangle />} label="Attacks" value={stats.attacks} danger />
        <Metric icon={<ShieldCheck />} label="Normal" value={stats.normal} />
        <Metric icon={<Gauge />} label="Attack Rate" value={`${attackRate}%`} />
      </section>

      <section className={`panel risk-panel ${risk.level.toLowerCase()}`}>
        <div className="panel-title">
          <Radar size={18} />
          Live Risk Score
        </div>
        <div className="risk-layout">
          <div className="risk-score-block">
            <div className="risk-meter" style={{ "--risk-score": `${risk.score}%` }}>
              <span>{risk.score}</span>
            </div>
            <div>
              <span className="risk-label">Current Risk</span>
              <strong>{risk.level}</strong>
              <p>{risk.drivers[0]}</p>
            </div>
          </div>
          <div className="risk-detail-grid">
            <RiskFact label="Recent Attack Rate" value={`${risk.recent_attack_rate}%`} />
            <RiskFact label="Stream Attack Rate" value={`${risk.stream_attack_rate}%`} />
            <RiskFact label="Repeated CAN ID Hits" value={risk.repeated_can_id_count} />
          </div>
          <div className="risk-drivers">
            <strong>Risk Drivers</strong>
            {risk.drivers.map((driver) => (
              <span key={driver}>{driver}</span>
            ))}
          </div>
          <div className="risk-drivers">
            <strong>Repeated IDs</strong>
            {risk.top_repeated_can_ids.length === 0 ? (
              <span>No repeated malicious IDs yet</span>
            ) : (
              risk.top_repeated_can_ids.map((item) => (
                <span key={item.can_id}>
                  CAN {item.can_id}: {item.count}
                </span>
              ))
            )}
          </div>
        </div>
      </section>

      <section className={`panel triage-panel ${triage.priority.toLowerCase()}`}>
        <div className="panel-title">
          <ListChecks size={18} />
          Incident Triage
        </div>
        <div className="triage-layout">
          <div className="triage-summary">
            <span className="triage-label">Priority</span>
            <strong>{triage.priority}</strong>
            <p>{triage.summary}</p>
          </div>
          <div className="triage-facts">
            <TriageFact label="Latest Attack" value={triage.attackType} />
            <TriageFact label="Model Confidence" value={triage.confidence} />
            <TriageFact label="Decision Margin" value={triage.margin} />
            <TriageFact label="Affected ECU" value={triage.affectedEcu} />
            <TriageFact label="Stored Evidence" value={triage.evidenceCount} />
          </div>
          <ol className="triage-actions">
            {triage.actions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ol>
        </div>
      </section>

      <details className="collapsible-panel compact">
        <summary>
          <PieChart size={18} />
          Session Summary
        </summary>
        <section className="panel session-panel">
          <div className="session-layout">
            <SessionFact label="Run State" value={sessionSummary.runState} />
            <SessionFact label="Peak Risk" value={`${sessionSummary.peakRiskScore} / ${sessionSummary.peakRiskLevel}`} danger={sessionSummary.peakRiskScore >= 60} />
            <SessionFact label="Dominant Attack" value={sessionSummary.dominantAttack} danger={sessionSummary.dominantAttack !== "None"} />
            <SessionFact label="Primary ECU" value={sessionSummary.primaryEcu} />
            <div className="session-narrative">
              <strong>Analyst Note</strong>
              <p>{sessionSummary.note}</p>
            </div>
          </div>
        </section>
      </details>

      <section className="panel timeline-panel">
        <div className="panel-title">
          <Timer size={18} />
          Attack Timeline
        </div>
        <div className="timeline-list">
          {alerts.length === 0 ? (
            <div className="empty-state">No malicious events in the current session.</div>
          ) : (
            alerts.slice(0, 8).map((alert, index) => (
              <button
                className="timeline-item"
                key={`${alert.frame.sequence}-${index}`}
                onClick={() => setSelectedEvidence(evidenceFromAlert(alert))}
              >
                <div className="timeline-marker">{alerts.length - index}</div>
                <div>
                  <strong>{alert.analysis.prediction}</strong>
                  <span>
                    Seq {alert.frame.sequence} / CAN {alert.frame.can_id} / {alert.analysis.affected_ecu} / {formatConfidence(alert.analysis.confidence)}
                  </span>
                  <p>{alert.analysis.mitigation}</p>
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      <section className="panel evidence-panel">
        <div className="panel-title">
          <Search size={18} />
          Evidence Details
        </div>
        {selectedEvidence ? (
          <div className="evidence-layout">
            <div className="evidence-primary">
              <span>{selectedEvidence.source}</span>
              <strong>{selectedEvidence.prediction}</strong>
              {selectedEvidence.isAmbiguous ? <em>Ambiguous model decision</em> : null}
              <p>{selectedEvidence.mitigation}</p>
            </div>
            <div className="evidence-grid">
              <EvidenceFact label="Detected" value={selectedEvidence.detectedAt} />
              <EvidenceFact label="Scenario" value={selectedEvidence.scenario} />
              <EvidenceFact label="Sequence" value={selectedEvidence.sequence} />
              <EvidenceFact label="CAN ID" value={selectedEvidence.canId} />
              <EvidenceFact label="DLC" value={selectedEvidence.dlc} />
              <EvidenceFact label="Payload" value={selectedEvidence.payload} />
              <EvidenceFact label="Confidence" value={selectedEvidence.confidence} />
              <EvidenceFact label="Decision Margin" value={selectedEvidence.margin} />
              <EvidenceFact label="Affected ECU" value={selectedEvidence.affectedEcu} />
              <EvidenceFact label="Car Part" value={selectedEvidence.carPart} />
              <EvidenceFact label="Severity" value={selectedEvidence.severity} />
            </div>
            <ProbabilityBreakdown probabilities={selectedEvidence.probabilities} />
          </div>
        ) : (
          <div className="empty-state">Click an attack timeline item or stored-history row to inspect evidence.</div>
        )}
      </section>

      <section className="panel topology-panel">
        <div className="panel-title">
          <Car size={18} />
          Attack Impact By Car Part
        </div>
        <CarTopology
          activeEcu={lastAnalysis?.affected_ecu}
          attackType={lastAnalysis?.prediction}
          attackEvents={alerts}
        />
      </section>

      <section className="panel analytics-panel">
        <div className="panel-title">
          <PieChart size={18} />
          Attack Analytics
        </div>
        <div className="analytics-layout">
          <AttackDonutChart title="Attack Type Share" data={historyStats?.by_type || []} labelKey="prediction" />
          <AttackBarChart title="Attack Type Counts" data={historyStats?.by_type || []} labelKey="prediction" />
          <AttackBarChart title="Affected ECUs" data={historyStats?.by_ecu || []} labelKey="affected_ecu" />
          <AttackBarChart title="Severity Distribution" data={severityChartData} labelKey="severity" />
        </div>
      </section>

      <details className="collapsible-panel compact">
        <summary>
          <AlertTriangle size={18} />
          Secondary Alert and ECU Details
        </summary>
        <section className="main-grid">
          <div className="panel alerts-panel">
            <div className="panel-title">
              <AlertTriangle size={18} />
              Attack Alerts
            </div>
            <div className="alert-list">
              {alerts.length === 0 ? (
                <div className="empty-state">No attack alerts yet.</div>
              ) : (
                alerts.map((alert, index) => (
                  <article className="alert-item" key={`${alert.frame.sequence}-${index}`}>
                    <div>
                      <strong>{alert.analysis.prediction}</strong>
                      <span>CAN ID {alert.frame.can_id} / {formatConfidence(alert.analysis.confidence)}</span>
                    </div>
                    <div className="severity">{alert.analysis.severity}</div>
                    <p>{alert.analysis.mitigation}</p>
                  </article>
                ))
              )}
            </div>
          </div>

          <div className="panel ecu-panel">
            <div className="panel-title">
              <Car size={18} />
              Affected System
            </div>
            <div className="ecu-focus">
              <Cpu size={32} />
              <div>
                <span>Current ECU</span>
                <strong>{lastAnalysis?.affected_ecu || "Waiting for stream"}</strong>
                <p>{lastAnalysis?.car_part || "Start the stream to classify CAN traffic."}</p>
              </div>
            </div>
            <div className="distribution">
              {Object.entries(stats.byType).map(([type, count]) => (
                <div className="distribution-row" key={type}>
                  <span>{type}</span>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>
      </details>

      <details className="collapsible-panel compact history-collapsible">
        <summary>
          <AlertTriangle size={18} />
          Stored Attack History
        </summary>
        <section className="panel history-panel">
        <div className="history-toolbar">
          <label>
            Attack
            <select value={historyFilters.prediction} onChange={(event) => updateHistoryFilter("prediction", event.target.value)}>
              <option value="">All attacks</option>
              {ATTACK_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            ECU
            <select value={historyFilters.affected_ecu} onChange={(event) => updateHistoryFilter("affected_ecu", event.target.value)}>
              <option value="">All ECUs</option>
              {ECU_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            Scenario
            <select value={historyFilters.scenario} onChange={(event) => updateHistoryFilter("scenario", event.target.value)}>
              <option value="">All scenarios</option>
              {SCENARIOS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            Severity
            <select value={historyFilters.severity} onChange={(event) => updateHistoryFilter("severity", event.target.value)}>
              <option value="">All severities</option>
              {SEVERITIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            Min Confidence
            <input
              type="number"
              min="0"
              max="100"
              value={historyFilters.min_confidence}
              placeholder="0-100"
              onChange={(event) => updateHistoryFilter("min_confidence", event.target.value)}
            />
          </label>
          <label>
            Ambiguity
            <select value={historyFilters.ambiguous} onChange={(event) => updateHistoryFilter("ambiguous", event.target.value)}>
              <option value="">All decisions</option>
              <option value="true">Ambiguous only</option>
              <option value="false">Decisive only</option>
            </select>
          </label>
          <label className="history-search">
            Search
            <span>
              <Search size={17} />
              <input
                type="search"
                value={historyFilters.search}
                placeholder="CAN ID, payload, ECU"
                onChange={(event) => updateHistoryFilter("search", event.target.value)}
              />
            </span>
          </label>
          <button className="secondary-button" onClick={fetchAttackHistory}>
            <RefreshCw size={18} />
            Apply
          </button>
          <button className="danger-button" onClick={clearAttackHistory}>
            <Eraser size={18} />
            Clear
          </button>
          <button className="secondary-button" onClick={() => exportAttackReport("csv")}>
            <Download size={18} />
            CSV
          </button>
          <button className="primary-button" onClick={() => exportAttackReport("json")}>
            <Download size={18} />
            JSON
          </button>
        </div>
        {reportStatus ? <div className="report-status">{reportStatus}</div> : null}
        <div className="history-summary">
          <Metric icon={<AlertTriangle />} label="Stored Attacks" value={historyStats?.total_attacks || attackHistory.length} danger />
          <div className="history-breakdown">
            <strong>Most Frequent Attack Types</strong>
            {(historyStats?.by_type || []).slice(0, 4).map((item) => (
              <div className="history-breakdown-row" key={item.prediction}>
                <span>{item.prediction}</span>
                <b>{item.count}</b>
              </div>
            ))}
            {!historyStats?.by_type?.length ? <span className="muted-text">No stored attacks yet.</span> : null}
          </div>
          <div className="history-breakdown">
            <strong>Most Affected ECUs</strong>
            {(historyStats?.by_ecu || []).slice(0, 4).map((item) => (
              <div className="history-breakdown-row" key={item.affected_ecu}>
                <span>{item.affected_ecu}</span>
                <b>{item.count}</b>
              </div>
            ))}
            {!historyStats?.by_ecu?.length ? <span className="muted-text">No stored ECUs yet.</span> : null}
          </div>
        </div>
        <div className="table-wrap history-table">
          <table>
            <thead>
              <tr>
                <th>Detected</th>
                <th>Attack</th>
                <th>CAN ID</th>
                <th>Confidence</th>
                <th>Margin</th>
                <th>Payload</th>
                <th>ECU</th>
                <th>Mitigation</th>
              </tr>
            </thead>
            <tbody>
              {attackHistory.map((event) => (
                <tr className="attack-row selectable-row" key={event.id} onClick={() => setSelectedEvidence(evidenceFromStoredEvent(event))}>
                  <td>{formatDetectedAt(event.detected_at)}</td>
                  <td>{event.prediction}</td>
                  <td>{event.can_id}</td>
                  <td>{formatConfidence(event.confidence)}</td>
                  <td>{formatConfidence(event.confidence_margin)}</td>
                  <td>{event.payload.join(" ")}</td>
                  <td>{event.affected_ecu}</td>
                  <td>{event.mitigation}</td>
                </tr>
              ))}
              {attackHistory.length === 0 ? (
                <tr>
                  <td colSpan="8">No stored attack events yet. Start a malicious scenario to populate history.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        </section>
      </details>

      <details className="collapsible-panel compact">
        <summary>
          <Activity size={18} />
          Raw Live CAN Frames
        </summary>
        <section className="panel frame-panel">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Seq</th>
                  <th>CAN ID</th>
                  <th>DLC</th>
                  <th>Payload</th>
                  <th>Prediction</th>
                  <th>Confidence</th>
                  <th>ECU</th>
                </tr>
              </thead>
              <tbody>
                {frames.map((item, index) => (
                  <tr className={item.isAttack ? "attack-row" : ""} key={`${item.frame.sequence}-${index}`}>
                    <td>{item.frame.sequence}</td>
                    <td>{item.frame.can_id}</td>
                    <td>{item.frame.dlc}</td>
                    <td>{item.frame.payload.join(" ")}</td>
                    <td>{item.analysis.prediction}</td>
                    <td>{formatConfidence(item.analysis.confidence)}</td>
                    <td>{item.analysis.affected_ecu}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </details>
    </main>
  );
}

function formatDetectedAt(value) {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function downloadText(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function reportToCsv(report) {
  const headers = [
    "detected_at",
    "scenario",
    "sequence",
    "can_id",
    "dlc",
    "payload",
    "prediction",
    "confidence",
    "confidence_margin",
    "is_ambiguous",
    "class_probabilities",
    "affected_ecu",
    "car_part",
    "severity",
    "mitigation",
  ];
  const rows = report.events.map((event) =>
    headers.map((header) => csvCell(csvReportValue(event, header))),
  );
  return [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
}

function csvReportValue(event, header) {
  if (header === "payload") return event.payload.join(" ");
  if (header === "class_probabilities") return JSON.stringify(event.class_probabilities || {});
  return event[header];
}

function csvCell(value) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}

function evidenceFromAlert(alert) {
  return {
    source: "Live timeline evidence",
    detectedAt: formatAttackTimestamp(alert.frame.timestamp),
    scenario: alert.frame.source_label || "Current stream",
    sequence: alert.frame.sequence,
    canId: alert.frame.can_id,
    dlc: alert.frame.dlc,
    payload: alert.frame.payload.join(" "),
    prediction: alert.analysis.prediction,
    confidence: formatConfidence(alert.analysis.confidence),
    margin: formatConfidence(alert.analysis.confidence_margin),
    isAmbiguous: alert.analysis.is_ambiguous,
    probabilities: alert.analysis.class_probabilities || {},
    affectedEcu: alert.analysis.affected_ecu,
    carPart: alert.analysis.car_part,
    severity: alert.analysis.severity,
    mitigation: alert.analysis.mitigation,
  };
}

function evidenceFromStoredEvent(event) {
  return {
    source: "Stored attack history",
    detectedAt: formatDetectedAt(event.detected_at),
    scenario: event.scenario,
    sequence: event.sequence,
    canId: event.can_id,
    dlc: event.dlc,
    payload: event.payload.join(" "),
    prediction: event.prediction,
    confidence: formatConfidence(event.confidence),
    margin: formatConfidence(event.confidence_margin),
    isAmbiguous: event.is_ambiguous,
    probabilities: event.class_probabilities || {},
    affectedEcu: event.affected_ecu,
    carPart: event.car_part,
    severity: event.severity,
    mitigation: event.mitigation,
  };
}

function formatAttackTimestamp(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value || "Current stream";
  return new Date(numeric * 1000).toLocaleString();
}

function formatConfidence(value) {
  if (value === null || value === undefined || value === "") return "Not available";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "Not available";
  return `${numeric.toFixed(1)}%`;
}

function eventMatchesHistoryFilters(event, filters) {
  const exactFilters = ["prediction", "affected_ecu", "scenario", "severity", "ambiguous"];
  const exactMatch = exactFilters.every((key) => {
    const value = filters[key].trim();
    if (!value) return true;
    if (key === "ambiguous") return String(Boolean(event.is_ambiguous)) === value;
    return String(event[key] || "") === value;
  });
  if (!exactMatch) return false;

  const minConfidence = Number(filters.min_confidence);
  if (Number.isFinite(minConfidence) && minConfidence > 0 && Number(event.confidence || 0) < minConfidence) {
    return false;
  }

  const search = filters.search.trim().toLowerCase();
  if (!search) return true;

  return [
    event.can_id,
    event.payload?.join(" "),
    event.prediction,
    event.affected_ecu,
    event.mitigation,
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(search));
}

function buildTriage(risk, latestAlert, historyStats) {
  const analysis = latestAlert?.analysis;
  const frame = latestAlert?.frame;
  const priority = triagePriority(risk.level);
  const attackType = analysis?.prediction || "No active attack";
  const confidence = analysis ? formatConfidence(analysis.confidence) : "Not available";
  const margin = analysis ? formatConfidence(analysis.confidence_margin) : "Not available";
  const affectedEcu = analysis?.affected_ecu || "Waiting for stream";
  const evidenceCount = historyStats?.total_attacks || 0;

  if (!analysis) {
    return {
      priority,
      attackType,
      confidence,
      margin,
      affectedEcu,
      evidenceCount,
      summary: "Start a scenario to classify traffic and generate incident response steps.",
      actions: [
        "Run a mixed or attack scenario.",
        "Watch the live risk score and affected car part.",
        "Export CSV or JSON evidence after attack history is populated.",
      ],
    };
  }

  return {
    priority,
    attackType,
    confidence,
    margin,
    affectedEcu,
    evidenceCount,
    summary: `${attackType} detected on CAN ID ${frame.can_id}; ${affectedEcu} is the current response target.`,
    actions: responseActions(analysis, risk),
  };
}

function triagePriority(level) {
  if (level === "Critical") return "Immediate";
  if (level === "High") return "High";
  if (level === "Medium") return "Monitor";
  return "Routine";
}

function responseActions(analysis, risk) {
  const common = [
    `Preserve evidence for ${analysis.prediction} before clearing the stream.`,
    analysis.mitigation,
  ];

  if (analysis.prediction === "DoS") {
    common.unshift("Rate-limit the repeated high-volume CAN ID at the gateway.");
  } else if (analysis.prediction === "Fuzzy") {
    common.unshift("Block unknown CAN IDs and quarantine the suspicious transmitter.");
  } else if (analysis.prediction === "RPM Spoofing") {
    common.unshift("Cross-check RPM against physical sensor plausibility.");
  } else if (analysis.prediction === "Gear Spoofing") {
    common.unshift("Validate gear state against speed and RPM before accepting control logic.");
  }

  if (risk.score >= 80) {
    common.push("Escalate immediately because live risk is critical.");
  } else {
    common.push("Continue monitoring repeated CAN IDs and attack rate.");
  }

  return common;
}

function buildSessionSummary(stats, alerts, peakRisk, status) {
  const dominantAttack = topEntry(stats.byType, "Normal");
  const primaryEcu = topEntry(stats.byEcu, "None");
  const attackCount = stats.attacks;
  const totalFrames = stats.total;
  const attackRate = totalFrames ? ((attackCount / totalFrames) * 100).toFixed(1) : "0.0";

  if (totalFrames === 0) {
    return {
      runState: status,
      peakRiskScore: 0,
      peakRiskLevel: "Low",
      dominantAttack: "None",
      primaryEcu: "None",
      note: "No stream data has been captured in this session yet.",
    };
  }

  return {
    runState: status,
    peakRiskScore: peakRisk.score,
    peakRiskLevel: peakRisk.level,
    dominantAttack: dominantAttack === "Normal" ? "None" : dominantAttack,
    primaryEcu: primaryEcu === "None" ? "No ECU under attack" : primaryEcu,
    note:
      alerts.length === 0
        ? `${totalFrames} frames were classified with no malicious alerts.`
        : `${attackCount} attacks were detected across ${totalFrames} frames (${attackRate}% attack rate). The strongest observed risk was ${peakRisk.level}.`,
  };
}

function buildDemoReadiness(systemStatus, stats, alerts, historyStats, selectedEvidence) {
  return [
    {
      label: "Backend",
      ready: systemStatus.api === "ok",
      detail: systemStatus.api === "ok" ? `API phase ${systemStatus.phase}` : "Start the FastAPI backend.",
    },
    {
      label: "Model",
      ready: systemStatus.modelPath !== "unknown" && systemStatus.modelPath !== "unavailable",
      detail: systemStatus.modelPath,
    },
    {
      label: "Live Stream",
      ready: stats.total > 0,
      detail: stats.total > 0 ? `${stats.total} frames processed this session.` : "Start a scenario stream.",
    },
    {
      label: "Attack Evidence",
      ready: alerts.length > 0,
      detail: alerts.length > 0 ? `${alerts.length} live alerts captured.` : "Run an attack scenario.",
    },
    {
      label: "Stored History",
      ready: (historyStats?.total_attacks || 0) > 0,
      detail: (historyStats?.total_attacks || 0) > 0 ? `${historyStats.total_attacks} stored events available.` : "Store attacks by running a malicious scenario.",
    },
    {
      label: "Drilldown",
      ready: Boolean(selectedEvidence),
      detail: selectedEvidence ? `${selectedEvidence.prediction} evidence selected.` : "Click a timeline item or history row.",
    },
  ];
}

function buildExecutiveBrief(risk, stats, alerts, selectedEvidence, historyStats) {
  if (stats.total === 0) {
    return {
      headline: "Ready to demonstrate live vehicle-network intrusion detection.",
      summary: "Choose a preset and start the stream. The dashboard will detect attacks, score risk, map vehicle impact, and preserve evidence.",
      threatState: "Awaiting stream",
      businessImpact: "Demo ready",
      evidenceState: `${historyStats?.total_attacks || 0} stored events`,
    };
  }

  const latestAttack = alerts[0]?.analysis?.prediction || "No attack detected";
  const impact = alerts[0]?.analysis?.car_part || "No affected vehicle system";
  return {
    headline: risk.score >= 60 ? `${risk.level} vehicle cyber risk detected.` : "Vehicle network currently operating within expected risk.",
    summary:
      alerts.length > 0
        ? `${latestAttack} is affecting ${impact}. Evidence is available for analyst review and export.`
        : `${stats.total} frames processed with no malicious alerts in this run.`,
    threatState: `${risk.score} / ${risk.level}`,
    businessImpact: alerts.length > 0 ? "Contain and document" : "Normal operation",
    evidenceState: selectedEvidence ? "Drilldown selected" : `${alerts.length} live alerts`,
  };
}

function topEntry(values, fallback) {
  const entries = Object.entries(values).filter(([key]) => key !== "Normal" && key !== "None");
  if (entries.length === 0) return fallback;
  return entries.sort((first, second) => second[1] - first[1])[0][0];
}

function countEventsByField(events, field) {
  const counts = new Map();
  events.forEach((event) => {
    const label = event[field] || "Unknown";
    counts.set(label, (counts.get(label) || 0) + 1);
  });
  return Array.from(counts, ([label, count]) => ({ [field]: label, count })).sort(
    (first, second) => second.count - first.count,
  );
}

function AttackDonutChart({ title, data, labelKey }) {
  const rows = (data || []).filter((item) => Number(item.count) > 0).slice(0, CHART_COLORS.length);
  const total = rows.reduce((sum, item) => sum + Number(item.count || 0), 0);
  const gradient = donutGradient(rows);

  return (
    <article className="chart-card donut-card">
      <strong>{title}</strong>
      {rows.length === 0 ? (
        <span className="muted-text">No attack data available yet.</span>
      ) : (
        <>
          <div className="multi-donut" style={{ "--donut-gradient": gradient }}>
            <span>{total}</span>
            <small>stored</small>
          </div>
          <div className="donut-legend">
            {rows.map((item, index) => {
              const label = item[labelKey] || "Unknown";
              const percentage = total ? Math.round((Number(item.count) / total) * 100) : 0;
              return (
                <span key={label}>
                  <i style={{ background: CHART_COLORS[index] }} />
                  {label}: {percentage}%
                </span>
              );
            })}
          </div>
        </>
      )}
    </article>
  );
}

function donutGradient(rows) {
  const total = rows.reduce((sum, item) => sum + Number(item.count || 0), 0);
  let cursor = 0;
  const segments = rows.map((item, index) => {
    const value = Number(item.count || 0);
    const start = cursor;
    const end = cursor + (value / Math.max(total, 1)) * 100;
    cursor = end;
    return `${CHART_COLORS[index]} ${start.toFixed(1)}% ${end.toFixed(1)}%`;
  });
  return `conic-gradient(${segments.join(", ")})`;
}

function AttackBarChart({ title, data, labelKey }) {
  const rows = (data || []).slice(0, 5);
  const maxCount = Math.max(...rows.map((item) => Number(item.count) || 0), 1);

  return (
    <article className="chart-card">
      <strong>{title}</strong>
      {rows.length === 0 ? (
        <span className="muted-text">No attack data available yet.</span>
      ) : (
        <div className="bar-chart">
          {rows.map((item) => {
            const count = Number(item.count) || 0;
            const label = item[labelKey] || "Unknown";
            return (
              <div className="bar-row" key={label}>
                <div>
                  <span>{label}</span>
                  <b>{count}</b>
                </div>
                <meter min="0" max={maxCount} value={count} />
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

function Metric({ icon, label, value, danger = false }) {
  return (
    <article className={`metric ${danger ? "danger" : ""}`}>
      <div>{React.cloneElement(icon, { size: 20 })}</div>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function RiskFact({ label, value }) {
  return (
    <div className="risk-fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function TriageFact({ label, value }) {
  return (
    <div className="triage-fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function SessionFact({ label, value, danger = false }) {
  return (
    <div className={`session-fact ${danger ? "danger" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function EvidenceFact({ label, value }) {
  return (
    <div className="evidence-fact">
      <span>{label}</span>
      <strong>{value || "Not available"}</strong>
    </div>
  );
}

function ProbabilityBreakdown({ probabilities }) {
  const entries = Object.entries(probabilities || {}).sort((first, second) => second[1] - first[1]);
  return (
    <div className="probability-breakdown">
      <strong>Class Probability Breakdown</strong>
      {entries.length === 0 ? (
        <span className="muted-text">No probability breakdown stored for this evidence item.</span>
      ) : (
        entries.map(([label, value]) => (
          <div className="probability-row" key={label}>
            <div>
              <span>{label}</span>
              <b>{formatConfidence(value)}</b>
            </div>
            <meter min="0" max="100" value={Number(value) || 0} />
          </div>
        ))
      )}
    </div>
  );
}

function SystemFact({ label, value }) {
  return (
    <div className="system-fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ExecutiveFact({ label, value }) {
  return (
    <div className="executive-fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ScenarioFact({ label, value }) {
  return (
    <div className="scenario-fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
