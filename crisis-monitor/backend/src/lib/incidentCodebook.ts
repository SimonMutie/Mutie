import { INCIDENT_CODEBOOK } from "./incidentCodebookData";

/**
 * The Afrilens incident codebook: Sector → Operation → Tactic (each with a stable code), the actor register
 * (Africa plus global armed and terrorist groups), targets, field values and coding rules.
 *
 * The codebook itself is bundled with the Worker (lib/incidentCodebookData.ts, generated from the Afrilens Incident
 * Coding Taxonomy workbook), so it is live as soon as the Worker is deployed — nothing to paste into the database.
 *
 * This module turns any incident row into codes:
 *  - rows already written in codebook terms (the AI review coder writes codebook names) resolve directly;
 *  - rows in the older free-text vocabulary (bulk uploads, the existing incident database) go through
 *    `mapLegacy`, the same rules as the workbook's "Crosswalk – operations" tab;
 *  - the actor text is matched to the actor register by name, alias, then the spellings found in Afrilens's data.
 * It costs nothing to run (no AI), so every incident inserted is coded, and the whole database is recoded in the
 * background (routes/incidentCodebook.ts).
 */

export interface CodebookTactic { code: string; name: string; definition: string; keywords: string[] }
export interface CodebookOperation { code: string; sector: string; name: string; definition: string; tactics: CodebookTactic[] }
export interface CodebookActor {
  code: string; sector: string; category: string; name: string; aliases: string[];
  /** Regular expression (upper-case text) for the spellings found in Afrilens's own data; null for global groups. */
  pattern: string | null;
  /** Catch-all actors ("unidentified", "unspecified") are matched only after every named one. */
  generic: boolean;
  region: string; theatre: string; usFto: string | null; ukProscribed: boolean; status: string; notes: string;
}
export interface CodebookData {
  version: string; date: string;
  sectors: { code: string; name: string; definition: string }[];
  operations: CodebookOperation[];
  actors: CodebookActor[];
  targets: { code: string; category: string; name: string }[];
  fieldValues: { field: string; value: string; label: string; definition: string }[];
  rules: { rule: string; guidance: string }[];
}

export const CODEBOOK = INCIDENT_CODEBOOK;
export const CODEBOOK_VERSION = CODEBOOK.version;

// ------------------------------------------------------------------ lookups
const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();

const SECTOR_BY_CODE = new Map(CODEBOOK.sectors.map((s) => [s.code, s]));
const OP_BY_CODE = new Map(CODEBOOK.operations.map((o) => [o.code, o]));
const TACTIC_BY_CODE = new Map<string, { op: CodebookOperation; tactic: CodebookTactic }>();
const OP_BY_NAME = new Map<string, CodebookOperation>(); // `${sector}|${folded name}`
const TACTIC_BY_NAME = new Map<string, CodebookTactic>(); // `${opCode}|${folded name}`
for (const op of CODEBOOK.operations) {
  OP_BY_NAME.set(`${op.sector}|${fold(op.name)}`, op);
  for (const t of op.tactics) {
    TACTIC_BY_CODE.set(t.code, { op, tactic: t });
    TACTIC_BY_NAME.set(`${op.code}|${fold(t.name)}`, t);
  }
}
export const ACTOR_BY_CODE = new Map(CODEBOOK.actors.map((a) => [a.code, a]));

export const sectorName = (code: string | null | undefined) => (code ? SECTOR_BY_CODE.get(code)?.name ?? null : null);
export const operationByCode = (code: string | null | undefined) => (code ? OP_BY_CODE.get(code) ?? null : null);
export const tacticByCode = (code: string | null | undefined) => (code ? TACTIC_BY_CODE.get(code) ?? null : null);

/** Sector text in either vocabulary → sector code. */
const SECTOR_WORDS: Record<string, string> = {
  CRIMINAL: "CRM", CRIME: "CRM", "SECURITY FORCES": "SF", "SECURITY FORCE": "SF", AOG: "AOG", TERRORISM: "AOG", "AOG / TERRORISM": "AOG", "AOG/TERRORISM": "AOG", NSAG: "AOG", "NON-STATE ARMED GROUP": "AOG", "NON-STATE ARMED GROUPS": "AOG", "NON-STATE ARMED GROUP (NSAG)": "AOG",
  TRIBAL: "COM", "COMMUNAL / TRIBAL": "COM", COMMUNAL: "COM", INTERCOMMUNAL: "COM", POLITICAL: "POL", POLITICS: "POL", "POLITICAL & CIVIL UNREST": "POL",
  ACCIDENT: "ACC", ACCIDENTS: "ACC", "ACCIDENTS & MAN-MADE HAZARDS": "ACC", "NATURAL DISASTER": "NAT", "NATURAL HAZARDS": "NAT", "NATURAL HAZARD": "NAT", HEALTH: "HLT",
};
export function sectorCodeOf(text: string | null | undefined): string | null {
  const t = norm(text);
  if (!t) return null;
  if (SECTOR_BY_CODE.has(t)) return t;
  return SECTOR_WORDS[t] ?? SECTOR_WORDS[t.replace(/\s*\/\s*/g, " / ")] ?? null;
}

/** Upper-case, single-spaced, hyphens closed up — the normal form the crosswalk rules were written against. */
export function norm(s: string | null | undefined): string {
  if (s === null || s === undefined) return "";
  return String(s).trim().toUpperCase().replace(/\s+/g, " ").replace(/\s*-\s*/g, "-");
}

// ------------------------------------------------------------------ legacy vocabulary → codebook (crosswalk rules)
const has = (s: string, ...pats: string[]) => pats.some((p) => new RegExp(p).test(s));

function clean(s: string): string {
  return s
    .replace(/KENETIC/g, "KINETIC").replace(/FIRE ARM/g, "FIREARM").replace(/FIRARM/g, "FIREARM")
    .replace(/ASSESTS/g, "ASSETS").replace(/ FORM /g, " FROM ").replace(/FRON /g, "FROM ").replace(/FROMV/g, "FROM V").replace(/FROMF/g, "FROM F")
    .replace(/GREVIOU/g, "GRIEVOU").replace(/SUSEPECTED/g, "SUSPECTED").replace(/ABUCTION/g, "ABDUCTION").replace(/ADUCTION/g, "ABDUCTION");
}

