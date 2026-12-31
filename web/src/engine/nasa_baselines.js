// Verified public NASA / peer-reviewed constants & Dec 17, 2026 Architecture Technology Gaps.
// Zero financial ROI guesses — strictly physical mass, power, thermal, and sustainability metrics.

export const STEFAN_BOLTZMANN = 5.670374419e-8; // W / (m^2 * K^4)

export const SOURCES = [
  {
    id: "NASA-M2M-2026",
    title: "NASA Human Exploration Architecture (Dec 17, 2026): Vol 02 Moon Base, Vol 03 Mars, 57 Tech Gaps",
    url: "https://www.nasa.gov/architecture/",
    gaps: ["TG-0301", "TG-0505", "TG-0603", "TG-0606", "TG-0801", "TG-0802", "TG-0901", "TG-0902", "TG-1106"],
  },
  {
    id: "NASA-BVAD",
    title: "NASA Life Support Baseline Values & Assumptions Document (NASA/TP-2015-218570/REV2)",
    url: "https://ntrs.nasa.gov/citations/20210024855",
  },
  {
    id: "NASA-FSP",
    title: "NASA/DOE Fission Surface Power (40 kWe continuous, <=6 t incl. reactor radiator, 10-yr life)",
    url: "https://www.nasa.gov/exploration-systems-development-mission-directorate/fission-surface-power/",
  },
  {
    id: "NASA-DRA5",
    title: "NASA Mars DRA 5.0 (NASA/SP-2009-566) & post-DRA-5.0 water-fed Sabatier ISRU studies",
    url: "https://ntrs.nasa.gov/citations/20090012109",
  },
  {
    id: "APPELBAUM-1990",
    title: "Appelbaum & Flood (NASA TM-102299) — Martian Surface Solar Irradiance vs Optical Depth (τ)",
    url: "https://ntrs.nasa.gov/citations/19900017545",
  },
  {
    id: "MAZARICO-2011",
    title: "Mazarico et al. (Icarus 2011) — LRO LOLA Lunar South Pole Illumination & Topographic Shadows",
    url: "https://doi.org/10.1016/j.icarus.2010.10.030",
  },
  {
    id: "LCROSS-2010",
    title: "Colaprete et al. (Science 2010) — LCROSS Cabeus Impact (5.6 wt% H₂O, extreme lunar outlier)",
    url: "https://doi.org/10.1126/science.1186986",
  },
  {
    id: "DIVINER-PSR",
    title: "NASA LRO Diviner Depth-to-Ice-Table (QuickMap: 'South Pole Ice Depth Stability - Current') & 1 wt% Conservative PSR Average Baseline",
    url: "https://quickmap.lroc.asu.edu",
  },
  {
    id: "SPACEX-LUNARLINK",
    title: "SpaceX FCC Application (Dec 28, 2026) — Lunarlink Constellation (288 lunar-orbit + 317 cislunar comms/nav satellites for shadowed PSR operations)",
    url: "https://www.spacex.com/",
  },
  {
    id: "PIQUEUX-2019",
    title: "Piqueux et al. (GRL 2019) — MRO/MCS & Mars Odyssey THEMIS Shallow Buried Ice Map (Arcadia Planitia)",
    url: "https://doi.org/10.1029/2019GL083947",
  },
  {
    id: "BRAMSON-2015",
    title: "Bramson et al. (GRL 2015) — MRO/SHARAD Radar Detection of Widespread Excess Ice in Arcadia Planitia",
    url: "https://doi.org/10.1002/2015GL064844",
  },
  {
    id: "NASA-TREK-WMTS",
    title: "NASA Solar System Treks (Moon Trek & Mars Trek) — Official LRO WAC/LOLA/Diviner & Viking/MOLA/THEMIS Orbital Tile Services",
    url: "https://trek.nasa.gov/",
  },
  {
    id: "NASA-ARTEMIS-III",
    title: "NASA Artemis III Candidate Lunar South Pole Landing Regions (Connecting Ridge, Peak Near Shackleton, Haworth, Nobile, Malapert)",
    url: "https://www.nasa.gov/missions/artemis/nasa-identifies-candidate-regions-for-landing-next-americans-on-moon/",
  },
  {
    id: "NASA-MOXIE-2023",
    title: "NASA Mars 2020 Perseverance / MOXIE — Demonstrated CO₂-to-O₂ ISRU at Jezero Crater (equatorial site lacking shallow water ice for CH₄)",
    url: "https://mars.nasa.gov/mars2020/spacecraft/instruments/moxie/",
  },
];

