/**
 * Kenya's named actors and places for collection: the counties, constituencies, towns, estates, hotspots and roads
 * incidents are reported under, and the communities, clans, gangs, militias, armed groups, security units, parties
 * and bodies that act in them. Used by the collection keyword library (incidentKeywords.ts) for searching and for
 * the keyword page; names that are ordinary words are never used on their own to pick up a story.
 *
 * Gangs: the Interior Ministry's gazetted list of banned gangs, Interior CS Murkomen's 2025 list, the National Crime
 * Research Centre's 2025 survey of 309 gangs and the NCIC's 2025 report, as reported by Nation, K24, The Star,
 * Pulse and Kenyans.co.ke. Constituencies: the 290 of the 2013 boundaries, by county.
 */

/** The 47 counties. */
export const COUNTIES = [
  "Mombasa", "Kwale", "Kilifi", "Tana River", "Lamu", "Taita Taveta", "Garissa", "Wajir", "Mandera", "Marsabit", "Isiolo", "Meru", "Tharaka Nithi", "Embu",
  "Kitui", "Machakos", "Makueni", "Nyandarua", "Nyeri", "Kirinyaga", "Murang'a", "Kiambu", "Turkana", "West Pokot", "Samburu", "Trans Nzoia", "Uasin Gishu",
  "Elgeyo Marakwet", "Nandi", "Baringo", "Laikipia", "Nakuru", "Narok", "Kajiado", "Kericho", "Bomet", "Kakamega", "Vihiga", "Bungoma", "Busia", "Siaya",
  "Kisumu", "Homa Bay", "Migori", "Kisii", "Nyamira", "Nairobi",
];

