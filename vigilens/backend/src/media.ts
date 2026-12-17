import { Env, HttpError, now, StaffRow } from './lib';

/**
 * Photos, videos and voice notes attached to a field incident report. The report itself is a small encrypted code
 * that can travel by SMS, mesh or satellite; media cannot, so the phone keeps it and uploads it whenever it has
 * internet. Each file is matched to its report by the reporter, the report's sequence number and its time, so it
 * links up whichever arrives first. Files are stored in the database in chunks (no separate object store needed).
 */

export const MEDIA_LIMITS: Record<MediaKind, number> = { photo: 12e6, video: 60e6, audio: 20e6 };
const CHUNK = 900_000;
export type MediaKind = 'photo' | 'video' | 'audio';

export function kindOf(mime: string): MediaKind | null {
  if (/^image\/(jpeg|png|webp|heic|heif|gif)$/.test(mime)) return 'photo';
  if (/^video\/(mp4|webm|quicktime|3gpp|x-matroska)$/.test(mime)) return 'video';
  if (/^audio\/(webm|ogg|mpeg|mp4|aac|wav|x-m4a|3gpp|amr)$/.test(mime)) return 'audio';
  return null;
}

export interface MediaRow { id: number; org_id: number; staff_id: number; seq: number; occurred_at: number; kind: MediaKind; mime: string; name: string; size: number; created_at: number; incident_id: number | null; linked_at: number | null }

export async function saveMedia(env: Env, staff: StaffRow, seq: number, occurredAt: number, mime: string, name: string, data: ArrayBuffer): Promise<{ id: number; duplicate?: boolean; linked: boolean }> {
  // Reports carry their time to the minute; match on that.
  occurredAt = Math.floor(occurredAt / 60000) * 60000;
  const base = (mime || '').split(';')[0].trim().toLowerCase();
  const kind = kindOf(base);
  if (!kind) throw new HttpError(415, 'Only photos, videos and voice notes can be attached');
  if (!data.byteLength) throw new HttpError(400, 'Empty file');
  if (data.byteLength > MEDIA_LIMITS[kind]) throw new HttpError(413, `That ${kind} is too large (limit ${Math.round(MEDIA_LIMITS[kind] / 1e6)} MB)`);
  // The phone retries until it hears back: the same file for the same report is stored once.
  const ex = await env.DB.prepare('SELECT id, incident_id FROM field_media WHERE staff_id=? AND seq=? AND occurred_at=? AND name=? AND size=?')
    .bind(staff.id, seq, occurredAt, name, data.byteLength).first<{ id: number; incident_id: number | null }>();
  if (ex) return { id: ex.id, duplicate: true, linked: ex.incident_id != null };
  const inc = await env.DB.prepare('SELECT id FROM field_incidents WHERE staff_id=? AND seq=? AND occurred_at=?').bind(staff.id, seq, occurredAt).first<{ id: number }>();
  const t = now();
  const r = await env.DB.prepare(
    `INSERT INTO field_media (org_id, staff_id, seq, occurred_at, kind, mime, name, size, created_at, incident_id, linked_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
  ).bind(staff.org_id, staff.id, seq, occurredAt, kind, base, name.slice(0, 120), data.byteLength, t, inc?.id ?? null, inc ? t : null).first<{ id: number }>();
  const bytes = new Uint8Array(data);
  const stmts = [];
  for (let i = 0, n = 0; i < bytes.length; i += CHUNK, n++) {
    stmts.push(env.DB.prepare('INSERT INTO field_media_chunks (media_id, n, data) VALUES (?,?,?)').bind(r!.id, n, bytes.slice(i, i + CHUNK)));
  }
  for (let i = 0; i < stmts.length; i += 20) await env.DB.batch(stmts.slice(i, i + 20));
  return { id: r!.id, linked: !!inc };
}

/** A report just arrived: link any media the phone uploaded before it. */
export async function linkMedia(env: Env, staffId: number, seq: number, occurredAt: number, incidentId: number) {
  await env.DB.prepare('UPDATE field_media SET incident_id=?, linked_at=? WHERE staff_id=? AND seq=? AND occurred_at=? AND incident_id IS NULL')
    .bind(incidentId, now(), staffId, seq, occurredAt).run();
}

export async function mediaResponse(env: Env, m: MediaRow, origin: Record<string, string>): Promise<Response> {
  const parts = (await env.DB.prepare('SELECT data FROM field_media_chunks WHERE media_id=? ORDER BY n').bind(m.id).all<{ data: ArrayBuffer | number[] }>()).results;
  const out = new Uint8Array(m.size);
  let off = 0;
  for (const p of parts) {
    const b = p.data instanceof ArrayBuffer ? new Uint8Array(p.data) : Uint8Array.from(p.data as number[]);
    out.set(b.subarray(0, Math.min(b.length, out.length - off)), off);
    off += b.length;
  }
  return new Response(out, {
    headers: {
      ...origin, 'Content-Type': m.mime, 'Content-Length': String(m.size), 'Cache-Control': 'private, max-age=86400',
      'Content-Disposition': `inline; filename="${m.name.replace(/[^\w.\- ]/g, '_') || 'media'}"`,
    },
  });
}

export function publicMedia(m: Pick<MediaRow, 'id' | 'kind' | 'mime' | 'name' | 'size' | 'created_at'>) {
  return { id: m.id, kind: m.kind, mime: m.mime, name: m.name, size: m.size, createdAt: m.created_at };
}

export async function deleteMedia(env: Env, id: number) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM field_media_chunks WHERE media_id=?').bind(id),
    env.DB.prepare('DELETE FROM field_media WHERE id=?').bind(id),
  ]);
}
