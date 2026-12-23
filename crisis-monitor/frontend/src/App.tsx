import { setSessionUser } from "./session";
import { loadMapProvider, setMapClientLogo } from "./mapProvider";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import AlertPopups from "./components/AlertPopups";
import { api, ApiError, connectLiveFeed, getToken, setShareViewToken, setToken, type AuthUser, type BroadcastMessage, type MonitoringQueryItem } from "./api";
import TopBar from "./components/TopBar";
import AuthScreen from "./components/AuthScreen";
import PushPrompt from "./components/PushPrompt";
import { enableMonitorLayer } from "./monitorLayers";
import type { SpotlightScope } from "./spotlightRegions";
import { speakWelcomeIfPending } from "./intro";
import ErrorBoundary from "./components/ErrorBoundary";

/** A view's code, loaded when first opened. If the browser holds a failed copy of the file (for example from the
 *  minute a new version was going live), it is asked for once more with a fresh address, which bypasses that copy. */
import { freshReload, isStaleBuildError, reloadForNewVersion } from "./staleBuild";
function lazyView<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((err: unknown) => {
      const url = err instanceof Error ? /https?:\/\/\S+?\.js/.exec(err.message)?.[0] : undefined;
      if (!url) throw err;
      return (import(/* @vite-ignore */ `${url}?retry=${Date.now()}`) as Promise<{ default: T }>).catch((again: unknown) => {
        // The file is gone because a new version went live: reload to it (once).
        if (isStaleBuildError(again) && reloadForNewVersion(again)) return new Promise<{ default: T }>(() => undefined);
        throw again;
      });
    })
  );
}
const QueryDashboard = lazyView(() => import("./components/QueryDashboard"));
const SharedVisual = lazyView(() => import("./components/SharedVisual"));
const SharedAfrMap = lazyView(() => import("./components/SharedAfrMap"));
const QueryEditor = lazyView(() => import("./components/QueryEditor"));
const AdminPanel = lazyView(() => import("./components/AdminPanel"));
const BroadcastAlerts = lazyView(() => import("./components/BroadcastAlerts"));
const SourcesRegister = lazyView(() => import("./components/SourcesRegister"));
const TrainingPage = lazyView(() => import("./components/TrainingPage"));
const SettingsPanel = lazyView(() => import("./components/SettingsPanel"));
const IncidentsDashboard = lazyView(() => import("./components/IncidentsDashboard"));
const DueDiligenceView = lazyView(() => import("./components/DueDiligenceView"));
const PublicDashboardView = lazyView(() => import("./components/PublicDashboardView"));
const SharedPoiView = lazyView(() => import("./components/poi/SharedPoiView"));
const LiveIntelView = lazyView(() => import("./components/LiveIntelView"));
const RegionalSpotlight = lazyView(() => import("./components/RegionalSpotlight"));
const PublicSpotlightView = lazyView(() => import("./components/PublicSpotlightView"));
const SharedReport = lazyView(() => import("./components/SharedReport"));
const SharedDigest = lazyView(() => import("./components/SharedDigest"));
const SharedAssessment = lazyView(() => import("./components/SharedAssessment"));
const SharedScenarios = lazyView(() => import("./components/SharedScenarios"));
const DutyOfCareView = lazyView(() => import("./components/duty/DutyOfCareView"));
const DutyAlertPopups = lazyView(() => import("./components/duty/DutyAlertPopups"));

/** Each view above used to be a plain, eager import — meaning every
 *  page's code (including the mapping page, IncidentsDashboard) shared
 *  one bundle with every other page's code, choropleth/dashboard
 *  included. Since the choropleth widget grew substantially this
 *  session, every page paid that download/parse cost regardless of
 *  which one was actually being visited — confirmed as the cause of
 *  reported slowness on the mapping page specifically, a page that
 *  doesn't use any of that code at all. These are mutually exclusive
 *  (view is a single value, only one renders at a time), which is
 *  exactly the shape React.lazy is meant for. */
