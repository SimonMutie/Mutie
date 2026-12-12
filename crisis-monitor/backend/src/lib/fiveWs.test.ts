import { describe, expect, it } from "vitest";
import { withFiveWs } from "./escalationCoder";

describe("5 Ws and H in every incident's details", () => {
  it("adds where, when, who and an unreported motive when the text leaves them out", () => {
    const t = withFiveWs("Gunmen shot dead two traders with rifles.", { place: "Bambari", admin1: "Ouaka", country: "Central African Republic", date: "2026-12-10", who: ["3R"] })!;
    expect(t).toMatch(/Where: Bambari, Ouaka, Central African Republic\./);
    expect(t).toMatch(/When: Thursday, 10 December 2026\./);
    expect(t).toMatch(/Who: 3R\./);
    expect(t).toMatch(/Why: motive not reported\./);
  });
  it("leaves complete details alone", () => {
    const s = "On 10 December 3R fighters shot dead two traders in Bambari over a cattle dispute, using rifles.";
    expect(withFiveWs(s, { place: "Bambari", admin1: null, country: "Central African Republic", date: "2026-12-10", who: ["3R"] })).toBe(s);
  });
});
