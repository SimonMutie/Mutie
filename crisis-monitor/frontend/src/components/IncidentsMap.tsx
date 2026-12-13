import CodebookFilters from "./CodebookFilters";
import { spreadOverlaps } from "../spreadPins";
import { glyphForShape } from "../categories";
import { CATEGORY_GLYPH_PATHS } from "../categories";
import { exportAllowed, stampCanvas } from "../exportGuard";
import { roadRouteWithFallback } from "../maptilerServices";
import MapBrand from "./MapBrand";
import { Component, Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import LeafletMapControls from "./LeafletMapControls";
import { MapContainer, TileLayer, CircleMarker, Marker, Popup, Polyline, Polygon, GeoJSON as GeoJSONLayer, ZoomControl, ScaleControl, useMapEvents, useMap } from "react-leaflet";
import * as L from "leaflet";
import type { LatLngExpression } from "leaflet";
import "leaflet-draw";
import "leaflet-draw/dist/leaflet.draw.css";
import "leaflet.heat";
import shp from "shpjs";
import buffer from "@turf/buffer";
import { lineString } from "@turf/helpers";
import * as XLSX from "xlsx";
import html2canvas from "html2canvas";
import { captureElementAsGif, downloadBlob, type GifCaptureProgress } from "../gifCapture";
import "leaflet/dist/leaflet.css";
import MarkerClusterGroup from "react-leaflet-cluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { api, type ControlLayer, type IncidentFilters, type IncidentItem, type SavedRoute, type SavedShape, type ShapeSource } from "../api";
import MapDefaultsPanel from "./MapDefaultsPanel";
import { HeatmapLayer, DEFAULT_HEATMAP_STYLE, incidentHeatPoints, type HeatmapStyle } from "./HeatmapLayer";
import { HeatmapControls } from "./HeatmapControls";
import { useHiddenIncidents, HiddenIncidentsControl } from "./hiddenIncidents";

/** Local, session-only display overrides for one incident's popup — never
 *  sent to the backend or persisted anywhere, purely a presentation layer
 *  for annotating/customizing what a snip or export shows. Undefined
 *  fields fall back to the incident's own real data; only what's
 *  actually been edited is stored here. `pinned` keeps the popup open
 *  even after clicking elsewhere on the map or opening another popup —
 *  needed so several can be visible at once for a screenshot. */
export interface PopupAnnotation {
  pinned?: boolean;
  headerBg?: string;
  detailsBg?: string;
  locationOverride?: string;
  dateOverride?: string;
  categoryOverride?: string;
  detailsOverride?: string;
}

interface Props {
  /** Used as the initial dataset before the map's own category filters take
   *  over — keeps this component self-sufficient without needing the parent
   *  dashboard to change how it fetches/passes incidents. */
  incidents: IncidentItem[];
  /** Whether the Map Defaults icon (platform-wide settings for what
   *  everyone's Mapping view starts with) should show at all — platform
   *  admin only, same gating as the separate "Map Defaults" tab. */
  isAdmin?: boolean;
  /** Switches the parent IncidentsDashboard's own tab — used by the
   *  Incident Log icon below to open Search/Manual Entry/Upload/Manage,
   *  the same navigation the old top-nav dropdown used to trigger, just
   *  from an icon here instead. Undefined on any context that doesn't
   *  have a parent tab to switch (there currently isn't one, but this
   *  keeps the prop optional rather than assuming one always exists). */
  onNavigate?: (tab: "search" | "manual" | "upload" | "manage") => void;
}

// Imported for this file's own internal use, and re-exported separately so
// every existing `import { BASEMAPS } from "./IncidentsMap"` elsewhere in
// the app keeps working unchanged — a plain re-export alone wouldn't give
// this file itself a usable local binding.
import { BASEMAPS, basemapKeys, resolveBasemap, type BasemapKey } from "./mapConstants";
import { KIT_LAYERS, LiveLayersOverlay, LiveLayersPicker, useLiveLayers, useSavedLayerChoice } from "./LiveLayersKit";
import { useMapTilerKey, tileOptions } from "../mapProvider";
import { ReadOnlyControlAreas, STARTER_COUNTRIES, controlCountries, useControlMaps } from "./controlMaps";
import { Tooltip as LeafletTooltip } from "react-leaflet";
import { ACTOR_CATEGORIES, ACTOR_THEME, BY_SECTOR_CODE, OTHER_CATEGORY, classifyActor, classifyIncident, pinSvg as basePinSvg, type ActorCategory, type ActorShape } from "./actorTheme";
export { classifyActor, ACTOR_THEME, type ActorCategory, type ActorShape };
export { BASEMAPS, type BasemapKey };

const ROUTE_COLORS = [
  "#0d9488", "#2f66f0", "#b3690b", "#d1352b", "#7c3aed", "#0891b2", "#65a30d", "#db2777",
  "#ea580c", "#0369a1", "#a21caf", "#4d7c0f", "#be123c", "#0f766e", "#7e22ce", "#ca8a04",
  "#1d4ed8", "#c2410c", "#166534", "#9d174d",
]; // 20 distinct auto-assigned colors before cycling repeats — full custom colors are also always available via the color picker

/** Categorizes an incident by its Actor field into a color + distinct icon
 *  shape — e.g. "AOG" reads red, "Criminal" reads blue, "Security Forces"
 *  reads green. Pattern-matched (case-insensitive) against common real-world
 *  labels rather than requiring an exact match, since source data is rarely
 *  perfectly consistent. Order matters: first matching pattern wins. */
/** Conflict-specific icons keyed to the incident's Tactic field — an
 *  alternative to shape-by-actor-category, selectable via the map's icon
 *  mode toggle. Actor-driven color is kept either way; only the glyph swaps. */
export type TacticGlyph = "gun" | "tank" | "aircraft" | "ship" | "explosion" | "people" | "other";
export type IconGlyph = ActorShape | TacticGlyph;
export interface TacticCategory {
  label: string;
  glyph: TacticGlyph;
}
const TACTIC_CATEGORIES: { pattern: RegExp; label: string; glyph: TacticGlyph }[] = [
  { pattern: /\b(shoot\w*|gunfire|gun battle|small arms|firearm)\b/i, label: "Shooting / Armed Attack", glyph: "gun" },
  { pattern: /\b(shell\w*|artillery|mortar\w*|rocket\w*)\b/i, label: "Shelling / Artillery", glyph: "tank" },
  { pattern: /\b(air ?strike|air ?raid|drone strike|aerial bomb\w*)\b/i, label: "Airstrike", glyph: "aircraft" },
  { pattern: /\b(naval|maritime|boat attack|piracy)\b/i, label: "Naval / Maritime", glyph: "ship" },
  { pattern: /\b(ied|explos\w*|bomb\w*|blast|landmine|grenade)\b/i, label: "Explosive Device", glyph: "explosion" },
  { pattern: /\b(protest|riot\w*|demonstration|unrest)\b/i, label: "Civil Unrest", glyph: "people" },
];
const OTHER_TACTIC: TacticCategory = { label: "Other / Unspecified", glyph: "other" };

export function classifyTactic(tactic: string | null | undefined): TacticCategory {
  const value = (tactic ?? "").trim();
  if (!value) return OTHER_TACTIC;
  for (const cat of TACTIC_CATEGORIES) {
    if (cat.pattern.test(value)) return cat;
  }
  return OTHER_TACTIC;
}

/** SVG path data per glyph, in a shared 0-24 viewBox — kept as plain path
 *  data (not full elements) so color/opacity can be injected once, in one
 *  place. Visually verified by rendering before writing, not just eyeballed
 *  as coordinates — small hand-authored paths are easy to get subtly wrong. */
/** The glyph for an actor shape or tactic, for other maps that draw the same pins (riskMap.tsx). */
export function glyphPath(shape: IconGlyph): string | null {
  return shapePathD(shape);
}

function shapePathD(shape: IconGlyph): string | null {
  switch (shape) {
    case "intercommunal":
      return "M8.5 6 A1.9 1.9 0 1 1 8.49 6 Z M15.5 6 A1.9 1.9 0 1 1 15.49 6 Z M5.2 16.6 L5.2 13 Q5.2 10.9 8.5 10.9 Q11.8 10.9 11.8 13 L11.8 16.6 Z M12.2 16.6 L12.2 13 Q12.2 10.9 15.5 10.9 Q18.8 10.9 18.8 13 L18.8 16.6 Z"; // two people
    case "aog":
      return "M12 6.5 L17 15.5 L7 15.5 Z"; // triangle
    case "criminal":
      return "M12 6 L17.5 11 L12 16 L6.5 11 Z"; // diamond
    case "security":
      return "M12 5.3 L16.5 7.3 V11.5 C16.5 15 14.2 16.9 12 17.8 C9.8 16.9 7.5 15 7.5 11.5 V7.3 Z"; // shield
    case "terrorist":
      return "M12 5.3 L13.3 9.8 L18 10.8 L13.3 11.8 L12 16.3 L10.7 11.8 L6 10.8 L10.7 9.8 Z"; // burst/star
    case "militia":
      return "M12 5.3 L16.3 7.7 V12.3 L12 16.7 L7.7 12.3 V7.7 Z"; // hexagon
    case "gun":
      return "M4 10 L15 10 L15 8 L18 8 L18 12 L15 12 L9 12 L9 14 L6 17 L6 12 L4 12 Z";
    case "tank":
      return "M5 16 L19 16 L19 13 L5 13 Z M9 13 L9 10 L15 10 L15 13 Z M15 11.5 L20 11.5 L20 10.5 L15 10.5 Z";
    case "aircraft":
      return "M12 5 L14 11 L20 14 L14 13.5 L15 18 L12 16 L9 18 L10 13.5 L4 14 L10 11 Z";
    case "ship":
      return "M4 14 L20 14 L18 17 L6 17 Z M9 14 L9 10 L15 10 L15 14 Z M11 10 L11 7 L13 7 L13 10 Z";
    case "explosion":
      return "M12 4 L13.5 9 L18 7 L14.5 11 L20 12 L14.5 13 L18 17 L13.5 15 L12 20 L10.5 15 L6 17 L9.5 13 L4 12 L9.5 11 L6 7 L10.5 9 Z";
    case "people":
      return "M12 6 A2 2 0 1 1 11.99 6 Z M8 17 L8 12 Q8 10 12 10 Q16 10 16 12 L16 17 Z";
    default:
      return CATEGORY_GLYPH_PATHS[shape] ?? null; // the master categories' symbols (categories.ts), else a dot
  }
}

// Teardrop pin markers, the same as Live OSINT's (categories.ts): the category's colour with its symbol in the head
// (13 Dec 2026: no more plain white dots, so a pin reads the same on every map). In Tactic icon mode the symbol is
// the tactic's.
function pinFor(category: { color: string; shape: IconGlyph }, width: number, opacity: number, tacticGlyph: boolean): string {
  return basePinSvg(category.color, width, { glyphD: tacticGlyph ? shapePathD(category.shape) : glyphForShape(category.shape) ?? shapePathD(category.shape), opacity });
}
// The legend shows each category's pin as the map draws it.
function pinSvg(category: { color: string; shape: IconGlyph }, size: number, opacity: number): string {
  return pinFor(category, size, opacity, false);
}

/** "2026-09" -> the ISO from/to dates spanning that whole calendar month,
 *  so picking a month is just a shortcut for setting the existing from/to
 *  filter pair, not a separate filter concept of its own. */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const to = `${month}-${String(lastDay).padStart(2, "0")}`;
  return { from, to };
}

/** Quick "pick a whole month" control that sits alongside the existing
 *  from/to date inputs — selecting a month just fills them in, so Clear
 *  filters / manual date tweaks continue to work exactly as before. */
export function MonthQuickFilter({ onPick }: { onPick: (bounds: { from: string; to: string }) => void }) {
  return (
    <input
      type="month"
      value=""
      onChange={(e) => {
        if (!e.target.value) return;
        onPick(monthBounds(e.target.value));
        e.target.value = "";
      }}
      title="Jump to a whole month"
      style={{ ...dateInputStyle, flex: "0 0 auto" }}
    />
  );
}

// Only a handful of (shape × highlighted) combinations exist regardless of how
// many incidents are on screen, so icons are built once and reused rather than
// constructed fresh per marker per render.
const iconCache = new Map<string, L.DivIcon>();
export function incidentIcon(category: { color: string; shape: IconGlyph }, highlighted: boolean, showGlyph = false): L.DivIcon {
  const cacheKey = `${category.shape}-${category.color}-${highlighted}-${showGlyph}`;
  const cached = iconCache.get(cacheKey);
  if (cached) return cached;

  // Even widths and whole-pixel anchors: a pin anchored on a half pixel is drawn between pixels and looks soft.
  const w = highlighted ? 18 : 14;
  const h = Math.round(w * (32 / 24));
  const icon = L.divIcon({
    html: pinFor(category, w, 1, showGlyph),
    className: "incident-marker-icon",
    iconSize: [w, h],
    iconAnchor: [w / 2, h - 1], // the pin's tip marks the location
    popupAnchor: [0, -h + 2],
    tooltipAnchor: [0, -h + 2],
  });
  iconCache.set(cacheKey, icon);
  return icon;
}
export function totalCasualties(i: IncidentItem): number {
  return (
    (i.civilian_death_child ?? 0) +
    (i.civilian_death_female ?? 0) +
    (i.civilian_death_male ?? 0) +
    (i.civilian_death_unknown ?? 0) +
    (i.civilian_injury_female ?? 0) +
    (i.civilian_injury_male ?? 0) +
    (i.civilian_injury_unknown ?? 0)
  );
}

/** Extracted and memoized specifically to fix a real, confirmed
 *  performance problem: this Marker+Popup JSX used to be created inline
 *  inside a .map() directly in IncidentsMap's own render body. That
 *  meant every single incident's marker got recreated and reconciled by
 *  React on every render of the parent — including renders triggered by
 *  something with nothing to do with markers at all, like clicking the
 *  legend/map-types/export toggle buttons in the corner, each of which
 *  is just a plain useState flip. With potentially hundreds of incidents
 *  on screen, that reconciliation cost on every unrelated toggle click
 *  is exactly what made those toggles feel slow to respond. memo's
 *  default shallow prop comparison means a given marker now only
 *  actually re-renders when its own incident, highlighted state, or
 *  iconMode genuinely changes — not on every render of its parent. */
function FactRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 8, fontSize: 12.5, lineHeight: 1.5 }}>
      <span style={{ width: 48, flexShrink: 0, color: "#888" }}>{label}</span>
      <span style={{ flex: 1 }}>{value}</span>
    </div>
  );
}
const popupToolBtnStyle: React.CSSProperties = {
  fontSize: 10.5,
  padding: "2px 6px",
  borderRadius: 4,
  border: "1px solid #ccc",
  background: "#f5f5f5",
  cursor: "pointer",
};
const popupFieldLabelStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 2, fontSize: 10.5, color: "#555" };
const popupInputStyle: React.CSSProperties = { fontSize: 12, padding: "3px 5px", border: "1px solid #ccc", borderRadius: 3, fontFamily: "inherit" };

/** Where each incident's pin is drawn when several share a spot (spreadPins.ts): id → [lat, lng], set-apart ones only. */
export function spreadAt(rows: IncidentItem[], taken: { lat: number; lng: number }[] = []): Map<string, [number, number]> {
  const moved = spreadOverlaps(
    rows.map((r) => ({ id: r.id, lat: r.latitude ?? NaN, lng: r.longitude ?? NaN })),
    (p) => (Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null),
    (p, lat, lng) => ({ ...p, lat, lng }),
    taken
  );
  const out = new Map<string, [number, number]>();
  moved.forEach((p, i) => {
    if (p.lat !== rows[i].latitude || p.lng !== rows[i].longitude) out.set(p.id, [p.lat, p.lng]);
  });
  return out;
}

