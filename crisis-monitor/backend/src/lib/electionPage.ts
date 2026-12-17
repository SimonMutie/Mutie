import { attr, collapsedSection, headingParts, SECFOLD_CSS, withEditing } from "./editMode";
import { riskSectionHtml, RISKCSS } from "./electionRiskPage";
import { CUSTOM_CSS, customSectionHtml, floated } from "./customSections";
import { basemapSvg, mercatorFrame } from "./basemap";
import { PROVINCES } from "./conflictZones";
import { afrilensMark, coverPlateOf, CSS, CSS2, esc, f, GOLD, longDay, NAVY, ringPath, shortDay, span, wrapWords } from "./reportPage";
import { ACTORS, countyLevel, EL_CATEGORIES, EL_LEVELS, EL_STYLE, KE_COUNTIES, measure, normaliseElection, TARGETS, type ElArticle, type ElEvent, type ElectionContent, type ElLevel, type Figure, type Milestone } from "./electionReport";

/**
 * The election analysis page (lib/electionReport.ts): the cover plate, the executive summary, the electoral timeline,
 * political violence and incitement (county map with hover cards, statistics, analysis), hotspot counties, the
 * analyst's write-ups word for word with their infographics, the period's key developments, the outlook, the
 * incident log and the method. Same design system, animation, editing and print to PDF as the weekly analysis.
 */

const LV: Record<ElLevel, string> = { Critical: "#b42318", High: "#e2611b", Elevated: "#d99a0b", Moderate: "#6b9e3c", Low: "#3f8f5f" };
const PHASE: Record<Milestone["phase"], string> = { Preparation: "#5b7a99", Primaries: "#8a3ffc", Nominations: "#c9a227", Campaign: "#e2611b", Polling: "#b42318", "Results and disputes": "#0d9488" };
const DAY = 86_400_000;
const t = (d: string) => Date.parse(`${d}T12:00:00Z`);
const daysBetween = (a: string, b: string) => Math.round((t(b) - t(a)) / DAY);
const n0 = (n: number) => n.toLocaleString("en-GB");

/** A hover card in an SVG, shown while its marker is hovered or focused (CSS only). */
function card(mapId: string, pid: string, x: number, y: number, W: number, H: number, color: string, kicker: string, title: string, body: string, link?: string) {
  const tl = wrapWords(title, 46), bl = wrapWords(body, 56, 9);
  const cw = 360, ch = 40 + tl.length * 16 + bl.length * 14 + (link ? 18 : 0);
  const bx = x + 16 + cw > W ? x - 16 - cw : x + 16;
  const by = Math.max(4, Math.min(H - ch - 4, y - ch / 2));
  return {
    svg:
      `<g class="rmcard" id="${pid}c"><rect x="${f(bx)}" y="${f(by)}" width="${cw}" height="${f(ch)}" rx="8" fill="#0a1424" fill-opacity=".97" stroke="${color}"/><rect x="${f(bx)}" y="${f(by)}" width="5" height="${f(ch)}" rx="2" fill="${color}"/>` +
      `<text x="${f(bx + 14)}" y="${f(by + 17)}" font-size="9.5" font-weight="800" letter-spacing="1.4" fill="${color}">${esc(kicker.toUpperCase())}</text>` +
      tl.map((l, k) => `<text x="${f(bx + 14)}" y="${f(by + 35 + k * 16)}" font-size="12.5" font-weight="700" fill="#fff">${esc(l)}</text>`).join("") +
      bl.map((l, k) => `<text x="${f(bx + 14)}" y="${f(by + 38 + tl.length * 16 + k * 14)}" font-size="10.8" fill="#c9d6e8">${esc(l)}</text>`).join("") +
      (link ? `<text x="${f(bx + 14)}" y="${f(by + ch - 9)}" font-size="10" font-weight="700" fill="#f3d77a">Click for the source ↗</text>` : "") +
      `</g>`,
    css: `.${mapId}:has(#${pid}:hover) #${pid}c,.${mapId}:has(#${pid}:focus) #${pid}c`,
  };
}
const hoverStyle = (css: string[]) => `<style>.rmcard{opacity:0;pointer-events:none;transition:opacity .12s}.rmhv{cursor:pointer;outline:none}${css.length ? `${css.join(",")}{opacity:1}` : ""}@media print{.rmcard{display:none}}</style>`;

// ── The electoral timeline ───────────────────────────────────────────────

function timelineSvg(ms: Milestone[], today: string, poll: string): string {
  const W = 1100, H = 430, axisY = 282, x0 = 30, x1 = W - 30;
  const start = "2026-08-01", end = "2027-09-30";
  const X = (d: string) => x0 + ((t(d) - t(start)) / (t(end) - t(start))) * (x1 - x0);
  const id = "tl";
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="eltl ${id}" role="img" aria-label="The electoral timeline">`];
  o.push(`<defs><linearGradient id="tlg" x1="0" x2="1"><stop offset="0" stop-color="#0d1b2a"/><stop offset="1" stop-color="#14243b"/></linearGradient><filter id="tls" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-color="#000" flood-opacity=".5"/></filter></defs>`);
  o.push(`<rect width="${W}" height="${H}" rx="10" fill="url(#tlg)"/>`);
  // Phases as bands along the axis.
  const phases: [Milestone["phase"], string, string][] = [
    ["Preparation", start, "2027-03-16"],
    ["Primaries", "2027-03-16", "2027-05-09"],
    ["Nominations", "2027-05-09", "2027-06-11"],
    ["Campaign", "2027-06-11", "2027-08-09"],
    ["Polling", "2027-08-09", "2027-08-12"],
    ["Results and disputes", "2027-08-12", end],
  ];
  for (const [p, a, b] of phases) {
    o.push(`<rect x="${f(X(a))}" y="${axisY - 7}" width="${f(X(b) - X(a))}" height="14" fill="${PHASE[p]}" fill-opacity=".9" class="grow"/>`);
    const name = p === "Results and disputes" ? "RESULTS" : p.toUpperCase();
    if (X(b) - X(a) > name.length * 8) o.push(`<text x="${f((X(a) + X(b)) / 2)}" y="${axisY + 4}" text-anchor="middle" font-size="9.5" font-weight="800" letter-spacing="1.6" fill="#0d1b2a">${esc(name)}</text>`);
  }
  // Months.
  for (let d = new Date(Date.UTC(2026, 7, 1)); d <= new Date(Date.UTC(2027, 8, 1)); d.setUTCMonth(d.getUTCMonth() + 1)) {
    const iso = d.toISOString().slice(0, 10), x = X(iso);
    o.push(`<line x1="${f(x)}" x2="${f(x)}" y1="${axisY + 9}" y2="${axisY + 16}" stroke="#5f7894"/><text x="${f(x + 3)}" y="${axisY + 28}" font-size="10" fill="#8ea3bb">${esc(d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }))}${d.getUTCMonth() === 0 ? ` ${d.getUTCFullYear()}` : ""}</text>`);
  }
  // Ranges (programmes) under the axis.
  const ranges = ms.filter((m) => m.end);
  ranges.forEach((m, i) => {
    const y = axisY + 46 + i * 22, a = X(m.date), b = X(m.end! > end ? end : m.end!);
    const pid = `${id}r${i}`;
    o.push(`<g id="${pid}" class="rmhv" tabindex="0"><rect x="${f(a)}" y="${y}" width="${f(b - a)}" height="12" rx="6" fill="${PHASE[m.phase]}" fill-opacity=".28" stroke="${PHASE[m.phase]}" stroke-opacity=".8"/><text x="${f(a + 8)}" y="${y + 9.5}" font-size="9.5" font-weight="700" fill="#dfe7f1">${esc(m.label)}</text></g>`);
  });
  // Points above the axis, in lanes so no label covers another.
  // The deadlines after polling day sit days apart: one label lists them, each keeps its own dot and card.
  const after = ms.filter((m) => !m.end && m.phase === "Results and disputes" && t(m.date) <= t(end));
  const pts = ms.filter((m) => !m.end && m.phase !== "Results and disputes" && t(m.date) <= t(end));
  // Each lane holds labels that do not overlap; a label near the right edge reads leftwards from its stem.
  const lanes: [number, number][][] = [[], [], [], [], []];
  const cards: string[] = [], css: string[] = [];
  pts.forEach((m, i) => {
    const x = X(m.date), w = Math.max(80, Math.min(170, m.label.length * 5.6)) + 12;
    const right = x + w > W - 16;
    const span: [number, number] = right ? [x - w, x + 6] : [x - 6, x + w];
    let lane = lanes.findIndex((l) => l.every(([a, b]) => span[1] < a || span[0] > b));
    if (lane < 0) lane = lanes.map((l) => l.length).indexOf(Math.min(...lanes.map((l) => l.length)));
    lanes[lane].push(span);
    const y = axisY - 30 - lane * 44;
    const tx = right ? x - 4 : x + 4, anchor = right ? ' text-anchor="end"' : "";
    const past = m.date <= today, col = m.key ? GOLD : PHASE[m.phase];
    const pid = `${id}p${i}`;
    const lab = wrapWords(m.label, Math.round(w / 5.6), 2);
    o.push(
      `<g id="${pid}" class="rmhv pop" style="--i:${i}" tabindex="0"><line x1="${f(x)}" x2="${f(x)}" y1="${y + 4}" y2="${axisY - 8}" stroke="${col}" stroke-opacity=".6" stroke-dasharray="${past ? "0" : "3 3"}"/>` +
        `<circle cx="${f(x)}" cy="${axisY - 8}" r="${m.key ? 6 : 4.5}" fill="${past ? col : "#0d1b2a"}" stroke="${col}" stroke-width="2" filter="url(#tls)"/>` +
        `<text x="${f(tx)}" y="${y - 12}"${anchor} font-size="9" font-weight="800" letter-spacing="1" fill="${col}">${esc(m.when.replace(/ 20\d\d$/, "").toUpperCase())}</text>` +
        lab.map((l, k) => `<text x="${f(tx)}" y="${y + k * 12}"${anchor} font-size="${m.key ? 11 : 10.2}" font-weight="${m.key ? 800 : 600}" fill="${past ? "#9fb2c8" : "#fff"}">${esc(l)}</text>`).join("") +
        `</g>`
    );
    const cd = card(id, pid, x, y, W, H, col, `${m.when} · ${m.phase}`, m.label, `${m.detail} Source: ${m.source}.`);
    cards.push(cd.svg);
    css.push(cd.css);
  });
  if (after.length) {
    const xs = after.map((m) => X(m.date));
    const lx = W - 24, ly = axisY - 200;
    o.push(`<g style="pointer-events:none"><text x="${lx}" y="${ly}" text-anchor="end" font-size="9" font-weight="800" letter-spacing="1" fill="${PHASE["Results and disputes"]}">RESULTS AND DISPUTES</text>${after.map((m, k) => `<text x="${lx}" y="${ly + 14 + k * 13}" text-anchor="end" font-size="10" font-weight="600" fill="#fff">${esc(`${m.when.replace(/ 2027$/, "")}: ${m.label.replace(/^Presidential (\w)/, (_, c) => c.toLowerCase())}`)}</text>`).join("")}<line x1="${f(Math.min(...xs))}" x2="${f(Math.max(...xs))}" y1="${ly + 14 + after.length * 13}" y2="${ly + 14 + after.length * 13}" stroke="${PHASE["Results and disputes"]}" stroke-opacity=".6"/>${xs.map((x) => `<line x1="${f(x)}" x2="${f(x)}" y1="${ly + 14 + after.length * 13}" y2="${axisY - 8}" stroke="${PHASE["Results and disputes"]}" stroke-opacity=".6" stroke-dasharray="3 3"/>`).join("")}</g>`);
    after.forEach((m, k) => {
      const pid = `${id}a${k}`;
      o.push(`<g id="${pid}" class="rmhv" tabindex="0"><circle cx="${f(xs[k])}" cy="${axisY - 8}" r="4.5" fill="#0d1b2a" stroke="${PHASE[m.phase]}" stroke-width="2"/></g>`);
      const cd = card(id, pid, xs[k], axisY - 60, W, H, PHASE[m.phase], `${m.when} · ${m.phase}`, m.label, `${m.detail} Source: ${m.source}.`);
      cards.push(cd.svg);
      css.push(cd.css);
    });
  }
  // Today.
  const tx = X(today);
  o.push(`<line x1="${f(tx)}" x2="${f(tx)}" y1="26" y2="${H - 16}" stroke="${GOLD}" stroke-width="1.5" stroke-dasharray="5 4"/><rect x="${f(tx - 32)}" y="12" width="64" height="18" rx="9" fill="${GOLD}"/><text x="${f(tx)}" y="25" text-anchor="middle" font-size="10" font-weight="800" letter-spacing="1.4" fill="#0d1b2a">TODAY</text>`);
  // Polling day flag.
  const px = X(poll);
  o.push(`<g><circle cx="${f(px)}" cy="${axisY}" r="15" fill="none" stroke="#fff" stroke-width="1.5" class="ppulse"/></g>`);
  ranges.forEach((m, i) => {
    const cd = card(id, `${id}r${i}`, X(m.date) + 40, axisY + 46 + i * 22, W, H, PHASE[m.phase], `${m.when}`, m.label, `${m.detail} Source: ${m.source}.`);
    cards.push(cd.svg);
    css.push(cd.css);
  });
  o.push(cards.join(""), hoverStyle(css), `</svg>`);
  return o.join("");
}

