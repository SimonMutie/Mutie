import { PROVINCES, provinceAt } from "./conflictZones";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";

/**
 * A finished, print-ready map for an AfrIntel task, as one self-contained SVG: a title block, the map (provinces
 * and country borders from the platform's own boundaries, the route and its corridor or the watched circle, towns,
 * every incident coloured by severity and shaped by source, the major ones numbered), a north arrow, a scale bar,
 * a legend, a numbered key to the major incidents, the assessment, and a footer with sources and date. No map
 * service is involved, so it renders anywhere; the page turns it into a PNG for download.
 */

export const SVG_W = 1600;
const FRAME = { x: 24, y: 104, w: 1136, h: 930 };
const PANEL = { x: 1180, y: 104, w: 396 };

export type Severity = "Critical" | "High" | "Medium" | "Low";
export const SEVERITY_COLOR: Record<Severity, string> = { Critical: "#c62828", High: "#ef6c00", Medium: "#f2b705", Low: "#5c7c8a" };

export interface MapIncident {
  lat: number;
  lon: number;
  severity: Severity;
  source: "database" | "lens";
  /** Number on the map when it is one of the major incidents. */
  n?: number;
}

export interface TaskMapInput {
  title: string;
  subtitle: string;
  /** The route as [lng, lat], or none for an area task. */
  route: [number, number][] | null;
  bufferKm: number;
  /** An area task's circle. */
  circle: { lat: number; lon: number; km: number } | null;
  endpoints: { lat: number; lon: number; label: string; tag: string }[];
  towns: { lat: number; lon: number; name: string }[];
  incidents: MapIncident[];
  key: { n: number; text: string; severity: Severity }[];
  summary: string;
  stats: string[];
  footer: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Splits text into lines of about `chars` characters. */
export function wrap(text: string, chars: number, maxLines = 99): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > chars && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    cut[maxLines - 1] = cut[maxLines - 1].replace(/\s*\S*$/, "") + "…";
    return cut;
  }
  return lines;
}

function niceKm(target: number): number {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  return steps.reduce((best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best), steps[0]);
}

