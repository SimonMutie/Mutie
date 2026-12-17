import { fingerprint, htmlToText, parseChannelPage, splitHeadline, type TelegramPost } from "./telegram";

/**
 * "OSINT Alerts" — public Telegram channels + wire-service RSS, merged into
 * one feed, cross-post-deduplicated, keyword risk-scored, and coarse-
 * geocoded to a country/region centroid.
 *
 * Adapted from MIT-licensed open-source code (see THIRD_PARTY_NOTICES.md). Two
 * deliberate simplifications versus the reference platform's own version:
 *
 *   - No Nominatim per-report geocoding. The reference platform throttles this hard (its
 *     own comment: "this app came to be running at ten times the rate its
 *     operators allow") and still only resolves a report to a place name a
 *     free-text search happens to find. This module places every report on
 *     the same fixed keyword→country-centroid table already used for the
 *     country-anchor fallback there, rather than adding another
 *     rate-limited, keyless upstream dependency purely for a marginally
 *     tighter pin. A report an operator needs pinned precisely should be
 *     read from its actual text and placed by hand, not auto-geocoded.
 *   - Both fetches use a plain declared User-Agent, not the reference platform's evasive
 *     "stealthFetch" (randomised User-Agent + forged X-Forwarded-For from
 *     real residential ISP ranges, used across nearly every one of its
 *     integrations, not just this one) — that's identity-spoofing to evade
 *     rate limits/bot detection and isn't something this app does. Both
 *     sources here (Telegram's own public channel-preview page, public RSS
 *     feeds) are read exactly as a browser or feed reader would.
 */

export type Bloc = "western" | "russian" | "chinese" | "regional" | "independent";

interface Feed {
  handle: string;
  name: string;
  lean: string;
  bloc: Bloc;
  /** A regional channel (Africa-focused; since Dec 2026 also one focused on a country elsewhere, see `region`) whose
   *  posts are stored, read a few channels at a time, and go to the escalation pipeline as single-source claims. */
  africa?: boolean;
  /** For a regional channel outside Africa, the country it reports (lib/globalCoverage.ts). */
  region?: string;
  /** Language of the posts, when not English. English posts are keyword-filtered before coding; others are not. */
  lang?: "fr" | "pt" | "ar" | "am" | "ti" | "so" | "om" | "ru" | "sw" | "rn" | "uk" | "es";
  /** True when a public preview of the channel was seen in search results on the day it was added. */
  seen?: boolean;
}

/**
 * Public Telegram OSINT channels, picked for what they report rather than
 * what they argue — same roster the reference platform measured and settled on (see its
 * comment history for the channels it dropped and why). The roster spans
 * the spectrum so no single narrative owns the feed; `lean`/`bloc` travel
 * with every item so a partisan source is always labelled as one.
 */
