import { trainingRouter } from "./routes/training";
import { collectStrategicAnalyses } from "./lib/strategicAnalysis";
import { runCountryAssessments } from "./lib/countryAssessment";
import { runCountrySpotlights } from "./lib/countrySpotlight";
import { getCountryStatus } from "./lib/countryStatus";
import { collectHybridEvents } from "./lib/hybridWarfare";
import { aiSettingsRouter } from "./routes/aiSettings";
import { liftDailyLimitOnce, loadAiSettings } from "./lib/aiSettings";

/** The schedule (wrangler.toml) that runs Strategic Analyses on its own. */
const STRATEGIC_ANALYSES_CRON = "2-59/5 * * * *";
/** The escalation reading pipeline's own schedule (wrangler.toml): every minute, a run of its own, so the other
 *  collectors can never use up its time or requests (self-locking: a slow run is never overlapped). The outlet and
 *  wire crawl is queued from it every two minutes. */
const ESCALATION_CRON = "* * * * *";
/** The daily review's country-by-country collector (lib/reviewCollector.ts), alone in its own run. */
const REVIEW_CRON = "3-59/5 * * * *";
/** The AI placing and coding checks (23 Dec 2026). */
const PLACEMENT_CRON = "4-59/5 * * * *";
import { advanceFactsBackfill } from "./lib/incidentFacts";
import { Hono } from "hono";
import { backfillOccurredAt } from "./lib/incidentDaySql";
import { cors } from "hono/cors";
import type { Env } from "./bindings";
import { wireIndicesForTick } from "./data/wireSources";
import { authRouter } from "./routes/auth";
import { queriesRouter } from "./routes/queries";
import { eventsRouter } from "./routes/events";
import { alertsRouter } from "./routes/alerts";
import { statsRouter } from "./routes/stats";
import { queryInsightsRouter } from "./routes/queryInsights";
import { analyticsRouter, publicAnalyticsRouter } from "./routes/analytics";
import { incidentsRouter } from "./routes/incidents";
import { incidentMediaRouter } from "./routes/incidentMedia";
import { mapRoutesRouter } from "./routes/mapRoutes";
import { mapShapesRouter } from "./routes/mapShapes";
import { customDashboardsRouter, publicDashboardsRouter } from "./routes/customDashboards";
import { datasetsRouter } from "./routes/datasets";
import { clientsRouter } from "./routes/clients";
import { mapSettingsRouter } from "./routes/map-settings";
import { trackingRouter, pruneVehiclePositions, checkSilentVehicles } from "./routes/tracking";
import { controlMapsRouter } from "./routes/controlMaps";
import { boundariesRouter } from "./routes/boundaries";
import { liveLayersRouter } from "./routes/liveLayers";
import { globalStatusRouter } from "./routes/globalStatus";
import { socialListeningRouter } from "./routes/socialListening";
import { listeningQueriesRouter } from "./routes/listeningQueries";
import { spotlightRouter, publicSpotlightRouter } from "./routes/spotlight";
import { alertSubscriptionsRouter } from "./routes/alertSubscriptions";
import { sourceRegisterRouter } from "./routes/sourceRegister";
import { broadcastsRouter } from "./routes/broadcasts";
import { contactsRouter } from "./routes/contacts";
import { electionWatchRouter, southSudanWatchRouter } from "./routes/electionWatch";
import { keReportRouter, publicReportRouter, ssReportRouter } from "./routes/monthlyReports";
import { publicVisualsRouter, visualsRouter } from "./routes/visuals";
import { archiveJob, backfillElectionIfNeeded, collectElectionItems, KE_WATCH, recollectOnce, runArchiveJob } from "./lib/electionWatch";
import { proposeFromLeads } from "./lib/electionProposals";
import { SS_WATCH } from "./lib/southSudanWatch";
import { dueDiligenceRouter } from "./routes/dueDiligence";
import { refreshStaleLists } from "./lib/dd/sanctionsLists";
import { notificationsRouter } from "./routes/notifications";
import { basemapRouter, digestsRouter, publicDigestsRouter } from "./routes/digests";
import { periodicReportsRouter, publicPeriodicReportsRouter } from "./routes/periodicReports";
import { houseStyleRouter } from "./routes/houseStyle";
import { electionReportsRouter, publicElectionReportsRouter } from "./routes/electionReports";
import { refreshElectionIncidents } from "./lib/electionReport";
import { riskStep } from "./lib/electionRiskStore";
import { publicScenarioStudioRouter, scenarioStudioRouter } from "./routes/scenarioStudio";
import { runDigestsIfDue } from "./lib/dailyDigest";
import { runWaitingTasks } from "./lib/afrIntelTasks";
import { geofencesRouter } from "./routes/geofences";
import { poisRouter, publicPoisRouter } from "./routes/pois";
import { dispatchAlertSubscriptions } from "./lib/alertDelivery";
import { ensureSchema } from "./lib/schemaHeal";
import { collectFireDetections } from "./lib/firmsHistory";
import { collectAircraft } from "./lib/aircraftCollector";
import { afrIntelRouter, publicAfrIntelMapsRouter } from "./routes/afrIntel";
import { fetchNewsForQuery, ingestFeedMatches, loadActiveCompiledQueries } from "./ingest";
import { ingestGdeltBulkEvents } from "./connectors/gdeltBulk";
import { ingestGdeltGkg } from "./connectors/gdeltGkg";
import { getTickBudget, recordTickOutcome } from "./lib/gdeltAdaptiveBudget";
import { reviewAllRecords, runEscalationPipeline } from "./escalationIncidents";
import { placeIncidentRows } from "./lib/incidentPlacement";
import { refineDailyIfDue } from "./lib/dailyRefine";
import { stageDailyIfDue, stageLiveCollection } from "./incidentStaging";
import { advanceReview, queueDailyIfDue , fillPendingRows, getReviewSettings} from "./lib/reviewCollector";
import { enrichPending } from "./lib/incidentVerify";
import { checkDeletedXPosts } from "./lib/xCompliance";
import { incidentStagingRouter } from "./routes/incidentStaging";
import { dutyOfCareRouter } from "./routes/dutyOfCare";
import { syncDutyOfCare } from "./lib/dutyOfCare";
import { incidentCodebookRouter } from "./routes/incidentCodebook";
import { recodeIncidents } from "./lib/incidentRecoder";
import { electionTimelineRouter, electionReviewRouter } from "./routes/electionTimeline";
import { isWatchTick, runQueryWatch } from "./queryWatch";

