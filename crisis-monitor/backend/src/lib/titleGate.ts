import { GLOBAL_LATIN_STEMS, GLOBAL_SCRIPT_WORDS } from "./globalCoverage";
import { candidatePriority, isCandidateText } from "./escalationKeywords";
import { aiSettingsNow } from "./aiSettings";
import { gateWords, stemsRegExp } from "./incidentKeywords";
import { taxonomyGate } from "./incidentTaxonomy";

/**
 * The headline gate: an article is read (and costs an AI call) only when its headline is about conflict, security,
 * crime, intercommunal violence or killing. Everything else is passed over unread.
 *
 * Deliberately over-inclusive: a headline that is not about violence but uses one of these words ("Mob of fans
 * greets team", "Strike by teachers") costs one short reading and is then rejected by the coder, whereas a missed
 * incident is lost. So the lists below are word stems, in every language the Lens reads, and include the vague
 * words headlines often use for violence ("tension", "unrest", "incident", "chaos", "residents flee").
 *
 * A headline passes when it matches:
 *   1. the escalation pipeline's own lexicons: its conflict terms, armed groups and militaries by name, and its
 *      English, French, Portuguese, Arabic, Amharic, Tigrinya, Oromo, Somali and Swahili word lists
 *      (escalationKeywords.ts);
 *   2. the stems below, by category and language, and the collection keyword library's words for each kind of
 *      incident (incidentKeywords.ts: conflict, crime, security forces action, terrorism/AOG, intercommunal
 *      violence, protests, political violence);
 *   3. the Africa-wide incident taxonomy (incidentTaxonomy.ts): fifteen categories (conflict, terrorism, crime,
 *      security forces, unrest, communal, political, disasters, accidents, health, maritime, border, kidnapping,
 *      humanitarian, infrastructure and cyber) in six languages, the indirect phrases that describe an incident
 *      ("gunshots heard", "residents flee") and early-warning language;
 *   4. any extra words an admin adds in Settings → AI reading.
 */

