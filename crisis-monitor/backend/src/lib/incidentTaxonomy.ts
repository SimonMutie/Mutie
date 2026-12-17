import { globalSearches, type GlobalSearch, type StreamSpec } from "./globalCoverage";
/**
 * The Africa-wide security incident taxonomy (Afrilens master collection library, December 2026): fourteen primary
 * categories (the armed ones by who did it: Non-State Armed Group, State Security Forces, Criminal; each maps onto
 * one of the eight master categories in incidentTypes.ts), each with its keywords in English, French, Arabic, Portuguese, Spanish and Swahili, the indirect
 * phrases that describe an incident without naming it, early-warning language, regional and country terms, and the
 * news-search streams the crawl runs for every African country.
 *
 * What it drives:
 *  - the headline gate (titleGate.ts): any keyword or trigger phrase gets an item read;
 *  - the crawl's news searches (data/africaSources.ts → taxonomySearchSources): nine streams per country, in English
 *    and in the country's other news languages, each a Bing News search refreshed every 15 minutes;
 *  - the coder (escalationCoder.ts): every coded event carries one primary category and any secondary ones, and
 *    non-armed incidents (crime, accidents, disasters, outbreaks, infrastructure, maritime and border) are recorded
 *    and mapped rather than dropped;
 *  - the map: markers take their category's colour.
 *
 * Matching follows incidentKeywords.ts: a Latin-script term is a stem at the start of a word ("kidnap" → kidnapped),
 * "$" at the end means whole word only, spaces and hyphens match either way, case is ignored. Arabic and Ge'ez terms
 * match anywhere (their prefixes attach to the word). These are search vocabulary, not proof that an incident
 * happened or that a group was responsible: the coder decides from the full article.
 */
import { SAHEL_FRENCH } from "../data/sahelFrench";

export type TaxonomyCode = "CON" | "CRI" | "SEC" | "PRO" | "COM" | "POL" | "DIS" | "ACC" | "HEA" | "MAR" | "BOR" | "KID" | "HUM" | "INF";

export interface TaxonomyCategory {
  code: TaxonomyCode;
  label: string;
  /** What the category covers, as the coder is told. */
  covers: string;
  /** Marker colour on the map. */
  color: string;
  /** Tier 1, direct incident words, by language. */
  en: string[];
  fr: string[];
  ar: string[];
  pt: string[];
  es: string[];
  sw: string[];
  /** Search groups: short OR lists run with each country's name. English, then the other languages. */
  search: { en: string; fr?: string; pt?: string; ar?: string; es?: string; sw?: string };
}