export { LiveFeedHub } from "./durableObjects/liveFeedHub";
export { IngestionActor } from "./durableObjects/ingestionActor";
export { AlertingActor } from "./durableObjects/alertingActor";
export { AisIngestionActor } from "./durableObjects/aisIngestionActor";
export { AfricaWireActor } from "./durableObjects/africaWireActor";

const app = new Hono<{ Bindings: Env }>();

// The renewed session token (middleware.ts) must be readable by the page across origins.
app.use("*", cors({ origin: "*", exposeHeaders: ["X-Lens-Token", "Retry-After"] }));
// The admin's AI choices (lib/aiSettings.ts), refreshed at most once a minute, so every route sees them.
app.use("*", async (c, next) => {
  await loadAiSettings(c.env).catch(() => undefined);
  await next();
});

// Adds any column a hand-run migration was meant to add but did not (see
// lib/schemaHeal.ts). Checked once per isolate, before any route runs.
app.use("*", async (c, next) => {
  await ensureSchema(c.env);
  await next();
});

// Any unhandled error in a route is returned as JSON with its message, so
// the page shows what actually went wrong instead of a bare "Request
// failed: 500" — and logged, so it is findable in the Worker's logs.
app.onError((err, c) => {
  console.error(`[api] ${c.req.method} ${new URL(c.req.url).pathname} failed:`, err);
  const message = err instanceof Error ? err.message : "Internal error";
  // The database refusing work because too much arrived at once is temporary: say so plainly, and tell the page
  // to try again shortly (api.ts retries these) instead of showing the raw database error.
  if (/overloaded|too many resources|queue.*full/i.test(message)) {
    return c.json({ error: "The database is busy for a moment; trying again.", busy: true }, 503, { "Retry-After": "2" });
  }
  return c.json({ error: message }, 500);
});

/**
 * The mock-ingestion loop and the ship-position feed live in Durable Object
 * alarms, which need one initial `/start` kick to begin self-rescheduling
 * (see IngestionActor/AisIngestionActor). Query alerting used to be a third;
 * it now runs from scheduled() below (queryWatch.ts). This is idempotent — once an alarm is
 * pending it's a no-op — so it's cheap to call opportunistically from both
 * the health check and the cron handler as a self-healing safety net.
 */
async function bootstrapActors(env: Env) {
  const ingestionId = env.INGESTION_ACTOR.idFromName("global");
  const aisId = env.AIS_INGESTION_ACTOR.idFromName("global");
  await Promise.all([
    env.INGESTION_ACTOR.get(ingestionId).fetch("http://ingestion-actor/start"),
    env.AIS_INGESTION_ACTOR.get(aisId).fetch("http://ais-ingestion-actor/start"),
  ]);
}