/** The 290 constituencies (sub-counties follow them closely), by county. */
export const CONSTITUENCIES: Record<string, string[]> = {
  Mombasa: ["Changamwe", "Jomvu", "Kisauni", "Nyali", "Likoni", "Mvita"],
  Kwale: ["Msambweni", "Lunga Lunga", "Matuga", "Kinango"],
  Kilifi: ["Kilifi North", "Kilifi South", "Kaloleni", "Rabai", "Ganze", "Malindi", "Magarini"],
  "Tana River": ["Garsen", "Galole", "Bura"],
  Lamu: ["Lamu East", "Lamu West"],
  "Taita Taveta": ["Taveta", "Wundanyi", "Mwatate", "Voi"],
  Garissa: ["Garissa Township", "Balambala", "Lagdera", "Dadaab", "Fafi", "Ijara"],
  Wajir: ["Wajir North", "Wajir East", "Tarbaj", "Wajir West", "Eldas", "Wajir South"],
  Mandera: ["Mandera West", "Banissa", "Mandera North", "Mandera South", "Mandera East", "Lafey"],
  Marsabit: ["Moyale", "North Horr", "Saku", "Laisamis"],
  Isiolo: ["Isiolo North", "Isiolo South"],
  Meru: ["Igembe South", "Igembe Central", "Igembe North", "Tigania West", "Tigania East", "North Imenti", "Buuri", "Central Imenti", "South Imenti"],
  "Tharaka Nithi": ["Maara", "Chuka/Igambang'ombe", "Tharaka"],
  Embu: ["Manyatta", "Runyenjes", "Mbeere South", "Mbeere North"],
  Kitui: ["Mwingi North", "Mwingi West", "Mwingi Central", "Kitui West", "Kitui Rural", "Kitui Central", "Kitui East", "Kitui South"],
  Machakos: ["Masinga", "Yatta", "Kangundo", "Matungulu", "Kathiani", "Mavoko", "Machakos Town", "Mwala"],
  Makueni: ["Mbooni", "Kilome", "Kaiti", "Makueni", "Kibwezi West", "Kibwezi East"],
  Nyandarua: ["Kinangop", "Kipipiri", "Ol Kalou", "Ol Jorok", "Ndaragwa"],
  Nyeri: ["Tetu", "Kieni", "Mathira", "Othaya", "Mukurweini", "Nyeri Town"],
  Kirinyaga: ["Mwea", "Gichugu", "Ndia", "Kirinyaga Central"],
  "Murang'a": ["Kangema", "Mathioya", "Kiharu", "Kigumo", "Maragwa", "Kandara", "Gatanga"],
  Kiambu: ["Gatundu South", "Gatundu North", "Juja", "Thika Town", "Ruiru", "Githunguri", "Kiambu", "Kiambaa", "Kabete", "Kikuyu", "Limuru", "Lari"],
  Turkana: ["Turkana North", "Turkana West", "Turkana Central", "Loima", "Turkana South", "Turkana East"],
  "West Pokot": ["Kapenguria", "Sigor", "Kacheliba", "Pokot South"],
  Samburu: ["Samburu West", "Samburu North", "Samburu East"],
  "Trans Nzoia": ["Kwanza", "Endebess", "Saboti", "Kiminini", "Cherangany"],
  "Uasin Gishu": ["Soy", "Turbo", "Moiben", "Ainabkoi", "Kapseret", "Kesses"],
  "Elgeyo Marakwet": ["Marakwet East", "Marakwet West", "Keiyo North", "Keiyo South"],
  Nandi: ["Tinderet", "Aldai", "Nandi Hills", "Chesumei", "Emgwen", "Mosop"],
  Baringo: ["Tiaty", "Baringo North", "Baringo Central", "Baringo South", "Mogotio", "Eldama Ravine"],
  Laikipia: ["Laikipia West", "Laikipia East", "Laikipia North"],
  Nakuru: ["Molo", "Njoro", "Naivasha", "Gilgil", "Kuresoi South", "Kuresoi North", "Subukia", "Rongai", "Bahati", "Nakuru Town West", "Nakuru Town East"],
  Narok: ["Kilgoris", "Emurua Dikirr", "Narok North", "Narok East", "Narok South", "Narok West"],
  Kajiado: ["Kajiado North", "Kajiado Central", "Kajiado East", "Kajiado West", "Kajiado South"],
  Kericho: ["Kipkelion East", "Kipkelion West", "Ainamoi", "Bureti", "Belgut", "Sigowet/Soin"],
  Bomet: ["Sotik", "Chepalungu", "Bomet East", "Bomet Central", "Konoin"],
  Kakamega: ["Lugari", "Likuyani", "Malava", "Lurambi", "Navakholo", "Mumias West", "Mumias East", "Matungu", "Butere", "Khwisero", "Shinyalu", "Ikolomani"],
  Vihiga: ["Vihiga", "Sabatia", "Hamisi", "Luanda", "Emuhaya"],
  Bungoma: ["Mt Elgon", "Sirisia", "Kabuchai", "Bumula", "Kanduyi", "Webuye East", "Webuye West", "Kimilili", "Tongaren"],
  Busia: ["Teso North", "Teso South", "Nambale", "Matayos", "Butula", "Funyula", "Budalangi"],
  Siaya: ["Ugenya", "Ugunja", "Alego Usonga", "Gem", "Bondo", "Rarieda"],
  Kisumu: ["Kisumu East", "Kisumu West", "Kisumu Central", "Seme", "Nyando", "Muhoroni", "Nyakach"],
  "Homa Bay": ["Kasipul", "Kabondo Kasipul", "Karachuonyo", "Rangwe", "Homa Bay Town", "Ndhiwa", "Suba North", "Suba South"],
  Migori: ["Rongo", "Awendo", "Suna East", "Suna West", "Uriri", "Nyatike", "Kuria West", "Kuria East"],
  Kisii: ["Bonchari", "South Mugirango", "Bomachoge Borabu", "Bobasi", "Bomachoge Chache", "Nyaribari Masaba", "Nyaribari Chache", "Kitutu Chache North", "Kitutu Chache South"],
  Nyamira: ["Kitutu Masaba", "West Mugirango", "North Mugirango", "Borabu"],
  Nairobi: [
    "Westlands", "Dagoretti North", "Dagoretti South", "Lang'ata", "Kibra", "Roysambu", "Kasarani", "Ruaraka", "Embakasi South", "Embakasi North", "Embakasi Central",
    "Embakasi East", "Embakasi West", "Makadara", "Kamukunji", "Starehe", "Mathare",
  ],
};

