import { taxonomyColor, taxonomyLabel } from "../taxonomy";
import { categoryOfShape, CATEGORY_BY_CODE, asCategory, type CategoryCode } from "../categories";
import { STANDING_HOTSPOTS } from "../standingHotspots";
import { classifyIncident } from "./actorTheme";
import { Activity, AlertTriangle, CloudRain, Cloud, WifiOff, Crosshair, Anchor, Bell, Bug, Cable, CloudLightning, Flame, Flag, Landmark, HeartPulse, MapPin, Navigation, Network, Send, Plane, Radar, Radiation, Radio, Satellite, Shield, Siren, Telescope, Tv, Waypoints, type LucideIcon, Skull } from "lucide-react";
import { api, type LiveLayerCollection, type LiveLayerFeature, type SituationEvent, type IncidentItem, type EscalationIncident } from "../api";

/**
 * The Live OSINT map's data layers — every feed the Lens draws as points (hazards, conflict and escalation, network,
 * aviation, maritime, media, space, your incidents) — in one module, so the Trends & Patterns map and the dashboards
 * can draw exactly the same layers as Live OSINT.
 */

/** Incidents fetched for the "My Incidents" layer: the latest 2,000 by default, or everything on demand. */
let myIncidentsLimit = 2000;
export const getMyIncidentsLimit = () => myIncidentsLimit;
export const setMyIncidentsLimit = (n: number) => {
  myIncidentsLimit = n;
};

/** Map points for humanitarian or political events; bigger for higher severity, labelled with their sourcing. */
export function situationPoints(events: SituationEvent[], layerKey: string, color: string): GlobePoint[] {
  return events.map((e) => {
    const category = asCategory(e.masterCategory ?? null) ?? undefined;
    const cat = (category && CATEGORY_BY_CODE[category].label) || taxonomyLabel(e.taxonomy);
    return {
      category,
      id: `sit:${e.id}`,
      layerKey,
      lat: e.lat,
      lng: e.lon,
      // Each marker in its category's colour (taxonomy.ts), so a crash, a murder and a flood read apart at a glance.
      color: category ? CATEGORY_BY_CODE[category].color : taxonomyColor(e.taxonomy, color),
      size: e.severity === 3 ? 0.26 : e.severity === 2 ? 0.18 : 0.12,
      title: `${e.priority ?? `S${e.severity}`} · ${cat ? `${cat} · ` : ""}${e.incidentTypeLabel ?? e.typeLabel}: ${e.place ? `${e.place}, ` : ""}${e.countryName}`,
      subtitle: `${e.summary} (${e.lastDate}${e.firstDate !== e.lastDate ? `, first reported ${e.firstDate}` : ""}; ${e.confidence === "confirmed" ? `${e.outlets} outlets` : "single source"}${e.precision === "country" ? "; placed at the country's centre" : ""})`,
      time: e.lastDate,
      url: e.sources[0]?.url ?? null,
      details: e.summary,
    };
  });
}

export interface GlobePoint {
  id: string;
  layerKey: string;
  lat: number;
  lng: number;
  color: string;
  size: number;
  title: string;
  subtitle: string;
  time: string | null;
  url: string | null;
  actor?: string;
  details?: string;
  /** An incident's master category (categories.ts): drawn as that category's small teardrop pin, not a dot. */
  category?: CategoryCode;
  /** Conflict Escalation only — see Map3D.tsx's own field of the same name.
   *  Undefined on every other layer. */
  escalationLevel?: "watch" | "elevated" | "critical";
  /** Conflict Escalation only: a terrorist attack, drawn as a black triangle edged in its level's colour. */
  terrorism?: boolean;
  /** Aircraft only: heading in degrees from north, to turn the plane symbol. */
  heading?: number;
  /** Conflict Escalation only — used to fetch the full evidence/source-link
   *  list for this country on click. Undefined on every other layer. */
  countryCode?: string;
  /** Conflict Escalation only — how many source links the evidence
   *  endpoint has for this country's current window. Undefined elsewhere. */
  evidenceCount?: number;
  /** Conflict Escalation only — the full incident record (criteria,
   *  indicators with quotes, sources), shown in the detail panel. */
  incident?: EscalationIncident;
}

export type LayerGroup = "Natural Hazards" | "Threats & Intel" | "Network Intel" | "Aviation" | "Maritime" | "Space Tracking" | "My Data" | "Media";


export interface LayerDef {
  key: string;
  label: string;
  group: LayerGroup;
  color: string;
  icon: LucideIcon;
  fetcher: () => Promise<GlobePoint[]>;
}

export function fromGateway(color: string, label: string, predicate?: (f: LiveLayerFeature) => boolean) {
  return (collection: LiveLayerCollection): GlobePoint[] =>
    collection.features
      .filter((f) => (predicate ? predicate(f) : true))
      .map((f: LiveLayerFeature) => ({
        id: f.properties.id,
        layerKey: label,
        lat: f.geometry.coordinates[1],
        lng: f.geometry.coordinates[0],
        color,
        // The reference platform's own points render as tiny flat 2D circles (roughly 3-9px,
        // via MapLibre) — three-globe's pointsData markers are real 3D
        // discs, which read as chunky next to that at any size much above
        // this. Kept small and in a narrow range on purpose to match that
        // crisp, minimal feel rather than the bigger default scale.
        size: 0.1 + f.properties.intensity * 0.16,
        ...(typeof f.properties.heading === "number" ? { heading: f.properties.heading } : {}),
        title: f.properties.title,
        subtitle: `${f.properties.intensityLabel}${f.properties.detail ? ` — ${f.properties.detail}` : ""}`,
        time: f.properties.time,
        url: f.properties.url,
      }));
}

