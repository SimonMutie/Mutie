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