const OP_KEYS: [string, string][] = [
  ["GOG", "GREEN.?ON.?GREEN"], ["BOB", "BLUE.?ON.?BLUE"], ["CLAIM", "UNCONFIRMED CLAIM"], ["CPX", "COMPLEX"],
  ["IDF", "INDIRECT|MORTAR"], ["AIR", "^AIR|AIRSTRIKE"], ["ZT", "ZERO TOLERANCE"],
  ["ROBN", "ROBB?E?R.*NON"], ["ROBF", "ROBB?E?R.*FIRE|ROBBERY \\(ARMED\\)"], ["ROBW", "ROBB?E?R.*WEAPON"], ["ROB", "^ROBB?E?R(Y)?$|THEFT|CATTLE-ROBBERY"],
  ["NK", "NON.?KINETIC|NON.*FIRE|NON-RELATED|NON FIREARM"], ["DF", "DIRECT|DIRCET|^SHOOTING|^FIREARM$"],
  ["AA", "ARMED ATTACK|^ATTACK$|^AR$"], ["AMB", "AMBUSH"], ["IED", "IED|EXPLOSION|DETONATION"], ["GREN", "GRENADE"],
  ["TK", "TARGET|ASSASSINATION|^KILLING$"], ["HOM", "HOMICIDE"], ["ABD", "ABDUCTION|KIDNAP"], ["EXEC", "EXECUTION|PUNISHMENT"],
  ["CAP", "AREA CAPTURE"], ["COT", "CHANGE OF TERRITORY|WITHDRAWAL"], ["INT", "INTIMIDATION"], ["CI", "COMPOUND"], ["SGBV", "SGBV"],
  ["ASLT", "ASS?ULT|ASSAULT"], ["ARS", "ARSON"], ["CU", "CIVIL UNREST|PROTEST|DEMONSTRATION|STATIC"],
  ["ENG", "ENGAGEMENT|ARMED CLASH|INTER.?COMMUNAL"], ["ARR", "ARREST"], ["REC", "RECOVERY|SEI?Z|SIEZ|SIEIZ"],
  ["GO", "GROUND|GROUP OP"], ["SEA", "SEA OP"],
  ["SO", "SECURITY OPERATION|^SECURITY$|^OPERATION$|SECURITY FORCES|INTERCEPTION|^CRIMINAL$"],
  ["MOV", "DEPLOYMENT|TROOP MOVEMENT|MOVEMENT"], ["DEF", "DEFECTION"], ["BAN", "BANDITRY"], ["SUI", "SUICIDE"],
];
function opKey(o: string): string {
  for (const [k, p] of OP_KEYS) if (new RegExp(p).test(o)) return k;
  return "OTH";
}
function robberyTactic(t: string): string {
  if (has(t, "HOME|RESIDENCE")) return "From home";
  if (has(t, "FACILIT|NGO|INGO|REFUGEE CAMP|SHOP")) return "From facility / business";
  if (has(t, "FROM VEHICLE|FROM BOAT|AMBUSH|TRANSIT|BANDITRY|ROADSIDE")) return "From vehicle / highway";
  if (has(t, "MOTOR|VEHICLE|BOAT")) return "Vehicle / motorcycle theft";
  if (has(t, "CATTLE|LIVESTOCK")) return "Livestock";
  if (has(t, "LOOT|RANSACK")) return "General looting";
  if (has(t, "COMPOUND|COMBO")) return "From facility / business";
  return "Personal / street";
}
function iedTactic(t: string): string {
  if (has(t, "SVBIED|SBVIED")) return "Suicide VBIED (SVBIED)";
  if (has(t, "SPBIED|SPIED|SUICIDE|PBIED")) return "Person-borne suicide IED (PBIED)";
  if (has(t, "VBIED|TUK")) return "Vehicle-borne IED (VBIED)";
  if (has(t, "UVIED")) return "Under-vehicle / magnetic IED (UVIED)";
  if (has(t, "RCIED")) return "Remote-controlled IED (RCIED)";
  if (has(t, "PPIED")) return "Victim-operated / pressure-plate IED";
  if (has(t, "LAND ?MINE")) return "Landmine (AP / AT)";
  if (has(t, "RSIED|ROADSIDE")) return "Roadside IED (RSIED)";
  return "IED – type unconfirmed";
}

export interface LegacyMapping { sector: string | null; operation: string | null; tactic: string | null; note: string }

