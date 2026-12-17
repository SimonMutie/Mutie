import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { addReportSection, applyEdits, ensureReportTables, getReport, learnedReportStructure, listReports, rewriteReportSections, textsOf, writeReport, type ReportContent, type ReportEdits } from "../lib/periodicReport";
import { learn, recordRewrites, rewritesOf, setPrefs } from "../lib/houseStyle";
import { reportHtml } from "../lib/reportPage";
import { maptilerKey } from "../lib/basemap";
import { renderPdf, pdfName } from "../lib/pdfRender";
import { AFRICA_GEO_COUNTRIES } from "../lib/africaGeo";

/**
 * Weekly and monthly security reports (lib/periodicReport.ts, lib/reportPage.ts): read, write (admins), edit the
 * written parts (admins: the analyst's curation), and publish a link anyone can open.
 */
export const periodicReportsRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
periodicReportsRouter.use("*", requireAuth);

const titleOf = (c: ReportContent) => `${c.countryName} ${c.kind === "week" ? "Weekly" : "Monthly"} Security Assessment`;
async function page(env: Env, content: ReportContent, apiOrigin: string, editable = false) {
  const tileBase = (await maptilerKey(env).catch(() => null)) ? `${apiOrigin}/api/basemap/tile` : undefined;
  return reportHtml(content, { tileBase, editable });
}
const activeShare = (env: Env, id: string) =>
  env.DB.prepare("SELECT token FROM periodic_report_shares WHERE report_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").bind(id).first<{ token: string }>();

periodicReportsRouter.get("/", async (c) => {
  const available = Object.entries(AFRICA_GEO_COUNTRIES).map(([code, i]) => ({ code, name: i.name })).sort((a, b) => a.name.localeCompare(b.name));
  return c.json({ reports: await listReports(c.env), available });
});

periodicReportsRouter.get("/:id", async (c) => {
  const row = await getReport(c.env, c.req.param("id") ?? "");
  if (!row) return c.json({ error: "Report not found" }, 404);
  const content = row.content ? (JSON.parse(row.content) as ReportContent) : null;
  const share = await activeShare(c.env, row.id);
  const { content: _omit, ...meta } = row;
  return c.json({
    report: meta,
    title: content ? titleOf(content) : null,
    html: content ? await page(c.env, content, new URL(c.req.url).origin) : null,
    // The copy for editing on the page itself, for admins who ask for it (?edit=1).
    editHtml: content && c.req.query("edit") === "1" && c.get("role") === "admin" ? await page(c.env, content, new URL(c.req.url).origin, true) : null,
    content,
    share: share ? `/shared-assessment/${share.token}` : null,
  });
});

const runSchema = z.object({
  country: z.string().min(2).max(3),
  kind: z.enum(["week", "month"]),
  period: z.union([z.literal("last"), z.literal("current"), z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.string().regex(/^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/)]).optional(),
});
/** Writes the report now: the last full week or month by default, or the current one so far. */
periodicReportsRouter.post("/run", requireAdmin, async (c) => {
  const p = runSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "country and kind (week or month) are required; period as last, current or YYYY-MM-DD" }, 400);
  const code = p.data.country.toUpperCase();
  if (!AFRICA_GEO_COUNTRIES[code]) return c.json({ error: "Unknown country" }, 400);
  const row = await writeReport(c.env, code, p.data.kind, p.data.period ?? "last", c.get("userId"));
  if (!row.content) return c.json({ error: `The ${AFRICA_GEO_COUNTRIES[code].name} ${p.data.kind === "week" ? "weekly" : "monthly"} report could not be written: ${row.error ?? "no reason was recorded"}.`, report: { id: row.id, status: row.status, error: row.error } }, 502);
  return c.json({ report: { id: row.id, status: row.status, error: row.error } });
});

