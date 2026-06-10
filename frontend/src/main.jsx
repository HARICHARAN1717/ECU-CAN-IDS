import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  AlertTriangle,
  Bot,
  BrainCircuit,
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
  Mic,
  MicOff,
  Moon,
  PieChart,
  Play,
  Radar,
  RefreshCw,
  Search,
  Send,
  Server,
  ShieldCheck,
  Sun,
  Timer,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import CarTopology from "./CarTopology.jsx";
import "./styles.css";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const WS_BASE_URL = (import.meta.env.VITE_WS_BASE_URL || API_BASE_URL.replace(/^http/, "ws")).replace(/\/$/, "");
const SCENARIOS = ["mixed", "normal", "dos", "fuzzy", "rpm", "gear"];
const ATTACK_TYPES = ["DoS", "Fuzzy", "RPM Spoofing", "Gear Spoofing"];
const ECU_TYPES = ["Gateway ECU", "Vehicle Network", "Engine ECU", "Transmission ECU"];
const SEVERITIES = ["critical", "high", "medium"];
const MAX_FRAMES = 80;
const MAX_ALERTS = 12;
const MAX_HISTORY = 80;
const MAX_DINGU_MESSAGES = 20;
const CHART_COLORS = ["#2a8bb0", "#c73535", "#2d8a58", "#c88924", "#6657a8", "#526271"];
const DINGU_QUICK_PROMPTS = [
  "How do I run the project?",
  "Explain the current risk",
  "What dataset trained the model?",
  "How should I demo this?",
];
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
    expectedAttack: "Clean baseline traffic",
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

function emptyAiSummary() {
  return {
    status: "idle",
    headline: "AI analyst is waiting for evidence.",
    assessment: "Run a scenario or refresh stored history to generate an incident assessment.",
    confidence_note: "No evidence has been analyzed yet.",
    dominant_attack: "None",
    primary_ecu: "None",
    recommended_actions: [],
    evidence_used: 0,
    filters: {},
  };
}

function initialDinguMessages() {
  return [
    {
      role: "assistant",
      text: "Hi, I am Dingu. I answer questions about this CAN IDS project: setup, dataset, model, scenarios, risk, evidence, exports, APIs, and the demo flow.",
    },
  ];
}

function websocketUrl(scenario, speed, limit) {
  return `${WS_BASE_URL}/ws/can?scenario=${scenario}&speed=${speed}&limit=${limit}`;
}

function apiUrl(path) {
  return `${API_BASE_URL}${path}`;
}

