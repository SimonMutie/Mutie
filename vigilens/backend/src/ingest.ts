import { decodeStatus, peekHeader, PACKET_RE, TYPE_LABEL, type MsgType } from '../../shared/codec';
import { Env, StaffRow, now, logEvent, hhmm, normPhone } from './lib';
import { sendSms, sendSat } from './notify';
import { ingestNotes, type NoteResult } from './board';
import { ingestIncidents, type IncidentResult } from './incidents';

export type Channel = 'internet' | 'sms' | 'sat' | 'mesh' | 'email' | 'sms-plain' | 'voice' | 'p2p';
export const CHANNEL_LABEL: Record<Channel, string> = {
  internet: 'Internet', sms: 'SMS', sat: 'Satellite', mesh: 'Mesh + satellite', email: 'Satellite messenger (email)', 'sms-plain': 'SMS (keyword)', voice: 'Voice / radio relay', p2p: 'Phone mesh',
};

export interface IngestResult {
  ok: boolean;
  duplicate?: boolean;
  seq?: number;
  type?: MsgType;
  staffId?: number;
  error?: string;
}

async function orgDutyPhones(env: Env, orgId: number): Promise<string[]> {
  const o = await env.DB.prepare('SELECT duty_phones FROM orgs WHERE id=?').bind(orgId).first<{ duty_phones: string }>();
  return (o?.duty_phones || '').split(',').map((s) => normPhone(s.trim())).filter(Boolean);
}

/** Apply a decoded status to the database. Shared by packet and plain-keyword paths. */
async function applyStatus(
  env: Env, staff: StaffRow, st: { type: MsgType; seq: number; lat: number | null; lon: number | null; sentAt: number }, channel: Channel,
): Promise<IngestResult> {
  const t = now();
  const existing = await env.DB.prepare('SELECT id, sent_at, channels FROM messages WHERE staff_id=? AND seq=?')
    .bind(staff.id, st.seq).first<{ id: number; sent_at: number; channels: string }>();

  if (existing && existing.sent_at === st.sentAt) {
    // Same packet arriving again over another channel: record the channel, nothing else changes.
    if (!existing.channels.split(',').includes(channel)) {
      await env.DB.prepare('UPDATE messages SET channels = channels || ? WHERE id=?').bind(',' + channel, existing.id).run();
    }
    return { ok: true, duplicate: true, seq: st.seq, type: st.type, staffId: staff.id };
  }
  if (existing) {
    // Sequence counter wrapped around (65,536 messages later): replace the old row.
    await env.DB.prepare('DELETE FROM messages WHERE id=?').bind(existing.id).run();
  }
  if (st.sentAt > t + 10 * 60000) {
    await logEvent(env, staff.org_id, staff.id, 'reject', `Packet timestamp is in the future (${channel}); clock on device may be wrong`);
  }
  await env.DB.prepare(
    'INSERT INTO messages (org_id, staff_id, seq, type, lat, lon, sent_at, received_at, channels) VALUES (?,?,?,?,?,?,?,?,?)',
  ).bind(staff.org_id, staff.id, st.seq, st.type, st.lat, st.lon, st.sentAt, t, channel).run();

  // Only a message newer than the last one we hold may change the person's status (channels deliver out of order).
  const newer = !staff.last_sent_at || st.sentAt >= staff.last_sent_at;
  if (newer) {
    const status = st.type === 'cancel' ? 'ok' : st.type === 'ping' ? (staff.last_status || 'ok') : st.type;
    await env.DB.prepare(
      `UPDATE staff SET last_seq=?, last_status=?, last_sent_at=?, last_contact_at=?, last_channel=?,
         last_lat=COALESCE(?, last_lat), last_lon=COALESCE(?, last_lon),
         sos_acked_at = CASE WHEN ? IN ('sos','help') THEN NULL ELSE sos_acked_at END,
         overdue_flagged_at = NULL
       WHERE id=?`,
    ).bind(st.seq, status, st.sentAt, t, channel, st.lat, st.lon, st.type, staff.id).run();
  } else {
    await env.DB.prepare('UPDATE staff SET last_contact_at=? WHERE id=?').bind(t, staff.id).run();
  }

  const late = t - st.sentAt > 5 * 60000 ? ` (sent ${hhmm(st.sentAt)}, delayed ${Math.round((t - st.sentAt) / 60000)} min)` : '';
  const where = st.lat != null ? ` at ${st.lat.toFixed(4)}, ${st.lon!.toFixed(4)}` : ' (no GPS fix)';
  await logEvent(env, staff.org_id, staff.id, newer && (st.type === 'sos' || st.type === 'help') ? st.type : st.type === 'ping' ? 'ping' : 'status',
    `${staff.name}: ${TYPE_LABEL[st.type]} via ${CHANNEL_LABEL[channel]}${where}${late}${newer ? '' : ' — older than current status, logged only'}`);

  // Alert the duty officers by SMS for anything urgent — they may be on the road or the ops room may be offline.
  if (newer && (st.type === 'sos' || st.type === 'help')) {
    const duty = await orgDutyPhones(env, staff.org_id);
    const loc = st.lat != null ? ` Loc ${st.lat.toFixed(4)},${st.lon!.toFixed(4)}` : ' No GPS fix.';
    const r = await sendSms(env, duty, `VIGILENS ${st.type === 'sos' ? 'SOS' : 'HELP'}: ${staff.name} (${staff.base || 'no base'}) at ${hhmm(st.sentAt)} via ${CHANNEL_LABEL[channel]}.${loc}`);
    await logEvent(env, staff.org_id, staff.id, 'system', `Duty officers notified by SMS: ${r.detail}`);
  }
  return { ok: true, seq: st.seq, type: st.type, staffId: staff.id };
}

