/**
 * The collection keyword library: the words reports use for each kind of incident the Lens collects, by category.
 * Curated for Simon (Afrilens), December 2026, from:
 *  - the Afrilens taxonomy as Afrilens coded ~70,000 Kenyan incidents (afrilensTaxonomyBuiltIn.ts): its sectors,
 *    operations, tactics, interest groups and actors (POLICE IMPOSTERS, ILLICIT BREW, WITCHCRAFT, Mpesa robbery,
 *    ROBBERY BY BODA BODA, ZERO TOLERANCE, SF CRIME, RUSTLING, the communities named as actors…);
 *  - the ACLED codebook's event and sub-event types (battles, explosions/remote violence, violence against
 *    civilians, protests, riots, strategic developments) and UCDP's non-state conflict dyads for Kenya;
 *  - Kenyan reporting: the gangs named by the Interior Ministry's gazette lists and the National Crime Research
 *    Centre's 2025 survey of 309 gangs, the National Police Service's units and operations (Operation Maliza
 *    Uhalifu, Linda Boni, Amani Boni), al-Shabaab's Kenyan cells and the places it strikes, the communities and
 *    borders of recurring intercommunal violence, the Gen Z / Saba Saba protest vocabulary, the "goons" of
 *    political violence, and the Swahili and Sheng words Kenyan outlets and Telegram channels use.
 *
 * What it drives:
 *  - the headline gate (titleGate.ts): any of these words in a headline or a post's opening gets the item read;
 *  - the daily review's news searches (reviewCollector.ts): each category's search groups, for the country by name;
 *  - the standing Kenya news searches in the crawl (data/africaSources.ts), one set per category;
 *  - matchCategories(), which says which categories a text touches.
 * Matching: each term is a stem at the start of a word ("kill" matches killed, killings); a term ending in "$"
 * matches only as a whole word, where its stem would catch unrelated words ("rob$" not Robert). Multi-word terms
 * match with any spacing or hyphen. Case is ignored.
 *
 * To add a word: put it in the category it belongs to, in the list for its kind (terms, Swahili and Sheng,
 * named actors, Kenya-specific). Nothing else needs changing.
 */

import { ARMED_GROUPS, BODIES, COMMUNITIES, DISTINCTIVE_GANGS, GANGS, PARTIES, kenyaSearchPlaces } from "./kenyaNames";

export type IncidentCategory = "conflict" | "crime" | "security_forces" | "terrorism_aog" | "intercommunal" | "protest" | "political_violence";

export interface CategoryKeywords {
  label: string;
  /** What the category covers, as the Lens codes it. */
  covers: string;
  /** English words and phrases, as stems. */
  terms: string[];
  /** Swahili and Sheng, as Kenyan outlets, radio sites and Telegram channels write them. */
  swahili: string[];
  /** Named actors: groups, gangs, units, communities, operations. */
  actors: string[];
  /** Kenya-specific words, places and events this category is reported under. */
  kenya: string[];
  /** Search-engine groups (OR lists, kept short enough for news search), each run with a country or place. */
  searches: string[];
}

