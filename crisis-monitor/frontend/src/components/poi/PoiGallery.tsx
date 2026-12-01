import { useMemo, useState, type ReactNode } from "react";
import type { PoiAnalysis, PoiClasses, PoiIncident } from "../../api";
import { Empty, fmtKm, mix, usePoiTheme, type PoiChartTheme } from "./PoiCharts";

/**
 * More visuals for a point of interest's dashboard (and its dashboard widget): a radar scope, headline tiles with
 * sparklines, a daily calendar, running totals against the previous period, what changed by kind, the human toll,
 * a treemap, a 24-hour clock, the week's rhythm, the closest calls, quiet streaks, a threat gauge, actors by kind,
 * severity, sources, "is it getting closer?", lethality, small multiples by kind and a word cloud.
 * Each draws from the incidents of the chosen period (and the period before it, where a change is shown) and takes
 * the dashboard's theme.
 */

export interface GalleryData {
  incidents: PoiIncident[];
  prev: PoiIncident[];
  rings: number[];
  days: number | null;
  classes: PoiClasses;
  center: { lat: number; lng: number };
  analysis?: PoiAnalysis | null;
}

const FONT = "Inter, Helvetica, Arial, sans-serif";
const DAY = 86_400_000;
const inRings = (l: PoiIncident[]) => l.filter((i) => i.ring >= 0);
const toll = (i: PoiIncident) => i.deaths + i.injured + i.abducted;
const kindColor = (classes: PoiClasses, k: string) => classes[k]?.color ?? "#8a94a6";
const kindName = (classes: PoiClasses, k: string) => classes[k]?.short ?? classes[k]?.label ?? k;
const dayMs = (d: string) => Date.parse(d + "T12:00:00Z");
const today = () => new Date(new Date().toISOString().slice(0, 10) + "T12:00:00Z").getTime();
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);

