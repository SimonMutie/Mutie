import type { TaxonomyCode } from "./incidentTaxonomy";

/**
 * Incident types inside the three actor categories (December 2026):
 *
 *   CON  Non-State Armed Group (NSAG): everything done by rebels, insurgents, armed opposition and terrorist or
 *        jihadist groups, such as RSF, SPLA-IO, NAS, M23, ADF, al-Shabaab, ISWAP, JNIM, Fano, OLA, CPC and 3R.
 *   SEC  State Security Forces: everything done by the army, police, gendarmerie, intelligence, prison, border and
 *        coast guards, and the foreign forces, peacekeepers, private military companies and pro-government militias
 *        fighting on the state's side.
 *   CRI  Criminal: everything done by criminals, or by unknown people with no sign of a political or military aim.
 *
 * Who did it decides the category. What they did decides the type. Each type maps to an operation in the Afrilens
 * incident codebook, so a row in the daily review gets its operation as well as its sector.
 *
 * Terms follow incidentTaxonomy.ts: a Latin-script term is a word-start stem, "$" means whole word only, Arabic
 * matches anywhere. They help guess a type when the coder gives none; the coder's own reading comes first.
 */
export interface IncidentType {
  code: string;
  category: "CON" | "SEC" | "CRI";
  label: string;
  /** What the coder is told the type covers. */
  covers: string;
  /** The codebook operation (lib/incidentCodebookData.ts) a review row gets. */
  operation: string;
  terms: string[];
}

