import { describe, expect, it, vi } from "vitest";
import { fakeD1 } from "./fakeD1";
import type { Env } from "../src/bindings";

const calls: { user: string; system: string }[] = [];
vi.mock("../src/lib/llm", () => ({
  callStructured: async (_env: unknown, call: { user: string; system: string }) => {
    calls.push(call);
    if (call.user.includes("Thugs on a motorbike")) return { data: { incidents: [{ n: 1, sector: "CRIMINAL", actor: "SMALL GROUP", operation: "ROBBERY-FIREARM", tactic: "PERSONAL", severity: "2", target: "CIVILIAN", interest_group: "Boda Boda", actual_main_victim: "CIVILIAN", intended_primary_target: "CIVILIAN", province: "Nairobi Metropolitan Reg", county: "Nairobi", district: "Kamukunji", city: "Nairobi", suburb: "Eastleigh", precise_location: "First Avenue", category: "Armed robbery", sub_category: "street robbery by motorcycle gang", perpetrator_type: "criminals", weapon: "pistol", total_killed: "", total_injured: "1", arrests: "none", kidnappings_civilian: "", displaced: "", basis: "gunpoint robbery" }] }, provider: "anthropic", model: "test" };
    return { data: { incidents: [{ n: 1, sector: "CRIMINAL", actor: "SMALL GROUP", operation: "ROBBERY-FIREARM", tactic: "ASSETS FROM FACILITY", severity: "3", target: "BUSINESS/PERSON", interest_group: "ROBBERY BY BODA BODA", actual_main_victim: "BUSINESS PERSON", intended_primary_target: "BUSINESS/PERSON", basis: "armed robbery of a shop" }] }, provider: "anthropic", model: "test" };
  },
}));

import { codeWithAfrilensTaxonomy, learnTaxonomy, taxonomyReference } from "../src/lib/afrilensTaxonomy";
import { applyTaxonomy, fillPendingRows } from "../src/lib/reviewCollector";
import { ensureStagingTable } from "../src/incidentStaging";
import { BUILT_IN_AFRILENS_TAXONOMY } from "../src/lib/afrilensTaxonomyBuiltIn";

function setup() {
  const d1 = fakeD1();
  d1.db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT);
    INSERT INTO users VALUES ('admin','admin'), ('client','client');
    CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_date TEXT, sector TEXT, actor TEXT, operation TEXT, tactic TEXT, severity TEXT, target TEXT, interest_group TEXT, actual_main_victim TEXT, intended_primary_target TEXT, details TEXT);`);
  const ins = d1.db.prepare(`INSERT INTO incidents VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (let i = 0; i < 60; i++) ins.run(`a${i}`, "admin", `2026-11-${String((i % 28) + 1).padStart(2, "0")}`, i % 2 ? "CRIMINAL" : "Criminal", "SMALL GROUP", "ROBBERY-FIREARM", "ASSETS FROM FACILITY", String((i % 4) + 1), "BUSINESS/PERSON", "ROBBERY BY BODA BODA", "BUSINESS PERSON", null, "Armed men on a motorbike robbed a shop owner of cash and phones at gunpoint in Kisumu town before fleeing.");
  for (let i = 0; i < 20; i++) ins.run(`s${i}`, "admin", "2026-11-20", "SECURITY FORCES", "INTERNAL SECURITY FORCES", "ARREST", "ILLEGAL GOODS", "1", "CRIMINAL", "TRAFFICKING", "CRIMINAL", null, "Police arrested two suspects transporting bhang in a matatu at a roadblock near Isiolo.");
  // A client's uploads never shape Afrilens's taxonomy.
  for (let i = 0; i < 30; i++) ins.run(`c${i}`, "client", "2026-11-20", "CLIENT SECRET SECTOR", "X", "Y", "Z", "9", "T", "I", "V", null, "Client's own record.");
  return { DB: d1.DB } as unknown as Env;
}

