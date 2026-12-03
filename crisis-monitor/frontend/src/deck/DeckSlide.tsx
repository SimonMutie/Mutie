import type { CSSProperties, ReactNode } from "react";
import { SLIDE_H, SLIDE_W, type ChartSpec, type El, type Slide } from "./types";

/**
 * One slide drawn as HTML at a given width, from the same elements the PowerPoint is written from. With `animate`,
 * each element enters as it does in PowerPoint (fade, float in, wipe, zoom), staggered in the same order and timing.
 */

const DUR = { fade: 600, rise: 700, wipe: 700, zoom: 500 } as const;

export const DECK_CSS = `
@keyframes deck-fade{from{opacity:0}to{opacity:1}}
@keyframes deck-rise{from{opacity:0;transform:translateY(var(--rise))}to{opacity:1;transform:none}}
@keyframes deck-wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes deck-zoom{from{opacity:0;transform:scale(0)}to{opacity:1;transform:none}}
`;

export default function DeckSlide({ slide, width, animate = false }: { slide: Slide; width: number; animate?: boolean }) {
  const px = width / SLIDE_W;
  const pt = px / 72;
  const animated = slide.els.filter((e) => e.anim && e.anim !== "none").length;
  const stagger = Math.min(140, Math.floor(2600 / Math.max(1, animated)));
  let k = 0;
  return (
    <div style={{ position: "relative", width, height: SLIDE_H * px, background: slide.bg, overflow: "hidden", ["--rise" as string]: `${SLIDE_H * px * 0.1}px` } as CSSProperties}>
      {slide.els.map((el, i) => {
        const a = el.anim && el.anim !== "none" && animate ? el.anim : null;
        const delay = a ? k++ * stagger : 0;
        const box: CSSProperties = {
          position: "absolute",
          left: el.x * px,
          top: el.y * px,
          width: Math.max(1, el.w * px),
          height: Math.max(el.t === "line" ? 0 : 1, el.h * px),
          ...(a ? { animation: `deck-${a} ${DUR[a]}ms cubic-bezier(.2,.7,.2,1) ${delay}ms both` } : {}),
        };
        return <div key={i} style={box}>{render(el, px, pt)}</div>;
      })}
    </div>
  );
}

function render(el: El, px: number, pt: number): ReactNode {
  switch (el.t) {
    case "rect":
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            boxSizing: "border-box",
            background: el.fill ?? "transparent",
            opacity: el.alpha ?? 1,
            border: el.line ? `${Math.max(1, (el.lineW ?? 1) * pt)}px solid ${el.line}` : undefined,
            borderRadius: el.ellipse ? "50%" : el.radius ? el.radius * px : 0,
          }}
        />
      );
    case "line":
      return <div style={{ position: "absolute", left: 0, top: 0, width: "100%", borderTop: `${Math.max(1, el.width * pt)}px ${el.dash ? "dashed" : "solid"} ${el.color}` }} />;
    case "image":
      return <img src={el.src} alt="" style={{ width: "100%", height: "100%", objectFit: el.cover ? "cover" : "fill", opacity: el.alpha ?? 1, display: "block" }} />;
    case "text": {
      // Paragraphs: split on new lines inside runs and after runs marked as ending one.
      const paras: { text: string; r: (typeof el.runs)[number] }[][] = [[]];
      for (const r of el.runs) {
        const parts = r.text.split("\n");
        parts.forEach((p, i) => {
          if (i > 0) paras.push([]);
          paras[paras.length - 1].push({ text: p, r });
        });
        if (r.br) paras.push([]);
      }
      while (paras.length > 1 && paras[paras.length - 1].every((x) => !x.text)) paras.pop();
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: el.valign === "middle" ? "center" : el.valign === "bottom" ? "flex-end" : "flex-start",
            textAlign: el.align ?? "left",
            fontFamily: `"${el.font}", Calibri, Arial, sans-serif`,
            fontSize: el.size * pt,
            lineHeight: el.lineH ?? 1.18,
            color: el.color,
            fontWeight: el.bold ? 700 : 400,
            fontStyle: el.italic ? "italic" : "normal",
            letterSpacing: el.spacing ? el.spacing * pt : undefined,
            overflow: "visible",
          }}
        >
          {paras.map((p, i) => (
            <div key={i} style={{ marginBottom: i < paras.length - 1 ? el.size * 0.45 * pt : 0, paddingLeft: el.bullets ? 14 * pt : 0, position: "relative", minHeight: el.size * pt }}>
              {el.bullets && <span style={{ position: "absolute", left: 0 }}>•</span>}
              {p.map((x, j) => (
                <span key={j} style={{ fontWeight: (x.r.bold ?? el.bold) ? 700 : 400, fontStyle: (x.r.italic ?? el.italic) ? "italic" : "normal", color: x.r.color ?? el.color, fontSize: x.r.size ? x.r.size * pt : undefined, fontFamily: x.r.font ? `"${x.r.font}", sans-serif` : undefined }}>
                  {x.text}
                </span>
              ))}
            </div>
          ))}
        </div>
      );
    }
    case "chart":
      return <Chart c={el.chart} w={el.w * px} h={el.h * px} pt={pt} />;
  }
}

