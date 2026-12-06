import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { tileOptions } from "../../mapProvider";
import { liveBasemap } from "../../liveBasemaps";
import { alertsPaused } from "../../alertPrefs";
import { useDutyBasemap } from "./DutyMap";
import { duty, STATUS_COLOR, STATUS_LABEL, CHANNEL_NAME, ago, hhmm, type DutyOverview, type DutyStaff, type TrailPoint } from "./dutyApi";
import "./duty.css";

/**
 * Duty of Care pop-ups, on every page of the Lens: the moment a staff member sends an SOS or a help request, misses a
 * check-in, or sends a field incident report, a card opens with who, what, when and how it arrived, and a live map of
 * where they are (their position and, during an SOS, the path they have moved along, refreshed every 10 seconds) or
 * of where the incident was reported. SOS and help requests sound an alarm until acknowledged, silenced or closed,
 * and open even when other alert pop-ups are paused. A Lens admin gets every organisation's; a client login only its
 * own (the Vigilens feed is scoped to the signed-in person).
 */

interface Report {
  id: number; occurred_at: number; lat: number | null; lon: number | null; tactic_code: string; actor: string;
  killed: number | null; injured: number | null; kidnapped: number | null; details: string; channels: string;
  coded: { tactic: string; operation: string; sector: string } | null;
}
interface Urgent {
  id: number; kind: "sos" | "help" | "missed" | "incident" | "sos-reminder"; detail: string; created_at: number; org_id: number; org: string;
  staff: DutyStaff | null; report: Report | null;
}

const KIND: Record<Urgent["kind"], { label: string; color: string; alarm: boolean }> = {
  sos: { label: "SOS", color: "#d1352b", alarm: true },
  "sos-reminder": { label: "SOS NOT ACKNOWLEDGED", color: "#d1352b", alarm: true },
  help: { label: "HELP REQUESTED", color: "#c2410c", alarm: true },
  missed: { label: "MISSED CHECK-IN", color: "#8a1c7c", alarm: false },
  incident: { label: "FIELD REPORT", color: "#b3690b", alarm: false },
};
const CURSOR = "lens.dutyUrgentCursor";

let ctx: AudioContext | null = null;
function alarm(urgent: boolean) {
  try {
    ctx = ctx ?? new AudioContext();
    const t = ctx.currentTime;
    const notes = urgent ? [[988, 0], [740, 0.3], [988, 0.6], [740, 0.9]] : [[660, 0], [880, 0.22]];
    for (const [f, at] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = urgent ? "square" : "sine"; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(urgent ? 0.25 : 0.18, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.26);
      o.start(t + at); o.stop(t + at + 0.28);
    }
  } catch { /* the browser has not allowed sound yet */ }
}

