/**
 * South Sudan: the transition, the agreement and the conflict, as sourced at
 * the date below. Every fact carries its source. Where the sources held do
 * not say, the entry says "not reported" rather than guessing.
 *
 * The Revitalised Agreement (R-ARCSS) benchmark statuses come from the
 * latest RJMEC and UN material we could read. The RJMEC quarterly reports for
 * 2024 are PDFs we could not read, so the most recent RJMEC status used here
 * is its September 2023 statement, and each row says which date it is from.
 */

export const AS_OF = "2026-12-01";
/** Moved by NEC on 14 November 2026 from 22 December 2026. */
export const ELECTION_DAY = "2027-02-11";
export const FUNDING_NEED_USD = 250_000_000;

export const SOURCES = {
  necDate: { label: "NEC sets 22 December 2026 as election date", publisher: "Radio Yei", date: "22 Jun 2026", url: "https://radioyei.org/news/politics/breaking-news-nec-sets-22-december-2026-as-south-sudans-election-date/" },
  civicEd: { label: "Electoral body outlines plan for general elections", publisher: "Radio Tamazuj", date: "13 Jan 2026", url: "https://www.radiotamazuj.org/en/news/article/electoral-body-outlines-plan-for-general-elections" },
  reshuffle2025: { label: "Kiir sacks vice presidents Igga and Abdelbagi in massive reshuffle", publisher: "Eye Radio", date: "10 Feb 2025", url: "https://www.eyeradio.org/president-kiir-sacks-vice-presidents-igga-abdelbagi-in-massive-reshuffle/" },
  bolMel: { label: "Kiir sacks powerful VP Bol Mel, seen as his successor", publisher: "The EastAfrican", date: "13 Nov 2025", url: "https://www.theeastafrican.co.ke/tea/news/east-africa/south-sudan-president-salva-kiir-sacks-powerful-vp-bol-mel-seen-as-his-successor-5262912" },
  reshuffle2025b: { label: "Kiir returns Igga, Adil and axes four ministers", publisher: "Eye Radio", date: "17 Nov 2025", url: "https://www.eyeradio.org/kiir-returns-igga-adil-and-axes-four-ministers-in-another-dramatic-shake-up/" },
  iggaBack: { label: "Wani Igga returns as South Sudan VP in latest Kiir shuffle", publisher: "The EastAfrican", date: "18 Nov 2025", url: "https://www.theeastafrican.co.ke/tea/news/east-africa/wani-igga-returns-as-vp-in-latest-kiir-shuffle-5268750" },
  macharTrial: { label: "SSBC to air live trial of Machar, SPLM-IO leaders", publisher: "Eye Radio", date: "22 Sep 2025", url: "https://www.eyeradio.org/?p=154658" },
  unmiss: { label: "Remarks by the UNMISS Officer in Charge to the AU Peace and Security Council", publisher: "UNMISS", date: "23 Jan 2026", url: "https://monuc.unmissions.org/sites/default/files/2026-01/Remarks%20by%20the%20UNMISS%20Officer%20in%20Charge%20Mr.%20Graham%20Maitland%20to%20the%20AU%20Peace%20and%20Security%20Council.pdf" },
  rjmec2023: { label: "Five years of the R-ARCSS: need to redouble efforts", publisher: "RJMEC", date: "12 Sep 2023", url: "https://jmecsouthsudan.org/index.php/media-center/news/item/704-five-years-of-the-r-arcss-need-to-redouble-efforts-as-the-end-of-the-transitional-period-edges-closer" },
  dissolution: { label: "Kiir dissolves transitional government; caretaker cabinet and legislatures dissolved (reported by allAfrica)", publisher: "allAfrica", date: "23 Sep 2026", url: "https://allafrica.com/stories/202609230393.html" },
  issToday: { label: "‘Transition fatigue’ in South Sudan ramps up tensions", publisher: "ISS Today", date: "19 Mar 2025", url: "https://issafrica.org/iss-today/transition-fatigue-in-south-sudan-ramps-up-tensions" },
  bbcKoor: { label: "South Sudan’s powerful spy chief Gen Akol Koor Kuc sacked", publisher: "BBC News", date: "date to confirm", url: "https://www.bbc.com/news/articles/c3vknnwggdzo" },
  horn: { label: "South Sudan at the edge: a broken peace, a jailed leader, fragmented militias", publisher: "Horn Review", date: "23 Jan 2026", url: "https://hornreview.org/2026/01/23/south-sudan-at-the-edge-how-a-broken-peace-a-jailed-leader-and-fragmented-militias-are-pushing-the-country-toward-collapse/" },
  necChair: { label: "South Sudan president fires head of electoral body months before country's first election", publisher: "AP, via TimesLIVE", date: "16 Sep 2026", url: "https://www.timeslive.co.za/news/africa/2026-09-16-south-sudan-president-fires-head-of-electoral-body-months-before-countrys-first-election/" },
  dialogue: { label: "Call for inclusive political process ahead of South Sudanese elections", publisher: "SAnews", date: "30 Sep 2026", url: "https://www.sanews.gov.za/node/84638" },
  abyei: { label: "Sudan and South Sudan clash at UN over Abyei elections and military presence", publisher: "Sudan Tribune", date: "7 Nov 2026", url: "https://sudantribune.com/?p=320952" },
  unsc: { label: "Time running short ahead of December elections in South Sudan, Security Council speakers warn", publisher: "UN press release SC/16427", date: "10 Nov 2026", url: "https://press.un.org/en/2026/sc16427.doc.htm" },
  postponed: { label: "South Sudan postpones first-ever national elections until February", publisher: "Al Jazeera", date: "14 Nov 2026", url: "https://www.aljazeera.com/news/2026/11/14/south-sudan-postpones-first-ever-national-elections-until-february" },
  calendar2027: { label: "NEC pushes elections beyond December deadline set in law (revised electoral calendar)", publisher: "Radio Tamazuj", date: "14 Nov 2026", url: "https://www.radiotamazuj.org/en/news/article/nec-pushes-elections-beyond-december-deadline-set-in-law" },
  necDefends: { label: "NEC defends new election date amid party objections", publisher: "Radio Tamazuj", date: "24 Nov 2026", url: "https://www.radiotamazuj.org/en/news/article/nec-defends-revised-election-timeline-amid-party-objections" },
  regExtended: { label: "NEC extends voter registration by seven days", publisher: "Radio Tamazuj", date: "28 Nov 2026", url: "https://www.radiotamazuj.org/en/news/article/nec-extends-voter-registration-by-seven-days" },
} as const;

