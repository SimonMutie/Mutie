import { useEffect, useMemo, useRef, useState } from "react";
import { Circle, CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { EscalationIncident } from "../api";
import { BASEMAPS, resolveBasemap } from "./mapConstants";
import { tileOptions, useMapTilerKey } from "../mapProvider";
import EscalationHoverCard from "./EscalationHoverCard";

/**
 * The map inside an alert pop-up: the incident on a dark basemap, its marker pulsing in the colour of its level,
 * with a ring showing how precisely the place is known, and the other live incidents within reach drawn smaller.
 * Hovering any marker shows its card; clicking one opens the main map at that incident.
 */

const LEVEL_COLOR: Record<string, string> = { critical: "#ff3d3d", elevated: "#ff9500", watch: "#f2c94c" };
/** How far around the marker the place may be, by how it was located (km). */
const PRECISION_KM: Record<string, number> = { place: 4, approximate: 15, region: 70, country: 250 };
const ZOOM: Record<string, number> = { place: 9, approximate: 8, region: 6, country: 5 };
export const focusZoom = (precision: string) => (precision === "place" ? 11 : precision === "approximate" ? 9 : precision === "region" ? 7 : 5);

const km = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180;
  const x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r);
  const y = (b[0] - a[0]) * r;
  return Math.hypot(x, y) * 6371;
};

