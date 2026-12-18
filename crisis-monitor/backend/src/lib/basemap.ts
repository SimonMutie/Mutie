import type { Env } from "../bindings";

/**
 * MapTiler base maps under the digest's own maps (14 Dec 2026).
 *
 * The digest maps are drawn as SVG in Web Mercator, the projection of MapTiler's tiles, so the tiles sit exactly
 * under the borders, roads and pins. The page asks the Lens for the tiles (/api/basemap/tile/...), and the Worker
 * fetches them from MapTiler with the platform's key and keeps them in D1 (map_tiles): the key never reaches the
 * page. The PDF puts the same tiles into its copy of the map. Raster tiles work on every MapTiler plan (static maps
 * do not).
 *
 * Without a key, or when a tile cannot be fetched, the map is drawn as before, on its own dark background.
 */

export const BASEMAP_STYLE = "streets-v2-dark";
/** The styles the Lens serves: dark streets for the operational maps, the light data style for the report's plates. */
export const BASEMAP_STYLES = [BASEMAP_STYLE, "dataviz"];
export const BASEMAP_ATTRIBUTION = "© MapTiler © OpenStreetMap contributors";

const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
/** Web Mercator y, in degree units (equal to longitude degrees at the equator). */
export const mercY = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (clampLat(lat) * Math.PI) / 360)) * 180) / Math.PI;
export const unmercY = (y: number) => (Math.atan(Math.exp((y * Math.PI) / 180)) * 360) / Math.PI - 90;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface MercatorFrame {
  px: (lon: number, lat: number) => [number, number];
  view: { w: number; e: number; s: number; n: number };
  /** Pixels per degree of longitude. */
  scale: number;
  /** Kilometres per pixel at the middle of the frame. */
  kmPx: number;
  box: Box;
  /** Mercator y of the frame's top edge. */
  top: number;
}

/** The bounds fitted to the box in Web Mercator, keeping the box's proportions. */
export function mercatorFrame(minLon: number, minLat: number, maxLon: number, maxLat: number, box: Box): MercatorFrame {
  const y0 = mercY(minLat), y1 = mercY(maxLat);
  let spanX = maxLon - minLon;
  let spanY = y1 - y0;
  if (spanX / spanY < box.w / box.h) spanX = spanY * (box.w / box.h);
  else spanY = spanX * (box.h / box.w);
  const cx = (minLon + maxLon) / 2;
  const cy = (y0 + y1) / 2;
  const scale = box.w / spanX;
  const left = cx - spanX / 2;
  const top = cy + spanY / 2;
  const px = (lon: number, lat: number): [number, number] => [box.x + (lon - left) * scale, box.y + (top - mercY(lat)) * scale];
  const view = { w: left, e: cx + spanX / 2, s: unmercY(cy - spanY / 2), n: unmercY(top) };
  const midLat = unmercY(cy);
  return { px, view, scale, kmPx: (111.32 * Math.cos((midLat * Math.PI) / 180)) / scale, box, top };
}

export interface Tile {
  key: string;
  z: number;
  x: number;
  y: number;
}
/** The 512-pixel tiles that cover the frame, at the zoom that matches its scale (at most 24 tiles). */
export function tilesFor(fr: MercatorFrame, style = BASEMAP_STYLE): Tile[] {
  let z = Math.max(0, Math.min(12, Math.round(Math.log2((fr.scale * 360) / 512))));
  for (;;) {
    const n = 2 ** z;
    const x0 = Math.floor(((fr.view.w + 180) / 360) * n), x1 = Math.floor(((fr.view.e + 180) / 360) * n - 1e-9);
    const y0 = Math.floor(((180 - mercY(fr.view.n)) / 360) * n), y1 = Math.floor(((180 - mercY(fr.view.s)) / 360) * n - 1e-9);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 24 && z > 0) {
      z--;
      continue;
    }
    const out: Tile[] = [];
    for (let x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++)
      for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) out.push({ key: `${style}/${z}/${x}/${y}`, z, x, y });
    return out;
  }
}

/** The base map as SVG images of the tiles served from `tileBase` (none without one). */
export function basemapSvg(fr: MercatorFrame, tileBase: string | undefined, style = BASEMAP_STYLE): string {
  if (!tileBase) return "";
  const need = tilesFor(fr, style);
  if (!need.length) return "";
  const f = (n: number) => n.toFixed(1);
  return need
    .map((t) => {
      const n = 2 ** t.z;
      const lon = (t.x / n) * 360 - 180;
      const topY = 180 - (t.y / n) * 360;
      const size = (360 / n) * fr.scale;
      const x = fr.box.x + (lon - fr.view.w) * fr.scale;
      const y = fr.box.y + (fr.top - topY) * fr.scale;
      // Half a pixel of overlap hides the seams between tiles.
      const href = `${tileBase}/${t.key}.jpg`;
      return `<image class="mtile" x="${f(x)}" y="${f(y)}" width="${f(size + 0.6)}" height="${f(size + 0.6)}" preserveAspectRatio="none" href="${href}" xlink:href="${href}"/>`;
    })
    .join("");
}

