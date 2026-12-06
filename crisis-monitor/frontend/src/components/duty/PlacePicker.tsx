import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { tileOptions } from "../../mapProvider";
import { liveBasemap } from "../../liveBasemaps";
import { useDutyBasemap } from "./DutyMap";
import type { DutyStaff } from "./dutyApi";

export interface AlertPlace { lat: number; lon: number; radiusKm: number; label: string }

/**
 * Pin the area an HQ alert is about: click the map to drop the pin, pick a radius and name the place. Staff
 * positions show as small dots so HQ can see who is near. The phones draw this area on their alert pop-up.
 */
export default function PlacePicker({ value, onChange, staff }: { value: AlertPlace | null; onChange: (p: AlertPlace | null) => void; staff: DutyStaff[] }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const cur = useRef(value);
  cur.current = value;
  const [basemap] = useDutyBasemap();

  useEffect(() => {
    if (!box.current || map.current) return;
    const located = staff.filter((s) => s.lat != null);
    const m = L.map(box.current).setView(value ? [value.lat, value.lon] : located[0] ? [located[0].lat!, located[0].lon!] : [-1.2864, 36.8172], value ? 12 : 10);
    const b = liveBasemap(basemap);
    L.tileLayer(b.leafletUrl, { ...tileOptions(b.leafletUrl), maxZoom: 19, attribution: b.attribution, crossOrigin: true }).addTo(m);
    for (const s of located) L.circleMarker([s.lat!, s.lon!], { radius: 4, color: "#fff", weight: 1, fillColor: "#2f66f0", fillOpacity: 1 }).bindTooltip(s.name).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => onChange({ lat: +e.latlng.lat.toFixed(5), lon: +e.latlng.lng.toFixed(5), radiusKm: cur.current?.radiusKm ?? 2, label: cur.current?.label ?? "" }));
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const g = layer.current;
    if (!g) return;
    g.clearLayers();
    if (!value) return;
    L.circle([value.lat, value.lon], { radius: value.radiusKm * 1000, color: "#d1352b", weight: 2, fillOpacity: 0.15 }).addTo(g);
    L.circleMarker([value.lat, value.lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#d1352b", fillOpacity: 1 }).addTo(g);
  }, [value]);

  return (
    <div className="duty-place">
      <div ref={box} className="duty-place-map" role="application" aria-label="Click the map to mark the area this alert is about" />
      {value ? (
        <div className="duty-row">
          <input value={value.label} maxLength={24} onChange={(e) => onChange({ ...value, label: e.target.value })} placeholder="Place name, e.g. Eastleigh" aria-label="Place name" />
          <select value={value.radiusKm} onChange={(e) => onChange({ ...value, radiusKm: Number(e.target.value) })} aria-label="Radius">
            {[0.5, 1, 2, 5, 10, 20, 50].map((k) => <option key={k} value={k}>{k} km around</option>)}
          </select>
          <button className="duty-btn sm" onClick={() => onChange(null)}>Remove pin</button>
        </div>
      ) : (
        <p className="duty-small">Click the map to mark the area. Phones show it on the alert, with how far away each person is.</p>
      )}
    </div>
  );
}
