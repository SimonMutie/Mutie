import type { Env } from "../bindings";
import { all, run } from "../db";
import { countryName, distanceKm, resolveCountryCode } from "./africaGeo";
import { aiPlaceRecord, isShipAtSea, placingProblem } from "./aiPlacement";
import { readArticle } from "./articleReader";

/**
 * The AI placer (lib/aiPlacement.ts) over the incident rows the map draws (23 Dec 2026): the daily review's rows
 * still waiting, and the rows the Lens pushed from the review into the incident database in the last 45 days.
 * Rows uploaded by clients or entered by analysts are theirs and are not touched. Each row is placed once
 * (`ai_place`); rows whose point the boundaries already contradict (wrong country, wrong province, a ship on land)
 * go first, then the newest. A corrected row keeps a note of what changed and why.
 */
const PER_TICK = 25;
const DAYS = 45;
let columns = false;

type Fields = { country: string; province: string | null; county: string | null; city: string | null; precise_location: string | null; latitude: number | null; longitude: number | null; details: string | null };

const placeOf = (f: Fields) => f.precise_location || f.city || null;

export async function placeIncidentRows(env: Env, budget = PER_TICK): Promise<{ placed: number; moved: number; uncertain: number }> {
  const out = { placed: 0, moved: 0, uncertain: 0 };
  if (!columns) {
    for (const t of ["incident_staging", "incidents"]) {
      try {
        await env.DB.prepare(`ALTER TABLE ${t} ADD COLUMN ai_place TEXT`).run();
      } catch {
        // already there, or no such table yet
      }
    }
    columns = true;
  }
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);
  type Job = { table: "staging" | "db"; id: string; f: Fields; raw: Record<string, unknown> | null; url: string | null; title: string | null };
  const jobs: Job[] = [];
  const staged = await all<{ id: string; row_json: string; source_url: string | null; source_title: string | null }>(
    env.DB,
    `SELECT id, row_json, source_url, source_title FROM incident_staging WHERE ai_place IS NULL AND status != 'rejected' AND pushed_at IS NULL AND batch_date >= ? ORDER BY created_at DESC LIMIT 300`,
    [since]
  ).catch(() => []);
  for (const s of staged) {
    try {
      const r = JSON.parse(s.row_json) as Record<string, unknown>;
      jobs.push({ table: "staging", id: s.id, raw: r, url: s.source_url, title: s.source_title, f: fieldsOf(r) });
    } catch {
      // unreadable row
    }
  }
  const pushed = await all<Fields & { id: string; url: string | null }>(
    env.DB,
    `SELECT id, country, province, county, city, precise_location, latitude, longitude, details,
            CASE WHEN json_valid(raw_row) THEN COALESCE(json_extract(raw_row, '$.source_url'), json_extract(raw_row, '$.url')) END AS url
       FROM incidents WHERE ai_place IS NULL AND created_at >= ? AND json_valid(raw_row) AND json_extract(raw_row, '$.source') = 'daily-review'
      ORDER BY created_at DESC LIMIT 300`,
    [since]
  ).catch(() => []);
  for (const p of pushed) jobs.push({ table: "db", id: p.id, raw: null, url: p.url, title: null, f: p });

  const codeOf = (j: Job) => resolveCountryCode(j.f.country);
  const wrongNow = (j: Job) => {
    const code = codeOf(j);
    return !code || !!placingProblem({ countryCode: code, province: j.f.province, place: placeOf(j.f), lat: j.f.latitude, lon: j.f.longitude }, isShipAtSea(j.f.details ?? ""));
  };
  const order = [...jobs.filter(wrongNow), ...jobs.filter((j) => !wrongNow(j))];
  const mark = (j: Job, v: string) =>
    j.table === "staging" ? run(env.DB, `UPDATE incident_staging SET ai_place = ? WHERE id = ?`, [v, j.id]) : run(env.DB, `UPDATE incidents SET ai_place = ? WHERE id = ?`, [v, j.id]);

  for (const j of order) {
    if (out.placed >= budget) break;
    const code = codeOf(j);
    if (!code || !(j.f.details ?? "").trim()) {
      await mark(j, "skipped");
      continue;
    }
    out.placed++;
    const article = j.url ? await readArticle(j.url).catch(() => null) : null;
    const text = article?.text && article.text.length > 200 ? article.text : j.f.details ?? "";
    const res = await aiPlaceRecord(env, {
      description: j.f.details ?? "", title: article?.title ?? j.title, text, publishedAt: article?.publishedAt ?? null,
      record: { countryCode: code, province: j.f.province, district: j.f.county, place: placeOf(j.f), lat: j.f.latitude, lon: j.f.longitude },
    });
    if (!res) {
      out.placed--;
      break; // no model answered: the rest wait for a later tick
    }
    const moved = res.changed && (res.at.countryCode !== code || j.f.latitude == null || j.f.longitude == null || distanceKm(j.f.latitude, j.f.longitude, res.at.lat, res.at.lon) > 3);
    if (!moved) {
      if (res.uncertain) out.uncertain++;
      await mark(j, res.uncertain ? `uncertain: ${res.reason}`.slice(0, 300) : "ok");
      continue;
    }
    out.moved++;
    const a = res.at;
    const country = /^[A-Z]{2}$/.test(j.f.country.trim()) ? a.countryCode : countryName(a.countryCode);
    const next: Fields = {
      ...j.f,
      country,
      province: a.province ?? (a.countryCode === code ? j.f.province : null),
      county: a.district ?? (a.countryCode === code && a.province === j.f.province ? j.f.county : null),
      city: a.place ?? null,
      precise_location: a.place ?? null,
      latitude: a.lat,
      longitude: a.lon,
    };
    const was = [placeOf(j.f), j.f.province, j.f.country].filter(Boolean).join(", ");
    const note = `Placing corrected by the AI (was ${was}): ${res.reason}`.slice(0, 400);
    if (j.table === "staging") {
      const row = { ...j.raw!, country: next.country, province: next.province, county: next.county, city: next.city, precise_location: next.precise_location, latitude: next.latitude, longitude: next.longitude, _placeNote: note };
      await run(env.DB, `UPDATE incident_staging SET row_json = ?, ai_place = 'moved', geo_precision = ? WHERE id = ?`, [JSON.stringify(row), a.precision, j.id]);
    } else {
      await run(
        env.DB,
        `UPDATE incidents SET country = ?, province = ?, county = ?, city = ?, precise_location = ?, latitude = ?, longitude = ?, ai_place = ?,
           raw_row = CASE WHEN json_valid(raw_row) THEN json_set(raw_row, '$.place_note', ?) ELSE raw_row END WHERE id = ?`,
        [next.country, next.province, next.county, next.city, next.precise_location, next.latitude, next.longitude, "moved", note, j.id]
      );
    }
  }
  if (out.placed) console.log("[incident placing]", JSON.stringify(out));
  return out;
}

function fieldsOf(r: Record<string, unknown>): Fields {
  const s = (k: string) => (typeof r[k] === "string" && (r[k] as string).trim() ? (r[k] as string).trim() : null);
  const n = (k: string) => (r[k] == null || r[k] === "" ? null : Number.isFinite(Number(r[k])) ? Number(r[k]) : null);
  return { country: s("country") ?? "", province: s("province"), county: s("county"), city: s("city"), precise_location: s("precise_location"), latitude: n("latitude"), longitude: n("longitude"), details: s("details") };
}
