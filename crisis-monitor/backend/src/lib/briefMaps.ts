import { PROVINCES, type Province } from "./conflictZones";
import { AFRICA_GEO_COUNTRIES } from "./africaGeo";
import { wrap, type DigestMap, type MapSpot } from "./digestMap";
import { attributionSvg, basemapSvg, mercatorFrame, tilesFor } from "./basemap";

/**
 * Two more briefing plates for the digest, in the same style as the conflict map (lib/digestMap.ts), each one SVG
 * with hover cards (pure CSS) and the spots the interactive PDF needs:
 *
 *   regionalMap: the neighbours' developments. Each neighbour washed in the colour of its highest risk of the day,
 *   every development pinned (security a teardrop, political a square, humanitarian a circle) and numbered as in the
 *   digest; for violent developments close to the focus country, a dashed line to the nearest point of its border
 *   with the distance, so what could spill over reads at a glance.
 *
 *   warningMap: the early warnings as zones whose size shows the reach of the risk (local, a state, the country,
 *   across borders) and whose colour shows the confidence, numbered as in the list, over the faint pattern of the
 *   past week's incidents for context. Assessments, not events: drawn as dashed, open zones.
 */

const W = 1200;
const H = 800;
const TOP = 70;
const PANEL = 320;
const MAP = { x: 0, y: TOP, w: W - PANEL, h: H - TOP };
const RISK: Record<string, string> = { Extreme: "#ff3b3b", High: "#ff8a2a", Moderate: "#ffc94a", Low: "#4fd18b" };
const CONF: Record<string, string> = { High: "#ff3b3b", Medium: "#ff8a2a", Low: "#ffc94a", Unverified: "#9fb2c8" };
const REACH_KM: Record<string, number> = { local: 35, subnational: 110, national: 260, "cross-border": 200 };
const f = (n: number) => n.toFixed(1);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const africa = new Set(Object.keys(AFRICA_GEO_COUNTRIES));
/** Wraps every title in full (never cut short) at the largest font size that lets the whole list fit the space. */
export function fitList(titles: string[], width: number, space: number, extraPerItem: number, sizes = [11.8, 11, 10.4, 9.8, 9.2, 8.6]) {
  for (const fs of sizes) {
    const chars = Math.floor(width / (fs * 0.53));
    const lines = titles.map((t) => wrap(t, chars, 99));
    const need = lines.reduce((sum, l) => sum + l.length * fs * 1.22 + extraPerItem, 0);
    if (need <= space || fs === sizes[sizes.length - 1]) return { fs, lines, lead: fs * 1.22 };
  }
  throw new Error("unreachable");
}
const countryName = (c: string) => AFRICA_GEO_COUNTRIES[c]?.name ?? c;

