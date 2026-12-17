import { digestMap } from "./digestMap";
import { attr, collapsedSection, headingParts, SECFOLD_CSS, withEditing } from "./editMode";
import { CUSTOM_CSS, customSectionHtml } from "./customSections";
import { ACTOR_COLOR } from "./conflictPicture";
import { PROVINCES } from "./conflictZones";
import { attributionSvg, basemapSvg, mercatorFrame } from "./basemap";
import { CATEGORY_STYLE, LEVEL_DEFINITIONS, RISK_LEVELS, type ReportContent, type RiskLevel, type RegionBrief, type ReportStats } from "./periodicReport";

/**
 * The weekly and monthly report as one self-contained page (lib/periodicReport.ts has the content): an editorial
 * intelligence product in the Afrilens house style. Every chart and map is SVG drawn here; everything animates as
 * it scrolls into view (CSS only, so it also plays in a sandboxed frame), every marker has a hover card with its whole
 * text, and the page prints to an A4 PDF in the same design (Print → Save as PDF), with the hover details written
 * out under each map.
 */

export const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const f = (n: number) => (Math.round(n * 10) / 10).toString();
export const LEVEL_COLOR: Record<RiskLevel, string> = { Critical: "#b42318", High: "#e2611b", Elevated: "#d99a0b", Moderate: "#6b9e3c", Low: "#3f8f5f" };
const CONF_COLOR = { High: "#0f5132", Moderate: "#8a5a00", Low: "#7a271a" } as const;
export const NAVY = "#0d1b2a", GOLD = "#c9a227", INK = "#17202b", INK2 = "#3a4655", MUTE = "#6b7684", RULE = "#d9dee5", PAPER = "#f6f4ef";
const SANS = "Inter,'Segoe UI',system-ui,-apple-system,Arial,sans-serif";
const SERIF = "'Source Serif 4',Georgia,'Times New Roman',serif";

export const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const span = (a: string, b: string) => {
  const A = new Date(`${a}T12:00:00Z`), B = new Date(`${b}T12:00:00Z`);
  const sameMonth = A.getUTCMonth() === B.getUTCMonth() && A.getUTCFullYear() === B.getUTCFullYear();
  return sameMonth ? `${A.getUTCDate()}–${longDay(b)}` : `${longDay(a)} – ${longDay(b)}`;
};
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
const levelIdx = (l: RiskLevel) => RISK_LEVELS.indexOf(l);

/** A change against the period before, as a chip: up is red for harms, down is green. */
function delta(cur: number, prev: number, harm = true, unit = "") {
  if (!cur && !prev) return `<span class="dl dz">no change</span>`;
  const d = pct(cur, prev);
  const up = cur > prev;
  const cls = cur === prev ? "dz" : up === harm ? "dbad" : "dgood";
  return `<span class="dl ${cls}">${cur === prev ? "■ unchanged" : `${up ? "▲" : "▼"} ${prev === 0 ? "new" : `${Math.abs(d)}%`}`}</span><span class="dv">${prev}${unit} before</span>`;
}

// ── Infographics ────────────────────────────────────────────────────────

/** Daily tempo: incidents as an area over the period before (dashed); deaths as red bars in their own band below. */
function tempoSvg(s: ReportStats, kind: "week" | "month"): string {
  const W = 1080, H = 384, L = 52, R = 30, T = 34;
  const n = s.series.length;
  if (!n) return "";
  // Two bands on one time axis: incidents above, deaths below, each on its own scale.
  const top = { y0: T, y1: 210 }, low = { y0: 250, y1: 318 };
  const maxN = Math.max(3, ...s.series.map((d) => d.n), ...s.prevSeries.map((d) => d.n));
  const maxD = Math.max(2, ...s.series.map((d) => d.deaths));
  const step = (W - L - R) / n;
  const xc = (i: number) => L + step * (i + 0.5);
  const ys = (v: number) => top.y1 - (top.y1 - top.y0) * (v / maxN);
  const yd = (v: number) => low.y0 + (low.y1 - low.y0) * (v / maxD);
  const area = `M${f(xc(0))},${f(ys(0))} ` + s.series.map((d, i) => `L${f(xc(i))},${f(ys(d.n))}`).join(" ") + ` L${f(xc(n - 1))},${f(ys(0))} Z`;
  const line = s.series.map((d, i) => `${i ? "L" : "M"}${f(xc(i))},${f(ys(d.n))}`).join(" ");
  const prev = s.prevSeries.slice(-n);
  const off = n - prev.length;
  const prevLine = prev.length > 1 ? prev.map((d, i) => `${i ? "L" : "M"}${f(xc(i + off))},${f(ys(d.n))}`).join(" ") : "";
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Daily incidents and deaths">`];
  o.push(`<defs><linearGradient id="tmpA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NAVY}" stop-opacity=".5"/><stop offset="1" stop-color="${NAVY}" stop-opacity=".03"/></linearGradient></defs>`);
  for (let k = 0; k <= 3; k++) {
    const v = Math.round((maxN * k) / 3);
    o.push(`<line x1="${L}" x2="${W - R}" y1="${f(ys(v))}" y2="${f(ys(v))}" stroke="${RULE}" stroke-dasharray="${k ? "3 4" : ""}"/><text x="${L - 8}" y="${f(ys(v) + 4)}" text-anchor="end" class="ax">${v}</text>`);
  }
  o.push(`<text x="${L}" y="18" class="axh">INCIDENTS A DAY</text><text x="${L}" y="${low.y0 - 10}" class="axh" fill="#b42318">REPORTED DEATHS A DAY</text><line x1="${L}" x2="${W - R}" y1="${low.y0}" y2="${low.y0}" stroke="#e8c4bf"/>`);
  o.push(`<path d="${area}" fill="url(#tmpA)" class="fadein"/>`);
  if (prevLine) o.push(`<path d="${prevLine}" fill="none" stroke="${MUTE}" stroke-width="2" stroke-dasharray="6 5" class="fadein"/>`);
  o.push(`<path d="${line}" fill="none" stroke="${NAVY}" stroke-width="3" stroke-linejoin="round" pathLength="1" class="draw"/>`);
  const bw = Math.max(3, Math.min(34, step * 0.62));
  s.series.forEach((d, i) => {
    const isPeak = !!s.peak && d.day === s.peak.day;
    if (d.deaths) o.push(`<g class="grow" style="--i:${i}"><rect x="${f(xc(i) - bw / 2)}" y="${low.y0}" width="${f(bw)}" height="${f(yd(d.deaths) - low.y0)}" rx="2" fill="#b42318" opacity=".82"/><text x="${f(xc(i))}" y="${f(yd(d.deaths) + 12)}" text-anchor="middle" class="ax" fill="#b42318">${d.deaths}</text></g>`);
    o.push(`<circle cx="${f(xc(i))}" cy="${f(ys(d.n))}" r="${isPeak ? 6.5 : 3.5}" fill="${isPeak ? GOLD : NAVY}" stroke="#fff" stroke-width="1.5" class="pop" style="--i:${i}"><title>${esc(shortDay(d.day))}: ${d.n} incidents, ${d.deaths} deaths</title></circle>`);
    const show = kind === "week" || i % Math.ceil(n / 10) === 0 || i === n - 1;
    if (show) o.push(`<text x="${f(xc(i))}" y="${H - 10}" text-anchor="middle" class="ax">${esc(kind === "week" ? shortDay(d.day) : new Date(`${d.day}T12:00:00Z`).getUTCDate())}</text>`);
  });
  if (s.peak) {
    const pi = s.series.findIndex((d) => d.day === s.peak!.day);
    o.push(`<text x="${f(Math.min(W - R - 150, Math.max(L, xc(pi) - 20)))}" y="${f(ys(s.peak.n) - 12)}" class="ann fadein">Peak · ${esc(shortDay(s.peak.day))} · ${s.peak.n}</text>`);
  }
  o.push(`<g transform="translate(${W - R - 330},18)" class="ax"><rect width="18" height="4" y="-4" fill="${NAVY}"/><text x="24">this ${kind}</text><line x1="100" x2="118" y1="-2" y2="-2" stroke="${MUTE}" stroke-width="2" stroke-dasharray="5 4"/><text x="124">the ${kind} before, day for day</text></g>`);
  o.push(`</svg>`);
  return o.join("");
}

/** Categories: this period's bars, the period before as a tick, the change. */
function categorySvg(s: ReportStats): string {
  const rows = s.categories;
  if (!rows.length) return "";
  const W = 520, rowH = 38, H = 30 + rows.length * rowH;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.cur, r.prev)));
  const X = 176, BW = W - X - 92;
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Incidents by category">`, `<text x="0" y="14" class="axh">BY CATEGORY · BAR THIS PERIOD · TICK THE PERIOD BEFORE</text>`];
  rows.forEach((r, i) => {
    const y = 30 + i * rowH;
    const w = (r.cur / max) * BW, pw = (r.prev / max) * BW;
    const d = pct(r.cur, r.prev);
    o.push(`<text x="0" y="${y + 17}" class="lbl">${esc(r.label)}</text>`);
    o.push(`<rect x="${X}" y="${y + 4}" width="${BW}" height="18" rx="3" fill="#eef1f5"/>`);
    o.push(`<rect x="${X}" y="${y + 4}" width="${f(Math.max(w, r.cur ? 3 : 0))}" height="18" rx="3" fill="${r.color}" class="barx" style="--i:${i}"/>`);
    o.push(`<line x1="${f(X + pw)}" x2="${f(X + pw)}" y1="${y}" y2="${y + 26}" stroke="${INK}" stroke-width="2.5"/>`);
    o.push(`<text x="${X + BW + 8}" y="${y + 18}" class="val">${r.cur}</text><text x="${W}" y="${y + 18}" text-anchor="end" class="ax" fill="${r.cur > r.prev ? "#b42318" : r.cur < r.prev ? "#2e7d4f" : MUTE}">${r.cur === r.prev ? "=" : `${r.cur > r.prev ? "▲" : "▼"}${r.prev ? Math.abs(d) + "%" : "new"}`}</text>`);
    if (r.deaths) o.push(`<text x="${X + 6}" y="${y + 36}" class="ax" fill="#b42318">${r.deaths} killed</text>`);
  });
  o.push(`</svg>`);
  return o.join("");
}

/** Who: the share of each actor, the period before above this one, so the shift shows. */
function actorSvg(s: ReportStats): string {
  const acts = s.actors.filter((a) => a.cur || a.prev);
  if (!acts.length) return "";
  const W = 520, H = 196;
  const tc = acts.reduce((x, a) => x + a.cur, 0) || 1, tp = acts.reduce((x, a) => x + a.prev, 0) || 1;
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Who: share of incidents by actor">`, `<text x="0" y="14" class="axh">WHO · SHARE OF INCIDENTS BY ACTOR</text>`];
  const bar = (y: number, label: string, key: "cur" | "prev", total: number) => {
    o.push(`<text x="0" y="${y + 17}" class="lbl">${label}</text>`);
    let x = 110;
    acts.forEach((a, i) => {
      const w = ((a[key] as number) / total) * (W - 110);
      if (w <= 0) return;
      o.push(`<rect x="${f(x)}" y="${y}" width="${f(w)}" height="26" fill="${a.color}" class="barx" style="--i:${i}"><title>${esc(a.name)}: ${a[key]} (${Math.round(((a[key] as number) / total) * 100)}%)</title></rect>`);
      if (w > 34) o.push(`<text x="${f(x + w / 2)}" y="${y + 17}" text-anchor="middle" class="inbar">${Math.round(((a[key] as number) / total) * 100)}%</text>`);
      x += w;
    });
  };
  bar(30, "Before", "prev", tp);
  bar(68, "This period", "cur", tc);
  let lx = 0, ly = 124;
  for (const a of acts) {
    const label = `${a.name.replace(" (NSAG)", "")} ${a.cur}`;
    const w = label.length * 6.6 + 26;
    if (lx + w > W) [lx, ly] = [0, ly + 22];
    o.push(`<rect x="${lx}" y="${ly - 10}" width="12" height="12" rx="2" fill="${a.color}"/><text x="${lx + 17}" y="${ly}" class="ax">${esc(label)}</text>`);
    lx += w;
  }
  o.push(`</svg>`);
  return o.join("");
}

/** Lethality and harm: rings that fill as they appear. */
function ringsSvg(s: ReportStats): string {
  const c = s.cur, p = s.prev;
  const items = [
    { v: c.incidents ? c.fatal / c.incidents : 0, big: `${c.incidents ? Math.round((c.fatal / c.incidents) * 100) : 0}%`, lab: "of incidents deadly", sub: `${p.incidents ? Math.round((p.fatal / p.incidents) * 100) : 0}% before`, col: "#b42318" },
    { v: Math.min(1, (c.incidents ? c.deaths / c.incidents : 0) / 3), big: (c.incidents ? c.deaths / c.incidents : 0).toFixed(2), lab: "deaths per incident", sub: `${(p.incidents ? p.deaths / p.incidents : 0).toFixed(2)} before`, col: "#7a271a" },
    { v: c.incidents ? c.conflict / c.incidents : 0, big: `${c.incidents ? Math.round((c.conflict / c.incidents) * 100) : 0}%`, lab: "conflict violence", sub: `${p.incidents ? Math.round((p.conflict / p.incidents) * 100) : 0}% before`, col: NAVY },
    { v: Math.min(1, c.abductions / Math.max(4, c.abductions, p.abductions)), big: `${c.abductions}`, lab: "abductions", sub: `${p.abductions} before${c.aidWorkers ? ` · ${c.aidWorkers} aid-worker` : ""}`, col: "#7c3aed" },
  ];
  const W = 520, H = 170, r = 44, C = 2 * Math.PI * r;
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Lethality and harm">`];
  items.forEach((it, i) => {
    const cx = 65 + i * 130, cy = 62;
    o.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#eef1f5" stroke-width="10"/>`);
    o.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${it.col}" stroke-width="10" stroke-linecap="round" transform="rotate(-90 ${cx} ${cy})" stroke-dasharray="${f(C * Math.max(0.001, it.v))} ${f(C)}" class="ring" style="--c:${f(C)};--i:${i}"/>`);
    o.push(`<text x="${cx}" y="${cy + 7}" text-anchor="middle" class="ringv">${esc(it.big)}</text><text x="${cx}" y="${cy + 70}" text-anchor="middle" class="lbl">${esc(it.lab)}</text><text x="${cx}" y="${cy + 86}" text-anchor="middle" class="ax">${esc(it.sub)}</text>`);
  });
  o.push(`</svg>`);
  return o.join("");
}