app.get("/api/health", async (c) => {
  c.executionCtx.waitUntil(bootstrapActors(c.env).catch((err) => console.error("[startup] bootstrap failed", err)));
  try {
    await c.env.DB.prepare("SELECT 1").first();
    return c.json({ status: "ok", db: "connected" });
  } catch {
    return c.json({ status: "degraded", db: "unreachable" }, 503);
  }
});

app.route("/api/auth", authRouter);
app.route("/api/queries", queriesRouter);
app.route("/api/events", eventsRouter);
app.route("/api/alerts", alertsRouter);
app.route("/api/stats", statsRouter);
app.route("/api/query-insights", queryInsightsRouter);
app.route("/api/analytics", analyticsRouter);
app.route("/api/public/dashboards-viz", publicAnalyticsRouter);
app.route("/api/incident-staging", incidentStagingRouter);
app.route("/api/election-timeline", electionTimelineRouter);
app.route("/api/election-review", electionReviewRouter);
app.route("/api/incident-media", incidentMediaRouter);
app.route("/api/incidents", incidentsRouter);
app.route("/api/incident-codebook", incidentCodebookRouter);
app.route("/api/map-routes", mapRoutesRouter);
app.route("/api/map-shapes", mapShapesRouter);
app.route("/api/custom-dashboards", customDashboardsRouter);
app.route("/api/public/dashboards", publicDashboardsRouter);
app.route("/api/public/poi", publicPoisRouter);
app.route("/api/datasets", datasetsRouter);
app.route("/api/clients", clientsRouter);
app.route("/api/map-settings", mapSettingsRouter);
app.route("/api/tracking", trackingRouter);
app.route("/api/duty-of-care", dutyOfCareRouter);
app.route("/api/control-maps", controlMapsRouter);
app.route("/api/boundaries", boundariesRouter);
app.route("/api/ai-settings", aiSettingsRouter);
app.route("/api/live-layers", liveLayersRouter);
app.route("/api/public/afrintel-maps", publicAfrIntelMapsRouter);
app.route("/api/afrintel", afrIntelRouter);
app.route("/api/global-status", globalStatusRouter);
app.route("/api/social-listening", socialListeningRouter);
app.route("/api/listening-queries", listeningQueriesRouter);
app.route("/api/spotlight", spotlightRouter);
app.route("/api/alert-subscriptions", alertSubscriptionsRouter);
app.route("/api/geofences", geofencesRouter);
app.route("/api/pois", poisRouter);
app.route("/api/notifications", notificationsRouter);
app.route("/api/digests", digestsRouter);
app.route("/api/public/digests", publicDigestsRouter);
app.route("/api/basemap", basemapRouter);
app.route("/api/periodic-reports", periodicReportsRouter);
app.route("/api/house-style", houseStyleRouter);
app.route("/api/election-reports", electionReportsRouter);
app.route("/api/public/periodic-reports", publicPeriodicReportsRouter);
app.route("/api/public/election-reports", publicElectionReportsRouter);
app.route("/api/scenario-studies", scenarioStudioRouter);
app.route("/api/public/scenario-studies", publicScenarioStudioRouter);
app.route("/api/source-register", sourceRegisterRouter);
app.route("/api/training", trainingRouter);
app.route("/api/broadcasts", broadcastsRouter);
app.route("/api/contacts", contactsRouter);
app.route("/api/election-watch/ke", electionWatchRouter);
app.route("/api/election-watch/ss", southSudanWatchRouter);
app.route("/api/reports/ke", keReportRouter);
app.route("/api/reports/ss", ssReportRouter);
app.route("/api/public/reports", publicReportRouter);
app.route("/api/public/visuals", publicVisualsRouter);
app.route("/api/visuals", visualsRouter);
app.route("/api/due-diligence", dueDiligenceRouter);
app.route("/api/public/spotlight", publicSpotlightRouter);

// Auth for the live feed happens inside LiveFeedHub itself (reads ?token= off
// this same URL) — forwarding the raw request preserves that query string.
app.get("/ws", async (c) => {
  const id = c.env.LIVE_FEED.idFromName("global");
  return c.env.LIVE_FEED.get(id).fetch(c.req.raw);
});

// A tracker set up with only the server's address (without /api/tracking/osmand) reports to the root: take it there too.
app.all("/", (c) => {
  if (c.req.method !== "GET" && c.req.method !== "POST") return c.notFound();
  const url = new URL(c.req.url);
  return trackingRouter.fetch(new Request(new URL(`/osmand${url.search}`, url), c.req.raw), c.env, c.executionCtx);
});