/** The projection, frame and drawing helpers shared by both maps. */
function canvas(countries: string[], root: string, pad = 0.08, basemap?: string) {
  const provs = PROVINCES.filter((p) => countries.includes(p.country));
  let [minLon, minLat, maxLon, maxLat] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of provs) {
    if (p.bbox[0] < -26 || p.bbox[1] < -36) continue;
    minLon = Math.min(minLon, p.bbox[0]);
    minLat = Math.min(minLat, p.bbox[1]);
    maxLon = Math.max(maxLon, p.bbox[2]);
    maxLat = Math.max(maxLat, p.bbox[3]);
  }
  if (!Number.isFinite(minLon)) return null;
  const m = Math.max(maxLon - minLon, maxLat - minLat) * pad;
  minLon -= m; maxLon += m; minLat -= m; maxLat += m;
  // Web Mercator, so the MapTiler base map sits exactly under the drawing (14 Dec 2026).
  const frame = mercatorFrame(minLon, minLat, maxLon, maxLat, MAP);
  const { px, view } = frame;
  const base = basemapSvg(frame, basemap);
  const tiles = tilesFor(frame).map((t) => t.key);
  /** Opens and closes the see-through layer of country fills over the base map. */
  const shadeOpen = (o: string[]) => o.push(base, base ? `<g opacity="0.55">` : "");
  const shadeClose = (o: string[]) => o.push(base ? `</g>` : "");
  const attribution = (o: string[]) => o.push(base ? attributionSvg(MAP) : "");
  const pathOf = (p: Province) =>
    p.rings
      .map((ring) => {
        let d = "";
        let last: [number, number] | null = null;
        for (const [lon, lat] of ring) {
          const q = px(lon, lat);
          if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 1.1) continue;
          d += `${d ? "L" : "M"}${f(q[0])},${f(q[1])}`;
          last = q;
        }
        return d.length > 12 ? d + "Z" : "";
      })
      .join("");
  /** A country's outer border only: the edges of its states that no other of its states shares. */
  const outlineOf = (code: string) => {
    const key = (a: [number, number]) => `${a[0].toFixed(3)},${a[1].toFixed(3)}`;
    const count = new Map<string, number>();
    const rings = PROVINCES.filter((p) => p.country === code).flatMap((p) => p.rings);
    for (const r of rings)
      for (let i = 1; i < r.length; i++) {
        const a = key(r[i - 1]), b = key(r[i]);
        const k = a < b ? `${a}|${b}` : `${b}|${a}`;
        count.set(k, (count.get(k) ?? 0) + 1);
      }
    let d = "";
    for (const r of rings) {
      let open = false;
      let last: [number, number] | null = null;
      for (let i = 1; i < r.length; i++) {
        const a = key(r[i - 1]), b = key(r[i]);
        const outer = count.get(a < b ? `${a}|${b}` : `${b}|${a}`) === 1;
        if (!outer) {
          open = false;
          continue;
        }
        const q1 = px(r[i - 1][0], r[i - 1][1]);
        const q2 = px(r[i][0], r[i][1]);
        if (!open) {
          d += `M${f(q1[0])},${f(q1[1])}`;
          open = true;
          last = q1;
        }
        if (last && Math.hypot(q2[0] - last[0], q2[1] - last[1]) < 1.1 && i < r.length - 1) continue;
        d += `L${f(q2[0])},${f(q2[1])}`;
        last = q2;
      }
    }
    return d;
  };
  const visible = PROVINCES.filter((p) => !(p.bbox[2] < view.w || p.bbox[0] > view.e || p.bbox[3] < view.s || p.bbox[1] > view.n));
  const kmPx = frame.kmPx;
  const cards: string[] = [];
  const css: string[] = [];
  const spots: MapSpot[] = [];
  /** Hover card beside a marker. */
  const card = (id: string, x: number, y: number, color: string, kicker: string, title: string, body: string[], link: boolean) => {
    const cw = 300;
    const tl = wrap(title, 42, 3);
    const ch = 30 + tl.length * 16 + body.length * 14.5 + (link ? 18 : 0) + 8;
    const bx = x + 18 + cw > MAP.x + MAP.w ? x - 18 - cw : x + 18;
    const by = Math.min(Math.max(MAP.y + 6, y - ch / 2), MAP.y + MAP.h - ch - 6);
    const t = [`<g class="bmcard" id="${id}c" filter="url(#${root}Sh)"><rect x="${f(bx)}" y="${f(by)}" width="${cw}" height="${f(ch)}" rx="8" fill="#0a1424" fill-opacity="0.97" stroke="${color}" stroke-width="1.5"/><rect x="${f(bx)}" y="${f(by)}" width="5" height="${f(ch)}" rx="2" fill="${color}"/>`];
    t.push(`<text x="${f(bx + 16)}" y="${f(by + 19)}" font-size="9.5" font-weight="800" letter-spacing="1.6" fill="${color}">${esc(kicker.toUpperCase())}</text>`);
    let ty = by + 38;
    for (const l of tl) {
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
    css.push(`.${root}:has(#${id}:hover) #${id}c,.${root}:has(#${id}:focus) #${id}c`);
  };
  const open = (label: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" class="${root}" style="width:100%;height:auto;display:block;font-family:Inter,'Segoe UI',system-ui,-apple-system,Arial,sans-serif">` +
    `<defs><linearGradient id="${root}Sea" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#07111e"/><stop offset="1" stop-color="#0d1d33"/></linearGradient>` +
    `<filter id="${root}Glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
    `<filter id="${root}Sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#000" flood-opacity="0.6"/></filter>` +
    `<marker id="${root}Arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#e6edf7"/></marker>` +
    `<clipPath id="${root}Clip"><rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}"/></clipPath></defs>` +
    `<rect width="${W}" height="${H}" fill="#0b1626"/><rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}" fill="url(#${root}Sea)"/>`;
  const close = () =>
    `<g>${cards.join("")}</g><style>@keyframes anDrop{from{transform:translateY(-26px);opacity:0}}@keyframes anZone{from{transform:scale(.2);opacity:0}}.an-drop{transform-box:fill-box;animation:anDrop .65s cubic-bezier(.2,.9,.3,1.25) both;animation-delay:calc(var(--i,0)*90ms + .2s)}.an-zone{transform-box:fill-box;transform-origin:center;animation:anZone 1s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*180ms + .2s)}@supports (animation-timeline: view()){.an-drop,.an-zone{animation-timeline:view();animation-range:entry 0% cover 35%;animation-delay:0s}}@media print,(prefers-reduced-motion:reduce){.an-drop,.an-zone{animation:none}}.bmcard{opacity:0;pointer-events:none;transition:opacity .12s}.bmhv{cursor:pointer;outline:none}${css.length ? `${css.join(",")}{opacity:1}` : ""}@keyframes bmPulse{0%{opacity:.9;transform:scale(.9)}70%{opacity:.25;transform:scale(1.12)}100%{opacity:.9;transform:scale(.9)}}.bmPulse{transform-box:fill-box;transform-origin:center;animation:bmPulse 2.8s ease-out infinite}@media print{.bmPulse{animation:none}.bmcard{display:none}}</style></svg>`;
  const titleStrip = (o: string[], kicker: string, title: string, hint: string) => {
    o.push(`<rect x="0" y="0" width="${W}" height="${TOP}" fill="#0f1b2d"/><rect x="0" y="${TOP - 2}" width="${W}" height="2" fill="#d4af37"/>`);
    o.push(`<text x="24" y="28" font-size="11" letter-spacing="3" font-weight="700" fill="#d4af37">${esc(kicker)}</text><text x="24" y="54" font-size="20" font-weight="700" fill="#fff">${esc(title)}</text>`);
    o.push(`<text x="${W - 24}" y="54" text-anchor="end" font-size="11" fill="#8fa6c4">${esc(hint)}</text>`);
  };
  const scaleBar = (o: string[]) => {
    const sx = MAP.x + 22, sy = MAP.y + MAP.h - 20;
    const nice = [25, 50, 100, 200, 250, 500, 1000].find((km) => km / kmPx > 80) ?? 1000;
    o.push(`<g><rect x="${sx - 8}" y="${sy - 22}" width="${f(nice / kmPx + 46)}" height="30" rx="5" fill="#07111e" fill-opacity="0.75"/><line x1="${sx}" y1="${sy}" x2="${f(sx + nice / kmPx)}" y2="${sy}" stroke="#c9d6e8" stroke-width="2"/><text x="${sx}" y="${sy - 8}" font-size="10.5" fill="#c9d6e8">${nice} km</text></g>`);
  };
  const countryLabels = (o: string[], codes: Iterable<string>, color = "#5a7aa3", size = 15) => {
    const acc = new Map<string, { x: number; y: number; a: number }>();
    for (const p of visible) {
      const a = (p.bbox[2] - p.bbox[0]) * (p.bbox[3] - p.bbox[1]);
      const [x, y] = px((Math.max(p.bbox[0], view.w) + Math.min(p.bbox[2], view.e)) / 2, (Math.max(p.bbox[1], view.s) + Math.min(p.bbox[3], view.n)) / 2);
      const c = acc.get(p.country) ?? { x: 0, y: 0, a: 0 };
      acc.set(p.country, { x: c.x + x * a, y: c.y + y * a, a: c.a + a });
    }
    const want = new Set(codes);
    for (const [code, v] of acc) {
      if (!want.has(code) || v.a < 0.5) continue;
      const name = countryName(code).toUpperCase();
      const x = Math.min(MAP.x + MAP.w - name.length * 5, Math.max(MAP.x + name.length * 5, v.x / v.a));
      const y = Math.min(MAP.y + MAP.h - 30, Math.max(MAP.y + 26, v.y / v.a));
      o.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="middle" font-size="${size}" font-weight="700" letter-spacing="4" fill="${color}" fill-opacity="0.85" style="pointer-events:none">${esc(name)}</text>`);
    }
  };
  /** A country's centre, for developments without a precise place. */
  const centreOf = (code: string): [number, number] | null => {
    let x = 0, y = 0, a = 0;
    for (const p of PROVINCES.filter((q) => q.country === code)) {
      const ar = (p.bbox[2] - p.bbox[0]) * (p.bbox[3] - p.bbox[1]);
      x += ((p.bbox[0] + p.bbox[2]) / 2) * ar;
      y += ((p.bbox[1] + p.bbox[3]) / 2) * ar;
      a += ar;
    }
    return a ? [y / a, x / a] : null;
  };
  const inFrame = (lat: number, lon: number) => lon >= view.w && lon <= view.e && lat >= view.s && lat <= view.n;
  return { px, view, pathOf, outlineOf, visible, kmPx, card, cards, css, spots, open, close, titleStrip, scaleBar, countryLabels, centreOf, inFrame, tiles, shadeOpen, shadeClose, attribution };
}

export interface RegionalPin {
  n: number;
  title: string;
  country: string;
  place: string | null;
  lat: number | null;
  lon: number | null;
  risk: string;
  kind: "security" | "political" | "humanitarian";
  summary: string;
  url: string | null;
  priority?: string;
}

const KIND_LABEL = { security: "Security", political: "Political", humanitarian: "Humanitarian" };
const marker = (kind: RegionalPin["kind"], x: number, y: number, color: string) =>
  kind === "security"
    ? `<path d="M${f(x)},${f(y)} c-3.5,-8 -13,-12 -13,-22 a13,13 0 1 1 26,0 c0,10 -9.5,14 -13,22z" fill="#0b1626" stroke="${color}" stroke-width="2.8"/>`
    : kind === "political"
      ? `<rect x="${f(x - 12)}" y="${f(y - 34)}" width="24" height="24" rx="4" fill="#0b1626" stroke="${color}" stroke-width="2.8"/><path d="M${f(x - 5)},${f(y - 10)} L${f(x)},${f(y - 2)} L${f(x + 5)},${f(y - 10)}z" fill="${color}"/>`
      : `<circle cx="${f(x)}" cy="${f(y - 22)}" r="12.5" fill="#0b1626" stroke="${color}" stroke-width="2.8"/><path d="M${f(x - 4)},${f(y - 10)} L${f(x)},${f(y - 2)} L${f(x + 4)},${f(y - 10)}z" fill="${color}"/>`;

/** The neighbours' developments around the focus country (or, for the Africa digest, those beyond the continent). */
export function regionalMap(opts: { scope: string; scopeName: string; dayLabel: string; neighbours: string[]; pins: RegionalPin[]; basemap?: string }): DigestMap | null {
  if (!opts.pins.length) return null;
  const continent = opts.scope === "AFR";
  const countries = continent
    ? [...new Set([...opts.pins.map((p) => p.country), ...Object.keys(AFRICA_GEO_COUNTRIES)])]
    : [...new Set([opts.scope, ...opts.neighbours, ...opts.pins.map((p) => p.country)])];
  const c = canvas(countries.filter((x) => PROVINCES.some((p) => p.country === x)), "rgmap", continent ? 0.04 : 0.06, opts.basemap);
  if (!c) return null;
  const RANK = ["Extreme", "High", "Moderate", "Low"];
  const worst = new Map<string, string>();
  for (const p of opts.pins) {
    const cur = worst.get(p.country);
    if (!cur || RANK.indexOf(p.risk) < RANK.indexOf(cur)) worst.set(p.country, p.risk);
  }
  const o: string[] = [c.open(`${opts.scopeName}: regional developments`)];
  o.push(`<g clip-path="url(#rgmapClip)">`);
  c.shadeOpen(o);
  // Layered so only outer borders show: every state neutral; then each neighbour with developments drawn with a wide
  // border line in its risk colour and filled again on top in an opaque tint, which hides the lines between its own
  // states and leaves the outer half of its border; the focus country the same way in gold.
  const blend = (hex: string, a: number) => {
    const base = [0x12, 0x22, 0x38];
    const c2 = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return `rgb(${base.map((b2, i) => Math.round(b2 * (1 - a) + c2[i] * a)).join(",")})`;
  };
  for (const p of c.visible) {
    const d = c.pathOf(p);
    if (d) o.push(`<path d="${d}" fill="#122238" stroke="#1a3150" stroke-width="0.5" fill-rule="evenodd"/>`);
  }
  const layer = (code: string, stroke: string, fill: string, width: number, glow: boolean) => {
    const provs = PROVINCES.filter((p) => p.country === code).map((p) => c.pathOf(p)).filter(Boolean);
    if (!provs.length) return;
    o.push(`<path d="${provs.join("")}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"${glow ? ` filter="url(#rgmapGlow)"` : ""}/>`);
    for (const d of provs) o.push(`<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="0.8" fill-rule="evenodd"/>`);
    for (const d of provs) o.push(`<path d="${d}" fill="none" stroke="#ffffff" stroke-opacity="0.07" stroke-width="0.5"/>`);
  };
  const RANKS = ["Low", "Moderate", "High", "Extreme"];
  for (const [code, r] of [...worst].filter(([k]) => k !== opts.scope).sort((a, b) => RANKS.indexOf(a[1]) - RANKS.indexOf(b[1])))
    layer(code, RISK[r], blend(RISK[r], r === "Extreme" ? 0.2 : r === "High" ? 0.15 : 0.1), 4, false);
  if (!continent) layer(opts.scope, "#d4af37", "#1b3253", 5, true);
  c.shadeClose(o);
  c.countryLabels(o, continent ? [...worst.keys()].filter((k) => !africa.has(k)) : countries, "#7f9cc0", continent ? 13 : 15);

  // Distance to the focus country's border, for violent developments nearby.
  const border: [number, number][] = continent ? [] : PROVINCES.filter((p) => p.country === opts.scope).flatMap((p) => p.rings.flatMap((r) => r.filter((_, i) => i % 3 === 0)));
  const placed: [number, number][] = [];
  const pins = opts.pins.map((p) => {
    let lat = p.lat, lon = p.lon, approx = false;
    if (lat == null || lon == null) {
      const ctr = c.centreOf(p.country);
      if (ctr) [lat, lon] = ctr;
      approx = true;
    }
    return { ...p, lat, lon, approx };
  });
  const lines: string[] = [];
  const marks: string[] = [];
  const tags: string[] = [];
  for (const p of pins) {
    if (p.lat == null || p.lon == null || !c.inFrame(p.lat, p.lon)) continue;
    let [x, y] = c.px(p.lon, p.lat);
    for (let i = 0; i < 8 && placed.some(([a, b]) => Math.hypot(a - x, b - y) < 30); i++) {
      x += 22 * Math.cos(i * 2.1);
      y += 22 * Math.sin(i * 2.1);
    }
    placed.push([x, y]);
    const color = RISK[p.risk] ?? RISK.Moderate;
    let toBorder: number | null = null;
    if (border.length && p.kind === "security" && (p.risk === "Extreme" || p.risk === "High") && !p.approx) {
      let best: [number, number] | null = null;
      let bestKm = Infinity;
      for (const [blon, blat] of border) {
        const d = Math.hypot((blon - p.lon) * 111.32 * Math.cos((p.lat * Math.PI) / 180), (blat - p.lat) * 110.57);
        if (d < bestKm) [bestKm, best] = [d, [blon, blat]];
      }
      if (best && bestKm >= 30 && bestKm < 450) {
        toBorder = Math.round(bestKm);
        const [bx, by] = c.px(best[0], best[1]);
        lines.push(`<path d="M${f(x)},${f(y)} L${f(bx)},${f(by)}" stroke="${color}" stroke-width="2" stroke-dasharray="6 5" fill="none" marker-end="url(#rgmapArr)" opacity="0.9"/>`);
        tags.push(`<g style="pointer-events:none"><rect x="${f(x - 30)}" y="${f(y + 4)}" width="60" height="17" rx="8.5" fill="#0b1626" stroke="${color}" stroke-width="1"/><text x="${f(x)}" y="${f(y + 16)}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">${toBorder} km</text></g>`);
      }
    }
    const id = `rgp${p.n}`;
    const glow = p.risk === "Extreme" || p.risk === "High" ? `<circle cx="${f(x)}" cy="${f(y - 20)}" r="26" fill="${color}" fill-opacity="0.18" class="bmPulse"/>` : "";
    const a = p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener" xlink:href="${esc(p.url)}">` : "";
    marks.push(`${a}<g id="${id}" class="bmhv an-drop" style="--i:${p.n}" tabindex="0" filter="url(#rgmapSh)">${glow}${marker(p.kind, x, y, color)}<text x="${f(x)}" y="${f(y - 18)}" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">${p.n}</text></g>${p.url ? "</a>" : ""}`);
    const body = [
      clip([p.place, countryName(p.country)].filter(Boolean).join(", ") + (p.approx ? " (country)" : ""), 46),
      [KIND_LABEL[p.kind], `${p.risk} risk`, p.priority && `${p.priority} priority`].filter(Boolean).join(" · "),
      ...(toBorder != null ? [`${toBorder} km from the ${opts.scopeName} border`] : border.length && p.kind === "security" && !p.approx ? [`Close to the ${opts.scopeName} border`] : []),
      ...wrap(p.summary, 46, 5),
    ];
    c.card(id, x, y - 20, color, `${countryName(p.country)} · development ${p.n}`, p.title, body, !!p.url);
    c.spots.push({ id, kind: "development", x, y: y - 20, r: 16, title: `${p.n}. ${p.title}`, lines: body, url: p.url, color, meta: body.slice(0, toBorder != null ? 3 : 2), full: p.summary });
  }
  o.push(lines.join(""), marks.join(""), tags.join(""), `</g>`);
  c.attribution(o);
  c.scaleBar(o);
  c.titleStrip(o, continent ? "INTERNATIONAL DEVELOPMENTS AFFECTING AFRICA" : "REGIONAL & NEIGHBOURING COUNTRIES", `Around ${opts.scopeName} — ${opts.dayLabel}`, "Hover a marker for details · click to open its source");

  // Panel: by country, worst first.
  const P = MAP.w;
  o.push(`<rect x="${P}" y="${TOP}" width="${PANEL}" height="${H - TOP}" fill="#0f1b2d"/><line x1="${P}" y1="${TOP}" x2="${P}" y2="${H}" stroke="#24405f"/>`);
  let ly = TOP + 30;
  o.push(`<text x="${P + 20}" y="${ly}" font-size="10.5" letter-spacing="2.4" font-weight="700" fill="#8fa6c4">BY COUNTRY</text>`);
  ly += 22;
  const byCountry = [...worst].sort((a, b) => RANK.indexOf(a[1]) - RANK.indexOf(b[1]));
  const listed = byCountry.flatMap(([code]) => opts.pins.filter((x) => x.country === code));
  const fitR = fitList(listed.map((p) => p.title), PANEL - 70, H - 180 - ly - byCountry.length * 30, 4, [11, 10.4, 9.8, 9.2, 8.6, 8]);
  let k = 0;
  for (const [code, r] of byCountry) {
    o.push(`<rect x="${P + 20}" y="${f(ly - 12)}" width="${PANEL - 40}" height="20" rx="3" fill="${RISK[r]}" fill-opacity="0.14"/><rect x="${P + 20}" y="${f(ly - 12)}" width="4" height="20" fill="${RISK[r]}"/><text x="${P + 32}" y="${f(ly + 2)}" font-size="12" font-weight="700" fill="#fff">${esc(countryName(code))}</text><text x="${P + PANEL - 26}" y="${f(ly + 2)}" text-anchor="end" font-size="9.5" font-weight="800" letter-spacing="1" fill="${RISK[r]}">${r.toUpperCase()}</text>`);
    ly += 24;
    for (const p of opts.pins.filter((x) => x.country === code)) {
      const lines = fitR.lines[k++];
      o.push(`<text x="${P + 34}" y="${f(ly + 2)}" font-size="${fitR.fs}" font-weight="800" fill="${RISK[p.risk]}">${p.n}</text>`);
      lines.forEach((l, j) => o.push(`<text x="${P + 54}" y="${f(ly + 2 + j * fitR.lead)}" font-size="${fitR.fs}" fill="#c9d6e8">${esc(l)}</text>`));
      ly += lines.length * fitR.lead + 4;
    }
    ly += 6;
  }
  ly = H - 140;
  o.push(`<text x="${P + 20}" y="${ly}" font-size="10.5" letter-spacing="2.4" font-weight="700" fill="#8fa6c4">KEY</text>`);
  ly += 22;
  (["security", "political", "humanitarian"] as const).forEach((k, i) => {
    const x = P + 34 + i * 92;
    o.push(`<g transform="translate(${x - 0},${ly + 16}) scale(0.62) translate(${-x},${-ly - 16})">${marker(k, x, ly + 16, "#c9d6e8")}</g><text x="${x + 12}" y="${ly + 6}" font-size="10.5" fill="#c9d6e8">${KIND_LABEL[k]}</text>`);
  });
  ly += 30;
  let rx = P + 20;
  for (const r of RANK) {
    o.push(`<circle cx="${rx + 6}" cy="${ly - 4}" r="6" fill="${RISK[r]}"/><text x="${rx + 16}" y="${ly}" font-size="10.5" fill="#c9d6e8">${r}</text>`);
    rx += r.length * 6.2 + 30;
  }
  if (!continent) {
    ly += 24;
    o.push(`<line x1="${P + 20}" y1="${ly - 4}" x2="${P + 46}" y2="${ly - 4}" stroke="#e6edf7" stroke-width="2" stroke-dasharray="6 5" marker-end="url(#rgmapArr)"/><text x="${P + 54}" y="${ly}" font-size="10.5" fill="#c9d6e8">Distance to the ${esc(opts.scopeName)} border</text>`);
  }
  o.push(c.close());
  return { svg: o.join(""), w: W, h: H, spots: c.spots, tiles: c.tiles };
}

export interface WarningZone {
  n: number;
  indicator: string;
  geography: string;
  evidence: string;
  implications: string;
  watch: string;
  confidence: string;
  scale: string;
  country: string | null;
  lat: number | null;
  lon: number | null;
}

/** The early warnings as zones over the past week's incidents. */
export function warningMap(opts: { scope: string; scopeName: string; dayLabel: string; zones: WarningZone[]; context: { lat: number; lon: number }[]; basemap?: string }): DigestMap | null {
  const zones = opts.zones.filter((z) => z.lat != null && z.lon != null);
  if (!zones.length) return null;
  const continent = opts.scope === "AFR";
  const countries = continent ? Object.keys(AFRICA_GEO_COUNTRIES) : [...new Set([opts.scope, ...zones.map((z) => z.country ?? opts.scope)])];
  const c = canvas(countries, "ewmap", continent ? 0.04 : 0.1, opts.basemap);
  if (!c) return null;
  const o: string[] = [c.open(`${opts.scopeName}: early warning`)];
  o.push(`<g clip-path="url(#ewmapClip)">`);
  c.shadeOpen(o);
  const focus = new Set(continent ? Object.keys(AFRICA_GEO_COUNTRIES) : [opts.scope]);
  for (const p of c.visible.filter((q) => !focus.has(q.country))) {
    const d = c.pathOf(p);
    if (d) o.push(`<path d="${d}" fill="#112036" stroke="#1a3150" stroke-width="0.6" fill-rule="evenodd"/>`);
  }
  // The focus country: a wide gold line under its states' fills, so only its outer border shows.
  if (!continent) o.push(`<path d="${PROVINCES.filter((p) => p.country === opts.scope).map((p) => c.pathOf(p)).join("")}" fill="none" stroke="#d4af37" stroke-width="5" stroke-linejoin="round" filter="url(#ewmapGlow)" stroke-opacity="0.9"/>`);
  for (const p of c.visible.filter((q) => focus.has(q.country))) {
    const d = c.pathOf(p);
    if (d) o.push(`<path d="${d}" fill="#18304f" stroke="#18304f" stroke-width="0.8" fill-rule="evenodd"/><path d="${d}" fill="none" stroke="#2f4d72" stroke-width="0.6"/>`);
  }
  c.shadeClose(o);
  c.countryLabels(o, continent ? countries : new Set(c.visible.map((p) => p.country).filter((x) => x !== opts.scope)), "#4f6f97", 14);
  // Context: the past week's incidents, faint.
  for (const i of opts.context) {
    if (!c.inFrame(i.lat, i.lon)) continue;
    const [x, y] = c.px(i.lon, i.lat);
    o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="2.4" fill="#9fb2c8" fill-opacity="0.45"/>`);
  }
  // Zones, largest first so small ones stay on top.
  const sized = zones
    .map((z) => ({ z, r: Math.max(22, (REACH_KM[z.scale] ?? 110) / c.kmPx) }))
    .sort((a, b) => b.r - a.r);
  const labels: string[] = [];
  for (const { z, r } of sized) {
    if (!c.inFrame(z.lat!, z.lon!)) continue;
    const [x, y] = c.px(z.lon!, z.lat!);
    const color = CONF[z.confidence] ?? CONF.Low;
    const id = `ewz${z.n}`;
    o.push(`<g id="${id}" class="bmhv an-zone" style="--i:${z.n}" tabindex="0"><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-width="2.2" stroke-dasharray="8 6"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.55)}" fill="${color}" fill-opacity="0.12" class="bmPulse"/>${
      z.scale === "cross-border" ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r + 10)}" fill="none" stroke="${color}" stroke-width="1" stroke-opacity="0.6"/>` : ""
    }</g>`);
    labels.push(`<g style="pointer-events:none"><circle cx="${f(x)}" cy="${f(y)}" r="15" fill="#0b1626" stroke="${color}" stroke-width="2.6" filter="url(#ewmapSh)"/><text x="${f(x)}" y="${f(y + 4.5)}" text-anchor="middle" font-size="12.5" font-weight="800" fill="#fff">${z.n}</text></g>`);
    const body = [
      `${z.confidence} confidence · ${z.scale} reach`,
      `Where: ${clip(z.geography, 40)}`,
      ...wrap(`Evidence: ${z.evidence}`, 46, 3),
      ...wrap(`Could mean: ${z.implications}`, 46, 3),
      ...wrap(`Watch: ${z.watch}`, 46, 2),
    ];
    c.card(id, x, y, color, `Early warning ${z.n} · assessment`, z.indicator, body, false);
    c.spots.push({ id, kind: "escalation", x, y, r: Math.min(r, 40), title: `Early warning ${z.n}: ${z.indicator}`, lines: body, url: null, color,
      meta: [`${z.confidence} confidence`, `${z.scale} reach`, z.geography], full: `Evidence: ${z.evidence} Could mean: ${z.implications} Watch next: ${z.watch}` });
  }
  o.push(labels.join(""), `</g>`);
  c.attribution(o);
  c.scaleBar(o);
  c.titleStrip(o, "EARLY WARNING & EMERGING RISKS", `${opts.scopeName} — ${opts.dayLabel}`, "Assessments, not confirmed events · hover a zone for details");

  const P = MAP.w;
  o.push(`<rect x="${P}" y="${TOP}" width="${PANEL}" height="${H - TOP}" fill="#0f1b2d"/><line x1="${P}" y1="${TOP}" x2="${P}" y2="${H}" stroke="#24405f"/>`);
  let ly = TOP + 30;
  o.push(`<text x="${P + 20}" y="${ly}" font-size="10.5" letter-spacing="2.4" font-weight="700" fill="#8fa6c4">WARNINGS</text>`);
  ly += 24;
  const fit = fitList(opts.zones.map((z) => z.indicator), PANEL - 76, H - 190 - ly, 26);
  opts.zones.forEach((z, i) => {
    const color = CONF[z.confidence] ?? CONF.Low;
    o.push(`<circle cx="${P + 32}" cy="${f(ly - 4)}" r="11" fill="#0b1626" stroke="${color}" stroke-width="2.2"/><text x="${P + 32}" y="${f(ly)}" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">${z.n}</text>`);
    fit.lines[i].forEach((l, j) => o.push(`<text x="${P + 52}" y="${f(ly + j * fit.lead)}" font-size="${fit.fs}" font-weight="600" fill="#eef3fa">${esc(l)}</text>`));
    o.push(`<text x="${P + 52}" y="${f(ly + fit.lines[i].length * fit.lead + 1)}" font-size="9.5" font-weight="700" letter-spacing="0.6" fill="${color}">${esc(z.confidence.toUpperCase())} CONFIDENCE</text>`);
    ly += fit.lines[i].length * fit.lead + 26;
  });
  ly = H - 160;
  o.push(`<text x="${P + 20}" y="${ly}" font-size="10.5" letter-spacing="2.4" font-weight="700" fill="#8fa6c4">CONFIDENCE</text>`);
  ly += 20;
  let rx = P + 20;
  for (const k of ["High", "Medium", "Low"]) {
    o.push(`<circle cx="${rx + 7}" cy="${ly - 4}" r="7" fill="${CONF[k]}" fill-opacity="0.2" stroke="${CONF[k]}" stroke-width="1.8" stroke-dasharray="3 2"/><text x="${rx + 19}" y="${ly}" font-size="10.5" fill="#c9d6e8">${k}</text>`);
    rx += k.length * 6.5 + 40;
  }
  ly += 30;
  o.push(`<text x="${P + 20}" y="${ly}" font-size="10.5" letter-spacing="2.4" font-weight="700" fill="#8fa6c4">REACH</text>`);
  ly += 22;
  rx = P + 20;
  for (const [k, sz] of [["local", 5], ["state", 8], ["national", 11]] as const) {
    o.push(`<circle cx="${rx + 12}" cy="${ly - 4}" r="${sz}" fill="none" stroke="#c9d6e8" stroke-width="1.4" stroke-dasharray="3 2"/><text x="${rx + 28}" y="${ly}" font-size="10.5" fill="#c9d6e8">${k}</text>`);
    rx += 86;
  }
  ly += 26;
  o.push(`<circle cx="${P + 26}" cy="${ly - 4}" r="2.6" fill="#9fb2c8" fill-opacity="0.6"/><text x="${P + 38}" y="${ly}" font-size="10.5" fill="#c9d6e8">Incidents of the past 7 days, for context</text>`);
  o.push(c.close());
  return { svg: o.join(""), w: W, h: H, spots: c.spots, tiles: c.tiles };
}
