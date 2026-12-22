import { X_SECURITY_ACCOUNTS } from "./xSecurityAccounts";

/**
 * Who each followed X account is, in a few words (Dec 2026): so an alert, an incident record and the analyst's
 * assessment can say whose word a report rests on ("according to an M23 spokesperson", "state broadcaster"), as
 * risk-intelligence services do. Keys are lower-case handles; the list matches the reviewed accounts in
 * data/africaSources.ts. "State media" means owned or run by the government; "official" means a government or
 * office-holder account; "armed group" means the group's own account or spokesperson.
 */
const L: Record<string, string> = {};
const set = (label: string, handles: string) => handles.split(/\s+/).filter(Boolean).forEach((h) => (L[h.toLowerCase()] = label));

// UN and humanitarian bodies.
set("UN agency", "IOMBurundi UNICEF_Burundi UNHCR_DRC UNICEFDRC UNOCHA_DRC HCR_RCA OCHA_CAR UNICEF_CAR WFP_CAR RcaUnct UN_CAR UN_UNOCA UNICEFEthiopia WFP_Ethiopia OCHA_Ethiopia UN_Sudan UNHCRinSudan UNHumanRights UNICEF UNmigration UNOCHA UNOSAPG WFP WFP_Sudan WHO Refugees UNinSomalia WFPSomalia UN_SouthSudan UNHCRSouthSudan UNHCRuganda");
set("UN peacekeeping mission", "MONUSCO MINUSCA_RCA UN_MINUSCA UNPeacekeeping UNMISSmedia");
set("Red Cross / Red Crescent", "croix_rougebdi crrdc1 ICRC_fr EthioRedCross ICRCEthiopia KenyaRedCross BritishRedCross cruzvermelhamoz ICRC_Africa IFRCAfrica rwandaredcross ICRC SRCS_SD ICRC_SSudan SSRCS UgandaRedCross ZrcsRed");
set("Humanitarian NGO", "MSF_RCA MSF_EastAfrica MSF NRC_Norway RESCUEorg Hadhreen_org SudAmeriMedAsn SSNGOF");
set("Human rights organisation", "AmnestyEARO amnesty hrw SHROSDN EthioHRC pressfreedom RSF_inter");
set("International court", "IntlCrimCourt");
set("Research institute", "Africa_Center criticalthreats issafrica ACLEDINFO C4ADS CarnegieEndow ChathamHouse CrisisGroup CrisisGroupAfrica RiftValleyInst SmallArmsSurvey HIPSINSTITUTE");
set("Open-source investigators", "bellingcat FbdnStories AllEyesOnWagner dossier_center Wamaps_news");
set("Fact-checker", "CongoCheck");
// International media.
set("International media", "AFP africanews FRANCE24 observers RFI RFI_Afrique RFIAfrique AJEnglish AP BBCAfrica bbcmonitoring France24_en ReutersAfrica dw_amharic BBCSomali VOASomali RFISoomaali newhumanitarian");
// State and government.
set("State media", "rtnc_officiel ebczena walta105fm EthiopianNewsA rbarwanda RwandaTV RadioMuqdisho sntvnews1 SSNANews dailynewstz HeraldZimbabwe ZBCNewsonline SLNTV");
set("Government (official account)", "CASINFO_RDC Presidence_RDC mfaethiopia PMEthiopia TheVillaSomalia GovUganda MinofHealthUG InfoMinZW RwandaHealth FMOH_SUDAN mofasudan tanpol_tz ethiotelecom");
set("Head of state", "GeneralNeva FA_Touadera AbiyAhmedAli WilliamsRuto PaulKagame HassanSMohamud edmnangagwa");
set("Government minister", "PatrickMuyaya VPMDefenseRdc");
set("Regional governor", "ArkoMinawi");
set("Tigray regional authority", "TigrayEAO");
set("Tigrayan political leader", "reda_getachew");
// Armed groups.
set("Armed group (M23/AFC official account)", "M23_ARC");
set("Armed group (M23/AFC leader)", "bbisimwa");
set("Armed group (M23/AFC spokesperson)", "LawrenceKanyuka");
// Partisan or aligned outlets.
set("Pro-Tigray outlet", "tigrai_online TghatMedia");
set("Partisan aggregator (pro-Russia/Iran leaning)", "spectator_mena");
// National and local media.
set("National media", "iburundi 7sur7_cd Actu30 Actu7 actualitecd DigitalCongo Hktoday_TV LaPrunelleRDC LePotentiel Matininfos mediacongo radiookapi ScoopRDC TopCongo ZoomEco addisstandard BorkenaEthiopia EthiopiaInsight citizentvkenya ntvkenya kigalitoday RadioDabanga AyinSudan SudanTribune_EN sudan_newsroom SudanTribune RadioTamazuj EyeRadioJuba CityReviewSS Gurtong JakonyMedia OneCitizenDaily SudansPost RadioMiraya azamtvtz dar24news EATV_TV ippmediatz ItvTanzania MwananchiNews TheCitizenTz Thechanzo ntvuganda DailyNewsZim ZimEye JamiiForums");
set("Somali media", "Axadle CaasimadaOnline Dayniile GaroweOnline GoobjoogNews HadhwanaagNews Hiiraan HornCableTV HorseedMedia Jowharcom JowharNews KaabTV Keydmedia KulmiyeFM MareegMedia MediaMustaqbal PuntlandPost PuntlandTV RadioDaljir RadioDalsan RadioErgo Raxanreeb RTNSomaliTV SBCSomaliTv ShabelleMedia SomaliGuardian SomalilandChron SomalilandStand SomalilandSun SomalilandTV SONNALIVE UniversalTV WardheerNews WaryaPost");
set("Local radio / media (eastern DRC)", "kivunews24 maendeleo_radio TopKivu VoiceOfKivu");
set("Local radio / media (CAR)", "CorbeauNews GuiraFM NdjoniSango RadioNdekeLuka RJDH_RCA RJDHCAR");
// People.
set("Journalist", "rutwesdras kabumba_justin Tresor_k wembi_steve fridolinngoulou vianney_ingasso GebrekirstosG TsedaleLemma ZekuZelalem LarryMadowo j_antouly julesdhl matteomaillard sergedanielinfo SimNasr Walid_Leberbere hiba_morgan MatNashed nimaelbagir YousraElbagir HarunMaruf millardayo martinplaut");
set("Analyst / researcher", "AdamAbebe KjetilTronvoll RAbdiAnalyst rcoreyb wdavison10 NiagaleBagayoko SamRamani2 VincentFoucher Gerjon_ KholoodKhair dalliasd sudanreeves AbdiAynte AbdirashidHashi");

