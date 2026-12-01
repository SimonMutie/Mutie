import { useEffect, useMemo, useRef, useState } from "react";

/**
 * A decomposition tree, as in Power BI, for any rows on the platform: start from the total, press + at the tip of
 * any node to choose what to break it down by next (a ring, a kind, an actor, a month…), and keep going. Each level
 * splits the node selected at the level before; clicking a sibling switches which one is followed. Every node shows
 * the chosen measure with its bar, and a second measure beneath (for example incidents and killed).
 *
 * The path (the dimensions chosen, level by level, and the node followed at each) can be saved by the host
 * through onPathChange, so a dashboard reopens as it was left.
 */

export interface DecompDim<R> {
  key: string;
  label: string;
  /** The value a row takes on this dimension; null or "" counts as "Not recorded". */
  get: (r: R) => string | null | undefined;
  /** Order of the values: by measure (default) or by their own order (months, rings). */
  order?: "value" | "natural";
  /** Colour for a value, when the dimension has its own (kinds, rings). */
  color?: (value: string) => string | undefined;
}
export interface DecompMeasure<R> {
  key: string;
  label: string;
  /** Short unit for the node ("incidents", "killed"). */
  unit: string;
  value: (r: R) => number;
}
export interface DecompPath {
  dims: string[];
  /** The value followed at each level (one fewer than dims at most). */
  picks: (string | null)[];
  measure?: string;
}
export interface DecompTheme {
  ink: string;
  muted: string;
  surface: string;
  border: string;
  accent: string;
  palette: string[];
  font?: string;
}

