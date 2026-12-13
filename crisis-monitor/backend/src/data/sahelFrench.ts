/**
 * The Sahel and Central Africa's French as the press and the street write it (13 Dec 2026, "include street lingo so
 * nothing is lost"): army communiqué jargon, the names people give armed groups, security forces and criminals, and
 * the everyday words for fights, raids, blockades and accidents in Mali, Burkina Faso, Niger, Chad, the Central
 * African Republic, Cameroon and the francophone coast. Added to the collection gate's French words
 * (lib/incidentTaxonomy.ts), by category. A trailing "$" matches the whole word only (for short acronyms).
 * Words too ordinary to mark an incident on their own ("colère", "ennemi", "drame") are left out on purpose.
 */
export const SAHEL_FRENCH: Record<string, string[]> = {
  // Armed groups and their attacks.
  CON: [
    "individus armés", "individus armés non identifiés", "éléments armés", "hommes en armes", "hommes armés non identifiés", "groupes armés terroristes", "groupe armé terroriste", "gat$",
    "les terros", "terros$", "djihados", "les barbus", "hommes de la brousse", "gens de la brousse", "ceux de la brousse", "hommes enturbannés", "enturbannés", "hommes à moto", "motocyclistes armés",
    "colonne de motos", "dizaines de motos", "centaines de motos", "à bord de motos", "sur des motos", "forces du mal", "obscurantistes", "ennemis de la paix", "hors-la-loi", "sans foi ni loi",
    "katiba", "markaz", "émir", "kamikazes", "véhicule piégé", "voiture piégée", "engin explosif improvisé", "engins explosifs improvisés", "eei$", "a sauté sur une mine", "sauté sur un engin",
    "ont sauté sur", "mine artisanale", "tirs d'obus", "obus", "tirs de roquettes", "roquettes", "tirs de mortier", "obus de mortier", "harcèlement", "attaque complexe", "attaque terroriste",
    "attaque jihadiste", "attaque djihadiste", "attaque d'envergure", "assaut terroriste", "bilan provisoire", "bilan lourd", "carnage", "boucherie", "exécutions sommaires", "exécutés sommairement",
    "égorgés", "égorgé", "décapités", "décapité", "fusillés", "village incendié", "villages incendiés", "villages brûlés", "greniers incendiés", "cases incendiées", "bétail emporté", "emporté le bétail",
    "zakat$", "impôt forcé", "imposent la charia", "écoles fermées", "enseignants menacés", "enseignants enlevés", "villages vidés", "localité assiégée", "ville assiégée", "sous blocus",
    "levée du blocus", "axe miné", "pont détruit", "pylône détruit", "attaque de convoi", "convoi attaqué", "camions incendiés", "rezzou", "rezzous", "razzia", "razzias",
    "faction rebelle", "rebelles armés", "combattants rebelles", "ex-combattants", "groupe d'autodéfense", "milice d'autodéfense", "milices d'autodéfense", "chasseurs traditionnels", "chasseurs dozos",
    "mercenaires russes", "paramilitaires russes", "les russes", "partenaires russes", "instructeurs russes",
  ],
  // Security forces, as communiqués and the street call them, and what they do.
  SEC: [
    "corps habillés", "hommes en tenue", "porteurs de tenue", "porteurs d'uniforme", "forces de défense et de sécurité", "bérets rouges", "garde présidentielle", "commandos",
    "riposte vigoureuse", "riposte des fds", "attaque repoussée", "ont repoussé", "repoussé une attaque", "terroristes neutralisés", "ont été neutralisés", "neutralisé", "pertes en vies humaines",
    "dans nos rangs", "côté ami", "nos vaillants", "détachement militaire", "poste avancé", "base militaire", "convoi militaire", "escorte militaire", "opération de ratissage", "ratissage",
    "opération de sécurisation", "contre-offensive", "vaste opération", "frappe de drone", "frappes de drone", "drone kamikaze", "frappes aériennes", "frappe aérienne", "bombardement aérien",
    "bombardements aériens", "vecteurs aériens", "vecteur aérien", "aviation militaire", "bayraktar", "tb2$", "bavure", "bavure policière", "bavure militaire", "tirs à balles réelles",
    "balles réelles", "gaz lacrymogène", "gaz lacrymogènes", "matraqués", "rafle", "rafles", "interpellés", "interpellation", "gardés à vue", "placé en garde à vue", "déférés", "écroués",
    "arrestation arbitraire", "arrestations arbitraires", "enlevé par des hommes en civil", "disparition forcée", "disparitions forcées", "torturés", "exécutions extrajudiciaires",
    "barrières illégales", "taxes illégales", "postes de contrôle illégaux", "racket policier", "rackettés", "rançonnement",
  ],
  // Crime, in the street's words.
  CRI: [
    "gangsters", "délinquants", "loubards", "enfants en conflit avec la loi", "jeunes délinquants", "agresseurs à moto", "voleurs de motos", "téléphone arraché", "dépouillé", "dépouillés",
    "délestés de leurs biens", "délesté de", "dévalisé", "dévalisés", "dévalisée", "cambrioleurs", "vindicte populaire", "coup de couteau", "coups de couteau", "coups de machette", "tué à la machette",
    "attaque à la machette", "kidnappeurs", "rapt", "rapts", "séquestré", "séquestrés", "demande de rançon", "libéré contre rançon", "enlèvement contre rançon", "porteurs d'armes", "armes de guerre",
    "port illégal d'arme", "tirs nourris", "coups de feu", "détonations", "fusillade", "rafales", "affrontements armés", "réseau de malfaiteurs", "bande armée", "bandes armées", "gang démantelé",
    "receleurs", "trafiquants", "faux policiers", "faux militaires", "en tenue militaire", "assassiné", "assassinat", "tué par balle", "criblé de balles", "corps sans vie", "retrouvé mort",
    "découvert sans vie", "cadavre", "meurtre", "meurtres",
  ],
  // Unrest and protest.
  PRO: [
    "grogne", "soulèvement", "insurrection", "jets de pierres", "jet de pierres", "lanceurs de pierres", "saccage", "mise à sac", "mis à sac", "heurts", "vive tension", "sit-in", "débrayage",
    "grève sèche", "tintamarre", "concert de casseroles", "jeunes en colère", "jeunesse en colère", "manif$", "manifs$", "émeutiers", "barrages érigés", "routes barricadées", "commissariat incendié",
    "gendarmerie incendiée", "mairie incendiée", "sièges incendiés",
  ],
  // Intercommunal.
  COM: [
    "affrontements entre communautés", "affrontements communautaires", "querelle foncière", "litige foncier", "conflit de chefferie", "expédition punitive", "vendetta", "conflit entre éleveurs",
    "éleveurs et agriculteurs", "agriculteurs et éleveurs", "champs dévastés", "champs saccagés", "bœufs abattus", "troupeaux abattus",
  ],
  // Accidents.
  ACC: [
    "sortie de route", "fait des tonneaux", "fait plusieurs tonneaux", "percuté", "percutée", "camion fou", "chauffard", "délit de fuite", "moto-taxi renversée", "pirogue chavirée",
    "embarcation chavirée", "pirogue a chaviré", "accident mortel", "collision mortelle", "drame de la route", "carambolage", "camion-citerne", "explosion d'un camion-citerne", "incendie meurtrier",
  ],
  // Natural hazards.
  DIS: ["eaux en furie", "maisons effondrées", "cases effondrées", "vents violents", "tornade", "pluie diluvienne", "montée des eaux", "quartiers inondés", "routes coupées par les eaux"],
  // Health.
  HEA: ["décès suspects", "maladie mystérieuse", "mal mystérieux", "épidémie de", "cas de choléra", "cas de rougeole", "cas de méningite", "cas positifs"],
  // Kidnapping.
  KID: ["enlevés par des hommes armés", "enlevé par des hommes armés", "pris en otage", "ont été enlevés", "a été enlevé", "rapt d'enfants", "enlèvement d'élèves", "otages libérés"],
};
