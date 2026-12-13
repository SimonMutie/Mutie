import { describe, expect, it } from "vitest";
import { involvesAidWorkers, isAbduction } from "../src/lib/aidWorkers";

describe("aid and NGO staff involved", () => {
  it.each([
    "Gunmen abducted three aid workers near Kaga-Bandoro.",
    "An MSF clinic in Zémio was looted overnight.",
    "Armed men attacked a WFP convoy on the Bria road.",
    "A UN vehicle was ambushed near Bambari, injuring two UN staff.",
    "Deux travailleurs humanitaires enlevés près de Ndélé.",
    "Le véhicule d'une ONG braqué sur l'axe Bouar-Baboua.",
    "Le personnel de MSF a été pris pour cible à Batangafo.",
    "Des humanitaires attaqués à Paoua.",
    "Dois trabalhadores humanitários raptados em Cabo Delgado.",
    "مقتل اثنين من عمال الإغاثة في دارفور",
    "Wafanyakazi wa misaada wawili walitekwa nyara.",
    "A Red Cross driver was killed in a road accident near Juba.",
  ])("flags: %s", (t) => expect(involvesAidWorkers(t)).toBe(true));
  it.each([
    "Five men stole a briefcase from a Chinese national on Avenida Marginal, according to SERNIC.",
    "According to the NGO Human Rights Watch, soldiers killed 12 villagers.",
    "OCHA says 3,000 people fled the fighting in Ituri.",
    "Selon l'ONG, 12 civils ont été tués à Bossangoa.",
  ])("does not flag: %s", (t) => expect(involvesAidWorkers(t)).toBe(false));
});

describe("abductions", () => {
  it("spots an abduction by code or by its words, in several languages", () => {
    expect(isAbduction("CRM-07")).toBe(true);
    expect(isAbduction(null, "Gunmen kidnapped a businessman in Kaduna")).toBe(true);
    expect(isAbduction(null, "Trois commerçants enlevés sur l'axe Bangui-Damara")).toBe(true);
    expect(isAbduction(null, "Five men stole a briefcase on Avenida Marginal")).toBe(false);
  });
});