/** Older free-text Sector / Operation / Tactic → codebook names (the rules behind the workbook's crosswalk). */
export function mapLegacy(sectorRaw: string | null | undefined, opRaw: string | null | undefined, tacRaw: string | null | undefined): LegacyMapping {
  const s = sectorCodeOf(sectorRaw);
  const o = clean(norm(opRaw));
  const t = clean(norm(tacRaw));
  const notes: string[] = [];
  if (has(`${t} ${o}`, "ATTEMPT")) notes.push("Status = Attempted");
  if (has(`${t} ${o}`, "SUSPECTED|UNCONFIRMED")) notes.push("Confidence = Suspected");
  if (!s) return { sector: null, operation: null, tactic: null, note: "Sector missing – recode from narrative" };
  const k = s === "ACC" || s === "NAT" || s === "HLT" ? o : opKey(o);
  const ot = `${o} ${t}`;
  const R = (op: string, tac: string, ...extra: string[]): LegacyMapping => ({ sector: s, operation: op, tactic: tac, note: [...notes, ...extra].filter(Boolean).join("; ") });
  const X = (sec: string, op: string, tac: string, note: string): LegacyMapping => ({ sector: sec, operation: op, tactic: tac, note: [...(note ? [note] : [])].join("; ") });
  const ROB = ["ROBF", "ROBW", "ROBN", "ROB"];

  if (s === "ACC") {
    if (has(ot, "RTA|ROAD|TRAFFIC|COLLISION|VEHICLE")) return R("Road Traffic Accident", "Vehicle collision");
    if (has(ot, "PLANE|AIRCRAFT|AIRCARFT|AEROPLANE|AVIATION|AIR OP")) return R("Aviation Accident", "Plane crash");
    if (has(ot, "BOAT|SEA|RIVERINE|FERRY")) return R("Water Transport Accident", "Boat capsizing");
    if (has(ot, "DROWN")) return R("Water Transport Accident", "Drowning");
    if (has(ot, "TRAIN")) return R("Rail Accident", "Derailment / collision");
    if (has(ot, "UXO|ORDIN|DETONATION|GRENADE|MORTAR")) return R("Explosive Remnants of War", "UXO detonation");
    if (has(ot, "GAS|EXPLOSION|GASOLINE")) return R("Fire & Explosion", "Gas / fuel explosion");
    if (has(ot, "ELECTR|LIGHTNING")) return R("Fire & Explosion", "Electrical fault / electrocution");
    if (has(ot, "FIRE|ARSON")) return R("Fire & Explosion", "Residential fire");
    if (has(ot, "MINE COLLAPSE")) return R("Structural & Industrial", "Mine collapse");
    if (has(ot, "COLLAPSE|COLLASPE")) return R("Structural & Industrial", "Building / infrastructure collapse");
    if (has(ot, "STAMPEDE")) return R("Structural & Industrial", "Stampede / crowd crush");
    if (has(ot, "ELEVATOR")) return R("Structural & Industrial", "Machinery / elevator");
    if (has(ot, "ANIMAL")) return R("Wildlife Incident", "Animal attack");
    if (has(ot, "SMALL ARMS|DIRECT")) return R("Firearm Accident", "Accidental discharge");
    if (has(ot, "FLOOD")) return X("NAT", "Hydrological", "Flash flood", "Re-sectored from Accident");
    return R("Road Traffic Accident", "Vehicle collision", "Generic 'Accident' – check narrative");
  }
  if (s === "NAT") {
    if (has(ot, "MUD|LAND")) return R("Hydrological", "Landslide / mudslide");
    if (has(ot, "FLOOD")) return R("Hydrological", "Flood");
    if (has(ot, "RAIN")) return R("Meteorological", "Heavy rain");
    if (has(ot, "WIND|STORM|HURRICANE") && !has(ot, "SAND")) return R("Meteorological", "Storm / strong winds / cyclone");
    if (has(ot, "SAND")) return R("Meteorological", "Sand / dust storm");
    if (has(ot, "LIGHTNING")) return R("Meteorological", "Lightning");
    if (has(ot, "TREMOR|EARTHQUAKE")) return R("Geophysical", "Earthquake / tremor");
    if (has(ot, "FIRE")) return R("Climatological", "Wildfire / bushfire");
    return R("Hydrological", "Flood", "Check narrative");
  }
  if (s === "HLT") {
    const m: [string, string][] = [["COVID", "COVID-19"], ["CHOLERA", "Cholera / AWD"], ["LASSA", "Lassa fever"], ["MONKEYPOX|MPOX", "Mpox"],
      ["HAEMORRHAGIC|EBOLA|MARBURG", "Ebola / Marburg (VHF)"], ["DIPHTHERIA", "Diphtheria"], ["MEASLES", "Measles"], ["CHIKUNGUNYA|DENGUE", "Dengue / chikungunya"]];
    for (const [p, tac] of m) if (has(ot, p)) return R("Disease Outbreak", tac);
    return R("Disease Outbreak", "Unknown illness");
  }
  if (s === "POL") {
    if (k === "CU" || has(t, "PROTEST|DEMONSTRATION|CIVIL DISORDER|STRIKE")) {
      if (has(t, "CIVIL DISORDER|RIOT|ARSON|ASSAULT")) return R("Civil Unrest", "Violent protest / riot");
      if (has(t, "STRIKE")) return R("Civil Unrest", "Strike / industrial action");
      if (has(t, "ROAD")) return R("Civil Unrest", "Road blockade by protesters");
      return R("Civil Unrest", "Peaceful protest / demonstration");
    }
    if (k === "ARR") return X("POL", "State Repression", "Arrest of opposition / activists / journalists", notes.join("; "));
    if (k === "TK") return R("Political Violence", "Assassination of official");
    if (k === "DEF") return R("Political Development", "Defection of political figures");
    if (["DF", "AA", "ENG", "IDF", "ABD", "INT"].includes(k))
      return R("Political Violence", "Clash between party supporters", ["DF", "AA", "ENG", "IDF"].includes(k) ? "Somaliland–SSC fighting: recode as AOG/SF armed engagement" : "");
    return R("Civil Unrest", "Violent protest / riot", "Generic political 'Non-kinetic' – check narrative");
  }
  if (s === "SF") {
    if (k === "ARR" || (k === "SO" && has(t, "^ARREST"))) {
      const tac = has(t, "LARGE|MULTIPLE|ARRESTS") ? "Mass arrest (6+)" : has(t, "SMALL") ? "Small-group arrest (2–5)" : has(t, "TEMP|DETENTION|VERBAL") ? "Temporary detention / questioning" : "Individual arrest";
      let tgt: string | null = null;
      for (const [p, lab] of [["AOG|CABO|INSURGENT", "Target = AOG suspect"], ["POLITIC", "Target = Political"], ["FOREIGN|IMMIGRANT", "Target = Foreign national / migrant"],
        ["ILLEGAL GOODS", "Target = Criminal suspect (contraband)"], ["CIVIL", "Target = Civilian"], ["CRIM|CR$", "Target = Criminal suspect"]] as [string, string][]) {
        if (has(t, p)) { tgt = lab; break; }
      }
      return X("SF", "Arrest & Detention", tac, [...notes, ...(tgt ? [tgt] : t ? ["Tactic was arrestee type → move to Target"] : [])].join("; "));
    }
    if (k === "REC" || (k === "SO" && has(t, "RECOVERY|SEIZURE"))) {
      const m: [string, string][] = [["CORPSE|BODY", "Recovery of body"], ["ABDUCTEE", "Rescue of abductees"], ["NARCOTIC", "Narcotics"],
        ["WEAPONS.*HIGH|WEAPONS.*MEDIUM", "Weapons – heavy"], ["WEAPON|FIREARM", "Weapons – small arms"], ["IED|GRENADE|EXPLOSIVE|UXO|ORDIN", "IED / explosives / UXO"],
        ["STOLEN|ASSETS FROM", "Stolen property / vehicles"], ["ASSET|CASH", "Cash / financial assets"], ["ILLEGAL|CRIMINAL", "Contraband / illegal goods"]];
      for (const [p, tac] of m) if (has(t, p)) return R("Recovery & Seizure", tac);
      return R("Recovery & Seizure", "Contraband / illegal goods", "Item type not stated");
    }
    if (k === "AIR" || has(t, "AIRSTRIKE|AIR STRIKE|AIRTSTRIKE|DRONE")) {
      if (has(t, "DRONE")) return R("Direct Fire", "Drone strike");
      if (has(t, "SLOW")) return R("Direct Fire", "Airstrike – helicopter gunship");
      if (has(t, "PRECISION") || has(o + t, "AFRICOM")) return R("Direct Fire", "Precision strike – international partner");
      return R("Direct Fire", "Airstrike – fixed-wing");
    }
    if (k === "GO") {
      if (has(t, "AIR")) return R("Ground Operation", "Combined ground & air operation");
      if (has(t, "AREA CAPTURE")) return R("Territorial Control", "Territorial change", "Set direction = Gained");
      if (has(t, "DISARM")) return R("Ground Operation", "Disarmament campaign");
      if (has(t, "MINE CLEAR")) return R("Security Operation", "EOD / mine clearance");
      if (has(t, "DEPLOY")) return R("Security Operation", "Deployment / reinforcement");
      if (has(t, "INDIRECT")) return R("Indirect Fire", "Mortar", "Weapon not stated – check narrative");
      if (has(t, "DIRECT|FIRE|SHOOT|ARMED")) return R("Direct Fire", "Small arms fire", "Fire during ground operation; two-sided → Armed Engagement");
      return R("Ground Operation", "Clearance / offensive operation");
    }
    if (k === "SO" || k === "MOV") {
      const m: [string, string][] = [["STOP", "Stop-and-search"], ["ROAD ?BLOCK", "Checkpoint / roadblock"], ["INTERCEPT|INTERDICT", "Interception / interdiction"],
        ["MINE|UXO", "EOD / mine clearance"], ["TROOP", "Troop movement"], ["DEPLOY", "Deployment / reinforcement"], ["DISARM", "__GO_DISARM"],
        ["AREA CAPTURE|CHANGE OF TERR", "__CAP"], ["AIRSTRIKE", "__AIR"], ["ENGAGEMENT|DIRECT|FIREARM|SHOOT|ARMED ATTACK", "__ENG"], ["OFFENSIVE", "__GO"]];
      for (const [p, tac] of m) {
        if (has(`${t} ${o}`, p)) {
          if (tac === "__GO_DISARM") return R("Ground Operation", "Disarmament campaign");
          if (tac === "__CAP") return R("Territorial Control", "Territorial change", "Set direction from narrative");
          if (tac === "__AIR") return R("Direct Fire", "Airstrike – fixed-wing");
          if (tac === "__ENG") return R("Armed Engagement", "Firefight with armed group");
          if (tac === "__GO") return R("Ground Operation", "Clearance / offensive operation");
          return R("Security Operation", tac);
        }
      }
      if (k === "MOV") return R("Security Operation", "Troop movement");
      return R("Ground Operation", "Clearance / offensive operation", "Generic 'Security operation' – check narrative");
    }
    if (k === "SEA") return R("Maritime & Riverine Operation", "Naval / riverine patrol");
    if (k === "ZT") return R("Use of Force & Misconduct", "Shooting of suspect ('zero tolerance')");
    if (k === "GOG") return R("Intra- / Inter-Force Incident", "Green-on-green clash");
    if (k === "BOB") return R("Intra- / Inter-Force Incident", "Blue-on-blue (friendly fire)");
    if (k === "INT") {
      if (has(t, "ROAD ?B")) return R("Intimidation & Harassment", "Obstruction at checkpoint");
      if (has(t, "VERBAL|WRITTEN")) return R("Intimidation & Harassment", "Verbal harassment");
      if (has(t, "SEARCH|DETENTION|DETAINED|ARREST")) return R("Intimidation & Harassment", "Search / detention of staff");
      if (has(t, "ACCESS")) return R("Intimidation & Harassment", "Access denial");
      if (has(t, "EXTORTION")) return R("Use of Force & Misconduct", "Extortion / bribery");
      if (has(t, "ASSAULT")) return R("Use of Force & Misconduct", "Assault by SF");
      return R("Intimidation & Harassment", "Physical harassment");
    }
    if (["DF", "AA", "ENG", "AMB", "IDF", "TK"].includes(k)) {
      if (has(t, "GREEN")) return R("Intra- / Inter-Force Incident", "Green-on-green clash");
      if (has(t, "BLUE")) return R("Intra- / Inter-Force Incident", "Blue-on-blue (friendly fire)");
      if (has(t, "MUTINY")) return R("Intra- / Inter-Force Incident", "Mutiny");
      if (has(t, "ACCIDENTAL")) return R("Intra- / Inter-Force Incident", "Accidental discharge");
      if (k === "IDF" || has(t, "MORTAR|INDIRECT")) return R("Indirect Fire", "Mortar");
      if (has(t, "AIRSTRIKE|AIR OP")) return R("Direct Fire", "Airstrike – fixed-wing");
      if (k === "ENG" || has(t, "ENGAGEMENT|CLASH")) return R("Armed Engagement", "Firefight with armed group");
      if (has(t, "HIGH|RPG")) return R("Direct Fire", "Heavy weapons / armoured vehicle fire");
      return R("Direct Fire", "Small arms fire", "Check target: civilian/suspect → Use of Force & Misconduct; two-sided → Armed Engagement");
    }
    if (k === "DEF") return R("Defection & Desertion", "Defection to armed group", "If AOG members surrendering to SF → AOG > Defection & Surrender");
    if (k === "COT" || k === "CAP") {
      if (has(t, "WITHDRAW")) return R("Territorial Control", "Withdrawal / base handover");
      return R("Territorial Control", "Territorial change", "Set direction from narrative (Gained / Lost)");
    }
    if (k === "EXEC") return R("State Execution", has(o, "PUBLIC") ? "Public execution" : "Judicial execution");
    if (k === "CU") return has(t, "MUTINY") ? R("Intra- / Inter-Force Incident", "Mutiny") : R("Use of Force & Misconduct", "Excessive force at protest");
    if (ROB.includes(k)) return R("Use of Force & Misconduct", "Looting / theft by SF");
    if (["NK", "ASLT", "SGBV", "ABD"].includes(k)) {
      if (has(t, "RAPE|SGBV|SEX")) return R("Use of Force & Misconduct", "SGBV by SF");
      if (has(t, "DEFECTION")) return R("Defection & Desertion", "Defection to armed group");
      if (has(t, "ARREST|DETENTION|ABDUCTION|DISAPPEAR")) return R("Arrest & Detention", has(t, "DISAPPEAR") ? "Enforced disappearance" : "Temporary detention / questioning");
      if (has(t, "CIVIL DISORDER|PROTEST")) return R("Use of Force & Misconduct", "Excessive force at protest");
      return R("Use of Force & Misconduct", "Assault by SF");
    }
    if (k === "IED") return R("Recovery & Seizure", "IED / explosives / UXO", "Check: SF detonation/EOD");
    return R("Security Operation", "Patrol", "Unclassifiable SF label – check narrative");
  }
  if (s === "AOG") {
    if (k === "IED" || (["AA", "DF"].includes(k) && has(t, "^(RS|RC|UV|VB|SV|SP|PP)?IED|LAND ?MINE"))) {
      if (has(t, "AMBUSH")) return R("Ambush", "IED-initiated ambush");
      if (has(t, "SMALL ARMS|FIREARM") && has(t, "VBIED")) return R("Complex Attack", "VBIED + ground assault");
      if (has(t, "GRENADE")) return R("Direct Fire", "Hand grenade");
      return R("IED", iedTactic(t));
    }
    if (k === "CPX" || has(t, "COMPLEX|VBIED ?/|VBIED AND")) {
      if (has(t, "SPBIED")) return R("Complex Attack", "SVBIED / PBIED + suicide gunmen");
      if (has(t, "IDF|MORTAR")) return R("Complex Attack", "Indirect fire + ground assault");
      return R("Complex Attack", "VBIED + ground assault");
    }
    if (k === "SUI") return R("IED", "Person-borne suicide IED (PBIED)");
    if (k === "IDF" || has(t, "^MORTAR|ROCKET")) return R("Indirect Fire", "Mortar");
    if (k === "AMB" || has(t, "AMBUSH")) {
      if (has(t, "ASSETS|ROBBERY|SEIZURE")) return R("Looting & Economic Warfare", "Vehicle hijacking");
      if (has(t, "IED")) return R("Ambush", "IED-initiated ambush");
      return R("Ambush", "Small-arms ambush");
    }
    if (k === "CLAIM") return R("Claims & Propaganda", "Claim of responsibility", "Code the underlying attack separately once confirmed");
    if (k === "TK") {
      if (has(t, "BLADED|KNIFE")) return R("Targeted Killing", "Bladed weapon / beheading");
      if (has(t, "IED|EXPLOSIVE")) return R("Targeted Killing", "IED / UVIED");
      if (has(t, "GRENADE")) return R("Targeted Killing", "Grenade");
      if (has(t, "EXECUTION")) return R("Execution & Punishment", "Execution of captives / hostages");
      return R("Targeted Killing", "Shooting");
    }
    if (k === "ABD") {
      if (has(t, "TRANSIT")) return R("Abduction", "Transit abduction");
      if (has(t, "TEMP")) return R("Abduction", "Temporary detention");
      return R("Abduction", "Static abduction");
    }
    if (k === "EXEC") {
      if (has(t, "BLADED|BEHEAD")) return R("Execution & Punishment", "Beheading");
      if (has(o, "PUBLIC") || has(t, "FIRING")) return R("Execution & Punishment", "Public execution – firing squad");
      return R("Execution & Punishment", "Execution of captives / hostages");
    }
    if (k === "CAP") return has(t, "TEMP") ? R("Territorial Control", "Temporary occupation") : R("Territorial Control", "Territorial change", "Set direction = Gained");
    if (k === "COT" || k === "MOV") {
      if (has(t, "MOVEMENT") || k === "MOV") return R("Movement & Presence", "Militant movement / mobilisation");
      if (has(t, "CAPTURE|KINETIC|OFFENSIVE|ATTACK") && !has(t, "NON")) return R("Territorial Control", "Territorial change", "Set direction = Gained");
      return R("Territorial Control", "Territorial change", "Set direction from narrative (Gained / Lost)");
    }
    if (k === "DEF") {
      if (has(t, "RECRUIT")) return R("Movement & Presence", "Recruitment drive");
      if (has(t, "SURRENDER")) return R("Defection & Surrender", "Surrender");
      return R("Defection & Surrender", "Defection to government");
    }
    if (k === "INT") {
      if (has(t, "ROAD ?B")) return R("Intimidation & Coercion", "Illegal checkpoint");
      if (has(t, "WRITTEN")) return R("Intimidation & Coercion", "Written threat / night letter");
      if (has(t, "EXTORTION")) return R("Intimidation & Coercion", "Extortion / zakat taxation");
      return R("Intimidation & Coercion", "Verbal threat");
    }
    if (ROB.includes(k)) {
      if (has(t, "CATTLE")) return R("Looting & Economic Warfare", "Livestock theft");
      if (has(t, "LOOT")) return R("Looting & Economic Warfare", "Looting of village / market");
      if (has(t, "VEHICLE|MOTOR")) return R("Looting & Economic Warfare", "Vehicle hijacking");
      return R("Looting & Economic Warfare", "Armed robbery");
    }
    if (k === "ENG") {
      if (has(t, "GREEN|INTER")) return R("Armed Engagement", "Clash with rival armed group");
      return R("Armed Engagement", "Clash with security forces", "Check opponent: rival AOG vs SF");
    }
    if (k === "GREN") return R("Direct Fire", "Hand grenade");
    if (["DF", "AA", "GO", "SO", "REC"].includes(k)) {
      if (has(t, "GRENADE")) return R("Direct Fire", "Hand grenade");
      if (has(t, "RPG")) return R("Direct Fire", "RPG / recoilless rifle");
      if (has(t, "HIGH")) return R("Direct Fire", "Heavy machine gun / technical");
      if (has(t, "UNEXPLAINED")) return R("Direct Fire", "Unexplained gunfire");
      if (has(t, "ABDUCTION|KIDNAP")) return R("Abduction", "Static abduction");
      if (has(t, "TARGETED|EXECUTION")) return R("Targeted Killing", "Shooting");
      if (has(t, "ARMED ENGAGEMENT|CLASH|GREEN")) return R("Armed Engagement", "Clash with security forces");
      if (has(t, "INTER ?COMMUNAL|ETHNIC")) return X("COM", "Inter-communal Clash", "Firearm clash", "Re-sectored from AOG");
      if (k === "AA") return R("Armed Attack", "Ground assault – target unspecified", "Pick target-specific tactic from narrative/Target");
      return R("Direct Fire", "Small arms fire");
    }
    if (["NK", "ASLT", "ARS", "SGBV", "HOM", "OTH"].includes(k)) {
      if (has(t, "RAPE|SGBV|SEX")) return R("Sexual & Gender-Based Violence", "Rape / sexual assault");
      if (has(t, "ARSON|FIRE")) return R("Intimidation & Coercion", "Arson of property");
      if (has(t, "ABDUCTION")) return R("Abduction", "Static abduction");
      if (has(t, "DEFECTION")) return R("Defection & Surrender", "Defection to government");
      if (has(t, "MOVEMENT")) return R("Movement & Presence", "Militant movement / mobilisation");
      if (has(t, "HOMICIDE|BLADED|KILL")) return R("Targeted Killing", has(t, "BLADED") ? "Bladed weapon / beheading" : "Shooting");
      if (has(t, "EXPLOSION")) return R("IED", "IED – type unconfirmed");
      return R("Intimidation & Coercion", "Verbal threat", "Generic AOG 'Non-kinetic' – check narrative");
    }
    return R("Direct Fire", "Small arms fire", "Unclassifiable AOG label – check narrative");
  }
  if (s === "COM") {
    if (ROB.includes(k) || has(t, "CATTLE")) return R("Cattle Raid", "Firearm raid");
    if (k === "BAN" || k === "AMB") return R("Roadside Ambush", "Ambush on travellers");
    if (k === "TK" || k === "HOM") return R("Revenge / Targeted Killing", has(t, "BLADED") ? "Bladed weapon" : "Firearm");
    if (k === "ABD") return R("Abduction", "Abduction of women / children");
    if (k === "INT") return R("Intimidation & Displacement", "Threat / ultimatum");
    if (k === "AA") return R("Attack on Settlement", "Village / cattle-camp raid");
    if (["NK", "ASLT", "ARS", "CU", "OTH", "SGBV"].includes(k)) {
      if (has(t, "ARSON")) return R("Attack on Settlement", "Burning of homes");
      if (has(t, "MOB")) return X("CRM", "Mob Justice", "Mob beating", "Re-sectored from Tribal");
      if (has(t, "BLADED|ASSAULT|ETHNIC|LAND|CLASH|CIVIL DISORDER")) return R("Inter-communal Clash", "Bladed / traditional weapons clash", has(t, "LAND") ? "Driver = Land / resource" : "");
      if (has(t, "ABDUCT")) return R("Abduction", "Abduction of women / children");
      return R("Inter-communal Clash", "Bladed / traditional weapons clash", "Check narrative");
    }
    if (["DF", "ENG", "GREN", "OTH", "CAP", "COT", "MOV", "REC"].includes(k)) {
      if (has(t, "AGE.?SET")) return R("Inter-communal Clash", "Age-set clash");
      if (has(t, "LAND|RESOURCE")) return R("Inter-communal Clash", "Firearm clash", "Driver = Land / resource");
      if (has(t, "CATTLE")) return R("Cattle Raid", "Raid with killings");
      return R("Inter-communal Clash", "Firearm clash");
    }
    return R("Inter-communal Clash", "Firearm clash", "Unclassifiable Tribal label – check narrative");
  }
  // CRM
  if (ROB.includes(k)) {
    const op = k === "ROBF" ? "Robbery – Firearm" : k === "ROBW" ? "Robbery – Other Weapon" : null;
    let tac = robberyTactic(t);
    if (!op) {
      const theft: Record<string, string> = { "Personal / street": "Personal (pickpocket / snatch)", "From home": "Burglary – home", "From facility / business": "Burglary – facility",
        "From vehicle / highway": "Theft from vehicle", "Vehicle / motorcycle theft": "Vehicle / motorcycle theft", Livestock: "Burglary – facility", "General looting": "Burglary – facility" };
      return R("Theft & Burglary", theft[tac]);
    }
    if (op === "Robbery – Other Weapon" && tac === "General looting") tac = "From facility / business";
    if (has(t, "CATTLE")) tac = "Livestock";
    return R(op, tac);
  }
  if (k === "CI") return has(t, "ASSETS") ? R("Compound Intrusion", "Intrusion with theft") : R("Compound Intrusion", "Attempted intrusion");
  if (k === "ABD") return has(t, "TRANSIT") ? R("Kidnapping", "Transit / highway abduction") : R("Kidnapping", "Static abduction");
  if (k === "TK") {
    if (has(t, "BLADED")) return R("Targeted Killing", "Bladed weapon");
    if (has(t, "NON|IED|GRENADE|EXPLOSIVE")) return R("Targeted Killing", "Other method");
    return R("Targeted Killing", "Shooting");
  }
  if (k === "SGBV") return R("Sexual & Gender-Based Violence", has(t, "FGM") ? "FGM" : "Rape / sexual assault");
  if (k === "INT") {
    if (has(t, "EXTORTION")) return R("Intimidation & Extortion", "Extortion / protection racket");
    if (has(t, "WRITTEN")) return R("Intimidation & Extortion", "Written / online threat");
    if (has(t, "PHYSICAL|ASSAULT")) return R("Assault / GBH", "Physical beating");
    return R("Intimidation & Extortion", "Verbal threat");
  }
  if (k === "BAN") return R("Armed Banditry", "Highway banditry / roadblock robbery");
  if (k === "AMB") return has(t, "ASSETS|ROBBERY") ? R("Robbery – Firearm", "From vehicle / highway") : R("Armed Banditry", "Highway banditry / roadblock robbery");
  if (k === "CU") return X("POL", "Civil Unrest", has(t, "DISORDER|ARSON|ASSAULT") ? "Violent protest / riot" : "Peaceful protest / demonstration", "Re-sectored from Criminal");
  if (k === "ARR") return X("SF", "Arrest & Detention", "Individual arrest", "Re-sectored from Criminal (actor is SF)");
  if (k === "ENG") return R("Gang & Cult Violence", "Gang clash", "Check: SF v criminals → SF > Armed Engagement");
  if (["DF", "AA", "GREN", "HOM", "ASLT", "NK", "ARS", "OTH", "SUI", "IED", "IDF", "REC", "EXEC"].includes(k)) {
    if (has(t, "CORPSE")) return R("Homicide", "Body found – unexplained");
    if (has(t, "MOB")) return R("Mob Justice", has(t, "HOMICIDE|KILL") ? "Lynching / mob killing" : "Mob beating");
    if (has(t, "RAPE|SGBV|SEXUAL|DEFILE")) return R("Sexual & Gender-Based Violence", "Rape / sexual assault");
    if (has(t, "FGM")) return R("Sexual & Gender-Based Violence", "FGM");
    if (has(t, "ARSON|^FIRE$")) return R("Arson & Vandalism", "Arson");
    if (has(t, "VANDAL")) return R("Arson & Vandalism", "Vandalism");
    if (has(t, "CIVIL DISORDER|PUBLIC DISORDER|PROTEST|DEMONSTRATION|ROAD BLOCK"))
      return X("POL", "Civil Unrest", has(t, "DISORDER") ? "Violent protest / riot" : "Peaceful protest / demonstration", "Re-sectored from Criminal");
    if (has(t, "CULT")) return R("Gang & Cult Violence", "Cult clash");
    if (has(t, "GANG")) return R("Gang & Cult Violence", "Gang clash");
    if (has(t, "ETHNIC|INTER ?COMMUNAL|LAND|CATTLE")) return X("COM", "Inter-communal Clash", k === "NK" ? "Bladed / traditional weapons clash" : "Firearm clash", "Re-sectored from Criminal");
    if (has(t, "ABDUCTION|DISAPPEAR")) return R("Kidnapping", "Static abduction");
    if (has(t, "HARASSMENT|INTIMIDATION|THREAT")) return R("Intimidation & Extortion", "Verbal threat");
    if (has(t, "ROBBERY|ASSETS|LOOT|RANSACK")) return R("Theft & Burglary", has(t, "HOME") ? "Burglary – home" : "Burglary – facility");
    if (has(t, "NARCOTIC|DRUG")) return R("Trafficking & Smuggling", "Narcotics");
    if (has(t, "ILLEGAL GOODS")) return R("Trafficking & Smuggling", "Contraband goods");
    if (has(t, "COMPOUND")) return R("Compound Intrusion", "Attempted intrusion");
    if (has(t, "ARREST|TEMP DETENTION")) return X("SF", "Arrest & Detention", "Individual arrest", "Re-sectored from Criminal (actor is SF)");
    const fatal = has(t, "HOMICIDE|KILL|MURDER") || k === "HOM";
    if (has(t, "BLADED|BLUNT|WEAPON") && !has(t, "FIREARM")) return R(fatal ? "Homicide" : "Assault / GBH", "Bladed / blunt weapon");
    if (has(t, "ASSAULT|GRIEVOUS|GBH|PHYSICAL")) return fatal ? R("Homicide", "Physical (beating / strangulation)") : R("Assault / GBH", "Physical beating");
    if (has(t, "GRENADE|IED|EXPLOSIVE")) return R("Assault / GBH", "Firearm (non-fatal shooting)", "Explosive used – check narrative");
    if (k === "DF" || k === "AA" || has(t, "FIREARM|SMALL ARMS|SHOOTING|DIRECT")) return R("Homicide", "Firearm", "Check casualties: no death → Assault / GBH > Firearm (non-fatal shooting)");
    if (fatal) return R("Homicide", "Method not stated");
    return R("Assault / GBH", "Physical beating", "Generic 'Non-kinetic' – check narrative");
  }
  return R("Assault / GBH", "Physical beating", "Unclassifiable Criminal label – check narrative");
}

