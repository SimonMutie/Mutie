/**
 * The escalation codebook: the written criteria every escalation claim on
 * the platform has to meet, and the rules that turn coded reports into a
 * level.
 *
 * Two things read this file, and they read the SAME definitions:
 *   - the article-coding prompt (lib/escalationCoder.ts) is generated from
 *     INDICATORS and EXCLUSIONS, so the model is coding against exactly the
 *     criteria listed here;
 *   - decideLevel() below applies fixed, published thresholds to the coded
 *     reports. The model never assigns "elevated" or "critical" itself — it
 *     only records what the article says, with a quote for each indicator.
 *
 * Every incident shown to a user carries `criteriaMet` (the rule sentences
 * that fired) and the list of indicators with their supporting quotes and
 * sources, so "why is this flagged?" always has a concrete answer.
 */

export type IndicatorId =
  // Critical tier
  | "mass_atrocity"
  | "major_territorial_change"
  | "coup_or_mutiny"
  | "interstate_hostilities"
  | "ceasefire_collapse"
  // Military-posture tier
  | "air_or_drone_strike"
  | "heavy_weapons"
  | "armed_clash"
  | "offensive_or_advance"
  | "territorial_change"
  | "mobilisation_or_reinforcement"
  | "siege_or_blockade"
  | "ceasefire_violation"
  | "armed_opposition"
  | "major_terror_attack"
  // Contextual tier
  | "attack_on_civilians"
  | "attack_on_security_forces"
  | "ied_or_bombing"
  | "terrorist_attack"
  | "intercommunal_violence"
  | "mass_displacement"
  | "emergency_measures";

export type IndicatorTier = "critical" | "posture" | "contextual";

export interface IndicatorDef {
  id: IndicatorId;
  label: string;
  tier: IndicatorTier;
  /** What must be reported, as a concrete event, for this to be coded. */
  definition: string;
}

