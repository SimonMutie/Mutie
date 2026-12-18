import { GLOBAL_COUNTRIES, coverageRegion } from "../lib/globalCoverage";
import { Hono } from "hono";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { queryBulkEvents } from "../connectors/gdeltBulk";

/**
 * Real-data HUD status feeds — not map layers, but the same status-ticker
 * concept the reference platform's own GlobalStatusBar + MarketsPanel + space-weather HUD
 * readout show (exchange open/closed dots, a CVE count, Kp index, a handful
 * of commodity/crypto quotes). Split out of liveLayers.ts because the
 * response shapes here aren't GeoJSON FeatureCollections.
 *
 * Two things the reference platform's own source has routes for were deliberately left out
 * after checking its actual frontend (not just its API folder):
 *  - /api/air-quality and /api/frontlines exist as backend routes in
 *    The reference platform's repo but nothing in its own UI ever fetches either one
 *    (confirmed via a full grep of its page/components) — they're dead
 *    routes, not a real shipped feature, so there's nothing to "match"
 *    here by building them.
 *  - Even if Frontlines were wired up, DeepState Map's own license
 *    requires prior approval for any commercial use of its API — the same
 *    kind of blocker ACLED was earlier this session.
 *  - the reference platform's Markets panel scrapes Yahoo Finance's undocumented endpoints,
 *    which violates Yahoo's ToS for a commercial product, and the reference platform's
 *    Country Risk numbers are a hardcoded editorial table, not live data.
 *    Both are rebuilt below from sources actually licensed for this: WTI
 *    crude oil and Henry Hub natural gas are U.S. government (EIA) series
 *    via FRED (public domain, commercial use permitted with attribution —
 *    verified directly against FRED's own Terms of Use); BTC/ETH via
 *    CoinGecko (its API Terms permit charging for products that
 *    incorporate the API); the exchange calendar is computed locally, not
 *    fetched. Gold/silver/wheat and individual equities were dropped
 *    rather than faked — FRED's precious-metal series are owned by ICE
 *    Benchmark Administration/LBMA and require separate permission beyond
 *    personal use, and no free stock-quote API with a verified
 *    commercial-safe free tier (Alpha Vantage, Twelve Data both
 *    explicitly restrict their free tier to personal/internal use) was
 *    found. The "risk" ticker below is a real computed index (live GDELT
 *    incident counts + live USGS earthquake activity per country, both
 *    already-built Lens feeds), not a re-hosting of the reference platform's invented
 *    numbers.
 */
export const globalStatusRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();

globalStatusRouter.use("*", requireAuth);

const CACHE_TTL_SECONDS = 300;

async function cachedJson<T>(request: Request, build: () => Promise<T>, ttlSeconds: number | ((body: T) => number) = CACHE_TTL_SECONDS): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  let body: T;
  try {
    body = await build();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: "Upstream feed unavailable", detail: message }, { status: 502 });
  }

  const ttl = typeof ttlSeconds === "function" ? ttlSeconds(body) : ttlSeconds;
  const response = Response.json(body, { headers: { "Cache-Control": `public, max-age=${ttl}` } });
  await cache.put(cacheKey, response.clone());
  return response;
}