// NASA BVAD Table 4-4 planetary surface metabolic & potable baselines
export const CREW_BVAD = {
  o2KgPerCrewDay: 0.84,
  waterPotableKgPerCrewDay: 3.50, // Potable + food rehydration (excludes hygiene/laundry water loop)
  foodPackagedKgPerCrewDay: 1.83, // Hydrated packaged food + packaging mass (dry food mass = 0.62 kg/CM-day)
  baseHabitatPowerKw: 12.0, // Pressurization, avionics, internal fans/pumps
  powerPerCrewKw: 1.5,
  eclssModes: {
    open: {
      label: "Open-Loop (75% H₂O / 42% O₂)",
      waterRecycle: 0.75,
      o2Recycle: 0.42,
      foodOffset: 0.0,
      extraKwPerCrew: 0.4,
      massPerCrewT: 0.45,
    },
    closed: {
      label: "Closed-Loop ECLSS (95% H₂O / 85% O₂)",
      waterRecycle: 0.95,
      o2Recycle: 0.85,
      foodOffset: 0.0,
      extraKwPerCrew: 1.1,
      massPerCrewT: 0.95,
    },
    hydroponics: {
      label: "Closed-Loop + Hydroponics (96% H₂O / 92% O₂ / 35% Food)",
      waterRecycle: 0.96,
      o2Recycle: 0.92,
      foodOffset: 0.35,
      extraKwPerCrew: 4.0, // Honest LED grow-light electrical penalty
      massPerCrewT: 2.1,
    },
  },
};

