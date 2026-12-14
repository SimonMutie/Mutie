import { analysisDiagnostics, collectStrategicAnalyses, domainOf, DOMAINS, domainSummary, listAnalyses, REGIONS, sourceStatus } from "../lib/strategicAnalysis";
import { profileForUser, relevelIncidents } from "../lib/clientEscalation";
import { deletePin, editPin, movePin, pinInfo } from "../lib/pinEdits";
import { SUBCATEGORY_CODES, subcategoryLabel } from "../lib/incidentTypes";
import { locate } from "../lib/afrIntelTasks";
import { Hono } from "hono";
import { twoline2satrec, propagate, gstime, eciToGeodetic, degreesLong, degreesLat } from "satellite.js";
import { Reader as MmdbReader, type CountryResponse } from "mmdb-lib";
import { Buffer } from "node:buffer";
import { requireAuth, requireAdmin, type AuthedVariables } from "../middleware";
import { z as zod } from "zod";
import { all as dbAll, run as dbRun, nowIso as dbNow } from "../db";
import type { Env } from "../bindings";
import { REAL_SHIPPING_LANES } from "../data/maritimeLanes";
import { COUNTRY_CENTROIDS as GDELT_SOURCE_COUNTRY_CENTROIDS } from "../connectors/gdelt";
import { queryBulkEvents, TONE_OVERRIDE_THRESHOLD, type BulkEventPoint } from "../connectors/gdeltBulk";
import { buildRiskPicture } from "../lib/riskPicture";
import { teach } from "../lib/training";
import { teacher } from "./training";
import { getEscalationMarkers, getFlaggedIncidents, getMapIncidents, getIncidentHistoryPoints, getSituationEvents, getSituationEvent, relocateSituation, editSituation, removeSituation, getTrendInputs, getIncident, dismissIncident, relocateIncident, resetIncidentLocation, keepIncident, recentlyExpired, searchIncidents, coverageCheck, getAuditLog, getPipelineStatus, type IncidentView } from "../escalationIncidents";
import { isGeocodeContradictedBySlug } from "../lib/gdeltGeoSanity";
import { countryName, resolveCountryCode } from "../lib/africaGeo";
import { roadRoute, type RoadRoute, type RouteMode } from "../lib/routing";
import { activeCountries } from "../lib/ucdpActive";
import { conflictCountries, conflictProvinces, escalationWaves, type EscalationCountryPoint, type EscalationPoint } from "../lib/conflictZones";
import { buildMapScene, mapCaption, sceneToSvg } from "../lib/staticMap";
import { INDICATORS, EXCLUSIONS, ACTIVE_WINDOW_HOURS, MASS_CASUALTY_THRESHOLD, NOTABLE_FATALITY_THRESHOLD, MULTI_DOMAIN_POSTURE_COUNT } from "../lib/escalationCodebook";
import { analyseAddress, detectChain, capabilities as chainCapabilities } from "../lib/chainIntel";
import { africaChannelStatus, buildOsintFeed, type OsintAlertItem, fetchWireArticleItems, fetchTelegramPostItems } from "../lib/osintFeed";
import { ensureFireHistorySchema, FIRMS_HISTORY_SATELLITES } from "../lib/firmsHistory";
import { readConnectivity } from "../lib/ioda";
import { gpsInterference } from "../lib/gpsInterference";
import { buildZones, composeZones } from "../lib/watchZones";
import { createScenario, deleteScenario, LIKELIHOODS, listScenarios, updateScenario } from "../lib/scenarios";
import { listSpotlights, produceSpotlight, spotlightPage } from "../lib/countrySpotlight";
import { countryMetrics, dataStatus, getAssessments, saveAssessment, writeAssessment } from "../lib/countryAssessment";
import { COUNTRY_STATUSES, COUNTRY_TRENDS, ensureCountryStatusTable, getCountryStatus, getIncidentHistory } from "../lib/countryStatus";
import { readRadar } from "../lib/cloudflareRadar";
import { aircraftTrack, collectAircraft, readSnapshot } from "../lib/aircraftCollector";
import { incidentPulses, RECENT_HOURS, BASELINE_DAYS } from "../lib/incidentPulse";

/**
 * Live world-events feed gateway — the same idea as the reference platform's own "no key
 * required" API layer: each route absorbs one public
 * upstream source's own quirks (format, rate limits, occasional 500s) and
 * hands the frontend one consistent GeoJSON FeatureCollection, so the map
 * renderer never has to know which feed a point came from.
 *
 * Gated behind requireAuth like every other route in this app (the whole
 * Lens is a logged-in tool, not a public site) — this isn't the same
 * "public no-key" posture the reference platform advertises for itself, just this app's
 * normal access model applied to a new set of routes.
 */
export const liveLayersRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();

liveLayersRouter.use("*", requireAuth);

/** A point-only GeoJSON feature with the small, fixed set of display fields
 *  every layer normalizes into — kept deliberately generic (no
 *  earthquake- or conflict-specific fields) so the frontend layer renderer
 *  and popup are shared code across all three current layers, and any
 *  layer added later. */
export interface NormalizedFeature {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: {
    id: string;
    title: string;
    /** ISO 8601 UTC. */
    time: string | null;
    /** 0-1 relative severity within this layer's own scale, for sizing/color
     *  — e.g. earthquake magnitude normalized against a fixed reference
     *  range. Not comparable across layers. */
    intensity: number;
    /** Short human label for the intensity value, e.g. "M 5.4" or "12 reports". */
    intensityLabel: string;
    detail: string;
    url: string | null;
    /** Air-traffic only — see the classifier just above the /air-traffic
     *  route for exactly what each value means and how confident it is.
     *  Every other layer leaves this undefined. */
    aviationClass?: "commercial" | "private" | "jet" | "military";
    /** Air traffic only: heading in degrees from north. */
    heading?: number;
    /** Space Tracking only — see SATELLITE_CATEGORY_GROUPS just above the
     *  /satellites route for exactly which real CelesTrak group(s) each
     *  value is sourced from. Every other layer leaves this undefined. */
    satelliteCategory?: "starlink-comms" | "military-intel" | "gps-nav" | "earth-observation" | "stations-telescopes";
    /** Natural-events only — derived directly from NASA EONET's own
     *  `categories[0].title` (see classifyNaturalEvent() just above
     *  /natural-events), not a guess: EONET already tells us whether an
     *  event is a wildfire or a severe storm. Every other EONET category
     *  (volcanoes, floods, drought, etc.) is left undefined here since
     *  The reference platform's real Natural Hazards flyout only exposes these two plus
     *  Earthquakes (which comes from a separate feed entirely). */
    naturalHazardCategory?: "wildfire" | "severe-weather";
    /** Country Escalation only — see /conflict-escalation below. Every
     *  other layer leaves this undefined. */
    escalationLevel?: "elevated" | "critical";
    /** Country Escalation only — the ISO country code, used by the
     *  frontend to fetch the full evidence/source-link list for this
     *  marker (/conflict-escalation/:code/evidence). */
    countryCode?: string;
    /** Country Escalation only — overall conflict-toned report count behind
     *  this marker's window, i.e. how many source links the evidence
     *  endpoint has available. */
    evidenceCount?: number;
  };
}

interface NormalizedFeatureCollection {
  type: "FeatureCollection";
  features: NormalizedFeature[];
  /** When this response was actually produced upstream (server time if the
   *  cached copy is being served), so the frontend can show a real "as of"
   *  time instead of implying every poll got fresh data. */
  fetchedAt: string;
}

const CACHE_TTL_SECONDS = 60;

/** Wraps one upstream fetch + normalize step with the Cache API, so N
 *  concurrent viewers of the Lens cost this Worker one upstream request per
 *  TTL window, not N. Cache-Control on the response is what actually
 *  drives `caches.default`'s storage duration; the header is also honest
 *  to any downstream cache (e.g. Cloudflare's edge cache) that might see it.
 *  `ttlSeconds` is overridable per route — OpenSky's anonymous quota is far
 *  stricter than USGS/EONET/GDELT's, so that route asks for a much longer
 *  window rather than sharing the default. */
async function cachedJson<T>(
  request: Request,
  build: () => Promise<T>,
  ttlSeconds: number = CACHE_TTL_SECONDS
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  let body: T;
  try {
    body = await build();
  } catch (err) {
    // Upstream failure — never cached, so the next request retries rather
    // than serving a stale error for a full TTL window.
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: "Upstream feed unavailable", detail: message }, { status: 502 });
  }

  const response = Response.json(body, {
    headers: { "Cache-Control": `public, max-age=${ttlSeconds}` },
  });
  // waitUntil isn't available here (no ExecutionContext plumbed through this
  // helper) — cache.put's own promise is awaited directly instead, which
  // only adds the write latency once per TTL window, not per viewer.
  await cache.put(cacheKey, response.clone());
  return response;
}

/** USGS's own real-time feed is already a GeoJSON FeatureCollection; this
 *  is a reshape, not a real fetch-and-parse-something-foreign job. Public
 *  domain (US government work), no key, no rate limit posted. */
liveLayersRouter.get("/earthquakes", async (c) => {
  return cachedJson(c.req.raw, async () => {
    const res = await fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson");
    if (!res.ok) throw new Error(`USGS returned ${res.status}`);
    const raw = (await res.json()) as {
      features: Array<{
        id: string;
        properties: { mag: number | null; place: string | null; time: number; url: string | null; type: string };
        geometry: { type: string; coordinates: [number, number, number] };
      }>;
    };

    const features: NormalizedFeature[] = [];
    for (const f of raw.features) {
      if (f.geometry?.type !== "Point") continue;
      const [lon, lat] = f.geometry.coordinates;
      const mag = f.properties.mag ?? 0;
      // M8+ is an extreme, rare outlier — clamping the reference range there
      // means the 0-1 scale stays meaningful for the M2-M6 events that make
      // up the vast majority of a typical day's feed, instead of every
      // ordinary quake compressing into the bottom of the scale because the
      // scale was stretched to fit one M8 event.
      const intensity = Math.max(0, Math.min(1, mag / 8));
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lon, lat] },
        properties: {
          id: f.id,
          title: f.properties.place ?? "Unknown location",
          time: f.properties.time ? new Date(f.properties.time).toISOString() : null,
          intensity,
          intensityLabel: `M ${mag.toFixed(1)}`,
          detail: f.properties.type ?? "earthquake",
          url: f.properties.url,
        },
      });
    }
    return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
  });
});

/** EONET's own category titles map directly onto two of the reference platform's three real
 *  Natural Hazards rows — no invented classification, just reading the
 *  field EONET already provides. The third row (Earthquakes) is a
 *  completely separate feed (USGS, above), matching how the reference platform's own count
 *  for that row doesn't come from EONET either. */
function classifyNaturalEvent(categoryTitle: string): "wildfire" | "severe-weather" | undefined {
  if (categoryTitle === "Wildfires") return "wildfire";
  if (categoryTitle === "Severe Storms") return "severe-weather";
  return undefined;
}

/** NASA EONET's open natural-event catalog (wildfires, storms, volcanoes,
 *  floods, etc). Public domain, no key. Each event can carry several
 *  geometry entries over its lifetime (a storm's tracked path); only the
 *  most recent is shown here — this is a live snapshot layer, not a
 *  temporal-animation one. Polygon-geometry events (some wildfire
 *  perimeters) are skipped rather than faked into a point, matching the
 *  "never pretend geometry exists" principle used elsewhere in this map
 *  stack. */
liveLayersRouter.get("/natural-events", async (c) => {
  return cachedJson(c.req.raw, async () => {
    const res = await fetch("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=300");
    if (!res.ok) throw new Error(`NASA EONET returned ${res.status}`);
    const raw = (await res.json()) as {
      events: Array<{
        id: string;
        title: string;
        categories: Array<{ title: string }>;
        geometry: Array<{ date: string; type: string; coordinates: unknown }>;
        sources: Array<{ url: string }>;
      }>;
    };

    const features: NormalizedFeature[] = [];
    for (const e of raw.events) {
      const latest = e.geometry[e.geometry.length - 1];
      if (!latest || latest.type !== "Point") continue;
      const [lon, lat] = latest.coordinates as [number, number];
      const category = e.categories[0]?.title ?? "Event";
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lon, lat] },
        properties: {
          id: e.id,
          title: e.title,
          time: latest.date ?? null,
          // EONET carries no severity scale — every open event is weighted
          // equally rather than inventing a number this feed doesn't provide.
          intensity: 0.6,
          intensityLabel: category,
          detail: category,
          url: e.sources[0]?.url ?? null,
          naturalHazardCategory: classifyNaturalEvent(category),
        },
      });
    }
    return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
  });
});

/** BROKEN-ENDPOINT FIX: this used to call GDELT's separate GEO 2.0 API
 *  (api/v2/geo/geo, mode=PointData) for true per-location geocoding, one
 *  point per distinct place. Live-testing it directly (while chasing
 *  "GDELT events not firing anything") found that endpoint now returns a
 *  bare HTTP 404 unconditionally — including for GDELT's own documented
 *  example URLs from its 2017 announcement post
 *  (https://blog.gdeltproject.org/gdelt-geo-2-0-api-debuts/), which all
 *  404 the same way. It's been retired or moved at some point since then
 *  without anything in this codebase noticing (the one other caller,
 *  /activity-index in globalStatus.ts, degraded silently because its
 *  result just feeds a best-effort score with no visible error surface —
 *  this route wasn't so lucky, since it's a real map layer).
 *
 *  Replaced with GDELT's DOC 2.0 API (api/v2/doc/doc, mode=artlist) —
 *  confirmed live and already proven in production by this app's own
 *  ingestion pipeline (connectors/gdelt.ts) — aggregated by each article's
 *  `sourcecountry` field into one point per country, using the same
 *  country-name→centroid table already used there. This is a real,
 *  functioning tradeoff, not a silent downgrade: country-level rather than
 *  city-level granularity, and only for countries in that centroid table
 *  (a country outside it is silently skipped, same "skip rather than
 *  mislocate" policy as every other centroid lookup in this file). */
const GDELT_TIMEOUT_MS = 20000;

function isGdeltTimeout(err: unknown): boolean {
  return err instanceof Error && /abort|timeout/i.test(err.message + err.name);
}
function isGdeltRateLimited(err: unknown): boolean {
  return err instanceof Error && /\b429\b/.test(err.message);
}

