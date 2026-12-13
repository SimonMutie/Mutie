import { EscalationMap } from "./EscalationMap";
import { useEffect, useRef, useState } from "react";
import { api, type AlertItem, type BroadcastMessage, type EscalationIncident } from "../api";
import IncidentMiniMap, { focusZoom } from "./IncidentMiniMap";
import AlertBroadcast, { alertDraft } from "./AlertBroadcast";
import AlertGlobe from "./AlertGlobe";
import { alertsPaused, setAlertsPaused, useAlertsPaused } from "../alertPrefs";

/**
 * Live alert pop-ups with sound. Whenever the server announces an alert over the live feed — a new Elevated or
 * Critical escalation incident, or a coverage surge on one of the user's monitoring queries — a card opens in the
 * corner of whatever page is showing, with what happened, where, why it was flagged and the headlines behind it,
 * and a short tone plays (a rising three-note alarm for Critical, two notes for Elevated). Critical cards stay
 * until dismissed. Sound can be switched off from the card stack; the choice is remembered in this browser.
 * Admins can edit a card's text and push it to clients as a broadcast from the card itself (AlertBroadcast).
 */

const SOUND_KEY = "lens.alertSound";
const soundOn = () => {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
};

let audio: AudioContext | null = null;

/** The aid-worker alert's own sound (13 Dec 2026): a bright bell-like rising call, three notes then a long high one,
 *  unlike the Critical siren or the Elevated two-tone, so it is recognised before the card is read. */
function aidChime(onNote?: () => void) {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    audio = audio ?? new Ctx();
    const ctx = audio;
    void ctx.resume();
    const notes: [number, number][] = [
      [784, 0.18],
      [988, 0.18],
      [1175, 0.18],
      [1568, 0.55],
    ];
    let t = ctx.currentTime;
    notes.forEach(([hz, len], i) => {
      for (const [mult, vol] of [
        [1, 0.11],
        [2.01, 0.035],
      ] as const) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = hz * mult;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + len * 1.6);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + len * 1.7);
      }
      if (onNote) setTimeout(onNote, (t - ctx.currentTime) * 1000);
      t += len;
      void i;
    });
  } catch {
    /* audio not available */
  }
}
/** Plays the tone for a level. Fails silently when the browser has not yet allowed audio. */
function beep(level: AlertItem["level"], onNote?: () => void) {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    audio = audio ?? new Ctx();
    const ctx = audio;
    void ctx.resume();
    const notes = level === "critical" ? [880, 1100, 1320, 880, 1100, 1320] : level === "elevated" ? [740, 988] : [660];
    const gap = level === "critical" ? 0.2 : 0.26;
    notes.forEach((hz, i) => {
      const t = ctx.currentTime + i * gap;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = level === "critical" ? "square" : "sine";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level === "critical" ? 0.12 : 0.1, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + gap * 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + gap);
      if (onNote) setTimeout(onNote, i * gap * 1000);
    });
  } catch {
    /* audio not available */
  }
}

const LEVEL_STYLE: Record<string, { color: string; label: string }> = {
  critical: { color: "#ff3d3d", label: "CRITICAL" },
  elevated: { color: "#ff9500", label: "ELEVATED" },
  info: { color: "#4dd0ff", label: "ALERT" },
};

