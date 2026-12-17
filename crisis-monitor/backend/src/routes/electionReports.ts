import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { renderPdf, pdfName } from "../lib/pdfRender";
import { addCustomSection, addRiskMatrix, EL_SECTIONS, kpiNotes, learnedStructure, rewriteCustomSections, setKpiNote, syncReports, withLiveRisk } from "../lib/electionReport";
import { addRiskPoint, approveAll, editMonthReading, editRiskPoint, removeRiskPoints, riskStatus, riskStep } from "../lib/electionRiskStore";
import { addIncident, editIncidentField, EL_CATEGORIES, ensureIncidentStore, lastRefresh, refreshElectionIncidents, removeIncidents, seedStoreFromReports, storedIncidents, updateStoredIncidents, withIncident, type ElEvent } from "../lib/electionReport";
import { applyElectionEdits, electionTexts, normaliseElection, ensureElectionReportTables, getElectionReport, lastWriteups, listElectionReports, writeElectionReport, type ElectionContent } from "../lib/electionReport";
import { electionHtml, liveViolenceHtml } from "../lib/electionPage";
import { maptilerKey } from "../lib/basemap";
import { getGuide, learn, recordRewrites, rewritesOf, setPrefs } from "../lib/houseStyle";

/**
 * Election analysis (lib/electionReport.ts): read, write (admins: the period and the analyst's write-ups), edit on
 * the page, and publish a link anyone can open.
 */
export const electionReportsRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
electionReportsRouter.use("*", requireAuth);

async function page(env: Env, content: ElectionContent, apiOrigin: string, editable = false) {
  const tileBase = (await maptilerKey(env).catch(() => null)) ? `${apiOrigin}/api/basemap/tile` : undefined;
  // The risk quadrant is drawn from the store as it stands: incidents as corrected, developments as edited.
  const live = await withLiveRisk(env, content, { pending: editable }).catch((err) => {
    console.error("[election-risk] live points failed", err);
    return content;
  });
  return electionHtml(live, { tileBase, editable });
}
const titleOf = (c: ElectionContent) => `Election Analysis — ${c.countryName} ${c.electionDay.slice(0, 4)}`;
const activeShare = (env: Env, id: string) => env.DB.prepare("SELECT token FROM election_report_shares WHERE report_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").bind(id).first<{ token: string }>();

electionReportsRouter.get("/", async (c) => c.json({ reports: await listElectionReports(c.env), writeups: c.get("role") === "admin" ? await lastWriteups(c.env) : "" }));

