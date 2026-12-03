import PptxGenJS from "pptxgenjs";
import JSZip from "jszip";
import type { Anim, El, Slide } from "./types";

/**
 * Writes the laid-out slides as a PowerPoint: shapes, text and pictures as themselves, charts as native PowerPoint
 * charts with their data (editable in PowerPoint), the brand fonts as the theme. pptxgenjs does not write
 * animations, so the file is then opened again and every slide is given a fade transition and its elements their
 * entrance animations (float in, fade, wipe, zoom), one after another, starting by themselves as the slide opens,
 * in the order the slide lists them.
 */

const hx = (c: string) => c.replace("#", "").toUpperCase();
const dataOf = (src: string) => src.replace(/^data:/, "");

export async function buildPptx(slides: Slide[], o: { title: string; author: string; headingFont: string; bodyFont: string }): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = o.title;
  pptx.author = o.author;
  pptx.company = o.author;
  pptx.theme = { headFontFace: o.headingFont, bodyFontFace: o.bodyFont };

  for (const sl of slides) {
    const s = pptx.addSlide();
    s.background = { color: hx(sl.bg) };
    let k = 0;
    for (const el of sl.els) {
      const name = el.anim && el.anim !== "none" ? `anim:${el.anim}:${k++}` : `static:${k++}`;
      add(pptx, s, el, name);
    }
    if (sl.notes) s.addNotes(sl.notes);
  }
  const buf = (await pptx.write({ outputType: "arraybuffer" })) as ArrayBuffer;
  return animate(buf);
}