/** NOAA SWPC — fully public U.S. government space-weather data, no key. */
globalStatusRouter.get("/space-weather", async (c) => {
  return cachedJson(
    c.req.raw,
    async () => {
      const [kpRes, alertsRes] = await Promise.allSettled([
        fetch("https://services.swpc.noaa.gov/json/planetary_k_index_1m.json", { signal: AbortSignal.timeout(8000) }),
        fetch("https://services.swpc.noaa.gov/json/alerts.json", { signal: AbortSignal.timeout(8000) }),
      ]);

      let kpIndex = 0;
      let kpTimestamp: string | null = null;
      if (kpRes.status === "fulfilled" && kpRes.value.ok) {
        const data = (await kpRes.value.json()) as Array<{ kp_index?: string; Kp?: string; time_tag?: string }>;
        const latest = data[data.length - 1];
        if (latest) {
          kpIndex = Number.parseFloat(latest.kp_index ?? latest.Kp ?? "0") || 0;
          kpTimestamp = latest.time_tag ?? null;
        }
      }

      let stormLevel = "Quiet";
      let stormColor = "#00E676";
      if (kpIndex >= 8) { stormLevel = "Extreme (G5)"; stormColor = "#FF1744"; }
      else if (kpIndex >= 7) { stormLevel = "Severe (G4)"; stormColor = "#FF3D3D"; }
      else if (kpIndex >= 6) { stormLevel = "Strong (G3)"; stormColor = "#FF9500"; }
      else if (kpIndex >= 5) { stormLevel = "Moderate (G2)"; stormColor = "#FFD700"; }
      else if (kpIndex >= 4) { stormLevel = "Minor (G1)"; stormColor = "#FFD700"; }
      else if (kpIndex >= 3) { stormLevel = "Unsettled"; stormColor = "#D4AF37"; }

      const alerts: Array<{ id: string; issuedAt: string | null; message: string }> = [];
      if (alertsRes.status === "fulfilled" && alertsRes.value.ok) {
        const data = (await alertsRes.value.json()) as Array<{ product_id?: string; issue_datetime?: string; message?: string }>;
        for (const a of data.slice(0, 10)) {
          alerts.push({ id: a.product_id ?? `alert-${Date.now()}`, issuedAt: a.issue_datetime ?? null, message: (a.message ?? "").slice(0, 200) });
        }
      }

      return { kpIndex, stormLevel, stormColor, kpTimestamp, alerts, fetchedAt: new Date().toISOString() };
    },
    600
  );
});

/** CISA's Known Exploited Vulnerabilities catalog — authoritative US
 *  government source, public domain, no key, updated as CISA adds entries. */
globalStatusRouter.get("/cyber-threats", async (c) => {
  return cachedJson(c.req.raw, async () => {
    const res = await fetch("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`CISA KEV feed returned ${res.status}`);
    const data = (await res.json()) as {
      vulnerabilities?: Array<{ cveID: string; vulnerabilityName: string; vendorProject: string; product: string; dateAdded: string; dueDate: string }>;
    };
    const all = data.vulnerabilities ?? [];
    const recent = all
      .filter((v) => (Date.now() - new Date(v.dateAdded).getTime()) / 86_400_000 <= 30)
      .slice(0, 15)
      .map((v) => ({
        id: v.cveID,
        name: v.vulnerabilityName,
        vendor: v.vendorProject,
        product: v.product,
        dateAdded: v.dateAdded,
        dueDate: v.dueDate,
        source: "CISA KEV",
      }));
    return { recentCount: recent.length, catalogTotal: all.length, vulnerabilities: recent, fetchedAt: new Date().toISOString() };
  });
});

const EXCHANGES = [
  { name: "NYSE", tz: "America/New_York", open: 9.5, close: 16, country: "US" },
  { name: "NASDAQ", tz: "America/New_York", open: 9.5, close: 16, country: "US" },
  { name: "LSE", tz: "Europe/London", open: 8, close: 16.5, country: "GB" },
  { name: "TSE", tz: "Asia/Tokyo", open: 9, close: 15, country: "JP" },
  { name: "SSE", tz: "Asia/Shanghai", open: 9.5, close: 15, country: "CN" },
  { name: "HKEX", tz: "Asia/Hong_Kong", open: 9.5, close: 16, country: "HK" },
  { name: "FRA", tz: "Europe/Berlin", open: 8, close: 20, country: "DE" },
  { name: "ASX", tz: "Australia/Sydney", open: 10, close: 16, country: "AU" },
];

function isExchangeOpen(ex: (typeof EXCHANGES)[number]): boolean {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", { timeZone: ex.tz, hour: "numeric", minute: "numeric", hour12: false, weekday: "short" });
    const parts = formatter.formatToParts(new Date());
    const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
    if (["Sat", "Sun"].includes(weekday)) return false;
    const hour = Number.parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10);
    const minute = Number.parseInt(parts.find((p) => p.type === "minute")?.value ?? "0", 10);
    const decimal = hour + minute / 60;
    return decimal >= ex.open && decimal < ex.close;
  } catch {
    return false;
  }
}