const dayShift = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
/** The live political-violence section of the Kenya Election spotlight, from the curated incident store. */
/** The live dashboard for a span of days, from the store: started from the reports written, read in every hour. */
type Later = { waitUntil(p: Promise<unknown>): void };
async function livePage(env: Env, origin: string, days: number, editable: boolean, ctx?: Later) {
  const to = dayShift(0), from = dayShift(-(days - 1));
  await ensureIncidentStore(env);
  await seedStoreFromReports(env).catch(() => 0);
  // Not brought up to date in the last hour (the schedule may not have reached it): do it now, in the background.
  const last = await lastRefresh(env).catch(() => null);
  if (ctx && (!last || Date.now() - Date.parse(last) > 3_600_000)) ctx.waitUntil(refreshElectionIncidents(env, { from: dayShift(-89), to, max: 70 }).catch((e) => console.error("[election-incidents]", e)));
  // Once (14 Dec 2026): the corrections and removals made on the spotlight before reports followed them, carried in.
  if (!(await env.DB.prepare("SELECT value FROM election_store_state WHERE key = 'reports-synced-1'").first())) {
    await env.DB.prepare("INSERT OR REPLACE INTO election_store_state (key, value) VALUES ('reports-synced-1', ?)").bind(new Date().toISOString()).run();
    const kept = (await env.DB.prepare("SELECT data FROM election_incidents WHERE status = 'kept'").all<{ data: string }>()).results ?? [];
    const gone = (await env.DB.prepare("SELECT id FROM election_incidents WHERE status = 'removed'").all<{ id: string }>()).results ?? [];
    await syncReports(env, { edited: kept.map((r) => JSON.parse(r.data) as ElEvent), removed: gone.map((r) => r.id) }).catch((e) => console.error("[election-sync]", e));
  }
  const events = await storedIncidents(env, from, to);
  const updatedAt = (await env.DB.prepare("SELECT MAX(updated_at) AS t FROM election_incidents").first<{ t: string | null }>())?.t ?? null;
  const tileBase = (await maptilerKey(env).catch(() => null)) ? `${origin}/api/basemap/tile` : undefined;
  return { from, to, updatedAt, incidents: events.length, html: liveViolenceHtml(events, from, to, { tileBase, editable, updatedAt, notes: await kpiNotes(env) }) };
}
const execCtx = (c: { executionCtx: Later }): Later | undefined => {
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
};
electionReportsRouter.get("/live", async (c) => {
  const days = Math.min(180, Math.max(7, Number(c.req.query("days")) || 60));
  const editable = c.req.query("edit") === "1" && c.get("role") === "admin";
  const out = await livePage(c.env, new URL(c.req.url).origin, days, editable, execCtx(c));
  const share = await c.env.DB.prepare("SELECT token, days FROM election_live_shares WHERE revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").first<{ token: string; days: number }>();
  return c.json({ ...out, share: share ? `/shared-election-live/${share.token}` : null });
});
/** Publishes the live dashboard (map and graphs) at a link anyone can open, kept current; one link at a time. */
electionReportsRouter.post("/live/share", requireAdmin, async (c) => {
  const p = z.object({ days: z.number().int().min(7).max(180) }).safeParse(await c.req.json().catch(() => ({})));
  const days = p.success ? p.data.days : 60;
  await ensureIncidentStore(c.env);
  const now = new Date().toISOString();
  await c.env.DB.prepare("UPDATE election_live_shares SET revoked_at = ? WHERE revoked_at IS NULL").bind(now).run();
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await c.env.DB.prepare("INSERT INTO election_live_shares (token, days, created_by, created_at) VALUES (?,?,?,?)").bind(token, days, c.get("userId"), now).run();
  return c.json({ path: `/shared-election-live/${token}` });
});
electionReportsRouter.delete("/live/share", requireAdmin, async (c) => {
  await ensureIncidentStore(c.env);
  await c.env.DB.prepare("UPDATE election_live_shares SET revoked_at = ? WHERE revoked_at IS NULL").bind(new Date().toISOString()).run();
  return c.json({ ok: true });
});
/**
 * Corrections and removals from the spotlight (admins), straight into the store: the spotlight, and every report
 * written after, show them. Removed incidents also teach the curation what to leave out.
 */
