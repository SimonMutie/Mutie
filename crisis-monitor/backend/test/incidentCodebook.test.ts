import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CODEBOOK, codeIncidentRow, mapLegacy, matchActor, codebookReference, tacticByCode, sectorCodeOf } from "../src/lib/incidentCodebook";

// Every Sector/Operation/Tactic combination and actor label in Afrilens's "Rest of Africa" export (37,622 incidents),
// with the code the workbook's crosswalk gave it. The Worker must code them the same way.
const fx = JSON.parse(readFileSync(new URL("./fixtures_incidentCodebook.json", import.meta.url), "utf8")) as {
  ops: [string, string, string, string, number][];
  actors: [string, string, string, number][];
};
const SECTOR_TO_CODE: Record<string, string> = { "Security Forces": "SF", Criminal: "CRM", Aog: "AOG", Tribal: "COM", Accident: "ACC", "Natural Disaster": "NAT", Political: "POL", Health: "HLT", Terrorism: "AOG" };

describe("codebook data", () => {
  it("has unique codes and every tactic under an operation of its own sector", () => {
    const codes = new Set<string>();
    for (const o of CODEBOOK.operations) {
      expect(o.code.startsWith(`${o.sector}-`)).toBe(true);
      for (const t of o.tactics) {
        expect(t.code.startsWith(`${o.code}-`)).toBe(true);
        expect(codes.has(t.code)).toBe(false);
        codes.add(t.code);
      }
    }
    expect(codes.size).toBeGreaterThan(350);
  });
  it("puts air and drone strikes under Direct Fire, and Territorial change in both sectors", () => {
    const df = (s: string) => CODEBOOK.operations.find((o) => o.sector === s && o.name === "Direct Fire")!;
    expect(df("AOG").tactics.map((t) => t.name)).toEqual(expect.arrayContaining(["Airstrike", "Drone strike – dropped munition", "Drone strike – one-way attack"]));
    expect(df("SF").tactics.map((t) => t.name)).toEqual(expect.arrayContaining(["Airstrike – fixed-wing", "Drone strike"]));
    for (const s of ["AOG", "SF"]) {
      const tc = CODEBOOK.operations.find((o) => o.sector === s && o.name === "Territorial Control")!;
      expect(tc.tactics.some((t) => t.name === "Territorial change")).toBe(true);
    }
  });
  it("carries the global armed and terrorist group register", () => {
    const aog = CODEBOOK.actors.filter((a) => a.sector === "AOG");
    expect(aog.length).toBeGreaterThan(200);
    expect(aog.find((a) => a.name === "Hezbollah")?.usFto).toBe("1997-10-08");
  });
});

describe("crosswalk parity with the workbook", () => {
  it("codes every legacy Sector/Operation/Tactic combination as the workbook does", () => {
    const wrong: string[] = [];
    for (const [s, o, t, expected, n] of fx.ops) {
      const got = codeIncidentRow({ sector: s, operation: o, tactic: t }).tactic_code ?? "";
      if (got !== expected) wrong.push(`${s} | ${o} | ${t} (${n}): ${got} != ${expected}`);
    }
    expect(wrong).toEqual([]);
  });
  it("matches legacy actor labels as the workbook does (≥99% of incidents)", () => {
    let total = 0, same = 0;
    const diffs: string[] = [];
    for (const [s, actor, expected, n] of fx.actors) {
      total += n;
      const got = matchActor(actor, SECTOR_TO_CODE[s] ?? sectorCodeOf(s))?.code ?? "";
      if (got === expected) same += n;
      else diffs.push(`${s} | ${actor} (${n}): ${got} != ${expected}`);
    }
    expect(same / total).toBeGreaterThan(0.99);
  });
});

