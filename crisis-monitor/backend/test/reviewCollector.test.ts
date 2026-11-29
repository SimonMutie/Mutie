import { describe, expect, it, vi, beforeEach } from "vitest";

const DAY = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const NOW = new Date().toISOString();

function incident(over: Record<string, unknown>) {
  return {
    category: "drone_strike", other_categories: [], sub_category: null, country_iso2: "SD", date: DAY, time: null, admin1: "South Kordofan", admin2: "Kadugli", admin3: null,
    city: "Kadugli", neighbourhood: null, precise_location: "Kadugli market", lat: 11.01, lon: 29.72, perpetrator: "Rapid Support Forces", perpetrator_type: "non-state armed group", operation: null,
    tactic: "drone strike", weapon: "drone", target: "civilians", intended_target: null, main_victim: "market traders", interest_group: "traders",
    civ_killed_men: null, civ_killed_women: null, civ_killed_children: 2, civ_killed_unknown: 5, civ_injured_men: null, civ_injured_women: null, civ_injured_children: null, civ_injured_unknown: 12,
    foreign_killed: null, foreign_injured: null, foreign_nationality: null, total_killed: 7, total_injured: 12, casualty_quote: null, combatants: [], arrests: null,
    kidnapped_civilians: null, kidnapped_aid_workers: null, kidnapped_officials: null, kidnapped_security: null, kidnapped_political: null, kidnap_nationality: null, kidnap_status: null, kidnap_duration_days: null,
    killed_diplomats: null, killed_politicians: null, killed_un: null, displaced: null, infrastructure: ["market"], infrastructure_detail: "Kadugli market hit", aid_workers_killed: null, aid_workers_injured: null,
    aid_workers_detained: null, aid_organisations: null, aid_staff_type: null, access_constraints: [], humanitarian_impact: null,
    narrative: "A drone strike hit Kadugli market, killing seven civilians including two children, according to local activists.", source_claims: "Toll from local activists.",
    quote: "a drone strike hit the main market in Kadugli killing seven people", confidence: "medium",
    ...over,
  };
}