electionReportsRouter.post("/live/edit", requireAdmin, async (c) => {
  const p = z
    .object({ removed: z.array(z.string().max(40)).max(500).optional(), paths: z.record(z.string().max(80), z.string().max(4000)).optional(), cycles: z.record(z.string().max(80), z.string().max(40)).optional() })
    .safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "Invalid changes" }, 400);
  await ensureIncidentStore(c.env);
  const changes = [...Object.entries(p.data.paths ?? {}), ...Object.entries(p.data.cycles ?? {})].map(([k, v]) => [k.split("."), v] as const).filter(([k]) => k[0] === "events" && k.length === 3);
  const ids = [...new Set(changes.map(([k]) => k[1]))];
  const edited: ElEvent[] = [];
  if (ids.length) {
    const rows = (await c.env.DB.prepare(`SELECT data FROM election_incidents WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<{ data: string }>()).results ?? [];
    for (const r of rows) {
      let e = JSON.parse(r.data) as ElEvent, changed = false;
      for (const [k, v] of changes.filter(([k]) => k[1] === e.id)) {
        const next = editIncidentField(e, k[2], v);
        if (next) [e, changed] = [next, true];
      }
      if (changed) edited.push(e);
    }
    await updateStoredIncidents(c.env, edited);
  }
  // Notes beside the headline figures.
  for (const [k, v] of Object.entries(p.data.paths ?? {})) if (k.startsWith("notes.")) await setKpiNote(c.env, k.slice(6), v);
  const removedIds = p.data.removed ?? [];
  // The written election reports follow the same changes.
  await syncReports(c.env, { edited, removed: removedIds });
  if (!removedIds.length) return c.json({ ok: true, removed: 0, edited: edited.length });
  const rows = (await c.env.DB.prepare(`SELECT data FROM election_incidents WHERE id IN (${removedIds.map(() => "?").join(",")})`).bind(...removedIds).all<{ data: string }>()).results ?? [];
  await removeIncidents(c.env, removedIds);
  const gone = rows.map((r) => JSON.parse(r.data) as { title: string; summary: string }).map((e) => `${e.title} — ${e.summary}`.slice(0, 220));
  if (gone.length) {
    const g = await getGuide(c.env);
    await setPrefs(c.env, { electionRejected: [...gone, ...(g.prefs.electionRejected ?? [])].slice(0, 60) });
  }
  return c.json({ ok: true, removed: rows.length, edited: edited.length });
});

const addSchema = z.object({
  reportId: z.string().max(40).optional(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.enum(EL_CATEGORIES),
  county: z.string().max(40),
  place: z.string().max(80).optional(),
  title: z.string().min(4).max(160),
  summary: z.string().min(4).max(800),
  deaths: z.number().int().min(0).max(5000).optional(),
  injured: z.number().int().min(0).max(5000).optional(),
  sourceUrl: z.string().url().max(1000).optional().or(z.literal("")),
});
/** Adds an incident the collection missed (admins): into the store, and into the open report when one is given. */
electionReportsRouter.post("/incidents", requireAdmin, async (c) => {
  const p = addSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: `Check the incident: ${p.error.issues[0]?.path.join(".")} ${p.error.issues[0]?.message ?? ""}`.trim() }, 400);
  const e = await addIncident(c.env, { ...p.data, sourceUrl: p.data.sourceUrl || undefined });
  await syncReports(c.env, { added: [e] }, p.data.reportId);
  if (!p.data.reportId) return c.json({ ok: true, incident: e });
  const row = await getElectionReport(c.env, p.data.reportId);
  if (!row?.content) return c.json({ ok: true, incident: e });
  const next = withIncident(JSON.parse(row.content) as ElectionContent, e);
  await c.env.DB.prepare("UPDATE election_reports SET content = ?, edited_at = ?, edited_by = ? WHERE id = ?").bind(JSON.stringify(next), new Date().toISOString(), c.get("userId"), row.id).run();
  return c.json({ ok: true, incident: e, inReport: next.events.some((x) => x.id === e.id), html: await page(c.env, next, new URL(c.req.url).origin) });
});

electionReportsRouter.get("/:id", async (c) => {
  const row = await getElectionReport(c.env, c.req.param("id") ?? "");
  if (!row) return c.json({ error: "Report not found" }, 404);
  const content = row.content ? normaliseElection(JSON.parse(row.content) as ElectionContent) : null;
  const share = await activeShare(c.env, row.id);
  const origin = new URL(c.req.url).origin;
  const { content: _c, writeups: _w, ...meta } = row;
  return c.json({
    report: meta,
    title: content ? titleOf(content) : null,
    html: content ? await page(c.env, content, origin) : null,
    editHtml: content && c.req.query("edit") === "1" && c.get("role") === "admin" ? await page(c.env, content, origin, true) : null,
    content,
    share: share ? `/shared-election/${share.token}` : null,
  });
});

const runSchema = z.object({ days: z.number().int().min(14).max(120).optional(), writeups: z.string().max(120_000).optional(), topUp: z.boolean().optional(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
/** Writes the analysis now: the collection topped up, the incidents curated, the write-ups set in, the analysis written. */
electionReportsRouter.post("/run", requireAdmin, async (c) => {
  const p = runSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "days (14 to 120) and the write-ups as text" }, 400);
  const row = await writeElectionReport(c.env, { days: p.data.days ?? 60, writeups: p.data.writeups ?? "", by: c.get("userId"), topUp: p.data.topUp, from: p.data.from, to: p.data.to });
  if (!row.content) return c.json({ error: `The election analysis could not be written: ${row.error ?? "no reason was recorded"}.`, report: { id: row.id, status: row.status } }, 502);
  return c.json({ report: { id: row.id, status: row.status } });
});

/** The report as a real PDF, printed by a browser; hidden sections print closed. */
electionReportsRouter.get("/:id/pdf", async (c) => {
  const row = await getElectionReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "Report not found" }, 404);
  const content = normaliseElection(JSON.parse(row.content) as ElectionContent);
  const pdf = await renderPdf(c.env, await page(c.env, content, new URL(c.req.url).origin), { title: `Kenya 2027 election analysis · ${content.from} to ${content.to}` }).catch((err) => {
    console.error("[pdf] election", err);
    return null;
  });
  if (!pdf) return c.json({ error: "The PDF could not be printed just now; use PDF (print) meanwhile." }, 503);
  return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${pdfName(`Afrilens Kenya 2027 election analysis ${content.to}`)}"`, "Cache-Control": "no-store" } });
});

