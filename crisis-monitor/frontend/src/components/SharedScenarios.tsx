import { useEffect, useRef, useState } from "react";
import { publicScenarioApi } from "../api";

/** A scenario study opened from its published link (/shared-scenarios/<token>), for anyone with the link. */
export default function SharedScenarios({ token }: { token: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof publicScenarioApi.get>> | null | undefined>(undefined);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    publicScenarioApi
      .get(token)
      .then((d) => {
        setData(d);
        document.title = d.title;
      })
      .catch(() => setData(null));
  }, [token]);
  if (data === undefined) return <p style={{ padding: "48px 24px", fontFamily: "system-ui", color: "#64707d" }}>Opening the study…</p>;
  if (data === null || !data.html)
    return (
      <div style={{ padding: "48px 24px", fontFamily: "system-ui", maxWidth: 640 }}>
        <h1 style={{ fontSize: 22 }}>This link is not active</h1>
        <p style={{ color: "#64707d" }}>The study may have been withdrawn or the link revoked. Ask your Afrilens contact for a current link.</p>
      </div>
    );
  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", background: "#0d1b2a" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 16px", color: "#e6e9ef", fontFamily: "Inter, system-ui, sans-serif", fontSize: 13 }}>
        <b style={{ color: "#c9a227", letterSpacing: "0.16em", fontSize: 11 }}>AFRILENS · THE LENS</b>
        <span style={{ flex: 1 }}>{data.title}</span>
        <button onClick={() => { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); }} title="In the print window choose “Save as PDF”" style={{ background: "rgba(212,175,55,0.16)", border: "1px solid rgba(212,175,55,0.6)", color: "#f3d77a", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5 }}>
          PDF (as designed)
        </button>
      </div>
      <iframe ref={frame} title={data.title} srcDoc={data.html} sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox" style={{ flex: 1, width: "100%", border: 0, background: "#fff" }} />
    </div>
  );
}
