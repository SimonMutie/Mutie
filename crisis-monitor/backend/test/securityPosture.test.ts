import { describe, expect, it } from "vitest";
import { titleIsRelevant } from "../src/lib/titleGate";
import { INDICATOR_BY_ID } from "../src/lib/escalationCodebook";
import { codeHeadline } from "../src/lib/headlineCoder";

describe("security posture headlines are read", () => {
  const read = [
    "Western Equatoria deploys forces along Maridi-Mundri-Juba road",
    "Government beefs up patrols on Juba-Nimule highway",
    "Army reinforces positions near the border",
    "Increased military presence in Kapoeta",
    "Troops massing near Abyei",
    "Le gouvernement déploie des renforts à Beni",
    "Polisi wametumwa Marsabit",
    "الجيش يدفع بتعزيزات إلى الفاشر",
  ];
  for (const h of read) it(h, () => expect(titleIsRelevant(h)).toBe(true));
  it("the headline rules code a deployment as a security measure", () => {
    const c = codeHeadline({ title: "Western Equatoria deploys forces along Maridi-Mundri-Juba road", feedText: "The state government has deployed security forces after recent ambushes and abductions of road users.", publishedAt: "2026-12-15T06:00:00Z" }) as unknown as { events?: { indicators: { id: string }[] }[] };
    expect((c.events?.[0]?.indicators ?? []).map((i) => i.id)).toContain("emergency_measures");
  });
  it("the coding category names deployments", () => {
    expect(INDICATOR_BY_ID.emergency_measures.definition).toMatch(/deployed, redeployed or reinforced/);
  });
});
