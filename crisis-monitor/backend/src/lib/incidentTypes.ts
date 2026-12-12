import type { TaxonomyCode } from "./incidentTaxonomy";

/**
 * The Afrilens master incident taxonomy, version 1.1 (December 2026): nine primary categories, each split into
 * numbered subcategories with their incident types. Every incident gets exactly one primary category and one
 * subcategory, plus any secondary categories it also touches.
 *
 * The primary category answers "who or what was responsible": a non-state armed group, the state's security forces,
 * criminals, communities, political actors, or a disease, an accident or nature. The subcategory answers "what
 * happened". An armed group looting a shop is NSAG-13, a criminal robbing one is CRM-03, police arresting a suspect is
 * STF-07: never two records for one event.
 *
 * Eight of the nine match the codebook's sectors (lib/incidentCodebookData.ts): NSAG = AOG, STF = SF, CRM = CRM,
 * ICV = COM, POL = POL, HLT = HLT, ACC = ACC, NAT = NAT. PRO (protests and demonstrations over non-political
 * grievances, added 12 December 2026) has no codebook sector yet. The collection vocabulary (incidentTaxonomy.ts)
 * keeps its finer search groups; each maps onto one of the eight (MASTER_OF_LEGACY).
 *
 * Terms follow incidentTaxonomy.ts (word-start stems, "$" whole word, Arabic anywhere). They only help guess a
 * subcategory when the coder gives none; the coder's own reading comes first.
 */
export type MasterCode = "NSAG" | "STF" | "CRM" | "ICV" | "POL" | "PRO" | "HLT" | "ACC" | "NAT";

export interface MasterCategory {
  code: MasterCode;
  label: string;
  /** The codebook sector code it matches. */
  sector: string;
  /** The codebook sector name a review row gets. */
  sectorName: string;
  definition: string;
}

export const MASTER_CATEGORIES: MasterCategory[] = [
  { code: "NSAG", label: "Non-State Armed Group", sector: "AOG", sectorName: "Non-State Armed Group (NSAG)",
    definition: "Incidents by organised armed actors that are not official state security institutions: rebel and insurgent movements, terrorist and jihadist organisations, armed political movements, non-tribal militias, mercenary formations (RSF, SPLA-IO, NAS, M23, ADF, FDLR, al-Shabaab, ISWAP, Boko Haram, JNIM, IS-Sahel, Fano, OLA, CPC, 3R and the like)." },
  { code: "STF", label: "State Security Forces", sector: "SF", sectorName: "Security Forces",
    definition: "Incidents initiated by, involving or conducted by official state security institutions: army, air force, navy, police, gendarmerie, intelligence, border, presidential, special, prison and official paramilitary or auxiliary forces (SAF, SSPDF, FARDC, FACA, SNA, KDF, UPDF and the like), and attacks against state personnel." },
  { code: "CRM", label: "Crime", sector: "CRM", sectorName: "Criminal",
    definition: "Criminal incidents by individuals, gangs or criminal networks that are not primarily an armed-conflict operation, a state security operation, intercommunal conflict or a politically motivated act: homicide, assault, robbery, theft, burglary, kidnapping, sexual offences, trafficking, smuggling, fraud, corruption and the like." },
  { code: "ICV", label: "Tribal / Intercommunal Violence", sector: "COM", sectorName: "Communal / Tribal",
    definition: "Violence, threats and armed confrontation between ethnic, tribal, clan, communal, pastoralist or other identity-based communities: clan and tribal clashes, farmer-herder conflict, cattle raiding, land and water disputes, community militias and self-defence groups, revenge attacks, local peace and reconciliation." },
  { code: "POL", label: "Political Violence and Unrest", sector: "POL", sectorName: "Political & Civil Unrest",
    definition: "Violence, intimidation, threats, incitement and unrest by or against political parties, leaders, candidates, supporters and movements: election violence, attacks on politicians, journalists and activists, political demonstrations and riots (against an election result, the government or its leadership, by party supporters), coups and coup attempts. Needs an explicit threat, incitement, coercion or link to violence; ordinary political criticism is not political violence." },
  { code: "PRO", label: "Protests and Demonstrations", sector: "PRO", sectorName: "Protests & Demonstrations",
    definition: "Demonstrations, rallies, marches, sit-ins, strikes, blockades and other collective public action over grievances that are not primarily political (not party activity, an election or a struggle for power): labour and wages, prices and cost of living, public services (water, power, health, transport), education, local community issues, the environment, business, religion or culture, humanitarian conditions. Peaceful and disruptive protests, and violence arising directly from the protest." },
  { code: "HLT", label: "Health and Disease Outbreaks", sector: "HLT", sectorName: "Health",
    definition: "Disease outbreaks only: new or spreading cases and deaths of cholera, measles, mpox, Ebola, Marburg, meningitis, anthrax and other diseases, a suspected or confirmed outbreak, a cluster of unexplained illness or deaths, mass poisoning. NOT response efforts (vaccination campaigns, aid or medicine deliveries, funding, preparedness, training, awareness, statements, declarations, plans, meetings), not health-system problems (a health workers' strike is PRO, a shortage is not an incident) and not attacks on clinics or health workers (the attacker's category)." },
  { code: "ACC", label: "Accidents and Unintentional Incidents", sector: "ACC", sectorName: "Accidents & Man-made Hazards",
    definition: "Unintentional events causing death, injury, damage or disruption: road, rail, air and boat accidents, fires, explosions, building and mine collapses, industrial, electrical and drowning accidents, accidental ordnance blasts, infrastructure failures." },
  { code: "NAT", label: "Natural Hazards and Disasters", sector: "NAT", sectorName: "Natural Hazards",
    definition: "Naturally occurring hazards and their impact: floods, heavy rain, storms, cyclones, heat, drought, landslides, earthquakes, volcanoes, wildfires, dust storms, water scarcity, locusts and pests." },
];
export const MASTER_BY_CODE = Object.fromEntries(MASTER_CATEGORIES.map((c) => [c.code, c])) as Record<MasterCode, MasterCategory>;
export const MASTER_CODES = MASTER_CATEGORIES.map((c) => c.code);

export interface Subcategory {
  /** "NSAG-07": its primary category, then its number. */
  code: string;
  label: string;
  /** The incident types it covers, as the coder is told them. */
  types: string;
  /** The codebook operation (lib/incidentCodebookData.ts) a review row gets, where one fits. */
  operation?: string;
  terms: string[];
}

