/**
 * The kinds of security incident AfrIntel's maps and reports colour by, and a classifier that sorts any incident
 * into one: from the platform's own incident fields (tactic, sector, details), the review collector's categories,
 * or the Lens's escalation indicators. One palette everywhere, so a map, its legend and the report's charts agree.
 */

export type IncidentClass =
  | "armed_conflict"
  | "air_strike"
  | "terrorism"
  | "attack_civilians"
  | "intercommunal"
  | "crime"
  | "kidnapping"
  | "unrest"
  | "security_ops"
  | "humanitarian"
  | "other";

export const CLASS_INFO: Record<IncidentClass, { label: string; short: string; color: string }> = {
  armed_conflict: { label: "Armed clash / fighting", short: "Armed clash", color: "#c62828" },
  air_strike: { label: "Air / drone strike, shelling", short: "Air/drone strike", color: "#6a1b9a" },
  terrorism: { label: "Terrorism / IED", short: "Terrorism/IED", color: "#212121" },
  attack_civilians: { label: "Attack on civilians", short: "Attack on civilians", color: "#ad1457" },
  intercommunal: { label: "Intercommunal violence", short: "Intercommunal", color: "#e65100" },
  crime: { label: "Crime / banditry", short: "Crime", color: "#1565c0" },
  kidnapping: { label: "Kidnapping / abduction", short: "Kidnapping", color: "#00838f" },
  unrest: { label: "Protest / civil unrest", short: "Unrest", color: "#f9a825" },
  security_ops: { label: "Security operation / arrests", short: "Security op", color: "#2e7d32" },
  humanitarian: { label: "Humanitarian / infrastructure", short: "Humanitarian", color: "#6d4c41" },
  other: { label: "Other security incident", short: "Other", color: "#78909c" },
};
export const CLASS_ORDER = Object.keys(CLASS_INFO) as IncidentClass[];

/** Review-collector category ids and Lens escalation indicator ids, mapped to a class. */
const BY_ID: Record<string, IncidentClass> = {
  armed_clash: "armed_conflict", territorial_change: "armed_conflict", major_territorial_change: "armed_conflict", offensive_or_advance: "armed_conflict",
  heavy_weapons: "air_strike", siege_or_blockade: "armed_conflict", armed_opposition: "armed_conflict", ceasefire_violation: "armed_conflict", ceasefire_collapse: "armed_conflict",
  interstate_hostilities: "armed_conflict", mobilisation_or_reinforcement: "armed_conflict", coup_or_mutiny: "armed_conflict", attack_on_security_forces: "armed_conflict",
  airstrike: "air_strike", drone_strike: "air_strike", shelling: "air_strike", air_or_drone_strike: "air_strike",
  explosive_ied: "terrorism", suicide_attack: "terrorism", terrorist_attack: "terrorism", major_terror_attack: "terrorism", ied_or_bombing: "terrorism",
  attack_on_civilians: "attack_civilians", mass_killing: "attack_civilians", mass_atrocity: "attack_civilians", sexual_violence: "attack_civilians",
  intercommunal_violence: "intercommunal", cattle_raid: "intercommunal",
  banditry: "crime", homicide: "crime", armed_robbery: "crime", looting: "crime", arson: "crime", maritime: "crime",
  kidnapping: "kidnapping",
  protest_peaceful: "unrest", riot: "unrest", protest_repression: "unrest", political_violence: "unrest",
  arrest_operation: "security_ops", security_force_shooting: "security_ops", emergency_measures: "security_ops",
  attack_on_infrastructure: "humanitarian", attack_on_health: "humanitarian", attack_on_education: "humanitarian", attack_on_aid: "humanitarian",
  humanitarian_access: "humanitarian", forced_displacement: "humanitarian", mass_displacement: "humanitarian", landmine_uxo: "terrorism",
};

/** When an incident carries several ids, the most specific kind wins. */
const PRECEDENCE: IncidentClass[] = ["terrorism", "air_strike", "kidnapping", "attack_civilians", "humanitarian", "intercommunal", "unrest", "security_ops", "crime", "armed_conflict", "other"];

/** Ordered: the first rule that matches wins, so the more specific kinds come first. */
const RULES: [IncidentClass, RegExp][] = [
  ["terrorism", /terror|\bied\b|bomb|explosi|suicide|al[- ]?shabaab|boko haram|iswap|\bjnim\b|islamic state|\bisis\b|\bisil\b|da'?esh|\badf\b|landmine|\buxo\b/],
  ["air_strike", /air ?strike|air raid|drone|\buav\b|shell|artiller|rocket|missile|mortar|bombard|warplane|aerial/],
  ["kidnapping", /kidnap|abduct|hostage|ransom/],
  ["humanitarian", /hospital|clinic|health (?:facility|worker|centre|center)|school|\baid (?:worker|convoy|compound|agency)|humanitarian|\bngo\b|\bunhcr\b|\bwfp\b|unicef|water (?:point|station)|infrastructure|power (?:station|plant)|displace|evict|access (?:denied|constraint|obstruct)/],
  ["attack_civilians", /massacre|attack on civilians|civilians? (?:killed|attacked|targeted)|villagers? (?:killed|attacked)|sexual violence|rape|atrocit|execution|summary killing/],
  ["intercommunal", /intercommunal|inter-communal|ethnic|tribal|clan|cattle|livestock raid|herder|pastoralist|farmer-herder|communal clash/],
  ["unrest", /protest|demonstrat|riot|rally|strike action|march(?:ers)?\b|unrest|tear ?gas|political violence|assassinat/],
  ["security_ops", /arrest|detain|raid by (?:police|security)|police operation|security operation|crackdown|curfew|police (?:shot|killed|shooting)|security forces (?:shot|killed)|extrajudicial/],
  ["crime", /crime|criminal|bandit|robber|murder|homicide|stab|theft|loot|carjack|highway|arson|gang|piracy|pirate|smuggl|poach/],
  ["armed_conflict", /clash|fighting|battle|armed|offensive|attack|ambush|militia|rebel|insurg|troops|army|military|\brsf\b|\bsaf\b|gunmen|gunfire|shooting|frontline|front line|siege|captur|seize/],
];

/** Sorts an incident into a class from whatever it carries: category or indicator ids first, then its words. */
export function classify(input: { ids?: (string | null | undefined)[]; text?: (string | null | undefined)[] }): IncidentClass {
  const hits = new Set<IncidentClass>();
  for (const id of input.ids ?? []) {
    const k = (id ?? "").toLowerCase().trim().replace(/[\s/-]+/g, "_");
    if (k && BY_ID[k]) hits.add(BY_ID[k]);
  }
  if (hits.size) return PRECEDENCE.find((c) => hits.has(c))!;
  const text = (input.text ?? []).filter(Boolean).join(" ").toLowerCase();
  for (const [cls, re] of RULES) if (re.test(text)) return cls;
  return "other";
}
