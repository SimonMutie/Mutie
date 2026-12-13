import type { Env } from "../bindings";
import { callStructured } from "./llm";

/**
 * Pure incidents only (12 Dec 2026).
 *
 * A record on the platform is an incident that physically happened, with when, where, what, who, why and how. What
 * officials say or order about an incident afterwards is not one: a condemnation, a directive, a statement, a visit,
 * a promise, an investigation or committee announced, compensation, a funeral, a court hearing about an older event.
 *
 * Two checks, after the coder:
 *  - isReactionOnly: the record's own description is about the reaction, not the incident (rule-based, always on);
 *  - reviewIncidents: a second AI reading of the article checks every record the coder made against it and drops
 *    reactions, commentary, restatements of older incidents and anything the article does not support. Quality over
 *    AI consumption, as asked. If no model answers, the records stand on the coder's reading and the rule-based check.
 */

const OFFICIAL =
  "(?:(?:the|le|la|les|l'|un|une)\\s*)?(?:government|minister|ministry|president|presidency|prime minister|governor|regional commissioner|district commissioner|commissioner|mayor|authorities|officials?|spokes(?:man|woman|person)|police (?:chief|commander|spokes\\w*|commissioner|boss)|army spokes\\w*|cabinet|senator|mp|member of parliament|un|united nations|african union|au|ecowas|embassy|ambassador|gouvernement|ministre|ministère|président|gouverneur|préfet|sous-préfet|maire|autorités|porte-parole|commandant|serikali|waziri|wizara|rais|mkuu wa mkoa|mkuu wa wilaya|kamanda|msemaji|الحكومة|الوزير|الرئيس|المتحدث)";
const REACTION =
  "(?:condemn\\w*|order(?:s|ed)?|direct(?:s|ed)?|urg\\w*|call(?:s|ed)? (?:on|for)|announc\\w*|vow\\w*|pledg\\w*|warn\\w*|instruct\\w*|visit\\w*|promis\\w*|assur\\w*|reassur\\w*|appeal\\w*|deplor\\w*|mourn\\w*|express\\w*|offer\\w*|commiserat\\w*|declar\\w*|set up|formed|constitut\\w*|said|says|stated|told|briefed|addressed|praised|thanked|dismissed|denied|blamed|accused|a condamné|condamne|a ordonné|ordonne|a instruit|instruit|appelle|exhorte|annonce|a annoncé|a visité|déplore|a déploré|présente ses condoléances|a déclaré|déclare|promet|a promis|rassure|ameagiza|ameelekeza|amelaani|ameonya|ametoa wito|amesema|ameahidi|amewataka|ametembelea|أدان|أمر|دعا|أعلن|قال|زار)";
const LEAD_RE = new RegExp(`^\\s*${OFFICIAL}\\b[^.;:]{0,90}?\\b${REACTION}`, "i");
const FOLLOW_UP_RE =
  /^\s*(?:(?:an?|the|le|la|les|l'|une?)\s*)?(?:investigation|inquiry|probe|committee|commission|task ?force|funeral|burial|memorial|vigil|court|trial|hearing|verdict|sentenc\w*|compensation|condolences|statement|press conference|directive|enquête|commission d'enquête|funérailles|obsèques|procès|audience|verdict|indemnisation|uchunguzi|mazishi|kesi|tamko)\b/i;

/** True when a record's description is the reaction to an incident (an official's statement, order or visit; an
 *  investigation, funeral, trial or compensation), not the incident itself. */
export function isReactionOnly(text: string | null | undefined): boolean {
  const t = (text ?? "").trim();
  if (!t) return false;
  return LEAD_RE.test(t) || FOLLOW_UP_RE.test(t);
}

export interface ReviewCandidate {
  /** What the record says happened (the 5 Ws and H). */
  description: string;
  place: string | null;
  date: string;
  category: string | null;
}

const SYSTEM = `You check incident records an analyst coded from a news article, against the article. A record must be a PURE INCIDENT: something that physically happened — an attack, clash, shooting, killing, crime, arrest, raid, kidnapping, protest or riot, intercommunal clash, accident, fire, collapse, drowning, disease cases or deaths, flood or other disaster — at a place, on a date, as the article reports it, however long ago it happened.

A record written about a REACTION (a government, ministry, official, police chief, party or UN statement, condemnation, directive, order, warning, appeal, visit, press conference, an investigation announced, compensation, condolences, a funeral, a court case or verdict) is NOT dropped when the reaction refers to an incident: KEEP it and write corrected_description about the INCIDENT ITSELF — what happened, where, when, who, why and how, as the article (often the statement itself) gives them. If the article does not say when, say the date is not given. Drop it only when the reaction refers to no specific incident.

DROP a record when it is:
- a reaction that refers to no specific incident (a general policy, a speech, an appeal);
- commentary, analysis or a background summary that names no specific incident;
- not supported by the article (a place, date, actor or toll the article does not give);
- a duplicate of another record in the list, or of the same incident as another record (keep the fuller one).

KEEP every record that is a real incident the article reports, even when the article is mainly about the reaction.

Also say, for each kept record, whether its description gives WHEN, WHERE, WHAT, WHO, WHY (or says the motive is not reported) and HOW; write a corrected description only if one of these is missing or wrong AND the article gives it. Never add anything the article does not say.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["records"],
  properties: {
    records: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["index", "keep", "reason"],
        properties: {
          index: { type: "integer" },
          keep: { type: "boolean" },
          reason: { type: "string", description: "One short phrase: why kept or dropped." },
          corrected_description: { type: ["string", "null"], description: "Only when the description is missing one of the 5 Ws and H that the article gives, or states something wrongly: the corrected 2-3 sentences, in English. Null otherwise." },
        },
      },
    },
  },
};

/** For each candidate (by position): keep or drop, and a corrected description when the AI gave one. `null` when no
 *  model answered (the caller keeps the records). */
export async function reviewIncidents(
  env: Env,
  article: { title: string | null; text: string; publishedAt: string | null },
  candidates: ReviewCandidate[]
): Promise<{ keep: boolean; reason: string; corrected: string | null }[] | null> {
  if (!candidates.length) return [];
  const list = candidates
    .map((c, i) => `${i + 1}. [${c.category ?? "?"}] ${c.date}${c.place ? `, ${c.place}` : ""}: ${c.description.replace(/\s+/g, " ").slice(0, 900)}`)
    .join("\n");
  const user = `Article published: ${article.publishedAt ? article.publishedAt.slice(0, 10) : "unknown"}\nHeadline: ${article.title ?? ""}\n\nARTICLE TEXT\n"""\n${article.text.slice(0, 30_000)}\n"""\n\nRECORDS\n${list}`;
  const res = await callStructured<{ records?: { index: number; keep: boolean; reason?: string; corrected_description?: string | null }[] }>(env, {
    system: SYSTEM,
    user,
    schema: SCHEMA,
    toolName: "review_incident_records",
    toolDescription: "Keep or drop each incident record, with corrections.",
    maxTokens: 4000,
    role: "coder",
    feature: "incident review",
  }).catch(() => null);
  if (!res) return null;
  return candidates.map((_, i) => {
    const r = (res.data.records ?? []).find((x) => Number(x.index) === i + 1);
    // A record the reviewer did not mention is kept: only an explicit drop removes it.
    const corrected = typeof r?.corrected_description === "string" && r.corrected_description.trim().length > 20 ? r.corrected_description.trim().slice(0, 900) : null;
    return { keep: r ? r.keep !== false : true, reason: r?.reason ?? "", corrected };
  });
}