export type SourceKey = keyof typeof SOURCES;

/* ── states ───────────────────────────────────────────────── */

export const STATES: { code: string; name: string }[] = [
  { code: "CE", name: "Central Equatoria" },
  { code: "EE", name: "Eastern Equatoria" },
  { code: "JG", name: "Jonglei" },
  { code: "LK", name: "Lakes" },
  { code: "NBG", name: "Northern Bahr el Ghazal" },
  { code: "UN", name: "Unity" },
  { code: "UP", name: "Upper Nile" },
  { code: "WR", name: "Warrap" },
  { code: "WBG", name: "Western Bahr el Ghazal" },
  { code: "WE", name: "Western Equatoria" },
];
/** Abyei is claimed by both Sudan and South Sudan and is not in the boundary file the map uses, so it is listed but not drawn. */
export const PLACES: { code: string; name: string }[] = [...STATES, { code: "AB", name: "Abyei Area (not drawn)" }];

/* ── the calendar ─────────────────────────────────────────── */

export interface Milestone {
  id: string;
  date: string;
  until?: string;
  /** Shown as "c." when the day is not in the sources. */
  approx?: boolean;
  title: string;
  short?: string;
  detail: string;
  basis: "nec" | "agreement" | "court" | "event";
  /** A key into SOURCES. Events added by review carry sourceUrl instead. */
  source?: SourceKey;
  key?: boolean;
  /** Added by review from a news source, not part of the calendar as first published. */
  added?: boolean;
  sourceUrl?: string;
  sourceDomain?: string | null;
}

/** Where a milestone's fact comes from, as a link and a label. */
export function milestoneSourceLink(m: Milestone): { url: string; text: string } {
  if (m.source) {
    const s = SOURCES[m.source];
    return { url: s.url, text: `${s.publisher}, ${s.date}` };
  }
  return { url: m.sourceUrl ?? "", text: m.sourceDomain ?? "Reported" };
}

