import type { Env } from "../bindings";
import { all, run } from "../db";
import { isExpectedAccount } from "../data/xSecurityAccounts";
import { newestPostId, searchXNew, XSearchError, type XPost } from "./xSearch";

/**
 * Reading the followed X accounts, and keeping track of each one (Dec 2026).
 *
 * Accounts are read several to a search, so one renamed or deleted account could stop the rest: when X refuses a
 * search, it is split until the account at fault is found; that one is left out for a week and named under Settings,
 * and the others are read as usual. What each account last posted is noted from the posts already paid for, so an
 * account that has gone quiet shows without spending a read on looking.
 */

const RETRY_REJECTED_MS = 7 * 86_400_000;
const QUIET_MS = 7 * 86_400_000;

async function ensure(db: D1Database) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS x_accounts (handle TEXT PRIMARY KEY, name TEXT, posts INTEGER NOT NULL DEFAULT 0, last_post_at TEXT, first_seen_at TEXT, rejected_at TEXT, reason TEXT)`
    )
    .run();
}

/** The handles a search follows, in order. */
export function followedHandles(query: string): string[] {
  return [...new Set([...query.matchAll(/\bfrom:(\w+)/gi)].map((m) => m[1]))];
}

/** The search with only `keep` of its accounts; "" when none is left. */
export function withHandles(query: string, keep: string[]): string {
  const k = new Set(keep.map((h) => h.toLowerCase()));
  if (!k.size) return "";
  const kept = (list: string) => list.split(/\s+OR\s+/).filter((t) => !/^from:/i.test(t) || k.has(t.slice(5).toLowerCase())).join(" OR ");
  const m = /^\((from:[^()]*)\)(.*)$/i.exec(query);
  return m ? `(${kept(m[1])})${m[2]}` : kept(query);
}

/** A search made only of accounts (with or without a filter after them), which is the only kind that can be split. */
const isAccountSearch = (query: string) => /^\(?from:\w+(\s+OR\s+from:\w+)*\)?($|\s*\()/i.test(query) || /^from:\w+(\s+OR\s+from:\w+)*$/i.test(query);

async function reject(env: Env, handle: string, reason: string): Promise<void> {
  await run(
    env.DB,
    `INSERT INTO x_accounts (handle, rejected_at, reason) VALUES (?, ?, ?) ON CONFLICT(handle) DO UPDATE SET rejected_at = excluded.rejected_at, reason = excluded.reason`,
    [handle.toLowerCase(), new Date().toISOString(), reason.slice(0, 300)]
  );
}

interface Found {
  posts: XPost[];
  complete: boolean;
}

/** Splits a refused search until it is known which accounts X refuses. Nothing is noted unless some were accepted:
 *  when every account is refused alone, the fault is the search's or X's, not theirs. */
async function split(env: Env, query: string, handles: string[], sinceId: string | null, refused: Map<string, string>): Promise<Found> {
  const half = Math.ceil(handles.length / 2);
  const out: Found = { posts: [], complete: true };
  for (const part of [handles.slice(0, half), handles.slice(half)]) {
    try {
      const r = await searchXNew(env, withHandles(query, part), sinceId);
      out.posts.push(...(r?.posts ?? []));
      out.complete &&= r?.complete ?? true;
    } catch (err) {
      if (!(err instanceof XSearchError) || err.status !== 400) throw err;
      if (part.length === 1) refused.set(part[0], err.message);
      else {
        const r = await split(env, query, part, sinceId, refused);
        out.posts.push(...r.posts);
        out.complete &&= r.complete;
      }
    }
  }
  return out;
}

/**
 * The new posts of a followed search; null when no token is set. `complete` is false when some may still be unread.
 * `newestId` counts the posts set aside too, so they are not read (and paid for) again.
 */
export async function readFollowed(env: Env, query: string, sinceId: string | null): Promise<(Found & { newestId: string | null }) | null> {
  const handles = followedHandles(query);
  if (!handles.length || !isAccountSearch(query)) {
    const r = await searchXNew(env, query, sinceId);
    return r && { ...r, newestId: newestPostId(r.posts, sinceId) };
  }
  await ensure(env.DB);
  const cutoff = new Date(Date.now() - RETRY_REJECTED_MS).toISOString();
  const out = new Set((await all<{ handle: string }>(env.DB, `SELECT handle FROM x_accounts WHERE rejected_at >= ?`, [cutoff])).map((r) => r.handle));
  const keep = handles.filter((h) => !out.has(h.toLowerCase()));
  if (!keep.length) return { posts: [], complete: true, newestId: sinceId };
  const q = keep.length === handles.length ? query : withHandles(query, keep);
  let found: Found | null;
  try {
    found = await searchXNew(env, q, sinceId);
  } catch (err) {
    // A since_id X no longer takes is the caller's to handle; a lone account cannot be told from a bad search.
    if (!(err instanceof XSearchError) || err.status !== 400 || /since_id/i.test(err.message) || keep.length < 2) throw err;
    const refused = new Map<string, string>();
    found = await split(env, q, keep, sinceId, refused);
    if (refused.size === keep.length) throw err;
    for (const [h, why] of refused) await reject(env, h, why);
  }
  if (!found) return null;
  return { ...found, newestId: newestPostId(found.posts, sinceId), posts: await noteAccounts(env, found.posts) };
}

/** Notes what each account posted and drops the posts of an account that is not who it was added as. */
async function noteAccounts(env: Env, posts: XPost[]): Promise<XPost[]> {
  const by = new Map<string, XPost[]>();
  for (const p of posts) by.set(p.author.username.toLowerCase(), [...(by.get(p.author.username.toLowerCase()) ?? []), p]);
  const ok: XPost[] = [];
  const now = new Date().toISOString();
  for (const [handle, own] of by) {
    const name = own[0].author.name;
    const right = isExpectedAccount(handle, name);
    if (right) ok.push(...own);
    const newest = own.reduce((m, p) => (p.createdAt > m ? p.createdAt : m), "");
    await run(
      env.DB,
      `INSERT INTO x_accounts (handle, name, posts, last_post_at, first_seen_at, reason) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(handle) DO UPDATE SET name = excluded.name, posts = posts + excluded.posts, last_post_at = max(coalesce(last_post_at, ''), excluded.last_post_at),
         first_seen_at = coalesce(first_seen_at, excluded.first_seen_at), rejected_at = NULL, reason = excluded.reason`,
      [handle, name, own.length, newest, now, right ? null : `The account's name is now "${name}", which is not who it was added as; its posts are set aside.`]
    ).catch(() => undefined); // a note only: the posts are kept either way
  }
  // Newest first, as X gives them (several searches may have been joined).
  return ok.sort((x, y) => (x.createdAt < y.createdAt ? 1 : x.createdAt > y.createdAt ? -1 : 0));
}