const TELEGRAM_CHANNELS: Feed[] = [
  { handle: "Osintdefender", name: "OSINTdefender", lean: "Global incident OSINT", bloc: "independent" },
  { handle: "WarMonitors", name: "War Monitor", lean: "Global conflict monitor", bloc: "independent" },
  { handle: "rybar_in_english", name: "Rybar", lean: "Russian military OSINT", bloc: "russian" },
  { handle: "DDGeopolitics", name: "DD Geopolitics", lean: "Multipolar / Russian", bloc: "russian" },
  { handle: "KyivIndependent_official", name: "Kyiv Independent", lean: "Ukrainian newsroom", bloc: "western" },
  { handle: "QudsNen", name: "Quds News Network", lean: "Palestinian / Gaza & West Bank", bloc: "regional" },
  { handle: "AlMayadeenEnglish", name: "Al Mayadeen English", lean: "Lebanese / Resistance Axis", bloc: "regional" },
  { handle: "intelslava", name: "Intel Slava Z", lean: "Russian military OSINT", bloc: "russian" },
  { handle: "PressTV", name: "Press TV", lean: "Iranian state broadcaster", bloc: "regional" },
  // Global channels added 2026-11-24, each with a public preview page in search results that day. Their posts reach
  // the escalation pipeline only when they mention somewhere in Africa (escalationIncidents.ts gatherTelegram).
  { handle: "xinhua_news_agency_en", name: "Xinhua", lean: "Chinese state news agency", bloc: "chinese" },
  { handle: "ClashReport", name: "Clash Report", lean: "Global conflict aggregator", bloc: "independent" },
  { handle: "war_noir", name: "War Noir", lean: "Weapons and conflict OSINT, strong on Sudan and DR Congo", bloc: "independent" },
  { handle: "suriyak_maps", name: "Suriyakmaps", lean: "Front-line mapper, including Sudan", bloc: "independent" },
  { handle: "MiddleEastEye_TG", name: "Middle East Eye", lean: "London-based Middle East newsroom", bloc: "regional" },
  { handle: "aljazeeraglobal", name: "Al Jazeera English", lean: "Qatar-funded international broadcaster", bloc: "regional" },
  { handle: "MilitaryNewsEN", name: "Military-News", lean: "Global military and protest news aggregator", bloc: "independent" },
  { handle: "AMK_Mapping", name: "AMK Mapping", lean: "Front-line mapper, including the Sahel", bloc: "independent" },
  { handle: "rnintel", name: "Rerum Novarum", lean: "US-based intel and breaking-news aggregator, maps the Sahel and Great Lakes", bloc: "independent" },
  { handle: "conflictsobserver", name: "Conflicts Observer", lean: "Global conflict aggregator", bloc: "independent" },
  { handle: "entre_guerras", name: "Entre Guerras", lean: "Spanish-English conflict aggregator", bloc: "independent" },
  { handle: "RFI_Fr", name: "RFI", lean: "French state international radio, French", bloc: "western" },
  { handle: "Opex360", name: "Opex360 (Zone Militaire)", lean: "French defence news blog, French", bloc: "western" },
  // Added at Simon's request (2026-12-07); each had a public preview page that day. Both are openly partisan and
  // are followed for what they push as much as what they report, so their lean says so.
  { handle: "Middle_East_Spectator", name: "Middle East Spectator", lean: "Self-described partisan, pro-Iran / Resistance Axis", bloc: "regional" },
  { handle: "infodefENGLAND", name: "InfoDefense (English)", lean: "Pro-Kremlin volunteer network, documented as a Russian disinformation outlet", bloc: "russian" },
  { handle: "me_observer_TG", name: "Middle East Observer", lean: "Relays posts from unnamed Palestinian sources; operator not established", bloc: "regional", seen: true },
  // Africa-focused channels, added at Simon's request (2026-11-16). The handles came from a list he supplied and
  // could not be opened from the build environment, so none is confirmed to exist: a handle that returns nothing
  // shows a count of 0 in the feed's source list. "lean" says who runs the channel as far as is known; an
  // anonymous aggregator is labelled as one. These posts also feed the escalation pipeline (fetchTelegramPostItems).
  { handle: "africaintel", name: "Africa Intel", lean: "Anonymous aggregator, continental security", bloc: "independent", africa: true, seen: true },
  { handle: "AfricanMilitaryCollective", name: "African Intelligence Collective", lean: "Anonymous aggregator, military", bloc: "independent", africa: true },
  { handle: "sahelmonitor", name: "Sahel Monitor", lean: "Anonymous aggregator, Sahel and Horn", bloc: "independent", africa: true, seen: true },
  { handle: "allafrica", name: "AllAfrica (Telegram)", lean: "Pan-African wire aggregator", bloc: "regional", africa: true, seen: true },
  { handle: "sntvnews", name: "Somali National Television", lean: "Somali state broadcaster", bloc: "regional", africa: true, lang: "so" },
  { handle: "sputnik_africa", name: "Sputnik Africa", lean: "Russian state media", bloc: "russian", africa: true },
  { handle: "sputnik_ethiopia", name: "Sputnik Ethiopia", lean: "Russian state media, Amharic", bloc: "russian", africa: true, lang: "am" },
  // Central African Republic (added 12 Dec 2026): the Russian-aligned channels that report CAR's security first, each a
  // party or a mouthpiece, so labelled as such and treated as single-source claims.
  // Added 12 Dec 2026 (21-country directory): XLR Media, an aggregator the directory points to for Benin and the coast.
  // Sahel channels named in the 21-country registry (12 Dec 2026): pro-AES (the Burkina, Mali and Niger juntas) or
  // military-aligned, so labelled as such; their posts are claims to corroborate, never confirmation.
  { handle: "InfosAes", name: "AES ACTU", lean: "Pro-AES (Sahel juntas) news channel, French", bloc: "regional", africa: true, lang: "fr" },
  { handle: "AESinfos", name: "AES INFO", lean: "Pro-AES (Sahel juntas) political and military updates, French", bloc: "regional", africa: true, lang: "fr" },
  { handle: "sahelbrut", name: "Sahel Brut", lean: "Sahel security and geopolitics channel, French", bloc: "regional", africa: true, lang: "fr" },
  { handle: "securite_Afrique_Sahel_monde", name: "AES La Voix du Front", lean: "Pro-AES military channel, French; claims, not confirmation", bloc: "regional", africa: true, lang: "fr" },
  { handle: "sahelscopeml223", name: "Sahel Scoop Mali", lean: "Mali and Sahel security channel, French", bloc: "regional", africa: true, lang: "fr" },
  { handle: "NaimInfo2", name: "Naïm Infos", lean: "Sahel security and military channel, French", bloc: "regional", africa: true, lang: "fr" },
  { handle: "a_initiative_bb", name: "African Initiative (Burkina)", lean: "Russian state-backed Africa news agency, French", bloc: "russian", africa: true, lang: "fr" },
  { handle: "xlrmedia", name: "XLR Media", lean: "Anonymous news aggregator, West Africa and the Sahel", bloc: "independent", africa: true },
  { handle: "officersunion", name: "Officers' Union for International Security (OUIS)", lean: "Wagner-linked security company in CAR, a party to the conflict it reports", bloc: "russian", africa: true, lang: "ru" },
  { handle: "africaninitiative", name: "African Initiative", lean: "Russian state-backed Africa news agency", bloc: "russian", africa: true, lang: "ru" },
  { handle: "rybar", name: "Rybar (Russian)", lean: "Russian military OSINT, Russian-language channel", bloc: "russian", lang: "ru" },
  { handle: "TheAfricanCorps", name: "The African Corps", lean: "Aligned with Russia's Africa Corps, a party to conflicts it reports", bloc: "russian", africa: true, seen: true },
  { handle: "arabicafrica", name: "Arab Africa", lean: "Arabic; operator not established", bloc: "regional", africa: true, lang: "ar" },
  { handle: "SeraaTripoli", name: "Seraa Tripoli", lean: "Libya, Arabic; operator not established", bloc: "regional", africa: true, lang: "ar", seen: true },
  { handle: "AL24newschannel", name: "AL24 News", lean: "Algerian state-owned channel", bloc: "regional", africa: true, lang: "ar" },
  { handle: "MorNewsAr", name: "MorNewsAr", lean: "Morocco, Arabic; operator not established", bloc: "regional", africa: true, lang: "ar" },
  // The rest of the world (18 Dec 2026, global coverage): channels that report one country's war first. Official
  // channels of a party to a war are labelled as such; their posts are claims, never confirmation. A handle that
  // turns out dead shows "no posts found" in the channel check and contributes nothing.
  { handle: "kpszsu", name: "Air Force of Ukraine", lean: "Ukrainian Air Force command, a party to the war; air raid and strike reports, Ukrainian", bloc: "western", africa: true, region: "UA", lang: "uk" },
  { handle: "DeepStateUA", name: "DeepState", lean: "Ukrainian front-line mapping project, Ukrainian", bloc: "western", africa: true, region: "UA", lang: "uk" },
  { handle: "UkraineNow", name: "Ukraine NOW", lean: "Ukrainian government-linked news channel, English", bloc: "western", africa: true, region: "UA" },
  { handle: "suspilnenews", name: "Suspilne News", lean: "Ukraine's public broadcaster, Ukrainian", bloc: "western", africa: true, region: "UA", lang: "uk" },
  { handle: "ukrpravda_news", name: "Ukrainska Pravda", lean: "Ukrainian independent newsroom, Ukrainian", bloc: "western", africa: true, region: "UA", lang: "uk" },
  { handle: "mod_russia", name: "Russian Ministry of Defence", lean: "Russian MoD, a party to the war; claims, Russian", bloc: "russian", africa: true, region: "RU", lang: "ru" },
  { handle: "astrapress", name: "ASTRA", lean: "Independent Russian investigative outlet, Russian", bloc: "independent", africa: true, region: "RU", lang: "ru" },
  { handle: "bazabazon", name: "Baza", lean: "Russian outlet close to the security services; incident scoops, Russian", bloc: "russian", africa: true, region: "RU", lang: "ru" },
  { handle: "meduzalive", name: "Meduza", lean: "Independent Russian newsroom in exile, Russian", bloc: "independent", africa: true, region: "RU", lang: "ru" },
  { handle: "nexta_live", name: "NEXTA Live", lean: "Belarusian opposition-run news channel, Russian", bloc: "western", africa: true, region: "BY", lang: "ru" },
  // Removed after the first live reading on 2026-11-16: KSUcountrywide, sahelintel2, sfaxalaan24 and AfricaWars had
  // not posted for about three years or more; sputnik_afrique and shahidalsudan showed no public preview.
  // Found by search on 2026-11-16. Each of these had a public preview page (t.me/s/<handle>) or an official link
  // to it in the search results that day, so the handle is known to exist; none could be opened from the build
  // environment. Armed forces' own channels are included because their claims are part of the record, and are
  // labelled as a party to the war they report.
  { handle: "RSFSudan", name: "Rapid Support Forces", lean: "Official channel of the RSF, a party to Sudan's war", bloc: "regional", africa: true, lang: "ar", seen: true },
  // The army's page on Facebook gives this handle. Its earlier one here (Sudanesearmy56) had been silent for four months when checked on the live Lens.
  { handle: "sudanesearmyforces", name: "Sudanese Armed Forces", lean: "SAF spokesperson's office, a party to Sudan's war", bloc: "regional", africa: true, lang: "ar" },
  { handle: "NewsfromSudan", name: "News from Sudan", lean: "Anonymous aggregator, Sudan", bloc: "independent", africa: true, seen: true },
  { handle: "SudanNewsEnglish", name: "Sudan News Network", lean: "Anonymous aggregator, Sudan", bloc: "independent", africa: true, seen: true },
  { handle: "sudaaan", name: "Al-Sudan", lean: "Anonymous aggregator, Sudan, Arabic; leans to the army", bloc: "regional", africa: true, lang: "ar", seen: true },
  { handle: "tikvahethiopia", name: "Tikvah-Ethiopia", lean: "Ethiopia's largest Telegram news channel, Amharic", bloc: "regional", africa: true, lang: "am", seen: true },
  { handle: "AddisstandardEng", name: "Addis Standard", lean: "Ethiopian independent newsroom", bloc: "regional", africa: true, seen: true },
  { handle: "AddisstandardAmh", name: "Addis Standard Amharic", lean: "Ethiopian independent newsroom, Amharic", bloc: "regional", africa: true, lang: "am", seen: true },
  { handle: "AddisstandardAO", name: "Addis Standard Afaan Oromoo", lean: "Ethiopian independent newsroom, Afaan Oromoo", bloc: "regional", africa: true, lang: "om", seen: true },
  // Found by search on 2026-11-23, each with a public preview page that day.
  { handle: "borkena", name: "Borkena", lean: "Ethiopian news site, Amharic and English", bloc: "regional", africa: true, lang: "am", seen: true },
  { handle: "EthiopiaInsight", name: "Ethiopia Insight", lean: "Ethiopian independent news and analysis", bloc: "independent", africa: true, seen: true },
  { handle: "ByteTikvah", name: "Byte Tikvah", lean: "Unofficial English translations of Tikvah-Ethiopia's posts", bloc: "independent", africa: true, seen: true },
  { handle: "garoweonline", name: "Garowe Online", lean: "Puntland-based newsroom", bloc: "regional", africa: true, seen: true },
  { handle: "TheSomaliDigest", name: "The Somali Digest", lean: "Somali news in English", bloc: "independent", africa: true, seen: true },
  { handle: "congonet24", name: "Congonet 24", lean: "DR Congo news aggregator, French", bloc: "regional", africa: true, lang: "fr", seen: true },
  { handle: "VoiceOfCongo", name: "Voice Of Congo", lean: "DR Congo, French; anonymous, leans to Kinshasa", bloc: "regional", africa: true, lang: "fr", seen: true },
  { handle: "HumAngleMedia", name: "HumAngle Media", lean: "Nigerian conflict and humanitarian newsroom", bloc: "independent", africa: true, seen: true },
  { handle: "NaijaNews", name: "Naija News", lean: "Nigerian online newsroom", bloc: "regional", africa: true, seen: true },
  { handle: "freshreporters", name: "FreshReporters", lean: "Nigerian news aggregator", bloc: "regional", africa: true, seen: true },
  { handle: "africaninitiativeen", name: "African Initiative", lean: "Russian state-linked news agency on Africa", bloc: "russian", africa: true, seen: true },
  { handle: "africaninitiativefr", name: "African Initiative FR", lean: "Russian state-linked news agency on Africa, French", bloc: "russian", africa: true, lang: "fr", seen: true },
  { handle: "rybar_africa", name: "Afrikar (Rybar Africa)", lean: "Russian military blog's Africa channel, Russian", bloc: "russian", africa: true, lang: "ru", seen: true },
  // South Sudan, added at Simon's request (2026-11-24). Juba 64 Press and the Juba city group had public preview
  // pages in search results that day; the other five could not be found by search or opened from the build
  // environment, so the feed's source list (count 0) shows if any of them does not exist or is private.
  { handle: "theguardiansouthsudan", name: "The Guardian South Sudan", lean: "South Sudan news; operator not established", bloc: "regional", africa: true },
  { handle: "Jubasouthsudanews", name: "Juba 64 Press", lean: "South Sudan, Arabic; anonymous, opposition-leaning and partisan", bloc: "regional", africa: true, lang: "ar", seen: true },
  { handle: "SouthSudanEParliament", name: "South Sudan E-Parliament", lean: "South Sudan political channel; operator not established", bloc: "regional", africa: true },
  { handle: "RussiaInSouthSudan", name: "Russia in South Sudan", lean: "Russian-run channel on South Sudan; operator not established", bloc: "russian", africa: true },
  { handle: "southsudannews", name: "South Sudan News", lean: "South Sudan news; operator not established", bloc: "regional", africa: true },
  { handle: "Jubasouthsudan", name: "Juba City Group", lean: "Juba community channel, Arabic; anonymous", bloc: "regional", africa: true, lang: "ar", seen: true },
  { handle: "unmissmedia", name: "UNMISS", lean: "UN Mission in South Sudan's media office", bloc: "independent", africa: true },
  // The region, found by search on 2026-11-24; each had a public preview page in the results that day.
  { handle: "SAFgov", name: "Sudanese Armed Forces (official)", lean: "The Sudanese army's own channel, a party to Sudan's war", bloc: "regional", africa: true, lang: "ar", seen: true },
  { handle: "GeneralDagalo", name: "Mohamed Hamdan Daglo", lean: "The RSF commander's own channel, a party to Sudan's war", bloc: "regional", africa: true, lang: "ar", seen: true },
  { handle: "ultrasudan", name: "Ultra Sudan", lean: "Sudanese news site, Arabic", bloc: "regional", africa: true, lang: "ar", seen: true },
  { handle: "RusEmbSudan", name: "Russian Embassy in Sudan", lean: "Russian embassy, Khartoum", bloc: "russian", africa: true, lang: "ar", seen: true },
  { handle: "russiainethiopia", name: "Russian Embassy in Ethiopia", lean: "Russian embassy, Addis Ababa", bloc: "russian", africa: true, seen: true },
  { handle: "RaadiyoMuqdisho", name: "Radio Muqdisho", lean: "Somali state radio", bloc: "regional", africa: true, lang: "so", seen: true },
  { handle: "citizentvke", name: "Citizen Digital", lean: "Kenyan broadcaster (Royal Media)", bloc: "regional", africa: true, seen: true },
  { handle: "StandardKenya", name: "The Standard (Kenya)", lean: "Kenyan newspaper", bloc: "regional", africa: true, seen: true },
  { handle: "dailymonitor", name: "Daily Monitor", lean: "Ugandan newspaper", bloc: "regional", africa: true, seen: true },
  { handle: "dailyexpressug", name: "Daily Express (Uganda)", lean: "Ugandan online newsroom", bloc: "regional", africa: true, seen: true },
  { handle: "ugandanow", name: "Uganda Now (Tabz Live News)", lean: "Ugandan news aggregator", bloc: "regional", africa: true, seen: true },
  { handle: "Bbc_Swahili", name: "BBC Swahili", lean: "BBC World Service, Swahili", bloc: "western", africa: true, lang: "sw", seen: true },
  { handle: "HabariTz", name: "Swahili News", lean: "Swahili news aggregator, Tanzania and Kenya", bloc: "regional", africa: true, lang: "sw", seen: true },
  { handle: "dw_amharic", name: "DW Amharic", lean: "Deutsche Welle, Amharic", bloc: "western", africa: true, lang: "am", seen: true },
  { handle: "fbcenglish", name: "FBC English", lean: "Ethiopian state-affiliated broadcaster", bloc: "regional", africa: true, seen: true },
  { handle: "infolibre_fil_d_actus", name: "InfoLibre Actualités", lean: "DR Congo news aggregator, French", bloc: "regional", africa: true, lang: "fr", seen: true },
  { handle: "afriqueintel", name: "Afrique Intel", lean: "Anonymous aggregator, continental security, French", bloc: "independent", africa: true, lang: "fr", seen: true },
  { handle: "zitamarlive", name: "Zitamar Mozambique Live", lean: "Mozambican independent newsroom, Cabo Delgado", bloc: "independent", africa: true, seen: true },
  // Ethiopia, added at Simon's request (2026-11-24); Addis Standard, Tikvah-Ethiopia and Sputnik Ethiopia were already
  // followed. His bit.ly link leads to AmharaMassMedia. Channel 29 had a public preview page in search results; the
  // others could not be opened from the build environment, so the feed's source list (count 0) shows if one does not
  // exist. Channels close to an armed side in Amhara or Oromia are labelled as such where that is known.
  { handle: "Channel29News", name: "Channel 29", lean: "Ethiopian news channel", bloc: "regional", africa: true, seen: true },
  { handle: "fanatelevision", name: "Fana Television", lean: "Fana Broadcasting, close to the ruling party, Amharic", bloc: "regional", africa: true, lang: "am" },
  { handle: "EthiopianNewsA", name: "Ethiopian News", lean: "Ethiopian news; operator not established", bloc: "regional", africa: true, lang: "am" },
  { handle: "ethpress", name: "Ethiopian Press Agency", lean: "Ethiopian state press agency", bloc: "regional", africa: true, lang: "am" },
  { handle: "OBN_VoiceOfthepeople", name: "Oromia Broadcasting Network", lean: "Oromia regional state broadcaster, Afaan Oromoo", bloc: "regional", africa: true, lang: "om" },
  { handle: "AmharaMassMedia", name: "Amhara Media Corporation", lean: "Amhara regional state broadcaster, Amharic", bloc: "regional", africa: true, lang: "am" },
  { handle: "gpe_central", name: "GPE Central", lean: "Ethiopian news; operator not established", bloc: "regional", africa: true, lang: "am" },
  { handle: "VoiceOfAsaminew", name: "Voice of Asaminew", lean: "Amhara-focused, Amharic; operator not established", bloc: "regional", africa: true, lang: "am" },
  { handle: "andeamharamedia", name: "Ande Amhara Media", lean: "Amhara diaspora media, Amharic; sympathetic to Fano", bloc: "regional", africa: true, lang: "am" },
  { handle: "AmharaGuard", name: "Amhara Guard", lean: "Amhara-focused, Amharic; operator not established", bloc: "regional", africa: true, lang: "am" },
  { handle: "esat_tv1", name: "ESAT", lean: "Ethiopian diaspora broadcaster, Amharic", bloc: "regional", africa: true, lang: "am" },
  { handle: "meseretmedia", name: "Meseret Media", lean: "Ethiopian journalist-run newsroom (Elias Meseret)", bloc: "independent", africa: true, lang: "am" },
  { handle: "abdii_sabaa", name: "Abdii Sabaa", lean: "Oromo-focused, Afaan Oromoo; operator not established", bloc: "regional", africa: true, lang: "om" },
  { handle: "wasulife", name: "Wasu Mohammed", lean: "Ethiopian journalist's channel, Amharic", bloc: "regional", africa: true, lang: "am" },
  { handle: "ethio_mereja", name: "Ethio Mereja", lean: "Ethiopian news, Amharic", bloc: "regional", africa: true, lang: "am" },
  { handle: "brook_news_ethiopia", name: "Brook News Ethiopia", lean: "Ethiopian news, Amharic; operator not established", bloc: "regional", africa: true, lang: "am" },
  { handle: "natnaelmekonnen21", name: "Natnael Mekonnen", lean: "Ethiopian commentator's channel, Amharic", bloc: "regional", africa: true, lang: "am" },
  { handle: "ayuzehabeshanews", name: "Ayu Zehabesha News", lean: "Ethiopian news, Amharic; operator not established", bloc: "regional", africa: true, lang: "am" },
  { handle: "ethionews433", name: "Ethio News 433", lean: "Ethiopian news, Amharic; operator not established", bloc: "regional", africa: true, lang: "am" },
  // Eritrea and Tigrinya, added at Simon's request (2026-11-24). Tigrinya News and Ethio-Eritrea had public preview
  // pages in search results; eritria_news and eritreanpressamharic could not be found or opened.
  { handle: "eritria_news", name: "Eritrea News", lean: "Eritrean news; operator not established", bloc: "regional", africa: true, lang: "ti" },
  { handle: "tigrinyanews", name: "Tigrinya News", lean: "Eritrea and Ethiopia news in Tigrinya; small, operator not established", bloc: "regional", africa: true, lang: "ti", seen: true },
  { handle: "ethio_eritrean_channel", name: "Ethio-Eritrea", lean: "Ethiopia-Eritrea community channel, mostly not news", bloc: "regional", africa: true, lang: "ti", seen: true },
  { handle: "eritreanpressamharic", name: "Eritrean Press (Amharic)", lean: "Eritrean news in Amharic; operator not established", bloc: "regional", africa: true, lang: "am" },
  // Found by search on 2026-11-24, each with a public preview page that day. Channels run by an armed side, or
  // speaking for one, are labelled as a party to the conflict they report.
  { handle: "Tigrai_Ttv", name: "Tigrai Television", lean: "Tigray regional broadcaster, Tigrinya and Amharic; run under the TPLF", bloc: "regional", africa: true, lang: "ti", seen: true },
  { handle: "DimtsiWeyaneTigray", name: "Dimtsi Weyane", lean: "TPLF's own broadcaster, a party to the Tigray conflict", bloc: "regional", africa: true, lang: "ti", seen: true },
  { handle: "DIGITAL_WOYANE", name: "Digital Woyane", lean: "Pro-TPLF channel, Tigrinya, Amharic and English", bloc: "regional", africa: true, lang: "ti", seen: true },
  { handle: "TigrayHorizon", name: "Tigray Horizon", lean: "Tigray news and analysis, Tigrinya; operator not established", bloc: "regional", africa: true, lang: "ti", seen: true },
  { handle: "tigrignafana", name: "FMC Tigrigna", lean: "Fana Media Corporation's Tigrinya service, close to the ruling party", bloc: "regional", africa: true, lang: "ti", seen: true },
  { handle: "mesobtigrigna", name: "Mesob Tigrigna", lean: "Tigrinya news aggregator", bloc: "regional", africa: true, lang: "ti", seen: true },
  { handle: "TheReporterEthiopia", name: "The Reporter (English)", lean: "Ethiopian independent newspaper", bloc: "regional", africa: true, seen: true },
  { handle: "EliasMeseret", name: "Elias Meseret", lean: "Ethiopian journalist's channel, Amharic and English", bloc: "independent", africa: true, lang: "am", seen: true },
  { handle: "JawarOfficial", name: "Jawar Mohammed", lean: "Oromo opposition politician's channel", bloc: "regional", africa: true, seen: true },
  { handle: "merebmedia24", name: "Mereb Media", lean: "Ethiopian news, Amharic; operator not established", bloc: "regional", africa: true, lang: "am", seen: true },
  { handle: "ashara_media", name: "Ashara Media", lean: "Pro-Fano media, Amharic; relays Fano units' claims", bloc: "regional", africa: true, lang: "am", seen: true },
  { handle: "shewafa", name: "Amhara Fano Shewa Command", lean: "A Fano command's own channel, a party to the Amhara conflict", bloc: "regional", africa: true, lang: "am", seen: true },
  { handle: "gfmn21", name: "Global Fano Media", lean: "Pro-Fano media, Amharic; relays Fano units' claims", bloc: "regional", africa: true, lang: "am", seen: true },
  { handle: "ethio251media", name: "Ethio 251 Media", lean: "Pro-Fano media, Amharic; relays Fano units' claims", bloc: "regional", africa: true, lang: "am", seen: true },
  // Mozambique, added at Simon's request (2026-11-24); Zitamar and Rybar were already followed. TV Miramar and 360
  // Mozambique had public preview pages in search results; EmbRusMoz and UltramarTG could not be found or opened.
  // zitamarchat is a discussion group, which Telegram may not show publicly; its count in the source list tells.
  { handle: "tv_miramar_oficial", name: "TV Miramar", lean: "Mozambican private broadcaster, Portuguese", bloc: "regional", africa: true, lang: "pt", seen: true },
  { handle: "EmbRusMoz", name: "Russian Embassy in Mozambique", lean: "Russian embassy, Maputo", bloc: "russian", africa: true, lang: "pt" },
  { handle: "UltramarTG", name: "Ultramar", lean: "Portuguese-language channel on Mozambique; operator not established", bloc: "regional", africa: true, lang: "pt" },
  { handle: "zitamarchat", name: "Zitamar Chat", lean: "Zitamar News readers' discussion group; posts are readers', not Zitamar's", bloc: "independent", africa: true },
  { handle: "moz360", name: "360 Mozambique", lean: "Mozambican business and economy newsroom, English", bloc: "regional", africa: true, seen: true },
  // Somalia, added at Simon's request (2026-11-24); Radio Muqdisho, The Somali Digest, SNTV and Garowe Online were
  // already followed. Puntland's counter-terrorism channel had a public preview page in search results; the other
  // seven could not be found by search or opened, so the source list (count 0) shows if one does not exist.
  { handle: "HawlgalkaCiribtirkaArgagixisadPL", name: "Puntland Counter-Terrorism Operations", lean: "Puntland's counter-terrorism command, a party to the fight against IS-Somalia and al-Shabaab", bloc: "regional", africa: true, lang: "so", seen: true },
  { handle: "SONNALive", name: "SONNA", lean: "Somali National News Agency, federal state media", bloc: "regional", africa: true, lang: "so" },
  { handle: "radiopuntland1", name: "Radio Puntland", lean: "Puntland state radio", bloc: "regional", africa: true, lang: "so" },
  { handle: "RadioDaljir", name: "Radio Daljir", lean: "Somali private radio network", bloc: "regional", africa: true, lang: "so" },
  { handle: "BBCnewssomali", name: "BBC Somali", lean: "BBC World Service, Somali", bloc: "western", africa: true, lang: "so" },
  { handle: "sbcsomalitv", name: "SBC Somali TV", lean: "Somali broadcaster, Puntland-based", bloc: "regional", africa: true, lang: "so" },
  { handle: "gaylanmedia0", name: "Gaylan Media", lean: "Somali news; operator not established", bloc: "regional", africa: true, lang: "so" },
  { handle: "ZakariyeTimacade", name: "Zakariye Timacade", lean: "Somali journalist's or commentator's channel; not established", bloc: "regional", africa: true, lang: "so" },
  // Found by search on 2026-11-24, each with a public preview page that day.
  { handle: "plpoliceforce", name: "Puntland Police Force", lean: "Puntland police, a party to the fight against IS-Somalia", bloc: "regional", africa: true, lang: "so", seen: true },
  { handle: "KaabSomaliTv", name: "Kaab TV", lean: "Somali broadcaster, Somali and English", bloc: "regional", africa: true, lang: "so", seen: true },
  { handle: "somalilandpost", name: "Somaliland Post", lean: "Hargeisa-based news site, Somali", bloc: "regional", africa: true, lang: "so", seen: true },
  { handle: "srtvnews2", name: "SRTV Somali", lean: "Somali Regional State (Ethiopia) broadcaster", bloc: "regional", africa: true, lang: "so", seen: true },
  // Central Africa, the Great Lakes, the Sahel and North Africa, added at Simon's request (2026-11-24). Africa Intel,
  // Afrique Intel, Rybar, AllAfrica and Congonet 24 were already followed. NAN Africa, Military-News and Burundi Bwacu
  // had public preview pages in search results; the others could not be found or opened.
  { handle: "nanafrica", name: "Northern Africa News (NAN)", lean: "North Africa news by independent journalists, Arabic", bloc: "regional", africa: true, lang: "ar", seen: true },
  { handle: "africanewsofficial", name: "Africanews", lean: "Pan-African broadcaster (Euronews group)", bloc: "regional", africa: true },
  { handle: "m23drcongonordkivu", name: "M23 North Kivu", lean: "Channel on the M23/AFC in North Kivu; may speak for a party to the war", bloc: "regional", africa: true, lang: "fr" },
  { handle: "AlwihdaInfo", name: "Alwihda Info", lean: "Chadian news site, French", bloc: "regional", africa: true, lang: "fr" },
  { handle: "newtimesrwanda", name: "The New Times (Rwanda)", lean: "Rwandan newspaper, close to the government", bloc: "regional", africa: true },
  { handle: "PacifiqueNininahazwe", name: "Burundi Bwacu", lean: "Exiled Burundian activist's channel, Kirundi and French; opposed to the government", bloc: "regional", africa: true, lang: "rn", seen: true },
  { handle: "ugandanewsfeeds247", name: "Uganda News Feeds 24/7", lean: "Ugandan news aggregator; operator not established", bloc: "regional", africa: true },
  { handle: "ugandanpolitics", name: "Ugandan Politics", lean: "Ugandan political news; operator not established", bloc: "regional", africa: true },
  { handle: "infostchad235", name: "Infos Tchad 235", lean: "Chadian news, French; operator not established", bloc: "regional", africa: true, lang: "fr" },
  { handle: "SahelActu", name: "Sahel Actu", lean: "Sahel news, French; operator not established", bloc: "regional", africa: true, lang: "fr" },
  { handle: "LibyaAlhadath_Channel", name: "Libya Al Hadath", lean: "Benghazi-based TV aligned with Haftar's LNA, a party to Libya's conflict, Arabic", bloc: "regional", africa: true, lang: "ar" },
  // Found by search on 2026-11-24, each with a public preview page that day.
  { handle: "NaimInfo2", name: "Naïm Infos", lean: "Sahel security news by Naïm Touré, French; relays JNIM claims and army abuses alike", bloc: "independent", africa: true, lang: "fr", seen: true },
  { handle: "boubafane", name: "Bouba Fané News", lean: "Malian news, French", bloc: "regional", africa: true, lang: "fr", seen: true },
  { handle: "corpsafrica", name: "Afrikanskiy Korpus", lean: "Russian channel speaking for Russia's Africa Corps, a party to the Sahel conflict, Russian", bloc: "russian", africa: true, lang: "ru", seen: true },
  { handle: "jeuneafriquenews", name: "Jeune Afrique", lean: "Paris-based pan-African magazine, French", bloc: "western", africa: true, lang: "fr", seen: true },
  { handle: "pravdacfcom", name: "Pravda CF", lean: "Central African site of the Russian 'Pravda' network, French", bloc: "russian", africa: true, lang: "fr", seen: true },
  { handle: "CameroonTribune", name: "Cameroon Tribune", lean: "Cameroonian state newspaper, French", bloc: "regional", africa: true, lang: "fr", seen: true },
  // Added at Simon's request (2026-12-07), with a public preview page that day. Its stated focus is attacks on white
  // South Africans and land expropriation: a single-issue, racially framed channel, labelled as such.
  { handle: "SouthAfricaReports", name: "South Africa Reports", lean: "Anonymous single-issue channel on attacks on white South Africans; racially framed", bloc: "independent", africa: true, seen: true },
  { handle: "ZA_future_of_the_West", name: "South Africa, future of the West", lean: "Anonymous channel on riots, farm attacks and attacks on civilians; racially framed, forwards unverified", bloc: "independent", africa: true, seen: true },
];

