import { Hono } from "hono";
import { z } from "zod";
import { all, first, nowIso, run as dbRun } from "../db";
import { newId } from "../ids";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { advance, askRun, assist, type AfrIntelRun } from "../lib/afrIntel";
import { createTask, deleteTask, getTask, getTaskSvg, listTasks, runTask, saveTaskSvgEdit, shareTaskMap, sharedTaskMap, taskShare, unshareTaskMap } from "../lib/afrIntelTasks";

/**
 * AfrIntel: the prediction engine and the talk-to-the-map assistant (lib/afrIntel.ts). A forecast run is stored as one JSON
 * document and advanced one model call at a time by POST /runs/:id/step, which the page calls until the run is done.
 */
export const afrIntelRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
afrIntelRouter.use("*", requireAuth);

let ready = false;
async function ensureTable(env: Env) {
  if (ready) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS afrintel_runs (id TEXT PRIMARY KEY, owner TEXT NOT NULL, question TEXT NOT NULL, stage TEXT NOT NULL, data TEXT NOT NULL, busy_until TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
  ).run();
  // Runs saved before the engine was renamed (Nov 2026) are moved across once, then the old table is dropped.
  const old = await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'oi_runs'`).first();
  if (old) {
    await env.DB.prepare(`INSERT OR IGNORE INTO afrintel_runs SELECT id, owner, question, stage, data, busy_until, created_at, updated_at FROM oi_runs`).run();
    await env.DB.prepare(`DROP TABLE oi_runs`).run();
  }
  ready = true;
}

async function load(env: Env, id: string, owner: string): Promise<AfrIntelRun | null> {
  const row = await first<{ data: string; owner: string }>(env.DB, `SELECT data, owner FROM afrintel_runs WHERE id = ?`, [id]);
  if (!row || row.owner !== owner) return null;
  return JSON.parse(row.data) as AfrIntelRun;
}

async function save(env: Env, r: AfrIntelRun, busyUntil: string | null = null) {
  await dbRun(env.DB, `UPDATE afrintel_runs SET stage = ?, data = ?, busy_until = ?, updated_at = ? WHERE id = ?`, [r.stage, JSON.stringify(r), busyUntil, r.updatedAt, r.id]);
}

const createSchema = z.object({
  question: z.string().trim().min(8).max(100_000),
  material: z.string().max(100_000).optional().default(""),
  worlds: z.number().int().min(1).max(5).optional().default(3),
  periods: z.number().int().min(2).max(6).optional().default(3),
});

afrIntelRouter.post("/runs", async (c) => {
  await ensureTable(c.env);
  const parsed = createSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "A question of 8 to 500 characters is needed." }, 400);
  const now = nowIso();
  const r: AfrIntelRun = {
    id: newId(), owner: c.get("userId"), question: parsed.data.question, material: parsed.data.material, worldCount: parsed.data.worlds, periodCount: parsed.data.periods,
    stage: "context", createdAt: now, updatedAt: now, context: [], frame: null, actors: [], links: [], periods: [], worlds: [], injects: [], report: null, pooled: null, error: null, model: null, chat: [],
  };
  await dbRun(c.env.DB, `INSERT INTO afrintel_runs (id, owner, question, stage, data, busy_until, created_at, updated_at) VALUES (?,?,?,?,?,NULL,?,?)`, [r.id, r.owner, r.question, r.stage, JSON.stringify(r), now, now]);
  return c.json(r);
});

afrIntelRouter.get("/runs", async (c) => {
  await ensureTable(c.env);
  const rows = await all<{ id: string; question: string; stage: string; created_at: string; updated_at: string }>(c.env.DB, `SELECT id, question, stage, created_at, updated_at FROM afrintel_runs WHERE owner = ? ORDER BY created_at DESC LIMIT 50`, [c.get("userId")]);
  return c.json({ runs: rows });
});

afrIntelRouter.get("/runs/:id", async (c) => {
  await ensureTable(c.env);
  const r = await load(c.env, c.req.param("id"), c.get("userId"));
  return r ? c.json(r) : c.json({ error: "not found" }, 404);
});

afrIntelRouter.delete("/runs/:id", async (c) => {
  await ensureTable(c.env);
  await dbRun(c.env.DB, `DELETE FROM afrintel_runs WHERE id = ? AND owner = ?`, [c.req.param("id"), c.get("userId")]);
  return c.json({ ok: true });
});

/** Advances a run by one step. A step already in progress (another tab) is not run twice. */
afrIntelRouter.post("/runs/:id/step", async (c) => {
  await ensureTable(c.env);
  const id = c.req.param("id");
  const r = await load(c.env, id, c.get("userId"));
  if (!r) return c.json({ error: "not found" }, 404);
  if (r.stage === "done" || r.stage === "failed") return c.json(r);
  const now = new Date();
  const claimed = await c.env.DB.prepare(`UPDATE afrintel_runs SET busy_until = ? WHERE id = ? AND (busy_until IS NULL OR busy_until < ?)`).bind(new Date(now.getTime() + 120_000).toISOString(), id, now.toISOString()).run();
  if (!claimed.meta?.changes) return c.json({ ...r, busy: true });
  try {
    const next = await advance(c.env, { ...r, error: null }, now);
    await save(c.env, next);
    return c.json(next);
  } catch (err) {
    const failed = { ...r, error: err instanceof Error ? err.message : String(err), updatedAt: nowIso() };
    await save(c.env, failed);
    return c.json(failed);
  }
});

/** An event the analyst injects: it happens in every world from the next period not yet played. */
afrIntelRouter.post("/runs/:id/inject", async (c) => {
  await ensureTable(c.env);
  const r = await load(c.env, c.req.param("id"), c.get("userId"));
  if (!r) return c.json({ error: "not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { text?: string };
  const text = String(body.text ?? "").trim().slice(0, 400);
  if (!text) return c.json({ error: "Say what happens." }, 400);
  if (r.stage === "done" || r.stage === "report") return c.json({ error: "The simulation has finished; start a new run to test this event." }, 400);
  const played = r.worlds.length ? Math.min(...r.worlds.map((w) => w.periods.length)) : 0;
  r.injects.push({ text, fromPeriod: played, at: nowIso() });
  r.updatedAt = nowIso();
  await save(c.env, r);
  return c.json(r);
});

/** A question to the report agent ("report") or to one actor (its id), after the run. */
afrIntelRouter.post("/runs/:id/ask", async (c) => {
  await ensureTable(c.env);
  const r = await load(c.env, c.req.param("id"), c.get("userId"));
  if (!r) return c.json({ error: "not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { target?: string; message?: string };
  const message = String(body.message ?? "").trim().slice(0, 1000);
  if (!message) return c.json({ error: "Ask something." }, 400);
  const target = String(body.target ?? "report");
  const answer = await askRun(c.env, r, target, message);
  const at = nowIso();
  r.chat.push({ role: "user", target, text: message, at }, { role: "afrintel", target, text: answer, at });
  r.updatedAt = at;
  await save(c.env, r);
  return c.json(r);
});

const assistSchema = z.object({
  message: z.string().trim().min(1).max(100_000),
  layers: z.array(z.object({ key: z.string(), label: z.string(), group: z.string() })).max(200),
  view: z.object({ lat: z.number(), lng: z.number(), zoom: z.number() }).nullable().optional(),
});

afrIntelRouter.post("/assist", async (c) => {
  const parsed = assistSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Say what you want the map to do." }, 400);
  const res = await assist(c.env, parsed.data.message, parsed.data.layers, parsed.data.view ?? null);
  const actions = [...res.actions];
  if (res.task) {
    const task = await createTask(c.env, c.get("userId"), parsed.data.message, res.task);
    actions.push({ type: "task", taskId: task.id });
  }
  return c.json({ reply: res.reply, actions });
});

/* ── Tasks: work AfrIntel carries out and delivers to the bell (lib/afrIntelTasks.ts) ── */

afrIntelRouter.get("/tasks", async (c) => c.json({ tasks: await listTasks(c.env, c.get("userId")) }));

afrIntelRouter.get("/tasks/:id", async (c) => {
  const t = await getTask(c.env, c.req.param("id"), c.get("userId"));
  return t ? c.json(t) : c.json({ error: "Not found" }, 404);
});

/** Runs a queued task now and waits for it; the page calls this right after Assist starts one. */
afrIntelRouter.post("/tasks/:id/run", async (c) => {
  if (!(await getTask(c.env, c.req.param("id"), c.get("userId")))) return c.json({ error: "Not found" }, 404);
  return c.json(await runTask(c.env, c.req.param("id")));
});

/** The map as last edited (?original=1: as AfrIntel made it). */
afrIntelRouter.get("/tasks/:id/map.svg", async (c) => {
  const svg = await getTaskSvg(c.env, c.req.param("id"), c.get("userId"), c.req.query("original") === "1");
  if (!svg) return c.json({ error: "Not found" }, 404);
  return c.body(svg, 200, { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "private, no-store"});
});

/** Saves the map as edited in the viewer. Scripts and outside references are refused: it is a picture. */
afrIntelRouter.put("/tasks/:id/map.svg", async (c) => {
  const svg = await c.req.text();
  if (svg.length > 1_800_000) return c.json({ error: "The edited map is too large to save." }, 413);
  if (!/^\s*<svg[\s>]/.test(svg) || /<script|<foreignObject|\son\w+\s*=|javascript:/i.test(svg)) return c.json({ error: "Not a map." }, 400);
  if (!(await saveTaskSvgEdit(c.env, c.req.param("id"), c.get("userId"), svg))) return c.json({ error: "Not found" }, 404);
  return c.json({ ok: true });
});
/** The map's public link: GET says whether it has one, POST makes it, DELETE stops it. */
afrIntelRouter.get("/tasks/:id/share", async (c) => {
  const s = await taskShare(c.env, c.req.param("id"), c.get("userId"));
  return s ? c.json(s) : c.json({ error: "Not found" }, 404);
});
afrIntelRouter.post("/tasks/:id/share", async (c) => {
  const s = await shareTaskMap(c.env, c.req.param("id"), c.get("userId"));
  return s ? c.json(s) : c.json({ error: "Only a finished map can be shared." }, 404);
});
afrIntelRouter.delete("/tasks/:id/share", async (c) => {
  return (await unshareTaskMap(c.env, c.req.param("id"), c.get("userId"))) ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
});

/** A shared map, without signing in (/map/<token> on the site). */
export const publicAfrIntelMapsRouter = new Hono<{ Bindings: Env }>();
publicAfrIntelMapsRouter.get("/:token", async (c) => {
  const m = await sharedTaskMap(c.env, c.req.param("token"));
  if (!m) return c.json({ error: "This link is not active." }, 404);
  return c.json(m, 200, { "Cache-Control": "public, max-age=60" });
});

afrIntelRouter.delete("/tasks/:id/map.svg", async (c) => {
  if (!(await saveTaskSvgEdit(c.env, c.req.param("id"), c.get("userId"), null))) return c.json({ error: "Not found" }, 404);
  return c.json({ ok: true });
});

/** An analysis task's report: one self-contained page (its map and charts are inline SVG). */
afrIntelRouter.get("/tasks/:id/report.html", async (c) => {
  const html = await getTaskSvg(c.env, c.req.param("id"), c.get("userId"));
  if (!html || !html.startsWith("<!DOCTYPE html>")) return c.json({ error: "Not found" }, 404);
  return c.body(html, 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, max-age=3600", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:", "X-Content-Type-Options": "nosniff" });
});

/** A presentation task's deck: its data, maps and writing as JSON, which the page lays out as slides. */
afrIntelRouter.get("/tasks/:id/deck.json", async (c) => {
  const body = await getTaskSvg(c.env, c.req.param("id"), c.get("userId"));
  if (!body || !body.startsWith("{")) return c.json({ error: "Not found" }, 404);
  return c.body(body, 200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, max-age=3600" });
});

/* ── Brand kit for presentations: colours, fonts, logo and organisation name, one per user ── */

const brandSchema = z.object({
  name: z.string().max(200).optional(),
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  text: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  headingFont: z.string().max(60),
  bodyFont: z.string().max(60),
  orgName: z.string().max(200),
  footer: z.string().max(400),
  // A logo as a data address (PNG, JPEG or SVG), up to about 700 KB.
  logo: z.string().max(1_000_000).regex(/^data:image\/(png|jpeg|svg\+xml|webp);base64,/).nullable(),
  logoOnDark: z.string().max(1_000_000).regex(/^data:image\/(png|jpeg|svg\+xml|webp);base64,/).nullable().optional(),
});
const brandKey = (user: string) => `deck_brand:${user}`;
async function ensureState(env: Env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lens_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`).run();
}
afrIntelRouter.get("/brand", async (c) => {
  await ensureState(c.env);
  const row = await first<{ value: string }>(c.env.DB, "SELECT value FROM lens_state WHERE key = ?", [brandKey(c.get("userId"))]);
  return c.json({ brand: row ? JSON.parse(row.value) : null });
});
afrIntelRouter.put("/brand", async (c) => {
  const parsed = brandSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "That brand kit is not valid: colours as #RRGGBB, a logo as PNG, JPEG, SVG or WebP under 700 KB." }, 400);
  await ensureState(c.env);
  await dbRun(c.env.DB, "INSERT INTO lens_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [brandKey(c.get("userId")), JSON.stringify(parsed.data)]);
  return c.json({ brand: parsed.data });
});

afrIntelRouter.delete("/tasks/:id", async (c) => {
  await deleteTask(c.env, c.req.param("id"), c.get("userId"));
  return c.body(null, 204);
});