/** Towns and trading centres incidents are reported from, beyond county and constituency names. */
export const TOWNS = [
  // Coast
  "Mtwapa", "Bamburi", "Shanzu", "Mariakani", "Mazeras", "Kwale town", "Ukunda", "Diani", "Shimoni", "Vanga", "Lunga Lunga", "Kinango", "Samburu (Kwale)", "Watamu",
  "Gede", "Mida", "Kilifi town", "Malindi town", "Mambrui", "Marafa", "Gongoni", "Kakuyuni", "Bamba", "Hola", "Garsen", "Bura", "Madogo", "Tarasaa", "Kipini", "Witu",
  "Mpeketoni", "Hindi", "Mokowe", "Faza", "Kiunga", "Basuba", "Kiwayu", "Pate", "Voi town", "Taveta town", "Mwatate", "Wundanyi", "Maungu", "Mackinnon Road",
  "Mtito Andei", "Kibwezi", "Emali", "Sultan Hamud", "Makindu",
  // North Eastern and Upper Eastern
  "Garissa town", "Dadaab", "Hagadera", "Ifo", "Dagahaley", "Liboi", "Modogashe", "Bura East", "Masalani", "Hulugho", "Bodhei", "Kotile", "Balambala", "Bangale",
  "Wajir town", "Habaswein", "Griftu", "Bute", "Tarbaj", "Eldas", "Diff", "Khorof Harar", "Buna", "Hadado", "Mandera town", "El Wak", "Rhamu", "Takaba", "Banissa",
  "Lafey", "Kotulo", "Arabia", "Fino", "Shimbir Fatuma", "Libehia", "Marsabit town", "Moyale town", "Sololo", "Turbi", "Laisamis", "Logologo", "Kargi", "North Horr",
  "Kalacha", "Illeret", "Loiyangalani", "Isiolo town", "Merti", "Garbatulla", "Kinna", "Oldonyiro", "Archer's Post", "Maua", "Mutuati", "Laare", "Kianjai",
  "Chuka", "Marimanti", "Gatunga", "Mwingi", "Tseikuru", "Kyuso", "Nguni", "Kitui town", "Mutomo", "Ikutha", "Kibwezi",
  // Rift Valley
  "Lodwar", "Kakuma", "Lokichogio", "Lokichar", "Lokori", "Kainuk", "Katilu", "Lorogon", "Kalokol", "Todonyang", "Kibish", "Lokitaung", "Nadapal", "Kapenguria",
  "Makutano", "Chepareria", "Kacheliba", "Alale", "Sigor", "Chesogon", "Ortum", "Marich", "Kanyarkwat", "Maralal", "Baragoi", "Wamba", "Archers Post", "Suguta Marmar",
  "Kisima", "Kabarnet", "Marigat", "Chemolingot", "Kapedo", "Nginyang", "Loruk", "Kollowa", "Tangulbei", "Mukutani", "Arabal", "Kampi ya Samaki", "Eldama Ravine",
  "Mogotio", "Iten", "Kapsowar", "Tot", "Chesoi", "Tunyo", "Chebiemit", "Kapcherop", "Eldoret town", "Burnt Forest", "Turbo", "Moi's Bridge", "Ziwa", "Kitale",
  "Endebess", "Kiminini", "Kapsabet", "Nandi Hills", "Mosoriot", "Kabiyet", "Nanyuki", "Rumuruti", "Nyahururu", "Doldol", "Ol Moran", "Kinamba", "Sosian", "Naivasha town",
  "Gilgil", "Mai Mahiu", "Njoro", "Molo", "Elburgon", "Subukia", "Salgaa", "Mau Narok", "Olenguruone", "Keringet", "Kericho town", "Londiani", "Kipkelion", "Litein",
  "Sotik", "Bomet town", "Narok town", "Kilgoris", "Lolgorian", "Ololulunga", "Nairegie Enkare", "Mai Mahiu", "Ngong", "Kitengela", "Isinya", "Kajiado town", "Namanga",
  "Loitokitok", "Ongata Rongai", "Kiserian",
  // Central and Eastern
  "Thika", "Ruiru", "Juja", "Githurai", "Kahawa", "Limuru", "Kikuyu", "Karuri", "Banana", "Gatundu", "Githunguri", "Kiambu town", "Murang'a town", "Kenol", "Kabati",
  "Maragua", "Kangema", "Sagana", "Kerugoya", "Kutus", "Wang'uru", "Kagio", "Nyeri town", "Karatina", "Othaya", "Mukurwe-ini", "Naro Moru", "Ol Kalou", "Engineer",
  "Njabini", "Embu town", "Runyenjes", "Siakago", "Kiritiri", "Ishiara", "Meru town", "Nkubu", "Timau", "Machakos town", "Athi River", "Mlolongo", "Syokimau",
  "Tala", "Kangundo", "Matuu", "Masii", "Wote", "Makindu", "Kathonzweni",
  // Western and Nyanza
  "Kakamega town", "Mumias", "Malava", "Butere", "Shinyalu", "Lugari", "Mbale", "Luanda", "Majengo (Vihiga)", "Bungoma town", "Webuye", "Kimilili", "Chwele",
  "Kapsokwony", "Cheptais", "Busia town", "Malaba", "Port Victoria", "Nambale", "Siaya town", "Bondo", "Usenge", "Ugunja", "Yala", "Kisumu city", "Ahero",
  "Muhoroni", "Kombewa", "Maseno", "Katito", "Sondu", "Homa Bay town", "Mbita", "Kendu Bay", "Oyugis", "Ndhiwa", "Migori town", "Awendo", "Rongo", "Isebania",
  "Kehancha", "Macalder", "Kisii town", "Keroka", "Ogembo", "Nyamache", "Suneka", "Nyamira town", "Ekerenyo", "Kebirigo",
];

