import { describe, expect, it } from "vitest";
import { TAXONOMY, classifyText, priorityFor, taxonomyGate, taxonomyStreams, asTaxonomyCode } from "./incidentTaxonomy";

describe("incident taxonomy", () => {
  it("has the fourteen categories, each with words in every language and a search", () => {
    expect(TAXONOMY.map((c) => c.code)).toEqual(["CON", "CRI", "SEC", "PRO", "COM", "POL", "DIS", "ACC", "HEA", "MAR", "BOR", "KID", "HUM", "INF"]);
    for (const c of TAXONOMY) {
      for (const lang of ["en", "fr", "ar", "pt", "es", "sw"] as const) expect(c[lang].length, `${c.code} ${lang}`).toBeGreaterThan(0);
      expect(c.search.en.length).toBeGreaterThan(10);
    }
  });

  it("gets incident headlines read in every language, and leaves sport alone", () => {
    for (const h of [
      "Bus crash kills 14 on Nairobi-Mombasa highway",
      "Cholera outbreak: 30 suspected cases in Kasai",
      "Gunshots heard as residents flee Bunia neighbourhood",
      "Inondations à Niamey : 12 morts",
      "Naufrage d'une pirogue au large de Mbour",
      "اشتباكات قبلية في جنوب دارفور",
      "Ataque armado em Macomía deixa três mortos",
      "Mafuriko yaua watu watano Kilifi",
      "Internet shutdown in Ethiopia's Amhara region",
      "Pirates board tanker off Somalia",
      "Rising tensions in Laikipia as herders move in",
    ]) expect(taxonomyGate(h), h).toBe(true);
    for (const h of ["Striker scored a hat-trick in the derby", "Ghana's music awards: full list of winners"]) expect(taxonomyGate(h), h).toBe(false);
    expect(taxonomyGate("Stampede at stadium derby leaves 4 dead")).toBe(true);
  });

  it("names the categories a text touches", () => {
    expect(classifyText("Gunmen kidnapped 20 students and demanded ransom").codes).toContain("KID");
    expect(classifyText("Floods swept away homes in Beira").codes[0]).toBe("DIS");
    expect(classifyText("Rising tensions as both sides mobilise").tier).toBe(3);
  });

  it("rates priority by severity, not words", () => {
    expect(priorityFor("ACC", 14, null)).toBe("P1");
    expect(priorityFor("SEC", 1, null)).toBe("P1");
    expect(asTaxonomyCode("TER")).toBe("CON");
    expect(priorityFor("CRI", 1, null)).toBe("P2");
    expect(priorityFor("PRO", null, null)).toBe("P3");
    expect(priorityFor("PRO", null, null, { confidence: "low" })).toBe("P4");
    expect(asTaxonomyCode("kid")).toBe("KID");
    expect(asTaxonomyCode("XYZ")).toBeNull();
  });

  it("searches every African country in its news languages", () => {
    const s = taxonomyStreams();
    expect(new Set(s.map((x) => x.country)).size).toBe(55);
    expect(s.filter((x) => x.country === "ML" && x.lang === "fr").length).toBeGreaterThan(5);
    expect(s.filter((x) => x.country === "SD" && x.lang === "ar").length).toBeGreaterThan(5);
    expect(s.every((x) => x.url.startsWith("https://www.bing.com/news/search?q=") && x.url.length < 2000)).toBe(true);
    expect(new Set(s.map((x) => x.url)).size).toBe(s.length);
  });
});

describe("Tanzania", () => {
  it("reads Swahili security headlines and searches every region", async () => {
    const { regionStreams } = await import("./incidentTaxonomy");
    for (const h of ["Panya road wavamia nyumba Dar es Salaam", "Jeshi la Polisi latoa taarifa ya mauaji Geita", "Kivuko kilizama Ziwa Victoria", "Mwanaharakati atekwa na watu wasiojulikana", "Mgao wa umeme waendelea Mwanza"]) expect(taxonomyGate(h), h).toBe(true);
    expect(classifyText("Majambazi wavamia duka Mbeya").codes).toContain("CRI");
    const tz = regionStreams().filter((s) => s.country === "TZ");
    expect(tz.length).toBe(70);
    expect(tz.some((s) => s.query.startsWith('"Dar es Salaam"') && s.lang === "sw")).toBe(true);
  });
});