app.notFound((c) => c.json({ error: "not found" }, 404));

/** Splits the ~260-source list into Queues' max-100-messages-per-call
 *  sendBatch chunks. Every source is enqueued every tick (no cursor) —
 *  the queue's own pacing (wrangler.toml's max_batch_size/
 *  max_batch_timeout) and per-message retries govern actual throughput
 *  and failure handling from here, not this function. */
async function enqueueAfricaWireCrawl(env: Env, scheduledTime: number): Promise<void> {
  const SENDBATCH_LIMIT = 100;
  // Every African and Middle East source each tick; a third of the rest of the world's (data/wireSources.ts).
  const messages = wireIndicesForTick(Math.floor(scheduledTime / 300_000)).map((index) => ({ body: { index } }));
  for (let i = 0; i < messages.length; i += SENDBATCH_LIMIT) {
    await env.AFRICA_WIRE_QUEUE.sendBatch(messages.slice(i, i + SENDBATCH_LIMIT));
  }
}

/** Consumer side of the "africa-wire-crawl" queue — forwards each message
 *  to AfricaWireActor's /process-source route (durableObjects/
 *  africaWireActor.ts), which does the actual fetch/parse/translate/store
 *  for that one source. A source that throws is retried by the queue
 *  itself (up to wrangler.toml's max_retries) rather than silently
 *  dropped; one source's failure never blocks the rest of the batch. */
async function processAfricaWireQueueBatch(batch: MessageBatch<{ index: number }>, env: Env): Promise<void> {
  const stub = env.AFRICA_WIRE_ACTOR.get(env.AFRICA_WIRE_ACTOR.idFromName("global"));
  await Promise.all(
    batch.messages.map(async (msg) => {
      try {
        await stub.fetch(`http://africa-wire-actor/process-source?index=${msg.body.index}`);
        msg.ack();
      } catch (err) {
        console.error(`[africa-wire-queue] source ${msg.body.index} failed`, err);
        msg.retry();
      }
    })
  );
}