// ── Maps ─────────────────────────────────────────────────────────────────

const ramp = (v: number, max: number) => {
  if (!v) return "#eef1f4";
  const k = Math.min(1, Math.sqrt(v / Math.max(1, max)));
  const a = [253, 224, 196], b = [180, 35, 24];
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(",")})`;
};

/** Where each incident is drawn: its own coordinates, else its county's centre, spread so none covers another. */
function placeEvents(events: ElEvent[], px: (lon: number, lat: number) => [number, number], minGap: number) {
  const placed: [number, number][] = [];
  return events.map((e) => {
    const c = e.countyCode ? KE_COUNTIES.find((k) => k.code === e.countyCode) : null;
    if (e.lat == null && !c) return null;
    let [x, y] = e.lat != null && e.lon != null ? px(e.lon, e.lat) : px(c!.c[0], c!.c[1]);
    const [x0, y0] = [x, y];
    for (let k = 1; k < 60 && placed.some(([a, b]) => Math.hypot(a - x, b - y) < minGap); k++) [x, y] = [x0 + (minGap * 0.55) * Math.sqrt(k) * Math.cos(k * 2.4), y0 + (minGap * 0.55) * Math.sqrt(k) * Math.sin(k * 2.4)];
    placed.push([x, y]);
    return [x, y] as [number, number];
  });
}

function countyMapSvg(c: Pick<ElectionContent, "events" | "stats">, tileBase?: string, editable = false, layers = false, days = 60): string {
  const W = 760, H = 860;
  const fr = mercatorFrame(33.8, -4.8, 42.0, 5.1, { x: 10, y: 10, w: W - 20, h: H - 20 });
  const id = "elmap";
  const max = Math.max(1, ...c.stats.byCounty.map((x) => x.n));
  const by = new Map(c.stats.byCounty.map((x) => [x.code, x]));
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="elmap ${id}" role="img" aria-label="Incidents by county">`];
  o.push(`<defs><filter id="${id}s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.4" flood-color="#0d1b2a" flood-opacity=".45"/></filter></defs><rect width="${W}" height="${H}" fill="#e8edf2" rx="6"/>`);
  const base = basemapSvg(fr, tileBase, "dataviz");
  o.push(base);
  const v = fr.view;
  for (const p of PROVINCES.filter((p) => p.country !== "KE" && !(p.bbox[2] < v.w || p.bbox[0] > v.e || p.bbox[3] < v.s || p.bbox[1] > v.n))) o.push(`<path d="${ringPath(fr, p.rings)}" fill="#c9d2dc" fill-opacity="${base ? 0.55 : 1}" stroke="#aab6c3" stroke-width=".6" fill-rule="evenodd"/>`);
  // Layers: the counties shaded by their incidents; on the dashboard also the hotspot layer (each county's risk level)
  // and a switch for each (CSS only, so it works in the published page too).
  const tip = (k: (typeof KE_COUNTIES)[number], extra = "") => {
    const s = by.get(k.code);
    return `<title>${esc(`${k.name}: ${s?.n ?? 0} incident${s?.n === 1 ? "" : "s"}${s?.deaths ? `, ${s.deaths} dead` : ""}${extra}`)}</title>`;
  };
  if (layers) o.push(`<g>${KE_COUNTIES.map((k) => `<path d="${ringPath(fr, k.rings)}" fill="#fbfcfd" fill-opacity="${base ? 0.88 : 1}" stroke="#aab7c5" stroke-width=".8" fill-rule="evenodd"/>`).join("")}</g>`);
  o.push(`<g class="lyr-shade">${KE_COUNTIES.map((k) => {
    const s = by.get(k.code);
    if (layers && !s) return "";
    return `<path d="${ringPath(fr, k.rings)}" fill="${s ? ramp(s.n, max) : "#fbfcfd"}" fill-opacity="${base ? 0.88 : 1}" stroke="#aab7c5" stroke-width=".8" fill-rule="evenodd">${tip(k)}</path>`;
  }).join("")}</g>`);
  if (layers)
    o.push(`<g class="lyr-risk">${c.stats.byCounty.map((x) => {
      const k = KE_COUNTIES.find((y) => y.code === x.code);
      if (!k) return "";
      const lv = countyLevel(c.events.filter((e) => e.countyCode === x.code), days);
      return `<path d="${ringPath(fr, k.rings)}" fill="${LV[lv]}" fill-opacity=".72" stroke="#fff" stroke-width="1.2" fill-rule="evenodd">${tip(k, ` · hotspot level ${lv}`)}</path>`;
    }).join("")}</g>`);
  o.push(`<path d="${KE_COUNTIES.map((k) => ringPath(fr, k.rings)).join("")}" fill="none" stroke="${NAVY}" stroke-width="1.8" stroke-opacity=".75"/>`);
  // Labels: the busiest counties.
  for (const s of c.stats.byCounty.slice(0, 9)) {
    const k = KE_COUNTIES.find((x) => x.code === s.code);
    if (!k) continue;
    const [x, y] = fr.px(k.c[0], k.c[1]);
    o.push(`<text x="${f(x)}" y="${f(y - 14)}" text-anchor="middle" font-size="11" font-weight="800" fill="${NAVY}" style="paint-order:stroke;stroke:#fff;stroke-width:3.5px;pointer-events:none">${esc(s.name)} · ${s.n}</text>`);
  }
  const pos = placeEvents(c.events, fr.px, 11);
  const cards: string[] = [], css: string[] = [];
  o.push(`<g class="lyr-dots">`);
  c.events.forEach((e, i) => {
    const p = pos[i];
    if (!p) return;
    const [x, y] = p, col = EL_STYLE[e.category].color, r = 4.5 + e.severity * 1.3 + Math.min(6, e.deaths);
    const pid = `${id}p${i}`;
    let dot = `<g id="${pid}" class="rmhv pop" style="--i:${Math.min(i, 60)}" tabindex="0"${editable ? ` data-ev="${esc(e.id)}"` : ""}><circle cx="${f(x)}" cy="${f(y)}" r="${f(r + 6)}" fill="transparent"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${col}" stroke="#fff" stroke-width="1.6" filter="url(#${id}s)"/>${e.deaths ? `<text x="${f(x)}" y="${f(y + 3.5)}" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">${e.deaths}</text>` : ""}</g>`;
    const src = e.sources[0]?.url;
    if (src && !editable) dot = `<a href="${esc(src)}" target="_blank" rel="noopener">${dot}</a>`;
    o.push(dot);
    const toll = [e.deaths ? `${e.deaths} dead` : "", e.injured ? `${e.injured} injured` : ""].filter(Boolean).join(", ");
    const cd = card(id, pid, x, y, W, H, col, `${shortDay(e.day)} · ${EL_STYLE[e.category].short}${e.county ? ` · ${e.county}` : ""}`, e.title, `${e.summary}${toll ? ` (${toll}.)` : ""} ${e.actor} → ${e.target}.${e.precise ? "" : " Placed at the county."}`, src);
    cards.push(cd.svg);
    css.push(cd.css);
  });
  o.push(`</g>`);
  // Legend.
  const cats = c.stats.byCategory;
  const lh = 30 + cats.length * 17 + 46 + (layers ? 48 : 0);
  o.push(`<g transform="translate(14,${H - lh - 14})"><rect width="224" height="${lh}" rx="6" fill="#fff" fill-opacity=".94" stroke="#d9dee5"/><text x="12" y="20" font-size="9.5" font-weight="800" letter-spacing="1.4" fill="${NAVY}">INCIDENTS BY KIND</text>${cats.map((x, k) => `<circle cx="18" cy="${36 + k * 17}" r="5" fill="${EL_STYLE[x.code].color}"/><text x="30" y="${40 + k * 17}" font-size="10.5" fill="#3a4655">${esc(EL_STYLE[x.code].label)} · ${x.n}</text>`).join("")}<text x="12" y="${44 + cats.length * 17}" font-size="9.5" font-weight="800" letter-spacing="1.4" fill="${NAVY}">COUNTY SHADE: INCIDENTS</text>${[0, 0.25, 0.5, 0.75, 1].map((k, j) => `<rect x="${12 + j * 40}" y="${52 + cats.length * 17}" width="40" height="9" fill="${ramp(k * max, max)}"/>`).join("")}<text x="12" y="${73 + cats.length * 17}" font-size="9" fill="#6b7684">0</text><text x="212" y="${73 + cats.length * 17}" text-anchor="end" font-size="9" fill="#6b7684">${max}</text>${layers ? `<g class="lyr-riskkey"><text x="12" y="${92 + cats.length * 17}" font-size="9.5" font-weight="800" letter-spacing="1.4" fill="${NAVY}">HOTSPOT LEVEL</text>${EL_LEVELS.map((l, j) => `<rect x="${12 + j * 42}" y="${99 + cats.length * 17}" width="40" height="9" fill="${LV[l]}"/><text x="${12 + j * 42}" y="${119 + cats.length * 17}" font-size="8" fill="#6b7684">${l}</text>`).join("")}</g>` : ""}</g>`);
  o.push(cards.join(""), hoverStyle(css), `</svg>`);
  return o.join("");
}

