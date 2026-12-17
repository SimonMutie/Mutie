import { Env, StaffRow, now, logEvent, hhmm, normPhone } from './lib';
import { sendSms } from './notify';

/**
 * SOS escalation matrix. Each organisation has a ladder of levels: who is told, after how many minutes without an
 * acknowledgement, and what they are expected to do. Level 1 goes out the moment an SOS lands; the sweep (every
 * five minutes) climbs the ladder until a duty officer acknowledges in the console. Help requests climb only the
 * levels marked for them. Acknowledging stops the climb; resolving, or the person cancelling, closes the alarm.
 */

export interface EscLevel {
  level: number;
  afterMin: number;
  title: string;
  /** Who holds this level, in words (e.g. "Country security manager"). */
  who: string;
  /** Comma-separated E.164 numbers; empty on level 1 means the organisation's duty phones. */
  phones: string;
  /** What this level must do, one action per line. */
  actions: string;
  /** Whether help requests (not only SOS) climb to this level. */
  forHelp: boolean;
}

export const DEFAULT_MATRIX: EscLevel[] = [
  {
    level: 1, afterMin: 0, title: 'Duty officer', who: 'On-call duty officers', phones: '', forHelp: true,
    actions: 'Acknowledge in the console within 10 minutes\nCall the person, then their emergency contact\nConfirm location, injuries and what is happening\nOpen the incident log',
  },
  {
    level: 2, afterMin: 10, title: 'Security focal point', who: 'Country security manager', phones: '', forHelp: true,
    actions: 'Take over coordination from the duty officer\nContact local responders: police, medical, partner organisations\nCheck nearby staff and warn them\nKeep a timed log of every action',
  },
  {
    level: 3, afterMin: 30, title: 'Crisis management team', who: 'Country director and crisis management team', phones: '', forHelp: false,
    actions: 'Convene the crisis management team\nDecide on medical or security extraction\nAlert the insurer and assistance provider\nPrepare the family liaison',
  },
  {
    level: 4, afterMin: 60, title: 'HQ crisis team', who: 'Regional or headquarters crisis team', phones: '', forHelp: false,
    actions: 'Activate the HQ crisis protocol\nNotify the embassy and evacuation provider\nPrepare a media holding line\nReview every hour until resolved',
  },
];

interface MatrixRow { level: number; after_min: number; title: string; who: string; phones: string; actions: string; for_help: number }

export async function getMatrix(env: Env, orgId: number): Promise<EscLevel[]> {
  const rows = (await env.DB.prepare('SELECT * FROM escalation_matrix WHERE org_id=? ORDER BY level').bind(orgId).all<MatrixRow>()).results;
  if (!rows.length) return DEFAULT_MATRIX.map((l) => ({ ...l }));
  return rows.map((r) => ({ level: r.level, afterMin: r.after_min, title: r.title, who: r.who, phones: r.phones, actions: r.actions, forHelp: !!r.for_help }));
}

/** Clean what an officer typed: levels renumbered 1..n, times rising, level 1 immediate. */
export function cleanMatrix(input: unknown): EscLevel[] {
  const arr = Array.isArray(input) ? input : [];
  const out: EscLevel[] = [];
  for (const raw of arr.slice(0, 8)) {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const title = String(r.title ?? '').trim().slice(0, 80);
    if (!title) continue;
    out.push({
      level: out.length + 1,
      afterMin: Math.max(0, Math.min(24 * 60, Math.round(Number(r.afterMin) || 0))),
      title,
      who: String(r.who ?? '').trim().slice(0, 120),
      phones: String(r.phones ?? '').split(/[,;\s]+/).map((x) => normPhone(x.trim())).filter(Boolean).slice(0, 10).join(','),
      actions: String(r.actions ?? '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 10).join('\n').slice(0, 1200),
      forHelp: r.forHelp !== false,
    });
  }
  if (!out.length) throw new Error('The matrix needs at least one level');
  out[0].afterMin = 0;
  for (let i = 1; i < out.length; i++) out[i].afterMin = Math.max(out[i].afterMin, out[i - 1].afterMin + 1);
  return out;
}

export async function saveMatrix(env: Env, orgId: number, levels: EscLevel[]) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM escalation_matrix WHERE org_id=?').bind(orgId),
    ...levels.map((l) => env.DB.prepare('INSERT INTO escalation_matrix (org_id, level, after_min, title, who, phones, actions, for_help) VALUES (?,?,?,?,?,?,?,?)')
      .bind(orgId, l.level, l.afterMin, l.title, l.who, l.phones, l.actions, l.forHelp ? 1 : 0)),
  ]);
}

export interface AlarmRow { staff_id: number; org_id: number; kind: string; started_at: number; level: number; notified_at: number | null; acked_at: number | null }

async function dutyPhones(env: Env, orgId: number): Promise<string[]> {
  const o = await env.DB.prepare('SELECT duty_phones FROM orgs WHERE id=?').bind(orgId).first<{ duty_phones: string }>();
  return (o?.duty_phones || '').split(',').map((s) => normPhone(s.trim())).filter(Boolean);
}

function levelsFor(matrix: EscLevel[], kind: string) {
  return kind === 'sos' ? matrix : matrix.filter((l) => l.forHelp);
}

/** Phones for a level: its own numbers, and for level 1 also the duty phones; a higher level with none falls back to them. */
async function phonesFor(env: Env, orgId: number, l: EscLevel): Promise<string[]> {
  const own = l.phones.split(',').filter(Boolean);
  const duty = await dutyPhones(env, orgId);
  return [...new Set(l.level === 1 ? [...duty, ...own] : own.length ? own : duty)];
}