/** True bearing (degrees from north) from the point to an incident. */
function bearing(c: { lat: number; lng: number }, i: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const y = Math.sin((i.lng - c.lng) * r) * Math.cos(i.lat * r);
  const x = Math.cos(c.lat * r) * Math.sin(i.lat * r) - Math.sin(c.lat * r) * Math.cos(i.lat * r) * Math.cos((i.lng - c.lng) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}

/** The period's span in days: the chosen one, or from the oldest incident. */
function spanDays(d: GalleryData): number {
  if (d.days) return d.days;
  const ts = d.incidents.filter((i) => i.date).map((i) => dayMs(i.date!));
  return ts.length ? Math.max(30, Math.ceil((today() - Math.min(...ts)) / DAY) + 1) : 365;
}

function byKind(l: PoiIncident[]): { cls: string; n: number; deaths: number; injured: number; abducted: number }[] {
  const m = new Map<string, { cls: string; n: number; deaths: number; injured: number; abducted: number }>();
  for (const i of l) {
    const s = m.get(i.cls) ?? { cls: i.cls, n: 0, deaths: 0, injured: 0, abducted: 0 };
    s.n++;
    s.deaths += i.deaths;
    s.injured += i.injured;
    s.abducted += i.abducted;
    m.set(i.cls, s);
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

function Chip({ on, children, onClick }: { on: boolean; children: ReactNode; onClick: () => void }) {
  const th = usePoiTheme();
  return (
    <button onClick={onClick} aria-pressed={on} style={{ padding: "3px 10px", fontSize: 11.5, borderRadius: 999, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${on ? th.accent : th.border}`, background: on ? th.accent : th.surface, color: on ? "#fff" : th.ink, fontWeight: 600 }}>
      {children}
    </button>
  );
}

// ── Radar scope ───────────────────────────────────────────────────────────

/** Every incident where it lies around the point: true bearing, distance (square-root scale), colour by kind, size by toll. */
export function RadarScope(d: GalleryData) {
  const th = usePoiTheme();
  const list = inRings(d.incidents);
  const reach = d.rings[d.rings.length - 1] ?? 1;
  const S = 420, C = S / 2, R = C - 26;
  const rr = (km: number) => R * Math.sqrt(Math.min(km, reach) / reach);
  const dots = list.map((i) => ({ i, a: (bearing(d.center, i) * Math.PI) / 180 })).sort((a, b) => toll(a.i) - toll(b.i));
  if (!list.length) return <Empty text="No incidents within the rings in this period." />;
  const sweep = `rgba(${th.dark ? "120,220,200" : "27,111,138"},0.16)`;
  return (
    <svg viewBox={`0 0 ${S} ${S}`} width="100%" style={{ maxWidth: 520, display: "block", margin: "0 auto", fontFamily: FONT }} role="img" aria-label="Radar of incidents around the point">
      <defs>
        <radialGradient id="poi-radar-bg"><stop offset="0%" stopColor={mix(th.surface, th.accent, th.dark ? 0.18 : 0.06)} /><stop offset="100%" stopColor={th.surface} /></radialGradient>
        <linearGradient id="poi-radar-sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor={sweep} stopOpacity={0} /><stop offset="100%" stopColor={sweep} /></linearGradient>
      </defs>
      <circle cx={C} cy={C} r={R} fill="url(#poi-radar-bg)" stroke={th.border} />
      <path d={`M${C},${C} L${C},${C - R} A${R},${R} 0 0 1 ${C + R * Math.sin(Math.PI / 4)},${C - R * Math.cos(Math.PI / 4)} Z`} fill="url(#poi-radar-sweep)" />
      {d.rings.map((km, r) => (
        <g key={km}>
          <circle cx={C} cy={C} r={rr(km)} fill="none" stroke={th.rings[r] ?? th.grid} strokeDasharray={r === d.rings.length - 1 ? undefined : "4 4"} strokeOpacity={0.8} />
          <text x={C + rr(km) * Math.sin(0.35) + 3} y={C - rr(km) * Math.cos(0.35) + 11} fontSize={10} fontWeight={600} fill={th.muted}>{fmtKm(km)}</text>
        </g>
      ))}
      {[0, 45, 90, 135].map((a) => {
        const t = (a * Math.PI) / 180;
        return <line key={a} x1={C - R * Math.sin(t)} y1={C + R * Math.cos(t)} x2={C + R * Math.sin(t)} y2={C - R * Math.cos(t)} stroke={th.grid} />;
      })}
      {["N", "E", "S", "W"].map((l, k) => {
        const t = (k * Math.PI) / 2;
        return <text key={l} x={C + (R + 14) * Math.sin(t)} y={C - (R + 14) * Math.cos(t) + 4} fontSize={12} fontWeight={800} fill={th.ink} textAnchor="middle">{l}</text>;
      })}
      {dots.map(({ i, a }) => {
        const r = rr(i.distance_km);
        const size = 3.2 + Math.min(9, Math.sqrt(toll(i)) * 1.6);
        return (
          <circle key={i.id} cx={C + r * Math.sin(a)} cy={C - r * Math.cos(a)} r={size} fill={kindColor(d.classes, i.cls)} fillOpacity={0.78} stroke={i.deaths ? th.fatal : th.surface} strokeWidth={i.deaths ? 1.6 : 1}>
            <title>{`${i.date ?? "Undated"} · ${kindName(d.classes, i.cls)} · ${fmtKm(i.distance_km)} ${i.direction}${i.deaths ? ` · ${i.deaths} killed` : ""}\n${i.title}`}</title>
          </circle>
        );
      })}
      <circle cx={C} cy={C} r={6} fill={th.ink} stroke={th.surface} strokeWidth={2.5} />
    </svg>
  );
}

// ── Headline tiles ────────────────────────────────────────────────────────

function Spark({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(1, ...values);
  const W = 120, H = 30;
  const pts = values.map((v, k) => `${(k / Math.max(1, values.length - 1)) * W},${H - 2 - (v / max) * (H - 4)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={30} preserveAspectRatio="none" aria-hidden>
      <polyline points={`0,${H} ${pts} ${W},${H}`} fill={color} fillOpacity={0.12} stroke="none" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
    </svg>
  );
}

/** Weekly (or monthly) counts over the period, oldest first. */
function series(d: GalleryData, value: (i: PoiIncident) => number, buckets = 16): number[] {
  const span = spanDays(d);
  const size = Math.max(1, Math.ceil(span / buckets));
  const out = new Array(buckets).fill(0);
  const end = today();
  for (const i of inRings(d.incidents)) {
    if (!i.date) continue;
    const back = Math.floor((end - dayMs(i.date)) / DAY / size);
    if (back >= 0 && back < buckets) out[buckets - 1 - back] += value(i);
  }
  return out;
}

/** The period's headline figures, each with its change from the period before and its shape over time. */
export function KpiTiles(d: GalleryData) {
  const th = usePoiTheme();
  const cur = inRings(d.incidents), prev = inRings(d.prev);
  const sum = (l: PoiIncident[], f: (i: PoiIncident) => number) => l.reduce((a, i) => a + f(i), 0);
  const tiles: { label: string; f: (i: PoiIncident) => number; color: string; badUp: boolean }[] = [
    { label: "Incidents", f: () => 1, color: th.accent, badUp: true },
    { label: "Killed", f: (i) => i.deaths, color: th.fatal, badUp: true },
    { label: "Injured", f: (i) => i.injured, color: "#ef6c00", badUp: true },
    { label: "Abducted", f: (i) => i.abducted, color: "#00838f", badUp: true },
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
      {tiles.map((t) => {
        const a = sum(cur, t.f), b = sum(prev, t.f), ch = pct(a, b);
        const up = a > b;
        return (
          <div key={t.label} style={{ border: `1px solid ${th.border}`, borderRadius: 10, padding: "10px 12px", background: mix(th.surface, t.color, 0.04) }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: th.muted, textTransform: "uppercase" }}>{t.label}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 28, fontWeight: 800, color: t.color, fontVariantNumeric: "tabular-nums" }}>{a.toLocaleString()}</span>
              {d.prev.length > 0 || b > 0 ? (
                <span style={{ fontSize: 12, fontWeight: 700, color: a === b ? th.muted : up === t.badUp ? th.fatal : "#2e7d32" }}>{a === b ? "= same" : `${up ? "▲" : "▼"} ${Math.abs(ch)}%`}</span>
              ) : null}
            </div>
            <Spark values={series(d, t.f)} color={t.color} />
            <div style={{ fontSize: 11, color: th.muted }}>previous period: {b.toLocaleString()}</div>
          </div>
        );
      })}
    </div>
  );
}

// ── Calendar ──────────────────────────────────────────────────────────────

/** Every day as a square, week by week; darker = more incidents, red edge = someone killed. */
export function DailyCalendar(d: GalleryData) {
  const th = usePoiTheme();
  const weeks = Math.min(53, Math.max(8, Math.ceil(spanDays(d) / 7)));
  const end = today();
  const endDow = (new Date(end).getUTCDay() + 6) % 7;
  const start = end - (weeks * 7 - 1 - (6 - endDow)) * DAY;
  const counts = new Map<number, { n: number; deaths: number }>();
  for (const i of inRings(d.incidents)) {
    if (!i.date) continue;
    const t = dayMs(i.date);
    const s = counts.get(t) ?? { n: 0, deaths: 0 };
    s.n++;
    s.deaths += i.deaths;
    counts.set(t, s);
  }
  const max = Math.max(1, ...[...counts.values()].map((v) => v.n));
  const cell = 13, gap = 2, L = 28, T = 16;
  const W = L + weeks * (cell + gap), H = T + 7 * (cell + gap);
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const cells: ReactNode[] = [];
  const months: ReactNode[] = [];
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    for (let k = 0; k < 7; k++) {
      const t = start + (w * 7 + k) * DAY;
      if (t > end) continue;
      const v = counts.get(t);
      const date = new Date(t);
      if (k === 0 && date.getUTCMonth() !== lastMonth) {
        lastMonth = date.getUTCMonth();
        months.push(<text key={`m${w}`} x={L + w * (cell + gap)} y={11} fontSize={10} fill={th.muted}>{MON[lastMonth]}</text>);
      }
      cells.push(
        <rect key={t} x={L + w * (cell + gap)} y={T + k * (cell + gap)} width={cell} height={cell} rx={3} fill={v ? th.accent : th.track} fillOpacity={v ? 0.2 + 0.8 * (v.n / max) : 1} stroke={v?.deaths ? th.fatal : "none"} strokeWidth={1.5}>
          <title>{`${date.toISOString().slice(0, 10)}: ${v?.n ?? 0} incidents${v?.deaths ? `, ${v.deaths} killed` : ""}`}</title>
        </rect>
      );
    }
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ minWidth: Math.min(W, 520), maxWidth: W * 1.25, display: "block", margin: "0 auto", fontFamily: FONT }} role="img" aria-label="Incidents per day">
        {months}
        {["Mon", "", "Wed", "", "Fri", "", "Sun"].map((l, k) => <text key={k} x={0} y={T + k * (cell + gap) + 10} fontSize={9.5} fill={th.muted}>{l}</text>)}
        {cells}
      </svg>
    </div>
  );
}

// ── Running total ─────────────────────────────────────────────────────────

