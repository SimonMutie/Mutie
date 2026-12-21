import { describe, expect, it } from "vitest";
import { isPoliticalEscalation } from "../src/lib/riskPicture";

describe("escalations that do not hatch the risk map", () => {
  it("leaves out political events and protests, coded or not", () => {
    expect(isPoliticalEscalation({ category: "POL", headline: "Opposition rally in Nakuru" })).toBe(true);
    expect(isPoliticalEscalation({ category: "PRO", headline: "Teachers protest pay" })).toBe(true);
    expect(isPoliticalEscalation({ category: "NSAG", headline: "Al-Shabaab attack in Mandera" })).toBe(false);
    expect(isPoliticalEscalation({ category: null, headline: "Governor impeachment vote sparks tension" })).toBe(true);
    expect(isPoliticalEscalation({ category: null, headline: "Gunmen kill five after campaign rally" })).toBe(false);
    expect(isPoliticalEscalation({ category: null, headline: "Bandits raid villages in Baringo" })).toBe(false);
  });
});
