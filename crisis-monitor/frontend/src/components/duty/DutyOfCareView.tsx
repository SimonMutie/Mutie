import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AuthUser } from "../../api";
import DutyMap, { BasemapPicker, useDutyBasemap } from "./DutyMap";
import {
  duty, STATUS_COLOR, STATUS_LABEL, RANK, CHANNEL_NAME, hhmm, ago, dayTime,
  type DutyOverview, type DutyOrg, type DutyStaff, type DutyStatus, type DutyIncident, type Exposure,
} from "./dutyApi";
import "./duty.css";
import PlacePicker, { type AlertPlace } from "./PlacePicker";
import { EscalationTab, AlarmLadder, alarmLine } from "./EscalationMatrix";
import { MediaGallery } from "../IncidentMedia";

/**
 * Duty of Care: the duty officers' console for Vigilens, the field app that keeps check-ins, SOS, a team board and
 * incident reports moving through internet shutdowns (internet, SMS, LoRa mesh, satellite, voice relay). Staff data
 * lives in Vigilens's own database; this view reads it through /api/duty-of-care for the signed-in person's
 * organisation (Lens admins can switch between organisations).
 */

type Tab = "live" | "exposure" | "reports" | "board" | "staff" | "alerts" | "escalation" | "settings";
const TABS: [Tab, string][] = [["live", "Live"], ["exposure", "Near escalations"], ["reports", "Field reports"], ["board", "Team board"], ["staff", "Staff"], ["alerts", "Alerts sent"], ["escalation", "Escalation matrix"], ["settings", "Settings"]];

export default function DutyOfCareView({ user }: { user: AuthUser }) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [orgs, setOrgs] = useState<DutyOrg[]>([]);
  const [orgId, setOrgId] = useState<number | null>(null);
  const [ov, setOv] = useState<DutyOverview | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("live");
  const [selected, setSelected] = useState<number | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const alarms = useRef(0);
  const readOnly = !!user.read_only;
  const canManage = !readOnly && (user.role === "admin" || user.is_client_admin);

  useEffect(() => {
    duty<{ connected: boolean }>("/status").then((r) => setConnected(r.connected)).catch(() => setConnected(false));
  }, []);

  const loadOrgs = useCallback(() => duty<{ orgs: DutyOrg[] }>("/ops/orgs").then((r) => {
    setOrgs(r.orgs);
    setOrgId((cur) => cur ?? r.orgs[0]?.id ?? null);
  }).catch((e) => setErr((e as Error).message)), []);
  useEffect(() => { if (connected) void loadOrgs(); }, [connected, loadOrgs]);

  const refresh = useCallback(async () => {
    if (!orgId) return;
    try {
      const r = await duty<DutyOverview>(`/ops/overview?org=${orgId}`);
      setOv(r); setUpdated(Date.now()); setErr("");
      const n = r.staff.filter((s) => (s.status === "sos" || s.status === "help") && !s.sosAckedAt).length;
      if (n > alarms.current) beep();
      alarms.current = n;
    } catch (e) { setErr((e as Error).message); }
  }, [orgId]);
  useEffect(() => { void refresh(); const i = window.setInterval(refresh, 10_000); return () => window.clearInterval(i); }, [refresh]);

  if (connected === false) return <NotConnected />;
  if (connected === null || (!ov && !err)) return <div className="duty-pad duty-muted">Loading Duty of Care…</div>;

  return (
    <div className="duty">
      <header className="duty-head">
        <div>
          <h2>Duty of Care</h2>
          <p className="duty-muted">Check-ins, SOS, field reports and the team board from Vigilens — still arriving when the internet is down, by SMS, mesh radio and satellite.</p>
        </div>
        <div className="duty-head-right">
          {orgs.length > 1 && (
            <select value={orgId ?? ""} onChange={(e) => { setOrgId(Number(e.target.value)); setOv(null); setSelected(null); }} aria-label="Organisation">
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          <span className={"duty-live" + (err ? " bad" : "")}>{err ? "Connection problem — retrying" : updated ? `Live · ${hhmm(updated)}` : ""}</span>
        </div>
      </header>
      <nav className="duty-tabs" aria-label="Duty of Care sections">
        {TABS.filter(([t]) => t !== "settings" || canManage).map(([t, label]) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{label}</button>
        ))}
      </nav>
      {err && !ov && <p className="duty-err duty-pad">{err}</p>}
      {ov && (
        tab === "live" ? <Live ov={ov} selected={selected} setSelected={setSelected} refresh={refresh} readOnly={readOnly} />
          : tab === "exposure" ? <ExposureTab ov={ov} readOnly={readOnly} />
            : tab === "reports" ? <ReportsTab orgId={ov.org.id} />
              : tab === "board" ? <BoardTab org={ov.org} readOnly={readOnly} canManage={canManage} />
                : tab === "staff" ? <StaffTab ov={ov} refresh={refresh} canManage={canManage} />
                  : tab === "alerts" ? <AlertsTab orgId={ov.org.id} />
                    : tab === "escalation" ? <EscalationTab orgId={ov.org.id} canManage={canManage} />
                    : <SettingsTab ov={ov} isAdmin={user.role === "admin"} onChange={() => { void refresh(); void loadOrgs(); }} />
      )}
    </div>
  );
}