/** A county's own small map: its outline lit, its incidents as dots. */
function miniCounty(code: string, events: ElEvent[], level: ElLevel, idx: number, editable = false): string {
  const k = KE_COUNTIES.find((x) => x.code === code);
  if (!k) return "";
  const pad = Math.max(0.05, Math.max(k.bbox[2] - k.bbox[0], k.bbox[3] - k.bbox[1]) * 0.08);
  const W = 260, H = 200;
  const fr = mercatorFrame(k.bbox[0] - pad, k.bbox[1] - pad, k.bbox[2] + pad, k.bbox[3] + pad, { x: 0, y: 0, w: W, h: H });
  const id = `hm${idx}`;
  const o = [`<svg viewBox="0 0 ${W} ${H}" class="elmini ${id}" role="img" aria-label="${esc(k.name)}">`, `<rect width="${W}" height="${H}" fill="#0d1b2a"/>`];
  for (const n of KE_COUNTIES.filter((x) => x.code !== code && !(x.bbox[2] < fr.view.w || x.bbox[0] > fr.view.e || x.bbox[3] < fr.view.s || x.bbox[1] > fr.view.n))) o.push(`<path d="${ringPath(fr, n.rings)}" fill="#16263b" stroke="#2a4262" stroke-width=".7"/>`);
  const d = ringPath(fr, k.rings);
  o.push(`<path d="${d}" fill="${LV[level]}" fill-opacity=".22" stroke="${GOLD}" stroke-width="1.6"/>`);
  const pos = placeEvents(events, fr.px, 9);
  const cards: string[] = [], css: string[] = [];
  events.forEach((e, i) => {
    const p = pos[i];
    if (!p) return;
    const pid = `${id}p${i}`;
    o.push(`<g id="${pid}" class="rmhv" tabindex="0"${editable ? ` data-ev="${esc(e.id)}"` : ""}><circle cx="${f(p[0])}" cy="${f(p[1])}" r="${4 + e.severity}" fill="${EL_STYLE[e.category].color}" stroke="#fff" stroke-width="1.2"/></g>`);
    const cd = card(id, pid, p[0], p[1], W, H, EL_STYLE[e.category].color, shortDay(e.day), e.title, "");
    cards.push(cd.svg.replace(/width="360"/g, 'width="230"'));
    css.push(cd.css);
  });
  o.push(cards.join(""), hoverStyle(css), "</svg>");
  return o.join("");
}

// ── Charts and infographics ──────────────────────────────────────────────

function weeklySvg(c: Pick<ElectionContent, "stats">): string {
  const w = c.stats.weekly;
  if (!w.labels.length) return "";
  const W = 700, H = 260, L = 34, B = 34, T = 14;
  const tot = w.labels.map((_, i) => w.series.reduce((a, s) => a + s.counts[i], 0));
  const step = Math.max(1, Math.ceil(Math.max(1, ...tot) / 4));
  const max = step * 4;
  const bw = (W - L - 10) / w.labels.length;
  const o = [`<svg viewBox="0 0 ${W} ${H}" class="elchart" role="img" aria-label="Incidents by week">`];
  for (let g = 0; g <= 4; g++) {
    const y = H - B - ((H - B - T) * g) / 4;
    o.push(`<line x1="${L}" x2="${W - 6}" y1="${f(y)}" y2="${f(y)}" stroke="#e3e7ec"/><text x="${L - 6}" y="${f(y + 3.5)}" text-anchor="end" font-size="10" fill="#8a94a1">${step * g}</text>`);
  }
  w.labels.forEach((lab, i) => {
    let y = H - B;
    const x = L + i * bw + bw * 0.16;
    for (const s of w.series) {
      const h = ((H - B - T) * s.counts[i]) / max;
      if (!h) continue;
      y -= h;
      o.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(bw * 0.68)}" height="${f(h)}" fill="${EL_STYLE[s.code].color}" class="grow" style="--i:${i}"><title>${esc(`${lab}: ${EL_STYLE[s.code].label} ${s.counts[i]}`)}</title></rect>`);
    }
    if (tot[i]) o.push(`<text x="${f(x + bw * 0.34)}" y="${f(y - 5)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${NAVY}">${tot[i]}</text>`);
    o.push(`<text x="${f(x + bw * 0.34)}" y="${H - B + 16}" text-anchor="middle" font-size="9.5" fill="#6b7684">${esc(lab)}</text>`);
  });
  o.push("</svg>");
  return o.join("");
}