/** Charts drawn as SVG to look like their PowerPoint versions. */
function Chart({ c, w, h, pt }: { c: ChartSpec; w: number; h: number; pt: number }) {
  const fs = 9 * pt;
  const legendH = c.legend && c.type !== "doughnut" ? fs * 2.4 : 0;
  const legend = c.legend && c.type !== "doughnut" && (
    <g>
      {c.series.map((s, i) => {
        const x = w / 2 - (c.series.length * 110 * pt) / 2 + i * 110 * pt;
        return (
          <g key={i} transform={`translate(${x},${h - fs * 1.1})`}>
            <rect x={0} y={-fs * 0.8} width={fs * 0.9} height={fs * 0.9} fill={s.color} />
            <text x={fs * 1.3} y={0} fontSize={fs * 1.05} fill={c.axis} fontFamily={c.font}>{s.name}</text>
          </g>
        );
      })}
    </g>
  );
  const max = Math.max(1, ...c.series.flatMap((s) => s.values));
  const nice = niceMax(max);
  if (c.type === "doughnut") {
    const vals = c.series[0]?.values ?? [];
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const legendW = c.legend ? w * 0.42 : 0;
    const r = Math.min((w - legendW) / 2, h / 2) * 0.92;
    const cx = (w - legendW) / 2, cy = h / 2;
    const ri = r * ((c.hole ?? 60) / 100);
    let ang = -Math.PI / 2;
    return (
      <svg width={w} height={h} style={{ overflow: "visible" }}>
        {vals.map((v, i) => {
          const a0 = ang, a1 = ang + (v / total) * Math.PI * 2 - 0.0001;
          ang = a1;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const p = (rr: number, a: number) => `${cx + rr * Math.cos(a)},${cy + rr * Math.sin(a)}`;
          const mid = (a0 + a1) / 2;
          return (
            <g key={i}>
              <path d={`M${p(r, a0)}A${r},${r} 0 ${large} 1 ${p(r, a1)}L${p(ri, a1)}A${ri},${ri} 0 ${large} 0 ${p(ri, a0)}Z`} fill={c.colors?.[i] ?? c.series[0].color} stroke="#fff" strokeWidth={1.5 * pt} />
              {c.values && v / total > 0.06 && (
                <text x={cx + ((r + ri) / 2) * Math.cos(mid)} y={cy + ((r + ri) / 2) * Math.sin(mid) + fs * 0.35} fontSize={fs * 1.05} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={c.font}>{v}</text>
              )}
            </g>
          );
        })}
        {c.legend &&
          c.labels.map((l, i) => (
            <g key={i} transform={`translate(${w - legendW + fs},${cy - (c.labels.length * fs * 1.7) / 2 + i * fs * 1.7})`}>
              <rect x={0} y={0} width={fs * 0.9} height={fs * 0.9} fill={c.colors?.[i] ?? "#888"} />
              <text x={fs * 1.4} y={fs * 0.85} fontSize={fs * 1.05} fill={c.axis} fontFamily={c.font}>{l}</text>
            </g>
          ))}
      </svg>
    );
  }
  if (c.type === "barH") {
    const labW = w * 0.3;
    const plotW = w - labW - fs * 3;
    const ph = h - legendH;
    const group = ph / Math.max(1, c.labels.length);
    const bh = (group * 0.68) / c.series.length;
    return (
      <svg width={w} height={h} style={{ overflow: "visible" }}>
        {c.labels.map((l, i) => (
          <g key={i}>
            <text x={labW - fs * 0.6} y={i * group + group / 2 + fs * 0.35} fontSize={fs} fill={c.axis} textAnchor="end" fontFamily={c.font}>{l.length > 30 ? l.slice(0, 29) + "…" : l}</text>
            {c.series.map((s, j) => {
              const v = s.values[i] ?? 0;
              const bw = (v / nice) * plotW;
              const y = i * group + group * 0.16 + j * bh;
              return (
                <g key={j}>
                  <rect x={labW} y={y} width={Math.max(0, bw)} height={bh * 0.92} fill={s.color} />
                  {c.values && <text x={labW + bw + fs * 0.4} y={y + bh * 0.62} fontSize={fs * 0.95} fill={c.axis} fontFamily={c.font}>{v}</text>}
                </g>
              );
            })}
          </g>
        ))}
        {legend}
      </svg>
    );
  }
  // Vertical bars and lines share axes.
  const left = fs * 3;
  const bottom = fs * 2;
  const ph = h - legendH - bottom - fs * 0.5;
  const pw = w - left - fs;
  const y = (v: number) => fs * 0.5 + ph - (v / nice) * ph;
  const parts = [4, 5, 3, 2].find((q) => Number.isInteger(nice / q)) ?? 4;
  const ticks = Array.from({ length: parts + 1 }, (_, i) => Math.round((nice * i) / parts));
  const n = Math.max(1, c.labels.length);
  const every = Math.max(1, Math.ceil(n / (c.type === "line" ? 10 : 12)));
  const xAt = (i: number) => left + (pw * (i + 0.5)) / n;
  return (
    <svg width={w} height={h} style={{ overflow: "visible" }}>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={left} x2={left + pw} y1={y(t)} y2={y(t)} stroke={c.grid} strokeWidth={0.75} />
          <text x={left - fs * 0.5} y={y(t) + fs * 0.35} fontSize={fs} fill={c.axis} textAnchor="end" fontFamily={c.font}>{t}</text>
        </g>
      ))}
      {c.labels.map((l, i) => i % every === 0 && <text key={i} x={xAt(i)} y={fs * 0.5 + ph + fs * 1.4} fontSize={fs} fill={c.axis} textAnchor="middle" fontFamily={c.font}>{l}</text>)}
      {c.type === "bar"
        ? c.labels.map((_, i) => {
            const gw = (pw / n) * 0.64;
            const bw = gw / c.series.length;
            return c.series.map((s, j) => {
              const v = s.values[i] ?? 0;
              return <rect key={`${i}-${j}`} x={xAt(i) - gw / 2 + j * bw} y={y(v)} width={bw * 0.94} height={Math.max(0, fs * 0.5 + ph - y(v))} fill={s.color} />;
            });
          })
        : c.series.map((s, j) => (
            <g key={j}>
              <polyline points={s.values.map((v, i) => `${xAt(i)},${y(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={2.25 * pt * 1.2} strokeLinejoin="round" strokeLinecap="round" />
              {n <= 14 && s.values.map((v, i) => <circle key={i} cx={xAt(i)} cy={y(v)} r={3 * pt * 1.2} fill={s.color} />)}
            </g>
          ))}
      {legend}
    </svg>
  );
}

function niceMax(v: number): number {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