// ------------------------------------------------------------------ actors
const NAMED = CODEBOOK.actors.filter((a) => !a.generic);
const GENERIC = CODEBOOK.actors.filter((a) => a.generic);
const ALIAS_INDEX = new Map<string, CodebookActor>();
for (const a of CODEBOOK.actors) {
  for (const n of [a.name, ...a.aliases]) {
    // Only a usage note is dropped ("HASM (UN usage)" → "hasm"); a bracket that tells groups apart ("ADF (Ambazonia…)", "SNA (Syria)") stays.
    const k = fold(n).replace(/\s*\([^)]*usage[^)]*\)\s*$/, "").trim();
    if (k.length >= 2 && !ALIAS_INDEX.has(k)) ALIAS_INDEX.set(k, a);
  }
}
const PATTERN_CACHE = new Map<string, RegExp>();
const rx = (p: string) => PATTERN_CACHE.get(p) ?? (PATTERN_CACHE.set(p, new RegExp(p)), PATTERN_CACHE.get(p)!);

/** Actor text (any spelling) → the actor register entry. The sector, when known, is tried first. */
export function matchActor(text: string | null | undefined, sectorCode?: string | null): CodebookActor | null {
  const raw = (text ?? "").trim();
  if (!raw) return null;
  const exact = ALIAS_INDEX.get(fold(raw).replace(/\s*\((suspected|credible claim|unconfirmed)\)\s*$/i, "").trim());
  if (exact) return exact;
  const t = norm(raw);
  // Named actors before catch-alls; within each, the incident's own sector before any other.
  for (const pool of [NAMED, GENERIC]) {
    if (sectorCode) for (const a of pool) if (a.pattern && a.sector === sectorCode && rx(a.pattern).test(t)) return a;
    for (const a of pool) if (a.pattern && rx(a.pattern).test(t)) return a;
  }
  return null;
}