/** Incidents (or the killed) adding up through the period, with the previous period's pace dashed behind. */
export function RunningTotal(d: GalleryData) {
  const th = usePoiTheme();
  const [metric, setMetric] = useState<"n" | "deaths">("n");
  const span = spanDays(d);
  const end = today();
  const val = (i: PoiIncident) => (metric === "n" ? 1 : i.deaths);
  const curve = (l: PoiIncident[], offset: number) => {
    const per = new Array(span).fill(0);
    for (const i of inRings(l)) {
      if (!i.date) continue;
      const k = span - 1 - Math.floor((end - offset - dayMs(i.date)) / DAY);
      if (k >= 0 && k < span) per[k] += val(i);
    }
    let acc = 0;
    return per.map((v) => (acc += v));
  };
  const cur = curve(d.incidents, 0);
  const prev = d.days ? curve(d.prev, d.days * DAY) : [];
  const max = Math.max(1, cur[cur.length - 1] ?? 0, prev[prev.length - 1] ?? 0) * 1.1;
  const W = 640, H = 220, L = 36, R = 12, T = 12, B = 26;
  const x = (k: number) => L + ((W - L - R) * k) / Math.max(1, span - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const path = (c: number[]) => c.map((v, k) => `${k ? "L" : "M"}${x(k)},${y(v)}`).join(" ");
  const color = metric === "n" ? th.accent : th.fatal;
  return (
    <>
      <div style={{ display: "flex", gap: 4 }}>
        <Chip on={metric === "n"} onClick={() => setMetric("n")}>Incidents</Chip>
        <Chip on={metric === "deaths"} onClick={() => setMetric("deaths")}>Killed</Chip>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT }} role="img" aria-label="Running total">
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke={th.grid} /><text x={L - 6} y={y(max * f) + 4} fontSize={10} fill={th.muted} textAnchor="end">{Math.round(max * f)}</text></g>)}
        {prev.length > 0 && <path d={path(prev)} fill="none" stroke={th.muted} strokeDasharray="5 4" strokeWidth={1.6} />}
        <path d={`${path(cur)} L${x(span - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={color} fillOpacity={0.1} />
        <path d={path(cur)} fill="none" stroke={color} strokeWidth={2.4} />
        <text x={x(span - 1) - 4} y={y(cur[cur.length - 1] ?? 0) - 6} fontSize={12} fontWeight={800} fill={color} textAnchor="end">{(cur[cur.length - 1] ?? 0).toLocaleString()}</text>
        {prev.length > 0 && <text x={x(span - 1) - 4} y={Math.min(H - B - 4, y(prev[prev.length - 1] ?? 0) + 14)} fontSize={10.5} fill={th.muted} textAnchor="end">previous period {prev[prev.length - 1] ?? 0}</text>}
        <text x={L} y={H - 6} fontSize={10} fill={th.muted}>{new Date(end - (span - 1) * DAY).toISOString().slice(0, 10)}</text>
        <text x={W - R} y={H - 6} fontSize={10} fill={th.muted} textAnchor="end">today</text>
      </svg>
    </>
  );
}

// ── What changed ──────────────────────────────────────────────────────────

/** Each kind, this period against the one before: which are rising, which falling. */
export function KindChange(d: GalleryData) {
  const th = usePoiTheme();
  const cur = new Map(byKind(inRings(d.incidents)).map((k) => [k.cls, k.n]));
  const prev = new Map(byKind(inRings(d.prev)).map((k) => [k.cls, k.n]));
  const rows = [...new Set([...cur.keys(), ...prev.keys()])].map((k) => ({ k, a: cur.get(k) ?? 0, b: prev.get(k) ?? 0 })).map((r) => ({ ...r, delta: r.a - r.b })).sort((p, q) => q.delta - p.delta);
  if (!d.days) return <Empty text="Choose a period (not All time) to compare it with the one before." />;
  if (!rows.length) return <Empty text="Nothing in this period or the one before." />;
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.delta)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {rows.map((r) => (
        <div key={r.k} style={{ display: "grid", gridTemplateColumns: "110px 1fr 1fr 70px", alignItems: "center", gap: 6, fontSize: 12 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 5, color: th.ink, overflow: "hidden", whiteSpace: "nowrap" }}><i style={{ width: 8, height: 8, borderRadius: 2, background: kindColor(d.classes, r.k), flex: "none" }} />{kindName(d.classes, r.k)}</span>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>{r.delta < 0 && <div style={{ width: `${(-r.delta / max) * 100}%`, height: 12, borderRadius: "6px 0 0 6px", background: "#2e7d32", opacity: 0.85 }} />}</div>
          <div>{r.delta > 0 && <div style={{ width: `${(r.delta / max) * 100}%`, height: 12, borderRadius: "0 6px 6px 0", background: th.fatal, opacity: 0.85 }} />}</div>
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: r.delta > 0 ? th.fatal : r.delta < 0 ? "#2e7d32" : th.muted, fontWeight: 700 }} title={`${r.a} now, ${r.b} before`}>{r.delta > 0 ? "+" : ""}{r.delta} <span style={{ color: th.muted, fontWeight: 400 }}>({r.a})</span></span>
        </div>
      ))}
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: th.muted }}><span>◀ fewer than before</span><span>more than before ▶</span></div>
    </div>
  );
}

// ── Human toll ────────────────────────────────────────────────────────────

/** Killed, injured and abducted for each kind of incident. */
export function HumanToll(d: GalleryData) {
  const th = usePoiTheme();
  const rows = byKind(inRings(d.incidents)).filter((k) => k.deaths + k.injured + k.abducted > 0).sort((a, b) => b.deaths + b.injured + b.abducted - (a.deaths + a.injured + a.abducted));
  if (!rows.length) return <Empty text="No one recorded killed, injured or abducted in this period." />;
  const max = Math.max(1, ...rows.map((r) => r.deaths + r.injured + r.abducted));
  const parts = [{ key: "deaths" as const, label: "Killed", color: th.fatal }, { key: "injured" as const, label: "Injured", color: "#ef6c00" }, { key: "abducted" as const, label: "Abducted", color: "#00838f" }];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 12, fontSize: 11.5, color: th.ink }}>{parts.map((p) => <span key={p.key} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}><i style={{ width: 9, height: 9, borderRadius: 2, background: p.color }} />{p.label}</span>)}</div>
      {rows.map((r) => (
        <div key={r.cls} style={{ fontSize: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: th.ink }}><span>{kindName(d.classes, r.cls)}</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{r.deaths} · {r.injured} · {r.abducted}</b></div>
          <div style={{ display: "flex", height: 10, borderRadius: 5, overflow: "hidden", background: th.track, width: `${((r.deaths + r.injured + r.abducted) / max) * 100}%`, minWidth: 6 }}>
            {parts.map((p) => r[p.key] > 0 && <div key={p.key} style={{ flex: r[p.key], background: p.color }} title={`${p.label}: ${r[p.key]}`} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Treemap ───────────────────────────────────────────────────────────────

interface Box { x: number; y: number; w: number; h: number }
/** Squarified treemap layout. */
function squarify<T extends { v: number }>(items: T[], box: Box): (T & Box)[] {
  const out: (T & Box)[] = [];
  const total = items.reduce((a, i) => a + i.v, 0);
  if (!total) return out;
  let rest = [...items].sort((a, b) => b.v - a.v);
  let { x, y, w, h } = box;
  const scale = (w * h) / total;
  while (rest.length) {
    const short = Math.min(w, h);
    let row: T[] = [];
    let best = Infinity;
    for (const it of rest) {
      const next = [...row, it];
      const s = next.reduce((a, i) => a + i.v * scale, 0);
      const worst = Math.max(...next.map((i) => Math.max((short * short * i.v * scale) / (s * s), (s * s) / (short * short * i.v * scale))));
      if (worst > best) break;
      best = worst;
      row = next;
    }
    const s = row.reduce((a, i) => a + i.v * scale, 0);
    const thick = s / short;
    let off = 0;
    for (const it of row) {
      const len = (it.v * scale) / thick;
      out.push(w >= h ? { ...it, x, y: y + off, w: thick, h: len } : { ...it, x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    rest = rest.slice(row.length);
  }
  return out;
}

/** Kinds as blocks sized by incidents, each split into its categories (tactics). */
export function KindTreemap(d: GalleryData) {
  const th = usePoiTheme();
  const W = 640, H = 300;
  const kinds = byKind(inRings(d.incidents)).map((k) => ({ ...k, v: k.n }));
  if (!kinds.length) return <Empty text="No incidents within the rings in this period." />;
  const blocks = squarify(kinds, { x: 0, y: 0, w: W, h: H });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT, borderRadius: 8 }} role="img" aria-label="Kinds and categories">
      {blocks.map((b) => {
        const cats = new Map<string, number>();
        for (const i of inRings(d.incidents)) if (i.cls === b.cls) cats.set(i.category || "Other", (cats.get(i.category || "Other") ?? 0) + 1);
        const inner = squarify([...cats].map(([c, v]) => ({ c, v })), { x: b.x + 3, y: b.y + 20, w: Math.max(0, b.w - 6), h: Math.max(0, b.h - 23) });
        const base = kindColor(d.classes, b.cls);
        const lum = (() => { const p = [1, 3, 5].map((k) => parseInt(base.slice(k, k + 2), 16) / 255); return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; })();
        const innerInk = lum < 0.25 ? "#ffffff" : "#14213d";
        return (
          <g key={b.cls}>
            <rect x={b.x + 1} y={b.y + 1} width={Math.max(0, b.w - 2)} height={Math.max(0, b.h - 2)} rx={6} fill={base} />
            {b.w > 60 && <text x={b.x + 8} y={b.y + 15} fontSize={11.5} fontWeight={800} fill="#fff">{kindName(d.classes, b.cls)} · {b.n}</text>}
            {inner.map((c, k) => (
              <g key={c.c}>
                <rect x={c.x + 1} y={c.y + 1} width={Math.max(0, c.w - 2)} height={Math.max(0, c.h - 2)} rx={4} fill={mix(base, "#ffffff", (lum < 0.25 ? 0.18 : 0.12) + (k % 4) * 0.08)} fillOpacity={0.9}>
                  <title>{`${kindName(d.classes, b.cls)} · ${c.c}: ${c.v}`}</title>
                </rect>
                {c.w > 70 && c.h > 22 && <text x={c.x + 6} y={c.y + 15} fontSize={10.5} fill={innerInk}>{c.c.length > Math.floor(c.w / 6.5) ? c.c.slice(0, Math.floor(c.w / 6.5) - 1) + "…" : c.c} ({c.v})</text>}
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

// ── 24-hour clock ─────────────────────────────────────────────────────────

/** When in the day incidents happen, as a clock face (needs recorded times). */
export function DayClock(d: GalleryData) {
  const th = usePoiTheme();
  const timed = inRings(d.incidents).filter((i) => i.time && /^\d{1,2}:/.test(i.time));
  if (timed.length < 5) return <Empty text="Too few incidents have a recorded time to draw the clock." />;
  const hours = new Array(24).fill(0);
  const deadly = new Array(24).fill(0);
  for (const i of timed) {
    const h = Math.min(23, parseInt(i.time!.split(":")[0], 10));
    hours[h]++;
    deadly[h] += i.deaths;
  }
  const max = Math.max(1, ...hours);
  const S = 320, C = S / 2, R0 = 38, R1 = C - 28;
  const arc = (h: number, r: number) => {
    const a0 = (h / 24) * Math.PI * 2 + 0.02, a1 = ((h + 1) / 24) * Math.PI * 2 - 0.02;
    const p = (a: number, rad: number) => `${C + rad * Math.sin(a)},${C - rad * Math.cos(a)}`;
    return `M${p(a0, R0)} L${p(a0, r)} A${r},${r} 0 0 1 ${p(a1, r)} L${p(a1, R0)} A${R0},${R0} 0 0 0 ${p(a0, R0)} Z`;
  };
  const night = (h: number) => h < 6 || h >= 19;
  const peak = hours.indexOf(max);
  return (
    <svg viewBox={`0 0 ${S} ${S}`} width="100%" style={{ maxWidth: 360, display: "block", margin: "0 auto", fontFamily: FONT }} role="img" aria-label="Incidents by hour of day">
      <circle cx={C} cy={C} r={R1} fill="none" stroke={th.grid} />
      {hours.map((n, h) => (
        <path key={h} d={arc(h, R0 + (R1 - R0) * (n / max))} fill={night(h) ? mix(th.accent, th.ink, 0.4) : th.rings[2] ?? th.accent} fillOpacity={n ? 0.9 : 0.15}>
          <title>{`${String(h).padStart(2, "0")}:00–${String(h + 1).padStart(2, "0")}:00 · ${n} incidents${deadly[h] ? `, ${deadly[h]} killed` : ""}`}</title>
        </path>
      ))}
      {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => {
        const a = (h / 24) * Math.PI * 2;
        return <text key={h} x={C + (R1 + 14) * Math.sin(a)} y={C - (R1 + 14) * Math.cos(a) + 4} fontSize={10.5} fontWeight={h % 6 === 0 ? 800 : 500} fill={th.ink} textAnchor="middle">{String(h).padStart(2, "0")}</text>;
      })}
      <text x={C} y={C - 2} fontSize={18} fontWeight={800} fill={th.ink} textAnchor="middle">{String(peak).padStart(2, "0")}h</text>
      <text x={C} y={C + 14} fontSize={9.5} fill={th.muted} textAnchor="middle">busiest hour</text>
    </svg>
  );
}

// ── Week rhythm ───────────────────────────────────────────────────────────

/** Incidents by day of the week, with the killed as a line. */
export function WeekRhythm(d: GalleryData) {
  const th = usePoiTheme();
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const n = new Array(7).fill(0), k = new Array(7).fill(0);
  for (const i of inRings(d.incidents)) {
    if (!i.date) continue;
    const w = (new Date(dayMs(i.date)).getUTCDay() + 6) % 7;
    n[w]++;
    k[w] += i.deaths;
  }
  if (!n.some(Boolean)) return <Empty text="No dated incidents in this period." />;
  const max = Math.max(1, ...n), maxK = Math.max(1, ...k);
  const W = 420, H = 200, L = 10, B = 24, T = 16, bw = (W - L * 2) / 7;
  const y = (v: number, m: number) => T + (H - T - B) * (1 - v / m);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT }} role="img" aria-label="Incidents by day of the week">
      {n.map((v, w) => (
        <g key={w}>
          <rect x={L + w * bw + 6} y={y(v, max)} width={bw - 12} height={y(0, max) - y(v, max)} rx={5} fill={w >= 5 ? th.rings[3] ?? th.accent : th.rings[1] ?? th.accent}><title>{`${names[w]}: ${v} incidents, ${k[w]} killed`}</title></rect>
          <text x={L + w * bw + bw / 2} y={y(v, max) - 4} fontSize={11} fontWeight={700} fill={th.ink} textAnchor="middle">{v}</text>
          <text x={L + w * bw + bw / 2} y={H - 6} fontSize={11} fill={th.muted} textAnchor="middle">{names[w]}</text>
        </g>
      ))}
      <polyline points={k.map((v, w) => `${L + w * bw + bw / 2},${y(v, maxK)}`).join(" ")} fill="none" stroke={th.fatal} strokeWidth={2} />
      {k.map((v, w) => <circle key={w} cx={L + w * bw + bw / 2} cy={y(v, maxK)} r={3} fill={th.fatal} />)}
    </svg>
  );
}

// ── Closest calls ─────────────────────────────────────────────────────────

/** The nearest incidents of the period, on a distance ladder. */
export function ClosestCalls(d: GalleryData) {
  const th = usePoiTheme();
  const near = [...inRings(d.incidents)].sort((a, b) => a.distance_km - b.distance_km).slice(0, 10);
  if (!near.length) return <Empty text="No incidents within the rings in this period." />;
  const max = Math.max(near[near.length - 1].distance_km, 0.1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      {near.map((i) => (
        <div key={i.id} style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 10, alignItems: "center", fontSize: 12 }}>
          <b style={{ color: i.distance_km < (d.rings[0] ?? 1) ? th.fatal : th.ink, fontVariantNumeric: "tabular-nums", textAlign: "right" }}>{fmtKm(i.distance_km)}</b>
          <div style={{ minWidth: 0 }}>
            <div style={{ position: "relative", height: 4, background: th.track, borderRadius: 2 }}>
              <div style={{ position: "absolute", left: `${(i.distance_km / max) * 100}%`, top: -4, width: 12, height: 12, marginLeft: -6, borderRadius: "50%", background: kindColor(d.classes, i.cls), border: `2px solid ${th.surface}` }} />
            </div>
            <div style={{ marginTop: 5, color: th.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={i.title}>
              <span style={{ color: th.muted }}>{i.date ?? "—"} · {i.direction} · {kindName(d.classes, i.cls)}</span> {i.title}{i.deaths ? <b style={{ color: th.fatal }}> · {i.deaths} killed</b> : null}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Quiet streaks ─────────────────────────────────────────────────────────

/** For each ring: days since the last incident, and the longest quiet spell in the period. */
export function QuietStreaks(d: GalleryData) {
  const th = usePoiTheme();
  const end = today();
  const span = spanDays(d);
  const rows = d.rings.map((km, r) => {
    const ts = [...new Set(inRings(d.incidents).filter((i) => i.ring <= r && i.date).map((i) => dayMs(i.date!)))].sort((a, b) => a - b);
    const since = ts.length ? Math.round((end - ts[ts.length - 1]) / DAY) : null;
    let longest = 0;
    let prev = end - (span - 1) * DAY;
    for (const t of [...ts, end + DAY]) {
      longest = Math.max(longest, Math.round((t - prev) / DAY) - 1);
      prev = t;
    }
    return { km, since, longest: Math.max(0, longest) };
  });
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(3, rows.length)}, minmax(0,1fr))`, gap: 10 }}>
      {rows.map((r, k) => (
        <div key={r.km} style={{ border: `1px solid ${th.border}`, borderTop: `3px solid ${th.rings[k] ?? th.accent}`, borderRadius: 8, padding: "8px 10px" }}>
          <div style={{ fontSize: 11, color: th.muted, fontWeight: 700 }}>WITHIN {fmtKm(r.km).toUpperCase()}</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: r.since === null ? "#2e7d32" : r.since <= 2 ? th.fatal : th.ink }}>{r.since === null ? "None" : r.since === 0 ? "Today" : `${r.since} d`}</div>
          <div style={{ fontSize: 11, color: th.muted }}>{r.since === null ? "no incident in the period" : "since the last incident"}</div>
          <div style={{ fontSize: 11.5, color: th.ink, marginTop: 4 }}>Longest quiet spell: <b>{r.longest} days</b></div>
        </div>
      ))}
    </div>
  );
}

