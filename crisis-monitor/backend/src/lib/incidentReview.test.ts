import { describe, expect, it, vi } from "vitest";
import { isReactionOnly } from "./incidentReview";

vi.mock("./llm", async (orig) => {
  const real = await orig<typeof import("./llm")>();
  return {
    ...real,
    callStructured: vi.fn(async () => ({
      data: { records: [{ index: 1, keep: true, reason: "the attack", corrected_description: null }, { index: 2, keep: false, reason: "the governor's directive" }] },
      provider: "anthropic",
      model: "test",
    })),
  };
});

describe("pure incidents", () => {
  it("recognises a reaction or follow-up written up as if it were the incident", () => {
    for (const t of [
      "The government condemned the attack on Baidoa and ordered an investigation.",
      "Regional Commissioner Albert Chalamila directed police to hunt down the robbers in Kariakoo.",
      "Le ministre de la Sécurité a ordonné le renforcement du dispositif à Diffa après l'attaque.",
      "Mkuu wa Mkoa ameagiza polisi kuwasaka majambazi waliovamia duka.",
      "An investigation has been launched into the deaths of three miners in Geita.",
      "The funeral of the five soldiers killed in Mora was held on Sunday.",
    ]) expect(isReactionOnly(t), t).toBe(true);
    for (const t of [
      "Gunmen killed five villagers in Mora, Far North, Cameroon, on 10 December.",
      "Police arrested 20 suspects in Kariakoo, Dar es Salaam, on Thursday after a robbery.",
      "Des hommes armés ont attaqué un poste de la garde nationale à Diffa le 11 décembre.",
    ]) expect(isReactionOnly(t), t).toBe(false);
  });

  it("drops what the AI's second reading finds is not an incident", async () => {
    const { pureIncidents } = await import("../escalationIncidents");
    const base = { countryCode: "CM", countryName: "Cameroon", place: "Mora", admin1: "Far North", modelLat: null, modelLon: null, eventDate: "2026-12-10", dateBasis: "stated" as const, taxonomy: "CON" as const, taxonomySecondary: [], masterCategory: "NSAG" as const, incidentType: "NSAG-01", actors: [], indicators: [], fatalities: 5, trajectory: "unclear" as const, trajectoryReason: null, significance: null, confidence: "high" as const, notes: [] };
    const out = await pureIncidents(
      {} as never,
      { url: "https://x.example", title: "Attack in Mora", text: "Gunmen killed five villagers in Mora on 10 December. The governor directed troops to secure the area.", textBasis: "full_text", publishedAt: "2026-12-11T08:00:00Z", domain: "x.example" } as never,
      [
        { ...base, whatHappened: "Gunmen killed five villagers in Mora, Far North, Cameroon, on 10 December." },
        { ...base, whatHappened: "Troops were sent to secure Mora on 11 December." },
      ],
      []
    );
    expect(out.reports.map((r) => r.whatHappened)).toEqual(["Gunmen killed five villagers in Mora, Far North, Cameroon, on 10 December."]);
  });
});