export const TAXONOMY: TaxonomyCategory[] = [
  {
    code: "CON",
    label: "Non-State Armed Group (NSAG)",
    covers: "Any incident whose perpetrator, or the side that started it, is a non-state armed group: rebels, insurgents, armed opposition, separatists, and terrorist or jihadist groups (RSF, SPLA-IO, NAS, M23, ADF, al-Shabaab, ISWAP, Boko Haram, JNIM, IS-Sahel, Fano, OLA, CPC, 3R and the like). Attacks, shootings, clashes, ambushes, artillery and rocket fire, drone strikes, IEDs and suicide bombings, targeted killings and executions, abductions, towns taken or besieged, looting and burning, sexual violence, threats and extortion, fighters massing.",
    color: "#dc2626",
    en: [
      "armed conflict", "armed clash", "heavy fighting", "renewed fighting", "fierce fighting", "fighting erupt", "fighting broke out", "hostilities", "military offensive", "counteroffensive",
      "counter-offensive", "ground offensive", "airstrike", "air strike", "air raid", "aerial bombardment", "bombard", "artillery", "shelling", "shelled", "mortar", "rocket attack", "rocket fire",
      "missile strike", "drone strike", "drone attack", "armed confrontation", "cross-border attack", "border clash", "territorial advance", "insurgent offensive", "rebel offensive",
      "rebel attack", "militant attack", "guerrilla", "siege", "besieged", "encircle", "ambush", "infiltrat", "ceasefire violation", "truce violation", "violated the ceasefire",
      "resumption of hostilities", "attack on military base", "military base attack", "attack on convoy", "military convoy", "attack on police station", "police post attacked",
      "attack on peacekeepers", "peacekeepers attacked", "town captured", "captured the town", "seized control", "took control of", "recaptured", "retook", "overran", "fell to",
      "civilian casualties", "military casualties", "fighters killed", "soldiers killed", "troops killed", "rebels killed", "militants killed", "forced recruitment", "child soldier",
      "frontline", "front line", "gun battle", "exchange of fire", "firefight", "skirmish", "warplane", "fighter jet", "gunship", "heavy weapons", "tank fire",
      "terrorist attack", "terror attack", "terrorism", "terrorist", "suicide bomb", "suicide attack", "suicide vest", "bombing", "bomb blast", "improvised explosive", "ied$", "ieds$",
      "roadside bomb", "car bomb", "vehicle-borne", "vbied", "explosion", "blast", "explosions", "detonat", "armed assault", "mass shooting", "coordinated attack", "extremist",
      "violent extremism", "jihadist", "jihadi", "islamist militant", "radicalis", "radicaliz", "terrorist cell", "claimed responsibility", "claimed the attack", "attack foiled",
      "foiled plot", "terror plot", "planned attack", "attempted attack", "explosive device", "bomb threat", "unexploded ordnance", "landmine", "land mine", "explosive remnants",
      "al-shabaab", "al shabaab", "shabaab", "boko haram", "iswap", "islamic state", "isis$", "is-sahel", "isgs", "jnim", "aqim", "al-qaeda", "al qaeda", "ansaru", "lakurawa",
      "adf$", "allied democratic forces", "iscap", "ahlu sunnah", "al-sunnah", "mahmuda", "katiba", "macina", "ansarul islam",
    ],
    fr: [
      "conflit armé", "affrontements", "affrontement", "combats", "attaque armée", "offensive", "contre-offensive", "frappe aérienne", "frappes aériennes", "bombardement", "pilonnage",
      "obus", "tirs de mortier", "roquette", "frappe de drone", "embuscade", "siège", "encerclement", "violation du cessez-le-feu", "reprise des hostilités", "accrochage", "accrochages",
      "prise de la ville", "ont pris le contrôle", "repris le contrôle", "militaires tués", "soldats tués", "rebelles", "groupe armé", "groupes armés", "assaut", "front",
      "attaque terroriste", "attentat", "attentat-suicide", "kamikaze", "engin explosif", "engin explosif improvisé", "mine artisanale", "explosion", "djihadiste", "djihadistes",
      "jihadiste", "terroriste", "terroristes", "groupe terroriste", "hommes armés non identifiés", "revendiqué", "complot déjoué", "eiis", "état islamique", "gsim", "aqmi",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "attaque jihadiste", "attaque djihadiste", "attaques terroristes", "assaillants", "hommes armés", "individus armés", "individus armés non identifiés", "hani$", "groupes armés terroristes", "gat$", "terroristes présumés", "présumés jihadistes", "présumés djihadistes", "djihadistes présumés", "jihadistes", "combattants", "insurgés", "miliciens", "milices armées", "katiba", "jnim$", "gsim$", "eigs$", "état islamique au sahel", "état islamique en afrique de l'ouest", "eis$", "issp$", "boko haram", "iswap", "daech", "daesh", "al-qaïda", "ansarul islam", "front de libération de l'azawad", "fla$", "csp-dpa", "coordination des mouvements de l'azawad", "rebelles touareg", "fact$", "ccmsr", "rebelles tchadiens", "poste militaire attaqué", "camp militaire attaqué", "attaque contre la position", "attaque de la base", "base militaire attaquée", "position de l'armée", "embuscade tendue", "tombés dans une embuscade", "engins explosifs", "eei$", "explosion d'une mine", "a sauté sur une mine", "sauté sur un engin", "attentat suicide", "roquettes", "drone kamikaze", "frappes de drones", "bombardements", "se sont emparés", "sous blocus", "blocus", "assiégée", "incendié", "incendiés", "villages incendiés", "ont incendié", "pillé", "pillés", "exécutés", "égorgé", "égorgés", "décapité", "décapités", "massacre", "massacres", "tuerie", "tueries", "tués", "tuées", "civils tués", "victimes civiles", "convoi attaqué", "convoi de ravitaillement", "recrutement forcé", "enfants soldats", "prélèvement de la zakat", "imposent la zakat",
      // Francophone Africa, local variants included (12 Dec 2026).
      "groupe armé non étatique", "groupes armés non étatiques", "présumés terroristes", "éléments terroristes", "éléments armés", "bandes armées", "groupes rebelles", "mouvement rebelle", "mouvements rebelles", "coalition rebelle", "rébellion", "insurrection", "insurgés islamistes", "islamistes armés", "jihadistes présumés", "combattants jihadistes", "milice armée", "miliciens armés", "seigneur de guerre", "attaque meurtrière", "attaques meurtrières", "attaque sanglante", "attaque simultanée", "attaques simultanées", "attaque complexe", "raid", "incursion armée", "incursion terroriste", "assaut contre", "attaque de village", "village attaqué", "localité attaquée", "attaque du camp", "camp attaqué", "poste attaqué", "attaque d'un convoi", "convoi militaire attaqué", "embuscade meurtrière", "pris en embuscade", "engins explosifs improvisés", "explosion d'un engin", "explosion d'engin", "mine antipersonnel", "engin piégé", "véhicule piégé", "voiture piégée", "moto piégée", "ceinture d'explosifs", "double attentat", "attentat à la bombe", "explosion meurtrière", "obus de mortier", "tirs d'obus", "tirs de roquettes", "bombardements aériens", "drone armé", "drones armés", "frappe de drone meurtrière", "bombardé", "pilonné", "pilonnés", "chute de la ville", "contrôle de la localité", "retrait de l'armée", "ville tombée", "sous contrôle des rebelles", "sous contrôle jihadiste", "assiégé", "assiégés", "blocus jihadiste", "blocus terroriste", "fermeture des routes par", "maisons incendiées", "greniers incendiés", "boutiques incendiées", "cases incendiées", "bétail emporté", "bœufs emportés", "enlèvement de bétail", "exécutions sommaires de civils", "exécutés sommairement", "décapitation", "massacre de civils", "tuerie de masse", "fosse commune", "charnier", "dizaines de morts", "bilan lourd", "bilan provisoire", "villageois tués", "fidèles tués", "chrétiens tués", "musulmans tués", "imam tué", "chef de village tué", "chef coutumier tué", "conseiller municipal tué", "enseignant tué", "élèves enlevés", "femmes enlevées", "recrutement d'enfants", "enfants associés", "violences sexuelles liées au conflit", "esclaves sexuelles", "mariage forcé", "prêche", "prêches forcés", "impôt islamique", "zakat forcée", "interdiction de circuler", "engins explosifs posés", "déminage", "adf$", "m23$", "afc$", "alliance fleuve congo", "codeco$", "twirwaneho", "nyatura", "fdlr$", "maï-maï", "mai-mai", "raia mutomboki", "wazalendo", "red-tabara", "fln$", "mfdc$", "polisario", "aqmi$", "al-mourabitoune", "iswap$",
      // Headline verbs in the present, as French headlines use them.
      "tuent", "abattent", "attaquent", "massacrent", "égorgent", "exécutent", "incendient", "pillent", "enlèvent", "sèment la terreur", "sème la terreur", "terrorisent", "prennent le contrôle", "s'emparent", "assiègent", "bombardent", "pilonnent", "frappent",
    ],
    ar: [
      "اشتباكات", "اشتباك", "معارك", "معركة", "قتال", "نزاع مسلح", "قصف", "غارة", "غارات", "غارة جوية", "مسيرة", "مسيّرة", "طائرة مسيرة", "صاروخ", "صواريخ", "مدفعية", "حصار",
      "كمين", "هجوم مسلح", "سيطرة", "استعادة", "هدنة", "خرق الهدنة", "انتهاك وقف إطلاق النار", "قوات الدعم السريع", "الجيش", "متمردين", "مسلحين",
      "هجوم إرهابي", "إرهابي", "ارهابي", "إرهاب", "تفجير", "انتحاري", "عبوة ناسفة", "سيارة مفخخة", "انفجار", "تنظيم الدولة", "داعش", "الشباب", "بوكو حرام", "القاعدة", "متطرف", "جهادي",
    ],
    pt: [
      "conflito armado", "ataque armado", "confrontos", "combates", "ofensiva", "bombardeamento", "ataque aéreo", "emboscada", "cerco", "insurgentes", "grupos armados", "militares mortos",
      "violação do cessar-fogo", "tomaram o controlo", "retomaram",
      "ataque terrorista", "terroristas", "atentado", "explosão", "engenho explosivo", "bomba", "jihadistas", "extremistas", "insurgência", "estado islâmico",
    ],
    es: ["conflicto armado", "ataque armado", "enfrentamientos", "combates", "bombardeo", "ataque aéreo", "emboscada", "asedio", "grupos armados", "rebeldes",
      "ataque terrorista", "atentado", "explosión", "artefacto explosivo", "coche bomba", "yihadistas", "terroristas",
    ],
    sw: ["mapigano", "vita$", "mashambulizi", "shambulio", "waasi", "wanamgambo", "mashambulio ya anga", "kombora", "makombora", "ndege isiyo na rubani", "kuvizia", "kuzingira", "majeshi", "uvamizi", "jeshi la wananchi", "milio ya risasi", "mashambulizi ya silaha",
      "ugaidi", "magaidi", "gaidi", "shambulio la kigaidi", "bomu", "mlipuko", "vilipuzi", "kilipuzi", "kujitoa mhanga", "al-shabaab", "milipuko", "vitisho vya usalama", "washukiwa wa ugaidi", "vikundi vya kigaidi", "magaidi", "ugaidi wa kimataifa", "itikadi kali", "misimamo mikali", "mashambulizi ya kigaidi", "vitisho vya kigaidi", "makundi yenye silaha", "ufadhili wa ugaidi", "uajiri wa wapiganaji",
      // Comprehensive Swahili (12 Dec 2026).
      "wapiganaji", "washambuliaji", "kundi la waasi", "watu wenye silaha", "mapigano makali", "walivamia kijiji", "kuvamia kambi", "kambi ya jeshi ilishambuliwa", "msafara ulishambuliwa", "kuvizia msafara", "shambulio la droni", "ndege zisizo na rubani", "shambulio la anga", "mashambulizi ya anga", "walifyatua risasi", "ufyatuaji wa risasi", "kuteka mji", "waliuteka mji", "walidhibiti mji", "kurusha makombora", "bomu la kutegwa", "mlipuko wa bomu", "kujitoa muhanga", "shambulio la kujitoa muhanga", "wanajihadi", "washambulia", "washambuliwa", "wauawa na wanamgambo",
    ],
    search: {
      en: '"armed clashes" OR "heavy fighting" OR airstrike OR "drone strike" OR shelling OR ambush OR "rebels attack" OR "militants attack" OR "military operation" OR "ceasefire violation"',
      fr: 'affrontements OR combats OR "attaque armée" OR "frappe aérienne" OR drone OR embuscade OR bombardement OR "groupe armé"',
      pt: 'confrontos OR "ataque armado" OR insurgentes OR emboscada OR bombardeamento OR "grupos armados"',
      ar: 'اشتباكات OR قصف OR غارة OR مسيرة OR "هجوم مسلح" OR معارك',
      es: 'enfrentamientos OR "ataque armado" OR bombardeo OR emboscada',
      sw: 'mapigano OR shambulio OR waasi OR wanamgambo',
    },
  },
  {
    code: "CRI",
    label: "Criminal",
    covers: "Any criminal incident not done by a non-state armed group or the state security forces: muggings and street robbery, armed robbery, burglary and break-ins, theft and stealing (cattle rustling included), looting, assault and stabbing, shootings and murders, mob justice, sexual violence, kidnapping for ransom, arson and vandalism, banditry and highway robbery, gang and cult violence, trafficking and smuggling, extortion, fraud, piracy.",
    color: "#2563eb",
    en: [
      // Fights and scuffles, wherever they happen — between officials, at a match, in a market (13 Dec 2026): read
      // in full, and the AI keeps only the physical ones.
      "altercation", "scuffle", "brawl", "fistfight", "fist fight", "came to blows", "punched", "slapped", "physical confrontation",
      "mugging", "mugged", "muggers", "burglary", "burglars", "break-in", "theft", "stolen", "pickpocket", "snatched", "assaulted", "looters", "housebreaking",
      "homicide", "murder", "murdered", "attempted murder", "manslaughter", "mass killing", "multiple killings", "shooting", "shot dead", "gunned down", "gunfire", "armed robbery",
      "robbers", "robbery", "gang violence", "gang-related", "gangsters", "stabbing", "stabbed", "hacked to death", "lynch", "lynched", "mob justice", "jungle justice", "mob killing",
      "vigilante", "sexual assault", "rape$", "raped", "femicide", "gender-based violence", "child abuse", "human trafficking", "trafficked", "smuggl", "extortion", "torture",
      "criminal syndicate", "criminal network", "criminal gang", "organised crime", "organized crime", "drug trafficking", "narcotics", "drug seizure", "cocaine", "heroin",
      "arms trafficking", "illegal firearms", "illicit weapons", "migrant smuggling", "wildlife trafficking", "poaching", "poachers", "ivory", "rhino horn", "pangolin", "illegal mining",
      "galamsey", "zama zama", "zama-zama", "gold smuggling", "fuel smuggling", "oil theft", "bunkering", "pipeline vandal", "cargo theft", "carjack", "cattle rustl", "rustlers",
      "livestock theft", "cattle raid", "banditry", "bandits", "bandit attack", "highway robbery", "highway bandits", "armed gang", "cult clash", "cultist", "cult-related",
      "ritual killing", "ritual murder", "witchcraft-related", "witch-hunt", "human sacrifice", "land grab", "illegal logging", "body found", "bodies found", "dumped body",
      "unknown gunmen", "gunmen", "taxi violence", "xenophobic",
    ],
    fr: [
      "cambriolage", "cambriolé", "agression", "agressé", "voleurs", "pillards", "vol avec violence", "vol de moto",
      "meurtre", "assassinat", "assassiné", "homicide", "braquage", "braqueurs", "vol à main armée", "coupeurs de route", "bandits armés", "banditisme", "criminalité", "gang",
      "kuluna", "enlèvement", "trafic de drogue", "trafic d'armes", "traite des êtres humains", "orpaillage illégal", "orpaillage clandestin", "contrebande", "vol de bétail",
      "justice populaire", "lynchage", "corps sans vie", "retrouvé mort", "tué par balle", "abattu", "poignardé", "viol",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "braquages", "braqué", "voleurs de bétail", "cambrioleurs", "agressée", "poignardée", "tué à l'arme blanche", "coups de couteau", "coups de machette", "meurtres", "assassinée", "abattus", "retrouvée morte", "cadavre", "zaraguinas", "zaraguina", "grand banditisme", "enlèvement contre rançon", "kidnappeurs", "trafiquants", "stupéfiants", "saisie de drogue", "chanvre indien", "tramadol", "orpailleurs", "vindicte populaire", "lynché", "violée", "viols", "escroquerie", "cybercriminalité", "incendie criminel", "racket", "extorsion", "délinquants", "délinquance", "gangs", "microbes", "bébés noirs",
      // Francophone Africa, local variants included (12 Dec 2026).
      "malfrats", "malfaiteurs", "voyous", "truands", "bandits", "bandits de grand chemin", "vol à l'arraché", "arrachage", "vol de sac", "pickpocket", "vol de motos", "vols de motos", "vol de voiture", "vol de véhicule", "vol de bœufs", "vols de bétail", "voleurs de bœufs", "vol de câbles", "vol de carburant", "cambriolés", "effraction", "attaque à main armée", "braquée", "braquage d'une banque", "braquage d'un bus", "attaque d'un bus", "attaque d'un car", "rançonnés", "rançonnage", "escrocs", "arnaque", "arnaqueurs", "brouteurs", "feymen", "faux billets", "fausse monnaie", "cyberescroquerie", "agressions", "agresseurs", "agression à la machette", "coupe-coupe", "arme blanche", "armes blanches", "coups et blessures", "tabassé", "passé à tabac", "brûlé vif", "brûlés vifs", "immolé", "meurtrier", "homicide volontaire", "tué par balles", "abattue", "règlement de comptes", "balle perdue", "crime passionnel", "drame conjugal", "féminicide", "infanticide", "parricide", "crime rituel", "crimes rituels", "sorcellerie", "accusé de sorcellerie", "découverte macabre", "corps calciné", "retrouvé pendu", "violées", "viol collectif", "pédophilie", "abus sexuels", "attentat à la pudeur", "enlèvement d'enfant", "traite des personnes", "trafic d'enfants", "trafic de migrants", "passeurs", "trafiquants de drogue", "cocaïne", "cannabis", "chanvre", "kush", "saisie de cocaïne", "détention illégale d'armes", "armes de fabrication artisanale", "fusil de chasse", "kalachnikov", "contrebande de carburant", "trafic d'or", "exploitation illégale", "braconnage", "braconniers", "trafic d'ivoire", "coupe illégale de bois", "incendie volontaire", "dahalos", "kulunas", "gnambros", "coupeurs de routes", "bandes rivales", "guerre des gangs", "bagarre rangée", "rixe", "rixes", "échauffourées", "bastonnades",
      "altercation", "vive altercation", "altercation physique", "bagarre", "bagarres", "en sont venus aux mains", "en est venu aux mains", "giflé", "gifle", "coups de poing", "a été frappé", "violemment pris à partie", "pris à partie",
      // Headline verbs in the present, as French headlines use them.
      "tue$", "abat", "braquent", "braque", "agressent", "agresse", "lynchent", "poignarde", "poignardent", "dépouillent", "dépouille", "rançonnent", "volent", "dévalisent", "dévalise", "cambriolent", "égorge", "assassine", "assassinent", "violent une", "viole une",
    ],
    ar: ["جريمة قتل", "جريمة", "قتل", "سطو مسلح", "سرقة", "عصابة", "عصابات", "تهريب", "اتجار بالبشر", "مخدرات", "سلب", "نهب", "طعن", "اغتصاب", "جثة"],
    pt: ["homicídio", "assassinato", "assassinado", "assalto à mão armada", "assalto", "roubo", "gangues", "tráfico de droga", "tráfico humano", "contrabando", "linchamento", "baleado", "esfaqueado", "corpo encontrado", "violação"],
    es: ["homicidio", "asesinato", "asesinado", "robo a mano armada", "atraco", "pandillas", "narcotráfico", "tráfico de personas", "contrabando"],
    sw: [
      "mauaji", "aliuawa", "waliuawa", "kuuawa", "ujambazi", "majambazi", "jambazi", "wizi wa mifugo", "wezi wa mifugo", "uporaji", "wizi wa kutumia silaha", "genge", "magenge",
      "kupigwa risasi", "alipigwa risasi", "kudungwa kisu", "ubakaji", "kubakwa", "ulanguzi", "biashara ya dawa za kulevya", "mihadarati", "haki ya umati", "mwili ulipatikana",
      "uhalifu", "uhalifu wa kupangwa", "wizi", "unyang'anyi", "usafirishaji wa dawa za kulevya", "usafirishaji haramu wa binadamu", "usafirishaji haramu", "biashara haramu", "silaha haramu", "uteketezaji wa mali", "watu wasiojulikana", "panya road", "panya roads", "wahalifu", "ujangili", "majangili", "wizi wa magari", "mauaji ya kikatili", "alikatwa mapanga", "kukatwa mapanga", "kuchomwa moto", "walichomwa moto", "ukatili", "dawa za kulevya", "usafirishaji haramu wa silaha", "uhalifu wa watoto",
      // Comprehensive Swahili (12 Dec 2026).
      "waliporwa", "kuporwa", "alivamiwa", "walivamiwa", "wezi", "kuibiwa", "aliiba", "waliiba", "uvunjaji", "walivunja duka", "kuvunja nyumba", "kuvunja stoo", "vibaka", "kibaka", "kunyang'anywa", "ameuawa", "wameuawa", "kuuawa kikatili", "kuchinjwa", "alichinjwa", "shambulio la mapanga", "alichomwa kisu", "alibakwa", "ulawiti", "kulawitiwa", "ukatili wa kijinsia", "ukatili dhidi ya watoto", "heroine", "bangi", "nyara za serikali", "utapeli", "matapeli", "wizi wa mtandaoni", "uchomaji moto", "kuchoma nyumba", "walichoma nyumba", "kujichukulia sheria mkononi", "kuchomwa moto na wananchi", "mwili ulikutwa", "mwili umeokotwa", "mwili wake ulikutwa", "maiti", "imani za kishirikina", "mauaji ya vikongwe", "wenye ualbino", "wizi wa pikipiki", "wizi wa mafuta", "rushwa", "ubadhirifu", "uhujumu uchumi", "fedha haramu", "genge la wahalifu", "mapanga", "akatwa", "wakatwa", "auawa", "wauawa", "achinjwa", "wachinjwa", "achomwa kisu", "apigwa risasi", "wapigwa risasi", "avamiwa", "wavamiwa", "wavamia", "wapora", "aporwa", "waporwa", "aibiwa", "waibiwa", "abakwa", "alawitiwa", "auawa kikatili", "akutwa amekufa", "mwili wakutwa",
    ],
    search: {
      en: 'murder OR "shot dead" OR "armed robbery" OR robbery OR mugged OR burglary OR theft OR looting OR stabbed OR bandits OR "cattle rustlers" OR "mob justice" OR gang OR "human trafficking" OR "drug trafficking" OR "body found" OR "unknown gunmen"',
      fr: 'meurtre OR assassinat OR braquage OR "coupeurs de route" OR "bandits armés" OR "trafic de drogue" OR "justice populaire" OR "tué par balle"',
      pt: 'homicídio OR assassinato OR assalto OR "tráfico de droga" OR linchamento OR baleado',
      ar: '"جريمة قتل" OR "سطو مسلح" OR عصابة OR تهريب OR مخدرات',
      es: 'homicidio OR asesinato OR atraco OR narcotráfico',
      sw: 'mauaji OR majambazi OR "wizi wa mifugo" OR "kupigwa risasi" OR genge',
    },
  },
  {
    code: "SEC",
    label: "State Security Forces",
    covers: "Any incident whose perpetrator, or the side that started it, is a state force: army, police, gendarmerie, intelligence, prison, border and coast guards, and the foreign forces, peacekeepers, private military companies and pro-government militias on the state\'s side (SAF in Sudan, SSPDF in South Sudan, FARDC, FACA, SNA and the like). Arrests and detentions, shootings, attacks and offensives they launch, clashes they start, airstrikes, drone strikes, artillery and shelling, raids and sweeps, seizures and rescues, towns retaken, abuses (extrajudicial killings, torture, enforced disappearances, deaths in custody), crowds dispersed by force, mutinies and defections.",
    color: "#166534",
    en: [
      "military operation", "police operation", "security operation", "joint operation", "counterterrorism operation", "counter-terrorism", "counterinsurgency", "counter-insurgency",
      "security raid", "police raid", "crackdown", "mass arrests", "arrested", "detained", "detention", "troops deployed", "military deployment", "security reinforcement",
      "border security", "clearance operation", "disarmament", "weapons recovered", "arms recovered", "curfew enforcement", "security forces open fire", "police opened fire",
      "opened fire on", "live ammunition", "live bullets", "tear gas", "teargas", "water cannon", "police brutality", "excessive force", "extrajudicial", "summary execution",
      "arbitrary arrest", "unlawful detention", "enforced disappearance", "abducted by security", "torture in custody", "died in custody", "custodial death", "death in custody",
      "prison riot", "jailbreak", "prison break", "prison escape", "inmates escaped", "killed by police", "killed by soldiers", "shot by police", "protester shot", "military abuses",
      "human rights violations", "forced eviction", "collective punishment", "alleged massacre", "neutralised", "neutralized", "eliminated", "gendarmerie", "gendarmes",
      "special forces", "presidential guard", "republican guard", "wagner", "africa corps", "private military",
    ],
    fr: [
      "opération militaire", "opération de police", "ratissage", "bavure", "bavure policière", "tirs à balles réelles", "gaz lacrymogène", "répression", "arrestations", "interpellé",
      "interpellations", "exécutions sommaires", "exécutions extrajudiciaires", "disparition forcée", "mort en détention", "évasion", "mutinerie", "fds", "fama", "vdp", "gendarmerie",
      "neutralisé", "neutralisés", "garde républicaine",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "fds$", "forces de défense et de sécurité", "forces armées", "militaires", "soldats", "fama$", "faca$", "armée nationale tchadienne", "armée tchadienne", "armée malienne", "armée burkinabè", "armée burkinabé", "armée nigérienne", "forces armées nigériennes", "forces armées centrafricaines", "vdp$", "volontaires pour la défense de la patrie", "bir$", "bataillon d'intervention rapide", "brigade d'intervention rapide", "gendarmes", "garde nationale", "police nationale", "policiers", "forces de l'ordre", "opération de ratissage", "terroristes neutralisés", "ont neutralisé", "aviation militaire", "vecteurs aériens", "drones de l'armée", "arrestation", "interpellés", "interpellation", "garde à vue", "mandat de dépôt", "déféré au parquet", "détenu", "détenus", "enlevé par des hommes en uniforme", "gaz lacrymogènes", "couvre-feu", "état d'urgence", "mutins", "désertion", "africa corps", "wagner", "instructeurs russes", "minusca", "casques bleus", "force multinationale mixte", "mnjtf",
      // Francophone Africa, local variants included (12 Dec 2026).
      "forces de défense", "forces de sécurité", "éléments de la police", "agents de police", "agents de l'ordre", "fardc$", "garde présidentielle", "police militaire", "pnc$", "police nationale congolaise", "fpi$", "fdsi$", "fanci$", "forces spéciales", "unité d'intervention", "brigade anti-criminalité", "bac$", "brigade anti-gang", "opération coup de poing", "opération de sécurisation", "descente de police", "rafle", "rafles", "coup de filet", "démantèlement", "démantelé", "démanteler", "réseau démantelé", "neutralisation", "abattu par la police", "abattus par l'armée", "bavure militaire", "tirs des forces de l'ordre", "tirs de sommation", "balles réelles", "matraque", "bastonnade", "brutalités policières", "violences policières", "torture", "torturé", "sévices", "mauvais traitements", "détention arbitraire", "détention illégale", "enlevé par des agents", "exécution extrajudiciaire", "décès en détention", "évadés", "mutinerie à la prison", "prison centrale", "maison d'arrêt", "gardé à vue", "placé en garde à vue", "écroué", "incarcéré", "déféré", "présentés à la presse", "présumés terroristes arrêtés", "appréhendé", "appréhendés", "mis aux arrêts", "aux arrêts", "alpagué", "cueilli par la police", "état de siège", "zone rouge", "zone militaire", "restriction de circulation", "interdiction de circulation des motos", "interdiction des motos", "barrage de police", "barrages routiers", "contrôles routiers", "frappes de l'armée", "frappes aériennes de l'armée", "aviation de l'armée", "hélicoptère de combat", "avions de chasse", "drones turcs", "bayraktar",
      // Headline verbs in the present, as French headlines use them.
      "interpellent", "arrêtent", "neutralisent", "dispersent", "répriment", "tirent sur", "ouvrent le feu", "abattent un",
    ],
    ar: ["عملية عسكرية", "قوات الأمن", "الشرطة", "اعتقالات", "اعتقال", "اعتقل", "حملة أمنية", "مداهمة", "إطلاق النار", "الرصاص الحي", "الغاز المسيل للدموع", "قمع", "إعدام ميداني", "اختفاء قسري"],
    pt: ["operação militar", "operação policial", "detidos", "detenções", "gás lacrimogéneo", "balas reais", "repressão", "execuções sumárias", "desaparecimento forçado", "fuga da cadeia"],
    es: ["operación militar", "operación policial", "detenidos", "gases lacrimógenos", "represión", "ejecuciones extrajudiciales"],
    sw: ["operesheni ya polisi", "operesheni ya kijeshi", "msako", "walikamatwa", "kukamatwa", "mabomu ya machozi", "risasi za moto", "ukatili wa polisi", "kupotea kwa lazima", "aliuawa na polisi", "walitoroka gerezani", "jeshi la polisi", "operesheni za polisi", "matumizi ya nguvu", "risasi za moto", "walikamatwa", "kamanda wa polisi", "taarifa ya polisi", "askari polisi", "askari", "wanajeshi", "mahabusu", "alifariki akiwa mahabusu", "alipigwa risasi na polisi",
      // Comprehensive Swahili (12 Dec 2026).
      "polisi walifyatua risasi", "walipigwa risasi na polisi", "wanashikiliwa na polisi", "anashikiliwa na polisi", "wanashikiliwa", "wamekamatwa", "amekamatwa", "ametiwa mbaroni", "wametiwa mbaroni", "wakamatwa", "akamatwa", "msako mkali", "operesheni maalumu", "operesheni kali", "kikosi cha kutuliza ghasia", "ffu$", "jwtz$", "jeshi la wananchi", "askari wa jeshi", "askari magereza", "askari wa uhamiaji", "risasi za mpira", "kupigwa na polisi", "walipigwa na askari", "kuteswa na polisi", "mateso", "alifariki mikononi mwa polisi", "alifia mahabusu", "kifo cha mahabusu", "kizuizini", "bomoa bomoa", "kuondolewa kwa nguvu", "kufukuzwa kwa nguvu", "wanaodaiwa kuwa polisi", "wanaodaiwa kuwa askari", "mbaroni", "atiwa mbaroni", "watiwa mbaroni", "adakwa", "wadakwa", "anaswa", "wanaswa", "apigwa na polisi", "wapigwa na polisi",
    ],
    search: {
      en: '"security forces" OR "police opened fire" OR "military operation" OR crackdown OR "extrajudicial" OR "enforced disappearance" OR "died in custody" OR "mass arrests" OR curfew',
      fr: '"opération militaire" OR ratissage OR "forces de défense" OR bavure OR répression OR "exécutions sommaires" OR "disparition forcée"',
      pt: '"operação militar" OR "operação policial" OR repressão OR detidos OR "balas reais"',
      ar: '"عملية عسكرية" OR "قوات الأمن" OR اعتقالات OR مداهمة OR قمع',
      es: '"operación militar" OR represión OR detenidos',
      sw: '"operesheni ya polisi" OR msako OR "ukatili wa polisi" OR walikamatwa',
    },
  },
  {
    code: "PRO",
    label: "Protests and civil unrest",
    covers: "Demonstrations, marches, strikes and sit-ins; riots, looting, arson, barricades and burning tyres; protests dispersed or cracked down on; protesters injured or killed; service-delivery protests, stay-aways and sit-at-home orders.",
    color: "#f59e0b",
    en: [
      "protest", "protesters", "protestors", "demonstration", "demonstrators", "street protest", "mass protest", "nationwide protests", "anti-government protest", "general strike",
      "sit-in", "stay-away", "stayaway", "sit-at-home", "riot", "rioting", "rioters", "civil unrest", "unrest", "violent demonstration", "protest clashes", "clash with police",
      "mob violence", "vandalism", "arson", "looting", "looted", "barricade", "roadblock", "burning tyres", "burning tires", "stormed", "torched", "set ablaze", "set on fire",
      "crowd violence", "protest crackdown", "protester killed", "protesters killed", "protester injured", "maandamano", "service delivery protest", "dispersed", "teargas",
    ],
    fr: ["manifestants", "émeute", "émeutes", "protestation", "grève", "grève générale", "ville morte", "villes mortes", "barricades", "pneus brûlés", "pillage", "saccagé", "incendié", "marche",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "marche de protestation", "sit-in", "grévistes", "journée ville morte", "émeutiers", "routes barricadées", "jets de pierres", "heurts", "soulèvement", "révolte", "contestation", "mouvement d'humeur", "débrayage", "enseignants en grève", "élèves en grève", "étudiants en grève", "pénurie de carburant", "vie chère",
      // Francophone Africa, local variants included (12 Dec 2026).
      "manifestation interdite", "manifestation dispersée", "manifestation réprimée", "manifestation pacifique", "marche pacifique", "marche de colère", "grève illimitée", "grève de la faim", "préavis de grève", "arrêt de travail", "opération ville morte", "journée sans", "casseurs", "pillages", "barrages de fortune", "routes bloquées", "axe bloqué", "pneus enflammés", "échauffourées", "affrontements avec la police", "mouvement de protestation", "motos-taxis en grève", "conducteurs de motos-taxis", "zémidjans", "benskineurs", "taxis-motos", "transporteurs en grève", "commerçants en grève", "élèves dans la rue", "étudiants en colère", "pénurie d'eau", "coupures d'eau", "délestages", "coupures d'électricité", "hausse du prix du carburant", "pénurie de gaz",
      // Headline verbs in the present, as French headlines use them.
      "manifestent", "marchent contre", "descendent dans la rue", "bloquent les routes", "paralysent", "débrayent",
    ],
    ar: ["احتجاج", "احتجاجات", "مظاهرات", "مظاهرة", "متظاهرين", "أعمال شغب", "شغب", "إضراب", "عصيان مدني", "اعتصام"],
    pt: ["manifestação", "manifestações", "manifestantes", "protestos", "motins", "distúrbios", "greve", "pilhagem", "barricadas", "pneus queimados"],
    es: ["manifestación", "manifestantes", "protestas", "disturbios", "huelga", "saqueos"],
    sw: ["maandamano", "waandamanaji", "ghasia", "vurugu", "mgomo", "kuchoma matairi", "uporaji", "fujo", "migomo", "mgomo wa wafanyabiashara", "machafuko", "vurugu za kisiasa", "polisi walitawanya", "fujo", "migomo ya wafanyakazi", "mapambano", "polisi wa kutuliza ghasia", "mabomu ya machozi", "kufungwa kwa barabara", "mgomo wa wanafunzi", "maandamano ya kisiasa",
      // Comprehensive Swahili (12 Dec 2026).
      "waliandamana", "kuandamana", "maandamano ya amani", "mgomo wa madereva", "mgomo wa walimu", "mgomo wa madaktari", "wanafunzi waandamana", "kufunga barabara", "walifunga barabara", "walitawanywa", "kutawanywa", "kutawanya waandamanaji", "kupinga bei", "malalamiko ya wananchi", "waandamana", "watawanywa", "wagoma", "wagomea", "wafunga barabara",
    ],
    search: {
      en: 'protest OR protesters OR riot OR "civil unrest" OR "teargas" OR "general strike" OR looting OR "burning tyres" OR "demonstrators"',
      fr: 'manifestation OR manifestants OR émeutes OR "ville morte" OR grève OR barricades OR pillage',
      pt: 'manifestação OR manifestantes OR protestos OR motins OR greve',
      ar: 'احتجاجات OR مظاهرات OR متظاهرين OR "أعمال شغب" OR إضراب',
      es: 'manifestación OR protestas OR disturbios OR huelga',
      sw: 'maandamano OR waandamanaji OR ghasia OR mgomo',
    },
  },
  {
    code: "COM",
    label: "Communal, ethnic and tribal violence",
    covers: "Violence between communities, clans, tribes, ethnic or religious groups: intercommunal and clan clashes, farmer-herder and pastoralist conflict, cattle raids between communities, revenge and reprisal attacks, village attacks, land, water, grazing, boundary and chieftaincy disputes that turn violent.",
    color: "#eab308",
    en: [
      "intercommunal", "inter-communal", "communal clash", "communal violence", "communal conflict", "ethnic clash", "ethnic violence", "ethnic killing", "tribal clash", "tribal violence",
      "tribal fighting", "interethnic", "inter-ethnic", "intertribal", "inter-tribal", "community clash", "clan clash", "clan fighting", "clan conflict", "interclan", "inter-clan",
      "sectarian", "religious clash", "religious violence", "communal killing", "retaliatory attack", "reprisal attack", "revenge attack", "revenge killing", "tit-for-tat", "massacre",
      "village attack", "villages attacked", "farmer-herder", "farmers and herders", "herders", "herdsmen", "pastoralist", "pastoralists", "grazing dispute", "land dispute",
      "boundary dispute", "border dispute between", "chieftaincy", "chieftaincy dispute", "water dispute", "resource conflict", "cattle raid", "livestock raid", "raiders",
      "ethnic tension", "communal tension", "inter-village", "militia from", "self-defence group", "self-defense group", "vigilante group",
    ],
    fr: ["conflit communautaire", "affrontements intercommunautaires", "violences intercommunautaires", "conflit ethnique", "violences ethniques", "conflit foncier", "éleveurs", "agriculteurs et éleveurs", "conflit agropastoral", "représailles", "chefferie", "massacre", "tuerie",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "conflit intercommunautaire", "conflits intercommunautaires", "affrontements entre communautés", "conflit agriculteurs-éleveurs", "conflit éleveurs-agriculteurs", "conflit agriculteurs éleveurs", "éleveurs peuls", "transhumants", "transhumance", "litige foncier", "conflit de chefferie", "milice d'autodéfense", "groupe d'autodéfense", "dozos", "dan na ambassagou", "koglweogo", "conflit entre villages", "razzia", "affrontements tribaux", "conflit tribal",
      // Francophone Africa, local variants included (12 Dec 2026).
      "tensions intercommunautaires", "conflit interethnique", "affrontements interethniques", "conflit entre éleveurs et agriculteurs", "conflits agropastoraux", "éleveurs et agriculteurs", "éleveurs transhumants", "éleveurs nomades", "dégâts champêtres", "champs dévastés", "conflits fonciers", "litiges fonciers", "conflit domanial", "conflit de terres", "conflit de limites", "succession à la chefferie", "crise de chefferie", "expédition punitive", "vendetta", "milices d'autodéfense", "groupes d'autodéfense", "chasseurs traditionnels", "dozo", "donsos", "rugaga", "comité de vigilance", "comités de vigilance", "vigilants", "razzias", "vol de bétail entre", "villages rivaux", "clans rivaux", "affrontements entre clans", "communautés rivales", "mbororos", "massalit", "zaghawa", "hema", "lendu", "bayanzi",
    ],
    ar: ["اشتباكات قبلية", "نزاع قبلي", "قبلية", "صراع قبلي", "عنف طائفي", "طائفي", "اقتتال قبلي", "ثأر", "نزاع على الأرض", "الرعاة", "المزارعين"],
    pt: ["violência comunitária", "conflitos étnicos", "conflito étnico", "confrontos entre comunidades", "conflito de terras", "pastores", "represálias", "massacre"],
    es: ["violencia intercomunitaria", "enfrentamientos étnicos", "conflicto de tierras", "represalias"],
    sw: ["mapigano ya kikabila", "ukabila", "mapigano ya koo", "mzozo wa ardhi", "wafugaji na wakulima", "kulipiza kisasi", "mapigano ya jamii", "uvamizi wa mifugo", "migogoro ya ardhi", "migogoro ya kijamii", "mgogoro wa wakulima na wafugaji", "mapigano ya wakulima na wafugaji", "ugomvi wa ardhi",
      // Comprehensive Swahili (12 Dec 2026).
      "mgogoro wa ardhi", "wakulima na wafugaji", "mgogoro wa mpaka wa vijiji", "mapigano ya vijiji", "uvamizi wa ng'ombe", "mgogoro wa malisho", "mgogoro wa maji", "machafuko ya kijamii", "mapigano ya wakulima", "wafugaji wavamia", "wakulima wavamia",
    ],
    search: {
      en: '"intercommunal" OR "communal clashes" OR "ethnic clashes" OR "tribal clashes" OR "clan clashes" OR herders OR "farmer-herder" OR "revenge attack" OR massacre OR "cattle raid"',
      fr: '"conflit communautaire" OR intercommunautaires OR "conflit ethnique" OR éleveurs OR "conflit foncier" OR représailles OR massacre',
      pt: '"violência comunitária" OR "conflitos étnicos" OR represálias OR massacre',
      ar: '"اشتباكات قبلية" OR "نزاع قبلي" OR "اقتتال قبلي" OR ثأر',
      es: '"violencia intercomunitaria" OR "enfrentamientos étnicos"',
      sw: '"mapigano ya kikabila" OR ukabila OR "mapigano ya koo" OR "mzozo wa ardhi"',
    },
  },
  {
    code: "POL",
    label: "Political violence and instability",
    covers: "Violence for political ends and threats to the political order: assassinations and attempts, targeted killings, attacks on politicians, officials, candidates, activists, journalists or rights defenders, election violence, coups, mutinies, constitutional crises, political repression and intimidation.",
    color: "#c026d3",
    en: [
      "political violence", "politically motivated", "assassination", "assassinated", "assassination attempt", "targeted killing", "political kidnapping", "attack on opposition",
      "opposition supporters", "ruling party supporters", "party supporters clash", "attack on journalist", "journalist killed", "journalist attacked", "activist killed", "activist abducted",
      "human rights defender", "election violence", "post-election violence", "pre-election violence", "electoral violence", "campaign violence", "polling station attacked",
      "election commission attacked", "disputed election", "coup attempt", "attempted coup", "coup d'état", "coup$", "military takeover", "mutiny", "mutineers", "putsch", "junta",
      "constitutional crisis", "government overthrow", "overthrown", "ousted", "political intimidation", "political persecution", "political repression", "opposition crackdown",
      "goons", "state of emergency",
    ],
    fr: ["violence politique", "assassinat politique", "tentative d'assassinat", "tentative de coup d'état", "coup d'état", "putsch", "mutinerie", "junte", "violences électorales", "violences post-électorales", "opposants arrêtés", "journaliste tué", "journaliste enlevé",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "violences politiques", "militants du parti", "leader de l'opposition", "manifestation de l'opposition", "dissolution des partis", "suspension des partis", "enlèvement d'un opposant", "journaliste arrêté", "activiste enlevé", "défenseur des droits", "menaces de mort", "discours de haine", "incitation à la violence", "appel à la violence",
      // Francophone Africa, local variants included (12 Dec 2026).
      "violence électorale", "contentieux électoral", "fraude électorale", "proclamation des résultats", "contestation des résultats", "opposants", "opposant", "chef de file de l'opposition", "meeting interdit", "meeting dispersé", "siège du parti", "siège du parti incendié", "permanence du parti", "militants arrêtés", "militants enlevés", "suspension des activités des partis", "coup d'etat", "tentative de putsch", "putschistes", "militaires au pouvoir", "transition militaire", "atteinte à la sûreté de l'état", "sûreté de l'état", "haute trahison", "journaliste agressé", "média suspendu", "médias suspendus", "défenseur des droits de l'homme", "propos haineux", "incitation à la haine", "appel au meurtre", "appels à la violence", "fnd c", "fndc$", "forces vives", "imbonerakure", "milice du parti", "jeunesse du parti",
    ],
    ar: ["اغتيال", "محاولة اغتيال", "انقلاب", "محاولة انقلاب", "تمرد عسكري", "عنف سياسي", "عنف انتخابي", "اعتقال معارضين", "صحفي"],
    pt: ["violência política", "assassinato político", "tentativa de golpe", "golpe de estado", "golpe militar", "violência eleitoral", "violência pós-eleitoral", "jornalista morto"],
    es: ["violencia política", "intento de golpe", "golpe de estado", "violencia electoral"],
    sw: ["ghasia za kisiasa", "vurugu za uchaguzi", "jaribio la mapinduzi", "mapinduzi", "aliuawa mwanasiasa", "mwanahabari ashambuliwa", "wahuni wa kisiasa", "usalama wa uchaguzi", "vurugu za uchaguzi", "uchochezi", "kutekwa kwa mwanasiasa", "mwanaharakati atekwa", "mwanaharakati", "kiongozi wa upinzani akamatwa", "mvutano wa kisiasa", "migogoro ya kisiasa", "uchochezi wa kisiasa", "mgogoro wa uongozi", "ukiukwaji wa haki za binadamu",
      // Comprehensive Swahili (12 Dec 2026).
      "vurugu za kisiasa", "wafuasi wa chama", "wafuasi wa chadema", "wafuasi wa ccm", "wafuasi wa act", "mkutano wa hadhara ulizuiwa", "mikutano ya hadhara", "kiongozi wa upinzani", "viongozi wa upinzani", "mwanasiasa ashambuliwa", "kutekwa kwa kiongozi", "kuenguliwa", "kauli za uchochezi", "mapinduzi ya kijeshi", "wanaharakati", "uhaini", "kesi ya uhaini", "wafuasi watawanywa", "watiwa mbaroni wafuasi",
    ],
    search: {
      en: 'assassination OR "coup attempt" OR coup OR mutiny OR "election violence" OR "political violence" OR "opposition leader arrested" OR "journalist attacked" OR "activist abducted"',
      fr: 'assassinat OR "coup d\'État" OR "tentative de coup" OR mutinerie OR "violences électorales" OR "violence politique"',
      pt: '"golpe de estado" OR "tentativa de golpe" OR "violência eleitoral" OR "violência política"',
      ar: 'اغتيال OR انقلاب OR "محاولة انقلاب" OR "عنف سياسي"',
      es: '"golpe de estado" OR "violencia política"',
      sw: 'mapinduzi OR "ghasia za kisiasa" OR "vurugu za uchaguzi"',
    },
  },
  {
    code: "DIS",
    label: "Natural disaster and environmental hazard",
    covers: "Floods, flash floods, dam failures, storms and cyclones, droughts, heatwaves, landslides and mudslides, earthquakes, volcanic eruptions, tsunamis, wildfires, chemical and oil spills, toxic or gas leaks — with people killed, missing, trapped, displaced or homes, roads and bridges destroyed.",
    color: "#0ea5e9",
    en: [
      "flood", "floods", "flooding", "flash flood", "dam burst", "dam collapse", "dam failure", "torrential rain", "heavy rains", "cyclone", "tropical storm", "storm kills",
      "hurricane", "windstorm", "tornado", "hailstorm", "lightning strike", "struck by lightning", "drought", "heatwave", "heat wave", "landslide", "mudslide", "mudflow",
      "earthquake", "tremor", "seismic", "volcanic eruption", "volcano erupt", "tsunami", "wildfire", "bushfire", "forest fire", "oil spill", "chemical spill", "toxic leak",
      "gas leak", "sinkhole", "homes destroyed", "homes submerged", "roads washed away", "bridge washed away", "swept away", "people trapped", "mass evacuation", "disaster declaration",
      "declared a national disaster", "locust",
    ],
    fr: ["inondation", "inondations", "crue", "pluies diluviennes", "pluies torrentielles", "cyclone", "tempête", "sécheresse", "glissement de terrain", "éboulement", "séisme", "tremblement de terre", "éruption volcanique", "incendie de forêt", "feux de brousse", "sinistrés", "emportés par les eaux",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "fortes pluies", "crues", "maisons effondrées", "vents violents", "invasion acridienne", "criquets pèlerins",
      // Francophone Africa, local variants included (12 Dec 2026).
      "inondé", "inondés", "pluie diluvienne", "débordement du fleuve", "montée des eaux", "habitations détruites", "cases effondrées", "sans-abri", "éboulements", "glissements de terrain", "coulée de boue", "vent violent", "déficit pluviométrique", "criquets", "chenilles légionnaires", "feu de brousse",
      // Headline verbs in the present, as French headlines use them.
      "inondent", "emportent des maisons", "engloutit", "submergent",
    ],
    ar: ["فيضانات", "فيضان", "سيول", "أمطار غزيرة", "إعصار", "عاصفة", "جفاف", "انهيار أرضي", "انزلاق", "زلزال", "هزة أرضية", "حرائق", "حريق غابات", "انهيار سد"],
    pt: ["inundação", "inundações", "cheias", "chuvas torrenciais", "ciclone", "tempestade", "seca", "deslizamento de terra", "sismo", "terramoto", "incêndio florestal", "desalojados"],
    es: ["inundación", "inundaciones", "lluvias torrenciales", "ciclón", "sequía", "deslizamiento de tierra", "terremoto", "incendio forestal"],
    sw: ["mafuriko", "mvua kubwa", "maporomoko ya ardhi", "ukame", "kimbunga", "tetemeko la ardhi", "moto wa msitu", "kusombwa na maji", "radi", "maafa", "mvua za masika", "mafuriko makubwa", "maporomoko ya udongo", "tetemeko", "uokoaji",
      // Comprehensive Swahili (12 Dec 2026).
      "mvua za el nino", "upepo mkali", "uhaba wa mvua", "nzige", "viwavijeshi", "moto wa msituni", "mto kufurika", "nyumba zilisombwa", "alisombwa na maji", "daraja kusombwa", "barabara kukatika", "tahadhari ya hali ya hewa", "mafuriko yaua", "mvua yaua", "mvua zaleta maafa", "yasomba", "zasomba",
    ],
    search: {
      en: 'floods OR "flash flood" OR landslide OR cyclone OR earthquake OR drought OR "torrential rain" OR "swept away" OR "homes destroyed" OR wildfire OR "dam burst"',
      fr: 'inondations OR "pluies diluviennes" OR "glissement de terrain" OR cyclone OR séisme OR sécheresse OR sinistrés',
      pt: 'inundações OR cheias OR ciclone OR "deslizamento de terra" OR seca OR desalojados',
      ar: 'فيضانات OR سيول OR "أمطار غزيرة" OR إعصار OR زلزال OR "انهيار سد"',
      es: 'inundaciones OR "lluvias torrenciales" OR terremoto',
      sw: 'mafuriko OR "maporomoko ya ardhi" OR kimbunga OR ukame',
    },
  },
  {
    code: "ACC",
    label: "Accident and industrial incident",
    covers: "Transport accidents (road crashes, bus and truck crashes, derailments, plane and helicopter crashes, boats capsizing, drownings), and industrial and structural failures: explosions at factories, depots, pipelines or mines, building, bridge or mine collapses, market, warehouse, hospital or school fires, stampedes and crowd crushes.",
    color: "#b45309",
    en: [
      "road accident", "road crash", "traffic accident", "fatal crash", "head-on collision", "multi-vehicle", "bus crash", "bus accident", "truck crash", "lorry crash", "tanker explosion",
      "tanker fire", "derail", "train collision", "train crash", "railway accident", "plane crash", "aircraft crash", "helicopter crash", "crash-landed", "aviation incident",
      "boat capsized", "capsize", "boat accident", "ferry accident", "ferry sank", "shipwreck", "drowned", "drowning", "industrial accident", "factory explosion", "factory fire",
      "building collapse", "collapsed building", "structural collapse", "bridge collapse", "mine collapse", "mine accident", "mining accident", "mine explosion", "tunnel collapse",
      "gas explosion", "gas cylinder explosion", "chemical explosion", "fuel depot fire", "depot explosion", "refinery fire", "pipeline explosion", "pipeline fire", "electrocuted",
      "construction accident", "crane collapse", "stampede", "crowd crush", "market fire", "market gutted", "gutted by fire", "warehouse fire", "hospital fire", "school fire",
      "dormitory fire", "building fire", "inferno", "burnt to death", "fire razed", "fire destroyed",
    ],
    fr: ["accident de la route", "accident de la circulation", "collision", "accident de bus", "déraillement", "crash d'avion", "accident d'avion", "naufrage", "chavire", "chaviré", "noyade", "noyés", "explosion d'usine", "effondrement", "éboulement d'une mine", "incendie", "incendie du marché", "bousculade", "électrocuté",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "accident routier", "camion-citerne", "explosion", "marché incendié", "immeuble effondré", "site d'orpaillage effondré", "chavirement", "pirogue chavirée", "crash", "électrocution", "foudroyé", "calcinés",
      // Francophone Africa, local variants included (12 Dec 2026).
      "accident grave", "accident mortel", "grave accident", "collision frontale", "choc frontal", "renversé par", "percuté", "percutée", "fauché", "fauchée", "dérapage", "sortie de route", "perte de contrôle", "explosion de citerne", "déflagration", "violent incendie", "marché en feu", "dépôt en feu", "maison en feu", "effondrement d'un immeuble", "bâtiment effondré", "école effondrée", "pont effondré", "éboulement minier", "puits minier", "site minier", "creuseurs", "orpailleurs piégés", "noyades", "noyé", "noyée", "naufragés", "électrocutés", "foudroyés", "asphyxie", "intoxication au gaz", "blessés graves", "morts sur le coup",
      // Headline verbs in the present, as French headlines use them.
      "chavirent", "se renverse", "se renversent", "s'effondre", "s'effondrent", "s'écrase", "prend feu", "prennent feu", "se noie", "se noient", "percute", "percutent", "fauche", "collision mortelle", "collisions mortelles", "drame de la route", "hécatombe sur la route", "violente collision",
    ],
    ar: ["حادث مروري", "حادث سير", "تصادم", "انقلاب حافلة", "تحطم طائرة", "غرق قارب", "غرق مركب", "غرق", "انهيار مبنى", "انهيار منجم", "انفجار", "حريق", "تدافع"],
    pt: ["acidente de viação", "acidente rodoviário", "colisão", "descarrilamento", "queda de avião", "naufrágio", "afogamento", "desabamento", "incêndio", "explosão", "debandada"],
    es: ["accidente de tráfico", "choque", "descarrilamiento", "accidente aéreo", "naufragio", "derrumbe", "incendio", "estampida"],
    sw: ["ajali ya barabarani", "ajali", "ajali mbaya", "basi lilipinduka", "ajali ya treni", "ajali ya ndege", "boti ilizama", "kuzama", "walizama", "jengo liliporomoka", "kuporomoka", "moto mkubwa", "mlipuko wa gesi", "mkanyagano", "ajali ya basi", "ajali ya pikipiki", "ajali ya boda boda", "ajali ya lori", "ajali ya moto", "moto uliteketeza", "soko liliungua", "kuungua kwa soko", "jengo kuanguka", "kivuko kilizama", "mtumbwi ulizama", "ajali ya mgodi", "mgodi uliporomoka",
      // Comprehensive Swahili (12 Dec 2026).
      "ajali ya bodaboda", "treni kuacha njia", "ndege kuanguka", "ndege ilianguka", "kivuko kuzama", "boti kuzama", "mtumbwi kuzama", "kuzama majini", "kufa maji", "walikufa maji", "kuungua moto", "waliungua moto", "soko kuungua", "nyumba kuungua", "jengo kuporomoka", "ghorofa kuporomoka", "mgodi kuporomoka", "kufukiwa na kifusi", "walifukiwa", "mlipuko wa tanki", "lori la mafuta", "kunaswa na umeme", "shoti ya umeme", "kupigwa na radi", "walipigwa na radi", "majeruhi", "walijeruhiwa", "kufariki papo hapo", "walifariki papo hapo", "chazama", "yazama", "lazama", "wazama", "azama", "yapinduka", "lapinduka", "yaungua", "laungua", "ateketea", "wateketea", "yateketeza", "lateketeza", "ateketeza", "agongwa", "wagongwa", "waungua", "afariki ajali", "wafariki ajali", "waangukiwa",
    ],
    search: {
      en: '"road crash" OR "bus crash" OR accident OR "plane crash" OR "boat capsized" OR "building collapse" OR "mine collapse" OR "tanker explosion" OR "market fire" OR stampede OR derailment',
      fr: '"accident de la route" OR naufrage OR "accident d\'avion" OR effondrement OR incendie OR déraillement OR bousculade',
      pt: '"acidente de viação" OR naufrágio OR desabamento OR incêndio OR explosão',
      ar: '"حادث مروري" OR "تحطم طائرة" OR "غرق قارب" OR "انهيار مبنى" OR حريق',
      es: '"accidente de tráfico" OR naufragio OR derrumbe OR incendio',
      sw: 'ajali OR "boti ilizama" OR "jengo liliporomoka" OR "moto mkubwa"',
    },
  },
  {
    code: "HEA",
    label: "Public health emergency",
    covers: "Disease outbreaks and epidemics (cholera, Ebola, Marburg, mpox, yellow fever, measles, meningitis, polio, Lassa, Rift Valley fever, anthrax, plague, dengue), mass poisoning, contaminated water or food, unexplained deaths, malnutrition and famine emergencies, attacks on health workers or facilities, health-system collapse and health strikes.",
    color: "#10b981",
    en: [
      "outbreak", "epidemic", "pandemic", "cholera", "ebola", "marburg", "mpox", "monkeypox", "yellow fever", "measles", "meningitis", "polio", "lassa", "rift valley fever", "anthrax",
      "plague", "typhoid", "dengue", "chikungunya", "acute watery diarrhoea", "acute watery diarrhea", "haemorrhagic fever", "hemorrhagic fever", "suspected cases", "confirmed cases",
      "cluster of cases", "mystery illness", "mystery disease", "unexplained deaths", "unknown disease", "mass poisoning", "food poisoning", "poisoned", "contaminated water",
      "toxic alcohol", "illicit brew", "methanol", "malnutrition", "severe acute malnutrition", "famine", "starvation", "hospital attacked", "health workers attacked",
      "health worker killed", "ambulance attacked", "medicine shortage", "drug shortage", "oxygen shortage", "doctors' strike", "doctors strike", "nurses strike", "health emergency",
      "quarantine", "isolation centre",
    ],
    fr: ["épidémie", "flambée", "choléra", "ebola", "fièvre jaune", "rougeole", "méningite", "variole simienne", "mpox", "fièvre de lassa", "intoxication alimentaire", "empoisonnement", "malnutrition", "famine", "urgence sanitaire", "cas suspects", "cas confirmés", "maladie inconnue", "grève des médecins",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "dengue", "variole du singe", "hépatite e", "diphtérie",
      // Francophone Africa, local variants included (12 Dec 2026).
      "épidémies", "flambée épidémique", "foyer épidémique", "cas positifs", "nouveaux cas", "létalité", "fièvre hémorragique", "marburg", "lassa", "peste pulmonaire", "anthrax", "poliomyélite", "coqueluche", "grippe aviaire", "empoisonnés", "alcool frelaté", "eau contaminée", "mal mystérieux", "décès mystérieux",
    ],
    ar: ["تفشي", "وباء", "كوليرا", "إيبولا", "حمى", "الحصبة", "التهاب السحايا", "تسمم", "سوء التغذية", "مجاعة", "حالات إصابة", "أزمة صحية", "طوارئ صحية"],
    pt: ["surto", "epidemia", "cólera", "ébola", "sarampo", "meningite", "febre amarela", "intoxicação", "envenenamento", "desnutrição", "fome", "emergência sanitária", "casos suspeitos"],
    es: ["brote", "epidemia", "cólera", "ébola", "sarampión", "intoxicación", "desnutrición", "emergencia sanitaria"],
    sw: ["mlipuko wa ugonjwa", "kipindupindu", "ebola", "surua", "homa ya manjano", "ugonjwa usiojulikana", "sumu", "utapiamlo", "njaa", "mgomo wa madaktari", "pombe haramu", "kipindupindu", "mlipuko wa kipindupindu", "homa ya dengue", "mpox", "marburg", "vifo visivyoeleweka", "sumu kwenye chakula", "uhaba wa dawa",
      // Comprehensive Swahili (12 Dec 2026).
      "homa ya nyani", "homa ya uti wa mgongo", "ebola$", "kimeta", "kichaa cha mbwa", "sumu ya chakula", "kula sumu", "pombe yenye sumu", "dawa bandia", "karantini", "wagonjwa wapya", "vifo vya wagonjwa", "maambukizi mapya", "kipindupindu chaua", "chalipuka", "walazwa hospitali baada ya kula",
    ],
    search: {
      en: 'outbreak OR cholera OR Ebola OR Marburg OR mpox OR measles OR meningitis OR "mystery illness" OR "mass poisoning" OR "suspected cases" OR famine',
      fr: 'épidémie OR choléra OR Ebola OR rougeole OR méningite OR mpox OR "intoxication alimentaire" OR "cas suspects"',
      pt: 'surto OR cólera OR epidemia OR sarampo OR intoxicação',
      ar: 'تفشي OR وباء OR كوليرا OR تسمم OR "حالات إصابة"',
      es: 'brote OR epidemia OR cólera',
      sw: 'kipindupindu OR "mlipuko wa ugonjwa" OR surua OR "ugonjwa usiojulikana"',
    },
  },
  {
    code: "MAR",
    label: "Maritime and coastal security",
    covers: "Piracy and armed robbery at sea, vessel and crew hijacking or kidnapping, suspicious or unidentified vessels, attacks on shipping, maritime smuggling and trafficking, illegal fishing, naval confrontations and territorial-waters violations, migrant boats in distress.",
    color: "#1e3a8a",
    en: [
      "piracy", "pirates", "pirate attack", "armed robbery at sea", "hijacked vessel", "vessel hijack", "ship hijack", "hijacked ship", "boarded", "crew kidnapped", "crew abducted",
      "seafarers kidnapped", "vessel seized", "ship seized", "attack on shipping", "attack on a vessel", "merchant vessel", "tanker attacked", "suspicious vessel", "suspicious approach",
      "unidentified vessel", "skiff", "ukmto", "illegal fishing", "iuu fishing", "maritime smuggling", "naval confrontation", "territorial waters", "coast guard", "migrant boat",
      "boat carrying migrants", "migrants drowned", "shipwreck off", "maritime incident",
    ],
    fr: ["piraterie", "pirates", "navire détourné", "détournement de navire", "marins enlevés", "pêche illégale", "garde-côtes", "embarcation de migrants", "pirogue", "naufrage de migrants",
      // Francophone Africa, local variants included (12 Dec 2026).
      "navire attaqué", "pêche illicite", "pirogue de migrants",
    ],
    ar: ["قرصنة", "قراصنة", "اختطاف سفينة", "سفينة", "زورق", "خفر السواحل", "قارب مهاجرين", "صيد غير قانوني"],
    pt: ["pirataria", "piratas", "navio sequestrado", "tripulação raptada", "pesca ilegal", "guarda costeira"],
    es: ["piratería", "piratas", "buque secuestrado", "pesca ilegal", "guardacostas", "cayuco"],
    sw: ["uharamia", "maharamia", "meli ilitekwa", "uvuvi haramu", "walinzi wa pwani", "usalama wa baharini", "usalama wa bandari", "wavuvi haramu", "boti ya wahamiaji", "maharamia wa baharini",
      // Comprehensive Swahili (12 Dec 2026).
      "uharamia baharini", "doria baharini", "wavuvi wakamatwa", "meli kuzama", "jahazi kuzama", "jahazi lilizama",
    ],
    search: {
      en: 'piracy OR pirates OR "vessel hijacked" OR "crew kidnapped" OR UKMTO OR "suspicious vessel" OR "migrant boat" OR "illegal fishing" OR "coast guard"',
      fr: 'piraterie OR pirates OR "navire détourné" OR "marins enlevés" OR pirogue OR "garde-côtes"',
      pt: 'pirataria OR piratas OR "navio sequestrado"',
      ar: 'قرصنة OR قراصنة OR "اختطاف سفينة" OR "قارب مهاجرين"',
      es: 'piratería OR cayuco OR "buque secuestrado"',
      sw: 'uharamia OR maharamia',
    },
  },
  {
    code: "BOR",
    label: "Border and territorial security",
    covers: "Border incursions and violations, cross-border raids and shootings, border clashes between states or forces, border closures and blockades, refugee and migrant influxes, mass border crossings, migrant deaths and missing migrants, deportation incidents.",
    color: "#0f766e",
    en: [
      "border incursion", "incursion", "border violation", "cross-border raid", "cross-border", "border shooting", "border clash", "border closure", "border closed", "closed the border",
      "border blockade", "border post attacked", "border crossing", "refugee influx", "influx of refugees", "migrant influx", "mass border crossing", "fled across the border",
      "irregular migration", "migrants died", "migrant deaths", "missing migrants", "deported", "deportation", "expelled migrants", "stranded migrants", "desert migrants",
    ],
    fr: ["incursion", "violation de la frontière", "frontière fermée", "fermeture de la frontière", "afflux de réfugiés", "migrants morts", "migrants disparus", "expulsés", "refoulés", "poste frontière attaqué",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "poste frontalier", "migrants", "passeurs", "franchissement illégal",
      // Francophone Africa, local variants included (12 Dec 2026).
      "poste frontière", "incursions", "migration irrégulière", "contrebande transfrontalière",
    ],
    ar: ["توغل", "الحدود", "إغلاق الحدود", "عبور الحدود", "لاجئين", "تدفق اللاجئين", "مهاجرين", "ترحيل"],
    pt: ["incursão", "fronteira encerrada", "encerramento da fronteira", "refugiados", "migrantes mortos", "deportados"],
    es: ["incursión", "frontera cerrada", "refugiados", "migrantes", "deportados"],
    sw: ["mpaka ulifungwa", "kuvuka mpaka", "uvamizi wa mpakani", "wakimbizi", "wahamiaji haramu", "usalama wa mipaka", "ulinzi wa mipaka", "uhamiaji haramu", "wahamiaji haramu wakamatwa", "waliingia nchini kinyume cha sheria",
      // Comprehensive Swahili (12 Dec 2026).
      "wahamiaji wasio na vibali", "uvamizi wa mpaka", "kuvuka mpaka kinyume cha sheria", "magendo",
    ],
    search: {
      en: '"border incursion" OR "cross-border" OR "border closed" OR "border clashes" OR "refugees fled" OR "migrants died" OR "missing migrants" OR deported',
      fr: 'incursion OR "frontière fermée" OR "afflux de réfugiés" OR "migrants morts" OR refoulés',
      pt: 'incursão OR "fronteira encerrada" OR refugiados OR "migrantes mortos"',
      ar: 'توغل OR "إغلاق الحدود" OR "تدفق اللاجئين" OR ترحيل',
      es: 'incursión OR "frontera cerrada" OR migrantes',
      sw: '"mpaka ulifungwa" OR wakimbizi',
    },
  },
  {
    code: "KID",
    label: "Kidnapping, hostage-taking and missing persons",
    covers: "Secondary category for any kidnapping (the primary is who did it: NSAG, State Security Forces or Criminal). Kidnappings and abductions (mass abductions, schoolchildren, students, teachers, worshippers, workers, foreigners, aid workers, travellers, traditional or political leaders), hostage situations, ransom demands and payments, hostages released or rescued, missing and disappeared persons.",
    color: "#7c3aed",
    en: [
      "kidnap", "kidnapped", "kidnappers", "kidnapping", "abduct", "abducted", "abductors", "abduction", "mass abduction", "hostage", "hostages", "hostage-taking", "taken hostage",
      "held captive", "captives", "schoolchildren abducted", "students kidnapped", "pupils abducted", "worshippers abducted", "foreigners kidnapped", "aid workers abducted",
      "travellers abducted", "passengers abducted", "ransom", "ransom demand", "hostages released", "hostages freed", "hostages rescued", "rescued victims", "missing persons",
      "went missing", "disappeared", "missing children", "missing fishermen", "missing crew", "whereabouts unknown",
    ],
    fr: ["enlèvement", "enlèvements", "enlevé", "enlevés", "kidnappé", "kidnappés", "kidnapping", "otage", "otages", "prise d'otages", "rançon", "libérés", "disparu", "disparus", "porté disparu",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "enlevée", "enlevées", "rapt", "séquestré", "portés disparus", "libération des otages",
      // Francophone Africa, local variants included (12 Dec 2026).
      "rapts", "kidnappings", "kidnappée", "prise d'otage", "pris en otage", "séquestration", "séquestrée", "portée disparue", "libéré par ses ravisseurs", "ravisseurs", "demande de rançon", "contre rançon", "enlèvement d'enfants", "enlèvement d'un élève", "enlèvement d'élèves",
      // Headline verbs in the present, as French headlines use them.
      "enlève", "kidnappent", "kidnappe", "séquestrent", "prennent en otage",
    ],
    ar: ["اختطاف", "خطف", "مختطفين", "رهائن", "رهينة", "فدية", "مفقود", "مفقودين", "اختفاء"],
    pt: ["rapto", "raptados", "raptado", "sequestro", "sequestrados", "reféns", "resgate", "desaparecido", "desaparecidos"],
    es: ["secuestro", "secuestrados", "rehenes", "rescate", "desaparecidos"],
    sw: ["utekaji nyara", "walitekwa nyara", "kutekwa nyara", "aliyetekwa", "mateka", "fidia", "kutoweka", "hajulikani aliko", "waliopotea", "walitekwa", "alitekwa", "kutekwa", "watekaji", "kupotea kwa", "haijulikani alipo", "wasiojulikana walimchukua",
      // Comprehensive Swahili (12 Dec 2026).
      "utekaji", "atekwa", "wametekwa", "amepotea", "kupotea katika mazingira ya kutatanisha", "fidia ya mateka", "watoto kuibwa", "wizi wa watoto", "watekwa", "atoweka", "watoweka",
    ],
    search: {
      en: 'kidnapped OR abducted OR kidnapping OR hostages OR "mass abduction" OR ransom OR "taken hostage" OR "students abducted" OR "went missing"',
      fr: 'enlèvement OR enlevés OR kidnappés OR otages OR rançon OR "porté disparu"',
      pt: 'rapto OR raptados OR sequestro OR reféns',
      ar: 'اختطاف OR خطف OR رهائن OR فدية',
      es: 'secuestro OR secuestrados OR rehenes',
      sw: '"walitekwa nyara" OR "utekaji nyara" OR mateka OR kutoweka',
    },
  },
  {
    code: "HUM",
    label: "Humanitarian emergency and displacement",
    covers: "Mass and forced displacement, IDP and refugee movements and returns, evacuations, humanitarian access blocked, aid workers or convoys attacked, aid looted, attacks on refugee or IDP camps, blockades and sieges cutting off supplies, conflict-related sexual violence.",
    color: "#38bdf8",
    en: [
      "displaced", "displacement", "internally displaced", "idps$", "idp camp", "refugee camp", "refugees", "fled their homes", "forced to flee", "residents flee", "residents fled",
      "mass exodus", "evacuated", "evacuation", "humanitarian crisis", "humanitarian emergency", "humanitarian access", "aid convoy", "aid workers attacked", "aid worker killed",
      "humanitarian worker killed", "aid looted", "food aid stolen", "relief supplies looted", "warehouse looted", "camp attacked", "blockade", "cut off from aid", "humanitarian corridor",
      "conflict-related sexual violence", "sexual violence", "returnees",
    ],
    fr: ["déplacés", "déplacement massif", "déplacés internes", "réfugiés", "camp de déplacés", "camp de réfugiés", "ont fui", "fuient", "exode", "crise humanitaire", "accès humanitaire", "travailleurs humanitaires", "convoi humanitaire", "pillage de l'aide",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "pdi$", "afflux de réfugiés", "personnes déplacées", "convoi humanitaire attaqué", "humanitaires enlevés",
      // Francophone Africa, local variants included (12 Dec 2026).
      "demandeurs d'asile", "sinistrés", "sans-abri", "site de déplacés", "exode massif", "populations en fuite", "villages vidés", "urgence humanitaire", "agents humanitaires", "entraves humanitaires",
    ],
    ar: ["نزوح", "نازحين", "النازحين", "لاجئين", "مخيم", "فروا", "أزمة إنسانية", "المساعدات الإنسانية", "قافلة مساعدات", "عمال الإغاثة"],
    pt: ["deslocados", "deslocação", "refugiados", "campo de deslocados", "fugiram", "crise humanitária", "ajuda humanitária", "trabalhadores humanitários"],
    es: ["desplazados", "refugiados", "crisis humanitaria", "ayuda humanitaria", "trabajadores humanitarios"],
    sw: ["wakimbizi wa ndani", "wakimbizi", "kuhama makazi", "walikimbia makazi", "kambi ya wakimbizi", "msaada wa kibinadamu", "mgogoro wa kibinadamu", "uhamisho wa watu", "wakimbizi", "uhaba wa chakula", "njaa kali", "kambi ya wakimbizi ya nyarugusu", "nduta",
      // Comprehensive Swahili (12 Dec 2026).
      "kuyahama makazi", "walikosa makazi", "waathirika wa",
    ],
    search: {
      en: 'displaced OR "fled their homes" OR IDPs OR "refugee camp" OR "aid workers" OR "aid convoy" OR "humanitarian access" OR evacuation OR "residents flee"',
      fr: 'déplacés OR réfugiés OR "ont fui" OR "crise humanitaire" OR "convoi humanitaire" OR "travailleurs humanitaires"',
      pt: 'deslocados OR refugiados OR fugiram OR "ajuda humanitária"',
      ar: 'نزوح OR نازحين OR لاجئين OR "قافلة مساعدات"',
      es: 'desplazados OR refugiados OR "crisis humanitaria"',
      sw: '"wakimbizi wa ndani" OR wakimbizi OR "walikimbia makazi"',
    },
  },
  {
    code: "INF",
    label: "Critical infrastructure and cyber",
    covers: "Attacks on, sabotage of or failure of critical infrastructure: power grids and national blackouts, telecom towers, internet shutdowns and disruptions, undersea cable damage, cyberattacks, ransomware and data breaches against public bodies, banks or utilities, fuel shortages and crises, attacks on oil, gas, water, rail, port or airport infrastructure, airport and port closures.",
    color: "#f97316",
    en: [
      "infrastructure attack", "sabotage", "sabotaged", "power grid", "national grid", "grid collapse", "nationwide blackout", "blackout", "power outage", "load shedding", "load-shedding",
      "telecom tower", "mast vandal", "internet shutdown", "internet disruption", "internet blackout", "social media blocked", "network disruption", "undersea cable", "submarine cable",
      "cyberattack", "cyber attack", "cyber-attack", "ransomware", "data breach", "hacked", "website hacked", "ddos", "atm attack", "bank robbery", "banking system disruption",
      "fuel shortage", "fuel crisis", "fuel queues", "pipeline attack", "pipeline sabotage", "oil installation", "oil field attack", "gas installation", "water supply cut",
      "railway sabotage", "rail line attacked", "port disruption", "port closed", "airport closed", "airport closure", "flights suspended", "airspace closed",
    ],
    fr: ["sabotage", "délestage", "coupure d'électricité", "panne générale", "black-out", "coupure d'internet", "internet coupé", "réseaux sociaux bloqués", "câble sous-marin", "cyberattaque", "piratage", "pénurie de carburant", "aéroport fermé", "vols suspendus",
      // Comprehensive French (12 Dec 2026): the Sahel, Chad and Central Africa.
      "réseaux sociaux suspendus", "délestages",
      // Francophone Africa, local variants included (12 Dec 2026).
      "coupure de l'internet", "internet suspendu", "restriction d'internet", "coupures de courant", "pénurie d'eau", "rupture d'approvisionnement", "piratage informatique",
    ],
    ar: ["تخريب", "انقطاع الكهرباء", "انقطاع التيار", "انقطاع الإنترنت", "قطع الإنترنت", "هجوم سيبراني", "اختراق", "أزمة وقود", "شح الوقود", "إغلاق المطار", "تعليق الرحلات", "خط أنابيب"],
    pt: ["sabotagem", "apagão", "corte de energia", "corte de internet", "ataque informático", "ciberataque", "escassez de combustível", "aeroporto encerrado"],
    es: ["sabotaje", "apagón", "corte de internet", "ciberataque", "escasez de combustible"],
    sw: ["hujuma", "kukatika kwa umeme", "giza nchi nzima", "mtandao kuzimwa", "intaneti kuzimwa", "shambulio la mtandaoni", "uhaba wa mafuta", "uhalifu wa mtandaoni", "udukuzi", "ulinzi wa miundombinu", "usalama wa nishati", "kukatika kwa umeme", "mgao wa umeme", "intaneti imezimwa", "mitandao ya kijamii imefungwa", "uhaba wa mafuta", "ulaghai wa mtandaoni", "wizi wa taarifa", "uvujaji wa taarifa", "usalama wa mtandao",
      // Comprehensive Swahili (12 Dec 2026).
      "kukatika kwa intaneti", "huduma za intaneti", "uhaba wa maji", "shambulio la mtandao",
    ],
    search: {
      en: '"internet shutdown" OR blackout OR "power outage" OR sabotage OR cyberattack OR ransomware OR "fuel shortage" OR "pipeline" OR "airport closed" OR "flights suspended"',
      fr: '"coupure d\'internet" OR délestage OR "coupure d\'électricité" OR sabotage OR cyberattaque OR "pénurie de carburant"',
      pt: 'apagão OR "corte de energia" OR sabotagem OR ciberataque OR "escassez de combustível"',
      ar: '"انقطاع الكهرباء" OR "انقطاع الإنترنت" OR تخريب OR "أزمة وقود"',
      es: 'apagón OR sabotaje OR ciberataque',
      sw: '"kukatika kwa umeme" OR hujuma OR "uhaba wa mafuta"',
    },
  },
];

