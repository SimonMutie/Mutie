import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const day = "2026-12-05";
const at = (hhmmEat: string, d = day) => new Date(Date.parse(`${d}T${hhmmEat}:00Z`) - 3 * 3_600_000).toISOString();

vi.mock("../src/lib/reviewCollector", async (orig) => ({
  ...(await orig<typeof import("../src/lib/reviewCollector")>()),
  bingNews: vi.fn(async (q: string) =>
    q.startsWith("(") && q.includes('"South Sudan"') && q.includes("attack")
      ? [{ title: "Fighting in Nasir displaces thousands", url: "https://radiotamazuj.org/a", published: at("10:00"), summary: "SSPDF and White Army clash" }]
      : q.includes("Red Sea")
      ? [{ title: "Houthi drone hits ship in Red Sea", url: "https://reuters.com/r", published: at("12:00"), summary: "" }]
      : q.includes("UNHCR") && q.startsWith('"South Sudan"')
      ? [{ title: "WFP resumes food drops in Pibor", url: "https://reliefweb.int/h", published: at("11:00"), summary: "" }]
      : q === '"South Sudan"'
      ? [
          { title: "Fighting in Nasir displaces thousands", url: "https://radiotamazuj.org/a", published: at("10:00"), summary: "SSPDF and White Army clash" },
          { title: "Old story from Thursday", url: "https://eyeradio.org/old", published: at("10:00", "2026-12-04"), summary: "" },
          { title: "Kiir reshuffles cabinet", url: "https://eyeradio.org/b", published: at("18:30"), summary: "Decree read on SSBC" },
        ]
      : q.startsWith('"Sudan"')
        ? [{ title: "RSF drone strike on El Obeid", url: "https://sudantribune.com/c", published: at("09:00"), summary: "" }]
        : []
  ),
}));
vi.mock("../src/lib/routing", () => ({ roadRoute: vi.fn(async () => { throw new Error("no network in tests"); }) }));
vi.mock("../src/lib/feedSearch", () => ({ searchFeeds: vi.fn(async () => new Map()) }));
vi.mock("../src/lib/geocoder", () => ({
  resolvePlace: vi.fn(async (_e: unknown, q: { place: string | null }) =>
    q.place === "Nasir" ? { lat: 8.6, lon: 33.07, precision: "place", label: "Nasir", method: "curated" } : { lat: 7, lon: 30, precision: "country", label: null, method: "country-centroid" }
  ),
}));
vi.mock("../src/lib/articleReader", () => ({ readArticle: vi.fn(async () => ({ title: null, text: "Full article text.", publishedAt: null })) }));
const llm = vi.hoisted(() => ({ calls: [] as { toolName: string; user: string; system: string }[] }));
vi.mock("../src/lib/llm", () => ({
  callStructured: vi.fn(async (_env: unknown, call: { toolName: string; user: string; system: string }) => {
    llm.calls.push(call);
    const nums = (t: string) => Number(call.user.split("\n").find((l) => l.includes(t))?.match(/^\[(\d+)\]/)?.[1]);
    if (call.toolName === "select_developments" && call.system.includes("ONE section only"))
      return { provider: "test", model: "t", data: { developments: nums("WFP") ? [{ section: "humanitarian", country: "SS", items: [nums("WFP")], importance: 2 }] : [] } };
    if (call.toolName === "select_developments")
      return { provider: "test", model: "t", data: { developments: [
        { section: "security", country: "SS", items: [nums("Nasir")], importance: 5 },
        { section: "politics", country: "SS", items: [nums("Kiir")], importance: 4 },
        { section: "neighbours", country: "SD", items: [nums("El Obeid")], importance: 4 },
      ] } };
    if (call.toolName === "assess_digest")
      return { provider: "test", model: "t", data: {
        executive: [{ n: 1, significance: "Fighting near the Ethiopian border risks wider displacement." }],
        outlook: "Violence in Upper Nile could spread.",
        early_warnings: [{ indicator: "Armed group expanding", evidence: "Clashes in Nasir (#1)", geography: "Upper Nile", implications: "Could displace more people", confidence: "Medium", watch: "Movements towards Ulang" }],
        watch: ["Talks in Juba"],
      } };
    const blocks = call.user.split("\n\n");
    const n = (t: string) => blocks.findIndex((b) => b.includes(t)) + 1;
    return { provider: "test", model: "t", data: { overview: "Fighting in Nasir and a reshuffle in Juba.", entries: [
      { n: n("Nasir"), title: "Clashes in Nasir displace thousands", place: "Nasir", state: "Upper Nile", risk: "High", summary: "word ".repeat(200), priority: "High", confidence: "High", kind: "security", event_type: "Armed clash", is_update: false, significance: "It risks spilling over.", conflicting: "Casualty figures differ." },
      { n: n("Kiir"), title: "Kiir reshuffles cabinet", place: "Juba", risk: "Low", summary: "The president replaced two ministers." },
      { n: n("WFP"), title: "WFP resumes food drops in Pibor", place: "Pibor", risk: "Low", summary: "Food drops resumed." },
      { n: n("El Obeid"), title: "RSF drone strikes El Obeid", place: "El Obeid", risk: "High", summary: "A drone struck the city." },
    ].filter((e) => e.n > 0) } };
  }),
}));

