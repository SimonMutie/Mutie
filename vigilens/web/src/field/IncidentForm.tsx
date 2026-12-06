import { useMemo, useState } from 'react';
import codebook from '../../../shared/codebook.json';
import { incidentBytes, INCIDENT_MAX_BYTES } from '../../../shared/codec';
import { hhmm } from '../api';

export interface Report {
  seq: number; occurredAt: number; packet: string; summary: string; state: 'phone' | 'mesh' | 'hq'; via: string; attempts: string[];
}
export interface IncidentDraft {
  tactic: string; actor: string; killed: number | null; injured: number | null; kidnapped: number | null; details: string; minutesAgo: number; useLocation: boolean;
}

const ACTORS = ['Unknown armed men', 'al-Shabaab', 'Bandits', 'Police', 'Military', 'Militia', 'Mob', 'Cattle raiders', 'Protesters', 'Criminal gang'];
const WHEN: [number, string][] = [[0, 'Just now'], [15, '15 min ago'], [30, '30 min ago'], [60, '1 hour ago'], [120, '2 hours ago'], [360, '6 hours ago'], [720, '12 hours ago'], [1440, 'Yesterday']];

export function tacticLabel(code: string): string {
  for (const o of codebook.operations) {
    const t = o.tactics.find((x) => x.code === code);
    if (t) return `${o.name} — ${t.name}`;
  }
  return code;
}

/**
 * Report an incident in the field, coded in The Lens's own codebook (Sector → Operation → Tactic), with the toll and
 * a short note. Works offline: the report is encrypted on the phone and goes out by whatever route is open.
 */
export function IncidentForm({ onSend, busy, reports, onSendAnother }: {
  onSend: (d: IncidentDraft) => void; busy: boolean; reports: Report[]; onSendAnother: (r: Report) => void;
}) {
  const [sector, setSector] = useState('');
  const [op, setOp] = useState('');
  const [tactic, setTactic] = useState('');
  const [actor, setActor] = useState('');
  const [killed, setKilled] = useState('');
  const [injured, setInjured] = useState('');
  const [kidnapped, setKidnapped] = useState('');
  const [details, setDetails] = useState('');
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [useLocation, setUseLocation] = useState(true);
  const ops = useMemo(() => codebook.operations.filter((o) => o.sector === sector), [sector]);
  const tactics = useMemo(() => codebook.operations.find((o) => o.code === op)?.tactics || [], [op]);
  const n = (s: string) => (s.trim() === '' ? null : Math.max(0, Math.round(Number(s)) || 0));
  const draft: IncidentDraft = { tactic: tactic || op, actor, killed: n(killed), injured: n(injured), kidnapped: n(kidnapped), details: details.trim(), minutesAgo, useLocation };
  const left = INCIDENT_MAX_BYTES - incidentBytes(draft);
  const ready = !!(tactic || op) && left >= 0 && !busy;
  const STATE: Record<Report['state'], string> = { phone: 'On this phone — will send when a route opens', mesh: 'Sent over the mesh — waiting for HQ', hq: 'Received by HQ' };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    onSend(draft);
    setActor(''); setKilled(''); setInjured(''); setKidnapped(''); setDetails(''); setMinutesAgo(0); setTactic(''); setOp(''); setSector('');
  }

  return (
    <>
      <form className="f-card f-form" onSubmit={submit}>
        <p className="f-small f-mute">Report what you saw. It goes to HQ and into The Lens’s incident review, even with no internet.</p>
        <label>What kind of incident
          <select value={sector} onChange={(e) => { setSector(e.target.value); setOp(''); setTactic(''); }} required>
            <option value="">Choose…</option>
            {codebook.sectors.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </label>
        {sector && (
          <label>What happened
            <select value={op} onChange={(e) => { setOp(e.target.value); setTactic(''); }} required>
              <option value="">Choose…</option>
              {ops.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
            </select>
          </label>
        )}
        {op && tactics.length > 0 && (
          <label>How
            <select value={tactic} onChange={(e) => setTactic(e.target.value)}>
              <option value="">Not sure</option>
              {tactics.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
            </select>
          </label>
        )}
        <label>Who did it (if known)
          <input list="vg-actors" value={actor} maxLength={30} onChange={(e) => setActor(e.target.value)} placeholder="e.g. Unknown armed men" />
          <datalist id="vg-actors">{ACTORS.map((a) => <option key={a} value={a} />)}</datalist>
        </label>
        <div className="f-grid3">
          <label>Killed<input inputMode="numeric" pattern="[0-9]*" value={killed} onChange={(e) => setKilled(e.target.value.replace(/\D/g, ''))} placeholder="0" /></label>
          <label>Injured<input inputMode="numeric" pattern="[0-9]*" value={injured} onChange={(e) => setInjured(e.target.value.replace(/\D/g, ''))} placeholder="0" /></label>
          <label>Kidnapped<input inputMode="numeric" pattern="[0-9]*" value={kidnapped} onChange={(e) => setKidnapped(e.target.value.replace(/\D/g, ''))} placeholder="0" /></label>
        </div>
        <label>When
          <select value={minutesAgo} onChange={(e) => setMinutesAgo(Number(e.target.value))}>
            {WHEN.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
          </select>
        </label>
        <label>What you saw, and exactly where
          <textarea rows={3} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. Shots fired at the Modika junction checkpoint, two vehicles burnt." />
        </label>
        <label className="f-check"><input type="checkbox" checked={useLocation} onChange={(e) => setUseLocation(e.target.checked)} />Attach my current GPS position (untick if you are reporting from somewhere else; then name the place above)</label>
        <div className="f-row">
          <span className={'f-small ' + (left < 0 ? 'f-err' : 'f-mute')}>{left < 0 ? `${-left} too long` : `${left} left`}</span>
          <button className="f-btn f-primary" disabled={!ready}>{busy ? 'Sending…' : 'Send report'}</button>
        </div>
      </form>
      {reports.length > 0 && (
        <section className="f-card">
          <h3>Your reports</h3>
          <ul className="f-list">
            {reports.slice(0, 15).map((r) => (
              <li key={r.seq + '-' + r.occurredAt}>
                <div><b>{r.summary}</b><br /><span className="f-small f-mute">{hhmm(r.occurredAt)} · <span className={r.state === 'hq' ? 'f-on' : ''}>{STATE[r.state]}{r.via ? ` (${r.via})` : ''}</span></span></div>
                {r.state !== 'hq' && <button type="button" className="f-btn f-small-btn" onClick={() => onSendAnother(r)}>Send another way</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