/** Estates and neighbourhoods of the cities, where most urban crime and protest is reported. */
export const ESTATES = [
  // Nairobi
  "Kibera", "Mathare", "Dandora", "Kayole", "Eastleigh", "Githurai", "Kasarani", "Huruma", "Korogocho", "Mukuru", "Mukuru kwa Njenga", "Mukuru kwa Reuben", "Kawangware",
  "Kangemi", "Pipeline", "Embakasi", "Umoja", "Kariobangi", "Baba Dogo", "Lucky Summer", "Mwiki", "Zimmerman", "Kahawa West", "Kahawa Wendani", "Roysambu", "Githurai 44",
  "Githurai 45", "Kamulu", "Joska", "Ruai", "Njiru", "Saika", "Komarock", "Mowlem", "Tassia", "Fedha", "Utawala", "Mihango", "Soweto", "Kware", "Imara Daima",
  "Mlolongo", "South B", "South C", "Industrial Area", "Lunga Lunga", "Viwandani", "Majengo", "Gikomba", "Muthurwa", "Kariokor", "Ngara", "Pangani", "Kileleshwa",
  "Kilimani", "Lavington", "Westlands", "Parklands", "Highridge", "Runda", "Muthaiga", "Gigiri", "Karen", "Lang'ata", "Rongai", "Kitengela", "Ngong Road", "Riruta",
  "Waithaka", "Uthiru", "Kabiria", "Satellite", "Kikuyu", "Kinoo", "Wangige", "Kasarani", "Clay City", "Mathare North", "Kiamaiko", "Shauri Moyo", "Makongeni",
  "Kaloleni", "Bahati", "Jericho", "Buruburu", "Donholm", "Savannah", "Harambee", "Hamza", "Mbotela", "Maringo", "Ofafa", "Jogoo Road", "Kibera Laini Saba",
  "Gatwekera", "Makina", "Kianda", "Silanga", "Mashimoni", "Kisumu Ndogo", "Toi market", "Kenyatta Market", "Githurai market", "Kasarani Mwiki", "Kayole Junction",
  "Kayole Soweto", "Kariobangi North", "Kariobangi South", "Dandora Phase 4", "Dandora Phase 2", "Huruma Ngei", "Mabatini", "Mlango Kubwa", "Kosovo", "Mathare 4A",
  "Mathare Valley", "Kiambiu", "Kitui Village",
  // Mombasa and the coast
  "Kisauni", "Likoni", "Changamwe", "Bamburi", "Mtopanga", "Mishomoroni", "Shanzu", "Mtwapa", "Bombolulu", "Kongowea", "Nyali", "Mkomani", "Old Town", "Majengo (Mombasa)",
  "Tudor", "Magongo", "Mikindani", "Jomvu", "Miritini", "Bangladesh", "Chaani", "Port Reitz", "Kipevu", "Shika Adabu", "Mtongwe", "Ujamaa", "Timbwani", "Junda",
  "Mlaleo", "Barsheba", "Bakarani", "Kiembeni", "Mwakirunge", "Mkupe", "Frere Town", "Ziwa la Ng'ombe",
  // Kisumu, Nakuru, Eldoret and others
  "Manyatta", "Nyalenda", "Obunga", "Kondele", "Nyamasaria", "Mamboleo", "Migosi", "Bandani", "Otonglo", "Kibos", "Kaptembwo", "London estate", "Rhonda", "Bondeni",
  "Kivumbini", "Lakeview", "Free Area", "Kiti", "Mwariki", "Lanet", "Barut", "Langas", "Huruma (Eldoret)", "Kamukunji (Eldoret)", "Munyaka", "Pioneer", "Kapsoya",
  "Maili Nne", "Majengo (Thika)", "Makongeni (Thika)", "Kiganjo (Thika)", "Gatuanyaga",
];