export const TIMELINE: Milestone[] = [
  { id: "2024-postponed", date: "2024-11-01", approx: true, title: "Vote postponed again, to December 2026", short: "Postponed", detail: "The election had already been moved from 2022 to 2024 and then to December 2026, as UN News and DW reported (cited by Horn Review).", basis: "agreement", source: "horn" },
  { id: "2025-transition", date: "2025-02-22", title: "End of the agreed transitional period (before the 2024 extension)", short: "Transition ends", detail: "The extension then in force ran 24 months, from February 2022 to February 2025 (RJMEC, Sept 2023). In January 2026 UNMISS asked the parties to agree “a clear and consensual path to ending the transition period”. Radio Tamazuj, reading the 2026 amendments, puts the end of the current transitional period at 22 February 2027 (see that entry).", basis: "agreement", source: "unmiss" },
  { id: "2026-09-15-nec-chair", date: "2026-09-15", title: "Kiir replaces the NEC chairperson three months before the vote", short: "NEC chair replaced", detail: "Abednego Akok Kacuol, chair since 2012 and reappointed in 2023, was removed in an announcement on state television with no reason given. The commission’s secretary-general, Gabriel Bol Deng Majok, replaced him. A policy analyst quoted by AP said the president has no sole authority under the law to remove the chair unless set procedures are followed.", basis: "nec", source: "necChair", key: true },
  { id: "2026-09-21-amend", date: "2026-09-21", title: "Election law amended: no constitution or census needed first", short: "Law amended", detail: "Kiir signed amendments to the National Elections Act that remove the legal requirements tying elections to a permanent constitution and to a national census. Reported with the 22 September order.", basis: "nec", source: "dissolution", key: true },
  { id: "2026-09-22-order", date: "2026-09-22", title: "Republican Order dissolves the transitional government", short: "Dissolution", detail: "Read on state broadcaster SSBC. It removes the vice-presidents, ministers and local administrators, dissolves the national and state legislative assemblies, and replaces the transitional unity government with a caretaker administration. Kiir stays president until a successor is sworn in. The caretaker cabinet has 13 ministries, 10 state governors and three chief administrators, and no separate appointment dates are given in the report.", basis: "event", source: "dissolution", key: true },
  { id: "2026-09-24-dialogue", date: "2026-09-24", until: "2026-11-24", title: "Inter-Party Political Dialogue on the electoral path", short: "Inter-party dialogue", detail: "Opened on 24 September 2026, according to South Africa’s presidency. It was still in its final sessions on 24 November, when the parties debated a draft joint communiqué dated 23 November and the NEC’s new election date (Radio Tamazuj). The end date shown is the last session we have a report of.", basis: "agreement", source: "dialogue" },
  { id: "2025-03-machar", date: "2025-03-01", approx: true, title: "First Vice-President Riek Machar arrested", short: "Machar arrested", detail: "Arrested in March 2025 after clashes in Nasir. Horn Review says the arrest “effectively killed the peace deal”.", basis: "event", source: "horn" },
  { id: "2025-09-trial", date: "2025-09-22", until: "2026-12-01", title: "Machar trial in a special court in Juba, continuing to date", short: "Trial runs", detail: "Machar and seven co-accused face murder, treason, conspiracy, terrorist financing and crimes-against-humanity charges over the March 2025 Nasir clashes. The trial opened on 22 September 2025 and no verdict has been reported. Machar remains under house arrest.", basis: "court", source: "macharTrial" },
  { id: "2025-11-12", date: "2025-11-12", title: "Vice-President Bol Mel dismissed", short: "Bol Mel out", detail: "Read on state television, with no reason given. Kiir also fired the central bank governor and the head of the revenue authority, both seen as close to Bol Mel.", basis: "event", source: "bolMel" },
  { id: "2025-03-03-clashes", date: "2025-03-03", until: "2026-12-01", title: "White Army and SSPDF clashes begin in Nasir, Upper Nile, spread to other states and draw in SPLA-IO to date", short: "Clashes spread", detail: "Clashes between the White Army and the SSPDF began in Nasir, Upper Nile State, on 3 March 2025. ISS Today reports that the violence was sparked in mid-February 2025 between the army and fighters linked to Riek Machar’s SPLM-IO in Nasir County, that opposition forces captured the military base there on 4 March, and that tensions have since escalated nationwide. UNMISS later reported fighting between the SSPDF and SPLA-IO and White Army forces in Jonglei from 29 December 2025, which displaced more than 180,000 people.", basis: "event", source: "issToday", key: true },
  { id: "2024-10-03-chairs", date: "2024-10-03", until: "2026-12-01", title: "Kiir starts making changes in the security sector, followed by a string of governance musical chairs that continue to date", short: "Musical chairs", detail: "On 3 October 2024 Kiir began changing the security sector, starting with the sacking of spy chief Gen Akol Koor Kuc (BBC). ISS Today reports that the power reshuffle started that October and that cabinet reshuffles followed through 2025 and 2026, which it describes as a strategy to consolidate power. The February 2025 reshuffle appointed Josephine Lagu and Bol Mel as vice-presidents and moved James Wani Igga to SPLM Secretary-General. The 22 September 2026 order removed the vice-presidencies, and the NEC chair was replaced the week before.", basis: "event", source: "bbcKoor", key: true },
  { id: "2026-01-19", date: "2026-01-19", title: "SPLA-IO commanders order a march on Juba", short: "March on Juba", detail: "Reported by Reuters and KFGO, and cited by Horn Review. The outcome is not in the material we hold.", basis: "event", source: "horn" },
  { id: "2026-01-23", date: "2026-01-23", title: "UN: ceasefire violations now systemic", short: "UN briefing", detail: "UNMISS to the AU Peace and Security Council: direct military confrontations in eight of ten states; sexual violence up 40% on 2024 (no count given); the last mainstream SPLM-IO ministers removed from cabinet and 11 SPLM-IO MPs from parliament.", basis: "agreement", source: "unmiss", key: true },
  { id: "2026-02-civic", date: "2026-02-01", approx: true, title: "Civic education planned to begin", short: "Civic education", detail: "NEC chairperson Abednego Akok Kacuol said civic education would start in February 2026, with voter registration to follow. The detailed timetable was promised for the end of January. We have not found it published.", basis: "nec", source: "civicEd" },
  { id: "2026-06-22", date: "2026-06-22", title: "NEC fixes polling day: 22 December 2026", short: "Date set", detail: "Announced at NEC headquarters in Juba. It gives the six months’ notice the National Elections Act 2012, as amended in 2023, requires. NEC says the law still has contradictions to amend and that about US$250 million is needed, of which only a fraction is secured.", basis: "nec", source: "necDate", key: true },
  { id: "2026-11-05-abyei", date: "2026-11-05", title: "Sudan objects at the UN to Abyei’s inclusion in the vote", short: "Abyei dispute", detail: "At a Security Council meeting on Abyei, Sudan’s representative expressed deep concern at the NEC’s announcement that the Abyei Area is included in the constituencies for the general elections. Abyei is claimed by both countries.", basis: "event", source: "abyei" },
  { id: "2026-11-10-unsc", date: "2026-11-10", title: "UN Security Council told arrangements for the vote remain insufficient", short: "UNSC warning", detail: "Anita Kiki Gbeho, head of UNMISS, told the Council that “concerns are growing about whether conditions necessary for credible, peaceful and inclusive elections can be established in time”. Speakers called for urgent action, a return to political dialogue and protection for civilians and humanitarians.", basis: "agreement", source: "unsc", key: true },
  { id: "2026-11-14-postponed", date: "2026-11-14", title: "NEC moves polling day to 11 February 2027", short: "Vote moved", detail: "A revised timetable, published on the day voter registration opened, moves the vote from 22 December 2026 to Thursday 11 February 2027, about 51 days later. It keeps the 2010 constituencies: 102 for the National Legislative Assembly and 290 for state assemblies. Radio Tamazuj notes that the 2026 amended Act refers to elections in December 2026 and requires six months’ notice of the date, so the change could be challenged in court.", basis: "nec", source: "calendar2027", key: true },
  { id: "2026-11-14-registration", date: "2026-11-14", until: "2026-12-05", title: "Voter registration, done by hand, extended to 5 December", short: "Voter registration", detail: "The country’s first voter registration opened on 14 November and was due to close on 28 November. NEC does not use biometrics and registers voters on paper. On 28 November it extended registration by seven days, to 5 December, citing poor access to remote areas, late delivery of materials and insecurity; parties had also asked for more time. About 90% of South Sudan’s 15 million people have no state-recognised ID (World Bank, cited by Al Jazeera).", basis: "nec", source: "regExtended", key: true },
  { id: "2026-11-23-challenge", date: "2026-11-23", title: "Party files court case against the new date", short: "Court challenge", detail: "A party led by Kornelio Kon filed a court case challenging the NEC’s decision to move the vote. Several parties rejected the revised timetable during the inter-party dialogue. The outcome is not yet reported.", basis: "court", source: "necDefends" },
  { id: "2026-11-24-nec-defends", date: "2026-11-24", title: "NEC chair defends the move: “we needed an additional 150 days”", short: "NEC defends", detail: "Gabriel Bol Deng told the inter-party dialogue that the original timetable left too little time for the activities the law requires. He said the commission had consulted political, religious and community leaders, and cited a 2026 amendment that lets it adjust the timetable when a proper, transparent, inclusive and credible election is threatened.", basis: "nec", source: "necDefends" },
  { id: "2026-12-22", date: "2026-12-22", title: "Original polling day, now moved to 11 February 2027", short: "Old date", detail: "The date NEC set on 22 June 2026. On 14 November NEC moved polling to 11 February 2027.", basis: "nec", source: "postponed" },
  { id: "2026-11-29-register", date: "2026-11-29", title: "Provisional voter register and nomination signature forms due", short: "Provisional register", detail: "Dates from the 14 November calendar. Registration was later extended to 5 December, so the register’s publication may move; we have not seen a revised date. Sudans Post reported a different objection window (30 November to 6 December) from the one shown here.", basis: "nec", source: "calendar2027" },
  { id: "2026-12-06-inspection", date: "2026-12-06", until: "2026-12-12", title: "Public inspection of the voter register", short: "Register inspection", detail: "From the 14 November calendar; may shift after the registration extension.", basis: "nec", source: "calendar2027" },
  { id: "2026-12-14-nominations", date: "2026-12-14", until: "2026-12-20", title: "Candidates formally submit nominations", short: "Nominations", detail: "Collection of nomination signatures ends on 13 December. The list of nominated candidates is due on 21 December, followed by objections and appeals; the final list is due on 18 January 2027.", basis: "nec", source: "calendar2027", key: true },
  { id: "2026-12-27-campaign", date: "2026-12-27", until: "2027-02-09", title: "Election campaign, 45 days", short: "Campaign", detail: "The campaign runs from 27 December 2026 to 9 February 2027, with 10 February a campaign-free day. The final voter register is due on 10 January 2027.", basis: "nec", source: "calendar2027" },
  { id: "2027-02-11", date: "2027-02-11", title: "Polling day (NEC, revised)", short: "Polling day", detail: "Thursday 11 February 2027, under the NEC’s 14 November timetable: presidential, national and state legislative elections. Results are to be processed in the states on 13 to 14 February and at NEC headquarters on 14 to 15 February.", basis: "nec", source: "calendar2027", key: true },
  { id: "2027-02-15-results", date: "2027-02-15", title: "Final results declared", short: "Results", detail: "Declaration on 15 February and publication on 16 February 2027. Election disputes are then heard from 17 February to 15 July 2027 (148 days).", basis: "nec", source: "calendar2027" },
  { id: "2027-02-22-transition", date: "2027-02-22", title: "End of the current transitional period", short: "Transition ends", detail: "Radio Tamazuj cites Article 197A(9), which directs NEC to hold elections 60 days before the transitional period ends on 22 February 2027. Polling on 11 February leaves 11 days.", basis: "agreement", source: "calendar2027", key: true },
  { id: "2027-04-12-runoff", date: "2027-04-12", title: "Run-off elections, where needed", short: "Run-off", detail: "The calendar gives 12 April for any run-off; the report does not state the year, and 2027 is implied.", basis: "nec", source: "calendar2027" },
];