/** Decode and apply one "VG1." packet that arrived by any channel. */
export async function ingestPacket(env: Env, text: string, channel: Channel): Promise<IngestResult> {
  const h = peekHeader(text);
  if (!h) return { ok: false, error: 'not a Vigilens packet' };
  const staff = await env.DB.prepare('SELECT * FROM staff WHERE device_id=?').bind(h.deviceId).first<StaffRow>();
  if (!staff || !staff.device_secret) return { ok: false, error: 'unknown device' };
  try {
    const st = await decodeStatus(text, staff.device_secret);
    return await applyStatus(env, staff, st, channel);
  } catch (e) {
    await logEvent(env, staff.org_id, staff.id, 'reject', `Rejected packet via ${CHANNEL_LABEL[channel]}: ${(e as Error).message}`);
    return { ok: false, error: (e as Error).message };
  }
}

/** Extract and ingest every packet in a block of text (an SMS, an email body, a mesh relay). */
export async function ingestText(env: Env, text: string, channel: Channel, opts: { authDeviceId?: number; sourceImei?: string } = {}): Promise<(IngestResult | NoteResult | IncidentResult)[]> {
  const found = [...new Set(text.match(PACKET_RE) || [])];
  const out: (IngestResult | NoteResult | IncidentResult)[] = [];
  for (const p of found) {
    if (opts.authDeviceId !== undefined && peekHeader(p)?.deviceId !== opts.authDeviceId) { out.push({ ok: false, error: 'packet is from another device' }); continue; }
    out.push(await ingestPacket(env, p, channel));
  }
  out.push(...(await ingestNotes(env, text, channel, opts)));
  out.push(...(await ingestIncidents(env, text, channel, opts)));
  return out;
}

const KEYWORDS: Record<string, MsgType> = {
  SAFE: 'ok', OK: 'ok', SALAMA: 'ok', HELP: 'help', MSAADA: 'help', SOS: 'sos', CANCEL: 'cancel',
};

/**
 * Inbound SMS. Smartphones send a coded packet; staff on basic phones can text a keyword
 * (SAFE / HELP / SOS / CANCEL, or Swahili SALAMA / MSAADA) from their registered number.
 * Keyword messages are matched by caller ID only, so they carry less assurance and are labelled as such.
 */
export async function ingestSms(env: Env, from: string, text: string): Promise<string> {
  const results = await ingestText(env, text, 'sms');
  if (results.length) {
    const r = results.find((x): x is IngestResult => x.ok && !('board' in x) && !('incident' in x));
    if (r && !r.duplicate) {
      const staff = await env.DB.prepare('SELECT phone FROM staff WHERE id=?').bind(r.staffId).first<{ phone: string }>();
      if (staff?.phone && normPhone(staff.phone) === normPhone(from)) {
        await sendSms(env, [from], `Vigilens: ${TYPE_LABEL[r.type!]} received by HQ at ${hhmm(now())}.${r.type === 'sos' ? ' Duty officer alerted. Stay safe.' : ''}`);
      }
    }
    return results.every((x) => x.ok) ? 'ok' : 'partial';
  }
  const word = text.trim().split(/\s+/)[0]?.toUpperCase().replace(/[^A-Z]/g, '') || '';
  const type = KEYWORDS[word];
  const phone = normPhone(from);
  const staff = await env.DB.prepare('SELECT * FROM staff WHERE phone=? AND active=1').bind(phone).first<StaffRow>();
  if (!staff) return 'unknown sender';
  if (!type) {
    await sendSms(env, [phone], 'Vigilens: reply SAFE, HELP, SOS or CANCEL.');
    return 'no keyword';
  }
  // Keyword messages have no device sequence; use a reserved negative seq space keyed on time.
  const t = now();
  const res = await applyStatus(env, staff, { type, seq: -Math.floor(t / 1000), lat: null, lon: null, sentAt: Math.floor(t / 60000) * 60000 }, 'sms-plain');
  await sendSms(env, [phone], `Vigilens: ${TYPE_LABEL[type]} received at ${hhmm(t)}.${type === 'sos' ? ' Duty officer alerted.' : ''}`);
  return res.ok ? 'ok' : 'error';
}

/** Send an acknowledgement or alert back down whatever path the person can be reached on. */
export async function downlink(env: Env, staff: StaffRow, text: string): Promise<string[]> {
  const out: string[] = [];
  if (staff.phone) out.push('SMS ' + (await sendSms(env, [staff.phone], text)).detail);
  if (staff.sat_imei) out.push('Satellite ' + (await sendSat(env, staff.sat_imei, text)).detail);
  return out;
}
