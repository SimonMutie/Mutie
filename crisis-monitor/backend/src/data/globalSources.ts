import { globalTaxonomyStreams } from "../lib/incidentTaxonomy";
import type { AfricaSource } from "./africaSources";
import { ASIA_PACIFIC_SOURCES } from "./asiaPacificSources";

/**
 * Outlets and standing news searches for the rest of the world (lib/globalCoverage.ts), crawled by the same
 * collector as Africa's (durableObjects/africaWireActor.ts) but every 15 minutes rather than every 5. Homepages are
 * the country's main newsrooms, wires, and monitors; feedDiscovery.ts finds each one's feed live, and a site with
 * none contributes its homepage and section pages only. Added 18 Dec 2026, country by country, starting with the
 * countries in active conflict (tier 1), then those at elevated risk (tier 2).
 */

const OUTLETS: Record<string, string[]> = {
  // ── Tier 1 ──
  UA: [
    "https://kyivindependent.com/", "https://www.pravda.com.ua/eng/", "https://www.ukrinform.net/", "https://suspilne.media/", "https://www.unian.info/",
    "https://www.rbc.ua/", "https://nv.ua/", "https://hromadske.ua/en", "https://www.kyivpost.com/", "https://zn.ua/", "https://www.radiosvoboda.org/",
  ],
  RU: [
    "https://meduza.io/en", "https://www.themoscowtimes.com/", "https://tass.com/", "https://www.interfax.ru/", "https://ria.ru/", "https://www.kommersant.ru/",
    "https://novayagazeta.eu/", "https://www.rbc.ru/", "https://www.fontanka.ru/", "https://www.kavkaz-uzel.eu/",
  ],
  MM: [
    "https://www.irrawaddy.com/", "https://myanmar-now.org/en/", "https://www.mizzima.com/", "https://www.rfa.org/english/news/myanmar/", "https://www.frontiermyanmar.net/en/",
    "https://www.dvb.no/", "https://www.narinjara.com/", "https://www.bnionline.net/en", "https://www.kachinnews.com/",
  ],
  AF: [
    "https://tolonews.com/", "https://www.pajhwok.com/en/", "https://www.afintl.com/en", "https://www.khaama.com/", "https://amu.tv/", "https://8am.media/eng/",
    "https://www.aljazeera.com/where/afghanistan/", "https://www.rferl.org/afghanistan",
  ],
  PK: [
    "https://www.dawn.com/", "https://tribune.com.pk/", "https://www.thenews.com.pk/", "https://www.geo.tv/", "https://arynews.tv/", "https://www.app.com.pk/",
    "https://www.samaa.tv/", "https://www.thefridaytimes.com/", "https://www.balochistanpost.com/", "https://www.urdu.geo.tv/",
  ],
  IN: [
    "https://www.thehindu.com/", "https://indianexpress.com/", "https://www.hindustantimes.com/", "https://timesofindia.indiatimes.com/", "https://www.ndtv.com/",
    "https://scroll.in/", "https://thewire.in/", "https://www.imphalfreepress.net/", "https://www.greaterkashmir.com/", "https://www.newindianexpress.com/",
    "https://www.bhaskar.com/", "https://www.amarujala.com/",
  ],
  BD: [
    "https://www.thedailystar.net/", "https://www.dhakatribune.com/", "https://www.prothomalo.com/", "https://en.prothomalo.com/", "https://www.tbsnews.net/",
    "https://bdnews24.com/", "https://www.newagebd.net/", "https://www.jugantor.com/",
  ],
  HT: [
    "https://www.lenouvelliste.com/", "https://haitiantimes.com/", "https://www.loophaiti.com/", "https://www.alterpresse.org/", "https://lenational.org/",
    "https://www.radiotelevisioncaraibes.com/", "https://ayibopost.com/", "https://www.juno7.ht/",
  ],
  MX: [
    "https://www.eluniversal.com.mx/", "https://www.milenio.com/", "https://www.jornada.com.mx/", "https://www.excelsior.com.mx/", "https://www.reforma.com/",
    "https://www.proceso.com.mx/", "https://www.animalpolitico.com/", "https://www.infobae.com/mexico/", "https://www.elfinanciero.com.mx/", "https://riodoce.mx/",
    "https://www.zetatijuana.com/", "https://www.mexiconewsdaily.com/", "https://www.borderlandbeat.com/",
  ],
  CO: [
    "https://www.eltiempo.com/", "https://www.elespectador.com/", "https://www.semana.com/", "https://www.elcolombiano.com/", "https://www.elpais.com.co/",
    "https://verdadabierta.com/", "https://www.lasillavacia.com/", "https://colombiareports.com/", "https://www.laopinion.com.co/",
  ],
  EC: [
    "https://www.primicias.ec/", "https://www.eluniverso.com/", "https://www.elcomercio.com/", "https://www.expreso.ec/", "https://www.extra.ec/",
    "https://www.ecuavisa.com/", "https://www.pichincha.com/",
  ],
  VE: [
    "https://efectococuyo.com/", "https://www.elnacional.com/", "https://talcualdigital.com/", "https://elpitazo.net/", "https://www.eluniversal.com/",
    "https://runrun.es/", "https://cronica.uno/", "https://www.2001online.com/",
  ],
  PH: [
    "https://www.inquirer.net/", "https://www.rappler.com/", "https://www.philstar.com/", "https://www.gmanetwork.com/news/", "https://news.abs-cbn.com/",
    "https://www.pna.gov.ph/", "https://www.mindanews.com/", "https://www.sunstar.com.ph/", "https://mb.com.ph/",
  ],
  PG: ["https://www.thenational.com.pg/", "https://postcourier.com.pg/", "https://www.rnz.co.nz/international/pacific-news", "https://www.looppng.com/", "https://www.emtv.com.pg/"],
  // ── Tier 2 ──
  BY: ["https://belsat.eu/en/", "https://zerkalo.io/", "https://www.belta.by/", "https://nashaniva.com/"],
  MD: ["https://www.ipn.md/en/", "https://newsmaker.md/", "https://www.moldpres.md/en/", "https://point.md/"],
  GE: ["https://civil.ge/", "https://agenda.ge/", "https://www.interpressnews.ge/en/", "https://oc-media.org/"],
  AM: ["https://armenpress.am/en/", "https://www.azatutyun.am/", "https://news.am/eng/", "https://civilnet.am/en/"],
  AZ: ["https://apa.az/en/", "https://report.az/en/", "https://www.turan.az/", "https://www.azernews.az/"],
  RS: ["https://www.b92.net/eng/", "https://n1info.rs/english/", "https://www.rts.rs/", "https://balkaninsight.com/"],
  XK: ["https://www.koha.net/", "https://prishtinainsight.com/", "https://kossev.info/"],
  BA: ["https://www.klix.ba/", "https://www.sarajevotimes.com/", "https://n1info.ba/"],
  MK: ["https://www.mia.mk/en/", "https://meta.mk/en/"],
  GR: ["https://www.ekathimerini.com/", "https://www.keeptalkinggreece.com/"],
  CY: ["https://cyprus-mail.com/", "https://in-cyprus.philenews.com/"],
  KZ: ["https://www.inform.kz/en", "https://tengrinews.kz/", "https://vlast.kz/", "https://www.zakon.kz/"],
  KG: ["https://24.kg/english/", "https://kaktus.media/", "https://kloop.kg/"],
  TJ: ["https://asiaplustj.info/en", "https://www.ozodi.org/"],
  UZ: ["https://www.gazeta.uz/en/", "https://kun.uz/en", "https://daryo.uz/en"],
  TM: ["https://www.turkmenistan.ru/", "https://rus.azathabar.com/"],
  NP: ["https://kathmandupost.com/", "https://myrepublica.nagariknetwork.com/", "https://www.onlinekhabar.com/english"],
  LK: ["https://www.dailymirror.lk/", "https://www.newsfirst.lk/", "https://www.adaderana.lk/"],
  TH: ["https://www.bangkokpost.com/", "https://www.nationthailand.com/", "https://www.thaipbsworld.com/", "https://www.benarnews.org/english/news/thai"],
  ID: ["https://www.kompas.com/", "https://www.thejakartapost.com/", "https://en.tempo.co/", "https://www.antaranews.com/", "https://www.detik.com/", "https://jubi.id/"],
  KH: ["https://www.khmertimeskh.com/", "https://cambojanews.com/", "https://www.phnompenhpost.com/"],
  CN: ["https://www.scmp.com/news/china", "https://www.globaltimes.cn/", "https://www.thepaper.cn/", "https://www.caixinglobal.com/"],
  KP: ["https://www.nknews.org/", "https://www.dailynk.com/english/"],
  TW: ["https://focustaiwan.tw/", "https://www.taipeitimes.com/"],
  BR: ["https://g1.globo.com/", "https://www.folha.uol.com.br/", "https://www.estadao.com.br/", "https://oglobo.globo.com/", "https://ponte.org/", "https://www.correiobraziliense.com.br/"],
  PE: ["https://elcomercio.pe/", "https://larepublica.pe/", "https://rpp.pe/", "https://www.infobae.com/peru/"],
  BO: ["https://www.eldeber.com.bo/", "https://www.paginasiete.bo/", "https://www.opinion.com.bo/", "https://www.lostiempos.com/"],
  GT: ["https://www.prensalibre.com/", "https://lahora.gt/", "https://www.soy502.com/", "https://www.plazapublica.com.gt/"],
  HN: ["https://www.laprensa.hn/", "https://www.elheraldo.hn/", "https://criterio.hn/", "https://www.latribuna.hn/"],
  SV: ["https://www.laprensagrafica.com/", "https://elfaro.net/", "https://www.elsalvador.com/", "https://diarioelsalvador.com/"],
  NI: ["https://www.laprensani.com/", "https://confidencial.digital/", "https://www.100noticias.com.ni/"],
  JM: ["https://jamaica-gleaner.com/", "https://www.jamaicaobserver.com/"],
  TT: ["https://www.guardian.co.tt/", "https://newsday.co.tt/"],
  CL: ["https://www.latercera.com/", "https://www.biobiochile.cl/", "https://www.emol.com/"],
  AR: ["https://www.clarin.com/", "https://www.lanacion.com.ar/", "https://www.pagina12.com.ar/", "https://www.infobae.com/"],
  CU: ["https://www.14ymedio.com/", "https://www.cibercuba.com/", "https://www.granma.cu/"],
  DO: ["https://listindiario.com/", "https://www.diariolibre.com/"],
  PY: ["https://www.abc.com.py/", "https://www.ultimahora.com/"],
  SB: ["https://www.solomonstarnews.com/", "https://www.sibconline.com.sb/"],
};

