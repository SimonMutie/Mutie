import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from "maplibre-gl";
import { Popup as GlPopup } from "maplibre-gl";
import { CircleMarker, Tooltip } from "react-leaflet";
import { duty, STATUS_COLOR, STATUS_LABEL, ago, type DutyOrg, type DutyOverview, type DutyStaff } from "./dutyApi";

/**
 * Duty of Care staff on the Live OSINT maps (both the globe and the flat map): each person's last known position,
 * coloured by status (safe, overdue, missed check-in, help, SOS — SOS and help pulse), next to the escalation
 * markers. Off by default, because staff positions are sensitive and Live OSINT is often on a shared screen; the
 * choice is remembered in this browser. A Lens admin sees the staff of every organisation; a client login its own.
 */

export interface StaffPoint extends DutyStaff { org: string }

const KEY = "lens.dutyStaffLayer";
export function useDutyStaffToggle(allowed: boolean): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState<boolean>(() => {
    try { return allowed && localStorage.getItem(KEY) === "1"; } catch { return false; }
  });
  return [on && allowed, (v: boolean) => { setOn(v); try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* storage unavailable */ } }];
}

export function useDutyStaff(on: boolean): { staff: StaffPoint[]; connected: boolean } {
  const [staff, setStaff] = useState<StaffPoint[]>([]);
  const [connected, setConnected] = useState(true);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = async () => {
      try {
        const { orgs } = await duty<{ orgs: DutyOrg[] }>("/ops/orgs");
        const all = await Promise.all(orgs.slice(0, 12).map((o) =>
          duty<DutyOverview>(`/ops/overview?org=${o.id}`).then((r) => r.staff.map((s) => ({ ...s, org: o.name }))).catch(() => [] as StaffPoint[])));
        if (live) { setStaff(all.flat().filter((s) => s.active && s.lat != null && s.lon != null)); setConnected(true); }
      } catch {
        if (live) { setStaff([]); setConnected(false); }
      }
    };
    void load();
    const t = window.setInterval(load, 15_000);
    return () => { live = false; window.clearInterval(t); };
  }, [on]);
  return { staff: on ? staff : [], connected };
}

const summary = (s: StaffPoint) => `${STATUS_LABEL[s.status]} · ${ago(s.lastSentAt)}${s.channel ? ` · via ${s.channel}` : ""} · ${s.org}`;
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function FlatDutyStaff({ staff }: { staff: StaffPoint[] }) {
  return (
    <>
      {staff.map((s) => (
        <CircleMarker key={`duty-${s.org}-${s.id}`} center={[s.lat!, s.lon!]} radius={s.status === "sos" || s.status === "help" ? 9 : 7}
          className={s.status === "sos" || s.status === "help" ? "lens-duty-alarm" : undefined}
          pathOptions={{ color: "#ffffff", weight: 2, fillColor: STATUS_COLOR[s.status], fillOpacity: 1 }}>
          <Tooltip direction="top" offset={[0, -8]}>
            <b>{s.name}</b> — {summary(s)}
          </Tooltip>
        </CircleMarker>
      ))}
    </>
  );
}

export function GlobeDutyStaff({ map, staff }: { map: MapLibreMap | null; staff: StaffPoint[] }) {
  const popup = useRef<GlPopup | null>(null);
  const byKey = useRef<Record<string, StaffPoint>>({});
  byKey.current = Object.fromEntries(staff.map((s) => [`${s.org}-${s.id}`, s]));
  const data = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: staff.map((s) => ({
      type: "Feature" as const,
      properties: { key: `${s.org}-${s.id}`, name: s.name, color: STATUS_COLOR[s.status], alarm: s.status === "sos" || s.status === "help" ? 1 : 0 },
      geometry: { type: "Point" as const, coordinates: [s.lon!, s.lat!] },
    })),
  }), [staff]);

  useEffect(() => {
    if (!map) return;
    const draw = () => {
      if (!map.getSource("lens-duty-staff")) {
        map.addSource("lens-duty-staff", { type: "geojson", data: data as never });
        map.addLayer({ id: "lens-duty-staff-ring", type: "circle", source: "lens-duty-staff", filter: ["==", ["get", "alarm"], 1], paint: { "circle-radius": 20, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": ["get", "color"], "circle-stroke-width": 2 } });
        map.addLayer({ id: "lens-duty-staff-dot", type: "circle", source: "lens-duty-staff", paint: { "circle-radius": 7, "circle-color": ["get", "color"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
        map.addLayer({
          id: "lens-duty-staff-label", type: "symbol", source: "lens-duty-staff",
          layout: { "text-field": ["get", "name"], "text-size": 11, "text-offset": [0, 1.3], "text-anchor": "top", "text-font": ["Noto Sans Bold", "Open Sans Bold"] },
          paint: { "text-color": "#ffffff", "text-halo-color": "#05080f", "text-halo-width": 1.5 },
        });
        map.on("click", "lens-duty-staff-dot", (e: MapLayerMouseEvent) => {
          const s = byKey.current[e.features?.[0]?.properties?.key as string];
          if (!s) return;
          popup.current?.remove();
          popup.current = new GlPopup({ closeButton: true, offset: 12 }).setLngLat([s.lon!, s.lat!]).setHTML(`<b>${esc(s.name)}</b><br/>${esc(summary(s))}`).addTo(map);
        });
        map.on("mouseenter", "lens-duty-staff-dot", () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", "lens-duty-staff-dot", () => (map.getCanvas().style.cursor = ""));
      } else {
        (map.getSource("lens-duty-staff") as GeoJSONSource).setData(data as never);
      }
    };
    if (map.isStyleLoaded()) draw();
    else map.once("idle", draw);
  }, [map, data]);

  // SOS and help rings pulse.
  const anyAlarm = data.features.some((f) => f.properties.alarm);
  useEffect(() => {
    if (!map || !anyAlarm) return;
    let raf = 0;
    const tick = (t: number) => {
      const k = (t % 1400) / 1400;
      if (map.getLayer("lens-duty-staff-ring")) {
        map.setPaintProperty("lens-duty-staff-ring", "circle-radius", 12 + 16 * k);
        map.setPaintProperty("lens-duty-staff-ring", "circle-stroke-opacity", 1 - k);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [map, anyAlarm]);
  return null;
}