/** "Large group", "Small group (2-5)", "30+" … written in the actor column → the actor-size field. */
export function actorSizeOf(text: string | null | undefined): string | null {
  const t = norm(text);
  if (!t) return null;
  if (/30\+|VERY LARGE/.test(t)) return "Very large";
  if (/^LARGE/.test(t)) return "Large group";
  if (/^MEDIUM/.test(t)) return "Medium group";
  if (/^SMALL/.test(t)) return "Small group";
  if (/^SINGLE|^INDIVIDUAL/.test(t)) return "Single";
  return null;
}
export function attributionOf(text: string | null | undefined): string | null {
  const t = norm(text);
  if (/CREDIBLE CLAIM|CLAIMED/.test(t)) return "Claimed";
  if (/SUSPECTED|UNCONFIRMED/.test(t)) return "Suspected";
  return null;
}

// ------------------------------------------------------------------ one row → codes
export interface IncidentCodes {
  sector_code: string | null;
  operation_code: string | null;
  tactic_code: string | null;
  actor_code: string | null;
  actor_size: string | null;
  attribution_confidence: string | null;
  territorial_change_direction: string | null;
  codebook_version: string;
  coding_note: string | null;
}
export const CODE_COLUMNS = ["sector_code", "operation_code", "tactic_code", "actor_code", "actor_size", "attribution_confidence", "territorial_change_direction", "codebook_version", "coding_note"] as const;

