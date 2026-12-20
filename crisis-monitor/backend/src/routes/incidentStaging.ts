import { touchesCodedFields } from "../lib/incidentCodebook";
import { recodeIncidentIds } from "../lib/incidentRecoder";
import { Hono } from "hono";
import { z } from "zod";
import { all, first, run, batchRun, nowIso } from "../db";
import { newId } from "../ids";
import { requireAuth, requireAdmin, type AuthedVariables } from "../middleware";
import { teach } from "../lib/training";
import { teacher } from "./training";
import type { Env } from "../bindings";
import { ensureStagingTable, stageIncidents } from "../incidentStaging";
import { ensureTaxonomyTable, runScript, validTaxonomyBody } from "../lib/stagingScript";
import { runAiCommand } from "../lib/stagingAi";
import { learnedTaxonomy, refreshLearnedTaxonomy } from "../lib/afrilensTaxonomy";
import { incidentInsertStatement, SIMPLE_INCIDENT_FIELDS } from "./incidents";
import { enrichPending } from "../lib/incidentVerify";
import { advanceReview, cancelJob, fillPendingRows, getReviewSettings, isReviewCountry, listJobs, queueCountries, readsToday, reviewCountryName, saveReviewSettings } from "../lib/reviewCollector";
import { AFRICA_GEO_COUNTRIES, MIDDLE_EAST_CODES } from "../lib/africaGeo";
import { GLOBAL_CODES, coverageRegion } from "../lib/globalCoverage";

export const incidentStagingRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
incidentStagingRouter.use("*", requireAuth, requireAdmin);
incidentStagingRouter.use("*", async (c, next) => {
  await ensureStagingTable(c.env);
  await next();
});

/** One line per day: how many rows are waiting, approved, rejected or already pushed. */
incidentStagingRouter.get("/batches", async (c) => {
  const rows = await all(
    c.env.DB,
    `SELECT batch_date,
            SUM(status = 'pending') AS pending, SUM(status = 'approved') AS approved,
            SUM(status = 'rejected') AS rejected, SUM(status = 'pushed') AS pushed, COUNT(*) AS total
       FROM incident_staging GROUP BY batch_date ORDER BY batch_date DESC LIMIT 120`
  );
  return c.json(rows);
});

incidentStagingRouter.get("/", async (c) => {
  const date = c.req.query("date");
  const status = c.req.query("status");
  const job = c.req.query("job");
  const where: string[] = [];
  const params: unknown[] = [];
  if (date) { where.push("batch_date = ?"); params.push(date); }
  // A week's review (13 Dec 2026): every day's batch from ?from= to ?to= (YYYY-MM-DD).
  const from = c.req.query("from"), to = c.req.query("to");
  if (from && to && !date) { where.push("batch_date BETWEEN ? AND ?"); params.push(from, to); }
  // A country collection's incidents: rows it created, and older rows it added a source to (lib/reviewCollector.ts).
  if (job) { where.push("instr(row_json, ?) > 0"); params.push(`"${job}"`); }
  if (status) { where.push("status = ?"); params.push(status); }
  const rows = await all<Record<string, unknown>>(
    c.env.DB,
    `SELECT id, batch_date, status, row_json, source_url, source_title, source_domain, confidence, geo_precision, quote, created_at, reviewed_at, pushed_at
       FROM incident_staging ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY batch_date DESC, created_at LIMIT 5000`,
    params
  );
  return c.json(rows.map((r) => ({ ...r, row: JSON.parse(String(r.row_json)), row_json: undefined })));
});

/** Collects now (instead of waiting for the daily run). `hours` looks back that far, default 24. */
incidentStagingRouter.post("/collect", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const hours = Math.min(Math.max(Number(body?.hours) || 24, 1), 24 * 14);
  const result = await stageIncidents(c.env, { sinceIso: new Date(Date.now() - hours * 3600_000).toISOString() });
  return c.json(result);
});

const patchSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  row: z.record(z.unknown()).optional(),
});