async function fetchGdeltPointsOnce(query: string): Promise<NormalizedFeature[]> {
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=artlist&format=json&maxrecords=250&sort=hybridrel&timespan=24h`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(GDELT_TIMEOUT_MS),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; TheLensBot/1.0)" },
  });
  if (!res.ok) throw new Error(`GDELT returned ${res.status}`);
  const raw = (await res.json()) as {
    articles?: Array<{ title?: string; sourcecountry?: string }>;
  };

  const byCountry = new Map<string, { count: number; titles: string[] }>();
  for (const a of raw.articles ?? []) {
    if (!a.sourcecountry) continue;
    const entry = byCountry.get(a.sourcecountry) ?? { count: 0, titles: [] };
    entry.count += 1;
    if (a.title && entry.titles.length < 3) entry.titles.push(a.title);
    byCountry.set(a.sourcecountry, entry);
  }

  const features: NormalizedFeature[] = [];
  for (const [country, entry] of byCountry.entries()) {
    const centroid = GDELT_SOURCE_COUNTRY_CENTROIDS[country];
    if (!centroid) continue; // not in the known-name table — skip rather than mislocate
    const [lat, lng] = centroid;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lng, lat] },
      properties: {
        id: `gdelt-${country}`,
        title: country,
        time: null, // aggregated over the whole 24h window, not per-article
        // Reference ceiling picked empirically from typical daily GDELT
        // article-count spread per country, same reasoning as the
        // earthquake magnitude clamp above — one outlier country
        // shouldn't flatten every other point's relative sizing to zero.
        intensity: Math.max(0, Math.min(1, entry.count / 40)),
        intensityLabel: `${entry.count} report${entry.count === 1 ? "" : "s"}`,
        detail: entry.titles.join(" · ").slice(0, 240),
        url: null,
      },
    });
  }
  return features;
}

export async function fetchGdeltPoints(query: string): Promise<NormalizedFeature[]> {
  try {
    return await fetchGdeltPointsOnce(query);
  } catch (err) {
    // GDELT's free API rate-limits aggressively under load — already
    // observed and documented for the cron ingestion loop (see index.ts's
    // scheduled() comment: "has been observed returning 429 under fairly
    // light load"). A short backoff before the one retry gives it a moment
    // instead of hammering straight back into the same limit; retrying a
    // timeout immediately is fine since that's not a load-shedding signal.
    if (isGdeltRateLimited(err)) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      try {
        return await fetchGdeltPointsOnce(query);
      } catch (retryErr) {
        if (isGdeltRateLimited(retryErr)) throw new Error("GDELT rate-limited this request (429) even after backing off — its free API is shared and under load; try again in a minute");
        throw retryErr;
      }
    }
    if (!isGdeltTimeout(err)) throw err;
    try {
      return await fetchGdeltPointsOnce(query);
    } catch (retryErr) {
      if (isGdeltTimeout(retryErr)) throw new Error(`GDELT did not respond within ${GDELT_TIMEOUT_MS / 1000}s (tried twice) — it may be under load, try again shortly`);
      throw retryErr;
    }
  }
}

// /conflict-events and /global-incidents used to live-query GDELT directly
// here and leaned on a long (10-minute) cache to survive its rate limit.
// They now read from D1 (bulk-ingested by connectors/gdeltBulk.ts on a
// separate, unthrottled pipeline), so a short 30s cache below is just to
// spare D1 read units on repeated polls, not to dodge a rate limit.

/** Converts one bulk-ingested GDELT event row (see connectors/gdeltBulk.ts)
 *  into this file's shared NormalizedFeature shape. `numMentions` drives
 *  intensity the same way the old live-query point-per-country aggregate
 *  did (ceiling picked empirically, same reasoning as elsewhere in this
 *  file: one outlier event shouldn't flatten every other point's relative
 *  sizing to zero). */
/** These two layers plot GDELT's own coordinates, which GDELT sometimes
 *  assigns to the wrong country (a Taiz, Yemen battle pinned on Riyadh). A
 *  point whose own article URL names a different country than the one it
 *  was geocoded to is not plotted — see lib/gdeltGeoSanity.ts. */
function isPlausiblyLocated(e: BulkEventPoint): boolean {
  return !isGeocodeContradictedBySlug(e.placeName, e.sourceUrl);
}

function bulkEventToFeature(e: BulkEventPoint): NormalizedFeature {
  const mentions = e.numMentions ?? 1;
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [e.lon, e.lat] },
    properties: {
      id: `gdelt-bulk-${e.id}`,
      title: e.placeName,
      time: null, // DATEADDED isn't a clean ISO string (GDELT's own YYYYMMDDHHMMSS) — omitted rather than mis-formatted
      intensity: Math.max(0, Math.min(1, mentions / 20)),
      intensityLabel: `${mentions} mention${mentions === 1 ? "" : "s"}`,
      detail: e.avgTone !== null ? `Tone ${e.avgTone.toFixed(1)}${e.goldstein !== null ? ` · Goldstein ${e.goldstein.toFixed(1)}` : ""}` : e.placeName,
      url: e.sourceUrl || null,
    },
  };
}

/** Now served straight from D1 (bulk-ingested from GDELT's own 15-minute
 *  export file — see connectors/gdeltBulk.ts) instead of live-querying
 *  GDELT's shared, rate-limited query API on every poll. QuadClass >= 4
 *  narrows this to "Material Conflict" only (armed clashes, attacks,
 *  strikes — CAMEO's own most severe conflict category), matching this
 *  layer's original "conflict OR violence OR attack..." keyword intent
 *  more precisely than a keyword search ever could. */
liveLayersRouter.get("/conflict-events", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const events = await queryBulkEvents(c.env, { hours: 48, minQuadClass: 4 });
      const features = events.filter(isPlausiblyLocated).map(bulkEventToFeature);
      return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
    },
    30
  );
});

/** The reference platform's real THREATS & INTEL flyout has a "Global Incidents" row
 *  alongside its (narrower) "GDELT Events" row. ACLED would be the more
 *  obvious real source for a broad global-incidents feed, but its EULA
 *  explicitly bars a commercial entity from using it in the entity's own
 *  dashboard without a corporate license (checked directly against
 *  acleddata.com/eula, not assumed) — exactly what this would be. So this
 *  is a second, deliberately broader GDELT query instead: still real,
 *  still keyless, still no license restriction, just a wider net (unrest,
 *  disasters, crime, explosions — not only armed-conflict terms) than
 *  /conflict-events casts. The two counts will legitimately differ from
 *  whatever the reference platform's own two rows show, same as every other layer in this
 *  app that reproduces the reference platform's UI structure with this app's own real,
 *  independently-sourced data rather than its exact numbers.
 *
 *  Also now served from D1 (see /conflict-events above) — this row is the
 *  broader net, QuadClass >= 3 ("Verbal Conflict" or "Material Conflict"),
 *  over a longer 72h window, rather than /conflict-events' narrower
 *  Material-Conflict-only, 48h feed.
 *
 *  It no longer repeats that feed: events /conflict-events would show (material conflict, or very negative tone)
 *  are left out here, so this layer is the threats, demands and tensions short of fighting ("Threats & Tensions
 *  (GDELT)") and the two can be on together without duplicate pins. */
function isStrictConflict(e: BulkEventPoint): boolean {
  return e.quadClass >= 4 || (e.avgTone !== null && e.avgTone <= TONE_OVERRIDE_THRESHOLD);
}

liveLayersRouter.get("/global-incidents", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      // Only what /conflict-events does not already show, so no event is pinned twice when both layers are on.
      const events = (await queryBulkEvents(c.env, { hours: 72, minQuadClass: 3 })).filter((e) => !isStrictConflict(e));
      const features = events.filter(isPlausiblyLocated).map(bulkEventToFeature);
      return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
    },
    30
  );
});

/** A map feature for one flagged incident. `detail` is the incident's own
 *  summary; the full record (criteria, indicators with quotes, sources) is
 *  carried in `incident` so the popup needs no second request. */
function incidentToFeature(i: IncidentView) {
  const place = i.locationLabel ? `${i.locationLabel}, ${i.countryName}` : `${i.countryName} — location not specified in reporting`;
  return {
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [i.lon, i.lat] as [number, number] },
    properties: {
      id: `escalation-${i.id}`,
      incidentId: i.id,
      countryCode: i.countryCode,
      title: place,
      time: i.updatedAt,
      intensity: i.level === "critical" ? 1 : i.level === "elevated" ? 0.6 : 0.3,
      intensityLabel: i.level === "critical" ? "Critical" : i.level === "elevated" ? "Elevated" : "Watch",
      detail: i.summary.replace(/\s*\[\d+\]/g, ""),
      evidenceCount: i.sources.length,
      url: i.sources[0]?.url ?? null,
      escalationLevel: i.level,
      incident: i,
    },
  };
}

/** One marker per flagged INCIDENT (not per country), placed where the
 *  reporting says the event happened. Written by the escalation pipeline
 *  (escalationIncidents.ts) on the 5-minute cron; this route only reads.
 *  Every feature carries the criteria it met, the indicators with their
 *  supporting quotes, its sources, and how precisely it is located. */
liveLayersRouter.get("/conflict-escalation", async (c) => {
  // A client with its own escalation profile sees the levels its profile gives (lib/clientEscalation.ts); cached
  // apart per client.
  const mine = await profileForUser(c.env, c.get("userId"), c.get("role"));
  const url = new URL(c.req.url);
  if (mine) url.searchParams.set("profile", mine.clientId);
  return cachedJson(
    new Request(url.toString(), c.req.raw),
    async () => {
      // Triangles for the first 36 hours only; then the incident is a pin of its kind on the risk picture.
      let incidents = await getEscalationMarkers(c.env);
      if (mine) incidents = await relevelIncidents(c.env, incidents, mine.profile);
      return { type: "FeatureCollection", features: incidents.map(incidentToFeature), fetchedAt: new Date().toISOString(), profile: mine ? "client" : "platform" };
    },
    30
  );
});

/** The risk picture for the front map (lib/riskPicture.ts): states shaded by the week's incidents and hatched where
 *  an escalation is flagged, the incidents by actor group, and roads by travel risk. Rebuilt every five minutes. */
liveLayersRouter.get("/risk-picture", async (c) => cachedJson(c.req.raw, () => buildRiskPicture(c.env), 300));

/** Every located escalation incident since ?since=YYYY-MM-DD (default: 1 Jan 2025), active or not, for the incident
 *  circles and the timeline. Compact: place, date, level, whether it was a terrorist attack. */
liveLayersRouter.get("/conflict-escalation/history", async (c) => {
  const q = c.req.query("since") ?? "";
  const since = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : "2025-01-01";
  return cachedJson(c.req.raw, async () => ({ items: await getIncidentHistory(c.env, since), since, fetchedAt: new Date().toISOString() }), 300);
});

/* ── Country conflict status (lib/countryStatus.ts) ── */

liveLayersRouter.get("/country-status", async (c) =>
  c.json({
    countries: await getCountryStatus(c.env),
    basis:
      "Status is an Afrilens editorial rating. The trend for countries in active conflict compares the Lens's escalation incidents of the last 30 days with the 30 before, weighted by level, unless an analyst has set it.",
    fetchedAt: new Date().toISOString(),
  })
);

/** One country in full: its status row, the latest written assessment, and its numbers as of now. */
liveLayersRouter.get("/country-status/:code", async (c) => {
  const code = (c.req.param("code") ?? "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return c.json({ error: "Use a two-letter country code" }, 400);
  const [rows, assessed, metrics] = await Promise.all([getCountryStatus(c.env), getAssessments(c.env), countryMetrics(c.env, code)]);
  return c.json({ row: rows.find((r) => r.code === code) ?? null, assessment: assessed.get(code) ?? null, metrics });
});

/* ── Country spotlights (lib/countrySpotlight.ts): the self-updating country product under Regional Spotlight ── */

/** Which countries have a spotlight, with each edition's headline. */
liveLayersRouter.get("/country-spotlights", async (c) => {
  const all = await listSpotlights(c.env);
  return c.json({ spotlights: [...all.values()].map((s) => ({ code: s.code, headline: s.body.headline, status: s.status, generatedAt: s.generatedAt })) });
});

/** One country's spotlight: the edition, live signpost tracking, the edition history and the record since 2025. */
liveLayersRouter.get("/country-spotlight/:code", async (c) => {
  const code = (c.req.param("code") ?? "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return c.json({ error: "Use a two-letter country code" }, 400);
  const [page, rows] = await Promise.all([spotlightPage(c.env, code), getCountryStatus(c.env)]);
  return c.json({ ...page, row: rows.find((r) => r.code === code) ?? null });
});

/** Admin: write a new edition now. */
liveLayersRouter.post("/country-spotlight/:code/regenerate", requireAdmin, async (c) => {
  const code = (c.req.param("code") ?? "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return c.json({ error: "Use a two-letter country code" }, 400);
  const row = (await getCountryStatus(c.env)).find((r) => r.code === code);
  const ok = await produceSpotlight(c.env, code, { status: row?.status ?? "none", trend: row?.trend ?? null, baseline: row?.baseline ?? "none", note: row?.note ?? null });
  return ok ? c.json({ ok: true }) : c.json({ error: "The spotlight could not be written just now (the AI model did not answer, or today's limit is reached)." }, 503);
});

/** Admin: write a country's assessment now, from the numbers as they stand. */
liveLayersRouter.post("/country-status/:code/assess", requireAdmin, async (c) => {
  const code = (c.req.param("code") ?? "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return c.json({ error: "Use a two-letter country code" }, 400);
  const row = (await getCountryStatus(c.env)).find((r) => r.code === code);
  const baseline = row?.baseline ?? "none";
  const now = new Date();
  const m = await countryMetrics(c.env, code, now);
  const a = await writeAssessment(c.env, m, { status: baseline, note: row?.note ?? null }, dataStatus(m, baseline));
  if (!a) return c.json({ error: "The assessment could not be written just now (the AI model did not answer, or today's limit is reached)." }, 503);
  await saveAssessment(c.env, code, m, a, now);
  return c.json({ ok: true });
});

const countryStatusSchema = zod.object({
  status: zod.enum(COUNTRY_STATUSES as [string, ...string[]]).nullable().optional(),
  trend: zod.enum(COUNTRY_TRENDS as [string, ...string[]]).nullable().optional(),
  note: zod.string().max(100_000).nullable().optional(),
});

/** An admin rates a country: status, trend (null: from the data) and note. Fields left out keep their value. */
liveLayersRouter.put("/country-status/:code", requireAdmin, async (c) => {
  const code = (c.req.param("code") ?? "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return c.json({ error: "Use a two-letter country code" }, 400);
  const p = countryStatusSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid rating" }, 400);
  await ensureCountryStatusTable(c.env.DB);
  const cur = (await dbAll<{ status: string | null; trend: string | null; note: string | null }>(c.env.DB, `SELECT status, trend, note FROM country_status_overrides WHERE code = ?`, [code]))[0];
  const keep = <T,>(v: T | null | undefined, old: string | null) => (v === undefined ? old : v === null ? null : String(v));
  const d = p.data;
  await dbRun(
    c.env.DB,
    `INSERT INTO country_status_overrides (code, status, trend, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET status = excluded.status, trend = excluded.trend, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    [code, keep(d.status, cur?.status ?? null), keep(d.trend, cur?.trend ?? null), keep(d.note, cur?.note ?? null), c.get("userId"), dbNow()]
  );
  return c.json({ ok: true });
});

/* ── Scenarios (lib/scenarios.ts): analysts' questions about how a situation could develop, on the map ── */

liveLayersRouter.get("/scenarios", async (c) => c.json({ scenarios: await listScenarios(c.env) }));

const scenarioSchema = zod.object({
  question: zod.string().trim().min(3).max(100_000),
  lat: zod.number().min(-90).max(90),
  lng: zod.number().min(-180).max(180),
  place: zod.string().max(100_000).nullable().optional(),
  likelihood: zod.enum(LIKELIHOODS).nullable().optional(),
  horizon: zod.string().max(100_000).nullable().optional(),
  assessment: zod.string().max(100_000).nullable().optional(),
  indicators: zod.array(zod.string().max(100_000)).max(200).optional(),
  outlook: zod.string().max(100_000).nullable().optional(),
  num: zod.number().int().min(1).max(999).optional(),
});

liveLayersRouter.post("/scenarios", requireAdmin, async (c) => {
  const p = scenarioSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid scenario" }, 400);
  return c.json({ scenario: await createScenario(c.env, p.data, c.get("userId"), dbNow()) });
});

liveLayersRouter.put("/scenarios/:id", requireAdmin, async (c) => {
  const p = scenarioSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid scenario" }, 400);
  return (await updateScenario(c.env, c.req.param("id") ?? "", p.data, c.get("userId"), dbNow())) ? c.json({ ok: true }) : c.json({ error: "No such scenario" }, 404);
});

liveLayersRouter.delete("/scenarios/:id", requireAdmin, async (c) =>
  (await deleteScenario(c.env, c.req.param("id") ?? "")) ? c.json({ ok: true }) : c.json({ error: "No such scenario" }, 404)
);

/** Back to the Lens's default rating. */
liveLayersRouter.delete("/country-status/:code", requireAdmin, async (c) => {
  await ensureCountryStatusTable(c.env.DB);
  await dbRun(c.env.DB, `DELETE FROM country_status_overrides WHERE code = ?`, [(c.req.param("code") ?? "").toUpperCase()]);
  return c.json({ ok: true });
});

/** The written criteria: every indicator and exclusion the coder applies,
 *  and the thresholds that set a level. Lets the UI show "how is this
 *  decided" from the same definitions the pipeline uses. */
liveLayersRouter.get("/conflict-escalation/codebook", (c) =>
  c.json({
    indicators: INDICATORS,
    exclusions: EXCLUSIONS,
    thresholds: { activeWindowHours: ACTIVE_WINDOW_HOURS, massCasualty: MASS_CASUALTY_THRESHOLD, notableFatalities: NOTABLE_FATALITY_THRESHOLD, multiDomainPostureCount: MULTI_DOMAIN_POSTURE_COUNT },
  })
);

/** Pipeline health: which model is doing the coding, what the last tick
 *  did, and what was read/rejected (and why) in the last 24 hours. */
liveLayersRouter.get("/conflict-escalation/status", async (c) => c.json(await getPipelineStatus(c.env)));

/** What the pipeline decided about each article it read — the answer to
 *  "why is / isn't this flagged". ?country=Ethiopia, ?q=Tigray,
 *  ?status=coded|rejected|unreadable|error, ?limit=. */
liveLayersRouter.get("/conflict-escalation/audit", async (c) => {
  const items = await getAuditLog(c.env, {
    country: c.req.query("country") ?? null,
    q: c.req.query("q") ?? null,
    status: c.req.query("status") ?? null,
    limit: Number(c.req.query("limit")) || 100,
  });
  return c.json({ items, fetchedAt: new Date().toISOString() });
});

/** Admin: take an incident off the map (wrongly placed, out of date). */
liveLayersRouter.post("/conflict-escalation/incidents/:id/dismiss", requireAdmin, async (c) => {
  const id = c.req.param("id") ?? "";
  const inc = await getIncident(c.env, id);
  const ok = await dismissIncident(c.env, id);
  // Training: a removed incident teaches what is not one (lib/training.ts).
  if (ok && inc?.headline) {
    const who = await teacher(c.env, c.get("userId"), c.get("role"));
    await teach(c.env, { kind: "not_incident", country: inc.countryCode, subject: inc.headline, note: "Removed from the map", origin: "correction", authorId: who?.id ?? c.get("userId"), authorName: who?.name ?? null, ref: `incident:${id}` }).catch(() => null);
  }
  return ok ? c.json({ ok: true }) : c.json({ error: "Incident not found or already removed." }, 404);
});

/** Admin: move a mislocated incident. Body: { lat, lon, label? } or { place } (a town or place name in the
 *  incident's country, or "lat, lon"). */
liveLayersRouter.put("/conflict-escalation/incidents/:id/location", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { lat?: unknown; lon?: unknown; label?: unknown; place?: unknown };
  const id = c.req.param("id") ?? "";
  let lat = typeof body.lat === "number" ? body.lat : NaN;
  let lon = typeof body.lon === "number" ? body.lon : NaN;
  let label = typeof body.label === "string" ? body.label : null;
  if (typeof body.place === "string" && body.place.trim()) {
    const text = body.place.trim();
    const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) {
      lat = Number(m[1]);
      lon = Number(m[2]);
    } else {
      const inc = await getIncident(c.env, id);
      if (!inc) return c.json({ error: "Incident not found" }, 404);
      try {
        const found = locate({ name: text, country: inc.countryCode, lat: null, lng: null });
        lat = found.lat;
        lon = found.lon;
        label = label ?? text.replace(/,.*$/, "");
      } catch {
        return c.json({ error: `Could not find "${text}" in ${inc.countryName}. Pick the spot on the map or give coordinates.` }, 400);
      }
    }
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return c.json({ error: "Give a place, or a latitude and longitude." }, 400);
  const before = await getIncident(c.env, id);
  const moved = await relocateIncident(c.env, id, { lat, lon, label, userId: c.get("userId") });
  // Training: a move teaches where the place is, for every later report that names it (lib/training.ts).
  if (moved) {
    const who = await teacher(c.env, c.get("userId"), c.get("role"));
    // The name it was wrongly placed under ("Al Jawf" of "Al Jawf, Libya") and any name given for the new spot.
    const names = [...new Set([label, before?.locationLabel?.split(",")[0]?.trim()].filter((n): n is string => !!n && n.trim().length >= 2))];
    for (const name of names.slice(0, 2))
      await teach(c.env, { kind: "place", country: moved.countryCode, subject: name, detail: { lat, lon, label: label ?? name }, note: "Taught by moving an incident", origin: "correction", authorId: who?.id ?? c.get("userId"), authorName: who?.name ?? null, ref: `incident:${id}` }).catch(() => null);
  }
  return moved ? c.json(moved) : c.json({ error: "Incident not found" }, 404);
});

// ── Teardrop pins (humanitarian, political, crime and other non-armed events), 13 Dec 2026 ──────────────────────

// ── Any teardrop pin (lib/pinEdits.ts): sit:, inc:, db: or stg: references, 13 Dec 2026 ──────────────────────

/** Admin: move a pin. Body: { lat, lon, label? } or { place } (a town in its country, or "lat, lon"). */
liveLayersRouter.put("/pins/:ref/location", requireAdmin, async (c) => {
  const ref = decodeURIComponent(c.req.param("ref") ?? "");
  const info = await pinInfo(c.env, ref);
  if (!info) return c.json({ error: "Incident not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { lat?: unknown; lon?: unknown; label?: unknown; place?: unknown };
  let lat = typeof body.lat === "number" ? body.lat : NaN;
  let lon = typeof body.lon === "number" ? body.lon : NaN;
  let label = typeof body.label === "string" && body.label.trim() ? body.label.trim() : null;
  if (typeof body.place === "string" && body.place.trim()) {
    const text = body.place.trim();
    const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) {
      lat = Number(m[1]);
      lon = Number(m[2]);
    } else {
      try {
        const found = locate({ name: text, country: info.countryCode, lat: null, lng: null });
        lat = found.lat;
        lon = found.lon;
        label = label ?? text.replace(/,.*$/, "");
      } catch {
        return c.json({ error: `Could not find "${text}" in ${info.countryName}. Drag the pin there or give coordinates.` }, 400);
      }
    }
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return c.json({ error: "Give a place, or a latitude and longitude." }, 400);
  const ok = await movePin(c.env, ref, { lat, lon, label, userId: c.get("userId") });
  if (ok) {
    const who = await teacher(c.env, c.get("userId"), c.get("role"));
    const names = [...new Set([label, info.place?.split(",")[0]?.trim()].filter((n): n is string => !!n && n.length >= 2))];
    for (const name of names.slice(0, 2))
      await teach(c.env, { kind: "place", country: info.countryCode, subject: name, detail: { lat, lon, label: label ?? name }, note: "Taught by moving a pin", origin: "correction", authorId: who?.id ?? c.get("userId"), authorName: who?.name ?? null, ref }).catch(() => null);
  }
  return ok ? c.json({ ok: true }) : c.json({ error: "Incident not found" }, 404);
});

/** Admin: correct a pin's category, subcategory, description or date. */
liveLayersRouter.put("/pins/:ref", requireAdmin, async (c) => {
  const ref = decodeURIComponent(c.req.param("ref") ?? "");
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (v: unknown) => (v === undefined ? undefined : typeof v === "string" ? v : null);
  const ok = await editPin(c.env, ref, { masterCategory: str(body.masterCategory), incidentType: str(body.incidentType), summary: str(body.summary), eventDate: str(body.eventDate) }, c.get("userId"));
  return ok ? c.json({ ok: true }) : c.json({ error: "Incident not found" }, 404);
});

/** Admin: delete a pin's incident. */
liveLayersRouter.delete("/pins/:ref", requireAdmin, async (c) => {
  const ref = decodeURIComponent(c.req.param("ref") ?? "");
  const info = await pinInfo(c.env, ref);
  const ok = await deletePin(c.env, ref);
  if (ok && info?.summary) {
    const who = await teacher(c.env, c.get("userId"), c.get("role"));
    await teach(c.env, { kind: "not_incident", country: info.countryCode, subject: info.summary.slice(0, 200), note: "Deleted from the map", origin: "correction", authorId: who?.id ?? c.get("userId"), authorName: who?.name ?? null, ref }).catch(() => null);
  }
  return ok ? c.json({ ok: true }) : c.json({ error: "Incident not found or already deleted." }, 404);
});

/** The subcategories an event can be filed under (lib/incidentTypes.ts), for the edit form. */
liveLayersRouter.get("/situations-subcategories", (c) =>
  c.json({ items: SUBCATEGORY_CODES.map((code) => ({ code, label: subcategoryLabel(code) ?? code })) })
);

/** Admin: move an event's pin. Body: { lat, lon, label? } or { place } (a town in its country, or "lat, lon"). */
liveLayersRouter.put("/situations/:id/location", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { lat?: unknown; lon?: unknown; label?: unknown; place?: unknown };
  const id = c.req.param("id") ?? "";
  const ev = await getSituationEvent(c.env, id);
  if (!ev) return c.json({ error: "Event not found" }, 404);
  let lat = typeof body.lat === "number" ? body.lat : NaN;
  let lon = typeof body.lon === "number" ? body.lon : NaN;
  let label = typeof body.label === "string" && body.label.trim() ? body.label.trim() : null;
  if (typeof body.place === "string" && body.place.trim()) {
    const text = body.place.trim();
    const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) {
      lat = Number(m[1]);
      lon = Number(m[2]);
    } else {
      try {
        const found = locate({ name: text, country: ev.countryCode, lat: null, lng: null });
        lat = found.lat;
        lon = found.lon;
        label = label ?? text.replace(/,.*$/, "");
      } catch {
        return c.json({ error: `Could not find "${text}" in ${ev.countryName}. Drag the pin there or give coordinates.` }, 400);
      }
    }
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return c.json({ error: "Give a place, or a latitude and longitude." }, 400);
  const moved = await relocateSituation(c.env, id, { lat, lon, label, userId: c.get("userId") });
  if (moved) {
    // Training: the move teaches where the place is (lib/training.ts).
    const who = await teacher(c.env, c.get("userId"), c.get("role"));
    const names = [...new Set([label, ev.place].filter((n): n is string => !!n && n.trim().length >= 2))];
    for (const name of names.slice(0, 2))
      await teach(c.env, { kind: "place", country: moved.countryCode, subject: name, detail: { lat, lon, label: label ?? name }, note: "Taught by moving an event", origin: "correction", authorId: who?.id ?? c.get("userId"), authorName: who?.name ?? null, ref: `situation:${id}` }).catch(() => null);
  }
  return moved ? c.json(moved) : c.json({ error: "Event not found" }, 404);
});

/** Admin: correct an event. Body: { masterCategory?, incidentType?, summary?, eventDate? }. */
liveLayersRouter.put("/situations/:id", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (v: unknown) => (v === undefined ? undefined : typeof v === "string" ? v : null);
  const ev = await editSituation(c.env, c.req.param("id") ?? "", {
    masterCategory: str(body.masterCategory),
    incidentType: str(body.incidentType),
    summary: str(body.summary),
    eventDate: str(body.eventDate),
    userId: c.get("userId"),
  });
  return ev ? c.json(ev) : c.json({ error: "Event not found" }, 404);
});

/** Admin: take an event off the map. */
liveLayersRouter.delete("/situations/:id", requireAdmin, async (c) => {
  const id = c.req.param("id") ?? "";
  const ev = await removeSituation(c.env, id);
  if (ev) {
    const who = await teacher(c.env, c.get("userId"), c.get("role"));
    await teach(c.env, { kind: "not_incident", country: ev.countryCode, subject: ev.summary.slice(0, 200), note: "Removed from the map", origin: "correction", authorId: who?.id ?? c.get("userId"), authorName: who?.name ?? null, ref: `situation:${id}` }).catch(() => null);
  }
  return ev ? c.json({ ok: true }) : c.json({ error: "Event not found or already removed." }, 404);
});