interface CodableRow {
  sector?: string | null; operation?: string | null; tactic?: string | null; actor?: string | null;
  /** Codes already chosen (the AI review coder), validated here. */
  sector_code?: string | null; operation_code?: string | null; tactic_code?: string | null; actor_code?: string | null;
  actor_size?: string | null; attribution_confidence?: string | null; territorial_change_direction?: string | null;
}

/** Codes one incident row: chosen codes if valid, else codebook names, else the older vocabulary via the crosswalk rules. */
export function codeIncidentRow(row: CodableRow): IncidentCodes {
  const notes: string[] = [];
  let sector: string | null = null, op: CodebookOperation | null = null, tac: CodebookTactic | null = null;

  const chosen = tacticByCode(row.tactic_code);
  if (chosen) { op = chosen.op; tac = chosen.tactic; sector = op.sector; }
  if (!tac) {
    // Written in codebook terms?
    const s = sectorCodeOf(row.sector);
    const o = s ? OP_BY_NAME.get(`${s}|${fold(row.operation ?? "")}`) : undefined;
    const t = o ? TACTIC_BY_NAME.get(`${o.code}|${fold(row.tactic ?? "")}`) : undefined;
    if (s && o && t) { sector = s; op = o; tac = t; }
  }
  if (!tac && (row.sector || row.operation || row.tactic)) {
    const m = mapLegacy(row.sector, row.operation, row.tactic);
    if (m.sector && m.operation && m.tactic) {
      const o = OP_BY_NAME.get(`${m.sector}|${fold(m.operation)}`);
      const t = o ? TACTIC_BY_NAME.get(`${o.code}|${fold(m.tactic)}`) : undefined;
      if (o && t) { sector = m.sector; op = o; tac = t; }
    }
    if (m.note) notes.push(m.note);
  }
  if (!sector) sector = sectorCodeOf(row.sector);

  const chosenActor = row.actor_code ? ACTOR_BY_CODE.get(row.actor_code) ?? null : null;
  const actor = chosenActor ?? matchActor(row.actor, sector);
  const size = row.actor_size || actorSizeOf(row.actor);
  let attribution = row.attribution_confidence || attributionOf(row.actor);
  if (!attribution && /Confidence = Suspected/.test(notes.join(" "))) attribution = "Suspected";
  let direction = row.territorial_change_direction || null;
  if (!direction && tac?.name === "Territorial change") {
    const n = notes.join(" ");
    direction = /direction = Gained/.test(n) ? "Gained" : null;
  }
  return {
    sector_code: sector,
    operation_code: op?.code ?? null,
    tactic_code: tac?.code ?? null,
    actor_code: actor?.code ?? null,
    actor_size: size,
    attribution_confidence: attribution,
    territorial_change_direction: direction,
    codebook_version: CODEBOOK_VERSION,
    coding_note: notes.join("; ") || null,
  };
}

