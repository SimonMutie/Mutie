/** Cloudflare Worker bindings, wired up in wrangler.toml. */
export interface Env {
  DB: D1Database;
  /** Optional: the MapTiler key for the paid basemaps (otherwise set by the admin in Settings; see map-settings.ts). */
  MAPTILER_KEY?: string;
  LIVE_FEED: DurableObjectNamespace;
  INGESTION_ACTOR: DurableObjectNamespace;
  ALERTING_ACTOR: DurableObjectNamespace;
  /** Holds the single persistent outbound WebSocket to AISstream.io and the
   *  in-memory snapshot of recent vessel positions — see
   *  durableObjects/aisIngestionActor.ts. */
  AIS_INGESTION_ACTOR: DurableObjectNamespace;
  /** Crawls the ~260 African country/pan-African/institutional sources in
   *  data/africaSources.ts — see durableObjects/africaWireActor.ts. */
  AFRICA_WIRE_ACTOR: DurableObjectNamespace;
  MOCK_MODE: string;
  GDELT_ENABLED: string;
  /** Set as an encrypted Worker secret (never in wrangler.toml [vars]) — signs session tokens. */
  SESSION_SECRET: string;
  /** Encrypted Worker secrets for the /live-malware route (liveLayers.ts) —
   *  a personal Auth-Key from a free abuse.ch account (auth.abuse.ch),
   *  used to call the ThreatFox IOC API, which abuse.ch made mandatory
   *  across its APIs. Optional: unset until the account owner provides
   *  one, at which point the route starts working rather than 502ing. */
  ABUSECH_AUTH_KEY?: string;
  /** MaxMind account id + license key (from a free maxmind.com account),
   *  used to download the GeoLite2-Country database for IP→country
   *  lookups (see fetchGeoLite2CountryReader in liveLayers.ts). Both
   *  required together — MaxMind's download API uses HTTP Basic Auth with
   *  these two values, not the license key alone. */
  MAXMIND_ACCOUNT_ID?: string;
  MAXMIND_LICENSE_KEY?: string;
  /** Free FRED API key (fred.stlouisfed.org/docs/api/api_key.html), used by
   *  /api/global-status/markets for WTI crude + Henry Hub natural gas
   *  (both EIA/US-government-sourced FRED series — verified commercial-use
   *  safe, unlike FRED's precious-metal series). Optional: the route still
   *  returns exchange status + crypto without it, just with
   *  commoditiesAvailable: false. */
  FRED_API_KEY?: string;
  /** API key from a free aisstream.io account (aisstream.io — sign in,
   *  then generate a key), used by AisIngestionActor to open the
   *  persistent WebSocket to wss://stream.aisstream.io/v0/stream for real
   *  global live AIS vessel positions. Optional: the /ais-vessels route
   *  502s with a specific "AISSTREAM_API_KEY not set" message until this
   *  is provided, same pattern as ABUSECH_AUTH_KEY. Chosen over
   *  alternatives (AISHub requires operating a physical AIS receiver;
   *  MarineTraffic/Datalastic are paid) after checking each directly —
   *  accepted with eyes open that aisstream.io publishes no terms of
   *  service or SLA, per the user's explicit decision. */
  AISSTREAM_API_KEY?: string;
  /** Access token from UCDP (Uppsala Conflict Data Program) for its GED
   *  (Georeferenced Event Dataset) API — used by /api/live-layers/ucdp-conflict-events
   *  for validated, academically-coded historical conflict events (CC BY
   *  4.0, verified commercial-safe directly against ucdp.uu.se/downloads).
   *  Unlike every other optional key in this file, there's no self-serve
   *  signup: email mertcan.yilmaz@pcr.uu.se with a short description of the
   *  intended use (UCDP's own API docs, ucdp.uu.se/apidocs) and they issue
   *  one. Optional: the route reports it's unconfigured until this is set,
   *  same pattern as ABUSECH_AUTH_KEY/AISSTREAM_API_KEY. */
  UCDP_API_TOKEN?: string;
  /** NASA FIRMS map key (free, emailed on registration at firms.modaps.eosdis.nasa.gov/api/map_key; 5,000 requests per
   *  10 minutes). Used by /api/live-layers/firms-fires for VIIRS and MODIS satellite fire detections. Optional: the
   *  route reports it as unconfigured until this is set. */
  FIRMS_MAP_KEY?: string;
  /** Personal access token for a Mastodon account, used by
   *  /api/social-listening to search public posts for a keyword (full-text
   *  status search needs an authenticated call even for public posts).
   *  Unlike UCDP, this is instant and self-serve: on mastodon.social (or
   *  any instance), go to Settings > Development > New Application, leave
   *  the default "read" scope, create it, then copy the "Your access
   *  token" value shown immediately — no approval wait. Optional: the
   *  route works without it, just without the Mastodon section of the
   *  results (mastodonAvailable: false). */
  MASTODON_ACCESS_TOKEN?: string;
  /** Workers AI — account-level, no separate "create a resource" step like
   *  D1/Queues need (just this binding, then it's usable), used by
   *  lib/translate.ts to translate African local-language press (French,
   *  Portuguese, Arabic) into English before risk-scoring, via the
   *  `@cf/meta/m2m100-1.2b` model. Chosen over an external translation API
   *  (DeepL/Google/Azure) specifically because it adds no new vendor
   *  relationship or API key — see the OSINT collection-scaling research
   *  report's "no new paid vendor" framing for why that mattered here. */
  AI: Ai;
  /** Cloudflare Browser Rendering (wrangler.toml [browser]): the reports' PDFs, drawn by a real browser. */
  BROWSER?: Fetcher;
  /** Producer binding for the "africa-wire-crawl" queue (created via the
   *  Cloudflare dashboard — see wrangler.toml), used by index.ts's
   *  scheduled() to fan the ~260-source Africa Wire crawl out across many
   *  consumer invocations instead of one Durable Object batch per tick. The
   *  consumer side forwards each message to AfricaWireActor's
   *  /process-source route — see durableObjects/africaWireActor.ts. */
  AFRICA_WIRE_QUEUE: Queue<{ index: number }>;
  /** Anthropic API key (console.anthropic.com -> API Keys), used by the
   *  escalation pipeline (escalationIncidents.ts) to read each candidate
   *  article in full and code it against the escalation codebook, and to
   *  write each incident's analytical assessment. Optional: without it the
   *  same pipeline runs on this Worker's own Workers AI binding (a smaller
   *  model — coding is noticeably less reliable), so setting this is
   *  strongly recommended. */
  ANTHROPIC_API_KEY?: string;
  /** Optional overrides for the escalation pipeline's two model roles (see
   *  lib/llm.ts): the coder reads each article, the analyst writes each
   *  incident's assessment. Both default to the same Anthropic model; set
   *  ESCALATION_ANALYST_MODEL to a stronger model for richer assessments
   *  (there are far fewer analyst calls than coder calls). Ignored when
   *  ANTHROPIC_API_KEY is unset — the pipeline then runs on Workers AI. */
  ESCALATION_CODER_MODEL?: string;
  ESCALATION_ANALYST_MODEL?: string;
  /** "true" turns on Workers AI translation of non-English Africa Wire
   *  items (lib/translate.ts), used only to give those items an English-
   *  keyword risk score in the Africa Wire feed. OFF by default: it was the
   *  account's largest Workers AI cost. When on, each item is translated
   *  once, not on every crawl tick. */
  TRANSLATION_ENABLED?: string;
  /** The most Workers AI "neurons" the platform may use in one UTC day.
   *  Unset = 9,000, which keeps it inside Cloudflare's free 10,000 so no AI
   *  charge can arise. "0" switches AI calls off. Anything above 10,000 is
   *  a decision to pay. See lib/aiBudget.ts. */
  AI_DAILY_NEURON_BUDGET?: string;
  /** YYYY-MM-DD (UTC). Before this date the budget is zero. */
  AI_BUDGET_NOT_BEFORE?: string;
  /** "false" switches off the online place geocoder (lib/geocoder.ts);
   *  locations then resolve from the bundled gazetteers only. Default on. */
  GEOCODER_ENABLED?: string;
  /** "false" pauses article coding (no model calls) without a redeploy of
   *  code — existing incidents stay visible until they age out. Default on. */
  ESCALATION_PIPELINE_ENABLED?: string;
  /** How many new articles the escalation pipeline reads and codes per
   *  5-minute tick. Default 12 (about 3,400 a day at most). */
  ESCALATION_ARTICLES_PER_TICK?: string;
  /** "false" switches off the AI screening of headlines the keyword filter turns away (lib/headlineTriage.ts). */
  HEADLINE_TRIAGE?: string;
  /** "false" switches off the headline first pass (lib/headlineCoder.ts),
   *  which codes reports from their headlines by fixed rules at no cost.
   *  Markers then come only from articles a model has read. Default on. */
  ESCALATION_HEADLINE_TIER?: string;
  /** How many AI day summaries (query dashboards, lib/daySummary.ts) may be
   *  written per UTC day, across all queries. Default 15. They run inside
   *  the daily AI budget; this keeps them from crowding out the escalation
   *  reader. "0" switches them off (the non-AI digest still shows). */
  DAY_SUMMARIES_PER_DAY?: string;
  /** Alert delivery by email (lib/notify.ts), through Resend (resend.com).
   *  Create an API key and verify the sending domain there, then set
   *  RESEND_API_KEY as a secret and ALERT_EMAIL_FROM to an address on that
   *  domain, e.g. "The Lens <alerts@afrilensconsulting.com>". Unset = the
   *  email option shows as not set up. */
  RESEND_API_KEY?: string;
  ALERT_EMAIL_FROM?: string;
  /** Alert delivery by Signal, through a signal-cli-rest-api server you run
   *  (github.com/bbernhard/signal-cli-rest-api) with a Signal number
   *  registered on it. SIGNAL_API_URL is that server's public https address,
   *  SIGNAL_SENDER_NUMBER the registered number in +international form, and
   *  SIGNAL_API_TOKEN an optional bearer token if a proxy in front of it
   *  asks for one. Unset = the Signal option shows as not set up. */
  SIGNAL_API_URL?: string;
  SIGNAL_SENDER_NUMBER?: string;
  SIGNAL_API_TOKEN?: string;
  /** SMS delivery (lib/notify.ts), through Africa's Talking (africastalking.com),
   *  which reaches Kenyan and most African networks. AT_USERNAME is the account
   *  username, AT_API_KEY a secret, AT_SENDER_ID an optional registered sender
   *  name or shortcode (leave unset to send from the provider's default), and
   *  AT_SANDBOX "1" to use their test environment. Unset = SMS shows as not set up. */
  AT_USERNAME?: string;
  AT_API_KEY?: string;
  AT_SENDER_ID?: string;
  AT_SANDBOX?: string;
  /** How many AI analytical summaries (the query dashboard's Analyst
   *  Notebook, lib/notebook.ts) may be drafted per UTC day across the
   *  platform. Default 30. They run inside the daily AI budget. "0" switches
   *  them off; analysts can still write and edit the text by hand. */
  NOTEBOOK_DRAFTS_PER_DAY?: string;
  /** Free API key from developer.company-information.service.gov.uk, used
   *  by the due-diligence check of the UK company register (lib/dd). Unset =
   *  that check is reported as "not configured". */
  COMPANIES_HOUSE_API_KEY?: string;
  /** Optional OpenSanctions API key (opensanctions.org). Free for journalists,
   *  NGOs and academics only; a consultancy working for clients needs their
   *  paid licence. Leave unset unless you hold one. */
  OPENSANCTIONS_API_KEY?: string;
  /** How many due-diligence screenings may run per UTC day across the
   *  platform. Default 40. Each makes up to two AI calls. */
  DUE_DILIGENCE_RUNS_PER_DAY?: string;
  /** Duty of Care (lib/dutyOfCare.ts): the Vigilens Worker, reached through a service binding named VIGILENS
   *  (preferred; add it in wrangler.toml once the vigilens Worker exists) or at VIGILENS_URL, with the shared
   *  VIGILENS_LINK_KEY secret (the same value as the vigilens Worker's LENS_LINK_KEY). All optional: unset, the
   *  Duty of Care view says it isn't connected and nothing else changes. */
  VIGILENS?: Fetcher;
  VIGILENS_URL?: string;
  VIGILENS_LINK_KEY?: string;
}
