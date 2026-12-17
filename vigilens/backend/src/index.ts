import { randomSecret, peekHeader, peekIncident } from '../../shared/codec';
import { ensureSchema } from './schema';
import { describeTactic } from './incidents';
import { cleanSubscription, getVapid, pushToStaff } from './push';
import {
  Env, HttpError, json, body, str, bearer, token, enrollCode, safeEqual, normPhone, cors,
  StaffRow, computeStatus, logEvent, now, hhmm, GRACE_MIN,
} from './lib';
import { ingestText, ingestSms, downlink, CHANNEL_LABEL, type Channel, type IngestResult } from './ingest';
import { orgBoardKey, postFromHq, alertAsNote } from './board';
import { sendSms, sendSat } from './notify';
import { saveMedia, mediaResponse, publicMedia, deleteMedia, MEDIA_LIMITS, type MediaRow } from './media';
import { getMatrix, cleanMatrix, saveMatrix, ackAlarm, closeAlarm, escalate, alarmViews, DEFAULT_MATRIX } from './escalation';

interface User { id: string; org_id: number | null; name: string; role: 'admin' | 'officer'; readOnly: boolean }

type Handler = (req: Request, env: Env, p: Record<string, string>, url: URL) => Promise<Response>;
const routes: [string, RegExp, string[], Handler][] = [];
function route(method: string, path: string, h: Handler) {
  const keys: string[] = [];
  const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push([method, re, keys, h]);
}

// ───────────────────────────── auth helpers ─────────────────────────────
/**
 * Duty officers sign in to The Lens, not to Vigilens. The Lens checks the session, then calls these routes with
 * the shared LENS_LINK_KEY and the signed-in person in X-Lens-User. A Lens admin is a platform admin here (every
 * organisation); a Lens client login sees only its own client's organisation, created on first use.
 */
interface LensUser { id: string; name: string; role: 'admin' | 'client'; clientId: string | null; clientName: string | null; clientAdmin: boolean; readOnly: boolean }

function requireLens(req: Request, env: Env) {
  // Trimmed: a key pasted into the dashboard often carries a stray space or line break.
  const key = (env.LENS_LINK_KEY || '').trim();
  if (!key) throw new HttpError(403, 'Only The Lens may call this (LENS_LINK_KEY is not set on the vigilens Worker)');
  if (!safeEqual(bearer(req), key)) throw new HttpError(403, 'Only The Lens may call this (the link keys on the two Workers do not match)');
}

async function houseOrg(env: Env): Promise<number> {
  await env.DB.prepare("INSERT OR IGNORE INTO orgs (name, lens_client_id, created_at) VALUES ('Afrilens Consulting', 'house', ?)").bind(now()).run();
  return (await env.DB.prepare("SELECT id FROM orgs WHERE lens_client_id='house'").first<{ id: number }>())!.id;
}

async function requireUser(req: Request, env: Env): Promise<User> {
  requireLens(req, env);
  let lu: LensUser;
  try { lu = JSON.parse(decodeURIComponent(escape(atob(req.headers.get('X-Lens-User') || '')))) as LensUser; } catch { throw new HttpError(401, 'Sign in to The Lens'); }
  if (!lu?.id) throw new HttpError(401, 'Sign in to The Lens');
  if (lu.readOnly && req.method !== 'GET') throw new HttpError(403, 'Your login can view but not change anything');
  if (lu.role === 'admin') { await houseOrg(env); return { id: lu.id, org_id: null, name: lu.name, role: 'admin', readOnly: lu.readOnly }; }
  if (!lu.clientId) throw new HttpError(403, 'Duty of Care is available to Afrilens and client organisation logins');
  await env.DB.prepare('INSERT OR IGNORE INTO orgs (name, lens_client_id, created_at) VALUES (?,?,?)').bind(lu.clientName || 'Client organisation', lu.clientId, now()).run();
  const o = await env.DB.prepare('SELECT id FROM orgs WHERE lens_client_id=?').bind(lu.clientId).first<{ id: number }>();
  return { id: lu.id, org_id: o!.id, name: lu.name, role: lu.clientAdmin ? 'admin' : 'officer', readOnly: lu.readOnly };
}

/** Officers see only their own organisation; platform admins (org_id NULL) may pick any. */
function orgFor(u: User, requested: unknown): number {
  if (u.org_id != null) return u.org_id;
  const id = Number(requested);
  if (!id) throw new HttpError(400, 'Choose an organisation');
  return id;
}

async function staffInOrg(env: Env, id: number, orgId: number): Promise<StaffRow> {
  const s = await env.DB.prepare('SELECT * FROM staff WHERE id=? AND org_id=?').bind(id, orgId).first<StaffRow>();
  if (!s) throw new HttpError(404, 'Staff member not found');
  return s;
}

async function requireDevice(req: Request, env: Env): Promise<StaffRow> {
  const t = bearer(req);
  if (!t) throw new HttpError(401, 'Device not enrolled');
  const s = await env.DB.prepare('SELECT * FROM staff WHERE device_token=? AND active=1').bind(t).first<StaffRow>();
  if (!s) throw new HttpError(401, 'Device not recognised — enroll again');
  return s;
}

function publicStaff(s: StaffRow, t = now()) {
  return {
    id: s.id, name: s.name, role: s.role, phone: s.phone, satImei: s.sat_imei, base: s.base, kit: s.kit,
    interval: s.checkin_interval_min, active: !!s.active, enrolled: !!s.device_id, enrollCode: s.enroll_code,
    status: computeStatus(s, t), lastStatus: s.last_status, lastSentAt: s.last_sent_at, lastContactAt: s.last_contact_at,
    lat: s.last_lat, lon: s.last_lon, channel: s.last_channel ? CHANNEL_LABEL[s.last_channel as Channel] || s.last_channel : null,
    sosAckedAt: s.sos_acked_at,
  };
}

// ───────────────────────────── duty officer console ─────────────────────────────
route('GET', '/api/ops/orgs', async (req, env) => {
  const u = await requireUser(req, env);
  const q = u.org_id == null ? env.DB.prepare("SELECT id, name, duty_phones, board_sms, lens_client_id FROM orgs ORDER BY lens_client_id='house' DESC, name")
    : env.DB.prepare('SELECT id, name, duty_phones, board_sms, lens_client_id FROM orgs WHERE id=?').bind(u.org_id);
  return json(env, { orgs: (await q.all()).results });
});