async function notifyLevel(env: Env, s: StaffRow, alarm: { kind: string; started_at: number }, l: EscLevel, t: number) {
  const phones = await phonesFor(env, s.org_id, l);
  const what = alarm.kind === 'sos' ? 'SOS' : 'HELP';
  const mins = Math.round((t - alarm.started_at) / 60000);
  const loc = s.last_lat != null ? ` Loc ${s.last_lat.toFixed(4)},${s.last_lon!.toFixed(4)}.` : ' No GPS fix.';
  const first = l.actions.split('\n')[0] || '';
  const head = l.level === 1
    ? `VIGILENS ${what}: ${s.name} (${s.base || 'no base'}) at ${hhmm(alarm.started_at)}.${loc}`
    : `VIGILENS ${what} ESCALATION L${l.level} ${l.title}: ${s.name} (${s.base || 'no base'}) ${what} since ${hhmm(alarm.started_at)}, NOT acknowledged after ${mins} min.${loc}`;
  const r = phones.length ? await sendSms(env, phones, `${head} Action: ${first}`.slice(0, 459)) : { ok: false, detail: 'no phone numbers at this level' };
  await logEvent(env, s.org_id, s.id, l.level === 1 ? 'system' : 'sos-reminder',
    `${what} escalation level ${l.level} — ${l.title}${l.who ? ` (${l.who})` : ''}${l.level > 1 ? ` after ${mins} min without acknowledgement` : ''}: ${r.detail}`);
}

/** An SOS or help request has just arrived (newer than anything held). Opens or restarts the alarm and tells level 1. */
export async function startAlarm(env: Env, s: StaffRow, kind: 'sos' | 'help') {
  const t = now();
  const ex = await env.DB.prepare('SELECT * FROM alarm_state WHERE staff_id=?').bind(s.id).first<AlarmRow>();
  // A repeat of the same alarm that is still open and unacknowledged keeps its clock; an upgrade from help to SOS
  // or a fresh alarm after an acknowledgement starts the ladder again.
  if (ex && !ex.acked_at && (ex.kind === kind || ex.kind === 'sos')) return;
  await env.DB.prepare('INSERT OR REPLACE INTO alarm_state (staff_id, org_id, kind, started_at, level, notified_at, acked_at) VALUES (?,?,?,?,1,?,NULL)')
    .bind(s.id, s.org_id, kind, t, t).run();
  const matrix = levelsFor(await getMatrix(env, s.org_id), kind);
  const fresh = { ...s, last_status: kind };
  if (matrix[0]) await notifyLevel(env, fresh, { kind, started_at: t }, matrix[0], t);
}

export async function ackAlarm(env: Env, staffId: number) {
  const t = now();
  const a = await env.DB.prepare('SELECT * FROM alarm_state WHERE staff_id=?').bind(staffId).first<AlarmRow>();
  if (!a || a.acked_at) return null;
  await env.DB.prepare('UPDATE alarm_state SET acked_at=? WHERE staff_id=?').bind(t, staffId).run();
  return { level: a.level, minutes: Math.round((t - a.started_at) / 60000) };
}

export async function closeAlarm(env: Env, staffId: number) {
  await env.DB.prepare('DELETE FROM alarm_state WHERE staff_id=?').bind(staffId).run();
}

/** Climb the ladder for every open, unacknowledged alarm. Called by the five-minute sweep. */
export async function escalate(env: Env) {
  const t = now();
  const rows = (await env.DB.prepare(
    `SELECT a.*, s.last_status AS st, s.sos_acked_at AS acked FROM alarm_state a JOIN staff s ON s.id=a.staff_id`,
  ).all<AlarmRow & { st: string | null; acked: number | null }>()).results;
  const matrices = new Map<number, EscLevel[]>();
  for (const a of rows) {
    // The person cancelled or was resolved: the alarm is over.
    if (a.st !== 'sos' && a.st !== 'help') { await closeAlarm(env, a.staff_id); continue; }
    if (a.acked_at || a.acked) continue;
    if (!matrices.has(a.org_id)) matrices.set(a.org_id, await getMatrix(env, a.org_id));
    const due = levelsFor(matrices.get(a.org_id)!, a.kind).filter((l) => l.level > a.level && t - a.started_at >= l.afterMin * 60000);
    if (!due.length) continue;
    const s = await env.DB.prepare('SELECT * FROM staff WHERE id=?').bind(a.staff_id).first<StaffRow>();
    if (!s) { await closeAlarm(env, a.staff_id); continue; }
    for (const l of due) await notifyLevel(env, s, a, l, t);
    await env.DB.prepare('UPDATE alarm_state SET level=?, notified_at=? WHERE staff_id=?').bind(due[due.length - 1].level, t, a.staff_id).run();
  }
}

/** Where each open alarm stands, for the console: current level, when the next level is due. */
export async function alarmViews(env: Env, orgId: number) {
  const matrix = await getMatrix(env, orgId);
  const rows = (await env.DB.prepare('SELECT * FROM alarm_state WHERE org_id=?').bind(orgId).all<AlarmRow>()).results;
  const out: Record<number, { kind: string; startedAt: number; level: number; title: string; ackedAt: number | null; next: { level: number; title: string; at: number } | null }> = {};
  for (const a of rows) {
    const ladder = levelsFor(matrix, a.kind);
    const cur = ladder.find((l) => l.level === a.level) || ladder[0];
    const nx = a.acked_at ? null : ladder.find((l) => l.level > a.level);
    out[a.staff_id] = {
      kind: a.kind, startedAt: a.started_at, level: a.level, title: cur?.title || '', ackedAt: a.acked_at,
      next: nx ? { level: nx.level, title: nx.title, at: a.started_at + nx.afterMin * 60000 } : null,
    };
  }
  return { matrix, alarms: out };
}