/* ── government changes ───────────────────────────────────── */

export type HolderHow = "appointed" | "reinstated" | "reappointed" | "acting" | "dismissed" | "detained";

export interface Holder {
  id: string;
  post: string;
  name: string;
  how: HolderHow;
  /** When the office holder started or changed, if the source says. */
  from?: string;
  /** When they left, if the source says. Missing means "not reported", not "still in office". */
  to?: string;
  note?: string;
  source: SourceKey;
}

/** Each post is one row. Holders are listed in order; a dated run of holders reads as the musical chairs. */
export const POSTS: { id: string; label: string; group: string }[] = [
  { id: "vp-econ", label: "Vice-President, economic cluster", group: "Presidency" },
  { id: "vp-other", label: "Vice-President", group: "Presidency" },
  { id: "spl-post", label: "SPLM party post", group: "Presidency" },
  { id: "first-vp", label: "First Vice-President (R-ARCSS post)", group: "Presidency" },
  { id: "gov-ce", label: "Governor, Central Equatoria", group: "States" },
  { id: "gov-we", label: "Governor, Western Equatoria", group: "States" },
  { id: "min-info", label: "Minister of Information", group: "Ministries" },
  { id: "min-env", label: "Minister of Environment", group: "Ministries" },
  { id: "min-roads", label: "Minister of Roads and Bridges", group: "Ministries" },
  { id: "min-justice", label: "Minister of Justice", group: "Ministries" },
  { id: "min-health", label: "Minister of Health", group: "Ministries" },
  { id: "police", label: "Police (head of the national police)", group: "Security" },
  { id: "nss-internal", label: "Internal Security Bureau, Director-General", group: "Security" },
];

