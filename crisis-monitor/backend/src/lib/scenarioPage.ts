import { CSS, CSS2 } from "./reportPage";
import { IMPACT_AREAS, TYPE_LABEL, VIEWPOINT_LABEL, type StudyContent, type Storyline } from "./scenarioStudio";

/**
 * The scenario study as one page in the house style (lib/scenarioStudio.ts has the content and the method): the
 * seven stages in order, every chart drawn here and animated as it scrolls in, printable to an A4 PDF in the same
 * design.
 */

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f = (n: number) => (Math.round(n * 10) / 10).toString();
const NAVY = "#0d1b2a", GOLD = "#c9a227", INK = "#17202b", MUTE = "#6b7684", RULE = "#d9dee5";
const KIND_COLOR: Record<Storyline["kind"], string> = { baseline: "#1d4ed8", alternative: "#7c3aed", stress: "#b42318", opportunity: "#2e7d4f" };
const KIND_LABEL: Record<Storyline["kind"], string> = { baseline: "Baseline", alternative: "Alternative", stress: "Stress case", opportunity: "Opportunity" };
const SEV = ["#eef1f5", "#dcefe2", "#fff1c2", "#fcd9b8", "#f6a98f", "#d9362b"];
const PLAUS: Record<string, string> = { High: "#0f5132", Moderate: "#8a5a00", Low: "#7a271a" };
const STATUS: Record<string, string> = { "In place": "#2e7d4f", Partial: "#d99a0b", Gap: "#b42318" };
const RISK: Record<string, string> = { Low: "#2e7d4f", Moderate: "#d99a0b", High: "#b42318" };
const FIT: Record<string, string> = { Strong: "#2e7d4f", Partial: "#d99a0b", Weak: "#b42318" };
const PRIO: Record<string, string> = { Immediate: "#b42318", "Short term": "#e2611b", "Medium term": "#1d4ed8" };
const wrap = (t: string, n: number, max = 9) => {
  const out: string[] = [];
  let line = "";
  for (const w of t.split(/\s+/).filter(Boolean)) {
    if ((line + " " + w).trim().length > n && line) {
      out.push(line);
      line = w;
    } else line = (line + " " + w).trim();
  }
  if (line) out.push(line);
  return out.length > max ? [...out.slice(0, max - 1), out[max - 1] + "…"] : out;
};

/** Drivers on impact (up) and uncertainty (right): the top-right corner holds the critical uncertainties. */
function driverMatrix(c: StudyContent): string {
  const W = 620, H = 470, L = 60, B = 50, T = 20, R = 20;
  const x = (u: number) => L + ((u - 0.5) / 5) * (W - L - R), y = (i: number) => T + (1 - (i - 0.5) / 5) * (H - T - B);
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Drivers by impact and uncertainty">`];
  o.push(`<rect x="${f(x(3))}" y="${T}" width="${f(x(5.5) - x(3))}" height="${f(y(3) - T)}" fill="#b42318" fill-opacity=".07"/><text x="${W - R - 6}" y="${T + 16}" text-anchor="end" class="axh" fill="#b42318">CRITICAL UNCERTAINTIES</text>`);
  o.push(`<rect x="${L}" y="${T}" width="${f(x(3) - L)}" height="${f(y(3) - T)}" fill="${NAVY}" fill-opacity=".04"/><text x="${L + 6}" y="${T + 16}" class="axh">PREDETERMINED · PLAN FOR THEM</text>`);
  for (let k = 1; k <= 5; k++) {
    o.push(`<line x1="${f(x(k))}" x2="${f(x(k))}" y1="${T}" y2="${H - B}" stroke="${RULE}" stroke-dasharray="3 4"/><text x="${f(x(k))}" y="${H - B + 18}" text-anchor="middle" class="ax">${k}</text>`);
    o.push(`<line x1="${L}" x2="${W - R}" y1="${f(y(k))}" y2="${f(y(k))}" stroke="${RULE}" stroke-dasharray="3 4"/><text x="${L - 10}" y="${f(y(k) + 4)}" text-anchor="end" class="ax">${k}</text>`);
  }
  o.push(`<text x="${f((L + W - R) / 2)}" y="${H - 8}" text-anchor="middle" class="axh">UNCERTAINTY →</text><text transform="translate(16 ${f((T + H - B) / 2)}) rotate(-90)" text-anchor="middle" class="axh">IMPACT →</text>`);
  const placed: [number, number][] = [];
  c.drivers.forEach((d, i) => {
    let px = x(d.uncertainty), py = y(d.impact);
    for (let k = 1; k < 12 && placed.some(([a, b]) => Math.hypot(a - px, b - py) < 22); k++) [px, py] = [x(d.uncertainty) + 14 * Math.cos(k * 2.4) * Math.sqrt(k), y(d.impact) + 14 * Math.sin(k * 2.4) * Math.sqrt(k)];
    placed.push([px, py]);
    const crit = c.criticalUncertainties.some((u) => u.toLowerCase().includes(d.name.toLowerCase().slice(0, 12)) || d.name.toLowerCase().includes(u.toLowerCase().slice(0, 12)));
    const col = crit ? "#b42318" : d.trend === "rising" ? "#e2611b" : d.trend === "easing" ? "#2e7d4f" : NAVY;
    o.push(`<g class="pop" style="--i:${i}"><circle cx="${f(px)}" cy="${f(py)}" r="${crit ? 11 : 8}" fill="${col}" fill-opacity=".9" stroke="#fff" stroke-width="2"><title>${esc(`${d.name} (${d.domain}): impact ${d.impact}, uncertainty ${d.uncertainty}, ${d.trend}. ${d.note}`)}</title></circle><text x="${f(px)}" y="${f(py + 4)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">${i + 1}</text></g>`);
  });
  o.push(`</svg>`);
  return o.join("");
}