export const SUBCATEGORIES: Subcategory[] = [
  { code: "NSAG-01", label: "Armed attacks", types: "Armed attack, assault on settlement, attack on military installation, attack on police station, attack on government facility, ambush, raid, cross-border attack", operation: "Armed Attack", terms: ["armed attack", "assault on settlement", "attack on military installation", "attack on police station", "attack on government facility", "ambush", "raid", "cross-border attack", "attacked", "stormed", "assault on", "attaque", "attaqué", "assaut", "ataque", "atacaram", "هجوم", "هاجم", "shambulio", "walishambulia", "walivamia", "embuscade", "emboscada", "كمين", "kuvizia", "waliwavizia", "complex attack", "coordinated attack", "attaque complexe", "attaque coordonnée", "هجوم منسق"] },
  { code: "NSAG-02", label: "Armed clashes", types: "Clashes with state forces, clashes with rival armed groups, clashes with militias, clashes with foreign forces, clashes with peacekeepers", operation: "Armed Engagement", terms: ["clashes with state forces", "clashes with rival armed groups", "clashes with militias", "clashes with foreign forces", "clashes with peacekeepers", "clash", "fighting", "gun battle", "exchange of fire", "firefight", "skirmish", "affrontement", "combats", "accrochage", "confrontos", "combates", "enfrentamientos", "اشتباك", "معارك", "mapigano"] },
  { code: "NSAG-03", label: "Small arms fire", types: "Shooting, gunfire exchange, indiscriminate shooting, sniper attack, shooting incident", operation: "Direct Fire", terms: ["shooting", "gunfire exchange", "indiscriminate shooting", "sniper attack", "shooting incident", "opened fire", "shot at", "sniper", "harassing fire", "ont ouvert le feu", "tirs", "tiros", "disparos", "إطلاق نار", "أطلق النار", "walifyatua risasi", "milio ya risasi"] },
  { code: "NSAG-04", label: "Explosive attacks", types: "IED attack, VBIED attack, suicide bombing, roadside bombing, explosive device detonation, mine explosion", operation: "IED", terms: ["ied attack", "vbied attack", "suicide bombing", "roadside bombing", "explosive device detonation", "mine explosion", "ied$", "ieds$", "improvised explosive", "roadside bomb", "car bomb", "suicide bomb", "suicide attack", "vbied", "landmine", "grenade", "explosive device", "engin explosif", "mine artisanale", "kamikaze", "attentat", "engenho explosivo", "عبوة ناسفة", "مفخخة", "انتحاري", "bomu", "vilipuzi", "kilipuzi"] },
  { code: "NSAG-05", label: "Artillery and indirect fire", types: "Artillery strike, mortar attack, rocket attack, shelling, indirect fire", operation: "Indirect Fire", terms: ["artillery strike", "mortar attack", "rocket attack", "shelling", "indirect fire", "shelled", "artillery", "mortar", "rocket", "missile", "bombard", "obus", "pilonnage", "bombardement", "roquette", "mortier", "bombardeamento", "قصف", "مدفعي", "صاروخ", "هاون", "makombora", "kombora"] },
  { code: "NSAG-06", label: "Aerial and drone attacks", types: "Drone strike, aerial bombardment, airstrike, attack using unmanned aircraft", operation: "Direct Fire", terms: ["drone strike", "aerial bombardment", "airstrike", "attack using unmanned aircraft", "drone", "uav$", "kamikaze drone", "loitering munition", "frappe de drone", "drones", "مسيرة", "مسيّرة", "طائرة مسيرة", "ndege isiyo na rubani"] },
  { code: "NSAG-07", label: "Civilian-targeted violence", types: "Civilian killings, massacre, execution, targeted killing, indiscriminate attack, attack on IDP camps, attack on villages", operation: "Targeted Killing", terms: ["civilian killings", "massacre", "execution", "targeted killing", "indiscriminate attack", "attack on idp camps", "attack on villages", "assassinat", "assassinated", "beheaded", "executed", "décapité", "exécuté", "exécutés", "اغتيال", "إعدام", "ذبح", "walimchinja"] },
  { code: "NSAG-08", label: "Abduction and kidnapping", types: "Kidnapping, hostage-taking, mass abduction, forced disappearance, abduction of aid workers", operation: "Abduction", terms: ["kidnapping", "hostage-taking", "mass abduction", "forced disappearance", "abduction of aid workers", "abduct", "kidnap", "hostage", "forced recruitment", "enlèvement", "enlevé", "otage", "raptado", "sequestro", "اختطاف", "خطف", "رهائن", "utekaji", "walitekwa"] },
  { code: "NSAG-09", label: "Sexual and gender-based violence", types: "Rape, sexual assault, conflict-related sexual violence, forced marriage, sexual slavery", operation: "Sexual & Gender-Based Violence", terms: ["rape", "sexual assault", "conflict-related sexual violence", "forced marriage", "sexual slavery", "raped", "sexual violence", "viol", "violences sexuelles", "violação", "اغتصاب", "ubakaji"] },
  { code: "NSAG-10", label: "Torture and ill-treatment", types: "Torture, mutilation, cruel treatment, unlawful punishment, abuse of detainees", terms: ["torture", "mutilation", "cruel treatment", "unlawful punishment", "abuse of detainees"] },
  { code: "NSAG-11", label: "Recruitment and mobilisation", types: "Forced recruitment, child recruitment, coercive mobilisation, recruitment campaigns", operation: "Movement & Presence", terms: ["forced recruitment", "child recruitment", "coercive mobilisation", "recruitment campaigns", "spotted", "sighted", "massing", "mobilis", "mobiliz", "présence", "signalés", "تحشيد", "حشود", "wameonekana"] },
  { code: "NSAG-12", label: "Property destruction", types: "Burning of houses, destruction of villages, destruction of infrastructure, destruction of schools, destruction of hospitals", terms: ["burning of houses", "destruction of villages", "destruction of infrastructure", "destruction of schools", "destruction of hospitals"] },
  { code: "NSAG-13", label: "Looting and pillaging", types: "Looting, pillaging, theft of humanitarian supplies, looting of public facilities, seizure of private property", operation: "Looting & Economic Warfare", terms: ["looting", "pillaging", "theft of humanitarian supplies", "looting of public facilities", "seizure of private property", "looted", "torched", "burned", "set ablaze", "pillage", "pillé", "incendié", "pilhagem", "saque", "نهب", "أحرق", "حرق", "uporaji", "walichoma"] },
  { code: "NSAG-14", label: "Territorial activity", types: "Seizure of territory, occupation of settlements, takeover of military bases, withdrawal, territorial expansion", operation: "Territorial Control", terms: ["seizure of territory", "occupation of settlements", "takeover of military bases", "withdrawal", "territorial expansion", "captured", "seized control", "took control", "overran", "fell to", "siege", "besieged", "withdrew from", "pris le contrôle", "tombée aux mains", "siège", "tomaram", "سيطر", "سيطرة", "حصار", "انسحب", "waliteka mji"] },
  { code: "NSAG-15", label: "Checkpoints and movement restrictions", types: "Illegal checkpoints, roadblocks, restriction of civilian movement, blockade, forced closure of roads", terms: ["illegal checkpoints", "roadblocks", "restriction of civilian movement", "blockade", "forced closure of roads"] },
  { code: "NSAG-16", label: "Threats and intimidation", types: "Threats against civilians, intimidation, coercion, forced payments, extortion, death threats", operation: "Intimidation & Coercion", terms: ["threats against civilians", "intimidation", "coercion", "forced payments", "extortion", "death threats", "threat", "ultimatum", "extort", "illegal checkpoint", "zakat", "menace", "racket", "taxe illégale", "تهديد", "إتاوة", "vitisho"] },
  { code: "NSAG-17", label: "Humanitarian targeting", types: "Attack on aid workers, attack on humanitarian convoys, attack on health facilities, obstruction of humanitarian assistance", terms: ["attack on aid workers", "attack on humanitarian convoys", "attack on health facilities", "obstruction of humanitarian assistance"] },
  { code: "NSAG-18", label: "Infrastructure attacks", types: "Attacks on power infrastructure, telecommunications, water systems, bridges, transport infrastructure", terms: ["attacks on power infrastructure", "telecommunications", "water systems", "bridges", "transport infrastructure"] },
  { code: "NSAG-19", label: "Maritime / riverine incidents", types: "Attacks on vessels, armed river raids, piracy where attributable to an NSAG", operation: "Maritime & Riverine Attack", terms: ["attacks on vessels", "armed river raids", "piracy", "vessel attacked", "boat attacked", "red sea", "attaque de pirogue", "سفينة"] },
  { code: "NSAG-20", label: "Organisational developments", types: "Formation of groups, leadership changes, factional splits, mergers, defections, alliances, dissolution", terms: ["formation of groups", "leadership changes", "factional splits", "mergers", "defections", "alliances", "dissolution"] },
  { code: "NSAG-21", label: "Public statements and threats", types: "Claims of responsibility, threats of attacks, declarations, ultimatums, public communiqués", terms: ["claims of responsibility", "threats of attacks", "declarations", "ultimatums", "public communiqués"] },
  { code: "NSAG-22", label: "Financing and logistics", types: "Forced taxation, illicit financing, arms trafficking, recruitment financing, resource exploitation", terms: ["forced taxation", "illicit financing", "arms trafficking", "recruitment financing", "resource exploitation"] },
  { code: "NSAG-23", label: "Surrenders and defections", types: "Individual surrender, group surrender, defection, disarmament, demobilisation", terms: ["individual surrender", "group surrender", "defection", "disarmament", "demobilisation"] },
  { code: "NSAG-24", label: "Peace and negotiation activity", types: "Ceasefire declaration, peace negotiations, participation in peace agreements, violation of ceasefire", terms: ["ceasefire declaration", "peace negotiations", "participation in peace agreements", "violation of ceasefire"] },
  { code: "STF-01", label: "Military operations", types: "Military offensive, military operation, ground operation, counterinsurgency operation", operation: "Territorial Control", terms: ["military offensive", "military operation", "ground operation", "counterinsurgency operation", "recaptured", "retook", "liberated", "regained control", "withdrew", "repris", "reprise de", "libéré", "retomaram", "استعاد", "تحرير", "انسحب"] },
  { code: "STF-02", label: "Armed attacks", types: "Attack on NSAG positions, attack on armed groups, security-force initiated attack", operation: "Ground Operation", terms: ["attack on nsag positions", "attack on armed groups", "security-force initiated attack", "offensive", "launched an attack", "assault on", "counter-offensive", "counteroffensive", "contre-offensive", "offensive de l'armée", "ofensiva", "هجوم الجيش", "شن الجيش", "operesheni ya kijeshi"] },
  { code: "STF-03", label: "Armed clashes", types: "Clashes with NSAGs, clashes with militias, clashes with rival state forces, clashes with foreign forces", operation: "Armed Engagement", terms: ["clashes with nsags", "clashes with militias", "clashes with rival state forces", "clashes with foreign forces", "clash", "fighting", "gun battle", "exchange of fire", "firefight", "affrontement", "combats", "accrochage", "confrontos", "اشتباك", "mapigano"] },
  { code: "STF-04", label: "Small arms fire", types: "Shooting, gunfire, warning shots, exchange of fire", operation: "Direct Fire", terms: ["shooting", "gunfire", "warning shots", "exchange of fire", "police opened fire", "soldiers opened fire", "shot by police", "shot by soldiers", "live ammunition", "live bullets", "tirs à balles réelles", "ont tiré", "balas reais", "الرصاص الحي", "أطلقت النار", "risasi za moto", "alipigwa risasi na polisi"] },
  { code: "STF-05", label: "Artillery and indirect fire", types: "Artillery strikes, mortar fire, rocket fire, shelling", operation: "Indirect Fire", terms: ["artillery strikes", "mortar fire", "rocket fire", "shelling", "shelled", "artillery", "mortar", "rocket", "missile", "pilonnage", "obus", "bombardement", "artillerie", "bombardeamento", "قصف", "مدفعي", "makombora"] },
  { code: "STF-06", label: "Air and drone operations", types: "Drone strikes, airstrikes, aerial bombardment", operation: "Direct Fire", terms: ["drone strikes", "airstrikes", "aerial bombardment", "airstrike", "air strike", "air raid", "warplane", "fighter jet", "gunship", "helicopter", "frappe aérienne", "aviation", "bombardement aérien", "ataque aéreo", "غارة", "غارات", "طيران", "mashambulio ya anga", "drone strike", "drone attack", "drone", "uav$", "bayraktar", "frappe de drone", "drones", "مسيرة", "مسيّرة", "ndege isiyo na rubani"] },
  { code: "STF-07", label: "Arrests and detention", types: "Arrest, mass arrest, preventive detention, detention of opposition members, detention of suspected criminals", operation: "Arrest & Detention", terms: ["arrest", "mass arrest", "preventive detention", "detention of opposition members", "detention of suspected criminals", "arrested", "detained", "rounded up", "in custody", "arrestation", "arrêté", "interpellé", "détenu", "detido", "presos", "detenidos", "اعتقال", "اعتقل", "احتجاز", "walikamatwa", "alikamatwa", "kukamatwa"] },
  { code: "STF-08", label: "Search and seizure", types: "House searches, raids, seizure of property, confiscation of weapons", operation: "Security Operation", terms: ["house searches", "raids", "seizure of property", "confiscation of weapons", "raid", "crackdown", "sweep", "cordon", "search operation", "security operation", "police operation", "ratissage", "opération de police", "bouclage", "operação policial", "مداهمة", "حملة أمنية", "msako", "operesheni ya polisi", "seized", "recovered", "rescued", "freed hostages", "weapons cache", "saisie", "saisi", "libérés", "apreensão", "ضبط", "تحرير", "walikamata silaha", "waliokolewa"] },
  { code: "STF-09", label: "Use of force", types: "Shooting of civilians, excessive force, crowd dispersal, lethal force, beating, physical assault", terms: ["shooting of civilians", "excessive force", "crowd dispersal", "lethal force", "beating", "physical assault"] },
  { code: "STF-10", label: "Extrajudicial violence", types: "Extrajudicial killing, execution, disappearance, torture, custodial death", operation: "Use of Force & Misconduct", terms: ["extrajudicial killing", "execution", "disappearance", "torture", "custodial death", "extrajudicial", "summary execution", "beaten by police", "police brutality", "excessive force", "enforced disappearance", "died in custody", "death in custody", "exécutions sommaires", "bavure", "disparition forcée", "mort en détention", "execuções sumárias", "إعدام ميداني", "اختفاء قسري", "تعذيب", "ukatili wa polisi", "alifariki akiwa mahabusu"] },
  { code: "STF-11", label: "Civilian protection", types: "Rescue operations, civilian evacuation, protection deployment, prevention of attacks", terms: ["rescue operations", "civilian evacuation", "protection deployment", "prevention of attacks"] },
  { code: "STF-12", label: "Checkpoints and movement control", types: "Security checkpoints, road closures, curfews, movement restrictions", terms: ["security checkpoints", "road closures", "curfews", "movement restrictions"] },
  { code: "STF-13", label: "Public order operations", types: "Riot control, protest dispersal, crowd control, public-order intervention", operation: "Intimidation & Harassment", terms: ["riot control", "protest dispersal", "crowd control", "public-order intervention", "tear gas", "teargas", "water cannon", "dispersed", "forced eviction", "demolition", "gaz lacrymogène", "dispersé", "gás lacrimogéneo", "الغاز المسيل", "تفريق", "mabomu ya machozi", "walitawanya"] },
  { code: "STF-14", label: "Border operations", types: "Border patrol, interception, border clashes, illegal crossing enforcement", terms: ["border patrol", "interception", "border clashes", "illegal crossing enforcement"] },
  { code: "STF-15", label: "Detention facility incidents", types: "Prison violence, prison escape, detainee abuse, prison riot", terms: ["prison violence", "prison escape", "detainee abuse", "prison riot"] },
  { code: "STF-16", label: "Humanitarian security", types: "Security escort, protection of aid convoys, humanitarian access restrictions", terms: ["security escort", "protection of aid convoys", "humanitarian access restrictions"] },
  { code: "STF-17", label: "Security-force misconduct", types: "Corruption, extortion, unlawful searches, unlawful detention, abuse of authority", terms: ["corruption", "extortion", "unlawful searches", "unlawful detention", "abuse of authority"] },
  { code: "STF-18", label: "Attacks against state personnel", types: "Attack on police, attack on military personnel, attack on intelligence personnel", terms: ["attack on police", "attack on military personnel", "attack on intelligence personnel"] },
  { code: "STF-19", label: "Internal security developments", types: "Mutiny, desertion, insubordination, factional dispute, internal armed confrontation", operation: "Intra- / Inter-Force Incident", terms: ["mutiny", "desertion", "insubordination", "factional dispute", "internal armed confrontation", "mutinous", "rival units", "friendly fire", "mutinerie", "mutins", "fogo amigo", "تمرد", "اشتباك بين", "defected", "defection", "deserted", "défection", "déserteurs", "انشقاق", "انشق"] },
  { code: "STF-20", label: "Security-sector developments", types: "Deployment, withdrawal, reinforcement, restructuring, leadership changes", terms: ["deployment", "withdrawal", "reinforcement", "restructuring", "leadership changes"] },
  { code: "STF-21", label: "Official announcements", types: "Security alerts, operation announcements, threat declarations, public statements", terms: ["security alerts", "operation announcements", "threat declarations", "public statements"] },
  { code: "STF-22", label: "Peace and security operations", types: "Ceasefire enforcement, peacekeeping support, disarmament and demobilisation", terms: ["ceasefire enforcement", "peacekeeping support", "disarmament and demobilisation"] },
  { code: "CRM-01", label: "Homicide", types: "Murder, manslaughter, attempted murder, suspicious death, unlawful killing", operation: "Homicide", terms: ["murder", "manslaughter", "attempted murder", "suspicious death", "unlawful killing", "murdered", "homicide", "killed", "body found", "bodies found", "femicide", "ritual killing", "meurtre", "assassiné", "corps sans vie", "homicídio", "assassinato", "asesinato", "جريمة قتل", "جثة", "mauaji", "aliuawa", "mwili"] },
  { code: "CRM-02", label: "Assault and physical violence", types: "Assault, aggravated assault, battery, beating, stabbing, physical attack", operation: "Assault / GBH", terms: ["assault", "aggravated assault", "battery", "beating", "stabbing", "physical attack", "assaulted", "stabbed", "beaten", "hacked", "machete attack", "acid attack", "poignardé", "coups et blessures", "agressé à la machette", "esfaqueado", "agredido", "طعن", "اعتداء", "ضرب", "kudungwa kisu", "alikatwa mapanga", "kupigwa", "shooting", "shot dead", "gunned down", "gunfire", "shot and wounded", "tué par balle", "abattu", "baleado", "tiroteo", "إطلاق نار", "قتل بالرصاص", "kupigwa risasi", "alipigwa risasi", "mob justice", "jungle justice", "lynch", "set ablaze by", "justice populaire", "lynchage", "linchamento", "سحل", "haki ya umati", "kuchomwa moto"] },
  { code: "CRM-03", label: "Robbery", types: "Armed robbery, street robbery, business robbery, residential robbery, vehicle robbery", operation: "Robbery – Firearm", terms: ["armed robbery", "street robbery", "business robbery", "residential robbery", "vehicle robbery", "armed robbers", "held up", "at gunpoint", "hold-up", "braquage", "braqueurs", "vol à main armée", "assalto à mão armada", "سطو مسلح", "wizi wa kutumia silaha", "majambazi", "mugg", "mugger", "snatch", "robbed", "robbery", "agression", "agressé", "vol avec violence", "assalto", "roubo", "atraco", "سرقة بالإكراه", "سلب", "unyang'anyi", "kuporwa", "panya road", "panya roads", "vibaka"] },
  { code: "CRM-04", label: "Theft", types: "Petty theft, pickpocketing, shoplifting, livestock theft, vehicle theft, bicycle theft", operation: "Theft & Burglary", terms: ["petty theft", "pickpocketing", "shoplifting", "livestock theft", "vehicle theft", "bicycle theft", "theft", "stolen", "stole", "stealing", "pickpocket", "cattle rustl", "cable theft", "vol de", "volé", "voleurs", "vol de bétail", "furto", "roubado", "robo de", "سرقة", "سرقات", "wizi", "wezi", "aliiba", "waliiba", "looted", "looting", "looters", "pillage", "pillards", "pillé", "pilhagem", "saqueo", "نهب", "uporaji", "waliporwa"] },
  { code: "CRM-05", label: "Burglary and housebreaking", types: "Residential burglary, commercial burglary, forced entry, break-in", operation: "Theft & Burglary", terms: ["residential burglary", "commercial burglary", "forced entry", "break-in", "burglar", "broke into", "housebreak", "cambriolage", "cambriolé", "effraction", "arrombamento", "assaltaram a casa", "سطو على منزل", "اقتحام منزل", "uvunjaji", "walivunja nyumba"] },
  { code: "CRM-06", label: "Property damage", types: "Vandalism, arson, deliberate destruction of property, criminal damage", terms: ["vandalism", "arson", "deliberate destruction of property", "criminal damage"] },
  { code: "CRM-07", label: "Kidnapping and abduction", types: "Kidnapping for ransom, criminal abduction, hostage-taking, unlawful confinement", operation: "Kidnapping", terms: ["kidnapping for ransom", "criminal abduction", "hostage-taking", "unlawful confinement", "kidnap", "abduct", "ransom", "enlèvement", "enlevé", "rançon", "rapto", "sequestro", "secuestro", "اختطاف", "فدية", "utekaji", "atekwa", "walitekwa"] },
  { code: "CRM-08", label: "Sexual offences", types: "Rape, sexual assault, sexual exploitation, indecent assault, sexual harassment where criminalised", operation: "Sexual & Gender-Based Violence", terms: ["rape", "sexual assault", "sexual exploitation", "indecent assault", "sexual harassment", "raped", "defile", "viol", "violée", "violação", "violación", "اغتصاب", "ubakaji", "kubakwa", "unajisi"] },
  { code: "CRM-09", label: "Domestic and family violence", types: "Domestic assault, intimate partner violence, family-related violence, child abuse", terms: ["domestic assault", "intimate partner violence", "family-related violence", "child abuse"] },
  { code: "CRM-10", label: "Human trafficking", types: "Trafficking for sexual exploitation, forced labour, child trafficking, trafficking networks", terms: ["trafficking for sexual exploitation", "forced labour", "child trafficking", "trafficking networks"] },
  { code: "CRM-11", label: "Drug-related crime", types: "Drug trafficking, drug distribution, possession, production, drug-related violence", terms: ["drug trafficking", "drug distribution", "possession", "production", "drug-related violence"] },
  { code: "CRM-12", label: "Weapons-related crime", types: "Illegal possession, illegal trafficking, unlawful firearm discharge, weapons smuggling", terms: ["illegal possession", "illegal trafficking", "unlawful firearm discharge", "weapons smuggling"] },
  { code: "CRM-13", label: "Organised crime", types: "Criminal gang activity, organised theft, criminal networks, racketeering", operation: "Gang & Cult Violence", terms: ["criminal gang activity", "organised theft", "criminal networks", "racketeering", "gang", "cult clash", "cultist", "kuluna", "gangs", "gangue", "pandilla", "عصابة", "عصابات", "magenge", "genge"] },
  { code: "CRM-14", label: "Extortion and blackmail", types: "Extortion, protection rackets, blackmail, coercive payments", operation: "Intimidation & Extortion", terms: ["extortion", "protection rackets", "blackmail", "coercive payments", "protection racket", "racket", "extorsion", "extorsão", "ابتزاز", "unyang'anyi", "vitisho"] },
  { code: "CRM-15", label: "Fraud and financial crime", types: "Financial fraud, forgery, embezzlement, scams, identity theft", operation: "Fraud & Cybercrime", terms: ["financial fraud", "forgery", "embezzlement", "scams", "identity theft", "fraud", "scam", "counterfeit", "cybercrime", "escroquerie", "arnaque", "cybercriminalité", "fraude", "احتيال", "ulaghai", "utapeli"] },
  { code: "CRM-16", label: "Cybercrime", types: "Hacking, cyber fraud, online extortion, identity theft, digital financial crime", terms: ["hacking", "cyber fraud", "online extortion", "identity theft", "digital financial crime"] },
  { code: "CRM-17", label: "Human smuggling", types: "Migrant smuggling, illegal border facilitation, trafficking-related facilitation", terms: ["migrant smuggling", "illegal border facilitation", "trafficking-related facilitation"] },
  { code: "CRM-18", label: "Illegal trade and smuggling", types: "Fuel smuggling, mineral smuggling, goods smuggling, contraband trade", operation: "Trafficking & Smuggling", terms: ["fuel smuggling", "mineral smuggling", "goods smuggling", "contraband trade", "trafficking", "smuggl", "drug seizure", "poach", "illegal mining", "galamsey", "trafic", "contrebande", "orpaillage", "tráfico", "contrabando", "تهريب", "اتجار", "ulanguzi", "ujangili", "dawa za kulevya"] },
  { code: "CRM-19", label: "Wildlife and environmental crime", types: "Poaching, illegal logging, wildlife trafficking, illegal fishing, environmental offences", terms: ["poaching", "illegal logging", "wildlife trafficking", "illegal fishing", "environmental offences"] },
  { code: "CRM-20", label: "Corruption", types: "Bribery, abuse of office, corruption, procurement fraud, illicit enrichment", terms: ["bribery", "abuse of office", "corruption", "procurement fraud", "illicit enrichment"] },
  { code: "CRM-21", label: "Public disorder and nuisance crime", types: "Vandalism, criminal intimidation, unlawful public disturbances", terms: ["vandalism", "criminal intimidation", "unlawful public disturbances"] },
  { code: "CRM-22", label: "Arson", types: "Deliberate house burning, commercial arson, vehicle arson, infrastructure arson", operation: "Arson & Vandalism", terms: ["deliberate house burning", "commercial arson", "vehicle arson", "infrastructure arson", "arson", "torched", "set on fire", "vandal", "incendie criminel", "vandalisme", "fogo posto", "حريق متعمد", "uchomaji", "walichoma moto"] },
  { code: "CRM-23", label: "Robbery and attacks on transport", types: "Bus robbery, truck hijacking, vehicle hijacking, cargo theft", operation: "Armed Banditry", terms: ["bus robbery", "truck hijacking", "vehicle hijacking", "cargo theft", "bandit", "highway robbery", "highway robbers", "carjack", "coupeurs de route", "bandits armés", "banditisme", "zaraguina", "قطاع الطرق", "nyang'anyi wa barabarani", "pirate", "piracy", "boarded", "hijacked vessel", "piraterie", "pirates", "pirataria", "قرصنة", "uharamia"] },
  { code: "CRM-24", label: "Criminal intimidation", types: "Threats, stalking, harassment, coercion, unlawful intimidation", terms: ["threats", "stalking", "harassment", "coercion", "unlawful intimidation"] },
  { code: "CRM-25", label: "Prison and custodial crime", types: "Prison assault, contraband smuggling, inmate-on-inmate violence", terms: ["prison assault", "contraband smuggling", "inmate-on-inmate violence"] },
  { code: "CRM-26", label: "Financial and resource crimes", types: "Illegal mining, illegal resource extraction, mineral fraud, illegal taxation by criminal networks", terms: ["illegal mining", "illegal resource extraction", "mineral fraud", "illegal taxation by criminal networks"] },
  { code: "CRM-27", label: "Child-related crime", types: "Child abduction, child exploitation, child labour offences, child trafficking", terms: ["child abduction", "child exploitation", "child labour offences", "child trafficking"] },
  { code: "CRM-28", label: "Other criminal incidents", types: "Criminal incidents that do not fit the existing categories", terms: [] },
  { code: "ICV-01", label: "Intercommunal clashes", types: "Clashes between ethnic communities, tribal clashes, clan clashes, communal fighting", terms: ["clashes between ethnic communities", "tribal clashes", "clan clashes", "communal fighting"] },
  { code: "ICV-02", label: "Farmer-herder conflict", types: "Farmer-herder clashes, livestock-related confrontations, crop destruction disputes", terms: ["farmer-herder clashes", "livestock-related confrontations", "crop destruction disputes"] },
  { code: "ICV-03", label: "Cattle and livestock conflict", types: "Cattle raiding, livestock theft, retaliatory cattle raids, livestock-related killings", terms: ["cattle raiding", "livestock theft", "retaliatory cattle raids", "livestock-related killings"] },
  { code: "ICV-04", label: "Land disputes", types: "Land ownership disputes, land occupation disputes, boundary disputes, communal land conflicts", terms: ["land ownership disputes", "land occupation disputes", "boundary disputes", "communal land conflicts"] },
  { code: "ICV-05", label: "Water and resource disputes", types: "Water-point clashes, grazing disputes, access to natural resources, resource competition", terms: ["water-point clashes", "grazing disputes", "access to natural resources", "resource competition"] },
  { code: "ICV-06", label: "Community militia activity", types: "Community militia attacks, militia mobilisation, self-defence group clashes", terms: ["community militia attacks", "militia mobilisation", "self-defence group clashes"] },
  { code: "ICV-07", label: "Communal armed attacks", types: "Attacks on villages, raids on settlements, armed incursions into communities", terms: ["attacks on villages", "raids on settlements", "armed incursions into communities"] },
  { code: "ICV-08", label: "Retaliatory violence", types: "Revenge attacks, retaliatory killings, reprisal raids, cycles of communal violence", terms: ["revenge attacks", "retaliatory killings", "reprisal raids", "cycles of communal violence"] },
  { code: "ICV-09", label: "Ethnic and clan-based killings", types: "Targeted killings, mass killings, selective violence based on group identity", terms: ["targeted killings", "mass killings", "selective violence based on group identity"] },
  { code: "ICV-10", label: "Communal displacement", types: "Forced displacement, population flight, evacuation resulting from communal violence", terms: ["forced displacement", "population flight", "evacuation resulting from communal violence"] },
  { code: "ICV-11", label: "Destruction of property", types: "Burning of houses, destruction of crops, destruction of livestock shelters, property destruction", terms: ["burning of houses", "destruction of crops", "destruction of livestock shelters", "property destruction"] },
  { code: "ICV-12", label: "Communal intimidation", types: "Threats against communities, intimidation, collective punishment, coercion", terms: ["threats against communities", "intimidation", "collective punishment", "coercion"] },
  { code: "ICV-13", label: "Traditional authority disputes", types: "Clashes over traditional leadership, succession disputes, disputes involving customary authorities", terms: ["clashes over traditional leadership", "succession disputes", "disputes involving customary authorities"] },
  { code: "ICV-14", label: "Religious and communal clashes", types: "Clashes involving religious communities where communal identity is central", terms: ["clashes involving religious communities"] },
  { code: "ICV-15", label: "Cross-community abductions", types: "Abductions, kidnappings and hostage-taking linked to communal disputes", terms: ["abductions", "kidnappings and hostage-taking linked to communal disputes"] },
  { code: "ICV-16", label: "Sexual violence in communal conflict", types: "Rape, sexual assault, gender-based violence connected to communal conflict", terms: ["rape", "sexual assault", "gender-based violence connected to communal conflict"] },
  { code: "ICV-17", label: "Community mobilisation", types: "Armed mobilisation, community self-defence mobilisation, retaliatory mobilisation", terms: ["armed mobilisation", "community self-defence mobilisation", "retaliatory mobilisation"] },
  { code: "ICV-18", label: "Peace and reconciliation", types: "Community peace agreements, mediation, reconciliation, local ceasefires", terms: ["community peace agreements", "mediation", "reconciliation", "local ceasefires"] },
  { code: "ICV-19", label: "Communal threats and incitement", types: "Threats against communities, calls for collective violence, identity-based intimidation", terms: ["threats against communities", "calls for collective violence", "identity-based intimidation"] },
  { code: "ICV-20", label: "Other communal disputes", types: "Communal tensions and disputes not captured elsewhere", terms: [] },
  { code: "POL-01", label: "Political clashes", types: "Clashes between rival political parties, rival political supporters, political factions", terms: ["clashes between rival political parties", "rival political supporters", "political factions"] },
  { code: "POL-02", label: "Violence during political meetings", types: "Attacks during rallies, campaign meetings, party meetings, political conventions", terms: ["attacks during rallies", "campaign meetings", "party meetings", "political conventions"] },
  { code: "POL-03", label: "Electoral violence", types: "Election-related killings, attacks on candidates, voter intimidation, election violence", terms: ["election-related killings", "attacks on candidates", "voter intimidation", "election violence"] },
  { code: "POL-04", label: "Attacks on political figures", types: "Assassination, attempted assassination, physical assault, kidnapping of politicians", terms: ["assassination", "attempted assassination", "physical assault", "kidnapping of politicians"] },
  { code: "POL-05", label: "Attacks on political supporters", types: "Attacks on party members, supporters, campaign workers and political organisers", terms: ["attacks on party members", "supporters", "campaign workers and political organisers"] },
  { code: "POL-06", label: "Political intimidation", types: "Threats against political opponents, intimidation of voters, coercion of political supporters", terms: ["threats against political opponents", "intimidation of voters", "coercion of political supporters"] },
  { code: "POL-07", label: "Political incitement", types: "Calls for violence, incitement against political opponents, incitement against communities, incitement against ethnic or religious groups", terms: ["calls for violence", "incitement against political opponents", "incitement against communities", "incitement against ethnic or religious groups"] },
  { code: "POL-08", label: "Politically motivated killings", types: "Murder of politicians, political activists, party members and political opponents", terms: ["murder of politicians", "political activists", "party members and political opponents"] },
  { code: "POL-09", label: "Political abductions", types: "Kidnapping of political figures, abduction of activists, detention for political coercion", terms: ["kidnapping of political figures", "abduction of activists", "detention for political coercion"] },
  { code: "POL-10", label: "Suppression of political activity", types: "Disruption of political meetings, unlawful restriction of campaigning, intimidation of opposition", terms: ["disruption of political meetings", "unlawful restriction of campaigning", "intimidation of opposition"] },
  { code: "POL-11", label: "Political demonstrations", types: "Violent protests, clashes during demonstrations, attacks on protesters, protest-related violence", terms: ["violent protests", "clashes during demonstrations", "attacks on protesters", "protest-related violence"] },
  { code: "POL-12", label: "Riots and political unrest", types: "Political riots, political mob violence, destruction during political unrest", terms: ["political riots", "political mob violence", "destruction during political unrest"] },
  { code: "POL-13", label: "Attacks on political institutions", types: "Attacks on party offices, parliament, electoral offices, campaign offices", terms: ["attacks on party offices", "parliament", "electoral offices", "campaign offices"] },
  { code: "POL-14", label: "Attacks on media and journalists", types: "Politically motivated attacks on journalists, media intimidation, threats against reporters", terms: ["politically motivated attacks on journalists", "media intimidation", "threats against reporters"] },
  { code: "POL-15", label: "Political property destruction", types: "Burning of party offices, destruction of campaign materials, vandalism of political facilities", terms: ["burning of party offices", "destruction of campaign materials", "vandalism of political facilities"] },
  { code: "POL-16", label: "Political mobilisation and militia activity", types: "Party-linked militia mobilisation, politically affiliated goon activity, organised intimidation", terms: ["party-linked militia mobilisation", "politically affiliated goon activity", "organised intimidation"] },
  { code: "POL-17", label: "Politically motivated arson", types: "Burning of homes, offices or businesses due to political affiliation", terms: ["burning of homes", "offices or businesses due to political affiliation"] },
  { code: "POL-18", label: "Political repression", types: "Crackdowns on opposition, politically motivated arrests, suppression of political dissent", terms: ["crackdowns on opposition", "politically motivated arrests", "suppression of political dissent"] },
  { code: "POL-19", label: "Government-opposition confrontations", types: "Clashes between government supporters and opposition groups, confrontations involving political movements", terms: ["clashes between government supporters and opposition groups", "confrontations involving political movements"] },
  { code: "POL-20", label: "Political communal incitement", types: "Calls to attack ethnic, religious or regional communities for political purposes", terms: ["calls to attack ethnic", "religious or regional communities for political purposes"] },
  { code: "POL-21", label: "Political threats and ultimatums", types: "Public threats, threats of violent action, threats against electoral processes", terms: ["public threats", "threats of violent action", "threats against electoral processes"] },
  { code: "POL-22", label: "Political assassinations and plots", types: "Reported assassination plots, attempted attacks and politically motivated conspiracies", terms: ["reported assassination plots", "attempted attacks and politically motivated conspiracies"] },
  { code: "POL-23", label: "Political instability", types: "Coup attempts, unconstitutional seizures of power, mutinies linked to political struggles", terms: ["coup attempts", "unconstitutional seizures of power", "mutinies linked to political struggles"] },
  { code: "POL-24", label: "Political violence against civil society", types: "Attacks against human rights defenders, civil society leaders and activists", terms: ["attacks against human rights defenders", "civil society leaders and activists"] },
  { code: "POL-25", label: "Political violence against public officials", types: "Attacks against election officials, local administrators and public representatives", terms: ["attacks against election officials", "local administrators and public representatives"] },
  { code: "POL-26", label: "Political violence against communities", types: "Collective attacks, forced displacement and collective punishment motivated by political affiliation", terms: ["collective attacks", "forced displacement and collective punishment motivated by political affiliation"] },
  { code: "POL-27", label: "Political threats through media", types: "Publicly communicated threats and incitement through speeches, publications or online platforms", terms: ["publicly communicated threats and incitement through speeches", "publications or online platforms"] },
  { code: "POL-28", label: "Political peace and de-escalation", types: "Political ceasefires, mediation, reconciliation, agreements to stop political violence", terms: ["political ceasefires", "mediation", "reconciliation", "agreements to stop political violence"] },
  { code: "PRO-01", label: "Peaceful demonstrations", types: "Peaceful public demonstrations, marches, rallies and assemblies", terms: ["peaceful public demonstrations", "marches", "rallies and assemblies", "peaceful protest", "march", "rally", "demonstration", "manifestation pacifique", "marche", "maandamano ya amani", "مسيرة"] },
  { code: "PRO-02", label: "Violent demonstrations", types: "Demonstrations involving physical violence, assaults or fighting", terms: ["demonstrations involving physical violence", "assaults or fighting", "violent protest", "violent demonstration", "protesters clashed", "manifestation violente", "maandamano ya vurugu"] },
  { code: "PRO-03", label: "Riots and mob unrest", types: "Rioting, mob violence, crowd attacks and widespread disorder arising from non-political grievances", terms: ["rioting", "mob violence", "crowd attacks and widespread disorder arising from non-political grievances", "riot", "rioters", "émeute", "émeutes", "ghasia", "شغب"] },
  { code: "PRO-04", label: "Labour and workers' protests", types: "Worker demonstrations, wage disputes, workplace grievances", terms: ["worker demonstrations", "wage disputes", "workplace grievances", "workers protest", "unpaid wages", "salary arrears", "union", "syndicat", "arriérés de salaire", "wafanyakazi", "mishahara"] },
  { code: "PRO-05", label: "Strike-related demonstrations", types: "Public demonstrations associated with strikes, picketing and work stoppages", terms: ["public demonstrations associated with strikes", "picketing and work stoppages", "strike", "picket", "work stoppage", "grève", "greve", "huelga", "mgomo", "إضراب"] },
  { code: "PRO-06", label: "Student and education protests", types: "Student demonstrations, school and university protests, education-sector grievances", terms: ["student demonstrations", "school and university protests", "education-sector grievances", "students protest", "student protest", "university", "school fees", "étudiants", "élèves", "wanafunzi", "طلاب"] },
  { code: "PRO-07", label: "Economic and cost-of-living protests", types: "Demonstrations over prices, inflation, taxes, fuel costs and living conditions", terms: ["demonstrations over prices", "inflation", "taxes", "fuel costs and living conditions", "fuel prices", "cost of living", "price of bread", "vie chère", "prix du carburant", "gharama za maisha", "bei ya mafuta", "غلاء"] },
  { code: "PRO-08", label: "Public service protests", types: "Protests over electricity, water, healthcare, sanitation, transport and other public services", terms: ["protests over electricity", "water", "healthcare", "sanitation", "transport and other public services", "water shortage", "power cuts", "electricity", "blackout", "service delivery", "coupures d'électricité", "pénurie d'eau", "maji", "umeme", "انقطاع الكهرباء"] },
  { code: "PRO-09", label: "Community and local grievances", types: "Local disputes, community demands, land-use grievances and municipal complaints", terms: ["local disputes", "community demands", "land-use grievances and municipal complaints", "residents protest", "community protest", "land grievance", "riverains", "habitants", "wakazi"] },
  { code: "PRO-10", label: "Environmental protests", types: "Demonstrations against pollution, deforestation, mining and environmental damage", terms: ["demonstrations against pollution", "deforestation", "mining and environmental damage", "pollution", "mining protest", "oil spill", "environment", "uchafuzi"] },
  { code: "PRO-11", label: "Consumer and business protests", types: "Consumer boycotts, demonstrations against businesses, commercial grievances", terms: ["consumer boycotts", "demonstrations against businesses", "commercial grievances", "boycott", "traders protest", "market traders", "commerçants", "wafanyabiashara"] },
  { code: "PRO-12", label: "Religious or cultural demonstrations", types: "Non-political public gatherings over religious or cultural concerns", terms: ["non-political public gatherings over religious or cultural concerns", "religious procession", "faithful protest", "fidèles", "waumini"] },
  { code: "PRO-13", label: "Humanitarian and social issue protests", types: "Demonstrations concerning displacement, aid access, social conditions and humanitarian grievances", terms: ["demonstrations concerning displacement", "aid access", "social conditions and humanitarian grievances", "displaced protest", "idps protest", "refugees protest", "déplacés", "wakimbizi"] },
  { code: "PRO-14", label: "Sit-ins and occupations", types: "Sit-ins, building occupations, road occupations and encampments", terms: ["sit-ins", "building occupations", "road occupations and encampments", "sit-in", "occupation", "occupied", "encampment", "sit-in", "kukaa"] },
  { code: "PRO-15", label: "Road blockades and barricades", types: "Protest-related road closures, barricades and transport disruption", terms: ["protest-related road closures", "barricades and transport disruption", "roadblock", "barricade", "blocked the road", "burning tyres", "burning tires", "barricades", "routes bloquées", "pneus brûlés", "kufunga barabara"] },
  { code: "PRO-16", label: "Protest suppression and dispersal", types: "Police or security-force dispersal, tear gas, arrests and use of force against demonstrators", terms: ["police or security-force dispersal", "tear gas", "arrests and use of force against demonstrators", "teargas", "dispersed", "water cannon", "gaz lacrymogène", "dispersé", "mabomu ya machozi", "الغاز المسيل"] },
  { code: "PRO-17", label: "Arrests and detention of protesters", types: "Arrests, mass detention and detention-related incidents arising from protests", terms: ["arrests", "mass detention and detention-related incidents arising from protests", "protesters arrested", "demonstrators arrested", "manifestants arrêtés", "waandamanaji walikamatwa"] },
  { code: "PRO-18", label: "Injuries and fatalities during protests", types: "Deaths, injuries, stampedes and other casualties connected to demonstrations", terms: ["deaths", "injuries", "stampedes and other casualties connected to demonstrations", "protester killed", "protesters killed", "injured during protest", "stampede", "manifestant tué", "bousculade"] },
  { code: "PRO-19", label: "Attacks on protesters", types: "Assaults or attacks against demonstrators by counter-protesters, individuals or other groups", terms: ["assaults or attacks against demonstrators by counter-protesters", "individuals or other groups", "attacked protesters", "attack on protesters", "goons attacked", "manifestants attaqués"] },
  { code: "PRO-20", label: "Counter-demonstrations", types: "Counter-protests, rival non-party demonstrations and confrontations between opposing groups", terms: ["counter-protests", "rival non-party demonstrations and confrontations between opposing groups", "counter-protest", "counter-demonstration", "contre-manifestation"] },
  { code: "PRO-21", label: "Protest mobilisation and organisation", types: "Calls for demonstrations, mobilisation announcements, protest coordination", terms: ["calls for demonstrations", "mobilisation announcements", "protest coordination", "call for protest", "planned protest", "protest called", "appel à manifester", "ville morte", "sit-at-home", "stay-away"] },
  { code: "PRO-22", label: "Protest cancellations and restrictions", types: "Cancelled demonstrations, denied permits and restrictions on non-political assemblies", terms: ["cancelled demonstrations", "denied permits and restrictions on non-political assemblies", "protest banned", "permit denied", "protest cancelled", "manifestation interdite"] },
  { code: "PRO-23", label: "Protest negotiations and resolutions", types: "Negotiations, agreements, concessions and peaceful resolution of grievances", terms: ["negotiations", "agreements", "concessions and peaceful resolution of grievances", "negotiations with protesters", "demands met", "strike called off", "grève suspendue", "accord"] },
  { code: "PRO-24", label: "Other protest activity", types: "Other non-political demonstrations and collective protest events", terms: [] },
  { code: "HLT-01", label: "Viral disease outbreaks", types: "Ebola, Marburg, COVID-19, viral haemorrhagic fevers, other viral outbreaks", terms: ["ebola", "marburg", "covid-19", "viral haemorrhagic fevers"] },
  { code: "HLT-02", label: "Respiratory disease outbreaks", types: "Influenza, respiratory syncytial virus, severe respiratory infections, pneumonia outbreaks", terms: ["influenza", "respiratory syncytial virus", "severe respiratory infections", "pneumonia outbreaks"] },
  { code: "HLT-03", label: "Bacterial disease outbreaks", types: "Cholera, meningitis, typhoid, tuberculosis clusters, bacterial infections", terms: ["cholera", "meningitis", "typhoid", "tuberculosis clusters", "bacterial infections"] },
  { code: "HLT-04", label: "Parasitic disease outbreaks", types: "Malaria, sleeping sickness, leishmaniasis, parasitic infections", terms: ["malaria", "sleeping sickness", "leishmaniasis", "parasitic infections"] },
  { code: "HLT-05", label: "Waterborne diseases", types: "Cholera, dysentery, diarrhoeal disease outbreaks, contaminated water-related illnesses", terms: ["cholera", "dysentery", "diarrhoeal disease outbreaks", "contaminated water-related illnesses"] },
  { code: "HLT-06", label: "Foodborne disease outbreaks", types: "Food poisoning, contaminated food outbreaks, salmonella outbreaks", terms: ["food poisoning", "contaminated food outbreaks", "salmonella outbreaks"] },
  { code: "HLT-07", label: "Vaccine-preventable diseases", types: "Measles, polio, diphtheria, pertussis, yellow fever", terms: ["measles", "polio", "diphtheria", "pertussis", "yellow fever"] },
  { code: "HLT-08", label: "Zoonotic disease outbreaks", types: "Anthrax, rabies, avian influenza, animal-to-human disease transmission", terms: ["anthrax", "rabies", "avian influenza", "animal-to-human disease transmission"] },
  { code: "HLT-09", label: "Vector-borne diseases", types: "Malaria, dengue, yellow fever, other mosquito- and insect-borne diseases", terms: ["malaria", "dengue", "yellow fever"] },
  { code: "HLT-10", label: "Maternal and neonatal health emergencies", types: "Maternal mortality events, neonatal health emergencies, obstetric emergencies", terms: ["maternal mortality events", "neonatal health emergencies", "obstetric emergencies"] },
  { code: "HLT-11", label: "Healthcare facility incidents", types: "Hospital outbreaks, hospital closures, healthcare system disruptions", terms: ["hospital outbreaks", "hospital closures", "healthcare system disruptions"] },
  { code: "HLT-12", label: "Healthcare worker incidents", types: "Attacks on health workers, health worker infections, healthcare worker fatalities", terms: ["attacks on health workers", "health worker infections", "healthcare worker fatalities"] },
  { code: "HLT-13", label: "Health infrastructure damage", types: "Hospital destruction, clinic attacks, medical supply disruptions", terms: ["hospital destruction", "clinic attacks", "medical supply disruptions"] },
  { code: "HLT-14", label: "Mass casualty medical emergencies", types: "Mass poisoning, mass illness, unexplained illness clusters", terms: ["mass poisoning", "mass illness", "unexplained illness clusters"] },
  { code: "HLT-15", label: "Environmental health emergencies", types: "Toxic contamination, chemical exposure, water contamination, air pollution emergencies", terms: ["toxic contamination", "chemical exposure", "water contamination", "air pollution emergencies"] },
  { code: "HLT-16", label: "Pharmaceutical emergencies", types: "Medicine shortages, counterfeit medicines, contaminated medicines", terms: ["medicine shortages", "counterfeit medicines", "contaminated medicines"] },
  { code: "HLT-17", label: "Public health emergencies", types: "Declared public health emergency, epidemic declaration, quarantine measures", terms: ["declared public health emergency", "epidemic declaration", "quarantine measures"] },
  { code: "HLT-18", label: "Disease surveillance alerts", types: "Suspected outbreak, confirmed outbreak, rising disease cases, unusual mortality", terms: ["suspected outbreak", "confirmed outbreak", "rising disease cases", "unusual mortality"] },
  { code: "HLT-19", label: "Nutritional emergencies", types: "Severe acute malnutrition, widespread malnutrition, nutritional crisis", terms: ["severe acute malnutrition", "widespread malnutrition", "nutritional crisis"] },
  { code: "HLT-20", label: "Other health emergencies", types: "Other major health incidents not covered above", terms: [] },
  { code: "ACC-01", label: "Road traffic accidents", types: "Vehicle collision, car crash, motorcycle accident, bus crash, truck accident", terms: ["vehicle collision", "car crash", "motorcycle accident", "bus crash", "truck accident"] },
  { code: "ACC-02", label: "Pedestrian accidents", types: "Pedestrian struck by vehicle, pedestrian collision, road crossing accident", terms: ["pedestrian struck by vehicle", "pedestrian collision", "road crossing accident"] },
  { code: "ACC-03", label: "Public transport accidents", types: "Bus accident, taxi accident, minibus accident, public transport collision", terms: ["bus accident", "taxi accident", "minibus accident", "public transport collision"] },
  { code: "ACC-04", label: "Heavy vehicle accidents", types: "Truck crash, fuel tanker accident, cargo vehicle accident", terms: ["truck crash", "fuel tanker accident", "cargo vehicle accident"] },
  { code: "ACC-05", label: "Aviation accidents", types: "Aircraft crash, helicopter crash, emergency landing, aviation accident", terms: ["aircraft crash", "helicopter crash", "emergency landing", "aviation accident"] },
  { code: "ACC-06", label: "Maritime and water transport accidents", types: "Boat capsizing, ship collision, ferry accident, drowning following vessel accident", terms: ["boat capsizing", "ship collision", "ferry accident", "drowning following vessel accident"] },
  { code: "ACC-07", label: "Railway accidents", types: "Train collision, derailment, railway crossing accident", terms: ["train collision", "derailment", "railway crossing accident"] },
  { code: "ACC-08", label: "Industrial accidents", types: "Factory accident, machinery accident, industrial explosion, workplace accident", terms: ["factory accident", "machinery accident", "industrial explosion", "workplace accident"] },
  { code: "ACC-09", label: "Mining accidents", types: "Mine collapse, mining shaft accident, quarry accident, mining equipment accident", terms: ["mine collapse", "mining shaft accident", "quarry accident", "mining equipment accident"] },
  { code: "ACC-10", label: "Construction accidents", types: "Building collapse during construction, scaffolding collapse, crane accident", terms: ["building collapse during construction", "scaffolding collapse", "crane accident"] },
  { code: "ACC-11", label: "Structural failures", types: "Building collapse, bridge collapse, roof collapse, dam failure", terms: ["building collapse", "bridge collapse", "roof collapse", "dam failure"] },
  { code: "ACC-12", label: "Fires", types: "Residential fire, commercial fire, industrial fire, market fire, forest fire where accidental", terms: ["residential fire", "commercial fire", "industrial fire", "market fire", "forest fire"] },
  { code: "ACC-13", label: "Explosions", types: "Gas explosion, industrial explosion, fuel explosion, accidental blast", terms: ["gas explosion", "industrial explosion", "fuel explosion", "accidental blast"] },
  { code: "ACC-14", label: "Electrical accidents", types: "Electrocution, electrical fire, power-line accidents, transformer explosions", terms: ["electrocution", "electrical fire", "power-line accidents", "transformer explosions"] },
  { code: "ACC-15", label: "Drowning accidents", types: "Accidental drowning, swimming accident, river drowning", terms: ["accidental drowning", "swimming accident", "river drowning"] },
  { code: "ACC-16", label: "Poisoning accidents", types: "Accidental poisoning, chemical exposure, carbon monoxide poisoning", terms: ["accidental poisoning", "chemical exposure", "carbon monoxide poisoning"] },
  { code: "ACC-17", label: "Workplace accidents", types: "Occupational injury, machinery injury, falls, fatal workplace accidents", terms: ["occupational injury", "machinery injury", "falls", "fatal workplace accidents"] },
  { code: "ACC-18", label: "Domestic accidents", types: "Household fires, domestic falls, accidental injuries", terms: ["household fires", "domestic falls", "accidental injuries"] },
  { code: "ACC-19", label: "Recreational accidents", types: "Sports injuries, outdoor activity accidents, amusement accidents", terms: ["sports injuries", "outdoor activity accidents", "amusement accidents"] },
  { code: "ACC-20", label: "Animal-related accidents", types: "Animal attacks, livestock-related accidents, wildlife encounters causing injury", terms: ["animal attacks", "livestock-related accidents", "wildlife encounters causing injury"] },
  { code: "ACC-21", label: "Explosive ordnance accidents", types: "Accidental detonation of unexploded ordnance, accidental mine explosion", terms: ["accidental detonation of unexploded ordnance", "accidental mine explosion"] },
  { code: "ACC-22", label: "Public infrastructure accidents", types: "Road infrastructure failures, public utility accidents, transport infrastructure failures", terms: ["road infrastructure failures", "public utility accidents", "transport infrastructure failures"] },
  { code: "ACC-23", label: "Other accidental incidents", types: "Unintentional incidents not classified elsewhere", terms: [] },
  { code: "NAT-01", label: "Flooding", types: "Flash floods, river flooding, urban flooding, coastal flooding, widespread inundation", terms: ["flash floods", "river flooding", "urban flooding", "coastal flooding", "widespread inundation"] },
  { code: "NAT-02", label: "Heavy rainfall", types: "Extreme rainfall, prolonged rainfall, exceptional precipitation", terms: ["extreme rainfall", "prolonged rainfall", "exceptional precipitation"] },
  { code: "NAT-03", label: "Storms", types: "Severe storms, thunderstorms, tropical storms, windstorms", terms: ["severe storms", "thunderstorms", "tropical storms", "windstorms"] },
  { code: "NAT-04", label: "Cyclones", types: "Tropical cyclones, hurricanes, typhoons", terms: ["tropical cyclones", "hurricanes", "typhoons"] },
  { code: "NAT-05", label: "Extreme heat", types: "Heatwaves, extreme temperatures, prolonged heat events", terms: ["heatwaves", "extreme temperatures", "prolonged heat events"] },
  { code: "NAT-06", label: "Extreme cold", types: "Cold waves, freezing conditions, extreme cold events", terms: ["cold waves", "freezing conditions", "extreme cold events"] },
  { code: "NAT-07", label: "Drought", types: "Meteorological drought, agricultural drought, hydrological drought", terms: ["meteorological drought", "agricultural drought", "hydrological drought"] },
  { code: "NAT-08", label: "Landslides", types: "Landslides, mudslides, slope failures, debris flows", terms: ["landslides", "mudslides", "slope failures", "debris flows"] },
  { code: "NAT-09", label: "Geological events", types: "Earthquakes, volcanic eruptions, ground subsidence", terms: ["earthquakes", "volcanic eruptions", "ground subsidence"] },
  { code: "NAT-10", label: "Tsunamis", types: "Tsunami warnings and tsunami events", terms: ["tsunami warnings and tsunami events"] },
  { code: "NAT-11", label: "Wildfires", types: "Natural wildfires, uncontrolled vegetation fires", terms: ["natural wildfires", "uncontrolled vegetation fires"] },
  { code: "NAT-12", label: "Dust and sandstorms", types: "Dust storms, sandstorms, severe dust events", terms: ["dust storms", "sandstorms", "severe dust events"] },
  { code: "NAT-13", label: "Water scarcity", types: "Severe water shortages, drying water sources, hydrological stress", terms: ["severe water shortages", "drying water sources", "hydrological stress"] },
  { code: "NAT-14", label: "Environmental degradation", types: "Severe erosion, desertification, land degradation", terms: ["severe erosion", "desertification", "land degradation"] },
  { code: "NAT-15", label: "Agricultural and ecological hazards", types: "Crop destruction caused by natural hazards, pest outbreaks, locust invasions", terms: ["crop destruction caused by natural hazards", "pest outbreaks", "locust invasions"] },
  { code: "NAT-16", label: "Biological natural hazards", types: "Natural animal disease epidemics, major pest infestations affecting communities", terms: ["natural animal disease epidemics", "major pest infestations affecting communities"] },
  { code: "NAT-17", label: "Other natural hazards", types: "Other major naturally occurring environmental hazards", terms: [] },
];

