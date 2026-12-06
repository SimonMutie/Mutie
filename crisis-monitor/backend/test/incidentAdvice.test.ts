import { describe, expect, it } from "vitest";
import { defaultAdvice } from "../src/lib/incidentAdvice";

describe("advice for an alert", () => {
  it("fits the level, what happened and how well the place is known", () => {
    const crit = defaultAdvice({ level: "critical", locationLabel: "Nasir, Upper Nile", countryName: "South Sudan", geoPrecision: "place", indicatorIds: ["air_or_drone_strike"] });
    expect(crit[0]).toMatch(/Suspend non-essential movement in and around Nasir, Upper Nile/);
    expect(crit.join(" ")).toMatch(/hard shelter/);
    const vague = defaultAdvice({ level: "elevated", locationLabel: null, countryName: "Sudan", geoPrecision: "region", indicatorIds: ["armed_clash"], preliminary: true });
    expect(vague[0]).toMatch(/Review movement plans for the affected area of Sudan/);
    expect(vague.length).toBeLessThanOrEqual(4);
    expect(vague.join(" ")).toMatch(/not yet confirmed/);
  });
});