/** What the satellite layer shows: one fire day, or every fire from the range start up to a day. Read by its poll, and set by the timeline. */
export type FireView = { mode: "day"; date: string } | { mode: "range"; from: string; to: string };
export const fireViewRef: { current: FireView | null } = { current: null };
/** Receives each view's raw collection, so the flat map can draw heat and framed popups from it. */
export const fireSinkRef: { current: ((c: LiveLayerCollection, cells: boolean) => void) | null } = { current: null };
/** Loads one fire view from the stored history. Range views come back as ~5 km cells. */
export async function fetchFireView(view: FireView): Promise<{ collection: LiveLayerCollection; cells: boolean }> {
  if (view.mode === "day") return { collection: await api.getFireHistoryDay(view.date), cells: false };
  return { collection: await api.getFireHistoryRange(view.from, view.to), cells: true };
}

const ALL_LAYER_DEFS: LayerDef[] = [
  { key: "earthquakes", label: "Earthquakes", group: "Natural Hazards", color: "#ff5d5d", icon: Activity, fetcher: async () => fromGateway("#ff5d5d", "Earthquakes")(await api.getLiveEarthquakes()) },
  // Both real rows below share NASA EONET's own event feed, split by the
  // category EONET itself already assigns each event (see the backend's
  // classifyNaturalEvent()) — matching the reference platform's real "NATURAL HAZARDS"
  // flyout (EARTHQUAKES / ACTIVE FIRES / SEVERE WEATHER), confirmed
  // directly from a screenshot of its actual flyout rather than assumed.
  {
    key: "active-fires",
    label: "Wildfires (NASA EONET)",
    group: "Natural Hazards",
    color: "#ffb020",
    icon: Flame,
    fetcher: async () => fromGateway("#ffb020", "Wildfires (NASA EONET)", (f) => f.properties.naturalHazardCategory === "wildfire")(await api.getLiveNaturalEvents()),
  },
  // Rain radar and infrared clouds (RainViewer), drawn as map imagery on the flat map; see WeatherTiles.
  { key: "rain-radar", label: "Rain Radar", group: "Natural Hazards", color: "#60a5fa", icon: CloudRain, fetcher: async () => [] },
  { key: "live-clouds", label: "Live Clouds (Infrared)", group: "Natural Hazards", color: "#cbd5e1", icon: Cloud, fetcher: async () => [] },
  {
    key: "severe-weather",
    label: "Severe Weather",
    group: "Natural Hazards",
    color: "#4fd1ff",
    icon: CloudLightning,
    fetcher: async () => fromGateway("#4fd1ff", "Severe Weather", (f) => f.properties.naturalHazardCategory === "severe-weather")(await api.getLiveNaturalEvents()),
  },
  // Four real rows below match the reference platform's own "THREATS & INTEL" flyout
  // (confirmed directly from a screenshot: NUCLEAR FACILITIES / GLOBAL
  // INCIDENTS / LIVE ALERT PINS / GDELT EVENTS), each backed by genuinely
  // real, sourced data rather than a guess at what the reference platform's own numbers
  // mean:
  {
    key: "nuclear-facilities",
    label: "Nuclear Facilities",
    group: "Threats & Intel",
    color: "#7CFC00",
    icon: Radiation,
    fetcher: async () => fromGateway("#7CFC00", "Nuclear Facilities")(await api.getLiveNuclearFacilities()),
  },
  // ACLED (the obvious real source for a broad "global incidents" feed)
  // is deliberately not used here — its EULA bars a commercial entity
  // from using it in the entity's own dashboard without a paid corporate
  // license (checked directly against acleddata.com/eula), which is
  // exactly this app's situation. This is a second, differently-scoped
  // GDELT query instead — see the backend's /global-incidents route
  // comment for the exact query — still real, still keyless, no
  // licensing conflict.
  // Not live data: a curated list of long-running flashpoints (see standingHotspots.ts), so the map shows where to
  // look on a quiet day. Live, verified escalations are the alert layers; nothing here is an alert.
  {
    key: "standing-hotspots",
    label: "Standing Hotspots",
    group: "Threats & Intel",
    color: "#c084fc",
    icon: Flag,
    fetcher: async () =>
      STANDING_HOTSPOTS.map((h) => ({
        id: `hotspot-${h.id}`,
        layerKey: "Standing Hotspots",
        lat: h.lat,
        lng: h.lon,
        color: "#c084fc",
        size: 0.26,
        title: h.name,
        subtitle: `Standing hotspot (reference, not a live alert) — ${h.note}`,
        time: null,
        url: null,
      })),
  },
  {
    key: "global-incidents",
    label: "Threats & Tensions (GDELT)",
    group: "Threats & Intel",
    color: "#ff9d4f",
    icon: Siren,
    fetcher: async () => fromGateway("#ff9d4f", "Threats & Tensions (GDELT)")(await api.getLiveGlobalIncidents()),
  },
  {
    key: "live-alert-pins",
    label: "Live Alert Pins",
    group: "Threats & Intel",
    color: "#ffd23f",
    icon: Bell,
    fetcher: async () => {
      // Same real per-query alert data "My Alerts" always used (see
      // below) — regrouped and relabeled here to match the reference platform's real
      // "Live Alert Pins" row living under Threats & Intel rather than a
      // separate "My Data" group. Also pulls in the unscoped (query_id
      // NULL) escalation-incident alerts from escalationIncidents.ts — a
      // standing Africa-wide watch that isn't tied to any saved query, so
      // it wouldn't otherwise show up here at all.
      const queries = await api.getQueries();
      const perQuery = await Promise.allSettled([
        ...queries.map((q) => api.getAlerts({ query_id: q.id, status: "open" })),
        api.getAlerts({ unscoped: "1", status: "open" }),
      ]);
      const rows = perQuery.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      const out: GlobePoint[] = [];
      for (const r of rows) {
        if (r.geo_lat == null || r.geo_lng == null) continue;
        out.push({
          id: r.id,
          layerKey: "Live Alert Pins",
          lat: r.geo_lat,
          lng: r.geo_lng,
          color: "#ffd23f",
          size: 0.18,
          title: r.title,
          subtitle: r.geo_label ?? r.level,
          time: r.created_at,
          url: null,
        });
      }
      return out;
    },
  },
  { key: "conflict-events", label: "Fighting & Attacks (GDELT)", group: "Threats & Intel", color: "#7c9cff", icon: AlertTriangle, fetcher: async () => fromGateway("#7c9cff", "Fighting & Attacks (GDELT)")(await api.getLiveConflictEvents()) },
  // Active conflict: countries with organised violence recorded by UCDP in the last 90 days, graded by killed.
  // Drawn from the active-conflict data (see the active-conflicts effect), so this adds no points of its own.
  {
    key: "active-conflicts",
    label: "Active Conflicts (UCDP)",
    group: "Threats & Intel",
    color: "#7e62d0",
    icon: AlertTriangle,
    fetcher: async () => [],
  },
  // Flagged escalation incidents (backend: escalationIncidents.ts) — one
  // marker per incident, placed where the reporting says the event happened.
  // Each one is the product of reports coded against the written codebook
  // — articles read in full, or, until that happens, headlines matched by
  // fixed rules (the panel then says "preliminary"); it shows the criteria met, the
  // indicators with their supporting quotes, the sources, and how precisely
  // the incident is located.
  {
    key: "conflict-escalation",
    label: "Conflict Escalation",
    group: "Threats & Intel",
    color: "#ff9d4f",
    icon: AlertTriangle,
    // Built directly rather than through fromGateway() — this is the one
    // layer that needs a per-point field (escalationLevel) fromGateway's
    // fixed output shape doesn't carry, since it drives the warning-icon
    // treatment and severity coloring in Map3D.tsx.
    fetcher: async () => {
      const collection = await api.getConflictEscalation();
      return collection.features.map((f) => {
        const level = f.properties.escalationLevel ?? "elevated";
        return {
          id: f.properties.id,
          layerKey: "Conflict Escalation",
          lat: f.geometry.coordinates[1],
          lng: f.geometry.coordinates[0],
          color: level === "critical" ? "#ff5d5d" : level === "watch" ? "#c9a227" : "#ff9d4f",
          // Bigger and pinned to a fixed size per level (not intensity-
          // scaled like the point layers) — this is meant to read as a
          // deliberate warning marker, not just another dot in the swarm.
          size: level === "critical" ? 0.4 : level === "watch" ? 0.24 : 0.3,
          title: f.properties.title,
          subtitle: [taxonomyLabel(f.properties.incident?.category) && `${f.properties.incident?.masterLabel ?? [...new Set((f.properties.incident?.categories ?? []).map(taxonomyLabel).filter(Boolean))].join(" · ")}${f.properties.incident?.incidentType ? ` · ${f.properties.incident.incidentType}` : ""}${f.properties.incident?.priority ? ` (${f.properties.incident.priority})` : ""}`, f.properties.detail].filter(Boolean).join(" — "),
          time: f.properties.time,
          url: f.properties.url,
          escalationLevel: level,
          countryCode: f.properties.countryCode,
          evidenceCount: f.properties.evidenceCount,
          incident: f.properties.incident,
          terrorism: !!f.properties.incident?.terrorism,
        };
      });
    },
  },
  // Terrorist attacks only: the escalation incidents flagged as terrorism (UN-listed groups, or coded as a terrorist
  // attack), for a map of them alone. They also show among the escalation markers, as black triangles.
  {
    key: "terrorist-attacks",
    label: "Terrorist Attacks",
    group: "Threats & Intel",
    color: "#ff3d3d",
    icon: Skull,
    fetcher: async () => {
      const collection = await api.getConflictEscalation();
      return collection.features
        .filter((f) => f.properties.incident?.terrorism)
        .map((f) => {
          const level = f.properties.escalationLevel ?? "elevated";
          return {
            id: `terror:${f.properties.id}`,
            layerKey: "Terrorist Attacks",
            lat: f.geometry.coordinates[1],
            lng: f.geometry.coordinates[0],
            color: "#ff3d3d",
            size: level === "critical" ? 0.4 : level === "watch" ? 0.24 : 0.3,
            title: f.properties.title,
            subtitle: f.properties.detail,
            time: f.properties.time,
            url: f.properties.url,
            escalationLevel: level,
            countryCode: f.properties.countryCode,
            evidenceCount: f.properties.evidenceCount,
            incident: f.properties.incident,
            terrorism: true,
          };
        });
    },
  },
  // Deliberately separate from GDELT Events above — GDELT is a real-time,
  // unverified news-mention feed; this is UCDP's own academically-coded
  // Georeferenced Event Dataset (CC BY 4.0, verified commercial-safe), with
  // a real best-estimate death toll per event. Needs UCDP_API_TOKEN set
  // server-side (see bindings.ts) — until then this layer just comes back
  // empty rather than erroring the whole poll loop.
  {
    key: "ucdp-conflict-events",
    label: "Conflict Events (UCDP)",
    group: "Threats & Intel",
    color: "#ff6b6b",
    icon: Siren,
    fetcher: async () => fromGateway("#ff6b6b", "Conflict Events (UCDP)")(await api.getLiveUcdpConflictEvents()),
  },
  // Satellite fire detections from NASA FIRMS (VIIRS), last 24 hours over the Horn of Africa and Sudan. Unlike the
  // EONET wildfire list above, these are individual satellite detections, updated every few hours.
  {
    key: "firms-fires",
    label: "Fire Detections (NASA FIRMS)",
    group: "Natural Hazards",
    color: "#ff7a1a",
    icon: Flame,
    fetcher: async () => {
      const view = fireViewRef.current;
      if (!view) return [];
      const { collection, cells } = await fetchFireView(view);
      fireSinkRef.current?.(collection, cells);
      return fromGateway("#ff7a1a", "Fire Detections (NASA FIRMS)")(collection);
    },
  },
  // The reference platform's own real "NETWORK INTEL" group (confirmed from a screenshot:
  // a dedicated rail icon, separate from Threats & Intel, with rows LIVE
  // MALWARE and BOTNET C2 SERVERS) — Botnet C2 Servers moves here from
  // Threats & Intel to match.
  {
    key: "malware-infrastructure",
    label: "Botnet C2 Servers",
    group: "Network Intel",
    color: "#ff4fa3",
    icon: Shield,
    fetcher: async () => fromGateway("#ff4fa3", "Botnet C2 Infrastructure")(await api.getLiveMalwareInfrastructure()),
  },
  // "Live Malware" — real ThreatFox IOC data, geolocated via a
  // periodically-refreshed GeoLite2 country lookup. Both pieces need a
  // registered credential (abuse.ch Auth-Key, MaxMind license key) that
  // can't be fabricated — this fetcher is wired in once those are set as
  // Worker secrets and the backend route exists; see the backend's
  // liveLayers.ts for the current status of that route.
  {
    key: "live-malware",
    label: "Live Malware",
    group: "Network Intel",
    color: "#ff3d3d",
    icon: Bug,
    fetcher: async () => fromGateway("#ff3d3d", "Live Malware")(await api.getLiveMalware()),
  },
  // Three real, sourced categories rather than the reference platform's full four — see
  // classifyAviation() on the backend (liveLayers.ts) for exactly what
  // each one can and can't actually tell apart, and why "Private Jets"
  // specifically isn't split out from general aviation (it would need a
  // per-aircraft type lookup, infeasible at this data volume on an
  // anonymous, rate-limited OpenSky quota). All three share the same
  // underlying OpenSky fetch — the backend's own cache (15 min TTL, one
  // shared entry for every viewer) means three client-side calls to the
  // same endpoint don't cost three times the upstream credit budget.
  {
    key: "air-traffic-commercial",
    label: "Commercial Airliners",
    group: "Aviation",
    color: "#2fe0c8",
    icon: Plane,
    fetcher: async () => fromGateway("#2fe0c8", "Commercial Flights", (f) => f.properties.aviationClass === "commercial")(await api.getLiveAirTraffic()),
  },
  {
    key: "air-traffic-private",
    label: "General Aviation",
    group: "Aviation",
    color: "#00E676",
    icon: Plane,
    fetcher: async () => fromGateway("#00E676", "Private Aircraft", (f) => f.properties.aviationClass === "private")(await api.getLiveAirTraffic()),
  },
  {
    key: "air-traffic-jets",
    label: "Business Jets",
    group: "Aviation",
    color: "#FF9F1C",
    icon: Plane,
    fetcher: async () => fromGateway("#FF9F1C", "Private Jets", (f) => f.properties.aviationClass === "jet")(await api.getLiveAirTraffic()),
  },
  {
    key: "air-traffic-military",
    label: "Military Aircraft",
    group: "Aviation",
    color: "#FF3D3D",
    icon: Shield,
    fetcher: async () => fromGateway("#FF3D3D", "Military Aircraft", (f) => f.properties.aviationClass === "military")(await api.getLiveAirTraffic()),
  },
  {
    key: "maritime",
    // The reference platform's own real label for this layer (a screenshot of its
    // MARITIME group flyout shows "MARITIME / NAVAL" as the one row) —
    // this app's data is still the same real static reference set (major
    // ports, naval bases, shipping chokepoints), just named to match.
    label: "Maritime / Naval",
    group: "Maritime",
    color: "#3fd0ff",
    icon: Anchor,
    fetcher: async () => fromGateway("#3fd0ff", "Maritime")(await api.getLiveMaritime()),
  },
  {
    key: "cable-landing-points",
    // The point half of the submarine-cables layer — the line half
    // (colored cable routes) is a separate rail toggle above the groups,
    // matching how "Maritime Lines" works alongside this same group. See
    // api.getSubmarineCables's comment for the OSM-vs-TeleGeography
    // sourcing note.
    label: "Cable Landing Points",
    group: "Maritime",
    color: "#e0e0e0",
    icon: Cable,
    fetcher: async () => fromGateway("#e0e0e0", "Cable Landing Points")((await api.getSubmarineCables()).landingPoints),
  },
  {
    key: "ais-vessels",
    // Real live vessel positions from AISstream.io's global AIS feed (see
    // AISSTREAM_API_KEY's comment in bindings.ts) — distinct from the static
    // "Maritime / Naval" reference layer above (ports/bases/chokepoints).
    label: "Live Vessels (AIS)",
    group: "Maritime",
    color: "#ffb443",
    icon: Waypoints,
    fetcher: async () => fromGateway("#ffb443", "Live Vessels")(await api.getLiveAisVessels()),
  },
  // Real satellite positions computed from CelesTrak's own orbital elements
  // (SGP4 propagation on the backend — see satelliteCategory on
  // liveLayers.ts's /satellites route for exactly which real CelesTrak
  // group(s) back each category below). "All Satellites" is every
  // satellite the shared fetch returns, not a separate larger catalog —
  // propagating CelesTrak's full active-satellite catalog on every refresh
  // was judged too expensive for this Worker's CPU budget and too dense to
  // read on the globe (see the backend comment for the full reasoning), so
  // this is real, sourced data at an honestly bounded scope rather than a
  // claim to track every catalogued object in orbit. All six share one
  // upstream fetch via the backend's own 2-min shared cache.
  {
    key: "satellites-all",
    label: "All Satellites",
    group: "Space Tracking",
    color: "#9d7bff",
    icon: Satellite,
    fetcher: async () => fromGateway("#9d7bff", "Satellites")(await api.getLiveSatellites()),
  },
  {
    key: "satellites-starlink-comms",
    label: "Starlink / Comms",
    group: "Space Tracking",
    color: "#4fd1ff",
    icon: Radio,
    fetcher: async () => fromGateway("#4fd1ff", "Starlink / Comms", (f) => f.properties.satelliteCategory === "starlink-comms")(await api.getLiveSatellites()),
  },
  {
    key: "satellites-military-intel",
    label: "Military / Intel",
    group: "Space Tracking",
    color: "#FF3D3D",
    icon: Shield,
    fetcher: async () => fromGateway("#FF3D3D", "Military / Intel", (f) => f.properties.satelliteCategory === "military-intel")(await api.getLiveSatellites()),
  },
  {
    key: "satellites-gps-nav",
    label: "GPS / Navigation",
    group: "Space Tracking",
    color: "#00E676",
    icon: Navigation,
    fetcher: async () => fromGateway("#00E676", "GPS / Navigation", (f) => f.properties.satelliteCategory === "gps-nav")(await api.getLiveSatellites()),
  },
  {
    key: "satellites-earth-observation",
    label: "Earth Observation",
    group: "Space Tracking",
    color: "#ffb020",
    icon: Activity,
    fetcher: async () => fromGateway("#ffb020", "Earth Observation", (f) => f.properties.satelliteCategory === "earth-observation")(await api.getLiveSatellites()),
  },
  {
    key: "satellites-stations-telescopes",
    label: "Stations / Telescopes",
    group: "Space Tracking",
    color: "#ffd23f",
    icon: Telescope,
    fetcher: async () => fromGateway("#ffd23f", "Stations / Telescopes", (f) => f.properties.satelliteCategory === "stations-telescopes")(await api.getLiveSatellites()),
  },
  // Humanitarian and political events: what the incident pipeline reads but does not count as armed conflict
  // (displacement, outbreaks, hunger, disasters, unrest, elections, changes of government). Graded S1 to S3.
  {
    key: "humanitarian-events",
    label: "Humanitarian Events",
    group: "Threats & Intel",
    color: "#38bdf8",
    icon: HeartPulse,
    fetcher: async () => situationPoints((await api.getSituationEvents()).events.filter((e) => e.category === "humanitarian"), "Humanitarian Events", "#38bdf8"),
  },
  {
    key: "political-events",
    label: "Political Events",
    group: "Threats & Intel",
    color: "#e879f9",
    icon: Landmark,
    fetcher: async () => situationPoints((await api.getSituationEvents()).events.filter((e) => e.category === "political"), "Political Events", "#e879f9"),
  },
  // Crime, kidnapping, maritime and border incidents with no organised armed group (the incident taxonomy's CRI, KID,
  // MAR and BOR), each marker in its category's colour.
  {
    key: "security-events",
    label: "Crime & Security Events",
    group: "Threats & Intel",
    color: "#2563eb",
    icon: Siren,
    fetcher: async () => situationPoints((await api.getSituationEvents()).events.filter((e) => e.category === "security"), "Crime & Security Events", "#2563eb"),
  },
  // Accidents, fires and collapses, disasters, and infrastructure and cyber incidents (ACC, DIS, INF).
  {
    key: "hazard-events",
    label: "Accidents, Disasters & Infrastructure",
    group: "Threats & Intel",
    color: "#b45309",
    icon: Flame,
    fetcher: async () => situationPoints((await api.getSituationEvents()).events.filter((e) => e.category === "hazard"), "Accidents, Disasters & Infrastructure", "#b45309"),
  },
  // Internet outages Cloudflare has confirmed (shutdowns, power and cable cuts), and where network attacks come from.
  // Both need a Cloudflare API token on the server (CLOUDFLARE_RADAR_TOKEN); without one the layer says so.
  {
    key: "cf-outages",
    label: "Internet Outages",
    group: "Network Intel",
    color: "#F38020",
    icon: WifiOff,
    fetcher: async () => {
      const r = await api.getCloudflareRadar();
      if (!r.configured) throw new Error(r.errors[0] ?? "Cloudflare Radar is not set up");
      return r.outages.map((o): GlobePoint => ({
        id: `cfo:${o.id}`,
        layerKey: "Internet Outages",
        lat: o.lat,
        lng: o.lon,
        color: o.ongoing ? "#FF3D3D" : "#F38020",
        size: o.ongoing ? 0.26 : 0.16,
        title: `${o.ongoing ? "Ongoing" : "Ended"} internet outage: ${o.countryName}`,
        subtitle: `${[o.scope, o.cause.replace(/_/g, " ").toLowerCase()].filter(Boolean).join(" · ")}${o.description ? `. ${o.description}` : ""}. From ${o.start.slice(0, 10)}${o.end ? ` to ${o.end.slice(0, 10)}` : ""}. Source: Cloudflare Radar.`,
        time: o.start || null,
        url: o.url || null,
      }));
    },
  },
  {
    key: "cf-attacks",
    label: "Attack Origins",
    group: "Network Intel",
    color: "#E11D48",
    icon: Crosshair,
    fetcher: async () => {
      const r = await api.getCloudflareRadar();
      if (!r.configured) throw new Error(r.errors[0] ?? "Cloudflare Radar is not set up");
      return r.attackOrigins.map((a): GlobePoint => ({
        id: `cfa:${a.country}`,
        layerKey: "Attack Origins",
        lat: a.lat,
        lng: a.lon,
        color: "#E11D48",
        size: Math.min(0.4, 0.1 + a.share / 40),
        title: `${a.countryName}: ${a.share}% of network attacks`,
        subtitle: "Share of network-layer (DDoS) attack traffic Cloudflare saw coming from this country over the last 7 days. Source: Cloudflare Radar.",
        time: r.fetchedAt,
        url: "https://radar.cloudflare.com/security",
      }));
    },
  },
  // Risk picture: states shaded by the past week's incidents, hatched where an escalation is flagged, incidents by
  // actor group and roads by travel risk, as the daily digests draw them. Drawn by riskMap.tsx, not as points.
  {
    key: "risk-picture",
    label: "Risk Picture (7 days)",
    group: "Threats & Intel",
    color: "#dc2626",
    icon: AlertTriangle,
    fetcher: async () => [],
  },
  // Watch zones: standing warning markers over Africa and Middle East theatres (an Afrilens editorial rating, as
  // The reference platform keeps its conflict zones), each listing the reports and escalation incidents that fall in it.
  {
    key: "watch-zones",
    label: "Watch Zones",
    group: "Threats & Intel",
    color: "#FF9500",
    icon: AlertTriangle,
    fetcher: async () => {
      const { zones } = await api.getWatchZones();
      const colour = { war: "#FF3D3D", high: "#FF9500", elevated: "#FFD23F" } as const;
      const label = { war: "Active war", high: "High tension", elevated: "Elevated" } as const;
      return zones.map((z): GlobePoint => ({
        id: `zone:${z.id}`,
        layerKey: "Watch Zones",
        lat: z.lat,
        lng: z.lng,
        color: colour[z.severity],
        size: z.severity === "war" ? 0.34 : z.severity === "high" ? 0.28 : 0.22,
        title: `⚠ ${z.label} · ${label[z.severity]}`,
        subtitle: `${z.description} ${z.headlineCount} recent report(s), ${z.incidents.length} escalation incident(s) in the zone.${z.headlines[0] ? ` Latest: ${z.headlines[0].title} (${z.headlines[0].source}).` : ""} Severity is an Afrilens editorial rating, not a live measurement.`,
        time: null,
        url: z.headlines[0]?.url ?? null,
      }));
    },
  },
  // Squares where aircraft report poor satellite-navigation accuracy: a sign of GPS jamming or spoofing.
  {
    key: "gps-interference",
    label: "GPS Interference",
    group: "Threats & Intel",
    color: "#f97316",
    icon: Satellite,
    fetcher: async () => {
      const data = await api.getGpsInterference();
      return data.cells
        .filter((c) => c.level !== "low")
        .map((c): GlobePoint => ({
          id: `gps:${c.lat}:${c.lon}`,
          layerKey: "GPS Interference",
          lat: c.lat,
          lng: c.lon,
          color: c.level === "high" ? "#ef4444" : "#f59e0b",
          size: c.level === "high" ? 0.26 : 0.16,
          title: `${c.level === "high" ? "High" : "Medium"} GPS interference: ${Math.round(c.share * 100)}% of aircraft`,
          subtitle: `${c.poor} of ${c.aircraft} aircraft in this 55 km square reported poor position accuracy since ${data.since}. A sign of jamming or spoofing, not proof. ${data.attribution}.`,
          time: data.fetchedAt,
          url: null,
        }));
    },
  },
  // Telegram posts that name a place the Lens can put on the map. The point sits at that country's or region's
  // centre, not at the event: the incident pipeline is what locates events properly, and Telegram posts feed it too.
  {
    key: "telegram-posts",
    label: "Telegram Posts",
    group: "Threats & Intel",
    color: "#2aabee",
    icon: Send,
    fetcher: async () => {
      const feed = await api.getOsintAlerts();
      return feed.alerts
        .filter((a) => a.coords && a.source.startsWith("t.me/"))
        .map((a): GlobePoint => ({
          id: `tg:${a.id}`,
          layerKey: "Telegram Posts",
          lat: a.coords![0],
          lng: a.coords![1],
          color: "#2aabee",
          size: a.flag === "BREAKING" ? 0.2 : 0.12,
          title: `${a.flag === "BREAKING" ? "BREAKING: " : ""}${a.title}`,
          subtitle: `${a.source_name}${a.lean ? ` (${a.lean})` : ""} · unverified Telegram post, placed at ${a.coords_anchor ?? "the country"}'s centre, not at the event${a.also_reported_by.length ? ` · also on ${a.also_reported_by.length} other channel(s)` : ""}`,
          time: a.published,
          url: a.link,
        }));
    },
  },
  // "News Reports" and "Live Broadcasts" — Media group. Both adapted from
  // The reference platform MIT license); see the backend
  // routes (osint-alerts, live-broadcasts) for the full source roster and
  // what's deliberately different from the reference platform's own version.
  {
    key: "osint-alerts",
    label: "News Reports",
    group: "Media",
    color: "#ff9d4f",
    icon: Radio,
    // Not fromGateway() — this feed's own shape (bloc/lean labels, risk
    // score, cross-posting) doesn't fit NormalizedFeature, and every point
    // needs its own popup fields (bloc-colored, not layer-colored).
    fetcher: async () => {
      const feed = await api.getOsintAlerts();
      // Telegram posts are the Telegram Posts layer's, so they are not pinned twice.
      return feed.alerts
        .filter((a) => a.coords && !a.source.startsWith("t.me/"))
        .map((a): GlobePoint => {
          const blocColor: Record<string, string> = { western: "#4fd1ff", russian: "#ff5d5d", chinese: "#f59e0b", regional: "#ffd23f", independent: "#00E676" };
          return {
            id: a.id,
            layerKey: "News Reports",
            lat: a.coords![0],
            lng: a.coords![1],
            color: (a.bloc && blocColor[a.bloc]) || "#ff9d4f",
            size: a.flag === "BREAKING" ? 0.22 : 0.14,
            title: `${a.flag === "BREAKING" ? "⚠ BREAKING — " : ""}${a.title}`,
            subtitle: `${a.source_name}${a.lean ? ` (${a.lean})` : ""}${a.coords_default ? " — country-anchor, not precise" : ""}${a.also_reported_by.length ? ` · also carried by ${a.also_reported_by.length} other source(s)` : ""}`,
            time: a.published,
            url: a.link,
          };
        });
    },
  },
  {
    key: "live-broadcasts",
    label: "Live Broadcasts",
    group: "Media",
    color: "#7c9cff",
    icon: Tv,
    fetcher: async () => {
      const data = await api.getLiveBroadcasts();
      return data.broadcasts.map((b): GlobePoint => ({
        id: `broadcast:${b.id}`,
        layerKey: "Live Broadcasts",
        lat: b.lat,
        lng: b.lng,
        color: "#7c9cff",
        size: 0.14,
        title: b.name,
        subtitle: `${b.city}, ${b.country} — ${b.category}${b.embedAllowed ? "" : " (opens externally)"}`,
        time: null,
        url: b.url,
      }));
    },
  },
  {
    key: "my-incidents",
    label: "My Incidents",
    group: "My Data",
    color: "#ff9de2",
    icon: MapPin,
    fetcher: async () => {
      const rows = await api.getIncidents({ limit: getMyIncidentsLimit() });
      return rows.map(incidentRowToPoint).filter((p): p is GlobePoint => p !== null);
    },
  },
];

