import { PROVINCES, provinceAt } from "./conflictZones";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";

/**
 * The daily digest's risk map: a night-style briefing map of the focus country and its borderlands, drawn as one
 * self-contained SVG. The focus country is lit and edged in gold; each state where a development took place is
 * washed in the colour of its highest risk; every located development is a numbered pin in its section's colour,
 * with a glowing halo whose size grows with the risk (High and Extreme ones pulse on screen). Developments beyond
 * the frame (in a neighbour) are shown as chips on the frame's edge pointing towards them. A side panel lists every
 * pin with its risk level.
 */

export type MapRisk = "Extreme" | "High" | "Moderate" | "Low";
export interface MapPin {
  n: number;
  title: string;
  place: string | null;
  lat: number;
  lon: number;
  risk: MapRisk;
  color: string;
  section: string;
  countryName?: string | null;
}

const W = 1200;
const H = 760;
const MAP = { x: 0, y: 64, w: 820, h: 696 };
const RISK_FILL: Record<MapRisk, string> = { Extreme: "#ff4d4d", High: "#ff8f3c", Moderate: "#ffcf5c", Low: "#5fd39a" };
const RISK_ORDER: MapRisk[] = ["Extreme", "High", "Moderate", "Low"];
const HALO: Record<MapRisk, number> = { Extreme: 64, High: 48, Moderate: 30, Low: 20 };
const f = (n: number) => n.toFixed(1);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function digestMapSvg(opts: { country: string; countryName: string; dayLabel: string; pins: MapPin[]; legend: { label: string; color: string }[] }): string | null {
  const own = PROVINCES.filter((p) => p.country === opts.country);
  if (!own.length) return null;
  let [minLon, minLat, maxLon, maxLat] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of own) {
    minLon = Math.min(minLon, p.bbox[0]);
    minLat = Math.min(minLat, p.bbox[1]);
    maxLon = Math.max(maxLon, p.bbox[2]);
    maxLat = Math.max(maxLat, p.bbox[3]);
  }
  const pad = Math.max(maxLon - minLon, maxLat - minLat) * 0.12;
  minLon -= pad; maxLon += pad; minLat -= pad; maxLat += pad;
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  let spanX = (maxLon - minLon) * k;
  let spanY = maxLat - minLat;
  if (spanX / spanY < MAP.w / MAP.h) spanX = spanY * (MAP.w / MAP.h);
  else spanY = spanX * (MAP.h / MAP.w);
  const cx = ((minLon + maxLon) / 2) * k;
  const cy = (minLat + maxLat) / 2;
  const scale = MAP.w / spanX;
  const px = (lon: number, lat: number): [number, number] => [MAP.x + (lon * k - (cx - spanX / 2)) * scale, MAP.y + (cy + spanY / 2 - lat) * scale];
  const view = { w: (cx - spanX / 2) / k, e: (cx + spanX / 2) / k, s: cy - spanY / 2, n: cy + spanY / 2 };
  const path = (ring: [number, number][]) => {
    let d = "";
    let last: [number, number] | null = null;
    for (const [lon, lat] of ring) {
      const p = px(lon, lat);
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.1) continue;
      d += `${d ? "L" : "M"}${f(p[0])},${f(p[1])}`;
      last = p;
    }
    return d + "Z";
  };

  // Highest risk named in each state.
  const stateRisk = new Map<string, MapRisk>();
  for (const pin of opts.pins) {
    const prov = provinceAt(pin.lat, pin.lon);
    if (!prov) continue;
    const key = `${prov.country}|${prov.name}`;
    const cur = stateRisk.get(key);
    if (!cur || RISK_ORDER.indexOf(pin.risk) < RISK_ORDER.indexOf(cur)) stateRisk.set(key, pin.risk);
  }

  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${opts.countryName} risk map, ${opts.dayLabel}`)}" style="width:100%;height:auto;display:block;font-family:'Segoe UI',system-ui,Arial,sans-serif">`);
  o.push(`<defs>
<linearGradient id="dgSea" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a1422"/><stop offset="1" stop-color="#11233b"/></linearGradient>
<filter id="dgGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="dgShadow"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity="0.55"/></filter>
${RISK_ORDER.map((r) => `<radialGradient id="dgHalo${r}"><stop offset="0" stop-color="${RISK_FILL[r]}" stop-opacity="0.55"/><stop offset="0.55" stop-color="${RISK_FILL[r]}" stop-opacity="0.16"/><stop offset="1" stop-color="${RISK_FILL[r]}" stop-opacity="0"/></radialGradient>`).join("")}
<clipPath id="dgClip"><rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}"/></clipPath>
<style>@keyframes dgPulse{0%{opacity:.9;transform:scale(.85)}70%{opacity:.25;transform:scale(1.15)}100%{opacity:.9;transform:scale(.85)}}.dgPulse{transform-box:fill-box;transform-origin:center;animation:dgPulse 2.6s ease-in-out infinite}@media print{.dgPulse{animation:none}}</style>
</defs>`);
  o.push(`<rect width="${W}" height="${H}" fill="#0b1626"/>`);
  o.push(`<rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}" fill="url(#dgSea)"/>`);
  o.push(`<g clip-path="url(#dgClip)">`);
  // Graticule.
  for (let lon = Math.ceil(view.w); lon <= view.e; lon++) {
    const [x] = px(lon, 0);
    o.push(`<line x1="${f(x)}" y1="${MAP.y}" x2="${f(x)}" y2="${MAP.y + MAP.h}" stroke="#1b3150" stroke-width="0.6" stroke-dasharray="2 5"/>`);
  }
  for (let lat = Math.ceil(view.s); lat <= view.n; lat++) {
    const [, y] = px(0, lat);
    o.push(`<line x1="${MAP.x}" y1="${f(y)}" x2="${MAP.x + MAP.w}" y2="${f(y)}" stroke="#1b3150" stroke-width="0.6" stroke-dasharray="2 5"/>`);
  }
  const inView = PROVINCES.filter((p) => !(p.bbox[2] < view.w || p.bbox[0] > view.e || p.bbox[3] < view.s || p.bbox[1] > view.n));
  // Neighbours, dimmed.
  for (const p of inView.filter((q) => q.country !== opts.country)) {
    const risk = stateRisk.get(`${p.country}|${p.name}`);
    o.push(`<path d="${p.rings.map(path).join("")}" fill="${risk ? RISK_FILL[risk] : "#16273d"}" fill-opacity="${risk ? 0.28 : 1}" stroke="#25405f" stroke-width="0.7" fill-rule="evenodd"/>`);
  }
  // The focus country, lit, its states washed by risk, edged in gold: a wide gold line under the fills shows only
  // along the outer border, since the fills cover it wherever two states meet.
  o.push(`<path d="${own.map((p) => p.rings.map(path).join("")).join("")}" fill="none" stroke="#d4af37" stroke-width="5" stroke-linejoin="round" filter="url(#dgGlow)"/>`);
  for (const p of own) {
    const risk = stateRisk.get(`${p.country}|${p.name}`);
    o.push(`<path d="${p.rings.map(path).join("")}" fill="#1f3a5c"/>`);
    if (risk) o.push(`<path d="${p.rings.map(path).join("")}" fill="${RISK_FILL[risk]}" fill-opacity="${risk === "Extreme" ? 0.5 : risk === "High" ? 0.42 : 0.32}"/>`);
    o.push(`<path d="${p.rings.map(path).join("")}" fill="none" stroke="#5f80a8" stroke-width="0.8" stroke-opacity="0.8"/>`);
  }
  // Country names of the neighbours, large and faint.
  const byCountry = new Map<string, { x: number; y: number; n: number }>();
  for (const p of inView.filter((q) => q.country !== opts.country)) {
    const [x, y] = px((Math.max(p.bbox[0], view.w) + Math.min(p.bbox[2], view.e)) / 2, (Math.max(p.bbox[1], view.s) + Math.min(p.bbox[3], view.n)) / 2);
    const c = byCountry.get(p.country) ?? { x: 0, y: 0, n: 0 };
    byCountry.set(p.country, { x: c.x + x, y: c.y + y, n: c.n + 1 });
  }
  for (const [code, v] of byCountry) {
    const name = (AFRICA_GEO_COUNTRIES[code]?.name ?? code).toUpperCase();
    const x = Math.min(MAP.x + MAP.w - name.length * 8, Math.max(MAP.x + name.length * 8, v.x / v.n));
    const y = Math.min(MAP.y + MAP.h - 24, Math.max(MAP.y + 30, v.y / v.n));
    o.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="middle" font-size="19" font-weight="700" letter-spacing="5" fill="#3d5b80" fill-opacity="0.75">${esc(name)}</text>`);
  }
  // State names inside the focus country.
  for (const p of own) {
    const [a, b, c, d] = p.bbox;
    const [x1, y1] = px(a, d);
    const [x2, y2] = px(c, b);
    if (x2 - x1 < 70 || y2 - y1 < 30) continue;
    const [x, y] = px((a + c) / 2, (b + d) / 2);
    o.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="middle" font-size="10.5" letter-spacing="1.4" fill="#9fb6d3" fill-opacity="0.75">${esc(p.name.toUpperCase())}</text>`);
  }

  // Pins in view: halo, pin, number, place label. Those outside: an edge chip pointing towards them.
  const inside = opts.pins.filter((p) => p.lon >= view.w && p.lon <= view.e && p.lat >= view.s && p.lat <= view.n);
  const outside = opts.pins.filter((p) => !inside.includes(p));
  const placed: [number, number][] = [];
  for (const pin of [...inside].sort((a, b) => RISK_ORDER.indexOf(b.risk) - RISK_ORDER.indexOf(a.risk))) {
    let [x, y] = px(pin.lon, pin.lat);
    // Nudge pins that would sit on top of each other.
    for (let i = 0; i < 6 && placed.some(([a, b]) => Math.hypot(a - x, b - y) < 22); i++) {
      x += 16 * Math.cos(i * 2.1);
      y += 16 * Math.sin(i * 2.1);
    }
    placed.push([x, y]);
    const r = HALO[pin.risk];
    o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="url(#dgHalo${pin.risk})"${pin.risk === "Extreme" || pin.risk === "High" ? ' class="dgPulse"' : ""}/>`);
    o.push(`<g filter="url(#dgShadow)"><path d="M${f(x)},${f(y)} c-3,-7 -11,-11 -11,-19 a11,11 0 1 1 22,0 c0,8 -8,12 -11,19z" fill="${pin.color}" stroke="#fff" stroke-width="1.6"/></g>`);
    o.push(`<text x="${f(x)}" y="${f(y - 15.5)}" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fff">${pin.n}</text>`);
    if (pin.place) o.push(`<text x="${f(x + 14)}" y="${f(y - 4)}" font-size="11.5" font-weight="600" fill="#eef3fa" stroke="#0b1626" stroke-width="3" paint-order="stroke">${esc(clip(pin.place, 26))}</text>`);
  }
  o.push(`</g>`);
  // Edge chips for developments off the frame.
  const cxm = MAP.x + MAP.w / 2;
  const cym = MAP.y + MAP.h / 2;
  const usedEdge: [number, number][] = [];
  for (const pin of outside) {
    const [tx, ty] = px(pin.lon, pin.lat);
    const dx = tx - cxm;
    const dy = ty - cym;
    const t = Math.min((MAP.w / 2 - 92) / Math.abs(dx || 1e-6), (MAP.h / 2 - 22) / Math.abs(dy || 1e-6));
    let x = cxm + dx * t;
    let y = cym + dy * t;
    while (usedEdge.some(([a, b]) => Math.abs(a - x) < 170 && Math.abs(b - y) < 26)) y += 28;
    usedEdge.push([x, y]);
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    const label = clip([pin.place, pin.countryName].filter(Boolean).join(", ") || pin.title, 22);
    o.push(`<g transform="translate(${f(x)},${f(y)})"><rect x="-86" y="-12" width="172" height="24" rx="12" fill="#0b1626" fill-opacity="0.88" stroke="${pin.color}" stroke-width="1.4"/>`);
    o.push(`<circle cx="-72" cy="0" r="9" fill="${pin.color}"/><text x="-72" y="4" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fff">${pin.n}</text>`);
    o.push(`<text x="-58" y="4" font-size="11" fill="#e6edf7">${esc(label)}</text>`);
    o.push(`<g transform="translate(76,0) rotate(${f(ang)})"><path d="M-4,-5 L5,0 L-4,5z" fill="${pin.color}"/></g></g>`);
  }
  // Compass and scale.
  const sx = MAP.x + 28;
  const sy = MAP.y + MAP.h - 28;
  const kmPx = 111.32 / scale;
  const niceKm = [50, 100, 200, 250, 500].find((km) => km / kmPx > 70) ?? 500;
  o.push(`<g><line x1="${sx}" y1="${sy}" x2="${f(sx + niceKm / kmPx)}" y2="${sy}" stroke="#c9d6e8" stroke-width="2"/><line x1="${sx}" y1="${sy - 5}" x2="${sx}" y2="${sy + 5}" stroke="#c9d6e8" stroke-width="2"/><line x1="${f(sx + niceKm / kmPx)}" y1="${sy - 5}" x2="${f(sx + niceKm / kmPx)}" y2="${sy + 5}" stroke="#c9d6e8" stroke-width="2"/><text x="${sx}" y="${sy - 9}" font-size="11" fill="#c9d6e8">${niceKm} km</text></g>`);
  const nx = MAP.x + MAP.w - 34;
  const ny = MAP.y + 40;
  o.push(`<g transform="translate(${nx},${ny})"><circle r="17" fill="#0b1626" fill-opacity="0.7" stroke="#3a5577"/><path d="M0,-13 L5,3 L0,0 L-5,3z" fill="#d4af37"/><path d="M0,13 L5,-3 L0,0 L-5,-3z" fill="#5f7896"/><text y="-20" text-anchor="middle" font-size="10" font-weight="700" fill="#d4af37">N</text></g>`);

  // Title strip.
  o.push(`<rect x="0" y="0" width="${W}" height="64" fill="#0f1b2d"/><rect x="0" y="62" width="${W}" height="2" fill="#d4af37"/>`);
  o.push(`<text x="24" y="28" font-size="11" letter-spacing="3" font-weight="700" fill="#d4af37">RISK MAP</text>`);
  o.push(`<text x="24" y="50" font-size="19" font-weight="700" fill="#fff">${esc(opts.countryName)} — risks identified on ${esc(opts.dayLabel)}</text>`);
  let lx = 640;
  for (const r of RISK_ORDER) {
    o.push(`<circle cx="${lx}" cy="38" r="7" fill="${RISK_FILL[r]}"/><text x="${lx + 12}" y="42" font-size="12" fill="#c9d6e8">${r}</text>`);
    lx += r.length * 7 + 34;
  }

  // Side panel: every pin with its risk.
  const PX = MAP.w;
  o.push(`<rect x="${PX}" y="64" width="${W - PX}" height="${H - 64}" fill="#0f1b2d"/><line x1="${PX}" y1="64" x2="${PX}" y2="${H}" stroke="#24405f"/>`);
  o.push(`<text x="${PX + 22}" y="96" font-size="11" letter-spacing="2.6" font-weight="700" fill="#8fa6c4">RISK PICTURE</text>`);
  let py = 116;
  const rowH = Math.min(46, (H - 150) / Math.max(1, opts.pins.length));
  for (const pin of opts.pins) {
    if (py > H - 70) break;
    o.push(`<circle cx="${PX + 34}" cy="${py + 10}" r="11" fill="${pin.color}"/><text x="${PX + 34}" y="${py + 14}" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">${pin.n}</text>`);
    o.push(`<text x="${PX + 54}" y="${py + 9}" font-size="12.2" font-weight="600" fill="#eef3fa">${esc(clip(pin.title, 40))}</text>`);
    o.push(`<rect x="${PX + 54}" y="${py + 15}" width="${pin.risk.length * 6.6 + 14}" height="15" rx="7.5" fill="${RISK_FILL[pin.risk]}" fill-opacity="0.2" stroke="${RISK_FILL[pin.risk]}" stroke-width="0.8"/><text x="${PX + 61}" y="${py + 26}" font-size="10" font-weight="700" fill="${RISK_FILL[pin.risk]}">${pin.risk.toUpperCase()}</text>`);
    if (pin.place) o.push(`<text x="${PX + 54 + pin.risk.length * 6.6 + 22}" y="${py + 26}" font-size="10.5" fill="#8fa6c4">${esc(clip(pin.place, 30))}</text>`);
    py += Math.max(rowH, 40);
  }
  let gx = PX + 22;
  const gy = H - 24;
  for (const l of opts.legend) {
    o.push(`<path transform="translate(${gx + 6},${gy + 6}) scale(0.55)" d="M0,0 c-3,-7 -11,-11 -11,-19 a11,11 0 1 1 22,0 c0,8 -8,12 -11,19z" fill="${l.color}"/><text x="${gx + 16}" y="${gy}" font-size="10.5" fill="#c9d6e8">${esc(l.label)}</text>`);
    gx += l.label.length * 5.6 + 30;
  }
  o.push(`</svg>`);
  return o.join("");
}