/** Admin: undo a move; the incident is placed from its reporting again on the next refresh. */
liveLayersRouter.delete("/conflict-escalation/incidents/:id/location", requireAdmin, async (c) => {
  const ok = await resetIncidentLocation(c.env, c.req.param("id") ?? "");
  return ok ? c.json({ ok: true }) : c.json({ error: "This incident was not moved by hand." }, 404);
});

/** Admin: keep an incident on the map for { days } more days (0 lets it expire), or bring back an expired one. */
liveLayersRouter.post("/conflict-escalation/incidents/:id/keep", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { days?: unknown };
  const days = Math.max(0, Math.min(30, Math.round(Number(body.days ?? 7))));
  const inc = await keepIncident(c.env, c.req.param("id") ?? "", days);
  return inc ? c.json(inc) : c.json({ error: "Incident not found or removed." }, 404);
});

/** Admin: why an area's reporting did or did not become incidents. ?q=tigray (or comma-separated terms)&hours=72 */
liveLayersRouter.get("/conflict-escalation/coverage", requireAdmin, async (c) => {
  const hours = Math.max(6, Math.min(168, Number(c.req.query("hours")) || 72));
  const r = await coverageCheck(c.env, c.req.query("q") ?? "tigray", hours);
  return r ? c.json(r) : c.json({ error: "Give an area or some place names." }, 400);
});

/** Admin: incidents that left the map in the last week, to bring one back. */
liveLayersRouter.get("/conflict-escalation/expired", requireAdmin, async (c) => c.json({ incidents: await recentlyExpired(c.env) }));
/** Admin: find any incident of the last two weeks by a word in it or its reports, to bring it back. */
liveLayersRouter.get("/conflict-escalation/search", requireAdmin, async (c) => c.json({ incidents: await searchIncidents(c.env, c.req.query("q") ?? "") }));

liveLayersRouter.get("/conflict-escalation/incidents/:id", async (c) => {
  const incident = await getIncident(c.env, c.req.param("id"));
  if (!incident) return c.json({ error: "Incident not found" }, 404);
  return c.json(incident);
});

/** A static map of where an escalation incident happened: the province it is in, shaded, with a pin. SVG for the
 *  app, plus the caption that goes beside it. Drawn from bundled borders, so nothing is fetched from a map service. */
liveLayersRouter.get("/conflict-escalation/incidents/:id/map", async (c) => {
  const i = await getIncident(c.env, c.req.param("id"));
  if (!i) return c.json({ error: "Incident not found" }, 404);
  const scene = buildMapScene({ lat: i.lat, lon: i.lon, level: i.level, precision: i.geoPrecision, countryCode: i.countryCode });
  return cachedJson(c.req.raw, async () => ({ svg: sceneToSvg(scene), caption: mapCaption({ locationLabel: i.locationLabel, countryName: i.countryName, precision: i.geoPrecision }, scene), province: scene.provinceName }), 300);
});

/** Kept for clients built before incidents existed, which ask for a
 *  country's "evidence" list: returns the sources of that country's flagged
 *  incidents in the old item shape. New clients read `incident` from the
 *  feature itself. */
liveLayersRouter.get("/conflict-escalation/:code/evidence", async (c) => {
  const code = resolveCountryCode(c.req.param("code"));
  const incidents = code ? (await getMapIncidents(c.env)).filter((i) => i.countryCode === code) : [];
  const items = incidents.flatMap((i) =>
    i.sources.map((s) => ({
      placeName: i.locationLabel ?? i.countryName,
      eventCode: "",
      avgTone: null,
      numMentions: null,
      sourceUrl: s.url,
      dateAdded: s.publishedAt ?? i.updatedAt,
      lat: i.lat,
      lon: i.lon,
      source: "article" as const,
      title: s.title ?? s.domain,
      matchedKeywords: i.indicators.filter((ind) => ind.evidence.some((e) => e.source === s.n)).map((ind) => ind.label),
    }))
  );
  return c.json({ countryCode: (code ?? c.req.param("code")).toUpperCase(), items, fetchedAt: new Date().toISOString() });
});

// Radius for the approximate territory-change circle — a fixed visual
// radius, not a claim of measured extent.
const TERRITORY_CHANGE_RADIUS_KM = 12;
const EARTH_RADIUS_KM = 6371;

/** A plain circle polygon around [lat, lon] — not a real control boundary,
 *  just a way to make "an area near X" visually legible on the map. */
function approximateCircle(lat: number, lon: number, radiusKm: number, points = 24): [number, number][] {
  const coords: [number, number][] = [];
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= points; i++) {
    const angle = (i / points) * 2 * Math.PI;
    const dLat = (radiusKm / EARTH_RADIUS_KM) * Math.cos(angle);
    const dLon = ((radiusKm / EARTH_RADIUS_KM) * Math.sin(angle)) / Math.cos(latRad);
    coords.push([lon + (dLon * 180) / Math.PI, lat + (dLat * 180) / Math.PI]);
  }
  return coords;
}

const TERRITORY_INDICATORS = new Set(["major_territorial_change", "territorial_change", "siege_or_blockade"]);

/** Approximate circles around flagged incidents whose reports include a
 *  territorial change, siege or blockade — taken from the same article-
 *  coded incidents as the escalation markers, so each one is located from
 *  the reporting and carries the quote behind it. (This used to draw a
 *  circle at GDELT's own coordinates for every "occupy territory" event
 *  code worldwide, which is how a Yemen battle ended up drawn on Riyadh.)
 *  Only incidents located to a named place are drawn: a 12 km circle on a
 *  regional or country centroid would claim a precision that isn't there.
 *  Still a marker around a point, NOT a verified control boundary. */
liveLayersRouter.get("/territory-changes", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const incidents = (await getMapIncidents(c.env)).filter(
        (i) => (i.geoPrecision === "place" || i.geoPrecision === "approximate") && i.indicators.some((ind) => TERRITORY_INDICATORS.has(ind.id))
      );
      const features = incidents.map((i) => {
        const ind = i.indicators.find((x) => TERRITORY_INDICATORS.has(x.id))!;
        const ev = ind.evidence[0];
        const src = ev ? i.sources.find((s) => s.n === ev.source) : undefined;
        return {
          type: "Feature" as const,
          geometry: { type: "Polygon" as const, coordinates: [approximateCircle(i.lat, i.lon, TERRITORY_CHANGE_RADIUS_KM)] },
          properties: {
            id: `territory-${i.id}`,
            title: `${i.locationLabel ?? i.countryName}, ${i.countryName}`,
            detail:
              `${ind.label} reported${ev ? `: "${ev.quote}"${src ? ` (${src.domain})` : ""}` : ""}. ` +
              `Approximate ${TERRITORY_CHANGE_RADIUS_KM} km marker around the reported place — NOT a verified control boundary.`,
            time: i.updatedAt,
            url: src?.url ?? i.sources[0]?.url ?? null,
            eventCode: ind.id,
          },
        };
      });
      return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
    },
    60
  );
});

/** Countries with an escalation, coded by intensity and trend, and waves at located escalations that are getting worse: every escalation incident (watch, elevated or critical) from the
 *  last 48 hours, counted under the country it is in. Provinces are returned too, for places where they are drawn
 *  in detail, but the map shades whole countries. Not a front line or a control boundary. */
liveLayersRouter.get("/conflict-zones", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const incidents = await getMapIncidents(c.env);
      const points: EscalationPoint[] = incidents
        .filter((i) => i.geoPrecision === "place" || i.geoPrecision === "approximate" || i.geoPrecision === "region")
        .map((i) => ({ lat: i.lat, lon: i.lon, level: i.level, label: i.locationLabel }));
      const countryPoints: EscalationCountryPoint[] = incidents.map((i) => ({ code: i.countryCode, name: i.countryName, level: i.level }));
      return {
        countries: conflictCountries(countryPoints, await getTrendInputs(c.env, "country_code")),
        waves: escalationWaves(
          incidents
            .filter((i) => i.geoPrecision === "place" || i.geoPrecision === "approximate" || i.geoPrecision === "region")
            .map((i) => ({ id: i.id, lat: i.lat, lon: i.lon, level: i.level, locationLabel: i.locationLabel, countryName: i.countryName })),
          await getTrendInputs(c.env, "incident_id")
        ),
        provinces: conflictProvinces(points),
        windowHours: ACTIVE_WINDOW_HOURS,
        basis: "Countries with an escalation in the last 48 hours, coded by intensity: how many incidents there are and how severe. Whole countries; this is not a front line or control boundary.",
        borders: "Natural Earth (public domain); geoBoundaries (CC BY 4.0) for the DR Congo",
        fetchedAt: new Date().toISOString(),
      };
    },
    120
  );
});

/** The Africa Telegram channels the Lens follows: who runs each, when it was last read and what came back. */
liveLayersRouter.get("/telegram-channels", async (c) => c.json({ channels: await africaChannelStatus(c.env.DB), fetchedAt: new Date().toISOString() }));

/** Humanitarian and political events (not armed conflict) from the last week; see lib/situationEvents.ts. */
liveLayersRouter.get("/situation-events", async (c) => {
  const days = Math.min(30, Math.max(1, Number(c.req.query("days")) || 7));
  return cachedJson(c.req.raw, async () => ({ events: await getSituationEvents(c.env, days), days, fetchedAt: new Date().toISOString() }), 120);
});

/** GPS interference squares from aircraft accuracy reports; see lib/gpsInterference.ts. */
liveLayersRouter.get("/gps-interference", async (c) => cachedJson(c.req.raw, async () => ({ ...(await gpsInterference(c.env.DB)), fetchedAt: new Date().toISOString() }), 300));

/* ── Watch zone edits: an admin's own boundary and colour for a zone (not cached: an edit shows at once) ───────── */

let zoneEditsReady = false;
async function ensureZoneEdits(db: D1Database) {
  if (zoneEditsReady) return;
  await dbRun(db, `CREATE TABLE IF NOT EXISTS watch_zone_overrides (zone_id TEXT PRIMARY KEY, geometry TEXT, color TEXT, updated_by TEXT, updated_at TEXT NOT NULL)`);
  // Added later: the zone's own name, severity and description; the boundary areas added to it (and their combined
  // shape); whether its original area was dropped; whether it is retired; whether an admin made it; its extent.
  const cols = new Set((await dbAll<{ name: string }>(db, `PRAGMA table_info(watch_zone_overrides)`)).map((r) => r.name));
  for (const [name, type] of [["label", "TEXT"], ["severity", "TEXT"], ["description", "TEXT"], ["units", "TEXT"], ["units_geometry", "TEXT"], ["base_dropped", "INTEGER"], ["retired", "INTEGER"], ["custom", "INTEGER"], ["bounds", "TEXT"], ["pattern", "TEXT"]] as const) {
    if (!cols.has(name)) await dbRun(db, `ALTER TABLE watch_zone_overrides ADD COLUMN ${name} ${type}`);
  }
  await redSeaResetOnce(db);
  await piracyOffOnce(db);
  zoneEditsReady = true;
}

/**
 * One-time change (26 Nov 2026, at Simon's request): the Red Sea zone goes back to how it was first drawn (its
 * reshaping, added areas, name, colour and fill cleared), and the hand-drawn Red Sea, AAH/Houthi and piracy zones
 * come off the map. They are retired, not deleted, so they can be brought back from the zone list.
 */
async function redSeaResetOnce(db: D1Database) {
  await dbRun(db, `CREATE TABLE IF NOT EXISTS lens_once (key TEXT PRIMARY KEY, done_at TEXT NOT NULL)`);
  const key = "red_sea_reset_piracy_off_2026_11_26";
  if ((await dbAll<{ key: string }>(db, `SELECT key FROM lens_once WHERE key = ?`, [key])).length) return;
  await dbRun(db, `DELETE FROM watch_zone_overrides WHERE zone_id = 'red-sea'`);
  await dbRun(db, `UPDATE watch_zone_overrides SET retired = 1 WHERE custom = 1 AND (UPPER(label) LIKE '%PIRAC%' OR UPPER(label) LIKE '%AAH%' OR UPPER(label) LIKE '%HOUTHI%' OR UPPER(label) LIKE '%RED SEA%')`);
  await dbRun(db, `INSERT INTO lens_once (key, done_at) VALUES (?, ?)`, [key, dbNow()]);
}

/**
 * Follow-up (26 Nov 2026): a built-in zone renamed for piracy and stretched over the Indian Ocean goes back to its
 * own area and name (its edits cleared); a drawn one comes off the map (retired, so it can be brought back).
 */
async function piracyOffOnce(db: D1Database) {
  const key = "piracy_zone_off_2026_11_26b";
  if ((await dbAll<{ key: string }>(db, `SELECT key FROM lens_once WHERE key = ?`, [key])).length) return;
  await dbRun(db, `DELETE FROM watch_zone_overrides WHERE COALESCE(custom, 0) = 0 AND UPPER(label) LIKE '%PIRAC%'`);
  await dbRun(db, `UPDATE watch_zone_overrides SET retired = 1 WHERE custom = 1 AND UPPER(label) LIKE '%PIRAC%'`);
  await dbRun(db, `INSERT INTO lens_once (key, done_at) VALUES (?, ?)`, [key, dbNow()]);
}
const zoneRing = zod.array(zod.array(zod.number()).min(2).max(3)).min(4).max(50000);
const zoneEditSchema = zod.object({
  geometry: zod
    .union([zod.object({ type: zod.literal("Polygon"), coordinates: zod.array(zoneRing).min(1).max(500) }), zod.object({ type: zod.literal("MultiPolygon"), coordinates: zod.array(zod.array(zoneRing).min(1)).min(1).max(500) })])
    .nullable()
    .optional(),
  color: zod.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  /** Fill pattern (frontend components/fillPatterns.ts). */
  pattern: zod.enum(["solid", "outline", "diagonal", "reverse", "horizontal", "vertical", "net", "grid", "dots", "checks"]).nullable().optional(),
  label: zod.string().trim().min(1).max(100_000).nullable().optional(),
  severity: zod.enum(["war", "high", "elevated"]).nullable().optional(),
  description: zod.string().trim().max(100_000).nullable().optional(),
  /** Boundary areas in the zone: { key, iso, level, id, name } each. */
  units: zod.array(zod.object({ key: zod.string().max(120), iso: zod.string().max(8), level: zod.string().max(8), id: zod.string().max(80), name: zod.string().max(120) })).max(400).nullable().optional(),
  unitsGeometry: zod.object({ type: zod.literal("MultiPolygon"), coordinates: zod.array(zod.array(zoneRing).min(1)).max(3000) }).nullable().optional(),
  baseDropped: zod.boolean().optional(),
  retired: zod.boolean().optional(),
  bounds: zod.object({ minLat: zod.number(), maxLat: zod.number(), minLng: zod.number(), maxLng: zod.number() }).nullable().optional(),
});

