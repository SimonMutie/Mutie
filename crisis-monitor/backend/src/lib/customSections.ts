import type { Env } from "../bindings";
import { newId } from "../ids";
import { callStructured } from "./llm";
import { longWriteTimeout } from "./aiTimeouts";
import { attr } from "./editMode";

/**
 * Sections the analyst adds to a report from a prompt: "write me an analysis of X", "an infographic of Y". The AI
 * writes it from the report's own material (its incidents, developments, write-ups and figures) and the house style;
 * figures only from numbers stated in that material or the prompt. The section then behaves like any other: it can be
 * edited on the page, moved, hidden, deleted, and rewritten from its (editable) prompt.
 *
 * Also here: figures that text wraps around (left, right or full width, resizable while editing), shared by these
 * sections and the analyst's write-ups.
 */

export type CustomMode = "analysis" | "infographic" | "both";
export interface CustomFigure {
  kind: "bars" | "share" | "stat" | "timeline";
  title: string;
  unit: string;
  source: string;
  items: { label: string; value: number; note?: string }[];
}
export interface CustomSection {
  id: string;
  prompt: string;
  mode: CustomMode;
  kicker: string;
  title: string;
  lead: string;
  paragraphs: string[];
  figures: CustomFigure[];
  writtenAt: string;
}
/** Where a figure sits in its text and how wide it is (percent of the text's width), by figure id. */
export type FigLayout = Record<string, { place: "left" | "right" | "full"; width: number }>;

const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clean = (s: unknown, max = 3000) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : x && typeof x === "object" ? (Object.values(x as object).find(Array.isArray) as T[] | undefined) ?? [] : []);
const PAL = ["#0f2342", "#c9a227", "#b42318", "#2563eb", "#2f9e6e", "#7c3aed", "#ea580c", "#0891b2"];

// ── Writing ─────────────────────────────────────────────────────────────

const FIGURE = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["bars", "share", "stat", "timeline"], description: "bars: compare quantities; share: parts of a whole (values add to the total); stat: two to four headline numbers; timeline: dated steps (label = date, note = what happens, value = order)" },
    title: { type: "string", description: "at most 12 words" },
    unit: { type: "string", description: "what the numbers count, e.g. incidents, %, KES bn" },
    source: { type: "string", description: "where the numbers come from, as named in the material" },
    items: { type: "array", items: { type: "object", properties: { label: { type: "string" }, value: { type: "number" }, note: { type: "string" } }, required: ["label", "value"] }, description: "2 to 10 items, every number stated in the material or the prompt" },
  },
  required: ["kind", "title", "unit", "source", "items"],
};
const SCHEMA = {
  type: "object",
  properties: {
    kicker: { type: "string", description: "2 to 4 words above the title" },
    title: { type: "string", description: "the section's title, at most 12 words" },
    lead: { type: "string", description: "one sentence saying what the section shows, at most 35 words" },
    paragraphs: { type: "array", items: { type: "string" }, description: "the written analysis: for an analysis 3 to 6 paragraphs of 80 to 140 words; for an infographic 1 or 2 short paragraphs reading the figures" },
    figures: { type: "array", items: FIGURE, description: "for an infographic 1 to 3 figures, for an analysis 0 or 1; none at all when the material states no numbers for it" },
  },
  required: ["kicker", "title", "lead", "paragraphs", "figures"],
};

