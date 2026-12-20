import { describe, expect, it, vi } from "vitest";

const NOW = new Date().toISOString();
const DAY = NOW.slice(0, 10);
const PAD = " Residents and local officials described the scene to reporters at length afterwards. ".repeat(6);

vi.mock("../src/lib/llm", async (orig) => ({
  ...(await orig<typeof import("../src/lib/llm")>()),
  callStructured: vi.fn(async (_env: unknown, call: { toolName: string; user: string }) => {
    if (call.toolName === "record_match") return { provider: "anthropic", model: "t", data: { verdict: call.user.includes("unrelated") ? "different" : "same", reason: "", added_detail: null } };
    if (call.toolName === "complete_incident_row")
      return {
        provider: "anthropic",
        model: "t",
        data: {
          values: [
            { field: "county", value: "Kadugli", source: 0, quote: "" },
            { field: "actor", value: "Rapid Support Forces", source: 3, quote: "drone launched by the RSF" },
            { field: "total_injured", value: "12", source: 3, quote: "twelve were wounded" },
            { field: "civilian_death_unknown", value: "7", source: 1, quote: "killing seven people" },
            { field: "weapon", value: "drone", source: 1, quote: "a drone strike hit" },
            { field: "arrests", value: "3", source: 0, quote: "" }, // a count from "knowledge": refused
            { field: "city", value: "Somewhere else", source: 1, quote: "" }, // already filled: never overwritten
          ],
          details: "A drone strike hit Kadugli market, killing seven civilians and wounding twelve. Radio Dabanga attributed it to the RSF; the RSF denied it.",
          conflicts: [{ field: "total_killed", note: "Dabanga says 7, a Telegram channel says 9." }],
          not_reported: ["intended_primary_target"],
        },
      };
    return null;
  }),
}));
vi.mock("../src/lib/articleReader", async (orig) => ({
  ...(await orig<typeof import("../src/lib/articleReader")>()),
  readArticle: vi.fn(async (url: string) => {
    if (url.includes("dabanga")) return { title: "Drone", text: `A drone strike hit the main market in Kadugli on Monday killing seven people.${PAD}`, publishedAt: NOW };
    if (url.includes("copycat")) return { title: "Drone", text: `A drone strike hit the main market in Kadugli on Monday killing seven people.${PAD}`, publishedAt: NOW };
    if (url.includes("tribune")) return { title: "RSF drone", text: `In Kadugli a drone launched by the RSF struck traders; twelve were wounded, medics said, in South Kordofan's capital.${" Witnesses gave further accounts of the damage to stalls.".repeat(6)}`, publishedAt: NOW };
    return null;
  }),
}));
vi.mock("../src/lib/osintFeed", async (orig) => ({ ...(await orig<typeof import("../src/lib/osintFeed")>()), fetchTelegramPostItems: vi.fn(async () => []) }));
vi.mock("../src/lib/geocoder", () => ({ resolvePlace: vi.fn(async () => ({ lat: 11.01, lon: 29.72, precision: "place", label: "Kadugli", method: "test" })) }));

import { applicableFields, applyCompletion, completeness, enrichPending, harmonize, isCopy } from "../src/lib/incidentVerify";
import { assessReliability } from "../src/lib/incidentReliability";
import { ensureReviewTables, resetReviewTables } from "../src/lib/reviewCollector";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

describe("completeness", () => {
  it("asks for the columns an incident's kind and figures call for", () => {
    const f = applicableFields({ _categories: ["kidnapping"], total_killed: 2 });
    expect(f).toEqual(expect.arrayContaining(["people abducted", "kidnap_status", "death breakdown", "weapon"]));
    expect(applicableFields({ category: "Peaceful protest / demonstration" })).not.toContain("weapon");
  });
  it("scores filled columns, counting what no source reports as done", () => {
    const row: Record<string, unknown> = { _categories: ["protest_peaceful"], date: DAY, country: "Kenya", details: "x", total_killed: 0 };
    const a = completeness(row);
    expect(a.gaps).toContain("province");
    const b = completeness({ ...row, _notReported: ["province"] });
    expect(b.score).toBeGreaterThan(a.score);
    expect(b.notReported).toEqual(["province"]);
  });
});