incidentStagingRouter.patch("/:id", async (c) => {
  const parsed = patchSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const cur = await first<{ row_json: string; status: string; source_title: string | null; quote: string | null }>(c.env.DB, `SELECT row_json, status, source_title, quote FROM incident_staging WHERE id = ?`, [c.req.param("id")]);
  if (!cur) return c.json({ error: "Not found" }, 404);
  await learnFromReview(c.env, c.req.param("id"), cur, parsed.data, c.get("userId"), c.get("role")).catch((err) => console.error("[training] learning from the review failed", err));
  const pushed = cur.status === "pushed";
  if (pushed && parsed.data.status) return c.json({ error: "Already pushed to the database" }, 409);
  const merged = parsed.data.row ? { ...JSON.parse(cur.row_json), ...parsed.data.row } : JSON.parse(cur.row_json);
  const status = pushed ? "pushed" : parsed.data.status ?? cur.status;
  // A pushed row lives on in the incident database: carry the edit across so both stay in step.
  if (pushed && parsed.data.row) {
    const id = c.req.param("id");
    const live = await first<{ id: string; occurred_date: string | null; occurred_time: string | null }>(
      c.env.DB,
      `SELECT id, occurred_date, occurred_time FROM incidents WHERE raw_row LIKE ? LIMIT 1`,
      [`%"staging_id":"${id.replace(/[^\w-]/g, "")}"%`]
    );
    if (live) {
      const d = parsed.data.row as Record<string, unknown>;
      const sets: string[] = [];
      const ps: unknown[] = [];
      for (const f of SIMPLE_INCIDENT_FIELDS) if (d[f] !== undefined) { sets.push(`${f} = ?`); ps.push(d[f]); }
      if (d.date !== undefined) { sets.push("occurred_date = ?"); ps.push(d.date); }
      if (d.time !== undefined) { sets.push("occurred_time = ?"); ps.push(d.time); }
      if (touchesCodedFields(d)) sets.push("tactic_code = NULL", "operation_code = NULL", "sector_code = NULL", "actor_code = NULL");
      if (sets.length) await c.env.DB.prepare(`UPDATE incidents SET ${sets.join(", ")} WHERE id = ?`).bind(...ps, live.id).run();
      if (touchesCodedFields(d)) await recodeIncidentIds(c.env, [live.id]);
    }
  }
  await run(
    c.env.DB,
    `UPDATE incident_staging SET row_json = ?, status = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?`,
    [JSON.stringify(merged), status, nowIso(), c.get("userId"), c.req.param("id")]
  );
  return c.json({ ok: true });
});

/**
 * Training (lib/training.ts): what an analyst's decision in the review teaches. A rejection teaches that the item is
 * not an incident; a corrected place (with its point) teaches where that place is; a changed category, actor or tactic
 * becomes a worked example. Approving as it stands teaches nothing new (it is in the dataset).
 */
async function learnFromReview(
  env: Env,
  id: string,
  cur: { row_json: string; status: string; source_title: string | null; quote: string | null },
  change: { status?: string; row?: Record<string, unknown> },
  userId: string,
  role: string
): Promise<void> {
  const before = JSON.parse(cur.row_json) as Record<string, unknown>;
  const who = await teacher(env, userId, role);
  if (!who) return;
  const country = typeof before.country === "string" ? before.country : null;
  const subject = (cur.source_title || String(before.details ?? "")).trim();
  const base = { origin: "correction" as const, authorId: who.id, authorName: who.name, ref: `staging:${id}` };
  if (change.status === "rejected" && subject.length >= 8) await teach(env, { ...base, kind: "not_incident", country, subject: subject.slice(0, 400), note: "Rejected in the daily review" });
  const d = change.row;
  if (!d) return;
  const after = { ...before, ...d };
  const lat = Number(after.latitude), lon = Number(after.longitude);
  const placeName = String(after.precise_location ?? after.city ?? "").trim();
  const moved = (d.latitude !== undefined || d.longitude !== undefined || d.city !== undefined || d.precise_location !== undefined) && (lat !== Number(before.latitude) || lon !== Number(before.longitude));
  if (moved && placeName.length >= 2 && Number.isFinite(lat) && Number.isFinite(lon))
    await teach(env, { ...base, kind: "place", country: String(after.country ?? country ?? "") || null, subject: placeName, detail: { lat, lon, label: placeName, admin1: typeof after.province === "string" ? after.province : undefined }, note: "Corrected in the daily review" });
  const recoded = ["sector", "actor", "tactic", "operation"].some((k) => d[k] !== undefined && d[k] !== before[k]);
  if ((recoded || moved || d.date !== undefined) && subject.length >= 8)
    await teach(env, {
      ...base,
      kind: "example",
      country: String(after.country ?? country ?? "") || null,
      subject: subject.slice(0, 400),
      detail: { place: placeName || undefined, country: after.country, note: [after.sector && `sector ${after.sector}`, after.actor && `actor ${after.actor}`, after.tactic && `tactic ${after.tactic}`, d.date !== undefined && `dated ${after.date}`].filter(Boolean).join("; ") },
      note: "Corrected in the daily review",
    });
}

