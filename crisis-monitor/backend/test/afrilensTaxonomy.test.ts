import { describe, expect, it, vi } from "vitest";
import { fakeD1 } from "./fakeD1";
import type { Env } from "../src/bindings";

const calls: { user: string; system: string }[] = [];
vi.mock("../src/lib/llm", () => ({
  callStructured: async (_env: unknown, call: { user: string; system: string }) => {
    calls.push(call);
    return { data: { incidents: [{ n: 1, sector: "CRIMINAL", actor: "SMALL GROUP", operation: "ROBBERY-FIREARM", tactic: "ASSETS FROM FACILITY", severity: "3", target: "BUSINESS/PERSON", interest_group: "ROBBERY BY BODA BODA", actual_main_victim: "BUSINESS PERSON", intended_primary_target: "BUSINESS/PERSON", basis: "armed robbery of a shop" }] }, provider: "anthropic", model: "test" };
  },
}));

import { codeWithAfrilensTaxonomy, learnTaxonomy, taxonomyReference } from "../src/lib/afrilensTaxonomy";
import { applyTaxonomy } from "../src/lib/reviewCollector";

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
    expect(await taxonomyReference(env, null)).toContain("SECURITY FORCES > ARREST > ILLEGAL GOODS");
  });

  it("codes incidents with every taxonomy field and puts them into the row", async () => {
    const env = setup();
    const ref = (await taxonomyReference(env, null))!;
    const out = await codeWithAfrilensTaxonomy(env, ref, [{ country: "Kenya", place: "Kisumu", date: "2026-12-01", narrative: "Gunmen robbed a shop in Kisumu.", facts: { perpetrator: "gunmen", weapon: "pistol" } }]);
    expect(out?.[0]).toMatchObject({ sector: "CRIMINAL", operation: "ROBBERY-FIREARM", severity: "3", intended_primary_target: "BUSINESS/PERSON" });
    expect(calls.at(-1)?.user).toContain("Gunmen robbed a shop in Kisumu.");
    const row = applyTaxonomy({ sector: "Crime", actor: "gunmen", severity: "High", details: "x" }, out![0]);
    expect(row).toMatchObject({ sector: "CRIMINAL", actor: "SMALL GROUP", severity: "3", details: "x", _taxonomy: "afrilens" });
  });
});