const barsHtml = (rows: { label: string; n: number; color?: string; sub?: string }[], max = Math.max(1, ...rows.map((r) => r.n)), stack = false) =>
  `<div class="elbars${stack ? " stack" : ""}">${rows.map((r, i) => `<div class="elbar rv" style="--i:${i}"><span class="ebl">${esc(r.label)}</span><span class="ebt"><i class="barx" style="--w:${f((r.n / max) * 100)}%;background:${r.color ?? NAVY}"></i></span><b>${r.n}</b>${r.sub ? `<em>${esc(r.sub)}</em>` : ""}</div>`).join("")}</div>`;

function donut(parts: { label: string; n: number; color: string }[], center: string, sub: string): string {
  const tot = parts.reduce((a, p) => a + p.n, 0) || 1;
  let a0 = -Math.PI / 2;
  const segs = parts
    .filter((p) => p.n)
    .map((p) => {
      const a1 = a0 + (p.n / tot) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const [x0, y0, x1, y1] = [80 + 62 * Math.cos(a0), 80 + 62 * Math.sin(a0), 80 + 62 * Math.cos(a1 - 0.0001), 80 + 62 * Math.sin(a1 - 0.0001)];
      a0 = a1;
      return `<path d="M${f(x0)},${f(y0)}A62,62 0 ${large} 1 ${f(x1)},${f(y1)}" fill="none" stroke="${p.color}" stroke-width="22"><title>${esc(`${p.label}: ${p.n}`)}</title></path>`;
    })
    .join("");
  return `<svg viewBox="0 0 160 160" class="eldonut"><circle cx="80" cy="80" r="62" fill="none" stroke="#eef1f4" stroke-width="22"/>${segs}<text x="80" y="80" text-anchor="middle" font-size="26" font-weight="800" fill="${NAVY}" font-family="Inter,system-ui,sans-serif">${esc(center)}</text><text x="80" y="98" text-anchor="middle" font-size="9.5" letter-spacing="1" fill="#6b7684" font-family="Inter,system-ui,sans-serif">${esc(sub.toUpperCase())}</text></svg>`;
}

const PALETTE = [NAVY, GOLD, "#b42318", "#1d4ed8", "#0f766e", "#6d28d9", "#e2611b", "#5b7a99", "#7a1f5c", "#3f8f5f"];
const fmtV = (v: number, unit: string) => {
  const s = Number.isInteger(v) ? n0(v) : String(v);
  return unit === "%" ? `${s}%` : unit && /^(KES|USD|\$)/.test(unit) ? `${unit.replace(/ ?bn$/i, "")} ${s}${/bn$/i.test(unit) ? "bn" : ""}` : `${s}${unit ? ` ${unit}` : ""}`;
};

/** An infographic of a write-up's or an article's own figures. */
export function figureHtml(fig: Figure): string {
  const head = `<figcaption><b>${esc(fig.title)}</b>${fig.note ? `<span>${esc(fig.note)}</span>` : ""}</figcaption>`;
  if (fig.kind === "stat")
    return `<figure class="elfig stat">${head}<div class="elstat">${fig.items.map((x, i) => `<div class="rv" style="--i:${i}"><b>${esc(fmtV(x.value, fig.unit))}</b><span>${esc(x.label)}</span></div>`).join("")}</div></figure>`;
  if (fig.kind === "share") {
    const tot = fig.items.reduce((a, x) => a + x.value, 0);
    const parts = fig.items.map((x, i) => ({ label: x.label, n: x.value, color: PALETTE[i % PALETTE.length] }));
    return `<figure class="elfig share">${head}<div class="elshare">${donut(parts, n0(tot), fig.unit || "total")}<ul>${parts.map((p) => `<li><i style="background:${p.color}"></i><b>${esc(fmtV(p.n, fig.unit === "%" ? "%" : ""))}</b> ${esc(p.label)}</li>`).join("")}</ul></div></figure>`;
  }
  if (fig.kind === "gap" && fig.items.length >= 2) {
    const [have, need] = fig.items[0].value <= fig.items[1].value ? [fig.items[0], fig.items[1]] : [fig.items[1], fig.items[0]];
    const gap = Math.round((need.value - have.value) * 100) / 100;
    const pct = (have.value / need.value) * 100;
    return `<figure class="elfig gap">${head}<div class="elgap"><div class="egt"><i class="barx" style="--w:${f(pct)}%"></i><s style="left:${f(pct)}%;width:${f(100 - pct)}%"></s></div><div class="egl"><span><b>${esc(fmtV(have.value, fig.unit))}</b> ${esc(have.label)}</span><span class="egg"><b>${esc(fmtV(gap, fig.unit))}</b> shortfall</span><span><b>${esc(fmtV(need.value, fig.unit))}</b> ${esc(need.label)}</span></div><div class="egp">${f(pct)}% of what is needed</div></div></figure>`;
  }
  // Bars, with the earlier value where there is one.
  const max = Math.max(1, ...fig.items.flatMap((x) => [x.value, x.before ?? 0]));
  const hasBefore = fig.items.some((x) => x.before != null);
  return `<figure class="elfig bars">${head}${hasBefore ? `<div class="elkey"><span><i class="kb0"></i>${esc(fig.beforeLabel || "Before")}</span><span><i class="kb1"></i>${esc(fig.afterLabel || "Now")}</span></div>` : ""}<div class="elfb">${fig.items
    .map((x, i) => {
      const d = x.before != null ? Math.round((x.value - x.before) * 100) / 100 : null;
      return `<div class="efr rv" style="--i:${i}"><span class="efl">${esc(x.label)}</span><span class="eft">${x.before != null ? `<s style="width:${f((x.before / max) * 100)}%"></s>` : ""}<i class="barx" style="--w:${f((x.value / max) * 100)}%"></i></span><b>${esc(fmtV(x.value, fig.unit))}</b>${d != null ? `<em class="${d > 0 ? "up" : d < 0 ? "dn" : ""}">${d > 0 ? "▲" : d < 0 ? "▼" : "■"} ${esc(String(Math.abs(d)))}</em>` : ""}</div>`;
    })
    .join("")}</div></figure>`;
}


/** The map and the statistics of the political violence section: in the report, and live on the spotlight. */
function violencePanels(c: Pick<ElectionContent, "events" | "stats">, tileBase: string | undefined, E: boolean, layers = false, days = 60): string {
  const s = c.stats;
  const group = (g: "violence" | "incitement") => s.byCategory.filter((x) => EL_STYLE[x.code].group === g).reduce((a, x) => a + x.n, 0);
  return `<div class="elgrid">
<div class="elmapw rv">${layers ? `<div class="lyrs"><span>Layers</span><label><input type="checkbox" id="ly-dots" checked> Incidents</label><label><input type="checkbox" id="ly-shade" checked> Incidents by county</label><label><input type="checkbox" id="ly-risk"> Hotspot levels</label></div>` : ""}${countyMapSvg(c, tileBase, E, layers, days)}${s.unplaced ? `<p class="elnote">${s.unplaced} incident${s.unplaced === 1 ? "" : "s"} without a stated county ${s.unplaced === 1 ? "is" : "are"} counted but not mapped.</p>` : ""}</div>
<div class="elside">
<div class="panel rv"><h4>VIOLENCE AND INCITEMENT</h4><div class="elvd">${donut([{ label: "Violence", n: group("violence"), color: "#b42318" }, { label: "Incitement & arrests", n: group("incitement"), color: "#6d28d9" }], n0(s.events), "incidents")}<ul><li><i style="background:#b42318"></i><b>${group("violence")}</b> violent incidents${s.fatal ? `, ${s.fatal} deadly` : ""}</li><li><i style="background:#6d28d9"></i><b>${group("incitement")}</b> incitement &amp; arrests</li></ul></div></div>
<div class="panel rv"><h4>BY KIND</h4>${barsHtml(s.byCategory.map((x) => ({ label: EL_STYLE[x.code].label, n: x.n, color: EL_STYLE[x.code].color, sub: x.deaths ? `${x.deaths} dead` : "" })))}</div>
<div class="panel rv"><h4>THE MOST AFFECTED COUNTIES</h4>${barsHtml(s.byCounty.slice(0, 8).map((x) => ({ label: x.name, n: x.n, color: EL_STYLE[x.top].color, sub: x.deaths ? `${x.deaths} dead` : "" })))}</div>
</div></div>
<div class="elrow">
<div class="panel rv wide2"><h4>WEEK BY WEEK</h4>${weeklySvg(c)}<div class="mxk">${s.weekly.series.map((x) => `<span><i style="--l:${EL_STYLE[x.code].color}"></i>${esc(EL_STYLE[x.code].short)}</span>`).join("")}</div></div>
<div class="panel rv"><h4>WHO</h4>${barsHtml(s.actors.slice(0, 6).map((x) => ({ label: x.label, n: x.n, color: NAVY })), undefined, true)}</div>
<div class="panel rv"><h4>AGAINST WHOM</h4>${barsHtml(s.targets.slice(0, 6).map((x) => ({ label: x.label, n: x.n, color: GOLD })), undefined, true)}</div>
</div>`;
}

