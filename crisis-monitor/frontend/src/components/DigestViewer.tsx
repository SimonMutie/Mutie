import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type DigestSummary } from "../api";
import AssessmentViewer from "./AssessmentViewer";
import ScenarioStudio from "./ScenarioStudio";
import ElectionAnalysis from "./ElectionAnalysis";
import StyleLibrary from "./StyleLibrary";

/**
 * Daily country digests (backend lib/dailyDigest.ts): yesterday's major security, political and humanitarian
 * developments and the neighbours' main ones, written each morning and sent to the bell at 06:00 Nairobi time.
 * Opened from the bell; earlier days can be picked, printed or saved, and each reader follows or leaves a country.
 */

const regionName = (() => {
  try {
    const d = new Intl.DisplayNames(["en"], { type: "region" });
    return (code: string) => d.of(code) ?? code;
  } catch {
    return (code: string) => code;
  }
})();
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const btn = (on = false): React.CSSProperties => ({
  background: on ? "rgba(212,175,55,0.16)" : "rgba(255,255,255,0.06)",
  border: `1px solid ${on ? "rgba(212,175,55,0.6)" : "rgba(255,255,255,0.18)"}`,
  color: on ? "#f3d77a" : "#e6e9ef",
  borderRadius: 6,
  padding: "6px 11px",
  fontSize: 12.5,
  cursor: "pointer",
  fontFamily: "inherit",
});

