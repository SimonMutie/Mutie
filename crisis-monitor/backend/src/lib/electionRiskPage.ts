import { attr } from "./editMode";
import { esc, f, wrapWords } from "./reportPage";
import {
  CLASS_COLOR,
  classOf,
  convergenceOf,
  monthSummary,
  PATHWAYS,
  QUADRANTS,
  quadrantOf,
  RISK_BY_ID,
  RISKS,
  scoreOf,
  type RiskMatrix,
  type RiskPoint,
} from "./electionRisk";

/** The Electoral Risk Observatory page of the election report (lib/electionRisk.ts). CSS-only interaction: no script. */

const W = 1000, H = 730;
const X0 = 86, X1 = 972, Y0 = 34, Y1 = 646;
const X = (v: number) => X0 + (v / 10) * (X1 - X0);
const Y = (v: number) => Y1 - (v / 10) * (Y1 - Y0);
const monthName = (m: string, long = false) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" });
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const QTINT: Record<string, string> = { q1: "#1f8a5b", q2: "#c98a0c", q3: "#d9561a", q4: "#c0262d" };
const KIND_LABEL = { incident: "Incident", statement: "Statement", development: "Development" } as const;
const THEME_LABEL: Record<string, string> = { political: "Political statement", institutional: "Institutional statement", government: "Government position", process: "Electoral process", deadline: "Deadline", procurement: "Procurement and technology", contestation: "Contestation", incident: "Incident" };
const THEMES = ["political", "institutional", "government", "process", "deadline", "procurement", "contestation"];
const themeOf = (p: RiskPoint) => THEME_LABEL[p.theme ?? ""] ?? KIND_LABEL[p.kind];

function hoverCard(pid: string, x: number, y: number, color: string, kicker: string, title: string, body: string) {
  const tl = wrapWords(title, 44), bl = wrapWords(body, 54, 10);
  const cw = 370, ch = 42 + tl.length * 16 + bl.length * 14;
  const bx = x + 18 + cw > W ? x - 18 - cw : x + 18;
  const by = Math.max(6, Math.min(H - ch - 6, y - ch / 2));
  return {
    svg:
      `<g class="rqcard" id="${pid}c"><rect x="${f(bx)}" y="${f(by)}" width="${cw}" height="${f(ch)}" rx="9" fill="#08111f" fill-opacity=".97" stroke="${color}"/><rect x="${f(bx)}" y="${f(by)}" width="5" height="${f(ch)}" rx="2" fill="${color}"/>` +
      `<text x="${f(bx + 15)}" y="${f(by + 18)}" font-size="9.5" font-weight="800" letter-spacing="1.3" fill="${color}">${esc(kicker.toUpperCase())}</text>` +
      tl.map((l, k) => `<text x="${f(bx + 15)}" y="${f(by + 36 + k * 16)}" font-size="12.5" font-weight="700" fill="#fff">${esc(l)}</text>`).join("") +
      bl.map((l, k) => `<text x="${f(bx + 15)}" y="${f(by + 40 + tl.length * 16 + k * 14)}" font-size="10.8" fill="#c9d6e8">${esc(l)}</text>`).join("") +
      `</g>`,
    css: `.rq:has(#${pid}:hover) #${pid}c,.rq:has(#${pid}:focus) #${pid}c`,
  };
}

function marker(p: RiskPoint, x: number, y: number, r: number, color: string): string {
  const stroke = p.verified ? `stroke="#fff" stroke-width="1.6"` : `stroke="#fff" stroke-width="1.4" stroke-dasharray="2.4 2"`;
  const fill = `fill="${color}" fill-opacity="${p.verified ? 1 : 0.6}"`;
  if (p.kind === "statement") return `<path d="M${f(x)} ${f(y - r * 1.25)}L${f(x + r * 1.25)} ${f(y)}L${f(x)} ${f(y + r * 1.25)}L${f(x - r * 1.25)} ${f(y)}Z" ${fill} ${stroke}/>`;
  if (p.kind === "development") return `<rect x="${f(x - r * 0.95)}" y="${f(y - r * 0.95)}" width="${f(r * 1.9)}" height="${f(r * 1.9)}" rx="2" ${fill} ${stroke}/>`;
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" ${fill} ${stroke}/>`;
}

