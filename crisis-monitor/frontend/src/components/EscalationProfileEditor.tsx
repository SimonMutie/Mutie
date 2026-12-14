import { useEffect, useMemo, useState } from "react";
import { api, type AlertSound, type EscalationProfile, type ProfileCircle, type ProfileCriterion } from "../api";
import { CATEGORIES } from "../categories";
import { playAlertSound, SOUND_LABELS } from "../alertSounds";

/**
 * A client's own definition of escalation (14 Dec 2026): which areas, which categories, what thresholds, what is
 * always flagged, and its own named criteria with their own sound. Afrilens admins edit any client's (Admin → client →
 * Escalation); a client's own admins edit theirs. Its alerts, email and push, and the map's escalation levels for the
 * client's logins all follow it. "Use platform rules" removes it.
 */

// Africa and the Middle East, the platform's coverage.
const COUNTRY_CODES =
  "DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW BH IR IQ IL JO KW LB OM PS QA SA SY TR AE YE".split(" ");
const regionName = (() => {
  try {
    const d = new Intl.DisplayNames(["en"], { type: "region" });
    return (c: string) => d.of(c) ?? c;
  } catch {
    return (c: string) => c;
  }
})();
const COUNTRIES = COUNTRY_CODES.map((code) => ({ code, name: regionName(code) })).sort((a, b) => a.name.localeCompare(b.name));
const SOUNDS: AlertSound[] = ["standard", "aid", "siren", "bell", "pulse"];

const box = { border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: 14, marginBottom: 14 } as const;
const h = { margin: "0 0 4px", fontSize: 14 } as const;
const help = { margin: "0 0 10px", fontSize: 12, opacity: 0.7, lineHeight: 1.45 } as const;
const input = { padding: "5px 8px", fontSize: 12.5, borderRadius: 5, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.25)", color: "inherit" } as const;
const btn = { background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.45)", color: "#bfdbfe", borderRadius: 6, padding: "5px 12px", fontSize: 12.5, cursor: "pointer" } as const;
const lines = (s: string) => s.split(/\n|,/).map((x) => x.trim()).filter(Boolean);

function CountryPicker({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [pick, setPick] = useState("");
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
        {value.length === 0 && <span style={{ fontSize: 12, opacity: 0.6 }}>{placeholder}</span>}
        {value.map((c) => (
          <span key={c} style={{ background: "rgba(255,255,255,0.08)", borderRadius: 12, padding: "2px 8px", fontSize: 12 }}>
            {regionName(c)}{" "}
            <button onClick={() => onChange(value.filter((x) => x !== c))} style={{ background: "none", border: "none", color: "#aaa", cursor: "pointer" }} aria-label={`Remove ${regionName(c)}`}>
              ×
            </button>
          </span>
        ))}
      </div>
      <select
        style={input}
        value={pick}
        onChange={(e) => {
          const c = e.target.value;
          if (c && !value.includes(c)) onChange([...value, c]);
          setPick("");
        }}
      >
        <option value="">Add a country…</option>
        {COUNTRIES.filter((c) => !value.includes(c.code)).map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function CirclesEditor({ value, onChange }: { value: ProfileCircle[]; onChange: (v: ProfileCircle[]) => void }) {
  const set = (i: number, patch: Partial<ProfileCircle>) => onChange(value.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  return (
    <div>
      {value.map((c, i) => (
        <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
          <input style={{ ...input, width: 140 }} value={c.name} placeholder="Name (e.g. Bangui office)" onChange={(e) => set(i, { name: e.target.value })} />
          <input style={{ ...input, width: 90 }} type="number" step="0.0001" value={c.lat} onChange={(e) => set(i, { lat: Number(e.target.value) })} title="Latitude" />
          <input style={{ ...input, width: 90 }} type="number" step="0.0001" value={c.lng} onChange={(e) => set(i, { lng: Number(e.target.value) })} title="Longitude" />
          <input style={{ ...input, width: 70 }} type="number" min={1} value={c.radiusKm} onChange={(e) => set(i, { radiusKm: Number(e.target.value) })} title="Radius (km)" />
          <span style={{ fontSize: 12, opacity: 0.6 }}>km</span>
          <button onClick={() => onChange(value.filter((_, k) => k !== i))} style={{ ...btn, background: "transparent", color: "#fca5a5", borderColor: "rgba(255,80,80,0.4)" }}>
            Remove
          </button>
        </div>
      ))}
      <button style={btn} onClick={() => onChange([...value, { name: "", lat: 0, lng: 0, radiusKm: 50 }])}>
        + Add an area (centre and radius)
      </button>
    </div>
  );
}

function CategoryChecks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
      {CATEGORIES.map((c) => (
        <label key={c.code} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 12.5 }}>
          <input type="checkbox" checked={value.includes(c.code)} onChange={() => onChange(value.includes(c.code) ? value.filter((x) => x !== c.code) : [...value, c.code])} />
          <span style={{ width: 9, height: 9, borderRadius: 5, background: c.color, display: "inline-block" }} />
          {c.label}
        </label>
      ))}
    </div>
  );
}

