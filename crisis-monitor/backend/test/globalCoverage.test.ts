import { describe, it, expect } from "vitest";
import { GLOBAL_COUNTRIES, globalTier, coverageRegion } from "../src/lib/globalCoverage";
import { globalTaxonomyStreams } from "../src/lib/incidentTaxonomy";
import { GLOBAL_SOURCES } from "../src/data/globalSources";
import { wireIndicesForTick, wireSource, GLOBAL_INDEX_BASE, isGlobalSourceCountry } from "../src/data/wireSources";
import { AFRICA_SOURCES } from "../src/data/africaSources";
import { countryAt, resolvePlaceOffline, mentionsAfrica } from "../src/lib/africaGeo";
import { titleIsRelevant } from "../src/lib/titleGate";

describe("global coverage", () => {
  it("every country outside Africa and the Middle East is in the registry, with a tier", () => {
    expect(Object.keys(GLOBAL_COUNTRIES).length).toBeGreaterThan(150);
    expect(globalTier("UA")).toBe(1);
    expect(globalTier("BR")).toBe(2);
    expect(globalTier("FR")).toBe(3);
    expect(globalTier("KE")).toBeNull();
    expect(coverageRegion("MX")).toBe("Latin America & Caribbean");
    expect(coverageRegion("MM")).toBe("Southeast Asia");
  });

  it("searches each country by tier, in its own languages", () => {
    const s = globalTaxonomyStreams();
    const of = (c: string) => s.filter((x) => x.country === c);
    expect(of("UA").some((x) => x.lang === "uk")).toBe(true);
    expect(of("UA").some((x) => x.stream.startsWith("actors"))).toBe(true);
    expect(of("MX").some((x) => x.lang === "es" && x.url.includes("cc=MX"))).toBe(true);
    expect(of("AF").some((x) => x.lang === "fa")).toBe(true);
    expect(of("UA").length).toBeGreaterThan(of("BR").length);
    expect(of("BR").length).toBeGreaterThan(of("FR").length);
    expect(of("FR").length).toBe(2);
    for (const x of s) expect(x.url).toMatch(/^https:\/\/www\.bing\.com\/news\/search\?q=.+&format=rss/);
  });

  it("crawls Africa every tick and each global source every third tick, by stable index", () => {
    const counts = new Map<number, number>();
    for (let t = 0; t < 3; t++) for (const i of wireIndicesForTick(t)) counts.set(i, (counts.get(i) ?? 0) + 1);
    expect(counts.get(0)).toBe(3);
    expect(counts.get(GLOBAL_INDEX_BASE)).toBe(1);
    expect(counts.get(GLOBAL_INDEX_BASE + GLOBAL_SOURCES.length - 1)).toBe(1);
    expect(wireSource(GLOBAL_INDEX_BASE)).toBe(GLOBAL_SOURCES[0]);
    expect(wireSource(0)).toBe(AFRICA_SOURCES[0]);
    expect(isGlobalSourceCountry("UA") && isGlobalSourceCountry("WORLD") && !isGlobalSourceCountry("KE")).toBe(true);
  });

  it("places and checks events anywhere", () => {
    expect(countryAt(-6.21, 106.85)).toBe("ID"); // Jakarta
    expect(countryAt(19.43, -99.13)).toBe("MX"); // Mexico City
    const r = resolvePlaceOffline({ countryCode: "MM", place: "Lashio" } as never);
    expect(r.precision).toBe("place");
    expect(mentionsAfrica("Gunmen kill 12 in Culiacán, Mexico")).toBe(true);
  });

  it("the headline gate reads the added languages", () => {
    for (const t of ["Обстріл Харкова: є загиблі", "Взрыв в Белгороде", "کابل میں دھماکہ", "मणिपुर में हिंसा, दो की मौत", "ঢাকায় সংঘর্ষে আহত ২০", "Penembakan di Papua, dua tewas", "缅甸空袭造成多人死亡"]) {
      expect(titleIsRelevant(t), t).toBe(true);
    }
  });
});