/** Fields an editor may set directly; codes are checked against the codebook when the row is recoded. */
export const EDITABLE_CODE_FIELDS = ["tactic_code", "actor_code", "actor_size", "attribution_confidence", "territorial_change_direction"] as const;
/** Filters the incident list accepts on the codebook columns. */
export const CODE_FILTER_FIELDS = ["sector_code", "operation_code", "tactic_code", "actor_code", "attribution_confidence"] as const;

/**
 * SET clauses for an edit's codebook side: codes the editor chose are written as given; when the text they are read
 * from changes without a chosen code, the old code is cleared so the recode (recodeIncidentIds) works it out afresh.
 */
export function codeEditSets(data: Record<string, unknown>): { sets: string[]; params: unknown[] } {
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const f of EDITABLE_CODE_FIELDS) if (data[f] !== undefined) { sets.push(`${f} = ?`); params.push(data[f] === "" ? null : data[f]); }
  if (data.tactic_code === undefined && ["sector", "operation", "tactic"].some((f) => data[f] !== undefined)) sets.push("tactic_code = NULL", "operation_code = NULL", "sector_code = NULL");
  if (data.actor_code === undefined && data.actor !== undefined) sets.push("actor_code = NULL");
  return { sets, params };
}

/** An edit to any of these changes what the codes are read from. */
export function touchesCodedFields(data: Record<string, unknown>): boolean {
  return ["sector", "operation", "tactic", "actor", ...EDITABLE_CODE_FIELDS].some((f) => data[f] !== undefined);
}