const addSectionSchema = z.object({ prompt: z.string().min(8).max(4000), mode: z.enum(["analysis", "infographic", "both"]).default("analysis") });
/** Adds a section written from the analyst's prompt (a topic analysed, an infographic), before the outlook. */
electionReportsRouter.post("/:id/sections", requireAdmin, async (c) => {
  const row = await getElectionReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "Report not found" }, 404);
  const p = addSectionSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "Write what the section should cover (at least a few words)." }, 400);
  try {
    const next = await addCustomSection(c.env, normaliseElection(JSON.parse(row.content) as ElectionContent), p.data.prompt, p.data.mode);
    await c.env.DB.prepare("UPDATE election_reports SET content = ? WHERE id = ?").bind(JSON.stringify(next), row.id).run();
    await setPrefs(c.env, learnedStructure(next)).catch(() => undefined);
    return c.json({ ok: true, section: next.customSections!.at(-1)!.title });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 502);
  }
});

/** Builds the Electoral Risk Observatory for a report (one written before it existed, or again for a fresh reading). */
electionReportsRouter.post("/:id/risk-matrix", requireAdmin, async (c) => {
  const row = await getElectionReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "Report not found" }, 404);
  const next = await addRiskMatrix(c.env, normaliseElection(JSON.parse(row.content) as ElectionContent), row.writeups ?? "");
  if (!next.riskMatrix?.register.some((r) => r.note)) return c.json({ error: "The risk observatory could not be written just now. Try again in a minute." }, 502);
  await c.env.DB.prepare("UPDATE election_reports SET content = ? WHERE id = ?").bind(JSON.stringify(next), row.id).run();
  return c.json({ ok: true, points: next.riskMatrix.points.length });
});