route('POST', '/api/ops/orgs', async (req, env) => {
  const u = await requireUser(req, env);
  if (u.org_id != null) throw new HttpError(403, 'Only platform admins can add organisations');
  const b = await body(req);
  const name = str(b.name, 120);
  if (!name) throw new HttpError(400, 'Name required');
  const lensClientId = str(b.lensClientId, 80) || null;
  if (lensClientId && (await env.DB.prepare('SELECT 1 FROM orgs WHERE lens_client_id=?').bind(lensClientId).first())) throw new HttpError(409, 'That client already has a Duty of Care organisation');
  const r = await env.DB.prepare('INSERT INTO orgs (name, lens_client_id, duty_phones, created_at) VALUES (?,?,?,?) RETURNING id')
    .bind(name, lensClientId, str(b.dutyPhones), now()).first<{ id: number }>();
  return json(env, { id: r!.id });
});

route('PATCH', '/api/ops/orgs/:id', async (req, env, p) => {
  const u = await requireUser(req, env);
  const orgId = orgFor(u, p.id);
  if (u.org_id != null && u.org_id !== Number(p.id)) throw new HttpError(403, 'Not your organisation');
  if (u.role !== 'admin') throw new HttpError(403, 'Admins only');
  const b = await body(req);
  const phones = str(b.dutyPhones).split(',').map((x) => normPhone(x.trim())).filter(Boolean).join(',');
  await env.DB.prepare('UPDATE orgs SET name=COALESCE(NULLIF(?,\'\'),name), duty_phones=? WHERE id=?').bind(str(b.name, 120), phones, orgId).run();
  return json(env, { ok: true });
});

route('GET', '/api/ops/overview', async (req, env, _p, url) => {
  const u = await requireUser(req, env);
  const orgId = orgFor(u, url.searchParams.get('org'));
  const t = now();
  const staff = (await env.DB.prepare('SELECT * FROM staff WHERE org_id=? ORDER BY name').bind(orgId).all<StaffRow>()).results;
  const events = (await env.DB.prepare(
    "SELECT e.id, e.kind, e.detail, e.created_at, e.staff_id FROM events e WHERE e.org_id=? AND e.kind != 'ping' ORDER BY e.id DESC LIMIT 80",
  ).bind(orgId).all()).results;
  const rc = await env.DB.prepare("SELECT id, body, created_at FROM alerts WHERE org_id=? AND kind='rollcall' ORDER BY id DESC LIMIT 1")
    .bind(orgId).first<{ id: number; body: string; created_at: number }>();
  let rollcall = null;
  if (rc && t - rc.created_at < 24 * 3600e3) {
    const replied = (await env.DB.prepare('SELECT DISTINCT staff_id FROM messages WHERE org_id=? AND received_at>=?')
      .bind(orgId, rc.created_at).all<{ staff_id: number }>()).results.map((r) => r.staff_id);
    const active = staff.filter((s) => s.active);
    rollcall = { id: rc.id, startedAt: rc.created_at, replied, total: active.length };
  }
  const org = await env.DB.prepare('SELECT id, name, duty_phones, board_sms, lens_client_id FROM orgs WHERE id=?').bind(orgId).first();
  // Where people in SOS or asking for help have been: every position they sent in the last 12 hours, oldest first.
  const alarmIds = staff.filter((s) => s.last_status === 'sos' || s.last_status === 'help').map((s) => s.id);
  const trails: Record<number, { lat: number; lon: number; at: number; type: string }[]> = {};
  if (alarmIds.length) {
    const pts = (await env.DB.prepare(
      `SELECT staff_id, lat, lon, sent_at, type FROM messages WHERE org_id=? AND lat IS NOT NULL AND sent_at>? AND staff_id IN (${alarmIds.map(() => '?').join(',')}) ORDER BY sent_at`,
    ).bind(orgId, t - 12 * 3600e3, ...alarmIds).all<{ staff_id: number; lat: number; lon: number; sent_at: number; type: string }>()).results;
    for (const p of pts) (trails[p.staff_id] ||= []).push({ lat: p.lat, lon: p.lon, at: p.sent_at, type: p.type });
  }
  // Field incident reports of the last 48 hours that carry a position, for the map.
  const reports = (await env.DB.prepare(
    `SELECT f.id, f.occurred_at, f.lat, f.lon, f.tactic_code, f.killed, f.injured, f.kidnapped, f.details, COALESCE(s.name, 'Removed staff member') AS reporter
       FROM field_incidents f LEFT JOIN staff s ON s.id=f.staff_id WHERE f.org_id=? AND f.lat IS NOT NULL AND f.occurred_at>? ORDER BY f.occurred_at DESC LIMIT 200`,
  ).bind(orgId, t - 48 * 3600e3).all<{ tactic_code: string }>()).results.map((r) => ({ ...r, coded: describeTactic(r.tactic_code) }));
  const esc = await alarmViews(env, orgId);
  return json(env, {
    serverTime: t, org, rollcall, events, trails, reports, escalation: esc,
    staff: staff.map((s) => publicStaff(s, t)),
    config: { smsNumber: env.SMS_NUMBER || '', ingestEmail: env.INGEST_EMAIL || '', smsLive: !!env.AT_API_KEY, satLive: !!env.ROCKBLOCK_PASS },
  });
});

route('GET', '/api/ops/staff/:id/trail', async (req, env, p, url) => {
  const u = await requireUser(req, env);
  const orgId = orgFor(u, url.searchParams.get('org'));
  await staffInOrg(env, Number(p.id), orgId);
  const r = await env.DB.prepare('SELECT seq, type, lat, lon, sent_at, received_at, channels FROM messages WHERE staff_id=? ORDER BY sent_at DESC LIMIT 50')
    .bind(Number(p.id)).all();
  return json(env, { messages: r.results });
});

/** Adding, editing, re-enrolling and deleting people: Lens admins and a client organisation's own admins only. */
function requireManager(u: User) {
  if (u.role !== 'admin') throw new HttpError(403, 'Only an administrator of this organisation can change its staff');
}