const conf = z.enum(["High", "Moderate", "Low"]);
const level = z.enum(["Critical", "High", "Elevated", "Moderate", "Low"]);
const editSchema = z.object({
  title: z.string().max(300).optional(),
  bluf: z.string().max(8000).optional(),
  keyJudgements: z.array(z.object({ text: z.string().max(2000), confidence: conf })).max(10).optional(),
  articles: z.array(z.object({ id: z.string().max(20), kicker: z.string().max(80), title: z.string().max(300), highlights: z.array(z.string().max(600)).max(6).optional(), paragraphs: z.array(z.string().max(8000)).max(8), reflections: z.array(z.string().max(2000)).max(8), confidence: conf })).max(6).optional(),
  summary: z.array(z.object({ text: z.string().max(1500), target: z.string().max(160) })).max(14).optional(),
  overview: z.array(z.string().max(8000)).max(8).optional(),
  executiveSummary: z.array(z.string().max(8000)).max(5).optional(),
  sectionOrder: z.array(z.string().max(20)).max(30).optional(),
  paths: z.record(z.string().max(60), z.string().max(8000)).optional(),
  cycles: z.record(z.string().max(60), z.string().max(20)).optional(),
  order: z.object({ sec: z.array(z.string().max(20)).max(30).optional(), art: z.array(z.string().max(40)).max(12).optional(), reg: z.array(z.string().max(120)).max(40).optional() }).optional(),
  dropped: z.array(z.string().max(40)).max(80).optional(),
  hidden: z.array(z.string().max(40)).max(40).optional(),
  figs: z.record(z.string().max(80), z.object({ place: z.string().max(10), width: z.number() })).optional(),
  regionOrder: z.array(z.string().max(120)).max(40).optional(),
  neighbours: z.object({ title: z.string().max(300), paragraphs: z.array(z.string().max(8000)).max(5), reflections: z.array(z.string().max(2000)).max(5) }).nullable().optional(),
  domains: z.array(z.object({ domain: z.string().max(40), level: z.enum(["Severe", "Significant", "Moderate", "Negligible"]), trend: z.enum(["up", "steady", "down"]), note: z.string().max(1000) })).max(8).optional(),
  calendar: z.array(z.object({ date: z.string().max(80), event: z.string().max(300), note: z.string().max(800), alert: z.enum(["Low", "Moderate", "High", "Extreme"]) })).max(14).optional(),
  regions: z.array(z.object({ name: z.string().max(120), headline: z.string().max(300), note: z.string().max(8000), outlook: z.string().max(2000), level: level.optional() })).max(30).optional(),
  outlook: z.string().max(8000).optional(),
  indicators: z.array(z.string().max(800)).max(12).optional(),
  overall: level.optional(),
});
/** The report as a real PDF, printed by a browser; hidden sections print closed. */
periodicReportsRouter.get("/:id/pdf", async (c) => {
  const row = await getReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "Report not found" }, 404);
  const content = JSON.parse(row.content) as ReportContent;
  const name = `${content.countryName} ${content.kind === "week" ? "weekly" : "monthly"} security assessment ${content.from} to ${content.to}`;
  const pdf = await renderPdf(c.env, await page(c.env, content, new URL(c.req.url).origin), { title: name }).catch((err) => {
    console.error("[pdf] report", err);
    return null;
  });
  if (!pdf) return c.json({ error: "The PDF could not be printed just now; use PDF (print) meanwhile." }, 503);
  return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${pdfName(`Afrilens ${name}`)}"`, "Cache-Control": "no-store" } });
});

const addSectionSchema = z.object({ prompt: z.string().min(8).max(4000), mode: z.enum(["analysis", "infographic", "both"]).default("analysis") });
/** Adds a section written from the analyst's prompt (a topic analysed, an infographic), before the outlook. */
periodicReportsRouter.post("/:id/sections", requireAdmin, async (c) => {
  const row = await getReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "Report not found" }, 404);
  const p = addSectionSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "Write what the section should cover (at least a few words)." }, 400);
  try {
    const next = await addReportSection(c.env, JSON.parse(row.content) as ReportContent, p.data.prompt, p.data.mode);
    await c.env.DB.prepare("UPDATE periodic_reports SET content = ? WHERE id = ?").bind(JSON.stringify(next), row.id).run();
    await setPrefs(c.env, learnedReportStructure(next)).catch(() => undefined);
    return c.json({ ok: true, section: next.customSections!.at(-1)!.title });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 502);
  }
});