/** The quadrant: the four environments, every point with its card, each month's centre and the drift between them. */
export function quadrantSvg(m: RiskMatrix, editable = false): string {
  const months = monthSummary(m.points);
  const last = months[months.length - 1]?.month ?? "";
  // data-frame: the plot's edges, for dragging points while editing (lib/editMode.ts).
  const o: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="rqsvg" role="img" aria-label="Electoral risk quadrant" data-frame="${X0},${X1},${Y0},${Y1}">`];
  o.push(`<defs>` +
    QUADRANTS.map((q) => {
      const cx = q.id === "q1" || q.id === "q3" ? "0%" : "100%", cy = q.id === "q3" || q.id === "q4" ? "0%" : "100%";
      return `<radialGradient id="rg${q.id}" cx="${cx}" cy="${cy}" r="120%"><stop offset="0" stop-color="${QTINT[q.id]}" stop-opacity=".55"/><stop offset=".7" stop-color="${QTINT[q.id]}" stop-opacity=".08"/><stop offset="1" stop-color="${QTINT[q.id]}" stop-opacity="0"/></radialGradient>`;
    }).join("") +
    `<marker id="rqarr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#f3d77a"/></marker>` +
    `<linearGradient id="rqdiag" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".22"/></linearGradient></defs>`);
  o.push(`<rect width="${W}" height="${H}" fill="#0b1626"/>`);
  const xm = X(5), ym = Y(5);
  const cells: Record<string, [number, number, number, number]> = { q1: [X0, ym, xm, Y1], q2: [xm, ym, X1, Y1], q3: [X0, Y0, xm, ym], q4: [xm, Y0, X1, ym] };
  for (const q of QUADRANTS) {
    const [a, b, c, d] = cells[q.id];
    o.push(`<rect x="${a}" y="${b}" width="${f(c - a)}" height="${f(d - b)}" fill="url(#rg${q.id})"/>`);
  }
  // Grid, the axes and the diagonal of convergence.
  for (let v = 1; v < 10; v++) if (v !== 5) o.push(`<line x1="${f(X(v))}" x2="${f(X(v))}" y1="${Y0}" y2="${Y1}" stroke="#fff" stroke-opacity=".04"/><line x1="${X0}" x2="${X1}" y1="${f(Y(v))}" y2="${f(Y(v))}" stroke="#fff" stroke-opacity=".04"/>`);
  o.push(`<line x1="${f(xm)}" x2="${f(xm)}" y1="${Y0}" y2="${Y1}" stroke="#fff" stroke-opacity=".28" stroke-dasharray="5 5"/><line x1="${X0}" x2="${X1}" y1="${f(ym)}" y2="${f(ym)}" stroke="#fff" stroke-opacity=".28" stroke-dasharray="5 5"/>`);
  o.push(`<line x1="${X0}" y1="${Y1}" x2="${X1}" y2="${Y0}" stroke="url(#rqdiag)" stroke-width="2"/><text transform="translate(${f(X(8.25))} ${f(Y(8.25) + 18)}) rotate(-34.6)" font-size="9.5" font-weight="700" letter-spacing="2" fill="#fff" fill-opacity=".35" text-anchor="middle">CONVERGENCE</text>`);
  o.push(`<rect x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" fill="none" stroke="#fff" stroke-opacity=".18"/>`);
  // The environments' names, in their outer corners.
  for (const q of QUADRANTS) {
    const right = q.id === "q2" || q.id === "q4", top = q.id === "q3" || q.id === "q4";
    const tx = right ? X1 - 16 : X0 + 16, anchor = right ? "end" : "start";
    const ty = top ? Y0 + 28 : Y1 - 38;
    const n = m.points.filter((p) => p.day.startsWith(last) && quadrantOf(p.x, p.y) === q.id).length;
    o.push(
      `<text x="${tx}" y="${ty}" text-anchor="${anchor}" font-size="10" font-weight="800" letter-spacing="2.2" fill="${QTINT[q.id]}" fill-opacity=".95">QUADRANT ${q.n} · ${n} IN ${esc(monthName(last).toUpperCase())}</text>` +
        `<text x="${tx}" y="${ty + 24}" text-anchor="${anchor}" font-family="Source Serif 4,Georgia,serif" font-size="22" font-weight="700" fill="#fff" fill-opacity=".9">${esc(q.name)}</text>`
    );
  }
  // Axis titles.
  o.push(
    `<text x="${f((X0 + X1) / 2)}" y="${H - 34}" text-anchor="middle" font-size="11" font-weight="800" letter-spacing="2.4" fill="#f3d77a">POLITICAL AND INSTITUTIONAL DESTABILISATION →</text>` +
      `<text x="${X0}" y="${H - 52}" font-size="10" fill="#9fb2c8">Manageable contestation</text><text x="${X1}" y="${H - 52}" text-anchor="end" font-size="10" fill="#9fb2c8">Breakdown of trust, coordination or legitimacy</text>` +
      `<text transform="translate(30 ${f((Y0 + Y1) / 2)}) rotate(-90)" text-anchor="middle" font-size="11" font-weight="800" letter-spacing="2.4" fill="#f3d77a">SECURITY ESCALATION →</text>` +
      `<text transform="translate(52 ${Y1}) rotate(-90)" font-size="10" fill="#9fb2c8">Contained incidents</text><text transform="translate(52 ${Y0}) rotate(-90)" text-anchor="end" font-size="10" fill="#9fb2c8">Sustained, dispersed violence</text>`
  );
  // Each month's centre of gravity, joined in order.
  if (months.length) {
    const pts = months.map((s) => [X(s.x), Y(s.y)] as const);
    if (pts.length > 1) o.push(`<path d="M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join("L")}" fill="none" stroke="#f3d77a" stroke-width="2.4" stroke-dasharray="1 0" marker-end="url(#rqarr)" opacity=".95"/>`);
    const placed: [number, number][] = [];
    months.forEach((s, k) => {
      const [x, y] = pts[k];
      const isLast = k === months.length - 1;
      // The month's label beside its centre, moved down until it clears the labels already drawn.
      let ly = y;
      while (placed.some(([px, py]) => Math.abs(px - x) < 130 && Math.abs(py - ly) < 23)) ly += 24;
      placed.push([x, ly]);
      o.push(`<g class="rqc"><circle cx="${f(x)}" cy="${f(y)}" r="${isLast ? 12 : 9}" fill="none" stroke="#f3d77a" stroke-width="${isLast ? 3 : 2}"/><circle cx="${f(x)}" cy="${f(y)}" r="3" fill="#f3d77a"/>` +
        (ly !== y ? `<line x1="${f(x + 8)}" y1="${f(y + 6)}" x2="${f(x + 16)}" y2="${f(ly - 6)}" stroke="#f3d77a" stroke-opacity=".7"/>` : "") +
        `<rect x="${f(x + 14)}" y="${f(ly - 11)}" width="${f(monthName(s.month).length * 7.5 + 46)}" height="20" rx="10" fill="#f3d77a"${isLast ? "" : ` fill-opacity=".8"`}/><text x="${f(x + 23)}" y="${f(ly + 3.5)}" font-size="10.5" font-weight="800" fill="#0b1626">${esc(monthName(s.month))} · ${s.n}</text></g>`);
    });
  }
  // The points: the latest month in full, the earlier months smaller and fainter.
  const css: string[] = [];
  const cards: string[] = [];
  m.points.forEach((p, i) => {
    const pid = `rq${i}`;
    const x = X(p.x), y = Y(p.y);
    const risk = RISK_BY_ID[p.risk] ?? RISKS[3];
    const cur = p.day.startsWith(last);
    // While editing, a statement or development can be dragged to a new place; one awaiting approval wears a gold ring.
    const movable = editable && p.theme !== "incident";
    const ring = editable && p.pending ? `<circle cx="${f(x)}" cy="${f(y)}" r="11" fill="none" stroke="#f3d77a" stroke-width="1.6" stroke-dasharray="3 2.5"/>` : "";
    o.push(`<g id="${pid}" class="rqhv pt m${p.day.slice(0, 7)} r${p.risk}${cur ? "" : " old"}${movable ? " drag" : ""}" tabindex="0" style="--i:${Math.min(i, 80)}"${movable ? ` data-drag="rp.${esc(p.id)}" data-x="${f(x)}" data-y="${f(y)}"` : ""}><circle cx="${f(x)}" cy="${f(y)}" r="13" fill="transparent"/>${ring}${marker(p, x, y, cur ? 7 : 5.2, risk.color)}</g>`);
    const c = hoverCard(pid, x, y, risk.color, `${dayName(p.day)} · ${themeOf(p)} · ${risk.short}${editable && p.pending ? " · awaiting approval" : ""}`, p.title, `${p.detail}${p.why ? ` Placed here: ${p.why}` : ""} Confidence ${p.confidence.toLowerCase()}, ${p.verified ? "independently verified" : "not independently verified"}.${p.source ? ` Source: ${p.source}.` : ""}`);
    cards.push(c.svg);
    css.push(c.css);
  });
  o.push(cards.join(""));
  o.push(`</svg>`);
  return `<style>.rqcard{opacity:0;pointer-events:none;transition:opacity .12s}.rqhv{cursor:pointer;outline:none}${css.length ? `${css.join(",")}{opacity:1}` : ""}@media print{.rqcard{display:none}}</style>${o.join("")}`;
}