interface ZoneEditDbRow {
  zone_id: string;
  geometry: string | null;
  color: string | null;
  label: string | null;
  severity: string | null;
  description: string | null;
  units: string | null;
  units_geometry: string | null;
  base_dropped: number | null;
  retired: number | null;
  custom: number | null;
  bounds: string | null;
  pattern: string | null;
  updated_at: string;
}
const parseJson = <T,>(v: string | null): T | null => {
  try {
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const shapeZoneEdit = (r: ZoneEditDbRow) => ({
  id: r.zone_id,
  geometry: parseJson(r.geometry),
  color: r.color,
  label: r.label,
  severity: r.severity,
  description: r.description,
  units: parseJson(r.units) ?? [],
  unitsGeometry: parseJson(r.units_geometry),
  baseDropped: !!r.base_dropped,
  retired: !!r.retired,
  custom: !!r.custom,
  bounds: parseJson(r.bounds),
  pattern: r.pattern ?? null,
  updatedAt: r.updated_at,
});

liveLayersRouter.get("/watch-zones/overrides", async (c) => {
  await ensureZoneEdits(c.env.DB);
  const rows = await dbAll<ZoneEditDbRow>(c.env.DB, `SELECT * FROM watch_zone_overrides`);
  return c.json({ overrides: rows.map(shapeZoneEdit) });
});

/** Set or clear a zone's boundary and/or colour (null clears that part; clearing both returns the zone to its default). */
liveLayersRouter.put("/watch-zones/:id/override", requireAdmin, async (c) => {
  await ensureZoneEdits(c.env.DB);
  const p = zoneEditSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid edit" }, 400);
  const id = c.req.param("id") ?? "";
  const cur = (await dbAll<ZoneEditDbRow>(c.env.DB, `SELECT * FROM watch_zone_overrides WHERE zone_id = ?`, [id]))[0];
  if (id.startsWith("custom-") && !cur) return c.json({ error: "No such zone" }, 404);
  const d = p.data;
  // Each field: unchanged when left out, cleared with null, set otherwise.
  const pick = <T,>(v: T | null | undefined, old: string | null, enc: (x: T) => string = (x) => String(x)) => (v === undefined ? old : v === null ? null : enc(v));
  const next = {
    geometry: pick(d.geometry, cur?.geometry ?? null, (x) => JSON.stringify(x)),
    color: pick(d.color, cur?.color ?? null),
    label: pick(d.label, cur?.label ?? null),
    severity: pick(d.severity, cur?.severity ?? null),
    description: pick(d.description, cur?.description ?? null),
    units: pick(d.units, cur?.units ?? null, (x) => JSON.stringify(x)),
    units_geometry: pick(d.unitsGeometry, cur?.units_geometry ?? null, (x) => JSON.stringify(x)),
    base_dropped: d.baseDropped === undefined ? (cur?.base_dropped ?? 0) : d.baseDropped ? 1 : 0,
    retired: d.retired === undefined ? (cur?.retired ?? 0) : d.retired ? 1 : 0,
    custom: cur?.custom ?? 0,
    bounds: pick(d.bounds, cur?.bounds ?? null, (x) => JSON.stringify(x)),
    pattern: pick(d.pattern, cur?.pattern ?? null),
  };
  const empty = !next.custom && !next.geometry && !next.color && !next.label && !next.severity && !next.description && !next.units && !next.units_geometry && !next.base_dropped && !next.retired && !next.bounds && !next.pattern;
  if (empty) await dbRun(c.env.DB, `DELETE FROM watch_zone_overrides WHERE zone_id = ?`, [id]);
  else
    await dbRun(
      c.env.DB,
      `INSERT INTO watch_zone_overrides (zone_id, geometry, color, label, severity, description, units, units_geometry, base_dropped, retired, custom, bounds, pattern, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(zone_id) DO UPDATE SET geometry = excluded.geometry, color = excluded.color, pattern = excluded.pattern, label = excluded.label, severity = excluded.severity, description = excluded.description, units = excluded.units, units_geometry = excluded.units_geometry, base_dropped = excluded.base_dropped, retired = excluded.retired, bounds = excluded.bounds, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [id, next.geometry, next.color, next.label, next.severity, next.description, next.units, next.units_geometry, next.base_dropped, next.retired, next.custom, next.bounds, next.pattern, c.get("userId"), dbNow()]
    );
  return c.json({ ok: true, id, geometry: next.geometry ? JSON.parse(next.geometry) : null, color: next.color });
});

/** A new zone made from boundary areas (or a drawn shape). */
liveLayersRouter.post("/watch-zones/custom", requireAdmin, async (c) => {
  await ensureZoneEdits(c.env.DB);
  const p = zoneEditSchema.extend({ label: zod.string().trim().min(1).max(80), bounds: zod.object({ minLat: zod.number(), maxLat: zod.number(), minLng: zod.number(), maxLng: zod.number() }) }).safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid zone" }, 400);
  const d = p.data;
  const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
  await dbRun(
    c.env.DB,
    `INSERT INTO watch_zone_overrides (zone_id, geometry, color, label, severity, description, units, units_geometry, base_dropped, retired, custom, bounds, pattern, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 1, ?, ?, ?, ?)`,
    [id, d.geometry ? JSON.stringify(d.geometry) : null, d.color ?? null, d.label.toUpperCase(), d.severity ?? "elevated", d.description ?? null, d.units ? JSON.stringify(d.units) : null, d.unitsGeometry ? JSON.stringify(d.unitsGeometry) : null, JSON.stringify(d.bounds), d.pattern ?? null, c.get("userId"), dbNow()]
  );
  return c.json({ ok: true, id }, 201);
});

/** Delete a zone an admin made (standing zones are retired instead, and can be brought back). */
liveLayersRouter.delete("/watch-zones/:id", requireAdmin, async (c) => {
  await ensureZoneEdits(c.env.DB);
  const id = c.req.param("id") ?? "";
  if (!id.startsWith("custom-")) return c.json({ error: "Standing zones are retired, not deleted." }, 400);
  await dbRun(c.env.DB, `DELETE FROM watch_zone_overrides WHERE zone_id = ?`, [id]);
  return c.json({ ok: true });
});

/** Watch zones: standing warnings over Africa and Middle East theatres, with the headlines and Telegram posts that name
 *  them and the escalation incidents inside them (lib/watchZones.ts). */
liveLayersRouter.get("/watch-zones", async (c) =>
  cachedJson(
    c.req.raw,
    async () => {
      const [wire, telegram, incidents] = await Promise.all([
        fetchWireArticleItems().catch(() => []),
        fetchTelegramPostItems(c.env.DB).catch(() => []),
        getMapIncidents(c.env).catch(() => []),
      ]);
      const items = [
        ...wire.map((w) => ({ title: w.title, text: w.description, link: w.link, source: w.domain, published: w.published, telegram: false })),
        ...telegram.map((t) => ({ title: t.title.replace(/ \(Telegram: [^)]*\)$/, ""), text: t.text, link: t.link, source: `${t.channel} (Telegram)`, published: t.published, telegram: true })),
      ];
      await ensureZoneEdits(c.env.DB);
      const edits = await dbAll<ZoneEditDbRow>(c.env.DB, `SELECT * FROM watch_zone_overrides`).catch(() => [] as ZoneEditDbRow[]);
      return {
        zones: buildZones(items, incidents, composeZones(edits)),
        basis: "Zones and their severity are an Afrilens editorial rating of the standing situation, not a live measurement. Headlines are matched by the places they name; incidents are the Lens's own escalation incidents inside each zone.",
        fetchedAt: new Date().toISOString(),
      };
    },
    300
  )
);

/** Internet outages confirmed by Cloudflare and the origins of network-layer attacks (lib/cloudflareRadar.ts). */
liveLayersRouter.get("/cloudflare-radar", async (c) =>
  cachedJson(c.req.raw, async () => ({ ...(await readRadar((c.env as unknown as { CLOUDFLARE_RADAR_TOKEN?: string }).CLOUDFLARE_RADAR_TOKEN, COUNTRY_CENTROIDS)), fetchedAt: new Date().toISOString() }), 900)
);

/** Where the map pulses: squares with a surge of incidents, and single incidents that are serious on their own. */
liveLayersRouter.get("/incident-pulses", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const [incidents, history] = await Promise.all([getMapIncidents(c.env), getIncidentHistoryPoints(c.env, BASELINE_DAYS + 4)]);
      const located = incidents.filter((i) => i.geoPrecision === "place" || i.geoPrecision === "approximate" || i.geoPrecision === "region");
      return {
        pulses: incidentPulses(located, history),
        basis: `A place pulses when it has three or more incidents in ${RECENT_HOURS} hours and at least twice its normal level over the ${BASELINE_DAYS} days before, or when one incident is serious on its own. Dashed rings are single-source claims.`,
        fetchedAt: new Date().toISOString(),
      };
    },
    120
  );
});


/** Real, sourced (not invented) signals for splitting OpenSky's one global
 *  feed into Commercial / Private / Military, used by the frontend's
 *  Aviation group. Each function documents exactly what it can and can't
 *  actually tell — this is deliberately NOT a "Private Jets" 4th category:
 *  telling a business jet apart from an ordinary private aircraft needs a
 *  real aircraft-type lookup (make/model), which would mean one API call
 *  per aircraft against OpenSky's separate metadata endpoint — completely
 *  infeasible against thousands of aircraft on an anonymous, rate-limited
 *  quota, so that split isn't attempted rather than being faked.
 *
 *  - Military: icao24 falls in the ICAO24 address block the US DoD is
 *    documented to use (0xADF000–0xAFFFFF — cross-checked against real
 *    assigned military tail numbers, e.g. AE219D/ADFD74/AE2B43, published
 *    by live-mobile-mode-s.eu's own military Mode-S registry for the US).
 *    This only ever catches broadcasting US military aircraft in this one
 *    documented block — most military aircraft worldwide don't broadcast
 *    ADS-B at all, and no comparably well-documented public block exists
 *    for other countries' forces, so this is a real but partial signal,
 *    not a claim of global military coverage.
 *  - Commercial: callsign matches the standard ICAO scheduled-flight
 *    callsign shape (ICAO Doc 8585's 3-letter operator designator + a
 *    numeric flight number, e.g. "UAL2451") — a real, standardized
 *    convention, not a guess, and one that doesn't depend on an airline
 *    code allowlist that could itself be wrong or incomplete.
 *  - Everything else (an aircraft registration as its own callsign, like
 *    "N12345" or "G-ABCD", or no callsign at all) is general aviation —
 *    labeled "Private" here, business jets included. */
const US_MILITARY_ICAO24_MIN = 0xadf000;
const US_MILITARY_ICAO24_MAX = 0xafffff;
const COMMERCIAL_CALLSIGN_RE = /^[A-Z]{3}\d{1,4}[A-Z]?$/;

/** ICAO type designators of business jets, so private aircraft that are business jets can be shown on their own (as the reference platform does). */
const BUSINESS_JET_TYPES = new Set([
  "GLF4", "GLF5", "GLF6", "GL5T", "GL7T", "GL8T", "GLEX", "G150", "G200", "G280", "GALX", "ASTR",
  "C25A", "C25B", "C25C", "C25M", "C500", "C501", "C510", "C525", "C550", "C560", "C56X", "C650", "C680", "C68A", "C700", "C750",
  "CL30", "CL35", "CL60", "CL64", "CRJ2", "F2TH", "F900", "FA10", "FA20", "FA50", "FA6X", "FA7X", "FA8X",
  "E35L", "E50P", "E55P", "E545", "E550", "LJ31", "LJ35", "LJ40", "LJ45", "LJ55", "LJ60", "LJ70", "LJ75",
  "H25A", "H25B", "H25C", "HA4T", "PC24", "BE40", "PRM1", "HDJT", "SF50", "EA50", "BCS1", "BBJ1", "BBJ2",
]);
/** A private aircraft whose type is a business jet becomes "jet"; anything else is unchanged. */
function jetOr(cls: "commercial" | "private" | "military", type: string | null): "commercial" | "private" | "jet" | "military" {
  return cls === "private" && type && BUSINESS_JET_TYPES.has(type.toUpperCase()) ? "jet" : cls;
}

function classifyAviation(icao24: string, callsign: string | null): "commercial" | "private" | "military" {
  const hex = Number.parseInt(icao24, 16);
  if (!Number.isNaN(hex) && hex >= US_MILITARY_ICAO24_MIN && hex <= US_MILITARY_ICAO24_MAX) return "military";
  const trimmed = callsign?.trim().toUpperCase() ?? "";
  if (COMMERCIAL_CALLSIGN_RE.test(trimmed)) return "commercial";
  return "private";
}

/** OpenSky Network's anonymous (keyless) global state vector snapshot.
 *  Anonymous accounts get a much smaller daily credit budget than a
 *  registered account would, and a full-globe query costs several credits
 *  per call — so this route is cached far longer than the others (15 min,
 *  vs. the usual 60s). One shared cache entry means every viewer of this
 *  Lens instance costs the upstream budget one call per 15 minutes, not
 *  one call per viewer per poll. Positions this stale are still a real,
 *  reasonably representative snapshot of global air traffic, just not a
 *  second-by-second tracker — being a good citizen of a free anonymous
 *  quota matters more here than freshness. */
liveLayersRouter.get("/air-traffic", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      // Aircraft over Africa and the Middle East are collected every five minutes by the cron (lib/aircraftCollector.ts)
      // and read here from the database. OpenSky, which often refuses cloud servers, is asked too, with a short wait, for
      // aircraft elsewhere in the world.
      let snap = await readSnapshot(c.env.DB);
      if (!snap) {
        await collectAircraft(c.env).catch(() => null);
        snap = await readSnapshot(c.env.DB);
      }
      const opensky = await readOpenSky().catch((err: unknown) => (err instanceof Error ? err : new Error(String(err))));
      const features: NormalizedFeature[] = [];
      const seen = new Set<string>();
      for (const [hex, callsign, reg, type, mil, lat, lon, alt, spd, trk] of snap?.aircraft ?? []) {
        seen.add(hex);
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lon, lat] },
          properties: {
            id: hex,
            title: callsign || reg || hex,
            time: snap!.at,
            intensity: Math.max(0, Math.min(1, (spd ?? 0) / 550)),
            intensityLabel: [spd != null ? `${spd} kt` : null, alt != null ? `${alt.toLocaleString("en-GB")} ft` : null, trk != null ? `heading ${trk}°` : null].filter(Boolean).join(" · ") || "in flight",
            detail: [type, reg].filter(Boolean).join(" · ") || "adsb.lol",
            url: null,
            aviationClass: mil ? "military" : jetOr(classifyAviation(hex, callsign), type),
            ...(trk != null ? { heading: trk } : {}),
          },
        });
      }
      if (!(opensky instanceof Error)) for (const f of opensky) if (!seen.has(String(f.properties.id))) features.push(f);
      if (features.length === 0) {
        throw new Error(`no aircraft yet (${snap ? `stored picture from ${snap.at} is empty` : "the first collection has not finished"}; ${opensky instanceof Error ? opensky.message : "OpenSky returned none"})`);
      }
      return {
        type: "FeatureCollection",
        features,
        fetchedAt: snap?.at ?? new Date().toISOString(),
        sources: { adsbLol: snap ? `${snap.aircraft.length} aircraft at ${snap.at}, ${snap.pointsRead} of ${snap.pointsRead + snap.pointsFailed} areas read` : "no picture yet", opensky: opensky instanceof Error ? `unavailable: ${opensky.message}` : "ok" },
        attribution: "Aircraft: adsb.lol (ODbL)" + (opensky instanceof Error ? "" : " and OpenSky Network"),
      };
    },
    60
  );
});

/** One aircraft's track: stored positions every fifteen minutes for up to three days, plus where it is now. */
liveLayersRouter.get("/aircraft-track/:hex", async (c) => {
  const hex = c.req.param("hex");
  if (!/^[0-9a-f]{6}$/i.test(hex)) return c.json({ error: "not an aircraft address" }, 400);
  const hours = Number(c.req.query("hours")) || 24;
  return c.json(await aircraftTrack(c.env.DB, hex, hours));
});

/** OpenSky's anonymous quota allows about a hundred worldwide snapshots a day, so one answer (or failure) is reused for 15 minutes. */
let openSkyMemo: { at: number; result: NormalizedFeature[] | Error } | null = null;
async function readOpenSky(): Promise<NormalizedFeature[]> {
  if (openSkyMemo && Date.now() - openSkyMemo.at < 15 * 60_000) {
    if (openSkyMemo.result instanceof Error) throw openSkyMemo.result;
    return openSkyMemo.result;
  }
  const result = await fetchOpenSky().catch((err: unknown) => (err instanceof Error ? err : new Error(String(err))));
  openSkyMemo = { at: Date.now(), result };
  if (result instanceof Error) throw result;
  return result;
}

/** OpenSky's anonymous worldwide snapshot, as map features. Throws when OpenSky does not answer within 6 seconds. */
async function fetchOpenSky(): Promise<NormalizedFeature[]> {
  const res = await fetch("https://opensky-network.org/api/states/all", { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`OpenSky returned ${res.status}`);
  const raw = (await res.json()) as {
    time: number;
    // OpenSky's own fixed-position state vectors (openskynetwork.github.io).
    states: Array<[string, string | null, string, number | null, number | null, number | null, number | null, number | null, boolean, number | null]> | null;
  };
  const features: NormalizedFeature[] = [];
  for (const s of raw.states ?? []) {
    const [icao24, callsign, originCountry, , , lon, lat, , onGround, velocity, heading] = s as unknown as [string, string | null, string, number | null, number | null, number | null, number | null, number | null, boolean, number | null, number | null];
    if (lon == null || lat == null || onGround) continue;
    const speedKts = velocity != null ? velocity * 1.94384 : 0;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon, lat] },
      properties: {
        id: icao24,
        title: callsign?.trim() || icao24,
        time: raw.time ? new Date(raw.time * 1000).toISOString() : null,
        intensity: Math.max(0, Math.min(1, speedKts / 550)),
        intensityLabel: velocity != null ? `${Math.round(speedKts)} kt` : "in flight",
        detail: originCountry,
        url: null,
        aviationClass: classifyAviation(icao24, callsign),
        ...(heading != null ? { heading: Math.round(heading) } : {}),
      },
    });
  }
  return features;
}

/** Country-code (ISO 3166-1 alpha-2) centroids, for attributing a feed
 *  entry that only carries a country code (never a precise lat/lng) to an
 *  approximate map position. Deliberately country-level, not a guess at
 *  street-level — that's genuinely the limit of what the source data
 *  claims to know, and reporting a fake precise position would be worse
 *  than reporting an honest, coarser one. Only the countries actually
 *  likely to show up in a global malware-infrastructure feed are included;
 *  an unlisted code is skipped entirely rather than plotted at (0, 0). */
export const COUNTRY_CENTROIDS: Record<string, [number, number]> = {
  US: [39.8, -98.6], CA: [56.1, -106.3], MX: [23.6, -102.5], BR: [-14.2, -51.9], AR: [-38.4, -63.6],
  GB: [55.4, -3.4], IE: [53.4, -8.2], FR: [46.2, 2.2], DE: [51.2, 10.5], NL: [52.1, 5.3],
  BE: [50.5, 4.5], LU: [49.8, 6.1], CH: [46.8, 8.2], AT: [47.5, 14.6], IT: [41.9, 12.6],
  ES: [40.5, -3.7], PT: [39.4, -8.2], SE: [60.1, 18.6], NO: [60.5, 8.5], FI: [61.9, 25.7],
  DK: [56.3, 9.5], PL: [51.9, 19.1], CZ: [49.8, 15.5], SK: [48.7, 19.7], HU: [47.2, 19.5],
  RO: [45.9, 25.0], BG: [42.7, 25.5], GR: [39.1, 21.8], UA: [48.4, 31.2], RU: [61.5, 105.3],
  BY: [53.7, 27.9], MD: [47.4, 28.4], LT: [55.2, 23.9], LV: [56.9, 24.6], EE: [58.6, 25.0],
  TR: [38.9, 35.2], IR: [32.4, 53.7], IQ: [33.2, 43.7], SA: [23.9, 45.1], AE: [23.4, 53.8],
  IL: [31.0, 34.9], EG: [26.8, 30.8], ZA: [-30.6, 22.9], NG: [9.1, 8.7], KE: [-0.0, 37.9],
  ET: [9.1, 40.5], SS: [7.0, 30.0], SD: [12.9, 30.2], MA: [31.8, -7.1], DZ: [28.0, 1.7],
  CN: [35.9, 104.2], HK: [22.3, 114.2], TW: [23.7, 121.0], JP: [36.2, 138.3], KR: [35.9, 127.8],
  KP: [40.3, 127.5], VN: [14.1, 108.3], TH: [15.9, 100.9], MY: [4.2, 101.9], SG: [1.35, 103.8],
  ID: [-0.8, 113.9], PH: [12.9, 121.8], IN: [20.6, 79.0], PK: [30.4, 69.3], BD: [23.7, 90.4],
  AU: [-25.3, 133.8], NZ: [-41.0, 174.9], KZ: [48.0, 66.9], UZ: [41.4, 64.6],
  UY: [-32.5, -55.8], CL: [-35.7, -71.5], CO: [4.6, -74.3], PE: [-9.2, -75.0], VE: [6.4, -66.6],
  PA: [8.5, -80.8], CR: [9.7, -83.8], DO: [18.7, -70.2], JM: [18.1, -77.3], CU: [21.5, -77.8],
  IS: [64.9, -19.0], HR: [45.1, 15.2], SI: [46.2, 15.0], RS: [44.0, 21.0], AL: [41.2, 20.2],
  CY: [35.1, 33.4], MT: [35.9, 14.4], LI: [47.2, 9.5], MC: [43.7, 7.4], MN: [46.9, 103.8],
  QA: [25.4, 51.2], KW: [29.3, 47.5], OM: [21.5, 55.9], JO: [30.6, 36.2], LB: [33.9, 35.9],
  SY: [34.8, 39.0], YE: [15.6, 48.5], AF: [33.9, 67.7], LK: [7.9, 80.7], NP: [28.4, 84.1],
  MM: [21.9, 96.0], KH: [12.6, 105.0], LA: [19.9, 102.5], GE: [42.3, 43.4], AM: [40.1, 45.0],
  AZ: [40.1, 47.6],
};

/** Feodo Tracker (part of abuse.ch, the same nonprofit threat-intel
 *  community behind URLhaus and ThreatFox): a free, keyless, continuously
 *  updated list of IP addresses currently confirmed to be running a
 *  botnet command-and-control server for one of a handful of well-known
 *  malware families. This is genuinely real, actively-maintained threat
 *  intelligence — not the "attack in progress" animated-line theater that
 *  vendor marketing cyberattack maps show (which is illustrative, not
 *  live telemetry). What it represents is precise: confirmed C2
 *  infrastructure locations (by the hosting country the IP resolves to,
 *  which may itself be a proxy or bulletproof-hosting jurisdiction rather
 *  than the operator's real location) — not attacks landing anywhere in
 *  real time. Labeled honestly as that on the frontend rather than as a
 *  generic "cyberattacks" layer. */
liveLayersRouter.get("/malware-infrastructure", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const res = await fetch("https://feodotracker.abuse.ch/downloads/ipblocklist.json");
      if (!res.ok) throw new Error(`Feodo Tracker returned ${res.status}`);
      const raw = (await res.json()) as Array<{
        ip_address: string;
        port: number;
        status: string;
        hostname: string | null;
        as_number: number | null;
        as_name: string | null;
        country: string | null;
        malware: string | null;
        first_seen: string | null;
        last_online: string | null;
      }>;

      // Several C2 servers commonly share a hosting country — jittering
      // each one a small random amount around that country's centroid
      // keeps them visually distinguishable as separate points instead of
      // one dot silently absorbing N servers, without implying any of
      // them has a precision the source data doesn't actually have.
      const jitter = () => (Math.random() - 0.5) * 4;

      const features: NormalizedFeature[] = [];
      for (const entry of raw) {
        if (entry.status !== "online") continue; // only currently-active C2s, not historical/offline entries
        const centroid = entry.country ? COUNTRY_CENTROIDS[entry.country.toUpperCase()] : undefined;
        if (!centroid) continue; // unattributable country code — skip rather than mislocate
        const [lat, lng] = centroid;
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lng + jitter(), lat + jitter()] },
          properties: {
            id: `${entry.ip_address}:${entry.port}`,
            title: entry.malware ?? "Unknown malware family",
            time: entry.last_online,
            intensity: 0.7,
            intensityLabel: entry.country ?? "Unknown",
            detail: entry.as_name ?? entry.hostname ?? "",
            url: null,
          },
        });
      }
      return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
    },
    600 // 10 min — this list refreshes on abuse.ch's side roughly hourly, not second-by-second
  );
});

/** Module-scope, not per-request: within one warm Worker isolate this
 *  avoids re-parsing the GeoLite2 database on every single request, on top
 *  of the Cache API layer below that avoids re-downloading it. Cleared
 *  naturally whenever the isolate recycles (a fresh cold start just
 *  re-fetches from cache/upstream), so this is a speed optimization, not a
 *  source of staleness beyond what the Cache API TTL already allows. */
let geoliteReaderCache: { reader: MmdbReader<CountryResponse>; cachedAt: number } | null = null;
const GEOLITE_REFRESH_MS = 30 * 24 * 60 * 60 * 1000; // 30 days — GeoLite2 itself only publishes new builds ~weekly, and country-level assignment changes rarely

/** MaxMind's "gzip" download isn't a bare gzip of the .mmdb file — it's a
 *  gzip-compressed **tar archive** containing a dated folder with the
 *  .mmdb plus COPYRIGHT.txt/README.txt (confirmed against a real
 *  third-party bug report — github.com/amule-org/amule PR #1624 — after
 *  this route's first version, which skipped this step, turned out to
 *  fail: MmdbReader can't parse a raw tar stream). This is a minimal,
 *  dependency-free reader for exactly the subset of the tar format
 *  actually needed here (find the first entry ending in ".mmdb", read its
 *  USTAR octal size field, return its bytes) — not a general-purpose tar
 *  library, since nothing else in this pipeline needs one. */
function extractMmdbFromTar(tarBytes: Uint8Array): Uint8Array {
  const decoder = new TextDecoder();
  let offset = 0;
  while (offset + 512 <= tarBytes.length) {
    const header = tarBytes.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break; // an all-zero block marks the end of the archive
    const nameEnd = header.subarray(0, 100).indexOf(0);
    const name = decoder.decode(header.subarray(0, nameEnd === -1 ? 100 : nameEnd));
    const sizeField = decoder.decode(header.subarray(124, 136)).replace(/\0/g, "").trim();
    const size = Number.parseInt(sizeField, 8) || 0;
    const dataStart = offset + 512;
    if (name.endsWith(".mmdb")) return tarBytes.slice(dataStart, dataStart + size);
    offset = dataStart + Math.ceil(size / 512) * 512; // skip this entry's data, rounded up to the next 512-byte block
  }
  throw new Error("No .mmdb file found inside MaxMind's GeoLite2 tar archive");
}

/** Downloads (or serves from cache) MaxMind's free GeoLite2-Country
 *  database and returns a ready-to-query reader. Free tier, but a
 *  registered account + license key is required (MaxMind's own download
 *  API, not a paywall on the data itself) — GeoLite2 is explicitly
 *  licensed for commercial use with attribution, unlike the free tiers of
 *  IP-geolocation *APIs* like IPinfo (which bar exactly this "embed it in
 *  your own commercial dashboard" use case — checked directly against
 *  ipinfo.io/terms-of-service before choosing this instead). Cached via
 *  the Cache API as the already-extracted .mmdb bytes (not the raw
 *  tar.gz), so a cold isolate doesn't need to re-download from MaxMind or
 *  redo the tar extraction either. */
async function getGeoliteCountryReader(env: Env): Promise<MmdbReader<CountryResponse> | null> {
  if (!env.MAXMIND_ACCOUNT_ID || !env.MAXMIND_LICENSE_KEY) return null; // not configured yet — /live-malware reports this plainly rather than guessing a location

  if (geoliteReaderCache && Date.now() - geoliteReaderCache.cachedAt < GEOLITE_REFRESH_MS) {
    return geoliteReaderCache.reader;
  }

  const cache = caches.default;
  const cacheKey = new Request("https://internal.the-lens/geolite2-country.mmdb");
  let bytes: Uint8Array;
  const cached = await cache.match(cacheKey);
  if (cached) {
    bytes = new Uint8Array(await cached.arrayBuffer());
  } else {
    const auth = "Basic " + btoa(`${env.MAXMIND_ACCOUNT_ID}:${env.MAXMIND_LICENSE_KEY}`);
    const res = await fetch("https://download.maxmind.com/geoip/databases/GeoLite2-Country/download?suffix=gzip", {
      headers: { Authorization: auth },
      redirect: "follow", // MaxMind's own docs note this permalink 302s to a presigned R2 URL
    });
    if (!res.ok || !res.body) throw new Error(`MaxMind GeoLite2 download returned ${res.status}`);
    // One gzip layer wraps a tar archive — decompressed with the
    // platform's own native Compression Streams API (no JS gzip
    // dependency needed), then unwrapped with extractMmdbFromTar above.
    const decompressed = res.body.pipeThrough(new DecompressionStream("gzip"));
    const tarBytes = new Uint8Array(await new Response(decompressed).arrayBuffer());
    bytes = extractMmdbFromTar(tarBytes);
    await cache.put(cacheKey, new Response(bytes.slice(0), { headers: { "Cache-Control": `public, max-age=${GEOLITE_REFRESH_MS / 1000}` } }));
  }

  const reader = new MmdbReader<CountryResponse>(Buffer.from(bytes));
  geoliteReaderCache = { reader, cachedAt: Date.now() };
  return reader;
}

interface ThreatFoxIoc {
  ioc: string;
  ioc_type: string;
  threat_type: string;
  malware_printable: string;
  first_seen: string;
  confidence_level: number;
}

/** ThreatFox (abuse.ch): a real, free indicator-of-compromise feed —
 *  active malware C2/distribution IOCs reported in the last 24h. Requires
 *  the same Auth-Key abuse.ch now mandates across its APIs (see
 *  ABUSECH_AUTH_KEY in bindings.ts). Only ioc_type "ip:port" entries are
 *  usable here — ThreatFox's other IOC types (domains, URLs, hashes)
 *  carry no IP to geolocate at all, so they're skipped rather than
 *  mislocated or dropped onto a fake point. */
async function fetchThreatFoxIps(authKey: string): Promise<ThreatFoxIoc[]> {
  const res = await fetch("https://threatfox-api.abuse.ch/api/v1/", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Auth-Key": authKey },
    body: JSON.stringify({ query: "get_iocs", days: 1 }),
  });
  if (!res.ok) throw new Error(`ThreatFox returned ${res.status}`);
  const raw = (await res.json()) as { query_status: string; data?: ThreatFoxIoc[] };
  if (raw.query_status !== "ok") throw new Error(`ThreatFox query_status: ${raw.query_status}`);
  return (raw.data ?? []).filter((d) => d.ioc_type === "ip:port");
}

/** "Live Malware" — matches the reference platform's real NETWORK INTEL flyout (screenshot:
 *  a dedicated rail group with LIVE MALWARE and BOTNET C2 SERVERS rows).
 *  Real ThreatFox IOC data, geolocated to a country centroid via GeoLite2
 *  — both credentials genuinely required, so this 502s with a specific,
 *  honest reason (not a generic upstream failure) until an account owner
 *  sets ABUSECH_AUTH_KEY and the two MAXMIND_* secrets. See the comments
 *  on fetchThreatFoxIps and getGeoliteCountryReader for why each one is
 *  sourced the way it is (ACLED and IPinfo were both considered and
 *  rejected over commercial-use licensing terms). */
liveLayersRouter.get("/live-malware", async (c) => {
  if (!c.env.ABUSECH_AUTH_KEY) {
    return Response.json({ error: "Live Malware not configured — ABUSECH_AUTH_KEY secret is unset" }, { status: 502 });
  }
  const geolite = await getGeoliteCountryReader(c.env);
  if (!geolite) {
    return Response.json({ error: "Live Malware not configured — MAXMIND_ACCOUNT_ID/MAXMIND_LICENSE_KEY secrets are unset" }, { status: 502 });
  }

  return cachedJson(
    c.req.raw,
    async () => {
      const iocs = await fetchThreatFoxIps(c.env.ABUSECH_AUTH_KEY!);
      const jitter = () => (Math.random() - 0.5) * 4; // same reasoning as /malware-infrastructure's own jitter — several IOCs sharing one country shouldn't collapse onto one point

      const features: NormalizedFeature[] = [];
      for (const ioc of iocs) {
        const ip = ioc.ioc.split(":")[0];
        let countryCode: string | undefined;
        try {
          countryCode = geolite.get(ip)?.country?.iso_code;
        } catch {
          continue; // malformed/unparseable IP — skip rather than mislocate
        }
        const centroid = countryCode ? COUNTRY_CENTROIDS[countryCode.toUpperCase()] : undefined;
        if (!centroid) continue;
        const [lat, lng] = centroid;
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lng + jitter(), lat + jitter()] },
          properties: {
            id: ioc.ioc,
            title: ioc.malware_printable || ioc.threat_type,
            time: ioc.first_seen,
            intensity: Math.max(0, Math.min(1, ioc.confidence_level / 100)),
            intensityLabel: `${ioc.confidence_level}% confidence`,
            detail: countryCode ?? "Unknown",
            url: null,
          },
        });
      }
      return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
    },
    600 // 10 min — matches /malware-infrastructure's own TTL; ThreatFox's get_iocs endpoint itself only covers the last 24h, not second-by-second data anyway
  );
});

/** Major ports, naval bases, and shipping chokepoints — a static reference
 *  dataset, not a live feed. This is deliberate, not a placeholder: checked
 *  directly against the reference platform's own open-source code rather than assumed, its own "Maritime" layer turns out to
 *  be exactly this — the same fixed list of ports/chokepoints/bases,
 *  refreshed once a day, zero external API calls. There is no free global
 *  live-AIS source to match (see the /air-traffic comment above for the
 *  same reasoning applied to flights, where OpenSky actually does exist);
 *  unlike flights, for ships nothing keyless and truly global does. So
 *  this reproduces real, public, verifiable facts (published cargo
 *  throughput, canal traffic shares, named naval fleets) rather than
 *  faking vessel positions that would look live but wouldn't be. */
const MARITIME_PORTS: Array<{ name: string; country: string; lat: number; lng: number; kind: "container" | "energy" | "naval"; stat: string }> = [
  { name: "Shanghai", country: "CN", lat: 31.23, lng: 121.47, kind: "container", stat: "47.3M TEU/yr — world's busiest container port" },
  { name: "Singapore", country: "SG", lat: 1.26, lng: 103.84, kind: "container", stat: "37.2M TEU/yr" },
  { name: "Ningbo-Zhoushan", country: "CN", lat: 29.87, lng: 121.55, kind: "container", stat: "33.3M TEU/yr" },
  { name: "Shenzhen", country: "CN", lat: 22.54, lng: 114.05, kind: "container", stat: "30.0M TEU/yr" },
  { name: "Busan", country: "KR", lat: 35.10, lng: 129.04, kind: "container", stat: "22.7M TEU/yr" },
  { name: "Rotterdam", country: "NL", lat: 51.90, lng: 4.50, kind: "container", stat: "14.5M TEU/yr — Europe's largest port" },
  { name: "Dubai (Jebel Ali)", country: "AE", lat: 25.01, lng: 55.06, kind: "container", stat: "14.0M TEU/yr" },
  { name: "Antwerp", country: "BE", lat: 51.30, lng: 4.40, kind: "container", stat: "12.0M TEU/yr" },
  { name: "Los Angeles", country: "US", lat: 33.74, lng: -118.27, kind: "container", stat: "9.9M TEU/yr — busiest US container port" },
  { name: "Hamburg", country: "DE", lat: 53.55, lng: 9.97, kind: "container", stat: "8.7M TEU/yr" },
  { name: "Felixstowe", country: "GB", lat: 51.96, lng: 1.35, kind: "container", stat: "3.8M TEU/yr — UK's busiest container port" },
  { name: "Colombo", country: "LK", lat: 6.94, lng: 79.84, kind: "container", stat: "7.2M TEU/yr" },
  { name: "Ras Tanura", country: "SA", lat: 26.64, lng: 50.16, kind: "energy", stat: "≈ 6.5M bpd throughput — world's largest oil export terminal" },
  { name: "Fujairah", country: "AE", lat: 25.14, lng: 56.35, kind: "energy", stat: "≈ 3.5M bpd, key bunkering hub outside the Strait of Hormuz" },
  { name: "Novorossiysk", country: "RU", lat: 44.72, lng: 37.77, kind: "energy", stat: "≈ 2.8M bpd — Russia's main Black Sea oil terminal" },
  { name: "Houston Ship Channel", country: "US", lat: 29.73, lng: -95.27, kind: "energy", stat: "≈ 2.5M bpd — core of US Gulf Coast refining" },
  { name: "Kharg Island", country: "IR", lat: 29.24, lng: 50.33, kind: "energy", stat: "≈ 2.0M bpd — Iran's main oil export terminal" },
  { name: "Primorsk", country: "RU", lat: 60.35, lng: 28.70, kind: "energy", stat: "≈ 1.6M bpd — Russia's main Baltic oil terminal" },
  { name: "Norfolk Naval Station", country: "US", lat: 36.95, lng: -76.33, kind: "naval", stat: "US Atlantic Fleet — world's largest naval base" },
  { name: "San Diego Naval Base", country: "US", lat: 32.69, lng: -117.15, kind: "naval", stat: "US Pacific Fleet" },
  { name: "Pearl Harbor", country: "US", lat: 21.35, lng: -157.97, kind: "naval", stat: "US Pacific Fleet" },
  { name: "Yokosuka", country: "JP", lat: 35.28, lng: 139.67, kind: "naval", stat: "US 7th Fleet forward base" },
  { name: "Severomorsk", country: "RU", lat: 69.07, lng: 33.42, kind: "naval", stat: "Russian Northern Fleet HQ" },
  { name: "Tartus", country: "SY", lat: 34.89, lng: 35.89, kind: "naval", stat: "Russia's only Mediterranean naval facility" },
  { name: "Zhanjiang", country: "CN", lat: 21.20, lng: 110.39, kind: "naval", stat: "PLA Navy South Sea Fleet HQ" },
  { name: "Portsmouth", country: "GB", lat: 50.80, lng: -1.11, kind: "naval", stat: "Royal Navy home port" },
  { name: "Toulon", country: "FR", lat: 43.12, lng: 5.93, kind: "naval", stat: "French Navy Mediterranean fleet HQ" },
  { name: "Visakhapatnam", country: "IN", lat: 17.69, lng: 83.30, kind: "naval", stat: "Indian Navy Eastern Naval Command HQ" },
];

const MARITIME_CHOKEPOINTS: Array<{ name: string; lat: number; lng: number; stat: string }> = [
  { name: "Strait of Hormuz", lat: 26.57, lng: 56.25, stat: "≈ 21M bpd oil transits — world's most critical oil chokepoint" },
  { name: "Strait of Malacca", lat: 2.50, lng: 101.50, stat: "≈ 16M bpd oil; busiest strait by vessel count" },
  { name: "Suez Canal", lat: 30.43, lng: 32.34, stat: "≈ 12% of world trade by volume" },
  { name: "Bab el-Mandeb", lat: 12.58, lng: 43.33, stat: "≈ 6.2M bpd oil — gateway between Red Sea and Gulf of Aden" },
  { name: "Panama Canal", lat: 9.08, lng: -79.68, stat: "≈ 5% of world trade by volume" },
  { name: "Turkish Straits (Bosphorus/Dardanelles)", lat: 41.12, lng: 29.07, stat: "≈ 3M bpd oil — sole Black Sea outlet" },
  { name: "Danish Straits", lat: 55.70, lng: 12.60, stat: "≈ 3.2M bpd oil — sole Baltic Sea outlet" },
  { name: "Taiwan Strait", lat: 24.00, lng: 119.00, stat: "≈ 88% of the world's largest container ships transit annually" },
];

liveLayersRouter.get("/maritime", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const features: NormalizedFeature[] = [];
      for (const p of MARITIME_PORTS) {
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [p.lng, p.lat] },
          properties: {
            id: `port:${p.name}`,
            title: p.name,
            time: null,
            intensity: p.kind === "naval" ? 0.5 : 0.7,
            intensityLabel: p.kind === "container" ? "Port" : p.kind === "energy" ? "Energy terminal" : "Naval base",
            detail: p.stat,
            url: null,
          },
        });
      }
      for (const cp of MARITIME_CHOKEPOINTS) {
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [cp.lng, cp.lat] },
          properties: {
            id: `chokepoint:${cp.name}`,
            title: cp.name,
            time: null,
            intensity: 0.9,
            intensityLabel: "Chokepoint",
            detail: cp.stat,
            url: null,
          },
        });
      }
      return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
    },
    86400 // 1 day — this is reference data, not a feed; nothing here changes minute to minute
  );
});

/** Operating nuclear power stations worldwide — another static reference
 *  dataset, same reasoning as MARITIME_PORTS above: there's no live,
 *  keyless global feed for this (and nothing here would meaningfully
 *  change minute to minute even if there were), so this reproduces real,
 *  public facts instead of faking a live sensor network. Sourced from
 *  Wikipedia's "List of nuclear power stations" (in turn drawn from the
 *  IAEA's Power Reactor Information System), restricted to sites currently
 *  listed as operating — under-construction and permanently-shut-down
 *  sites are left out since the reference platform's own "Nuclear Facilities" row reads as
 *  current facilities, not a historical registry. Not an exhaustive IAEA
 *  export, but a substantial, real, individually-verifiable list (173
 *  sites) rather than a placeholder handful. */
const NUCLEAR_FACILITIES: Array<{ name: string; country: string; lat: number; lng: number }> = [
  { name: "Akademik Lomonosov", country: "RU", lat: 69.7097, lng: 170.3061 },
  { name: "Almaraz", country: "ES", lat: 39.80806, lng: -5.69694 },
  { name: "Angra", country: "BR", lat: -23.00833, lng: -44.47389 },
  { name: "Arkansas Nuclear One", country: "US", lat: 35.31028, lng: -93.23139 },
  { name: "Ascó", country: "ES", lat: 41.2, lng: 0.56944 },
  { name: "Astravets", country: "BY", lat: 54.76194, lng: 26.12 },
  { name: "Atucha", country: "AR", lat: -33.9675, lng: -59.205 },
  { name: "Balakovo", country: "RU", lat: 52.09111, lng: 47.95528 },
  { name: "Barakah", country: "AE", lat: 23.985, lng: 52.28361 },
  { name: "Beaver Valley", country: "US", lat: 40.62333, lng: -80.43056 },
  { name: "Belleville", country: "FR", lat: 47.50972, lng: 2.875 },
  { name: "Beloyarsk", country: "RU", lat: 56.84167, lng: 61.3225 },
  { name: "Beznau", country: "CH", lat: 47.55194, lng: 8.22778 },
  { name: "Blayais", country: "FR", lat: 45.25583, lng: -0.69306 },
  { name: "Bohunice", country: "SK", lat: 48.49444, lng: 17.68194 },
  { name: "Borssele", country: "NL", lat: 51.43083, lng: 3.71833 },
  { name: "Braidwood", country: "US", lat: 41.24361, lng: -88.22917 },
  { name: "Browns Ferry", country: "US", lat: 34.70389, lng: -87.11861 },
  { name: "Bruce", country: "CA", lat: 44.32528, lng: -81.59944 },
  { name: "Brunswick", country: "US", lat: 33.95833, lng: -78.01028 },
  { name: "Bugey", country: "FR", lat: 45.8, lng: 5.27083 },
  { name: "Bushehr", country: "IR", lat: 28.82972, lng: 50.88611 },
  { name: "Byron", country: "US", lat: 42.07417, lng: -89.28194 },
  { name: "Callaway", country: "US", lat: 38.76167, lng: -91.78 },
  { name: "Calvert Cliffs", country: "US", lat: 38.43194, lng: -76.44222 },
  { name: "Catawba", country: "US", lat: 35.05167, lng: -81.07 },
  { name: "Cattenom", country: "FR", lat: 49.41583, lng: 6.21806 },
  { name: "Cernavodă", country: "RO", lat: 44.32222, lng: 28.05722 },
  { name: "Changjiang", country: "CN", lat: 19.46028, lng: 108.9 },
  { name: "Chashma", country: "PK", lat: 32.39028, lng: 71.4625 },
  { name: "Chinon", country: "FR", lat: 47.23056, lng: 0.17056 },
  { name: "Chooz", country: "FR", lat: 50.09, lng: 4.78944 },
  { name: "Civaux", country: "FR", lat: 46.45667, lng: 0.65278 },
  { name: "Clinton", country: "US", lat: 40.17222, lng: -88.835 },
  { name: "Cofrentes", country: "ES", lat: 39.21667, lng: -1.05 },
  { name: "Columbia", country: "US", lat: 46.47111, lng: -119.33389 },
  { name: "Comanche Peak", country: "US", lat: 32.29833, lng: -97.785 },
  { name: "Cooper", country: "US", lat: 40.36194, lng: -95.64139 },
  { name: "Cruas", country: "FR", lat: 44.63306, lng: 4.75667 },
  { name: "Dampierre", country: "FR", lat: 47.73306, lng: 2.51667 },
  { name: "Darlington", country: "CA", lat: 43.87278, lng: -78.71972 },
  { name: "Davis-Besse", country: "US", lat: 41.59667, lng: -83.08639 },
  { name: "Daya Bay", country: "CN", lat: 22.59778, lng: 114.54361 },
  { name: "Diablo Canyon", country: "US", lat: 35.21083, lng: -120.85611 },
  { name: "Doel", country: "BE", lat: 51.32472, lng: 4.25861 },
  { name: "Donald C. Cook", country: "US", lat: 41.97528, lng: -86.56583 },
  { name: "Dresden", country: "US", lat: 41.38972, lng: -88.26806 },
  { name: "Dukovany", country: "CZ", lat: 49.085, lng: 16.14889 },
  { name: "Edwin I. Hatch", country: "US", lat: 31.93417, lng: -82.34389 },
  { name: "Embalse", country: "AR", lat: -32.232, lng: -64.443 },
  { name: "Fermi", country: "US", lat: 41.96278, lng: -83.2575 },
  { name: "Fangchenggang", country: "CN", lat: 21.66667, lng: 108.56306 },
  { name: "Fangjiashan", country: "CN", lat: 30.44139, lng: 120.94167 },
  { name: "Flamanville", country: "FR", lat: 49.53639, lng: -1.88167 },
  { name: "Forsmark", country: "SE", lat: 60.40333, lng: 18.16667 },
  { name: "Fuqing", country: "CN", lat: 25.44417, lng: 119.44611 },
  { name: "Genkai", country: "JP", lat: 33.51556, lng: 129.83722 },
  { name: "Ginna", country: "US", lat: 43.27778, lng: -77.31 },
  { name: "Gösgen", country: "CH", lat: 47.36583, lng: 7.96667 },
  { name: "Golfech", country: "FR", lat: 44.10667, lng: 0.84528 },
  { name: "Grand Gulf", country: "US", lat: 32.00667, lng: -91.04833 },
  { name: "Gravelines", country: "FR", lat: 51.01528, lng: 2.13611 },
  { name: "Haiyang", country: "CN", lat: 36.70917, lng: 121.38167 },
  { name: "Hamaoka", country: "JP", lat: 34.62361, lng: 138.1425 },
  { name: "Hanbit", country: "KR", lat: 35.415, lng: 126.42389 },
  { name: "Hanul", country: "KR", lat: 37.09278, lng: 129.38361 },
  { name: "Hartlepool", country: "GB", lat: 54.635, lng: -1.18083 },
  { name: "H. B. Robinson", country: "US", lat: 34.40278, lng: -80.15833 },
  { name: "Heysham", country: "GB", lat: 54.02889, lng: -2.91611 },
  { name: "Higashidōri", country: "JP", lat: 41.18806, lng: 141.39028 },
  { name: "Hongyanhe", country: "CN", lat: 39.79778, lng: 121.47194 },
  { name: "Hope Creek", country: "US", lat: 39.46778, lng: -75.53806 },
  { name: "Ikata", country: "JP", lat: 33.49083, lng: 132.31139 },
  { name: "James A. FitzPatrick", country: "US", lat: 43.5233, lng: -76.3983 },
  { name: "Joseph M. Farley", country: "US", lat: 31.22306, lng: -85.11167 },
  { name: "Kalinin", country: "RU", lat: 57.90556, lng: 35.06028 },
  { name: "Kaiga", country: "IN", lat: 14.86528, lng: 74.43944 },
  { name: "Kakrapar", country: "IN", lat: 21.23861, lng: 73.35 },
  { name: "Karachi", country: "PK", lat: 24.847167, lng: 66.78825 },
  { name: "Kashiwazaki-Kariwa", country: "JP", lat: 37.42917, lng: 138.59528 },
  { name: "Khmelnytskyi", country: "UA", lat: 50.30139, lng: 26.64972 },
  { name: "Koeberg", country: "ZA", lat: -33.67639, lng: 18.43194 },
  { name: "Kola", country: "RU", lat: 67.46667, lng: 32.46667 },
  { name: "Kori", country: "KR", lat: 35.31694, lng: 129.3 },
  { name: "Kozloduy", country: "BG", lat: 43.74611, lng: 23.77056 },
  { name: "Krško", country: "SI", lat: 45.93833, lng: 15.51556 },
  { name: "Kudankulam", country: "IN", lat: 8.16833, lng: 77.7125 },
  { name: "Kursk", country: "RU", lat: 51.675, lng: 35.60556 },
  { name: "Laguna Verde", country: "MX", lat: 19.72083, lng: -96.40639 },
  { name: "LaSalle", country: "US", lat: 41.24556, lng: -88.66917 },
  { name: "Leibstadt", country: "CH", lat: 47.60306, lng: 8.18472 },
  { name: "Leningrad", country: "RU", lat: 59.84722, lng: 29.04361 },
  { name: "Leningrad II", country: "RU", lat: 59.83056, lng: 29.05722 },
  { name: "Limerick", country: "US", lat: 40.22667, lng: -75.58722 },
  { name: "Ling Ao", country: "CN", lat: 22.60472, lng: 114.55139 },
  { name: "Loviisa", country: "FI", lat: 60.37222, lng: 26.34722 },
  { name: "McGuire", country: "US", lat: 35.4325, lng: -80.94833 },
  { name: "Madras", country: "IN", lat: 12.5575, lng: 80.175 },
  { name: "Metsamor", country: "AM", lat: 40.18083, lng: 44.14889 },
  { name: "Mihama", country: "JP", lat: 35.70333, lng: 135.96333 },
  { name: "Millstone", country: "US", lat: 41.31194, lng: -72.16861 },
  { name: "Monticello", country: "US", lat: 45.33361, lng: -93.84917 },
  { name: "Mochovce", country: "SK", lat: 48.26389, lng: 18.45694 },
  { name: "Narora", country: "IN", lat: 28.15806, lng: 78.40944 },
  { name: "Nine Mile Point", country: "US", lat: 43.52083, lng: -76.40694 },
  { name: "Ningde", country: "CN", lat: 27.04611, lng: 120.28833 },
  { name: "Nogent", country: "FR", lat: 48.51528, lng: 3.51778 },
  { name: "North Anna", country: "US", lat: 38.06056, lng: -77.78944 },
  { name: "Novovoronezh I", country: "RU", lat: 51.275, lng: 39.2 },
  { name: "Novovoronezh II", country: "RU", lat: 51.277, lng: 39.203 },
  { name: "Oconee", country: "US", lat: 34.79389, lng: -82.89806 },
  { name: "Ōi", country: "JP", lat: 35.54056, lng: 135.65194 },
  { name: "Olkiluoto", country: "FI", lat: 61.23694, lng: 21.44083 },
  { name: "Onagawa", country: "JP", lat: 38.40111, lng: 141.49972 },
  { name: "Oskarshamn", country: "SE", lat: 57.41556, lng: 16.67111 },
  { name: "Paks", country: "HU", lat: 46.5725, lng: 18.85417 },
  { name: "Palo Verde", country: "US", lat: 33.38917, lng: -112.865 },
  { name: "Paluel", country: "FR", lat: 49.85806, lng: 0.63556 },
  { name: "Penly", country: "FR", lat: 49.97667, lng: 1.21194 },
  { name: "Peach Bottom", country: "US", lat: 39.75833, lng: -76.26806 },
  { name: "Perry", country: "US", lat: 41.80083, lng: -81.14333 },
  { name: "Pickering", country: "CA", lat: 43.81167, lng: -79.06583 },
  { name: "Point Beach", country: "US", lat: 44.28111, lng: -87.53667 },
  { name: "Point Lepreau", country: "CA", lat: 45.06889, lng: -66.45472 },
  { name: "Prairie Island", country: "US", lat: 44.62167, lng: -92.63306 },
  { name: "Qinshan", country: "CN", lat: 30.43556, lng: 120.95639 },
  { name: "Quad Cities", country: "US", lat: 41.72639, lng: -90.31 },
  { name: "Rajasthan", country: "IN", lat: 24.87222, lng: 75.61389 },
  { name: "Ringhals", country: "SE", lat: 57.25972, lng: 12.11083 },
  { name: "River Bend", country: "US", lat: 30.7567, lng: -91.333 },
  { name: "Rivne", country: "UA", lat: 51.32778, lng: 25.89167 },
  { name: "Rostov", country: "RU", lat: 47.59944, lng: 42.37194 },
  { name: "Saint-Alban", country: "FR", lat: 45.40444, lng: 4.75444 },
  { name: "Saint-Laurent", country: "FR", lat: 47.72, lng: 1.5775 },
  { name: "Saint Lucie", country: "US", lat: 27.34861, lng: -80.24639 },
  { name: "Salem", country: "US", lat: 39.46278, lng: -75.53556 },
  { name: "Sanmen", country: "CN", lat: 29.10111, lng: 121.63972 },
  { name: "Seabrook", country: "US", lat: 42.89889, lng: -70.85083 },
  { name: "Sendai", country: "JP", lat: 31.83361, lng: 130.18972 },
  { name: "Sequoyah", country: "US", lat: 35.22639, lng: -85.09167 },
  { name: "Shearon Harris", country: "US", lat: 35.6333, lng: -78.955 },
  { name: "Shidao Bay", country: "CN", lat: 36.9722, lng: 122.5289 },
  { name: "Shika", country: "JP", lat: 37.06111, lng: 136.72639 },
  { name: "Shimane", country: "JP", lat: 35.53833, lng: 132.99917 },
  { name: "Sizewell B", country: "GB", lat: 52.21333, lng: 1.61861 },
  { name: "Smolensk", country: "RU", lat: 54.16917, lng: 33.24667 },
  { name: "South Texas", country: "US", lat: 28.79556, lng: -96.04889 },
  { name: "South Ukraine", country: "UA", lat: 47.81667, lng: 31.21667 },
  { name: "Surry", country: "US", lat: 37.16556, lng: -76.69778 },
  { name: "Susquehanna", country: "US", lat: 41.08889, lng: -76.14889 },
  { name: "Taishan", country: "CN", lat: 21.90944, lng: 112.97917 },
  { name: "Takahama", country: "JP", lat: 35.52222, lng: 135.50472 },
  { name: "Tarapur", country: "IN", lat: 19.82778, lng: 72.66111 },
  { name: "Temelín", country: "CZ", lat: 49.18, lng: 14.37611 },
  { name: "Tianwan", country: "CN", lat: 34.68694, lng: 119.45972 },
  { name: "Tihange", country: "BE", lat: 50.53472, lng: 5.2725 },
  { name: "Tokai", country: "JP", lat: 36.46639, lng: 140.60667 },
  { name: "Tomari", country: "JP", lat: 43.03611, lng: 140.5125 },
  { name: "Torness", country: "GB", lat: 55.96806, lng: -2.40917 },
  { name: "Tricastin", country: "FR", lat: 44.32972, lng: 4.73222 },
  { name: "Trillo", country: "ES", lat: 40.70111, lng: -2.62194 },
  { name: "Tsuruga", country: "JP", lat: 35.67278, lng: 136.07722 },
  { name: "Turkey Point", country: "US", lat: 25.43417, lng: -80.33056 },
  { name: "Vandellòs", country: "ES", lat: 40.95139, lng: 0.86667 },
  { name: "Virgil C. Summer", country: "US", lat: 34.29861, lng: -81.31472 },
  { name: "Vogtle", country: "US", lat: 33.14306, lng: -81.76583 },
  { name: "Waterford", country: "US", lat: 29.99528, lng: -90.47111 },
  { name: "Watts Bar", country: "US", lat: 35.60278, lng: -84.78944 },
  { name: "Wolf Creek", country: "US", lat: 38.23889, lng: -95.68889 },
  { name: "Wolseong", country: "KR", lat: 35.71111, lng: 129.475 },
  { name: "Yangjiang", country: "CN", lat: 21.70972, lng: 112.26056 },
  { name: "Zaporizhzhia", country: "UA", lat: 47.51222, lng: 34.58583 },
  { name: "Zhangzhou", country: "CN", lat: 23.8292, lng: 117.4917 },
];

interface AisSnapshot {
  connected: boolean;
  vessels: { mmsi: number; name: string | null; lat: number; lng: number; speedKn: number | null; courseDeg: number | null; lastUpdate: string }[];
  fetchedAt: string;
}

/** Real global live vessel positions from AISstream.io, held by
 *  AisIngestionActor's persistent outbound WebSocket (see that file for
 *  the connection/reconnect logic and bindings.ts's AISSTREAM_API_KEY
 *  comment for why this source, chosen after checking the alternatives
 *  directly and its explicit lack of published terms accepted as a known
 *  trade-off). A short 15s cache here isn't slowing anything down —
 *  AISstream.io itself pushes updates continuously, so this just caps how
 *  often concurrent Lens viewers each re-poll the Durable Object. */
liveLayersRouter.get("/ais-vessels", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      if (!c.env.AISSTREAM_API_KEY) {
        throw new Error("AISSTREAM_API_KEY not set — sign up free at aisstream.io, generate a key, and set it as a Worker secret");
      }
      const id = c.env.AIS_INGESTION_ACTOR.idFromName("global");
      const resp = await c.env.AIS_INGESTION_ACTOR.get(id).fetch("http://ais-ingestion-actor/snapshot");
      const snapshot = await resp.json<AisSnapshot>();

      const features: NormalizedFeature[] = snapshot.vessels.map((v) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [v.lng, v.lat] },
        properties: {
          id: `vessel:${v.mmsi}`,
          title: v.name ?? `MMSI ${v.mmsi}`,
          time: v.lastUpdate,
          intensity: v.speedKn !== null ? Math.min(v.speedKn / 25, 1) : 0.3,
          intensityLabel: v.speedKn !== null ? `${v.speedKn.toFixed(1)} kn` : "Speed unknown",
          detail: v.courseDeg !== null ? `Course ${v.courseDeg.toFixed(0)}°` : "AIS position report",
          url: null,
        },
      }));
      return { type: "FeatureCollection", features, fetchedAt: snapshot.fetchedAt, connected: snapshot.connected };
    },
    15
  );
});

/** UCDP's GED 26.1 is the annual release, and its coverage stops at the end of the previous year, so a recent
 *  window comes back empty. The monthly Candidate release (same endpoint, candidate version string) carries
 *  the most recent months. Bump this when UCDP publishes a newer candidate version. */
const UCDP_RECENT_VERSION = "26.0.8";

interface UcdpEvent {
  id: number;
  date_start: string;
  date_end: string;
  latitude: number;
  longitude: number;
  best: number;
  type_of_violence: string;
  side_a: string;
  side_b: string;
  country: string;
  conflict_name?: string;
}

const UCDP_VIOLENCE_TYPES: Record<string, string> = {
  "1": "State-based violence",
  "2": "Non-state violence",
  "3": "One-sided violence",
};

/** UCDP's Georeferenced Event Dataset (GED) — validated, academically-coded
 *  historical conflict events (CC BY 4.0, verified commercial-safe directly
 *  against ucdp.uu.se/downloads). A deliberately different thing from
 *  /conflict-events above (GDELT's real-time, unverified news-mention
 *  feed): this is slower to update but each event carries a real
 *  best-estimate death toll and a validated actor pairing, not a text
 *  match. Requires UCDP_API_TOKEN (see bindings.ts for how to request one
 *  — it's not self-serve, so this reports plainly that it's unconfigured
 *  rather than 502ing with no explanation). Scoped to the last 180 days —
 *  UCDP publishes the GED periodically, not daily, so a shorter window
 *  would often show nothing at all. */
liveLayersRouter.get("/ucdp-conflict-events", async (c) => {
  if (!c.env.UCDP_API_TOKEN) {
    return Response.json(
      { error: "UCDP Conflict Events not configured — UCDP_API_TOKEN secret is unset (request one from UCDP first, see bindings.ts's comment)" },
      { status: 502 }
    );
  }
  return cachedJson(
    c.req.raw,
    async () => {
      const startDate = new Date(Date.now() - 180 * 86_400_000).toISOString().slice(0, 10);
      const url = `https://ucdpapi.pcr.uu.se/api/gedevents/${UCDP_RECENT_VERSION}?pagesize=500&StartDate=${startDate}`;
      const res = await fetch(url, {
        headers: { "x-ucdp-access-token": c.env.UCDP_API_TOKEN! },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`UCDP API returned ${res.status}`);
      const data = (await res.json()) as { Result?: UcdpEvent[] };
      const events = data.Result ?? [];

      const features: NormalizedFeature[] = events
        .filter((e) => Number.isFinite(e.latitude) && Number.isFinite(e.longitude))
        .map((e) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [e.longitude, e.latitude] },
          properties: {
            id: `ucdp:${e.id}`,
            title: `${e.side_a} vs ${e.side_b}`,
            time: e.date_end ?? e.date_start ?? null,
            intensity: Math.min((e.best ?? 0) / 50, 1),
            intensityLabel: `${e.best ?? 0} killed (best est.)`,
            detail: `${UCDP_VIOLENCE_TYPES[e.type_of_violence] ?? "Conflict event"} — ${e.country}${e.conflict_name ? ` (${e.conflict_name})` : ""}`,
            url: null,
          },
        }));

      return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
    },
    3600
  );
});

