import { useEffect, useMemo, useRef, useState } from "react";
import { spreadOverlaps } from "../spreadPins";
import L from "leaflet";
import { GeoJSON } from "react-leaflet";
import { Popup, type GeoJSONSource, type Map as MapLibreMap, type ExpressionSpecification, type MapLayerMouseEvent } from "maplibre-gl";
import { api, type RiskPicture } from "../api";
import { firstDataLayer } from "./globeExtras";
import { FloatingPanel } from "./FloatingPanel";
import { pinSvg } from "./actorTheme";
import { CATEGORY_BY_CODE, asCategory, type CategoryCode } from "../categories";
import { glyphPath, type IconGlyph } from "./IncidentsMap";
import { viewerIsAdmin } from "../viewer";
import { PINS_CHANGED, dropPin, openPinEditor } from "./SituationEditor";

/**
 * The risk picture on the Live OSINT front map, drawn the way the daily digests draw it: every state or province with
 * incidents in the past 7 days shaded by how many, red hatching where the Lens flagged an escalation, the week's
 * and incidents coloured by actor group (each group can be hidden from the legend).
 */

/** Incidents per area: pale amber to deep red, by share of the busiest area. */
export const AREA_RAMP = ["#fde68a", "#fbbf24", "#f97316", "#dc2626", "#7f1d1d"];

export function useRiskPicture(on: boolean) {
  const [data, setData] = useState<RiskPicture | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = () => api.getRiskPicture().then((d) => live && setData(d)).catch(() => {});
    load();
    const t = window.setInterval(load, 5 * 60_000);
    // A pin moved, corrected or deleted: drawn again at once.
    window.addEventListener(PINS_CHANGED, load);
    return () => {
      live = false;
      window.clearInterval(t);
      window.removeEventListener(PINS_CHANGED, load);
    };
  }, [on]);
  return on ? data : null;
}

type Spot = { lat: number; lng: number };
/** No pin drawn on top of another (spreadPins.ts): pins at one spot are drawn a little apart. */
function spreadFeatures<F extends { geometry: { coordinates: unknown }; properties: Record<string, unknown> }>(features: F[]): F[] {
  return spreadOverlaps(
    features,
    (f) => {
      const [lng, lat] = f.geometry.coordinates as [number, number];
      return { lat, lng, id: String(f.properties.ref ?? `${f.properties.day ?? ""}|${f.properties.place ?? ""}|${String(f.properties.details ?? "").slice(0, 40)}`) };
    },
    (f, lat, lng) => ({ ...f, geometry: { ...f.geometry, coordinates: [lng, lat] } })
  );
}
/** Not under a live escalation triangle (within 5 km): the triangle stands alone until it becomes this pin. */
const clear = (avoid: Spot[]) => (f: { geometry: { coordinates: unknown } }) => {
  const [lon, lat] = f.geometry.coordinates as [number, number];
  return !avoid.some((t) => Math.hypot((t.lat - lat) * 110.6, (t.lng - lon) * 111.3 * Math.cos((lat * Math.PI) / 180)) <= 5);
};

