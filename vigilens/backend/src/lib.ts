export interface Env {
  DB: D1Database;
  // Africa's Talking (SMS in and out)
  AT_USERNAME?: string;
  AT_API_KEY?: string;
  AT_SENDER?: string;          // shortcode or alphanumeric sender id
  AT_SANDBOX?: string;         // "1" to use the sandbox API
  // RockBLOCK (Iridium SBD in and out)
  ROCKBLOCK_USER?: string;
  ROCKBLOCK_PASS?: string;
  // Shared secrets
  INGEST_KEY: string;          // ?key= on SMS / Iridium webhooks
  GATEWAY_TOKEN: string;       // Bearer token for mesh gateways
  LENS_LINK_KEY: string;       // shared with The Lens: only The Lens may call the duty officer (/api/ops) and /api/lens routes
  // Shown to field devices so they know where to send fallbacks
  SMS_NUMBER?: string;         // number/shortcode that receives Vigilens SMS
  INGEST_EMAIL?: string;       // address routed to this Worker's email handler
  GATEWAY_IMEIS?: string;      // comma-separated RockBLOCK IMEIs of satellite-only mesh gateways (they get alerts and board notes)
  ALLOWED_ORIGIN?: string;
}

export type Json = Record<string, unknown>;

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const now = () => Date.now();

export function cors(env: Env): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

export function json(env: Env, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(env) },
  });
}

export async function body<T = Json>(req: Request): Promise<T> {
  const ct = req.headers.get('Content-Type') || '';
  if (ct.includes('application/json')) {
    try { return (await req.json()) as T; } catch { throw new HttpError(400, 'Invalid JSON'); }
  }
  if (ct.includes('form')) {
    const f = await req.formData();
    const o: Json = {};
    f.forEach((v, k) => { o[k] = typeof v === 'string' ? v : ''; });
    return o as T;
  }
  return {} as T;
}

export function str(v: unknown, max = 2000): string {
  return (v == null ? '' : String(v)).trim().slice(0, max);
}

export function bearer(req: Request): string {
  const h = req.headers.get('Authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

export function token(bytes = 24): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function enrollCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const c = [...b].map((x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
  return c.slice(0, 4) + '-' + c.slice(4);
}

export function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function hashPassword(pw: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltHex || token(16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256);
  return { hash: [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, '0')).join(''), salt };
}

/** Normalise Kenyan numbers to E.164: 0712 345678 -> +254712345678 */
export function normPhone(p: string): string {
  let s = p.replace(/[^\d+]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^0[17]\d{8}$/.test(s)) s = '+254' + s.slice(1);
  if (/^254\d{9}$/.test(s)) s = '+' + s;
  return s;
}

export interface StaffRow {
  id: number; org_id: number; name: string; role: string; phone: string; sat_imei: string; base: string; kit: string;
  checkin_interval_min: number; active: number; device_id: number | null; device_secret: string | null;
  device_token: string | null; enroll_code: string | null; last_seq: number | null; last_status: string | null;
  last_contact_at: number | null; last_sent_at: number | null; last_lat: number | null; last_lon: number | null;
  last_channel: string | null; sos_acked_at: number | null; overdue_flagged_at: number | null; created_at: number;
}

export type Computed = 'sos' | 'help' | 'missed' | 'overdue' | 'ok' | 'awaiting' | 'not_enrolled' | 'inactive';

/** Grace period after a check-in falls due before it counts as missed. */
export const GRACE_MIN = 60;

export function computeStatus(s: StaffRow, t = now()): Computed {
  if (!s.active) return 'inactive';
  if (s.last_status === 'sos') return 'sos';
  if (s.last_status === 'help') return 'help';
  if (!s.device_id && !s.last_sent_at) return 'not_enrolled';
  if (!s.last_sent_at) return 'awaiting';
  const age = (t - s.last_sent_at) / 60000;
  if (age > s.checkin_interval_min + GRACE_MIN) return 'missed';
  if (age > s.checkin_interval_min) return 'overdue';
  return 'ok';
}

export async function logEvent(env: Env, orgId: number, staffId: number | null, kind: string, detail: string) {
  await env.DB.prepare('INSERT INTO events (org_id, staff_id, kind, detail, created_at) VALUES (?,?,?,?,?)')
    .bind(orgId, staffId, kind, detail, now()).run();
}

export function hhmm(ms: number): string {
  // East Africa Time (UTC+3), no DST
  const d = new Date(ms + 3 * 3600_000);
  return d.toISOString().slice(11, 16);
}