export const INCIDENT_TYPES: IncidentType[] = [
  /* ── Non-State Armed Group (NSAG) ───────────────────────────────────────────────────────────────────────── */
  { code: "NSAG-ATK", category: "CON", label: "Armed attack", operation: "Armed Attack",
    covers: "A raid or assault on a town, village, camp, base, post, convoy or vehicle, by fighters on the ground.",
    terms: ["attacked", "raid", "stormed", "assault on", "attaque", "attaqué", "assaut", "ataque", "atacaram", "هجوم", "هاجم", "shambulio", "walishambulia", "walivamia"] },
  { code: "NSAG-SHO", category: "CON", label: "Shooting", operation: "Direct Fire",
    covers: "Fighters opening fire, shooting at people or vehicles, sniping or harassing fire, with no attempt to take the place.",
    terms: ["opened fire", "shot at", "sniper", "harassing fire", "ont ouvert le feu", "tirs", "tiros", "disparos", "إطلاق نار", "أطلق النار", "walifyatua risasi", "milio ya risasi"] },
  { code: "NSAG-CLA", category: "CON", label: "Clashes", operation: "Armed Engagement",
    covers: "Fighting between the group and state forces, peacekeepers or another armed group, where the group attacked or no side is shown starting it.",
    terms: ["clash", "fighting", "gun battle", "exchange of fire", "firefight", "skirmish", "affrontement", "combats", "accrochage", "confrontos", "combates", "enfrentamientos", "اشتباك", "معارك", "mapigano"] },
  { code: "NSAG-AMB", category: "CON", label: "Ambush", operation: "Ambush",
    covers: "A surprise attack on a moving patrol, convoy or vehicle from a prepared position.",
    terms: ["ambush", "embuscade", "emboscada", "كمين", "kuvizia", "waliwavizia"] },
  { code: "NSAG-ART", category: "CON", label: "Artillery / shelling", operation: "Indirect Fire",
    covers: "Shelling, artillery, mortars, rockets or missiles fired at a place from a distance.",
    terms: ["shelling", "shelled", "artillery", "mortar", "rocket", "missile", "bombard", "obus", "pilonnage", "bombardement", "roquette", "mortier", "bombardeamento", "قصف", "مدفعي", "صاروخ", "هاون", "makombora", "kombora"] },
  { code: "NSAG-DRN", category: "CON", label: "Drone strike", operation: "Direct Fire",
    covers: "An armed drone or loitering munition used by the group.",
    terms: ["drone", "uav$", "kamikaze drone", "loitering munition", "frappe de drone", "drones", "مسيرة", "مسيّرة", "طائرة مسيرة", "ndege isiyo na rubani"] },
  { code: "NSAG-IED", category: "CON", label: "IED / bombing", operation: "IED",
    covers: "An improvised explosive device, roadside bomb, car bomb, suicide bombing, landmine or grenade set off or found.",
    terms: ["ied$", "ieds$", "improvised explosive", "roadside bomb", "car bomb", "suicide bomb", "suicide attack", "vbied", "landmine", "grenade", "explosive device", "engin explosif", "mine artisanale", "kamikaze", "attentat", "engenho explosivo", "عبوة ناسفة", "مفخخة", "انتحاري", "bomu", "vilipuzi", "kilipuzi"] },
  { code: "NSAG-CPX", category: "CON", label: "Complex attack", operation: "Complex Attack",
    covers: "A coordinated attack combining several methods (explosives and gunmen, waves of fighters, attackers on several fronts at once).",
    terms: ["complex attack", "coordinated attack", "attaque complexe", "attaque coordonnée", "هجوم منسق"] },
  { code: "NSAG-KIL", category: "CON", label: "Targeted killing / execution", operation: "Targeted Killing",
    covers: "A named or chosen person killed on purpose (a chief, official, soldier, informer), or captives executed.",
    terms: ["assassinat", "assassinated", "beheaded", "executed", "targeted killing", "décapité", "exécuté", "exécutés", "اغتيال", "إعدام", "ذبح", "walimchinja"] },
  { code: "NSAG-ABD", category: "CON", label: "Abduction", operation: "Abduction",
    covers: "People taken by the group: hostages, mass abductions, forced recruitment.",
    terms: ["abduct", "kidnap", "hostage", "forced recruitment", "enlèvement", "enlevé", "otage", "raptado", "sequestro", "اختطاف", "خطف", "رهائن", "utekaji", "walitekwa"] },
  { code: "NSAG-TER", category: "CON", label: "Territorial control", operation: "Territorial Control",
    covers: "A town, base, road or area taken, held, besieged or given up by the group.",
    terms: ["captured", "seized control", "took control", "overran", "fell to", "siege", "besieged", "withdrew from", "pris le contrôle", "tombée aux mains", "siège", "tomaram", "سيطر", "سيطرة", "حصار", "انسحب", "waliteka mji"] },
  { code: "NSAG-LOO", category: "CON", label: "Looting / arson", operation: "Looting & Economic Warfare",
    covers: "Looting, burning of homes, villages, markets or crops, cattle seized, aid stolen, by the group.",
    terms: ["looted", "looting", "torched", "burned", "set ablaze", "pillage", "pillé", "incendié", "pilhagem", "saque", "نهب", "أحرق", "حرق", "uporaji", "walichoma"] },
  { code: "NSAG-SGBV", category: "CON", label: "Sexual violence", operation: "Sexual & Gender-Based Violence",
    covers: "Rape and other sexual violence by members of the group.",
    terms: ["rape", "raped", "sexual violence", "viol", "violences sexuelles", "violação", "اغتصاب", "ubakaji"] },
  { code: "NSAG-INT", category: "CON", label: "Threats / extortion", operation: "Intimidation & Coercion",
    covers: "Threats, ultimatums, illegal checkpoints and taxes, extortion, forced closures, by the group.",
    terms: ["threat", "ultimatum", "extort", "illegal checkpoint", "zakat", "menace", "racket", "taxe illégale", "تهديد", "إتاوة", "vitisho"] },
  { code: "NSAG-MAR", category: "CON", label: "Maritime / river attack", operation: "Maritime & Riverine Attack",
    covers: "An attack on a boat, ship, port or river crossing by the group.",
    terms: ["vessel attacked", "boat attacked", "red sea", "attaque de pirogue", "سفينة"] },
  { code: "NSAG-MOV", category: "CON", label: "Movement / presence", operation: "Movement & Presence",
    covers: "Fighters seen massing, moving or setting up in an area, with no attack yet.",
    terms: ["spotted", "sighted", "massing", "mobilis", "mobiliz", "présence", "signalés", "تحشيد", "حشود", "wameonekana"] },

  /* ── State Security Forces ──────────────────────────────────────────────────────────────────────────────── */
  { code: "SF-ARR", category: "SEC", label: "Arrest / detention", operation: "Arrest & Detention",
    covers: "People arrested, detained, rounded up or held by the police, army or intelligence services.",
    terms: ["arrested", "detained", "rounded up", "in custody", "arrestation", "arrêté", "interpellé", "détenu", "detido", "presos", "detenidos", "اعتقال", "اعتقل", "احتجاز", "walikamatwa", "alikamatwa", "kukamatwa"] },
  { code: "SF-SHO", category: "SEC", label: "Shooting", operation: "Direct Fire",
    covers: "Police or soldiers shooting at people: suspects, crowds, protesters, vehicles, or anyone at a checkpoint.",
    terms: ["police opened fire", "soldiers opened fire", "shot by police", "shot by soldiers", "live ammunition", "live bullets", "tirs à balles réelles", "ont tiré", "balas reais", "الرصاص الحي", "أطلقت النار", "risasi za moto", "alipigwa risasi na polisi"] },
  { code: "SF-ATK", category: "SEC", label: "Attack / offensive", operation: "Ground Operation",
    covers: "An attack, offensive or assault the forces start on an armed group's positions, a town or an area.",
    terms: ["offensive", "launched an attack", "assault on", "counter-offensive", "counteroffensive", "contre-offensive", "offensive de l'armée", "ofensiva", "هجوم الجيش", "شن الجيش", "operesheni ya kijeshi"] },
  { code: "SF-CLA", category: "SEC", label: "Clashes", operation: "Armed Engagement",
    covers: "Fighting the forces started with an armed group or another force.",
    terms: ["clash", "fighting", "gun battle", "exchange of fire", "firefight", "affrontement", "combats", "accrochage", "confrontos", "اشتباك", "mapigano"] },
  { code: "SF-AIR", category: "SEC", label: "Airstrike", operation: "Direct Fire",
    covers: "Bombing or strafing by military aircraft or helicopters.",
    terms: ["airstrike", "air strike", "air raid", "warplane", "fighter jet", "gunship", "helicopter", "frappe aérienne", "aviation", "bombardement aérien", "ataque aéreo", "غارة", "غارات", "طيران", "mashambulio ya anga"] },
  { code: "SF-DRN", category: "SEC", label: "Drone strike", operation: "Direct Fire",
    covers: "A strike by a state or allied force's armed drone.",
    terms: ["drone strike", "drone attack", "drone", "uav$", "bayraktar", "frappe de drone", "drones", "مسيرة", "مسيّرة", "ndege isiyo na rubani"] },
  { code: "SF-ART", category: "SEC", label: "Artillery / shelling", operation: "Indirect Fire",
    covers: "Shelling, artillery, mortars, rockets or missiles fired by the forces.",
    terms: ["shelling", "shelled", "artillery", "mortar", "rocket", "missile", "pilonnage", "obus", "bombardement", "artillerie", "bombardeamento", "قصف", "مدفعي", "makombora"] },
  { code: "SF-OPS", category: "SEC", label: "Security operation / raid", operation: "Security Operation",
    covers: "A raid, sweep, cordon-and-search, patrol, crackdown or checkpoint operation, with or without arrests.",
    terms: ["raid", "crackdown", "sweep", "cordon", "search operation", "security operation", "police operation", "ratissage", "opération de police", "bouclage", "operação policial", "مداهمة", "حملة أمنية", "msako", "operesheni ya polisi"] },
  { code: "SF-SEZ", category: "SEC", label: "Seizure / recovery", operation: "Recovery & Seizure",
    covers: "Weapons, drugs, contraband or stolen goods seized, or hostages and kidnapped people freed, by the forces.",
    terms: ["seized", "recovered", "rescued", "freed hostages", "weapons cache", "saisie", "saisi", "libérés", "apreensão", "ضبط", "تحرير", "walikamata silaha", "waliokolewa"] },
  { code: "SF-TER", category: "SEC", label: "Territorial control", operation: "Territorial Control",
    covers: "A town, base or area retaken, secured or given up by the forces.",
    terms: ["recaptured", "retook", "liberated", "regained control", "withdrew", "repris", "reprise de", "libéré", "retomaram", "استعاد", "تحرير", "انسحب"] },
  { code: "SF-ABU", category: "SEC", label: "Abuse / excessive force", operation: "Use of Force & Misconduct",
    covers: "Extrajudicial killings, torture, beatings, enforced disappearances, deaths in custody, sexual violence or looting by the forces.",
    terms: ["extrajudicial", "summary execution", "torture", "beaten by police", "police brutality", "excessive force", "enforced disappearance", "died in custody", "death in custody", "exécutions sommaires", "bavure", "disparition forcée", "mort en détention", "execuções sumárias", "إعدام ميداني", "اختفاء قسري", "تعذيب", "ukatili wa polisi", "alifariki akiwa mahabusu"] },
  { code: "SF-HAR", category: "SEC", label: "Intimidation / dispersal", operation: "Intimidation & Harassment",
    covers: "Crowds dispersed with tear gas, water cannon or beatings, threats, demolitions or forced evictions by the forces.",
    terms: ["tear gas", "teargas", "water cannon", "dispersed", "forced eviction", "demolition", "gaz lacrymogène", "dispersé", "gás lacrimogéneo", "الغاز المسيل", "تفريق", "mabomu ya machozi", "walitawanya"] },
  { code: "SF-INT", category: "SEC", label: "Mutiny / intra-force clash", operation: "Intra- / Inter-Force Incident",
    covers: "A mutiny, or forces fighting each other (rival units, soldiers against police, a guard turning on colleagues).",
    terms: ["mutiny", "mutinous", "rival units", "friendly fire", "mutinerie", "mutins", "fogo amigo", "تمرد", "اشتباك بين"] },
  { code: "SF-DEF", category: "SEC", label: "Defection / desertion", operation: "Defection & Desertion",
    covers: "Soldiers or officers defecting to an armed group or deserting.",
    terms: ["defected", "defection", "deserted", "desertion", "défection", "déserteurs", "انشقاق", "انشق"] },

  /* ── Criminal ───────────────────────────────────────────────────────────────────────────────────────────── */
  { code: "CRM-ROB", category: "CRI", label: "Armed robbery", operation: "Robbery – Firearm",
    covers: "A robbery with guns: a bank, shop, home, bus, vehicle or person held up at gunpoint.",
    terms: ["armed robbery", "armed robbers", "held up", "at gunpoint", "hold-up", "braquage", "braqueurs", "vol à main armée", "assalto à mão armada", "سطو مسلح", "wizi wa kutumia silaha", "majambazi"] },
  { code: "CRM-MUG", category: "CRI", label: "Mugging / street robbery", operation: "Robbery – Other Weapon",
    covers: "A person robbed in the street or on public transport, with a knife, panga, threats or force (mugging, snatching, phone or bag theft with violence).",
    terms: ["mugg", "mugger", "snatch", "street robbery", "robbed", "robbery", "agression", "agressé", "vol avec violence", "assalto", "roubo", "atraco", "سرقة بالإكراه", "سلب", "unyang'anyi", "kuporwa", "panya road", "panya roads", "vibaka"] },
  { code: "CRM-BAN", category: "CRI", label: "Banditry / highway robbery", operation: "Armed Banditry",
    covers: "Armed bandits holding up roads or travellers, carjackings, raids on villages or herds for gain.",
    terms: ["bandit", "highway robbery", "highway robbers", "carjack", "coupeurs de route", "bandits armés", "banditisme", "zaraguina", "قطاع الطرق", "nyang'anyi wa barabarani"] },
  { code: "CRM-BUR", category: "CRI", label: "Burglary / break-in", operation: "Theft & Burglary",
    covers: "A home, shop, office, church, school or warehouse broken into.",
    terms: ["burglar", "break-in", "broke into", "housebreak", "cambriolage", "cambriolé", "effraction", "arrombamento", "assaltaram a casa", "سطو على منزل", "اقتحام منزل", "uvunjaji", "walivunja nyumba"] },
  { code: "CRM-THF", category: "CRI", label: "Theft / stealing", operation: "Theft & Burglary",
    covers: "Property, vehicles, livestock, cables, fuel or crops stolen without a hold-up (theft, pickpocketing, cattle rustling, vandalised infrastructure stripped).",
    terms: ["theft", "stolen", "stole", "stealing", "pickpocket", "cattle rustl", "livestock theft", "cable theft", "vol de", "volé", "voleurs", "vol de bétail", "furto", "roubado", "robo de", "سرقة", "سرقات", "wizi", "wezi", "aliiba", "waliiba"] },
  { code: "CRM-LOO", category: "CRI", label: "Looting", operation: "Theft & Burglary",
    covers: "Shops, markets, warehouses, trucks or aid looted by criminals or crowds (outside a protest; looting at a protest is Protests and civil unrest).",
    terms: ["looted", "looting", "looters", "pillage", "pillards", "pillé", "pilhagem", "saqueo", "نهب", "uporaji", "waliporwa"] },
  { code: "CRM-ASL", category: "CRI", label: "Assault / stabbing", operation: "Assault / GBH",
    covers: "A person attacked and injured: beaten, stabbed, hacked with a panga or machete, acid attack.",
    terms: ["assault", "assaulted", "stabbed", "stabbing", "beaten", "hacked", "machete attack", "acid attack", "poignardé", "coups et blessures", "agressé à la machette", "esfaqueado", "agredido", "طعن", "اعتداء", "ضرب", "kudungwa kisu", "alikatwa mapanga", "kupigwa"] },
  { code: "CRM-SHO", category: "CRI", label: "Shooting", operation: "Assault / GBH",
    covers: "A criminal shooting: someone shot or shot at by gunmen with no political or military aim, killed or not.",
    terms: ["shooting", "shot dead", "gunned down", "gunfire", "shot and wounded", "tué par balle", "abattu", "baleado", "tiroteo", "إطلاق نار", "قتل بالرصاص", "kupigwa risasi", "alipigwa risasi"] },
  { code: "CRM-HOM", category: "CRI", label: "Murder / homicide", operation: "Homicide",
    covers: "A person killed by any means other than shooting (strangled, hacked, poisoned, body found with wounds), including femicide and ritual killings.",
    terms: ["murder", "murdered", "homicide", "killed", "body found", "bodies found", "femicide", "ritual killing", "meurtre", "assassiné", "corps sans vie", "homicídio", "assassinato", "asesinato", "جريمة قتل", "جثة", "mauaji", "aliuawa", "mwili"] },
  { code: "CRM-MOB", category: "CRI", label: "Mob justice", operation: "Mob Justice",
    covers: "A suspect beaten, burned or killed by a crowd.",
    terms: ["mob justice", "jungle justice", "lynch", "set ablaze by", "justice populaire", "lynchage", "linchamento", "سحل", "haki ya umati", "kuchomwa moto"] },
  { code: "CRM-SGBV", category: "CRI", label: "Sexual violence", operation: "Sexual & Gender-Based Violence",
    covers: "Rape, defilement and other sexual violence by criminals or private individuals.",
    terms: ["rape", "raped", "defile", "sexual assault", "viol", "violée", "violação", "violación", "اغتصاب", "ubakaji", "kubakwa", "unajisi"] },
  { code: "CRM-KID", category: "CRI", label: "Kidnapping", operation: "Kidnapping",
    covers: "A person kidnapped for ransom or by unknown people, or a kidnapping victim freed or found.",
    terms: ["kidnap", "abduct", "ransom", "enlèvement", "enlevé", "rançon", "rapto", "sequestro", "secuestro", "اختطاف", "فدية", "utekaji", "atekwa", "walitekwa"] },
  { code: "CRM-ARS", category: "CRI", label: "Arson / vandalism", operation: "Arson & Vandalism",
    covers: "Property deliberately set on fire or destroyed by criminals or individuals.",
    terms: ["arson", "torched", "set on fire", "vandal", "incendie criminel", "vandalisme", "fogo posto", "حريق متعمد", "uchomaji", "walichoma moto"] },
  { code: "CRM-TRF", category: "CRI", label: "Trafficking / smuggling", operation: "Trafficking & Smuggling",
    covers: "Trafficking or smuggling of drugs, arms, people, gold, fuel or wildlife; poaching; illegal mining.",
    terms: ["trafficking", "smuggl", "drug seizure", "poach", "illegal mining", "galamsey", "trafic", "contrebande", "orpaillage", "tráfico", "contrabando", "تهريب", "اتجار", "ulanguzi", "ujangili", "dawa za kulevya"] },
  { code: "CRM-EXT", category: "CRI", label: "Extortion / intimidation", operation: "Intimidation & Extortion",
    covers: "Extortion, protection rackets, threats or intimidation by criminals.",
    terms: ["extortion", "protection racket", "racket", "extorsion", "extorsão", "ابتزاز", "unyang'anyi", "vitisho"] },
  { code: "CRM-FRD", category: "CRI", label: "Fraud / cybercrime", operation: "Fraud & Cybercrime",
    covers: "Fraud, scams, counterfeiting or cybercrime with named victims or losses.",
    terms: ["fraud", "scam", "counterfeit", "cybercrime", "escroquerie", "arnaque", "cybercriminalité", "fraude", "احتيال", "ulaghai", "utapeli"] },
  { code: "CRM-GNG", category: "CRI", label: "Gang / cult violence", operation: "Gang & Cult Violence",
    covers: "Fighting or killings between gangs, cults or criminal groups.",
    terms: ["gang", "cult clash", "cultist", "kuluna", "gangs", "gangue", "pandilla", "عصابة", "عصابات", "magenge", "genge"] },
  { code: "CRM-MAR", category: "CRI", label: "Piracy / maritime crime", operation: "Maritime Crime",
    covers: "Piracy, armed robbery at sea, a vessel boarded or hijacked by criminals.",
    terms: ["pirate", "piracy", "boarded", "hijacked vessel", "piraterie", "pirates", "pirataria", "قرصنة", "uharamia"] },
];

