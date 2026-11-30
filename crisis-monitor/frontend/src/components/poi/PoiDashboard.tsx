import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Circle, CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api, type Poi, type PoiAnalysis, type PoiBranding, type PoiClasses, type PoiIncident, type PoiShare } from "../../api";
import { AnalysisSection, BrandPanel, DEFAULT_BRAND, SharePanel } from "./PoiDashboardParts";
import { BASEMAPS, basemapKeys, isMapTiler, resolveBasemap, type BasemapKey } from "../mapConstants";
import { maptilerKey, tileOptions, useMapTilerKey } from "../../mapProvider";
import MapBrand from "../MapBrand";
import { aggregate, ChartCard, DecompositionTree, DirectionRose, DistanceProfile, Empty, FATAL, fmtKm, INK, KindDonut, KindLegend, MUTED, RankBars, RING_COLORS, RingKindBars, TrendChart, WhenHeat } from "./PoiCharts";

/**
 * A point of interest's dashboard: everything that happened around it, ring by ring. The period's figures are set
 * against the period before (fetched together), so every headline number carries its change.
 */

export const PERIODS: { days: number | null; label: string }[] = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 182, label: "6 months" },
  { days: 365, label: "12 months" },
  { days: null, label: "All time" },
];

/** The point's incidents for a period, plus the period before it (for the changes). */
export function usePoiData(poiId: string | null, rings: number[], days: number | null, sharedToken?: string) {
  const [state, setState] = useState<{ cur: PoiIncident[]; prev: PoiIncident[]; classes: PoiClasses; poi: Poi | null; loading: boolean; error: string | null; nearest?: PoiIncident[]; analysis?: PoiAnalysis | null; branding?: PoiBranding | null; share?: PoiShare | null }>({ cur: [], prev: [], classes: {}, poi: null, loading: true, error: null });
  const key = `${poiId}|${rings.join(",")}|${days}|${sharedToken ?? ""}`;
  useEffect(() => {
    if (!poiId && !sharedToken) return;
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    (sharedToken ? api.publicPoi(sharedToken, days ? days * 2 : null) : api.poiIncidents(poiId!, { days: days ? days * 2 : null, rings }))
      .then((r) => {
        if (!live) return;
        const since = days ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10) : null;
        const cur = since ? r.incidents.filter((i) => (i.date ?? "") >= since) : r.incidents;
        const prev = since ? r.incidents.filter((i) => (i.date ?? "") < since) : [];
        setState({ cur, prev, classes: r.classes, poi: r.poi, loading: false, error: null, nearest: r.nearest ?? [], analysis: r.analysis, branding: r.branding, share: r.share });
      })
      .catch((e) => live && setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : "Could not load the incidents." })));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

const PIN = L.divIcon({
  className: "",
  iconSize: [30, 40],
  iconAnchor: [15, 38],
  html: `<svg width="30" height="40" viewBox="0 0 30 40"><path d="M15 39s13-13.6 13-23A13 13 0 0 0 2 16c0 9.4 13 23 13 23z" fill="#14213d" stroke="#fff" stroke-width="2.5"/><circle cx="15" cy="16" r="5.5" fill="#d4af37"/></svg>`,
});

function FitRings({ lat, lng, km }: { lat: number; lng: number; km: number }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(L.latLng(lat, lng).toBounds(km * 2000 * 1.12), { animate: false });
  }, [map, lat, lng, km]);
  return null;
}

const BASE_STORE = "lens.poi.basemap";
const savedBase = (): string | null => {
  try {
    return localStorage.getItem(BASE_STORE);
  } catch {
    return null;
  }
};

