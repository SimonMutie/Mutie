import type { AfricaSource } from "./africaSources";

/**
 * X accounts reporting on security and conflict in Africa and the Middle East (requested 22 Dec 2026): journalists,
 * analysts, media, research bodies, open-source trackers and official accounts, reviewed one by one under X's rules
 * (lib/xPolicy.ts). Kept as a list, one line per account, and turned into X searches below, so adding or dropping an
 * account is a one-line change. Accounts the other source files already read in full are not repeated here: a post
 * is paid for each time it is read.
 *
 *  - `all`: every post is read.
 *  - `conflict`: only posts with a word of violence or attack, for outlets and people who also post on much else.
 *  - `world`: accounts covering the whole world: only such posts that also name a place in Africa or the Middle East.
 *
 * `expect` is set where the handle could not be confirmed from a second source when it was added: the account's
 * display name must match it, or its posts are set aside and it is reported under Settings (lib/xAccounts.ts), so a
 * look-alike never speaks as the organisation.
 *
 * `country` is where the account's reporting centres, as for any source; it is never used to place an incident.
 */
export interface XSecurityAccount {
  handle: string;
  /** Who it is, shown with every report resting on it (merged into data/xAccountLeans.ts). */
  lean: string;
  country: string;
  read: "all" | "conflict" | "world";
  expect?: RegExp;
}

const a = (handle: string, country: string, read: XSecurityAccount["read"], lean: string, expect?: RegExp): XSecurityAccount => ({ handle, country, read, lean, expect });

export const X_SECURITY_ACCOUNTS: XSecurityAccount[] = [
  // Sahel
  a("MENASTREAM", "PAN", "all", "Research consultancy (Sahel armed groups)"),
  a("osintwestafrica", "PAN", "all", "Open-source tracker (West Africa; anonymous, new in 2026)"),
  a("truettershoff", "PAN", "all", "Analyst (Konrad Adenauer Foundation, Sahel)"),
  // Nigeria and Lake Chad
  a("ZagazOlaMakama", "NG", "all", "Security analyst (Lake Chad; close to the Nigerian military)"),
  a("bulamabukarti", "NG", "all", "Analyst (Bridgeway Foundation)"),
  a("jh_barnett", "NG", "all", "Analyst / researcher (Nigeria armed groups)"),
  a("ankaboy", "NG", "all", "Journalist (Yusuf Anka; north-west Nigeria)"),
  a("HumAngle_", "NG", "all", "National media (Nigeria; conflict reporting)"),
  // Sudan
  a("sudanwarmonitor", "SD", "all", "Conflict monitor (Sudan)"),
  a("moehash1", "SD", "all", "Journalist"),
  a("HRL_YaleSPH", "SD", "all", "Research institute (Yale Humanitarian Research Lab; satellite imagery)", /yale|humanitarian research/i),
  a("_hudsonc", "SD", "conflict", "Analyst (former US official)"),
  // Horn of Africa
  a("hornobserver", "SO", "all", "Somali media"),
  a("HornReview", "ET", "all", "Research institute (Ethiopia; favours Ethiopia's position)"),
  // DR Congo and Great Lakes
  a("BarometreKST", "CD", "all", "Conflict monitor (Kivu Security Tracker)"),
  a("ebuteli", "CD", "all", "Research institute (DR Congo)"),
  a("L4ingstone", "CD", "all", "Journalist"),
  a("KivuMorningPost", "CD", "all", "Local media (eastern DRC)"),
  a("michombero", "CD", "all", "Journalist (Daniel Michombero; Goma)"),
  a("StanysBujakera", "CD", "all", "Journalist"),
  // Mozambique
  a("ZitamarNews", "MZ", "all", "Specialist media (Mozambique)"),
  // Libya
  a("JMJalel_H", "LY", "all", "Analyst (Libya)"),
  a("AhmedElumami", "LY", "all", "Journalist (Reuters; Libya)"),
  a("LibyaReview", "LY", "all", "Media (Libya; lean not established)", /libya\s*review/i),
  // Africa-wide
  a("liam_karr", "PAN", "all", "Analyst (Critical Threats)"),
  a("caleb_weiss7", "PAN", "all", "Analyst (Long War Journal)"),
  a("USAfricaCommand", "PAN", "all", "Military (US Africa Command)", /africa\s*command|africom/i),
  a("ReutersAfrica", "PAN", "conflict", "International media"),
  a("BBCAfrica", "PAN", "conflict", "International media"),
  a("RFIAfrique", "PAN", "conflict", "International media"),
  // Syria
  a("Charles_Lister", "SY", "all", "Analyst (Middle East Institute)"),
  a("ajaltamimi", "SY", "all", "Analyst (based in Syria)"),
  a("azelin", "SY", "all", "Analyst (Washington Institute)"),
  a("enabbaladi", "SY", "all", "Media (Syria)"),
  a("syriadirect", "SY", "all", "Media (Syria)", /syria\s*direct|سوريا على طول/i),
  a("UlfLaessing", "SY", "all", "Analyst (Konrad Adenauer Foundation, Syria/Iraq; earlier Sahel)"),
  // Iraq
  a("Mikeknightsiraq", "IQ", "all", "Analyst (Iraq; critical of Iran-backed militias)"),
  a("HamdiAMalik", "IQ", "all", "Analyst (Iraqi militias)"),
  a("JoelWing2", "IQ", "conflict", "Analyst (Iraq)"),
  a("RudawEnglish", "IQ", "conflict", "Media (Kurdistan Region; close to the KDP)"),
  // Yemen and the Red Sea
  a("BashaReport", "YE", "all", "Analyst (Yemen)"),
  a("SanaaCenter", "YE", "all", "Research institute (Yemen)"),
  a("UK_MTO", "YE", "all", "Maritime security authority (UK Maritime Trade Operations)", /ukmto|maritime trade/i),
  // Israel, Gaza and Lebanon
  a("manniefabian", "IL", "all", "Journalist (Times of Israel military correspondent)"),
  a("BarakRavid", "IL", "conflict", "Journalist (Axios)"),
  a("JoeTruzman", "IL", "conflict", "Researcher (HonestReporting; pro-Israel)"),
  a("LOrientToday", "LB", "all", "Media (Lebanon)", /l.?orient/i),
  a("UNIFIL_", "LB", "all", "UN peacekeeping mission"),
  // Iran, the Gulf and the wider Middle East
  a("CENTCOM", "GLOBAL", "all", "Military (US Central Command)", /central command|centcom/i),
  a("IranIntl_En", "IR", "conflict", "Media (Iran; opposition-aligned, London-based)"),
  a("AuroraIntel", "GLOBAL", "conflict", "Open-source tracker"),
  a("Intel_Sky", "GLOBAL", "conflict", "Open-source tracker (military aviation)"),
  a("Osint613", "GLOBAL", "conflict", "Open-source aggregator (past posts disputed by fact-checkers)"),
  a("AlMonitor", "GLOBAL", "conflict", "Media (Middle East)", /al.?monitor/i),
  a("MiddleEastEye", "GLOBAL", "conflict", "Media (Middle East; London-based)", /middle east eye/i),
  // Specialists on both regions
  a("LongWarJournal", "GLOBAL", "all", "Research institute (FDD; hawkish)"),
  a("CTCWP", "GLOBAL", "all", "Research institute (West Point)"),
  a("TheStudyofWar", "GLOBAL", "world", "Research institute (US)"),
  a("GeoConfirmed", "GLOBAL", "world", "Open-source investigators"),
  a("bellingcat", "GLOBAL", "world", "Open-source investigators"),
  a("BBCMonitoring", "GLOBAL", "world", "International media"),
  a("AJEnglish", "GLOBAL", "world", "International media"),
  a("AFP", "GLOBAL", "world", "International media"),
  a("UNOCHA", "GLOBAL", "world", "UN agency"),
  a("hrw", "GLOBAL", "world", "Human rights organisation"),
];