// The Sahel and Central Africa's French, press and street (data/sahelFrench.ts), added to each category's French words.
for (const c of TAXONOMY) for (const t of SAHEL_FRENCH[c.code] ?? []) if (!c.fr.includes(t)) c.fr.push(t);

export const TAXONOMY_BY_CODE = Object.fromEntries(TAXONOMY.map((c) => [c.code, c])) as Record<TaxonomyCode, TaxonomyCategory>;
export const TAXONOMY_CODES = TAXONOMY.map((c) => c.code);

/**
 * Tier 2: words that describe an incident without naming it ("residents flee after gunshots"), and the early stages
 * of reporting (suspected, ongoing, escalating, aftermath). In any language the Lens reads.
 */
export const CONTEXTUAL_TRIGGERS: string[] = [
  "gunshots heard", "shots fired", "shots were fired", "sporadic gunfire", "heavy gunfire", "explosion heard", "loud explosion", "explosions heard", "residents flee", "residents fled",
  "residents trapped", "villagers fled", "security alert", "authorities warn", "schools closed", "schools shut", "businesses shut", "shops closed", "roads blocked", "road blocked",
  "curfew imposed", "curfew declared", "emergency declared", "state of emergency", "military deployed", "troops deployed", "police deployed", "troops on high alert", "high alert",
  "reinforcements sent", "borders closed", "flights suspended", "evacuation ordered", "tensions erupt", "violence erupts", "violence erupted", "situation deteriorat", "clashes feared",
  "fresh violence", "renewed unrest", "renewed violence", "more attacks", "communities on edge", "tense calm", "palpable tension", "fighting continues", "clashes continue",
  "unrest ongoing", "intensified fighting", "spreading violence", "spread to", "suspected attack", "suspected explosion", "alleged attack", "unconfirmed reports", "eyewitnesses",
  "death toll rises", "death toll rose", "toll rises", "casualties", "injured", "wounded", "bodies recovered", "mass grave", "reprisals", "retaliation", "damage assessment",
  "surrendered", "surrender", "rescue operation", "rescued", "manhunt",
  // French
  "tirs entendus", "coups de feu", "détonations", "panique", "les habitants fuient", "situation tendue", "climat tendu", "couvre-feu", "état d'urgence", "bilan s'alourdit", "blessés", "victimes",
  "fosse commune", "représailles", "renforts",
  // Portuguese, Spanish
  "tiroteio", "disparos", "pânico", "recolher obrigatório", "estado de emergência", "feridos", "vítimas", "toque de queda", "heridos", "víctimas",
  // Swahili
  "milio ya risasi", "taharuki", "hofu", "amri ya kutotoka nje", "hali ya hatari", "waliojeruhiwa", "majeruhi", "miili",
  // Arabic
  "إطلاق نار", "أصوات انفجار", "دوي انفجار", "حظر تجوال", "حالة الطوارئ", "توتر", "جرحى", "قتلى", "ضحايا", "مقبرة جماعية",
];