export default function DigestViewer({ initialId, isAdmin, onClose }: { initialId?: string | null; isAdmin: boolean; onClose: () => void }) {
  const [list, setList] = useState<DigestSummary[]>([]);
  const [countries, setCountries] = useState<string[]>([]);
  const [available, setAvailable] = useState<{ code: string; name: string }[]>([]);
  // The admin's "write now" panel: which country, which day.
  const [pick, setPick] = useState<string>("SS");
  const [period, setPeriod] = useState<"yesterday" | "today">("yesterday");
  const [id, setId] = useState<string | null>(initialId ?? null);
  const [html, setHtml] = useState<string | null>(null);
  const [pdfData, setPdfData] = useState<import("./digestPdf").DigestPdfData | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareMsg, setShareMsg] = useState("");
  const [current, setCurrent] = useState<DigestSummary | null>(null);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  // The other product: the weekly or monthly analysis report (components/AssessmentViewer.tsx), opened on the kind chosen.
  const [assessments, setAssessments] = useState<null | "week" | "month">(null);
  const [scenarios, setScenarios] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  /** Moves between the three products: the digest (here), the analysis reports and the scenario studio. */
  const [election, setElection] = useState(false);
  const switchTo = (k: "digest" | "week" | "month" | "scenarios" | "election") => {
    setElection(k === "election");
    setScenarios(k === "scenarios");
    setAssessments(k === "week" || k === "month" ? k : null);
  };

  const loadList = useCallback(async () => {
    const r = await api.digests();
    setList(r.digests);
    setCountries(r.countries);
    setAvailable(r.available ?? []);
    return r;
  }, []);

  useEffect(() => {
    loadList()
      .then((r) => {
        if (!initialId) setId(r.digests.find((d) => d.status === "ready" || d.status === "delivered")?.id ?? null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [initialId, loadList]);

  useEffect(() => {
    if (!id) return;
    setHtml(null);
    setError(null);
    api
      .digest(id)
      .then((r) => {
        setCurrent(r.digest);
        setHtml(r.html);
        setPdfData(r.pdf ?? null);
        setShareUrl(r.share ? `${window.location.origin}${r.share}` : null);
        setShareMsg("");
        setFollowing(r.following);
        if (!r.html) setError(r.digest.error ? `This digest could not be written: ${r.digest.error}` : "This digest is still being written.");
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !styleOpen && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, styleOpen]);

  const country = current?.country_code ?? countries[0] ?? "SS";
  useEffect(() => setPick(country), [country]);
  const days = useMemo(() => list.filter((d) => d.status === "ready" || d.status === "delivered"), [list]);
  const nameOf = (code: string) => available.find((a) => a.code === code)?.name ?? regionName(code);
  const fileName = current ? `${(current.country_code === "AFR" ? "Africa" : regionName(current.country_code)).replace(/\s+/g, "_")}_Daily_Digest_${current.day}` : "Daily_Digest";

  const download = () => {
    if (!html) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = `${fileName}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const print = () => frame.current?.contentWindow?.print();
  // Publish a link anyone can open without an account (the same link while it stays active), and copy it.
  const share = async () => {
    if (!current) return;
    setBusy("share");
    try {
      const r = await api.shareDigest(current.id);
      const url = `${window.location.origin}${r.path}`;
      setShareUrl(url);
      await navigator.clipboard?.writeText(url).then(() => setShareMsg("Link copied")).catch(() => setShareMsg(url));
    } catch (e) {
      setShareMsg(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const unshare = async () => {
    if (!current || !window.confirm("Turn this link off? Anyone who has it will no longer be able to open the digest.")) return;
    await api.unshareDigest(current.id).catch(() => undefined);
    setShareUrl(null);
    setShareMsg("Link turned off");
  };
  // The interactive PDF: hover cards and links on the map, every source a link (components/digestPdf.ts).
  const downloadPdf = async () => {
    if (!pdfData) return;
    setBusy("pdf");
    setError(null);
    try {
      const { buildDigestPdf } = await import("./digestPdf");
      const bytes = await buildDigestPdf({ ...pdfData, shareUrl });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      a.download = `${fileName}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {
      setError(`The PDF could not be made: ${e instanceof Error ? e.message : String(e)}`);
    }
    setBusy(null);
  };
  const toggleFollow = async () => {
    setBusy("follow");
    await api.digestFollow(country, !following).then(() => setFollowing(!following)).catch((e) => setError(e instanceof Error ? e.message : String(e)));
    setBusy(null);
  };
  const toggleDaily = async () => {
    setBusy("daily");
    await api.digestCountry(pick, !countries.includes(pick)).then((r) => setCountries(r.countries)).catch((e) => setError(e instanceof Error ? e.message : String(e)));
    setBusy(null);
  };
  const writeNow = async () => {
    setBusy("write");
    setError(null);
    setHtml(null);
    try {
      const r = await api.digestRun(pick, period);
      await loadList();
      setId(r.digest.id);
      if (r.digest.status === "ready" || r.digest.status === "delivered") {
        const fresh = await api.digest(r.digest.id);
        setHtml(fresh.html);
        setPdfData(fresh.pdf ?? null);
        setCurrent(fresh.digest);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };

  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(5,9,18,0.72)", zIndex: 3000, display: "flex", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: 1000, margin: "0 auto", background: "#141b2b", borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", flexWrap: "wrap", color: "#e6e9ef" }}>
          <ProductSwitch current="digest" onPick={(k) => k !== "digest" && switchTo(k)} />
          <select
            value={id ?? ""}
            onChange={(e) => setId(e.target.value || null)}
            style={{ ...btn(), padding: "6px 8px", background: "#1d2638" }}
            aria-label="Digest"
          >
            {!days.length && <option value="">No digests yet</option>}
            {days.map((d) => (
              <option key={d.id} value={d.id}>
                {d.country_code === "AFR" ? "Africa" : nameOf(d.country_code)} — {dayLabel(d.day)}
              </option>
            ))}
          </select>
          <button style={btn(following)} disabled={busy === "follow"} onClick={() => void toggleFollow()} title="Get this country's digest in the bell every day at 06:00 (Nairobi time)">
            {following ? "✓ Following — in my bell at 06:00" : `Get the ${country === "AFR" ? "Africa" : regionName(country)} digest daily`}
          </button>

          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6 }}>
            <button style={btn(true)} disabled={!pdfData || busy === "pdf"} onClick={() => void downloadPdf()} title="A PDF whose map shows each development's details on hover (Adobe Acrobat / Reader) and opens its source on click; every source is a link">
              {busy === "pdf" ? "Making the PDF…" : "Interactive PDF"}
            </button>
            <button style={btn(!!shareUrl)} disabled={!html || busy === "share"} onClick={() => void share()} title="Publish a link anyone can open, no account needed, and copy it">
              {busy === "share" ? "Publishing…" : shareUrl ? "Copy share link" : "Share link"}
            </button>
            {shareUrl && <button style={btn()} onClick={() => void unshare()} title="Turn the published link off">Unpublish</button>}
            {shareMsg && <span style={{ fontSize: 12, color: "#9fb2c8", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shareMsg}</span>}
            <button style={btn()} disabled={!html} onClick={print}>Print</button>
{isAdmin && <button style={btn(styleOpen)} onClick={() => setStyleOpen(true)} title="What the platform has learned about how you write: your rewrites and the articles you admire. Add articles here.">House style</button>}
            <button style={btn()} disabled={!html} onClick={download}>Download</button>
            <button style={btn()} onClick={onClose} aria-label="Close">✕</button>
          </span>
        </div>
        {isAdmin && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)", flexWrap: "wrap", color: "#c9d1dd", fontSize: 12.5, background: "#111827" }}>
            <span style={{ fontSize: 11, letterSpacing: "0.12em", fontWeight: 700, color: "#8b93a3" }}>WRITE NOW</span>
            <TypePicker current="digest" onPick={(k) => k !== "digest" && setAssessments(k)} />
            <select value={pick} onChange={(e) => setPick(e.target.value)} style={{ ...btn(), padding: "6px 8px", background: "#1d2638" }} aria-label="Country">
              {(available.length ? available : [{ code: "SS", name: "South Sudan" }]).map((a) => (
                <option key={a.code} value={a.code}>{a.name}</option>
              ))}
            </select>
            <span style={{ display: "inline-flex" }}>
              {(["yesterday", "today"] as const).map((p) => (
                <button key={p} style={{ ...btn(period === p), borderRadius: p === "yesterday" ? "6px 0 0 6px" : "0 6px 6px 0" }} onClick={() => setPeriod(p)}>
                  {p === "yesterday" ? "Yesterday" : "Today so far"}
                </button>
              ))}
            </span>
            <button style={{ ...btn(true), fontWeight: 700 }} disabled={!!busy} onClick={() => void writeNow()}>
              {busy === "write" ? "Writing…" : "Write the digest"}
            </button>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: 8, cursor: "pointer" }} title="Write this country's digest every morning and send it to its followers at 06:00">
              <input type="checkbox" checked={countries.includes(pick)} disabled={busy === "daily"} onChange={() => void toggleDaily()} />
              Every day at 06:00
            </label>
          </div>
        )}
        <div style={{ flex: 1, background: "#eef0f3", overflow: "hidden" }}>
          {error && <div style={{ padding: 20, color: "#b91c1c", background: "#fff" }}>{error}</div>}
          {!error && !html && busy !== "write" && <div style={{ padding: 20, color: "#5b6573" }}>{id || busy ? "Loading…" : "No digest has been written yet. The first arrives at 06:00."}</div>}
          {busy === "write" && <div style={{ padding: 20, color: "#5b6573" }}>Writing the {nameOf(pick)} digest for {period === "today" ? "today so far" : "yesterday"}: searching, reading and writing takes a minute or two…</div>}
          {html && <iframe ref={frame} title={fileName} srcDoc={html} sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height: "100%", border: 0 }} />}
        </div>
      </div>
      {assessments && <AssessmentViewer isAdmin={isAdmin} initialKind={assessments} initialCountry={pick} onClose={() => setAssessments(null)} onSwitch={switchTo} />}
      {styleOpen && <StyleLibrary onClose={() => setStyleOpen(false)} />}
      {scenarios && <ScenarioStudio isAdmin={isAdmin} initialCountry={pick} onClose={() => setScenarios(false)} onSwitch={switchTo} />}
      {election && <ElectionAnalysis isAdmin={isAdmin} onClose={() => setElection(false)} onSwitch={switchTo} />}
    </div>,
    document.body
  );
}