const idsSchema = z.object({ ids: z.array(z.string()).min(1).max(5000), status: z.enum(["pending", "approved", "rejected"]) });
incidentStagingRouter.post("/set-status", async (c) => {
  const parsed = idsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { ids, status } = parsed.data;
  // Training: rows rejected in bulk teach what is not an incident (the first 200).
  if (status === "rejected") {
    for (const id of ids.slice(0, 200)) {
      const cur = await first<{ row_json: string; status: string; source_title: string | null; quote: string | null }>(c.env.DB, `SELECT row_json, status, source_title, quote FROM incident_staging WHERE id = ?`, [id]);
      if (cur && cur.status !== "rejected") await learnFromReview(c.env, id, cur, { status }, c.get("userId"), c.get("role")).catch(() => undefined);
    }
  }
  await batchRun(
    c.env.DB,
    ids.map((id) => ({ sql: `UPDATE incident_staging SET status = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ? AND status != 'pushed'`, params: [status, nowIso(), c.get("userId"), id] }))
  );
  return c.json({ ok: true });
});

/** Pushes every APPROVED row (optionally only those of one day) into the incidents table as one upload batch. */
incidentStagingRouter.post("/push", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const date: string | undefined = typeof body?.date === "string" ? body.date : undefined;
  // `ids`: push only these (the approved among them), e.g. one country's collection.
  const ids: string[] | undefined = Array.isArray(body?.ids) ? (body.ids as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 2000) : undefined;
  let rows: { id: string; row_json: string }[] = [];
  if (ids) {
    // D1 binds at most 100 values a query.
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      rows.push(...(await all<{ id: string; row_json: string }>(c.env.DB, `SELECT id, row_json FROM incident_staging WHERE status = 'approved' AND id IN (${part.map(() => "?").join(",")})`, part)));
    }
  } else rows = await all<{ id: string; row_json: string }>(c.env.DB, `SELECT id, row_json FROM incident_staging WHERE status = 'approved' ${date ? "AND batch_date = ?" : ""} LIMIT 2000`, date ? [date] : []);
  if (rows.length === 0) return c.json({ pushed: 0 });
  const ownerId = c.get("userId");
  const batchId = newId();
  const now = nowIso();
  const label = `Daily review ${date ?? now.slice(0, 10)}`;
  const statements = rows.map((r) => {
    const row = JSON.parse(r.row_json) as Record<string, unknown>;
    // The incident table has columns for the core fields; everything else the review filled (categories,
    // casualty breakdowns, humanitarian columns, reliability, sources) travels in raw_row so nothing is lost.
    const extra = Object.fromEntries(Object.entries(row).filter(([k, v]) => v != null && v !== "" && !k.startsWith("_") && !CORE_FIELDS.has(k)));
    const sources = Array.isArray(row._sources) ? row._sources : undefined;
    return incidentInsertStatement({ ...row, raw: { source: "daily-review", staging_id: r.id, ...extra, ...(sources ? { sources } : {}) } }, ownerId, batchId, now);
  });
  await batchRun(c.env.DB, [
    ...statements,
    { sql: `INSERT INTO incident_uploads (id, owner_id, label, row_count, created_at) VALUES (?,?,?,?,?)`, params: [batchId, ownerId, label, rows.length, now] },
    ...rows.map((r) => ({ sql: `UPDATE incident_staging SET status = 'pushed', pushed_at = ? WHERE id = ?`, params: [now, r.id] })),
  ]);
  return c.json({ pushed: rows.length, batch_id: batchId });
});

