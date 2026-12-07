import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { GeoJSON } from "react-leaflet";
import { Popup, type GeoJSONSource, type Map as MapLibreMap, type ExpressionSpecification, type MapLayerMouseEvent } from "maplibre-gl";
import { api, type RiskPicture } from "../api";
import { firstDataLayer } from "./globeExtras";
import { FloatingPanel } from "./FloatingPanel";

/**
 * The risk picture on the Live OSINT front map, drawn the way the daily digests draw it: every state or province with
 * incidents in the past 7 days shaded by how many, red hatching where the Lens flagged an escalation, the week's
 * incidents coloured by actor group (each group can be hidden from the legend), and key roads coloured by travel risk.
 */

/** Incidents per area: pale amber to deep red, by share of the busiest area. */
export const AREA_RAMP = ["#fde68a", "#fbbf24", "#f97316", "#dc2626", "#7f1d1d"];
export const ROAD_COLOR: Record<string, string> = { Extreme: "#7f1d1d", High: "#dc2626", Moderate: "#f59e0b", Low: "#16a34a" };
const ROAD_ORDER = ["Extreme", "High", "Moderate", "Low"];

export function useRiskPicture(on: boolean) {
  const [data, setData] = useState<RiskPicture | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = () => api.getRiskPicture().then((d) => live && setData(d)).catch(() => {});
    load();
    const t = window.setInterval(load, 5 * 60_000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [on]);
  return on ? data : null;
}

export interface RoadNetwork { type: "FeatureCollection"; features: { type: "Feature"; properties: { country: string; road: string }; geometry: { type: "LineString"; coordinates: [number, number][] } }[] }

/** Every major road (drawn whole beneath the ratings); fetched once, the browser keeps it for a day. */
let networkLoad: Promise<RoadNetwork> | null = null;
export function useRoadNetwork(on: boolean) {
  const [net, setNet] = useState<RoadNetwork | null>(null);
  useEffect(() => {
    if (!on || net) return;
    networkLoad ??= api.getRoadNetwork().then((r) => ({
      type: "FeatureCollection" as const,
      features: r.roads.map(([country, road, coordinates]) => ({ type: "Feature" as const, properties: { country, road }, geometry: { type: "LineString" as const, coordinates } })),
    }));
    let live = true;
    networkLoad.then((n) => live && setNet(n)).catch(() => (networkLoad = null));
    return () => {
      live = false;
    };
  }, [on, net]);
  return on ? net : null;
}

const rampFor = (share: number) => AREA_RAMP[Math.min(AREA_RAMP.length - 1, Math.floor(share * AREA_RAMP.length))];
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function areaHtml(p: Record<string, unknown>) {
  return `<div style="font:12px/1.4 system-ui;max-width:260px"><b>${esc(p.name)}</b> · ${esc(p.country)}<br>${p.count} incident(s) in 7 days${Number(p.deaths) ? `, ${p.deaths} killed` : ""} · <b>${esc(p.level)}</b> risk${p.groups ? `<br><span style="opacity:.75">${esc(p.groups)}</span>` : ""}${p.escalated ? `<br><span style="color:#dc2626;font-weight:700">Escalation flagged:</span> ${esc(p.escalation)}` : ""}</div>`;
}
function incidentHtml(p: Record<string, unknown>) {
  const age = Number(p.age) || 0;
  return `<div style="font:12px/1.4 system-ui;max-width:280px"><b style="color:${esc(p.color)}">${esc(p.group)}</b> · ${esc(p.tactic)}<br><b>${esc(p.place)}</b>, ${esc(p.country)} · ${age < 1 ? "today" : `${Math.round(age)} day(s) ago`}${Number(p.deaths) ? ` · ${p.deaths} killed` : ""}<br><span style="opacity:.8">${esc(p.details)}</span></div>`;
}
function roadHtml(p: Record<string, unknown>) {
  const title = [p.road ? `Road ${esc(p.road)}` : "Road", p.between ? esc(p.between) : ""].filter(Boolean).join(" · ");
  return `<div style="font:12px/1.4 system-ui;max-width:280px"><b>${title}</b> (${esc(p.country)}) · <b style="color:${ROAD_COLOR[String(p.level)] ?? "#999"}">${esc(p.level)}</b> travel risk<br>${p.week} incident(s) within 10 km this week${Number(p.deaths) ? `, ${p.deaths} killed` : ""}${p.threats ? ` (${esc(p.threats)})` : ""}${p.escalation ? `<br><span style="color:#dc2626;font-weight:700">Escalation nearby:</span> ${esc(p.escalation)}` : ""}<br><span style="opacity:.8">${esc(p.advice)}</span></div>`;
}