// ------------------------------------------------------------------ the reference the AI review coder reads
/** Codebook as compact text for an AI coder. Actors are limited to the regions the Lens reads (Africa, Middle East, global). */
export function codebookReference(opts: { regions?: string[] } = {}): string {
  const regions = new Set(opts.regions ?? ["Africa", "Middle East", "Global"]);
  const lines: string[] = [`AFRILENS INCIDENT CODEBOOK v${CODEBOOK.version} (authoritative – use these values exactly).`, "", "SECTORS"];
  for (const s of CODEBOOK.sectors) lines.push(`${s.code} = ${s.name}: ${s.definition}`);
  lines.push("", "OPERATIONS AND TACTICS (tactic code, name: definition)");
  for (const o of CODEBOOK.operations) {
    lines.push(`\n[${o.sector}] ${o.code} ${o.name} – ${o.definition}`);
    for (const t of o.tactics) lines.push(`  ${t.code} ${t.name}: ${t.definition}`);
  }
  lines.push("", "ACTORS (code, name; aliases)");
  for (const a of CODEBOOK.actors) {
    if (!regions.has(a.region)) continue;
    lines.push(`${a.code} ${a.name}${a.aliases.length ? ` (${a.aliases.slice(0, 5).join("; ")})` : ""}${a.status && !/^Active/.test(a.status) ? ` [${a.status}]` : ""}`);
  }
  lines.push("", "TARGETS (code, category > target)");
  for (const t of CODEBOOK.targets) lines.push(`${t.code} ${t.category} > ${t.name}`);
  lines.push("", "FIELD VALUES");
  const byField = new Map<string, string[]>();
  for (const f of CODEBOOK.fieldValues) byField.set(f.field, [...(byField.get(f.field) ?? []), f.label ? `${f.value} ${f.label}${f.definition ? ` (${f.definition})` : ""}` : f.value]);
  for (const [f, vs] of byField) lines.push(`${f}: ${vs.join("; ")}`);
  lines.push("", "CODING RULES");
  for (const r of CODEBOOK.rules) lines.push(`- ${r.rule}: ${r.guidance}`);
  return lines.join("\n");
}
