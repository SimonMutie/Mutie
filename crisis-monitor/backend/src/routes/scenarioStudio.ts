import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { learn, recordRewrites, rewritesOf } from "../lib/houseStyle";
import { studyTexts } from "../lib/scenarioStudio";
import { applyStudyEdits, ensureStudyTables, getStudy, listStudies, SCENARIO_TYPES, trackStudy, VIEWPOINTS, writeStudy, type StudyContent, type StudyEdits, type StudySpec } from "../lib/scenarioStudio";
import { studyHtml } from "../lib/scenarioPage";
import { AFRICA_GEO_COUNTRIES } from "../lib/africaGeo";

/** Scenario analysis studio (lib/scenarioStudio.ts): read, write and rewrite (admins), edit, publish a link. */
export const scenarioStudioRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
scenarioStudioRouter.use("*", requireAuth);

const SIX_HOURS = 6 * 3_600_000;
/** The study as read: its signposts checked against new incidents at most every six hours (kept). */
async function current(env: Env, id: string, content: StudyContent): Promise<StudyContent> {
  if (content.trackedAt && Date.now() - Date.parse(content.trackedAt) < SIX_HOURS) return content;
  const tracked = await trackStudy(env, content).catch(() => content);
  if (tracked !== content) await env.DB.prepare("UPDATE scenario_studies SET content = ? WHERE id = ?").bind(JSON.stringify(tracked), id).run().catch(() => undefined);
  return tracked;
}
const activeShare = (env: Env, id: string) =>
  env.DB.prepare("SELECT token FROM scenario_study_shares WHERE study_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").bind(id).first<{ token: string }>();

scenarioStudioRouter.get("/", async (c) => {
  const available = Object.entries(AFRICA_GEO_COUNTRIES).map(([code, i]) => ({ code, name: i.name })).sort((a, b) => a.name.localeCompare(b.name));
  return c.json({ studies: await listStudies(c.env), available });
});

scenarioStudioRouter.get("/:id", async (c) => {
  const row = await getStudy(c.env, c.req.param("id"));
  if (!row) return c.json({ error: "Study not found" }, 404);
  const content = row.content ? await current(c.env, row.id, JSON.parse(row.content) as StudyContent) : null;
  const share = await activeShare(c.env, row.id);
  const { content: _omit, ...meta } = row;
  return c.json({ study: meta, spec: JSON.parse(row.spec) as StudySpec, content, html: content ? studyHtml(content) : null, share: share ? `/shared-scenarios/${share.token}` : null });
});

const specSchema = z.object({
  country: z.string().min(2).max(3),
  question: z.string().trim().min(10).max(600),
  scope: z.string().max(600).optional(),
  horizonMonths: z.number().int().min(1).max(36),
  type: z.enum(SCENARIO_TYPES),
  viewpoint: z.enum(VIEWPOINTS),
  purposes: z.array(z.string().max(60)).max(8).default([]),
  audience: z.string().max(300).optional(),
  organisation: z.string().max(2000).optional(),
  notes: z.string().max(6000).optional(),
});
scenarioStudioRouter.post("/run", requireAdmin, async (c) => {
  const p = specSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid study" }, 400);
  const spec = { ...p.data, country: p.data.country.toUpperCase() } as StudySpec;
  if (!AFRICA_GEO_COUNTRIES[spec.country]) return c.json({ error: "Unknown country" }, 400);
  const row = await writeStudy(c.env, spec, c.get("userId"));
  if (!row.content) return c.json({ error: `The study could not be written: ${row.error ?? "no reason was recorded"}.`, study: { id: row.id } }, 502);
  return c.json({ study: { id: row.id, status: row.status } });
});
/** Rewrites a study with new input (a workshop's judgement, a changed question): the analyst's notes steer it. */
scenarioStudioRouter.post("/:id/rewrite", requireAdmin, async (c) => {
  const row = await getStudy(c.env, c.req.param("id") ?? "");
  if (!row) return c.json({ error: "Study not found" }, 404);
  const p = specSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid study" }, 400);
  const out = await writeStudy(c.env, { ...p.data, country: p.data.country.toUpperCase() } as StudySpec, c.get("userId"), row.id);
  if (out.error && !out.written_at) return c.json({ error: `The study could not be rewritten: ${out.error}` }, 502);
  return c.json({ study: { id: out.id, status: out.status, error: out.error } });
});

