import { Hono } from "hono";
import type { Env } from "../bindings";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import { CODEBOOK, codebookReference, codeIncidentRow } from "../lib/incidentCodebook";
import { codingStatus, recodeIncidents } from "../lib/incidentRecoder";

/**
 * The Afrilens incident codebook over the API.
 *   GET  /api/incident-codebook            the whole codebook (for pickers, filters and the platform's own tools)
 *   GET  /api/incident-codebook/reference  the text the AI review coder reads
 *   POST /api/incident-codebook/code       codes one row (sector/operation/tactic/actor text) – a quick check
 *   GET  /api/incident-codebook/status     admin: how far the database is coded
 *   POST /api/incident-codebook/recode     admin: codes the next batch now (the cron does it on its own too)
 */
export const incidentCodebookRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
incidentCodebookRouter.use("*", requireAuth);

incidentCodebookRouter.get("/", (c) => {
  c.header("Cache-Control", "private, max-age=3600");
  return c.json(CODEBOOK);
});

incidentCodebookRouter.get("/reference", (c) => c.text(codebookReference()));

incidentCodebookRouter.post("/code", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : null);
  return c.json(codeIncidentRow({ sector: s("sector"), operation: s("operation"), tactic: s("tactic"), actor: s("actor"), tactic_code: s("tactic_code"), actor_code: s("actor_code") }));
});

incidentCodebookRouter.get("/status", requireAdmin, async (c) => c.json(await codingStatus(c.env)));

incidentCodebookRouter.post("/recode", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { limit?: number };
  const r = await recodeIncidents(c.env, { limit: typeof body.limit === "number" ? body.limit : 3000 });
  return c.json(r);
});