/** Where: the busiest regions, from the period before (hollow) to this one (solid). */
function dumbbellSvg(s: ReportStats): string {
  const rows = s.regions.filter((r) => r.cur || r.prev).slice(0, 10);
  if (!rows.length) return "";
  const W = 520, rowH = 30, H = 34 + rows.length * rowH;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.cur, r.prev)));
  const X = 150, BW = W - X - 40;
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Incidents by region">`, `<text x="0" y="14" class="axh">WHERE · REGIONS, BEFORE ○ → THIS PERIOD ●</text>`];
  rows.forEach((r, i) => {
    const y = 34 + i * rowH + 10;
    const a = X + (r.prev / max) * BW, b = X + (r.cur / max) * BW;
    const col = r.cur > r.prev ? "#b42318" : r.cur < r.prev ? "#2e7d4f" : MUTE;
    o.push(`<text x="0" y="${y + 4}" class="lbl">${esc(r.name.length > 20 ? r.name.slice(0, 19) + "…" : r.name)}</text><line x1="${X}" x2="${X + BW}" y1="${y}" y2="${y}" stroke="#eef1f5" stroke-width="8" stroke-linecap="round"/>`);
    o.push(`<line x1="${f(a)}" x2="${f(b)}" y1="${y}" y2="${y}" stroke="${col}" stroke-width="3" class="fadein"/><circle cx="${f(a)}" cy="${y}" r="5.5" fill="#fff" stroke="${col}" stroke-width="2"/><circle cx="${f(b)}" cy="${y}" r="7" fill="${col}" class="pop" style="--i:${i}"><title>${esc(r.name)}: ${r.cur} (${r.prev} before), ${r.deaths} killed</title></circle><text x="${W}" y="${y + 4}" text-anchor="end" class="val">${r.cur}</text>`);
  });
  o.push(`</svg>`);
  return o.join("");
}

/** The period's days as tiles, darker for more incidents, a red dot for deaths. */
function calendarSvg(s: ReportStats, kind: "week" | "month"): string {
  const n = s.series.length;
  if (!n) return "";
  const cols = 7, size = kind === "week" ? 66 : 50, gap = 6;
  const firstDow = (new Date(`${s.series[0].day}T12:00:00Z`).getUTCDay() + 6) % 7;
  const rowsN = Math.ceil((firstDow + n) / cols);
  const W = cols * (size + gap), H = 22 + rowsN * (size + gap);
  const max = Math.max(1, ...s.series.map((d) => d.n));
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Calendar of incidents">`];
  ["M", "T", "W", "T", "F", "S", "S"].forEach((d, i) => o.push(`<text x="${i * (size + gap) + size / 2}" y="12" text-anchor="middle" class="ax">${d}</text>`));
  s.series.forEach((d, i) => {
    const k = firstDow + i;
    const x = (k % cols) * (size + gap), y = 22 + Math.floor(k / cols) * (size + gap);
    const a = d.n / max;
    o.push(`<g class="pop" style="--i:${i}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="6" fill="${NAVY}" fill-opacity="${f(0.06 + 0.86 * a)}"><title>${esc(shortDay(d.day))}: ${d.n} incidents, ${d.deaths} deaths</title></rect><text x="${x + 7}" y="${y + 15}" class="ax" fill="${a > 0.5 ? "#fff" : INK2}">${new Date(`${d.day}T12:00:00Z`).getUTCDate()}</text><text x="${x + size / 2}" y="${y + size / 2 + 9}" text-anchor="middle" class="calv" fill="${a > 0.5 ? "#fff" : INK}">${d.n}</text>${d.deaths ? `<circle cx="${x + size - 10}" cy="${y + 10}" r="${Math.min(7, 3 + d.deaths / 3)}" fill="#e11d48"/>` : ""}</g>`);
  });
  o.push(`</svg>`);
  return o.join("");
}

function tacticsHtml(s: ReportStats): string {
  if (!s.tactics.length) return "";
  const max = Math.max(1, ...s.tactics.map((t) => t.cur));
  return `<div class="tactics"><h4>HOW · MAIN METHODS</h4>${s.tactics
    .map((t, i) => `<div class="tac"><span>${esc(t.name)}</span><i style="--w:${f((t.cur / max) * 100)}%;--i:${i}"></i><b>${t.cur}</b><em>${t.prev} before</em></div>`)
    .join("")}</div>`;
}

// ── Region maps ─────────────────────────────────────────────────────────

/** A region's own map: the region lit, its neighbours dim, each incident a dot with a hover card of its whole text. */
function regionMapSvg(r: RegionBrief, code: string, idx: number, tileBase?: string): string {
  // A wide cartographic plate: the region lit in its level's colour, the rest of the country pale, the neighbours
  // muted; incidents as dots by category, sized by deaths, never on top of one another; the most active places
  // labelled; a locator inset, a legend and a scale bar. Hover any dot for its full details.
  const prov = PROVINCES.find((p) => p.country === code && p.name === r.name);
  const pts = r.incidents;
  let [minLon, minLat, maxLon, maxLat] = prov ? prov.bbox : [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) [minLon, minLat, maxLon, maxLat] = [Math.min(minLon, p.lon), Math.min(minLat, p.lat), Math.max(maxLon, p.lon), Math.max(maxLat, p.lat)];
  if (!Number.isFinite(minLon)) return "";
  const pad = Math.max(0.08, Math.max(maxLon - minLon, maxLat - minLat) * 0.1);
  const W = 1100, H = 440;
  const box = { x: 0, y: 0, w: W, h: H };
  const fr = mercatorFrame(minLon - pad, minLat - pad, maxLon + pad, maxLat + pad, box);
  const id = `rm${idx}`;
  const lvl = LEVEL_COLOR[r.level];
  const o: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" class="rmap ${id}" role="img" aria-label="${esc(r.name)} map">`];
  o.push(`<defs><clipPath id="${id}c"><rect width="${W}" height="${H}" rx="4"/></clipPath><filter id="${id}s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-color="#0d1b2a" flood-opacity=".45"/></filter><filter id="${id}g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter></defs>`);
  o.push(`<g clip-path="url(#${id}c)"><rect width="${W}" height="${H}" fill="#e8edf2"/>`);
  const base = basemapSvg(fr, tileBase, "dataviz");
  o.push(base);
  const v = fr.view;
  const near = PROVINCES.filter((p) => p !== prov && !(p.bbox[2] < v.w || p.bbox[0] > v.e || p.bbox[3] < v.s || p.bbox[1] > v.n));
  // Neighbours outside the country muted; the country's other regions pale.
  for (const p of near.filter((p) => p.country !== code)) o.push(`<path d="${ringPath(fr, p.rings)}" fill="#c3ccd6" fill-opacity="${base ? 0.6 : 1}" stroke="#a9b5c2" stroke-width=".6" fill-rule="evenodd"/>`);
  for (const p of near.filter((p) => p.country === code)) o.push(`<path d="${ringPath(fr, p.rings)}" fill="#f7f9fb" fill-opacity="${base ? 0.55 : 1}" stroke="#9aa8b8" stroke-width=".8" fill-rule="evenodd"/>`);
  if (prov) {
    const d = ringPath(fr, prov.rings);
    o.push(`<path d="${d}" fill="none" stroke="${lvl}" stroke-width="16" stroke-opacity=".22" filter="url(#${id}g)"/>`);
    o.push(`<path d="${d}" fill="${lvl}" fill-opacity="${base ? 0.1 : 0.14}" fill-rule="evenodd"/>`);
    o.push(`<path d="${d}" fill="none" stroke="${NAVY}" stroke-width="2.2" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${GOLD}" stroke-width="1" stroke-linejoin="round" stroke-dasharray="6 4"/>`);
  }
  // Labels for the neighbouring regions, small, where there is room.
  const taken: [number, number, number, number][] = [];
  for (const p of near) {
    // Only where the label fits whole inside the map and clear of the others (and of the inset).
    const [x1, y1] = fr.px(Math.max(p.bbox[0], v.w), Math.min(p.bbox[3], v.n)), [x2, y2] = fr.px(Math.min(p.bbox[2], v.e), Math.max(p.bbox[1], v.s));
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, tw = p.name.length * 7.4 + 8;
    const bx: [number, number, number, number] = [cx - tw / 2, cy - 10, cx + tw / 2, cy + 4];
    if (x2 - x1 < tw || y2 - y1 < 30 || bx[0] < 12 || bx[2] > W - 190 || bx[1] < 12 || bx[3] > H - 44) continue;
    if (taken.some((t) => !(bx[2] < t[0] || bx[0] > t[2] || bx[3] < t[1] || bx[1] > t[3]))) continue;
    taken.push(bx);
    o.push(`<text x="${f(cx)}" y="${f(cy)}" text-anchor="middle" font-size="10" letter-spacing="1.5" font-weight="700" fill="#7d8b9b" style="text-transform:uppercase;paint-order:stroke;stroke:#eef2f6;stroke-width:3px">${esc(p.name.toUpperCase())}</text>`);
  }
  // Incidents: no dot on top of another (13 Dec 2026 rule).
  const placed: [number, number][] = [];
  const cards: string[] = [], css: string[] = [];
  pts.forEach((p, i) => {
    let [x, y] = fr.px(p.lon, p.lat);
    const [x0, y0] = [x, y];
    for (let k = 1; k < 40 && placed.some(([a, b]) => Math.hypot(a - x, b - y) < 13); k++) [x, y] = [x0 + 7 * Math.sqrt(k) * Math.cos(k * 2.4), y0 + 7 * Math.sqrt(k) * Math.sin(k * 2.4)];
    placed.push([x, y]);
    const col = CATEGORY_STYLE[p.category]?.color ?? "#9ca3af";
    const rad = 6 + Math.min(9, p.deaths * 1.4);
    const pid = `${id}p${i}`;
    let dot = `<g id="${pid}" class="rmhv pop" style="--i:${i}" tabindex="0"><circle cx="${f(x)}" cy="${f(y)}" r="${f(rad + 7)}" fill="transparent"/>${p.deaths ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad + 4)}" fill="${col}" fill-opacity=".22"/>` : ""}<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${col}" stroke="#fff" stroke-width="2" filter="url(#${id}s)"/>${p.deaths ? `<text x="${f(x)}" y="${f(y + 3.8)}" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${p.deaths}</text>` : ""}</g>`;
    if (p.url) dot = `<a href="${esc(p.url)}" target="_blank" rel="noopener">${dot}</a>`;
    o.push(dot);
    const lines = wrapWords(p.details, 58);
    const titleLines = wrapWords(`${p.title} — ${p.place}`, 48);
    const cw = 370, ch = 44 + titleLines.length * 16 + lines.length * 14 + (p.url ? 18 : 0);
    const bx = x + 16 + cw > W ? x - 16 - cw : x + 16;
    const by = Math.max(4, Math.min(H - ch - 4, y - ch / 2));
    cards.push(
      `<g class="rmcard" id="${pid}c"><rect x="${f(bx)}" y="${f(by)}" width="${cw}" height="${f(ch)}" rx="8" fill="#0a1424" fill-opacity=".97" stroke="${col}"/><rect x="${f(bx)}" y="${f(by)}" width="5" height="${f(ch)}" rx="2" fill="${col}"/>` +
        `<text x="${f(bx + 14)}" y="${f(by + 17)}" font-size="9.5" font-weight="800" letter-spacing="1.4" fill="${col}">${esc(`${shortDay(p.day).toUpperCase()} · ${(CATEGORY_STYLE[p.category]?.label ?? "").toUpperCase()}`)}</text>` +
        titleLines.map((l, k) => `<text x="${f(bx + 14)}" y="${f(by + 35 + k * 16)}" font-size="12.5" font-weight="700" fill="#fff">${esc(l)}</text>`).join("") +
        lines.map((l, k) => `<text x="${f(bx + 14)}" y="${f(by + 38 + titleLines.length * 16 + k * 14)}" font-size="10.8" fill="#c9d6e8">${esc(l)}</text>`).join("") +
        (p.url ? `<text x="${f(bx + 14)}" y="${f(by + ch - 9)}" font-size="10" font-weight="700" fill="#f3d77a">Click the dot for the source ↗</text>` : "") +
        `</g>`
    );
    css.push(`.${id}:has(#${pid}:hover) #${pid}c,.${id}:has(#${pid}:focus) #${pid}c`);
  });
  // The most active places, labelled at their first incident.
  for (const name of r.places.slice(0, 4)) {
    const k = pts.findIndex((p) => p.place === name);
    if (k < 0 || !placed[k]) continue;
    const [x, y] = placed[k];
    const n = pts.filter((p) => p.place === name).length;
    const left = x > W - 200;
    o.push(`<g style="pointer-events:none"><line x1="${f(x)}" y1="${f(y)}" x2="${f(x + (left ? -26 : 26))}" y2="${f(y - 22)}" stroke="${NAVY}" stroke-width="1"/><text x="${f(x + (left ? -30 : 30))}" y="${f(y - 24)}" text-anchor="${left ? "end" : "start"}" font-size="12" font-weight="800" fill="${NAVY}" style="paint-order:stroke;stroke:#fff;stroke-width:4px">${esc(name.length > 34 ? name.slice(0, 33) + "…" : name)}${n > 1 ? ` · ${n}` : ""}</text></g>`);
  }
  // Locator inset: the country, this region lit.
  const own = PROVINCES.filter((p) => p.country === code);
  if (own.length > 1 && prov) {
    let [a, b, cc, dd] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of own) [a, b, cc, dd] = [Math.min(a, p.bbox[0]), Math.min(b, p.bbox[1]), Math.max(cc, p.bbox[2]), Math.max(dd, p.bbox[3])];
    const ib = { x: W - 168, y: 14, w: 150, h: 150 };
    const ifr = mercatorFrame(a, b, cc, dd, ib);
    o.push(`<rect x="${ib.x - 8}" y="${ib.y - 8}" width="${ib.w + 16}" height="${ib.h + 16}" rx="6" fill="#fff" fill-opacity=".94" stroke="#cfd7e0"/>`);
    for (const p of own) o.push(`<path d="${ringPath(ifr, p.rings)}" fill="${p === prov ? lvl : "#dde3ea"}" stroke="#fff" stroke-width=".6" fill-rule="evenodd"/>`);
  }
  // Legend and scale.
  const cats = [...new Set(pts.map((p) => p.category))];
  let lx = 14;
  const ly = H - 16;
  o.push(`<rect x="8" y="${H - 34}" width="${Math.min(W - 250, 30 + cats.reduce((s, k) => s + (CATEGORY_STYLE[k]?.label.length ?? 6) * 6.4 + 30, 0) + 120)}" height="26" rx="5" fill="#fff" fill-opacity=".92"/>`);
  for (const k of cats) {
    const lab = CATEGORY_STYLE[k]?.label ?? k;
    o.push(`<circle cx="${lx + 8}" cy="${ly - 5}" r="5" fill="${CATEGORY_STYLE[k]?.color ?? "#9ca3af"}" stroke="#fff" stroke-width="1.5"/><text x="${lx + 17}" y="${ly - 1}" font-size="10.5" fill="${INK2}" font-weight="600">${esc(lab)}</text>`);
    lx += lab.length * 6.4 + 30;
  }
  o.push(`<text x="${lx + 4}" y="${ly - 1}" font-size="10.5" fill="${MUTE}">number = killed</text>`);
  const km = [5, 10, 20, 25, 50, 100, 200].find((k) => k / fr.kmPx > 70) ?? 200;
  const sw = km / fr.kmPx;
  o.push(`<g transform="translate(${W - 24 - sw},${H - 22})"><rect x="-8" y="-14" width="${f(sw + 16)}" height="26" rx="5" fill="#fff" fill-opacity=".92"/><rect width="${f(sw / 2)}" height="4" fill="${NAVY}"/><rect x="${f(sw / 2)}" width="${f(sw / 2)}" height="4" fill="#fff" stroke="${NAVY}" stroke-width=".8"/><text x="${f(sw / 2)}" y="-4" text-anchor="middle" font-size="9.5" font-weight="700" fill="${INK2}">${km} km</text></g>`);
  if (base) o.push(attributionSvg({ x: 0, y: 0, w: W - 180, h: H }));
  o.push(cards.join(""), `</g><style>.rmcard{opacity:0;pointer-events:none;transition:opacity .12s}.rmhv{cursor:pointer;outline:none}${css.length ? `${css.join(",")}{opacity:1}` : ""}@media print{.rmcard{display:none}}</style></svg>`);
  return o.join("");
}

