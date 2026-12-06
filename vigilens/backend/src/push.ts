import { buildPushPayload, type PushSubscription } from '@block65/webcrypto-web-push';
import type { Env } from './lib';

/**
 * Web Push to field phones: an HQ alert, roll call or SOS acknowledgement reaches the phone as a notification that
 * stays on screen until it is tapped, even when Vigilens is closed and the phone is locked. It needs the phone to
 * have internet at that moment; without it, the same message goes by SMS, satellite and mesh as before.
 * The signing key pair is made on first use and kept in the database: nothing to set up.
 */

const b64url = (u: Uint8Array) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

let cached: { publicKey: string; privateKey: string } | null = null;

export async function getVapid(env: Env): Promise<{ publicKey: string; privateKey: string }> {
  if (cached) return cached;
  let row = await env.DB.prepare('SELECT public_key, private_key FROM push_vapid WHERE id = 1').first<{ public_key: string; private_key: string }>();
  if (!row) {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
    const raw = new Uint8Array(65);
    raw[0] = 4;
    raw.set(unb64url(jwk.x!), 1);
    raw.set(unb64url(jwk.y!), 33);
    await env.DB.prepare('INSERT OR IGNORE INTO push_vapid (id, public_key, private_key, created_at) VALUES (1, ?, ?, ?)').bind(b64url(raw), jwk.d!, Date.now()).run();
    row = await env.DB.prepare('SELECT public_key, private_key FROM push_vapid WHERE id = 1').first<{ public_key: string; private_key: string }>();
  }
  cached = { publicKey: row!.public_key, privateKey: row!.private_key };
  return cached;
}

export function cleanSubscription(raw: unknown): string | null {
  const s = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!s || typeof s.endpoint !== 'string' || !s.endpoint.startsWith('https://') || s.endpoint.length > 1000) return null;
  if (typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return null;
  return JSON.stringify({ endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } });
}

export type PushData = { title: string; body: string; kind: string; id: number; at: number };

/** Push to each of these staff members' phones that turned alerts on. Never throws; drops subscriptions that are gone. */
export async function pushToStaff(env: Env, staffIds: number[], data: PushData): Promise<number> {
  if (!staffIds.length) return 0;
  const rows = (await env.DB.prepare(`SELECT staff_id, sub FROM push_subs WHERE staff_id IN (${staffIds.map(() => '?').join(',')})`)
    .bind(...staffIds).all<{ staff_id: number; sub: string }>()).results;
  if (!rows.length) return 0;
  const vapid = await getVapid(env);
  let sent = 0;
  await Promise.all(rows.map(async (r) => {
    try {
      const sub = JSON.parse(r.sub) as PushSubscription;
      const payload = await buildPushPayload({ data, options: { ttl: 24 * 3600, urgency: 'high', topic: `vg-${data.kind}` } }, sub, { subject: 'mailto:info@afrilensconsulting.com', ...vapid });
      const res = await fetch(sub.endpoint, payload);
      if (res.ok) sent++;
      else if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE staff_id=?').bind(r.staff_id).run();
    } catch { /* one phone failing must not stop the others */ }
  }));
  return sent;
}
