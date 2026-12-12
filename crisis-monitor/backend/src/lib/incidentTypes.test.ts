import { describe, expect, it } from "vitest";
import { INCIDENT_TYPES, asIncidentType, guessIncidentType, incidentTypeFor, incidentTypePromptText } from "./incidentTypes";
import { INCIDENT_CODEBOOK } from "./incidentCodebookData";
import { taxonomyPromptText } from "./incidentTaxonomy";

describe("incident types", () => {
  it("covers the three actor categories, each type mapped to a codebook operation of its sector", () => {
    const sector = { CON: "AOG", SEC: "SF", CRI: "CRM" } as const;
    for (const t of INCIDENT_TYPES) {
      const ops = INCIDENT_CODEBOOK.operations.filter((o) => o.sector === sector[t.category]).map((o) => o.name);
      expect(ops, `${t.code} → ${t.operation}`).toContain(t.operation);
      expect(t.terms.length, t.code).toBeGreaterThan(2);
    }
    expect(new Set(INCIDENT_TYPES.map((t) => t.code)).size).toBe(INCIDENT_TYPES.length);
  });

  it("keeps the coder's type when it fits the category, and guesses from the words otherwise", () => {
    expect(asIncidentType("sf-arr", "SEC")).toBe("SF-ARR");
    expect(asIncidentType("SF-ARR", "CON")).toBeNull();
    expect(incidentTypeFor("SF-ARR", "CON", "RSF fighters shelled El Fasher with artillery")).toBe("NSAG-ART");
    expect(guessIncidentType("SPLA-IO forces ambushed a convoy near Nasir", "CON")).toBe("NSAG-AMB");
    expect(guessIncidentType("A drone strike hit the market", "SEC")).toBe("SF-DRN");
    expect(guessIncidentType("Police arrested 12 suspects in Kisumu", "SEC")).toBe("SF-ARR");
    expect(guessIncidentType("Thugs mugged a woman in Westlands", "CRI")).toBe("CRM-MUG");
    expect(guessIncidentType("Burglars broke into a shop in Kampala", "CRI")).toBe("CRM-BUR");
    expect(guessIncidentType("Cambriolage d'une boutique à Bangui", "CRI")).toBe("CRM-BUR");
    expect(guessIncidentType("Panya road wavamia nyumba Dar es Salaam", "CRI")).toBe("CRM-MUG");
    expect(guessIncidentType("Floods in Beira", "DIS")).toBeNull();
  });

  it("is told to the coder", () => {
    expect(incidentTypePromptText()).toContain("SF-ARR Arrest / detention");
    expect(taxonomyPromptText()).toContain("CON Non-State Armed Group (NSAG)");
    expect(taxonomyPromptText()).toContain("SEC State Security Forces");
    expect(taxonomyPromptText()).toContain("CRI Criminal");
  });
});
