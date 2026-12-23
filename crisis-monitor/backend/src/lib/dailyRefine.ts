import type { Env } from "../bindings";
import { all, first, run, nowIso } from "../db";
import { mergeIncidentRows, safeRow, stageLiveCollection } from "../incidentStaging";
import { notify } from "./notifications";
import { fillPendingRows, getReviewSettings, queueCountries, finalizeRow, type ReviewRow } from "./reviewCollector";
import { completeness, enrichPending, ENRICH_VERSION } from "./incidentVerify";
import { placeIncidentRows } from "./incidentPlacement";
import { similarity } from "./incidentSimilarity";
import { sameIncidentWhere } from "./duplicateCheck";
import { resolveCountryCode } from "./africaGeo";
import { FILL_VERSION } from "./afrilensTaxonomy";
import { collectionClose, lastClosedDay } from "./collectionDay";

/**
 * The day's refined collection (23 Dec 2026: "at the end of every day: automatic collection of everything reported in
 * the media, automatic duplicate removal, the form filled with every detail (sector, operation, tactic, locations
 * with coordinates, casualty figures, everything), well drafted, with confidence levels; then a pop-up that the
 * day's refined collection is ready for analyst review, only once the form is robustly filled").
 *
 * Every incident the Lens records reaches the Daily Review as it comes in (stageLiveCollection, every five minutes),
 * and stays there after it leaves the map, until an analyst approves or rejects it. A collection day runs from 16:00
 * to 16:00 Nairobi time (lib/collectionDay.ts); at 16:00 this runs over the day that has just closed, a step per tick,
 * picking up where it left off, while the next day's collection carries on (that sweep is for what was missed, the
 * clean-up and the form; collecting and mapping go on all day):
 *   1. collect   — a last sweep of everything recorded, and a search of the daily countries' media over the day;
 *   2. dedupe    — the day's rows compared by the comparison rules (date, place, type, actors, toll, words), the AI
 *                  asked about the close calls; duplicates folded into one row with every source;
 *   3. fill      — the codebook (sector, operation, tactic), corroboration and AI completion from every source with
 *                  evidence, and the AI placing (country, province, coordinates checked against the boundaries);
 *   4. check     — every row's completeness measured; a row with gaps is read and filled again (twice at most), a row
 *                  without coordinates or codebook placed and coded again; the confidence (Admiralty grading and
 *                  the analyst confidence) set on every row;
 *   5. ready     — the admins are told, in the bell and as a pop-up, with how complete the day's form is.
 * If it is not done by 18:00 in Nairobi it says so in the notice, with what is still incomplete, rather than
 * keeping the analyst waiting.
 */
/** How long after the 16:00 close the sweep may take before it announces what it has. */
const GIVE_UP_MS = 2 * 3600_000;
/** A row at or above this completeness (per cent of the form's applicable fields) counts as robustly filled. */
export const ROBUST = 85;
const MAX_TRIES = 2;

type Phase = "collect" | "dedupe" | "fill" | "check" | "ready";
interface RefineState {
  phase: Phase;
  startedAt: string;
  collectAt?: string;
  merged?: number;
  notes?: string[];
}

const key = (day: string) => `daily_refine:${day}`;