const D = await import("../src/lib/dailyDigest");

describe("days and limits", () => {
  it("covers yesterday, Nairobi time, and only items published on it", () => {
    expect(D.digestDayFor(Date.parse("2026-12-06T03:00:00Z"))).toBe("2026-12-05");
    expect(D.onDay(at("00:10"), day)).toBe(true);
    expect(D.onDay(at("23:50"), day)).toBe(true);
    expect(D.onDay(at("23:50", "2026-12-04"), day)).toBe(false);
    expect(D.onDay(null, day)).toBe(false);
  });
  it("keeps summaries to 150 words", () => {
    expect(D.capWords("a ".repeat(400)).split(/\s+/).filter((w) => w !== "…").length).toBeLessThanOrEqual(150);
    expect(D.capWords("Short one.")).toBe("Short one.");
  });
});

describe("writing and delivering the South Sudan digest", () => {
  let env: Env;
  beforeEach(() => {
    const d1 = fakeD1();
    d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, role TEXT, disabled INTEGER DEFAULT 0);
      INSERT INTO users (id, username, role) VALUES ('a', 'admin', 'admin'), ('c', 'client', 'client'), ('c2', 'client2', 'client');`);
    env = { DB: d1.DB } as unknown as Env;
    D.resetDigestTables();
    llm.calls.length = 0;
  });

  it("writes it from 05:00, sends it to the bell at 06:00, and only with news of the day", async () => {
    await D.setFollowing(env, "c2", "SS", true);
    await D.runDigestsIfDue(env, Date.parse("2026-12-06T02:05:00Z"));
    const row = (await env.DB.prepare("SELECT * FROM daily_digests").first()) as { status: string; content: string; day: string };
    expect(row.day).toBe(day);
    expect(row.status).toBe("ready");
    expect(llm.calls[0].user).not.toContain("Old story from Thursday");
    const content = JSON.parse(row.content);
    // Every section has developments: humanitarian was found by the second, section-only pass.
    expect(content.entries.map((e: { section: string }) => e.section)).toEqual(["security", "politics", "humanitarian", "neighbours"]);
    expect(content.entries[0]).toMatchObject({ risk: "High", lat: 8.6, lon: 33.07 });
    expect(content.entries[0].summary.split(/\s+/).length).toBeLessThanOrEqual(151);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM notifications").first<{ n: number }>().catch(() => null))?.n ?? 0).toBe(0);

    await D.runDigestsIfDue(env, Date.parse("2026-12-06T03:00:00Z"));
    const all = (await env.DB.prepare("SELECT user_id, title, link_kind FROM notifications ORDER BY user_id").all()).results as { user_id: string; title: string; link_kind: string }[];
    const sent = all.filter((n) => n.title === "South Sudan Daily Digest");
    // The Africa digest goes to the admins too.
    expect(all.filter((n) => n.title === "Africa Daily Intelligence Digest").map((n) => n.user_id)).toEqual(["a"]);
    expect(sent.map((n) => n.user_id)).toEqual(["a", "c2"]);
    expect(sent[0].title).toBe("South Sudan Daily Digest");
    expect(sent[0].link_kind).toBe("daily_digest");
    // Not sent twice.
    await D.runDigestsIfDue(env, Date.parse("2026-12-06T03:05:00Z"));
    expect(((await env.DB.prepare("SELECT COUNT(*) AS n FROM notifications").first()) as { n: number }).n).toBe(3);
  });

  it("lays the page out in the digest structure, with no count tiles", async () => {
    const row = await D.writeDigest(env, "SS", day);
    const content = JSON.parse(row.content!);
    // The single-outlet development cannot be High confidence.
    expect(content.entries[0]).toMatchObject({ priority: "High", confidence: "Medium", outlets: 1, eventType: "Armed clash", kind: "security" });
    const html = D.digestHtml(content);
    for (const t of ["South Sudan<em>Daily Intelligence Brief", "Saturday, 5 December 2026", "Key judgements", "Threat outlook", "Assessment · outlook", "Security &amp; Conflict",
      "Politics, Governance &amp; Diplomacy", "Humanitarian", "Regional &amp; Neighbouring Countries", ">Sudan</h4>", "https://radiotamazuj.org/a",
      "CONFLICT &amp; SECURITY · PAST 7 DAYS", "Hover any marker", "Why it matters", "Conflicting accounts", "Early warning &amp; emerging risks", "Assessment, not confirmed events",
      "Developments to watch", "machine researched and analyst curated to ensure accuracy and alignment with reality", "High risk", "Medium</b> confidence",
      "REGIONAL &amp; NEIGHBOURING COUNTRIES", "EARLY WARNING &amp; EMERGING RISKS", 'id="rgp', 'id="ewz1"'])
      expect(html).toContain(t);
    expect(html).not.toMatch(/class="tiles?"/);
    // Sources are linked in the text; no separate list at the end.
    expect(html).not.toContain("Sources &amp; references");
    // The early warning is placed on its map.
    expect(content.earlyWarnings[0]).toMatchObject({ country: "SS", scale: "subnational" });
    // The map's numbered pin links to the source and carries a hover card.
    expect(html).toMatch(/<a href="https:\/\/radiotamazuj.org\/a"[^>]*><g id="dgp1"/);
    expect(html).toContain('id="dgp1c"');
  });

  it("puts the day's incidents from the Lens on the dashboard and the map", async () => {
    env.DB.prepare; // the incident database, with incidents in Upper Nile over the month and a first one in Pibor
    const d1 = (env as unknown as { DB: D1Database }).DB;
    await d1.prepare(`CREATE TABLE incidents (id TEXT, occurred_date TEXT, occurred_time TEXT, occurred_at TEXT, country TEXT, province TEXT, county TEXT, city TEXT, precise_location TEXT,
      latitude REAL, longitude REAL, sector TEXT, actor TEXT, interest_group TEXT, tactic TEXT, details TEXT, civilian_death_child INT, civilian_death_female INT, civilian_death_male INT,
      civilian_death_unknown INT, kidnappings_ngo INT)`).run();
    const ins = (d: string, prov: string, actor: string, dead: number) =>
      d1.prepare("INSERT INTO incidents (id, occurred_at, country, province, latitude, longitude, actor, tactic, details, civilian_death_unknown) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(Math.random().toString(36), `${d}T08:00:00.000Z`, "South Sudan", prov, 8.6, 33.07, actor, "Armed clash", "Clash reported", dead).run();
    for (const d of ["2026-11-28", "2026-12-01", "2026-12-03"]) await ins(d, "Upper Nile", "SSPDF", 1);
    for (let i = 0; i < 4; i++) await ins(day, "Upper Nile", "White Army", 3);
    await ins(day, "Pibor", "Cattle raiders", 2);
    const row = await D.writeDigest(env, "SS", day);
    const c = JSON.parse(row.content!);
    expect(c.picture.today).toMatchObject({ incidents: 5, deaths: 14 });
    expect(c.picture.spotlights.map((x: { kind: string }) => x.kind)).toEqual(expect.arrayContaining(["surge", "new-area"]));
    const html = D.digestHtml(c);
    expect(html).toContain("The fortnight in conflict");
    expect(html).toContain("Violence in a new area: Pibor");
    // Two weeks of trends, and roads rated from the incidents near them.
    expect(c.picture.fortnight.week.incidents).toBe(7); // the day's 5 and 2 earlier in the week
    expect(c.picture.fortnight.lastWeek.incidents).toBe(1);
    expect(html).toContain("Travel risk");
    expect(c.travel.corridors.length).toBeGreaterThan(3);
    expect(c.travel.corridors.every((r: { approximate: boolean }) => r.approximate)).toBe(true);
    expect(html).toContain('id="dgi0"');
  });

  it("fills the dashboard from the Lens conflict monitor when the incident database is empty", async () => {
    const d1 = (env as unknown as { DB: D1Database }).DB;
    await d1.prepare(`CREATE TABLE IF NOT EXISTS escalation_reports (id TEXT PRIMARY KEY, article_id TEXT, incident_id TEXT, country_code TEXT, country_name TEXT, place TEXT, admin1 TEXT,
      lat REAL, lon REAL, event_date TEXT, actors TEXT, indicators TEXT, fatalities INTEGER, what_happened TEXT)`).run();
    const add = (id: string, d: string, admin1: string, lat: number, ind: string, dead: number) =>
      d1.prepare("INSERT INTO escalation_reports (id, article_id, incident_id, country_code, country_name, place, admin1, lat, lon, event_date, actors, indicators, fatalities, what_happened) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id, "a" + id, "i" + id, "SS", "South Sudan", admin1, admin1, lat, 31.6, `${d}T10:00:00Z`, '["SPLA-IO"]', `[{"id":"${ind}"}]`, dead, "Fighting reported").run();
    await add("1", day, "Central Equatoria", 4.2, "armed_clash", 3);
    await add("2", day, "Central Equatoria", 4.6, "air_or_drone_strike", 5);
    await add("3", "2026-12-01", "Jonglei", 7.0, "armed_clash", 1);
    // The same report twice (two articles on one event) counts once.
    await add("4", day, "Central Equatoria", 4.2, "armed_clash", 3);
    await d1.prepare("UPDATE escalation_reports SET incident_id = 'i1' WHERE id = '4'").run();
    const row = await D.writeDigest(env, "SS", day);
    const c = JSON.parse(row.content!);
    expect(c.picture.sources).toMatchObject({ database: 0, monitor: 3 });
    expect(c.picture.fortnight.week.incidents).toBe(3);
    expect(c.picture.tactics.map((t: { tactic: string }) => t.tactic)).toEqual(expect.arrayContaining(["Armed clash", "Air or drone strike"]));
    const html = D.digestHtml(c);
    expect(html).toContain("Lens conflict monitor 3");
    expect(html).toContain('class="an-bar"');
  });

  it("publishes a link anyone can open, until it is turned off", async () => {
    const row = await D.writeDigest(env, "SS", day);
    const { digestsRouter, publicDigestsRouter } = await import("../src/routes/digests");
    const { Hono } = await import("hono");
    const app = new Hono();
    app.use("*", async (c, next) => { c.set("userId" as never, "a" as never); c.set("role" as never, "admin" as never); await next(); });
    app.route("/api/public/digests", publicDigestsRouter);
    const shared = await D.shareDigestForTest(env, row.id, "a");
    const r = await app.request(`/api/public/digests/${shared}`, {}, env);
    expect(r.status).toBe(200);
    const body = (await r.json()) as { html: string; title: string };
    expect(body.title).toBe("South Sudan Daily Intelligence Brief");
    expect(body.html).toContain("Daily Intelligence Brief");
    await (env as unknown as { DB: D1Database }).DB.prepare("UPDATE digest_shares SET revoked_at = 'x'").run();
    expect((await app.request(`/api/public/digests/${shared}`, {}, env)).status).toBe(404);
    void digestsRouter;
  });

  it("writes the Africa-wide digest, grouped by region", async () => {
    const row = await D.writeDigest(env, "AFR", day);
    expect(row.status).toBe("ready");
    const c = JSON.parse(row.content!);
    expect(c.country).toBe("AFR");
    const html = D.digestHtml(c);
    expect(html).toContain("Africa<em>Daily Intelligence Brief");
    expect(html).toContain(">East Africa and the Horn</h4>");
  });

  it("never recycles a report an earlier digest used", async () => {
    await D.writeDigest(env, "SS", "2026-12-04");
    await env.DB.prepare("INSERT INTO digest_sources (country_code, day, url, title_key) VALUES ('SS', '2026-12-04', 'https://radiotamazuj.org/a', 'x')").run();
    llm.calls.length = 0;
    await D.writeDigest(env, "SS", day);
    expect(llm.calls[0].user).not.toContain("Fighting in Nasir displaces thousands");
    expect(llm.calls[0].user).toContain("Kiir reshuffles cabinet");
  });

  it("writes a day again once it is over if it was written while under way", async () => {
    await D.writeDigest(env, "SS", day);
    await env.DB.prepare("UPDATE daily_digests SET written_at = ?").bind(at("15:00")).run();
    llm.calls.length = 0;
    await D.runDigestsIfDue(env, Date.parse("2026-12-06T03:00:00Z"));
    expect(llm.calls.length).toBeGreaterThan(0);
    expect(((await env.DB.prepare("SELECT status FROM daily_digests").first()) as { status: string }).status).toBe("delivered");
  });
});

import { placeDevelopment } from "../src/lib/dailyDigest";
describe("a country digest keeps to its country (strict)", () => {
  const d = (section: "security" | "politics" | "humanitarian" | "neighbours", country: string | null) => ({ section, country });
  it("moves a neighbour's own affairs to the neighbours' section, whatever section they were filed in", () => {
    expect(placeDevelopment(d("politics", "SO"), "KE")).toEqual([{ section: "neighbours", country: "SO" }]);
    expect(placeDevelopment(d("security", "et"), "KE")).toEqual([{ section: "neighbours", country: "ET" }]);
  });
  it("keeps the country's own developments in their section, and leaves out anywhere else", () => {
    expect(placeDevelopment(d("security", "KE"), "KE")).toEqual([{ section: "security", country: "KE" }]);
    expect(placeDevelopment(d("security", null), "KE")).toEqual([{ section: "security", country: "KE" }]);
    expect(placeDevelopment(d("politics", "NG"), "KE")).toEqual([]);
    expect(placeDevelopment(d("neighbours", "NG"), "KE")).toEqual([]);
    expect(placeDevelopment(d("neighbours", "KE"), "KE")).toEqual([]);
  });
});