function SoundPicker({ value, onChange, level }: { value: AlertSound; onChange: (v: AlertSound) => void; level: string }) {
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
      <select style={input} value={value} onChange={(e) => onChange(e.target.value as AlertSound)}>
        {SOUNDS.map((s) => (
          <option key={s} value={s}>
            {SOUND_LABELS[s]}
          </option>
        ))}
      </select>
      <button style={btn} onClick={() => playAlertSound(value, level)} title="Play this sound">
        ▶ Listen
      </button>
    </span>
  );
}

const newCriterion = (): ProfileCriterion => ({
  id: `c${Date.now().toString(36)}`,
  name: "",
  level: "elevated",
  sound: "standard",
  categories: [],
  subcategories: [],
  keywords: [],
  countries: [],
  areas: [],
  minDeaths: 0,
  minSources: 1,
  enabled: true,
});

function CriterionEditor({ c, onChange, onRemove, subs }: { c: ProfileCriterion; onChange: (c: ProfileCriterion) => void; onRemove: () => void; subs: { code: string; label: string }[] }) {
  const set = (patch: Partial<ProfileCriterion>) => onChange({ ...c, ...patch });
  const [kw, setKw] = useState(c.keywords.join("\n"));
  const shownSubs = subs.filter((s) => !c.categories.length || c.categories.some((m) => s.code.startsWith(`${m}-`)));
  return (
    <div style={{ ...box, background: "rgba(255,255,255,0.02)" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
        <input style={{ ...input, flex: 1, minWidth: 220 }} value={c.name} placeholder="Name, e.g. Any protest in Bamako" onChange={(e) => set({ name: e.target.value })} />
        <select style={input} value={c.level} onChange={(e) => set({ level: e.target.value as ProfileCriterion["level"] })}>
          <option value="elevated">Alert as Elevated</option>
          <option value="critical">Alert as Critical</option>
        </select>
        <SoundPicker value={c.sound} onChange={(sound) => set({ sound })} level={c.level} />
        <label style={{ fontSize: 12.5, display: "flex", gap: 4, alignItems: "center" }}>
          <input type="checkbox" checked={c.enabled} onChange={() => set({ enabled: !c.enabled })} /> On
        </label>
        <button onClick={onRemove} style={{ ...btn, background: "transparent", color: "#fca5a5", borderColor: "rgba(255,80,80,0.4)" }}>
          Delete
        </button>
      </div>
      <p style={help}>An incident matches when it meets every condition you fill in. Leave a condition empty to ignore it.</p>
      <div style={{ fontSize: 12.5, marginBottom: 4 }}>Categories</div>
      <CategoryChecks value={c.categories} onChange={(categories) => set({ categories })} />
      <div style={{ fontSize: 12.5, margin: "10px 0 4px" }}>Types (subcategories)</div>
      <select
        style={input}
        value=""
        onChange={(e) => {
          const v = e.target.value;
          if (v && !c.subcategories.includes(v)) set({ subcategories: [...c.subcategories, v] });
        }}
      >
        <option value="">Add a type…</option>
        {shownSubs.map((s) => (
          <option key={s.code} value={s.code}>
            {s.code} {s.label}
          </option>
        ))}
      </select>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
        {c.subcategories.map((code) => (
          <span key={code} style={{ background: "rgba(255,255,255,0.08)", borderRadius: 12, padding: "2px 8px", fontSize: 12 }}>
            {code} {subs.find((s) => s.code === code)?.label ?? ""}{" "}
            <button onClick={() => set({ subcategories: c.subcategories.filter((x) => x !== code) })} style={{ background: "none", border: "none", color: "#aaa", cursor: "pointer" }}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div style={{ fontSize: 12.5, margin: "10px 0 4px" }}>Words (any of them, one per line: a town, a road, a group, a site)</div>
      <textarea style={{ ...input, width: "100%", minHeight: 54, boxSizing: "border-box" }} value={kw} onChange={(e) => setKw(e.target.value)} onBlur={() => set({ keywords: lines(kw) })} />
      <div style={{ fontSize: 12.5, margin: "10px 0 4px" }}>Countries</div>
      <CountryPicker value={c.countries} onChange={(countries) => set({ countries })} placeholder="Any country" />
      <div style={{ fontSize: 12.5, margin: "10px 0 4px" }}>Areas</div>
      <CirclesEditor value={c.areas} onChange={(areas) => set({ areas })} />
      <div style={{ display: "flex", gap: 14, marginTop: 10, flexWrap: "wrap", fontSize: 12.5 }}>
        <label>
          At least <input style={{ ...input, width: 60 }} type="number" min={0} value={c.minDeaths} onChange={(e) => set({ minDeaths: Math.max(0, Number(e.target.value)) })} /> deaths
        </label>
        <label>
          Reported by at least <input style={{ ...input, width: 60 }} type="number" min={1} value={c.minSources} onChange={(e) => set({ minSources: Math.max(1, Number(e.target.value)) })} /> sources
        </label>
      </div>
    </div>
  );
}

export default function EscalationProfileEditor({ clientId, clientName }: { clientId: string; clientName: string }) {
  const [profile, setProfile] = useState<EscalationProfile | null>(null);
  const [custom, setCustom] = useState(false);
  const [subs, setSubs] = useState<{ code: string; label: string }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [kw, setKw] = useState("");

  useEffect(() => {
    let live = true;
    api
      .getEscalationProfile(clientId)
      .then((r) => {
        if (!live) return;
        setProfile(r.profile);
        setCustom(r.custom);
        setKw(r.profile.alwaysFlag.keywords.join("\n"));
      })
      .catch((e: Error) => setMsg({ ok: false, text: e.message }));
    api.getSituationSubcategories().then((r) => live && setSubs(r.items)).catch(() => {});
    return () => {
      live = false;
    };
  }, [clientId]);

  const summary = useMemo(() => {
    if (!profile) return "";
    const where = profile.areas.countries.length || profile.areas.circles.length ? `${[...profile.areas.countries.map(regionName), ...profile.areas.circles.map((c) => c.name || "an area")].join(", ")}` : "everywhere";
    return `Alerts for ${clientName}: ${where}; ${profile.categories.length} categories; ${profile.criteria.filter((c) => c.enabled).length} own criteria.`;
  }, [profile, clientName]);

  if (!profile) return <div style={{ padding: 12, opacity: 0.7 }}>{msg?.text ?? "Loading…"}</div>;
  const set = (patch: Partial<EscalationProfile>) => setProfile({ ...profile, ...patch });

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.saveEscalationProfile(clientId, { ...profile, alwaysFlag: { ...profile.alwaysFlag, keywords: lines(kw) }, criteria: profile.criteria.filter((c) => c.name.trim()) });
      setProfile(r.profile);
      setCustom(true);
      setMsg({ ok: true, text: "Saved. Alerts and the map follow it from the next cycle (within two minutes)." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    if (!window.confirm(`Go back to the platform's rules for ${clientName}? Its own settings and its open alerts from them are removed.`)) return;
    setBusy(true);
    try {
      const r = await api.resetEscalationProfile(clientId);
      setProfile(r.profile);
      setCustom(false);
      setKw("");
      setMsg({ ok: true, text: "Back to the platform's rules." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const t = profile.thresholds;
  return (
    <div style={{ maxWidth: 860 }}>
      <h3 style={{ margin: "0 0 4px" }}>What counts as an escalation</h3>
      <p style={help}>
        {custom ? "This client has its own definition. " : "This client uses the platform's rules. Change anything below and save to give it its own. "}
        Its pop-up alerts and sounds, its email and push alerts, and the escalation levels its logins see on the map all follow it. The incidents themselves are the same for everyone.
      </p>
      <div style={{ fontSize: 12.5, marginBottom: 14, opacity: 0.85 }}>{summary}</div>

      <div style={box}>
        <h4 style={h}>Areas</h4>
        <p style={help}>Only incidents here are alerted. Leave empty for everywhere. Elsewhere, incidents stay on the map as pins.</p>
        <CountryPicker value={profile.areas.countries} onChange={(countries) => set({ areas: { ...profile.areas, countries } })} placeholder="Everywhere" />
        <div style={{ marginTop: 10 }}>
          <CirclesEditor value={profile.areas.circles} onChange={(circles) => set({ areas: { ...profile.areas, circles } })} />
        </div>
      </div>

      <div style={box}>
        <h4 style={h}>Categories that can escalate</h4>
        <p style={help}>Armed conflict escalates on its indicators. Other categories escalate on their toll or reporting (the thresholds below).</p>
        <CategoryChecks value={profile.categories} onChange={(categories) => set({ categories })} />
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5, marginTop: 10 }}>
          <input type="checkbox" checked={profile.deadlyCrime} onChange={() => set({ deadlyCrime: !profile.deadlyCrime })} />
          Crime escalates once it reaches the Elevated death toll (often banditry first read as crime)
        </label>
      </div>

      <div style={box}>
        <h4 style={h}>Thresholds</h4>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10, fontSize: 12.5 }}>
          <label>
            Critical at <input style={{ ...input, width: 70 }} type="number" min={1} value={t.criticalDeaths} onChange={(e) => set({ thresholds: { ...t, criticalDeaths: Math.max(1, Number(e.target.value)) } })} /> deaths
          </label>
          <label>
            Elevated at <input style={{ ...input, width: 70 }} type="number" min={1} value={t.elevatedDeaths} onChange={(e) => set({ thresholds: { ...t, elevatedDeaths: Math.max(1, Number(e.target.value)) } })} /> deaths
          </label>
          <label>
            Elevated when <input style={{ ...input, width: 70 }} type="number" min={1} value={t.elevatedSources} onChange={(e) => set({ thresholds: { ...t, elevatedSources: Math.max(1, Number(e.target.value)) } })} /> sources report it
          </label>
          <label>
            Critical at <input style={{ ...input, width: 70 }} type="number" min={1} max={11} value={t.criticalPostureCount} onChange={(e) => set({ thresholds: { ...t, criticalPostureCount: Math.max(1, Number(e.target.value)) } })} /> kinds of military activity at once
          </label>
        </div>
      </div>

      <div style={box}>
        <h4 style={h}>Always flagged</h4>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5 }}>
          <input type="checkbox" checked={profile.alwaysFlag.abductions} onChange={() => set({ alwaysFlag: { ...profile.alwaysFlag, abductions: !profile.alwaysFlag.abductions } })} />
          Abductions, by anyone
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5, marginTop: 6 }}>
          <input type="checkbox" checked={profile.alwaysFlag.aidWorkers} onChange={() => set({ alwaysFlag: { ...profile.alwaysFlag, aidWorkers: !profile.alwaysFlag.aidWorkers } })} />
          Humanitarian or NGO staff, premises or convoys (with the aid-worker call)
        </label>
        <div style={{ fontSize: 12.5, margin: "10px 0 4px" }}>Your own words, one per line: staff names, offices, sites, convoys, routes. Any mention anywhere is flagged with the aid-worker call.</div>
        <textarea style={{ ...input, width: "100%", minHeight: 70, boxSizing: "border-box" }} value={kw} onChange={(e) => setKw(e.target.value)} />
        <label style={{ fontSize: 12.5, display: "block", marginTop: 6 }}>
          Flag them as{" "}
          <select style={input} value={profile.alwaysFlag.keywordLevel} onChange={(e) => set({ alwaysFlag: { ...profile.alwaysFlag, keywordLevel: e.target.value as "elevated" | "critical" } })}>
            <option value="elevated">Elevated</option>
            <option value="critical">Critical</option>
          </select>
        </label>
      </div>

      <div style={box}>
        <h4 style={h}>Your own alert criteria</h4>
        <p style={help}>Named rules of your own, each with its level and sound: "Any protest in Bamako", "Any incident on the Bangui–Damara road", "Any attack on a gold mine in Haute-Kotto". They apply wherever they say, even outside the areas above.</p>
        {profile.criteria.map((c, i) => (
          <CriterionEditor
            key={c.id}
            c={c}
            subs={subs}
            onChange={(n) => set({ criteria: profile.criteria.map((x, k) => (k === i ? n : x)) })}
            onRemove={() => set({ criteria: profile.criteria.filter((_, k) => k !== i) })}
          />
        ))}
        <button style={btn} onClick={() => set({ criteria: [...profile.criteria, newCriterion()] })}>
          + Add a criterion
        </button>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button style={{ ...btn, background: "rgba(34,197,94,0.15)", borderColor: "rgba(34,197,94,0.5)", color: "#bbf7d0" }} disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save"}
        </button>
        {custom && (
          <button style={{ ...btn, background: "transparent", color: "#fca5a5", borderColor: "rgba(255,80,80,0.4)" }} disabled={busy} onClick={reset}>
            Use the platform's rules
          </button>
        )}
        {msg && <span style={{ fontSize: 12.5, color: msg.ok ? "#86efac" : "#fca5a5" }}>{msg.text}</span>}
      </div>
    </div>
  );
}