route('POST', '/api/ops/staff', async (req, env) => {
  const u = await requireUser(req, env);
  requireManager(u);
  const b = await body(req);
  const orgId = orgFor(u, b.org);
  const name = str(b.name, 120);
  if (!name) throw new HttpError(400, 'Name required');
  const code = enrollCode();
  const r = await env.DB.prepare(
    `INSERT INTO staff (org_id, name, role, phone, sat_imei, base, kit, checkin_interval_min, enroll_code, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id`,
  ).bind(orgId, name, str(b.role, 80), normPhone(str(b.phone, 30)), str(b.satImei, 30), str(b.base, 80), str(b.kit, 40),
    Math.max(30, Math.min(1440, Number(b.interval) || 240)), code, now()).first<{ id: number }>();
  await logEvent(env, orgId, r!.id, 'system', `${name} added by ${u.name}`);
  return json(env, { id: r!.id, enrollCode: code });
});

route('PATCH', '/api/ops/staff/:id', async (req, env, p) => {
  const u = await requireUser(req, env);
  requireManager(u);
  const b = await body(req);
  const orgId = orgFor(u, b.org);
  const s = await staffInOrg(env, Number(p.id), orgId);
  await env.DB.prepare(
    'UPDATE staff SET name=?, role=?, phone=?, sat_imei=?, base=?, kit=?, checkin_interval_min=?, active=? WHERE id=?',
  ).bind(
    str(b.name ?? s.name, 120), str(b.role ?? s.role, 80), normPhone(str(b.phone ?? s.phone, 30)), str(b.satImei ?? s.sat_imei, 30),
    str(b.base ?? s.base, 80), str(b.kit ?? s.kit, 40), Math.max(30, Math.min(1440, Number(b.interval ?? s.checkin_interval_min) || 240)),
    b.active === undefined ? s.active : b.active ? 1 : 0, s.id,
  ).run();
  return json(env, { ok: true });
});

route('POST', '/api/ops/staff/:id/reenroll', async (req, env, p) => {
  const u = await requireUser(req, env);
  requireManager(u);
  const b = await body(req);
  const s = await staffInOrg(env, Number(p.id), orgFor(u, b.org));
  const code = enrollCode();
  // Revokes the old device at once: its token and key stop working.
  await env.DB.prepare('UPDATE staff SET enroll_code=?, device_token=NULL, device_secret=NULL, device_id=NULL WHERE id=?').bind(code, s.id).run();
  await logEvent(env, s.org_id, s.id, 'system', `${s.name}'s device revoked and a new enrollment code issued by ${u.name}`);
  return json(env, { enrollCode: code });
});

// Delete a person: their phone stops working at once, and their messages, positions and alerts are removed.
// Field incident reports they sent stay (they are the organisation's record of what happened), marked as from a
// removed staff member; the activity log keeps its history.
route('DELETE', '/api/ops/staff/:id', async (req, env, p, url) => {
  const u = await requireUser(req, env);
  requireManager(u);
  const s = await staffInOrg(env, Number(p.id), orgFor(u, url.searchParams.get('org')));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM messages WHERE staff_id=?').bind(s.id),
    env.DB.prepare('DELETE FROM deliveries WHERE staff_id=?').bind(s.id),
    env.DB.prepare('DELETE FROM alerts WHERE staff_id=?').bind(s.id),
    env.DB.prepare('DELETE FROM push_subs WHERE staff_id=?').bind(s.id),
    env.DB.prepare('DELETE FROM staff WHERE id=?').bind(s.id),
  ]);
  await logEvent(env, s.org_id, null, 'system', `${s.name} was deleted by ${u.name}; their phone no longer works`);
  return json(env, { ok: true });
});

route('POST', '/api/ops/staff/:id/ack', async (req, env, p) => {
  const u = await requireUser(req, env);
  const b = await body(req);
  const s = await staffInOrg(env, Number(p.id), orgFor(u, b.org));
  const t = now();
  const msg = str(b.message, 300) || `HQ has your ${s.last_status === 'sos' ? 'SOS' : 'request'}. Help is being coordinated. Stay where you are if it is safe.`;
  await env.DB.prepare('UPDATE staff SET sos_acked_at=? WHERE id=?').bind(t, s.id).run();
  const esc = await ackAlarm(env, s.id);
  const a = await env.DB.prepare("INSERT INTO alerts (org_id, kind, staff_id, body, created_by, created_at) VALUES (?, 'ack', ?, ?, ?, ?) RETURNING id")
    .bind(s.org_id, s.id, msg, u.id, t).first<{ id: number }>();
  const paths = await downlink(env, s, `Vigilens HQ ${hhmm(t)}: ${msg}`);
  if (await pushToStaff(env, [s.id], { title: 'HQ has your ' + (s.last_status === 'sos' ? 'SOS' : 'request'), body: msg, kind: 'ack', id: a!.id, at: t })) paths.push('Phone notification sent');
  for (const d of paths) {
    await env.DB.prepare('INSERT INTO deliveries (alert_id, staff_id, channel, status, detail, updated_at) VALUES (?,?,?,?,?,?)')
      .bind(a!.id, s.id, d.startsWith('SMS') ? 'sms' : 'sat', d.includes('error') || d.includes('no ') ? 'failed' : 'sent', d, t).run();
  }
  await logEvent(env, s.org_id, s.id, 'ack', `${u.name} acknowledged ${s.name}${esc ? ` at escalation level ${esc.level}, ${esc.minutes} min after the alarm` : ''}. ${paths.length ? 'Sent by ' + paths.join('; ') : 'In-app only (no phone or satellite device on file)'}`);
  return json(env, { ok: true, paths });
});

route('POST', '/api/ops/staff/:id/resolve', async (req, env, p) => {
  const u = await requireUser(req, env);
  const b = await body(req);
  const s = await staffInOrg(env, Number(p.id), orgFor(u, b.org));
  await env.DB.prepare("UPDATE staff SET last_status='ok', sos_acked_at=NULL, last_sent_at=? WHERE id=?").bind(now(), s.id).run();
  await closeAlarm(env, s.id);
  await logEvent(env, s.org_id, s.id, 'resolve', `${u.name} resolved ${s.name}'s incident${str(b.note) ? ': ' + str(b.note, 300) : ''}`);
  return json(env, { ok: true });
});