const rampFor = (share: number) => AREA_RAMP[Math.min(AREA_RAMP.length - 1, Math.floor(share * AREA_RAMP.length))];
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function areaHtml(p: Record<string, unknown>) {
  return `<div style="font:12px/1.4 system-ui;max-width:260px"><b>${esc(p.name)}</b> · ${esc(p.country)}<br>${p.count} incident(s) in 7 days${Number(p.deaths) ? `, ${p.deaths} killed` : ""} · <b>${esc(p.level)}</b> risk${p.groups ? `<br><span style="opacity:.75">${esc(p.groups)}</span>` : ""}${p.escalated ? `<br><span style="color:#dc2626;font-weight:700">Escalation flagged:</span> ${esc(p.escalation)}` : ""}</div>`;
}
const fmtDay = (d: unknown) => {
  const t = Date.parse(`${String(d ?? "").slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
};
function incidentHtml(p: Record<string, unknown>, withLink = false) {
  const link = p.url ? `<br><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" style="color:#60a5fa">Source${(() => { try { return ` (${new URL(String(p.url)).hostname.replace(/^www\./, "")})`; } catch { return ""; } })()} ↗</a>` : "";
  // Other sources of the same incident (folded into this pin on the server) and where they disagree.
  let also: string[] = [];
  try {
    also = (typeof p.also === "string" ? JSON.parse(p.also) : p.also) ?? [];
  } catch {
    also = [];
  }
  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  const alsoHtml = also.length
    ? `<br><span style="opacity:.75">Also reported by: ${withLink ? also.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" style="color:#60a5fa">${esc(host(u))}</a>`).join(", ") : esc(also.map(host).join(", "))}</span>`
    : "";
  const differs = p.differs ? `<br><span style="color:#f59e0b">${esc(p.differs)}</span>` : "";
  return `<div style="font:12px/1.4 system-ui;max-width:280px"><b style="color:${esc(p.color)}">${esc(p.group)}</b>${p.actorName ? ` (${esc(p.actorName)})` : ""} · ${esc(p.tactic)}<br><b>${esc(p.place)}</b>, ${esc(p.country)} · ${esc(fmtDay(p.day))}${Number(p.deaths) ? ` · ${p.deaths} killed` : ""}<br><span style="opacity:.8">${esc(p.details)}</span>${differs}${withLink ? link : p.url ? `<br><span style="opacity:.6">Click for the source</span>` : ""}${alsoHtml}</div>`;
}

/* ── Pins: the incident database's markers ───────────────────────────────── */

/** The legend's shape for each actor group (the pins on the map take theirs per incident). */
const GROUP_SHAPE: Record<string, IconGlyph> = {
  "Non-State Armed Group (NSAG)": "aog",
  "Security Forces": "security",
  Criminal: "criminal",
  Tribal: "intercommunal",
  Militia: "militia",
  Other: "other",
};
/** A pin's look from its master category (categories.ts): the category's colour and symbol. Pins without a category
 *  keep their actor group's. */
type RiskFeature = RiskPicture["incidents"]["features"][number];
function styled(f: RiskFeature): RiskFeature {
  const cat = asCategory(String(f.properties.category ?? ""));
  if (!cat) return f;
  const c = CATEGORY_BY_CODE[cat];
  return { ...f, properties: { ...f.properties, color: c.color, shape: c.glyph, group: c.label } };
}
/** What the legend's toggles hide: the category's label (or the actor group's, for pins without one). */
const groupOf = (f: RiskFeature) => String(f.properties.group);

const pinId = (shape: string, color: string) => `lens-pin-${shape}-${color.replace("#", "")}`;
function pinImage(shape: string, color: string): Promise<HTMLImageElement> {
  const img = new Image(48, 64);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pinSvg(color, 48, { glyphD: glyphPath(shape as IconGlyph) }))}`;
  return img.decode().then(() => img);
}
const pinIcons = new Map<string, L.DivIcon>();
function pinIcon(shape: string, color: string, big: boolean): L.DivIcon {
  const key = `${shape}${color}${big}`;
  let icon = pinIcons.get(key);
  if (!icon) {
    const w = big ? 14 : 11;
    const h = Math.round(w * (32 / 24));
    icon = L.divIcon({ html: pinSvg(color, w, { glyphD: glyphPath(shape as IconGlyph) }), className: "incident-marker-icon", iconSize: [w, h], iconAnchor: [w / 2, h - 1], tooltipAnchor: [0, -h + 2] });
    pinIcons.set(key, icon);
  }
  return icon;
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

const SOURCES = ["lens-risk-areas", "lens-risk-incidents"] as const;
const LAYERS = ["lens-risk-fill", "lens-risk-hatch", "lens-risk-outline", "lens-risk-esc-line", "lens-risk-inc"];

/* ── Globe (MapLibre) ─────────────────────────────────────────────────────── */

export function GlobeRiskLayers({ map, data, hiddenGroups, avoid = [] }: { map: MapLibreMap | null; data: RiskPicture | null; hiddenGroups: string[]; avoid?: Spot[] }) {
  const shaded = useMemo(() => {
    if (!data) return null;
    return {
      areas: { ...data.areas, features: data.areas.features.map((f) => ({ ...f, properties: { ...f.properties, fill: rampFor(Number(f.properties.share) || 0) } })) },
      incidents: { ...data.incidents, features: spreadFeatures(data.incidents.features.map(styled).filter((f) => !hiddenGroups.includes(groupOf(f))).filter(clear(avoid))).map((f) => ({ ...f, properties: { ...f.properties, pin: pinId(String(f.properties.shape ?? "other"), String(f.properties.color)) } })) },
    };
  }, [data, hiddenGroups, avoid]);
  const [pinsReady, setPinsReady] = useState(0);
  const shadedRef = useRef(shaded);
  shadedRef.current = shaded;
  // The pin images, made once per shape and colour present.
  useEffect(() => {
    if (!map || !data) return;
    const want = new Map(data.incidents.features.map(styled).map((f) => [pinId(String(f.properties.shape ?? "other"), String(f.properties.color)), f.properties]));
    let added = 0;
    Promise.all(
      [...want].filter(([id]) => !map.hasImage(id)).map(async ([id, p]) => {
        const img = await pinImage(String(p.shape ?? "other"), String(p.color));
        if (!map.hasImage(id)) {
          map.addImage(id, img, { pixelRatio: 2 });
          added++;
        }
      })
    )
      .then(() => added && setPinsReady((n) => n + 1))
      .catch(() => {});
  }, [map, data]);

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
      // The incident database's own pins (actorTheme.ts): a teardrop in the actor's colour with its category's symbol.
      map.addLayer(
        {
          id: "lens-risk-inc",
          type: "symbol",
          source: "lens-risk-incidents",
          layout: {
            "icon-image": ["get", "pin"],
            "icon-anchor": "bottom",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-size": ["interpolate", ["linear"], ["zoom"], 2, ["+", 0.36, ["min", ["/", ["get", "deaths"], 60], 0.14]], 6, ["+", 0.5, ["min", ["/", ["get", "deaths"], 40], 0.2]], 10, 0.75],
            "symbol-sort-key": ["-", 0, ["get", "deaths"]],
          },
          paint: { "icon-opacity": ["interpolate", ["linear"], ["get", "age"], 0, 1, 7, 0.6] },
        },
        before
      );
      const popup = new Popup({ closeButton: false, closeOnClick: false, maxWidth: "340px" });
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
      // Incidents take the hover before the area beneath them.
      let onTop = false;
      map.on("mousemove", "lens-risk-inc", (e) => { onTop = true; hover(incidentHtml)(e); });
      map.on("mouseleave", "lens-risk-inc", () => { onTop = false; leave(); });
      // A click keeps the card open, with the link to the source; an admin also gets the editor (SituationEditor.tsx).
      map.on("click", "lens-risk-inc", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        popup.remove();
        new Popup({ closeButton: true, maxWidth: "300px" }).setLngLat(e.lngLat).setHTML(incidentHtml(f.properties as Record<string, unknown>, true)).addTo(map);
        const p = f.properties as Record<string, unknown>;
        if (viewerIsAdmin() && p.ref) openPinEditor({ ref: String(p.ref), title: `${p.tactic ?? ""} · ${p.place ?? ""}`, summary: (p.details as string) ?? null, date: (p.day as string) ?? null });
      });
      // Admins drag a pin to where it happened: press, drag, release, confirm.
      let drag: { ref: string; title: string; x: number; y: number; to: [number, number]; moved: boolean } | null = null;
      map.on("mousedown", "lens-risk-inc", (e) => {
        if (!viewerIsAdmin() || e.originalEvent.button !== 0) return;
        const p = e.features?.[0]?.properties as Record<string, unknown> | undefined;
        if (!p?.ref) return;
        e.preventDefault();
        drag = { ref: String(p.ref), title: `${p.tactic ?? ""} · ${p.place ?? ""}`, x: e.point.x, y: e.point.y, to: [e.lngLat.lng, e.lngLat.lat], moved: false };
      });
      map.on("mousemove", (e) => {
        if (!drag) return;
        if (!drag.moved && Math.hypot(e.point.x - drag.x, e.point.y - drag.y) < 6) return;
        if (!drag.moved) {
          drag.moved = true;
          popup.remove();
          map.getCanvas().style.cursor = "grabbing";
        }
        drag.to = [e.lngLat.lng, e.lngLat.lat];
        const d = drag;
        const cur = shadedRef.current;
        if (cur)
          (map.getSource("lens-risk-incidents") as GeoJSONSource | undefined)?.setData({
            ...cur.incidents,
            features: cur.incidents.features.map((f) => ((f.properties as Record<string, unknown>).ref === d.ref ? { ...f, geometry: { type: "Point", coordinates: d.to } } : f)),
          } as never);
      });
      map.on("mouseup", () => {
        if (!drag) return;
        const d = drag;
        drag = null;
        if (!d.moved) return;
        map.getCanvas().style.cursor = "";
        void dropPin(d.ref, d.title, d.to[1], d.to[0]).then((ok) => {
          const cur = shadedRef.current;
          if (!ok && cur) (map.getSource("lens-risk-incidents") as GeoJSONSource | undefined)?.setData(cur.incidents as never);
        });
      });
      map.on("mousemove", "lens-risk-fill", (e) => { if (onTop || map.queryRenderedFeatures(e.point, { layers: ["lens-risk-inc"] }).length) return; hover(areaHtml)(e); });
      map.on("mouseleave", "lens-risk-fill", leave);
    }
    const on = !!shaded;
    for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    if (!shaded) return;
    (map.getSource("lens-risk-areas") as GeoJSONSource).setData(shaded.areas as never);
    (map.getSource("lens-risk-incidents") as GeoJSONSource).setData(shaded.incidents as never);
  }, [map, shaded, pinsReady]);
  return null;
}

