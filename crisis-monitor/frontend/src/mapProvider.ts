import { useEffect, useState } from "react";
import { api, type MapTilerExtras } from "./api";

/**
 * The MapTiler key for the paid basemaps, fetched once after sign-in (the admin sets it in Settings; it is kept in
 * the database, never in the code). Map components call useMapTilerKey() so they redraw with the better maps as
 * soon as the key arrives; without a key every map keeps its free basemap.
 */
// The key from the last visit, so maps open on MapTiler at once (it is in every tile address anyway).
const KEY_CACHE = "lens.maptilerKey";
let key: string | null = (() => {
  try {
    return localStorage.getItem(KEY_CACHE);
  } catch {
    return null;
  }
})();
let loaded = false;
const remember = (k: string | null) => {
  try {
    if (k) localStorage.setItem(KEY_CACHE, k);
    else localStorage.removeItem(KEY_CACHE);
  } catch {
    /* private browsing */
  }
};
const EVENT = "lens:map-provider";

export const maptilerKey = () => key;

let extras: MapTilerExtras = { customStyle: null, datasets: [] };
export const maptilerExtras = () => extras;
/** After the admin saves the custom style or datasets in Settings. */
export function setMaptilerExtras(next: MapTilerExtras): void {
  extras = next;
  window.dispatchEvent(new Event(EVENT));
}

export async function loadMapProvider(): Promise<void> {
  try {
    const [r, x] = await Promise.all([api.getMapProvider(), api.getMapExtras().catch(() => extras)]);
    key = r.maptiler || null;
    remember(key);
    extras = x;
  } catch {
    /* offline or signed out: keep the remembered key */
  }
  loaded = true;
  window.dispatchEvent(new Event(EVENT));
}

/** After the admin saves a new key in Settings. */
export function setMapTilerKey(next: string | null): void {
  key = next || null;
  remember(key);
  loaded = true;
  window.dispatchEvent(new Event(EVENT));
}

export function useMapTilerKey(): { key: string | null; loaded: boolean } {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return { key, loaded };
}

export const MAPTILER_ATTRIBUTION = '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">&copy; MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">&copy; OpenStreetMap contributors</a>';

/** A raster tile address for a MapTiler map style; {r} gives sharper (@2x) tiles on high-density screens. */
export const maptilerRaster = (style: string, ext: "png" | "jpg" = "png") => `https://api.maptiler.com/maps/${style}/{z}/{x}/{y}{r}.${ext}?key=${key ?? ""}`;

/** Leaflet options for a tile address: MapTiler's maps are fetched as 512-pixel tiles (one request where 256-pixel
 *  tiles would take four, so a quarter of the requests for the same view), which Leaflet draws one zoom lower. */
export function tileOptions(url: string): { tileSize?: number; zoomOffset?: number; minZoom?: number } {
  return url.includes("api.maptiler.com/maps/") && !url.includes("/256/") ? { tileSize: 512, zoomOffset: -1, minZoom: 1 } : {};
}
/** A MapTiler vector style (for the 3D globe). */
export const maptilerStyle = (style: string) => `https://api.maptiler.com/maps/${style}/style.json?key=${key ?? ""}`;
/** MapTiler's elevation tiles (for 3D terrain). */
export const maptilerTerrain = () => `https://api.maptiler.com/tiles/terrain-rgb-v2/{z}/{x}/{y}.webp?key=${key ?? ""}`;

/** The MapTiler SDK session of this page, set once the 3D globe (MapTiler's SDK map) exists. The flat map's MapTiler
 *  tiles carry it too, as the SDK provides it for, so they count towards the same map session. */
let sessionId: string | null = null;
export const maptilerSession = () => sessionId;
export function setMaptilerSession(id: string | null): void {
  sessionId = id;
}

/** The signed-in client's own logo (a data or web address), shown beside the Lens mark on every map. Set at sign-in. */
let clientLogo: string | null = null;
export const mapClientLogo = () => clientLogo;
export function setMapClientLogo(url: string | null | undefined): void {
  clientLogo = url || null;
}
