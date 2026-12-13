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
    const out = plausibleCandidates({ lat: 13.45, lon: 22.45, precision: "place" }, [c("near", 13.1, 22.9), c("far", 4.85, 31.6), c("state", 4.85, 31.6, "region")]);
    expect(out.map((x) => x.id)).toEqual(["near", "state"]);
  });

  it("treats no answer from the AI as not a duplicate", async () => {
    const env = { DB: {} } as never;
    expect(await sameIncident(env, { description: "x", date: "2026-12-12", place: null, category: null }, [])).toBeNull();
  });
});