/** Hotspots: borders, forests, valleys, corridors and camps that recur in security reporting. */
export const HOTSPOTS = [
  "Boni Forest", "Boni-Dodori", "Dodori", "Kerio Valley", "Suguta Valley", "Kolowa", "Silale", "Nadome", "Turkwel belt", "Turkwel dam", "Kainuk", "Lomelo", "Napeitom",
  "Kapedo", "Chemolingot", "Kirimon", "Mukogodo forest", "Ol Moran", "Laikipia ranches", "Mt Elgon forest", "Chepyuk", "Kopsiro", "Mau Forest", "Kinale forest",
  "Karura forest", "Ngong forest", "Aberdare forest", "Mt Kenya forest", "Shakahola forest", "Chakama", "Tana Delta", "Tana River delta", "Ilemi Triangle",
  "Elemi Triangle", "Todonyang", "Kibish", "Nadapal", "Lokiriama", "Moyale border", "Sololo", "Forole", "Dukana", "Bute", "Mandera triangle", "Kenya-Somalia border",
  "Kenya-Ethiopia border", "Kenya-Uganda border", "Kenya-South Sudan border", "Kenya-Tanzania border", "Kolbiyow", "Hulugho", "Liboi", "Amuma", "Galmagalla",
  "Dadaab camps", "Kakuma camp", "Kalobeyei", "Mandera-Elwak road", "Lamu-Garissa road", "Garissa-Modogashe road", "Isiolo-Moyale road", "Lodwar-Kitale road",
  "Marich Pass", "Kainuk-Lodwar road", "Kerio Valley road", "Nairobi-Mombasa highway", "Nairobi-Nakuru highway", "Thika superhighway", "Northern bypass",
  "Southern bypass", "Eastern bypass", "Nairobi expressway", "Mombasa road", "Waiyaki Way", "Jogoo Road", "Outering Road", "Kangundo Road", "Ngong Road",
  "Likoni ferry", "Kilindini port", "Manda Bay", "Camp Simba", "Lake Turkana", "Lake Victoria islands", "Migingo island", "Ang'ata Barikoi", "Transmara-Kisii border",
  "Kuria-Transmara border", "Nyakach-Kericho border", "Sondu", "Muhoroni-Kipkelion border", "Kisumu-Nandi border", "Kisumu-Kericho border", "Kakamega-Nandi border",
  "Vihiga-Nandi border", "Baringo-Elgeyo Marakwet border", "Turkana-West Pokot border", "Turkana-Samburu border", "Isiolo-Meru border", "Isiolo-Garissa border",
  "Wajir-Mandera border", "Marsabit-Isiolo border", "Tana River-Lamu border", "Laikipia-Baringo border",
];

/** Communities (ethnic groups and sub-groups) named as actors or victims in intercommunal reporting. */
export const COMMUNITIES = [
  "Kikuyu", "Luhya", "Kalenjin", "Luo", "Kamba", "Kisii", "Abagusii", "Meru", "Mijikenda", "Maasai", "Turkana", "Somali", "Embu", "Taita", "Kuria", "Teso", "Iteso",
  "Samburu", "Pokot", "Borana", "Gabra", "Rendille", "Orma", "Pokomo", "Burji", "Sakuye", "Waata", "Dasenach", "Daasanach", "Merille", "El Molo", "Tharaka", "Mbeere",
  "Kipsigis", "Nandi", "Keiyo", "Marakwet", "Tugen", "Sabaot", "Terik", "Ogiek", "Sengwer", "Endorois", "Ilchamus", "Njemps", "Bukusu", "Maragoli", "Tachoni",
  "Isukha", "Idakho", "Kabras", "Tiriki", "Banyore", "Wanga", "Marachi", "Samia", "Bunyala", "Khayo", "Nyala", "Kisa", "Batsotso", "Giriama", "Digo", "Duruma",
  "Rabai", "Chonyi", "Kauma", "Jibana", "Ribe", "Kambe", "Swahili", "Bajuni", "Aweer", "Boni", "Sanye", "Munyoyaya", "Wardei", "Taveta", "Ameru", "Igembe", "Tigania",
  "Imenti", "Chuka", "Muthambi", "Mwimbi", "Kenyan Somali", "Nubian", "Makonde", "Toposa", "Nyangatom", "Karamojong", "Dodoth", "Matheniko", "Jie", "Didinga",
  "Dassanech", "Hamar", "Arbore", "Konso", "Garre", "Degodia", "Ajuran", "Murulle", "Ogaden", "Abdwak", "Aulihan", "Abudwaq", "Muhammad Zubeir", "Leysan", "Sheikhal",
  "Corner tribes", "Hawiye", "Marehan", "Gurreh",
];

