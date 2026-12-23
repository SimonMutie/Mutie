/**
 * Geography for the escalation pipeline: which country a point is really in,
 * which country a name really refers to, and where a named place really is.
 *
 * Everything here exists to replace two things that produced wrong map
 * placements and wrong country attributions:
 *
 *   1. Substring matching on country names (`place_name LIKE '%Mali%'`
 *      matches "Somalia" and "Somaliland"; "Niger" matches "Nigeria";
 *      "Sudan" matches "South Sudan"; "Guinea" matches three countries).
 *      resolveCountryCode() below is exact-match only, on a normalised name
 *      or a listed alias.
 *
 *   2. Trusting GDELT's own lat/lon. Coordinates in this pipeline come only
 *      from a place the article itself names, resolved through
 *      resolvePlace(), and any coordinate that did not come from a curated
 *      or GeoNames entry is checked against the real border of the country
 *      the article says the event is in (isInOrNearCountry) before it is
 *      used. A point in Riyadh cannot be accepted for an event in Yemen, and
 *      a point in Djibouti cannot be accepted for an event in Tigray.
 */

import shapesJson from "../data/africaShapes.json";
import placesJson from "../data/africaPlaces.json";
import globalShapesJson from "../data/globalShapes.json";
import globalPlacesJson from "../data/globalPlaces.json";
import { CONFLICT_GAZETTEER, type GazetteerPlace } from "./conflictGazetteer";
import { GLOBAL_COUNTRIES, GLOBAL_CODES } from "./globalCoverage";

type Ring = [number, number][]; // [lon, lat]
/** Borders: Africa and the Middle East, then the rest of the world (lib/globalCoverage.ts, Dec 2026). */
const SHAPES = { ...(globalShapesJson as unknown as Record<string, Ring[]>), ...(shapesJson as unknown as Record<string, Ring[]>) };
/** [name, ISO2, lat, lon, population] — GeoNames cities1000: Africa and the Middle East, then the rest of the world
 *  (denser where the conflict is: see scripts/buildGlobalGeo.mjs). */
const GEONAMES_PLACES = [...(placesJson as unknown as [string, string, number, number, number][]), ...(globalPlacesJson as unknown as [string, string, number, number, number][])];

export interface CountryInfo {
  name: string;
  /** Other names this country goes by in English/French/Portuguese/Arabic-
   *  transliterated press, plus sub-state entities that are internationally
   *  part of it (Somaliland, Puntland -> Somalia). Exact-match only. */
  aliases: string[];
}

/** The app's 54 countries plus Western Sahara (drawn separately by Natural
 *  Earth and reported on separately, so an event there is not silently
 *  folded into Morocco). */
export const AFRICA_GEO_COUNTRIES: Record<string, CountryInfo> = {
  DZ: { name: "Algeria", aliases: ["algerie"] },
  AO: { name: "Angola", aliases: [] },
  BJ: { name: "Benin", aliases: ["republic of benin"] },
  BW: { name: "Botswana", aliases: [] },
  BF: { name: "Burkina Faso", aliases: ["burkina"] },
  BI: { name: "Burundi", aliases: [] },
  CM: { name: "Cameroon", aliases: ["cameroun"] },
  CV: { name: "Cabo Verde", aliases: ["cape verde"] },
  CF: { name: "Central African Republic", aliases: ["car", "centrafrique", "republique centrafricaine", "central african rep"] },
  TD: { name: "Chad", aliases: ["tchad"] },
  KM: { name: "Comoros", aliases: ["comores"] },
  CG: { name: "Republic of the Congo", aliases: ["congo (rep.)", "congo rep", "congo-brazzaville", "congo brazzaville", "congo republic", "republic of congo"] },
  CD: {
    name: "Democratic Republic of the Congo",
    aliases: ["congo (drc)", "drc", "dr congo", "d.r. congo", "dem. rep. congo", "dem rep congo", "congo-kinshasa", "congo kinshasa", "rdc", "rd congo", "democratic republic of congo", "republique democratique du congo"],
  },
  CI: { name: "Côte d'Ivoire", aliases: ["cote d ivoire", "cote divoire", "ivory coast"] },
  DJ: { name: "Djibouti", aliases: [] },
  EG: { name: "Egypt", aliases: ["egypte"] },
  GQ: { name: "Equatorial Guinea", aliases: ["guinee equatoriale", "eq. guinea", "eq guinea"] },
  ER: { name: "Eritrea", aliases: ["erythree"] },
  SZ: { name: "Eswatini", aliases: ["swaziland"] },
  ET: { name: "Ethiopia", aliases: ["ethiopie"] },
  GA: { name: "Gabon", aliases: [] },
  GM: { name: "Gambia", aliases: ["the gambia", "gambie"] },
  GH: { name: "Ghana", aliases: [] },
  GN: { name: "Guinea", aliases: ["guinee", "guinea-conakry", "guinea conakry", "guinee conakry"] },
  GW: { name: "Guinea-Bissau", aliases: ["guinea bissau", "guine-bissau", "guine bissau", "guinee-bissau", "guinee bissau"] },
  KE: { name: "Kenya", aliases: [] },
  LS: { name: "Lesotho", aliases: [] },
  LR: { name: "Liberia", aliases: [] },
  LY: { name: "Libya", aliases: ["libye"] },
  MG: { name: "Madagascar", aliases: [] },
  MW: { name: "Malawi", aliases: [] },
  ML: { name: "Mali", aliases: [] },
  MR: { name: "Mauritania", aliases: ["mauritanie"] },
  MU: { name: "Mauritius", aliases: ["maurice"] },
  MA: { name: "Morocco", aliases: ["maroc"] },
  MZ: { name: "Mozambique", aliases: ["mocambique"] },
  NA: { name: "Namibia", aliases: ["namibie"] },
  NE: { name: "Niger", aliases: ["republic of niger", "niger republic"] },
  NG: { name: "Nigeria", aliases: [] },
  RW: { name: "Rwanda", aliases: [] },
  ST: { name: "São Tomé and Príncipe", aliases: ["sao tome", "sao tome and principe", "sao tome e principe"] },
  SN: { name: "Senegal", aliases: [] },
  SC: { name: "Seychelles", aliases: [] },
  SL: { name: "Sierra Leone", aliases: [] },
  SO: { name: "Somalia", aliases: ["somaliland", "puntland", "somalie"] },
  ZA: { name: "South Africa", aliases: ["afrique du sud", "rsa"] },
  SS: { name: "South Sudan", aliases: ["soudan du sud", "s. sudan", "s sudan"] },
  SD: { name: "Sudan", aliases: ["soudan", "the sudan"] },
  TZ: { name: "Tanzania", aliases: ["tanzanie"] },
  TG: { name: "Togo", aliases: [] },
  TN: { name: "Tunisia", aliases: ["tunisie"] },
  UG: { name: "Uganda", aliases: ["ouganda"] },
  ZM: { name: "Zambia", aliases: ["zambie"] },
  ZW: { name: "Zimbabwe", aliases: [] },
  EH: { name: "Western Sahara", aliases: ["sahara occidental", "w. sahara", "sahrawi arab democratic republic"] },
  // The Middle East, the only region outside Africa the platform covers.
  SY: { name: "Syria", aliases: ["syrian arab republic", "syrie"] },
  IQ: { name: "Iraq", aliases: ["irak"] },
  IR: { name: "Iran", aliases: ["islamic republic of iran"] },
  IL: { name: "Israel", aliases: [] },
  PS: { name: "Palestine", aliases: ["palestinian territories", "occupied palestinian territories", "state of palestine", "gaza strip", "gaza", "west bank", "occupied west bank"] },
  LB: { name: "Lebanon", aliases: ["liban"] },
  JO: { name: "Jordan", aliases: ["hashemite kingdom of jordan"] },
  YE: { name: "Yemen", aliases: ["yemen republic"] },
  SA: { name: "Saudi Arabia", aliases: ["ksa", "saudi", "kingdom of saudi arabia"] },
  OM: { name: "Oman", aliases: [] },
  AE: { name: "United Arab Emirates", aliases: ["uae", "emirates"] },
  KW: { name: "Kuwait", aliases: [] },
  QA: { name: "Qatar", aliases: [] },
  BH: { name: "Bahrain", aliases: [] },
  TR: { name: "Turkey", aliases: ["turkiye"] },
};

