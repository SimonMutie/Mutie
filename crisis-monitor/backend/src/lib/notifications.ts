import type { Env } from "../bindings";
import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";

/**
 * The in-app notifications behind the bell beside the account name. Each belongs to one person. A notification can
 * point at something to open (an AfrIntel task's map), named by link_kind and link_id.
 */

export interface AppNotification {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  link_kind: string | null;
  link_id: string | null;
  created_at: string;
  read_at: string | null;
}

let ready = new WeakSet<object>();
export function resetNotificationTable(): void {
  ready = new WeakSet();
}
async function ensure(env: Env): Promise<void> {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
      link_kind TEXT, link_id TEXT, created_at TEXT NOT NULL, read_at TEXT
    )`
  ).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at)`).run();
  ready.add(env.DB);
}

export async function notify(env: Env, userId: string, n: { kind: string; title: string; body: string; linkKind?: string; linkId?: string }): Promise<string> {
  await ensure(env);
  const id = newId();
  await run(env.DB, "INSERT INTO notifications (id, user_id, kind, title, body, link_kind, link_id, created_at) VALUES (?,?,?,?,?,?,?,?)", [id, userId, n.kind, n.title, n.body, n.linkKind ?? null, n.linkId ?? null, nowIso()]);
  return id;
}

export async function listNotifications(env: Env, userId: string, limit = 50): Promise<{ notifications: AppNotification[]; unread: number }> {
  await ensure(env);
  const [notifications, unread] = await Promise.all([
    all<AppNotification>(env.DB, "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?", [userId, limit]),
    first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL", [userId]),
  ]);
  return { notifications, unread: Number(unread?.n ?? 0) };
}

/** Marks the given notifications read, or all of them when no ids are given. */
export async function markRead(env: Env, userId: string, ids?: string[]): Promise<void> {
  await ensure(env);
  if (!ids) {
    await run(env.DB, "UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", [nowIso(), userId]);
    return;
  }
  for (const id of ids.slice(0, 200)) await run(env.DB, "UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?", [nowIso(), id, userId]);
}

export async function deleteNotification(env: Env, userId: string, id: string): Promise<void> {
  await ensure(env);
  await run(env.DB, "DELETE FROM notifications WHERE id = ? AND user_id = ?", [id, userId]);
}
