import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { PoiClasses, PoiIncident } from "../../api";

/**
 * Charts for a point of interest, drawn as SVG (no chart library), sharing one visual language:
 *   - kinds of incident keep the same colours everywhere (the backend's palette, lib/incidentClass.ts);
 *   - rings run from deep navy (nearest) to pale teal (farthest);
 *   - fatalities are always red.
 * Each chart takes the incidents and the rings; aggregation is done here, so the dashboard page and the dashboard
 * widgets draw from exactly the same figures.
 */

export const RING_COLORS = ["#0b2545", "#13426b", "#1b6f8a", "#3c9aa8", "#7cc4c8", "#b9e0de"];
export const FATAL = "#c62828";
export const INK = "#14213d";
export const MUTED = "#6b7280";
export const GRID = "#eceef2";
const FONT = "Inter, Helvetica, Arial, sans-serif";

export const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km % 1 ? km.toFixed(1) : km} km`);
export const bandLabel = (rings: number[], i: number) => (i === 0 ? `0–${fmtKm(rings[0])}` : `${fmtKm(rings[i - 1])}–${fmtKm(rings[i])}`);

export interface KindStat {
  cls: string;
  n: number;
  deaths: number;
}
export interface PoiAgg {
  rings: number[];
  total: number;
  deaths: number;
  injured: number;
  abducted: number;
  /** Cumulative: everything within each ring. */
  within: { km: number; n: number; deaths: number; kinds: KindStat[] }[];
  /** By band: only what lies between one ring and the next. */
  bands: { label: string; n: number; deaths: number; kinds: KindStat[] }[];
  /** Kinds present, most frequent first. */
  kinds: string[];
}

function kindStats(list: PoiIncident[]): KindStat[] {
  const m = new Map<string, KindStat>();
  for (const i of list) {
    const s = m.get(i.cls) ?? { cls: i.cls, n: 0, deaths: 0 };
    s.n++;
    s.deaths += i.deaths;
    m.set(i.cls, s);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.deaths - a.deaths);
}

export function aggregate(incidents: PoiIncident[], rings: number[]): PoiAgg {
  const inRing = incidents.filter((i) => i.ring >= 0 && i.ring < rings.length);
  return {
    rings,
    total: inRing.length,
    deaths: inRing.reduce((a, i) => a + i.deaths, 0),
    injured: inRing.reduce((a, i) => a + i.injured, 0),
    abducted: inRing.reduce((a, i) => a + i.abducted, 0),
    within: rings.map((km, r) => {
      const l = inRing.filter((i) => i.ring <= r);
      return { km, n: l.length, deaths: l.reduce((a, i) => a + i.deaths, 0), kinds: kindStats(l) };
    }),
    bands: rings.map((_, r) => {
      const l = inRing.filter((i) => i.ring === r);
      return { label: bandLabel(rings, r), n: l.length, deaths: l.reduce((a, i) => a + i.deaths, 0), kinds: kindStats(l) };
    }),
    kinds: kindStats(inRing).map((k) => k.cls),
  };
}

const nice = (v: number) => {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v / 4));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p * 4 >= v) return m * p * 4;
  return 40 * p;
};

export function ChartCard({ title, subtitle, children, right, style }: { title: string; subtitle?: string; children: ReactNode; right?: ReactNode; style?: CSSProperties }) {
  return (
    <section style={{ background: "#fff", border: "1px solid #e6e8ee", borderRadius: 12, padding: "16px 18px 14px", boxShadow: "0 1px 2px rgba(16,24,40,0.04)", display: "flex", flexDirection: "column", gap: 10, minWidth: 0, ...style }}>
      <header style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: INK, letterSpacing: "-0.01em" }}>{title}</h3>
          {subtitle && <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{subtitle}</div>}
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

export function KindLegend({ kinds, classes }: { kinds: string[]; classes: PoiClasses }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", fontSize: 11.5, color: "#374151" }}>
      {kinds.map((k) => (
        <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <i style={{ width: 9, height: 9, borderRadius: 2, background: classes[k]?.color ?? "#999", display: "inline-block" }} />
          {classes[k]?.short ?? k}
        </span>
      ))}
    </div>
  );
}

// ── Decomposition tree ───────────────────────────────────────────────────

/**
 * The decomposition: every incident around the point → within each ring → by kind → fatalities by kind, in that
 * order. Click a ring to decompose it; the kinds and their fatalities follow.
 */
export function DecompositionTree({ agg, classes, initialRing }: { agg: PoiAgg; classes: PoiClasses; initialRing?: number }) {
  const [sel, setSel] = useState(Math.min(agg.rings.length - 1, initialRing ?? Math.min(1, agg.rings.length - 1)));
  const ring = agg.within[Math.min(sel, agg.within.length - 1)];
  const kinds = ring?.kinds ?? [];
  const rowH = 40, gap = 8, colW = 200, colGap = 56, top = 34;
  const rows = Math.max(agg.rings.length, kinds.length, 1);
  const H = top + rows * (rowH + gap) + 8;
  const W = colW * 4 + colGap * 3;
  const x = (c: number) => c * (colW + colGap);
  const y = (r: number) => top + r * (rowH + gap);
  const maxRingN = Math.max(1, ...agg.within.map((w) => w.n));
  const maxKindN = Math.max(1, ...kinds.map((k) => k.n));
  const maxDeaths = Math.max(1, ...kinds.map((k) => k.deaths));
  const rootY = y(0);
  const link = (x1: number, y1: number, x2: number, y2: number, color: string, w: number, key: string) => {
    const mx = (x1 + x2) / 2;
    return <path key={key} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={w} />;
  };
  const node = (props: { key: string; cx: number; cy: number; label: string; value: string; frac: number; color: string; on?: boolean; onClick?: () => void; sub?: string }) => (
    <g key={props.key} transform={`translate(${props.cx},${props.cy})`} onClick={props.onClick} style={{ cursor: props.onClick ? "pointer" : "default" }}>
      <rect width={colW} height={rowH} rx={8} fill={props.on ? "#f3f7fb" : "#fff"} stroke={props.on ? props.color : "#e2e5ec"} strokeWidth={props.on ? 2 : 1} />
      <rect x={1} y={rowH - 6} width={Math.max(4, (colW - 2) * props.frac)} height={5} rx={2.5} fill={props.color} />
      <text x={10} y={17} fontSize={12} fontWeight={600} fill={INK}>{props.label.length > 24 ? props.label.slice(0, 23) + "…" : props.label}</text>
      {props.sub && <text x={10} y={30} fontSize={10.5} fill={MUTED}>{props.sub}</text>}
      <text x={colW - 10} y={22} fontSize={16} fontWeight={800} fill={INK} textAnchor="end" style={{ fontVariantNumeric: "tabular-nums" }}>{props.value}</text>
    </g>
  );
  const heads = ["All incidents", "Within each ring", `By kind · within ${fmtKm(agg.rings[sel] ?? 0)}`, "Fatalities by kind"];
  return (
    <div style={{ overflowX: "auto" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ minWidth: 760, fontFamily: FONT }} role="img" aria-label="Decomposition of incidents by ring, kind and fatalities">
        {heads.map((h, c) => (
          <text key={h} x={x(c)} y={14} fontSize={10.5} fontWeight={700} fill={MUTED} letterSpacing="0.08em">{h.toUpperCase()}</text>
        ))}
        {agg.within.map((w, r) => link(x(0) + colW, rootY + rowH / 2, x(1), y(r) + rowH / 2, RING_COLORS[r] ?? "#888", Math.max(1.5, (w.n / Math.max(1, agg.total)) * 14), `l0${r}`))}
        {kinds.map((k, r) => link(x(1) + colW, y(sel) + rowH / 2, x(2), y(r) + rowH / 2, classes[k.cls]?.color ?? "#888", Math.max(1.5, (k.n / Math.max(1, ring.n)) * 14), `l1${r}`))}
        {kinds.map((k, r) => link(x(2) + colW, y(r) + rowH / 2, x(3), y(r) + rowH / 2, FATAL, k.deaths ? 2 : 1, `l2${r}`))}
        {node({ key: "root", cx: x(0), cy: rootY, label: `Within ${fmtKm(agg.rings[agg.rings.length - 1] ?? 0)}`, sub: `${agg.deaths.toLocaleString()} killed`, value: agg.total.toLocaleString(), frac: 1, color: INK })}
        {agg.within.map((w, r) =>
          node({ key: `r${r}`, cx: x(1), cy: y(r), label: `Within ${fmtKm(w.km)}`, sub: `${w.deaths.toLocaleString()} killed`, value: w.n.toLocaleString(), frac: w.n / maxRingN, color: RING_COLORS[r] ?? "#888", on: r === sel, onClick: () => setSel(r) })
        )}
        {kinds.map((k, r) => node({ key: `k${r}`, cx: x(2), cy: y(r), label: classes[k.cls]?.label ?? k.cls, sub: `${Math.round((k.n / Math.max(1, ring.n)) * 100)}% of incidents`, value: k.n.toLocaleString(), frac: k.n / maxKindN, color: classes[k.cls]?.color ?? "#888" }))}
        {kinds.map((k, r) => node({ key: `d${r}`, cx: x(3), cy: y(r), label: classes[k.cls]?.short ?? k.cls, sub: k.n ? `${(k.deaths / k.n).toFixed(1)} per incident` : "", value: k.deaths.toLocaleString(), frac: k.deaths / maxDeaths, color: FATAL }))}
        {!kinds.length && <text x={x(2)} y={y(0) + 24} fontSize={12} fill={MUTED}>No incidents within this ring in the period.</text>}
      </svg>
    </div>
  );
}

// ── Rings × kinds ────────────────────────────────────────────────────────

/** One stacked bar per band (0–2 km, 2–5 km…), split by kind, with the band's fatalities beside it. */
export function RingKindBars({ agg, classes, cumulative = false }: { agg: PoiAgg; classes: PoiClasses; cumulative?: boolean }) {
  const rows = cumulative ? agg.within.map((w) => ({ label: `Within ${fmtKm(w.km)}`, n: w.n, deaths: w.deaths, kinds: w.kinds })) : agg.bands;
  const max = Math.max(1, ...rows.map((r) => r.n));
  const maxD = Math.max(1, ...rows.map((r) => r.deaths));
  const W = 640, L = 96, BAR = 380, D = 110, rowH = 34, T = 8;
  const H = T + rows.length * rowH + 22;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT }} role="img" aria-label="Incidents by ring and kind">
      {rows.map((r, i) => {
        let cx = L;
        const yy = T + i * rowH;
        return (
          <g key={r.label}>
            <rect x={0} y={yy + 8} width={8} height={16} rx={2} fill={RING_COLORS[i]} />
            <text x={14} y={yy + 21} fontSize={12} fontWeight={600} fill={INK}>{r.label}</text>
            <rect x={L} y={yy + 6} width={BAR} height={20} rx={4} fill="#f4f5f8" />
            {r.kinds.map((k) => {
              const w = (k.n / max) * BAR;
              const el = (
                <g key={k.cls}>
                  <rect x={cx} y={yy + 6} width={Math.max(0, w - 1)} height={20} fill={classes[k.cls]?.color ?? "#999"}>
                    <title>{`${classes[k.cls]?.label ?? k.cls}: ${k.n} incidents, ${k.deaths} killed`}</title>
                  </rect>
                  {w > 26 && <text x={cx + w / 2} y={yy + 20} fontSize={10.5} fontWeight={700} fill="#fff" textAnchor="middle">{k.n}</text>}
                </g>
              );
              cx += w;
              return el;
            })}
            <text x={L + BAR + 8} y={yy + 21} fontSize={12.5} fontWeight={800} fill={INK} style={{ fontVariantNumeric: "tabular-nums" }}>{r.n}</text>
            <rect x={W - D} y={yy + 10} width={Math.max(2, ((D - 34) * r.deaths) / maxD)} height={12} rx={3} fill={FATAL} fillOpacity={r.deaths ? 0.9 : 0.15} />
            <text x={W - 2} y={yy + 21} fontSize={12} fontWeight={700} fill={FATAL} textAnchor="end">{r.deaths}</text>
          </g>
        );
      })}
      <text x={L} y={H - 4} fontSize={10.5} fill={MUTED}>incidents, split by kind</text>
      <text x={W - D} y={H - 4} fontSize={10.5} fill={FATAL}>killed</text>
    </svg>
  );
}

// ── Over time ────────────────────────────────────────────────────────────

/** Incidents per month (per week for short periods), stacked by ring band, with fatalities as a line. */
export function TrendChart({ incidents, rings, days }: { incidents: PoiIncident[]; rings: number[]; days: number | null }) {
  const dated = incidents.filter((i) => i.date && i.ring >= 0);
  const weekly = days != null && days <= 120;
  const keyOf = (d: string) => {
    if (!weekly) return d.slice(0, 7);
    const t = new Date(d + "T00:00:00Z");
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
    return t.toISOString().slice(0, 10);
  };
  const buckets = useMemo(() => {
    if (!dated.length) return [] as { key: string; bands: number[]; deaths: number }[];
    const keys: string[] = [];
    const first = dated.reduce((m, i) => (i.date! < m ? i.date! : m), dated[0].date!);
    const start = days ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10) : first;
    const t = new Date(keyOf(start < first && !days ? first : start) + (weekly ? "T00:00:00Z" : "-01T00:00:00Z"));
    const end = new Date();
    while (t <= end && keys.length < 120) {
      keys.push(weekly ? t.toISOString().slice(0, 10) : t.toISOString().slice(0, 7));
      if (weekly) t.setUTCDate(t.getUTCDate() + 7);
      else t.setUTCMonth(t.getUTCMonth() + 1);
    }
    const m = new Map(keys.map((k) => [k, { key: k, bands: rings.map(() => 0), deaths: 0 }]));
    for (const i of dated) {
      const b = m.get(keyOf(i.date!));
      if (!b) continue;
      b.bands[i.ring]++;
      b.deaths += i.deaths;
    }
    return [...m.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incidents, rings, days]);
  if (!buckets.length) return <Empty text="No dated incidents in the period." />;
  const W = 640, H = 230, L = 34, R = 34, T = 12, B = 30;
  const max = nice(Math.max(1, ...buckets.map((b) => b.bands.reduce((a, n) => a + n, 0))));
  const maxD = nice(Math.max(1, ...buckets.map((b) => b.deaths)));
  const bw = (W - L - R) / buckets.length;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const yd = (v: number) => T + (H - T - B) * (1 - v / maxD);
  const every = Math.ceil(buckets.length / 8);
  const label = (k: string) => (weekly ? new Date(k + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : new Date(k + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit" }));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT }} role="img" aria-label="Incidents over time by ring">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke={GRID} />
          <text x={L - 6} y={y(max * f) + 4} fontSize={10} fill={MUTED} textAnchor="end">{Math.round(max * f)}</text>
          <text x={W - R + 6} y={yd(maxD * f) + 4} fontSize={10} fill={FATAL} fillOpacity={0.7}>{Math.round(maxD * f)}</text>
        </g>
      ))}
      {buckets.map((b, i) => {
        let acc = 0;
        return (
          <g key={b.key}>
            {b.bands.map((n, r) => {
              const y1 = y(acc + n), y0 = y(acc);
              acc += n;
              return n ? <rect key={r} x={L + i * bw + bw * 0.14} y={y1} width={bw * 0.72} height={Math.max(0, y0 - y1)} fill={RING_COLORS[r]}><title>{`${label(b.key)} · ${bandLabel(rings, r)}: ${n}`}</title></rect> : null;
            })}
            {i % every === 0 && <text x={L + i * bw + bw / 2} y={H - B + 16} fontSize={10} fill={MUTED} textAnchor="middle">{label(b.key)}</text>}
          </g>
        );
      })}
      <path d={buckets.map((b, i) => `${i ? "L" : "M"}${(L + i * bw + bw / 2).toFixed(1)},${yd(b.deaths).toFixed(1)}`).join("")} fill="none" stroke={FATAL} strokeWidth={2} strokeLinejoin="round" />
      {buckets.map((b, i) => b.deaths > 0 && <circle key={b.key} cx={L + i * bw + bw / 2} cy={yd(b.deaths)} r={2.8} fill="#fff" stroke={FATAL} strokeWidth={1.6}><title>{`${label(b.key)}: ${b.deaths} killed`}</title></circle>)}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#c7cbd3" />
    </svg>
  );
}

// ── Direction ────────────────────────────────────────────────────────────

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
/** Which side incidents come from: 16 sectors, stacked by ring band (nearest at the centre). */
export function DirectionRose({ incidents, rings }: { incidents: PoiIncident[]; rings: number[] }) {
  const counts = COMPASS.map((d) => rings.map((_, r) => incidents.filter((i) => i.direction === d && i.ring === r).length));
  const totals = counts.map((c) => c.reduce((a, n) => a + n, 0));
  const max = Math.max(1, ...totals);
  const S = 300, C = S / 2, R0 = 16, R1 = C - 30;
  const rr = (v: number) => R0 + (R1 - R0) * Math.sqrt(v / max);
  const arc = (a0: number, a1: number, r0: number, r1: number) => {
    const p = (a: number, r: number) => [C + r * Math.sin(a), C - r * Math.cos(a)];
    const [x0, y0] = p(a0, r1), [x1, y1] = p(a1, r1), [x2, y2] = p(a1, r0), [x3, y3] = p(a0, r0);
    return `M${x0},${y0} A${r1},${r1} 0 0 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 0 0 ${x3},${y3} Z`;
  };
  const top = totals.indexOf(Math.max(...totals));
  return (
    <svg viewBox={`0 0 ${S} ${S}`} width="100%" style={{ maxWidth: 340, display: "block", margin: "0 auto", fontFamily: FONT }} role="img" aria-label="Incidents by direction">
      {[0.25, 0.5, 0.75, 1].map((f) => <circle key={f} cx={C} cy={C} r={rr(max * f)} fill="none" stroke={GRID} />)}
      {counts.map((bands, d) => {
        const a = (d * Math.PI * 2) / 16;
        let acc = 0;
        return bands.map((n, r) => {
          if (!n) return null;
          const p = arc(a - Math.PI / 16 + 0.02, a + Math.PI / 16 - 0.02, rr(acc), rr(acc + n));
          acc += n;
          return <path key={`${d}-${r}`} d={p} fill={RING_COLORS[r]}><title>{`${COMPASS[d]} · ${bandLabel(rings, r)}: ${n}`}</title></path>;
        });
      })}
      {COMPASS.map((d, i) => {
        const a = (i * Math.PI * 2) / 16;
        const major = i % 4 === 0;
        return (
          <text key={d} x={C + (C - 14) * Math.sin(a)} y={C - (C - 14) * Math.cos(a) + 4} fontSize={major ? 12 : 9.5} fontWeight={major || i === top ? 800 : 500} fill={i === top ? FATAL : major ? INK : MUTED} textAnchor="middle">{d}</text>
        );
      })}
      <circle cx={C} cy={C} r={5} fill={INK} stroke="#fff" strokeWidth={2} />
    </svg>
  );
}

// ── Distance ─────────────────────────────────────────────────────────────

/** How far from the point incidents happen, with the ring boundaries marked. */
export function DistanceProfile({ incidents, rings }: { incidents: PoiIncident[]; rings: number[] }) {
  const reach = rings[rings.length - 1] ?? 1;
  const n = 24;
  const step = reach / n;
  const bins = Array.from({ length: n }, (_, b) => incidents.filter((i) => i.distance_km >= b * step && i.distance_km < (b + 1) * step && i.ring >= 0));
  const max = nice(Math.max(1, ...bins.map((b) => b.length)));
  const W = 640, H = 200, L = 30, R = 10, T = 12, B = 30;
  const bw = (W - L - R) / n;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const xk = (km: number) => L + ((W - L - R) * km) / reach;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT }} role="img" aria-label="Incidents by distance">
      {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke={GRID} /><text x={L - 6} y={y(max * f) + 4} fontSize={10} fill={MUTED} textAnchor="end">{Math.round(max * f)}</text></g>)}
      {bins.map((b, i) => {
        const mid = (i + 0.5) * step;
        const r = rings.findIndex((k) => mid <= k);
        const deaths = b.reduce((a, x) => a + x.deaths, 0);
        return (
          <rect key={i} x={L + i * bw + 1} y={y(b.length)} width={bw - 2} height={y(0) - y(b.length)} rx={2} fill={RING_COLORS[r < 0 ? rings.length - 1 : r]}>
            <title>{`${fmtKm(i * step)}–${fmtKm((i + 1) * step)}: ${b.length} incidents, ${deaths} killed`}</title>
          </rect>
        );
      })}
      {rings.map((k, r) => (
        <g key={k}>
          <line x1={xk(k)} x2={xk(k)} y1={T} y2={H - B} stroke={INK} strokeDasharray="3 3" strokeOpacity={0.5} />
          <text x={xk(k) - 4} y={T + 10 + (r % 2) * 12} fontSize={10.5} fontWeight={700} fill={INK} textAnchor="end">{fmtKm(k)}</text>
        </g>
      ))}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#c7cbd3" />
      {[0, 0.25, 0.5, 0.75, 1].map((f) => <text key={f} x={xk(reach * f)} y={H - B + 16} fontSize={10} fill={MUTED} textAnchor="middle">{fmtKm(reach * f)}</text>)}
    </svg>
  );
}

// ── When ─────────────────────────────────────────────────────────────────

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Day of week against hour of day (when times are recorded) or month; darker = more incidents. */
export function WhenHeat({ incidents }: { incidents: PoiIncident[] }) {
  const dated = incidents.filter((i) => i.date);
  const timed = dated.filter((i) => i.time && /^\d{1,2}:/.test(i.time));
  const byHour = timed.length >= Math.max(8, dated.length * 0.3);
  const cols = byHour ? 24 : 12;
  const grid = Array.from({ length: 7 }, () => new Array(cols).fill(0));
  for (const i of byHour ? timed : dated) {
    const d = new Date(i.date! + "T12:00:00Z");
    const dow = (d.getUTCDay() + 6) % 7;
    const c = byHour ? Math.min(23, parseInt(i.time!.split(":")[0], 10)) : d.getUTCMonth();
    grid[dow][c]++;
  }
  const max = Math.max(1, ...grid.flat());
  const W = 640, L = 36, T = 18, cw = (W - L) / cols, ch = 22;
  const H = T + 7 * ch + 4;
  const MON = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
  if (!dated.length) return <Empty text="No dated incidents in the period." />;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT }} role="img" aria-label={byHour ? "Incidents by day and hour" : "Incidents by day and month"}>
      {Array.from({ length: cols }, (_, c) => (byHour ? c % 3 === 0 : true) && <text key={c} x={L + c * cw + cw / 2} y={12} fontSize={10} fill={MUTED} textAnchor="middle">{byHour ? `${String(c).padStart(2, "0")}h` : MON[c]}</text>)}
      {grid.map((row, d) => (
        <g key={d}>
          <text x={0} y={T + d * ch + 15} fontSize={10.5} fill={MUTED}>{DAYS[d]}</text>
          {row.map((v, c) => (
            <rect key={c} x={L + c * cw + 1} y={T + d * ch + 1} width={cw - 2} height={ch - 2} rx={3} fill={v ? INK : "#f2f4f7"} fillOpacity={v ? 0.12 + 0.88 * (v / max) : 1}>
              <title>{`${DAYS[d]} ${byHour ? `${c}:00` : MON[c]}: ${v}`}</title>
            </rect>
          ))}
        </g>
      ))}
    </svg>
  );
}

/** A ranked list as bars (actors, places). */
export function RankBars({ items, color = INK, unit = "" }: { items: { label: string; value: number; sub?: string }[]; color?: string; unit?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <Empty text="Nothing recorded." />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      {items.map((i) => (
        <div key={i.label} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "2px 10px", alignItems: "center", fontSize: 12.5 }}>
          <span style={{ color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={i.label}>{i.label}{i.sub && <span style={{ color: MUTED }}> · {i.sub}</span>}</span>
          <b style={{ color: INK, fontVariantNumeric: "tabular-nums" }}>{i.value.toLocaleString()}{unit}</b>
          <div style={{ gridColumn: "1 / -1", height: 6, borderRadius: 3, background: "#f0f2f5" }}>
            <div style={{ width: `${(i.value / max) * 100}%`, height: "100%", borderRadius: 3, background: color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Kinds as a ring (donut) with the total in the middle. */
export function KindDonut({ kinds, classes, metric = "n", centerLabel }: { kinds: KindStat[]; classes: PoiClasses; metric?: "n" | "deaths"; centerLabel: string }) {
  const total = kinds.reduce((a, k) => a + k[metric], 0);
  const S = 200, C = S / 2, R = 84, r = 56;
  let a0 = -Math.PI / 2;
  if (!total) return <Empty text="Nothing recorded." />;
  return (
    <svg viewBox={`0 0 ${S} ${S}`} width="100%" style={{ maxWidth: 220, display: "block", margin: "0 auto", fontFamily: FONT }} role="img" aria-label={centerLabel}>
      {kinds.filter((k) => k[metric] > 0).map((k) => {
        const a1 = a0 + (k[metric] / total) * Math.PI * 2;
        const large = a1 - a0 > Math.PI ? 1 : 0;
        const p = (a: number, rad: number) => `${C + rad * Math.cos(a)},${C + rad * Math.sin(a)}`;
        const d = `M${p(a0, R)} A${R},${R} 0 ${large} 1 ${p(a1 - 0.004, R)} L${p(a1 - 0.004, r)} A${r},${r} 0 ${large} 0 ${p(a0, r)} Z`;
        a0 = a1;
        return <path key={k.cls} d={d} fill={classes[k.cls]?.color ?? "#999"}><title>{`${classes[k.cls]?.label ?? k.cls}: ${k[metric]}`}</title></path>;
      })}
      <text x={C} y={C + 2} fontSize={26} fontWeight={800} fill={metric === "deaths" ? FATAL : INK} textAnchor="middle">{total.toLocaleString()}</text>
      <text x={C} y={C + 20} fontSize={10.5} fill={MUTED} textAnchor="middle">{centerLabel}</text>
    </svg>
  );
}

export function Empty({ text }: { text: string }) {
  return <div style={{ padding: "26px 8px", textAlign: "center", color: MUTED, fontSize: 12.5 }}>{text}</div>;
}
