import { useEffect, useState } from "react";
import { api, type AlertItem, type BroadcastMessage, type BroadcastPreview } from "../api";

/**
 * Inside an alert pop-up, for admins: edit what the alert says and push it to clients as a broadcast, without
 * leaving the page. The text starts from the alert (title, summary, place, why it was flagged, its sources) and
 * can be rewritten freely. Sending keeps the broadcast safeguards: the recipient count is shown and confirmed first,
 * clients are reached only at the destinations they registered, and the send is recorded with a delivery report.
 * "Full composer" opens the broadcast page with the same text, to choose particular clients or contact groups.
 */

type Channel = "email" | "sms" | "signal" | "push";
const CHANNEL_LABEL: Record<Channel, string> = { email: "Email", sms: "SMS", signal: "Signal", push: "App push" };

export function alertDraft(al: AlertItem): BroadcastMessage {
  const snap = al.metric_snapshot;
  const lines = [al.description.trim()];
  if (al.geo_label) lines.push(`Location: ${al.geo_label}`);
  const sources = (snap?.headlines ?? []).filter((h) => h.title).slice(0, 5);
  if (sources.length) lines.push(`Sources:\n${sources.map((h) => `- ${h.title}${h.source ? ` (${h.source})` : ""}${h.url ? ` ${h.url}` : ""}`).join("\n")}`);
  return {
    subject: al.title,
    message: lines.filter(Boolean).join("\n\n"),
    severity: al.level === "critical" ? "urgent" : al.level === "elevated" ? "advisory" : "info",
    country: null,
    link: null,
  };
}

const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 5, color: "#e8e6e0", font: "12.5px/1.45 system-ui, sans-serif", padding: "6px 8px" };
const small: React.CSSProperties = { padding: "4px 10px", fontSize: 12, cursor: "pointer", border: "1px solid rgba(212,175,55,0.4)", background: "rgba(212,175,55,0.1)", color: "#e8e6e0", borderRadius: 5 };

export default function AlertBroadcast({ draft, onChange, onClose, onOpenComposer }: { draft: BroadcastMessage; onChange: (d: BroadcastMessage) => void; onClose: () => void; onOpenComposer: (d: BroadcastMessage) => void }) {
  const [available, setAvailable] = useState<Record<string, boolean>>({});
  const [channels, setChannels] = useState<Channel[]>(["email"]);
  const [preview, setPreview] = useState<BroadcastPreview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listBroadcasts().then((r) => setAvailable(r.channels)).catch(() => undefined);
  }, []);
  // A change of channels or text needs a fresh count before sending.
  useEffect(() => setPreview(null), [channels]);

  const audience = { mode: "all_clients" as const, channels };
  const count = async () => {
    setBusy("count");
    setError(null);
    try {
      setPreview(await api.previewBroadcast(audience));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const send = async () => {
    if (!preview?.total) return;
    setBusy("send");
    setError(null);
    try {
      const { id, total } = await api.createBroadcast({ ...draft, ...audience, confirm_total: preview.total });
      let left = total;
      let sent = 0;
      let failed = 0;
      for (let i = 0; left > 0 && i < 200; i++) {
        const r = await api.sendBroadcastBatch(id);
        sent += r.sent;
        failed += r.failed;
        left = r.remaining;
        setNote(`Sending… ${sent + failed} of ${total}`);
        if (r.status === "cancelled") break;
      }
      setNote(`Sent to ${sent} recipient${sent === 1 ? "" : "s"}${failed ? `; ${failed} failed (see Broadcast alerts for the report)` : ""}.`);
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };

  return (
    <div style={{ marginTop: 8, padding: 10, borderRadius: 6, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(212,175,55,0.35)" }}>
      <div style={{ fontSize: 11, letterSpacing: "0.1em", fontWeight: 700, color: "#d4af37", marginBottom: 6 }}>EDIT AND PUSH TO CLIENTS</div>
      <input style={{ ...field, fontWeight: 700, marginBottom: 6 }} value={draft.subject} onChange={(e) => onChange({ ...draft, subject: e.target.value })} aria-label="Title" />
      <textarea style={{ ...field, minHeight: 150, resize: "vertical" }} value={draft.message} onChange={(e) => onChange({ ...draft, message: e.target.value })} aria-label="Message" />
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 6, fontSize: 12 }}>
        <select value={draft.severity} onChange={(e) => onChange({ ...draft, severity: e.target.value as BroadcastMessage["severity"] })} style={{ ...field, width: "auto", padding: "4px 6px" }} aria-label="Severity">
          <option value="urgent">Urgent</option>
          <option value="advisory">Advisory</option>
          <option value="info">Information</option>
        </select>
        {(Object.keys(CHANNEL_LABEL) as Channel[]).map((ch) => (
          <label key={ch} style={{ display: "inline-flex", gap: 4, alignItems: "center", opacity: available[ch] === false ? 0.4 : 1 }} title={available[ch] === false ? "Not set up on this platform" : undefined}>
            <input type="checkbox" disabled={available[ch] === false} checked={channels.includes(ch)} onChange={(e) => setChannels((p) => (e.target.checked ? [...p, ch] : p.filter((c) => c !== ch)))} />
            {CHANNEL_LABEL[ch]}
          </label>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
        {!preview ? (
          <button style={small} disabled={!!busy || !channels.length || draft.subject.trim().length < 3 || draft.message.trim().length < 5} onClick={() => void count()}>
            {busy === "count" ? "Counting…" : "Push to all clients…"}
          </button>
        ) : preview.total > 0 && !preview.over_limit ? (
          <button style={{ ...small, borderColor: "#ff9500", background: "rgba(255,149,0,0.18)", fontWeight: 700 }} disabled={!!busy} onClick={() => void send()}>
            {busy === "send" ? "Sending…" : `Confirm: send to ${preview.total} recipient${preview.total === 1 ? "" : "s"}`}
          </button>
        ) : (
          <span style={{ fontSize: 12, color: "#ff9b9b" }}>{preview.over_limit ? `Over the ${preview.limit}-recipient limit: use the full composer.` : "No client has a destination registered for these channels."}</span>
        )}
        <button style={small} onClick={() => onOpenComposer(draft)} title="Open the broadcast page with this text, to pick particular clients, contact groups or extra addresses">Full composer</button>
        <button style={small} onClick={onClose}>Close</button>
      </div>
      {preview && preview.skipped_total > 0 && <div style={{ fontSize: 11.5, opacity: 0.7, marginTop: 4 }}>{preview.skipped_total} destination(s) skipped by clients' own alert rules or the stop list.</div>}
      {note && <div style={{ fontSize: 12, color: "#9be59b", marginTop: 6 }}>{note}</div>}
      {error && <div style={{ fontSize: 12, color: "#ff9b9b", marginTop: 6 }}>{error}</div>}
    </div>
  );
}