/** Swahili words for the subcategories (12 Dec 2026), added to their terms: Tanzania, Kenya and the region's Swahili press. */
const SWAHILI: Record<string, string[]> = {
  "NSAG-01": ["walivamia", "uvamizi", "shambulio", "walishambulia", "kuvizia", "msafara ulishambuliwa", "kambi ya jeshi ilishambuliwa"],
  "NSAG-02": ["mapigano", "mapigano makali", "walipambana na askari", "makabiliano"],
  "NSAG-03": ["walifyatua risasi", "ufyatuaji wa risasi", "milio ya risasi"],
  "NSAG-04": ["bomu", "mlipuko wa bomu", "bomu la kutegwa", "vilipuzi", "kilipuzi", "kujitoa muhanga"],
  "NSAG-05": ["makombora", "kombora", "kurusha makombora"],
  "NSAG-06": ["droni", "ndege isiyo na rubani", "ndege zisizo na rubani", "shambulio la anga"],
  "NSAG-07": ["waliwaua raia", "mauaji ya raia", "mauaji ya halaiki", "walichinja"],
  "NSAG-08": ["walitekwa na wanamgambo", "utekaji nyara", "mateka"],
  "NSAG-12": ["walichoma nyumba", "walichoma kijiji", "kuchoma vijiji"],
  "NSAG-13": ["uporaji", "walipora"],
  "NSAG-14": ["waliuteka mji", "walidhibiti", "kuteka mji", "walijiondoa"],
  "NSAG-16": ["vitisho", "walitishia", "kutoza kodi haramu"],
  "STF-01": ["operesheni ya kijeshi", "operesheni maalumu", "jeshi lilianzisha operesheni"],
  "STF-03": ["mapigano kati ya jeshi", "askari walipambana"],
  "STF-04": ["polisi walifyatua risasi", "askari walifyatua risasi", "risasi za moto"],
  "STF-06": ["shambulio la droni la jeshi", "ndege za kivita"],
  "STF-07": ["walikamatwa", "wamekamatwa", "amekamatwa", "wanashikiliwa na polisi", "anashikiliwa", "ametiwa mbaroni", "wametiwa mbaroni", "walishikiliwa"],
  "STF-08": ["msako", "msako mkali", "upekuzi", "walikamata silaha", "walikamata dawa za kulevya", "mali ya wizi ilikamatwa"],
  "STF-09": ["kupigwa na polisi", "walipigwa na askari", "matumizi ya nguvu"],
  "STF-10": ["alifariki mikononi mwa polisi", "alifia mahabusu", "kuteswa", "mateso", "kupotea", "watu wasiojulikana", "wanaodaiwa kuwa polisi"],
  "STF-12": ["amri ya kutotoka nje", "vizuizi vya barabarani", "kizuizi"],
  "STF-13": ["mabomu ya machozi", "walitawanya waandamanaji", "kutuliza ghasia", "ffu$"],
  "STF-14": ["doria mpakani", "wahamiaji haramu walikamatwa"],
  "STF-15": ["walitoroka gerezani", "mahabusu walitoroka", "gereza"],
  "STF-17": ["rushwa ya polisi", "askari aliomba rushwa", "unyanyasaji wa polisi"],
  "STF-18": ["askari aliuawa", "polisi aliuawa", "kituo cha polisi kilishambuliwa"],
  "CRM-01": ["mauaji", "aliuawa", "waliuawa", "ameuawa", "kuuawa kikatili", "mwili ulikutwa", "mwili umeokotwa", "alichinjwa", "mauaji ya vikongwe"],
  "CRM-02": ["kukatwa mapanga", "alikatwa mapanga", "kudungwa kisu", "alichomwa kisu", "alipigwa risasi", "kupigwa", "alishambuliwa", "haki ya umati", "kujichukulia sheria mkononi"],
  "CRM-03": ["ujambazi", "majambazi", "uporaji", "waliporwa", "kuporwa", "alivamiwa", "panya road", "vibaka", "unyang'anyi", "kunyang'anywa"],
  "CRM-04": ["wizi", "wezi", "kuibiwa", "aliiba", "waliiba", "wizi wa mifugo", "wizi wa pikipiki", "wizi wa magari", "wizi wa mafuta"],
  "CRM-05": ["uvunjaji", "walivunja duka", "kuvunja nyumba", "kuvunja stoo", "walivunja"],
  "CRM-06": ["uharibifu wa mali", "kuharibu mali"],
  "CRM-07": ["utekaji", "kutekwa", "alitekwa", "atekwa", "watekaji", "fidia"],
  "CRM-08": ["ubakaji", "kubakwa", "alibakwa", "ulawiti", "kulawitiwa", "ukatili wa kijinsia"],
  "CRM-09": ["ukatili wa majumbani", "ukatili dhidi ya watoto", "mume alimuua mke", "mke alimuua mume", "ugomvi wa kifamilia"],
  "CRM-10": ["usafirishaji haramu wa binadamu", "biashara ya binadamu"],
  "CRM-11": ["dawa za kulevya", "mihadarati", "heroine", "bangi", "cocaine"],
  "CRM-12": ["silaha haramu", "bunduki", "risasi haramu"],
  "CRM-13": ["genge la wahalifu", "genge", "magenge", "wahalifu"],
  "CRM-14": ["kutishiwa", "vitisho"],
  "CRM-15": ["utapeli", "matapeli", "ulaghai"],
  "CRM-16": ["wizi wa mtandaoni", "udukuzi"],
  "CRM-17": ["wahamiaji haramu", "kuvusha wahamiaji"],
  "CRM-18": ["magendo", "usafirishaji haramu", "bidhaa za magendo"],
  "CRM-19": ["ujangili", "majangili", "nyara za serikali", "meno ya tembo", "uvuvi haramu", "ukataji miti haramu"],
  "CRM-20": ["rushwa", "ubadhirifu", "uhujumu uchumi"],
  "CRM-22": ["uchomaji moto", "kuchoma nyumba", "walichoma nyumba"],
  "CRM-23": ["uporaji barabarani", "basi lilivamiwa", "lori lilitekwa"],
  "CRM-26": ["wachimbaji haramu", "uchimbaji haramu"],
  "CRM-27": ["watoto kuibwa", "wizi wa watoto", "ajira kwa watoto"],
  "ICV-01": ["mapigano ya koo", "mapigano ya kikabila", "mapigano ya vijiji"],
  "ICV-02": ["wakulima na wafugaji", "mgogoro wa wakulima na wafugaji"],
  "ICV-03": ["uvamizi wa mifugo", "uvamizi wa ng'ombe", "wizi wa ng'ombe"],
  "ICV-04": ["mgogoro wa ardhi", "migogoro ya ardhi", "mgogoro wa mpaka wa vijiji"],
  "ICV-05": ["mgogoro wa malisho", "mgogoro wa maji"],
  "ICV-08": ["kulipiza kisasi"],
  "POL-01": ["wafuasi wa chama", "wafuasi wa chadema", "wafuasi wa ccm", "wafuasi wa act"],
  "POL-02": ["mkutano wa hadhara", "mkutano wa kisiasa"],
  "POL-03": ["vurugu za uchaguzi", "uchaguzi"],
  "POL-04": ["mwanasiasa ashambuliwa", "kiongozi wa upinzani"],
  "POL-07": ["kauli za uchochezi", "uchochezi"],
  "POL-09": ["kutekwa kwa kiongozi", "kutekwa kwa mwanaharakati"],
  "POL-10": ["mkutano ulizuiwa", "mikutano ya hadhara imezuiwa"],
  "POL-14": ["mwandishi wa habari", "waandishi wa habari", "chombo cha habari kufungiwa"],
  "POL-18": ["wapinzani wakamatwa", "kesi ya uhaini", "uhaini"],
  "POL-23": ["jaribio la mapinduzi", "mapinduzi ya kijeshi"],
  "PRO-01": ["maandamano ya amani", "waliandamana"],
  "PRO-02": ["maandamano yenye vurugu"],
  "PRO-03": ["ghasia", "fujo", "machafuko", "vurugu"],
  "PRO-04": ["mgomo wa wafanyakazi", "mishahara", "malimbikizo ya mishahara"],
  "PRO-05": ["mgomo", "migomo", "mgomo wa wafanyabiashara", "mgomo wa madereva", "mgomo wa walimu", "mgomo wa madaktari"],
  "PRO-06": ["wanafunzi waandamana", "mgomo wa wanafunzi"],
  "PRO-07": ["bei ya mafuta", "gharama za maisha", "kupanda kwa bei"],
  "PRO-08": ["kukosekana kwa maji", "kukatika kwa umeme", "huduma mbovu"],
  "PRO-15": ["kufunga barabara", "walifunga barabara", "kuchoma matairi"],
  "PRO-16": ["walitawanywa", "kutawanywa", "mabomu ya machozi"],
  "PRO-17": ["waandamanaji wakamatwa"],
  "HLT-01": ["ebola", "marburg", "homa ya nyani", "mpox"],
  "HLT-03": ["kipindupindu", "homa ya uti wa mgongo", "kifua kikuu"],
  "HLT-05": ["kipindupindu", "maji machafu", "kuhara"],
  "HLT-06": ["sumu ya chakula", "kula sumu"],
  "HLT-07": ["surua", "polio", "homa ya manjano"],
  "HLT-08": ["kimeta", "kichaa cha mbwa"],
  "HLT-09": ["malaria", "homa ya dengue", "dengue"],
  "HLT-14": ["pombe haramu", "pombe yenye sumu", "gongo"],
  "HLT-16": ["dawa bandia", "uhaba wa dawa"],
  "HLT-17": ["karantini", "hali ya dharura ya afya"],
  "HLT-19": ["utapiamlo", "njaa"],
  "ACC-01": ["ajali", "ajali ya barabarani", "ajali mbaya", "gari kupinduka", "gari lilipinduka"],
  "ACC-02": ["aligongwa na gari", "kugongwa na gari"],
  "ACC-03": ["ajali ya basi", "ajali ya daladala", "ajali ya bajaji", "ajali ya bodaboda", "ajali ya pikipiki"],
  "ACC-04": ["ajali ya lori", "lori la mafuta"],
  "ACC-05": ["ajali ya ndege", "ndege kuanguka", "ndege ilianguka"],
  "ACC-06": ["kivuko kuzama", "kivuko kilizama", "boti kuzama", "boti ilizama", "mtumbwi kuzama", "jahazi lilizama"],
  "ACC-07": ["ajali ya treni", "treni kuacha njia"],
  "ACC-09": ["mgodi kuporomoka", "walifukiwa", "kufukiwa na kifusi", "machimbo"],
  "ACC-11": ["jengo kuporomoka", "ghorofa kuporomoka", "kuporomoka", "daraja kuporomoka"],
  "ACC-12": ["kuungua moto", "moto mkubwa", "soko kuungua", "soko liliungua", "nyumba kuungua", "waliungua moto"],
  "ACC-13": ["mlipuko wa gesi", "mlipuko wa tanki"],
  "ACC-14": ["kunaswa na umeme", "shoti ya umeme"],
  "ACC-15": ["walizama", "kuzama majini", "kufa maji", "walikufa maji"],
  "ACC-20": ["kushambuliwa na tembo", "kuliwa na mamba", "kushambuliwa na simba", "wanyamapori"],
  "NAT-01": ["mafuriko", "mto kufurika", "nyumba zilisombwa", "kusombwa na maji"],
  "NAT-02": ["mvua kubwa", "mvua za el nino", "mvua za masika"],
  "NAT-03": ["upepo mkali", "dhoruba", "radi", "kupigwa na radi"],
  "NAT-04": ["kimbunga"],
  "NAT-07": ["ukame", "uhaba wa mvua"],
  "NAT-08": ["maporomoko ya ardhi", "maporomoko ya udongo"],
  "NAT-09": ["tetemeko la ardhi", "volkano"],
  "NAT-11": ["moto wa msituni"],
  "NAT-13": ["uhaba wa maji"],
  "NAT-15": ["nzige", "viwavijeshi"],
};
for (const s of SUBCATEGORIES) for (const t of SWAHILI[s.code] ?? []) if (!s.terms.includes(t)) s.terms.push(t);

