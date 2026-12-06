import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { tileOptions } from "../../mapProvider";
import { liveBasemap, liveBasemaps, type BasemapId } from "../../liveBasemaps";
import { STATUS_COLOR, STATUS_LABEL, ago, hhmm, type DutyStaff, type Exposure, type MapReport, type TrailPoint } from "./dutyApi";

const KENYA: L.LatLngBoundsExpression = [[-4.8, 33.8], [5.1, 42.0]];
const LEVEL_COLOR: Record<string, string> = { critical: "#d1352b", elevated: "#b3690b", watch: "#2f66f0" };

/** The basemap picked for Duty of Care maps, remembered in this browser. Dark by default, like the rest of the Lens. */
const BASEMAP_KEY = "lens.dutyBasemap";
export function useDutyBasemap(): [BasemapId, (id: BasemapId) => void] {
  const [id, setId] = useState<BasemapId>(() => {
    try { return (localStorage.getItem(BASEMAP_KEY) as BasemapId) || "dark"; } catch { return "dark"; }
  });
  return [id, (v) => { setId(v); try { localStorage.setItem(BASEMAP_KEY, v); } catch { /* storage unavailable */ } }];
}

/** The basemap choice, shown above the map (never on top of it). */
export function BasemapPicker({ value, onChange }: { value: BasemapId; onChange: (id: BasemapId) => void }) {
  return (
    <label className="duty-basemap">Map
      <select value={value} onChange={(e) => onChange(e.target.value as BasemapId)} aria-label="Basemap">
        {liveBasemaps().map((b) => <option key={b.id} value={b.id} title={b.hint}>{b.label}</option>)}
      </select>
    </label>
  );
}

/** Staff positions (and, when given, the escalations near them with their radius) on a flat map. */
export default function DutyMap({ staff, selected, onSelect, exposures, radiusKm, basemap = "dark", trails, reports }: {
  staff: DutyStaff[]; selected: number | null; onSelect: (id: number) => void; exposures?: Exposure[]; radiusKm?: number; basemap?: BasemapId;
  trails?: Record<string, TrailPoint[]>; reports?: MapReport[];
}) {
  const tiles = useRef<L.TileLayer | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { zoomControl: true }).fitBounds(KENYA);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  // MapTiler basemaps (the same set as Live OSINT); the free equivalents only when no MapTiler key is set.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const b = liveBasemap(basemap);
    tiles.current?.remove();
    tiles.current = L.tileLayer(b.leafletUrl, { ...tileOptions(b.leafletUrl), maxZoom: 19, attribution: b.attribution, crossOrigin: true }).addTo(m);
    tiles.current.bringToBack();
  }, [basemap]);

  useEffect(() => {
    const g = layer.current, m = map.current;
    if (!g || !m) return;
    g.clearLayers();
    const pts: L.LatLng[] = [];
    for (const x of exposures || []) {
      const c = LEVEL_COLOR[x.escalation.level] || "#2f66f0";
      L.circle([x.escalation.lat, x.escalation.lon], { radius: (radiusKm || 30) * 1000, color: c, weight: 1.5, dashArray: "6 5", fillColor: c, fillOpacity: 0.06, interactive: false }).addTo(g);
      const mk = L.circleMarker([x.escalation.lat, x.escalation.lon], { radius: 7, color: "#fff", weight: 2, fillColor: c, fillOpacity: 1 }).addTo(g);
      mk.bindTooltip(text(`${x.escalation.level.toUpperCase()} · ${x.escalation.headline || x.escalation.place || ""}`), { direction: "top" });
    }
    // Field incident reports: a diamond at the place reported, red when people were killed, injured or kidnapped.
    for (const r of reports || []) {
      const hurt = !!(r.killed || r.injured || r.kidnapped);
      const icon = L.divIcon({ className: "duty-report-icon", html: `<span style="background:${hurt ? "#d1352b" : "#b3690b"}"></span>`, iconSize: [16, 16], iconAnchor: [8, 8] });
      const toll = [r.killed ? `${r.killed} killed` : "", r.injured ? `${r.injured} injured` : "", r.kidnapped ? `${r.kidnapped} kidnapped` : ""].filter(Boolean).join(", ");
      L.marker([r.lat, r.lon], { icon }).addTo(g).bindTooltip(text(`Field report ${hhmm(r.occurred_at)} — ${r.coded ? `${r.coded.operation}: ${r.coded.tactic}` : r.tactic_code}${toll ? ` (${toll})` : ""} · ${r.reporter}${r.details ? ` · ${r.details}` : ""}`), { direction: "top" });
    }
    // Where people in SOS or asking for help have moved since: a line through every position they sent.
    for (const [id, pts] of Object.entries(trails || {})) {
      const s = staff.find((x) => String(x.id) === id);
      if (!s || pts.length < 2) continue;
      L.polyline(pts.map((p) => [p.lat, p.lon] as [number, number]), { color: STATUS_COLOR[s.status], weight: 3, opacity: 0.85, dashArray: "6 6" }).addTo(g);
      for (const p of pts.slice(0, -1)) {
        L.circleMarker([p.lat, p.lon], { radius: 3, color: STATUS_COLOR[s.status], weight: 1, fillOpacity: 0.9 }).addTo(g).bindTooltip(text(`${s.name} · ${hhmm(p.at)}`), { direction: "top" });
      }
    }
    const order = ["ok", "awaiting", "overdue", "missed", "help", "sos"];
    for (const s of staff.filter((x) => x.lat != null && x.lon != null && x.active).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))) {
      const ll = L.latLng(s.lat!, s.lon!);
      pts.push(ll);
      if (s.status === "sos" || s.status === "help") L.circleMarker(ll, { radius: 22, color: STATUS_COLOR[s.status], weight: 2, fill: false, className: "duty-pulse", interactive: false }).addTo(g);
      const mk = L.circleMarker(ll, {
        radius: s.id === selected ? 11 : 8, color: s.id === selected ? "#131722" : "#ffffff", weight: s.id === selected ? 3 : 2, fillColor: STATUS_COLOR[s.status], fillOpacity: 1,
      }).addTo(g);
      mk.bindTooltip(text(`${s.name} — ${STATUS_LABEL[s.status]} · ${ago(s.lastSentAt)}${s.channel ? " · " + s.channel : ""}`), { direction: "top", offset: [0, -8] });
      mk.on("click", () => onSelect(s.id));
    }
    if (!fitted.current && pts.length) {
      m.fitBounds(L.latLngBounds(pts).pad(0.3), { maxZoom: 8 });
      fitted.current = true;
    }
  }, [staff, selected, onSelect, exposures, radiusKm, trails, reports]);

  useEffect(() => {
    const s = staff.find((x) => x.id === selected);
    if (s?.lat != null && map.current) map.current.panTo([s.lat, s.lon!]);
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} style={{ position: "absolute", inset: 0 }} role="application" aria-label="Map of staff positions" />;
}

function text(s: string): HTMLElement {
  const d = document.createElement("div");
  d.textContent = s;
  return d;
}