/** The month filter and the risk switches: plain inputs read by CSS, so the page needs no script. */
function filters(m: RiskMatrix): { html: string; css: string } {
  const months = monthSummary(m.points).map((s) => s.month);
  const used = RISKS.filter((r) => m.points.some((p) => p.risk === r.id));
  const html =
    `<div class="rqf"><div class="rqfm"><span>Show</span><input type="radio" name="rqm" id="rqm-all" checked><label for="rqm-all">All months</label>${months.map((x) => `<input type="radio" name="rqm" id="rqm-${x}"><label for="rqm-${x}">${esc(monthName(x, true))}</label>`).join("")}</div>` +
    `<div class="rqfr">${used.map((r) => `<input type="checkbox" id="rqr-${r.id}" checked><label for="rqr-${r.id}" style="--c:${r.color}"><i></i>${r.n}. ${esc(r.short)}</label>`).join("")}</div></div>`;
  const css =
    months.map((x) => `.rq:has(#rqm-${x}:checked) .pt:not(.m${x}){opacity:.07}.rq:has(#rqm-${x}:checked) .pt.m${x}{opacity:1}`).join("") +
    used.map((r) => `.rq:has(#rqr-${r.id}:not(:checked)) .pt.r${r.id}{display:none}`).join("");
  return { html, css };
}

type Edit = ReturnType<typeof attr>;