export const HOLDERS: Holder[] = [
  { id: "bol-mel-vp", post: "vp-econ", name: "Benjamin Bol Mel", how: "appointed", from: "2025-02-10", to: "2025-11-12", note: "Appointed in the February 2025 reshuffle; dismissed in November 2025.", source: "reshuffle2025" },
  { id: "igga-vp-econ", post: "vp-econ", name: "James Wani Igga", how: "reappointed", from: "2025-11-16", to: "2026-09-22", note: "Reappointed over the economic cluster. The 22 Sep 2026 order removed the vice-presidencies.", source: "iggaBack" },
  { id: "igga-vp-feb", post: "vp-other", name: "James Wani Igga", how: "dismissed", to: "2025-02-10", note: "Dismissed as vice-president in February 2025; appointed SPLM Secretary-General the same day.", source: "reshuffle2025" },
  { id: "abdelbagi", post: "vp-other", name: "Hussein Abdelbagi", how: "dismissed", to: "2025-02-10", note: "Dismissed as vice-president and appointed Minister of Agriculture.", source: "reshuffle2025" },
  { id: "lagu", post: "vp-other", name: "Josephine Lagu", how: "appointed", from: "2025-02-10", to: "2026-09-22", note: "Appointed vice-president to replace Abdelbagi. The 22 Sep 2026 order removed the vice-presidencies.", source: "reshuffle2025" },
  { id: "igga-spl-sg", post: "spl-post", name: "James Wani Igga", how: "appointed", from: "2025-02-10", to: "2025-11-16", note: "Appointed SPLM Secretary-General.", source: "reshuffle2025" },
  { id: "igga-spl-fdc", post: "spl-post", name: "James Wani Igga", how: "reappointed", from: "2025-11-16", note: "First Deputy Chairman of the SPLM.", source: "reshuffle2025b" },
  { id: "machar-first-vp", post: "first-vp", name: "Riek Machar", how: "detained", from: "2025-03-01", to: "2026-09-22", note: "Detained after the March 2025 Nasir clashes and on trial since September 2025. UNMISS still called him First Vice-President in January 2026. The 22 Sep 2026 order abolished the vice-presidencies; he remains detained and on trial.", source: "macharTrial" },
  { id: "rabi-ce", post: "gov-ce", name: "Emmanuel Rabi", how: "dismissed", to: "2025-11-16", note: "Dismissed as Central Equatoria governor.", source: "reshuffle2025b" },
  { id: "adil-ce", post: "gov-ce", name: "Emmanuel Adil Anthony", how: "reinstated", from: "2025-11-16", note: "Reinstated as Central Equatoria governor.", source: "reshuffle2025b" },
  { id: "karaba-we", post: "gov-we", name: "Alfred Futuyo Karaba", how: "dismissed", to: "2025-02-10", note: "Dismissed as Western Equatoria governor; no successor named in the report.", source: "reshuffle2025" },
  { id: "makuei-info", post: "min-info", name: "Michael Makuei Lueth", how: "dismissed", to: "2025-11-16", source: "reshuffle2025b" },
  { id: "ateny-info", post: "min-info", name: "Ateny Wek Ateny", how: "appointed", from: "2025-11-16", source: "reshuffle2025b" },
  { id: "napwon-env", post: "min-env", name: "Josephine Napwon", how: "dismissed", to: "2025-11-16", source: "reshuffle2025b" },
  { id: "garang-env", post: "min-env", name: "Mabior Garang de Mabior", how: "appointed", from: "2025-11-16", note: "Minister of Environment and Forestry.", source: "reshuffle2025b" },
  { id: "mijak-roads", post: "min-roads", name: "Simon Mijak Mijok", how: "dismissed", to: "2025-11-16", source: "reshuffle2025b" },
  { id: "lam-roads", post: "min-roads", name: "Peter Lam Both", how: "appointed", from: "2025-11-16", source: "reshuffle2025b" },
  { id: "geng-justice", post: "min-justice", name: "Joseph Geng Aketch", how: "dismissed", to: "2025-11-16", note: "No successor named in the report.", source: "reshuffle2025b" },
  { id: "awel-health", post: "min-health", name: "Yolanda Awel", how: "dismissed", to: "2025-02-10", note: "No successor named in the report.", source: "reshuffle2025" },
  { id: "manyuat-police", post: "police", name: "Gen. Abraham Manyuat Peter", how: "dismissed", to: "2025-11-16", note: "Inspector-General of Police.", source: "reshuffle2025b" },
  { id: "chawul-police", post: "police", name: "Gen. Saeed Chawul Long", how: "appointed", from: "2025-11-16", note: "Named “Leader of the South Sudan National Police Service” in the report.", source: "reshuffle2025b" },
  { id: "aleu-nss", post: "nss-internal", name: "Gen. Akec Tong Aleu", how: "dismissed", to: "2025-02-10", note: "Had served only a few months.", source: "reshuffle2025" },
  { id: "mayor-nss", post: "nss-internal", name: "Charles Chiech Mayor", how: "acting", from: "2025-02-10", source: "reshuffle2025" },
];