describe("coding rows", () => {
  it("resolves rows already written in codebook names", () => {
    const c = codeIncidentRow({ sector: "AOG / Terrorism", operation: "Direct Fire", tactic: "Drone strike – one-way attack", actor: "al-Shabaab" });
    expect(c.tactic_code).toBe("AOG-01-10");
    expect(c.operation_code).toBe("AOG-01");
    expect(c.actor_code).toBe(matchActor("Al-Shabaab (HSM)")?.code);
  });
  it("trusts a valid chosen tactic code, ignores an invalid one", () => {
    expect(codeIncidentRow({ tactic_code: "SF-01-06" }).sector_code).toBe("SF");
    expect(codeIncidentRow({ tactic_code: "XX-99-99", sector: "CRIMINAL", operation: "ROBBERY-FIREARM", tactic: "ASSETS FROM HOME" }).tactic_code).toBe(tacticByCode("CRM-05-02")?.tactic.code);
  });
  it("moves size and doubt out of the actor name", () => {
    const c = codeIncidentRow({ sector: "AOG", operation: "IED", tactic: "RSIED", actor: "Al Shabaab (Suspected)" });
    expect(c.attribution_confidence).toBe("Suspected");
    expect(c.actor_code).toBe(matchActor("al-Shabaab")?.code);
    expect(codeIncidentRow({ sector: "CRIMINAL", operation: "ROBBERY-FIREARM", tactic: "PERSONAL", actor: "LARGE GROUP" }).actor_size).toBe("Large group");
  });
  it("tells the two ADFs and the two SNAs apart", () => {
    expect(matchActor("ADF", "AOG")?.name).toBe("ADF / ISCAP");
    expect(matchActor("ADF (Ambazonia Defence Forces)")?.name).toBe("Ambazonian separatists");
    expect(matchActor("SNA", "SF")?.name).toBe("Somali National Army (SNA)");
  });
  it("knows the Kenyan 'POLITICS' sector and legacy air operations", () => {
    expect(mapLegacy("POLITICS", "CIVIL UNREST", "PROTEST").operation).toBe("Civil Unrest");
    expect(codeIncidentRow({ sector: "SECURITY FORCES", operation: "AIR OP", tactic: "FAST AIRSTRIKE" }).tactic_code).toBe("SF-01-04");
    expect(codeIncidentRow({ sector: "AOG", operation: "AREA CAPTURE", tactic: "AOG" }).territorial_change_direction).toBe("Gained");
  });
  it("builds a reference for the AI coder that names every tactic code", () => {
    const ref = codebookReference();
    expect(ref).toContain("AOG-01-10 Drone strike – one-way attack");
    expect(ref).toContain("SF-13-01 Territorial change");
    expect(ref).not.toContain("Cartel de Sinaloa"); // Americas groups are left out of the Lens's Africa/ME reference
  });
});

// ------------------------------------------------------------------ database: insert and background recode
import { fakeD1 } from "./fakeD1";
import { incidentInsertStatement } from "../src/routes/incidents";
import { recodeIncidents, codingStatus, resetRecoderIndexCheck } from "../src/lib/incidentRecoder";
import { MIGRATED_COLUMNS } from "../src/lib/schemaHeal";
import { CODEBOOK_VERSION } from "../src/lib/incidentCodebook";

function incidentsDb() {
  const f = fakeD1();
  const extra = MIGRATED_COLUMNS.incidents.map(([c, d]) => `${c} ${d}`).join(", ");
  f.db.exec(`CREATE TABLE incidents (id TEXT PRIMARY KEY, owner_id TEXT, occurred_date TEXT, occurred_time TEXT, occurred_at TEXT,
    province TEXT, county TEXT, district TEXT, city TEXT, suburb TEXT, precise_location TEXT, latitude REAL, longitude REAL,
    sector TEXT, actor TEXT, operation TEXT, tactic TEXT, severity TEXT, details TEXT, target TEXT, interest_group TEXT,
    actual_main_victim TEXT, intended_primary_target TEXT, civilian_death_child INTEGER, civilian_death_female INTEGER,
    civilian_death_male INTEGER, civilian_death_unknown INTEGER, civilian_injury_female INTEGER, civilian_injury_male INTEGER,
    civilian_injury_unknown INTEGER, kidnappings_ngo INTEGER, raw_row TEXT NOT NULL DEFAULT '{}', upload_batch_id TEXT, created_at TEXT NOT NULL, ${extra})`);
  resetRecoderIndexCheck();
  return f;
}