/** Regional and global monitors and wires that report across many countries (filed under WORLD). */
const MONITORS = [
  "https://insightcrime.org/", "https://www.crisisgroup.org/", "https://acleddata.com/", "https://reliefweb.int/", "https://www.rferl.org/",
  "https://www.rfa.org/english/", "https://www.benarnews.org/english/", "https://thediplomat.com/", "https://eurasianet.org/", "https://www.reuters.com/world/",
  "https://apnews.com/world-news", "https://www.france24.com/en/", "https://www.dw.com/en/", "https://www.bbc.com/news/world", "https://www.theguardian.com/world",
  "https://www.understandingwar.org/", "https://www.longwarjournal.org/", "https://www.hrw.org/", "https://www.amnesty.org/en/latest/",
];

export const GLOBAL_SOURCES: AfricaSource[] = [
  ...Object.entries(OUTLETS).flatMap(([country, urls]) => urls.map((url) => ({ url, country }))),
  ...MONITORS.map((url) => ({ url, country: "WORLD" })),
  // News searches for every country outside Africa and the Middle East, by tier (lib/globalCoverage.ts).
  ...globalTaxonomyStreams().map((s) => ({ url: s.url, country: s.country })),
  // The Asia-Pacific source mapping (data/asiaPacificSources.ts), added 21 Dec 2026. Last, so nothing above is renumbered.
  ...ASIA_PACIFIC_SOURCES,
];