/** Writes (or rewrites) a section from the analyst's prompt and the report's material. */
export async function writeCustomSection(env: Env, o: { prompt: string; mode: CustomMode; material: string; house: string; style: string; product: string; id?: string }): Promise<CustomSection> {
  const want = o.mode === "infographic" ? "an infographic (figures first, a short reading of them)" : o.mode === "both" ? "a written analysis with an infographic" : "a written analysis";
  const res = (
    await callStructured<{ kicker: string; title: string; lead: string; paragraphs: unknown; figures: unknown }>(env, {
      role: "analyst",
      feature: "reports",
      toolName: "write_report_section",
      toolDescription: "Write a section the analyst asked to add to the report",
      maxTokens: 6000,
      timeoutMs: longWriteTimeout(6000),
      schema: SCHEMA,
      system:
        `You write a section of Afrilens Consulting's ${o.product} at the analyst's request: ${want}. Write from the report's material only; use a number only where the material or the prompt states it, ` +
        `and draw no figure the material cannot support. Analytical, economical British English; estimative language where you judge. Never invent a fact, a name or a figure. ${o.style}${o.house}`,
      user: `THE ANALYST'S REQUEST\n${o.prompt}\n\nTHE REPORT'S MATERIAL\n${o.material.slice(0, 60_000)}`,
    })
  )?.data;
  if (!res) throw new Error("The section could not be written just now; try again in a minute.");
  const out = res;
  const figures = list<Record<string, unknown>>(out.figures)
    .map((f): CustomFigure => ({
      kind: (["bars", "share", "stat", "timeline"].includes(String(f.kind)) ? f.kind : "bars") as CustomFigure["kind"],
      title: clean(f.title, 140),
      unit: clean(f.unit, 40),
      source: clean(f.source, 160),
      items: list<Record<string, unknown>>(f.items)
        .map((i) => ({ label: clean(i.label, 80), value: Number(i.value), note: clean(i.note, 200) || undefined }))
        .filter((i) => i.label && Number.isFinite(i.value))
        .slice(0, 12),
    }))
    .filter((f) => f.items.length >= (f.kind === "stat" ? 1 : 2))
    .slice(0, 3);
  return {
    id: o.id ?? `c${newId().slice(0, 8)}`,
    prompt: clean(o.prompt, 4000),
    mode: o.mode,
    kicker: clean(out.kicker, 60) || "Analyst request",
    title: clean(out.title, 160) || "Analysis",
    lead: clean(out.lead, 400),
    paragraphs: list<string>(out.paragraphs).map((p) => clean(p)).filter(Boolean).slice(0, 8),
    figures: o.mode === "analysis" ? figures.slice(0, 1) : figures,
    writtenAt: new Date().toISOString(),
  };
}

// ── Drawing ─────────────────────────────────────────────────────────────

const num = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-GB") : String(Math.round(v * 10) / 10));

export function customFigureHtml(fig: CustomFigure): string {
  const cap = `<figcaption><b>${esc(fig.title)}</b>${fig.unit || fig.source ? `<span>${esc([fig.unit, fig.source && `Source: ${fig.source}`].filter(Boolean).join(" · "))}</span>` : ""}</figcaption>`;
  const items = fig.items;
  if (fig.kind === "stat")
    return `<figure class="elfig cufig">${cap}<div class="custat">${items.map((i, k) => `<div style="--c:${PAL[k % PAL.length]}"><b>${esc(num(i.value))}</b><span>${esc(i.label)}</span>${i.note ? `<em>${esc(i.note)}</em>` : ""}</div>`).join("")}</div></figure>`;
  if (fig.kind === "timeline")
    return `<figure class="elfig cufig">${cap}<ol class="cutl">${items.map((i) => `<li><b>${esc(i.label)}</b><span>${esc(i.note ?? "")}</span></li>`).join("")}</ol></figure>`;
  if (fig.kind === "share") {
    const total = items.reduce((a, i) => a + Math.max(0, i.value), 0) || 1;
    let acc = 0;
    const arcs = items.map((i, k) => {
      const a0 = (acc / total) * Math.PI * 2, a1 = ((acc + Math.max(0, i.value)) / total) * Math.PI * 2;
      acc += Math.max(0, i.value);
      const p = (a: number, r: number) => `${(60 + r * Math.sin(a)).toFixed(2)} ${(60 - r * Math.cos(a)).toFixed(2)}`;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      return a1 - a0 >= Math.PI * 2 - 1e-6
        ? `<circle cx="60" cy="60" r="44" fill="none" stroke="${PAL[k % PAL.length]}" stroke-width="22"/>`
        : `<path d="M${p(a0, 44)}A44 44 0 ${large} 1 ${p(a1, 44)}" fill="none" stroke="${PAL[k % PAL.length]}" stroke-width="22"/>`;
    });
    return `<figure class="elfig cufig">${cap}<div class="cushare"><svg viewBox="0 0 120 120">${arcs.join("")}<text x="60" y="64" text-anchor="middle" font-size="14" font-weight="800" fill="#0f2342">${esc(num(total))}</text></svg><ul>${items.map((i, k) => `<li><i style="background:${PAL[k % PAL.length]}"></i><b>${esc(num(i.value))}</b> ${esc(i.label)} <em>${Math.round((Math.max(0, i.value) / total) * 100)}%</em></li>`).join("")}</ul></div></figure>`;
  }
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return `<figure class="elfig cufig">${cap}<div class="cubars">${items.map((i, k) => `<div><span>${esc(i.label)}</span><i><u style="width:${((Math.abs(i.value) / max) * 100).toFixed(1)}%;background:${k === 0 ? "#b42318" : "#0f2342"}"></u></i><b>${esc(num(i.value))}</b></div>`).join("")}</div></figure>`;
}