/**
 * One incident in a log table. When editing, every part can be corrected on the page: the date, county and place, the
 * kind (click to change), the title, what happened and the toll; ✕ removes it. Saved, the map and figures follow.
 */
function incidentRow(e: ElEvent, E: boolean, full: boolean): string {
  const A = attr(E);
  const p = (f: string) => A.edit(`events.${e.id}.${f}`);
  const kind = `<span class="lt" style="--c:${EL_STYLE[e.category].color}"${A.cycle(`events.${e.id}.category`, e.category, [...EL_CATEGORIES], EL_CATEGORIES.map((k) => EL_STYLE[k].short), EL_CATEGORIES.map((k) => EL_STYLE[k].color))}>${esc(EL_STYLE[e.category].short)}</span>`;
  const toll = E
    ? `<span class="edtoll">Killed: <b${p("deaths")}>${e.deaths}</b> · Injured: <b${p("injured")}>${e.injured}</b></span>`
    : `${e.deaths ? ` <b class="k">${e.deaths} killed.</b>` : ""}${e.injured && full ? ` <b class="k">${e.injured} injured.</b>` : ""}`;
  const place = E ? `<br><span class="mute"${p("place")}>${esc(e.place)}</span>` : e.place && e.place !== e.county && full ? `<br><span class="mute">${esc(e.place)}</span>` : "";
  return (
    `<tr${E ? ` data-evrow="${esc(e.id)}"` : ""}><td${p("day")}>${esc(E ? e.day : shortDay(e.day))}</td><td><span${p("county")}>${esc(e.county ?? (E ? "" : "—"))}</span>${place}</td><td>${kind}</td>` +
    (full ? `<td><span${A.cycle(`events.${e.id}.actor`, e.actor, [...ACTORS])}>${esc(e.actor)}</span> → <span${A.cycle(`events.${e.id}.target`, e.target, [...TARGETS])}>${esc(e.target)}</span></td>` : "") +
    `<td><b${p("title")}>${esc(e.title)}</b>${E ? "<br>" : ". "}<span${p("summary")}>${esc(e.summary)}</span>${toll}</td><td>${e.sources.slice(0, full ? 3 : 2).map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.outlet || "Source")}</a>`).join("<br>")}</td>` +
    (E ? `<td><button class="edrm" data-remove="${esc(e.id)}" title="Remove this incident: not politically motivated violence of the five kinds">✕</button></td>` : "") +
    `</tr>`
  );
}

// ── The page ─────────────────────────────────────────────────────────────

export function electionHtml(content: ElectionContent, opts: { tileBase?: string; editable?: boolean } = {}): string {
  const c = normaliseElection(content);
  const E = !!opts.editable;
  const A = attr(E);
  const s = c.stats;
  const today = c.generatedAt.slice(0, 10);
  const toPoll = daysBetween(today, c.electionDay);
  let sec = 0;
  // Every section's kicker, title and lead can be rewritten on the page (headings.<id>.<part>).
  const opener = (id: string, kicker: string, title: string, lead = "") => {
    const h = headingParts(E, c.headings, id, kicker ? esc(kicker) : "", title, lead);
    return `<header class="op" id="${id}"><span class="no">§§${(sec++, "")}</span><div>${h.kicker.show ? `<span class="kick"${h.kicker.at}>${h.kicker.html}</span>` : ""}<h2${h.title.at}>${h.title.html}</h2>${h.lead.show ? `<p class="lead"${h.lead.at}>${h.lead.html}</p>` : ""}</div></header>`;
  };
  const lvChip = (l: ElLevel, path: string | null, big = false) => `<span class="lvl${big ? " big" : ""}" style="--l:${LV[l]}"${path ? A.cycle(path, l, [...EL_LEVELS], undefined, EL_LEVELS.map((x) => LV[x])) : ""}>${esc(l)}</span>`;
  // A part the reader can hide and show again (open to begin with).
  const fold = (label: string, inner: string, cls = "") => `<details class="fold${cls ? ` ${cls}` : ""}" open><summary><span class="fl">${label}</span><span class="fbtn"><span class="fh">Hide ▲</span><span class="fs">Show ▼</span></span></summary>${inner}</details>`;
  const paras = (list: string[], path: string, dc = true) => (E && !list.length ? [""] : list).map((p, k) => `<p${dc && k === 0 ? ' class="dc"' : ""}${A.edit(`${path}.${k}`)}>${esc(p)}</p>`).join("");

  // Cover.
  const cover = coverPlateOf({
    country: "KE",
    points: c.events.filter((e) => e.lat != null || e.countyCode).map((e) => {
      const k = KE_COUNTIES.find((x) => x.code === e.countyCode);
      return { lat: e.lat ?? k!.c[1], lon: e.lon ?? k!.c[0], deaths: e.deaths, color: EL_STYLE[e.category].color };
    }),
    highlights: c.stats.byCounty.slice(0, 6).map((x) => KE_COUNTIES.find((k) => k.code === x.code)).filter(Boolean).map((k) => ({ lat: k!.c[1], lon: k!.c[0] })),
    kicker: "The Lens · Election Analysis",
    titleHtml: "Election<br>Analysis",
    sub: `${c.countryName} · ${c.electionName}`,
    meta: [
      ["Period covered", span(c.from, c.to)],
      ["Published", longDay(today)],
      ["Polling day", `${longDay(c.electionDay)} · ${toPoll} days`],
    ],
    ref: `AFL-${c.country}-EL-${c.to.slice(0, 7).replace("-", "")}`,
  });

  // The second page.
  const next = c.timeline.filter((m) => m.date > today && !m.end)[0];
  const kpis = [
    ["Incidents", s.events],
    ["Deaths", s.deaths],
    ["Injured", s.injured],
    ["Counties affected", s.counties],
    ["Incitement & arrests", s.incitement],
  ] as const;
  const exec = `<section class="sec exec" id="summary">
<div class="exhd"><span>${afrilensMark(20)} AFRILENS · ELECTION ANALYSIS · ${esc(c.countryName.toUpperCase())} ${esc(c.electionDay.slice(0, 4))}</span><span>${esc(span(c.from, c.to).toUpperCase())}</span></div>
<span class="kick">Executive summary</span>
<h2 class="extitle"${A.edit("title")}>${esc(c.title)}</h2>
<div class="exprose">${paras(E && c.executiveSummary.length < 3 ? [...c.executiveSummary, ""] : c.executiveSummary.length ? c.executiveSummary : ["The analysis is to be written by the analyst."], "executiveSummary")}</div>
<div class="exfoot">
<div class="exstats"><h4>POLITICAL VIOLENCE AND INCITEMENT · ${esc(span(c.from, c.to).toUpperCase())}</h4><div class="kpis">${kpis.map(([l, v], i) => `<div class="kpi rv" style="--i:${i}"><span class="kl">${esc(l)}</span><b>${n0(v)}</b></div>`).join("")}</div>
<div class="elcount"><div><b>${toPoll}</b><span>days to polling day</span></div>${next ? `<div><span class="kick">Next milestone · in ${daysBetween(today, next.date)} days</span><b class="nm">${esc(next.label)}</b><span>${esc(next.when)}</span></div>` : ""}</div></div>
<div class="exrisk"><h4>RISK OF ELECTION VIOLENCE · NEXT 3 MONTHS</h4><div class="exlv">${lvChip(c.risk, "risk", true)}</div><p${A.edit("riskNote")}>${esc(c.riskNote)}</p></div>
</div>
<nav class="toc2"><span>In this report</span><a href="#timeline">Timeline</a><a href="#violence">Violence and incitement</a>${c.riskMatrix?.points ? `<a href="#risk">Risk observatory</a>` : ""}<a href="#hotspots">Hotspots</a>${c.writeups.map((w) => `<a href="#${w.id}">${esc(w.heading)}</a>`).join("")}${c.developments.length ? `<a href="#developments">Key developments</a>` : ""}<a href="#outlook">Outlook</a><a href="#log">Incident log</a></nav>
</section>`;

  // Timeline.
  const upcoming = c.timeline.filter((m) => m.date > today && !m.end).slice(0, 4);
  const timelineSec = `<section class="sec eltlsec">${opener("timeline", `${c.electionName} · ${toPoll} days to go`, "The electoral timeline", "The calendar from the IEBC's gazette notices to the Supreme Court's deadline: the phases, the milestones passed and those ahead. Hover any milestone for its detail and source.")}