export const HARDWARE = {
  fspReactor: {
    id: "fsp",
    name: "40 kWe Fission Reactor (NASA FSP)",
    powerKw: 40.0,
    heatKw: 120.0, // 25% conversion efficiency -> 120 kWth rejected by FSP's OWN radiator
    massT: 6.0, // NASA FSP <=6.0 t requirement ALREADY includes its own Ti-water radiator
    radiatorTempK: 385.0,
    transferFactor: 0.85, // High Moon->Mars commonality (Mars adds dust/convection shroud)
    gap: "TG-0901 / TG-0902",
  },
  solarArray: {
    id: "solar",
    name: "Sun-Tracking Solar Array",
    cellEfficiency: 0.25,
    deliveryEfficiency: 0.88,
    massKgPerM2: 4.2, // Lightweight ROSA-class blanket + mast
    transferFactor: 0.30, // Low commonality: 1/6g vacuum tall towers vs 0.38g Mars 60 m/s wind loads
    gap: "TG-0301",
  },
  battery: {
    id: "battery",
    name: "Li-Ion Energy Storage",
    specificEnergyKwhPerT: 150.0, // 150 Wh/kg pack level
    roundTripEff: 0.88, // Split symmetrically sqrt(0.88) charge & sqrt(0.88) discharge
    maxDoD: 0.85,
    transferFactor: 0.85,
    gap: "TG-0301",
  },
  radiator: {
    id: "radiator",
    name: "Deployable Thermal Radiator",
    emissivity: 0.90,
    finEfficiency: 0.85,
    habTempK: 285.0, // Second-law compliant loop rejecting 21 C (294 K) cabin heat
    procTempK: 305.0, // Mid-temp ISRU / ZBO cryocooler rejection loop
    massKgPerM2: 6.5,
    transferFactor: 0.75,
    gap: "DN-028 L",
  },
  habitat: {
    id: "habitat",
    name: "Shielded Pressurized Habitat",
    baseMassT: 14.0,
    massPerCrewT: 1.5,
    transferFactor: 0.75,
    gap: "TG-0306 / TG-0308",
  },
  eclss: {
    transferFactor: 0.90,
  },
  isruPlant: {
    id: "isru",
    name: "ISRU Excavation + Chemical Plant",
    moonMassT: 8.5, // PSR ice miner + thermal extractor + PEM electrolyzer + cryo liquefier
    marsMassT: 10.5, // Shallow ice trencher + CO2 freezer + Sabatier + cryo
    // Stoichiometric usable propellant yields (accounting for O/F mixture ratio!):
    // Moon 6:1 LOX/LH2: 1 kg H2O -> 0.1119 kg H2 + 0.8881 kg O2 -> 0.7833 kg usable 6:1 prop + 0.2167 kg excess O2
    moonOF: 6.0,
    moonUsablePropPerKgWater: 0.7833,
    moonExcessO2PerKgWater: 0.2167,
    // Separate ore-grade-independent chemical/cryo work from ore-grade-dependent PSR regolith heating!
    // Electrolysis (6.64) + 20K LH2 liquefaction (2.29) + 90K LOX liquefaction (0.94) = 9.9 kWh per kg usable 6:1 prop
    moonChemCryoKwhPerKgProp: 9.9,
    // Thermal extraction per kg H2O from 40 K PSR regolith:
    //   Ice sublimation/heating (~0.83 kWh/kg / 0.55 thermal eff = 1.51 kWh)
    //   + Dry regolith heating (0.047 kWh/kg / 0.55 = 0.085 kWh per kg dirt heated)
    //   + Mechanical excavation/haulage (0.006 kWh per kg dirt dug, scaled by overburden stripping depth)
    moonIceSublimKwhPerKgH2O: 1.51,
    moonRegolithHeatKwhPerKgDirt: 0.085,
    moonExcavationKwhPerKgDirt: 0.006,
    moonO2ElectrolysisKwhPerKg: 6.2,
    moonWasteHeatFrac: 0.68,
    // Mars 3.5:1 Methalox (DRA 5.0-derived water-fed Sabatier):
    // 1 kg H2O + CO2 -> 0.4452 kg CH4 + 1.7763 kg O2 -> 2.0034 kg usable 3.5:1 prop + 0.2181 kg excess O2
    marsOF: 3.5,
    marsUsablePropPerKgWater: 2.0034,
    marsExcessO2PerKgWater: 0.2181,
    marsKwhPerKgProp: 13.0, // Ice trenching (40 wt%) + CO2 capture + electrolysis + Sabatier + cryo
    marsWaterMineKwhPerKg: 0.8,
    marsO2ElectrolysisKwhPerKg: 5.8,
    marsWasteHeatFrac: 0.75, // Chemical enthalpy of CH4+2O2 is 3.09 kWh/kg (~25% of 13 kWh/kg)
    transferFactor: 0.40, // Mining/electrolysis partially shared; Moon has no CO2 Sabatier
    gap: "TG-0603 / TG-0606",
  },
  cryoTank: {
    moonTankMassFrac: 0.10, // Low-density LH2 + LOX tanks (~10% of capacity)
    marsTankMassFrac: 0.065, // Denser Methalox tanks (~6.5% of capacity)
    transferFactor: 0.50,
  },
  zboCryo: {
    id: "zbo",
    name: "Active Zero-Boil-Off Cryocooler (TG-1106)",
    baseMassT: 2.2,
    // Surface-area scaling: active power ~ (storedT / refT)^(2/3)
    moonRefT: 15.0,
    moonRefKw: 2.6, // 20 K LH2 + 90 K LOX two-stage active cryocooling
    marsRefT: 30.0,
    marsRefKw: 1.9, // 90-112 K LOX/CH4 single-stage cryocooling
    // Separate fuel vs oxidizer passive MLI boil-off rates (%/day or %/sol)
    passiveMoonLh2PctDay: 0.55, // 20 K LH2 boils off ~9x faster than LOX -> breaks 6:1 O/F ratio!
    passiveMoonLoxPctDay: 0.06,
    passiveMarsCh4PctSol: 0.08,
    passiveMarsLoxPctSol: 0.10,
    transferFactor: 0.45, // 20 K LH2 cryocooler differs substantially from 90-110 K Methalox
    gap: "TG-1106",
  },
  dustShield: {
    id: "dust",
    name: "Sintered Pad + Dust Mitigation (TG-0801/0802)",
    massT: 3.5,
    solarMitigationFactor: 0.85, // Cuts dust-induced solar degradation by 85%
    radiatorMitigationFactor: 0.80, // Cuts plume/aeolian dust emissivity degradation on radiators
    transferFactor: 0.35, // Lunar electrostatic vacuum dust vs Martian windblown dust
    gap: "TG-0801 / TG-0802 / TG-0505",
  },
  lunarlinkRelay: {
    id: "lunarlink",
    name: "Lunarlink Orbital PSR Relay (SpaceX 288-sat)",
    terminalMassT: 0.15, // User laser/RF surface terminal
    surfaceTowerMassT: 0.95, // Fallback tall rim relay mast if no orbital constellation
    relayUptimeFactor: 0.98, // Continuous PSR crater-floor teleoperation & navigation
    noRelayUptimeFactor: 0.65, // Direct-to-Earth rim occlusion limits shadowed-crater mining duty cycle
    transferFactor: 0.80,
  },
};