/** Latin-script stems. Each is matched at the start of a word ("kill" matches killed, killings, killers). */
const STEMS: Record<string, string[]> = {
  // Conflict and military activity.
  conflict: [
    "war$", "wars$", "warfare", "warring", "warlord", "conflict", "fight", "clash", "battl", "combat", "offensive", "counteroffensive", "counter-offensive",
    "hostilit", "frontline", "front line", "front-line", "airstrike", "air strike", "air raid", "strike", "struck", "drone", "missile", "rocket", "mortar",
    "shell", "bomb", "bombard", "artiller", "grenade", "sniper", "gunship", "warplane", "jet fighter", "fighter jet", "militia", "militant", "milit",
    "rebel", "insurg", "jihad", "islamist", "extremis", "terror", "armed", "gunm", "fighters", "combatant", "paramilitar", "mercenar", "troop", "soldier",
    "army", "armies", "defence force", "defense force", "peacekeep", "ceasefire", "cease-fire", "truce", "siege", "besieg", "blockade", "incursion",
    "invasion", "invad", "occupation", "occupied", "annex", "seize", "seizure", "seized", "captur", "recaptur", "retake", "retook", "overrun", "overran",
    "withdraw", "retreat", "assault", "onslaught", "escalat", "flare", "erupt", "coup$", "coups$", "putsch", "mutin", "junta", "uprising", "revolt",
    "secession", "separatis", "standoff", "stand-off", "skirmish", "firefight", "gunfight", "crossfire", "cross-fire", "hostage", "landmine", "mine blast",
    "unexploded", "ied", "explosive", "explosion", "explod", "blast", "detonat", "suicide bomb",
  ],
  // Security and unrest.
  security: [
    "security", "insecur", "attack", "ambush", "raid", "assail", "intruder", "kidnap", "abduct", "hostage", "ransom", "curfew",
    "state of emergency", "emergency rule", "martial law", "unrest", "tension", "turmoil", "chaos", "violen", "riot", "protest", "demonstrat",
    "crackdown", "clampdown", "teargas", "tear gas", "tear-gas", "live bullets", "live rounds", "gunshot", "gunfire", "shooting", "shoot", "shot",
    "police", "gendarm", "checkpoint", "roadblock", "manhunt", "arrest", "detain", "detention", "disappear", "missing", "abuse", "atrocit", "torture",
    "rape$", "raped$", "rapes$", "rapist", "sexual violence", "displac", "flee$", "flees$", "fled$", "fleeing", "evacuat", "refugee", "idp$", "idps$", "incident", "threat", "alert", "lockdown",
    "jailbreak", "prison break", "escape", "infiltrat", "spy", "espionage", "sabotag", "arson", "torch", "burn$", "burns$", "burned$", "burnt$", "burning$", "razed", "destroy", "vandal",
  ],
  // Crime.
  crime: [
    "crime", "criminal", "murder", "homicid", "manslaughter", "robber", "rob$", "robs$", "robbed$", "robbing$", "armed robbery", "heist", "burglar", "theft", "thief", "thieves", "loot",
    "bandit", "gang", "cartel", "mafia", "rustl", "cattle raid", "livestock theft", "carjack", "hijack", "pirat", "smuggl", "traffick", "poach",
    "extort", "racketeer", "stab$", "stabbed", "stabbing", "machete", "hack$", "hacked to death", "lynch", "mob$", "mobs$", "vigilant", "kangaroo court", "jungle justice", "mob justice", "extrajudicial",
    "assassin", "hitm", "contract kill", "femicide", "gbv", "gender-based violence", "domestic violence", "child abuse", "defilement",
  ],
  // Intercommunal and identity violence.
  intercommunal: [
    "intercommunal", "inter-communal", "communal", "intercommunity", "inter-community", "interethnic", "inter-ethnic", "ethnic", "tribal", "tribe",
    "clan", "sectarian", "religious violence", "herder", "pastoralist", "farmers and herders", "farmer-herder", "nomad", "grazing", "land dispute", "land conflict", "border dispute",
    "boundary dispute", "water dispute", "resource conflict", "revenge", "reprisal", "retaliat", "vendetta", "feud", "cycle of violence", "pogrom",
    "ethnic cleansing", "genocid", "hate speech", "xenophob",
  ],
  // Security posture: forces deployed, reinforced, mobilised or made more visible (15 Dec 2026). A deployment along
  // a road after ambushes, troops massed near a border, patrols stepped up before an election: each tells where the
  // state expects trouble, so the headline is read. The coder decides what is kept.
  posture: [
    "deploy", "redeploy", "re-deploy", "reinforc", "re-inforc", "beef up", "beefs up", "beefed up", "beefing up", "step up security", "steps up security",
    "stepped up security", "stepping up security", "steps up patrols", "stepped up patrols", "tighten security", "tightens security", "tightened security",
    "security tightened", "heightened security", "heighten security", "increased security", "security presence", "military presence", "police presence",
    "heavy presence", "heavy deployment", "boots on the ground", "troop surge", "surge of troops", "surge in troops", "mobilis", "mobiliz", "build-up",
    "buildup", "build up of troops", "massing", "amass", "troop movement", "troops moving", "movement of troops", "reposition", "station troops",
    "stationed", "garrison", "dispatch", "dispatches troops", "sends troops", "sent troops", "sends forces", "sent forces", "rushes troops", "rushed troops",
    "additional troops", "additional forces", "additional officers", "more troops", "extra troops", "fresh troops", "security forces", "joint forces",
    "joint operation", "security operation", "military operation", "patrol", "escort", "convoy", "on high alert", "high alert", "on alert", "on standby",
    "standby", "combing", "sweep", "cordon", "militaris", "militariz", "securitis", "securitiz", "security beefed", "security boosted", "boost security",
    "boosts security", "bolster security", "bolsters security", "bolstered security", "security measures", "security plan", "security arrangements",
    // French
    "déploi", "deploi", "redéploi", "renfort", "renforce", "présence militaire", "presence militaire", "présence sécuritaire", "dispositif sécuritaire",
    "dispositif de sécurité", "sécurisation", "securisation", "patrouill", "mobilisation", "quadrillage", "ratissage", "convoi", "escorte", "en alerte",
    "état d'alerte", "état d’alerte", "montée en puissance", "positionn",
    // Portuguese
    "destacament", "destacad", "reforço", "reforco", "reforça", "reforca", "patrulh", "presença militar", "mobilização", "mobilizacao", "escolta", "em alerta",
    // Swahili
    "doria", "kuimarisha usalama", "imarisha usalama", "ulinzi umeimarishwa", "usalama umeimarishwa", "wametumwa", "kutumwa", "kupelekwa", "wamepelekwa",
    // Hausa and Somali
    "an tura", "tura sojoji", "jami'an tsaro", "la geeyay", "la dhigay ciidamo", "ciidamo la geeyay", "xoojin", "ilaalin",
  ],
  // Killing, death and harm.
  killing: [
    "kill", "dead$", "deadly", "death", "die$", "died$", "dies$", "dying$", "toll$", "fatal", "fatalit", "casualt", "massacr", "slaughter", "slay", "slain", "executed$", "execution", "executes$",
    "behead", "decapitat", "murder", "bodies", "body$", "corpse", "human remains", "mass grave", "lives lost", "lost lives", "lose lives", "perish", "wound",
    "injur", "maim", "hurt", "victim", "survivor", "bloodshed", "bloody", "bloodbath", "carnage", "funeral", "mourn",
  ],
  french: [
    "attaqu", "assaut", "tué", "tués$", "tuerie", "mort$", "morts$", "mortel", "décès", "blessé", "victime", "massacr", "assassin", "meurtr", "égorg", "decapit", "décapit",
    "affront", "heurt", "combat", "guerre", "conflit", "violen", "insécurit", "sécurit", "armée", "militaire", "soldat", "gendarm", "police$", "policier", "policiers$", "rebelle",
    "milice", "milicien", "djihad", "jihad", "terroris", "islamist", "extrémist", "enlèvement", "enlev", "kidnapp", "otage", "rançon", "frappe", "drone",
    "bombard", "obus", "explos", "engin explosif", "mine$", "mines antipersonnel", "embuscade", "incursion", "braquag", "bandit", "coupeurs de route", "pillag", "vol de bétail",
    "incendi", "brûl", "couvre-feu", "déplac", "fuient", "fuite", "réfugi", "intercommunautaire", "communautaire", "ethnique", "éleveur",
    "représaill", "vengeance", "coup d'état", "coup d’état", "putsch", "mutin", "manifest", "émeute", "répression", "tension", "crise sécuritaire",
    "fusillade", "tirs", "coups de feu", "arrestation", "arrêté", "disparu", "viol", "charnier", "corps sans vie", "cadavre", "carnage", "drame$",
  ],
  portuguese: [
    "ataque", "atac", "morto$", "mortos$", "morta$", "mortas$", "morte$", "mortes$", "morre", "assassin", "ferid", "vítima", "massacr", "chacina", "guerra", "conflito", "confronto", "combate", "violên", "insegur",
    "segurança", "exército", "militar", "soldado", "polícia", "insurgen", "terroris", "jihad", "extremis", "rapto", "rapt", "sequestr", "refém", "reféns",
    "emboscada", "explos", "bomba", "tiroteio", "disparo", "baleado", "bandid", "assalto", "roubo", "saque", "incêndi", "queimad", "deslocad", "refugiad",
    "fuga$", "fogem", "étnic", "tribal", "golpe", "motim", "manifesta", "tumulto", "repressão", "tensão", "detid", "preso", "desaparecid", "violação",
  ],
  swahili: [
    "vita$", "mapigano", "pigana", "shambulio", "shambulizi", "mashambulizi", "shambulia", "ghasia", "vurugu", "fujo", "machafuko", "mzozo", "mgogoro",
    "uhasama", "mauaji", "kuua", "uawa", "wauawa", "majeruhi", "jeruhi", "wafu", "maiti", "miili", "wanamgambo", "magaidi", "ugaidi", "waasi",
    "jeshi", "wanajeshi", "askari", "polisi", "majambazi", "ujambazi", "wezi", "wizi", "utekaji", "teka$", "tekwa", "mateka", "risasi", "mlipuko", "bomu",
    "usalama", "ukosefu wa usalama", "maandamano", "wakimbizi", "kukimbia", "ukabila", "kikabila", "uvamizi", "vamia", "wavamizi", "wizi wa mifugo",
  ],
  hausa: [
    "hari$", "kai hari", "kashe", "an kashe", "kisan", "yan bindiga", "'yan bindiga", "’yan bindiga", "yan ta'adda", "'yan ta'adda", "ta'addanci",
    "garkuwa", "sace", "sacewa", "rikici", "fadan", "tsaro", "rashin tsaro", "sojoji", "yan sanda", "'yan sanda", "barayi", "mutuwa",
    "ya rasu", "jikkata", "boko haram", "makiyaya", "gudun hijira",
  ],
  somali: [
    "dagaal", "weerar", "dilay", "dileen", "la dilay", "dhimash", "dhaawac", "qarax", "ciidam", "duqeyn", "xasuuq", "colaad", "amni", "nabadgelyo", "argagixis",
    "burcad", "afduub", "barakac", "isku dhac", "shabaab", "maleeshiyaad",
    "khawaarij", "daacish", "hawlgal", "laayey", "toogash", "rasaas", "miino", "is-qarxin", "isqarxin", "gaadmo", "dhagarqab", "xabsi",
  ],
  kirundi_kinyarwanda: ["bishwe", "yishwe", "barishwe", "barashwe", "yarashwe", "amasasu", "amasase", "igitero", "ibitero", "inkoho", "intwaro", "abarwanyi", "inyeshyamba", "umutekano", "yanyurujwe", "barafashwe", "gupfungwa", "impunzi", "intambara", "imirwano", "ubwicanyi", "ibisasu"],
  oromo: ["rasaas", "ajjeefam", "ajjeesan", "ajjeese", "lolli", "humnoota", "poolisii", "hidhaman", "waraanni", "weerara", "lola$", "waraana", "haleel", "ajjeef", "ajjeech", "loltoota", "buqqa", "nageenya", "miidhaa", "lubbuu", "hidhame", "ukkaamf", "shanee"],
  kinyarwanda_kirundi: ["intambara", "abishwe", "yishwe", "bishwe", "kwica", "umutekano", "abarwanyi", "ibitero", "igitero", "impunzi", "inyeshyamba"],
  // Spanish (Western Sahara and Equatorial Guinea press).
  spanish: [
    "ataque", "atac", "muerto", "muertos$", "muerte", "asesin", "herido", "víctima", "victima", "masacr", "matanza", "guerra", "conflicto", "enfrentamiento",
    "combate", "violencia", "insegur", "ejército", "militar", "soldado", "policía", "rebelde", "milicia", "terroris", "yihad", "secuestr", "rehén", "rehenes",
    "emboscada", "explosi", "bomba", "tiroteo", "disparo", "bombarde", "dron", "saqueo", "incendi", "desplazad", "refugiad", "huyen", "golpe de estado",
    "motín", "manifestaci", "disturbio", "represión", "detenid", "arrestad", "desaparecid", "violación", "fosa común", "cadáver",
  ],
  // Kinyarwanda and Kirundi (Rwanda, Burundi, eastern DRC).
  kinyarwanda: [
    "intambara", "imirwano", "abishwe", "yishwe", "bishwe", "kwica", "barishe", "igitero", "ibitero", "abarwanyi", "inyeshyamba", "ingabo", "abasirikare",
    "polisi", "umutekano", "impunzi", "bahunze", "guhunga", "abakomeretse", "yakomeretse", "amasasu", "igisasu", "ibisasu", "ubwicanyi", "jenoside",
    "gushimuta", "bashimuswe", "ubujura", "abajura", "intwaro", "imbonerakure", "inzirabwoba",
  ],
  // Sango (Central African Republic).
  sango: ["bira$", "abira", "kpale", "zo kue", "kui$", "akui", "fa zo", "afa zo", "a-turugu", "aturugu", "asurusu", "gbanda", "ngangu", "zia ngonga", "kpe$"],
  lingala: ["bitumba", "etumba", "babomi", "koboma", "basoda", "mobulu", "bayibi", "banyokoli", "kobunda"],
};