/** FRED series IDs used below are U.S. government (EIA) data, verified
 *  directly against FRED's Terms of Use as not requiring third-party
 *  permission — unlike FRED's precious-metal series, which are
 *  ICE Benchmark Administration/LBMA owned. */
const FRED_SERIES: { id: string; label: string; unit: string }[] = [
  { id: "DCOILWTICO", label: "WTI Crude Oil", unit: "$/bbl" },
  { id: "DHHNGSP", label: "Henry Hub Natural Gas", unit: "$/MMBtu" },
];

async function fetchFredSeries(seriesId: string, apiKey: string): Promise<{ value: number; date: string; changePercent: number | null } | null> {
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=2`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const data = (await res.json()) as { observations?: Array<{ date: string; value: string }> };
  const obs = (data.observations ?? []).filter((o) => o.value !== ".");
  if (obs.length === 0) return null;
  const latest = Number.parseFloat(obs[0].value);
  const prev = obs[1] ? Number.parseFloat(obs[1].value) : null;
  const changePercent = prev ? ((latest - prev) / prev) * 100 : null;
  return { value: latest, date: obs[0].date, changePercent };
}

async function fetchCoinGeckoCrypto(): Promise<Record<string, { price: number; changePercent: number }>> {
  const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true", {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return {};
  const data = (await res.json()) as Record<string, { usd: number; usd_24h_change: number }>;
  const out: Record<string, { price: number; changePercent: number }> = {};
  if (data.bitcoin) out.Bitcoin = { price: data.bitcoin.usd, changePercent: data.bitcoin.usd_24h_change ?? 0 };
  if (data.ethereum) out.Ethereum = { price: data.ethereum.usd, changePercent: data.ethereum.usd_24h_change ?? 0 };
  return out;
}

/** Exchange calendar (computed, no licensing concern) + WTI/Henry Hub via
 *  FRED (EIA-sourced, commercial-safe) + BTC/ETH via CoinGecko. No
 *  individual equities or precious metals — see the file-level comment for
 *  why those were dropped rather than faked. Requires FRED_API_KEY (free,
 *  register at fred.stlouisfed.org/docs/api/api_key.html); returns the
 *  exchange/crypto data with commodities omitted if unset. */
globalStatusRouter.get("/markets", async (c) => {
  return cachedJson(c.req.raw, async () => {
    const exchanges = EXCHANGES.map((ex) => ({ name: ex.name, country: ex.country, open: isExchangeOpen(ex) }));
    const openCount = exchanges.filter((e) => e.open).length;

    const fredKey = c.env.FRED_API_KEY;
    const commodities: Record<string, { value: number; unit: string; date: string; changePercent: number | null }> = {};
    if (fredKey) {
      const results = await Promise.allSettled(FRED_SERIES.map((s) => fetchFredSeries(s.id, fredKey)));
      results.forEach((r, i) => {
        if (r.status === "fulfilled" && r.value) {
          commodities[FRED_SERIES[i].label] = { ...r.value, unit: FRED_SERIES[i].unit };
        }
      });
    }

    let crypto: Record<string, { price: number; changePercent: number }> = {};
    try {
      crypto = await fetchCoinGeckoCrypto();
    } catch {
      crypto = {};
    }

    return {
      exchanges,
      openCount,
      commodities,
      commoditiesAvailable: Boolean(fredKey),
      crypto,
      fetchedAt: new Date().toISOString(),
    };
  });
});

/** One row of the Markets board: latest value, change over the last step, and a short history for the sparkline. */
interface BoardRow { key: string; label: string; value: number; changePercent: number | null; /** Change in the value itself, used for rates (percentage points). */ change?: number; series: number[]; unit?: string }

const FX_SYMBOLS = ["EUR", "GBP", "JPY", "CHF", "CNY", "ZAR", "TRY", "INR", "BRL", "CAD", "AUD", "MXN"];

/** ECB reference rates through Frankfurter (keyless, free). Shown as units of foreign currency per US dollar. */
async function fetchFxBoard(): Promise<BoardRow[]> {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const end = new Date();
  const start = new Date(end.getTime() - 45 * 86_400_000);
  const res = await fetch(`https://api.frankfurter.dev/v1/${day(start)}..${day(end)}?base=USD&symbols=${FX_SYMBOLS.join(",")}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return [];
  const data = (await res.json()) as { rates?: Record<string, Record<string, number>> };
  const dates = Object.keys(data.rates ?? {}).sort();
  const rows: BoardRow[] = [];
  for (const sym of FX_SYMBOLS) {
    const series = dates.map((d) => data.rates![d][sym]).filter((v) => typeof v === "number");
    if (series.length < 2) continue;
    const last = series[series.length - 1];
    const prev = series[series.length - 2];
    rows.push({ key: sym, label: `USD/${sym}`, value: last, changePercent: ((last - prev) / prev) * 100, series: series.slice(-30) });
  }
  return rows;
}