describe("Afrilens taxonomy", () => {
  it("learns Afrilens's own values, merging spellings, with combinations and examples, and never a client's", async () => {
    const env = setup();
    const text = (await learnTaxonomy(env))!;
    expect(text).toMatch(/LEARNED FROM 80 INCIDENTS/);
    expect(text).toMatch(/Sector: (CRIMINAL|Criminal) \(60\); SECURITY FORCES \(20\)/);
    expect(text).toContain("CRIMINAL > ROBBERY-FIREARM > ASSETS FROM FACILITY (60)");
    expect(text).toContain("CODED EXAMPLES");
    expect(text).not.toContain("CLIENT SECRET");
    // The coder now reads the Afrilens incident codebook, not the older learned vocabulary.
    const ref = await taxonomyReference(env, null);
    expect(ref).toContain("AFRILENS INCIDENT CODEBOOK");
    expect(ref).not.toContain("LEARNED FROM");
  });

  it("codes incidents with every taxonomy field and puts them into the row", async () => {
    const env = setup();
    const ref = (await taxonomyReference(env, null))!;
    const out = await codeWithAfrilensTaxonomy(env, ref, [{ country: "Kenya", place: "Kisumu", date: "2026-12-01", narrative: "Gunmen robbed a shop in Kisumu.", facts: { perpetrator: "gunmen", weapon: "pistol" } }]);
    expect(out?.[0]).toMatchObject({ sector: "CRIMINAL", operation: "ROBBERY-FIREARM", severity: "3", intended_primary_target: "BUSINESS/PERSON" });
    expect(calls.at(-1)?.user).toContain("Gunmen robbed a shop in Kisumu.");
    // An answer in the older vocabulary is put into codebook names and codes before it is kept.
    const row = applyTaxonomy({ sector: "Crime", actor: "gunmen", severity: "High", details: "x" }, out![0]);
    expect(row).toMatchObject({ sector: "Criminal", operation: "Robbery – Firearm", tactic: "From facility / business", tactic_code: "CRM-05-03", actor_size: "Small group", severity: "3", details: "x", _taxonomy: "afrilens" });
  });

  it("gives the coder the codebook even when nothing has been learned yet", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    const ref = await taxonomyReference(env, null);
    expect(ref).toContain("AOG-01-10 Drone strike – one-way attack");
    expect(ref).not.toBe(BUILT_IN_AFRILENS_TAXONOMY);
  });

  it("fills a blank row from the escalation feed: taxonomy, every location level, category, counts and reliability", async () => {
    const d1 = fakeD1();
    const env = { DB: d1.DB } as unknown as Env;
    await ensureStagingTable(env);
    const row = { date: "2026-12-02", country: "Kenya", province: null, county: null, district: null, city: null, suburb: null, details: "Thugs on a motorbike robbed a pedestrian at gunpoint on First Avenue, Eastleigh, injuring him.", sector: null, severity: null, latitude: null, longitude: null };
    d1.db.prepare(`INSERT INTO incident_staging (id, batch_date, dedupe_key, status, row_json, source_url, source_title, source_domain, confidence, geo_precision, quote, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run("r1", "2026-12-02", "k1", "pending", JSON.stringify(row), "https://www.the-star.co.ke/news/x", "Robbery in Eastleigh", "the-star.co.ke", "medium", "place", null, "2026-12-02T08:00:00Z");
    expect(await fillPendingRows(env, {})).toMatchObject({ coded: 1, remaining: 0 });
    const out = JSON.parse((d1.db.prepare("SELECT row_json FROM incident_staging WHERE id = 'r1'").get() as { row_json: string }).row_json);
    expect(out).toMatchObject({ sector: "Criminal", operation: "Robbery – Firearm", tactic: "Personal / street", tactic_code: "CRM-05-01", sector_code: "CRM", severity: "2", province: "Nairobi Metropolitan Reg", county: "Nairobi", district: "Kamukunji", suburb: "Eastleigh", category: "Armed robbery", weapon: "pistol", total_injured: 1, _filled: 3 });
    expect(out.arrests).toBeUndefined(); // "none" is not a number
    expect(out.reliability_code).toMatch(/^[A-F][1-6]$/);
    // Filled rows are not picked again.
    expect(await fillPendingRows(env, {})).toMatchObject({ coded: 0, remaining: 0 });
  });
});
