import type { LabelType } from "./components/labelTypes";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
const WS_URL = import.meta.env.VITE_WS_URL || "ws://localhost:4000";

const TOKEN_STORAGE_KEY = "sentinel_token";

let authToken: string | null = localStorage.getItem(TOKEN_STORAGE_KEY);

export function setToken(token: string | null) {
  authToken = token;
  if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  else localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export function getToken(): string | null {
  return authToken;
}

export type UserRole = "admin" | "client";

export type EwCategory = string;
export interface EwItem {
  id: string;
  url: string;
  title: string;
  summary: string | null;
  domain: string | null;
  published_at: string;
  category: EwCategory;
  severity: number;
  county_code: string | null;
  county: string | null;
  fatalities: number | null;
  reports: number;
  cluster_id: string;
  method: string;
  status: "auto" | "verified" | "rejected";
  note: string | null;
}
export interface EwDashboard {
  days: number;
  events: number;
  reports: number;
  verified: number;
  deaths: number;
  last7: number;
  prev7: number;
  coverageItems: number;
  byCategory: Record<string, number>;
  byCounty: Record<string, { events: number; deaths: number }>;
  weekly: ({ week: string } & Record<string, number | string>)[];
  lastCollectAt: string | null;
  lastScanned: number | null;
}
export interface EwLead {
  id: string;
  kind: string;
  title: string;
  url: string;
  domain: string | null;
  published_at: string;
}
export type EwContent = Record<string, { id: string; data: Record<string, unknown>; updated_at: string }[]>;

/** A change the collector proposed from news, waiting for an approver. Nothing reaches the simulator until it is approved. */
export interface EwProposal {
  id: string;
  created_at: string;
  title: string;
  url: string;
  domain: string | null;
  date: string;
  candidate: string | null;
  matches: string[];
  suggestedRole: "head" | "deputy" | "backer";
}

export interface BroadcastAudience {
  mode: "all_clients" | "clients" | "list_only";
  client_ids?: string[];
  group_ids?: string[];
  channels: ("email" | "sms" | "signal" | "push")[];
  extras?: string;
}
export interface ContactGroup {
  id: string;
  name: string;
  description: string | null;
  members: number;
}
export interface Contact {
  id: string;
  name: string;
  organisation: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  active: boolean;
  group_ids: string[];
}
export interface BroadcastMessage {
  subject: string;
  message: string;
  severity: "info" | "advisory" | "urgent";
  country?: string | null;
  link?: string | null;
}
export interface BroadcastPreview {
  total: number;
  counts: Record<string, number>;
  skipped: { destination: string; reason: string }[];
  skipped_total: number;
  over_limit: boolean;
  limit: number;
}
export interface BroadcastRow {
  id: string;
  subject: string;
  severity: string;
  country: string | null;
  channels: string;
  status: string;
  total: number;
  sent: number;
  failed: number;
  created_at: string;
  completed_at: string | null;
}

export interface SourceRegisterEntry {
  id: string;
  name: string;
  url: string;
  country: string;
  country_name: string;
  region: string;
  kind: string;
  /** "pulled": the platform reads from it. "reference": used to check reporting, nothing is pulled. */
  role: "pulled" | "reference";
  notes: string | null;
  /** Admiralty source reliability A–F (F = cannot be judged yet). */
  reliability: "A" | "B" | "C" | "D" | "E" | "F";
  ownership: string;
  orientation: string | null;
  rating_note: string | null;
  /** desk: baseline; reviewed: an analyst has checked it; unassessed. */
  rating_basis: "desk" | "reviewed" | "unassessed";
  rated_by: string | null;
  rated_at: string | null;
  /** Main publishing language(s); null = not recorded yet. */
  language: string | null;
  /** Last live check of the link. blocked = the site is up but refuses automated visits. */
  link_status: "ok" | "blocked" | "dead" | "error" | null;
  link_checked_at: string | null;
  active: boolean;
}

export interface AuthUser {
  id: string;
  username: string;
  display_name: string | null;
  role: UserRole;
  /** Which client organization this login belongs to — null for the
   *  platform admin and any standalone login not part of a client org. */
  client_id: string | null;
  /** Whether this login can manage its own client's other logins. */
  is_client_admin: boolean;
  /** Viewer login: can look, can't change, upload, share or export. */
  read_only?: boolean;
  disabled?: boolean;
  /** Whether this login may create public (no-sign-in) dashboard links. */
  can_share_publicly?: boolean;
  /** Whether this login may open Regional Spotlight (admins always; clients only when shared with them). */
  can_view_spotlight?: boolean;
  /** Parts of the Lens this login's client may open (always true for the admin and standalone logins). */
  can_live_osint?: boolean;
  can_trends?: boolean;
  can_afrintel?: boolean;
  /** This login's client organisation is paused: the Lens shows only the paused notice. */
  client_paused?: boolean;
  pause_reason?: string;
  /** This login's client organization's logo, if any and if set — a base64
   *  data URL, ready to use directly as an <img src>. */
  client_logo: string | null;
  created_at?: string;
}

export interface MapDefaultSettings {
  /** Whether incident markers/heatmap show at all when Mapping first opens
   *  — the platform-wide default everyone (admin and every client alike)
   *  starts with, admin-configurable. Not a per-user preference. */
  show_incidents_by_default: boolean;
  default_view_mode: "markers" | "heatmap";
  default_basemap: string;
  /** Date range plus any of the 15 categorical fields (sector, country,
   *  etc.), pre-applied when Mapping first opens. Keys match PivotableField
   *  names, plus "from"/"to" for the date range. */
  default_filters: Record<string, string>;
  /** The starting camera position — null means no fixed position is set,
   *  falling back to the map's natural auto-centering on the data instead. */
  map_center_lat: number | null;
  map_center_lng: number | null;
  map_zoom: number | null;
  /** Whether the saved position above is actually the one being applied —
   *  kept separate from the lat/lng/zoom themselves so an admin can capture
   *  a position without immediately forcing it on everyone. */
  position_locked: boolean;
  updated_at: string | null;
}

export interface AccessRequest {
  id: string;
  name: string;
  email: string;
  organization: string | null;
  reason: string | null;
  status: "pending" | "approved" | "denied";
  created_at: string;
  reviewed_at: string | null;
}

export interface ClientOrg {
  id: string;
  name: string;
  max_accounts: number;
  /** Whether this client's accounts can see the full shared incidents pool,
   *  not just what they've personally uploaded — read-only visibility. */
  can_view_all_incidents: boolean;
  /** Whether this client's logins may create public share links (off by default). */
  can_share_publicly?: boolean;
  /** Whether this client's logins may run due-diligence screenings (off by default). */
  can_screen_people?: boolean;
  /** Whether Regional Spotlight is shared with this client (off by default). */
  can_view_spotlight?: boolean;
  /** Parts of the Lens this client may open (on by default). */
  can_live_osint?: boolean;
  can_trends?: boolean;
  can_afrintel?: boolean;
  /** A government, law-enforcement, military or intelligence body: its logins receive no X data (X's terms). */
  no_x_data?: boolean;
  /** Paused: every login of this client is stopped until resumed; nothing is deleted. */
  paused?: boolean;
  paused_at?: string | null;
  pause_reason?: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  notes?: string;
  /** Email domains this client's alerts may be sent to (space/comma separated). */
  alert_email_domains?: string;
  /** Signal numbers approved for this client's alerts. */
  alert_signal_numbers?: string;
  /** This client's logo, if set — a base64 data URL. Only present on the
   *  single-client GET/PATCH responses, not the platform-admin list (kept
   *  off that one to avoid bloating a list of many clients with full image
   *  data none of them are being displayed for in that view). */
  logo_data?: string | null;
  account_count: number;
  created_at: string;
}

export interface ClientSharedItem {
  dashboard_id?: string;
  dataset_id?: string;
  name: string;
  created_at: string;
}

export interface EventItem {
  id: string;
  source_type: "social" | "news" | "darkweb" | "forum";
  author: string | null;
  content: string;
  url: string | null;
  sentiment: number | null;
  published_at: string;
  geo_lat: number | null;
  geo_lng: number | null;
  geo_label: string | null;
  matched_query_ids?: string[];
}

export interface AlertItem {
  id: string;
  query_id: string | null;
  query_name?: string;
  category?: string;
  level: "info" | "elevated" | "critical";
  title: string;
  description: string;
  geo_label: string | null;
  geo_lat: number | null;
  geo_lng: number | null;
  created_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  /** Escalation-incident alerts carry the criteria that were met (see the
   *  backend's escalationIncidents.ts); other alerts carry their own metrics. */
  metric_snapshot?: {
    incidentId?: string;
    /** Humanitarian or NGO staff, premises or convoys involved: their own sound and badge (13 Dec 2026). */
    aidWorkers?: boolean;
    /** An abduction. */
    abduction?: boolean;
    /** A flagged non-armed event (an aid-worker crash, a criminal abduction). */
    situationId?: string;
    /** A client's own alert: its sound and the names of its criteria that matched (lib/clientEscalation.ts). */
    sound?: "standard" | "aid" | "siren" | "bell" | "pulse";
    matched?: string[];
    clientId?: string;
    criteriaMet?: string[];
    indicators?: string[];
    sourceCount?: number;
    geoPrecision?: string;
    /** "surge" for a coverage surge on a monitoring query (backend: queryWatch.ts). */
    kind?: string;
    major?: boolean;
    last24h?: number;
    usual?: number;
    threshold?: number;
    basisDays?: number;
    headlines?: { title: string; url: string | null; source: string | null; published_at: string }[];
  } & Record<string, unknown>;
}

/** One monitoring-query match located for the Live OSINT map — placed from
 *  the places its own headline/text names, never from where its publisher
 *  is based (see the backend's /api/events/located). */
export interface LocatedMonitoringEvent {
  id: string;
  source_type: string;
  title: string | null;
  snippet: string;
  url: string | null;
  sentiment: number | null;
  published_at: string;
  lat: number;
  lon: number;
  /** "Mekelle, Ethiopia" / "Tigray, Ethiopia" / "Ethiopia". */
  place: string;
  precision: "place" | "region" | "country";
}

export interface LocatedMonitoringResult {
  queryId: string;
  hours: number;
  /** Every match in the window. */
  total: number;
  /** Matches whose text names a place, and so appear on the map. */
  located: number;
  events: LocatedMonitoringEvent[];
  fetchedAt: string;
}

export interface MonitoringQueryItem {
  id: string;
  name: string;
  boolean_query: string;
  category: string;
  is_active: boolean;
  baseline_window_minutes: number;
  elevated_threshold: number;
  critical_threshold: number;
  owner_id: string | null;
  created_at: string;
  /** Matches in the last 2h — included by the queries list endpoint for the query list UI. */
  match_count?: number;
}

export interface PreviewMatch {
  id: string;
  source_type: string;
  title: string | null;
  content: string;
  url: string | null;
  published_at: string;
  geo_label: string | null;
}

/** One article from the live news search in the query editor's preview. */
export interface LivePreviewArticle {
  title: string;
  url: string;
  domain: string | null;
  published_at: string;
  /** Where the headline says the story is, when it names a place. */
  place: string | null;
  /** "feeds" — the news feeds the platform crawls itself; "search" — the wider news search. */
  source?: "feeds" | "search";
}

/** What the query being typed will fetch once saved: matches in the
 *  platform's own news feeds plus a wider news search. */
export interface LivePreview {
  /** "busy" / "error": nothing in the feeds and the wider search was unavailable. */
  status: "ok" | "unsearchable" | "busy" | "error";
  /** The wider search actually sent, so it is visible how the query was read. */
  search: string | null;
  /** False when the query has parts a news search cannot express (NOT,
   *  NEAR, field filters, wildcards); the platform applies those itself. */
  exact: boolean;
  articles: LivePreviewArticle[];
  message: string | null;
  /** Shown above the list when it is partial (e.g. the wider search was rate-limited). */
  notice?: string | null;
}

export interface PreviewResult {
  matches: PreviewMatch[];
  scanned: number;
  lookback_hours: number;
  truncated: boolean;
  /** Set when the scan of already-held articles failed. */
  stored_error?: string | null;
  /** Present only when the request asked for the live search. */
  live?: LivePreview | null;
}
export type StagingStatus = "pending" | "approved" | "rejected" | "pushed";
export interface StagingBatch { batch_date: string; pending: number; approved: number; rejected: number; pushed: number; total: number }
export interface AiChange {
  field: string;
  before: string;
  after: string;
}
/** One row's part of an AI command plan. */
export interface AiPlanItem {
  rowId: string;
  kind: "update" | "reject" | "insert" | "none";
  note: string;
  changes: AiChange[];
  inserts: { fields: Record<string, string | number> }[];
}
export interface AiCommandResult {
  applied: boolean;
  rows_seen: number;
  updated: number;
  rejected: number;
  inserted: number;
  plan: AiPlanItem[];
  warnings: string[];
  error?: string;
}

/** The fuller columns the daily review's collector fills on top of the incident row. */
/** The bell beside the account name. */
export interface DigestSummary { id: string; country_code: string; day: string; status: "pending" | "ready" | "delivered" | "failed"; error: string | null; written_at: string | null; delivered_at?: string | null }
export interface AppNotification { id: string; kind: string; title: string; body: string; link_kind: string | null; link_id: string | null; created_at: string; read_at: string | null }

export type TaskSeverity = "Critical" | "High" | "Medium" | "Low";
export interface AfrTaskIncident {
  n: number | null; source: "database" | "lens"; id: string; date: string | null; lat: number; lon: number; distanceKm: number; chainageKm: number | null; side: "left" | "right" | null;
  severity: TaskSeverity; cls?: string; place: string; type: string; description: string; deaths: number; injured: number; abducted: number; url: string | null;
}
export interface AfrTask {
  id: string; request: string; status: "queued" | "running" | "done" | "failed"; error: string | null; created_at: string; finished_at: string | null;
  spec: { kind: "route_corridor" | "area" | "analysis" | "presentation"; bufferKm: number; radiusKm: number; days: number | null; countries?: string[]; focus?: string | null; audience?: string | null };
  result: null | {
    kind?: "map" | "analysis" | "presentation"; title: string; subtitle: string; summary: string; stats: string[]; routeKm: number | null; incidents: AfrTaskIncident[];
    counts: { total: number; database: number; lens: number; byKind?: Record<string, number> };
    risk?: { level: "Extreme" | "High" | "Moderate" | "Low"; rationale: string } | null;
  };
}

export interface ReviewExtras {
  category?: string | null; sub_category?: string | null; other_categories?: string | null; perpetrator_type?: string | null; weapon?: string | null;
  civilian_injury_child?: number | null; civilian_death_foreign?: number | null; civilian_injury_foreign?: number | null; foreign_nationality?: string | null;
  total_killed?: number | null; total_injured?: number | null; security_killed?: number | null; security_injured?: number | null;
  armed_group_killed?: number | null; armed_group_injured?: number | null; combatant_detail?: string | null; arrests?: number | null;
  kidnappings_civilian?: number | null; kidnappings_official?: number | null; kidnappings_security?: number | null; kidnappings_political?: number | null;
  kidnap_nationality?: string | null; kidnap_status?: string | null; kidnap_duration_days?: number | null;
  other_death_diplomatic?: number | null; other_death_politician?: number | null; other_death_un?: number | null; displaced?: number | null;
  infrastructure_affected?: string | null; infrastructure_detail?: string | null; aid_workers_killed?: number | null; aid_workers_injured?: number | null;
  aid_workers_detained?: number | null; aid_organisations?: string | null; aid_staff_type?: string | null; access_constraints?: string | null;
  humanitarian_impact?: string | null; source_claims?: string | null; reliability?: string | null; reliability_code?: string | null;
  source_type?: string | null; source_count?: number | null; corroborating_sources?: string | null;
  _sources?: { url: string; domain: string; title: string | null; kind: string; name: string; grade: string; via: string; published: string | null; copyOf?: string | null }[];
  _corroboration?: "pending" | "checked" | "found";
  /** Verify and complete (Dec 2026): where each AI-filled value came from (s = source number; 0 place knowledge;
   *  -1 worked out; -2 fixed rule), disagreements between sources, columns no source reports, the score and gaps. */
  _evidence?: Record<string, { s: number; q?: string }>;
  _conflicts?: { field: string; note: string }[];
  _notReported?: string[];
  _completeness?: number;
  _gaps?: string[];
  _enriched?: number;
}

export interface ReviewJob {
  id: string; country_code: string; country_name: string; hours: number; status: "queued" | "searching" | "reading" | "done" | "cancelled";
  origin: "manual" | "daily"; batch_date: string; created_at: string; started_at: string | null; finished_at: string | null;
  candidates: number; processed: number; incidents: number; merged: number; corroborated: number; skipped: number; failed: number; note: string | null;
}
export interface ReviewQueue {
  jobs: ReviewJob[];
  settings: { dailyCountries: string[]; dailyReads: number; useTaxonomy?: boolean; taxonomy?: string | null };
  readsToday: number;
  countries: { code: string; name: string; region: string }[];
}

export interface StagedIncident {
  id: string; batch_date: string; status: StagingStatus; row: IncidentRow & ReviewExtras;
  source_url: string | null; source_title: string | null; source_domain: string | null;
  confidence: string | null; geo_precision: string | null; quote: string | null;
}

export interface IncidentRow {
  date?: string | null;
  time?: string | null;
  country?: string | null;
  province?: string | null;
  county?: string | null;
  district?: string | null;
  city?: string | null;
  suburb?: string | null;
  precise_location?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  sector?: string | null;
  actor?: string | null;
  operation?: string | null;
  tactic?: string | null;
  severity?: string | null;
  details?: string | null;
  target?: string | null;
  interest_group?: string | null;
  actual_main_victim?: string | null;
  intended_primary_target?: string | null;
  civilian_death_child?: number | null;
  civilian_death_female?: number | null;
  civilian_death_male?: number | null;
  civilian_death_unknown?: number | null;
  civilian_injury_female?: number | null;
  civilian_injury_male?: number | null;
  civilian_injury_unknown?: number | null;
  kidnappings_ngo?: number | null;
  /** Afrilens codebook codes (filled by the server; the editor may choose tactic and actor codes). */
  sector_code?: string | null;
  operation_code?: string | null;
  tactic_code?: string | null;
  actor_code?: string | null;
  actor_size?: string | null;
  attribution_confidence?: string | null;
  territorial_change_direction?: string | null;
  codebook_version?: string | null;
  coding_note?: string | null;
  raw?: Record<string, unknown>;
}

export interface IncidentItem extends Omit<IncidentRow, "date" | "time" | "raw"> {
  id: string;
  owner_id: string | null;
  occurred_date: string | null;
  occurred_time: string | null;
  occurred_at: string | null;
  upload_batch_id: string | null;
  created_at: string;
  raw_row: Record<string, unknown>;
}

export interface SavedUpload {
  id: string;
  owner_id: string | null;
  label: string;
  row_count: number;
  created_at: string;
}

export interface IncidentFilters {
  country: string[];
  province: string[];
  sector: string[];
  actor: string[];
  tactic: string[];
  severity: string[];
  county: string[];
  district: string[];
  city: string[];
  suburb: string[];
  operation: string[];
  target: string[];
  interest_group: string[];
  actual_main_victim: string[];
  intended_primary_target: string[];
}

export interface IncidentStats {
  total: number;
  by_sector: { value: string; count: number }[];
  by_actor: { value: string; count: number }[];
  by_tactic: { value: string; count: number }[];
  by_severity: { value: string; count: number }[];
  by_province: { value: string; count: number }[];
  by_country: { value: string; count: number }[];
  time_series: { bucket: string; count: number }[];
  /** Day-level counts, bounded to roughly the last 13 months — for a
   *  calendar heatmap, which a monthly time_series can't drive. */
  daily: { date: string; count: number }[];
  /** Genuine joint counts of (actor, tactic) pairs actually co-occurring in
   *  the same incident — not independent marginals like the by_X fields
   *  above. Powers Sankey/network widgets with real relationships. */
  actor_tactic: { actor: string; tactic: string; count: number }[];
  casualties: Record<string, number>;
}

export interface ShapeStyle {
  color?: string;
  fillColor?: string;
  fillOpacity?: number;
  weight?: number;
  dashArray?: string | null;
  strokeOpacity?: number;
  /** Fill pattern key (see studio/patterns.ts); "solid" or unset is a plain fill. */
  pattern?: string;
  patternColor?: string;
  patternSize?: number;
  patternWeight?: number;
  /** Icon marker (see studio/icons.ts). */
  icon?: string;
  iconColor?: string;
  iconSize?: number;
  label?: string;
  labelOn?: boolean;
  notes?: string;
}

export type ShapeSource = "drawn" | "shapefile" | "geojson" | "kml" | "gpx" | "csv" | "wkt" | "topojson" | "icon";

export interface SavedShape {
  id: string;
  owner_id: string | null;
  name: string;
  source: ShapeSource;
  geometry: GeoJSON.Feature | GeoJSON.FeatureCollection;
  style: ShapeStyle;
  /** Persisted per-shape, per-owner — whether this shape shows on the map
   *  by default. Sticks across sessions instead of always resetting to on. */
  visible: boolean;
  created_at: string;
  updated_at: string;
}

export interface SavedRoute {
  id: string;
  owner_id: string | null;
  name: string;
  mode: "road" | "freehand";
  waypoints: [number, number][];
  geometry: [number, number][];
  distance_km: number | null;
  duration_min: number | null;
  color: string | null;
  /** Persisted per-route, per-owner — whether this route shows on the map
   *  by default. Sticks across sessions instead of always resetting to on. */
  visible: boolean;
  created_at: string;
  updated_at: string;
}

export type WidgetType =
  | "stat"
  | "bar"
  | "line"
  | "pie"
  | "map"
  | "radar"
  | "funnel"
  | "choropleth"
  | "calendar"
  | "sankey"
  | "network"
  | "bubble"
  | "globe"
  | "heatmap_table"
  | "bullet"
  // Women, men and children killed, drawn as a hemicycle (see VictimsWidget).
  | "victims"
  // A visual built on the any-data engine (components/viz): its definition
  // lives in the widget's `viz` field, not in dataField/datasetId.
  | "viz"
  | "poi"
  | "decomposition";

/** Bar/line charts only — one of the pivotable columns the /crosstab
 *  endpoint accepts, matching the backend's PIVOTABLE_FIELDS allowlist
 *  exactly. `details` is deliberately excluded — long free text, not a
 *  usable category. */
export type PivotableField =
  | "sector"
  | "actor"
  | "tactic"
  | "province"
  | "country"
  | "severity"
  | "county"
  | "district"
  | "city"
  | "suburb"
  | "operation"
  | "target"
  | "interest_group"
  | "actual_main_victim"
  | "intended_primary_target";

export interface CrosstabRow {
  primary_value: string;
  secondary_value: string;
  count: number;
}
export type WidgetDataField =
  | "total"
  | "by_sector"
  | "by_actor"
  | "by_tactic"
  | "by_province"
  | "by_country"
  | "by_severity"
  | "time_series"
  | "deaths"
  | "injuries"
  | "kidnappings_ngo"
  // Fetched on demand via /api/incidents/breakdown rather than precomputed
  // on /stats, unlike the five classic by_X fields above.
  | "by_county"
  | "by_district"
  | "by_city"
  | "by_suburb"
  | "by_operation"
  | "by_target"
  | "by_interest_group"
  | "by_actual_main_victim"
  | "by_intended_primary_target";

export interface DashboardWidget {
  id: string;
  type: WidgetType;
  title: string;
  /** Short caption shown under the title — separate from the title itself,
   *  for context like a source note or a description of what's shown. */
  label?: string;
  /** One of WidgetDataField's fixed values for incidents-sourced widgets, or
   *  an arbitrary column name from that dataset's own schema when
   *  datasetId is set — every dataset defines its own columns, so this
   *  can't stay a fixed union once datasets are in play. */
  dataField?: WidgetDataField | string;
  /** Initial size when the widget is first added — after that, the real size
   *  comes from `layout` (drag-resized), this just seeds a sensible starting box. */
  size: "small" | "medium" | "large";
  /** Show the actual value on each bar/slice, not just on hover. */
  showDataLabels?: boolean;
  /** Overrides the default teal series color — used by stat/line/map, and as
   *  the bar-chart series color when no palette is set. */
  color?: string;
  /** Bar/pie only — a full custom color per category, in order, cycling if
   *  there are more categories than colors. Any length; not limited to a
   *  fixed preset. Takes priority over `color` for these two chart types. */
  palette?: string[];
  showLegend?: boolean;
  /** Bar/pie only — truncates to the top N categories by count. */
  topN?: number;
  /** Real drag/resize position, in react-grid-layout's 12-column grid units.
   *  Missing until the widget has been placed at least once. */
  layout?: { x: number; y: number; w: number; h: number };
  /** Locked independently of the dashboard-level lock — hides this widget's
   *  own edit/remove controls and disables its drag/resize even while other
   *  widgets on the same dashboard stay editable. */
  locked?: boolean;
  /** Stat cards only — shows a small monthly trend line beneath the number. */
  showSparkline?: boolean;
  /** Font styling for whichever text labels this widget type renders — bar
   *  value labels, pie slice labels, funnel stage labels, choropleth region
   *  names, bubble category names, network node/link labels. Sankey's node
   *  labels are recharts' own internal rendering and aren't covered by this —
   *  that component doesn't expose the same level of control the others do. */
  labelFontFamily?: string;
  labelFontSize?: number;
  labelBold?: boolean;
  /** Manually-dragged label positions, keyed by the label's own text (a
   *  category name, a node name) since that's stable across re-renders and
   *  re-fetches in a way an array index isn't. Only meaningful for bubble
   *  and network charts currently — the ones with hand-rolled SVG rendering
   *  where an arbitrary per-label offset is actually straightforward to
   *  apply; bar/pie/funnel/choropleth's labels are positioned by recharts
   *  or the projection library respectively, not free-form. */
  labelOffsets?: Record<string, { dx: number; dy: number }>;
  /** Bullet chart only — the actual value comes from dataField (same
   *  total/deaths/injuries/kidnappings_ngo or dataset-sum mechanism as a
   *  stat widget), but the warning/critical/target markers are judgment
   *  calls an analyst sets, not anything derivable from the data itself. */
  bulletWarningThreshold?: number;
  bulletCriticalThreshold?: number;
  bulletTarget?: number;
  /** Choropleth/globe only — bypasses Incidents and any dataset entirely:
   *  values you type in yourself, per country, with an optional specific
   *  color per entry (rather than one base color varying only by intensity).
   *  Presence of this array (even empty) means "manual mode" for that
   *  widget; countries not listed here just render unshaded. */
  manualCountryData?: { country: string; value: number; color?: string }[];
  /** Incident map only — a locked center/zoom, so it opens already framed on
   *  reload or for a public share viewer instead of defaulting to a
   *  world view they'd have to manually zoom in from. */
  mapView?: { lat: number; lng: number; zoom: number };
  /** Incident map only — markers (default) or heatmap density view. */
  mapViewMode?: "markers" | "heatmap";
  /** Map widget: which base map (a key of mapConstants BASEMAPS). */
  mapBasemap?: string;
  /** Map widget: Live OSINT layers laid over it (LiveLayersKit keys). */
  mapLayers?: string[];
  /** Point-of-interest widget: which point, which view, its rings (the point's own when unset) and period in days (null: all time). */
  poiId?: string;
  poiView?: "decomposition" | "rings" | "kpis" | "map" | "trend" | "rose" | "distance" | "when" | "kinds" | "fatalities" | "radar" | "gauge" | "calendar" | "cumulative" | "change" | "approach" | "toll" | "lethality" | "treemap" | "clock" | "weekday" | "closest" | "quiet" | "matrix" | "severity" | "sources" | "multiples" | "cloud";
  poiRings?: number[];
  poiDays?: number | null;
  /** Decomposition widgets: the dimensions chosen at each level, the node followed, and the measure. */
  decompPath?: { dims: string[]; picks: (string | null)[]; measure?: string };
  /** Victims widget: the actor group whose victims are shown ("Criminal"); empty or absent means everyone. */
  victimGroup?: string;
  calendarGroup?: string;
  /** Globe only — free-standing labeled points (checkpoints, ports,
   *  chokepoints, or any of the LABEL_TYPE_META categories) at a country
   *  name or precise "lat,lng", independent of country shading and routes. */
  manualLabels?: { location: string; text: string; color?: string; type?: LabelType }[];
  /** Globe only — a path through 2 or more named locations, for showing
   *  routes, trajectories, or cross-border/cross-group linkages. A country
   *  name (matched the same way as country shading) or a precise "lat,lng"
   *  at each waypoint — a route can bend through open water via extra
   *  waypoints rather than being a single straight arc. Independent of how
   *  the globe's country shading is sourced — routes can sit on top of
   *  Incidents data, dataset data, manual country data, or no shading at all. */
  manualRoutes?: {
    waypoints: string[];
    label?: string;
    color?: string;
    /** An icon animates along the path when set — "none" (or omitted) is
     *  just the line itself. */
    vehicle?: "plane" | "commercial-ship" | "warship" | "drone" | "none";
    /** Line thickness — same units as react-globe.gl's pathStroke. */
    strokeWidth?: number;
  }[];
  /** Bar/line only — a second dimension to break the primary field down by,
   *  turning a single-variable chart into a genuine two-variable pivot
   *  (stacked/grouped bars, multi-series lines). */
  secondaryField?: PivotableField | string;
  /** Choropleth + dataset only — the dataset column holding the
   *  province/state name, used to re-group data when drilled into a
   *  country. Optional: without it, drilling into a country with boundary
   *  data available still shows the map, just without shading, since
   *  there's no column to pull province-level values from. */
  geoProvinceColumn?: string;
  /** Choropleth + dataset only — the dataset column holding the
   *  county/district name, for the second drill level. Only meaningful
   *  alongside geoProvinceColumn — there's no county-only drill path that
   *  skips province. */
  geoCountyColumn?: string;
  /** Choropleth only — a named key into the frontend's
   *  CHOROPLETH_COLOR_SCHEMES (e.g. "blues", "grey_to_red"), or "single"/
   *  undefined for the original single-base-color-at-varying-opacity
   *  look. Purely a rendering choice, not validated against a fixed enum
   *  server-side — an unrecognized value just falls back to the single-
   *  color behavior on the frontend rather than erroring. */
  choroplethColorScheme?: string;
  /** Choropleth only — computes a rate/ratio (e.g. crime per capita) by
   *  dividing the primary series' value by a matching location's value
   *  from this second dataset, rather than shading the raw primary value
   *  directly. All four are required together for the ratio to actually
   *  apply — any one missing falls back to the plain, undivided value.
   *  Only applied at the top-level/country view for now, not at drilled-
   *  in province/county levels, since that would need this second
   *  dataset to have its own province/county column mapping too. */
  ratioDatasetId?: string;
  /** The column in the ratio dataset holding the matching location name —
   *  not assumed to share the primary dataset's own column name. */
  ratioLocationColumn?: string;
  ratioValueColumn?: string;
  /** E.g. 100000 for "per 100,000" — defaults to 1 (a plain ratio) when
   *  unset. */
  ratioMultiplier?: number;
  /** When set, this widget charts an uploaded dataset instead of incidents —
   *  dataField/secondaryField then hold that dataset's own raw column names
   *  directly, not the incidents by_X convention. Widget types that need
   *  incidents-specific data shapes (calendar's daily buckets, map's
   *  lat/lng) aren't offered once a dataset is the source, since a generic
   *  dataset can't be assumed to have any of that. */
  datasetId?: string;
  /** Only for type "viz": what the visual shows (components/viz/types.ts). */
  viz?: import("./components/viz/types").VizSpec;
}

export type DatasetColumnType = "text" | "number" | "date";

export interface DatasetColumn {
  name: string;
  type: DatasetColumnType;
}

/** A user-uploaded dataset with any schema — not tied to the incidents
 *  table's fixed columns at all. Each row is stored as JSON server-side; the
 *  schema here just describes what keys to expect and how to treat them. */
export interface Dataset {
  id: string;
  owner_id: string | null;
  name: string;
  schema: DatasetColumn[];
  row_count: number;
  created_at: string;
  updated_at: string;
}

export interface DatasetSummary {
  total: number;
  sums: Record<string, number>;
}

export interface CustomDashboard {
  id: string;
  owner_id: string | null;
  name: string;
  widgets: DashboardWidget[];
  is_public: boolean;
  is_auto: boolean;
  /** Read-only mode for the whole dashboard — disables add/edit/remove/rename
   *  and all drag/resize, regardless of any individual widget's own lock state. */
  locked: boolean;
  share_token: string | null;
  share_expires_at?: string | null;
  /** A dashboard-wide date filter, applied to every Incidents-sourced widget
   *  at once. Set once by whoever builds the dashboard, persisted so it's
   *  still in effect on reload and for public share viewers. Doesn't affect
   *  dataset-sourced widgets — there's no single canonical date column for
   *  those the way Incidents has occurred_at. */
  date_range_from: string | null;
  date_range_to: string | null;
  /** The dashboard's look (components/viz/themes.ts); null is the default. */
  theme?: string | null;
  /** When set, every figure on this dashboard is limited to this one country. */
  country?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NormalizedDashboardStats {
  total: number;
  by_sector: { value: string; count: number }[];
  by_actor: { value: string; count: number }[];
  by_tactic: { value: string; count: number }[];
  by_severity: { value: string; count: number }[];
  by_province: { value: string; count: number }[];
  by_country: { value: string; count: number }[];
  time_series: { bucket: string; count: number }[];
  daily: { date: string; count: number }[];
  actor_tactic: { actor: string; tactic: string; count: number }[];
  deaths: number;
  injuries: number;
  kidnappings_ngo: number;
}

/** Who was killed, counted per combination of the columns that name who was involved. */
export interface VictimGroupRow {
  actor: string | null; interest_group: string | null; sector: string | null; operation: string | null; target: string | null; tactic: string | null;
  incidents: number; women: number; men: number; children: number; unknown: number;
}

/** Incidents per month, per combination of the columns that name who was involved. */
export interface MonthlyGroupRow {
  month: string; actor: string | null; interest_group: string | null; sector: string | null; operation: string | null; target: string | null; tactic: string | null; incidents: number;
}

export interface PublicDashboardData {
  name: string;
  /** When this public link stops working (ISO), if it has an expiry. */
  share_expires_at?: string | null;
  country?: string | null;
  victimGroups?: VictimGroupRow[];
  monthlyGroups?: MonthlyGroupRow[];
  widgets: DashboardWidget[];
  stats: NormalizedDashboardStats;
  /** The date range this dashboard's owner set, if any — for display only;
   *  stats/breakdowns/etc. above are already computed with it applied. */
  date_range_from: string | null;
  date_range_to: string | null;
  theme?: string | null;
  /** Keyed "primaryColumn|secondaryColumn" — only the specific pairs this
   *  dashboard's own widgets actually use, not every possible combination. */
  crosstabs: Record<string, CrosstabRow[]>;
  /** Keyed by bare column name — single-field breakdowns for widgets using
   *  one of the newer by_X fields as their primary dimension. */
  breakdowns: Record<string, { value: string; count: number }[]>;
  /** Keyed by dataset id — row count + numeric column sums, for any
   *  dataset-sourced stat cards on this dashboard. */
  datasetSummaries: Record<string, DatasetSummary>;
  /** Keyed "ds:<id>:<column>" — daily counts for any dataset-sourced
   *  calendar widget's chosen date column. */
  dailyBreakdowns: Record<string, { date: string; count: number }[]>;
  incidents: { id: string; latitude: number; longitude: number; severity: string | null; actor: string | null; sector: string | null; occurred_date: string | null; city: string | null; province: string | null }[];
  updated_at: string;
}

export interface StatsSummary {
  by_source: { source_type: string; count: number }[];
  sentiment: { negative: number; neutral: number; positive: number };
  volume_series: { minute: string; count: number }[];
  open_alert_count: number;
  top_queries: { id: string; name: string; category: string; matches: number }[];
}

// ── Query dashboard (backend: routes/queryInsights.ts) ──

/** One collected item as the query dashboard shows it. */
export interface QueryStreamItem {
  id: string;
  /** "event" for news reports; "conversation" for social and forum posts. */
  kind: "event" | "conversation";
  source_type: string;
  title: string;
  snippet: string;
  url: string | null;
  /** The outlet's address for news, the author for a post. */
  source: string | null;
  published_at: string;
  /** -1 … 1, a word-based estimate unless the source supplied its own. */
  sentiment: number;
  tone?: "negative" | "neutral" | "positive";
  place: string | null;
  /** State/province, "Jonglei, South Sudan"; null where none is known. */
  province?: string | null;
}

export interface QueryTopic {
  label: string;
  /** What a search for this topic matches. */
  term: string;
  count: number;
  tone: number;
}

export interface QueryMapPoint {
  id: string;
  lat: number;
  lon: number;
  place: string | null;
  precision: string | null;
  title: string;
  snippet: string;
  url: string | null;
  source: string | null;
  kind: "event" | "conversation";
  published_at: string;
  sentiment: number;
}

export interface QueryOverview {
  queryId: string;
  from: string;
  to: string;
  tz: number;
  /** "day" normally; "hour" when the period is two days or less. Buckets are in the viewer's own time. */
  bucket: "day" | "hour";
  total: number;
  volume: { bucket: string; count: number; events: number; conversations: number }[];
  sentiment: {
    overall: { negative: number; neutral: number; positive: number; average: number };
    series: { bucket: string; negative: number; neutral: number; positive: number; average: number }[];
  };
  topics: QueryTopic[];
  /** The outlets with the most items, and the places most often named. */
  outlets: { label: string; count: number }[];
  places: { label: string; count: number }[];
  points: QueryMapPoint[];
  located: number;
  /** Tone, topics and the map use the most recent `used` of `total` items. */
  sampled: { used: number; total: number };
  /** Where the news outlets are based, relative to the countries the reporting is about. */
  sourceMix?: QuerySourceMix;
  /** The places most often named, period by period. Null when the period is too short to split. */
  placeTrend?: { bucket: "day" | "week"; buckets: string[]; rows: { label: string; total: number; counts: number[] }[] } | null;
  /** The period of the same length just before this one. `partial` when the query is newer than that period, so there is nothing fair to compare with. */
  previous?: { from: string; to: string; total: number; negative: number | null; partial: boolean };
  /** When the newest of these items was collected. */
  lastCollectedAt?: string | null;
  fetchedAt: string;
}

export interface QuerySourceMix {
  countries: string[];
  inCountry: number;
  elsewhereInAfrica: number;
  international: number;
  unclassified: number;
  outlets: number;
  largest: { label: string; share: number } | null;
}

/** Reports of the same event, grouped by their headlines. */
export interface QueryStory {
  id: string;
  title: string;
  url: string | null;
  outlets: number;
  items: number;
  firstAt: string;
  lastAt: string;
  sources: string[];
  place: string | null;
  tone: number;
  members: { id: string; title: string; url: string | null; source: string | null; published_at: string }[];
}

export interface QueryNamed {
  label: string;
  term: string;
  count: number;
  /** Items in the later and the earlier half of the period. */
  recent: number;
  earlier: number;
  fresh?: boolean;
}

export interface QueryInsights {
  queryId: string;
  from: string;
  to: string;
  stories: QueryStory[];
  names: QueryNamed[];
  rising: QueryNamed[];
  splitAt: string;
  used: number;
  fetchedAt: string;
}

/** How a query's last 24 hours compare with what is usual for it (backend: queryWatch.ts). */
export interface QueryWatchStatus {
  last24h: number;
  usual: number;
  basisDays: number;
  busiest: number;
  threshold: number;
  multiple: number;
  state: "learning" | "quiet" | "normal" | "above" | "surge";
  lastItemAt: string | null;
  computedAt: string;
}

/** A flagged escalation incident that a query's own wording matches. */
export interface QueryIncident {
  id: string;
  level: "watch" | "elevated" | "critical";
  headline: string;
  summary: string;
  place: string;
  lat: number;
  lon: number;
  geoPrecision: string;
  preliminary: boolean;
  criteriaMet: string[];
  fatalitiesMax: number | null;
  reportCount: number;
  lastEventDate: string | null;
  updatedAt: string;
  sources: { n: number; url: string; title: string | null; domain: string }[];
  sourceCount: number;
}

export interface QueryWatch {
  queryId: string;
  status: QueryWatchStatus | null;
  alerts: AlertItem[];
  incidents: QueryIncident[];
  closed: AlertItem[];
  health: {
    feeds: { total: number; ok: number; no_feed: number; error: number; pending: number } | null;
    search: { state: "off" | "ok" | "paused"; minutes?: number };
  };
  fetchedAt: string;
}

export interface QueryNote {
  id: string;
  /** The viewer's day it is pinned to, "2026-10-05". */
  day: string;
  body: string;
  author_id: string | null;
  author_name: string | null;
  created_at: string;
}

/** The Analyst Notebook's shared analytical summary (backend: lib/notebook.ts). */
export interface QueryNotebook {
  query_id: string;
  body: string;
  /** The text the last AI redraft replaced, kept so it can be restored. */
  previous_body: string | null;
  source: "ai" | "manual";
  model: string | null;
  period_from: string | null;
  period_to: string | null;
  generated_at: string | null;
  /** Null until anything has been saved. */
  updated_at: string | null;
  updated_by_name: string | null;
}

export interface QueryDayDigest {
  total: number;
  events: number;
  conversations: number;
  tone: { negative: number; neutral: number; positive: number };
  topics: QueryTopic[];
  places: { label: string; count: number }[];
  outlets: { label: string; count: number }[];
  headlines: { id: string; title: string; url: string | null; source: string | null; topic: string | null }[];
}

export interface QueryAiDaySummary {
  summary: string;
  developments: { text: string; sources: number[] }[];
  cited: { n: number; id: string; title: string; url: string | null; source: string | null }[];
  model: string;
  created_at: string;
  item_count: number;
}

export type QueryAiSummaryState = { status: "ready"; ai: QueryAiDaySummary } | { status: "unavailable"; reason: string } | { status: "none" };

export interface QueryDay {
  day: string;
  tz: number;
  from: string;
  to: string;
  digest: QueryDayDigest;
  ai: QueryAiSummaryState;
}

export interface LiveLayerFeature {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: {
    id: string;
    title: string;
    time: string | null;
    intensity: number;
    intensityLabel: string;
    detail: string;
    url: string | null;
    /** Fire range cells only: detections in the cell over the range, and their total power and first and last times. */
    count?: number;
    frpTotal?: number;
    firstTime?: string;
    lastTime?: string;
    /** Air-traffic only — see the backend's classifyAviation() for exactly
     *  what each value means and how it's derived. Undefined on every
     *  other layer. */
    aviationClass?: "commercial" | "private" | "jet" | "military";
    /** Air-traffic only: heading in degrees from north, when the aircraft reports it. */
    heading?: number;
    /** Space Tracking only — see the backend's SATELLITE_CATEGORY_GROUPS
     *  for exactly which real CelesTrak group(s) each value is sourced
     *  from. Undefined on every other layer. */
    satelliteCategory?: "starlink-comms" | "military-intel" | "gps-nav" | "earth-observation" | "stations-telescopes";
    /** Natural-events only — see the backend's classifyNaturalEvent() for
     *  exactly how this is derived from NASA EONET's own category field.
     *  Undefined on every other layer. */
    naturalHazardCategory?: "wildfire" | "severe-weather";
    /** Conflict Escalation only — see the backend's escalationIncidents.ts.
     *  Undefined on every other layer. */
    escalationLevel?: "watch" | "elevated" | "critical";
    /** Conflict Escalation only — fetches the full evidence/source-link
     *  list via getConflictEscalationEvidence. Undefined elsewhere. */
    countryCode?: string;
    /** Conflict Escalation only — how many source links are available. */
    evidenceCount?: number;
    /** Conflict Escalation only — the full incident record behind this
     *  marker: criteria met, indicators with quotes, sources, location
     *  precision. Absent only when talking to a backend older than the
     *  incident pipeline. */
    incident?: EscalationIncident;
  };
}

/** Country conflict status (backend lib/countryStatus.ts). */
export type CountryStatus = "active" | "risk-high" | "risk-low" | "none";
export type CountryTrend = "worsening" | "steady" | "improving";
export interface CountryStatusRow {
  code: string;
  status: CountryStatus;
  statusSource: "analyst" | "assessment" | "data";
  baseline: CountryStatus;
  statusData: CountryStatus;
  critical30: number;
  deaths30: number;
  n90: number;
  assessment: { bottomLine: string; confidence: "low" | "moderate" | "high"; outlookLikelihood: string | null; generatedAt: string } | null;
  trend: CountryTrend | null;
  trendAuto: CountryTrend | null;
  recent: number;
  prior: number;
  incidents30: number;
  terror30: number;
  note: string | null;
  edited: boolean;
}
/** An analyst's scenario on the map (backend lib/scenarios.ts). */
export type ScenarioLikelihood = "remote" | "highly-unlikely" | "unlikely" | "realistic-possibility" | "likely" | "highly-likely" | "almost-certain";
export interface Scenario {
  id: string;
  num: number;
  question: string;
  lat: number;
  lng: number;
  place: string | null;
  likelihood: ScenarioLikelihood | null;
  horizon: string | null;
  assessment: string | null;
  indicators: string[];
  outlook: string | null;
  updatedAt: string;
}
export type ScenarioInput = Omit<Scenario, "id" | "num" | "updatedAt"> & { num?: number };

/** One country in full (backend lib/countryAssessment.ts). */
export interface CountryKeyIncident { id: string; date: string; level: string; place: string | null; deaths: number | null; headline: string; summary: string | null; terror: boolean; hybrid: string | null }
export interface CountryMetrics {
  code: string;
  name: string;
  asOf: string;
  weekly: number[];
  weeklyWeighted: number[];
  n30: number;
  nPrev30: number;
  w30: number;
  wPrev30: number;
  n90: number;
  critical30: number;
  elevated30: number;
  deaths30: number;
  deathsPrev30: number;
  deaths90: number;
  terror30: number;
  terror90: number;
  hybrid30: number;
  actors90: { name: string; n: number }[];
  places30: { name: string; n: number }[];
  lastIncident: string | null;
  gdelt: { events7d: number; prev7d: number } | null;
  key: CountryKeyIncident[];
}
export interface CountryAssessmentBody {
  status: CountryStatus;
  trend: CountryTrend | null;
  confidence: "low" | "moderate" | "high";
  bottomLine: string;
  assessment: string;
  context: string;
  drivers: string[];
  outlook: string;
  outlookLikelihood: string | null;
  indicators: string[];
  evidence: string[];
  coverageNote: string | null;
}
export interface CountryDetail {
  row: CountryStatusRow | null;
  assessment: { code: string; generatedAt: string; status: CountryStatus; trend: CountryTrend | null; metrics: CountryMetrics; body: CountryAssessmentBody } | null;
  metrics: CountryMetrics;
}

/** Country spotlight (backend lib/countrySpotlight.ts). */
export interface SpotlightSignpost { text: string; terms: string[]; direction: "toward" | "away" }
export interface SpotlightScenario {
  id: "A" | "B" | "C" | "D";
  name: string;
  u1: "low" | "high";
  u2: "low" | "high";
  likelihood: number;
  narrative: string;
  pathway: string;
  implications: { investors: string; humanitarian: string; security: string };
  signposts: SpotlightSignpost[];
}
export interface CountrySpotlightBody {
  headline: string;
  bottomLine: string;
  keyJudgements: { judgement: string; likelihood: string; confidence: "low" | "moderate" | "high"; basis: string }[];
  situation: string;
  trajectory: string;
  history: string;
  drivers: { name: string; direction: "escalatory" | "stabilising" | "mixed"; note: string }[];
  predetermined: string[];
  uncertainties: { name: string; low: string; high: string }[];
  scenarios: SpotlightScenario[];
  wildcard: { name: string; description: string; triggers: string[]; indicators: string[] };
  assumptions: { assumption: string; invalidatedBy: string }[];
  indicatorMatrix: { area: string; level: "negligible" | "low" | "moderate" | "substantial" | "serious"; trend: "rising" | "steady" | "easing"; note: string }[];
  triggers: { when: string | null; event: string }[];
  changes: string | null;
  confidence: "low" | "moderate" | "high";
  confidenceBasis: string;
  sourcesNote: string;
}
export interface CountrySpotlightPage {
  spotlight: { code: string; generatedAt: string; status: CountryStatus; body: CountrySpotlightBody } | null;
  signposts: { hits: { scenario: string; index: number; seen: { id: string; date: string; headline: string }[] }[]; tracking: { scenario: string; seenToward: number; seenAway: number; totalToward: number; totalAway: number }[] } | null;
  history: { generatedAt: string; status: string; headline: string | null; likelihoods: { id: string; name: string; likelihood: number }[] }[];
  months: { month: string; incidents: number; critical: number; deaths: number }[];
  metrics: CountryMetrics;
  scale: { term: string; min: number; max: number }[];
  refreshHours: Record<CountryStatus, number>;
  sinceDays: number | null;
  row: CountryStatusRow | null;
}

/** One escalation incident in the history. */
export interface IncidentHistoryPoint {
  id: string;
  cc: string;
  country: string;
  place: string | null;
  lat: number;
  lon: number;
  date: string;
  level: "watch" | "elevated" | "critical";
  terror: boolean;
  /** Hybrid warfare, and its kind. */
  hybrid?: "sabotage" | "jamming" | "cyber" | "influence" | "drones" | "cables" | null;
  deaths: number | null;
  headline: string;
  /** Master taxonomy primary category (categories.ts): the pin's colour and symbol. */
  category?: string | null;
  /** For reports saved from the feeds: the article and its source. */
  link?: string | null;
  source?: string | null;
}

/** One article the escalation pipeline read, and what it decided. */
export interface EscalationAuditEntry {
  url: string;
  domain: string;
  title: string | null;
  origin: string;
  publishedAt: string | null;
  status: "coded" | "rejected" | "unreadable" | "error";
  textBasis: string | null;
  rejectionReason: string | null;
  rejectionNote: string | null;
  processedAt: string;
  reports: { country: string; location: string | null; geoPrecision: string; geoMethod: string; eventDate: string; indicators: string[]; confidence: string; incidentId: string | null; notes: string[] }[];
}

export type AiProvider = "auto" | "claude" | "cloudflare";
export interface ClaudeUsage {
  day: string;
  /** Today's calls and tokens by what they were for. */
  byFeature?: { feature: string; calls: number; inputTokens: number; outputTokens: number }[];
  calls: number;
  limit: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  failedCalls?: number;
  lastError?: string | null;
  lastErrorAt?: string | null;
}
/** Settings → AI reading (admins). The key itself is never sent to the browser. */
export interface AiSettingsView {
  provider: AiProvider;
  coderModel: string;
  analystModel: string;
  modelsFromEnv: boolean;
  claudeDailyCalls: number;
  cloudflareDailyNeurons: number | null;
  /** Extra headline words that let an article be read, one per line. */
  extraKeywords: string;
  keySet: boolean;
  keyHint: string | null;
  keyFromEnv: boolean;
  updatedAt: string | null;
  models: { id: string; name: string }[];
  usage: { claude: ClaudeUsage; cloudflare: { used: number; calls: number; budget: number; freeAllowance: number } };
}
export interface AiSettingsEdit {
  provider?: AiProvider;
  coderModel?: string;
  analystModel?: string;
  claudeDailyCalls?: number;
  cloudflareDailyNeurons?: number | null;
  extraKeywords?: string;
  anthropicKey?: string | null;
}

export interface EscalationPipelineStatus {
  provider: { provider: "anthropic" | "workers-ai"; coderModel: string; analystModel: string };
  enabled: boolean;
  /** Today's (UTC) AI use against the platform's own daily ceiling. The
   *  ceiling sits below Cloudflare's free allowance, so reaching it costs nothing. */
  ai?: { day: string; used: number; calls: number; budget: number; freeAllowance: number; remaining: number };
  paidModelKeySet?: boolean;
  /** Today's Claude calls against its daily limit, and which AI is chosen to read (Settings → AI reading). */
  claude?: ClaudeUsage;
  aiProvider?: AiProvider;
  translationEnabled?: boolean;
  lastRun: Record<string, unknown> | null;
  last24h: { status: string; count: number }[];
  /** Reports picked up from headlines in the last 24 hours (no AI involved)
   *  and not yet read in full. */
  headline24h?: number;
  headlineTierEnabled?: boolean;
  rejectionReasons24h: { reason: string; count: number }[];
  incidents: { level: string; count: number }[];
}

/** One source article behind an escalation incident; `n` is the citation
 *  number used in the incident's summary/assessment text ("[1]"). */
export interface EscalationSource {
  n: number;
  url: string;
  title: string | null;
  domain: string;
  publishedAt: string | null;
  /** "full_text" when the whole article was read (the usual reading); "opening" when its first paragraphs were read (the usual reading); "full_text" for older readings of
   *  the whole article; "feed_summary" when only
   *  the feed's teaser could be; "headline" when only its headline has been
   *  matched by the rule-based first pass so far. */
  textBasis: string | null;
}

/** One codebook indicator found for an incident, with the verbatim quote(s)
 *  that establish it and the source each quote came from. */
export interface EscalationIndicator {
  id: string;
  label: string;
  tier: "critical" | "posture" | "contextual";
  evidence: { quote: string; source: number }[];
}

/** A flagged escalation incident — see the backend's escalationIncidents.ts.
 *  Every incident carries the criteria it met and the evidence behind them. */
export interface EscalationCoverage {
  terms: string[];
  hours: number;
  articles: { total: number; byOutcome: Record<string, number>; examples: { title: string | null; url: string; domain: string; outcome: string; note: string | null; when: string }[] };
  telegram: {
    matching: number; passedFilter: number; read: number; neverRead: number;
    blockedByFilter: { channel: string; link: string; published: string | null; text: string }[];
    waiting: { channel: string; link: string; published: string | null; text: string }[];
  };
  incidents: { id: string; headline: string | null; location_label: string | null; level: string; status: string }[];
}

export interface EscalationIncident {
  id: string;
  /** Incident taxonomy categories (taxonomy.ts), the main one first, and priority P1 (critical) to P4. */
  categories?: string[];
  category?: string | null;
  /** Master taxonomy (categories.ts): primary category code and label, and the subcategory's name ("Aerial and drone attacks"). */
  masterCategory?: string | null;
  masterLabel?: string | null;
  incidentType?: string | null;
  priority?: "P1" | "P2" | "P3" | "P4";
  /** An admin placed this incident by hand; the reporting no longer moves it. */
  movedByAnalyst?: boolean;
  /** An admin is keeping it on the map until then. */
  keptUntil?: string | null;
  /** A terrorist attack: coded as one, or by a group on the UN's ISIL and Al-Qaida sanctions list. */
  terrorism?: boolean;
  terrorGroups?: string[];
  countryCode: string;
  countryName: string;
  /** "Mekelle, Tigray" — null when reporting names no place below the country. */
  locationLabel: string | null;
  lat: number;
  lon: number;
  /** How the marker position was arrived at: a named place, an estimated
   *  position for a named place, a region centroid, or the country centroid. */
  geoPrecision: "place" | "approximate" | "region" | "country";
  geoMethod: string | null;
  level: "watch" | "elevated" | "critical";
  headline: string;
  summary: string;
  assessment: string;
  outlook: string;
  caveats: string | null;
  /** Practical advice for organisations nearby (the analyst's, or rule-based until it has written some). */
  advice?: string[];
  analystWritten: boolean;
  /** True while the incident is known only from headlines — no article
   *  behind it has yet been read in full. */
  preliminary?: boolean;
  criteriaMet: string[];
  indicators: EscalationIndicator[];
  sources: EscalationSource[];
  actors: string[];
  places: string[];
  fatalitiesMax: number | null;
  reportCount: number;
  firstEventDate: string | null;
  lastEventDate: string | null;
  updatedAt: string;
}

/** One contributing bulk-ingested GDELT event behind a country's escalation
 *  score — see the backend's getCountryEscalationEvidence(). There's no
 *  literal saved query behind this (unlike Social Listening's boolean
 *  search), since it comes from the QuadClass-filtered bulk pipeline — this
 *  is the real evidence instead. */
export interface EscalationEvidenceItem {
  placeName: string;
  eventCode: string;
  avgTone: number | null;
  numMentions: number | null;
  sourceUrl: string;
  dateAdded: string;
  /** "gdelt" (structured bulk event), "africa-wire" (a real crawled
   *  article whose text matched an escalation keyword), or "gdelt-article"
   *  (a real article from GDELT's own live text search, same keyword
   *  match) — absent on older cached rows, treat as "gdelt" in that case. */
  source?: "gdelt" | "africa-wire" | "gdelt-article" | "article";
  /** Real article title — set for "africa-wire" and "gdelt-article" items. */
  title?: string;
  /** Which escalation keyword(s) matched — set for "africa-wire" and "gdelt-article" items. */
  matchedKeywords?: string[];
}

export interface LiveLayerCollection {
  type: "FeatureCollection";
  features: LiveLayerFeature[];
  fetchedAt: string;
}

/** Approximate territory-change marker — see the backend's
 *  /territory-changes route doc comment for exactly what this is and isn't
 *  (a fixed-radius circle around one reported point, not a verified control
 *  boundary). Polygon geometry, unlike every other live layer here. */
export interface TerritoryChangeFeature {
  type: "Feature";
  geometry: { type: "Polygon"; coordinates: [number, number][][] };
  properties: {
    id: string;
    title: string;
    detail: string;
    time: string | null;
    url: string | null;
    eventCode: string;
  };
}

export interface TerritoryChangeCollection {
  type: "FeatureCollection";
  features: TerritoryChangeFeature[];
  fetchedAt: string;
}

export interface IssPosition {
  lat: number;
  lng: number;
  speedKmh: number;
  timestamp: string;
}

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  link: string;
  publishedAt: string | null;
}

export interface NewsFeed {
  items: NewsItem[];
  fetchedAt: string;
}

export interface SpaceWeather {
  kpIndex: number;
  stormLevel: string;
  stormColor: string;
  kpTimestamp: string | null;
  alerts: { id: string; issuedAt: string | null; message: string }[];
  fetchedAt: string;
}

export interface CyberThreats {
  recentCount: number;
  catalogTotal: number;
  vulnerabilities: { id: string; name: string; vendor: string; product: string; dateAdded: string; dueDate: string; source: string }[];
  fetchedAt: string;
}

export interface MarketsStatus {
  exchanges: { name: string; country: string; open: boolean }[];
  openCount: number;
  commodities: Record<string, { value: number; unit: string; date: string; changePercent: number | null }>;
  commoditiesAvailable: boolean;
  crypto: Record<string, { price: number; changePercent: number }>;
  fetchedAt: string;
}

export interface ConflictProvince {
  id: string;
  tier: "active";
  /** Escalations inside it, all levels, and the counts by level. */
  incidents: number;
  counts: { watch: number; elevated: number; critical: number };
  /** The highest level among them. */
  level: "watch" | "elevated" | "critical";
  /** Weighted sum of the levels; sets the intensity. */
  score: number;
  /** 1 Low, 2 Moderate, 3 High, 4 Severe. */
  intensity: 1 | 2 | 3 | 4;
  intensityLabel: string;
  country: string;
  countryName: string;
  name: string;
  /** [lat, lon] rings */
  rings: [number, number][][];
}
/** A country with an escalation in the last 48 hours, coded by intensity. */
export interface ConflictCountry {
  code: string;
  name: string;
  incidents: number;
  counts: { watch: number; elevated: number; critical: number };
  level: "watch" | "elevated" | "critical";
  score: number;
  intensity: 1 | 2 | 3 | 4;
  intensityLabel: string;
  /** How the last two days' reports lean against the two days before. */
  trend: "new" | "worsening" | "steady" | "improving";
}
/** A located escalation whose recent reports lean towards escalation. */
export interface ConflictWave {
  id: string;
  lat: number;
  lon: number;
  level: "watch" | "elevated" | "critical";
  locationLabel: string | null;
  countryName: string;
}
/** A country where UCDP has recorded organised violence in the last 90 days. */
/** One UTC day of stored satellite fire history: detections per satellite. */
export interface FireHistoryDay {
  date: string;
  total: number;
  noaa20: number;
  snpp: number;
  noaa21: number;
}
export interface FireHistoryDays {
  configured: boolean;
  from?: string;
  to?: string;
  /** Earliest day with any stored detection. Days before it were never collected. */
  coveredFrom?: string | null;
  days: FireHistoryDay[];
  lastCollectedAt: string | null;
  /** What the last collection run did. Null before any run. */
  lastRun?: { startedAt: string; finishedAt: string | null; status: string | null; fetched: number; inserted: number; truncated: string | null; error: string | null } | null;
}

/** One Africa Telegram channel the Lens follows, with what its last reading returned. */
export interface TelegramChannelStatus {
  handle: string;
  name: string;
  lean: string;
  bloc: string;
  lang: string;
  /** False when the handle came from a list and was never seen to exist. */
  seenInSearch: boolean;
  fetchedAt: string | null;
  status: string;
  posts72h: number;
  latest: string | null;
}

/** A humanitarian or political event (not armed conflict); see the backend's lib/situationEvents.ts. */
export interface SituationEvent {
  id: string;
  type: string;
  typeLabel: string;
  category: "humanitarian" | "political" | "security" | "hazard";
  /** 3 is the most serious. */
  severity: 1 | 2 | 3;
  /** Incident taxonomy code (taxonomy.ts) and priority P1 (critical) to P4. */
  taxonomy?: string | null;
  /** Master taxonomy (categories.ts): primary category and the subcategory's name, e.g. "Burglary and housebreaking". */
  masterCategory?: string | null;
  masterLabel?: string | null;
  incidentTypeLabel?: string | null;
  priority?: "P1" | "P2" | "P3" | "P4";
  countryCode: string;
  countryName: string;
  place: string | null;
  lat: number;
  lon: number;
  precision: string;
  firstDate: string;
  lastDate: string;
  deaths: number | null;
  affected: number | null;
  summary: string;
  quote: string;
  outlets: number;
  confidence: "confirmed" | "single source";
  sources: { title: string; url: string; domain: string; date: string }[];
  /** The stored rows folded into this event, and whether an analyst has moved or edited it. */
  ids?: string[];
  movedByAnalyst?: boolean;
}

/** One aircraft's stored track; `current` is [hex, callsign, registration, type, military, lat, lon, altitude ft, speed kt, heading]. */
export interface AircraftTrack {
  points: { t: string; lat: number; lon: number; alt: number | null; spd: number | null }[];
  current: [string, string | null, string | null, string | null, 0 | 1, number, number, number | null, number | null, number | null] | null;
  snapshotAt: string | null;
}

/** A standing watch zone (Afrilens editorial rating), with the reports and escalation incidents that fall in it. */
export interface WatchZone {
  id: string;
  label: string;
  severity: "war" | "high" | "elevated";
  lat: number;
  lng: number;
  description: string;
  bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  /** Made by an admin from boundary areas. */
  custom?: boolean;
  headlines: { title: string; url: string; source: string; published: string | null; telegram: boolean }[];
  headlineCount: number;
  incidents: { id: string; headline: string; level: string; place: string; lat: number; lon: number }[];
}

export interface CloudflareRadarData {
  configured: boolean;
  outages: { id: string; lat: number; lon: number; country: string; countryName: string; scope: string; eventType: string; cause: string; description: string; start: string; end: string | null; ongoing: boolean; url: string }[];
  attackOrigins: { country: string; countryName: string; lat: number; lon: number; share: number }[];
  errors: string[];
  fetchedAt: string;
}

/** A Strategic Analyses domain (tab); see the backend's lib/strategicAnalysis.ts. */
export type AnalysisDomain = "humanitarian" | "geopolitics" | "elections" | "economy" | "trade" | "cyber" | "conflict";
/** An analysis from a think tank or research centre, in one domain. */
export interface StrategicAnalysis {
  id: string;
  domain: AnalysisDomain;
  url: string;
  title: string;
  summary: string;
  source: string;
  /** "African think tank", "International think tank", "Analyst / newsletter" or "Specialist outlet". */
  sourceKind: string | null;
  published: string;
  themes: string[];
  countries: string[];
  /** Towns and regions named ("El Fasher", "North Kivu"). */
  places: string[];
  regions: string[];
  blocs: string[];
  africa: boolean;
  inScope: boolean;
  score: number;
  firstSeen: string;
  lat: number | null;
  lng: number | null;
}
export interface StrategicAnalysesData {
  domain: AnalysisDomain;
  domains: { id: AnalysisDomain; label: string; blurb: string; recent: number; latest: string | null }[];
  items: StrategicAnalysis[];
  themes: { id: string; label: string; systemic: boolean; context: boolean; terms: string[]; rules: string[][][] }[];
  regions: string[];
  countryNames: Record<string, string>;
  /** Admins only: what the collector is doing. */
  diagnostics?: {
    lastRun?: { startedAt: string; finishedAt: string | null; seconds?: number; added?: number; lanes?: Record<string, number>; stored?: Record<string, number>; fetchFails?: Record<string, number>; errors?: string[]; planned?: Record<string, unknown> } | null;
    sources?: Record<string, number>;
    pages?: Record<string, number>;
    stored?: Record<string, { all: number; inScope: number }>;
    error?: string;
  } | null;
  sources: { name: string; url: string; kind: string; backfill: string | null; status: string; error: string | null; items: number; kept: number; lastOk: string | null }[];
  fetchedAt: string;
}

/** An AfrIntel forecast run; see the backend's lib/afrIntel.ts. */
export interface AfrIntelRun {
  id: string;
  question: string;
  worldCount: number;
  periodCount: number;
  stage: "context" | "graph" | "agents" | "simulate" | "report" | "done" | "failed";
  createdAt: string;
  updatedAt: string;
  context: { id: string; kind: string; title: string; text: string; source: string; url: string | null; date: string | null }[];
  frame: { kind: "binary" | "choice"; proposition: string; outcomes: string[]; resolution: string; horizon: string; baseRate: number[]; baseRateReason: string; uncertainties: string[] } | null;
  actors: { id: string; name: string; kind: string; lat: number | null; lng: number | null; stance: string; goal?: string; levers?: string[]; redLines?: string[]; style?: string }[];
  links: { from: string; to: string; relation: string }[];
  periods: { label: string; from: string; to: string }[];
  worlds: { id: string; temper: string; periods: { period: number; moves: { actor: string; move: string }[]; events: string[]; standing: { resolved: string | null; shares: number[] }; note: string }[] }[];
  injects: { text: string; fromPeriod: number; at: string }[];
  report: {
    shares: number[];
    confidence: "low" | "medium" | "high";
    headline: string;
    summary: string;
    path: { period: number; what: string }[];
    actorOutlook: { actor: string; expectation: string }[];
    drivers: { text: string; sources: string[] }[];
    scenarios: { name: string; probability: number; description: string }[];
    signposts: string[];
    caveats: string;
  } | null;
  pooled: number[] | null;
  error: string | null;
  model: string | null;
  chat: { role: "user" | "afrintel"; target: string; text: string; at: string }[];
  busy?: boolean;
}

export interface AfrIntelAssistAction {
  type: "fly" | "layers" | "panel" | "mark" | "forecast" | "task";
  /** For "task": the task AfrIntel started; run it and the map arrives under the bell. */
  taskId?: string;
  lat?: number;
  lng?: number;
  zoom?: number;
  on?: string[];
  off?: string[];
  panel?: string;
  marks?: { lat: number; lng: number; title: string; url: string | null }[];
  question?: string;
}

export interface GpsInterference {
  cells: { lat: number; lon: number; aircraft: number; poor: number; share: number; level: "low" | "medium" | "high" }[];
  areas: { name: string; readAt: string | null; status: string; aircraft: number }[];
  since: string;
  method: string;
  attribution: string;
  fetchedAt: string;
}

/** A place the map pulses: a surge of incidents, or one serious incident. */
export interface IncidentPulse {
  id: string;
  kind: "concentration" | "impact";
  lat: number;
  lon: number;
  size: 1 | 2 | 3;
  /** False for a single-source or headline-only claim, drawn dashed. */
  confirmed: boolean;
  label: string;
  reason: string;
  incidents: number;
  outlets: number;
  fatalities: number | null;
}

export interface ConnectivityResult {
  countries: {
    code: string;
    name: string;
    numeric: string;
    level: "normal" | "degraded" | "severe" | "unmeasured";
    ratio: number | null;
    signals: { datasource: string; baseline: number | null; current: number | null; ratio: number | null }[];
    error: string | null;
  }[];
  baseline: { from: string; until: string };
  current: { from: string; until: string };
  diagnostics: { url: string; status: number | string; series: number; topLevelKeys: string[] }[];
  fetchedAt: string;
}

export interface ActiveCountry {
  code: string;
  name: string;
  events: number;
  fatalities: number;
  latest: string | null;
  /** Graded by killed over the 90-day window: 1 low, 2 moderate, 3 high, 4 severe. */
  intensity: 1 | 2 | 3 | 4;
  intensityLabel: string;
}
export interface ActiveConflicts {
  /** False when the UCDP token is not set on the server, so no active countries can be shown. */
  configured: boolean;
  windowDays: number;
  countries: ActiveCountry[];
  unmatched: string[];
  fetchedAt: string;
}
export interface ConflictZones {
  countries: ConflictCountry[];
  waves: ConflictWave[];
  provinces: ConflictProvince[];
  windowHours: number;
  basis: string;
  borders: string;
  fetchedAt: string;
}
export interface MarketBoardRow { key: string; label: string; value: number; changePercent: number | null; change?: number; series: number[]; unit?: string }
export interface MarketsBoard {
  fx: MarketBoardRow[];
  crypto: MarketBoardRow[];
  energy: MarketBoardRow[];
  rates: MarketBoardRow[];
  energyAvailable: boolean;
  exchanges: { name: string; country: string; open: boolean }[];
  sources: { fx: string; crypto: string; energy: string; rates: string };
  fetchedAt: string;
}

export interface ActivityIndex {
  countries: { code: string; name: string; activityScore: number }[];
  fetchedAt: string;
}

export interface EconomicIndicators {
  countries: Array<{ code: string; name: string; region: string } & Record<string, number | string | null>>;
  indicators: { key: string; label: string; unit: string; group: string }[];
  source: string;
  note: string;
  failed: string[];
  errors?: string[];
  fetchedAt: string;
}

export interface XPost {
  id: string;
  text: string;
  createdAt: string;
  lang: string | null;
  author: { name: string; username: string; verified: boolean; avatar: string | null };
  metrics: { reposts: number; replies: number; likes: number; quotes: number; views: number | null };
  media: { type: string; preview: string | null }[];
  url: string;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  channel: string;
  channelId: string;
  publishedAt: string;
  description: string;
  thumb: string | null;
  url: string;
}

export interface SocialListeningResult {
  query: string;
  effectiveQuery: string;
  latestTone: number | null;
  toneTimeline: { date: string; avgTone: number }[];
  volumeTimeline: { date: string; count: number }[];
  topArticles: { title: string; url: string; domain: string; seenAt: string | null; language: string | null }[];
  mastodonPosts: { id: string; url: string; author: string; content: string; createdAt: string }[];
  mastodonAvailable: boolean;
  /** Recent YouTube videos for the keyword (last 14 days, newest first); youtubeAvailable is false when no key is set. */
  youtubeVideos?: YouTubeVideo[];
  youtubeAvailable?: boolean;
  /** Recent X posts for the keyword (last 7 days, no reposts); xAvailable is false when no token is set. */
  xPosts?: XPost[];
  xAvailable?: boolean;
  geoPoints: { id: string; lat: number; lng: number; title: string; detail: string; count: number }[];
  sourceErrors: { tone?: string; volume?: string; articles?: string; mastodon?: string; youtube?: string; x?: string; geo?: string } | null;
  fetchedAt: string;
}

export interface SavedListeningQuery {
  id: string;
  owner_id: string | null;
  name: string;
  query: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface MaritimeLane {
  label: string;
  points: [number, number][];
}

export interface MaritimeLanes {
  lanes: MaritimeLane[];
  fetchedAt: string;
}

export interface SubmarineCable {
  points: [number, number][];
  label: string;
  color: string;
}

export interface SubmarineCableData {
  cables: SubmarineCable[];
  landingPoints: LiveLayerCollection;
  fetchedAt: string;
}

// --- Crypto Intelligence (backend: lib/chainIntel.ts, adapted from MIT-licensed code) ---
export type ChainKind = "bitcoin" | "ethereum" | "solana";
export type RiskSeverity = "info" | "low" | "medium" | "high" | "critical";

export interface RiskFactor {
  code: string;
  label: string;
  severity: RiskSeverity;
  weight: number;
  detail: string;
}

export interface SanctionEntry {
  id: string;
  schema: string;
  name: string;
  aliases: string[];
  countries: string[];
  programs: string[];
  sanctions: string;
}

export interface WalletIntel {
  address: string;
  chain: ChainKind;
  chain_label: string;
  symbol: string;
  ambiguous_chain: boolean;
  balance: { native: number; usd: number | null; price_usd: number | null };
  activity: {
    tx_count: number;
    first_seen: string | null;
    last_seen: string | null;
    age_days: number | null;
    dormant_days: number | null;
    sample_size: number;
    history_complete: boolean;
  };
  flow: { total_in: number; total_out: number; net: number } | null;
  counterparties: { address: string; direction: "in" | "out" | "both"; txs: number; value: number }[];
  transactions: { hash: string; time: string | null; direction: "in" | "out" | "self" | "unknown"; value: number; counterparty: string | null; fee?: number; failed?: boolean }[];
  sanctions: { screened: boolean; hit: boolean; entries: SanctionEntry[] };
  risk: { score: number; level: RiskSeverity; factors: RiskFactor[] };
  labels: string[];
  tokens: { symbol: string; name: string; amount: number | null }[];
  sources: string[];
  partial: string[];
  timestamp: string;
}

// --- OSINT Alerts (backend: lib/osintFeed.ts, adapted from MIT-licensed code) ---
export type NewsBloc = "western" | "russian" | "chinese" | "regional" | "independent";

export interface OsintAlertItem {
  id: string;
  title: string;
  summary: string;
  description: string;
  link: string;
  published: string;
  source: string;
  source_name: string;
  lean: string | null;
  bloc: NewsBloc | null;
  flag: "BREAKING" | null;
  also_reported_by: { source: string; source_name: string; lean: string; bloc: NewsBloc; link: string; published: string }[];
  risk_score: number;
  risk_method: string;
  risk_keywords: string[];
  coords: [number, number] | null;
  coords_default: boolean;
  coords_anchor: string | null;
}

export interface OsintFeedPayload {
  alerts: OsintAlertItem[];
  total: number;
  sources: { handle: string; name: string; lean: string; bloc: NewsBloc; kind: "telegram" | "wire"; count: number; latest: string | null }[];
  fetchedAt: string;
  /** Background crawl status for the ~260-source African country/pan-African/
   *  institutional list (data/africaSources.ts on the backend) — null until
   *  the crawl has processed at least one batch. "pending" sources haven't
   *  been checked yet; a full cycle fills in over time (see africaWireActor.ts). */
  africaWireHealth?: { total: number; ok: number; no_feed: number; error: number; pending: number } | null;
}

// --- Live Broadcasts (backend: /api/live-layers/live-broadcasts, adapted from MIT-licensed code) ---
export interface LiveBroadcast {
  id: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  url: string;
  embedAllowed: boolean;
  category: string;
}

export interface LiveBroadcastData {
  broadcasts: LiveBroadcast[];
  total: number;
  fetchedAt: string;
}

export type RouteProfile = "driving" | "walking" | "cycling";

export interface RouteResult {
  coordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
}

/** One Regional Spotlight publication. `body` is only present when a single
 *  entry is fetched, not in lists. */
export interface SpotlightEntry {
  id: string;
  region: string;
  title: string;
  product_type: string;
  countries: string | null;
  summary: string | null;
  body?: string | null;
  cover_image_url: string | null;
  link_url: string | null;
  link_label: string | null;
  author: string | null;
  /** YYYY-MM-DD — the date shown to readers. */
  publication_date: string;
  /** draft: admins only. published: live for every signed-in user. */
  status: "draft" | "published";
  /** How much of the page the article takes. */
  layout_width?: "standard" | "wide" | "full";
  /** Published AND public: also readable without signing in, at /spotlight/<id>. */
  is_public: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SpotlightEntryInput = Partial<Omit<SpotlightEntry, "id" | "published_at" | "created_at" | "updated_at">>;

export interface SpotlightRegionCount {
  slug: string;
  name: string;
  published: number;
  /** Always 0 for non-admins. */
  drafts: number;
}

class ApiError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}


export type DdOutcome = "potential_sanctions_match" | "pep_indicators" | "adverse_media" | "review" | "incomplete" | "no_adverse_indicators";
export interface DdCheck<T> { id: string; label: string; state: "ok" | "unavailable" | "not_configured"; note?: string; hits: T[] }
export interface DdListHit { list: string; ref: string; kind: string; name: string; matchedName: string; score: number; strength: "strong" | "possible"; countries: string[]; programs: string[]; listedOn: string | null; remarks: string | null }
export interface DdMediaItem { url: string; title: string; domain: string; published: string | null; basis: "full_text" | "headline_only"; relevance: string; category: string; severity: "high" | "medium" | "low" | "none"; status: string; what: string }
export interface DdResult {
  input: { name: string; kind: "person" | "entity"; country: string | null; aliases: string[]; identifiers: string | null };
  outcome: DdOutcome;
  sanctions: { hits: DdListHit[]; lists: { id: string; label: string; status: string; entries?: number; asOf?: string; stale?: boolean; error?: string }[] };
  office: DdCheck<{ url: string; label: string; description: string | null; strength: string; isHuman: boolean; positions: { label: string; from: string | null; to: string | null; current: boolean }[]; facts: string[]; profile?: { inception: string | null; headquarters: string | null; employees: number | null; industry: string[]; leaders: string[]; website: string | null; founders: string[]; image?: string | null }; person?: { born: string | null; died: string | null; occupations: string[]; education: { label: string; from: string | null; to: string | null }[]; employers: { label: string; from: string | null; to: string | null }[]; parties: string[]; memberships: string[]; awards: string[]; image?: string | null }; countries?: string[] }>;
  gleif: DdCheck<{ url: string; name: string; lei: string; status: string | null; jurisdiction: string | null; directParent: string | null; ultimateParent: string | null; strength: string; address?: string | null; incorporated?: string | null; legalForm?: string | null }>;
  companiesHouse: DdCheck<{ url: string; name: string; kind: string; status: string | null; incorporated: string | null; people: { name: string; role: string; resigned: boolean }[]; appointments: number | null; strength: string; companyType?: string | null; address?: string | null; sic?: string[] }>;
  offshore: DdCheck<{ url: string; name: string; type: string | null; strength: string }>;
  media: DdCheck<{ items: DdMediaItem[]; candidates: number; read: number; classified: boolean }>;
  mediaCoverage: DdCheck<{ total: number; byMonth: { month: string; count: number }[]; topOutlets: { domain: string; count: number }[]; recent: { title: string; url: string; domain: string; published: string | null; sentiment?: "positive" | "neutral" | "negative" }[]; themes: string[]; tone: string; overview: string; aiWritten: boolean }>;
  social: DdCheck<{ accounts: { platform: string; url: string; handle: string }[]; accountsFrom: string | null; posts: { network: string; author: string; text: string; url: string; published: string | null }[]; networksSearched: string[]; networksFailed: string[]; searchLinks: { label: string; url: string }[]; overview: string }>;
  environment?: { country: string | null; incidents: { level: string; headline: string; location: string | null; summary: string; assessment: string; lastEventDate: string | null; reportCount: number }[]; note: string };
  registries: { label: string; url: string; note?: string }[];
  sources: { id: string; label: string; state: "ok" | "unavailable" | "not_configured"; note?: string; url?: string }[];
  summary: { text: string; keyPoints: string[]; nextSteps: string[]; aiWritten: boolean };
  coverage: string;
  disclaimer: string;
  generatedAt: string;
}
export interface DdCaseRow { id: string; name: string; subject_type: string; country: string | null; reference: string | null; outcome: DdOutcome; summary: string | null; created_at: string }
export interface DdCase { id: string; name: string; subject_type: "person" | "entity"; reference: string | null; created_at: string; result: DdResult }

/**
 * Dashboard counts are the heaviest requests the database gets. Opening a dashboard used to send every widget's
 * request at once, enough to make the database refuse work for a few seconds ("D1 DB is overloaded"); at most
 * HEAVY_LIMIT of them now run at a time, the rest wait their turn.
 */
const HEAVY_LIMIT = 4;
const HEAVY_PATH = /^\/api\/(incidents\/(stats|breakdown|crosstab|filters|monthly-groups|victim-groups|grid)|datasets\/|analytics|custom-dashboards\/[^/]+\/(stats|data))/;
let heavyRunning = 0;
const heavyQueue: (() => void)[] = [];
async function heavySlot<T>(run: () => Promise<T>): Promise<T> {
  if (heavyRunning >= HEAVY_LIMIT) await new Promise<void>((resolve) => heavyQueue.push(resolve));
  heavyRunning++;
  try {
    return await run();
  } finally {
    heavyRunning--;
    heavyQueue.shift()?.();
  }
}

/** Requests that can safely be sent again when the server says the database is busy (503): the busy reply means it was not done. */
const RETRYABLE = new Set(["GET", "PUT", "DELETE", "PATCH"]);
const BUSY_RETRIES = 4;

async function send(path: string, init: RequestInit | undefined, headers: Record<string, string>): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API_URL}${path}`, { headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) }, ...init });
    // A session in use comes back renewed (backend middleware.ts): keep the fresh token.
    const fresh = res.headers.get("X-Lens-Token");
    if (fresh && authToken && fresh !== authToken && !shareViewToken) setToken(fresh);
    if (res.status !== 503 || !RETRYABLE.has(method) || attempt >= BUSY_RETRIES) return res;
    const after = Number(res.headers.get("Retry-After"));
    const wait = (Number.isFinite(after) && after > 0 ? after * 1000 : 1500) * 2 ** attempt + Math.random() * 400;
    await new Promise((r) => setTimeout(r, wait));
  }
}

/** On a published link's page (no account): its token, sent so the server serves the read-only feeds that page
 *  needs — map layers, the basemap key, boundaries, its points of interest (backend lib/shareViewer.ts). */
let shareViewToken: string | null = null;
export function setShareViewToken(t: string | null): void {
  shareViewToken = t;
}

export interface IncidentMediaItem { id: string | number; kind: "photo" | "video" | "audio"; mime: string; name: string; size: number; caption?: string | null; created_at?: string; from_field?: boolean }

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  // A published page shows what its owner published, whoever opens it (signed in or not).
  if (shareViewToken) headers["X-Lens-Share"] = shareViewToken;
  else if (authToken) headers.Authorization = `Bearer ${authToken}`;

  let res = await (HEAVY_PATH.test(path) && (init?.method ?? "GET").toUpperCase() === "GET" ? heavySlot(() => send(path, init, headers)) : send(path, init, headers));
  // Signed in again in another tab while this one held an expired session: use the new sign-in and try once more,
  // so work in progress (an edit being saved) is not lost.
  if (res.status === 401 && !shareViewToken) {
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (stored && stored !== authToken) {
      authToken = stored;
      res = await send(path, init, { ...headers, Authorization: `Bearer ${stored}` });
    }
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // Routes that wrap upstream calls (liveLayers.ts, socialListening.ts,
    // globalStatus.ts) send { error: "<generic label>", detail: "<actual
    // reason>" } on a 502 — previously only `error` was surfaced, so every
    // failure showed the same generic "Upstream feed unavailable" with no
    // way to tell a timeout from a real HTTP error from a bad query. Both
    // are now included, so the visible message is actually diagnostic.
    // The admin paused this login's organisation mid-session: tell the app, which switches to the paused notice.
    if (res.status === 403 && body.paused && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("lens-paused", { detail: body.error }));
    const label = typeof body.error === "string" ? body.error : body.error ? JSON.stringify(body.error) : `Request failed: ${res.status}`;
    const message = typeof body.detail === "string" && body.detail ? `${label}: ${body.detail}` : label;
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export { ApiError };

export type AlertChannel = "email" | "signal" | "push";
/** A point and a distance the user watches; anything that happens inside is sent on their alert channels. */
/** A place watched with distance rings (backend lib/pois.ts). */
export interface PoiAnalysis {
  headline: string; risk_level: "Extreme" | "High" | "Moderate" | "Low"; trend: "Rising" | "Stable" | "Falling"; summary: string; key_points: string[]; recommendations: string[];
  days: number | null; rings: number[]; edited_by?: string | null; updated_at?: string;
}
export interface PoiBranding { client_name: string | null; logo_data: string | null; primary: string; accent: string }
export interface PoiShare { days: number | null; sources: "all" | "database" | "lens"; show_list: boolean }
export interface Poi {
  id: string; name: string; category: string; lat: number; lng: number; rings: number[]; notes: string | null; alert_km: number | null; created_at: string; updated_at: string;
  analysis?: PoiAnalysis | null; branding?: PoiBranding | null; share_token?: string | null; share?: PoiShare | null;
  /** The dashboard's arrangement of cards and its theme (frontend poi/PoiBoard.tsx). */
  layout?: import("./components/poi/PoiBoard").PoiLayout | null;
}
export interface PoiIncident {
  id: string; source: "database" | "lens"; date: string | null; time: string | null; lat: number; lng: number; distance_km: number; ring: number; direction: string;
  cls: string; category: string; severity: string | null; actor: string | null; place: string; title: string; details: string; deaths: number; injured: number; abducted: number;
}
export type PoiClasses = Record<string, { label: string; short: string; color: string }>;
export interface PoiIncidents { poi: Poi; rings: number[]; days: number | null; incidents: PoiIncident[]; truncated: boolean; classes: PoiClasses; nearest?: PoiIncident[]; layout?: Poi["layout"]; analysis?: PoiAnalysis | null; branding?: PoiBranding | null; share?: PoiShare | null }
export type PoiInput = { name: string; category: string; lat: number; lng: number; rings?: number[]; notes?: string | null; alert_km?: number | null };
export interface Geofence { id: string; name: string; lat: number; lng: number; radius_km: number; created_at: string; updated_at: string }
export interface GeofenceHit {
  kind: "incident" | "hybrid";
  id: string;
  level: "watch" | "elevated" | "critical" | "hybrid";
  title: string;
  place: string | null;
  lat: number;
  lng: number;
  date: string | null;
  distance_km: number;
  direction: string;
  approximate?: boolean;
  link?: string | null;
  type?: string;
}
export interface AlertSubscription {
  id: string;
  scope: "query" | "escalations" | "analyses" | "geofence";
  query_id: string | null;
  channel: AlertChannel;
  destination: string;
  min_level: "any" | "elevated" | "critical";
  frequency_minutes: number;
  enabled: boolean;
  last_sent_at: string | null;
  last_status: string | null;
  last_error: string | null;
  created_at: string;
}
export interface AlertSubscriptionList {
  /** Which delivery methods the platform has credentials for. */
  channels: Record<AlertChannel, boolean>;
  subscriptions: AlertSubscription[];
}

/** Set after an admin moves an incident, so the next map load skips the 30-second cache. */
/** Set after an analyst edits a teardrop pin, so the next load skips the cached list. */
let situationBust = 0;
let escalationBust = 0;

export interface IncidentCodingStatus {
  version: string;
  total: number;
  onCurrentVersion: number;
  withTactic: number;
  needsReview: number;
  remaining: number;
  bySector: { sector_code: string | null; n: number }[];
}

export const api = {
  health: () => req<{ status: string }>("/api/health"),

  /** The Afrilens incident codebook (Sector → Operation → Tactic, actors, targets, field values, rules). */
  getIncidentCodebook: () => req<Record<string, unknown>>("/api/incident-codebook"),
  getIncidentCodingStatus: () => req<IncidentCodingStatus>("/api/incident-codebook/status"),
  recodeIncidents: (limit = 3000) =>
    req<{ recoded: number; remaining: number }>("/api/incident-codebook/recode", { method: "POST", body: JSON.stringify({ limit }) }),

  authStatus: () => req<{ bootstrapNeeded: boolean }>("/api/auth/status"),
  bootstrap: (username: string, password: string, display_name?: string) =>
    req<{ token: string; user: AuthUser }>("/api/auth/bootstrap", {
      method: "POST",
      body: JSON.stringify({ username, password, display_name }),
    }),
  login: (username: string, password: string) =>
    req<{ token: string; user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  me: () => req<AuthUser>("/api/auth/me"),
  getClientUsage: (clientId: string) =>
    req<{
      monthly: { kind: string; label: string; used: number; limit: number }[];
      stock: { kind: string; label: string; limit: number }[];
      defaults: Record<string, number>;
      overrides: Record<string, number>;
    }>(`/api/clients/${clientId}/usage`),
  setClientQuotas: (clientId: string, limits: Record<string, number>) =>
    req<{ ok: boolean }>(`/api/clients/${clientId}/quotas`, { method: "PUT", body: JSON.stringify(limits) }),
  getAuditLog: (params: { limit?: number; action?: string; username?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.limit) q.set("limit", String(params.limit));
    if (params.action) q.set("action", params.action);
    if (params.username) q.set("username", params.username);
    return req<{ id: number; at: string; user_id: string | null; username: string | null; action: string; detail: string | null; ip: string | null }[]>(`/api/auth/audit?${q}`);
  },
  getSourceRegister: () => req<{ kinds: Record<string, string>; reliability_labels: Record<string, string>; ownership_labels: Record<string, string>; entries: SourceRegisterEntry[] }>("/api/source-register"),
  addSource: (d: Partial<SourceRegisterEntry>) => req<SourceRegisterEntry>("/api/source-register", { method: "POST", body: JSON.stringify(d) }),
  updateSource: (id: string, d: Partial<SourceRegisterEntry>) => req<SourceRegisterEntry>(`/api/source-register/${id}`, { method: "PATCH", body: JSON.stringify(d) }),
  deleteSource: (id: string) => req<{ ok: boolean }>(`/api/source-register/${id}`, { method: "DELETE" }),
  listContactGroups: () => req<ContactGroup[]>("/api/contacts/groups"),
  createContactGroup: (name: string, description?: string) => req<ContactGroup>("/api/contacts/groups", { method: "POST", body: JSON.stringify({ name, description: description || null }) }),
  updateContactGroup: (id: string, d: { name?: string; description?: string | null }) => req<{ ok: boolean }>(`/api/contacts/groups/${id}`, { method: "PATCH", body: JSON.stringify(d) }),
  deleteContactGroup: (id: string) => req<{ ok: boolean }>(`/api/contacts/groups/${id}`, { method: "DELETE" }),
  listContacts: (opts: { group_id?: string; q?: string } = {}) => req<Contact[]>(`/api/contacts?${new URLSearchParams(Object.entries(opts).filter(([, v]) => v) as [string, string][]).toString()}`),
  createContact: (d: Partial<Contact>) => req<{ id: string }>("/api/contacts", { method: "POST", body: JSON.stringify(d) }),
  updateContact: (id: string, d: Partial<Contact>) => req<{ ok: boolean }>(`/api/contacts/${id}`, { method: "PATCH", body: JSON.stringify(d) }),
  deleteContact: (id: string) => req<{ ok: boolean }>(`/api/contacts/${id}`, { method: "DELETE" }),
  importContacts: (text: string, group_id?: string | null) => req<{ added: number; reused: number; rejected: { line: string; reason: string }[]; rejected_total: number }>("/api/contacts/import", { method: "POST", body: JSON.stringify({ text, group_id: group_id || null }) }),
  listBroadcasts: () => req<{ channels: Record<string, boolean>; broadcasts: BroadcastRow[] }>("/api/broadcasts"),
  previewBroadcast: (a: BroadcastAudience) => req<BroadcastPreview>("/api/broadcasts/preview", { method: "POST", body: JSON.stringify(a) }),
  testBroadcast: (d: BroadcastMessage & { channel: "email" | "sms" | "signal"; destination: string }) => req<{ ok: boolean }>("/api/broadcasts/test", { method: "POST", body: JSON.stringify(d) }),
  createBroadcast: (d: BroadcastMessage & BroadcastAudience & { confirm_total: number }) => req<{ id: string; total: number }>("/api/broadcasts", { method: "POST", body: JSON.stringify(d) }),
  sendBroadcastBatch: (id: string) => req<{ sent: number; failed: number; remaining: number; status: string }>(`/api/broadcasts/${id}/send`, { method: "POST" }),
  cancelBroadcast: (id: string) => req<{ ok: boolean }>(`/api/broadcasts/${id}/cancel`, { method: "POST" }),
  getBroadcast: (id: string) => req<{ broadcast: BroadcastRow; failures: { channel: string; destination: string; error: string }[] }>(`/api/broadcasts/${id}`),
  listSuppressions: () => req<{ destination: string; note: string | null; added_at: string }[]>("/api/broadcasts/suppressions"),
  addSuppression: (destination: string, note?: string) => req<{ ok: boolean }>("/api/broadcasts/suppressions", { method: "POST", body: JSON.stringify({ destination, note }) }),
  removeSuppression: (destination: string) => req<{ ok: boolean }>(`/api/broadcasts/suppressions/${encodeURIComponent(destination)}`, { method: "DELETE" }),
  checkSourceLinks: () => req<{ checked: number; remaining: number; dead: number }>("/api/source-register/check-links", { method: "POST" }),
  restoreSourceDefaults: () => req<{ added: number }>("/api/source-register/restore-defaults", { method: "POST" }),
  logoutAll: () => req<{ ok: boolean }>("/api/auth/logout-all", { method: "POST" }),
  changePassword: (currentPassword: string, newPassword: string) =>
    req<{ ok: boolean }>("/api/auth/change-password", { method: "POST", body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) }),
  changePasswordPublic: (username: string, currentPassword: string, newPassword: string) =>
    req<{ ok: boolean }>("/api/auth/change-password-public", {
      method: "POST",
      body: JSON.stringify({ username, current_password: currentPassword, new_password: newPassword }),
    }),
  requestAccess: (data: { name: string; email: string; organization?: string; reason?: string }) =>
    req<{ ok: boolean }>("/api/auth/request-access", { method: "POST", body: JSON.stringify(data) }),
  listAccessRequests: () => req<AccessRequest[]>("/api/auth/access-requests"),
  reviewAccessRequest: (id: string, status: "denied") =>
    req<{ ok: boolean }>(`/api/auth/access-requests/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  listUsers: () => req<AuthUser[]>("/api/auth/users"),
  createUser: (username: string, password: string, display_name?: string, role: UserRole = "client") =>
    req<AuthUser>("/api/auth/users", {
      method: "POST",
      body: JSON.stringify({ username, password, display_name, role }),
    }),

  listClients: () => req<ClientOrg[]>("/api/clients"),
  getClient: (id: string) => req<ClientOrg>(`/api/clients/${id}`),
  createClient: (data: { name: string; max_accounts: number; username: string; password: string; display_name?: string; access_request_id?: string }) =>
    req<ClientOrg & { first_account: AuthUser }>("/api/clients", { method: "POST", body: JSON.stringify(data) }),
  updateClient: (
    id: string,
    data: {
      name?: string;
      max_accounts?: number;
      can_view_all_incidents?: boolean;
      can_share_publicly?: boolean;
      can_screen_people?: boolean;
      can_view_spotlight?: boolean;
      can_live_osint?: boolean;
      can_trends?: boolean;
      can_afrintel?: boolean;
      no_x_data?: boolean;
      contact_name?: string;
      contact_email?: string;
      contact_phone?: string;
      notes?: string;
      alert_email_domains?: string;
      alert_signal_numbers?: string;
    }
  ) => req<ClientOrg>(`/api/clients/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  /** Pause a client (all its logins stop at once, nothing deleted) or resume it. */
  pauseClient: (id: string, paused: boolean, reason?: string) => req<ClientOrg>(`/api/clients/${id}/pause`, { method: "POST", body: JSON.stringify({ paused, reason }) }),
  deleteClient: (id: string) => req<void>(`/api/clients/${id}`, { method: "DELETE" }),
  updateClientLogo: (clientId: string, logoData: string | null) =>
    req<{ ok: boolean }>(`/api/clients/${clientId}/logo`, { method: "PATCH", body: JSON.stringify({ logo_data: logoData }) }),
  getMapSettings: () => req<MapDefaultSettings>("/api/map-settings"),
  updateMapSettings: (
    data: Partial<
      Pick<
        MapDefaultSettings,
        "show_incidents_by_default" | "default_view_mode" | "default_basemap" | "map_center_lat" | "map_center_lng" | "map_zoom" | "position_locked"
      >
    > & { default_filters?: Record<string, string> | null }
  ) => req<MapDefaultSettings>("/api/map-settings", { method: "PATCH", body: JSON.stringify(data) }),
  listClientAccounts: (clientId: string) => req<AuthUser[]>(`/api/clients/${clientId}/accounts`),
  /** A client's own definition of escalation (Admin → client → Escalation). */
  getEscalationProfile: (clientId: string) => req<EscalationProfileResponse>(`/api/clients/${clientId}/escalation-profile`),
  saveEscalationProfile: (clientId: string, profile: EscalationProfile) =>
    req<{ profile: EscalationProfile; custom: boolean }>(`/api/clients/${clientId}/escalation-profile`, { method: "PUT", body: JSON.stringify(profile) }),
  resetEscalationProfile: (clientId: string) => req<{ profile: EscalationProfile; custom: boolean }>(`/api/clients/${clientId}/escalation-profile`, { method: "DELETE" }),
  createClientAccount: (clientId: string, data: { username: string; password: string; display_name?: string; read_only?: boolean }) =>
    req<AuthUser>(`/api/clients/${clientId}/accounts`, { method: "POST", body: JSON.stringify(data) }),
  updateClientAccount: (clientId: string, userId: string, data: { is_client_admin?: boolean; display_name?: string; read_only?: boolean; disabled?: boolean }) =>
    req<AuthUser>(`/api/clients/${clientId}/accounts/${userId}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteClientAccount: (clientId: string, userId: string) => req<void>(`/api/clients/${clientId}/accounts/${userId}`, { method: "DELETE" }),
  listClientDashboards: (clientId: string) => req<ClientSharedItem[]>(`/api/clients/${clientId}/dashboards`),
  grantClientDashboard: (clientId: string, dashboardId: string) =>
    req<{ ok: boolean }>(`/api/clients/${clientId}/dashboards`, { method: "POST", body: JSON.stringify({ dashboard_id: dashboardId }) }),
  revokeClientDashboard: (clientId: string, dashboardId: string) =>
    req<void>(`/api/clients/${clientId}/dashboards/${dashboardId}`, { method: "DELETE" }),
  listClientDatasets: (clientId: string) => req<ClientSharedItem[]>(`/api/clients/${clientId}/datasets`),
  grantClientDataset: (clientId: string, datasetId: string) =>
    req<{ ok: boolean }>(`/api/clients/${clientId}/datasets`, { method: "POST", body: JSON.stringify({ dataset_id: datasetId }) }),
  revokeClientDataset: (clientId: string, datasetId: string) =>
    req<void>(`/api/clients/${clientId}/datasets/${datasetId}`, { method: "DELETE" }),
  listClientCountries: (clientId: string) => req<{ country: string; created_at: string }[]>(`/api/clients/${clientId}/countries`),
  grantClientCountry: (clientId: string, country: string) =>
    req<{ ok: boolean }>(`/api/clients/${clientId}/countries`, { method: "POST", body: JSON.stringify({ country }) }),
  revokeClientCountry: (clientId: string, country: string) =>
    req<void>(`/api/clients/${clientId}/countries?country=${encodeURIComponent(country)}`, { method: "DELETE" }),

  getEvents: (params: { limit?: number; source_type?: string; query_id?: string; from?: string; to?: string } = {}) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return req<EventItem[]>(`/api/events${qs ? `?${qs}` : ""}`);
  },
  getGeoEvents: (params: { minutes?: number; query_id?: string } = {}) => {
    const qs = new URLSearchParams(params as unknown as Record<string, string>).toString();
    return req<EventItem[]>(`/api/events/geo${qs ? `?${qs}` : ""}`);
  },
  // Query dashboard. `tz` is the viewer's offset from UTC in minutes, so that "a day" is the viewer's day.
  getQueryOverview: (queryId: string, range: { from: string; to: string }, tz: number) =>
    req<QueryOverview>(`/api/query-insights/${encodeURIComponent(queryId)}/overview?${new URLSearchParams({ from: range.from, to: range.to, tz: String(tz) })}`),
  getQueryStream: (queryId: string, params: { from?: string; to?: string; day?: string; tz: number; kind?: "event" | "conversation"; q?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
    return req<{ total: number; offset: number; limit: number; items: QueryStreamItem[] }>(`/api/query-insights/${encodeURIComponent(queryId)}/stream?${qs}`);
  },
  getQueryInsights: (queryId: string, range: { from: string; to: string }, tz: number) =>
    req<QueryInsights>(`/api/query-insights/${encodeURIComponent(queryId)}/insights?${new URLSearchParams({ from: range.from, to: range.to, tz: String(tz) })}`),
  getQueryWatch: (queryId: string) => req<QueryWatch>(`/api/query-insights/${encodeURIComponent(queryId)}/watch`),
  getQueryNotes: (queryId: string) => req<QueryNote[]>(`/api/query-insights/${encodeURIComponent(queryId)}/notes`),
  addQueryNote: (queryId: string, day: string, body: string) => req<QueryNote>(`/api/query-insights/${encodeURIComponent(queryId)}/notes`, { method: "POST", body: JSON.stringify({ day, body }) }),
  deleteQueryNote: (queryId: string, noteId: string) => req<{ ok: boolean }>(`/api/query-insights/${encodeURIComponent(queryId)}/notes/${encodeURIComponent(noteId)}`, { method: "DELETE" }),
  getQueryNotebook: (queryId: string) => req<QueryNotebook>(`/api/query-insights/${encodeURIComponent(queryId)}/notebook`),
  saveQueryNotebook: (queryId: string, body: string, expectedUpdatedAt: string | null) =>
    req<QueryNotebook>(`/api/query-insights/${encodeURIComponent(queryId)}/notebook`, { method: "PUT", body: JSON.stringify({ body, expected_updated_at: expectedUpdatedAt }) }),
  draftQueryNotebook: (queryId: string, digest: unknown) => req<QueryNotebook>(`/api/query-insights/${encodeURIComponent(queryId)}/notebook/draft`, { method: "POST", body: JSON.stringify({ digest }) }),
  restoreQueryNotebook: (queryId: string) => req<QueryNotebook>(`/api/query-insights/${encodeURIComponent(queryId)}/notebook/restore`, { method: "POST" }),
  getQueryDay: (queryId: string, day: string, tz: number) => req<QueryDay>(`/api/query-insights/${encodeURIComponent(queryId)}/day?${new URLSearchParams({ day, tz: String(tz) })}`),
  writeQueryDaySummary: (queryId: string, day: string, tz: number) =>
    req<QueryAiSummaryState>(`/api/query-insights/${encodeURIComponent(queryId)}/day-summary`, { method: "POST", body: JSON.stringify({ day, tz }) }),
  getLocatedEvents: (queryId: string, hours = 24) =>
    req<LocatedMonitoringResult>(`/api/events/located?query_id=${encodeURIComponent(queryId)}&hours=${hours}`),
  getAlerts: (params: { status?: "open" | "resolved" | "all"; query_id?: string; unscoped?: "1" } = {}) => {
    const qs = new URLSearchParams({ status: "open", ...params } as Record<string, string>).toString();
    return req<AlertItem[]>(`/api/alerts?${qs}`);
  },
  sendTestAlert: (level: "elevated" | "critical") => req<{ ok: boolean }>("/api/alerts/test", { method: "POST", body: JSON.stringify({ level }) }),
  acknowledgeAlert: (id: string) => req<AlertItem>(`/api/alerts/${id}/acknowledge`, { method: "PATCH" }),
  resolveAlert: (id: string) => req<AlertItem>(`/api/alerts/${id}/resolve`, { method: "PATCH" }),
  getSpotlightRegions: () => req<SpotlightRegionCount[]>("/api/spotlight/regions"),
  getSpotlightEntries: (region?: string) => req<SpotlightEntry[]>(`/api/spotlight${region ? `?region=${encodeURIComponent(region)}` : ""}`),
  getSpotlightEntry: (id: string) => req<SpotlightEntry>(`/api/spotlight/${id}`),
  createSpotlightEntry: (data: SpotlightEntryInput) => req<SpotlightEntry>("/api/spotlight", { method: "POST", body: JSON.stringify(data) }),
  updateSpotlightEntry: (id: string, data: SpotlightEntryInput) => req<SpotlightEntry>(`/api/spotlight/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteSpotlightEntry: (id: string) => req<{ ok: boolean }>(`/api/spotlight/${id}`, { method: "DELETE" }),
  /** Uploads one image for an article and returns the address to show it from. */
  uploadSpotlightImage: async (image: Blob) => {
    const saved = await req<{ id: string; path: string }>("/api/spotlight/media", { method: "POST", headers: { "Content-Type": image.type || "application/octet-stream" }, body: image });
    return `${API_URL}${saved.path}`;
  },
  /** No sign-in needed: only answers for an entry that is published and public. */
  getPublicSpotlightEntry: (id: string) => req<SpotlightEntry>(`/api/public/spotlight/${id}`),
  getQueries: () => req<MonitoringQueryItem[]>("/api/queries"),
  createQuery: (data: Partial<MonitoringQueryItem>) =>
    req<MonitoringQueryItem>("/api/queries", { method: "POST", body: JSON.stringify(data) }),
  updateQuery: (id: string, data: Partial<MonitoringQueryItem>) =>
    req<MonitoringQueryItem>(`/api/queries/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteQuery: (id: string) => req<void>(`/api/queries/${id}`, { method: "DELETE" }),

  listDueDiligence: () => req<{ cases: DdCaseRow[] }>("/api/due-diligence"),
  getDueDiligence: (id: string) => req<DdCase>(`/api/due-diligence/${id}`),
  runDueDiligence: (body: { name: string; subject_type: "person" | "entity"; country?: string; aliases?: string[]; identifiers?: string; reference?: string }) => req<DdCase>("/api/due-diligence", { method: "POST", body: JSON.stringify(body) }),
  getDdReport: (id: string) => req<{ report: import("./report/model").Report | null; updated_at: string | null }>(`/api/due-diligence/${id}/report`),
  saveDdReport: (id: string, report: import("./report/model").Report) => req<{ ok: boolean; updated_at: string }>(`/api/due-diligence/${id}/report`, { method: "PUT", body: JSON.stringify({ report }) }),
  deleteDueDiligence: (id: string) => req<void>(`/api/due-diligence/${id}`, { method: "DELETE" }),
  refreshDueDiligenceList: (list: string) => req<{ ok: boolean; entries?: number }>("/api/due-diligence/sources/refresh", { method: "POST", body: JSON.stringify({ list }) }),
  dueDiligenceSources: () => req<{ sanctions: { id: string; label: string; status: string; entries?: number; asOf?: string; error?: string }[]; companies_house: boolean }>("/api/due-diligence/sources/status"),

  getMapProvider: () => req<{ maptiler: string | null; fromEnv: boolean; updatedAt: string | null }>("/api/map-settings/provider"),
  /** Platform admin: the YouTube Data API key used by social listening (kept on the server, shown masked). */
  /** Platform admin: the X bearer token and the Lens's own daily limit on X reads. */
  getXSettings: () => req<{ set: boolean; masked: string | null; updatedAt: string | null; dailyLimit: number; usedToday: number; searchesToday: number; collection?: XCollection; accounts?: XAccountHealth }>("/api/social-listening/x-settings"),
  setXSettings: (body: { token?: string | null; dailyLimit?: number }) => req<{ ok: boolean }>("/api/social-listening/x-settings", { method: "PUT", body: JSON.stringify(body) }),
  getYouTubeKey: () => req<{ set: boolean; masked: string | null; updatedAt: string | null }>("/api/social-listening/youtube-key"),
  setYouTubeKey: (key: string | null) => req<{ ok: boolean }>("/api/social-listening/youtube-key", { method: "PUT", body: JSON.stringify({ key }) }),
  setMapProvider: (maptiler: string | null) => req<{ ok: boolean }>("/api/map-settings/provider", { method: "PUT", body: JSON.stringify({ maptiler }) }),
  getMapExtras: () => req<MapTilerExtras>("/api/map-settings/provider/extras"),
  getVehicles: () => req<{ vehicles: Vehicle[] }>("/api/tracking/vehicles"),
  /** Duty of Care (Vigilens): any call under /api/duty-of-care (backend routes/dutyOfCare.ts). See components/duty/api.ts. */
  dutyOfCare: <T,>(path: string, init?: RequestInit) => req<T>(`/api/duty-of-care${path}`, init),
  addVehicle: (v: { name: string; color: string; speedLimitKmh?: number | null }) => req<{ vehicle: Vehicle; token: string }>("/api/tracking/vehicles", { method: "POST", body: JSON.stringify(v) }),
  getLessons: (q: { kind?: string; country?: string; q?: string } = {}) =>
    req<{ lessons: Lesson[]; kinds: { kind: string; label: string; help: string }[]; categories: { code: string; label: string }[] }>(`/api/training?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]).toString()}`),
  teachLesson: (l: { kind: string; country?: string | null; subject: string; note?: string | null; detail?: Record<string, unknown> }) => req<Lesson>("/api/training", { method: "POST", body: JSON.stringify(l) }),
  setLessonActive: (id: string, active: boolean) => req<{ ok: true }>(`/api/training/${id}`, { method: "PATCH", body: JSON.stringify({ active }) }),
  deleteLesson: (id: string) => req<{ ok: true }>(`/api/training/${id}`, { method: "DELETE" }),
  /** The labelled dataset (JSON Lines) as text, for download. */
  trainingDataset: async (since?: string): Promise<string> => {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch(`${API_URL}/api/training/dataset${since ? `?since=${since}` : ""}`, { headers });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    return res.text();
  },
  getRiskPicture: () => req<RiskPicture>(`/api/live-layers/risk-picture${situationBust ? `?v=${situationBust}` : ""}`),
  /** Admin: any teardrop pin, by the reference it carries (sit:, inc:, db: or stg:). */
  movePin: (ref: string, to: { lat: number; lon: number; label?: string } | { place: string }) =>
    ((situationBust = escalationBust = Date.now()), req<{ ok: boolean }>(`/api/live-layers/pins/${encodeURIComponent(ref)}/location`, { method: "PUT", body: JSON.stringify(to) })),
  editPin: (ref: string, edit: { masterCategory?: string | null; incidentType?: string | null; summary?: string; eventDate?: string }) =>
    ((situationBust = escalationBust = Date.now()), req<{ ok: boolean }>(`/api/live-layers/pins/${encodeURIComponent(ref)}`, { method: "PUT", body: JSON.stringify(edit) })),
  deletePin: (ref: string) => ((situationBust = escalationBust = Date.now()), req<{ ok: boolean }>(`/api/live-layers/pins/${encodeURIComponent(ref)}`, { method: "DELETE" })),
  getControlMaps: () => req<{ layers: ControlLayer[]; areas: ControlArea[] }>("/api/control-maps"),
  /** Starts a country's territorial control map: its factions and, where the platform has one, a state-by-state start. */
  startControlCountry: (code: string) => req<{ seeded: boolean; layers: number; areas: number }>(`/api/control-maps/countries/${code}`, { method: "POST" }),
  addControlLayer: (l: { name: string; color: string; description?: string | null; country?: string | null }) => req<{ layer: ControlLayer }>("/api/control-maps/layers", { method: "POST", body: JSON.stringify(l) }),
  updateControlLayer: (id: string, l: { name?: string; color?: string; description?: string | null; sort?: number; country?: string | null }) => req<{ layer: ControlLayer }>(`/api/control-maps/layers/${id}`, { method: "PATCH", body: JSON.stringify(l) }),
  deleteControlLayer: (id: string) => req<{ ok: boolean }>(`/api/control-maps/layers/${id}`, { method: "DELETE" }),
  addControlArea: (a: ControlAreaInput) => req<{ area: ControlArea }>("/api/control-maps/areas", { method: "POST", body: JSON.stringify(a) }),
  updateControlArea: (id: string, a: Partial<ControlAreaInput>) => req<{ area: ControlArea }>(`/api/control-maps/areas/${id}`, { method: "PATCH", body: JSON.stringify(a) }),
  deleteControlArea: (id: string) => req<{ ok: boolean }>(`/api/control-maps/areas/${id}`, { method: "DELETE" }),
  getControlOverlays: () => req<{ overlays: ControlOverlay[] }>("/api/control-maps/overlays"),
  addControlOverlay: (o: Omit<ControlOverlay, "id" | "updatedAt"> & { image: string }) => req<{ overlay: ControlOverlay }>("/api/control-maps/overlays", { method: "POST", body: JSON.stringify(o) }),
  updateControlOverlay: (id: string, o: Partial<Omit<ControlOverlay, "id" | "updatedAt">>) => req<{ overlay: ControlOverlay }>(`/api/control-maps/overlays/${id}`, { method: "PATCH", body: JSON.stringify(o) }),
  deleteControlOverlay: (id: string) => req<{ ok: boolean }>(`/api/control-maps/overlays/${id}`, { method: "DELETE" }),
  /** A report printed as a real PDF by the server (signed in), as a file to save. */
  reportPdf: async (path: string): Promise<Blob> => {
    const res = await fetch(`${API_URL}${path}`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(j?.error ?? `The PDF returned ${res.status}`);
    }
    return res.blob();
  },
  /** An overlay's image as a local address the map can show (the image needs the sign-in, which an <img> cannot send). */
  controlOverlayImage: async (id: string): Promise<string> => {
    const res = await fetch(`${API_URL}/api/control-maps/overlays/${id}/image`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
    if (!res.ok) throw new Error(`Image returned ${res.status}`);
    return URL.createObjectURL(await res.blob());
  },
  getVehicleRecent: (id: string) => req<{ shown: Vehicle["last"]; points: { at: string; lat: number; lng: number; accuracyM: number | null; speedKmh: number | null }[] }>(`/api/tracking/vehicles/${id}/recent`),
  getVehicleAlerts: () => req<{ alerts: VehicleAlert[] }>("/api/tracking/alerts"),
  ackVehicleAlert: (id: string) => req<{ ok: boolean }>(`/api/tracking/alerts/${id}/ack`, { method: "POST" }),
  updateVehicle: (id: string, v: VehicleRulesUpdate) => req<{ vehicle: Vehicle }>(`/api/tracking/vehicles/${id}`, { method: "PATCH", body: JSON.stringify(v) }),
  newVehicleToken: (id: string) => req<{ token: string }>(`/api/tracking/vehicles/${id}/token`, { method: "POST" }),
  deleteVehicle: (id: string) => req<{ ok: boolean }>(`/api/tracking/vehicles/${id}`, { method: "DELETE" }),
  getTrackingLog: () => req<{ log: { at: string; outcome: string; method: string; contentType: string; userAgent: string; device: string; sample: string }[] }>("/api/tracking/log"),
  getVehicleTrack: (id: string, hours: number) => req<{ vehicle: Vehicle; points: VehiclePoint[] }>(`/api/tracking/vehicles/${id}/track?hours=${hours}`),
  setMapExtras: (extras: MapTilerExtras) => req<MapTilerExtras>("/api/map-settings/provider/extras", { method: "PUT", body: JSON.stringify(extras) }),
  getPushKey: () => req<{ publicKey: string }>("/api/alert-subscriptions/push-key"),
  listAlertSubscriptions: (target: { scope: "escalations" } | { scope: "analyses"; domain: AnalysisDomain } | { scope: "query"; queryId: string } | { scope: "geofence"; fenceId: string }) =>
    req<AlertSubscriptionList>(
      `/api/alert-subscriptions?scope=${target.scope}${target.scope === "query" ? `&query_id=${encodeURIComponent(target.queryId)}` : target.scope === "analyses" ? `&query_id=${target.domain}` : target.scope === "geofence" ? `&query_id=${encodeURIComponent(target.fenceId)}` : ""}`
    ),
  listGeofences: () => req<{ geofences: Geofence[] }>("/api/geofences"),
  listPois: () => req<{ pois: Poi[]; categories: string[]; classes: PoiClasses }>("/api/pois"),
  createPoi: (body: PoiInput) => req<Poi>("/api/pois", { method: "POST", body: JSON.stringify(body) }),
  updatePoi: (id: string, body: Partial<PoiInput>) => req<Poi>(`/api/pois/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deletePoi: (id: string) => req<void>(`/api/pois/${id}`, { method: "DELETE" }),
  draftPoiAnalysis: (id: string, opts: { days: number | null; rings: number[]; sources: string }) =>
    req<PoiAnalysis>(`/api/pois/${id}/analysis/draft?${new URLSearchParams({ ...(opts.days ? { days: String(opts.days) } : {}), rings: opts.rings.join(","), sources: opts.sources })}`, { method: "POST" }),
  savePoiAnalysis: (id: string, a: PoiAnalysis | null) => req<Poi>(`/api/pois/${id}/analysis`, { method: "PUT", body: JSON.stringify(a ?? { clear: true }) }),
  savePoiLayout: (id: string, layout: NonNullable<Poi["layout"]>) => req<{ ok: true }>(`/api/pois/${id}/layout`, { method: "PUT", body: JSON.stringify(layout) }),
  savePoiBranding: (id: string, b: PoiBranding | null) => req<Poi>(`/api/pois/${id}/branding`, { method: "PUT", body: JSON.stringify(b ?? { reset: true }) }),
  setPoiShare: (id: string, body: { on: boolean } & Partial<PoiShare>) => req<Poi>(`/api/pois/${id}/share`, { method: "PUT", body: JSON.stringify(body) }),
  /** A shared point-of-interest dashboard, without signing in. */
  /** days: a number of days, null for all time, or left out for the period the link was saved on. */
  publicPoi: async (token: string, days?: number | null): Promise<PoiIncidents> => {
    const res = await fetch(`${API_URL}/api/public/poi/${token}${days === undefined ? "" : `?days=${days ?? "all"}`}`);
    if (!res.ok) throw new Error(res.status === 404 ? "This link is no longer shared." : "The dashboard could not be loaded.");
    return res.json();
  },
  /** A picture for an image card on a point's dashboard (a data URL, kept under about 2 MB). */
  uploadPoiImage: (id: string, data: string) => req<{ id: string }>(`/api/pois/${id}/images`, { method: "POST", body: JSON.stringify({ data }) }),
  deletePoiImage: (id: string, img: string) => req<void>(`/api/pois/${id}/images/${img}`, { method: "DELETE" }),
  /** The picture as a local address the page can show (it needs the sign-in, which an <img> cannot send). */
  poiImageObjectUrl: async (id: string, img: string): Promise<string> => {
    const res = await fetch(`${API_URL}/api/pois/${id}/images/${img}`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
    if (!res.ok) throw new Error("The picture could not be loaded.");
    return URL.createObjectURL(await res.blob());
  },
  /** Photos, videos and voice notes on an incident or a review row. */
  incidentMedia: (q: { incident?: string; staging?: string; election?: string }) =>
    req<{ media: IncidentMediaItem[]; limits: Record<string, number> }>(`/api/incident-media?${new URLSearchParams(q as Record<string, string>)}`),
  /** Upload one file to an incident (incident id), a review row (staging id) or the incident a manual entry just made (batch id). */
  uploadIncidentMedia: async (q: { incident?: string; staging?: string; batch?: string; election?: string }, file: Blob, name: string): Promise<IncidentMediaItem> => {
    const res = await fetch(`${API_URL}/api/incident-media?${new URLSearchParams({ ...(q as Record<string, string>), name })}`, {
      method: "POST", body: file, headers: { "Content-Type": file.type || "application/octet-stream", ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) },
    });
    const data = (await res.json().catch(() => ({}))) as { media?: IncidentMediaItem; error?: string };
    if (!res.ok || !data.media) throw new Error(data.error || `Upload failed (${res.status})`);
    return data.media;
  },
  deleteIncidentMedia: (id: string) => req<{ ok: true }>(`/api/incident-media/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** A file as a local address the page can play or show (it needs the sign-in, which <img>/<video> cannot send). */
  authedObjectUrl: async (path: string): Promise<string> => {
    const res = await fetch(`${API_URL}${path}`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
    if (!res.ok) throw new Error("The file could not be loaded.");
    return URL.createObjectURL(await res.blob());
  },
  publicPoiImageUrl: (token: string, img: string) => `${API_URL}/api/public/poi/${token}/images/${img}`,
  poiIncidents: (id: string, opts: { days?: number | null; rings?: number[] } = {}) =>
    req<PoiIncidents>(`/api/pois/${id}/incidents?${new URLSearchParams({ ...(opts.days ? { days: String(opts.days) } : {}), ...(opts.rings?.length ? { rings: opts.rings.join(",") } : {}) })}`),
  createGeofence: (f: { name: string; lat: number; lng: number; radius_km: number }) => req<Geofence>("/api/geofences", { method: "POST", body: JSON.stringify(f) }),
  updateGeofence: (id: string, f: Partial<{ name: string; lat: number; lng: number; radius_km: number }>) => req<Geofence>(`/api/geofences/${id}`, { method: "PATCH", body: JSON.stringify(f) }),
  deleteGeofence: (id: string) => req<void>(`/api/geofences/${id}`, { method: "DELETE" }),
  getGeofenceHits: (id: string) => req<{ hits: GeofenceHit[] }>(`/api/geofences/${id}/hits`),
  createAlertSubscription: (body: { scope: "query" | "escalations" | "analyses" | "geofence"; query_id?: string; channel: AlertChannel; destination: string; min_level?: string; frequency_minutes?: number }) =>
    req<AlertSubscription>("/api/alert-subscriptions", { method: "POST", body: JSON.stringify(body) }),
  updateAlertSubscription: (id: string, patch: { destination?: string; min_level?: string; frequency_minutes?: number; enabled?: boolean }) =>
    req<AlertSubscription>(`/api/alert-subscriptions/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteAlertSubscription: (id: string) => req<void>(`/api/alert-subscriptions/${id}`, { method: "DELETE" }),
  testAlertSubscription: (id: string) => req<{ ok: boolean; note: string | null }>(`/api/alert-subscriptions/${id}/test`, { method: "POST" }),
  validateQuery: (boolean_query: string) =>
    req<{ valid: boolean; error: string | null }>("/api/queries/validate", {
      method: "POST",
      body: JSON.stringify({ boolean_query }),
    }),
  previewQuery: (boolean_query: string, live = false) =>
    req<PreviewResult>("/api/queries/preview", {
      method: "POST",
      body: JSON.stringify({ boolean_query, live }),
    }),
  getSummary: (queryId?: string, range?: { from: string; to: string }) => {
    const params = new URLSearchParams();
    if (queryId) params.set("query_id", queryId);
    if (range) {
      params.set("from", range.from);
      params.set("to", range.to);
    }
    const qs = params.toString();
    return req<StatsSummary>(`/api/stats/summary${qs ? `?${qs}` : ""}`);
  },
  getEscalationHistory: (queryId: string) =>
    req<{ window_end: string; escalation_score: number; volume: number }[]>(`/api/stats/escalation/${queryId}`),

  stagingBatches: () => req<StagingBatch[]>("/api/incident-staging/batches"),
  electionTimeline: (country: "KE" | "SS") => req<{ entries: ElectionEntryView[] }>(`/api/election-timeline/${country}`),
  electionReviewList: () => req<{ proposals: ElectionProposalRow[] }>(`/api/election-review`),
  electionReviewDecide: (id: string, body: { status: "approved" | "rejected" | "hidden"; date?: string | null; detail?: string | null }) =>
    req<{ ok: boolean }>(`/api/election-review/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify(body) }),
  stagingTaxonomies: () => req<{ name: string; updated_at: string; updated_by: string | null }[]>(`/api/incident-staging/taxonomies`),
  stagingTaxonomy: (name: string) => req<{ name: string; body: string; updated_at: string }>(`/api/incident-staging/taxonomies/${encodeURIComponent(name)}`),
  stagingSaveTaxonomy: (name: string, body: string) =>
    req<{ ok: boolean; name: string }>(`/api/incident-staging/taxonomies/${encodeURIComponent(name)}`, { method: "PUT", body: JSON.stringify({ body }) }),
  stagingScript: (body: { script: string; apply: boolean; batch_date?: string }) =>
    req<StagingScriptResult>(`/api/incident-staging/script`, { method: "POST", body: JSON.stringify(body) }),
  stagingAiCommand: (body: { prompt: string; row_ids: string[]; taxonomy?: string | null; apply: boolean }) =>
    req<AiCommandResult>(`/api/incident-staging/ai-command`, { method: "POST", body: JSON.stringify(body) }),
  stagingList: (date: string) => req<StagedIncident[]>(`/api/incident-staging?date=${encodeURIComponent(date)}`),
  /** A week's review: every day's batch from `from` to `to`. */
  stagingRange: (from: string, to: string) => req<StagedIncident[]>(`/api/incident-staging?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  reviewQueue: () => req<ReviewQueue>("/api/incident-staging/review/jobs"),
  reviewQueueCountries: (countries: string[], hours: number) => req<{ queued: number; jobs: ReviewJob[] }>("/api/incident-staging/review/jobs", { method: "POST", body: JSON.stringify({ countries, hours }) }),
  reviewCancel: (id: string) => req<{ ok: boolean }>(`/api/incident-staging/review/jobs/${id}/cancel`, { method: "POST" }),
  reviewAdvance: () => req<{ processed: number; job: string | null; stopped: string | null }>("/api/incident-staging/review/advance", { method: "POST" }),
  reviewSaveSettings: (s: { dailyCountries: string[]; dailyReads: number; useTaxonomy?: boolean; taxonomy?: string | null }) =>
    req<{ dailyCountries: string[]; dailyReads: number; useTaxonomy: boolean; taxonomy: string | null }>("/api/incident-staging/review/settings", { method: "PUT", body: JSON.stringify(s) }),
  /** Codes pending review rows in the Afrilens taxonomy, a few per call; call again while `remaining` is above 0. */
  reviewTaxonomyFill: (body: { date?: string; ids?: string[]; overwrite?: boolean }) => req<{ coded: number; remaining: number }>("/api/incident-staging/taxonomy-fill", { method: "POST", body: JSON.stringify(body) }),
  reviewVerify: (ids?: string[]) => req<{ done: number; sources: number; filled: number; remaining: number; stopped: string | null }>("/api/incident-staging/review/verify", { method: "POST", body: JSON.stringify(ids ? { ids } : {}) }),
  reviewTaxonomyRelearn: () => req<{ ok: boolean; learned: boolean; chars: number }>("/api/incident-staging/taxonomy-relearn", { method: "POST", body: "{}" }),
  stagingCollect: (hours = 24) => req<{ staged: number; batchDate: string }>("/api/incident-staging/collect", { method: "POST", body: JSON.stringify({ hours }) }),
  stagingPatch: (id: string, patch: { status?: StagingStatus; row?: Partial<IncidentRow> }) =>
    req<{ ok: boolean }>(`/api/incident-staging/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  stagingSetStatus: (ids: string[], status: StagingStatus) =>
    req<{ ok: boolean }>("/api/incident-staging/set-status", { method: "POST", body: JSON.stringify({ ids, status }) }),
  stagingPush: (date?: string, ids?: string[]) => req<{ pushed: number; batch_id?: string }>("/api/incident-staging/push", { method: "POST", body: JSON.stringify(ids ? { ids } : { date }) }),
  stagingListJob: (jobId: string) => req<StagedIncident[]>(`/api/incident-staging?job=${encodeURIComponent(jobId)}`),

  uploadIncidentsBulk: (rows: IncidentRow[], batchLabel?: string, batchId?: string) =>
    req<{ inserted: number; batch_id: string; batch_label: string | null }>("/api/incidents/bulk", {
      method: "POST",
      body: JSON.stringify({ rows, batch_label: batchLabel, batch_id: batchId }),
    }),
  getIncidents: (
    params: {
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
      /** Codebook filters. */
      sector_code?: string;
      operation_code?: string;
      tactic_code?: string;
      actor_code?: string;
      attribution_confidence?: string;
      from?: string;
      to?: string;
      limit?: number;
      /** 1: rows without the original upload (only its death and injury figures, for the heatmap). */
      lean?: number;
      /** Rows to skip, for reading a large result in pages (getAllIncidents). */
      offset?: number;
      /** Only incidents placed inside this box. */
      min_lat?: number;
      max_lat?: number;
      min_lng?: number;
      max_lng?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]))
    ).toString();
    return req<IncidentItem[]>(`/api/incidents${qs ? `?${qs}` : ""}`);
  },
  /**
   * Every incident matching the filters, read in pages of 5,000 (one answer with tens of thousands of incidents is
   * too big for the server to send). `lean` leaves out each original upload; onPage reports progress.
   */
  getAllIncidents: async (params: Record<string, string | number | undefined> = {}, opts: { lean?: boolean; max?: number; onPage?: (loaded: number) => void } = {}): Promise<IncidentItem[]> => {
    const page = 5000;
    const max = opts.max ?? 250_000;
    const out: IncidentItem[] = [];
    for (let offset = 0; offset < max; offset += page) {
      const rows: IncidentItem[] = await api.getIncidents({ ...params, limit: page, offset, ...(opts.lean ? { lean: 1 } : {}) } as Record<string, string | number>);
      out.push(...rows);
      opts.onPage?.(out.length);
      if (rows.length < page) break;
    }
    return out;
  },
  getIncidentFilters: () => req<IncidentFilters>("/api/incidents/filters"),
  /** Why a search found what it found (same filters as getIncidents). */
  incidentMatchCheck: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]))).toString();
    return req<{ matchingWithoutDates: number; withReadableDate: number; firstDay: string | null; lastDay: string | null; lastUploaded: string | null; inDates: number; inDatesOnMap: number; unreadableExamples: string[] }>(`/api/incidents/match-check${qs ? `?${qs}` : ""}`);
  },
  getIncidentStats: (range: { from?: string; to?: string } & Partial<Record<PivotableField, string>> = {}) => {
    const qs = new URLSearchParams(Object.fromEntries(Object.entries(range).filter(([, v]) => v !== undefined)) as Record<string, string>).toString();
    return req<IncidentStats>(`/api/incidents/stats${qs ? `?${qs}` : ""}`);
  },
  getCrosstab: (
    primary: PivotableField,
    secondary: PivotableField,
    range: { from?: string; to?: string } & Partial<Record<PivotableField, string>> = {}
  ) => {
    const qs = new URLSearchParams({
      primary,
      secondary,
      ...(Object.fromEntries(Object.entries(range).filter(([, v]) => v !== undefined)) as Record<string, string>),
    }).toString();
    return req<CrosstabRow[]>(`/api/incidents/crosstab?${qs}`);
  },
  getBreakdown: (field: PivotableField, range: { from?: string; to?: string } & Partial<Record<PivotableField, string>> = {}) => {
    const qs = new URLSearchParams({
      field,
      ...(Object.fromEntries(Object.entries(range).filter(([, v]) => v !== undefined)) as Record<string, string>),
    }).toString();
    return req<{ value: string; count: number }[]>(`/api/incidents/breakdown?${qs}`);
  },
  getIncidentUploads: () => req<SavedUpload[]>("/api/incidents/uploads"),
  deleteIncident: (id: string) => req<void>(`/api/incidents/${id}`, { method: "DELETE" }),
  deleteIncidentBatch: (batchId: string) => req<void>(`/api/incidents/batch/${batchId}`, { method: "DELETE" }),
  /** The incidents table in compact pages for the spreadsheet grid: columns once, one array per row, no bulky raw upload. */
  getIncidentsGrid: (after = 0, limit = 5000, filters: { country?: string; from?: string; to?: string; located?: string; [field: string]: string | undefined } = {}) =>
    req<{ columns: string[]; rows: (string | number | null)[][]; next: number | null; total: number | null }>(
      `/api/incidents/grid?${new URLSearchParams({ after: String(after), limit: String(limit), ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) } as Record<string, string>)}`,
    ),
  /** One incident with everything stored, for the full edit form. */
  getIncidentFull: (id: string) => req<IncidentItem>(`/api/incidents/one/${encodeURIComponent(id)}`),
  updateIncident: (id: string, data: Partial<IncidentRow>) =>
    req<IncidentItem>(`/api/incidents/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  bulkUpdateIncidents: (updates: ({ id: string } & Partial<IncidentRow>)[]) =>
    req<{ ok: boolean; updated: number }>("/api/incidents/bulk-update", { method: "POST", body: JSON.stringify({ updates }) }),
  bulkDeleteIncidents: (ids: string[]) =>
    req<{ ok: boolean; deleted: number }>("/api/incidents/bulk-delete", { method: "POST", body: JSON.stringify({ ids }) }),

  getMapRoutes: () => req<SavedRoute[]>("/api/map-routes"),
  createMapRoute: (data: Omit<SavedRoute, "id" | "owner_id" | "created_at" | "updated_at" | "visible">) =>
    req<SavedRoute>("/api/map-routes", { method: "POST", body: JSON.stringify(data) }),
  updateMapRoute: (id: string, data: { name?: string; color?: string; visible?: boolean }) =>
    req<SavedRoute>(`/api/map-routes/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteMapRoute: (id: string) => req<void>(`/api/map-routes/${id}`, { method: "DELETE" }),

  getMapShapes: () => req<SavedShape[]>("/api/map-shapes"),
  createMapShape: (data: Omit<SavedShape, "id" | "owner_id" | "created_at" | "updated_at" | "visible">) =>
    req<SavedShape>("/api/map-shapes", { method: "POST", body: JSON.stringify(data) }),
  updateMapShape: (id: string, data: { name?: string; style?: ShapeStyle; geometry?: GeoJSON.Feature | GeoJSON.FeatureCollection; visible?: boolean }) =>
    req<SavedShape>(`/api/map-shapes/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteMapShape: (id: string) => req<void>(`/api/map-shapes/${id}`, { method: "DELETE" }),

  getCustomDashboards: () => req<CustomDashboard[]>("/api/custom-dashboards"),
  getOrCreateAutoDashboard: () => req<CustomDashboard>("/api/custom-dashboards/auto"),
  createCustomDashboard: (name: string, widgets: DashboardWidget[]) =>
    req<CustomDashboard>("/api/custom-dashboards", { method: "POST", body: JSON.stringify({ name, widgets }) }),
  getCustomDashboard: (id: string) => req<CustomDashboard>(`/api/custom-dashboards/${id}`),
  updateCustomDashboard: (
    id: string,
    data: { name?: string; widgets?: DashboardWidget[]; is_public?: boolean; locked?: boolean; date_range_from?: string | null; date_range_to?: string | null; theme?: string | null; country?: string | null }
  ) =>
    req<CustomDashboard>(`/api/custom-dashboards/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  // The any-data engine (backend: routes/analytics.ts). A source is "incidents" or "dataset:<id>".
  getVizFields: (source: string) => req<{ source: string; fields: import("./components/viz/types").VizField[] }>(`/api/analytics/fields?source=${encodeURIComponent(source)}`),
  runVizQuery: (source: string, query: import("./components/viz/types").VizQuery, range?: { from?: string | null; to?: string | null }) =>
    req<import("./components/viz/types").VizResult>("/api/analytics/query", { method: "POST", body: JSON.stringify({ source, query, dateFrom: range?.from ?? null, dateTo: range?.to ?? null }) }),
  /** A shared dashboard's visual: runs the query saved with it, optionally narrowed by the viewer's selections. */
  runPublicViz: (token: string, widgetId: string, filters?: import("./components/viz/types").VizFilter[]) =>
    req<import("./components/viz/types").VizResult>(`/api/public/dashboards-viz/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify({ widgetId, filters }) }),
  deleteCustomDashboard: (id: string) => req<void>(`/api/custom-dashboards/${id}`, { method: "DELETE" }),
  /** A dashboard's saved history: the widgets as they were before each removal, newest first. */
  listDashboardVersions: (id: string) => req<DashboardVersion[]>(`/api/custom-dashboards/${id}/versions`),
  restoreDashboardVersion: (id: string, versionId: string) =>
    req<CustomDashboard>(`/api/custom-dashboards/${id}/versions/${encodeURIComponent(versionId)}/restore`, { method: "POST" }),
  // Public — no auth token needed, works for anyone with the share link.
  getVictimGroups: (filters: { from?: string; to?: string; [field: string]: string | undefined } = {}) =>
    req<VictimGroupRow[]>(`/api/incidents/victim-groups?${new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) as Record<string, string>)}`),
  getMonthlyGroups: (filters: { from?: string; to?: string; [field: string]: string | undefined } = {}) =>
    req<MonthlyGroupRow[]>(`/api/incidents/monthly-groups?${new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) as Record<string, string>)}`),
  getPublicDashboard: (token: string) => req<PublicDashboardData>(`/api/public/dashboards/${token}`),

  // General-purpose datasets — any schema, not tied to incidents at all.
  getDatasets: () => req<Dataset[]>("/api/datasets"),
  getDataset: (id: string) => req<Dataset>(`/api/datasets/${id}`),
  createDataset: (name: string, schema: DatasetColumn[]) =>
    req<Dataset>("/api/datasets", { method: "POST", body: JSON.stringify({ name, schema }) }),
  uploadDatasetRows: (datasetId: string, rows: Record<string, unknown>[]) =>
    req<{ inserted: number }>(`/api/datasets/${datasetId}/rows`, { method: "POST", body: JSON.stringify({ rows }) }),
  getDatasetRows: (datasetId: string, offset = 0, limit = 50) =>
    req<{ rows: { id: string; data: Record<string, unknown>; created_at: string }[]; total: number; offset: number; limit: number }>(
      `/api/datasets/${datasetId}/rows?offset=${offset}&limit=${limit}`
    ),
  addDatasetRow: (datasetId: string, data: Record<string, unknown>) =>
    req<{ id: string; data: Record<string, unknown>; created_at: string }>(`/api/datasets/${datasetId}/rows/manual`, {
      method: "POST",
      body: JSON.stringify({ data }),
    }),
  updateDatasetRow: (datasetId: string, rowId: string, data: Record<string, unknown>) =>
    req<{ id: string; data: Record<string, unknown> }>(`/api/datasets/${datasetId}/rows/${rowId}`, { method: "PATCH", body: JSON.stringify({ data }) }),
  deleteDatasetRow: (datasetId: string, rowId: string) => req<void>(`/api/datasets/${datasetId}/rows/${rowId}`, { method: "DELETE" }),
  deleteDataset: (id: string) => req<void>(`/api/datasets/${id}`, { method: "DELETE" }),
  getDatasetBreakdown: (datasetId: string, field: string) =>
    req<{ value: string; count: number }[]>(`/api/datasets/${datasetId}/breakdown?field=${encodeURIComponent(field)}`),
  getDatasetValueMap: (datasetId: string, location: string, value: string) =>
    req<{ value: string; count: number }[]>(
      `/api/datasets/${datasetId}/value-map?location=${encodeURIComponent(location)}&value=${encodeURIComponent(value)}`
    ),
  getDatasetCrosstab: (datasetId: string, primary: string, secondary: string) =>
    req<CrosstabRow[]>(`/api/datasets/${datasetId}/crosstab?primary=${encodeURIComponent(primary)}&secondary=${encodeURIComponent(secondary)}`),
  getDatasetGeoDrilldown: (datasetId: string, group: string, filterField: string, filterValue: string, value?: string) =>
    req<{ value: string; count: number }[]>(
      `/api/datasets/${datasetId}/geo-drilldown?group=${encodeURIComponent(group)}&filterField=${encodeURIComponent(filterField)}&filterValue=${encodeURIComponent(filterValue)}${value ? `&value=${encodeURIComponent(value)}` : ""}`
    ),
  getDatasetSummary: (datasetId: string) => req<DatasetSummary>(`/api/datasets/${datasetId}/summary`),
  getDatasetDaily: (datasetId: string, field: string) =>
    req<{ date: string; count: number }[]>(`/api/datasets/${datasetId}/daily?field=${encodeURIComponent(field)}`),

  // Live OSINT layers — each backed by a cached, public upstream feed
  // (USGS, NASA EONET, GDELT). Shared GeoJSON shape across all three so the
  // frontend layer renderer/popup is generic.
  getLiveEarthquakes: () => req<LiveLayerCollection>("/api/live-layers/earthquakes"),
  getLiveNaturalEvents: () => req<LiveLayerCollection>("/api/live-layers/natural-events"),
  getLiveConflictEvents: () => req<LiveLayerCollection>("/api/live-layers/conflict-events"),
  getLiveAirTraffic: () => req<LiveLayerCollection>("/api/live-layers/air-traffic"),
  getLiveMalwareInfrastructure: () => req<LiveLayerCollection>("/api/live-layers/malware-infrastructure"),
  getLiveMaritime: () => req<LiveLayerCollection>("/api/live-layers/maritime"),
  getLiveSatellites: () => req<LiveLayerCollection>("/api/live-layers/satellites"),
  getLiveNuclearFacilities: () => req<LiveLayerCollection>("/api/live-layers/nuclear-facilities"),
  // Real, computed sea-lane geometries (searoute-js over a real maritime
  // network graph) — see backend/src/data/maritimeLanes.ts.
  getLiveMaritimeLines: () => req<MaritimeLanes>("/api/live-layers/maritime-lines"),
  // Real OpenStreetMap submarine-cable routes + landing points (Overpass,
  // seamark:type=cable_submarine / telecom=cable_landing_station) — see
  // the backend route's own comment for why this is OSM rather than
  // TeleGeography's submarinecablemap.com data, and what that trades off.
  // v=2: the wider OpenStreetMap query (Nov 2026); a new address skips the day-old cached result.
  getSubmarineCables: () => req<SubmarineCableData>("/api/live-layers/submarine-cables?v=2"),
  // On-chain wallet lookup — BTC/ETH/SOL balance, activity, counterparties
  // and OFAC screening. Not cached client-side; every address is a fresh lookup.
  getCryptoIntel: (address: string, chain?: ChainKind) =>
    req<WalletIntel>(`/api/live-layers/crypto-intel?address=${encodeURIComponent(address)}${chain ? `&chain=${chain}` : ""}`),
  // Public Telegram OSINT channels + wire RSS, merged and risk-scored.
  getOsintAlerts: () => req<OsintFeedPayload>("/api/live-layers/osint-alerts"),
  // Static list of major newsrooms' live YouTube broadcasts.
  getLiveBroadcasts: () => req<LiveBroadcastData>("/api/live-layers/live-broadcasts"),
  getLiveAisVessels: () => req<LiveLayerCollection>("/api/live-layers/ais-vessels"),
  getLiveUcdpConflictEvents: () => req<LiveLayerCollection>("/api/live-layers/ucdp-conflict-events"),
  getLiveFirmsFires: (window: "24h" | "7d" = "24h") => req<LiveLayerCollection & { configured?: boolean }>(`/api/live-layers/firms-fires?window=${window}`),
  /** Per-day fire counts from the stored history (collected every three hours). */
  getIncidentPulses: () => req<{ pulses: IncidentPulse[]; basis: string; fetchedAt: string }>(`/api/live-layers/incident-pulses${escalationBust ? `?v=${escalationBust}` : ""}`),
  getTelegramChannels: () => req<{ channels: TelegramChannelStatus[]; fetchedAt: string }>("/api/live-layers/telegram-channels"),
  /** Admin: move a teardrop pin (a non-armed event), to a point or a named place. */
  moveSituation: (id: string, to: { lat: number; lon: number; label?: string } | { place: string }) =>
    ((situationBust = Date.now()), req<SituationEvent>(`/api/live-layers/situations/${encodeURIComponent(id)}/location`, { method: "PUT", body: JSON.stringify(to) })),
  /** Admin: correct an event's category, subcategory, description or date. */
  editSituation: (id: string, edit: { masterCategory?: string | null; incidentType?: string | null; summary?: string; eventDate?: string }) =>
    ((situationBust = Date.now()), req<SituationEvent>(`/api/live-layers/situations/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(edit) })),
  /** Admin: take an event off the map. */
  removeSituation: (id: string) => ((situationBust = Date.now()), req<{ ok: boolean }>(`/api/live-layers/situations/${encodeURIComponent(id)}`, { method: "DELETE" })),
  getSituationSubcategories: () => req<{ items: { code: string; label: string }[] }>("/api/live-layers/situations-subcategories"),
  getSituationEvents: (days = 7) => req<{ events: SituationEvent[]; days: number; fetchedAt: string }>(`/api/live-layers/situation-events?days=${days}${situationBust ? `&v=${situationBust}` : ""}`),
  getAircraftTrack: (hex: string, hours = 24) => req<AircraftTrack>(`/api/live-layers/aircraft-track/${hex}?hours=${hours}`),
  getWatchZoneOverrides: () => req<{ overrides: WatchZoneOverride[] }>("/api/live-layers/watch-zones/overrides"),
  setWatchZoneOverride: (id: string, o: WatchZoneEdit) =>
    req<{ ok: boolean }>(`/api/live-layers/watch-zones/${id}/override`, { method: "PUT", body: JSON.stringify(o) }),
  /** `v` asks past the five-minute cache (after an edit, so it shows at once). */
  getWatchZones: (v?: number) => req<{ zones: WatchZone[]; basis: string; fetchedAt: string }>(`/api/live-layers/watch-zones${v ? `?v=${v}` : ""}`),
  createWatchZone: (z: { label: string; severity: WatchZone["severity"]; description?: string | null; units: BoundaryUnit[]; unitsGeometry: GeoJSON.MultiPolygon; bounds: NonNullable<WatchZone["bounds"]>; color?: string | null }) =>
    req<{ ok: boolean; id: string }>("/api/live-layers/watch-zones/custom", { method: "POST", body: JSON.stringify(z) }),
  deleteWatchZone: (id: string) => req<{ ok: boolean }>(`/api/live-layers/watch-zones/${id}`, { method: "DELETE" }),
  getBoundaryCatalogue: () => req<{ countries: BoundaryCountry[]; source: string }>("/api/boundaries/catalogue"),
  getBoundaryLayer: (iso: string, level: string) => req<BoundaryLayer>(`/api/boundaries/${iso}/${level}`),
  getCloudflareRadar: () => req<CloudflareRadarData>("/api/live-layers/cloudflare-radar"),
  afrIntelCreateRun: (question: string, material: string, worlds: number, periods: number) => req<AfrIntelRun>("/api/afrintel/runs", { method: "POST", body: JSON.stringify({ question, material, worlds, periods }) }),
  afrIntelListRuns: () => req<{ runs: { id: string; question: string; stage: string; created_at: string; updated_at: string }[] }>("/api/afrintel/runs"),
  afrIntelGetRun: (id: string) => req<AfrIntelRun>(`/api/afrintel/runs/${id}`),
  afrIntelStep: (id: string) => req<AfrIntelRun>(`/api/afrintel/runs/${id}/step`, { method: "POST" }),
  afrIntelInject: (id: string, text: string) => req<AfrIntelRun>(`/api/afrintel/runs/${id}/inject`, { method: "POST", body: JSON.stringify({ text }) }),
  afrIntelAsk: (id: string, target: string, message: string) => req<AfrIntelRun>(`/api/afrintel/runs/${id}/ask`, { method: "POST", body: JSON.stringify({ target, message }) }),
  afrIntelDeleteRun: (id: string) => req<{ ok: boolean }>(`/api/afrintel/runs/${id}`, { method: "DELETE" }),
  notifications: () => req<{ notifications: AppNotification[]; unread: number }>("/api/notifications"),
  notificationsRead: (ids?: string[]) => req<{ ok: boolean }>("/api/notifications/read", { method: "POST", body: JSON.stringify(ids ? { ids } : {}) }),
  notificationDelete: (id: string) => req<void>(`/api/notifications/${id}`, { method: "DELETE" }),
  digests: () => req<{ digests: DigestSummary[]; countries: string[]; following: Record<string, boolean>; available: { code: string; name: string }[] }>("/api/digests"),
  digestCountry: (country: string, on: boolean) => req<{ countries: string[] }>("/api/digests/countries", { method: "POST", body: JSON.stringify({ country, on }) }),
  digest: (id: string) => req<{ digest: DigestSummary; html: string | null; following: boolean; share: string | null; pdf: import("./components/digestPdf").DigestPdfData | null }>(`/api/digests/${id}`),
  shareDigest: (id: string) => req<{ path: string }>(`/api/digests/${id}/share`, { method: "POST" }),
  unshareDigest: (id: string) => req<{ ok: boolean }>(`/api/digests/${id}/share`, { method: "DELETE" }),
  digestFollow: (country: string, following: boolean) => req<{ ok: boolean }>("/api/digests/follow", { method: "POST", body: JSON.stringify({ country, following }) }),
  // Scenario analysis studio (backend routes/scenarioStudio.ts).
  scenarioStudies: () => req<{ studies: ScenarioStudySummary[]; available: { code: string; name: string }[] }>("/api/scenario-studies"),
  scenarioStudy: (id: string) => req<{ study: ScenarioStudySummary; spec: ScenarioSpec; content: ScenarioContent | null; html: string | null; share: string | null }>(`/api/scenario-studies/${id}`),
  scenarioRun: (spec: ScenarioSpec) => req<{ study: { id: string; status: string } }>("/api/scenario-studies/run", { method: "POST", body: JSON.stringify(spec) }),
  scenarioRewrite: (id: string, spec: ScenarioSpec) => req<{ study: { id: string; status: string; error: string | null } }>(`/api/scenario-studies/${id}/rewrite`, { method: "POST", body: JSON.stringify(spec) }),
  scenarioEdit: (id: string, edits: ScenarioEdits) => req<{ ok: boolean; content: ScenarioContent; html: string }>(`/api/scenario-studies/${id}`, { method: "PUT", body: JSON.stringify(edits) }),
  shareScenario: (id: string) => req<{ path: string }>(`/api/scenario-studies/${id}/share`, { method: "POST" }),
  unshareScenario: (id: string) => req<{ ok: boolean }>(`/api/scenario-studies/${id}/share`, { method: "DELETE" }),
  // Weekly and monthly security assessments (backend routes/periodicReports.ts).
  assessments: () => req<{ reports: AssessmentSummary[]; available: { code: string; name: string }[] }>("/api/periodic-reports"),
  assessment: (id: string) => req<{ report: AssessmentSummary; title: string | null; html: string | null; content: AssessmentContent | null; share: string | null }>(`/api/periodic-reports/${id}`),
  assessmentRun: (country: string, kind: "week" | "month", period: "last" | "current" | string = "last") =>
    req<{ report: { id: string; status: string; error: string | null } }>("/api/periodic-reports/run", { method: "POST", body: JSON.stringify({ country, kind, period }) }),
  // The style library (backend routes/houseStyle.ts): the house style the writers learn from the analyst.
  houseStyle: () => req<{ guide: HouseStyleGuide; examples: HouseStyleExample[] }>("/api/house-style"),
  houseStyleAddArticle: (a: { title?: string; text?: string; url?: string }) => req<{ ok: boolean; guide: HouseStyleGuide | null }>("/api/house-style/articles", { method: "POST", body: JSON.stringify(a) }),
  houseStyleDelete: (id: string) => req<{ ok: boolean }>(`/api/house-style/examples/${id}`, { method: "DELETE" }),
  houseStyleSetGuide: (guide: string) => req<{ guide: HouseStyleGuide }>("/api/house-style/guide", { method: "PUT", body: JSON.stringify({ guide }) }),
  houseStyleLearn: () => req<{ guide: HouseStyleGuide }>("/api/house-style/learn", { method: "POST" }),
  // Election analysis (backend routes/electionReports.ts).
  electionLive: (days: number, edit = false) => req<{ from: string; to: string; updatedAt: string | null; incidents: number; html: string; share: string | null }>(`/api/election-reports/live?days=${days}${edit ? "&edit=1" : ""}`),
  electionLiveShare: (days: number) => req<{ path: string }>("/api/election-reports/live/share", { method: "POST", body: JSON.stringify({ days }) }),
  electionLiveUnshare: () => req<{ ok: boolean }>("/api/election-reports/live/share", { method: "DELETE" }),
  electionLiveEdit: (changes: { removed?: string[]; paths?: Record<string, string>; cycles?: Record<string, string> }) => req<{ ok: boolean; removed: number; edited: number }>("/api/election-reports/live/edit", { method: "POST", body: JSON.stringify(changes) }),
  electionAddIncident: (x: { reportId?: string; day: string; category: string; county: string; place?: string; title: string; summary: string; deaths?: number; injured?: number; sourceUrl?: string }) => req<{ ok: boolean; inReport?: boolean; html?: string; incident?: { id: string } }>("/api/election-reports/incidents", { method: "POST", body: JSON.stringify(x) }),
  electionReports: () => req<{ reports: ElectionReportSummary[]; writeups: string }>("/api/election-reports"),
  electionReport: (id: string) => req<{ report: ElectionReportSummary; title: string | null; html: string | null; share: string | null; content?: { riskMatrix?: unknown } | null }>(`/api/election-reports/${id}`),
  electionRiskStep: () =>
    req<{ refresh: { read: number; kept: number; incidentsPlaced: number; remaining: number }; wrote: string | null; status: { from: string; to: string; unread: number; pending: number; months: { month: string; points: number; incidents: number; developments: number; read: boolean; stale: boolean }[] } }>("/api/election-reports/risk/step", { method: "POST" }),
  electionAddSection: (id: string, body: { prompt: string; mode: "analysis" | "infographic" | "both" }) => req<{ ok: boolean; section: string }>(`/api/election-reports/${id}/sections`, { method: "POST", body: JSON.stringify(body) }),
  electionRiskMatrix: (id: string) => req<{ ok: boolean; points: number }>(`/api/election-reports/${id}/risk-matrix`, { method: "POST" }),
  electionForEditing: (id: string) => req<{ editHtml: string | null }>(`/api/election-reports/${id}?edit=1`),
  electionRun: (body: { days: number; writeups: string; from?: string; to?: string }) => req<{ report: { id: string; status: string } }>("/api/election-reports/run", { method: "POST", body: JSON.stringify(body) }),
  electionEdit: (id: string, edits: AssessmentPageEdits) => req<{ ok: boolean; html: string }>(`/api/election-reports/${id}`, { method: "PUT", body: JSON.stringify(edits) }),
  shareElection: (id: string) => req<{ path: string }>(`/api/election-reports/${id}/share`, { method: "POST" }),
  unshareElection: (id: string) => req<{ ok: boolean }>(`/api/election-reports/${id}/share`, { method: "DELETE" }),
  /** The copy of the report drawn for editing on the page itself (admins). */
  assessmentForEditing: (id: string) => req<{ editHtml: string | null }>(`/api/periodic-reports/${id}?edit=1`),
  assessmentAddSection: (id: string, body: { prompt: string; mode: "analysis" | "infographic" | "both" }) => req<{ ok: boolean; section: string }>(`/api/periodic-reports/${id}/sections`, { method: "POST", body: JSON.stringify(body) }),
  assessmentEdit: (id: string, edits: AssessmentEdits | AssessmentPageEdits) => req<{ ok: boolean; content: AssessmentContent; html: string }>(`/api/periodic-reports/${id}`, { method: "PUT", body: JSON.stringify(edits) }),
  shareAssessment: (id: string) => req<{ path: string }>(`/api/periodic-reports/${id}/share`, { method: "POST" }),
  unshareAssessment: (id: string) => req<{ ok: boolean }>(`/api/periodic-reports/${id}/share`, { method: "DELETE" }),
  digestRun: (country: string, day?: "today" | "yesterday" | string) => req<{ digest: { id: string; status: string; error: string | null } }>("/api/digests/run", { method: "POST", body: JSON.stringify({ country, day }) }),
  afrIntelTasks: () => req<{ tasks: AfrTask[] }>("/api/afrintel/tasks"),
  afrIntelTask: (id: string) => req<AfrTask>(`/api/afrintel/tasks/${id}`),
  afrIntelRunTask: (id: string) => req<AfrTask>(`/api/afrintel/tasks/${id}/run`, { method: "POST" }),
  afrIntelDeleteTask: (id: string) => req<void>(`/api/afrintel/tasks/${id}`, { method: "DELETE" }),
  /** The task's map as SVG text. */
  /** A map's public link: whether it has one, make one, stop it. */
  afrIntelMapShare: (id: string) => req<{ token: string | null; sharedAt: string | null }>(`/api/afrintel/tasks/${id}/share`),
  shareAfrIntelMap: (id: string) => req<{ token: string; sharedAt: string }>(`/api/afrintel/tasks/${id}/share`, { method: "POST" }),
  unshareAfrIntelMap: (id: string) => req<{ ok: boolean }>(`/api/afrintel/tasks/${id}/share`, { method: "DELETE" }),
  /** A shared map, opened from its link without signing in. */
  sharedAfrIntelMap: async (token: string): Promise<{ title: string; subtitle: string; svg: string; sharedAt: string }> => {
    const res = await fetch(`${API_URL}/api/public/afrintel-maps/${encodeURIComponent(token)}`);
    if (!res.ok) throw new Error("This link is not active.");
    return res.json();
  },
  /** The map as AfrIntel made it, before any edits. */
  afrIntelTaskSvgOriginal: async (id: string): Promise<string> => {
    const res = await fetch(`${API_URL}/api/afrintel/tasks/${id}/map.svg?original=1`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
    if (!res.ok) throw new Error("The map could not be loaded.");
    return res.text();
  },
  /** Saves the map as edited in the viewer; null goes back to the original. */
  saveAfrIntelMap: async (id: string, svg: string | null): Promise<void> => {
    const res = await fetch(`${API_URL}/api/afrintel/tasks/${id}/map.svg`, {
      method: svg === null ? "DELETE" : "PUT",
      headers: { ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}), "Content-Type": "image/svg+xml" },
      body: svg ?? undefined,
    });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "The map could not be saved.");
  },
  afrIntelTaskSvg: async (id: string): Promise<string> => {
    const res = await fetch(`${API_URL}/api/afrintel/tasks/${id}/map.svg`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
    if (!res.ok) throw new Error("The map could not be loaded.");
    return res.text();
  },
  /** A presentation task's deck data (lib/afrIntelDeck.ts): the slides are laid out in the page. */
  afrIntelTaskDeck: (id: string) => req<import("./deck/types").DeckData>(`/api/afrintel/tasks/${id}/deck.json`),
  afrIntelGetBrand: () => req<{ brand: import("./deck/types").Brand | null }>("/api/afrintel/brand"),
  afrIntelSaveBrand: (brand: import("./deck/types").Brand) => req<{ brand: import("./deck/types").Brand }>("/api/afrintel/brand", { method: "PUT", body: JSON.stringify(brand) }),
  /** An analysis task's report page as HTML text. */
  afrIntelTaskReport: async (id: string): Promise<string> => {
    const res = await fetch(`${API_URL}/api/afrintel/tasks/${id}/report.html`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
    if (!res.ok) throw new Error("The report could not be loaded.");
    return res.text();
  },
  afrIntelAssist: (message: string, layers: { key: string; label: string; group: string }[], view: { lat: number; lng: number; zoom: number } | null) =>
    req<{ reply: string; actions: AfrIntelAssistAction[] }>("/api/afrintel/assist", { method: "POST", body: JSON.stringify({ message, layers, view }) }),
  getStrategicAnalyses: (domain: AnalysisDomain, days = 365, all = false) => req<StrategicAnalysesData>(`/api/live-layers/strategic-analyses?domain=${domain}&days=${days}${all ? "&all=1" : ""}`),
  refreshStrategicAnalyses: () => req<{ ran: boolean; added: number; sources: number }>("/api/live-layers/strategic-analyses/refresh", { method: "POST" }),
  getGpsInterference: () => req<GpsInterference>("/api/live-layers/gps-interference"),
  getConnectivity: () => req<ConnectivityResult>("/api/live-layers/connectivity"),
  getFireHistoryDays: (days = 30) => req<FireHistoryDays>(`/api/live-layers/fire-history/days?days=${days}`),
  /** Fires over a span of days, one point per ~5 km cell with its count. */
  getFireHistoryRange: (from: string, to: string) => req<LiveLayerCollection & { configured?: boolean }>(`/api/live-layers/fire-history/range?from=${from}&to=${to}`),
  /** Every stored fire detection for one UTC day (YYYY-MM-DD). */
  getFireHistoryDay: (date: string) => req<LiveLayerCollection & { configured?: boolean }>(`/api/live-layers/fire-history/day?date=${encodeURIComponent(date)}`),
  getLiveGlobalIncidents: () => req<LiveLayerCollection>("/api/live-layers/global-incidents"),
  // Flagged escalation incidents — one point per incident, located from the
  // reporting, each carrying its criteria, indicators (with quotes) and
  // sources in `properties.incident` (see backend's escalationIncidents.ts).
  getConflictEscalation: () => req<LiveLayerCollection>(`/api/live-layers/conflict-escalation${escalationBust ? `?v=${escalationBust}` : ""}`),
  /** Admin: move a mislocated escalation incident, to a point or a named place ("Mandera", "3.94, 41.86"). */
  relocateIncident: (id: string, to: { lat: number; lon: number; label?: string } | { place: string }) => {
    escalationBust = Date.now();
    return req<EscalationIncident & { active: boolean }>(`/api/live-layers/conflict-escalation/incidents/${encodeURIComponent(id)}/location`, { method: "PUT", body: JSON.stringify(to) });
  },
  /** Admin: keep an incident on the map for `days` more days (0: let it expire), or bring back an expired one. */
  keepIncident: (id: string, days: number) => {
    escalationBust = Date.now();
    return req<EscalationIncident>(`/api/live-layers/conflict-escalation/incidents/${encodeURIComponent(id)}/keep`, { method: "POST", body: JSON.stringify({ days }) });
  },
  searchIncidents: (q: string) => req<{ incidents: (EscalationIncident & { status: string; alertOpen: boolean })[] }>(`/api/live-layers/conflict-escalation/search?q=${encodeURIComponent(q)}`),
  expiredIncidents: () => req<{ incidents: (EscalationIncident & { removed?: boolean })[] }>("/api/live-layers/conflict-escalation/expired"),
  /** Admin: what became of an area's reporting (an area such as "tigray", or comma-separated place names). */
  escalationCoverage: (q: string, hours: number) => req<EscalationCoverage>(`/api/live-layers/conflict-escalation/coverage?q=${encodeURIComponent(q)}&hours=${hours}`),
  resetIncidentLocation: (id: string) => {
    escalationBust = Date.now();
    return req<{ ok: boolean }>(`/api/live-layers/conflict-escalation/incidents/${encodeURIComponent(id)}/location`, { method: "DELETE" });
  },
  /** Every located escalation incident since a date, active or not (incident circles, timeline). */
  getIncidentHistory: (since = "2025-01-01") => req<{ items: IncidentHistoryPoint[]; since: string; fetchedAt: string }>(`/api/live-layers/conflict-escalation/history?since=${since}`),
  getCountryStatus: () => req<{ countries: CountryStatusRow[]; basis: string; fetchedAt: string }>("/api/live-layers/country-status"),
  /** Admin: a country's status, trend (null: from the data) and note; fields left out keep their value. */
  putCountryStatus: (code: string, r: { status?: CountryStatus | null; trend?: CountryTrend | null; note?: string | null }) =>
    req<{ ok: boolean }>(`/api/live-layers/country-status/${code}`, { method: "PUT", body: JSON.stringify(r) }),
  getScenarios: () => req<{ scenarios: Scenario[] }>("/api/live-layers/scenarios"),
  createScenario: (s: ScenarioInput) => req<{ scenario: Scenario }>("/api/live-layers/scenarios", { method: "POST", body: JSON.stringify(s) }),
  updateScenario: (id: string, s: ScenarioInput) => req<{ ok: boolean }>(`/api/live-layers/scenarios/${id}`, { method: "PUT", body: JSON.stringify(s) }),
  deleteScenario: (id: string) => req<{ ok: boolean }>(`/api/live-layers/scenarios/${id}`, { method: "DELETE" }),
  getCountrySpotlight: (code: string) => req<CountrySpotlightPage>(`/api/live-layers/country-spotlight/${code}`),
  getCountrySpotlights: () => req<{ spotlights: { code: string; headline: string; status: CountryStatus; generatedAt: string }[] }>("/api/live-layers/country-spotlights"),
  /** Admin: write a new spotlight edition now. */
  regenerateSpotlight: (code: string) => req<{ ok: boolean }>(`/api/live-layers/country-spotlight/${code}/regenerate`, { method: "POST" }),
  getCountryDetail: (code: string) => req<CountryDetail>(`/api/live-layers/country-status/${code}`),
  /** Admin: write the country's assessment now. */
  assessCountry: (code: string) => req<{ ok: boolean }>(`/api/live-layers/country-status/${code}/assess`, { method: "POST" }),
  resetCountryStatus: (code: string) => req<{ ok: boolean }>(`/api/live-layers/country-status/${code}`, { method: "DELETE" }),
  getConflictEscalationEvidence: (countryCode: string) =>
    req<{ countryCode: string; items: EscalationEvidenceItem[]; fetchedAt: string }>(
      `/api/live-layers/conflict-escalation/${encodeURIComponent(countryCode)}/evidence`
    ),
  // What the escalation pipeline decided about each article it read, and
  // why — the answer to "why is / isn't this flagged".
  getEscalationAudit: (params: { country?: string; q?: string; status?: string; limit?: number } = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])).toString();
    return req<{ items: EscalationAuditEntry[]; fetchedAt: string }>(`/api/live-layers/conflict-escalation/audit${qs ? `?${qs}` : ""}`);
  },
  // Pipeline health: which model is coding, what the last tick did, and
  // what was read / rejected (and why) in the last 24 hours.
  getAiSettings: () => req<AiSettingsView>("/api/ai-settings"),
  /** Runs one escalation reading round now and returns its summary. */
  collectNow: () =>
    req<{ ran: boolean; note: string | null; claude: ClaudeUsage; run: { at: string; coded: number; rejected: number; unreadable: number; errors: number; reports: number; headlineSkipped?: number; byCountry?: Record<string, { waiting: number; skipped: number; read: number }>; candidates: number; fresh: number; provider: string; coderModel: string; aiBudgetReached: boolean; lastModelError: string | null } | null }>(
      "/api/ai-settings/collect-now",
      { method: "POST" }
    ),
  setAiSettings: (e: AiSettingsEdit) => req<AiSettingsView>("/api/ai-settings", { method: "PUT", body: JSON.stringify(e) }),
  getEscalationStatus: () => req<EscalationPipelineStatus>("/api/live-layers/conflict-escalation/status"),
  // Approximate circles around flagged incidents that include a territorial
  // change, siege or blockade — see TerritoryChangeFeature's own doc comment
  // for the caveat (not a verified control boundary).
  getTerritoryChanges: () => req<TerritoryChangeCollection>("/api/live-layers/territory-changes"),
  // Real ThreatFox IOC data geolocated via GeoLite2 — returns a real 502
  // ("Upstream feed unavailable") until the backend's abuse.ch Auth-Key
  // and MaxMind license key are set as Worker secrets (see liveLayers.ts).
  getLiveMalware: () => req<LiveLayerCollection>("/api/live-layers/live-malware"),
  getLiveIss: () => req<IssPosition>("/api/live-layers/iss"),
  getLiveNews: () => req<NewsFeed>("/api/live-layers/news"),
  getLiveRoute: (from: [number, number], to: [number, number], mode: RouteProfile) =>
    req<RouteResult>(
      `/api/live-layers/route?from=${from[0]},${from[1]}&to=${to[0]},${to[1]}&mode=${mode}`
    ),
  /** A road route through several [lat, lng] points (the incident map's road routes). */
  getRoadRoute: (points: [number, number][], mode: RouteProfile = "driving") =>
    req<RouteResult>(`/api/live-layers/route?points=${points.map(([lat, lng]) => `${lat},${lng}`).join(";")}&mode=${mode}`),

  // Global-status HUD feeds — not map layers, see globalStatus.ts for the
  // real sources behind each and why the reference platform's own Markets/Country-Risk
  // numbers were rebuilt rather than copied.
  getSpaceWeather: () => req<SpaceWeather>("/api/global-status/space-weather"),
  getCyberThreats: () => req<CyberThreats>("/api/global-status/cyber-threats"),
  dismissIncident: (id: string) => req<{ ok: boolean }>(`/api/live-layers/conflict-escalation/incidents/${encodeURIComponent(id)}/dismiss`, { method: "POST" }),
  getIncident: (id: string) => req<EscalationIncident>(`/api/live-layers/conflict-escalation/incidents/${encodeURIComponent(id)}`),
  getIncidentMap: (id: string) => req<{ svg: string; caption: string; province: string | null }>(`/api/live-layers/conflict-escalation/incidents/${encodeURIComponent(id)}/map`),
  getConflictZones: () => req<ConflictZones>(`/api/live-layers/conflict-zones${escalationBust ? `?v=${escalationBust}` : ""}`),
  getActiveConflicts: () => req<ActiveConflicts>("/api/live-layers/active-conflicts"),
  getMarketsBoard: () => req<MarketsBoard>("/api/global-status/markets-board"),
  getMarkets: () => req<MarketsStatus>("/api/global-status/markets"),
  getActivityIndex: () => req<ActivityIndex>("/api/global-status/activity-index"),
  getEconomicIndicators: () => req<EconomicIndicators>("/api/global-status/economic-indicators"),
  getSocialListening: (query: string) => req<SocialListeningResult>(`/api/social-listening?q=${encodeURIComponent(query)}`),

  // Saved/named Social Listening searches — the "dashboard for listening"
  // and the left-rail toggleable listening queries are both built on these.
  getListeningQueries: () => req<SavedListeningQuery[]>("/api/listening-queries"),
  createListeningQuery: (data: { name: string; query: string; pinned?: boolean }) =>
    req<SavedListeningQuery>("/api/listening-queries", { method: "POST", body: JSON.stringify(data) }),
  updateListeningQuery: (id: string, data: Partial<{ name: string; query: string; pinned: boolean }>) =>
    req<SavedListeningQuery>(`/api/listening-queries/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteListeningQuery: (id: string) => req<{ ok: boolean }>(`/api/listening-queries/${id}`, { method: "DELETE" }),
};

/** The election watches. Each country has its own router; the calls are the same. */
export type WatchKey = "ke" | "ss";
export const watchApi = (k: WatchKey) => {
  const base = `/api/election-watch/${k}`;
  return {
    dashboard: (days: number) => req<EwDashboard>(`${base}/dashboard?days=${days}`),
    items: (p: { category?: string; county?: string; days?: number; status?: string; limit?: number }) => {
      const q = new URLSearchParams();
      if (p.category) q.set("category", p.category);
      if (p.county) q.set("county", p.county);
      if (p.days) q.set("days", String(p.days));
      if (p.status) q.set("status", p.status);
      if (p.limit) q.set("limit", String(p.limit));
      return req<EwItem[]>(`${base}/items?${q}`);
    },
    coverage: () => req<{ id: string; title: string; url: string; domain: string | null; published_at: string }[]>(`${base}/coverage`),
    content: () => req<EwContent>(`${base}/content`),
    saveContent: (kind: string, id: string, data: unknown) => req<{ ok: boolean }>(`${base}/content/${kind}/${id}`, { method: "PUT", body: JSON.stringify(data) }),
    removeContent: (kind: string, id: string) => req<{ ok: boolean }>(`${base}/content/${kind}/${id}`, { method: "DELETE" }),
    proposals: () => req<EwProposal[]>(`${base}/proposals`),
    approveProposal: (id: string, data: { candidate: string; ticket: string | null; role: "head" | "deputy" | "backer"; date: string; note: string; source: string }) =>
      req<{ ok: boolean }>(`${base}/proposals/${id}/approve`, { method: "POST", body: JSON.stringify(data) }),
    rejectProposal: (id: string) => req<{ ok: boolean }>(`${base}/proposals/${id}/reject`, { method: "POST" }),
    leads: () => req<EwLead[]>(`${base}/leads`),
    setLead: (id: string, status: "pending" | "done" | "dismissed") => req<{ ok: boolean }>(`${base}/leads/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    patchItem: (id: string, data: { status?: "auto" | "verified" | "rejected"; category?: EwCategory; county_code?: string | null; fatalities?: number | null }) => req<{ ok: boolean }>(`${base}/items/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    addItem: (data: { title: string; url: string; category: EwCategory; county_code?: string | null; published_at: string; fatalities?: number | null }) => req<{ id: string }>(`${base}/items`, { method: "POST", body: JSON.stringify(data) }),
    /** The shared arrangement of the live widgets, or null until an admin arranges them. */
    layout: () => req<{ layout: { i: string; x: number; y: number; w: number; h: number }[] | null; hidden: string[] }>(`${base}/layout`),
    /** Sections hidden from the live view for everyone who can see this watch. */
    saveHidden: (hidden: string[]) => req<{ hidden: string[] }>(`${base}/hidden`, { method: "PUT", body: JSON.stringify({ hidden }) }),
    saveLayout: (items: { i: string; x: number; y: number; w: number; h: number }[]) => req<{ layout: unknown }>(`${base}/layout`, { method: "PUT", body: JSON.stringify({ items }) }),
    collect: (hours?: number) => req<{ scanned: number; inserted: number; leads: number }>(`${base}/collect`, { method: "POST", body: JSON.stringify({ hours }) }),
    /** Reads GDELT's news archive for the watch, for the last `months` months, in two-week slices. Resumes where it stopped. */
    backfill: (months?: number) =>
      req<{ status: "running" | "rate_limited" | "done"; slicesDone: number; slicesTotal: number; scanned: number; inserted: number; capped: number; from: number; cursor: number; months: number; retryAt?: number }>(
        `${base}/backfill`,
        { method: "POST", body: JSON.stringify({ months }) }
      ),
    csvUrl: (days: number) => `${API_URL}${base}/items.csv?days=${days}`,
  };
};


/* ── monthly reports ──────────────────────────────────────── */

export interface RptPeriod {
  period: string;
  reports: number;
  events: number;
  verified: number;
  fatalities: number;
  byCategory: Record<string, number>;
  byPlace: Record<string, number>;
}
export type RptTheme = "lens" | "dusk" | "sand";
export interface RptStyle {
  font?: "serif" | "sans" | "mono";
  size?: "s" | "m" | "l" | "xl";
  align?: "left" | "center" | "right" | "justify";
}
export interface RptSection {
  id: string;
  kind: "narrative" | "figures" | "map" | "trend" | "categories";
  title: string;
  style?: RptStyle;
  hidden?: boolean;
  body?: string;
  carried?: boolean;
}
export interface RptReport {
  country: string;
  period: string;
  title: string;
  theme: RptTheme;
  status: "draft" | "published";
  sections: RptSection[];
  snapshot: RptPeriod | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  updated_by: string | null;
}
export interface RptListItem {
  period: string;
  title: string;
  status: "draft" | "published";
  updated_at: string;
  published_at: string | null;
}

/** A report opened from a share link: the published pages, read-only. */
export interface SharedReportPayload {
  country: WatchKey;
  section_id: string | null;
  report: RptReport;
  series: { periods: RptPeriod[] };
  title: string;
}

/** Public, no sign-in: the report behind a share link. */
export interface AssessmentSummary {
  id: string;
  country_code: string;
  kind: "week" | "month";
  period_from: string;
  period_to: string;
  status: string;
  error: string | null;
  written_at: string | null;
  edited_at: string | null;
}
export type AssessmentConfidence = "High" | "Moderate" | "Low";
export type AssessmentLevel = "Critical" | "High" | "Elevated" | "Moderate" | "Low";
/** The written parts of an assessment (the figures, maps and incidents are not edited). */
/** What the analyst typed, changed and moved on the report page itself. */
export interface AssessmentPageEdits {
  paths: Record<string, string>;
  /** Incidents removed on the page (election analysis). */
  removed?: string[];
  cycles: Record<string, string>;
  order: { sec?: string[]; art?: string[]; reg?: string[] };
  /** Articles deleted on the page, by id. */
  dropped?: string[];
  /** Sections deleted on the page (the full list), by key. */
  hidden?: string[];
  /** Where each figure sits in its text and how wide it is, by figure id. */
  figs?: Record<string, { place: string; width: number }>;
}
export interface AssessmentEdits {
  title?: string;
  bluf?: string;
  keyJudgements?: { text: string; confidence: AssessmentConfidence }[];
  articles?: { id: string; kicker: string; title: string; highlights?: string[]; paragraphs: string[]; reflections: string[]; confidence: AssessmentConfidence }[];
  regions?: { name: string; headline: string; note: string; outlook: string; level?: AssessmentLevel }[];
  outlook?: string;
  indicators?: string[];
  overall?: AssessmentLevel;
  summary?: { text: string; target: string }[];
  executiveSummary?: string[];
  overview?: string[];
  neighbours?: { title: string; paragraphs: string[]; reflections: string[] } | null;
  domains?: { domain: string; level: "Severe" | "Significant" | "Moderate" | "Negligible"; trend: "up" | "steady" | "down"; note: string }[];
  calendar?: { date: string; event: string; note: string; alert: "Low" | "Moderate" | "High" | "Extreme" }[];
}
export interface AssessmentContent extends Required<Omit<AssessmentEdits, "regions" | "summary" | "executiveSummary" | "overview" | "neighbours" | "domains" | "calendar">>, Pick<AssessmentEdits, "summary" | "executiveSummary" | "overview" | "neighbours" | "domains" | "calendar"> {
  kind: "week" | "month";
  country: string;
  countryName: string;
  from: string;
  to: string;
  regions: { name: string; headline: string; note: string; outlook: string; level: AssessmentLevel; cur: number; prev: number }[];
  writtenBy: "model" | "figures";
  edited?: { by: string; at: string } | null;
}
export interface ScenarioStudySummary {
  id: string;
  country_code: string;
  title: string | null;
  status: string;
  error: string | null;
  created_at: string;
  written_at: string | null;
  edited_at: string | null;
}
export type ScenarioType = "event" | "operational" | "behavioural" | "stress" | "backcasting";
export type ScenarioViewpoint = "trajectory" | "cyclic" | "step-change" | "shift";
export interface ScenarioSpec {
  country: string;
  question: string;
  scope?: string;
  horizonMonths: number;
  type: ScenarioType;
  viewpoint: ScenarioViewpoint;
  purposes: string[];
  audience?: string;
  organisation?: string;
  notes?: string;
}
type Tri = { min: number; likely: number; max: number };
export interface ScenarioStoryline {
  id: string;
  name: string;
  kind: string;
  plausibility: "High" | "Moderate" | "Low";
  likelihood: number;
  narrative: string;
  assumptions: string[];
  model: { eventsPerMonth: Tri; disruptionDaysPerEvent: Tri; deathsPerEvent: Tri };
}
export interface ScenarioContent {
  title: string;
  bottomLine: string;
  countryName: string;
  storylines: ScenarioStoryline[];
  actions: { action: string; owner: string; priority: "Immediate" | "Short term" | "Medium term"; trigger: string }[];
  review: { next: string; triggers: string[]; additionalScenarios: string[] };
}
export interface ScenarioEdits {
  title?: string;
  bottomLine?: string;
  storylines?: { id: string; name: string; narrative: string; plausibility: "High" | "Moderate" | "Low"; likelihood: number; assumptions: string[]; model?: ScenarioStoryline["model"] }[];
  actions?: ScenarioContent["actions"];
  review?: ScenarioContent["review"];
}
/** A scenario study opened from its published link (/shared-scenarios/<token>). */
export const publicScenarioApi = {
  get: (token: string) => req<{ title: string; html: string | null }>(`/api/public/scenario-studies/${token}`),
};

/** A weekly or monthly assessment opened from its published link (/shared-assessment/<token>). */
/** The live election-violence dashboard opened from its published link (/shared-election-live/<token>). */
export const publicElectionLiveApi = {
  get: (token: string) => req<{ title: string; from: string; to: string; html: string | null }>(`/api/public/election-reports/live/${token}`),
};
/** An election analysis opened from its published link (/shared-election/<token>). */
export const publicElectionApi = {
  get: (token: string) => req<{ title: string; from: string; to: string; html: string | null }>(`/api/public/election-reports/${token}`),
};
export const publicAssessmentApi = {
  get: (token: string) => req<{ title: string; from: string; to: string; html: string | null }>(`/api/public/periodic-reports/${token}`),
};

/** A daily digest opened from its published link (/shared-digest/<token>). */
export const publicDigestApi = {
  get: (token: string) => req<{ title: string; day: string; html: string | null; pdf: import("./components/digestPdf").DigestPdfData | null }>(`/api/public/digests/${token}`),
};

export const publicReportApi = {
  get: (token: string) => req<SharedReportPayload>(`/api/public/reports/${token}`),
};

export const reportApi = (k: WatchKey) => {
  const base = `/api/reports/${k}`;
  const send = (path: string, method: string, body?: unknown) => req<{ ok: boolean; error?: string }>(`${base}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return {
    /** Shows or hides sections from readers. Works on published reports too; text and figures are not changed. */
    visibility: (period: string, hidden: Record<string, boolean>) => req<{ ok: boolean }>(`${base}/${period}/visibility`, { method: "PUT", body: JSON.stringify({ hidden }) }),
    share: (period: string, sectionId?: string) => req<{ token: string; path: string; section_id: string | null }>(`${base}/${period}/share`, { method: "POST", body: JSON.stringify({ section_id: sectionId ?? null }) }),
    series: () => req<{ updated_at: string; periods: RptPeriod[] }>(`${base}/series`),
    list: () => req<RptListItem[]>(`${base}/`),
    get: (period: string) => req<{ report: RptReport | null; title: string; can_edit?: boolean }>(`${base}/${period}`),
    start: (period: string) => send(`/${period}/start`, "POST"),
    save: (period: string, data: { title: string; theme: RptTheme; sections: RptSection[] }) => send(`/${period}`, "PUT", data),
    publish: (period: string) => send(`/${period}/publish`, "POST"),
    reopen: (period: string) => send(`/${period}/reopen`, "POST"),
  };
};

export function connectLiveFeed(onMessage: (type: string, payload: unknown) => void): () => void {
  let ws: WebSocket | null = null;
  let closedByUser = false;
  let retryDelay = 1000;

  function connect() {
    if (!authToken) return; // not logged in yet; App re-invokes once it is
    ws = new WebSocket(`${WS_URL}/ws?token=${encodeURIComponent(authToken)}`);
    ws.onmessage = (evt) => {
      try {
        const { type, payload } = JSON.parse(evt.data);
        onMessage(type, payload);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = () => {
      if (closedByUser) return;
      setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * 1.5, 15000);
    };
    ws.onopen = () => {
      retryDelay = 1000;
    };
  }

  connect();

  return () => {
    closedByUser = true;
    ws?.close();
  };
}

/** Published visuals: one visual (a timeline, chart or widget) with its own link. */
export const visualsApi = {
  publish: (body: { title: string; kicker: string; kind: "html" | "gif"; content: string; width: number; height: number }) =>
    req<{ token: string; path: string }>("/api/visuals", { method: "POST", body: JSON.stringify(body) }),
  list: () => req<{ visuals: { token: string; title: string; kicker: string; kind: string; created_at: string; path: string }[] }>("/api/visuals"),
  revoke: (token: string) => req<{ ok: boolean }>(`/api/visuals/${token}`, { method: "DELETE" }),
  /** Public: one visual behind its link. `content` is a page (html) or a GIF data URL. */
  get: (token: string) =>
    req<{ title: string; kicker: string; kind: "html" | "gif"; width: number; height: number; created_at: string; content: string }>(`/api/public/visuals/${token}`),
};

export interface DashboardVersion {
  id: string;
  saved_at: string;
  saved_by: string | null;
  reason: string | null;
  widget_count: number;
}

/** An approved, dated event added to an election timeline by review. */
export interface ElectionEntryView {
  id: string;
  countryCode: string;
  kind: string;
  title: string;
  date: string;
  detail: string | null;
  sourceUrl: string;
  sourceDomain: string | null;
}

/** A detected headline awaiting review (or already reviewed). */
export interface ElectionProposalRow {
  id: string;
  country_code: string;
  kind: string;
  title: string;
  source_url: string;
  source_domain: string | null;
  published_at: string | null;
  status: "proposed" | "approved" | "rejected" | "hidden";
  date: string | null;
  detail: string | null;
  reviewed_at: string | null;
}

/** The outcome of a review script run, or of a preview of one. */
export interface StagingScriptResult {
  ok: boolean;
  applied: boolean;
  rows_seen: number;
  rows_changed: number;
  log: { level: "info" | "warn" | "error"; text: string; row?: string }[];
  changes: { id: string; batch_date: string; status_from: string; status_to: string; changed_fields: string[]; row: Record<string, unknown>; source_url: string | null }[];
  error?: { line: number; message: string };
}

/** The admin's own MapTiler content: a custom map style (the Lens basemap) and uploaded datasets (map layers). */
export interface MapTilerExtras {
  customStyle: { id: string; label: string } | null;
  datasets: { id: string; label: string; color: string }[];
}

/** A tracked vehicle and its latest position (backend routes/tracking.ts). */
export interface Vehicle {
  id: string;
  name: string;
  color: string;
  speedLimitKmh: number | null;
  /** Safe zone: an alert when the vehicle leaves it (and a note when it is back). */
  zone: { lat: number; lng: number; radiusM: number } | null;
  /** Quiet hours (Nairobi time): an alert when the vehicle moves in them. */
  quietHours: { from: number; to: number } | null;
  /** An alert when nothing is heard from the vehicle for this many minutes. */
  silentMinutes: number | null;
  /** A rule is broken right now (speeding, outside its zone, silent). */
  alerting: boolean;
  createdAt: string;
  last: { at: string; lat: number; lng: number; speedKmh: number | null; heading: number | null; ignition: boolean | null; battery: number | null; accuracyM: number | null } | null;
}
export interface VehicleRulesUpdate {
  name?: string;
  color?: string;
  speedLimitKmh?: number | null;
  zone?: { lat: number; lng: number; radiusM: number } | null;
  quietHours?: { from: number; to: number } | null;
  silentMinutes?: number | null;
}
export interface VehicleAlert {
  id: string;
  vehicleId: string;
  kind: "speed" | "zone" | "quiet" | "silent";
  severity: "alert" | "info";
  message: string;
  at: string;
  lat: number | null;
  lng: number | null;
  acknowledged: boolean;
}
export interface VehiclePoint {
  at: string;
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  ignition: boolean | null;
}
/** Where trackers send positions (the Traccar Client app's "Server URL"). */
export const TRACKING_URL = `${API_URL}/api/tracking/osmand`;

/** Territorial control maps (backend routes/controlMaps.ts): a layer per armed group, areas drawn for each. */
export type ControlStatus = "control" | "contested" | "influence" | "claimed";
export interface ControlLayer {
  id: string;
  /** The country whose map this group belongs to (ISO 3166 two-letter code); null for older groups. */
  country: string | null;
  name: string;
  color: string;
  description: string | null;
  sort: number;
  updatedAt: string;
}
export interface ControlArea {
  id: string;
  layerId: string;
  status: ControlStatus;
  label: string | null;
  notes: string | null;
  asOf: string | null;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  updatedAt: string;
}
export interface ControlAreaInput {
  layerId: string;
  status: ControlStatus;
  label?: string | null;
  notes?: string | null;
  asOf?: string | null;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}
/** An image (another map, a screenshot) placed on the map to trace over. */
export interface ControlOverlay {
  id: string;
  name: string;
  north: number;
  south: number;
  east: number;
  west: number;
  opacity: number;
  updatedAt: string;
}

/** An admin's own boundary and/or colour for a watch zone. */
export interface WatchZoneOverride {
  id: string;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  color: string | null;
  /** Fill pattern (components/fillPatterns.ts); null is the severity's plain fill. */
  pattern?: string | null;
  label: string | null;
  severity: WatchZone["severity"] | null;
  description: string | null;
  /** Boundary areas added to the zone, and their combined shape. */
  units: BoundaryUnit[];
  unitsGeometry: GeoJSON.MultiPolygon | null;
  /** The zone's original area is no longer part of it. */
  baseDropped: boolean;
  retired: boolean;
  custom: boolean;
  bounds: WatchZone["bounds"] | null;
  updatedAt: string;
}
export interface WatchZoneEdit {
  geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  color?: string | null;
  pattern?: string | null;
  label?: string | null;
  severity?: WatchZone["severity"] | null;
  description?: string | null;
  units?: BoundaryUnit[] | null;
  unitsGeometry?: GeoJSON.MultiPolygon | null;
  baseDropped?: boolean;
  retired?: boolean;
  bounds?: WatchZone["bounds"] | null;
}

/** The administrative boundary library (backend routes/boundaries.ts, from geoBoundaries). */
export interface BoundaryCountry {
  iso: string;
  name: string;
  levels: { level: string; canonical: string; units: number }[];
}
export interface BoundaryLayer {
  type: "FeatureCollection";
  iso: string;
  level: string;
  canonical: string;
  license: string;
  features: { type: "Feature"; properties: { id: string; name: string; iso: string; level: string }; geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon }[];
}
/** One area from the library: a country, a state, a district… */
export interface BoundaryUnit {
  key: string;
  iso: string;
  level: string;
  id: string;
  name: string;
}

/** The front map's risk picture (backend lib/riskPicture.ts). */
export type RiskLevel = "Extreme" | "High" | "Moderate" | "Low";
export interface RiskFeature { type: "Feature"; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }
export interface RiskPicture {
  day: string;
  areas: { type: "FeatureCollection"; features: RiskFeature[] };
  incidents: { type: "FeatureCollection"; features: RiskFeature[] };
  groups: { group: string; color: string; count: number }[];
  /** The week's incidents by master category (categories.ts). */
  categories?: { code: string; label: string; count: number }[];
  maxCount: number;
  basis: string;
  fetchedAt: string;
}

/** A lesson taught to the Lens (backend lib/training.ts). */
export interface Lesson {
  id: string;
  kind: "place" | "rule" | "example" | "not_incident" | "keyword" | "source";
  country: string | null;
  subject: string;
  detail: Record<string, unknown>;
  note: string | null;
  origin: "correction" | "manual";
  authorId: string | null;
  authorName: string | null;
  active: boolean;
  uses: number;
  createdAt: string;
}


/** A client's own definition of escalation (backend lib/escalationProfile.ts). */
export type AlertSound = "standard" | "aid" | "siren" | "bell" | "pulse";
export interface ProfileCircle {
  name: string;
  lat: number;
  lng: number;
  radiusKm: number;
}
export interface ProfileCriterion {
  id: string;
  name: string;
  level: "elevated" | "critical";
  sound: AlertSound;
  categories: string[];
  subcategories: string[];
  keywords: string[];
  countries: string[];
  areas: ProfileCircle[];
  minDeaths: number;
  minSources: number;
  enabled: boolean;
}
export interface EscalationProfile {
  areas: { countries: string[]; circles: ProfileCircle[] };
  categories: string[];
  deadlyCrime: boolean;
  thresholds: { criticalDeaths: number; elevatedDeaths: number; elevatedSources: number; criticalPostureCount: number };
  alwaysFlag: { abductions: boolean; aidWorkers: boolean; keywords: string[]; keywordLevel: "elevated" | "critical" };
  criteria: ProfileCriterion[];
}
export interface EscalationProfileResponse {
  profile: EscalationProfile;
  custom: boolean;
  defaults: EscalationProfile;
  sounds: AlertSound[];
  categories: string[];
}

export interface HouseStyleGuide {
  guide: string;
  prefs: { sectionOrder?: string[] };
  updated_at: string | null;
  learned_from: { edits: number; articles: number };
}
export interface HouseStyleExample {
  id: string;
  kind: "edit" | "article";
  product: string;
  title: string;
  url: string | null;
  before_text: string | null;
  after_text: string;
  words: number;
  created_at: string;
}

export interface ElectionReportSummary {
  id: string;
  country_code: string;
  period_from: string;
  period_to: string;
  status: "pending" | "ready" | "failed";
  error: string | null;
  created_at: string;
  written_at: string | null;
  edited_at: string | null;
}

/** How the followed X accounts are doing, one by one (lib/xAccounts.ts XAccountHealth). */
export interface XAccountHealth {
  followed: number;
  active: number;
  problems: { handle: string; reason: string }[];
  quiet: string[];
}

/** How collection from the followed X accounts is going today (lib/xSearch.ts XCollection). */
export interface XCollection {
  day: string;
  postsToday: number;
  readsOkToday: number;
  lastOkAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}
