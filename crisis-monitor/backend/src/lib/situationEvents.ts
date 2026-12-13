import { priorityFor, type Priority, type TaxonomyCode } from "./incidentTaxonomy";
import { MASTER_BY_CODE, masterOf, subcategoryLabel, type MasterCode } from "./incidentTypes";

/**
 * Humanitarian and political events: what the escalation pipeline reads but does not count as armed conflict.
 *
 * When the coder rejects an article as humanitarian-only, political-only, or unrest without an armed actor, it may
 * also record one non-armed event from it (a displacement wave, an outbreak, a protest crackdown, a government
 * falling). These are kept apart from escalation: they never raise an incident's level or set off an alert. They
 * get their own severity, S1 to S3, from fixed rules on the event's type and the numbers the article states.
 */
export type SituationCategory = "humanitarian" | "political" | "security" | "hazard";

/** Each type's category on the map, and its code in the incident taxonomy (lib/incidentTaxonomy.ts). */
export const SITUATION_TYPES: { id: string; category: SituationCategory; taxonomy: TaxonomyCode; label: string; definition: string }[] = [
  { id: "displacement", category: "humanitarian", taxonomy: "HUM", label: "Displacement", definition: "People newly forced from their homes or crossing a border as refugees, with a figure or a named place." },
  { id: "disease_outbreak", category: "humanitarian", taxonomy: "HEA", label: "Disease outbreak", definition: "A declared, suspected or spreading outbreak (cholera, measles, mpox, Ebola, Marburg, dengue, anthrax and so on) with new cases or deaths reported. Not vaccination campaigns, aid deliveries, funding, preparedness or statements." },
  { id: "health_emergency", category: "humanitarian", taxonomy: "HEA", label: "Health emergency", definition: "A cluster of unexplained illness or deaths, mass poisoning, toxic alcohol or contaminated water making many people ill, with cases or deaths reported. Not response efforts, shortages, strikes or statements." },
  { id: "food_crisis", category: "humanitarian", taxonomy: "HUM", label: "Hunger or famine", definition: "Famine declared, or famine or emergency hunger conditions reported for a named area." },
  { id: "disaster", category: "hazard", taxonomy: "DIS", label: "Flood, drought or disaster", definition: "A flood, landslide, drought, storm, earthquake, wildfire or similar disaster with people killed, affected or displaced, or homes, roads or bridges destroyed." },
  { id: "aid_access", category: "humanitarian", taxonomy: "HUM", label: "Aid blocked or suspended", definition: "Aid operations suspended, convoys blocked or looted, aid workers expelled, or crossings closed to relief." },
  { id: "protest_or_unrest", category: "political", taxonomy: "PRO", label: "Protest or unrest", definition: "Mass protests, marches, riots or strikes with no organised armed group involved. Not arrests or the dispersal of a protest by police or soldiers: that is arrest_or_crackdown." },
  { id: "arrest_or_crackdown", category: "security", taxonomy: "SEC", label: "Arrests or crackdown", definition: "Arrests, detentions, round-ups or raids by police or other state forces, or a protest or gathering dispersed by them (tear gas, beatings, live fire), with no armed group involved: protesters, opposition members, activists, journalists or criminal suspects arrested." },
  { id: "election", category: "political", taxonomy: "POL", label: "Election", definition: "Voting, results, a disputed count, or a candidate barred or arrested, in a national or major regional election." },
  { id: "government_change", category: "political", taxonomy: "POL", label: "Change of government", definition: "A head of state or government resigns, is dismissed or replaced, a cabinet falls, or a transition is announced (not by force: that is a coup)." },
  { id: "rights_restriction", category: "political", taxonomy: "SEC", label: "Crackdown or shutdown", definition: "A media ban, party ban, mass arrest of opponents, or a state of emergency not tied to armed violence." },
  { id: "diplomatic_rupture", category: "political", taxonomy: "POL", label: "Diplomatic rupture or sanctions", definition: "Ambassadors expelled or recalled, relations cut, a border closed, or sanctions imposed." },
  { id: "peace_process", category: "political", taxonomy: "POL", label: "Peace talks or deal", definition: "Peace talks opened or collapsed, or a ceasefire or peace deal signed." },
  { id: "violent_crime", category: "security", taxonomy: "CRI", label: "Violent crime", definition: "A murder, shooting, assault or stabbing, mugging or street robbery, armed robbery, highway robbery, carjacking, gang or cult killing, mob justice or lynching, ritual killing, or a body found, by criminals or unknown attackers rather than an organised armed group." },
  { id: "property_crime", category: "security", taxonomy: "CRI", label: "Burglary, theft or looting", definition: "A burglary or break-in, a theft (vehicles, livestock, cables, fuel, goods), pickpocketing or snatching, or looting of shops, markets, warehouses or aid, by criminals, with a place and a date." },
  { id: "organised_crime", category: "security", taxonomy: "CRI", label: "Trafficking or organised crime", definition: "A seizure or bust of drugs, arms, gold, fuel or wildlife, a trafficking or smuggling ring broken up or found, illegal mining violence, poaching, cattle rustling by criminals." },
  { id: "kidnapping", category: "security", taxonomy: "CRI", label: "Kidnapping or missing persons", definition: "A kidnapping or abduction for ransom or by unknown people, hostages released or rescued, or people reported missing in suspicious circumstances." },
  { id: "maritime", category: "security", taxonomy: "MAR", label: "Maritime incident", definition: "Piracy or armed robbery at sea, a vessel boarded, hijacked or seized, a suspicious vessel, a migrant boat in distress, illegal fishing caught." },
  { id: "border", category: "security", taxonomy: "BOR", label: "Border incident", definition: "A border incursion or shooting by border forces, a border closure or blockade, a refugee or migrant influx, migrants found dead or missing, a mass deportation." },
  { id: "accident", category: "hazard", taxonomy: "ACC", label: "Accident", definition: "A road, rail, air or boat accident (crash, derailment, capsizing, drowning) with people killed, injured or missing." },
  { id: "fire_or_collapse", category: "hazard", taxonomy: "ACC", label: "Fire, explosion or collapse", definition: "A building, bridge, mine or dam collapse, a fire at a market, school, hospital or depot, an industrial, gas, tanker or pipeline explosion, or a stampede or crowd crush." },
  { id: "infrastructure", category: "hazard", taxonomy: "INF", label: "Infrastructure or cyber", definition: "A national or regional blackout, an internet shutdown or major disruption, an undersea cable cut, a cyberattack or ransomware against a public body, bank or utility, sabotage of power, pipeline, rail or telecom infrastructure, a fuel crisis, or an airport or port closed." },
];
export const SITUATION_TYPE_IDS = SITUATION_TYPES.map((t) => t.id);
export const SITUATION_BY_ID = Object.fromEntries(SITUATION_TYPES.map((t) => [t.id, t]));
/** Rejection reasons whose articles may carry a non-armed event. */
export const SITUATION_REASONS = new Set(["humanitarian_only", "diplomatic_or_political_only", "crime_or_unrest_without_armed_actor", "other_incident"]);