function App() {
  const [theme, setTheme] = useState("light");
  const [view, setView] = useState("launch");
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
  const [aiSummary, setAiSummary] = useState(emptyAiSummary);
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
  const [dinguOpen, setDinguOpen] = useState(false);
  const [dinguInput, setDinguInput] = useState("");
  const [dinguMessages, setDinguMessages] = useState(initialDinguMessages);
  const [dinguListening, setDinguListening] = useState(false);
  const [dinguVoiceStatus, setDinguVoiceStatus] = useState("");
  const socketRef = useRef(null);
  const recognitionRef = useRef(null);
  const autoOpenImpactRef = useRef(false);

  const attackRate = useMemo(() => {
    if (stats.total === 0) return "0.0";
    return ((stats.attacks / stats.total) * 100).toFixed(1);
  }, [stats]);

  const triage = useMemo(() => buildTriage(risk, alerts[0], historyStats), [risk, alerts, historyStats]);
  const vehicleIntelligence = useMemo(
    () => buildVehicleIntelligence(alerts[0], risk, status),
    [alerts, risk, status],
  );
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
    fetchAiSummary();
    return () => {
      socketRef.current?.close();
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
    };
  }, []);

  async function fetchSystemStatus() {
    setSystemStatus((current) => ({ ...current, api: "checking", error: "" }));
    try {
      const [healthResponse, scenariosResponse, modelResponse] = await Promise.all([
        fetch(apiUrl("/health")),
        fetch(apiUrl("/api/scenarios")),
        fetch(apiUrl("/api/model")),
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
        fetch(apiUrl(`/api/attacks?${query}`)),
        fetch(apiUrl(`/api/attacks/stats?${statsQuery}`)),
      ]);
      if (eventsResponse.ok) setAttackHistory(await eventsResponse.json());
      if (statsResponse.ok) setHistoryStats(await statsResponse.json());
    } catch {
      // Backend may not be running yet; the live WebSocket path will still update the UI.
    }
  }

  async function fetchAiSummary() {
    try {
      const query = attackQuery(50);
      const response = await fetch(apiUrl(`/api/ai/incident-summary?${query}`));
      if (!response.ok) throw new Error("AI analyst request failed");
      setAiSummary(await response.json());
    } catch (error) {
      setAiSummary({
        ...emptyAiSummary(),
        status: "offline",
        headline: "AI analyst is unavailable.",
        assessment: error.message,
      });
    }
  }

  function refreshHistoryAndAi() {
    fetchAttackHistory();
    fetchAiSummary();
  }

  async function exportAttackReport(format) {
    setReportStatus("Preparing report...");
    try {
      const query = attackQuery(250);
      const response = await fetch(apiUrl(`/api/attacks/report?${query}`));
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
      const response = await fetch(apiUrl("/api/attacks"), { method: "DELETE" });
      if (!response.ok) throw new Error("Clear history request failed");
      const result = await response.json();
      setAttackHistory([]);
      setHistoryStats(emptyHistoryStats());
      setAiSummary(emptyAiSummary());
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

  function startStream(options = {}) {
    const runScenario = options.scenario || scenario;
    const runSpeed = options.speed || speed;
    const runLimit = options.limit || limit;

    socketRef.current?.close();
    autoOpenImpactRef.current = Boolean(options.autoOpenImpact);
    setScenario(runScenario);
    setSpeed(runSpeed);
    setLimit(runLimit);
    resetStreamState();
    setStatus("connecting");

    const socket = new WebSocket(websocketUrl(runScenario, runSpeed, runLimit));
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
        fetchAiSummary();
        socket.close();
      }

      if (event.event === "error") {
        setStatus("error");
      }
    };
  }

  function stopStream() {
    socketRef.current?.close();
    autoOpenImpactRef.current = false;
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

  function runPreset(preset) {
    startStream({
      scenario: preset.scenario,
      speed: preset.speed,
      limit: preset.limit,
      autoOpenImpact: true,
    });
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
      if (autoOpenImpactRef.current) {
        autoOpenImpactRef.current = false;
        window.setTimeout(() => setView("impact"), 850);
      }
      setAlerts((current) => [{ frame, analysis }, ...current].slice(0, MAX_ALERTS));
      if (storedEvent) {
        if (eventMatchesHistoryFilters(storedEvent, historyFilters)) {
          setAttackHistory((current) => [storedEvent, ...current].slice(0, MAX_HISTORY));
          fetchAttackHistory();
          fetchAiSummary();
        }
      }
    }
  }

  function buildDinguContext() {
    return {
      status,
      scenario,
      speed,
      limit,
      stats,
      risk,
      alerts,
      historyStats,
      systemStatus,
      aiSummary,
      selectedEvidence,
    };
  }

  function submitDinguQuestion(rawQuestion, options = {}) {
    const question = rawQuestion.trim();
    if (!question) return;

    const answer = answerDinguQuestion(question, buildDinguContext());
    setDinguMessages((current) =>
      [
        ...current,
        { role: "user", text: question },
        { role: "assistant", text: answer },
      ].slice(-MAX_DINGU_MESSAGES),
    );
    setDinguInput("");
    if (options.speak) {
      speakDinguAnswer(answer);
    } else {
      window.speechSynthesis?.cancel();
    }
  }

  function askDingu(event) {
    event.preventDefault();
    submitDinguQuestion(dinguInput);
  }

  function askDinguQuickPrompt(prompt) {
    setDinguOpen(true);
    submitDinguQuestion(prompt);
  }

  function startDinguVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setDinguVoiceStatus("Voice input is not supported in this browser.");
      return;
    }

    recognitionRef.current?.stop();
    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setDinguOpen(true);
      setDinguListening(true);
      setDinguVoiceStatus("Listening...");
    };
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || "")
        .join(" ")
        .trim();
      if (transcript) {
        setDinguVoiceStatus("");
        setDinguInput(transcript);
        submitDinguQuestion(transcript, { speak: true });
      }
    };
    recognition.onerror = () => {
      setDinguVoiceStatus("Voice input failed. Try again or type your question.");
    };
    recognition.onend = () => {
      setDinguListening(false);
    };
    recognition.start();
  }

  function stopDinguVoiceInput() {
    recognitionRef.current?.stop();
    setDinguListening(false);
    setDinguVoiceStatus("");
  }

  function clearDingu() {
    window.speechSynthesis?.cancel();
    setDinguMessages(initialDinguMessages());
    setDinguInput("");
    setDinguVoiceStatus("");
  }

  const isConnected = status === "connected";

  if (view === "launch") {
    return (
      <LaunchScreen
        theme={theme}
        status={status}
        systemStatus={systemStatus}
        selectedScenario={scenario}
        selectedSpeed={speed}
        selectedLimit={limit}
        presets={SCENARIO_PRESETS}
        onThemeToggle={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
        onSelectPreset={applyPreset}
        onRunPreset={runPreset}
        onRunCustom={() => startStream({ autoOpenImpact: true })}
        onScenarioChange={setScenario}
        onSpeedChange={setSpeed}
        onLimitChange={setLimit}
        onOpenDashboard={() => setView("dashboard")}
        stats={stats}
        risk={risk}
        alerts={alerts}
      />
    );
  }

  if (view === "impact") {
    return (
      <main className="app-shell impact-shell">
        <section className="topbar impact-topbar">
          <div>
            <div className="eyebrow">Live Attack Impact View</div>
            <h1>Vehicle part under attack</h1>
          </div>
          <div className="topbar-actions">
            <button className="secondary-button" onClick={() => setView("launch")}>
              Attack Start Page
            </button>
            <button className="secondary-button" onClick={() => setView("dashboard")}>
              Full Dashboard
            </button>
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

        <section className="impact-command-strip">
          <div>
            <span>Scenario running</span>
            <strong>{scenarioInsight.title}</strong>
            <p>{scenarioInsight.note}</p>
          </div>
          <div className="impact-actions">
            <button className="primary-button" onClick={() => startStream()} disabled={isConnected}>
              <Play size={18} />
              Run Again
            </button>
            <button className="secondary-button" onClick={stopStream}>
              <CircleStop size={18} />
              Stop
            </button>
          </div>
        </section>

        <section className="metrics-grid">
          <Metric icon={<Activity />} label="Frames" value={stats.total} />
          <Metric icon={<AlertTriangle />} label="Attacks" value={stats.attacks} danger />
          <Metric icon={<Gauge />} label="Risk" value={`${risk.score} / ${risk.level}`} danger={risk.score >= 60} />
          <Metric icon={<Cpu />} label="Affected ECU" value={lastAnalysis?.affected_ecu || "Waiting"} />
        </section>

        <VehicleIntelligencePanel intelligence={vehicleIntelligence} />

        <section className="panel topology-panel immersive-topology-panel">
          <div className="panel-title">
            <Car size={18} />
            Realistic Attack Mapping
          </div>
          <CarTopology
            activeEcu={lastAnalysis?.affected_ecu}
            attackType={lastAnalysis?.prediction}
            attackEvents={alerts}
          />
        </section>

        <section className="impact-lower-grid">
          <section className={`panel triage-panel ${triage.priority.toLowerCase()}`}>
            <div className="panel-title">
              <ListChecks size={18} />
              What is being attacked
            </div>
            <div className="triage-layout compact-impact">
              <div className="triage-summary">
                <span className="triage-label">Latest Attack</span>
                <strong>{triage.attackType}</strong>
                <p>{triage.summary}</p>
              </div>
              <div className="triage-facts">
                <TriageFact label="Affected ECU" value={triage.affectedEcu} />
                <TriageFact label="Model Confidence" value={triage.confidence} />
                <TriageFact label="Decision Margin" value={triage.margin} />
              </div>
              <ol className="triage-actions">
                {triage.actions.slice(0, 4).map((action) => (
                  <li key={action}>{action}</li>
                ))}
              </ol>
            </div>
          </section>

          <section className="panel timeline-panel">
            <div className="panel-title">
              <Timer size={18} />
              Attack Timeline
            </div>
            <div className="timeline-list">
              {alerts.length === 0 ? (
                <div className="empty-state">Start or wait for malicious frames to see the affected car part.</div>
              ) : (
                alerts.slice(0, 5).map((alert, index) => (
                  <button
                    className="timeline-item"
                    key={`${alert.frame.sequence}-${index}`}
                    onClick={() => setSelectedEvidence(evidenceFromAlert(alert))}
                  >
                    <div className="timeline-marker">{alerts.length - index}</div>
                    <div>
                      <strong>{alert.analysis.prediction}</strong>
                      <span>
                        CAN {alert.frame.can_id} / {alert.analysis.affected_ecu} / {formatConfidence(alert.analysis.confidence)}
                      </span>
                      <p>{alert.analysis.car_part}: {alert.analysis.mitigation}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>
        </section>

        <DinguAssistant
          open={dinguOpen}
          messages={dinguMessages}
          input={dinguInput}
          onToggle={() => setDinguOpen((current) => !current)}
          onClose={() => setDinguOpen(false)}
          onInput={setDinguInput}
          onSubmit={askDingu}
          onQuickPrompt={askDinguQuickPrompt}
          onClear={clearDingu}
          onVoiceInput={dinguListening ? stopDinguVoiceInput : startDinguVoiceInput}
          listening={dinguListening}
          voiceStatus={dinguVoiceStatus}
          status={`${status} / ${scenario} / risk ${risk.score}`}
        />
      </main>
    );
  }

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
          <button className="secondary-button" onClick={() => setView("launch")}>
            Start Page
          </button>
          <button className="secondary-button" onClick={() => setView("impact")}>
            Impact View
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

      <VehicleIntelligencePanel intelligence={vehicleIntelligence} compact />

      <section className="panel ai-analyst-panel">
        <div className="panel-title">
          <BrainCircuit size={18} />
          AI Incident Analyst
        </div>
        <div className="ai-analyst-layout">
          <div className="ai-analyst-summary">
            <span>{aiSummary.status}</span>
            <strong>{aiSummary.headline}</strong>
            <p>{aiSummary.assessment}</p>
          </div>
          <div className="ai-analyst-facts">
            <TriageFact label="Evidence Used" value={aiSummary.evidence_used} />
            <TriageFact label="Dominant Attack" value={aiSummary.dominant_attack} />
            <TriageFact label="Primary ECU" value={aiSummary.primary_ecu} />
          </div>
          <div className="ai-analyst-actions">
            <strong>Recommended Next Actions</strong>
            {(aiSummary.recommended_actions || []).length === 0 ? (
              <span>Refresh after stored evidence is available.</span>
            ) : (
              aiSummary.recommended_actions.map((action) => <span key={action}>{action}</span>)
            )}
          </div>
          <div className="ai-analyst-note">
            <strong>Confidence Note</strong>
            <p>{aiSummary.confidence_note}</p>
            <button className="secondary-button" onClick={fetchAiSummary}>
              <RefreshCw size={18} />
              Refresh
            </button>
          </div>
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
          <button className="secondary-button" onClick={refreshHistoryAndAi}>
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

      <DinguAssistant
        open={dinguOpen}
        messages={dinguMessages}
        input={dinguInput}
        onToggle={() => setDinguOpen((current) => !current)}
        onClose={() => setDinguOpen(false)}
        onInput={setDinguInput}
        onSubmit={askDingu}
        onQuickPrompt={askDinguQuickPrompt}
        onClear={clearDingu}
        onVoiceInput={dinguListening ? stopDinguVoiceInput : startDinguVoiceInput}
        listening={dinguListening}
        voiceStatus={dinguVoiceStatus}
        status={`${status} / ${scenario} / risk ${risk.score}`}
      />
    </main>
  );
}

function VehicleIntelligencePanel({ intelligence, compact = false }) {
  return (
    <section className={compact ? "panel intelligence-panel compact" : "panel intelligence-panel"}>
      <div className="panel-title">
        <BrainCircuit size={18} />
        Vehicle Impact Intelligence
      </div>

      <div className="intel-hero">
        <div className="intel-summary-block">
          <span>{intelligence.detectionStatus}</span>
          <strong>{intelligence.attackName}</strong>
          <p>{intelligence.executiveSummary}</p>
        </div>
        <div className="intel-fact-grid">
          <IntelFact label="Category" value={intelligence.category} />
          <IntelFact label="Severity" value={intelligence.severity} danger={["High", "Critical"].includes(intelligence.severity)} />
          <IntelFact label="Confidence" value={intelligence.confidence} />
          <IntelFact label="Timestamp" value={intelligence.timestamp} />
        </div>
      </div>

      <div className="intel-score-grid">
        {intelligence.scores.map((score) => (
          <article className="threat-ring-card" key={score.label}>
            <div className="threat-ring" style={{ "--score": `${score.value}%` }}>
              <span>{score.value}</span>
            </div>
            <strong>{score.label}</strong>
            <small>/100</small>
          </article>
        ))}
      </div>

      <div className="intel-grid">
        <article className="intel-card impact-analysis-card">
          <span>Impact Analysis</span>
          <strong>{intelligence.affectedComponent}</strong>
          <div className="impact-facts">
            <IntelFact label="Affected ECU" value={intelligence.affectedEcu} />
            <IntelFact label="Operational Risk" value={intelligence.operationalRisk} />
            <IntelFact label="Safety Risk" value={intelligence.safetyRisk} danger={intelligence.safetyRisk === "Critical"} />
            <IntelFact label="Impact Level" value={`${intelligence.impactLevel}%`} danger={intelligence.impactLevel >= 80} />
          </div>
          <ul>
            {intelligence.effects.map((effect) => (
              <li key={effect}>{effect}</li>
            ))}
          </ul>
        </article>

        <article className="intel-card progression-card">
          <span>Attack Progression Simulation</span>
          <div className="progression-timeline">
            {intelligence.progression.map((stage, index) => (
              <div className={stage.active ? "progression-stage active" : "progression-stage"} key={stage.title}>
                <i>{index + 1}</i>
                <div>
                  <strong>{stage.title}</strong>
                  <small>{stage.detail}</small>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="intel-card explanation-card">
          <span>How It Happened</span>
          <p>{intelligence.explanation}</p>
          <span>What Happens Next</span>
          <ul>
            {intelligence.futureImpact.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </article>

        <article className="intel-card response-card">
          <span>Countermeasures</span>
          <ul>
            {intelligence.countermeasures.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <span>Recovery Actions</span>
          <ul>
            {intelligence.recovery.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </article>
      </div>
    </section>
  );
}

function IntelFact({ label, value, danger = false }) {
  return (
    <div className={danger ? "intel-fact danger" : "intel-fact"}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function LaunchScreen({
  theme,
  status,
  systemStatus,
  selectedScenario,
  selectedSpeed,
  selectedLimit,
  presets,
  onThemeToggle,
  onSelectPreset,
  onRunPreset,
  onRunCustom,
  onScenarioChange,
  onSpeedChange,
  onLimitChange,
  onOpenDashboard,
  stats,
  risk,
  alerts,
}) {
  const selectedInsight = SCENARIO_INSIGHTS[selectedScenario] || SCENARIO_INSIGHTS.mixed;
  const latestAttack = alerts[0]?.analysis;

  return (
    <main className="launch-shell">
      <section className="launch-hero">
        <div className="launch-copy">
          <div className="eyebrow">Automotive CAN IDS Lab</div>
          <h1>Choose an attack. Watch the car part get hit.</h1>
          <p>
            Start from a realistic attack scenario first. The next screen maps the detected attack type to
            the affected ECU and vehicle part before you enter the full analyst dashboard.
          </p>
          <div className="launch-status-row">
            <div className={`connection ${status}`}>
              {status === "connected" ? <Wifi size={18} /> : <WifiOff size={18} />}
              <span>{status}</span>
            </div>
            <button className="theme-toggle" onClick={onThemeToggle}>
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
          </div>

          <div className={`launch-run-monitor ${alerts.length > 0 ? "attack-detected" : ""}`}>
            <div>
              <span>Frames Scanned</span>
              <strong>{stats.total}</strong>
            </div>
            <div>
              <span>Attacks Found</span>
              <strong>{stats.attacks}</strong>
            </div>
            <div>
              <span>Risk</span>
              <strong>{risk.score} / {risk.level}</strong>
            </div>
            <div>
              <span>Latest Target</span>
              <strong>{latestAttack?.car_part || selectedInsight.expectedEcu}</strong>
            </div>
          </div>
          {status === "connected" ? (
            <div className="launch-flow-note">
              Attack stream is running on this page. After the first malicious frame is detected, the next page opens with the affected car part and revolving 3D vehicle view.
            </div>
          ) : null}
        </div>

        <div className="launch-car-stage" aria-hidden="true">
          <div className="launch-car-shadow" />
          <div className="launch-car-model">
            <img className="launch-car-photo" src="/models/bmw-m4-black.png" alt="" />
            <span className="launch-hotspot gateway">Gateway</span>
            <span className="launch-hotspot engine">Engine</span>
            <span className="launch-hotspot transmission">Gearbox</span>
            <span className="launch-hotspot network">CAN</span>
          </div>
        </div>
      </section>

      <section className="launch-grid">
        <section className="launch-panel attack-picker">
          <div className="panel-title">
            <Radar size={18} />
            Run An Attack
          </div>
          <div className="launch-preset-grid">
            {presets.map((preset) => {
              const active =
                preset.scenario === selectedScenario &&
                preset.speed === selectedSpeed &&
                preset.limit === selectedLimit;
              const insight = SCENARIO_INSIGHTS[preset.scenario] || SCENARIO_INSIGHTS.mixed;
              return (
                <article className={active ? "launch-preset active" : "launch-preset"} key={preset.name}>
                  <button type="button" onClick={() => onSelectPreset(preset)}>
                    <span>{preset.name}</span>
                    <strong>{insight.expectedAttack}</strong>
                    <small>{insight.expectedEcu}</small>
                  </button>
                  <button className="primary-button" type="button" onClick={() => onRunPreset(preset)}>
                    <Play size={17} />
                    Run
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        <section className="launch-panel launch-custom">
          <div className="panel-title">
            <Gauge size={18} />
            Custom Run
          </div>
          <div className="launch-controls">
            <label>
              Scenario
              <select value={selectedScenario} onChange={(event) => onScenarioChange(event.target.value)}>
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
                value={selectedSpeed}
                onChange={(event) => onSpeedChange(Number(event.target.value))}
              />
            </label>
            <label>
              Limit
              <input
                type="number"
                min="1"
                max="10000"
                value={selectedLimit}
                onChange={(event) => onLimitChange(Number(event.target.value))}
              />
            </label>
            <button className="primary-button" onClick={onRunCustom}>
              <Play size={18} />
              Run Attack
            </button>
            <button className="secondary-button" onClick={onOpenDashboard}>
              Open Full Dashboard
            </button>
          </div>
          <div className="launch-insight-card">
            <span>{selectedScenario}</span>
            <strong>{selectedInsight.title}</strong>
            <p>{selectedInsight.note}</p>
            <div>
              <b>Attack:</b> {selectedInsight.expectedAttack}
            </div>
            <div>
              <b>Car target:</b> {selectedInsight.expectedEcu}
            </div>
          </div>
        </section>
      </section>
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

function buildVehicleIntelligence(latestAlert, risk, status) {
  const analysis = latestAlert?.analysis || {};
  const frame = latestAlert?.frame || {};
  const profile = attackProfile(analysis.prediction, analysis.affected_ecu);
  const detected = Boolean(latestAlert);
  const confidence = detected ? formatConfidence(analysis.confidence) : "Not available";
  const timestamp = detected ? formatAttackTimestamp(frame.timestamp) : "Waiting for simulation";
  const riskBase = Math.max(Number(risk.score || 0), detected ? profile.baseScore : 0);
  const technical = clampScore(Math.round(riskBase + profile.technicalBias));
  const safety = clampScore(Math.round(riskBase + profile.safetyBias));
  const operational = clampScore(Math.round(riskBase + profile.operationalBias));
  const overall = clampScore(Math.round((technical + safety + operational) / 3));
  const detectionStatus = detected
    ? overall >= 80
      ? "Detected / Containment Required"
      : "Detected / Under Investigation"
    : status === "connected"
      ? "Monitoring CAN Traffic"
      : "Ready";

  return {
    attackName: detected ? profile.attackName : "No active attack simulation",
    category: detected ? profile.category : "Simulated IDS Monitoring",
    detectionStatus,
    severity: detected ? titleCase(analysis.severity || profile.severity) : "Low",
    confidence,
    timestamp,
    affectedEcu: detected ? profile.affectedEcu : "No ECU under attack",
    affectedComponent: detected ? profile.component : "Vehicle digital twin healthy",
    operationalRisk: riskLabel(operational),
    safetyRisk: riskLabel(safety),
    impactLevel: overall,
    effects: detected ? profile.effects : ["Vehicle systems are nominal", "No malicious CAN pattern is active", "IDS is ready to classify incoming frames"],
    explanation: detected
      ? `The simulated ${profile.category.toLowerCase()} attack produced abnormal CAN behavior targeting ${profile.affectedEcu}. The IDS classified the malicious pattern as ${analysis.prediction}, mapped the affected vehicle function to ${profile.component}, and raised an alert with ${confidence} confidence.`
      : "No simulated attack is active. Start an attack scenario to observe CAN traffic classification, ECU mapping, vehicle-function impact, and response generation.",
    futureImpact: detected
      ? profile.futureImpact
      : ["If an attack is launched, suspicious CAN frames will be classified.", "The target ECU and component will be highlighted.", "Risk, countermeasure, and recovery guidance will be generated."],
    countermeasures: detected ? profile.countermeasures : ["Run only simulated lab traffic.", "Confirm backend and ML model readiness.", "Start a controlled attack scenario."],
    recovery: detected ? profile.recovery : ["Stop the stream after demonstration.", "Clear or export attack logs as required.", "Return the digital twin to baseline monitoring."],
    executiveSummary: detected
      ? `${titleCase(analysis.severity || profile.severity)} attack simulation detected targeting ${profile.affectedEcu}. The IDS mapped impact to ${profile.component}, assessed overall threat at ${overall}/100, and generated countermeasure and recovery actions.`
      : "The vehicle cyber-operations dashboard is in a healthy monitoring state. Select a simulated attack to generate impact intelligence, risk scores, and response guidance.",
    progression: buildProgression(detected, profile, analysis, frame),
    scores: [
      { label: "Technical Risk", value: technical },
      { label: "Safety Risk", value: safety },
      { label: "Operational Risk", value: operational },
      { label: "Overall Threat", value: overall },
    ],
  };
}

function attackProfile(prediction = "", affectedEcu = "") {
  const attack = String(prediction).toLowerCase();
  const ecu = String(affectedEcu).toLowerCase();

  if (attack.includes("rpm") || ecu.includes("engine")) {
    return {
      attackName: "RPM Spoofing Signal Attack",
      category: "Spoofing",
      severity: "High",
      affectedEcu: "Engine ECU",
      component: "Engine System / RPM Control",
      baseScore: 76,
      technicalBias: 9,
      safetyBias: 13,
      operationalBias: 6,
      effects: ["RPM gauge fluctuation", "Incorrect engine-state reporting", "Powertrain plausibility mismatch", "Driver warning inconsistency"],
      futureImpact: ["Additional powertrain messages may become untrusted", "Engine-state decisions may degrade", "Driver warnings may become unreliable", "Risk may increase if spoofing persists"],
      countermeasures: ["Cross-check RPM with crankshaft and throttle sensors", "Reject impossible RPM jumps", "Enable powertrain message authentication", "Apply IDS filtering for repeated RPM anomalies"],
      recovery: ["Stop malicious RPM traffic", "Restore normal CAN communication", "Reinitialize affected ECU state", "Verify powertrain sensor integrity"],
    };
  }

  if (attack.includes("gear") || ecu.includes("transmission")) {
    return {
      attackName: "Gear State Spoofing Attack",
      category: "Spoofing",
      severity: "High",
      affectedEcu: "Transmission ECU",
      component: "Transmission System / Gearbox",
      baseScore: 74,
      technicalBias: 8,
      safetyBias: 12,
      operationalBias: 10,
      effects: ["Incorrect gear-state reporting", "Unsafe transition interpretation", "Drivetrain logic confusion", "Diagnostic mismatch"],
      futureImpact: ["Transmission state may remain untrusted", "Shift-related signals may degrade", "Downstream ECUs may receive inconsistent state", "Operational risk may rise under continued spoofing"],
      countermeasures: ["Validate gear state against speed and RPM", "Block impossible gear transitions", "Authenticate drivetrain messages", "Monitor repeated gear-state CAN IDs"],
      recovery: ["Stop malicious gear-state traffic", "Restore trusted drivetrain state", "Reinitialize transmission ECU", "Review shift-state evidence logs"],
    };
  }

  if (attack.includes("fuzzy") || ecu.includes("vehicle network")) {
    return {
      attackName: "Fuzzy CAN Message Injection",
      category: "Fuzzing",
      severity: "High",
      affectedEcu: "Body Control Module",
      component: "Vehicle Network / Body Control Domain",
      baseScore: 72,
      technicalBias: 12,
      safetyBias: 6,
      operationalBias: 9,
      effects: ["Malformed CAN IDs", "Unexpected payload patterns", "Undefined controller behavior", "Diagnostic noise across ECUs"],
      futureImpact: ["Additional CAN messages may be affected", "Unknown ECUs may respond unpredictably", "Network evidence volume may increase", "Risk may escalate if fuzzing reaches safety domains"],
      countermeasures: ["Drop unknown CAN IDs", "Enable gateway filtering", "Increase anomaly logging", "Quarantine the suspicious transmitter"],
      recovery: ["Stop malformed traffic", "Restore normal CAN communication", "Run diagnostics for probed ECUs", "Generate forensic report from logs"],
    };
  }

  if (attack.includes("brake")) {
    return {
      attackName: "Brake CAN Message Injection",
      category: "Injection",
      severity: "Critical",
      affectedEcu: "Brake ECU",
      component: "ABS Braking System",
      baseScore: 86,
      technicalBias: 7,
      safetyBias: 15,
      operationalBias: 8,
      effects: ["Delayed braking response", "Incorrect brake status reporting", "Driver confusion", "Increased stopping-distance risk"],
      futureImpact: ["Safety-related vehicle functions may degrade", "Driver warnings may become unreliable", "Stopping-distance risk may increase", "Critical safety containment may be required"],
      countermeasures: ["Isolate suspicious CAN traffic", "Validate message authentication", "Enable brake ECU anomaly monitoring", "Apply CAN IDS filtering rules"],
      recovery: ["Stop malicious traffic", "Restore normal CAN communication", "Reinitialize Brake ECU", "Verify ABS integrity"],
    };
  }

  return {
    attackName: attack.includes("dos") ? "Gateway DoS Flooding Attack" : "CAN Gateway Intrusion Attempt",
    category: attack.includes("dos") ? "DoS" : "ECU Manipulation",
    severity: attack.includes("dos") ? "Critical" : "High",
    affectedEcu: "Gateway ECU",
    component: "Central CAN Gateway",
    baseScore: attack.includes("dos") ? 82 : 70,
    technicalBias: 12,
    safetyBias: 9,
    operationalBias: 14,
    effects: ["CAN bus congestion", "Delayed ECU communication", "Gateway overload", "Safety-critical traffic may be hidden"],
    futureImpact: ["Additional CAN messages may be delayed", "Safety-related functions may lose timely communication", "Network availability may degrade", "Risk level may increase under sustained traffic"],
    countermeasures: ["Rate limit excessive traffic", "Enable gateway filtering", "Block abnormal CAN IDs", "Activate emergency IDS rules"],
    recovery: ["Stop malicious traffic", "Restore normal CAN bandwidth", "Reinitialize gateway monitoring", "Analyze attack logs and update IDS signatures"],
  };
}

function buildProgression(detected, profile, analysis, frame) {
  return [
    {
      title: "Attack Entered CAN Network",
      detail: detected ? `CAN ${frame.can_id} entered the simulated bus.` : "Waiting for simulated traffic.",
      active: detected,
    },
    {
      title: "Malicious Frames Detected",
      detail: detected ? `${analysis.prediction} pattern classified by the IDS.` : "IDS is monitoring.",
      active: detected,
    },
    {
      title: "Target ECU Identified",
      detail: detected ? profile.affectedEcu : "No target ECU yet.",
      active: detected,
    },
    {
      title: "Vehicle Function Impacted",
      detail: detected ? profile.component : "Digital twin remains healthy.",
      active: detected,
    },
    {
      title: "IDS Triggered",
      detail: detected ? "Alert generated with evidence and confidence score." : "No alert generated.",
      active: detected,
    },
    {
      title: "Countermeasure Activated",
      detail: detected ? profile.countermeasures[0] : "Response engine standing by.",
      active: detected,
    },
  ];
}

function clampScore(value) {
  return Math.max(0, Math.min(100, value));
}

function riskLabel(score) {
  if (score >= 85) return "Critical";
  if (score >= 65) return "High";
  if (score >= 40) return "Medium";
  return "Low";
}

function titleCase(value) {
  return String(value || "")
    .split(/\\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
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

function DinguAssistant({
  open,
  messages,
  input,
  status,
  listening,
  voiceStatus,
  onToggle,
  onClose,
  onInput,
  onSubmit,
  onQuickPrompt,
  onClear,
  onVoiceInput,
}) {
  const messagesRef = useRef(null);

  useEffect(() => {
    if (!open || !messagesRef.current) return;
    messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages, open]);

  return (
    <aside className={`dingu-assistant ${open ? "open" : ""}`} aria-label="Dingu project assistant">
      {open ? (
        <section className="dingu-panel">
          <div className="dingu-header">
            <div>
              <span>Dingu</span>
              <strong>Project Assistant</strong>
              <small>{status}</small>
            </div>
            <div className="dingu-header-actions">
              <button className="dingu-icon-button" onClick={onClear} title="Clear Dingu chat">
                <Eraser size={17} />
              </button>
              <button className="dingu-icon-button" onClick={onClose} title="Close Dingu">
                <X size={18} />
              </button>
            </div>
          </div>
          <div className="dingu-quick-prompts">
            {DINGU_QUICK_PROMPTS.map((prompt) => (
              <button type="button" key={prompt} onClick={() => onQuickPrompt(prompt)}>
                {prompt}
              </button>
            ))}
          </div>
          <div className="dingu-messages" ref={messagesRef}>
            {messages.map((message, index) => (
              <div className={`dingu-message ${message.role}`} key={`${message.role}-${index}`}>
                {message.text}
              </div>
            ))}
          </div>
          <form className="dingu-form" onSubmit={onSubmit}>
            <input
              value={input}
              onChange={(event) => onInput(event.target.value)}
              placeholder="Ask about this project"
              aria-label="Ask Dingu about this project"
            />
            <button
              className={`dingu-voice-button ${listening ? "listening" : ""}`}
              type="button"
              onClick={onVoiceInput}
              title={listening ? "Stop listening" : "Ask Dingu by voice"}
              aria-label={listening ? "Stop Dingu voice input" : "Start Dingu voice input"}
            >
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            <button type="submit" title="Send question">
              <Send size={18} />
            </button>
          </form>
          {voiceStatus ? <div className="dingu-voice-status">{voiceStatus}</div> : null}
        </section>
      ) : null}
      <button className="dingu-launcher" onClick={onToggle} title="Ask Dingu">
        <Bot size={24} />
        <span>Dingu</span>
      </button>
    </aside>
  );
}

function speakDinguAnswer(answer) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(answer);
  utterance.lang = "en-US";
  utterance.rate = 0.95;
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
}

function answerDinguQuestion(question, context) {
  const text = question.toLowerCase();
  const attackCount = context.stats.attacks;
  const frameCount = context.stats.total;
  const storedCount = context.historyStats?.total_attacks || 0;
  const latestAlert = context.alerts[0]?.analysis;
  const selectedEvidence = context.selectedEvidence;

  if (matchesAny(text, ["what changed", "noticeable", "new feature", "features", "improved", "better"])) {
    return "Recent project additions include the AI Incident Analyst panel and this Dingu assistant. The analyst panel turns stored attack evidence into a summary, confidence note, and response actions. Dingu gives project-specific help from the floating bottom-right chat.";
  }

  if (matchesAny(text, ["architecture", "structure", "flow", "pipeline", "how it works"])) {
    return "Project flow: archive CAN files feed the simulator, the trained Random Forest classifies each frame, FastAPI streams results over WebSocket, the risk engine scores live behavior, SQLite stores attack evidence, the dashboard visualizes impact, and the AI analyst/Dingu explain the incident workflow.";
  }

  if (matchesAny(text, ["run", "start", "terminal", "command", "launch"])) {
    return "Start the backend with: cd /home/haricharan/ecu_lab && source .venv/bin/activate && uvicorn src.backend.app:app --reload --host 127.0.0.1 --port 8000. Start the frontend with: cd /home/haricharan/ecu_lab/frontend && npm run dev. Then open the Vite URL, usually http://127.0.0.1:5173 or 5174.";
  }

  if (matchesAny(text, ["dataset", "archive", "train", "trained", "car hacking"])) {
    return "The project uses the archive directory as the Kaggle Car Hacking Dataset source: DoS_dataset.csv, Fuzzy_dataset.csv, RPM_dataset.csv, gear_dataset.csv, and normal_run_data.txt. The Random Forest model is trained by src/ml/train_baseline.py and saved to models/can_ids_random_forest.joblib.";
  }

  if (matchesAny(text, ["model", "ml", "random forest", "classifier", "prediction"])) {
    return "The ML layer is a scikit-learn pipeline with StandardScaler and RandomForestClassifier. It classifies each CAN frame as Normal, DoS, Fuzzy, RPM Spoofing, or Gear Spoofing, then attaches confidence, decision margin, affected ECU, severity, and mitigation guidance.";
  }

  if (matchesAny(text, ["ai", "analyst", "summary", "dingu"])) {
    return "The AI integration has two parts: the AI Incident Analyst panel summarizes stored evidence into an incident assessment, and Dingu answers project questions in this chat. Both are local and deterministic, so they do not require an external API key.";
  }

  if (matchesAny(text, ["scenario", "mixed", "dos", "fuzzy", "rpm", "gear", "baseline"])) {
    return "Available scenarios are normal, dos, fuzzy, rpm, gear, and mixed. Baseline uses normal traffic. DoS targets the Gateway ECU, Fuzzy targets the Vehicle Network or Gateway, RPM Spoofing targets the Engine ECU, Gear Spoofing targets the Transmission ECU, and Mixed Incident runs multiple attack types.";
  }

  if (matchesAny(text, ["risk", "score", "level", "driver"])) {
    return `The live risk score combines severity, affected ECU, recent attack rate, stream attack rate, and repeated malicious CAN IDs. Right now the dashboard shows ${context.risk.score}/100 (${context.risk.level}) with ${context.risk.recent_attack_rate}% recent attack rate.`;
  }

  if (matchesAny(text, ["current", "status", "now", "live", "session"])) {
    return `Current session: backend status is ${context.systemStatus.api}, stream status is ${context.status}, scenario is ${context.scenario}, frames processed are ${frameCount}, live attacks are ${attackCount}, stored attacks are ${storedCount}, and current risk is ${context.risk.score}/100 (${context.risk.level}).`;
  }

  if (matchesAny(text, ["selected", "detail", "drilldown", "payload", "can id"])) {
    if (!selectedEvidence) {
      return "No evidence row is selected yet. Click an Attack Timeline item or Stored Attack History row to inspect CAN ID, payload, confidence, decision margin, ECU, severity, and mitigation.";
    }
    return `Selected evidence: ${selectedEvidence.prediction} from ${selectedEvidence.source}, CAN ID ${selectedEvidence.canId}, payload ${selectedEvidence.payload}, confidence ${selectedEvidence.confidence}, affected ECU ${selectedEvidence.affectedEcu}, mitigation: ${selectedEvidence.mitigation}`;
  }

  if (matchesAny(text, ["latest", "attack", "alert", "ecu", "mitigation"])) {
    if (!latestAlert) {
      return "There is no live attack alert selected yet. Start DoS Surge, Mixed Incident, Powertrain, or Transmission to generate malicious events and mitigation guidance.";
    }
    return `Latest live attack: ${latestAlert.prediction} affecting ${latestAlert.affected_ecu}. Severity is ${latestAlert.severity}, confidence is ${formatConfidence(latestAlert.confidence)}, and mitigation is: ${latestAlert.mitigation}`;
  }

  if (matchesAny(text, ["export", "report", "csv", "json", "evidence", "history"])) {
    return "Stored Attack History supports filtering by attack, ECU, scenario, severity, confidence, ambiguity, and search text. Use CSV or JSON export to download the filtered evidence report from /api/attacks/report.";
  }

  if (matchesAny(text, ["endpoint", "api", "backend", "websocket", "ws"])) {
    return "Main backend endpoints are /health, /api/model, /api/scenarios, /api/attacks, /api/attacks/stats, /api/attacks/report, /api/ai/incident-summary, and the WebSocket /ws/can?scenario=mixed&speed=20&limit=200.";
  }

  if (matchesAny(text, ["demo", "presentation", "show", "guide"])) {
    return "For the demo: confirm setup readiness, run Baseline to show clean traffic, run Mixed Incident or DoS Surge, click an Attack Timeline item for evidence, then export CSV or JSON from Stored Attack History.";
  }

  return "I can answer project-specific questions about setup commands, the archive dataset, ML model, attack scenarios, risk scoring, AI analyst panel, APIs, evidence export, and the current live session. Try asking: what dataset trained the model, what does mixed scenario do, or what is the current risk?";
}

function matchesAny(text, keywords) {
  return keywords.some((keyword) => text.includes(keyword));
}

createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