describe("fixed rules", () => {
  it("takes the province from the coordinates and raises totals to the sum of their parts", () => {
    const { row, changed } = harmonize({ latitude: -1.29, longitude: 36.82, total_killed: 2, civilian_death_unknown: 3, security_killed: 1 }, "KE");
    expect(row.province).toBe("Nairobi");
    expect(row.total_killed).toBe(4);
    expect(changed).toEqual(["province", "total_killed"]);
    expect(harmonize({ total_killed: 9, civilian_death_unknown: 3 }, null).row.total_killed).toBe(9);
  });
  it("spots a copied story", () => {
    const a = `A drone strike hit the main market in Kadugli on Monday killing seven people.${PAD}`;
    expect(isCopy(a, a.replace("Monday", "Monday morning"))).toBe(true);
    expect(isCopy(a, `Police in Mombasa arrested twelve suspects after a robbery at a bank in the old town.${" The suspects were taken to the central station for questioning by detectives.".repeat(5)}`)).toBe(false);
  });
  it("does not count a copy as an independent source", () => {
    const s = (url: string, copyOf: string | null = null) => ({ url, domain: new URL(url).hostname, title: null, kind: "news" as const, name: url, grade: "C" as const, via: "coded" as const, published: null, copyOf });
    expect(assessReliability([s("https://a.com/1"), s("https://b.com/1", "a.com")], "medium").independent).toBe(1);
  });
});

describe("completion", () => {
  it("fills blanks only, with evidence, and keeps disagreements and unreported columns", () => {
    const { row, filledFields } = applyCompletion(
      { city: "Kadugli", details: "Drone strike." },
      { values: [{ field: "city", value: "Other", source: 1, quote: "" }, { field: "total_killed", value: "about 7", source: 1, quote: "seven killed" }, { field: "arrests", value: "2", source: 0, quote: "" }, { field: "date", value: "Monday", source: 1, quote: "" }], details: "A longer narrative of the drone strike.", conflicts: [{ field: "total_killed", note: "7 vs 9" }], not_reported: ["weapon"] },
      2
    );
    expect(row.city).toBe("Kadugli");
    expect(row.total_killed).toBe(7);
    expect(row.arrests).toBeUndefined();
    expect(row.date).toBeUndefined();
    expect(filledFields).toEqual(["total_killed"]);
    expect(row._evidence).toMatchObject({ total_killed: { s: 1, q: "seven killed" } });
    expect(row._conflicts).toHaveLength(1);
    expect(row._notReported).toEqual(["weapon"]);
    expect(row.details).toBe("A longer narrative of the drone strike.");
  });
});

describe("verify and complete a pending row", () => {
  it("finds an independent report, ignores a copy, and completes the row from both", async () => {
    resetReviewTables();
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await ensureReviewTables(env);
    d1.db.exec(`CREATE TABLE escalation_articles (id TEXT, url TEXT, domain TEXT, title TEXT, published_at TEXT, processed_at TEXT)`);
    const ins = d1.db.prepare("INSERT INTO escalation_articles (id, url, domain, title, published_at, processed_at) VALUES (?,?,?,?,?,?)");
    ins.run("1", "https://copycat.example/kadugli", "copycat.example", "Drone strike on Kadugli market", NOW, NOW);
    ins.run("2", "https://sudantribune.example/kadugli", "sudantribune.example", "RSF drone hits Kadugli traders", NOW, NOW);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<rss><channel></channel></rss>", { status: 200 })));
    const row = { date: DAY, country: "Sudan", city: "Kadugli", details: "A drone strike hit Kadugli market.", total_killed: 7, _categories: ["drone_strike"], _sources: [{ url: "https://www.dabangasudan.org/kadugli", domain: "dabangasudan.org", title: "Drone", kind: "news", name: "dabangasudan.org", grade: "C", via: "coded", published: NOW }] };
    d1.db.prepare("INSERT INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, created_at) VALUES (?,?,?,?,?,?,?)").run("r1", DAY, "k1", "pending", JSON.stringify(row), "https://www.dabangasudan.org/kadugli", NOW);
    const r = await enrichPending(env, { limit: 5 });
    expect(r).toMatchObject({ done: 1, sources: 2, stopped: null });
    const out = JSON.parse((d1.db.prepare("SELECT row_json FROM incident_staging WHERE id = 'r1'").get() as { row_json: string }).row_json);
    expect(out._sources.map((s: { domain: string; copyOf?: string | null }) => [s.domain, s.copyOf ?? null])).toEqual([["dabangasudan.org", null], ["copycat.example", "dabangasudan.org"], ["sudantribune.example", null]]);
    expect(out.source_count).toBe(2);
    expect(out).toMatchObject({ county: "Kadugli", actor: "Rapid Support Forces", total_injured: 12, civilian_death_unknown: 7, weapon: "drone", latitude: 11.01, province: "South Kordufan", _enriched: 1 });
    expect(out.arrests).toBeUndefined();
    expect(out._evidence.actor).toEqual({ s: 3, q: "drone launched by the RSF" });
    expect(out._conflicts[0].field).toBe("total_killed");
    expect(out._completeness).toBeGreaterThan(40);
    // Done once: not picked again.
    expect((await enrichPending(env, { limit: 5 })).done).toBe(0);
  });
});
