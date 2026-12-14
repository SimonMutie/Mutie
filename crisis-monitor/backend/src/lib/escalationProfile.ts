import { z } from "zod";
import { decideLevel, DEFAULT_THRESHOLDS, type Confidence, type EscalationLevel, type IndicatorId, type LevelThresholds, type Trajectory } from "./escalationCodebook";
import { involvesAidWorkers, isAbduction } from "./aidWorkers";

/**
 * What escalation means for one client (14 Dec 2026). Each client can set:
 *  - areas: the countries and drawn circles it cares about (empty = everywhere); incidents elsewhere stay pins;
 *  - categories: which of the nine categories can escalate;
 *  - thresholds: its own death tolls and source counts;
 *  - always-flag topics: abductions, aid workers, and its own words (staff names, sites, convoys, routes);
 *  - its own criteria: named rules ("Any protest in Bamako", "Any incident on the Bangui–Damara road") with a level
 *    and a sound.
 * The default profile is the platform's own rules, so a client with no profile sees exactly what everyone saw before.
 */

export const MASTER_CODES = ["NSAG", "STF", "CRM", "ICV", "POL", "PRO", "HLT", "ACC", "NAT"] as const;
export const SOUNDS = ["standard", "aid", "siren", "bell", "pulse"] as const;
export type AlertSound = (typeof SOUNDS)[number];

const circle = z.object({ name: z.string().max(120), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), radiusKm: z.number().positive().max(2000) });
const criterion = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(120),
  level: z.enum(["elevated", "critical"]),
  sound: z.enum(SOUNDS).default("standard"),
  categories: z.array(z.enum(MASTER_CODES)).max(9).default([]),
  subcategories: z.array(z.string().max(12)).max(60).default([]),
  keywords: z.array(z.string().min(2).max(80)).max(60).default([]),
  countries: z.array(z.string().length(2)).max(60).default([]),
  areas: z.array(circle).max(30).default([]),
  minDeaths: z.number().int().min(0).max(100_000).default(0),
  minSources: z.number().int().min(1).max(50).default(1),
  enabled: z.boolean().default(true),
});
export const profileSchema = z.object({
  areas: z.object({ countries: z.array(z.string().length(2)).max(80).default([]), circles: z.array(circle).max(50).default([]) }).default({ countries: [], circles: [] }),
  categories: z.array(z.enum(MASTER_CODES)).max(9).default(["NSAG", "STF", "ICV", "POL"]),
  /** Crime escalates once deadly (at the Elevated death toll), as on the platform. */
  deadlyCrime: z.boolean().default(true),
  thresholds: z
    .object({
      criticalDeaths: z.number().int().min(1).max(10_000).default(DEFAULT_THRESHOLDS.criticalDeaths),
      elevatedDeaths: z.number().int().min(1).max(10_000).default(DEFAULT_THRESHOLDS.elevatedDeaths),
      elevatedSources: z.number().int().min(1).max(20).default(DEFAULT_THRESHOLDS.elevatedSources),
      criticalPostureCount: z.number().int().min(1).max(11).default(DEFAULT_THRESHOLDS.criticalPostureCount),
    })
    .default({}),
  alwaysFlag: z
    .object({
      abductions: z.boolean().default(true),
      aidWorkers: z.boolean().default(true),
      /** The client's own words: staff names, offices, sites, convoys, routes. Any match is flagged with the aid sound. */
      keywords: z.array(z.string().min(2).max(80)).max(200).default([]),
      keywordLevel: z.enum(["elevated", "critical"]).default("elevated"),
    })
    .default({}),
  criteria: z.array(criterion).max(50).default([]),
});
export type EscalationProfile = z.infer<typeof profileSchema>;
export type ProfileCriterion = z.infer<typeof criterion>;
export const DEFAULT_PROFILE: EscalationProfile = profileSchema.parse({});

/** One report of an incident (or the single report of a non-armed event), as the evaluator reads it. */
export interface ProfileReport {
  sourceKey: string;
  indicators: IndicatorId[];
  fatalities: number | null;
  trajectory: Trajectory;
  confidence: Confidence;
  masterCategory: string | null;
  incidentType: string | null;
  text: string;
}
export interface ProfileSubject {
  countryCode: string;
  lat: number;
  lon: number;
  reports: ProfileReport[];
}
export interface ProfileDecision {
  level: EscalationLevel;
  criteriaMet: string[];
  notes: string[];
  sound: AlertSound;
  aidWorkers: boolean;
  abduction: boolean;
  /** The names of the client's own criteria that matched. */
  matched: string[];
  inArea: boolean;
}