/** A figure layout from a page save, checked. */
export function cleanFigs(figs: Record<string, { place: string; width: number }>): FigLayout {
  const out: FigLayout = {};
  for (const [id, f] of Object.entries(figs ?? {}).slice(0, 200)) {
    if (!/^[\w-]{1,80}$/.test(id) || !f || typeof f !== "object") continue;
    const place = (["left", "right", "full"].includes(f.place) ? f.place : "right") as FigLayout[string]["place"];
    out[id] = { place, width: Math.max(20, Math.min(100, Math.round(Number(f.width) || 42))) };
  }
  return out;
}

/** A figure set into text: floated so the text wraps around it, as the analyst placed and sized it. */
export function floated(id: string, inner: string, layout: FigLayout | undefined, dflt: { place: "left" | "right" | "full"; width: number } = { place: "right", width: 42 }): string {
  const l = layout?.[id] ?? dflt;
  const w = Math.max(20, Math.min(100, Math.round(l.width || dflt.width)));
  return `<div class="flt" data-fig="${esc(id)}" data-place="${l.place}" style="--fw:${w}%">${inner}</div>`;
}

export function customSectionHtml(cs: CustomSection, i: number, o: { editable: boolean; opener: (id: string, kicker: string, title: string, lead?: string) => string; layout?: FigLayout }): string {
  const A = attr(o.editable);
  const E = o.editable;
  const figs = cs.figures.map((f, k) => floated(`${cs.id}-f${k}`, customFigureHtml(f), o.layout, cs.mode === "infographic" ? { place: k === 0 && cs.figures.length === 1 ? "full" : "right", width: k === 0 && cs.figures.length === 1 ? 100 : 48 } : { place: "right", width: 42 })).join("");
  const paras = (E && !cs.paragraphs.length ? [""] : cs.paragraphs).map((p, k) => `<p${k === 0 ? ' class="dc"' : ""}${A.edit(`customSections.${i}.paragraphs.${k}`)}>${esc(p)}</p>`).join("");
  const prompt = E
    ? `<div class="cuprompt"><span>Prompt</span><p${A.edit(`customSections.${i}.prompt`)}>${esc(cs.prompt)}</p><span class="cumode"${A.cycle(`customSections.${i}.mode`, cs.mode, ["analysis", "infographic", "both"], ["Written analysis", "Infographic", "Analysis with infographic"])}>${cs.mode === "analysis" ? "Written analysis" : cs.mode === "infographic" ? "Infographic" : "Analysis with infographic"}</span><span class="curew"${A.cycle(`customSections.${i}.rewrite`, "No", ["No", "Yes"], ["Rewrite from the prompt on save: no", "Rewrite from the prompt on save: yes"])}>Rewrite from the prompt on save: no</span></div>`
    : "";
  return `<section class="sec cust">${o.opener(cs.id, cs.kicker, esc(cs.title), esc(cs.lead))}${prompt}<div class="cubody">${figs}<div class="cutext">${paras}</div></div></section>`;
}