/** French words for the subcategories (12 Dec 2026): the Sahel, Chad and Central Africa. */
const FRENCH: Record<string, string[]> = {
  "NSAG-01": ["attaque", "attaqué", "attaquée", "assaut", "assaillants", "embuscade", "attaque contre"],
  "NSAG-02": ["affrontements", "combats", "accrochage", "accrochages", "heurts armés"],
  "NSAG-03": ["tirs", "fusillade", "coups de feu"],
  "NSAG-04": ["engin explosif", "eei", "mine", "kamikaze", "attentat"],
  "NSAG-05": ["obus", "roquettes", "tirs de mortier", "pilonnage"],
  "NSAG-06": ["frappe de drone", "drone kamikaze", "frappes de drones"],
  "NSAG-07": ["civils tués", "massacre", "tuerie", "exécutés", "égorgés", "décapités"],
  "NSAG-08": ["enlèvement", "enlevés", "otages", "rapt"],
  "NSAG-11": ["recrutement forcé", "enfants soldats"],
  "NSAG-12": ["incendié", "villages incendiés", "ont incendié"],
  "NSAG-13": ["pillage", "pillé", "bétail emporté"],
  "NSAG-14": ["ont pris le contrôle", "se sont emparés", "blocus", "assiégée"],
  "NSAG-16": ["menaces", "zakat", "ultimatum"],
  "STF-01": ["opération militaire", "ratissage", "offensive de l'armée"],
  "STF-02": ["neutralisé", "neutralisés", "ont neutralisé"],
  "STF-06": ["frappes aériennes", "vecteurs aériens", "aviation militaire", "drones de l'armée"],
  "STF-07": ["arrestation", "arrêté", "arrêtés", "interpellé", "interpellés", "garde à vue", "mandat de dépôt", "détenu"],
  "STF-10": ["exécutions extrajudiciaires", "exécutions sommaires", "disparition forcée", "bavure"],
  "STF-12": ["couvre-feu", "état d'urgence"],
  "STF-13": ["gaz lacrymogènes", "dispersé", "dispersés"],
  "STF-19": ["mutinerie", "mutins", "désertion"],
  "CRM-01": ["meurtre", "assassiné", "homicide", "retrouvé mort", "corps sans vie"],
  "CRM-02": ["agression", "agressé", "poignardé", "coups de machette", "tué par balle", "abattu", "justice populaire", "lynché"],
  "CRM-03": ["braquage", "braqueurs", "vol à main armée", "vol avec violence"],
  "CRM-04": ["vol de bétail", "voleurs", "vol de"],
  "CRM-05": ["cambriolage", "cambrioleurs", "effraction"],
  "CRM-07": ["enlèvement contre rançon", "rançon", "kidnappeurs"],
  "CRM-08": ["viol", "violée", "viols"],
  "CRM-11": ["trafic de drogue", "stupéfiants", "chanvre indien", "tramadol"],
  "CRM-12": ["trafic d'armes"],
  "CRM-15": ["escroquerie", "arnaque"],
  "CRM-18": ["contrebande"],
  "CRM-22": ["incendie criminel"],
  "CRM-23": ["coupeurs de route", "zaraguinas", "bandits armés"],
  "CRM-26": ["orpaillage clandestin", "orpailleurs"],
  "ICV-01": ["conflit intercommunautaire", "affrontements intercommunautaires", "conflit tribal"],
  "ICV-02": ["conflit agriculteurs-éleveurs", "conflit éleveurs-agriculteurs", "éleveurs peuls", "transhumants"],
  "ICV-04": ["conflit foncier", "litige foncier"],
  "ICV-06": ["milice d'autodéfense", "dozos", "dan na ambassagou", "koglweogo"],
  "ICV-08": ["représailles", "vengeance"],
  "ICV-13": ["conflit de chefferie"],
  "POL-03": ["violences électorales"],
  "POL-23": ["coup d'état", "tentative de coup d'état", "putsch"],
  "PRO-01": ["manifestation", "marche"],
  "PRO-03": ["émeute", "émeutes", "émeutiers"],
  "PRO-05": ["grève", "grévistes", "débrayage"],
  "PRO-15": ["barricades", "pneus brûlés", "ville morte", "villes mortes"],
  "HLT-03": ["choléra", "méningite"],
  "HLT-07": ["rougeole", "fièvre jaune", "diphtérie"],
  "HLT-06": ["intoxication alimentaire"],
  "ACC-01": ["accident de la circulation", "accident de la route", "collision"],
  "ACC-04": ["camion-citerne"],
  "ACC-06": ["chavirement", "naufrage", "pirogue"],
  "ACC-09": ["site d'orpaillage effondré", "éboulement sur un site"],
  "ACC-11": ["effondrement", "immeuble effondré"],
  "ACC-12": ["incendie du marché", "marché incendié"],
  "ACC-15": ["noyade", "noyés"],
  "NAT-01": ["inondations", "crue", "crues", "sinistrés"],
  "NAT-02": ["pluies diluviennes", "fortes pluies"],
  "NAT-07": ["sécheresse"],
  "NAT-08": ["glissement de terrain"],
  "NAT-15": ["invasion acridienne", "criquets"],
};
for (const s of SUBCATEGORIES) for (const t of FRENCH[s.code] ?? []) if (!s.terms.includes(t)) s.terms.push(t);

