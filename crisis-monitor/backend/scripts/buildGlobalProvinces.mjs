#!/usr/bin/env node
/**
 * One-off generator for src/data/globalProvinces.json: the states and provinces of every country outside Africa and
 * the Middle East, for the risk picture, province labels and province shading (lib/conflictZones.ts). Not part of the
 * Worker build. Source: Natural Earth 1:10m admin-1 (public domain):
 *
 *   curl -L -o /tmp/adm1.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
 *   node scripts/buildGlobalProvinces.mjs /tmp/adm1.geojson src/data
 *
 * Outlines are simplified by tier (globalTiers.json): ~2 km for tier 1, ~5 km for tier 2, ~15 km elsewhere; islands
 * smaller than about 10 km across are dropped unless they are a province's only land.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [src, outDir] = process.argv.slice(2);
const countries = JSON.parse(readFileSync(join(outDir, "globalCountries.json"), "utf8"));
const adm = JSON.parse(readFileSync(src, "utf8"));
const TOL = { 1: 0.02, 2: 0.05, 3: 0.15 };
const DEC = { 1: 1000, 2: 200, 3: 50 };

function dp(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-12;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
/** A closed ring: simplified in two halves, since its ends meet. */
const dpRing = (r, tol) => {
  const m = Math.floor(r.length / 2);
  return [...dp(r.slice(0, m + 1), tol).slice(0, -1), ...dp(r.slice(m), tol)];
};
const area = (r) => Math.abs(r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + (x1 * y2 - x2 * y1); }, 0) / 2);

const out = [];
for (const f of adm.features) {
  const p = f.properties;
  const cc = p.iso_a2 === "-99" ? (p.adm0_a3 === "KOS" ? "XK" : null) : p.iso_a2;
  if (!cc || !countries[cc] || !f.geometry) continue;
  const tier = countries[cc].tier;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  const simplify = (tol, dec) => polys.map((poly) => dpRing(poly[0], tol).map(([x, y]) => [Math.round(x * dec) / dec, Math.round(y * dec) / dec])).filter((r) => r.length >= 4);
  // A small province that vanishes at its tier's tolerance is kept at the finest one.
  let rings = simplify(TOL[tier], DEC[tier]);
  if (!rings.length) rings = simplify(0.005, 1000);
  if (!rings.length) continue;
  const biggest = rings.reduce((a, b) => (area(b) > area(a) ? b : a));
  rings = rings.filter((r) => r === biggest || area(r) > 0.008);
  out.push([cc, p.name_en || p.name || p.woe_name || "?", rings]);
}
writeFileSync(join(outDir, "globalProvinces.json"), JSON.stringify(out));
console.log(`provinces: ${out.length}`);