/**
 * What the map draws (12 Dec 2026): only incidents the AI has read and coded into the nine categories, each as its
 * category's teardrop pin. The raw feeds below are not drawn: their items go to the AI (news and Telegram reports are
 * read in full by the escalation pipeline) and appear on the map once coded, so nothing shows twice or uncoded.
 */
const UNCODED_LAYERS = new Set(["standing-hotspots", "global-incidents", "live-alert-pins", "conflict-events", "ucdp-conflict-events", "telegram-posts", "osint-alerts"]);
/** Natural-hazard feeds whose events are natural hazards by definition: drawn as NAT pins. */
const NATURAL_HAZARD_LAYERS = new Set(["earthquakes", "active-fires", "severe-weather"]);

export const LAYER_DEFS: LayerDef[] = ALL_LAYER_DEFS.filter((d) => !UNCODED_LAYERS.has(d.key)).map((d) =>
  NATURAL_HAZARD_LAYERS.has(d.key)
    ? { ...d, color: CATEGORY_BY_CODE.NAT.color, fetcher: async () => (await d.fetcher()).map((p) => ({ ...p, category: "NAT" as const, color: CATEGORY_BY_CODE.NAT.color })) }
    : d
);

/** Two pins of the same category on the same day within 5 km, not at two differently named places, or within a day
 *  and 200 km describing it in mostly the same words, are one incident: the one with more to say is kept. */