/** The single outlet every Telegram post is filed under in the escalation pipeline, so that no number of channels can corroborate one another. */
export const TELEGRAM_OUTLET = "t.me";
/** Africa channels read on one tick. With a five-minute tick and about 130 channels, each is read every fifteen
 *  minutes (the stored reading's lifetime below), so a busy channel is not left for long. */
const PIPELINE_CHANNELS_PER_TICK = 44;
/** One t.me/s page holds a channel's latest ~20 posts. A reading pages back (?before=) until it reaches posts
 *  already held or 72 hours back, at most this many pages, so a busy channel's posts between readings are not lost. */
const MAX_PAGES_PER_READ = 4;
/** Posts kept per Africa channel: the readings are added together, not replaced, over the 72-hour window. */
const STORED_POSTS_PER_CHANNEL = 150;
const STORED_TEXT_CHARS = 2500;
/** How long a stored reading of an Africa channel is used before the channel is read again. */
const AFRICA_CHANNEL_TTL_MS = 15 * 60_000;

/**
 * Wire services and national newsrooms — covers the ground the channels
 * above ignore (Africa, South/East Asia, Latin America), publishes on a
 * schedule, and keeps going if Telegram blocks a host.
 */
const WIRE_FEEDS: (Feed & { url: string })[] = [
  { handle: "bbc", url: "https://feeds.bbci.co.uk/news/world/rss.xml", name: "BBC World", lean: "British public broadcaster", bloc: "western" },
  { handle: "guardian", url: "https://www.theguardian.com/world/rss", name: "The Guardian", lean: "British newsroom", bloc: "western" },
  { handle: "aljazeera", url: "https://www.aljazeera.com/xml/rss/all.xml", name: "Al Jazeera", lean: "Qatari broadcaster", bloc: "regional" },
  { handle: "timesofisrael", url: "https://www.timesofisrael.com/feed/", name: "Times of Israel", lean: "Israeli newsroom", bloc: "regional" },
  { handle: "tass", url: "https://tass.com/rss/v2.xml", name: "TASS", lean: "Russian state agency", bloc: "russian" },
  { handle: "anadolu", url: "https://www.aa.com.tr/en/rss/default?cat=world", name: "Anadolu Agency", lean: "Turkish state agency", bloc: "regional" },
  { handle: "scmp", url: "https://www.scmp.com/rss/91/feed", name: "SCMP", lean: "Hong Kong newsroom", bloc: "regional" },
  { handle: "cna", url: "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml", name: "CNA", lean: "Singaporean broadcaster", bloc: "regional" },
  { handle: "africanews", url: "https://www.africanews.com/feed/rss", name: "Africanews", lean: "Pan-African newsroom", bloc: "regional" },
  // Added at Simon's request for deeper Africa coverage. Each URL below was
  // individually fetched and confirmed to return live, parseable RSS/RDF
  // XML before being hardcoded here (2026-09-29) — none of this is guessed.
  { handle: "allafrica", url: "https://allafrica.com/tools/headlines/rdf/africa/headlines.rdf", name: "AllAfrica", lean: "Pan-African wire aggregator", bloc: "regional" },
  { handle: "dabanga", url: "https://www.dabangasudan.org/en/feed", name: "Radio Dabanga", lean: "Sudan-focused exile newsroom", bloc: "regional" },
  { handle: "sudantribune", url: "https://sudantribune.com/feed", name: "Sudan Tribune", lean: "Sudanese diaspora newsroom", bloc: "regional" },
  { handle: "dw", url: "https://rss.dw.com/rdf/rss-en-all", name: "DW (Deutsche Welle)", lean: "German public broadcaster", bloc: "western" },
];