const tri = z.object({ min: z.number().min(0).max(500), likely: z.number().min(0).max(500), max: z.number().min(0).max(500) });
const editSchema = z.object({
  title: z.string().max(300).optional(),
  bottomLine: z.string().max(6000).optional(),
  storylines: z.array(z.object({ id: z.string().max(10), name: z.string().max(120), narrative: z.string().max(6000), plausibility: z.enum(["High", "Moderate", "Low"]), likelihood: z.number().min(0).max(100), assumptions: z.array(z.string().max(800)).max(8), model: z.object({ eventsPerMonth: tri, disruptionDaysPerEvent: tri, deathsPerEvent: tri }).optional() })).max(6).optional(),
  actions: z.array(z.object({ action: z.string().max(800), owner: z.string().max(200), priority: z.enum(["Immediate", "Short term", "Medium term"]), trigger: z.string().max(400) })).max(20).optional(),
  review: z.object({ next: z.string().max(200), triggers: z.array(z.string().max(400)).max(12), additionalScenarios: z.array(z.string().max(400)).max(12) }).optional(),
});
scenarioStudioRouter.put("/:id", requireAdmin, async (c) => {
  const row = await getStudy(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "Study not found" }, 404);
  const p = editSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid edits" }, 400);
  const before = JSON.parse(row.content) as StudyContent;
  const next = applyStudyEdits(before, p.data as StudyEdits, c.get("userId"));
  await c.env.DB.prepare("UPDATE scenario_studies SET content = ?, title = ?, edited_at = ? WHERE id = ?").bind(JSON.stringify(next), next.title, new Date().toISOString(), row.id).run();
  // The platform learns from the analyst's rewrites (lib/houseStyle.ts).
  const teach = async () => {
    if (await recordRewrites(c.env, "scenario", `Scenario study: ${next.title}`, rewritesOf(studyTexts(before), studyTexts(next)), c.get("userId"))) await learn(c.env);
  };
  try {
    c.executionCtx.waitUntil(teach().catch((e) => console.error("[house-style]", e)));
  } catch {
    await teach().catch(() => undefined);
  }
  return c.json({ ok: true, content: next, html: studyHtml(next) });
});

scenarioStudioRouter.post("/:id/share", requireAdmin, async (c) => {
  const row = await getStudy(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "This study is not ready to share" }, 400);
  const existing = await activeShare(c.env, row.id);
  if (existing) return c.json({ path: `/shared-scenarios/${existing.token}` });
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await c.env.DB.prepare("INSERT INTO scenario_study_shares (token, study_id, created_by, created_at) VALUES (?,?,?,?)").bind(token, row.id, c.get("userId"), new Date().toISOString()).run();
  return c.json({ path: `/shared-scenarios/${token}` });
});
scenarioStudioRouter.delete("/:id/share", requireAdmin, async (c) => {
  await ensureStudyTables(c.env);
  await c.env.DB.prepare("UPDATE scenario_study_shares SET revoked_at = ? WHERE study_id = ? AND revoked_at IS NULL").bind(new Date().toISOString(), c.req.param("id") ?? "").run();
  return c.json({ ok: true });
});

/** A published study, for anyone with its link. */
export const publicScenarioStudioRouter = new Hono<{ Bindings: Env }>();
publicScenarioStudioRouter.get("/:token", async (c) => {
  await ensureStudyTables(c.env);
  const share = await c.env.DB.prepare("SELECT study_id FROM scenario_study_shares WHERE token = ? AND revoked_at IS NULL").bind(c.req.param("token")).first<{ study_id: string }>();
  const row = share ? await getStudy(c.env, share.study_id) : null;
  if (!row?.content) return c.json({ error: "This link is not active." }, 404);
  const content = await current(c.env, row.id, JSON.parse(row.content) as StudyContent);
  return c.json({ title: `${content.countryName} scenario analysis: ${content.title}`, html: studyHtml(content) });
});