/** Scripts without word boundaries: matched anywhere in the headline. */
const NON_LATIN = [
  // Arabic
  "قتل", "قتلى", "قتيل", "مقتل", "اغتيال", "إعدام", "هجوم", "هجمات", "اشتباك", "اقتتال", "مواجهات", "معارك", "معركة", "قصف", "غارة", "غارات", "مسيرة",
  "مسيّرة", "صاروخ", "انفجار", "تفجير", "عبوة", "اختطاف", "خطف", "رهائن", "إرهاب", "ارهاب", "مليشيا", "ميليشيا", "متمرد", "مسلح", "الجنجويد", "الدعم السريع",
  "الجيش", "عسكري", "قوات", "أمن", "امن", "أمني", "توتر", "عنف", "احتجاج", "مظاهرات", "شغب", "قبلي", "قبلية", "طائفي", "نهب", "سرقة", "عصابة", "جريمة",
  "مجزرة", "إبادة", "نزوح", "نازحين", "لاجئين", "جرحى", "مصاب", "ضحايا", "جثث", "حصار", "هدنة", "انقلاب", "اعتقال", "اختفاء", "اغتصاب", "حريق", "إحراق",
  "نشر قوات", "انتشار", "تعزيزات", "تعزيز", "حشود", "حشد", "دوريات", "دورية", "استنفار", "تأهب", "تأمين", "قوات إضافية", "تحركات عسكرية", "إعادة انتشار",
  // Amharic and Tigrinya (Ge'ez script)
  "ጦርነት", "ውጊያ", "ጥቃት", "ግጭት", "ተገደ", "ተገድ", "ግድያ", "ሞቱ", "ሞት", "ቆሰሉ", "ቁስለኛ", "ታጣቂ", "ሽፍታ", "ዘረፋ", "ወንጀል", "ጸጥታ", "ፀጥታ", "ሁከት", "ብጥብጥ",
  "ታገቱ", "እገታ", "ፍንዳታ", "ድሮን", "ሰራዊት", "ሠራዊት", "መከላከያ", "ተፈናቀ", "መፈናቀ", "ፋኖ", "ሸኔ", "ውግእ", "መጥቃዕቲ", "ተቐቲ", "ዕጥቀ",
  "ተኩስ", "ጦር", "ወታደር", "ሚሊሻ", "ታጣቂዎች", "ታፍነ", "ዕገታ", "ቦምብ", "ፖሊስ", "እስር", "ስደተኛ", "ተዋጊ", "አማፂ", "አማጺ",
  "ሕወሓት", "ህወሓት", "ኦነግ", "ኮማንድ ፖስት", "አስቸኳይ ጊዜ", "ሰዓት እላፊ",
  // Tigrinya
  "ኲናት", "ኩናት", "ተቐቲሎም", "ተቐቲሉ", "ሞይቶም", "ቆሲሎም", "ደብዳብ", "ምትኳስ", "ኣጽዋር", "ተጋደልቲ", "ዝተፈናቐሉ",
  "ህልቂት", "ተኣሲሩ", "ተኣሲሮም", "ወራሪ", "ተሃሪሙ", "ዕግርግር", "ሓይልታት", "ምክልኻል", "ተወጊኡ", "ተወጊኦም", "ዝተቐትሉ", "ተጨፍጭ", "ጭፍጨፋ", "ተኮሰ",
];