// Raised from 8/5 at Simon's request ("only pulling a few" — nothing was
// being filtered out by keyword or topic here; these two counts were
// simply how many of each source's most-recent items got kept per fetch
// cycle). Telegram channels post far more than 8 times in a 72h window and
// wire RSS feeds carry far more than 5 items — this just stops throwing
// the rest away. t.me/s/<channel> only serves ~20 posts per page; the Africa
// channels now page back for more (readChannelSince) and keep up to
// STORED_POSTS_PER_CHANNEL.
const ITEMS_PER_WIRE = 25;
const CHANNEL_TTL_MS = 3 * 60_000;
const WIRE_TTL_MS = 5 * 60_000;
export const MAX_POST_AGE_MS = 72 * 3_600_000;
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// Scoring only — nothing here ever excludes an item from the feed, it only
// decides how each already-included item's risk_score/risk_keywords look.
// Broadened at Simon's request to cover security and humanitarian
// vocabulary, not just direct-conflict/military terms, since analysts
// reading this feed care about displacement and famine reporting as much
// as strikes and shelling.
const RISK_KEYWORDS = [
  // conflict / military
  "war", "missile", "strike", "attack", "crisis", "tension", "military", "conflict", "defense", "clash",
  "nuclear", "invasion", "bomb", "drone", "weapon", "sanctions", "ceasefire", "escalation", "killed",
  "destroyed", "operation", "casualty", "frontline", "threat", "shelling", "airstrike", "ambush",
  "offensive", "insurgency", "militia", "mutiny", "coup", "rebel", "warlord", "artillery", "gunfire",
  "explosion", "landmine", "siege", "occupation", "annexation",
  // security / crime / civil unrest
  "terrorism", "extremist", "kidnap", "abduction", "hostage", "banditry", "smuggling", "trafficking",
  "riot", "protest", "unrest", "crackdown", "arrest", "detain", "curfew", "blockade", "sabotage",
  "assassination", "massacre", "atrocity", "genocide", "ethnic cleansing", "piracy",
  // humanitarian
  "famine", "starvation", "malnutrition", "displaced", "displacement", "refugee", "asylum", "idp",
  "humanitarian", "aid", "relief", "epidemic", "outbreak", "cholera", "drought", "flood", "food insecurity",
  "shortage", "evacuation", "disaster", "emergency", "crisis response",
];