/** Gangs: the Interior Ministry's gazetted list, the 2025 lists, and the NCRC and NCIC 2025 reports. */
export const GANGS = [
  // Interior Ministry gazette list of banned gangs
  "42 Brothers", "Gaza Boys", "Acrobatic", "Akapulo", "Akili za Usiku", "American Marines", "Bad Men", "Baragoi Boys", "Beasts", "Black Latino", "Bongo Rongo", "Boston Boys",
  "Bulanda Boys", "Chapa Ilale", "Chifu Kali", "Chimoi Highway Gang", "China Squad", "Chini ya Mnazi", "Chunga Chunga", "Colombo", "Confirm Group", "Cool Base",
  "Corner Stars", "Culture Boys", "Egypt Boys", "Eleven Crazy", "Mji Mkubwa", "Elite", "Eminants of Mungiki", "Five Fingers", "G15", "Gaza", "Magufuli Gogo Team",
  "Marachi Republican Council", "Masaa Soo", "Masenari", "Matakwei", "Mawaiyo", "Mayakuza", "Mbele Yao Gang", "Memory Gang", "Mkuki", "Mossad", "Ngundu River Boys",
  "Nzoia Railway Gang", "Quick Response Group", "Rambo Kanambo", "Rangers FC", "Rounder Seniors", "Sanfit", "Sarogeza", "Seven Lions", "Sikujui", "Sixty Four",
  "Smart", "Smarter", "Spanish Boys", "Super Power", "SWAT", "Taliban Boys", "Tek Mateko", "Temeke", "Tiacha Group", "Gaza Strip", "Jikoni Boys", "Jimba Lords",
  "Kabaridi", "KaduAsili Networks", "Kaganalau", "Karanja Road Usalama Youth Group", "Kasumburu Cool Base", "Kawangware Boys", "Kenda Kenda", "Kisoda Crew",
  "Lipa Kwanza", "Timboni Mateja", "Vietnam", "Vijana wa Labour", "Vijiweni Boys", "Wajukuu wa Bibi", "Wakali Kwanza", "Wakali Pili", "Wakali Wao", "Wasasi",
  "Watalia", "Watoto wa Kambete", "Ya Moto", "Young Killers", "Young Mulas", "Young Turks",
  // Interior CS Murkomen's 2025 list
  "Team Kazo", "Jeshi la Ala", "Taliban", "J10", "Team Mashamba", "Tia Nazi", "Wajukuu wa Nyanya", "Panga Boyz", "Gaza Gang", "Lemy Gang", "Mungiki", "Koita", "Mauki",
  "Mwa TZ", "Wafaransa", "Mbogi", "SWAT Gang", "Sungusungu", "Chinkororo", "Amachuma", "Angola Msumbiji", "40 Brothers", "Ebusakami", "Spartan", "Bulunda Boyz",
  "Lomayan", "17 Brothers", "Mbogi Mawe", "Team Russia",
  // NCRC 2025 survey and the regional lists reported with it
  "Watizedi", "Kamiti", "Confirm", "Barsuliek", "Cheptiret Boys", "Zero Block", "1 Blood", "Triple G", "DNA", "Answi", "Chafua", "Exodus", "Isilando", "Mbogi Mfalme Maziwa",
  "Mbogi ya Andu", "Transformers", "Wagwana", "Usiku Sacco", "Kata Hema", "Organised", "Panga Boys", "Izraimo", "Empire", "Military Gang", "Kitimboni", "Zoza Nation",
  "Chaka to Chaka", "Maandani BC", "B13", "Mawoza", "Wachokozi", "Woza", "Zakaya", "Bugati", "Team Kiroro", "Team Nati Dread", "Team Wakali", "Team Langa", "Team Kazoo",
  "Mujahedeen", "Matopeni Mafia", "Jeshi ya Allah", "Mbogi Genje", "Brixton Silent", "Colombia Candy", "Tokyo Mafia", "Team Mbogi", "Border Defence Force", "Bogi Mawe",
  "Jobless Gang", "Fimbo Movement", "Jeshi Jinga", "Jobless Boys", "Mapangale", "47 Brothers", "Darfur", "Ofunyu Jerusalem", "Dimboa", "Katalang", "G-Unit",
  "Jeshi ya Rasia", "Nkomori", "Kamagira", "Chafu Squad", "Squad Chafu", "Gang Chafu", "Gaza Family", "11 Brothers",
  // Others named by the President and in reporting, 2023–2025
  "T9", "Trouble Monkey Brothers", "Team Somba", "Kaburi Moja", "Superpower", "Superpower Boys", "Siafu", "Eastlando", "Msafi Kwanza", "Wa TZ",
  "Lemi Gang", "Kamjesh", "Jeshi la Mzee", "Baghdad Boys",
];