/* ── R-ARCSS benchmarks ───────────────────────────────────── */

export type BenchStatus = "done" | "partial" | "stalled" | "violated" | "contested" | "not_reported";

export interface Benchmark {
  id: string;
  area: string;
  commitment: string;
  status: BenchStatus;
  /** What the latest source says, in one or two sentences. */
  finding: string;
  /** The date of the finding, not of this page. */
  asOf: string;
  source: SourceKey;
}

export const BENCHMARKS: Benchmark[] = [
  { id: "unified-forces", area: "Security", commitment: "Necessary Unified Forces screened, graduated and deployed", status: "stalled", finding: "RJMEC: “over half” of the necessary unified forces graduated, and none were deployed. UNMISS’s January 2026 briefing does not report on the unified forces.", asOf: "2023-09-12", source: "rjmec2023" },
  { id: "ceasefire", area: "Security", commitment: "Permanent ceasefire and cessation of hostilities", status: "violated", finding: "UNMISS: ceasefire violations have become more systemic, with direct military confrontations in eight of ten states. No total count is given.", asOf: "2026-01-23", source: "unmiss" },
  { id: "transition", area: "Transition", commitment: "Transitional period and its end", status: "stalled", finding: "Extended 24 months to February 2025. UNMISS, January 2026, asked the parties to agree a clear path to end the transition. No agreed end date was reached. On 22 Sep 2026 a presidential order dissolved the transitional government and put a caretaker administration in its place, ahead of the December vote.", asOf: "2026-09-22", source: "dissolution" },
  { id: "constitution", area: "Constitution", commitment: "Permanent constitution made by constitution-making institutions", status: "stalled", finding: "RJMEC, 2023: the institutions responsible for the constitution had not been set up. Kiir later approved amendments that allow elections without a permanent constitution (Horn Review, citing ChimpReports).", asOf: "2023-09-12", source: "horn" },
  { id: "elections", area: "Elections", commitment: "National Elections Commission reconstituted; elections held", status: "partial", finding: "NEC moved the vote from 22 December 2026 to 11 February 2027 and opened the first voter registration on 14 November, extended to 5 December. The chair was replaced in September, and a party has challenged the new date in court. NEC said in June that about US$250 million is needed.", asOf: "2026-11-28", source: "regExtended" },
  { id: "inclusion", area: "Power-sharing", commitment: "Inclusive government, with SPLM-IO in cabinet and parliament", status: "violated", finding: "UNMISS: the last mainstream SPLM-IO ministers were removed from cabinet and 11 SPLM-IO MPs from parliament. UNMISS calls the agreement “the only viable framework” for stability.", asOf: "2026-01-23", source: "unmiss" },
  { id: "first-vp", area: "Power-sharing", commitment: "First Vice-President in post", status: "contested", finding: "Machar has been detained since March 2025 and on trial since September 2025; no verdict has been reported. The 22 September 2026 order abolished the vice-presidencies.", asOf: "2026-09-22", source: "dissolution" },
  { id: "census", area: "Elections", commitment: "Census before elections", status: "contested", finding: "UNMISS, January 2026: recent moves separate elections from both the constitution-making process and the census. On 21 Sep 2026 Kiir signed amendments removing the legal link between elections, a permanent constitution and a census. We have no census timetable.", asOf: "2026-09-21", source: "dissolution" },
  { id: "ncrd", area: "Constitution", commitment: "National Constitutional Review Commission (NCRD)", status: "not_reported", finding: "Not reported in the material we hold.", asOf: "2023-09-12", source: "rjmec2023" },
  { id: "justice", area: "Justice", commitment: "Commission for Truth, Reconciliation and Healing; Hybrid Court", status: "not_reported", finding: "Not reported in the material we hold.", asOf: "2023-09-12", source: "rjmec2023" },
  { id: "economy", area: "Economy", commitment: "Economic and financial reforms", status: "not_reported", finding: "Not reported in the material we hold.", asOf: "2023-09-12", source: "rjmec2023" },
];