vi.mock("../src/lib/llm", async (orig) => ({
  ...(await orig<typeof import("../src/lib/llm")>()),
  callStructured: vi.fn(async (_env: unknown, call: { toolName: string; user: string }) => {
    if (call.toolName === "record_match") return { provider: "anthropic", model: "t", data: { verdict: "same", reason: "Same shelling", added_detail: "The army said three soldiers were wounded." } };
    if (call.user.includes("Kadugli")) {
      const fuller = call.user.includes("dabanga");
      return { provider: "anthropic", model: "t", data: { incidents: [incident(fuller ? { total_killed: 9, civ_killed_unknown: 7, narrative: "A longer, fuller account of the drone strike on Kadugli market on the morning of the attack, with nine killed.", confidence: "high" } : {})] } };
    }
    if (call.user.includes("El Obeid")) return { provider: "anthropic", model: "t", data: { incidents: [incident({ category: "shelling", city: "El Obeid", admin1: "North Kordofan", admin2: null, precise_location: null, quote: "shelling struck the eastern neighbourhoods of El Obeid tonight", total_killed: 1, civ_killed_unknown: 1, civ_killed_children: null })] } };
    if (call.user.includes("Khartoum")) return { provider: "anthropic", model: "t", data: { incidents: [incident({ category: "arrest_operation", city: "Khartoum", admin1: "Khartoum", admin2: null, precise_location: null, arrests: 14, total_killed: null, civ_killed_unknown: null, civ_killed_children: null, civ_injured_unknown: null, total_injured: null, quote: "security forces arrested fourteen activists in Khartoum", infrastructure: [] }), incident({ country_iso2: "TD", city: "Adre", quote: "security forces arrested fourteen activists in Khartoum" })] } };
    return { provider: "anthropic", model: "t", data: { incidents: [] } };
  }),
}));
vi.mock("../src/lib/osintFeed", async (orig) => ({
  ...(await orig<typeof import("../src/lib/osintFeed")>()),
  fetchTelegramPostItems: vi.fn(async () => [
    { title: "Drone strike on Kadugli (Telegram: Sudan Now)", text: "Breaking: a drone strike hit the main market in Kadugli killing seven people, activists say.", link: "https://t.me/sudannow/101", published: NOW, channel: "Sudan Now", english: true, regional: true },
    { title: "Shelling (Telegram: Sudan Now)", text: "Heavy shelling struck the eastern neighbourhoods of El Obeid tonight, one killed.", link: "https://t.me/sudannow/102", published: NOW, channel: "Sudan Now", english: true, regional: true },
    { title: "Weather (Telegram: Sudan Now)", text: "Rain expected over Khartoum this week, the meteorological authority says.", link: "https://t.me/sudannow/103", published: NOW, channel: "Sudan Now", english: true, regional: true },
  ]),
}));
vi.mock("../src/lib/feedSearch", () => ({
  searchFeeds: vi.fn(async () => new Map([["q", [
    { title: "Drone kills nine in Kadugli market", text: "Drone strike in Kadugli", link: "https://www.dabangasudan.org/en/kadugli", published: NOW, domain: "dabangasudan.org", origin: "wire" },
    { title: "Activists arrested in Khartoum", text: "Security forces arrested activists", link: "https://sudantribune.com/khartoum-arrests", published: NOW, domain: "sudantribune.com", origin: "africa-wire" },
  ]]])),
}));
vi.mock("../src/lib/articleReader", async (orig) => ({
  ...(await orig<typeof import("../src/lib/articleReader")>()),
  readArticle: vi.fn(async (url: string) => {
    const pad = " The report was compiled from residents and local officials. ".repeat(8);
    if (url.includes("dabanga")) return { title: "Drone", text: `In Kadugli, a drone strike hit the main market in Kadugli killing seven people according to the first reports; the toll later rose to nine. dabanga.${pad}`, publishedAt: NOW };
    if (url.includes("sudantribune")) return { title: "Arrests", text: `On Friday security forces arrested fourteen activists in Khartoum during a raid.${pad}`, publishedAt: NOW };
    if (url.includes("obeid-news")) return { title: "Shelling", text: `Shelling hit El Obeid overnight; the army said three soldiers were wounded.${pad}`, publishedAt: NOW };
    return null;
  }),
}));
vi.mock("../src/lib/geocoder", () => ({
  resolvePlace: vi.fn(async (_env: unknown, q: { place?: string }) => ({ lat: q.place === "Khartoum" ? 15.5 : q.place === "El Obeid" ? 13.18 : 11.01, lon: q.place === "Khartoum" ? 32.56 : q.place === "El Obeid" ? 30.22 : 29.72, precision: "place", label: q.place ?? null, method: "test" })),
}));

import { advanceReview, countryTerms, timing, searchPlaces, listJobs, mergeRows, queueCountries, resetReviewTables, sameRowIncident, saveReviewSettings, termMatcher, toReviewRow, queueDailyIfDue } from "../src/lib/reviewCollector";
import { severityOf, verifyIncidents, type CodedIncident } from "../src/lib/securityCoder";
import { assessReliability } from "../src/lib/incidentReliability";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

timing.gdeltGapMs = 0;
function setup() {
  resetReviewTables();
  const d1 = fakeD1();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (String(url).includes("bing.com") && decodeURIComponent(String(url)).includes("El Obeid")) {
      return new Response(`<rss><channel><item><title>Shelling hits El Obeid</title><link>https://www.bing.com/news/apiclick.aspx?url=${encodeURIComponent("https://obeid-news.example/shelling")}</link><pubDate>${new Date().toUTCString()}</pubDate><description>Shelling</description></item></channel></rss>`, { status: 200 });
    }
    if (String(url).includes("bing.com")) return new Response("<rss><channel></channel></rss>", { status: 200 });
    return new Response("busy", { status: 429 });
  }));
  return { env: { DB: d1.DB } as unknown as Env, d1 };
}