const RISK_PATTERNS = RISK_KEYWORDS.map((kw) => ({ kw, rx: new RegExp(`\\b${kw === "casualty" ? "casualt(?:y|ies)" : `${kw}(?:s|es|ed|ing)?`}\\b`, "i") }));

const KEYWORD_COORDS: Record<string, [number, number]> = {
  ukraine: [49.487, 31.272], kyiv: [50.45, 30.523], russia: [61.524, 105.318], moscow: [55.755, 37.617],
  israel: [31.046, 34.851], gaza: [31.416, 34.333], iran: [32.427, 53.688], lebanon: [33.854, 35.862],
  syria: [34.802, 38.996], yemen: [15.552, 48.516], china: [35.861, 104.195], taiwan: [23.697, 120.96],
  "united states": [38.907, -77.036], europe: [48.8, 2.3], "middle east": [31.5, 34.8],
  sudan: [12.863, 30.218], somalia: [5.152, 46.199], ethiopia: [9.145, 40.49], drc: [-4.038, 21.759],
  "democratic republic of congo": [-4.038, 21.759], mali: [17.571, -3.996], niger: [17.608, 8.082],
  nigeria: [9.082, 8.675], "burkina faso": [12.238, -1.561], libya: [26.336, 17.229], africa: [1.0, 20.0],
  "south sudan": [7.862, 29.918], kenya: [-0.023, 37.906], uganda: [1.373, 32.29], rwanda: [-1.94, 29.874],
  burundi: [-3.373, 29.919], "central african republic": [6.611, 20.939], chad: [15.454, 18.732],
  cameroon: [7.37, 12.35], "cote d'ivoire": [7.54, -5.55], "ivory coast": [7.54, -5.55], senegal: [14.497, -14.452],
  mozambique: [-18.665, 35.529], zimbabwe: [-19.015, 29.155], egypt: [26.82, 30.802], tunisia: [33.887, 9.537],
  algeria: [28.033, 1.659], morocco: [31.792, -7.093], "south africa": [-30.559, 22.937], eritrea: [15.179, 39.782],
  djibouti: [11.825, 42.59], mauritania: [21.007, -10.94], guinea: [9.946, -9.696], togo: [8.619, 0.825],
  gabon: [-0.804, 11.609], congo: [-0.228, 15.827], angola: [-11.202, 17.874], zambia: [-13.134, 27.849],
  madagascar: [-18.767, 46.869], benin: [9.307, 2.315], ghana: [7.947, -1.023], liberia: [6.428, -9.43],
  "sierra leone": [8.461, -11.779], gambia: [13.444, -15.31], pakistan: [30.375, 69.345], afghanistan: [33.939, 67.71],
  "north korea": [40.34, 127.51], venezuela: [6.424, -66.59], myanmar: [21.914, 95.956], haiti: [18.971, -72.285],
  india: [20.594, 78.963], armenia: [40.069, 45.038], azerbaijan: [40.143, 47.577], georgia: [42.315, 43.357],
  "north macedonia": [41.608, 21.745], serbia: [44.017, 21.006], kosovo: [42.603, 20.903], bosnia: [43.916, 17.679],
};