export function dropDuplicatePins<T extends GlobePoint>(points: T[]): T[] {
  const kept: T[] = [];
  const name = (t: string) => t.toLowerCase().split(/[:,—–-]/)[0].replace(/[^a-z\u00c0-\u024f\u0600-\u06ff]+/g, "");
  const day = (t: string | null) => (t ?? "").slice(0, 10);
  const km = (a: GlobePoint, b: GlobePoint) => Math.hypot((a.lat - b.lat) * 110.6, (a.lng - b.lng) * 111.3 * Math.cos((a.lat * Math.PI) / 180));
  const dayGap = (a: string | null, b: string | null) =>
    a && b ? Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86_400_000 : 99;
  const STOP = new Set("the a an of in on at to and or for by with from was were is are has have after near into over about des les une dans pour avec sur par".split(" "));
  const words = (g: GlobePoint) =>
    new Set(
      `${g.subtitle ?? ""} ${(g as { details?: string }).details ?? ""}`
        .toLowerCase()
        .split(/[^a-z\u00c0-\u024f\u0600-\u06ff0-9]+/)
        .filter((w) => w.length > 2 && !STOP.has(w))
    );
  const overlap = (a: Set<string>, b: Set<string>) => {
    if (a.size < 3 || b.size < 3) return 0;
    let n = 0;
    for (const w of a) if (b.has(w)) n++;
    return n / Math.min(a.size, b.size);
  };
  // The incident database's own rows come first and always stay (each is a verified incident of its own); a live pin
  // repeating one of them is the one dropped.
  const mine = (p: GlobePoint) => (p.layerKey === "My Incidents" ? 0 : 1);
  for (const p of [...points].sort((a, b) => mine(a) - mine(b) || (b.subtitle?.length ?? 0) - (a.subtitle?.length ?? 0))) {
    if (!p.category || p.layerKey === "My Incidents") {
      kept.push(p);
      continue;
    }
    const dup = kept.some(
      (k) =>
        (k.category === p.category &&
          ((day(k.time) === day(p.time) && km(k, p) <= 5 && (!name(k.title) || !name(p.title) || name(k.title) === name(p.title))) ||
            // The same incident placed at a town by one outlet and at its state by another (13 Dec 2026): same
            // category, within a day and 200 km, and mostly the same words.
            (dayGap(k.time, p.time) <= 1 && km(k, p) <= 200 && overlap(words(k), words(p)) >= 0.5))) ||
        // The same incident filed under two categories (a military helicopter crash as an accident and as a
        // security-forces event): within a day and 40 km, described in mostly the same words.
        (!!k.category && dayGap(k.time, p.time) <= 1 && km(k, p) <= 40 && overlap(words(k), words(p)) >= 0.6)
    );
    if (!dup) kept.push(p);
  }
  return kept;
}