/** CoinGecko top coins with 7-day sparklines. */
async function fetchCryptoBoard(): Promise<BoardRow[]> {
  const res = await fetch("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=12&page=1&sparkline=true&price_change_percentage=24h", { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return [];
  const data = (await res.json()) as { id: string; symbol: string; name: string; current_price: number; price_change_percentage_24h: number | null; sparkline_in_7d?: { price: number[] } }[];
  return data.map((c) => ({ key: c.id, label: `${c.name} (${c.symbol.toUpperCase()})`, value: c.current_price, changePercent: c.price_change_percentage_24h ?? null, series: (c.sparkline_in_7d?.price ?? []).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 40)) === 0) }));
}

const BOARD_FRED: { id: string; label: string; unit: string }[] = [
  { id: "DCOILBRENTEU", label: "Brent crude", unit: "$/bbl" },
  { id: "DCOILWTICO", label: "WTI crude", unit: "$/bbl" },
  { id: "DHHNGSP", label: "Henry Hub gas", unit: "$/MMBtu" },
  { id: "DGASNYH", label: "NY Harbor gasoline", unit: "$/gal" },
  { id: "DDFUELNYH", label: "NY Harbor diesel", unit: "$/gal" },
];

/** US Treasury yields and the Fed's dollar index, from the Federal Reserve through FRED (U.S. government data). */
const RATES_FRED: { id: string; label: string; unit: string; kind: "rate" | "index" }[] = [
  { id: "DGS2", label: "US 2-year yield", unit: "%", kind: "rate" },
  { id: "DGS5", label: "US 5-year yield", unit: "%", kind: "rate" },
  { id: "DGS10", label: "US 10-year yield", unit: "%", kind: "rate" },
  { id: "DGS30", label: "US 30-year yield", unit: "%", kind: "rate" },
  { id: "DFF", label: "Fed funds rate", unit: "%", kind: "rate" },
  { id: "DTWEXBGS", label: "Dollar index (broad, Fed)", unit: "index", kind: "index" },
];