/** More French, local variants across francophone Africa included (12 Dec 2026). */
const FRENCH_MORE: Record<string, string[]> = {
  "NSAG-01": ["attaque armée", "attaque meurtrière", "raid", "incursion armée", "assaut contre", "village attaqué", "poste attaqué", "camp attaqué"],
  "NSAG-04": ["engin piégé", "véhicule piégé", "voiture piégée", "moto piégée", "ceinture d'explosifs", "attentat à la bombe", "mine antipersonnel"],
  "NSAG-05": ["obus de mortier", "tirs d'obus", "tirs de roquettes"],
  "NSAG-06": ["drone armé", "drones armés", "bombardements aériens"],
  "NSAG-07": ["massacre de civils", "fosse commune", "charnier", "villageois tués", "exécutés sommairement"],
  "NSAG-09": ["violences sexuelles liées au conflit", "esclaves sexuelles", "mariage forcé"],
  "NSAG-11": ["recrutement d'enfants", "enfants associés"],
  "NSAG-12": ["maisons incendiées", "greniers incendiés", "cases incendiées"],
  "NSAG-13": ["bétail emporté", "bœufs emportés", "enlèvement de bétail"],
  "NSAG-14": ["prise de la ville", "chute de la ville", "sous contrôle des rebelles", "encerclement"],
  "NSAG-15": ["interdiction de circuler", "fermeture des routes par"],
  "NSAG-16": ["zakat forcée", "impôt islamique", "prêches forcés"],
  "STF-07": ["garde à vue", "écroué", "incarcéré", "appréhendé", "mis aux arrêts", "alpagué", "rafle", "coup de filet"],
  "STF-08": ["perquisition", "fouille", "descente de police", "démantèlement", "réseau démantelé", "saisie"],
  "STF-09": ["bavure policière", "violences policières", "brutalités policières", "bastonnade", "matraque", "tirs de sommation"],
  "STF-10": ["torture", "sévices", "détention arbitraire", "exécution extrajudiciaire", "mort en détention"],
  "STF-12": ["état de siège", "zone rouge", "interdiction des motos", "barrages routiers", "contrôles routiers"],
  "STF-15": ["évasion", "évadés", "mutinerie à la prison", "maison d'arrêt"],
  "CRM-01": ["meurtre", "assassinat", "homicide volontaire", "règlement de comptes", "crime passionnel", "drame conjugal", "féminicide", "infanticide", "parricide", "crime rituel", "découverte macabre", "corps calciné", "retrouvé pendu"],
  "CRM-02": ["agression à la machette", "coups et blessures", "tabassé", "passé à tabac", "lynchage", "brûlé vif", "rixe", "bagarre rangée", "balle perdue"],
  "CRM-03": ["attaque à main armée", "braquage d'une banque", "braquage d'un bus", "vol à l'arraché", "arrachage"],
  "CRM-04": ["vol de moto", "vol de motos", "vol de voiture", "vol de bœufs", "vol de câbles", "vol de carburant", "pickpocket", "vol de zébus", "dahalo"],
  "CRM-05": ["cambriolé", "effraction", "casse"],
  "CRM-08": ["viol collectif", "abus sexuels", "pédophilie", "attentat à la pudeur"],
  "CRM-09": ["drame conjugal", "violences conjugales", "violences domestiques"],
  "CRM-10": ["traite des personnes", "trafic d'enfants"],
  "CRM-11": ["cocaïne", "cannabis", "kush", "saisie de cocaïne"],
  "CRM-12": ["détention illégale d'armes", "armes de fabrication artisanale", "kalachnikov"],
  "CRM-13": ["gangs", "bandes rivales", "guerre des gangs", "kulunas", "microbes", "bébés noirs", "gnambros"],
  "CRM-14": ["racket", "rançonnage", "extorsion"],
  "CRM-15": ["escrocs", "arnaqueurs", "brouteurs", "feymen", "faux billets", "fausse monnaie"],
  "CRM-16": ["cyberescroquerie", "piratage informatique"],
  "CRM-17": ["trafic de migrants", "passeurs"],
  "CRM-18": ["contrebande de carburant", "trafic d'or", "contrebande transfrontalière"],
  "CRM-19": ["braconnage", "braconniers", "trafic d'ivoire", "coupe illégale de bois", "pêche illicite"],
  "CRM-22": ["incendie volontaire"],
  "CRM-23": ["coupeurs de routes", "bandits de grand chemin", "attaque d'un bus", "attaque d'un car"],
  "CRM-26": ["orpaillage illégal", "exploitation illégale"],
  "CRM-27": ["enlèvement d'enfant", "enlèvement d'enfants"],
  "ICV-01": ["conflit interethnique", "affrontements interethniques", "affrontements entre clans", "clans rivaux", "communautés rivales"],
  "ICV-02": ["conflit agropastoral", "dégâts champêtres", "champs dévastés", "éleveurs transhumants"],
  "ICV-03": ["razzia", "razzias"],
  "ICV-04": ["conflit domanial", "conflit de terres", "conflit de limites", "conflits fonciers"],
  "ICV-06": ["milices d'autodéfense", "chasseurs traditionnels", "donsos", "comités de vigilance"],
  "ICV-08": ["expédition punitive", "vendetta"],
  "ICV-13": ["succession à la chefferie", "crise de chefferie"],
  "POL-02": ["meeting dispersé", "meeting interdit"],
  "POL-03": ["contentieux électoral", "fraude électorale", "contestation des résultats"],
  "POL-07": ["discours de haine", "propos haineux", "incitation à la haine", "appel au meurtre"],
  "POL-13": ["siège du parti incendié", "permanence du parti"],
  "POL-14": ["journaliste agressé", "média suspendu", "médias suspendus"],
  "POL-16": ["imbonerakure", "milice du parti", "jeunesse du parti"],
  "POL-23": ["tentative de putsch", "putschistes", "atteinte à la sûreté de l'état", "haute trahison"],
  "PRO-01": ["marche pacifique", "manifestation pacifique", "rassemblement"],
  "PRO-03": ["casseurs", "pillages", "émeutiers"],
  "PRO-04": ["arrêt de travail", "grève de la faim"],
  "PRO-05": ["grève illimitée", "préavis de grève", "mot d'ordre de grève"],
  "PRO-06": ["élèves dans la rue", "étudiants en colère"],
  "PRO-07": ["hausse des prix", "hausse du prix du carburant", "pénurie de carburant", "pénurie de gaz"],
  "PRO-08": ["coupures d'eau", "coupures d'électricité", "délestages"],
  "PRO-11": ["boycott", "commerçants en grève"],
  "PRO-15": ["barrages de fortune", "routes bloquées", "axe bloqué", "pneus enflammés", "ville morte", "opération ville morte"],
  "HLT-01": ["fièvre hémorragique", "fièvre de lassa", "ebola", "marburg", "mpox", "variole simienne"],
  "HLT-08": ["peste", "charbon", "anthrax", "rage", "grippe aviaire"],
  "HLT-09": ["chikungunya", "paludisme", "dengue"],
  "HLT-14": ["alcool frelaté", "eau contaminée", "maladie inconnue", "mal mystérieux", "décès mystérieux"],
  "HLT-18": ["cas suspects", "cas confirmés", "nouveaux cas", "foyer épidémique"],
  "ACC-01": ["collision frontale", "choc frontal", "sortie de route", "perte de contrôle", "dérapage", "accident mortel"],
  "ACC-02": ["renversé par", "fauché", "fauchée", "percuté"],
  "ACC-03": ["bus", "autocar", "minibus", "gbaka", "woro-woro", "taxi-brousse", "moto-taxi", "zémidjan"],
  "ACC-04": ["gros porteur", "poids lourd", "explosion de citerne"],
  "ACC-05": ["crash", "avion", "hélicoptère"],
  "ACC-06": ["baleinière", "embarcation", "naufragés", "chaviré"],
  "ACC-07": ["déraillement", "train"],
  "ACC-09": ["éboulement minier", "puits minier", "orpailleurs piégés"],
  "ACC-11": ["effondrement d'un immeuble", "bâtiment effondré", "école effondrée", "pont effondré"],
  "ACC-12": ["violent incendie", "marché en feu", "dépôt en feu", "maison en feu"],
  "ACC-13": ["déflagration"],
  "ACC-14": ["électrocution", "électrocutés"],
  "ACC-16": ["asphyxie", "intoxication au gaz"],
  "ACC-19": ["bousculade"],
  "NAT-01": ["inondé", "inondés", "débordement du fleuve", "montée des eaux"],
  "NAT-02": ["pluies torrentielles", "pluie diluvienne", "averses"],
  "NAT-03": ["tempête", "vents violents", "tornade"],
  "NAT-04": ["cyclone"],
  "NAT-07": ["déficit pluviométrique"],
  "NAT-08": ["éboulements", "glissements de terrain", "coulée de boue"],
  "NAT-09": ["éruption volcanique"],
  "NAT-11": ["feux de brousse", "feu de brousse", "incendie de forêt"],
  "NAT-15": ["chenilles légionnaires"],
};
for (const s of SUBCATEGORIES) for (const t of FRENCH_MORE[s.code] ?? []) if (!s.terms.includes(t)) s.terms.push(t);