// ── Threat gauge ──────────────────────────────────────────────────────────

/** A 0–100 index of how much violence reaches the point: incidents a month, weighted by how close and how deadly. */
export function threatIndex(d: GalleryData): number {
  const reach = d.rings[d.rings.length - 1] ?? 1;
  const span = spanDays(d);
  const score = inRings(d.incidents).reduce((a, i) => a + (1 + i.deaths * 0.6 + i.injured * 0.2 + i.abducted * 0.4) * (1.2 - i.distance_km / reach), 0) * (30 / span);
  return Math.round(100 * (1 - Math.exp(-score / 12)));
}
export function ThreatGauge(d: GalleryData) {
  const th = usePoiTheme();
  const v = threatIndex(d);
  const band = v >= 75 ? { l: "Extreme", c: "#7a0c0c" } : v >= 50 ? { l: "High", c: th.fatal } : v >= 25 ? { l: "Moderate", c: "#ef8f00" } : { l: "Low", c: "#2e7d32" };
  const W = 300, H = 212, C = W / 2, Y = 140, R = 120;
  const pt = (f: number, r: number) => [C - r * Math.cos(Math.PI * f), Y - r * Math.sin(Math.PI * f)];
  const seg = (f0: number, f1: number, color: string) => {
    const [x0, y0] = pt(f0, R), [x1, y1] = pt(f1, R), [x2, y2] = pt(f1, R - 22), [x3, y3] = pt(f0, R - 22);
    return <path d={`M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1} L${x2},${y2} A${R - 22},${R - 22} 0 0 0 ${x3},${y3} Z`} fill={color} />;
  };
  const [nx, ny] = pt(v / 100, R - 30);
  // On dark themes the band's colour is lifted so the number stays readable.
  const ink = th.dark ? mix(band.c, "#ffffff", 0.45) : band.c;
  return (
    <div style={{ textAlign: "center" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 320, fontFamily: FONT }} role="img" aria-label={`Threat index ${v} of 100`}>
        {seg(0, 0.25, "#2e7d32")}{seg(0.25, 0.5, "#ef8f00")}{seg(0.5, 0.75, th.fatal)}{seg(0.75, 1, "#7a0c0c")}
        <line x1={C} y1={Y} x2={nx} y2={ny} stroke={th.ink} strokeWidth={4} strokeLinecap="round" />
        <circle cx={C} cy={Y} r={8} fill={th.ink} />
        <text x={C} y={Y + 42} fontSize={30} fontWeight={800} fill={ink} textAnchor="middle">{v}</text>
        <text x={C} y={Y + 64} fontSize={13} fontWeight={800} fill={ink} textAnchor="middle">{band.l.toUpperCase()}</text>
      </svg>
      <div style={{ fontSize: 11.5, color: th.muted, lineHeight: 1.4 }}>
        Incidents a month around the point, weighted by how close and how deadly they were.
        {d.analysis?.risk_level && <> Analyst's assessment: <b style={{ color: th.ink }}>{d.analysis.risk_level}</b>, {d.analysis.trend?.toLowerCase()}.</>}
      </div>
    </div>
  );
}

// ── Actors by kind ────────────────────────────────────────────────────────

/** Who does what: the most-named actors against the kinds of incident. */
export function ActorMatrix(d: GalleryData) {
  const th = usePoiTheme();
  const list = inRings(d.incidents).filter((i) => i.actor && i.actor.trim());
  const actors = [...list.reduce((m, i) => m.set(i.actor!.trim(), (m.get(i.actor!.trim()) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([a]) => a);
  const kinds = byKind(list).slice(0, 7).map((k) => k.cls);
  if (!actors.length) return <Empty text="No actors named in this period." />;
  const cell = (a: string, k: string) => list.filter((i) => i.actor!.trim() === a && i.cls === k).length;
  const max = Math.max(1, ...actors.flatMap((a) => kinds.map((k) => cell(a, k))));
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 3, fontSize: 11.5, color: th.ink, width: "100%" }}>
        <thead><tr><th />{kinds.map((k) => <th key={k} style={{ fontWeight: 700, color: th.muted, padding: "0 2px", whiteSpace: "nowrap" }}><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: kindColor(d.classes, k), marginRight: 4 }} />{kindName(d.classes, k)}</th>)}</tr></thead>
        <tbody>
          {actors.map((a) => (
            <tr key={a}>
              <td style={{ whiteSpace: "nowrap", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", paddingRight: 6 }} title={a}>{a}</td>
              {kinds.map((k) => {
                const v = cell(a, k);
                return <td key={k} title={`${a} · ${kindName(d.classes, k)}: ${v}`} style={{ textAlign: "center", borderRadius: 5, padding: "5px 0", fontWeight: 700, background: v ? mix(th.surface, kindColor(d.classes, k), 0.15 + 0.75 * (v / max)) : th.track, color: v / max > 0.55 ? "#fff" : th.ink }}>{v || ""}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Severity ──────────────────────────────────────────────────────────────

const SEV_ORDER = ["critical", "extreme", "high", "elevated", "medium", "moderate", "low", "minor"];
/** Incidents by recorded severity, worst first. */
export function SeverityBars(d: GalleryData) {
  const th = usePoiTheme();
  const m = new Map<string, number>();
  for (const i of inRings(d.incidents)) {
    const s = (i.severity ?? "").trim() || "Not graded";
    m.set(s, (m.get(s) ?? 0) + 1);
  }
  const rank = (s: string) => { const k = SEV_ORDER.findIndex((x) => s.toLowerCase().includes(x)); return k < 0 ? 99 : k; };
  const rows = [...m].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1]);
  if (!rows.length) return <Empty text="No incidents within the rings in this period." />;
  const max = Math.max(...rows.map((r) => r[1]));
  const color = (s: string) => { const k = rank(s); return k <= 1 ? "#7a0c0c" : k <= 3 ? th.fatal : k <= 5 ? "#ef8f00" : k <= 7 ? "#2e7d32" : th.muted; };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {rows.map(([s, v]) => (
        <div key={s} style={{ display: "grid", gridTemplateColumns: "100px 1fr 40px", gap: 8, alignItems: "center", fontSize: 12, color: th.ink }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s}</span>
          <div style={{ height: 12, background: th.track, borderRadius: 6 }}><div style={{ width: `${(v / max) * 100}%`, height: "100%", borderRadius: 6, background: color(s) }} /></div>
          <b style={{ textAlign: "right" }}>{v}</b>
        </div>
      ))}
    </div>
  );
}

// ── Sources ───────────────────────────────────────────────────────────────

/** Where the picture comes from: the incident database and the Lens's monitoring, month by month. */
export function SourceSplit(d: GalleryData) {
  const th = usePoiTheme();
  const list = inRings(d.incidents).filter((i) => i.date);
  const months = [...new Set(list.map((i) => i.date!.slice(0, 7)))].sort().slice(-12);
  if (!months.length) return <Empty text="No dated incidents in this period." />;
  const db = months.map((m) => list.filter((i) => i.source === "database" && i.date!.startsWith(m)).length);
  const lens = months.map((m) => list.filter((i) => i.source === "lens" && i.date!.startsWith(m)).length);
  const max = Math.max(1, ...months.map((_, k) => db[k] + lens[k]));
  const W = 560, H = 190, L = 8, B = 22, T = 10, bw = (W - L * 2) / months.length;
  const y = (v: number) => (H - T - B) * (v / max);
  const cDb = th.palette[1] ?? th.accent, cLens = th.palette[2] ?? th.rings[2];
  const totDb = db.reduce((a, b) => a + b, 0), totLens = lens.reduce((a, b) => a + b, 0);
  return (
    <>
      <div style={{ display: "flex", gap: 14, fontSize: 12, color: th.ink }}>
        <span><i style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: cDb, marginRight: 5 }} />Your incident database <b>{totDb}</b></span>
        <span><i style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: cLens, marginRight: 5 }} />Lens monitoring <b>{totLens}</b></span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT }} role="img" aria-label="Incidents by source and month">
        {months.map((m, k) => (
          <g key={m}>
            <rect x={L + k * bw + 4} y={H - B - y(db[k])} width={bw - 8} height={y(db[k])} fill={cDb} rx={2}><title>{`${m} · your database: ${db[k]}`}</title></rect>
            <rect x={L + k * bw + 4} y={H - B - y(db[k]) - y(lens[k])} width={bw - 8} height={y(lens[k])} fill={cLens} rx={2}><title>{`${m} · Lens monitoring: ${lens[k]}`}</title></rect>
            <text x={L + k * bw + bw / 2} y={H - 6} fontSize={9.5} fill={th.muted} textAnchor="middle">{m.slice(2).replace("-", "/")}</text>
          </g>
        ))}
      </svg>
    </>
  );
}