// The rest of the world's languages (lib/globalCoverage.ts): Cyrillic, Persian, Urdu, Hindi, Bengali, Thai, Chinese.
NON_LATIN.push(...GLOBAL_SCRIPT_WORDS);

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ -]/g, "[\\s-]*").replace(/['’]/g, "['’]?");
const ALL = [...new Set([...Object.values(STEMS).flat(), ...GLOBAL_LATIN_STEMS].map((s) => s.toLowerCase()))].sort((a, b) => b.length - a.length);
/** A stem at the start of a word, the rest of the word free ("kill" → killed, killings); a word ending in "$" is
 *  matched only whole, where its stem would catch unrelated words ("rob" → Robert, "die" → diesel, "mort" →
 *  mortgage). */
const STEM_RE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${ALL.map((w) => (w.endsWith("$") ? `${escape(w.slice(0, -1))}(?![\\p{L}\\p{N}])` : escape(w))).join("|")})`,
  "iu"
);

/** The collection keyword library (incidentKeywords.ts). */
const LIBRARY_RE = stemsRegExp(gateWords());

let extraFor = "";
let extraRe: RegExp | null = null;
/** The admin's own extra words (Settings → AI reading), one per line or comma-separated; each matched as a stem. */
function extraWords(): RegExp | null {
  const raw = `${aiSettingsNow().extraKeywords ?? ""}\n${aiSettingsNow().taughtKeywords ?? ""}`;
  if (raw === extraFor) return extraRe;
  extraFor = raw;
  const words = raw
    .split(/[\n,;]+/)
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 2)
    .slice(0, 500);
  extraRe = words.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(escape).join("|")})|${words.filter((w) => !/[a-z]/i.test(w)).map(escape).join("|") || "(?!)"}`, "iu") : null;
  return extraRe;
}