export const SUBCATEGORY_BY_CODE: Record<string, Subcategory> = Object.fromEntries(SUBCATEGORIES.map((s) => [s.code, s]));
/**
 * Subcategories the coder may no longer choose (12 Dec 2026), and what each becomes:
 *  - arrests and the dispersal of a protest or a political gathering are State Security Forces events (the protest or
 *    political context goes in secondary_categories), never PRO or POL;
 *  - health is outbreaks only: response efforts, health-system problems and the rest are not health incidents (null:
 *    not recorded as HLT at all).
 */
export const RETIRED_SUBCATEGORIES: Record<string, string | null> = {
  "PRO-16": "STF-13", "PRO-17": "STF-07", "POL-18": "STF-07",
  "HLT-10": null, "HLT-11": null, "HLT-12": null, "HLT-13": null, "HLT-15": null, "HLT-16": null, "HLT-17": null, "HLT-19": null, "HLT-20": null,
};
/** The codes the coder chooses from. */
export const SUBCATEGORY_CODES = SUBCATEGORIES.map((s) => s.code).filter((c) => !(c in RETIRED_SUBCATEGORIES));
/** The primary category a subcategory belongs to. */
export const masterOfSub = (code: string | null | undefined): MasterCode | null => {
  const m = (code ?? "").split("-")[0] as MasterCode;
  return code && SUBCATEGORY_BY_CODE[code] && MASTER_BY_CODE[m] ? m : null;
};
export const subsOf = (m: MasterCode | null | undefined) => SUBCATEGORIES.filter((s) => masterOfSub(s.code) === m);

