import { useEffect, useMemo, useRef } from "react";
import { viewerIsAdmin } from "../viewer";
import { dropPin, openPinEditor } from "../components/SituationEditor";
import L, { type Map as LeafletMap } from "leaflet";
import { Popup as GlPopup, type GeoJSONSource, type Map as MapLibreMap, type MapLayerMouseEvent } from "maplibre-gl";
import type { IncidentHistoryPoint } from "../api";
import { UNDER } from "../components/globeExtras";
import { inPeriod, useIncidentHistory, usePeriod, useStrategic } from "./store";
import { CATEGORIES, CATEGORY_BY_CODE, asCategory, categoryGlyph, categoryPinSvg, type CategoryCode } from "../categories";

/**
 * Incident circles: the Lens's escalation incidents since January 2025 (active or not), grouped into circles that
 * grow with the number of incidents and split apart as you zoom in. Terrorist attacks are grey, hybrid warfare
 * (sabotage, jamming, cyberattacks, influence operations, drone incursions, cable damage) green, other conflict
 * incidents light. The timeline narrows them to a period.
 */

export const CIRCLE_STYLE = {
  other: { label: "Conflict incidents", fill: "#e3ecf7", stroke: "#ffffff", opacity: 0.5 },
  terror: { label: "Terrorist attacks", fill: "#6f7884", stroke: "#e3ecf7", opacity: 0.85 },
  hybrid: { label: "Hybrid warfare", fill: "#3ddc84", stroke: "#b8f5d0", opacity: 0.55 },
} as const;
type Kind = keyof typeof CIRCLE_STYLE;
export const KINDS: Kind[] = ["other", "hybrid", "terror"];
/** Terrorism first, then hybrid warfare, then other conflict incidents. */
export const kindOf = (p: IncidentHistoryPoint): Kind => (p.terror ? "terror" : p.hybrid ? "hybrid" : "other");
export const HYBRID_LABEL: Record<NonNullable<IncidentHistoryPoint["hybrid"]>, string> = {
  sabotage: "Sabotage",
  jamming: "GPS jamming or spoofing",
  cyber: "Cyberattack",
  influence: "Influence or disinformation operation",
  drones: "Drone incursion",
  cables: "Subsea cable damage",
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const LEVEL: Record<IncidentHistoryPoint["level"], string> = { watch: "Watch", elevated: "Elevated", critical: "Critical" };
function popupHtml(p: IncidentHistoryPoint): string {
  const where = [p.place, p.country].filter(Boolean).join(", ");
  const fromFeed = p.id.startsWith("hybrid:");
  const facts = [p.date, fromFeed ? null : LEVEL[p.level], p.terror ? "Terrorist attack" : null, p.hybrid ? `Hybrid warfare: ${HYBRID_LABEL[p.hybrid].toLowerCase()}` : null, p.deaths ? `up to ${p.deaths} killed` : null].filter(Boolean).join(" · ");
  const src = p.link ? `<div style="margin-top:5px;font-size:11px"><a href="${esc(p.link)}" target="_blank" rel="noreferrer">${esc(p.source || "Source")}</a></div>` : "";
  return `<div style="max-width:300px;font-size:12.5px;line-height:1.45"><div style="font-weight:800;margin-bottom:4px">${esc(p.headline)}</div>${where ? `<div>${esc(where)}</div>` : ""}<div style="margin-top:4px;opacity:.8">${esc(facts)}</div>${src}</div>`;
}

/** The incidents in the period, split by kind. */
function useShown(): { items: IncidentHistoryPoint[]; byId: Map<string, IncidentHistoryPoint> } | null {
  const { circles: on } = useStrategic();
  const all = useIncidentHistory(on);
  const period = usePeriod();
  return useMemo(() => {
    if (!on || !all) return null;
    const items = all.filter((p) => inPeriod(period, p.date));
    return { items, byId: new Map(items.map((p) => [p.id, p])) };
  }, [on, all, period]);
}

const radiusFor = (n: number) => (n <= 1 ? 6 : Math.min(48, 7 + Math.sqrt(n) * 4.2));

/* ── Flat map: incidents grouped on a 56-pixel grid, regrouped as the map moves ─────────────────────────────── */

export function useFlatIncidentCircles(map: LeafletMap | null) {
  const shown = useShown();
  useEffect(() => {
    if (!map || !shown) return;
    if (!map.getPane("lens-incident-circles")) map.createPane("lens-incident-circles").style.zIndex = "420";
    const group = L.layerGroup().addTo(map);
    // Each category's incidents grouped on a 48-pixel grid: one teardrop pin per group (categories.ts), with the number
    // of incidents beside it when there is more than one. Never a circle.
    const draw = () => {
      group.clearLayers();
      const cell = 48;
      const size = map.getSize();
      const cells = new Map<string, { n: number; x: number; y: number; lat: number; lng: number; one: IncidentHistoryPoint; cat: CategoryCode }>();
      for (const p of shown.items) {
        const cat = asCategory(p.category ?? null);
        if (!cat) continue;
        const pt = map.latLngToContainerPoint([p.lat, p.lon]);
        if (pt.x < -cell || pt.y < -cell || pt.x > size.x + cell || pt.y > size.y + cell) continue;
        const key = `${cat}:${Math.floor(pt.x / cell)}:${Math.floor(pt.y / cell)}`;
        const c = cells.get(key);
        if (c) {
          c.n++;
          c.x += pt.x;
          c.y += pt.y;
        } else cells.set(key, { n: 1, x: pt.x, y: pt.y, lat: p.lat, lng: p.lon, one: p, cat });
      }
      for (const c of cells.values()) {
        const ll = c.n === 1 ? L.latLng(c.lat, c.lng) : map.containerPointToLatLng([c.x / c.n, c.y / c.n]);
        const w = c.n === 1 ? 12 : 15;
        const h = Math.round(w * (32 / 24));
        const badge = c.n > 1 ? `<span style="position:absolute;left:${w - 2}px;top:-2px;background:#0b1220;color:#fff;font:700 9.5px/1 system-ui;padding:2px 3px;border-radius:3px;border:1px solid ${CATEGORY_BY_CODE[c.cat].color}">${c.n}</span>` : "";
        const html = `<div style="position:relative;width:${w}px;height:${h}px">${categoryPinSvg(c.cat, w, categoryGlyph(c.cat))}${badge}</div>`;
        const editable = c.n === 1 && viewerIsAdmin() && !c.one.id.startsWith("hybrid:");
        const m = L.marker(ll, { pane: "lens-incident-circles", icon: L.divIcon({ className: "", html, iconSize: [w, h], iconAnchor: [w / 2, h - 1] }), draggable: editable });
        if (c.n === 1) m.bindPopup(popupHtml(c.one), { maxWidth: 320 });
        if (editable) {
          // Admins drag the pin to where it happened, or click it to edit or delete (components/SituationEditor.tsx).
          const one = c.one;
          m.on("click", () => openPinEditor({ ref: `inc:${one.id}`, title: one.headline, summary: one.headline, date: one.date }));
          m.on("dragend", () => {
            const to = m.getLatLng();
            void dropPin(`inc:${one.id}`, one.headline, to.lat, to.lng).then((ok) => (ok ? undefined : m.setLatLng(ll)));
          });
        }
        else m.on("click", () => map.setView(ll, Math.min(map.getZoom() + 2, 12)));
        m.bindTooltip(c.n === 1 ? esc(c.one.headline) : `${c.n} ${CATEGORY_BY_CODE[c.cat].label} incidents`, { direction: "top" });
        group.addLayer(m);
      }
    };
    draw();
    map.on("zoomend moveend", draw);
    return () => {
      map.off("zoomend moveend", draw);
      group.remove();
    };
  }, [map, shown]);
}

/* ── Globe: MapLibre's own clustering, one source per kind ───────────────────────────────────────────────────── */

/** Above the country status shading, beneath every other Lens data layer (so markers stay clickable). */
function beforeCircles(map: MapLibreMap) {
  // Beneath the country status trend arrows, when they are there.
  if (map.getLayer("lens-strat-cs-arrow")) return "lens-strat-cs-arrow";
  return (map.getStyle().layers ?? []).find((l) => l.id.startsWith("lens-") && !UNDER.some((p) => l.id.startsWith(p)) && !l.id.startsWith("lens-strat-"))?.id;
}

export function GlobeIncidentCircles({ map }: { map: MapLibreMap | null }) {
  const shown = useShown();
  const byId = useRef<Map<string, IncidentHistoryPoint>>(new Map());
  byId.current = shown?.byId ?? new Map();
  const popup = useRef<GlPopup | null>(null);
  useEffect(() => {
    if (!map) return;
    const apply = () => {
      for (const cat of CATEGORIES.map((c) => c.code)) {
        const id = `lens-strat-ic-${cat}`;
        const data: GeoJSON.FeatureCollection = {
          type: "FeatureCollection",
          features: (shown?.items ?? []).filter((p) => asCategory(p.category ?? null) === cat).map((p) => ({ type: "Feature", properties: { id: p.id }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
        };
        const src = map.getSource(id) as GeoJSONSource | undefined;
        if (src) {
          src.setData(data);
          continue;
        }
        const before = beforeCircles(map);
        map.addSource(id, { type: "geojson", data, cluster: true, clusterRadius: 36, clusterMaxZoom: 10 });
        // The category's teardrop pin for an incident and for a group of them (the number beside it); never a circle.
        map.addLayer(
          {
            id: `${id}-c`,
            type: "symbol",
            source: id,
            layout: {
              "icon-image": `cat-pin-${cat}`,
              "icon-anchor": "bottom",
              "icon-size": ["case", ["has", "point_count"], 0.62, 0.5],
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
            },
          },
          before
        );
        map.addLayer(
          {
            id: `${id}-n`,
            type: "symbol",
            source: id,
            filter: ["has", "point_count"],
            layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 10, "text-font": ["Noto Sans Bold", "Open Sans Bold"], "text-allow-overlap": true, "text-anchor": "left", "text-offset": [0.7, -1.4] },
            paint: { "text-color": "#ffffff", "text-halo-color": "#0b1220", "text-halo-width": 1.6 },
          },
          before
        );
        map.on("click", `${id}-c`, (e: MapLayerMouseEvent) => {
          // Only the topmost circle answers, and nothing when a scenario, chokepoint or marker lies on top.
          const top = map.queryRenderedFeatures(e.point).find((x) => x.layer.type !== "symbol" || !x.layer.id.startsWith("lens-strat-ic-"));
          if (top?.layer.id !== `${id}-c`) return;
          const f = e.features?.[0];
          if (!f) return;
          const cluster = f.properties?.cluster_id;
          if (cluster != null) {
            void (map.getSource(id) as GeoJSONSource)
              .getClusterExpansionZoom(Number(cluster))
              .then((z) => map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: Math.min(z, 12) }));
            return;
          }
          const p = byId.current.get(String(f.properties?.id));
          if (!p) return;
          popup.current?.remove();
          popup.current = new GlPopup({ maxWidth: "320px" }).setLngLat([p.lon, p.lat]).setHTML(popupHtml(p)).addTo(map);
          if (viewerIsAdmin() && !p.id.startsWith("hybrid:")) openPinEditor({ ref: `inc:${p.id}`, title: p.headline, summary: p.headline, date: p.date });
        });
        map.on("mouseenter", `${id}-c`, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", `${id}-c`, () => (map.getCanvas().style.cursor = ""));
      }
    };
    if (map.isStyleLoaded()) apply();
    else map.once("idle", apply);
  }, [map, shown]);
  return null;
}