export const IncidentMarker = memo(function IncidentMarker({
  incident,
  highlighted,
  iconMode,
  annotation,
  onUpdateAnnotation,
  onHide,
  onDeleted,
  drawAt,
}: {
  /** Where to draw the pin when it is set apart from another at the same spot (spreadPins.ts); the incident's own
   *  coordinates stay as they are. */
  drawAt?: [number, number];
  incident: IncidentItem;
  highlighted: boolean;
  iconMode: "actor" | "tactic";
  annotation: PopupAnnotation | undefined;
  onUpdateAnnotation: (incidentId: string, patch: Partial<PopupAnnotation>) => void;
  /** Hide this incident from the map only (display preference — see
   *  hiddenIncidents.tsx). The button is omitted when not provided. */
  onHide?: (incidentId: string) => void;
  /** Called after the incident has been permanently deleted on the server,
   *  so the host map can drop it from its own state. The Delete button is
   *  omitted when not provided. */
  onDeleted?: (incidentId: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete() {
    const label = [incident.occurred_date, incident.city || incident.district || incident.county || incident.province].filter(Boolean).join(" — ");
    if (!window.confirm(`Permanently delete this incident${label ? ` (${label})` : ""}?\n\nThis removes it from the database, dashboards and exports for everyone, and can't be undone. Use "Hide" instead to just take it off the map.`)) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteIncident(incident.id);
      onDeleted?.(incident.id);
    } catch (err) {
      // The backend answers 404 for an incident the caller doesn't own
      // (non-admins can only delete their own uploads).
      const status = (err as { status?: number }).status;
      setDeleteError(status === 404 ? "You can only delete incidents you uploaded." : (err as Error).message || "Delete failed.");
      setDeleting(false);
    }
  }
  const actorCategory = classifyIncident(incident);
  const displayCategory = iconMode === "tactic" ? { color: actorCategory.color, shape: classifyTactic(incident.tactic).glyph } : actorCategory;
  const casualties = totalCasualties(incident);

  const realLocation = [incident.city, incident.province].filter(Boolean).join(", ") || incident.precise_location || "Unknown location";
  const realCategoryLine = [incident.sector, incident.tactic, incident.actor].filter(Boolean).join(" · ");
  const displayLocation = annotation?.locationOverride ?? realLocation;
  const displayDate = annotation?.dateOverride ?? incident.occurred_date ?? "";
  const displayCategoryLine = annotation?.categoryOverride ?? realCategoryLine;
  const typeLine = annotation?.categoryOverride ?? [incident.sector, incident.tactic].filter(Boolean).join(" · ");
  const displayDetails = annotation?.detailsOverride ?? incident.details ?? "";
  const pinned = annotation?.pinned ?? false;
  const patch = (p: Partial<PopupAnnotation>) => onUpdateAnnotation(incident.id, p);

  return (
    <Marker position={drawAt ?? [incident.latitude!, incident.longitude!]} icon={incidentIcon(displayCategory, highlighted, iconMode === "tactic")}>
      <LeafletTooltip direction="top" opacity={0.97}>
        <div style={{ width: 300, whiteSpace: "normal", fontSize: 12, lineHeight: 1.4 }}>
          <div style={{ fontWeight: 700 }}>{displayLocation}</div>
          <div style={{ color: "#666" }}>{displayDate || "Date not recorded"}</div>
          <div>
            <span style={{ color: actorCategory.color, fontWeight: 700 }}>{typeLine || actorCategory.label}</span>
            {incident.actor && <span style={{ color: "#666" }}> · {incident.actor}</span>}
          </div>
          {casualties > 0 && <div style={{ color: "#991b1b", fontWeight: 600 }}>{casualties} casualt{casualties === 1 ? "y" : "ies"}</div>}
          {displayDetails && <div style={{ marginTop: 3, color: "#333" }}>{displayDetails.length > 600 ? `${displayDetails.slice(0, 600)}…` : displayDetails}</div>}
          <div style={{ marginTop: 3, color: "#888", fontSize: 10.5 }}>Click for full details</div>
          <div style={{ marginTop: 3, color: "#999", fontSize: 10.5 }}>Click for full details</div>
        </div>
      </LeafletTooltip>
      {/* autoClose/closeOnClick off once pinned — otherwise Leaflet closes
          this the moment another popup opens or the map itself is
          clicked, which would defeat the whole point of pinning several
          open at once for a screenshot. */}
      <Popup autoClose={!pinned} closeOnClick={!pinned} minWidth={210}>
        <div style={{ fontSize: 13, minWidth: 190 }}>
          <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 4, marginBottom: 4 }}>
            <button
              onClick={() => setEditing((e) => !e)}
              title={editing ? "Done editing" : "Edit this popup"}
              style={popupToolBtnStyle}
            >
              {editing ? "✓ Done" : "✏️ Edit"}
            </button>
            <button
              onClick={() => patch({ pinned: !pinned })}
              title={pinned ? "Unpin (closes normally again)" : "Pin open (stays visible for a screenshot)"}
              style={{ ...popupToolBtnStyle, background: pinned ? "var(--signal-dim)" : popupToolBtnStyle.background, borderColor: pinned ? "var(--signal)" : popupToolBtnStyle.borderColor }}
            >
              📌 {pinned ? "Pinned" : "Pin"}
            </button>
            {onHide && (
              <button onClick={() => onHide(incident.id)} title="Hide from the map (data is kept — restore with “Show all”)" style={popupToolBtnStyle}>
                🙈 Hide
              </button>
            )}
            {onDeleted && (
              <button
                onClick={handleDelete}
                disabled={deleting}
                title="Permanently delete this incident"
                style={{ ...popupToolBtnStyle, color: "#b3261e", borderColor: "#e6b8b4", opacity: deleting ? 0.6 : 1 }}
              >
                {deleting ? "Deleting…" : "🗑 Delete"}
              </button>
            )}
          </div>
          {deleteError && <div style={{ color: "#b3261e", fontSize: 11, marginBottom: 4 }}>{deleteError}</div>}

          {editing ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={popupFieldLabelStyle}>
                Location
                <input value={displayLocation} onChange={(e) => patch({ locationOverride: e.target.value })} style={popupInputStyle} />
              </label>
              <label style={popupFieldLabelStyle}>
                Date
                <input value={displayDate} onChange={(e) => patch({ dateOverride: e.target.value })} style={popupInputStyle} />
              </label>
              <label style={popupFieldLabelStyle}>
                Category / sector / tactic / actor
                <input value={displayCategoryLine} onChange={(e) => patch({ categoryOverride: e.target.value })} style={popupInputStyle} />
              </label>
              <label style={popupFieldLabelStyle}>
                Incident details
                <textarea
                  value={displayDetails}
                  onChange={(e) => patch({ detailsOverride: e.target.value })}
                  rows={3}
                  style={{ ...popupInputStyle, resize: "vertical" }}
                />
              </label>
              <label style={popupFieldLabelStyle}>
                Header background (location, date, category)
                <input type="color" value={annotation?.headerBg ?? "#ffffff"} onChange={(e) => patch({ headerBg: e.target.value })} style={{ width: "100%", height: 24 }} />
              </label>
              <label style={popupFieldLabelStyle}>
                Incident info background
                <input type="color" value={annotation?.detailsBg ?? "#ffffff"} onChange={(e) => patch({ detailsBg: e.target.value })} style={{ width: "100%", height: 24 }} />
              </label>
              {(annotation?.locationOverride || annotation?.dateOverride || annotation?.categoryOverride || annotation?.detailsOverride || annotation?.headerBg || annotation?.detailsBg) && (
                <button
                  onClick={() =>
                    patch({ locationOverride: undefined, dateOverride: undefined, categoryOverride: undefined, detailsOverride: undefined, headerBg: undefined, detailsBg: undefined })
                  }
                  style={{ ...popupToolBtnStyle, alignSelf: "flex-start" }}
                >
                  Reset to real data
                </button>
              )}
            </div>
          ) : (
            <>
              <div style={{ background: annotation?.headerBg, padding: annotation?.headerBg ? "4px 6px" : 0, borderRadius: 4 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{displayLocation}</div>
                <FactRow label="Date" value={displayDate || "Not recorded"} />
                <FactRow label="Type" value={typeLine || "Not recorded"} />
                <FactRow label="Actor" value={<span style={{ color: actorCategory.color, fontWeight: 600 }}>{incident.actor || actorCategory.label}</span>} />
                {incident.severity && <FactRow label="Severity" value={incident.severity} />}
              </div>
              <div style={{ background: annotation?.detailsBg, padding: annotation?.detailsBg ? "4px 6px" : 0, borderRadius: 4, marginTop: 6 }}>
                {casualties > 0 && <div style={{ color: "#d1352b", marginBottom: 3 }}>{casualties} civilian casualties</div>}
                {displayDetails ? (
                  <div style={{ color: "#333", maxHeight: 140, overflowY: "auto", lineHeight: 1.45 }}>
                    <span style={{ color: "#777", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>Details</span>
                    <div>{displayDetails}</div>
                  </div>
                ) : (
                  <div style={{ color: "#888", fontSize: 12 }}>No details recorded.</div>
                )}
              </div>
            </>
          )}
        </div>
      </Popup>
    </Marker>
  );
});

// --- geometry helpers ---
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function kmPerDegLng(lat: number) {
  return 111.32 * Math.cos((lat * Math.PI) / 180);
}
function toXY(lat: number, lng: number, refLat: number) {
  return { x: lng * kmPerDegLng(refLat), y: lat * 111.32 };
}
function pointToSegmentDistKm(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  let t = lenSq === 0 ? 0 : ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby));
}
/**
 * A route prepared once for measuring many incidents against it: the same thinned segments distanceToLineKm uses,
 * projected once (not once per incident), with a bounding box so incidents far from the road are skipped at once.
 */
export function prepareLine(line: [number, number][]): { refLat: number; xy: { x: number; y: number }[]; box: [number, number, number, number] } | null {
  if (line.length === 0) return null;
  const refLat = line[Math.floor(line.length / 2)][0];
  const step = Math.max(1, Math.floor(line.length / 400));
  const xy: { x: number; y: number }[] = [];
  let [s, w, n, e] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < line.length; i += step) {
    xy.push(toXY(line[i][0], line[i][1], refLat));
  }
  for (const [la, ln] of line) {
    if (la < s) s = la;
    if (la > n) n = la;
    if (ln < w) w = ln;
    if (ln > e) e = ln;
  }
  return { refLat, xy, box: [s, w, n, e] };
}
/** Whether a point is within `km` of a prepared route. */
export function nearPreparedLine(lat: number, lng: number, pl: ReturnType<typeof prepareLine>, km: number): boolean {
  if (!pl) return false;
  const dLat = km / 111.32 + 0.01;
  const dLng = km / Math.max(1, kmPerDegLng(lat)) + 0.01;
  const [s, w, n, e] = pl.box;
  if (lat < s - dLat || lat > n + dLat || lng < w - dLng || lng > e + dLng) return false;
  const p = toXY(lat, lng, pl.refLat);
  for (let i = 0; i + 1 < pl.xy.length; i++) if (pointToSegmentDistKm(p, pl.xy[i], pl.xy[i + 1]) <= km) return true;
  return false;
}
export function distanceToLineKm(lat: number, lng: number, line: [number, number][]): number {
  if (line.length === 0) return Infinity;
  const refLat = line[Math.floor(line.length / 2)][0];
  const p = toXY(lat, lng, refLat);
  const MAX_SEGMENTS = 400;
  const step = Math.max(1, Math.floor(line.length / MAX_SEGMENTS));
  let min = Infinity;
  for (let i = 0; i + step < line.length; i += step) {
    const a = toXY(line[i][0], line[i][1], refLat);
    const b = toXY(line[i + step][0], line[i + step][1], refLat);
    const d = pointToSegmentDistKm(p, a, b);
    if (d < min) min = d;
  }
  return min;
}

/** Standard ray-casting point-in-polygon test. `rings[0]` is the outer ring,
 *  any further rings are holes to subtract — matches GeoJSON Polygon coordinate
 *  structure. Coordinates are [lng, lat] pairs, GeoJSON's native order. */
function pointInPolygonRings(lng: number, lat: number, rings: number[][][]): boolean {
  const inRing = (ring: number[][]): boolean => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  if (!inRing(rings[0])) return false;
  for (let h = 1; h < rings.length; h++) {
    if (inRing(rings[h])) return false; // inside a hole = not inside the polygon
  }
  return true;
}

/** Whether a point falls inside/near a shape overlay — polygons and rectangles
 *  use real point-in-polygon, circles use center+radius distance, lines use the
 *  same buffer-distance test routes use (a line has no "inside"), and
 *  FeatureCollections (multi-feature uploads) match if the point is in ANY of
 *  their features. `lineBufferKm` is shared with the route buffer control for
 *  one consistent "how close counts" setting across every overlay type. */
export function isPointNearShapeGeometry(lat: number, lng: number, geometry: GeoJSON.Feature | GeoJSON.FeatureCollection, lineBufferKm: number): boolean {
  if (geometry.type === "FeatureCollection") {
    return geometry.features.some((f) => isPointNearShapeGeometry(lat, lng, f, lineBufferKm));
  }
  const geom = geometry.geometry;
  const radius = geometry.properties?.radius;
  if (geom.type === "Point" && typeof radius === "number") {
    return haversineKm(lat, lng, geom.coordinates[1], geom.coordinates[0]) * 1000 <= radius;
  }
  if (geom.type === "Polygon") {
    return pointInPolygonRings(lng, lat, geom.coordinates);
  }
  if (geom.type === "MultiPolygon") {
    return geom.coordinates.some((rings) => pointInPolygonRings(lng, lat, rings));
  }
  if (geom.type === "LineString") {
    return distanceToLineKm(lat, lng, geom.coordinates.map(([clng, clat]) => [clat, clng])) <= lineBufferKm;
  }
  if (geom.type === "MultiLineString") {
    return geom.coordinates.some((line) => distanceToLineKm(lat, lng, line.map(([clng, clat]) => [clat, clng])) <= lineBufferKm);
  }
  return false;
}

async function fetchRoadRoute(points: [number, number][]): Promise<{ geometry: [number, number][]; distanceKm: number; durationMin: number }> {
  // MapTiler's routing first (with the key), then the Lens's own server, which tries several OpenStreetMap routing
  // servers in turn (backend lib/routing.ts).
  const route = await roadRouteWithFallback(points, "driving", () => api.getRoadRoute(points, "driving"));
  const geometry: [number, number][] = route.coordinates.map(([lng, lat]) => [lat, lng]);
  return { geometry, distanceKm: route.distanceMeters / 1000, durationMin: route.durationSeconds / 60 };
}

function freehandRoute(points: [number, number][]): { geometry: [number, number][]; distanceKm: number } {
  let distanceKm = 0;
  for (let i = 0; i + 1 < points.length; i++) distanceKm += haversineKm(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]);
  return { geometry: points, distanceKm };
}

/** Real geodesic buffer polygon around a route line (a "corridor" of the given
 *  radius following every bend), for the faded radius overlay — not just a
 *  bounding shape, an actual buffered LineString via turf. Returns Leaflet-ready
 *  [lat,lng] ring(s); a route can produce multiple disjoint polygon rings if it
 *  self-intersects tightly, so this returns an array of rings. */
