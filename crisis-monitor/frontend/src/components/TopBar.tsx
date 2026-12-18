import { useEffect, useRef, useState } from "react";
import { api, type AuthUser } from "../api";
import Logo from "./Logo";
import NotificationBell from "./NotificationBell";
import Tagline from "./Tagline";
import SpotlightMenu from "./SpotlightMenu";
import DueDiligenceMenu, { type DdKind } from "./DueDiligenceMenu";
import type { SpotlightScope } from "../spotlightRegions";
import MobileNav from "./MobileNav";
import "./responsiveShell.css";

interface Props {
  connected: boolean;
  user: AuthUser;
  view: "monitoring" | "admin" | "sources" | "training" | "training" | "broadcast" | "settings" | "incidents" | "live-osint" | "due-diligence" | "spotlight" | "duty-of-care";
  onNavigate: (view: "admin" | "sources" | "training" | "broadcast" | "settings" | "incidents" | "live-osint" | "due-diligence" | "duty-of-care") => void;
  /** The Regional Spotlight region on screen, or null when another section is open. */
  spotlightScope: SpotlightScope | null;
  /** The kind of due diligence on screen, and how to open one. */
  ddKind: DdKind;
  onOpenDueDiligence: (kind: DdKind) => void;
  onOpenSpotlight: (scope: SpotlightScope) => void;
  onLogout: () => void;
}