/** Satellite fire detections (NASA FIRMS, VIIRS on NOAA-20 and Suomi NPP, and NOAA-21), last 24 hours, over the
 *  Horn of Africa and Sudan. Each detection is a roughly 375 m pixel where the satellite saw heat. The WFS endpoint and
 *  its region and source names follow FIRMS's MapServer documentation (firms2 wfs-info); BBOX order is south, west, north, east. Needs FIRMS_MAP_KEY. */
const FIRMS_BBOX = "-35,-18,38,52";
/** FIRMS serves each region from its own WFS path. Africa is split across these two; the Europe path returns nothing for Africa.
 *  The Middle East is not covered yet: no FIRMS region for it is confirmed in FIRMS's documentation. */
const FIRMS_REGIONS = ["Northern_and_Central_Africa", "Southern_Africa"] as const;
const FIRMS_SATELLITES = { noaa20: "NOAA-20 (VIIRS)", snpp: "Suomi NPP (VIIRS)", noaa21: "NOAA-21 (VIIRS)" } as const;
/** Pixels within about 1 km (0.01 degrees) of each other in the same satellite pass count as touching. */
const FIRMS_TOUCH_DEG = 0.01;

type FireRaw = { lat: number; lon: number; source: string; date: string | null; time: string; frp: number; confidence: string; daynight: string | null };