// ── Getting closer? ───────────────────────────────────────────────────────

/** Each incident by date and distance, with the monthly median distance: is the violence moving towards the point? */
export function Approach(d: GalleryData) {
  const th = usePoiTheme();
  const list = inRings(d.incidents).filter((i) => i.date);
  if (list.length < 3) return <Empty text="Too few dated incidents to see a direction." />;
  const reach = d.rings[d.rings.length - 1] ?? 1;
  const ts = list.map((i) => dayMs(i.date!));
  const t0 = Math.min(...ts), t1 = Math.max(today(), ...ts);
  const W = 640, H = 240, L = 44, R = 12, T = 12, B = 26;
  const x = (t: number) => L + ((W - L - R) * (t - t0)) / Math.max(DAY, t1 - t0);
  const y = (km: number) => T + (H - T - B) * (km / reach);
  const months = [...new Set(list.map((i) => i.date!.slice(0, 7)))].sort();
  const med = months.map((m) => {
    const ds = list.filter((i) => i.date!.startsWith(m)).map((i) => i.distance_km).sort((a, b) => a - b);
    return { t: Date.parse(m + "-15T12:00:00Z"), km: ds[Math.floor(ds.length / 2)] };
  });
  const first = med[0]?.km ?? 0, last = med[med.length - 1]?.km ?? 0;
  const verdict = med.length < 2 ? null : last < first * 0.85 ? { l: "Moving closer", c: th.fatal } : last > first * 1.15 ? { l: "Moving away", c: "#2e7d32" } : { l: "Holding steady", c: th.muted };
  return (
    <>
      {verdict && <div style={{ fontSize: 13, fontWeight: 800, color: verdict.c }}>{verdict.l} <span style={{ fontWeight: 400, color: th.muted }}>· median distance {fmtKm(first)} → {fmtKm(last)}</span></div>}
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ fontFamily: FONT }} role="img" aria-label="Incident distance over time">
        {d.rings.map((km, r) => (
          <g key={km}>
            <line x1={L} x2={W - R} y1={y(km)} y2={y(km)} stroke={th.rings[r] ?? th.grid} strokeDasharray="4 4" />
            <text x={L - 6} y={y(km) + 4} fontSize={10} fill={th.muted} textAnchor="end">{fmtKm(km)}</text>
          </g>
        ))}
        <text x={L - 6} y={T + 4} fontSize={10} fill={th.ink} textAnchor="end" fontWeight={700}>point</text>
        <line x1={L} x2={W - R} y1={T} y2={T} stroke={th.ink} />
        {list.map((i) => <circle key={i.id} cx={x(dayMs(i.date!))} cy={y(i.distance_km)} r={2.6 + Math.min(6, Math.sqrt(toll(i)) * 1.3)} fill={kindColor(d.classes, i.cls)} fillOpacity={0.7}><title>{`${i.date} · ${fmtKm(i.distance_km)} ${i.direction} · ${kindName(d.classes, i.cls)}\n${i.title}`}</title></circle>)}
        {med.length > 1 && <polyline points={med.map((m) => `${x(m.t)},${y(m.km)}`).join(" ")} fill="none" stroke={th.ink} strokeWidth={2.4} strokeLinejoin="round" />}
        <text x={L} y={H - 6} fontSize={10} fill={th.muted}>{new Date(t0).toISOString().slice(0, 10)}</text>
        <text x={W - R} y={H - 6} fontSize={10} fill={th.muted} textAnchor="end">{new Date(t1).toISOString().slice(0, 10)}</text>
      </svg>
    </>
  );
}