const RANK: Record<EscalationLevel, number> = { none: 0, watch: 1, elevated: 2, critical: 3 };
const kmBetween = (a: { lat: number; lon: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 110.6, (a.lon - b.lng) * 111.3 * Math.cos((a.lat * Math.PI) / 180));
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const hasWord = (text: string, word: string) => {
  const w = norm(word).trim();
  return !!w && new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(norm(text));
};

export function inAreas(subject: { countryCode: string; lat: number; lon: number }, countries: string[], circles: z.infer<typeof circle>[]): boolean {
  if (!countries.length && !circles.length) return true;
  if (countries.includes(subject.countryCode)) return true;
  return circles.some((c) => Number.isFinite(subject.lat) && kmBetween(subject, c) <= c.radiusKm);
}

/** The level an incident has for a client, by its profile. */
export function evaluateProfile(profile: EscalationProfile, subject: ProfileSubject): ProfileDecision {
  const t: LevelThresholds = profile.thresholds;
  const live = subject.reports.filter((r) => r.trajectory !== "de-escalation");
  const text = live.map((r) => r.text).join("\n");
  const sources = new Set(live.map((r) => r.sourceKey)).size;
  const deaths = Math.max(0, ...live.map((r) => r.fatalities ?? 0));
  const inArea = inAreas(subject, profile.areas.countries, profile.areas.circles);
  const aidWorkers = live.some((r) => involvesAidWorkers(r.text));
  const abduction = live.some((r) => isAbduction(r.incidentType, r.text));

  // The client's own criteria first: they apply in their own places, whatever the profile's areas.
  const matched: ProfileCriterion[] = [];
  for (const c of profile.criteria) {
    if (!c.enabled) continue;
    if ((c.countries.length || c.areas.length) && !inAreas(subject, c.countries, c.areas)) continue;
    if (c.categories.length && !live.some((r) => r.masterCategory && (c.categories as string[]).includes(r.masterCategory))) continue;
    if (c.subcategories.length && !live.some((r) => r.incidentType && c.subcategories.includes(r.incidentType))) continue;
    if (c.keywords.length && !c.keywords.some((k) => hasWord(text, k))) continue;
    if (deaths < c.minDeaths || sources < c.minSources) continue;
    if (!live.length) continue;
    matched.push(c);
  }
  const keywordHits = profile.alwaysFlag.keywords.filter((k) => hasWord(text, k));

  const notes: string[] = [];
  let decision: { level: EscalationLevel; criteriaMet: string[]; notes: string[] } = { level: live.length ? "watch" : "none", criteriaMet: [], notes: [] };
  if (inArea) {
    const counts = (r: ProfileReport) =>
      !r.masterCategory || (profile.categories as string[]).includes(r.masterCategory) || (profile.deadlyCrime && r.masterCategory === "CRM" && deaths >= t.elevatedDeaths);
    const counted = live.filter(counts);
    decision = decideLevel(
      counted.map((r) => ({ sourceKey: r.sourceKey, indicators: r.indicators, fatalities: r.fatalities, trajectory: r.trajectory, confidence: r.confidence })),
      t
    );
    // Categories without conflict indicators (a protest, a crash, a flood): escalate on their toll and reporting.
    const plain = counted.filter((r) => !r.indicators.length && r.masterCategory && !["NSAG", "STF", "ICV", "POL"].includes(r.masterCategory));
    if (plain.length) {
      const d = Math.max(0, ...plain.map((r) => r.fatalities ?? 0));
      const s = new Set(plain.map((r) => r.sourceKey)).size;
      if (d >= t.criticalDeaths) decision = { ...decision, level: "critical", criteriaMet: [...decision.criteriaMet, `${d} deaths reported (your Critical threshold: ${t.criticalDeaths}).`] };
      else if ((d >= t.elevatedDeaths || s >= t.elevatedSources) && RANK[decision.level] < RANK.elevated)
        decision = { ...decision, level: "elevated", criteriaMet: [...decision.criteriaMet, d >= t.elevatedDeaths ? `${d} deaths reported (your Elevated threshold: ${t.elevatedDeaths}).` : `${s} sources report it (your threshold: ${t.elevatedSources}).`] };
    }
    // A real event is on the map at Watch, even when nothing escalates it.
    if (decision.level === "none" && live.length) decision = { ...decision, level: "watch" };
  } else {
    notes.push("Outside your areas: shown on the map, not alerted.");
  }

  let level = decision.level;
  const criteriaMet = [...decision.criteriaMet];
  let sound: AlertSound = level === "critical" ? "siren" : "standard";
  const raise = (to: EscalationLevel, why: string, s?: AlertSound) => {
    if (RANK[to] > RANK[level]) level = to;
    criteriaMet.push(why);
    if (s && s !== "standard") sound = s;
  };
  if (inArea && profile.alwaysFlag.abductions && abduction) raise("elevated", "An abduction reported — always flagged.");
  if (inArea && profile.alwaysFlag.aidWorkers && aidWorkers) raise("elevated", "Humanitarian or NGO staff, premises or convoys involved — always flagged.", "aid");
  if (keywordHits.length) raise(profile.alwaysFlag.keywordLevel, `Mentions ${keywordHits.map((k) => `"${k}"`).join(", ")} — on your always-flag list.`, "aid");
  for (const c of matched) raise(c.level, `Your criterion "${c.name}".`, c.sound === "standard" ? undefined : c.sound);
  if (sound === "standard" && level === "critical") sound = "siren";
  return { level, criteriaMet, notes: [...decision.notes, ...notes], sound, aidWorkers, abduction, matched: matched.map((c) => c.name), inArea };
}

/** A stored profile read back, with anything missing filled from the defaults (a bad one falls back to them). */
export function readProfile(json: string | null | undefined): EscalationProfile {
  if (!json) return DEFAULT_PROFILE;
  try {
    const r = profileSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}
