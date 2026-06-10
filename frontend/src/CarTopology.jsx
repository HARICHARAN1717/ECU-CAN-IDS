import React, { useMemo, useState } from "react";

const SUBSYSTEMS = [
  {
    id: "Engine ECU",
    title: "Engine System",
    attack: "RPM Spoofing",
    category: "Spoofing",
    component: "Powertrain / RPM Control",
    imageSrc: "/parts/engine.png",
    severity: "high",
    color: "#2dd67b",
    position: { top: "55%", left: "18%" },
    description: "Forged RPM frames can mislead powertrain logic and corrupt engine-state decisions.",
    impact: "The engine ECU may receive false RPM values and make wrong torque, diagnostic, or engine-state decisions.",
    effects: ["Unstable RPM reporting", "Incorrect powertrain state", "Driver warning mismatch", "Possible degraded engine response"],
    mitigation: "Cross-check RPM against crankshaft and throttle sensors, then reject implausible values.",
    prevention: ["Validate RPM using physical sensor correlation.", "Reject RPM jumps outside physical limits.", "Authenticate powertrain signals.", "Trigger degraded safe mode if spoofing continues."],
  },
  {
    id: "Brake ECU",
    title: "Brake System",
    attack: "Brake CAN Injection",
    category: "Injection",
    component: "ABS Braking System",
    imageSrc: "/parts/gateway.png",
    severity: "critical",
    color: "#ff3b3b",
    position: { top: "67%", left: "24%" },
    description: "Unauthorized brake-related messages may corrupt braking status or ABS coordination.",
    impact: "A brake-targeted injection can create delayed brake response, incorrect brake status, or driver confusion in a simulated safety model.",
    effects: ["Delayed braking response", "Incorrect brake status reporting", "Driver confusion", "Increased stopping-distance risk"],
    mitigation: "Validate brake messages against wheel-speed and pedal-state plausibility before accepting them.",
    prevention: ["Isolate suspicious CAN traffic.", "Enable brake ECU anomaly monitoring.", "Authenticate safety-critical messages.", "Review recent brake-signal activity logs."],
  },
  {
    id: "Steering ECU",
    title: "Steering System",
    attack: "Steering Message Manipulation",
    category: "ECU Manipulation",
    component: "Electric Power Steering",
    imageSrc: "/parts/network.png",
    severity: "critical",
    color: "#ff7a1a",
    position: { top: "42%", left: "31%" },
    description: "Manipulated steering-state frames can confuse modules that depend on steering angle or assistance state.",
    impact: "Steering telemetry may become unreliable, reducing trust in driver-assist and stability-control decisions.",
    effects: ["Incorrect steering-angle telemetry", "Driver-assist degradation", "Stability-control uncertainty", "Higher safety monitoring demand"],
    mitigation: "Correlate steering angle with yaw, speed, and sensor-redundant measurements.",
    prevention: ["Block impossible steering transitions.", "Authenticate steering messages.", "Escalate repeated steering mismatches.", "Force safe monitoring mode."],
  },
  {
    id: "Transmission ECU",
    title: "Transmission System",
    attack: "Gear Spoofing",
    category: "Spoofing",
    component: "Gearbox / Shift Logic",
    imageSrc: "/parts/transmission.png",
    severity: "high",
    color: "#f7b731",
    position: { top: "64%", left: "58%" },
    description: "Spoofed gear-state frames can misrepresent vehicle drive state and unsafe transitions.",
    impact: "The transmission controller may see a fake gear state, confusing shift logic and modules that depend on gear position.",
    effects: ["Incorrect gear-state reporting", "Unsafe shift-state interpretation", "Drivetrain logic confusion", "Diagnostic mismatch"],
    mitigation: "Validate gear transitions against speed and RPM before accepting the message.",
    prevention: ["Validate gear state against speed and RPM.", "Block impossible gear transitions.", "Authenticate drivetrain messages.", "Log repeated gear-state mismatches."],
  },
  {
    id: "Dashboard Cluster",
    title: "Dashboard Cluster",
    attack: "Warning Signal Spoofing",
    category: "Spoofing",
    component: "Driver Display / Instrument Cluster",
    imageSrc: "/parts/network.png",
    severity: "medium",
    color: "#5ddcff",
    position: { top: "33%", left: "43%" },
    description: "Spoofed status messages can cause false warnings or hide important driver information.",
    impact: "The driver display may show misleading warnings, stale speed/RPM values, or unreliable safety information.",
    effects: ["False warning indicators", "Driver confusion", "Masked vehicle state", "Reduced trust in cluster data"],
    mitigation: "Cross-check cluster signals with source ECU validity and message freshness.",
    prevention: ["Validate source ECUs for display messages.", "Mark stale signals as invalid.", "Alert on contradictory warnings.", "Preserve cluster evidence logs."],
  },
  {
    id: "Lighting ECU",
    title: "Lighting System",
    attack: "Body Lighting Replay",
    category: "Replay",
    component: "Exterior Lighting",
    imageSrc: "/parts/network.png",
    severity: "medium",
    color: "#ffe66d",
    position: { top: "49%", left: "11%" },
    description: "Replayed body-control frames can toggle or misreport exterior lighting state.",
    impact: "Lighting state can become unreliable in the simulated body-control layer.",
    effects: ["Incorrect light status", "Visibility-state mismatch", "Repeated body-control commands", "Driver notification noise"],
    mitigation: "Reject stale lighting commands and enforce freshness counters.",
    prevention: ["Use replay protection.", "Filter repeated body commands.", "Validate lighting state feedback.", "Log BCM command bursts."],
  },
  {
    id: "Airbag ECU",
    title: "Airbag System",
    attack: "Safety Restraint Manipulation",
    category: "ECU Manipulation",
    component: "SRS / Restraint Controller",
    imageSrc: "/parts/network.png",
    severity: "critical",
    color: "#ff4fd8",
    position: { top: "39%", left: "50%" },
    description: "Abnormal restraint telemetry can create severe simulated safety risk and requires immediate isolation.",
    impact: "Safety restraint status may be untrusted until the ECU is verified and normal communication is restored.",
    effects: ["Untrusted restraint telemetry", "Safety-state uncertainty", "Critical diagnostic escalation", "Immediate containment requirement"],
    mitigation: "Isolate abnormal restraint messages and verify ECU integrity before restoring trust.",
    prevention: ["Authenticate SRS diagnostics.", "Reject unauthorized restraint frames.", "Escalate any repeated SRS anomaly.", "Run post-incident ECU integrity checks."],
  },
  {
    id: "Fuel ECU",
    title: "Fuel System",
    attack: "Fuel Signal Injection",
    category: "Injection",
    component: "Fuel Delivery / Level Telemetry",
    imageSrc: "/parts/engine.png",
    severity: "high",
    color: "#c8ff4d",
    position: { top: "57%", left: "71%" },
    description: "Injected fuel telemetry can distort range, fuel-level, or fuel-system diagnostic behavior.",
    impact: "Fuel-related signals may become unreliable and require sensor plausibility validation.",
    effects: ["Incorrect fuel telemetry", "Range estimate distortion", "Diagnostic noise", "Operational planning risk"],
    mitigation: "Cross-check injected fuel values against physical sensors and message timing.",
    prevention: ["Validate fuel payload ranges.", "Reject sudden fuel-level jumps.", "Monitor repeated fuel CAN IDs.", "Generate fuel-system evidence report."],
  },
  {
    id: "Gateway ECU",
    title: "Gateway ECU",
    attack: "DoS / Gateway Flooding",
    category: "DoS",
    component: "Central CAN Gateway",
    imageSrc: "/parts/gateway.png",
    severity: "critical",
    color: "#00d4ff",
    position: { top: "45%", left: "39%" },
    description: "Traffic flooding or malformed CAN IDs overload the gateway and disturb in-vehicle communication.",
    impact: "The gateway has to process too many high-priority or malformed frames, delaying normal ECU communication.",
    effects: ["CAN bus congestion", "Delayed ECU communication", "Hidden safety-critical traffic", "Gateway overload"],
    mitigation: "Rate-limit suspicious frames, isolate the suspected node, and enforce CAN ID allow-listing.",
    prevention: ["Apply gateway-side CAN ID allow-listing.", "Rate-limit repeated arbitration IDs.", "Prioritize safety-critical IDs.", "Isolate the transmitting node when flooding persists."],
  },
  {
    id: "Body Control Module",
    title: "Body Control Module",
    attack: "Fuzzy Body-Control Probe",
    category: "Fuzzing",
    component: "BCM / Comfort Electronics",
    imageSrc: "/parts/network.png",
    severity: "high",
    color: "#9b7bff",
    position: { top: "52%", left: "48%" },
    description: "Random CAN IDs and payloads can probe body-control behavior and trigger unexpected module responses.",
    impact: "The BCM and connected comfort electronics may receive malformed frames and produce noisy or undefined states.",
    effects: ["Malformed body-control commands", "Undefined controller behavior", "Diagnostic noise", "Expanded network probe surface"],
    mitigation: "Drop unknown IDs, increase logging, and run diagnostics for compromised transmitters.",
    prevention: ["Drop CAN IDs outside the vehicle signal database.", "Use payload sanity checks.", "Increase gateway logging during fuzzing bursts.", "Quarantine the suspicious transmitter."],
  },
  {
    id: "Door Lock ECU",
    title: "Door Lock System",
    attack: "Door Lock Replay",
    category: "Replay",
    component: "Central Locking / Door Module",
    imageSrc: "/parts/network.png",
    severity: "medium",
    color: "#ff9f43",
    position: { top: "50%", left: "77%" },
    description: "Replayed or spoofed lock-state messages can misrepresent door state in the body-control domain.",
    impact: "Door status or lock transitions can become unreliable until replay protection and message freshness are verified.",
    effects: ["Incorrect lock-state reporting", "Repeated lock/unlock events", "BCM trust reduction", "Physical access-state uncertainty"],
    mitigation: "Enforce freshness counters and validate lock-state transitions against BCM state.",
    prevention: ["Reject stale lock commands.", "Authenticate access-control frames.", "Detect repeated lock-state patterns.", "Audit BCM and door-module logs."],
  },
];