export const INDICATORS: IndicatorDef[] = [
  {
    id: "mass_atrocity",
    label: "Mass atrocity",
    tier: "critical",
    definition:
      "A massacre or mass killing of civilians (10 or more civilians reported killed in one incident or one connected series of attacks), or ethnic cleansing / forced mass expulsion of a population.",
  },
  {
    id: "major_territorial_change",
    label: "Major territorial change",
    tier: "critical",
    definition:
      "Capture, fall or loss of a national, regional or state capital, another major town, or a strategic installation (airport, main military base or headquarters, border crossing, dam, oil or port facility).",
  },
  {
    id: "coup_or_mutiny",
    label: "Coup or mutiny",
    tier: "critical",
    definition:
      "A coup, attempted coup, putsch, mutiny, overthrow or ousting of a government or head of state by force, soldiers or a junta taking over the capital, state broadcaster or presidential palace, or any other hostile or unconstitutional seizure or attempted seizure of power by armed actors.",
  },
  {
    id: "interstate_hostilities",
    label: "Interstate hostilities",
    tier: "critical",
    definition: "An armed exchange, strike, or armed incursion between the forces of two different states.",
  },
  {
    id: "ceasefire_collapse",
    label: "Ceasefire or peace deal collapse",
    tier: "critical",
    definition:
      "A ceasefire or peace agreement reported as collapsed, abandoned or formally withdrawn from, together with resumed fighting. (A single breach with the agreement still nominally in force is ceasefire_violation instead.)",
  },
  {
    id: "air_or_drone_strike",
    label: "Air or drone strike",
    tier: "posture",
    definition: "An airstrike, drone strike or other aerial bombardment that has taken place.",
  },
  {
    id: "heavy_weapons",
    label: "Heavy weapons use",
    tier: "posture",
    definition: "Use of artillery, shelling, mortars, rockets, tanks or other heavy weapons.",
  },
  {
    id: "armed_clash",
    label: "Armed clash",
    tier: "posture",
    definition: "Direct fighting between two organised armed actors (state forces, rebel or insurgent groups, militias). Not a protest, a riot, or ordinary crime.",
  },
  {
    id: "offensive_or_advance",
    label: "Offensive or advance",
    tier: "posture",
    definition: "A new offensive launched, or forces advancing on or moving against a named location.",
  },
  {
    id: "territorial_change",
    label: "Territorial change",
    tier: "posture",
    definition: "Capture, loss or recapture of a village, minor town, position, camp or route (anything below the major_territorial_change threshold).",
  },
  {
    id: "mobilisation_or_reinforcement",
    label: "Mobilisation or reinforcement",
    tier: "posture",
    definition:
      "Troop mobilisation, a military build-up, troops massed near a border, front or contested area, or reinforcements moved toward one, in a combat or pre-combat context. Routine peacekeeping rotations, training exercises, parades and disaster-relief deployments do NOT count; a deployment against local insecurity (ambushes, banditry, abductions, unrest) is emergency_measures.",
  },
  {
    id: "siege_or_blockade",
    label: "Siege or blockade",
    tier: "posture",
    definition: "A town, camp or area placed under or held under siege or blockade by an armed actor, or a supply route cut by armed action.",
  },
  {
    id: "armed_opposition",
    label: "Armed opposition activity",
    tier: "posture",
    definition:
      "Hostile action by an armed political opposition, rebel, insurgent or breakaway force against a government or its forces: an attack, ambush, offensive, capture of a position, defection of a unit that takes up arms, or fighting between government forces and a named opposition armed group (for example SPLA-IO or the White Army in South Sudan, M23, RSF, TPLF-aligned forces, FLEC or Ambazonian fighters). Political statements, talks or arrests with no armed action are not this.",
  },
  {
    id: "major_terror_attack",
    label: "Major terrorist attack",
    tier: "posture",
    definition:
      "A significant attack by a jihadist or terrorist group (for example al-Shabaab, Boko Haram / ISWAP, JNIM, Islamic State affiliates, the ADF): a suicide or car bombing, a mass-casualty assault (10 or more killed), an attack on a town, base, hotel, market or place of worship, or a hostage-taking / mass abduction.",
  },
  {
    id: "ceasefire_violation",
    label: "Ceasefire violation",
    tier: "posture",
    definition: "A reported breach of a ceasefire, truce or cessation-of-hostilities agreement.",
  },
  {
    id: "attack_on_civilians",
    label: "Attack on civilians",
    tier: "contextual",
    definition: "An armed attack, raid or abduction by an organised armed actor (an armed group, militia or state force) targeting civilians, with fewer than 10 reported killed. Not a robbery, burglary, carjacking or other gang crime (an abduction, by anyone, is still coded as an abduction).",
  },
  {
    id: "attack_on_security_forces",
    label: "Attack on security forces",
    tier: "contextual",
    definition: "An ambush, raid or assault by an armed group (insurgents, rebels, militias, jihadists) on soldiers, police, peacekeepers or their bases or convoys. Not criminals firing on police during a robbery, an arrest or a chase.",
  },
  {
    id: "ied_or_bombing",
    label: "Bombing or IED",
    tier: "contextual",
    definition: "A bombing, suicide attack, car bomb, IED or landmine blast.",
  },
  {
    id: "terrorist_attack",
    label: "Terrorist attack",
    tier: "contextual",
    definition:
      "An attack of any size by, or claimed by, a group on the UN Security Council's ISIL (Da'esh) and Al-Qaida sanctions list or one of their affiliates (al-Shabaab, Boko Haram / JAS, ISWAP, Islamic State Sahel, JNIM, AQIM, the ADF / IS Central Africa, IS Mozambique, IS Somalia, Ansaru): an attack on a village, market, mosque, church, school, camp, road or convoy, an IED or bombing, a killing, beheading or execution, an abduction or kidnapping, an attack on soldiers, police or a base. Code it as well as the other indicators the event meets. One that is significant (a suicide or car bombing, 10 or more killed, an attack on a town, base, hotel, market or place of worship, a mass abduction) is major_terror_attack instead.",
  },
  {
    id: "intercommunal_violence",
    label: "Major ethnic / intercommunal violence",
    tier: "posture",
    definition:
      "Armed violence between ethnic, clan, tribal or religious communities, ethnic militias or herder/farmer groups (including cattle raiding, reprisal and revenge attacks) in which at least 5 people are reported killed, or a large-scale attack on a village or camp.",
  },
  {
    id: "mass_displacement",
    label: "Mass displacement",
    tier: "contextual",
    definition: "A new wave of displacement (thousands or more people) directly caused by fighting or attacks reported in the same article.",
  },
  {
    id: "emergency_measures",
    label: "Emergency security measures",
    tier: "contextual",
    definition: "A state of emergency, curfew or border closure imposed in response to armed violence or a military threat; or a change in security posture in response to insecurity: forces deployed, redeployed or reinforced, a heavier or more visible military or police presence, patrols, escorts or checkpoints stepped up, troops or police put on alert, a joint or security operation launched in a named area or along a named road, because of attacks, ambushes, abductions, banditry, unrest or a threat (\"Western Equatoria deploys forces along the Maridi-Mundri-Juba road after ambushes\").",
  },
];