const editSchema = z.object({
  paths: z.record(z.string().max(80), z.string().max(8000)).optional(),
  cycles: z.record(z.string().max(80), z.string().max(40)).optional(),
  order: z.object({ sec: z.array(z.string().max(20)).max(30).optional(), art: z.array(z.string().max(40)).max(80).optional() }).optional(),
  dropped: z.array(z.string().max(40)).max(80).optional(),
  hidden: z.array(z.string().max(40)).max(40).optional(),
  figs: z.record(z.string().max(80), z.object({ place: z.string().max(10), width: z.number() })).optional(),
  removed: z.array(z.string().max(40)).max(500).optional(),
});
electionReportsRouter.put("/:id", requireAdmin, async (c) => {
  const row = await getElectionReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "Report not found" }, 404);
  const p = editSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid edits" }, 400);
  // The quadrant's points and monthly readings live in their own store: rp.<id>.<field>, rm.<month>.<part>, and
  // removals marked rp:<id>. The rest is the report's.
  const risk = await applyRiskEdits(c.env, p.data);
  p.data.removed = p.data.removed?.filter((x) => !x.startsWith("rp:"));
  const before = JSON.parse(row.content) as ElectionContent;
  let next = applyElectionEdits(before, p.data, c.get("userId"));
  void risk;
  // Prompted sections marked "rewrite from the prompt on save" are written again (from the edited prompt).
  const rewrite = Object.entries(p.data.cycles ?? {}).filter(([k, v]) => /^customSections\.\d+\.rewrite$/.test(k) && v === "Yes").map(([k]) => Number(k.split(".")[1]));
  if (rewrite.length) next = await rewriteCustomSections(c.env, next, rewrite);
  await c.env.DB.prepare("UPDATE election_reports SET content = ?, edited_at = ?, edited_by = ? WHERE id = ?").bind(JSON.stringify(next), new Date().toISOString(), c.get("userId"), row.id).run();
  // Removed from the report: removed from the store too, so the spotlight and later reports leave them out; and the
  // incidents corrected in it are corrected in the store.
  if (p.data.removed?.length) await removeIncidents(c.env, p.data.removed);
  const was = new Map(before.events.map((x) => [x.id, JSON.stringify(x)]));
  const corrected = next.events.filter((x) => was.has(x.id) && was.get(x.id) !== JSON.stringify(x));
  await updateStoredIncidents(c.env, corrected);
  // The other written reports that hold these incidents follow.
  await syncReports(c.env, { edited: corrected, removed: p.data.removed ?? [] }, row.id);
  // The platform learns from the analyst's rewrites, and keeps the section order for the next analysis.
  const teach = async () => {
    const n = await recordRewrites(c.env, "election", `Election analysis ${next.to}`, rewritesOf(electionTexts(before), electionTexts(next)), c.get("userId"));
    // The order with the standard sections only: prompted sections and write-ups are placed by their own rules.
    if (next.sectionOrder?.length && JSON.stringify(next.sectionOrder) !== JSON.stringify(before.sectionOrder)) await setPrefs(c.env, { electionOrder2: next.sectionOrder.filter((k) => EL_SECTIONS.includes(k)) });
    // The structure for the next report: the prompted sections, the hidden sections, the rewritten headings.
    await setPrefs(c.env, learnedStructure(next));
    // The incidents removed teach the curation what to leave out next time (the latest 60).
    const gone = before.events.filter((e) => p.data.removed?.includes(e.id)).map((e) => `${e.title} — ${e.summary}`.slice(0, 220));
    if (gone.length) {
      const g = await getGuide(c.env);
      await setPrefs(c.env, { electionRejected: [...gone, ...(g.prefs.electionRejected ?? [])].slice(0, 60) });
    }
    if (n) await learn(c.env);
  };
  try {
    c.executionCtx.waitUntil(teach().catch((e) => console.error("[house-style]", e)));
  } catch {
    await teach().catch(() => undefined);
  }
  return c.json({ ok: true, content: next, html: await page(c.env, next, new URL(c.req.url).origin) });
});

/** Edits to the quadrant's store carried in a page's save; they hold for every report and the next. */
async function applyRiskEdits(env: Env, d: { paths?: Record<string, string>; cycles?: Record<string, string>; removed?: string[] }): Promise<number> {
  let n = 0;
  // The approval chip is applied after the corrections (a correction approves a point; an explicit "No" stands).
  const entries = [...Object.entries(d.paths ?? {}), ...Object.entries(d.cycles ?? {})].sort(([a], [b]) => Number(a.endsWith(".approved")) - Number(b.endsWith(".approved")));
  if (d.cycles?.["rpall.approve"] === "Yes") n += await approveAll(env, "0000-01-01", "9999-12-31");
  for (const [path, v] of entries) {
    const k = path.split(".");
    if (k[0] === "rp" && k.length === 3 && (await editRiskPoint(env, k[1], k[2], v))) n++;
    if (k[0] === "rm" && k.length === 3 && (await editMonthReading(env, k[1], k[2], v))) n++;
  }
  const gone = (d.removed ?? []).filter((x) => x.startsWith("rp:")).map((x) => x.slice(3));
  if (gone.length) n += await removeRiskPoints(env, gone);
  for (const k of Object.keys(d.paths ?? {})) if (/^r[pm]\./.test(k)) delete d.paths![k];
  for (const k of Object.keys(d.cycles ?? {})) if (/^(r[pm]|rpall)\./.test(k)) delete d.cycles![k];
  return n;
}

