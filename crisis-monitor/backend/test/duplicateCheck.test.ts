import { describe, expect, it } from "vitest";
import { groupSituationRows, type SituationRow } from "../src/lib/situationEvents";
import { plausibleCandidates, sameIncident } from "../src/lib/duplicateCheck";

const row = (id: string, p: Partial<SituationRow> = {}): SituationRow =>
  ({
    id, url: `https://${id}.example/a`, domain: `${id}.example`, title: "Curfew", type: "curfew", category: "security", severity: 2,
    countryCode: "SD", countryName: "Sudan", place: "El Geneina", lat: 13.45, lon: 22.45, precision: "place",
    eventDate: "2026-12-12", deaths: null, affected: null, summary: "Curfew declared in El Geneina", quote: "", confidence: "high",
    ...p,
  }) as SituationRow;

describe("one incident, one record", () => {
  it("folds a town-level and a state-level report of the same curfew, pinned at the town", () => {
    const out = groupSituationRows([
      row("a"),
      row("b", { place: "West Darfur", lat: 13.1, lon: 22.9, precision: "region", eventDate: "2026-12-13" }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].sources).toHaveLength(2);
    expect(out[0].place).toBe("El Geneina");
  });

  it("keeps two precisely located towns apart", () => {
    const out = groupSituationRows([row("a"), row("b", { place: "Zalingei", lat: 12.9, lon: 23.47 })]);
    expect(out).toHaveLength(2);
  });

  it("asks only about records near enough or coarsely located", () => {
    const c = (id: string, lat: number, lon: number, precision = "place") => ({ id, kind: "situation" as const, date: "2026-12-12", place: id, category: "STF", description: "x", lat, lon, precision });
    const out = plausibleCandidates({ lat: 13.45, lon: 22.45, precision: "place" }, [c("near", 13.3, 22.6), c("town60", 13.1, 22.9), c("far", 4.85, 31.6), c("state", 13.0, 24.0, "region")]);
    // Within 150 km the AI reads the details and decides (two villages near Baidoa can be one helicopter crash).
    expect(out.map((x) => x.id)).toEqual(["near", "town60", "state"]);
  });

  it("never offers Mogadishu as the same incident as fighting in Baidoa", () => {
    const c = (id: string, lat: number, lon: number) => ({ id, kind: "report" as const, date: "2026-12-12", place: id, category: "NSAG", description: "x", lat, lon, precision: "place" });
    expect(plausibleCandidates({ lat: 3.1167, lon: 43.65, precision: "place" }, [c("Mogadishu", 2.0469, 45.3182)])).toEqual([]);
  });

  it("treats no answer from the AI as not a duplicate", async () => {
    const env = { DB: {} } as never;
    expect(await sameIncident(env, { description: "x", date: "2026-12-12", place: null, category: null }, [])).toBeNull();
  });
});

import { sweepCandidates, type SweepItem } from "../src/lib/duplicateCheck";
describe("the standing duplicate sweep", () => {
  const it0 = (key: string, p: Partial<SweepItem> = {}): SweepItem => ({
    key, kind: "situation", countryCode: "SO", date: "2026-12-12", lat: 3.1167, lon: 43.65, precision: "place", category: "ACC",
    description: "A military helicopter crashed near Baidoa airport, killing four crew.", place: "Baidoa", sources: 1, manual: false, ...p,
  });
  it("offers the three Baidoa helicopter crashes to each other, across layers and categories", () => {
    const out = sweepCandidates([
      it0("s:1"),
      it0("i:2", { kind: "incident", category: "STF", description: "Somali army helicopter crash in Baidoa kills four crew members." }),
      it0("s:3", { date: "2026-12-13", lat: 3.12, lon: 43.66, description: "Military helicopter crashed at Baidoa airport, four killed" }),
    ]);
    const last = out.find((o) => o.item.key === "s:3")!;
    expect(last.cands.map((c) => c.key).sort()).toEqual(["i:2", "s:1"]);
  });
  it("does not offer a crash in Mogadishu", () => {
    expect(sweepCandidates([it0("a"), it0("b", { lat: 2.0469, lon: 45.3182, place: "Mogadishu" })])).toEqual([]);
  });
});

import { knownPlaceWithin } from "../src/lib/africaGeo";
describe("one helicopter crash, one place", () => {
  it("places 'Baidoa airport' and 'near Baidoa' on Baidoa, not on the model's guess", () => {
    expect(knownPlaceWithin("SO", "Baidoa airport")).toMatchObject({ lat: 3.1167, lon: 43.65, precision: "place" });
    expect(knownPlaceWithin("SO", "near Baidoa")).toMatchObject({ lat: 3.1167, lon: 43.65, precision: "approximate" });
    expect(knownPlaceWithin("SO", "Baidoa")).toBeNull();
  });
  it("still offers two estimated points 60 km apart to each other", () => {
    const a = { key: "a", kind: "situation" as const, countryCode: "SO", date: "2026-12-12", lat: 3.4, lon: 43.2, precision: "approximate", category: "ACC", description: "Military helicopter crash near Baidoa", place: "near Baidoa", sources: 1, manual: false };
    expect(sweepCandidates([a, { ...a, key: "b", lat: 3.1167, lon: 43.65, precision: "place", place: "Baidoa" }])).toHaveLength(1);
  });
});

describe("War Ciise and War Eysho", () => {
  it("offers two pins on villages 45 km apart to the AI", () => {
    const a = { key: "a", kind: "situation" as const, countryCode: "SO", date: "2026-12-12", lat: 3.35, lon: 43.35, precision: "place", category: "ACC", description: "Military helicopter crashed near Baidoa", place: "War Ciise", sources: 1, manual: false };
    expect(sweepCandidates([a, { ...a, key: "b", lat: 3.0, lon: 43.6, place: "War Eysho" }])).toHaveLength(1);
  });
});