export type SituationSeverity = 1 | 2 | 3;

/**
 * S3: 25 or more deaths, 100,000 or more people affected, or a change of government.
 * S2: any deaths, 10,000 or more affected, or a type that matters on its own (unrest, an election, a crackdown,
 *     an outbreak, aid blocked, a diplomatic rupture, a peace deal or talks).
 * S1: anything else.
 */
export function situationSeverity(type: string, deaths: number | null, affected: number | null): SituationSeverity {
  if ((deaths ?? 0) >= 25 || (affected ?? 0) >= 100_000 || type === "government_change") return 3;
  if ((deaths ?? 0) >= 1 || (affected ?? 0) >= 10_000) return 2;
  if (["protest_or_unrest", "arrest_or_crackdown", "election", "rights_restriction", "disease_outbreak", "aid_access", "diplomatic_rupture", "peace_process", "kidnapping", "maritime", "infrastructure"].includes(type)) return 2;
  return 1;
}

export function situationPromptText(): string {
  return SITUATION_TYPES.map((t) => `- ${t.id} (${t.category}): ${t.definition}`).join("\n");
}

export interface SituationRow {
  id: string;
  articleId: string;
  url: string;
  domain: string;
  title: string;
  type: string;
  category: SituationCategory;
  severity: SituationSeverity;
  countryCode: string;
  countryName: string;
  place: string | null;
  lat: number;
  lon: number;
  precision: string;
  eventDate: string;
  deaths: number | null;
  affected: number | null;
  summary: string;
  quote: string;
  confidence: string;
  taxonomy?: TaxonomyCode | null;
  incidentType?: string | null;
  /** Moved or edited by an analyst (13 Dec 2026). */
  manual?: boolean;
  masterCategory?: MasterCode | null;
}

export interface SituationEvent {
  id: string;
  type: string;
  typeLabel: string;
  category: SituationCategory;
  severity: SituationSeverity;
  /** Taxonomy category code and its colour-coded label; priority P1-P4 (lib/incidentTaxonomy.ts). */
  taxonomy: TaxonomyCode | null;
  /** Incident type within NSAG, State Security Forces or Criminal (lib/incidentTypes.ts), or null. */
  incidentType: string | null;
  incidentTypeLabel: string | null;
  /** Master taxonomy primary category (lib/incidentTypes.ts) and its label; null for humanitarian events. */
  masterCategory: MasterCode | null;
  masterLabel: string | null;
  priority: Priority;
  countryCode: string;
  countryName: string;
  place: string | null;
  lat: number;
  lon: number;
  precision: string;
  firstDate: string;
  lastDate: string;
  deaths: number | null;
  affected: number | null;
  summary: string;
  quote: string;
  /** Different outlets reporting it. Telegram counts as one. */
  outlets: number;
  confidence: "confirmed" | "single source";
  sources: { title: string; url: string; domain: string; date: string }[];
  /** The stored rows folded into this event, for editing it as one (13 Dec 2026). */
  ids: string[];
  /** Moved or edited by an analyst. */
  movedByAnalyst: boolean;
}