export default {
  fetch: app.fetch,

  queue: processAfricaWireQueueBatch,

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    await loadAiSettings(env).catch(() => undefined);
    // Strategic Analyses runs on its own schedule (wrangler.toml), alone, with the whole per-run request budget.
    if (controller.cron === STRATEGIC_ANALYSES_CRON) {
      await collectStrategicAnalyses(env)
        .then((r) => r.ran && console.log(`[analyses] ${r.added} new pieces from ${r.sources} sources`))
        .catch((err) => console.error("[analyses] collection failed", err));
      return;
    }
    // Placing and coding checked by the AI, on its own schedule so nothing ahead of it can hold it up: the incident
    // rows the map draws (lib/incidentPlacement.ts), then every report and event (escalationIncidents.ts).
    if (controller.cron === PLACEMENT_CRON) {
      // From 19:00 in Nairobi: the day's Daily Review refined (collect, dedupe, fill, check) and announced
      // (lib/dailyRefine.ts), a step per tick.
      await refineDailyIfDue(env, Date.now() + 240_000)
        .then((p) => p && p !== "ready" && console.log(`[refine] ${p}`))
        .catch((err) => console.error("[refine] failed", err));
      await placeIncidentRows(env)
        .then((r) => r.placed && console.log(`[incident placing] ${r.placed} placed, ${r.moved} moved, ${r.uncertain} uncertain`))
        .catch((err) => console.error("[incident placing] failed", err));
      await reviewAllRecords(env)
        .then((r) => r.reviewed && console.log(`[record review] ${r.reviewed} reviewed, ${r.moved} moved, ${r.recoded} recoded`))
        .catch((err) => console.error("[record review] failed", err));
      return;
    }
    if (controller.cron === REVIEW_CRON) {
      await runWaitingTasks(env).catch((err) => console.error("[afrintel] waiting tasks failed", err));
      // Daily country digests: written from 05:00 Nairobi time, in the bell at 06:00 (lib/dailyDigest.ts).
      await runDigestsIfDue(env, controller.scheduledTime).catch((err) => console.error("[digest] run failed", err));
      await queueDailyIfDue(env).catch((err) => console.error("[review] daily queue failed", err));
      // The live collection (every country, armed and non-armed) into the review as it comes in.
      await stageLiveCollection(env)
        .then((n) => n && console.log(`[review] ${n} live incident(s) added to the review`))
        .catch((err) => console.error("[review] live collection staging failed", err));
      await advanceReview(env, Date.now() + 240_000, 90)
        .then((r) => r.processed && console.log(`[review] read ${r.processed} for ${r.job}${r.stopped ? ` (stopped: ${r.stopped})` : ""}`))
        .catch((err) => console.error("[review] collection failed", err));
      // Then corroborate single-source incidents and complete every row from all its sources (lib/incidentVerify.ts).
      await enrichPending(env, { limit: 12, deadline: Date.now() + 150_000 })
        .then((r) => r.done && console.log(`[verify] ${r.done} row(s) verified and completed, ${r.sources} source(s) added, ${r.filled} cell(s) filled; ${r.remaining} waiting`))
        .catch((err) => console.error("[verify] failed", err));
      // Then fill pending rows still missing their taxonomy, locations and other columns (rows from the escalation
      // feed especially), a few batches a tick, so nobody has to press the button for them.
      await (async () => {
        if (!(await getReviewSettings(env)).useTaxonomy) return;
        for (let i = 0; i < 4; i++) {
          const r = await fillPendingRows(env, { limit: 8 });
          if (!r.coded || !r.remaining) break;
        }
      })().catch((err) => console.error("[review] filling rows failed", err));
      // Old uploads whose dates were never read: give them their timestamp (a few batches a tick until none are left).
      await (async () => {
        for (let i = 0; i < 10; i++) if ((await backfillOccurredAt(env)).scanned === 0) break;
      })().catch((err) => console.error("[incidents] date backfill failed", err));
      return;
    }
    if (controller.cron === ESCALATION_CRON) {
      await ensureSchema(env);
      // Every source is fetched again every two minutes (it was five), so nothing published waits.
      if (new Date(controller.scheduledTime).getUTCMinutes() % 2 === 0) {
        // (The outlet and wire crawl is queued from the every-minute escalation run, every two minutes.)
      }
      await liftDailyLimitOnce(env).catch((err) => console.error("[ai] lifting the daily limit failed", err));
      await runEscalationPipeline(env).catch((err) => console.error("[escalation] pipeline tick failed", err));
      await dispatchAlertSubscriptions(env).catch((err) => console.error("[alerts] dispatch failed", err));
      return;
    }
    await ensureSchema(env);
    // Safety net independent of HTTP traffic: re-kick the actors' alarms here too.
    ctx.waitUntil(bootstrapActors(env).catch((err) => console.error("[cron] bootstrap failed", err)));

    // Duty of Care (Vigilens): field incident reports into the review queue, urgent events into the bell.
    ctx.waitUntil(syncDutyOfCare(env));

    // Copy existing incidents into the slim counting table, a chunk per tick, until it is complete
    // (lib/incidentFacts.ts); new and edited incidents reach it by trigger.
    ctx.waitUntil(
      advanceFactsBackfill(env.DB)
        .then((r) => r.copied && console.log(`[incident-facts] copied ${r.copied} incidents`))
        .catch((err) => console.error("[incident-facts] copy failed", err))
    );

    // Bulk event-export ingestion (see connectors/gdeltBulk.ts) — a plain
    // file download against GDELT's own 15-minute export, not its shared
    // query API, so this runs unconditionally (not gated behind
    // GDELT_ENABLED, which only controls the query-based per-saved-query
    // ingestion below). It's a cheap no-op on ticks where GDELT hasn't
    // published a new export yet.
    ctx.waitUntil(
      ingestGdeltBulkEvents(env)
        .then((result) => {
          if (!result.skipped) console.log(`[gdelt-bulk] ingested ${result.insertedRows} conflict-toned events from export ${result.fileTimestamp}`);
        })
        .catch((err) => console.error("[gdelt-bulk] ingestion failed", err))
    );

    // GKG bulk ingestion (see connectors/gdeltGkg.ts) — GDELT's second
    // 15-minute bulk file, carrying real casualty/displacement counts
    // (KILL/WOUND/DISPLACED/KIDNAP) and per-article tone that Event Export
    // above has no equivalent of. Same zero-rate-limit static-file pattern,
    // same "cheap no-op on ticks with nothing new" shape.
    ctx.waitUntil(
      ingestGdeltGkg(env)
        .then((result) => {
          if (!result.skipped) console.log(`[gdelt-gkg] ingested ${result.insertedRows} impact-toned articles from export ${result.fileTimestamp}`);
        })
        .catch((err) => console.error("[gdelt-gkg] ingestion failed", err))
    );

    // Escalation pipeline (see escalationIncidents.ts) — reads new candidate
    // articles in full, codes them against the written codebook, groups
    // them into located incidents and raises/updates/closes alerts. Bounded
    // per tick (ESCALATION_ARTICLES_PER_TICK) and self-locking, so a slow
    // tick never overlaps the next one.
    // Alert subscriptions (lib/alertDelivery.ts) go out right after it, so a
    // newly flagged incident reaches email/Signal in the same tick.
    ctx.waitUntil(stageDailyIfDue(env, controller.scheduledTime).catch((err) => console.error("[staging] daily collection failed", err)));
    // Keeps the incident database on the current Afrilens codebook (new codebook versions, edited rows): ~1,000 rows a tick.
    ctx.waitUntil(recodeIncidents(env, { limit: 1000 }).catch((err) => console.error("[codebook] recode failed", err)));

    // Tracked vehicles silent for longer than their limit raise an alert (routes/tracking.ts).
    ctx.waitUntil(checkSilentVehicles(env.DB));

    // Vehicle positions older than 90 days removed, once a day (the 03:00 UTC tick).
    if (new Date(controller.scheduledTime).getUTCHours() === 3 && new Date(controller.scheduledTime).getUTCMinutes() < 5) {
      ctx.waitUntil(pruneVehiclePositions(env.DB));
      // X posts deleted or made private on X are taken out of the review and the article pool (lib/xCompliance.ts).
      ctx.waitUntil(
        checkDeletedXPosts(env)
          .then((r) => r && r.checked && console.log(`[x] ${r.checked} post(s) checked, ${r.gone} deleted on X and removed`))
          .catch((err) => console.error("[x] deleted-post check failed", err))
      );
    }

    // Country assessments: the most overdue country's, rewritten from the latest numbers (lib/countryAssessment.ts).
    ctx.waitUntil(
      getCountryStatus(env)
        .then((rows) => runCountryAssessments(env, rows.map((r) => ({ code: r.code, status: r.status, baseline: r.baseline, note: r.note, w30: r.recent, critical30: r.critical30, deaths30: r.deaths30, n90: r.n90 }))))
        .then((done) => done.length && console.log(`[countries] assessed ${done.join(", ")}`))
        .catch((err) => console.error("[countries] assessment failed", err))
    );
    // Country spotlights: signposts re-checked for every edition, and the most overdue edition rewritten (lib/countrySpotlight.ts).
    ctx.waitUntil(
      getCountryStatus(env)
        .then((rows) => runCountrySpotlights(env, rows.map((r) => ({ code: r.code, status: r.status, trend: r.trend, baseline: r.baseline, note: r.note, n90: r.n90 }))))
        .then((done) => done.length && console.log(`[spotlights] wrote ${done.join(", ")}`))
        .catch((err) => console.error("[spotlights] failed", err))
    );

    // Hybrid-warfare reports from the feeds, saved every 30 minutes (lib/hybridWarfare.ts).
    ctx.waitUntil(collectHybridEvents(env).then((n) => n && console.log(`[hybrid] saved ${n} reports`)).catch((err) => console.error("[hybrid] collection failed", err)));

    // Aircraft over Africa and the Middle East, their tracks, and GPS interference (see lib/aircraftCollector.ts).
    ctx.waitUntil(collectAircraft(env).catch((err) => console.error("[aircraft] collection failed", err)));

    // Satellite fire history (see lib/firmsHistory.ts). Runs every five minutes but only collects about every three hours.
    ctx.waitUntil(
      collectFireDetections(env)
        .then((r) => {
          if (!r.skipped) console.log(`[firms] stored ${r.inserted} new of ${r.fetched} detections; truncated=${r.truncated.length}; errors=${r.errors.length}`);
        })
        .catch((err) => console.error("[firms] collection failed", err))
    );
    ctx.waitUntil(refreshStaleLists(env).catch((err) => console.error("[dd] list refresh failed", err)));

    // (The escalation pipeline and alert delivery run on their own schedule: ESCALATION_CRON above.)

    // The watch on each monitoring query (see queryWatch.ts): its last 24
    // hours against its own usual day, and a coverage-surge alert when the
    // first runs well above the second. Every fifteen minutes is ample for
    // a daily measure, and keeps its database use small.
    if (isWatchTick(controller.scheduledTime)) {
      ctx.waitUntil(
        runQueryWatch(env)
          .then((r) => r.surges > 0 && console.log(`[watch] ${r.surges} of ${r.queries} queries in surge`))
          .catch((err) => console.error("[watch] run failed", err))
      );
    }

    // Election watches: Kenya (political violence, hate speech, coverage) and
    // South Sudan (conflict, agreement breaches, transition), each collected
    // from the same feeds (lib/electionWatch.ts, lib/southSudanWatch.ts).
    if (isWatchTick(controller.scheduledTime)) {
      for (const W of [KE_WATCH, SS_WATCH]) {
        ctx.waitUntil(
          collectElectionItems(env, 30, W)
            .then((r) => r.inserted > 0 && console.log(`[election-watch:${W.key}] ${r.inserted} new items (${r.leads} leads) from ${r.scanned} scanned`))
            // New declarations become proposals for an approver. Nothing is published from here.
            .then(() => (W === KE_WATCH ? proposeFromLeads(env, W) : null))
            .then((p) => p && p.filed > 0 && console.log(`[election-watch:${W.key}] ${p.filed} new proposals for review`))
            // Once per watch: the archive back to GDELT's reach, so the dashboards have history (see backfillElectionIfNeeded).
            .then(() => backfillElectionIfNeeded(env, W))
            .then((b) => b && console.log(`[election-watch:${W.key}] archive backfill ${b.status}: ${b.inserted} new items from ${b.scanned} stories (${b.timespan ?? "no span"})`))
            // A period read that was rate-limited or is still going moves forward a little each tick, without a click.
            .then(() => archiveJob(env, W).then((j) => (j && j.status !== "done" ? runArchiveJob(env, W, { maxSlices: 2 }) : null)))
            .then((j) => j && console.log(`[election-watch:${W.key}] archive read ${j.slicesDone}/${j.slicesTotal} slices (${j.status})`))
            // Once, after the abduction rules changed (14 Dec 2026): five weeks of feeds and two months of archive read again.
            .then(() => (W === KE_WATCH ? recollectOnce(env, W, "recollect_abductions_2026_12_14", 24 * 35, 2) : null))
            .then((r) => r && console.log(`[election-watch:ke] re-read: ${r.inserted} new items from ${r.scanned}`))
            // Once an hour, Kenya: the AI reads the new reports into the curated incident store behind the election
            // analysis and the spotlight's live map (lib/electionReport.ts), so both stay current on their own.
            .then(() =>
              W === KE_WATCH && new Date(controller.scheduledTime).getUTCMinutes() < 15
                ? refreshElectionIncidents(env, { from: new Date(Date.now() - 89 * 86_400_000).toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10), max: 90 }).then((r) => console.log(`[election-incidents] read ${r.read}, added ${r.added}, joined ${r.joined} of ${r.candidates} candidates`))
                : null
            )
            // Kenya, every tick: the risk observatory reads the next batch of statements and developments into its
            // quadrant (three months filled first), then writes the reading of a month whose points changed.
            // Nothing to read and nothing changed: no AI call (lib/electionRiskStore.ts).
            .then(() =>
              W === KE_WATCH
                ? riskStep(env, { max: 60 }).then((r) => (r.refresh.read || r.wrote) && console.log(`[election-risk] read ${r.refresh.read}, kept ${r.refresh.kept}, placed ${r.refresh.incidentsPlaced} incidents, ${r.refresh.remaining} unread${r.wrote ? `; wrote ${r.wrote}` : ""}`))
                : null
            )
            .catch((err) => console.error(`[election-watch:${W.key}] collection failed`, err))
        );
      }
    }

    // Africa Wire crawl (see durableObjects/africaWireActor.ts) — enqueues
    // one message per source onto the "africa-wire-crawl" Cloudflare Queue
    // (provisioned via the dashboard) rather than processing a fixed batch
    // in-line here. The queue() handler below (and wrangler.toml's
    // max_batch_size/max_batch_timeout) is what actually paces the fan-out,
    // so every source gets a fresh attempt each 5-minute tick instead of
    // cycling through the list via a persisted cursor over many ticks.
    ctx.waitUntil(enqueueAfricaWireCrawl(env, controller.scheduledTime).catch((err) => console.error("[africa-wire] enqueue failed", err)));

    if ((env.GDELT_ENABLED ?? "false") !== "true") return;

    // One GDELT search per active query (rather than one shared search across
    // all of them) — a shared search caps out at a fixed number of terms, so
    // a query with many terms (a real-world topic with lots of synonyms/place
    // names) would get most of its terms silently dropped. Each query's own
    // search still gets deduped against events already in the table, and any
    // newly-inserted article is matched against *every* active query (not
    // just the one whose search happened to surface it), same as before.
    //
    // Each query's terms are further split into GDELT-sized chunks
    // (buildQueryChunks) — a query can have any number of terms, it just costs
    // one extra GDELT request per chunk beyond the first. GDELT's free,
    // unauthenticated API rate-limits aggressively (has been observed
    // returning 429 under fairly light load) but documents no actual number,
    // so the total request *volume* allowed across the whole tick is no
    // longer a guessed constant — lib/gdeltAdaptiveBudget.ts tracks it in D1
    // across ticks and climbs it for real until a 429/403 actually fires,
    // then cuts back and cools down, the same additive-increase/
    // multiplicative-decrease shape TCP uses to discover an unknown shared
    // capacity. The starting query still rotates each tick so a tight budget
    // (e.g. just after a cooldown) doesn't always starve the same queries at
    // the end of the list.
    //
    // Previously this whole loop ran as a direct `await` in the scheduled()
    // body (unlike the three tasks above it, which are all `ctx.waitUntil`),
    // making it the one piece that blocked the handler from completing. Now
    // that its budget can legitimately climb well past the old fixed 20, it
    // moves into `ctx.waitUntil` too, consistent with the rest of this file
    // — a slow tick here no longer risks the handler itself overrunning.
    ctx.waitUntil(
      runGdeltLiveQueries(env).catch((err) => console.error("[gdelt] live-query tick failed", err))
    );
  },
};