function NotConnected() {
  return (
    <div className="duty duty-pad">
      <div className="duty-card" style={{ maxWidth: 760 }}>
        <h2>Duty of Care isn’t connected yet</h2>
        <p>This part of the Lens shows your staff’s check-ins, SOS alerts, field incident reports and team board from <b>Vigilens</b>, the field app that keeps working through internet shutdowns.</p>
        <p className="duty-muted">To switch it on: deploy the <code>vigilens</code> Worker from this repository, then give the Lens Worker the secret <code>VIGILENS_LINK_KEY</code> (the same value as Vigilens’s <code>LENS_LINK_KEY</code>) and either the <code>VIGILENS</code> service binding or <code>VIGILENS_URL</code>. The steps are in <code>vigilens/README.md</code>.</p>
      </div>
    </div>
  );
}

function Stat({ n, l, c }: { n: number | string; l: string; c: DutyStatus }) {
  const hot = (c === "sos" || c === "help" || c === "missed") && n !== 0;
  return <div className={"duty-stat" + (hot ? " hot" : "")} style={{ ["--c" as string]: STATUS_COLOR[c] }}><b>{n}</b><span>{l}</span></div>;
}

function Live({ ov, selected, setSelected, refresh, readOnly }: { ov: DutyOverview; selected: number | null; setSelected: (id: number | null) => void; refresh: () => void; readOnly: boolean }) {
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const s of ov.staff) c[s.status] = (c[s.status] || 0) + 1;
    return c;
  }, [ov]);
  const enrolled = ov.staff.filter((s) => s.active && s.enrolled).length;
  const sorted = useMemo(() => [...ov.staff].filter((s) => s.active).sort((a, b) => RANK.indexOf(a.status) - RANK.indexOf(b.status) || a.name.localeCompare(b.name)), [ov]);
  const sel = ov.staff.find((s) => s.id === selected) || null;
  const onSelect = useCallback((id: number) => setSelected(id), [setSelected]);
  const [basemap, setBasemap] = useDutyBasemap();
  return (
    <div className="duty-live-grid">
      <section className="duty-stats" aria-label="Summary">
        <Stat n={`${counts.ok || 0}/${enrolled}`} l="Accounted for" c="ok" />
        <Stat n={counts.sos || 0} l="SOS" c="sos" />
        <Stat n={counts.help || 0} l="Need help" c="help" />
        <Stat n={counts.missed || 0} l="Missed check-in" c="missed" />
        <Stat n={counts.overdue || 0} l="Overdue" c="overdue" />
        <Stat n={counts.awaiting || 0} l="Awaiting first" c="awaiting" />
      </section>
      <section className="duty-mapwrap">
        <div className="duty-maphead"><h3>Staff positions <span className="duty-small">· updates every 10 seconds · ◆ field reports, last 48 h</span></h3><BasemapPicker value={basemap} onChange={setBasemap} /></div>
        <div className="duty-mapcard"><DutyMap staff={ov.staff} selected={selected} onSelect={onSelect} basemap={basemap} trails={ov.trails} reports={ov.reports} /></div>
      </section>
      <aside className="duty-side">
        {sel && <Detail s={sel} ov={ov} orgId={ov.org.id} onClose={() => setSelected(null)} onChange={refresh} readOnly={readOnly} />}
        <div className="duty-card">
          <h3>People</h3>
          {!sorted.length && <p className="duty-muted">No one added yet. Add staff under Staff, then give each their enrollment code.</p>}
          <ul className="duty-people">
            {sorted.map((s) => (
              <li key={s.id} className={s.id === selected ? "sel" : ""}>
                <button className="duty-person" onClick={() => setSelected(s.id)}>
                  <i style={{ background: STATUS_COLOR[s.status] }} />
                  <span><b>{s.name}</b><small>{s.base || "—"} · {STATUS_LABEL[s.status]} · {ago(s.lastSentAt, ov.serverTime)}</small>{(s.status === "sos" || s.status === "help") && ov.escalation?.alarms[s.id] && <small className="esc-line">{alarmLine(ov.escalation.alarms[s.id], ov.serverTime)}</small>}</span>
                </button>
                {!readOnly && (s.status === "sos" || s.status === "help") && !s.sosAckedAt && <AckButton s={s} orgId={ov.org.id} onDone={refresh} />}
              </li>
            ))}
          </ul>
        </div>
        {!readOnly && <Broadcast orgId={ov.org.id} rollcall={ov.rollcall} staff={ov.staff} onDone={refresh} />}
      </aside>
      <section className="duty-card duty-feed">
        <h3>Activity</h3>
        <ul>
          {ov.events.map((e) => <li key={e.id} className={"ev-" + e.kind}><time>{hhmm(e.created_at)}</time><span>{e.detail}</span></li>)}
          {!ov.events.length && <li><span className="duty-muted">No activity yet.</span></li>}
        </ul>
      </section>
    </div>
  );
}

