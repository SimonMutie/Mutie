import { first } from "./db";
import type { Env } from "./bindings";
import type { UserRole } from "./types";

/** Admins can access every query; clients only their own ("house" queries with owner_id NULL are admin-only). */
export async function canAccessQuery(env: Env, userId: string, role: UserRole, queryId: string): Promise<boolean> {
  if (role === "admin") return true;
  const row = await first<{ owner_id: string | null }>(env.DB, "SELECT owner_id FROM monitoring_queries WHERE id = ?", [
    queryId,
  ]);
  return row?.owner_id === userId;
}

export async function canAccessAlert(env: Env, userId: string, role: UserRole, alertId: string): Promise<boolean> {
  if (role === "admin") return true;
  const row = await first<{ query_id: string | null; client_id?: string | null }>(env.DB, "SELECT * FROM alerts WHERE id = ?", [alertId]);
  if (!row) return false;
  if (!row.query_id) {
    // An escalation alert: the platform's, or one raised for the caller's own client (lib/clientEscalation.ts).
    if (!row.client_id) return true;
    const me = await first<{ client_id: string | null }>(env.DB, "SELECT client_id FROM users WHERE id = ?", [userId]);
    return !!me?.client_id && me.client_id === row.client_id;
  }
  return canAccessQuery(env, userId, role, row.query_id);
}