// ── Lethality ─────────────────────────────────────────────────────────────

/** How deadly each kind of incident is: the killed per incident, and the share of incidents in which someone died. */
export function Lethality(d: GalleryData) {
  const th = usePoiTheme();
  const list = inRings(d.incidents);
  const rows = byKind(list).map((k) => ({ ...k, rate: k.deaths / k.n, share: list.filter((i) => i.cls === k.cls && i.deaths > 0).length / k.n })).sort((a, b) => b.rate - a.rate);
  if (!rows.length) return <Empty text="No incidents within the rings in this period." />;
  const max = Math.max(0.1, ...rows.map((r) => r.rate));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {rows.map((r) => (
        <div key={r.cls} style={{ display: "grid", gridTemplateColumns: "110px 1fr 92px", gap: 8, alignItems: "center", fontSize: 12, color: th.ink }}>
          <span style={{ display: "flex", gap: 5, alignItems: "center", overflow: "hidden", whiteSpace: "nowrap" }}><i style={{ width: 8, height: 8, borderRadius: 2, background: kindColor(d.classes, r.cls), flex: "none" }} />{kindName(d.classes, r.cls)}</span>
          <div style={{ position: "relative", height: 14, background: th.track, borderRadius: 7 }}>
            <div style={{ width: `${(r.rate / max) * 100}%`, height: "100%", borderRadius: 7, background: mix(th.fatal, th.surface, 0.15) }} />
          </div>
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }} title={`${r.deaths} killed in ${r.n} incidents; someone died in ${Math.round(r.share * 100)}% of them`}><b>{r.rate.toFixed(2)}</b> <span style={{ color: th.muted }}>· {Math.round(r.share * 100)}% fatal</span></span>
        </div>
      ))}
      <div style={{ fontSize: 11, color: th.muted }}>Killed per incident; and the share of incidents in which someone died.</div>
    </div>
  );
}