export const CUSTOM_CSS = `
.flt{float:right;width:var(--fw,42%);margin:4px 0 16px 30px;position:relative}.flt[data-place="left"]{float:left;margin:4px 30px 16px 0}.flt[data-place="full"]{float:none;width:100%;margin:6px 0 18px}
.flt .elfig{margin:0}.flt+.flt{clear:right}.flt[data-place="left"]+.flt[data-place="left"]{clear:left}
.cubody::after,.wub::after{content:"";display:block;clear:both}
.cutext p{font:400 17px/1.68 var(--serif);color:#1d2733;margin:0 0 14px;text-align:justify;text-justify:inter-word;hyphens:auto;-webkit-hyphens:auto}
.cutext p.dc:first-letter{float:left;font-size:56px;line-height:.85;padding:6px 10px 0 0;color:var(--navy);font-weight:700}
.cuprompt{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 12px;margin:0 0 18px;padding:10px 14px;background:#fff8e1;border:1px dashed #e0c25a;border-radius:6px;font-size:12.5px}.cuprompt>span:first-child{font-size:10px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#8a6d00}
.cuprompt p{flex:1 1 360px;margin:0;color:#3b3200}.cumode,.curew{font-weight:700;color:#8a6d00;border:1px solid #e9d48a;background:#fff;border-radius:999px;padding:2px 10px}
.cubars div{display:grid;grid-template-columns:minmax(90px,38%) 1fr auto;gap:10px;align-items:center;font-size:12px;margin:5px 0}.cubars i{height:10px;background:#eef1f5;border-radius:5px;overflow:hidden;display:block}.cubars u{display:block;height:100%;border-radius:5px}.cubars b{font-variant-numeric:tabular-nums}
.custat{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}.custat div{border-top:3px solid var(--c);padding-top:8px}.custat b{display:block;font:800 30px/1 var(--serif);color:var(--c)}.custat span{display:block;font-size:12px;font-weight:600;color:var(--ink2);margin-top:4px}.custat em{display:block;font-size:11px;color:var(--mute);font-style:normal}
.cushare{display:flex;gap:14px;align-items:center}.cushare svg{width:120px;flex:none}.cushare ul{list-style:none;margin:0;padding:0;font-size:12px}.cushare li{margin:4px 0;display:flex;gap:6px;align-items:baseline}.cushare li i{width:10px;height:10px;border-radius:2px;flex:none}.cushare em{color:var(--mute);font-style:normal}
.cutl{list-style:none;margin:0;padding:0 0 0 14px;border-left:2px solid var(--gold)}.cutl li{position:relative;margin:0 0 10px;font-size:12.5px}.cutl li:before{content:"";position:absolute;left:-20px;top:4px;width:10px;height:10px;border-radius:50%;background:var(--gold)}.cutl b{display:block;color:var(--navy)}.cutl span{color:var(--ink2)}
.editing .flt{resize:horizontal;overflow:auto;outline:1px dashed #c9a227;outline-offset:4px;min-width:160px;max-width:100%}
.edfig{position:absolute;top:-30px;right:0;display:flex;gap:4px;align-items:center;z-index:5}.edfig button{width:26px;height:24px;border:1px solid #e0c25a;background:#fff;border-radius:4px;cursor:pointer;font-size:13px}.edfig button.on{background:#0f2342;color:#fff}.edfig i{font-size:10px;color:#8a6d00;font-style:normal;margin-left:4px}
@media screen and (max-width:760px){.flt,.flt[data-place="left"]{float:none;width:100%;margin:6px 0 16px}}
@media print{.flt{break-inside:avoid}.edfig,.cuprompt{display:none}}
`;