/** The cascade: connected effects laid out left to right by depth, each link labelled. */
function cascadeSvg(s: Storyline, idx: number): string {
  if (!s.cascade.length) return "";
  const nodes = [...new Set(s.cascade.flatMap((e) => [e.from, e.to]))];
  const depth = new Map(nodes.map((n) => [n, 0]));
  for (let k = 0; k < nodes.length; k++) for (const e of s.cascade) if (depth.get(e.to)! < depth.get(e.from)! + 1 && depth.get(e.from)! < 5) depth.set(e.to, depth.get(e.from)! + 1);
  const cols = Math.max(...depth.values()) + 1;
  const byCol = Array.from({ length: cols }, (_, k) => nodes.filter((n) => depth.get(n) === k));
  const W = 1080, BW = 190, rowsMax = Math.max(...byCol.map((x) => x.length));
  const H = Math.max(180, rowsMax * 78 + 30);
  const pos = new Map<string, [number, number]>();
  byCol.forEach((list, k) => list.forEach((n, j) => pos.set(n, [20 + (k * (W - 40 - BW)) / Math.max(1, cols - 1), (H / (list.length + 1)) * (j + 1)])));
  const col = KIND_COLOR[s.kind];
  const labels: string[] = [];
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Cascade of connected effects"><defs><marker id="ca${idx}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${col}"/></marker></defs>`];
  s.cascade.forEach((e, i) => {
    const [x1, y1] = pos.get(e.from)!, [x2, y2] = pos.get(e.to)!;
    const sx = x1 + BW, ex = x2 - 2;
    const back = ex <= sx;
    const d = back ? `M${f(x1 + BW / 2)},${f(y1 + 22)} C${f(x1 + BW / 2)},${f(H - 6)} ${f(x2 + BW / 2)},${f(H - 6)} ${f(x2 + BW / 2)},${f(y2 + 22)}` : `M${f(sx)},${f(y1)} C${f((sx + ex) / 2)},${f(y1)} ${f((sx + ex) / 2)},${f(y2)} ${f(ex)},${f(y2)}`;
    o.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="2" stroke-opacity=".7" marker-end="url(#ca${idx})" pathLength="1" class="draw" style="animation-delay:${i * 120}ms"/>`);
    if (e.label && !back) {
      // The label above the link's middle, wrapped to the gap between the boxes, drawn after them so none covers it.
      const lines = wrap(e.label, Math.max(10, Math.floor((ex - sx) / 6)), 2);
      labels.push(lines.map((l, k) => `<text x="${f((sx + ex) / 2)}" y="${f((y1 + y2) / 2 - 8 - (lines.length - 1 - k) * 12)}" text-anchor="middle" font-size="10" font-style="italic" fill="${MUTE}" style="paint-order:stroke;stroke:#fff;stroke-width:4px">${esc(l)}</text>`).join(""));
    }
  });
  for (const [n, [x, y]] of pos) {
    const lines = wrap(n, 26, 2);
    const isRoot = depth.get(n) === 0, isLeaf = !s.cascade.some((e) => e.from === n);
    o.push(`<g class="pop"><rect x="${f(x)}" y="${f(y - 22)}" width="${BW}" height="44" rx="8" fill="${isRoot ? NAVY : isLeaf ? col : "#fff"}" stroke="${isRoot ? NAVY : col}" stroke-width="1.6"/>${lines.map((l, k) => `<text x="${f(x + BW / 2)}" y="${f(y - (lines.length - 1) * 7 + k * 14 + 4)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${isRoot || isLeaf ? "#fff" : INK}">${esc(l)}</text>`).join("")}</g>`);
  }
  o.push(...labels, `</svg>`);
  return o.join("");
}

/** The simulation: the distribution of events over the horizon, with the Lens's base rate for the same span. */
function simSvg(s: Storyline, months: number): string {
  if (!s.sim?.histogram.length) return "";
  const W = 520, H = 230, L = 40, B = 40, T = 26;
  const max = Math.max(1, ...s.sim.histogram.map((h) => h.n));
  const bw = (W - L - 10) / s.sim.histogram.length;
  const col = KIND_COLOR[s.kind];
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Simulated events over the horizon">`, `<text x="0" y="14" class="axh">SIMULATED EVENTS OVER ${months} MONTH${months === 1 ? "" : "S"} · 5,000 RUNS</text>`];
  const binOf = (v: number) => s.sim!.histogram.findIndex((h) => { const [a, b] = h.bin.split("–").map(Number); return v >= a && v <= (b ?? a); });
  s.sim.histogram.forEach((h, i) => {
    const hh = (h.n / max) * (H - T - B);
    o.push(`<rect x="${f(L + i * bw + 1)}" y="${f(H - B - hh)}" width="${f(bw - 2)}" height="${f(hh)}" fill="${col}" fill-opacity="${i === binOf(s.sim!.events.p50) ? 1 : 0.55}" class="grow" style="--i:${i}"><title>${esc(h.bin)} events: ${Math.round((h.n / 5000) * 100)}% of runs</title></rect>`);
    if (s.sim!.histogram.length <= 14 || i % 2 === 0) o.push(`<text x="${f(L + i * bw + bw / 2)}" y="${H - B + 14}" text-anchor="middle" class="ax" font-size="9.5">${esc(h.bin)}</text>`);
  });
  if (s.baseRate) {
    const expected = s.baseRate.perMonth * months;
    const bi = binOf(Math.round(expected));
    if (bi >= 0) {
      const bx = L + bi * bw + bw / 2;
      o.push(`<line x1="${f(bx)}" x2="${f(bx)}" y1="${T}" y2="${H - B}" stroke="${GOLD}" stroke-width="2.5" stroke-dasharray="5 4"/><text x="${f(Math.min(W - 120, bx + 4))}" y="${T + 10}" font-size="10.5" font-weight="800" fill="#8a6d00">Lens base rate: ${f(expected)}</text>`);
    }
  }
  o.push(`<text x="${L}" y="${H - 8}" class="ax">number of events · darker bar = median · gold = what the last 12 months would give</text></svg>`);
  return o.join("");
}

function baseRateSvg(s: Storyline): string {
  if (!s.baseRate?.months.length) return "";
  const W = 520, H = 150, L = 30, B = 30, T = 22;
  const max = Math.max(1, s.model.eventsPerMonth.max, ...s.baseRate.months.map((m) => m.n));
  const bw = (W - L - 10) / s.baseRate.months.length;
  const y = (v: number) => H - B - (v / max) * (H - T - B);
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Base rate by month">`, `<text x="0" y="12" class="axh">LENS BASE RATE · SAME KIND OF EVENT, LAST 12 MONTHS</text>`];
  s.baseRate.months.forEach((m, i) => {
    o.push(`<rect x="${f(L + i * bw + 2)}" y="${f(y(m.n))}" width="${f(bw - 4)}" height="${f(H - B - y(m.n))}" fill="${NAVY}" fill-opacity=".75" class="grow" style="--i:${i}"><title>${esc(m.month)}: ${m.n}</title></rect><text x="${f(L + i * bw + bw / 2)}" y="${H - B + 13}" text-anchor="middle" class="ax" font-size="9">${esc(m.month.slice(5))}</text>`);
  });
  const t = s.model.eventsPerMonth;
  o.push(`<rect x="${L}" y="${f(y(t.max))}" width="${W - L - 10}" height="${f(y(t.min) - y(t.max))}" fill="${KIND_COLOR[s.kind]}" fill-opacity=".1"/><line x1="${L}" x2="${W - 10}" y1="${f(y(t.likely))}" y2="${f(y(t.likely))}" stroke="${KIND_COLOR[s.kind]}" stroke-width="2"/><text x="${W - 12}" y="${f(y(t.likely) - 5)}" text-anchor="end" font-size="10.5" font-weight="800" fill="${KIND_COLOR[s.kind]}">storyline: ${t.likely}/month (${t.min}–${t.max})</text>`);
  o.push(`</svg>`);
  return o.join("");
}

export function studyHtml(c: StudyContent): string {
  const sp = c.spec;
  let sec = 0;
  const opener = (id: string, stage: string, title: string, lead = "") =>
    `<header class="op" id="${id}"><span class="no">${String(++sec).padStart(2, "0")}</span><div><span class="kick">${esc(stage)}</span><h2>${title}</h2>${lead ? `<p class="lead">${lead}</p>` : ""}</div></header>`;
  const stages = ["Definition & governance", "Framework & planning", "Assessment & measurement", "Validation & modelling", "Reporting", "Decisions & actions", "Process review"];

  const cover = `<section class="cover">
<div class="cvtop"><span>AFRILENS CONSULTING · THE LENS</span><span>FOR CLIENT USE · SCENARIO ANALYSIS</span></div>
<div class="cvmain"><div class="cvl"><span class="cvk">${esc(c.countryName)} · Scenario analysis · ${sp.horizonMonths}-month horizon</span><h1>${esc(c.title)}</h1><p class="cvd">${esc(sp.question)}</p></div>
<div class="cvr"><span class="cvlab">Storylines</span>${c.storylines.map((s) => `<span class="skc" style="--k:${KIND_COLOR[s.kind]}"><b>${esc(s.name)}</b><i>${esc(KIND_LABEL[s.kind])} · ${s.likelihood}%</i></span>`).join("")}<span class="cvnote">Plausible futures, not forecasts; percentages are indicative.</span></div></div>
<nav class="toc"><a href="#define">Definition</a><a href="#drivers">Drivers</a><a href="#storylines">Storylines</a><a href="#impacts">Impacts</a><a href="#validate">Validation</a><a href="#decide">Decisions</a><a href="#exercise">Exercise</a><a href="#review">Review</a></nav>
</section>`;

  const stageStrip = `<div class="stages rv">${stages.map((s, i) => `<div class="stg" style="--i:${i}"><b>${i + 1}</b><span>${esc(s)}</span></div>`).join("")}</div>`;
  const bl = `<section class="sec bl"><div class="bluf rv"><span class="tag">BOTTOM LINE</span><p>${esc(c.bottomLine)}</p></div>${stageStrip}
<div class="sgrid">${c.storylines
    .map((s, i) => `<a class="scard rv" href="#${s.id}" style="--k:${KIND_COLOR[s.kind]};--i:${i}"><span class="sk">${esc(KIND_LABEL[s.kind])}</span><b>${esc(s.name)}</b><div class="lk"><i style="--w:${s.likelihood}%"></i></div><span class="lv">${s.likelihood}% indicative · ${esc(s.plausibility)} plausibility</span><p>${esc(s.narrative.split(/(?<=\.)\s/)[0] ?? "")}</p></a>`)
    .join("")}</div></section>`;

  const define = `<section class="sec">${opener("define", "Stages 1–2 · Definition, governance, framework and planning", "The question and how it is answered")}
<div class="grid2"><div class="panel rv"><h4>DEFINITION</h4><table class="defs">
<tr><td><b>Question</b></td><td>${esc(sp.question)}</td></tr>${sp.scope ? `<tr><td><b>Scope</b></td><td>${esc(sp.scope)}</td></tr>` : ""}
<tr><td><b>Horizon</b></td><td>${sp.horizonMonths} months</td></tr><tr><td><b>Type</b></td><td>${esc(TYPE_LABEL[sp.type])}</td></tr><tr><td><b>Viewpoint</b></td><td>${esc(VIEWPOINT_LABEL[sp.viewpoint])}</td></tr>
<tr><td><b>Purposes</b></td><td>${esc(sp.purposes.join(", ") || "Strategic planning")}</td></tr>${sp.audience ? `<tr><td><b>For</b></td><td>${esc(sp.audience)}</td></tr>` : ""}${sp.organisation ? `<tr><td><b>Organisation</b></td><td>${esc(sp.organisation)}</td></tr>` : ""}</table></div>
<div class="panel rv"><h4>OBJECTIVES</h4><ol class="obj">${c.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ol><h4 style="margin-top:14px">EVIDENCE BROUGHT TO IT</h4><p class="meth2">${c.evidence.incidents} incidents over ${c.evidence.months} months in the Lens; ${c.evidence.escalations} escalations in the last 90 days; ${c.evidence.digests} daily digests${c.evidence.assessment ? `; the latest assessment ("${esc(c.evidence.assessment)}")` : ""}${sp.notes ? "; analyst and workshop input" : ""}.</p></div></div>
<div class="grid2"><div class="panel rv"><h4>WHO SHOULD TAKE PART</h4><table class="defs">${c.participants.map((p) => `<tr><td><b>${esc(p.role)}</b></td><td>${esc(p.why)}</td></tr>`).join("")}</table></div><div class="panel rv"><h4>METHOD</h4><p class="meth2">${esc(c.method)}</p>${sp.notes ? `<h4 style="margin-top:14px">ANALYST AND WORKSHOP INPUT</h4><p class="meth2">${esc(sp.notes)}</p>` : ""}</div></div></section>`;

  const drivers = `<section class="sec">${opener("drivers", "Stage 3 · Assessment", "Drivers and critical uncertainties", "The forces that shape the answer, rated for their impact on the question and how uncertain they are. The storylines differ along the critical uncertainties; the predetermined elements hold in all of them.")}
<div class="rgtop"><div class="panel rv">${driverMatrix(c)}</div><div class="panel rv"><h4>THE DRIVERS</h4><table class="drv">${c.drivers.map((d, i) => `<tr><td><b class="dn">${i + 1}</b></td><td><b>${esc(d.name)}</b> <span class="dom">${esc(d.domain)}</span><br><span class="dnote">${esc(d.note)}</span></td><td class="tr ${d.trend}">${d.trend === "rising" ? "▲" : d.trend === "easing" ? "▼" : "▶"}</td></tr>`).join("")}</table>
${c.criticalUncertainties.length ? `<div class="cu"><span class="tag">CRITICAL UNCERTAINTIES</span>${c.criticalUncertainties.map((u) => `<p>${esc(u)}</p>`).join("")}</div>` : ""}</div></div></section>`;

  const story = c.storylines
    .map((s, i) => {
      const col = KIND_COLOR[s.kind];
      const tr = s.tracking;
      return `<article class="story rv" id="${s.id}" style="--k:${col}">
<div class="shd"><span class="sk">${esc(KIND_LABEL[s.kind])}</span><span class="cf" style="--c:${PLAUS[s.plausibility]}">${esc(s.plausibility)} plausibility</span><span class="lv">${s.likelihood}% indicative</span>${tr ? `<span class="trk">Signposts seen since written: <b>${tr.seenToward}</b> toward · <b>${tr.seenAway}</b> away</span>` : ""}</div>
<h3>${esc(s.name)}</h3>
<div class="sbody"><div><p class="narr">${esc(s.narrative)}</p>
<h4>PATHWAY FROM TODAY</h4><ol class="path">${s.pathway.map((p) => `<li><b>${esc(p.when)}</b><span>${esc(p.event)}</span></li>`).join("")}</ol>
<h4>ASSUMPTIONS</h4><ul class="asm">${s.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>
<aside><h4>IMPACT ON THE ORGANISATION</h4><table class="imp">${s.impacts.map((m) => `<tr><td>${esc(m.area)}</td><td><span class="sev" style="--s:${SEV[m.severity]};color:${m.severity >= 4 ? "#fff" : INK}">${m.severity}</span></td><td>${esc(m.note)}</td></tr>`).join("")}</table>
<h4>SIGNPOSTS</h4><ul class="sgn">${s.signposts.map((g, k) => { const hit = tr?.hits.find((h) => h.index === k); return `<li class="${g.direction}${hit ? " seen" : ""}"><b>${g.direction === "toward" ? "▲ Toward" : "▼ Away"}</b> ${esc(g.text)}${hit ? `<em>Seen ${hit.seen.length}×, latest ${esc(hit.seen[0].day)}: ${esc(hit.seen[0].text.slice(0, 140))}</em>` : ""}</li>`; }).join("")}</ul></aside></div>
${s.cascade.length ? `<h4>CASCADE · CONNECTED EFFECTS</h4><div class="panel">${cascadeSvg(s, i)}</div>` : ""}
<h4>MODELLING · STAGE 4</h4><div class="grid2"><div class="panel">${simSvg(s, sp.horizonMonths)}<div class="pc">${[["Events", s.sim?.events], ["Disruption days", s.sim?.disruptionDays], ["Deaths", s.sim?.deaths]].map(([l, p]) => (p ? `<div><span>${l}</span><b>${(p as { p50: number }).p50}</b><i>P10 ${(p as { p10: number }).p10} · P90 ${(p as { p90: number }).p90}</i></div>` : "")).join("")}</div></div>
<div class="panel">${baseRateSvg(s)}${s.baseRate?.flag ? `<p class="flag">⚑ ${esc(s.baseRate.flag)}</p>` : `<p class="ok">✓ Calibrated: the storyline's ${s.model.eventsPerMonth.likely} events a month sits close enough to the Lens's base rate of ${s.baseRate?.perMonth ?? 0} (monthly range ${s.baseRate?.min ?? 0}–${s.baseRate?.max ?? 0}) for its pathway to explain the difference.</p>`}<p class="meth2">Kind of event: ${esc(s.model.categories.join(", ") || "all")}${s.model.regions.length ? ` in ${esc(s.model.regions.join(", "))}` : ""}. Each event disrupts ${s.model.disruptionDaysPerEvent.min}–${s.model.disruptionDaysPerEvent.max} days (most likely ${s.model.disruptionDaysPerEvent.likely}) and kills ${s.model.deathsPerEvent.min}–${s.model.deathsPerEvent.max} (most likely ${s.model.deathsPerEvent.likely}).</p></div></div></article>`;
    })
    .join("");
  const storylines = `<section class="sec ctx">${opener("storylines", "Stage 3 · Assessment and measurement", "The storylines", `${c.storylines.length} plausible futures over ${sp.horizonMonths} months, genuinely different and each internally consistent. They are not forecasts: they stretch thinking and test plans. Percentages are indicative.`)}${story}</section>`;

  const heat = `<section class="sec">${opener("impacts", "Stage 3 · Impact across the futures", "Where it would hurt", "Each storyline's impact on each part of the organisation, 1 (negligible) to 5 (severe): the rows that stay dark across the futures are where to act first.")}
<div class="panel rv wide"><table class="heat"><thead><tr><th>Area</th>${c.storylines.map((s) => `<th style="color:${KIND_COLOR[s.kind]}">${esc(s.name)}</th>`).join("")}<th>Worst</th></tr></thead><tbody>${IMPACT_AREAS.map((a, ri) => {
    const sev = c.storylines.map((s) => s.impacts.find((m) => m.area === a)?.severity ?? 1);
    return `<tr><td>${esc(a)}</td>${sev.map((v, i) => `<td><span class="hc" style="--s:${SEV[v]};--i:${ri * 0.6 + i};color:${v >= 4 ? "#fff" : INK}" title="${esc(c.storylines[i].impacts.find((m) => m.area === a)?.note ?? "")}">${v}</span></td>`).join("")}<td><b>${Math.max(...sev)}</b></td></tr>`;
  }).join("")}</tbody></table></div>
<div class="panel rv wide"><h4>CONTROLS AND GAPS</h4><table class="defs">${c.controls.map((x) => `<tr><td><span class="lvl" style="--l:${STATUS[x.status]}">${esc(x.status)}</span></td><td><b>${esc(x.control)}</b> — ${esc(x.note)}</td></tr>`).join("")}</table></div></section>`;

  const validate = `<section class="sec">${opener("validate", "Stage 4 · Validation", "The red team's challenge", "An independent review of the scenario set for the biases scenario work is prone to, and a check of every storyline against the Lens's measured base rates.")}
<div class="grid2"><div class="panel rv"><h4>BIAS REVIEW</h4><table class="defs">${c.validation.map((v) => `<tr><td><span class="lvl" style="--l:${RISK[v.risk]}">${esc(v.risk)}</span></td><td><b>${esc(v.bias)}.</b> ${esc(v.finding)}${v.correction ? `<br><i class="corr">Correction: ${esc(v.correction)}</i>` : ""}</td></tr>`).join("")}</table></div>
<div class="panel rv"><h4>THE STRONGEST CHALLENGE</h4><p class="chal">${esc(c.challenge)}</p><h4 style="margin-top:14px">PLAUSIBILITY AGAINST THE EVIDENCE</h4><p class="meth2">${esc(c.plausibilityCheck)}</p></div></div></section>`;

  const decide = `<section class="sec">${opener("decide", "Stage 6 · Decision-making and actions", "Options and actions", "Options weighed across all the futures: the strongest hold up whichever storyline unfolds. Actions carry an owner, a priority and the trigger that should set them off.")}
<div class="panel rv wide"><h4>OPTIONS</h4><table class="opt"><thead><tr><th>Option</th><th>For</th><th>Against</th><th>Robust across futures</th></tr></thead><tbody>${c.options.map((o) => `<tr><td><b>${esc(o.option)}</b></td><td>${esc(o.pros)}</td><td>${esc(o.cons)}</td><td><span class="lvl" style="--l:${FIT[o.fit]}">${esc(o.fit)}</span></td></tr>`).join("")}</tbody></table></div>
<div class="panel rv wide"><h4>ACTIONS</h4><table class="opt"><thead><tr><th>Priority</th><th>Action</th><th>Owner</th><th>Trigger</th></tr></thead><tbody>${c.actions.map((a) => `<tr><td><span class="lvl" style="--l:${PRIO[a.priority]}">${esc(a.priority)}</span></td><td><b>${esc(a.action)}</b></td><td>${esc(a.owner)}</td><td>${esc(a.trigger)}</td></tr>`).join("")}</tbody></table></div></section>`;

  const ex = c.exercise;
  const exercise = ex.injects.length
    ? `<section class="sec ctx">${opener("exercise", "Resilience · tabletop exercise", esc(ex.title || "Exercise pack"), "A desktop exercise built on the stress storyline, to test the crisis, continuity and communication plans. Run it with the response team and role-players; the expected responses are for the facilitator.")}
<div class="grid2"><div class="panel rv"><h4>OBJECTIVES</h4><ol class="obj">${ex.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ol></div><div class="panel rv"><h4>ROLES</h4><ul class="roles">${ex.roles.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div></div>
<ol class="inj">${ex.injects.map((x, i) => `<li class="rv" style="--i:${i}"><span class="it">${esc(x.time)}</span><div><b>${esc(x.inject)}</b>${x.questions.length ? `<ul>${x.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>` : ""}<p class="exp"><span>Expected</span> ${esc(x.expected)}</p></div></li>`).join("")}</ol>
<div class="panel rv"><h4>DEBRIEF</h4><ol class="obj">${ex.debrief.map((d) => `<li>${esc(d)}</li>`).join("")}</ol></div></section>`
    : "";

  const drift = c.storylines.map((s) => ({ s, t: s.tracking })).filter((x) => x.t);
  const review = `<section class="sec">${opener("review", "Stage 7 · Process review", "Keeping it current", "Scenarios are only useful while they are current. The Lens checks every signpost against new incidents; a run of signposts toward one storyline, or a trigger below, calls for an earlier review.")}
<div class="grid2"><div class="panel rv"><h4>NEXT REVIEW</h4><p class="nr">${esc(c.review.next)}</p><h4 style="margin-top:12px">REVIEW EARLIER IF</h4><ul class="roles">${c.review.triggers.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>
<div class="panel rv"><h4>SIGNPOST DRIFT SINCE ${esc(c.generatedAt.slice(0, 10))}</h4>${drift.length ? `<table class="defs">${drift.map(({ s, t }) => `<tr><td><b style="color:${KIND_COLOR[s.kind]}">${esc(s.name)}</b></td><td><span class="dr"><i class="tw" style="--w:${(t!.seenToward / Math.max(1, s.signposts.filter((g) => g.direction === "toward").length)) * 100}%"></i></span> ${t!.seenToward} of ${s.signposts.filter((g) => g.direction === "toward").length} toward · ${t!.seenAway} of ${s.signposts.filter((g) => g.direction === "away").length} away</td></tr>`).join("")}</table>` : `<p class="meth2">Tracked from the day after the study is written.</p>`}
<h4 style="margin-top:12px">SCENARIOS TO BUILD NEXT</h4><ul class="roles">${c.review.additionalScenarios.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div></div></section>`;

  const closing = `<section class="sec closing"><p class="made">This report is machine researched and analyst curated to ensure accuracy and alignment with reality.</p>
<p class="meth">Scenarios are plausible alternative futures built from incomplete information to stretch thinking and test plans; they are not predictions. Method after the seven-stage framework of scenario analysis practice: definition, framework, assessment, validation, reporting, decision and review.${c.edited ? ` Edited by the analyst on ${esc(c.edited.at.slice(0, 10))}.` : ""}${c.trackedAt ? ` Signposts checked ${esc(c.trackedAt.slice(0, 10))}.` : ""}</p>
<p class="brand">Afrilens Consulting · Nairobi · afrilensconsulting.com</p></section>`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.countryName)} scenario analysis — ${esc(c.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400&display=swap" rel="stylesheet">
<style>${CSS}${CSS2}${SCSS}</style></head><body><main>${cover}${bl}${define}${drivers}${storylines}${heat}${validate}${decide}${exercise}${review}${closing}</main></body></html>`;
}

const SCSS = `
.skc{display:block;border-left:4px solid var(--k);padding:4px 10px;margin:4px 0;background:rgba(255,255,255,.06)}.skc b{display:block;font-size:13.5px;color:#fff}.skc i{font-style:normal;font-size:11px;color:#9fb2c8}
.stages{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin:6px 0 22px}.stg{background:var(--navy);color:#e6edf6;padding:10px 10px 12px;position:relative;clip-path:polygon(0 0,92% 0,100% 50%,92% 100%,0 100%,6% 50%)}.stg b{display:block;font-family:var(--serif);font-size:22px;color:var(--gold)}.stg span{font-size:11px;font-weight:600;line-height:1.3;display:block}
.sgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}.scard{display:block;text-decoration:none;color:var(--ink);background:#fff;border:1px solid var(--rule);border-top:5px solid var(--k);padding:14px 16px;transition:.15s}.scard:hover{box-shadow:0 8px 24px rgba(13,27,42,.1)}
.sk{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;font-weight:800;color:var(--k)}.scard b{display:block;font-family:var(--serif);font-size:20px;margin:4px 0 8px}.lk{height:7px;background:#eef1f5;border-radius:4px;overflow:hidden}.lk i{display:block;height:100%;width:var(--w);background:var(--k);animation:barw 1.2s both}.lv{font-size:11.5px;color:var(--mute);font-weight:600}.scard p{font-size:13px;line-height:1.5;margin:8px 0 0;color:var(--ink2)}
.obj{margin:0;padding-left:20px}.obj li{font-size:14px;line-height:1.55;margin:4px 0}.roles{margin:0;padding-left:18px}.roles li{font-size:13.5px;line-height:1.5;margin:3px 0}
.drv td{padding:6px 6px;border-top:1px solid #eef1f5;vertical-align:top;font-size:13px}.dn{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--navy);color:#fff;font-size:11px}.dom{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);font-weight:800}.dnote{color:var(--ink2);font-size:12.5px}.tr{font-weight:900}.tr.rising{color:#b42318}.tr.easing{color:#2e7d4f}.tr.steady{color:var(--mute)}
.cu{margin-top:12px;background:#fde8e6;border-left:4px solid #b42318;padding:10px 14px}.cu .tag{color:#b42318}.cu p{margin:6px 0 0;font-size:13.5px;font-weight:600}
.story{border-top:3px solid var(--k);padding:22px 0 28px}.shd{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.trk{font-size:12px;color:var(--ink2);background:#f1f4f8;padding:3px 10px;border-radius:999px}
.story h3{font-family:var(--serif);font-size:30px;margin:8px 0 12px}.sbody{display:grid;grid-template-columns:1fr 400px;gap:28px}.narr{font-family:var(--serif);font-size:17px;line-height:1.7;margin:0 0 16px}
.path{list-style:none;margin:0 0 14px;padding:0;border-left:3px solid var(--k)}.path li{position:relative;padding:4px 0 10px 18px}.path li:before{content:"";position:absolute;left:-8px;top:8px;width:13px;height:13px;border-radius:50%;background:#fff;border:3px solid var(--k)}.path b{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--k)}.path span{font-size:14px;line-height:1.5}
.asm{margin:0;padding-left:18px}.asm li{font-size:13.5px;line-height:1.5;margin:3px 0}
.imp td{padding:5px 4px;border-top:1px solid #eef1f5;font-size:12px;vertical-align:top}.imp td:first-child{font-weight:700;width:120px}.sev{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:4px;background:var(--s);font-weight:900}
.sgn{list-style:none;margin:0;padding:0}.sgn li{font-size:12.5px;line-height:1.45;padding:7px 10px;margin:5px 0;border-left:3px solid #d9dee5;background:#fafbfc}.sgn li.toward b{color:#b42318}.sgn li.away b{color:#2e7d4f}.sgn li.seen{border-left-color:var(--gold);background:#fff8e6}.sgn em{display:block;font-style:normal;font-size:11px;color:#8a6d00;margin-top:4px}
.pc{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px}.pc div{background:var(--paper);padding:8px 10px;border:1px solid var(--rule)}.pc span{font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);font-weight:800;display:block}.pc b{font-family:var(--serif);font-size:26px;display:block}.pc i{font-style:normal;font-size:11px;color:var(--mute)}
.flag{background:#fde8e6;border-left:4px solid #b42318;padding:8px 12px;font-size:12.5px;margin:8px 0;color:#7a271a}.ok{background:#e5f3ea;border-left:4px solid #2e7d4f;padding:8px 12px;font-size:12.5px;margin:8px 0;color:#0f5132}
.heat th{font-size:11px;letter-spacing:.06em;padding:8px 6px;text-align:center}.heat th:first-child,.heat td:first-child{text-align:left;font-weight:700;font-size:13px}.heat td{text-align:center;padding:4px;border-top:1px solid #eef1f5}.hc{display:inline-grid;place-items:center;width:58px;height:32px;border-radius:4px;background:var(--s);font-weight:900;animation:pop .5s both;animation-delay:calc(var(--i)*40ms)}
.corr{color:#0f5132;font-size:12.5px}.chal{font-family:var(--serif);font-size:16.5px;line-height:1.65;margin:0}
.opt th{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);padding:8px;text-align:left}.opt td{padding:9px 8px;border-top:1px solid #eef1f5;font-size:13px;vertical-align:top;line-height:1.5}
.inj{list-style:none;margin:16px 0;padding:0}.inj>li{display:grid;grid-template-columns:110px 1fr;gap:16px;padding:14px 0;border-top:1px solid var(--rule)}.it{font-family:var(--serif);font-size:20px;font-weight:700;color:#b42318}.inj b{font-size:15px;line-height:1.5}.inj ul{margin:6px 0;padding-left:18px}.inj ul li{font-size:13.5px;margin:2px 0}.exp{background:#f1f4f8;padding:8px 12px;font-size:13px;margin:6px 0 0}.exp span{font-size:10px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:var(--navy);margin-right:6px}
.nr{font-family:var(--serif);font-size:24px;margin:0}.dr{display:inline-block;width:120px;height:8px;background:#eef1f5;border-radius:4px;overflow:hidden;vertical-align:middle}.dr .tw{display:block;height:100%;width:var(--w);background:#b42318}
@media (max-width:900px){.stages{grid-template-columns:repeat(4,1fr)}.sbody{grid-template-columns:1fr}.inj>li{grid-template-columns:1fr}}
@media print{.stages{grid-template-columns:repeat(7,1fr)}.sbody{grid-template-columns:1fr 330px}.story,.inj>li,.scard{break-inside:avoid}}
`;
