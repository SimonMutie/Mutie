import { PROVINCES, provinceAt, type Province } from "./conflictZones";
import { fitList } from "./briefMaps";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
import { attributionSvg, basemapSvg, mercatorFrame, tilesFor } from "./basemap";

/**
 * The digest's conflict and security map, one self-contained SVG: only conflict and security. Drawn like a
 * briefing plate:
 *
 *   - the focus country lit and edged in gold over its dimmed borderlands (the whole continent for the Africa
 *     digest), with an inset locator map;
 *   - every state or province shaded by the number of incidents the Lens recorded there on the day, and hatched in
 *     red where the Lens flagged an escalation;
 *   - the day's incidents from the Lens incident database as small pins in the actor colours (Non-State Armed Group (NSAG) red,
 *     Security Forces dark green, Criminal blue, Tribal yellow);
 *   - the Lens's escalations as pulsing diamonds;
 *   - the digest's security developments as numbered pins coloured by risk, each linked to its first source.
 *
 * Every marker has a hover card (pure CSS, so it works where scripts are blocked) and the developments open their
 * source on click. The positions and card texts are returned too, so the interactive PDF puts the same hover cards
 * and links on its copy of the map.
 */

export type MapRisk = "Extreme" | "High" | "Moderate" | "Low";
export interface MapPin {
  n: number;
  title: string;
  place: string | null;
  lat: number;
  lon: number;
  risk: MapRisk;
  priority?: string;
  confidence?: string;
  summary?: string;
  url?: string | null;
  countryName?: string | null;
}
export interface MapIncident {
  lat: number;
  lon: number;
  place: string;
  actor: string;
  color: string;
  tactic: string;
  details: string;
  deaths: number;
  reviewed: boolean;
  age?: number;
}
export interface MapRoad {
  name: string;
  level: MapRisk;
  line: [number, number][];
  approximate: boolean;
  trend: string;
  week: number;
  advice: string;
  threats: string[];
}
export interface MapEscalation {
  lat: number;
  lon: number;
  level: string;
  headline: string;
  summary: string;
  place: string;
}
/** A hover spot, in SVG units: what the PDF needs to rebuild the hover card and link. */
export interface MapSpot {
  id: string;
  kind: "development" | "incident" | "escalation" | "road";
  x: number;
  y: number;
  r: number;
  title: string;
  lines: string[];
  url: string | null;
  color: string;
  /** For the PDF: the short facts, and the full text unwrapped. */
  meta?: string[];
  full?: string;
}
export interface DigestMap {
  svg: string;
  w: number;
  h: number;
  spots: MapSpot[];
  /** The MapTiler tiles the map would sit on (lib/basemap.ts). */
  tiles?: string[];
}

export const W = 1200;
export const H = 800;
const TOP = 70;
const PANEL = 300;
const MAP = { x: 0, y: TOP, w: W - PANEL, h: H - TOP };
export const RISK_FILL: Record<MapRisk, string> = { Extreme: "#ff3b3b", High: "#ff8a2a", Moderate: "#ffc94a", Low: "#4fd18b" };
const RISK_ORDER: MapRisk[] = ["Extreme", "High", "Moderate", "Low"];
const HALO: Record<MapRisk, number> = { Extreme: 56, High: 42, Moderate: 28, Low: 18 };
const LEVEL_COLOR: Record<string, string> = { critical: "#ff3b3b", elevated: "#ff8a2a", watch: "#ffc94a" };
const HEAT = ["#f6b73c", "#f59e0b", "#f97316", "#ef4444", "#dc2626"];
const ACTOR_LEGEND: [string, string][] = [["Non-State Armed Group (NSAG)", "#dc2626"], ["Security Forces", "#166534"], ["Criminal", "#2563eb"], ["Tribal", "#eab308"], ["Militia", "#7c3aed"]];

const f = (n: number) => n.toFixed(1);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** Lines of at most `n` characters, at most `max` lines. */
export function wrap(text: string, n: number, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if ((line + " " + w).trim().length > n) {
      if (line) out.push(line);
      line = w;
      if (out.length === max) break;
    } else line = (line + " " + w).trim();
  }
  if (out.length < max && line) out.push(line);
  if (out.length === max && text.length > out.join(" ").length + 2) out[max - 1] = clip(out[max - 1], n - 1) + (out[max - 1].endsWith("…") ? "" : "…");
  return out;
}