route('POST', '/api/ops/alerts', async (req, env) => {
  const u = await requireUser(req, env);
  const b = await body(req);
  const orgId = orgFor(u, b.org);
  const kind = b.kind === 'rollcall' ? 'rollcall' : 'alert';
  const text = str(b.body, 400) || (kind === 'rollcall' ? 'Roll call: confirm your status now. Reply SAFE, HELP or SOS.' : '');
  if (!text) throw new HttpError(400, 'Message required');
  const t = now();
  // Optional area the alert is about: a point and a radius, e.g. a protest route or an escalation.
  const pr = (b.place && typeof b.place === 'object' ? b.place : null) as Record<string, unknown> | null;
  const place = pr && Number.isFinite(Number(pr.lat)) && Number.isFinite(Number(pr.lon)) && Math.abs(Number(pr.lat)) <= 90 && Math.abs(Number(pr.lon)) <= 180
    ? { lat: Number(pr.lat), lon: Number(pr.lon), radius: Math.min(200, Math.max(0.1, Number(pr.radiusKm) || 1)), label: str(pr.label, 60) }
    : null;
  const savePlace = (id: number) => place
    ? env.DB.prepare('INSERT OR REPLACE INTO alert_places (alert_id, lat, lon, radius_km, label) VALUES (?,?,?,?,?)').bind(id, place.lat, place.lon, place.radius, place.label).run()
    : null;
  let staff = (await env.DB.prepare('SELECT * FROM staff WHERE org_id=? AND active=1').bind(orgId).all<StaffRow>()).results;
  // A targeted alert (e.g. the people near an escalation) goes only to the staff named, each as their own message,
  // and is never rebroadcast on the mesh.
  const targets = Array.isArray(b.staffIds) ? new Set((b.staffIds as unknown[]).map(Number)) : null;
  let a: { id: number } | null = null;
  if (targets) {
    staff = staff.filter((s) => targets.has(s.id));
    if (!staff.length) throw new HttpError(400, 'None of those people are active in this organisation');
    for (const s of staff) {
      const r = await env.DB.prepare('INSERT INTO alerts (org_id, kind, staff_id, body, created_by, created_at) VALUES (?,?,?,?,?,?) RETURNING id').bind(orgId, kind, s.id, text, u.id, t).first<{ id: number }>();
      await savePlace(r!.id);
      a = a || r;
    }
  } else {
    a = await env.DB.prepare('INSERT INTO alerts (org_id, kind, staff_id, body, created_by, created_at) VALUES (?,?,NULL,?,?,?) RETURNING id')
      .bind(orgId, kind, text, u.id, t).first<{ id: number }>();
    await savePlace(a!.id);
  }
  const wantSms = b.sms !== false, wantSat = b.sat !== false;
  const prefix = kind === 'rollcall' ? 'VIGILENS ROLL CALL' : 'VIGILENS ALERT';
  let sms = 0, sat = 0;
  const phones = wantSms ? staff.filter((s) => s.phone).map((s) => s.phone) : [];
  if (phones.length) {
    const area = place ? ` Area: ${place.label ? place.label + ', ' : ''}${+place.radius.toFixed(1)} km around ${place.lat.toFixed(4)},${place.lon.toFixed(4)}` : '';
    const r = await sendSms(env, phones, `${prefix} ${hhmm(t)}: ${text}${area}`);
    sms = r.ok ? phones.length : 0;
    for (const s of staff.filter((x) => x.phone)) {
      await env.DB.prepare('INSERT INTO deliveries (alert_id, staff_id, channel, status, detail, updated_at) VALUES (?,?,?,?,?,?)')
        .bind(a!.id, s.id, 'sms', r.ok ? 'sent' : 'failed', r.detail, t).run();
    }
  }
  if (wantSat && !targets) {
    const code = await alertAsNote(env, { id: a!.id, org_id: orgId, kind, body: text, created_at: t });
    for (const imei of (env.GATEWAY_IMEIS || '').split(',').map((x) => x.trim()).filter(Boolean)) await sendSat(env, imei, code);
  }
  if (wantSat) {
    for (const s of staff.filter((x) => x.sat_imei)) {
      const r = await sendSat(env, s.sat_imei, `${prefix}: ${text}`);
      if (r.ok) sat++;
      await env.DB.prepare('INSERT INTO deliveries (alert_id, staff_id, channel, status, detail, updated_at) VALUES (?,?,?,?,?,?)')
        .bind(a!.id, s.id, 'sat', r.ok ? 'sent' : 'failed', r.detail, t).run();
    }
  }
  const pushed = await pushToStaff(env, staff.map((x) => x.id), {
    title: kind === 'rollcall' ? 'ROLL CALL — confirm your status now' : 'ALERT from HQ', body: text, kind, id: a!.id, at: t,
  });
  await logEvent(env, orgId, null, kind, `${u.name} sent ${kind === 'rollcall' ? 'a roll call' : 'an alert'} (${pushed} phone notification${pushed === 1 ? '' : 's'}) to ${targets ? staff.map((s) => s.name).join(', ') : staff.length + ' staff'}: "${text}" — app, ${sms} by SMS, ${sat} by satellite, and on mesh at each gateway`);
  return json(env, { id: a!.id, staff: staff.length, sms, sat });
});

route('GET', '/api/ops/alerts', async (req, env, _p, url) => {
  const u = await requireUser(req, env);
  const orgId = orgFor(u, url.searchParams.get('org'));
  const r = await env.DB.prepare(
    `SELECT a.id, a.kind, a.body, a.created_at, a.staff_id, (SELECT name FROM staff WHERE id=a.staff_id) AS to_name,
       (SELECT label FROM alert_places p WHERE p.alert_id=a.id) AS place,
       (SELECT COUNT(*) FROM deliveries d WHERE d.alert_id=a.id AND d.channel='app' AND d.status='seen') AS seen,
       (SELECT COUNT(*) FROM deliveries d WHERE d.alert_id=a.id AND d.channel='sms' AND d.status='sent') AS sms,
       (SELECT COUNT(*) FROM deliveries d WHERE d.alert_id=a.id AND d.channel='sat' AND d.status='sent') AS sat
     FROM alerts a WHERE a.org_id=? AND a.kind IN ('alert','rollcall') ORDER BY a.id DESC LIMIT 30`,
  ).bind(orgId).all();
  return json(env, { alerts: r.results });
});

// A field code read out over HF/VHF radio or a phone call and typed in by the duty officer
route('POST', '/api/ops/manual', async (req, env) => {
  const u = await requireUser(req, env);
  const b = await body(req);
  const orgId = orgFor(u, b.org);
  const text = str(b.text, 200).replace(/\s+/g, '');
  const m = text.match(/VG1\.[A-Za-z0-9_-]{28}/) || text.match(/VGI\.[A-Za-z0-9_-]{28,260}/);
  if (!m) throw new HttpError(400, 'Enter the whole code, starting VG1. (status) or VGI. (incident report)');
  const h = peekHeader(m[0]) || peekIncident(m[0]);
  const s = h && (await env.DB.prepare('SELECT org_id FROM staff WHERE device_id=?').bind(h.deviceId).first<{ org_id: number }>());
  if (!s || s.org_id !== orgId) throw new HttpError(404, 'That code is not from a device in this organisation');
  const [r] = (await ingestText(env, m[0], 'voice')) as IngestResult[];
  await logEvent(env, orgId, r.staffId ?? null, 'system', `${u.name} entered a code relayed by voice/radio${r.ok ? '' : ' — rejected: ' + r.error}`);
  return json(env, r);
});