/** Shared between the "My Incidents" layer's own poll and the Incidents
 *  tool's live search results, so a filtered search shows exactly the same
 *  marker styling as the unfiltered layer — just a different underlying
 *  row set. */
export function incidentRowToPoint(r: IncidentItem): GlobePoint | null {
  if (r.latitude == null || r.longitude == null) return null;
  // The same category pin as every Live OSINT incident (categories.ts), so the database and the live layers match.
  const cls = classifyIncident(r);
  const category = categoryOfShape(cls.shape) ?? undefined;
  return {
    id: r.id,
    layerKey: "My Incidents",
    category,
    lat: r.latitude,
    lng: r.longitude,
    color: category ? CATEGORY_BY_CODE[category].color : cls.color,
    size: 0.16,
    title: [r.city, r.province].filter(Boolean).join(", ") || r.district || r.precise_location || r.country || "Incident",
    subtitle: [r.sector, r.tactic].filter(Boolean).join(" · "),
    time: r.occurred_date ?? r.occurred_at ?? null,
    url: null,
    actor: r.actor ?? undefined,
    details: r.details ?? undefined,
  };
}

export const GROUP_ORDER: LayerGroup[] = ["Natural Hazards", "Threats & Intel", "Network Intel", "Aviation", "Maritime", "Media", "Space Tracking", "My Data"];