async function getState(env: Env, day: string): Promise<RefineState | null> {
  const r = await first<{ value: string }>(env.DB, "SELECT value FROM lens_state WHERE key = ?", [key(day)]).catch(() => null);
  try {
    return r ? (JSON.parse(r.value) as RefineState) : null;
  } catch {
    return null;
  }
}
async function setState(env: Env, day: string, s: RefineState): Promise<void> {
  await run(env.DB, "INSERT INTO lens_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key(day), JSON.stringify(s)]);
}

interface DayRow {
  id: string;
  row: Record<string, unknown>;
  source_url: string | null;
  source_title: string | null;
  source_domain: string | null;
}
async function dayRows(env: Env, day: string): Promise<DayRow[]> {
  const rows = await all<{ id: string; row_json: string; source_url: string | null; source_title: string | null; source_domain: string | null }>(
    env.DB,
    `SELECT id, row_json, source_url, source_title, source_domain FROM incident_staging WHERE batch_date = ? AND status = 'pending' ORDER BY created_at`,
    [day]
  );
  return rows.map((r) => ({ ...r, row: safeRow(r.row_json) as Record<string, unknown> }));
}

/** One step of the day's refinement, if it is due; `now` for tests. Returns the phase reached. */
export async function refineDailyIfDue(env: Env, deadline: number, now = Date.now()): Promise<Phase | null> {
  // The batch that closed last (16:00 Nairobi); a batch older than a day is left as it is.
  const day = lastClosedDay(now);
  if (now - collectionClose(day) > 86_400_000) return null;
  let s = (await getState(env, day)) ?? { phase: "collect" as Phase, startedAt: nowIso() };
  if (s.phase === "ready") return "ready";
  const late = now - collectionClose(day) >= GIVE_UP_MS;

  if (s.phase === "collect") {
    if (!s.collectAt) {
      await stageLiveCollection(env).catch((err) => console.error("[refine] live collection failed", err));
      const { dailyCountries } = await getReviewSettings(env);
      // A last search of the daily countries' media over the whole collection day, into this batch.
      if (dailyCountries.length) await queueCountries(env, dailyCountries, 24, null, "daily", day).catch(() => []);
      s = { ...s, collectAt: nowIso() };
      await setState(env, day, s);
      return "collect";
    }
    // The searches run on the review's own schedule; they are waited for up to an hour.
    const busy = await first<{ n: number }>(env.DB, `SELECT COUNT(*) AS n FROM review_jobs WHERE status IN ('queued', 'running') AND created_at >= ?`, [s.collectAt]).catch(() => ({ n: 0 }));
    if (Number(busy?.n ?? 0) > 0 && Date.now() - Date.parse(s.collectAt) < 3600_000 && !late) return "collect";
    await stageLiveCollection(env).catch(() => 0);
    s = { ...s, phase: "dedupe" };
    await setState(env, day, s);
  }

  if (s.phase === "dedupe") {
    const merged = await dedupeDay(env, day, deadline);
    s = { ...s, phase: "fill", merged: (s.merged ?? 0) + merged };
    await setState(env, day, s);
    if (Date.now() > deadline) return "dedupe";
  }

  if (s.phase === "fill") {
    const left = await fillDay(env, day, deadline);
    if (left > 0 && !late) return "fill";
    s = { ...s, phase: "check" };
    await setState(env, day, s);
    if (Date.now() > deadline) return "fill";
  }

  if (s.phase === "check") {
    const { redo, rows } = await checkDay(env, day, deadline);
    if (redo > 0 && !late) return "check";
    await announce(env, day, rows, s, late && redo > 0);
    s = { ...s, phase: "ready" };
    await setState(env, day, s);
    return "ready";
  }
  return s.phase;
}

/** The day's rows compared two by two; duplicates folded into the fuller row (all sources kept). Returns how many went. */
export async function dedupeDay(env: Env, day: string, deadline: number, askBudget = 25): Promise<number> {
  const rows = await dayRows(env, day);
  const rec = (r: DayRow) => {
    const x = r.row;
    const n = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
    const deaths = ["total_killed", "civilian_death_unknown", "civilian_death_male", "civilian_death_female", "civilian_death_child"].map((k) => n(x[k])).filter((v): v is number => v != null);
    return {
      date: String(x.date ?? day).slice(0, 10), lat: n(x.latitude), lon: n(x.longitude), precision: x.precise_location || x.city ? "place" : "region",
      countryCode: resolveCountryCode(String(x.country ?? "")), category: (x.sector as string) ?? null, tactic: (x.tactic as string) ?? null,
      deaths: n(x.total_killed) ?? (deaths.length ? deaths.reduce((a, b) => a + b, 0) : null), actors: (x.actor as string) ?? null,
      place: ((x.precise_location ?? x.city ?? x.suburb) as string) ?? null, admin1: (x.province as string) ?? null, description: String(x.details ?? ""),
    };
  };
  const gone = new Set<string>();
  let asked = 0;
  let merged = 0;
  for (let i = 0; i < rows.length; i++) {
    if (Date.now() > deadline) break;
    const a = rows[i];
    if (gone.has(a.id)) continue;
    const ra = rec(a);
    for (let j = i + 1; j < rows.length; j++) {
      const b = rows[j];
      if (gone.has(b.id)) continue;
      const rb = rec(b);
      if (ra.countryCode && rb.countryCode && ra.countryCode !== rb.countryCode && (ra.lat == null || rb.lat == null)) continue;
      const s = similarity(ra, rb);
      let same = s.verdict === "same";
      if (s.verdict == null && asked < askBudget) {
        asked++;
        const v = await sameIncidentWhere(
          env,
          { description: ra.description, date: ra.date, place: ra.place, category: ra.category },
          [{ id: b.id, kind: "report", date: rb.date, place: rb.place, category: rb.category, description: rb.description, lat: rb.lat ?? 0, lon: rb.lon ?? 0, precision: rb.precision, rule: `similarity ${s.score} (${s.why})` }]
        ).catch(() => null);
        same = v?.match.id === b.id;
      }
      if (!same) continue;
      // The fuller row is kept; the other's sources, figures and details folded in.
      const [keep, drop] = completeness(a.row).score >= completeness(b.row).score ? [a, b] : [b, a];
      const withSrc = (r: DayRow) => {
        const list = Array.isArray(r.row._sources) ? [...(r.row._sources as { url: string }[])] : [];
        if (r.source_url && !list.some((x) => x.url === r.source_url)) list.push({ url: r.source_url, domain: r.source_domain ?? "", title: r.source_title, kind: "news", name: r.source_domain ?? r.source_url, grade: "F", via: "coded", published: null } as never);
        return { ...r.row, _sources: list };
      };
      keep.row = { ...(mergeIncidentRows(withSrc(keep) as never, withSrc(drop) as never) as unknown as Record<string, unknown>), _enriched: undefined };
      await run(env.DB, `UPDATE incident_staging SET row_json = ? WHERE id = ? AND status = 'pending'`, [JSON.stringify(keep.row), keep.id]);
      await run(env.DB, `DELETE FROM incident_staging WHERE id = ? AND status = 'pending'`, [drop.id]);
      gone.add(drop.id);
      merged++;
      if (drop === a) break;
    }
  }
  if (merged) console.log(`[refine] ${day}: ${merged} duplicate row(s) folded`);
  return merged;
}

/** Codebook, corroboration and completion, and placing, for the day's rows. Returns how many rows still wait. */
async function fillDay(env: Env, day: string, deadline: number): Promise<number> {
  const rows = await dayRows(env, day);
  const notFilled = rows.filter((r) => r.row._filled !== FILL_VERSION).map((r) => r.id);
  const notEnriched = rows.filter((r) => r.row._enriched !== ENRICH_VERSION).map((r) => r.id);
  for (let k = 0; k < notFilled.length && Date.now() < deadline - 20_000; k += 8) await fillPendingRows(env, { ids: notFilled.slice(k, k + 8), limit: 8 }).catch(() => null);
  if (notEnriched.length && Date.now() < deadline - 20_000) await enrichPending(env, { ids: notEnriched.slice(0, 30), limit: 30, deadline: deadline - 15_000 }).catch(() => null);
  if (Date.now() < deadline - 20_000) await placeIncidentRows(env, 20).catch(() => null);
  const after = await dayRows(env, day);
  const unplaced = await first<{ n: number }>(env.DB, `SELECT COUNT(*) AS n FROM incident_staging WHERE batch_date = ? AND status = 'pending' AND ai_place IS NULL`, [day]).catch(() => ({ n: 0 }));
  return after.filter((r) => r.row._filled !== FILL_VERSION || r.row._enriched !== ENRICH_VERSION).length + Number(unplaced?.n ?? 0);
}

/** What a robustly filled row must have, beyond the completeness score. */
export function rowShortfalls(row: Record<string, unknown>): string[] {
  const blank = (v: unknown) => v == null || (typeof v === "string" && !v.trim());
  const out: string[] = [];
  if (blank(row.latitude) || blank(row.longitude)) out.push("coordinates");
  for (const f of ["sector", "operation", "tactic", "details", "date", "country"]) if (blank(row[f])) out.push(f);
  if (blank(row.province) && blank(row.city) && blank(row.precise_location)) out.push("location");
  if (blank(row.reliability_code)) out.push("confidence");
  const c = completeness(row);
  if (c.score < ROBUST) out.push(...c.gaps.filter((g) => !out.includes(g)));
  return out;
}

/** Rows not yet robustly filled are filled again (twice at most). Returns how many were sent back, and the rows. */
async function checkDay(env: Env, day: string, deadline: number): Promise<{ redo: number; rows: DayRow[] }> {
  const rows = await dayRows(env, day);
  const weak = rows.filter((r) => rowShortfalls(r.row).length && Number(r.row._refineTries ?? 0) < MAX_TRIES);
  for (const r of weak) {
    if (Date.now() > deadline - 20_000) break;
    const tries = Number(r.row._refineTries ?? 0) + 1;
    const short = rowShortfalls(r.row);
    await run(env.DB, `UPDATE incident_staging SET row_json = json_set(row_json, '$._refineTries', ?) WHERE id = ?`, [tries, r.id]);
    if (short.some((f) => ["sector", "operation", "tactic"].includes(f))) await fillPendingRows(env, { ids: [r.id], overwrite: true, limit: 1 }).catch(() => null);
    if (short.includes("coordinates") || short.includes("location")) await run(env.DB, `UPDATE incident_staging SET ai_place = NULL WHERE id = ?`, [r.id]);
    await enrichPending(env, { ids: [r.id], limit: 1, deadline: deadline - 15_000 }).catch(() => null);
    // The grading and confidence set on every row, from its sources.
    const cur = await first<{ row_json: string; confidence: string | null }>(env.DB, `SELECT row_json, confidence FROM incident_staging WHERE id = ?`, [r.id]);
    if (cur) {
      const row = safeRow(cur.row_json) as Record<string, unknown>;
      if (!row.reliability_code && Array.isArray(row._sources) && row._sources.length) {
        const conf = cur.confidence === "high" || cur.confidence === "medium" || cur.confidence === "low" ? cur.confidence : undefined;
        const done = finalizeRow({ ...(row as unknown as ReviewRow), _confidence: (row._confidence as ReviewRow["_confidence"]) ?? conf });
        await run(env.DB, `UPDATE incident_staging SET row_json = ? WHERE id = ? AND status = 'pending'`, [JSON.stringify(done), r.id]);
      }
    }
  }
  if (weak.some((r) => rowShortfalls(r.row).some((f) => f === "coordinates" || f === "location"))) await placeIncidentRows(env, 20).catch(() => null);
  return { redo: weak.length, rows: await dayRows(env, day) };
}

/** The notice to the admins: in the bell, shown as a pop-up by the app. */
async function announce(env: Env, day: string, rows: DayRow[], s: RefineState, unfinished: boolean): Promise<void> {
  const scores = rows.map((r) => completeness(r.row).score);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 100;
  const robust = rows.filter((r) => !rowShortfalls(r.row).length).length;
  const conf = (l: string) => rows.filter((r) => String(r.row.reliability_code ?? "").endsWith(l)).length;
  const sources = rows.reduce((n, r) => n + (Array.isArray(r.row._sources) ? r.row._sources.length : 1), 0);
  const body = rows.length
    ? `${rows.length} incident${rows.length === 1 ? "" : "s"} from ${sources} source${sources === 1 ? "" : "s"}, ${s.merged ?? 0} duplicate${s.merged === 1 ? "" : "s"} removed. ` +
      `Form ${avg}% complete on average; ${robust} of ${rows.length} fully filled.` +
      (rows.some((r) => r.row.reliability_code) ? ` Confidence: ${conf("1") + conf("2")} confirmed or probably true, ${conf("3")} possibly true, ${conf("4") + conf("5") + conf("6")} doubtful or unconfirmed.` : "") +
      (unfinished ? ` ${rows.length - robust} row(s) still have gaps the sources do not fill; they are marked in the review.` : "")
    : "Nothing new was collected today.";
  const admins = await all<{ id: string }>(env.DB, `SELECT id FROM users WHERE role = 'admin' AND COALESCE(disabled, 0) = 0`);
  for (const a of admins) await notify(env, a.id, { kind: "daily_review_ready", title: `The day's refined collection is ready for analyst review (${day})`, body, linkKind: "daily_review", linkId: day });
  console.log(`[refine] ${day} ready: ${body}`);
  void (await run(env.DB, "INSERT INTO lens_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [`daily_refine_summary:${day}`, JSON.stringify({ rows: rows.length, avg, robust, at: nowIso() })]));
}