/** Tier 3: early warning. Threats, mobilisation, rising tension and planned action, before an incident happens. */
export const EARLY_WARNING: string[] = [
  "rising tension", "rising tensions", "growing tension", "growing unrest", "emerging tension", "tensions mount", "tensions high", "threat issued", "threatened to attack", "threatens to",
  "warning issued", "security warning", "travel advisory", "terror alert", "planned protest", "protest planned", "protest called", "calls for protest", "planned attack", "mobilis",
  "mobiliz", "massing troops", "troop build-up", "troop buildup", "build-up of forces", "ultimatum", "imminent attack", "fears of violence", "fear of attack", "on the brink",
  "hate speech", "incitement", "inflammatory", "displacement feared", "armed men spotted", "gunmen sighted", "suspicious movement", "infiltration feared", "standoff", "stand-off",
  // French, Portuguese, Swahili, Arabic
  "montée des tensions", "menace d'attaque", "mobilisation", "appel à manifester", "ultimatum", "discours de haine", "tensão crescente", "ameaça", "convocada manifestação",
  "hali ya wasiwasi", "vitisho", "tishio la shambulio", "tahadhari", "onyo la kiusalama", "tishio la usalama", "tahadhari ya kiusalama", "hali ya usalama", "mvutano",  "taarifa za kiusalama", "tukio la kiusalama", "dharura", "hali ya hatari", "uchochezi", "taarifa za uongo", "تصاعد التوتر", "تهديد", "حشد", "حشود عسكرية",
  // Swahili early warning (12 Dec 2026).
  "taharuki", "hali ya taharuki", "hofu imetanda", "sintofahamu", "hali ya hatari", "amri ya kutotoka nje", "ulinzi umeimarishwa", "ulinzi mkali", "askari wameongezwa", "wakazi wakimbia", "wakazi wamekimbia", "milio ya risasi imesikika", "tishio", "kitisho", "vitisho vya kuuawa", "kutishiwa maisha",
  // French early warning (12 Dec 2026).
  "tension vive", "climat de peur", "psychose", "panique", "population en fuite", "fuient leurs villages", "menace terroriste", "alerte sécuritaire", "renforcement du dispositif sécuritaire", "dispositif sécuritaire renforcé", "situation sécuritaire", "dégradation de la situation sécuritaire", "tirs entendus", "coups de feu entendus", "détonations", "mouvements suspects", "présence d'hommes armés", "présence des terroristes", "signalés", "ultimatum lancé", "appel à manifester", "appel à la grève", "préavis de grève",
  // Francophone early warning (12 Dec 2026).
  "insécurité grandissante", "recrudescence de l'insécurité", "regain de violence", "regain de tension", "montée de l'insécurité", "tension palpable", "climat tendu", "la peur s'installe", "les populations fuient", "menace jihadiste", "menace terroriste", "alerte maximale", "vigilance accrue", "renforts militaires", "déploiement de troupes", "mouvements de troupes", "bruits de bottes", "tirs nourris", "tirs sporadiques", "coups de feu", "détonations entendues", "explosion entendue", "rumeurs d'attaque", "messages de menace", "lettres de menace", "appel au soulèvement", "appel à la désobéissance", "mot d'ordre de grève", "journée de mobilisation",
];

