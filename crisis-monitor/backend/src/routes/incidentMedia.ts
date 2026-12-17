import { Hono } from "hono";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { first } from "../db";
import { effectiveScope } from "./incidents";
import { deleteMedia, getMedia, incidentOwners, listMedia, mediaBody, saveMedia, MEDIA_LIMITS, type MediaRow } from "../lib/incidentMedia";

/**
 * Photos, videos and voice notes on incident reports (lib/incidentMedia.ts).
 *
 *  GET    /api/incident-media?incident=<id> | ?staging=<id>   the files on an incident or a review row
 *  POST   /api/incident-media?incident=<id> | ?staging=<id> | ?batch=<upload batch id> | ?election=<election incident id>
 *         raw file as the body, Content-Type its type, ?name= its file name, ?caption= optional
 *  GET    /api/incident-media/<id>/raw                        the file
 *  DELETE /api/incident-media/<id>
 *
 * Who may see a file is who may see its incident (the same scope as the incident list); review rows are admins'.
 */
export const incidentMediaRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
incidentMediaRouter.use("*", requireAuth);
incidentMediaRouter.use("*", async (c, next) => {
  if (c.get("sharePoiIds")) return c.json({ error: "Not available from a published link" }, 403);
  await next();
});

type Ctx = { env: Env; get: <K extends keyof AuthedVariables>(k: K) => AuthedVariables[K] };

/** An incident the caller may see, or null. */
async function visibleIncident(c: Ctx, id: string): Promise<{ id: string; owner_id: string; raw_row: string | null } | null> {
  const row = await first<{ id: string; owner_id: string; country: string | null; raw_row: string | null }>(c.env.DB, `SELECT id, owner_id, country, raw_row FROM incidents WHERE id = ?`, [id]);
  if (!row) return null;
  const { ownerIds, countries } = await effectiveScope(c.env.DB, c.get("role") as string, c.get("userId") as string);
  if (ownerIds && ownerIds.length > 0 && !ownerIds.includes(String(row.owner_id))) return null;
  if (countries && countries.length > 0 && !countries.some((x) => x.toLowerCase() === String(row.country ?? "").toLowerCase())) return null;
  return row;
}

/** May the caller see this file? Admins see everything; others only files of incidents in their scope. */
async function canSee(c: Ctx, m: MediaRow): Promise<boolean> {
  if (c.get("role") === "admin") return true;
  if (m.owner.startsWith("inc:")) return !!(await visibleIncident(c, m.owner.slice(4)));
  if (m.owner.startsWith("el:")) return false;
  if (m.owner.startsWith("stg:")) {
    // A review row's files are shown to a client once its incident is in their scope.
    const inc = await first<{ id: string }>(c.env.DB, `SELECT id FROM incidents WHERE json_extract(raw_row, '$.staging_id') = ? LIMIT 1`, [m.owner.slice(4)]);
    return !!inc && !!(await visibleIncident(c, inc.id));
  }
  return false;
}

const present = (m: MediaRow) => ({ id: m.id, kind: m.kind, mime: m.mime, name: m.name, size: m.size, caption: m.caption, created_at: m.created_at, from_field: !!m.remote });

incidentMediaRouter.get("/", async (c) => {
  const incident = c.req.query("incident"), staging = c.req.query("staging");
  if (incident) {
    const inc = await visibleIncident(c, incident);
    if (!inc) return c.json({ error: "Not found" }, 404);
    return c.json({ media: (await listMedia(c.env, incidentOwners(inc.id, inc.raw_row))).map(present), limits: MEDIA_LIMITS });
  }
  const election = c.req.query("election");
  if (staging || election) {
    if (c.get("role") !== "admin") return c.json({ error: "Admin access required" }, 403);
    return c.json({ media: (await listMedia(c.env, [staging ? `stg:${staging}` : `el:${election}`])).map(present), limits: MEDIA_LIMITS });
  }
  return c.json({ error: "Say which incident" }, 400);
});

incidentMediaRouter.post("/", async (c) => {
  if (c.get("readOnly")) return c.json({ error: "This is a read-only (viewer) login — changes are not permitted" }, 403);
  const isAdmin = c.get("role") === "admin";
  const userId = c.get("userId");
  let owner: string | null = null;
  const incident = c.req.query("incident"), staging = c.req.query("staging"), batch = c.req.query("batch"), election = c.req.query("election");
  if (incident) {
    const inc = await visibleIncident(c, incident);
    if (!inc || (!isAdmin && inc.owner_id !== userId)) return c.json({ error: "You can attach files only to incidents you entered" }, 403);
    owner = `inc:${inc.id}`;
  } else if (staging) {
    if (!isAdmin) return c.json({ error: "Admin access required" }, 403);
    owner = `stg:${staging}`;
  } else if (election) {
    // Election monitoring incidents (the Kenya election spotlight) are entered by admins.
    if (!isAdmin) return c.json({ error: "Admin access required" }, 403);
    owner = `el:${election}`;
  } else if (batch) {
    // Straight after a manual entry: the incident that entry created.
    const inc = await first<{ id: string }>(c.env.DB, `SELECT id FROM incidents WHERE upload_batch_id = ? AND owner_id = ? ORDER BY created_at DESC LIMIT 1`, [batch, userId]);
    if (!inc) return c.json({ error: "That entry was not found" }, 404);
    owner = `inc:${inc.id}`;
  }
  if (!owner) return c.json({ error: "Say which incident" }, 400);
  const len = Number(c.req.header("Content-Length") || 0);
  if (len > MEDIA_LIMITS.video) return c.json({ error: "File too large" }, 413);
  try {
    const m = await saveMedia(c.env, owner, c.req.header("Content-Type") || "", (c.req.query("name") || "").slice(0, 120), await c.req.arrayBuffer(), userId, c.req.query("caption") || null);
    return c.json({ media: present(m) });
  } catch (err) {
    const e = err as Error & { status?: number };
    return c.json({ error: e.message }, (e.status as 400 | 413 | 415) || 500);
  }
});

incidentMediaRouter.get("/:id/raw", async (c) => {
  const m = await getMedia(c.env, c.req.param("id"));
  if (!m || !(await canSee(c, m))) return c.json({ error: "Not found" }, 404);
  return mediaBody(c.env, m);
});

incidentMediaRouter.delete("/:id", async (c) => {
  if (c.get("readOnly")) return c.json({ error: "This is a read-only (viewer) login — changes are not permitted" }, 403);
  const m = await getMedia(c.env, c.req.param("id"));
  if (!m || !(await canSee(c, m))) return c.json({ error: "Not found" }, 404);
  if (c.get("role") !== "admin" && m.created_by !== c.get("userId")) return c.json({ error: "Only the person who attached it, or an admin, can remove it" }, 403);
  await deleteMedia(c.env, m.id);
  return c.json({ ok: true });
});
