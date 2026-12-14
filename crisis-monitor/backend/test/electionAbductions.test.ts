import { describe, expect, it } from "vitest";
import { codeReport } from "../src/lib/electionWatch";

/** Abductions of activists and critics are collected even when the story names no party or election (14 Dec 2026). */
describe("Election Watch: political abductions", () => {
  const cat = (t: string, s = "") => codeReport(t, s, "citizen.digital")?.category ?? null;
  it("collects them", () => {
    expect(cat("Mathe wa Ngara abducted by masked men on Nakuru-Nairobi Highway", "She was travelling from Mbale in Western Kenya to Juja.")).toBe("abduction");
    expect(cat("Kenya's FBI moves to court to compel police to produce missing activist Patrick Osoi", "Armed men seized him in Nairobi's Ruai area.")).toBe("abduction");
    expect(cat("Missing Activist Patrick Osoi Found in West Pokot Near Kenya-Uganda Border", "reportedly abducted by armed men in Ruai, Nairobi")).toBe("abduction");
    expect(cat("Linda Mwananchi opposes abduction of Tanzanian activist Twaha Mwaipaya", "Kamulu, Machakos County")).toBe("abduction");
    expect(cat("Vihiga family appeals for help to trace abducted kin", "abducted by unknown individuals; plain-clothes officers seen in Vihiga, Kenya")).toBe("abduction");
  });
  it("leaves crime kidnappings out", () => {
    expect(cat("Kidnappings of children in Bungoma put parents on edge", "A 13-year-old boy was abducted near Bungoma town, Kenya")).toBe(null);
    expect(cat("Businessman kidnapped for ransom in Nakuru", "Kenya police say the gang demanded Sh2m ransom")).toBe(null);
  });
});

import { lensCandidates } from "../src/lib/electionReport";
describe("Election analysis: the Lens's own records are read in wide", () => {
  const row = (details: string, extra: Record<string, unknown> = {}) => ({ d: "2026-12-10", country: "KE", province: null, county: null, city: null, precise_location: null, latitude: null, longitude: null, sector: null, actor: null, interest_group: null, tactic: "", details, deaths: 0, kidnapped: 0, reviewed: 0, url: "https://lens.example/1", ...extra }) as never;
  it("takes abductions with the marks of enforced disappearance and attacks on rallies", () => {
    const got = lensCandidates([
      row("Unidentified men in unmarked vehicles raided the Bumula home of an MP's team and took five people."),
      row("An armed group abducted a South Sudanese student from an office block in Ngara, Nairobi."),
      row("Unknown individuals hurled teargas canisters into the crowd at a Jubilee rally in Kisii town."),
      row("Armed men in plain clothes seized activist Patrick Osoi at Zidali Estate in Ruai.", { kidnapped: 1 }),
      row("A 13-year-old boy was abducted near Bungoma town."),
      row("Robbers attacked a shop in Kisumu and stole phones."),
    ]);
    expect(got.map((c) => c.category)).toEqual(["abduction", "abduction", "protest_policing", "abduction"]);
  });
});