export function titleIsRelevant(title: string | null | undefined): boolean {
  const t = (title ?? "").trim();
  if (!t) return false;
  return STEM_RE.test(t) || LIBRARY_RE.test(t) || NON_LATIN.some((w) => t.includes(w) || t.toLowerCase().includes(w)) || isCandidateText(t) || candidatePriority(t) > 0 || taxonomyGate(t) || !!extraWords()?.test(t);
}

/** What an item is judged by: its headline and the start of its text (a feed's summary, or a post's opening).
 *  The text counts too because many headlines say little ("Ethiopia News: …"), and a Telegram post's "headline"
 *  is only its first line, often a tag or a date, with the event in the lines below. */
export function gateText(c: { title?: string | null; feedText?: string | null; origin?: string }): string {
  if (c.origin === "telegram" || c.origin === "x") return `${c.title ?? ""} ${firstParagraphs(c.feedText ?? "", 2)}`.trim();
  return `${c.title ?? ""} ${(c.feedText ?? "").slice(0, 400)}`.trim();
}

/** A post's first `n` paragraphs (lines with text; a tag-only line such as "#Tikvah" does not count as one). */
export function firstParagraphs(text: string, n: number): string {
  const paras = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^(?:[#@][\p{L}\p{N}_]+\s*)+$/u.test(p));
  return paras.slice(0, n).join(" ").slice(0, 1200);
}
