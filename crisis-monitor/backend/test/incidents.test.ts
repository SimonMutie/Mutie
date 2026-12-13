import { describe, it, expect } from "vitest";
import { assignIncident, canonicalUrl, computeIncident, isLive, locationLabel, pickBatch, type Candidate, type IncidentAnchor, type StoredReport } from "../src/escalationIncidents";

let seq = 0;
function report(over: Partial<StoredReport>): StoredReport {
  seq++;
  return {
    id: `r${seq}`, articleId: `a${seq}`, incidentId: null, countryCode: "ET", countryName: "Ethiopia", place: "Mekelle", admin1: "Tigray",
    lat: 13.4967, lon: 39.4753, geoPrecision: "place", geoMethod: "curated", geoLabel: "Mekelle", eventDate: "2026-10-02", dateBasis: "stated",
    actors: ["ENDF"], indicators: [{ id: "air_or_drone_strike", label: "Air or drone strike", quote: `a drone strike hit the outskirts of Mekelle on Wednesday morning (${seq})` }],
    fatalities: null, trajectory: "escalation", trajectoryReason: null, whatHappened: "A drone strike hit Mekelle.", significance: null, confidence: "high",
    notes: [], excerpt: "", url: `https://site${seq}.example/a`, title: `Title ${seq}`, domain: `site${seq}.example`, publishedAt: "2026-10-02T10:00:00Z", textBasis: "full_text", ...over,
  };
}
const anchor = (over: Partial<IncidentAnchor>): IncidentAnchor => ({ id: "i1", countryCode: "ET", regionKey: "tigray", lat: 13.4967, lon: 39.4753, geoPrecision: "place", reportCount: 1, ...over });

describe("incident assignment never crosses a border", () => {
  it("joins the incident at the same place, and only that: incidents are not grouped", () => {
    expect(assignIncident(report({ place: "Mekelle", geoLabel: "Mekelle", lat: 13.6, lon: 39.5 }), [anchor({ label: "Mekelle" })])).toBe("i1");
    // Another town 12 km away is another incident.
    expect(assignIncident(report({ place: "Quiha", geoLabel: "Quiha", lat: 13.43, lon: 39.57 }), [anchor({ label: "Mekelle" })])).toBeNull();
    // An unnamed spot joins only within a few km.
    expect(assignIncident(report({ geoLabel: null, lat: 13.5, lon: 39.48 }), [anchor({})])).toBe("i1");
    expect(assignIncident(report({ geoLabel: null, lat: 13.6, lon: 39.5 }), [anchor({})])).toBeNull();
  });
  it("does not join an incident in another country, however close", () => {
    // Zalambessa (ET) is a few km from Eritrea; an Eritrea incident right there must not absorb it.
    expect(assignIncident(report({ lat: 14.52, lon: 39.38 }), [anchor({ id: "er", countryCode: "ER", lat: 14.6, lon: 39.4 })])).toBeNull();
  });
  it("opens a new incident for a distant place in the same region", () => {
    expect(assignIncident(report({ place: "Humera", geoLabel: "Humera", lat: 14.299, lon: 36.6136 }), [anchor({})])).toBeNull();
  });
  it("a region-only report joins only that region's own incident, never one at a town in it", () => {
    expect(assignIncident(report({ place: null, geoLabel: "Tigray", geoPrecision: "region", lat: 13.9, lon: 39.0 }), [anchor({})])).toBeNull();
    expect(assignIncident(report({ place: null, geoLabel: "Tigray", geoPrecision: "region", lat: 13.9, lon: 39.0 }), [anchor({ id: "r", geoPrecision: "region", label: "Tigray" })])).toBe("r");
    expect(assignIncident(report({ place: null, admin1: null, geoLabel: null, geoPrecision: "country", lat: 9.1, lon: 40.5 }), [anchor({})])).toBeNull();
  });
});