/** Public entry points reused by africaWireCrawl.ts (the deeper-coverage
 *  African country/pan-African/institutional source crawl) so it produces
 *  items in exactly the same shape as this module's own feed, rather than
 *  duplicating the RSS parsing and text-cleanup logic. */
export { parseRSSItems, hashId, BROWSER_UA };

/** One point of base, two per distinct risk term matched, capped at 10 — matched terms travel with the score. */
export function scoreRisk(text: string): { score: number; matched: string[] } {
  const matched = RISK_PATTERNS.filter((p) => p.rx.test(text)).map((p) => p.kw);
  return { score: Math.min(10, 1 + matched.length * 2), matched };
}

/**
 * Sorted longest-keyword-first, once at module load, and matched on word
 * boundaries — fixes a real mispin bug: "sudan" is a plain substring of
 * "south sudan", and (separately) "africa" is a substring of "african",
 * so a naive first-match-wins scan over the object's declaration order
 * pinned every South Sudan report to Sudan's centroid, and every mention of
 * "African Union"/"South Africa"/"Central African Republic" to the generic
 * continent centroid. Checking the longest keyword first means "south
 * sudan" and "central african republic" win over their shorter substrings
 * whenever both are present in the text, and \b word boundaries stop
 * "africa" from matching inside "african" at all.
 */