/** Incident types used on 12 December 2026 before the master taxonomy, read as their subcategory. */
const RENAMED: Record<string, string> = { "NSAG-ATK": "NSAG-01", "NSAG-SHO": "NSAG-03", "NSAG-CLA": "NSAG-02", "NSAG-AMB": "NSAG-01", "NSAG-ART": "NSAG-05", "NSAG-DRN": "NSAG-06", "NSAG-IED": "NSAG-04", "NSAG-CPX": "NSAG-01", "NSAG-KIL": "NSAG-07", "NSAG-ABD": "NSAG-08", "NSAG-TER": "NSAG-14", "NSAG-LOO": "NSAG-13", "NSAG-SGBV": "NSAG-09", "NSAG-INT": "NSAG-16", "NSAG-MAR": "NSAG-19", "NSAG-MOV": "NSAG-11", "SF-ARR": "STF-07", "SF-SHO": "STF-04", "SF-ATK": "STF-02", "SF-CLA": "STF-03", "SF-AIR": "STF-06", "SF-DRN": "STF-06", "SF-ART": "STF-05", "SF-OPS": "STF-08", "SF-SEZ": "STF-08", "SF-TER": "STF-01", "SF-ABU": "STF-10", "SF-HAR": "STF-13", "SF-INT": "STF-19", "SF-DEF": "STF-19", "CRM-ROB": "CRM-03", "CRM-MUG": "CRM-03", "CRM-BAN": "CRM-23", "CRM-BUR": "CRM-05", "CRM-THF": "CRM-04", "CRM-LOO": "CRM-04", "CRM-ASL": "CRM-02", "CRM-SHO": "CRM-02", "CRM-HOM": "CRM-01", "CRM-MOB": "CRM-02", "CRM-SGBV": "CRM-08", "CRM-KID": "CRM-07", "CRM-ARS": "CRM-22", "CRM-TRF": "CRM-18", "CRM-EXT": "CRM-14", "CRM-FRD": "CRM-15", "CRM-GNG": "CRM-13", "CRM-MAR": "CRM-23" };

