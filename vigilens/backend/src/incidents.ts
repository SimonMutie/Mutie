import { decodeIncident, peekIncident, INCIDENT_RE } from '../../shared/codec';
import codebook from '../../shared/codebook.json';
import { Env, StaffRow, now, logEvent, hhmm, normPhone } from './lib';
import { sendSms } from './notify';
import type { Channel } from './ingest';
import { linkMedia } from './media';

/**
 * Field incident reports: something a staff member saw, coded in The Lens's codebook on the phone and sent by any
 * route. Stored here, then collected by The Lens every few minutes into its incident review queue, where an analyst
 * checks it before it reaches the incident database — the same path machine-collected incidents take.
 */

export interface IncidentResult { ok: boolean; incident: true; duplicate?: boolean; id?: number; error?: string }

const TACTICS = new Map<string, { tactic: string; operation: string; sector: string; sectorCode: string; opCode: string }>();
for (const o of codebook.operations) {
  const sector = codebook.sectors.find((s) => s.code === o.sector);
  for (const t of o.tactics) TACTICS.set(t.code, { tactic: t.name, operation: o.name, sector: sector?.name || o.sector, sectorCode: o.sector, opCode: o.code });
}
export function describeTactic(code: string) {
  return TACTICS.get(code) || null;
}

export async function ingestIncident(env: Env, packet: string, channel: Channel, opts: { authDeviceId?: number } = {}): Promise<IncidentResult> {
  const h = peekIncident(packet);
  if (!h) return { ok: false, incident: true, error: 'not an incident report' };
  if (opts.authDeviceId !== undefined && opts.authDeviceId !== h.deviceId) return { ok: false, incident: true, error: 'report is from another device' };
  const staff = await env.DB.prepare('SELECT * FROM staff WHERE device_id=?').bind(h.deviceId).first<StaffRow>();
  if (!staff?.device_secret) return { ok: false, incident: true, error: 'unknown device' };
  let inc;
  try { inc = await decodeIncident(packet, staff.device_secret); } catch (e) {
    await logEvent(env, staff.org_id, staff.id, 'reject', `Rejected incident report via ${channel}: ${(e as Error).message}`);
    return { ok: false, incident: true, error: (e as Error).message };
  }
  const ex = await env.DB.prepare('SELECT id, channels FROM field_incidents WHERE staff_id=? AND seq=? AND occurred_at=?')
    .bind(staff.id, inc.seq, inc.occurredAt).first<{ id: number; channels: string }>();
  if (ex) {
    if (!ex.channels.split(',').includes(channel)) await env.DB.prepare('UPDATE field_incidents SET channels = channels || ? WHERE id=?').bind(',' + channel, ex.id).run();
    return { ok: true, incident: true, duplicate: true, id: ex.id };
  }
  const t = now();
  const row = await env.DB.prepare(
    `INSERT INTO field_incidents (org_id, staff_id, seq, occurred_at, received_at, lat, lon, tactic_code, actor, killed, injured, kidnapped, details, channels, packet)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
  ).bind(staff.org_id, staff.id, inc.seq, inc.occurredAt, t, inc.lat, inc.lon, inc.tactic, inc.actor, inc.killed, inc.injured, inc.kidnapped, inc.details, channel, packet)
    .first<{ id: number }>();
  // Photos, videos or voice notes the phone uploaded before the report itself got through.
  await linkMedia(env, staff.id, inc.seq, inc.occurredAt, row!.id);
  // A report is also a sign of life, and its GPS fix is the reporter's latest known position.
  await env.DB.prepare('UPDATE staff SET last_contact_at=?, last_lat=COALESCE(?, last_lat), last_lon=COALESCE(?, last_lon) WHERE id=?')
    .bind(t, inc.lat, inc.lon, staff.id).run();
  const d = describeTactic(inc.tactic);
  const what = d ? `${d.sector} — ${d.operation} — ${d.tactic}` : inc.tactic || 'Uncoded incident';
  const toll = [inc.killed ? `${inc.killed} killed` : '', inc.injured ? `${inc.injured} injured` : '', inc.kidnapped ? `${inc.kidnapped} kidnapped` : ''].filter(Boolean).join(', ');
  await logEvent(env, staff.org_id, staff.id, 'incident',
    `Field report from ${staff.name}: ${what}${toll ? ` (${toll})` : ''} at ${hhmm(inc.occurredAt)}. ${inc.details}`.trim());
  // Serious incidents reach the duty officers by SMS at once.
  if (inc.killed || inc.injured || inc.kidnapped || d?.sectorCode === 'AOG') {
    const o = await env.DB.prepare('SELECT duty_phones FROM orgs WHERE id=?').bind(staff.org_id).first<{ duty_phones: string }>();
    const phones = (o?.duty_phones || '').split(',').map((x) => normPhone(x.trim())).filter(Boolean);
    const loc = inc.lat != null ? ` ${inc.lat.toFixed(4)},${inc.lon!.toFixed(4)}` : '';
    if (phones.length) await sendSms(env, phones, `VIGILENS FIELD REPORT ${hhmm(inc.occurredAt)} ${staff.name}: ${d?.tactic || inc.tactic}${toll ? ', ' + toll : ''}.${loc} ${inc.details}`.slice(0, 459));
  }
  return { ok: true, incident: true, id: row!.id };
}

export async function ingestIncidents(env: Env, text: string, channel: Channel, opts: { authDeviceId?: number } = {}): Promise<IncidentResult[]> {
  const found = [...new Set(text.match(INCIDENT_RE) || [])];
  const out: IncidentResult[] = [];
  for (const p of found) out.push(await ingestIncident(env, p, channel, opts));
  return out;
}