const CORE_FIELDS = new Set<string>([...SIMPLE_INCIDENT_FIELDS, "date", "time"]);

// ── Country-by-country collection (lib/reviewCollector.ts) ───────────────

const reviewCountries = () =>
  [...new Set([...Object.keys(AFRICA_GEO_COUNTRIES), ...MIDDLE_EAST_CODES])]
    .map((code) => ({ code, name: reviewCountryName(code), region: MIDDLE_EAST_CODES.has(code) ? "Middle East" : GLOBAL_CODES.has(code) ? coverageRegion(code) : "Africa" }))
    .sort((a, b) => a.name.localeCompare(b.name));

/** The collection queue, the daily settings and how much of today's reading allowance is used. */
incidentStagingRouter.get("/review/jobs", async (c) => {
  const [jobs, settings, used] = await Promise.all([listJobs(c.env), getReviewSettings(c.env), readsToday(c.env)]);
  return c.json({ jobs, settings, readsToday: used, countries: reviewCountries() });
});

const queueSchema = z.object({ countries: z.array(z.string().length(2)).min(1).max(30), hours: z.number().int().min(6).max(168).default(24) });
/** Queues countries for collection, in the order given. */
incidentStagingRouter.post("/review/jobs", async (c) => {
  const parsed = queueSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const bad = parsed.data.countries.filter((x) => !isReviewCountry(x.toUpperCase()));
  if (bad.length) return c.json({ error: `Not a covered country: ${bad.join(", ")}` }, 400);
  const jobs = await queueCountries(c.env, parsed.data.countries, parsed.data.hours, c.get("userId") ?? null);
  return c.json({ queued: jobs.length, jobs }, 201);
});

incidentStagingRouter.post("/review/jobs/:id/cancel", async (c) => c.json({ ok: await cancelJob(c.env, c.req.param("id")) }));

/** Advances the queue a little: called by the page every few seconds while the review is open. */
incidentStagingRouter.post("/review/advance", async (c) => c.json(await advanceReview(c.env, Date.now() + 25_000, 6)));

const settingsSchema = z.object({
  dailyCountries: z.array(z.string().length(2)).max(30),
  dailyReads: z.number().int().min(0).max(2000),
  useTaxonomy: z.boolean().optional(),
  taxonomy: z.string().max(200).nullable().optional(),
});
incidentStagingRouter.put("/review/settings", async (c) => {
  const parsed = settingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const current = await getReviewSettings(c.env);
  return c.json(await saveReviewSettings(c.env, { ...current, ...parsed.data, useTaxonomy: parsed.data.useTaxonomy ?? current.useTaxonomy, taxonomy: parsed.data.taxonomy === undefined ? current.taxonomy : parsed.data.taxonomy }));
});

/* ── Verify and complete (lib/incidentVerify.ts) ───────────────────────── */

const verifySchema = z.object({ ids: z.array(z.string()).max(200).optional() });
/** Corroborates and completes pending rows a few at a time (the page calls it until nothing is left): the given rows
 *  (again, even if done before), or those not yet done. */
incidentStagingRouter.post("/review/verify", async (c) => {
  const parsed = verifySchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const r = await enrichPending(c.env, { ids: parsed.data.ids, limit: 3, deadline: Date.now() + 22_000 });
  return c.json(r);
});

/* ── Afrilens taxonomy: fill rows already in the review ───────────────────── */