const dayMs = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
// Unnamed places are told apart to about 5 km (not 1°, about 110 km, which folded different towns into one event).
const placeKey = (r: SituationRow) => (r.place ?? "").toLowerCase().replace(/[^a-z؀-ۿ]+/g, "") || `@${(Math.round(r.lat * 20) / 20).toFixed(2)},${(Math.round(r.lon * 20) / 20).toFixed(2)}`;

const COARSE = new Set(["region", "admin1", "country", "province", "state"]);
const km = (a: SituationRow, b: SituationRow) =>
  Math.hypot((a.lat - b.lat) * 110.6, (a.lon - b.lon) * 111.3 * Math.cos((a.lat * Math.PI) / 180));
/** Same place: the same name or point, or (13 Dec 2026) one of the two located only to its state or region and the
 *  other within 250 km of it — "El Geneina" and "West Darfur" are one curfew, not two. */
const samePlace = (a: SituationRow, b: SituationRow) =>
  placeKey(a) === placeKey(b) || ((COARSE.has(a.precision) || COARSE.has(b.precision)) && km(a, b) <= 250);
const sameKind = (a: SituationRow, b: SituationRow) => a.type === b.type || (!!a.incidentType && a.incidentType === b.incidentType);

/** Folds reports of the same event (same type, country and place, within three days) into one, with its sources. */
export function groupSituationRows(rows: SituationRow[]): SituationEvent[] {
  const sorted = [...rows].sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  const groups: SituationRow[][] = [];
  for (const r of sorted) {
    const g = groups.find((g) => {
      const last = g[g.length - 1];
      return last.countryCode === r.countryCode && sameKind(last, r) && g.some((x) => samePlace(x, r)) && dayMs(r.eventDate) - dayMs(last.eventDate) <= 3 * 86_400_000;
    });
    if (g) g.push(r);
    else groups.push([r]);
  }
  return groups
    .map((g) => {
      const lead = [...g].sort((a, b) => b.severity - a.severity || (b.confidence === "high" ? 1 : 0) - (a.confidence === "high" ? 1 : 0))[0];
      // The pin goes where the most precisely located report puts it.
      const at = [...g].sort((a, b) => Number(!b.manual) - Number(!a.manual) || Number(COARSE.has(a.precision)) - Number(COARSE.has(b.precision)))[0];
      const outlets = new Set(g.map((r) => r.domain.toLowerCase())).size;
      const max = (f: (r: SituationRow) => number | null) => {
        const v = g.map(f).filter((x): x is number => x !== null);
        return v.length ? Math.max(...v) : null;
      };
      const deaths = max((r) => r.deaths);
      const affected = max((r) => r.affected);
      const seen = new Set<string>();
      return {
        id: lead.id,
        type: lead.type,
        typeLabel: SITUATION_BY_ID[lead.type]?.label ?? lead.type,
        category: lead.category,
        severity: situationSeverity(lead.type, deaths, affected),
        taxonomy: lead.taxonomy ?? SITUATION_BY_ID[lead.type]?.taxonomy ?? null,
        incidentType: lead.incidentType ?? null,
        incidentTypeLabel: subcategoryLabel(lead.incidentType),
        ...(() => {
          const m = lead.masterCategory ?? masterOf(lead.taxonomy ?? SITUATION_BY_ID[lead.type]?.taxonomy ?? null, lead.incidentType ?? null);
          return { masterCategory: m, masterLabel: m ? MASTER_BY_CODE[m].label : null };
        })(),
        priority: priorityFor(lead.taxonomy ?? SITUATION_BY_ID[lead.type]?.taxonomy ?? null, deaths, affected, { confidence: lead.confidence, text: lead.summary }),
        countryCode: lead.countryCode,
        countryName: lead.countryName,
        place: at.place ?? lead.place,
        lat: at.lat,
        lon: at.lon,
        precision: at.precision,
        firstDate: g[0].eventDate,
        lastDate: g[g.length - 1].eventDate,
        deaths,
        affected,
        summary: lead.summary,
        quote: lead.quote,
        outlets,
        confidence: outlets >= 2 && g.some((r) => r.confidence !== "low") ? ("confirmed" as const) : ("single source" as const),
        sources: g
          .filter((r) => (seen.has(r.url) ? false : (seen.add(r.url), true)))
          .map((r) => ({ title: r.title, url: r.url, domain: r.domain, date: r.eventDate })),
        ids: g.map((r) => r.id),
        movedByAnalyst: g.some((r) => !!r.manual),
      };
    })
    .sort((a, b) => b.severity - a.severity || b.lastDate.localeCompare(a.lastDate));
}