/**
 * The two products, chosen at the top of both viewers: the daily digest (the day's developments, every morning) and
 * the weekly or monthly analysis report (key-incident map, statistics, strategic context, regions at a glance).
 */
export function ProductSwitch({ current, onPick }: { current: "digest" | "analysis" | "scenarios" | "election"; onPick: (k: "digest" | "week" | "month" | "scenarios" | "election") => void }) {
  const tab = (on: boolean, first: boolean): React.CSSProperties => ({ ...btn(on), borderRadius: first ? "6px 0 0 6px" : "0 6px 6px 0", fontWeight: on ? 700 : 500, padding: "7px 14px" });
  return (
    <span style={{ display: "inline-flex", marginRight: 6 }} role="tablist" aria-label="Report type">
      <button role="tab" aria-selected={current === "digest"} style={tab(current === "digest", true)} onClick={() => onPick("digest")} title="The day's security, political and humanitarian developments, every morning at 06:00">
        📰 Daily digest
      </button>
      <button role="tab" aria-selected={current === "analysis"} style={{ ...tab(current === "analysis", false), borderRadius: 0 }} onClick={() => onPick("week")} title="Weekly or monthly analysis: key-incident map, the period in statistics, strategic context, regions at a glance">
        🛰 Weekly / monthly analysis
      </button>
      <button role="tab" aria-selected={current === "scenarios"} style={{ ...tab(current === "scenarios", false), borderRadius: 0 }} onClick={() => onPick("scenarios")} title="Scenario analysis: plausible futures, impacts, red-team validation, simulation, actions, an exercise pack and live signposts">
        🧭 Scenario analysis
      </button>
      <button role="tab" aria-selected={current === "election"} style={tab(current === "election", false)} onClick={() => onPick("election")} title="Election analysis: political violence and incitement (collected, curated, mapped), the electoral timeline, your own assessments and the key developments">
        🗳 Election analysis
      </button>
    </span>
  );
}

/** What to write: a daily digest, a weekly analysis report or a monthly one. */
export function TypePicker({ current, onPick }: { current: "digest" | "week" | "month"; onPick: (k: "digest" | "week" | "month") => void }) {
  const opts = [["digest", "Daily digest"], ["week", "Weekly analysis"], ["month", "Monthly analysis"]] as const;
  return (
    <span style={{ display: "inline-flex" }} aria-label="What to write">
      {opts.map(([k, label], i) => (
        <button key={k} style={{ ...btn(current === k), borderRadius: i === 0 ? "6px 0 0 6px" : i === opts.length - 1 ? "0 6px 6px 0" : 0, fontWeight: current === k ? 700 : 500 }} onClick={() => onPick(k)}>
          {label}
        </button>
      ))}
    </span>
  );
}