/** Each month: a small quadrant of how its points spread, which way the centre moved, and the month's written reading. */
function monthReadings(m: RiskMatrix, E: boolean, A: Edit): string {
  const months = monthSummary(m.points);
  if (!months.length) return "";
  const cell = (s: (typeof months)[number], q: (typeof QUADRANTS)[number]) => {
    const n = s.by[q.id], share = s.n ? n / s.n : 0;
    return `<div class="rqmc" style="--c:${QTINT[q.id]};--a:${f(0.1 + share * 0.9)}"><b>${n}</b><span>${Math.round(share * 100)}%</span></div>`;
  };
  const drift = (a: (typeof months)[number], b: (typeof months)[number]) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const parts = [dy > 0.25 ? "more violent" : dy < -0.25 ? "less violent" : "", dx > 0.25 ? "more institutionally strained" : dx < -0.25 ? "less institutionally strained" : ""].filter(Boolean);
    const text = parts.length ? parts.join(", ") : "little change";
    const arrow = dx > 0.25 && dy > 0.25 ? "↗" : dx > 0.25 && dy < -0.25 ? "↘" : dx < -0.25 && dy > 0.25 ? "↖" : dx < -0.25 && dy < -0.25 ? "↙" : dx > 0.25 ? "→" : dx < -0.25 ? "←" : dy > 0.25 ? "↑" : dy < -0.25 ? "↓" : "•";
    return `<span class="rqdrc${dx + dy > 0.4 ? " worse" : dx + dy < -0.4 ? " better" : ""}"><b>${arrow}</b> On ${esc(monthName(a.month))}: ${esc(text)} <em>(${dx >= 0 ? "+" : ""}${dx.toFixed(1)} institutional, ${dy >= 0 ? "+" : ""}${dy.toFixed(1)} security)</em></span>`;
  };
  const readings = new Map((m.months ?? []).map((r) => [r.month, r]));
  return `<div class="rqmr">${months
    .map((s, k) => {
      const r = readings.get(s.month);
      const grid = `<div class="rqmg">${cell(s, QUADRANTS[2])}${cell(s, QUADRANTS[3])}${cell(s, QUADRANTS[0])}${cell(s, QUADRANTS[1])}</div>`;
      const inc = m.points.filter((p) => p.day.startsWith(s.month) && p.theme === "incident").length;
      const card = `<div class="rqm"><h5>${esc(monthName(s.month, true))}</h5><span class="rqmn">${s.n} points · ${inc} incidents · ${s.n - inc} developments</span>${grid}<span class="rqmk">Top: Q3, Q4 · bottom: Q1, Q2</span><span class="rqmn">Centre ${s.x.toFixed(1)} institutional · ${s.y.toFixed(1)} security</span></div>`;
      const paras = r?.paragraphs.length ? r.paragraphs : E ? [""] : [];
      const text =
        `<div class="rqmt">${k ? drift(months[k - 1], s) : `<span class="rqdrc">The first month of the series</span>`}` +
        (r?.headline || E ? `<h4${A.edit(`rm.${s.month}.headline`)}>${esc(r?.headline ?? "")}</h4>` : "") +
        (paras.length ? paras.map((p, j) => `<p${A.edit(`rm.${s.month}.${j}`)}>${esc(p)}</p>`).join("") : `<p class="rqpend">This month's reading is being written from its points; it appears here within the hour.</p>`) +
        `</div>`;
      return `<article class="rqmrow rv" style="--i:${k}">${card}${text}</article>`;
    })
    .join("")}</div>`;
}

/**
 * The statements and developments on the quadrant, newest first, editable in full and awaiting the analyst's approval
 * (only approved ones are published). The incidents come from the violence map and sit in security deterioration.
 */
function pointsLog(m: RiskMatrix, E: boolean, A: Edit): string {
  const pts = m.points.filter((p) => p.theme !== "incident").sort((a, b) => b.day.localeCompare(a.day));
  const incidents = m.points.length - pts.length;
  if (!pts.length && !E) return "";
  const riskIds = RISKS.map((r) => r.id);
  const row = (p: RiskPoint) => {
    const id = esc(p.id);
    const risk = RISK_BY_ID[p.risk];
    const q = QUADRANTS.find((x) => x.id === quadrantOf(p.x, p.y))!;
    const ed = (field: string) => (E ? A.edit(`rp.${p.id}.${field}`) : "");
    const cyc = (field: string, value: string, opts: string[], show?: string[]) => (E ? A.cycle(`rp.${p.id}.${field}`, value, opts, show) : "");
    return `<tr${E ? ` data-evrow="rp:${id}"` : ""} class="${E && p.pending ? "pend" : ""}"><td class="rqld"><b${ed("day")}>${esc(p.day)}</b>${E ? `<span class="rqap${p.pending ? "" : " ok"}"${cyc("approved", p.pending ? "No" : "Yes", ["No", "Yes"], ["Awaiting approval", "Approved"])}>${p.pending ? "Awaiting approval" : "Approved"}</span>` : ""}</td>` +
      `<td><span class="rqth"${cyc("theme", p.theme ?? "process", THEMES, THEMES.map((t) => THEME_LABEL[t]))}>${esc(themeOf(p))}</span><span class="rqsub"${cyc("kind", p.kind, ["statement", "development"], ["Statement", "Development"])}>${esc(KIND_LABEL[p.kind])}</span></td>` +
      `<td><b class="rqlt"${ed("title")}>${esc(p.title)}</b><span class="rqldt"${ed("detail")}>${esc(p.detail)}</span>${p.why || E ? `<span class="rqlw">Placed: <i${ed("why")}>${esc(p.why)}</i></span>` : ""}</td>` +
      `<td><span class="rqrk" style="--c:${risk.color}"${cyc("risk", p.risk, riskIds, RISKS.map((r) => r.short))}>${risk.n}. ${esc(risk.short)}</span></td>` +
      `<td class="rqxy"><span${ed("x")}>${p.x.toFixed(1)}</span></td><td class="rqxy"><span${ed("y")}>${p.y.toFixed(1)}</span></td>` +
      `<td><span class="rqqc" style="--c:${QTINT[q.id]}">${esc(q.name)}</span></td>` +
      `<td><span${cyc("confidence", p.confidence, ["High", "Medium", "Low"])}>${esc(p.confidence)}</span><span class="rqsub"${cyc("verified", p.verified ? "Yes" : "No", ["Yes", "No"], ["Verified", "Not verified"])}>${p.verified ? "Verified" : "Not verified"}</span></td>` +
      `<td class="rqsrc">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener"${ed("source")}>${esc(p.source || "Source")}</a>` : `<span${ed("source")}>${esc(p.source)}</span>`}</td>` +
      (E ? `<td><button class="edrm" data-remove="rp:${id}" title="Remove this point">✕</button></td>` : "") +
      `</tr>`;
  };
  const waiting = pts.filter((p) => p.pending).length;
  const head = `${pts.length} statements and developments from open sources${E && waiting ? ` · ${waiting} awaiting approval` : ""} · the ${incidents} incidents of the violence map sit in Security deterioration`;
  return `<details class="fold rqlog" open><summary><span class="fl">The other points on the quadrant</span><span class="rqlsum">${esc(head)}</span><span class="fbtn"><span class="fh">Hide ▲</span><span class="fs">Show ▼</span></span></summary>` +
    `${E ? `<div class="rqlhelp">Each statement or development waits for your approval: only approved ones are published. Click any outlined text to correct it (a correction approves it), a chip to change its type, risk, confidence, verification or approval; drag a dot on the quadrant, or change x or y (0 to 10), to move it; ✕ removes it. ${waiting ? `<span class="rqapall"${A.cycle("rpall.approve", "No", ["No", "Yes"], ["Approve all on save: no", "Approve all on save: yes"])}>Approve all on save: no</span>` : ""}</div>` : ""}` +
    (pts.length ? `<div class="rqlscroll"><table class="rqltab"><thead><tr><th>Date</th><th>Type</th><th>What</th><th>Risk</th><th>x</th><th>y</th><th>Quadrant</th><th>Confidence</th><th>Source</th>${E ? "<th></th>" : ""}</tr></thead><tbody>${pts.map(row).join("")}</tbody></table></div>` : `<p class="none">No statement or development read yet: the collection fills this within the hour.</p>`) +
    `</details>`;
}

/** Likelihood by impact: the eight risks on the classic five-by-five matrix. */
function heatMatrix(m: RiskMatrix): string {
  const S = 46, x0 = 40, y0 = 10;
  const o: string[] = [`<svg viewBox="0 0 ${x0 + S * 5 + 12} ${y0 + S * 5 + 46}" class="rqheat" role="img" aria-label="Likelihood by impact">`];
  for (let l = 1; l <= 5; l++)
    for (let i = 1; i <= 5; i++) {
      const c = CLASS_COLOR[classOf(l * i)];
      o.push(`<rect x="${x0 + (i - 1) * S}" y="${y0 + (5 - l) * S}" width="${S - 2}" height="${S - 2}" rx="4" fill="${c}" fill-opacity="${f(0.12 + (l * i) / 25 * 0.5)}"/>`);
    }
  const byCell = new Map<string, number[]>();
  for (const r of m.register) {
    const k = `${r.likelihood}-${r.impact}`;
    byCell.set(k, [...(byCell.get(k) ?? []), RISK_BY_ID[r.risk].n]);
  }
  for (const [k, ns] of byCell) {
    const [l, i] = k.split("-").map(Number);
    const cx = x0 + (i - 1) * S + (S - 2) / 2, cy = y0 + (5 - l) * S + (S - 2) / 2;
    ns.slice(0, 4).forEach((n, j) => {
      const dx = ns.length > 1 ? (j % 2 ? 9 : -9) : 0, dy = ns.length > 2 ? (j < 2 ? -9 : 9) : 0;
      const r = RISKS.find((x) => x.n === n)!;
      o.push(`<circle cx="${f(cx + dx)}" cy="${f(cy + dy)}" r="9" fill="${r.color}" stroke="#fff" stroke-width="1.5"/><text x="${f(cx + dx)}" y="${f(cy + dy + 3.6)}" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${n}</text>`);
    });
  }
  for (let v = 1; v <= 5; v++) o.push(`<text x="${x0 - 10}" y="${y0 + (5 - v) * S + S / 2 + 3}" text-anchor="end" font-size="10" fill="#64748b">${v}</text><text x="${x0 + (v - 1) * S + S / 2 - 1}" y="${y0 + 5 * S + 12}" text-anchor="middle" font-size="10" fill="#64748b">${v}</text>`);
  o.push(`<text x="${x0 + (5 * S) / 2}" y="${y0 + 5 * S + 32}" text-anchor="middle" font-size="9.5" font-weight="800" letter-spacing="1.6" fill="#334155">IMPACT →</text><text transform="translate(12 ${y0 + (5 * S) / 2}) rotate(-90)" text-anchor="middle" font-size="9.5" font-weight="800" letter-spacing="1.6" fill="#334155">LIKELIHOOD →</text></svg>`);
  return o.join("");
}

