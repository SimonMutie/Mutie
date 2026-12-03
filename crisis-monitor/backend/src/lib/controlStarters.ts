import { PROVINCES } from "./conflictZones";

/**
 * Starting territorial control maps, by country: the factions and, state by state, who holds what, drawn on the
 * platform's own state boundaries. A start to refine, not the last word: analysts trace finer lines (a town, a
 * mountain range) over other organisations' maps with the control map tools, and correct as the war moves. Each
 * area carries its date and the reporting it rests on.
 */

export interface StarterFaction {
  key: string;
  name: string;
  color: string;
  description: string;
}
export interface StarterArea {
  /** The state, as the platform's boundaries name it. */
  state: string;
  faction: string;
  status: "control" | "contested" | "influence" | "claimed";
  label: string;
  notes: string;
}
export interface Starter {
  country: string;
  name: string;
  asOf: string;
  factions: StarterFaction[];
  areas: StarterArea[];
}

const SUDAN: Starter = {
  country: "SD",
  name: "Sudan",
  asOf: "2026-11-30",
  factions: [
    { key: "saf", name: "Sudanese Armed Forces (SAF)", color: "#2f7fe0", description: "The army and allied forces (Joint Forces, Islamist brigades); government based in Port Sudan, returned to Khartoum in 2026." },
    { key: "rsf", name: "Rapid Support Forces (RSF)", color: "#e8a317", description: "Paramilitary; with the SPLM-N (al-Hilu) in the Tasis alliance." },
  ],
  areas: [
    ...["Khartoum", "Gezira", "Sennar", "White Nile", "River Nile", "Red Sea", "Kassala", "Gedarif"].map((state) => ({
      state,
      faction: "saf",
      status: "control" as const,
      label: `${state}: SAF`,
      notes: "Held by the army (Anadolu Agency, Who controls what, 31 July 2026). RSF drones still strike here.",
    })),
    { state: "Northern", faction: "saf", status: "control", label: "Northern: SAF", notes: "Held by the army; the RSF took the Sudan-Libya-Egypt tri-border area in the far north-west in June 2025 (International Crisis Group)." },
    { state: "Blue Nile", faction: "saf", status: "contested", label: "Blue Nile: SAF, contested", notes: "Army-held; the RSF opened an offensive near the Ethiopian border in 2026 and later lost Kurmuk (Anadolu, July 2026). SPLM-N present." },
    { state: "North Kordufan", faction: "saf", status: "contested", label: "North Kordofan: contested", notes: "The army holds El Obeid (under partial RSF siege) and retook Bara, Jabrat Al-Sheikh and Umm Sayala; the RSF holds the west (Anadolu, July 2026). This boundary also covers part of West Kordofan, which the RSF holds (En Nahud)." },
    { state: "South Kordufan", faction: "saf", status: "contested", label: "South Kordofan: contested", notes: "The army broke the sieges of Dilling and Kadugli in January and February 2026; the SPLM-N (al-Hilu) holds the Nuba Mountains around Kauda; the RSF holds West Kordofan (Babanusa since December 2025, El Fula, the Heglig oil field), which this boundary includes." },
    ...["North Darfur", "Southern Darfur", "Eastern Darfur", "Western Darfur"].map((state) => ({
      state,
      faction: "rsf",
      status: "control" as const,
      label: `${state.replace("Southern", "South").replace("Eastern", "East").replace("Western", "West")}: RSF`,
      notes:
        state === "North Darfur"
          ? "Held by the RSF since El Fasher fell on 26 October 2025; Joint Forces still fight in the far north-west (Kornoi, Tina) (EUAA, October 2026)."
          : state === "Western Darfur"
          ? "Held by the RSF; Joint Forces briefly retook Kulbus in June 2026 and withdrew in July (EUAA, October 2026)."
          : "Held by the RSF (Anadolu, July 2026).",
    })),
    { state: "Central Darfur", faction: "rsf", status: "control", label: "Central Darfur: RSF", notes: "The RSF holds Zalingei and most of the state; the SLM (Abdel Wahid) holds the Jebel Marra areas of Nertiti, Golo and Rokero (EUAA, October 2026)." },
  ],
};

export const STARTERS: Record<string, Starter> = { SD: SUDAN };

/** The state's outline as a GeoJSON polygon, from the platform's boundaries; null if it has none. */
export function stateGeometry(country: string, state: string): { type: "MultiPolygon"; coordinates: number[][][][] } | null {
  const p = PROVINCES.find((x) => x.country === country && x.name === state);
  if (!p) return null;
  return { type: "MultiPolygon", coordinates: p.rings.map((r) => [r.map(([lon, lat]) => [lon, lat])]) };
}