export const WORLDS = {
  moon: {
    id: "moon",
    name: "Moon · Shackleton Rim",
    coords: "89.5°S, 0.0°E",
    dayUnit: "day",
    dayUnitPlural: "days",
    hoursPerDay: 24.0,
    durationDays: 365,
    stepHours: 6.0, // 1,460 steps/yr
    solarConstantWm2: 1361.0,
    synodicCycleDays: 29.53,
    sunlitFraction: 0.86, // Mazarico et al. 2011 Shackleton connecting ridge
    eventName: "120-hour Winter Topographic Shadow",
    eventShort: "120h Shadow",
    eventStartDay: 180,
    eventEndDay: 185, // 5 full Earth days = 120 hours of polar winter occultation
    sinkK: 215.0,
    iceWtPct: 1.0, // Conservative average lunar PSR baseline; LCROSS 5.6 wt% is an extreme outlier
    iceDepthM: 0.5, // NASA LRO Diviner depth-to-ice-table (<0 surface, 0-2.5m buried, >2.5m too warm/deep)
    propellantName: "LOX / LH₂ (6:1)",
    targetPropellantT: 15.0,
    dustDecayPctPerDay: 0.06,
    radiatorDustMaxLoss: 0.18, // Up to 18% radiator performance loss without sintered landing pad
  },
  mars: {
    id: "mars",
    name: "Mars · Arcadia Planitia",
    coords: "46.7°N, 188.0°E",
    dayUnit: "sol",
    dayUnitPlural: "sols",
    hoursPerDay: 24.66, // True Martian mean solar day
    durationDays: 780, // 26-month Earth-Mars synodic window
    stepHours: 2.055, // 12 steps per sol (2-hr quadrature -> <0.4% insolation error!) -> 9,360 steps
    latitudeDeg: 46.7,
    obliquityDeg: 25.19,
    solarConstantWm2: 589.0, // Mean TOA Mars solar constant
    eccentricity: 0.0934,
    orbitalYearDays: 668.6,
    startLsDeg: 90.0, // Landing at Northern Summer Solstice (Ls=90); perihelion (Ls=251) hits ~Sol 299!
    perihelionLsDeg: 251.0,
    clearTau: 0.5, // Clear-sky Martian background dust optical depth
    stormTau: 5.5, // Global dust storm optical depth (Ls ~252-284, perihelion season!)
    eventName: "60-sol Global Dust Storm (τ 0.5 → 5.5, Perihelion)",
    eventShort: "60-sol Storm",
    eventStartDay: 300,
    eventEndDay: 360,
    sinkK: 225.0,
    iceWtPct: 40.0, // Piqueux 2019 / Bramson 2015 Arcadia Planitia buried ice
    propellantName: "Methalox · LOX / CH₄ (3.5:1)",
    targetPropellantT: 30.0, // MAV return propellant baseline
    dustDecayPctPerDay: 0.12,
    radiatorDustMaxLoss: 0.15,
  },
};