async function runGdeltLiveQueries(env: Env): Promise<void> {
  const MAX_CHUNKS_PER_QUERY = 15; // safety ceiling per query (150 terms) — the shared budget below is the real limiter
  const GDELT_REQUEST_STAGGER_MS = 3000;
  // Feed items newer than this are (re)checked each tick. Longer than the
  // tick interval by a wide margin, so an outlet that publishes its feed
  // late, or a tick that fails, loses nothing.
  const FEED_MATCH_WINDOW_HOURS = 12;
  const compiled = await loadActiveCompiledQueries(env);

  // The platform's own news feeds, for every active query. Runs before the
  // GDELT budget check on purpose: it does not use GDELT, so it must keep
  // working while GDELT is rate-limiting this Worker.
  if (compiled.length > 0) {
    try {
      const f = await ingestFeedMatches(env, compiled, FEED_MATCH_WINDOW_HOURS);
      if (f.inserted > 0) console.log(`[feeds] ${f.inserted} new articles matched to monitoring queries`);
    } catch (err) {
      console.error("[feeds] matching failed:", err);
    }
  }

  const { budget, cooldownRemainingMs } = await getTickBudget(env);
  if (budget <= 0) {
    console.log(`[gdelt] skipping this tick — cooling down ${Math.ceil(cooldownRemainingMs / 60_000)}min after a recent rate limit`);
    return;
  }

  // Shared across every query this tick: if several queries' broad recall
  // both surface the same trending article, we fetch its full text once,
  // not once per query.
  const fulltextCache = new Map<string, string | null>();
  const requestBudget = { remaining: budget };
  let rateLimitedThisTick = false;

  // No fixed MAX_QUERIES_PER_TICK slice anymore — the adaptive budget above
  // is the real governor now (the loop below stops the moment it runs out),
  // so a tick with headroom gets to try every active query, not just the
  // first N of them regardless of how much budget is actually left.
  const queue = compiled;
  const rotation = queue.length > 0 ? Math.floor(Date.now() / (5 * 60_000)) % queue.length : 0;
  const rotated = [...queue.slice(rotation), ...queue.slice(0, rotation)];

  for (const [i, q] of rotated.entries()) {
    if (requestBudget.remaining <= 0) {
      console.warn(`[gdelt] request budget exhausted for this tick — ${rotated.length - i} quer${rotated.length - i === 1 ? "y" : "ies"} deferred to next tick`);
      break;
    }
    // Be a good citizen of GDELT's free API — spread requests out within
    // the tick instead of firing them back to back.
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, GDELT_REQUEST_STAGGER_MS));

    try {
      // Searches with the query's AND/OR structure intact, so what comes
      // back is about the query's subject — see ingest.ts's fetchNewsForQuery.
      const r = await fetchNewsForQuery(env, q, { fulltextCache, requestBudget, maxSearches: MAX_CHUNKS_PER_QUERY });
      if (r.rateLimited) rateLimitedThisTick = true;
      if (r.inserted > 0 || r.matched > 0) {
        console.log(`[gdelt] query=${q.id} searches=${r.searches.length} -> ${r.inserted} new articles, ${r.matched} matches`);
      }
    } catch (err) {
      console.error(`[gdelt] poll failed for query ${q.id}:`, err);
    }
  }

  await recordTickOutcome(env, {
    allocatedBudget: budget,
    requestsUsed: budget - requestBudget.remaining,
    rateLimited: rateLimitedThisTick,
  });
}
