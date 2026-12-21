import type { AfricaSource } from "./africaSources";

/**
 * The Asia-Pacific source mapping, added 21 Dec 2026 from the analyst workbook (sheets "Asia-Pacific Media Outlets",
 * "Asia Think Tanks, NGOs, etc." and "Influencers and Journalists"). News sites and the think tanks and NGOs that cover
 * security, politics, migration and maritime affairs are crawled here, with the world desk (every 15 minutes). Facebook
 * pages, Telegram channels and named people without an X account are not added; propaganda outlets (Amaq,
 * Al-Mirsaad) are left out. Every outlet is also in the Sources Register with its rating (data/registerExpansion.ts).
 * Region-wide outlets are filed under WORLD. Spread at the very end of GLOBAL_SOURCES so no source is renumbered.
 */
export const ASIA_PACIFIC_SOURCES: AfricaSource[] = [
  { url: "https://www.ariananews.af/", country: "AF" }, // Ariana News
  { url: "https://8am.af/eng/", country: "AF" }, // 8am
  { url: "https://www.afghanistan-analysts.org/en/", country: "AF" }, // The Afghanistan Analysts Network (AAN)
  { url: "https://rukhshana.com/en/", country: "AF" }, // Rukhshana Media
  { url: "https://www.afghanwitness.org/", country: "AF" }, // Afghan Witness
  { url: "https://thekhorasandiary.com/", country: "AF" }, // The Khorasan Diary
  { url: "https://aiss.af/", country: "AF" }, // Afghan Institute for Strategic Studies (AISS)
  { url: "https://iwps.org.af/", country: "AF" }, // Institute of War and Peace Studies (IWPS)
  { url: "https://www.noortv.af/", country: "AF" }, // Noor TV
  { url: "http://www.dailyweesa.com/", country: "AF" }, // Weesa Daily
  { url: "https://radionowruz.com/", country: "AF" }, // Radio Nowruz | رادیو نوروز
  { url: "https://bakhtarnews.af/en/", country: "AF" }, // BNA (Bakhtar News Agency)
  { url: "https://thekabultimes.gov.af/", country: "AF" }, // The Kabul Times
  { url: "https://zawiamedia.com/", country: "AF" }, // Zawia News
  { url: "https://www.etilaatroz.com/", country: "AF" }, // Etilaat-e Roz
  { url: "https://www.duranddispatch.com/", country: "AF" }, // The Durand Dispatch
  { url: "https://www.abc.net.au/news/", country: "AU" }, // Australian Broadcasting Corporation
  { url: "https://www.smh.com.au/", country: "AU" }, // Sydney Morning Herald
  { url: "https://www.skynews.com.au/", country: "AU" }, // Sky News Australia
  { url: "https://www.canberratimes.com.au/", country: "AU" }, // The Canberra Times
  { url: "https://www.aspi.org.au/", country: "AU" }, // Australian Strategic Policy Institute
  { url: "https://www.internationalaffairs.org.au/", country: "AU" }, // Australian Institute of International Affairs
  { url: "https://www.eastasiaforum.org/", country: "AU" }, // East Asia Forum
  { url: "https://sageinternational.com.au/", country: "AU" }, // SAGE International
  { url: "https://aprrn.org/", country: "AU" }, // Asia Pacific Refugee Rights Network (APRRN)
  { url: "https://www.lowyinstitute.org/", country: "AU" }, // Lowy Institute
  { url: "https://www.shomoyeralo.com/index.php", country: "BD" }, // The Daily Shomoyer Alo
  { url: "https://www.ekushey-tv.com/", country: "BD" }, // Ekushey TV
  { url: "https://bipss.org.bd/", country: "BD" }, // Bangladesh Institute of Peace and Security Studies (BIPSS)
  { url: "https://www.mingpao.com/", country: "CN" }, // Ming Pao
  { url: "https://orientaldaily.on.cc/", country: "CN" }, // Oriental Daily
  { url: "https://hongkongfp.com/", country: "CN" }, // Hong Kong Free Press
  { url: "https://m.thepaper.cn/", country: "CN" }, // The Paper 澎湃新闻
  { url: "https://www.sixthtone.com/", country: "CN" }, // Sixth Tone
  { url: "https://sinocism.com/", country: "CN" }, // Sinocism
  { url: "https://www.cctv.cn/", country: "CN" }, // China Central Television (CCTV)
  { url: "https://sinification.substack.com/", country: "CN" }, // Sinification
  { url: "https://www.thestandard.com.hk/", country: "CN" }, // The Standard
  { url: "https://www.thinkchina.sg/", country: "CN" }, // ThinkChina
  { url: "https://www.whatsonweibo.com/", country: "CN" }, // What's on Weibo
  { url: "https://www.cgtn.com/", country: "CN" }, // CGTN
  { url: "https://english.news.cn/", country: "CN" }, // Xinhua
  { url: "https://www.chinadaily.com.cn/", country: "CN" }, // China Daily
  { url: "http://www.81.cn/big5/", country: "CN" }, // China Military
  { url: "https://chinamediaproject.org/", country: "CN" }, // China Media Project
  { url: "https://www.prcleader.org/", country: "CN" }, // The China Leadership Monitor (CLM)
  { url: "http://phtv.ifeng.com/", country: "CN" }, // Phoenix TV
  { url: "https://www.pekingnology.com/", country: "CN" }, // Pekingnology
  { url: "https://trackingpeoplesdaily.substack.com/?utm_source=substack&utm_medium=web&utm_campaign=substack_profile", country: "CN" }, // Tracking People's Daily
  { url: "http://www.cpifa.org/", country: "CN" }, // Chinese People's Institute of Foreign Affairs ‒ CPIFA
  { url: "https://www.siis.org.cn/Leadership.jhtml", country: "CN" }, // Shanghai Institutes for International Studies (SIIS)
  { url: "http://www.cicir.ac.cn/NEW/en-us/index.html", country: "CN" }, // China Institutes of Contemporary International Relations (CICIR)
  { url: "https://pina.com.fj/", country: "FJ" }, // Pacific Islands News Association
  { url: "https://www.chinausfocus.com/", country: "HK" }, // China-US Focus
  { url: "https://jakartaglobe.id/", country: "ID" }, // Jakarta Globe
  { url: "https://en.antaranews.com/", country: "ID" }, // Antara News
  { url: "https://www.csis.or.id/", country: "ID" }, // Center for Strategic and International Studies (CSIS) Indonesia
  { url: "https://ians.in/", country: "IN" }, // Indo-Asian News Service
  { url: "https://www.news18.com/", country: "IN" }, // News18
  { url: "https://economictimes.indiatimes.com/", country: "IN" }, // The Economic Times
  { url: "https://theprint.in/", country: "IN" }, // The Print
  { url: "https://www.indiatoday.in/", country: "IN" }, // India Today
  { url: "https://thegeopolitics.com/", country: "IN" }, // The Geopolitics
  { url: "https://aninews.in/", country: "IN" }, // Asian News International
  { url: "https://www.orfonline.org/", country: "IN" }, // Observer Research Foundation
  { url: "https://www.southasiamonitor.org/", country: "IN" }, // South Asia Monitor
  { url: "https://www.livemint.com/", country: "IN" }, // Mint
  { url: "https://chanakyaforum.com/", country: "IN" }, // Chanakya Forum
  { url: "https://satp.org/", country: "IN" }, // South Asia Terrorism Portal
  { url: "https://takshashila.org.in/", country: "IN" }, // The Takshashila Institution.
  { url: "https://www.thestatecraft.in/", country: "IN" }, // The Statecraft Institute
  { url: "https://asia.nikkei.com/", country: "JP" }, // Nikkei Asia
  { url: "https://www.japantimes.co.jp/", country: "JP" }, // The Japan Times
  { url: "https://mainichi.jp/english/", country: "JP" }, // The Mainichi
  { url: "https://www.yomiuri.co.jp/", country: "JP" }, // The Yomiuri Shimbun
  { url: "https://www.asahi.com/", country: "JP" }, // Asahi Shimbun
  { url: "https://japannews.yomiuri.co.jp/", country: "JP" }, // The Japan News
  { url: "https://jen.jiji.com/", country: "JP" }, // Jiji Press
  { url: "https://english.kyodonews.net/", country: "JP" }, // Kyodo News
  { url: "https://japan-forward.com/", country: "JP" }, // Japan Forward
  { url: "https://www3.nhk.or.jp/nhkworld/en/news/", country: "JP" }, // NHK
  { url: "https://www.jiia.or.jp/en/", country: "JP" }, // The Japan Institute of International Affairs
  { url: "http://www.nids.mod.go.jp/english/", country: "JP" }, // National Institute for Defense Studies (NIDS)
  { url: "https://www.spf.org/en/", country: "JP" }, // Sasakawa Peace Foundation
  { url: "https://www.tvk.gov.kh/", country: "KH" }, // TVK
  { url: "https://southeastasiaglobe.com/", country: "KH" }, // Southeast Asia Globe
  { url: "https://cambodianess.com/", country: "KH" }, // Cambodianess
  { url: "https://en.freshnewsasia.com/", country: "KH" }, // Fresh News
  { url: "https://www.centrepeaceconflictstudies.org/", country: "KH" }, // Centre for Peace & Conflict Studies (CPCS)
  { url: "http://www.rodong.rep.kp/en/", country: "KP" }, // Rodong Sinmun
  { url: "https://www.kcna.kp/en", country: "KP" }, // The Korean Central News Agency (KCNA)
  { url: "http://english.chosun.com/", country: "KR" }, // Chosun Ilbo
  { url: "https://www.donga.com/en", country: "KR" }, // Donga Ilbo
  { url: "https://koreajoongangdaily.joins.com/", country: "KR" }, // Joongang Ilbo
  { url: "https://www.koreatimes.co.kr/www2/index.asp?ref", country: "KR" }, // The Korea Times
  { url: "http://www.koreaherald.com/", country: "KR" }, // The Korea Herald
  { url: "https://english.hani.co.kr/", country: "KR" }, // The Hankyoreh
  { url: "https://www.arirang.com/index.asp", country: "KR" }, // Arirang
  { url: "https://www.38north.org/", country: "KR" }, // 38 North
  { url: "https://en.yna.co.kr/", country: "KR" }, // Yonhap News Agency
  { url: "https://www.keaf.org/en?ckattempt=1", country: "KR" }, // East Asia Foundation
  { url: "https://www.globalasia.org/", country: "KR" }, // Global Asia
  { url: "https://www.ifans.go.kr/knda/ifans/eng/main/IfansEngMain.do", country: "KR" }, // Institute of Foreign Affairs and National Security ‒ IFANS
  { url: "https://en.asaninst.org/", country: "KR" }, // The Asan Institute for Policy Studies
  { url: "https://www.kida.re.kr/index.do?lang=en;", country: "KR" }, // The Korean Journal of Defense Analysis
  { url: "https://laotiantimes.com/", country: "LA" }, // Laotian Times
  { url: "https://www.vientianetimes.org.la/", country: "LA" }, // Vientiane Times
  { url: "https://island.lk/", country: "LK" }, // The Island
  { url: "https://www.themorning.lk/", country: "LK" }, // The Morning
  { url: "https://www.newswire.lk/", country: "LK" }, // Newswire
  { url: "https://www.ft.lk/", country: "LK" }, // The Daily FT
  { url: "https://english.dvb.no/", country: "MM" }, // Democratic Voice of Burma (DVB)
  { url: "https://www.gnlm.com.mm/", country: "MM" }, // Global New Light of Myanmar
  { url: "https://thanlwintimes.com/", country: "MM" }, // Than Lwin Times
  { url: "https://www.ispmyanmar.com/", country: "MM" }, // The Institute for Strategy and Policy (ISP – Myanmar)
  { url: "https://mmpeacemonitor.org/", country: "MM" }, // Myanmar Peace Monitor
  { url: "https://www.myanmarwitness.org/reports", country: "MM" }, // Myanmar Witness
  { url: "https://english.shannews.org/", country: "MM" }, // Shan News
  { url: "https://aappb.org/", country: "MM" }, // Assistance Association for Political Prisoners - AAPP
  { url: "https://www.malaysiakini.com/", country: "MY" }, // Malaysiakini
  { url: "https://www.freemalaysiatoday.com/", country: "MY" }, // Free Malaysia Today (FMT)
  { url: "https://www.thestar.com.my/", country: "MY" }, // The Star
  { url: "http://www.cscap.org/", country: "MY" }, // Council for Security Cooperation in the Asia Pacific (CSCAP)
  { url: "https://www.imanresearch.com/", country: "MY" }, // IMAN Research
  { url: "https://theaseanpost.com/", country: "MY" }, // The ASEAN Post
  { url: "https://www.nzherald.co.nz/", country: "NZ" }, // The New Zealand Herald
  { url: "https://www.stuff.co.nz/", country: "NZ" }, // Stuff
  { url: "https://www.newsroom.co.nz/", country: "NZ" }, // Newsroom
  { url: "https://mindanaogoldstardaily.com/", country: "PH" }, // Mindanao Gold Star Daily
  { url: "https://mindanaotoday.com/?fbclid=IwAR0kUP0WdpxvrgOzgHpzwJy9xii2YRY2eMrM7D6457HEwP6o7cQedq8GgoA", country: "PH" }, // Mindanao Today
  { url: "https://www.manilatimes.net/", country: "PH" }, // Manila Times
  { url: "https://www.imoa.ph/", country: "PH" }, // The Institute for Maritime and Ocean Affairs
  { url: "https://www.nation.com.pk/", country: "PK" }, // The Nation (Pakistan)
  { url: "https://dailytimes.com.pk/", country: "PK" }, // Daily Times
  { url: "https://www.globalvillagespace.com/", country: "PK" }, // Global Village Space
  { url: "https://ipd.org.pk/publications/", country: "PK" }, // Institute of Peace and Diplomatic Studies
  { url: "https://dailyfrontierstar.com/", country: "PK" }, // Daily Frontier Star
  { url: "https://ipripak.org/", country: "PK" }, // Islamabad Policy Research Institute (IPRI)
  { url: "https://thesvi.org/", country: "PK" }, // Strategic Vision Institute
  { url: "https://issi.org.pk/", country: "PK" }, // Institution of Strategic Studies Islamabad
  { url: "https://islandtimes.org/", country: "PW" }, // Island Times Palau
  { url: "https://www.tiabelaunews.com/", country: "PW" }, // Tia Belau
  { url: "https://www.zaobao.com.sg/?ref=global", country: "SG" }, // Lianhe Zaobao
  { url: "https://www.straitstimes.com/global", country: "SG" }, // The Straits Times
  { url: "https://www.channelnewsasia.com/", country: "SG" }, // Channel News Asia
  { url: "https://asianews.network/", country: "SG" }, // Asia News Network
  { url: "https://www.iseas.edu.sg/", country: "SG" }, // ISEAS-Yusof Ishak Institute
  { url: "https://www.rsis.edu.sg/", country: "SG" }, // RSIS
  { url: "https://fulcrum.sg/", country: "SG" }, // Fulcrum
  { url: "https://www.thaipbs.or.th/home", country: "TH" }, // Thai PBS
  { url: "https://www.thaienquirer.com/", country: "TH" }, // Thai Enquirer
  { url: "https://voicetv.co.th/", country: "TH" }, // Voice TV
  { url: "https://mgronline.com/", country: "TH" }, // Manager Online
  { url: "https://www.matichon.co.th/", country: "TH" }, // Matichon
  { url: "http://www.isisthailand.org", country: "TH" }, // Institute of Security and International Studies, Chulalongkorn University
  { url: "http://www.ias.chula.ac.th/ias/th/Chinese-Studies-Center.php", country: "TH" }, // Chinese Studies Center, Chulalongkorn University
  { url: "https://www.taiwannews.com.tw/en/index", country: "TW" }, // Taiwan News
  { url: "https://www.chinatimes.com/?chdtv", country: "TW" }, // China Times
  { url: "https://www.faps.org.tw/", country: "TW" }, // Foundation on Asia-Pacific Peace Studies
  { url: "http://braintrust.tw/about-us/", country: "TW" }, // Taiwan Brain Trust (TBT)
  { url: "https://indsr.org.tw/en/index", country: "TW" }, // The Institute for National Defense and Security Research (INDSR)
  { url: "https://vietnamnews.vn/", country: "VN" }, // Vietnam News Agency
  { url: "https://www.vietnamplus.vn/", country: "VN" }, // VietnamPlus
  { url: "https://afghanpeacewatch.org/", country: "WORLD" }, // Afghan Peace Watch (APW)
  { url: "https://www.rohingyapost.com/", country: "WORLD" }, // The Rohingya Post
  { url: "https://warontherocks.com/", country: "WORLD" }, // War on the Rocks
  { url: "https://www.info-res.org/", country: "WORLD" }, // Centre for Information Resilience
  { url: "https://mixedmigration.org/", country: "WORLD" }, // Mixed Migration Centre (MMC)
  { url: "https://www.militantwire.com/", country: "WORLD" }, // Militant Wire
  { url: "https://southasianvoices.org/", country: "WORLD" }, // South Asian Voice
  { url: "https://chinaglobalsouth.com/", country: "WORLD" }, // China Global South Project
  { url: "https://www.geopoliticalmonitor.com/", country: "WORLD" }, // Geopolitical Monitor
  { url: "https://merics.org/en", country: "WORLD" }, // Mercator Institute for China Studies (MERICS)
  { url: "https://pacforum.org/", country: "WORLD" }, // The Pacific Forum
  { url: "https://www.thedefensepost.com/", country: "WORLD" }, // Defense Post
  { url: "https://www.defensenews.com/global/asia-pacific/", country: "WORLD" }, // Defense News
  { url: "https://amti.csis.org/maps/", country: "WORLD" }, // Asia Maritime Transparency Initiative (AMTI)
  { url: "http://www.scspi.org/en/dtfx/new-phase-vietnam%E2%80%99s-reclamation-spratly-islands?utm_source=substack&utm_medium=email", country: "WORLD" }, // South China Sea Probing Initiative (SCSPI),
  // X: outlets that publish there, and named journalists, analysts and officials. Activists, and accounts that could
  // not be identified, are left out under X's rules.
  { url: "https://x.com/search?q=from%3A1tvnewsaf%20OR%20from%3AFijiOneNews%20OR%20from%3AChina_Fact%20OR%20from%3AICWA_NewDelhi%20OR%20from%3ACPR_India%20OR%20from%3AWeesaDaily%20OR%20from%3ATMclaughlin3%20OR%20from%3AAzizMaarij%20OR%20from%3AZichenWanghere%20OR%20from%3At_langel%20OR%20from%3AShinodaHideaki%20OR%20from%3AStefArmbruster%20OR%20from%3Aiamprianka%20OR%20from%3AM_xOfficial%20OR%20from%3AZabehulah_M33%20OR%20from%3AHizbkKhan", country: "WORLD" },
];