/** Militias, armed groups and movements, Kenyan and cross-border, past and present. */
export const ARMED_GROUPS = [
  "al-Shabaab", "Harakat al-Shabaab al-Mujahideen", "Jaysh Ayman", "Amniyat", "al-Hijra", "Muslim Youth Centre", "Ansar Muslim Youth Centre", "Islamic State Somalia",
  "ISIS-Somalia", "Islamic State Somalia Province", "Jabha East Africa", "al-Qaeda", "Mombasa Republican Council", "MRC", "Sabaot Land Defence Force", "SLDF",
  "Mungiki", "Chinkororo", "Sungusungu", "Taliban", "Kamjesh", "Jeshi la Mzee", "Marachi Republican Council", "Border Defence Force", "Oromo Liberation Army",
  "Oromo Liberation Front", "OLF-Shane", "ONLF", "Liyu Police", "Jubaland forces", "Darawiish", "Ras Kamboni", "Somali National Army", "Toposa militia",
  "Nyangatom militia", "Dassanech raiders", "Merille raiders", "Turkana raiders", "Pokot raiders", "Samburu morans", "Borana militia", "Gabra militia", "Orma militia",
  "Pokomo militia", "Kuria warriors", "Kipsigis warriors", "Maasai morans", "Degodia militia", "Garre militia", "clan militia",
];

/** Political parties, coalitions and movements (for political violence). */
export const PARTIES = [
  "UDA", "United Democratic Alliance", "ODM", "Orange Democratic Movement", "Jubilee", "Jubilee Party", "Wiper", "Wiper Democratic Movement", "ANC", "Amani National Congress",
  "Ford Kenya", "FORD-Kenya", "KANU", "DAP-K", "Democratic Action Party", "DCP", "Democracy for Citizens Party", "PAA", "Pamoja African Alliance", "Maendeleo Chap Chap",
  "UDM", "United Democratic Movement", "Narc", "Narc-Kenya", "Chama Cha Mashinani", "CCM", "The Service Party", "TSP", "Safina", "Roots Party", "Usawa Kwa Wote",
  "Kenya Union Party", "KUP", "PNU", "Ford Asili", "Shirikisho", "UPIA", "Tujibebe", "Grand Dream Development Party", "Kenya Kwanza", "Azimio", "Azimio la Umoja",
  "United Opposition", "Linda Mwananchi", "Linda Katiba", "Okoa Uchumi", "Gen Z movement",
];

/** State bodies and offices that act in, or report on, incidents. */
export const BODIES = [
  "National Police Service", "Kenya Police Service", "Administration Police Service", "Directorate of Criminal Investigations", "National Intelligence Service",
  "Kenya Defence Forces", "Kenya Wildlife Service", "Kenya Forest Service", "Kenya Coast Guard Service", "Kenya Prisons Service", "National Youth Service",
  "Ministry of Interior", "Interior Ministry", "National Government Administration Officers", "Independent Policing Oversight Authority", "IPOA",
  "Kenya National Commission on Human Rights", "KNCHR", "National Cohesion and Integration Commission", "NCIC", "Independent Electoral and Boundaries Commission",
  "IEBC", "Office of the Director of Public Prosecutions", "ODPP", "Judiciary", "National Crime Research Centre", "NCRC", "NACADA", "Kenya Red Cross", "KRCS",
  "National Disaster Management Unit", "NDMA", "National Drought Management Authority", "Kenya Meteorological Department", "Ethics and Anti-Corruption Commission",
  "EACC", "Assets Recovery Agency", "Kenya Revenue Authority", "KRA", "Kenya Ports Authority", "KPA", "KeNHA", "Missing Voices", "Amnesty International Kenya",
  "Haki Africa", "Muhuri", "KHRC", "Kenya Human Rights Commission", "Law Society of Kenya", "LSK", "IMLU", "Independent Medico-Legal Unit", "Mathare Social Justice Centre",
];

/** Every Kenyan place name in these lists, once each. */
export function kenyaPlaceNames(): string[] {
  return [...new Set([...COUNTIES, ...Object.values(CONSTITUENCIES).flat(), ...TOWNS, ...ESTATES, ...HOTSPOTS].map((p) => p.trim()))];
}

/** Places worth a standing news search of their own: counties, then hotspots and the towns that recur most in security
 *  reporting (searches cost requests, so not every estate and trading centre). */