// Team board, read and posted from the ops console
route('GET', '/api/ops/board', async (req, env, _p, url) => {
  const u = await requireUser(req, env);
  const orgId = orgFor(u, url.searchParams.get('org'));
  const r = await env.DB.prepare('SELECT id, device_id, author, body, sent_at, received_at, channels FROM board_notes WHERE org_id=? ORDER BY sent_at DESC, id DESC LIMIT 200')
    .bind(orgId).all();
  return json(env, { notes: r.results });
});

route('POST', '/api/ops/board', async (req, env) => {
  const u = await requireUser(req, env);
  const b = await body(req);
  const orgId = orgFor(u, b.org);
  const text = str(b.text, 400);
  if (!text) throw new HttpError(400, 'Write something first');
  try {
    const r = await postFromHq(env, orgId, 'HQ · ' + u.name.split(' ')[0], text);
    return json(env, r);
  } catch (e) { throw new HttpError(400, (e as Error).message); }
});

route('PATCH', '/api/ops/orgs/:id/board', async (req, env, p) => {
  const u = await requireUser(req, env);
  if (u.role !== 'admin') throw new HttpError(403, 'Admins only');
  const orgId = orgFor(u, p.id);
  const b = await body(req);
  await env.DB.prepare('UPDATE orgs SET board_sms=? WHERE id=?').bind([0, 1, 2].includes(Number(b.sms)) ? Number(b.sms) : 1, orgId).run();
  return json(env, { ok: true });
});

// Urgent events for The Lens's pop-ups (SOS, help requests, missed check-ins, field reports) since a cursor, each with
// what the pop-up shows: the person, their latest position and the report. A Lens admin gets every organisation's;
// a client login only its own.
route('GET', '/api/ops/urgent', async (req, env, _p, url) => {
  const u = await requireUser(req, env);
  const after = Number(url.searchParams.get('after')) || 0;
  const scope = u.org_id == null ? '' : ' AND e.org_id = ?';
  const binds: (number)[] = u.org_id == null ? [after] : [after, u.org_id];
  const rows = (await env.DB.prepare(
    `SELECT e.id, e.kind, e.detail, e.created_at, e.org_id, e.staff_id, o.name AS org
       FROM events e JOIN orgs o ON o.id=e.org_id
      WHERE e.id>?${scope} AND e.kind IN ('sos','help','missed','incident','sos-reminder') ORDER BY e.id LIMIT 20`,
  ).bind(...binds).all<{ id: number; kind: string; detail: string; created_at: number; org_id: number; staff_id: number | null; org: string }>()).results;
  const latest = (await env.DB.prepare(`SELECT MAX(e.id) AS m FROM events e WHERE 1=1${scope}`).bind(...(u.org_id == null ? [] : [u.org_id])).first<{ m: number | null }>())?.m || 0;
  const t = now();
  const events = await Promise.all(rows.map(async (e) => {
    const s = e.staff_id ? await env.DB.prepare('SELECT * FROM staff WHERE id=?').bind(e.staff_id).first<StaffRow>() : null;
    const report = e.kind === 'incident' && e.staff_id
      ? await env.DB.prepare('SELECT id, occurred_at, lat, lon, tactic_code, actor, killed, injured, kidnapped, details, channels FROM field_incidents WHERE staff_id=? AND received_at<=? ORDER BY received_at DESC LIMIT 1')
        .bind(e.staff_id, e.created_at + 5000).first<{ tactic_code: string }>()
      : null;
    return {
      ...e,
      staff: s ? publicStaff(s, t) : null,
      report: report ? { ...report, coded: describeTactic(report.tactic_code) } : null,
    };
  }));
  return json(env, { events, latest });
});

// Field incident reports for the console (the Lens also stages them for analyst review)
route('GET', '/api/ops/incidents', async (req, env, _p, url) => {
  const u = await requireUser(req, env);
  const orgId = orgFor(u, url.searchParams.get('org'));
  const rows = (await env.DB.prepare(
    `SELECT f.id, f.occurred_at, f.received_at, f.lat, f.lon, f.tactic_code, f.actor, f.killed, f.injured, f.kidnapped, f.details, f.channels, COALESCE(s.name, 'Removed staff member') AS reporter, COALESCE(s.base, '') AS base
       FROM field_incidents f LEFT JOIN staff s ON s.id=f.staff_id WHERE f.org_id=? ORDER BY f.occurred_at DESC LIMIT 200`,
  ).bind(orgId).all<{ id: number; tactic_code: string }>()).results;
  const media = await mediaByIncident(env, rows.map((r) => r.id));
  return json(env, { incidents: rows.map((r) => ({ ...r, coded: describeTactic(r.tactic_code), media: media.get(r.id) || [] })) });
});

async function mediaByIncident(env: Env, ids: number[]) {
  const out = new Map<number, ReturnType<typeof publicMedia>[]>();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    if (!part.length) continue;
    const rows = (await env.DB.prepare(`SELECT id, kind, mime, name, size, created_at, incident_id FROM field_media WHERE incident_id IN (${part.map(() => '?').join(',')}) ORDER BY id`)
      .bind(...part).all<MediaRow>()).results;
    for (const m of rows) out.set(m.incident_id!, [...(out.get(m.incident_id!) || []), publicMedia(m)]);
  }
  return out;
}

// A photo, video or voice note from a field report, for the console (the organisation's own logins only).
route('GET', '/api/ops/media/:id', async (req, env, p, url) => {
  const u = await requireUser(req, env);
  const orgId = orgFor(u, url.searchParams.get('org'));
  const m = await env.DB.prepare('SELECT * FROM field_media WHERE id=? AND org_id=?').bind(Number(p.id), orgId).first<MediaRow>();
  if (!m) throw new HttpError(404, 'Not found');
  return mediaResponse(env, m, cors(env));
});