export default function TopBar({ connected, user, view, onNavigate, spotlightScope, onOpenSpotlight, ddKind, onOpenDueDiligence, onLogout }: Props) {
  // Duty of Care: the admin always sees it (with set-up steps until Vigilens is connected); client logins only once
  // it is connected, so nobody outside Afrilens meets a "not connected" page.
  const [dutyConnected, setDutyConnected] = useState(false);
  useEffect(() => {
    if (user.role === "admin" || !user.client_id) return;
    api.dutyOfCare<{ connected: boolean }>("/status").then((r) => setDutyConnected(!!r.connected)).catch(() => setDutyConnected(false));
  }, [user.role, user.client_id]);
  return (
    <header
      className="lens-topbar"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "14px 24px",
        borderBottom: "1px solid var(--border-soft)",
        background: "var(--panel)",
      }}
    >
      <div className="lens-topbar__brand" style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
        <div style={{ position: "relative" }}>
          <Logo size={30} />
          <span
            title={connected ? "Live" : "Disconnected"}
            style={{
              position: "absolute",
              bottom: -1,
              right: -1,
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: connected ? "var(--signal)" : "var(--text-faint)",
              border: "1.5px solid var(--panel)",
              boxShadow: connected ? "0 0 6px var(--signal)" : "none",
              animation: connected ? "pulse 2s ease-in-out infinite" : "none",
            }}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 0 }}>
          <h1
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontSize: 25,
              fontWeight: 700,
              letterSpacing: "0.01em",
              lineHeight: 1.05,
            }}
          >
            The <span style={{ color: "var(--signal)" }}>Lens</span>
          </h1>
          <span className="lens-topbar__tagline" style={{ marginTop: 3 }}>
            <Tagline />
          </span>
        </div>
        {user.client_logo && (
          <>
            <div style={{ width: 1, height: 26, background: "var(--border-soft)" }} />
            <img src={user.client_logo} alt="" style={{ width: 26, height: 26, objectFit: "contain", borderRadius: 4 }} />
          </>
        )}
      </div>

      <div className="lens-topbar__right" style={{ display: "flex", alignItems: "center", gap: 20, minWidth: 0 }}>
        <nav className="lens-topbar__nav" style={{ display: "flex", gap: 6 }}>
          {/* Datasets now lives inside Trends & Patterns (its own tab there),
           *  and Live Monitoring inside Live OSINT (the Monitor tool, plus
           *  each query's dashboard and editor) — so a monitoring query's
           *  pages keep "Live OSINT" highlighted. */}
          {/* A client sees only the parts of the Lens its organisation has (Admin → client → Resources). */}
          {user.can_live_osint !== false && (
            <button onClick={() => onNavigate("live-osint")} style={navBtnStyle(view === "live-osint" || view === "monitoring")}>
              Live OSINT
            </button>
          )}
          {user.can_trends !== false && (
            <button onClick={() => onNavigate("incidents")} style={navBtnStyle(view === "incidents")}>
              Trends & Patterns
            </button>
          )}
          {/* Commercial and individual due diligence. Hovering shows both; see DueDiligenceMenu. */}
          <DueDiligenceMenu current={view === "due-diligence" ? ddKind : null} onSelect={onOpenDueDiligence} buttonStyle={navBtnStyle(view === "due-diligence")} />
          {/* Publications by region. Hovering shows the regions; see SpotlightMenu. */}
          {(user.role === "admin" || user.can_view_spotlight) && <SpotlightMenu current={spotlightScope} onSelect={onOpenSpotlight} buttonStyle={navBtnStyle(view === "spotlight")} />}
          {/* Duty of Care (Vigilens): the admin and any client organisation's logins; each sees only its own staff. */}
          {(user.role === "admin" || (user.client_id && dutyConnected)) && (
            <button onClick={() => onNavigate("duty-of-care")} style={navBtnStyle(view === "duty-of-care")}>
              Duty of Care
            </button>
          )}
        </nav>

        <div className="lens-topbar__actions" style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <NotificationBell isAdmin={user.role === "admin"} />
          <span className="lens-topbar__account"><AccountMenu user={user} view={view} onNavigate={onNavigate} onLogout={onLogout} /></span>
          {/* Phones and a folded Z Fold: one ☰ menu with every section (MobileNav.tsx); the tabs above are hidden there. */}
          <MobileNav
            user={user}
            view={view}
            spotlightScope={spotlightScope}
            ddKind={ddKind}
            dutyVisible={user.role === "admin" || (!!user.client_id && dutyConnected)}
            onNavigate={onNavigate}
            onOpenSpotlight={onOpenSpotlight}
            onOpenDueDiligence={onOpenDueDiligence}
            onLogout={onLogout}
          />
        </div>
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        /* Phones: the bar wraps, the tagline steps aside, and the tabs scroll sideways instead of spilling off screen. */
        .lens-topbar { flex-wrap: wrap; row-gap: 10px; }
        .lens-topbar__right { min-width: 0; }
        .lens-topbar__nav { min-width: 0; max-width: 100%; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
        .lens-topbar__nav::-webkit-scrollbar { display: none; }
        .lens-topbar__nav > * { flex: none; }
        /* Layouts by screen: see responsiveShell.css. */
      `}</style>
    </header>
  );
}

/** The account name/role block doubles as the dropdown's trigger — clicking
 *  it (rather than a separate caret icon) opens Settings, the client/team
 *  management link (only for whoever actually has that right), and Log
 *  out. Closes on an outside click or Escape, same expected behavior as
 *  any other dropdown menu. */
function AccountMenu({
  user,
  view,
  onNavigate,
  onLogout,
}: {
  user: AuthUser;
  view: "monitoring" | "admin" | "sources" | "training" | "training" | "broadcast" | "settings" | "incidents" | "live-osint" | "due-diligence" | "spotlight" | "duty-of-care";
  onNavigate: (view: "admin" | "sources" | "training" | "broadcast" | "settings" | "incidents" | "live-osint" | "due-diligence" | "duty-of-care") => void;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const canManageTeam = user.role === "admin" || user.is_client_admin;

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function go(target: "admin" | "sources" | "training" | "broadcast" | "settings") {
    onNavigate(target);
    setOpen(false);
  }

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: open ? "var(--panel-raised)" : "transparent",
          border: `1px solid ${open ? "var(--border)" : "transparent"}`,
          borderRadius: 8,
          padding: "5px 10px",
          cursor: "pointer",
        }}
      >
        <div style={{ textAlign: "right" }}>
          <div className="eyebrow">{user.role === "admin" ? "ADMIN" : user.read_only ? "VIEWER" : "SIGNED IN"}</div>
          <div className="mono" style={{ fontSize: 13, color: "var(--text-primary)" }}>
            {user.display_name || user.username}
          </div>
        </div>
        <span style={{ color: "var(--text-faint)", fontSize: 10, transform: open ? "rotate(180deg)" : undefined, transition: "transform 0.15s" }}>▼</span>
      </button>

      {open && (
        <div
          role="menu"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            right: 0,
            minWidth: 180,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
            overflow: "hidden",
            zIndex: 3000,
          }}
        >
          {canManageTeam && (
            <button role="menuitem" onClick={() => go("admin")} style={menuItemStyle(view === "admin")}>
              {user.role === "admin" ? "Clients" : "My Team"}
            </button>
          )}
          {user.role === "admin" && (
            <button role="menuitem" onClick={() => go("broadcast")} style={menuItemStyle(view === "broadcast")}>
              Broadcast alerts
            </button>
          )}
          {user.role === "admin" && (
            <button role="menuitem" onClick={() => go("sources")} style={menuItemStyle(view === "sources")}>
              Sources
            </button>
          )}
          {(user.role === "admin" || (!user.client_id && !user.read_only)) && (
            <button role="menuitem" onClick={() => go("training")} style={menuItemStyle(view === "training")}>
              Training
            </button>
          )}
          <button role="menuitem" onClick={() => go("settings")} style={menuItemStyle(view === "settings")}>
            Settings
          </button>
          <div style={{ height: 1, background: "var(--border-soft)" }} />
          <button role="menuitem" onClick={onLogout} style={{ ...menuItemStyle(false), color: "var(--critical)" }}>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

function navBtnStyle(active: boolean): React.CSSProperties {
  return {
    fontSize: 12.5,
    padding: "6px 12px",
    background: active ? "var(--signal-dim)" : "transparent",
    border: `1px solid ${active ? "var(--signal)" : "var(--border)"}`,
    borderRadius: 6,
    color: active ? "var(--text-primary)" : "var(--text-muted)",
    cursor: "pointer",
    fontWeight: active ? 600 : 400,
  };
}

function menuItemStyle(active: boolean): React.CSSProperties {
  return {
    display: "block",
    width: "100%",
    textAlign: "left",
    fontSize: 13,
    padding: "9px 14px",
    background: active ? "var(--signal-dim)" : "transparent",
    border: "none",
    color: active ? "var(--text-primary)" : "var(--text-muted)",
    fontWeight: active ? 600 : 400,
    cursor: "pointer",
  };
}

