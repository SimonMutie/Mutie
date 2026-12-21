import type { Env } from "../bindings";
import { all, run } from "../db";
import { getXSettings } from "./xSearch";
import { finalizeRow, type ReviewRow } from "./reviewCollector";

/**
 * Deleted X posts (Dec 2026). X requires that a post deleted or made private on X is taken out of The Lens. Once
 * a day the X posts The Lens still uses are looked up by id: those in the incident review (pending or approved,
 * the last 90 days) and in the article pool (the last 14 days). A post X no longer returns is removed: its text
 * leaves the article pool, and it is taken off the sources of every review row that cites it (a pending row left
 * with no source is set aside). Each post is looked up at most once a day, and the run reads at most `limit` posts
 * (each lookup is a paid X read, counted against the X daily limit in Settings).
 */

const ID_RE = /(?:x|twitter)\.com\/[^/\s"]+\/status(?:es)?\/(\d{5,25})/gi;

async function ensure(env: Env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS x_post_checks (id TEXT PRIMARY KEY, checked_at TEXT NOT NULL, gone INTEGER NOT NULL DEFAULT 0)`).run();
}

/** The ids of X posts in a piece of text (a URL, a row's JSON). */
export function xPostIds(text: string | null | undefined): string[] {
  return [...new Set([...(text ?? "").matchAll(ID_RE)].map((m) => m[1]))];
}

/** Which of `ids` X no longer returns (deleted, protected or suspended). null when X could not be asked. */
async function goneIds(token: string, ids: string[]): Promise<{ gone: string[]; reads: number } | null> {
  const params = new URLSearchParams({ ids: ids.join(","), "tweet.fields": "id" });
  const res = await fetch(`https://api.x.com/2/tweets?${params}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { data?: { id: string }[] } | null;
  if (!body) return null;
  const present = new Set((body.data ?? []).map((t) => t.id));
  return { gone: ids.filter((id) => !present.has(id)), reads: present.size };
}

/** Removes deleted posts' content. Returns how many posts were checked and how many were gone. */
export async function checkDeletedXPosts(env: Env, limit = 300): Promise<{ checked: number; gone: number } | null> {
  const s = await getXSettings(env);
  if (!s.token) return null;
  await ensure(env);
  const now = new Date();
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const staged = await all<{ id: string; status: string; source_url: string | null; row_json: string }>(
    env.DB,
    `SELECT id, status, source_url, row_json FROM incident_staging WHERE status IN ('pending','approved') AND created_at >= ? AND (instr(row_json, 'x.com/') > 0 OR instr(row_json, 'twitter.com/') > 0 OR instr(coalesce(source_url,''), 'x.com/') > 0)`,
    [new Date(now.getTime() - 90 * 86_400_000).toISOString()]
  ).catch(() => []);
  const articles = await all<{ url: string }>(
    env.DB,
    `SELECT url FROM escalation_articles WHERE domain IN ('x.com','twitter.com') AND processed_at >= ? AND title IS NOT NULL`,
    [new Date(now.getTime() - 14 * 86_400_000).toISOString()]
  ).catch(() => []);
  const ids = new Set<string>();
  for (const r of staged) for (const id of xPostIds(`${r.source_url ?? ""} ${r.row_json}`)) ids.add(id);
  for (const a of articles) for (const id of xPostIds(a.url)) ids.add(id);
  if (!ids.size) return { checked: 0, gone: 0 };
  const recent = new Set((await all<{ id: string }>(env.DB, `SELECT id FROM x_post_checks WHERE checked_at >= ? OR gone = 1`, [dayAgo])).map((r) => r.id));
  const room = Math.max(0, Math.min(limit, s.dailyLimit - s.usedToday));
  const due = [...ids].filter((id) => !recent.has(id)).slice(0, room);
  const gone = new Set<string>();
  let checked = 0;
  for (let i = 0; i < due.length; i += 100) {
    const batch = due.slice(i, i + 100);
    const r = await goneIds(s.token, batch);
    if (!r) break;
    checked += batch.length;
    r.gone.forEach((id) => gone.add(id));
    await run(env.DB, `INSERT INTO x_usage (day, reads, searches) VALUES (?, ?, 0) ON CONFLICT(day) DO UPDATE SET reads = reads + excluded.reads`, [now.toISOString().slice(0, 10), r.reads]);
    for (const id of batch) await run(env.DB, `INSERT INTO x_post_checks (id, checked_at, gone) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET checked_at = excluded.checked_at, gone = excluded.gone`, [id, now.toISOString(), r.gone.includes(id) ? 1 : 0]);
  }
  if (!gone.size) return { checked, gone: 0 };
  // Out of the article pool.
  for (const a of articles) if (xPostIds(a.url).some((id) => gone.has(id))) await run(env.DB, `UPDATE escalation_articles SET title = NULL, text_basis = NULL WHERE url = ?`, [a.url]);
  // Off the review rows that cite them.
  for (const r of staged) {
    const hit = xPostIds(`${r.source_url ?? ""} ${r.row_json}`).filter((id) => gone.has(id));
    if (!hit.length) continue;
    const row = JSON.parse(r.row_json) as ReviewRow & Record<string, unknown>;
    const isGone = (url: string | null | undefined) => xPostIds(url).some((id) => gone.has(id));
    const sources = (row._sources ?? []).filter((x) => !isGone(x.url));
    const next = finalizeRow({ ...row, _sources: sources }) as unknown as Record<string, unknown>;
    const sourceGone = isGone(r.source_url);
    const setAside = r.status === "pending" && !sources.length;
    await run(
      env.DB,
      `UPDATE incident_staging SET row_json = ?, source_url = CASE WHEN ? THEN NULL ELSE source_url END, source_title = CASE WHEN ? THEN NULL ELSE source_title END, quote = CASE WHEN ? THEN NULL ELSE quote END, status = CASE WHEN ? THEN 'rejected' ELSE status END WHERE id = ?`,
      [JSON.stringify(next), sourceGone ? 1 : 0, sourceGone ? 1 : 0, sourceGone ? 1 : 0, setAside ? 1 : 0, r.id]
    );
  }
  return { checked, gone: gone.size };
}