const fillSchema = z.object({ ids: z.array(z.string()).max(500).optional(), date: z.string().optional(), overwrite: z.boolean().optional() });
/**
 * Fills pending rows a few at a time (the page calls it until nothing is left): the given rows, or the pending rows
 * (of a day, if given) not yet filled. The taxonomy columns are set in Afrilens's terms; locations, category,
 * weapon, counts, coordinates and reliability only where blank (lib/reviewCollector.ts fillPendingRows).
 */
incidentStagingRouter.post("/taxonomy-fill", async (c) => {
  const parsed = fillSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const r = await fillPendingRows(c.env, { ids: parsed.data.ids, date: parsed.data.date, overwrite: parsed.data.overwrite, limit: 8 });
  if (r.error) return c.json({ error: r.error }, 503);
  return c.json({ coded: r.coded, remaining: r.remaining });
});

/** Rebuilds what the Lens has learned of the Afrilens taxonomy from the incident database (after a large import). */
incidentStagingRouter.post("/taxonomy-relearn", async (c) => {
  await refreshLearnedTaxonomy(c.env);
  const learnt = await learnedTaxonomy(c.env);
  return c.json({ ok: true, learned: !!learnt, chars: learnt?.length ?? 0 });
});

/** Saved incident-coding taxonomies, named so a review script can refer to them. */
incidentStagingRouter.get("/taxonomies", async (c) => {
  await ensureTaxonomyTable(c.env);
  const rows = await all(c.env.DB, `SELECT name, updated_at, updated_by FROM staging_taxonomies ORDER BY name`);
  return c.json(rows);
});

incidentStagingRouter.get("/taxonomies/:name", async (c) => {
  await ensureTaxonomyTable(c.env);
  const t = await first<{ name: string; body: string; updated_at: string }>(c.env.DB, `SELECT name, body, updated_at FROM staging_taxonomies WHERE name = ?`, [c.req.param("name")]);
  return t ? c.json(t) : c.json({ error: "Not found" }, 404);
});

incidentStagingRouter.put("/taxonomies/:name", async (c) => {
  await ensureTaxonomyTable(c.env);
  const name = c.req.param("name").trim();
  if (!/^[\w .-]{1,80}$/.test(name)) return c.json({ error: "Name: letters, numbers, spaces, dots and dashes, up to 80 characters." }, 400);
  const body = await c.req.json().then((b) => b?.body).catch(() => undefined);
  if (!validTaxonomyBody(body)) return c.json({ error: "The taxonomy is empty or longer than 20,000 characters." }, 400);
  await run(
    c.env.DB,
    `INSERT INTO staging_taxonomies (name, body, updated_at, updated_by) VALUES (?,?,?,?)
     ON CONFLICT(name) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    [name, body, nowIso(), c.get("userId")]
  );
  return c.json({ ok: true, name });
});

const scriptSchema = z.object({
  script: z.string().min(1).max(100_000),
  apply: z.boolean().default(false),
  batch_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const aiCommandSchema = z.object({
  prompt: z.string().min(1).max(100_000),
  row_ids: z.array(z.string().min(1).max(64)).min(1).max(50),
  taxonomy: z.string().min(1).max(80).nullable().optional(),
  apply: z.boolean().default(false),
});

/** Runs an analyst's instruction, in any words, over chosen rows. apply=false is a preview: nothing is saved. */
incidentStagingRouter.post("/ai-command", async (c) => {
  const parsed = aiCommandSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const result = await runAiCommand(c.env, {
    prompt: parsed.data.prompt,
    rowIds: parsed.data.row_ids,
    taxonomy: parsed.data.taxonomy ?? null,
    apply: parsed.data.apply,
    userId: c.get("userId") ?? null,
  });
  return c.json(result);
});

/** Runs a review script. apply=false is a preview: nothing is saved. */
incidentStagingRouter.post("/script", async (c) => {
  const parsed = scriptSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const result = await runScript(c.env, parsed.data.script, {
    apply: parsed.data.apply,
    batchDate: parsed.data.batch_date,
    userId: c.get("userId") ?? null,
  });
  return c.json(result);
});
