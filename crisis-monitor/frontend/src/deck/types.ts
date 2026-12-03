/**
 * AfrIntel presentations: the deck's data (as the server writes it, backend/src/lib/afrIntelDeck.ts), the brand kit
 * that dresses it, and the slide model both renderers draw from (the animated preview and the PowerPoint), so the
 * two always match.
 */

export type RiskLevel = "Extreme" | "High" | "Moderate" | "Low";
export type Severity = "Critical" | "High" | "Medium" | "Low";

export interface DeckData {
  version: 1;
  title: string;
  subtitle: string;
  periodText: string;
  from: string;
  to: string;
  days: number;
  countries: { code: string; name: string }[];
  focus: string | null;
  audience: string | null;
  request: string;
  generated: string;
  level: RiskLevel;
  trend: "Escalating" | "Stable" | "De-escalating" | null;
  headline: string;
  bluf: string;
  keyMessages: string[];
  slideTitles: Partial<Record<"trend" | "risk_map" | "incident_map" | "kinds" | "hotspots" | "actors" | "humanitarian", string>>;
  kpis: { label: string; value: number; delta: number; unit: string }[];
  series: { step: number; labels: string[]; events: number[]; eventsPrev: number[]; deaths: number[]; deathsPrev: number[] };
  kinds: { label: string; value: number; previous: number; color: string }[];
  severity: Record<Severity, number>;
  areas: { name: string; country: string; events: number; previous: number; deaths: number; level: RiskLevel; isNew: boolean }[];
  actors: { label: string; value: number }[];
  developments: { date: string; location: string; title: string; detail: string }[];
  patterns: { title: string; detail: string }[];
  geography: string;
  actorsText: string;
  humanitarian: string;
  scenarios: { name: string; probability: number; description: string; signposts: string[] }[];
  watch: string[];
  implications: { title: string; detail: string }[];
  recommendations: { title: string; detail: string; priority: "Immediate" | "Short term" | "Medium term"; owner: string }[];
  callouts: { n: number; date: string; place: string; text: string; toll: string; kind: string; color: string }[];
  presentKinds: { label: string; color: string }[];
  caveats: string;
  method: string;
  totals: { events: number; prevEvents: number; deaths: number; prevDeaths: number; lens: number; database: number };
  maps: { risk: string; incidents: string };
  riskColors: Record<RiskLevel, string>;
}

export interface Brand {
  name?: string;
  /** Dark colour: cover, title text, cards on dark. */
  primary: string;
  /** Highlight: kickers, rules, numbers. */
  accent: string;
  /** A second data colour (the previous period, secondary bars). */
  secondary: string;
  /** Slide background. */
  background: string;
  /** Body text. */
  text: string;
  headingFont: string;
  bodyFont: string;
  orgName: string;
  footer: string;
  /** Logo for light slides, as a data address. */
  logo: string | null;
  /** Logo for dark slides (cover, closing); the light one is used if none. */
  logoOnDark?: string | null;
}

export const BRAND_PRESETS: Brand[] = [
  { name: "Afrilens navy & gold", primary: "#14213d", accent: "#d4af37", secondary: "#8a9bb8", background: "#ffffff", text: "#1f2937", headingFont: "Georgia", bodyFont: "Calibri", orgName: "Afrilens Consulting", footer: "Afrilens Consulting · Nairobi · afrilensconsulting.com", logo: null, logoOnDark: null },
  { name: "Slate & teal", primary: "#0f2a37", accent: "#14b8a6", secondary: "#f59e0b", background: "#ffffff", text: "#1e293b", headingFont: "Segoe UI", bodyFont: "Segoe UI", orgName: "", footer: "", logo: null, logoOnDark: null },
  { name: "Charcoal & crimson", primary: "#1c1917", accent: "#dc2626", secondary: "#a8a29e", background: "#ffffff", text: "#1c1917", headingFont: "Arial", bodyFont: "Arial", orgName: "", footer: "", logo: null, logoOnDark: null },
  { name: "Forest & amber", primary: "#12372a", accent: "#e0a526", secondary: "#6b9080", background: "#fbfaf6", text: "#1f2a24", headingFont: "Garamond", bodyFont: "Calibri", orgName: "", footer: "", logo: null, logoOnDark: null },
  { name: "Midnight & sky", primary: "#0b1026", accent: "#38bdf8", secondary: "#a78bfa", background: "#ffffff", text: "#111827", headingFont: "Century Gothic", bodyFont: "Calibri", orgName: "", footer: "", logo: null, logoOnDark: null },
  { name: "Plum & coral", primary: "#2d1b3d", accent: "#f97362", secondary: "#9d8bb0", background: "#ffffff", text: "#241a2c", headingFont: "Trebuchet MS", bodyFont: "Trebuchet MS", orgName: "", footer: "", logo: null, logoOnDark: null },
];

/** Fonts every PowerPoint has, so the deck looks the same when it is opened elsewhere. */
export const SAFE_FONTS = ["Calibri", "Arial", "Segoe UI", "Georgia", "Garamond", "Trebuchet MS", "Verdana", "Century Gothic", "Tahoma", "Cambria", "Franklin Gothic Medium", "Palatino Linotype"];

// ── Colour helpers ──

const hex = (c: string) => c.replace("#", "");
export const rgb = (c: string): [number, number, number] => {
  const h = hex(c).padEnd(6, "0");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const toHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** `a` mixed toward `b` by t (0 = a, 1 = b). */
export const mix = (a: string, b: string, t: number) => {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
};
export const luminance = (c: string) => {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Readable text on a fill: white on dark, the brand's dark colour on light. */
export const onColor = (fill: string, dark = "#111827") => (luminance(fill) > 0.42 ? dark : "#ffffff");

// ── The slide model ──

/** 16:9 widescreen, in inches. */
export const SLIDE_W = 13.333;
export const SLIDE_H = 7.5;

export type Anim = "none" | "fade" | "rise" | "wipe" | "zoom";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Entrance animation; elements without one are there when the slide opens. */
  anim?: Anim;
}
export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  size?: number;
  font?: string;
  /** Starts a new paragraph after this run. */
  br?: boolean;
}
export type El =
  | (Box & { t: "rect"; fill?: string; alpha?: number; line?: string; lineW?: number; radius?: number; ellipse?: boolean })
  | (Box & {
      t: "text";
      runs: Run[];
      size: number;
      color: string;
      font: string;
      bold?: boolean;
      italic?: boolean;
      align?: "left" | "center" | "right";
      valign?: "top" | "middle" | "bottom";
      lineH?: number;
      spacing?: number;
      bullets?: boolean;
      paraGap?: number;
    })
  | (Box & { t: "image"; src: string; alpha?: number; natural?: { w: number; h: number }; cover?: boolean })
  | (Box & { t: "chart"; chart: ChartSpec })
  | (Box & { t: "line"; color: string; width: number; dash?: boolean });

export interface ChartSpec {
  type: "bar" | "barH" | "line" | "doughnut";
  labels: string[];
  series: { name: string; values: number[]; color: string }[];
  /** Doughnut: one colour per slice. */
  colors?: string[];
  legend?: boolean;
  values?: boolean;
  font: string;
  axis: string;
  grid: string;
  hole?: number;
}

export interface Slide {
  id: string;
  name: string;
  bg: string;
  els: El[];
  notes?: string;
}
