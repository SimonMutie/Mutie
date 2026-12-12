import { describe, expect, it, vi } from "vitest";

vi.mock("./conflictPicture", async (orig) => {
  const real = await orig<typeof import("./conflictPicture")>();
  return {
    ...real,
    conflictPicture: vi.fn(async () => ({
      incidents: [
        { lat: 4.85, lon: 31.6, place: "Juba", country: "SS", actor: "Security Forces", category: "STF", tactic: "Armed clash", details: "Clash", deaths: 3, reviewed: true, age: 1 },
        { lat: 4.86, lon: 31.58, place: "Juba", country: "SS", actor: "Militia", category: "ICV", tactic: "Attack", details: "Attack", deaths: 0, reviewed: false, age: 2 },
      ],
      escalations: [{ lat: 4.85, lon: 31.6, level: "critical", headline: "Fighting in Juba" }],
      lastWeekPoints: [],
    })),
  };
});


import { buildRiskPicture } from "./riskPicture";

describe("risk picture", () => {
  it("shades the state with incidents, flags the escalation and counts incidents by actor group", async () => {
    const r = await buildRiskPicture({} as never, Date.parse("2026-12-07T05:00:00Z"));
    expect(r.areas.features.length).toBe(1);
    const a = r.areas.features[0].properties;
    expect(a.count).toBe(2);
    expect(a.escalated).toBe(true);
    expect(a.escalation).toBe("Fighting in Juba");
    expect(r.incidents.features).toHaveLength(2);
    expect(r.groups.find((g) => g.group === "Militia")?.count).toBe(1);
  });
});
