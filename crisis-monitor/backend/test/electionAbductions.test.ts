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