/**
 * Regional and country terms local reporting uses (section 3 of the taxonomy). In the gate when they are specific
 * enough to mean an incident on their own; otherwise they stay search vocabulary.
 */
export const REGIONAL_TERMS: Record<string, string[]> = {
  "West Africa": ["banditry", "cattle rustling", "farmer-herder", "cult clash", "jihadist attack", "chieftaincy dispute", "unknown gunmen", "sit-at-home", "kidnappers", "bandits"],
  "Central Africa": ["armed group attack", "militia violence", "rebel activity", "mining-related violence", "intercommunal violence", "codeco", "m23", "wazalendo", "anti-balaka", "ex-seleka", "3r$", "upc$", "mpc$"],
  "East Africa": ["al-shabaab attack", "clan clash", "cattle raid", "pastoralist conflict", "border incursion", "maandamano", "bandit attack", "rustlers"],
  "Horn of Africa": ["clan conflict", "militia clashes", "fano", "shene", "ola$", "oromo liberation army", "tplf", "tdf$", "rsf$", "rapid support forces", "sudan people's liberation", "splm-io", "white army", "nas$", "national salvation front"],
  "Southern Africa": ["xenophobic violence", "xenophobic attack", "service-delivery protest", "service delivery protest", "taxi violence", "taxi feud", "mine violence", "zama zama", "illegal miners", "operation dudula"],
  "North Africa": ["militant attack", "tribal clashes", "migrant violence", "armed group activity", "border clashes", "polisario"],
  Sahel: ["jihadist insurgency", "community defence group", "self-defence militia", "koglweogo", "dozo$", "volunteers for the defence of the homeland", "vdp$", "dan na ambassagou", "wagner", "africa corps"],
};
export const COUNTRY_TERMS: Record<string, string[]> = {
  KE: ["maandamano", "cattle rustling", "bandit attack", "intercommunal clashes", "gen z protest"],
  MW: [
    "mob justice", "albino", "albinism", "people with albinism", "abducted albino", "dzaleka", "kachaso", "chamba", "mbava", "akuba", "kuba$", "zipolowe", "chiwawa", "ngozi ya pa msewu",
    "anamwalira", "anaphedwa", "kuphedwa", "apolisi", "nkhondo", "yogosya", "ziwawa",
  ],
  ZM: [
    "cadres", "pf cadres", "upnd cadres", "party cadres", "political cadres", "jerabos", "jerabo", "illegal miners", "black mountain", "gassing", "gassed", "ritual killing", "mob justice",
    "kaponya", "kaponyas", "drug enforcement commission",
    // Bemba, Nyanja, Tonga and Lozi starter terms from the Zambia directory (to be checked with native speakers)
    "abapolisi", "ubulwi", "apolisi", "nkhondo", "chiwawa", "basilikali", "bulwani", "mapolisi",
  ],
  UG: [
    "adf$", "allied democratic forces", "iscap", "karamojong warriors", "karimojong warriors", "warriors raided", "cattle rustlers", "disarmament exercise", "kalangala", "mob justice",
    "boda boda thugs", "machete gang", "machete-wielding", "kifeesi", "kifesi", "katikkiro", "nup supporters", "people power", "bobi wine", "abducted by security", "drone van",
    "ldu$", "local defence unit", "flying squad", "cmi$", "chieftaincy of military intelligence", "iso operatives", "sfc$", "special forces command", "tear gas", "ebola", "anthrax",
    // Luganda, Acholi, Runyankole, Lusoga and Ateso security words (search seeds from the Uganda directory, and common
    // reporting terms)
    "obumenyi bw'amateeka", "eby'okwerinda", "abatemu", "obutemu", "batemu", "baakubiddwa amasasi", "kubiddwa amasasi", "abazigu", "obubbi", "ababbi", "poliisi", "akabenje", "omuliro",
    "okwekalakaasa", "kwekalakaasa", "abaserikale", "obulumbaganyi", "balumbaganyi", "balo$", "oburinzi", "obukuumi",
  ],
  TZ: ["panya road", "panya roads", "watu wasiojulikana", "unknown people", "abducted activist", "jeshi la polisi tanzania", "cuf$", "chadema", "kibiti", "rufiji", "mkuranga", "ngorongoro eviction", "loliondo", "wasiojulikana", "jeshi la polisi", "kamanda wa polisi wa mkoa", "rpc$", "ocd$", "ocs$", "sungusungu", "mgambo", "ulinzi shirikishi", "wanaharakati", "act-wazalendo", "act wazalendo"],
  NG: ["banditry", "cult clash", "communal clash", "farmer-herder", "sit-at-home", "unknown gunmen", "ipob", "esn$", "lakurawa", "ansaru", "yan sakai"],
  ZA: ["xenophobic attack", "service-delivery protest", "taxi violence", "community unrest", "cit heist", "cash-in-transit", "izinkabi", "zama zama", "extortion gang", "operation dudula", "skietery", "moord$", "rooftog", "kaping", "betoging"],
  ET: ["ethnic clashes", "militia violence", "fano", "regional armed conflict", "shene", "command post"],
  SO: ["clan clashes", "al-shabaab attack", "inter-clan conflict", "ma'awisley", "macawisley"],
  SD: ["tribal clashes", "militia violence", "armed clashes", "rapid support forces", "janjaweed"],
  CD: ["rebel attacks", "militia activity", "community massacre", "armed group clashes", "m23", "adf$", "codeco", "wazalendo", "mai-mai", "mai mai", "fardc$", "pnc$", "m23$", "afc$", "alliance fleuve congo", "codeco$", "twirwaneho", "nyatura", "fdlr$", "maï-maï", "raia mutomboki", "réservistes", "creuseurs", "creuseurs artisanaux", "kuluna", "kulunas", "miliciens", "hommes armés", "coupeurs de route", "bombes", "obus"],
  MZ: ["insurgent attacks", "cabo delgado violence", "militant activity", "al-shabaab"],
  CF: [
    "anti-balaka", "antibalaka", "ex-séléka", "ex-seleka", "séléka", "seleka", "retour, réclamation et réhabilitation", "3r$", "du 3r$", "le 3r$", "les 3r$", "rebelles du 3r", "groupe 3r", "de l'upc$", "rebelles de l'upc", "du mpc$", "de la cpc$", "rebelles de la cpc", "sidiki", "upc$", "unité pour la paix en centrafrique", "ali darassa",
    "mpc$", "fprc$", "cpc$", "coalition des patriotes pour le changement", "azande ani kpi gbe", "aakg", "zaraguinas", "zaraguina", "coupeurs de route", "faca$", "forces armées centrafricaines",
    "minusca", "casques bleus", "wagner", "africa corps", "instructeurs russes", "lra$", "armée de résistance du seigneur", "transhumance", "transhumants", "peuls armés", "éléments armés",
    "porteurs d'armes", "exactions", "mbororo",
    // 13 Dec 2026: how CAR's press words an incident (Corbeau News, RJDH, Radio Ndeke Luka, RFI, Oubangui Médias).
    "assaillants armés", "éleveurs armés", "assimilés à des éleveurs", "assimilés aux peuls", "présumés éléments", "présumés rebelles", "ont investi la localité", "ont investi la ville",
    "ont investi le village", "semé la terreur", "semé le chaos", "pris pour cible", "convoi pris pour cible", "réfugiés en brousse", "réfugiée dans la brousse", "fui en brousse", "se cachent en brousse",
    "mis hors d'état de nuire", "alliés russes", "hélicoptères", "pilonnant", "cmspr$", "asp$", "alliance du sursaut patriotique", "mdrpc$", "ufdr$", "fprc$", "front populaire pour la renaissance",
    "unité pour la paix en centrafrique", "mouvement patriotique pour la centrafrique", "miliciens azandé", "milice azandé", "miliciens zandé", "azandé ani kpi gbé", "azande ani kpi gbe", "zandé",
    "braquage avec intoxication", "empoisonnement des chauffeurs", "vols de moto-taxis", "vol de moto-taxi", "conducteur de taxi-moto", "taxi-moto", "km5", "pk5$", "arrondissement de bangui",
    "sous-préfète enlevée", "sous-préfet enlevé", "chef de village tué", "ligotés", "attaque simultanée", "attaque surprise", "embuscade tendue", "attaque meurtrière", "violente attaque",
    "sites miniers", "chantier minier", "orpailleurs", "creuseurs", "collecteurs de diamants", "bureau d'achat", "taxes illégales", "barrières illégales", "transhumance",
    "dozos", "anti-balaka locaux", "auto-défense", "autodéfense", "groupe d'autodéfense", "éleveurs peuls", "peuls", "foulbé", "bororo", "kpengba", "tiri$", "turugu", "a-turugu", "gbanda", "bîa$", "ville morte", "bambouti", "milice zandé", "milice zande", "wagner", "officers' union", "ouis$", "requins$", "bêafrîka", "ködörösêse", "bira$", "kpale", "zo kue", "aturugu", "a-turugu", "asurusu", "hommes armés","requins"],
  CM: ["separatist violence", "anglophone crisis", "lockdown", "ghost town", "amba", "ambazonia", "amba boys", "mnjtf", "coupeurs de route", "'yan bindiga", "garkuwa da mutane", "sécessionnistes", "séparatistes", "boko haram", "noso$", "extrême-nord", "villes mortes", "enlèvements", "bir$", "bataillon d'intervention rapide", "benskineurs", "benskin", "moto-taximen", "ambaboys", "prise d'otages", "feymen"],
  ML: ["jihadist attacks", "armed group activity", "community defence militia", "bandit attacks", "fama$", "jnim", "fla$", "africa corps", "eigs$", "jnim$", "gsim$", "jama'at nusrat al-islam", "état islamique au sahel", "csp-dpa", "katiba macina", "dan na ambassagou", "dozos", "hommes armés non identifiés", "hani$", "blocus", "wagner", "frappes de drones", "terroristes neutralisés", "donsos", "terroristes"],
  BF: ["jihadist attacks", "vdp$", "koglweogo", "armed group activity", "issp$", "volontaires pour la défense de la patrie", "fds$", "bir$", "bataillon d'intervention rapide", "jnim$", "gsim$", "ansarul islam", "eigs$", "hani$", "blocus", "convoi de ravitaillement", "dozos", "terroristes neutralisés", "rugaga"],
  NE: ["jihadist attacks", "bandit attacks", "lakurawa", "community defence", "eigs$", "issp$", "'yan bindiga", "garkuwa da mutane", "'yan ta'adda", "fds$", "jnim$", "boko haram", "iswap", "bandits armés", "coupeurs de route", "garde nationale", "forces armées nigériennes", "position de l'armée", "terroristes neutralisés", "hani$", "garde nationale du niger"],
  LY: ["radaa", "rada'a", "stability support apparatus", "444 brigade", "haftar", "tareq ben ziyad", "ghnewa", "جهاز الردع", "جهاز دعم الاستقرار"],
  EG: ["wilayat sinai", "sinai province", "sinai tribal union", "hasm$", "ولاية سيناء", "اتحاد قبائل سيناء"],
  TD: ["mnjtf", "transhumance", "conflit éleveurs", "conflit agriculteurs éleveurs", "'yan bindiga", "'yan ta'adda", "fact$", "ccmsr", "rebelles tchadiens", "armée nationale tchadienne", "lac tchad", "îles du lac", "massalit", "zaghawa", "ouaddaï", "tibesti", "miski", "kouri bougoudi", "orpailleurs", "coupeurs de route", "zaraguinas", "forces de soutien rapide", "réfugiés soudanais", "conflit éleveurs-agriculteurs", "conflit agriculteurs-éleveurs", "boko haram", "milices arabes", "قطاع الطرق", "المتمردين", "djandjawid", "janjawid", "éleveurs transhumants", "clandomen"],
  BJ: ["parc w", "pendjari", "jnim$", "zémidjans", "parc pendjari"],
  TG: ["jnim$", "attaque terroriste", "savanes", "zémidjans", "kekeno"],
  GH: ["bawku", "galamsey", "sakawa", "chieftaincy clash"],
  ZW: ["mashurugwi", "makorokoza", "machete gang"],
  AO: ["flec$", "garimpeiros"],
  LR: ["kush$", "zogos", "ritualistic killing"],
  CI: ["microbes", "brouteurs", "enfants en conflit avec la loi", "gnambros", "coupeurs de route", "dozos", "fanci$", "fdsi$", "forces armées de côte d'ivoire", "jihadistes", "attaque terroriste"],
  GA: ["crime rituel", "crimes rituels", "prélèvement d'organes", "organes humains"],
  CG: ["bébés noirs", "ninjas nsiloulou", "bitumba", "basoda", "kulunas", "ninjas", "nsiloulou"],
  GQ: ["guinea ecuatorial detenidos"],
  NA: ["skietery", "moord$", "rooftog"],
  SN: ["mfdc$", "casamance", "agresseurs", "chauffards", "émigration clandestine", "pirogues de migrants", "barça ou barsakh", "pastef", "sonko", "forces de défense et de sécurité"],
  GN: ["fndc$", "forces vives", "axe hamdallaye-bambeto", "axe le prince", "bérets rouges", "forces spéciales", "junte", "doumbouya", "manifestations"],
  MG: ["dahalos", "vindicte populaire", "vol de zébus", "zébus", "malaso", "kidnapping", "gendarmerie nationale"],
  BI: ["imbonerakure", "red-tabara", "fnl$", "cnl$", "snr$"],
  RW: ["fdlr$", "rdf$"],
  DJ: ["frud$", "frud-armé"],
  KM: ["kwassa", "kwassa-kwassa", "mayotte"],
  MR: ["passeurs", "pirogues"],
  DZ: ["harraga", "harragas", "terroristes neutralisés", "casemates", "contrebandiers"],
  MA: ["harraga", "harragas", "polisario", "cellule terroriste", "bcij$"],
  TN: ["harraga", "harragas", "migrants subsahariens", "garde nationale", "cellule terroriste"],
};

