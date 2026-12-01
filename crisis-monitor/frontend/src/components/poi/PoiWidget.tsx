import { useEffect, useMemo, useState } from "react";
import { api, type DashboardWidget, type Poi } from "../../api";
import { aggregate, PoiDecomposition, PoiThemeContext, DirectionRose, DistanceProfile, Empty, FATAL, fmtKm, INK, KindDonut, KindLegend, MUTED, RING_COLORS, RingKindBars, TrendChart, WhenHeat } from "./PoiCharts";
import { PERIODS, PoiMap, usePoiData } from "./PoiDashboard";
import { chartTheme } from "./PoiBoard";
import { GALLERY } from "./PoiGallery";
import { useVizTheme } from "../viz/context";

/**
 * A dashboard widget showing one point of interest in one view: the decomposition (ring → kind → fatalities), the
 * ring-by-ring bars, the headline figures, the map, the trend, the direction rose, the distance profile, when
 * incidents happen, or the kinds and fatalities as rings. The point, view and period are chosen on the widget itself
 * and saved with it.
 */

export const POI_VIEWS: { value: NonNullable<DashboardWidget["poiView"]>; label: string }[] = [
  { value: "decomposition", label: "Decomposition: ring → kind → fatalities" },
  { value: "rings", label: "Ring by ring, by kind" },
  { value: "kpis", label: "Headline figures" },
  { value: "map", label: "Map with rings" },
  { value: "trend", label: "Over time" },
  { value: "rose", label: "Which side (direction rose)" },
  { value: "distance", label: "How far away" },
  { value: "when", label: "When incidents happen" },
  { value: "kinds", label: "Incidents by kind" },
  { value: "fatalities", label: "Fatalities by kind" },
  ...Object.entries(GALLERY).filter(([k]) => k !== "kpis").map(([k, g]) => ({ value: k as NonNullable<DashboardWidget["poiView"]>, label: g.title })),
];

const sel = { fontSize: 11.5, padding: "3px 6px", borderRadius: 6, border: "1px solid var(--border-soft, #e5e7eb)", background: "var(--bg-elevated, #fff)", color: "var(--text, #1f2937)", maxWidth: 210 } as const;

export default function PoiWidget({ widget, onUpdate }: { widget: DashboardWidget; onUpdate?: (patch: Partial<DashboardWidget>) => void }) {
  const [pois, setPois] = useState<Poi[] | null>(null);
  // The dashboard's theme carries over to the widget's charts.
  const dashTheme = useVizTheme();
  useEffect(() => {
    api.listPois().then((r) => setPois(r.pois)).catch(() => setPois([]));
  }, []);
  const poi = pois?.find((p) => p.id === widget.poiId) ?? null;
  const rings = widget.poiRings?.length ? widget.poiRings : poi?.rings ?? [2, 5, 10];
  const days = widget.poiDays === undefined ? 365 : widget.poiDays;
  const view = widget.poiView ?? "decomposition";
  const data = usePoiData(poi ? poi.id : null, rings, days);
  const agg = useMemo(() => aggregate(data.cur, rings), [data.cur, rings]);
  const outer = agg.within[agg.within.length - 1];

  const controls = onUpdate && (
    <div onMouseDown={(e) => e.stopPropagation()} style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
      <select style={sel} value={widget.poiId ?? ""} onChange={(e) => onUpdate({ poiId: e.target.value || undefined, poiRings: undefined })} aria-label="Point of interest">
        <option value="">Choose a point of interest…</option>
        {pois?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <select style={sel} value={view} onChange={(e) => onUpdate({ poiView: e.target.value as DashboardWidget["poiView"] })} aria-label="View">
        {POI_VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
      </select>
      <select style={sel} value={days ?? ""} onChange={(e) => onUpdate({ poiDays: e.target.value ? Number(e.target.value) : null })} aria-label="Period">
        {PERIODS.map((p) => <option key={p.label} value={p.days ?? ""}>{p.label}</option>)}
      </select>
    </div>
  );

  if (pois === null) return <Empty text="Loading…" />;
  if (!poi)
    return (
      <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        {controls}
        <Empty text={pois.length ? "Choose a point of interest above." : "No points of interest yet: add one on the Live OSINT map (Map tools → Points of interest)."} />
      </div>
    );

  let body: React.ReactNode;
  if (data.loading && !data.cur.length) body = <Empty text="Gathering incidents…" />;
  else if (view === "decomposition") body = <PoiDecomposition incidents={data.cur} rings={rings} classes={data.classes} path={widget.decompPath} onPathChange={onUpdate ? (p) => onUpdate({ decompPath: p }) : undefined} />;
  else if (view === "rings") body = <RingKindBars agg={agg} classes={data.classes} />;
  else if (view === "map") body = <PoiMap poi={poi} rings={rings} incidents={data.cur} classes={data.classes} height="100%" />;
  else if (view === "trend") body = <TrendChart incidents={data.cur} rings={rings} days={days} />;
  else if (view === "rose") body = <DirectionRose incidents={data.cur} rings={rings} />;
  else if (view === "distance") body = <DistanceProfile incidents={data.cur} rings={rings} />;
  else if (view === "when") body = <WhenHeat incidents={data.cur} />;
  else if (view === "kinds") body = <><KindDonut kinds={outer?.kinds ?? []} classes={data.classes} centerLabel="incidents" /><KindLegend kinds={agg.kinds} classes={data.classes} /></>;
  else if (view === "fatalities") body = <KindDonut kinds={[...(outer?.kinds ?? [])].sort((a, b) => b.deaths - a.deaths)} classes={data.classes} metric="deaths" centerLabel="killed" />;
  else if (GALLERY[view]) body = GALLERY[view].draw({ incidents: data.cur, prev: data.prev, rings, days, classes: data.classes, center: { lat: poi.lat, lng: poi.lng }, analysis: poi.analysis });
  else
    body = (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
        {agg.within.map((w, r) => (
          <div key={w.km} style={{ border: "1px solid #e6e8ee", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: MUTED }}>Within {fmtKm(w.km)}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: RING_COLORS[r] }}>{w.n.toLocaleString()}</div>
          </div>
        ))}
        <div style={{ border: "1px solid #e6e8ee", borderRadius: 10, padding: "10px 12px" }}>
          <div style={{ fontSize: 11, color: MUTED }}>Killed</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: FATAL }}>{agg.deaths.toLocaleString()}</div>
        </div>
      </div>
    );

  return (
    <PoiThemeContext.Provider value={chartTheme(dashTheme?.key)}>
    <div style={{ height: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}>
      {controls}
      <div style={{ fontSize: 11.5, color: MUTED, marginBottom: 4 }}>
        <b style={{ color: INK }}>{poi.name}</b> · {PERIODS.find((p) => p.days === days)?.label.toLowerCase()} · {agg.total.toLocaleString()} incidents within {fmtKm(rings[rings.length - 1])}
      </div>
      {/* Charts scale to the widget's box (both ways), so a wide or short widget never crops them. */}
      <style>{`.poi-fit>svg,.poi-fit>div>svg{width:100%;height:100%;max-height:100%}`}</style>
      <div className={view === "decomposition" ? undefined : "poi-fit"} style={{ flex: 1, minHeight: 0, overflow: view === "map" ? "hidden" : "auto" }}>{body}</div>
    </div>
    </PoiThemeContext.Provider>
  );
}
