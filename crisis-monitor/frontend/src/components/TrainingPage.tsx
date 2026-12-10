import { useEffect, useMemo, useState } from "react";
import { api, type AuthUser, type Lesson } from "../api";

/**
 * Training: what the Lens has learned from analysts, and teaching it more (backend lib/training.ts).
 *
 * Corrections teach it automatically — moving or removing an incident on the map, rejecting or correcting a row in
 * the daily review. Here an analyst can also teach by hand: a place and where it is, a rule in plain words, a worked
 * example, something that is not an incident, a keyword to watch for, or how far to trust a source. Each lesson shows
 * who taught it and how often it has been used, and can be switched off or deleted. The dataset button exports every
 * review decision, correction and lesson as labelled examples for training a model of Afrilens's own.
 */

const KIND_LABEL: Record<Lesson["kind"], string> = { place: "Place", rule: "Rule", example: "Worked example", not_incident: "Not an incident", keyword: "Keyword", source: "Source rating" };
const KIND_COLOR: Record<Lesson["kind"], string> = { place: "#0ea5e9", rule: "#a855f7", example: "#10b981", not_incident: "#ef4444", keyword: "#f59e0b", source: "#64748b" };

const field: React.CSSProperties = { background: "var(--panel-raised)", border: "1px solid var(--border)", borderRadius: 6, color: "var(--text-primary)", padding: "7px 10px", fontSize: 13, fontFamily: "var(--font-body)" };
const btn: React.CSSProperties = { fontSize: 12.5, padding: "6px 10px", background: "transparent", border: "1px solid var(--border)", borderRadius: 6, color: "var(--text-muted)", cursor: "pointer" };
const primary: React.CSSProperties = { ...btn, background: "var(--signal-dim)", border: "1px solid var(--signal)", color: "var(--text-primary)", fontWeight: 600 };
const label: React.CSSProperties = { fontSize: 11, color: "var(--text-faint)", letterSpacing: "0.04em", display: "block", marginBottom: 3 };

const SUBJECT_HINT: Record<Lesson["kind"], string> = {
  place: "Place name as reports write it (e.g. Al-Hazm)",
  rule: "The rule, in plain words",
  example: "Headline or passage",
  not_incident: "Headline or passage that is not an incident",
  keyword: "Word or phrase",
  source: "Website (e.g. example.com)",
};

function describe(l: Lesson, cats: Record<string, string>): string {
  const d = l.detail;
  switch (l.kind) {
    case "place":
      return `→ ${d.label ?? l.subject} (${Number(d.lat).toFixed(3)}, ${Number(d.lon).toFixed(3)})`;
    case "example":
      return [d.category && `${d.category} ${cats[String(d.category)] ?? ""}`, d.place && `at ${d.place}`, d.note].filter(Boolean).join(" · ");
    case "keyword":
      return d.category ? `${d.category} ${cats[String(d.category)] ?? ""}` : "";
    case "source":
      return d.rating === "muted" ? "Not read" : d.rating === "high" ? "Trusted more" : "Trusted less";
    default:
      return "";
  }
}

