import { taxonomyStreams } from "../src/lib/incidentTaxonomy";
import { describe, expect, it } from "vitest";
import { INCIDENT_CATEGORIES, INCIDENT_KEYWORDS, categorySearches, gateWords, kenyaGangSearches, kenyaPlaceSearches, keywordCounts, matchCategories } from "../src/lib/incidentKeywords";
import { CONSTITUENCIES, COUNTIES, kenyaPlaceNames } from "../src/lib/kenyaNames";
import { titleIsRelevant } from "../src/lib/titleGate";
import { AFRICA_SOURCES } from "../src/data/africaSources";

describe("collection keyword library", () => {
  it("has words of every kind and searches for every category", () => {
    const counts = keywordCounts();
    for (const c of INCIDENT_CATEGORIES) {
      expect(counts[c].terms).toBeGreaterThan(60);
      expect(counts[c].swahili).toBeGreaterThan(15);
      expect(counts[c].actors).toBeGreaterThan(10);
      expect(counts[c].searches).toBeGreaterThanOrEqual(5);
    }
  });

  it("tells the kind of incident from a Kenyan headline", () => {
    const cases: [string, string][] = [
      ["Two killed as Pokot raiders strike Turkana village in revenge attack", "intercommunal"],
      ["Mob lynches suspected thief in Kayole", "crime"],
      ["Police shoot dead three suspects in Kayole crackdown", "security_forces"],
      ["IED explodes in Mandera, injuring KDF soldiers on patrol", "terrorism_aog"],
      ["Police lob teargas as Gen Z protesters march in Nairobi CBD", "protest"],
      ["Goons disrupt ODM rally in Homa Bay, journalists attacked", "political_violence"],
      ["Heavy fighting as rebels seize border town after airstrike", "conflict"],
      ["Majambazi wavamia duka la M-Pesa na kumuua mhudumu", "crime"],
      ["Waandamanaji watawanywa kwa vitoa machozi mjini Kisumu", "protest"],
    ];
    for (const [headline, category] of cases) expect(matchCategories(headline), headline).toContain(category);
  });

  it("gets incident headlines read, not ordinary news", () => {
    for (const h of [
      "Wakali Kwanza gang members arrested in Kisauni",
      "Bandits steal 200 goats in Kerio Valley",
      "Body of missing boda boda rider found dumped in Yala River",
      "Activist abducted by men in plain clothes, family says",
      "Chang'aa brewers flee as police raid dens in Kibera",
      "Wanamgambo wa al-Shabaab washambulia kambi ya polisi Lamu",
    ])
      expect(titleIsRelevant(h), h).toBe(true);
    for (const h of ["Kenya's tea exports rise in March", "Ruto meets governors on budget allocations", "Safaricom M-Pesa fees cut for small traders", "Union welcomes new pay deal for teachers"])
      expect(titleIsRelevant(h), h).toBe(false);
    expect(gateWords().length).toBeGreaterThan(1000);
  });

  it("writes searches a news engine accepts", () => {
    const qs = categorySearches("Kenya");
    expect(qs.length).toBe(INCIDENT_CATEGORIES.reduce((n, c) => n + INCIDENT_KEYWORDS[c].searches.length, 0));
    for (const { query } of qs) {
      expect(query.startsWith("Kenya (")).toBe(true);
      expect(query.length).toBeLessThan(300);
      let depth = 0;
      for (const ch of query.replace(/"[^"]*"/g, "")) {
        if (ch === "(") depth++;
        if (ch === ")") depth--;
        expect(depth).toBeGreaterThanOrEqual(0);
      }
      expect(depth, query).toBe(0);
      expect((query.match(/"/g) ?? []).length % 2, query).toBe(0);
    }
    expect(categorySearches("Tana River")[0].query.startsWith('"Tana River" (')).toBe(true);
  });

  it("runs Kenya's standing searches from the library", () => {
    // Kenya's own searches, plus the Africa-wide taxonomy streams for Kenya (lib/incidentTaxonomy.ts).
    const streams = new Set(taxonomyStreams().filter((s) => s.country === "KE").map((s) => s.url));
    const kenyaSearches = AFRICA_SOURCES.filter((s) => s.country === "KE" && s.url.includes("bing.com/news/search") && !streams.has(s.url));
    expect(kenyaSearches.length).toBe(categorySearches("Kenya").length + kenyaPlaceSearches().length + kenyaGangSearches().length);
    expect(new Set(kenyaSearches.map((s) => s.url)).size).toBe(kenyaSearches.length);
  });

  it("names every county and constituency, and searches places and gangs", () => {
    expect(COUNTIES).toHaveLength(47);
    expect(Object.keys(CONSTITUENCIES).sort()).toEqual([...COUNTIES].sort());
    expect(Object.values(CONSTITUENCIES).flat()).toHaveLength(290);
    expect(kenyaPlaceNames().length).toBeGreaterThan(800);
    for (const q of [...kenyaPlaceSearches(), ...kenyaGangSearches()]) {
      expect(q.length).toBeLessThan(400);
      expect((q.match(/"/g) ?? []).length % 2).toBe(0);
    }
    expect(titleIsRelevant("Wakali Wao gang members arrested in Kisauni")).toBe(true);
    expect(titleIsRelevant("Seven Lions gang terrorises Kitale residents")).toBe(true);
    expect(titleIsRelevant("Elite schools post top results")).toBe(false);
    expect(titleIsRelevant("KRA collects record revenue")).toBe(false);
    expect(titleIsRelevant("Judiciary opens new court in Wajir")).toBe(false);
  });
});