/** The attribution MapTiler and OpenStreetMap require, in the map's bottom-right corner. */
export function attributionSvg(box: Box): string {
  return `<g style="pointer-events:none"><rect x="${box.x + box.w - 232}" y="${box.y + box.h - 18}" width="228" height="15" rx="3" fill="#07111e" fill-opacity="0.7"/><text x="${box.x + box.w - 8}" y="${box.y + box.h - 7}" text-anchor="end" font-size="9.5" fill="#c9d6e8">${BASEMAP_ATTRIBUTION}</text></g>`;
}

// ── Fetching and keeping tiles ───────────────────────────────────────────

let ready = new WeakSet<object>();
export function resetBasemapTables() {
  ready = new WeakSet();
}
async function ensureTable(env: Env) {
  if (ready.has(env.DB)) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS map_tiles (key TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at TEXT NOT NULL)").run();
  ready.add(env.DB);
}

export async function maptilerKey(env: Env): Promise<string | null> {
  if (env.MAPTILER_KEY) return env.MAPTILER_KEY;
  const row = await env.DB.prepare("SELECT api_key FROM map_provider_keys WHERE provider = 'maptiler'").first<{ api_key: string | null }>().catch(() => null);
  return row?.api_key || null;
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Tiles the Lens will serve: its own style, its own zooms, the inhabited world (not an open proxy). Was Africa and the
 *  Middle East only until coverage went global (Dec 2026). */
export function servable(style: string, z: number, x: number, y: number): boolean {
  if (!BASEMAP_STYLES.includes(style) || !Number.isInteger(z) || z < 0 || z > 12) return false;
  const n = 2 ** z;
  if (!(x >= 0 && x < n && y >= 0 && y < n)) return false;
  const w = (x / n) * 360 - 180, e = ((x + 1) / n) * 360 - 180;
  const north = unmercY(180 - (y / n) * 360), south = unmercY(180 - ((y + 1) / n) * 360);
  return north > -60 && south < 75;
}

/** One tile as JPEG bytes: kept in D1, or fetched from MapTiler and kept. */
export async function tileBytes(env: Env, style: string, z: number, x: number, y: number, origin: string | null, fetcher: typeof fetch = fetch): Promise<Uint8Array | null> {
  const got = await loadTiles(env, [{ key: `${style}/${z}/${x}/${y}`, z, x, y }], { origin, budget: 1, fetcher });
  const uri = got.get(`${style}/${z}/${x}/${y}`);
  if (!uri) return null;
  const bin = atob(uri.slice(uri.indexOf(",") + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * The tiles as data URIs: kept ones from D1, missing ones fetched from MapTiler (at most `budget` fetches), with the
 * site's address as the referrer, since the key is restricted to the Lens's own web addresses. Kept for 60 days.
 */
export async function loadTiles(env: Env, tiles: Tile[], opts: { origin?: string | null; budget?: number; fetcher?: typeof fetch } = {}): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const keys = [...new Set(tiles.map((t) => t.key))];
  if (!keys.length) return out;
  try {
    await ensureTable(env);
    const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
    for (let i = 0; i < keys.length; i += 50) {
      const part = keys.slice(i, i + 50);
      const r = await env.DB.prepare(`SELECT key, data FROM map_tiles WHERE fetched_at >= ? AND key IN (${part.map(() => "?").join(",")})`).bind(since, ...part).all<{ key: string; data: string }>();
      for (const row of r.results ?? []) out.set(row.key, row.data);
    }
  } catch (err) {
    console.warn("[basemap] tile cache unavailable", err);
  }
  const missing = keys.filter((k) => !out.has(k));
  if (!missing.length) return out;
  const key = await maptilerKey(env);
  if (!key) return out;
  const doFetch = opts.fetcher ?? fetch;
  let budget = opts.budget ?? 60;
  const headers: Record<string, string> = {};
  if (opts.origin) Object.assign(headers, { Origin: opts.origin, Referer: `${opts.origin}/` });
  await Promise.all(
    missing.map(async (k) => {
      if (budget-- <= 0) return;
      const [style, z, x, y] = k.split("/");
      try {
        const res = await doFetch(`https://api.maptiler.com/maps/${style}/${z}/${x}/${y}.jpg?key=${encodeURIComponent(key)}`, { headers });
        if (!res.ok) return;
        const uri = `data:image/jpeg;base64,${toBase64(await res.arrayBuffer())}`;
        out.set(k, uri);
        await env.DB.prepare("INSERT OR REPLACE INTO map_tiles (key, data, fetched_at) VALUES (?,?,?)").bind(k, uri, new Date().toISOString()).run().catch(() => undefined);
      } catch (err) {
        console.warn(`[basemap] tile ${k} not fetched`, err);
      }
    })
  );
  return out;
}