route('DELETE', '/api/ops/media/:id', async (req, env, p, url) => {
  const u = await requireUser(req, env);
  requireManager(u);
  const orgId = orgFor(u, url.searchParams.get('org'));
  const m = await env.DB.prepare('SELECT * FROM field_media WHERE id=? AND org_id=?').bind(Number(p.id), orgId).first<MediaRow>();
  if (!m) throw new HttpError(404, 'Not found');
  await deleteMedia(env, m.id);
  await logEvent(env, orgId, m.staff_id, 'system', `${u.name} deleted a ${m.kind} from a field report`);
  return json(env, { ok: true });
});

// ───────────────────────────── The Lens's own collection (server to server) ─────────────────────────────
// New field incident reports since a cursor, for The Lens's incident review queue.
// The Lens shares its MapTiler key, so the phones' alert maps use the same basemaps.
route('PUT', '/api/lens/map-key', async (req, env) => {
  requireLens(req, env);
  const b = await body(req);
  const k = str(b.maptiler, 100);
  if (k && /^[A-Za-z0-9_-]{10,100}$/.test(k)) await env.DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('maptiler', ?)").bind(k).run();
  return json(env, { ok: true });
});

route('GET', '/api/lens/incidents', async (req, env, _p, url) => {
  requireLens(req, env);
  const after = Number(url.searchParams.get('after')) || 0;
  const rows = (await env.DB.prepare(
    `SELECT f.id, f.occurred_at, f.received_at, f.lat, f.lon, f.tactic_code, f.actor, f.killed, f.injured, f.kidnapped, f.details, f.channels,
            COALESCE(s.name, 'Removed staff member') AS reporter, COALESCE(s.base, '') AS base, o.name AS org, o.lens_client_id
       FROM field_incidents f LEFT JOIN staff s ON s.id=f.staff_id JOIN orgs o ON o.id=f.org_id WHERE f.id>? ORDER BY f.id LIMIT 100`,
  ).bind(after).all<{ tactic_code: string }>()).results;
  return json(env, { incidents: rows.map((r) => ({ ...r, coded: describeTactic(r.tactic_code) })) });
});

// Media linked to field reports since a cursor (linked time, then id), for the Lens's incident review.
route('GET', '/api/lens/media', async (req, env, _p, url) => {
  requireLens(req, env);
  const since = Number(url.searchParams.get('since')) || 0, after = Number(url.searchParams.get('after')) || 0;
  const rows = (await env.DB.prepare(
    'SELECT id, kind, mime, name, size, created_at, incident_id, linked_at FROM field_media WHERE incident_id IS NOT NULL AND (linked_at>? OR (linked_at=? AND id>?)) ORDER BY linked_at, id LIMIT 200',
  ).bind(since, since, after).all<MediaRow>()).results;
  return json(env, { media: rows.map((m) => ({ ...publicMedia(m), incidentId: m.incident_id, linkedAt: m.linked_at })) });
});

route('GET', '/api/lens/media/:id', async (req, env, p) => {
  requireLens(req, env);
  const m = await env.DB.prepare('SELECT * FROM field_media WHERE id=?').bind(Number(p.id)).first<MediaRow>();
  if (!m) throw new HttpError(404, 'Not found');
  return mediaResponse(env, m, {});
});

// Urgent events (SOS, help requests, missed check-ins, field reports) since a cursor, for the Lens's notification bell.
route('GET', '/api/lens/urgent', async (req, env, _p, url) => {
  requireLens(req, env);
  const after = Number(url.searchParams.get('after')) || 0;
  const rows = (await env.DB.prepare(
    `SELECT e.id, e.kind, e.detail, e.created_at, o.lens_client_id, o.name AS org
       FROM events e JOIN orgs o ON o.id=e.org_id WHERE e.id>? AND e.kind IN ('sos','help','missed','incident','sos-reminder') ORDER BY e.id LIMIT 100`,
  ).bind(after).all()).results;
  const max = await env.DB.prepare('SELECT MAX(id) AS m FROM events').first<{ m: number | null }>();
  return json(env, { events: rows, latest: max?.m || 0 });
});