export function buildTaskMap(m: TaskMapInput): string {
  // ── Extent: the route or circle with room around it, fitted to the frame. ──
  const pts: [number, number][] = m.route ? [...m.route] : m.circle ? [[m.circle.lon, m.circle.lat]] : [];
  for (const e of m.endpoints) pts.push([e.lon, e.lat]);
  let minLon = Math.min(...pts.map((p) => p[0]));
  let maxLon = Math.max(...pts.map((p) => p[0]));
  let minLat = Math.min(...pts.map((p) => p[1]));
  let maxLat = Math.max(...pts.map((p) => p[1]));
  const padDeg = Math.max((m.circle?.km ?? m.bufferKm) / 111 + 0.05, 0.12);
  minLon -= padDeg; maxLon += padDeg; minLat -= padDeg; maxLat += padDeg;
  const midLat = (minLat + maxLat) / 2;
  const k = Math.cos((midLat * Math.PI) / 180);
  let spanX = (maxLon - minLon) * k * 1.12;
  let spanY = (maxLat - minLat) * 1.12;
  if (spanX / spanY < FRAME.w / FRAME.h) spanX = spanY * (FRAME.w / FRAME.h);
  else spanY = spanX * (FRAME.h / FRAME.w);
  const cx = ((minLon + maxLon) / 2) * k;
  const cy = midLat;
  const scale = FRAME.w / spanX; // pixels per degree of latitude
  const px = (lon: number, lat: number): [number, number] => [FRAME.x + (lon * k - (cx - spanX / 2)) * scale, FRAME.y + (cy + spanY / 2 - lat) * scale];
  const kmPerPx = 111.32 / scale;
  const view = { w: (cx - spanX / 2) / k, e: (cx + spanX / 2) / k, s: cy - spanY / 2, n: cy + spanY / 2 };
  const f = (n: number) => n.toFixed(1);
  const pathOf = (coords: [number, number][]) => {
    let d = "";
    let last: [number, number] | null = null;
    for (const [lon, lat] of coords) {
      const p = px(lon, lat);
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.2) continue;
      d += `${d ? "L" : "M"}${f(p[0])},${f(p[1])}`;
      last = p;
    }
    return d;
  };

  // The numbered key runs in two columns under the map; the sheet grows to hold it.
  const KEY_COL_W = FRAME.w / 2 - 12;
  const keyLines = m.key.map((k) => wrap(k.text, 88, 3));
  const rows: number[] = [];
  for (let i = 0; i < keyLines.length; i += 2) rows.push(Math.max(keyLines[i].length, keyLines[i + 1]?.length ?? 0) * 16 + 12);
  const keyBand = m.key.length ? 46 + rows.reduce((a, b) => a + b, 0) : 0;
  const SVG_H = Math.max(FRAME.y + FRAME.h + 20 + keyBand + 92, 1130);
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${SVG_W}" height="${SVG_H}" viewBox="0 0 ${SVG_W} ${SVG_H}" font-family="Helvetica, Arial, sans-serif">`);
  out.push(`<rect width="${SVG_W}" height="${SVG_H}" fill="#ffffff"/>`);

  // ── Title block ──
  out.push(`<rect x="0" y="0" width="${SVG_W}" height="88" fill="#14213d"/>`);
  out.push(`<rect x="0" y="88" width="${SVG_W}" height="4" fill="#d4af37"/>`);
  out.push(`<text x="24" y="44" font-size="30" font-weight="700" fill="#ffffff">${esc(m.title)}</text>`);
  out.push(`<text x="24" y="74" font-size="16" fill="#d9dde6">${esc(m.subtitle)}</text>`);
  out.push(`<text x="${SVG_W - 24}" y="44" font-size="15" font-weight="700" fill="#d4af37" text-anchor="end">THE LENS</text>`);
  out.push(`<text x="${SVG_W - 24}" y="66" font-size="12" fill="#d9dde6" text-anchor="end">Afrilens Consulting</text>`);

  // ── Map frame ──
  out.push(`<defs><clipPath id="frame"><rect x="${FRAME.x}" y="${FRAME.y}" width="${FRAME.w}" height="${FRAME.h}"/></clipPath></defs>`);
  out.push(`<rect x="${FRAME.x}" y="${FRAME.y}" width="${FRAME.w}" height="${FRAME.h}" fill="#dce8f2"/>`);
  out.push(`<g clip-path="url(#frame)">`);
  const inView = PROVINCES.filter((p) => !(p.bbox[2] < view.w || p.bbox[0] > view.e || p.bbox[3] < view.s || p.bbox[1] > view.n));
  // The countries the route or area runs through are drawn lighter than their neighbours.
  const sample = m.route ? m.route.filter((_, i) => i % Math.max(1, Math.floor(m.route!.length / 60)) === 0) : [];
  const routeCountries = new Set([...m.endpoints.map((e) => [e.lon, e.lat] as [number, number]), ...sample, ...(m.circle ? [[m.circle.lon, m.circle.lat] as [number, number]] : [])].map(([lon, lat]) => provinceAt(lat, lon)?.country).filter((c): c is string => !!c));
  for (const p of inView) {
    const d = p.rings.map((r) => pathOf(r) + "Z").join("");
    out.push(`<path d="${d}" fill="${routeCountries.has(p.country) ? "#f6f3ec" : "#ebe7dd"}" stroke="#b8b0a2" stroke-width="0.8" fill-rule="evenodd"/>`);
  }
  // Country names at the middle of each country's provinces in view.
  const byCountry = new Map<string, { x: number; y: number; n: number }>();
  for (const p of inView) {
    const [a, b, c2, d] = p.bbox;
    const [x, y] = px((Math.max(a, view.w) + Math.min(c2, view.e)) / 2, (Math.max(b, view.s) + Math.min(d, view.n)) / 2);
    const cur = byCountry.get(p.country) ?? { x: 0, y: 0, n: 0 };
    byCountry.set(p.country, { x: cur.x + x, y: cur.y + y, n: cur.n + 1 });
  }
  for (const [code, v] of byCountry) {
    const label = (AFRICA_GEO_COUNTRIES[code]?.name ?? code).toUpperCase();
    const half = label.length * 9;
    const lx = Math.min(FRAME.x + FRAME.w - half - 10, Math.max(FRAME.x + half + 10, v.x / v.n));
    const ly = Math.min(FRAME.y + FRAME.h - 40, Math.max(FRAME.y + 40, v.y / v.n));
    out.push(`<text x="${f(lx)}" y="${f(ly)}" font-size="22" font-weight="700" fill="#a89f8f" fill-opacity="0.55" text-anchor="middle" letter-spacing="4">${esc(label)}</text>`);
  }

  // Corridor and route, or the watched circle.
  if (m.route) {
    const d = pathOf(m.route);
    const corridorPx = Math.max(6, (2 * m.bufferKm) / kmPerPx);
    out.push(`<path d="${d}" fill="none" stroke="#c62828" stroke-opacity="0.16" stroke-width="${f(corridorPx)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#14213d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  if (m.circle) {
    const [x, y] = px(m.circle.lon, m.circle.lat);
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(m.circle.km / kmPerPx)}" fill="#c62828" fill-opacity="0.08" stroke="#c62828" stroke-width="2" stroke-dasharray="8 5"/>`);
  }

  // Incidents: lesser ones first, so the serious ones sit on top.
  const order: Severity[] = ["Low", "Medium", "High", "Critical"];
  for (const i of [...m.incidents].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity))) {
    const [x, y] = px(i.lon, i.lat);
    const c = SEVERITY_COLOR[i.severity];
    if (i.source === "lens") out.push(`<rect x="${f(x - 4.5)}" y="${f(y - 4.5)}" width="9" height="9" transform="rotate(45 ${f(x)} ${f(y)})" fill="${c}" stroke="#ffffff" stroke-width="1"/>`);
    else out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="4.6" fill="${c}" fill-opacity="0.9" stroke="#ffffff" stroke-width="1"/>`);
  }
  // Numbered callouts for the major incidents, pushed off the point so the point stays visible.
  const placed: [number, number][] = [];
  for (const i of m.incidents.filter((x) => x.n != null).sort((a, b) => (a.n ?? 0) - (b.n ?? 0))) {
    const [x, y] = px(i.lon, i.lat);
    let best: [number, number] = [x + 22, y - 22];
    for (const [dx, dy] of [[22, -22], [-22, -22], [22, 22], [-22, 22], [34, 0], [-34, 0], [0, -34], [0, 34], [44, -44], [-44, -44], [44, 44], [-44, 44]]) {
      const cand: [number, number] = [x + dx, y + dy];
      if (placed.every((p) => Math.hypot(p[0] - cand[0], p[1] - cand[1]) > 24)) {
        best = cand;
        break;
      }
    }
    placed.push(best);
    out.push(`<line x1="${f(x)}" y1="${f(y)}" x2="${f(best[0])}" y2="${f(best[1])}" stroke="#14213d" stroke-width="1.3"/>`);
    out.push(`<circle cx="${f(best[0])}" cy="${f(best[1])}" r="11" fill="#14213d" stroke="${SEVERITY_COLOR[i.severity]}" stroke-width="2.5"/>`);
    out.push(`<text x="${f(best[0])}" y="${f(best[1] + 4.5)}" font-size="12" font-weight="700" fill="#ffffff" text-anchor="middle">${i.n}</text>`);
  }

  // Towns.
  for (const t of m.towns) {
    const [x, y] = px(t.lon, t.lat);
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="3" fill="#ffffff" stroke="#3d3d3d" stroke-width="1.2"/>`);
    out.push(`<text x="${f(x + 6)}" y="${f(y - 5)}" font-size="13" fill="#333" stroke="#ffffff" stroke-width="3" paint-order="stroke">${esc(t.name)}</text>`);
  }

  // Start and end.
  for (const e of m.endpoints) {
    const [x, y] = px(e.lon, e.lat);
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="13" fill="#1b5e20" stroke="#ffffff" stroke-width="2.5"/>`);
    out.push(`<text x="${f(x)}" y="${f(y + 5)}" font-size="13" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(e.tag)}</text>`);
    out.push(`<text x="${f(x + 18)}" y="${f(y + 5)}" font-size="16" font-weight="700" fill="#1b5e20" stroke="#ffffff" stroke-width="4" paint-order="stroke">${esc(e.label)}</text>`);
  }
  out.push(`</g>`);
  out.push(`<rect x="${FRAME.x}" y="${FRAME.y}" width="${FRAME.w}" height="${FRAME.h}" fill="none" stroke="#14213d" stroke-width="1.5"/>`);

  // Graticule ticks on the frame edge.
  const step = spanY > 8 ? 2 : spanY > 3 ? 1 : 0.5;
  for (let lat = Math.ceil(view.s / step) * step; lat <= view.n; lat += step) {
    const [, y] = px(view.w, lat);
    out.push(`<text x="${FRAME.x + 4}" y="${f(y - 3)}" font-size="10" fill="#555">${Math.abs(lat).toFixed(step < 1 ? 1 : 0)}°${lat >= 0 ? "N" : "S"}</text>`);
  }
  for (let lon = Math.ceil(view.w / step) * step; lon <= view.e; lon += step) {
    const [x] = px(lon, view.s);
    out.push(`<text x="${f(x)}" y="${FRAME.y + FRAME.h - 6}" font-size="10" fill="#555" text-anchor="middle">${Math.abs(lon).toFixed(step < 1 ? 1 : 0)}°${lon >= 0 ? "E" : "W"}</text>`);
  }

  // North arrow (top right of the frame).
  const na = { x: FRAME.x + FRAME.w - 58, y: FRAME.y + 26 };
  out.push(`<g><circle cx="${na.x}" cy="${na.y + 30}" r="30" fill="#ffffff" fill-opacity="0.85" stroke="#14213d" stroke-width="1"/>`);
  out.push(`<path d="M${na.x},${na.y + 4} L${na.x + 12},${na.y + 44} L${na.x},${na.y + 36} Z" fill="#14213d"/><path d="M${na.x},${na.y + 4} L${na.x - 12},${na.y + 44} L${na.x},${na.y + 36} Z" fill="#ffffff" stroke="#14213d" stroke-width="1"/>`);
  out.push(`<text x="${na.x}" y="${na.y + 2}" font-size="14" font-weight="700" fill="#14213d" text-anchor="middle">N</text></g>`);

  // Scale bar (bottom left).
  const barKm = niceKm(180 * kmPerPx);
  const barPx = barKm / kmPerPx;
  const sb = { x: FRAME.x + 18, y: FRAME.y + FRAME.h - 34 };
  out.push(`<rect x="${sb.x - 8}" y="${sb.y - 22}" width="${f(barPx + 70)}" height="40" fill="#ffffff" fill-opacity="0.85"/>`);
  out.push(`<rect x="${sb.x}" y="${sb.y}" width="${f(barPx / 2)}" height="7" fill="#14213d"/><rect x="${f(sb.x + barPx / 2)}" y="${sb.y}" width="${f(barPx / 2)}" height="7" fill="#ffffff" stroke="#14213d"/>`);
  out.push(`<text x="${sb.x}" y="${sb.y - 6}" font-size="11" fill="#14213d">0</text><text x="${f(sb.x + barPx / 2)}" y="${sb.y - 6}" font-size="11" fill="#14213d" text-anchor="middle">${barKm / 2}</text><text x="${f(sb.x + barPx)}" y="${sb.y - 6}" font-size="11" fill="#14213d" text-anchor="middle">${barKm} km</text>`);

  // ── Side panel: legend, statistics, key, assessment ──
  let y = PANEL.y;
  const heading = (t: string) => {
    out.push(`<text x="${PANEL.x}" y="${y + 16}" font-size="14" font-weight="700" fill="#14213d" letter-spacing="1">${esc(t.toUpperCase())}</text>`);
    out.push(`<rect x="${PANEL.x}" y="${y + 22}" width="${PANEL.w}" height="1.5" fill="#d4af37"/>`);
    y += 36;
  };
  heading("Legend");
  const row = (draw: string, label: string) => {
    out.push(draw.replace(/\{x\}/g, String(PANEL.x + 10)).replace(/\{y\}/g, String(y)));
    out.push(`<text x="${PANEL.x + 30}" y="${y + 4.5}" font-size="13" fill="#222">${esc(label)}</text>`);
    y += 21;
  };
  if (m.route) {
    row(`<line x1="{x}" y1="{y}" x2="${PANEL.x + 22}" y2="{y}" stroke="#14213d" stroke-width="3" transform="translate(-10 0)"/>`, "Route (main road)");
    row(`<rect x="${PANEL.x}" y="${y - 7}" width="22" height="14" fill="#c62828" fill-opacity="0.16"/>`, `Corridor, ${m.bufferKm} km each side of the road`);
  }
  if (m.circle) row(`<circle cx="{x}" cy="{y}" r="7" fill="#c62828" fill-opacity="0.08" stroke="#c62828" stroke-dasharray="3 2"/>`, `Watched area, ${m.circle.km} km radius`);
  for (const s of ["Critical", "High", "Medium", "Low"] as Severity[]) row(`<circle cx="{x}" cy="{y}" r="5" fill="${SEVERITY_COLOR[s]}"/>`, `${s} severity`);
  row(`<circle cx="{x}" cy="{y}" r="5" fill="#888"/>`, "Incident from your incident database");
  row(`<rect x="${PANEL.x + 5.5}" y="${y - 4.5}" width="9" height="9" transform="rotate(45 ${PANEL.x + 10} ${y})" fill="#888"/>`, "Incident from the Lens's own monitoring");
  row(`<circle cx="{x}" cy="{y}" r="9" fill="#14213d"/><text x="${PANEL.x + 10}" y="${y + 4}" font-size="10" font-weight="700" fill="#fff" text-anchor="middle">1</text>`, "Major incident (see key)");
  row(`<circle cx="{x}" cy="{y}" r="8" fill="#1b5e20"/>`, "Start (A) and destination (B)");
  y += 6;

  heading("Summary");
  for (const s of m.stats) {
    for (const l of wrap(s, 54)) {
      out.push(`<text x="${PANEL.x}" y="${y + 4}" font-size="13" fill="#222">${esc(l)}</text>`);
      y += 17;
    }
  }
  y += 8;

  if (m.summary) {
    heading("Assessment");
    const room = Math.max(2, Math.floor((FRAME.y + FRAME.h - y) / 16));
    for (const l of wrap(m.summary, 56, room)) {
      out.push(`<text x="${PANEL.x}" y="${y + 4}" font-size="12.5" fill="#222">${esc(l)}</text>`);
      y += 16;
    }
  }

  // ── Key to the major incidents, under the map ──
  if (m.key.length) {
    let ky = FRAME.y + FRAME.h + 20;
    out.push(`<text x="${FRAME.x}" y="${ky + 16}" font-size="14" font-weight="700" fill="#14213d" letter-spacing="1">MAJOR INCIDENTS (numbered on the map, in order along the route)</text>`);
    out.push(`<rect x="${FRAME.x}" y="${ky + 22}" width="${FRAME.w}" height="1.5" fill="#d4af37"/>`);
    ky += 42;
    for (let i = 0; i < m.key.length; i += 2) {
      for (const j of [i, i + 1]) {
        const item = m.key[j];
        if (!item) continue;
        const x = FRAME.x + (j % 2) * (KEY_COL_W + 24);
        out.push(`<circle cx="${x + 11}" cy="${ky + 6}" r="11" fill="#14213d" stroke="${SEVERITY_COLOR[item.severity]}" stroke-width="2.5"/><text x="${x + 11}" y="${ky + 10.5}" font-size="11.5" font-weight="700" fill="#fff" text-anchor="middle">${item.n}</text>`);
        keyLines[j].forEach((l, li) => out.push(`<text x="${x + 30}" y="${ky + 11 + li * 16}" font-size="13" fill="#222">${esc(l)}</text>`));
      }
      ky += rows[i / 2];
    }
  }

  // ── Footer ──
  out.push(`<rect x="0" y="${SVG_H - 82}" width="${SVG_W}" height="82" fill="#f3f1ec"/>`);
  wrap(m.footer, 210, 4).forEach((l, i) => out.push(`<text x="24" y="${SVG_H - 58 + i * 17}" font-size="12" fill="#444">${esc(l)}</text>`));
  out.push(`</svg>`);
  return out.join("\n");
}