/** Point features for the map from raw detections, each with how many detections touch it in the same pass. */
/**
 * One point per fire spot per day: the three satellites pass over each fire several times a day, and drawing every
 * pass stacks two to six identical dots on each spot (a full November day over Africa is well over 60,000 raw
 * detections). Detections within about 400 m on the same day become one point, the strongest pass, which notes how
 * many passes saw it. The busiest spots come first if a cap is ever reached.
 */
export const FIRE_SPOT_DEG = 0.004;
export const FIRE_MAX_POINTS = 60000;
export function mergePasses(raw: FireRaw[]): { raw: FireRaw[]; passes: Map<FireRaw, number>; total: number } {
  const best = new Map<string, { r: FireRaw; n: number }>();
  for (const r of raw) {
    const k = `${r.date}|${Math.round(r.lat / FIRE_SPOT_DEG)}|${Math.round(r.lon / FIRE_SPOT_DEG)}`;
    const cur = best.get(k);
    if (!cur) best.set(k, { r, n: 1 });
    else {
      cur.n++;
      if (r.frp > cur.r.frp) cur.r = r;
    }
  }
  const kept = [...best.values()].sort((a, b) => b.r.frp - a.r.frp).slice(0, FIRE_MAX_POINTS);
  return { raw: kept.map((x) => x.r), passes: new Map(kept.map((x) => [x.r, x.n])), total: best.size };
}

export function fireFeatures(input: FireRaw[]): NormalizedFeature[] {
  const { raw, passes } = mergePasses(input);
  // Count touching detections: same satellite, same pass (date and time), within about 1 km.
  const cell = (v: number) => Math.floor(v / FIRMS_TOUCH_DEG);
  const buckets = new Map<string, FireRaw[]>();
  for (const r of raw) {
    const k = `${r.source}|${r.date}|${r.time}|${cell(r.lat)}|${cell(r.lon)}`;
    const arr = buckets.get(k);
    if (arr) arr.push(r); else buckets.set(k, [r]);
  }
  const touching = (r: FireRaw) => {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const arr = buckets.get(`${r.source}|${r.date}|${r.time}|${cell(r.lat) + dy}|${cell(r.lon) + dx}`);
      if (arr) for (const o of arr) if (o !== r && Math.abs(o.lat - r.lat) <= FIRMS_TOUCH_DEG && Math.abs(o.lon - r.lon) <= FIRMS_TOUCH_DEG) n++;
    }
    return n;
  };
  const seen = new Set<string>();
  const features: NormalizedFeature[] = [];
  for (const r of raw) {
    const id = `firms:${r.lat.toFixed(4)}:${r.lon.toFixed(4)}:${r.date ?? ""}:${r.time}:${r.source}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const satName = Object.entries(FIRMS_SATELLITES).find(([k]) => r.source === k || r.source.includes(`_${k}_`))?.[1] ?? "VIIRS";
    const iso = r.date ? `${r.date}T${r.time.slice(0, 2)}:${r.time.slice(2, 4)}:00Z` : null;
    const near = touching(r);
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r.lon, r.lat] },
      properties: {
        id,
        title: "Satellite fire detection",
        time: iso,
        intensity: Math.min(r.frp / 50, 1),
        intensityLabel: r.frp ? `${r.frp.toFixed(1)} MW` : "fire detected",
        detail: [
          `${satName}, ${r.daynight === "N" ? "night" : "day"} pass`,
          r.confidence ? `${r.confidence} confidence` : null,
          near > 0 ? `${near + 1} touching detections in the same pass` : "single detection",
          (passes.get(r) ?? 1) > 1 ? `seen on ${passes.get(r)} satellite passes that day (strongest shown)` : null,
          "375 m pixel. Source: NASA FIRMS.",
        ].filter(Boolean).join(". "),
        url: null,
      },
    });
  }
  return features;
}

/** How many 5,000-detection pages the live fallback reads per region and satellite (20,000 detections). */
const FIRMS_LIVE_PAGES = 4;
/** The stored collection is used for the live layer while its last run is this recent. */
const FIRMS_STORED_FRESH_MS = 6 * 3600_000;

/**
 * Fire detections for the last 24 hours (or 7 days).
 *
 * Until Nov 2026 this asked FIRMS for the first 5,000 detections of each region and satellite and stopped there.
 * In the northern dry season (November to March) Northern and Central Africa alone has many times that, so the north
 * was cut short while Southern Africa, winding down, came through whole: the map showed most fire in the south when
 * most was in the north. It now reads the stored collection (lib/firmsHistory.ts), which pages through everything,
 * and only falls back to FIRMS directly, paging up to FIRMS_LIVE_PAGES, when the collection is not fresh.
 */
liveLayersRouter.get("/firms-fires", async (c) => {
  const key = c.env.FIRMS_MAP_KEY;
  const window = c.req.query("window") === "7d" ? "7days" : "24hrs";
  const sources = (Object.keys(FIRMS_SATELLITES) as (keyof typeof FIRMS_SATELLITES)[]).map((sat) => `fires_${sat}_${window}`);
  if (!key) {
    return c.json({ configured: false, type: "FeatureCollection", features: [], fetchedAt: new Date().toISOString() });
  }
  return cachedJson(
    c.req.raw,
    async () => {
      if (window === "24hrs") {
        const stored = await storedFires(c.env.DB, new Date()).catch(() => null);
        if (stored) return { configured: true, type: "FeatureCollection", features: fireFeatures(stored.raw), source: "stored collection", collectedAt: stored.collectedAt, fetchedAt: new Date().toISOString() };
      }
      const jobs = FIRMS_REGIONS.flatMap((region) => sources.map((source) => ({ region, source })));
      const results = await Promise.all(
        jobs.map(async ({ region, source }) => {
          const features: { geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> }[] = [];
          let truncated = true;
          for (let page = 0; page < FIRMS_LIVE_PAGES; page++) {
            const url = `https://firms.modaps.eosdis.nasa.gov/mapserver/wfs/${region}/${encodeURIComponent(key)}/?SERVICE=WFS&REQUEST=GetFeature&VERSION=2.0.0&TYPENAME=ms:${source}&STARTINDEX=${page * 5000}&COUNT=5000&SRSNAME=urn:ogc:def:crs:EPSG::4326&BBOX=${FIRMS_BBOX},urn:ogc:def:crs:EPSG::4326&outputformat=geojson`;
            const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
            if (!res.ok) throw new Error(`FIRMS returned ${res.status}`);
            const batch = ((await res.json()) as { features?: typeof features }).features ?? [];
            features.push(...batch);
            if (batch.length < 5000) {
              truncated = false;
              break;
            }
          }
          return { region, source, features, truncated };
        })
      );
      const raw: FireRaw[] = [];
      for (const { source, features } of results) {
        for (const f of features) {
          const [lon, lat] = f.geometry?.coordinates ?? [];
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          const p = f.properties ?? {};
          raw.push({
            lat,
            lon,
            source,
            date: typeof p.acq_date === "string" ? p.acq_date : null,
            time: typeof p.acq_time === "string" || typeof p.acq_time === "number" ? String(p.acq_time).padStart(4, "0") : "",
            frp: typeof p.frp === "number" ? p.frp : Number(p.frp) || 0,
            confidence: p.confidence != null ? String(p.confidence) : "",
            daynight: typeof p.daynight === "string" ? p.daynight : null,
          });
        }
      }
      const diagnostics = results.map(({ region, source, features, truncated }) => ({ region, source, rawFeatures: features.length, truncated }));
      return { configured: true, type: "FeatureCollection", features: fireFeatures(raw), source: "FIRMS live", diagnostics, fetchedAt: new Date().toISOString() };
    },
    3600
  );
});