/** The incident card shown on hover: kind, what happened, when and where, how far and which side, the toll. */
function IncidentCard({ i, classes, rings }: { i: PoiIncident; classes: PoiClasses; rings: number[] }) {
  const k = classes[i.cls];
  const color = k?.color ?? "#555";
  const when = i.date ? new Date(i.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Date unknown";
  const tolls = [i.deaths && { n: i.deaths, l: "killed", c: FATAL }, i.injured && { n: i.injured, l: "injured", c: "#ef6c00" }, i.abducted && { n: i.abducted, l: "abducted", c: "#00838f" }].filter(Boolean) as { n: number; l: string; c: string }[];
  return (
    <div style={{ width: 290, fontFamily: "Inter, Helvetica, Arial, sans-serif", color: INK, whiteSpace: "normal" }}>
      <div style={{ background: color, color: "#fff", padding: "7px 12px", display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", flex: 1 }}>{k?.label ?? i.category}</span>
        {i.severity && <span style={{ fontSize: 10, fontWeight: 700, background: "rgba(255,255,255,0.22)", borderRadius: 4, padding: "1px 6px" }}>{i.severity}</span>}
      </div>
      <div style={{ padding: "10px 12px 11px", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.3 }}>{i.title}</div>
        <div style={{ fontSize: 11.5, color: MUTED }}>
          {when}{i.time ? ` · ${i.time}` : ""}{i.place ? ` · ${i.place}` : ""}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5, background: "#f1f4f8", borderRadius: 999, padding: "2px 9px" }}>
            <i style={{ width: 8, height: 8, borderRadius: 2, background: RING_COLORS[i.ring] }} />
            {fmtKm(i.distance_km)} {i.direction} · within {fmtKm(rings[i.ring] ?? i.distance_km)}
          </span>
          {tolls.map((t) => (
            <span key={t.l} style={{ fontSize: 11.5, fontWeight: 800, color: "#fff", background: t.c, borderRadius: 999, padding: "2px 9px" }}>{t.n} {t.l}</span>
          ))}
        </div>
        {i.details && <div style={{ fontSize: 12, lineHeight: 1.45, color: "#374151", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{i.details}</div>}
        <div style={{ display: "flex", gap: 8, fontSize: 11, color: MUTED, borderTop: "1px solid #eef0f4", paddingTop: 6 }}>
          {i.actor && <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Actor: <b style={{ color: INK }}>{i.actor}</b></span>}
          <span style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>{i.source === "lens" ? "Lens monitoring" : "Your incidents"}</span>
        </div>
      </div>
    </div>
  );
}

/** The point, its rings and every incident around it, coloured by kind and sized by toll; any map type; a card on hover. */
export function PoiMap({ poi, rings, incidents, classes, height = 420, interactive = true }: { poi: Pick<Poi, "lat" | "lng" | "name">; rings: number[]; incidents: PoiIncident[]; classes: PoiClasses; height?: number | string; interactive?: boolean }) {
  useMapTilerKey();
  const [choice, setChoice] = useState<string | null>(savedBase);
  const baseKey: BasemapKey = choice ? resolveBasemap(choice) : maptilerKey() ? "mtDataLight" : "esriLight";
  const base = BASEMAPS[baseKey];
  const dark = /dark|muted|lens|satellite|hybrid|imagery/i.test(baseKey);
  const reach = rings[rings.length - 1] ?? 5;
  const pick = (k: string) => {
    setChoice(k);
    try {
      localStorage.setItem(BASE_STORE, k);
    } catch {
      /* kept for this visit */
    }
  };
  const keys = basemapKeys();
  return (
    <div style={{ height, borderRadius: 10, overflow: "hidden", position: "relative", border: "1px solid #e6e8ee" }}>
      <MapContainer center={[poi.lat, poi.lng]} zoom={12} style={{ height: "100%", width: "100%" }} preferCanvas scrollWheelZoom={interactive} dragging={interactive} zoomControl={interactive} attributionControl>
        <TileLayer key={base.url} url={base.url} attribution={base.attribution} maxZoom={19} {...tileOptions(base.url)} />
        <FitRings lat={poi.lat} lng={poi.lng} km={reach} />
        {[...rings].reverse().map((km) => {
          const r = rings.indexOf(km);
          return (
            <Circle key={km} center={[poi.lat, poi.lng]} radius={km * 1000} interactive={false} pathOptions={{ color: dark ? "#ffffff" : RING_COLORS[r], opacity: dark ? 0.75 : 1, weight: 1.6, dashArray: r === rings.length - 1 ? undefined : "5 5", fillColor: RING_COLORS[r], fillOpacity: dark ? 0.08 : 0.05 }} />
          );
        })}
        {rings.map((km, r) => (
          <CircleMarker key={`lbl${km}`} center={[poi.lat + km / 111.32, poi.lng]} radius={0} pathOptions={{ opacity: 0 }}>
            <Tooltip permanent direction="center" className="poi-ring-label">
              <span style={{ fontWeight: 800, color: RING_COLORS[r] }}>{fmtKm(km)}</span>
            </Tooltip>
          </CircleMarker>
        ))}
        {[...incidents].sort((a, b) => a.deaths - b.deaths).map((i) => (
          <CircleMarker key={i.id} center={[i.lat, i.lng]} radius={4 + Math.min(10, Math.sqrt(i.deaths) * 2.2)} pathOptions={{ color: "#fff", weight: 1.2, fillColor: classes[i.cls]?.color ?? "#888", fillOpacity: 0.92 }}
            eventHandlers={{ mouseover: (e) => e.target.setStyle({ weight: 3, color: "#111" }), mouseout: (e) => e.target.setStyle({ weight: 1.2, color: "#fff" }) }}>
            <Tooltip direction="auto" opacity={1} className="poi-card" offset={[0, -6]}>
              <IncidentCard i={i} classes={classes} rings={rings} />
            </Tooltip>
          </CircleMarker>
        ))}
        <Marker position={[poi.lat, poi.lng]} icon={PIN}>
          <Tooltip direction="right" offset={[12, -20]} permanent className="poi-name-label">
            <b>{poi.name}</b>
          </Tooltip>
        </Marker>
      </MapContainer>
      {interactive && (
        <label className="poi-noprint" style={{ position: "absolute", top: 10, right: 10, zIndex: 1000, display: "flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,0.95)", border: "1px solid #dde1e8", borderRadius: 8, padding: "4px 6px 4px 10px", boxShadow: "0 2px 8px rgba(16,24,40,0.12)", fontSize: 12, color: INK }}>
          <span style={{ fontWeight: 700, fontSize: 10.5, letterSpacing: "0.08em", color: MUTED }}>MAP</span>
          <select value={baseKey} onChange={(e) => pick(e.target.value)} aria-label="Map type" style={{ border: "none", background: "transparent", fontSize: 12.5, fontWeight: 600, color: INK, fontFamily: "inherit", cursor: "pointer", maxWidth: 190 }}>
            <optgroup label="Standard">{keys.filter((k) => !isMapTiler(k)).map((k) => <option key={k} value={k}>{BASEMAPS[k].label}</option>)}</optgroup>
            {keys.some(isMapTiler) && <optgroup label="MapTiler">{keys.filter(isMapTiler).map((k) => <option key={k} value={k}>{BASEMAPS[k].label.replace(/^MapTiler /, "")}</option>)}</optgroup>}
          </select>
        </label>
      )}
      <MapBrand small style={{ left: 8, bottom: 8 }} />
      <style>{`.poi-ring-label{background:rgba(255,255,255,.9);border:none;box-shadow:0 1px 3px rgba(0,0,0,.15);padding:1px 6px;border-radius:9px;font-size:11px}.poi-ring-label:before{display:none}.poi-name-label{background:#14213d;color:#fff;border:none;font-size:12px;padding:3px 8px;border-radius:5px}.poi-name-label:before{display:none}.poi-card{padding:0;border:none;border-radius:10px;overflow:hidden;box-shadow:0 10px 30px rgba(16,24,40,.28),0 2px 6px rgba(16,24,40,.12)}.poi-card:before{display:none}`}</style>
    </div>
  );
}

function Kpi({ label, value, delta, tone = INK, sub }: { label: string; value: string; delta?: number | null; tone?: string; sub?: string }) {
  const up = delta != null && delta > 0, down = delta != null && delta < 0;
  return (
    <div style={{ background: "#fff", border: "1px solid #e6e8ee", borderRadius: 12, padding: "14px 16px", minWidth: 0 }}>
      <div style={{ fontSize: 11.5, color: MUTED, fontWeight: 600, letterSpacing: "0.02em" }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 800, color: tone, letterSpacing: "-0.02em", lineHeight: 1.15, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      <div style={{ fontSize: 12, marginTop: 4, color: MUTED, minHeight: 16 }}>
        {delta != null && <b style={{ color: up ? FATAL : down ? "#2e7d32" : MUTED }}>{up ? "▲ +" : down ? "▼ " : "= "}{delta}</b>}
        {delta != null && " vs previous period"}
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}

const chip = (on: boolean) => ({ padding: "6px 11px", fontSize: 12.5, borderRadius: 999, cursor: "pointer", border: `1px solid ${on ? "var(--poi-accent)" : "rgba(255,255,255,0.22)"}`, background: on ? "color-mix(in srgb, var(--poi-accent) 24%, transparent)" : "transparent", color: on ? "#fff" : "#d9dde6", fontWeight: 600, fontFamily: "inherit" }) as const;

/** The full-screen dashboard of one point of interest. */
export default function PoiDashboard({ poi: initial, onClose, sharedToken }: { poi: Poi; onClose?: () => void; sharedToken?: string }) {
  const shared = !!sharedToken;
  // The point as last saved: the assessment, branding and link change it.
  const [poi, setPoi] = useState<Poi>(initial);
  const [days, setDays] = useState<number | null>(shared ? initial.share?.days ?? 365 : 365);
  const [rings, setRings] = useState<number[]>(initial.rings);
  const [ringDraft, setRingDraft] = useState("");
  const [ringError, setRingError] = useState<string | null>(null);
  const [sources, setSources] = useState<"all" | "database" | "lens">("all");
  const [panel, setPanel] = useState<"brand" | "share" | null>(null);
  const raw = usePoiData(shared ? null : poi.id, rings, days, sharedToken);
  // Which incidents count: your own (entered by hand or uploaded), the Lens's monitoring, or both.
  const bySource = useMemo(() => ({ database: raw.cur.filter((i) => i.source === "database").length, lens: raw.cur.filter((i) => i.source === "lens").length }), [raw.cur]);
  const data = useMemo(() => (sources === "all" ? raw : { ...raw, cur: raw.cur.filter((i) => i.source === sources), prev: raw.prev.filter((i) => i.source === sources) }), [raw, sources]);
  const analysis = shared ? raw.analysis ?? null : poi.analysis ?? null;
  const brand: PoiBranding = (shared ? raw.branding : poi.branding) ?? DEFAULT_BRAND;
  const showList = !shared || (raw.share?.show_list ?? true);
  const agg = useMemo(() => aggregate(data.cur, rings), [data.cur, rings]);
  const prevAgg = useMemo(() => aggregate(data.prev, rings), [data.prev, rings]);
  const hasPrev = days != null;
  const nearest = useMemo(() => [...data.cur].sort((a, b) => a.distance_km - b.distance_km)[0], [data.cur]);
  const actors = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of data.cur) if (i.actor) m.set(i.actor, (m.get(i.actor) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value }));
  }, [data.cur]);
  const places = useMemo(() => {
    const m = new Map<string, { n: number; d: number }>();
    for (const i of data.cur) {
      const k = i.place.split(",")[0].trim();
      if (!k) continue;
      const v = m.get(k) ?? { n: 0, d: 0 };
      v.n++;
      v.d += i.deaths;
      m.set(k, v);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([label, v]) => ({ label, value: v.n, sub: v.d ? `${v.d} killed` : undefined }));
  }, [data.cur]);
  const allKinds = useMemo(() => {
    const m = new Map<string, { cls: string; n: number; deaths: number }>();
    for (const k of agg.within[agg.within.length - 1]?.kinds ?? []) m.set(k.cls, k);
    return [...m.values()];
  }, [agg]);

  useEffect(() => {
    if (!onClose) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && !panel && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, panel]);

  const addRing = (km?: number) => {
    const v = km ?? Number(ringDraft);
    setRingError(null);
    if (!(v > 0) || v > 1000) setRingError("Rings go from 0.1 km up to 1,000 km.");
    else if (rings.length >= 6 && !rings.includes(v)) setRingError("Up to six rings: remove one first.");
    else if (!rings.includes(v)) setRings([...rings, Math.round(v * 10) / 10].sort((a, b) => a - b));
    setRingDraft("");
  };
  /** A round distance that takes in the nearest incidents beyond the rings. */
  const suggestRing = (km: number) => [10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300, 500, 750, 1000].find((r) => r >= km * 1.05) ?? 1000;
  const csv = () => {
    const head = ["Date", "Time", "Kind", "Category", "Title", "Place", "Distance (km)", "Direction", "Ring", "Killed", "Injured", "Abducted", "Actor", "Source", "Latitude", "Longitude", "Details"];
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [head.map(q).join(","), ...data.cur.map((i) => [i.date, i.time, data.classes[i.cls]?.label ?? i.cls, i.category, i.title, i.place, i.distance_km.toFixed(2), i.direction, `within ${fmtKm(rings[i.ring])}`, i.deaths, i.injured, i.abducted, i.actor, i.source === "lens" ? "Lens monitoring" : "Incident database", i.lat, i.lng, i.details].map(q).join(","))];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\n")], { type: "text/csv" }));
    a.download = `${poi.name.replace(/[^\w]+/g, "-").toLowerCase()}-incidents.csv`;
    a.click();
  };
  const reach = rings[rings.length - 1];
  const periodLabel = PERIODS.find((p) => p.days === days)?.label.toLowerCase() ?? "";

  return createPortal(
    <div className="poi-dash" role="dialog" aria-label={`${poi.name} dashboard`} style={{ position: shared ? "relative" : "fixed", inset: 0, minHeight: "100vh", zIndex: 4500, background: "#f4f6f9", overflowY: "auto", fontFamily: "Inter, Helvetica, Arial, sans-serif", color: INK, ["--poi-primary" as string]: brand.primary, ["--poi-accent" as string]: brand.accent }}>
      <style>{`
        .poi-grid{display:grid;gap:16px;grid-template-columns:repeat(12,minmax(0,1fr))}
        .s12{grid-column:span 12}.s8{grid-column:span 8}.s7{grid-column:span 7}.s6{grid-column:span 6}.s5{grid-column:span 5}.s4{grid-column:span 4}.s3{grid-column:span 3}
        .kpis{display:grid;gap:12px;grid-template-columns:repeat(6,minmax(0,1fr))}
        @media (max-width:1100px){.s8,.s7,.s6,.s5,.s4{grid-column:span 12}.s3{grid-column:span 6}.kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}
        @media (max-width:640px){.s3{grid-column:span 12}.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media print{.poi-dash{position:static!important;overflow:visible!important}.poi-noprint{display:none!important}section{break-inside:avoid}}
        .poi-table td,.poi-table th{padding:8px 10px;border-bottom:1px solid #eef0f4;text-align:left;font-size:12.5px;vertical-align:top}
        .poi-table th{font-size:11px;color:${MUTED};font-weight:700;letter-spacing:.04em;text-transform:uppercase;background:#fafbfc;position:sticky;top:0}
      `}</style>
      <header style={{ background: `linear-gradient(120deg, color-mix(in srgb, ${brand.primary} 78%, #000), ${brand.primary} 60%, color-mix(in srgb, ${brand.primary} 85%, #fff))`, color: "#fff", padding: "22px 28px 18px", borderBottom: `4px solid ${brand.accent}`, WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ fontSize: 11, letterSpacing: "0.16em", color: brand.accent, fontWeight: 800 }}>{brand.client_name ? `${brand.client_name.toUpperCase()} · ` : ""}POINT OF INTEREST · {poi.category.toUpperCase()}</div>
            <h1 style={{ margin: "4px 0 2px", fontSize: 26, letterSpacing: "-0.02em" }}>{poi.name}</h1>
            <div style={{ fontSize: 13, color: "#c3cadb" }}>
              {poi.lat.toFixed(4)}, {poi.lng.toFixed(4)} · incidents of every kind within {fmtKm(reach)}{poi.notes && !shared ? ` · ${poi.notes}` : ""}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
            {brand.logo_data ? (
              <img src={brand.logo_data} alt={brand.client_name ?? "Client logo"} style={{ maxHeight: 46, maxWidth: 180, background: "rgba(255,255,255,0.06)", borderRadius: 6, padding: 4 }} />
            ) : (
              <div style={{ textAlign: "right" }}><b style={{ color: brand.accent, letterSpacing: "0.12em", fontSize: 13 }}>THE LENS</b><div style={{ fontSize: 11, color: "#c3cadb" }}>Afrilens Consulting</div></div>
            )}
            <div className="poi-noprint" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end" }}>
              {!shared && <button style={chip(false)} onClick={() => setPanel("share")}>{poi.share_token ? "Shared · link" : "Publish & share"}</button>}
              {!shared && <button style={chip(false)} onClick={() => setPanel("brand")}>Branding</button>}
              {showList && <button style={chip(false)} onClick={csv}>Incidents (CSV)</button>}
              <button style={chip(false)} onClick={() => window.print()}>Print / PDF</button>
              {onClose && <button style={{ ...chip(false), borderColor: "#fff" }} onClick={onClose}>Close</button>}
            </div>
          </div>
        </div>
        <div className="poi-noprint" style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {PERIODS.filter((p) => !shared || !raw.share?.days || (p.days != null && p.days <= raw.share.days)).map((p) => <button key={p.label} style={chip(days === p.days)} onClick={() => setDays(p.days)}>{p.label}</button>)}
          </div>
          {!shared && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, letterSpacing: "0.12em", color: "#9aa5bd", fontWeight: 700 }}>INCIDENTS</span>
              <button style={chip(sources === "all")} onClick={() => setSources("all")}>All {(bySource.database + bySource.lens).toLocaleString()}</button>
              <button style={chip(sources === "database")} onClick={() => setSources("database")} title="Incidents you or your team entered by hand or uploaded">Yours {bySource.database.toLocaleString()}</button>
              <button style={chip(sources === "lens")} onClick={() => setSources("lens")} title="Incidents from the Lens's own monitoring">Lens monitoring {bySource.lens.toLocaleString()}</button>
            </div>
          )}
          <div style={{ display: shared ? "none" : "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, letterSpacing: "0.12em", color: "#9aa5bd", fontWeight: 700 }}>RINGS</span>
            {rings.map((km, r) => (
              <span key={km} style={{ ...chip(true), display: "inline-flex", alignItems: "center", gap: 6, background: RING_COLORS[r], borderColor: "rgba(255,255,255,0.35)", color: "#fff" }}>
                {fmtKm(km)}
                {rings.length > 1 && <button onClick={() => setRings(rings.filter((x) => x !== km))} aria-label={`Remove ${fmtKm(km)} ring`} style={{ border: "none", background: "none", color: "#fff", cursor: "pointer", padding: 0, fontSize: 13 }}>×</button>}
              </span>
            ))}
            {rings.length < 6 && (
              <form onSubmit={(e) => { e.preventDefault(); addRing(); }} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                <input value={ringDraft} onChange={(e) => setRingDraft(e.target.value)} placeholder="+ km" inputMode="decimal" aria-label="Add a ring in km (up to 1,000)" title="Type a distance up to 1,000 km and press Enter" style={{ width: 62, padding: "6px 8px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.08)", color: "#fff", fontSize: 12.5 }} />
              </form>
            )}
            {ringError && <span style={{ fontSize: 12, color: "#ffd2d2" }}>{ringError}</span>}
          </div>
        </div>
      </header>

      <main style={{ padding: "20px 28px 40px", maxWidth: 1480, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        {data.error && <div style={{ background: "#fdecea", color: "#8a1c1c", padding: 12, borderRadius: 8 }}>{data.error}</div>}
        {data.loading && !data.cur.length ? (
          <Empty text="Gathering the incidents around this point…" />
        ) : (
          <>
            <div className="kpis">
              {agg.within.map((w, r) => (
                <Kpi key={w.km} label={`Within ${fmtKm(w.km)}`} value={w.n.toLocaleString()} delta={hasPrev ? w.n - (prevAgg.within[r]?.n ?? 0) : null} tone={RING_COLORS[r]} />
              )).slice(0, 3)}
              <Kpi label={`Killed within ${fmtKm(reach)}`} value={agg.deaths.toLocaleString()} delta={hasPrev ? agg.deaths - prevAgg.deaths : null} tone={FATAL} />
              <Kpi label="Nearest incident" value={nearest ? fmtKm(nearest.distance_km) : "—"} sub={nearest ? `${nearest.direction} · ${nearest.date ?? "date unknown"} · ${data.classes[nearest.cls]?.short ?? ""}` : "None in the period"} />
              <Kpi label="Most common" value={agg.kinds[0] ? data.classes[agg.kinds[0]]?.short ?? agg.kinds[0] : "—"} sub={agg.kinds[0] ? `${agg.within[agg.within.length - 1].kinds[0].n} of ${agg.total} incidents` : ""} />
            </div>

            {data.cur.length < 5 && (raw.nearest?.length ?? 0) > 0 && (() => {
              const near = raw.nearest!.filter((i) => sources === "all" || i.source === sources);
              if (!near.length) return null;
              const reachNeeded = near[Math.min(2, near.length - 1)].distance_km;
              const s1 = suggestRing(near[0].distance_km), s3 = suggestRing(reachNeeded);
              return (
                <div style={{ background: "#fff8e6", border: "1px solid #f3dc9a", borderRadius: 12, padding: "14px 18px", display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>
                    {data.cur.length ? `Only ${data.cur.length} incident${data.cur.length === 1 ? "" : "s"}` : "No incidents"} within {fmtKm(reach)} in this period. The nearest are just beyond:
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
                    {near.slice(0, 5).map((i) => (
                      <div key={i.id} style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                        <b style={{ minWidth: 92 }}>{fmtKm(i.distance_km)} {i.direction}</b>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><i style={{ width: 8, height: 8, borderRadius: "50%", background: data.classes[i.cls]?.color }} />{data.classes[i.cls]?.short ?? i.category}</span>
                        <span style={{ color: MUTED }}>{[i.place, i.date].filter(Boolean).join(" · ")}</span>
                        {i.deaths > 0 && <span style={{ color: FATAL, fontWeight: 700 }}>{i.deaths} killed</span>}
                      </div>
                    ))}
                  </div>
                  {!shared && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {[...new Set([s1, s3])].filter((km) => !rings.includes(km)).map((km) => (
                        <button key={km} onClick={() => addRing(km)} style={{ padding: "6px 12px", fontSize: 12.5, fontWeight: 700, borderRadius: 8, border: `1px solid ${brand.primary}`, background: brand.primary, color: "#fff", cursor: "pointer", fontFamily: "inherit" }}>
                          Add a {fmtKm(km)} ring
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {(!shared || analysis) && (
              <ChartCard title="Analysis" subtitle={shared ? undefined : "AfrIntel drafts it from the incidents below; you review and change it before saving. The saved version is what a shared link shows."} style={{ borderTop: `3px solid ${brand.accent}` }}>
                <AnalysisSection poi={poi} analysis={analysis} onSaved={setPoi} days={days} rings={rings} sources={sources} accent={brand.primary} readOnly={shared} />
              </ChartCard>
            )}

            <div className="poi-grid">
              <ChartCard title="Decomposition: ring → kind → fatalities" subtitle={`Every incident within ${fmtKm(reach)} in the ${periodLabel || "period"}, broken down by ring, then by kind, then fatalities. Click a ring to decompose it.`} style={{ gridColumn: "span 12" }}>
                <DecompositionTree agg={agg} classes={data.classes} />
              </ChartCard>

              <div className="s8"><ChartCard title="Where it happened" subtitle="Colour shows the kind, size the toll. Hover for details." right={<KindLegend kinds={agg.kinds.slice(0, 6)} classes={data.classes} />}>
                <PoiMap poi={poi} rings={rings} incidents={data.cur} classes={data.classes} height={640} />
              </ChartCard></div>
              <div className="s4" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <ChartCard title="Incidents by kind" subtitle={`Within ${fmtKm(reach)}`}><KindDonut kinds={allKinds} classes={data.classes} centerLabel="incidents" /><KindLegend kinds={agg.kinds} classes={data.classes} /></ChartCard>
                <ChartCard title="Fatalities by kind"><KindDonut kinds={[...allKinds].sort((a, b) => b.deaths - a.deaths)} classes={data.classes} metric="deaths" centerLabel="killed" /></ChartCard>
              </div>

              <div className="s7"><ChartCard title="Ring by ring" subtitle="What lies in each band around the point, by kind; fatalities on the right">
                <RingKindBars agg={agg} classes={data.classes} />
              </ChartCard></div>
              <div className="s5"><ChartCard title="Which side" subtitle="Incidents by direction from the point; the busiest side in red">
                <DirectionRose incidents={data.cur} rings={rings} />
              </ChartCard></div>

              <div className="s7"><ChartCard title="Over time" subtitle={`Incidents per ${days != null && days <= 120 ? "week" : "month"} by ring; red line: killed`}>
                <TrendChart incidents={data.cur} rings={rings} days={days} />
              </ChartCard></div>
              <div className="s5"><ChartCard title="When incidents happen" subtitle="Day of the week against hour (or month, where times are not recorded)">
                <WhenHeat incidents={data.cur} />
              </ChartCard></div>

              <div className="s6"><ChartCard title="How far away" subtitle="Incidents by distance from the point, ring edges marked">
                <DistanceProfile incidents={data.cur} rings={rings} />
              </ChartCard></div>
              <div className="s3"><ChartCard title="Who" subtitle="Actors most named"><RankBars items={actors} /></ChartCard></div>
              <div className="s3"><ChartCard title="Where most" subtitle="Places with most incidents"><RankBars items={places} color="#1b6f8a" /></ChartCard></div>

              {showList && <div className="s12"><ChartCard title="Latest incidents" subtitle={`${data.cur.length.toLocaleString()} in the period · newest first`}>
                <div style={{ maxHeight: 420, overflow: "auto", border: "1px solid #eef0f4", borderRadius: 8 }}>
                  <table className="poi-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr><th>Date</th><th>Kind</th><th>What happened</th><th>Where</th><th style={{ textAlign: "right" }}>Distance</th><th style={{ textAlign: "right" }}>Killed</th><th>Source</th></tr></thead>
                    <tbody>
                      {data.cur.slice(0, 300).map((i) => (
                        <tr key={i.id}>
                          <td style={{ whiteSpace: "nowrap" }}>{i.date ?? "—"}</td>
                          <td><span style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}><i style={{ width: 8, height: 8, borderRadius: "50%", background: data.classes[i.cls]?.color }} />{data.classes[i.cls]?.short ?? i.category}</span></td>
                          <td><b style={{ fontWeight: 600 }}>{i.title}</b>{i.details && <div style={{ color: MUTED, marginTop: 2 }}>{i.details.slice(0, 180)}{i.details.length > 180 ? "…" : ""}</div>}</td>
                          <td>{i.place}</td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: RING_COLORS[i.ring], marginRight: 6 }} />{fmtKm(i.distance_km)} {i.direction}</td>
                          <td style={{ textAlign: "right", color: i.deaths ? FATAL : MUTED, fontWeight: i.deaths ? 700 : 400 }}>{i.deaths || "—"}</td>
                          <td style={{ color: MUTED, whiteSpace: "nowrap" }}>{i.source === "lens" ? "Lens" : "Your data"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!data.cur.length && <Empty text="No incidents around this point in the period." />}
                </div>
              </ChartCard></div>}
            </div>
            <div style={{ fontSize: 11.5, color: MUTED }}>
              {shared ? `Prepared by Afrilens Consulting with The Lens${brand.client_name ? ` for ${brand.client_name}` : ""}. ` : ""}Sources: {sources === "lens" ? "the Lens's own monitoring of open sources" : sources === "database" ? "incidents entered and uploaded to the incident database" : "the incident database (incidents entered and uploaded) and the Lens's own monitoring of open sources"}. Distances are measured from the point to where each incident is recorded; incidents located only to a country are left out.
            </div>
          </>
        )}
      </main>
      {panel === "brand" && <BrandPanel poi={poi} branding={poi.branding ?? null} onSaved={setPoi} onClose={() => setPanel(null)} />}
      {panel === "share" && <SharePanel poi={poi} onSaved={setPoi} onClose={() => setPanel(null)} defaults={{ days: days ?? 365, sources, show_list: true }} accent={brand.primary} />}
    </div>,
    document.body
  );
}