<div class="tlw rv">${timelineSvg(c.timeline, today, c.electionDay)}</div>
<div class="tlnext">${upcoming.map((m, i) => `<div class="tln rv" style="--i:${i};--c:${m.key ? GOLD : PHASE[m.phase]}"><span class="tld">in ${daysBetween(today, m.date)} days</span><b>${esc(m.label)}</b><span class="tlw2">${esc(m.when)} · ${esc(m.phase)}</span><p>${esc(m.detail)}</p></div>`).join("")}</div>
<div class="tlall">${fold("THE CALENDAR IN FULL", `<table class="log"><thead><tr><th>When</th><th>Phase</th><th>Milestone</th><th>Detail</th><th>Source</th></tr></thead><tbody>${c.timeline.map((m) => `<tr class="${m.date <= today ? "past" : ""}"><td><b>${esc(m.when)}</b></td><td><span class="lt" style="--c:${PHASE[m.phase]}">${esc(m.phase)}</span></td><td>${esc(m.label)}</td><td>${esc(m.detail)}</td><td>${esc(m.source)}</td></tr>`).join("")}</tbody></table>`)}</div>
</section>`;

  // Violence and incitement.
  const art = (a: ElArticle, i: number, base: string) => `<article class="art rv" id="${esc(a.id)}"${A.move(`art:${a.id}`)}><div class="ahd"><span class="akick"${A.edit(`${base}.${i}.kicker`)}>${esc(a.kicker)}</span></div><h3${A.edit(`${base}.${i}.title`)}>${esc(a.title)}</h3>
<div class="abody">${paras(a.paragraphs, `${base}.${i}.paragraphs`)}</div>
${a.reflections.length || E ? `<aside class="refl"><span class="tag">ANALYTIC REFLECTIONS</span><ul>${(E && !a.reflections.length ? [""] : a.reflections).map((r, k) => `<li${A.edit(`${base}.${i}.reflections.${k}`)}>${esc(r)}</li>`).join("")}</ul></aside>` : ""}
${a.figure ? `<div class="artfig">${figureHtml(a.figure)}</div>` : ""}</article>`;
  // Hotspots.
  const hotspots = c.hotspots.length
    ? `<div class="elhotw" id="hotspots">${fold("HOTSPOT COUNTIES · rated on the scale in the annex; hover a dot for the incident", `<div class="elhot">${c.hotspots
        .map((h, i) => {
          const es = c.events.filter((e) => e.countyCode === h.code);
          const st = s.byCounty.find((x) => x.code === h.code);
          return `<article class="hot rv" style="--i:${i}"><div class="hmap">${miniCounty(h.code, es, h.level, i, E)}</div><div class="htx"><div class="hhd"><h3>${esc(h.county)}</h3>${lvChip(h.level, `hotspots.${i}.level`)}</div><span class="hst">${st?.n ?? 0} incident${st?.n === 1 ? "" : "s"}${st?.deaths ? ` · ${st.deaths} dead` : ""}${st ? ` · mostly ${esc(EL_STYLE[st.top].short.toLowerCase())}` : ""}</span>${h.headline || E ? `<b class="hhl"${A.edit(`hotspots.${i}.headline`)}>${esc(h.headline)}</b>` : ""}<p${A.edit(`hotspots.${i}.note`)}>${esc(h.note)}</p></div></article>`;
        })
        .join("")}</div>`)}</div>`
    : "";

  const violenceSec = `<section class="sec">${opener("violence", "", "Political violence, incitement, arrests and an emerging pattern of abductions")}
${violencePanels(c, opts.tileBase, E)}
${hotspots}
${c.violence.map((a, i) => art(a, i, "violence")).join("") || (E ? "" : `<p class="none">The analysis of the period's violence is to be written by the analyst.</p>`)}
</section>`;

  // The Electoral Risk Observatory.
  const riskSec = c.riskMatrix?.points ? riskSectionHtml(c.riskMatrix, { editable: E, opener: opener("risk", "Electoral risk observatory", "Where the electoral risk lies") }) : "";

  // The analyst's write-ups, as written.
  const writeupSecs = c.writeups.map((w, wi) => {
    const intro = w.intro.length ? `<div class="wuin">${w.intro.map((p, k) => `<p${A.edit(`writeups.${wi}.intro.${k}`)}>${esc(p)}</p>`).join("")}</div>` : "";
    const arts = w.articles
      .map((a, ai) => {
        // The infographics sit in the text, which wraps around them (placed and sized by the analyst while editing).
        const figs = a.figures.map((f, k) => floated(`${a.id}-f${k}`, figureHtml(f), c.figLayout)).join("");
        return `<article class="wu rv${figs ? " hasflt" : ""}" id="${esc(a.id)}"${A.move(`art:${a.id}`)}><h3${A.edit(`writeups.${wi}.articles.${ai}.title`)}>${esc(a.title)}</h3><div class="wub">${figs}<div class="wut">${a.paragraphs.map((p, k) => `<p${k === 0 ? ' class="dc"' : ""}${A.edit(`writeups.${wi}.articles.${ai}.paragraphs.${k}`)}>${esc(p)}</p>`).join("")}</div></div></article>`;
      })
      .join("");
    return { key: w.id, html: `<section class="sec wusec">${opener(w.id, "Analyst assessment", esc(w.heading))}${intro}${arts}</section>` };
  });

  const devSec = c.developments.length || E ? `<section class="sec ctx">${opener("developments", "Beyond the violence", "Key developments", "The period's other electoral developments, from the Lens's collection: what happened and what it means. Infographics show only figures stated in the reporting.")}${c.developments.map((a, i) => art(a, i, "developments")).join("")}</section>` : "";

  const outlookSec = `<section class="sec">${opener("outlook", "The next three months", "Outlook")}
<div class="outl rv"><p${A.edit("outlook")}>${esc(c.outlook)}</p></div>
<div class="ind rv"><h4>INDICATORS OF ESCALATION TO WATCH</h4><ul>${(E ? [...c.indicators, ""] : c.indicators).map((x, i) => `<li${A.edit(`indicators.${i}`)}>${esc(x)}</li>`).join("")}</ul></div></section>`;

  const log = `<section class="sec annex" id="log"><header class="ax-h"><span>ANNEX A</span><h2>Incident log</h2><p class="lead">Every incident of political violence and incitement in the period, in date order (${s.events}).${E ? " Editing: click any part of an incident to correct it (date as YYYY-MM-DD, county by its name; click the kind to change it); ✕ removes it, press again to keep it. The map and figures follow when you save." : ""}</p></header>${s.events ? fold(`${s.events} INCIDENTS`, `<table class="log"><thead><tr><th>Date</th><th>County</th><th>Kind</th><th>Who → whom</th><th>What happened</th><th>Sources</th>${E ? "<th></th>" : ""}</tr></thead><tbody>${c.events
    .map((e) => incidentRow(e, E, true))
    .join("")}</tbody></table>`, "foldlog") : `<p class="none">No incident was recorded in the period.</p>`}</section>`;

  const col = c.collection;
  const method = `<section class="sec annex"><header class="ax-h"><span>ANNEX B</span><h2>Definitions, levels and method</h2></header>
<div class="eldefs">${Object.entries(EL_STYLE).map(([, v]) => `<div><i style="background:${v.color}"></i><b>${esc(v.label)}</b></div>`).join("")}</div>
<table class="log"><thead><tr><th>Level</th><th>What it means for a county or the country</th></tr></thead><tbody>${EL_LEVELS.map((l) => `<tr><td>${lvChip(l, null)}</td><td>${esc({ Critical: "Sustained or deadly political violence; rallies and offices attacked; movement and operations seriously disrupted.", High: "Repeated violent incidents, injuries or deaths; organised gangs active; incitement with offline effects.", Elevated: "Recurrent clashes, disruptions and intimidation; isolated serious incidents.", Moderate: "Sporadic scuffles, threats or inflammatory speech without lasting disruption.", Low: "Little or no political violence or incitement reported." }[l])}</td></tr>`).join("")}</tbody></table>
<p class="meth2">Scope: politically motivated incidents of five kinds only, ${EL_CATEGORIES.map((k) => `${EL_STYLE[k].label.toLowerCase()} (${EL_STYLE[k].def})`).join("; ")}. Collection: ${n0(col.watchReports)} news reports from Election Watch (the platform's feeds and GDELT's archive, ${esc(col.topUp)}) and ${n0(col.lensRecords)} political incident records from the Lens's own monitoring became ${n0(col.candidates)} candidate incidents once reports of the same event were merged; ${col.curated ? `each was read and coded by the AI analyst (kind, date, county, place, actor, target, toll) and ${n0(col.kept)} were kept as incidents` : `${n0(col.kept)} are shown as the rules coded them (the AI analyst did not answer)`}. Incidents are counted once each. The analyst's own write-ups are published as written; their infographics show only the figures stated in them. The calendar follows the IEBC's gazette notices and operations plan, the institutions' own programmes and the Constitution.</p></section>`;

  const closing = `<section class="sec closing"><p class="made">This report is machine researched and analyst curated to ensure accuracy and alignment with reality.</p>