export const INDICATOR_BY_ID: Record<string, IndicatorDef> = Object.fromEntries(INDICATORS.map((i) => [i.id, i]));
export const INDICATOR_IDS = INDICATORS.map((i) => i.id);

/** What is NOT an escalation report, whatever words it uses. The coding
 *  prompt lists these verbatim; an article that is only one of these is
 *  rejected with the matching reason and never reaches scoring. */
export const EXCLUSIONS: { id: string; description: string }[] = [
  { id: "commentary_or_analysis", description: "Opinion, analysis, explainers, interviews or think-tank commentary that describe a conflict in general without reporting a specific new event." },
  { id: "retrospective", description: "Anniversaries, retrospectives, obituaries, history pieces, or reports whose events are more than 7 days old at publication." },
  { id: "diplomatic_or_political_only", description: "Statements, summits, sanctions, elections, appointments, negotiations or accusations with no armed event reported." },
  { id: "humanitarian_only", description: "Aid appeals, funding shortfalls, disease outbreaks or food-security reporting with no new armed event." },
  { id: "legal_or_court", description: "Trials, verdicts, arrests, investigations or human-rights reports about past events." },
  { id: "routine_military_activity", description: "Training exercises, parades, graduations, procurement, peacekeeping rotations, promotions, base visits." },
  { id: "crime_or_unrest_without_armed_actor", description: "Ordinary crime, protests, strikes or riots with no organised armed actor and no military or lethal security-force action." },
  { id: "outside_africa", description: "The event took place outside Africa and the Middle East, even if African forces, citizens or governments are mentioned." },
  { id: "threat_or_warning_only", description: "Threats, warnings, predictions or fears of violence where nothing has actually happened yet. (Reported troop movements that have actually occurred are mobilisation_or_reinforcement, not this.)" },
  { id: "other_incident", description: "A non-armed incident of another category: crime with no organised armed group (murder, robbery, kidnapping for ransom, trafficking bust), a road, air, rail or boat accident, a fire, explosion or collapse, a disaster, an outbreak or health emergency, a blackout, internet shutdown or cyberattack, a maritime or border incident. Fill situation_event." },
  { id: "not_security_related", description: "Business, sport, culture, routine weather and other news with no incident in it, including figurative uses of conflict words." },
  { id: "unreadable", description: "The text is too short, garbled, paywalled or off-topic to code." },
];

// ── Level rules ──────────────────────────────────────────────────────────

/** Reports count toward an incident's level while their event is this
 *  recent: only what has happened in the last two days is flagged. */
export const ACTIVE_WINDOW_HOURS = 48;
/** Severe events use the same window as everything else (48 hours). */
export const SEVERE_WINDOW_HOURS = ACTIVE_WINDOW_HOURS;

/**
 * Where the internet is cut or heavily restricted, news of an event can take days to get out. There, an event
 * still counts if it happened in the last seven days, as long as the report itself is fresh (published within
 * the usual 48 hours). Seven days is also the oldest event the coder accepts at publication.
 */
export const RESTRICTED_WINDOW_HOURS = 7 * 24;

/**
 * Regions under long-running internet restrictions, which a national connectivity reading does not show (a cut in
 * one region barely moves a country's total). An Afrilens editorial list: review it when access is restored or a
 * new shutdown begins. Whole countries that IODA measures as degraded are added live (lib/commsRestrictions.ts).
 * `terms` are matched against a report's region, place and location label, so a report placed only at a town
 * (Gondar, Nyala) is still recognised.
 */
