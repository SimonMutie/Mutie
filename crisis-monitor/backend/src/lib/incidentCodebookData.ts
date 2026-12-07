/**
 * The Afrilens incident codebook (Sector → Operation → Tactic, actor register, targets, field values, rules).
 * GENERATED from the Afrilens Incident Coding Taxonomy workbook – edit the workbook and regenerate, do not edit by hand.
 * Read through lib/incidentCodebook.ts.
 */
import type { CodebookData } from "./incidentCodebook";

export const INCIDENT_CODEBOOK: CodebookData = {
 "version": "1.1",
 "date": "2026-12-03",
 "sectors": [
  {
   "code": "AOG",
   "name": "Non-State Armed Group (NSAG)",
   "definition": "Organised non-state armed groups pursuing political, ideological, separatist or territorial aims: jihadist groups, insurgents, rebels and armed opposition. Absorbs the old 'Terrorism' sector."
  },
  {
   "code": "SF",
   "name": "Security Forces",
   "definition": "State military, police, intelligence and regional forces; multinational and foreign forces; PMCs; and pro-government militias acting as state auxiliaries. Includes abuses committed by SF on duty."
  },
  {
   "code": "CRM",
   "name": "Criminal",
   "definition": "Violence or illicit activity for personal or economic gain with no political aim: robbery, homicide, kidnap for ransom, banditry gangs, cults, trafficking, piracy."
  },
  {
   "code": "COM",
   "name": "Communal / Tribal",
   "definition": "Violence between identity-based communities (ethnic group, clan, sub-clan, age-set, livelihood group): cattle raiding, revenge attacks, land and resource clashes, plus peace and reconciliation events."
  },
  {
   "code": "POL",
   "name": "Political & Civil Unrest",
   "definition": "Protest, political violence, state repression of political activity, and significant political developments that change the operating environment."
  },
  {
   "code": "ACC",
   "name": "Accidents & Man-made Hazards",
   "definition": "Unintentional incidents: road, air, water and rail accidents, fires, explosions, explosive remnants of war, structural collapse."
  },
  {
   "code": "NAT",
   "name": "Natural Hazards",
   "definition": "Hydrological, meteorological, geophysical, climatological and biological (non-human) hazards."
  },
  {
   "code": "HLT",
   "name": "Health",
   "definition": "Human disease outbreaks, public-health measures and food/nutrition crises."
  }
 ],
 "operations": [
  {
   "code": "AOG-01",
   "sector": "AOG",
   "name": "Direct Fire",
   "definition": "Fire or strikes delivered straight at a target – from ground weapons, manned aircraft or drones – with no attempt to seize or overrun the location (shootings, harassing fire, sniping, airstrikes, drone strikes).",
   "tactics": [
    {
     "code": "AOG-01-01",
     "name": "Small arms fire",
     "definition": "Rifles, pistols, light machine guns (AK-pattern, PKM).",
     "keywords": [
      "gunmen",
      "shot",
      "opened fire",
      "gunfire",
      "shooting",
      "AK-47",
      "rifle",
      "fired on",
      "exchange of fire"
     ]
    },
    {
     "code": "AOG-01-02",
     "name": "Heavy machine gun / technical",
     "definition": "Vehicle-mounted or crew-served weapons (DShK, ZU-23).",
     "keywords": [
      "technical",
      "DShK",
      "heavy machine gun",
      "mounted gun",
      "ZU-23",
      "anti-aircraft gun used on ground"
     ]
    },
    {
     "code": "AOG-01-03",
     "name": "RPG / recoilless rifle",
     "definition": "Shoulder-fired or recoilless anti-armour weapons used as direct fire.",
     "keywords": [
      "RPG",
      "rocket-propelled grenade",
      "B-10",
      "recoilless",
      "SPG-9"
     ]
    },
    {
     "code": "AOG-01-04",
     "name": "Hand grenade",
     "definition": "Thrown grenade. A grenade rigged as a booby trap is coded IED.",
     "keywords": [
      "grenade",
      "hand grenade",
      "lobbed grenade",
      "grenade attack"
     ]
    },
    {
     "code": "AOG-01-05",
     "name": "Sniper fire",
     "definition": "Aimed long-range fire by a single shooter.",
     "keywords": [
      "sniper",
      "sniped",
      "marksman"
     ]
    },
    {
     "code": "AOG-01-06",
     "name": "Hit-and-run / harassing fire",
     "definition": "Brief fire on a base, town or convoy followed by withdrawal.",
     "keywords": [
      "harassing fire",
      "hit-and-run",
      "fired at base then fled",
      "brief attack"
     ]
    },
    {
     "code": "AOG-01-07",
     "name": "Unexplained gunfire",
     "definition": "Gunfire reported with no identified target or outcome. Use low attribution confidence.",
     "keywords": [
      "gunshots heard",
      "sporadic gunfire",
      "unknown gunfire"
     ]
    },
    {
     "code": "AOG-01-08",
     "name": "Airstrike",
     "definition": "Strike by a manned aircraft operated by a non-state armed group (rare; e.g. captured or supplied aircraft).",
     "keywords": [
      "airstrike",
      "air strike",
      "aerial bombardment",
      "warplane",
      "jet",
      "bombing raid"
     ]
    },
    {
     "code": "AOG-01-09",
     "name": "Drone strike – dropped munition",
     "definition": "Drone releases grenades, mortar bombs or other munitions onto a target.",
     "keywords": [
      "drone dropped",
      "drone-dropped bomb",
      "quadcopter",
      "drone grenade",
      "munition dropped from drone"
     ]
    },
    {
     "code": "AOG-01-10",
     "name": "Drone strike – one-way attack",
     "definition": "Loitering, FPV or 'kamikaze' drone that detonates on impact.",
     "keywords": [
      "suicide drone",
      "kamikaze drone",
      "one-way attack drone",
      "Shahed",
      "FPV",
      "loitering munition",
      "explosive drone"
     ]
    },
    {
     "code": "AOG-01-11",
     "name": "Anti-aircraft fire / MANPADS",
     "definition": "Fire at aircraft or drones with AA guns or missiles, incl. aircraft shot down.",
     "keywords": [
      "shot down",
      "downed aircraft",
      "downed drone",
      "MANPADS",
      "surface-to-air",
      "anti-aircraft fire"
     ]
    }
   ]
  },
  {
   "code": "AOG-02",
   "sector": "AOG",
   "name": "Armed Attack",
   "definition": "Deliberate ground assault to overrun, raid, seize or massacre at a location. Use when attackers move onto the target, not just fire at it.",
   "tactics": [
    {
     "code": "AOG-02-01",
     "name": "Assault on military base / FOB",
     "definition": "Ground assault on a military base, FOB or garrison.",
     "keywords": [
      "attacked base",
      "overran base",
      "assault on military camp",
      "FOB attack",
      "stormed barracks"
     ]
    },
    {
     "code": "AOG-02-02",
     "name": "Attack on police post / checkpoint",
     "definition": "Assault on a police station, post or SF checkpoint.",
     "keywords": [
      "attacked police station",
      "checkpoint attack",
      "police post stormed"
     ]
    },
    {
     "code": "AOG-02-03",
     "name": "Raid on village / town",
     "definition": "Armed incursion into a settlement (killings, looting, burning).",
     "keywords": [
      "raided village",
      "attacked village",
      "stormed town",
      "incursion"
     ]
    },
    {
     "code": "AOG-02-04",
     "name": "Mass-casualty attack on civilians",
     "definition": "Attack designed to kill many civilians at one place (massacre).",
     "keywords": [
      "massacre",
      "dozens killed",
      "mass killing",
      "slaughtered villagers"
     ]
    },
    {
     "code": "AOG-02-05",
     "name": "Attack on hotel / public venue (siege)",
     "definition": "Gunmen storm and hold a hotel, restaurant, market or venue.",
     "keywords": [
      "hotel siege",
      "stormed hotel",
      "restaurant attack",
      "gunmen held hotel"
     ]
    },
    {
     "code": "AOG-02-06",
     "name": "Attack on prison / jailbreak",
     "definition": "Assault on a detention facility to free inmates.",
     "keywords": [
      "jailbreak",
      "prison attack",
      "freed inmates"
     ]
    },
    {
     "code": "AOG-02-07",
     "name": "Attack on government facility",
     "definition": "Assault on a government office, district HQ or official residence.",
     "keywords": [
      "attacked government office",
      "district headquarters attacked",
      "governor's office"
     ]
    },
    {
     "code": "AOG-02-08",
     "name": "Attack on religious site",
     "definition": "Assault on a church, mosque or worshippers.",
     "keywords": [
      "church attack",
      "mosque attack",
      "worshippers killed"
     ]
    },
    {
     "code": "AOG-02-09",
     "name": "Attack on school / education facility",
     "definition": "Assault on a school, madrassa or university.",
     "keywords": [
      "school attack",
      "madrassa attacked",
      "university attack"
     ]
    },
    {
     "code": "AOG-02-10",
     "name": "Attack on critical infrastructure",
     "definition": "Assault on telecom masts, power, water, bridges, airports.",
     "keywords": [
      "telecom mast",
      "power station",
      "water facility",
      "bridge destroyed",
      "airport attacked"
     ]
    },
    {
     "code": "AOG-02-11",
     "name": "Attack on economic / mining site",
     "definition": "Assault on a mine, plantation, factory or extractive site.",
     "keywords": [
      "mine attacked",
      "mining site",
      "plantation",
      "factory attacked"
     ]
    },
    {
     "code": "AOG-02-12",
     "name": "Attack on humanitarian convoy / facility",
     "definition": "Assault on aid convoy, compound, warehouse or health facility.",
     "keywords": [
      "aid convoy attacked",
      "NGO compound attacked",
      "humanitarian warehouse"
     ]
    },
    {
     "code": "AOG-02-13",
     "name": "Ground assault – target unspecified",
     "definition": "Use only when the source gives no target type (common in legacy data).",
     "keywords": [
      "armed attack",
      "militants attacked"
     ]
    }
   ]
  },
  {
   "code": "AOG-03",
   "sector": "AOG",
   "name": "Ambush",
   "definition": "Surprise attack from concealed positions on a moving target (convoy, patrol, vehicle, travellers).",
   "tactics": [
    {
     "code": "AOG-03-01",
     "name": "Small-arms ambush",
     "definition": "Ambush initiated and fought with small arms / RPG.",
     "keywords": [
      "ambush",
      "ambushed convoy",
      "ambushed patrol"
     ]
    },
    {
     "code": "AOG-03-02",
     "name": "IED-initiated ambush",
     "definition": "IED strike followed by small-arms fire on the same target.",
     "keywords": [
      "IED then gunfire",
      "roadside bomb followed by ambush"
     ]
    },
    {
     "code": "AOG-03-03",
     "name": "Complex ambush",
     "definition": "Multi-weapon ambush (IED + RPG + small arms + IDF) by a large force.",
     "keywords": [
      "complex ambush",
      "coordinated ambush",
      "IED, RPG and gunfire"
     ]
    },
    {
     "code": "AOG-03-04",
     "name": "Fake checkpoint / roadblock ambush",
     "definition": "Vehicles stopped at an illegal checkpoint and then attacked.",
     "keywords": [
      "fake checkpoint",
      "illegal roadblock",
      "stopped vehicles and shot"
     ]
    }
   ]
  },
  {
   "code": "AOG-04",
   "sector": "AOG",
   "name": "Indirect Fire",
   "definition": "Fire at a target out of the firer's line of sight.",
   "tactics": [
    {
     "code": "AOG-04-01",
     "name": "Mortar",
     "definition": "Mortar rounds on a base, airport, town or compound.",
     "keywords": [
      "mortar",
      "mortar shells",
      "mortar rounds",
      "mortars landed"
     ]
    },
    {
     "code": "AOG-04-02",
     "name": "Rocket",
     "definition": "Unguided rockets (107mm, Grad).",
     "keywords": [
      "rocket",
      "Katyusha",
      "Grad",
      "107mm",
      "rockets fired"
     ]
    },
    {
     "code": "AOG-04-03",
     "name": "Artillery",
     "definition": "Tube or rocket artillery used by an armed group (e.g. RSF, M23).",
     "keywords": [
      "artillery",
      "shelling",
      "howitzer",
      "heavy shelling",
      "shells"
     ]
    },
    {
     "code": "AOG-04-04",
     "name": "Rifle grenade / UBGL",
     "definition": "Grenade launched from a rifle or under-barrel launcher.",
     "keywords": [
      "rifle grenade",
      "under-barrel grenade launcher",
      "UBGL"
     ]
    }
   ]
  },
  {
   "code": "AOG-05",
   "sector": "AOG",
   "name": "IED",
   "definition": "Improvised explosive device is the initiating or only weapon. Includes landmines laid by the group.",
   "tactics": [
    {
     "code": "AOG-05-01",
     "name": "Roadside IED (RSIED)",
     "definition": "Device placed by a road; triggering method unknown or mixed.",
     "keywords": [
      "roadside bomb",
      "roadside IED",
      "IED on road"
     ]
    },
    {
     "code": "AOG-05-02",
     "name": "Remote-controlled IED (RCIED)",
     "definition": "Detonated by radio/phone signal.",
     "keywords": [
      "remote-controlled",
      "remotely detonated",
      "RCIED"
     ]
    },
    {
     "code": "AOG-05-03",
     "name": "Command-wire IED",
     "definition": "Detonated by a wire from a firing point.",
     "keywords": [
      "command wire",
      "wire-detonated"
     ]
    },
    {
     "code": "AOG-05-04",
     "name": "Victim-operated / pressure-plate IED",
     "definition": "Triggered by the victim (pressure plate, tripwire).",
     "keywords": [
      "pressure plate",
      "tripwire",
      "victim-operated"
     ]
    },
    {
     "code": "AOG-05-05",
     "name": "Under-vehicle / magnetic IED (UVIED)",
     "definition": "Device stuck to or under a vehicle.",
     "keywords": [
      "magnetic bomb",
      "sticky bomb",
      "UVIED",
      "bomb under car"
     ]
    },
    {
     "code": "AOG-05-06",
     "name": "Vehicle-borne IED (VBIED)",
     "definition": "Explosives in a parked or driven vehicle, no suicide driver.",
     "keywords": [
      "car bomb",
      "VBIED",
      "truck bomb",
      "vehicle bomb"
     ]
    },
    {
     "code": "AOG-05-07",
     "name": "Suicide VBIED (SVBIED)",
     "definition": "Vehicle bomb driven to the target by a suicide attacker.",
     "keywords": [
      "suicide car bomb",
      "SVBIED",
      "suicide truck bomb"
     ]
    },
    {
     "code": "AOG-05-08",
     "name": "Person-borne suicide IED (PBIED)",
     "definition": "Suicide vest or belt worn by an attacker (incl. female and child bombers).",
     "keywords": [
      "suicide bomber",
      "suicide vest",
      "PBIED",
      "blew himself up",
      "female suicide bomber"
     ]
    },
    {
     "code": "AOG-05-09",
     "name": "Motorcycle / bicycle-borne IED",
     "definition": "Explosives on a motorcycle, tuk-tuk or bicycle.",
     "keywords": [
      "motorcycle bomb",
      "bicycle bomb",
      "tuk-tuk bomb"
     ]
    },
    {
     "code": "AOG-05-10",
     "name": "Timed / delayed IED",
     "definition": "Device on a timer, left at a site.",
     "keywords": [
      "timer",
      "time bomb",
      "delayed detonation"
     ]
    },
    {
     "code": "AOG-05-11",
     "name": "Landmine (AP / AT)",
     "definition": "Factory or improvised mine laid by the group. Old mines are ACC > ERW.",
     "keywords": [
      "landmine",
      "anti-tank mine",
      "anti-personnel mine"
     ]
    },
    {
     "code": "AOG-05-12",
     "name": "IED – type unconfirmed",
     "definition": "Explosion attributed to an IED, type not reported.",
     "keywords": [
      "IED",
      "explosive device",
      "bomb",
      "explosion"
     ]
    }
   ]
  },
  {
   "code": "AOG-06",
   "sector": "AOG",
   "name": "Complex Attack",
   "definition": "Planned attack combining two or more weapon systems or assault elements against one target. Code once; list components in the details.",
   "tactics": [
    {
     "code": "AOG-06-01",
     "name": "VBIED + ground assault",
     "definition": "VBIED breaches, gunmen enter (typical Al-Shabaab base/hotel attack).",
     "keywords": [
      "car bomb then gunmen stormed",
      "complex attack"
     ]
    },
    {
     "code": "AOG-06-02",
     "name": "SVBIED / PBIED + suicide gunmen",
     "definition": "Suicide bombers followed by inghimasi gunmen.",
     "keywords": [
      "suicide bombers and gunmen",
      "inghimasi"
     ]
    },
    {
     "code": "AOG-06-03",
     "name": "Indirect fire + ground assault",
     "definition": "Mortar/rocket barrage supporting an assault.",
     "keywords": [
      "mortars then assault",
      "shelling followed by attack"
     ]
    },
    {
     "code": "AOG-06-04",
     "name": "Coordinated multi-site attack",
     "definition": "Simultaneous attacks on several locations by one group.",
     "keywords": [
      "simultaneous attacks",
      "coordinated attacks on several"
     ]
    }
   ]
  },
  {
   "code": "AOG-07",
   "sector": "AOG",
   "name": "Targeted Killing",
   "definition": "Deliberate killing of a person chosen for their role or identity (official, elder, SF member, informant, cleric, journalist).",
   "tactics": [
    {
     "code": "AOG-07-01",
     "name": "Shooting",
     "definition": "Close-range shooting by one or more gunmen.",
     "keywords": [
      "shot dead",
      "gunned down",
      "assassinated",
      "killed by gunmen"
     ]
    },
    {
     "code": "AOG-07-02",
     "name": "Bladed weapon / beheading",
     "definition": "Knife, machete or beheading.",
     "keywords": [
      "beheaded",
      "stabbed",
      "hacked",
      "machete"
     ]
    },
    {
     "code": "AOG-07-03",
     "name": "IED / UVIED",
     "definition": "Explosive aimed at one person or vehicle.",
     "keywords": [
      "car bomb targeted",
      "magnetic bomb killed official"
     ]
    },
    {
     "code": "AOG-07-04",
     "name": "Grenade",
     "definition": "Grenade thrown at a person or their home.",
     "keywords": [
      "grenade thrown at",
      "grenade killed"
     ]
    },
    {
     "code": "AOG-07-05",
     "name": "Other method",
     "definition": "Strangulation, poisoning or other.",
     "keywords": [
      "poisoned",
      "strangled"
     ]
    }
   ]
  },
  {
   "code": "AOG-08",
   "sector": "AOG",
   "name": "Abduction",
   "definition": "Taking a person by force and holding them.",
   "tactics": [
    {
     "code": "AOG-08-01",
     "name": "Static abduction",
     "definition": "Taken from a home, compound, workplace or village.",
     "keywords": [
      "abducted from home",
      "kidnapped from village",
      "taken from compound"
     ]
    },
    {
     "code": "AOG-08-02",
     "name": "Transit abduction",
     "definition": "Taken from a vehicle, road or travel route.",
     "keywords": [
      "abducted on road",
      "kidnapped from vehicle",
      "travellers kidnapped"
     ]
    },
    {
     "code": "AOG-08-03",
     "name": "Mass abduction",
     "definition": "Many people taken at once (school, village, bus).",
     "keywords": [
      "mass abduction",
      "dozens abducted",
      "schoolchildren kidnapped"
     ]
    },
    {
     "code": "AOG-08-04",
     "name": "Kidnap for ransom",
     "definition": "Abduction with a ransom demand.",
     "keywords": [
      "ransom",
      "kidnappers demanded"
     ]
    },
    {
     "code": "AOG-08-05",
     "name": "Forced recruitment abduction",
     "definition": "Abducted for use as fighters, including children.",
     "keywords": [
      "abducted to fight",
      "child soldiers",
      "forced recruitment"
     ]
    },
    {
     "code": "AOG-08-06",
     "name": "Hostage-taking",
     "definition": "People held during a siege or as bargaining chips.",
     "keywords": [
      "hostages",
      "held hostage"
     ]
    },
    {
     "code": "AOG-08-07",
     "name": "Temporary detention",
     "definition": "Held briefly (hours) and released.",
     "keywords": [
      "briefly detained",
      "held for hours"
     ]
    }
   ]
  },
  {
   "code": "AOG-09",
   "sector": "AOG",
   "name": "Execution & Punishment",
   "definition": "Killing or punishing captives or civilians under the group's own rules.",
   "tactics": [
    {
     "code": "AOG-09-01",
     "name": "Public execution – firing squad",
     "definition": "Shot in public after a group 'court'.",
     "keywords": [
      "publicly executed",
      "firing squad",
      "executed in public"
     ]
    },
    {
     "code": "AOG-09-02",
     "name": "Beheading",
     "definition": "Execution by beheading.",
     "keywords": [
      "beheaded"
     ]
    },
    {
     "code": "AOG-09-03",
     "name": "Execution of captives / hostages",
     "definition": "Killing of captured SF members or hostages.",
     "keywords": [
      "executed captives",
      "executed soldiers",
      "executed hostages"
     ]
    },
    {
     "code": "AOG-09-04",
     "name": "Corporal punishment",
     "definition": "Flogging, amputation or other punishment.",
     "keywords": [
      "flogged",
      "lashes",
      "amputation",
      "amputated"
     ]
    },
    {
     "code": "AOG-09-05",
     "name": "Stoning",
     "definition": "Execution by stoning.",
     "keywords": [
      "stoned to death"
     ]
    }
   ]
  },
  {
   "code": "AOG-10",
   "sector": "AOG",
   "name": "Territorial Control",
   "definition": "Gain, loss or contest of territory by an armed group.",
   "tactics": [
    {
     "code": "AOG-10-01",
     "name": "Territorial change",
     "definition": "Control of a town, district, base or route passes to or from the group. Record 'Territorial change direction' (Gained / Lost / Contested) and who held it before.",
     "keywords": [
      "captured",
      "seized control",
      "took control",
      "recaptured",
      "liberated",
      "retook",
      "withdrew from",
      "lost control",
      "fell to",
      "overran town"
     ]
    },
    {
     "code": "AOG-10-02",
     "name": "Temporary occupation",
     "definition": "Group enters and holds a location for hours or days, then leaves.",
     "keywords": [
      "briefly took over",
      "occupied for hours",
      "entered and later left"
     ]
    },
    {
     "code": "AOG-10-03",
     "name": "Siege / blockade",
     "definition": "Group cuts off a town's movement and supplies.",
     "keywords": [
      "siege",
      "besieged",
      "blockade",
      "cut off"
     ]
    },
    {
     "code": "AOG-10-04",
     "name": "Base / camp established",
     "definition": "New base or camp reported.",
     "keywords": [
      "set up base",
      "established camp"
     ]
    }
   ]
  },
  {
   "code": "AOG-11",
   "sector": "AOG",
   "name": "Intimidation & Coercion",
   "definition": "Threats or coercion by an armed group short of killing.",
   "tactics": [
    {
     "code": "AOG-11-01",
     "name": "Verbal threat",
     "definition": "Threat delivered in person or by phone.",
     "keywords": [
      "threatened",
      "warned"
     ]
    },
    {
     "code": "AOG-11-02",
     "name": "Written threat / night letter",
     "definition": "Letter, leaflet or posted warning.",
     "keywords": [
      "night letter",
      "leaflet",
      "written warning"
     ]
    },
    {
     "code": "AOG-11-03",
     "name": "Extortion / zakat taxation",
     "definition": "Forced payment, livestock levy or 'zakat'.",
     "keywords": [
      "zakat",
      "extortion",
      "levy",
      "illegal taxes"
     ]
    },
    {
     "code": "AOG-11-04",
     "name": "Illegal checkpoint",
     "definition": "Checkpoint run by the group to tax or screen travellers.",
     "keywords": [
      "illegal checkpoint",
      "militants checkpoint"
     ]
    },
    {
     "code": "AOG-11-05",
     "name": "Forced displacement order",
     "definition": "Ultimatum for residents to leave.",
     "keywords": [
      "ordered residents to leave",
      "ultimatum to vacate"
     ]
    },
    {
     "code": "AOG-11-06",
     "name": "Edict / ban",
     "definition": "Ban on NGOs, phones, schools, vaccination, trade etc.",
     "keywords": [
      "banned",
      "edict",
      "prohibited"
     ]
    },
    {
     "code": "AOG-11-07",
     "name": "Forced recruitment",
     "definition": "Coerced enlistment without abduction.",
     "keywords": [
      "forced recruitment",
      "conscripted"
     ]
    },
    {
     "code": "AOG-11-08",
     "name": "Arson of property",
     "definition": "Burning of homes, vehicles or crops as punishment or warning.",
     "keywords": [
      "torched",
      "set ablaze",
      "burned houses"
     ]
    }
   ]
  },
  {
   "code": "AOG-12",
   "sector": "AOG",
   "name": "Looting & Economic Warfare",
   "definition": "Theft or destruction of goods and infrastructure by an armed group.",
   "tactics": [
    {
     "code": "AOG-12-01",
     "name": "Looting of village / market",
     "definition": "Mass theft of goods during or after an attack.",
     "keywords": [
      "looted",
      "looting",
      "ransacked market"
     ]
    },
    {
     "code": "AOG-12-02",
     "name": "Livestock theft",
     "definition": "Cattle, camels or goats taken by an armed group.",
     "keywords": [
      "livestock stolen",
      "cattle taken",
      "goats stolen"
     ]
    },
    {
     "code": "AOG-12-03",
     "name": "Armed robbery",
     "definition": "Robbery of persons, vehicles or premises by group members.",
     "keywords": [
      "robbed at gunpoint",
      "armed robbery"
     ]
    },
    {
     "code": "AOG-12-04",
     "name": "Vehicle hijacking",
     "definition": "Seizure of vehicles, including aid trucks.",
     "keywords": [
      "hijacked",
      "carjacked",
      "seized vehicle"
     ]
    },
    {
     "code": "AOG-12-05",
     "name": "Diversion / looting of aid",
     "definition": "Seizure or taxation of humanitarian supplies.",
     "keywords": [
      "aid looted",
      "food aid seized",
      "humanitarian supplies taken"
     ]
    },
    {
     "code": "AOG-12-06",
     "name": "Supply / fuel blockade",
     "definition": "Blockade of roads, fuel convoys or trade routes (e.g. JNIM).",
     "keywords": [
      "fuel blockade",
      "supply route blocked",
      "fuel trucks burned"
     ]
    },
    {
     "code": "AOG-12-07",
     "name": "Sabotage of infrastructure",
     "definition": "Destruction of bridges, telecoms, power, water.",
     "keywords": [
      "sabotage",
      "destroyed bridge",
      "cut power line",
      "destroyed telecom mast"
     ]
    }
   ]
  },
  {
   "code": "AOG-13",
   "sector": "AOG",
   "name": "Sexual & Gender-Based Violence",
   "definition": "Conflict-related sexual violence by armed group members.",
   "tactics": [
    {
     "code": "AOG-13-01",
     "name": "Rape / sexual assault",
     "definition": "Rape or sexual assault.",
     "keywords": [
      "raped",
      "rape",
      "sexual assault",
      "sexually assaulted"
     ]
    },
    {
     "code": "AOG-13-02",
     "name": "Sexual slavery / forced marriage",
     "definition": "Women and girls held as 'wives' or slaves.",
     "keywords": [
      "sex slaves",
      "forced marriage",
      "'wives' of fighters"
     ]
    }
   ]
  },
  {
   "code": "AOG-14",
   "sector": "AOG",
   "name": "Armed Engagement",
   "definition": "Two-sided clash where the initiator is unclear, or fighting between armed groups.",
   "tactics": [
    {
     "code": "AOG-14-01",
     "name": "Clash with security forces",
     "definition": "Exchange of fire with SF, initiator unclear.",
     "keywords": [
      "clashes with troops",
      "fighting with army",
      "exchange of fire"
     ]
    },
    {
     "code": "AOG-14-02",
     "name": "Clash with rival armed group",
     "definition": "Fighting between groups (JNIM v ISSP, ISWAP v JAS, AS v ISS).",
     "keywords": [
      "clashes between militants",
      "rival groups fought",
      "infighting between"
     ]
    },
    {
     "code": "AOG-14-03",
     "name": "Infighting",
     "definition": "Fighting between factions of the same group.",
     "keywords": [
      "internal fighting",
      "factions clashed"
     ]
    },
    {
     "code": "AOG-14-04",
     "name": "Clash with community militia",
     "definition": "Fighting with a clan, ethnic or self-defence militia.",
     "keywords": [
      "clashed with militia",
      "vigilantes fought"
     ]
    }
   ]
  },
  {
   "code": "AOG-15",
   "sector": "AOG",
   "name": "Maritime & Riverine Attack",
   "definition": "Attacks by armed groups on boats, ships or river traffic.",
   "tactics": [
    {
     "code": "AOG-15-01",
     "name": "Attack on vessel",
     "definition": "Fire or assault on a boat, barge or ship.",
     "keywords": [
      "boat attacked",
      "vessel attacked"
     ]
    },
    {
     "code": "AOG-15-02",
     "name": "Vessel hijacking",
     "definition": "Seizure of a vessel and crew.",
     "keywords": [
      "ship hijacked",
      "vessel seized"
     ]
    }
   ]
  },
  {
   "code": "AOG-16",
   "sector": "AOG",
   "name": "Defection & Surrender",
   "definition": "Members leave the group or change sides.",
   "tactics": [
    {
     "code": "AOG-16-01",
     "name": "Defection to government",
     "definition": "Fighter(s) hand over to the state.",
     "keywords": [
      "defected",
      "surrendered to government",
      "handed himself over"
     ]
    },
    {
     "code": "AOG-16-02",
     "name": "Surrender",
     "definition": "Fighter(s) surrender during or after fighting.",
     "keywords": [
      "surrendered",
      "laid down arms"
     ]
    },
    {
     "code": "AOG-16-03",
     "name": "Defection to another group",
     "definition": "Members switch to a rival group.",
     "keywords": [
      "joined rival group",
      "switched sides"
     ]
    }
   ]
  },
  {
   "code": "AOG-17",
   "sector": "AOG",
   "name": "Movement & Presence",
   "definition": "Non-kinetic sightings and movement that signal intent or capability.",
   "tactics": [
    {
     "code": "AOG-17-01",
     "name": "Militant movement / mobilisation",
     "definition": "Fighters seen moving or massing.",
     "keywords": [
      "militants seen",
      "fighters massing",
      "mobilising",
      "convoy of fighters"
     ]
    },
    {
     "code": "AOG-17-02",
     "name": "Drone reconnaissance",
     "definition": "Group drone seen over positions or towns, no strike.",
     "keywords": [
      "drone seen",
      "surveillance drone",
      "drone hovering"
     ]
    },
    {
     "code": "AOG-17-03",
     "name": "Sighting / presence",
     "definition": "Group reported present in an area.",
     "keywords": [
      "presence reported",
      "militants spotted"
     ]
    },
    {
     "code": "AOG-17-04",
     "name": "Recruitment drive",
     "definition": "Open or covert recruitment activity.",
     "keywords": [
      "recruiting",
      "recruitment"
     ]
    },
    {
     "code": "AOG-17-05",
     "name": "Training / graduation",
     "definition": "Camp training or graduation event.",
     "keywords": [
      "training camp",
      "graduation ceremony"
     ]
    }
   ]
  },
  {
   "code": "AOG-18",
   "sector": "AOG",
   "name": "Claims & Propaganda",
   "definition": "Statements by the group that are not themselves attacks.",
   "tactics": [
    {
     "code": "AOG-18-01",
     "name": "Claim of responsibility",
     "definition": "Group claims an attack (code attack separately if confirmed).",
     "keywords": [
      "claimed responsibility",
      "claimed the attack",
      "Amaq",
      "statement claimed"
     ]
    },
    {
     "code": "AOG-18-02",
     "name": "Propaganda release",
     "definition": "Video, statement or publication.",
     "keywords": [
      "video released",
      "propaganda",
      "statement released"
     ]
    },
    {
     "code": "AOG-18-03",
     "name": "Public threat statement",
     "definition": "Announced threat against a target or population.",
     "keywords": [
      "threatened to attack",
      "warned of attacks"
     ]
    }
   ]
  },
  {
   "code": "SF-01",
   "sector": "SF",
   "name": "Direct Fire",
   "definition": "Fire or strikes delivered straight at a target by security forces – ground weapons, manned aircraft or drones. Two-sided firefights go under Armed Engagement; unlawful force on civilians/suspects under Use of Force & Misconduct.",
   "tactics": [
    {
     "code": "SF-01-01",
     "name": "Small arms fire",
     "definition": "Rifles, pistols, machine guns fired at a target.",
     "keywords": [
      "gunmen",
      "shot",
      "opened fire",
      "gunfire",
      "shooting",
      "AK-47",
      "rifle",
      "fired on",
      "exchange of fire"
     ]
    },
    {
     "code": "SF-01-02",
     "name": "Heavy weapons / armoured vehicle fire",
     "definition": "Tank, armoured vehicle, heavy machine gun or RPG fire.",
     "keywords": [
      "tank",
      "armoured vehicle",
      "APC",
      "heavy weapons",
      "RPG",
      "heavy machine gun"
     ]
    },
    {
     "code": "SF-01-03",
     "name": "Sniper fire",
     "definition": "Aimed long-range fire.",
     "keywords": [
      "sniper",
      "sniped",
      "marksman"
     ]
    },
    {
     "code": "SF-01-04",
     "name": "Airstrike – fixed-wing",
     "definition": "Strike by jet or fixed-wing aircraft ('fast airstrike').",
     "keywords": [
      "airstrike",
      "air strike",
      "warplane",
      "fighter jet",
      "aerial bombardment",
      "air force bombed",
      "fast airstrike"
     ]
    },
    {
     "code": "SF-01-05",
     "name": "Airstrike – helicopter gunship",
     "definition": "Strike by attack helicopter ('slow airstrike').",
     "keywords": [
      "helicopter gunship",
      "attack helicopter",
      "Mi-24",
      "helicopter strike",
      "slow airstrike"
     ]
    },
    {
     "code": "SF-01-06",
     "name": "Drone strike",
     "definition": "Strike by armed state drone (UCAV, loitering munition, FPV).",
     "keywords": [
      "drone strike",
      "UAV strike",
      "armed drone",
      "Bayraktar",
      "TB2",
      "loitering munition",
      "FPV drone",
      "UCAV"
     ]
    },
    {
     "code": "SF-01-07",
     "name": "Precision strike – international partner",
     "definition": "Air or drone strike by a foreign partner (e.g. US AFRICOM).",
     "keywords": [
      "AFRICOM",
      "US strike",
      "US airstrike",
      "coalition strike",
      "precision strike",
      "international partner strike"
     ]
    },
    {
     "code": "SF-01-08",
     "name": "Unguided bombing / barrel bomb",
     "definition": "Unguided munitions dropped on an area.",
     "keywords": [
      "barrel bomb",
      "indiscriminate bombing",
      "Antonov bombing",
      "unguided bomb"
     ]
    }
   ]
  },
  {
   "code": "SF-02",
   "sector": "SF",
   "name": "Indirect Fire",
   "definition": "Fire at a target out of the firer's line of sight.",
   "tactics": [
    {
     "code": "SF-02-01",
     "name": "Artillery",
     "definition": "Tube artillery shelling.",
     "keywords": [
      "artillery",
      "shelling",
      "howitzer",
      "heavy shelling",
      "shells"
     ]
    },
    {
     "code": "SF-02-02",
     "name": "Mortar",
     "definition": "Mortar fire.",
     "keywords": [
      "mortar",
      "mortar shells",
      "mortar rounds",
      "mortars landed"
     ]
    },
    {
     "code": "SF-02-03",
     "name": "Rocket / MLRS",
     "definition": "Rocket artillery or multiple-launch rocket systems.",
     "keywords": [
      "rocket",
      "Grad",
      "MLRS",
      "rocket artillery",
      "multiple rocket launcher"
     ]
    }
   ]
  },
  {
   "code": "SF-03",
   "sector": "SF",
   "name": "Arrest & Detention",
   "definition": "Security forces arrest or detain people. Record WHO was arrested in the Target field, not the Tactic.",
   "tactics": [
    {
     "code": "SF-03-01",
     "name": "Individual arrest",
     "definition": "One person arrested.",
     "keywords": [
      "arrested a suspect",
      "arrested one"
     ]
    },
    {
     "code": "SF-03-02",
     "name": "Small-group arrest (2–5)",
     "definition": "Two to five people arrested.",
     "keywords": [
      "arrested two",
      "arrested three",
      "arrested several"
     ]
    },
    {
     "code": "SF-03-03",
     "name": "Mass arrest (6+)",
     "definition": "Six or more people arrested.",
     "keywords": [
      "mass arrest",
      "dozens arrested",
      "rounded up"
     ]
    },
    {
     "code": "SF-03-04",
     "name": "Temporary detention / questioning",
     "definition": "Held briefly and released.",
     "keywords": [
      "detained for questioning",
      "briefly detained"
     ]
    },
    {
     "code": "SF-03-05",
     "name": "Arbitrary detention",
     "definition": "Detention without legal basis or charge.",
     "keywords": [
      "held without charge",
      "arbitrary detention"
     ]
    },
    {
     "code": "SF-03-06",
     "name": "Enforced disappearance",
     "definition": "Detained and whereabouts concealed.",
     "keywords": [
      "disappeared",
      "whereabouts unknown after arrest"
     ]
    }
   ]
  },
  {
   "code": "SF-04",
   "sector": "SF",
   "name": "Ground Operation",
   "definition": "Offensive operation against armed groups or criminals in an area.",
   "tactics": [
    {
     "code": "SF-04-01",
     "name": "Clearance / offensive operation",
     "definition": "Operation to clear an area of an armed group.",
     "keywords": [
      "military operation",
      "offensive",
      "clearance operation",
      "operation against militants"
     ]
    },
    {
     "code": "SF-04-02",
     "name": "Raid",
     "definition": "House, compound or night raid on a specific target.",
     "keywords": [
      "raided",
      "night raid",
      "house raid"
     ]
    },
    {
     "code": "SF-04-03",
     "name": "Cordon and search",
     "definition": "Area cordoned and searched.",
     "keywords": [
      "cordon and search",
      "cordoned off"
     ]
    },
    {
     "code": "SF-04-04",
     "name": "Joint operation with partners",
     "definition": "Operation with international or allied forces.",
     "keywords": [
      "joint operation",
      "with AUSSOM",
      "with US forces"
     ]
    },
    {
     "code": "SF-04-05",
     "name": "Combined ground & air operation",
     "definition": "Ground operation supported by air power.",
     "keywords": [
      "ground and air operation",
      "air-supported operation"
     ]
    },
    {
     "code": "SF-04-06",
     "name": "Disarmament campaign",
     "definition": "Forced or voluntary civilian disarmament.",
     "keywords": [
      "disarmament",
      "collection of illegal arms"
     ]
    }
   ]
  },
  {
   "code": "SF-05",
   "sector": "SF",
   "name": "Security Operation",
   "definition": "Routine policing and static security activity.",
   "tactics": [
    {
     "code": "SF-05-01",
     "name": "Stop-and-search",
     "definition": "Search of persons or vehicles.",
     "keywords": [
      "stop and search",
      "searched vehicles"
     ]
    },
    {
     "code": "SF-05-02",
     "name": "Checkpoint / roadblock",
     "definition": "SF checkpoint established or operated.",
     "keywords": [
      "checkpoint",
      "roadblock"
     ]
    },
    {
     "code": "SF-05-03",
     "name": "Patrol",
     "definition": "Foot or vehicle patrol.",
     "keywords": [
      "patrol"
     ]
    },
    {
     "code": "SF-05-04",
     "name": "Crackdown / swoop",
     "definition": "Mass sweep of an area or group (e.g. traders, motorcyclists).",
     "keywords": [
      "crackdown",
      "swoop",
      "sweep"
     ]
    },
    {
     "code": "SF-05-05",
     "name": "Deployment / reinforcement",
     "definition": "Troops or police deployed to an area.",
     "keywords": [
      "deployed",
      "reinforcements",
      "troops sent"
     ]
    },
    {
     "code": "SF-05-06",
     "name": "Troop movement",
     "definition": "Movement of forces between locations.",
     "keywords": [
      "troop movement",
      "convoy of troops"
     ]
    },
    {
     "code": "SF-05-07",
     "name": "Interception / interdiction",
     "definition": "Vehicle, convoy or shipment intercepted.",
     "keywords": [
      "intercepted"
     ]
    },
    {
     "code": "SF-05-08",
     "name": "Curfew / movement restriction",
     "definition": "Curfew or restriction enforced.",
     "keywords": [
      "curfew",
      "movement restriction"
     ]
    },
    {
     "code": "SF-05-09",
     "name": "Border security operation",
     "definition": "Operation at a border crossing or frontier.",
     "keywords": [
      "border operation",
      "border patrol"
     ]
    },
    {
     "code": "SF-05-10",
     "name": "EOD / mine clearance",
     "definition": "Explosive ordnance disposal or demining.",
     "keywords": [
      "defused",
      "controlled detonation",
      "demining",
      "bomb disposal"
     ]
    },
    {
     "code": "SF-05-11",
     "name": "Air reconnaissance / air drop",
     "definition": "Surveillance flights or supply drops, no strike.",
     "keywords": [
      "reconnaissance flight",
      "air drop"
     ]
    }
   ]
  },
  {
   "code": "SF-06",
   "sector": "SF",
   "name": "Maritime & Riverine Operation",
   "definition": "Navy, coast guard or river police activity.",
   "tactics": [
    {
     "code": "SF-06-01",
     "name": "Naval / riverine patrol",
     "definition": "Patrol at sea, on a lake or river.",
     "keywords": [
      "naval patrol",
      "coast guard",
      "marine police"
     ]
    },
    {
     "code": "SF-06-02",
     "name": "Anti-piracy / interdiction",
     "definition": "Interception of pirates or smugglers at sea.",
     "keywords": [
      "pirates intercepted",
      "anti-piracy"
     ]
    }
   ]
  },
  {
   "code": "SF-07",
   "sector": "SF",
   "name": "Recovery & Seizure",
   "definition": "SF recover or seize items or people. Use the tactic for WHAT was recovered.",
   "tactics": [
    {
     "code": "SF-07-01",
     "name": "Weapons – heavy",
     "definition": "Machine guns, RPGs, mortars, artillery.",
     "keywords": [
      "seized heavy weapons",
      "recovered machine guns",
      "RPG recovered"
     ]
    },
    {
     "code": "SF-07-02",
     "name": "Weapons – small arms",
     "definition": "Rifles, pistols.",
     "keywords": [
      "recovered rifles",
      "seized guns",
      "firearms recovered"
     ]
    },
    {
     "code": "SF-07-03",
     "name": "Ammunition",
     "definition": "Rounds and magazines.",
     "keywords": [
      "ammunition seized",
      "rounds of ammunition"
     ]
    },
    {
     "code": "SF-07-04",
     "name": "IED / explosives / UXO",
     "definition": "Devices, explosives, grenades or UXO found.",
     "keywords": [
      "IED found",
      "explosives seized",
      "unexploded ordnance found"
     ]
    },
    {
     "code": "SF-07-05",
     "name": "Narcotics",
     "definition": "Drugs seized.",
     "keywords": [
      "drugs seized",
      "narcotics",
      "cannabis",
      "heroin",
      "cocaine",
      "khat"
     ]
    },
    {
     "code": "SF-07-06",
     "name": "Contraband / illegal goods",
     "definition": "Smuggled or illegal goods (charcoal, sugar, timber, ivory).",
     "keywords": [
      "contraband",
      "smuggled goods",
      "charcoal",
      "sugar",
      "illegal timber"
     ]
    },
    {
     "code": "SF-07-07",
     "name": "Stolen property / vehicles",
     "definition": "Recovered stolen goods or vehicles.",
     "keywords": [
      "stolen vehicle recovered",
      "stolen goods recovered"
     ]
    },
    {
     "code": "SF-07-08",
     "name": "Livestock recovered",
     "definition": "Raided livestock recovered.",
     "keywords": [
      "recovered cattle",
      "livestock recovered"
     ]
    },
    {
     "code": "SF-07-09",
     "name": "Rescue of abductees",
     "definition": "Kidnapped persons freed.",
     "keywords": [
      "rescued",
      "freed hostages",
      "abductees rescued"
     ]
    },
    {
     "code": "SF-07-10",
     "name": "Recovery of body",
     "definition": "Bodies recovered or found by SF.",
     "keywords": [
      "body recovered",
      "corpse recovered"
     ]
    },
    {
     "code": "SF-07-11",
     "name": "Cash / financial assets",
     "definition": "Money or assets seized.",
     "keywords": [
      "cash seized",
      "assets frozen"
     ]
    }
   ]
  },
  {
   "code": "SF-08",
   "sector": "SF",
   "name": "Armed Engagement",
   "definition": "SF exchange fire with armed groups or criminals.",
   "tactics": [
    {
     "code": "SF-08-01",
     "name": "Firefight with armed group",
     "definition": "Exchange of fire with an AOG.",
     "keywords": [
      "firefight",
      "exchange of fire",
      "clashes with militants"
     ]
    },
    {
     "code": "SF-08-02",
     "name": "Firefight with criminals",
     "definition": "Exchange of fire with robbers, bandits, gangs.",
     "keywords": [
      "shootout with robbers",
      "gunfight with bandits"
     ]
    },
    {
     "code": "SF-08-03",
     "name": "Repelled attack",
     "definition": "SF repel an attack on their position.",
     "keywords": [
      "repulsed attack",
      "repelled attack"
     ]
    }
   ]
  },
  {
   "code": "SF-09",
   "sector": "SF",
   "name": "Use of Force & Misconduct",
   "definition": "On-duty abuse or lethal force by SF against civilians or suspects.",
   "tactics": [
    {
     "code": "SF-09-01",
     "name": "Shooting of suspect ('zero tolerance')",
     "definition": "Suspect shot dead or wounded during arrest/pursuit.",
     "keywords": [
      "suspect shot dead by police",
      "killed while fleeing",
      "shot by police"
     ]
    },
    {
     "code": "SF-09-02",
     "name": "Extrajudicial killing",
     "definition": "Killing of a person in custody or without lawful cause.",
     "keywords": [
      "extrajudicial killing",
      "summary execution by security forces"
     ]
    },
    {
     "code": "SF-09-03",
     "name": "Excessive force at protest",
     "definition": "Live fire, beatings or tear gas used on protesters.",
     "keywords": [
      "police fired on protesters",
      "tear gas",
      "live bullets at protesters"
     ]
    },
    {
     "code": "SF-09-04",
     "name": "Torture / ill-treatment",
     "definition": "Abuse of detainees.",
     "keywords": [
      "tortured",
      "ill-treated in custody"
     ]
    },
    {
     "code": "SF-09-05",
     "name": "Custodial death",
     "definition": "Death in police or military custody.",
     "keywords": [
      "died in custody",
      "died in police cell"
     ]
    },
    {
     "code": "SF-09-06",
     "name": "Extortion / bribery",
     "definition": "Money demanded at checkpoints or in custody.",
     "keywords": [
      "bribe",
      "extorted at checkpoint"
     ]
    },
    {
     "code": "SF-09-07",
     "name": "Looting / theft by SF",
     "definition": "SF steal property on duty.",
     "keywords": [
      "soldiers looted",
      "police stole"
     ]
    },
    {
     "code": "SF-09-08",
     "name": "SGBV by SF",
     "definition": "Rape or sexual assault by SF members.",
     "keywords": [
      "soldiers raped",
      "police raped"
     ]
    },
    {
     "code": "SF-09-09",
     "name": "Forced eviction / demolition",
     "definition": "Removal of people or demolition of homes.",
     "keywords": [
      "evicted",
      "demolished homes"
     ]
    },
    {
     "code": "SF-09-10",
     "name": "Assault by SF",
     "definition": "Beating or injury of civilians by SF.",
     "keywords": [
      "beaten by police",
      "assaulted by soldiers"
     ]
    }
   ]
  },
  {
   "code": "SF-10",
   "sector": "SF",
   "name": "Intimidation & Harassment",
   "definition": "Non-lethal pressure by SF on civilians, NGOs or media.",
   "tactics": [
    {
     "code": "SF-10-01",
     "name": "Physical harassment",
     "definition": "Pushing, slapping, forced labour.",
     "keywords": [
      "harassed",
      "manhandled"
     ]
    },
    {
     "code": "SF-10-02",
     "name": "Verbal harassment",
     "definition": "Threats or insults.",
     "keywords": [
      "insulted",
      "verbally threatened"
     ]
    },
    {
     "code": "SF-10-03",
     "name": "Search / detention of staff",
     "definition": "Search or short detention of NGO/UN staff or travellers.",
     "keywords": [
      "NGO staff detained",
      "UN staff detained",
      "searched"
     ]
    },
    {
     "code": "SF-10-04",
     "name": "Obstruction at checkpoint",
     "definition": "Travellers or aid delayed or turned back at a checkpoint.",
     "keywords": [
      "denied passage",
      "turned back at checkpoint",
      "delayed at checkpoint"
     ]
    },
    {
     "code": "SF-10-05",
     "name": "Access denial",
     "definition": "Humanitarian or media access refused.",
     "keywords": [
      "access denied",
      "denied entry"
     ]
    }
   ]
  },
  {
   "code": "SF-11",
   "sector": "SF",
   "name": "Intra- / Inter-Force Incident",
   "definition": "Violence or breakdown inside or between friendly forces.",
   "tactics": [
    {
     "code": "SF-11-01",
     "name": "Green-on-green clash",
     "definition": "Clash between units of the same national forces or allies.",
     "keywords": [
      "soldiers clashed with soldiers",
      "infighting between units"
     ]
    },
    {
     "code": "SF-11-02",
     "name": "Federal–regional forces clash",
     "definition": "Clash between national and sub-national forces (e.g. SNA v Jubaland).",
     "keywords": [
      "federal and regional forces clashed"
     ]
    },
    {
     "code": "SF-11-03",
     "name": "Blue-on-blue (friendly fire)",
     "definition": "Accidental fire on own or allied forces.",
     "keywords": [
      "friendly fire"
     ]
    },
    {
     "code": "SF-11-04",
     "name": "Insider attack",
     "definition": "Member attacks own unit or partners.",
     "keywords": [
      "insider attack",
      "soldier turned gun on"
     ]
    },
    {
     "code": "SF-11-05",
     "name": "Mutiny",
     "definition": "Unit refuses orders or revolts.",
     "keywords": [
      "mutiny",
      "mutinied"
     ]
    },
    {
     "code": "SF-11-06",
     "name": "Accidental discharge",
     "definition": "Unintended weapon discharge by SF.",
     "keywords": [
      "accidental discharge",
      "gun went off accidentally"
     ]
    }
   ]
  },
  {
   "code": "SF-12",
   "sector": "SF",
   "name": "State Execution",
   "definition": "Execution carried out by state authority.",
   "tactics": [
    {
     "code": "SF-12-01",
     "name": "Judicial execution",
     "definition": "Execution after a civilian or military court sentence.",
     "keywords": [
      "executed after sentence",
      "hanged"
     ]
    },
    {
     "code": "SF-12-02",
     "name": "Public execution",
     "definition": "Execution carried out in public by SF.",
     "keywords": [
      "publicly executed"
     ]
    }
   ]
  },
  {
   "code": "SF-13",
   "sector": "SF",
   "name": "Territorial Control",
   "definition": "Gain, loss or contest of territory, and changes in force posture.",
   "tactics": [
    {
     "code": "SF-13-01",
     "name": "Territorial change",
     "definition": "Control of a town, district, base or route passes to or from security forces. Record 'Territorial change direction' (Gained / Lost / Contested) and who held it before.",
     "keywords": [
      "captured",
      "seized control",
      "took control",
      "recaptured",
      "liberated",
      "retook",
      "withdrew from",
      "lost control",
      "fell to",
      "overran town"
     ]
    },
    {
     "code": "SF-13-02",
     "name": "Withdrawal / base handover",
     "definition": "Planned departure or handover of a base without a contest (e.g. AU drawdown).",
     "keywords": [
      "handed over base",
      "withdrew troops",
      "drawdown",
      "base handover"
     ]
    },
    {
     "code": "SF-13-03",
     "name": "Base established",
     "definition": "New base or FOB.",
     "keywords": [
      "new base",
      "established FOB"
     ]
    }
   ]
  },
  {
   "code": "SF-14",
   "sector": "SF",
   "name": "Defection & Desertion",
   "definition": "SF members leave their unit or change sides.",
   "tactics": [
    {
     "code": "SF-14-01",
     "name": "Desertion",
     "definition": "Members abandon their posts.",
     "keywords": [
      "deserted"
     ]
    },
    {
     "code": "SF-14-02",
     "name": "Defection to armed group",
     "definition": "Members join an armed group with or without weapons.",
     "keywords": [
      "defected to militants",
      "joined rebels"
     ]
    }
   ]
  },
  {
   "code": "CRM-01",
   "sector": "CRM",
   "name": "Homicide",
   "definition": "Killing for personal or criminal motives (not role-based targeting).",
   "tactics": [
    {
     "code": "CRM-01-01",
     "name": "Firearm",
     "definition": "Victim shot.",
     "keywords": [
      "shot",
      "shot dead",
      "gunshot"
     ]
    },
    {
     "code": "CRM-01-02",
     "name": "Bladed / blunt weapon",
     "definition": "Knife, machete, panga, club.",
     "keywords": [
      "stabbed",
      "knife",
      "machete",
      "panga",
      "hacked",
      "club",
      "blunt object"
     ]
    },
    {
     "code": "CRM-01-03",
     "name": "Physical (beating / strangulation)",
     "definition": "Killed by beating, strangling or suffocation.",
     "keywords": [
      "beaten to death",
      "strangled",
      "suffocated"
     ]
    },
    {
     "code": "CRM-01-04",
     "name": "Poisoning",
     "definition": "Killed by poison.",
     "keywords": [
      "poisoned"
     ]
    },
    {
     "code": "CRM-01-05",
     "name": "Burning",
     "definition": "Killed by fire.",
     "keywords": [
      "burnt alive",
      "set ablaze",
      "burned to death"
     ]
    },
    {
     "code": "CRM-01-06",
     "name": "Ritual / witchcraft-related",
     "definition": "Killing linked to ritual or witchcraft beliefs (incl. people with albinism).",
     "keywords": [
      "ritual killing",
      "witchcraft",
      "albino"
     ]
    },
    {
     "code": "CRM-01-07",
     "name": "Domestic / intimate-partner",
     "definition": "Killing by a family member or partner.",
     "keywords": [
      "killed his wife",
      "killed husband",
      "domestic dispute"
     ]
    },
    {
     "code": "CRM-01-08",
     "name": "Body found – unexplained",
     "definition": "Corpse found, cause unknown.",
     "keywords": [
      "body found",
      "corpse discovered",
      "remains found"
     ]
    },
    {
     "code": "CRM-01-09",
     "name": "Method not stated",
     "definition": "Killing reported with no weapon or method.",
     "keywords": [
      "killed",
      "murdered"
     ]
    }
   ]
  },
  {
   "code": "CRM-02",
   "sector": "CRM",
   "name": "Targeted Killing",
   "definition": "Criminal killing of a selected person (contract killing, hit on a rival, business dispute).",
   "tactics": [
    {
     "code": "CRM-02-01",
     "name": "Shooting",
     "definition": "Victim shot.",
     "keywords": [
      "shot dead",
      "gunned down",
      "assassinated",
      "killed by gunmen"
     ]
    },
    {
     "code": "CRM-02-02",
     "name": "Bladed weapon",
     "definition": "Knife or machete.",
     "keywords": [
      "stabbed",
      "knife",
      "machete",
      "spear"
     ]
    },
    {
     "code": "CRM-02-03",
     "name": "Other method",
     "definition": "Explosive, poison or other.",
     "keywords": [
      "poisoned",
      "strangled"
     ]
    }
   ]
  },
  {
   "code": "CRM-03",
   "sector": "CRM",
   "name": "Assault / GBH",
   "definition": "Non-fatal violence causing injury.",
   "tactics": [
    {
     "code": "CRM-03-01",
     "name": "Firearm (non-fatal shooting)",
     "definition": "Victim shot and survived.",
     "keywords": [
      "shot and injured",
      "gunshot wounds"
     ]
    },
    {
     "code": "CRM-03-02",
     "name": "Bladed / blunt weapon",
     "definition": "Wounded with a knife, machete or club.",
     "keywords": [
      "stabbed",
      "knife",
      "machete",
      "panga",
      "hacked",
      "club",
      "blunt object"
     ]
    },
    {
     "code": "CRM-03-03",
     "name": "Physical beating",
     "definition": "Injured by beating.",
     "keywords": [
      "beaten",
      "assaulted"
     ]
    },
    {
     "code": "CRM-03-04",
     "name": "Acid / corrosive attack",
     "definition": "Acid or corrosive thrown at victim.",
     "keywords": [
      "acid attack"
     ]
    }
   ]
  },
  {
   "code": "CRM-04",
   "sector": "CRM",
   "name": "Mob Justice",
   "definition": "Crowd punishes a suspected offender without due process.",
   "tactics": [
    {
     "code": "CRM-04-01",
     "name": "Lynching / mob killing",
     "definition": "Suspect killed by a crowd.",
     "keywords": [
      "lynched",
      "mob justice",
      "killed by mob"
     ]
    },
    {
     "code": "CRM-04-02",
     "name": "Mob beating",
     "definition": "Suspect beaten by a crowd.",
     "keywords": [
      "mob beat",
      "angry residents beat"
     ]
    },
    {
     "code": "CRM-04-03",
     "name": "Mob burning",
     "definition": "Suspect or their property set on fire.",
     "keywords": [
      "mob burnt",
      "set ablaze by mob"
     ]
    }
   ]
  },
  {
   "code": "CRM-05",
   "sector": "CRM",
   "name": "Robbery – Firearm",
   "definition": "Robbery where a firearm is used or displayed. Tactic = where / what was taken.",
   "tactics": [
    {
     "code": "CRM-05-01",
     "name": "Personal / street",
     "definition": "Robbery of a person in a public place.",
     "keywords": [
      "robbed",
      "mugged",
      "phone snatched at gunpoint"
     ]
    },
    {
     "code": "CRM-05-02",
     "name": "From home",
     "definition": "Robbery of a residence.",
     "keywords": [
      "robbed home",
      "robbers broke into house"
     ]
    },
    {
     "code": "CRM-05-03",
     "name": "From facility / business",
     "definition": "Robbery of a shop, office, NGO or other facility.",
     "keywords": [
      "robbed shop",
      "robbed office",
      "robbed NGO"
     ]
    },
    {
     "code": "CRM-05-04",
     "name": "From vehicle / highway",
     "definition": "Robbery of vehicle occupants or highway users.",
     "keywords": [
      "highway robbery",
      "passengers robbed",
      "robbed motorists"
     ]
    },
    {
     "code": "CRM-05-05",
     "name": "Vehicle / motorcycle theft",
     "definition": "Carjacking or motorcycle seized at gunpoint.",
     "keywords": [
      "carjacked",
      "motorcycle stolen",
      "boda boda stolen"
     ]
    },
    {
     "code": "CRM-05-06",
     "name": "Bank / cash-in-transit / mobile money",
     "definition": "Robbery of a bank, CIT vehicle or M-Pesa / mobile money agent.",
     "keywords": [
      "bank robbery",
      "M-Pesa agent robbed",
      "cash-in-transit"
     ]
    },
    {
     "code": "CRM-05-07",
     "name": "Livestock",
     "definition": "Livestock taken at gunpoint (non-communal).",
     "keywords": [
      "cattle stolen at gunpoint"
     ]
    },
    {
     "code": "CRM-05-08",
     "name": "General looting",
     "definition": "Indiscriminate looting by armed robbers.",
     "keywords": [
      "looting"
     ]
    }
   ]
  },
  {
   "code": "CRM-06",
   "sector": "CRM",
   "name": "Robbery – Other Weapon",
   "definition": "Robbery with a knife, machete, club or other non-firearm weapon.",
   "tactics": [
    {
     "code": "CRM-06-01",
     "name": "Personal / street",
     "definition": "Robbery of a person in a public place.",
     "keywords": [
      "robbed",
      "mugged",
      "phone snatched at gunpoint"
     ]
    },
    {
     "code": "CRM-06-02",
     "name": "From home",
     "definition": "Robbery of a residence.",
     "keywords": [
      "robbed home",
      "robbers broke into house"
     ]
    },
    {
     "code": "CRM-06-03",
     "name": "From facility / business",
     "definition": "Robbery of a shop, office, NGO or other facility.",
     "keywords": [
      "robbed shop",
      "robbed office",
      "robbed NGO"
     ]
    },
    {
     "code": "CRM-06-04",
     "name": "From vehicle / highway",
     "definition": "Robbery of vehicle occupants or highway users.",
     "keywords": [
      "highway robbery",
      "passengers robbed",
      "robbed motorists"
     ]
    },
    {
     "code": "CRM-06-05",
     "name": "Vehicle / motorcycle theft",
     "definition": "Vehicle or motorcycle taken by force.",
     "keywords": [
      "carjacked",
      "motorcycle stolen",
      "boda boda stolen"
     ]
    },
    {
     "code": "CRM-06-06",
     "name": "Livestock",
     "definition": "Livestock taken by force (non-communal).",
     "keywords": [
      "cattle stolen at gunpoint"
     ]
    }
   ]
  },
  {
   "code": "CRM-07",
   "sector": "CRM",
   "name": "Theft & Burglary",
   "definition": "Theft with no weapon used or shown.",
   "tactics": [
    {
     "code": "CRM-07-01",
     "name": "Personal (pickpocket / snatch)",
     "definition": "Item taken from a person.",
     "keywords": [
      "pickpocket",
      "snatched"
     ]
    },
    {
     "code": "CRM-07-02",
     "name": "Burglary – home",
     "definition": "Break-in at a residence.",
     "keywords": [
      "burglary",
      "house broken into"
     ]
    },
    {
     "code": "CRM-07-03",
     "name": "Burglary – facility",
     "definition": "Break-in at an office, shop, warehouse or NGO compound.",
     "keywords": [
      "break-in",
      "office burgled",
      "store broken into"
     ]
    },
    {
     "code": "CRM-07-04",
     "name": "Theft from vehicle",
     "definition": "Items taken from a vehicle.",
     "keywords": [
      "stolen from vehicle"
     ]
    },
    {
     "code": "CRM-07-05",
     "name": "Vehicle / motorcycle theft",
     "definition": "Vehicle or motorcycle stolen.",
     "keywords": [
      "carjacked",
      "motorcycle stolen",
      "boda boda stolen"
     ]
    },
    {
     "code": "CRM-07-06",
     "name": "Infrastructure theft",
     "definition": "Cables, transformers, rail parts, fuel siphoning.",
     "keywords": [
      "cable theft",
      "transformer stolen",
      "fuel siphoned"
     ]
    }
   ]
  },
  {
   "code": "CRM-08",
   "sector": "CRM",
   "name": "Compound Intrusion",
   "definition": "Unauthorised entry into a guarded compound (often NGO/UN).",
   "tactics": [
    {
     "code": "CRM-08-01",
     "name": "Attempted intrusion",
     "definition": "Intruders detected or repelled before entry.",
     "keywords": [
      "attempted intrusion",
      "intruders repelled"
     ]
    },
    {
     "code": "CRM-08-02",
     "name": "Intrusion with theft",
     "definition": "Intruders enter and steal.",
     "keywords": [
      "intruders stole",
      "compound intrusion"
     ]
    },
    {
     "code": "CRM-08-03",
     "name": "Intrusion with violence",
     "definition": "Intruders enter and assault staff or guards.",
     "keywords": [
      "intruders attacked guard"
     ]
    }
   ]
  },
  {
   "code": "CRM-09",
   "sector": "CRM",
   "name": "Kidnapping",
   "definition": "Abduction for criminal purposes.",
   "tactics": [
    {
     "code": "CRM-09-01",
     "name": "Kidnap for ransom",
     "definition": "Abduction with a ransom demand.",
     "keywords": [
      "ransom",
      "kidnappers demanded"
     ]
    },
    {
     "code": "CRM-09-02",
     "name": "Static abduction",
     "definition": "Taken from a home, compound or workplace.",
     "keywords": [
      "abducted from home",
      "kidnapped from village",
      "taken from compound"
     ]
    },
    {
     "code": "CRM-09-03",
     "name": "Transit / highway abduction",
     "definition": "Taken from a vehicle or road.",
     "keywords": [
      "abducted on highway",
      "kidnapped travellers",
      "passengers kidnapped"
     ]
    },
    {
     "code": "CRM-09-04",
     "name": "Mass abduction",
     "definition": "Many people taken at once.",
     "keywords": [
      "mass abduction",
      "dozens abducted",
      "schoolchildren kidnapped"
     ]
    },
    {
     "code": "CRM-09-05",
     "name": "Child abduction / trafficking",
     "definition": "Child taken for sale, labour or exploitation.",
     "keywords": [
      "child abducted",
      "child stolen",
      "child trafficking"
     ]
    },
    {
     "code": "CRM-09-06",
     "name": "Express kidnapping",
     "definition": "Short abduction to empty accounts / mobile money.",
     "keywords": [
      "forced to withdraw",
      "mobile money transfer under duress"
     ]
    }
   ]
  },
  {
   "code": "CRM-10",
   "sector": "CRM",
   "name": "Armed Banditry",
   "definition": "Organised armed gangs attacking communities and roads for gain (e.g. NW Nigeria bandits).",
   "tactics": [
    {
     "code": "CRM-10-01",
     "name": "Village raid",
     "definition": "Gang raids a settlement to loot, kill or abduct.",
     "keywords": [
      "bandits raided",
      "attacked village"
     ]
    },
    {
     "code": "CRM-10-02",
     "name": "Highway banditry / roadblock robbery",
     "definition": "Road blocked and travellers robbed.",
     "keywords": [
      "highway banditry",
      "bandits blocked road"
     ]
    },
    {
     "code": "CRM-10-03",
     "name": "Levies on communities",
     "definition": "Gang imposes 'taxes' on villages or farmers.",
     "keywords": [
      "bandit levy",
      "protection fee"
     ]
    },
    {
     "code": "CRM-10-04",
     "name": "Cattle rustling",
     "definition": "Commercial-scale livestock theft by armed gangs.",
     "keywords": [
      "cattle rustling",
      "rustlers"
     ]
    }
   ]
  },
  {
   "code": "CRM-11",
   "sector": "CRM",
   "name": "Sexual & Gender-Based Violence",
   "definition": "Sexual and gender-based violence outside armed conflict.",
   "tactics": [
    {
     "code": "CRM-11-01",
     "name": "Rape / sexual assault",
     "definition": "Rape or sexual assault of an adult.",
     "keywords": [
      "raped",
      "rape",
      "sexual assault",
      "sexually assaulted"
     ]
    },
    {
     "code": "CRM-11-02",
     "name": "Defilement / child sexual abuse",
     "definition": "Sexual abuse of a minor.",
     "keywords": [
      "defilement",
      "defiled",
      "child sexual abuse"
     ]
    },
    {
     "code": "CRM-11-03",
     "name": "FGM",
     "definition": "Female genital mutilation.",
     "keywords": [
      "FGM",
      "female genital mutilation",
      "circumcision of girls"
     ]
    },
    {
     "code": "CRM-11-04",
     "name": "Domestic violence",
     "definition": "Violence by a partner or family member.",
     "keywords": [
      "domestic violence",
      "wife beating"
     ]
    },
    {
     "code": "CRM-11-05",
     "name": "Forced / child marriage",
     "definition": "Marriage by force or of a minor.",
     "keywords": [
      "child marriage",
      "forced marriage"
     ]
    },
    {
     "code": "CRM-11-06",
     "name": "Sexual exploitation / trafficking",
     "definition": "Trafficking for sexual exploitation.",
     "keywords": [
      "sex trafficking",
      "sexual exploitation"
     ]
    }
   ]
  },
  {
   "code": "CRM-12",
   "sector": "CRM",
   "name": "Arson & Vandalism",
   "definition": "Deliberate damage to property for non-political reasons.",
   "tactics": [
    {
     "code": "CRM-12-01",
     "name": "Arson",
     "definition": "Property set on fire.",
     "keywords": [
      "arson",
      "set on fire"
     ]
    },
    {
     "code": "CRM-12-02",
     "name": "Vandalism",
     "definition": "Property damaged.",
     "keywords": [
      "vandalised"
     ]
    },
    {
     "code": "CRM-12-03",
     "name": "Sabotage of infrastructure",
     "definition": "Damage to pipelines, cables, rail for gain.",
     "keywords": [
      "sabotage",
      "destroyed bridge",
      "cut power line",
      "destroyed telecom mast"
     ]
    }
   ]
  },
  {
   "code": "CRM-13",
   "sector": "CRM",
   "name": "Trafficking & Smuggling",
   "definition": "Illicit movement or trade of goods or people.",
   "tactics": [
    {
     "code": "CRM-13-01",
     "name": "Narcotics",
     "definition": "Drug trafficking.",
     "keywords": [
      "drugs seized",
      "narcotics",
      "cannabis",
      "heroin",
      "cocaine",
      "khat"
     ]
    },
    {
     "code": "CRM-13-02",
     "name": "Human trafficking",
     "definition": "Trafficking of people.",
     "keywords": [
      "human trafficking",
      "trafficked"
     ]
    },
    {
     "code": "CRM-13-03",
     "name": "Migrant smuggling",
     "definition": "Smuggling of migrants.",
     "keywords": [
      "smuggled migrants"
     ]
    },
    {
     "code": "CRM-13-04",
     "name": "Arms trafficking",
     "definition": "Weapons trafficking.",
     "keywords": [
      "arms smuggling",
      "weapons trafficking"
     ]
    },
    {
     "code": "CRM-13-05",
     "name": "Wildlife / poaching",
     "definition": "Poaching or wildlife trafficking.",
     "keywords": [
      "poaching",
      "ivory",
      "rhino horn",
      "pangolin"
     ]
    },
    {
     "code": "CRM-13-06",
     "name": "Illegal mining",
     "definition": "Unlicensed mining.",
     "keywords": [
      "illegal mining",
      "galamsey"
     ]
    },
    {
     "code": "CRM-13-07",
     "name": "Fuel smuggling / oil bunkering",
     "definition": "Fuel smuggling or crude-oil theft.",
     "keywords": [
      "oil bunkering",
      "illegal refinery",
      "fuel smuggling"
     ]
    },
    {
     "code": "CRM-13-08",
     "name": "Contraband goods",
     "definition": "Other smuggled or illegal goods.",
     "keywords": [
      "contraband"
     ]
    }
   ]
  },
  {
   "code": "CRM-14",
   "sector": "CRM",
   "name": "Intimidation & Extortion",
   "definition": "Threats or demands for money by criminals.",
   "tactics": [
    {
     "code": "CRM-14-01",
     "name": "Verbal threat",
     "definition": "Threat in person or by phone.",
     "keywords": [
      "threatened",
      "warned"
     ]
    },
    {
     "code": "CRM-14-02",
     "name": "Written / online threat",
     "definition": "Letter, SMS or social-media threat.",
     "keywords": [
      "threatening message",
      "online threat"
     ]
    },
    {
     "code": "CRM-14-03",
     "name": "Extortion / protection racket",
     "definition": "Payment demanded under threat.",
     "keywords": [
      "extortion",
      "protection money"
     ]
    },
    {
     "code": "CRM-14-04",
     "name": "Impersonation of officials",
     "definition": "Criminals posing as police, officials or NGO staff.",
     "keywords": [
      "posed as police",
      "fake officials"
     ]
    }
   ]
  },
  {
   "code": "CRM-15",
   "sector": "CRM",
   "name": "Fraud & Cybercrime",
   "definition": "Financial or computer-based crime.",
   "tactics": [
    {
     "code": "CRM-15-01",
     "name": "Cybercrime / hacking",
     "definition": "Hacking, phishing, data theft.",
     "keywords": [
      "hacked",
      "phishing",
      "cybercrime"
     ]
    },
    {
     "code": "CRM-15-02",
     "name": "Mobile money / financial fraud",
     "definition": "Fraud via mobile money or banks.",
     "keywords": [
      "fraud",
      "mobile money fraud"
     ]
    },
    {
     "code": "CRM-15-03",
     "name": "Counterfeiting",
     "definition": "Fake currency or goods.",
     "keywords": [
      "counterfeit",
      "fake currency"
     ]
    }
   ]
  },
  {
   "code": "CRM-16",
   "sector": "CRM",
   "name": "Gang & Cult Violence",
   "definition": "Violence between or by organised gangs and cults.",
   "tactics": [
    {
     "code": "CRM-16-01",
     "name": "Gang clash",
     "definition": "Fight between gangs (e.g. Juba youth gangs).",
     "keywords": [
      "gang fight",
      "rival gangs"
     ]
    },
    {
     "code": "CRM-16-02",
     "name": "Cult clash",
     "definition": "Fight between cults (e.g. Nigeria campus/street cults).",
     "keywords": [
      "cult clash",
      "cultists"
     ]
    },
    {
     "code": "CRM-16-03",
     "name": "Gang attack on public",
     "definition": "Gang attacks bystanders or a neighbourhood.",
     "keywords": [
      "gang attacked residents"
     ]
    }
   ]
  },
  {
   "code": "CRM-17",
   "sector": "CRM",
   "name": "Maritime Crime",
   "definition": "Crime at sea or on inland waters.",
   "tactics": [
    {
     "code": "CRM-17-01",
     "name": "Piracy – hijack",
     "definition": "Vessel and crew seized for ransom.",
     "keywords": [
      "pirates hijacked"
     ]
    },
    {
     "code": "CRM-17-02",
     "name": "Armed robbery at sea",
     "definition": "Vessel boarded and robbed.",
     "keywords": [
      "armed robbery at sea",
      "boarded and robbed"
     ]
    },
    {
     "code": "CRM-17-03",
     "name": "Attempted boarding",
     "definition": "Approach or attempted boarding repelled.",
     "keywords": [
      "attempted boarding"
     ]
    }
   ]
  },
  {
   "code": "COM-01",
   "sector": "COM",
   "name": "Cattle Raid",
   "definition": "Raid by one community on another's livestock. Code clashes during pursuit as Inter-communal Clash.",
   "tactics": [
    {
     "code": "COM-01-01",
     "name": "Firearm raid",
     "definition": "Livestock taken with firearms.",
     "keywords": [
      "cattle raid",
      "raided cattle",
      "raiders"
     ]
    },
    {
     "code": "COM-01-02",
     "name": "Raid with killings",
     "definition": "Raid in which people are killed.",
     "keywords": [
      "cattle raid killed"
     ]
    },
    {
     "code": "COM-01-03",
     "name": "Retaliatory raid",
     "definition": "Raid in revenge for an earlier raid.",
     "keywords": [
      "revenge raid",
      "retaliatory attack"
     ]
    },
    {
     "code": "COM-01-04",
     "name": "Raid with abduction",
     "definition": "Women or children taken during a raid.",
     "keywords": [
      "children abducted in raid"
     ]
    },
    {
     "code": "COM-01-05",
     "name": "Pursuit / recovery of raided cattle",
     "definition": "Owners or youth pursue raiders.",
     "keywords": [
      "pursued raiders",
      "tracked stolen cattle"
     ]
    }
   ]
  },
  {
   "code": "COM-02",
   "sector": "COM",
   "name": "Inter-communal Clash",
   "definition": "Two-sided fighting between communities. Record the cause in 'Conflict driver'.",
   "tactics": [
    {
     "code": "COM-02-01",
     "name": "Firearm clash",
     "definition": "Fighting with firearms.",
     "keywords": [
      "communal clashes",
      "intercommunal fighting",
      "clashed"
     ]
    },
    {
     "code": "COM-02-02",
     "name": "Bladed / traditional weapons clash",
     "definition": "Spears, machetes, clubs, bows.",
     "keywords": [
      "spears",
      "machetes",
      "bows and arrows",
      "clash"
     ]
    },
    {
     "code": "COM-02-03",
     "name": "Age-set clash",
     "definition": "Clash between or within age-sets (e.g. Kurenen, Lango).",
     "keywords": [
      "age-set",
      "age set clash"
     ]
    },
    {
     "code": "COM-02-04",
     "name": "Clan militia fighting",
     "definition": "Fighting between clan or sub-clan militias.",
     "keywords": [
      "clan fighting",
      "clan militias clashed"
     ]
    }
   ]
  },
  {
   "code": "COM-03",
   "sector": "COM",
   "name": "Attack on Settlement",
   "definition": "One-sided attack by a community on another's village or cattle camp.",
   "tactics": [
    {
     "code": "COM-03-01",
     "name": "Village / cattle-camp raid",
     "definition": "Armed attack on a village or camp.",
     "keywords": [
      "attacked cattle camp",
      "raided village"
     ]
    },
    {
     "code": "COM-03-02",
     "name": "Burning of homes",
     "definition": "Homes and granaries burned.",
     "keywords": [
      "homes burned",
      "houses torched"
     ]
    },
    {
     "code": "COM-03-03",
     "name": "Massacre",
     "definition": "Mass killing of members of another community.",
     "keywords": [
      "massacre"
     ]
    }
   ]
  },
  {
   "code": "COM-04",
   "sector": "COM",
   "name": "Revenge / Targeted Killing",
   "definition": "Killing of a member of another community in revenge or as a selected target.",
   "tactics": [
    {
     "code": "COM-04-01",
     "name": "Firearm",
     "definition": "Victim shot.",
     "keywords": [
      "shot",
      "shot dead",
      "gunshot"
     ]
    },
    {
     "code": "COM-04-02",
     "name": "Bladed weapon",
     "definition": "Knife, spear or machete.",
     "keywords": [
      "stabbed",
      "knife",
      "machete",
      "spear"
     ]
    }
   ]
  },
  {
   "code": "COM-05",
   "sector": "COM",
   "name": "Abduction",
   "definition": "Abduction between communities.",
   "tactics": [
    {
     "code": "COM-05-01",
     "name": "Abduction of women / children",
     "definition": "Women or children taken (e.g. South Sudan, Jonglei/GPAA).",
     "keywords": [
      "women and children abducted",
      "children taken during raid"
     ]
    },
    {
     "code": "COM-05-02",
     "name": "Abduction of herders / travellers",
     "definition": "Herders or travellers taken.",
     "keywords": [
      "herders abducted",
      "travellers abducted"
     ]
    }
   ]
  },
  {
   "code": "COM-06",
   "sector": "COM",
   "name": "Roadside Ambush",
   "definition": "Communal ambush on travellers or herders identified by community.",
   "tactics": [
    {
     "code": "COM-06-01",
     "name": "Ambush on travellers",
     "definition": "Vehicles or people on a road attacked.",
     "keywords": [
      "travellers ambushed"
     ]
    },
    {
     "code": "COM-06-02",
     "name": "Ambush on herders",
     "definition": "Herders attacked in grazing areas.",
     "keywords": [
      "herders ambushed"
     ]
    }
   ]
  },
  {
   "code": "COM-07",
   "sector": "COM",
   "name": "Intimidation & Displacement",
   "definition": "Threats and pressure between communities.",
   "tactics": [
    {
     "code": "COM-07-01",
     "name": "Threat / ultimatum",
     "definition": "Threat to attack or demand to leave.",
     "keywords": [
      "ultimatum"
     ]
    },
    {
     "code": "COM-07-02",
     "name": "Forced displacement",
     "definition": "Community forced out of an area.",
     "keywords": [
      "displaced",
      "forced to flee"
     ]
    },
    {
     "code": "COM-07-03",
     "name": "Blockade of routes / markets",
     "definition": "Access to roads, water or markets blocked.",
     "keywords": [
      "blocked road",
      "market closed"
     ]
    }
   ]
  },
  {
   "code": "COM-08",
   "sector": "COM",
   "name": "Peace & Reconciliation",
   "definition": "Non-violent conflict-resolution events. Severity 0.",
   "tactics": [
    {
     "code": "COM-08-01",
     "name": "Peace conference / dialogue",
     "definition": "Meeting between communities or leaders.",
     "keywords": [
      "peace conference",
      "dialogue",
      "reconciliation meeting"
     ]
    },
    {
     "code": "COM-08-02",
     "name": "Compensation / blood money",
     "definition": "Payment to settle killings or raids.",
     "keywords": [
      "blood money",
      "compensation"
     ]
    },
    {
     "code": "COM-08-03",
     "name": "Return of livestock / abductees",
     "definition": "Raided cattle or abductees returned.",
     "keywords": [
      "returned cattle",
      "returned abductees"
     ]
    },
    {
     "code": "COM-08-04",
     "name": "Communal disarmament",
     "definition": "Community hands in weapons.",
     "keywords": [
      "handed over weapons"
     ]
    }
   ]
  },
  {
   "code": "POL-01",
   "sector": "POL",
   "name": "Civil Unrest",
   "definition": "Public protest and disorder.",
   "tactics": [
    {
     "code": "POL-01-01",
     "name": "Peaceful protest / demonstration",
     "definition": "Non-violent gathering.",
     "keywords": [
      "protest",
      "demonstration",
      "march"
     ]
    },
    {
     "code": "POL-01-02",
     "name": "Violent protest / riot",
     "definition": "Protesters use violence or damage property.",
     "keywords": [
      "riot",
      "violent protest",
      "protesters burned"
     ]
    },
    {
     "code": "POL-01-03",
     "name": "Strike / industrial action",
     "definition": "Workers or traders strike.",
     "keywords": [
      "strike",
      "industrial action"
     ]
    },
    {
     "code": "POL-01-04",
     "name": "Road blockade by protesters",
     "definition": "Protesters block roads.",
     "keywords": [
      "protesters blocked road"
     ]
    },
    {
     "code": "POL-01-05",
     "name": "Looting during unrest",
     "definition": "Looting linked to protest or riot.",
     "keywords": [
      "looting during protests"
     ]
    },
    {
     "code": "POL-01-06",
     "name": "Sit-in / occupation",
     "definition": "Protesters occupy a building or site.",
     "keywords": [
      "sit-in"
     ]
    }
   ]
  },
  {
   "code": "POL-02",
   "sector": "POL",
   "name": "Political Violence",
   "definition": "Violence linked to politics, parties or elections.",
   "tactics": [
    {
     "code": "POL-02-01",
     "name": "Attack on politician / candidate",
     "definition": "Attack on a politician or candidate.",
     "keywords": [
      "politician attacked",
      "candidate attacked"
     ]
    },
    {
     "code": "POL-02-02",
     "name": "Attack on party office / rally",
     "definition": "Attack on party premises or a rally.",
     "keywords": [
      "rally attacked",
      "party office attacked"
     ]
    },
    {
     "code": "POL-02-03",
     "name": "Clash between party supporters",
     "definition": "Fighting between supporters.",
     "keywords": [
      "supporters clashed"
     ]
    },
    {
     "code": "POL-02-04",
     "name": "Election-related violence",
     "definition": "Violence at polling stations or over results.",
     "keywords": [
      "election violence",
      "polling station"
     ]
    },
    {
     "code": "POL-02-05",
     "name": "Assassination of official",
     "definition": "Killing of an official for political reasons.",
     "keywords": [
      "official assassinated"
     ]
    }
   ]
  },
  {
   "code": "POL-03",
   "sector": "POL",
   "name": "State Repression",
   "definition": "State action to suppress political activity.",
   "tactics": [
    {
     "code": "POL-03-01",
     "name": "Protest dispersal – non-lethal",
     "definition": "Tear gas, water cannon, batons.",
     "keywords": [
      "tear gas",
      "water cannon"
     ]
    },
    {
     "code": "POL-03-02",
     "name": "Protest dispersal – live fire",
     "definition": "Live ammunition used on protesters.",
     "keywords": [
      "live rounds on protesters"
     ]
    },
    {
     "code": "POL-03-03",
     "name": "Arrest of opposition / activists / journalists",
     "definition": "Political arrests.",
     "keywords": [
      "opposition leader arrested",
      "journalist arrested",
      "activist arrested"
     ]
    },
    {
     "code": "POL-03-04",
     "name": "Ban on assembly / curfew",
     "definition": "Ban on rallies or political curfew.",
     "keywords": [
      "ban on rallies"
     ]
    },
    {
     "code": "POL-03-05",
     "name": "Internet / media shutdown",
     "definition": "Internet cut or media closed.",
     "keywords": [
      "internet shutdown",
      "media closed"
     ]
    },
    {
     "code": "POL-03-06",
     "name": "Abduction / disappearance of critics",
     "definition": "Critics taken by unknown or state agents.",
     "keywords": [
      "critic abducted",
      "activist disappeared"
     ]
    }
   ]
  },
  {
   "code": "POL-04",
   "sector": "POL",
   "name": "Political Development",
   "definition": "Non-violent political events that change the operating environment. Severity 0–1.",
   "tactics": [
    {
     "code": "POL-04-01",
     "name": "Coup / attempted coup",
     "definition": "Unconstitutional seizure of power.",
     "keywords": [
      "coup",
      "coup attempt",
      "seized power"
     ]
    },
    {
     "code": "POL-04-02",
     "name": "Mutiny",
     "definition": "Military revolt with political aims.",
     "keywords": [
      "mutiny",
      "mutinied"
     ]
    },
    {
     "code": "POL-04-03",
     "name": "Election / referendum",
     "definition": "Vote held, results announced.",
     "keywords": [
      "election",
      "referendum",
      "results announced"
     ]
    },
    {
     "code": "POL-04-04",
     "name": "Government formation / reshuffle",
     "definition": "Cabinet or administration changes.",
     "keywords": [
      "cabinet reshuffle",
      "new government"
     ]
    },
    {
     "code": "POL-04-05",
     "name": "Peace agreement / ceasefire",
     "definition": "Agreement signed or ceasefire declared.",
     "keywords": [
      "ceasefire",
      "peace agreement signed"
     ]
    },
    {
     "code": "POL-04-06",
     "name": "Ceasefire violation",
     "definition": "Reported breach of a ceasefire.",
     "keywords": [
      "ceasefire violation"
     ]
    },
    {
     "code": "POL-04-07",
     "name": "Defection of political figures",
     "definition": "Politician switches side.",
     "keywords": [
      "defected to opposition"
     ]
    },
    {
     "code": "POL-04-08",
     "name": "Sanctions / designation",
     "definition": "Sanctions or terrorist designation.",
     "keywords": [
      "sanctions",
      "designated terrorist"
     ]
    },
    {
     "code": "POL-04-09",
     "name": "Diplomatic incident",
     "definition": "Expulsion, border dispute, diplomatic row.",
     "keywords": [
      "expelled ambassador",
      "diplomatic row"
     ]
    },
    {
     "code": "POL-04-10",
     "name": "Constitutional / legal change",
     "definition": "New law or constitutional change with security impact.",
     "keywords": [
      "new law",
      "constitutional amendment"
     ]
    }
   ]
  },
  {
   "code": "ACC-01",
   "sector": "ACC",
   "name": "Road Traffic Accident",
   "definition": "Accident involving road vehicles.",
   "tactics": [
    {
     "code": "ACC-01-01",
     "name": "Vehicle collision",
     "definition": "Collision between vehicles.",
     "keywords": [
      "road accident",
      "collision",
      "crash"
     ]
    },
    {
     "code": "ACC-01-02",
     "name": "Vehicle–pedestrian",
     "definition": "Pedestrian hit.",
     "keywords": [
      "knocked down",
      "pedestrian hit"
     ]
    },
    {
     "code": "ACC-01-03",
     "name": "Motorcycle / boda-boda",
     "definition": "Motorcycle or tuk-tuk involved.",
     "keywords": [
      "motorcycle accident",
      "boda boda crash"
     ]
    },
    {
     "code": "ACC-01-04",
     "name": "Vehicle overturn",
     "definition": "Single vehicle overturns or leaves the road.",
     "keywords": [
      "overturned",
      "veered off road"
     ]
    },
    {
     "code": "ACC-01-05",
     "name": "Fuel tanker accident / explosion",
     "definition": "Tanker crash, spill or explosion.",
     "keywords": [
      "tanker explosion",
      "fuel tanker overturned"
     ]
    }
   ]
  },
  {
   "code": "ACC-02",
   "sector": "ACC",
   "name": "Aviation Accident",
   "definition": "Accident involving aircraft.",
   "tactics": [
    {
     "code": "ACC-02-01",
     "name": "Plane crash",
     "definition": "Fixed-wing crash.",
     "keywords": [
      "plane crash"
     ]
    },
    {
     "code": "ACC-02-02",
     "name": "Helicopter crash",
     "definition": "Helicopter crash.",
     "keywords": [
      "helicopter crash"
     ]
    },
    {
     "code": "ACC-02-03",
     "name": "Emergency / runway incident",
     "definition": "Emergency landing or runway excursion.",
     "keywords": [
      "emergency landing",
      "skidded off runway"
     ]
    }
   ]
  },
  {
   "code": "ACC-03",
   "sector": "ACC",
   "name": "Water Transport Accident",
   "definition": "Accident on sea, lake or river.",
   "tactics": [
    {
     "code": "ACC-03-01",
     "name": "Boat capsizing",
     "definition": "Boat capsizes or sinks.",
     "keywords": [
      "boat capsized"
     ]
    },
    {
     "code": "ACC-03-02",
     "name": "Drowning",
     "definition": "Person drowns (non-vessel).",
     "keywords": [
      "drowned"
     ]
    },
    {
     "code": "ACC-03-03",
     "name": "Ferry / vessel accident",
     "definition": "Ferry or ship accident.",
     "keywords": [
      "ferry accident"
     ]
    }
   ]
  },
  {
   "code": "ACC-04",
   "sector": "ACC",
   "name": "Rail Accident",
   "definition": "Train accident.",
   "tactics": [
    {
     "code": "ACC-04-01",
     "name": "Derailment / collision",
     "definition": "Train derails or collides.",
     "keywords": [
      "train derailed"
     ]
    }
   ]
  },
  {
   "code": "ACC-05",
   "sector": "ACC",
   "name": "Fire & Explosion",
   "definition": "Accidental fire or explosion.",
   "tactics": [
    {
     "code": "ACC-05-01",
     "name": "Residential fire",
     "definition": "House or shelter fire (incl. IDP camps).",
     "keywords": [
      "house fire",
      "fire gutted"
     ]
    },
    {
     "code": "ACC-05-02",
     "name": "Market / commercial fire",
     "definition": "Market, shop or warehouse fire.",
     "keywords": [
      "market fire"
     ]
    },
    {
     "code": "ACC-05-03",
     "name": "Industrial fire",
     "definition": "Factory or depot fire.",
     "keywords": [
      "factory fire"
     ]
    },
    {
     "code": "ACC-05-04",
     "name": "Gas / fuel explosion",
     "definition": "Gas cylinder, fuel or tanker explosion.",
     "keywords": [
      "gas explosion",
      "cylinder exploded"
     ]
    },
    {
     "code": "ACC-05-05",
     "name": "Electrical fault / electrocution",
     "definition": "Fire or death from electricity.",
     "keywords": [
      "electrocuted",
      "electrical fault"
     ]
    }
   ]
  },
  {
   "code": "ACC-06",
   "sector": "ACC",
   "name": "Explosive Remnants of War",
   "definition": "Unintended detonation of old ordnance.",
   "tactics": [
    {
     "code": "ACC-06-01",
     "name": "UXO detonation",
     "definition": "Unexploded ordnance detonates.",
     "keywords": [
      "unexploded ordnance exploded",
      "UXO"
     ]
    },
    {
     "code": "ACC-06-02",
     "name": "Legacy landmine",
     "definition": "Old landmine detonates.",
     "keywords": [
      "old landmine"
     ]
    },
    {
     "code": "ACC-06-03",
     "name": "Ammunition depot explosion",
     "definition": "Explosion at an arms depot.",
     "keywords": [
      "arms depot explosion"
     ]
    }
   ]
  },
  {
   "code": "ACC-07",
   "sector": "ACC",
   "name": "Structural & Industrial",
   "definition": "Collapse, crush and industrial accidents.",
   "tactics": [
    {
     "code": "ACC-07-01",
     "name": "Building / infrastructure collapse",
     "definition": "Building, bridge or structure collapses.",
     "keywords": [
      "building collapsed"
     ]
    },
    {
     "code": "ACC-07-02",
     "name": "Mine collapse",
     "definition": "Artisanal or commercial mine collapses.",
     "keywords": [
      "mine collapsed"
     ]
    },
    {
     "code": "ACC-07-03",
     "name": "Stampede / crowd crush",
     "definition": "People crushed in a crowd.",
     "keywords": [
      "stampede"
     ]
    },
    {
     "code": "ACC-07-04",
     "name": "Machinery / elevator",
     "definition": "Accident with machinery or lift.",
     "keywords": [
      "elevator",
      "machinery accident"
     ]
    }
   ]
  },
  {
   "code": "ACC-08",
   "sector": "ACC",
   "name": "Firearm Accident",
   "definition": "Unintentional discharge by a civilian.",
   "tactics": [
    {
     "code": "ACC-08-01",
     "name": "Accidental discharge",
     "definition": "Weapon fired by accident.",
     "keywords": [
      "accidental discharge",
      "gun went off accidentally"
     ]
    }
   ]
  },
  {
   "code": "ACC-09",
   "sector": "ACC",
   "name": "Wildlife Incident",
   "definition": "Attack by wild animals.",
   "tactics": [
    {
     "code": "ACC-09-01",
     "name": "Animal attack",
     "definition": "Person attacked by an animal (elephant, hippo, crocodile, snake).",
     "keywords": [
      "elephant",
      "crocodile",
      "hippo",
      "snakebite"
     ]
    }
   ]
  },
  {
   "code": "NAT-01",
   "sector": "NAT",
   "name": "Hydrological",
   "definition": "Water-related hazards.",
   "tactics": [
    {
     "code": "NAT-01-01",
     "name": "Flood",
     "definition": "Riverine or seasonal flooding.",
     "keywords": [
      "floods",
      "flooding"
     ]
    },
    {
     "code": "NAT-01-02",
     "name": "Flash flood",
     "definition": "Sudden flooding after heavy rain.",
     "keywords": [
      "flash flood"
     ]
    },
    {
     "code": "NAT-01-03",
     "name": "Landslide / mudslide",
     "definition": "Earth or mud slides.",
     "keywords": [
      "landslide",
      "mudslide"
     ]
    }
   ]
  },
  {
   "code": "NAT-02",
   "sector": "NAT",
   "name": "Meteorological",
   "definition": "Weather hazards.",
   "tactics": [
    {
     "code": "NAT-02-01",
     "name": "Storm / strong winds / cyclone",
     "definition": "Windstorm or tropical cyclone.",
     "keywords": [
      "storm",
      "cyclone",
      "strong winds"
     ]
    },
    {
     "code": "NAT-02-02",
     "name": "Heavy rain",
     "definition": "Damaging rainfall without major flooding.",
     "keywords": [
      "heavy rains"
     ]
    },
    {
     "code": "NAT-02-03",
     "name": "Lightning",
     "definition": "Lightning strike.",
     "keywords": [
      "lightning"
     ]
    },
    {
     "code": "NAT-02-04",
     "name": "Sand / dust storm",
     "definition": "Sand or dust storm.",
     "keywords": [
      "sandstorm",
      "dust storm"
     ]
    },
    {
     "code": "NAT-02-05",
     "name": "Heatwave",
     "definition": "Extreme heat.",
     "keywords": [
      "heatwave"
     ]
    }
   ]
  },
  {
   "code": "NAT-03",
   "sector": "NAT",
   "name": "Geophysical",
   "definition": "Earth hazards.",
   "tactics": [
    {
     "code": "NAT-03-01",
     "name": "Earthquake / tremor",
     "definition": "Seismic event.",
     "keywords": [
      "earthquake",
      "tremor"
     ]
    },
    {
     "code": "NAT-03-02",
     "name": "Volcanic eruption",
     "definition": "Eruption (e.g. Nyiragongo).",
     "keywords": [
      "volcano",
      "eruption"
     ]
    }
   ]
  },
  {
   "code": "NAT-04",
   "sector": "NAT",
   "name": "Climatological",
   "definition": "Slow-onset and fire hazards.",
   "tactics": [
    {
     "code": "NAT-04-01",
     "name": "Drought",
     "definition": "Rain failure / drought declaration.",
     "keywords": [
      "drought"
     ]
    },
    {
     "code": "NAT-04-02",
     "name": "Wildfire / bushfire",
     "definition": "Uncontrolled vegetation fire.",
     "keywords": [
      "wildfire",
      "bushfire"
     ]
    }
   ]
  },
  {
   "code": "NAT-05",
   "sector": "NAT",
   "name": "Biological (non-human)",
   "definition": "Pests and animal disease.",
   "tactics": [
    {
     "code": "NAT-05-01",
     "name": "Locust / pest infestation",
     "definition": "Desert locust or crop pests.",
     "keywords": [
      "locusts"
     ]
    },
    {
     "code": "NAT-05-02",
     "name": "Livestock disease outbreak",
     "definition": "Animal disease affecting livelihoods.",
     "keywords": [
      "livestock disease",
      "anthrax in cattle"
     ]
    }
   ]
  },
  {
   "code": "HLT-01",
   "sector": "HLT",
   "name": "Disease Outbreak",
   "definition": "Outbreak or case of a notifiable human disease.",
   "tactics": [
    {
     "code": "HLT-01-01",
     "name": "Cholera / AWD",
     "definition": "Cholera or acute watery diarrhoea.",
     "keywords": [
      "cholera",
      "acute watery diarrhoea"
     ]
    },
    {
     "code": "HLT-01-02",
     "name": "Measles",
     "definition": "Measles.",
     "keywords": [
      "measles"
     ]
    },
    {
     "code": "HLT-01-03",
     "name": "Ebola / Marburg (VHF)",
     "definition": "Viral haemorrhagic fever.",
     "keywords": [
      "Ebola",
      "Marburg",
      "haemorrhagic fever"
     ]
    },
    {
     "code": "HLT-01-04",
     "name": "Mpox",
     "definition": "Mpox (monkeypox).",
     "keywords": [
      "mpox",
      "monkeypox"
     ]
    },
    {
     "code": "HLT-01-05",
     "name": "Lassa fever",
     "definition": "Lassa fever.",
     "keywords": [
      "Lassa"
     ]
    },
    {
     "code": "HLT-01-06",
     "name": "COVID-19",
     "definition": "COVID-19.",
     "keywords": [
      "COVID",
      "coronavirus"
     ]
    },
    {
     "code": "HLT-01-07",
     "name": "Meningitis",
     "definition": "Meningitis.",
     "keywords": [
      "meningitis"
     ]
    },
    {
     "code": "HLT-01-08",
     "name": "Diphtheria",
     "definition": "Diphtheria.",
     "keywords": [
      "diphtheria"
     ]
    },
    {
     "code": "HLT-01-09",
     "name": "Polio",
     "definition": "Polio (incl. cVDPV).",
     "keywords": [
      "polio",
      "cVDPV"
     ]
    },
    {
     "code": "HLT-01-10",
     "name": "Dengue / chikungunya",
     "definition": "Arboviral disease.",
     "keywords": [
      "dengue",
      "chikungunya"
     ]
    },
    {
     "code": "HLT-01-11",
     "name": "Anthrax",
     "definition": "Anthrax.",
     "keywords": [
      "anthrax"
     ]
    },
    {
     "code": "HLT-01-12",
     "name": "Rift Valley / yellow fever",
     "definition": "Rift Valley fever or yellow fever.",
     "keywords": [
      "Rift Valley fever",
      "yellow fever"
     ]
    },
    {
     "code": "HLT-01-13",
     "name": "Unknown illness",
     "definition": "Unidentified disease cluster.",
     "keywords": [
      "unknown disease",
      "mysterious illness"
     ]
    }
   ]
  },
  {
   "code": "HLT-02",
   "sector": "HLT",
   "name": "Public Health Measure",
   "definition": "Government health response that affects movement or operations.",
   "tactics": [
    {
     "code": "HLT-02-01",
     "name": "Lockdown / movement restriction",
     "definition": "Lockdown or restriction.",
     "keywords": [
      "lockdown"
     ]
    },
    {
     "code": "HLT-02-02",
     "name": "Quarantine / isolation order",
     "definition": "Quarantine order.",
     "keywords": [
      "quarantine"
     ]
    },
    {
     "code": "HLT-02-03",
     "name": "Vaccination campaign",
     "definition": "Mass vaccination.",
     "keywords": [
      "vaccination campaign"
     ]
    },
    {
     "code": "HLT-02-04",
     "name": "Travel / border health restriction",
     "definition": "Border screening or closure.",
     "keywords": [
      "border closed over outbreak"
     ]
    }
   ]
  },
  {
   "code": "HLT-03",
   "sector": "HLT",
   "name": "Food & Nutrition Crisis",
   "definition": "Food insecurity events.",
   "tactics": [
    {
     "code": "HLT-03-01",
     "name": "Famine / IPC 5 declaration",
     "definition": "Famine or catastrophe classification.",
     "keywords": [
      "famine",
      "IPC 5"
     ]
    },
    {
     "code": "HLT-03-02",
     "name": "Acute malnutrition spike",
     "definition": "Sharp rise in malnutrition.",
     "keywords": [
      "malnutrition"
     ]
    }
   ]
  }
 ],
 "actors": [
  {
   "code": "AOG-A001",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Al-Shabaab (HSM)",
   "aliases": [
    "al-Shabaab",
    "Harakat al-Shabaab al-Mujahideen",
    "HSM",
    "HASM (UN usage)",
    "Shabaab"
   ],
   "pattern": "SHA+BA+B|SHAABAB|^HASM$",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia, Kenya, Ethiopia border",
   "usFto": "2008-03-18",
   "ukProscribed": true,
   "status": "Active",
   "notes": "AQ affiliate (Harakat al-Shabaab al-Mujahideen). 'HASM' in UN reporting. Code Kenyan cells here too; note sub-unit in details."
  },
  {
   "code": "AOG-A002",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Al-Shabaab – Jaysh Ayman",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya (Lamu/Boni forest), Somalia Lower Juba",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Al-Shabaab unit for Kenya operations. Optional sub-actor."
  },
  {
   "code": "AOG-A003",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "JNIM",
   "aliases": [
    "Jama'at Nusrat al-Islam wal-Muslimin",
    "GSIM",
    "Katiba Macina",
    "Ansarul Islam"
   ],
   "pattern": "JNIM",
   "generic": false,
   "region": "Africa",
   "theatre": "Mali, Burkina Faso, Niger, Benin, Togo, Nigeria borderlands",
   "usFto": "2018-09-06",
   "ukProscribed": true,
   "status": "Active",
   "notes": "AQ Sahel coalition (incl. Katiba Macina, Ansarul Islam). Regionwide offensive into Benin from Feb 2026; fighting ISSP."
  },
  {
   "code": "AOG-A004",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "AQIM",
   "aliases": [
    "al-Qa'ida in the Islamic Maghreb",
    "GSPC"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Algeria, northern Mali",
   "usFto": "2002-03-27",
   "ukProscribed": true,
   "status": "Active",
   "notes": "Parent AQ branch in the Maghreb/Sahel; low activity."
  },
  {
   "code": "AOG-A005",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Ansaru",
   "aliases": [
    "Jama'atu Ansarul Muslimina fi Biladis Sudan",
    "Ansarul"
   ],
   "pattern": "ANS[AU]RU|ANASRU",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria (NW / North-Central)",
   "usFto": "2013-11-14",
   "ukProscribed": true,
   "status": "Active",
   "notes": "AQ-aligned Boko Haram splinter; leaders arrested Aug 2025 but group still referenced in 2026."
  },
  {
   "code": "AOG-A006",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Mahmuda group",
   "aliases": [
    "Mahmudawa",
    "Mallam Mahmuda group"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria (Kainji Lake NP, Kwara / Niger states), Benin border",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Linked to Ansaru; leader arrested Aug 2025; still active and clashing with Lakurawa in 2026."
  },
  {
   "code": "AOG-A007",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "Islamic State Somalia (ISS)",
   "aliases": [
    "ISIS-Somalia",
    "IS Somalia Province",
    "ISS",
    "Daesh Somalia"
   ],
   "pattern": "^ISS\\b|ISS-SOMALIA|ISIS-SOMALIA|ISLAMIC STATE SOMALIA|AL-SHABAAB/ISIS",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Puntland, Bari / Cal Miskaad)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "IS province; target of Puntland 2025 offensive and US strikes."
  },
  {
   "code": "AOG-A008",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "ISWAP",
   "aliases": [
    "Islamic State West Africa Province",
    "ISIS-West Africa"
   ],
   "pattern": "ISWA|IS-WEST AFRICA|ISLAMIC STATE IN WEST AFRICA",
   "generic": false,
   "region": "Africa",
   "theatre": "Lake Chad basin (Nigeria, Niger, Chad, Cameroon)",
   "usFto": "2018-02-28",
   "ukProscribed": false,
   "status": "Active",
   "notes": "IS West Africa Province; senior figure Abu Bilal al-Minuki killed May 2026 (joint US–Nigeria op)."
  },
  {
   "code": "AOG-A009",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "JAS (Boko Haram)",
   "aliases": [
    "Boko Haram",
    "Jama'atu Ahlis Sunna Lidda'awati wal-Jihad",
    "Bakura faction",
    "Shekau faction"
   ],
   "pattern": "BOKO|BKO HARAM|^JAS",
   "generic": false,
   "region": "Africa",
   "theatre": "Lake Chad basin",
   "usFto": "2013-11-14",
   "ukProscribed": true,
   "status": "Active",
   "notes": "Shekau-founded faction incl. Bakura faction; fights ISWAP. Old label 'Boko Haram/ISWAP' → split by faction where possible."
  },
  {
   "code": "AOG-A010",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "ISSP (Islamic State Sahel)",
   "aliases": [
    "ISGS",
    "IS Sahel Province",
    "Islamic State in the Greater Sahara"
   ],
   "pattern": "ISGS|ISSP",
   "generic": false,
   "region": "Africa",
   "theatre": "Mali (Ménaka), Niger, Burkina Faso, NW Nigeria",
   "usFto": "2018-05-23",
   "ukProscribed": false,
   "status": "Active",
   "notes": "Formerly ISGS. Attacked Niamey airport Jan 2026."
  },
  {
   "code": "AOG-A011",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "Lakurawa",
   "aliases": [
    "Lakurawa militants"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria (Sokoto, Kebbi, Kwara, Niger states), Niger border",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Linked by some researchers to ISSP; court-designated terrorist group; hit by US strikes Dec 2025."
  },
  {
   "code": "AOG-A012",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "ADF / ISCAP",
   "aliases": [
    "Allied Democratic Forces",
    "ISCAP",
    "ISIS-DRC",
    "IS Central Africa Province"
   ],
   "pattern": "^ADF$|MAI-MAI/ADF",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (North Kivu, Ituri), Uganda",
   "usFto": "2021-03-11",
   "ukProscribed": false,
   "status": "Active",
   "notes": "Allied Democratic Forces = IS Central Africa Province. NOT 'Ambazonia Defence Forces' (Cameroon) – code those separately."
  },
  {
   "code": "AOG-A013",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "IS Mozambique (ISM)",
   "aliases": [
    "ISIS-Mozambique",
    "Ahlu Sunnah wal Jama'a (Mozambique)",
    "al-Shabaab (Cabo Delgado)",
    "Cabo Delgado insurgents"
   ],
   "pattern": "CABO DELGADO|UAMSHO",
   "generic": false,
   "region": "Africa",
   "theatre": "Mozambique (Cabo Delgado, Niassa)",
   "usFto": "2021-03-11",
   "ukProscribed": false,
   "status": "Active",
   "notes": "Locally 'al-Shabaab' / 'Ahlu Sunna wal Jama'a'. Do not confuse with Somalia's ASWJ or Somali Al-Shabaab."
  },
  {
   "code": "AOG-A014",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "Islamic State – unspecified",
   "aliases": [],
   "pattern": "^IS$|^ISIS$|ISLAMIC STATE$",
   "generic": true,
   "region": "Africa",
   "theatre": "Various",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Use only when the province is not identified."
  },
  {
   "code": "AOG-A015",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Rapid Support Forces (RSF)",
   "aliases": [
    "RSF",
    "Janjaweed (historic)",
    "Tasis",
    "Government of Peace and Unity"
   ],
   "pattern": "\\bRSF\\b",
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan (Darfur, Kordofan, Blue Nile)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "At war with SAF since 15 Apr 2023; leads the Tasis alliance and parallel government (2025). Code SF before 15 Apr 2023, AOG from then on."
  },
  {
   "code": "AOG-A016",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "SPLM-N (al-Hilu)",
   "aliases": [
    "SPLA-N",
    "SPLM-North al-Hilu"
   ],
   "pattern": "SPLM-N|SPLA-N",
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan (South Kordofan, Blue Nile)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Allied with RSF in Tasis alliance since 2025."
  },
  {
   "code": "AOG-A017",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "SLM/A – Abdel Wahid",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan (Jebel Marra, Darfur)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Largely neutral in SAF–RSF war; controls Jebel Marra."
  },
  {
   "code": "AOG-A018",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "AFC/M23",
   "aliases": [
    "M23",
    "March 23 Movement",
    "Alliance Fleuve Congo",
    "AFC"
   ],
   "pattern": "M23",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (North & South Kivu)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Rwanda-backed; holds Goma/Bukavu; Doha Framework talks with Kinshasa."
  },
  {
   "code": "AOG-A019",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Twirwaneho",
   "aliases": [],
   "pattern": "TWIR|TWIG",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (South Kivu highlands)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Banyamulenge self-defence; aligned with AFC/M23."
  },
  {
   "code": "AOG-A020",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "CODECO",
   "aliases": [
    "Coopérative pour le développement du Congo"
   ],
   "pattern": "CODECO",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (Ituri)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Lendu-based armed cooperative; also communal dimension."
  },
  {
   "code": "AOG-A021",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Zaïre (FPAC-Zaïre)",
   "aliases": [],
   "pattern": "ZAIRE",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (Ituri)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Hema-based self-defence group."
  },
  {
   "code": "AOG-A022",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "FRPI",
   "aliases": [],
   "pattern": "FRPI|FPIC",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (Ituri, Irumu)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A023",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Mai-Mai groups",
   "aliases": [],
   "pattern": "MAI.?MAI|BILOZE",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (Kivus)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Many factions; many now inside the Wazalendo coalition – code Wazalendo when fighting for FARDC."
  },
  {
   "code": "AOG-A024",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Nyatura factions",
   "aliases": [],
   "pattern": "NYATURA",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (North Kivu)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Largely within Wazalendo."
  },
  {
   "code": "AOG-A025",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "FDLR",
   "aliases": [
    "Forces Démocratiques de Libération du Rwanda"
   ],
   "pattern": "FDLR",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (North Kivu)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Rwandan Hutu armed group."
  },
  {
   "code": "AOG-A026",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "APCLS",
   "aliases": [],
   "pattern": "APCLS",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (Masisi)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A027",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "RED-Tabara",
   "aliases": [],
   "pattern": "TABARA",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (South Kivu), Burundi",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Burundian rebel group."
  },
  {
   "code": "AOG-A028",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "SPLA-IO (SPLM/A-IO)",
   "aliases": [
    "SPLA-IO",
    "SPLM-IO",
    "Riek Machar forces"
   ],
   "pattern": "SPLA-IO|SPLM-IO|SPLA IO|SPLM/IO|SPLA/IO",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Main armed opposition; fighting with SSPDF escalated from 2025 after Riek Machar's detention."
  },
  {
   "code": "AOG-A029",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "SPLA-IO Kitgwang faction",
   "aliases": [],
   "pattern": "KIT ?GWANG",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan (Upper Nile)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Splinter of SPLA-IO; parts integrated with SSPDF."
  },
  {
   "code": "AOG-A030",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Agwelek forces",
   "aliases": [],
   "pattern": "AGW[AE]L?L?E?K|AGWAEK",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan (Upper Nile, Shilluk areas)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active (alignment varies)",
   "notes": "Johnson Olony's Shilluk force; alignment has shifted."
  },
  {
   "code": "AOG-A031",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "White Army",
   "aliases": [],
   "pattern": "WHITE ARMY",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan (Upper Nile, Jonglei)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Nuer youth mobilisation. Code AOG when fighting SSPDF; COM for cattle raids."
  },
  {
   "code": "AOG-A032",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "NAS (National Salvation Front)",
   "aliases": [
    "National Salvation Front",
    "NAS",
    "Thomas Cirillo"
   ],
   "pattern": "\\bNAS\\b",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan (Central & Western Equatoria)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Thomas Cirillo's group; outside the peace deal."
  },
  {
   "code": "AOG-A033",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Other South Sudan armed groups",
   "aliases": [],
   "pattern": "SSPM|SSUF|NDM|SSPA",
   "generic": true,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "SSPM/A, SSUF/A, NDM etc. Name in details."
  },
  {
   "code": "AOG-A034",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Ambazonian separatists",
   "aliases": [
    "Amba boys",
    "ADF (Ambazonia Defence Forces)",
    "ARF",
    "Bui Unity Warriors"
   ],
   "pattern": "AMBAZONIA|BUI UNITY|7KARTA|7 KATA",
   "generic": false,
   "region": "Africa",
   "theatre": "Cameroon (North-West, South-West)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "ADF (Ambazonia Defence Forces), ARF, Bui Unity Warriors, 7 Kata and others."
  },
  {
   "code": "AOG-A035",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "IPOB / ESN",
   "aliases": [
    "Indigenous People of Biafra",
    "Eastern Security Network",
    "unknown gunmen (South-East)"
   ],
   "pattern": "IPOB|ESN",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria (South-East)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Biafran separatists and armed wing."
  },
  {
   "code": "AOG-A036",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Fano",
   "aliases": [
    "Amhara Fano"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Ethiopia (Amhara)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Amhara militias fighting ENDF since 2023."
  },
  {
   "code": "AOG-A037",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Oromo Liberation Army (OLA)",
   "aliases": [
    "OLA",
    "OLF-Shene"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Ethiopia (Oromia)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A038",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "CAR armed groups (CPC, 3R, UPC)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Central African Republic",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Several signed disarmament deals in 2025; record faction in details."
  },
  {
   "code": "AOG-A039",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Chadian rebels (FACT etc.)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Chad, southern Libya",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A040",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Armed group – unidentified",
   "aliases": [],
   "pattern": "^AOG|ARMED OPPOSITION|UNKNOWN ARMED GROUP|ARMED MILITIAS?$|^MILITIA$|^FIGHTER|^SINGLE|^UNKNOWN|^UNCONFIRMED|^LARGE|^SMALL|^MEDIUM|UNKNOWN GUNMEN",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Organised armed group not named. Use Attribution confidence = Unknown."
  },
  {
   "code": "SF-A001",
   "sector": "SF",
   "category": "National military",
   "name": "Somali National Army (SNA)",
   "aliases": [],
   "pattern": "\\bSNA|SNAF|DANA+B|GOR ?GOR|HARAMA?CA?D",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Includes Danab, Gorgor, Haramcad units – record unit in details."
  },
  {
   "code": "SF-A002",
   "sector": "SF",
   "category": "National military",
   "name": "SSPDF (formerly SPLA)",
   "aliases": [],
   "pattern": "SSPDF|^SPLA$|SPLA &|SPLA MILITARY|SPLA,",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "SPLA renamed SSPDF in 2018."
  },
  {
   "code": "SF-A003",
   "sector": "SF",
   "category": "National military",
   "name": "Sudanese Armed Forces (SAF)",
   "aliases": [],
   "pattern": "\\bSAF\\b|SUDAN ARMED",
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A004",
   "sector": "SF",
   "category": "National military",
   "name": "Kenya Defence Forces (KDF)",
   "aliases": [],
   "pattern": "\\bKDF",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya, Somalia (AUSSOM)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Code AUSSOM when acting under the AU mission."
  },
  {
   "code": "SF-A005",
   "sector": "SF",
   "category": "National military",
   "name": "Ethiopian National Defense Force (ENDF)",
   "aliases": [],
   "pattern": "ENDF|ETHIOPIAN NATIONAL",
   "generic": false,
   "region": "Africa",
   "theatre": "Ethiopia, Somalia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A006",
   "sector": "SF",
   "category": "National military",
   "name": "UPDF",
   "aliases": [],
   "pattern": "UPDF",
   "generic": false,
   "region": "Africa",
   "theatre": "Uganda, Somalia, DRC",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A007",
   "sector": "SF",
   "category": "National military",
   "name": "TPDF",
   "aliases": [],
   "pattern": "TPDF",
   "generic": false,
   "region": "Africa",
   "theatre": "Tanzania",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A008",
   "sector": "SF",
   "category": "National military",
   "name": "Nigerian Armed Forces",
   "aliases": [],
   "pattern": "\\bNAF\\b|NIGERIAN ARMY|NIGERIAN ARMED|NIGERIA ARMED|NIGERIAN? AIR FORCE|NIGERIAN NAVY|OPERATION|HADIN KAI|HADARIN|BRIGADE|BATTALION|REGIMENT|DIVISION|^OP[A-Z]{2}$",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Army, Air Force, Navy. Record operation name (Hadin Kai, Hadarin Daji, Forest Sanity) as an attribute, not as the actor."
  },
  {
   "code": "SF-A009",
   "sector": "SF",
   "category": "National military",
   "name": "Cameroon Armed Forces (incl. BIR)",
   "aliases": [],
   "pattern": "CAMEROON ARMED|BIR|GENDARMERIE",
   "generic": false,
   "region": "Africa",
   "theatre": "Cameroon",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A010",
   "sector": "SF",
   "category": "National military",
   "name": "FARDC",
   "aliases": [],
   "pattern": "FARDC",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A011",
   "sector": "SF",
   "category": "National military",
   "name": "Mozambique Armed Forces (FADM)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mozambique",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A012",
   "sector": "SF",
   "category": "National military",
   "name": "Rwanda Defence Force (RDF)",
   "aliases": [],
   "pattern": "RWANDA DEFENCE",
   "generic": false,
   "region": "Africa",
   "theatre": "Rwanda, Mozambique, DRC",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Deployed in Cabo Delgado; US says present in eastern DRC."
  },
  {
   "code": "SF-A013",
   "sector": "SF",
   "category": "National military",
   "name": "Burundi National Defence Force (FDNB)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Burundi, DRC (South Kivu)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A014",
   "sector": "SF",
   "category": "National military",
   "name": "Sahel armed forces (FAMa, BF, FAN)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mali, Burkina Faso, Niger",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A015",
   "sector": "SF",
   "category": "National military",
   "name": "Somaliland Armed Forces",
   "aliases": [],
   "pattern": "SOMALI?LAND (FORCES|COAST)",
   "generic": false,
   "region": "Africa",
   "theatre": "Somaliland",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A016",
   "sector": "SF",
   "category": "National military",
   "name": "Other national military",
   "aliases": [],
   "pattern": "TOGOLESE|FAC$|PRESIDENTIAL GUARD|\\bARMY$|NDF$|PDF$",
   "generic": true,
   "region": "Africa",
   "theatre": "Various",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Name the force in details."
  },
  {
   "code": "SF-A017",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Somali Police Force (SPF)",
   "aliases": [],
   "pattern": "\\bSPF\\b|SNPF|MOG(ADISHU)? POL|SOMALIA? POLICE|BELEDWEYNE|BANADIR POLICE",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A018",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "South Sudan National Police Service (SSNPS)",
   "aliases": [],
   "pattern": "SSNPS",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A019",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Kenya National Police Service",
   "aliases": [],
   "pattern": "\\bGSU\\b|KENYA POLICE|\\bAPS\\b|NPR|KPR",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "KPS, APS, GSU, police reservists."
  },
  {
   "code": "SF-A020",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Kenya Wildlife Service (KWS)",
   "aliases": [],
   "pattern": "KWS",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A021",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Tanzania Police Force",
   "aliases": [],
   "pattern": "TANZANIA POLICE",
   "generic": false,
   "region": "Africa",
   "theatre": "Tanzania",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A022",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Uganda Police Force",
   "aliases": [],
   "pattern": "UGANDA POLICE",
   "generic": false,
   "region": "Africa",
   "theatre": "Uganda",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A023",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Nigeria Police Force",
   "aliases": [],
   "pattern": "NIGERIA POLICE|STATE POLICE|RAPID RESPONSE|RRS|TRAFFIC POLICE|LASTMA|FRSC|KANO ROAD",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A024",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Nigeria law-enforcement agencies",
   "aliases": [],
   "pattern": "NDLEA|EFCC|NSCDC|CUSTOMS|IMMIGRATION|DSS|NATIONAL DRUG|ECONOMIC AND FINANCIAL|NATIONAL AGENCY|CUSTODIAL|NIGERIA SECURITY",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "NDLEA, EFCC, NSCDC, Customs, Immigration, DSS, Correctional Service."
  },
  {
   "code": "SF-A025",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Congolese National Police (PNC)",
   "aliases": [],
   "pattern": "\\bPNC\\b",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A026",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Ethiopia regional special forces / Liyu Police",
   "aliases": [],
   "pattern": "LIYU",
   "generic": false,
   "region": "Africa",
   "theatre": "Ethiopia (Somali region)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A027",
   "sector": "SF",
   "category": "Police & law enforcement",
   "name": "Other police",
   "aliases": [],
   "pattern": "POLICE",
   "generic": true,
   "region": "Africa",
   "theatre": "Various",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A028",
   "sector": "SF",
   "category": "Intelligence & security services",
   "name": "NISA (Somalia)",
   "aliases": [],
   "pattern": "NISA",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A029",
   "sector": "SF",
   "category": "Intelligence & security services",
   "name": "NSS (South Sudan)",
   "aliases": [],
   "pattern": "\\bNSS\\b",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A030",
   "sector": "SF",
   "category": "Intelligence & security services",
   "name": "Puntland intelligence (PISA)",
   "aliases": [],
   "pattern": "PISA|PUNTLAND INTELLIGENCE",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Puntland)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A031",
   "sector": "SF",
   "category": "Sub-national / regional forces",
   "name": "Puntland security forces",
   "aliases": [],
   "pattern": "PUNTLAND|PMPF|\\bPSF|PDF$|BARI POLICE|NUGAL",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Puntland)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "PSF, PMPF, Darawish, police."
  },
  {
   "code": "SF-A032",
   "sector": "SF",
   "category": "Sub-national / regional forces",
   "name": "Jubaland security forces",
   "aliases": [],
   "pattern": "JUBB?ALAND|\\bJSF",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Jubaland)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A033",
   "sector": "SF",
   "category": "Sub-national / regional forces",
   "name": "Galmudug forces",
   "aliases": [],
   "pattern": "GALMUD?UG|MUDUG POLICE|GURIEL",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Galmudug)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A034",
   "sector": "SF",
   "category": "Sub-national / regional forces",
   "name": "South West State forces",
   "aliases": [],
   "pattern": "SW DARWISH|SWSF|SOUTH ?WEST|\\bSWS\\b",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (South West)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A035",
   "sector": "SF",
   "category": "Sub-national / regional forces",
   "name": "Hirshabelle forces",
   "aliases": [],
   "pattern": "HIRSHABELLE|\\bHSF\\b",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Hirshabelle)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A036",
   "sector": "SF",
   "category": "Sub-national / regional forces",
   "name": "SSC-Khaatumo forces",
   "aliases": [],
   "pattern": "SSC",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Sool, Sanaag, Cayn)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Administration recognised by FGS as a federal member state in 2025. Clashes with Somaliland → code as armed engagement, not 'Political'."
  },
  {
   "code": "SF-A037",
   "sector": "SF",
   "category": "Sub-national / regional forces",
   "name": "Amotekun Corps",
   "aliases": [],
   "pattern": "AMOTEKUN",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria (South-West)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "State-backed security network."
  },
  {
   "code": "SF-A038",
   "sector": "SF",
   "category": "Sub-national / regional forces",
   "name": "Regional forces – unspecified",
   "aliases": [],
   "pattern": "REGIONAL|DARWISH",
   "generic": true,
   "region": "Africa",
   "theatre": "Somalia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A039",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "Ma'awisley (clan militia)",
   "aliases": [],
   "pattern": "MAC?AWII?SE?LEY|MA'?AWIS",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Hirshabelle, Galmudug)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Clan militias fighting Al-Shabaab with government."
  },
  {
   "code": "SF-A040",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "ASWJ (Somalia)",
   "aliases": [],
   "pattern": "ASWJ|AHLU SUNNA|ALHU SUNNA",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia (Galmudug)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Largely inactive",
   "notes": "Sufi militia; largely absorbed after 2021. NOT the Mozambique insurgency."
  },
  {
   "code": "SF-A041",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "Wazalendo",
   "aliases": [],
   "pattern": "WAZALENDO",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (Kivus)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Coalition of militias fighting AFC/M23 alongside FARDC."
  },
  {
   "code": "SF-A042",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "Darfur Joint Forces (SLA-MM, JEM)",
   "aliases": [],
   "pattern": "\\bJEM\\b|JOINT FORCE",
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan (Darfur, Kordofan)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Ex-rebels fighting with SAF."
  },
  {
   "code": "SF-A043",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "Sudan Shield Forces",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan (Gezira)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Abu Aqla Keikel's force; defected from RSF to SAF in Oct 2024."
  },
  {
   "code": "SF-A044",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "Islamist brigades (al-Baraa ibn Malik etc.)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "SAF-aligned Islamist units."
  },
  {
   "code": "SF-A045",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "Civilian JTF / vigilantes (Nigeria)",
   "aliases": [],
   "pattern": "VIGILANTE|CJTF",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A046",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "VDP / Domol Leydi (Sahel)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Burkina Faso, Niger",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "State-backed volunteer defence units."
  },
  {
   "code": "SF-A047",
   "sector": "SF",
   "category": "Pro-government militia / auxiliary",
   "name": "Força Local (Mozambique)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mozambique (Cabo Delgado)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A048",
   "sector": "SF",
   "category": "International / multinational",
   "name": "AUSSOM (formerly AMISOM/ATMIS)",
   "aliases": [],
   "pattern": "AMISOM|ATMIS|AUSSOM",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "AMISOM → ATMIS (Apr 2022) → AUSSOM (Jan 2025). Use one actor; record mission name by date."
  },
  {
   "code": "SF-A049",
   "sector": "SF",
   "category": "International / multinational",
   "name": "US AFRICOM",
   "aliases": [],
   "pattern": "AFRICOM|\\bUS\\b|US FORCES|INTERNATIONAL PARTNERS",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia, Nigeria, Sahel",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A050",
   "sector": "SF",
   "category": "International / multinational",
   "name": "Turkish forces",
   "aliases": [],
   "pattern": "TURKISH",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A051",
   "sector": "SF",
   "category": "International / multinational",
   "name": "UN peacekeeping missions",
   "aliases": [],
   "pattern": "UNMISS|MONUSCO|MINUSCA|UNISFA|UN PKF",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan, DRC, CAR, Abyei",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A052",
   "sector": "SF",
   "category": "International / multinational",
   "name": "UN Police / UNMAS",
   "aliases": [],
   "pattern": "UNPOL|UN POLICE|UNMAS",
   "generic": false,
   "region": "Africa",
   "theatre": "Various",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A053",
   "sector": "SF",
   "category": "International / multinational",
   "name": "MNJTF",
   "aliases": [],
   "pattern": "MNJTF",
   "generic": false,
   "region": "Africa",
   "theatre": "Lake Chad basin",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "SF-A054",
   "sector": "SF",
   "category": "International / multinational",
   "name": "SADC / EAC missions",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mozambique, DRC",
   "usFto": null,
   "ukProscribed": false,
   "status": "Historic",
   "notes": "SAMIM (ended 2024), EACRF (ended 2023), SAMIDRC (withdrew 2025)."
  },
  {
   "code": "SF-A055",
   "sector": "SF",
   "category": "International / multinational",
   "name": "Africa Corps (Russia, ex-Wagner)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mali, CAR, Burkina Faso, Niger",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Russian MoD force that replaced Wagner in Mali in 2025."
  },
  {
   "code": "SF-A056",
   "sector": "SF",
   "category": "Unspecified",
   "name": "Security forces – unspecified",
   "aliases": [],
   "pattern": "INTERNAL SEC|INTERNAL FORCES|^SECURITY FORCES|INTRNAL|^INTERNAL$|^INTER$|REGULAR|SNSF|^SINGLE|^OTHER|^LARGE|^SMALL|^MEDIUM|^UNKNOWN|^UNCONFIRMED",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Largest SF label in the old data (~6,600 events). Code the specific force wherever the source names it."
  },
  {
   "code": "CRM-A001",
   "sector": "CRM",
   "category": "Organised crime",
   "name": "Armed bandit gangs (NW Nigeria)",
   "aliases": [],
   "pattern": "BANDIT",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria (NW, North-Central)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Named leaders (e.g. Bello Turji). Recode to AOG if jihadist affiliation is confirmed."
  },
  {
   "code": "CRM-A002",
   "sector": "CRM",
   "category": "Organised crime",
   "name": "Urban youth gangs",
   "aliases": [],
   "pattern": "TORONTO|GANG|NIGGER",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan (Juba), Kenya, Tanzania",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "E.g. Juba 'Toronto Boys'."
  },
  {
   "code": "CRM-A003",
   "sector": "CRM",
   "category": "Organised crime",
   "name": "Cult groups",
   "aliases": [],
   "pattern": "CULT",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Black Axe, Eiye, Aiye, Buccaneers etc."
  },
  {
   "code": "CRM-A004",
   "sector": "CRM",
   "category": "Organised crime",
   "name": "Kidnap-for-ransom gangs",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria, Cameroon, Kenya",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "CRM-A005",
   "sector": "CRM",
   "category": "Organised crime",
   "name": "Pirates",
   "aliases": [],
   "pattern": "PIRATE",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia coast, Gulf of Guinea",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "CRM-A006",
   "sector": "CRM",
   "category": "Organised crime",
   "name": "Trafficking / smuggling networks",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Regional",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Drugs, people, arms, fuel, wildlife."
  },
  {
   "code": "CRM-A007",
   "sector": "CRM",
   "category": "Organised crime",
   "name": "Poachers",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya, Tanzania, DRC",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "CRM-A008",
   "sector": "CRM",
   "category": "Organised crime",
   "name": "Illegal miners",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan, Ghana, DRC, Tanzania",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "CRM-A009",
   "sector": "CRM",
   "category": "Unorganised / individual",
   "name": "Criminals – unidentified",
   "aliases": [],
   "pattern": "UNKNOWN|UNK|UKNOWN|UNIDENTIFIED|CRIMINAL|ASSAILANT|^UNCONFIRMED|^SINGLE|^GROUP|^INDIVIDUAL|^OTHER|^LARGE|^SMALL|^MEDIUM|30\\+",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Default criminal actor. Group size goes in 'Actor size', not here."
  },
  {
   "code": "CRM-A010",
   "sector": "CRM",
   "category": "Unorganised / individual",
   "name": "Mob / crowd",
   "aliases": [],
   "pattern": "^MOB|CROWD|LOCAL YOUTH|YOUTHS?$",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Mob justice and spontaneous crowd violence."
  },
  {
   "code": "CRM-A011",
   "sector": "CRM",
   "category": "Unorganised / individual",
   "name": "Known individual (family / acquaintance)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Domestic or interpersonal violence."
  },
  {
   "code": "CRM-A012",
   "sector": "CRM",
   "category": "Unorganised / individual",
   "name": "SF personnel – off duty",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "SF members committing crime outside their duties. On-duty abuse = SF > Use of Force & Misconduct."
  },
  {
   "code": "CRM-A013",
   "sector": "CRM",
   "category": "Unorganised / individual",
   "name": "Civilians – non-organised",
   "aliases": [],
   "pattern": "^CIVILIANS?$|IDPS?$|REFUGEES|RETURNEES|STUDENTS|MOTORCYCLISTS",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Avoid labelling whole populations (IDPs, refugees) as actors; prefer 'Criminals – unidentified' unless the source is specific."
  },
  {
   "code": "COM-A001",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Murle",
   "aliases": [],
   "pattern": "MURLE",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Jonglei / GPAA; cattle raids and child abductions"
  },
  {
   "code": "COM-A002",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Lou Nuer",
   "aliases": [],
   "pattern": "LOU NUER",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A003",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Jikany / Gaajak Nuer",
   "aliases": [],
   "pattern": "JIKANY|GAAJAK",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A004",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Bul Nuer",
   "aliases": [],
   "pattern": "BUL NUER",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A005",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Nyuong / other Nuer",
   "aliases": [],
   "pattern": "NYUONG|NUER|WAAT|UNITY",
   "generic": true,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A006",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Dinka Bor",
   "aliases": [],
   "pattern": "DINKA BOR|DINK BOR|BOR YOUTH|KONGOR",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A007",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Dinka Twic / Ngok (Abyei)",
   "aliases": [],
   "pattern": "TWIC|NGOK",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Abyei/Twic boundary dispute"
  },
  {
   "code": "COM-A008",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Dinka Agar / Gok / Rek / sub-sections (Lakes, Warrap)",
   "aliases": [],
   "pattern": "AGA+R|GOK|REK|LUANYJANG|LUACJANG|APUK|PAKAM|THIIK|RUP|KUEI|PANYAR|DINKA|AGUOK|KUAC|ATOK|AWAN|YIROL|GONY",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Lakes/Warrap section fighting; record section in details"
  },
  {
   "code": "COM-A009",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Mundari",
   "aliases": [],
   "pattern": "MUNDARI",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A010",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Toposa",
   "aliases": [],
   "pattern": "TOPOSA",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A011",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Nyangatom",
   "aliases": [],
   "pattern": "NYANGATOM",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A012",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Kurenen / Lango age-sets",
   "aliases": [],
   "pattern": "KURENEN|LANGO",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Equatoria age-set fighting"
  },
  {
   "code": "COM-A013",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Shilluk (Chollo)",
   "aliases": [],
   "pattern": "SHILLUK|CHOLLO",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A014",
   "sector": "COM",
   "category": "South Sudan communities",
   "name": "Anyuak",
   "aliases": [],
   "pattern": "ANYUAK",
   "generic": false,
   "region": "Africa",
   "theatre": "South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A015",
   "sector": "COM",
   "category": "Sudan communities",
   "name": "Misseriya",
   "aliases": [],
   "pattern": "MISSERIYA",
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan / Abyei",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A016",
   "sector": "COM",
   "category": "Sudan communities",
   "name": "Rizeigat",
   "aliases": [],
   "pattern": "RIZEIGAT",
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan / Abyei",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A017",
   "sector": "COM",
   "category": "Sudan communities",
   "name": "Masalit",
   "aliases": [],
   "pattern": "MASALIT",
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan / Abyei",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A018",
   "sector": "COM",
   "category": "Sudan communities",
   "name": "Nuba groups",
   "aliases": [],
   "pattern": "NUBA",
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan / Abyei",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A019",
   "sector": "COM",
   "category": "Somali clans",
   "name": "Clan militia – Somali clans",
   "aliases": [],
   "pattern": "CLAN|HAWIYE|DAROD|DIR\\b|MAREHAN|MAJERTEEN|OGADEN|RAHANWEYN|ABGAAL|HABAR|MURUSADE|SOMALI$",
   "generic": false,
   "region": "Africa",
   "theatre": "Somalia, Kenya, Ethiopia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Record clan/sub-clan in details. Ma'awisley fighting AS = SF auxiliary."
  },
  {
   "code": "COM-A020",
   "sector": "COM",
   "category": "Kenya / Uganda pastoralists",
   "name": "Pokot",
   "aliases": [],
   "pattern": "POKOT",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya / Uganda",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A021",
   "sector": "COM",
   "category": "Kenya / Uganda pastoralists",
   "name": "Turkana",
   "aliases": [],
   "pattern": "TURKANA",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya / Uganda",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A022",
   "sector": "COM",
   "category": "Kenya / Uganda pastoralists",
   "name": "Samburu",
   "aliases": [],
   "pattern": "SAMBURU",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya / Uganda",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A023",
   "sector": "COM",
   "category": "Kenya / Uganda pastoralists",
   "name": "Borana / Gabra",
   "aliases": [],
   "pattern": "BORAN|GABRA",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya / Uganda",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A024",
   "sector": "COM",
   "category": "Kenya / Uganda pastoralists",
   "name": "Degodia / Garre",
   "aliases": [],
   "pattern": "DEGODIA|GARRE",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya / Uganda",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A025",
   "sector": "COM",
   "category": "Kenya / Uganda pastoralists",
   "name": "Marakwet",
   "aliases": [],
   "pattern": "MARAKWET",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya / Uganda",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A026",
   "sector": "COM",
   "category": "Kenya / Uganda pastoralists",
   "name": "Karamojong",
   "aliases": [],
   "pattern": "KARAMOJ|JIE|MATHENIKO",
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya / Uganda",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A027",
   "sector": "COM",
   "category": "West & Central Africa communities",
   "name": "Fulani / Mbororo herders",
   "aliases": [],
   "pattern": "FULANI|AMBORORO|MBORORO|HERDSMEN|HERDERS|PASTORALIST|CATTLE KEEPERS|CATTLE HERDERS",
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria, Cameroon, CAR, South Sudan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Farmer–herder violence. Use AOG/CRM only if a named armed group is involved."
  },
  {
   "code": "COM-A028",
   "sector": "COM",
   "category": "West & Central Africa communities",
   "name": "Farming communities (Berom, Tiv, etc.)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria (Middle Belt)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A029",
   "sector": "COM",
   "category": "West & Central Africa communities",
   "name": "Hema / Lendu",
   "aliases": [],
   "pattern": "HEMA|LENDU",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (Ituri)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Armed wings are CODECO / Zaïre (AOG)."
  },
  {
   "code": "COM-A030",
   "sector": "COM",
   "category": "West & Central Africa communities",
   "name": "Teke / Yaka",
   "aliases": [],
   "pattern": "TEKE|YAKA",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (Kwamouth, Mai-Ndombe)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A031",
   "sector": "COM",
   "category": "West & Central Africa communities",
   "name": "Banyamulenge / Babembe",
   "aliases": [],
   "pattern": "BANYAMULENGE|BABEMBE",
   "generic": false,
   "region": "Africa",
   "theatre": "DRC (South Kivu)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A032",
   "sector": "COM",
   "category": "West & Central Africa communities",
   "name": "Afar / Issa",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Ethiopia, Djibouti",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "COM-A033",
   "sector": "COM",
   "category": "Unspecified",
   "name": "Community militia – unidentified",
   "aliases": [],
   "pattern": "UNKNOWN|UNK|UKNOWN|ARMED (YOUTH|ASSAILANTS)|RAIDERS|RIVAL|LARGE|SMALL|MEDIUM|30\\+|^SINGLE|^OTHER|COMMUNITY$",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Group size goes in 'Actor size'."
  },
  {
   "code": "POL-A001",
   "sector": "POL",
   "category": "Protest & civil society",
   "name": "Protesters – general",
   "aliases": [],
   "pattern": "^CIVILIAN|^LARGE|30\\+|SMALL GROUP|MEDIUM",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "POL-A002",
   "sector": "POL",
   "category": "Protest & civil society",
   "name": "Youth / Gen-Z protest movements",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya, Madagascar, Tanzania, others",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Leaderless online-organised protests (2024–25 waves)."
  },
  {
   "code": "POL-A003",
   "sector": "POL",
   "category": "Protest & civil society",
   "name": "Students",
   "aliases": [],
   "pattern": "STUDENT",
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "POL-A004",
   "sector": "POL",
   "category": "Protest & civil society",
   "name": "Labour unions / traders",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "POL-A005",
   "sector": "POL",
   "category": "Political parties",
   "name": "Opposition party supporters",
   "aliases": [],
   "pattern": "CHADEMA|CUF|OPPOSITION",
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Name party in details (e.g. CHADEMA, ACT-Wazalendo, NUP)."
  },
  {
   "code": "POL-A006",
   "sector": "POL",
   "category": "Political parties",
   "name": "Ruling party supporters",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "POL-A007",
   "sector": "POL",
   "category": "Political parties",
   "name": "Party-affiliated militia",
   "aliases": [],
   "pattern": "IMBONERAKURE",
   "generic": false,
   "region": "Africa",
   "theatre": "Burundi, others",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "E.g. Imbonerakure (CNDD-FDD youth)."
  },
  {
   "code": "POL-A008",
   "sector": "POL",
   "category": "State",
   "name": "Government / state authority",
   "aliases": [],
   "pattern": "GOVERNMENT|LOCAL POLITICIAN|OFFICIAL",
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "For non-violent political developments."
  },
  {
   "code": "ACC-A001",
   "sector": "ACC",
   "category": "Not applicable",
   "name": "Not applicable – accidental",
   "aliases": [],
   "pattern": "ACCIDENT|UXO|RTA|ELECTRICAL|^SINGLE|^UNKNOWN|^UKNOWN|CHILDREN|^OTHER|^MEDIUM|^LARGE|^UNCONFIRMED",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Record vehicle operator / party involved in details."
  },
  {
   "code": "ACC-A002",
   "sector": "ACC",
   "category": "Party involved",
   "name": "Civilian driver / operator",
   "aliases": [],
   "pattern": "CIVILIAN|MOTORIST|DRIVERS|TRAVELLERS",
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "ACC-A003",
   "sector": "ACC",
   "category": "Party involved",
   "name": "UN / INGO vehicle or staff",
   "aliases": [],
   "pattern": "INGO|UN VEHICLE|UN PKF|NGO",
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "ACC-A004",
   "sector": "ACC",
   "category": "Party involved",
   "name": "Aircraft operator",
   "aliases": [],
   "pattern": "AIRCRAFT",
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "NAT-A001",
   "sector": "NAT",
   "category": "Not applicable",
   "name": "Not applicable – natural hazard",
   "aliases": [],
   "pattern": "NATURAL|ACCIDENT",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "HLT-A001",
   "sector": "HLT",
   "category": "Not applicable",
   "name": "Not applicable – disease",
   "aliases": [],
   "pattern": "CIVILIAN",
   "generic": true,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "HLT-A002",
   "sector": "HLT",
   "category": "Health authority",
   "name": "Ministry of Health / WHO",
   "aliases": [],
   "pattern": "MOH|FGS|GOV|^UN$",
   "generic": false,
   "region": "Africa",
   "theatre": "Any",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "For public-health measures."
  },
  {
   "code": "AOG-A041",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "al-Qaeda (core)",
   "aliases": [
    "AQ",
    "al-Qa'ida",
    "Qaedat al-Jihad"
   ],
   "pattern": null,
   "generic": false,
   "region": "Global",
   "theatre": "Global",
   "usFto": "1999-10-08",
   "ukProscribed": true,
   "status": "Active",
   "notes": "Central leadership; Saif al-Adel reported de facto leader."
  },
  {
   "code": "AOG-A042",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "Islamic State (core)",
   "aliases": [
    "ISIS",
    "ISIL",
    "IS",
    "Daesh",
    "al-Dawla al-Islamiyya"
   ],
   "pattern": null,
   "generic": false,
   "region": "Global",
   "theatre": "Global",
   "usFto": "2004-12-17",
   "ukProscribed": true,
   "status": "Active",
   "notes": "Central leadership and Iraq/Syria provinces."
  },
  {
   "code": "AOG-A043",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "IS Sinai Province",
   "aliases": [
    "Wilayat Sinai",
    "Ansar Bayt al-Maqdis",
    "ABM"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Egypt (Sinai)",
   "usFto": "2014-04-10",
   "ukProscribed": true,
   "status": "Degraded",
   "notes": ""
  },
  {
   "code": "AOG-A044",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Harakat Sawa'd Misr (HASM)",
   "aliases": [
    "HASM Egypt",
    "Hasm Movement"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Egypt",
   "usFto": "2021-01-14",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": "Do NOT confuse with 'HASM' used for Al-Shabaab in UN reporting."
  },
  {
   "code": "AOG-A045",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Liwa al-Thawra",
   "aliases": [
    "Revolution Brigade"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Egypt",
   "usFto": null,
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A046",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "IS Libya",
   "aliases": [
    "Wilayat Libya",
    "ISIS-Libya"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Libya",
   "usFto": "2016-05-20",
   "ukProscribed": false,
   "status": "Degraded",
   "notes": ""
  },
  {
   "code": "AOG-A047",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Ansar al-Sharia (Libya)",
   "aliases": [
    "Ansar al-Shari'a in Benghazi",
    "Ansar al-Shari'a in Darnah"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Libya",
   "usFto": "2014-01-13",
   "ukProscribed": true,
   "status": "Historic",
   "notes": "Dissolved 2017; keep for historic coding."
  },
  {
   "code": "AOG-A048",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Libyan armed factions (Tripoli & west)",
   "aliases": [
    "Radaa / Special Deterrence Force",
    "Stability Support Apparatus (SSA)",
    "444 Brigade",
    "Zintan brigades",
    "Misrata brigades"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Libya",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Record faction in details. 'Ghneiwa' (SSA) leader killed May 2025."
  },
  {
   "code": "AOG-A049",
   "sector": "AOG",
   "category": "Paramilitary / PMC / state-linked",
   "name": "Libyan National Army (LNA, Haftar)",
   "aliases": [
    "LAAF",
    "Haftar forces",
    "Tariq Bin Ziyad Brigade"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Libya",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "De facto authority in east/south; code as AOG unless coding eastern-government security forces by your own convention."
  },
  {
   "code": "AOG-A050",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "Jund al-Khilafa",
   "aliases": [
    "Soldiers of the Caliphate (Tunisia / Algeria)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Tunisia / Algeria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A051",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Ansar Dine",
   "aliases": [
    "Ansar al-Dine",
    "AAD"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mali / Niger",
   "usFto": "2013-03-22",
   "ukProscribed": true,
   "status": "Merged (JNIM)",
   "notes": "Now within JNIM."
  },
  {
   "code": "AOG-A052",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "al-Mourabitoun",
   "aliases": [
    "al-Mulathamun Battalion",
    "al-Murabitoun"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mali / Niger",
   "usFto": "2013-12-19",
   "ukProscribed": true,
   "status": "Merged (JNIM)",
   "notes": "Now within JNIM."
  },
  {
   "code": "AOG-A053",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Katiba Macina",
   "aliases": [
    "Macina Liberation Front",
    "FLM"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mali / Burkina Faso",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active (JNIM)",
   "notes": "JNIM component."
  },
  {
   "code": "AOG-A054",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Ansarul Islam",
   "aliases": [
    "Ansaroul Islam"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Burkina Faso",
   "usFto": null,
   "ukProscribed": true,
   "status": "Active (JNIM)",
   "notes": "JNIM-aligned."
  },
  {
   "code": "AOG-A055",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Azawad Liberation Front (FLA)",
   "aliases": [
    "Front de Libération de l'Azawad",
    "CSP-DPA",
    "CMA"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Mali",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Tuareg/Arab separatist coalition formed Nov 2024."
  },
  {
   "code": "AOG-A056",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Sahel anti-junta armed groups",
   "aliases": [
    "FPL (Front Patriotique de Libération, Niger)",
    "others"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Burkina Faso / Niger",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Record group in details."
  },
  {
   "code": "AOG-A057",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Sudanese Muslim Brotherhood",
   "aliases": [
    "Sudanese Islamic Movement"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Sudan",
   "usFto": "2026-03-16",
   "ukProscribed": false,
   "status": "Active",
   "notes": "US FTO 16 Mar 2026."
  },
  {
   "code": "AOG-A058",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Lord's Resistance Army (LRA)",
   "aliases": [
    "LRA",
    "Joseph Kony"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Uganda / CAR / DRC",
   "usFto": null,
   "ukProscribed": false,
   "status": "Residual",
   "notes": "Remnants in CAR / Sudan border."
  },
  {
   "code": "AOG-A059",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "FLEC",
   "aliases": [
    "Front for the Liberation of the Enclave of Cabinda",
    "FLEC-FAC"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Angola (Cabinda)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A060",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "MFDC",
   "aliases": [
    "Movement of Democratic Forces of Casamance"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Senegal",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": "Peace deals 2022–23; residual factions."
  },
  {
   "code": "AOG-A061",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Polisario Front (SPLA)",
   "aliases": [
    "Frente Polisario",
    "Sahrawi People's Liberation Army"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Western Sahara",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active (low intensity)",
   "notes": ""
  },
  {
   "code": "AOG-A062",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Mombasa Republican Council (MRC)",
   "aliases": [
    "MRC"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Kenya",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A063",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Niger Delta militants",
   "aliases": [
    "MEND",
    "Niger Delta Avengers (NDA)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Nigeria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A064",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Tigray armed forces (TDF factions)",
   "aliases": [
    "Tigray Defence Forces",
    "TPLF armed wing",
    "Tigray Peace Force"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Ethiopia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Tense / sporadic",
   "notes": "Post-Pretoria agreement; intra-Tigray split from 2025."
  },
  {
   "code": "AOG-A065",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Eritrean armed opposition",
   "aliases": [
    "Brigade Nhamedu (diaspora)",
    "others"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Eritrea / Ethiopia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A066",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "FNL",
   "aliases": [
    "Forces Nationales de Libération"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Burundi / DRC",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A067",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Wagner-trained / Azande militias",
   "aliases": [
    "Azande Ani Kpi Gbe (AAKG)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Africa",
   "theatre": "Central African Republic",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Haut-Mbomou."
  },
  {
   "code": "AOG-A068",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Hezbollah",
   "aliases": [
    "Hizballah",
    "Islamic Resistance in Lebanon"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Lebanon",
   "usFto": "1997-10-08",
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A069",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Lebanese Muslim Brotherhood",
   "aliases": [
    "al-Jama'a al-Islamiyya",
    "Fajr Forces"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Lebanon",
   "usFto": "2026-01-14",
   "ukProscribed": false,
   "status": "Active",
   "notes": "US FTO 14 Jan 2026."
  },
  {
   "code": "AOG-A070",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Asbat al-Ansar",
   "aliases": [
    "AAA"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Lebanon",
   "usFto": "2002-03-27",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A071",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Abdallah Azzam Brigades",
   "aliases": [
    "AAB"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Lebanon",
   "usFto": "2012-05-30",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A072",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Hamas",
   "aliases": [
    "Harakat al-Muqawama al-Islamiyya",
    "Izz ad-Din al-Qassam Brigades"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Palestinian territories",
   "usFto": "1997-10-08",
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A073",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Palestinian Islamic Jihad (PIJ)",
   "aliases": [
    "al-Quds Brigades",
    "Saraya al-Quds"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Palestinian territories",
   "usFto": "1997-10-08",
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A074",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "PFLP",
   "aliases": [
    "Popular Front for the Liberation of Palestine",
    "Abu Ali Mustafa Brigades"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Palestinian territories",
   "usFto": "1997-10-08",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A075",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "PFLP-General Command",
   "aliases": [
    "PFLP-GC"
   ],
   "pattern": null,
   "generic": true,
   "region": "Middle East",
   "theatre": "Palestinian territories / Syria",
   "usFto": "1997-10-08",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A076",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Palestine Liberation Front (PLF)",
   "aliases": [
    "PLF"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Palestinian territories",
   "usFto": "1997-10-08",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A077",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Al-Aqsa Martyrs Brigade",
   "aliases": [
    "AAMB",
    "al-Aqsa Martyrs' Brigades"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Palestinian territories",
   "usFto": "2002-03-27",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A078",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Army of Islam",
   "aliases": [
    "Jaysh al-Islam (Gaza)",
    "AOI"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Palestinian territories",
   "usFto": "2011-05-23",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A079",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Popular Resistance Committees",
   "aliases": [
    "PRC",
    "al-Nasser Salah al-Deen Brigades"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Palestinian territories",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A080",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "West Bank local armed networks",
   "aliases": [
    "Lions' Den (Areen al-Usud)",
    "Jenin Brigade",
    "Tulkarm Brigade",
    "Nablus Brigade"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "West Bank",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Record network in details."
  },
  {
   "code": "AOG-A081",
   "sector": "AOG",
   "category": "Paramilitary / PMC / state-linked",
   "name": "Israel-backed Gaza militias",
   "aliases": [
    "Popular Forces (Abu Shabab)",
    "other clan militias"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Gaza",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Emerged 2025; anti-Hamas."
  },
  {
   "code": "AOG-A082",
   "sector": "AOG",
   "category": "Far-right / racially motivated",
   "name": "Violent settler groups",
   "aliases": [
    "Hilltop Youth"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Israel / West Bank",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Settler violence; some members sanctioned by UK/EU."
  },
  {
   "code": "AOG-A083",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "IS Iraq & Syria provinces",
   "aliases": [
    "Wilayat al-Iraq",
    "Wilayat al-Sham"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Syria / Iraq",
   "usFto": "2004-12-17",
   "ukProscribed": true,
   "status": "Active",
   "notes": "Code here for IS cells in Iraq/Syria."
  },
  {
   "code": "AOG-A084",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Hay'at Tahrir al-Sham (HTS)",
   "aliases": [
    "al-Nusrah Front",
    "Jabhat Fatah al-Sham"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Syria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Historic",
   "notes": "Dissolved into Syrian state Jan 2025; US FTO revoked Jul 2025; UK deproscribed 2025."
  },
  {
   "code": "AOG-A085",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Hurras al-Din",
   "aliases": [
    "Guardians of Religion"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Syria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Historic",
   "notes": "Announced dissolution Jan 2025."
  },
  {
   "code": "AOG-A086",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Turkistan Islamic Party (TIP)",
   "aliases": [
    "ETIM",
    "East Turkistan Islamic Movement"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Syria",
   "usFto": null,
   "ukProscribed": true,
   "status": "Integrated / residual",
   "notes": "Fighters largely integrated into Syrian army 2025."
  },
  {
   "code": "AOG-A087",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Syrian Democratic Forces (SDF)",
   "aliases": [
    "SDF",
    "YPG",
    "YPJ",
    "People's Protection Units"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Syria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Integration agreement with Damascus Mar 2025; implementation contested."
  },
  {
   "code": "AOG-A088",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Syrian National Army (Turkish-backed)",
   "aliases": [
    "SNA (Syria)",
    "Sultan Murad Division",
    "Amshat",
    "Hamza Division"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Syria",
   "usFto": null,
   "ukProscribed": false,
   "status": "Integrated / residual",
   "notes": "Formally merged into Syrian army 2025; factions still referenced. Do not confuse with Somali National Army."
  },
  {
   "code": "AOG-A089",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Druze armed factions",
   "aliases": [
    "Men of Dignity (Rijal al-Karama)",
    "Suwayda Military Council",
    "National Guard (Suwayda)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Syria (Suwayda)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Clashes with government/Bedouin forces from Jul 2025."
  },
  {
   "code": "AOG-A090",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Assad-loyalist insurgents",
   "aliases": [
    "Coastal Shield Brigade",
    "Military Council for the Liberation of Syria",
    "Saraya Ansar al-Sunna (Sunni extremist)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Syria (coast)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Record faction in details."
  },
  {
   "code": "AOG-A091",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Kata'ib Hizballah (KH)",
   "aliases": [
    "Kataib Hezbollah",
    "Brigade 45/46/47 PMF"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": "2009-07-02",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A092",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Asa'ib Ahl al-Haq (AAH)",
   "aliases": [
    "League of the Righteous",
    "Khazali network"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": "2020-01-10",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A093",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Harakat al-Nujaba (HAN)",
   "aliases": [
    "Nujaba Movement"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": "2025-09-18",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A094",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Kata'ib Sayyid al-Shuhada (KSS)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": "2025-09-18",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A095",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Harakat Ansar Allah al-Awfiya (HAAA)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": "2025-09-18",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A096",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Kata'ib al-Imam Ali (KIA)",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": "2025-09-18",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A097",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Islamic Resistance in Iraq",
   "aliases": [
    "IRI"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Umbrella brand for attacks on US/Israel."
  },
  {
   "code": "AOG-A098",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Badr Organisation",
   "aliases": [
    "Badr Corps"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "PMF component; not designated."
  },
  {
   "code": "AOG-A099",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Ansar al-Islam",
   "aliases": [
    "AAI"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": "2004-03-22",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A100",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "JRTN",
   "aliases": [
    "Jaysh Rijal al-Tariq al-Naqshabandi"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq",
   "usFto": "2015-09-30",
   "ukProscribed": false,
   "status": "Historic",
   "notes": ""
  },
  {
   "code": "AOG-A101",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Iranian Kurdish armed groups",
   "aliases": [
    "PJAK",
    "KDPI",
    "Komala",
    "PAK"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iraq / Iran",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Based in Iraqi Kurdistan."
  },
  {
   "code": "AOG-A102",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "PKK",
   "aliases": [
    "Kurdistan Workers' Party",
    "HPG",
    "Kongra-Gel",
    "KCK"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Turkey / Iraq / Syria",
   "usFto": "1997-10-08",
   "ukProscribed": true,
   "status": "Dissolving",
   "notes": "Announced dissolution and disarmament May 2025; process ongoing."
  },
  {
   "code": "AOG-A103",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "TAK",
   "aliases": [
    "Kurdistan Freedom Falcons"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Turkey",
   "usFto": null,
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A104",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "DHKP/C",
   "aliases": [
    "Revolutionary People's Liberation Party/Front"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Turkey",
   "usFto": "1997-10-08",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A105",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "MLKP",
   "aliases": [
    "Marxist-Leninist Communist Party (Turkey)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Turkey",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A106",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Jaysh al-Adl",
   "aliases": [
    "Jundallah",
    "Army of Justice"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iran",
   "usFto": "2010-11-04",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A107",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Arab separatists (Khuzestan)",
   "aliases": [
    "ASMLA",
    "Harakat al-Nidal"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iran",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A108",
   "sector": "AOG",
   "category": "Paramilitary / PMC / state-linked",
   "name": "IRGC (state entity)",
   "aliases": [
    "Islamic Revolutionary Guard Corps",
    "IRGC-QF",
    "Quds Force"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iran",
   "usFto": "2019-04-15",
   "ukProscribed": false,
   "status": "Active",
   "notes": "State entity designated FTO; include for attribution of proxy activity."
  },
  {
   "code": "AOG-A109",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Mujahedin-e Khalq (MEK)",
   "aliases": [
    "MEK",
    "PMOI",
    "NCRI"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Iran",
   "usFto": null,
   "ukProscribed": false,
   "status": "Political (no armed activity)",
   "notes": "Delisted by US (2012) and UK (2008)."
  },
  {
   "code": "AOG-A110",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Ansarallah (Houthis)",
   "aliases": [
    "Houthis",
    "Ansar Allah"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Yemen",
   "usFto": "2025-03-05",
   "ukProscribed": false,
   "status": "Active",
   "notes": "Re-designated FTO 2025."
  },
  {
   "code": "AOG-A111",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "AQAP",
   "aliases": [
    "al-Qa'ida in the Arabian Peninsula",
    "Ansar al-Sharia (Yemen)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Yemen",
   "usFto": "2010-01-19",
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A112",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "IS Yemen",
   "aliases": [
    "Wilayat al-Yaman"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Yemen",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A113",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Southern Transitional Council forces",
   "aliases": [
    "STC",
    "Security Belt",
    "Southern Giants Brigades",
    "Hadrami Elite"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Yemen",
   "usFto": null,
   "ukProscribed": false,
   "status": "Verify",
   "notes": "Status changed sharply from Dec 2025 – verify current alignment before coding."
  },
  {
   "code": "AOG-A114",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "al-Ashtar Brigades",
   "aliases": [
    "Saraya al-Ashtar"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Bahrain / Saudi Arabia",
   "usFto": "2018-07-11",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A115",
   "sector": "AOG",
   "category": "Iran-aligned armed group ('Axis of Resistance')",
   "name": "Saraya al-Mukhtar",
   "aliases": [
    "al-Mukhtar Brigades"
   ],
   "pattern": null,
   "generic": false,
   "region": "Middle East",
   "theatre": "Bahrain",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A116",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "IS Khorasan Province (ISKP)",
   "aliases": [
    "ISIS-K",
    "ISKP",
    "Wilayat Khurasan"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Afghanistan / Pakistan",
   "usFto": "2016-01-14",
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A117",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Haqqani Network",
   "aliases": [
    "HQN"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Afghanistan / Pakistan",
   "usFto": "2012-09-19",
   "ukProscribed": false,
   "status": "Active",
   "notes": "Leadership holds Taliban government posts."
  },
  {
   "code": "AOG-A118",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Anti-Taliban resistance",
   "aliases": [
    "National Resistance Front (NRF)",
    "Afghanistan Freedom Front (AFF)"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Afghanistan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A119",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "AQIS",
   "aliases": [
    "al-Qa'ida in the Indian Subcontinent"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Afghanistan / Pakistan",
   "usFto": "2016-07-01",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A120",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Tehrik-e Taliban Pakistan (TTP)",
   "aliases": [
    "Pakistani Taliban",
    "'Fitna al-Khawarij' (Pakistan govt term)"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan",
   "usFto": "2010-09-01",
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A121",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Hafiz Gul Bahadur Group",
   "aliases": [
    "HGB"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A122",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Lashkar-e-Jhangvi (LeJ)",
   "aliases": [
    "LJ",
    "Lashkar-i-Jhangvi"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan",
   "usFto": "2003-01-30",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A123",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Jamaat-ul-Ahrar",
   "aliases": [
    "JuA (TTP faction)"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan",
   "usFto": null,
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A124",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Balochistan Liberation Army (BLA)",
   "aliases": [
    "Baloch Liberation Army",
    "Majeed Brigade",
    "Fateh Squad"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan",
   "usFto": "2025-08-12",
   "ukProscribed": true,
   "status": "Active",
   "notes": "US FTO Aug 2025."
  },
  {
   "code": "AOG-A125",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Balochistan Liberation Front (BLF)",
   "aliases": [
    "BLF"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A126",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Baloch Raaji Aajoi Sangar (BRAS)",
   "aliases": [
    "BRAS umbrella",
    "BRG",
    "Sindhudesh Revolutionary Army"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A127",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Lashkar-e-Tayyiba (LeT)",
   "aliases": [
    "Lashkar-e-Taiba",
    "Jamaat-ud-Dawa",
    "The Resistance Front (TRF)"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan / India (Kashmir)",
   "usFto": "2001-12-26",
   "ukProscribed": true,
   "status": "Active",
   "notes": "TRF added to LeT FTO listing Jul 2025."
  },
  {
   "code": "AOG-A128",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Jaish-e-Mohammed (JeM)",
   "aliases": [
    "JEM",
    "People's Anti-Fascist Front (PAFF)",
    "Kashmir Tigers"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan / India (Kashmir)",
   "usFto": "2001-12-26",
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A129",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Hizbul Mujahideen (HM)",
   "aliases": [
    "Hizb-ul-Mujahideen"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "India (Kashmir)",
   "usFto": "2017-08-17",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A130",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Harakat ul-Mujahidin (HUM)",
   "aliases": [
    "Harkat-ul-Mujahideen"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan / India",
   "usFto": "1997-10-08",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A131",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Harakat ul-Jihad-i-Islami (HUJI)",
   "aliases": [
    "HUJI",
    "HUJI-B"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Pakistan / Bangladesh",
   "usFto": "2010-08-06",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A132",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Indian Mujahedeen (IM)",
   "aliases": [
    "IM"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "India",
   "usFto": "2011-09-19",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A133",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "CPI (Maoist)",
   "aliases": [
    "Naxalites",
    "People's Liberation Guerrilla Army (PLGA)"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "India",
   "usFto": null,
   "ukProscribed": false,
   "status": "Degraded",
   "notes": "Heavily degraded after 2025 offensives and mass surrenders."
  },
  {
   "code": "AOG-A134",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Khalistani militant groups",
   "aliases": [
    "Babbar Khalsa International (BKI)",
    "Khalistan Zindabad Force",
    "Khalistan Tiger Force",
    "ISYF"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "India (Punjab / diaspora)",
   "usFto": null,
   "ukProscribed": true,
   "status": "Low activity",
   "notes": "BKI and ISYF on UK list."
  },
  {
   "code": "AOG-A135",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "ULFA-Independent",
   "aliases": [
    "ULFA-I",
    "United Liberation Front of Asom"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "India (Assam)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A136",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "NSCN factions",
   "aliases": [
    "NSCN-IM",
    "NSCN-K (Yung Aung)"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "India (Nagaland)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A137",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Manipur armed groups",
   "aliases": [
    "PLA (Manipur)",
    "UNLF",
    "KCP",
    "PREPAK",
    "Kuki National Army",
    "Arambai Tenggol (Meitei militia)"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "India (Manipur)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Ethnic conflict since May 2023."
  },
  {
   "code": "AOG-A138",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "ISIS-Bangladesh",
   "aliases": [
    "Neo-JMB"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Bangladesh",
   "usFto": "2018-02-28",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A139",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Jamaat-ul-Mujahideen Bangladesh (JMB)",
   "aliases": [
    "JMB"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Bangladesh",
   "usFto": null,
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A140",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Ansar al-Islam (Bangladesh)",
   "aliases": [
    "Ansarullah Bangla Team (ABT)"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Bangladesh",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": "AQIS-linked."
  },
  {
   "code": "AOG-A141",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "ARSA",
   "aliases": [
    "Arakan Rohingya Salvation Army"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Myanmar / Bangladesh",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A142",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "LTTE",
   "aliases": [
    "Liberation Tigers of Tamil Eelam"
   ],
   "pattern": null,
   "generic": false,
   "region": "South Asia",
   "theatre": "Sri Lanka",
   "usFto": "1997-10-08",
   "ukProscribed": true,
   "status": "Historic",
   "notes": "Militarily defeated 2009."
  },
  {
   "code": "AOG-A143",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Islamic Movement of Uzbekistan (IMU)",
   "aliases": [
    "IMU"
   ],
   "pattern": null,
   "generic": false,
   "region": "Central Asia",
   "theatre": "Central Asia / Afghanistan",
   "usFto": "2000-09-25",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A144",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Islamic Jihad Union (IJU)",
   "aliases": [
    "IJU"
   ],
   "pattern": null,
   "generic": false,
   "region": "Central Asia",
   "theatre": "Central Asia / Afghanistan",
   "usFto": "2005-06-17",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A145",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Katibat al-Tawhid wal-Jihad",
   "aliases": [
    "KTJ",
    "Katibat Imam al-Bukhari (KIB)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Central Asia",
   "theatre": "Syria / Afghanistan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A146",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "IS Caucasus",
   "aliases": [
    "Wilayat Qawqaz",
    "Caucasus Emirate (historic)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Central Asia",
   "theatre": "Russia (N. Caucasus)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A147",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Abu Sayyaf Group (ASG)",
   "aliases": [
    "ASG"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Philippines",
   "usFto": "1997-10-08",
   "ukProscribed": true,
   "status": "Degraded",
   "notes": "Largely dismantled."
  },
  {
   "code": "AOG-A148",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "ISIS-Philippines",
   "aliases": [
    "Dawlah Islamiyah",
    "Maute Group",
    "DI-Hassan"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Philippines",
   "usFto": "2018-02-28",
   "ukProscribed": false,
   "status": "Active (low)",
   "notes": ""
  },
  {
   "code": "AOG-A149",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Bangsamoro Islamic Freedom Fighters (BIFF)",
   "aliases": [
    "BIFF"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Philippines",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active (low)",
   "notes": ""
  },
  {
   "code": "AOG-A150",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "CPP / New People's Army",
   "aliases": [
    "NPA",
    "Communist Party of the Philippines"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Philippines",
   "usFto": "2002-08-09",
   "ukProscribed": false,
   "status": "Active (degraded)",
   "notes": ""
  },
  {
   "code": "AOG-A151",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "MILF (BIAF)",
   "aliases": [
    "Moro Islamic Liberation Front"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Philippines",
   "usFto": null,
   "ukProscribed": false,
   "status": "Peace process",
   "notes": "Peace process / BARMM; decommissioning."
  },
  {
   "code": "AOG-A152",
   "sector": "AOG",
   "category": "Jihadist – al-Qaeda network",
   "name": "Jemaah Islamiyah (JI)",
   "aliases": [
    "JI"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Indonesia",
   "usFto": "2002-10-23",
   "ukProscribed": true,
   "status": "Disbanded",
   "notes": "Announced dissolution Jun 2024."
  },
  {
   "code": "AOG-A153",
   "sector": "AOG",
   "category": "Jihadist – Islamic State network",
   "name": "Jamaah Ansharut Daulah (JAD)",
   "aliases": [
    "JAD"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Indonesia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active (low)",
   "notes": ""
  },
  {
   "code": "AOG-A154",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Jemaah Anshorut Tauhid (JAT)",
   "aliases": [
    "JAT"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Indonesia",
   "usFto": "2012-03-13",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A155",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "West Papua armed groups",
   "aliases": [
    "TPNPB-OPM",
    "Free Papua Movement"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Indonesia (Papua)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A156",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Barisan Revolusi Nasional (BRN)",
   "aliases": [
    "BRN-C",
    "PULO"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Thailand (Deep South)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A157",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Arakan Army (AA)",
   "aliases": [
    "AA",
    "ULA"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Myanmar",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Controls most of Rakhine."
  },
  {
   "code": "AOG-A158",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Kachin Independence Army (KIA)",
   "aliases": [
    "KIA",
    "KIO"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Myanmar",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Do not confuse with Kata'ib al-Imam Ali."
  },
  {
   "code": "AOG-A159",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Karen armed groups",
   "aliases": [
    "KNU / KNLA",
    "DKBA",
    "KNDO"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Myanmar",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A160",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Three Brotherhood Alliance members",
   "aliases": [
    "MNDAA",
    "TNLA"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Myanmar",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Ceasefires with junta 2025."
  },
  {
   "code": "AOG-A161",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Other Myanmar EAOs",
   "aliases": [
    "KNDF",
    "Karenni Army",
    "Chin Brotherhood",
    "Chinland Council",
    "SSPP",
    "RCSS",
    "UWSA"
   ],
   "pattern": null,
   "generic": true,
   "region": "Southeast Asia",
   "theatre": "Myanmar",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Record group in details."
  },
  {
   "code": "AOG-A162",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "People's Defence Forces (PDF)",
   "aliases": [
    "PDF",
    "NUG armed wing",
    "local defence forces"
   ],
   "pattern": null,
   "generic": false,
   "region": "Southeast Asia",
   "theatre": "Myanmar",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A163",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Aum Shinrikyo (Aleph)",
   "aliases": [
    "Aleph",
    "Hikari no Wa"
   ],
   "pattern": null,
   "generic": false,
   "region": "East Asia",
   "theatre": "Japan",
   "usFto": null,
   "ukProscribed": false,
   "status": "Historic",
   "notes": "Delisted by US 2022."
  },
  {
   "code": "AOG-A164",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "Khmer Rouge",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "East Asia",
   "theatre": "Cambodia",
   "usFto": null,
   "ukProscribed": false,
   "status": "Historic",
   "notes": "Delisted 2025."
  },
  {
   "code": "AOG-A165",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "New IRA",
   "aliases": [
    "New Irish Republican Army",
    "Real IRA"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "UK (Northern Ireland)",
   "usFto": "2001-05-16",
   "ukProscribed": true,
   "status": "Active (low)",
   "notes": ""
  },
  {
   "code": "AOG-A166",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Continuity IRA (CIRA)",
   "aliases": [
    "CIRA"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "UK (Northern Ireland)",
   "usFto": "2004-07-13",
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A167",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Other dissident republicans",
   "aliases": [
    "Óglaigh na hÉireann",
    "Arm na Poblachta"
   ],
   "pattern": null,
   "generic": true,
   "region": "Europe",
   "theatre": "UK (Northern Ireland)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A168",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Loyalist paramilitaries",
   "aliases": [
    "UVF",
    "UDA",
    "Red Hand Commando",
    "LVF"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "UK (Northern Ireland)",
   "usFto": null,
   "ukProscribed": true,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A169",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "FLNC",
   "aliases": [
    "Corsican National Liberation Front"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "France (Corsica)",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A170",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "ETA",
   "aliases": [
    "Euskadi Ta Askatasuna"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Spain",
   "usFto": null,
   "ukProscribed": false,
   "status": "Historic",
   "notes": "Dissolved 2018."
  },
  {
   "code": "AOG-A171",
   "sector": "AOG",
   "category": "Anarchist / far-left extremist",
   "name": "Revolutionary Class Self-Defense",
   "aliases": [
    "Epanastatiki Taxiki Aftoamyna"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Greece",
   "usFto": "2025-11-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": "US FTO Nov 2025."
  },
  {
   "code": "AOG-A172",
   "sector": "AOG",
   "category": "Anarchist / far-left extremist",
   "name": "Armed Proletarian Justice",
   "aliases": [
    "Enopli Proletariaki Dikaiosyni"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Greece",
   "usFto": "2025-11-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": "US FTO Nov 2025."
  },
  {
   "code": "AOG-A173",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "Revolutionary Struggle (RS)",
   "aliases": [
    "Epanastatikos Agonas"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Greece",
   "usFto": "2009-05-18",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A174",
   "sector": "AOG",
   "category": "Anarchist / far-left extremist",
   "name": "FAI / FRI",
   "aliases": [
    "Informal Anarchist Federation / International Revolutionary Front"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Italy / Europe",
   "usFto": "2025-11-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": "US FTO Nov 2025."
  },
  {
   "code": "AOG-A175",
   "sector": "AOG",
   "category": "Anarchist / far-left extremist",
   "name": "Antifa Ost",
   "aliases": [
    "Hammerbande",
    "Hammer Gang"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Germany",
   "usFto": "2025-11-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": "US FTO Nov 2025; designated by Hungary."
  },
  {
   "code": "AOG-A176",
   "sector": "AOG",
   "category": "Far-right / racially motivated",
   "name": "Russian Imperial Movement (RIM)",
   "aliases": [
    "Imperial Legion"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Russia / global",
   "usFto": null,
   "ukProscribed": true,
   "status": "Active",
   "notes": "UK proscribed 2025."
  },
  {
   "code": "AOG-A177",
   "sector": "AOG",
   "category": "Far-right / racially motivated",
   "name": "Nordic Resistance Movement",
   "aliases": [
    "NRM",
    "NMR"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Nordic",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A178",
   "sector": "AOG",
   "category": "Far-right / racially motivated",
   "name": "Terrorgram collective",
   "aliases": [
    "Terrorgram"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe / global",
   "theatre": "Online / transnational",
   "usFto": null,
   "ukProscribed": true,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A179",
   "sector": "AOG",
   "category": "Far-right / racially motivated",
   "name": "Maniacs Murder Cult (MKY)",
   "aliases": [
    "MMC",
    "MKU"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe / global",
   "theatre": "Online / transnational",
   "usFto": null,
   "ukProscribed": true,
   "status": "Active",
   "notes": "UK proscribed 2025."
  },
  {
   "code": "AOG-A180",
   "sector": "AOG",
   "category": "Far-right / racially motivated",
   "name": "Accelerationist neo-Nazi networks",
   "aliases": [
    "Atomwaffen Division / National Socialist Order",
    "The Base",
    "Feuerkrieg Division",
    "Sonnenkrieg Division",
    "National Action"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe / global",
   "theatre": "Transnational",
   "usFto": null,
   "ukProscribed": true,
   "status": "Active",
   "notes": "Several on UK list."
  },
  {
   "code": "AOG-A181",
   "sector": "AOG",
   "category": "Direct-action / other proscribed group",
   "name": "Palestine Action",
   "aliases": [
    "PA"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "UK",
   "usFto": null,
   "ukProscribed": true,
   "status": "Proscribed",
   "notes": "UK proscribed Jul 2025 (court challenges ongoing)."
  },
  {
   "code": "AOG-A182",
   "sector": "AOG",
   "category": "Jihadist / Islamist – other",
   "name": "Hizb ut-Tahrir",
   "aliases": [
    "HuT"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe / global",
   "theatre": "Transnational",
   "usFto": null,
   "ukProscribed": true,
   "status": "Proscribed",
   "notes": "UK proscribed Jan 2024; not an armed group."
  },
  {
   "code": "AOG-A183",
   "sector": "AOG",
   "category": "Rebel / insurgent / armed opposition",
   "name": "Anti-Kremlin Russian volunteer units",
   "aliases": [
    "Russian Volunteer Corps (RDK)",
    "Freedom of Russia Legion"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Russia / Ukraine",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active",
   "notes": "Fight with Ukraine; cross-border raids."
  },
  {
   "code": "AOG-A184",
   "sector": "AOG",
   "category": "Paramilitary / PMC / state-linked",
   "name": "Wagner Group",
   "aliases": [
    "PMC Wagner"
   ],
   "pattern": null,
   "generic": false,
   "region": "Europe",
   "theatre": "Russia / global",
   "usFto": null,
   "ukProscribed": true,
   "status": "Restructured",
   "notes": "UK proscribed 2023; Mali operations taken over by Africa Corps 2025."
  },
  {
   "code": "AOG-A185",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "ELN",
   "aliases": [
    "National Liberation Army (Colombia)",
    "Ejército de Liberación Nacional"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Colombia",
   "usFto": "1997-10-08",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A186",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "FARC-EP dissidents",
   "aliases": [
    "Estado Mayor Central (EMC)",
    "Estado Mayor de Bloques y Frentes (EMBF, 'Mordisco')",
    "EMC Calarcá"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Colombia",
   "usFto": "2021-12-01",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A187",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "Segunda Marquetalia",
   "aliases": [
    "CNEB (Coordinadora Nacional Ejército Bolivariano)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Colombia / Venezuela",
   "usFto": "2021-12-01",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A188",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "Shining Path",
   "aliases": [
    "Sendero Luminoso",
    "MPCP (VRAEM)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Peru",
   "usFto": "1997-10-08",
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A189",
   "sector": "AOG",
   "category": "Left-wing / Marxist insurgent",
   "name": "Paraguayan People's Army (EPP)",
   "aliases": [
    "EPP"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Paraguay",
   "usFto": null,
   "ukProscribed": false,
   "status": "Low activity",
   "notes": ""
  },
  {
   "code": "AOG-A190",
   "sector": "AOG",
   "category": "Ethno-nationalist / separatist",
   "name": "Mapuche armed groups",
   "aliases": [
    "Coordinadora Arauco-Malleco (CAM)",
    "Resistencia Mapuche Lavkenche"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Chile",
   "usFto": null,
   "ukProscribed": false,
   "status": "Active (low)",
   "notes": ""
  },
  {
   "code": "AOG-A191",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Cartel de Sinaloa",
   "aliases": [
    "Sinaloa Cartel",
    "Chapitos",
    "Mayos"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Mexico",
   "usFto": "2025-02-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A192",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Cartel de Jalisco Nueva Generación (CJNG)",
   "aliases": [
    "CJNG"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Mexico",
   "usFto": "2025-02-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A193",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Cartel del Golfo",
   "aliases": [
    "Gulf Cartel",
    "CDG"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Mexico",
   "usFto": "2025-02-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A194",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Cartel del Noreste",
   "aliases": [
    "CDN",
    "Los Zetas (successor)"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Mexico",
   "usFto": "2025-02-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A195",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "La Nueva Familia Michoacana",
   "aliases": [
    "LNFM"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Mexico",
   "usFto": "2025-02-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A196",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Cárteles Unidos",
   "aliases": [
    "Cartel de Tepalcatepec",
    "Cartel del Abuelo"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Mexico",
   "usFto": "2025-02-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A197",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Juárez Cartel",
   "aliases": [
    "La Línea"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Mexico",
   "usFto": "2026-07-16",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A198",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Los Viagras",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Mexico",
   "usFto": "2026-07-16",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A199",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "MS-13",
   "aliases": [
    "Mara Salvatrucha"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Central America / US",
   "usFto": "2025-02-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A200",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Barrio 18",
   "aliases": [
    "18th Street gang",
    "Mara 18"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Central America / US",
   "usFto": "2025-09-24",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A201",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Tren de Aragua",
   "aliases": [
    "TdA"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Venezuela / regional",
   "usFto": "2025-02-20",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A202",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Cartel de los Soles",
   "aliases": [
    "Cartel of the Suns"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Venezuela",
   "usFto": "2025-11-24",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A203",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Clan del Golfo",
   "aliases": [
    "Ejército Gaitanista de Colombia (EGC)",
    "AGC",
    "Urabeños"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Colombia",
   "usFto": "2025-12-17",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A204",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Viv Ansanm",
   "aliases": [
    "Living Together coalition",
    "G9",
    "G-Pèp"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Haiti",
   "usFto": "2025-05-05",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A205",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Gran Grif",
   "aliases": [
    "Gran Grif gang"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Haiti",
   "usFto": "2025-05-05",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A206",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Los Choneros",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Ecuador",
   "usFto": "2025-09-05",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A207",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Los Lobos",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Ecuador",
   "usFto": "2025-09-05",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A208",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Chone Killers",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Ecuador",
   "usFto": "2026-07-02",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A209",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Los Tiguerones",
   "aliases": [],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Ecuador",
   "usFto": "2026-09-09",
   "ukProscribed": false,
   "status": "Active",
   "notes": "US FTO Sep 2026."
  },
  {
   "code": "AOG-A210",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Primeiro Comando da Capital (PCC)",
   "aliases": [
    "PCC"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Brazil",
   "usFto": "2026-06-05",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  },
  {
   "code": "AOG-A211",
   "sector": "AOG",
   "category": "Criminal organisation designated as terrorist",
   "name": "Comando Vermelho (CV)",
   "aliases": [
    "Red Command"
   ],
   "pattern": null,
   "generic": false,
   "region": "Americas",
   "theatre": "Brazil",
   "usFto": "2026-06-05",
   "ukProscribed": false,
   "status": "Active",
   "notes": ""
  }
 ],
 "targets": [
  {
   "code": "T01-01",
   "category": "Civilians",
   "name": "General population"
  },
  {
   "code": "T01-02",
   "category": "Civilians",
   "name": "Men"
  },
  {
   "code": "T01-03",
   "category": "Civilians",
   "name": "Women"
  },
  {
   "code": "T01-04",
   "category": "Civilians",
   "name": "Children"
  },
  {
   "code": "T01-05",
   "category": "Civilians",
   "name": "Elders / community leaders"
  },
  {
   "code": "T01-06",
   "category": "Civilians",
   "name": "IDPs / refugees / returnees"
  },
  {
   "code": "T01-07",
   "category": "Civilians",
   "name": "Farmers"
  },
  {
   "code": "T01-08",
   "category": "Civilians",
   "name": "Herders / pastoralists"
  },
  {
   "code": "T01-09",
   "category": "Civilians",
   "name": "Traders / market users"
  },
  {
   "code": "T01-10",
   "category": "Civilians",
   "name": "Travellers / passengers"
  },
  {
   "code": "T01-11",
   "category": "Civilians",
   "name": "Motorcyclists / boda-boda riders"
  },
  {
   "code": "T01-12",
   "category": "Civilians",
   "name": "Fishermen"
  },
  {
   "code": "T01-13",
   "category": "Civilians",
   "name": "Students"
  },
  {
   "code": "T01-14",
   "category": "Civilians",
   "name": "Persons with albinism"
  },
  {
   "code": "T01-15",
   "category": "Civilians",
   "name": "Foreign nationals"
  },
  {
   "code": "T01-16",
   "category": "Civilians",
   "name": "Suspected offenders (mob justice)"
  },
  {
   "code": "T02-01",
   "category": "Government & administration",
   "name": "National government official"
  },
  {
   "code": "T02-02",
   "category": "Government & administration",
   "name": "Local administrator / chief"
  },
  {
   "code": "T02-03",
   "category": "Government & administration",
   "name": "Elected official / MP"
  },
  {
   "code": "T02-04",
   "category": "Government & administration",
   "name": "Judiciary"
  },
  {
   "code": "T02-05",
   "category": "Government & administration",
   "name": "Election officials"
  },
  {
   "code": "T02-06",
   "category": "Government & administration",
   "name": "Civil servants"
  },
  {
   "code": "T02-07",
   "category": "Government & administration",
   "name": "Government facility"
  },
  {
   "code": "T03-01",
   "category": "Security forces",
   "name": "Military personnel"
  },
  {
   "code": "T03-02",
   "category": "Security forces",
   "name": "Police personnel"
  },
  {
   "code": "T03-03",
   "category": "Security forces",
   "name": "Intelligence personnel"
  },
  {
   "code": "T03-04",
   "category": "Security forces",
   "name": "Prison / correctional staff"
  },
  {
   "code": "T03-05",
   "category": "Security forces",
   "name": "Wildlife rangers"
  },
  {
   "code": "T03-06",
   "category": "Security forces",
   "name": "Military base / FOB"
  },
  {
   "code": "T03-07",
   "category": "Security forces",
   "name": "Police station / post"
  },
  {
   "code": "T03-08",
   "category": "Security forces",
   "name": "Checkpoint"
  },
  {
   "code": "T03-09",
   "category": "Security forces",
   "name": "Convoy / patrol"
  },
  {
   "code": "T04-01",
   "category": "International forces",
   "name": "AU mission (AUSSOM)"
  },
  {
   "code": "T04-02",
   "category": "International forces",
   "name": "UN peacekeepers"
  },
  {
   "code": "T04-03",
   "category": "International forces",
   "name": "Foreign bilateral forces"
  },
  {
   "code": "T05-01",
   "category": "Humanitarian & development",
   "name": "UN staff"
  },
  {
   "code": "T05-02",
   "category": "Humanitarian & development",
   "name": "INGO staff – international"
  },
  {
   "code": "T05-03",
   "category": "Humanitarian & development",
   "name": "INGO staff – national"
  },
  {
   "code": "T05-04",
   "category": "Humanitarian & development",
   "name": "NNGO staff"
  },
  {
   "code": "T05-05",
   "category": "Humanitarian & development",
   "name": "Red Cross / Red Crescent"
  },
  {
   "code": "T05-06",
   "category": "Humanitarian & development",
   "name": "Humanitarian vehicle / convoy"
  },
  {
   "code": "T05-07",
   "category": "Humanitarian & development",
   "name": "Humanitarian compound / office"
  },
  {
   "code": "T05-08",
   "category": "Humanitarian & development",
   "name": "Warehouse / supplies"
  },
  {
   "code": "T05-09",
   "category": "Humanitarian & development",
   "name": "Contractors"
  },
  {
   "code": "T06-01",
   "category": "Health",
   "name": "Health workers"
  },
  {
   "code": "T06-02",
   "category": "Health",
   "name": "Hospital / clinic"
  },
  {
   "code": "T06-03",
   "category": "Health",
   "name": "Vaccination team"
  },
  {
   "code": "T07-01",
   "category": "Education",
   "name": "Teachers"
  },
  {
   "code": "T07-02",
   "category": "Education",
   "name": "Pupils / students"
  },
  {
   "code": "T07-03",
   "category": "Education",
   "name": "School / university"
  },
  {
   "code": "T08-01",
   "category": "Religious",
   "name": "Clerics / religious leaders"
  },
  {
   "code": "T08-02",
   "category": "Religious",
   "name": "Church"
  },
  {
   "code": "T08-03",
   "category": "Religious",
   "name": "Mosque"
  },
  {
   "code": "T08-04",
   "category": "Religious",
   "name": "Worshippers"
  },
  {
   "code": "T09-01",
   "category": "Media",
   "name": "Journalists"
  },
  {
   "code": "T09-02",
   "category": "Media",
   "name": "Media house"
  },
  {
   "code": "T10-01",
   "category": "Political",
   "name": "Politicians / candidates"
  },
  {
   "code": "T10-02",
   "category": "Political",
   "name": "Party office / rally"
  },
  {
   "code": "T10-03",
   "category": "Political",
   "name": "Activists / human-rights defenders"
  },
  {
   "code": "T10-04",
   "category": "Political",
   "name": "Protesters"
  },
  {
   "code": "T11-01",
   "category": "Business & commercial",
   "name": "Business owners"
  },
  {
   "code": "T11-02",
   "category": "Business & commercial",
   "name": "Shops / markets"
  },
  {
   "code": "T11-03",
   "category": "Business & commercial",
   "name": "Hotels / restaurants"
  },
  {
   "code": "T11-04",
   "category": "Business & commercial",
   "name": "Banks / mobile-money agents"
  },
  {
   "code": "T11-05",
   "category": "Business & commercial",
   "name": "Commercial vehicles / trucks"
  },
  {
   "code": "T11-06",
   "category": "Business & commercial",
   "name": "Mining / extractive sites"
  },
  {
   "code": "T11-07",
   "category": "Business & commercial",
   "name": "Private security guards"
  },
  {
   "code": "T12-01",
   "category": "Critical infrastructure",
   "name": "Telecom masts"
  },
  {
   "code": "T12-02",
   "category": "Critical infrastructure",
   "name": "Power / energy"
  },
  {
   "code": "T12-03",
   "category": "Critical infrastructure",
   "name": "Water"
  },
  {
   "code": "T12-04",
   "category": "Critical infrastructure",
   "name": "Roads / bridges"
  },
  {
   "code": "T12-05",
   "category": "Critical infrastructure",
   "name": "Airports / airstrips"
  },
  {
   "code": "T12-06",
   "category": "Critical infrastructure",
   "name": "Ports"
  },
  {
   "code": "T12-07",
   "category": "Critical infrastructure",
   "name": "Rail"
  },
  {
   "code": "T12-08",
   "category": "Critical infrastructure",
   "name": "Fuel depots / pipelines"
  },
  {
   "code": "T13-01",
   "category": "Non-state armed actors",
   "name": "AOG members"
  },
  {
   "code": "T13-02",
   "category": "Non-state armed actors",
   "name": "Criminal suspects"
  },
  {
   "code": "T13-03",
   "category": "Non-state armed actors",
   "name": "Community militia"
  },
  {
   "code": "T13-04",
   "category": "Non-state armed actors",
   "name": "Rival group members"
  },
  {
   "code": "T14-01",
   "category": "Property & livestock",
   "name": "Private residence"
  },
  {
   "code": "T14-02",
   "category": "Property & livestock",
   "name": "Livestock"
  },
  {
   "code": "T14-03",
   "category": "Property & livestock",
   "name": "Vehicles"
  },
  {
   "code": "T14-04",
   "category": "Property & livestock",
   "name": "Crops / farms"
  },
  {
   "code": "T15-01",
   "category": "Diplomatic",
   "name": "Diplomats"
  },
  {
   "code": "T15-02",
   "category": "Diplomatic",
   "name": "Embassies / consulates"
  },
  {
   "code": "T16-01",
   "category": "Unknown",
   "name": "Unknown"
  }
 ],
 "fieldValues": [
  {
   "field": "Severity",
   "value": "0",
   "label": "Information",
   "definition": "No incident: movement, statement, policy, peace event."
  },
  {
   "field": "Severity",
   "value": "1",
   "label": "Low",
   "definition": "Non-violent incident, no injury (arrest, seizure, theft, threat, protest)."
  },
  {
   "field": "Severity",
   "value": "2",
   "label": "Moderate",
   "definition": "Violence or attempted violence with no casualties (shooting, armed robbery, IED found)."
  },
  {
   "field": "Severity",
   "value": "3",
   "label": "Significant",
   "definition": "Injuries, abduction or major damage; no deaths."
  },
  {
   "field": "Severity",
   "value": "4",
   "label": "Serious",
   "definition": "1–4 deaths, or abduction of UN/INGO/foreign staff."
  },
  {
   "field": "Severity",
   "value": "5",
   "label": "Critical",
   "definition": "5+ deaths, mass-casualty attack, town captured, coup, or other strategic event."
  },
  {
   "field": "Event status",
   "value": "Confirmed",
   "label": "",
   "definition": "Two credible sources, or one authoritative source."
  },
  {
   "field": "Event status",
   "value": "Reported",
   "label": "",
   "definition": "Single source, not yet confirmed."
  },
  {
   "field": "Event status",
   "value": "Attempted / foiled",
   "label": "",
   "definition": "Attack or crime tried but stopped (replaces 'Attempted' as a tactic)."
  },
  {
   "field": "Event status",
   "value": "Claimed only",
   "label": "",
   "definition": "Claimed by a group, no independent report."
  },
  {
   "field": "Event status",
   "value": "Disputed",
   "label": "",
   "definition": "Sources contradict each other."
  },
  {
   "field": "Attribution confidence",
   "value": "Confirmed",
   "label": "",
   "definition": "Actor identified by credible source or own claim verified."
  },
  {
   "field": "Attribution confidence",
   "value": "Suspected",
   "label": "",
   "definition": "Actor inferred from modus operandi or location (replaces '(suspected)' in actor names)."
  },
  {
   "field": "Attribution confidence",
   "value": "Claimed",
   "label": "",
   "definition": "Actor claimed, not verified (replaces '(credible claim)')."
  },
  {
   "field": "Attribution confidence",
   "value": "Unknown",
   "label": "",
   "definition": "No basis for attribution."
  },
  {
   "field": "Actor size",
   "value": "Single",
   "label": "1",
   "definition": ""
  },
  {
   "field": "Actor size",
   "value": "Small group",
   "label": "2–5",
   "definition": ""
  },
  {
   "field": "Actor size",
   "value": "Medium group",
   "label": "6–15",
   "definition": ""
  },
  {
   "field": "Actor size",
   "value": "Large group",
   "label": "16–29",
   "definition": ""
  },
  {
   "field": "Actor size",
   "value": "Very large",
   "label": "30+",
   "definition": ""
  },
  {
   "field": "Actor size",
   "value": "Unknown",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Cattle / livestock",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Land / boundary",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Water / grazing",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Revenge / retaliation",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Political / elections",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Chieftaincy / leadership",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Ethnic / identity",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Resource extraction (mining, charcoal)",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Marriage / dowry",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Economic / criminal gain",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Ideological / religious",
   "label": "",
   "definition": ""
  },
  {
   "field": "Conflict driver",
   "value": "Unknown",
   "label": "",
   "definition": ""
  },
  {
   "field": "Kidnap outcome",
   "value": "Held",
   "label": "",
   "definition": ""
  },
  {
   "field": "Kidnap outcome",
   "value": "Released (ransom)",
   "label": "",
   "definition": ""
  },
  {
   "field": "Kidnap outcome",
   "value": "Released (no ransom)",
   "label": "",
   "definition": ""
  },
  {
   "field": "Kidnap outcome",
   "value": "Rescued",
   "label": "",
   "definition": ""
  },
  {
   "field": "Kidnap outcome",
   "value": "Escaped",
   "label": "",
   "definition": ""
  },
  {
   "field": "Kidnap outcome",
   "value": "Killed",
   "label": "",
   "definition": ""
  },
  {
   "field": "Kidnap outcome",
   "value": "Unknown",
   "label": "",
   "definition": ""
  },
  {
   "field": "Territorial change direction",
   "value": "Gained",
   "label": "",
   "definition": "Actor took control of the area."
  },
  {
   "field": "Territorial change direction",
   "value": "Lost",
   "label": "",
   "definition": "Actor lost or withdrew from the area under pressure."
  },
  {
   "field": "Territorial change direction",
   "value": "Contested",
   "label": "",
   "definition": "Control disputed / changing hands."
  },
  {
   "field": "Coding confidence",
   "value": "High",
   "label": "",
   "definition": "Source clear on actor, act and place."
  },
  {
   "field": "Coding confidence",
   "value": "Medium",
   "label": "",
   "definition": "One element inferred."
  },
  {
   "field": "Coding confidence",
   "value": "Low",
   "label": "",
   "definition": "Several elements inferred; review."
  },
  {
   "field": "Location precision",
   "value": "1",
   "label": "Exact",
   "definition": "Exact site or coordinates."
  },
  {
   "field": "Location precision",
   "value": "2",
   "label": "Near",
   "definition": "Town / village or within ~5 km."
  },
  {
   "field": "Location precision",
   "value": "3",
   "label": "District",
   "definition": "District / county / LGA level."
  },
  {
   "field": "Location precision",
   "value": "4",
   "label": "Region",
   "definition": "Province / state level."
  }
 ],
 "rules": [
  {
   "rule": "Unit",
   "guidance": "One record = one event: one actor (or pair), one place, one continuous period. A complex attack is one record; a wave of attacks on several towns is one record per town."
  },
  {
   "rule": "Sector",
   "guidance": "Sector follows the INITIATING actor, not the victim. SF arrest → SF. Al-Shabaab attack on SNA → AOG. SF on-duty abuse → SF > Use of Force & Misconduct."
  },
  {
   "rule": "Actor field",
   "guidance": "Actor holds the named group only. Group size goes in 'Actor size'; '(suspected)' and '(credible claim)' go in 'Attribution confidence'; never write 'Large', 'Single', '30+' or 'Unknown' with a suffix as the actor."
  },
  {
   "rule": "Joint actors",
   "guidance": "Use Actor 1 (initiator / primary) and Actor 2 (partner or opponent). For clashes where nobody knows who fired first, use Armed Engagement and list the parties in the order the source does."
  },
  {
   "rule": "Operation vs tactic",
   "guidance": "Operation = what happened (mode). Tactic = how (weapon, method, or place/item for robbery and seizures). 'Non-kinetic' and 'Non-firearm related' are NOT operations – recode by what happened."
  },
  {
   "rule": "Attempted",
   "guidance": "'Attempted' is an Event status, never a tactic."
  },
  {
   "rule": "Arrests",
   "guidance": "Tactic = scale of arrest. WHO was arrested (criminal suspect, AOG suspect, political, migrant) goes in Target."
  },
  {
   "rule": "Robbery",
   "guidance": "Weapon picks the operation (Firearm / Other weapon / none = Theft & Burglary). Tactic = where or what was taken."
  },
  {
   "rule": "Weapon precedence",
   "guidance": "If an IED starts the attack → IED (or IED-initiated ambush if gunfire follows on the same moving target). Two or more planned elements against one target → Complex Attack."
  },
  {
   "rule": "Direct Fire vs Armed Attack",
   "guidance": "Direct Fire = firing at a target. Armed Attack = attackers move onto the target to overrun, raid, seize or massacre."
  },
  {
   "rule": "Targeted killing vs homicide",
   "guidance": "Targeted killing = victim chosen for role or identity (official, elder, SF, informant, journalist). Homicide = personal or criminal motive."
  },
  {
   "rule": "RSF",
   "guidance": "Before 15 Apr 2023 the RSF is SF (Sudanese state paramilitary). From 15 Apr 2023 code RSF as AOG."
  },
  {
   "rule": "Pro-government militias",
   "guidance": "Wazalendo, Ma'awisley, CJTF, VDP, Darfur Joint Forces = SF > Pro-government militia. If they act for their own communal or criminal ends, code COM or CRM."
  },
  {
   "rule": "Communal vs AOG",
   "guidance": "Code by the act. White Army or CODECO fighting state forces → AOG. Nuer or Lendu youth raiding cattle → COM."
  },
  {
   "rule": "Bandits",
   "guidance": "NW Nigeria bandits = CRM > Armed Banditry. Lakurawa, Ansaru, Mahmuda, JAS/ISWAP = AOG."
  },
  {
   "rule": "SSC-Khaatumo / Somaliland",
   "guidance": "Fighting between SSC-Khaatumo forces and Somaliland forces is an armed engagement between forces, not 'Political'."
  },
  {
   "rule": "ADF / ASWJ",
   "guidance": "'ADF' in DRC/Uganda = Allied Democratic Forces (ISCAP). 'ADF' in Cameroon = Ambazonia Defence Forces. 'ASWJ' in Somalia = Sufi militia; in Mozambique the insurgency = IS Mozambique."
  },
  {
   "rule": "Unknown gunmen",
   "guidance": "Assign the sector that is most likely on the evidence (e.g. Mogadishu targeted killing → AOG / Al-Shabaab) and set Attribution confidence = Suspected. If there is no basis, use CRM > Criminals – unidentified."
  },
  {
   "rule": "UXO",
   "guidance": "Old ordnance going off = ACC > Explosive Remnants of War. A device deliberately placed, even if it explodes later, = AOG > IED."
  },
  {
   "rule": "Claims",
   "guidance": "A claim alone = AOG > Claims & Propaganda. When the attack is confirmed, code the attack and link the claim."
  },
  {
   "rule": "Mission names",
   "guidance": "Use one actor for AMISOM/ATMIS/AUSSOM; the date tells you which mandate applied."
  },
  {
   "rule": "Air & drone strikes",
   "guidance": "Airstrikes and drone strikes are tactics under Direct Fire (AOG and SF). Pick the platform: fixed-wing, helicopter, drone, international partner. Drone sightings with no strike = Movement & Presence (AOG) or Security Operation > Air reconnaissance (SF)."
  },
  {
   "rule": "Territorial change",
   "guidance": "Any change of control over a town, district, base or route = Territorial Control > Territorial change, for the actor that gained or lost it. Always fill 'Territorial change direction'. Where both sides are coded, use one record from the initiator's side."
  },
  {
   "rule": "Designated criminal groups",
   "guidance": "Cartels and gangs designated as terrorist organisations (e.g. Tren de Aragua, CJNG, Viv Ansanm) are in the NSAG register. Code their violence as NSAG (code AOG); their purely criminal acts (trafficking) may stay CRM by your own policy – be consistent."
  },
  {
   "rule": "Designations",
   "guidance": "US FTO dates are from the State Department list (checked Sep 2026). UK proscription flags are indicative. Re-check official lists before publishing."
  },
  {
   "rule": "Spelling",
   "guidance": "Pick values from the lists only. Free text goes in Details / narrative. Do not invent new labels without updating this codebook."
  }
 ]
};