<p class="meth">${c.edited ? `Edited by the analyst on ${esc(longDay(c.edited.at.slice(0, 10)))}. ` : ""}Issued ${esc(longDay(today))}.</p>
<p class="brand">Afrilens Consulting · Nairobi · afrilensconsulting.com</p></section>`;

  // Sections the analyst added from a prompt.
  const customSecs = (c.customSections ?? []).map((cs, i) => ({ key: cs.id, html: customSectionHtml(cs, i, { editable: E, opener, layout: c.figLayout }) }));
  const movable: Record<string, string> = { timeline: timelineSec, violence: violenceSec, risk: riskSec, ...Object.fromEntries(writeupSecs.map((w) => [w.key, w.html])), developments: devSec, outlook: outlookSec, ...Object.fromEntries(customSecs.map((w) => [w.key, w.html])) };
  // The house order (15 Dec 2026): the security assessment straight after the summary; the violence, with its
  // hotspot counties; the risk observatory; the calendar's progress, then the timeline; the other write-ups
  // (milestones, institutions, polls); key developments; the outlook.
  const wsec = writeupSecs.filter((_, i) => /security/i.test(c.writeups[i].heading)).map((w) => w.key);
  const wcal = writeupSecs.filter((_, i) => !wsec.includes(c.writeups[i].id) && /calendar|timetable/i.test(c.writeups[i].heading)).map((w) => w.key);
  const wrest = writeupSecs.map((w) => w.key).filter((k) => !wsec.includes(k) && !wcal.includes(k));
  const defaultOrder = [...wsec, "violence", "risk", ...wcal, "timeline", ...wrest, "developments", ...customSecs.map((w) => w.key), "outlook"];
  // The analyst's order (one saved under this layout); a section it does not name goes after the one it follows by default.
  const order = (c.layout === 2 ? c.sectionOrder ?? [] : []).filter((k) => k in movable);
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
  let n = 0;
  const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Election Analysis — ${esc(c.countryName)} ${esc(c.electionDay.slice(0, 4))} — ${esc(span(c.from, c.to))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400&display=swap" rel="stylesheet">
<style>${CSS}${CSS2}${ELCSS}${RISKCSS}${SECFOLD_CSS}${CUSTOM_CSS}</style></head><body><main>${cover}${exec}${body}${log}${method}${closing}</main></body></html>`.replace(/§§/g, () => String(++n).padStart(2, "0"));
  return E ? withEditing(page) : page;
}

const ELCSS = `
.fold>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--rule);margin-bottom:10px}.fold>summary::-webkit-details-marker{display:none}
.fold>summary .fl{font-size:11px;font-weight:800;letter-spacing:.16em;color:var(--mute);text-transform:none}.fold>summary .fl{text-transform:uppercase}
.fold .fbtn{margin-left:auto;font-size:11.5px;font-weight:700;color:var(--navy);border:1px solid var(--rule);border-radius:999px;padding:3px 12px;background:#fff;white-space:nowrap}.fold .fbtn:hover{background:var(--navy);color:#fff}
.fold[open] .fs,.fold:not([open]) .fh{display:none}.fold:not([open])>summary{margin-bottom:0}
.elhotw{margin:22px 0 26px}
@media print{.fold .fbtn{display:none}}

.elcount{display:flex;gap:26px;align-items:center;margin-top:14px;padding:14px 18px;background:var(--navy);color:#e6edf6;border-top:3px solid var(--gold)}
.elcount>div:first-child{display:flex;align-items:baseline;gap:10px}.elcount>div:first-child b{font:800 44px/1 var(--serif);color:var(--gold)}.elcount>div:first-child span{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#9fb2c8}
.elcount>div+div{display:flex;flex-direction:column;gap:2px;border-left:1px solid rgba(255,255,255,.15);padding-left:22px}.elcount .kick{color:var(--gold)}.elcount .nm{font:700 17px/1.3 var(--serif);color:#fff}.elcount>div+div>span:last-child{font-size:12px;color:#9fb2c8}
.tlw{margin:6px 0 18px;border-radius:10px;overflow:hidden;box-shadow:0 14px 40px rgba(13,27,42,.25)}.eltl{display:block;width:100%;height:auto}
.tlnext{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.tln{background:var(--paper);border:1px solid var(--rule);border-top:4px solid var(--c);padding:14px 16px}.tln b{display:block;font:700 15px/1.3 var(--serif);margin:4px 0}.tld{font-size:10.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--c)}.tlw2{font-size:11.5px;color:var(--mute)}.tln p{font-size:12.5px;line-height:1.5;color:var(--ink2);margin:8px 0 0;text-align:left}
.tlall{margin-top:22px}.tlall h4{font-size:11px;letter-spacing:.16em;color:var(--mute);margin:0 0 8px}.tlall tr.past td{color:#8a94a1}
.elgrid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:22px;align-items:start}.elmapw{border-radius:8px;overflow:hidden;box-shadow:0 10px 30px rgba(13,27,42,.15);background:#e8edf2}.elmap{display:block;width:100%;height:auto}.elnote{font-size:11.5px;color:var(--mute);margin:8px 12px}
.elside{display:flex;flex-direction:column;gap:14px}.elside .panel,.elrow .panel{margin:0}
.elrow{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:14px;margin:18px 0 10px}.elchart{width:100%;height:auto;display:block}
.elbars{display:flex;flex-direction:column;gap:7px}.elbar{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) 34px;gap:8px;align-items:center;font-size:12px}.elbar em{grid-column:2/-1;font-style:normal;font-size:10.5px;color:#b42318;margin-top:-5px}.elbars.stack .elbar{grid-template-columns:minmax(0,1fr) 34px;row-gap:3px}.elbars.stack .ebl{grid-column:1/-1;white-space:normal}.ebl{color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ebt{height:10px;background:#eef1f4;border-radius:5px;overflow:hidden}.ebt i{display:block;height:100%;width:var(--w);border-radius:5px}.elbar b{text-align:right;font-weight:800;color:var(--navy)}
.elvd{display:grid;grid-template-columns:150px 1fr;gap:14px;align-items:center}.eldonut{width:150px;height:150px}.elvd ul,.elshare ul{list-style:none;margin:0;padding:0;font-size:12.5px;color:var(--ink2)}.elvd li,.elshare li{display:flex;gap:8px;align-items:baseline;margin:6px 0}.elvd li i,.elshare li i{width:10px;height:10px;border-radius:2px;flex:none;transform:translateY(1px)}
.elhot{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}.hot{display:grid;grid-template-columns:200px 1fr;background:var(--paper);border:1px solid var(--rule);border-top:3px solid var(--navy);overflow:hidden}.hmap{background:#0d1b2a}.elmini{display:block;width:100%;height:100%;min-height:170px}.htx{padding:14px 16px}.hhd{display:flex;gap:10px;align-items:center;justify-content:space-between}.hhd h3{margin:0;font:700 20px var(--serif)}.hst{font-size:11px;letter-spacing:.06em;color:var(--mute);text-transform:uppercase;font-weight:700}.hhl{display:block;font:700 14px/1.35 var(--serif);margin:8px 0 4px;color:var(--navy)}.htx p{font-size:13px;line-height:1.55;margin:6px 0 0}
.wusec .wuin p{font:400 17px/1.6 var(--serif);color:var(--ink2);max-width:880px}
.wu{padding:24px 0 26px;border-top:2px solid var(--ink)}.wu h3{font:700 24px/1.25 var(--serif);margin:0 0 14px;max-width:900px}.wub{display:block}.wu.hasfig .wub{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:32px;align-items:start}.wut p{font:400 16px/1.68 var(--serif);margin:0 0 14px;text-align:justify;hyphens:auto}.wu:not(.hasflt) .wut{columns:2;column-gap:36px}.wu:not(.hasflt) .wut p{break-inside:avoid-column}.wuf{position:sticky;top:14px;display:flex;flex-direction:column;gap:14px}
.artfig{grid-column:1/-1;margin-top:14px}
.elfig{margin:0;background:#fff;border:1px solid var(--rule);border-top:3px solid var(--gold);padding:14px 16px;box-shadow:0 6px 20px rgba(13,27,42,.06)}.elfig figcaption{display:flex;flex-direction:column;gap:2px;margin-bottom:12px}.elfig figcaption b{font:700 14px/1.3 var(--serif);color:var(--navy)}.elfig figcaption span{font-size:10.5px;color:var(--mute);letter-spacing:.04em}
.elkey{display:flex;gap:14px;font-size:10.5px;color:var(--mute);margin:-4px 0 10px}.elkey i{display:inline-block;width:14px;height:8px;border-radius:2px;margin-right:5px}.kb0{background:#cfd7e1}.kb1{background:var(--navy)}
.elfb{display:flex;flex-direction:column;gap:8px}.efr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr) auto 46px;gap:8px;align-items:center;font-size:12px}.efl{color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.eft{position:relative;height:12px;background:#f1f3f6;border-radius:6px;overflow:hidden}.eft s{position:absolute;left:0;top:0;bottom:0;background:#cfd7e1;border-radius:6px}.eft i{position:absolute;left:0;top:3px;height:6px;width:var(--w);background:var(--navy);border-radius:3px}.efr b{font-weight:800;color:var(--navy);text-align:right}.efr em{font-style:normal;font-size:10.5px;font-weight:800;color:var(--mute)}.efr em.up{color:#3f8f5f}.efr em.dn{color:#b42318}
.elshare{display:grid;grid-template-columns:140px 1fr;gap:12px;align-items:center}.elshare .eldonut{width:140px;height:140px}
.elgap .egt{position:relative;height:22px;background:#f1f3f6;border-radius:4px;overflow:hidden}.elgap .egt i{position:absolute;left:0;top:0;bottom:0;width:var(--w);background:var(--navy)}.elgap .egt s{position:absolute;top:0;bottom:0;background:repeating-linear-gradient(45deg,#b42318 0 6px,#d4574a 6px 12px);opacity:.85}.egl{display:flex;justify-content:space-between;gap:10px;margin-top:8px;font-size:11.5px;color:var(--ink2)}.egl b{display:block;font-size:15px;color:var(--navy)}.egg b{color:#b42318}.egg{text-align:center}.egl span:last-child{text-align:right}.egp{margin-top:6px;font-size:11px;color:var(--mute)}
.elstat{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px}.elstat div{background:var(--paper);padding:10px 12px;border-left:3px solid var(--gold)}.elstat b{display:block;font:800 22px/1.1 var(--serif);color:var(--navy)}.elstat span{font-size:11.5px;color:var(--ink2)}
.eldefs{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px}.eldefs div{display:flex;gap:8px;align-items:center;font-size:12.5px}.eldefs i{width:12px;height:12px;border-radius:3px}
.mute{color:var(--mute);font-size:11px}
.edtoll{display:block;margin-top:4px;font-size:11.5px;color:var(--mute)}.edtoll b{color:#b42318}
@media screen and (max-width:900px){.elgrid,.elrow,.elhot,.tlnext,.wu.hasfig .wub{grid-template-columns:1fr}.hot{grid-template-columns:1fr}.wu:not(.hasflt) .wut{columns:1}.eldefs{grid-template-columns:1fr 1fr}}
@media print{.elgrid{grid-template-columns:1.2fr 1fr}.elrow{grid-template-columns:1.5fr 1fr 1fr}.hot,.wu .elfig,.tln,.panel{break-inside:avoid}.wuf{position:static}}
`;