export const INCIDENT_KEYWORDS: Record<IncidentCategory, CategoryKeywords> = {
  // ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  conflict: {
    label: "Conflict",
    covers: "Armed fighting between organised armed actors (states, rebels, militias), remote violence, territorial change, and the harm, displacement and destruction it causes. ACLED: Battles, Explosions/Remote violence, Violence against civilians.",
    terms: [
      // fighting
      "war$", "wars$", "warfare", "warring", "warlord", "armed conflict", "conflict", "fighting", "fought", "fight$", "fights$", "clash", "skirmish", "battle", "combat",
      "firefight", "gunfight", "gun battle", "exchange of fire", "exchanged fire", "crossfire", "cross-fire", "heavy fighting", "fierce fighting", "running battle",
      "hostilities", "hostile fire", "engagement", "engaged", "frontline", "front line", "front-line", "offensive", "counteroffensive", "counter-offensive", "counterattack",
      "counter-attack", "assault", "onslaught", "incursion", "infiltration", "invasion", "invaded", "raid", "cross-border raid", "cross-border attack", "border skirmish",
      "ambush", "attack", "attacked", "attackers", "assailants", "armed men", "gunmen", "fighters", "combatants", "militants", "militia", "rebels", "insurgents",
      "armed group", "armed groups", "non-state armed", "paramilitary", "mercenar", "foreign fighters", "child soldiers", "recruit",
      // territory
      "captured", "capture of", "seized control", "seize", "took control", "overran", "overrun", "fell to", "falls to", "retook", "recaptured", "retake", "regained control",
      "liberated", "withdrew", "withdrawal", "retreat", "advance", "advancing", "encircl", "besieg", "siege", "blockade", "under siege", "occupation", "occupied",
      "buffer zone", "no-go zone", "control of the town", "territorial control", "front shifted",
      // remote violence and weapons
      "airstrike", "air strike", "air raid", "aerial bombardment", "bombardment", "bombing", "bombed", "drone strike", "drone attack", "uav", "warplane", "fighter jet",
      "helicopter gunship", "gunship", "shelling", "shelled", "artillery", "mortar", "rocket", "missile", "katyusha", "rpg", "rocket-propelled grenade", "heavy weapons",
      "heavy machine gun", "technical", "armoured vehicle", "armored vehicle", "tank$", "tanks$", "landmine", "land mine", "unexploded ordnance", "uxo", "cluster munition",
      "chemical weapon", "sniper", "machine gun", "small arms", "light weapons", "salw", "ammunition", "arms cache", "weapons cache", "arms depot", "explosion", "blast",
      // harm
      "killed", "kill$", "kills$", "killing", "dead$", "death toll", "deaths", "fatalities", "casualties", "wounded", "injured", "massacre", "mass killing", "mass grave",
      "summary execution", "executed", "civilians killed", "collateral", "scorched earth", "village burned", "villages torched", "torched", "razed", "looted", "looting",
      "displaced", "displacement", "idps", "internally displaced", "refugees", "fled", "flee$", "flees$", "fleeing", "exodus", "humanitarian corridor", "aid convoy", "aid workers",
      "besieged civilians", "war crimes", "crimes against humanity", "atrocities", "ethnic cleansing", "genocide", "sexual violence", "conflict-related sexual violence",
      "abducted", "hostages", "prisoners of war", "pows",
      // states of conflict
      "ceasefire", "cease-fire", "truce", "ceasefire violation", "peace talks", "peace deal", "escalation", "escalat", "flare-up", "flared", "tensions", "mobilisation",
      "mobilization", "troop build-up", "military build-up", "deployment", "reinforcements", "mutiny", "mutineers", "coup$", "coups$", "coup attempt", "putsch", "junta",
      "state of emergency", "martial law", "curfew", "disturbed and dangerous",
      // cross-border (Kenya's borders)
      "border incursion", "border attack", "cross-border", "border town", "border clash", "spillover", "spill over",
    ],
    swahili: [
      "vita$", "mapigano", "mapambano", "pigana", "wapiganaji", "mashambulizi", "shambulio", "shambulizi", "shambulia", "kushambuliwa", "uvamizi", "vamia", "wavamizi",
      "risasi", "milio ya risasi", "kufyatua risasi", "bunduki", "bomu", "mabomu", "mlipuko", "makombora", "ndege isiyo na rubani", "droni", "wanamgambo", "waasi",
      "jeshi", "wanajeshi", "askari", "kambi ya jeshi", "mpakani", "mpaka", "wakimbizi", "kukimbia makazi", "waliohama makazi", "mauaji", "kuuawa", "wameuawa",
      "waliuawa", "majeruhi", "wamejeruhiwa", "maiti", "miili", "usitishaji mapigano", "mazungumzo ya amani", "hali ya hatari", "amri ya kutotoka nje", "kafyu",
    ],
    actors: [
      "kenya defence forces", "kdf", "kenya army", "kenya air force", "kenya navy", "special forces", "rangers regiment", "atmis", "aussom", "amisom",
      "somali national army", "sna", "jubaland forces", "darawiish", "ethiopian national defense force", "endf", "liyu police", "updf", "sspdf", "uganda people's defence force",
      "oromo liberation army", "ola", "olf", "onlf", "toposa militia", "nyangatom", "daasanach", "dassanech", "merille", "karamojong", "dodoth", "jie$", "turkana raiders",
    ],
    kenya: [
      "kenya-somalia border", "kenya-ethiopia border", "kenya-uganda border", "kenya-south sudan border", "elemi triangle", "ilemi", "todonyang", "kibish", "nadapal",
      "lokichogio", "kakuma", "moyale", "mandera", "el wak", "elwak", "rhamu", "lafey", "kotulo", "fino", "arabia", "wajir", "bute", "garissa", "dadaab", "ijara",
      "hulugho", "kolbiyow", "lamu", "boni forest", "kiunga", "basuba", "mangai", "mararani", "milimani", "baure", "manda bay", "camp simba", "mpeketoni", "witu",
      "kerio valley", "tiaty", "chemolingot", "kapedo", "silale", "nginyang", "loruk", "marakwet east", "tot$", "chesogon", "turkwel", "lomelo", "suguta valley", "baragoi",
      "laikipia north", "mukogodo", "suiyan", "isiolo", "merti", "garbatulla", "marsabit", "sololo", "forole", "dukana", "north horr", "loiyangalani", "illeret",
    ],
    searches: [
      'killed OR attack OR clashes OR fighting OR gunmen OR "armed men" OR ambush OR "gun battle"',
      'airstrike OR "drone strike" OR shelling OR mortar OR artillery OR explosion OR blast OR landmine',
      '"took control" OR captured OR seized OR overran OR recaptured OR retook OR siege OR offensive',
      "massacre OR displaced OR fled OR refugees OR torched OR looted OR atrocities OR civilians killed",
      'ceasefire OR "border clash" OR incursion OR "cross-border" OR mobilisation OR troops deployed',
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  crime: {
    label: "Crime",
    covers: "Criminal violence and criminality: robbery (armed, weapon, non-weapon), burglary, theft, homicide and assault, sexual and gender-based violence, mob justice, kidnap for ransom, gangs, banditry for gain, trafficking and smuggling, illicit brew and drugs, fraud and cybercrime, poaching, arson, and bodies found. Afrilens sector CRIMINAL.",
    terms: [
      // robbery and theft
      "robbery", "robber", "robbers", "robbed", "rob$", "robs$", "robbing", "armed robbery", "violent robbery", "attempted robbery", "highway robbery", "roadside robbery",
      "mugging", "mugged", "snatch", "phone snatching", "bag snatching", "pickpocket", "theft", "thief", "thieves", "stole", "stolen", "steal", "burglary", "burglar",
      "break-in", "broke into", "house break", "housebreaking", "shop break", "ransack", "heist", "hold-up", "stick-up", "carjack", "car-jack", "hijack", "vehicle theft",
      "motorcycle theft", "boda boda theft", "stolen motorbike", "livestock theft", "stock theft", "cattle theft", "cattle rustl", "rustl", "rustlers", "goat theft",
      "loot", "looting", "looters", "vandal", "vandalism", "vandalised", "vandalized", "transformer vandalism", "cable theft", "fuel siphon", "pilferage",
      "m-pesa", "mpesa", "agent robbed", "mobile money agent", "bank robbery", "cash-in-transit", "cash in transit", "atm", "forex bureau", "jewellery shop", "supermarket robbed",
      "petrol station robbed", "compound invasion", "home invasion", "gang raided", "raided a home",
      // homicide and assault
      "murder", "murdered", "murderer", "homicide", "manslaughter", "killed", "killing", "slain", "slay", "hacked to death", "stabbed", "stab$", "stabbing",
      "knifed", "bludgeon", "clobbered", "beaten to death", "battered", "strangled", "strangulation", "throat slit", "beheaded", "decapitat", "mutilat", "dismembered",
      "body parts", "chopped", "panga attack", "machete", "axe attack", "acid attack", "poisoned", "poisoning", "shot dead", "shot and killed", "gunned down", "shooting",
      "drive-by", "assassinat", "contract killing", "hitman", "hit squad", "targeted killing", "execution-style", "assault", "assaulted", "grievous harm",
      "grievous bodily harm", "gbh", "injured in attack", "brutal attack", "brutally attacked", "attempted murder", "intimidation", "threatened", "threat letter",
      "extortion", "extort", "protection fees", "levies", "illegal levies", "racketeer", "cartel", "cartels",
      // bodies found
      "body found", "body discovered", "bodies found", "body recovered", "bodies recovered", "body dumped", "dumped body", "decomposing body", "decomposed body",
      "unidentified body", "body retrieved", "bodies retrieved", "floating body", "body in river", "body in a sack", "mortuary", "post-mortem", "postmortem", "missing person",
      "went missing", "found dead", "found murdered", "lifeless body", "corpse", "skeletal remains", "human remains", "shallow grave",
      // mob justice
      "mob justice", "mob violence", "instant justice", "jungle justice", "lynched", "lynch", "lynching", "angry mob", "irate", "irate residents", "residents descended",
      "set ablaze", "burnt to death", "burned to death", "necklac", "beaten by a mob", "mob attack", "vigilante", "vigilantes", "kangaroo court",
      // sexual and gender-based violence
      "rape", "raped", "rapist", "gang rape", "gang-raped", "sexual assault", "sexually assaulted", "defilement", "defiled", "sodomy", "sodomised", "sodomized", "incest",
      "indecent assault", "sexual violence", "sgbv", "gbv", "gender-based violence", "femicide", "domestic violence", "intimate partner", "killed his wife", "killed her husband",
      "wife killed", "husband killed", "child abuse", "child trafficking", "child neglect", "infanticide", "baby dumped", "abandoned baby", "fgm", "female genital mutilation",
      "early marriage", "child marriage",
      // kidnap
      "kidnap", "kidnapped", "kidnapping", "kidnappers", "abduct", "abducted", "abduction", "ransom", "hostage", "held captive", "child stealing", "child theft", "baby stolen",
      // drugs, brew, trafficking, smuggling
      "drug trafficking", "drug trafficker", "drug peddl", "peddler", "narcotic", "narcotics", "heroin", "cocaine", "methamphetamine", "meth$", "cannabis", "marijuana",
      "bhang", "rolls of bhang", "sacks of bhang", "khat", "drug haul", "drug bust", "illicit brew", "illegal brew", "second-generation alcohol", "second generation alcohol",
      "chang'aa", "changaa", "busaa", "kangara", "methanol", "toxic brew", "illicit alcohol", "counterfeit alcohol", "contraband", "smuggl", "smuggled", "smugglers",
      "contraband sugar", "contraband goods", "human trafficking", "traffick", "trafficked", "traffickers", "migrant smuggling", "illegal immigrants", "undocumented",
      "aliens arrested", "illegal aliens", "arms trafficking", "gun running", "illegal firearms", "illegal guns", "unlicensed firearm", "ammunition seized", "weapons seized",
      "poach", "poacher", "poaching", "ivory", "rhino horn", "pangolin scales", "game meat", "bushmeat", "wildlife trafficking", "illegal logging", "charcoal burning",
      "sand harvesting", "illegal mining", "illegal miners", "gold rush",
      // fraud and cyber
      "fraud", "fraudster", "conman", "conmen", "con artist", "swindl", "scam", "scammers", "wash wash", "fake gold", "gold scam", "counterfeit", "fake currency", "forgery",
      "forged", "impersonat", "impostor", "imposter", "police imposter", "fake police", "fake officer", "fake kdf", "sim swap", "sim-swap", "cybercrime", "cyber crime",
      "hacking", "hacked account", "online fraud", "money laundering", "pyramid scheme", "ponzi",
      // arson and property
      "arson", "arsonist", "torched", "set on fire", "petrol bomb", "molotov", "razed", "burnt down", "burned down", "houses burnt", "property destroyed",
      // witchcraft and cults
      "witchcraft", "witch", "witches", "sorcery", "accused of witchcraft", "witch doctor", "ritual killing", "ritual murder", "human sacrifice", "cult$", "cults$", "cult deaths",
      "starvation cult", "mass grave", "exhumation", "exhumed",
      // general
      "crime", "criminal", "criminals", "suspect", "suspects", "thug", "thugs", "goon", "gang", "gangs", "gangster", "gang member", "gang leader", "organised crime",
      "organized crime", "insecurity", "crime wave", "spate of", "crime hotspot", "hideout", "den$", "dens$", "gang hideout", "bandit", "bandits", "banditry",
      "escaped from custody", "jailbreak", "jail break", "prison break", "escaped prisoners", "inmates escaped", "custody death", "died in custody", "detainee died",
    ],
    swahili: [
      "majambazi", "jambazi", "ujambazi", "wezi", "mwizi", "wizi", "kuiba", "kuibiwa", "aliibiwa", "wameiba", "uporaji", "kupora", "waporaji", "nyang'anya", "kunyang'anywa",
      "uvunjaji", "kuvunja nyumba", "mauaji", "muuaji", "kuua", "aliuawa", "wameuawa", "kuchomwa kisu", "alidungwa kisu", "kisu$", "panga$", "rungu", "shoka", "kukatwakatwa",
      "kunyongwa", "kunyonga", "kuchinjwa", "maiti", "mwili", "miili", "mwili wa", "ulipatikana", "ameokotwa", "ubakaji", "kubaka", "alibakwa", "unajisi", "kunajisi",
      "dhuluma", "dhulma za kijinsia", "ukatili wa kijinsia", "ukeketaji", "utekaji nyara", "kutekwa nyara", "watekaji", "fidia", "mateka", "haki ya umati", "umati",
      "walimpiga", "wakazi wenye hasira", "waliteketeza", "kuteketezwa", "kuchomwa moto", "aliteketezwa", "uchawi", "mchawi", "wachawi", "ushirikina", "pombe haramu",
      "chang'aa", "busaa", "kangara", "dawa za kulevya", "mihadarati", "bangi", "heroini", "miraa", "magendo", "biashara haramu", "ulanguzi", "walanguzi", "utapeli",
      "matapeli", "ulaghai", "walaghai", "polisi bandia", "polisi feki", "magenge", "genge", "wahalifu", "uhalifu", "washukiwa", "mshukiwa", "wamenaswa", "amenaswa",
      // Sheng
      "wakora", "mkora", "kuibiwa simu", "kunyakuliwa", "mbogi", "mbogi genje", "kuchomwa", "kuuwawa", "mob$", "mobs$", "kumalizwa",
    ],
    actors: [
      // Gangs named in the Interior Ministry gazette lists (2016, 2025) and the NCRC 2025 survey of 309 gangs
      "gaza gang", "gaza family", "gaza boys", "superpower gang", "superpower boys", "42 brothers", "40 brothers", "17 brothers", "11 brothers", "wakali kwanza", "wakali wao",
      "wakali pili", "panga boys", "panga boyz", "squad chafu", "gang chafu", "chafu squad", "mungiki", "confirm gang", "confirm group", "mauki", "wafaransa", "wa tz", "mwa tz",
      "msafi kwanza", "eastlando", "five fingers", "team kazoo", "team kazo", "jeshi la ala", "jeshi ya allah", "taliban gang", "j10", "team mashamba", "tia nazi",
      "wajukuu wa nyanya", "wajukuu wa bibi", "lemi gang", "lemy gang", "koita", "mbogi genje", "mbogi mawe", "swat gang", "sungusungu", "sungu sungu", "chinkororo",
      "amachuma", "angola msumbiji", "ebusakami", "spartan gang", "bulunda boyz", "lomayan", "team russia", "matopeni mafia", "usiku sacco", "brixton silent",
      "colombia candy", "tokyo mafia", "team mbogi", "mujahedeen gang", "empire gang", "military gang", "kitimboni", "zoza nation", "chaka to chaka", "maandani",
      "b13 gang", "mawoza", "wachokozi", "woza", "darfur gang", "ofunyu jerusalem", "china squad", "dimboa", "katalang", "g-unit", "jeshi ya rasia", "nkomori",
      "kamagira", "barsuliek", "kabaridi", "t9 gang", "trouble monkey brothers", "team somba", "kaburi moja", "siafu gang", "young killers", "young mulas", "young turks",
      "vijana wa labour", "vijiweni boys", "watalia", "wasasi", "ya moto", "kenda kenda", "lipa kwanza", "jikoni boys", "jimba lords", "egypt boys", "eleven crazy",
      "corner stars", "culture boys", "cool base", "chunga chunga", "chini ya mnazi", "g15", "kawangware boys", "kisoda crew", "kaganalau", "vietnam gang",
      // criminal networks and actors
      "boda boda gang", "boda boda thugs", "carjackers", "conmen", "wash wash", "drug barons", "drug lords", "cartels", "smuggling ring",
      "trafficking ring", "poachers", "rustlers", "police imposters", "fake kdf officers",
    ],
    kenya: [
      "boda boda", "matatu", "tuktuk", "tuk-tuk", "estate", "informal settlement", "slum", "kibera", "mathare", "dandora", "kayole", "eastleigh", "githurai", "kasarani",
      "huruma", "korogocho", "mukuru", "kawangware", "kangemi", "pipeline", "embakasi", "umoja", "kariobangi", "majengo", "kisauni", "likoni", "mtwapa", "bamburi",
      "changamwe", "nyali", "old town", "kongowea", "manyatta", "nyalenda", "obunga", "kondele", "ahero", "rongai", "ongata rongai", "kitengela", "juja", "ruiru", "thika",
      "githunguri", "kiambu road", "thika road", "mombasa road", "waiyaki way", "southern bypass", "eastern bypass", "naivasha", "nakuru", "london estate", "kaptembwo",
      "eldoret", "langas", "huruma eldoret", "yala river", "river yala", "kinale forest", "shakahola", "good news international", "fichua kwa dci", "dci kenya",
      "the dci", "ocs", "ocpd", "sub-county police commander", "county police commander", "police said", "police report", "fichua", "nps statement",
    ],
    searches: [
      'robbery OR robbed OR robbers OR "armed robbery" OR carjacking OR burglary OR theft OR "break-in"',
      'murdered OR stabbed OR "hacked to death" OR "shot dead" OR "body found" OR "body dumped" OR lynched OR "mob justice"',
      'rape OR defilement OR femicide OR "gender-based violence" OR "sexual assault" OR "domestic violence" OR "killed his wife"',
      'kidnapped OR abducted OR ransom OR "missing person" OR "found dead" OR "decomposing body" OR "bodies retrieved"',
      'bhang OR heroin OR "drug trafficking" OR "illicit brew" OR changaa OR smuggling OR contraband OR "human trafficking"',
      'gang OR "criminal gang" OR thugs OR "boda boda" OR conmen OR "police imposters" OR "wash wash" OR extortion',
      'arson OR torched OR witchcraft OR "ritual killing" OR cult OR poaching OR "illegal firearms" OR "escaped from custody"',
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  security_forces: {
    label: "Security forces action",
    covers: "What police, military, wildlife and reservist forces do: operations, raids, arrests, seizures, recoveries of bodies, weapons and stolen property, shootings and killings by security forces, use of force on crowds, curfews and deployments, and security force crime and abuse (extrajudicial killing, disappearance, torture). Afrilens sector SECURITY FORCES; ACLED arrests, disrupted weapons use, excessive force.",
    terms: [
      // operations
      "security operation", "multi-agency operation", "multi-agency security", "crackdown", "clampdown", "swoop", "dragnet", "manhunt", "hunt for", "pursuit",
      "combing operation", "mop-up", "flush out", "flushing out", "sweep", "raid", "raided", "police raid", "dawn raid", "night raid", "ground operation", "air operation",
      "aerial surveillance", "patrol", "patrols", "foot patrol", "checkpoint", "roadblock", "road block", "cordon", "cordoned off", "sealed off", "lockdown", "curfew",
      "dusk-to-dawn", "dusk to dawn", "disarmament", "forceful disarmament", "voluntary disarmament", "surrender of firearms", "firearms surrendered", "amnesty",
      "deployed", "deployment", "reinforcements", "additional officers", "security beefed up", "beefed up security", "heightened security", "high alert", "on high alert",
      "security meeting", "security team", "county security committee", "gazetted", "disturbed and dangerous", "no-go zone", "intelligence-led", "foiled", "thwarted",
      "repulsed", "neutralised", "neutralized", "eliminated",
      // arrests and judicial
      "arrested", "arrest", "arrests", "nabbed", "netted", "apprehended", "detained", "detention", "in custody", "held in custody", "taken into custody", "remanded",
      "arraigned", "charged", "custodial", "booked", "rounded up", "mass arrests", "detained without charge", "habeas corpus", "released on bond", "released on bail",
      // seizures and recoveries
      "seized", "seizure", "confiscated", "impounded", "recovered", "recovery of", "firearms recovered", "rifles recovered", "ak-47", "g3 rifle", "ammunition recovered",
      "rounds of ammunition", "weapons cache", "arms cache", "explosives recovered", "grenades recovered", "stolen livestock recovered", "livestock recovered",
      "stolen vehicle recovered", "stolen goods recovered", "drugs seized", "contraband seized", "body recovered", "bodies recovered", "rescued", "rescue",
      // use of force
      "police shot", "police shoot", "shot by police", "killed by police", "police killed", "police shooting", "officer shot", "shot dead by police", "fatally shot",
      "gunned down by police", "shot in the leg", "live bullets", "live rounds", "warning shots", "rubber bullets", "teargas", "tear gas", "tear-gas", "water cannon",
      "baton", "batons", "whipped", "beaten by police", "police brutality", "excessive force", "disproportionate force", "dispersed", "disperse",
      // abuse and accountability
      "extrajudicial", "extra-judicial", "extrajudicial killing", "summary execution", "enforced disappearance", "forced disappearance", "disappeared", "abducted by police",
      "abducted by people in police", "taken by men in plain clothes", "plain-clothes officers", "unmarked car", "torture", "tortured", "police custody death",
      "died in police custody", "killer cop", "rogue officer", "rogue police", "corrupt officers", "bribe", "bribery", "police officer arrested", "officer charged",
      "officers interdicted", "interdicted", "ipoa", "investigat", "probe", "inquest", "post-mortem", "autopsy", "accountability", "impunity",
      // attacks on forces
      "police officer killed", "officer killed", "officers killed", "soldier killed", "soldiers killed", "police station attacked", "police post attacked", "police camp",
      "police vehicle", "patrol vehicle", "attack on police", "police ambushed", "officers ambushed", "reservist killed", "ranger killed",
      // security force crime
      "officer robbed", "police officer robbery", "officer killed his", "cop kills", "police officer shoots", "shot his colleague", "accidental discharge", "misfire",
      "officer commits suicide", "murder-suicide", "suicide",
    ],
    swahili: [
      "polisi", "maafisa wa polisi", "afisa wa polisi", "askari polisi", "askari", "wanajeshi", "jeshi", "operesheni", "msako", "msako mkali", "kamatwa", "wamekamatwa",
      "alikamatwa", "kukamatwa", "wametiwa mbaroni", "mbaroni", "kizuizini", "kuzuiliwa", "rumande", "mahakamani", "kufikishwa mahakamani", "silaha", "bunduki",
      "risasi", "zilinaswa", "zimenaswa", "kunaswa", "walinasa", "mifugo iliyoibwa", "kurejeshwa", "kupigwa risasi", "aliuawa na polisi", "kuuawa na polisi",
      "gesi ya kutoa machozi", "vitoa machozi", "kutawanya", "kutawanywa", "ukatili wa polisi", "kutoweka", "kutekwa", "watekaji", "kafyu", "amri ya kutotoka nje",
      "doria", "kizuizi cha barabarani", "kunyang'anywa silaha", "upokonyaji silaha", "maafisa wa usalama", "vyombo vya usalama", "kamati ya usalama", "machifu",
      "naibu chifu", "wazee wa nyumba kumi", "nyumba kumi",
    ],
    actors: [
      "national police service", "nps", "kenya police", "kenya police service", "administration police", "aps", "ap officers", "general service unit", "gsu",
      "rapid deployment unit", "rdu", "anti-stock theft unit", "astu", "border police unit", "bpu", "anti-terrorism police unit", "atpu", "special operations group", "sog",
      "special service unit", "ssu", "critical infrastructure protection unit", "cipu", "rural border patrol unit", "rbpu", "diplomatic police", "tourism police",
      "traffic police", "railways police", "marine police", "airport police", "directorate of criminal investigations", "dci", "flying squad", "special crime prevention unit",
      "scpu", "serious crimes unit", "homicide detectives", "national intelligence service", "nis", "kenya defence forces", "kdf", "kenya army", "kenya navy",
      "kenya air force", "special forces", "rangers", "kenya wildlife service", "kws", "kenya forest service", "kfs", "forest rangers", "national police reservists", "npr",
      "police reservists", "kenya police reservists", "kpr", "home guards", "county enforcement", "county askaris", "kanjo", "national youth service", "nys",
      "national government administration officers", "ngao", "county commissioner", "deputy county commissioner", "assistant county commissioner", "chief",
      "assistant chief", "ocs", "ocpd", "dcio", "inspector general", "ig kanja", "interior cabinet secretary", "interior cs", "kenya coast guard service", "kcgs",
      "kenya prisons service", "prison warders", "ipoa", "independent policing oversight authority", "knchr", "missing voices",
    ],
    kenya: [
      "operation maliza uhalifu", "omu", "operation linda boni", "operation amani boni", "operation linda nchi", "operation usalama watch",
      "chemolingot", "kirimon", "kapedo", "kerio valley", "disturbed and dangerous", "dusk-to-dawn curfew",
      "shoot-to-kill", "shoot to kill", "zero tolerance", "crime hotspot", "nyumba kumi", "fichua kwa dci", "occurrence book", "ob number", "gazette notice",
    ],
    searches: [
      'police OR "security forces" OR crackdown OR "security operation" OR raid OR "multi-agency" OR deployed OR curfew',
      'arrested OR nabbed OR "in custody" OR arraigned OR detained OR suspects OR "police said" OR seized',
      '"shot dead by police" OR "killed by police" OR "police shooting" OR extrajudicial OR "enforced disappearance" OR "police brutality"',
      'recovered OR "firearms recovered" OR ammunition OR "rifles" OR "livestock recovered" OR "drugs seized" OR "body recovered"',
      'teargas OR "rubber bullets" OR "live bullets" OR "water cannon" OR dispersed OR IPOA OR KNCHR OR "officer killed"',
      '"police reservists" OR KDF OR GSU OR "Operation Maliza Uhalifu" OR disarmament OR "disturbed and dangerous" OR KWS',
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  terrorism_aog: {
    label: "Terrorism / armed opposition groups (AOG)",
    covers: "Attacks, plots, cells, recruitment and movements of terrorist and armed opposition groups: IEDs and explosives, grenade and complex attacks, ambushes on security forces, attacks on civilians, kidnappings, radicalisation and returnees, and the operations against them. Afrilens sector AOG.",
    terms: [
      "terror", "terrorism", "terrorist", "terrorists", "terror attack", "terror suspect", "terror suspects", "terror cell", "terror plot", "terror network", "terror financing",
      "terrorist financing", "militant", "militants", "jihadist", "jihadists", "jihad", "extremist", "extremists", "violent extremism", "radicalis", "radicaliz",
      "radicalised", "radicalized", "recruit", "recruitment", "recruiter", "recruits", "returnee", "returnees", "foreign fighter", "sleeper cell", "underground cell",
      "insurgent", "insurgency", "armed opposition", "armed group", "aog", "rebel", "rebels", "rebellion", "secession", "secessionist", "separatist", "insurrection",
      "ied", "improvised explosive device", "explosive device", "roadside bomb", "roadside explosive", "landmine", "planted explosive", "explosive-laden", "vbied",
      "car bomb", "suicide bomb", "suicide bomber", "suicide vest", "grenade", "grenade attack", "hand grenade", "explosives", "detonat", "detonation", "controlled explosion",
      "defused", "bomb disposal", "explosive ordnance disposal", "eod", "explosion", "blast", "complex attack", "coordinated attack", "simultaneous attacks", "gun attack",
      "armed attack", "mass shooting", "hostage", "hostage-taking", "siege", "beheaded", "beheading", "execution", "abducted", "kidnapped", "abduction of", "foreign national",
      "aid workers abducted", "doctors abducted", "quarry workers", "bus attack", "attack on a bus", "attack on a school", "attack on a church", "attack on a mosque",
      "telecommunication mast", "mast destroyed", "safaricom mast", "communication mast", "base attacked", "camp attacked", "police post attacked", "attack on police",
      "ambushed", "ambush", "overrun", "propaganda", "claimed responsibility", "claim of responsibility", "statement claiming", "fatwa", "caliphate", "hisbah", "zakat",
      "illegal taxation", "militant taxation", "safe haven", "hideout", "training camp", "infiltration", "infiltrated", "porous border", "sightings", "probing attack",
      "counter-terrorism", "counterterrorism", "anti-terror", "anti-terrorism", "terror alert", "travel advisory", "security advisory", "deradicalis", "deradicaliz",
      "amnesty for returnees",
    ],
    swahili: [
      "ugaidi", "gaidi", "magaidi", "wanamgambo", "wanamgambo wa al-shabaab", "al-shabaab", "alshabaab", "kilipuzi", "vilipuzi", "kilipuzi kilichotegwa", "bomu",
      "mabomu", "guruneti", "mlipuko", "kulipuka", "shambulizi la kigaidi", "shambulio la kigaidi", "wapiganaji", "itikadi kali", "msimamo mkali", "kusajiliwa",
      "kuwasajili", "vijana kusajiliwa", "msitu wa boni", "mateka", "kutekwa nyara", "kuvamiwa", "wavamizi", "wanamgambo walivamia",
    ],
    actors: [
      "al-shabaab", "al-shabab", "al shabaab", "alshabaab", "harakat al-shabaab al-mujahideen", "hsm", "shabaab", "jaysh ayman", "jeysh ayman", "amniyat", "amniyaat",
      "al-hijra", "al hijra", "muslim youth centre", "myc", "ansar muslim youth centre", "amyc", "islamic state", "isis", "isil", "daesh", "islamic state somalia",
      "is-somalia", "isis-somalia", "islamic state somalia province", "iscap", "al-qaeda", "al qaeda", "aqap", "jabha east africa", "east africa jihad",
      "mombasa republican council", "mrc", "pwani si kenya", "sabaot land defence force", "sldf", "oromo liberation army", "ola", "olf-shane", "shene", "onlf",
      "lord's resistance army", "adf", "allied democratic forces", "khawaarij", "khawarij",
    ],
    kenya: [
      "boni forest", "lamu", "mpeketoni", "kibaoni", "witu", "hindi", "bodhei", "basuba", "kiunga", "ishakani", "milimani", "baure", "sankuri", "mangai", "mararani",
      "kolbiyow", "badada", "ijara", "hulugho", "masalani", "fafi", "dadaab", "liboi", "garissa", "garissa university", "mandera", "el wak", "elwak", "lafey", "arabia",
      "fino", "qarsa", "quraqura", "wante", "bulla hawa", "banisa", "rhamu", "takaba", "wajir", "tarbaj", "kotulo", "konton", "bute", "dhamasa", "eldas", "khorof harar",
      "manda bay", "camp simba", "westgate", "dusitd2", "dusit", "mpeketoni attack", "garissa university attack", "mandera quarry", "linda boni",
      "amani boni", "atpu", "terror suspects arraigned", "somalia-bound", "travelling to somalia", "crossing into somalia", "joining al-shabaab",
    ],
    searches: [
      'al-Shabaab OR "Al Shabaab" OR terrorists OR militants OR "terror attack" OR "terror suspect" OR jihadist',
      'IED OR "improvised explosive" OR "explosive device" OR "roadside bomb" OR grenade OR explosives OR landmine',
      'ambush OR "attack on police" OR "police post" OR "security officers killed" OR "camp attacked" OR "mast destroyed"',
      'radicalisation OR recruitment OR returnees OR "sleeper cell" OR ATPU OR "anti-terror" OR "terror plot"',
      '"Boni forest" OR Mandera OR "El Wak" OR Lafey OR Garissa OR Dadaab OR Wajir OR Lamu OR Kiunga OR Basuba',
      '"Islamic State" OR ISIS OR "Jaysh Ayman" OR Amniyat OR "Al-Hijra" OR "Mombasa Republican Council" OR MRC',
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  intercommunal: {
    label: "Tribal / intercommunal violence",
    covers: "Violence between communities, clans and ethnic groups: cattle raids and counter-raids, revenge killings, border and boundary clashes, land, water and pasture conflict, herder–farmer violence, clan clashes, and the displacement and peace efforts around them. Afrilens sector TRIBAL; UCDP non-state conflicts.",
    terms: [
      "intercommunal", "inter-communal", "intercommunity", "inter-community", "communal clash", "communal violence", "community clash", "communities clash", "ethnic clash",
      "ethnic clashes", "ethnic violence", "ethnic tension", "ethnic conflict", "inter-ethnic", "interethnic", "tribal clash", "tribal clashes", "tribal violence",
      "tribal tension", "tribal conflict", "clan clash", "clan clashes", "clan conflict", "clan violence", "inter-clan", "interclan", "clan militia", "clan fighters",
      "sub-clan", "subclan", "border clash", "border clashes", "border dispute", "boundary dispute", "boundary row", "border conflict", "county border", "border tension",
      "cattle raid", "cattle raids", "cattle raiding", "cattle rustling", "livestock raid", "stock theft", "raiders", "rustlers", "raided", "counter-raid", "retaliatory raid",
      "retaliation", "retaliatory attack", "revenge attack", "revenge killing", "reprisal", "tit-for-tat", "avenge", "vendetta", "feud", "blood feud", "cycle of violence",
      "herders", "herder", "pastoralist", "pastoralists", "pastoral conflict", "herders clash", "farmers and herders", "herder-farmer", "grazing", "grazing land",
      "pasture", "pastures", "watering point", "water point", "water dispute", "resource conflict", "resource-based conflict", "competition over", "land dispute",
      "land conflict", "land clashes", "land row", "land invasion", "squatters", "evicted", "settlement", "ancestral land", "community land", "conservancy",
      "conservancies", "dowry", "moran", "morans", "warriors", "armed herders", "armed youths", "armed men", "bandit", "bandits", "banditry", "bandit attack",
      "highway banditry", "bandits ambushed", "homes torched", "manyattas torched", "houses torched", "villages torched", "displaced", "displacement", "fled their homes",
      "abandoned homes", "schools closed", "school closed", "peace meeting", "peace caravan", "peace deal", "peace accord", "elders", "council of elders", "reconciliation",
      "cohesion", "ncic", "hate speech", "incitement", "ethnic profiling", "ethnic animosity", "eviction", "chased away", "migration", "drought-related conflict",
    ],
    swahili: [
      "mapigano ya kikabila", "ukabila", "kikabila", "jamii mbili", "jamii", "mapigano ya kijamii", "uhasama", "mzozo wa ardhi", "mgogoro wa ardhi", "mzozo wa mpaka",
      "mpakani", "wizi wa mifugo", "uvamizi wa mifugo", "wezi wa mifugo", "mifugo", "ng'ombe", "malisho", "lisha mifugo", "maji", "kisasi", "kulipiza kisasi",
      "wavamizi", "majangili", "ujangili", "wafugaji", "wakulima", "wazee", "mkutano wa amani", "maridhiano", "kuhama", "wamehama", "kutoroka makwao",
    ],
    actors: [
      // Communities named as actors in the Afrilens database and UCDP's Kenyan non-state dyads
      "pokot", "turkana", "samburu", "marakwet", "tugen", "ilchamus", "il chamus", "njemps", "keiyo", "borana", "gabra", "burji", "rendille", "degodia", "garre", "gare$",
      "ajuran", "murulle", "ogaden", "ogadeni", "aulihan", "abdwak", "abduwak", "sakuye", "orma", "pokomo", "wardei", "wardey", "maasai", "masai", "kipsigis", "kuria",
      "kisii", "abagusii", "luo", "luhya", "kalenjin", "nandi", "sabaot", "bukusu", "teso", "iteso", "meru", "tharaka", "kamba", "somali", "toposa", "nyangatom",
      "merille", "daasanach", "dassanech", "karamojong", "dodoth", "matheniko", "jie$", "turkana raiders", "pokot raiders", "samburu morans", "borana militia",
      "gabra militia", "orma militia", "pokomo militia", "kuria warriors",
    ],
    kenya: [
      "kerio valley", "tiaty", "baringo north", "baringo south", "marakwet east", "west pokot", "pokot east", "pokot central", "turkana south", "turkana east",
      "turkwel", "kainuk", "kapedo", "silale", "lomelo", "nadome", "nakwamoru", "suguta", "baragoi", "samburu north", "samburu east", "laikipia north", "laikipia west",
      "rumuruti", "ol moran", "mukogodo", "kirimon", "isiolo north", "kom$", "kulamawe", "merti", "garbatulla", "moyale", "sololo", "forole", "dukana", "turbi",
      "marsabit", "saku", "north horr", "loiyangalani", "illeret", "todonyang", "kibish", "tana river", "tana delta", "tarasaa", "garsen", "bangale", "madogo", "hola",
      "kisii-transmara border", "kisii-narok border", "transmara", "trans mara", "ang'ata barikoi", "angata barikoi", "kuria-kipsigis", "kuria west", "kuria east",
      "migori", "nyamira-kericho border", "sotik-borabu border", "sondu", "kisumu-kericho border", "muhoroni", "chemelil", "kisumu-nandi border", "kopere", "songhor",
      "kakamega-nandi border", "vihiga-nandi border", "mt elgon", "mount elgon", "cheptais", "chepyuk", "narok", "nyakweri forest", "mau forest", "enoosupukia",
      "wajir-mandera border", "garre-degodia", "degodia-garre", "borana-gabra", "pokot-turkana", "pokot-marakwet", "turkana-samburu", "orma-pokomo", "kuria-maasai",
    ],
    searches: [
      'intercommunal OR "inter-communal" OR "ethnic clashes" OR "tribal clashes" OR "clan clashes" OR "border clashes" OR "communal violence"',
      '"cattle rustling" OR "cattle raid" OR rustlers OR raiders OR "stolen livestock" OR "livestock theft" OR bandits OR banditry',
      '"revenge attack" OR retaliation OR reprisal OR "revenge killing" OR "land dispute" OR "boundary dispute" OR "grazing land" OR pasture',
      'Pokot OR Turkana OR Samburu OR Marakwet OR Borana OR Gabra OR Degodia OR Garre OR Orma OR Pokomo',
      '"Kerio Valley" OR Tiaty OR Kapedo OR Baragoi OR Moyale OR Turkwel OR "Tana River" OR Transmara OR "Kisii-Transmara"',
      '"peace meeting" OR NCIC OR displaced OR "homes torched" OR "schools closed" OR herders OR pastoralists',
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  protest: {
    label: "Protests / demonstrations",
    covers: "Demonstrations, marches, strikes, sit-ins and riots, whether peaceful, met with force, or violent; the policing of them and their aftermath (arrests, deaths, injuries, looting, burning). ACLED Protests and Riots: peaceful protest, protest with intervention, excessive force against protesters, violent demonstration, mob violence.",
    terms: [
      "protest", "protests", "protesters", "protestors", "protested", "protesting", "demonstration", "demonstrations", "demonstrators", "demonstrated", "demos$", "demo$",
      "march", "marched", "marchers", "procession", "rally", "rallies", "picket", "picketing", "picketed", "sit-in", "sit in", "occupy", "boycott", "stayaway", "stay-away",
      "shutdown", "go-slow", "strike", "strikes", "striking", "industrial action", "walkout", "walked out", "downed tools", "down tools", "work stoppage",
      "riot", "riots", "rioting", "rioters", "unrest", "civil unrest", "civil disorder", "public disorder", "chaos", "chaotic", "pandemonium", "running battles",
      "running battle", "cat-and-mouse", "clashed with police", "clashes with police", "confrontation", "stand-off", "standoff", "barricade", "barricades", "barricaded",
      "blocked roads", "blocked the road", "road blocked", "bonfires", "lit bonfires", "burning tyres", "burnt tyres", "stones", "stoned", "stone-throwing", "pelted",
      "looting", "looted", "looters", "vandalised", "vandalized", "smashed", "set ablaze", "torched", "stormed", "stormed parliament", "storming", "invaded", "petition",
      "petitioned", "grievances", "outrage", "anger", "angry residents", "irate", "uproar", "agitation", "activists", "activist", "human rights defenders", "civil society",
      "teargas", "tear gas", "lobbed teargas", "rubber bullets", "water cannon", "live ammunition", "dispersed", "disperse", "crowd control", "riot police", "anti-riot",
      "protester killed", "protesters killed", "protester shot", "shot during protests", "injured during protests", "arrested during protests", "abducted protesters",
      "commemoration", "anniversary", "memorial march", "vigil", "candlelight vigil", "mass action", "civil disobedience", "general strike", "national strike", "cost of living",
      "tax protests", "finance bill", "anti-government", "anti-tax", "anti-finance bill", "police brutality protest", "justice for", "students protest", "student unrest",
      "school unrest", "school fire", "dormitory fire", "students strike", "traders protest", "hawkers", "evictions protest", "demolitions", "demolition", "residents protest",
      "boda boda protest", "matatu strike", "transport strike", "fuel prices", "doctors strike", "nurses strike", "teachers strike", "lecturers strike", "workers strike",
      "union", "unions", "kuppet", "knut", "kmpdu", "uasu", "cotu",
    ],
    swahili: [
      "maandamano", "waandamanaji", "kuandamana", "waliandamana", "mgomo", "mgomo baridi", "kugoma", "wanagoma", "walimu wagoma", "madaktari wagoma", "ghasia", "vurugu",
      "fujo", "machafuko", "vitoa machozi", "gesi ya kutoa machozi", "polisi wa kuzuia ghasia", "kutawanya", "waliotawanywa", "mawe", "kuwarushia mawe", "kuchoma magurudumu",
      "kufunga barabara", "barabara zilifungwa", "uporaji", "kupora maduka", "maduka yaliporwa", "hasira", "wakazi wenye hasira", "malalamiko", "kulalamika",
      "haki kwa", "tunataka haki", "saba saba", "maandamano ya amani",
    ],
    actors: [
      "gen z", "genz", "gen-z", "gen z protesters", "gen zs", "youths", "students", "university students", "comrades", "boda boda operators", "matatu operators", "traders",
      "hawkers", "teachers", "doctors", "nurses", "clinical officers", "lecturers", "workers", "farmers", "tea farmers", "sugarcane farmers", "dairy farmers", "fishermen",
      "residents", "activists", "human rights defenders", "law society of kenya", "lsk", "amnesty kenya", "katiba institute", "okoa uchumi", "opposition supporters",
      "azimio", "odm supporters", "linda mwananchi", "united opposition", "kuppet", "knut", "kmpdu", "uasu", "cotu", "kepsa", "matatu owners association", "goons",
    ],
    kenya: [
      "saba saba", "june 25", "gen z protests", "anti-finance bill", "finance bill 2024", "finance bill 2025", "finance bill 2026", "rejectfinancebill", "occupyparliament",
      "occupy parliament", "rutomustgo", "ruto must go", "maandamano mondays", "cbd", "nairobi cbd", "kencom", "harambee avenue", "parliament road", "moi avenue",
      "kimathi street", "tom mboya street", "kenyatta avenue", "city hall", "githurai", "githurai 45", "rongai", "kitengela", "ngong", "kangemi", "kawangware", "kibera",
      "mathare", "kondele", "kisumu", "nakuru", "eldoret", "mombasa", "nyeri", "kericho", "kisii", "kakamega", "embu", "meru", "machakos", "kajiado", "homa bay", "migori",
    ],
    searches: [
      'protest OR protesters OR demonstrations OR demonstrators OR maandamano OR march OR picketing OR "sit-in"',
      'teargas OR "tear gas" OR "rubber bullets" OR "water cannon" OR dispersed OR "running battles" OR "riot police"',
      'riot OR rioting OR unrest OR looting OR barricades OR "burning tyres" OR "blocked roads" OR stormed',
      'strike OR "industrial action" OR "downed tools" OR "go-slow" OR "doctors strike" OR "teachers strike" OR "matatu strike"',
      '"Gen Z" OR "Saba Saba" OR "Finance Bill" OR "Occupy" OR "Ruto Must Go" OR "cost of living" OR "police brutality"',
      '"protester killed" OR "protesters shot" OR "arrested during protests" OR "abducted protesters" OR "students protest" OR "school unrest"',
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  political_violence: {
    label: "Politically motivated violence",
    covers: "Violence and intimidation for political ends: attacks on politicians, candidates, officials and their supporters, rally and campaign violence, hired goons, election-related violence (nominations, by-elections, polling, tallying, post-election), assassinations and plots, abductions and disappearances of critics, attacks on journalists, hate speech and incitement. Afrilens sector POLITICS; ACLED political violence with political actors.",
    terms: [
      "political violence", "politically motivated", "politically instigated", "election violence", "electoral violence", "election-related violence", "poll violence",
      "pre-election violence", "post-election violence", "pev", "campaign violence", "rally violence", "rally attacked", "rally disrupted", "disrupted rally", "chaos at rally",
      "chaos rocked", "chaos erupted", "violence erupted", "pandemonium", "heckled", "heckling", "booed", "jeered", "stoned", "pelted with stones", "convoy attacked",
      "motorcade attacked", "car stoned", "vehicle torched", "teargas at rally", "teargassed", "rally teargassed", "meeting disrupted", "church service disrupted",
      "funeral chaos", "funeral disrupted", "goons", "hired goons", "hired youths", "paid youths", "political goons", "political gangs", "militias", "political militia",
      "bodyguards attacked", "supporters clash", "rival supporters", "rival camps", "party supporters", "opposition supporters", "ruling party supporters",
      "assassination", "assassinated", "assassination attempt", "attempted assassination", "assassination plot", "plot to kill", "death threats", "threatened", "intimidation",
      "voter intimidation", "harassment", "politician shot", "mp shot", "mca shot", "mca killed", "mp attacked", "governor attacked", "senator attacked", "aspirant attacked",
      "aspirant killed", "candidate attacked", "candidate killed", "official attacked", "chief killed", "administrator attacked", "attack on journalists", "journalists attacked",
      "journalist assaulted", "journalist abducted", "media attacked", "press freedom", "abduction", "abducted", "abductions", "enforced disappearance", "disappeared",
      "missing activist", "activist abducted", "blogger abducted", "critic abducted", "influencer abducted", "dissent", "dissidents", "critics", "crackdown on dissent",
      "torture", "unlawful detention", "secret detention", "safe house", "hate speech", "incitement", "inciting violence", "ethnic incitement", "tribal remarks", "divisive",
      "ethnic profiling", "propaganda", "disinformation", "election", "elections", "by-election", "by election", "primaries", "party primaries", "nominations",
      "nomination chaos", "polling station", "polling stations", "ballot", "ballot boxes", "ballot papers", "vote rigging", "rigging", "tallying", "tallying centre",
      "returning officer", "election officials attacked", "iebc officials", "iebc office", "voter registration", "voter bribery", "vote buying", "election results",
      "disputed election", "contested results", "impeachment", "county assembly chaos", "assembly chaos", "mcas fight", "chaos in the house", "parliament chaos",
      "succession", "power struggle", "political rivalry", "political tension", "political temperature", "coup plot", "treason", "sedition", "terror charges for protesters",
      "state-sponsored", "state sponsored", "government-sponsored", "goon economy", "muscle for hire",
    ],
    swahili: [
      "vurugu za kisiasa", "ghasia za kisiasa", "vurugu za uchaguzi", "uchaguzi", "uchaguzi mdogo", "kura", "vituo vya kupigia kura", "wizi wa kura", "ulaghai wa kura",
      "wahuni", "vijana wa kukodiwa", "vijana waliokodiwa", "magenge ya kisiasa", "mkutano wa kisiasa", "mkutano ulivurugwa", "kurushiwa mawe", "msafara", "msafara ulishambuliwa",
      "chuki", "matamshi ya chuki", "uchochezi", "kuchochea", "kutekwa nyara", "kutoweka", "wanaharakati", "mwanaharakati", "mwanablogu", "mwandishi wa habari",
      "waandishi wa habari walishambuliwa", "kuuawa kwa", "jaribio la mauaji", "njama ya kuua", "vitisho", "kutishiwa",
    ],
    actors: [
      "uda", "united democratic alliance", "odm", "orange democratic movement", "kenya kwanza", "azimio", "azimio la umoja", "united opposition", "dcp",
      "democracy for citizens party", "wiper", "jubilee", "dap-k", "ford kenya", "anc", "kanu", "linda mwananchi", "linda katiba", "iebc",
      "independent electoral and boundaries commission", "ncic", "national cohesion and integration commission", "orpp", "registrar of political parties",
      "ppdt", "mcas", "mca", "mps", "mp$", "senator", "governor", "aspirant", "aspirants", "candidate", "candidates", "party officials", "agents", "campaign team",
      "bloggers", "influencers", "journalists", "activists", "human rights defenders", "goons", "youths", "hired goons",
    ],
    kenya: [
      "2027 general election", "2027 polls", "august 2027", "ol kalou by-election", "by-election violence", "homa bay rally", "kisumu rally", "nyeri rally", "embu violence", "kamukunji grounds", "jacaranda grounds", "kibra", "kasarani", "state house", "statehouse",
      "post-election violence 2007", "2007/08 violence", "pev 2007",
    ],
    searches: [
      '"political violence" OR "election violence" OR "rally attacked" OR "chaos at rally" OR "rally disrupted" OR goons OR "hired goons"',
      '"convoy attacked" OR heckled OR stoned OR "supporters clash" OR "rival supporters" OR "teargas at rally" OR "funeral chaos"',
      'abducted OR abduction OR "enforced disappearance" OR "activist abducted" OR "blogger abducted" OR "journalist attacked"',
      '"hate speech" OR incitement OR NCIC OR "ethnic incitement" OR "death threats" OR "assassination" OR "plot to kill"',
      '"by-election" OR primaries OR nominations OR "polling station" OR IEBC OR "vote rigging" OR tallying OR "election officials"',
      '(MCA OR MP OR aspirant OR candidate OR governor OR senator) (attacked OR shot OR killed OR assaulted OR threatened)',
    ],
  },
};

export const INCIDENT_CATEGORIES = Object.keys(INCIDENT_KEYWORDS) as IncidentCategory[];

// The full Kenyan name lists (kenyaNames.ts) join each category's actors, once each.
const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());
const addActors = (c: IncidentCategory, xs: string[]) => {
  INCIDENT_KEYWORDS[c].actors = [...new Set([...INCIDENT_KEYWORDS[c].actors, ...lower(xs)])];
};
addActors("crime", GANGS);
addActors("terrorism_aog", ARMED_GROUPS);
addActors("conflict", ARMED_GROUPS.filter((g) => /militia|raiders|army|forces|police|darawiish|liberation|onlf|ras kamboni/i.test(g)));
addActors("intercommunal", COMMUNITIES);
addActors("political_violence", PARTIES);
addActors("security_forces", BODIES);

/** Gang names that are ordinary words or phrases ("Elite", "Beasts", "Seven Lions") count only as "<name> gang". */
const GANG_SET = new Set(lower(GANGS));
const DISTINCTIVE = new Set(lower(DISTINCTIVE_GANGS));

/** Every word of a category, all kinds together. */
export function categoryWords(category: IncidentCategory): string[] {
  const k = INCIDENT_KEYWORDS[category];
  return [...k.terms, ...k.swahili, ...k.actors, ...k.kenya];
}

/** Every word of every category, once each, lower-cased. */
export function allIncidentWords(): string[] {
  return [...new Set(INCIDENT_CATEGORIES.flatMap(categoryWords).map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 2))];
}

/**
 * Words kept for searching and for the keyword page, but not used on their own to decide that a headline is worth
 * reading: alone they are mostly ordinary news ("March", "election results", "union", "patrol", "fraud", "elders").
 * Searches still pair them with a place and run them, and the reader still sees them in articles it reads.
 */
const GATE_EXCLUDE = new Set(
  [
    "march", "marched", "rally", "rallies", "engagement", "engaged", "advance", "advancing", "technical", "tank$", "tanks$", "recruit", "recruitment", "recruiter", "recruits",
    "withdrew", "withdrawal", "retreat", "mobilisation", "mobilization", "deployment", "deployed", "settlement", "union", "unions", "kuppet", "knut", "kmpdu", "uasu", "cotu",
    "petition", "petitioned", "grievances", "anger", "outrage", "activists", "activist", "civil society", "human rights defenders", "vigil", "anniversary", "commemoration",
    "cost of living", "finance bill", "fuel prices", "boycott", "election", "elections", "primaries", "party primaries", "nominations", "ballot", "ballot papers",
    "voter registration", "election results", "impeachment", "succession", "power struggle", "political rivalry", "political temperature", "propaganda", "disinformation",
    "critics", "dissent", "dissidents", "harassment", "threatened", "fraud", "scam", "scammers", "counterfeit", "forgery", "forged", "hacking", "hacked account",
    "money laundering", "pyramid scheme", "ponzi", "atm", "m-pesa", "mpesa", "khat", "dowry", "investigat", "probe", "accountability", "bribe", "bribery", "impunity",
    "patrol", "patrols", "security meeting", "security team", "county security committee", "gazetted", "amnesty", "rescue", "rescued", "suicide", "autopsy", "inquest",
    "released on bond", "released on bail", "habeas corpus", "custodial", "booked", "charged", "elders", "council of elders", "reconciliation", "cohesion", "migration",
    "pasture", "pastures", "grazing", "community land", "ancestral land", "conservancy", "conservancies", "settlement", "anger", "uproar", "agitation", "standoff", "stand-off",
    "confrontation", "chief", "assistant chief", "county commissioner", "deputy county commissioner", "assistant county commissioner", "inspector general", "ig kanja",
    "interior cabinet secretary", "interior cs", "nys", "national youth service", "kenya prisons service", "county askaris", "rangers", "nps", "ocs", "ocpd", "dcio",
    "kenya police", "investigat", "union", "travel advisory", "security advisory", "statement claiming", "zakat", "fatwa", "elders", "talks", "peace talks", "peace deal",
    "peace accord", "peace meeting", "peace caravan", "ncic", "incitement", "divisive", "tribal remarks", "returning officer", "tallying", "tallying centre",
    "evictions protest", "demolitions", "demolition", "hawkers", "workers strike", "students strike", "shutdown", "go-slow", "occupy", "picket",
    // Swahili words that are everyday words on their own
    "maji", "mifugo", "ng'ombe", "jamii", "jamii mbili", "wazee", "wakulima", "wafugaji", "malisho", "lisha mifugo", "mpaka", "mpakani", "jeshi", "askari", "hasira",
    "malalamiko", "kulalamika", "mawe", "doria", "machifu", "naibu chifu", "nyumba kumi", "wazee wa nyumba kumi", "uchaguzi", "kura", "mwandishi wa habari",
    "wanaharakati", "mwanaharakati", "mwanablogu", "vituo vya kupigia kura", "uchaguzi mdogo", "mahakamani", "kufikishwa mahakamani", "rumande", "silaha", "bunduki",
    "mkutano wa kisiasa", "msafara", "mkutano wa amani", "maridhiano", "kuhama", "wamehama", "jamii", "maandamano ya amani", "haki kwa", "tunataka haki", "umati",
    "mwili", "mwili wa", "ulipatikana", "maafisa wa usalama", "vyombo vya usalama", "kamati ya usalama", "operesheni", "biashara haramu", "fidia",
  ].map((w) => w.toLowerCase())
);
/** Kinds of word that say what happened. Places say only where, and named communities, parties and office-holders
 *  appear in ordinary news every day, so those lists are left out of the gate. */
const GATE_ACTOR_CATEGORIES: IncidentCategory[] = ["conflict", "crime", "security_forces", "terrorism_aog"];
const GATE_PLACE_RX = /operation|attack|violence|clash|curfew|shoot|tolerance|disturbed|massacre|siege/i;

/** The words that, in a headline or a post's opening, get an item read (titleGate.ts). */
export function gateWords(): string[] {
  const words = [
    ...INCIDENT_CATEGORIES.flatMap((c) => [...INCIDENT_KEYWORDS[c].terms, ...INCIDENT_KEYWORDS[c].swahili]),
    ...GATE_ACTOR_CATEGORIES.flatMap((c) => INCIDENT_KEYWORDS[c].actors).flatMap((a) => (GANG_SET.has(a) && !DISTINCTIVE.has(a) && !/\bgang\b/.test(a) ? [`${a} gang`] : [a])),
    ...INCIDENT_CATEGORIES.flatMap((c) => INCIDENT_KEYWORDS[c].kenya.filter((w) => GATE_PLACE_RX.test(w))),
  ];
  // State bodies (the Kenya Revenue Authority, the Judiciary, the Met Department…) are in ordinary news daily.
  const bodies = new Set(lower(BODIES));
  return [...new Set(words.map((w) => w.trim().toLowerCase()))].filter((w) => w.length >= 3 && !GATE_EXCLUDE.has(w) && !bodies.has(w));
}

const escapeTerm = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ -]/g, "[\\s-]*").replace(/['’]/g, "['’]?");
/** One RegExp for a list of stems: a stem at the start of a word, the rest of the word free; "$" = whole word only. */
export function stemsRegExp(words: string[]): RegExp {
  const sorted = [...new Set(words.map((w) => w.toLowerCase()))].sort((a, b) => b.length - a.length);
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${sorted.map((w) => (w.endsWith("$") ? `${escapeTerm(w.slice(0, -1))}(?![\\p{L}\\p{N}])` : escapeTerm(w))).join("|")})`,
    "iu"
  );
}

/** The incident words that mark a category: its terms and Swahili, less the ordinary-news words (places and named
 *  actors say where and who, not what kind of incident). */
const CATEGORY_RE: Record<IncidentCategory, RegExp> = Object.fromEntries(
  INCIDENT_CATEGORIES.map((c) => [c, stemsRegExp([...INCIDENT_KEYWORDS[c].terms, ...INCIDENT_KEYWORDS[c].swahili].filter((w) => !GATE_EXCLUDE.has(w.toLowerCase())))])
) as Record<IncidentCategory, RegExp>;

/** The categories a text touches, by their words. A hint for reading order and filtering, never a coding decision. */
export function matchCategories(text: string): IncidentCategory[] {
  if (!text) return [];
  return INCIDENT_CATEGORIES.filter((c) => CATEGORY_RE[c].test(text));
}

/** The news-search queries for a place (a country or town name), one per search group of each category. */
export function categorySearches(place: string, categories: IncidentCategory[] = INCIDENT_CATEGORIES): { category: IncidentCategory; query: string }[] {
  const p = /\s/.test(place) ? `"${place}"` : place;
  return categories.flatMap((category) => INCIDENT_KEYWORDS[category].searches.map((g) => ({ category, query: `${p} (${g})` })));
}

/** Incident words for place searches: the commonest words reports of any category use. */
const PLACE_SEARCH_TERMS = '(killed OR attack OR shot OR police OR arrested OR bandits OR clashes OR protest OR robbery OR "body found" OR abducted OR explosion)';

/** Kenya's place searches: the counties, hotspots and recurring towns, ten to a search, each with the incident words. */
export function kenyaPlaceSearches(): string[] {
  const places = kenyaSearchPlaces().map((p) => (/[\s'-]/.test(p) ? `"${p}"` : p));
  const out: string[] = [];
  for (let i = 0; i < places.length; i += 10) out.push(`(${places.slice(i, i + 10).join(" OR ")}) ${PLACE_SEARCH_TERMS}`);
  return out;
}

/** Kenya's gang searches: the most notorious gangs by name, eight to a search. */
export function kenyaGangSearches(): string[] {
  const names = DISTINCTIVE_GANGS.slice(0, 48).map((g) => `"${g}"`);
  const out: string[] = [];
  for (let i = 0; i < names.length; i += 8) out.push(`(${names.slice(i, i + 8).join(" OR ")})`);
  return out;
}

/** A count of words per category and kind, for the keyword page. */
export function keywordCounts(): Record<IncidentCategory, Record<"terms" | "swahili" | "actors" | "kenya" | "searches", number>> {
  return Object.fromEntries(
    INCIDENT_CATEGORIES.map((c) => {
      const k = INCIDENT_KEYWORDS[c];
      return [c, { terms: k.terms.length, swahili: k.swahili.length, actors: k.actors.length, kenya: k.kenya.length, searches: k.searches.length }];
    })
  ) as Record<IncidentCategory, Record<"terms" | "swahili" | "actors" | "kenya" | "searches", number>>;
}
