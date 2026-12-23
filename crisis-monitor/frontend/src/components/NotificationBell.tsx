import { useCallback, useEffect, useRef, useState } from "react";
import { api, type AppNotification } from "../api";
import TaskMapViewer from "./TaskMapViewer";
import DigestViewer from "./DigestViewer";
import ElectionAnalysis from "./ElectionAnalysis";

/**
 * The bell beside the account name: AfrIntel's finished tasks (maps) and other notices. Shows how many are unread,
 * checks every minute and whenever something in the app says a notification may have arrived ("lens:notify").
 */
export const NOTIFY_EVENT = "lens:notify";

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export default function NotificationBell({ isAdmin = false }: { isAdmin?: boolean }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  // A digest to open: its id, or "" for the latest.
  const [digest, setDigest] = useState<string | null>(null);
  const [election, setElection] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api.notifications().then((r) => (setItems(r.notifications), setUnread(r.unread))).catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 60_000);
    window.addEventListener(NOTIFY_EVENT, load);
    return () => {
      window.clearInterval(t);
      window.removeEventListener(NOTIFY_EVENT, load);
    };
  }, [load]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  const openItem = async (n: AppNotification) => {
    if (!n.read_at) {
      await api.notificationsRead([n.id]).catch(() => undefined);
      load();
    }
    if (n.link_kind === "afrintel_task" && n.link_id) {
      setViewing(n.link_id);
      setOpen(false);
    }
    if (n.link_kind === "duty-of-care") {
      window.dispatchEvent(new CustomEvent("lens-open-duty-of-care"));
      setOpen(false);
    }
    if (n.link_kind === "daily_digest" && n.link_id) {
      setDigest(n.link_id);
      setOpen(false);
    }
    if (n.link_kind === "daily_review") openReview(n.link_id);
  };
  const openReview = (day: string | null) => {
    try {
      if (day) sessionStorage.setItem("lens-review-date", day);
      sessionStorage.setItem("lens-open-review", "1");
    } catch {
      // nothing
    }
    window.dispatchEvent(new CustomEvent("lens-open-daily-review"));
    setOpen(false);
    setReady(null);
  };

  // The day's refined collection, announced as a pop-up once (then kept in the bell).
  const [ready, setReady] = useState<AppNotification | null>(null);
  useEffect(() => {
    const n = items.find((x) => x.kind === "daily_review_ready" && !x.read_at);
    if (!n) return;
    try {
      if (localStorage.getItem(`lens-popup-${n.id}`)) return;
      localStorage.setItem(`lens-popup-${n.id}`, "1");
    } catch {
      // shown anyway
    }
    setReady(n);
  }, [items]);

  return (
    <div ref={box} style={{ position: "relative" }}>
      {ready && (
        <div role="dialog" aria-label="Daily review ready" onClick={(e) => e.target === e.currentTarget && setReady(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 4000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "min(460px, 100%)", background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, boxShadow: "0 18px 48px rgba(0,0,0,0.45)", color: "var(--text-primary)" }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>🗂 {ready.title}</div>
            <div style={{ fontSize: 13, lineHeight: 1.5, color: "var(--text-secondary, var(--text-primary))", marginBottom: 16 }}>{ready.body}</div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button onClick={() => setReady(null)} style={{ padding: "7px 12px", borderRadius: 6, border: "1px solid var(--border)", background: "transparent", color: "var(--text-primary)", cursor: "pointer" }}>Later</button>
              <button onClick={() => void api.notificationsRead([ready.id]).then(load).finally(() => openReview(ready.link_id))} style={{ padding: "7px 12px", borderRadius: 6, border: "none", background: "var(--signal, #d4af37)", color: "#111", fontWeight: 700, cursor: "pointer" }}>Open Daily Review</button>
            </div>
          </div>
        </div>
      )}
      <button
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        title="Notifications"
        onClick={() => setOpen((v) => !v)}
        style={{ position: "relative", background: open ? "var(--panel-raised)" : "transparent", border: `1px solid ${open ? "var(--border)" : "transparent"}`, borderRadius: 8, padding: "7px 9px", cursor: "pointer", color: "var(--text-primary)", lineHeight: 0 }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && (
          <span style={{ position: "absolute", top: 1, right: 1, minWidth: 17, height: 17, padding: "0 4px", borderRadius: 9, background: "var(--critical, #d32f2f)", color: "#fff", fontSize: 10.5, fontWeight: 700, lineHeight: "17px", textAlign: "center" }}>{unread > 99 ? "99+" : unread}</span>
        )}
      </button>

      {open && (
        <div role="menu" style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, width: 360, maxHeight: 480, overflowY: "auto", background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 10, boxShadow: "0 12px 32px rgba(0,0,0,0.35)", zIndex: 2000 }}>
          <div style={{ display: "flex", alignItems: "center", padding: "10px 12px", borderBottom: "1px solid var(--border-soft, var(--border))" }}>
            <b style={{ fontSize: 13, color: "var(--text-primary)", flex: 1 }}>Notifications</b>
            <button onClick={() => (setDigest(""), setOpen(false))} title="Daily country digests" style={{ background: "none", border: "none", color: "var(--signal, #d4af37)", cursor: "pointer", fontSize: 12, marginRight: 8 }}>
              📰 Daily digests
            </button>
            <button onClick={() => (setElection(true), setOpen(false))} title="Election analysis: Kenya 2027" style={{ background: "none", border: "none", color: "var(--signal, #d4af37)", cursor: "pointer", fontSize: 12, marginRight: 8 }}>
              🗳 Election
            </button>
            {unread > 0 && (
              <button onClick={() => void api.notificationsRead().then(load)} style={{ background: "none", border: "none", color: "var(--signal, #d4af37)", cursor: "pointer", fontSize: 12 }}>
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 && <div style={{ padding: 16, fontSize: 12.5, color: "var(--text-muted)" }}>Nothing yet. Daily digests, and maps and other work you ask AfrIntel for, arrive here.</div>}
          {items.map((n) => (
            <div key={n.id} style={{ display: "flex", gap: 8, padding: "10px 12px", borderBottom: "1px solid var(--border-soft, var(--border))", background: n.read_at ? "transparent" : "var(--signal-dim, rgba(212,175,55,0.08))" }}>
              <button onClick={() => void openItem(n)} style={{ flex: 1, textAlign: "left", background: "none", border: "none", padding: 0, cursor: n.link_id ? "pointer" : "default", color: "var(--text-primary)", fontFamily: "inherit" }}>
                <div style={{ fontSize: 12.5, fontWeight: n.read_at ? 500 : 700 }}>{n.link_kind === "afrintel_task" ? "🗺 " : n.link_kind === "daily_digest" ? "📰 " : n.link_kind === "daily_review" ? "🗂 " : n.link_kind === "duty-of-care" ? "🛡 " : ""}{n.title}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2, lineHeight: 1.4 }}>{n.body}</div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 3 }}>{ago(n.created_at)}</div>
              </button>
              <button title="Remove" onClick={() => void api.notificationDelete(n.id).then(load)} style={{ background: "none", border: "none", color: "var(--text-faint)", cursor: "pointer", alignSelf: "flex-start", fontSize: 12 }}>✕</button>
            </div>
          ))}
        </div>
      )}

      {viewing && <TaskMapViewer taskId={viewing} onClose={() => setViewing(null)} />}
      {digest !== null && <DigestViewer initialId={digest || null} isAdmin={isAdmin} onClose={() => setDigest(null)} />}
      {election && <ElectionAnalysis isAdmin={isAdmin} onClose={() => setElection(false)} onSwitch={(k) => { setElection(false); if (k !== "election") setDigest(""); }} />}
    </div>
  );
}