const KEYWORD_COORDS_BY_LENGTH = Object.entries(KEYWORD_COORDS)
  .sort((a, b) => b[0].length - a[0].length)
  .map(([keyword, coords]) => ({ keyword, coords, rx: new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i") }));

/** Resolves a place name to a preset country/region centroid — not the location of the reported event. */
export function findCoords(text: string): { coords: [number, number]; anchor: string } | null {
  for (const { keyword, coords, rx } of KEYWORD_COORDS_BY_LENGTH) {
    if (rx.test(text)) return { coords, anchor: keyword };
  }
  return null;
}

export function recentPosts(posts: TelegramPost[], now = Date.now()): TelegramPost[] {
  return posts.filter((p) => now - Date.parse(p.publishedAt) <= MAX_POST_AGE_MS).slice(-STORED_POSTS_PER_CHANNEL);
}

export interface ChannelPost { post: TelegramPost; channel: Pick<Feed, "handle" | "name" | "lean" | "bloc"> }

/** Folds the same report posted by several channels into one story: earliest post leads, others listed as carrying it. */
export function mergeCrossPosts(posts: ChannelPost[]): { lead: ChannelPost; carriedBy: ChannelPost[] }[] {
  const byKey = new Map<string, ChannelPost[]>();
  for (const p of posts) {
    const fp = fingerprint(p.post.text);
    const key = fp.split(" ").length >= 6 ? fp : `id:${p.post.id}`;
    byKey.set(key, [...(byKey.get(key) || []), p]);
  }
  return [...byKey.values()].map((group) => {
    const [lead, ...rest] = [...group].sort((a, b) => Date.parse(a.post.publishedAt) - Date.parse(b.post.publishedAt));
    const seen = new Set([lead.channel.handle]);
    const carriedBy = rest.filter((c) => {
      if (seen.has(c.channel.handle)) return false;
      seen.add(c.channel.handle);
      return true;
    });
    return { lead, carriedBy };
  });
}

interface RssItem { title: string; description: string; link: string; pubDate: string; source: string }

function parseRSSItems(xml: string, sourceName: string): RssItem[] {
  const items: RssItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const itemXml = match[1];
    const getTag = (tag: string) => {
      const m = itemXml.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>|<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return (m?.[1] || m?.[2] || "").trim();
    };
    const title = htmlToText(getTag("title"));
    const pubDate = getTag("pubDate");
    if (!title || !pubDate || Number.isNaN(Date.parse(pubDate))) continue;
    items.push({ title: title.length > 140 ? `${title.substring(0, 140)}…` : title, description: htmlToText(getTag("description")), link: getTag("link"), pubDate: new Date(pubDate).toISOString(), source: sourceName });
  }
  return items;
}

function wirePost(item: RssItem, feed: Feed): TelegramPost {
  const text = item.description && item.description !== item.title ? `${item.title}\n\n${item.description}` : item.title;
  const { headline, summary, flag } = splitHeadline(text);
  return {
    id: `${feed.handle}/${hashId(item.link || item.title)}`,
    channel: feed.handle,
    url: item.link,
    publishedAt: item.pubDate,
    text,
    headline,
    flag,
    summary,
    media: null,
    forwardedFrom: null,
    replyTo: null,
    views: null,
  };
}

/** Deterministic short id — a stand-in for the reference platform's Node crypto.createHash('md5'), which Workers don't have. Not security-sensitive, just needs to be stable. */
function hashId(s: string): string {
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

function sourceRef(channel: Feed): string {
  const wire = WIRE_FEEDS.find((f) => f.handle === channel.handle);
  if (!wire) return `t.me/${channel.handle}`;
  try {
    return new URL(wire.url).hostname.replace(/^www\./, "");
  } catch {
    return channel.handle;
  }
}

interface Carrier { source: string; source_name: string; lean: string; bloc: Bloc; link: string; published: string }

export interface OsintAlertItem {
  id: string;
  title: string;
  summary: string;
  description: string;
  link: string;
  published: string;
  source: string;
  source_name: string;
  lean: string | null;
  bloc: Bloc | null;
  flag: TelegramPost["flag"];
  also_reported_by: Carrier[];
  risk_score: number;
  risk_method: string;
  risk_keywords: string[];
  coords: [number, number] | null;
  coords_default: boolean;
  coords_anchor: string | null;
}

export interface OsintFeedPayload {
  alerts: OsintAlertItem[];
  total: number;
  sources: { handle: string; name: string; lean: string; bloc: Bloc; kind: "telegram" | "wire"; count: number; latest: string | null }[];
  fetchedAt: string;
}

async function fetchChannel(channel: Feed, before?: number): Promise<TelegramPost[]> {
  const res = await fetch(`https://t.me/s/${channel.handle}${before ? `?before=${before}` : ""}`, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": BROWSER_UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseChannelPage(await res.text(), channel.handle);
}

const postNumber = (p: TelegramPost) => Number(p.id.split("/").pop()) || 0;

/**
 * A channel's posts since it was last read: the latest page, then older pages (?before=) until a page reaches a
 * post already held, a post older than 72 hours, or the page limit. A failure after the first page keeps what was
 * read so far.
 */
export async function readChannelSince(channel: Feed, known: Set<string>, now: number, read: (c: Feed, before?: number) => Promise<TelegramPost[]> = fetchChannel, maxPages = MAX_PAGES_PER_READ): Promise<TelegramPost[]> {
  const got = new Map<string, TelegramPost>();
  let page = await read(channel);
  for (let i = 0; ; i++) {
    for (const p of page) got.set(p.id, p);
    if (!page.length || i + 1 >= maxPages) break;
    const oldest = page.reduce((a, b) => (postNumber(b) < postNumber(a) ? b : a));
    if (page.some((p) => known.has(p.id)) || now - Date.parse(oldest.publishedAt) > MAX_POST_AGE_MS || postNumber(oldest) <= 1) break;
    try {
      page = await read(channel, postNumber(oldest));
    } catch {
      break;
    }
  }
  return [...got.values()].sort((a, b) => postNumber(a) - postNumber(b));
}

/** Stored and new posts together: newest reading wins, 72 hours at most, the latest STORED_POSTS_PER_CHANNEL. */
export function mergePosts(stored: TelegramPost[], fresh: TelegramPost[], now: number): TelegramPost[] {
  const m = new Map(stored.map((p) => [p.id, p]));
  for (const p of fresh) m.set(p.id, p);
  return [...m.values()]
    .filter((p) => now - Date.parse(p.publishedAt) <= MAX_POST_AGE_MS)
    .sort((a, b) => postNumber(a) - postNumber(b))
    .slice(-STORED_POSTS_PER_CHANNEL);
}

async function fetchWire(feed: Feed & { url: string }): Promise<TelegramPost[]> {
  const res = await fetch(feed.url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": BROWSER_UA, Accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.8" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const items = parseRSSItems(await res.text(), feed.name).slice(0, ITEMS_PER_WIRE);
  return items.map((item) => wirePost(item, feed)).sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt));
}

/** Tiny per-source cache — mirrors this backend's existing shared-cache pattern (OpenSky, satellites) so N viewers cost one upstream fetch per window, not N. */
const sourceCache = new Map<string, { at: number; ttl: number; data: TelegramPost[] }>();
async function cachedFetch(key: string, ttl: number, load: () => Promise<TelegramPost[]>): Promise<TelegramPost[]> {
  const hit = sourceCache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.data;
  const data = await load();
  sourceCache.set(key, { at: Date.now(), ttl, data });
  return data;
}

/** The wire-service items alone (no Telegram), for the escalation pipeline
 *  (escalationIncidents.ts) to read in full — these are real article URLs,
 *  unlike Telegram posts. Shares buildOsintFeed's per-source cache, so this
 *  costs no extra upstream fetches while that cache is warm. */
export async function fetchWireArticleItems(): Promise<{ title: string; description: string; link: string; published: string; domain: string }[]> {
  const now = Date.now();
  const perFeed = await Promise.all(
    WIRE_FEEDS.map(async (feed) => ({ feed, posts: await cachedFetch(`wire:${feed.handle}`, WIRE_TTL_MS, () => fetchWire(feed)).catch(() => [] as TelegramPost[]) }))
  );
  return perFeed.flatMap(({ feed, posts }) =>
    recentPosts(posts, now)
      .filter((p) => /^https?:\/\//i.test(p.url))
      .map((p) => ({ title: p.headline, description: p.text, link: p.url, published: p.publishedAt, domain: sourceRef(feed) }))
  );
}

/**
 * The Africa channels are too many to read on every request, so each one's latest reading is kept in D1 and only
 * the few that are oldest are read again on any one call. The feed and the escalation pipeline share the store.
 */
const africaSchemaReady = new WeakSet<object>();
async function ensureAfricaSchema(db: D1Database): Promise<void> {
  if (africaSchemaReady.has(db)) return;
  await db
    .prepare(`CREATE TABLE IF NOT EXISTS telegram_channel_cache (handle TEXT PRIMARY KEY, fetched_at TEXT NOT NULL, status TEXT NOT NULL, posts TEXT NOT NULL)`)
    .run();
  africaSchemaReady.add(db);
}

/** Which Africa channels to read now: those never read or read longest ago, a few at a time. */
export function africaChannelsDue(readAt: Map<string, number>, now: number, perCall = PIPELINE_CHANNELS_PER_TICK): string[] {
  return TELEGRAM_CHANNELS.filter((c) => c.africa)
    .map((c) => ({ handle: c.handle, at: readAt.get(c.handle) ?? 0 }))
    .filter((c) => now - c.at >= AFRICA_CHANNEL_TTL_MS)
    .sort((a, b) => a.at - b.at)
    .slice(0, perCall)
    .map((c) => c.handle);
}

type ChannelReader = (channel: Feed, before?: number) => Promise<TelegramPost[]>;

/** Latest stored posts for every Africa channel, after reading the few that are due. */
export async function africaChannelPosts(db: D1Database, now = Date.now(), read: ChannelReader = fetchChannel, readDue = true): Promise<Map<string, { posts: TelegramPost[]; fetchedAt: string | null; status: string | null }>> {
  await ensureAfricaSchema(db);
  const rows = await db.prepare(`SELECT handle, fetched_at, status, posts FROM telegram_channel_cache`).all<{ handle: string; fetched_at: string; status: string; posts: string }>();
  const out = new Map<string, { posts: TelegramPost[]; fetchedAt: string | null; status: string | null }>();
  for (const r of rows.results ?? []) {
    let posts: TelegramPost[] = [];
    try { posts = JSON.parse(r.posts) as TelegramPost[]; } catch { /* a damaged row reads as empty and is replaced on the next reading */ }
    out.set(r.handle, { posts, fetchedAt: r.fetched_at, status: r.status });
  }
  const readAt = new Map([...out].map(([h, v]) => [h, Date.parse(v.fetchedAt ?? "") || 0]));
  const due = readDue ? africaChannelsDue(readAt, now) : [];
  await Promise.all(
    due.map(async (handle) => {
      const channel = TELEGRAM_CHANNELS.find((c) => c.handle === handle)!;
      const held = out.get(handle)?.posts ?? [];
      let posts: TelegramPost[] = held;
      let status = "ok";
      try {
        const fresh = await readChannelSince(channel, new Set(held.map((p) => p.id)), now, read);
        if (fresh.length === 0 && held.length === 0) status = "no posts found: the channel may not exist, may be private, or may have previews turned off";
        posts = mergePosts(held, fresh, now);
      } catch (err) {
        status = `could not be read: ${err instanceof Error ? err.message : String(err)}`;
      }
      const fetchedAt = new Date(now).toISOString();
      out.set(handle, { posts, fetchedAt, status });
      await db
        .prepare(`INSERT INTO telegram_channel_cache (handle, fetched_at, status, posts) VALUES (?,?,?,?) ON CONFLICT(handle) DO UPDATE SET fetched_at = excluded.fetched_at, status = excluded.status, posts = excluded.posts`)
        .bind(handle, fetchedAt, status, JSON.stringify(posts.map((p) => ({ ...p, text: p.text.slice(0, STORED_TEXT_CHARS), media: p.media ? { ...p.media, video: null } : null }))))
        .run()
        .catch((err) => console.error("[telegram] could not store", handle, err));
    })
  );
  return out;
}

/** Every Africa channel with when it was last read and what came back, for checking which handles are alive. */
export async function africaChannelStatus(db: D1Database, now = Date.now()) {
  const stored = await africaChannelPosts(db, now, fetchChannel, false);
  return TELEGRAM_CHANNELS.filter((c) => c.africa).map((c) => {
    const s = stored.get(c.handle);
    const recent = s ? recentPosts(s.posts, now) : [];
    return { handle: c.handle, name: c.name, lean: c.lean, bloc: c.bloc, lang: c.lang ?? "en", seenInSearch: !!c.seen, fetchedAt: s?.fetchedAt ?? null, status: s?.status ?? "not read yet", posts72h: recent.length, latest: s?.posts.length ? s.posts[s.posts.length - 1].publishedAt : null };
  });
}

/**
 * Recent posts from every Telegram channel the Lens follows, for the escalation pipeline. A post has no article
 * behind it, so the pipeline codes it from its own text, as a single-source claim under the one outlet "t.me".
 * `regional` is true for the Africa-focused channels; the global channels mostly report on other wars, so the
 * pipeline keeps only their posts that mention somewhere it covers.
 */
export async function fetchTelegramPostItems(db: D1Database, now = Date.now()): Promise<{ title: string; text: string; link: string; published: string; channel: string; english: boolean; regional: boolean }[]> {
  const stored = await africaChannelPosts(db, now);
  const global = await Promise.all(
    TELEGRAM_CHANNELS.filter((c) => !c.africa).map(async (channel) => ({ channel, posts: await cachedFetch(`tg:${channel.handle}`, CHANNEL_TTL_MS, () => fetchChannel(channel)).catch(() => [] as TelegramPost[]) }))
  );
  const all = [...TELEGRAM_CHANNELS.filter((c) => c.africa).map((channel) => ({ channel, posts: stored.get(channel.handle)?.posts ?? [] })), ...global];
  return all.flatMap(({ channel, posts }) =>
    recentPosts(posts, now)
      .filter((p) => p.text.length >= 60 && /^https?:\/\//i.test(p.url))
      .map((p) => ({ title: `${p.headline} (Telegram: ${channel.name})`, text: p.text, link: p.url, published: p.publishedAt, channel: channel.name, english: !channel.lang, regional: !!channel.africa }))
  );
}

export async function buildOsintFeed(db?: D1Database): Promise<OsintFeedPayload> {
  const now = Date.now();
  // Africa channels come from the shared store (a few are re-read per call); without a database they are left out.
  const africa = db ? await africaChannelPosts(db, now).catch(() => new Map<string, { posts: TelegramPost[] }>()) : new Map<string, { posts: TelegramPost[] }>();
  const all = await Promise.all([
    ...TELEGRAM_CHANNELS.filter((c) => c.africa).map(async (channel) => ({ channel, kind: "telegram" as const, all: africa.get(channel.handle)?.posts ?? [] })),
    ...TELEGRAM_CHANNELS.filter((c) => !c.africa).map(async (channel) => ({ channel, kind: "telegram" as const, all: await cachedFetch(`tg:${channel.handle}`, CHANNEL_TTL_MS, () => fetchChannel(channel)).catch(() => [] as TelegramPost[]) })),
    ...WIRE_FEEDS.map(async (feed) => ({ channel: feed, kind: "wire" as const, all: await cachedFetch(`wire:${feed.handle}`, WIRE_TTL_MS, () => fetchWire(feed)).catch(() => [] as TelegramPost[]) })),
  ]);

  const sources = all.map(({ channel, kind, all: posts }) => ({
    handle: channel.handle,
    name: channel.name,
    lean: channel.lean,
    bloc: channel.bloc,
    kind,
    count: recentPosts(posts, now).length,
    latest: posts.length ? posts[posts.length - 1].publishedAt : null,
  }));

  const stories = mergeCrossPosts(all.flatMap(({ channel, all: posts }) => recentPosts(posts, now).map((post) => ({ post, channel }))));

  const alerts: OsintAlertItem[] = stories.map(({ lead: { post, channel }, carriedBy }) => {
    const risk = scoreRisk(post.text);
    const located = findCoords(post.text);
    return {
      id: hashId(post.url),
      title: post.headline,
      summary: post.summary,
      description: post.text,
      link: post.url,
      published: post.publishedAt,
      source: sourceRef(channel),
      source_name: channel.name,
      lean: channel.lean,
      bloc: channel.bloc,
      flag: post.flag,
      also_reported_by: carriedBy.map((c) => ({ source: sourceRef(c.channel), source_name: c.channel.name, lean: c.channel.lean, bloc: c.channel.bloc, link: c.post.url, published: c.post.publishedAt })),
      risk_score: risk.score,
      risk_method: "keyword-count",
      risk_keywords: risk.matched,
      coords: located ? located.coords : null,
      coords_default: !located,
      coords_anchor: located ? located.anchor : null,
    };
  });

  alerts.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));

  return { alerts, total: alerts.length, sources, fetchedAt: new Date().toISOString() };
}
