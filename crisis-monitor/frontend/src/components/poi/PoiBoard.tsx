import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import GridLayout, { type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import type { PoiClasses, PoiIncident } from "../../api";
import type { DecompPath } from "../DecompTree";
import { THEMES, type DashTheme } from "../viz/themes";
import { GALLERY, type GalleryData, type GalleryView } from "./PoiGallery";
import { ChartCard, DirectionRose, DistanceProfile, Empty, fmtKm, KindDonut, KindLegend, LENS_THEME, mix, PoiDecomposition, PoiThemeContext, RankBars, RingKindBars, TrendChart, usePoiTheme, WhenHeat, type PoiAgg, type PoiChartTheme } from "./PoiCharts";

/**
 * The point-of-interest dashboard's body as cards the analyst arranges: every card can be switched to another visual
 * from the catalogue (a visual appears once, so nothing is shown twice), resized, retitled, recoloured, moved or
 * removed, and new visuals added; the whole board takes a theme. The arrangement is saved with the point, and its
 * shared link shows it the same way.
 */

export type PoiView = "decomposition" | "map" | "kinds" | "rings" | "rose" | "trend" | "when" | "distance" | "actors" | "places" | "list" | GalleryView;
export interface PoiCard {
  id: string;
  view: PoiView;
  /** Width in twelfths of the board. */
  span: number;
  /** Where the card sits (column, row) and how tall it is, in rows; set by dragging. Older layouts have none. */
  x?: number;
  y?: number;
  h?: number;
  title?: string;
  color?: string;
}
export interface PoiLayout {
  cards: PoiCard[];
  theme?: string;
  /** The analyst's own text colour, over the theme's (secondary text is shaded from it). */
  ink?: string;
  decomp?: DecompPath;
  /** The period the dashboard and its shared link open on (null: all time); set with "Save this view". */
  days?: number | null;
}

export const CATALOGUE: Record<PoiView, { title: string; blurb: string; span: number }> = {
  decomposition: { title: "Decomposition tree", blurb: "Break incidents down by ring, kind, direction, actor, place, time… press + at any tip", span: 12 },
  map: { title: "Where it happened", blurb: "The point, its rings and every incident, coloured by kind", span: 8 },
  kinds: { title: "By kind", blurb: "Share of incidents or of the killed, by kind", span: 4 },
  rings: { title: "Ring by ring", blurb: "Each band around the point, split by kind, with its toll", span: 7 },
  rose: { title: "Which side", blurb: "Incidents by direction from the point", span: 5 },
  trend: { title: "Over time", blurb: "Incidents per week or month by ring, with the killed", span: 7 },
  when: { title: "When incidents happen", blurb: "Day of the week against hour or month", span: 5 },
  distance: { title: "How far away", blurb: "Incidents by distance, ring edges marked", span: 6 },
  actors: { title: "Who", blurb: "Actors most named", span: 3 },
  places: { title: "Where most", blurb: "Places with most incidents", span: 3 },
  list: { title: "Latest incidents", blurb: "The incidents themselves, newest first", span: 12 },
  // The gallery (PoiGallery.tsx): more ways to see the same incidents.
  ...Object.fromEntries(Object.entries(GALLERY).map(([k, g]) => [k, { title: g.title, blurb: g.blurb, span: g.span }])),
};
/** How tall each visual starts, in rows of the board (a row is 26 px plus a 16 px gap). */
export const HEIGHT: Partial<Record<PoiView, number>> = {
  kpis: 6, decomposition: 11, map: 18, gauge: 8, radar: 13, approach: 13, kinds: 10, rings: 9, rose: 10, trend: 9, change: 9, when: 7, distance: 7,
  actors: 8, places: 8, list: 12, calendar: 7, cumulative: 9, toll: 9, lethality: 8, treemap: 9, clock: 10, weekday: 8, closest: 10, quiet: 6,
  matrix: 8, severity: 7, sources: 9, multiples: 6, cloud: 7,
};
const heightOf = (v: PoiView) => HEIGHT[v] ?? 9;
/** Visuals that are a single drawing: they shrink or grow to fill their card both ways. */
const FIT = new Set<PoiView>(["rings", "trend", "rose", "distance", "when", "radar", "clock", "weekday", "treemap"]);

/** Cards from older layouts (no position) are flowed left to right, row by row, as the board used to show them. */
export function placed(cards: PoiCard[]): Required<Pick<PoiCard, "x" | "y" | "h">>[] {
  let x = 0, y = 0, rowH = 0;
  return cards.map((c) => {
    const w = Math.max(2, Math.min(12, c.span));
    if (c.x != null && c.y != null) return { x: c.x, y: c.y, h: c.h ?? heightOf(c.view) };
    if (x + w > 12) {
      y += rowH;
      x = 0;
      rowH = 0;
    }
    const h = c.h ?? heightOf(c.view);
    const at = { x, y, h };
    x += w;
    rowH = Math.max(rowH, h);
    return at;
  });
}

/** The opening arrangement: each visual once, the strongest first. */
export const DEFAULT_LAYOUT: PoiLayout = {
  // Placed so every row is full and nothing is left empty beside a tall card.
  cards: ([
    ["kpis", 0, 0, 12, 6], ["decomposition", 0, 6, 12, 11],
    ["map", 0, 17, 8, 18], ["gauge", 8, 17, 4, 8], ["kinds", 8, 25, 4, 10],
    ["radar", 0, 35, 6, 13], ["approach", 6, 35, 6, 13],
    ["rings", 0, 48, 7, 10], ["rose", 7, 48, 5, 10],
    ["trend", 0, 58, 7, 9], ["change", 7, 58, 5, 9],
    ["when", 0, 67, 6, 7], ["distance", 6, 67, 6, 7],
    ["actors", 0, 74, 6, 8], ["places", 6, 74, 6, 8],
    ["list", 0, 82, 12, 12],
  ] as [PoiView, number, number, number, number][]).map(([v, x, y, span, h]) => ({ id: v, view: v, x, y, span, h })),
};

/** A dashboard theme (components/viz/themes.ts) in the charts' terms; null keeps The Lens look. */
export function chartTheme(key: string | null | undefined): PoiChartTheme {
  const t: DashTheme | undefined = THEMES.find((x) => x.key === key);
  if (!t) return LENS_THEME;
  return {
    ink: t.ink, muted: t.muted, grid: t.grid, surface: t.surface, page: t.page, border: t.grid, track: mix(t.surface, t.ink, t.dark ? 0.12 : 0.05), axis: t.faint,
    rings: [0, 0.22, 0.4, 0.55, 0.68, 0.8].map((k) => mix(t.ramp, t.surface, k)),
    fatal: t.bad, accent: t.accent, palette: t.palette, font: t.font, dark: t.dark,
  };
}
/** The same theme with one card's own colour: its rings, bars and accents shade from it. */
function withColor(th: PoiChartTheme, color?: string): PoiChartTheme {
  if (!color) return th;
  return { ...th, accent: color, palette: [color, ...th.palette], rings: [0, 0.22, 0.4, 0.55, 0.68, 0.8].map((k) => mix(color, th.surface, k)) };
}

const SPANS: { span: number; label: string }[] = [
  { span: 3, label: "¼" },
  { span: 4, label: "⅓" },
  { span: 6, label: "½" },
  { span: 8, label: "⅔" },
  { span: 12, label: "Full" },
];

export interface BoardData {
  incidents: PoiIncident[];
  rings: number[];
  days: number | null;
  classes: PoiClasses;
  agg: PoiAgg;
  actors: { label: string; value: number }[];
  places: { label: string; value: number; sub?: string }[];
  map: ReactNode;
  list: ReactNode;
  /** For the gallery's visuals: the period before, the point itself and the saved assessment. */
  gallery: GalleryData;
}

function KindsCard({ agg, classes }: { agg: PoiAgg; classes: PoiClasses }) {
  const [metric, setMetric] = useState<"n" | "deaths">("n");
  const th = usePoiTheme();
  const kinds = agg.within[agg.within.length - 1]?.kinds ?? [];
  return (
    <>
      <div style={{ display: "flex", gap: 4 }}>
        {(["n", "deaths"] as const).map((m) => (
          <button key={m} onClick={() => setMetric(m)} aria-pressed={metric === m} style={{ padding: "3px 10px", fontSize: 11.5, borderRadius: 999, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${metric === m ? th.accent : th.border}`, background: metric === m ? th.accent : th.surface, color: metric === m ? "#fff" : th.ink, fontWeight: 600 }}>
            {m === "n" ? "Incidents" : "Killed"}
          </button>
        ))}
      </div>
      <KindDonut kinds={metric === "n" ? kinds : [...kinds].sort((a, b) => b.deaths - a.deaths)} classes={classes} metric={metric} centerLabel={metric === "n" ? "incidents" : "killed"} />
      <KindLegend kinds={agg.kinds} classes={classes} />
    </>
  );
}

function CardMenu({ card, layout, onChange, onClose }: { card: PoiCard; layout: PoiLayout; onChange: (l: PoiLayout) => void; onClose: () => void }) {
  const th = usePoiTheme();
  const i = layout.cards.findIndex((c) => c.id === card.id);
  const used = new Set(layout.cards.map((c) => c.view));
  const update = (patch: Partial<PoiCard>) => onChange({ ...layout, cards: layout.cards.map((c) => (c.id === card.id ? { ...c, ...patch } : c)) });
  /** Swaps places with the card before or after it in reading order (left to right, top to bottom). */
  const move = (d: number) => {
    const pos = placed(layout.cards);
    const order = layout.cards.map((c, k) => ({ c, k, ...pos[k] })).sort((a, b) => a.y - b.y || a.x - b.x);
    const me = order.findIndex((o) => o.c.id === card.id);
    const other = order[me + d];
    if (!other) return;
    const mine = order[me];
    onChange({
      ...layout,
      cards: layout.cards.map((c, k) =>
        c.id === card.id ? { ...c, x: other.x, y: other.y, h: pos[k].h } : c.id === other.c.id ? { ...c, x: mine.x, y: mine.y, h: pos[k].h } : { ...c, ...pos[k] }
      ),
    });
  };
  const swatches = [undefined, ...th.palette.slice(0, 7), "#14213d", "#7a0c0c", "#1b4332"];
  const label = { fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: th.muted, textTransform: "uppercase" } as const;
  const btn = (on = false) => ({ padding: "4px 9px", fontSize: 12, borderRadius: 6, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${on ? th.accent : th.border}`, background: on ? th.accent : th.surface, color: on ? "#fff" : th.ink }) as const;
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 60 }} />
      <div role="dialog" aria-label="Card settings" style={{ position: "absolute", right: 0, top: 30, zIndex: 61, width: 270, background: th.surface, color: th.ink, border: `1px solid ${th.border}`, borderRadius: 10, boxShadow: "0 12px 32px rgba(16,24,40,0.22)", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={label}>Visual</span>
          <select value={card.view} onChange={(e) => update({ view: e.target.value as PoiView, title: undefined })} style={{ padding: "6px 8px", borderRadius: 6, border: `1px solid ${th.border}`, background: th.surface, color: th.ink, fontFamily: "inherit" }}>
            {(Object.keys(CATALOGUE) as PoiView[]).map((v) => (
              <option key={v} value={v} disabled={v !== card.view && used.has(v)}>{CATALOGUE[v].title}{v !== card.view && used.has(v) ? " (already shown)" : ""}</option>
            ))}
          </select>
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={label}>Title</span>
          <input value={card.title ?? ""} placeholder={CATALOGUE[card.view].title} onChange={(e) => update({ title: e.target.value || undefined })} style={{ padding: "6px 8px", borderRadius: 6, border: `1px solid ${th.border}`, background: th.surface, color: th.ink, fontFamily: "inherit" }} />
        </label>
        <div>
          <div style={{ ...label, marginBottom: 4 }}>Width</div>
          <div style={{ display: "flex", gap: 4 }}>{SPANS.map((s) => <button key={s.span} style={btn(card.span === s.span)} onClick={() => update({ span: s.span })}>{s.label}</button>)}</div>
        </div>
        <div>
          <div style={{ ...label, marginBottom: 4 }}>Colour</div>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {swatches.map((c, k) => (
              <button key={k} onClick={() => update({ color: c })} aria-label={c ?? "Theme colours"} title={c ? c : "Theme colours"} style={{ width: 22, height: 22, borderRadius: 6, cursor: "pointer", border: card.color === c ? `2px solid ${th.ink}` : `1px solid ${th.border}`, background: c ?? `linear-gradient(135deg, ${th.rings[0]} 50%, ${th.rings[3]} 50%)` }} />
            ))}
            <input type="color" value={card.color ?? th.accent} onChange={(e) => update({ color: e.target.value })} title="Any colour" style={{ width: 26, height: 24, padding: 0, border: "none", background: "none" }} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button style={btn()} onClick={() => move(-1)} disabled={i === 0} title="Or drag the card by its title">↑ Earlier</button>
          <button style={btn()} onClick={() => move(1)} disabled={i === layout.cards.length - 1} title="Or drag the card by its title">↓ Later</button>
          <button style={{ ...btn(), color: th.fatal }} onClick={() => (onChange({ ...layout, cards: layout.cards.filter((c) => c.id !== card.id) }), onClose())}>Remove</button>
        </div>
      </div>
    </>
  );
}

export default function PoiBoard({ layout, onChange, data, editable, subtitleFor }: { layout: PoiLayout; onChange?: (l: PoiLayout) => void; data: BoardData; editable: boolean; subtitleFor: (v: PoiView) => string | undefined }) {
  const th = usePoiTheme();
  const [menu, setMenu] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const unused = useMemo(() => (Object.keys(CATALOGUE) as PoiView[]).filter((v) => !layout.cards.some((c) => c.view === v)), [layout.cards]);

  const body = (c: PoiCard): ReactNode => {
    switch (c.view) {
      case "decomposition":
        return <PoiDecomposition incidents={data.incidents} rings={data.rings} classes={data.classes} path={layout.decomp} onPathChange={editable && onChange ? (p) => onChange({ ...layout, decomp: p }) : undefined} />;
      case "map":
        return data.map;
      case "kinds":
        return <KindsCard agg={data.agg} classes={data.classes} />;
      case "rings":
        return <RingKindBars agg={data.agg} classes={data.classes} />;
      case "rose":
        return <DirectionRose incidents={data.incidents} rings={data.rings} />;
      case "trend":
        return <TrendChart incidents={data.incidents} rings={data.rings} days={data.days} />;
      case "when":
        return <WhenHeat incidents={data.incidents} />;
      case "distance":
        return <DistanceProfile incidents={data.incidents} rings={data.rings} />;
      case "actors":
        return <RankBars items={data.actors} color={c.color ?? th.accent} />;
      case "places":
        return <RankBars items={data.places} color={c.color ?? th.rings[2]} />;
      case "list":
        return data.list;
      default:
        return GALLERY[c.view] ? GALLERY[c.view].draw(data.gallery) : <Empty text="This visual is no longer available." />;
    }
  };

  // The board's width decides the layout: wide enough, cards sit where they were placed and can be dragged and
  // resized; on a narrow screen they stack in reading order.
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const pos = useMemo(() => placed(layout.cards), [layout.cards]);
  const gridLayout: Layout[] = layout.cards.map((c, k) => ({ i: c.id, x: pos[k].x, y: pos[k].y, w: Math.max(2, Math.min(12, c.span)), h: pos[k].h, minW: 2, minH: 3 }));
  const wide = width >= 900;
  const commit = (l: Layout[]) => {
    if (!onChange) return;
    const by = new Map(l.map((g) => [g.i, g]));
    const next = layout.cards.map((c) => {
      const g = by.get(c.id);
      return g ? { ...c, x: g.x, y: g.y, span: g.w, h: g.h } : c;
    });
    if (next.some((c, k) => c.x !== layout.cards[k].x || c.y !== layout.cards[k].y || c.span !== layout.cards[k].span || c.h !== layout.cards[k].h)) onChange({ ...layout, cards: next });
  };
  const order = layout.cards.map((c, k) => ({ c, ...pos[k] })).sort((a, b) => a.y - b.y || a.x - b.x).map((o) => o.c);

  const cardView = (c: PoiCard, fill: boolean) => (
    <PoiThemeContext.Provider value={withColor(th, c.color)}>
      <ChartCard
        title={c.title || CATALOGUE[c.view].title}
        subtitle={subtitleFor(c.view)}
        style={{ height: "100%", overflow: "hidden" }}
        headerClass={editable && wide ? "poi-drag" : undefined}
        right={
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            {c.view === "map" && <KindLegend kinds={data.agg.kinds.slice(0, 6)} classes={data.classes} />}
            {editable && (
              <div className="poi-noprint poi-nodrag" style={{ position: "relative" }}>
                <button onClick={() => setMenu(menu === c.id ? null : c.id)} aria-label="Card settings" title="Change visual, size, colour…" style={{ width: 28, height: 26, borderRadius: 6, border: `1px solid ${th.border}`, background: th.surface, color: th.muted, cursor: "pointer", fontSize: 15, lineHeight: 1 }}>⋯</button>
                {menu === c.id && <CardMenu card={c} layout={layout} onChange={onChange!} onClose={() => setMenu(null)} />}
              </div>
            )}
          </div>
        }
      >
        <div className={FIT.has(c.view) && fill ? "poi-cell poi-fit" : "poi-cell"} style={fill ? { flex: 1, minHeight: 0, overflow: c.view === "map" ? "hidden" : "auto", display: "flex", flexDirection: "column", gap: 8 } : undefined}>
          {!fill && c.view === "map" ? <div style={{ height: 520 }}>{body(c)}</div> : body(c)}
        </div>
      </ChartCard>
    </PoiThemeContext.Provider>
  );

  return (
    <>
      <style>{`
        .poi-board .react-grid-item.react-grid-placeholder{background:${th.accent};opacity:.15;border-radius:12px}
        .poi-board .react-grid-item>.react-resizable-handle{z-index:5;opacity:.0;transition:opacity .15s}
        .poi-board .react-grid-item:hover>.react-resizable-handle{opacity:.85}
        .poi-board .react-grid-item>.react-resizable-handle::after{border-color:${th.muted}}
        .poi-board .poi-drag{cursor:grab}
        .poi-board .react-draggable-dragging .poi-drag{cursor:grabbing}
        .poi-board .react-draggable-dragging{box-shadow:0 18px 40px rgba(16,24,40,.25);border-radius:12px}
        .poi-fit>svg,.poi-fit>div>svg{width:100%;height:100%;max-height:100%;min-height:0}
        @media print{.poi-board .react-resizable-handle{display:none}}
      `}</style>
      <div ref={wrap} className="poi-board" style={{ minWidth: 0 }}>
        {wide ? (
          <GridLayout
            width={width}
            layout={gridLayout}
            cols={12}
            rowHeight={26}
            margin={[16, 16]}
            containerPadding={[0, 0]}
            isDraggable={editable}
            isResizable={editable}
            resizeHandles={["se", "e", "s", "w", "sw"]}
            draggableHandle=".poi-drag"
            draggableCancel=".poi-nodrag,button,select,input,a,.leaflet-container"
            onDragStop={commit}
            onResizeStop={commit}
            compactType="vertical"
          >
            {layout.cards.map((c) => <div key={c.id}>{cardView(c, true)}</div>)}
          </GridLayout>
        ) : (
          <div className="poi-grid">
            {order.map((c) => (
              <div key={c.id} style={{ gridColumn: `span ${Math.max(3, Math.min(12, c.span))}`, position: "relative", minWidth: 0 }} className={`span-${c.span}`}>
                {cardView(c, false)}
              </div>
            ))}
          </div>
        )}
      </div>
      {editable && onChange && (
        <div className="poi-noprint" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", position: "relative" }}>
          <button onClick={() => setAdding((v) => !v)} disabled={!unused.length} style={{ padding: "8px 14px", fontSize: 13, fontWeight: 700, borderRadius: 8, border: `1px dashed ${th.accent}`, background: th.surface, color: th.accent, cursor: unused.length ? "pointer" : "default", fontFamily: "inherit" }}>
            + Add a visual{unused.length ? "" : " (all are on the board)"}
          </button>
          <button onClick={() => onChange({ ...DEFAULT_LAYOUT, theme: layout.theme })} style={{ padding: "8px 14px", fontSize: 13, borderRadius: 8, border: `1px solid ${th.border}`, background: th.surface, color: th.muted, cursor: "pointer", fontFamily: "inherit" }}>
            Reset the arrangement
          </button>
          {adding && unused.length > 0 && (
            <div style={{ position: "absolute", top: 42, left: 0, zIndex: 40, width: "min(640px, 92vw)", maxHeight: 460, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 2, background: th.surface, border: `1px solid ${th.border}`, borderRadius: 10, boxShadow: "0 12px 32px rgba(16,24,40,0.2)", padding: 6 }}>
              {unused.map((v) => (
                <button key={v} onClick={() => {
                  // A new card goes in at the bottom, full size for its kind; drag it wherever it should be.
                  const bottom = pos.reduce((m, p) => Math.max(m, p.y + p.h), 0);
                  onChange({ ...layout, cards: [...layout.cards.map((c, k) => ({ ...c, ...pos[k] })), { id: `${v}-${Date.now().toString(36)}`, view: v, span: CATALOGUE[v].span, x: 0, y: bottom, h: heightOf(v) }] });
                  setAdding(false);
                }}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", border: "none", background: "transparent", cursor: "pointer", borderRadius: 6, color: th.ink, fontFamily: "inherit" }}>
                  <b style={{ fontSize: 13 }}>{CATALOGUE[v].title}</b>
                  <div style={{ fontSize: 12, color: th.muted }}>{CATALOGUE[v].blurb}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export { fmtKm };
