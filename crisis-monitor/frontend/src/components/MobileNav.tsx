import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { AuthUser } from "../api";
import { SPOTLIGHT_REGIONS, type SpotlightScope } from "../spotlightRegions";
import type { DdKind } from "./DueDiligenceMenu";

type Target = "admin" | "sources" | "training" | "broadcast" | "settings" | "incidents" | "live-osint" | "due-diligence" | "duty-of-care";

/**
 * Navigation on phones and a folded Z Fold (narrow screens): a ☰ button in the top bar that opens a drawer with every
 * section, the two kinds of due diligence, the Regional Spotlight regions and the account links, in large touch
 * targets. On tablets and computers the top bar shows its tabs instead (TopBar.tsx).
 */
export default function MobileNav(props: {
  user: AuthUser;
  view: string;
  spotlightScope: SpotlightScope | null;
  ddKind: DdKind;
  dutyVisible: boolean;
  onNavigate: (v: Target) => void;
  onOpenSpotlight: (s: SpotlightScope) => void;
  onOpenDueDiligence: (k: DdKind) => void;
  onLogout: () => void;
}) {
  const { user, view } = props;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open]);
  const go = (f: () => void) => () => { f(); setOpen(false); };
  const item = (label: string, active: boolean, f: () => void, sub?: boolean) => (
    <button key={label} type="button" className={`lens-mnav__item${active ? " is-active" : ""}${sub ? " is-sub" : ""}`} onClick={go(f)} aria-current={active ? "page" : undefined}>{label}</button>
  );
  const isAdmin = user.role === "admin";
  return (
    <>
      <button type="button" className="lens-mnav__toggle" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(true)}>
        <span /><span /><span />
      </button>
      {open && createPortal(
        <div className="lens-mnav" role="dialog" aria-modal="true" aria-label="Menu" onClick={() => setOpen(false)}>
          <nav className="lens-mnav__panel" onClick={(e) => e.stopPropagation()}>
            <div className="lens-mnav__head">
              <div>
                <div className="eyebrow">{isAdmin ? "ADMIN" : user.read_only ? "VIEWER" : "SIGNED IN"}</div>
                <b>{user.display_name || user.username}</b>
              </div>
              <button type="button" className="lens-mnav__close" aria-label="Close menu" onClick={() => setOpen(false)}>✕</button>
            </div>
            <div className="lens-mnav__group">
              {user.can_live_osint !== false && item("Live OSINT", view === "live-osint" || view === "monitoring", () => props.onNavigate("live-osint"))}
              {user.can_trends !== false && item("Trends & Patterns", view === "incidents", () => props.onNavigate("incidents"))}
              {props.dutyVisible && item("Duty of Care", view === "duty-of-care", () => props.onNavigate("duty-of-care"))}
            </div>
            <div className="lens-mnav__group">
              <div className="lens-mnav__label">Due Diligence</div>
              {item("Commercial due diligence", view === "due-diligence" && props.ddKind === "entity", () => props.onOpenDueDiligence("entity"), true)}
              {item("Individual / public figure", view === "due-diligence" && props.ddKind === "person", () => props.onOpenDueDiligence("person"), true)}
            </div>
            {(isAdmin || user.can_view_spotlight) && (
              <div className="lens-mnav__group">
                <div className="lens-mnav__label">Regional Spotlight</div>
                {item("All regions", props.spotlightScope === "all", () => props.onOpenSpotlight("all"), true)}
                {SPOTLIGHT_REGIONS.map((r) => item(r.name, props.spotlightScope === r.slug, () => props.onOpenSpotlight(r.slug), true))}
              </div>
            )}
            <div className="lens-mnav__group">
              <div className="lens-mnav__label">Account</div>
              {(isAdmin || user.is_client_admin) && item(isAdmin ? "Clients" : "My Team", view === "admin", () => props.onNavigate("admin"), true)}
              {isAdmin && item("Broadcast alerts", view === "broadcast", () => props.onNavigate("broadcast"), true)}
              {isAdmin && item("Sources", view === "sources", () => props.onNavigate("sources"), true)}
              {(isAdmin || (!user.client_id && !user.read_only)) && item("Training", view === "training", () => props.onNavigate("training"), true)}
              {item("Settings", view === "settings", () => props.onNavigate("settings"), true)}
              <button type="button" className="lens-mnav__item is-sub is-danger" onClick={go(props.onLogout)}>Log out</button>
            </div>
          </nav>
        </div>,
        document.body
      )}
    </>
  );
}