describe("security coder", () => {
  it("keeps only incidents whose quote is in the text and cleans the numbers", () => {
    const text = "Yesterday a drone strike hit the main market in Kadugli killing seven people, activists said.";
    const { kept, dropped } = verifyIncidents([incident({}) as unknown as CodedIncident, incident({ quote: "words that are nowhere in the article at all" }) as unknown as CodedIncident, incident({ total_killed: -4 }) as unknown as CodedIncident], text);
    expect(dropped).toBe(1);
    expect(kept).toHaveLength(2);
    expect(kept[1].total_killed).toBeNull();
  });
  it("sets severity by fixed rules", () => {
    const base = incident({ total_killed: null, civ_killed_unknown: null, civ_killed_children: null, civ_injured_unknown: null, total_injured: null, infrastructure: [] }) as unknown as CodedIncident;
    expect(severityOf({ ...base, category: "protest_peaceful" })).toBe("Low");
    expect(severityOf({ ...base, category: "arrest_operation", arrests: 12 })).toBe("Medium");
    expect(severityOf({ ...base, total_killed: 4 })).toBe("High");
    expect(severityOf({ ...base, kidnapped_aid_workers: 1 })).toBe("High");
    expect(severityOf({ ...base, aid_workers_killed: 1 })).toBe("Critical");
    expect(severityOf({ ...base, combatants: [{ force_type: "military", force_name: "SAF", killed: 12, injured: null }] })).toBe("Critical");
  });
});

describe("reliability", () => {
  const src = (url: string, kind: "news" | "telegram", grade: "B" | "C" | "F") => ({ url, domain: new URL(url).hostname, title: null, kind, name: url, grade, via: "coded" as const, published: null });
  it("grades a lone Telegram post as cannot be judged, and corroboration raises it", () => {
    expect(assessReliability([src("https://t.me/a/1", "telegram", "F")], "medium").code).toBe("F6");
    expect(assessReliability([src("https://t.me/a/1", "telegram", "F"), src("https://reuters.com/x", "news", "B")], "medium").code).toBe("B1");
    expect(assessReliability([src("https://dabangasudan.org/x", "news", "C")], "high").code).toBe("C3");
    expect(assessReliability([src("https://reuters.com/x", "news", "B")], "high").code).toBe("B2");
    expect(assessReliability([src("https://reuters.com/x", "news", "B")], "low").code).toBe("B4");
  });
});