export function kenyaSearchPlaces(): string[] {
  const priority = [
    "Mandera", "El Wak", "Lafey", "Rhamu", "Takaba", "Banissa", "Wajir", "Bute", "Tarbaj", "Garissa", "Dadaab", "Liboi", "Hulugho", "Ijara", "Fafi", "Lamu", "Mpeketoni",
    "Witu", "Kiunga", "Basuba", "Boni Forest", "Tana River", "Garsen", "Hola", "Bura", "Marsabit", "Moyale", "Sololo", "North Horr", "Isiolo", "Merti", "Garbatulla",
    "Kerio Valley", "Tiaty", "Chemolingot", "Kapedo", "Baringo", "Elgeyo Marakwet", "Marakwet East", "West Pokot", "Kacheliba", "Sigor", "Turkana", "Lodwar", "Kakuma",
    "Lokichogio", "Todonyang", "Kibish", "Turkwel", "Samburu", "Baragoi", "Maralal", "Laikipia", "Rumuruti", "Ol Moran", "Mukogodo", "Kisauni", "Likoni", "Mtwapa",
    "Kilifi", "Malindi", "Shakahola", "Kwale", "Ukunda", "Kayole", "Dandora", "Mathare", "Kibera", "Eastleigh", "Githurai", "Kasarani", "Huruma", "Korogocho", "Mukuru",
    "Kawangware", "Kangemi", "Embakasi", "Thika", "Ruiru", "Kiambu", "Nakuru", "Molo", "Naivasha", "Eldoret", "Kitale", "Kisumu", "Kondele", "Ahero", "Muhoroni",
    "Homa Bay", "Migori", "Kuria", "Kehancha", "Isebania", "Kisii", "Nyamira", "Transmara", "Kilgoris", "Narok", "Kericho", "Bomet", "Kakamega", "Bungoma",
    "Mt Elgon", "Busia", "Malaba", "Siaya", "Meru", "Maua", "Igembe", "Tigania", "Embu", "Mbeere", "Kitui", "Mwingi", "Machakos", "Makueni", "Kajiado", "Kitengela",
    "Ngong", "Murang'a", "Nyeri", "Kirinyaga", "Nyandarua", "Ol Kalou", "Nandi", "Uasin Gishu", "Trans Nzoia", "Vihiga", "Taita Taveta", "Voi", "Taveta",
  ];
  return [...new Set([...priority, ...COUNTIES])];
}

/** Gang names distinctive enough to pick up a story on their own; the rest only as "<name> gang". */
export const DISTINCTIVE_GANGS = [
  "Mungiki", "Chinkororo", "Sungusungu", "Kabaridi", "Wakali Kwanza", "Wakali Wao", "Wakali Pili", "42 Brothers", "40 Brothers", "47 Brothers", "17 Brothers",
  "11 Brothers", "Gaza Gang", "Gaza Boys", "Gaza Family", "Panga Boys", "Panga Boyz", "Squad Chafu", "Chafu Squad", "Gang Chafu", "Confirm Group", "Team Kazoo",
  "Team Kazo", "Team Mashamba", "Tia Nazi", "Wajukuu wa Nyanya", "Wajukuu wa Bibi", "Jeshi la Ala", "Jeshi ya Allah", "Mbogi Genje", "Mbogi Mawe", "Bulunda Boyz",
  "Bulanda Boys", "Angola Msumbiji", "Ebusakami", "Amachuma", "Matopeni Mafia", "Usiku Sacco", "Brixton Silent", "Colombia Candy", "Tokyo Mafia", "Ofunyu Jerusalem",
  "Kitimboni", "Zoza Nation", "Chaka to Chaka", "Maandani BC", "Trouble Monkey Brothers", "Kaburi Moja", "Team Somba", "Superpower Boys", "Marachi Republican Council",
  "Mji Mkubwa", "Eminants of Mungiki", "Chimoi Highway Gang", "Nzoia Railway Gang", "Ngundu River Boys", "Karanja Road Usalama Youth Group", "Kasumburu Cool Base",
  "KaduAsili Networks", "Timboni Mateja", "Watoto wa Kambete", "Vijana wa Labour", "Jeshi ya Rasia", "Kamjesh", "Jeshi la Mzee", "Baghdad Boys", "Mbogi Mfalme Maziwa",
  "Mbogi ya Andu", "Cheptiret Boys", "Team Nati Dread", "Akili za Usiku", "Magufuli Gogo Team", "Rambo Kanambo",
];