describe("a hand-placed incident takes only reports near its pin", () => {
  const badme = anchor({ id: "badme", lat: 14.73, lon: 37.8, pinned: true });
  it("fighting at Irob does not join the incident an admin placed at Badme", () => {
    expect(assignIncident(report({ place: "Irob", geoLabel: "Irob", lat: 14.45, lon: 39.6 }), [badme])).toBeNull();
    expect(assignIncident(report({ place: null, geoLabel: "Tigray", geoPrecision: "region", lat: 13.9, lon: 39.0 }), [badme])).toBeNull();
  });
  it("a report at Badme itself still joins it", () => {
    expect(assignIncident(report({ place: "Badme", geoLabel: "Badme", lat: 14.72, lon: 37.82 }), [badme])).toBe("badme");
  });
});

describe("computeIncident", () => {
  it("lists each indicator with its quote and the numbered source it came from", () => {
    const a = report({});
    const b = report({ indicators: [{ id: "air_or_drone_strike", label: "Air or drone strike", quote: "a second strike was reported by residents of the city late on Wednesday" }, { id: "mass_displacement", label: "Mass displacement", quote: "thousands fled toward Adigrat after the strike" }], publishedAt: "2026-10-02T12:00:00Z" });
    const c = computeIncident([a, b]);
    expect(c.sources.map((s) => s.n)).toEqual([1, 2]);
    expect(c.sources[0].url).toBe(b.url); // newest first
    const strike = c.indicators.find((i) => i.id === "air_or_drone_strike")!;
    expect(strike.evidence).toHaveLength(2);
    expect(strike.evidence.every((e) => c.sources.some((s) => s.n === e.source))).toBe(true);
    expect(c.level).toBe("elevated");
    expect(c.criteriaMet.length).toBeGreaterThan(0);
  });
  it("places the marker at the most specific location reported", () => {
    const regionOnly = report({ place: null, geoLabel: "Tigray", geoPrecision: "region", geoMethod: "region-centroid", lat: 13.9, lon: 39.0 });
    const c = computeIncident([regionOnly, report({})]);
    expect(c.location.precision).toBe("place");
    expect(locationLabel(c.location)).toBe("Mekelle, Tigray");
  });
  it("counts syndicated copies of one wire story as a single source", () => {
    const quote = "Rapid Support Forces shelled the Abu Shouk displacement camp on Thursday, killing at least four people";
    const mk = () => report({ countryCode: "SD", confidence: "low", indicators: [{ id: "heavy_weapons", label: "Heavy weapons use", quote }] });
    // Same quote on two sites: still one source (alerted at once, marked as resting on one source so far).
    expect(computeIncident([mk(), mk()]).criteriaMet.join(" ")).toMatch(/one source so far/);
    // A genuinely different report is a second source.
    const other = report({ countryCode: "SD", confidence: "low", indicators: [{ id: "heavy_weapons", label: "Heavy weapons use", quote: "artillery fire struck the camp for a second day, according to the local resistance committee" }] });
    expect(computeIncident([mk(), other]).criteriaMet.join(" ")).not.toMatch(/one source so far/);
  });
  it("labels a country-level location as unspecified", () => {
    const c = computeIncident([report({ place: null, admin1: null, geoLabel: null, geoPrecision: "country", geoMethod: "country-centroid", lat: 9.1, lon: 40.5 })]);
    expect(locationLabel(c.location)).toBeNull();
  });
});