function subsystemForAnalysis(activeEcu, attackType) {
  const attack = String(attackType || "").toLowerCase();
  const ecu = String(activeEcu || "").toLowerCase();

  if (attack.includes("rpm") || ecu.includes("engine")) return findSubsystem("Engine ECU");
  if (attack.includes("gear") || ecu.includes("transmission")) return findSubsystem("Transmission ECU");
  if (attack.includes("dos") || ecu.includes("gateway")) return findSubsystem("Gateway ECU");
  if (attack.includes("fuzzy") || ecu.includes("vehicle network")) return findSubsystem("Body Control Module");
  if (attack.includes("brake")) return findSubsystem("Brake ECU");
  if (attack.includes("steer")) return findSubsystem("Steering ECU");
  if (attack.includes("door") || attack.includes("lock")) return findSubsystem("Door Lock ECU");
  if (attack.includes("light")) return findSubsystem("Lighting ECU");
  if (attack.includes("airbag") || attack.includes("restraint")) return findSubsystem("Airbag ECU");
  if (attack.includes("fuel")) return findSubsystem("Fuel ECU");
  if (activeEcu === "None" || !activeEcu) return null;
  return SUBSYSTEMS.find((part) => part.id === activeEcu) || null;
}

function findSubsystem(id) {
  return SUBSYSTEMS.find((part) => part.id === id) || null;
}