/* ── The collection vocabulary's groups (incidentTaxonomy.ts) and the eight ──────────────────────────────── */

/** Each collection group's primary category. Humanitarian events (displacement, aid blocked) have none of their own. */
export const MASTER_OF_LEGACY: Record<string, MasterCode | null> = {
  CON: "NSAG", TER: "NSAG", SEC: "STF", BOR: "STF", CRI: "CRM", KID: "CRM", MAR: "CRM", COM: "ICV", POL: "POL", PRO: "PRO",
  HEA: "HLT", ACC: "ACC", INF: "ACC", DIS: "NAT", HUM: null,
};
/** The collection group a primary category (and subcategory) is stored under, for searches, priority and colours. */
export function legacyOf(m: MasterCode, sub?: string | null): TaxonomyCode {
  if (m === "PRO") return "PRO";
  if (m === "CRM" && (sub === "CRM-07" || sub === "CRM-27")) return "KID";
  return ({ NSAG: "CON", STF: "SEC", CRM: "CRI", ICV: "COM", POL: "POL", HLT: "HEA", ACC: "ACC", NAT: "DIS" } as const)[m];
}

/** A valid primary category code, or null. Accepts any case, the codebook's sector codes and the collection groups. */
export function asMasterCode(v: unknown): MasterCode | null {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  if ((MASTER_CODES as string[]).includes(s)) return s as MasterCode;
  const bySector = MASTER_CATEGORIES.find((c) => c.sector === s);
  if (bySector) return bySector.code;
  return s in MASTER_OF_LEGACY ? MASTER_OF_LEGACY[s] : null;
}

/** An incident's primary category: from its subcategory, else its collection group. */
export function masterOf(legacy: string | null | undefined, sub: string | null | undefined): MasterCode | null {
  return masterOfSub(normaliseSub(sub)) ?? (legacy ? MASTER_OF_LEGACY[legacy.toUpperCase()] ?? null : null);
}

const normaliseSub = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  return SUBCATEGORY_BY_CODE[s] ? s : RENAMED[s] ?? null;
};

/* ── Guessing and checking subcategories ─────────────────────────────────────────────────────────────────── */

const isLatin = (w: string) => /[a-z]/i.test(w);
const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ -]/g, "[\\s-]*").replace(/['’]/g, "['’]?");
function termRe(words: string[]): RegExp | null {
  if (!words.length) return null;
  const parts = words.map((w) => {
    const whole = w.endsWith("$");
    const body = escape(whole ? w.slice(0, -1) : w);
    return isLatin(w) ? `(?<![\\p{L}\\p{N}])${body}${whole ? "(?![\\p{L}\\p{N}])" : ""}` : body;
  });
  return new RegExp(parts.join("|"), "giu");
}
const SUB_RE: Record<string, RegExp | null> = Object.fromEntries(SUBCATEGORIES.map((s) => [s.code, termRe(s.terms)]));

/** A subcategory code that belongs to the category (any case; older type codes are read as theirs), or null. */
export function asSubcategory(v: unknown, master: MasterCode | null | undefined): string | null {
  const s = normaliseSub(v);
  return s && (!master || masterOfSub(s) === master) ? s : null;
}

/** The category's subcategory whose words the text uses most; its catch-all ("other") when none appears. */
export function guessSubcategory(text: string | null | undefined, master: MasterCode | null | undefined): string | null {
  if (!master) return null;
  const t = (text ?? "").slice(0, 4000);
  let best: { code: string; n: number } | null = null;
  for (const s of subsOf(master)) {
    const re = SUB_RE[s.code];
    const n = re ? t.match(new RegExp(re.source, "giu"))?.length ?? 0 : 0;
    if (n && (!best || n > best.n)) best = { code: s.code, n };
  }
  return best?.code ?? null;
}

/** The subcategory the coder gave when it fits the category, else the best guess from the text. */
export function subcategoryFor(given: unknown, master: MasterCode | null | undefined, text: string | null | undefined): string | null {
  return asSubcategory(given, master) ?? guessSubcategory(text, master);
}

/** "NSAG-06 Aerial and drone attacks" style label, or null. */
export const subcategoryLabel = (code: string | null | undefined) => {
  const s = normaliseSub(code);
  return s ? SUBCATEGORY_BY_CODE[s].label : null;
};

/* ── What the coder is told ──────────────────────────────────────────────────────────────────────────────── */

/** The categories with their definitions and the subcategories by code and name (their full incident-type lists are
 *  left out: they would make every article's prompt four times longer for little gain in accuracy). */
export function masterTaxonomyPromptText(): string {
  return MASTER_CATEGORIES.map((c) => `${c.code} ${c.label}: ${c.definition}\n   ${subsOf(c.code).filter((s) => !(s.code in RETIRED_SUBCATEGORIES)).map((s) => `${s.code} ${s.label}`).join("; ")}`).join("\n");
}

/** The rules for choosing the primary category, from the taxonomy's cross-category rules. */
export const MASTER_RULES = `- One primary category per event; any others it touches go in secondary_categories. Never split one event into several records by category.
- WHO did it decides the primary category, WHAT happened decides the subcategory. An NSAG looting shops is NSAG-13; criminals robbing a shop is CRM-03; police arresting a suspected criminal is STF-07, not Crime.
- Fighting between an armed group and state forces: NSAG if the group attacked or no side is shown starting it; STF if the forces launched the attack, offensive or operation. An attack on police or soldiers by another actor is that actor's category (STF-18 only when the attacker is unknown).
- Unknown gunmen: CRM, unless the article links them to an armed group or the act is military in kind (an attack on a base, an IED, shelling, a drone strike, a town seized), then NSAG.
- A crime committed as part of an NSAG's conflict activity stays NSAG. Political affiliation alone does not make an act political violence (party supporters committing an unrelated robbery are CRM); ethnic identity alone does not make it intercommunal.
- A community self-defence group or community militia fighting another community, a retaliatory cattle raid, a land or water clash: ICV. A militia that has become an independent insurgent movement, or an organised armed group with no communal self-defence character: NSAG. Criminals stealing cattle for resale: CRM-04.
- Political supporters attacking opponents, a politician calling for violence against a group, an attack on a journalist for political reasons, a coup attempt: POL. Police violently dispersing a political demonstration: STF-13 with POL as secondary.
- ARRESTS ARE ALWAYS STF. Any arrest, detention, round-up, abduction by state agents, or dispersal (tear gas, beatings, live fire) by police, soldiers or other state forces is STF (STF-07 arrest and detention, STF-13 public order, STF-09 use of force, STF-10 extrajudicial violence), even when the people arrested are protesters, opposition politicians, activists, journalists or criminal suspects; the protest, political or crime context goes in secondary_categories. Only the protest itself (marching, striking, blocking roads, rioting) is PRO or POL.
- HEALTH IS OUTBREAKS ONLY. HLT is for new or spreading cases or deaths of a disease, a suspected or confirmed outbreak, a cluster of unexplained illness or deaths, or mass poisoning. Vaccination campaigns, medicine or aid deliveries, funding, preparedness, training, awareness drives, statements, declarations, plans and meetings are response efforts, not incidents: reject them. A health workers' strike is PRO; an attack on a clinic is the attacker's category.
- Protests: a demonstration over non-political grievances (unpaid wages, university fees, water shortages, fuel prices, mining pollution, a road in poor repair) is PRO, including violence arising from it (protesters attacking a police station: PRO-02 or PRO-03). A demonstration against an election result or the government's leadership, rival parties' demonstrations, or a labour dispute that has become a party-organised mobilisation: POL. Police using force to disperse a non-political demonstration: STF-13 with PRO as secondary. Political supporters attacking protesters: POL (or STF when the forces did it).
- Accidents are unintentional: an accidental factory blast is ACC-13; an intentional bombing is the perpetrator's category; an intentional vehicle attack is not a road accident. A flood destroying a village is NAT; a road crash caused by a flood is ACC with NAT secondary; cholera after floods is HLT with NAT secondary.
- An allegation is not a fact: code what is reported, lower confidence when only alleged.`;

/* ── Accuracy rules applied to every coding (12 Dec 2026) ──────────────────────────────────────────────────────── */

const ARREST_RE = /\b(?:arrest(?:s|ed|ing)?|detain(?:s|ed|ing)?|detention|in custody|rounded up|taken into custody|apprehended|tear ?gas(?:sed)?|dispersed|interpell\w*|arrêt\w*|détenu\w*|detid\w*|pres[oa]s|walikamatwa|wamekamatwa|wakamatwa|akamatwa|wanashikiliwa|anashikiliwa|mbaroni|mabomu ya machozi|walitawanywa)\b|اعتقال|اعتقل|احتجاز/i;
/** Subcategories that only describe the state's response to a protest or political activity, or nothing in particular. */
const RESPONSE_ONLY = new Set(["PRO-16", "PRO-17", "PRO-21", "PRO-22", "PRO-24", "POL-06", "POL-10", "POL-18"]);
/** What protesters themselves did: when a report says it, the protest is the event and the arrests are its sequel. */
const PROTEST_ACTION_RE = /\b(?:rioted|rioting|clashed|stormed|burn(?:ed|t|ing)|torched|looted|loot(?:ing)?|blocked|barricad\w*|marched|took to the streets|went on strike|downed tools|staged|set fire|pelted|threw stones|vandali[sz]ed|ont manifesté|ont marché|ont bloqué|waliandamana|walifunga barabara|walichoma|walipora)\b/i;
const DISPERSAL_RE = /\b(?:tear ?gas|dispers\w*|water cannon|rubber bullets|gaz lacrymog\w*|mabomu ya machozi|walitawanywa)\b/i;

const OUTBREAK_RE = /\b(?:outbreak|epidemic|cases?|infect\w*|died|deaths?|dead|killed|fatalit\w*|suspected|confirmed|spread\w*|cluster|admitted|hospitali[sz]ed|ill|sick|poison\w*|flambée|épidémie|cas (?:suspects|confirmés)|décès|morts?|surto|casos|óbitos|mlipuko|wagonjwa|vifo|wamefariki|maambukizi)\b|تفشي|إصابات|وفيات/i;
const RESPONSE_RE = /\b(?:vaccinat\w*|immuni[sz]ation campaign|campaign|launch\w*|donat\w*|deliver\w*|ship(?:s|ped|ment)|train(?:s|ed|ing)|awareness|prepared\w*|readiness|response plan|fund\w*|appeal|strategy|plan(?:s|ned)?|meeting|workshop|summit|pledge\w*|distribut\w*|supplies|equipment|commission\w*|inaugurat\w*|renovat\w*|vaccins?|vacina\w*|chanjo|kampeni)\b/i;
const OUTBREAK_NUMBERS_RE = /\b\d[\d,]*\s*(?:new\s+)?(?:cases?|deaths?|people|patients|infections|cas|morts|casos|wagonjwa|vifo)\b/i;

/** True when a health report is an outbreak (cases, deaths, spread), not a response effort. */
export function isOutbreakReport(text: string, deaths: number | null, affected: number | null): boolean {
  if (!OUTBREAK_RE.test(text)) return false;
  const numbers = (deaths ?? 0) > 0 || (affected ?? 0) > 0 || OUTBREAK_NUMBERS_RE.test(text);
  return numbers || !RESPONSE_RE.test(text);
}

/**
 * The final category and subcategory of an event, after the rules the coder must follow are enforced:
 *  - an arrest, detention or dispersal is STF, whatever the coder called it, when the protest or political part of the
 *    report is only the reason for the arrest (the original category becomes secondary);
 *  - a retired subcategory becomes what replaced it;
 *  - a health report that is not an outbreak is dropped (null).
 */
export function enforceCategoryRules(
  master: MasterCode,
  sub: string | null,
  text: string,
  numbers: { deaths?: number | null; affected?: number | null } = {}
): { master: MasterCode; sub: string | null; secondary: MasterCode | null } | null {
  const retired = sub && sub in RETIRED_SUBCATEGORIES ? RETIRED_SUBCATEGORIES[sub] : undefined;
  if (master === "HLT") {
    if (retired === null) return null;
    if (!isOutbreakReport(text, numbers.deaths ?? null, numbers.affected ?? null)) return null;
  }
  if ((master === "PRO" || master === "POL") && ARREST_RE.test(text) && (!sub || RESPONSE_ONLY.has(sub) || !PROTEST_ACTION_RE.test(text))) {
    return { master: "STF", sub: DISPERSAL_RE.test(text) && !/\b(?:arrest|detain|custody|walikamatwa|wamekamatwa|اعتقال)/i.test(text) ? "STF-13" : "STF-07", secondary: master };
  }
  if (retired) return { master: masterOfSub(retired)!, sub: retired, secondary: master === masterOfSub(retired) ? null : master };
  return { master, sub, secondary: null };
}