/** The analyst's edits to the written parts; the figures, maps and incidents stay as measured. */
periodicReportsRouter.put("/:id", requireAdmin, async (c) => {
  const row = await getReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "Report not found" }, 404);
  const p = editSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid edits" }, 400);
  const before = JSON.parse(row.content) as ReportContent;
  let next = applyEdits(before, p.data as ReportEdits, c.get("userId"));
  // Prompted sections marked "rewrite from the prompt on save" are written again.
  const rewrite = Object.entries(p.data.cycles ?? {}).filter(([k, v]) => /^customSections\.\d+\.rewrite$/.test(k) && v === "Yes").map(([k]) => Number(k.split(".")[1]));
  if (rewrite.length) next = await rewriteReportSections(c.env, next, rewrite);
  const now = new Date().toISOString();
  await c.env.DB.prepare("UPDATE periodic_reports SET content = ?, edited_at = ?, edited_by = ? WHERE id = ?").bind(JSON.stringify(next), now, c.get("userId"), row.id).run();
  // The platform learns from the analyst's rewrites, and keeps the section order they chose for the next reports.
  const teach = async () => {
    const n = await recordRewrites(c.env, "analysis", `${next.countryName} ${next.kind === "week" ? "weekly" : "monthly"} ${next.from}`, rewritesOf(textsOf(before), textsOf(next)), c.get("userId"));
    if (next.sectionOrder?.length && JSON.stringify(next.sectionOrder) !== JSON.stringify(before.sectionOrder)) await setPrefs(c.env, { sectionOrder: next.sectionOrder.filter((k) => !(next.customSections ?? []).some((cs) => cs.id === k)) });
    // The structure for the next report: prompted sections, hidden sections, rewritten headings.
    await setPrefs(c.env, learnedReportStructure(next));
    if (n) await learn(c.env);
  };
  try {
    c.executionCtx.waitUntil(teach().catch((e) => console.error("[house-style]", e)));
  } catch {
    await teach().catch(() => undefined);
  }
  return c.json({ ok: true, content: next, html: await page(c.env, next, new URL(c.req.url).origin) });
});

periodicReportsRouter.post("/:id/share", requireAdmin, async (c) => {
  const row = await getReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "This report is not ready to share" }, 400);
  const existing = await activeShare(c.env, row.id);
  if (existing) return c.json({ path: `/shared-assessment/${existing.token}` });
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await c.env.DB.prepare("INSERT INTO periodic_report_shares (token, report_id, created_by, created_at) VALUES (?,?,?,?)").bind(token, row.id, c.get("userId"), new Date().toISOString()).run();
  return c.json({ path: `/shared-assessment/${token}` });
});
periodicReportsRouter.delete("/:id/share", requireAdmin, async (c) => {
  await ensureReportTables(c.env);
  await c.env.DB.prepare("UPDATE periodic_report_shares SET revoked_at = ? WHERE report_id = ? AND revoked_at IS NULL").bind(new Date().toISOString(), c.req.param("id") ?? "").run();
  return c.json({ ok: true });
});

/** A published report, for anyone with its link: the page only. */
export const publicPeriodicReportsRouter = new Hono<{ Bindings: Env }>();
publicPeriodicReportsRouter.get("/:token", async (c) => {
  await ensureReportTables(c.env);
  const share = await c.env.DB.prepare("SELECT report_id FROM periodic_report_shares WHERE token = ? AND revoked_at IS NULL").bind(c.req.param("token")).first<{ report_id: string }>();
  const row = share ? await getReport(c.env, share.report_id) : null;
  if (!row?.content) return c.json({ error: "This link is not active." }, 404);
  const content = JSON.parse(row.content) as ReportContent;
  return c.json({ title: titleOf(content), from: content.from, to: content.to, html: await page(c.env, content, new URL(c.req.url).origin) });
});
