import React, { useMemo, useState } from "react";

const PARTS = [
  {
    id: "Gateway ECU",
    title: "CAN Gateway",
    attack: "DoS / Fuzzy",
    carPart: "CAN Backbone",
    severity: "critical",
    description: "Traffic flooding or malformed CAN IDs overload the gateway and disturb in-vehicle communication.",
    impact:
      "The gateway has to process too many high-priority or malformed frames. This can delay normal ECU communication and hide safety-critical traffic.",
    mitigation: "Rate-limit suspicious frames, isolate the suspected node, and enforce CAN ID allow-listing.",
    prevention: [
      "Apply gateway-side CAN ID allow-listing.",
      "Rate-limit repeated arbitration IDs.",
      "Prioritize safety-critical IDs under bus load.",
      "Isolate the transmitting node when flooding persists.",
    ],
    color: "#227f9c",
    image: "/parts/gateway.png",
  },
  {
    id: "Engine ECU",
    title: "Engine System",
    attack: "RPM Spoofing",
    carPart: "Engine",
    severity: "high",
    description: "Forged RPM frames can mislead powertrain logic and corrupt engine-state decisions.",
    impact:
      "The engine ECU may receive false RPM values and make wrong decisions about engine state, torque request, or diagnostic behavior.",
    mitigation: "Cross-check RPM against crankshaft and throttle sensors, then reject implausible values.",
    prevention: [
      "Validate RPM using crankshaft and throttle sensor correlation.",
      "Reject RPM jumps outside physical limits.",
      "Use message authentication for powertrain signals.",
      "Trigger degraded safe mode if spoofing continues.",
    ],
    color: "#2d8a58",
    image: "/parts/engine.png",
  },
  {
    id: "Transmission ECU",
    title: "Transmission",
    attack: "Gear Spoofing",
    carPart: "Gearbox",
    severity: "high",
    description: "Spoofed gear-state frames can misrepresent vehicle drive state and unsafe transitions.",
    impact:
      "The transmission controller may see a fake gear state, which can confuse shift logic and downstream modules that depend on gear position.",
    mitigation: "Validate gear transitions against speed and RPM before accepting the message.",
    prevention: [
      "Validate gear state against speed, RPM, and clutch/selector state.",
      "Block impossible gear transitions.",
      "Authenticate drivetrain control messages.",
      "Log repeated gear-state mismatches for diagnostics.",
    ],
    color: "#8a6d2d",
    image: "/parts/transmission.png",
  },
  {
    id: "Vehicle Network",
    title: "Vehicle Network",
    attack: "Fuzzy Injection",
    carPart: "CAN Network",
    severity: "high",
    description: "Random CAN IDs and payloads probe ECUs and may trigger undefined controller behavior.",
    impact:
      "Random CAN frames can probe unknown ECU behavior, create diagnostic noise, and disrupt modules that react to unexpected IDs or payloads.",
    mitigation: "Drop unknown IDs, increase logging, and run diagnostics for compromised transmitters.",
    prevention: [
      "Drop CAN IDs that are not in the vehicle signal database.",
      "Use payload sanity checks for known IDs.",
      "Increase gateway logging during fuzzing bursts.",
      "Quarantine the suspicious transmitter for analyst review.",
    ],
    color: "#6657a8",
    image: "/parts/network.png",
  },
];

function partForAnalysis(activeEcu, attackType) {
  if (attackType === "Fuzzy") return PARTS.find((part) => part.id === "Vehicle Network");
  if (activeEcu === "None" || !activeEcu) return null;
  return PARTS.find((part) => part.id === activeEcu) || null;
}

function partForEvent(event) {
  return partForAnalysis(event?.analysis?.affected_ecu, event?.analysis?.prediction);
}

function latestEventForPart(part, attackEvents) {
  return attackEvents.find((event) => partForEvent(event)?.id === part.id) || null;
}

function formatAttackTime(timestamp) {
  const numeric = Number(timestamp);
  if (!Number.isFinite(numeric)) return timestamp || "Not available";
  return new Date(numeric * 1000).toLocaleString();
}

function PartCard({ part, active, selected, onSelect, event }) {
  return (
    <button className={["part-card", active ? "active" : "", selected ? "selected" : ""].filter(Boolean).join(" ")} onClick={() => onSelect(part.id)}>
      <div className="part-thumb">
        <img src={part.image} alt={`${part.title} affected by ${part.attack}`} />
        {event ? <span className="part-hit-dot" /> : null}
      </div>
      <div className="part-card-text">
        <span>{part.attack}</span>
        <strong>{part.title}</strong>
        <small>{event ? `Last hit: CAN ${event.frame.can_id}` : part.carPart}</small>
      </div>
    </button>
  );
}

export default function CarTopology({ activeEcu, attackType, attackEvents = [] }) {
  const [selectedPartId, setSelectedPartId] = useState("");
  const activePart = partForAnalysis(activeEcu, attackType);
  const selectedPart = PARTS.find((part) => part.id === selectedPartId);
  const focusPart = selectedPart || activePart || PARTS[0];
  const focusEvent = useMemo(() => latestEventForPart(focusPart, attackEvents), [focusPart, attackEvents]);
  const isCurrentlyAffected = activePart?.id === focusPart.id;

  return (
    <div className="part-visual-layout">
      <section className={isCurrentlyAffected ? "part-focus active" : "part-focus"}>
        <div className="part-focus-image">
          <img src={focusPart.image} alt={`${focusPart.title} vehicle part`} />
          {isCurrentlyAffected ? <div className="attack-photo-badge">Affected Part</div> : null}
        </div>
        <div className="part-focus-copy">
          <span>{focusEvent ? focusEvent.analysis.prediction : "Click a part to inspect"}</span>
          <h2>{focusPart.title}</h2>
          <p>{focusPart.description}</p>
          <div className="part-response">
            <strong>{focusEvent ? `${focusPart.severity} severity` : "No attack recorded for this part yet"}</strong>
            <small>{focusEvent ? focusPart.mitigation : "Start a scenario and click an affected part after an alert appears."}</small>
          </div>
          <div className="part-detail-grid">
            <DetailBlock title="When it happened" value={focusEvent ? formatAttackTime(focusEvent.frame.timestamp) : "Waiting for attack event"} />
            <DetailBlock title="CAN evidence" value={focusEvent ? `CAN ID ${focusEvent.frame.can_id}, DLC ${focusEvent.frame.dlc}, payload ${focusEvent.frame.payload.join(" ")}` : "No malicious frame selected"} />
            <DetailBlock title="How it affected this part" value={focusEvent ? focusPart.impact : "This panel will show the technical impact once an attack hits this part."} />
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

      <section className="attack-part-grid">
        {PARTS.map((part) => {
          const event = latestEventForPart(part, attackEvents);
          return (
            <PartCard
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
