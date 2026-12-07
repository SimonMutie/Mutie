import { useEffect, useState } from "react";
import { publicDigestApi } from "../api";

/**
 * A daily digest opened from its published link (/shared-digest/<token>), for anyone with the link and no account:
 * the brief itself, full page, with its animated charts and maps and their hover cards, and the interactive PDF.
 */
export default function SharedDigest({ token }: { token: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof publicDigestApi.get>> | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    publicDigestApi.get(token).then((d) => {
      setData(d);
      document.title = `${d.title} — ${d.day}`;
    }).catch(() => setData(null));
  }, [token]);

  if (data === undefined) return <p style={{ padding: "48px 24px", fontFamily: "system-ui", color: "#64707d" }}>Opening the brief…</p>;
  if (data === null || !data.html)
    return (
      <div style={{ padding: "48px 24px", fontFamily: "system-ui", maxWidth: 640 }}>
        <h1 style={{ fontSize: 22 }}>This link is not active</h1>
        <p style={{ color: "#64707d" }}>The brief may have been withdrawn or the link revoked. Ask your Afrilens contact for a current link.</p>
      </div>
    );

  const pdf = async () => {
    if (!data.pdf) return;
    setBusy(true);
    setErr("");
    try {
      const { buildDigestPdf } = await import("./digestPdf");
      const bytes = await buildDigestPdf({ ...data.pdf, shareUrl: window.location.href });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      a.download = `${data.title.replace(/\s+/g, "_")}_${data.day}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", background: "#e8e5dd" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 16px", background: "#0b1726", color: "#fff", fontFamily: "Inter, system-ui, sans-serif", borderBottom: "2px solid #d4af37" }}>
        <b style={{ fontSize: 13, letterSpacing: ".18em", color: "#d4af37" }}>AFRILENS</b>
        <span style={{ fontSize: 13, opacity: 0.85, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{data.title}</span>
        {err && <span style={{ fontSize: 12, color: "#ffb4a8" }}>{err}</span>}
        <button
          onClick={() => void pdf()}
          disabled={busy || !data.pdf}
          style={{ background: "#d4af37", color: "#0b1726", border: 0, borderRadius: 6, padding: "7px 14px", fontWeight: 700, cursor: "pointer", fontSize: 13 }}
        >
          {busy ? "Making the PDF…" : "Download PDF"}
        </button>
      </div>
      <iframe title={data.title} srcDoc={data.html} sandbox="allow-popups allow-popups-to-escape-sandbox" style={{ flex: 1, width: "100%", border: 0 }} />
    </div>
  );
}