export function digestMap(opts: {
  scope: string;
  scopeName: string;
  dayLabel: string;
  pins: MapPin[];
  incidents: MapIncident[];
  escalations: MapEscalation[];
  roads?: MapRoad[];
  /** Where the page gets the MapTiler tiles (lib/basemap.ts); no base map without it. */
  basemap?: string;
  /** Hover cards with the whole text, never cut (the weekly and monthly reports). */
  fullCards?: boolean;
  /** The span the map covers, for its headings ("PAST 7 DAYS" by default). */
  spanLabel?: string;
}): DigestMap | null {
  // Wider cards and every line of the text when full; the digest's short cards otherwise.
  const CW = opts.fullCards ? 380 : 290;
  const CH = opts.fullCards ? 62 : 46;
  const lines = (n: number) => (opts.fullCards ? 60 : n);
  const continent = opts.scope === "AFR";
  const africa = new Set(Object.keys(AFRICA_GEO_COUNTRIES));
  const own = PROVINCES.filter((p) => (continent ? africa.has(p.country) : p.country === opts.scope));
  if (!own.length) return null;

  // Frame: the focus area with a margin, fitted to the map box.
  let [minLon, minLat, maxLon, maxLat] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of own) {
    if (continent && (p.bbox[0] < -26 || p.bbox[1] < -36)) continue; // far islands stretch the frame
    minLon = Math.min(minLon, p.bbox[0]);
    minLat = Math.min(minLat, p.bbox[1]);
    maxLon = Math.max(maxLon, p.bbox[2]);
    maxLat = Math.max(maxLat, p.bbox[3]);
  }
  const pad = Math.max(maxLon - minLon, maxLat - minLat) * (continent ? 0.03 : 0.12);
  minLon -= pad; maxLon += pad; minLat -= pad; maxLat += pad;
  // Web Mercator, so the MapTiler base map sits exactly under the drawing (14 Dec 2026).
  const frame = mercatorFrame(minLon, minLat, maxLon, maxLat, MAP);
  const { px, view } = frame;
  const base = basemapSvg(frame, opts.basemap);
  const inFrame = (lat: number, lon: number) => lon >= view.w && lon <= view.e && lat >= view.s && lat <= view.n;
  const pathOf = (p: Province, proj = px, tol = 1.1) =>
    p.rings
      .map((ring) => {
        let d = "";
        let last: [number, number] | null = null;
        for (const [lon, lat] of ring) {
          const q = proj(lon, lat);
          if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < tol) continue;
          d += `${d ? "L" : "M"}${f(q[0])},${f(q[1])}`;
          last = q;
        }
        return d.length > 12 ? d + "Z" : "";
      })
      .join("");

  // What happened where: incidents per province, escalated provinces.
  const heat = new Map<string, number>();
  for (const i of opts.incidents) {
    const p = provinceAt(i.lat, i.lon);
    if (p) heat.set(`${p.country}|${p.name}`, (heat.get(`${p.country}|${p.name}`) ?? 0) + 1);
  }
  const maxHeat = Math.max(1, ...heat.values());
  const heatColor = (n: number) => HEAT[Math.min(HEAT.length - 1, Math.floor((n / maxHeat) * (HEAT.length - 1) + (n > 0 ? 0.5 : 0)))];
  const escalated = new Set<string>();
  for (const e of opts.escalations.filter((x) => x.level === "critical" || x.level === "elevated")) {
    const p = provinceAt(e.lat, e.lon);
    if (p) escalated.add(`${p.country}|${p.name}`);
  }

  const o: string[] = [];
  const css: string[] = [];
  const cards: string[] = [];
  const spots: MapSpot[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${opts.scopeName} conflict and security map, ${opts.dayLabel}`)}" class="dgmap" style="width:100%;height:auto;display:block;font-family:'Segoe UI',system-ui,-apple-system,Arial,sans-serif">`);
  o.push(`<defs>
<linearGradient id="dgSea" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#07111e"/><stop offset="1" stop-color="#0d1d33"/></linearGradient>
<radialGradient id="dgVignette" cx="50%" cy="50%" r="70%"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient>
<pattern id="dgHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#ff3b3b" fill-opacity="0.10"/><line x1="0" y1="0" x2="0" y2="8" stroke="#ff3b3b" stroke-width="2.4" stroke-opacity="0.7"/></pattern>
<filter id="dgGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="dgShadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#000" flood-opacity="0.6"/></filter>
${RISK_ORDER.map((r) => `<radialGradient id="dgHalo${r}"><stop offset="0" stop-color="${RISK_FILL[r]}" stop-opacity="0.6"/><stop offset="0.55" stop-color="${RISK_FILL[r]}" stop-opacity="0.16"/><stop offset="1" stop-color="${RISK_FILL[r]}" stop-opacity="0"/></radialGradient>`).join("")}
<clipPath id="dgClip"><rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}"/></clipPath>
</defs>`);
  o.push(`<rect width="${W}" height="${H}" fill="#0b1626"/><rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}" fill="url(#dgSea)"/>`);
  o.push(`<g clip-path="url(#dgClip)">`, base);
  // Graticule every 1° (5° for the continent), labelled at the frame's edges.
  const step = continent ? 10 : view.e - view.w > 14 ? 2 : 1;
  for (let lon = Math.ceil(view.w / step) * step; lon <= view.e; lon += step) {
    const [x] = px(lon, 0);
    o.push(`<line x1="${f(x)}" y1="${MAP.y}" x2="${f(x)}" y2="${MAP.y + MAP.h}" stroke="#16304d" stroke-width="0.6" stroke-dasharray="2 6"/><text x="${f(x + 3)}" y="${MAP.y + 12}" font-size="9" fill="#35567d">${Math.abs(lon)}°${lon < 0 ? "W" : "E"}</text>`);
  }
  for (let lat = Math.ceil(view.s / step) * step; lat <= view.n; lat += step) {
    const [, y] = px(0, lat);
    o.push(`<line x1="${MAP.x}" y1="${f(y)}" x2="${MAP.x + MAP.w}" y2="${f(y)}" stroke="#16304d" stroke-width="0.6" stroke-dasharray="2 6"/><text x="${MAP.x + 4}" y="${f(y - 3)}" font-size="9" fill="#35567d">${Math.abs(lat)}°${lat < 0 ? "S" : "N"}</text>`);
  }
  const visible = PROVINCES.filter((p) => !(p.bbox[2] < view.w || p.bbox[0] > view.e || p.bbox[3] < view.s || p.bbox[1] > view.n));
  const ownSet = new Set(own);
  // Over a base map the shading is see-through, so towns, roads and terrain show under it.
  if (base) o.push(`<g opacity="0.5">`);
  // Borderlands, dimmed, still shaded by the day's incidents.
  for (const p of visible.filter((q) => !ownSet.has(q))) {
    const n = heat.get(`${p.country}|${p.name}`) ?? 0;
    o.push(`<path d="${pathOf(p)}" fill="#122238" stroke="#1f3a5a" stroke-width="0.6" fill-rule="evenodd"/>`);
    if (n) o.push(`<path d="${pathOf(p)}" fill="${heatColor(n)}" fill-opacity="${f(0.22 + 0.3 * (n / maxHeat))}" fill-rule="evenodd"/>`);
  }
  // The focus area: a gold glow along its outer edge, then its states.
  o.push(`<path d="${own.map((p) => pathOf(p)).join("")}" fill="none" stroke="#d4af37" stroke-width="${continent ? 2.5 : 5}" stroke-linejoin="round" filter="url(#dgGlow)"/>`);
  for (const p of own) {
    const key = `${p.country}|${p.name}`;
    const n = heat.get(key) ?? 0;
    const d = pathOf(p);
    if (!d) continue;
    o.push(`<path d="${d}" fill="#1b3253" fill-rule="evenodd"/>`);
    if (n) o.push(`<path d="${d}" fill="${heatColor(n)}" fill-opacity="${f(0.32 + 0.45 * (n / maxHeat))}" fill-rule="evenodd"/>`);
    if (escalated.has(key)) o.push(`<path d="${d}" fill="url(#dgHatch)" fill-rule="evenodd"/>`);
    o.push(`<path d="${d}" fill="none" stroke="${continent ? "#2f4d72" : "#5a7ca4"}" stroke-width="${continent ? 0.4 : 0.8}" stroke-opacity="0.85"/>`);
  }
  if (base) o.push(`</g>`);
  // Labels: neighbouring countries, or the countries of the continent; then the focus country's states.
  const byCountry = new Map<string, { x: number; y: number; n: number; area: number }>();
  for (const p of continent ? own : visible.filter((q) => !ownSet.has(q))) {
    const [x, y] = px((Math.max(p.bbox[0], view.w) + Math.min(p.bbox[2], view.e)) / 2, (Math.max(p.bbox[1], view.s) + Math.min(p.bbox[3], view.n)) / 2);
    const area = (p.bbox[2] - p.bbox[0]) * (p.bbox[3] - p.bbox[1]);
    const c = byCountry.get(p.country) ?? { x: 0, y: 0, n: 0, area: 0 };
    byCountry.set(p.country, { x: c.x + x * area, y: c.y + y * area, n: c.n + 1, area: c.area + area });
  }
  for (const [code, v] of byCountry) {
    if (continent && v.area < 6) continue;
    const name = (AFRICA_GEO_COUNTRIES[code]?.name ?? code).toUpperCase();
    const x = Math.min(MAP.x + MAP.w - name.length * 4, Math.max(MAP.x + name.length * 4, v.x / v.area));
    const y = Math.min(MAP.y + MAP.h - 20, Math.max(MAP.y + 26, v.y / v.area));
    o.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="middle" font-size="${continent ? 9.5 : 17}" font-weight="700" letter-spacing="${continent ? 1.5 : 5}" fill="${continent ? "#7f9cc0" : "#3d5b80"}" fill-opacity="0.8" style="pointer-events:none">${esc(name)}</text>`);
  }
  if (!continent)
    for (const p of own) {
      const [a, b, c, d] = p.bbox;
      const [x1, y1] = px(a, d);
      const [x2, y2] = px(c, b);
      if (x2 - x1 < 70 || y2 - y1 < 30) continue;
      const [x, y] = px((a + c) / 2, (b + d) / 2);
      o.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="middle" font-size="10" letter-spacing="1.4" fill="#a9bfdb" fill-opacity="0.7" style="pointer-events:none">${esc(p.name.toUpperCase())}</text>`);
    }

  // Hover card for a marker, drawn in the top layer and shown while the marker is hovered (CSS :has).
  const card = (id: string, x: number, y: number, color: string, kicker: string, title: string, body: string[], link: boolean) => {
    const cw = CW;
    const titleLines = wrap(title, CH - 6, opts.fullCards ? 4 : 2);
    const ch = 30 + titleLines.length * 16 + body.length * 14.5 + (link ? 18 : 0) + 8;
    const bx = x + 16 + cw > MAP.x + MAP.w ? x - 16 - cw : x + 16;
    const by = Math.min(Math.max(MAP.y + 6, y - ch / 2), MAP.y + MAP.h - ch - 6);
    const t: string[] = [];
    t.push(`<g class="dgcard" id="${id}c" filter="url(#dgShadow)"><rect x="${f(bx)}" y="${f(by)}" width="${cw}" height="${f(ch)}" rx="8" fill="#0a1424" fill-opacity="0.97" stroke="${color}" stroke-width="1.5"/>`);
    t.push(`<rect x="${f(bx)}" y="${f(by)}" width="5" height="${f(ch)}" rx="2" fill="${color}"/>`);
    t.push(`<text x="${f(bx + 16)}" y="${f(by + 19)}" font-size="9.5" font-weight="800" letter-spacing="1.6" fill="${color}">${esc(kicker.toUpperCase())}</text>`);
    let ty = by + 38;
    for (const l of titleLines) {
      t.push(`<text x="${f(bx + 16)}" y="${f(ty)}" font-size="13" font-weight="700" fill="#fff">${esc(l)}</text>`);
      ty += 16;
    }
    ty += 2;
    for (const l of body) {
      t.push(`<text x="${f(bx + 16)}" y="${f(ty)}" font-size="11" fill="#c9d6e8">${esc(l)}</text>`);
      ty += 14.5;
    }
    if (link) t.push(`<text x="${f(bx + 16)}" y="${f(ty + 6)}" font-size="10.5" font-weight="700" fill="#f3d77a">Click to open the source ↗</text>`);
    t.push(`</g>`);
    cards.push(t.join(""));
    css.push(`.dgmap:has(#${id}:hover) #${id}c,.dgmap:has(#${id}:focus) #${id}c`);
  };

  // Roads, coloured by travel risk, with a hover card each.
  (opts.roads ?? []).forEach((rd, idx) => {
    const pts = rd.line.filter(([la, lo]) => lo >= view.w - 2 && lo <= view.e + 2 && la >= view.s - 2 && la <= view.n + 2);
    if (pts.length < 2) return;
    const d = pts.map(([la, lo], i) => { const [x, y] = px(lo, la); return `${i ? "L" : "M"}${f(x)},${f(y)}`; }).join("");
    const id = `dgr${idx}`;
    const c = RISK_FILL[rd.level];
    o.push(`<g id="${id}" class="dghv dgroad an-in" style="--i:${idx}" tabindex="0"><path d="${d}" fill="none" stroke="transparent" stroke-width="14"/><path d="${d}" fill="none" stroke="#050b14" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.85"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${rd.level === "Low" ? 2 : 3.6}" stroke-opacity="${rd.level === "Low" ? 0.55 : 1}" stroke-linecap="round" stroke-linejoin="round"${rd.approximate ? ' stroke-dasharray="7 5"' : ""}/></g>`);
    const mid = pts[Math.floor(pts.length / 2)];
    const [mx, my] = px(mid[1], mid[0]);
    const body = [
      `${rd.level} travel risk · ${rd.trend === "up" ? "rising" : rd.trend === "down" ? "easing" : "steady"} · ${rd.week} incident${rd.week === 1 ? "" : "s"} this week`,
      ...(rd.threats.length ? [clip(`Threats: ${rd.threats.slice(0, 3).join(", ")}`, 46)] : []),
      ...wrap(rd.advice, 46, 4),
      ...(rd.approximate ? ["Approximate line until the road is fetched"] : []),
    ];
    card(id, mx, my, c, "Road · travel risk", rd.name, body, false);
    spots.push({ id, kind: "road", x: mx, y: my, r: 10, title: rd.name, lines: body, url: null, color: c, meta: [body[0], ...(rd.threats.length ? [`Threats: ${rd.threats.slice(0, 3).join(", ")}`] : [])], full: rd.advice + (rd.approximate ? " Approximate line until the road is fetched." : "") });
  });

  // Incidents of the past week from the incident database: actor-coloured pins, older ones fainter.
  const incInFrame = opts.incidents.filter((i) => inFrame(i.lat, i.lon));
  incInFrame.forEach((i, idx) => {
    const [x, y] = px(i.lon, i.lat);
    const id = `dgi${idx}`;
    const s = continent ? 0.42 : 0.55;
    const age = i.age ?? 0;
    const op = Math.max(0.35, 1 - age * 0.1);
    o.push(`<g id="${id}" class="dghv an-drop" style="--i:${(idx % 30) * 0.6 + 4}" tabindex="0" opacity="${f(op)}"><circle cx="${f(x)}" cy="${f(y)}" r="9" fill="transparent"/>${age === 0 ? `<circle cx="${f(x)}" cy="${f(y - 7)}" r="9" fill="none" stroke="#fff" stroke-width="1.4" stroke-opacity="0.8"/>` : ""}<path transform="translate(${f(x)},${f(y)}) scale(${s})" d="M0,0 c-3,-7 -11,-11 -11,-19 a11,11 0 1 1 22,0 c0,8 -8,12 -11,19z" fill="${i.color}" stroke="#fff" stroke-width="2" stroke-opacity="0.9"/></g>`);
    const body = [
      clip(`${i.actor} · ${i.tactic}`, 46),
      ...(i.deaths ? [`${i.deaths} civilian death${i.deaths === 1 ? "" : "s"} recorded`] : []),
      ...wrap(i.details || "No details recorded.", CH, lines(4)),
      ...(i.reviewed ? [] : ["Awaiting review in the incident queue"]),
    ];
    card(id, x, y - 6, i.color, `Incident · ${age === 0 ? "on the day" : age === 1 ? "1 day earlier" : `${age} days earlier`}`, i.place || "Incident", body, false);
    spots.push({ id, kind: "incident", x, y: y - 6, r: 9, title: i.place || "Incident", lines: body, url: null, color: i.color,
      meta: [`${i.actor} · ${i.tactic}`, age === 0 ? "on the day" : `${age} day${age === 1 ? "" : "s"} earlier`, ...(i.deaths ? [`${i.deaths} civilian death${i.deaths === 1 ? "" : "s"}`] : []), ...(i.reviewed ? [] : ["awaiting review"])], full: i.details || "No details recorded." });
  });

  // Escalations flagged by the Lens: pulsing diamonds.
  opts.escalations.filter((e) => inFrame(e.lat, e.lon)).forEach((e, idx) => {
    const [x, y] = px(e.lon, e.lat);
    const c = LEVEL_COLOR[e.level] ?? "#ffc94a";
    const id = `dge${idx}`;
 o.push(`<g id="${id}" class="dghv an-drop" style="--i:${idx + 12}" tabindex="0"><circle cx="${f(x)}" cy="${f(y)}" r="20" fill="none" stroke="${c}" stroke-width="2" class="dgPulse"/><rect x="${f(x - 8)}" y="${f(y - 8)}" width="16" height="16" transform="rotate(45 ${f(x)} ${f(y)})" fill="${c}" stroke="#fff" stroke-width="1.6" filter="url(#dgShadow)"/><text x="${f(x)}" y="${f(y + 4)}" text-anchor="middle" font-size="11" font-weight="900" fill="#1a0a0a">!</text></g>`);
    const body = [clip(`${e.place}`, CH), ...wrap(e.summary || "", CH, lines(5))].filter(Boolean);
    card(id, x, y, c, `Escalation · ${e.level}`, e.headline, body, false);
    spots.push({ id, kind: "escalation", x, y, r: 14, title: e.headline, lines: [`${e.level.toUpperCase()} escalation`, ...body], url: null, color: c, meta: [`${e.level} escalation`, e.place].filter(Boolean), full: e.summary || "" });
  });

  // The digest's security developments: numbered pins by risk, linked to their source.
  const inside = opts.pins.filter((p) => inFrame(p.lat, p.lon));
  const outside = opts.pins.filter((p) => !inside.includes(p));
  const placed: [number, number][] = [];
  for (const pin of [...inside].sort((a, b) => RISK_ORDER.indexOf(b.risk) - RISK_ORDER.indexOf(a.risk))) {
    let [x, y] = px(pin.lon, pin.lat);
    for (let i = 0; i < 8 && placed.some(([a, b]) => Math.hypot(a - x, b - y) < 24); i++) {
      x += 18 * Math.cos(i * 2.1);
      y += 18 * Math.sin(i * 2.1);
    }
    placed.push([x, y]);
    const id = `dgp${pin.n}`;
    const color = RISK_FILL[pin.risk];
    const r = HALO[pin.risk];
    const open = pin.url ? `<a href="${esc(pin.url)}" target="_blank" rel="noopener" xlink:href="${esc(pin.url)}">` : "";
    o.push(`${open}<g id="${id}" class="dghv dgpin an-drop" style="--i:${pin.n + 16}" tabindex="0"><circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="url(#dgHalo${pin.risk})"${pin.risk === "Extreme" || pin.risk === "High" ? ' class="dgPulse"' : ""}/>`);
    o.push(`<g filter="url(#dgShadow)"><path d="M${f(x)},${f(y)} c-3.5,-8 -13,-12 -13,-22 a13,13 0 1 1 26,0 c0,10 -9.5,14 -13,22z" fill="#0b1626" stroke="${color}" stroke-width="2.6"/></g>`);
    o.push(`<text x="${f(x)}" y="${f(y - 17.5)}" text-anchor="middle" font-size="12.5" font-weight="800" fill="#fff">${pin.n}</text>`);
    o.push(`</g>${pin.url ? "</a>" : ""}`);
    const body = [
      clip([pin.place, pin.countryName].filter(Boolean).join(", "), 46),
      [pin.priority && `${pin.priority} priority`, `${pin.risk} risk`, pin.confidence && `${pin.confidence} confidence`].filter(Boolean).join(" · "),
      ...wrap(pin.summary ?? "", CH, lines(5)),
    ].filter(Boolean);
    card(id, x, y - 18, color, `Development ${pin.n}`, pin.title, body, !!pin.url);
    spots.push({ id, kind: "development", x, y: y - 18, r: 15, title: `${pin.n}. ${pin.title}`, lines: body, url: pin.url ?? null, color, meta: body.slice(0, 2), full: pin.summary ?? "" });
  }
  o.push(`</g>`);
  if (base) o.push(attributionSvg(MAP));

  // Developments beyond the frame: edge chips pointing towards them.
  const cxm = MAP.x + MAP.w / 2;
  const cym = MAP.y + MAP.h / 2;
  const usedEdge: [number, number][] = [];
  for (const pin of outside) {
    const [tx, ty] = px(pin.lon, pin.lat);
    const dx = tx - cxm;
    const dy = ty - cym;
    const t = Math.min((MAP.w / 2 - 150) / Math.abs(dx || 1e-6), (MAP.h / 2 - 22) / Math.abs(dy || 1e-6));
    const x = cxm + dx * t;
    let y = cym + dy * t;
    while (usedEdge.some(([a, b]) => Math.abs(a - x) < 260 && Math.abs(b - y) < 26)) y += 28;
    usedEdge.push([x, y]);
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    const color = RISK_FILL[pin.risk];
    // The place and country in full; the chip widens to fit.
    const label = [pin.place, pin.countryName].filter(Boolean).join(", ") || pin.title;
    const cw = Math.max(172, Math.round(label.length * 6.2 + 56));
    const open = pin.url ? `<a href="${esc(pin.url)}" target="_blank" rel="noopener" xlink:href="${esc(pin.url)}">` : "";
    const hw = cw / 2;
    o.push(`${open}<g transform="translate(${f(Math.min(MAP.x + MAP.w - hw - 6, Math.max(MAP.x + hw + 6, x)))},${f(y)})"><rect x="${-hw}" y="-12" width="${cw}" height="24" rx="12" fill="#0b1626" fill-opacity="0.9" stroke="${color}" stroke-width="1.4"/>`);
    o.push(`<circle cx="${-hw + 14}" cy="0" r="9" fill="${color}"/><text x="${-hw + 14}" y="4" text-anchor="middle" font-size="10.5" font-weight="800" fill="#0b1626">${pin.n}</text>`);
    o.push(`<text x="${-hw + 28}" y="4" font-size="11" fill="#e6edf7">${esc(label)}</text><g transform="translate(${hw - 10},0) rotate(${f(ang)})"><path d="M-4,-5 L5,0 L-4,5z" fill="${color}"/></g></g>${pin.url ? "</a>" : ""}`);
  }

  // Inset locator map (country digests): Africa, the country in gold.
  if (!continent) {
    const IW = 150, IH = 160, ix = MAP.x + 14, iy = MAP.y + MAP.h - IH - 44;
    const af = PROVINCES.filter((p) => africa.has(p.country));
    const ip = (lon: number, lat: number): [number, number] => [ix + 6 + ((lon + 19) / 72) * (IW - 12), iy + 6 + ((38 - lat) / 74) * (IH - 12)];
    o.push(`<g style="pointer-events:none"><rect x="${ix}" y="${iy}" width="${IW}" height="${IH}" rx="6" fill="#07111e" fill-opacity="0.88" stroke="#2c4a6e"/>`);
    o.push(`<path d="${af.filter((p) => p.country !== opts.scope).map((p) => pathOf(p, ip, 1.6)).join("")}" fill="#22395a" stroke="#22395a" stroke-width="0.7" stroke-linejoin="round"/>`);
    o.push(`<path d="${own.map((p) => pathOf(p, ip, 0.8)).join("")}" fill="#d4af37" stroke="#d4af37" stroke-width="0.6"/>`);
    const [a, b] = ip(view.w, view.n);
    const [c, d] = ip(view.e, view.s);
    o.push(`<rect x="${f(a)}" y="${f(b)}" width="${f(c - a)}" height="${f(d - b)}" fill="none" stroke="#fff" stroke-width="1" stroke-dasharray="3 2"/>`);
    o.push(`<text x="${ix + 8}" y="${iy + IH - 8}" font-size="9" letter-spacing="1.5" fill="#8fa6c4">LOCATOR</text></g>`);
  }

  // Scale bar and north arrow.
  const sx = MAP.x + 22, sy = MAP.y + MAP.h - 20;
  const kmPx = frame.kmPx;
  const niceKm = [25, 50, 100, 200, 250, 500, 1000].find((km) => km / kmPx > 80) ?? 1000;
  o.push(`<g style="pointer-events:none"><rect x="${sx - 8}" y="${sy - 22}" width="${f(niceKm / kmPx + 46)}" height="30" rx="5" fill="#07111e" fill-opacity="0.75"/><line x1="${sx}" y1="${sy}" x2="${f(sx + niceKm / kmPx)}" y2="${sy}" stroke="#c9d6e8" stroke-width="2"/><line x1="${sx}" y1="${sy - 5}" x2="${sx}" y2="${sy + 4}" stroke="#c9d6e8" stroke-width="2"/><line x1="${f(sx + niceKm / kmPx)}" y1="${sy - 5}" x2="${f(sx + niceKm / kmPx)}" y2="${sy + 4}" stroke="#c9d6e8" stroke-width="2"/><text x="${sx}" y="${sy - 8}" font-size="10.5" fill="#c9d6e8">${niceKm} km</text></g>`);
  const nx = MAP.x + MAP.w - 30, ny = MAP.y + 34;
  o.push(`<g transform="translate(${nx},${ny})" style="pointer-events:none"><circle r="17" fill="#07111e" fill-opacity="0.75" stroke="#3a5577"/><path d="M0,-13 L5,3 L0,0 L-5,3z" fill="#d4af37"/><path d="M0,13 L5,-3 L0,0 L-5,-3z" fill="#5f7896"/><text y="-20" text-anchor="middle" font-size="9.5" font-weight="700" fill="#d4af37">N</text></g>`);

  // Title strip.
  o.push(`<rect x="0" y="0" width="${W}" height="${TOP}" fill="#0f1b2d"/><rect x="0" y="${TOP - 2}" width="${W}" height="2" fill="#d4af37"/>`);
  o.push(`<text x="24" y="28" font-size="11" letter-spacing="3" font-weight="700" fill="#d4af37">CONFLICT &amp; SECURITY · ${esc((opts.spanLabel ?? "past 7 days").toUpperCase())}</text>`);
  o.push(`<text x="24" y="54" font-size="20" font-weight="700" fill="#fff">${esc(opts.scopeName)} — ${esc(opts.dayLabel)}</text>`);
  o.push(`<text x="${W - 24}" y="54" text-anchor="end" font-size="11" fill="#8fa6c4">Hover a marker for details · click a numbered pin for its source</text>`);

  // Side panel: legend and the numbered developments.
  const P = MAP.w;
  o.push(`<rect x="${P}" y="${TOP}" width="${PANEL}" height="${H - TOP}" fill="#0f1b2d"/><line x1="${P}" y1="${TOP}" x2="${P}" y2="${H}" stroke="#24405f"/>`);
  let ly = TOP + 30;
  const head = (t: string) => {
    o.push(`<text x="${P + 20}" y="${ly}" font-size="10.5" letter-spacing="2.4" font-weight="700" fill="#8fa6c4">${t}</text>`);
    ly += 18;
  };
  head("SECURITY DEVELOPMENTS");
  // Titles in full, at the size that lets the whole list fit above the legend.
  const fitM = fitList(opts.pins.map((p) => p.title), PANEL - 70, H - (opts.roads?.length ? 345 : 315) - ly, 20, [11.8, 11, 10.4, 9.8, 9.2, 8.6, 8]);
  opts.pins.forEach((pin, i) => {
    const color = RISK_FILL[pin.risk];
    o.push(`<circle cx="${P + 31}" cy="${f(ly + 1)}" r="11" fill="#0b1626" stroke="${color}" stroke-width="2.2"/><text x="${P + 31}" y="${f(ly + 5)}" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">${pin.n}</text>`);
    fitM.lines[i].forEach((l, j) => o.push(`<text x="${P + 50}" y="${f(ly + j * fitM.lead)}" font-size="${fitM.fs}" font-weight="600" fill="#eef3fa">${esc(l)}</text>`));
    const sub = `${pin.risk.toUpperCase()} · ${[pin.place, pin.countryName].filter(Boolean).join(", ")}`;
    const subLines = wrap(sub, 46, 99);
    subLines.forEach((l, j) => o.push(`<text x="${P + 50}" y="${f(ly + fitM.lines[i].length * fitM.lead + 1 + j * 12)}" font-size="9.5" fill="${color}">${esc(l)}</text>`));
    ly += fitM.lines[i].length * fitM.lead + 20 + (subLines.length - 1) * 12;
  });
  if (!opts.pins.length) {
    o.push(`<text x="${P + 20}" y="${ly}" font-size="11" fill="#8fa6c4">No located security development in the news.</text>`);
    ly += 18;
  }
  ly = Math.max(ly + 10, H - (opts.roads?.length ? 330 : 300));
  head("RISK OF DEVELOPMENTS");
  let lx = P + 20;
  for (const r of RISK_ORDER) {
    o.push(`<circle cx="${lx + 6}" cy="${ly - 4}" r="6" fill="${RISK_FILL[r]}"/><text x="${lx + 16}" y="${ly}" font-size="10.5" fill="#c9d6e8">${r}</text>`);
    lx += r.length * 6.2 + 30;
  }
  ly += 26;
  head("INCIDENTS BY ACTOR");
  ACTOR_LEGEND.forEach(([label, color], i) => {
    const x = P + 20 + (i % 2) * 135;
    const y = ly + Math.floor(i / 2) * 18;
    o.push(`<path transform="translate(${x + 6},${y + 4}) scale(0.45)" d="M0,0 c-3,-7 -11,-11 -11,-19 a11,11 0 1 1 22,0 c0,8 -8,12 -11,19z" fill="${color}" stroke="#fff" stroke-width="2"/><text x="${x + 16}" y="${y}" font-size="10.5" fill="#c9d6e8">${label}</text>`);
  });
  ly += 62;
  head(`INCIDENTS PER AREA, ${(opts.spanLabel ?? "past 7 days").toUpperCase()}`);
  HEAT.forEach((c, i) => o.push(`<rect x="${P + 20 + i * 40}" y="${ly - 10}" width="40" height="10" fill="${c}" fill-opacity="${f(0.4 + i * 0.12)}"/>`));
  o.push(`<text x="${P + 20}" y="${ly + 12}" font-size="9.5" fill="#8fa6c4">fewer</text><text x="${P + 220}" y="${ly + 12}" text-anchor="end" font-size="9.5" fill="#8fa6c4">more (${maxHeat})</text>`);
  ly += 34;
  o.push(`<rect x="${P + 20}" y="${ly - 11}" width="22" height="13" fill="url(#dgHatch)" stroke="#ff3b3b" stroke-width="0.8"/><text x="${P + 50}" y="${ly}" font-size="10.5" fill="#c9d6e8">Escalation flagged by the Lens</text>`);
  o.push(`<rect x="${P + 25}" y="${ly + 9}" width="11" height="11" transform="rotate(45 ${P + 30.5} ${ly + 14.5})" fill="#ff8a2a" stroke="#fff"/><text x="${P + 50}" y="${ly + 19}" font-size="10.5" fill="#c9d6e8">Escalation point</text>`);
  if (opts.roads?.length) {
    ly += 40;
    head("ROADS BY TRAVEL RISK");
    let rx = P + 20;
    for (const r of RISK_ORDER) {
      o.push(`<line x1="${rx}" y1="${ly - 4}" x2="${rx + 18}" y2="${ly - 4}" stroke="${RISK_FILL[r]}" stroke-width="3.4" stroke-linecap="round"/><text x="${rx + 23}" y="${ly}" font-size="10.5" fill="#c9d6e8">${r}</text>`);
      rx += r.length * 6.2 + 38;
    }
  }

  // Hover cards on top, hidden until their marker is hovered.
  o.push(`<g class="dgcards">${cards.join("")}</g>`);
  o.push(`<style>@keyframes anDrop{from{transform:translateY(-26px);opacity:0}}@keyframes anIn{from{opacity:0}}.an-drop{transform-box:fill-box;animation:anDrop .65s cubic-bezier(.2,.9,.3,1.25) both;animation-delay:calc(var(--i,0)*70ms + .2s)}.an-in{animation:anIn 1.2s ease-out both;animation-delay:calc(var(--i,0)*120ms)}@supports (animation-timeline: view()){.an-drop,.an-in{animation-timeline:view();animation-range:entry 0% cover 35%;animation-delay:0s}}@media print,(prefers-reduced-motion:reduce){.an-drop,.an-in{animation:none}}.dgcard{opacity:0;pointer-events:none;transition:opacity .12s}.dghv{cursor:pointer;outline:none}.dgpin:hover path{stroke-width:3.6}${css.length ? `${css.join(",")}{opacity:1}` : ""}@keyframes dgPulse{0%{opacity:.95;transform:scale(.85)}70%{opacity:.2;transform:scale(1.2)}100%{opacity:.95;transform:scale(.85)}}.dgPulse{transform-box:fill-box;transform-origin:center;animation:dgPulse 2.4s ease-out infinite}@media print{.dgPulse{animation:none}.dgcard{display:none}}</style>`);
  o.push(`</svg>`);
  return { svg: o.join(""), w: W, h: H, spots, tiles: tilesFor(frame).map((t) => t.key) };
}

/** Kept for older callers: the map's SVG alone. */
export function digestMapSvg(opts: { country: string; countryName: string; dayLabel: string; pins: MapPin[] }): string | null {
  return digestMap({ scope: opts.country, scopeName: opts.countryName, dayLabel: opts.dayLabel, pins: opts.pins, incidents: [], escalations: [] })?.svg ?? null;
}