/** Who an X account is ("State media", "Armed group (M23/AFC spokesperson)"), or null when not on the list. */
// Near and Middle East accounts (the NAME source mapping, 21 Dec 2026).
set("International media (BBC Arabic)", "bbcarabicalerts");
set("State media (Turkey)", "aa_arabic TRTArabi");
set("International media (Qatar-funded Al Jazeera)", "AJABreaking AJA_Egypt");
set("International media (Saudi-owned)", "AlArabiya arabnews");
set("International media (Abu Dhabi-based; UAE-aligned)", "SkyNewsArabia_B");
set("Online outlet (London-based; pro-Palestinian)", "MiddleEastMnt");
set("International media", "Reuters washingtonpost ForeignPolicy InfoMigrants");
set("Research institute", "StrategiecsTT kulwatha_center SadaJournal CH_MENAP MiddleEastInst csrgulf_kuwait kfcris_en NorsForStudies");
set("Advocacy think tank (right-leaning, pro-Israel)", "meforum");
set("Media monitor (pro-Israel)", "MEMRIReports");
set("Military (US Central Command)", "CENTCOMArabic");
set("Human rights organisation", "AmnestyMENA DAWNmenaorg ALQST_En gulfidhr BahrainRights GulfCentre4HR IrAmimAlerts");
set("Journalist", "OsamaAlSharif3 ezgi_akin MaritaKassis ibrahimhamidi ElizHagedorn anesmansory");
set("Journalist (Rai al-Youm editor; pro-resistance)", "abdelbariatwan");
set("Analyst", "LinaKhatibUK myacoubian joshua_landis Minalami Ndawsari");
set("Commentator (Israel; partisan)", "EdyCohen");
set("UN agency", "IOMforSyria FAOEgypt IOMLebanon 3RPSyria IOM_MENA IOMEgypt RefugeesMedia reliefweb");
set("Humanitarian body", "IHC_UAE INSOinfo ACAPSproject");
set("Data provider", "humdata AWSDatabase");
set("Government aid agency (Saudi Arabia)", "KSRelief");
set("Red Cross / Red Crescent", "SYRedCrescent");
set("Monitor (UK-based; sourcing opaque)", "syriahr");
set("Health authority (Idlib)", "edlebhealth");
set("Government (official account)", "HealthSyria MfaEgypt Israel_MOD IsraelMFA");
set("Media (Syria)", "alforat_tv");
set("Armed group (SDF)", "cmoc_sdf");
set("Houthi official (prisoner affairs)", "abdulqadermortd");
set("Armed group (Giants Brigades)", "alamalikah");

// Asia-Pacific accounts (the Asia-Pacific source mapping, 21 Dec 2026).
set("Media (Afghanistan)", "1tvnewsaf WeesaDaily");
set("Media (Fiji)", "FijiOneNews");
set("State media (China, CGTN)", "China_Fact");
set("Research institute", "ICWA_NewDelhi CPR_India");
set("Journalist", "TMclaughlin3 StefArmbruster iamprianka M_xOfficial HizbkKhan");
set("Commentator (Afghanistan; UK-based)", "AzizMaarij");
set("Analyst", "ZichenWanghere t_langel ShinodaHideaki");
set("Taliban spokesman", "Zabehulah_M33");

// Security and conflict accounts (data/xSecurityAccounts.ts, 22 Dec 2026); a label already given above stays.
for (const x of X_SECURITY_ACCOUNTS) L[x.handle.toLowerCase()] ??= x.lean;

export function xAccountLean(handle: string | null | undefined): string | null {
  if (!handle) return null;
  return L[handle.replace(/^@/, "").toLowerCase()] ?? null;
}

/** The handle in a link to a post on X, or null. */
export function xHandleOf(url: string | null | undefined): string | null {
  const m = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:\/|$)/i.exec(url ?? "");
  return m && !["i", "search", "home"].includes(m[1].toLowerCase()) ? m[1] : null;
}

/** "X @wembi_steve (journalist)" for a post on X; null for any other link. */
export function xSourceName(url: string | null | undefined): string | null {
  const h = xHandleOf(url);
  if (!h) return /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i.test(url ?? "") ? "X" : null;
  const lean = xAccountLean(h);
  return `X @${h}${lean ? ` (${lean})` : ""}`;
}

export const X_ACCOUNT_LEANS: Readonly<Record<string, string>> = L;