describe("helpers", () => {
  it("canonicalUrl ignores tracking parameters, www and trailing slashes", () => {
    expect(canonicalUrl("https://www.Example.com/news/story/?utm_source=x&id=5#top")).toBe(canonicalUrl("https://example.com/news/story?id=5"));
  });
  it("isLive keeps only what was reported in the last two days as happening within them", () => {
    const now = new Date("2026-10-03T06:00:00Z");
    const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
    expect(isLive({ eventDate: "2026-10-03", publishedAt: hoursAgo(2) }, now)).toBe(true);
    expect(isLive({ eventDate: "2026-10-02", publishedAt: hoursAgo(20) }, now)).toBe(true);
    expect(isLive({ eventDate: "2026-10-01", publishedAt: hoursAgo(40) }, now)).toBe(true);
    // Reported an hour ago, but about something four days back.
    expect(isLive({ eventDate: "2026-09-29", publishedAt: hoursAgo(1) }, now)).toBe(false);
    // Dated yesterday, but the article itself is more than two days old.
    expect(isLive({ eventDate: "2026-10-02", publishedAt: hoursAgo(49) }, now)).toBe(false);
    expect(isLive({ eventDate: "2026-10-02", publishedAt: hoursAgo(47) }, now)).toBe(true);
    // No publication time known: the event date alone decides.
    expect(isLive({ eventDate: "2026-10-01", publishedAt: null }, now)).toBe(true);
    expect(isLive({ eventDate: "2026-09-30", publishedAt: null }, now)).toBe(false);
  });
  it("isLive keeps every event for 48 hours, severe or not", () => {
    // Border gold-mine strikes: Saturday's strike, 200 dead, reported Sunday evening.
    const report = { eventDate: "2026-10-11", publishedAt: "2026-10-11T19:05:39Z" };
    const within = new Date("2026-10-13T18:00:00Z"); // about 47 hours after publication
    const after = new Date("2026-10-13T20:00:00Z"); // about 49 hours after publication
    expect(isLive(report, within)).toBe(true);
    expect(isLive({ ...report, fatalities: 200 }, within)).toBe(true);
    expect(isLive({ ...report, fatalities: 3, indicators: [{ id: "mass_atrocity" }] }, within)).toBe(true);
    expect(isLive(report, after)).toBe(false);
    expect(isLive({ ...report, fatalities: 200 }, after)).toBe(false);
  });
  it("pickBatch alternates between origins and de-duplicates", () => {
    const c = (id: string, origin: Candidate["origin"]): Candidate => ({ id, url: `https://x/${id}`, domain: "x", origin, title: null, feedText: null, publishedAt: null, priority: 0 });
    const batch = pickBatch([[c("a1", "africa-wire"), c("a2", "africa-wire"), c("a3", "africa-wire")], [c("w1", "wire-feed")], [c("a1", "gdelt"), c("g2", "gdelt")]], 5);
    expect(batch.map((b) => b.id)).toEqual(["a1", "w1", "g2", "a2", "a3"]);
  });
});

describe("only conflict escalates", () => {
  it("leaves a robbery with a shoot-out with police as a pin, however it was read", () => {
    const crime = (domain: string) =>
      report({
        domain,
        url: `https://${domain}/a`,
        articleId: domain,
        masterCategory: "CRM",
        fatalities: 1,
        indicators: [{ id: "armed_clash", quote: "an exchange of fire between the suspects and SERNIC agents" }, { id: "attack_on_security_forces", quote: "the suspects fired on the agents" }],
      });
    expect(computeIncident([crime("jornalnoticias.co.mz"), crime("t.me")]).level).toBe("watch");
  });
  it("still escalates the same reading by an armed group", () => {
    const nsag = (domain: string) =>
      report({ domain, url: `https://${domain}/a`, articleId: domain, masterCategory: "NSAG", indicators: [{ id: "armed_clash", quote: "insurgents clashed with the army near Macomia" }] });
    expect(computeIncident([nsag("a.mz"), nsag("b.mz")]).level).toBe("elevated");
  });
});

describe("abductions and aid workers are always flagged", () => {
  it("flags a criminal kidnapping as Elevated", () => {
    const c = computeIncident([report({ masterCategory: "CRM", incidentType: "CRM-07", indicators: [], whatHappened: "Gunmen kidnapped a trader for ransom in Kaduna." })]);
    expect(c.level).toBe("elevated");
    expect(c.abduction).toBe(true);
  });
  it("flags a robbery of NGO staff, marked as involving aid workers", () => {
    const c = computeIncident([report({ masterCategory: "CRM", indicators: [], whatHappened: "Armed men robbed two NGO staff of their vehicle near Bouar." })]);
    expect(c.level).toBe("elevated");
    expect(c.aidWorkers).toBe(true);
  });
});
