import { describe, expect, it } from "vitest";
import { isMaritime, nearBox, plausibleCandidates, sweepCandidates, type SweepItem } from "../src/lib/duplicateCheck";

const item = (key: string, countryCode: string, lat: number, lon: number, description: string, category: string | null = "NSAG", date = "2026-12-20"): SweepItem => ({
  key, kind: "situation", countryCode, date, lat, lon, precision: "place", category, description, place: null, sources: 1, manual: false,
});

describe("one incident reported from several places", () => {
  it("compares a strike on a tanker placed at Djibouti with the same strike placed at Zeila", () => {
    const a = item("a", "DJ", 11.59, 43.15, "A drone struck an oil tanker in the Gulf of Aden off Djibouti.");
    const b = item("b", "SO", 11.35, 43.47, "Tanker hit by a drone off the coast near Zeila.", "STF");
    const out = sweepCandidates([a, b]);
    expect(out[0]?.cands.map((c) => c.key)).toEqual(["a"]);
  });
  it("compares reports in different languages placed close together", () => {
    const a = item("a", "SD", 15.45, 36.4, "Several miners died when a gold mine collapsed in Kassala.", "ACC");
    const b = item("b", "SD", 15.5, 36.42, "وفاة وإصابة عدد من المعدنين في انهيار منجم الكركارة بولاية كسلا", null);
    expect(sweepCandidates([a, b])[0]?.cands.map((c) => c.key)).toEqual(["a"]);
  });
  it("does not compare unrelated incidents across a border far apart", () => {
    const a = item("a", "KE", -1.29, 36.82, "Gunmen attacked a bus in Nairobi.");
    const b = item("b", "TZ", -6.79, 39.21, "Gunmen attacked a bus in Dar es Salaam.");
    expect(sweepCandidates([a, b])).toEqual([]);
  });
  it("lets ships be placed far apart, other incidents not", () => {
    expect(isMaritime("Houthi missile hits a cargo ship in the Red Sea")).toBe(true);
    expect(isMaritime("Bus crash on the Nairobi road")).toBe(false);
    const rec = { lat: 12.78, lon: 45.04, precision: "place", description: "Tanker attacked off Aden" };
    const c = { id: "1", kind: "report" as const, date: "2026-12-20", place: "Djibouti", category: null, description: "A tanker was struck at sea", lat: 11.59, lon: 43.15, precision: "place" };
    expect(plausibleCandidates(rec, [c])).toHaveLength(1);
    expect(plausibleCandidates({ ...rec, description: "Clashes in Aden" }, [{ ...c, description: "Clashes in Djibouti" }])).toHaveLength(0);
    const [la0, la1] = nearBox(11.6, 43.1);
    expect(la1 - la0).toBeGreaterThan(10);
  });
});
