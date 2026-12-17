import type { Env } from "../bindings";
import { newId } from "../ids";
import { vigilensConfigured, vigilensFetch } from "./dutyOfCare";

/**
 * Photos, videos and voice notes on incident reports: uploaded with a manual entry or later on an incident, and
 * carried in from Vigilens field reports. Each file belongs to an owner — "inc:<incident id>" or "stg:<review row
 * id>" — and a reviewed row keeps its files when it is pushed into the incident database (the incident's raw row
 * names its staging id). Files are kept in the database in chunks; Vigilens files stay in Vigilens and are fetched
 * from it when opened.
 */

export type MediaKind = "photo" | "video" | "audio";
export const MEDIA_LIMITS: Record<MediaKind, number> = { photo: 15e6, video: 80e6, audio: 25e6 };
const CHUNK = 900_000;

export function mediaKind(mime: string): MediaKind | null {
  const m = (mime || "").split(";")[0].trim().toLowerCase();
  if (/^image\/(jpeg|png|webp|heic|heif|gif)$/.test(m)) return "photo";
  if (/^video\/(mp4|webm|quicktime|3gpp|x-matroska)$/.test(m)) return "video";
  if (/^audio\/(webm|ogg|mpeg|mp4|aac|wav|x-wav|x-m4a|m4a|3gpp|amr)$/.test(m)) return "audio";
  return null;
}

export interface MediaRow { id: string; owner: string; kind: MediaKind; mime: string; name: string; size: number; caption: string | null; remote: string | null; created_by: string | null; created_at: string }

const ready = new WeakSet<D1Database>();
export async function ensureMediaTables(env: Env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS incident_media (id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, mime TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
      size INTEGER NOT NULL, caption TEXT, remote TEXT UNIQUE, created_by TEXT, created_at TEXT NOT NULL)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_incident_media_owner ON incident_media (owner)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS incident_media_chunks (media_id TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (media_id, n))`),
  ]);
  ready.add(env.DB);
}

export async function saveMedia(env: Env, owner: string, mime: string, name: string, data: ArrayBuffer, by: string | null, caption?: string | null): Promise<MediaRow> {
  await ensureMediaTables(env);
  const base = (mime || "").split(";")[0].trim().toLowerCase();
  const kind = mediaKind(base);
  if (!kind) throw Object.assign(new Error("Only photos, videos and voice notes can be attached"), { status: 415 });
  if (!data.byteLength) throw Object.assign(new Error("Empty file"), { status: 400 });
  if (data.byteLength > MEDIA_LIMITS[kind]) throw Object.assign(new Error(`That ${kind} is too large (limit ${Math.round(MEDIA_LIMITS[kind] / 1e6)} MB)`), { status: 413 });
  const row: MediaRow = { id: newId(), owner, kind, mime: base, name: (name || kind).slice(0, 120), size: data.byteLength, caption: caption?.slice(0, 300) || null, remote: null, created_by: by, created_at: new Date().toISOString() };
  const bytes = new Uint8Array(data);
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0, n = 0; i < bytes.length; i += CHUNK, n++) stmts.push(env.DB.prepare(`INSERT INTO incident_media_chunks (media_id, n, data) VALUES (?,?,?)`).bind(row.id, n, bytes.slice(i, i + CHUNK)));
  for (let i = 0; i < stmts.length; i += 20) await env.DB.batch(stmts.slice(i, i + 20));
  // The row goes in last, so a half-written file is never listed.
  await env.DB.prepare(`INSERT INTO incident_media (id, owner, kind, mime, name, size, caption, remote, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(row.id, row.owner, row.kind, row.mime, row.name, row.size, row.caption, null, by, row.created_at).run();
  return row;
}

/** A file that lives in Vigilens, listed here against its review row. Idempotent. */
export async function addRemoteMedia(env: Env, owner: string, remote: string, m: { kind: string; mime: string; name: string; size: number }) {
  await ensureMediaTables(env);
  await env.DB.prepare(`INSERT OR IGNORE INTO incident_media (id, owner, kind, mime, name, size, caption, remote, created_by, created_at) VALUES (?,?,?,?,?,?,NULL,?,NULL,?)`)
    .bind(newId(), owner, m.kind, m.mime, m.name || m.kind, m.size, remote, new Date().toISOString()).run();
}

export async function listMedia(env: Env, owners: string[]): Promise<MediaRow[]> {
  await ensureMediaTables(env);
  const o = owners.filter(Boolean);
  if (!o.length) return [];
  return (await env.DB.prepare(`SELECT * FROM incident_media WHERE owner IN (${o.map(() => "?").join(",")}) ORDER BY created_at`).bind(...o).all<MediaRow>()).results;
}

export async function getMedia(env: Env, id: string): Promise<MediaRow | null> {
  await ensureMediaTables(env);
  return env.DB.prepare(`SELECT * FROM incident_media WHERE id = ?`).bind(id).first<MediaRow>();
}

export async function mediaBody(env: Env, m: MediaRow): Promise<Response> {
  const headers = {
    "Content-Type": m.mime, "Cache-Control": "private, max-age=86400",
    "Content-Disposition": `inline; filename="${m.name.replace(/[^\w.\- ]/g, "_") || "media"}"`,
  };
  if (m.remote?.startsWith("vg:")) {
    if (!vigilensConfigured(env)) return new Response("Vigilens is not connected", { status: 503 });
    const r = await vigilensFetch(env, `/api/lens/media/${encodeURIComponent(m.remote.slice(3))}`);
    if (!r.ok) return new Response("Not found", { status: 404 });
    return new Response(r.body, { headers });
  }
  const parts = (await env.DB.prepare(`SELECT data FROM incident_media_chunks WHERE media_id = ? ORDER BY n`).bind(m.id).all<{ data: ArrayBuffer | number[] }>()).results;
  const out = new Uint8Array(m.size);
  let off = 0;
  for (const p of parts) {
    const b = p.data instanceof ArrayBuffer ? new Uint8Array(p.data) : Uint8Array.from(p.data as number[]);
    out.set(b.subarray(0, Math.min(b.length, out.length - off)), off);
    off += b.length;
  }
  return new Response(out, { headers: { ...headers, "Content-Length": String(m.size) } });
}

export async function deleteMedia(env: Env, id: string) {
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM incident_media_chunks WHERE media_id = ?`).bind(id),
    env.DB.prepare(`DELETE FROM incident_media WHERE id = ?`).bind(id),
  ]);
}

/** The owners whose files an incident shows: its own, and those of the review row it came from. */
export function incidentOwners(incidentId: string, rawRow: unknown): string[] {
  let raw: Record<string, unknown> = {};
  try { raw = typeof rawRow === "string" ? JSON.parse(rawRow || "{}") : (rawRow as Record<string, unknown>) || {}; } catch { /* keep {} */ }
  const stg = typeof raw.staging_id === "string" ? raw.staging_id : null;
  return [`inc:${incidentId}`, ...(stg ? [`stg:${stg}`] : [])];
}