describe("Central African Republic", () => {
  it("reads its armed groups and searches every prefecture in French and English", async () => {
    const { regionStreams } = await import("./incidentTaxonomy");
    for (const h of ["Les anti-balaka attaquent un village près de Bossangoa", "Des éléments du 3R signalés à Bocaranga", "Exactions des zaraguinas sur l'axe Bouar-Baboua", "Mbororo armés dans la Nana-Grébizi"]) expect(taxonomyGate(h), h).toBe(true);
    const cf = regionStreams().filter((s) => s.country === "CF");
    expect(cf.filter((s) => s.lang === "fr").length).toBe(112);
    // 13 Dec 2026: the sub-prefectures and villages where CAR incidents are reported are searched too.
    expect(cf.some((s) => s.query.startsWith('"Am Dafok"'))).toBe(true);
    expect(cf.some((s) => s.query.startsWith('"Haut-Mbomou"'))).toBe(true);
  });
});

describe("Uganda", () => {
  it("reads Ugandan reporting and searches every sub-region", async () => {
    const { regionStreams } = await import("./incidentTaxonomy");
    for (const h of ["Karimojong warriors raid kraal in Napak", "Abazigu balumbye amaka e Masaka", "Boda boda thugs kill rider in Wakiso", "Mob justice: suspected thief lynched in Mbale", "Kifeesi gang terrorises Kampala suburbs"]) expect(taxonomyGate(h), h).toBe(true);
    const ug = regionStreams().filter((s) => s.country === "UG");
    expect(ug.length).toBe(46 * 2);
  });
});

describe("Zambia", () => {
  it("reads Zambian reporting and searches every province and town", async () => {
    const { regionStreams } = await import("./incidentTaxonomy");
    for (const h of ["PF cadres clash with UPND cadres in Kanyama", "Jerabos die in Black Mountain slag dump collapse", "Abapolisi bakwata ba kaponya ku Kitwe"]) expect(taxonomyGate(h), h).toBe(true);
    expect(regionStreams().filter((s) => s.country === "ZM").length).toBe(35);
  });
});

describe("Malawi", () => {
  it("reads Malawian reporting and searches every district town", async () => {
    const { regionStreams } = await import("./incidentTaxonomy");
    for (const h of ["Man with albinism abducted in Machinga", "Apolisi amanga mbava ku Lilongwe", "Mob justice: suspected thief lynched in Zomba"]) expect(taxonomyGate(h), h).toBe(true);
    expect(regionStreams().filter((s) => s.country === "MW").length).toBe(28);
  });
});

describe("the 21-country directory (12 Dec 2026)", () => {
  it("searches the hotspot regions in the countries' own languages", async () => {
    const { regionStreams } = await import("./incidentTaxonomy");
    const s = regionStreams();
    expect(s.some((x) => x.country === "LY" && x.lang === "ar" && x.query.startsWith("طرابلس"))).toBe(true);
    expect(s.some((x) => x.country === "EG" && x.lang === "ar" && x.query.startsWith('"شمال سيناء"'))).toBe(true);
    expect(s.some((x) => x.country === "AO" && x.lang === "pt" && x.query.startsWith("Cabinda"))).toBe(true);
    expect(s.some((x) => x.country === "BF" && x.lang === "fr" && x.query.startsWith("Djibo"))).toBe(true);
    expect(s.some((x) => x.country === "GQ" && x.lang === "es")).toBe(true);
    expect(new Set(s.map((x) => x.url)).size).toBe(s.length);
  });
  it("reads their security headlines", () => {
    for (const h of ["Bawku: curfew extended after renewed shooting", "Mashurugwi gang attacks miners in Kwekwe", "Clashes between Radaa and 444 Brigade in Tripoli", "Les microbes sèment la terreur à Abobo", "Ataque da FLEC em Cabinda", "Cash-in-transit heist on the N1"]) expect(taxonomyGate(h), h).toBe(true);
  });
});