describe("review collector", () => {
  beforeEach(() => vi.clearAllMocks());

  it("knows a country's places, so Telegram posts naming only a town are found", () => {
    const m = termMatcher(countryTerms("SD"));
    expect(m("Drone strike on El Fasher this morning")).toBe(true);
    expect(m("Clashes in Mogadishu")).toBe(false);
  });

  it("searches a country's towns as well as its name", () => {
    expect(searchPlaces("KE")).toContain("Nairobi");
    expect(searchPlaces("SO")).toContain("Mogadishu");
  });

  it("merges reports of the same incident and folds in the highest figures", () => {
    const job = { id: "j" };
    const loc = { lat: 11.01, lon: 29.72, precision: "place" };
    const tg = { url: "https://t.me/a/1", domain: "t.me/a", title: null, kind: "telegram" as const, name: "Telegram: a", grade: "F" as const, via: "coded" as const, published: null };
    const news = { ...tg, url: "https://dabangasudan.org/x", domain: "dabangasudan.org", kind: "news" as const, name: "dabangasudan.org", grade: "C" as const };
    const a = toReviewRow(incident({}) as unknown as CodedIncident, loc, [tg], job);
    const b = toReviewRow(incident({ total_killed: 9, narrative: "A much longer and fuller narrative of the strike on Kadugli market, which hit the busiest stalls at mid-morning, killed nine people and wounded a dozen, according to activists and the hospital." }) as unknown as CodedIncident, loc, [news], job);
    expect(a.reliability_code).toBe("F6");
    expect(sameRowIncident(a, b)).toBe(true);
    expect(sameRowIncident(a, { ...b, city: "Dilling", precise_location: null, latitude: 12.05, longitude: 29.65 })).toBe(false);
    const m = mergeRows(a, b);
    expect(m.total_killed).toBe(9);
    expect(m.details).toContain("much longer");
    expect(m.source_count).toBe(2);
    expect(m.source_type).toBe("News + Telegram");
    expect(m.reliability_code).toBe("C2");
    expect(m.corroborating_sources).toContain("dabangasudan.org");
  });

  it("collects a country end to end: searches, reads, codes, merges, corroborates and grades", async () => {
    const { env, d1 } = setup();
    // The escalation pipeline has already gathered an article naming a Sudanese town (no country name in the title).
    d1.db.exec(`CREATE TABLE escalation_articles (id TEXT, url TEXT, domain TEXT, title TEXT, origin TEXT, published_at TEXT, text_basis TEXT, status TEXT, rejection_reason TEXT, rejection_note TEXT, report_count INTEGER, attempts INTEGER, model TEXT, processed_at TEXT);
      CREATE TABLE escalation_reports (id TEXT, article_id TEXT, country_code TEXT);`);
    d1.db.prepare("INSERT INTO escalation_articles (id, url, domain, title, origin, published_at, status, processed_at) VALUES (?,?,?,?,?,?,?,?)").run("a1", "https://www.sudanpost.example/kosti-arrests", "sudanpost.example", "Police detain traders in Kosti market raid", "rss", NOW, "rejected", NOW);
    d1.db.prepare("INSERT INTO escalation_articles (id, url, domain, title, origin, published_at, status, processed_at) VALUES (?,?,?,?,?,?,?,?)").run("a2", "https://www.kenya.example/x", "kenya.example", "Police detain traders in Mombasa", "rss", NOW, "rejected", NOW);
    const jobs = await queueCountries(env, ["SD", "ET"], 24, "admin");
    expect(jobs.map((j) => j.country_name)).toEqual(["Sudan", "Ethiopia"]);
    expect(await queueCountries(env, ["sd"], 24, "admin")).toHaveLength(0);
    const r = await advanceReview(env, Date.now() + 60_000, 20);
    expect(r.stopped).toBeNull();
    const rows = d1.db.prepare("SELECT row_json, source_url FROM incident_staging ORDER BY created_at").all() as { row_json: string; source_url: string }[];
    const parsed = rows.map((x) => JSON.parse(x.row_json));
    const kadugli = parsed.filter((x) => x.city === "Kadugli");
    expect(kadugli).toHaveLength(1);
    expect(kadugli[0]).toMatchObject({ total_killed: 9, category: "Drone strike", sector: "Conflict", severity: "High", source_type: "News + Telegram", country: "Sudan", province: "South Kordofan", county: "Kadugli", precise_location: "Kadugli market", infrastructure_affected: "market" });
    const khartoum = parsed.find((x) => x.city === "Khartoum");
    expect(khartoum).toMatchObject({ category: "Arrests / security operation / raid", sector: "Law enforcement", arrests: 14, severity: "Medium" });
    // The incident in Chad that the Khartoum article also mentioned is not Sudan's.
    expect(parsed.some((x) => x.city === "Adre")).toBe(false);
    // The El Obeid shelling came only from Telegram; a news report of it was found and attached.
    const obeid = parsed.find((x) => x.city === "El Obeid");
    expect(obeid._corroboration).toBe("found");
    expect(obeid.source_count).toBe(2);
    expect(obeid.details).toContain("three soldiers were wounded");
    const job = (await listJobs(env)).find((j) => j.country_code === "SD")!;
    expect(job).toMatchObject({ status: "done", merged: 1, corroborated: 1 });
    expect(job.candidates).toBe(5);
    // Ethiopia's turn came next, and found nothing.
    expect((await listJobs(env)).find((j) => j.country_code === "ET")?.status).toBe("done");
  });

  it("stops at the daily reading allowance and queues the daily countries once a day", async () => {
    const { env } = setup();
    await saveReviewSettings(env, { dailyCountries: ["SD", "XX", "et"], dailyReads: 1 });
    expect(await queueDailyIfDue(env, new Date("2026-11-29T04:00:00Z"))).toBe(2);
    expect(await queueDailyIfDue(env, new Date("2026-11-29T05:00:00Z"))).toBe(0);
    const r = await advanceReview(env, Date.now() + 60_000, 20);
    expect(r.stopped).toMatch(/allowance/);
  });
});
