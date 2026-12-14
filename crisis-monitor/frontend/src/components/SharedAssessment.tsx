import { useEffect, useRef, useState } from "react";
import { publicAssessmentApi, publicElectionApi, publicElectionLiveApi } from "../api";

/**
 * A weekly or monthly assessment opened from its published link (/shared-assessment/<token>), for anyone with the
 * link and no account: the report full page, animated, with its maps and hover cards, and its PDF in the same design.
 */
export default function SharedAssessment({ token, source = "assessment" }: { token: string; source?: "assessment" | "election" | "election-live" }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof publicAssessmentApi.get>> | null | undefined>(undefined);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    (source === "election-live" ? publicElectionLiveApi : source === "election" ? publicElectionApi : publicAssessmentApi)
      .get(token)
      .then((d) => {
        setData(d);
        document.title = `${d.title} — ${d.from} to ${d.to}`;
      })
      .catch(() => setData(null));
  }, [token, source]);

  if (data === undefined) return <p style={{ padding: "48px 24px", fontFamily: "system-ui", color: "#64707d" }}>Opening the assessment…</p>;
  if (data === null || !data.html)
    return (
      <div style={{ padding: "48px 24px", fontFamily: "system-ui", maxWidth: 640 }}>
        <h1 style={{ fontSize: 22 }}>This link is not active</h1>
        <p style={{ color: "#64707d" }}>The assessment may have been withdrawn or the link revoked. Ask your Afrilens contact for a current link.</p>
      </div>
    );
  const pdf = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", background: "#0d1b2a" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 16px", color: "#e6e9ef", fontFamily: "Inter, system-ui, sans-serif", fontSize: 13 }}>
        <b style={{ color: "#c9a227", letterSpacing: "0.16em", fontSize: 11 }}>AFRILENS · THE LENS</b>
        <span style={{ flex: 1 }}>{data.title}</span>
        <button onClick={pdf} title="In the print window choose “Save as PDF” (A4; keep background graphics on)" style={{ background: "rgba(212,175,55,0.16)", border: "1px solid rgba(212,175,55,0.6)", color: "#f3d77a", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5 }}>
          PDF (as designed)
        </button>
      </div>
      <iframe ref={frame} title={data.title} srcDoc={data.html} sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox" style={{ flex: 1, width: "100%", border: 0, background: "#fff" }} />
    </div>
  );
}