export default function TrainingPage({ user, onBack }: { user: AuthUser; onBack: () => void }) {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [cats, setCats] = useState<{ code: string; label: string }[]>([]);
  const [kind, setKind] = useState<string>("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ kind: "rule" as Lesson["kind"], country: "", subject: "", note: "", lat: "", lon: "", label: "", category: "", place: "", rating: "low" });

  const load = () =>
    api
      .getLessons({ kind: kind || undefined, q: q || undefined })
      .then((r) => {
        setLessons(r.lessons);
        setCats(r.categories);
        setErr(null);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const catName = useMemo(() => Object.fromEntries(cats.map((c) => [c.code, c.label])), [cats]);
  const counts = useMemo(() => {
    const n: Record<string, number> = {};
    for (const l of lessons) n[l.kind] = (n[l.kind] ?? 0) + 1;
    return n;
  }, [lessons]);

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const detail: Record<string, unknown> = {};
      if (form.kind === "place") {
        const m = form.lat.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
        const lat = m ? Number(m[1]) : Number(form.lat), lon = m ? Number(m[2]) : Number(form.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Give the place's latitude and longitude (or paste \"lat, lon\" into the latitude box).");
        Object.assign(detail, { lat, lon, label: form.label || form.subject });
      }
      if ((form.kind === "example" || form.kind === "keyword") && form.category) detail.category = form.category;
      if (form.kind === "example" && form.place) detail.place = form.place;
      if (form.kind === "source") detail.rating = form.rating;
      await api.teachLesson({ kind: form.kind, country: form.country || null, subject: form.subject, note: form.note || null, detail });
      setForm((f) => ({ ...f, subject: "", note: "", lat: "", lon: "", label: "", place: "" }));
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function exportData() {
    try {
      const text = await api.trainingDataset();
      const url = URL.createObjectURL(new Blob([text], { type: "application/x-ndjson" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `lens-training-${new Date().toISOString().slice(0, 10)}.jsonl`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  const mayDelete = (l: Lesson) => user.role === "admin" || l.authorId === user.id;

  return (
    <div style={{ padding: "20px 24px", maxWidth: 1200, margin: "0 auto", color: "var(--text-primary)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
        <button style={btn} onClick={onBack}>← Back</button>
        <h2 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 22 }}>Training</h2>
        <span style={{ flex: 1 }} />
        <button style={btn} onClick={exportData} title="Every review decision, correction and lesson as labelled examples (JSON Lines), for training a model of your own">
          Export training dataset
        </button>
      </div>
      <p style={{ margin: "0 0 16px", color: "var(--text-muted)", fontSize: 13, lineHeight: 1.5, maxWidth: 860 }}>
        The Lens learns from your corrections: moving or removing an incident on the map, and rejecting or correcting a row in the daily review, each become a lesson here. Teach it more below. Places are used before any gazetteer; rules and examples are given to the AI with every article they bear on; keywords get items read; muted sources are not read.
      </p>

      <div style={{ background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 10, padding: 14, marginBottom: 18 }}>
        <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 10 }}>Teach the Lens</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
          <div>
            <span style={label}>KIND</span>
            <select style={field} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Lesson["kind"] })}>
              {(Object.keys(KIND_LABEL) as Lesson["kind"][]).map((k) => (
                <option key={k} value={k}>{KIND_LABEL[k]}</option>
              ))}
            </select>
          </div>
          <div>
            <span style={label}>COUNTRY (OPTIONAL)</span>
            <input style={{ ...field, width: 150 }} value={form.country} placeholder="e.g. Kenya" onChange={(e) => setForm({ ...form, country: e.target.value })} />
          </div>
          <div style={{ flex: "1 1 320px" }}>
            <span style={label}>{SUBJECT_HINT[form.kind].toUpperCase()}</span>
            {form.kind === "rule" || form.kind === "example" || form.kind === "not_incident" ? (
              <textarea style={{ ...field, width: "100%", minHeight: 56, resize: "vertical" }} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            ) : (
              <input style={{ ...field, width: "100%" }} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            )}
          </div>
          {form.kind === "place" && (
            <>
              <div>
                <span style={label}>LATITUDE (OR "LAT, LON")</span>
                <input style={{ ...field, width: 150 }} value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} />
              </div>
              <div>
                <span style={label}>LONGITUDE</span>
                <input style={{ ...field, width: 110 }} value={form.lon} onChange={(e) => setForm({ ...form, lon: e.target.value })} />
              </div>
              <div>
                <span style={label}>SHOW AS</span>
                <input style={{ ...field, width: 140 }} value={form.label} placeholder="Display name" onChange={(e) => setForm({ ...form, label: e.target.value })} />
              </div>
            </>
          )}
          {(form.kind === "example" || form.kind === "keyword") && (
            <div>
              <span style={label}>CATEGORY</span>
              <select style={field} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="">—</option>
                {cats.map((c) => (
                  <option key={c.code} value={c.code}>{c.code} · {c.label}</option>
                ))}
              </select>
            </div>
          )}
          {form.kind === "example" && (
            <div>
              <span style={label}>PLACE</span>
              <input style={{ ...field, width: 150 }} value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} />
            </div>
          )}
          {form.kind === "source" && (
            <div>
              <span style={label}>TREAT AS</span>
              <select style={field} value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })}>
                <option value="low">Trust less</option>
                <option value="high">Trust more</option>
                <option value="muted">Do not read</option>
              </select>
            </div>
          )}
          <div style={{ flex: "1 1 200px" }}>
            <span style={label}>NOTE (OPTIONAL)</span>
            <input style={{ ...field, width: "100%" }} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
          <button style={primary} disabled={busy || form.subject.trim().length < 2} onClick={save}>
            {busy ? "Saving…" : "Teach"}
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <button style={kind === "" ? primary : btn} onClick={() => setKind("")}>All ({lessons.length})</button>
        {(Object.keys(KIND_LABEL) as Lesson["kind"][]).map((k) => (
          <button key={k} style={kind === k ? primary : btn} onClick={() => setKind(k)}>
            {KIND_LABEL[k]}{kind === "" && counts[k] ? ` (${counts[k]})` : ""}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <input style={{ ...field, width: 220 }} placeholder="Search lessons" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} />
      </div>
      {err && <div style={{ color: "var(--critical)", fontSize: 13, marginBottom: 10 }}>{err}</div>}

      <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
        {lessons.length === 0 && <div style={{ padding: 18, color: "var(--text-muted)", fontSize: 13 }}>No lessons yet. Corrections on the map and in the daily review will appear here.</div>}
        {lessons.map((l) => (
          <div key={l.id} style={{ display: "flex", gap: 12, padding: "10px 12px", borderBottom: "1px solid var(--border-soft)", opacity: l.active ? 1 : 0.5, alignItems: "flex-start" }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.05em", color: "#fff", background: KIND_COLOR[l.kind], borderRadius: 4, padding: "2px 6px", whiteSpace: "nowrap", marginTop: 2 }}>
              {KIND_LABEL[l.kind].toUpperCase()}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, lineHeight: 1.4 }}>
                {l.subject} {describe(l, catName) && <span style={{ color: "var(--text-muted)" }}>{describe(l, catName)}</span>}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 3 }}>
                {[l.country, l.origin === "correction" ? "learned from a correction" : "taught by hand", l.authorName && `by ${l.authorName}`, new Date(l.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }), `used ${l.uses} time${l.uses === 1 ? "" : "s"}`, l.note].filter(Boolean).join(" · ")}
              </div>
            </div>
            <button style={btn} onClick={() => api.setLessonActive(l.id, !l.active).then(load).catch((e) => setErr(String(e)))}>{l.active ? "Switch off" : "Switch on"}</button>
            {mayDelete(l) && (
              <button style={{ ...btn, color: "var(--critical)" }} onClick={() => window.confirm("Delete this lesson? The Lens will stop using it.") && api.deleteLesson(l.id).then(load).catch((e) => setErr(String(e)))}>
                Delete
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
