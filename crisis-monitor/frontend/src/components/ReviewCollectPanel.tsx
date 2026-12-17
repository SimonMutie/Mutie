import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { api, type ReviewJob, type ReviewQueue } from "../api";

/**
 * Country-by-country collection for the daily review. Pick countries in the order you want them (Sudan first, then
 * Ethiopia...), choose how far back to look, and start: each country is searched (news, the platform's feeds and
 * Telegram), every report is read in full by the AI and coded into the spreadsheet's columns, reports of the same
 * incident are merged, Telegram-only incidents are checked against the news, and each row gets a reliability grade.
 * Work carries on in the background; while this page is open it also runs from here, which is faster.
 */

const btn: CSSProperties = { padding: "5px 11px", fontSize: 12, cursor: "pointer", border: "1px solid #bbb", background: "#f6f6f6", borderRadius: 4 };
const chip: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 12, background: "#eef2f7", border: "1px solid #cbd5e1", fontSize: 12 };
const STATUS_TEXT: Record<ReviewJob["status"], string> = { queued: "Waiting", searching: "Searching", reading: "Reading", done: "Done", cancelled: "Cancelled" };
const active = (j: ReviewJob) => j.status === "queued" || j.status === "searching" || j.status === "reading";

export default function ReviewCollectPanel({ onNewRows, onView, viewing }: { onNewRows: (batchDate: string | null) => void; onView: (job: ReviewJob) => void; viewing: string | null }) {
  const [queue, setQueue] = useState<ReviewQueue | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [hours, setHours] = useState(24);
  const [error, setError] = useState<string | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);
  const [daily, setDaily] = useState<string[] | null>(null);
  const [dailyReads, setDailyReads] = useState<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [taxNames, setTaxNames] = useState<string[]>([]);
  const [taxRun, setTaxRun] = useState<{ done: number; left: number; busy: boolean; note: string | null }>({ done: 0, left: 0, busy: false, note: null });
  useEffect(() => {
    api.stagingTaxonomies().then((t) => setTaxNames(t.map((x) => x.name))).catch(() => setTaxNames([]));
  }, []);
  const lastProcessed = useRef<string>("");

  const load = useCallback(async () => {
    try {
      const q = await api.reviewQueue();
      setQueue(q);
      setDaily((d) => d ?? q.settings.dailyCountries);
      setDailyReads((r) => r ?? q.settings.dailyReads);
      // New rows have arrived: tell the review to reload.
      const sig = q.jobs.map((j) => `${j.id}:${j.incidents}:${j.merged}:${j.corroborated}`).join("|");
      if (lastProcessed.current && sig !== lastProcessed.current) onNewRows(q.jobs.find(active)?.batch_date ?? q.jobs[0]?.batch_date ?? null);
      lastProcessed.current = sig;
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the collection queue.");
    }
  }, [onNewRows]);
  useEffect(() => { void load(); }, [load]);

  // While anything is queued, push the work along from here, one step at a time, and refresh the progress.
  const running = !!queue?.jobs.some(active);
  useEffect(() => {
    if (!running) return;
    let live = true;
    const loop = async () => {
      while (live) {
        try {
          const r = await api.reviewAdvance();
          setStopped(r.stopped);
          await load();
          if (r.stopped) await new Promise((res) => setTimeout(res, 60_000));
          else if (r.processed === 0) await new Promise((res) => setTimeout(res, 5_000));
        } catch {
          await new Promise((res) => setTimeout(res, 15_000));
        }
      }
    };
    void loop();
    return () => { live = false; };
  }, [running, load]);

  const name = (code: string) => queue?.countries.find((c) => c.code === code)?.name ?? code;
  const start = async () => {
    setError(null);
    try {
      const r = await api.reviewQueueCountries(picked, hours);
      setPicked([]);
      if (r.queued < picked.length) setError("Countries already being collected were left in the queue as they are.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start.");
    }
  };
  const saveDaily = async () => {
    if (!daily || dailyReads == null) return;
    try {
      await api.reviewSaveSettings({ dailyCountries: daily, dailyReads });
      setShowSettings(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    }
  };

  /** Saves the taxonomy choices straight away (they are a switch and a list, not a form). */
  const saveTaxonomy = async (patch: { useTaxonomy?: boolean; taxonomy?: string | null }) => {
    if (!queue) return;
    try {
      await api.reviewSaveSettings({ dailyCountries: queue.settings.dailyCountries, dailyReads: queue.settings.dailyReads, ...patch });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    }
  };
  /** Codes every pending row not yet in the Afrilens taxonomy, eight at a time, until none are left. */
  const codeAll = async () => {
    setTaxRun({ done: 0, left: 0, busy: true, note: null });
    let done = 0;
    try {
      for (;;) {
        const r = await api.reviewTaxonomyFill({});
        done += r.coded;
        setTaxRun({ done, left: r.remaining, busy: r.remaining > 0 && r.coded > 0, note: null });
        if (r.coded) onNewRows(null);
        if (!r.remaining || !r.coded) break;
      }
      setTaxRun((t) => ({ ...t, busy: false, note: done ? `Filled ${done} row${done === 1 ? "" : "s"}: taxonomy, locations, category, counts and reliability.` : "Every pending row is already filled." }));
    } catch (e) {
      setTaxRun((t) => ({ ...t, busy: false, note: e instanceof Error ? e.message : "Coding stopped." }));
    }
  };

  const picker = (value: string[], set: (v: string[]) => void, placeholder: string) => (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      {value.map((code, i) => (
        <span key={code} style={chip}>
          <b>{i + 1}.</b> {name(code)}
          {i > 0 && <button title="Earlier" style={{ border: "none", background: "none", cursor: "pointer", padding: 0 }} onClick={() => set([...value.slice(0, i - 1), code, value[i - 1], ...value.slice(i + 1)])}>↑</button>}
          <button title="Remove" style={{ border: "none", background: "none", cursor: "pointer", padding: 0, color: "#991b1b" }} onClick={() => set(value.filter((c) => c !== code))}>✕</button>
        </span>
      ))}
      <select value="" onChange={(e) => e.target.value && set([...value, e.target.value])} style={{ padding: 4 }}>
        <option value="">{placeholder}</option>
        {["Africa", "Middle East", ...[...new Set((queue?.countries ?? []).map((c) => c.region))].filter((r) => r !== "Africa" && r !== "Middle East").sort()].map((region) => (
          <optgroup key={region} label={region}>
            {queue?.countries.filter((c) => c.region === region && !value.includes(c.code)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  );

  const jobs = queue?.jobs ?? [];
  const shown = [...jobs.filter(active), ...jobs.filter((j) => !active(j)).slice(0, 6)];

  return (
    <div style={{ border: "1px solid #d4d4d8", borderRadius: 6, padding: 10, marginBottom: 12, background: "#fafafa" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <b style={{ fontSize: 13 }}>Collect incidents by country</b>
        <span style={{ color: "#666", fontSize: 12 }}>
          All security incidents — conflict, terrorism, crime, police action and arrests, protests, political and intercommunal violence, kidnappings, attacks on aid, health, education and infrastructure, access constraints.
        </span>
      </div>
      {picker(picked, setPicked, picked.length ? "+ add another country" : "Choose a country…")}
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
        <label style={{ fontSize: 12 }}>
          Look back{" "}
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))} style={{ padding: 3 }}>
            <option value={24}>24 hours</option>
            <option value={48}>2 days</option>
            <option value={72}>3 days</option>
            <option value={168}>7 days</option>
          </select>
        </label>
        <button style={{ ...btn, background: picked.length ? "#1d4ed8" : "#f6f6f6", color: picked.length ? "#fff" : "#888", borderColor: "#1d4ed8" }} disabled={!picked.length} onClick={() => void start()}>
          Collect {picked.length ? picked.map(name).join(", then ") : ""}
        </button>
        <span style={{ flex: 1 }} />
        {queue && <span style={{ fontSize: 12, color: "#555" }}>AI readings today: {queue.readsToday} of {queue.settings.dailyReads}</span>}
        <button style={btn} onClick={() => setShowSettings((v) => !v)}>Daily countries…</button>
      </div>

      {showSettings && daily && (
        <div style={{ marginTop: 10, padding: 8, border: "1px dashed #bbb", borderRadius: 4, background: "#fff" }}>
          <div style={{ fontSize: 12, color: "#555", marginBottom: 6 }}>Collected automatically every morning (after 03:00 UTC, 06:00 Nairobi), last 24 hours, in this order.</div>
          {picker(daily, setDaily, "+ add a country")}
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
            <label style={{ fontSize: 12 }}>
              AI readings a day{" "}
              <input type="number" min={0} max={2000} value={dailyReads ?? 0} onChange={(e) => setDailyReads(Number(e.target.value))} style={{ width: 70, padding: 3 }} />
            </label>
            <span style={{ fontSize: 11.5, color: "#777" }}>Each article or post read is one; Telegram checks may add one or two more.</span>
            <span style={{ flex: 1 }} />
            <button style={btn} onClick={() => void saveDaily()}>Save</button>
          </div>
        </div>
      )}

      {queue && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8, padding: "6px 8px", borderRadius: 4, background: "#eef6f2", border: "1px solid #b7dcc8", fontSize: 12 }}>
          <b>Afrilens taxonomy</b>
          <label style={{ display: "inline-flex", gap: 4, alignItems: "center" }} title="Sector, Actor, Operation, Tactic, Severity, Target, Interest Group, Actual Main Victim and Intended Primary Target, in the values Afrilens uses">
            <input type="checkbox" checked={queue.settings.useTaxonomy !== false} onChange={(e) => void saveTaxonomy({ useTaxonomy: e.target.checked })} />
            Fill every new incident from it (taxonomy, locations, category, reliability)
          </label>
          <label>
            Written taxonomy{" "}
            <select value={queue.settings.taxonomy ?? ""} onChange={(e) => void saveTaxonomy({ taxonomy: e.target.value || null })} style={{ padding: 3 }}>
              <option value="">None: Afrilens's own values (learned, or built in)</option>
              {taxNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button style={{ ...btn, background: "#166534", color: "#fff", borderColor: "#166534" }} disabled={taxRun.busy} onClick={() => void codeAll()}>
            {taxRun.busy ? `Filling… ${taxRun.done} done, ${taxRun.left} to go` : "Fill blank columns now"}
          </button>
          <button
            style={btn}
            title="Rebuild what the Lens has learned from the incident database (after importing a large batch of coded incidents)"
            onClick={() => void api.reviewTaxonomyRelearn().then((r) => setTaxRun((t) => ({ ...t, note: r.learned ? "Relearned the taxonomy from Afrilens's incidents." : "Too few coded Afrilens incidents in the database to learn from, so the built-in Afrilens taxonomy (from the Kenya spreadsheet) is used." }))).catch(() => undefined)}
          >
            Relearn
          </button>
          {taxRun.note && <span style={{ color: /could not|stopped|AI did not/i.test(taxRun.note) ? "#991b1b" : "#166534" }}>{taxRun.note}</span>}
        </div>
      )}

      {error && <div style={{ color: "#991b1b", fontSize: 12, marginTop: 6 }}>{error}</div>}
      {stopped && running && <div style={{ color: "#a16207", fontSize: 12, marginTop: 6 }}>Paused: {stopped}.</div>}

      {shown.length > 0 && (
        <table style={{ width: "100%", marginTop: 10, fontSize: 12, borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", color: "#555" }}>
              <th style={{ padding: "3px 6px" }}>Country</th><th>Window</th><th>Status</th><th style={{ width: "28%" }}>Progress</th><th>New incidents</th><th>Merged</th><th>Telegram confirmed</th><th /><th />
            </tr>
          </thead>
          <tbody>
            {shown.map((j) => {
              const pct = j.candidates ? Math.round((j.processed / j.candidates) * 100) : j.status === "done" ? 100 : 0;
              return (
                <tr key={j.id} style={{ borderTop: "1px solid #e5e7eb" }}>
                  <td style={{ padding: "4px 6px" }}>
                    <b>{j.country_name}</b> {j.origin === "daily" && <span style={{ color: "#777" }}>(daily)</span>}
                  </td>
                  <td>{j.hours >= 48 ? `${j.hours / 24} days` : `${j.hours} h`}</td>
                  <td>{STATUS_TEXT[j.status]}</td>
                  <td title={j.note ?? ""}>
                    <div style={{ height: 6, background: "#e5e7eb", borderRadius: 3, overflow: "hidden" }}>
                      <div style={{ width: `${pct}%`, height: "100%", background: j.status === "cancelled" ? "#9ca3af" : "#1d4ed8" }} />
                    </div>
                    <span style={{ color: "#666" }}>{j.candidates ? `${j.processed} of ${j.candidates} reports read` : j.status === "queued" ? "in the queue" : j.status === "searching" ? "searching…" : "nothing found"}{j.failed ? ` · ${j.failed} failed` : ""}{j.skipped ? ` · ${j.skipped} unreadable` : ""}</span>
                    {j.note && <div style={{ color: "#888", fontSize: 11 }}>{j.note.replace("Found:", "Sources:").replace(/\bwire\b/, "Lens feeds").replace("africa-wire", "African outlets").replace("bing", "news search").replace("gdelt", "GDELT")}</div>}
                  </td>
                  <td>{j.incidents}</td>
                  <td>{j.merged}</td>
                  <td>{j.corroborated}</td>
                  <td>
                    {j.incidents + j.merged > 0 && (
                      <button
                        style={{ ...btn, padding: "1px 9px", background: viewing === j.id ? "#1d4ed8" : "#eef2ff", color: viewing === j.id ? "#fff" : "#1d4ed8", borderColor: "#1d4ed8", fontWeight: 600 }}
                        onClick={() => onView(j)}
                      >
                        {viewing === j.id ? "Showing" : "View incidents"}
                      </button>
                    )}
                  </td>
                  <td>{active(j) && <button style={{ ...btn, padding: "1px 7px" }} onClick={() => void api.reviewCancel(j.id).then(load)}>Stop</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