function add(pptx: PptxGenJS, s: PptxGenJS.Slide, el: El, objectName: string) {
  const pos = { x: el.x, y: el.y, w: Math.max(0.01, el.w), h: el.h };
  switch (el.t) {
    case "rect": {
      const shape = el.ellipse ? pptx.ShapeType.ellipse : el.radius ? pptx.ShapeType.roundRect : pptx.ShapeType.rect;
      s.addShape(shape, {
        ...pos,
        objectName,
        fill: el.fill ? { color: hx(el.fill), transparency: el.alpha != null ? Math.round((1 - el.alpha) * 100) : 0 } : { type: "none" },
        line: el.line ? { color: hx(el.line), width: el.lineW ?? 1 } : { type: "none" },
        ...(el.radius && !el.ellipse ? { rectRadius: el.radius } : {}),
      } as PptxGenJS.ShapeProps);
      return;
    }
    case "line":
      s.addShape(pptx.ShapeType.line, { ...pos, h: el.h || 0, objectName, line: { color: hx(el.color), width: el.width, ...(el.dash ? { dashType: "dash" } : {}) } } as PptxGenJS.ShapeProps);
      return;
    case "image":
      s.addImage({
        ...pos,
        // Cropped to fill its box: the picture's own proportions, cut to the box.
        ...(el.cover && el.natural ? { w: el.natural.w / 200, h: el.natural.h / 200, sizing: { type: "cover", w: el.w, h: el.h } } : {}),
        data: dataOf(el.src),
        objectName,
        ...(el.alpha != null ? { transparency: Math.round((1 - el.alpha) * 100) } : {}),
      } as PptxGenJS.ImageProps);
      return;
    case "text": {
      const runs: PptxGenJS.TextProps[] = [];
      const lineSpacingMultiple = (el.lineH ?? 1.18) / 1.2;
      for (const r of el.runs) {
        const parts = r.text.split("\n");
        parts.forEach((p, i) => {
          const last = i === parts.length - 1;
          runs.push({
            text: p,
            options: {
              bold: r.bold ?? el.bold,
              italic: r.italic ?? el.italic,
              color: hx(r.color ?? el.color),
              fontSize: r.size ?? el.size,
              fontFace: r.font ?? el.font,
              breakLine: !last || !!r.br,
              ...(el.bullets ? { bullet: { indent: 14 } } : {}),
            },
          });
        });
      }
      s.addText(runs, {
        ...pos,
        objectName,
        fontFace: el.font,
        fontSize: el.size,
        color: hx(el.color),
        align: el.align ?? "left",
        valign: el.valign ?? "top",
        margin: 0,
        lineSpacingMultiple,
        paraSpaceAfter: Math.round(el.size * 0.45),
        ...(el.spacing ? { charSpacing: el.spacing } : {}),
        fit: "none",
        wrap: true,
      } as PptxGenJS.TextPropsOptions);
      return;
    }
    case "chart": {
      const c = el.chart;
      const base = {
        ...pos,
        objectName,
        showLegend: !!c.legend,
        legendPos: c.type === "doughnut" ? "r" : "b",
        legendFontSize: 10,
        legendFontFace: c.font,
        legendColor: hx(c.axis),
        catAxisLabelColor: hx(c.axis),
        catAxisLabelFontSize: 9,
        catAxisLabelFontFace: c.font,
        valAxisLabelColor: hx(c.axis),
        valAxisLabelFontSize: 9,
        valAxisLabelFontFace: c.font,
        valGridLine: { color: hx(c.grid), size: 0.5 },
        catGridLine: { style: "none" },
        valAxisLineShow: false,
        catAxisLineShow: false,
        dataLabelFontSize: 9,
        dataLabelFontFace: c.font,
        dataLabelColor: hx(c.axis),
      } as Record<string, unknown>;
      const data = c.series.map((sr) => ({ name: sr.name, labels: c.labels, values: sr.values }));
      if (c.type === "doughnut") {
        s.addChart(pptx.ChartType.doughnut, data.slice(0, 1), {
          ...base,
          holeSize: c.hole ?? 60,
          chartColors: (c.colors ?? []).map(hx),
          showValue: !!c.values,
          showPercent: false,
          showLabel: false,
          dataLabelColor: "FFFFFF",
          dataBorder: { pt: 1.5, color: "FFFFFF" },
          firstSliceAng: 0,
        } as PptxGenJS.IChartOpts);
      } else if (c.type === "line") {
        s.addChart(pptx.ChartType.line, data, {
          ...base,
          chartColors: c.series.map((sr) => hx(sr.color)),
          lineSize: 2.25,
          lineDataSymbol: c.labels.length <= 14 ? "circle" : "none",
          lineDataSymbolSize: 6,
          catAxisLabelFrequency: String(Math.max(1, Math.ceil(c.labels.length / 10))),
          valAxisMinVal: 0,
        } as PptxGenJS.IChartOpts);
      } else {
        s.addChart(pptx.ChartType.bar, data, {
          ...base,
          barDir: c.type === "barH" ? "bar" : "col",
          barGrouping: "clustered",
          barGapWidthPct: c.type === "barH" ? 45 : 55,
          chartColors: c.series.map((sr) => hx(sr.color)),
          showValue: !!c.values,
          dataLabelPosition: "outEnd",
          catAxisOrientation: c.type === "barH" ? "maxMin" : "minMax",
          catAxisLabelFrequency: c.type === "bar" ? String(Math.max(1, Math.ceil(c.labels.length / 12))) : undefined,
          valAxisHidden: c.type === "barH",
          ...(c.type === "barH" ? { valGridLine: { style: "none" } } : {}),
          valAxisMinVal: 0,
        } as PptxGenJS.IChartOpts);
      }
      return;
    }
  }
}

// ── Animations ──

const PRESET: Record<Exclude<Anim, "none">, { id: number; sub: number; dur: number }> = {
  fade: { id: 10, sub: 0, dur: 600 },
  rise: { id: 42, sub: 0, dur: 700 },
  wipe: { id: 22, sub: 8, dur: 700 },
  zoom: { id: 53, sub: 16, dur: 500 },
};

