import { PROVINCES, provinceAt } from "./conflictZones";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
import { CLASS_INFO, CLASS_ORDER, type IncidentClass } from "./incidentClass";

/**
 * Print-ready maps for AfrIntel, as self-contained SVG (no map service involved, so they render anywhere and the
 * page turns them into PNG). Two pieces:
 *
 *   renderMap      the map itself for any frame: provinces and borders, an optional choropleth, the route coloured
 *                  by risk with its corridor (or a watched circle), towns, every incident coloured by its kind and
 *                  sized by severity, and the major incidents annotated as callout cards with leader lines, placed
 *                  so they never overlap each other and keep clear of the route and the incidents; north arrow and
 *                  scale bar.
 *   buildTaskMap   the full sheet for a route or area task: title block, the map, and a side panel with the overall
 *                  risk rating, the risk profile along the route, the legend, key figures and the assessment.
 *
 * Every group carries data-layer so the viewer can switch layers on and off.
 */

export const SVG_W = 1600;
const FRAME = { x: 24, y: 104, w: 1136, h: 930 };
const PANEL = { x: 1180, y: 104, w: 396 };

export type Severity = "Critical" | "High" | "Medium" | "Low";
export const SEVERITY_COLOR: Record<Severity, string> = { Critical: "#c62828", High: "#ef6c00", Medium: "#f2b705", Low: "#5c7c8a" };
export const SEVERITY_R: Record<Severity, number> = { Critical: 7.5, High: 6, Medium: 4.8, Low: 3.8 };

export type RiskLevel = "Extreme" | "High" | "Moderate" | "Low";
export const RISK_LEVELS: RiskLevel[] = ["Extreme", "High", "Moderate", "Low"];
export const RISK_COLOR: Record<RiskLevel, string> = { Extreme: "#b71c1c", High: "#ef6c00", Moderate: "#f9a825", Low: "#2e7d32" };
/** The risk colours as map fills: strong enough to read at a glance, light enough for labels and points on top. */
export const RISK_TINT: Record<RiskLevel, string> = { Extreme: "#d9534f", High: "#f39a4a", Moderate: "#f8d66d", Low: "#a8d5a2" };

export interface MapIncident {
  lat: number;
  lon: number;
  severity: Severity;
  source: "database" | "lens";
  cls: IncidentClass;
}

/** A major incident, annotated on the map as a card with a leader line. */
export interface Callout {
  n: number;
  lat: number;
  lon: number;
  cls: IncidentClass;
  severity: Severity;
  /** "12 Mar 2026" */
  date: string;
  place: string;
  /** What happened, in a sentence or two. */
  text: string;
  /** "4 killed · 2 injured", or empty. */
  toll: string;
}

export interface RiskSegment {
  fromKm: number;
  toKm: number;
  level: RiskLevel;
  count: number;
}

export interface MapLayersInput {
  route: [number, number][] | null;
  bufferKm: number;
  circle: { lat: number; lon: number; km: number } | null;
  /** Extent to show when there is no route or circle (west, south, east, north). */
  extent?: [number, number, number, number];
  endpoints: { lat: number; lon: number; label: string; tag: string }[];
  towns: { lat: number; lon: number; name: string }[];
  incidents: MapIncident[];
  callouts: Callout[];
  /** The route coloured by risk along it, by km from the start. */
  riskProfile?: RiskSegment[];
  /** Province shading by count ("CC|Name" → count), for a country analysis. */
  choropleth?: Map<string, number>;
  /** Countries to draw lighter than their neighbours, when there is no route. */
  focusCountries?: string[];
  /** Province shading by risk level ("CC|Name" → level), for a risk map; "none" for no reported incidents. */
  riskFill?: Map<string, RiskLevel | "none">;
}