async function fetchRatesBoard(apiKey: string): Promise<BoardRow[]> {
  const out = await Promise.allSettled(
    RATES_FRED.map(async (s) => {
      const res = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${s.id}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=40`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const data = (await res.json()) as { observations?: { date: string; value: string }[] };
      const series = (data.observations ?? []).filter((o) => o.value !== ".").map((o) => Number.parseFloat(o.value)).reverse();
      if (series.length < 2) return null;
      const last = series[series.length - 1];
      const prev = series[series.length - 2];
      return { key: s.id, label: s.label, unit: s.unit, value: last, changePercent: s.kind === "index" ? ((last - prev) / prev) * 100 : null, change: s.kind === "rate" ? last - prev : undefined, series: series.slice(-30) } as BoardRow;
    })
  );
  return out.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
}

async function fetchFredBoard(apiKey: string): Promise<BoardRow[]> {
  const out = await Promise.allSettled(
    BOARD_FRED.map(async (s) => {
      const res = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${s.id}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=40`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const data = (await res.json()) as { observations?: { date: string; value: string }[] };
      const series = (data.observations ?? []).filter((o) => o.value !== ".").map((o) => Number.parseFloat(o.value)).reverse();
      if (series.length < 2) return null;
      const last = series[series.length - 1];
      const prev = series[series.length - 2];
      return { key: s.id, label: s.label, unit: s.unit, value: last, changePercent: ((last - prev) / prev) * 100, series: series.slice(-30) } as BoardRow;
    })
  );
  return out.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
}

/** The Markets panel: FX (ECB), crypto (CoinGecko), energy (EIA via FRED) and the exchange clock. Share indices are
 *  not included — no licensed free source exists for them (see the file comment). */
globalStatusRouter.get("/markets-board", async (c) => {
  return cachedJson(c.req.raw, async () => {
    const fredKey = c.env.FRED_API_KEY;
    const [fx, crypto, energy, rates] = await Promise.allSettled([fetchFxBoard(), fetchCryptoBoard(), fredKey ? fetchFredBoard(fredKey) : Promise.resolve([] as BoardRow[]), fredKey ? fetchRatesBoard(fredKey) : Promise.resolve([] as BoardRow[])]);
    const pick = (r: PromiseSettledResult<BoardRow[]>) => (r.status === "fulfilled" ? r.value : []);
    const exchanges = EXCHANGES.map((ex) => ({ name: ex.name, country: ex.country, open: isExchangeOpen(ex) }));
    return {
      fx: pick(fx),
      crypto: pick(crypto),
      energy: pick(energy),
      rates: pick(rates),
      energyAvailable: Boolean(fredKey),
      exchanges,
      sources: { fx: "European Central Bank reference rates via Frankfurter", crypto: "CoinGecko", energy: "U.S. EIA via FRED", rates: "Federal Reserve via FRED" },
      fetchedAt: new Date().toISOString(),
    };
  });
});

const RISK_COUNTRY_HINTS: Record<string, string> = {
  UA: "Ukraine", RU: "Russia", IL: "Israel", PS: "Palestine", SY: "Syria", YE: "Yemen", MM: "Myanmar",
  SD: "Sudan", AF: "Afghanistan", KP: "North Korea", IR: "Iran", TW: "Taiwan", VE: "Venezuela", HT: "Haiti",
  LB: "Lebanon", PK: "Pakistan", SO: "Somalia", LY: "Libya", ET: "Ethiopia",
};

/** A real composite, computed live from two feeds this app already builds
 *  honestly (USGS earthquakes, GDELT global incidents) — not the reference platform's
 *  hardcoded per-country numbers. This is a coarse text-match against each
 *  event's place/location string, not a geocoded count, so treat it as a
 *  rough activity signal, not a precision index. */
