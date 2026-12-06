import { decodeNote, encodeNote, peekNote, randomSecret, NOTE_RE, NOTE_MAX_BYTES, noteBytes } from '../../shared/codec';
import { Env, now, logEvent, hhmm } from './lib';
import { sendSms, sendSat } from './notify';
import type { Channel } from './ingest';

export interface NoteResult { ok: boolean; board: true; duplicate?: boolean; id?: number; error?: string }

/** The organisation's board key, created on first use. Devices get it at enrollment and on every sync. */
export async function orgBoardKey(env: Env, orgId: number): Promise<string> {
  const o = await env.DB.prepare('SELECT board_key FROM orgs WHERE id=?').bind(orgId).first<{ board_key: string | null }>();
  if (!o) throw new Error('unknown organisation');
  if (o.board_key) return o.board_key;
  const k = randomSecret();
  await env.DB.prepare('UPDATE orgs SET board_key=? WHERE id=? AND board_key IS NULL').bind(k, orgId).run();
  return (await env.DB.prepare('SELECT board_key FROM orgs WHERE id=?').bind(orgId).first<{ board_key: string }>())!.board_key;
}

function gatewayImeis(env: Env): string[] {
  return (env.GATEWAY_IMEIS || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * Store a board note that arrived by any channel, then pass it on to everyone who can't fetch it themselves:
 * satellite-only gateways (to rebroadcast on their mesh), staff with personal satellite devices,
 * and, as plain text, staff on basic phones who have no app.
 */
export async function ingestNote(env: Env, packet: string, channel: Channel, opts: { authDeviceId?: number; sourceImei?: string } = {}): Promise<NoteResult> {
  const h = peekNote(packet);
  if (!h) return { ok: false, board: true, error: 'not a board note' };
  if (opts.authDeviceId !== undefined && opts.authDeviceId !== h.deviceId) return { ok: false, board: true, error: 'author does not match this device' };
  let key: string;
  try { key = await orgBoardKey(env, h.orgId); } catch { return { ok: false, board: true, error: 'unknown organisation' }; }
  let note;
  try { note = await decodeNote(packet, key); } catch (e) {
    await logEvent(env, h.orgId, null, 'reject', `Rejected board note via ${channel}: ${(e as Error).message}`);
    return { ok: false, board: true, error: (e as Error).message };
  }
  // HQ alerts travel between phones as board-key notes from device 0 ("HQ ALERT …"); they already exist here as alerts.
  if (h.deviceId === 0 && /^HQ (ALERT|ROLL CALL)/.test(note.author)) return { ok: true, board: true, duplicate: true };
  const staff = h.deviceId ? await env.DB.prepare('SELECT id, name, org_id FROM staff WHERE device_id=?').bind(h.deviceId).first<{ id: number; name: string; org_id: number }>() : null;
  if (h.deviceId && (!staff || staff.org_id !== h.orgId)) return { ok: false, board: true, error: 'unknown author device' };

  const existing = await env.DB.prepare('SELECT id, channels FROM board_notes WHERE org_id=? AND device_id=? AND seq=? AND sent_at=?')
    .bind(h.orgId, h.deviceId, h.seq, note.sentAt).first<{ id: number; channels: string }>();
  if (existing) {
    if (!existing.channels.split(',').includes(channel)) await env.DB.prepare('UPDATE board_notes SET channels = channels || ? WHERE id=?').bind(',' + channel, existing.id).run();
    return { ok: true, board: true, duplicate: true, id: existing.id };
  }
  const t = now();
  const author = staff?.name || note.author || 'HQ';
  const row = await env.DB.prepare(
    `INSERT INTO board_notes (org_id, device_id, staff_id, author, body, seq, sent_at, received_at, packet, channels, source_imei)
     VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
  ).bind(h.orgId, h.deviceId, staff?.id ?? null, author, note.text, h.seq, note.sentAt, t, packet, channel, opts.sourceImei || '').first<{ id: number }>();
  await logEvent(env, h.orgId, staff?.id ?? null, 'board', `Board — ${author}: ${note.text}`);

  // Relay outward. Gateways and apps that fetch over the internet pick it up from /sync and /gateway/outbox.
  for (const imei of gatewayImeis(env)) if (imei !== opts.sourceImei) await sendSat(env, imei, packet);
  const people = (await env.DB.prepare('SELECT phone, sat_imei, device_id FROM staff WHERE org_id=? AND active=1').bind(h.orgId).all<{ phone: string; sat_imei: string; device_id: number | null }>()).results;
  for (const p of people) if (p.sat_imei && p.sat_imei !== opts.sourceImei && p.device_id !== h.deviceId) await sendSat(env, p.sat_imei, packet);
  const org = await env.DB.prepare('SELECT board_sms FROM orgs WHERE id=?').bind(h.orgId).first<{ board_sms: number }>();
  // board_sms: 0 = off, 1 = staff without the app, 2 = everyone (for data-only shutdowns, when app users can't sync)
  const basic = people.filter((p) => p.phone && p.device_id !== h.deviceId && (org?.board_sms === 2 || !p.device_id)).map((p) => p.phone);
  if (org?.board_sms && basic.length) await sendSms(env, basic, `Vigilens board ${hhmm(note.sentAt)} — ${author}: ${note.text}`);
  return { ok: true, board: true, id: row!.id };
}

export async function ingestNotes(env: Env, text: string, channel: Channel, opts: { authDeviceId?: number; sourceImei?: string } = {}): Promise<NoteResult[]> {
  const found = [...new Set(text.match(NOTE_RE) || [])];
  const out: NoteResult[] = [];
  for (const p of found) out.push(await ingestNote(env, p, channel, opts));
  return out;
}

/** A note written in the ops console: encrypted with the board key exactly like a phone's. */
export async function postFromHq(env: Env, orgId: number, author: string, text: string): Promise<NoteResult> {
  const key = await orgBoardKey(env, orgId);
  const seq = crypto.getRandomValues(new Uint16Array(1))[0];
  const packet = await encodeNote({ orgId, deviceId: 0, seq, sentAt: now(), author: author.slice(0, 24), text }, key);
  return ingestNote(env, packet, 'internet');
}

/**
 * An HQ alert or roll call as a board-key note, so phones can carry it to each other over the phone mesh and LoRa.
 * The same alert always gives the same code (same number, time and key), so phones recognise it however it arrives.
 */
export async function alertAsNote(env: Env, a: { id: number; org_id: number; kind: string; body: string; created_at: number }): Promise<string> {
  const key = await orgBoardKey(env, a.org_id);
  const author = a.kind === 'rollcall' ? 'HQ ROLL CALL' : 'HQ ALERT';
  // The alert's area rides at the end of the text ("\n@lat,lon,km,label"), so phones on the mesh can draw it too.
  const pl = await env.DB.prepare('SELECT lat, lon, radius_km, label FROM alert_places WHERE alert_id=?').bind(a.id).first<{ lat: number; lon: number; radius_km: number; label: string }>();
  const tag = pl ? `\n@${pl.lat.toFixed(4)},${pl.lon.toFixed(4)},${+pl.radius_km.toFixed(1)}${pl.label ? ',' + pl.label.slice(0, 24) : ''}` : '';
  let text = a.body;
  while (noteBytes(author, text + tag) > NOTE_MAX_BYTES) text = text.slice(0, -2) + '…';
  text += tag;
  return encodeNote({ orgId: a.org_id, deviceId: 0, seq: a.id & 0xffff, sentAt: a.created_at, author, text }, key);
}
