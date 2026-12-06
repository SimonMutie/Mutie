// Vigilens packet codec — shared by the field app (browser) and the backend (Cloudflare Worker).
//
// One status message = 21 bytes, written as 32 ASCII characters: "VG1." + base64url(21 bytes).
// Short enough for one SMS, one Meshtastic text, one Iridium SBD message or a satellite-messenger email.
//
// Layout
//   [0]      version (high 4 bits) | type (low 4 bits)          clear
//   [1..2]   device id, uint16 big-endian                        clear
//   [3..4]   sequence number, uint16 big-endian                  clear
//   [5..16]  AES-128-CTR encrypted body:                         encrypted
//              lat  int32  (degrees * 1e5, or NO_FIX)
//              lon  int32  (degrees * 1e5, or NO_FIX)
//              time uint32 (minutes since Unix epoch, when the user pressed the button)
//   [17..20] first 4 bytes of HMAC-SHA256 over bytes 0..16      authenticity + integrity
//
// Keys are derived with HKDF from a 32-byte per-device secret issued at enrollment.
// The CTR counter block is unique per (device, seq, type), so seq numbers must never repeat for a device.

export const VERSION = 1;
export const PREFIX = 'VG1.';
export const NO_FIX = 0x7fffffff;
export const PACKET_BYTES = 21;
export const PACKET_RE = /VG1\.[A-Za-z0-9_-]{28}/g;

export const TYPES = { ok: 1, help: 2, sos: 3, cancel: 4, ping: 5 } as const;
export type MsgType = keyof typeof TYPES;
const TYPE_BY_CODE: Record<number, MsgType> = Object.fromEntries(
  Object.entries(TYPES).map(([k, v]) => [v, k as MsgType]),
);

export interface Status {
  type: MsgType;
  deviceId: number;
  seq: number;
  lat: number | null;
  lon: number | null;
  sentAt: number; // ms since epoch, minute precision
}

const subtle = crypto.subtle;
// Typed-array to BufferSource without TS 5.7+ ArrayBufferLike friction.
const bs = (x: Uint8Array) => x as unknown as BufferSource;
const enc = new TextEncoder();

