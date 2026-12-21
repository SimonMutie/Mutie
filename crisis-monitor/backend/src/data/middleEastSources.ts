import type { AfricaSource } from "./africaSources";

/**
 * The Near and Middle East (NAME) source mapping, added 21 Dec 2026 from the analyst workbook (sheets Regional, Jordan,
 * Syria, GCC, Iraq, Egypt, ILOT, Yemen, Lebanon, Iran and Twitter Lists). Websites with news, alerts, statements or
 * analysis are crawled here; Facebook pages, paywalled services, Telegram links, dashboards and the Techplomacy
 * (technology news) sheet are in the Sources Register only (data/registerExpansion.ts). Ratings come from the workbook.
 * Region-wide sources are filed under "GLOBAL" (the Africa Wire's international desk; written out here because
 * importing the constant from africaSources.ts would be circular). Spread at the very end of AFRICA_SOURCES so no
 * existing source is renumbered.
 */
export const NAME_SOURCES: AfricaSource[] = [
  // ── Regional ──
  { url: "https://www.aljazeera.net/", country: "GLOBAL" }, // Al Jazeera
  { url: "https://www.mei.edu/policy-analysis", country: "GLOBAL" }, // Middle East Institute
  { url: "https://www.usip.org/publications?countries%5b39%5d=39", country: "GLOBAL" }, // The United States Institute of Peace
  { url: "http://www.infomigrants.net/en/", country: "GLOBAL" }, // InfoMigrants
  { url: "https://www.middleeasteye.net/opinion", country: "GLOBAL" }, // Middle East Eye
  { url: "https://www.atlanticcouncil.org/region/middle-east/", country: "GLOBAL" }, // Atlantic Council
  { url: "https://www.washingtoninstitute.org/", country: "GLOBAL" }, // Washington Institute
  { url: "https://www.iiss.org/regions/middle-east-and-north-africa", country: "GLOBAL" }, // International Institute for Strategic Studies (IISS)
  { url: "https://www.swp-berlin.org/en/", country: "GLOBAL" }, // German Institute for International and Security Affairs
  { url: "https://strategiecs.com/", country: "GLOBAL" }, // Strategiecs Think Tank
  { url: "http://www.acrseg.org/", country: "GLOBAL" }, // Arab Center for Research Studies
  { url: "https://www.dohainstitute.org/ar/Pages/index.aspx", country: "GLOBAL" }, // Arab Center for Research and Policy Studies
  { url: "https://eurasiaar.org/", country: "GLOBAL" }, // Center Studies for EURASIA and Arabic
  { url: "https://www.ecmes.eu/en/33-2/", country: "GLOBAL" }, // European Centre for Middle East Studies
  { url: "http://www.umayya.org/category/publications-ar", country: "GLOBAL" }, // Umayya Center for Research and Strategic Studies
  { url: "http://ncmes.org/", country: "GLOBAL" }, // National Center for Middle East Studies
  { url: "https://carnegie-mec.org/", country: "GLOBAL" }, // Malcolm H. Kerr Carnegie Middle East Center
  { url: "https://www.orsam.org.tr/ar/home-page/", country: "GLOBAL" }, // ORSAM Center for Middle Eastern Studies
  { url: "https://newlinesinstitute.org/", country: "GLOBAL" }, // Newlines Institute
  { url: "https://www.al-monitor.com/", country: "GLOBAL" }, // Al-Monitor
  { url: "https://english.aawsat.com/", country: "GLOBAL" }, // Asharq Al-Awsat
  { url: "https://democraticac.de/", country: "GLOBAL" }, // Democratic Arabic Center
  { url: "https://www.arabnews.com/", country: "GLOBAL" }, // Arab News
  { url: "http://www.meri-k.org/publications/", country: "GLOBAL" }, // Middle East Research Institute (Erbil)
  { url: "https://alarab.co.uk/", country: "GLOBAL" }, // Alarab
  { url: "https://english.almayadeen.net/", country: "GLOBAL" }, // Al-Mayadeen
  { url: "https://mepei.com/", country: "GLOBAL" }, // Middle East Political and Economic Institute
  { url: "https://www.almesbar.net/", country: "GLOBAL" }, // Al Mesbar Studies and Research Center
  { url: "https://www.alqudscenter.org/", country: "GLOBAL" }, // Al-Quds Center for Political Studies
  { url: "https://www.ceea.com/ar", country: "GLOBAL" }, // Euro Arab Center for Studies
  { url: "https://www.asharqalarabi.org.uk/", country: "GLOBAL" }, // Al-Sharq Al-Arabi
  { url: "https://iiit.org/ar/%D8%A7%D9%84%D8%B5%D9%81%D8%AD%D8%A9-%D8%A7%D9%84%D8%B1%D8%A6%D9%8A%D8%B3%D9%8A%D8%A9/", country: "GLOBAL" }, // International Institute of Islamic Thought
  { url: "https://www.menaccenter.com/", country: "GLOBAL" }, // Middle East Center for Political and Strategic Consulting
  { url: "https://futureuae.com/en-US/Home/Index/3/home", country: "GLOBAL" }, // Future for Advanced Research and Studies
  { url: "https://www.memri.org/", country: "GLOBAL" }, // Middle East Media Research Institute (MEMRI)
  // ── Jordan ──
  { url: "https://www.almamlakatv.com/", country: "JO" }, // Al Mamlaka
  { url: "https://en.royanews.tv/", country: "JO" }, // Roya News
  { url: "https://petra.gov.jo/Include/Main.jsp?lang=en", country: "JO" }, // Jordan News Agency
  { url: "https://www.jordantimes.com/", country: "JO" }, // Jordan Times
  { url: "https://www.jordannews.jo/", country: "JO" }, // Jordan News
  { url: "https://www.sarayanews.com/home", country: "JO" }, // Saraya News
  { url: "https://jo24.net/", country: "JO" }, // JO24
  { url: "https://www.alraicenter.com/User_Site/Site/View_ArticleAr.aspx?type=1&ID=64&name=%D8%A7%D9%84%D8%AF%D8%B1%D8%A7%D8%B3%D8%A7%D8%AA&Ic=1", country: "JO" }, // Alrai Center for Studies
  { url: "https://qrc.yu.edu.jo/index.php/en/studies-2/2019-09-22-09-17-13", country: "JO" }, // The Queen Rania Center for Jordanian Studies and Local Community Service
  { url: "http://mesc.com.jo/", country: "JO" }, // Middle East Studies Center Jordan
  { url: "https://jcss.org/", country: "JO" }, // Center for Strategic Studies (University of Jordan)
  { url: "http://www.atf.org.jo/?q=ar", country: "JO" }, // Arab Thought Forum
  { url: "http://www.acsis.org/home.php", country: "JO" }, // Arab Institute for Security Studies
  { url: "https://ardd-jo.org/", country: "JO" }, // Arab Renaissance for Democracy and Development
  { url: "https://www.mfa.gov.jo/", country: "JO" }, // Jordan Ministry of Foreign Affairs
  { url: "https://pm.gov.jo/Default/Ar", country: "JO" }, // Jordan Prime Ministry
  { url: "https://rhc.jo/en", country: "JO" }, // Royal Hashemite Court
  { url: "http://dosweb.dos.gov.jo/", country: "JO" }, // Jordan Department of Statistics
  { url: "https://www.moh.gov.jo/Default/En", country: "JO" }, // Jordan Ministry of Health
  // ── Syria ──
  { url: "https://asayish.com/?cat=1", country: "SY" }, // Asayish (North-East Syria internal security)
  { url: "https://academicsforrepatriation.com/news/", country: "SY" }, // Academics for Repatriation
  { url: "https://coar-global.org/wpcs-2/", country: "SY" }, // Center for Operational Analysis and Research
  { url: "https://www.dsp-syria.org/resources-0", country: "SY" }, // Durable Solutions Platform
  { url: "https://sydialogue.org/", country: "SY" }, // Syrian Dialogue Center
  { url: "http://www.omrandirasat.org/", country: "SY" }, // Omran Strategic Studies
  { url: "https://strategy-watch.com/", country: "SY" }, // Strategy Watch
  { url: "https://scirsr.org/", country: "SY" }, // Syria Center for International Relations and Strategic Research
  { url: "http://www.dcrs.sy/", country: "SY" }, // Damascus Center for Research and Studies
  { url: "https://sl-center.org/language/en/home_eng", country: "SY" }, // Syrian Center for Legal Studies and Research
  { url: "https://www.jusoor.co/ar", country: "SY" }, // Jusoor for Studies
  { url: "https://www.hawarnews.com/ar/", country: "SY" }, // Hawar News Agency
  { url: "https://npasyria.com/", country: "SY" }, // North Press Agency
  { url: "https://www.syriahr.com/", country: "SY" }, // The Syrian Observatory for Human Rights
  { url: "https://www.syrianbritish.org/", country: "SY" }, // Syrian British Consortium
  { url: "https://acu-sy.org/?fbclid=IwAR2P-RAO0D42g2W0pCfBk9qMEQH7yeXPb-HCis9OdT1Z9k6SOxVzOX2Bwd4", country: "SY" }, // Assistance Coordination Unit (ACU)
  { url: "https://syriansg.org/", country: "SY" }, // Syrian Salvation Government
  { url: "http://mopmr.gov.sy/index.php/ar/", country: "SY" }, // Syria Ministry of Oil and Mineral Resources
  { url: "http://www.moe.gov.sy/", country: "SY" }, // Syria Ministry of Electricity
  { url: "http://www.mola.gov.sy/mola/", country: "SY" }, // Syria Ministry of Local Administration and Environment
  { url: "http://moaar.gov.sy/", country: "SY" }, // Syria Ministry of Agriculture and Agrarian Reform
  { url: "http://www.dascsyria.net/?a=0", country: "SY" }, // Data and Strategic Studies Center
  { url: "https://www.cb.gov.sy/index.php?page=list&ex=2&dir=exchangerate&lang=1&service=2", country: "SY" }, // Central Bank of Syria
  { url: "https://www.syriacivildefence.org/en/", country: "SY" }, // Syria Civil Defence (The White Helmets)
  { url: "https://www.syacd.org/", country: "SY" }, // Syrian Association for Citizens' Dignity
  // ── GCC ──
  { url: "https://www.ecssr.ae/", country: "AE" }, // The Emirates Center for Strategic Studies and Research
  { url: "https://www.kfcris.com/ar", country: "SA" }, // King Faisal Center for Research and Islamic Studies
  { url: "https://www.crsk.edu.kw/", country: "KW" }, // Center for Research and Studies Kuwait
  { url: "https://www.csrgulf.com/", country: "KW" }, // Center for Gulf Studies and Research (Kuwait)
  { url: "https://gulfpolicies.org/", country: "KW" }, // Gulf Center for Development Policies
  { url: "https://menarights.org/ar", country: "GLOBAL" }, // MENA Rights Group
  { url: "https://dawnmena.org/ar/%d8%a7%d9%84%d8%b5%d9%81%d8%ad%d8%a9-%d8%a7%d9%84%d8%b1%d8%a6%d9%8a%d8%b3%d9%8a%d8%a9/", country: "GLOBAL" }, // Democracy for the Arab World Now (DAWN)
  { url: "https://www.gc4hr.org/", country: "GLOBAL" }, // Gulf Center for Human Rights
  { url: "https://bahrainrights.net/", country: "BH" }, // Bahrain Centre for Human Rights
  { url: "https://www.bhuth.ae/en", country: "AE" }, // Dubai Public Policy Research Center
  { url: "https://www.derasat.org.bh/?lang=ar", country: "BH" }, // Bahrain Center for Strategic, International and Energy Studies (Derasat)
  { url: "https://www.moh.gov.kw/en/Pages/default.aspx", country: "KW" }, // Kuwait Ministry of Health
  { url: "https://e.gov.kw/sites/kgoenglish/Pages/HomePage.aspx", country: "KW" }, // Government of Kuwait
  { url: "https://www.moh.gov.sa/en/Pages/default.aspx", country: "SA" }, // Saudi Ministry of Health
  { url: "https://www.my.gov.sa/wps/portal/snp/main", country: "SA" }, // Government of Saudi Arabia
  { url: "https://mohap.gov.ae/ar/home", country: "AE" }, // UAE Ministry of Health and Prevention
  { url: "https://u.ae/en", country: "AE" }, // UAE Government
  // ── Iraq ──
  { url: "https://ina.iq/eng/", country: "IQ" }, // Iraq News Agency
  { url: "https://www.alsumaria.tv/", country: "IQ" }, // Al Sumaria
  { url: "https://esta.krd/en/", country: "IQ" }, // ESTA
  { url: "https://shafaq.com/en", country: "IQ" }, // Shafaq News
  { url: "https://www.rudawarabia.net/arabic", country: "IQ" }, // Rudaw
  { url: "https://cis.uobaghdad.edu.iq/", country: "IQ" }, // Center for Strategic and International Studies (University of Baghdad)
  { url: "https://iraqicss.org/", country: "IQ" }, // Iraqi Center for Strategic Studies
  { url: "https://www.alnahrain.iq/", country: "IQ" }, // Al-Nahrain Center for Strategic Studies
  { url: "https://mcsr.net/", country: "IQ" }, // Future Center for Strategic Studies
  { url: "https://rawabetcenter.com/", country: "IQ" }, // Rawabet Center for Research and Strategic Studies
  { url: "https://www.bayancenter.org/", country: "IQ" }, // Al-Bayan Center for Planning and Studies
  { url: "http://akkadcenter.org/ar/", country: "IQ" }, // AKAD Center for Strategic and Future Studies
  { url: "https://moen.gov.iq/", country: "IQ" }, // Iraq Ministry of Environment
  { url: "https://gds.gov.iq/pm/", country: "IQ" }, // Government of Iraq
  { url: "https://mofa.gov.iq/en/", country: "IQ" }, // Iraq Ministry of Foreign Affairs
  { url: "https://mod.mil.iq/?lang=en", country: "IQ" }, // Iraq Ministry of Defence
  { url: "https://gov.krd/english/", country: "IQ" }, // Kurdistan Regional Government
  { url: "https://www.koarp.org/", country: "IQ" }, // Kurdistan Organization of Animal Rights Protection (KOARP)
  { url: "https://www.alaghsan.org/", country: "IQ" }, // Al-Aghsan Foundation
  { url: "http://www.natureiraq.org/", country: "IQ" }, // Nature Iraq
  // ── Egypt ──
  { url: "http://www.arabwomenorg.org/Default.aspx", country: "EG" }, // Arab Women Organization
  { url: "https://www.eces.org.eg/Default?Lang=EN", country: "EG" }, // Egyptian Center for Economic Studies
  { url: "https://acpss.ahram.org.eg/Index.aspx", country: "EG" }, // Al-Ahram Center for Political and Strategic Studies
  { url: "https://www.egypt.gov.eg/English/Home.aspx", country: "EG" }, // Government of Egypt
  { url: "https://www.masralyoum.net/", country: "EG" }, // Masr Al-Youm
  { url: "https://www.elfagr.org/", country: "EG" }, // El Fagr
  { url: "https://www.elwatannews.com/", country: "EG" }, // El Watan News
  { url: "https://www.egyptianrc.org/RedCrescent/Home", country: "EG" }, // Egyptian Red Crescent
  { url: "https://rpegy.org/", country: "EG" }, // Refugees Platform in Egypt
  // ── ILOT ──
  { url: "http://yabous.info/", country: "PS" }, // Yabous For Consulting and Strategic Studies
  { url: "https://www.madarcenter.org/", country: "PS" }, // Madar Center
  { url: "https://manassah.org/", country: "PS" }, // Manassah
  { url: "https://english.wafa.ps/", country: "PS" }, // Palestine News and Info Agency
  { url: "https://www.haaretz.com/", country: "IL" }, // Haaretz
  { url: "https://jcpa.org/about/", country: "IL" }, // Jerusalem Center for Public Affairs
  { url: "https://dayan.org/", country: "IL" }, // Moshe Dayan Center for Middle Eastern and African Studies
  { url: "https://www.adalah.org/en", country: "IL" }, // Adalah: The Legal Center for Arab Minority Rights in Israel
  { url: "https://adva.org/en/", country: "IL" }, // The Adva Center
  { url: "https://besacenter.org/", country: "IL" }, // The Begin-Sadat Center for Strategic Studies (BESA)
  { url: "https://www.inss.org.il/", country: "IL" }, // The Institute for National Security Studies
  { url: "https://en.idi.org.il/", country: "IL" }, // The Israel Democracy Institute (IDI)
  { url: "https://jerusaleminstitute.org.il/en/", country: "IL" }, // The Jerusalem Institute for Policy Research
  { url: "https://jppi.org.il/en/", country: "IL" }, // The Jewish People Policy Institute (JPPI)
  { url: "https://en.kohelet.org.il/", country: "IL" }, // The Kohelet Policy Forum
  { url: "https://mitvim.org.il/en/", country: "IL" }, // Mitvim – The Israeli Institute for Regional Foreign Policies
  { url: "http://www.molad.org/en/", country: "IL" }, // Molad: The Center for the Renewal of Israeli Democracy
  { url: "https://www.ngo-monitor.org/", country: "IL" }, // NGO Monitor
  { url: "https://www.reutgroup.org/home", country: "IL" }, // The Reut Group
  { url: "https://www.hartman.org.il/", country: "IL" }, // The Shalom Hartman Institute
  { url: "https://al-shabaka.org/en/", country: "PS" }, // Al-Shabaka
  { url: "https://www.moh.gov.ps/portal/en/", country: "PS" }, // Palestinian Ministry of Health
  { url: "https://jehad.ps/", country: "PS" }, // Islamic Jihad Movement in Palestine
  { url: "https://hamas.ps/en/", country: "PS" }, // Hamas
  { url: "http://www.plo.ps/index.php", country: "PS" }, // Palestinian Liberation Organization
  { url: "https://www.bahethcenter.net/", country: "PS" }, // Baheth Center for Palestinian and Strategic Studies
  { url: "https://fmep.org/", country: "GLOBAL" }, // The Foundation for Middle East Peace
  // ── Yemen ──
  { url: "https://www.sabanew.net/", country: "YE" }, // Saba News Agency (Aden)
  { url: "https://en.ypagency.net/", country: "YE" }, // Yemen Press Agency
  { url: "https://mwatana.org/en/", country: "YE" }, // Mwatana for Human Rights
  { url: "https://mwe-ye.org/", country: "YE" }, // Yemeni Ministry of Environment and Water
  { url: "https://sanaacenter.org/", country: "YE" }, // The Sana’a Center for Strategic Studies
  { url: "https://www.yemenpolicy.org/", country: "YE" }, // Yemen Policy Center
  { url: "https://www.yemenonline.info/", country: "YE" }, // Yemen Online
  { url: "http://www.yemen.gov.ye/", country: "YE" }, // Government of Yemen
  { url: "https://www.ansarollah.com/en/", country: "YE" }, // Ansar Allah (Houthi movement)
  { url: "https://www.alayyam.info/", country: "YE" }, // Al-Ayyam
  { url: "http://yemen-tv.net/index.php", country: "YE" }, // Yemen TV
  { url: "https://althawrah.ye/", country: "YE" }, // Al-Thawrah
  { url: "https://alkhabaralyemeni.net/", country: "YE" }, // Al-Khabar Al-Yemeni
  { url: "https://www.saba.ye/ar", country: "YE" }, // Saba News Agency (Sanaa)
  { url: "https://www.newsyemen.net/", country: "YE" }, // News Yemen
  { url: "https://www.alminasapress.com/", country: "YE" }, // Al-Minasa Press
  { url: "https://www.masirahtv.net/", country: "YE" }, // Al-Masirah TV
  { url: "https://sabarelief.org/", country: "YE" }, // Saba Relief
  // ── Lebanon ──
  { url: "https://eng.alzaytouna.net/", country: "LB" }, // Al-Zaytouna Center for Studies and Consultations
  { url: "https://caus.org.lb/ar/home/", country: "LB" }, // Center for Arab Unity Studies
  { url: "https://www.palestine-studies.org/", country: "LB" }, // Institute for Palestine Studies
  { url: "https://www.lcps-lebanon.org/", country: "LB" }, // Lebanon Center for Policy Studies
  { url: "https://www.moph.gov.lb/ar", country: "LB" }, // Lebanese MoH
  { url: "https://www.lbcgroup.tv/", country: "LB" }, // LBC Group
  { url: "https://www.lebanon24.com/", country: "LB" }, // Lebanon24
  { url: "https://www.elnashra.com/", country: "LB" }, // El-Nashra
  { url: "https://www.mtv.com.lb/", country: "LB" }, // MTV Lebanon
  { url: "https://www.alahednews.com.lb/index.php", country: "LB" }, // Al-Ahed News
  { url: "https://www.almanar.com.lb/", country: "LB" }, // Al-Manar News
  { url: "https://orientxxi.info/en", country: "LB" }, // Orient XXI
  { url: "https://www.nna-leb.gov.lb/ar/", country: "LB" }, // National News Agency (Lebanon)
  { url: "https://janoubia.com/", country: "LB" }, // Janoubia
  { url: "http://www.presidency.gov.lb/Arabic/Pages/default.aspx", country: "LB" }, // Lebanon Presidency
  { url: "https://www.aub.edu.lb/ifi/Pages/publications.aspx", country: "LB" }, // Issam Fares Institute for Public Policy and International Affairs
  { url: "https://www.umam-dr.org/", country: "LB" }, // UMAM Documentation & Research (UMAM D&R)
  { url: "http://www.dirasat.net/index.php", country: "LB" }, // Consulting Center for Studies and Documentation
  { url: "https://www.arab-reform.net/", country: "LB" }, // Arab Reform Initiative
  { url: "http://www.theacss.org/", country: "LB" }, // Arab Council for the Social Sciences
  { url: "https://www.lorientlejour.com/", country: "LB" }, // L'Orient-Le Jour
  // ── Iran ──
  { url: "https://tisri.org/en/?", country: "IR" }, // Tehran International Studies and Research Institute
  { url: "https://rc.majlis.ir/en/report", country: "IR" }, // Islamic Parliament Research Center (IPRC)
  { url: "https://www.fis-iran.org/en", country: "IR" }, // Foundation for Iranian Studies
  { url: "https://risstudies.org/en/category/warnalysis-en/", country: "IR" }, // The Research Institute for Strategic Studies (RISS)
  { url: "https://www.en-hrana.org/", country: "IR" }, // Human Rights Activists News Agency (HRANA)
  { url: "https://hengaw.net/en", country: "IR" }, // Hengaw Organization for Human Rights
  { url: "https://www.iranintl.com/en", country: "IR" }, // Iran International
  { url: "https://kurdistanhumanrights.org/en/", country: "IR" }, // Kurdistan Human Rights Network
  { url: "https://en.radiozamaneh.com/", country: "IR" }, // Zamaneh Media
  { url: "https://peace-ipsc.org/", country: "IR" }, // International Peace Studies Center (IPSC)
  { url: "https://olgou.ir/index.php/en", country: "IR" }, // Center for the Islamic-Iranian Model of Progress
  { url: "https://iranwire.com/en/", country: "IR" }, // Iran Wire
  { url: "https://en.irna.ir/", country: "IR" }, // Islamic Republic News Agency (IRNA)
  { url: "https://www.tasnimnews.com/en", country: "IR" }, // Tasnim News Agency
  { url: "https://en.mehrnews.com/", country: "IR" }, // Mehr News Agency
  { url: "https://nournews.ir/Ar/", country: "IR" }, // Nour News
  { url: "http://cshr.org.uk/", country: "IR" }, // Centre for Supporters of Human Rights
  { url: "https://iranhr.net/en/", country: "IR" }, // Iran Human Rights (IHR NGO)
  { url: "https://en.mfa.ir/", country: "IR" }, // Iran Ministry of Foreign Affairs
  { url: "https://www.alalam.ir/", country: "IR" }, // Al-Alam Channel
  { url: "https://en.isna.ir/", country: "IR" }, // Iranian Students News Agency
  { url: "https://www.scfr.ir/en/", country: "IR" }, // The Strategic Council on Foreign Relations (SCFR)
  // ── X (the workbook's Twitter Lists, plus accounts named in the country sheets) ──
  //    Reviewed against X's rules: individual activists and accounts that could not be identified are left out.
  //    Arabic and regional news desks
  { url: "https://x.com/search?q=from%3Abbcarabicalerts%20OR%20from%3Aaa_arabic%20OR%20from%3ATRTArabi%20OR%20from%3AAJABreaking%20OR%20from%3AAlArabiya%20OR%20from%3AMiddleEastMnt%20OR%20from%3Aarabnews%20OR%20from%3ASkyNewsArabia_B%20OR%20from%3AAJA_Egypt", country: "GLOBAL" },
  //    Middle East research institutes, rights groups and officials
  { url: "https://x.com/search?q=from%3AStrategiecsTT%20OR%20from%3Akulwatha_center%20OR%20from%3ADAWNmenaorg%20OR%20from%3ASadaJournal%20OR%20from%3ACH_MENAP%20OR%20from%3ACENTCOMArabic%20OR%20from%3AMiddleEastInst%20OR%20from%3Ameforum%20OR%20from%3AMEMRIReports%20OR%20from%3AAmnestyMENA%20OR%20from%3AALQST_En%20OR%20from%3Acsrgulf_kuwait%20OR%20from%3Akfcris_en%20OR%20from%3Agulfidhr%20OR%20from%3ABahrainRights%20OR%20from%3AGulfCentre4HR", country: "GLOBAL" },
  //    Named Middle East journalists and analysts
  { url: "https://x.com/search?q=from%3AOsamaAlSharif3%20OR%20from%3ALinaKhatibUK%20OR%20from%3Amyacoubian%20OR%20from%3AEdyCohen%20OR%20from%3Aezgi_akin%20OR%20from%3AMaritaKassis%20OR%20from%3Aibrahimhamidi%20OR%20from%3AElizHagedorn%20OR%20from%3Ajoshua_landis%20OR%20from%3Aabdelbariatwan%20OR%20from%3AMinalami", country: "GLOBAL" },
  //    UN and aid bodies in the region
  { url: "https://x.com/search?q=from%3AIOMforSyria%20OR%20from%3AFAOEgypt%20OR%20from%3AIHC_UAE%20OR%20from%3AIOMLebanon%20OR%20from%3A3RPSyria%20OR%20from%3AIOM_MENA%20OR%20from%3AKSRelief%20OR%20from%3AIOMEgypt%20OR%20from%3ASYRedCrescent", country: "GLOBAL" },
  //    Syria
  { url: "https://x.com/search?q=from%3ANorsForStudies%20OR%20from%3Asyriahr%20OR%20from%3Aedlebhealth%20OR%20from%3AHealthSyria%20OR%20from%3Aalforat_tv%20OR%20from%3Acmoc_sdf", country: "SY" },
  //    Yemen
  { url: "https://x.com/search?q=from%3Aanesmansory%20OR%20from%3Aabdulqadermortd%20OR%20from%3ANdawsari%20OR%20from%3Aalamalikah", country: "YE" },
  //    Government accounts
  { url: "https://x.com/search?q=from%3AMfaEgypt%20OR%20from%3AIsrael_MOD%20OR%20from%3AIsraelMFA%20OR%20from%3AIrAmimAlerts", country: "GLOBAL" },
  //    Worldwide accounts, only their posts naming a Middle East country
  { url: "https://x.com/search?q=%28from%3AReuters%20OR%20from%3Awashingtonpost%20OR%20from%3AForeignPolicy%20OR%20from%3AInfoMigrants%20OR%20from%3Ahumdata%20OR%20from%3Areliefweb%20OR%20from%3AAWSDatabase%20OR%20from%3AINSOinfo%20OR%20from%3ARefugeesMedia%20OR%20from%3AACAPSproject%29%20%28Syria%20OR%20Iraq%20OR%20Iran%20OR%20Israel%20OR%20Gaza%20OR%20%22West%20Bank%22%20OR%20Lebanon%20OR%20Yemen%20OR%20Jordan%20OR%20Houthi%20OR%20Hezbollah%20OR%20Saudi%20OR%20Kuwait%20OR%20Bahrain%20OR%20Emirates%20OR%20Qatar%20OR%20Oman%29", country: "GLOBAL" },
];