/** The observatory's collection: one step (a batch of coverage read and placed, or a month's reading written). */
electionReportsRouter.post("/risk/step", requireAdmin, async (c) => {
  const r = await riskStep(c.env, { max: 60 });
  return c.json(r);
});
electionReportsRouter.get("/risk/status", requireAdmin, async (c) => c.json(await riskStatus(c.env)));
const addPointSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.enum(["statement", "development"]),
  theme: z.string().max(20),
  title: z.string().min(3).max(160),
  detail: z.string().max(800).default(""),
  risk: z.string().max(20),
  x: z.number().min(0).max(10),
  y: z.number().min(0).max(10),
  source: z.string().max(120).optional(),
  url: z.string().max(500).optional(),
});
electionReportsRouter.post("/risk/points", requireAdmin, async (c) => {
  const p = addPointSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid development" }, 400);
  return c.json({ id: await addRiskPoint(c.env, p.data) });
});

electionReportsRouter.post("/:id/share", requireAdmin, async (c) => {
  const row = await getElectionReport(c.env, c.req.param("id") ?? "");
  if (!row?.content) return c.json({ error: "This report is not ready to share" }, 400);
  const existing = await activeShare(c.env, row.id);
  if (existing) return c.json({ path: `/shared-election/${existing.token}` });
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await c.env.DB.prepare("INSERT INTO election_report_shares (token, report_id, created_by, created_at) VALUES (?,?,?,?)").bind(token, row.id, c.get("userId"), new Date().toISOString()).run();
  return c.json({ path: `/shared-election/${token}` });
});
electionReportsRouter.delete("/:id/share", requireAdmin, async (c) => {
  await ensureElectionReportTables(c.env);
  await c.env.DB.prepare("UPDATE election_report_shares SET revoked_at = ? WHERE report_id = ? AND revoked_at IS NULL").bind(new Date().toISOString(), c.req.param("id") ?? "").run();
  return c.json({ ok: true });
});

/** The published link: anyone with it, no account. */
export const publicElectionReportsRouter = new Hono<{ Bindings: Env }>();
/** The live dashboard's published link: the map and graphs as they stand now, for anyone with it. */
publicElectionReportsRouter.get("/live/:token", async (c) => {
  await ensureIncidentStore(c.env);
  const s = await c.env.DB.prepare("SELECT days FROM election_live_shares WHERE token = ? AND revoked_at IS NULL").bind(c.req.param("token")).first<{ days: number }>();
  if (!s) return c.json({ error: "This link is not active" }, 404);
  const out = await livePage(c.env, new URL(c.req.url).origin, s.days, false, execCtx(c));
  return c.json({ title: "Kenya 2027 · Political violence and incitement (live)", from: out.from, to: out.to, html: out.html });
});
publicElectionReportsRouter.get("/:token", async (c) => {
  await ensureElectionReportTables(c.env);
  const s = await c.env.DB.prepare("SELECT report_id FROM election_report_shares WHERE token = ? AND revoked_at IS NULL").bind(c.req.param("token")).first<{ report_id: string }>();
  const row = s ? await getElectionReport(c.env, s.report_id) : null;
  if (!row?.content) return c.json({ error: "This link is not active" }, 404);
  const content = JSON.parse(row.content) as ElectionContent;
  return c.json({ title: titleOf(content), from: content.from, to: content.to, html: await page(c.env, content, new URL(c.req.url).origin) });
});