globalStatusRouter.get("/activity-index", async (c) => {
  return cachedJson(c.req.raw, async () => {
    const [quakeRes, gdeltRes] = await Promise.allSettled([
      fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson", {
        signal: AbortSignal.timeout(8000),
      }),
      // Was a direct live call to GDELT (first the dead GEO 2.0 API, then
      // the DOC 2.0 query API via fetchGdeltPoints) — now reads D1 instead,
      // bulk-ingested from GDELT's own 15-minute export file rather than
      // its shared, rate-limited query API (see connectors/gdeltBulk.ts).
      // No text query here anymore since the bulk pipeline already filters
      // to conflict-toned events (CAMEO QuadClass 3/4) at ingest time.
      queryBulkEvents(c.env, { hours: 24, minQuadClass: 3 }),
    ]);

    const scores: Record<string, number> = {};
    const bump = (code: string, amount: number) => {
      scores[code] = (scores[code] ?? 0) + amount;
    };

    if (quakeRes.status === "fulfilled" && quakeRes.value.ok) {
      const data = (await quakeRes.value.json()) as { features?: Array<{ properties?: { place?: string; mag?: number } }> };
      for (const f of data.features ?? []) {
        const place = (f.properties?.place ?? "").toLowerCase();
        const mag = f.properties?.mag ?? 0;
        for (const [code, name] of Object.entries(RISK_COUNTRY_HINTS)) {
          if (place.includes(name.toLowerCase())) bump(code, mag);
        }
      }
    }

    if (gdeltRes.status === "fulfilled") {
      // Each bulk event's placeName is GDELT's own free-text location
      // string (e.g. "Nairobi, Nairobi Area, Kenya") — a substring match
      // against the country name works the same way it did against the
      // old per-country aggregate's title.
      for (const e of gdeltRes.value) {
        const name = e.placeName.toLowerCase();
        for (const [code, countryName] of Object.entries(RISK_COUNTRY_HINTS)) {
          if (name.includes(countryName.toLowerCase())) bump(code, 1);
        }
      }
    }

    const countries = Object.entries(scores)
      .map(([code, score]) => ({ code, name: RISK_COUNTRY_HINTS[code], activityScore: Number(score.toFixed(1)) }))
      .sort((a, b) => b.activityScore - a.activityScore)
      .slice(0, 10);

    return { countries, fetchedAt: new Date().toISOString() };
  });
});

/** ISO-3166-1 alpha-2 codes for Afrilens's core coverage area — every
 *  UN-recognized African state, matching this app's actual focus (African
 *  security monitoring) rather than the whole world. Exported for reuse by
 *  the escalation pipeline (escalationIncidents.ts). */
export const AFRICA_COUNTRIES: Record<string, string> = {
  DZ: "Algeria", AO: "Angola", BJ: "Benin", BW: "Botswana", BF: "Burkina Faso", BI: "Burundi",
  CM: "Cameroon", CV: "Cabo Verde", CF: "Central African Republic", TD: "Chad", KM: "Comoros",
  CG: "Congo (Rep.)", CD: "Congo (DRC)", CI: "Côte d'Ivoire", DJ: "Djibouti", EG: "Egypt",
  GQ: "Equatorial Guinea", ER: "Eritrea", SZ: "Eswatini", ET: "Ethiopia", GA: "Gabon", GM: "Gambia",
  GH: "Ghana", GN: "Guinea", GW: "Guinea-Bissau", KE: "Kenya", LS: "Lesotho", LR: "Liberia",
  LY: "Libya", MG: "Madagascar", MW: "Malawi", ML: "Mali", MR: "Mauritania", MU: "Mauritius",
  MA: "Morocco", MZ: "Mozambique", NA: "Namibia", NE: "Niger", NG: "Nigeria", RW: "Rwanda",
  ST: "São Tomé and Príncipe", SN: "Senegal", SC: "Seychelles", SL: "Sierra Leone", SO: "Somalia",
  ZA: "South Africa", SS: "South Sudan", SD: "Sudan", TZ: "Tanzania", TG: "Togo", TN: "Tunisia",
  UG: "Uganda", ZM: "Zambia", ZW: "Zimbabwe",
};

/** World Bank Indicators API v2 (CC-BY 4.0, no key, commercial use
 *  explicitly permitted — verified directly against
 *  datacatalog.worldbank.org/public-licenses). One indicator per call is
 *  the API's own constraint, not a choice made here — it doesn't support
 *  combining several indicators in a single request. `mrnev=1` asks for
 *  each country's Most Recent Non-Empty Value, since indicators update on
 *  different real-world schedules (quarterly, annually) and a fixed year
 *  would leave gaps. NE.TRD.GNFS.ZS (trade as % of GDP) stands in for
 *  bilateral trade-flow detail (UN Comtrade) — Comtrade's own policy
 *  requires a paid license for any for-profit application, so it isn't
 *  built here; this is the closest real, free substitute. */