export const COMMS_RESTRICTED_AREAS: { country: string; region: string; terms: string[]; note: string }[] = [
  {
    country: "ET",
    region: "Amhara",
    terms: ["amhara", "gondar", "gonder", "bahir dar", "gojjam", "gojam", "wollo", "wello", "debre markos", "debre tabor", "debre birhan", "dessie", "woldia", "weldiya", "lalibela", "kobo", "shewa robit", "metema", "debre elias", "finote selam", "injibara", "bichena", "mota", "dangila", "kemise", "sekota", "wag hemra"],
    note: "Mobile internet cut in Amhara since the Fano insurgency began in August 2023; reports of clashes and strikes routinely surface days late.",
  },
  {
    country: "ET",
    region: "Tigray",
    terms: ["tigray", "tigrai", "mekelle", "mekele", "mek'ele", "adigrat", "axum", "aksum", "adwa", "shire", "inda selassie", "alamata", "raya", "humera", "badme", "zalambessa", "wukro", "abiy addi", "hawzen", "korem", "maychew", "mai tsebri", "sheraro", "enticho", "edaga hamus", "samre", "hagere selam", "atsbi", "tembien", "irob", "welkait", "wolkait", "tselemti", "ትግራይ", "መቐለ"],
    note: "Telecoms and internet cut across Tigray since 25 September 2026, when fighting resumed between federal and Tigrayan forces; reports of clashes and strikes surface days late.",
  },
  {
    country: "SD",
    region: "Darfur",
    terms: ["darfur", "el fasher", "al fashir", "nyala", "geneina", "el geneina", "zalingei", "ed daein", "el daein", "tawila", "kutum", "mellit", "kabkabiya"],
    note: "Telecoms largely down across Darfur since 2023; much news travels by satellite link and arrives late.",
  },
  {
    country: "SD",
    region: "Kordofan",
    terms: ["kordofan", "el obeid", "al ubayyid", "kadugli", "dilling", "babanusa", "el fula", "al fulah", "bara", "um ruwaba", "en nahud", "an nahud", "abu zabad"],
    note: "Repeated telecoms blackouts across the Kordofan states during the fighting.",
  },
];
/** A single event with at least this many reported deaths is Critical. */
export const MASS_CASUALTY_THRESHOLD = 25;
/** A contextual-tier event with at least this many reported deaths is Elevated. */
export const NOTABLE_FATALITY_THRESHOLD = 5;
/** Distinct military-posture indicators, corroborated by two or more
 *  independent sources, that make an incident Critical. */
export const MULTI_DOMAIN_POSTURE_COUNT = 3;

export type EscalationLevel = "none" | "watch" | "elevated" | "critical";
export type Trajectory = "escalation" | "continuation" | "de-escalation" | "unclear";
export type Confidence = "high" | "medium" | "low";

export interface ScoringReport {
  /** Independent-source key — the publisher's domain. Two articles from the
   *  same outlet are one source. */
  sourceKey: string;
  indicators: IndicatorId[];
  fatalities: number | null;
  trajectory: Trajectory;
  confidence: Confidence;
}