export const PRESETS = {
  moon: {
    fsp_sustainable: {
      label: "2× FSP · 1% PSR Ice + Lunarlink (Recommended)",
      crew: 4,
      fspCount: 2,
      solarM2: 0,
      batteryMwh: 0.2,
      eclss: "closed",
      isruOn: true,
      isruPowerKw: 45,
      zboCryo: true,
      dustShield: true,
      lunarlinkRelay: true,
      moonIceWtPct: 1.0,
      moonIceDepthM: 0.5,
      targetPropT: 15,
    },
    lcross_trap: {
      label: "LCROSS Trap: 25 kW Plant at 1% Ice (Fails!)",
      crew: 4,
      fspCount: 2,
      solarM2: 0,
      batteryMwh: 0.2,
      eclss: "closed",
      isruOn: true,
      isruPowerKw: 25,
      zboCryo: true,
      dustShield: true,
      lunarlinkRelay: true,
      moonIceWtPct: 1.0,
      moonIceDepthM: 0.5,
      targetPropT: 15,
    },
    solar_only: {
      label: "Solar + 3.2 MWh Battery (120h Shadow Test)",
      crew: 4,
      fspCount: 0,
      solarM2: 260,
      batteryMwh: 3.2,
      eclss: "closed",
      isruOn: true,
      isruPowerKw: 45,
      zboCryo: true,
      dustShield: false,
      lunarlinkRelay: true,
      moonIceWtPct: 1.0,
      moonIceDepthM: 0.5,
      targetPropT: 15,
    },
    passive_cryo_trap: {
      label: "2× FSP + Passive Cryo (TG-1106 Boil-Off)",
      crew: 4,
      fspCount: 2,
      solarM2: 0,
      batteryMwh: 0.2,
      eclss: "closed",
      isruOn: true,
      isruPowerKw: 45,
      zboCryo: false,
      dustShield: true,
      lunarlinkRelay: true,
      moonIceWtPct: 1.0,
      moonIceDepthM: 0.5,
      targetPropT: 15,
    },
  },
  mars: {
    fsp_sustainable: {
      label: "2× 40 kWe FSP + Sabatier (30 t MAV)",
      crew: 4,
      fspCount: 2,
      solarM2: 0,
      batteryMwh: 0.2,
      eclss: "closed",
      isruOn: true,
      isruPowerKw: 25,
      zboCryo: true,
      dustShield: true,
      targetPropT: 30,
    },
    solar_only: {
      label: "3,000 m² Solar + 4 MWh Battery (Dust Storm Test)",
      crew: 4,
      fspCount: 0,
      solarM2: 3000,
      batteryMwh: 4.0,
      eclss: "closed",
      isruOn: true,
      isruPowerKw: 25,
      zboCryo: true,
      dustShield: true,
      targetPropT: 30,
    },
    starship_refuel: {
      label: "Starship Full Refuel (1,200 t · MW Scale!)",
      crew: 6,
      fspCount: 25, // 1.0 MW continuous nuclear for 1,200 t Methalox over 780 sols
      solarM2: 0,
      batteryMwh: 1.0,
      eclss: "hydroponics",
      isruOn: true,
      isruPowerKw: 860,
      zboCryo: true,
      dustShield: true,
      targetPropT: 1200,
    },
  },
};