/* ── Flat (Leaflet) ───────────────────────────────────────────────────────── */

export function FlatRiskLayers({ data, hiddenGroups, avoid = [] }: { data: RiskPicture | null; hiddenGroups: string[]; avoid?: Spot[] }) {
  if (!data) return null;
  const key = `${data.fetchedAt}:${hiddenGroups.join(",")}:${avoid.map((a) => `${a.lat},${a.lng}`).join(";")}`;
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
      <GeoJSON
        key={`i:${key}`}
        data={{ ...data.incidents, features: spreadFeatures(data.incidents.features.map(styled).filter((f) => !hiddenGroups.includes(groupOf(f))).filter(clear(avoid))) } as never}
        pointToLayer={(f, latlng) => {
          const p = f.properties as Record<string, unknown>;
          // Admins drag a pin to where it happened (SituationEditor.tsx).
          const editable = viewerIsAdmin() && !!p.ref;
          const m = L.marker(latlng, { icon: pinIcon(String(p.shape ?? "other"), String(p.color), Number(p.deaths) >= 10), opacity: Number(p.age) > 3 ? 0.7 : 1, keyboard: false, draggable: editable });
          if (editable)
            m.on("dragend", () => {
              const ll = m.getLatLng();
              void dropPin(String(p.ref), `${p.tactic ?? ""} · ${p.place ?? ""}`, ll.lat, ll.lng).then((ok) => {
                if (!ok) m.setLatLng(latlng);
              });
            });
          return m;
        }}
        onEachFeature={(f, layer) => {
          const p = f.properties as Record<string, unknown>;
          layer.bindTooltip(incidentHtml(p));
          layer.bindPopup(incidentHtml(p, true), { maxWidth: 300 });
          if (viewerIsAdmin() && p.ref)
            layer.on("click", () => openPinEditor({ ref: String(p.ref), title: `${p.tactic ?? ""} · ${p.place ?? ""}`, summary: (p.details as string) ?? null, date: (p.day as string) ?? null }));
        }}
      />
    </>
  );
}