/** The timing tree for one slide: every listed shape enters by itself, staggered, when the slide opens. */
export function timingXml(items: { spid: number; anim: Exclude<Anim, "none">; kind: "sp" | "pic" | "graphicFrame" }[]): string {
  if (!items.length) return "";
  let id = 4;
  const stagger = Math.min(140, Math.floor(2600 / items.length));
  const tgt = (spid: number) => `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
  const effects = items.map((it, i) => {
    const p = PRESET[it.anim];
    const top = ++id;
    const set = `<p:set><p:cBhvr><p:cTn id="${++id}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${tgt(it.spid)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    const fade = (dur: number) => `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${++id}" dur="${dur}"/>${tgt(it.spid)}</p:cBhvr></p:animEffect>`;
    const prop = (attr: string, from: string, to: string, dur: number, fromIsNum = false) =>
      `<p:anim calcmode="lin" valueType="num"><p:cBhvr><p:cTn id="${++id}" dur="${dur}" fill="hold"/>${tgt(it.spid)}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val>${fromIsNum ? `<p:fltVal val="${from}"/>` : `<p:strVal val="${from}"/>`}</p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
    let body = set;
    if (it.anim === "fade") body += fade(p.dur);
    else if (it.anim === "rise") body += fade(p.dur) + prop("ppt_x", "#ppt_x", "#ppt_x", p.dur) + prop("ppt_y", "#ppt_y+.1", "#ppt_y", p.dur);
    else if (it.anim === "wipe") body += `<p:animEffect transition="in" filter="wipe(left)"><p:cBhvr><p:cTn id="${++id}" dur="${p.dur}"/>${tgt(it.spid)}</p:cBhvr></p:animEffect>`;
    else body += prop("ppt_w", "0", "#ppt_w", p.dur, true) + prop("ppt_h", "0", "#ppt_h", p.dur, true) + fade(p.dur);
    return `<p:par><p:cTn id="${top}" presetID="${p.id}" presetClass="entr" presetSubtype="${p.sub}" fill="hold"${it.kind === "pic" ? "" : ' grpId="0"'} nodeType="${i === 0 ? "afterEffect" : "withEffect"}"><p:stCondLst><p:cond delay="${i * stagger}"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`;
  });
  const bld = items
    .filter((it) => it.kind !== "pic")
    .map((it) => (it.kind === "graphicFrame" ? `<p:bldGraphic spid="${it.spid}" grpId="0"><p:bldAsOne/></p:bldGraphic>` : `<p:bldP spid="${it.spid}" grpId="0" animBg="1"/>`))
    .join("");
  return (
    `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>` +
    `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>` +
    `<p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>` +
    `<p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effects.join("")}</p:childTnLst></p:cTn></p:par>` +
    `</p:childTnLst></p:cTn></p:par>` +
    `</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>` +
    `</p:childTnLst></p:cTn></p:par></p:tnLst>${bld ? `<p:bldLst>${bld}</p:bldLst>` : ""}</p:timing>`
  );
}

/** Finds the animated shapes in a slide's XML by the names they were written with, in their order. */
export function animatedShapes(xml: string): { spid: number; anim: Exclude<Anim, "none">; kind: "sp" | "pic" | "graphicFrame" }[] {
  const out: { spid: number; anim: Exclude<Anim, "none">; kind: "sp" | "pic" | "graphicFrame"; order: number }[] = [];
  const re = /<p:cNvPr id="(\d+)" name="anim:(fade|rise|wipe|zoom):(\d+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const before = xml.slice(0, m.index);
    const at = { sp: before.lastIndexOf("<p:sp>"), pic: before.lastIndexOf("<p:pic>"), graphicFrame: before.lastIndexOf("<p:graphicFrame>") };
    const kind = (Object.entries(at).sort((a, b) => b[1] - a[1])[0][0]) as "sp" | "pic" | "graphicFrame";
    out.push({ spid: Number(m[1]), anim: m[2] as Exclude<Anim, "none">, kind, order: Number(m[3]) });
  }
  return out.sort((a, b) => a.order - b.order).map(({ spid, anim, kind }) => ({ spid, anim, kind }));
}

async function animate(buf: ArrayBuffer): Promise<Blob> {
  const zip = await JSZip.loadAsync(buf);
  const files = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
  for (const f of files) {
    let xml = await zip.file(f)!.async("string");
    if (xml.includes("<p:timing>")) continue;
    const items = animatedShapes(xml);
    const extra = `<p:transition spd="slow"><p:fade/></p:transition>${timingXml(items)}`;
    xml = xml.replace(/<\/p:clrMapOvr>(?![\s\S]*<\/p:clrMapOvr>)/, `</p:clrMapOvr>${extra}`);
    zip.file(f, xml);
  }
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", compression: "DEFLATE" });
}