export default function DutyAlertPopups({ onOpen }: { onOpen: () => void }) {
  const [cards, setCards] = useState<Urgent[]>([]);
  const [silenced, setSilenced] = useState<Set<number>>(new Set());
  const cursor = useRef<number | null>((() => { try { const v = localStorage.getItem(CURSOR); return v == null ? null : Number(v); } catch { return null; } })());

  const poll = useCallback(async () => {
    try {
      const r = await duty<{ events: Urgent[]; latest: number }>(`/ops/urgent?after=${cursor.current ?? 0}`);
      // First time in this browser: start from now rather than opening a card for every past event.
      if (cursor.current == null) cursor.current = r.latest;
      else if (r.events.length) {
        cursor.current = Math.max(cursor.current, ...r.events.map((e) => e.id));
        const show = r.events.filter((e) => KIND[e.kind]?.alarm || !alertsPaused());
        if (show.length) setCards((prev) => [...show.reverse(), ...prev].slice(0, 5));
      }
      try { localStorage.setItem(CURSOR, String(cursor.current)); } catch { /* storage unavailable */ }
      return true;
    } catch {
      return false; // not connected, or a moment's network trouble: try again later
    }
  }, []);

  useEffect(() => {
    let timer = 0, live = true;
    const loop = async () => { const ok = await poll(); if (live) timer = window.setTimeout(loop, ok ? 10_000 : 60_000); };
    void loop();
    return () => { live = false; window.clearTimeout(timer); };
  }, [poll]);

  // The alarm repeats while any SOS or help card is open and not silenced; other cards chime once.
  const loud = cards.find((c) => KIND[c.kind].alarm && !silenced.has(c.id));
  useEffect(() => {
    if (!loud) return;
    alarm(true);
    const t = window.setInterval(() => alarm(true), 2500);
    return () => window.clearInterval(t);
  }, [loud?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const newest = cards[0]?.id;
  useEffect(() => { if (newest && cards[0] && !KIND[cards[0].kind].alarm) alarm(false); }, [newest]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = (id: number) => setCards((p) => p.filter((c) => c.id !== id));
  if (!cards.length) return null;
  return (
    <div className="duty-pops" role="region" aria-label="Duty of Care alerts">
      {cards.map((c) => <Card key={c.id} c={c} silenced={silenced.has(c.id)} onSilence={() => setSilenced((p) => new Set(p).add(c.id))} onClose={() => close(c.id)} onOpen={() => { close(c.id); onOpen(); }} />)}
    </div>
  );
}

function Card({ c, silenced, onSilence, onClose, onOpen }: { c: Urgent; silenced: boolean; onSilence: () => void; onClose: () => void; onOpen: () => void }) {
  const k = KIND[c.kind];
  const [staff, setStaff] = useState<DutyStaff | null>(c.staff);
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const [updated, setUpdated] = useState<number>(Date.now());
  const [acked, setAcked] = useState<boolean>(!!c.staff?.sosAckedAt);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // Live: the person's latest position and path, every 10 seconds while the card is open.
  useEffect(() => {
    if (!c.staff) return;
    let live = true;
    const load = () => duty<DutyOverview>(`/ops/overview?org=${c.org_id}`).then((ov) => {
      if (!live) return;
      const s = ov.staff.find((x) => x.id === c.staff!.id);
      if (s) { setStaff(s); setAcked(!!s.sosAckedAt); }
      setTrail(ov.trails?.[String(c.staff!.id)] || []);
      setUpdated(Date.now());
    }).catch(() => undefined);
    void load();
    const t = window.setInterval(load, 10_000);
    return () => { live = false; window.clearInterval(t); };
  }, [c.staff, c.org_id]);

  const r = c.report;
  const toll = r ? [r.killed ? `${r.killed} killed` : "", r.injured ? `${r.injured} injured` : "", r.kidnapped ? `${r.kidnapped} kidnapped` : ""].filter(Boolean).join(", ") : "";
  const where = r?.lat != null ? { lat: r.lat, lon: r.lon! } : staff?.lat != null ? { lat: staff.lat, lon: staff.lon! } : null;
  const canAck = (c.kind === "sos" || c.kind === "help" || c.kind === "sos-reminder") && staff && !acked;

  return (
    <article className="duty-pop" style={{ ["--k" as string]: k.color }} aria-live="assertive">
      <header>
        <span className="duty-pop-badge">{k.label}</span>
        <span className="duty-pop-org">{c.org}</span>
        <span style={{ flex: 1 }} />
        <span className="duty-pop-time">{hhmm(c.created_at)}</span>
        <button className="duty-pop-x" onClick={onClose} aria-label="Close" title="Close">×</button>
      </header>
      <h3>{staff?.name || "Removed staff member"}{staff?.base ? <small> · {staff.base}</small> : null}</h3>

      {r ? (
        <div className="duty-pop-report">
          <b>{r.coded ? `${r.coded.sector} — ${r.coded.operation} — ${r.coded.tactic}` : r.tactic_code || "Uncoded incident"}</b>
          {(toll || r.actor) && <div>{[toll, r.actor && `by ${r.actor}`].filter(Boolean).join(" · ")}</div>}
          {r.details && <p>{r.details}</p>}
          <div className="duty-pop-meta">Happened {hhmm(r.occurred_at)} · arrived by {r.channels.split(",").map((x) => CHANNEL_NAME[x] || x).join(", ")}{r.lat == null ? " · no GPS: the place is in the report" : ""}</div>
        </div>
      ) : (
        <p className="duty-pop-detail">{c.detail}</p>
      )}

      {staff && (
        <div className="duty-pop-meta">
          <span className="duty-pill" style={{ background: STATUS_COLOR[staff.status] }}>{STATUS_LABEL[staff.status]}</span>{" "}
          last heard {ago(staff.lastSentAt)}{staff.channel ? ` via ${staff.channel}` : ""}{acked ? " · acknowledged" : ""}
        </div>
      )}

      {where ? (
        <>
          <PopMap point={where} staff={staff} trail={trail} report={r} color={k.color} />
          <div className="duty-pop-meta">
            <span className="duty-pop-live">● Live · updated {hhmm(updated)}</span> · {where.lat.toFixed(5)}, {where.lon.toFixed(5)} ·{" "}
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${where.lat},${where.lon}`} target="_blank" rel="noreferrer">Directions</a>
          </div>
        </>
      ) : (
        <p className="duty-pop-meta">No position yet: their phone has not sent a GPS fix.</p>
      )}

      {msg && <p className="duty-pop-meta" role="status">{msg}</p>}
      <div className="duty-row">
        {canAck && (
          <button className="duty-btn danger sm" disabled={busy} onClick={async () => {
            setBusy(true);
            try { const a = await duty<{ paths: string[] }>(`/ops/staff/${staff!.id}/ack`, { org: c.org_id }); setAcked(true); onSilence(); setMsg(`Acknowledged. ${a.paths.length ? "Sent by " + a.paths.join("; ") : "They'll see it in the app."}`); }
            catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
          }}>{busy ? "…" : "Acknowledge"}</button>
        )}
        <button className="duty-btn sm" onClick={onOpen}>Open in Duty of Care</button>
        {k.alarm && !silenced && <button className="duty-btn sm" onClick={onSilence}>🔇 Stop sound</button>}
        <button className="duty-btn sm" onClick={onClose}>Close</button>
      </div>
    </article>
  );
}

/** A small live map: the person (pulsing in SOS), the path they've moved along, and the reported incident. */
function PopMap({ point, staff, trail, report, color }: { point: { lat: number; lon: number }; staff: DutyStaff | null; trail: TrailPoint[]; report: Report | null; color: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [basemap] = useDutyBasemap();

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([point.lat, point.lon], 14);
    const b = liveBasemap(basemap);
    L.tileLayer(b.leafletUrl, { ...tileOptions(b.leafletUrl), maxZoom: 19, attribution: b.attribution, crossOrigin: true }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const g = layer.current, m = map.current;
    if (!g || !m) return;
    g.clearLayers();
    if (trail.length > 1) L.polyline(trail.map((p) => [p.lat, p.lon] as [number, number]), { color, weight: 3, dashArray: "6 6" }).addTo(g);
    if (report?.lat != null) {
      const icon = L.divIcon({ className: "duty-report-icon", html: `<span style="background:${color}"></span>`, iconSize: [16, 16], iconAnchor: [8, 8] });
      L.marker([report.lat, report.lon!], { icon }).addTo(g);
    }
    if (staff?.lat != null) {
      const alarmOn = staff.status === "sos" || staff.status === "help";
      if (alarmOn) L.circleMarker([staff.lat, staff.lon!], { radius: 22, color: STATUS_COLOR[staff.status], weight: 2, fill: false, className: "duty-pulse", interactive: false }).addTo(g);
      L.circleMarker([staff.lat, staff.lon!], { radius: 9, color: "#fff", weight: 2, fillColor: STATUS_COLOR[staff.status], fillOpacity: 1 }).addTo(g)
        .bindTooltip(`${staff.name}`, { direction: "top", offset: [0, -8] });
    }
    // Follow the person while they move; keep the report in view too.
    const pts: L.LatLngExpression[] = [];
    if (staff?.lat != null) pts.push([staff.lat, staff.lon!]);
    if (report?.lat != null) pts.push([report.lat, report.lon!]);
    if (pts.length > 1) m.fitBounds(L.latLngBounds(pts).pad(0.5), { maxZoom: 15 });
    else if (pts.length === 1) m.panTo(pts[0]);
  }, [staff, trail, report, color]);

  return <div ref={box} className="duty-pop-map" role="img" aria-label="Live map of the person's position" />;
}
