import { describe, expect, it, vi } from "vitest";
import { fakeD1 } from "./fakeD1";

vi.mock("../src/incidentStaging", async (orig) => ({ ...(await orig<typeof import("../src/incidentStaging")>()), stageLiveCollection: vi.fn(async () => 0) }));
vi.mock("../src/lib/reviewCollector", async (orig) => ({
  ...(await orig<typeof import("../src/lib/reviewCollector")>()),
  getReviewSettings: vi.fn(async () => ({ dailyCountries: [], dailyReads: 100, useTaxonomy: true, taxonomy: null })),
  queueCountries: vi.fn(async () => []),
  // The codebook: sector, operation and tactic.
  fillPendingRows: vi.fn(async (env: { DB: D1Database }, o: { ids: string[] }) => {
    for (const id of o.ids) await env.DB.prepare(`UPDATE incident_staging SET row_json = json_set(row_json, '$._filled', 3, '$.sector', 'Non-State Armed Group (NSAG)', '$.operation', 'Attack', '$.tactic', 'Armed assault') WHERE id = ?`).bind(id).run();
    return { coded: o.ids.length, remaining: 0 };
  }),
}));
vi.mock("../src/lib/incidentVerify", async (orig) => ({
  ...(await orig<typeof import("../src/lib/incidentVerify")>()),
  // Corroboration and completion: the grading and the rest of the form.
  enrichPending: vi.fn(async (env: { DB: D1Database }, o: { ids: string[] }) => {
    for (const id of o.ids)
      await env.DB.prepare(`UPDATE incident_staging SET row_json = json_set(row_json, '$._enriched', 1, '$.reliability_code', 'B2', '$.province', 'Ituri', '$.total_killed', 12, '$.actor', 'ADF', '$.weapon', 'firearms', '$.target', 'civilians', '$._notReported', json('["time","suburb","district","intended_primary_target","actual_main_victim","interest_group","severity","civilian_death_child","civilian_death_female","civilian_death_male","civilian_injury_female","civilian_injury_male","civilian_injury_unknown","kidnappings_ngo","death breakdown","injury breakdown","total_injured","county","city"]')) WHERE id = ?`).bind(id).run();
    return { done: o.ids.length, sources: 0, filled: 0, remaining: 0, stopped: null };
  }),
}));
vi.mock("../src/lib/incidentPlacement", () => ({
  placeIncidentRows: vi.fn(async (env: { DB: D1Database }) => {
    await env.DB.prepare(`UPDATE incident_staging SET ai_place = 'ok', row_json = json_set(row_json, '$.latitude', 1.83, '$.longitude', 30.43) WHERE ai_place IS NULL`).run();
    return { placed: 1, moved: 0, uncertain: 0 };
  }),
}));
vi.mock("../src/lib/duplicateCheck", async (orig) => ({ ...(await orig<typeof import("../src/lib/duplicateCheck")>()), sameIncidentWhere: vi.fn(async () => null) }));

import { refineDailyIfDue, rowShortfalls } from "../src/lib/dailyRefine";
import { collectionDay, lastClosedDay } from "../src/lib/collectionDay";

const DAY = "2026-12-23";
const AT = (h: number) => Date.parse(`${DAY}T${String(h).padStart(2, "0")}:10:00Z`);