/** The Middle East codes in AFRICA_GEO_COUNTRIES — everything there that is not African. */
export const MIDDLE_EAST_CODES = new Set(["SY", "IQ", "IR", "IL", "PS", "LB", "JO", "YE", "SA", "OM", "AE", "KW", "QA", "BH", "TR"]);

/** Names of global countries that are also everyday words or other places ("New Jersey", the US state of Georgia):
 *  kept off the text-mention lists so a story is never placed there on that word alone. */
const AMBIGUOUS_GLOBAL_NAMES = new Set(["jersey", "guernsey", "georgia", "man", "isle of man", "chile", "panama", "china", "turkey", "jordan", "victoria"]);

/** Africa and the Middle East only (the registry before the rest of the world joined): for continent-wide maps and views. */
export const HOME_CODES: string[] = Object.keys(AFRICA_GEO_COUNTRIES);

// The rest of the world (lib/globalCoverage.ts): every country outside Africa and the Middle East, added after them so
// an African or Middle East name always keeps its own country.
for (const [code, g] of Object.entries(GLOBAL_COUNTRIES)) {
  if (!AFRICA_GEO_COUNTRIES[code]) AFRICA_GEO_COUNTRIES[code] = { name: g.name, aliases: g.aliases };
}

/** Approximate geographic centroids — the last-resort marker position, used
 *  only when reporting names no place more specific than the country, and
 *  always labelled as country-level in the output. */
export const AFRICA_CENTROIDS: Record<string, [number, number]> = {
  DZ: [28.0, 1.6], AO: [-11.2, 17.9], BJ: [9.3, 2.3], BW: [-22.3, 24.7], BF: [12.2, -1.6], BI: [-3.4, 29.9],
  CM: [7.4, 12.3], CV: [16.0, -24.0], CF: [6.6, 20.9], TD: [15.5, 18.7], KM: [-11.6, 43.3],
  CG: [-0.2, 15.8], CD: [-2.9, 23.6], CI: [7.5, -5.5], DJ: [11.6, 42.6], EG: [26.8, 30.8],
  GQ: [1.6, 10.5], ER: [15.2, 39.8], SZ: [-26.5, 31.5], ET: [9.1, 40.5], GA: [-0.6, 11.6], GM: [13.4, -15.3],
  GH: [7.9, -1.0], GN: [10.6, -10.9], GW: [12.0, -15.2], KE: [1.0, 38.0], LS: [-29.6, 28.2], LR: [6.4, -9.4],
  LY: [26.3, 17.2], MG: [-18.9, 46.9], MW: [-13.5, 34.3], ML: [17.0, -4.0], MR: [20.3, -10.3], MU: [-20.3, 57.6],
  MA: [31.8, -7.1], MZ: [-18.7, 35.5], NA: [-22.0, 17.1], NE: [17.6, 8.1], NG: [9.1, 8.7], RW: [-1.9, 29.9],
  ST: [0.2, 6.6], SN: [14.5, -14.5], SC: [-4.7, 55.5], SL: [8.5, -11.8], SO: [5.2, 46.2],
  ZA: [-30.6, 22.9], SS: [7.9, 30.0], SD: [15.5, 30.2], TZ: [-6.4, 34.9], TG: [8.6, 0.8], TN: [34.0, 9.5],
  UG: [1.4, 32.3], ZM: [-13.1, 27.8], ZW: [-19.0, 29.8], EH: [24.6, -13.0],
  SY: [35.0, 38.5], IQ: [33.0, 43.7], IR: [32.4, 53.7], IL: [31.5, 34.9], PS: [31.9, 35.2], LB: [33.9, 35.9], JO: [31.2, 36.5],
  YE: [15.6, 47.6], SA: [24.0, 45.0], OM: [21.0, 57.0], AE: [24.3, 54.3], KW: [29.3, 47.6], QA: [25.3, 51.2], BH: [26.0, 50.55], TR: [39.0, 35.2],
  ...Object.fromEntries(Object.entries(GLOBAL_COUNTRIES).map(([code, g]) => [code, g.latlng] as [string, [number, number]])),
};