/** The last 24 hours from the stored collection, if the collector has finished a run recently. */
export async function storedFires(db: D1Database, now: Date): Promise<{ raw: FireRaw[]; collectedAt: string } | null> {
  await ensureFireHistorySchema(db);
  const run = await db.prepare(`SELECT finished_at, status FROM fire_collector_runs WHERE run_key = 'firms'`).first<{ finished_at: string | null; status: string | null }>();
  if (!run?.finished_at || now.getTime() - Date.parse(run.finished_at) > FIRMS_STORED_FRESH_MS) return null;
  const cutoff = new Date(now.getTime() - 24 * 3600_000);
  const day = cutoff.toISOString().slice(0, 10);
  const hhmm = cutoff.toISOString().slice(11, 16).replace(":", "");
  const rows = await db
    .prepare(`SELECT acq_date, acq_time, lat, lon, satellite, frp, confidence, daynight FROM fire_detections WHERE acq_date > ? OR (acq_date = ? AND acq_time >= ?) LIMIT 100000`)
    .bind(day, day, hhmm)
    .all<{ acq_date: string; acq_time: string; lat: number; lon: number; satellite: string; frp: number | null; confidence: string | null; daynight: string | null }>();
  const list = rows.results ?? [];
  if (list.length === 0) return null;
  return {
    collectedAt: run.finished_at,
    raw: list.map((r) => ({ lat: r.lat, lon: r.lon, source: r.satellite, date: r.acq_date, time: r.acq_time, frp: r.frp ?? 0, confidence: r.confidence ?? "", daynight: r.daynight })),
  };
}

/** Internet connectivity by country against a quiet baseline week, from IODA. Cached for 15 minutes. */
liveLayersRouter.get("/connectivity", (c) => cachedJson(c.req.raw, () => readConnectivity(), 900));

/** Fire history from D1 (collected by lib/firmsHistory.ts): one row per UTC day, with the count per satellite. */
liveLayersRouter.get("/fire-history/days", async (c) => {
  if (!c.env.FIRMS_MAP_KEY) return c.json({ configured: false, days: [], lastCollectedAt: null });
  await ensureFireHistorySchema(c.env.DB);
  const requested = Number(c.req.query("days"));
  const span = Number.isFinite(requested) ? Math.min(Math.max(Math.floor(requested), 1), 90) : 30;
  const toDate = new Date();
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  const to = dayKey(toDate);
  const from = dayKey(new Date(toDate.getTime() - (span - 1) * 86_400_000));
  const rows = await c.env.DB.prepare(
    `SELECT acq_date AS date, satellite, COUNT(*) AS n FROM fire_detections WHERE acq_date BETWEEN ? AND ? GROUP BY acq_date, satellite`
  )
    .bind(from, to)
    .all<{ date: string; satellite: string; n: number }>();
  const last = await c.env.DB.prepare(
    `SELECT started_at, finished_at, status, fetched, inserted, truncated, error FROM fire_collector_runs WHERE run_key = 'firms'`
  ).first<{ started_at: string; finished_at: string | null; status: string | null; fetched: number | null; inserted: number | null; truncated: string | null; error: string | null }>();
  // The earliest day collected: days before it were never fetched, so the timeline must not read them as quiet.
  const earliest = await c.env.DB.prepare(`SELECT MIN(acq_date) AS d FROM fire_detections`).first<{ d: string | null }>();

  const byDate = new Map<string, Record<string, number>>();
  for (const r of rows.results ?? []) {
    const entry = byDate.get(r.date) ?? {};
    entry[r.satellite] = r.n;
    byDate.set(r.date, entry);
  }
  const days = [];
  for (let i = 0; i < span; i++) {
    const date = dayKey(new Date(Date.parse(from) + i * 86_400_000));
    const counts = byDate.get(date) ?? {};
    const sats = Object.keys(FIRMS_HISTORY_SATELLITES) as (keyof typeof FIRMS_HISTORY_SATELLITES)[];
    const bySat = Object.fromEntries(sats.map((s) => [s, counts[s] ?? 0]));
    days.push({ date, total: sats.reduce((sum, s) => sum + bySat[s], 0), ...bySat });
  }
  return c.json({
    configured: true,
    from,
    to,
    coveredFrom: earliest?.d ?? null,
    days,
    lastCollectedAt: last?.finished_at ?? null,
    // What the last collection run did, so a zero timeline can be explained from the app.
    lastRun: last
      ? { startedAt: last.started_at, finishedAt: last.finished_at, status: last.status, fetched: last.fetched ?? 0, inserted: last.inserted ?? 0, truncated: last.truncated, error: last.error }
      : null,
  });
});

/** Fires over a span of days, grouped into cells of about 5 km (0.05 degrees): one point per cell with its count, so a
 *  long range stays a few thousand points rather than every detection. */
liveLayersRouter.get("/fire-history/range", async (c) => {
  if (!c.env.FIRMS_MAP_KEY) return c.json({ configured: false, type: "FeatureCollection", features: [] });
  const from = c.req.query("from") ?? "";
  const to = c.req.query("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return c.json({ error: "from and to must be YYYY-MM-DD, with from not after to" }, 400);
  }
  await ensureFireHistorySchema(c.env.DB);
  const rows = await c.env.DB.prepare(
    `SELECT CAST(ROUND(lat / 0.05) AS INTEGER) AS gy, CAST(ROUND(lon / 0.05) AS INTEGER) AS gx,
            COUNT(*) AS n, SUM(COALESCE(frp, 0)) AS frp,
            AVG(lat) AS lat, AVG(lon) AS lon,
            MIN(acq_date || acq_time) AS first_at, MAX(acq_date || acq_time) AS last_at
       FROM fire_detections WHERE acq_date BETWEEN ? AND ? GROUP BY gy, gx`
  )
    .bind(from, to)
    .all<{ gy: number; gx: number; n: number; frp: number; lat: number; lon: number; first_at: string; last_at: string }>();
  const iso = (v: string) => `${v.slice(0, 10)}T${v.slice(10, 12)}:${v.slice(12, 14)}:00Z`;
  const features = (rows.results ?? []).map((r) => ({
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [r.lon, r.lat] as [number, number] },
    properties: {
      id: `cell:${r.gy}:${r.gx}`,
      title: "Fire detections in this area",
      time: iso(r.last_at),
      intensity: Math.min(r.n / 50, 1),
      intensityLabel: `${r.n} detection${r.n === 1 ? "" : "s"}`,
      detail: `${r.n} detections between ${from} and ${to}. Total radiative power ${Math.round(r.frp)} MW. Source: NASA FIRMS.`,
      url: null,
      count: r.n,
      frpTotal: Math.round(r.frp),
      firstTime: iso(r.first_at),
      lastTime: iso(r.last_at),
    },
  }));
  return c.json({ configured: true, type: "FeatureCollection", from, to, features });
});

/** Every stored detection for one UTC day, as the same point features the map already draws. */
liveLayersRouter.get("/fire-history/day", async (c) => {
  if (!c.env.FIRMS_MAP_KEY) return c.json({ configured: false, type: "FeatureCollection", features: [] });
  const date = c.req.query("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return c.json({ error: "date must be YYYY-MM-DD" }, 400);
  await ensureFireHistorySchema(c.env.DB);
  const rows = await c.env.DB.prepare(
    `SELECT id, acq_date, acq_time, lat, lon, satellite, frp, confidence, daynight FROM fire_detections WHERE acq_date = ? LIMIT 50000`
  )
    .bind(date)
    .all<{ id: string; acq_date: string; acq_time: string; lat: number; lon: number; satellite: string; frp: number | null; confidence: string | null; daynight: string | null }>();
  const features: NormalizedFeature[] = (rows.results ?? []).map((r) => {
    const satName = FIRMS_HISTORY_SATELLITES[r.satellite as keyof typeof FIRMS_HISTORY_SATELLITES] ?? "VIIRS";
    const frp = r.frp ?? 0;
    return {
      type: "Feature",
      geometry: { type: "Point", coordinates: [r.lon, r.lat] },
      properties: {
        id: r.id,
        title: "Satellite fire detection",
        time: `${r.acq_date}T${r.acq_time.slice(0, 2)}:${r.acq_time.slice(2, 4)}:00Z`,
        intensity: Math.min(frp / 50, 1),
        intensityLabel: frp ? `${frp.toFixed(1)} MW` : "fire detected",
        detail: [
          `${satName}, ${r.daynight === "N" ? "night" : "day"} pass`,
          r.confidence ? `${r.confidence} confidence` : null,
          "375 m pixel. Source: NASA FIRMS.",
        ].filter(Boolean).join(". "),
        url: null,
      },
    };
  });
  return c.json({ configured: true, type: "FeatureCollection", date, features });
});

/** Countries with active conflict: UCDP has recorded organised violence there in the last 90 days. Independent of
 *  the platform's own alerts. Needs UCDP_API_TOKEN; without it this says so rather than failing. */
liveLayersRouter.get("/active-conflicts", async (c) => {
  if (!c.env.UCDP_API_TOKEN) {
    return c.json({ configured: false, windowDays: 90, countries: [], unmatched: [], fetchedAt: new Date().toISOString() });
  }
  return cachedJson(
    c.req.raw,
    async () => {
      const startDate = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
      const events: UcdpEvent[] = [];
      let url: string | null = `https://ucdpapi.pcr.uu.se/api/gedevents/${UCDP_RECENT_VERSION}?pagesize=1000&StartDate=${startDate}`;
      for (let page = 0; url && page < 20; page++) {
        const res: Response = await fetch(url, { headers: { "x-ucdp-access-token": c.env.UCDP_API_TOKEN! }, signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`UCDP API returned ${res.status}`);
        const data = (await res.json()) as { Result?: UcdpEvent[]; NextPageUrl?: string | null };
        events.push(...(data.Result ?? []));
        url = data.NextPageUrl || null;
      }
      const { countries, unmatched } = activeCountries(events);
      return { configured: true, windowDays: 90, countries, unmatched, fetchedAt: new Date().toISOString() };
    },
    21600
  );
});

/** Real, computed sea-lane geometries — see maritimeLanes.ts for exactly
 *  how these were generated and sanity-checked (searoute-js over a real
 *  marnet/Oak Ridge maritime network, not hand-drawn waypoints). Served as
 *  reference data, same 1-day cache as /maritime and /nuclear-facilities. */
liveLayersRouter.get("/maritime-lines", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => ({ lanes: REAL_SHIPPING_LANES, fetchedAt: new Date().toISOString() }),
    86400
  );
});

/** Submarine telecom cables — worth documenting exactly why this is
 *  OpenStreetMap rather than TeleGeography's actual submarinecablemap.com
 *  data, which is what the reference platform itself visually resembles and what was
 *  originally asked for. Checked directly against TeleGeography's own
 *  licensing page (telegeography.com/license-geocoded-map-data): that
 *  dataset is an annual, sales-negotiated commercial license delivered
 *  over a private S3 bucket/SFTP — no self-serve API, no published price,
 *  no free tier. The various GitHub mirrors of "www.submarinecablemap.com"
 *  that turn up in a search are unauthorized copies of that same licensed
 *  data, not a real alternative license — scraping or rehosting those
 *  would just be using TeleGeography's paid product through a side door,
 *  so neither is used here.
 *
 *  OpenStreetMap has its own real, independently-mapped tagging for this —
 *  seamark:type=cable_submarine for the routes, telecom=
 *  cable_landing_station for landing points (openstreetmap wiki) — mapped
 *  by the volunteer/nautical-charting community, ODbL-licensed, free, no
 *  key. Coverage is real but genuinely thinner than TeleGeography's
 *  telecom-operator-sourced dataset, especially away from busy landing
 *  hubs — this will not visually match submarinecablemap.com cable for
 *  cable, and that's a data-availability fact, not a bug here.
 *
 *  Cable route color is a stable hash of the cable's own OSM name (or its
 *  way id, if unnamed) into a fixed palette — same idea as
 *  submarinecablemap.com giving each system its own consistent color, just
 *  computed rather than manually assigned per system. */
const SUBMARINE_CABLE_COLORS = [
  "#3fd0ff", "#ff6b6b", "#4dff9e", "#ffd23f", "#c77dff", "#ff9d4f",
  "#4fd1ff", "#ff4fa3", "#7c9cff", "#00E676", "#ffb443", "#e0e0e0",
  "#f06292", "#64dd17", "#ffab40", "#40c4ff",
];

function stableHashColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return SUBMARINE_CABLE_COLORS[Math.abs(h) % SUBMARINE_CABLE_COLORS.length];
}

interface OverpassElement {
  type: "way" | "node" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
  members?: Array<{ type: string; ref: number; role?: string; geometry?: Array<{ lat: number; lon: number }> }>;
}

/**
 * Every way OpenStreetMap mappers tag a submarine telecom cable, not only the nautical-chart one. Until Nov 2026
 * the layer asked only for seamark:type=cable_submarine (about 200 lines); many cables are mapped instead as
 * telecom=line or the older communication=line with location=underwater/submarine, as cable=submarine, or as a
 * relation grouping a system's segments. Power cables are filtered out afterwards (isPowerCable).
 */
export const SUBMARINE_CABLE_QUERY = `[out:json][timeout:120];(
  way["seamark:type"="cable_submarine"];
  relation["seamark:type"="cable_submarine"];
  way["telecom"="line"]["location"~"underwater|submarine|underwater;"];
  relation["telecom"="line"]["location"~"underwater|submarine"];
  way["communication"="line"]["location"~"underwater|submarine"];
  way["cable"="submarine"]["power"!~"."];
  way["submarine"="yes"]["telecom"];
  way["submarine"="yes"]["communication"];
  relation["type"="route"]["route"~"^(telecom|submarine_cable|cable)$"];
  node["telecom"="cable_landing_station"];
);out geom;`;

/** The public Overpass servers, tried in turn: the main one is often busy with a query this size. */
const OVERPASS_SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

async function overpassCables(fetcher: typeof fetch = fetch): Promise<{ elements: OverpassElement[] }> {
  let last: unknown = null;
  for (const server of OVERPASS_SERVERS) {
    try {
      const res = await fetcher(server, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(SUBMARINE_CABLE_QUERY)}`,
        signal: AbortSignal.timeout(110000),
      });
      if (!res.ok) throw new Error(`Overpass API (${new URL(server).host}) returned ${res.status}`);
      return (await res.json()) as { elements: OverpassElement[] };
    } catch (err) {
      last = err;
    }
  }
  throw last instanceof Error ? last : new Error("Overpass API unavailable");
}

/** Power interconnectors share some of the same tags; this layer is telecom only, like submarinecablemap.com. */
export function isPowerCable(tags: Record<string, string>): boolean {
  return tags["seamark:cable_submarine:category"] === "power" || tags.power === "cable" || tags.power === "line" || tags.route === "power" || /power|hvdc|interconnector/i.test(tags["cable"] === "submarine" ? tags.name ?? "" : "");
}

liveLayersRouter.get("/submarine-cables", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const data = await overpassCables();
      const cables: Array<{ points: [number, number][]; label: string; color: string }> = [];
      const landingPoints: NormalizedFeature[] = [];

      const seenWays = new Set<number>();
      const addLine = (geometry: Array<{ lat: number; lon: number }> | undefined, tags: Record<string, string>, id: number, wayId: number | null) => {
        if (!geometry || geometry.length < 2) return;
        if (wayId !== null) {
          if (seenWays.has(wayId)) return;
          seenWays.add(wayId);
        }
        if (isPowerCable(tags)) return;
        const name = tags.name || tags["seamark:cable_submarine:category"] || `Cable ${id}`;
        cables.push({ points: geometry.map((g) => [g.lat, g.lon] as [number, number]), label: name, color: stableHashColor(tags.name || String(id)) });
      };

      for (const el of data.elements ?? []) {
        const tags = el.tags ?? {};
        if (el.type === "way") {
          addLine(el.geometry, tags, el.id, el.id);
        } else if (el.type === "relation") {
          // A cable system mapped as a relation: draw each of its member ways under the system's name.
          for (const m of el.members ?? []) if (m.type === "way") addLine(m.geometry, tags, el.id, m.ref);
        } else if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
          landingPoints.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [el.lon, el.lat] },
            properties: {
              id: `cable-landing:${el.id}`,
              title: tags.name || "Cable Landing Station",
              time: null,
              intensity: 0.4,
              intensityLabel: "Cable landing station",
              detail: tags.operator || tags.network || "Submarine cable landing point",
              url: null,
            },
          });
        }
      }

      return {
        cables,
        // How many separate lines the map draws (OSM splits a cable system into segments).
        lineCount: cables.length,
        landingPoints: { type: "FeatureCollection", features: landingPoints, fetchedAt: new Date().toISOString() },
        fetchedAt: new Date().toISOString(),
      };
    },
    86400 // 1 day — OSM edits to submarine cables are rare; matches /maritime-lines and /nuclear-facilities' own reasoning
  );
});

liveLayersRouter.get("/nuclear-facilities", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const features: NormalizedFeature[] = NUCLEAR_FACILITIES.map((f) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [f.lng, f.lat] },
        properties: {
          id: `nuclear:${f.name}`,
          title: f.name,
          time: null,
          intensity: 0.6,
          intensityLabel: "Nuclear facility",
          detail: f.country,
          url: null,
        },
      }));
      return { type: "FeatureCollection", features, fetchedAt: new Date().toISOString() };
    },
    86400 // 1 day — reference data, same reasoning as /maritime
  );
});

interface IssPosition {
  lat: number;
  lng: number;
  /** Rough estimate (ISS orbital ground speed is ~27,600 km/h and nearly
   *  constant at its stable orbital altitude — this isn't derived from two
   *  fixes, just a documented constant), so it's not upstream data being
   *  claimed as more precise than it is. */
  speedKmh: number;
  timestamp: string;
}

/** open-notify.org's ISS position API — free, keyless, no documented rate
 *  limit, returns the ISS's current subpoint (the ground location directly
 *  beneath it) once per call. A 5s cache TTL is a compromise: the ISS moves
 *  roughly 2.3km per real second, so anything longer would visibly lag a
 *  live marker, but this route existing at all means every viewer of this
 *  Lens instance shares one upstream call per 5s window rather than one
 *  each. */
liveLayersRouter.get("/iss", async (c) => {
  return cachedJson<IssPosition>(
    c.req.raw,
    async () => {
      const res = await fetch("https://api.open-notify.org/iss-now.json");
      if (!res.ok) throw new Error(`open-notify returned ${res.status}`);
      const raw = (await res.json()) as { timestamp: number; iss_position: { latitude: string; longitude: string } };
      return {
        lat: parseFloat(raw.iss_position.latitude),
        lng: parseFloat(raw.iss_position.longitude),
        speedKmh: 27_600,
        timestamp: new Date(raw.timestamp * 1000).toISOString(),
      };
    },
    5
  );
});

interface NewsItem {
  id: string;
  title: string;
  source: string;
  link: string;
  publishedAt: string | null;
}

interface NewsFeed {
  items: NewsItem[];
  fetchedAt: string;
}

/** A handful of real broadcaster/wire-service RSS feeds — the same category
 *  The reference platform itself uses (it lists 25+; this starts with a representative
 *  handful of major, freely-syndicated world-news feeds rather than trying
 *  to match that count in one pass). Fetched and parsed here rather than
 *  client-side because these feeds don't set CORS headers for arbitrary
 *  browser origins, so a direct frontend fetch would simply fail — this is
 *  a genuine proxy need, not just cache/rate-limit hygiene. Minimal regex
 *  parsing rather than a full XML parser: Workers has no DOMParser, and
 *  RSS's <item>/<title>/<link>/<pubDate> structure is regular enough
 *  across these particular feeds to extract reliably without one. */
liveLayersRouter.get("/news", async (c) => {
  return cachedJson<NewsFeed>(
    c.req.raw,
    async () => {
      // Deliberately official, first-party feeds only — no third-party RSS
      // mirror/aggregator services (several exist for outlets that dropped
      // their own public RSS, like AP and Reuters, but their availability
      // and content fidelity isn't this project's to vouch for).
      const feeds: { source: string; url: string }[] = [
        { source: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
        { source: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
        { source: "NYT World", url: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml" },
        { source: "UN News", url: "https://news.un.org/feed/subscribe/en/news/all/rss.xml" },
      ];

      const results = await Promise.allSettled(
        feeds.map(async (f) => {
          const res = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; TheLensBot/1.0)" } });
          if (!res.ok) throw new Error(`${f.source} returned ${res.status}`);
          const xml = await res.text();
          return parseRssItems(xml, f.source);
        })
      );

      const items: NewsItem[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") items.push(...r.value);
        // A failed feed is simply omitted — one broadcaster's outage
        // shouldn't 502 the whole panel when the others are fine.
      }
      items.sort((a, b) => {
        const at = a.publishedAt ? Date.parse(a.publishedAt) : 0;
        const bt = b.publishedAt ? Date.parse(b.publishedAt) : 0;
        return bt - at;
      });
      return { items: items.slice(0, 60), fetchedAt: new Date().toISOString() };
    },
    300 // 5 min — headline feeds don't need second-by-second freshness, and this keeps upstream load light
  );
});

/** Extracts <item> blocks and their <title>/<link>/<pubDate> out of raw RSS
 *  XML text with regex rather than a parser — deliberately tolerant (each
 *  field is optional and independently matched) since real-world feeds
 *  vary in whether title/link use CDATA wrapping, self-closing tags, etc. */
function parseRssItems(xml: string, source: string): NewsItem[] {
  const items: NewsItem[] = [];
  const itemBlocks = xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? [];
  for (const [i, block] of itemBlocks.entries()) {
    const title = extractRssField(block, "title");
    const link = extractRssField(block, "link");
    const pubDate = extractRssField(block, "pubDate") ?? extractRssField(block, "dc:date");
    if (!title || !link) continue;
    const publishedAt = pubDate ? new Date(pubDate).toISOString() : null;
    items.push({
      id: `${source}:${i}:${link}`,
      title,
      source,
      link,
      publishedAt: Number.isNaN(Date.parse(publishedAt ?? "")) ? null : publishedAt,
    });
  }
  return items;
}

function extractRssField(block: string, tag: string): string | null {
  const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(block);
  if (!match) return null;
  const raw = match[1];
  const cdataMatch = /<!\[CDATA\[([\s\S]*?)\]\]>/.exec(raw);
  const text = cdataMatch ? cdataMatch[1] : raw;
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim() || null;
}

/** One parsed CelesTrak TLE (Two-Line Element) record — the real, standard
 *  orbital-element wire format used across the whole satellite-tracking
 *  industry, not something invented for this app. */
interface TleRecord {
  name: string;
  line1: string;
  line2: string;
}

/** CelesTrak serves each group as plain text, 3 lines per satellite (name,
 *  then the two numbered TLE lines) — this just splits that back into
 *  records. Tolerant of blank lines / trailing whitespace, which the raw
 *  feed sometimes has. */
function parseTleText(text: string): TleRecord[] {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.length > 0);
  const records: TleRecord[] = [];
  for (let i = 0; i + 2 < lines.length; i += 3) {
    const name = lines[i].trim();
    const line1 = lines[i + 1];
    const line2 = lines[i + 2];
    if (line1?.startsWith("1 ") && line2?.startsWith("2 ")) {
      records.push({ name, line1, line2 });
    }
  }
  return records;
}

/** CelesTrak (celestrak.org): the real, free, keyless public source of
 *  satellite orbital elements, organized into named groups it maintains
 *  itself (github.com/CelesTrak — this isn't a scrape of someone else's
 *  repackaging). One group per fetch, matching how CelesTrak's own API is
 *  shaped. */
async function fetchCelestrakGroup(group: string): Promise<TleRecord[]> {
  const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`);
  if (!res.ok) throw new Error(`CelesTrak group "${group}" returned ${res.status}`);
  return parseTleText(await res.text());
}

/** Maps each of the reference platform's real Space Tracking sub-categories onto the real
 *  CelesTrak group slug(s) that actually correspond to it (verified against
 *  CelesTrak's own group index, not guessed) — several categories are a
 *  union of more than one CelesTrak group because CelesTrak splits by
 *  operator/constellation, not by the coarser role-based buckets the reference platform's
 *  UI uses. There's deliberately no separate massive fetch for an "all
 *  active satellites" catalog here: CelesTrak's own `active` group runs
 *  well into five figures, and propagating that many TLEs through SGP4 on
 *  every cache-refresh would risk this Worker's CPU budget for a result
 *  that would be unreadable clutter on the globe anyway. The "All
 *  Satellites" layer (see LAYER_DEFS in the frontend) instead shows the
 *  union of every satellite already fetched for the categories below —
 *  real, sourced data, just not a claim to track literally every catalogued
 *  object in orbit. */
const SATELLITE_CATEGORY_GROUPS: Record<string, string[]> = {
  "starlink-comms": ["starlink", "oneweb", "iridium-NEXT", "intelsat", "ses", "orbcomm", "globalstar"],
  "military-intel": ["military"],
  "gps-nav": ["gnss"],
  "earth-observation": ["resource", "weather", "planet", "spire"],
  "stations-telescopes": ["stations", "science"],
};

/** SGP4/SDP4 propagation via satellite.js (pinned to 5.0.0 — see
 *  package.json — the current 6.x release bundles a WASM module unsuited
 *  to this Worker's bundler, the same class of bug the maplibre worker
 *  script hit earlier). Returns null for a TLE satellite.js can't
 *  propagate (a handful of catalog entries are stale/decayed/malformed)
 *  rather than throwing, so one bad record doesn't drop the whole group. */
function propagateTle(rec: TleRecord, now: Date): { lat: number; lng: number } | null {
  try {
    const satrec = twoline2satrec(rec.line1, rec.line2);
    const pv = propagate(satrec, now);
    if (!pv.position || typeof pv.position === "boolean") return null;
    const gmst = gstime(now);
    const geo = eciToGeodetic(pv.position, gmst);
    const lat = degreesLat(geo.latitude);
    const lng = degreesLong(geo.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

const SATELLITE_TTL_SECONDS = 120; // real orbital positions drift several km/s, but this cache is shared across every viewer of this Lens instance — 2 min balances "not visibly stale on the globe" against not hammering CelesTrak's free service or this Worker's own CPU budget on every request.

/** Real satellite positions for the reference platform's "Space Tracking" layer group,
 *  computed from CelesTrak's own orbital elements rather than a static or
 *  fabricated point set — see SATELLITE_CATEGORY_GROUPS above for exactly
 *  which real CelesTrak groups back each sub-category. */
liveLayersRouter.get("/satellites", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const categoryResults = await Promise.allSettled(
        Object.entries(SATELLITE_CATEGORY_GROUPS).map(async ([category, groups]) => {
          const perGroup = await Promise.allSettled(groups.map((g) => fetchCelestrakGroup(g)));
          const records: TleRecord[] = [];
          const seenNoradIds = new Set<string>();
          for (const g of perGroup) {
            if (g.status !== "fulfilled") continue; // one failing group in a union shouldn't drop the rest
            for (const rec of g.value) {
              // The same satellite can legitimately appear in more than one
              // CelesTrak group within a union (e.g. a bird cross-listed
              // under both a constellation group and a generic one) — the
              // TLE's own NORAD catalog number (line 1, columns 3-7) is a
              // real stable identifier to de-dupe on; satellite names
              // aren't guaranteed unique.
              const noradId = rec.line1.slice(2, 7);
              if (seenNoradIds.has(noradId)) continue;
              seenNoradIds.add(noradId);
              records.push(rec);
            }
          }
          return { category: category as NonNullable<NormalizedFeature["properties"]["satelliteCategory"]>, records };
        })
      );

      const now = new Date();
      const features: NormalizedFeature[] = [];
      for (const r of categoryResults) {
        if (r.status !== "fulfilled") continue; // one failing category shouldn't 502 the whole layer
        const { category, records } = r.value;
        for (const rec of records) {
          const pos = propagateTle(rec, now);
          if (!pos) continue;
          features.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [pos.lng, pos.lat] },
            properties: {
              id: rec.line1.slice(2, 7),
              title: rec.name,
              time: now.toISOString(),
              intensity: 0.5,
              intensityLabel: "in orbit",
              detail: category.replace(/-/g, " / "),
              url: null,
              satelliteCategory: category,
            },
          });
        }
      }
      return { type: "FeatureCollection", features, fetchedAt: now.toISOString() };
    },
    SATELLITE_TTL_SECONDS
  );
});