/* ── Legend ────────────────────────────────────────────────────────────────── */

export function RiskLegend({ data, hiddenGroups, onToggleGroup }: { data: RiskPicture; hiddenGroups: string[]; onToggleGroup: (g: string) => void }) {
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
            <div style={head}>INCIDENTS BY CATEGORY</div>
            {(data.categories?.length ? data.categories.map((c) => ({ key: CATEGORY_BY_CODE[c.code as CategoryCode]?.label ?? c.label, color: CATEGORY_BY_CODE[c.code as CategoryCode]?.color ?? "#64748b", glyph: (CATEGORY_BY_CODE[c.code as CategoryCode]?.glyph ?? "other") as IconGlyph, count: c.count })) : data.groups.map((g) => ({ key: g.group, color: g.color, glyph: GROUP_SHAPE[g.group] ?? "other", count: g.count }))).map((g) => {
              const off = hiddenGroups.includes(g.key);
              return (
                <button key={g.key} onClick={() => onToggleGroup(g.key)} title={off ? "Show" : "Hide"} style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", background: "none", border: "none", color: "inherit", padding: "2px 0", cursor: "pointer", opacity: off ? 0.4 : 1, fontFamily: "inherit", fontSize: 11 }}>
                  <span style={{ width: 14, display: "inline-flex", justifyContent: "center" }} dangerouslySetInnerHTML={{ __html: pinSvg(g.color, 12, { glyphD: glyphPath(g.glyph) }) }} />
                  <span style={{ flex: 1, textAlign: "left", textDecoration: off ? "line-through" : "none" }}>{g.key}</span>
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
            <div style={{ marginTop: 7, opacity: 0.6, fontSize: 10.5, lineHeight: 1.35 }}>{data.basis}</div>
          </div>
        )}
      </div>
    </FloatingPanel>
  );
}