/**
 * The live section of the Kenya Election spotlight: every kept incident of the period from the store, on the county
 * map with the statistics and the latest incidents. Admins can remove an incident here as in the report.
 */
export function liveViolenceHtml(events: ElEvent[], from: string, to: string, opts: { tileBase?: string; editable?: boolean; updatedAt?: string | null; notes?: Record<string, string> } = {}): string {
  const E = !!opts.editable;
  const A = attr(E);
  const notes = opts.notes ?? {};
  const c = { events, stats: measure(events, from, to) };
  const s = c.stats;
  const latest = [...events].sort((a, b) => b.day.localeCompare(a.day));
  const days = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
  // No hotspot county cards on the spotlight (14 Dec 2026): the map's hotspot layer shows the levels.
  const kpis: [string, number, string][] = [["Incidents", s.events, "incidents"], ["Deaths", s.deaths, "deaths"], ["Injured", s.injured, "injured"], ["Counties affected", s.counties, "counties"], ["Incitement & arrests", s.incitement, "incitement"]];
  const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Political violence and incitement — Kenya</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Source+Serif+4:opsz,wght@8..60,400;8..60,700&display=swap" rel="stylesheet">
<style>${CSS}${CSS2}${ELCSS}${LIVECSS}</style></head><body class="live"><main>
<section class="sec">
<div class="lvtop"><div class="lvhd"><span class="lvdot"></span><b>Live</b><span>${esc(span(from, to))} · politically motivated incidents only, each read and coded, each counted once${opts.updatedAt ? ` · updated ${esc(new Date(opts.updatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }))} EAT` : ""}</span></div>
<div class="kpis" style="grid-template-columns:${kpis.map(([, , k]) => (notes[k] ? "2.1fr" : "1fr")).join(" ")}">${kpis.map(([l, v, k], i) => `<div class="kpi rv" style="--i:${i};--c:${KPI_TONE[i]}"><span class="kl">${esc(l)}</span><div class="kv"><b>${n0(v)}</b>${notes[k] || E ? `<span class="kn"${A.edit(`notes.${k}`)}>${esc(notes[k] ?? "")}</span>` : ""}</div></div>`).join("")}</div></div>
${s.events ? violencePanels(c, opts.tileBase, E, true, days) : `<p class="none">No incident has been recorded in the period yet.</p>`}
${latest.length ? `<h4 class="sub" id="chronology">INCIDENT CHRONOLOGY · newest first${E ? " · click any part of an incident to correct it (date as YYYY-MM-DD, county by name; click the kind, who or whom to change them); ✕ removes it" : ""}</h4><table class="log"><thead><tr><th>Date</th><th>County</th><th>Kind</th><th>Who → whom</th><th>What happened</th><th>Sources</th>${E ? "<th></th>" : ""}</tr></thead><tbody>${latest
    .map((e) => incidentRow(e, E, true))
    .join("")}</tbody></table>` : ""}
<p class="lvfoot">Scope: ${EL_CATEGORIES.map((k) => esc(EL_STYLE[k].label.toLowerCase())).join(" · ")}. Collected every fifteen minutes from the news and the Lens's monitoring; read and coded by the AI analyst every hour; reviewed by Afrilens analysts.</p>
</section></main></body></html>`;
  return E ? withEditing(page) : page;
}

/** One accent per headline figure on the live dashboard: incidents, deaths, injured, counties, incitement & arrests. */
const KPI_TONE = ["#d4a537", "#e5484d", "#f08c3a", "#3fb68b", "#7c8cff"];

const LIVECSS = `
body.live{background:transparent}.live main{max-width:none;box-shadow:none;background:var(--paper)}.live .sec{padding:22px 24px 18px;border:0}
.lvhd{display:flex;align-items:center;gap:10px;margin:0 0 14px;font-size:12.5px;color:var(--mute)}.lvhd b{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#b42318}.lvdot{width:9px;height:9px;border-radius:50%;background:#b42318;box-shadow:0 0 0 0 rgba(180,35,24,.6);animation:lvp 1.8s infinite}@keyframes lvp{70%{box-shadow:0 0 0 9px rgba(180,35,24,0)}100%{box-shadow:0 0 0 0 rgba(180,35,24,0)}}
.lvtop{margin:-22px -24px 20px;padding:18px 24px 22px;background:linear-gradient(135deg,#0f2342 0%,#17345c 60%,#1d3f6b 100%);color:#fff;border-bottom:3px solid var(--gold)}
.lvtop .lvhd{color:#b9c6d8;margin-bottom:16px}.lvtop .lvhd b{color:#ff8a80}.lvtop .lvdot{background:#ff5a4e}
.lvtop .kpis{margin:0;gap:12px}.lvtop .kpi{position:relative;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-top:0;border-radius:8px;padding:14px 16px 12px;overflow:hidden}
.lvtop .kpi::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:var(--c)}
.lvtop .kl{color:#b9c6d8;font-size:10px;line-height:1.35}.lvtop .kpi b{color:#fff;font-size:38px}.lvtop .kpi:first-child b{color:var(--c)}
.lvtop .kpi:nth-child(2) b{color:#ff8a80}
.lvtop .kv{display:flex;align-items:center;gap:12px}.lvtop .kv b{flex:none}.lvtop .kn{font-size:11.5px;line-height:1.4;max-width:30ch;color:#d6deea;font-style:italic}
.editing .lvtop .kn{min-width:6em}
.lvtop .kpi{display:flex;flex-direction:column;justify-content:space-between;gap:6px}
@media screen and (max-width:700px){.lvtop .kpis{grid-template-columns:1fr 1fr!important}}.lvfoot{font-size:11.5px;color:var(--mute);margin:14px 0 0}
.live .rv{animation:none}
.lyrs{display:flex;flex-wrap:wrap;gap:14px;align-items:center;padding:8px 12px;background:#fff;border-bottom:1px solid var(--rule);font-size:12px;color:var(--ink2)}.lyrs span{font-size:10px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--mute)}.lyrs label{display:inline-flex;gap:5px;align-items:center;cursor:pointer}
body:has(#ly-dots:not(:checked)) .lyr-dots,body:has(#ly-shade:not(:checked)) .lyr-shade,body:has(#ly-risk:not(:checked)) .lyr-risk,body:has(#ly-risk:not(:checked)) .lyr-riskkey{display:none}
.live .elhot{margin-bottom:10px}.live .htx p{font-size:12px;line-height:1.55}
`;
