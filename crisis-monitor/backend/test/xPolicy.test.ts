import { afterEach, describe, expect, it, vi } from "vitest";
import { isProtestText, listeningQueryProblem, sanitizeXQuery, scrubXContent } from "../src/lib/xPolicy";
import { checkDeletedXPosts, xPostIds } from "../src/lib/xCompliance";
import { ensureReviewTables, resetReviewTables } from "../src/lib/reviewCollector";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

describe("X searches and protests", () => {
  it("tells protests from strikes of war and the African Union", () => {
    expect(isProtestText("Police disperse protesters in Nairobi")).toBe(true);
    expect(isProtestText("مظاهرات في الخرطوم")).toBe(true);
    expect(isProtestText("Maandamano Dar es Salaam")).toBe(true);
    expect(isProtestText("Drone strike hits Kadugli market")).toBe(false);
    expect(isProtestText("African Union envoy arrives")).toBe(false);
    expect(isProtestText("RSF march on El Obeid")).toBe(false);
  });
  it("takes protest terms out of X queries and keeps the rest", () => {
    expect(sanitizeXQuery('Zambia (security OR police OR protests OR border OR "political violence" OR killed) -filter:retweets')).toBe('Zambia (security OR police OR border OR "political violence" OR killed) -filter:retweets');
    expect(sanitizeXQuery("(polisi OR mauaji OR maandamano OR ajali) (Tanzania OR Dar)")).toBe("(polisi OR mauaji OR ajali) (Tanzania OR Dar)");
    expect(sanitizeXQuery("from:UNOCHA OR from:RadioDabanga")).toBe("from:UNOCHA OR from:RadioDabanga");
    expect(sanitizeXQuery("(protest OR rally)")).toBe("");
  });
  it("refuses social listening on accounts, people and protests", () => {
    expect(listeningQueryProblem("from:someone")).toMatch(/not by account/);
    expect(listeningQueryProblem("@someone Juba")).toMatch(/not by account/);
    expect(listeningQueryProblem("Nairobi protest")).toMatch(/protests/);
    expect(listeningQueryProblem("Kadugli drone")).toBeNull();
  });
});

describe("clients that may not receive X data", () => {
  it("drops X posts and X sources from an answer and leaves the rest", () => {
    const { value, changed } = scrubXContent({
      items: [{ link: "https://x.com/a/status/1", title: "@a: post" }, { link: "https://bbc.com/news/1" }],
      row: { _sources: [{ url: "https://twitter.com/b/status/2", domain: "x.com" }, { url: "https://dabanga.org/x", domain: "dabanga.org" }] },
      xPosts: [{ id: "1" }],
      top: { url: "https://x.com/c/status/3" },
    });
    expect(changed).toBe(true);
    expect(value).toEqual({ items: [{ link: "https://bbc.com/news/1" }], row: { _sources: [{ url: "https://dabanga.org/x", domain: "dabanga.org" }] }, xPosts: [], top: null });
    expect(scrubXContent({ a: [1, 2] }).changed).toBe(false);
  });
});

describe("posts deleted on X", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("finds post ids", () => {
    expect(xPostIds('{"url":"https://x.com/UNOCHA/status/1234567890"} https://twitter.com/a/statuses/99999')).toEqual(["1234567890", "99999"]);
  });
  it("removes a deleted post from the review and the article pool, once a day", async () => {
    resetReviewTables();
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await ensureReviewTables(env);
    const NOW = new Date().toISOString();
    d1.db.exec(`CREATE TABLE map_provider_keys (provider TEXT PRIMARY KEY, api_key TEXT, updated_at TEXT)`);
    d1.db.exec(`INSERT INTO map_provider_keys VALUES ('x', 'token', '${NOW}')`);
    d1.db.exec(`CREATE TABLE escalation_articles (id TEXT, url TEXT, domain TEXT, title TEXT, text_basis TEXT, processed_at TEXT)`);
    d1.db.prepare("INSERT INTO escalation_articles VALUES (?,?,?,?,?,?)").run("a1", "https://x.com/gone/status/111111", "x.com", "@gone: text", "text", NOW);
    d1.db.prepare("INSERT INTO escalation_articles VALUES (?,?,?,?,?,?)").run("a2", "https://x.com/here/status/222222", "x.com", "@here: text", "text", NOW);
    const src = (url: string, domain: string) => ({ url, domain, title: null, kind: "news", name: domain, grade: "C", via: "coded", published: null });
    const ins = d1.db.prepare("INSERT INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, created_at) VALUES (?,?,?,?,?,?,?)");
    ins.run("r1", NOW.slice(0, 10), "k1", "pending", JSON.stringify({ details: "x", _sources: [src("https://x.com/gone/status/111111", "x.com"), src("https://dabanga.org/a", "dabanga.org")] }), "https://dabanga.org/a", NOW);
    ins.run("r2", NOW.slice(0, 10), "k2", "pending", JSON.stringify({ details: "y", _sources: [src("https://x.com/gone/status/111111", "x.com")] }), "https://x.com/gone/status/111111", NOW);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "222222" }], errors: [{ resource_id: "111111", title: "Not Found Error" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkDeletedXPosts(env)).toEqual({ checked: 2, gone: 1 });
    const art = d1.db.prepare("SELECT id, title FROM escalation_articles ORDER BY id").all() as { id: string; title: string | null }[];
    expect(art).toEqual([{ id: "a1", title: null }, { id: "a2", title: "@here: text" }]);
    const rows = d1.db.prepare("SELECT id, status, source_url, row_json FROM incident_staging ORDER BY id").all() as { id: string; status: string; source_url: string | null; row_json: string }[];
    expect(JSON.parse(rows[0].row_json)._sources.map((s: { domain: string }) => s.domain)).toEqual(["dabanga.org"]);
    expect(rows[0].status).toBe("pending");
    expect(rows[1]).toMatchObject({ status: "rejected", source_url: null });
    // Checked today: not asked again.
    fetchMock.mockClear();
    await checkDeletedXPosts(env);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