export default function AlertPopups({
  liveMessage,
  onOpenQuery,
  onShowOnMap,
  isAdmin = false,
  onOpenComposer,
}: {
  liveMessage: { type: string; payload: unknown } | null;
  onOpenQuery: (queryId: string) => void;
  onShowOnMap: (focus?: { lat: number; lng: number; zoom: number; incidentId?: string }) => void;
  isAdmin?: boolean;
  onOpenComposer?: (draft: BroadcastMessage) => void;
}) {
  const [cards, setCards] = useState<AlertItem[]>([]);
  const [sound, setSound] = useState(soundOn);
  const seen = useRef(new Set<string>());
  const [silenced, setSilenced] = useState<Set<string>>(new Set());
  const paused = useAlertsPaused();
  const [pulse, setPulse] = useState(0);
  // Cards being edited for a broadcast, with their draft text. An edited card stays open until closed.
  const [drafts, setDrafts] = useState<Record<string, BroadcastMessage>>({});
  // The incident behind each card (for its map, analysis and advice) and the other live incidents, for the map.
  const [incidents, setIncidents] = useState<Record<string, EscalationIncident>>({});
  const [live, setLive] = useState<EscalationIncident[]>([]);
  const incidentIds = cards.map((c) => c.metric_snapshot?.incidentId).filter((x): x is string => !!x).join(",");
  useEffect(() => {
    if (!incidentIds) return;
    let gone = false;
    for (const id of incidentIds.split(",")) {
      api.getIncident(id).then((i) => !gone && setIncidents((p) => ({ ...p, [id]: i }))).catch(() => undefined);
    }
    api
      .getConflictEscalation()
      .then((fc) => !gone && setLive(fc.features.map((f) => (f.properties as { incident?: EscalationIncident }).incident).filter((x): x is EscalationIncident => !!x)))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [incidentIds]);
  const goTo = (al: AlertItem, i: EscalationIncident) => {
    onShowOnMap({ lat: i.lat, lng: i.lon, zoom: focusZoom(i.geoPrecision), incidentId: i.id });
    dismiss(al.id);
  }; // bumped on every note of the alarm, so each globe sends out a burst with it

  useEffect(() => {
    if (!liveMessage || liveMessage.type !== "alert") return;
    const al = liveMessage.payload as AlertItem;
    if (!al?.id || seen.current.has(al.id)) return;
    seen.current.add(al.id);
    if (alertsPaused()) return; // peace of mind: nothing opens, nothing sounds
    setCards((prev) => [al, ...prev].slice(0, 4));
  }, [liveMessage]);

  // The sound repeats until every open card has been silenced or dismissed.
  // An alert involving aid or NGO staff sounds first, with its own chime.
  const rank = (c: AlertItem) => (c.metric_snapshot?.aidWorkers ? 0 : c.level === "critical" ? 1 : 2);
  const loudest = cards.filter((c) => !silenced.has(c.id)).sort((a, b) => rank(a) - rank(b))[0];
  const loudestId = loudest?.id;
  const loudestLevel = loudest?.level;
  const loudestAid = !!loudest?.metric_snapshot?.aidWorkers;
  useEffect(() => {
    if (!loudestId || !loudestLevel || paused || !sound) return;
    const blink = () => setPulse((n) => n + 1);
    const play = () => (loudestAid ? aidChime(blink) : beep(loudestLevel, blink));
    play();
    const t = setInterval(play, loudestAid ? 3000 : loudestLevel === "critical" ? 2600 : 3200);
    return () => clearInterval(t);
  }, [loudestId, loudestLevel, loudestAid, paused, sound]);
  // Pausing alerts closes whatever is open.
  useEffect(() => {
    if (paused) setCards([]);
  }, [paused]);

  if (cards.length === 0) return null;
  const dismiss = (id: string) => {
    setCards((prev) => prev.filter((c) => c.id !== id));
    setDrafts(({ [id]: _, ...rest }) => rest);
  };
  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    try {
      localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    } catch {
      /* ignore */
    }
    if (next) beep("info");
  };

  return (
    <div style={{ position: "fixed", top: 64, right: 16, zIndex: 3000, width: 490, maxWidth: "calc(100vw - 32px)", maxHeight: "calc(100vh - 80px)", overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
      {cards.map((al) => {
        const st = LEVEL_STYLE[al.level] ?? LEVEL_STYLE.info;
        const snap = al.metric_snapshot;
        const headlines = snap?.headlines?.slice(0, 3) ?? [];
        return (
          <div key={al.id} style={{ background: "rgba(10,12,22,0.97)", border: `1px solid ${st.color}`, borderLeft: `5px solid ${st.color}`, borderRadius: 8, padding: 12, color: "#e8e6e0", font: "13px/1.45 system-ui, sans-serif", boxShadow: `0 6px 30px rgba(0,0,0,0.6), 0 0 18px ${st.color}55` }}>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <span style={{ background: st.color, color: "#000", fontWeight: 800, fontSize: 10.5, letterSpacing: "0.08em", padding: "2px 7px", borderRadius: 4 }}>{st.label}</span>
              {snap?.aidWorkers && (
                <span title="Humanitarian or NGO staff, premises or convoys involved" style={{ background: "#009edb", color: "#fff", fontWeight: 800, fontSize: 10.5, letterSpacing: "0.08em", padding: "2px 7px", borderRadius: 4 }}>
                  AID WORKERS
                </span>
              )}
              {snap?.abduction && (
                <span style={{ background: "#7c3aed", color: "#fff", fontWeight: 800, fontSize: 10.5, letterSpacing: "0.08em", padding: "2px 7px", borderRadius: 4 }}>ABDUCTION</span>
              )}
              <span style={{ opacity: 0.6, fontSize: 11 }}>{al.query_name ? `Monitoring: ${al.query_name}` : "Conflict escalation"}</span>
              <span style={{ flex: 1 }} />
              <button onClick={() => dismiss(al.id)} title="Dismiss" style={{ background: "none", border: "none", color: "#9b978e", cursor: "pointer", fontSize: 16, lineHeight: 1 }}>×</button>
            </div>
            <div style={{ fontWeight: 700, marginBottom: 3 }}>{al.title}</div>
            {al.geo_label && <div style={{ color: "#f0d060", fontSize: 12, marginBottom: 3 }}>📍 {al.geo_label}</div>}
            {snap?.incidentId && (al.level === "elevated" || al.level === "critical") &&
              (incidents[snap.incidentId] && Number.isFinite(incidents[snap.incidentId].lat) && Number.isFinite(incidents[snap.incidentId].lon) ? (
                <IncidentMiniMap incident={incidents[snap.incidentId]} others={live} onGo={(i) => goTo(al, i)} />
              ) : (
                <EscalationMap incidentId={snap.incidentId} />
              ))}
            {drafts[al.id] && (
              <AlertBroadcast
                draft={drafts[al.id]}
                onChange={(d) => setDrafts((p) => ({ ...p, [al.id]: d }))}
                onClose={() => setDrafts(({ [al.id]: _, ...rest }) => rest)}
                onOpenComposer={(d) => { onOpenComposer?.(d); dismiss(al.id); }}
              />
            )}
            {!drafts[al.id] && al.description && <div style={{ opacity: 0.9, marginBottom: 4 }}>{al.description.length > 320 ? `${al.description.slice(0, 320)}…` : al.description}</div>}
            {snap?.criteriaMet && snap.criteriaMet.length > 0 && (
              <ul style={{ margin: "4px 0", paddingLeft: 18, opacity: 0.8, fontSize: 12 }}>
                {snap.criteriaMet.slice(0, 3).map((c, i) => <li key={i}>{c}</li>)}
              </ul>
            )}
            {!drafts[al.id] && snap?.incidentId && incidents[snap.incidentId] && <AnalysisAndAdvice incident={incidents[snap.incidentId]} color={st.color} />}
            {headlines.length > 0 && (
              <div style={{ fontSize: 12, margin: "4px 0" }}>
                {headlines.map((h, i) => (
                  <div key={i}>
                    • {h.url ? <a href={h.url} target="_blank" rel="noreferrer" style={{ color: "#8ec5ff" }}>{h.title}</a> : h.title}
                    {h.source && <span style={{ opacity: 0.55 }}> — {h.source}</span>}
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
              {al.query_id ? (
                <button onClick={() => { onOpenQuery(al.query_id!); dismiss(al.id); }} style={btn}>Open query</button>
              ) : (
                <button
                  onClick={() => {
                    const inc = snap?.incidentId ? incidents[snap.incidentId] : undefined;
                    if (inc) goTo(al, inc);
                    else {
                      onShowOnMap(al.geo_lat != null && al.geo_lng != null ? { lat: al.geo_lat, lng: al.geo_lng, zoom: 8 } : undefined);
                      dismiss(al.id);
                    }
                  }}
                  style={btn}
                >
                  View on map
                </button>
              )}
              <button onClick={() => dismiss(al.id)} style={btn}>Dismiss</button>
              {isAdmin && !drafts[al.id] && (
                <button onClick={() => { setDrafts((p) => ({ ...p, [al.id]: alertDraft(al) })); setSilenced((p) => new Set(p).add(al.id)); }} style={btn} title="Edit this alert and push it to clients">✏️ Edit & push</button>
              )}
              {sound && !silenced.has(al.id) && (
                <button onClick={() => setSilenced((p) => new Set(p).add(al.id))} style={{ ...btn, borderColor: st.color }}>🔇 Stop sound</button>
              )}
              <span style={{ flex: 1 }} />
              <span style={{ opacity: 0.5, fontSize: 11 }}>{new Date(al.created_at).toLocaleTimeString()}</span>
            </div>
            </div>
            <div style={{ width: 104, flexShrink: 0, marginTop: 10 }} aria-hidden="true" title={al.geo_label ?? undefined}>
              <AlertGlobe lat={al.geo_lat} lng={al.geo_lng} color={st.color} beat={pulse} still={silenced.has(al.id)} />
            </div>
            </div>
          </div>
        );
      })}
      <div style={{ display: "flex", gap: 8, alignSelf: "flex-end" }}>
        <button onClick={() => setAlertsPaused(true)} style={btn} title="Close these and stop all alert pop-ups until you turn them back on (button in the top bar)">Pause all alerts</button>
        <button onClick={toggleSound} style={btn}>{sound ? "🔔 Sound on — click to mute" : "🔕 Sound muted — click to unmute"}</button>
      </div>
    </div>
  );
}

const btn: React.CSSProperties = { padding: "4px 10px", fontSize: 12, cursor: "pointer", border: "1px solid rgba(212,175,55,0.4)", background: "rgba(212,175,55,0.1)", color: "#e8e6e0", borderRadius: 5 };

const stripCites = (t: string) => t.replace(/\s*\[\d+\](\[\d+\])*/g, "").trim();

/** What the alert means and what to do: the analyst's assessment and outlook, and practical advice. */
function AnalysisAndAdvice({ incident, color }: { incident: EscalationIncident; color: string }) {
  const analysis = [incident.assessment, incident.outlook].map((t) => stripCites(t ?? "")).filter(Boolean);
  const advice = incident.advice ?? [];
  if (!analysis.length && !advice.length) return null;
  const head: React.CSSProperties = { fontSize: 10.5, letterSpacing: "0.12em", fontWeight: 800, color, margin: "8px 0 3px" };
  return (
    <div style={{ borderTop: "1px solid rgba(255,255,255,0.1)", marginTop: 6, paddingTop: 2 }}>
      {analysis.length > 0 && (
        <>
          <div style={head}>ANALYSIS{incident.preliminary ? " · PRELIMINARY" : ""}</div>
          {analysis.map((p, i) => (
            <div key={i} style={{ fontSize: 12.5, opacity: 0.92, marginBottom: 4 }}>{p}</div>
          ))}
        </>
      )}
      {advice.length > 0 && (
        <>
          <div style={head}>ADVICE</div>
          <ul style={{ margin: "2px 0 4px", paddingLeft: 18, fontSize: 12.5 }}>
            {advice.map((a, i) => (
              <li key={i} style={{ marginBottom: 3 }}>{a}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
