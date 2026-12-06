import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const day = "2026-12-05";
const at = (hhmmEat: string, d = day) => new Date(Date.parse(`${d}T${hhmmEat}:00Z`) - 3 * 3_600_000).toISOString();

vi.mock("../src/lib/reviewCollector", async (orig) => ({
  ...(await orig<typeof import("../src/lib/reviewCollector")>()),
  bingNews: vi.fn(async (q: string) =>
    q.includes("UNHCR") && q.startsWith('"South Sudan"')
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
    const blocks = call.user.split("\n\n");
    const n = (t: string) => blocks.findIndex((b) => b.includes(t)) + 1;
    return { provider: "test", model: "t", data: { overview: "Fighting in Nasir and a reshuffle in Juba.", entries: [
      { n: n("Nasir"), title: "Clashes in Nasir displace thousands", place: "Nasir", state: "Upper Nile", risk: "High", summary: "word ".repeat(200) },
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
    const sent = (await env.DB.prepare("SELECT user_id, title, link_kind FROM notifications ORDER BY user_id").all()).results as { user_id: string; title: string; link_kind: string }[];
    expect(sent.map((n) => n.user_id)).toEqual(["a", "c2"]);
    expect(sent[0].title).toBe("South Sudan Daily Digest");
    expect(sent[0].link_kind).toBe("daily_digest");
    // Not sent twice.
    await D.runDigestsIfDue(env, Date.parse("2026-12-06T03:05:00Z"));
    expect(((await env.DB.prepare("SELECT COUNT(*) AS n FROM notifications").first()) as { n: number }).n).toBe(2);
  });

  it("lays the page out in its four sections, neighbours by country, sources linked", async () => {
    const row = await D.writeDigest(env, "SS", day);
    const html = D.digestHtml(JSON.parse(row.content!));
    for (const t of ["South Sudan Daily Digest", "Saturday, 5 December 2026", "Security &amp; Conflict", "Politics &amp; Governance", "Humanitarian", "Neighbouring Countries", "<h4>Sudan</h4>", "https://radiotamazuj.org/a", "Risk map of the day", "<svg", "High risk"])
      expect(html).toContain(t);
    expect(html).not.toMatch(/No major/);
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
