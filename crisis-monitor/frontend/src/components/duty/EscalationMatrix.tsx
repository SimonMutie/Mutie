import { useEffect, useState } from "react";
import { duty, hhmm, type DutyOverview, type EscLevel, type AlarmView } from "./dutyApi";

/**
 * The SOS escalation matrix: who is told, after how long without an acknowledgement, and what they must do.
 * Level 1 is told the moment an SOS lands; Vigilens climbs the ladder every five minutes until a duty officer
 * acknowledges. Organisation admins edit it; everyone else sees it.
 */
const TONES = ["#b3690b", "#c2410c", "#d1352b", "#8a1c1c", "#5b1010", "#3d0a0a", "#2a0707", "#1a0404"];

export function EscalationTab({ orgId, canManage }: { orgId: number; canManage: boolean }) {
  const [levels, setLevels] = useState<EscLevel[] | null>(null);
  const [custom, setCustom] = useState(false);
  const [defaults, setDefaults] = useState<EscLevel[]>([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EscLevel[]>([]);
  const [msg, setMsg] = useState("");
  const load = () => duty<{ levels: EscLevel[]; custom: boolean; defaults: EscLevel[] }>(`/ops/escalation?org=${orgId}`)
    .then((r) => { setLevels(r.levels); setCustom(r.custom); setDefaults(r.defaults); }).catch((e) => setMsg((e as Error).message));
  useEffect(() => { void load(); }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (i: number, patch: Partial<EscLevel>) => setDraft((d) => d.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  async function save() {
    try {
      const r = await duty<{ levels: EscLevel[] }>("/ops/escalation", { org: orgId, levels: draft }, "PUT");
      setLevels(r.levels); setCustom(true); setEditing(false); setMsg("Saved. New SOS alarms follow this matrix.");
    } catch (e) { setMsg((e as Error).message); }
  }
  if (!levels) return <div className="duty-pad duty-muted">{msg || "Loading the escalation matrix…"}</div>;
  const rows = editing ? draft : levels;

  return (
    <div className="duty-pad">
      <section className="duty-card">
        <div className="esc-head">
          <div>
            <h3>SOS escalation matrix</h3>
            <p className="duty-small">Level 1 is told the moment an SOS arrives. If no one acknowledges it in this console, Vigilens moves up the ladder at the times set here (checked every five minutes), by SMS to each level and in the Lens notification bell. Acknowledging stops the climb; resolving or the person cancelling closes the alarm.{custom ? "" : " This is the standard matrix; edit it to fit your organisation."}</p>
          </div>
          {canManage && !editing && <button className="duty-btn primary" onClick={() => { setDraft(levels.map((l) => ({ ...l }))); setEditing(true); setMsg(""); }}>Edit matrix</button>}
        </div>
        <div className="esc-ladder">
          {rows.map((l, i) => (
            <div key={i} className="esc-level" style={{ ["--t" as string]: TONES[i] || TONES[TONES.length - 1] }}>
              <div className="esc-badge">
                <b>L{i + 1}</b>
                {editing && i > 0
                  ? <label className="esc-min"><input type="number" min={1} max={1440} value={l.afterMin} onChange={(e) => set(i, { afterMin: Number(e.target.value) })} aria-label={`Level ${i + 1} minutes`} /> min</label>
                  : <span>{i === 0 ? "At once" : `+${fmtMin(l.afterMin)}`}</span>}
              </div>
              <div className="esc-body">
                {editing ? (
                  <>
                    <div className="esc-grid">
                      <label>Level<input value={l.title} onChange={(e) => set(i, { title: e.target.value })} /></label>
                      <label>Who<input value={l.who} onChange={(e) => set(i, { who: e.target.value })} placeholder="e.g. Country security manager" /></label>
                      <label>Phones (SMS)<input value={l.phones} onChange={(e) => set(i, { phones: e.target.value })} placeholder={i === 0 ? "Duty phones are always included" : "Empty = duty phones"} /></label>
                    </div>
                    <label>Actions, one per line<textarea rows={4} value={l.actions} onChange={(e) => set(i, { actions: e.target.value })} /></label>
                    <div className="esc-row">
                      <label className="esc-check"><input type="checkbox" checked={l.forHelp} onChange={(e) => set(i, { forHelp: e.target.checked })} /> Help requests also reach this level</label>
                      {rows.length > 1 && <button className="duty-link" onClick={() => setDraft((d) => d.filter((_, k) => k !== i))}>Remove level</button>}
                    </div>
                  </>
                ) : (
                  <>
                    <h4 className="esc-title">{l.title}{l.who && <span> · {l.who}</span>}</h4>
                    <ul className="esc-actions">{l.actions.split("\n").filter(Boolean).map((a, k) => <li key={k}>{a}</li>)}</ul>
                    <p className="duty-small">{l.phones ? `SMS ${l.phones.split(",").join(", ")}` : i === 0 ? "SMS to the duty phones" : "SMS to the duty phones (no numbers set for this level)"}{i === 0 && l.phones ? " and the duty phones" : ""} · {l.forHelp ? "SOS and help requests" : "SOS only"}</p>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        {editing && (
          <div className="esc-row">
            {draft.length < 8 && <button className="duty-btn" onClick={() => setDraft((d) => [...d, { level: d.length + 1, afterMin: (d[d.length - 1]?.afterMin || 0) + 30, title: "New level", who: "", phones: "", actions: "", forHelp: false }])}>＋ Add level</button>}
            <button className="duty-btn" onClick={() => setDraft(defaults.map((l) => ({ ...l })))}>Reset to standard</button>
            <span style={{ flex: 1 }} />
            <button className="duty-btn" onClick={() => setEditing(false)}>Cancel</button>
            <button className="duty-btn primary" onClick={save}>Save matrix</button>
          </div>
        )}
        {msg && <p className="duty-small" role="status">{msg}</p>}
      </section>
    </div>
  );
}

function fmtMin(m: number) {
  return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

/** One line for the people list: the level reached and when the next is due. */
export function alarmLine(a: AlarmView | undefined, nowMs: number): string {
  if (!a) return "";
  if (a.ackedAt) return `Acknowledged at L${a.level}`;
  if (!a.next) return `L${a.level} ${a.title} · top of the ladder`;
  const m = Math.max(0, Math.round((a.next.at - nowMs) / 60000));
  return `L${a.level} ${a.title} · L${a.next.level} in ${m} min`;
}

/** The ladder for one alarm, current level marked, shown in the person's detail card. */
export function AlarmLadder({ a, ov }: { a: AlarmView | undefined; ov: DutyOverview }) {
  const matrix = ov.escalation?.matrix || [];
  if (!a || !matrix.length) return null;
  const ladder = a.kind === "sos" ? matrix : matrix.filter((l) => l.forHelp);
  return (
    <div className="esc-mini">
      <h4>Escalation · {a.kind === "sos" ? "SOS" : "Help"} since {hhmm(a.startedAt)}</h4>
      <ol>
        {ladder.map((l) => {
          const state = l.level < a.level ? "done" : l.level === a.level ? (a.ackedAt ? "ack" : "now") : "wait";
          return (
            <li key={l.level} className={state}>
              <b>L{l.level}</b> {l.title}
              <small>{state === "wait" ? `at ${hhmm(a.startedAt + l.afterMin * 60000)}` : state === "now" ? "notified · awaiting acknowledgement" : state === "ack" ? `acknowledged ${hhmm(a.ackedAt)}` : "notified"}</small>
            </li>
          );
        })}
      </ol>
      {!a.ackedAt && ladder.find((l) => l.level === a.level)?.actions && (
        <ul className="esc-actions">{ladder.find((l) => l.level === a.level)!.actions.split("\n").filter(Boolean).map((x, k) => <li key={k}>{x}</li>)}</ul>
      )}
    </div>
  );
}