// ── Small multiples ───────────────────────────────────────────────────────

/** One small chart per kind of incident, on the same scale, so their rhythms can be compared. */
export function KindMultiples(d: GalleryData) {
  const th = usePoiTheme();
  const kinds = byKind(inRings(d.incidents)).slice(0, 9);
  if (!kinds.length) return <Empty text="No incidents within the rings in this period." />;
  const per = kinds.map((k) => ({ k, s: series({ ...d, incidents: d.incidents.filter((i) => i.cls === k.cls) }, () => 1, 20) }));
  const max = Math.max(1, ...per.flatMap((p) => p.s));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
      {per.map(({ k, s }) => {
        const W = 150, H = 54;
        const pts = s.map((v, j) => `${(j / (s.length - 1)) * W},${H - 2 - (v / max) * (H - 6)}`).join(" ");
        const c = kindColor(d.classes, k.cls);
        return (
          <div key={k.cls} style={{ border: `1px solid ${th.border}`, borderRadius: 8, padding: "6px 8px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: th.ink }}><b>{kindName(d.classes, k.cls)}</b><span>{k.n}{k.deaths ? <span style={{ color: th.fatal }}> · {k.deaths}†</span> : null}</span></div>
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={54} preserveAspectRatio="none" aria-hidden>
              <polyline points={`0,${H} ${pts} ${W},${H}`} fill={c} fillOpacity={0.18} />
              <polyline points={pts} fill="none" stroke={c} strokeWidth={1.8} />
            </svg>
          </div>
        );
      })}
    </div>
  );
}

// ── Word cloud ────────────────────────────────────────────────────────────

/** The places and actors named most, sized by how often. */
export function NameCloud(d: GalleryData) {
  const th = usePoiTheme();
  const [what, setWhat] = useState<"place" | "actor">("place");
  const words = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of inRings(d.incidents)) {
      const w = (what === "place" ? i.place : i.actor ?? "").split(",")[0].trim();
      if (w) m.set(w, (m.get(w) ?? 0) + 1);
    }
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 40);
  }, [d.incidents, what]);
  const max = Math.max(1, ...words.map((w) => w[1]));
  const shuffled = words.map((w, k) => ({ w, o: (k * 7919) % 41 })).sort((a, b) => a.o - b.o).map((x) => x.w);
  return (
    <>
      <div style={{ display: "flex", gap: 4 }}>
        <Chip on={what === "place"} onClick={() => setWhat("place")}>Places</Chip>
        <Chip on={what === "actor"} onClick={() => setWhat("actor")}>Actors</Chip>
      </div>
      {!words.length ? <Empty text="Nothing named in this period." /> : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", alignItems: "center", justifyContent: "center", padding: "8px 4px", lineHeight: 1.15 }}>
          {shuffled.map(([w, n], k) => (
            <span key={w} title={`${w}: ${n}`} style={{ fontSize: 11 + 22 * Math.sqrt(n / max), fontWeight: n / max > 0.5 ? 800 : 600, color: (th.palette as string[])[k % th.palette.length] ?? th.ink, opacity: 0.55 + 0.45 * (n / max) }}>{w}</span>
          ))}
        </div>
      )}
    </>
  );
}

