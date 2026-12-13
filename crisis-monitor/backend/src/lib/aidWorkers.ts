/**
 * Incidents that involve humanitarian or NGO staff (13 Dec 2026): flagged on their own, with their own alert sound,
 * whatever the category — an attack on an aid convoy, an abducted NGO driver, a robbed UN compound, an aid worker
 * killed in a crash. Read from the incident's own description and actors (not the whole article, where an NGO is
 * often only the source), in English, French, Portuguese, Spanish, Arabic and Swahili.
 */
const ROLE = "(workers?|staff|staffers|employees?|personnel|agents?|volunteers?|drivers?|team|teams|officials?|convoys?|vehicles?|trucks?|lorr(?:y|ies)|compounds?|offices?|bases?|warehouses?|premises|guest ?house|clinic|hospital|health cent(?:er|re)|facility|facilities|mission)";
const ORGS =
  "(UN|U\\.N\\.|United Nations|UNICEF|UNHCR|HCR|WFP|PAM|OCHA|IOM|OIM|UNFPA|WHO|OMS|UNDP|PNUD|UNMISS|MINUSCA|MONUSCO|ICRC|CICR|IFRC|Red Cross|Croix-Rouge|Cruz Vermelha|Cruz Roja|Red Crescent|Croissant-Rouge|MSF|M[ée]decins Sans Fronti[èe]res|Doctors Without Borders|Save the Children|World Vision|Oxfam|CARE|Mercy Corps|IRC|International Rescue Committee|NRC|Norwegian Refugee Council|DRC|Danish Refugee Council|ACTED|Plan International|Concern Worldwide|Action Against Hunger|Action contre la faim|ACF|Solidarit[ée]s International|INTERSOS|Alima|ALIMA|Caritas|Samaritan's Purse|World Relief|Islamic Relief|Tearfund|CRS|Catholic Relief Services|GOAL|Medair|Première Urgence|Premiere Urgence|Handicap International|Humanity & Inclusion|HI)";

const PATTERNS: RegExp[] = [
  // English
  new RegExp(`\\b(aid|humanitarian|relief|NGO|non-governmental|charity|INGO|UN)\\s+${ROLE}\\b`, "i"),
  new RegExp(`\\b${ORGS}\\s+(?:'s\\s+)?${ROLE}\\b`),
  new RegExp(`\\b${ROLE}\\s+(?:of|for|from|with|working for)\\s+(?:an?\\s+|the\\s+)?(?:international\\s+|local\\s+)?(NGO|aid (?:group|agency|organi[sz]ation)|humanitarian (?:group|agency|organi[sz]ation)|charity|${ORGS})\\b`, "i"),
  /\b(aid|humanitarian) (?:group|agency|organi[sz]ation|operation|delivery|supplies|distribution)s?\b.{0,40}\b(attack|loot|raid|abduct|kidnap|ambush|robb|block|seiz|burn|shot|kill)/i,
  /\b(attack|loot|raid|abduct|kidnap|ambush|robb|seiz|burn|shot|kill)\w*\b.{0,60}\b(aid|humanitarian|relief) (?:group|agency|organi[sz]ation|operation|delivery|supplies|distribution|warehouse|convoy)s?\b/i,
  // French
  /\b(travailleurs?|agents?|personnels?|employ[ée]s?|membres?|staffs?|volontaires?|chauffeurs?|[ée]quipes?|convois?|v[ée]hicules?|camions?|bureaux?|bases?|entrep[ôo]ts?|locaux)\s+(humanitaires?|d['’]une? ONG|de l['’]ONG|des ONG|d['’]ONG|de l['’]ONU|des Nations unies|onusiens?)\b/i,
  new RegExp(`\\b(personnel|agents?|employ[ée]s?|[ée]quipe|convoi|v[ée]hicule|bureau|base)\\s+(?:de|du|des|d['’])\\s*${ORGS}\\b`),
  /\bhumanitaires?\s+(enlev[ée]s?|tu[ée]s?|attaqu[ée]s?|bless[ée]s?|braqu[ée]s?|pris en otage|kidnapp[ée]s?|agress[ée]s?|d[ée]pouill[ée]s?)\b/i,
  // Portuguese / Spanish
  /\b(trabalhadores|funcion[áa]rios|agentes|pessoal|equipas?|equipes?|viaturas?|trabajadores|personal|cooperantes|veh[íi]culos?)\s+(humanit[áa]rios?|de (?:uma |una |la |una )?ONG|das? ONGs?|de las? ONGs?|das Na[çc][õo]es Unidas|de (?:las )?Naciones Unidas)\b/i,
  // Arabic
  /(عمال|موظفي|العاملين في|طواقم|قافلة|قوافل|شاحنات|مقر)\s*(الإغاثة|الاغاثة|الإنسانية|الانسانية|منظمة|المنظمات|الأمم المتحدة)/,
  // Swahili
  /\b(wafanyakazi|watumishi|wahudumu)\s+wa\s+(misaada|kibinadamu|shirika|mashirika|umoja wa mataifa)\b/i,
];

/** Whether an incident's own description (and named actors) involves humanitarian or NGO staff, premises or convoys. */
export function involvesAidWorkers(...texts: (string | null | undefined)[]): boolean {
  const t = texts.filter(Boolean).join(" \n ");
  return !!t && PATTERNS.some((re) => re.test(t));
}

/** Abductions stay an escalation whoever carries them out (13 Dec 2026). */
export const ABDUCTION_CODES = new Set(["NSAG-08", "CRM-07", "ICV-15", "POL-09"]);
const ABDUCTION_RE =
  /\b(abduct\w*|kidnap\w*|hostages?|hostage-taking|taken hostage|enl[èe]v\w*|kidnapp\w*|otages?|pris en otage|rapt\w*|sequestr\w*|raptad\w*|secuestr\w*|utekaji|walitekwa|atekwa|ametekwa)\b|اختطاف|خطف|رهائن|اختطف/i;
export function isAbduction(incidentType: string | null | undefined, ...texts: (string | null | undefined)[]): boolean {
  if (incidentType && ABDUCTION_CODES.has(incidentType)) return true;
  const t = texts.filter(Boolean).join(" ");
  return ABDUCTION_RE.test(t);
}