const WB_INDICATORS: { id: string; key: string; label: string; unit: "US$" | "%" | "% of GDP" | "% of GNI" | "% of exports" | "%/yr"; group: "Output" | "Prices" | "Debt" | "External" | "Fiscal" }[] = [
  { id: "NY.GDP.MKTP.CD", key: "gdpUsd", label: "GDP", unit: "US$", group: "Output" },
  { id: "NY.GDP.PCAP.CD", key: "gdpPerCapitaUsd", label: "GDP per person", unit: "US$", group: "Output" },
  { id: "NY.GDP.MKTP.KD.ZG", key: "gdpGrowthPct", label: "GDP growth", unit: "%/yr", group: "Output" },
  { id: "SL.UEM.TOTL.ZS", key: "unemploymentPct", label: "Unemployment", unit: "%", group: "Output" },
  { id: "FP.CPI.TOTL.ZG", key: "inflationPct", label: "Inflation (CPI)", unit: "%/yr", group: "Prices" },
  { id: "GC.DOD.TOTL.GD.ZS", key: "govDebtPctGdp", label: "Govt debt", unit: "% of GDP", group: "Debt" },
  { id: "DT.DOD.DECT.CD", key: "externalDebtUsd", label: "External debt", unit: "US$", group: "Debt" },
  { id: "DT.DOD.DECT.GN.ZS", key: "externalDebtPctGni", label: "External debt", unit: "% of GNI", group: "Debt" },
  { id: "DT.TDS.DECT.EX.ZS", key: "debtServicePctExports", label: "Debt service", unit: "% of exports", group: "Debt" },
  { id: "GC.BAL.CASH.GD.ZS", key: "fiscalBalancePctGdp", label: "Budget balance", unit: "% of GDP", group: "Fiscal" },
  { id: "BN.CAB.XOKA.GD.ZS", key: "currentAccountPctGdp", label: "Current account", unit: "% of GDP", group: "External" },
  { id: "FI.RES.TOTL.CD", key: "reservesUsd", label: "Reserves", unit: "US$", group: "External" },
  { id: "NE.TRD.GNFS.ZS", key: "tradePctGdp", label: "Trade", unit: "% of GDP", group: "External" },
];

/** The Middle East countries covered alongside Africa. */
const MIDDLE_EAST_COUNTRIES: Record<string, string> = {
  SY: "Syria", IQ: "Iraq", IR: "Iran", IL: "Israel", PS: "Palestine (West Bank & Gaza)", LB: "Lebanon", JO: "Jordan", YE: "Yemen",
  SA: "Saudi Arabia", OM: "Oman", AE: "United Arab Emirates", KW: "Kuwait", QA: "Qatar", BH: "Bahrain", TR: "Türkiye",
};

/** One call per measure for every country the World Bank has ("all"), then keep the ones we show. This avoids long
 *  country lists, which the World Bank answers with an error body rather than data. An error body counts as a failure. */
async function fetchWorldBankIndicator(indicatorId: string, countryCodes: string[]): Promise<Map<string, { value: number; date: string }>> {
  const url = `https://api.worldbank.org/v2/country/all/indicator/${indicatorId}?format=json&mrnev=1&per_page=1000`;
  const res = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { Accept: "application/json", "User-Agent": "TheLens/1.0 (Afrilens Consulting)" } });
  if (!res.ok) throw new Error(`World Bank API returned ${res.status} for ${indicatorId}`);
  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`World Bank API sent a reply that is not JSON for ${indicatorId}: ${text.slice(0, 120)}`);
  }
  const rows = Array.isArray(data) ? (data[1] as Array<{ country: { id: string }; value: number | null; date: string }> | null) : null;
  if (!rows) {
    const msg = Array.isArray(data) ? JSON.stringify((data[0] as { message?: unknown })?.message ?? data[0]).slice(0, 200) : String(text).slice(0, 200);
    throw new Error(`World Bank API: ${msg} (${indicatorId})`);
  }
  const wanted = new Set(countryCodes);
  const out = new Map<string, { value: number; date: string }>();
  for (const row of rows) {
    if (row.value === null || !wanted.has(row.country.id)) continue;
    out.set(row.country.id, { value: row.value, date: row.date });
  }
  return out;
}

