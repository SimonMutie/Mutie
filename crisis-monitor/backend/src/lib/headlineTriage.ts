import type { Env } from "../bindings";
import { callStructured } from "./llm";

/**
 * The AI's own look at the headlines the keyword filter would have dropped (12 Dec 2026).
 *
 * The keyword filter (lib/titleGate.ts) decides which crawled items are read in full. However long its word lists,
 * a headline can name an incident in words it does not know: slang, a local language, an unusual phrasing. So every
 * headline it turns away is shown to the AI too, sixty at a time, and the ones the AI judges may report a specific
 * incident of any of the nine categories are read in full like the rest. Each headline is judged once.
 */
export interface TriageItem {
  id: string;
  title: string;
  description?: string | null;
}

const BATCH = 60;

const SYSTEM = `You screen news headlines for an Africa and Middle East security-monitoring platform. For each numbered headline (with its feed summary), say whether the article may report a SPECIFIC incident that happened, in Africa or the Middle East, of any of these kinds: armed-group violence or attacks; security-force action (arrests, raids, shootings, operations, strikes); crime (murder, robbery, theft, burglary, assault, kidnapping, trafficking, mob justice); intercommunal or clan violence, cattle raids, land clashes; political violence, election violence, attacks on politicians or journalists; protests, riots, strikes, road blockades; disease outbreaks; accidents (road, boat, air, rail, fire, collapse, explosion, drowning, mine); natural hazards (floods, landslides, storms, drought, earthquakes). Headlines in any language. Say no to sport, entertainment, business and markets, opinion, analysis, speeches, diplomacy and policy with no incident, anniversaries, and events outside Africa and the Middle East — but a fight, scuffle, altercation, assault, riot, stampede or arrest is a possible incident wherever it happens and whoever is involved (between a minister and an official, at a stadium, in a ministry): say yes. A headline about the security or humanitarian situation in a named town, village, area or road ("la situation humanitaire reste préoccupante à Zémio", "insécurité sur l'axe Bangassou-Rafaï") or about people fleeing, missing, or houses burned there often hides an incident in its body: say yes. When unsure, say yes: the article is then read in full and checked.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["incident_headlines"],
  properties: {
    incident_headlines: { type: "array", items: { type: "integer" }, description: "The numbers of the headlines that may report a specific incident. Empty if none." },
  },
};

/** The ids of the items the AI judges may report an incident. Items it could not judge (no model answered) are not
 *  returned, and are tried again next time. */
export async function triageHeadlines(env: Env, items: TriageItem[]): Promise<{ yes: Set<string>; judged: Set<string> }> {
  const yes = new Set<string>();
  const judged = new Set<string>();
  const batches: TriageItem[][] = [];
  for (let i = 0; i < items.length; i += BATCH) batches.push(items.slice(i, i + BATCH));
  // Five batches at a time, so a screening of hundreds of headlines takes seconds, not minutes.
  const one = async (batch: TriageItem[]) => {
    const user = batch.map((it, k) => `${k + 1}. ${it.title.replace(/\s+/g, " ").slice(0, 200)}${it.description ? ` — ${it.description.replace(/\s+/g, " ").slice(0, 220)}` : ""}`).join("\n");
    const res = await callStructured<{ incident_headlines?: number[] }>(env, {
      system: SYSTEM,
      user,
      schema: SCHEMA,
      toolName: "screen_headlines",
      toolDescription: "Record which headlines may report a specific incident.",
      maxTokens: 400,
      role: "coder",
      feature: "headline screening",
    }).catch(() => null);
    if (!res) return; // no model answered: tried again next time
    for (const it of batch) judged.add(it.id);
    for (const n of res.data.incident_headlines ?? []) {
      const it = batch[Number(n) - 1];
      if (it) yes.add(it.id);
    }
  };
  for (let i = 0; i < batches.length; i += 5) await Promise.all(batches.slice(i, i + 5).map(one));
  return { yes, judged };
}