const VIOLENCE = `(killed OR attack OR airstrike OR drone OR clashes OR gunmen OR militants OR shelling OR ambush OR abducted OR rebels OR troops OR tués OR attaque)`;
/** For the worldwide accounts: a shorter list of violence words, so the places fit too. */
const VIOLENCE_SHORT = `(killed OR attack OR airstrike OR drone OR clashes OR shelling OR militants)`;
const AFRICA_PLACES = `(Sudan OR Darfur OR Sahel OR Mali OR Burkina OR Niger OR Nigeria OR Somalia OR Ethiopia OR Congo OR Libya OR Mozambique OR Chad OR Cameroon)`;
const MIDDLE_EAST_PLACES = `(Syria OR Iraq OR Yemen OR Houthi OR Lebanon OR Hezbollah OR Gaza OR "West Bank" OR Israel OR Iran OR "Red Sea" OR Hormuz)`;

/** X allows 512 characters a search; the collector adds brackets and " -is:retweet" (16). */
const MAX_QUERY = 490;

/** The searches that read `handles`, as many to a search as fit, each ending in `filter`. */
export function accountSearches(handles: string[], filter = ""): string[] {
  const query = (hs: string[]) => {
    const from = hs.map((h) => `from:${h}`).join(" OR ");
    return filter ? `(${from}) ${filter}` : from;
  };
  const out: string[] = [];
  let cur: string[] = [];
  for (const h of handles) {
    if (cur.length && query([...cur, h]).length > MAX_QUERY) {
      out.push(query(cur));
      cur = [];
    }
    cur.push(h);
  }
  if (cur.length) out.push(query(cur));
  return out;
}

const source = (q: string, country: string): AfricaSource => ({ url: `https://x.com/search?q=${encodeURIComponent(q)}`, country });

function build(): AfricaSource[] {
  const out: AfricaSource[] = [];
  const countries = [...new Set(X_SECURITY_ACCOUNTS.map((x) => x.country))];
  const handles = (country: string, read: XSecurityAccount["read"]) => X_SECURITY_ACCOUNTS.filter((x) => x.country === country && x.read === read).map((x) => x.handle);
  for (const c of countries) for (const q of accountSearches(handles(c, "all"))) out.push(source(q, c));
  for (const c of countries) for (const q of accountSearches(handles(c, "conflict"), VIOLENCE)) out.push(source(q, c));
  const world = X_SECURITY_ACCOUNTS.filter((x) => x.read === "world").map((x) => x.handle);
  for (const q of accountSearches(world, `${VIOLENCE_SHORT} ${AFRICA_PLACES}`)) out.push(source(q, "PAN"));
  for (const q of accountSearches(world, `${VIOLENCE_SHORT} ${MIDDLE_EAST_PLACES}`)) out.push(source(q, "GLOBAL"));
  return out;
}

export const X_SECURITY_SOURCES: AfricaSource[] = build();

const EXPECT = new Map(X_SECURITY_ACCOUNTS.filter((x) => x.expect).map((x) => [x.handle.toLowerCase(), x.expect!]));
/** False when the account's display name is not who the handle was added as (see `expect` above). */
export function isExpectedAccount(handle: string, displayName: string): boolean {
  const e = EXPECT.get(handle.toLowerCase());
  return !e || e.test(displayName);
}
