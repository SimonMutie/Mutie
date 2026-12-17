import { AFRICA_SOURCES, type AfricaSource } from "./africaSources";
import { GLOBAL_SOURCES } from "./globalSources";
import { GLOBAL_CODES } from "../lib/globalCoverage";

/**
 * Every source the wire collector crawls (durableObjects/africaWireActor.ts): Africa's and the Middle East's first,
 * then the rest of the world's (data/globalSources.ts). A source is named by its index; the rest of the world starts
 * at GLOBAL_INDEX_BASE so adding an African source never renumbers a global one (the collector keeps what it learnt
 * about a source under its index).
 */
export const GLOBAL_INDEX_BASE = 100_000;

export function wireSource(index: number): AfricaSource | undefined {
  return index >= GLOBAL_INDEX_BASE ? GLOBAL_SOURCES[index - GLOBAL_INDEX_BASE] : AFRICA_SOURCES[index];
}

export const isWireIndex = (index: number) => Number.isInteger(index) && index >= 0 && !!wireSource(index);
export const WIRE_SOURCE_TOTAL = AFRICA_SOURCES.length + GLOBAL_SOURCES.length;

/** The indices to crawl on a tick: every African and Middle East source, and a third of the rest of the world's
 *  (each global source every 15 minutes). `tick` is the five-minute tick number. */
export function wireIndicesForTick(tick: number): number[] {
  const out = AFRICA_SOURCES.map((_, i) => i);
  for (let i = 0; i < GLOBAL_SOURCES.length; i++) if (i % 3 === tick % 3) out.push(GLOBAL_INDEX_BASE + i);
  return out;
}

/** Items from sources outside Africa and the Middle East (read after Africa's each round). */
export const isGlobalSourceCountry = (country: string) => country === "WORLD" || GLOBAL_CODES.has(country);