describe("incident database", () => {
  it("codes each incident as it is inserted", async () => {
    const f = incidentsDb();
    const st = incidentInsertStatement({ date: "2026-11-30", sector: "AOG", operation: "IED", tactic: "VBIED", actor: "Al-Shabaab", raw: {} }, "u1", "b1", "2026-12-03T00:00:00Z");
    await f.DB.prepare(st.sql).bind(...st.params).run();
    const row = f.db.prepare(`SELECT sector_code, operation_code, tactic_code, actor_code, codebook_version FROM incidents`).get() as Record<string, string>;
    expect(row).toMatchObject({ sector_code: "AOG", operation_code: "AOG-05", tactic_code: "AOG-05-06", codebook_version: CODEBOOK_VERSION });
    expect(row.actor_code).toBe(matchActor("al-Shabaab")?.code);
  });
  it("recodes rows that are uncoded, on an old version, or edited", async () => {
    const f = incidentsDb();
    const ins = f.db.prepare(`INSERT INTO incidents (id, sector, operation, tactic, actor, created_at, codebook_version) VALUES (?,?,?,?,?,?,?)`);
    for (let i = 0; i < 600; i++) ins.run(`i${i}`, "CRIMINAL", "ROBBERY-FIREARM", "ASSETS FROM HOME", "SMALL GROUP", "2026-01-01", i < 10 ? CODEBOOK_VERSION : i < 20 ? "1.0" : null);
    expect((await codingStatus({ DB: f.DB } as never)).remaining).toBe(590);
    const r = await recodeIncidents({ DB: f.DB } as never, { limit: 1000 });
    expect(r).toEqual({ recoded: 590, remaining: 0 });
    const row = f.db.prepare(`SELECT tactic_code, actor_code, actor_size FROM incidents WHERE id = 'i500'`).get() as Record<string, string>;
    expect(row.tactic_code).toBe("CRM-05-02");
    expect(row.actor_size).toBe("Small group");
  });
});

import { codeEditSets } from "../src/lib/incidentCodebook";
import { recodeIncidentIds } from "../src/lib/incidentRecoder";

describe("editing a coded incident", () => {
  async function seeded() {
    const f = incidentsDb();
    const st = incidentInsertStatement({ sector: "CRIMINAL", operation: "ROBBERY-FIREARM", tactic: "PERSONAL", actor: "SMALL GROUP", raw: {} }, "u1", "b1", "2026-12-03T00:00:00Z");
    await f.DB.prepare(st.sql).bind(...st.params).run();
    const id = (f.db.prepare(`SELECT id FROM incidents`).get() as { id: string }).id;
    const apply = async (data: Record<string, unknown>) => {
      const { sets, params } = codeEditSets(data);
      const plain = Object.entries(data).filter(([k]) => ["sector", "operation", "tactic", "actor"].includes(k));
      const all = [...plain.map(([k]) => `${k} = ?`), ...sets];
      f.db.prepare(`UPDATE incidents SET ${all.join(", ")} WHERE id = ?`).run(...([...plain.map(([, v]) => v), ...params, id] as never[]));
      await recodeIncidentIds({ DB: f.DB } as never, [id]);
      return f.db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as Record<string, string>;
    };
    return { apply };
  }
  it("recodes from the new text when the editor changes it", async () => {
    const { apply } = await seeded();
    const row = await apply({ sector: "AOG / Terrorism", operation: "Direct Fire", tactic: "Drone strike – one-way attack" });
    expect(row).toMatchObject({ sector_code: "AOG", operation_code: "AOG-01", tactic_code: "AOG-01-10" });
  });
  it("keeps a code the editor chose, and the doubt and territorial fields they set", async () => {
    const { apply } = await seeded();
    const row = await apply({ tactic_code: "SF-13-01", territorial_change_direction: "Lost", attribution_confidence: "Suspected", actor: "Somali National Army (SNA)", actor_code: matchActor("SNA", "SF")!.code });
    expect(row).toMatchObject({ sector_code: "SF", tactic_code: "SF-13-01", territorial_change_direction: "Lost", attribution_confidence: "Suspected", actor_code: matchActor("SNA", "SF")!.code });
  });
  it("drops a code the codebook does not have", async () => {
    const { apply } = await seeded();
    const row = await apply({ tactic_code: "ZZ-99-99" });
    expect(row.tactic_code).toBe("CRM-05-01"); // falls back to the row's own text
  });
});