/* ── Matching ───────────────────────────────────────────────────────────────────────────────────────────────── */

const isLatin = (w: string) => /[a-z]/i.test(w);
const escapeTerm = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ -]/g, "[\\s-]*").replace(/['’]/g, "['’]?");
/** Latin-script terms as stems at the start of a word ("$" = whole word); other scripts anywhere. */
export function termsRegExp(words: string[]): RegExp {
  const sorted = [...new Set(words.map((w) => w.toLowerCase().trim()).filter((w) => w.length >= 2))].sort((a, b) => b.length - a.length);
  const latin = sorted.filter(isLatin).map((w) => (w.endsWith("$") ? `${escapeTerm(w.slice(0, -1))}(?![\\p{L}\\p{N}])` : escapeTerm(w)));
  const other = sorted.filter((w) => !isLatin(w)).map(escapeTerm);
  const parts = [latin.length ? `(?<![\\p{L}\\p{N}])(?:${latin.join("|")})` : "", other.length ? `(?:${other.join("|")})` : ""].filter(Boolean);
  return new RegExp(parts.join("|") || "(?!)", "iu");
}

/**
 * Words too ordinary to get an item read on their own: they still count toward a category once an item is read,
 * and searches still run them with a country's name.
 */
const GATE_SKIP = new Set(
  [
    "front", "marche", "march", "offensive", "fight$", "vita$", "incursion", "refugees", "réfugiés", "refugiados", "لاجئين", "مخيم", "الحدود", "الشرطة", "الجيش", "سفينة", "سيطرة", "استعادة",
    "boarded", "hacked", "deported", "deportation", "detained", "arrested", "dispersed", "disappeared", "drowned", "poisoned", "drought", "sécheresse", "seca", "sequía", "ukame", "جفاف",
    "coast guard", "garde-côtes", "guarda costeira", "guardacostas", "border crossing", "cross-border", "quarantine", "returnees", "blackout", "hijacked", "seismic", "tremor",
    "askari", "wanajeshi", "wakimbizi", "dharura", "maafa", "wizi", "uhalifu", "mwanaharakati", "tetemeko", "mpox", "marburg",
    "evacuated", "evacuation", "infiltrat", "skiff", "sumu", "njaa", "fome", "hambre", "collision", "choque", "front line", "pirogue", "زورق", "ola$", "nas$", "3r$", "upc$", "mpc$", "tdf$", "esn$", "fama$", "dozo$", "vdp$", "adf$",
  ].map((w) => w.toLowerCase())
);

const CATEGORY_RE: Record<TaxonomyCode, RegExp> = Object.fromEntries(TAXONOMY.map((c) => [c.code, termsRegExp([...c.en, ...c.fr, ...c.ar, ...c.pt, ...c.es, ...c.sw])])) as Record<TaxonomyCode, RegExp>;
const CONTEXT_RE = termsRegExp(CONTEXTUAL_TRIGGERS);
const WARNING_RE = termsRegExp(EARLY_WARNING);

/** Ordinary uses of incident words that are not incidents: sport, entertainment, markets, games. */
const EXCLUDE_RE =
  /\b(?:premier league|champions league|afcon|world cup|qualifier|fixture|striker|goalkeeper|midfielder|penalt(?:y|ies)|match report|scored|hat-trick|derby|semi-final|quarter-final|box office|album|movie|film review|trailer|season finale|video game|gaming|esports|stock market|shares fell|shares rose|bull market|bear market|price war|trade war|talent war|war of words|bidding war|flood of (?:offers|orders|applications)|storm(?:ed)? (?:to|into) (?:victory|the final|top)|killer (?:app|deal|heels)|attack(?:ing)? (?:midfield|third|line)|kidnapped (?:the|a) (?:show|spotlight))\b/i;

export interface TaxonomyMatch {
  /** Categories whose words the text uses, most matches first. */
  codes: TaxonomyCode[];
  /** 1: names an incident; 2: describes one indirectly; 3: early warning only; 0: nothing. */
  tier: 0 | 1 | 2 | 3;
  /** True when the text reads as sport, entertainment or markets. */
  excluded: boolean;
}

/** What a text touches. A hint for gating, searching and display, never the coding decision. */
export function classifyText(text: string): TaxonomyMatch {
  const t = (text ?? "").slice(0, 4000);
  if (!t.trim()) return { codes: [], tier: 0, excluded: false };
  const scored: { code: TaxonomyCode; n: number }[] = [];
  for (const c of TAXONOMY) {
    const re = new RegExp(CATEGORY_RE[c.code].source, "giu");
    const n = t.match(re)?.length ?? 0;
    if (n) scored.push({ code: c.code, n });
  }
  scored.sort((a, b) => b.n - a.n);
  const tier = scored.length ? 1 : CONTEXT_RE.test(t) ? 2 : WARNING_RE.test(t) ? 3 : 0;
  return { codes: scored.map((s) => s.code), tier, excluded: EXCLUDE_RE.test(t) };
}

/** The words that get a headline read: tier 1 (less the too-ordinary ones), tier 2, tier 3, and regional terms. */
export function taxonomyGateWords(): string[] {
  const words = [
    ...TAXONOMY.flatMap((c) => [...c.en, ...c.fr, ...c.ar, ...c.pt, ...c.es, ...c.sw]),
    ...CONTEXTUAL_TRIGGERS,
    ...EARLY_WARNING,
    ...Object.values(REGIONAL_TERMS).flat(),
    ...Object.values(COUNTRY_TERMS).flat(),
  ];
  return [...new Set(words.map((w) => w.toLowerCase().trim()))].filter((w) => w.length >= 3 && !GATE_SKIP.has(w));
}
const GATE_RE = termsRegExp(taxonomyGateWords());

/** True when a headline (or a post's opening) uses any taxonomy word and does not read as sport or entertainment. */
export function taxonomyGate(text: string | null | undefined): boolean {
  const t = (text ?? "").trim();
  if (!t) return false;
  if (!GATE_RE.test(t)) return false;
  // A sports or entertainment headline passes only when it also names deaths or injuries.
  return !EXCLUDE_RE.test(t) || /\b(?:killed|dead|died|deaths|injured|wounded|shot|stabbed|stampede|crush)\b/i.test(t);
}

/* ── Priority ───────────────────────────────────────────────────────────────────────────────────────────────── */

export type Priority = "P1" | "P2" | "P3" | "P4";
export const PRIORITY_LABEL: Record<Priority, string> = { P1: "Critical", P2: "High", P3: "Moderate", P4: "Low / monitoring" };

/**
 * P1: mass-casualty events (10+ killed), any armed-group or security-force incident with deaths, or 50,000+ affected.
 * P2: deaths in any category, a coup, assassination, mass abduction, or 5,000+ affected.
 * P3: an incident with no deaths stated.
 * P4: early warning and unverified (low-confidence) reports.
 * Severity, scale and ongoing risk, not the words in a headline.
 */
export function priorityFor(code: TaxonomyCode | null, deaths: number | null, affected: number | null, opts: { confidence?: string; text?: string } = {}): Priority {
  const d = deaths ?? 0, a = affected ?? 0;
  if (d >= 10 || a >= 50_000 || ((code === "CON" || code === "SEC") && d >= 1)) return "P1";
  if (d >= 1 || a >= 5_000 || /\b(?:coup|assassinat|mass abduction|mutiny)/i.test(opts.text ?? "")) return "P2";
  if (opts.confidence === "low") return "P4";
  return "P3";
}

/* ── Prompt text for the coder ──────────────────────────────────────────────────────────────────────────────── */

export function taxonomyPromptText(): string {
  return TAXONOMY.map((c) => `- ${c.code} ${c.label}: ${c.covers}`).join("\n");
}

/** A valid code, or null. */
export function asTaxonomyCode(v: unknown): TaxonomyCode | null {
  let s = typeof v === "string" ? v.trim().toUpperCase() : "";
  // "TER" (Terrorism) was folded into CON, Non-State Armed Group, in December 2026; older rows still carry it.
  if (s === "TER") s = "CON";
  return (TAXONOMY_CODES as string[]).includes(s) ? (s as TaxonomyCode) : null;
}

/* ── Search streams ─────────────────────────────────────────────────────────────────────────────────────────── */

/**
 * The 54 African states and Western Sahara, with the names news uses for them in each language the streams run in.
 * Languages: "en" for every country, plus French, Portuguese, Arabic, Spanish and Swahili where the country's own
 * news is written in them.
 */
export const STREAM_COUNTRIES: { code: string; en: string; fr?: string; pt?: string; ar?: string; es?: string; sw?: string }[] = [
  { code: "DZ", en: "Algeria", fr: "Algérie", ar: "الجزائر" },
  { code: "AO", en: "Angola", pt: "Angola" },
  { code: "BJ", en: "Benin", fr: "Bénin" },
  { code: "BW", en: "Botswana" },
  { code: "BF", en: "Burkina Faso", fr: "Burkina Faso" },
  { code: "BI", en: "Burundi", fr: "Burundi", sw: "Burundi" },
  { code: "CV", en: "Cape Verde", pt: "Cabo Verde" },
  { code: "CM", en: "Cameroon", fr: "Cameroun" },
  { code: "CF", en: "Central African Republic", fr: "Centrafrique", ar: "أفريقيا الوسطى" },
  { code: "TD", en: "Chad", fr: "Tchad", ar: "تشاد" },
  { code: "KM", en: "Comoros", fr: "Comores", ar: "جزر القمر" },
  { code: "CG", en: "Republic of Congo", fr: "Congo-Brazzaville" },
  { code: "CD", en: "DR Congo", fr: "RDC", sw: "DRC" },
  { code: "CI", en: "Ivory Coast", fr: "Côte d'Ivoire" },
  { code: "DJ", en: "Djibouti", fr: "Djibouti", ar: "جيبوتي" },
  { code: "EG", en: "Egypt", ar: "مصر" },
  { code: "GQ", en: "Equatorial Guinea", es: "Guinea Ecuatorial", fr: "Guinée équatoriale" },
  { code: "ER", en: "Eritrea", ar: "إريتريا" },
  { code: "SZ", en: "Eswatini" },
  { code: "ET", en: "Ethiopia" },
  { code: "GA", en: "Gabon", fr: "Gabon" },
  { code: "GM", en: "Gambia" },
  { code: "GH", en: "Ghana" },
  { code: "GN", en: "Guinea Conakry", fr: "Guinée" },
  { code: "GW", en: "Guinea-Bissau", pt: "Guiné-Bissau" },
  { code: "KE", en: "Kenya", sw: "Kenya" },
  { code: "LS", en: "Lesotho" },
  { code: "LR", en: "Liberia" },
  { code: "LY", en: "Libya", ar: "ليبيا" },
  { code: "MG", en: "Madagascar", fr: "Madagascar" },
  { code: "MW", en: "Malawi" },
  { code: "ML", en: "Mali", fr: "Mali" },
  { code: "MR", en: "Mauritania", fr: "Mauritanie", ar: "موريتانيا" },
  { code: "MU", en: "Mauritius" },
  { code: "MA", en: "Morocco", fr: "Maroc", ar: "المغرب" },
  { code: "MZ", en: "Mozambique", pt: "Moçambique" },
  { code: "NA", en: "Namibia" },
  { code: "NE", en: "Niger", fr: "Niger" },
  { code: "NG", en: "Nigeria" },
  { code: "RW", en: "Rwanda", fr: "Rwanda" },
  { code: "ST", en: "Sao Tome", pt: "São Tomé" },
  { code: "SN", en: "Senegal", fr: "Sénégal" },
  { code: "SC", en: "Seychelles" },
  { code: "SL", en: "Sierra Leone" },
  { code: "SO", en: "Somalia", ar: "الصومال" },
  { code: "ZA", en: "South Africa" },
  { code: "SS", en: "South Sudan" },
  { code: "SD", en: "Sudan", ar: "السودان" },
  { code: "TZ", en: "Tanzania", sw: "Tanzania" },
  { code: "TG", en: "Togo", fr: "Togo" },
  { code: "TN", en: "Tunisia", fr: "Tunisie", ar: "تونس" },
  { code: "UG", en: "Uganda", sw: "Uganda", fr: "Ouganda", ar: "أوغندا" },
  { code: "ZM", en: "Zambia" },
  { code: "ZW", en: "Zimbabwe" },
  { code: "EH", en: "Western Sahara", fr: "Sahara occidental", ar: "الصحراء الغربية", es: "Sáhara Occidental" },
];

/** Search markets for each language (Bing News: the language of results and the edition asked). */
const MARKET: Record<string, { lang: string; cc: string }> = {
  en: { lang: "en", cc: "US" },
  fr: { lang: "fr", cc: "FR" },
  pt: { lang: "pt", cc: "PT" },
  ar: { lang: "ar", cc: "SA" },
  es: { lang: "es", cc: "ES" },
  sw: { lang: "sw", cc: "KE" },
};

/** Streams run with every country: the taxonomy's categories in groups that fit one news search each. */
/** Terrorism's own searches, kept as a stream of the NSAG category since the categories merged. */
const TERRORISM_SEARCH: Partial<Record<"en" | "fr" | "pt" | "ar" | "es" | "sw", string>> = {
      en: '"terrorist attack" OR "suicide bomber" OR IED OR "roadside bomb" OR explosion OR jihadists OR "claimed responsibility" OR "Islamic State" OR "al-Shabaab" OR JNIM',
      fr: '"attaque terroriste" OR attentat OR "engin explosif" OR jihadistes OR djihadistes OR "hommes armés" OR explosion',
      pt: '"ataque terrorista" OR insurgentes OR explosão OR "engenho explosivo" OR "Estado Islâmico"',
      ar: '"هجوم إرهابي" OR تفجير OR انتحاري OR "عبوة ناسفة" OR داعش',
      es: '"ataque terrorista" OR atentado OR explosión',
      sw: 'ugaidi OR magaidi OR bomu OR mlipuko OR al-Shabaab',
};

export const STREAM_GROUPS: { id: string; codes: TaxonomyCode[]; extra?: typeof TERRORISM_SEARCH }[] = [
  { id: "conflict", codes: ["CON"] },
  { id: "terrorism", codes: [], extra: TERRORISM_SEARCH },
  { id: "crime", codes: ["CRI"] },
  { id: "kidnapping", codes: ["KID"] },
  { id: "security-forces", codes: ["SEC"] },
  { id: "unrest", codes: ["PRO"] },
  { id: "communal", codes: ["COM"] },
  { id: "political", codes: ["POL"] },
  { id: "disaster", codes: ["DIS"] },
  { id: "accident", codes: ["ACC"] },
  { id: "health", codes: ["HEA"] },
  { id: "humanitarian", codes: ["HUM"] },
  { id: "maritime-border", codes: ["MAR", "BOR"] },
  { id: "infrastructure", codes: ["INF"] },
];

const PAIRED_GROUPS: { id: string; codes: TaxonomyCode[]; extra?: typeof TERRORISM_SEARCH }[] = [
  { id: "conflict-terrorism", codes: ["CON"], extra: TERRORISM_SEARCH },
  { id: "crime-kidnapping", codes: ["CRI", "KID"] },
  { id: "security-political", codes: ["SEC", "POL"] },
  { id: "unrest-communal", codes: ["PRO", "COM"] },
  { id: "disaster-accident-health", codes: ["DIS", "ACC", "HEA"] },
  { id: "humanitarian-maritime-infrastructure", codes: ["HUM", "MAR", "BOR", "INF"] },
];

/** The early-warning stream: the contextual and early-warning phrases most often used before or as violence starts. */
const EARLY_STREAM: Record<string, string> = {
  en: '"gunshots heard" OR "residents flee" OR "curfew imposed" OR "tension" OR "troops deployed" OR "state of emergency" OR "violence erupts" OR "security alert" OR ultimatum',
  fr: '"tirs entendus" OR "couvre-feu" OR "tension" OR panique OR "état d\'urgence" OR renforts',
  pt: 'tiroteio OR "recolher obrigatório" OR tensão OR pânico',
  ar: '"إطلاق نار" OR "حظر تجوال" OR توتر OR "حالة الطوارئ"',
  es: 'disparos OR "toque de queda" OR tensión',
  sw: '"milio ya risasi" OR taharuki OR "amri ya kutotoka nje"',
};

export interface StreamSearch {
  country: string;
  lang: string;
  stream: string;
  query: string;
  url: string;
}

/**
 * Every standing news search: for each country, one per stream group and one early-warning search, in English and
 * in each other language its news uses. Kenya keeps its own deeper searches too (incidentKeywords.ts).
 */
export function taxonomyStreams(): StreamSearch[] {
  const out: StreamSearch[] = [];
  for (const c of STREAM_COUNTRIES) {
    for (const lang of ["en", "fr", "pt", "ar", "es", "sw"] as const) {
      const name = c[lang];
      if (!name) continue;
      const place = /[\s'-]/.test(name) ? `"${name}"` : name;
      const m = MARKET[lang];
      const add = (stream: string, terms: string | undefined) => {
        if (!terms) return;
        const query = `${place} (${terms})`;
        out.push({ country: c.code, lang, stream, query, url: `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=${m.lang}&cc=${m.cc}` });
      };
      // English runs every stream group on its own; the other languages, whose term lists are shorter, run them
      // paired, so a country's French or Arabic news is searched as often with fewer searches.
      for (const g of lang === "en" ? STREAM_GROUPS : PAIRED_GROUPS) {
        const terms = [...g.codes.map((code) => TAXONOMY_BY_CODE[code].search[lang]), g.extra?.[lang]].filter(Boolean).join(" OR ");
        add(g.id, terms || undefined);
      }
      add("early-warning", EARLY_STREAM[lang]);
    }
  }
  return out;
}

/** The standing news searches for the rest of the world (lib/globalCoverage.ts), built from the same stream groups. */
export function globalTaxonomyStreams(): GlobalSearch[] {
  const termsOf = (g: { codes: TaxonomyCode[]; extra?: typeof TERRORISM_SEARCH }, lang: "en" | "fr" | "pt" | "ar" | "es" | "sw") =>
    [...g.codes.map((code) => TAXONOMY_BY_CODE[code].search[lang]), g.extra?.[lang]].filter(Boolean).join(" OR ") || undefined;
  const spec = (g: { id: string; codes: TaxonomyCode[]; extra?: typeof TERRORISM_SEARCH }): StreamSpec => ({
    id: g.id, en: termsOf(g, "en") ?? "", local: { fr: termsOf(g, "fr"), es: termsOf(g, "es"), pt: termsOf(g, "pt"), ar: termsOf(g, "ar") },
  });
  return globalSearches(STREAM_GROUPS.map(spec), PAIRED_GROUPS.map(spec), EARLY_STREAM);
}

/* ── Region-by-region searches ─────────────────────────────────────────────────────────────────────────────── */

/**
 * Countries searched region by region as well as nationally: local news names the region or town, not the country
 * ("Majambazi wavamia Mbeya"). Each region gets a Swahili and an English search, refreshed with the other searches.
 */
export const REGION_STREAMS: Record<string, { country: string; regions: string[]; sw?: string; fr?: string; pt?: string; es?: string; ar?: string; regionsAr?: string[]; en: string }> = {
  CF: {
    country: "Central African Republic",
    // Bangui, the 20 prefectures, and the towns where CAR's violence is reported.
    regions: [
      "Bangui", "Ombella-M'Poko", "Lobaye", "Mambéré-Kadéï", "Nana-Mambéré", "Sangha-Mbaéré", "Ouham-Pendé", "Lim-Pendé", "Ouham", "Ouham-Fafa", "Kémo", "Nana-Grébizi", "Ouaka",
      "Basse-Kotto", "Mbomou", "Haut-Mbomou", "Haute-Kotto", "Vakaga", "Bamingui-Bangoran", "Mambéré", "Bambari", "Bria", "Kaga-Bandoro", "Bossangoa", "Paoua", "Bouar",
      "Berbérati", "Bangassou", "Obo", "Zémio", "Mboki", "Birao", "Ndélé", "Bozoum", "Bocaranga", "Alindao", "Batangafo", "Markounda", "Ippy", "Sibut", "Bouca", "Rafaï",
      // 13 Dec 2026: the sub-prefectures, mining towns, border posts and villages where CAR's incidents are reported
      // (Corbeau News, RJDH, Radio Ndeke Luka, RFI, MINUSCA): searched one by one so no locality's news is missed.
      "Bohong", "Ngaoundaye", "Koui", "Niem", "Yelewa", "Ndim", "Bossemptélé", "Yaloké", "Baboua", "Abba", "Baoro", "Am Dafok", "Sam Ouandja", "Ouanda Djallé",
      "Djemah", "Bambouti", "Dembia", "Bakouma", "Nzacko", "Yalinga", "Mingala", "Kouki", "Nana-Bakassa", "Kabo", "Moyenne-Sido", "Nanga Boguila", "Boguila", "De Gaulle",
      "Ngoutéré", "Mann", "Grimari", "Kouango", "Bakala", "Mbrès", "Dékoa", "Boali", "Damara", "Bossembélé", "Bogangolo", "Boganda", "Gadzi", "Amada-Gaza", "Gamboula",
      "Carnot", "Nola", "Bayanga", "Kembé", "Satéma", "Zangba", "Mobaye", "Ouango", "Gambo", "Pombolo", "Mongoumba", "Boda", "Bimbo", "Bégoua", "PK5", "Tiringoulou",
      "Akoursoulbak", "Sikikédé", "Bamingui", "Ouadda", "Ndassima", "Gaga", "Kaïta", "Mbaïki",
      // The regions of the 2020 reform, as reports name them (Plateaux, Équateur and Kagas are too common to search).
      "Yadé", "Fertit", "Haut-Oubangui",
    ],
    fr: 'attaque OR rebelles OR "hommes armés" OR "éléments armés" OR tués OR enlèvement OR affrontements OR exactions OR FACA OR MINUSCA OR "coupeurs de route" OR "engin explosif" OR incursion OR pillage OR incendié OR miliciens OR braquage OR "taxi-moto" OR embuscade OR assaillants',
    en: 'attack OR rebels OR killed OR "armed group" OR clashes OR kidnapped OR MINUSCA OR Wagner',
  },
  MW: {
    country: "Malawi",
    // The three regions and the district towns, the Lake shore, the borders and Dzaleka.
    regions: [
      "Lilongwe", "Blantyre", "Mzuzu", "Zomba", "Mangochi", "Karonga", "Kasungu", "Salima", "Nkhata Bay", "Nkhotakota", "Dedza", "Mchinji", "Chikwawa", "Nsanje", "Mulanje",
      "Thyolo", "Machinga", "Balaka", "Rumphi", "Chitipa", "Dowa", "Ntcheu", "Phalombe", "Chiradzulu", "Mwanza", "Neno", "Likoma", "Dzaleka",
    ],
    en: 'killed OR police OR attack OR robbery OR shot OR crash OR protest OR clashes OR "mob justice" OR albinism OR floods OR capsized',
  },
  ZM: {
    country: "Zambia",
    // The ten provinces, the Copperbelt towns, and the border towns and posts.
    regions: [
      "Lusaka", "Copperbelt", "Central Province", "Eastern Province", "Northern Province", "Luapula", "Muchinga", "North-Western Province", "Western Province", "Southern Province",
      "Ndola", "Kitwe", "Chingola", "Mufulira", "Luanshya", "Chililabombwe", "Kalulushi", "Kabwe", "Kapiri Mposhi", "Livingstone", "Choma", "Mazabuka", "Kafue", "Chipata",
      "Kasama", "Mpika", "Nakonde", "Mansa", "Solwezi", "Mongu", "Sesheke", "Kazungula", "Chirundu", "Siavonga", "Kasumbalesa",
    ],
    en: 'killed OR police OR attack OR robbery OR shot OR crash OR protest OR clashes OR cadres OR "mob justice" OR "illegal miners" OR floods',
  },
  UG: {
    country: "Uganda",
    // Every sub-region, the cities, the Karamoja and West Nile districts, the Rwenzori border, and the refugee settlements.
    regions: [
      "Kampala", "Wakiso", "Mukono", "Entebbe", "Jinja", "Busoga", "Mbale", "Tororo", "Busia", "Soroti", "Teso", "Gulu", "Kitgum", "Pader", "Lira", "Lango", "Arua",
      "West Nile", "Koboko", "Yumbe", "Adjumani", "Moyo", "Moroto", "Kotido", "Kaabong", "Napak", "Nakapiripirit", "Amudat", "Abim", "Karamoja", "Mbarara", "Masaka",
      "Kasese", "Bundibugyo", "Ntoroko", "Fort Portal", "Hoima", "Kikuube", "Kiryandongo", "Kabale", "Kisoro", "Kanungu", "Bidibidi", "Nakivale", "Kyangwali", "Rwamwanja",
    ],
    sw: 'mauaji OR majambazi OR uhalifu OR polisi OR ajali OR "utekaji nyara" OR mapigano OR vurugu OR maandamano OR ugaidi',
    en: 'killed OR police OR attack OR robbery OR shot OR crash OR protest OR clashes OR kidnapped OR abducted OR "mob justice" OR warriors OR ADF',
  },
  TZ: {
    country: "Tanzania",
    // The 26 mainland regions, Zanzibar and Pemba, and the towns that make their own news.
    regions: [
      "Arusha", "Dar es Salaam", "Dodoma", "Geita", "Iringa", "Kagera", "Katavi", "Kigoma", "Kilimanjaro", "Lindi", "Manyara", "Mara", "Mbeya", "Morogoro", "Mtwara",
      "Mwanza", "Njombe", "Pwani", "Rukwa", "Ruvuma", "Shinyanga", "Simiyu", "Singida", "Songwe", "Tabora", "Tanga", "Zanzibar", "Pemba", "Bukoba", "Songea", "Musoma",
      "Tunduma", "Kahama", "Kibaha", "Moshi",
    ],
    sw: 'mauaji OR majambazi OR uhalifu OR "jeshi la polisi" OR ajali OR "utekaji nyara" OR mapigano OR vurugu OR maandamano OR mafuriko OR moto OR "panya road"',
    en: 'killed OR police OR attack OR robbery OR crash OR protest OR clashes OR kidnapped OR abducted OR floods OR fire',
  },
  // Added 12 Dec 2026 (21-country directory): the hotspot regions and towns of the Sahel, Lake Chad, Cameroon, the
  // coastal states' northern borders, South Africa, Angola, Equatorial Guinea, Libya and Egypt.
  CM: {
    country: "Cameroon",
    regions: ["Extrême-Nord", "Far North", "Mayo-Sava", "Mayo-Tsanaga", "Logone-et-Chari", "Mayo-Danay", "Kolofata", "Mora", "Fotokol", "Kousseri", "Mokolo", "Tourou", "Amchidé", "Nord-Ouest", "Sud-Ouest", "Bamenda", "Buea", "Kumba", "Ndop", "Kumbo", "Mamfe", "Batibo", "Ngaoundéré", "Garoua", "Meiganga", "Touboro"],
    fr: "attaque OR terroristes OR jihadistes OR \"hommes armés\" OR tués OR enlèvement OR affrontements OR militaires OR \"engin explosif\" OR séparatistes OR \"coupeurs de route\"",
    en: "attack OR separatists OR Amba OR \"Boko Haram\" OR killed OR kidnapped OR IED OR soldiers",
  },
  BF: {
    country: "Burkina Faso",
    regions: ["Djibo", "Dori", "Arbinda", "Gorom-Gorom", "Sebba", "Fada N'Gourma", "Diapaga", "Pama", "Kantchari", "Kaya", "Barsalogho", "Kongoussi", "Ouahigouya", "Titao", "Solenzo", "Nouna", "Tougan", "Dédougou", "Bobo-Dioulasso", "Gaoua", "Koupéla", "Ouagadougou"],
    fr: "attaque OR terroristes OR jihadistes OR \"hommes armés\" OR tués OR enlèvement OR affrontements OR militaires OR \"engin explosif\" OR VDP OR FDS OR blocus",
    en: "attack OR militants OR jihadists OR killed OR kidnapped OR soldiers OR clashes OR VDP OR JNIM",
  },
  ML: {
    country: "Mali",
    regions: ["Gao", "Ménaka", "Kidal", "Tombouctou", "Mopti", "Ségou", "Douentza", "Bandiagara", "Ansongo", "Tessit", "Léré", "Niono", "Nampala", "Boni", "Hombori", "Djenné", "Nioro du Sahel", "Kayes", "Diéma", "Bourem", "Tinzaouaten", "Sikasso", "Koutiala"],
    fr: "attaque OR terroristes OR jihadistes OR \"hommes armés\" OR tués OR enlèvement OR affrontements OR militaires OR \"engin explosif\" OR FAMa OR JNIM OR drone OR blocus",
    en: "attack OR militants OR jihadists OR killed OR kidnapped OR soldiers OR clashes OR JNIM OR \"Africa Corps\" OR drone",
  },
  NE: {
    country: "Niger",
    regions: ["Tillabéri", "Tahoua", "Diffa", "Maradi", "Agadez", "Dosso", "Zinder", "Ouallam", "Téra", "Torodi", "Makalondi", "Banibangou", "Abala", "Bosso", "Bankilaré", "Tassara", "Tillia", "Ayorou", "Filingué", "Arlit"],
    fr: "attaque OR terroristes OR jihadistes OR \"hommes armés\" OR tués OR enlèvement OR affrontements OR militaires OR \"engin explosif\" OR FDS OR bandits OR EIGS",
    en: "attack OR militants OR jihadists OR killed OR kidnapped OR soldiers OR clashes OR bandits",
  },
  BJ: {
    country: "Benin",
    regions: ["Alibori", "Atacora", "Borgou", "Donga", "Karimama", "Malanville", "Banikoara", "Tanguiéta", "Matéri", "Kérou", "Kandi", "Pendjari", "Parc W"],
    fr: "attaque OR terroristes OR jihadistes OR \"hommes armés\" OR tués OR enlèvement OR affrontements OR militaires OR \"engin explosif\" OR braquage",
    en: "attack OR militants OR jihadists OR killed OR kidnapped OR soldiers OR clashes",
  },
  TG: {
    country: "Togo",
    regions: ["Savanes", "Kpendjal", "Tône", "Dapaong", "Mandouri", "Tandjouaré", "Cinkassé", "Oti", "Mango"],
    fr: "attaque OR terroristes OR jihadistes OR \"hommes armés\" OR tués OR enlèvement OR affrontements OR militaires OR \"engin explosif\"",
    en: "attack OR militants OR jihadists OR killed OR kidnapped OR soldiers OR clashes",
  },
  CI: {
    country: "Côte d'Ivoire",
    regions: ["Savanes", "Bounkani", "Tchologo", "Bagoué", "Zanzan", "Bouna", "Kong", "Téhini", "Tengréla", "Ferkessédougou", "Korhogo", "Abobo", "Yopougon"],
    fr: "attaque OR jihadistes OR braquage OR \"coupeurs de route\" OR microbes OR tués OR agression OR enlèvement",
    en: "attack OR killed OR robbery OR police",
  },
  TD: {
    country: "Chad",
    regions: ["Lac", "Bol", "Baga Sola", "Ngouboua", "Kaiga", "Ouaddaï", "Abéché", "Adré", "Sila", "Goz Beïda", "Wadi Fira", "Tibesti", "Borkou", "Ennedi", "Logone Oriental", "Moyen-Chari", "Mandoul", "Salamat"],
    fr: "attaque OR \"Boko Haram\" OR rebelles OR tués OR affrontements OR \"éleveurs\" OR enlèvement OR réfugiés OR militaires",
    en: "attack OR \"Boko Haram\" OR rebels OR killed OR clashes OR refugees",
  },
  GH: {
    country: "Ghana",
    regions: ["Bawku", "Upper East", "Upper West", "Northern Region", "Bolgatanga", "Tamale", "Yendi", "Bunkpurugu", "Nkwanta", "Alavanyo", "Chereponi", "Walewale", "Kumasi", "Accra", "Obuasi", "Tarkwa"],
    en: "shooting OR clashes OR killed OR curfew OR robbery OR galamsey OR \"chieftaincy\" OR police",
  },
  ZA: {
    country: "South Africa",
    regions: ["Gauteng", "KwaZulu-Natal", "Western Cape", "Eastern Cape", "Limpopo", "Mpumalanga", "North West", "Free State", "Northern Cape", "Cape Flats", "Khayelitsha", "Umlazi", "Inanda", "Diepsloot", "Soweto", "Mthatha", "Rustenburg", "Nyanga"],
    en: "shooting OR \"shot dead\" OR murder OR hijacking OR \"cash-in-transit\" OR extortion OR protest OR \"taxi violence\" OR police",
  },
  AO: {
    country: "Angola",
    regions: ["Luanda", "Cabinda", "Lunda Norte", "Lunda Sul", "Benguela", "Huíla", "Uíge", "Zaire", "Moxico", "Cuando Cubango", "Malanje", "Huambo"],
    pt: "polícia OR baleado OR tiroteio OR assalto OR mortos OR manifestação OR garimpeiros OR detidos OR FLEC",
    en: "police OR killed OR protest OR attack",
  },
  GQ: {
    country: "Equatorial Guinea",
    regions: ["Malabo", "Bata", "Annobón", "Ebebiyín", "Mongomo"],
    es: "detenidos OR policía OR militares OR tiroteo OR golpe OR muertos",
    en: "arrested OR police OR military OR coup",
  },
  LY: {
    country: "Libya",
    regions: ["Tripoli", "Benghazi", "Misrata", "Zawiya", "Sabha", "Sirte", "Derna", "Kufra", "Zuwara", "Gharyan", "Tarhuna", "Ubari", "Murzuq", "Ajdabiya", "Tobruk", "Ras Jedir"],
    regionsAr: ["طرابلس", "بنغازي", "مصراتة", "الزاوية", "سبها", "سرت", "درنة", "الكفرة", "زوارة", "غريان", "ترهونة", "أوباري", "مرزق", "أجدابيا", "طبرق", "رأس جدير"],
    ar: "اشتباكات OR مسلحين OR قتلى OR اختطاف OR هجوم OR مهاجرين OR اغتيال",
    en: "clashes OR militia OR \"armed group\" OR killed OR kidnapped OR migrants",
  },
  EG: {
    country: "Egypt",
    regions: ["North Sinai", "Arish", "Rafah", "Sheikh Zuweid", "Bir al-Abd", "South Sinai", "Cairo", "Alexandria", "Giza", "Minya", "Assiut", "Sohag", "Aswan", "Suez", "Ismailia", "Matrouh"],
    regionsAr: ["شمال سيناء", "العريش", "رفح", "الشيخ زويد", "بئر العبد", "جنوب سيناء", "القاهرة", "الإسكندرية", "الجيزة", "المنيا", "أسيوط", "سوهاج", "أسوان", "السويس", "الإسماعيلية", "مطروح"],
    ar: "هجوم OR اشتباكات OR قتلى OR اعتقال OR تفجير OR مقتل OR مشاجرة",
    en: "attack OR killed OR arrested OR clashes OR militants OR protest",
  },
};

/** Every region search (see REGION_STREAMS). */
export function regionStreams(): StreamSearch[] {
  const out: StreamSearch[] = [];
  for (const [code, r] of Object.entries(REGION_STREAMS)) {
    for (const region of r.regions) {
      const place = /[\s'-]/.test(region) ? `"${region}"` : region;
      if (r.sw) {
        const query = `${place} (${r.sw})`;
        out.push({ country: code, lang: "sw", stream: `region:${region}`, query, url: `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=sw&cc=KE` });
      }
      if (r.fr) {
        const query = `${/[\s']/.test(region) || region.includes("-") ? `"${region}"` : region} (${r.fr})`;
        out.push({ country: code, lang: "fr", stream: `region:${region}`, query, url: `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=fr&cc=FR` });
      }
      if (r.pt) {
        const query = `${place} (${r.pt})`;
        out.push({ country: code, lang: "pt", stream: `region:${region}`, query, url: `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=pt&cc=PT` });
      }
      if (r.es) {
        const query = `${place} (${r.es})`;
        out.push({ country: code, lang: "es", stream: `region:${region}`, query, url: `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=es&cc=ES` });
      }
      // Arabic news names the place in Arabic: the region's Arabic name, given in the same order.
      const arName = r.regionsAr?.[r.regions.indexOf(region)];
      if (r.ar && arName) {
        const query = `${/\s/.test(arName) ? `"${arName}"` : arName} (${r.ar})`;
        out.push({ country: code, lang: "ar", stream: `region:${region}`, query, url: `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=ar&cc=SA` });
      }
      const query = `${place} ${r.country} (${r.en})`;
      out.push({ country: code, lang: "en", stream: `region:${region}`, query, url: `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=en&cc=US` });
    }
  }
  return out;
}