export interface TaskMapInput extends MapLayersInput {
  title: string;
  subtitle: string;
  risk: { level: RiskLevel; rationale: string } | null;
  routeKm: number | null;
  summary: string;
  stats: string[];
  footer: string;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Splits text into lines of about `chars` characters. */
export function wrap(text: string, chars: number, maxLines = 99): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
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

const f = (n: number) => n.toFixed(1);
type Box = { x: number; y: number; w: number; h: number };
const overlaps = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const inside = (x: number, y: number, b: Box) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/** Does the segment p→q pass through the box? */
function segHitsBox(p: [number, number], q: [number, number], b: Box): boolean {
  for (let t = 0; t <= 1; t += 0.05) if (inside(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, b)) return true;
  return false;
}
/** Do segments a→b and c→d cross? */
function segsCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const o = (p: [number, number], q: [number, number], r: [number, number]) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
/** The point on the box's edge nearest to (x, y). */
function nearestOnBox(x: number, y: number, b: Box): [number, number] {
  return [Math.max(b.x, Math.min(b.x + b.w, x)), Math.max(b.y, Math.min(b.y + b.h, y))];
}

const CARD_W = 236;
const CARD_CHARS = 38;

function cardLines(c: Callout, bodyLines: number) {
  const body = wrap(c.text, CARD_CHARS, bodyLines);
  const h = 24 + 8 + 15 + body.length * 14 + (c.toll ? 16 : 0) + 8;
  return { body, h };
}

let mapSeq = 0;

/** Draws the map into the frame and returns its SVG elements. */
export function renderMap(m: MapLayersInput, FR: Box, opts: { gratTicks?: boolean } = {}): string[] {
  const id = `m${++mapSeq}`;
  // ── Extent ──
  const pts: [number, number][] = m.route ? [...m.route] : m.circle ? [[m.circle.lon, m.circle.lat]] : [];
  for (const e of m.endpoints) pts.push([e.lon, e.lat]);
  let minLon: number, maxLon: number, minLat: number, maxLat: number;
  if (pts.length) {
    minLon = Math.min(...pts.map((p) => p[0]));
    maxLon = Math.max(...pts.map((p) => p[0]));
    minLat = Math.min(...pts.map((p) => p[1]));
    maxLat = Math.max(...pts.map((p) => p[1]));
    const padDeg = Math.max((m.circle?.km ?? m.bufferKm) / 111 + 0.05, 0.12);
    minLon -= padDeg; maxLon += padDeg; minLat -= padDeg; maxLat += padDeg;
  } else {
    [minLon, minLat, maxLon, maxLat] = m.extent ?? [20, -5, 40, 15];
  }
  const midLat = (minLat + maxLat) / 2;
  const k = Math.cos((midLat * Math.PI) / 180);
  // Room around the route for the callout cards.
  const room = m.callouts.length ? 1.32 : 1.12;
  let spanX = (maxLon - minLon) * k * room;
  let spanY = (maxLat - minLat) * room;
  if (spanX / spanY < FR.w / FR.h) spanX = spanY * (FR.w / FR.h);
  else spanY = spanX * (FR.h / FR.w);
  const cx = ((minLon + maxLon) / 2) * k;
  const cy = midLat;
  const scale = FR.w / spanX;
  const px = (lon: number, lat: number): [number, number] => [FR.x + (lon * k - (cx - spanX / 2)) * scale, FR.y + (cy + spanY / 2 - lat) * scale];
  const kmPerPx = 111.32 / scale;
  const view = { w: (cx - spanX / 2) / k, e: (cx + spanX / 2) / k, s: cy - spanY / 2, n: cy + spanY / 2 };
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

  const out: string[] = [];
  out.push(`<defs><clipPath id="${id}clip"><rect x="${FR.x}" y="${FR.y}" width="${FR.w}" height="${FR.h}"/></clipPath>`);
  out.push(`<filter id="${id}shadow" x="-10%" y="-10%" width="130%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#0b1220" flood-opacity="0.28"/></filter></defs>`);
  out.push(`<rect x="${FR.x}" y="${FR.y}" width="${FR.w}" height="${FR.h}" fill="#d6e4ef"/>`);
  out.push(`<g clip-path="url(#${id}clip)">`);

  // ── Base: provinces, shaded by count for an analysis ──
  const inView = PROVINCES.filter((p) => !(p.bbox[2] < view.w || p.bbox[0] > view.e || p.bbox[3] < view.s || p.bbox[1] > view.n));
  const sample = m.route ? m.route.filter((_, i) => i % Math.max(1, Math.floor(m.route!.length / 60)) === 0) : [];
  const focus = new Set([
    ...(m.focusCountries ?? []),
    ...[...m.endpoints.map((e) => [e.lon, e.lat] as [number, number]), ...sample, ...(m.circle ? [[m.circle.lon, m.circle.lat] as [number, number]] : [])].map(([lon, lat]) => provinceAt(lat, lon)?.country).filter((c): c is string => !!c),
  ]);
  const maxCount = m.choropleth ? Math.max(1, ...m.choropleth.values()) : 1;
  out.push(`<g data-layer="base">`);
  for (const p of inView) {
    const d = p.rings.map((r) => pathOf(r) + "Z").join("");
    let fill = focus.has(p.country) ? "#f7f4ec" : "#e7e2d6";
    const n = m.choropleth?.get(`${p.country}|${p.name}`);
    const risk = m.riskFill?.get(`${p.country}|${p.name}`);
    if (risk && risk !== "none") fill = RISK_TINT[risk];
    else if (risk === "none") fill = "#eef1ee";
    else if (n) {
      const t = Math.sqrt(n / maxCount);
      fill = `rgb(${Math.round(253 - t * 70)},${Math.round(224 - t * 170)},${Math.round(196 - t * 160)})`;
    }
    out.push(`<path d="${d}" fill="${fill}" stroke="${focus.has(p.country) ? "#a99f8d" : "#bdb4a4"}" stroke-width="${focus.has(p.country) ? 0.9 : 0.6}" fill-rule="evenodd"/>`);
  }
  out.push(`</g>`);
  // Province names inside the focus countries for an analysis map; country names otherwise.
  out.push(`<g data-layer="labels">`);
  if (m.choropleth || m.riskFill) {
    for (const p of inView.filter((q) => focus.has(q.country))) {
      const [a, b, c2, d] = p.bbox;
      const [x1, y1] = px(a, d);
      const [x2, y2] = px(c2, b);
      if (x2 - x1 < 60 || y2 - y1 < 26) continue;
      const [x, y] = px((a + c2) / 2, (b + d) / 2);
      out.push(`<text x="${f(x)}" y="${f(y)}" font-size="11" fill="#5d5546" fill-opacity="0.85" text-anchor="middle" stroke="#ffffff" stroke-opacity="0.6" stroke-width="2.5" paint-order="stroke">${esc(p.name)}</text>`);
    }
  }
  const byCountry = new Map<string, { x: number; y: number; n: number }>();
  for (const p of inView) {
    const [a, b, c2, d] = p.bbox;
    const [x, y] = px((Math.max(a, view.w) + Math.min(c2, view.e)) / 2, (Math.max(b, view.s) + Math.min(d, view.n)) / 2);
    const cur = byCountry.get(p.country) ?? { x: 0, y: 0, n: 0 };
    byCountry.set(p.country, { x: cur.x + x, y: cur.y + y, n: cur.n + 1 });
  }
  for (const [code, v] of byCountry) {
    if ((m.choropleth || m.riskFill) && focus.has(code)) continue;
    const label = (AFRICA_GEO_COUNTRIES[code]?.name ?? code).toUpperCase();
    const half = label.length * 9;
    const lx = Math.min(FR.x + FR.w - half - 10, Math.max(FR.x + half + 10, v.x / v.n));
    const ly = Math.min(FR.y + FR.h - 40, Math.max(FR.y + 40, v.y / v.n));
    out.push(`<text x="${f(lx)}" y="${f(ly)}" font-size="22" font-weight="700" fill="#a89f8f" fill-opacity="0.5" text-anchor="middle" letter-spacing="4">${esc(label)}</text>`);
  }
  out.push(`</g>`);

  // ── Route, coloured by risk, and its corridor; or the watched circle ──
  const routePx: [number, number][] = [];
  if (m.route) {
    const d = pathOf(m.route);
    const corridorPx = Math.max(6, (2 * m.bufferKm) / kmPerPx);
    out.push(`<g data-layer="corridor"><path d="${d}" fill="none" stroke="#14213d" stroke-opacity="0.12" stroke-width="${f(corridorPx)}" stroke-linecap="round" stroke-linejoin="round"/></g>`);
    out.push(`<g data-layer="route"><path d="${d}" fill="none" stroke="#ffffff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (m.riskProfile?.length) {
      // Split the route by km and draw each stretch in its risk colour.
      let cum = 0;
      let seg = 0;
      let cur: [number, number][] = [m.route[0]];
      const flush = (level: RiskLevel) => cur.length > 1 && out.push(`<path d="${pathOf(cur)}" fill="none" stroke="${RISK_COLOR[level]}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`);
      for (let i = 1; i < m.route.length; i++) {
        const [a, b] = [m.route[i - 1], m.route[i]];
        cum += Math.hypot((b[0] - a[0]) * 111.32 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 110.57);
        cur.push(b);
        while (seg < m.riskProfile.length - 1 && cum >= m.riskProfile[seg].toKm) {
          flush(m.riskProfile[seg].level);
          cur = [b];
          seg++;
        }
      }
      flush(m.riskProfile[Math.min(seg, m.riskProfile.length - 1)].level);
    } else out.push(`<path d="${d}" fill="none" stroke="#14213d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${d}" fill="none" stroke="#14213d" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="2 5"/></g>`);
    for (let i = 0; i < m.route.length; i += Math.max(1, Math.floor(m.route.length / 400))) routePx.push(px(m.route[i][0], m.route[i][1]));
  }
  if (m.circle) {
    const [x, y] = px(m.circle.lon, m.circle.lat);
    out.push(`<g data-layer="corridor"><circle cx="${f(x)}" cy="${f(y)}" r="${f(m.circle.km / kmPerPx)}" fill="#14213d" fill-opacity="0.06" stroke="#14213d" stroke-width="2" stroke-dasharray="8 5"/></g>`);
  }

  // ── Towns ──
  const reserved: Box[] = [];
  out.push(`<g data-layer="towns">`);
  for (const t of m.towns) {
    const [x, y] = px(t.lon, t.lat);
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="3" fill="#ffffff" stroke="#3d3d3d" stroke-width="1.2"/>`);
    out.push(`<text x="${f(x + 6)}" y="${f(y - 5)}" font-size="13" fill="#2b2b2b" stroke="#ffffff" stroke-width="3" paint-order="stroke">${esc(t.name)}</text>`);
  }
  out.push(`</g>`);

  // ── Incidents: lesser first so the serious sit on top; the kind gives the colour, severity the size ──
  const order: Severity[] = ["Low", "Medium", "High", "Critical"];
  const incPx: [number, number][] = [];
  out.push(`<g data-layer="incidents">`);
  for (const i of [...m.incidents].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity))) {
    const [x, y] = px(i.lon, i.lat);
    incPx.push([x, y]);
    const c = CLASS_INFO[i.cls].color;
    const r = SEVERITY_R[i.severity];
    const cls = `data-cls="${i.cls}"`;
    if (i.source === "lens") out.push(`<rect ${cls} x="${f(x - r)}" y="${f(y - r)}" width="${f(r * 2)}" height="${f(r * 2)}" transform="rotate(45 ${f(x)} ${f(y)})" fill="${c}" fill-opacity="0.92" stroke="#ffffff" stroke-width="1.2"/>`);
    else out.push(`<circle ${cls} cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c}" fill-opacity="0.9" stroke="#ffffff" stroke-width="1.2"/>`);
  }
  out.push(`</g>`);

