#!/usr/bin/env node
/**
 * One-off generator for the global geography (everything outside Africa and the Middle East, which
 * buildGeoData.mjs covers): src/data/globalShapes.json, globalPlaces.json and globalCountries.json.
 * Not part of the Worker build — run by hand when the source data needs refreshing:
 *
 *   mkdir /tmp/geo && cd /tmp/geo && npm init -y
 *   npm i world-atlas topojson-client world-countries cities-with-1000
 *   node <repo>/crisis-monitor/backend/scripts/buildGlobalGeo.mjs <repo>/crisis-monitor/backend/src/data
 *
 * Sources (see THIRD_PARTY_NOTICES.md):
 *   - Country borders: Natural Earth 1:50m via `world-atlas` (public domain), rounded to ~2 km.
 *   - Country names, aliases, demonyms, regions: `world-countries` (ODbL).
 *   - Populated places: GeoNames cities1000 via `cities-with-1000` (CC BY 4.0). Place density follows the tier in
 *     globalTiers.json: tier 1 from 5,000 people, tier 2 from 25,000, the rest from 100,000.
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

const require = createRequire(join(process.cwd(), "noop.js"));
const topo = require("world-atlas/countries-50m.json");
const { feature } = require("topojson-client");
const wc = require("world-countries");
const citiesFile = require("cities-with-1000").file;

const outDir = process.argv[2];
if (!outDir) throw new Error("usage: buildGlobalGeo.mjs <output dir>");
const covered = new Set(Object.keys(JSON.parse(readFileSync(join(outDir, "africaShapes.json"), "utf8"))));
const tiers = JSON.parse(readFileSync(join(outDir, "globalTiers.json"), "utf8"));
const tierOf = (cc) => (tiers.tier1.includes(cc) ? 1 : tiers.tier2.includes(cc) ? 2 : 3);
const MIN_POP = { 1: 5000, 2: 25000, 3: 100000 };

const byNum = new Map(wc.map((c) => [c.ccn3, c]));
const round = (n) => Math.round(n * 50) / 50;
const shapes = {};
for (const f of feature(topo, topo.objects.countries).features) {
  const c = byNum.get(f.id) ?? (f.properties.name === "Kosovo" ? { cca2: "XK" } : null);
  if (!c || covered.has(c.cca2) || c.cca2 === "AQ") continue;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys) {
    const out = [];
    for (const [lon, lat] of poly[0]) {
      const p = [round(lon), round(lat)];
      const q = out[out.length - 1];
      if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p);
    }
    if (out.length >= 4) (shapes[c.cca2] ??= []).push(out);
  }
}
writeFileSync(join(outDir, "globalShapes.json"), JSON.stringify(shapes));

// Names: the common and official English names, other spellings and the common name in French, Spanish,
// Portuguese and Russian (exact-match only, so short codes and ambiguous fragments are left out).
const countries = {};
for (const code of Object.keys(shapes)) {
  const c = wc.find((x) => x.cca2 === code);
  if (!c) { countries[code] = { name: "Kosovo", aliases: ["kosova", "republic of kosovo"], demonym: "Kosovar", region: "Europe", subregion: "Southeast Europe", latlng: [42.6, 20.9], tier: tierOf(code) }; continue; }
  const names = new Set([c.name.official, ...c.altSpellings, ...["fra", "spa", "por", "rus"].map((k) => c.translations?.[k]?.common), ...Object.values(c.name.native ?? {}).map((n) => n.common)]
    .filter((s) => s && s.length > 3 && s !== c.name.common && !/^[A-Z]{2,3}$/.test(s)).map((s) => s.toLowerCase()));
  countries[code] = {
    name: c.name.common, aliases: [...names].slice(0, 12), demonym: c.demonyms?.eng?.m || "", region: c.region, subregion: c.subregion,
    latlng: c.latlng, tier: tierOf(code),
  };
}
writeFileSync(join(outDir, "globalCountries.json"), JSON.stringify(countries));

const places = [];
const rl = createInterface({ input: createReadStream(citiesFile) });
for await (const line of rl) {
  const f = line.split("\t");
  const cc = f[8];
  if (!countries[cc]) continue;
  const pop = Number(f[14]) || 0;
  if (pop < MIN_POP[countries[cc].tier]) continue;
  places.push([f[1], cc, Math.round(Number(f[4]) * 1e4) / 1e4, Math.round(Number(f[5]) * 1e4) / 1e4, pop]);
}
places.sort((a, b) => (a[1] === b[1] ? b[4] - a[4] : a[1] < b[1] ? -1 : 1));
writeFileSync(join(outDir, "globalPlaces.json"), JSON.stringify(places));
console.log(`countries: ${Object.keys(countries).length}, places: ${places.length}`);
