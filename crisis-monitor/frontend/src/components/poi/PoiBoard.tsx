import { useMemo, useState, type ReactNode } from "react";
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
  span: 3 | 4 | 5 | 6 | 7 | 8 | 12;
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

export const CATALOGUE: Record<PoiView, { title: string; blurb: string; span: PoiCard["span"] }> = {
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
/** The opening arrangement: each visual once, the strongest first. */
export const DEFAULT_LAYOUT: PoiLayout = {
  // Rows add up to the full width.
  cards: ([["kpis", 12], ["decomposition", 12], ["map", 8], ["gauge", 4], ["radar", 6], ["approach", 6], ["kinds", 4], ["rings", 8], ["rose", 5], ["trend", 7], ["change", 6], ["when", 6], ["distance", 6], ["actors", 3], ["places", 3], ["list", 12]] as [PoiView, PoiCard["span"]][]).map(([v, span]) => ({ id: v, view: v, span })),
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

const SPANS: { span: PoiCard["span"]; label: string }[] = [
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
  const move = (d: number) => {
    const cards = [...layout.cards];
    const j = i + d;
    if (j < 0 || j >= cards.length) return;
    [cards[i], cards[j]] = [cards[j], cards[i]];
    onChange({ ...layout, cards });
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
          <button style={btn()} onClick={() => move(-1)} disabled={i === 0}>↑ Move up</button>
          <button style={btn()} onClick={() => move(1)} disabled={i === layout.cards.length - 1}>↓ Move down</button>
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

  return (
    <>
      <div className="poi-grid">
        {layout.cards.map((c) => (
          <div key={c.id} style={{ gridColumn: `span ${c.span}`, position: "relative", minWidth: 0 }} className={`span-${c.span}`}>
            <PoiThemeContext.Provider value={withColor(th, c.color)}>
              <ChartCard
                title={c.title || CATALOGUE[c.view].title}
                subtitle={subtitleFor(c.view)}
                style={{ height: "100%" }}
                right={
                  <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                    {c.view === "map" && <KindLegend kinds={data.agg.kinds.slice(0, 6)} classes={data.classes} />}
                    {editable && (
                      <div className="poi-noprint" style={{ position: "relative" }}>
                        <button onClick={() => setMenu(menu === c.id ? null : c.id)} aria-label="Card settings" title="Change visual, size, colour…" style={{ width: 28, height: 26, borderRadius: 6, border: `1px solid ${th.border}`, background: th.surface, color: th.muted, cursor: "pointer", fontSize: 15, lineHeight: 1 }}>⋯</button>
                        {menu === c.id && <CardMenu card={c} layout={layout} onChange={onChange!} onClose={() => setMenu(null)} />}
                      </div>
                    )}
                  </div>
                }
              >
                {body(c)}
              </ChartCard>
            </PoiThemeContext.Provider>
          </div>
        ))}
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
                <button key={v} onClick={() => (onChange({ ...layout, cards: [...layout.cards, { id: `${v}-${Date.now().toString(36)}`, view: v, span: CATALOGUE[v].span }] }), setAdding(false))}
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