// ───────────────────────────── field devices ─────────────────────────────
route('POST', '/api/enroll', async (req, env) => {
  const b = await body(req);
  const code = str(b.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const formatted = code.slice(0, 4) + '-' + code.slice(4);
  const s = await env.DB.prepare('SELECT * FROM staff WHERE enroll_code=? AND active=1').bind(formatted).first<StaffRow>();
  if (!s) throw new HttpError(404, 'That code is not valid. Ask your duty officer for a new one.');
  // Allocate the lowest free 16-bit device id.
  const used = new Set((await env.DB.prepare('SELECT device_id FROM staff WHERE device_id IS NOT NULL').all<{ device_id: number }>()).results.map((r) => r.device_id));
  let id = 1;
  while (used.has(id) && id < 65535) id++;
  if (used.has(id)) throw new HttpError(503, 'No device ids left');
  const secret = randomSecret(), devToken = token();
  await env.DB.prepare('UPDATE staff SET device_id=?, device_secret=?, device_token=?, enroll_code=NULL, last_seq=NULL WHERE id=?')
    .bind(id, secret, devToken, s.id).run();
  const org = await env.DB.prepare('SELECT name FROM orgs WHERE id=?').bind(s.org_id).first<{ name: string }>();
  await logEvent(env, s.org_id, s.id, 'system', `${s.name} enrolled a device`);
  return json(env, {
    deviceId: id, secret, token: devToken, orgId: s.org_id, orgKey: await orgBoardKey(env, s.org_id),
    staff: { name: s.name, role: s.role, base: s.base, kit: s.kit, interval: s.checkin_interval_min },
    org: org?.name || '', smsNumber: env.SMS_NUMBER || '', ingestEmail: env.INGEST_EMAIL || '',
  });
});

route('POST', '/api/device/messages', async (req, env) => {
  const s = await requireDevice(req, env);
  const b = await body<{ packets?: string[] }>(req);
  const packets = (b.packets || []).slice(0, 50).map((x) => str(x, 300));
  const results = await ingestText(env, packets.join(' '), 'internet', { authDeviceId: s.device_id! });
  return json(env, { results, server: s.id });
});

// A photo, video or voice note for one of this phone's reports, sent when it has internet. The raw file is the body;
// the report is named by its sequence number and time (?seq=&at=), the file by ?name=.
route('POST', '/api/device/media', async (req, env, _p, url) => {
  const s = await requireDevice(req, env);
  const seq = Number(url.searchParams.get('seq')), at = Number(url.searchParams.get('at'));
  if (!Number.isInteger(seq) || !Number.isFinite(at) || at <= 0) throw new HttpError(400, 'Which report is this for?');
  const len = Number(req.headers.get('Content-Length') || 0);
  if (len > MEDIA_LIMITS.video) throw new HttpError(413, 'File too large');
  const r = await saveMedia(env, s, seq, at, req.headers.get('Content-Type') || '', str(url.searchParams.get('name'), 120) || 'attachment', await req.arrayBuffer());
  if (!r.duplicate) await logEvent(env, s.org_id, s.id, 'system', `${s.name} attached a file to a field report (${Math.round(len / 1024) || '?'} KB)`);
  return json(env, { ok: true, ...r });
});

// Turn on alerts that reach the phone even when Vigilens is closed (Web Push).
route('GET', '/api/device/push-key', async (req, env) => {
  await requireDevice(req, env);
  return json(env, { publicKey: (await getVapid(env)).publicKey });
});
route('POST', '/api/device/push', async (req, env) => {
  const s = await requireDevice(req, env);
  const b = await body<{ subscription?: unknown }>(req);
  const sub = cleanSubscription(b.subscription);
  if (!sub) throw new HttpError(400, 'Not a usable push subscription');
  await env.DB.prepare('INSERT INTO push_subs (staff_id, sub, updated_at) VALUES (?,?,?) ON CONFLICT(staff_id) DO UPDATE SET sub=excluded.sub, updated_at=excluded.updated_at')
    .bind(s.id, sub, now()).run();
  return json(env, { ok: true });
});

// Codes this phone picked up from other phones (phone mesh) and now hands to HQ. Each is authenticated by its own
// author's key, so the carrying phone needn't (and can't) vouch for them.
route('POST', '/api/device/relay', async (req, env) => {
  await requireDevice(req, env);
  const b = await body<{ packets?: string[] }>(req);
  const packets = (b.packets || []).slice(0, 200).map((x) => str(x, 300));
  const results = await ingestText(env, packets.join(' '), 'p2p');
  return json(env, { accepted: results.filter((r) => r.ok).length, total: results.length });
});

route('GET', '/api/device/sync', async (req, env, _p, url) => {
  const s = await requireDevice(req, env);
  const after = Number(url.searchParams.get('after')) || 0;
  const alerts = (await env.DB.prepare(
    `SELECT a.id, a.kind, a.body, a.created_at, p.lat, p.lon, p.radius_km, p.label FROM alerts a LEFT JOIN alert_places p ON p.alert_id=a.id
      WHERE a.org_id=? AND (a.staff_id IS NULL OR a.staff_id=?) AND a.id>? ORDER BY a.id DESC LIMIT 30`,
  ).bind(s.org_id, s.id, after).all<{ id: number; kind: string; body: string; created_at: number; lat: number | null; lon: number | null; radius_km: number | null; label: string | null }>()).results
    .map(({ lat, lon, radius_km, label, ...a }) => ({ ...a, place: lat != null && lon != null ? { lat, lon, radiusKm: radius_km, label: label || '' } : null }));
  const t = now();
  for (const a of alerts) {
    await env.DB.prepare(
      "INSERT INTO deliveries (alert_id, staff_id, channel, status, detail, updated_at) SELECT ?, ?, 'app', 'seen', '', ? WHERE NOT EXISTS (SELECT 1 FROM deliveries WHERE alert_id=? AND staff_id=? AND channel='app')",
    ).bind(a.id, s.id, t, a.id, s.id).run();
  }
  const received = (await env.DB.prepare('SELECT seq, channels FROM messages WHERE staff_id=? ORDER BY id DESC LIMIT 100').bind(s.id).all()).results;
  const incidents = (await env.DB.prepare('SELECT seq, occurred_at, channels FROM field_incidents WHERE staff_id=? ORDER BY id DESC LIMIT 50').bind(s.id).all()).results;
  const boardAfter = Number(url.searchParams.get('board')) || 0;
  const board = (await env.DB.prepare('SELECT id, packet, channels FROM board_notes WHERE org_id=? AND id>? ORDER BY id DESC LIMIT 100')
    .bind(s.org_id, boardAfter).all()).results;
  // Org-wide alerts of the last 48 hours as codes this phone can pass on to phones without internet.
  const recent = (await env.DB.prepare("SELECT id, org_id, kind, body, created_at FROM alerts WHERE org_id=? AND staff_id IS NULL AND kind IN ('alert','rollcall') AND created_at>? ORDER BY id DESC LIMIT 20")
    .bind(s.org_id, t - 48 * 3600e3).all<{ id: number; org_id: number; kind: string; body: string; created_at: number }>()).results;
  const alertCodes = await Promise.all(recent.map((a) => alertAsNote(env, a)));
  return json(env, {
    alerts, received, incidents, board, alertCodes, orgId: s.org_id, mapKey: (await env.DB.prepare("SELECT v FROM settings WHERE k='maptiler'").first<{ v: string }>())?.v || null, orgKey: await orgBoardKey(env, s.org_id), serverTime: t,
    me: { name: s.name, interval: s.checkin_interval_min, status: computeStatus(s, t), lastSentAt: s.last_sent_at, sosAckedAt: s.sos_acked_at },
  });
});

// ───────────────────────────── inbound channels ─────────────────────────────
function checkKey(env: Env, url: URL) {
  if (!safeEqual(url.searchParams.get('key') || '', env.INGEST_KEY)) throw new HttpError(403, 'Bad key');
}

// Africa's Talking incoming-SMS callback (form fields: from, to, text, date, id)
route('POST', '/api/ingest/sms', async (req, env, _p, url) => {
  checkKey(env, url);
  const b = await body(req);
  const r = await ingestSms(env, str(b.from, 30), str(b.text, 1000));
  return new Response(r, { headers: cors(env) });
});

// RockBLOCK delivery webhook (form fields: imei, momsn, transmit_time, iridium_latitude, iridium_longitude, data=hex)
route('POST', '/api/ingest/iridium', async (req, env, _p, url) => {
  checkKey(env, url);
  const b = await body(req);
  const hex = str(b.data, 700);
  const bytes = new Uint8Array((hex.match(/../g) || []).map((h) => parseInt(h, 16)));
  const text = new TextDecoder().decode(bytes);
  const imei = str(b.imei, 30);
  // A gateway relays mesh traffic over its own modem; a personal modem carries one person's packets.
  const gw = imei && (await env.DB.prepare('SELECT 1 FROM staff WHERE sat_imei=?').bind(imei).first()) ? 'sat' : 'mesh';
  const results = await ingestText(env, text, gw, { sourceImei: imei });
  return json(env, { results });
});

// Mesh gateway with an internet or VSAT/Starlink uplink posts relayed packets directly
route('POST', '/api/ingest/gateway', async (req, env) => {
  if (!safeEqual(bearer(req), env.GATEWAY_TOKEN)) throw new HttpError(403, 'Bad gateway token');
  const b = await body<{ packets?: string[]; gateway?: string }>(req);
  const results = await ingestText(env, (b.packets || []).slice(0, 100).join(' '), 'mesh');
  return json(env, { results });
});

// Gateways poll this for alerts to rebroadcast on the local mesh channel
route('GET', '/api/ingest/gateway/outbox', async (req, env, _p, url) => {
  if (!safeEqual(bearer(req), env.GATEWAY_TOKEN)) throw new HttpError(403, 'Bad gateway token');
  const after = Number(url.searchParams.get('after')) || 0;
  const afterBoard = Number(url.searchParams.get('board')) || 0;
  // Alerts go on the air as each organisation's own encrypted code, never as plain text: a gateway's mesh is shared,
  // and one client's staff must not be able to read another client's alerts.
  const rows = (await env.DB.prepare(
    "SELECT a.id, a.org_id, a.kind, a.body, a.created_at FROM alerts a WHERE a.id>? AND a.kind IN ('alert','rollcall') AND a.staff_id IS NULL ORDER BY a.id LIMIT 20",
  ).bind(after).all<{ id: number; org_id: number; kind: string; body: string; created_at: number }>()).results;
  const r = { results: await Promise.all(rows.map(async (a) => ({ id: a.id, kind: a.kind, packet: await alertAsNote(env, a) }))) };
  // Board notes go out still encrypted; only Vigilens apps holding the organisation key can read them.
  const b = await env.DB.prepare('SELECT id, packet FROM board_notes WHERE id>? ORDER BY id LIMIT 30').bind(afterBoard).all();
  return json(env, { alerts: r.results, board: b.results });
});

// ───────────────────────────── escalation matrix ─────────────────────────────
route('GET', '/api/ops/escalation', async (req, env, _p, url) => {
  const u = await requireUser(req, env);
  const orgId = orgFor(u, url.searchParams.get('org'));
  const custom = await env.DB.prepare('SELECT 1 FROM escalation_matrix WHERE org_id=? LIMIT 1').bind(orgId).first();
  return json(env, { levels: await getMatrix(env, orgId), custom: !!custom, defaults: DEFAULT_MATRIX });
});

route('PUT', '/api/ops/escalation', async (req, env) => {
  const u = await requireUser(req, env);
  requireManager(u);
  const b = await body(req);
  const orgId = orgFor(u, b.org);
  let levels;
  try { levels = cleanMatrix(b.levels); } catch (e) { throw new HttpError(400, (e as Error).message); }
  await saveMatrix(env, orgId, levels);
  await logEvent(env, orgId, null, 'system', `${u.name} updated the SOS escalation matrix (${levels.length} levels: ${levels.map((l) => `L${l.level} ${l.title} +${l.afterMin} min`).join(', ')})`);
  return json(env, { levels });
});

route('GET', '/api/health', async (_req, env) => json(env, { ok: true, time: now() }));

// ───────────────────────────── scheduled escalation ─────────────────────────────
async function sweep(env: Env) {
  const t = now();
  const rows = (await env.DB.prepare(
    "SELECT * FROM staff WHERE active=1 AND last_sent_at IS NOT NULL AND overdue_flagged_at IS NULL AND (last_status IS NULL OR last_status NOT IN ('sos','help'))",
  ).all<StaffRow>()).results;
  const byOrg = new Map<number, StaffRow[]>();
  for (const s of rows) {
    if ((t - s.last_sent_at!) / 60000 > s.checkin_interval_min + GRACE_MIN) {
      await env.DB.prepare('UPDATE staff SET overdue_flagged_at=? WHERE id=?').bind(t, s.id).run();
      await logEvent(env, s.org_id, s.id, 'missed', `${s.name} missed a check-in (last heard ${hhmm(s.last_sent_at!)}, due every ${s.checkin_interval_min} min)`);
      byOrg.set(s.org_id, [...(byOrg.get(s.org_id) || []), s]);
    }
  }
  for (const [orgId, list] of byOrg) {
    const o = await env.DB.prepare('SELECT duty_phones FROM orgs WHERE id=?').bind(orgId).first<{ duty_phones: string }>();
    const phones = (o?.duty_phones || '').split(',').filter(Boolean);
    if (phones.length) await sendSms(env, phones, `VIGILENS: missed check-in — ${list.map((s) => `${s.name} (${s.base || '?'}, last ${hhmm(s.last_sent_at!)})`).join('; ')}`);
  }
  // Unacknowledged SOS and help requests climb the organisation's escalation matrix.
  await escalate(env);
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(t).run().catch(() => undefined);
}

// ───────────────────────────── entry points ─────────────────────────────
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(env) });
    const url = new URL(req.url);
    for (const [m, re, keys, h] of routes) {
      if (m !== req.method) continue;
      const match = url.pathname.match(re);
      if (!match) continue;
      const p: Record<string, string> = {};
      keys.forEach((k, i) => (p[k] = decodeURIComponent(match[i + 1])));
      try {
        await ensureSchema(env);
        return await h(req, env, p, url);
      } catch (e) {
        if (e instanceof HttpError) return json(env, { error: e.message }, e.status);
        console.error(e);
        return json(env, { error: 'Server error' }, 500);
      }
    }
    return json(env, { error: 'Not found' }, 404);
  },

  // Cloudflare Email Routing → this Worker. Garmin inReach and other satellite messengers can email HQ;
  // the packet the app generated is pasted or shared into the message and found anywhere in the body.
  async email(message: { raw: ReadableStream; from: string; setReject(r: string): void }, env: Env): Promise<void> {
    await ensureSchema(env);
    const raw = await new Response(message.raw).text();
    const results = await ingestText(env, raw.replace(/=\r?\n/g, ''), 'email');
    if (!results.length) message.setReject('No Vigilens packet found');
  },

  async scheduled(_c: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(ensureSchema(env).then(() => sweep(env)));
  },
};