const NA = "Not recorded";
const MAX_CHILDREN = 12;
const DEFAULT_THEME: DecompTheme = { ink: "#14213d", muted: "#6b7280", surface: "#ffffff", border: "#e2e5ec", accent: "#14213d", palette: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#4a3aa7", "#e34948"], font: "Inter, Helvetica, Arial, sans-serif" };

interface Node {
  value: string;
  m: number;
  m2: number;
  rows: number[];
}

export default function DecompTree<R>({ rows, dims, measures, path, onPathChange, theme: t = DEFAULT_THEME, rootLabel = "All", secondMeasure }: {
  rows: R[];
  dims: DecompDim<R>[];
  measures: DecompMeasure<R>[];
  path?: DecompPath;
  onPathChange?: (p: DecompPath) => void;
  theme?: DecompTheme;
  rootLabel?: string;
  /** The measure shown under each node's main figure (default: the second measure). */
  secondMeasure?: string;
}) {
  const [local, setLocal] = useState<DecompPath>(path ?? { dims: [], picks: [] });
  useEffect(() => {
    if (path) setLocal(path);
  }, [path?.dims.join("|"), path?.picks.join("|"), path?.measure]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = local;
  const set = (next: DecompPath) => {
    setLocal(next);
    onPathChange?.(next);
  };
  const measure = measures.find((m) => m.key === p.measure) ?? measures[0];
  const m2 = measures.find((m) => m.key === secondMeasure) ?? measures.find((m) => m.key !== measure.key);
  const dimOf = (k: string) => dims.find((d) => d.key === k);
  const validDims = p.dims.filter((k) => dimOf(k));
  const [menu, setMenu] = useState<number | null>(null);
  /** The node whose + was pressed (null for the root). */
  const pendingPick = useRef<string | null>(null);

  // The levels: each one splits the node followed at the level before.
  const levels = useMemo(() => {
    const out: { dim: DecompDim<R>; nodes: Node[]; picked: string | null; parentRows: number[] }[] = [];
    let current = rows.map((_, i) => i);
    for (let l = 0; l < validDims.length; l++) {
      const dim = dimOf(validDims[l])!;
      const groups = new Map<string, Node>();
      for (const i of current) {
        const v = (dim.get(rows[i]) ?? "").toString().trim() || NA;
        const g = groups.get(v) ?? { value: v, m: 0, m2: 0, rows: [] };
        g.m += measure.value(rows[i]);
        g.m2 += m2 ? m2.value(rows[i]) : 0;
        g.rows.push(i);
        groups.set(v, g);
      }
      let nodes = [...groups.values()];
      nodes = dim.order === "natural" ? nodes.sort((a, b) => (a.value === NA ? 1 : b.value === NA ? -1 : a.value.localeCompare(b.value, undefined, { numeric: true }))) : nodes.sort((a, b) => b.m - a.m || b.rows.length - a.rows.length);
      if (nodes.length > MAX_CHILDREN) {
        const rest = nodes.slice(MAX_CHILDREN - 1);
        nodes = [...nodes.slice(0, MAX_CHILDREN - 1), { value: `Other (${rest.length})`, m: rest.reduce((a, n) => a + n.m, 0), m2: rest.reduce((a, n) => a + n.m2, 0), rows: rest.flatMap((n) => n.rows) }];
      }
      const want = p.picks[l];
      const picked = nodes.find((n) => n.value === want) ? want! : null;
      out.push({ dim, nodes, picked, parentRows: current });
      if (picked === null) break;
      current = nodes.find((n) => n.value === picked)!.rows;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, validDims.join("|"), p.picks.join("|"), measure.key, m2?.key]);

  const total = rows.reduce((a, r) => a + measure.value(r), 0);
  const total2 = m2 ? rows.reduce((a, r) => a + m2.value(r), 0) : 0;
  const used = new Set(validDims.slice(0, levels.length));
  const addLevel = (atLevel: number, dimKey: string, pickValue?: string) => {
    // Pressing + on a node at level `atLevel` (−1 = the root) follows that node and splits it by dimKey.
    const dimsNext = [...validDims.slice(0, atLevel + 1), dimKey];
    const picksNext = [...p.picks.slice(0, atLevel), ...(atLevel >= 0 ? [pickValue ?? null] : [])];
    set({ ...p, dims: dimsNext, picks: picksNext });
    setMenu(null);
  };
  const pick = (level: number, value: string) => {
    const picksNext = [...p.picks.slice(0, level), value];
    // Following a different node keeps the deeper levels' dimensions but drops their picks.
    set({ ...p, dims: validDims, picks: picksNext });
  };
  const removeLevel = (level: number) => set({ ...p, dims: validDims.slice(0, level), picks: p.picks.slice(0, Math.max(0, level - 1)) });

  // Layout.
  const colW = 196, gap = 64, rowH = 46, rowGap = 8, top = 40, plus = 22;
  const nCols = 1 + levels.length;
  const maxRows = Math.max(1, ...levels.map((l) => l.nodes.length));
  const H = top + maxRows * (rowH + rowGap) + 10;
  const W = nCols * colW + (nCols - 1) * gap + plus + 8;
  const x = (c: number) => c * (colW + gap);
  const y = (r: number) => top + r * (rowH + rowGap);
  const rootY = y(0);
  const colorFor = (dim: DecompDim<R>, v: string, i: number) => dim.color?.(v) ?? t.palette[i % t.palette.length];
  const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString() : Number.isInteger(n) ? String(n) : n.toFixed(1));
  const wrapRef = useRef<HTMLDivElement>(null);

  const nodeBox = (key: string, cx: number, cy: number, label: string, value: number, value2: number, frac: number, color: string, on: boolean, onClick?: () => void, plusAt?: () => void) => (
    <g key={key}>
      <g transform={`translate(${cx},${cy})`} onClick={onClick} style={{ cursor: onClick ? "pointer" : "default" }}>
        <title>{`${label}: ${fmt(value)} ${measure.unit}${m2 ? `, ${fmt(value2)} ${m2.unit}` : ""}`}</title>
        <rect width={colW} height={rowH} rx={8} fill={on ? `color-mix(in srgb, ${color} 9%, ${t.surface})` : t.surface} stroke={on ? color : t.border} strokeWidth={on ? 2 : 1} />
        <rect x={1} y={rowH - 6} width={Math.max(4, (colW - 2) * Math.min(1, frac))} height={5} rx={2.5} fill={color} />
        <text x={10} y={18} fontSize={12.5} fontWeight={600} fill={t.ink}>{label.length > 22 ? label.slice(0, 21) + "…" : label}</text>
        {m2 && <text x={10} y={33} fontSize={10.5} fill={t.muted}>{fmt(value2)} {m2.unit}</text>}
        <text x={colW - 10} y={25} fontSize={17} fontWeight={800} fill={t.ink} textAnchor="end" style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(value)}</text>
      </g>
      {plusAt && (
        <g transform={`translate(${cx + colW + 6},${cy + rowH / 2})`} onClick={(e) => { e.stopPropagation(); plusAt(); }} style={{ cursor: "pointer" }}>
          <title>Break this down further</title>
          <circle r={10} fill={t.surface} stroke={t.accent} strokeWidth={1.5} />
          <path d="M-4.5,0 H4.5 M0,-4.5 V4.5" stroke={t.accent} strokeWidth={2} strokeLinecap="round" />
        </g>
      )}
    </g>
  );
  const link = (x1: number, y1: number, x2: number, y2: number, color: string, w: number, key: string) => {
    const mx = (x1 + x2) / 2;
    return <path key={key} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={w} />;
  };

  // Where the + menu opens.
  const menuLevel = menu;
  const menuAnchor = menuLevel === null ? null : menuLevel < 0 ? { x: x(0) + colW + 18, y: rootY } : (() => {
    const l = levels[menuLevel];
    const i = l?.nodes.findIndex((n) => n.value === (pendingPick.current ?? l.picked));
    return { x: x(menuLevel + 1) + colW + 18, y: y(Math.max(0, i ?? 0)) };
  })();
  const choices = dims.filter((d) => !validDims.slice(0, (menuLevel ?? -1) + 1).includes(d.key));

  return (
    <div ref={wrapRef} style={{ position: "relative", fontFamily: t.font }}>
      {measures.length > 1 && (
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: t.muted }}>MEASURE</span>
          {measures.map((m) => (
            <button key={m.key} onClick={() => set({ ...p, measure: m.key })} aria-pressed={m.key === measure.key} style={{ padding: "3px 10px", fontSize: 12, borderRadius: 999, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${m.key === measure.key ? t.accent : t.border}`, background: m.key === measure.key ? t.accent : t.surface, color: m.key === measure.key ? "#fff" : t.ink, fontWeight: 600 }}>{m.label}</button>
          ))}
          {validDims.length > 0 && <button onClick={() => set({ ...p, dims: [], picks: [] })} style={{ marginLeft: "auto", padding: "3px 10px", fontSize: 12, borderRadius: 999, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${t.border}`, background: t.surface, color: t.muted }}>Start again</button>}
        </div>
      )}
      <div style={{ overflowX: "auto" }}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ display: "block", maxWidth: "none" }} role="img" aria-label="Decomposition tree">
          <text x={x(0)} y={16} fontSize={10.5} fontWeight={700} fill={t.muted} letterSpacing="0.08em">{measure.label.toUpperCase()}</text>
          {levels.map((l, c) => (
            <g key={`h${c}`}>
              <text x={x(c + 1)} y={16} fontSize={10.5} fontWeight={700} fill={t.muted} letterSpacing="0.08em">{l.dim.label.toUpperCase()}</text>
              <g onClick={() => removeLevel(c)} style={{ cursor: "pointer" }} transform={`translate(${x(c + 1) + colW - 8},12)`}>
                <title>Remove this level and those after it</title>
                <circle r={7} fill={t.surface} stroke={t.border} />
                <path d="M-3,-3 L3,3 M3,-3 L-3,3" stroke={t.muted} strokeWidth={1.5} />
              </g>
            </g>
          ))}
          {/* links: root → first level; followed node → next level */}
          {levels.map((l, c) => {
            const fromY = c === 0 ? rootY : y(levels[c - 1].nodes.findIndex((n) => n.value === levels[c - 1].picked));
            const parentM = c === 0 ? total : levels[c - 1].nodes.find((n) => n.value === levels[c - 1].picked)?.m ?? 1;
            return l.nodes.map((n, r) => link(x(c) + colW, fromY + rowH / 2, x(c + 1), y(r) + rowH / 2, colorFor(l.dim, n.value, r), Math.max(1.5, (n.m / Math.max(1e-9, parentM)) * 16), `l${c}-${r}`));
          })}
          {nodeBox("root", x(0), rootY, rootLabel, total, total2, 1, t.accent, levels.length > 0, undefined, () => { pendingPick.current = null; setMenu(-1); })}
          {levels.map((l, c) => {
            const max = Math.max(1e-9, ...l.nodes.map((n) => n.m));
            return l.nodes.map((n, r) =>
              nodeBox(
                `n${c}-${r}`, x(c + 1), y(r), n.value, n.m, n.m2, n.m / max, colorFor(l.dim, n.value, r), n.value === l.picked,
                () => pick(c, n.value),
                validDims.length > c + 1 && n.value !== l.picked ? undefined : () => { pendingPick.current = n.value; setMenu(c); }
              )
            );
          })}
          {levels.length === 0 && <text x={x(0) + colW + 40} y={rootY + 27} fontSize={12.5} fill={t.muted}>Press + to break it down</text>}
        </svg>
      </div>
      {menu !== null && menuAnchor && (
        <>
          <div onClick={() => setMenu(null)} style={{ position: "fixed", inset: 0, zIndex: 50 }} />
          <div role="menu" style={{ position: "absolute", left: Math.min(menuAnchor.x, (wrapRef.current?.clientWidth ?? 9999) - 210), top: menuAnchor.y + (measures.length > 1 ? 34 : 0), zIndex: 51, width: 200, background: t.surface, border: `1px solid ${t.border}`, borderRadius: 10, boxShadow: "0 10px 30px rgba(16,24,40,0.18)", padding: 6 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: t.muted, padding: "4px 8px" }}>BREAK DOWN BY</div>
            {choices.length === 0 && <div style={{ fontSize: 12.5, color: t.muted, padding: "6px 8px" }}>Every dimension is already used.</div>}
            {choices.map((d) => (
              <button key={d.key} role="menuitem" onClick={() => addLevel(menu, d.key, pendingPick.current ?? undefined)} style={{ display: "block", width: "100%", textAlign: "left", padding: "7px 8px", fontSize: 13, border: "none", background: "transparent", color: t.ink, cursor: "pointer", borderRadius: 6, fontFamily: "inherit" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = `color-mix(in srgb, ${t.accent} 10%, ${t.surface})`)} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                {d.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