function AckButton({ s, orgId, onDone }: { s: DutyStaff; orgId: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return <button className="duty-btn danger sm" disabled={busy} onClick={async () => { setBusy(true); try { await duty(`/ops/staff/${s.id}/ack`, { org: orgId }); onDone(); } finally { setBusy(false); } }}>{busy ? "…" : "Acknowledge"}</button>;
}

function Detail({ s, ov, orgId, onClose, onChange, readOnly }: { s: DutyStaff; ov: DutyOverview; orgId: number; onClose: () => void; onChange: () => void; readOnly: boolean }) {
  const [trail, setTrail] = useState<{ seq: number; type: string; sent_at: number; received_at: number; channels: string }[]>([]);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { duty<{ messages: typeof trail }>(`/ops/staff/${s.id}/trail?org=${orgId}`).then((r) => setTrail(r.messages)).catch(() => undefined); }, [s.id, s.lastContactAt, orgId]);
  const alarm = s.status === "sos" || s.status === "help";
  return (
    <div className={"duty-card duty-detail" + (alarm ? " alarm" : "")}>
      <div className="duty-detail-head">
        <div><h3>{s.name}</h3><p>{s.role || "Staff"} · {s.base || "no base"} · <b style={{ color: STATUS_COLOR[s.status] }}>{STATUS_LABEL[s.status]}</b></p></div>
        <button className="duty-link" onClick={onClose}>Close</button>
      </div>
      <dl className="duty-dl">
        <dt>Last message</dt><dd>{hhmm(s.lastSentAt)} ({ago(s.lastSentAt)}) via {s.channel || "—"}</dd>
        <dt>Position</dt><dd>{s.lat != null ? <a href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lon}#map=14/${s.lat}/${s.lon}`} target="_blank" rel="noreferrer">{s.lat.toFixed(5)}, {s.lon!.toFixed(5)}</a> : "No fix yet"}</dd>
        <dt>Reach by</dt><dd>{[s.phone && `SMS ${s.phone}`, s.satImei && "satellite", s.kit.includes("mesh") && "mesh"].filter(Boolean).join(" · ") || "app only"}</dd>
        <dt>Check-ins</dt><dd>every {s.interval / 60} h</dd>
      </dl>
      {alarm && <AlarmLadder a={ov.escalation?.alarms[s.id]} ov={ov} />}
      {alarm && !readOnly && (
        <div className="duty-actions">
          {!s.sosAckedAt ? (
            <>
              <textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Message to send with the acknowledgement (optional)" rows={2} />
              <button className="duty-btn danger" onClick={async () => { await duty(`/ops/staff/${s.id}/ack`, { org: orgId, message: msg }); setMsg(""); onChange(); }}>Acknowledge and reply</button>
            </>
          ) : <p className="duty-ok">Acknowledged at {hhmm(s.sosAckedAt)}.</p>}
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Resolution note, e.g. team reached her" aria-label="Resolution note" />
          <button className="duty-btn" onClick={async () => { await duty(`/ops/staff/${s.id}/resolve`, { org: orgId, note }); setNote(""); onChange(); }}>Mark resolved</button>
        </div>
      )}
      <h4>Message trail</h4>
      <div className="duty-scroll">
        <table className="duty-table">
          <thead><tr><th>Sent</th><th>Type</th><th>Arrived by</th><th>Delay</th></tr></thead>
          <tbody>
            {trail.map((m) => <tr key={m.seq + "-" + m.sent_at}><td className="n">{hhmm(m.sent_at)}</td><td>{m.type.toUpperCase()}</td><td>{m.channels.split(",").map((c) => CHANNEL_NAME[c] || c).join(", ")}</td><td className="n">{Math.max(0, Math.round((m.received_at - m.sent_at) / 60000))} min</td></tr>)}
            {!trail.length && <tr><td colSpan={4}>No messages yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Broadcast({ orgId, rollcall, staff, onDone }: { orgId: number; rollcall: DutyOverview["rollcall"]; staff: DutyStaff[]; onDone: () => void }) {
  const [text, setText] = useState("");
  const [sms, setSms] = useState(true);
  const [sat, setSat] = useState(true);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState("");
  const [confirm, setConfirm] = useState<"alert" | "rollcall" | null>(null);
  const [place, setPlace] = useState<AlertPlace | null>(null);
  const [pinning, setPinning] = useState(false);
  async function go(kind: "alert" | "rollcall") {
    setBusy(true); setRes("");
    try {
      const r = await duty<{ staff: number; sms: number; sat: number }>("/ops/alerts", { org: orgId, kind, body: text, sms, sat, place: kind === "alert" ? place : null });
      setRes(`Sent to ${r.staff} people: in the app, ${r.sms} by SMS, ${r.sat} by satellite, and on the mesh at each base.`); setText(""); setPlace(null); setPinning(false); onDone();
    } catch (e) { setRes((e as Error).message); } finally { setBusy(false); setConfirm(null); }
  }
  const missing = rollcall ? staff.filter((s) => s.active && s.enrolled && !rollcall.replied.includes(s.id)) : [];
  return (
    <div className="duty-card">
      <h3>Alert or roll call</h3>
      {rollcall && (
        <div className="duty-rc">
          <div className="duty-row spread"><b>Roll call {hhmm(rollcall.startedAt)}</b><span>{rollcall.replied.length} of {rollcall.total} replied</span></div>
          <div className="duty-bar"><i style={{ width: `${rollcall.total ? (rollcall.replied.length / rollcall.total) * 100 : 0}%` }} /></div>
          {missing.length > 0 && <p className="duty-small">No reply yet: {missing.map((s) => s.name).join(", ")}</p>}
        </div>
      )}
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={400} placeholder="e.g. Protests moving along Kenyatta Avenue. Avoid the CBD until 18:00." aria-label="Alert text" />
      <div className="duty-row">
        <label className="duty-check"><input type="checkbox" checked={sms} onChange={(e) => setSms(e.target.checked)} />SMS too</label>
        <label className="duty-check"><input type="checkbox" checked={sat} onChange={(e) => setSat(e.target.checked)} />Satellite too</label>
        <label className="duty-check"><input type="checkbox" checked={pinning || !!place} onChange={(e) => { setPinning(e.target.checked); if (!e.target.checked) setPlace(null); }} />Mark the area on a map</label>
        <span className="duty-small">{text.length}/400</span>
      </div>
      {(pinning || place) && <PlacePicker value={place} onChange={setPlace} staff={staff} />}
      {confirm ? (
        <div className="duty-row">
          <span className="duty-small">{confirm === "rollcall" ? "Ask everyone to confirm their status now?" : "Send this alert to everyone?"}</span>
          <button className="duty-btn primary" disabled={busy} onClick={() => go(confirm)}>{busy ? "Sending…" : "Yes, send"}</button>
          <button className="duty-btn" onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      ) : (
        <div className="duty-row">
          <button className="duty-btn primary" disabled={!text.trim()} onClick={() => setConfirm("alert")}>Send alert</button>
          <button className="duty-btn" onClick={() => setConfirm("rollcall")}>Start roll call</button>
        </div>
      )}
      {res && <p className="duty-small" role="status">{res}</p>}
    </div>
  );
}

const LEVEL_COLOR: Record<string, string> = { critical: "#d1352b", elevated: "#b3690b", watch: "#2f66f0" };

function ExposureTab({ ov, readOnly }: { ov: DutyOverview; readOnly: boolean }) {
  const [radius, setRadius] = useState(30);
  const [data, setData] = useState<{ exposures: Exposure[]; staffLocated: number } | null>(null);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState<{ ex: Exposure; text: string } | null>(null);
  const [sent, setSent] = useState("");
  const load = useCallback(() => duty<{ exposures: Exposure[]; staffLocated: number }>(`/exposure?org=${ov.org.id}&radiusKm=${radius}`).then((r) => { setData(r); setErr(""); }).catch((e) => setErr((e as Error).message)), [ov.org.id, radius]);
  useEffect(() => { void load(); const i = window.setInterval(load, 60_000); return () => window.clearInterval(i); }, [load]);
  const exposedIds = new Set((data?.exposures || []).flatMap((x) => x.staff.map((s) => s.id)));
  const [basemap, setBasemap] = useDutyBasemap();
  return (
    <div className="duty-pad duty-exposure">
      <section className="duty-card">
        <div className="duty-row spread">
          <div>
            <h3>Staff near active escalations</h3>
            <p className="duty-small">Each active escalation the Lens has flagged, with the people whose last position is within the distance chosen. Positions are only as recent as each person’s last message.</p>
          </div>
          <label className="duty-row">Within
            <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>{[5, 10, 20, 30, 50, 100, 200].map((k) => <option key={k} value={k}>{k} km</option>)}</select>
          </label>
        </div>
        {err && <p className="duty-err">{err}</p>}
        {data && !data.exposures.length && <p className="duty-ok">No one is within {radius} km of an active escalation{data.staffLocated ? "" : " (no staff position known yet)"}.</p>}
        {sent && <p className="duty-ok" role="status">{sent}</p>}
      </section>
      <div className="duty-exp-grid">
        <section className="duty-mapwrap">
          <div className="duty-maphead"><h3>Escalations and the people near them</h3><BasemapPicker value={basemap} onChange={setBasemap} /></div>
          <div className="duty-mapcard short"><DutyMap staff={ov.staff.filter((s) => exposedIds.has(s.id))} selected={null} onSelect={() => undefined} exposures={data?.exposures} radiusKm={radius} basemap={basemap} /></div>
        </section>
        <div className="duty-exp-list">
          {(data?.exposures || []).map((x) => (
            <article key={x.escalation.id} className="duty-card duty-exp" style={{ borderLeftColor: LEVEL_COLOR[x.escalation.level] }}>
              <div className="duty-row spread"><b>{x.escalation.headline || x.escalation.place || "Escalation"}</b><span className="duty-pill" style={{ background: LEVEL_COLOR[x.escalation.level] }}>{x.escalation.level}</span></div>
              <p className="duty-small">{[x.escalation.place, x.escalation.country].filter(Boolean).join(", ")}{x.escalation.lastEventDate ? ` · latest ${x.escalation.lastEventDate}` : ""}</p>
              <ul className="duty-near">
                {x.staff.map((s) => <li key={s.id}><i style={{ background: STATUS_COLOR[s.status] }} /><b>{s.name}</b> <span className="duty-small">{s.km} km · {STATUS_LABEL[s.status]} · last heard {ago(s.lastSentAt)}</span></li>)}
              </ul>
              {!readOnly && (draft?.ex.escalation.id === x.escalation.id ? (
                <div className="duty-actions">
                  <textarea rows={3} value={draft.text} onChange={(e) => setDraft({ ex: x, text: e.target.value })} maxLength={400} aria-label="Alert to these people" />
                  <div className="duty-row">
                    <button className="duty-btn primary" onClick={async () => {
                      try {
                        const r = await duty<{ staff: number; sms: number; sat: number }>("/ops/alerts", { org: ov.org.id, kind: "alert", body: draft.text, staffIds: x.staff.map((s) => s.id), place: { lat: x.escalation.lat, lon: x.escalation.lon, radiusKm: 2, label: (x.escalation.place || "").slice(0, 24) } });
                        setSent(`Alert sent to ${r.staff} ${r.staff === 1 ? "person" : "people"} near ${x.escalation.place || "the escalation"}: in the app, ${r.sms} by SMS, ${r.sat} by satellite.`);
                        setDraft(null);
                      } catch (e) { setErr((e as Error).message); }
                    }}>Send to {x.staff.length === 1 ? x.staff[0].name : `these ${x.staff.length} people`}</button>
                    <button className="duty-btn" onClick={() => setDraft(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="duty-row">
                  <button className="duty-btn primary sm" onClick={() => setDraft({ ex: x, text: `${x.escalation.level === "critical" ? "URGENT: " : ""}${x.escalation.headline || "Escalation"} near ${x.escalation.place || "your area"}. Stay where you are if safe, avoid the area, and check in now.` })}>Alert these people</button>
                </div>
              ))}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

function ReportsTab({ orgId }: { orgId: number }) {
  const [list, setList] = useState<DutyIncident[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const load = useCallback(() => duty<{ incidents: DutyIncident[] }>(`/ops/incidents?org=${orgId}`).then((r) => setList(r.incidents)).catch(() => undefined), [orgId]);
  useEffect(() => { void load(); const i = window.setInterval(load, 20_000); return () => window.clearInterval(i); }, [load]);
  return (
    <div className="duty-pad">
      <section className="duty-card">
        <h3>Field incident reports</h3>
        <p className="duty-small">Photos, video and voice notes follow their report over the internet when the phone has a connection. Reported by staff from the field, coded in the Afrilens codebook on their phone, and sent by whatever route was open. Every report also goes to the incident review queue under Trends &amp; Patterns, where an analyst checks it before it joins the incident database.</p>
        <div className="duty-scroll">
          <table className="duty-table">
            <thead><tr><th>When</th><th>Incident</th><th>Toll</th><th>Reported by</th><th>Where</th><th>Arrived by</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <Fragment key={r.id}>
                <tr>
                  <td className="n">{dayTime(r.occurred_at)}</td>
                  <td><b>{r.coded ? `${r.coded.operation} — ${r.coded.tactic}` : r.tactic_code || "Uncoded"}</b><br /><span className="duty-small">{r.coded?.sector}{r.actor ? ` · ${r.actor}` : ""}</span><br />{r.details}
                    {!!r.media?.length && <><br /><button className="duty-link" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? "Hide" : "📎"} {r.media.length} {r.media.length === 1 ? "file" : "files"} ({r.media.map((m) => m.kind === "audio" ? "voice note" : m.kind).join(", ")})</button></>}</td>
                  <td className="n">{[r.killed ? `${r.killed} killed` : "", r.injured ? `${r.injured} injured` : "", r.kidnapped ? `${r.kidnapped} kidnapped` : ""].filter(Boolean).join(", ") || "—"}</td>
                  <td>{r.reporter}<br /><span className="duty-small">{r.base}</span></td>
                  <td>{r.lat != null ? <a href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lon}#map=14/${r.lat}/${r.lon}`} target="_blank" rel="noreferrer">{r.lat.toFixed(4)}, {r.lon!.toFixed(4)}</a> : "No GPS"}</td>
                  <td className="duty-small">{r.channels.split(",").map((c) => CHANNEL_NAME[c] || c).join(", ")}{r.received_at - r.occurred_at > 30 * 60000 ? ` · ${Math.round((r.received_at - r.occurred_at) / 60000)} min after` : ""}</td>
                </tr>
                {open === r.id && !!r.media?.length && (
                  <tr><td colSpan={6}><MediaGallery items={r.media} src={(id) => `/api/duty-of-care/ops/media/${id}?org=${orgId}`} /></td></tr>
                )}
                </Fragment>
              ))}
              {!list.length && <tr><td colSpan={6}>No field reports yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function BoardTab({ org, readOnly, canManage }: { org: DutyOrg; readOnly: boolean; canManage: boolean }) {
  const [notes, setNotes] = useState<{ id: number; device_id: number; author: string; body: string; sent_at: number; received_at: number; channels: string }[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sms, setSms] = useState(org.board_sms ?? 1);
  const load = useCallback(() => duty<{ notes: typeof notes }>(`/ops/board?org=${org.id}`).then((r) => setNotes(r.notes)).catch(() => undefined), [org.id]);
  useEffect(() => { void load(); const i = window.setInterval(load, 10_000); return () => window.clearInterval(i); }, [load]);
  const bytes = new TextEncoder().encode(text).length;
  return (
    <div className="duty-pad duty-board">
      {!readOnly && (
        <section className="duty-card">
          <h3>Team board</h3>
          <p className="duty-small">One shared space for the whole organisation. Notes reach phones over the internet, over the mesh at each base, and by satellite; staff without the app get them by SMS. Notes are encrypted with the organisation’s key.</p>
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Curfew from 19:00 tonight. Stay in your compounds." aria-label="New note" />
          <div className="duty-row spread">
            <span className="duty-small">{bytes > 110 ? `${bytes - 110} too long for one mesh message` : `${110 - bytes} left`}</span>
            <button className="duty-btn primary" disabled={busy || !text.trim() || bytes > 110} onClick={async () => {
              setBusy(true); setErr("");
              try { await duty("/ops/board", { org: org.id, text }); setText(""); void load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
            }}>{busy ? "Posting…" : "Post to board"}</button>
          </div>
          {err && <p className="duty-err">{err}</p>}
          {canManage && (
            <label className="duty-small duty-row">Also text notes by SMS to
              <select value={sms} onChange={async (e) => { const v = Number(e.target.value); setSms(v); await duty(`/ops/orgs/${org.id}/board`, { sms: v }, "PATCH").catch(() => undefined); }} aria-label="SMS copies of notes">
                <option value={1}>staff without the app</option>
                <option value={2}>everyone — use during a data shutdown</option>
                <option value={0}>nobody</option>
              </select>
            </label>
          )}
        </section>
      )}
      <section className="duty-card">
        <ul className="duty-notes">
          {notes.map((n) => (
            <li key={n.id} className={n.device_id === 0 ? "hq" : ""}>
              <div className="duty-row spread"><b>{n.author}</b><span className="duty-small">{dayTime(n.sent_at)} · via {n.channels.split(",").map((c) => CHANNEL_NAME[c] || c).join(", ")}{n.received_at - n.sent_at > 5 * 60000 ? ` · arrived ${Math.round((n.received_at - n.sent_at) / 60000)} min later` : ""}</span></div>
              <p>{n.body}</p>
            </li>
          ))}
          {!notes.length && <li className="duty-small">No notes yet.</li>}
        </ul>
      </section>
    </div>
  );
}

const INTERVALS = [60, 120, 240, 360, 480, 720, 1440];

function StaffTab({ ov, refresh, canManage }: { ov: DutyOverview; refresh: () => void; canManage: boolean }) {
  const blank = { name: "", role: "", phone: "", base: "", satImei: "", kit: "", interval: 240 };
  const [f, setF] = useState(blank);
  const [code, setCode] = useState<{ name: string; code: string } | null>(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<number | null>(null);
  const [draft, setDraft] = useState<Partial<DutyStaff>>({});
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const org = ov.org.id;
  return (
    <div className="duty-pad duty-staff">
      {canManage && (
        <section className="duty-card">
          <h3>Add a person</h3>
          <form className="duty-form" onSubmit={async (e) => {
            e.preventDefault(); setErr("");
            try { const r = await duty<{ enrollCode: string }>("/ops/staff", { ...f, org }); setCode({ name: f.name, code: r.enrollCode }); setF(blank); refresh(); }
            catch (e2) { setErr((e2 as Error).message); }
          }}>
            <label>Name<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label>Role<input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="Field monitor" /></label>
            <label>Phone (for SMS)<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="0712 345678" inputMode="tel" /></label>
            <label>Base<input value={f.base} onChange={(e) => setF({ ...f, base: e.target.value })} placeholder="Garissa" /></label>
            <label>Satellite IMEI<input value={f.satImei} onChange={(e) => setF({ ...f, satImei: e.target.value })} placeholder="RockBLOCK device, optional" inputMode="numeric" /></label>
            <label>Kit<select value={f.kit} onChange={(e) => setF({ ...f, kit: e.target.value })}><option value="">Phone only</option><option value="mesh">Phone + mesh radio</option><option value="sat">Phone + satellite messenger</option><option value="mesh,sat">Phone + mesh + satellite</option></select></label>
            <label>Check in every<select value={f.interval} onChange={(e) => setF({ ...f, interval: Number(e.target.value) })}>{INTERVALS.map((m) => <option key={m} value={m}>{m / 60} hours</option>)}</select></label>
            <button className="duty-btn primary">Add and get enrollment code</button>
          </form>
          {err && <p className="duty-err">{err}</p>}
          {code && <p className="duty-code-out">Enrollment code for <b>{code.name}</b>: <code>{code.code}</code><br /><span className="duty-small">They open the Vigilens field app on their phone and enter it while they still have internet. It works once.</span></p>}
        </section>
      )}
      <section className="duty-card">
        <h3>People ({ov.staff.length})</h3>
        <div className="duty-scroll">
          <table className="duty-table">
            <thead><tr><th>Name</th><th>Base</th><th>Status</th><th>Reach by</th><th>Interval</th><th>Device</th>{canManage && <th />}</tr></thead>
            <tbody>
              {ov.staff.map((s) => edit === s.id ? (
                <tr key={s.id} className="editing">
                  <td><input value={draft.name ?? s.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label="Name" /><input value={draft.role ?? s.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })} aria-label="Role" /></td>
                  <td><input value={draft.base ?? s.base} onChange={(e) => setDraft({ ...draft, base: e.target.value })} aria-label="Base" /></td>
                  <td>{STATUS_LABEL[s.status]}</td>
                  <td><input value={draft.phone ?? s.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} aria-label="Phone" /><input value={draft.satImei ?? s.satImei} onChange={(e) => setDraft({ ...draft, satImei: e.target.value })} aria-label="Satellite IMEI" placeholder="Sat IMEI" /></td>
                  <td><select value={draft.interval ?? s.interval} onChange={(e) => setDraft({ ...draft, interval: Number(e.target.value) })} aria-label="Interval">{INTERVALS.map((m) => <option key={m} value={m}>{m / 60} h</option>)}</select></td>
                  <td><label className="duty-check"><input type="checkbox" checked={draft.active ?? s.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />Active</label></td>
                  <td className="nowrap"><button className="duty-btn primary sm" onClick={async () => { await duty(`/ops/staff/${s.id}`, { ...draft, org }, "PATCH"); setEdit(null); setDraft({}); refresh(); }}>Save</button><button className="duty-btn sm" onClick={() => { setEdit(null); setDraft({}); }}>Cancel</button></td>
                </tr>
              ) : (
                <tr key={s.id} className={s.active ? "" : "dim"}>
                  <td><b>{s.name}</b><br /><span className="duty-small">{s.role}</span></td>
                  <td>{s.base}</td>
                  <td><span className="duty-pill" style={{ background: STATUS_COLOR[s.status] }}>{STATUS_LABEL[s.status]}</span></td>
                  <td className="duty-small">{[s.phone, s.satImei && "sat …" + s.satImei.slice(-4), s.kit.includes("mesh") && "mesh"].filter(Boolean).join(" · ") || "app only"}</td>
                  <td className="n">{s.interval / 60} h</td>
                  <td>{s.enrolled ? "Enrolled" : s.enrollCode ? <code>{s.enrollCode}</code> : "—"}</td>
                  {canManage && (
                    <td className="nowrap">
                      <button className="duty-btn sm" onClick={() => { setEdit(s.id); setDraft({}); }}>Edit</button>
                      <button className="duty-btn sm" title="Revokes the current phone and issues a new code" onClick={async () => { const r = await duty<{ enrollCode: string }>(`/ops/staff/${s.id}/reenroll`, { org }); setCode({ name: s.name, code: r.enrollCode }); refresh(); }}>New code</button>
                      {confirmDel === s.id ? (
                        <span className="duty-confirm">
                          Delete {s.name}?
                          <button className="duty-btn danger sm" onClick={async () => {
                            try { await duty(`/ops/staff/${s.id}?org=${org}`, undefined, "DELETE"); setMsg(`${s.name} was deleted. Their phone no longer works.`); }
                            catch (e) { setMsg((e as Error).message); }
                            setConfirmDel(null); refresh();
                          }}>Yes, delete</button>
                          <button className="duty-btn sm" onClick={() => setConfirmDel(null)}>Keep</button>
                        </span>
                      ) : (
                        <button className="duty-btn sm duty-del" onClick={() => setConfirmDel(s.id)}>Delete</button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {msg && <p className="duty-ok" role="status">{msg}</p>}
        {canManage && <p className="duty-small">“New code” revokes the person’s current phone at once — use it when a phone is lost or seized. “Delete” removes the person, their phone’s access, their positions and messages; field incident reports they sent stay, marked as from a removed staff member.</p>}
      </section>
    </div>
  );
}

function AlertsTab({ orgId }: { orgId: number }) {
  const [list, setList] = useState<{ id: number; kind: string; body: string; created_at: number; to_name: string | null; place: string | null; seen: number; sms: number; sat: number }[]>([]);
  useEffect(() => { duty<{ alerts: typeof list }>(`/ops/alerts?org=${orgId}`).then((r) => setList(r.alerts)).catch(() => undefined); }, [orgId]);
  return (
    <div className="duty-pad">
      <section className="duty-card">
        <h3>Alerts and roll calls sent</h3>
        <div className="duty-scroll">
          <table className="duty-table">
            <thead><tr><th>Sent</th><th>Type</th><th>To</th><th>Message</th><th>Seen in app</th><th>SMS</th><th>Satellite</th></tr></thead>
            <tbody>
              {list.map((a) => <tr key={a.id}><td className="n">{dayTime(a.created_at)}</td><td>{a.kind === "rollcall" ? "Roll call" : "Alert"}</td><td>{a.to_name || "Everyone"}</td><td>{a.body}{a.place != null && <span className="duty-small"> · 📍 {a.place || "area marked"}</span>}</td><td className="n">{a.seen}</td><td className="n">{a.sms}</td><td className="n">{a.sat}</td></tr>)}
              {!list.length && <tr><td colSpan={7}>Nothing sent yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function SettingsTab({ ov, isAdmin, onChange }: { ov: DutyOverview; isAdmin: boolean; onChange: () => void }) {
  const [name, setName] = useState(ov.org.name);
  const [phones, setPhones] = useState(ov.org.duty_phones);
  const [code, setCode] = useState("");
  const [codeRes, setCodeRes] = useState("");
  const [msg, setMsg] = useState("");
  const [newOrg, setNewOrg] = useState("");
  const org = ov.org.id;
  return (
    <div className="duty-pad duty-settings">
      <section className="duty-card">
        <h3>Code relayed by voice or radio</h3>
        <p className="duty-small">When someone reads their code out over HF/VHF radio or a phone call, type it here exactly; upper and lower case matter. Works for status codes (VG1.) and incident reports (VGI.).</p>
        <form className="duty-row" onSubmit={async (e) => {
          e.preventDefault(); setCodeRes("");
          try {
            const r = await duty<{ ok: boolean; type?: string; incident?: boolean; duplicate?: boolean; error?: string }>("/ops/manual", { org, text: code });
            setCodeRes(r.ok ? (r.duplicate ? "Already received by another route." : r.incident ? "Incident report accepted." : `Accepted: ${r.type?.toUpperCase()}.`) : `Rejected: ${r.error}`);
            if (r.ok) { setCode(""); onChange(); }
          } catch (e2) { setCodeRes((e2 as Error).message); }
        }}>
          <input className="mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="VG1.xxxxxxxxxxxxxxxxxxxxxxxxxxxx" aria-label="Relayed code" spellCheck={false} autoCapitalize="off" style={{ flex: "1 1 320px" }} />
          <button className="duty-btn primary">Submit code</button>
        </form>
        {codeRes && <p className="duty-small" role="status">{codeRes}</p>}
      </section>
      <section className="duty-card">
        <h3>Organisation</h3>
        <form className="duty-form" onSubmit={async (e) => { e.preventDefault(); await duty(`/ops/orgs/${org}`, { name, dutyPhones: phones }, "PATCH"); setMsg("Saved."); onChange(); }}>
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Duty officer phones<input value={phones} onChange={(e) => setPhones(e.target.value)} placeholder="+254712345678, +254733000000" /></label>
          <button className="duty-btn primary">Save</button>
        </form>
        <p className="duty-small">These numbers get an SMS for every SOS and help request (level 1 of the escalation matrix), every missed check-in and serious field reports. Unacknowledged alarms then climb the escalation matrix. The same events also appear in the Lens notification bell.</p>
        {msg && <p className="duty-small">{msg}</p>}
      </section>
      <section className="duty-card">
        <h3>Channels</h3>
        <dl className="duty-dl">
          <dt>SMS</dt><dd>{ov.config.smsLive ? `Live${ov.config.smsNumber ? " · staff text " + ov.config.smsNumber : ""}` : "Not configured — messages are logged, not sent"}</dd>
          <dt>Satellite (Iridium)</dt><dd>{ov.config.satLive ? "Live via RockBLOCK" : "Not configured — messages are logged, not sent"}</dd>
          <dt>Satellite messenger email</dt><dd>{ov.config.ingestEmail || "Not configured"}</dd>
          <dt>Mesh gateways</dt><dd>Base gateways relay mesh traffic to Vigilens and rebroadcast alerts and board notes.</dd>
        </dl>
      </section>
      {isAdmin && (
        <section className="duty-card">
          <h3>Add an organisation</h3>
          <p className="duty-small">A client’s organisation is created automatically the first time one of its logins opens Duty of Care. Add one here only for an organisation without Lens logins; its data is kept apart from every other organisation’s.</p>
          <form className="duty-row" onSubmit={async (e) => { e.preventDefault(); await duty("/ops/orgs", { name: newOrg }); setNewOrg(""); onChange(); }}>
            <input value={newOrg} onChange={(e) => setNewOrg(e.target.value)} placeholder="Organisation name" aria-label="Organisation name" required style={{ flex: "1 1 260px" }} />
            <button className="duty-btn primary">Add</button>
          </form>
        </section>
      )}
    </div>
  );
}

let audioCtx: AudioContext | null = null;
function beep() {
  try {
    audioCtx = audioCtx || new AudioContext();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0.2, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.8);
    o.start(); o.stop(audioCtx.currentTime + 0.8);
  } catch { /* audio is blocked until the officer has used the page */ }
}