/** Small zoom buttons, top right, clear of the legend and the "open" button. */
function ZoomButtons() {
  const map = useMap();
  const b: React.CSSProperties = { width: 24, height: 24, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(11,18,32,0.85)", color: "#e5e7eb", cursor: "pointer", fontSize: 15, lineHeight: "20px", padding: 0 };
  return (
    <div style={{ position: "absolute", right: 8, top: 8, zIndex: 500, display: "flex", flexDirection: "column", gap: 2 }}>
      <button style={{ ...b, borderRadius: "6px 6px 0 0" }} onClick={() => map.zoomIn()} aria-label="Zoom in">+</button>
      <button style={{ ...b, borderRadius: "0 0 6px 6px" }} onClick={() => map.zoomOut()} aria-label="Zoom out">−</button>
    </div>
  );
}

function Fit({ incident }: { incident: EscalationIncident }) {
  const map = useMap();
  useEffect(() => {
    map.setView([incident.lat, incident.lon], ZOOM[incident.geoPrecision] ?? 7, { animate: false });
  }, [map, incident.id, incident.lat, incident.lon, incident.geoPrecision]);
  return null;
}

export default function IncidentMiniMap({ incident, others, onGo }: { incident: EscalationIncident; others: EscalationIncident[]; onGo: (i: EscalationIncident) => void }) {
  useMapTilerKey();
  const base = BASEMAPS[resolveBasemap("mtDark")];
  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPulse((p) => (p + 1) % 30), 60);
    return () => clearInterval(t);
  }, []);
  const color = LEVEL_COLOR[incident.level] ?? LEVEL_COLOR.watch;
  const nearby = useMemo(
    () => others.filter((o) => o.id !== incident.id && km([incident.lat, incident.lon], [o.lat, o.lon]) < 400).slice(0, 40),
    [others, incident.id, incident.lat, incident.lon]
  );
  const ringKm = PRECISION_KM[incident.geoPrecision] ?? 20;
  const t = pulse / 30;
  // The card of the marker under the pointer, shown just below the map (the map is too small to hold it).
  const [hovered, setHovered] = useState<EscalationIncident | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const hover = (i: EscalationIncident | null) => {
    window.clearTimeout(hideTimer.current);
    if (i) setHovered(i);
    else hideTimer.current = window.setTimeout(() => setHovered(null), 250);
  };

  return (
    <div style={{ position: "relative", margin: "8px 0" }}>
    <div style={{ position: "relative", borderRadius: 8, overflow: "hidden", border: `1px solid ${color}66`, boxShadow: `0 0 0 1px rgba(0,0,0,0.4), 0 6px 18px rgba(0,0,0,0.45)` }}>
      <MapContainer center={[incident.lat, incident.lon]} zoom={ZOOM[incident.geoPrecision] ?? 7} style={{ height: 220, width: "100%", background: "#0b1220" }} zoomControl={false} attributionControl={false} scrollWheelZoom={false} doubleClickZoom={false}>
        <Fit incident={incident} />
        <ZoomButtons />
        <TileLayer key={base.url} url={base.url} maxZoom={19} {...tileOptions(base.url)} />
        {/* How precisely the place is known. */}
        <Circle center={[incident.lat, incident.lon]} radius={ringKm * 1000} pathOptions={{ color, weight: 1, dashArray: "4 4", fillColor: color, fillOpacity: 0.08 }} interactive={false} />
        {/* Other live incidents within reach. */}
        {nearby.map((o) => (
          <CircleMarker key={o.id} center={[o.lat, o.lon]} radius={o.level === "critical" ? 6 : 5} pathOptions={{ color: "#0b1220", weight: 1.5, fillColor: LEVEL_COLOR[o.level] ?? "#f2c94c", fillOpacity: 0.85 }} eventHandlers={{ click: () => onGo(o), mouseover: () => hover(o), mouseout: () => hover(null) }} />
        ))}
        {/* The incident: a pulse, a halo and the marker. */}
        <CircleMarker center={[incident.lat, incident.lon]} radius={9 + t * 16} pathOptions={{ color, weight: 2, opacity: 1 - t, fillOpacity: 0 }} interactive={false} />
        <CircleMarker center={[incident.lat, incident.lon]} radius={13} pathOptions={{ color, weight: 0, fillColor: color, fillOpacity: 0.22 }} interactive={false} />
        <CircleMarker center={[incident.lat, incident.lon]} radius={7} pathOptions={{ color: "#ffffff", weight: 2, fillColor: color, fillOpacity: 1 }} eventHandlers={{ click: () => onGo(incident), mouseover: () => hover(incident), mouseout: () => hover(null) }} />
        {/* The place name, on its own (a layer holds one tooltip, and this one stays). */}
        <CircleMarker center={[incident.lat, incident.lon]} radius={0} pathOptions={{ opacity: 0, fillOpacity: 0 }} interactive={false}>
          <Tooltip permanent direction="right" offset={[12, 0]} className="lens-mini-label">
            {incident.locationLabel ?? incident.countryName}
          </Tooltip>
        </CircleMarker>
      </MapContainer>
      <style>{`.lens-mini-label{background:rgba(11,18,32,.85)!important;border:1px solid ${color}88!important;color:#f3f4f6!important;font:600 11px system-ui,sans-serif!important;padding:2px 7px!important;border-radius:10px!important;box-shadow:none!important}.lens-mini-label:before{display:none}`}</style>
      <div style={{ position: "absolute", left: 8, top: 8, zIndex: 500, display: "flex", gap: 8, alignItems: "center", background: "rgba(11,18,32,0.82)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 12, padding: "3px 9px", fontSize: 10.5, color: "#cbd5e1", pointerEvents: "none" }}>
        {(["critical", "elevated", "watch"] as const).map((l) => (
          <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: LEVEL_COLOR[l] }} />
            {l[0].toUpperCase() + l.slice(1)}
          </span>
        ))}
        <span style={{ opacity: 0.7 }}>· ring: {incident.geoPrecision === "place" ? "exact place" : incident.geoPrecision === "approximate" ? "approximate place" : incident.geoPrecision === "region" ? "region only" : "country only"}</span>
      </div>
      <button
        onClick={() => onGo(incident)}
        style={{ position: "absolute", right: 8, bottom: 8, zIndex: 500, background: color, color: "#000", border: "none", borderRadius: 12, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
      >
        Open on main map ↗
      </button>
    </div>
      {hovered && (
        <div
          onMouseEnter={() => hover(hovered)}
          onMouseLeave={() => hover(null)}
          onClick={() => onGo(hovered)}
          style={{ position: "absolute", left: 0, right: 0, top: "100%", marginTop: 4, zIndex: 20, cursor: "pointer", background: "rgba(10,14,24,0.98)", border: `1px solid ${LEVEL_COLOR[hovered.level] ?? color}`, borderRadius: 8, padding: 10, boxShadow: "0 10px 30px rgba(0,0,0,0.6)" }}
        >
          <EscalationHoverCard incident={hovered} clickHint="CLICK TO OPEN ON THE MAIN MAP" />
        </div>
      )}
    </div>
  );
}
