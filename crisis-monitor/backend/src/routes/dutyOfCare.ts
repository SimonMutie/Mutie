import { Hono } from "hono";
import { all, first } from "../db";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { distanceKm, vigilensConfigured, vigilensFetch, type LensUserHeader } from "../lib/dutyOfCare";
import { effectiveCountryScope } from "./incidents";

/**
 * Duty of Care: the duty officers' console for Vigilens, inside The Lens (see lib/dutyOfCare.ts).
 *
 *  /api/duty-of-care/status        whether Vigilens is connected
 *  /api/duty-of-care/ops/*         passed to Vigilens's console routes for the signed-in person's organisation
 *  /api/duty-of-care/exposure      active escalations near the organisation's staff (computed here, from the
 *                                  Lens's escalation incidents and Vigilens's latest staff positions)
 *
 * Never reachable from a published link: the staff of an organisation are only ever shown to its own logins and
 * to the Lens admin.
 */
export const dutyOfCareRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
dutyOfCareRouter.use("*", requireAuth);
dutyOfCareRouter.use("*", async (c, next) => {
  if (c.get("sharePoiIds")) return c.json({ error: "Not available from a published link" }, 403);
  await next();
});

async function lensUser(env: Env, userId: string, role: string, readOnly: boolean): Promise<LensUserHeader> {
  const u = await first<{ id: string; username: string; display_name: string | null; client_id: string | null; is_client_admin: number; read_only: number | null }>(
    env.DB,
    `SELECT id, username, display_name, client_id, is_client_admin, read_only FROM users WHERE id = ?`,
    [userId]
  );
  const client = u?.client_id ? await first<{ name: string }>(env.DB, `SELECT name FROM clients WHERE id = ?`, [u.client_id]) : null;
  return {
    id: userId,
    name: u?.display_name || u?.username || "Duty officer",
    role: role === "admin" ? "admin" : "client",
    clientId: u?.client_id ?? null,
    clientName: client?.name ?? null,
    clientAdmin: !!u?.is_client_admin,
    readOnly: readOnly || !!u?.read_only,
  };
}

const NOT_CONNECTED = { error: "Duty of Care isn't connected yet: the Vigilens service and its link key still need setting up (see vigilens/README.md).", notConnected: true };

dutyOfCareRouter.get("/status", (c) => c.json({ connected: vigilensConfigured(c.env) }));

dutyOfCareRouter.all("/ops/*", async (c) => {
  if (!vigilensConfigured(c.env)) return c.json(NOT_CONNECTED, 503);
  const url = new URL(c.req.url);
  const path = "/api" + url.pathname.slice(url.pathname.indexOf("/ops/")) + url.search;
  const user = await lensUser(c.env, c.get("userId"), c.get("role"), !!c.get("readOnly"));
  const method = c.req.method.toUpperCase();
  // Belt and braces: a viewer login never changes anything here, whatever the general gate decided.
  if (user.readOnly && method !== "GET" && method !== "HEAD") return c.json({ error: "This is a read-only (viewer) login — changes are not permitted" }, 403);
  const body = method === "GET" || method === "HEAD" ? undefined : await c.req.text();
  try {
    const res = await vigilensFetch(c.env, path, { method, body, headers: body ? { "Content-Type": "application/json" } : undefined, lensUser: user });
    return new Response(res.body, { status: res.status, headers: { "Content-Type": res.headers.get("Content-Type") || "application/json", "Cache-Control": "no-store" } });
  } catch {
    return c.json({ error: "Vigilens could not be reached. Field messages are still being received; try again in a moment." }, 502);
  }
});

interface StaffView { id: number; name: string; base: string; status: string; lat: number | null; lon: number | null; lastSentAt: number | null; active: boolean }

dutyOfCareRouter.get("/exposure", async (c) => {
  if (!vigilensConfigured(c.env)) return c.json(NOT_CONNECTED, 503);
  const radiusKm = Math.max(1, Math.min(300, Number(c.req.query("radiusKm")) || 30));
  const org = c.req.query("org") || "";
  const user = await lensUser(c.env, c.get("userId"), c.get("role"), !!c.get("readOnly"));
  const res = await vigilensFetch(c.env, `/api/ops/overview?org=${encodeURIComponent(org)}`, { lensUser: user });
  if (!res.ok) return new Response(res.body, { status: res.status, headers: { "Content-Type": "application/json" } });
  const ov = (await res.json()) as { staff: StaffView[] };
  const located = ov.staff.filter((s) => s.active && s.lat != null && s.lon != null);

  let escalations: { id: string; country_name: string; location_label: string | null; lat: number; lon: number; level: string; headline: string | null; last_event_date: string | null }[] = [];
  try {
    escalations = await all(
      c.env.DB,
      `SELECT id, country_name, location_label, lat, lon, level, headline, last_event_date FROM escalation_incidents
        WHERE status = 'active' AND level IN ('watch','elevated','critical') ORDER BY last_event_date DESC LIMIT 500`
    );
  } catch {
    escalations = []; // the escalation pipeline has not run on this database yet
  }
  // A client login only sees escalations in the countries its organisation may see.
  const scope = await effectiveCountryScope(c.env.DB, c.get("role"), c.get("userId"));
  if (scope) {
    const allowed = new Set(scope.map((s) => s.toLowerCase()));
    escalations = escalations.filter((e) => allowed.has(e.country_name.toLowerCase()));
  }
  const RANK: Record<string, number> = { critical: 0, elevated: 1, watch: 2 };
  const exposures = escalations
    .map((e) => {
      const near = located
        .map((s) => ({ id: s.id, name: s.name, base: s.base, status: s.status, km: Math.round(distanceKm(e.lat, e.lon, s.lat!, s.lon!) * 10) / 10, lastSentAt: s.lastSentAt }))
        .filter((s) => s.km <= radiusKm)
        .sort((a, b) => a.km - b.km);
      return { escalation: { id: e.id, country: e.country_name, place: e.location_label, lat: e.lat, lon: e.lon, level: e.level, headline: e.headline, lastEventDate: e.last_event_date }, staff: near };
    })
    .filter((x) => x.staff.length)
    .sort((a, b) => (RANK[a.escalation.level] ?? 9) - (RANK[b.escalation.level] ?? 9) || a.staff[0].km - b.staff[0].km);
  return c.json({ radiusKm, exposures, staffLocated: located.length });
});