export interface XAccountHealth {
  followed: number;
  /** Accounts heard from in the last seven days. */
  active: number;
  /** Accounts X refuses, or that are no longer who they were added as. */
  problems: { handle: string; reason: string }[];
  /** Accounts with no post collected for seven days; empty until collection has run that long. Those read only for
   *  posts on conflict may simply have had none. */
  quiet: string[];
}

export async function xAccountHealth(env: Env, sources: { url: string }[]): Promise<XAccountHealth> {
  await ensure(env.DB);
  const handles = new Map<string, string>();
  for (const s of sources) {
    if (!s.url.startsWith("https://x.com/search")) continue;
    for (const h of followedHandles(new URL(s.url).searchParams.get("q") ?? "")) if (!handles.has(h.toLowerCase())) handles.set(h.toLowerCase(), h);
  }
  const rows = new Map(
    (await all<{ handle: string; last_post_at: string | null; first_seen_at: string | null; reason: string | null }>(env.DB, `SELECT handle, last_post_at, first_seen_at, reason FROM x_accounts`)).map((r) => [r.handle, r])
  );
  const since = new Date(Date.now() - QUIET_MS).toISOString();
  const started = [...rows.values()].reduce<string | null>((m, r) => (r.first_seen_at && (!m || r.first_seen_at < m) ? r.first_seen_at : m), null);
  const active = [...handles.keys()].filter((h) => (rows.get(h)?.last_post_at ?? "") >= since);
  const problems = [...handles].filter(([k]) => rows.get(k)?.reason).map(([k, h]) => ({ handle: h, reason: rows.get(k)!.reason! }));
  const known = new Set([...active, ...problems.map((p) => p.handle.toLowerCase())]);
  const quiet = started && started < since ? [...handles].filter(([k]) => !known.has(k)).map(([, h]) => h) : [];
  return { followed: handles.size, active: active.length, problems, quiet };
}
