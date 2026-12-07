import { describe, expect, it, vi } from "vitest";

vi.mock("./conflictPicture", async (orig) => {
  const real = await orig<typeof import("./conflictPicture")>();
  return {
    ...real,
    conflictPicture: vi.fn(async () => ({
      incidents: [
        { lat: 4.85, lon: 31.6, place: "Juba", country: "SS", actor: "Security Forces", tactic: "Armed clash", details: "Clash", deaths: 3, reviewed: true, age: 1 },
        { lat: 4.86, lon: 31.58, place: "Juba", country: "SS", actor: "Militia", tactic: "Attack", details: "Attack", deaths: 0, reviewed: false, age: 2 },
      ],
      escalations: [{ lat: 4.85, lon: 31.6, level: "critical", headline: "Fighting in Juba" }],
      lastWeekPoints: [],
    })),
  };
});


import { buildRiskPicture } from "./riskPicture";

describe("risk picture", () => {
  it("shades the state with incidents, flags the escalation and draws roads lon/lat", async () => {
    const r = await buildRiskPicture({} as never, Date.parse("2026-12-07T05:00:00Z"));
    expect(r.areas.features.length).toBe(1);
    const a = r.areas.features[0].properties;
    expect(a.count).toBe(2);
    expect(a.escalated).toBe(true);
    expect(a.escalation).toBe("Fighting in Juba");
    expect(r.incidents.features).toHaveLength(2);
    // Only the stretches rated above Low come back: here the roads around Juba.
    const juba = r.roads.features;
    expect(juba.length).toBeGreaterThan(0);
    expect(juba.every((f) => f.properties.country === "SS" || f.properties.country === "UG")).toBe(true);
    expect(r.groups.find((g) => g.group === "Militia")?.count).toBe(1);
  });
});