/** A long note in paragraphs of two or three sentences, for reading. */
function splitParas(text: string): string[] {
  const t = (text ?? "").trim();
  if (!t) return [];
  const blocks = t.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  if (blocks.length > 1) return blocks;
  const sentences = t.match(/[^.!?]+[.!?]+(?:["')\]]+)?(\s+|$)|[^.!?]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [t];
  if (sentences.length <= 3) return [t];
  const out: string[] = [];
  for (let k = 0; k < sentences.length; k += 3) out.push(sentences.slice(k, k + 3).join(" "));
  if (out.length > 1 && out[out.length - 1].split(/\s+/).length < 18) out.splice(-2, 2, `${out[out.length - 2]} ${out[out.length - 1]}`);
  return out;
}

function sparkSvg(series: number[], color: string): string {
  if (series.length < 2) return "";
  const W = 150, H = 38, max = Math.max(1, ...series);
  const pts = series.map((v, i) => `${f((i * W) / (series.length - 1))},${f(H - 4 - (v / max) * (H - 8))}`);
  return `<svg viewBox="0 0 ${W} ${H}" class="spark"><polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" pathLength="1" class="draw"/><circle cx="${pts[pts.length - 1].split(",")[0]}" cy="${pts[pts.length - 1].split(",")[1]}" r="3.5" fill="${color}"/></svg>`;
}

// ── Highlights, risk and trend graphics ─────────────────────────────────

export const wrapWords = (t: string, n: number, max = 99) => {
  const out: string[] = [];
  let line = "";
  for (const w of t.split(/\s+/).filter(Boolean)) {
    if ((line + " " + w).trim().length > n && line) {
      out.push(line);
      line = w;
    } else line = (line + " " + w).trim();
  }
  if (line) out.push(line);
  if (out.length > max) {
    const kept = out.slice(0, max);
    kept[max - 1] = kept[max - 1].replace(/[,;:.]?$/, "…");
    return kept;
  }
  return out;
};
export const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The country's frame for a map: its states fitted into the box, a margin around. */
function countryFrame(code: string, box: { x: number; y: number; w: number; h: number }, pad = 0.06) {
  const own = PROVINCES.filter((p) => p.country === code);
  if (!own.length) return null;
  let [a, b, cc, d] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of own) [a, b, cc, d] = [Math.min(a, p.bbox[0]), Math.min(b, p.bbox[1]), Math.max(cc, p.bbox[2]), Math.max(d, p.bbox[3])];
  const m = Math.max(cc - a, d - b) * pad;
  return { fr: mercatorFrame(a - m, b - m, cc + m, d + m, box), own };
}
export const ringPath = (fr: ReturnType<typeof mercatorFrame>, rings: [number, number][][]) =>
  rings
    .map((ring) => {
      let dd = "";
      let last: [number, number] | null = null;
      for (const [lon, lat] of ring) {
        const q = fr.px(lon, lat);
        if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.9) continue;
        dd += `${dd ? "L" : "M"}${f(q[0])},${f(q[1])}`;
        last = q;
      }
      return dd.length > 10 ? dd + "Z" : "";
    })
    .join("");

/**
 * The highlights map: the period's most significant incidents as callouts around the country, each tied by a leader
 * line to where it happened, numbered as in the key-incident list.
 */
function highlightsSvg(c: ReportContent, tileBase?: string): string {
  const W = 1100, H = 820, TOPB = 168, BOTB = 168;
  const box = { x: 0, y: TOPB, w: W, h: H - TOPB - BOTB };
  const cf = countryFrame(c.country, box, 0.05);
  if (!cf) return "";
  const { fr, own } = cf;
  const rank = (i: ReportContent["incidents"][number]) => ({ Extreme: 4, High: 3, Moderate: 2, Low: 1 })[i.risk] * 100 + i.deaths * 3 + (i.aidWorkers ? 50 : 0) + (i.abduction ? 20 : 0);
  // Eight different stories: one per place, and no more than three per region, the most significant first.
  const seenPlace = new Set<string>(), perRegion = new Map<string, number>();
  const chosen: ReportContent["incidents"] = [];
  for (const i of [...c.incidents].sort((x, y) => rank(y) - rank(x))) {
    const pl = i.place.split(",")[0].toLowerCase(), rg = i.region ?? pl;
    if (seenPlace.has(pl) || (perRegion.get(rg) ?? 0) >= 3) continue;
    seenPlace.add(pl);
    perRegion.set(rg, (perRegion.get(rg) ?? 0) + 1);
    chosen.push(i);
    if (chosen.length === 8) break;
  }
  const pick = chosen.map((i) => ({ i, p: fr.px(i.lon, i.lat) }));
  if (!pick.length) return "";
  const byY = [...pick].sort((x, y) => x.p[1] - y.p[1]);
  let top = byY.slice(0, Math.ceil(byY.length / 2)), bottom = byY.slice(Math.ceil(byY.length / 2));
  top = top.sort((x, y) => x.p[0] - y.p[0]);
  bottom = bottom.sort((x, y) => x.p[0] - y.p[0]);
  const o: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" class="hlmap" role="img" aria-label="Highlights of the period">`];
  o.push(`<defs><clipPath id="hlc"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"/></clipPath><filter id="hlg" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`);
  o.push(`<rect width="${W}" height="${H}" fill="${PAPER}"/><g clip-path="url(#hlc)"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="#dfe6ee"/>`);
  const base = basemapSvg(fr, tileBase, "dataviz");
  o.push(base);
  const v = fr.view;
  const near = PROVINCES.filter((p) => p.country !== c.country && !(p.bbox[2] < v.w || p.bbox[0] > v.e || p.bbox[3] < v.s || p.bbox[1] > v.n));
  for (const p of near) o.push(`<path d="${ringPath(fr, p.rings)}" fill="#c9d2dc" fill-opacity="${base ? 0.55 : 1}" stroke="#aab6c3" stroke-width="0.6" fill-rule="evenodd"/>`);
  o.push(`<path d="${own.map((p) => ringPath(fr, p.rings)).join("")}" fill="none" stroke="${GOLD}" stroke-width="5" stroke-opacity=".6" filter="url(#hlg)"/>`);
  for (const p of own) o.push(`<path d="${ringPath(fr, p.rings)}" fill="#ffffff" fill-opacity="${base ? 0.35 : 0.95}" stroke="#7d8da0" stroke-width="0.7" fill-rule="evenodd"/>`);
  // Every incident of the period, faint, for context.
  for (const pt of c.points) {
    const [x, y] = fr.px(pt.lon, pt.lat);
    o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="2.6" fill="${CATEGORY_STYLE[pt.category]?.color ?? "#9ca3af"}" fill-opacity=".45"/>`);
  }
  o.push(`</g>`);
  const bw = (W - 50) / 4;
  const callout = (row: typeof top, isTop: boolean) =>
    row.forEach((it, k) => {
      const slots = row.length;
      const bx = 10 + ((W - 20) / slots) * k + ((W - 20) / slots - Math.min(bw, (W - 20) / slots - 10)) / 2;
      const w = Math.min(bw, (W - 20) / slots - 10);
      const by = isTop ? 10 : H - BOTB + 12;
      const h = BOTB - 22;
      const col = CATEGORY_STYLE[it.i.category]?.color ?? "#9ca3af";
      const anchorX = bx + w / 2, anchorY = isTop ? by + h : by;
      const [px, py] = it.p;
      const midY = isTop ? Math.min(py - 16, TOPB + 14) : Math.max(py + 16, H - BOTB - 14);
      o.push(`<path d="M${f(anchorX)},${f(anchorY)} L${f(anchorX)},${f(midY)} L${f(px)},${f(py)}" fill="none" stroke="${NAVY}" stroke-width="1.6" stroke-opacity=".85" class="fadein"/>`);
      o.push(`<g class="pop" style="--i:${k}"><circle cx="${f(px)}" cy="${f(py)}" r="13" fill="${NAVY}" stroke="${col}" stroke-width="3"/><text x="${f(px)}" y="${f(py + 4.5)}" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">${it.i.n}</text></g>`);
      const head = `${shortDay(it.i.day)} · ${it.i.place.split(",")[0]}`;
      const lines = wrapWords(it.i.title.replace(/ — [^—]+$/, ""), Math.floor(w / 7.2), 2);
      const body = wrapWords(it.i.details, Math.floor(w / 6.4), 4);
      o.push(`<g class="rv" style="--i:${k}"><rect x="${f(bx)}" y="${by}" width="${f(w)}" height="${h}" fill="${NAVY}" rx="3"/><rect x="${f(bx)}" y="${by}" width="${f(w)}" height="4" fill="${col}"/>`);
      o.push(`<text x="${f(bx + 12)}" y="${by + 22}" font-size="10" font-weight="800" letter-spacing="1" fill="${GOLD}">${esc(head.toUpperCase())}</text>`);
      lines.forEach((l, j) => o.push(`<text x="${f(bx + 12)}" y="${by + 41 + j * 16}" font-size="13" font-weight="700" fill="#fff">${esc(l)}</text>`));
      body.forEach((l, j) => o.push(`<text x="${f(bx + 12)}" y="${by + 45 + lines.length * 16 + j * 14}" font-size="10.8" fill="#c9d6e8">${esc(l)}</text>`));
      o.push(`</g>`);
    });
  callout(top, true);
  callout(bottom, false);
  if (base) o.push(attributionSvg(box));
  o.push(`</svg>`);
  return o.join("");
}

/** Risk by region: each state shaded by its level this period, the number of incidents on it. */
function riskMapSvg(c: ReportContent, tileBase?: string): string {
  const W = 760, H = 640;
  const box = { x: 0, y: 0, w: W, h: H };
  const cf = countryFrame(c.country, box, 0.04);
  if (!cf) return "";
  const { fr, own } = cf;
  const level = new Map<string, { level: RiskLevel; n: number }>();
  for (const r of c.regions) level.set(r.name, { level: r.level, n: r.cur });
  for (const r of c.otherRegions) level.set(r.name, { level: r.level, n: r.cur });
  const o: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" class="riskmap" role="img" aria-label="Risk by region">`];
  o.push(`<rect width="${W}" height="${H}" fill="#eef1f5"/>`);
  const base = basemapSvg(fr, tileBase, "dataviz");
  o.push(base);
  own.forEach((p, i) => {
    const l = level.get(p.name);
    const col = l ? LEVEL_COLOR[l.level] : "#e3e8ee";
    o.push(`<path d="${ringPath(fr, p.rings)}" fill="${col}" fill-opacity="${l ? 0.78 : base ? 0.25 : 1}" stroke="#fff" stroke-width="1.2" fill-rule="evenodd" class="fadein" style="--i:${i}"><title>${esc(p.name)}: ${l ? `${l.level}, ${l.n} incidents` : "no incident recorded"}</title></path>`);
  });
  for (const p of own) {
    const l = level.get(p.name);
    const [x1, y1] = fr.px(p.bbox[0], p.bbox[3]), [x2, y2] = fr.px(p.bbox[2], p.bbox[1]);
    if (x2 - x1 < 60 || y2 - y1 < 22) continue;
    const [x, y] = fr.px((p.bbox[0] + p.bbox[2]) / 2, (p.bbox[1] + p.bbox[3]) / 2);
    o.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="middle" font-size="11" font-weight="700" fill="${l ? "#fff" : INK2}" style="paint-order:stroke;stroke:${l ? "rgba(0,0,0,.35)" : "#fff"};stroke-width:3px">${esc(p.name)}</text>${l ? `<text x="${f(x)}" y="${f(y + 14)}" text-anchor="middle" font-size="10.5" fill="#fff" style="paint-order:stroke;stroke:rgba(0,0,0,.35);stroke-width:3px">${l.n} · ${esc(l.level)}</text>` : ""}`);
  }
  if (base) o.push(attributionSvg(box));
  o.push(`</svg>`);
  return o.join("");
}

/** The longer view: stacked bars by category for 12 weeks or 6 months, the report's own last, deaths as a line. */
function trendSvg(t: NonNullable<ReportContent["trend"]>, kind: "week" | "month"): string {
  const n = t.labels.length;
  if (!n || !t.series.length) return "";
  const W = 1080, H = 330, L = 48, R = 48, T = 30, B = 52;
  const totals = t.labels.map((_, i) => t.series.reduce((s, x) => s + x.counts[i], 0));
  const max = Math.max(4, ...totals), maxD = Math.max(2, ...t.deaths);
  const step = (W - L - R) / n, bw = step * 0.62;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const yd = (v: number) => T + (H - T - B) * (1 - v / maxD);
  const avg = totals.slice(0, -1).reduce((s, v) => s + v, 0) / Math.max(1, n - 1);
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Incidents by ${kind}, by category">`];
  for (let k = 0; k <= 4; k++) {
    const v = Math.round((max * k) / 4);
    o.push(`<line x1="${L}" x2="${W - R}" y1="${f(y(v))}" y2="${f(y(v))}" stroke="${RULE}" stroke-dasharray="${k ? "3 4" : ""}"/><text x="${L - 8}" y="${f(y(v) + 4)}" text-anchor="end" class="ax">${v}</text>`);
  }
  o.push(`<text x="${L}" y="16" class="axh">SECURITY INCIDENTS PER ${kind.toUpperCase()}, BY CATEGORY</text><text x="${W - R}" y="16" text-anchor="end" class="axh" fill="#b42318">— DEATHS (RIGHT SCALE)</text>`);
  t.labels.forEach((lab, i) => {
    const x = L + step * i + (step - bw) / 2;
    let acc = 0;
    const isNow = i === n - 1;
    if (isNow) o.push(`<rect x="${f(L + step * i + 2)}" y="${T - 6}" width="${f(step - 4)}" height="${H - T - B + 6}" fill="${GOLD}" fill-opacity=".10" rx="4"/>`);
    t.series.forEach((s, k) => {
      const v = s.counts[i];
      if (!v) return;
      const y0 = y(acc), y1 = y(acc + v);
      o.push(`<rect x="${f(x)}" y="${f(y1)}" width="${f(bw)}" height="${f(y0 - y1)}" fill="${s.color}" class="grow" style="--i:${i + k * 0.2}"><title>${esc(lab)} · ${esc(s.label)}: ${v}</title></rect>`);
      acc += v;
    });
    o.push(`<text x="${f(x + bw / 2)}" y="${f(y(totals[i]) - 6)}" text-anchor="middle" class="val" font-size="12">${totals[i]}</text>`);
    o.push(`<text x="${f(x + bw / 2)}" y="${H - B + 18}" text-anchor="middle" class="ax"${isNow ? ` font-weight="800" fill="${INK}"` : ""}>${esc(lab)}</text>`);
  });
  o.push(`<line x1="${L}" x2="${W - R}" y1="${f(y(avg))}" y2="${f(y(avg))}" stroke="${INK}" stroke-width="1.4" stroke-dasharray="2 4"/><text x="${W - R - 4}" y="${f(y(avg) - 6)}" text-anchor="end" class="ax" fill="${INK}">average of the previous ${n - 1}: ${avg.toFixed(1)}</text>`);
  const dl = t.deaths.map((d, i) => `${i ? "L" : "M"}${f(L + step * i + step / 2)},${f(yd(d))}`).join(" ");
  o.push(`<path d="${dl}" fill="none" stroke="#b42318" stroke-width="2.4" pathLength="1" class="draw"/>`);
  t.deaths.forEach((d, i) => o.push(`<circle cx="${f(L + step * i + step / 2)}" cy="${f(yd(d))}" r="3.4" fill="#b42318"><title>${esc(t.labels[i])}: ${d} deaths</title></circle>`));
  let lx = L;
  for (const s of t.series) {
    o.push(`<rect x="${lx}" y="${H - 14}" width="11" height="11" rx="2" fill="${s.color}"/><text x="${lx + 16}" y="${H - 4}" class="ax">${esc(s.label)}</text>`);
    lx += 26 + s.label.length * 6.3;
  }
  o.push(`</svg>`);
  return o.join("");
}

function weekdaySvg(w: number[]): string {
  if (!w.some(Boolean)) return "";
  const W = 520, H = 190, max = Math.max(1, ...w);
  const D = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Incidents by day of the week">`, `<text x="0" y="14" class="axh">WHEN · INCIDENTS BY DAY OF THE WEEK</text>`];
  w.forEach((v, i) => {
    const x = 10 + i * 72, h = (v / max) * 100;
    o.push(`<rect x="${x}" y="${f(150 - h)}" width="52" height="${f(h)}" rx="4" fill="${v === max ? "#b42318" : NAVY}" fill-opacity="${v === max ? 1 : 0.8}" class="grow" style="--i:${i}"/><text x="${x + 26}" y="${f(144 - h)}" text-anchor="middle" class="val">${v}</text><text x="${x + 26}" y="170" text-anchor="middle" class="ax">${D[i]}</text>`);
  });
  o.push(`</svg>`);
  return o.join("");
}

/** Paragraph text with its [n] citations made into footnote links. */
function cite(text: string, list: NonNullable<ReportContent["sourceList"]>, used: Set<number>): string {
  return esc(text).replace(/\s?\[(\d{1,3}(?:\s*[,–-]\s*\d{1,3})*)\]/g, (_, inner: string) => {
    const ns = inner.split(/\s*,\s*/).flatMap((part) => {
      const m = /^(\d+)\s*[–-]\s*(\d+)$/.exec(part);
      if (m) return Array.from({ length: Math.min(8, +m[2] - +m[1] + 1) }, (_, k) => +m[1] + k);
      return [+part];
    });
    const ok = ns.filter((n) => list.some((s) => s.n === n));
    if (!ok.length) return "";
    ok.forEach((n) => used.add(n));
    return `<sup class="fn">${ok.map((n) => `<a href="#src-${n}">${n}</a>`).join(",")}</sup>`;
  });
}

// ── The cover plate ─────────────────────────────────────────────────────

/**
 * The Afrilens mark: a lens aperture of six gold blades around a bright focal point, ringed like a sight; with the
 * wordmark. Drawn here (no file to load), so it is sharp on screen, in print and in the PDF.
 */
export function afrilensMark(size = 64, gold = GOLD): string {
  const blades = Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    const p = (r: number, da: number) => `${f(32 + r * Math.cos(a + da))},${f(32 + r * Math.sin(a + da))}`;
    return `<path d="M${p(9, 0)} L${p(23, 0.32)} A23 23 0 0 1 ${p(23, 1.05)} Z" fill="${gold}" fill-opacity="${i % 2 ? 0.78 : 1}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="none" stroke="${gold}" stroke-width="1.6"/><circle cx="32" cy="32" r="26.5" fill="none" stroke="${gold}" stroke-width="0.6" stroke-opacity=".6"/>${[0, 90, 180, 270].map((d) => `<line x1="32" y1="0.5" x2="32" y2="5" stroke="${gold}" stroke-width="1.6" transform="rotate(${d} 32 32)"/>`).join("")}${blades}<circle cx="32" cy="32" r="5.2" fill="#fff"/><circle cx="32" cy="32" r="2.2" fill="${gold}"/></svg>`;
}

/** ISO week number, for the edition. */
function isoWeek(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return { week: 1 + Math.round((d.getTime() - firstThu.getTime()) / 604_800_000), year: d.getUTCFullYear() };
}
const dms = (v: number, pos: string, neg: string) => {
  const a = Math.abs(v), deg = Math.floor(a), min = Math.round((a - deg) * 60);
  return `${deg}°${String(min).padStart(2, "0")}′${v >= 0 ? pos : neg}`;
};

/**
 * The full first page: the country in gold light on a night cartographic field (graticule, the neighbours in shadow,
 * the period's incidents glowing where they happened, the key ones pulsing), the Afrilens mark, the title, the
 * period and the date of publication. Nothing else.
 */
/** What a cover plate shows: the country lit, the period's incidents glowing, the title and the edition's details. */
export interface CoverSpec {
  country: string;
  points: { lat: number; lon: number; deaths: number; color: string }[];
  /** The few that pulse. */
  highlights: { lat: number; lon: number }[];
  kicker: string;
  /** The title, as HTML (line breaks allowed). */
  titleHtml: string;
  /** The gold line under the title (the country). */
  sub: string;
  meta: [string, string][];
  ref: string;
}

function coverPlate(c: ReportContent): string {
  const Kind = c.kind === "week" ? "Weekly" : "Monthly";
  const wk = isoWeek(c.to);
  return coverPlateOf({
    country: c.country,
    points: c.points.map((pt) => ({ lat: pt.lat, lon: pt.lon, deaths: pt.deaths, color: CATEGORY_STYLE[pt.category]?.color ?? GOLD })),
    highlights: c.incidents.slice().sort((x, y) => y.deaths - x.deaths).slice(0, 10),
    kicker: "The Lens · Strategic Intelligence",
    titleHtml: `Strategic ${Kind}<br>Analysis`,
    sub: c.countryName,
    meta: [
      ["Period covered", span(c.from, c.to)],
      ["Published", longDay(c.generatedAt.slice(0, 10))],
      ["Edition", c.kind === "week" ? `Week ${wk.week} · ${wk.year}` : new Date(`${c.from}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })],
    ],
    ref: `AFL-${c.country}-${c.kind === "week" ? `W${String(wk.week).padStart(2, "0")}` : `M${c.from.slice(5, 7)}`}-${c.to.slice(0, 4)}`,
  });
}

export function coverPlateOf(c: CoverSpec): string {
  const own = PROVINCES.filter((p) => p.country === c.country);
  let coord = "";
  let bb: [number, number, number, number] | null = null;
  if (own.length) {
    let [a, b, cc, d] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of own) [a, b, cc, d] = [Math.min(a, p.bbox[0]), Math.min(b, p.bbox[1]), Math.max(cc, p.bbox[2]), Math.max(d, p.bbox[3])];
    coord = `${dms((b + d) / 2, "N", "S")}  ${dms((a + cc) / 2, "E", "W")}`;
    bb = [a, b, cc, d];
  }
  // Two compositions of the same plate: landscape for the screen, A4 portrait for print. In both the country sits
  // to the right, the title on the left.
  const field = (W: number, H: number, box: { x: number; y: number; w: number; h: number }, id: string) => {
    let svgMap = "";
    if (bb) {
    const [a, b, cc, d] = bb;
    const fr = mercatorFrame(a, b, cc, d, box);
    const v = fr.view;
    const o: string[] = [];
    // Graticule every 2°, with degree marks at the edge.
    const step = Math.max(1, Math.round(Math.max(v.e - v.w, v.n - v.s) / 6));
    const gx: string[] = [], gl: string[] = [];
    for (let lon = Math.ceil((v.w - 40) / step) * step; lon <= v.e + 40; lon += step) {
      const [x] = fr.px(lon, 0);
      if (x < -50 || x > W + 50) continue;
      gx.push(`M${f(x)},0V${H}`);
      if (x > 40 && x < W - 40) gl.push(`<text x="${f(x + 4)}" y="${H - 18}" class="pgl">${Math.abs(lon)}°${lon >= 0 ? "E" : "W"}</text>`);
    }
    for (let lat = Math.ceil((v.s - 40) / step) * step; lat <= v.n + 40; lat += step) {
      const [, y] = fr.px(0, lat);
      if (y < -50 || y > H + 50) continue;
      gx.push(`M0,${f(y)}H${W}`);
      if (y > 40 && y < H - 40) gl.push(`<text x="${W - 14}" y="${f(y - 4)}" text-anchor="end" class="pgl">${Math.abs(lat)}°${lat >= 0 ? "N" : "S"}</text>`);
    }
    o.push(`<path d="${gx.join("")}" stroke="${GOLD}" stroke-opacity=".09" stroke-width="1"/>`, gl.join(""));
    // The neighbours, in shadow.
    const sx = (fr.view.e - fr.view.w) * 0.9;
    const near = PROVINCES.filter((p) => p.country !== c.country && !(p.bbox[2] < v.w - sx || p.bbox[0] > v.e + sx || p.bbox[3] < v.s - sx || p.bbox[1] > v.n + sx));
    o.push(`<g fill="#16263b" fill-opacity=".85" stroke="#2a4262" stroke-width=".7">${near.map((p) => `<path d="${ringPath(fr, p.rings)}" fill-rule="evenodd"/>`).join("")}</g>`);
    // The country: a halo, a gold-lit body, its states in fine lines.
    const body = own.map((p) => ringPath(fr, p.rings)).join("");
    o.push(`<path d="${body}" fill="none" stroke="${GOLD}" stroke-width="26" stroke-opacity=".10" filter="url(#pblur${id})"/>`);
    o.push(`<path d="${body}" fill="url(#pland${id})" fill-rule="evenodd" class="pland"/>`);
    o.push(`<g fill="none" stroke="${GOLD}" stroke-opacity=".28" stroke-width=".8">${own.map((p) => `<path d="${ringPath(fr, p.rings)}"/>`).join("")}</g>`);
    o.push(`<path d="${body}" fill="none" stroke="${GOLD}" stroke-width="2.4" stroke-linejoin="round" pathLength="1" class="pedge"/>`);
    // The period's incidents: light where they happened; the key ones pulse.
    const glow = c.points.map((pt) => {
      const [x, y] = fr.px(pt.lon, pt.lat);
      return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(3 + Math.min(6, pt.deaths))}" fill="${pt.color}"/>`;
    });
    o.push(`<g filter="url(#pglow${id})" opacity=".9">${glow.join("")}</g>`);
    o.push(
      c.highlights
        .map((i, k) => {
          const [x, y] = fr.px(i.lon, i.lat);
          return `<g><circle cx="${f(x)}" cy="${f(y)}" r="5" fill="#fff"/><circle cx="${f(x)}" cy="${f(y)}" r="5" fill="none" stroke="#fff" stroke-width="1.5" class="ppulse" style="animation-delay:${k * 0.45}s"/></g>`;
        })
        .join("")
    );
    svgMap = o.join("");
    }
    return `<svg class="pbg ${id}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="${id === "land" ? "xMaxYMid" : "xMidYMid"} slice" aria-hidden="true">
<defs>
<radialGradient id="psky${id}" cx="72%" cy="58%" r="75%"><stop offset="0" stop-color="#173355"/><stop offset=".55" stop-color="#0c1a2c"/><stop offset="1" stop-color="#060d17"/></radialGradient>
<linearGradient id="pland${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a3f5c"/><stop offset=".6" stop-color="#1d3150"/><stop offset="1" stop-color="#14243b"/></linearGradient>
<filter id="pglow${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="pblur${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>
<linearGradient id="pfade${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#060d17" stop-opacity=".92"/><stop offset="${id === "land" ? ".3" : ".45"}" stop-color="#060d17" stop-opacity=".35"/><stop offset="${id === "land" ? ".52" : ".7"}" stop-color="#060d17" stop-opacity="0"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#psky${id})"/>
${svgMap}
<rect width="${W}" height="${H}" fill="url(#pfade${id})"/>
<g fill="none" stroke="${GOLD}" stroke-opacity=".55" stroke-width="1.2"><path d="M40,40h60M40,40v60M${W - 40},40h-60M${W - 40},40v60M40,${H - 40}h60M40,${H - 40}v-60M${W - 40},${H - 40}h-60M${W - 40},${H - 40}v-60"/></g>
</svg>`;
  };
  return `<section class="plate" aria-label="Cover">
${field(1600, 900, { x: 900, y: 90, w: 620, h: 720 }, "land")}${field(1180, 1669, { x: 380, y: 520, w: 820, h: 1000 }, "port")}
<div class="pin">
<header class="pbrand">${afrilensMark(66)}<div><b>AFRILENS</b><span>CONSULTING</span></div></header>
<div class="ptitle"><span class="pkick">${esc(c.kicker)}</span><h1>${c.titleHtml}</h1><div class="pcountry">${esc(c.sub)}</div><i class="prule"></i></div>
<dl class="pmeta">${c.meta.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
<footer class="pfoot"><span>${esc(c.ref)}</span><span>${esc(coord)}</span><span>For client use</span><span>afrilensconsulting.com · Nairobi</span></footer>
</div>
</section>`;
}

// ── The page ────────────────────────────────────────────────────────────

const DOMAIN_COLOR: Record<string, string> = { Severe: "#b42318", Significant: "#e2611b", Moderate: "#e0b100", Negligible: "#3f8f5f" };
const ALERT_COLOR: Record<string, string> = { Extreme: "#b42318", High: "#e2611b", Moderate: "#e0b100", Low: "#3f8f5f" };

export function reportHtml(c: ReportContent, opts: { tileBase?: string; editable?: boolean } = {}): string {
  const E = !!opts.editable;
  const A = attr(E);
  const CONFS = ["High", "Moderate", "Low"], CONF_COLS = CONFS.map((k) => CONF_COLOR[k as keyof typeof CONF_COLOR]);
  const s = c.stats;
  const periodWord = c.kind === "week" ? "week" : "month";
  const Kind = c.kind === "week" ? "Weekly" : "Monthly";
  const sources = c.sourceList ?? [];
  const levelChip = (l: RiskLevel, big = false) => `<span class="lvl${big ? " big" : ""}" style="--l:${LEVEL_COLOR[l]}">${esc(l)}</span>`;
  const move = (now: RiskLevel, before: RiskLevel) =>
    levelIdx(now) < levelIdx(before) ? `<span class="mv up">▲ from ${esc(before)}</span>` : levelIdx(now) > levelIdx(before) ? `<span class="mv down">▼ from ${esc(before)}</span>` : `<span class="mv eq">■ unchanged</span>`;
  const arrow = (t: string) => (t === "up" ? `<b class="ar up" title="rising">▲</b>` : t === "down" ? `<b class="ar down" title="easing">▼</b>` : `<b class="ar eq" title="steady">▶</b>`);
  let sec = 0;
  const opener = (id: string, kicker: string, title: string, lead = "") => {
    const h = headingParts(E, c.headings, id, esc(kicker), title, lead);
    return `<header class="op" id="${id}"><span class="no">§§${(sec++, "")}</span><div>${h.kicker.show ? `<span class="kick"${h.kicker.at}>${h.kicker.html}</span>` : ""}<h2${h.title.at}>${h.title.html}</h2>${h.lead.show ? `<p class="lead"${h.lead.at}>${h.lead.html}</p>` : ""}</div></header>`;
  };
  const targetOf = (t: string) => {
    if (t === "overview" || t === "stats" || t === "neighbours" || t === "outlook" || t === "regions" || t === "map") return `#${t}`;
    const art = /^article:(\d+)$/.exec(t);
    if (art) return `#${c.articles[+art[1] - 1]?.id ?? "context"}`;
    const reg = /^region:(.+)$/.exec(t);
    if (reg) return `#reg-${slug(reg[1])}`;
    return "#context";
  };
  const targetLabel = (t: string) => {
    const art = /^article:(\d+)$/.exec(t);
    if (art) return c.articles[+art[1] - 1]?.kicker || "Strategic analysis";
    const reg = /^region:(.+)$/.exec(t);
    if (reg) return reg[1];
    return { overview: `The ${periodWord} in brief`, stats: "Statistics", neighbours: "The neighbourhood", outlook: "Outlook", regions: "Regions", map: "Key incidents" }[t] ?? "Analysis";
  };

  // Cover.
  // The first page is the plate alone; the executive summary is the second.
  const cover = coverPlate(c);

  // Bottom line, figures, judgements, executive summary.
  const kpis = [
    { label: "Security incidents", cur: s.cur.incidents, prev: s.prev.incidents },
    { label: "Reported deaths", cur: s.cur.deaths, prev: s.prev.deaths },
    { label: "Deadly incidents", cur: s.cur.fatal, prev: s.prev.fatal },
    { label: "Abductions", cur: s.cur.abductions, prev: s.prev.abductions },
    { label: "Regions affected", cur: s.cur.regions, prev: s.prev.regions },
  ];
  const kpiHtml = `<div class="kpis">${kpis
    .map((k, i) => {
      const m = Math.max(1, k.cur, k.prev);
      return `<div class="kpi rv" style="--i:${i}"><span class="kl">${esc(k.label)}</span><b>${k.cur}</b><div class="kd">${delta(k.cur, k.prev)}</div><div class="kb"><i style="--w:${f((k.cur / m) * 100)}%"></i><s style="--w:${f((k.prev / m) * 100)}%"></s></div></div>`;
    })
    .join("")}</div>`;
  // The second page: the executive summary as prose (the judgements folded in, in estimative language, without
  // numbers or confidence labels), then the key statistics and the overall risk, so the page is complete on its own.
  const prose = c.executiveSummary?.length
    ? c.executiveSummary
    : [c.bluf, c.keyJudgements.map((k) => k.text).join(" "), (c.summary ?? []).map((x) => x.text).join(" ")].filter((x) => x && x.trim());
  const levelsAll = [...c.regions.map((r) => r.level), ...c.otherRegions.map((r) => r.level)];
  const dist = RISK_LEVELS.map((l) => ({ l, n: levelsAll.filter((x) => x === l).length })).filter((x) => x.n);
  const totalR = Math.max(1, levelsAll.length);
  const bluf = `<section class="sec exec" id="summary">
<div class="exhd"><span>${afrilensMark(20)} AFRILENS · STRATEGIC ${esc(Kind.toUpperCase())} ANALYSIS · ${esc(c.countryName.toUpperCase())}</span><span>${esc(span(c.from, c.to).toUpperCase())}</span></div>
<span class="kick">Executive summary</span>
<h2 class="extitle"${A.edit("title")}>${esc(c.title)}</h2>
<div class="exprose">${(E && prose.length < 3 ? [...prose, ""] : prose).map((p, k) => `<p${k === 0 ? ' class="dc"' : ""}${A.edit(`executiveSummary.${k}`)}>${esc(p)}</p>`).join("")}</div>
<div class="exfoot">
<div class="exstats"><h4>KEY STATISTICS · THIS ${periodWord.toUpperCase()} AGAINST THE ${periodWord.toUpperCase()} BEFORE</h4>${kpiHtml}</div>
<div class="exrisk"><h4>OVERALL RISK RATING</h4><div class="exlv">${E ? `<span class="lvl big" style="--l:${LEVEL_COLOR[c.overall]}"${A.cycle("overall", c.overall, RISK_LEVELS, undefined, RISK_LEVELS.map((l) => LEVEL_COLOR[l]))}>${esc(c.overall)}</span>` : levelChip(c.overall, true)}${move(c.overall, c.prevOverall)}</div>
${dist.length ? `<div class="exdist">${dist.map((x) => `<i style="--l:${LEVEL_COLOR[x.l]};--w:${f((x.n / totalR) * 100)}%" title="${esc(`${x.n} region${x.n === 1 ? "" : "s"} ${x.l}`)}"></i>`).join("")}</div><div class="exdk">${dist.map((x) => `<span><b style="color:${LEVEL_COLOR[x.l]}">■</b> ${x.n} ${esc(x.l)}</span>`).join("")}</div>` : ""}
<p>The country is rated at the level of its most dangerous region; the regions above are rated on the same scale (Annex B).</p></div>
</div>
<nav class="toc2"><span>In this report</span><a href="#map">Highlights</a><a href="#stats">Statistics</a><a href="#context">Strategic analysis</a><a href="#regions">Regions</a>${c.neighbours ? `<a href="#neighbours">Neighbourhood</a>` : ""}<a href="#outlook">Outlook</a><a href="#log">Incident log</a></nav>
</section>`;

  // Highlights and key incidents.
  const map = digestMap({
    scope: c.country,
    scopeName: c.countryName,
    dayLabel: span(c.from, c.to),
    pins: c.incidents.map((i) => ({ n: i.n, title: i.title, place: i.place, lat: i.lat, lon: i.lon, risk: i.risk, summary: `${shortDay(i.day)} · ${CATEGORY_STYLE[i.category]?.label ?? ""}${i.deaths ? ` · ${i.deaths} killed` : ""}${i.abduction ? " · abduction" : ""}${i.aidWorkers ? " · aid workers" : ""}. ${i.details}`, url: i.url, countryName: c.countryName })),
    incidents: c.points.map((p) => ({ lat: p.lat, lon: p.lon, place: p.place, actor: p.actor, color: ACTOR_COLOR[p.actor as keyof typeof ACTOR_COLOR] ?? "#9ca3af", tactic: CATEGORY_STYLE[p.category]?.label ?? "", details: p.details, deaths: p.deaths, reviewed: true })),
    escalations: c.escalations,
    basemap: opts.tileBase,
    fullCards: true,
    spanLabel: `the ${periodWord}`,
  });
  const hl = highlightsSvg(c, opts.tileBase);
  const mapSec = `<section class="sec">${opener("map", `Highlights · ${span(c.from, c.to)}`, `The ${periodWord}'s highlights and key incidents`, `The ${Math.min(8, c.incidents.length)} incidents that defined the ${periodWord}, where they happened; then the ${c.incidents.length} most significant of ${s.cur.incidents} security incidents on the operational map: hover any marker for its full details, click a numbered pin for its source. Every incident is listed in date order in the incident log (Annex A).`)}
${hl ? `<div class="hlframe rv">${hl}</div>` : ""}
<div class="mapframe rv">${map?.svg ?? `<p class="none">No located incident.</p>`}</div>
</section>`;

  // The period in brief.
  // "The week in brief" is folded into the executive summary (14 Dec 2026): one summary of the period.
  const overviewSec = "";

  // Statistics.
  const callouts = c.callouts?.length
    ? `<div class="callouts">${c.callouts.map((x, i) => `<div class="co rv" style="--i:${i}"><b>${esc(x.value)}</b><span>…${esc(x.text)}</span></div>`).join("")}</div>`
    : "";
  const yoy = c.yoy && (c.yoy.incidents || c.yoy.deaths)
    ? `<p class="yoy">Same ${periodWord} a year ago (${esc(span(c.yoy.from, c.yoy.to))}): <b>${c.yoy.incidents}</b> incidents, <b>${c.yoy.deaths}</b> deaths — this ${periodWord} ${delta(s.cur.incidents, c.yoy.incidents)}</p>`
    : "";
  const statsSec = `<section class="sec">${opener("stats", "Measured, not estimated", `The ${periodWord} in statistics`, `Every figure is counted from the Lens incident database and conflict monitor, each incident once, against the ${periodWord} before and the longer run. Accidents, natural hazards and outbreaks (${s.cur.other} this ${periodWord}) are counted apart and do not enter the risk.`)}
${callouts}
${c.trend ? `<div class="panel rv wide"><h4>THE LONGER VIEW · ${c.kind === "week" ? "12 WEEKS" : "6 MONTHS"} · THIS ${periodWord.toUpperCase()} HIGHLIGHTED</h4>${trendSvg(c.trend, c.kind)}${yoy}</div>` : ""}
<div class="panel rv wide"><h4>TEMPO · DAILY INCIDENTS AND DEATHS</h4>${tempoSvg(s, c.kind)}</div>
<div class="changes rv"><h4>WHAT CHANGED</h4><ul>${s.changes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
<div class="grid2"><div class="panel rv">${categorySvg(s)}</div><div class="panel rv">${actorSvg(s)}</div><div class="panel rv"><h4>LETHALITY AND HARM</h4>${ringsSvg(s)}</div><div class="panel rv">${dumbbellSvg(s)}</div><div class="panel rv">${c.weekdays ? weekdaySvg(c.weekdays) : ""}${tacticsHtml(s)}</div><div class="panel rv"><h4>THE ${periodWord.toUpperCase()} DAY BY DAY · SHADE = INCIDENTS · RED DOT = DEATHS</h4>${calendarSvg(s, c.kind)}</div></div>
</section>`;

  // Strategic analysis.
  const articles = c.articles
    .map((a, ai) => {
      const used = new Set<number>();
      // Editing keeps every paragraph (even empty) at its own place, and shows citations as typed: [n].
      const paras = E
        ? a.paragraphs.map((p, k) => `<p${k === 0 ? ' class="dc"' : ""}${A.edit(`articles.${ai}.paragraphs.${k}`)}>${esc(p)}</p>`).join("")
        : a.paragraphs.filter(Boolean).map((p, k) => `<p${k === 0 ? ' class="dc"' : ""}>${cite(p, sources, used)}</p>`).join("");
      const refl = E
        ? a.reflections.map((r, k) => `<li${A.edit(`articles.${ai}.reflections.${k}`)}>${esc(r)}</li>`).join("")
        : a.reflections.filter(Boolean).map((r) => `<li>${cite(r, sources, used)}</li>`).join("");
      const notes = [...used].sort((x, y) => x - y).map((n) => sources.find((x) => x.n === n)!).filter(Boolean);
      const hls = E ? [...(a.highlights ?? []), ...(a.highlights?.length ? [] : ["", ""])] : a.highlights ?? [];
      return `<article class="art rv" id="${esc(a.id)}"${A.move(`art:${a.id}`)}><div class="ahd"><span class="akick"${A.edit(`articles.${ai}.kicker`)}>${esc(a.kicker)}</span><span class="cf" style="--c:${CONF_COLOR[a.confidence]}"${A.cycle(`articles.${ai}.confidence`, a.confidence, CONFS, undefined, CONF_COLS, " confidence")}>${esc(a.confidence)} confidence</span></div><h3${A.edit(`articles.${ai}.title`)}>${esc(a.title)}</h3>
${hls.length ? `<div class="ahl"><span class="tag">HIGHLIGHTS</span><ul>${hls.map((h, k) => `<li${A.edit(`articles.${ai}.highlights.${k}`)}>${esc(h)}</li>`).join("")}</ul></div>` : ""}
<div class="abody">${paras || `<p class="none">To be written by the analyst.</p>`}</div>
${refl ? `<aside class="refl"><span class="tag">ANALYTIC REFLECTIONS</span><ul>${refl}</ul></aside>` : ""}
${notes.length ? `<ol class="fns">${notes.map((x) => `<li id="src-${x.n}" value="${x.n}"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.outlet)}, ${esc(longDay(x.day))}: ${esc(x.title)}</a></li>`).join("")}</ol>` : ""}</article>`;
    })
    .join("");
  const contextSec = `<section class="sec ctx">${opener("context", "Assessment", "Strategic analysis", `What the ${periodWord}'s events mean: the dynamics behind them, the patterns they form and where they are heading. Judgements use the scale in Annex B; numbers in superscript are the sources.`)}${articles}</section>`;

  // Regions.
  const matrix = c.matrix.rows.length
    ? `<div class="panel rv wide"><h4>RISK OVER TIME · REGIONS OVER THE PAST ${c.matrix.periods.length} ${c.kind === "week" ? "WEEKS" : "MONTHS"} · NUMBER = INCIDENTS</h4><table class="mx"><thead><tr><th>Region</th>${c.matrix.periods.map((p, i) => `<th${i === c.matrix.periods.length - 1 ? ' class="now"' : ""}>${esc(p)}</th>`).join("")}<th>Trend</th></tr></thead><tbody>${c.matrix.rows
        .map((r, ri) => {
          const last = r.levels[r.levels.length - 1], before = r.levels[r.levels.length - 2] ?? last;
          const tr = levelIdx(last) < levelIdx(before) ? `<b class="tup">▲ worse</b>` : levelIdx(last) > levelIdx(before) ? `<b class="tdn">▼ better</b>` : `<b class="teq">■ steady</b>`;
          return `<tr><td>${esc(r.region)}</td>${r.levels.map((l, i) => `<td><span class="cell" style="--l:${LEVEL_COLOR[l]};--i:${ri * 0.5 + i}" title="${esc(`${r.region}, ${c.matrix.periods[i]}: ${l}, ${r.counts[i]} incidents`)}">${esc(l[0])}<small>${r.counts[i]}</small></span></td>`).join("")}<td>${tr}</td></tr>`;
        })
        .join("")}</tbody></table><div class="mxk">${RISK_LEVELS.map((l) => `<span><i style="--l:${LEVEL_COLOR[l]}"></i>${l}</span>`).join("")}</div></div>`
    : "";
  const tm = c.threatMatrix?.rows.length
    ? `<div class="panel rv"><h4>RISK BY THREAT · THIS ${periodWord.toUpperCase()} · ARROW = AGAINST THE ${periodWord.toUpperCase()} BEFORE</h4><table class="tmx"><thead><tr><th>Region</th>${c.threatMatrix.types.map((t) => `<th>${esc(t)}</th>`).join("")}</tr></thead><tbody>${c.threatMatrix.rows
        .map((r, ri) => `<tr><td>${esc(r.region)}</td>${r.cells.map((x, i) => (x.n || x.trend !== "steady" ? `<td><span class="tcell" style="--l:${LEVEL_COLOR[x.level]};--i:${ri * 0.4 + i}" title="${esc(`${r.region} · ${c.threatMatrix!.types[i]}: ${x.level}, ${x.n} incidents`)}">${x.trend === "up" ? "▲" : x.trend === "down" ? "▼" : "▶"}<small>${x.n}</small></span></td>` : `<td><span class="tcell none" title="No incident this ${periodWord} or the one before">–</span></td>`)).join("")}</tr>`)
        .join("")}</tbody></table></div>`
    : "";
  const rmap = riskMapSvg(c, opts.tileBase);
  const regionCards = c.regions
    .map((r, i) => {
      const total = Math.max(1, r.categories.reduce((x, k) => x + k.n, 0));
      // Banner map, then a strip of figures, then the prose in justified columns: no blank space anywhere.
      const paras = E && !r.note ? [""] : splitParas(r.note);
      const ri = i;
      return `<article class="reg rv" id="reg-${slug(r.name)}"${A.move(`reg:${r.name}`)}>
<div class="rhd"><h3>${esc(r.name)}</h3>${E ? `<span class="lvl" style="--l:${LEVEL_COLOR[r.level]}"${A.cycle(`regions.${ri}.level`, r.level, RISK_LEVELS, undefined, RISK_LEVELS.map((l) => LEVEL_COLOR[l]))}>${esc(r.level)}</span>` : levelChip(r.level)}${move(r.level, r.prevLevel)}${r.headline || E ? `<span class="rhl"${A.edit(`regions.${ri}.headline`)}>${esc(r.headline)}</span>` : ""}</div>
<div class="rmw">${regionMapSvg(r, c.country, i, opts.tileBase)}</div>
<div class="rstrip"><div><b>${r.cur}</b><span>incidents</span>${delta(r.cur, r.prev)}</div><div><b>${r.deaths}</b><span>killed</span>${delta(r.deaths, r.prevDeaths)}</div><div class="rsp">${sparkSvg(r.series, LEVEL_COLOR[r.level])}<span>${c.kind === "week" ? "incidents day by day" : "incidents week by week"}</span></div><div class="rmix"><div class="rcat">${r.categories.map((k) => `<i style="--w:${f((k.n / total) * 100)}%;--c:${CATEGORY_STYLE[k.code]?.color ?? "#9ca3af"}" title="${esc(`${CATEGORY_STYLE[k.code]?.label}: ${k.n}`)}"></i>`).join("")}</div><div class="rcl">${r.categories.slice(0, 4).map((k) => `<span><i style="--c:${CATEGORY_STYLE[k.code]?.color}"></i>${esc(CATEGORY_STYLE[k.code]?.label)} ${k.n}</span>`).join("")}</div></div></div>
<div class="rprose">${r.stat ? `<p class="rst"><b>Statistics.</b> ${esc(r.stat)}</p>` : ""}${paras.length ? paras.map((p, k) => `<p${A.edit(`regions.${ri}.notep.${k}`)}>${esc(p)}</p>`).join("") : `<p class="none">Note to be written by the analyst.</p>`}${r.outlook || E ? `<p class="rol"><b>Outlook.</b> <span${A.edit(`regions.${ri}.outlook`)}>${esc(r.outlook)}</span></p>` : ""}${r.places.length ? `<p class="rpl"><b>Most active:</b> ${esc(r.places.join(" · "))}</p>` : ""}</div></article>`;
    })
    .join("");
  const others = c.otherRegions.length
    ? `<div class="panel rv wide"><h4>THE OTHER REGIONS</h4><table class="oth"><thead><tr><th>Region</th><th>Level</th><th>Incidents</th><th>Before</th><th>Killed</th></tr></thead><tbody>${c.otherRegions.map((r) => `<tr><td>${esc(r.name)}</td><td>${levelChip(r.level)}</td><td>${r.cur}</td><td>${r.prev}</td><td>${r.deaths}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  const regionsSec = `<section class="sec">${opener("regions", "Regions, patterns and risks", "Regions at a glance", `Each region's level is measured from its incidents, their lethality, abductions and attacks on aid workers, per week; the arrow shows its change from the ${periodWord} before. Levels are defined in Annex B.`)}
<div class="rgtop">${rmap ? `<div class="panel rv"><h4>RISK BY REGION · THIS ${periodWord.toUpperCase()}</h4>${rmap}<div class="mxk">${RISK_LEVELS.map((l) => `<span><i style="--l:${LEVEL_COLOR[l]}"></i>${l}</span>`).join("")}</div></div>` : ""}${tm}</div>
${matrix}${regionCards}${others}</section>`;

  // The neighbourhood.
  const nb = c.neighbours;
  const neighboursSec = nb
    ? `<section class="sec ctx">${opener("neighbours", "Regional context", "The neighbourhood", `The development next door that matters most for ${esc(c.countryName)}.`)}<article class="art rv"><h3${A.edit("neighbours.title")}>${esc(nb.title)}</h3><div class="abody">${nb.paragraphs.map((p, k) => `<p${k === 0 ? ' class="dc"' : ""}${A.edit(`neighbours.paragraphs.${k}`)}>${esc(p)}</p>`).join("")}</div>${nb.reflections.length ? `<aside class="refl"><span class="tag">WHAT IT MEANS FOR ${esc(c.countryName.toUpperCase())}</span><ul>${nb.reflections.map((r, k) => `<li${A.edit(`neighbours.reflections.${k}`)}>${esc(r)}</li>`).join("")}</ul></aside>` : ""}</article></section>`
    : "";

  // Outlook.
  const domains = c.domains?.length
    ? `<div class="doms">${c.domains
        .map((d, i) => `<div class="dom rv" style="--i:${i};--d:${DOMAIN_COLOR[d.level] ?? "#e0b100"}"><div class="dball"><span>${esc(d.domain)}</span>${E ? `<b class="ar"${A.cycle(`domains.${i}.trend`, d.trend, ["up", "steady", "down"], ["▲", "▶", "▼"])}>${d.trend === "up" ? "▲" : d.trend === "down" ? "▼" : "▶"}</b>` : arrow(d.trend)}</div><b class="dlv"${A.cycle(`domains.${i}.level`, d.level, ["Severe", "Significant", "Moderate", "Negligible"], undefined, ["#b42318", "#e2611b", "#e0b100", "#3f8f5f"])}>${esc(d.level)}</b><p${A.edit(`domains.${i}.note`)}>${esc(d.note)}</p></div>`)
        .join("")}</div><div class="mxk dk">${Object.entries(DOMAIN_COLOR).map(([k, v]) => `<span><i style="--l:${v}"></i>${k}</span>`).join("")}<span>▲ rising · ▶ steady · ▼ easing</span></div>`
    : "";
  const calendar = c.calendar?.length
    ? `<div class="panel rv wide"><h4>THE ${periodWord.toUpperCase()} AHEAD · SECURITY CALENDAR</h4><table class="cal"><thead><tr><th>Date</th><th>Event</th><th>Why it matters</th><th>Alert</th></tr></thead><tbody>${c.calendar.map((x, i) => `<tr><td><b${A.edit(`calendar.${i}.date`)}>${esc(x.date)}</b></td><td${A.edit(`calendar.${i}.event`)}>${esc(x.event)}</td><td${A.edit(`calendar.${i}.note`)}>${esc(x.note)}</td><td><span class="lvl" style="--l:${ALERT_COLOR[x.alert]}"${A.cycle(`calendar.${i}.alert`, x.alert, ["Low", "Moderate", "High", "Extreme"], undefined, ["#3f8f5f", "#e0b100", "#e2611b", "#b42318"])}>${esc(x.alert)}</span></td></tr>`).join("")}</tbody></table></div>`
    : "";
  const outlookSec = `<section class="sec">${opener("outlook", `Next ${periodWord}`, "Outlook")}
${domains ? `<h4 class="sub">THREAT OUTLOOK BY DOMAIN</h4>${domains}` : ""}
${c.outlook || E ? `<div class="outl rv"><p${A.edit("outlook")}>${esc(c.outlook)}</p></div>` : ""}
${c.indicators.length || E ? `<div class="ind rv"><h4>INDICATORS AND WARNINGS TO WATCH</h4><ul>${(E ? [...c.indicators, ""] : c.indicators).map((x, i) => `<li${A.edit(`indicators.${i}`)}>${esc(x)}</li>`).join("")}</ul></div>` : ""}
${calendar}
</section>`;

  // Annexes.
  const log = c.log?.length
    ? `<section class="sec annex" id="log"><header class="ax-h"><span>ANNEX A</span><h2>Incident log</h2><p class="lead">Every security incident of the ${periodWord} recorded by the Lens, in date order (${c.log.length}${c.log.length < s.cur.incidents ? ` of ${s.cur.incidents}` : ""}).</p></header><table class="log"><thead><tr><th>Date</th><th>Region</th><th>Place</th><th>Type</th><th>Details</th></tr></thead><tbody>${c.log
        .map((x) => `<tr><td>${esc(shortDay(x.day))}</td><td>${esc(x.region ?? "—")}</td><td>${esc(x.place)}</td><td><span class="lt" style="--c:${CATEGORY_STYLE[x.category]?.color ?? "#9ca3af"}">${esc(x.tactic)}</span></td><td>${esc(x.details)}${x.deaths ? ` <b class="k">${x.deaths} killed.</b>` : ""}${x.url ? ` <a href="${esc(x.url)}" target="_blank" rel="noopener">Source ↗</a>` : ""}</td></tr>`)
        .join("")}</tbody></table></section>`
    : "";
  const YARD: [string, string, string][] = [
    ["Almost no chance", "1–5%", "So unlikely that only an extraordinary turn would bring it about."],
    ["Very unlikely", "5–20%", "Could happen, but the evidence weighs heavily against it."],
    ["Unlikely", "20–45%", "Less likely than not; a real possibility to plan for where the impact is high."],
    ["Roughly even chance", "45–55%", "As likely as not; the evidence points both ways."],
    ["Likely", "55–80%", "More likely than not; the expected course, with real room for another."],
    ["Very likely", "80–95%", "Strongly expected; a different outcome would be a surprise."],
    ["Almost certain", "95–99%", "Expected to happen barring an extraordinary turn."],
  ];
  const judgement = `<div class="panel rv wide"><h4>LEVELS OF JUDGEMENT · HOW TO READ THE ESTIMATIVE LANGUAGE</h4>
<p class="meth2">Assessments in this report use a fixed set of terms, so that "likely" means the same thing in every sentence and every edition. Each term expresses the probability the analysts attach to a development; it is a judgement on the evidence, not a statement of fact. Where a sentence says "we assess", it is giving such a judgement; where it does not, it is reporting.</p>
<div class="yard">${YARD.map(([t, p], i) => `<div style="--i:${i}"><b>${esc(p)}</b><span>${esc(t)}</span></div>`).join("")}</div>
<table class="defs yardt">${YARD.map(([t, p, m]) => `<tr><td><b>${esc(t)}</b></td><td class="yp">${esc(p)}</td><td>${esc(m)}</td></tr>`).join("")}</table>
<p class="meth2" style="margin-top:12px">Likelihood and confidence are different things: likelihood is how probable a development is; confidence (in the strategic analysis) is how good the evidence behind the judgement is. A development can be "likely" on thin evidence (low confidence) or "unlikely" on strong evidence (high confidence).</p></div>`;
  const defs = `<section class="sec annex"><header class="ax-h"><span>ANNEX B</span><h2>Levels of judgement, risk and method</h2></header>${judgement}
<div class="grid2"><div class="panel"><h4>RISK LEVELS</h4><table class="defs">${RISK_LEVELS.map((l) => `<tr><td>${levelChip(l)}</td><td>${esc(LEVEL_DEFINITIONS[l])}</td></tr>`).join("")}</table></div>
<div class="panel"><h4>CONFIDENCE</h4><table class="defs"><tr><td><span class="cf" style="--c:${CONF_COLOR.High}">High</span></td><td>Several independent, reliable sources agree; the judgement could still be wrong.</td></tr><tr><td><span class="cf" style="--c:${CONF_COLOR.Moderate}">Moderate</span></td><td>Credible reporting with gaps or a single strong source; plausible alternatives remain.</td></tr><tr><td><span class="cf" style="--c:${CONF_COLOR.Low}">Low</span></td><td>Thin, fragmentary or unverified reporting; the judgement is a best estimate.</td></tr></table>
<h4 style="margin-top:16px">METHOD</h4><p class="meth2">Incidents are drawn from the Lens incident database (${c.sources.database} records), rows awaiting review (${c.sources.awaitingReview}) and the Lens conflict monitor (${c.sources.monitor}), each counted once and placed on the map; ${c.sources.digests} daily digests were read for context. Region levels are measured, per week, from incidents weighted by type, deaths, abductions and attacks on aid workers. A lack of reporting is not evidence that nothing happened.</p></div></div></section>`;

  const closing = `<section class="sec closing"><p class="made">This report is machine researched and analyst curated to ensure accuracy and alignment with reality.</p>
<p class="meth">${c.edited ? `Edited by the analyst on ${esc(longDay(c.edited.at.slice(0, 10)))}. ` : ""}Issued ${esc(longDay(c.generatedAt.slice(0, 10)))}.</p>
<p class="brand">Afrilens Consulting · Nairobi · afrilensconsulting.com</p></section>`;

  // The movable sections, in the analyst's order (if set), each with its move handle when editing.
  // Sections the analyst added from a prompt go before the outlook unless placed.
  const customSecs = (c.customSections ?? []).map((cs, i) => [cs.id, customSectionHtml(cs, i, { editable: E, opener, layout: c.figLayout })] as const);
  const movable: Record<string, string> = { map: mapSec, overview: overviewSec, stats: statsSec, context: contextSec, regions: regionsSec, neighbours: neighboursSec, ...Object.fromEntries(customSecs), outlook: outlookSec };
  const defaultOrder = Object.keys(movable);
  const order = (c.sectionOrder ?? []).filter((k) => k in movable);
  for (const [i, k] of defaultOrder.entries()) {
    if (order.includes(k)) continue;
    const before = defaultOrder.slice(0, i).reverse().find((x) => order.includes(x));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, k);
  }
  // Sections the analyst deleted: left out, or shown greyed while editing so they can be restored.
  const hidden = new Set(c.hiddenSections ?? []);
  const body = order
    .filter((k) => movable[k])
    // Readers get a hidden section closed, its heading with a button to open it; while editing it shows greyed.
    .map((k) => (!E && hidden.has(k) ? collapsedSection(movable[k]) : movable[k].replace(/^<section class="([^"]*)"/, `<section class="$1${hidden.has(k) ? " edgone" : ""}"${A.move(`sec:${k}`)}`)))
    .join("");
  const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Strategic ${Kind} Analysis — ${esc(c.countryName)} — ${esc(span(c.from, c.to))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400&display=swap" rel="stylesheet">
<style>${CSS}${CSS2}${SECFOLD_CSS}${CUSTOM_CSS}</style></head><body><main>${cover}${bluf}${body}${log}${defs}${closing}</main></body></html>`;
  // Sections numbered in the order they appear.
  let n = 0;
  const numbered = page.replace(/§§/g, () => String(++n).padStart(2, "0"));
  return E ? withEditing(numbered) : numbered;
}

export const CSS2 = `
.reg{display:block!important;padding:20px 22px 22px}.reg .rhd{margin-bottom:12px}.reg .rhl{flex-basis:100%;font-family:var(--serif);font-size:17px;font-style:italic;color:var(--ink2);margin-top:2px}
.reg .rmw{margin:0 -22px}.reg .rmap{border-radius:0}
.rstrip{display:grid;grid-template-columns:150px 150px 220px 1fr;gap:0;border:1px solid var(--rule);border-top:0;margin:0 -22px 16px;background:var(--paper)}.rstrip>div{padding:12px 16px;border-right:1px solid var(--rule)}.rstrip>div:last-child{border-right:0}.rstrip b{font-family:var(--serif);font-size:30px;line-height:1;display:block}.rstrip span{font-size:11px;color:var(--mute);display:block;margin:2px 0 4px}.rstrip .rsp .spark{height:34px}.rmix{display:flex;flex-direction:column;justify-content:center}.rmix .rcat{margin:0 0 8px}.rmix .rcl{margin:0}
.rprose{columns:2;column-gap:34px;column-rule:1px solid var(--rule)}.rprose p{margin:0 0 12px;break-inside:avoid-column}.rprose .rst,.rprose .rol{margin-bottom:12px}
.rprose p,.abody p,.exprose p,.ovcols p,.narr,.refl li,.outl p,.ahl li,.bluf p,.chal,.meth2,.inc p{text-align:justify;text-justify:inter-word;hyphens:auto;-webkit-hyphens:auto}
@media screen and (max-width:900px){.rstrip{grid-template-columns:1fr 1fr}.rprose{columns:1}}
@media print{.reg{break-inside:auto}.reg .rmw,.rstrip{break-inside:avoid}.rstrip{grid-template-columns:120px 120px 180px 1fr}.rprose{columns:2}}
.exec{background:#fff;padding-top:34px}.exhd{display:flex;justify-content:space-between;align-items:center;font-size:10.5px;letter-spacing:.2em;font-weight:800;color:var(--mute);border-bottom:1px solid var(--rule);padding-bottom:12px;margin-bottom:26px}.exhd span:first-child{display:inline-flex;align-items:center;gap:8px;color:var(--navy)}
.extitle{font-family:var(--serif);font-size:38px;line-height:1.12;margin:8px 0 22px;max-width:980px}
.exprose p{font-family:var(--serif);font-size:18px;line-height:1.72;margin:0 0 16px;color:#1d2733;max-width:980px}.exprose p.dc:first-letter{float:left;font-size:66px;line-height:.82;padding:8px 12px 0 0;color:var(--navy);font-weight:700}.exprose p:first-child{font-size:19.5px}
.exfoot{display:grid;grid-template-columns:1fr 300px;gap:18px;margin-top:26px;padding-top:20px;border-top:2px solid var(--ink)}.exstats .kpis{grid-template-columns:repeat(5,1fr);margin:0}
.exrisk{background:var(--navy);color:#e6edf6;padding:16px 18px}.exrisk h4{color:var(--gold)}.exlv{display:flex;flex-direction:column;align-items:flex-start;gap:8px}.exrisk p{font-size:11.5px;line-height:1.5;color:#9fb2c8;margin:10px 0 0}.exrisk .mv.up{color:#ff8a80}.exrisk .mv.down{color:#7bd389}
.exdist{display:flex;height:10px;border-radius:5px;overflow:hidden;margin-top:14px}.exdist i{width:var(--w);background:var(--l);animation:barw 1.2s both}.exdk{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;margin-top:6px}
.toc2{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:20px}.toc2 span{font-size:10.5px;letter-spacing:.18em;text-transform:uppercase;font-weight:800;color:var(--mute);margin-right:6px}.toc2 a{font-size:12px;font-weight:600;color:var(--navy);text-decoration:none;border:1px solid var(--rule);border-radius:999px;padding:5px 11px}.toc2 a:hover{border-color:var(--gold)}
.yard{display:grid;grid-template-columns:repeat(7,1fr);margin:14px 0;border-radius:4px;overflow:hidden}.yard div{padding:10px 8px;text-align:center;background:linear-gradient(180deg,rgba(255,255,255,.0),rgba(255,255,255,.0)),hsl(calc(140 - var(--i) * 22) 55% calc(88% - var(--i) * 2%));animation:pop .5s both;animation-delay:calc(var(--i)*60ms)}.yard b{display:block;font-family:var(--serif);font-size:17px}.yard span{font-size:11px;font-weight:700;color:var(--ink2)}.yardt td:first-child{width:170px}.yp{width:90px;white-space:nowrap;font-weight:800;color:var(--navy)}
@media screen and (max-width:900px){.exfoot{grid-template-columns:1fr}.exstats .kpis{grid-template-columns:repeat(2,1fr)}.yard{grid-template-columns:repeat(4,1fr)}}
@media print{.exec{break-after:page;min-height:calc(277mm / .82);display:flex;flex-direction:column}.exec .exfoot{margin-top:auto}.exec .exprose p{font-size:16.5px}.exfoot{grid-template-columns:1fr 260px}.exstats .kpis{grid-template-columns:repeat(5,1fr)}.yard{grid-template-columns:repeat(7,1fr)}}
.plate{position:relative;height:100vh;min-height:780px;max-height:1500px;overflow:hidden;background:#060d17;color:#fff}
.pbg{position:absolute;inset:0;width:100%;height:100%}.pbg.port{display:none}.pgl{font-size:11px;fill:${GOLD};fill-opacity:.45;font-family:var(--sans);letter-spacing:.08em}
.pland{animation:fade 2.2s ease-out both}.pedge{stroke-dasharray:1;animation:drawl 3.2s cubic-bezier(.4,0,.2,1) both}
.ppulse{transform-box:fill-box;transform-origin:center;animation:ppulse 2.8s ease-out infinite}@keyframes ppulse{0%{transform:scale(1);opacity:.9}100%{transform:scale(5.5);opacity:0}}
.pin{position:relative;height:100%;display:flex;flex-direction:column;padding:64px 76px 46px}
.pbrand{display:flex;align-items:center;gap:16px;animation:fade 1.4s both}.pbrand b{display:block;font-family:var(--serif);font-size:30px;letter-spacing:.34em;font-weight:700;color:#fff;line-height:1}.pbrand span{display:block;font-size:11.5px;letter-spacing:.62em;color:${GOLD};font-weight:700;margin-top:7px}
.ptitle{margin-top:auto;margin-bottom:auto;max-width:640px;animation:rise 1.4s .3s cubic-bezier(.2,.8,.2,1) both}
.pkick{font-size:12.5px;letter-spacing:.34em;text-transform:uppercase;color:#9fb2c8;font-weight:700}
.ptitle h1{font-family:var(--serif);font-weight:600;font-size:clamp(44px,6.4vw,82px);line-height:1.02;margin:18px 0 10px;letter-spacing:-.015em;color:#fff;animation:none}
.pcountry{font-family:var(--serif);font-weight:700;font-style:italic;font-size:clamp(64px,10vw,138px);line-height:1;background:linear-gradient(100deg,#f7e3a1 0%,${GOLD} 45%,#a8841a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;letter-spacing:-.02em;padding-bottom:.08em}
.prule{display:block;width:120px;height:3px;background:${GOLD};margin-top:28px;animation:barw 1.6s .8s both}
.pmeta{display:grid;grid-template-columns:repeat(3,auto);justify-content:start;gap:0 54px;margin:0 0 30px;animation:fade 1.6s .9s both}.pmeta dt{font-size:10.5px;letter-spacing:.26em;text-transform:uppercase;color:${GOLD};font-weight:800;margin-bottom:8px}.pmeta dd{margin:0;font-family:var(--serif);font-size:21px;color:#fff}
.pfoot{display:flex;justify-content:space-between;border-top:1px solid rgba(201,162,39,.35);padding-top:14px;font-size:10.5px;letter-spacing:.22em;text-transform:uppercase;color:#8fa6c4;font-weight:600}
.cvbrand{display:inline-flex;align-items:center;gap:8px}
@media screen and (max-width:900px){.pin{padding:36px 26px 24px}.pmeta{grid-template-columns:1fr;gap:14px}.pfoot{flex-wrap:wrap;gap:6px}}
@media print{.plate{height:calc(277mm / .82);min-height:0;max-height:none;break-after:page}.ppulse{display:none}.pbg.land{display:none}.pbg.port{display:block}}
@media (max-aspect-ratio:1/1){.pbg.land{display:none}.pbg.port{display:block}}

.exs{margin-top:22px}.exs h3{font-family:var(--serif);font-size:22px;margin:0 0 10px}.exg{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
.exi{display:block;text-decoration:none;color:var(--ink);background:var(--paper);border:1px solid var(--rule);border-left:4px solid var(--navy);padding:12px 16px;transition:.15s}.exi:hover{border-left-color:var(--gold);background:#fff;box-shadow:0 6px 18px rgba(13,27,42,.08)}
.ext{font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:#b42318}.exi p{margin:6px 0 0;font-size:14px;line-height:1.55}
.hlframe{margin-bottom:22px;border:1px solid var(--rule);background:#fff}.hlmap{width:100%;height:auto;display:block;font-family:var(--sans)}
.ovw{background:#fff}.ovcols{columns:2;column-gap:36px}.ovcols p{font-family:var(--serif);font-size:16.5px;line-height:1.7;margin:0 0 14px;break-inside:avoid-column}.ovcols p.dc:first-letter{float:left;font-size:54px;line-height:.85;padding:6px 10px 0 0;color:var(--navy);font-weight:700}
.callouts{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:18px}.co{background:#fff;border:1px solid var(--rule);padding:16px 18px;border-bottom:4px solid #b42318}.co b{display:block;font-family:var(--serif);font-size:44px;line-height:1;color:#b42318;letter-spacing:-.02em}.co span{display:block;font-size:13.5px;color:var(--ink2);margin-top:8px;line-height:1.45;font-weight:600}
.yoy{font-size:13px;color:var(--ink2);margin:10px 0 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.art .abody,.art .ahl{grid-column:1}.art .refl{grid-column:2;grid-row:3/span 2}.ahl{background:#f1f4f8;border-left:4px solid #b42318;padding:12px 18px;margin-bottom:16px}.ahl ul{margin:6px 0 0;padding-left:18px}.ahl li{font-size:14px;line-height:1.5;margin:3px 0}
.fn a{color:#1d4ed8;text-decoration:none;font-weight:700;font-family:var(--sans);font-size:11px}.fns{grid-column:1/-1;margin:14px 0 0;padding:10px 0 0 20px;border-top:1px solid var(--rule);font-size:11.5px;color:var(--mute)}.fns li{margin:3px 0}.fns a{color:var(--ink2);text-decoration:none}.fns a:hover{text-decoration:underline}
.rgtop{display:grid;grid-template-columns:1.15fr 1fr;gap:16px;margin-bottom:16px}.rgtop .panel{margin:0}.riskmap{width:100%;height:auto;display:block;border-radius:4px;font-family:var(--sans)}
.tmx{font-size:12.5px}.tmx th{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);padding:6px 4px;text-align:center;font-weight:800}.tmx th:first-child,.tmx td:first-child{text-align:left;font-weight:700}.tmx td{padding:3px 4px;text-align:center;border-top:1px solid #eef1f5}
.tcell.none{background:#eef1f5;color:#a3adb9}.tcell small{font-size:10px;font-weight:600;opacity:.85;margin-left:4px}.tcell{display:inline-flex;align-items:center;justify-content:center;width:52px;height:28px;border-radius:4px;background:var(--l);color:#fff;font-weight:900;font-size:13px;animation:pop .5s cubic-bezier(.2,.9,.3,1.3) both;animation-delay:calc(var(--i)*40ms)}
.rst{font-size:13px!important;background:#f1f4f8;padding:8px 12px;border-left:3px solid var(--navy)}
.sub{margin:0 0 12px}.doms{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:10px}.dom{background:#fff;border:1px solid var(--rule);padding:16px 14px;text-align:center}
.dball{width:112px;height:112px;border-radius:50%;margin:0 auto 10px;background:radial-gradient(circle at 35% 30%,color-mix(in srgb,var(--d) 55%,#fff),var(--d) 70%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;box-shadow:0 10px 22px color-mix(in srgb,var(--d) 35%,transparent);color:#fff;font-weight:800;font-size:14px;animation:pop .7s cubic-bezier(.2,.9,.3,1.3) both;animation-delay:calc(var(--i)*90ms)}
.dball span{text-shadow:0 1px 2px rgba(0,0,0,.25)}.ar{font-size:15px}.dlv{display:block;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);margin-bottom:6px}.dom p{font-size:12.5px;line-height:1.5;margin:0;color:var(--ink2);text-align:left}
.dk{margin-bottom:22px}
.cal td,.cal th,.defs td{padding:8px 10px;border-top:1px solid #eef1f5;font-size:13px;text-align:left;vertical-align:top}.cal th{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute)}.defs td:first-child{width:110px}
.annex{background:#fff}.ax-h{margin-bottom:16px}.ax-h span{font-size:11px;letter-spacing:.22em;font-weight:800;color:var(--gold)}.ax-h h2{margin:4px 0 6px}
.log{font-size:12px}.log th{position:sticky;top:0;background:var(--navy);color:#fff;font-size:10px;letter-spacing:.12em;text-transform:uppercase;padding:8px;text-align:left}.log td{padding:7px 8px;border-top:1px solid #eef1f5;vertical-align:top;line-height:1.45}.log tr:nth-child(even) td{background:#fafbfc}.log td:first-child{white-space:nowrap;font-weight:700}
.lt{display:inline-block;border-left:4px solid var(--c);padding-left:6px;font-weight:600}.log .k{color:#b42318}.log a{color:#1d4ed8;font-weight:700;text-decoration:none;font-size:11px}
.meth2{font-size:13px;line-height:1.6;color:var(--ink2);margin:0}
@media screen and (max-width:900px){.exg,.callouts,.rgtop,.doms{grid-template-columns:1fr 1fr}.ovcols{columns:1}}
@media print{.exg{grid-template-columns:1fr 1fr}.callouts{grid-template-columns:repeat(4,1fr)}.rgtop{grid-template-columns:1.15fr 1fr}.doms{grid-template-columns:repeat(5,1fr)}.ovcols{columns:2}.log th{position:static}.log tr,.exi,.co,.dom{break-inside:avoid}.annex{break-before:page}}
`;

export const CSS = `
:root{--navy:${NAVY};--gold:${GOLD};--ink:${INK};--ink2:${INK2};--mute:${MUTE};--rule:${RULE};--paper:${PAPER};--sans:${SANS};--serif:${SERIF}}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#e9ebef;color:var(--ink);font-family:var(--sans);-webkit-font-smoothing:antialiased}
main{max-width:1180px;margin:0 auto;background:var(--paper);box-shadow:0 10px 50px rgba(13,27,42,.12)}
.cover{background:radial-gradient(1200px 500px at 85% -10%,#1d3557 0%,transparent 60%),linear-gradient(160deg,#0b1726,#0d1b2a 55%,#13263c);color:#fff;padding:26px 56px 0;position:relative;overflow:hidden}
.cover:after{content:"";position:absolute;inset:auto 0 0 0;height:3px;background:linear-gradient(90deg,var(--gold),#f3d77a,var(--gold))}
.cvtop{display:flex;justify-content:space-between;font-size:10.5px;letter-spacing:.22em;font-weight:700;color:#c9a227;border-bottom:1px solid rgba(201,162,39,.35);padding-bottom:12px}
.cvmain{display:grid;grid-template-columns:1fr 260px;gap:40px;padding:44px 0 34px;align-items:end}
.cvk{font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#9fb2c8;font-weight:700}
h1{font-family:var(--serif);font-weight:700;font-size:46px;line-height:1.08;margin:14px 0 14px;letter-spacing:-.01em;animation:rise 1s cubic-bezier(.2,.8,.2,1) both}
.cvd{color:#c9d6e8;font-size:14px;margin:0}
.cvr{border-left:1px solid rgba(255,255,255,.15);padding-left:26px;display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.cvlab{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#9fb2c8;font-weight:700}.cvnote{font-size:11.5px;color:#8fa6c4;line-height:1.45}
.toc{display:flex;gap:4px;flex-wrap:wrap;padding:0 0 18px}.toc a{color:#dfe7f1;text-decoration:none;font-size:12px;font-weight:600;padding:7px 12px;border:1px solid rgba(255,255,255,.14);border-radius:999px;transition:.15s}.toc a:hover{background:rgba(201,162,39,.18);border-color:var(--gold)}
.lvl{display:inline-block;background:var(--l);color:#fff;font-weight:800;font-size:11px;letter-spacing:.08em;text-transform:uppercase;padding:4px 10px;border-radius:3px}.lvl.big{font-size:22px;padding:8px 18px;letter-spacing:.06em;box-shadow:0 0 0 4px color-mix(in srgb,var(--l) 30%,transparent);animation:pulse 2.6s ease-in-out infinite}
.mv{font-size:12px;font-weight:700}.mv.up{color:#ff8a80}.mv.down{color:#7bd389}.mv.eq{color:#9fb2c8}.reg .mv.up{color:#b42318}.reg .mv.down{color:#2e7d4f}.reg .mv.eq{color:var(--mute)}
.sec{padding:44px 56px 30px;border-bottom:1px solid var(--rule)}
.op{display:flex;gap:22px;align-items:flex-start;margin-bottom:26px}.op .no{font-family:var(--serif);font-size:58px;line-height:.9;color:var(--gold);font-weight:400}
.kick{font-size:11px;letter-spacing:.2em;text-transform:uppercase;font-weight:800;color:var(--mute)}h2{font-family:var(--serif);font-size:34px;margin:6px 0 8px;line-height:1.1}.lead{color:var(--ink2);max-width:820px;margin:0;font-size:15px;line-height:1.6}
.bl{background:#fff}.bluf{border-left:5px solid var(--navy);background:linear-gradient(90deg,#f1f4f8,#fff);padding:18px 24px;margin-bottom:26px}.bluf p{font-family:var(--serif);font-size:20px;line-height:1.55;margin:8px 0 0}
.tag{font-size:10.5px;letter-spacing:.22em;font-weight:800;color:var(--navy)}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:28px}.kpi{background:var(--paper);border:1px solid var(--rule);border-top:3px solid var(--navy);padding:14px 16px}
.kl{font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);font-weight:700}.kpi b{display:block;font-family:var(--serif);font-size:40px;line-height:1.1;margin:6px 0 2px}
.kd{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.dl{font-size:11.5px;font-weight:800;padding:2px 7px;border-radius:3px}.dbad{background:#fde8e6;color:#b42318}.dgood{background:#e5f3ea;color:#2e7d4f}.dz{background:#eef1f5;color:var(--mute)}.dv{font-size:11px;color:var(--mute)}
.kb{position:relative;height:6px;background:#e6e9ee;border-radius:3px;margin-top:10px;overflow:hidden}.kb i,.kb s{position:absolute;left:0;top:0;height:100%;border-radius:3px}.kb i{width:var(--w);background:var(--navy);animation:barw 1.2s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*90ms)}.kb s{width:var(--w);border-right:2px solid var(--gold);background:none}
.kj{border:1px solid var(--rule);background:#fff;padding:20px 26px}.kj h3{font-family:var(--serif);font-size:22px;margin:0 0 6px}.kj ol{margin:0;padding:0;list-style:none;counter-reset:k}.kj li{counter-increment:k;display:grid;grid-template-columns:40px 1fr auto;gap:14px;align-items:start;padding:14px 0;border-top:1px solid var(--rule)}.kj li:before{content:counter(k);font-family:var(--serif);font-size:28px;color:var(--gold);line-height:1}
.kj li p{margin:0;font-size:15.5px;line-height:1.6}.cf{font-size:10.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--c);border:1.5px solid var(--c);padding:3px 8px;border-radius:999px;white-space:nowrap}
.est{display:flex;gap:14px;align-items:center;margin-top:12px;font-size:10.5px;color:var(--mute);letter-spacing:.08em;text-transform:uppercase;font-weight:700}.scale{flex:1;display:grid;grid-template-columns:repeat(7,1fr);background:linear-gradient(90deg,#e5f3ea,#fff6dc,#fde8e6);border-radius:3px}.scale i{font-style:normal;text-align:center;padding:5px 2px;font-size:9.5px;text-transform:none;letter-spacing:0;color:var(--ink2)}
.mapframe{border-radius:4px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.35);margin-bottom:22px}
.inclist{columns:2;column-gap:26px}.inc{break-inside:avoid;display:grid;grid-template-columns:30px 1fr;gap:10px;padding:10px 0;border-top:1px solid var(--rule)}.inc .n{width:26px;height:26px;border-radius:50%;background:var(--navy);color:#fff;font-weight:800;font-size:12px;display:grid;place-items:center;box-shadow:inset 0 0 0 2px var(--c)}
.im{font-size:11.5px;color:var(--mute);font-weight:600}.im b{color:#b42318}.im .ab{color:#7c3aed}.im .aid{color:#009edb}.inc p{margin:4px 0;font-size:13.5px;line-height:1.55}.inc a,.rinc a{font-size:11.5px;color:#1d4ed8;font-weight:700;text-decoration:none}
.panel{background:#fff;border:1px solid var(--rule);padding:18px 20px;margin-bottom:16px}.panel.wide{margin-bottom:18px}h4{font-size:10.5px;letter-spacing:.18em;color:var(--mute);margin:0 0 10px;font-weight:800}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}.grid2 .panel{margin:0}
.chart{width:100%;height:auto;display:block;font-family:var(--sans)}.ax{font-size:11px;fill:var(--mute)}.axh{font-size:10px;letter-spacing:.14em;font-weight:800;fill:var(--mute)}.lbl{font-size:12.5px;fill:var(--ink);font-weight:600}.val{font-size:13px;font-weight:800;fill:var(--ink)}.inbar{font-size:11px;font-weight:800;fill:#fff}.ann{font-size:12px;font-weight:800;fill:#8a6d00}.ringv{font-family:var(--serif);font-size:22px;font-weight:700;fill:var(--ink)}.calv{font-family:var(--serif);font-size:18px;font-weight:700}
.changes{background:var(--navy);color:#e6edf6;padding:18px 24px;margin-bottom:16px}.changes h4{color:var(--gold)}.changes ul{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:8px 28px}.changes li{font-size:13.5px;line-height:1.5;padding-left:18px;position:relative}.changes li:before{content:"◆";position:absolute;left:0;color:var(--gold);font-size:10px;top:3px}
.tactics .tac{display:grid;grid-template-columns:150px 1fr 34px 70px;gap:10px;align-items:center;padding:5px 0;font-size:12.5px}.tac span{font-weight:600}.tac i{height:10px;border-radius:5px;background:linear-gradient(90deg,var(--navy),#3b5b82);width:var(--w);animation:barw 1s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i)*80ms)}.tac b{text-align:right}.tac em{font-style:normal;color:var(--mute);font-size:11px}
.ctx{background:#fff}.art{display:grid;grid-template-columns:1fr 300px;gap:0 36px;padding:26px 0 30px;border-top:2px solid var(--ink)}.art:first-of-type{border-top:0}
.ahd{grid-column:1/-1;display:flex;gap:12px;align-items:center}.akick{font-size:11px;letter-spacing:.2em;text-transform:uppercase;font-weight:800;color:#b42318}
.art h3{grid-column:1/-1;font-family:var(--serif);font-size:30px;line-height:1.15;margin:8px 0 16px;max-width:900px}
.abody p{font-family:var(--serif);font-size:17px;line-height:1.7;margin:0 0 14px;color:#1d2733}.abody p.dc:first-letter{float:left;font-size:58px;line-height:.85;padding:6px 10px 0 0;color:var(--navy);font-weight:700}
.refl{background:var(--navy);color:#e6edf6;padding:20px 22px;align-self:start;position:sticky;top:12px;border-top:4px solid var(--gold)}.refl .tag{color:var(--gold)}.refl ul{margin:12px 0 0;padding:0;list-style:none}.refl li{font-size:14px;line-height:1.55;padding:10px 0 10px 22px;border-top:1px solid rgba(255,255,255,.12);position:relative}.refl li:before{content:"▸";position:absolute;left:0;color:var(--gold)}
table{border-collapse:collapse;width:100%}.mx th{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);font-weight:800;padding:8px 6px;text-align:center}.mx th:first-child{text-align:left}.mx th.now{color:var(--navy);border-bottom:2px solid var(--gold)}
.mx td{padding:4px 6px;text-align:center;border-top:1px solid #eef1f5}.mx td:first-child{text-align:left;font-weight:700;font-size:13px}.cell{display:inline-flex;align-items:center;gap:5px;justify-content:center;min-width:64px;padding:6px 8px;border-radius:4px;background:var(--l);color:#fff;font-weight:800;font-size:12px;animation:pop .5s cubic-bezier(.2,.9,.3,1.3) both;animation-delay:calc(var(--i)*40ms)}.cell small{font-weight:600;opacity:.85}
.tup{color:#b42318;font-size:12px}.tdn{color:#2e7d4f;font-size:12px}.teq{color:var(--mute);font-size:12px}.mxk{display:flex;gap:16px;margin-top:12px;font-size:11.5px;color:var(--mute)}.mxk i{display:inline-block;width:12px;height:12px;border-radius:2px;background:var(--l);margin-right:6px;vertical-align:-2px}
.reg{display:grid;grid-template-columns:520px 1fr;gap:0 28px;background:#fff;border:1px solid var(--rule);margin-bottom:18px;padding:18px}.rmw{align-self:start}.rmap{width:100%;height:auto;display:block;border-radius:6px;font-family:var(--sans)}
.rhd{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.rhd h3{font-family:var(--serif);font-size:26px;margin:0 6px 0 0}.rhl{font-family:var(--serif);font-size:17px;font-style:italic;color:var(--ink2);margin:8px 0 12px}
.rnum{display:grid;grid-template-columns:1fr 1fr 1.3fr;gap:10px;margin:8px 0 12px}.rnum>div{background:var(--paper);padding:10px 12px;border:1px solid var(--rule)}.rnum b{font-family:var(--serif);font-size:28px;display:block;line-height:1.1}.rnum span{font-size:11px;color:var(--mute);display:block}.spark{width:100%;height:38px}
.rcat{display:flex;height:9px;border-radius:5px;overflow:hidden;margin:4px 0 6px}.rcat i{width:var(--w);background:var(--c);animation:barw 1s both}.rcl{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11.5px;color:var(--ink2);margin-bottom:8px}.rcl i{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--c);margin-right:5px}
.rtx p{font-size:14.5px;line-height:1.62;margin:6px 0}.rol{background:#fff8e6;border-left:3px solid var(--gold);padding:8px 12px}.rpl{font-size:12px!important;color:var(--mute)}
.rinc{grid-column:1/-1;margin-top:12px;border-top:1px solid var(--rule);padding-top:8px}.rinc summary{cursor:pointer;font-size:12.5px;font-weight:700;color:var(--navy)}.rinc p{font-size:13px;line-height:1.55;margin:6px 0}
.oth td,.oth th{padding:7px 8px;border-top:1px solid #eef1f5;font-size:13px;text-align:left}.oth th{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute)}
.outl{background:#fff;border:1px solid var(--rule);border-left:5px solid var(--gold);padding:18px 24px;margin-bottom:16px}.outl p{font-family:var(--serif);font-size:18px;line-height:1.65;margin:0}
.ind ul{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:10px}.ind li{background:#fff;border:1px solid var(--rule);padding:12px 14px 12px 40px;position:relative;font-size:14px;line-height:1.5}.ind li:before{content:"";position:absolute;left:14px;top:15px;width:13px;height:13px;border:2px solid var(--navy);border-radius:2px}
.closing{background:var(--navy);color:#c9d6e8;border:0}.made{font-family:var(--serif);font-style:italic;font-size:18px;color:#fff;margin:0 0 10px}.meth{font-size:12.5px;line-height:1.6;margin:0 0 8px}.brand{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--gold);margin:0;font-weight:700}
.none{color:var(--mute);font-style:italic}
@keyframes rise{from{transform:translateY(18px);opacity:0}}@keyframes barw{from{width:0}}@keyframes pop{from{transform:scale(.6);opacity:0}}@keyframes fade{from{opacity:0}}@keyframes drawl{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes ringf{from{stroke-dasharray:0 var(--c)}}@keyframes growy{from{transform:scaleY(0)}}@keyframes pulse{50%{box-shadow:0 0 0 9px color-mix(in srgb,var(--l) 12%,transparent)}}
.rv{animation:rise .8s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*80ms)}.draw{stroke-dasharray:1;animation:drawl 1.8s ease-out both}.fadein{animation:fade 1.4s ease-out both}.pop{transform-box:fill-box;transform-origin:center;animation:pop .55s cubic-bezier(.2,.9,.3,1.3) both;animation-delay:calc(var(--i,0)*35ms + .3s)}
.barx{transform-box:fill-box;transform-origin:left;animation:pop .9s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*90ms)}.ring{animation:ringf 1.6s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*150ms)}.grow{transform-box:fill-box;transform-origin:bottom;animation:growy .8s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*40ms + .4s)}
@media print{*,*::before,*::after{animation:none!important;transition:none!important}}
@supports (animation-timeline: view()){.rv,.pop,.barx,.ring,.grow,.draw,.fadein,.cell,.kb i,.tac i{animation-timeline:view();animation-range:entry 0% cover 30%;animation-delay:0s}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
@media screen and (max-width:900px){.cvmain,.art,.reg,.grid2{grid-template-columns:1fr}.kpis{grid-template-columns:repeat(2,1fr)}.inclist{columns:1}.changes ul,.ind ul{grid-template-columns:1fr}.sec,.cover{padding-left:20px;padding-right:20px}h1{font-size:32px}.refl{position:static;margin-top:12px}}
@page{size:A4;margin:10mm}
@media print{body{background:#fff}main{box-shadow:none;max-width:none}*{animation:none!important;transition:none!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.toc{display:none}.sec{padding:22px 8px;break-inside:auto}.op,.panel,.reg,.art,.kj,.bluf,.inc,.ind li,.mapframe{break-inside:avoid}.rinc details{display:none}.refl{position:static}.cover{break-after:avoid}.reg{grid-template-columns:300px 1fr}h1{font-size:34px}.art{grid-template-columns:1fr 240px}html{zoom:.82}.kpis{grid-template-columns:repeat(5,1fr)}.grid2{grid-template-columns:1fr 1fr}.inclist{columns:2}.changes ul,.ind ul{grid-template-columns:1fr 1fr}.cvmain{grid-template-columns:1fr 220px}.op,h3,h4{break-after:avoid}.sec,.cover{padding-left:14px;padding-right:14px}}
`;