export const INCIDENT_TYPE_BY_CODE: Record<string, IncidentType> = Object.fromEntries(INCIDENT_TYPES.map((t) => [t.code, t]));
export const INCIDENT_TYPE_CODES = INCIDENT_TYPES.map((t) => t.code);
export const typesFor = (category: TaxonomyCode | null | undefined) => INCIDENT_TYPES.filter((t) => t.category === category);

const isLatin = (w: string) => /[a-z]/i.test(w);
const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ -]/g, "[\\s-]*").replace(/['’]/g, "['’]?");
function termRe(words: string[]): RegExp {
  const parts = words.map((w) => {
    const whole = w.endsWith("$");
    const body = escape(whole ? w.slice(0, -1) : w);
    return isLatin(w) ? `(?<![\\p{L}\\p{N}])${body}${whole ? "(?![\\p{L}\\p{N}])" : ""}` : body;
  });
  return new RegExp(parts.join("|"), "giu");
}
const TYPE_RE: Record<string, RegExp> = Object.fromEntries(INCIDENT_TYPES.map((t) => [t.code, termRe(t.terms)]));

/** A type code that belongs to the category, or null. Accepts any case. */
export function asIncidentType(v: unknown, category: TaxonomyCode | null | undefined): string | null {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  const t = INCIDENT_TYPE_BY_CODE[s];
  return t && (!category || t.category === category) ? t.code : null;
}

/** The category's type whose words the text uses most, or null when none of them appears. */
export function guessIncidentType(text: string | null | undefined, category: TaxonomyCode | null | undefined): string | null {
  const t = (text ?? "").slice(0, 4000);
  let best: { code: string; n: number } | null = null;
  for (const type of typesFor(category)) {
    const n = t.match(new RegExp(TYPE_RE[type.code].source, "giu"))?.length ?? 0;
    if (n && (!best || n > best.n)) best = { code: type.code, n };
  }
  return best?.code ?? null;
}

/** The type the coder gave when it fits the category, else the best guess from the text. */
export function incidentTypeFor(given: unknown, category: TaxonomyCode | null | undefined, text: string | null | undefined): string | null {
  return asIncidentType(given, category) ?? guessIncidentType(text, category);
}

/** The types as the coder is told them, grouped under their category. */
export function incidentTypePromptText(): string {
  const head: Record<string, string> = { CON: "Non-State Armed Group (NSAG)", SEC: "State Security Forces", CRI: "Criminal" };
  return (["CON", "SEC", "CRI"] as const)
    .map((c) => `${c} ${head[c]}:\n${typesFor(c).map((t) => `   - ${t.code} ${t.label}: ${t.covers}`).join("\n")}`)
    .join("\n");
}