export interface LevelDecision {
  level: EscalationLevel;
  /** Plain-language statements of each rule that fired — shown to the user. */
  criteriaMet: string[];
  /** Why the incident is not higher, or not flagged — kept for the audit log. */
  notes: string[];
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * Turns the verified reports for one incident into a level. A major development is alerted on the FIRST report of
 * it: no second source is waited for. The alert says it rests on one source so far, and its sources, summary and
 * analysis are updated as other outlets report it.
 *
 * CRITICAL — any one of:
 *   C1. a critical-tier indicator (from a single unread headline it is alerted as Elevated until the article is
 *       read or a second source reports it);
 *   C2. MASS_CASUALTY_THRESHOLD or more deaths reported for a single event;
 *   C3. MULTI_DOMAIN_POSTURE_COUNT or more distinct military-posture indicators.
 *
 * ELEVATED — any one of:
 *   E1. a military-posture indicator;
 *   E2. a contextual indicator AND at least one of: two or more independent sources; NOTABLE_FATALITY_THRESHOLD
 *       or more deaths; the reporting describes the event as an escalation. (Several contextual indicators from ONE
 *       report do not qualify on their own — a single roadside bomb that hits a patrol is both a bombing and an
 *       attack on security forces, and is still one routine event.)
 *
 * WATCH — a real, coded event that meets none of the above (kept in the audit log, not shown as an alert).
 *
 * A report the article itself frames as de-escalation (withdrawal, truce taking hold) contributes nothing.
 */
/** The numbers the level rules use; a client's escalation profile can set its own (lib/escalationProfile.ts). */
export interface LevelThresholds {
  criticalDeaths: number;
  elevatedDeaths: number;
  elevatedSources: number;
  criticalPostureCount: number;
}
export const DEFAULT_THRESHOLDS: LevelThresholds = {
  criticalDeaths: MASS_CASUALTY_THRESHOLD,
  elevatedDeaths: NOTABLE_FATALITY_THRESHOLD,
  elevatedSources: 2,
  criticalPostureCount: MULTI_DOMAIN_POSTURE_COUNT,
};

export function decideLevel(reports: ScoringReport[], t: LevelThresholds = DEFAULT_THRESHOLDS): LevelDecision {
  const criteriaMet: string[] = [];
  const notes: string[] = [];
  const live = reports.filter((r) => r.trajectory !== "de-escalation" && r.indicators.length > 0);
  if (live.length === 0) return { level: "none", criteriaMet, notes: ["No report with a verified indicator in the active window."] };

  const sources = new Set(live.map((r) => r.sourceKey));
  const sourcesFor = (id: IndicatorId) => new Set(live.filter((r) => r.indicators.includes(id)).map((r) => r.sourceKey));
  const present = (tier: IndicatorTier) => INDICATORS.filter((d) => d.tier === tier && live.some((r) => r.indicators.includes(d.id)));

  let level: EscalationLevel = "watch";

  // C1. Taken from one unread headline (low confidence) a critical-tier word is alerted at once as Elevated, and
  // becomes Critical as soon as the article is read or a second outlet reports it.
  for (const d of present("critical")) {
    const firm = live.some((r) => r.indicators.includes(d.id) && r.confidence !== "low") || sourcesFor(d.id).size >= 2;
    if (firm) {
      level = "critical";
      criteriaMet.push(`${d.label} reported (${plural(sourcesFor(d.id).size, "source")}) — a critical-tier indicator.`);
    } else {
      if (level !== "critical") level = "elevated";
      criteriaMet.push(`${d.label} reported in one headline not yet read in full — alerted now, Critical once the article is read or a second source reports it.`);
    }
  }

  // C2
  const maxFatalities = Math.max(0, ...live.map((r) => r.fatalities ?? 0));
  if (maxFatalities >= t.criticalDeaths) {
    level = "critical";
    criteriaMet.push(`${maxFatalities} deaths reported in a single event (threshold for Critical: ${t.criticalDeaths}).`);
  }

  // C3 / E1
  const posture = present("posture");
  if (posture.length >= t.criticalPostureCount) {
    level = "critical";
    criteriaMet.push(`${posture.length} distinct military-posture indicators (${posture.map((d) => d.label.toLowerCase()).join(", ")}) across ${plural(sources.size, "source")}.`);
  }
  for (const d of posture) {
    if (level !== "critical") level = "elevated";
    criteriaMet.push(`${d.label} reported (${plural(sourcesFor(d.id).size, "source")}).`);
  }

  // E2
  const contextual = present("contextual");
  if (contextual.length > 0) {
    const reasons: string[] = [];
    const contextualSources = new Set(live.filter((r) => r.indicators.some((id) => INDICATOR_BY_ID[id]?.tier === "contextual")).map((r) => r.sourceKey));
    if (contextualSources.size >= t.elevatedSources) reasons.push(`${contextualSources.size} independent sources`);
    if (maxFatalities >= t.elevatedDeaths) reasons.push(`${maxFatalities} deaths reported`);
    if (live.some((r) => r.trajectory === "escalation")) reasons.push("described in the reporting as an escalation");
    const labels = contextual.map((d) => d.label.toLowerCase()).join(", ");
    if (reasons.length > 0) {
      if (level === "watch") level = "elevated";
      criteriaMet.push(`${labels.charAt(0).toUpperCase()}${labels.slice(1)} reported, with ${reasons.join("; ")}.`);
    } else {
      notes.push(`${labels.charAt(0).toUpperCase()}${labels.slice(1)} reported by fewer than ${t.elevatedSources} sources with fewer than ${t.elevatedDeaths} deaths and no escalation framing — below the Elevated threshold.`);
    }
  }

  if (level !== "watch" && sources.size === 1) criteriaMet.push("Reported by one source so far: alerted on first report, and updated as other sources report it.");
  if (level === "watch") notes.push("Coded as a real event but below every Elevated criterion.");
  return { level, criteriaMet, notes };
}

/** The criteria as text, for the coding prompt and for the UI's "how is
 *  this decided" panel. */
export function codebookText(): string {
  const tierTitle: Record<IndicatorTier, string> = {
    critical: "CRITICAL-TIER INDICATORS",
    posture: "MILITARY-POSTURE INDICATORS",
    contextual: "CONTEXTUAL INDICATORS",
  };
  const parts: string[] = [];
  for (const tier of ["critical", "posture", "contextual"] as IndicatorTier[]) {
    parts.push(`${tierTitle[tier]}\n${INDICATORS.filter((i) => i.tier === tier).map((i) => `- ${i.id}: ${i.definition}`).join("\n")}`);
  }
  parts.push(`NOT AN ESCALATION REPORT (reject with the matching reason)\n${EXCLUSIONS.map((e) => `- ${e.id}: ${e.description}`).join("\n")}`);
  return parts.join("\n\n");
}