/** The gallery's visuals, by key, for the board and the dashboard widget. */
export const GALLERY: Record<string, { title: string; blurb: string; span: 3 | 4 | 5 | 6 | 7 | 8 | 12; draw: (d: GalleryData) => ReactNode }> = {
  kpis: { title: "Headline figures", blurb: "Incidents, killed, injured, abducted, each with its change and a sparkline", span: 12, draw: (d) => <KpiTiles {...d} /> },
  radar: { title: "Radar scope", blurb: "Every incident at its true bearing and distance, sized by its toll", span: 6, draw: (d) => <RadarScope {...d} /> },
  gauge: { title: "Threat gauge", blurb: "A 0–100 index: incidents a month, weighted by closeness and lethality", span: 4, draw: (d) => <ThreatGauge {...d} /> },
  calendar: { title: "Day by day", blurb: "A calendar of every day in the period; red edge = someone killed", span: 8, draw: (d) => <DailyCalendar {...d} /> },
  cumulative: { title: "Running total", blurb: "Incidents or the killed adding up, against the previous period", span: 6, draw: (d) => <RunningTotal {...d} /> },
  change: { title: "What changed", blurb: "Each kind, this period against the one before", span: 6, draw: (d) => <KindChange {...d} /> },
  approach: { title: "Getting closer?", blurb: "Distance of each incident over time, with the monthly median", span: 6, draw: (d) => <Approach {...d} /> },
  toll: { title: "Human toll", blurb: "Killed, injured and abducted for each kind", span: 4, draw: (d) => <HumanToll {...d} /> },
  lethality: { title: "How deadly", blurb: "Killed per incident and share fatal, by kind", span: 5, draw: (d) => <Lethality {...d} /> },
  treemap: { title: "Kinds and tactics", blurb: "Blocks sized by incidents, split into tactics", span: 7, draw: (d) => <KindTreemap {...d} /> },
  clock: { title: "Time of day", blurb: "A 24-hour clock of when incidents happen", span: 4, draw: (d) => <DayClock {...d} /> },
  weekday: { title: "Day of the week", blurb: "Incidents by weekday, with the killed as a line", span: 4, draw: (d) => <WeekRhythm {...d} /> },
  closest: { title: "Closest calls", blurb: "The ten nearest incidents on a distance ladder", span: 4, draw: (d) => <ClosestCalls {...d} /> },
  quiet: { title: "Quiet spells", blurb: "Days since the last incident and the longest quiet spell, ring by ring", span: 6, draw: (d) => <QuietStreaks {...d} /> },
  matrix: { title: "Who does what", blurb: "The most-named actors against the kinds of incident", span: 6, draw: (d) => <ActorMatrix {...d} /> },
  severity: { title: "By severity", blurb: "Incidents by recorded severity, worst first", span: 3, draw: (d) => <SeverityBars {...d} /> },
  sources: { title: "Where the data comes from", blurb: "Your incident database and Lens monitoring, month by month", span: 6, draw: (d) => <SourceSplit {...d} /> },
  multiples: { title: "Each kind's rhythm", blurb: "One small chart per kind, on the same scale", span: 12, draw: (d) => <KindMultiples {...d} /> },
  cloud: { title: "Names that recur", blurb: "Places or actors sized by how often they are named", span: 6, draw: (d) => <NameCloud {...d} /> },
};
export type GalleryView = keyof typeof GALLERY;
export type { PoiChartTheme };