export const BENCH_LABEL: Record<BenchStatus, string> = {
  done: "Done",
  partial: "Partly done",
  stalled: "Stalled",
  violated: "Violated (per UN)",
  contested: "Contested",
  not_reported: "Not reported",
};

/* ── the field ────────────────────────────────────────────── */

/** Candidates confirmed by a named, dated source. Others are added through Manage as they are confirmed. */
export const CANDIDATES_BASE: { id: string; name: string; party?: string; standing: string; date: string; note?: string; source?: { label: string; url: string } }[] = [
  {
    id: "kiir",
    name: "Salva Kiir Mayardit",
    party: "SPLM (ruling party)",
    standing: "Declared",
    date: "2026-07-23",
    note: "Declared in an interview with Citizen TV: “I will be on the ballot.” The SPLM summit had earlier nominated him as its sole presidential candidate for 2026 (Eye Radio, 8 Jul 2026).",
    source: { label: "Kiir declares presidential bid (Dawan Africa, 23 Jul 2026)", url: "https://www.dawan.africa/news/kiir-declares-presidential-bid-as-south-sudan-prepares-for-first-ever-election" },
  },
];

/* ── outlook (analysis, not forecast) ─────────────────────── */

export const SCENARIOS = [
  {
    name: "The vote goes ahead on 11 February, in most places",
    lean: "Possible",
    how: "Registration closes on 5 December, the register and candidate lists come out roughly on the revised calendar and the court challenge fails. Polling happens in the centre, south and west, with weaker or no voting in Jonglei, Upper Nile and Unity.",
    signs: ["The provisional register is published soon after 5 December", "Nominations open on 14 December as planned", "The court case against the new date is dismissed", "Funding for most of the US$250 million is announced"],
  },
  {
    name: "The vote slips again",
    lean: "Plausible",
    how: "The registration extension squeezes the register and nomination dates, the funding gap persists and the court case or party objections force another change. The vote has now been moved in 2022, 2024 and November 2026.",
    signs: ["Register or nomination dates are pushed back", "A court rules against the 11 February date", "Parties call for a new transitional arrangement before 22 February 2027"],
  },
  {
    name: "The vote happens amid fighting, without the main opposition",
    lean: "Plausible",
    how: "The vote is held, but the SPLM-IO is excluded or divided, Machar stays detained and fighting keeps large areas from registering or voting. The result would be contested and could deepen the conflict.",
    signs: ["Machar convicted, or still detained when the campaign opens on 27 December", "Low registration reported in Jonglei, Upper Nile and Unity", "The SPLM-IO announces it will not take part"],
  },
] as const;