/** A diagonal red hatch for escalated areas. */
function hatchImage(): ImageData {
  const c = document.createElement("canvas");
  c.width = c.height = 12;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(185,28,28,0.85)";
  g.lineWidth = 2;
  g.beginPath();
  for (const o of [-12, 0, 12]) {
    g.moveTo(o, 12);
    g.lineTo(o + 12, 0);
  }
  g.stroke();
  return g.getImageData(0, 0, 12, 12);
}

const SOURCES = ["lens-risk-areas", "lens-risk-network", "lens-risk-roads", "lens-risk-incidents"] as const;
const LAYERS = ["lens-risk-fill", "lens-risk-hatch", "lens-risk-outline", "lens-risk-esc-line", "lens-risk-road-net", "lens-risk-road-casing", "lens-risk-road", "lens-risk-inc"];

/* ── Globe (MapLibre) ─────────────────────────────────────────────────────── */

export function GlobeRiskLayers({ map, data, network, hiddenGroups, showRoads }: { map: MapLibreMap | null; data: RiskPicture | null; network: RoadNetwork | null; hiddenGroups: string[]; showRoads: boolean }) {
  const shaded = useMemo(() => {
    if (!data) return null;
    return {
      areas: { ...data.areas, features: data.areas.features.map((f) => ({ ...f, properties: { ...f.properties, fill: rampFor(Number(f.properties.share) || 0) } })) },
      incidents: { ...data.incidents, features: data.incidents.features.filter((f) => !hiddenGroups.includes(String(f.properties.group))) },
      roads: data.roads,
    };
  }, [data, hiddenGroups]);

  useEffect(() => {
    if (!map) return;
    const empty = { type: "FeatureCollection", features: [] };
    if (!map.getSource("lens-risk-areas")) {
      const before = firstDataLayer(map);
      for (const s of SOURCES) map.addSource(s, { type: "geojson", data: empty as never });
      if (!map.hasImage("lens-risk-hatch")) map.addImage("lens-risk-hatch", hatchImage());
      map.addLayer({ id: "lens-risk-fill", type: "fill", source: "lens-risk-areas", paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.42 } }, before);
      map.addLayer({ id: "lens-risk-hatch", type: "fill", source: "lens-risk-areas", filter: ["==", ["get", "escalated"], true], paint: { "fill-pattern": "lens-risk-hatch", "fill-opacity": 0.8 } }, before);
      map.addLayer({ id: "lens-risk-outline", type: "line", source: "lens-risk-areas", paint: { "line-color": "#7c2d12", "line-width": 0.6, "line-opacity": 0.55 } }, before);
      map.addLayer({ id: "lens-risk-esc-line", type: "line", source: "lens-risk-areas", filter: ["==", ["get", "escalated"], true], paint: { "line-color": "#b91c1c", "line-width": 1.8, "line-dasharray": [2, 1.5] } }, before);
      map.addLayer(
        { id: "lens-risk-road-net", type: "line", source: "lens-risk-network", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ROAD_COLOR.Low, "line-opacity": 0.6, "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.5, 6, 1.4, 9, 2.2] } },
        before
      );
      const roadColor = ["match", ["get", "level"], ...ROAD_ORDER.flatMap((k) => [k, ROAD_COLOR[k]]), "#999"] as unknown as ExpressionSpecification;
      map.addLayer({ id: "lens-risk-road-casing", type: "line", source: "lens-risk-roads", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0b0f17", "line-width": ["interpolate", ["linear"], ["zoom"], 2, 3, 7, 6], "line-opacity": 0.55 } }, before);
      map.addLayer({ id: "lens-risk-road", type: "line", source: "lens-risk-roads", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": roadColor, "line-width": ["interpolate", ["linear"], ["zoom"], 2, 1.6, 7, 3.6] } }, before);
      map.addLayer(
        {
          id: "lens-risk-inc",
          type: "circle",
          source: "lens-risk-incidents",
          paint: {
            "circle-color": ["get", "color"],
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, ["+", 2.5, ["min", ["/", ["get", "deaths"], 6], 3]], 7, ["+", 5, ["min", ["/", ["get", "deaths"], 3], 6]]],
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 0.9,
            "circle-opacity": ["interpolate", ["linear"], ["get", "age"], 0, 0.95, 7, 0.5],
          },
        },
        before
      );
      const popup = new Popup({ closeButton: false, closeOnClick: false, maxWidth: "300px" });
      const hover = (html: (p: Record<string, unknown>) => string) => (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        map.getCanvas().style.cursor = "pointer";
        popup.setLngLat(e.lngLat).setHTML(html(f.properties as Record<string, unknown>)).addTo(map);
      };
      const leave = () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      };
      // Incidents and roads take the hover before the area beneath them.
      let onTop = false;
      map.on("mousemove", "lens-risk-inc", (e) => { onTop = true; hover(incidentHtml)(e); });
      map.on("mouseleave", "lens-risk-inc", () => { onTop = false; leave(); });
      map.on("mousemove", "lens-risk-road", (e) => { if (map.queryRenderedFeatures(e.point, { layers: ["lens-risk-inc"] }).length) return; onTop = true; hover(roadHtml)(e); });
      map.on("mouseleave", "lens-risk-road", () => { onTop = false; leave(); });
      map.on("mousemove", "lens-risk-fill", (e) => { if (onTop || map.queryRenderedFeatures(e.point, { layers: ["lens-risk-inc", "lens-risk-road"] }).length) return; hover(areaHtml)(e); });
      map.on("mouseleave", "lens-risk-fill", leave);
    }
    const on = !!shaded;
    for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on && (showRoads || !id.includes("road")) ? "visible" : "none");
    if (!shaded) return;
    (map.getSource("lens-risk-areas") as GeoJSONSource).setData(shaded.areas as never);
    (map.getSource("lens-risk-roads") as GeoJSONSource).setData(shaded.roads as never);
    if (network) (map.getSource("lens-risk-network") as GeoJSONSource).setData(network as never);
    (map.getSource("lens-risk-incidents") as GeoJSONSource).setData(shaded.incidents as never);
  }, [map, shaded, network, showRoads]);
  return null;
}

/* ── Flat (Leaflet) ───────────────────────────────────────────────────────── */

// Thousands of road lines: drawn on a canvas, not as SVG elements (GeoJSON passes its options to each line).
const onCanvas = { renderer: L.canvas({ padding: 0.3 }) } as object;
export function FlatRiskLayers({ data, network, hiddenGroups, showRoads }: { data: RiskPicture | null; network: RoadNetwork | null; hiddenGroups: string[]; showRoads: boolean }) {
  if (!data) return null;
  const key = `${data.fetchedAt}:${hiddenGroups.join(",")}:${showRoads}`;
  return (
    <>
      <GeoJSON
        key={`a:${key}`}
        data={data.areas as never}
        style={(f) => {
          const p = (f?.properties ?? {}) as Record<string, unknown>;
          return p.escalated
            ? { color: "#b91c1c", weight: 2, dashArray: "6 4", fillColor: rampFor(Number(p.share) || 0), fillOpacity: 0.55 }
            : { color: "#7c2d12", weight: 0.6, opacity: 0.55, fillColor: rampFor(Number(p.share) || 0), fillOpacity: 0.42 };
        }}
        onEachFeature={(f, layer) => layer.bindTooltip(areaHtml(f.properties as Record<string, unknown>), { sticky: true })}
      />
      {showRoads && network && <GeoJSON key="net" data={network as never} {...onCanvas} interactive={false} style={() => ({ color: ROAD_COLOR.Low, weight: 1.1, opacity: 0.6 })} />}
      {showRoads && (
        <GeoJSON
          key={`r:${key}`}
          data={data.roads as never}
          {...onCanvas}
          style={(f) => ({ color: ROAD_COLOR[String(f?.properties?.level)] ?? "#999", weight: 3.4, lineCap: "round" })}
          onEachFeature={(f, layer) => layer.bindTooltip(roadHtml(f.properties as Record<string, unknown>), { sticky: true })}
        />
      )}
      <GeoJSON
        key={`i:${key}`}
        data={{ ...data.incidents, features: data.incidents.features.filter((f) => !hiddenGroups.includes(String(f.properties.group))) } as never}
        pointToLayer={(f, latlng) => {
          const p = f.properties as Record<string, unknown>;
          return L.circleMarker(latlng, { radius: 4 + Math.min(Number(p.deaths) / 3, 6), color: "#fff", weight: 1, fillColor: String(p.color), fillOpacity: Number(p.age) > 3 ? 0.6 : 0.95 });
        }}
        onEachFeature={(f, layer) => layer.bindTooltip(incidentHtml(f.properties as Record<string, unknown>))}
      />
    </>
  );
}

/* ── Legend ────────────────────────────────────────────────────────────────── */

export function RiskLegend({ data, hiddenGroups, onToggleGroup, showRoads, onToggleRoads }: { data: RiskPicture; hiddenGroups: string[]; onToggleGroup: (g: string) => void; showRoads: boolean; onToggleRoads: () => void }) {
  const [open, setOpen] = useState(true);
  const head = { fontSize: 10, letterSpacing: "0.12em", fontWeight: 800, opacity: 0.7, margin: "8px 0 4px" } as const;
  const escalated = data.areas.features.filter((f) => f.properties.escalated).length;
  return (
    <FloatingPanel id="risk-legend" title="Risk picture" width={236} zIndex={451} initial={{ left: 12, bottom: 44 }}>
      <div style={{ fontSize: 11.5 }}>
        <button onClick={() => setOpen((v) => !v)} style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", background: "none", border: "none", color: "inherit", padding: "8px 10px", cursor: "pointer", fontFamily: "inherit" }}>
          <span style={{ fontSize: 10.5, letterSpacing: "0.14em", fontWeight: 800 }}>RISK · PAST 7 DAYS</span>
          <span style={{ opacity: 0.7 }}>{open ? "–" : "+"}</span>
        </button>
        {open && (
          <div style={{ padding: "0 10px 10px" }}>
            <div style={head}>INCIDENTS BY ACTOR</div>
            {data.groups.map((g) => {
              const off = hiddenGroups.includes(g.group);
              return (
                <button key={g.group} onClick={() => onToggleGroup(g.group)} title={off ? "Show" : "Hide"} style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", background: "none", border: "none", color: "inherit", padding: "2px 0", cursor: "pointer", opacity: off ? 0.4 : 1, fontFamily: "inherit", fontSize: 11.5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: g.color, border: "1px solid #fff" }} />
                  <span style={{ flex: 1, textAlign: "left", textDecoration: off ? "line-through" : "none" }}>{g.group}</span>
                  <span style={{ opacity: 0.7 }}>{g.count}</span>
                </button>
              );
            })}
            <div style={head}>INCIDENTS PER AREA</div>
            <div style={{ display: "flex", height: 9, borderRadius: 3, overflow: "hidden" }}>
              {AREA_RAMP.map((c) => (
                <span key={c} style={{ flex: 1, background: c, opacity: 0.85 }} />
              ))}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", opacity: 0.7, fontSize: 10.5 }}>
              <span>1</span>
              <span>{data.maxCount}+</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 5 }}>
              <span style={{ width: 16, height: 11, border: "1.5px dashed #b91c1c", background: "repeating-linear-gradient(135deg, rgba(185,28,28,.85) 0 2px, transparent 2px 6px)" }} />
              <span>Escalation flagged ({escalated})</span>
            </div>
            <button onClick={onToggleRoads} style={{ ...head, display: "flex", width: "100%", justifyContent: "space-between", background: "none", border: "none", color: "inherit", padding: 0, cursor: "pointer", fontFamily: "inherit" }}>
              <span>ROADS BY TRAVEL RISK</span>
              <span>{showRoads ? "on" : "off"}</span>
            </button>
            {showRoads &&
              ROAD_ORDER.map((k) => (
                <div key={k} style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 18, height: 3, borderRadius: 2, background: ROAD_COLOR[k] }} />
                  <span>{k === "Low" ? "Low / none recorded" : k}</span>
                </div>
              ))}
            <div style={{ marginTop: 7, opacity: 0.6, fontSize: 10.5, lineHeight: 1.35 }}>{data.basis}</div>
          </div>
        )}
      </div>
    </FloatingPanel>
  );
}