export function b64urlEncode(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64urlDecode(text: string): Uint8Array {
  const pad = text.length % 4 ? '='.repeat(4 - (text.length % 4)) : '';
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
export function randomSecret(): string {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
}

interface Keys { enc: CryptoKey; mac: CryptoKey }
const keyCache = new Map<string, Promise<Keys>>();

export function deriveKeys(secretB64: string): Promise<Keys> {
  let k = keyCache.get(secretB64);
  if (!k) {
    k = (async () => {
      const base = await subtle.importKey('raw', bs(b64urlDecode(secretB64)), 'HKDF', false, ['deriveKey']);
      const params = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: bs(enc.encode('vigilens')), info: bs(enc.encode(info)) });
      const encKey = await subtle.deriveKey(params('enc'), base, { name: 'AES-CTR', length: 128 }, false, ['encrypt', 'decrypt']);
      const macKey = await subtle.deriveKey(params('mac'), base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
      return { enc: encKey, mac: macKey };
    })();
    keyCache.set(secretB64, k);
  }
  return k;
}

function counter(header: Uint8Array): Uint8Array {
  const c = new Uint8Array(16);
  c.set(header.subarray(0, 5)); // version|type, device, seq
  return c;
}

/** Read the clear header without a key, so the server can look up the device. */
export function peekHeader(text: string): { version: number; type: MsgType | undefined; deviceId: number; seq: number } | null {
  const m = text.match(/VG1\.([A-Za-z0-9_-]{28})/);
  if (!m) return null;
  const b = b64urlDecode(m[1]);
  if (b.length !== PACKET_BYTES) return null;
  const v = new DataView(b.buffer);
  return { version: b[0] >> 4, type: TYPE_BY_CODE[b[0] & 15], deviceId: v.getUint16(1), seq: v.getUint16(3) };
}

export async function encodeStatus(s: Status, secretB64: string): Promise<string> {
  const keys = await deriveKeys(secretB64);
  const b = new Uint8Array(PACKET_BYTES);
  const v = new DataView(b.buffer);
  b[0] = (VERSION << 4) | TYPES[s.type];
  v.setUint16(1, s.deviceId);
  v.setUint16(3, s.seq & 0xffff);
  const body = new Uint8Array(12);
  const bv = new DataView(body.buffer);
  bv.setInt32(0, s.lat == null ? NO_FIX : Math.round(s.lat * 1e5));
  bv.setInt32(4, s.lon == null ? NO_FIX : Math.round(s.lon * 1e5));
  bv.setUint32(8, Math.floor(s.sentAt / 60000));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-CTR', counter: bs(counter(b)), length: 64 }, keys.enc, bs(body)));
  b.set(ct, 5);
  const mac = new Uint8Array(await subtle.sign('HMAC', keys.mac, bs(b.subarray(0, 17))));
  b.set(mac.subarray(0, 4), 17);
  return PREFIX + b64urlEncode(b);
}

export async function decodeStatus(text: string, secretB64: string): Promise<Status> {
  const m = text.match(/VG1\.([A-Za-z0-9_-]{28})/);
  if (!m) throw new Error('not a Vigilens packet');
  const b = b64urlDecode(m[1]);
  if (b.length !== PACKET_BYTES) throw new Error('bad length');
  if (b[0] >> 4 !== VERSION) throw new Error('unsupported version');
  const keys = await deriveKeys(secretB64);
  const mac = new Uint8Array(await subtle.sign('HMAC', keys.mac, bs(b.subarray(0, 17))));
  let diff = 0;
  for (let i = 0; i < 4; i++) diff |= mac[i] ^ b[17 + i];
  if (diff) throw new Error('authentication failed');
  const type = TYPE_BY_CODE[b[0] & 15];
  if (!type) throw new Error('unknown type');
  const body = new Uint8Array(await subtle.decrypt({ name: 'AES-CTR', counter: bs(counter(b)), length: 64 }, keys.enc, bs(b.subarray(5, 17))));
  const v = new DataView(b.buffer), bv = new DataView(body.buffer);
  const lat = bv.getInt32(0), lon = bv.getInt32(4);
  return {
    type,
    deviceId: v.getUint16(1),
    seq: v.getUint16(3),
    lat: lat === NO_FIX ? null : lat / 1e5,
    lon: lon === NO_FIX ? null : lon / 1e5,
    sentAt: bv.getUint32(8) * 60000,
  };
}

// ───────────── Team board notes ─────────────
// A note anyone in an organisation can post and everyone in it can read: "VGB." + base64url(bytes).
//   [0]      0xB1 (board, version 1)                       clear
//   [1..2]   organisation id                               clear
//   [3..4]   author device id (0 = HQ console)             clear
//   [5..6]   author sequence / note number                 clear
//   [7..10]  minutes since epoch                           clear
//   [11..n]  AES-128-CTR( author name + "\n" + text )      encrypted with the organisation's board key
//   [n..n+3] first 4 bytes of HMAC-SHA256 over everything before it
// At most 140 bytes of name + text, so a note fits one Meshtastic message, one Iridium SBD message, or two SMS.

export const NOTE_PREFIX = 'VGB.';
export const NOTE_RE = /VGB\.[A-Za-z0-9_-]{20,260}/g;
export const NOTE_MAX_BYTES = 140;

export interface Note { orgId: number; deviceId: number; seq: number; sentAt: number; author: string; text: string }

export function noteBytes(author: string, text: string): number {
  return enc.encode(author.slice(0, 24) + '\n' + text).length;
}

function noteCounter(b: Uint8Array): Uint8Array {
  const c = new Uint8Array(16);
  c.set(b.subarray(0, 11));
  return c;
}

export function peekNote(text: string): { orgId: number; deviceId: number; seq: number; sentAt: number } | null {
  const m = text.match(/VGB\.([A-Za-z0-9_-]{20,260})/);
  if (!m) return null;
  const b = b64urlDecode(m[1]);
  if (b.length < 16 || b[0] !== 0xb1) return null;
  const v = new DataView(b.buffer);
  return { orgId: v.getUint16(1), deviceId: v.getUint16(3), seq: v.getUint16(5), sentAt: v.getUint32(7) * 60000 };
}

export async function encodeNote(n: Omit<Note, 'orgId'> & { orgId: number }, orgKeyB64: string): Promise<string> {
  const body = enc.encode(n.author.slice(0, 24) + '\n' + n.text);
  if (body.length > NOTE_MAX_BYTES) throw new Error(`Note too long (${body.length} of ${NOTE_MAX_BYTES} bytes)`);
  const keys = await deriveKeys(orgKeyB64);
  const b = new Uint8Array(11 + body.length + 4);
  const v = new DataView(b.buffer);
  b[0] = 0xb1;
  v.setUint16(1, n.orgId);
  v.setUint16(3, n.deviceId);
  v.setUint16(5, n.seq & 0xffff);
  v.setUint32(7, Math.floor(n.sentAt / 60000));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-CTR', counter: bs(noteCounter(b)), length: 64 }, keys.enc, bs(body)));
  b.set(ct, 11);
  const mac = new Uint8Array(await subtle.sign('HMAC', keys.mac, bs(b.subarray(0, 11 + body.length))));
  b.set(mac.subarray(0, 4), 11 + body.length);
  return NOTE_PREFIX + b64urlEncode(b);
}

export async function decodeNote(text: string, orgKeyB64: string): Promise<Note> {
  const m = text.match(/VGB\.([A-Za-z0-9_-]{20,260})/);
  if (!m) throw new Error('not a board note');
  const b = b64urlDecode(m[1]);
  if (b.length < 16 || b[0] !== 0xb1) throw new Error('not a board note');
  const keys = await deriveKeys(orgKeyB64);
  const end = b.length - 4;
  const mac = new Uint8Array(await subtle.sign('HMAC', keys.mac, bs(b.subarray(0, end))));
  let diff = 0;
  for (let i = 0; i < 4; i++) diff |= mac[i] ^ b[end + i];
  if (diff) throw new Error('authentication failed');
  const pt = new Uint8Array(await subtle.decrypt({ name: 'AES-CTR', counter: bs(noteCounter(b)), length: 64 }, keys.enc, bs(b.subarray(11, end))));
  const s = new TextDecoder().decode(pt);
  const i = s.indexOf('\n');
  const v = new DataView(b.buffer);
  return { orgId: v.getUint16(1), deviceId: v.getUint16(3), seq: v.getUint16(5), sentAt: v.getUint32(7) * 60000, author: i < 0 ? '' : s.slice(0, i), text: i < 0 ? s : s.slice(i + 1) };
}

// ───────────── Field incident reports ─────────────
// An incident seen in the field, coded in The Lens's codebook, sent by any channel: "VGI." + base64url(bytes).
//   [0]      0xC1 (incident, version 1)                    clear
//   [1..2]   reporter device id                            clear
//   [3..4]   sequence number (shared with status packets)  clear
//   [5..8]   minutes since epoch: when it happened         clear
//   [9..n]   AES-128-CTR( lat int32, lon int32, "tactic|actor|killed|injured|kidnapped|details" )  device key
//   [n..n+3] first 4 bytes of HMAC-SHA256 over everything before it
// The text part is at most 140 bytes, so a report fits one mesh message, one Iridium SBD message or two SMS.

export const INCIDENT_PREFIX = 'VGI.';
export const INCIDENT_RE = /VGI\.[A-Za-z0-9_-]{28,260}/g;
export const INCIDENT_MAX_BYTES = 140;

export interface FieldIncident {
  deviceId: number; seq: number; occurredAt: number; lat: number | null; lon: number | null;
  tactic: string; actor: string; killed: number | null; injured: number | null; kidnapped: number | null; details: string;
}

const clean = (s: string) => s.replace(/[|\n\r]/g, ' ').trim();
const num = (n: number | null) => (n == null || !Number.isFinite(n) ? '' : String(Math.max(0, Math.min(99999, Math.round(n)))));

export function incidentText(i: Pick<FieldIncident, 'tactic' | 'actor' | 'killed' | 'injured' | 'kidnapped' | 'details'>): string {
  return [clean(i.tactic), clean(i.actor).slice(0, 30), num(i.killed), num(i.injured), num(i.kidnapped), clean(i.details)].join('|');
}
export function incidentBytes(i: Pick<FieldIncident, 'tactic' | 'actor' | 'killed' | 'injured' | 'kidnapped' | 'details'>): number {
  return enc.encode(incidentText(i)).length;
}

function incCounter(b: Uint8Array): Uint8Array {
  const c = new Uint8Array(16);
  c.set(b.subarray(0, 9));
  c[15] = 0xc1;
  return c;
}

export function peekIncident(text: string): { deviceId: number; seq: number; occurredAt: number } | null {
  const m = text.match(/VGI\.([A-Za-z0-9_-]{28,260})/);
  if (!m) return null;
  const b = b64urlDecode(m[1]);
  if (b.length < 21 || b[0] !== 0xc1) return null;
  const v = new DataView(b.buffer);
  return { deviceId: v.getUint16(1), seq: v.getUint16(3), occurredAt: v.getUint32(5) * 60000 };
}

export async function encodeIncident(i: FieldIncident, secretB64: string): Promise<string> {
  const text = enc.encode(incidentText(i));
  if (text.length > INCIDENT_MAX_BYTES) throw new Error(`Report too long (${text.length} of ${INCIDENT_MAX_BYTES} bytes)`);
  const keys = await deriveKeys(secretB64);
  const body = new Uint8Array(8 + text.length);
  const bv = new DataView(body.buffer);
  bv.setInt32(0, i.lat == null ? NO_FIX : Math.round(i.lat * 1e5));
  bv.setInt32(4, i.lon == null ? NO_FIX : Math.round(i.lon * 1e5));
  body.set(text, 8);
  const b = new Uint8Array(9 + body.length + 4);
  const v = new DataView(b.buffer);
  b[0] = 0xc1;
  v.setUint16(1, i.deviceId);
  v.setUint16(3, i.seq & 0xffff);
  v.setUint32(5, Math.floor(i.occurredAt / 60000));
  b.set(new Uint8Array(await subtle.encrypt({ name: 'AES-CTR', counter: bs(incCounter(b)), length: 64 }, keys.enc, bs(body))), 9);
  const end = 9 + body.length;
  b.set(new Uint8Array(await subtle.sign('HMAC', keys.mac, bs(b.subarray(0, end)))).subarray(0, 4), end);
  return INCIDENT_PREFIX + b64urlEncode(b);
}

export async function decodeIncident(text: string, secretB64: string): Promise<FieldIncident> {
  const m = text.match(/VGI\.([A-Za-z0-9_-]{28,260})/);
  if (!m) throw new Error('not an incident report');
  const b = b64urlDecode(m[1]);
  if (b.length < 21 || b[0] !== 0xc1) throw new Error('not an incident report');
  const keys = await deriveKeys(secretB64);
  const end = b.length - 4;
  const mac = new Uint8Array(await subtle.sign('HMAC', keys.mac, bs(b.subarray(0, end))));
  let diff = 0;
  for (let i = 0; i < 4; i++) diff |= mac[i] ^ b[end + i];
  if (diff) throw new Error('authentication failed');
  const body = new Uint8Array(await subtle.decrypt({ name: 'AES-CTR', counter: bs(incCounter(b)), length: 64 }, keys.enc, bs(b.subarray(9, end))));
  const bv = new DataView(body.buffer), v = new DataView(b.buffer);
  const lat = bv.getInt32(0), lon = bv.getInt32(4);
  const [tactic = '', actor = '', killed = '', injured = '', kidnapped = '', ...rest] = new TextDecoder().decode(body.subarray(8)).split('|');
  const n = (s: string) => (s === '' ? null : Number(s));
  return {
    deviceId: v.getUint16(1), seq: v.getUint16(3), occurredAt: v.getUint32(5) * 60000,
    lat: lat === NO_FIX ? null : lat / 1e5, lon: lon === NO_FIX ? null : lon / 1e5,
    tactic, actor, killed: n(killed), injured: n(injured), kidnapped: n(kidnapped), details: rest.join('|'),
  };
}

export const TYPE_LABEL: Record<MsgType, string> = {
  ok: 'Safe', help: 'Needs help', sos: 'SOS', cancel: 'SOS cancelled', ping: 'Location update',
};