const TRAJ = { Deteriorating: ["↗", "#b42318"], Stable: ["→", "#64748b"], Improving: ["↘", "#1f8a5b"], Unclear: ["?", "#94a3b8"] } as const;
const RAGC = { Green: "#2f9e6e", Amber: "#d79b16", Red: "#c0262d" } as const;
const PSC = { Dormant: "#64748b", Emerging: "#d79b16", Active: "#c0262d" } as const;

export function riskSectionHtml(m: RiskMatrix, opts: { editable: boolean; opener: string }): string {
  const A = attr(opts.editable);
  const E = opts.editable;
  const months = monthSummary(m.points);
  const last = months[months.length - 1];
  const prev = months[months.length - 2];
  const fl = filters(m);
  const conv = convergenceOf(m);
  const paras = (list: string[], path: string, cls = "") => (E && !list.length ? [""] : list).map((p, k) => `<p${cls ? ` class="${cls}"` : ""}${A.edit(`${path}.${k}`)}>${esc(p)}</p>`).join("");

  const quadCards = [QUADRANTS[2], QUADRANTS[3], QUADRANTS[0], QUADRANTS[1]]
    .map((q) => {
      const qi = QUADRANTS.findIndex((x) => x.id === q.id);
      const n = last?.by[q.id] ?? 0, before = prev?.by[q.id];
      const share = last?.n ? Math.round((n / last.n) * 100) : 0;
      const delta = before == null ? "" : n - before > 0 ? `<em class="up">▲ ${n - before} on ${esc(monthName(prev!.month))}</em>` : n - before < 0 ? `<em class="down">▼ ${before - n} on ${esc(monthName(prev!.month))}</em>` : `<em>unchanged on ${esc(monthName(prev!.month))}</em>`;
      const now = m.quadrants.find((x) => x.id === q.id)?.now ?? "";
      return `<article class="rqq rv" style="--c:${QTINT[q.id]}"><div class="rqqh"><span>Quadrant ${q.n}</span><b>${n}</b></div><h4>${esc(q.name)}</h4><span class="rqqt">${esc(q.title)}</span>` +
        `<div class="rqqbar"><i style="width:${share}%"></i></div><span class="rqqs">${share}% of ${last ? esc(monthName(last.month, true)) : "the period"}'s points ${delta}</span>` +
        `<p class="rqql">${esc(q.looks)}</p>${now || E ? `<p class="rqqn"${A.edit(`riskMatrix.quadrants.${qi}.now`)}>${esc(now)}</p>` : ""}</article>`;
    })
    .join("");

  const legend =
    `<div class="rqlg"><span><svg width="14" height="14"><circle cx="7" cy="7" r="5.5" fill="#94a3b8" stroke="#fff"/></svg>Incident</span><span><svg width="14" height="14"><path d="M7 0.5L13.5 7L7 13.5L0.5 7Z" fill="#94a3b8" stroke="#fff"/></svg>Statement</span>` +
    `<span><svg width="14" height="14"><rect x="1.5" y="1.5" width="11" height="11" rx="2" fill="#94a3b8" stroke="#fff"/></svg>Development</span><span><svg width="14" height="14"><circle cx="7" cy="7" r="5.5" fill="#94a3b8" fill-opacity=".6" stroke="#fff" stroke-dasharray="2.4 2"/></svg>Not independently verified</span>` +
    `<span><svg width="22" height="14"><circle cx="7" cy="7" r="5" fill="none" stroke="#c9a227" stroke-width="2"/><circle cx="7" cy="7" r="2" fill="#c9a227"/></svg>A month's centre of gravity; the gold line runs from month to month</span>${E ? `<span><svg width="22" height="22"><circle cx="11" cy="11" r="9" fill="none" stroke="#c9a227" stroke-width="1.6" stroke-dasharray="3 2.5"/><circle cx="11" cy="11" r="5" fill="#94a3b8"/></svg>Awaiting approval (seen only while editing); drag a statement or development to move it</span>` : ""}<span class="rqlg2">Smaller, fainter points are earlier months. Hover a point for its detail.</span></div>`;

  const register = m.register
    .map((r, i) => {
      const risk = RISK_BY_ID[r.risk];
      const s = scoreOf(r), cl = classOf(s);
      const was = m.previous?.scores[r.risk];
      const d = was == null ? "" : s - was > 0 ? `<em class="up">+${s - was}</em>` : s - was < 0 ? `<em class="down">${s - was}</em>` : `<em>±0</em>`;
      const [ta, tc] = TRAJ[r.trajectory];
      return `<tr><td><span class="rqn" style="--c:${risk.color}">${risk.n}</span></td><td><b>${esc(risk.label)}</b><span class="rqwhy"${A.edit(`riskMatrix.register.${i}.note`)}>${esc(r.note)}</span></td>` +
        `<td class="rqsc"><span class="rqcls" style="--c:${CLASS_COLOR[cl]}">${s}<small>/25</small></span><span class="rqclt" style="color:${CLASS_COLOR[cl]}">${cl}</span>${d}</td><td class="rqli">L${r.likelihood} × I${r.impact}</td>` +
        `<td><span class="rqtr" style="color:${tc}">${ta}</span> ${esc(r.trajectory)}<span class="rqsub">${esc(r.velocity)} change</span></td><td><span class="rqrag" style="--c:${RAGC[r.status]}">${esc(r.status)}</span><span class="rqsub">${esc(r.confidence)} confidence</span></td></tr>`;
    })
    .join("");

  const alert = conv.length >= 3
    ? `<div class="rqalert rv"><b>Convergence alert</b><span>${conv.length} of the eight risks are deteriorating at the same time: ${conv.map((r) => esc(RISK_BY_ID[r.risk].short)).join(", ")}. None needs to be critical on its own; together they call for a deeper strategic assessment.</span></div>`
    : `<div class="rqalert calm rv"><b>No convergence alert</b><span>${conv.length ? `${conv.length} of the eight risks ${conv.length === 1 ? "is" : "are"} deteriorating (${conv.map((r) => esc(RISK_BY_ID[r.risk].short)).join(", ")}); ` : ""}the alert is raised when three or more deteriorate together.</span></div>`;

  const pathways = m.pathways
    .map((p, i) => {
      const def = PATHWAYS.find((x) => x.id === p.id)!;
      return `<article class="rqp rv" style="--c:${PSC[p.status]};--i:${i}"><div class="rqph"><span>Pathway ${p.id}</span><b>${esc(p.status)}</b></div><h4>${esc(def.name)}</h4>` +
        `<ol class="rqch">${def.chain.map((x) => `<li>${esc(x)}</li>`).join("")}</ol><p${A.edit(`riskMatrix.pathways.${i}.note`)}>${esc(p.note)}</p>` +
        (p.signposts.length ? `<h5>Signposts</h5><ul class="rqsp">${p.signposts.map((g) => `<li class="${g.seen ? "seen" : ""}"><i>${g.seen ? "✓" : "○"}</i><span>${esc(g.text)}${g.seen && g.evidence ? `<em>${esc(g.evidence)}</em>` : ""}</span></li>`).join("")}</ul>` : "") +
        `</article>`;
    })
    .join("");

  const changes = m.changes
    .map((c, i) => `<article class="rqchg rv" style="--i:${i}"><span>${i + 1}</span><h4${A.edit(`riskMatrix.changes.${i}.title`)}>${esc(c.title)}</h4><p${A.edit(`riskMatrix.changes.${i}.implication`)}>${esc(c.implication)}</p><p class="rqw"><b>Watch next</b> <span${A.edit(`riskMatrix.changes.${i}.watch`)}>${esc(c.watch)}</span></p></article>`)
    .join("");

  return `<section class="sec rqsec">${opts.opener}
<div class="rqintro">${paras(m.intro, "riskMatrix.intro", "")}</div>
<div class="rqhow"><div><b>How to read it.</b> Each point is one incident, statement or development of the period, placed by two judgements: how far it destabilises politics and institutions (left to right) and how far it escalates insecurity (bottom to top). A noisy election fills the bottom left; a deteriorating one drifts up and to the right. Where the points concentrate, and which way each month's centre moves, is the signal.</div></div>
<div class="rq"><style>${fl.css}</style>${fl.html}<div class="rqw2 rv">${quadrantSvg(m, E)}</div>${legend}</div>
${pointsLog(m, E, A)}
<div class="rqgrid">${quadCards}</div>
<h3 class="rqh3">Month by month: how the quadrant looks and what it means</h3>${monthReadings(m, E, A)}
<h3 class="rqh3">The eight risks</h3>${alert}
<div class="rqreg"><div class="rqhm"><h5>Likelihood × impact</h5>${heatMatrix(m)}<p>Score = likelihood × impact: 1–4 low, 5–9 moderate, 10–15 high, 16–25 critical. A prioritisation aid, not a probability.${m.previous ? ` Change against the assessment of ${esc(dayName(m.previous.at.slice(0, 10)))}.` : ""}</p></div>
<table class="rqtab"><thead><tr><th></th><th>Risk and evidence</th><th>Score</th><th>L × I</th><th>Trajectory</th><th>Status</th></tr></thead><tbody>${register}</tbody></table></div>
<h3 class="rqh3">Convergence pathways</h3><div class="rqps">${pathways}</div>
${m.drivers.length || m.triggers.length ? `<div class="rqdt">${m.drivers.length ? `<div><h5>Driving forces</h5><ul>${m.drivers.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}${m.triggers.length ? `<div class="trg"><h5>Triggers and wildcards</h5><ul>${m.triggers.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}</div>` : ""}
<div class="rqtake rv"><span class="kick">Strategic takeaway</span>${paras(m.takeaway, "riskMatrix.takeaway", "")}${changes ? `<div class="rqchgs">${changes}</div>` : ""}</div>
<p class="rqmeth">Placements, scores and pathway readings are analytical judgements for prioritisation, not forecasts or official measures. Allegations are not treated as confirmed incidents: each point records its confidence and whether it is independently verified, above all for abductions, political sponsorship of gangs and state involvement.</p>
</section>`;
}

export const RISKCSS = `
.rqsec h4,.rqsec h5{letter-spacing:normal;text-transform:none}.rqsec h5{letter-spacing:.16em;text-transform:uppercase}
.rqsec .rqintro p{font:400 17.5px/1.66 var(--serif);color:#1d2733;max-width:940px;margin:0 0 14px}.rqsec .rqintro p:first-child:first-letter{float:left;font-size:58px;line-height:.82;padding:7px 10px 0 0;color:var(--navy);font-weight:700}
.rqhow{display:flex;gap:14px;margin:6px 0 18px;padding:12px 16px;background:#f5f1e6;border-left:4px solid var(--gold);font-size:13px;line-height:1.55;color:var(--ink2);max-width:1040px}
.rq{margin:0 0 18px}.rqw2{border-radius:12px;overflow:hidden;box-shadow:0 18px 48px rgba(11,22,38,.32)}.rqsvg{display:block;width:100%;height:auto}
.rqsvg .pt{transition:opacity .2s;animation:rqpop .5s both;animation-delay:calc(var(--i)*18ms)}.rqsvg .pt.old{opacity:.5}.rqsvg .pt:hover{opacity:1}@keyframes rqpop{from{opacity:0;transform:scale(.4)}}.rqsvg .pt{transform-box:fill-box;transform-origin:center}
.rqf{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;margin:0 0 10px}.rqf input{position:absolute;opacity:0;pointer-events:none}
.rqfm{display:flex;align-items:center;gap:4px;background:#eef1f5;border-radius:999px;padding:3px}.rqfm span{font-size:10.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);padding:0 8px}
.rqfm label{font-size:12px;font-weight:600;color:var(--ink2);padding:5px 12px;border-radius:999px;cursor:pointer}.rqfm input:checked+label{background:var(--navy);color:#fff}
.rqfr{display:flex;flex-wrap:wrap;gap:6px}.rqfr label{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:var(--ink2);border:1px solid var(--rule);border-radius:999px;padding:4px 10px;cursor:pointer;background:#fff}
.rqfr label i{width:9px;height:9px;border-radius:50%;background:var(--c)}.rqfr input:not(:checked)+label{opacity:.4;text-decoration:line-through}
.rqlg{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:10px;font-size:11.5px;color:var(--mute)}.rqlg span{display:inline-flex;align-items:center;gap:6px}.rqlg2{flex-basis:100%;font-style:italic}
.rqgrid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:8px 0 8px}
.rqq{position:relative;background:#fff;border:1px solid var(--rule);border-top:4px solid var(--c);border-radius:4px;padding:16px 18px;box-shadow:0 8px 24px rgba(13,27,42,.06);overflow:hidden}
.rqq:before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 100% 0,color-mix(in srgb,var(--c) 14%,transparent),transparent 60%);pointer-events:none}
.rqqh{display:flex;justify-content:space-between;align-items:center}.rqqh span{font-size:10.5px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;color:var(--c)}.rqqh b{font:800 34px/1 var(--serif);color:var(--c)}
.rqq h4{font:700 21px/1.2 var(--serif);margin:2px 0 2px;color:var(--navy)}.rqqt{font-size:12.5px;color:var(--mute);font-style:italic}
.rqqbar{height:6px;background:#eef1f5;border-radius:3px;margin:12px 0 5px;overflow:hidden}.rqqbar i{display:block;height:100%;background:var(--c);border-radius:3px}
.rqqs{font-size:11.5px;color:var(--ink2)}.rqqs em,.rqtab em{font-style:normal;font-weight:700;margin-left:6px;color:var(--mute)}.rqqs em.up,.rqtab em.up{color:#b42318}.rqqs em.down,.rqtab em.down{color:#1f8a5b}
.rqql{font-size:12.5px;line-height:1.55;color:var(--ink2);margin:10px 0 0}.rqqn{font:italic 400 14px/1.5 var(--serif);color:#1d2733;margin:10px 0 0;padding-top:10px;border-top:1px dashed var(--rule)}
.rqh3{font:700 22px/1.2 var(--serif);color:var(--navy);margin:30px 0 12px;padding-bottom:8px;border-bottom:2px solid var(--ink)}
.rqms{display:flex;align-items:stretch;gap:10px;overflow-x:auto;padding-bottom:4px}
.rqm{flex:0 0 210px;background:#fff;border:1px solid var(--rule);border-radius:6px;padding:12px 14px}.rqm h5{font:700 16px/1.2 var(--serif);margin:0;color:var(--navy)}.rqmn{font-size:11px;color:var(--mute)}
.rqmg{display:grid;grid-template-columns:1fr 1fr;gap:3px;margin-top:10px;aspect-ratio:1.25}.rqmc{background:color-mix(in srgb,var(--c) calc(var(--a)*100%),#f1f4f8);border-radius:3px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#0b1626}
.rqmc b{font:800 22px/1 var(--serif)}.rqmc span{font-size:10.5px;font-weight:700;opacity:.75}
.rqdr{flex:0 0 120px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:4px;color:var(--mute)}.rqdr b{font-size:34px;line-height:1;color:#1f8a5b}.rqdr.worse b{color:#b42318}.rqdr span{font-size:12px;font-weight:700;color:var(--ink2)}.rqdr em{font-style:normal;font-size:10.5px}
.rqalert{display:flex;gap:14px;align-items:baseline;padding:12px 16px;background:#fdecea;border-left:5px solid #b42318;margin:0 0 14px;font-size:13px;color:#5b1a14}.rqalert b{white-space:nowrap;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#b42318}
.rqalert.calm{background:#ecf6f0;border-color:#2f9e6e;color:#1d3b2c}.rqalert.calm b{color:#1f8a5b}
.rqreg{display:grid;grid-template-columns:290px minmax(0,1fr);gap:22px;align-items:start}.rqhm{background:#fff;border:1px solid var(--rule);border-radius:6px;padding:14px}.rqhm h5,.rqdt h5,.rqp h5{font-size:10.5px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--mute);margin:0 0 8px}.rqheat{display:block;width:100%;height:auto}.rqhm p{font-size:11px;line-height:1.5;color:var(--mute);margin:8px 0 0}
.rqtab{width:100%;border-collapse:collapse;font-size:12.5px}.rqtab th{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);text-align:left;padding:6px 8px;border-bottom:2px solid var(--ink)}.rqtab td{padding:10px 8px;border-bottom:1px solid var(--rule);vertical-align:top}
.rqtab td b{display:block;font:700 14px/1.3 var(--serif);color:var(--navy)}.rqwhy{display:block;font-size:12px;line-height:1.45;color:var(--ink2);margin-top:3px}
.rqn{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--c);color:#fff;font-weight:800;font-size:12px}
.rqsc{white-space:nowrap}.rqcls{display:inline-block;font:800 20px/1 var(--serif);color:var(--c)}.rqcls small{font-size:11px;color:var(--mute);font-weight:600}.rqclt{display:block;font-size:10.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.rqli{white-space:nowrap;font-weight:700;color:var(--ink2)}.rqtr{font-size:18px;font-weight:800}.rqsub{display:block;font-size:11px;color:var(--mute)}
.rqrag{display:inline-flex;align-items:center;gap:6px;font-weight:700}.rqrag:before{content:"";width:10px;height:10px;border-radius:50%;background:var(--c);box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 22%,transparent)}
.rqps{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.rqp{background:#fff;border:1px solid var(--rule);border-top:4px solid var(--c);border-radius:4px;padding:16px 16px 14px}
.rqph{display:flex;justify-content:space-between;align-items:center}.rqph span{font-size:10.5px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;color:var(--mute)}.rqph b{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#fff;background:var(--c);border-radius:999px;padding:3px 10px}
.rqp h4{font:700 18px/1.25 var(--serif);color:var(--navy);margin:6px 0 10px}.rqp>p{font-size:12.5px;line-height:1.55;color:var(--ink2)}
.rqch{list-style:none;margin:0 0 10px;padding:0;counter-reset:c}.rqch li{position:relative;font-size:12px;font-weight:600;color:var(--ink2);padding:5px 0 5px 22px}.rqch li:before{content:"";position:absolute;left:6px;top:0;bottom:0;width:2px;background:color-mix(in srgb,var(--c) 40%,#e2e8f0)}.rqch li:after{content:"";position:absolute;left:2px;top:7px;width:10px;height:10px;border-radius:50%;background:#fff;border:2px solid var(--c)}
.rqsp{list-style:none;margin:0;padding:0}.rqsp li{display:flex;gap:8px;font-size:12px;line-height:1.45;color:var(--mute);padding:4px 0}.rqsp li i{font-style:normal;font-weight:800;width:14px;flex:none}.rqsp li.seen{color:var(--ink)}.rqsp li.seen i{color:#b42318}.rqsp em{display:block;font-style:italic;color:var(--mute)}
.rqdt{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:16px}.rqdt>div{background:#f7f8fa;border-radius:6px;padding:14px 16px}.rqdt ul{margin:0;padding-left:18px;font-size:13px;line-height:1.55;color:var(--ink2)}.rqdt li{margin:4px 0}.rqdt .trg{background:#fbf3e3}
.rqtake{margin-top:28px;background:var(--navy);color:#e6edf6;padding:26px 30px 24px;border-top:4px solid var(--gold);border-radius:4px}.rqtake .kick{color:var(--gold)}
.rqtake p{font:400 17px/1.66 var(--serif);color:#e6edf6;max-width:960px;margin:10px 0 12px}
.rqchgs{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:16px}.rqchg{position:relative;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:6px;padding:14px 16px 12px 16px}
.rqchg>span{font:800 28px/1 var(--serif);color:var(--gold)}.rqchg h4{font:700 16px/1.3 var(--serif);color:#fff;margin:6px 0 6px}.rqchg p{font:400 13px/1.5 var(--sans);color:#c9d6e8;margin:0 0 8px}.rqchg .rqw{font-size:12px;color:#f3d77a;margin:0}.rqchg .rqw b{font-size:10px;letter-spacing:.14em;text-transform:uppercase;margin-right:4px}
.rqlog{margin:8px 0 18px}.rqlog>summary{flex-wrap:wrap}.rqlsum{font-size:12px;color:var(--mute)}
.rqap{display:inline-block;margin-top:4px;font-size:10px;font-weight:800;letter-spacing:.04em;padding:2px 7px;border-radius:999px;background:#fff4d6;color:#8a6d00;white-space:nowrap}.rqap.ok{background:#ecf6f0;color:#1f8a5b}
.rqltab tr.pend td{background:#fffbef}.rqapall{display:inline-block;margin-left:6px;font-weight:800;color:#8a6d00;background:#fff;border:1px solid #e9d48a;border-radius:999px;padding:2px 10px}
.editing .rqsvg .pt.drag{cursor:grab}.editing .rqsvg .pt.drag:active{cursor:grabbing}
.rqlhelp{font-size:12px;color:var(--ink2);background:#fff8e1;margin:0;padding:8px 16px}
.rqltab{width:100%;border-collapse:collapse;font-size:12px}.rqltab th{font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);text-align:left;padding:6px 8px;border-bottom:2px solid var(--ink);background:#fafbfc}.rqltab td{padding:8px;border-bottom:1px solid var(--rule);vertical-align:top}
.rqlscroll{overflow-x:auto}.rqltab td:nth-child(3){min-width:260px}.rqmk{display:flex;justify-content:space-between;font-size:9.5px;font-weight:700;letter-spacing:.08em;color:var(--mute);margin:4px 0 2px}.rqld{white-space:nowrap}.rqlt{display:block;font:700 13px/1.3 var(--serif);color:var(--navy)}.rqldt{display:block;color:var(--ink2);line-height:1.45;margin-top:2px}.rqlw{display:block;font-size:11px;color:var(--mute);margin-top:3px}
.rqth{display:inline-block;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:#eef1f5;color:var(--ink2);white-space:nowrap}.rqth.inc{background:#fdecea;color:#b42318}
.rqrk{display:inline-flex;align-items:center;gap:5px;font-weight:700;white-space:nowrap;color:var(--ink2)}.rqrk:before{content:"";width:8px;height:8px;border-radius:50%;background:var(--c)}
.rqxy{font-variant-numeric:tabular-nums;font-weight:700;text-align:center}.rqqc{font-size:11px;font-weight:700;color:var(--c);white-space:nowrap}.rqsrc{font-size:11px;max-width:140px;overflow-wrap:anywhere}.rqsrc a{color:var(--navy)}
.rqmr{display:flex;flex-direction:column;gap:14px}.rqmrow{display:grid;grid-template-columns:230px minmax(0,1fr);gap:22px;background:#fff;border:1px solid var(--rule);border-radius:6px;padding:16px 18px}
.rqmrow .rqm{border:0;padding:0;flex:none}.rqmt h4{font:700 20px/1.25 var(--serif);color:var(--navy);margin:8px 0 8px}.rqmt p{font:400 15.5px/1.62 var(--serif);color:#1d2733;margin:0 0 10px}.rqmt p.rqpend{font-style:italic;color:var(--mute)}
.rqdrc{display:inline-flex;gap:6px;align-items:baseline;font-size:12px;font-weight:700;color:var(--ink2);background:#eef1f5;border-radius:999px;padding:4px 12px}.rqdrc b{font-size:15px}.rqdrc em{font-style:normal;font-weight:500;color:var(--mute)}.rqdrc.worse{background:#fdecea;color:#b42318}.rqdrc.better{background:#ecf6f0;color:#1f8a5b}
@media (max-width:900px){.rqmrow{grid-template-columns:1fr}}
.rqmeth{font-size:11px;color:var(--mute);margin-top:14px;max-width:960px}
@media (max-width:900px){.rqgrid,.rqps,.rqchgs,.rqdt{grid-template-columns:1fr}.rqreg{grid-template-columns:1fr}}
@media print{.rqf{display:none}.rqsvg .pt{animation:none}}
`;
