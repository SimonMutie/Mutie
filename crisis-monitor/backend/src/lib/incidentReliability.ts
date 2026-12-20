import { assessmentFor } from "./sourceRegister";
import { RELIABILITY_LABEL, type Reliability } from "../data/sourceRatings";

/**
 * Reliability of a reviewed incident, on the Admiralty (NATO) system used across the platform:
 *
 *   SOURCE  A-F — how reliable the best source reporting it is, from the Sources Register's desk ratings. A Telegram
 *                 or social-media post is F (cannot be judged): the channel's record is not assessed and anyone can post.
 *   INFORMATION 1-6 — how credible the report is, from how many independent sources carry it and how well:
 *     1 Confirmed      — three or more independent sources, at least one rated A-C; or two, one rated A-B.
 *     2 Probably true  — two independent sources, at least one rated A-C; or one A-B source reporting it directly.
 *     3 Possibly true  — one A-C source; or several sources that are all unrated.
 *     4 Doubtful       — one D-E source, or a single source whose own report is vague (low confidence).
 *     6 Cannot be judged — a single unrated source, such as one Telegram post, with nothing to check it against.
 *
 * "Independent" means a different outlet (domain) or a different Telegram channel. Two outlets repeating the same
 * agency copy still count twice here; the analyst sees the list of sources and can judge.
 */

export interface IncidentSource {
  url: string;
  /** Outlet domain, or "t.me/<channel>" for Telegram. */
  domain: string;
  title: string | null;
  kind: "news" | "telegram" | "social";
  /** Outlet or channel name for display. */
  name: string;
  grade: Reliability;
  /** How this source came to be attached: it was read and coded, or found when checking a single-source claim. */
  via: "coded" | "corroboration";
  published: string | null;
  /** The domain of a source this one copies (a syndicated or reworded wire story): shown, but not counted as an
   *  independent source. */
  copyOf?: string | null;
}

const ORDER: Reliability[] = ["A", "B", "C", "D", "E", "F"];
const better = (a: Reliability, b: Reliability) => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);

export function gradeSource(url: string, kind: IncidentSource["kind"]): Reliability {
  if (kind !== "news") return "F";
  return assessmentFor(url, "local_media").reliability;
}

const INFO_LABEL: Record<number, string> = { 1: "Confirmed", 2: "Probably true", 3: "Possibly true", 4: "Doubtful", 5: "Improbable", 6: "Cannot be judged" };

export interface ReliabilityAssessment {
  source: Reliability;
  info: 1 | 2 | 3 | 4 | 6;
  code: string;
  text: string;
  independent: number;
}

/** Grades an incident from its sources and how confidently the best one reports it. */
export function assessReliability(sources: IncidentSource[], confidence: "high" | "medium" | "low" | null, claims?: string | null): ReliabilityAssessment {
  const byOutlet = new Map<string, IncidentSource>();
  for (const s of sources) {
    if (s.copyOf) continue;
    const key = s.domain.toLowerCase();
    const cur = byOutlet.get(key);
    if (!cur || ORDER.indexOf(s.grade) < ORDER.indexOf(cur.grade)) byOutlet.set(key, s);
  }
  const outlets = [...byOutlet.values()];
  const independent = outlets.length;
  const best = outlets.reduce<Reliability>((a, s) => better(a, s.grade), "F");
  const rated = (max: Reliability) => outlets.some((s) => ORDER.indexOf(s.grade) <= ORDER.indexOf(max));

  let info: 1 | 2 | 3 | 4 | 6;
  if ((independent >= 3 && rated("C")) || (independent >= 2 && rated("B"))) info = 1;
  else if ((independent >= 2 && rated("C")) || (independent === 1 && rated("B") && confidence === "high")) info = 2;
  else if ((independent === 1 && rated("C")) || independent >= 2) info = 3;
  else if (independent === 1 && (best === "D" || best === "E")) info = 4;
  else info = 6;
  if (confidence === "low" && info < 4 && independent < 2) info = 4;

  const names = outlets.map((s) => s.name);
  const social = outlets.every((s) => s.kind !== "news");
  const parts = [
    `${best}${info} — Source: ${RELIABILITY_LABEL[best].toLowerCase()}${best === "F" && social ? " (Telegram / social media, not assessed)" : ""}. Information: ${INFO_LABEL[info].toLowerCase()}`,
    independent === 1 ? `single source (${names[0]})` : `reported by ${independent} independent sources (${names.join(", ")})`,
  ];
  let text = `${parts[0]}; ${parts[1]}.`;
  if (independent === 1 && social) text += " No independent report found yet; treat as unverified.";
  if (claims) text += ` Figures and claims: ${claims.replace(/\.$/, "")}.`;
  return { source: best, info, code: `${best}${info}`, text, independent };
}
