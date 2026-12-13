/**
 * The master incident taxonomy's nine primary categories as every map draws them: a small teardrop pin in the
 * category's colour with its symbol in the head. Kept in step with the backend's lib/incidentTypes.ts, which codes
 * every incident into one of them, and with the codebook's eight sectors (AOG, SF, CRM, COM, POL, HLT, ACC, NAT).
 */
import { pinSvg } from "./components/actorTheme";

export type CategoryCode = "NSAG" | "STF" | "CRM" | "ICV" | "POL" | "PRO" | "HLT" | "ACC" | "NAT";
export type CategoryGlyph = "aog" | "security" | "criminal" | "intercommunal" | "political" | "protest" | "health" | "accident" | "hazard" | "terrorist" | "other";

export interface CategoryStyle {
  code: CategoryCode;
  label: string;
  short: string;
  color: string;
  glyph: CategoryGlyph;
  /** The codebook sector code it matches (incidents.sector_code). */
  sector: string;
}

export const CATEGORIES: CategoryStyle[] = [
  { code: "NSAG", label: "Non-State Armed Group", short: "NSAG", color: "#dc2626", glyph: "aog", sector: "AOG" },
  { code: "STF", label: "State Security Forces", short: "Security forces", color: "#166534", glyph: "security", sector: "SF" },
  { code: "CRM", label: "Crime", short: "Crime", color: "#2563eb", glyph: "criminal", sector: "CRM" },
  { code: "ICV", label: "Tribal / Intercommunal Violence", short: "Intercommunal", color: "#eab308", glyph: "intercommunal", sector: "COM" },
  { code: "POL", label: "Political Violence and Unrest", short: "Political", color: "#9333ea", glyph: "political", sector: "POL" },
  { code: "PRO", label: "Protests and Demonstrations", short: "Protests", color: "#db2777", glyph: "protest", sector: "PRO" },
  { code: "HLT", label: "Health and Disease Outbreaks", short: "Health", color: "#0d9488", glyph: "health", sector: "HLT" },
  // Slate grey (13 Dec 2026): the old orange read too close to the NSAG red.
  { code: "ACC", label: "Accidents", short: "Accidents", color: "#475569", glyph: "accident", sector: "ACC" },
  { code: "NAT", label: "Natural Hazards and Disasters", short: "Natural hazards", color: "#0284c7", glyph: "hazard", sector: "NAT" },
];
export const OTHER_STYLE = { label: "Other / humanitarian", color: "#9ca3af", glyph: "other" as CategoryGlyph };
export const CATEGORY_BY_CODE = Object.fromEntries(CATEGORIES.map((c) => [c.code, c])) as Record<CategoryCode, CategoryStyle>;

/** The collection groups the backend also keeps (taxonomy.ts), each under its primary category. */
const OF_LEGACY: Record<string, CategoryCode | undefined> = {
  CON: "NSAG", TER: "NSAG", SEC: "STF", BOR: "STF", CRI: "CRM", KID: "CRM", MAR: "CRM", COM: "ICV", POL: "POL", PRO: "PRO", HEA: "HLT", ACC: "ACC", INF: "ACC", DIS: "NAT",
};

/** A category code from a master code, a codebook sector code or a collection group; null when none fits. */
export function asCategory(v: string | null | undefined): CategoryCode | null {
  const s = (v ?? "").trim().toUpperCase();
  if (!s) return null;
  if (s in CATEGORY_BY_CODE) return s as CategoryCode;
  return CATEGORIES.find((c) => c.sector === s)?.code ?? OF_LEGACY[s] ?? null;
}

/** Symbols for the head of the pin, in a 0-24 box (the same box as the incident map's actor shapes). */
export const CATEGORY_GLYPH_PATHS: Record<string, string> = {
  political: "M7 4 L8.8 4 L8.8 20 L7 20 Z M8.8 5 L18 5 L15.5 8.75 L18 12.5 L8.8 12.5 Z", // flag
  protest: "M3.5 9.6 H7.3 L15.6 4.6 V19.4 L7.3 14.4 H3.5 Z M17.4 8.4 L20.4 6.6 V8.6 L17.4 10.4 Z M17.4 11.1 H20.8 V12.9 H17.4 Z M17.4 13.6 L20.4 15.4 V17.4 L17.4 15.6 Z", // megaphone
  health: "M9.6 4.6 H14.4 V9.6 H19.4 V14.4 H14.4 V19.4 H9.6 V14.4 H4.6 V9.6 H9.6 Z", // medical cross
  accident: "M10.2 4 H13.8 L13.2 14.4 H10.8 Z M12 16 A2 2 0 1 1 11.99 16 Z", // exclamation mark
  hazard: "M12 3.6 C12 3.6 5.6 11.2 5.6 14.8 A6.4 6.4 0 0 0 18.4 14.8 C18.4 11.2 12 3.6 12 3.6 Z", // drop
};

/** The symbol for each category's pin head, the four actor shapes included (the same paths as the incident map's). */
const ACTOR_GLYPHS: Record<string, string> = {
  aog: "M12 6.5 L17 15.5 L7 15.5 Z",
  criminal: "M12 6 L17.5 11 L12 16 L6.5 11 Z",
  security: "M12 5.3 L16.5 7.3 V11.5 C16.5 15 14.2 16.9 12 17.8 C9.8 16.9 7.5 15 7.5 11.5 V7.3 Z",
  intercommunal: "M8.5 6 A1.9 1.9 0 1 1 8.49 6 Z M15.5 6 A1.9 1.9 0 1 1 15.49 6 Z M5.2 16.6 L5.2 13 Q5.2 10.9 8.5 10.9 Q11.8 10.9 11.8 13 L11.8 16.6 Z M12.2 16.6 L12.2 13 Q12.2 10.9 15.5 10.9 Q18.8 10.9 18.8 13 L18.8 16.6 Z",
};
export const categoryGlyph = (code: CategoryCode | null | undefined): string | null => {
  const g = code ? CATEGORY_BY_CODE[code]?.glyph : null;
  return g ? ACTOR_GLYPHS[g] ?? CATEGORY_GLYPH_PATHS[g] ?? null : null;
};

/** The symbol for an incident map shape (actorTheme's shapes), the same as the category pins carry. */
export const glyphForShape = (shape: string | null | undefined): string | null => (shape ? ACTOR_GLYPHS[shape] ?? CATEGORY_GLYPH_PATHS[shape] ?? null : null);

/** The master category an incident row is drawn as (its sector code, else who was involved), so the incident
 *  database's pins match Live OSINT's everywhere. Null when nothing places it. */
const SHAPE_TO_CODE: Record<string, CategoryCode> = { aog: "NSAG", terrorist: "NSAG", militia: "NSAG", security: "STF", criminal: "CRM", intercommunal: "ICV", political: "POL", protest: "PRO", health: "HLT", accident: "ACC", hazard: "NAT" };
export const categoryOfShape = (shape: string | null | undefined): CategoryCode | null => (shape ? SHAPE_TO_CODE[shape] ?? null : null);

/** The category's teardrop pin. `glyphD` comes from the incident map's shapes (glyphPath) for the four actor shapes. */
export function categoryPinSvg(code: CategoryCode | null, width: number, glyphD: string | null, opacity = 1): string {
  const c = code ? CATEGORY_BY_CODE[code] : null;
  return pinSvg(c?.color ?? OTHER_STYLE.color, width, { glyphD, opacity });
}