type RouteResult = RoadRoute;

const VALID_ROUTE_PROFILES = new Set(["driving", "walking", "cycling"]);

/**
 * A road route (lib/routing.ts tries the OpenStreetMap community's routing servers, then Valhalla, then OSRM's demo).
 * ?from=lat,lng&to=lat,lng for two points, or ?points=lat,lng;lat,lng;… for a route through several; ?mode=driving,
 * walking or cycling. Cached briefly so the same route asked for again does not hit the servers.
 */
liveLayersRouter.get("/route", async (c) => {
  const profile = (c.req.query("mode") ?? "driving") as RouteMode;
  if (!VALID_ROUTE_PROFILES.has(profile)) return Response.json({ error: "mode must be driving, walking, or cycling" }, { status: 400 });
  const parseLatLng = (s: string): [number, number] | null => {
    const m = /^(-?\d+\.?\d*),(-?\d+\.?\d*)$/.exec(s.trim());
    if (!m) return null;
    const lat = parseFloat(m[1]);
    const lng = parseFloat(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
  };
  const raw = c.req.query("points") ? c.req.query("points")!.split(";") : [c.req.query("from") ?? "", c.req.query("to") ?? ""];
  const points = raw.map(parseLatLng);
  if (points.length < 2 || points.length > 25 || points.some((p) => !p)) {
    return Response.json({ error: "Give two to 25 points as \"lat,lng\" (from/to, or points separated by ;)" }, { status: 400 });
  }
  return cachedJson<RouteResult>(c.req.raw, () => roadRoute(points as [number, number][], profile), 300);
});

/**
 * On-chain wallet intelligence — see backend/src/lib/chainIntel.ts for the
 * full source list and reasoning (adapted from MIT-licensed code, see THIRD_PARTY_NOTICES.md,
 * keyless). Not cached like the other routes here: every lookup is a
 * different address, so there's nothing shared to cache, and a stale wallet
 * balance would be actively misleading.
 */
liveLayersRouter.get("/crypto-intel", async (c) => {
  const address = (c.req.query("address") || "").trim();
  if (c.req.query("probe") === "1") {
    return Response.json({ configured: true, ...chainCapabilities() });
  }
  if (!address) return Response.json({ error: "address query param is required" }, { status: 400 });
  if (address.length > 128) return Response.json({ error: "address too long" }, { status: 400 });

  const chainParam = c.req.query("chain") as "bitcoin" | "ethereum" | "solana" | undefined;
  if (chainParam && !["bitcoin", "ethereum", "solana"].includes(chainParam)) {
    return Response.json({ error: "chain must be bitcoin, ethereum or solana" }, { status: 400 });
  }
  if (!chainParam && !detectChain(address).chain) {
    return Response.json({ error: "Unrecognised address format. Expected a Bitcoin, Ethereum or Solana address." }, { status: 400 });
  }

  try {
    const intel = await analyseAddress(address, chainParam);
    return Response.json({ ...intel, timestamp: new Date().toISOString() });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message }, { status: 502 });
  }
});

/** Shape returned by AfricaWireActor's /snapshot — see durableObjects/africaWireActor.ts. */
interface AfricaWireSnapshot {
  alerts: { id: string; index: number; country: string; domain: string; title: string; link: string; published: string; description: string; risk_score: number; risk_keywords: string[]; coords: [number, number] | null; coords_default: boolean }[];
  sourceHealth: { total: number; ok: number; no_feed: number; error: number; pending: number };
  fetchedAt: string;
}

/**
 * Merged public Telegram OSINT channels + wire-service RSS (see
 * backend/src/lib/osintFeed.ts, adapted from MIT-licensed code, see THIRD_PARTY_NOTICES.md) +
 * Simon's own ~260-source African country/pan-African/institutional list
 * (data/africaSources.ts, crawled in the background by
 * durableObjects/africaWireActor.ts — see that file for why this can't
 * just live-fetch 260 sites per request). 60s cache on the merge — the
 * Africa Wire side is already just a Durable Object storage read, so this
 * stays fast even with the extra sources folded in.
 */
/** What the browser is sent of the feed: the newest OSINT_ALERTS_SENT items, long texts cut, with the full count.
 *  (The incident pipeline and the hybrid-warfare collector read the whole feed, not this.) */
const OSINT_ALERTS_SENT = 2500;
function forBrowser(alerts: OsintAlertItem[]) {
  const newest = [...alerts].sort((a, b) => Date.parse(b.published) - Date.parse(a.published)).slice(0, OSINT_ALERTS_SENT);
  return { alerts: newest.map((a) => (a.description.length > 1500 ? { ...a, description: `${a.description.slice(0, 1500)}…` } : a)), total: alerts.length };
}

liveLayersRouter.get("/osint-alerts", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const [wireFeed, africaSnapshot] = await Promise.all([
        buildOsintFeed(c.env.DB),
        c.env.AFRICA_WIRE_ACTOR.get(c.env.AFRICA_WIRE_ACTOR.idFromName("global"))
          .fetch("http://africa-wire-actor/snapshot")
          .then((r) => r.json<AfricaWireSnapshot>())
          .catch(() => null),
      ]);

      if (!africaSnapshot) return { ...forBrowser(wireFeed.alerts), sources: wireFeed.sources, fetchedAt: wireFeed.fetchedAt, africaWireHealth: null };

      const africaAlerts: OsintAlertItem[] = africaSnapshot.alerts.map((a) => ({
        id: a.id,
        title: a.title,
        summary: a.description.length > 220 ? `${a.description.slice(0, 220)}…` : a.description,
        description: a.description,
        link: a.link,
        published: a.published,
        source: a.domain,
        source_name: a.domain,
        lean: `Africa Wire — ${a.country}`,
        bloc: "regional",
        flag: /\bbreaking\b/i.test(a.title) ? "BREAKING" : null,
        also_reported_by: [],
        risk_score: a.risk_score,
        risk_method: "keyword-count",
        risk_keywords: a.risk_keywords,
        coords: a.coords,
        coords_default: a.coords_default,
        coords_anchor: a.country,
      }));

      const alerts = [...wireFeed.alerts, ...africaAlerts].sort((x, y) => Date.parse(y.published) - Date.parse(x.published));
      const sources = [
        ...wireFeed.sources,
        {
          handle: "africa-wire",
          name: `Africa Wire (${africaSnapshot.sourceHealth.ok} of ${africaSnapshot.sourceHealth.total} sources live)`,
          lean: "260 African country newsrooms, pan-African outlets & institutions",
          bloc: "regional" as const,
          kind: "wire" as const,
          count: africaAlerts.length,
          latest: africaAlerts[0]?.published ?? null,
        },
      ];

      return { ...forBrowser(alerts), sources, fetchedAt: wireFeed.fetchedAt, africaWireHealth: africaSnapshot.sourceHealth };
    },
    60
  );
});

/**
 * Live 24/7 news broadcasts — a static, hand-verified list of major
 * newsrooms' official YouTube live streams, embedded via YouTube's own
 * public embed API (youtube.com/embed/live_stream?channel=…), which is
 * how YouTube itself supports embedding a channel's current livestream —
 * not a scrape of anything. `embed_allowed` reflects broadcasters that
 * block iframe embedding (checked against X-Frame-Options/YouTube's own
 * embed restrictions) — those still get a real link, just opened
 * externally instead of embedded in the map's popup.
 *
 * List and per-channel embeddability adapted from MIT-licensed open-source
 * code (see THIRD_PARTY_NOTICES.md) — this is a list of public YouTube channel IDs and cities, not
 * creative content, but the license notice is kept regardless.
 */
const LIVE_BROADCASTS: Array<{ id: string; name: string; city: string; country: string; lat: number; lng: number; url: string; embedAllowed: boolean; category: string }> = [
  { id: "nbcnews", name: "NBC News NOW", city: "New York", country: "US", lat: 40.759, lng: -73.98, url: "https://www.youtube.com/channel/UCeY0bbntWzzVIaj2z3QigXg/live", embedAllowed: false, category: "mainstream" },
  { id: "cbsnews", name: "CBS News 24/7", city: "New York", country: "US", lat: 40.764, lng: -73.973, url: "https://www.youtube.com/channel/UC8p1vwvWtl6T73JiExfWs1g/live", embedAllowed: false, category: "mainstream" },
  { id: "abcnews", name: "ABC News Live", city: "New York", country: "US", lat: 40.763, lng: -73.979, url: "https://www.youtube.com/channel/UCBi2mrWuNuyYy4gbM6fU18Q/live", embedAllowed: false, category: "mainstream" },
  { id: "bloomberg", name: "Bloomberg TV", city: "New York", country: "US", lat: 40.756, lng: -73.988, url: "https://www.youtube.com/channel/UC_vQ72b7v5n2938v9d5c80w/live", embedAllowed: false, category: "finance" },
  { id: "cspan", name: "C-SPAN", city: "Washington DC", country: "US", lat: 38.897, lng: -77.036, url: "https://www.youtube.com/channel/UCb--64Gl51jIEVE-GLDAVTg/live", embedAllowed: false, category: "government" },
  { id: "cbc", name: "CBC News", city: "Toronto", country: "CA", lat: 43.644, lng: -79.387, url: "https://www.youtube.com/channel/UCKy1dAqELon0zgzZPOz9SVw/live", embedAllowed: false, category: "mainstream" },
  { id: "skynews", name: "Sky News", city: "London", country: "GB", lat: 51.5, lng: -0.118, url: "https://www.youtube.com/embed/live_stream?channel=UCoMdktPbSTixAyNGwb-UYkQ&autoplay=1&mute=1", embedAllowed: true, category: "mainstream" },
  { id: "france24en", name: "France 24 EN", city: "Paris", country: "FR", lat: 48.83, lng: 2.28, url: "https://www.youtube.com/embed/live_stream?channel=UCQfwfsi5VrQ8yKZ-UWmAEFg&autoplay=1&mute=1", embedAllowed: true, category: "mainstream" },
  { id: "dwnews", name: "DW News", city: "Berlin", country: "DE", lat: 52.508, lng: 13.376, url: "https://www.youtube.com/embed/live_stream?channel=UCknLrEdhRCp1aegoMqRaCZg&autoplay=1&mute=1", embedAllowed: true, category: "mainstream" },
  { id: "aljazeera", name: "Al Jazeera EN", city: "Doha", country: "QA", lat: 25.286, lng: 51.534, url: "https://www.youtube.com/embed/live_stream?channel=UCNye-wNBqNL5ZzHSJj3l8Bg&autoplay=1&mute=1", embedAllowed: true, category: "mainstream" },
  { id: "nhkworld", name: "NHK World", city: "Tokyo", country: "JP", lat: 35.69, lng: 139.692, url: "https://www.youtube.com/embed/live_stream?channel=UCSPEjw8F2nQDtmUKPFNF7_A&autoplay=1&mute=1", embedAllowed: true, category: "mainstream" },
  { id: "cna", name: "CNA 24/7", city: "Singapore", country: "SG", lat: 1.29, lng: 103.852, url: "https://www.youtube.com/embed/live_stream?channel=UC83jt4dlz1Gjl58fzQrrKZg&autoplay=1&mute=1", embedAllowed: true, category: "mainstream" },
  { id: "wion", name: "WION", city: "New Delhi", country: "IN", lat: 28.614, lng: 77.209, url: "https://www.youtube.com/embed/live_stream?channel=UC_gUM8rL-Lrg6O3adPW9K1g&autoplay=1&mute=1", embedAllowed: true, category: "mainstream" },
  { id: "cgtn", name: "CGTN", city: "Beijing", country: "CN", lat: 39.904, lng: 116.407, url: "https://www.youtube.com/channel/UCgrNz-aDmcr2uuto8_DL2jg/live", embedAllowed: false, category: "state" },
  { id: "rt", name: "RT News", city: "Moscow", country: "RU", lat: 55.755, lng: 37.617, url: "https://rumble.com/c/RTNewsEN", embedAllowed: false, category: "state" },
];
// Note: this list is exactly the reference platform's own verified roster — no entries added
// or channel IDs guessed. Africanews' RSS text feed is already in the OSINT
// Alerts roster above; it has no live-stream channel here because its
// YouTube live channel ID wasn't independently verified as embeddable.

liveLayersRouter.get("/live-broadcasts", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => ({ broadcasts: LIVE_BROADCASTS, total: LIVE_BROADCASTS.length, fetchedAt: new Date().toISOString() }),
    86400 // static reference list, same as /maritime and /nuclear-facilities
  );
});

/**
 * Strategic Analyses (Live OSINT → Analyses): think-tank and research-centre analysis on Africa, by domain
 * (lib/strategicAnalysis.ts). ?domain= picks the tab (default humanitarian); ?days= how far back (default 60);
 * ?all=1 includes pieces outside the Africa / system-level scope. Every response lists the domains with how many
 * pieces each has this month and when its newest arrived, for the tabs.
 */
liveLayersRouter.get("/strategic-analyses", async (c) => {
  const domain = domainOf(c.req.query("domain") ?? "humanitarian");
  if (!domain) return c.json({ error: "Unknown domain" }, 400);
  const days = Math.min(400, Math.max(1, Number(c.req.query("days")) || 365));
  const all = c.req.query("all") === "1";
  const [items, sources, summary, diagnostics] = await Promise.all([
    listAnalyses(c.env.DB, domain.id, { days, all }),
    sourceStatus(c.env.DB, domain.id),
    domainSummary(c.env.DB),
    c.get("role") === "admin" ? analysisDiagnostics(c.env.DB).catch((e) => ({ error: String(e) })) : Promise.resolve(null),
  ]);
  return c.json({
    domain: domain.id,
    domains: DOMAINS.map((d) => ({ id: d.id, label: d.label, blurb: d.blurb, recent: summary[d.id]?.recent ?? 0, latest: summary[d.id]?.latest ?? null })),
    items,
    themes: domain.themes.map((t) => ({ id: t.id, label: t.label, systemic: !!t.systemic, context: !!t.context, terms: t.terms, rules: t.rules ?? [] })),
    regions: REGIONS,
    countryNames: Object.fromEntries([...new Set(items.flatMap((i) => i.countries))].map((c) => [c, countryName(c)])),
    sources,
    diagnostics,
    fetchedAt: new Date().toISOString(),
  });
});

/** Admin only: read the sources least recently read now (up to 30), and backfill the past year of six more. */
liveLayersRouter.post("/strategic-analyses/refresh", async (c) => {
  if (c.get("role") !== "admin") return c.json({ error: "Admin access required" }, 403);
  const result = await collectStrategicAnalyses(c.env, { force: true, limit: 30, backfill: 6 });
  return c.json(result);
});