  // ── Start and end ──
  out.push(`<g data-layer="endpoints">`);
  for (const e of m.endpoints) {
    const [x, y] = px(e.lon, e.lat);
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="13" fill="#14213d" stroke="#ffffff" stroke-width="2.5"/>`);
    out.push(`<text x="${f(x)}" y="${f(y + 5)}" font-size="13" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(e.tag)}</text>`);
    out.push(`<text x="${f(x + 18)}" y="${f(y + 5)}" font-size="16" font-weight="700" fill="#14213d" stroke="#ffffff" stroke-width="4" paint-order="stroke">${esc(e.label)}</text>`);
    reserved.push({ x: x - 16, y: y - 16, w: 32 + 18 + e.label.length * 9, h: 32 });
  }
  out.push(`</g>`);

  // North arrow and scale bar boxes are kept clear of callouts.
  const na = { x: FR.x + FR.w - 58, y: FR.y + 26 };
  reserved.push({ x: na.x - 34, y: na.y - 14, w: 68, h: 80 });
  const barKm = niceKm(180 * kmPerPx);
  const barPx = barKm / kmPerPx;
  const sb = { x: FR.x + 18, y: FR.y + FR.h - 34 };
  reserved.push({ x: sb.x - 8, y: sb.y - 22, w: barPx + 70, h: 40 });

  // ── Callouts: the most serious placed first, each in the free spot that is nearest and covers least ──
  const placed: { c: Callout; box: Box; pt: [number, number]; body: string[]; end: [number, number] }[] = [];
  const margin = 8;
  const inner: Box = { x: FR.x + margin, y: FR.y + margin, w: FR.w - margin * 2, h: FR.h - margin * 2 };
  const angles = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
  const radii = [56, 90, 130, 180, 240, 310, 400, 520];
  const sevRank: Record<Severity, number> = { Critical: 3, High: 2, Medium: 1, Low: 0 };
  for (const c of [...m.callouts].sort((a, b) => sevRank[b.severity] - sevRank[a.severity] || a.n - b.n)) {
    const pt = px(c.lon, c.lat);
    let best: { box: Box; score: number; body: string[] } | null = null;
    for (const bodyLines of [4, 2]) {
      const { body, h } = cardLines(c, bodyLines);
      for (const r of radii) {
        for (const a of angles) {
          const ax = pt[0] + Math.cos(a) * r;
          const ay = pt[1] + Math.sin(a) * r;
          const cos = Math.cos(a), sin = Math.sin(a);
          const x = cos > 0.35 ? ax : cos < -0.35 ? ax - CARD_W : ax - CARD_W / 2;
          const y = sin > 0.35 ? ay : sin < -0.35 ? ay - h : ay - h / 2;
          const box: Box = { x, y, w: CARD_W, h };
          if (box.x < inner.x || box.y < inner.y || box.x + box.w > inner.x + inner.w || box.y + box.h > inner.y + inner.h) continue;
          if (placed.some((p) => overlaps(p.box, box, 10)) || reserved.some((b) => overlaps(b, box, 4))) continue;
          if (inside(pt[0], pt[1], { x: box.x - 6, y: box.y - 6, w: box.w + 12, h: box.h + 12 })) continue;
          const end = nearestOnBox(pt[0], pt[1], box);
          if (placed.some((p) => segHitsBox(pt, end, p.box))) continue;
          let cover = 0;
          for (const q of routePx) if (inside(q[0], q[1], box)) cover += 7;
          for (const p of placed) if (segsCross(pt, end, p.pt, p.end)) cover += 120;
          for (const q of incPx) if (inside(q[0], q[1], box)) cover += 6;
          for (const p of placed) if (inside(p.pt[0], p.pt[1], box)) cover += 40;
          const score = r * 0.5 + cover;
          if (!best || score < best.score) best = { box, score, body };
        }
        if (best && best.score < r * 0.5 + 30) break; // close and nearly clear: good enough
      }
      if (best) break;
    }
    if (best) placed.push({ c, box: best.box, pt, body: best.body, end: nearestOnBox(pt[0], pt[1], best.box) });
  }
  out.push(`<g data-layer="annotations">`);
  for (const p of placed) {
    const col = CLASS_INFO[p.c.cls].color;
    // The map editor (TaskMapViewer) moves a callout's box (data-box) and redraws its leader (data-leader) from the
    // incident (data-ax, data-ay) to the nearest point of the box.
    out.push(`<g data-cls="${p.c.cls}" data-callout="1" data-ax="${f(p.pt[0])}" data-ay="${f(p.pt[1])}">`);
    const [ex, ey] = nearestOnBox(p.pt[0], p.pt[1], p.box);
    out.push(`<circle cx="${f(p.pt[0])}" cy="${f(p.pt[1])}" r="${f(SEVERITY_R[p.c.severity] + 4)}" fill="none" stroke="${col}" stroke-width="2"/>`);
    out.push(`<line data-leader="1" x1="${f(p.pt[0])}" y1="${f(p.pt[1])}" x2="${f(ex)}" y2="${f(ey)}" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>`);
    out.push(`<line data-leader="1" x1="${f(p.pt[0])}" y1="${f(p.pt[1])}" x2="${f(ex)}" y2="${f(ey)}" stroke="${col}" stroke-width="1.8" stroke-linecap="round"/>`);
    out.push(`<circle data-leader-end="1" cx="${f(ex)}" cy="${f(ey)}" r="2.6" fill="${col}"/>`);
    const { x, y, w, h } = p.box;
    out.push(`<g data-box="1" data-bx="${f(x)}" data-by="${f(y)}" data-bw="${w}" data-bh="${h}">`);
    out.push(`<g filter="url(#${id}shadow)"><rect x="${f(x)}" y="${f(y)}" width="${w}" height="${h}" rx="6" fill="#ffffff" stroke="${col}" stroke-opacity="0.55" stroke-width="1"/></g>`);
    out.push(`<path d="M${f(x)},${f(y + 24)} V${f(y + 6)} Q${f(x)},${f(y)} ${f(x + 6)},${f(y)} H${f(x + w - 6)} Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + 6)} V${f(y + 24)} Z" fill="${col}"/>`);
    out.push(`<circle cx="${f(x + 13)}" cy="${f(y + 12)}" r="8.5" fill="#ffffff"/><text x="${f(x + 13)}" y="${f(y + 16)}" font-size="10.5" font-weight="700" fill="${col}" text-anchor="middle">${p.c.n}</text>`);
    const kind = CLASS_INFO[p.c.cls].short;
    out.push(`<text x="${f(x + 27)}" y="${f(y + 16.5)}" font-size="11.5" font-weight="700" fill="#ffffff">${esc(p.c.date)}</text>`);
    out.push(`<text x="${f(x + w - 8)}" y="${f(y + 16.5)}" font-size="10" font-weight="600" fill="#ffffff" fill-opacity="0.92" text-anchor="end" letter-spacing="0.4">${esc(kind.toUpperCase().slice(0, 22))}</text>`);
    let ty = y + 24 + 18;
    out.push(`<text x="${f(x + 9)}" y="${f(ty)}" font-size="12" font-weight="700" fill="#14213d">${esc(p.c.place.slice(0, 40))}</text>`);
    ty += 15;
    for (const l of p.body) {
      out.push(`<text x="${f(x + 9)}" y="${f(ty)}" font-size="11.5" fill="#333">${esc(l)}</text>`);
      ty += 14;
    }
    if (p.c.toll) out.push(`<text x="${f(x + 9)}" y="${f(ty + 2)}" font-size="11.5" font-weight="700" fill="${SEVERITY_COLOR[p.c.severity] === SEVERITY_COLOR.Medium ? "#8a6400" : SEVERITY_COLOR[p.c.severity]}">${esc(p.c.toll)}</text>`);
    out.push(`</g></g>`);
  }
  out.push(`</g>`);
  out.push(`</g>`);
  out.push(`<rect x="${FR.x}" y="${FR.y}" width="${FR.w}" height="${FR.h}" fill="none" stroke="#14213d" stroke-width="1.5"/>`);

  // Graticule ticks on the frame edge.
  if (opts.gratTicks !== false) {
    const step = spanY > 8 ? 2 : spanY > 3 ? 1 : 0.5;
    out.push(`<g data-layer="grid">`);
    for (let lat = Math.ceil(view.s / step) * step; lat <= view.n; lat += step) {
      const [, y] = px(view.w, lat);
      out.push(`<text x="${FR.x + 4}" y="${f(y - 3)}" font-size="10" fill="#555">${Math.abs(lat).toFixed(step < 1 ? 1 : 0)}°${lat >= 0 ? "N" : "S"}</text>`);
    }
    for (let lon = Math.ceil(view.w / step) * step; lon <= view.e; lon += step) {
      const [x] = px(lon, view.s);
      out.push(`<text x="${f(x)}" y="${FR.y + FR.h - 6}" font-size="10" fill="#555" text-anchor="middle">${Math.abs(lon).toFixed(step < 1 ? 1 : 0)}°${lon >= 0 ? "E" : "W"}</text>`);
    }
    out.push(`</g>`);
  }

  // North arrow and scale bar.
  out.push(`<g data-layer="furniture"><circle cx="${na.x}" cy="${na.y + 30}" r="30" fill="#ffffff" fill-opacity="0.88" stroke="#14213d" stroke-width="1"/>`);
  out.push(`<path d="M${na.x},${na.y + 4} L${na.x + 12},${na.y + 44} L${na.x},${na.y + 36} Z" fill="#14213d"/><path d="M${na.x},${na.y + 4} L${na.x - 12},${na.y + 44} L${na.x},${na.y + 36} Z" fill="#ffffff" stroke="#14213d" stroke-width="1"/>`);
  out.push(`<text x="${na.x}" y="${na.y + 2}" font-size="14" font-weight="700" fill="#14213d" text-anchor="middle">N</text>`);
  out.push(`<rect x="${sb.x - 8}" y="${sb.y - 22}" width="${f(barPx + 70)}" height="40" rx="4" fill="#ffffff" fill-opacity="0.88"/>`);
  out.push(`<rect x="${sb.x}" y="${sb.y}" width="${f(barPx / 2)}" height="7" fill="#14213d"/><rect x="${f(sb.x + barPx / 2)}" y="${sb.y}" width="${f(barPx / 2)}" height="7" fill="#ffffff" stroke="#14213d"/>`);
  out.push(`<text x="${sb.x}" y="${sb.y - 6}" font-size="11" fill="#14213d">0</text><text x="${f(sb.x + barPx / 2)}" y="${sb.y - 6}" font-size="11" fill="#14213d" text-anchor="middle">${barKm / 2}</text><text x="${f(sb.x + barPx)}" y="${sb.y - 6}" font-size="11" fill="#14213d" text-anchor="middle">${barKm} km</text></g>`);
  return out;
}