async function setup() {
  const { DB } = fakeD1() as unknown as { DB: D1Database };
  for (const sql of [
    `CREATE TABLE incident_staging (id TEXT PRIMARY KEY, batch_date TEXT, dedupe_key TEXT, status TEXT, row_json TEXT, source_url TEXT, source_title TEXT, source_domain TEXT, confidence TEXT, geo_precision TEXT, quote TEXT, created_at TEXT, pushed_at TEXT, ai_place TEXT)`,
    `CREATE TABLE lens_state (key TEXT PRIMARY KEY, value TEXT)`,
    `CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT, disabled INTEGER)`,
    `CREATE TABLE review_jobs (id TEXT, status TEXT, created_at TEXT)`,
  ])
    await DB.prepare(sql).run();
  await DB.prepare(`INSERT INTO users VALUES ('admin1', 'admin', 0), ('client1', 'client', 0)`).run();
  const add = (id: string, row: Record<string, unknown>, url: string) =>
    DB.prepare(`INSERT INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, source_domain, created_at) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?)`)
      .bind(id, DAY, id, JSON.stringify(row), url, new URL(url).hostname, `${DAY}T08:00:00Z`).run();
  const largu = { date: DAY, country: "DR Congo", province: "Ituri", city: "Largu", precise_location: "Largu", latitude: 1.83, longitude: 30.43, actor: "ADF", total_killed: 12, details: "ADF rebels killed 12 civilians in an attack on Largu village, Djugu territory, Ituri." };
  await add("a", largu, "https://radiookapi.net/largu");
  await add("b", { ...largu, city: "Djugu", precise_location: null, latitude: 1.6, longitude: 30.25, actor: "Allied Democratic Forces", total_killed: 8, details: "At least eight people were killed when Allied Democratic Forces fighters attacked Largu in Djugu territory." }, "https://actualite.cd/largu");
  await add("c", { date: DAY, country: "Kenya", details: "Bandits stole cattle in Baringo." }, "https://nation.africa/baringo");
  return { DB } as never;
}

describe("the day's refined collection", () => {
  it("leaves the day's rows alone until its collection closes at 16:00 Nairobi", async () => {
    const env = (await setup()) as { DB: D1Database };
    await refineDailyIfDue(env as never, Date.now() + 60_000, AT(12)); // 15:10 in Nairobi: the day before is swept
    expect(await env.DB.prepare(`SELECT value FROM lens_state WHERE key = 'daily_refine:${DAY}'`).first()).toBeNull();
    expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM incident_staging`).first<{ n: number }>())!.n).toBe(3);
  });

  it("names the collection day from 16:00 to 16:00 Nairobi", () => {
    expect(collectionDay(Date.parse("2026-12-23T12:59:00Z"))).toBe("2026-12-23");
    expect(collectionDay(Date.parse("2026-12-23T13:00:00Z"))).toBe("2026-12-24");
    expect(collectionDay(Date.parse("2026-12-22T21:30:00Z"))).toBe("2026-12-23");
    expect(lastClosedDay(Date.parse("2026-12-23T13:05:00Z"))).toBe("2026-12-23");
    expect(lastClosedDay(Date.parse("2026-12-24T09:00:00Z"))).toBe("2026-12-23");
  });

  it("collects, removes duplicates, fills and checks the form, then tells the admins", async () => {
    const env = await setup() as { DB: D1Database };
    const phases: (string | null)[] = [];
    for (let i = 0; i < 8 && phases.at(-1) !== "ready"; i++) phases.push(await refineDailyIfDue(env as never, Date.now() + 60_000, AT(13))); // 16:10 in Nairobi
    expect(phases[0]).toBe("collect");
    expect(phases.at(-1)).toBe("ready");
    const rows = (await env.DB.prepare(`SELECT id, row_json FROM incident_staging ORDER BY id`).all<{ id: string; row_json: string }>()).results;
    // The Largu attack reported by two outlets is one row with both sources.
    expect(rows.map((r) => r.id)).toEqual(["a", "c"]);
    const largu = JSON.parse(rows[0].row_json);
    expect(largu._sources.map((s: { url: string }) => s.url)).toEqual(["https://radiookapi.net/largu", "https://actualite.cd/largu"]);
    // Every row has its codebook, coordinates and grading.
    for (const r of rows) expect(rowShortfalls(JSON.parse(r.row_json)).filter((f) => ["sector", "operation", "tactic", "coordinates", "confidence"].includes(f))).toEqual([]);
    const notes = (await env.DB.prepare(`SELECT user_id, kind, title, body, link_kind, link_id FROM notifications`).all<Record<string, string>>()).results;
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ user_id: "admin1", kind: "daily_review_ready", link_kind: "daily_review", link_id: DAY });
    expect(notes[0].title).toMatch(/refined collection is ready for analyst review/);
    expect(notes[0].body).toMatch(/2 incidents from 3 sources, 1 duplicate removed/);
    // Once only.
    expect(await refineDailyIfDue(env as never, Date.now() + 60_000, AT(17))).toBe("ready"); // 20:10, same batch
    expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM notifications`).first<{ n: number }>())!.n).toBe(1);
  });
});