function subsystemForEvent(event) {
  return subsystemForAnalysis(event?.analysis?.affected_ecu, event?.analysis?.prediction);
}

function latestEventForSubsystem(part, attackEvents) {
  return attackEvents.find((event) => subsystemForEvent(event)?.id === part.id) || null;
}

function formatAttackTime(timestamp) {
  const numeric = Number(timestamp);
  if (!Number.isFinite(numeric)) return timestamp || "Not available";
  return new Date(numeric * 1000).toLocaleString();
}

function SubsystemCard({ part, active, selected, onSelect, event }) {
  return (
    <button className={["part-card subsystem-card", active ? "active" : "", selected ? "selected" : ""].filter(Boolean).join(" ")} onClick={() => onSelect(part.id)}>
      <div className="subsystem-card-light" style={{ "--part-color": part.color }} />
      <div className="part-card-text">
        <span>{part.category}</span>
        <strong>{part.title}</strong>
        <small>{event ? `Last hit: CAN ${event.frame.can_id}` : part.component}</small>
      </div>
    </button>
  );
}

export default function CarTopology({ activeEcu, attackType, attackEvents = [] }) {
  const [selectedPartId, setSelectedPartId] = useState("");
  const activePart = subsystemForAnalysis(activeEcu, attackType);
  const selectedPart = SUBSYSTEMS.find((part) => part.id === selectedPartId);
  const focusPart = selectedPart || activePart || findSubsystem("Gateway ECU") || SUBSYSTEMS[0];
  const focusEvent = useMemo(() => latestEventForSubsystem(focusPart, attackEvents), [focusPart, attackEvents]);
  const isCurrentlyAffected = activePart?.id === focusPart.id;

  return (
    <div className="part-visual-layout cyber-twin-layout">
      <section className={isCurrentlyAffected ? "part-focus cyber-twin-focus active" : "part-focus cyber-twin-focus"}>
        <div className="part-focus-image">
          <VehicleImpactModel
            parts={SUBSYSTEMS}
            activePart={activePart}
            focusPart={focusPart}
            attackEvents={attackEvents}
            onSelect={setSelectedPartId}
          />
          <div className={isCurrentlyAffected ? "attacked-part-photo active" : "attacked-part-photo"}>
            <div className="attacked-part-photo-frame">
              <img src={focusPart.imageSrc} alt={`${focusPart.title} attacked vehicle system`} />
            </div>
            <div>
              <span>{isCurrentlyAffected ? "Part under attack" : "Selected system"}</span>
              <strong>{focusPart.title}</strong>
            </div>
          </div>
          <div className="digital-twin-status">
            <span>{activePart ? "Impact Lock" : "Healthy Digital Twin"}</span>
            <strong>{activePart ? activePart.title : "All vehicle systems nominal"}</strong>
          </div>
          {isCurrentlyAffected ? <div className="attack-photo-badge">Affected Subsystem</div> : null}
        </div>
        <div className="part-focus-copy cyber-intel-copy">
          <span>{focusEvent ? focusEvent.analysis.prediction : "Interactive vehicle subsystem"}</span>
          <h2>{focusPart.title}</h2>
          <p>{focusPart.description}</p>
          <div className="part-response">
            <strong>{focusEvent ? `${focusPart.severity} severity` : "Healthy state"}</strong>
            <small>{focusEvent ? focusPart.mitigation : "All subsystems stay dimmed until an IDS alert maps an attack to a vehicle function."}</small>
          </div>
          <div className="part-detail-grid">
            <DetailBlock title="Affected ECU" value={focusPart.id} />
            <DetailBlock title="Vehicle component" value={focusPart.component} />
            <DetailBlock title="CAN evidence" value={focusEvent ? `CAN ID ${focusEvent.frame.can_id}, DLC ${focusEvent.frame.dlc}, payload ${focusEvent.frame.payload.join(" ")}` : "Waiting for malicious frame"} />
          </div>
          <div className="prevention-box">
            <strong>Subsystem impact</strong>
            <p>{focusEvent ? focusPart.impact : "The vehicle remains in a simulated healthy state until an attack is detected."}</p>
          </div>
          <div className="prevention-box">
            <strong>Prevention steps</strong>
            <ul>
              {focusPart.prevention.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="attack-part-grid subsystem-grid">
        {SUBSYSTEMS.map((part) => {
          const event = latestEventForSubsystem(part, attackEvents);
          return (
            <SubsystemCard
              key={part.id}
              part={part}
              event={event}
              active={part.id === activePart?.id}
              selected={part.id === focusPart.id}
              onSelect={setSelectedPartId}
            />
          );
        })}
      </section>
    </div>
  );
}

function DetailBlock({ title, value }) {
  return (
    <div className="detail-block">
      <strong>{title}</strong>
      <span>{value}</span>
    </div>
  );
}

function VehicleImpactModel({ parts, activePart, focusPart, attackEvents, onSelect }) {
  return (
    <div className="vehicle-3d-scene vehicle-photo-scene cinematic-twin" aria-label="Vehicle attack impact map">
      <div className="vehicle-floor-grid" />
      <div className={activePart ? "vehicle-photo-stage alerting" : "vehicle-photo-stage"}>
        <img
          className="vehicle-photo"
          src="/models/rolls-royce-style.png"
          alt="Luxury sedan digital twin used for vehicle attack impact mapping"
        />
        <div className="scanline" />
        {parts.map((part) => {
          const hasEvent = Boolean(latestEventForSubsystem(part, attackEvents));
          const active = part.id === activePart?.id;
          const focused = part.id === focusPart.id;
          const dimmed = Boolean(activePart) && !active;
          return (
            <button
              className={[
                "vehicle-hotspot",
                hotspotClass(part.id),
                active ? "active" : "",
                focused ? "focused" : "",
                hasEvent ? "has-event" : "",
                dimmed ? "dimmed" : "",
              ].filter(Boolean).join(" ")}
              key={part.id}
              type="button"
              onClick={() => onSelect(part.id)}
              style={{ "--part-color": part.color, top: part.position.top, left: part.position.left }}
            >
              <span>{part.title}</span>
            </button>
          );
        })}
        {activePart ? (
          <div
            className="attack-beam active-subsystem-beam"
            style={{ "--beam-color": activePart.color, top: activePart.position.top, left: activePart.position.left }}
          />
        ) : null}
      </div>
    </div>
  );
}

function hotspotClass(partId) {
  return String(partId).toLowerCase().replaceAll(" ", "-");
}