describe("Swahili (12 Dec 2026)", () => {
  it("gets Swahili incident headlines of every kind read", () => {
    for (const h of [
      "Majambazi wavamia duka la simu Kariakoo", "Mwanamke akatwa mapanga Geita", "Watu watatu wanashikiliwa na polisi kwa tuhuma za mauaji",
      "Kivuko chazama Ziwa Victoria", "Mafuriko yaathiri kaya 200 Rufiji", "Mlipuko wa kipindupindu Kigoma", "Wafanyabiashara Kariakoo waanza mgomo",
      "Mgogoro wa wakulima na wafugaji Kilosa", "Wafuasi wa CHADEMA watawanywa kwa mabomu ya machozi", "Mwanaharakati atekwa na watu wasiojulikana",
      "Taharuki Mbagala baada ya milio ya risasi", "Moto mkubwa wateketeza soko la Karume",
    ]) expect(taxonomyGate(h), h).toBe(true);
    for (const h of ["Simba yaichapa Yanga mabao 2", "Utalii Zanzibar waongezeka"]) expect(taxonomyGate(h), h).toBe(false);
  });
});

describe("French (12 Dec 2026)", () => {
  it("gets Sahel, Chad and Central African headlines of every kind read", () => {
    for (const h of [
      "Tillabéri : des HANI attaquent un poste de la garde nationale", "Burkina : une dizaine de terroristes neutralisés par les VDP", "Tchad : des coupeurs de route sèment la terreur sur l'axe Moundou-Doba",
      "Mali : le FLA revendique une embuscade près de Kidal", "Centrafrique : trois éleveurs peuls tués à Bocaranga", "Niger : enlèvement de deux commerçants à Maradi",
      "N'Djamena : un braquage dans le quartier Chagoua", "Ségou : un véhicule a sauté sur une mine", "Abéché : interpellation de cinq présumés trafiquants",
      "Bangui : pirogue chavirée sur l'Oubangui, 7 noyés", "Mopti : inondations, des centaines de sinistrés", "Ouaddaï : conflit éleveurs-agriculteurs, 4 morts",
    ]) expect(taxonomyGate(h), h).toBe(true);
    for (const h of ["Arrêté ministériel portant nomination", "Festival : une manifestation culturelle à Bamako"]) expect(taxonomyGate(h), h).toBe(false);
  });
});

describe("francophone Africa, local variants (12 Dec 2026)", () => {
  it("reads local ways of naming incidents across French-speaking Africa", () => {
    for (const h of [
      "Abobo : des microbes sèment la panique", "Kinshasa : des kulunas arrêtés à Matete", "Madagascar : les dahalos emportent 200 zébus", "Beni : les ADF tuent 12 civils",
      "Dakar : un agresseur lynché à Pikine", "Conakry : heurts sur l'axe Hamdallaye-Bambeto", "Burundi : des Imbonerakure accusés de bastonnades", "Brazzaville : les bébés noirs frappent encore",
      "Libreville : crime rituel à Owendo", "Lomé : collision mortelle entre un camion et un zémidjan", "Douala : les benskineurs en grève", "Ndjamena : les clandomen dans la rue",
      "Bujumbura : opération coup de poing contre les malfrats", "Bamako : un gbaka se renverse, cinq morts", "Kisangani : naufrage d'une baleinière sur le fleuve",
    ]) expect(taxonomyGate(h), h).toBe(true);
    for (const h of ["Football : les Lions remportent la CAN", "Concert de Fally Ipupa à Paris"]) expect(taxonomyGate(h), h).toBe(false);
  });
});