/** The full sheet for a route or area task. */
export function buildTaskMap(m: TaskMapInput): string {
  const map = renderMap(m, FRAME);
  const side: string[] = [];
  let y = PANEL.y;
  const heading = (t: string) => {
    side.push(`<text x="${PANEL.x}" y="${y + 16}" font-size="13.5" font-weight="700" fill="#14213d" letter-spacing="1.2">${esc(t.toUpperCase())}</text>`);
    side.push(`<rect x="${PANEL.x}" y="${y + 22}" width="${PANEL.w}" height="1.5" fill="#d4af37"/>`);
    y += 36;
  };

  // ── Overall risk ──
  if (m.risk) {
    const col = RISK_COLOR[m.risk.level];
    side.push(`<rect x="${PANEL.x}" y="${y}" width="${PANEL.w}" height="58" rx="8" fill="${col}"/>`);
    side.push(`<text x="${PANEL.x + 16}" y="${y + 22}" font-size="11.5" font-weight="700" fill="#ffffff" fill-opacity="0.85" letter-spacing="1.5">OVERALL RISK</text>`);
    side.push(`<text x="${PANEL.x + 16}" y="${y + 47}" font-size="24" font-weight="800" fill="#ffffff" letter-spacing="1">${esc(m.risk.level.toUpperCase())}</text>`);
    const scaleX = PANEL.x + PANEL.w - 16 - 4 * 30;
    RISK_LEVELS.slice().reverse().forEach((l, i) => {
      side.push(`<rect x="${scaleX + i * 30}" y="${y + 33}" width="26" height="10" rx="2" fill="${RISK_COLOR[l]}" stroke="#ffffff" stroke-width="${l === m.risk!.level ? 2 : 0.6}"/>`);
    });
    y += 70;
    for (const l of wrap(m.risk.rationale, 58, 4)) {
      side.push(`<text x="${PANEL.x}" y="${y + 4}" font-size="12.5" fill="#222">${esc(l)}</text>`);
      y += 16;
    }
    y += 12;
  }

  // ── Risk along the route ──
  if (m.riskProfile?.length && m.routeKm) {
    heading("Risk along the route");
    const total = m.routeKm;
    const maxN = Math.max(1, ...m.riskProfile.map((s) => s.count));
    const bx = PANEL.x, bw = PANEL.w, barTop = y, barH = 40;
    for (const s of m.riskProfile) {
      const x1 = bx + (s.fromKm / total) * bw;
      const x2 = bx + (Math.min(s.toKm, total) / total) * bw;
      const h = (s.count / maxN) * barH;
      if (s.count) side.push(`<rect x="${f(x1 + 0.5)}" y="${f(barTop + barH - h)}" width="${f(Math.max(1, x2 - x1 - 1))}" height="${f(h)}" fill="#14213d" fill-opacity="0.75"/>`);
      side.push(`<rect x="${f(x1)}" y="${barTop + barH + 3}" width="${f(Math.max(1, x2 - x1))}" height="12" fill="${RISK_COLOR[s.level]}"/>`);
    }
    side.push(`<text x="${bx}" y="${barTop + barH + 31}" font-size="11" font-weight="700" fill="#14213d">A · 0 km</text>`);
    side.push(`<text x="${bx + bw}" y="${barTop + barH + 31}" font-size="11" font-weight="700" fill="#14213d" text-anchor="end">B · ${Math.round(total).toLocaleString()} km</text>`);
    side.push(`<text x="${bx + bw / 2}" y="${barTop + barH + 31}" font-size="10.5" fill="#555" text-anchor="middle">bars: incidents per stretch</text>`);
    y = barTop + barH + 46;
  }

  // ── Legend ──
  heading("Legend");
  const row = (draw: string, label: string) => {
    side.push(draw.replace(/\{x\}/g, String(PANEL.x + 10)).replace(/\{y\}/g, String(y)));
    side.push(`<text x="${PANEL.x + 30}" y="${y + 4.5}" font-size="12.5" fill="#222">${esc(label)}</text>`);
    y += 20;
  };
  if (m.route) {
    const sw = RISK_LEVELS.slice().reverse().map((l, i) => `<rect x="${PANEL.x + i * 6}" y="${y - 3}" width="6" height="6" fill="${RISK_COLOR[l]}"/>`).join("");
    row(m.riskProfile?.length ? sw : `<line x1="${PANEL.x}" y1="{y}" x2="${PANEL.x + 22}" y2="{y}" stroke="#14213d" stroke-width="4"/>`, m.riskProfile?.length ? "Route, coloured by risk: low → extreme" : "Route (main road)");
    row(`<rect x="${PANEL.x}" y="${y - 7}" width="22" height="14" fill="#14213d" fill-opacity="0.12"/>`, `Corridor, ${m.bufferKm} km each side of the road`);
  }
  if (m.circle) row(`<circle cx="{x}" cy="{y}" r="7" fill="#14213d" fill-opacity="0.06" stroke="#14213d" stroke-dasharray="3 2"/>`, `Watched area, ${m.circle.km} km radius`);
  // Incident kinds present, with counts.
  const counts = new Map<IncidentClass, number>();
  for (const i of m.incidents) counts.set(i.cls, (counts.get(i.cls) ?? 0) + 1);
  const kinds = CLASS_ORDER.filter((c) => counts.get(c));
  if (kinds.length) {
    side.push(`<text x="${PANEL.x}" y="${y + 4}" font-size="11" font-weight="700" fill="#555" letter-spacing="0.8">INCIDENTS BY KIND</text>`);
    y += 20;
    for (const c of kinds) row(`<circle cx="{x}" cy="{y}" r="6" fill="${CLASS_INFO[c].color}"/>`, `${CLASS_INFO[c].label} (${counts.get(c)})`);
  }
  // Severity sizes on one row.
  side.push(`<text x="${PANEL.x}" y="${y + 4}" font-size="11" font-weight="700" fill="#555" letter-spacing="0.8">SEVERITY (SIZE)</text>`);
  y += 20;
  let sx = PANEL.x + 8;
  for (const s of ["Low", "Medium", "High", "Critical"] as Severity[]) {
    side.push(`<circle cx="${sx}" cy="${y}" r="${SEVERITY_R[s]}" fill="#7a7a7a"/><text x="${sx + SEVERITY_R[s] + 5}" y="${y + 4.5}" font-size="12" fill="#222">${s}</text>`);
    sx += SEVERITY_R[s] * 2 + 22 + s.length * 7;
  }
  y += 22;
  row(`<circle cx="{x}" cy="{y}" r="5" fill="#7a7a7a"/>`, "Circle: from your incident database");
  row(`<rect x="${PANEL.x + 5.5}" y="${y - 4.5}" width="9" height="9" transform="rotate(45 ${PANEL.x + 10} ${y})" fill="#7a7a7a"/>`, "Diamond: from the Lens's own monitoring");
  if (m.callouts.length) row(`<rect x="${PANEL.x}" y="${y - 7}" width="22" height="14" rx="3" fill="#ffffff" stroke="#14213d"/><rect x="${PANEL.x}" y="${y - 7}" width="22" height="5" rx="2" fill="#14213d"/>`, "Major incident, annotated on the map");
  if (m.endpoints.length) row(`<circle cx="{x}" cy="{y}" r="8" fill="#14213d"/>`, m.route ? "Start (A) and destination (B)" : "Centre of the watched area");
  y += 8;

  heading("Key figures");
  for (const s of m.stats) {
    for (const l of wrap(s, 56)) {
      side.push(`<text x="${PANEL.x}" y="${y + 4}" font-size="12.5" fill="#222">${esc(l)}</text>`);
      y += 16;
    }
    y += 2;
  }
  y += 8;

  if (m.summary) {
    heading("Assessment");
    for (const l of wrap(m.summary, 58)) {
      side.push(`<text x="${PANEL.x}" y="${y + 4}" font-size="12.5" fill="#222">${esc(l)}</text>`);
      y += 16;
    }
  }

  const SVG_H = Math.max(FRAME.y + FRAME.h, y) + 24 + 82;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${SVG_W}" height="${f(SVG_H)}" viewBox="0 0 ${SVG_W} ${f(SVG_H)}" font-family="Helvetica, Arial, sans-serif">`);
  out.push(`<rect width="${SVG_W}" height="${f(SVG_H)}" fill="#ffffff"/>`);
  out.push(`<rect x="0" y="0" width="${SVG_W}" height="88" fill="#14213d"/>`);
  out.push(`<rect x="0" y="88" width="${SVG_W}" height="4" fill="#d4af37"/>`);
  out.push(`<text x="24" y="44" font-size="30" font-weight="700" fill="#ffffff">${esc(m.title)}</text>`);
  out.push(`<text x="24" y="74" font-size="16" fill="#d9dde6">${esc(m.subtitle)}</text>`);
  out.push(`<text x="${SVG_W - 24}" y="44" font-size="15" font-weight="700" fill="#d4af37" text-anchor="end">THE LENS</text>`);
  out.push(`<text x="${SVG_W - 24}" y="66" font-size="12" fill="#d9dde6" text-anchor="end">Afrilens Consulting</text>`);
  out.push(...map, ...side);
  out.push(`<rect x="0" y="${f(SVG_H - 82)}" width="${SVG_W}" height="82" fill="#f3f1ec"/>`);
  wrap(m.footer, 210, 4).forEach((l, i) => out.push(`<text x="24" y="${f(SVG_H - 58 + i * 17)}" font-size="12" fill="#444">${esc(l)}</text>`));
  out.push(`</svg>`);
  return out.join("\n");
}