const viewLoadingFallback = <div style={{ padding: 24, color: "var(--text-muted)" }}>Loading…</div>;

type BootState = "checking" | "bootstrap" | "login" | "authed";
/** Two top-level sections — Trends & Patterns ("incidents", which now also
 *  holds Datasets) and Live OSINT. Live Monitoring lives inside Live OSINT:
 *  its queries are listed and toggled in the Monitor tool on the map, and a
 *  query's dashboard / editor are the three object-or-"new-query" views
 *  here, reached from that tool and returning to it. */
type View = { queryId: string } | "admin" | "sources" | "training" | "broadcast" | "settings" | "new-query" | { editQueryId: string } | "incidents" | "live-osint" | "due-diligence" | "duty-of-care" | { spotlight: SpotlightScope };

/** Minimal, single-purpose routing: this app is otherwise entirely
 *  state-driven (no URLs for any authenticated view), but a "share for live
 *  viewing" link has to work for people who aren't logged in at all — so this
 *  one path is checked before anything else, completely bypassing the normal
 *  auth-gated app shell below. */
/** A monthly report shared by link (/shared-report/<token>). */
function usePublicReportToken(): string | null {
  const match = /^\/shared-report\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

/** A daily digest shared by link (/shared-digest/<token>). */
function usePublicDigestToken(): string | null {
  const match = /^\/shared-digest\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

/** A weekly or monthly assessment, opened by its published link (/shared-assessment/<token>). */
function usePublicAssessmentToken(): string | null {
  const match = /^\/shared-assessment\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

/** The live election-violence dashboard, opened by its published link (/shared-election-live/<token>). */
function usePublicElectionLiveToken(): string | null {
  const match = /^\/shared-election-live\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

/** An election analysis, opened by its published link (/shared-election/<token>). */
function usePublicElectionToken(): string | null {
  const match = /^\/shared-election\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

/** A scenario study, opened by its published link (/shared-scenarios/<token>). */
function usePublicScenarioToken(): string | null {
  const match = /^\/shared-scenarios\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

/** One published visual, opened by its link (/visual/<token>). */
function usePublicVisualToken(): string | null {
  const match = /^\/visual\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

function usePublicShareToken(): string | null {
  const path = window.location.pathname;
  const match = /^\/shared\/([A-Za-z0-9_-]+)\/?$/.exec(path);
  return match ? match[1] : null;
}

/** An AfrIntel map shared by link (/map/<token>). */
function usePublicMapToken(): string | null {
  const match = /^\/map\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

/** A point-of-interest dashboard shared by link (/shared-poi/<token>). */
function usePublicPoiToken(): string | null {
  const match = /^\/shared-poi\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

/** The other path that works without signing in: a Regional Spotlight
 *  publication opened from its public link (/spotlight/<id>). */
function usePublicSpotlightId(): string | null {
  const match = /^\/spotlight\/([A-Za-z0-9-]+)\/?$/.exec(window.location.pathname);
  return match ? match[1] : null;
}

export default function App() {
  const publicSpotlightId = usePublicSpotlightId();
  const sharedDashboardToken = usePublicShareToken();
  const sharedReportToken = usePublicReportToken();
  const sharedDigestToken = usePublicDigestToken();
  const sharedAssessmentToken = usePublicAssessmentToken();
  const sharedScenarioToken = usePublicScenarioToken();
  const sharedElectionToken = usePublicElectionToken();
  const sharedElectionLiveToken = usePublicElectionLiveToken();
  const sharedVisualToken = usePublicVisualToken();
  const sharedPoiToken = usePublicPoiToken();
  const sharedMapToken = usePublicMapToken();
  // Either public path skips the whole sign-in flow below.
  const shareToken = sharedReportToken ?? sharedVisualToken ?? sharedMapToken ?? sharedDashboardToken ?? sharedPoiToken ?? publicSpotlightId;
  // A published dashboard or point of interest draws its maps and layers through its own link, with no account.
  const liveShare = sharedDashboardToken ?? sharedPoiToken;
  if (liveShare) setShareViewToken(liveShare);
  useEffect(() => {
    if (liveShare) void loadMapProvider().catch(() => undefined);
  }, [liveShare]);
  const [bootState, setBootState] = useState<BootState>("checking");
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootTry, setBootTry] = useState(0);
  const [user, setUserState] = useState<AuthUser | null>(null);
  const setUser = (u: AuthUser | null) => {
    setSessionUser(u);
    if (!u) {
      setUserState(u);
      return;
    }
    // The maps' provider key first (at most 2.5 s, behind the opening globe), so the first map drawn is the better one.
    setMapClientLogo(u?.client_logo);
    void Promise.race([loadMapProvider(), new Promise((r) => setTimeout(r, 2500))]).finally(() => setUserState(u));
  };
  const [view, setView] = useState<View>("live-osint");
  // Text handed from an alert pop-up to the broadcast page ("Full composer").
  const [broadcastDraft, setBroadcastDraft] = useState<BroadcastMessage | null>(null);
  // Set when coming back from a monitoring page, so the map reopens with
  // the Monitor tool showing instead of dropping the user on a bare map.
  const [openMonitorTool, setOpenMonitorTool] = useState(false);
  const [ddKind, setDdKind] = useState<"entity" | "person">("entity");

  function backToMonitoring() {
    setOpenMonitorTool(true);
    setView("live-osint");
  }
  const [queries, setQueries] = useState<MonitoringQueryItem[]>([]);
  const [connected, setConnected] = useState(false);
  const [liveMessage, setLiveMessage] = useState<{ type: string; payload: unknown } | null>(null);

  // Resolve whether we need first-run setup, a login screen, or are already authenticated (existing token).
  useEffect(() => {
    if (shareToken) return; // public share link — no auth flow needed at all
    (async () => {
      const existingToken = getToken();
      if (existingToken) {
        try {
          // A server that does not answer must not leave an empty page: give up after 20 s and say so.
          const me = await Promise.race([
            api.me(),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The server did not answer within 20 seconds.")), 20_000)),
          ]);
          setUser(me);
          setBootState("authed");
          return;
        } catch (e) {
          // Only a refusal ends the session. A dropped connection (or a page left mid-request) keeps the token for the next load.
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setToken(null);
        }
      }
      try {
        const { bootstrapNeeded } = await api.authStatus();
        setBootState(bootstrapNeeded ? "bootstrap" : "login");
      } catch (e) {
        // The server couldn't be reached (or errored) — show that instead of a blank page.
        setBootError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [bootTry]);

  const loadQueries = useCallback(async () => {
    setQueries(await api.getQueries());
  }, []);

  useEffect(() => {
    if (shareToken || bootState !== "authed") return;
    loadQueries();
    const interval = setInterval(loadQueries, 15000);
    return () => clearInterval(interval);
  }, [shareToken, bootState, loadQueries]);

  useEffect(() => {
    if (shareToken || bootState !== "authed") return;
    const disconnect = connectLiveFeed((type, payload) => {
      setConnected(true);
      setLiveMessage({ type, payload });
    });
    return () => disconnect();
  }, [shareToken, bootState]);

  useEffect(() => {
    const onPaused = () => setUserState((u) => (u ? { ...u, client_paused: true } : u));
    window.addEventListener("lens-paused", onPaused);
    return () => window.removeEventListener("lens-paused", onPaused);
  }, []);

  // The "refined collection is ready" notice opens the Daily Review on the Live OSINT map.
  useEffect(() => {
    const open = () => setView("live-osint");
    window.addEventListener("lens-open-daily-review", open);
    return () => window.removeEventListener("lens-open-daily-review", open);
  }, []);

  // A Duty of Care notification in the bell opens the Duty of Care view.
  useEffect(() => {
    const open = () => setView("duty-of-care");
    window.addEventListener("lens-open-duty-of-care", open);
    return () => window.removeEventListener("lens-open-duty-of-care", open);
  }, []);

  // A client without Live OSINT (or Trends & Patterns) never lands on it: open the first part of the Lens it may use.
  useEffect(() => {
    if (!user) return;
    if (view === "live-osint" && user.can_live_osint === false) setView(user.can_trends === false ? "settings" : "incidents");
    else if (view === "incidents" && user.can_trends === false) setView(user.can_live_osint === false ? "settings" : "live-osint");
  }, [user, view]);

  function handleAuthenticated(authedUser: AuthUser) {
    // Signing in is something the visitor did, so the browser now allows
    // sound: if the spoken welcome was refused when the site opened, say it.
    speakWelcomeIfPending();
    setUser(authedUser);
    setBootState("authed");
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setQueries([]);
    setView("incidents");
    setConnected(false);
    setBootState("login");
  }

  if (publicSpotlightId) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <PublicSpotlightView id={publicSpotlightId} />
      </Suspense>
    );
  }

  if (sharedMapToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedAfrMap token={sharedMapToken} />
      </Suspense>
    );
  }

  if (sharedVisualToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedVisual token={sharedVisualToken} />
      </Suspense>
    );
  }

  if (sharedScenarioToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedScenarios token={sharedScenarioToken} />
      </Suspense>
    );
  }

  if (sharedElectionLiveToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedAssessment token={sharedElectionLiveToken} source="election-live" />
      </Suspense>
    );
  }

  if (sharedElectionToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedAssessment token={sharedElectionToken} source="election" />
      </Suspense>
    );
  }

  if (sharedAssessmentToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedAssessment token={sharedAssessmentToken} />
      </Suspense>
    );
  }

  if (sharedDigestToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedDigest token={sharedDigestToken} />
      </Suspense>
    );
  }

  if (sharedReportToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedReport token={sharedReportToken} />
      </Suspense>
    );
  }

  if (sharedPoiToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <SharedPoiView token={sharedPoiToken} />
      </Suspense>
    );
  }

  if (sharedDashboardToken) {
    return (
      <Suspense fallback={viewLoadingFallback}>
        <PublicDashboardView token={sharedDashboardToken} />
      </Suspense>
    );
  }

  if (bootState === "checking") {
    if (bootError) {
      return (
        <div style={{ height: "100vh", display: "grid", placeItems: "center", color: "#e8e6e0", background: "#0b1220", font: "14px system-ui, sans-serif", padding: 24, textAlign: "center" }}>
          <div style={{ maxWidth: 420 }}>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>The Lens can't reach its server</div>
            <div style={{ opacity: 0.7, marginBottom: 14 }}>{bootError}</div>
            <button onClick={() => { setBootError(null); setBootTry((n) => n + 1); }} style={{ padding: "8px 18px", cursor: "pointer" }}>Try again</button>
          </div>
        </div>
      );
    }
    // Shown only if the server is slow to answer (normally the opening globe covers this moment).
    return (
      <div style={{ height: "100vh", display: "grid", placeItems: "center", background: "#0b1220", color: "#9aa5bd", font: "14px system-ui, sans-serif" }}>
        <div className="lens-boot-wait" style={{ animation: "lensBootFade 1.6s ease-in-out infinite alternate" }}>Connecting to The Lens…</div>
        <style>{"@keyframes lensBootFade{from{opacity:.35}to{opacity:1}}"}</style>
      </div>
    );
  }

  if (bootState === "bootstrap" || bootState === "login") {
    return <AuthScreen mode={bootState} onAuthenticated={handleAuthenticated} />;
  }

  if (!user) return null; // unreachable once authed, keeps TS happy

  // The admin has paused this client: show why, and nothing else (the server refuses every other request anyway).
  if (user.client_paused) {
    return (
      <div style={{ height: "100vh", display: "grid", placeItems: "center", color: "#e8e6e0", font: "14px system-ui, sans-serif", padding: 24, textAlign: "center", background: "#0b1220" }}>
        <div style={{ maxWidth: 440 }}>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Access paused</div>
          <div style={{ opacity: 0.75, marginBottom: 6, lineHeight: 1.5 }}>Your organisation's access to the Lens is paused for now. Nothing has been deleted: everything will be here when access resumes.</div>
          {user.pause_reason && <div style={{ opacity: 0.75, marginBottom: 6 }}>Reason: {user.pause_reason}</div>}
          <div style={{ opacity: 0.75, marginBottom: 16 }}>Please contact Afrilens Consulting at info@afrilensconsulting.com.</div>
          <button onClick={handleLogout} style={{ padding: "8px 18px", cursor: "pointer" }}>Sign out</button>
        </div>
      </div>
    );
  }

  const openQuery = typeof view === "object" && "queryId" in view ? queries.find((q) => q.id === view.queryId) : undefined;
  const editingQuery = typeof view === "object" && "editQueryId" in view ? queries.find((q) => q.id === view.editQueryId) : undefined;

  const spotlightScope = typeof view === "object" && "spotlight" in view ? view.spotlight : null;

  async function handleSaved(saved: MonitoringQueryItem, created: boolean) {
    // A newly created query is shown on the Live OSINT map straight away;
    // it can be switched off again from the Monitor tool.
    if (created) enableMonitorLayer(saved.id);
    await loadQueries();
    setView({ queryId: saved.id });
  }

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <TopBar
        connected={connected}
        user={user}
        view={view === "admin" || view === "sources" || view === "training" || view === "broadcast" || view === "settings" || view === "incidents" || view === "live-osint" || view === "due-diligence" || view === "duty-of-care" ? view : spotlightScope ? "spotlight" : "monitoring"}
        spotlightScope={spotlightScope}
        ddKind={ddKind}
        onOpenDueDiligence={(k) => {
          setOpenMonitorTool(false);
          setDdKind(k);
          setView("due-diligence");
        }}
        onOpenSpotlight={(scope) => {
          setOpenMonitorTool(false);
          setView({ spotlight: scope });
        }}
        onNavigate={(v) => {
          setOpenMonitorTool(false);
          setView(v);
        }}
        onLogout={handleLogout}
      />

      <PushPrompt />
      {/* Duty of Care: SOS, help, missed check-ins and field reports pop up on every page, with a live map. */}
      {(user.role === "admin" || user.client_id) && <DutyAlertPopups onOpen={() => setView("duty-of-care")} />}
      <AlertPopups
        liveMessage={liveMessage}
        onOpenQuery={(queryId) => setView({ queryId })}
        onShowOnMap={(focus) => {
          setOpenMonitorTool(false);
          setView("live-osint");
          // The map may still be mounting: ask it to fly there once it is (LiveIntelView listens).
          if (focus) for (const ms of [50, 600, 1500]) setTimeout(() => window.dispatchEvent(new CustomEvent("lens:focus", { detail: focus })), ms);
        }}
        isAdmin={user.role === "admin"}
        onOpenComposer={(d) => { setBroadcastDraft(d); setView("broadcast"); }}
      />

      <div className="lens-view-shell">
      {/* One view failing shows its own message here, with a way back, instead of taking the whole app down.
          Keyed by view, so moving to another view starts fresh. */}
      <ErrorBoundary
        key={typeof view === "string" ? view : JSON.stringify(view)}
        fallback={(error, retry) => (
          <div style={{ padding: 24, maxWidth: 640 }}>
            <div className="panel" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--critical)" }}>This view couldn't load</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 }}>Nothing you did is lost. Go back to Live OSINT, or try this view again.</div>
              <pre style={{ fontSize: 11, color: "var(--text-faint)", whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0 }}>{error.message}</pre>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={() => { retry(); setView("live-osint"); }} style={{ padding: "6px 14px", cursor: "pointer", border: "1px solid var(--border)", borderRadius: 6, background: "transparent", color: "var(--text-primary)", fontSize: 13 }}>Back to Live OSINT</button>
                <button type="button" onClick={() => (isStaleBuildError(error) ? freshReload() : retry())} title={isStaleBuildError(error) ? "Reloads The Lens to get the latest version" : undefined} style={{ padding: "6px 14px", cursor: "pointer", border: "1px solid var(--border)", borderRadius: 6, background: "var(--panel-raised)", color: "var(--text-primary)", fontSize: 13 }}>Try again</button>
              </div>
            </div>
          </div>
        )}
      >
      <Suspense fallback={viewLoadingFallback}>
        {view === "admin" && <AdminPanel user={user} onBack={() => setView("live-osint")} />}

        {view === "sources" && user.role === "admin" && <SourcesRegister onBack={() => setView("live-osint")} />}
        {view === "training" && <TrainingPage user={user} onBack={() => setView("live-osint")} />}

        {view === "broadcast" && user.role === "admin" && <BroadcastAlerts key={broadcastDraft ? broadcastDraft.subject : "blank"} draft={broadcastDraft} onBack={() => { setBroadcastDraft(null); setView("live-osint"); }} />}

        {view === "settings" && <SettingsPanel user={user} onBack={() => setView("live-osint")} />}

        {view === "incidents" && <IncidentsDashboard user={user} />}

        {view === "due-diligence" && <DueDiligenceView kind={ddKind} />}

        {view === "duty-of-care" && (user.role === "admin" || user.client_id) && <DutyOfCareView user={user} />}

        {view === "live-osint" && (
          <LiveIntelView
            canAfrIntel={user.can_afrintel !== false}
            isAdmin={user.role === "admin"}
            canDutyOfCare={user.role === "admin" || !!user.client_id}
            queries={queries}
            onQueriesChanged={loadQueries}
            onOpenQuery={(queryId) => setView({ queryId })}
            onNewQuery={() => setView("new-query")}
            onEditQuery={(queryId) => setView({ editQueryId: queryId })}
            initialTool={openMonitorTool ? "monitor" : null}
          />
        )}

        {spotlightScope && (user.role === "admin" || user.can_view_spotlight) && <RegionalSpotlight user={user} scope={spotlightScope} onScopeChange={(scope) => setView({ spotlight: scope })} />}

        {view === "new-query" && <QueryEditor mode="create" onCancel={backToMonitoring} onSaved={(q) => handleSaved(q, true)} />}

        {typeof view === "object" &&
          "editQueryId" in view &&
          (editingQuery ? (
            <QueryEditor
              mode="edit"
              existingQuery={editingQuery}
              onCancel={() => setView({ queryId: editingQuery.id })}
              onSaved={(q) => handleSaved(q, false)}
            />
          ) : (
            <div style={{ padding: 24, color: "var(--text-muted)" }}>Loading…</div>
          ))}

        {typeof view === "object" &&
          "queryId" in view &&
          (openQuery ? (
            <QueryDashboard
              query={openQuery}
              liveMessage={liveMessage}
              onBack={backToMonitoring}
              onEdit={() => setView({ editQueryId: openQuery.id })}
              onShowOnMap={() => {
                enableMonitorLayer(openQuery.id);
                backToMonitoring();
              }}
            />
          ) : (
            // query list hasn't loaded yet, or the query was deleted/no longer accessible
            <div style={{ padding: 24, color: "var(--text-muted)" }}>Loading…</div>
          ))}
      </Suspense>
      </ErrorBoundary>
      </div>
    </div>
  );
}