export function routeBufferRings(geometry: [number, number][], radiusKm: number): [number, number][][] {
  if (geometry.length < 2 || radiusKm <= 0) return [];
  try {
    const line = lineString(geometry.map(([lat, lng]) => [lng, lat])); // turf wants [lng,lat]
    const buffered = buffer(line, radiusKm, { units: "kilometers" });
    if (!buffered) return [];
    const geom = buffered.geometry;
    if (geom.type === "Polygon") {
      return geom.coordinates.map((ring) => ring.map(([lng, lat]) => [lat, lng] as [number, number]));
    }
    if (geom.type === "MultiPolygon") {
      return geom.coordinates.flatMap((poly) => poly.map((ring) => ring.map(([lng, lat]) => [lat, lng] as [number, number])));
    }
    return [];
  } catch {
    return []; // fails soft — buffer overlay just doesn't render rather than crashing the map
  }
}

function downloadRouteGeoJson(r: RouteSim) {
  const feature = {
    type: "Feature",
    properties: {
      name: r.name,
      mode: r.mode,
      distance_km: r.distanceKm,
      duration_min: r.durationMin,
    },
    geometry: {
      type: "LineString",
      coordinates: r.geometry.map(([lat, lng]) => [lng, lat]), // GeoJSON is [lng,lat]
    },
  };
  const blob = new Blob([JSON.stringify(feature, null, 2)], { type: "application/geo+json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${r.name.replace(/[^a-z0-9]+/gi, "_") || "route"}.geojson`;
  a.click();
  URL.revokeObjectURL(url);
}

interface RouteSim {
  id: string;
  backendId: string | null; // null until saved
  name: string;
  mode: "road" | "freehand";
  waypoints: [number, number][];
  geometry: [number, number][];
  distanceKm: number | null;
  durationMin: number | null;
  color: string;
  visible: boolean;
  saving: boolean;
}

interface ShapeSim {
  id: string;
  backendId: string | null;
  name: string;
  source: ShapeSource;
  geometry: GeoJSON.Feature | GeoJSON.FeatureCollection;
  color: string;
  fillOpacity: number;
  weight: number;
  visible: boolean;
  saving: boolean;
}

/** Wraps leaflet-draw's native toolbar: drawing tools plus, once an edit
 *  featureGroup is available, edit (drag vertices/move/resize) and remove
 *  tools operating on real shapes tracked in that group (see ShapeLayerGroup).
 *  Newly drawn shapes are still captured as GeoJSON and handed to React state
 *  — ShapeLayerGroup is what actually adds them as persistent, editable
 *  layers; the temporary layer leaflet-draw creates during drawing is removed
 *  once captured, to avoid a duplicate. */
function DrawControl({
  color,
  editFeatureGroup,
  onCreated,
  onEdited,
  onDeleted,
}: {
  color: string;
  editFeatureGroup: L.FeatureGroup;
  onCreated: (feature: GeoJSON.Feature) => void;
  onEdited: (id: string, feature: GeoJSON.Feature) => void;
  onDeleted: (ids: string[]) => void;
}) {
  const map = useMap();

  useEffect(() => {
    const shapeOptions = { color, fillColor: color, fillOpacity: 0.3 };
    const control = new L.Control.Draw({
      position: "bottomright",
      draw: {
        polygon: { shapeOptions, showArea: true } as L.DrawOptions.PolygonOptions,
        rectangle: { shapeOptions } as L.DrawOptions.RectangleOptions,
        circle: { shapeOptions } as L.DrawOptions.CircleOptions,
        polyline: { shapeOptions: { color } } as L.DrawOptions.PolylineOptions,
        marker: false,
        circlemarker: false,
      },
      edit: { featureGroup: editFeatureGroup, remove: true },
    });
    map.addControl(control);

    function handleCreated(e: L.DrawEvents.Created) {
      onCreated(layerToFeature(e.layer));
      map.removeLayer(e.layer); // ShapeLayerGroup adds the real, tracked/editable layer instead
    }
    function handleEdited(e: L.DrawEvents.Edited) {
      e.layers.eachLayer((layer) => {
        const id = (layer as L.Layer & { _shapeId?: string })._shapeId;
        if (id) onEdited(id, layerToFeature(layer));
      });
    }
    function handleDeleted(e: L.DrawEvents.Deleted) {
      const ids: string[] = [];
      e.layers.eachLayer((layer) => {
        const id = (layer as L.Layer & { _shapeId?: string })._shapeId;
        if (id) ids.push(id);
      });
      if (ids.length) onDeleted(ids);
    }
    map.on(L.Draw.Event.CREATED, handleCreated as L.LeafletEventHandlerFn);
    map.on(L.Draw.Event.EDITED, handleEdited as L.LeafletEventHandlerFn);
    map.on(L.Draw.Event.DELETED, handleDeleted as L.LeafletEventHandlerFn);

    return () => {
      map.off(L.Draw.Event.CREATED, handleCreated as L.LeafletEventHandlerFn);
      map.off(L.Draw.Event.EDITED, handleEdited as L.LeafletEventHandlerFn);
      map.off(L.Draw.Event.DELETED, handleDeleted as L.LeafletEventHandlerFn);
      map.removeControl(control);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, editFeatureGroup, map]);

  return null;
}

/** Leaflet's Circle.toGeoJSON() only returns a bare Point — it does NOT include
 *  the radius (verified directly against Leaflet's source; a common wrong
 *  assumption). Build the Feature manually for circles so the radius survives,
 *  or every drawn/edited circle would silently collapse to a zero-size point. */
function layerToFeature(layer: L.Layer): GeoJSON.Feature {
  if (layer instanceof L.Circle) {
    const center = layer.getLatLng();
    return { type: "Feature", properties: { radius: layer.getRadius() }, geometry: { type: "Point", coordinates: [center.lng, center.lat] } };
  }
  return (layer as L.Layer & { toGeoJSON: () => GeoJSON.Feature }).toGeoJSON();
}

/** True for shapes Leaflet can represent as one real, editable layer (a single
 *  Feature — hand-drawn polygon/rectangle/circle/polyline, or a single-feature
 *  GeoJSON upload). FeatureCollections (typical for uploaded shapefiles with
 *  many polygons) render read-only instead — see the module-level note in
 *  IncidentsMap for why, in the shape-rendering JSX. */
function isEditableGeometry(geometry: GeoJSON.Feature | GeoJSON.FeatureCollection): geometry is GeoJSON.Feature {
  return geometry.type === "Feature";
}

function shapePathOptions(s: ShapeSim): L.PathOptions {
  return { color: s.color, fillColor: s.color, fillOpacity: s.fillOpacity, weight: s.weight };
}

function featureToEditableLayer(feature: GeoJSON.Feature, style: L.PathOptions): L.Layer {
  const radius = feature.properties?.radius;
  if (feature.geometry.type === "Point" && typeof radius === "number") {
    const [lng, lat] = feature.geometry.coordinates;
    return L.circle([lat, lng], { radius, ...style });
  }
  // geometryToLayer returns the bare Polygon/Polyline/Marker directly (not
  // wrapped in a group), which is what leaflet-draw's edit handlers need to
  // find `.editing` on — an L.geoJSON() wrapper group would NOT expose that.
  const layer = L.GeoJSON.geometryToLayer(feature);
  if (layer instanceof L.Path) layer.setStyle(style);
  return layer;
}

/** Keeps a persistent Leaflet FeatureGroup of real, editable layers in sync with
 *  React `shapes` state — additions, deletions, restyling, and visibility all
 *  flow one way (state -> imperative Leaflet layers) so leaflet-draw's edit
 *  toolbar always operates on the same objects React knows about. */
function ShapeLayerGroup({ shapes, visibleIds, featureGroup }: { shapes: ShapeSim[]; visibleIds: Set<string>; featureGroup: L.FeatureGroup }) {
  const map = useMap();
  const layersRef = useRef<Map<string, L.Layer>>(new Map());

  useEffect(() => {
    featureGroup.addTo(map);
    return () => {
      map.removeLayer(featureGroup);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, featureGroup]);

  useEffect(() => {
    const tracked = layersRef.current;
    const editable = shapes.filter((s) => isEditableGeometry(s.geometry));
    const currentIds = new Set(editable.map((s) => s.id));

    for (const [id, layer] of tracked) {
      if (!currentIds.has(id)) {
        featureGroup.removeLayer(layer);
        tracked.delete(id);
      }
    }

    for (const s of editable) {
      const style = shapePathOptions(s);
      const shouldShow = visibleIds.has(s.id);
      let layer = tracked.get(s.id);
      if (!layer) {
        layer = featureToEditableLayer(s.geometry as GeoJSON.Feature, style);
        (layer as L.Layer & { _shapeId?: string })._shapeId = s.id;
        tracked.set(s.id, layer);
        if (shouldShow) featureGroup.addLayer(layer);
        continue;
      }
      if (layer instanceof L.Path) layer.setStyle(style);
      const isShown = featureGroup.hasLayer(layer);
      if (shouldShow && !isShown) featureGroup.addLayer(layer);
      if (!shouldShow && isShown) featureGroup.removeLayer(layer);
    }
  }, [shapes, visibleIds, featureGroup]);

  return null;
}

function ClickCapture({ active, onClick }: { active: boolean; onClick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      if (active) onClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

/** Pans/zooms the map to fit a route's geometry when it's isolated via "Search
 *  route for incidents" — without this the user would have to manually find
 *  the route after everything else disappears from view. */
/** Grabs the underlying Leaflet map's DOM container once mounted, for the PNG
 *  export (html2canvas needs a real element, not the React component). */
export type CompassStyle = "arrow" | "rose4" | "rose8" | "circle";

/** Purely decorative, always pointing "up" — this map never rotates, so
 *  there's no bearing to actually track. Four distinct designs since
 *  people have real preferences here and it costs little to offer a
 *  choice. Rendered as a plain absolutely-positioned overlay (not a
 *  Leaflet control) since it needs zero interaction with the map itself. */
function Compass({ style, size = 56 }: { style: CompassStyle; size?: number }) {
  const stroke = "var(--text-primary)";
  const accent = "var(--signal)";
  const bg = "var(--panel)";
  const wrapperStyle: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: "50%",
    background: bg,
    border: "1px solid var(--border)",
    boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  if (style === "arrow") {
    return (
      <div style={wrapperStyle}>
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24">
          <text x="12" y="7" textAnchor="middle" fontSize="7" fontWeight="700" fill={stroke}>
            N
          </text>
          <path d="M12 9 L16 20 L12 17 L8 20 Z" fill={accent} stroke={stroke} strokeWidth="0.5" />
        </svg>
      </div>
    );
  }

  if (style === "rose4") {
    return (
      <div style={wrapperStyle}>
        <svg width={size * 0.75} height={size * 0.75} viewBox="0 0 24 24">
          <path d="M12 2 L15 12 L12 11 L9 12 Z" fill={accent} />
          <path d="M12 22 L9 12 L12 13 L15 12 Z" fill={stroke} opacity={0.4} />
          <path d="M2 12 L12 9 L11 12 L12 15 Z" fill={stroke} opacity={0.4} />
          <path d="M22 12 L12 15 L13 12 L12 9 Z" fill={stroke} opacity={0.4} />
          <text x="12" y="1.5" textAnchor="middle" dominantBaseline="hanging" fontSize="4.5" fontWeight="700" fill={stroke}>
            N
          </text>
        </svg>
      </div>
    );
  }

  if (style === "rose8") {
    return (
      <div style={wrapperStyle}>
        <svg width={size * 0.8} height={size * 0.8} viewBox="0 0 24 24">
          <path d="M12 1 L14 12 L12 10.5 L10 12 Z" fill={accent} />
          <path d="M12 23 L10 12 L12 13.5 L14 12 Z" fill={stroke} opacity={0.35} />
          <path d="M1 12 L12 10 L10.5 12 L12 14 Z" fill={stroke} opacity={0.35} />
          <path d="M23 12 L12 14 L13.5 12 L12 10 Z" fill={stroke} opacity={0.35} />
          <path d="M4.2 4.2 L12 11.3 L10.5 11.5 L10.3 13 Z" fill={stroke} opacity={0.25} />
          <path d="M19.8 4.2 L13 10.3 L12.8 8.8 L11.3 8.6 Z" fill={stroke} opacity={0.25} />
          <path d="M4.2 19.8 L11 13 L11.2 14.5 L12.7 14.7 Z" fill={stroke} opacity={0.25} />
          <path d="M19.8 19.8 L13 13 L14.5 12.8 L14.7 11.3 Z" fill={stroke} opacity={0.25} />
          <circle cx="12" cy="12" r="1.3" fill={stroke} />
          <text x="12" y="0.5" textAnchor="middle" dominantBaseline="hanging" fontSize="4" fontWeight="700" fill={stroke}>
            N
          </text>
        </svg>
      </div>
    );
  }

  // "circle" — a ringed badge with N/E/S/W around the edge and a simple needle.
  return (
    <div style={wrapperStyle}>
      <svg width={size * 0.8} height={size * 0.8} viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10.5" fill="none" stroke={stroke} strokeWidth="0.6" opacity={0.4} />
        <text x="12" y="3" textAnchor="middle" fontSize="4.2" fontWeight="700" fill={stroke}>
          N
        </text>
        <text x="21" y="12.5" textAnchor="middle" fontSize="3.6" fill={stroke} opacity={0.6}>
          E
        </text>
        <text x="12" y="22" textAnchor="middle" fontSize="3.6" fill={stroke} opacity={0.6}>
          S
        </text>
        <text x="3" y="12.5" textAnchor="middle" fontSize="3.6" fill={stroke} opacity={0.6}>
          W
        </text>
        <path d="M12 5.5 L13.6 12 L12 10.8 L10.4 12 Z" fill={accent} />
        <path d="M12 18.5 L10.4 12 L12 13.2 L13.6 12 Z" fill={stroke} opacity={0.4} />
      </svg>
    </div>
  );
}

function MapContainerRefCapture({ onReady }: { onReady: (el: HTMLElement) => void }) {
  const map = useMap();
  useEffect(() => {
    onReady(map.getContainer());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  return null;
}

/** Captures the live Leaflet instance itself (not just its DOM container)
 *  up to the parent, so controls that need it — like the lock button below
 *  — can be rendered outside MapContainer as ordinary siblings of the
 *  other icon buttons, in the same fixed screen-coordinate space as all of
 *  them, rather than nested inside Leaflet's own DOM tree. */
function MapInstanceCapture({ onReady }: { onReady: (map: L.Map) => void }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  return null;
}

/** Admin-only button. Takes the live Leaflet instance as a prop (captured
 *  by MapInstanceCapture below) rather than calling useMap() itself, so it
 *  can render as a sibling of the other icon buttons outside MapContainer
 *  — same fixed screen-coordinate space as all of them, not nested inside
 *  Leaflet's own DOM tree where panning-related transforms on internal
 *  panes could otherwise drift a naively-positioned child out of line with
 *  everything else pinned to the corner. */
function MapDefaultsLockButton({
  map,
  top,
  locked,
  onLock,
  onUnlock,
}: {
  map: L.Map | null;
  top: number;
  locked: boolean;
  onLock: (pos: { lat: number; lng: number; zoom: number }) => void;
  onUnlock: () => void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <button
      onClick={async () => {
        if (!map) return;
        setSaving(true);
        try {
          if (locked) {
            await api.updateMapSettings({ position_locked: false });
            onUnlock();
          } else {
            const center = map.getCenter();
            const pos = { lat: center.lat, lng: center.lng, zoom: map.getZoom() };
            await api.updateMapSettings({ map_center_lat: pos.lat, map_center_lng: pos.lng, map_zoom: pos.zoom, position_locked: true });
            onLock(pos);
          }
        } catch {
          // Silently no-ops on failure — the button's own pressed state
          // (locked/unlocked) only flips once the API call actually
          // succeeds, so a failed save just leaves it as it was rather
          // than claiming a lock that didn't really persist.
        } finally {
          setSaving(false);
        }
      }}
      disabled={saving || !map}
      title={locked ? "Unlock — Mapping goes back to centering on the data" : "Lock this exact position as the default everyone starts with"}
      style={{
        position: "absolute",
        top,
        right: 12,
        zIndex: 1000,
        width: 34,
        height: 34,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: locked ? "var(--signal-dim)" : "var(--panel)",
        border: `1px solid ${locked ? "var(--signal)" : "var(--border)"}`,
        borderRadius: 8,
        boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
        cursor: saving || !map ? "default" : "pointer",
        fontSize: 15,
      }}
    >
      {locked ? "🔒" : "🔓"}
    </button>
  );
}

function FitBounds({ positions }: { positions: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length > 0) {
      map.fitBounds(positions, { padding: [40, 40] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions]);
  return null;
}

/** Flattens any shape's geometry (Feature or FeatureCollection, any geometry
 *  type, including a Point+radius circle) into [lat,lng] pairs suitable for
 *  Leaflet's fitBounds — used to auto-zoom to a shape isolated via "Search
 *  shape for incidents". */
function shapeGeometryToPositions(geometry: GeoJSON.Feature | GeoJSON.FeatureCollection): [number, number][] {
  const features = geometry.type === "FeatureCollection" ? geometry.features : [geometry];
  const positions: [number, number][] = [];
  for (const f of features) {
    const radius = f.properties?.radius;
    if (f.geometry.type === "Point" && typeof radius === "number") {
      const [lng, lat] = f.geometry.coordinates;
      const dLat = radius / 111320; // meters -> degrees, close enough for a bounding box
      const dLng = dLat / Math.max(0.1, Math.cos((lat * Math.PI) / 180));
      positions.push([lat - dLat, lng - dLng], [lat + dLat, lng + dLng]);
      continue;
    }
    const walk = (coords: unknown): void => {
      if (Array.isArray(coords) && typeof coords[0] === "number") {
        const [lng, lat] = coords as [number, number];
        positions.push([lat, lng]);
      } else if (Array.isArray(coords)) {
        coords.forEach(walk);
      }
    };
    if ("coordinates" in f.geometry) walk(f.geometry.coordinates);
  }
  return positions;
}

// ── Marker clusters that cannot crash the map ──
// leaflet.markercluster can throw while adding or removing one marker when thousands change at once (it walks a
// marker's cluster parents for the current zoom and runs off the top). The marker is already filed by then, so the
// error is caught and the clusters are worked out again, rather than the whole view failing.
{
  const proto = (L as unknown as { MarkerClusterGroup?: { prototype: Record<string, unknown> } }).MarkerClusterGroup?.prototype as
    | { addLayer: (l: L.Layer) => unknown; removeLayer: (l: L.Layer) => unknown; refreshClusters?: () => unknown; __lensSafe?: boolean }
    | undefined;
  if (proto && !proto.__lensSafe) {
    proto.__lensSafe = true;
    for (const name of ["addLayer", "removeLayer"] as const) {
      const orig = proto[name];
      proto[name] = function (this: typeof proto, layer: L.Layer) {
        try {
          return orig.call(this, layer);
        } catch (err) {
          console.warn(`[map] marker clusters: ${name} failed, reclustering`, err);
          try {
            this!.refreshClusters?.();
          } catch {
            /* the next zoom reclusters */
          }
          return this;
        }
      };
    }
  }
}

// ── Fast opening ──
// The map draws at once, on MapTiler Dark, without waiting for anything. The platform's map settings and the last
// incidents shown are remembered (settings in this browser, incidents for this visit), so reopening the map shows
// them straight away while fresh copies load behind.
const SETTINGS_CACHE = "lens.trendsMap.settings";
type CachedSettings = Awaited<ReturnType<typeof api.getMapSettings>>;
function readCachedSettings(): CachedSettings | null {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE);
    return raw ? (JSON.parse(raw) as CachedSettings) : null;
  } catch {
    return null;
  }
}
const incidentCache = new Map<string, IncidentItem[]>();

export default function IncidentsMap({ incidents: initialIncidents, isAdmin, onNavigate }: Props) {
  const cachedSettings = useRef(readCachedSettings()).current;
  // Always opens on MapTiler Dark; any other map type can be picked for the session.
  const [basemapChoice, setBasemap] = useState<BasemapKey | null>("mtDark");
  // The Live OSINT map's layers on this map too (LiveLayersKit), remembered in this browser.
  const [liveKeys, setLiveKeys] = useSavedLayerChoice("trends");
  const liveState = useLiveLayers(liveKeys);
  // Threats & Intel → Territorial Control: a country's map is the layer key "control:<code>" (controlMaps.tsx).
  const control = useControlMaps(true);
  const controlRows = useMemo(
    () =>
      controlCountries(control.layers).map((c) => {
        const n = control.areas.filter((a) => c.factions.some((f) => f.id === a.layerId)).length;
        return { key: `control:${c.code}`, label: `Territorial control: ${c.label}`, color: c.factions[0]?.color ?? "#d4af37", note: c.factions.length ? `${n} areas` : isAdmin ? "loads when on" : "not drawn yet" };
      }),
    [control.layers, control.areas, isAdmin],
  );
  const controlOn = useMemo(() => liveKeys.filter((k) => k.startsWith("control:")).map((k) => k.slice(8)), [liveKeys]);
  const controlStarted = useRef(new Set<string>());
  useEffect(() => {
    // An admin turning on a country with a starting map that is not loaded yet loads it (once).
    if (!isAdmin) return;
    for (const code of controlOn) {
      if (!STARTER_COUNTRIES.includes(code) || controlStarted.current.has(code) || control.layers.some((l) => l.country === code)) continue;
      controlStarted.current.add(code);
      void api.startControlCountry(code).then(() => control.reload()).catch(() => undefined);
    }
  }, [controlOn, control, isAdmin]);
  useMapTilerKey();
  const basemap = resolveBasemap(basemapChoice);
  // The legend opens with the map (it can be closed, and that is remembered). Categories and live layers can be
  // switched off from it: hiddenCats by incident category label, hiddenLive by live layer key.
  const [showLegend, setShowLegendState] = useState(() => {
    try {
      return localStorage.getItem("lens.trendsMap.legend") !== "0";
    } catch {
      return true;
    }
  });
  const setShowLegend = (v: boolean | ((b: boolean) => boolean)) =>
    setShowLegendState((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      try {
        localStorage.setItem("lens.trendsMap.legend", next ? "1" : "0");
      } catch {
        /* private browsing */
      }
      return next;
    });
  const [hiddenCats, setHiddenCats] = useState<Set<string>>(new Set());
  const [hiddenLive, setHiddenLive] = useState<Set<string>>(new Set());
  const [showMapTypes, setShowMapTypes] = useState(false);
  const [showRoutesOverlays, setShowRoutesOverlays] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const mapContainerRef = useRef<HTMLElement | null>(null);
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [gifProgress, setGifProgress] = useState<GifCaptureProgress | null>(null);
  const [gifError, setGifError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"markers" | "heatmap">(cachedSettings?.default_view_mode ?? "markers");
  // Separate from viewMode — viewMode only chooses *which way* incidents are
  // shown, it was never able to hide them entirely on its own. This is what
  // lets the admin-configured "show incidents by default" setting actually
  // start the map with nothing plotted, not just default to whichever mode.
  const [incidentsVisible, setIncidentsVisible] = useState(cachedSettings?.show_incidents_by_default ?? true);
  const [iconMode, setIconMode] = useState<"actor" | "tactic">("actor");
  // Session-only popup annotations (edited text, per-section colors,
  // pinned-open state) — never sent anywhere, purely a display layer.
  // Keyed by incident id so each marker below only needs its own single
  // entry as a prop, not the whole collection — memo() on IncidentMarker
  // then correctly skips re-rendering any marker whose own annotation
  // didn't actually change, even though this whole object is replaced on
  // every edit (a new object is required for React to detect the
  // state change at all).
  const [annotations, setAnnotations] = useState<Record<string, PopupAnnotation>>({});
  const updateAnnotation = useCallback((incidentId: string, patch: Partial<PopupAnnotation>) => {
    setAnnotations((prev) => ({ ...prev, [incidentId]: { ...prev[incidentId], ...patch } }));
  }, []);
  const hidden = useHiddenIncidents();
  // Adjustable heatmap look — "max" is the real color-intensity dial (lower
  // = hotspots turn red with fewer incidents stacked), radius/blur shape how
  // the points blend, gradient swaps the color ramp. Session-only, like the
  // popup annotations above.
  const [heatmapStyle, setHeatmapStyle] = useState<HeatmapStyle>(DEFAULT_HEATMAP_STYLE);
  // Applied once, from the admin-configured platform-wide defaults, before
  // the map's own layers render at all — fetching then setting state after
  // the fact would flash incidents/a different basemap briefly before the
  // real default kicked in, which defeats the point of a "start hidden"
  // default entirely.
  // Incidents wait for the settings (they can hide incidents or set filters); with remembered settings, no wait.
  const [mapSettingsLoaded, setMapSettingsLoaded] = useState(!!cachedSettings);
  const lockedOf = (st: CachedSettings | null) =>
    st && st.position_locked && st.map_center_lat != null && st.map_center_lng != null && st.map_zoom != null ? { lat: st.map_center_lat, lng: st.map_center_lng, zoom: st.map_zoom } : null;
  const [lockedPosition, setLockedPosition] = useState<{ lat: number; lng: number; zoom: number } | null>(lockedOf(cachedSettings));

  useEffect(() => {
    api
      .getMapSettings()
      .then((settings) => {
        try {
          localStorage.setItem(SETTINGS_CACHE, JSON.stringify(settings));
        } catch {
          /* private browsing: no remembering */
        }
        setViewMode(settings.default_view_mode);
        setIncidentsVisible(settings.show_incidents_by_default);
        if (Object.keys(settings.default_filters).length > 0) {
          setFilters((f) => (JSON.stringify(f) === JSON.stringify(settings.default_filters) ? f : settings.default_filters));
        }
        const locked = lockedOf(settings);
        setLockedPosition((cur) => (JSON.stringify(cur) === JSON.stringify(locked) ? cur : locked));
      })
      .catch(() => {})
      .finally(() => setMapSettingsLoaded(true));
  }, []);

  // --- route drafting ---
  const [draftMode, setDraftMode] = useState<"road" | "freehand">("road");
  const [drafting, setDrafting] = useState(false);
  const [draftWaypoints, setDraftWaypoints] = useState<[number, number][]>([]);
  const [draftColor, setDraftColor] = useState(ROUTE_COLORS[0]);
  const [finishing, setFinishing] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);

  // --- saved/unsaved route simulations, all can coexist ---
  const [routes, setRoutes] = useState<RouteSim[]>([]);
  const colorIndex = useRef(0);

  // --- shape overlays: drawn or uploaded, all can coexist ---
  const [shapes, setShapes] = useState<ShapeSim[]>([]);
  const shapeColorIndex = useRef(0);
  const [drawColor, setDrawColor] = useState(ROUTE_COLORS[0]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  // Created once and reused for the component's lifetime — DrawControl's edit
  // toolbar and ShapeLayerGroup both need the exact same FeatureGroup instance.
  const editFeatureGroupRef = useRef<L.FeatureGroup | null>(null);
  if (!editFeatureGroupRef.current) editFeatureGroupRef.current = new L.FeatureGroup();

  // --- incident overlay filters ---
  // Remembered incidents are put on the map just after it is drawn (the effect below), never in its first frame:
  // the marker clusters must exist before markers are added to them.
  const [incidents, setIncidents] = useState<IncidentItem[]>(initialIncidents);
  const [loadState, setLoadState] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });
  const { forget: forgetHidden } = hidden;
  const handleIncidentDeleted = useCallback(
    (id: string) => {
      setIncidents((prev) => prev.filter((i) => i.id !== id));
      forgetHidden([id]);
    },
    [forgetHidden]
  );
  const [filterOptions, setFilterOptions] = useState<IncidentFilters | null>(null);
  const [filters, setFilters] = useState<{
    country?: string;
    province?: string;
    sector?: string;
    actor?: string;
    tactic?: string;
    severity?: string;
    county?: string;
    district?: string;
    city?: string;
    suburb?: string;
    operation?: string;
    target?: string;
    interest_group?: string;
    actual_main_victim?: string;
    intended_primary_target?: string;
    sector_code?: string;
    operation_code?: string;
    tactic_code?: string;
    actor_code?: string;
    attribution_confidence?: string;
    from?: string;
    to?: string;
  }>(() => (cachedSettings && Object.keys(cachedSettings.default_filters).length ? cachedSettings.default_filters : {}));
  const [showSearch, setShowSearch] = useState(false);
  const [showMapDefaults, setShowMapDefaults] = useState(false);
  const [showIncidentLog, setShowIncidentLog] = useState(false);
  const [showMapAids, setShowMapAids] = useState(false);
  const [scaleEnabled, setScaleEnabled] = useState(false);
  const [compassEnabled, setCompassEnabled] = useState(true);
  const [compassStyle, setCompassStyle] = useState<CompassStyle>("arrow");
  const [bufferKm, setBufferKm] = useState(5);
  const [onlyNearOverlay, setOnlyNearOverlay] = useState(false);
  // Isolating one route OR one shape hides every other overlay and filters
  // incidents to just that one — "search route/shape for incidents, nothing
  // else on the map". Only one focus at a time, across both overlay types.
  const [focusedOverlay, setFocusedOverlay] = useState<{ type: "route" | "shape"; id: string } | null>(null);

  useEffect(() => {
    api.getIncidentFilters().then(setFilterOptions).catch(() => {});
    api.getMapRoutes().then((saved) => {
      setRoutes(
        saved.map((r) => ({
          id: r.id,
          backendId: r.id,
          name: r.name,
          mode: r.mode,
          waypoints: r.waypoints,
          geometry: r.geometry,
          distanceKm: r.distance_km,
          durationMin: r.duration_min,
          color: r.color ?? ROUTE_COLORS[colorIndex.current++ % ROUTE_COLORS.length],
          visible: r.visible,
          saving: false,
        }))
      );
    }).catch(() => {});
    api.getMapShapes().then((saved) => {
      setShapes(
        saved.map((s) => ({
          id: s.id,
          backendId: s.id,
          name: s.name,
          source: s.source,
          geometry: s.geometry,
          color: s.style.color ?? ROUTE_COLORS[shapeColorIndex.current++ % ROUTE_COLORS.length],
          fillOpacity: s.style.fillOpacity ?? 0.25,
          weight: s.style.weight ?? 2,
          visible: s.visible,
          saving: false,
        }))
      );
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapSettingsLoaded) return;
    const key = JSON.stringify(filters);
    const hit = incidentCache.get(key);
    if (hit) setIncidents(hit);
    let live = true;
    const searching = Object.values(filters).some(Boolean);
    setLoadState({ loading: true, error: null });
    // Lean rows: the map needs no copy of each original upload.
    api.getIncidents({ ...filters, lean: 1 }).then((rows) => {
      incidentCache.set(key, rows);
      if (!live) return;
      setIncidents(rows);
      setLoadState({ loading: false, error: null });
      // A search shows its results, even where incidents start switched off on this map.
      if (searching) setIncidentsVisible(true);
    }).catch((e) => {
      // Said, not swallowed: before, a failed search left the old incidents on the map with no word.
      if (live) setLoadState({ loading: false, error: e instanceof Error ? e.message : "The incidents could not be loaded." });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, mapSettingsLoaded]);

  // A locked position that arrives after the map is drawn (settings not yet remembered): go there.
  useEffect(() => {
    if (!mapInstance || !lockedPosition) return;
    const c = mapInstance.getCenter();
    if (Math.abs(c.lat - lockedPosition.lat) > 1e-4 || Math.abs(c.lng - lockedPosition.lng) > 1e-4 || mapInstance.getZoom() !== lockedPosition.zoom) mapInstance.setView([lockedPosition.lat, lockedPosition.lng], lockedPosition.zoom, { animate: false });
  }, [mapInstance, lockedPosition]);

  // When a search finds nothing to show, the reason: dates outside the data, dates that cannot be read, or no map
  // positions (lib route /api/incidents/match-check).
  const [matchInfo, setMatchInfo] = useState<Awaited<ReturnType<typeof api.incidentMatchCheck>> | null>(null);
  const filtersKey = JSON.stringify(filters);
  const hasFilters = Object.values(filters).some(Boolean);
  const mappedCount = useMemo(() => incidents.filter((i) => i.latitude != null && i.longitude != null).length, [incidents]);
  useEffect(() => {
    setMatchInfo(null);
    if (!showSearch || !hasFilters || mappedCount > 0) return;
    let live = true;
    const t = setTimeout(() => api.incidentMatchCheck(filters).then((r) => live && setMatchInfo(r)).catch(() => undefined), 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSearch, filtersKey, mappedCount]);

  const geoIncidents = useMemo(() => incidents.filter((i) => i.latitude != null && i.longitude != null), [incidents]);

  const initialCenter = useMemo((): LatLngExpression => {
    if (geoIncidents.length === 0) return [2, 33];
    const avgLat = geoIncidents.reduce((s, i) => s + i.latitude!, 0) / geoIncidents.length;
    const avgLng = geoIncidents.reduce((s, i) => s + i.longitude!, 0) / geoIncidents.length;
    return [avgLat, avgLng];
  }, [geoIncidents]);

  const focusedRoute = focusedOverlay?.type === "route" ? routes.find((r) => r.id === focusedOverlay.id) ?? null : null;
  const focusedShape = focusedOverlay?.type === "shape" ? shapes.find((s) => s.id === focusedOverlay.id) ?? null : null;
  // Kept the same between renders unless routes, shapes or the focus change: everything measured against them (the
  // incidents near a route, the corridor drawn round it) is then worked out once, not on every click on the map.
  const visibleRoutes = useMemo(() => (focusedOverlay ? (focusedRoute ? [focusedRoute] : []) : routes.filter((r) => r.visible)), [focusedOverlay, focusedRoute, routes]);
  const visibleShapes = useMemo(() => (focusedOverlay ? (focusedShape ? [focusedShape] : []) : shapes.filter((s) => s.visible)), [focusedOverlay, focusedShape, shapes]);
  const visibleShapeIds = useMemo(() => new Set(visibleShapes.map((s) => s.id)), [visibleShapes]);
  const routeCorridors = useMemo(() => visibleRoutes.map((r) => ({ r, rings: routeBufferRings(r.geometry, bufferKm) })), [visibleRoutes, bufferKm]);

  const nearOverlayIds = useMemo(() => {
    if (visibleRoutes.length === 0 && visibleShapes.length === 0) return null;
    const ids = new Set<string>();
    const lines = visibleRoutes.map((r) => prepareLine(r.geometry));
    for (const i of geoIncidents) {
      let near = false;
      for (const pl of lines) {
        if (nearPreparedLine(i.latitude!, i.longitude!, pl, bufferKm)) {
          near = true;
          break;
        }
      }
      if (!near) {
        for (const s of visibleShapes) {
          if (isPointNearShapeGeometry(i.latitude!, i.longitude!, s.geometry, bufferKm)) {
            near = true;
            break;
          }
        }
      }
      if (near) ids.add(i.id);
    }
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleRoutes, visibleShapes, bufferKm, geoIncidents]);

  // Shared by both marker and heatmap rendering — the same "what's currently
  // visible" set, whichever view mode is active.
  // Hidden incidents (see hiddenIncidents.tsx) are dropped here, so both
  // markers and heatmap skip them; geoIncidents itself is left intact so
  // the "N hidden" control can still list and restore them.
  /** The legend's category for an incident, as the icons show it (actor or tactic). */
  const categoryOf = useCallback((i: IncidentItem) => (iconMode === "tactic" ? classifyTactic(i.tactic).label : classifyIncident(i).label), [iconMode]);
  const displayIncidents = useMemo(() => {
    let base = (onlyNearOverlay || focusedOverlay) && nearOverlayIds ? geoIncidents.filter((i) => nearOverlayIds.has(i.id)) : geoIncidents;
    if (hidden.hiddenIds.size) base = base.filter((i) => !hidden.hiddenIds.has(i.id));
    if (hiddenCats.size) base = base.filter((i) => !hiddenCats.has(categoryOf(i)));
    return base;
  }, [onlyNearOverlay, focusedOverlay, nearOverlayIds, geoIncidents, hidden.hiddenIds, hiddenCats, categoryOf]);
  /** Incidents per legend category (before the legend's own switches). */
  const categoryCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of geoIncidents) m.set(categoryOf(i), (m.get(categoryOf(i)) ?? 0) + 1);
    return m;
  }, [geoIncidents, categoryOf]);
  const shownLiveKeys = useMemo(() => liveKeys.filter((k) => !hiddenLive.has(k)), [liveKeys, hiddenLive]);

  const heatmapPoints = useMemo((): [number, number, number][] => {
    return incidentHeatPoints(displayIncidents, heatmapStyle);
  }, [displayIncidents, heatmapStyle]);

  // Memoized on top of IncidentMarker's own memo() wrapper — this avoids
  // even re-running the .map() call itself (and handing React a fresh
  // array of element objects to reconcile) on a render triggered by
  // something with nothing to do with markers, like a toggle button.
  // Deliberately excludes incidentsVisible/viewMode from its own
  // dependencies (those gate whether this is rendered at all, in the JSX
  // below) so toggling those doesn't invalidate this memo unnecessarily.
  const markerElements = useMemo(
    () => {
      // No incident drawn on top of another (spreadPins.ts).
      const at = spreadAt(displayIncidents);
      return displayIncidents.map((i) => {
        const highlighted = !nearOverlayIds || nearOverlayIds.has(i.id);
        return (
          <IncidentMarker
            key={i.id}
            drawAt={at.get(i.id)}
            incident={i}
            highlighted={highlighted}
            iconMode={iconMode}
            annotation={annotations[i.id]}
            onUpdateAnnotation={updateAnnotation}
            onHide={hidden.hide}
            onDeleted={handleIncidentDeleted}
          />
        );
      });
    },
    [displayIncidents, nearOverlayIds, iconMode, annotations, updateAnnotation, hidden.hide, handleIncidentDeleted]
  );

  function startDrafting() {
    setDrafting(true);
    setDraftWaypoints([]);
    setDraftError(null);
    setDraftColor(ROUTE_COLORS[colorIndex.current % ROUTE_COLORS.length]);
  }
  function cancelDrafting() {
    setDrafting(false);
    setDraftWaypoints([]);
    setDraftError(null);
  }
  function addDraftPoint(lat: number, lng: number) {
    setDraftWaypoints((pts) => [...pts, [lat, lng]]);
  }
  function undoDraftPoint() {
    setDraftWaypoints((pts) => pts.slice(0, -1));
  }

  async function finishRoute() {
    if (draftWaypoints.length < 2) return;
    setFinishing(true);
    setDraftError(null);
    try {
      const color = draftColor;
      colorIndex.current++; // still advance so the *next* new route's default differs
      let geometry: [number, number][];
      let distanceKm: number | null;
      let durationMin: number | null = null;

      if (draftMode === "road") {
        const result = await fetchRoadRoute(draftWaypoints);
        geometry = result.geometry;
        distanceKm = result.distanceKm;
        durationMin = result.durationMin;
      } else {
        const result = freehandRoute(draftWaypoints);
        geometry = result.geometry;
        distanceKm = result.distanceKm;
      }

      const sim: RouteSim = {
        id: crypto.randomUUID(),
        backendId: null,
        name: `Route ${routes.length + 1}`,
        mode: draftMode,
        waypoints: draftWaypoints,
        geometry,
        distanceKm,
        durationMin,
        color,
        visible: true,
        saving: false,
      };
      setRoutes((r) => [...r, sim]);
      setDrafting(false);
      setDraftWaypoints([]);
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : "Couldn't build that route");
    } finally {
      setFinishing(false);
    }
  }

  async function saveRoute(id: string) {
    const sim = routes.find((r) => r.id === id);
    if (!sim) return;

    const name = window.prompt("Save this route as:", sim.name);
    if (name === null) return; // cancelled
    const trimmedName = name.trim() || sim.name;

    setRoutes((rs) => rs.map((r) => (r.id === id ? { ...r, name: trimmedName, saving: true } : r)));
    try {
      const saved = await api.createMapRoute({
        name: trimmedName,
        mode: sim.mode,
        waypoints: sim.waypoints,
        geometry: sim.geometry,
        distance_km: sim.distanceKm,
        duration_min: sim.durationMin,
        color: sim.color,
      });
      setRoutes((rs) => rs.map((r) => (r.id === id ? { ...r, backendId: saved.id, saving: false } : r)));
    } catch {
      setRoutes((rs) => rs.map((r) => (r.id === id ? { ...r, saving: false } : r)));
    }
  }

  async function deleteRoute(id: string) {
    const sim = routes.find((r) => r.id === id);
    setRoutes((rs) => rs.filter((r) => r.id !== id));
    if (sim?.backendId) {
      await api.deleteMapRoute(sim.backendId).catch(() => {});
    }
  }

  function renameRoute(id: string, name: string) {
    setRoutes((rs) => rs.map((r) => (r.id === id ? { ...r, name } : r)));
  }
  async function commitRename(id: string) {
    const sim = routes.find((r) => r.id === id);
    if (sim?.backendId) api.updateMapRoute(sim.backendId, { name: sim.name }).catch(() => {});
  }
  function toggleVisible(id: string) {
    setRoutes((rs) => rs.map((r) => (r.id === id ? { ...r, visible: !r.visible } : r)));
    const sim = routes.find((r) => r.id === id);
    if (sim?.backendId) api.updateMapRoute(sim.backendId, { visible: !sim.visible }).catch(() => {});
  }
  function setRouteColor(id: string, color: string) {
    setRoutes((rs) => rs.map((r) => (r.id === id ? { ...r, color } : r)));
    const sim = routes.find((r) => r.id === id);
    if (sim?.backendId) api.updateMapRoute(sim.backendId, { color }).catch(() => {});
  }
  function downloadAllRoutes() {
    const collection = {
      type: "FeatureCollection",
      features: routes.map((r) => ({
        type: "Feature",
        properties: { name: r.name, mode: r.mode, distance_km: r.distanceKm, duration_min: r.durationMin },
        geometry: { type: "LineString", coordinates: r.geometry.map(([lat, lng]) => [lng, lat]) },
      })),
    };
    const blob = new Blob([JSON.stringify(collection, null, 2)], { type: "application/geo+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "route_simulations.geojson";
    a.click();
    URL.revokeObjectURL(url);
  }

  function addDrawnShape(feature: GeoJSON.Feature) {
    const color = drawColor;
    shapeColorIndex.current++;
    const sim: ShapeSim = {
      id: crypto.randomUUID(),
      backendId: null,
      name: `Shape ${shapes.length + 1}`,
      source: "drawn",
      geometry: feature,
      color,
      fillOpacity: 0.25,
      weight: 2,
      visible: true,
      saving: false,
    };
    setShapes((s) => [...s, sim]);
  }

  async function handleShapeFileUpload(file: File) {
    setUploadError(null);
    setUploading(true);
    try {
      let geometry: GeoJSON.Feature | GeoJSON.FeatureCollection;
      let source: "shapefile" | "geojson";

      if (file.name.toLowerCase().endsWith(".zip")) {
        const buf = await file.arrayBuffer();
        const result = await shp(buf);
        geometry = Array.isArray(result) ? { type: "FeatureCollection", features: result.flatMap((fc) => fc.features) } : result;
        source = "shapefile";
      } else if (file.name.toLowerCase().endsWith(".geojson") || file.name.toLowerCase().endsWith(".json")) {
        const text = await file.text();
        geometry = JSON.parse(text);
        source = "geojson";
      } else {
        throw new Error("Unsupported file type — use a zipped shapefile (.zip) or a GeoJSON file (.geojson/.json)");
      }

      const color = ROUTE_COLORS[shapeColorIndex.current++ % ROUTE_COLORS.length];
      const sim: ShapeSim = {
        id: crypto.randomUUID(),
        backendId: null,
        name: file.name.replace(/\.(zip|geojson|json)$/i, ""),
        source,
        geometry,
        color,
        fillOpacity: 0.25,
        weight: 2,
        visible: true,
        saving: false,
      };
      setShapes((s) => [...s, sim]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Couldn't read that file");
    } finally {
      setUploading(false);
    }
  }

  function toggleShapeVisible(id: string) {
    setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)));
    const sim = shapes.find((s) => s.id === id);
    if (sim?.backendId) api.updateMapShape(sim.backendId, { visible: !sim.visible }).catch(() => {});
  }
  function renameShape(id: string, name: string) {
    setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, name } : s)));
  }
  async function commitShapeRename(id: string) {
    const sim = shapes.find((s) => s.id === id);
    if (sim?.backendId) api.updateMapShape(sim.backendId, { name: sim.name }).catch(() => {});
  }
  function setShapeColor(id: string, color: string) {
    setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, color } : s)));
    const sim = shapes.find((s) => s.id === id);
    if (sim?.backendId) api.updateMapShape(sim.backendId, { style: { color, fillColor: color } }).catch(() => {});
  }
  function setShapeOpacity(id: string, fillOpacity: number) {
    setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, fillOpacity } : s)));
    const sim = shapes.find((s) => s.id === id);
    if (sim?.backendId) api.updateMapShape(sim.backendId, { style: { fillOpacity } }).catch(() => {});
  }

  async function saveShape(id: string) {
    const sim = shapes.find((s) => s.id === id);
    if (!sim) return;
    const name = window.prompt("Save this shape as:", sim.name);
    if (name === null) return;
    const trimmedName = name.trim() || sim.name;

    setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, name: trimmedName, saving: true } : s)));
    try {
      const saved = await api.createMapShape({
        name: trimmedName,
        source: sim.source,
        geometry: sim.geometry,
        style: { color: sim.color, fillColor: sim.color, fillOpacity: sim.fillOpacity, weight: sim.weight },
      });
      setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, backendId: saved.id, saving: false } : s)));
    } catch {
      setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, saving: false } : s)));
    }
  }

  async function deleteShape(id: string) {
    const sim = shapes.find((s) => s.id === id);
    setShapes((ss) => ss.filter((s) => s.id !== id));
    if (sim?.backendId) await api.deleteMapShape(sim.backendId).catch(() => {});
  }

  function deleteShapesByIds(ids: string[]) {
    const idSet = new Set(ids);
    const toDelete = shapes.filter((s) => idSet.has(s.id));
    setShapes((ss) => ss.filter((s) => !idSet.has(s.id)));
    for (const sim of toDelete) {
      if (sim.backendId) api.deleteMapShape(sim.backendId).catch(() => {});
    }
  }

  function handleShapeEdited(id: string, geometry: GeoJSON.Feature) {
    setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, geometry } : s)));
    const sim = shapes.find((s) => s.id === id);
    if (sim?.backendId) api.updateMapShape(sim.backendId, { geometry }).catch(() => {});
  }

  function downloadShape(s: ShapeSim) {
    const blob = new Blob([JSON.stringify(s.geometry, null, 2)], { type: "application/geo+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${s.name.replace(/[^a-z0-9]+/gi, "_") || "shape"}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportExcel() {
    setExportingExcel(true);
    try {
      // Fetches the complete matching set at click-time, uncapped, independent
      // of whatever's currently rendered on the map (which stays capped for
      // rendering performance — tens of thousands of individual pin markers
      // would genuinely stall a browser tab).
      const allMatching = await api.getIncidents({ ...filters, limit: 250000 });
      const rows = allMatching.map((i) => ({
        Date: i.occurred_date,
        Time: i.occurred_time,
        Country: i.country,
        Province: i.province,
        County: i.county,
        District: i.district,
        City: i.city,
        Suburb: i.suburb,
        "Precise Location": i.precise_location,
        Latitude: i.latitude,
        Longitude: i.longitude,
        Sector: i.sector,
        Actor: i.actor,
        Operation: i.operation,
        Tactic: i.tactic,
        Severity: i.severity,
        Details: i.details,
        Target: i.target,
        "Interest Group": i.interest_group,
        "Actual Main Victim": i.actual_main_victim,
        "Intended Primary Target": i.intended_primary_target,
        "Civilian Death - Child": i.civilian_death_child,
        "Civilian Death - Female": i.civilian_death_female,
        "Civilian Death - Male": i.civilian_death_male,
        "Civilian Death - Unknown": i.civilian_death_unknown,
        "Civilian Injury - Female": i.civilian_injury_female,
        "Civilian Injury - Male": i.civilian_injury_male,
        "Civilian Injury - Unknown": i.civilian_injury_unknown,
        "Kidnappings - Ngo": i.kidnappings_ngo,
      }));
      const sheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, "Incidents");
      XLSX.writeFile(workbook, `incidents_map_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } finally {
      setExportingExcel(false);
    }
  }

  async function exportPng() {
    if (!mapContainerRef.current || !exportAllowed()) return;
    setExportingPng(true);
    try {
      // Map tiles are cross-origin images; some tile servers don't send CORS
      // headers permitting canvas export, so the base tiles may come out blank
      // depending on the basemap — markers/routes/shapes (drawn locally, not
      // loaded as images) always capture fine regardless.
      const canvas = stampCanvas(await html2canvas(mapContainerRef.current, { useCORS: true, allowTaint: false, logging: false }));
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `incidents_map_${new Date().toISOString().slice(0, 10)}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }, "image/png");
    } finally {
      setExportingPng(false);
    }
  }

  /** Same cross-origin tile caveat as exportPng above applies to every
   *  captured frame, not just one. Captures the route "marching ants"
   *  animation in motion — the whole reason this exists alongside the
   *  plain PNG export above. */
  async function exportGif() {
    if (!mapContainerRef.current || !exportAllowed()) return;
    setGifProgress({ phase: "capturing", current: 0, total: 24 });
    try {
      const blob = await captureElementAsGif(mapContainerRef.current, setGifProgress);
      downloadBlob(blob, `incidents_map_${new Date().toISOString().slice(0, 10)}.gif`);
    } catch (err) {
      setGifError(err instanceof Error ? err.message : "Couldn't create the GIF.");
    } finally {
      setGifProgress(null);
    }
  }

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      {(showMapTypes || showRoutesOverlays) && (
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            zIndex: 1000,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: 12,
            boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
            width: 300,
            maxHeight: "calc(100% - 24px)",
            overflowY: "auto",
          }}
        >
        {showMapTypes && (
          <>
            {/* basemap: every map type Live OSINT offers (MapTiler's once the key is set), wrapped so none hide off the edge */}
            <div className="eyebrow" style={{ marginBottom: 6 }}>MAP TYPE</div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {basemapKeys().map((k) => (
                <button key={k} onClick={() => setBasemap(k)} style={chipStyle(basemap === k)}>
                  {BASEMAPS[k].label}
                </button>
              ))}
            </div>

            {/* the Live OSINT map's layers, weather and MapTiler datasets, laid over this map */}
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>LIVE OSINT LAYERS</div>
              <LiveLayersPicker value={liveKeys} onChange={setLiveKeys} state={liveState} extraRows={{ "Threats & Intel": controlRows }} />
            </div>

            {/* incident view mode */}
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, marginBottom: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={incidentsVisible} onChange={(e) => setIncidentsVisible(e.target.checked)} />
                Show incidents on the map
              </label>
              <div className="eyebrow" style={{ marginBottom: 6 }}>VIEW</div>
              <div style={{ display: "flex", gap: 4 }}>
                <button onClick={() => setViewMode("markers")} style={chipStyle(viewMode === "markers")}>
                  Incidents
                </button>
                <button onClick={() => setViewMode("heatmap")} style={chipStyle(viewMode === "heatmap")}>
                  Heatmap
                </button>
              </div>
              {viewMode === "heatmap" && (
                <div style={{ marginTop: 6 }}>
                  <HeatmapControls
                    style={heatmapStyle}
                    onChange={setHeatmapStyle}
                    labelStyle={{ color: "var(--text-muted)" }}
                    selectStyle={{ fontSize: 11.5, padding: "4px 6px", borderRadius: 6, border: "1px solid var(--border-soft)", background: "var(--bg-elevated)", color: "var(--text)" }}
                  />
                </div>
              )}
              {viewMode === "markers" && (
                <div style={{ marginTop: 8 }}>
                  <div className="eyebrow" style={{ marginBottom: 4 }}>ICON BY</div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button onClick={() => setIconMode("actor")} style={chipStyle(iconMode === "actor")}>
                      Actor
                    </button>
                    <button onClick={() => setIconMode("tactic")} style={chipStyle(iconMode === "tactic")}>
                      Tactic
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {showMapTypes && showRoutesOverlays && <div style={{ height: 1, background: "var(--border-soft)" }} />}

        {showRoutesOverlays && (
          <>
        {/* route builder */}
        <details>
          <summary className="eyebrow" style={{ marginBottom: 6, cursor: "pointer" }}>ROUTE SIMULATION</summary>
          {!drafting ? (
            <button onClick={startDrafting} style={primaryChipStyle}>
              + New route
            </button>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", gap: 4 }}>
                <button onClick={() => setDraftMode("road")} style={chipStyle(draftMode === "road")}>
                  Follow roads
                </button>
                <button onClick={() => setDraftMode("freehand")} style={chipStyle(draftMode === "freehand")}>
                  Straight line
                </button>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "var(--text-muted)" }}>
                <input
                  type="color"
                  value={draftColor}
                  onChange={(e) => setDraftColor(e.target.value)}
                  style={largeColorInputStyle}
                  title="Pick any color"
                />
                Route color — click swatch for any color
              </label>
              <div style={hintStyle}>
                Click the map to add waypoints ({draftWaypoints.length} added){draftMode === "freehand" ? " — connects directly, ignores roads" : ""}
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                <button onClick={undoDraftPoint} disabled={draftWaypoints.length === 0} style={secondaryChipStyle}>
                  Undo point
                </button>
                <button onClick={cancelDrafting} style={secondaryChipStyle}>
                  Cancel
                </button>
              </div>
              <button onClick={finishRoute} disabled={draftWaypoints.length < 2 || finishing} style={primaryChipStyle}>
                {finishing ? "Building route…" : `Finish route (${draftWaypoints.length} pts)`}
              </button>
              {draftError && <div style={{ ...hintStyle, color: "var(--critical)" }}>{draftError}</div>}
            </div>
          )}

        {/* saved/unsaved route list */}
        {routes.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div className="eyebrow">SIMULATIONS ({routes.length})</div>
              {routes.length > 1 && (
                <button onClick={downloadAllRoutes} style={{ ...secondaryChipStyle, flex: "none" }}>
                  Download all
                </button>
              )}
            </div>
            {routes.map((r) => {
              const isFocused = focusedOverlay?.type === "route" && focusedOverlay.id === r.id;
              return (
                <div
                  key={r.id}
                  style={{
                    border: `1px solid ${isFocused ? r.color : "var(--border-soft)"}`,
                    borderRadius: 6,
                    padding: 8,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    background: isFocused ? "color-mix(in srgb, " + r.color + " 8%, transparent)" : "transparent",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input type="checkbox" checked={r.visible} onChange={() => toggleVisible(r.id)} disabled={focusedOverlay !== null} />
                    <input
                      type="color"
                      value={r.color}
                      onChange={(e) => setRouteColor(r.id, e.target.value)}
                      title="Change route color — click for any color"
                      style={largeColorInputStyle}
                    />
                    <input
                      value={r.name}
                      onChange={(e) => renameRoute(r.id, e.target.value)}
                      onBlur={() => commitRename(r.id)}
                      style={{ flex: 1, fontSize: 12, border: "none", background: "transparent", color: "var(--text-primary)", minWidth: 0 }}
                    />
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                    {r.mode === "road" ? "Road-following" : "Straight line"} · {r.waypoints.length} waypoints
                    {r.distanceKm != null ? ` · ${r.distanceKm.toFixed(1)} km` : ""}
                    {r.durationMin != null ? ` · ~${Math.round(r.durationMin)} min` : ""}
                  </div>
                  <button
                    onClick={() => setFocusedOverlay(isFocused ? null : { type: "route", id: r.id })}
                    style={isFocused ? primaryChipStyle : { ...primaryChipStyle, background: "var(--panel-raised)", borderColor: "var(--border)" }}
                  >
                    {isFocused ? "Showing this route only — click to exit" : "Search route for incidents"}
                  </button>
                  <div style={{ display: "flex", gap: 4 }}>
                    {r.backendId ? (
                      <span style={{ fontSize: 10.5, color: "var(--signal)" }}>Saved</span>
                  ) : (
                    <button onClick={() => saveRoute(r.id)} disabled={r.saving} style={secondaryChipStyle}>
                      {r.saving ? "Saving…" : "Save"}
                    </button>
                  )}
                  <button onClick={() => downloadRouteGeoJson(r)} style={secondaryChipStyle}>
                    Download
                  </button>
                  <button onClick={() => deleteRoute(r.id)} style={{ ...secondaryChipStyle, color: "var(--critical)" }}>
                    Delete
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
        </details>

        <div style={{ height: 1, background: "var(--border-soft)" }} />

        {/* shape overlays: draw or upload */}
        <details>
          <summary className="eyebrow" style={{ marginBottom: 6, cursor: "pointer" }}>SHAPE OVERLAYS</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="color"
                value={drawColor}
                onChange={(e) => setDrawColor(e.target.value)}
                title="Shape color — click for any color"
                style={largeColorInputStyle}
              />
              <div style={hintStyle}>
                Draw, edit, and delete shapes using the tools in the map's top-right corner. New shapes use this color.
              </div>
            </div>

            <label style={secondaryChipStyle}>
              {uploading ? "Reading file…" : "Upload shapefile (.zip) or GeoJSON"}
              <input
                type="file"
                accept=".zip,.geojson,.json"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleShapeFileUpload(file);
                  e.target.value = "";
                }}
              />
            </label>
            {uploadError && <div style={{ ...hintStyle, color: "var(--critical)" }}>{uploadError}</div>}
          </div>

          {shapes.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
              <div className="eyebrow">OVERLAYS ({shapes.length})</div>
              {shapes.map((s) => {
                const isFocused = focusedOverlay?.type === "shape" && focusedOverlay.id === s.id;
                return (
                  <div
                    key={s.id}
                    style={{
                      border: `1px solid ${isFocused ? s.color : "var(--border-soft)"}`,
                      borderRadius: 6,
                      padding: 8,
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                      background: isFocused ? "color-mix(in srgb, " + s.color + " 8%, transparent)" : "transparent",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <input type="checkbox" checked={s.visible} onChange={() => toggleShapeVisible(s.id)} disabled={focusedOverlay !== null} />
                      <input
                        type="color"
                        value={s.color}
                        onChange={(e) => setShapeColor(s.id, e.target.value)}
                        title="Change color — click for any color"
                        style={largeColorInputStyle}
                      />
                      <input
                        value={s.name}
                        onChange={(e) => renameShape(s.id, e.target.value)}
                        onBlur={() => commitShapeRename(s.id)}
                        style={{ flex: 1, fontSize: 12, border: "none", background: "transparent", color: "var(--text-primary)", minWidth: 0 }}
                      />
                    </div>
                    <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                      {s.source === "drawn" ? "Hand-drawn" : s.source === "shapefile" ? "Uploaded shapefile" : "Uploaded GeoJSON"}
                    </div>
                    <label style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                      Shading: {Math.round(s.fillOpacity * 100)}%
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(s.fillOpacity * 100)}
                        onChange={(e) => setShapeOpacity(s.id, Number(e.target.value) / 100)}
                        style={{ width: "100%" }}
                      />
                    </label>
                    <button
                      onClick={() => setFocusedOverlay(isFocused ? null : { type: "shape", id: s.id })}
                      style={isFocused ? primaryChipStyle : { ...primaryChipStyle, background: "var(--panel-raised)", borderColor: "var(--border)" }}
                    >
                      {isFocused ? "Showing this shape only — click to exit" : "Search shape for incidents"}
                    </button>
                    <div style={{ display: "flex", gap: 4 }}>
                      {s.backendId ? (
                        <span style={{ fontSize: 10.5, color: "var(--signal)" }}>Saved</span>
                      ) : (
                        <button onClick={() => saveShape(s.id)} disabled={s.saving} style={secondaryChipStyle}>
                          {s.saving ? "Saving…" : "Save"}
                        </button>
                      )}
                      <button onClick={() => downloadShape(s)} style={secondaryChipStyle}>
                        Download
                      </button>
                      <button onClick={() => deleteShape(s.id)} style={{ ...secondaryChipStyle, color: "var(--critical)" }}>
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </details>

        <div style={{ height: 1, background: "var(--border-soft)" }} />

        {/* incident overlay filters */}
        <details>
          <summary className="eyebrow" style={{ cursor: "pointer" }}>OVERLAY INCIDENTS</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
          {(focusedRoute || focusedShape) && (
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span>
                Isolated to{" "}
                <strong style={{ color: (focusedRoute ?? focusedShape)?.color }}>{(focusedRoute ?? focusedShape)?.name}</strong>
              </span>
              <button onClick={() => setFocusedOverlay(null)} style={secondaryChipStyle}>
                Show all
              </button>
            </div>
          )}
          {filterOptions && (
            <>
              <FilterSelect label="Country" value={filters.country} options={filterOptions.country} onChange={(v) => setFilters((f) => ({ ...f, country: v }))} />
              <FilterSelect label="Province" value={filters.province} options={filterOptions.province} onChange={(v) => setFilters((f) => ({ ...f, province: v }))} />
              <FilterSelect label="Sector" value={filters.sector} options={filterOptions.sector} onChange={(v) => setFilters((f) => ({ ...f, sector: v }))} />
              <FilterSelect label="Actor" value={filters.actor} options={filterOptions.actor} onChange={(v) => setFilters((f) => ({ ...f, actor: v }))} />
              <FilterSelect label="Tactic" value={filters.tactic} options={filterOptions.tactic} onChange={(v) => setFilters((f) => ({ ...f, tactic: v }))} />
              <FilterSelect label="Severity" value={filters.severity} options={filterOptions.severity} onChange={(v) => setFilters((f) => ({ ...f, severity: v }))} />
            </>
          )}
          <div style={{ display: "flex", gap: 4 }}>
            <input
              type="date"
              value={filters.from ?? ""}
              onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value || undefined }))}
              style={dateInputStyle}
            />
            <input
              type="date"
              value={filters.to ?? ""}
              onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value || undefined }))}
              style={dateInputStyle}
            />
          </div>
          <MonthQuickFilter onPick={(bounds) => setFilters((f) => ({ ...f, ...bounds }))} />
          {Object.values(filters).some(Boolean) && (
            <button onClick={() => setFilters({})} style={secondaryChipStyle}>
              Clear filters
            </button>
          )}
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {(onlyNearOverlay || focusedOverlay) && nearOverlayIds ? nearOverlayIds.size : geoIncidents.length} incidents shown
          </div>

          {(visibleRoutes.length > 0 || visibleShapes.length > 0) && (
            <>
              <label style={{ fontSize: 11, color: "var(--text-muted)" }}>
                Buffer: incidents within {bufferKm} km of {focusedOverlay ? "this overlay" : "a visible route or shape line"} (polygons/circles use their real
                boundary, not this buffer)
                <input type="range" min={1} max={50} value={bufferKm} onChange={(e) => setBufferKm(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              {!focusedOverlay && (
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5 }}>
                  <input type="checkbox" checked={onlyNearOverlay} onChange={(e) => setOnlyNearOverlay(e.target.checked)} />
                  Only show incidents in/near overlays
                </label>
              )}
              {nearOverlayIds && (
                <div style={{ fontSize: 12, fontWeight: 600 }}>
                  {nearOverlayIds.size} incidents {focusedOverlay ? "in/near this overlay" : "in/near a visible overlay"}
                </div>
              )}
            </>
          )}
        </div>
        </details>
          </>
        )}
        </div>
      )}

      <MapErrorBoundary>
      <MapContainer
        center={lockedPosition ? [lockedPosition.lat, lockedPosition.lng] : initialCenter}
        zoom={lockedPosition ? lockedPosition.zoom : geoIncidents.length ? 6 : 5}
        style={{ width: "100%", height: "100%" }}
        scrollWheelZoom
        zoomControl={false}
      >
        <LeafletMapControls compass={false} />
        {scaleEnabled && <ScaleControl position="bottomleft" />}
        <TileLayer key={BASEMAPS[basemap].url} url={BASEMAPS[basemap].url} attribution={BASEMAPS[basemap].attribution} maxZoom={19} {...tileOptions(BASEMAPS[basemap].url)} />
        <ReadOnlyControlAreas layers={control.layers} areas={control.areas} countries={controlOn.filter((c) => !hiddenLive.has(`control:${c}`))} />
        <LiveLayersOverlay keys={shownLiveKeys} state={liveState} />
        <ClickCapture active={drafting} onClick={addDraftPoint} />
        <MapContainerRefCapture onReady={(el) => (mapContainerRef.current = el)} />
        <MapBrand style={{ bottom: compassEnabled ? 86 : scaleEnabled ? 34 : 10 }} />
        <MapInstanceCapture onReady={setMapInstance} />
        {focusedRoute && <FitBounds positions={focusedRoute.geometry} />}
        {focusedShape && <FitBounds positions={shapeGeometryToPositions(focusedShape.geometry)} />}

        {/* Editable shapes (hand-drawn, or single-feature GeoJSON uploads) live as
            real, persistent Leaflet layers so the edit toolbar can drag their
            vertices/move/resize them directly — see ShapeLayerGroup. Multi-feature
            uploads (e.g. a shapefile with many polygons) can't be represented as
            one editable Leaflet layer, so those render read-only below instead;
            they're still stylable/deletable/downloadable via the panel, just not
            vertex-editable on the map. */}
        <ShapeLayerGroup shapes={shapes} visibleIds={visibleShapeIds} featureGroup={editFeatureGroupRef.current} />
        <DrawControl
          color={drawColor}
          editFeatureGroup={editFeatureGroupRef.current}
          onCreated={addDrawnShape}
          onEdited={handleShapeEdited}
          onDeleted={deleteShapesByIds}
        />

        {/* read-only multi-feature shape overlays (uploaded shapefiles/FeatureCollections) */}
        {visibleShapes
          .filter((s) => !isEditableGeometry(s.geometry))
          .map((s) => (
            <GeoJSONLayer
              key={`${s.id}-${s.color}-${s.fillOpacity}`}
              data={s.geometry}
              style={() => ({ color: s.color, fillColor: s.color, fillOpacity: s.fillOpacity, weight: s.weight })}
            />
          ))}

        {incidentsVisible && viewMode === "heatmap" && <HeatmapLayer points={heatmapPoints} style={heatmapStyle} />}

        {incidentsVisible && viewMode === "markers" && <MarkerClusterGroup chunkedLoading>{markerElements}</MarkerClusterGroup>}

        {incidentsVisible && <HiddenIncidentsControl incidents={geoIncidents} hidden={hidden} />}

        {/* draft-in-progress waypoints + connecting line */}
        {drafting &&
          draftWaypoints.map((pt, idx) => (
            <CircleMarker key={idx} center={pt} radius={7} pathOptions={{ color: "#111", fillColor: "#fff", fillOpacity: 1, weight: 2 }}>
              <Popup>Point {idx + 1}</Popup>
            </CircleMarker>
          ))}
        {drafting && draftWaypoints.length > 1 && (
          <Polyline positions={draftWaypoints} pathOptions={{ color: "#111", weight: 2, opacity: 0.5, dashArray: "4 4" }} />
        )}

        {/* faded radius overlay — the actual "within X km of the route" corridor, not just marker dimming */}
        {routeCorridors.map(({ r, rings }) =>
          rings.map((ring, idx) => (
            <Polygon
              key={`${r.id}-buffer-${idx}`}
              positions={ring}
              pathOptions={{ color: r.color, weight: 0, fillColor: r.color, fillOpacity: 0.12 }}
            />
          ))
        )}

        {/* finished route simulations */}
        {visibleRoutes.map((r) => (
          <Polyline
            key={r.id}
            positions={r.geometry}
            pathOptions={{ color: r.color, weight: 4, opacity: 0.85, dashArray: "10 8", className: "route-motion-path" }}
          />
        ))}
        {visibleRoutes.map((r) =>
          r.waypoints.map((pt, idx) => (
            <CircleMarker key={`${r.id}-${idx}`} center={pt} radius={5} pathOptions={{ color: r.color, fillColor: "#fff", fillOpacity: 1, weight: 2 }}>
              <Popup>
                {r.name} — point {idx + 1}
              </Popup>
            </CircleMarker>
          ))
        )}
      </MapContainer>
      </MapErrorBoundary>

      {compassEnabled && (
        <div style={{ position: "absolute", bottom: 40, left: 12, zIndex: 1000 }}>
          <Compass style={compassStyle} />
        </div>
      )}

      {/* right-edge icon toggles — each panel/overlay only shows when asked for,
          rather than permanently taking up map space */}
      <IconToggleButton
        active={showMapTypes}
        top={12}
        title="Map Types"
        onClick={() => setShowMapTypes((v) => !v)}
        icon={
          <>
            <polygon points="12,3 21,8 12,13 3,8" />
            <polyline points="3,13 12,18 21,13" />
          </>
        }
      />
      <IconToggleButton
        active={showRoutesOverlays}
        top={54}
        title="Routes & Overlays"
        onClick={() => setShowRoutesOverlays((v) => !v)}
        icon={
          <>
            <line x1="4" y1="7" x2="20" y2="7" />
            <circle cx="9" cy="7" r="2" fill="var(--text-primary)" stroke="none" />
            <line x1="4" y1="14" x2="20" y2="14" />
            <circle cx="16" cy="14" r="2" fill="var(--text-primary)" stroke="none" />
            <line x1="4" y1="21" x2="20" y2="21" />
            <circle cx="12" cy="21" r="2" fill="var(--text-primary)" stroke="none" />
          </>
        }
      />
      <IconToggleButton
        active={showLegend}
        top={96}
        title="Legend"
        onClick={() => setShowLegend((v) => !v)}
        icon={
          <>
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <circle cx="3.5" cy="6" r="1.6" fill="var(--text-primary)" stroke="none" />
            <circle cx="3.5" cy="12" r="1.6" fill="var(--text-primary)" stroke="none" />
            <circle cx="3.5" cy="18" r="1.6" fill="var(--text-primary)" stroke="none" />
          </>
        }
      />
      <IconToggleButton
        active={showExport}
        top={138}
        title="Export Data"
        onClick={() => setShowExport((v) => !v)}
        icon={
          <>
            <path d="M12 3v12" />
            <path d="M7 10l5 5 5-5" />
            <path d="M4 20h16" />
          </>
        }
      />
      <IconToggleButton
        active={showSearch}
        top={180}
        title="Search Incidents"
        onClick={() => setShowSearch((v) => !v)}
        icon={
          <>
            <circle cx="10" cy="10" r="6.5" />
            <line x1="14.8" y1="14.8" x2="20" y2="20" />
          </>
        }
      />
      {showSearch && (
        <div
          style={{
            position: "absolute",
            top: 180,
            right: 54,
            zIndex: 1000,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: 12,
            boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
            width: 280,
            maxHeight: "calc(100% - 24px)",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div className="eyebrow">SEARCH INCIDENTS</div>

          {filterOptions && (
            <>
              <div>
                <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6, opacity: 0.7 }}>LOCATION</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <FilterSelect label="Country" value={filters.country} options={filterOptions.country} onChange={(v) => setFilters((f) => ({ ...f, country: v }))} />
                  <FilterSelect label="Province" value={filters.province} options={filterOptions.province} onChange={(v) => setFilters((f) => ({ ...f, province: v }))} />
                  <FilterSelect label="County" value={filters.county} options={filterOptions.county} onChange={(v) => setFilters((f) => ({ ...f, county: v }))} />
                  <FilterSelect label="District" value={filters.district} options={filterOptions.district} onChange={(v) => setFilters((f) => ({ ...f, district: v }))} />
                  <FilterSelect label="City" value={filters.city} options={filterOptions.city} onChange={(v) => setFilters((f) => ({ ...f, city: v }))} />
                  <FilterSelect label="Suburb" value={filters.suburb} options={filterOptions.suburb} onChange={(v) => setFilters((f) => ({ ...f, suburb: v }))} />
                </div>
              </div>

              <div>
                <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6, opacity: 0.7 }}>CODEBOOK</div>
                <CodebookFilters value={filters} onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))} selectStyle={selectStyle} />
              </div>

              <div>
                <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6, opacity: 0.7 }}>CATEGORY (ORIGINAL LABELS)</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <FilterSelect label="Sector" value={filters.sector} options={filterOptions.sector} onChange={(v) => setFilters((f) => ({ ...f, sector: v }))} />
                  <FilterSelect label="Actor" value={filters.actor} options={filterOptions.actor} onChange={(v) => setFilters((f) => ({ ...f, actor: v }))} />
                  <FilterSelect label="Tactic" value={filters.tactic} options={filterOptions.tactic} onChange={(v) => setFilters((f) => ({ ...f, tactic: v }))} />
                  <FilterSelect label="Severity" value={filters.severity} options={filterOptions.severity} onChange={(v) => setFilters((f) => ({ ...f, severity: v }))} />
                  <FilterSelect label="Operation" value={filters.operation} options={filterOptions.operation} onChange={(v) => setFilters((f) => ({ ...f, operation: v }))} />
                  <FilterSelect label="Target" value={filters.target} options={filterOptions.target} onChange={(v) => setFilters((f) => ({ ...f, target: v }))} />
                  <FilterSelect
                    label="Interest Group"
                    value={filters.interest_group}
                    options={filterOptions.interest_group}
                    onChange={(v) => setFilters((f) => ({ ...f, interest_group: v }))}
                  />
                  <FilterSelect
                    label="Main Victim"
                    value={filters.actual_main_victim}
                    options={filterOptions.actual_main_victim}
                    onChange={(v) => setFilters((f) => ({ ...f, actual_main_victim: v }))}
                  />
                  <FilterSelect
                    label="Intended Target"
                    value={filters.intended_primary_target}
                    options={filterOptions.intended_primary_target}
                    onChange={(v) => setFilters((f) => ({ ...f, intended_primary_target: v }))}
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6, opacity: 0.7 }}>DATE OF OCCURRENCE</div>
            <div style={{ display: "flex", gap: 4 }}>
              <input type="date" value={filters.from ?? ""} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value || undefined }))} style={dateInputStyle} />
              <input type="date" value={filters.to ?? ""} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value || undefined }))} style={dateInputStyle} />
            </div>
            <div style={{ marginTop: 4 }}>
              <MonthQuickFilter onPick={(bounds) => setFilters((f) => ({ ...f, ...bounds }))} />
            </div>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            {Object.values(filters).some(Boolean) && (
              <button onClick={() => setFilters({})} style={{ ...secondaryChipStyle, flex: 1 }}>
                Clear
              </button>
            )}
            <button
              onClick={() => setShowSearch(false)}
              style={{ ...secondaryChipStyle, flex: 1, background: "var(--signal-dim)", borderColor: "var(--signal)", fontWeight: 600 }}
            >
              Search
            </button>
          </div>

          <div style={{ fontSize: 11, color: loadState.error ? "#b91c1c" : "var(--text-muted)" }}>
            {loadState.loading
              ? "Searching…"
              : loadState.error
              ? `The search failed: ${loadState.error}`
              : `${geoIncidents.length.toLocaleString()} incidents match${incidents.length > geoIncidents.length ? ` on the map (${(incidents.length - geoIncidents.length).toLocaleString()} more have no map position)` : ""}${incidents.length >= 2000 ? " — the newest 2,000 are shown; narrow the dates or place for the rest" : ""}`}
          </div>
          {matchInfo && geoIncidents.length === 0 && (
            <div style={{ fontSize: 11.5, lineHeight: 1.45, background: "var(--signal-dim, #fef3c7)", border: "1px solid var(--border)", borderRadius: 6, padding: "8px 10px" }}>
              {matchInfo.matchingWithoutDates === 0 ? (
                <>No incidents match these filters, whatever the dates. Check the spelling of the place or category.</>
              ) : (
                <>
                  <b>{matchInfo.matchingWithoutDates.toLocaleString()}</b> incidents match without the dates
                  {matchInfo.firstDay && matchInfo.lastDay && <>, dated <b>{matchInfo.firstDay}</b> to <b>{matchInfo.lastDay}</b></>}.
                  {matchInfo.inDates > 0 && matchInfo.inDatesOnMap === 0 && <> {matchInfo.inDates.toLocaleString()} fall in these dates but none has a map position (latitude and longitude).</>}
                  {matchInfo.inDates > 0 && matchInfo.inDatesOnMap > 0 && <> {matchInfo.inDatesOnMap.toLocaleString()} in these dates are on the map: press Search again in a moment.</>}
                  {matchInfo.matchingWithoutDates > matchInfo.withReadableDate && (
                    <> {(matchInfo.matchingWithoutDates - matchInfo.withReadableDate).toLocaleString()} have a date that cannot be read{matchInfo.unreadableExamples.length ? <> (for example “{matchInfo.unreadableExamples.slice(0, 3).join("”, “")}”)</> : null}.</>
                  )}
                  {matchInfo.lastUploaded && <> Last upload: {matchInfo.lastUploaded.slice(0, 10)}.</>}
                </>
              )}
            </div>
          )}
        </div>
      )}
      {isAdmin && (
        <IconToggleButton
          active={showMapDefaults}
          top={222}
          title="Map Defaults"
          onClick={() => setShowMapDefaults((v) => !v)}
          icon={
            <>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </>
          }
        />
      )}
      {isAdmin && showMapDefaults && (
        <div
          style={{
            position: "absolute",
            top: 222,
            right: 54,
            zIndex: 1000,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: 12,
            boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
            width: 300,
            maxHeight: "calc(100% - 24px)",
            overflowY: "auto",
          }}
        >
          <MapDefaultsPanel compact />
        </div>
      )}
      {onNavigate && (
        <IconToggleButton
          active={showIncidentLog}
          top={264}
          title="Incident Log"
          onClick={() => setShowIncidentLog((v) => !v)}
          icon={
            <>
              <path d="M4 4h16v4H4z" />
              <path d="M4 10h16v4H4z" />
              <path d="M4 16h16v4H4z" />
            </>
          }
        />
      )}
      {onNavigate && showIncidentLog && (
        <div
          style={{
            position: "absolute",
            top: 264,
            right: 54,
            zIndex: 1000,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
            minWidth: 180,
            overflow: "hidden",
          }}
        >
          {(
            [
              { value: "search", label: "Search Incidents" },
              { value: "manual", label: "Enter Manually" },
              { value: "upload", label: "Upload Bulk" },
              { value: "manage", label: "Manage (Edit/Delete)" },
            ] as { value: "search" | "manual" | "upload" | "manage"; label: string }[]
          ).map((item) => (
            <button
              key={item.value}
              onClick={() => {
                onNavigate(item.value);
                setShowIncidentLog(false);
              }}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "9px 14px",
                fontSize: 12.5,
                background: "transparent",
                border: "none",
                color: "var(--text-primary)",
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {isAdmin && (
        <MapDefaultsLockButton
          map={mapInstance}
          top={306}
          locked={!!lockedPosition}
          onLock={(pos) => setLockedPosition(pos)}
          onUnlock={() => setLockedPosition(null)}
        />
      )}
      <IconToggleButton
        active={showMapAids}
        top={348}
        title="Compass & Scale"
        onClick={() => setShowMapAids((v) => !v)}
        icon={
          <>
            <circle cx="12" cy="12" r="10" />
            <path d="M16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88z" />
          </>
        }
      />
      {showMapAids && (
        <div
          style={{
            position: "absolute",
            top: 348,
            right: 54,
            zIndex: 1000,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: 12,
            boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
            width: 240,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, cursor: "pointer" }}>
            <input type="checkbox" checked={scaleEnabled} onChange={(e) => setScaleEnabled(e.target.checked)} />
            Show scale line
          </label>

          <div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, cursor: "pointer", marginBottom: compassEnabled ? 10 : 0 }}>
              <input type="checkbox" checked={compassEnabled} onChange={(e) => setCompassEnabled(e.target.checked)} />
              Show compass
            </label>
            {compassEnabled && (
              <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
                {(["arrow", "rose4", "rose8", "circle"] as CompassStyle[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => setCompassStyle(s)}
                    title={s}
                    style={{
                      padding: 0,
                      background: "transparent",
                      border: `2px solid ${compassStyle === s ? "var(--signal)" : "transparent"}`,
                      borderRadius: "50%",
                      cursor: "pointer",
                    }}
                  >
                    <Compass style={s} size={40} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {showExport && (
        <div
          style={{
            position: "absolute",
            top: 138,
            right: 54,
            zIndex: 1000,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: 12,
            boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
            width: 220,
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div className="eyebrow">EXPORT DATA</div>
          <button onClick={exportExcel} disabled={exportingExcel} style={secondaryChipStyle}>
            {exportingExcel ? "Exporting…" : "Export as Excel (all matches)"}
          </button>
          <button onClick={exportPng} disabled={exportingPng} style={secondaryChipStyle}>
            {exportingPng ? "Capturing…" : "Export map as PNG"}
          </button>
          <button onClick={exportGif} disabled={!!gifProgress} style={secondaryChipStyle}>
            {gifProgress
              ? gifProgress.phase === "capturing"
                ? `Capturing frame ${gifProgress.current}/${gifProgress.total}…`
                : `Encoding… ${Math.round(gifProgress.current * 100)}%`
              : "Export map as GIF (animated routes)"}
          </button>
          {gifError && <div style={{ fontSize: 10.5, color: "var(--critical)" }}>{gifError}</div>}
        </div>
      )}
      {showLegend && (
        <MapLegend
          iconMode={iconMode}
          counts={categoryCounts}
          hiddenCats={hiddenCats}
          onToggleCat={(label) => setHiddenCats((h) => { const n = new Set(h); if (n.has(label)) n.delete(label); else n.add(label); return n; })}
          incidentsVisible={incidentsVisible}
          liveKeys={liveKeys}
          liveState={liveState}
          control={controlOn.map((code) => ({ key: `control:${code}`, label: controlRows.find((r) => r.key === `control:${code}`)?.label ?? code, factions: control.layers.filter((l) => l.country === code) }))}
          hiddenLive={hiddenLive}
          onToggleLive={(k) => setHiddenLive((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
          onClose={() => setShowLegend(false)}
        />
      )}
    </div>
  );
}

/** Bottom-left floating key for the shaped/colored incident icons — plain
 *  positioned HTML, deliberately NOT a MapContainer child (map layer
 *  components and arbitrary UI don't mix well as Leaflet-pane siblings). */
/**
 * Keeps a crash inside the map (a mapping library failing on a sudden change of thousands of markers) from taking
 * down the whole Trends & Patterns view: the map is drawn again by itself, with the same searches and settings (they
 * live outside it), and a note gives the error's details so it can be reported. A second crash within a few seconds
 * stops redrawing and waits for "Redraw the map".
 */
class MapErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; attempt: number; last: number; caught: Error | null; dismissed: boolean }> {
  state = { error: null as Error | null, attempt: 0, last: 0, caught: null as Error | null, dismissed: false };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("[map] crashed and was redrawn", error);
    const now = Date.now();
    const repeated = now - this.state.last < 4000;
    this.setState({ last: now, caught: error, dismissed: false });
    if (!repeated) setTimeout(() => this.setState((s) => ({ error: null, attempt: s.attempt + 1 })), 50);
  }
  render() {
    const { error, attempt, caught, dismissed } = this.state;
    return (
      <>
        {!error && <Fragment key={attempt}>{this.props.children}</Fragment>}
        {(error || (attempt > 0 && !dismissed)) && (
          <div style={{ position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)", zIndex: 1200, background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 12px", boxShadow: "0 4px 16px rgba(19,23,34,0.15)", fontSize: 12, maxWidth: 520 }}>
            {error ? <b>The map stopped. </b> : <b>The map was redrawn after an error. </b>}
            {error ? (
              <button onClick={() => this.setState((s) => ({ error: null, attempt: s.attempt + 1 }))} style={{ marginLeft: 6, fontSize: 12, cursor: "pointer" }}>
                Redraw the map
              </button>
            ) : (
              <button onClick={() => this.setState({ dismissed: true })} title="Close" style={{ marginLeft: 6, fontSize: 12, cursor: "pointer", background: "none", border: "none" }}>✕</button>
            )}
            <details style={{ marginTop: 4 }}>
              <summary style={{ cursor: "pointer", color: "var(--text-muted)" }}>Details (for support)</summary>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 10.5, margin: "4px 0 0", maxHeight: 160, overflow: "auto" }}>{`${(error ?? caught)?.message ?? ""}\n${(error ?? caught)?.stack?.split("\n").slice(1, 9).join("\n") ?? ""}`}</pre>
            </details>
          </div>
        )}
      </>
    );
  }
}

/** A single named icon button on the map's right edge that toggles a panel's
 *  visibility — stays highlighted while its panel is open so it doubles as a
 *  status indicator, not just a trigger. */
function IconToggleButton({
  active,
  top,
  title,
  onClick,
  icon,
}: {
  active: boolean;
  top: number;
  title: string;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={active ? `Hide ${title}` : `Show ${title}`}
      style={{
        position: "absolute",
        top,
        right: 12,
        zIndex: 1000,
        width: 34,
        height: 34,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: active ? "var(--signal-dim)" : "var(--panel)",
        border: `1px solid ${active ? "var(--signal)" : "var(--border)"}`,
        borderRadius: 8,
        boxShadow: "0 4px 16px rgba(19,23,34,0.12)",
        cursor: "pointer",
      }}
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--text-primary)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {icon}
      </svg>
    </button>
  );
}

/**
 * The map's legend: incident categories (actor or tactic, as the icons show) and the live layers switched on, each
 * with its colour and count; a click on a row hides or shows it on the map. Opens with the map; closed from its ✕ or
 * the Legend button on the right.
 */
function MapLegend({
  iconMode, counts, hiddenCats, onToggleCat, incidentsVisible, liveKeys, liveState, hiddenLive, onToggleLive, onClose, control = [],
}: {
  control?: { key: string; label: string; factions: ControlLayer[] }[];
  iconMode: "actor" | "tactic";
  counts: Map<string, number>;
  hiddenCats: Set<string>;
  onToggleCat: (label: string) => void;
  incidentsVisible: boolean;
  liveKeys: string[];
  liveState: Record<string, { points: { length: number } | null; loading: boolean }>;
  hiddenLive: Set<string>;
  onToggleLive: (key: string) => void;
  onClose: () => void;
}) {
  const entries =
    iconMode === "actor"
      ? [
          ...ACTOR_CATEGORIES.map((c) => ({ color: c.color, label: c.label, shape: c.shape as IconGlyph })),
          // The master taxonomy's other categories (political, protests, health, accidents, natural hazards), by sector.
          ...["POL", "PRO", "HLT", "ACC", "NAT"].map((k) => ({ color: BY_SECTOR_CODE[k].color, label: BY_SECTOR_CODE[k].label, shape: BY_SECTOR_CODE[k].shape as IconGlyph })),
          { color: OTHER_CATEGORY.color, label: OTHER_CATEGORY.label, shape: OTHER_CATEGORY.shape as IconGlyph }]
      : [...TACTIC_CATEGORIES.map((c) => ({ color: "#475569", label: c.label, shape: c.glyph as IconGlyph })), { color: "#475569", label: OTHER_TACTIC.label, shape: OTHER_TACTIC.glyph as IconGlyph }];
  // One row per category label (several patterns can share a label), the ones with incidents first.
  const rows = [...new Map(entries.map((e) => [e.label, e])).values()].sort((x, y) => (counts.get(y.label) ?? 0) - (counts.get(x.label) ?? 0));
  const live = KIT_LAYERS.filter((d) => liveKeys.includes(d.key));
  const rowStyle = (off: boolean): React.CSSProperties => ({ display: "flex", alignItems: "center", gap: 7, padding: "3px 4px", borderRadius: 4, cursor: "pointer", opacity: off ? 0.4 : 1, background: "none", border: "none", width: "100%", textAlign: "left", color: "inherit", font: "inherit" });
  return (
    <div
      style={{ position: "absolute", bottom: 12, left: 12, zIndex: 1000, background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, padding: "10px 12px", boxShadow: "0 4px 16px rgba(19,23,34,0.12)", fontSize: 11.5, width: 240, maxHeight: "60%", overflowY: "auto" }}
    >
      <div style={{ display: "flex", alignItems: "center", marginBottom: 6 }}>
        <span className="eyebrow" style={{ flex: 1 }}>{iconMode === "actor" ? "INCIDENTS BY ACTOR" : "INCIDENTS BY TACTIC"}</span>
        <button onClick={onClose} title="Close the legend" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", fontSize: 13 }}>✕</button>
      </div>
      {!incidentsVisible && <div style={{ color: "var(--text-muted)", marginBottom: 4 }}>Incidents are switched off on this map.</div>}
      {rows.map((c) => {
        const n = counts.get(c.label) ?? 0;
        const off = hiddenCats.has(c.label);
        return (
          <button key={c.label} style={rowStyle(off)} onClick={() => onToggleCat(c.label)} title={off ? "Show on the map" : "Hide from the map"}>
            <span style={{ width: 12, height: 16, flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: pinSvg(c, 12, 1) }} />
            <span style={{ flex: 1, textDecoration: off ? "line-through" : "none" }}>{c.label}</span>
            <span style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{n.toLocaleString()}</span>
          </button>
        );
      })}
      {live.length > 0 && (
        <>
          <div className="eyebrow" style={{ margin: "10px 0 6px" }}>LIVE LAYERS</div>
          {live.map((d) => {
            const st = liveState[d.key];
            const off = hiddenLive.has(d.key);
            return (
              <button key={d.key} style={rowStyle(off)} onClick={() => onToggleLive(d.key)} title={off ? "Show on the map" : "Hide from the map"}>
                <span style={{ width: 10, height: 10, borderRadius: "50%", background: d.color, border: "1px solid rgba(0,0,0,0.4)", flexShrink: 0 }} />
                <span style={{ flex: 1, textDecoration: off ? "line-through" : "none" }}>{d.label}</span>
                <span style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{st?.loading && !st.points ? "…" : (st?.points?.length ?? 0).toLocaleString()}</span>
              </button>
            );
          })}
        </>
      )}
      {control.length > 0 && (
        <>
          <div className="eyebrow" style={{ margin: "10px 0 6px" }}>TERRITORIAL CONTROL</div>
          {control.map((c) => {
            const off = hiddenLive.has(c.key);
            return (
              <div key={c.key}>
                <button style={rowStyle(off)} onClick={() => onToggleLive(c.key)} title={off ? "Show on the map" : "Hide from the map"}>
                  <span style={{ flex: 1, fontWeight: 600, textDecoration: off ? "line-through" : "none" }}>{c.label.replace("Territorial control: ", "")}</span>
                </button>
                {!off &&
                  c.factions.map((f) => (
                    <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 7, padding: "1px 4px 1px 14px" }}>
                      <span style={{ width: 12, height: 9, borderRadius: 2, background: f.color, opacity: 0.8, flexShrink: 0 }} />
                      <span style={{ flex: 1 }}>{f.name}</span>
                    </div>
                  ))}
              </div>
            );
          })}
          <div style={{ color: "var(--text-muted)", fontSize: 10.5, padding: "3px 4px 0 14px" }}>Solid fill: control · dashed: contested</div>
        </>
      )}
      <div style={{ color: "var(--text-muted)", fontSize: 10.5, marginTop: 6 }}>Click a row to hide or show it. Hover a dot or area for its details.</div>
    </div>
  );
}

function FilterSelect({ label, value, options, onChange }: { label: string; value?: string; options: string[]; onChange: (v: string | undefined) => void }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)} style={selectStyle}>
      <option value="">{label}: All</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

function chipStyle(active: boolean): React.CSSProperties {
  return {
    fontSize: 11,
    padding: "4px 8px",
    borderRadius: 5,
    border: `1px solid ${active ? "var(--signal)" : "var(--border)"}`,
    background: active ? "var(--signal-dim)" : "transparent",
    color: "var(--text-primary)",
    cursor: "pointer",
    flex: 1,
  };
}
const primaryChipStyle: React.CSSProperties = {
  fontSize: 12,
  padding: "6px 10px",
  borderRadius: 6,
  border: "1px solid var(--signal)",
  background: "var(--signal-dim)",
  color: "var(--text-primary)",
  cursor: "pointer",
  fontWeight: 600,
};
const secondaryChipStyle: React.CSSProperties = {
  fontSize: 11,
  padding: "4px 8px",
  borderRadius: 5,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text-muted)",
  cursor: "pointer",
  flex: 1,
};
const hintStyle: React.CSSProperties = { fontSize: 11, color: "var(--text-muted)" };
const selectStyle: React.CSSProperties = {
  fontSize: 11.5,
  padding: "5px 8px",
  borderRadius: 5,
  border: "1px solid var(--border)",
  background: "var(--panel)",
  color: "var(--text-primary)",
  width: "100%",
};
const dateInputStyle: React.CSSProperties = { ...selectStyle, flex: 1 };
const colorInputStyle: React.CSSProperties = {
  width: 22,
  height: 22,
  padding: 0,
  border: "1px solid var(--border)",
  borderRadius: 4,
  cursor: "pointer",
  flexShrink: 0,
};
const largeColorInputStyle: React.CSSProperties = { ...colorInputStyle, width: 30, height: 26 };