/** Runs the tasks a few at a time: Workers allow only six open connections, and the rest would wait and time out. */
async function inBatches<T>(tasks: (() => Promise<T>)[], size: number): Promise<PromiseSettledResult<T>[]> {
  const out: PromiseSettledResult<T>[] = [];
  for (let i = 0; i < tasks.length; i += size) out.push(...(await Promise.allSettled(tasks.slice(i, i + size).map((t) => t()))));
  return out;
}

/** No key, no rate limit posted, CC-BY 4.0 — see the comments above. Cached
 *  6h: these indicators genuinely only update quarterly/annually upstream,
 *  so this is about being a considerate API citizen, not freshness. */
globalStatusRouter.get("/economic-indicators", async (c) => {
  // "v=2" keys a fresh cache entry, so the empty table cached by the earlier version is not served.
  return cachedJson(
    new Request(`${c.req.url}${c.req.url.includes("?") ? "&" : "?"}v=4`, { method: "GET" }),
    async () => {
      // Africa and the Middle East, and since Dec 2026 the rest of the world (lib/globalCoverage.ts).
      const names: Record<string, string> = { ...Object.fromEntries(Object.entries(GLOBAL_COUNTRIES).map(([k, g]) => [k, g.name])), ...AFRICA_COUNTRIES, ...MIDDLE_EAST_COUNTRIES };
      const codes = Object.keys(names);
      // One call per indicator; one failing leaves its column empty rather than failing the table.
      const settled = await inBatches(WB_INDICATORS.map((ind) => () => fetchWorldBankIndicator(ind.id, codes)), 4);
      const failed = WB_INDICATORS.filter((_, i) => settled[i].status === "rejected").map((i) => i.label);
      const errors = settled.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []));
      if (failed.length === WB_INDICATORS.length) throw new Error(`The World Bank API returned nothing for any measure. ${errors[0] ?? ""}`);
      settled.forEach((r, i) => { if (r.status === "rejected") console.error("[economy]", WB_INDICATORS[i].id, r.reason instanceof Error ? r.reason.message : r.reason); });

      const countries = codes.map((code) => {
        const entry: Record<string, unknown> = { code, name: names[code], region: code in MIDDLE_EAST_COUNTRIES ? "Middle East" : code in AFRICA_COUNTRIES ? "Africa" : coverageRegion(code) };
        WB_INDICATORS.forEach((ind, i) => {
          const r = settled[i];
          const hit = r.status === "fulfilled" ? r.value.get(code) : undefined;
          entry[ind.key] = hit ? hit.value : null;
          entry[`${ind.key}Date`] = hit ? hit.date : null;
        });
        return entry;
      });

      return {
        countries,
        indicators: WB_INDICATORS.map(({ key, label, unit, group }) => ({ key, label, unit, group })),
        source: "World Bank Open Data (CC BY 4.0)",
        note: "Latest value the World Bank has published for each country and measure; the year is shown beside it. Most are annual and appear 1-2 years late, and some countries report some measures rarely or never.",
        failed,
        errors: errors.slice(0, 3),
        fetchedAt: new Date().toISOString(),
      };
    },
    // A table with gaps from a failed call is kept for only five minutes, so it is retried soon.
    (body) => (body.failed.length > 0 ? 300 : 21600)
  );
});
