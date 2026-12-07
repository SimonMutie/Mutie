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
vi.mock("./travelRisk", () => ({ travelRisk: vi.fn(async () => ({ corridors: [{ name: "Juba–Nimule", level: "High", week: 2, trend: "up", advice: "Convoy only", threats: ["ambush"], approximate: false, line: [[4.85, 31.6], [3.6, 32.05]] }], areas: [] })) }));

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
    expect(r.roads.features[0].geometry.coordinates).toEqual([[31.6, 4.85], [32.05, 3.6]]);
    expect(r.groups.find((g) => g.group === "Militia")?.count).toBe(1);
  });
});