/** Lowercase, strip diacritics/apostrophes/punctuation, collapse whitespace.
 *  "Côte d'Ivoire" -> "cote d ivoire"; "Mek'ele" -> "mekele"; "N'Djamena" ->
 *  "n djamena". */
export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[‘’ʼ`´']/g, "")
    .replace(/[^a-z0-9()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A looser key for matching transliteration variants of the same place
 *  WITHIN one country: doubled letters collapsed, Arabic article prefixes
 *  dropped, common suffix words removed. "Mekelle"/"Mek'ele" -> "mekele";
 *  "El Fasher"/"Al-Fashir" -> "fasher"/"fashir" (vowel variants are covered
 *  by aliases, not guessed here). Never used across countries. */
export function looseKey(s: string): string {
  return normalizeName(s)
    .replace(/[()]/g, " ")
    .replace(/\b(?:city|town|village|district|county|province|state|region|locality|prefecture|woreda|zone|area|camp)\b/g, " ")
    .replace(/^(?:al|el|ad|ed|an|en|ar|er|as|es|at|et|az|ez)\s+/, "")
    .replace(/\s+/g, "")
    .replace(/(.)\1+/g, "$1");
}

const COUNTRY_NAME_TO_CODE: Map<string, string> = (() => {
  const m = new Map<string, string>();
  const set = (k: string, code: string) => { if (k && !m.has(k)) m.set(k, code); };
  for (const [code, info] of Object.entries(AFRICA_GEO_COUNTRIES)) {
    set(normalizeName(info.name), code);
    set(code.toLowerCase(), code);
    for (const a of info.aliases) set(normalizeName(a), code);
  }
  return m;
})();

/** Exact-match country resolution — a full normalised name, a listed alias,
 *  or an ISO2 code. Returns null for anything else, including every non-
 *  African country. Never a substring match. */
export function resolveCountryCode(nameOrCode: string | null | undefined): string | null {
  if (!nameOrCode) return null;
  return COUNTRY_NAME_TO_CODE.get(normalizeName(nameOrCode)) ?? null;
}

export function countryName(code: string): string {
  return AFRICA_GEO_COUNTRIES[code]?.name ?? code;
}

// ── Point-in-country ─────────────────────────────────────────────────────

interface CountryShape {
  code: string;
  rings: Ring[];
  bbox: [number, number, number, number]; // minLon, minLat, maxLon, maxLat
  area: number;
}

const COUNTRY_SHAPES: CountryShape[] = Object.entries(SHAPES).map(([code, rings]) => {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return { code, rings, bbox: [minLon, minLat, maxLon, maxLat], area: (maxLon - minLon) * (maxLat - minLat) };
});
const SHAPE_BY_CODE = new Map(COUNTRY_SHAPES.map((s) => [s.code, s]));
/** A country's bounding box, [minLon, minLat, maxLon, maxLat], or null when it has no border on file. */
export const countryBox = (code: string): [number, number, number, number] | null => SHAPE_BY_CODE.get(code)?.bbox ?? null;

function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function strictlyInside(shape: CountryShape, lat: number, lon: number): boolean {
  const [minLon, minLat, maxLon, maxLat] = shape.bbox;
  if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return false;
  return shape.rings.some((r) => pointInRing(lon, lat, r));
}

const KM_PER_DEG = 111.32;

/** Distance in km from a point to the nearest edge of a country's border. */
function distanceToBorderKm(shape: CountryShape, lat: number, lon: number): number {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const ring of shape.rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      const ax = (ring[i][0] - lon) * cosLat * KM_PER_DEG;
      const ay = (ring[i][1] - lat) * KM_PER_DEG;
      const bx = (ring[i + 1][0] - lon) * cosLat * KM_PER_DEG;
      const by = (ring[i + 1][1] - lat) * KM_PER_DEG;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const px = ax + t * dx;
      const py = ay + t * dy;
      const d = Math.hypot(px, py);
      if (d < best) best = d;
    }
  }
  return best;
}

/** Which country a point falls inside (anywhere since Dec 2026), or null (sea). When borders nest (Lesotho inside South Africa — the generator
 *  drops interior holes), the smallest containing country wins. */
export function countryAt(lat: number, lon: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  let best: CountryShape | null = null;
  for (const s of COUNTRY_SHAPES) {
    if (strictlyInside(s, lat, lon) && (!best || s.area < best.area)) best = s;
  }
  return best?.code ?? null;
}

/** Borders in the bundled data are simplified to ~1 km and drawn at 1:50m,
 *  so a real coastal or border town can sit a few km outside its own
 *  polygon. This tolerance absorbs that; it is far too small to let a point
 *  in the wrong country's interior through (Djibouti city is ~90 km from
 *  Ethiopia; Riyadh is ~900 km from Yemen). */
export const BORDER_TOLERANCE_KM = 20;

/** True when the point is inside the given country, or within
 *  BORDER_TOLERANCE_KM of its border. The check used on every coordinate
 *  that did not come from a curated or GeoNames entry. */
export function isInOrNearCountry(code: string, lat: number, lon: number): boolean {
  const shape = SHAPE_BY_CODE.get(code);
  if (!shape || !Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (strictlyInside(shape, lat, lon)) {
    // Nested border (Lesotho/Eswatini inside South Africa's outer ring): a
    // point inside a smaller country is that country's, not the enclosing one's.
    const actual = countryAt(lat, lon);
    return actual === code || actual === null;
  }
  const [minLon, minLat, maxLon, maxLat] = shape.bbox;
  const pad = BORDER_TOLERANCE_KM / KM_PER_DEG + 0.3;
  if (lon < minLon - pad || lon > maxLon + pad || lat < minLat - pad || lat > maxLat + pad) return false;
  return distanceToBorderKm(shape, lat, lon) <= BORDER_TOLERANCE_KM;
}

/** How far a point is from a country (0 inside it), in km; null when the country has no border on file. */
export function kmFromCountry(code: string, lat: number, lon: number): number | null {
  const shape = SHAPE_BY_CODE.get(code);
  if (!shape || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return strictlyInside(shape, lat, lon) ? 0 : distanceToBorderKm(shape, lat, lon);
}

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

// ── Place resolution ─────────────────────────────────────────────────────

/** How a marker's position was arrived at — shown to the user, so a pin on
 *  a regional or country centroid is never presented as an exact location. */
export type GeoPrecision =
  | "place" // a named town/site, from the curated gazetteer, GeoNames, or the geocoder
  | "approximate" // a named place whose coordinates were estimated and border-checked
  | "region" // only a region/state/province was named
  | "country"; // reporting named nothing more specific than the country

export interface ResolvedLocation {
  lat: number;
  lon: number;
  precision: GeoPrecision;
  /** The name as it should be displayed ("Mekelle", "Tigray"). Null at country level. */
  label: string | null;
  /** Where the coordinates came from, for the audit trail. */
  method: "curated" | "geonames" | "geocoder" | "model-estimate" | "region-centroid" | "country-centroid";
}

interface PlaceIndexEntry {
  name: string;
  lat: number;
  lon: number;
  kind: "place" | "region";
  rank: number; // curated beats GeoNames; within GeoNames, population
  method: "curated" | "geonames";
  /** For a site, the town it lies in. */
  within?: string;
}

/** country code -> key -> entry. Built once at module load. */
const EXACT_INDEX = new Map<string, Map<string, PlaceIndexEntry>>();
const LOOSE_INDEX = new Map<string, Map<string, PlaceIndexEntry>>();

function addToIndex(index: Map<string, Map<string, PlaceIndexEntry>>, country: string, key: string, entry: PlaceIndexEntry) {
  if (!key) return;
  let m = index.get(country);
  if (!m) index.set(country, (m = new Map()));
  const existing = m.get(key);
  if (!existing || entry.rank > existing.rank) m.set(key, entry);
}

(function buildIndex() {
  for (const p of CONFLICT_GAZETTEER as GazetteerPlace[]) {
    const entry: PlaceIndexEntry = {
      name: p.name,
      lat: p.lat,
      lon: p.lon,
      kind: p.kind === "region" ? "region" : "place",
      rank: 1e12,
      method: "curated",
      ...(p.within ? { within: p.within } : {}),
    };
    for (const n of [p.name, ...(p.aliases ?? [])]) {
      addToIndex(EXACT_INDEX, p.country, normalizeName(n), entry);
      addToIndex(LOOSE_INDEX, p.country, looseKey(n), entry);
    }
  }
  for (const [name, country, lat, lon, population] of GEONAMES_PLACES) {
    const entry: PlaceIndexEntry = { name, lat, lon, kind: "place", rank: population, method: "geonames" };
    addToIndex(EXACT_INDEX, country, normalizeName(name), entry);
    addToIndex(LOOSE_INDEX, country, looseKey(name), entry);
  }
})();

/** Words that name a country's people or its own armed forces and groups, by country: they tell which country a text
 *  is about even when it names no country outright ("Yemeni army reports strikes on Houthi sites"). */
const DEMONYMS: [RegExp, string][] = [
  [/\b(yemeni|yemenis|houthis?|ansar allah)\b/i, "YE"], [/\b(sudanese|rapid support forces|janjaweed)\b/i, "SD"], [/\bsouth sudanese\b/i, "SS"], [/\b(ethiopian|tigrayan|amhara fano|fano militia|oromo liberation army)\b/i, "ET"],
  [/\beritreans?\b/i, "ER"], [/\bsomalis?\b(?! region)/i, "SO"], [/\bkenyans?\b/i, "KE"], [/\bugandans?\b/i, "UG"], [/\brwandans?\b/i, "RW"], [/\bburundians?\b/i, "BI"],
  [/\btanzanians?\b/i, "TZ"], [/\bcongolese\b(?! (?:republic|brazzaville))/i, "CD"], [/\bmalians?\b/i, "ML"], [/\bnigeriens?\b/i, "NE"], [/\bnigerians?\b/i, "NG"],
  [/\bburkinab[eè]\b/i, "BF"], [/\bchadians?\b/i, "TD"], [/\bcameroonians?\b/i, "CM"], [/\blibyans?\b/i, "LY"], [/\begyptians?\b/i, "EG"], [/\btunisians?\b/i, "TN"],
  [/\balgerians?\b/i, "DZ"], [/\bmoroccans?\b/i, "MA"], [/\bmozambicans?\b/i, "MZ"], [/\bivorians?\b/i, "CI"], [/\bghanaians?\b/i, "GH"], [/\bsenegalese\b/i, "SN"],
  [/\bzimbabweans?\b/i, "ZW"], [/\bzambians?\b/i, "ZM"], [/\bangolans?\b/i, "AO"], [/\bmalawians?\b/i, "MW"], [/\btogolese\b/i, "TG"], [/\bbeninese\b/i, "BJ"],
  [/\bmauritanians?\b/i, "MR"], [/\bsyrians?\b/i, "SY"], [/\biraqis?\b/i, "IQ"], [/\biranians?\b/i, "IR"], [/\b(lebanese|hezbollah)\b/i, "LB"], [/\bisraelis?\b/i, "IL"],
  [/\b(palestinians?|hamas)\b/i, "PS"], [/\bjordanians?\b/i, "JO"], [/\bsaudis?\b/i, "SA"], [/\bomanis?\b/i, "OM"], [/\bemiratis?\b/i, "AE"],
];
function farFromAll(p: { lat: number; lon: number }, codes: Set<string>): boolean {
  for (const c of codes) {
    const at = AFRICA_CENTROIDS[c];
    if (!at || distanceKm(p.lat, p.lon, at[0], at[1]) < 1500) return false;
  }
  return true;
}

/** Countries a text names by their people or their own forces (see DEMONYMS). */
export function vouchedCountries(text: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!text) return out;
  for (const [re, code] of DEMONYMS) if (re.test(text)) out.add(code);
  // "South Sudanese" is not also Sudanese.
  if (out.has("SS") && !/\b(?<!south )sudanese\b/i.test(text)) out.delete("SD");
  return out;
}
const CURATED_NAMES = new Set((CONFLICT_GAZETTEER as GazetteerPlace[]).flatMap((p) => [p.name, ...(p.aliases ?? [])].map((n) => `${p.country}|${normalizeName(n)}`)));

/** Every country with a place or region of exactly this name (exact normalised match only), for checking that a
 *  report filed under one country does not name a place in another ("Borno" filed under Chad). */
export function countriesWithPlace(name: string | null | undefined): { countryCode: string; name: string; lat: number; lon: number; kind: "place" | "region"; curated: boolean }[] {
  if (!name) return [];
  const key = normalizeName(name).replace(/\b(?:state|province|region|county|district|governorate|prefecture|wilaya)\b/g, " ").replace(/\s+/g, " ").trim();
  if (key.length < 3) return [];
  const out: { countryCode: string; name: string; lat: number; lon: number; kind: "place" | "region"; curated: boolean }[] = [];
  for (const [code, m] of EXACT_INDEX) {
    const e = m.get(key) ?? m.get(normalizeName(name));
    if (e) out.push({ countryCode: code, name: e.name, lat: e.lat, lon: e.lon, kind: e.kind, curated: e.method === "curated" });
  }
  return out;
}

/** Looks a place name up within ONE country only — never across borders.
 *  Exact normalised match first, then the transliteration-tolerant key. */
export function lookupKnownPlace(countryCode: string, name: string | null | undefined): PlaceIndexEntry | null {
  if (!name) return null;
  const exact = EXACT_INDEX.get(countryCode)?.get(normalizeName(name));
  if (exact) return exact;
  const loose = looseKey(name);
  if (loose.length < 4) return null; // too short to trust a loose match
  return LOOSE_INDEX.get(countryCode)?.get(loose) ?? null;
}

export interface PlaceQuery {
  countryCode: string;
  /** Most specific place the article names (town, village, camp, base). */
  place?: string | null;
  /** Region / state / province the article names. */
  admin1?: string | null;
  /** Coordinates estimated by the coding model for `place` — used only if
   *  nothing better is known, and only if they pass the border check. */
  modelLat?: number | null;
  modelLon?: number | null;
}

// English and French (13 Dec 2026: "axe Zémio-Djemah", "village de Kamanda, à 50 km de Zémio", "sous-préfecture de Boali").
const SITE_WORDS = /\b(airport|airstrip|air ?base|base|town|city|market|hospital|prison|camp|district|village|port|bridge|checkpoint|university|stadium|neighbou?rhood|centre|center|area|road|highway|junction|outskirts|suburbs?|aéroport|aérodrome|marché|hôpital|prison|camp|quartier|ville|localité|commune|sous-préfecture|préfecture|arrondissement|base|poste|pont|barrière|chantier|site minier|mine|route|axe|tronçon|piste|carrefour|centre-ville)\b/i;
const NEAR_WORDS = /\b(near|outside|outskirts|around|close to|vicinity|km|kilometres?|kilometers?|miles?|north|south|east|west|between|road|près de|proche de|environs|alentours|périphérie|non loin|à la sortie|nord|sud|est|ouest|entre|axe|route|tronçon|piste)\b/i;

/** A known town or place named inside a longer place name ("Baidoa airport", "near Baidoa"); null when there is none. */
export function knownPlaceWithin(countryCode: string, place: string | null | undefined): ResolvedLocation | null {
  if (!place || place.length > 120) return null;
  const words = place.replace(/[(),.;:]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  // Longest run of words first, so "Dar es Salaam" wins over "Salaam".
  for (let n = Math.min(4, words.length - 1); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      const name = words.slice(i, i + n).join(" ");
      if (name.replace(/\s/g, "").length < 4 || !/^\p{Lu}/u.test(name)) continue;
      const known = lookupKnownPlace(countryCode, name);
      if (!known || known.kind === "region") continue;
      const near = NEAR_WORDS.test(place);
      if (!near && !SITE_WORDS.test(place)) continue;
      return { lat: known.lat, lon: known.lon, precision: near ? "approximate" : "place", label: place, method: known.method };
    }
  }
  // A road named by its two ends ("axe Zémio-Djemah", "route Bouar-Baboua"): the first known end.
  if (/\b(axe|route|tronçon|piste|road|highway)\b/i.test(place)) {
    for (const w of words) {
      if (!w.includes("-")) continue;
      for (const part of w.split("-")) {
        const known = part.length >= 3 ? lookupKnownPlace(countryCode, part) : null;
        if (known && known.kind !== "region") return { lat: known.lat, lon: known.lon, precision: "approximate", label: place, method: known.method };
      }
    }
  }
  return null;
}

/** Offline resolution: curated gazetteer and GeoNames first, then a border-
 *  checked model estimate, then the named region, then the country centroid.
 *  The online geocoder (lib/geocoder.ts) slots in between the first and
 *  second steps when it is available. Never returns a point outside the
 *  stated country. */
export function resolvePlaceOffline(q: PlaceQuery): ResolvedLocation {
  const known = lookupKnownPlace(q.countryCode, q.place);
  if (known) {
    // A site is labelled with its town: "King Fahd International Airport, Dammam".
    return { lat: known.lat, lon: known.lon, precision: known.kind === "region" ? "region" : "place", label: known.within ? `${known.name}, ${known.within}` : known.name, method: known.method };
  }

  // "Baidoa airport", "near Baidoa", "outskirts of Baidoa", "20 km north of Baidoa" (13 Dec 2026): the town inside the
  // name is known, so the pin goes there, not where the model guessed (two reports of one helicopter crash landed
  // 40 km apart on the model's guesses).
  const inner = knownPlaceWithin(q.countryCode, q.place);
  if (inner) return inner;

  if (q.place && q.modelLat != null && q.modelLon != null && isInOrNearCountry(q.countryCode, q.modelLat, q.modelLon)) {
    return { lat: q.modelLat, lon: q.modelLon, precision: "approximate", label: q.place, method: "model-estimate" };
  }

  const region = lookupKnownPlace(q.countryCode, q.admin1);
  if (region) {
    // The article named a specific place we could not locate; the marker sits
    // on the region it is in, and says so.
    return { lat: region.lat, lon: region.lon, precision: "region", label: q.place ? `${q.place} (${region.name})` : region.name, method: region.kind === "region" ? "region-centroid" : region.method };
  }

  const centroid = AFRICA_CENTROIDS[q.countryCode];
  return {
    lat: centroid ? centroid[0] : 0,
    lon: centroid ? centroid[1] : 0,
    precision: "country",
    label: q.place ?? q.admin1 ?? null,
    method: "country-centroid",
  };
}

/** A stable key for grouping reports about the same locality. Uses the
 *  resolved display label when there is one so "Mekelle" and "Mek'ele" land
 *  in the same incident; falls back to the region, then the country. */
export function localityKey(countryCode: string, loc: ResolvedLocation, admin1: string | null | undefined): string {
  const regionEntry = lookupKnownPlace(countryCode, admin1);
  const regionPart = regionEntry ? looseKey(regionEntry.name) : admin1 ? looseKey(admin1) : "";
  if (loc.precision === "place" || loc.precision === "approximate") return `${countryCode}:${looseKey(loc.label ?? "")}`;
  if (loc.precision === "region") return `${countryCode}:r:${regionPart || looseKey(loc.label ?? "")}`;
  return `${countryCode}:c`;
}

/** Words that mark a text as being about somewhere in Africa: country names
 *  and aliases, and curated place/region names long enough not to be
 *  ordinary words. Used only to keep generalist world-news feeds from
 *  filling the reading queue with stories from other continents — a loose
 *  relevance check, never an attribution. */
const AFRICA_MENTION_TERMS: Set<string> = (() => {
  const terms = new Set<string>(["africa", "african", "africaine", "afrique", "sahel", "maghreb", "middle east", "red sea", "gulf of aden", "strait of hormuz", "persian gulf", "levant", "bab el mandeb", "houthi", "houthis", "hezbollah", "hamas"]);
  for (const [code, info] of Object.entries(AFRICA_GEO_COUNTRIES)) {
    for (const n of [info.name, ...info.aliases]) {
      const k = normalizeName(n).replace(/[()]/g, "").trim();
      if (k.length >= 4 && !(GLOBAL_CODES.has(code) && AMBIGUOUS_GLOBAL_NAMES.has(k))) terms.add(k);
    }
  }
  for (const p of CONFLICT_GAZETTEER as GazetteerPlace[]) {
    const k = normalizeName(p.name);
    if (k.replace(/ /g, "").length >= 6) terms.add(k);
  }
  return terms;
})();
const AFRICA_MENTION_MAX_WORDS = 6;
const GLOBAL_DEMONYMS = new Set(Object.values(GLOBAL_COUNTRIES).map((g) => normalizeName(g.demonym)).filter((d) => d.length >= 5 && !/ /.test(d) && d !== "georgian"));

export function mentionsAfrica(text: string): boolean {
  const words = normalizeName(text.replace(/['’‘ʼ]s\b/g, "")).replace(/[()]/g, " ").split(" ").filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    let phrase = "";
    for (let j = i; j < Math.min(words.length, i + AFRICA_MENTION_MAX_WORDS); j++) {
      phrase = phrase ? `${phrase} ${words[j]}` : words[j];
      if (AFRICA_MENTION_TERMS.has(phrase)) return true;
    }
    // Demonyms: "Sudanese", "Ethiopian", "Malian", "Somali", "Congolese"...
    if (/^(?:sudanese|ethiopian|eritrean|somali|kenyan|ugandan|rwandan|burundian|tanzanian|congolese|malian|nigerien|nigerian|burkinabe|chadian|cameroonian|libyan|egyptian|tunisian|algerian|moroccan|mozambican|ivorian|ghanaian|senegalese|guinean|zimbabwean|zambian|angolan|malawian|togolese|beninese|mauritanian|gambian|liberian|namibian|malagasy|sahrawi|tigrayan|darfuri|syrian|iraqi|iranian|israeli|palestinian|lebanese|jordanian|yemeni|saudi|omani|emirati|kuwaiti|qatari|bahraini|turkish)s?$/.test(words[i])) return true;
    // The rest of the world's people ("Ukrainian", "Haitian", "Burmese").
    if (GLOBAL_DEMONYMS.has(words[i]) || GLOBAL_DEMONYMS.has(words[i].replace(/s$/, ""))) return true;
  }
  return false;
}

// ── Locating free text ───────────────────────────────────────────────────

export interface TextLocation {
  lat: number;
  lon: number;
  /** "Mekelle", "Tigray", "Ethiopia". */
  label: string;
  countryCode: string;
  precision: "place" | "region" | "country";
  /** The name as it was found in the text (normalised) — which may be an
   *  alias of `label` ("al fashir" for El Fasher). */
  matchedName: string;
  /** For a site, the town it lies in (see GazetteerPlace.within). */
  within?: string;
}

/** Place names that are also ordinary words, personal names, or places on
 *  other continents. They are only accepted when the text also names their
 *  country ("Tripoli" needs "Libya"; "Victoria" needs "Seychelles"). Every
 *  name of four letters or fewer is treated the same way, apart from the
 *  short names in WELL_KNOWN_SHORT. */
const NEEDS_COUNTRY_MENTION = new Set([
  "unity", "lakes", "rivers", "plateau", "sahel", "victoria", "palma", "rafah", "nasir", "pemba", "mongo", "praia", "tripoli",
  "alexandria", "marte", "northern state", "river nile", "blue nile", "white nile", "central mali", "zanzibar city", "stone town",
]);
const WELL_KNOWN_SHORT = new Set(["juba", "goma", "gao", "kano", "gulu", "lamu"]);

interface MentionEntry {
  label: string;
  lat: number;
  lon: number;
  kind: "place" | "region" | "country";
  countryCode: string;
  within?: string;
}

/** normalised name -> every place/region/country it could refer to. */
const MENTION_INDEX: Map<string, MentionEntry[]> = (() => {
  const m = new Map<string, MentionEntry[]>();
  const add = (name: string, e: MentionEntry) => {
    const k = normalizeName(name).replace(/[()]/g, "").replace(/\s+/g, " ").trim();
    if (k.length < 3) return;
    const list = m.get(k) ?? [];
    if (!list.some((x) => x.countryCode === e.countryCode && x.kind === e.kind)) list.push(e);
    m.set(k, list);
  };
  for (const p of CONFLICT_GAZETTEER as GazetteerPlace[]) {
    const e: MentionEntry = { label: p.name, lat: p.lat, lon: p.lon, kind: p.kind === "region" ? "region" : "place", countryCode: p.country, within: p.within };
    for (const n of [p.name, ...(p.aliases ?? [])]) add(n, e);
  }
  for (const [code, info] of Object.entries(AFRICA_GEO_COUNTRIES)) {
    const c = AFRICA_CENTROIDS[code];
    if (!c) continue;
    const e: MentionEntry = { label: info.name, lat: c[0], lon: c[1], kind: "country", countryCode: code };
    // A name already taken by an African or Middle East country stays theirs; ambiguous global names are left out.
    for (const n of [info.name, ...info.aliases]) {
      const k = normalizeName(n);
      if (k === "car" || (GLOBAL_CODES.has(code) && (AMBIGUOUS_GLOBAL_NAMES.has(k) || m.get(k.replace(/[()]/g, "").trim())?.some((x) => x.kind === "country")))) continue;
      add(n, e);
    }
  }
  // Wire copy says plain "Congo" for the DRC and "Congo Republic" /
  // "Congo-Brazzaville" (both listed aliases, matched first) for its neighbour.
  const cd = AFRICA_CENTROIDS.CD;
  add("congo", { label: AFRICA_GEO_COUNTRIES.CD.name, lat: cd[0], lon: cd[1], kind: "country", countryCode: "CD" });
  return m;
})();
const MENTION_MAX_WORDS = 6;

/** Finds where a piece of text says it is about, from the places it names.
 *  Longest names are matched first and consume their words, so "South
 *  Sudan" is never also read as "Sudan", nor "Niger State" or "Niger Delta"
 *  as Niger. A town beats a region beats a country; among equals the
 *  earliest mention wins. Returns null when the text names nowhere in
 *  Africa — the caller must not substitute a guess. */
export function locateText(text: string | null | undefined): TextLocation | null {
  let all = namedLocations(text);
  if (all.length === 0) return null;
  // A text that names somewhere in Africa or the Middle East is placed there, before anywhere else it names
  // ("France pulls troops out of Chad" is about Chad).
  const home = all.filter((l) => !GLOBAL_CODES.has(l.countryCode));
  if (home.length) all = home;
  const rank = { place: 2, region: 1, country: 0 } as const;
  // A town beats a region beats a country; among equals the earliest mention wins (the list is in text order).
  return all.reduce((best, l) => (rank[l.precision] > rank[best.precision] ? l : best));
}

/** Every place, region and country a text names that can be resolved, one per mention, in the order they
 *  appear — under the same rules as locateText (ambiguous short names need their country named too). */
export function namedLocations(text: string | null | undefined): TextLocation[] {
  if (!text) return [];
  // "Ethiopia's" must read as "Ethiopia", not as the unknown word "ethiopias".
  const words = normalizeName(text.replace(/['’‘ʼ]s\b/g, "")).replace(/[()]/g, " ").split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const used = new Array<boolean>(words.length).fill(false);
  const found: { at: number; entries: MentionEntry[]; name: string }[] = [];

  for (let n = Math.min(MENTION_MAX_WORDS, words.length); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      if (used.slice(i, i + n).some(Boolean)) continue;
      const name = words.slice(i, i + n).join(" ");
      const entries = MENTION_INDEX.get(name);
      if (!entries) continue;
      for (let j = i; j < i + n; j++) used[j] = true;
      found.push({ at: i, entries, name });
    }
  }
  if (found.length === 0) return [];

  const isAmbiguous = (name: string) => NEEDS_COUNTRY_MENTION.has(name) || (name.replace(/ /g, "").length <= 4 && !WELL_KNOWN_SHORT.has(name));
  // Countries the text vouches for: named outright, or implied by an
  // unambiguous place or region in them ("Tigray" vouches for Ethiopia, so
  // a short name like "Axum" beside it is accepted).
  const countries = new Set<string>();
  // A demonym or a country-specific armed force vouches for its country too ("Yemeni army", "Houthi sites").
  const told = vouchedCountries(text);
  for (const c of told) countries.add(c);
  for (const f of found) {
    const codes = new Set(f.entries.map((e) => e.countryCode));
    if (f.entries.some((e) => e.kind === "country") || (codes.size === 1 && !isAmbiguous(f.name))) for (const c of codes) countries.add(c);
  }
  const rank = { place: 2, region: 1, country: 0 } as const;
  const out: TextLocation[] = [];
  for (const f of [...found].sort((a, b) => a.at - b.at)) {
    const ambiguousName = isAmbiguous(f.name);
    // One reading per mention: the most specific that qualifies.
    let pick: MentionEntry | null = null;
    for (const e of f.entries) {
      if (e.kind !== "country") {
        const otherCountries = f.entries.filter((x) => x.kind !== "country" && x.countryCode !== e.countryCode).length > 0;
        if ((ambiguousName || otherCountries) && !countries.has(e.countryCode)) continue;
        // A minor town (not in the curated conflict gazetteer) in a country the text never mentions, when the text
        // says which country it is about: "al-Jawf" in a story about the Yemeni army is not Al Jawf in Libya.
        // Only far from every country it names: a Kenyan village in a story about Somali herders stays.
        if (told.size && !countries.has(e.countryCode) && !CURATED_NAMES.has(`${e.countryCode}|${f.name}`) && farFromAll(e, told)) continue;
      }
      if (!pick || rank[e.kind] > rank[pick.kind]) pick = e;
    }
    if (pick) out.push({ lat: pick.lat, lon: pick.lon, label: pick.label, countryCode: pick.countryCode, precision: pick.kind, matchedName: f.name, ...(pick.within ? { within: pick.within } : {}) });
  }
  // A town named alongside a site inside it ("Dammam's King Fahd International Airport") gives way to the site.
  const sites = out.filter((l) => l.within);
  return sites.length ? out.filter((l) => !sites.some((s) => s.countryCode === l.countryCode && s.within === l.label && !l.within)) : out;
}

/** The region (state, province) of `countryCode` that a text names, if any
 *  — "Plateau" in "Barkin Ladi, Plateau State". Used to label a place the
 *  text has already located; the country is given, so a region name that
 *  is also an ordinary word is acceptable here. Longest names first, as in
 *  locateText; the earliest mention wins. */
export function regionNamedIn(text: string | null | undefined, countryCode: string): string | null {
  if (!text) return null;
  const words = normalizeName(text.replace(/['’‘ʼ]s\b/g, "")).replace(/[()]/g, " ").split(" ").filter(Boolean);
  const used = new Array<boolean>(words.length).fill(false);
  let best: { at: number; label: string } | null = null;
  for (let n = Math.min(MENTION_MAX_WORDS, words.length); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      if (used.slice(i, i + n).some(Boolean)) continue;
      const entries = MENTION_INDEX.get(words.slice(i, i + n).join(" "));
      if (!entries) continue;
      for (let j = i; j < i + n; j++) used[j] = true;
      const region = entries.find((e) => e.kind === "region" && e.countryCode === countryCode);
      if (region && (!best || i < best.at)) best = { at: i, label: region.label };
    }
  }
  return best?.label ?? null;
}


const REGIONS_BY_COUNTRY = new Map<string, GazetteerPlace[]>();
for (const g of CONFLICT_GAZETTEER as GazetteerPlace[]) {
  if (g.kind !== "region") continue;
  const list = REGIONS_BY_COUNTRY.get(g.country) ?? [];
  list.push(g);
  REGIONS_BY_COUNTRY.set(g.country, list);
}

/** The state/province/region a point belongs to, as far as the curated gazetteer knows it: the region itself when
 *  that is what was named, otherwise the nearest listed region of the same country within 300 km. There are no
 *  province boundaries bundled, so this is the nearest listed one, and null where none is close. */
export function provinceFor(countryCode: string, lat: number, lon: number, precision: "place" | "region" | "country", label: string): string | null {
  if (precision === "country") return null;
  if (precision === "region") return label;
  let best: { name: string; km: number } | null = null;
  for (const r of REGIONS_BY_COUNTRY.get(countryCode) ?? []) {
    const dLat = ((r.lat - lat) * Math.PI) / 180;
    const dLon = ((r.lon - lon) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat * Math.PI) / 180) * Math.cos((r.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    const km = 12742 * Math.asin(Math.sqrt(a));
    if (!best || km < best.km) best = { name: r.name, km };
  }
  return best && best.km <= 300 ? best.name : null;
}
