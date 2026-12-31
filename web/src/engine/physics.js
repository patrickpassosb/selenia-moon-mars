// Headless, pure-JS Moon & Mars Sustainable Base physics engine.
// Zero DOM/UI dependencies — runs identically in browser, CLI, and node:test.

import { CREW_BVAD, HARDWARE, PRESETS, STEFAN_BOLTZMANN, WORLDS } from "./nasa_baselines.js";

const DEG2RAD = Math.PI / 180;

/**
 * Stefan-Boltzmann net heat rejection per m^2 (two-sided panel with fin efficiency) in kWth/m^2.
 */
export function radiatorKwPerM2(
  sinkK,
  tempK = HARDWARE.radiator.habTempK,
  eps = HARDWARE.radiator.emissivity,
  finEff = HARDWARE.radiator.finEfficiency,
) {
  const netW = 2.0 * eps * finEff * STEFAN_BOLTZMANN * (Math.pow(tempK, 4) - Math.pow(sinkK, 4));
  return Math.max(0.01, netW / 1000.0);
}

/**
 * Compute instantaneous solar irradiance (W/m^2 on sun-tracking collector) and event state at time `day`.
 * - Moon (Shackleton Rim 89.5°S): vertical polar tracking tower in vacuum, 86% sunlit + 120h winter shadow.
 * - Mars (Arcadia Planitia 46.7°N): true latitude/obliquity diurnal elevation, orbital eccentricity phased so
 *   the 60-sol global dust storm hits near perihelion (Ls ~252°-284°), and Appelbaum-Flood atmospheric dust τ.
 */
export function solarEnvironment(world, day) {
  const inEvent = day >= world.eventStartDay && day < world.eventEndDay;
  if (world.id === "moon") {
    if (inEvent) {
      return { sunlit: false, inEvent: true, irradianceWm2: 0.0 };
    }
    const phase = ((day % world.synodicCycleDays) + world.synodicCycleDays) % world.synodicCycleDays;
    const litWindow = world.synodicCycleDays * world.sunlitFraction;
    const sunlit = phase < litWindow;
    return {
      sunlit,
      inEvent: false,
      irradianceWm2: sunlit ? world.solarConstantWm2 : 0.0,
    };
  }

  // Mars: solar longitude Ls (deg), orbital eccentricity, declination, and diurnal elevation at 46.7°N
  const lsDeg = (world.startLsDeg + (360.0 * day) / world.orbitalYearDays) % 360.0;
  const nuRad = (lsDeg - world.perihelionLsDeg) * DEG2RAD;
  const e = world.eccentricity;
  const eccFactor = Math.pow((1.0 + e * Math.cos(nuRad)) / (1.0 - e * e), 2);
  const toaWm2 = world.solarConstantWm2 * eccFactor;

  const latRad = world.latitudeDeg * DEG2RAD;
  const declRad = Math.asin(Math.sin(world.obliquityDeg * DEG2RAD) * Math.sin(lsDeg * DEG2RAD));
  const fracSol = ((day % 1.0) + 1.0) % 1.0;
  // Noon at fracSol = 0.50, midnight at fracSol = 0.00
  const hourAngle = (fracSol - 0.5) * 2.0 * Math.PI;
  const sinAlt = Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngle);

  if (sinAlt <= 0.01) {
    return { sunlit: false, inEvent, irradianceWm2: 0.0, lsDeg: Number(lsDeg.toFixed(1)) };
  }

  const tau = inEvent ? world.stormTau : world.clearTau;
  const airmass = 1.0 / Math.max(sinAlt, 0.09);
  const directTrans = Math.exp(-tau * airmass);
  // Forward-scattered Martian diffuse sky flux (Appelbaum & Flood NASA TM-102299 approximation)
  const diffuseTrans = 0.42 * sinAlt * (1.0 - directTrans) * Math.exp(-0.28 * tau);
  const irradianceWm2 = toaWm2 * (directTrans + diffuseTrans);

  return {
    sunlit: true,
    inEvent,
    irradianceWm2,
    lsDeg: Number(lsDeg.toFixed(1)),
  };
}

/**
 * Active ZBO cryocooler electrical demand (kWe), scaling with tank surface area (M^(2/3)).
 */
export function activeZboPowerKw(worldId, storedPropT) {
  if (storedPropT <= 0.01) return 0.0;
  const refT = worldId === "moon" ? HARDWARE.zboCryo.moonRefT : HARDWARE.zboCryo.marsRefT;
  const refKw = worldId === "moon" ? HARDWARE.zboCryo.moonRefKw : HARDWARE.zboCryo.marsRefKw;
  return refKw * Math.pow(storedPropT / refT, 2 / 3);
}

/**
 * Lunar PSR water extraction energy (kWh per kg H2O) and propellant energy (kWh per kg 6:1 LOX/LH2)
 * as an explicit physical function of ore grade (wt%) and NASA LRO Diviner depth-to-ice-table (m).
 * - wtPct = 1.0% (Prof. Lucey conservative PSR avg): 100 kg dirt heated per 1 kg H2O -> ~10.6 kWh/kg H2O -> ~23.4 kWh/kg prop.
 * - wtPct = 5.6% (LCROSS Cabeus extreme outlier): 17.9 kg dirt heated per 1 kg H2O -> ~3.1 kWh/kg H2O -> ~13.9 kWh/kg prop.
 * - digDepthM > 2.5 m: stability table deeper than 2.5 m -> shallow surface ISRU unviable (returns viable: false).
 */
export function lunarIsruEnergy(wtPct = 1.0, digDepthM = 0.5) {
  const safeWt = Math.max(0.2, Math.min(10.0, Number(wtPct)));
  const depth = Number(digDepthM);
  const viable = depth <= 2.5;
  const regolithPerKgH2O = 100.0 / safeWt;
  // Overburden stripping: dry surface layer above buried ice (0..2.5 m) requires mechanical digging/haulage, not oven baking
  const overburdenFactor = depth > 0 ? 1.0 + 0.6 * depth : 1.0;
  const waterMineKwhPerKg =
    HARDWARE.isruPlant.moonIceSublimKwhPerKgH2O +
    regolithPerKgH2O * HARDWARE.isruPlant.moonRegolithHeatKwhPerKgDirt +
    regolithPerKgH2O * HARDWARE.isruPlant.moonExcavationKwhPerKgDirt * overburdenFactor;
  const kwhPerKgProp =
    HARDWARE.isruPlant.moonChemCryoKwhPerKgProp +
    waterMineKwhPerKg / HARDWARE.isruPlant.moonUsablePropPerKgWater;
  return {
    viable,
    wtPct: safeWt,
    digDepthM: depth,
    regolithPerKgH2O,
    overburdenFactor,
    waterMineKwhPerKg,
    kwhPerKgProp,
  };
}

/**
 * Run a deterministic mission simulation for Moon (365 Earth days) or Mars (780 sols).
 */
export function simulateBase(rawConfig) {
  const world = WORLDS[rawConfig.world === "mars" ? "mars" : "moon"];
  const eclssKey = CREW_BVAD.eclssModes[rawConfig.eclss] ? rawConfig.eclss : "closed";
  const eclss = CREW_BVAD.eclssModes[eclssKey];

  const cfg = {
    world: world.id,
    crew: Math.max(1, Math.min(20, Number(rawConfig.crew ?? 4))),
    fspCount: Math.max(0, Math.min(120, Number(rawConfig.fspCount ?? 2))),
    solarM2: Math.max(0, Math.min(20000, Number(rawConfig.solarM2 ?? 0))),
    batteryMwh: Math.max(0, Math.min(50, Number(rawConfig.batteryMwh ?? 0.2))),
    eclss: eclssKey,
    isruOn: Boolean(rawConfig.isruOn ?? true),
    isruPowerKw: Math.max(0, Math.min(4000, Number(rawConfig.isruPowerKw ?? (world.id === "moon" ? 45 : 25)))),
    zboCryo: Boolean(rawConfig.zboCryo ?? true),
    dustShield: Boolean(rawConfig.dustShield ?? true),
    lunarlinkRelay: Boolean(rawConfig.lunarlinkRelay ?? true),
    moonIceWtPct: Math.max(0.2, Math.min(10.0, Number(rawConfig.moonIceWtPct ?? WORLDS.moon.iceWtPct))),
    moonIceDepthM: Math.max(-0.5, Math.min(3.0, Number(rawConfig.moonIceDepthM ?? WORLDS.moon.iceDepthM))),
    targetPropT: Math.max(5, Math.min(1500, Number(rawConfig.targetPropT ?? world.targetPropellantT))),
  };

  // Core life-support & habitat continuous electrical load (kWe) — Priority 1
  const lifeSupportKw =
    CREW_BVAD.baseHabitatPowerKw +
    cfg.crew * (CREW_BVAD.powerPerCrewKw + eclss.extraKwPerCrew);

  // Crew daily net consumable needs (kg/day or kg/sol)
  const dayScale = world.hoursPerDay / 24.0;
  const netO2KgPerDay = cfg.crew * CREW_BVAD.o2KgPerCrewDay * (1.0 - eclss.o2Recycle) * dayScale;
  const netWaterKgPerDay = cfg.crew * CREW_BVAD.waterPotableKgPerCrewDay * (1.0 - eclss.waterRecycle) * dayScale;
  const netFoodKgPerDay = cfg.crew * CREW_BVAD.foodPackagedKgPerCrewDay * (1.0 - eclss.foodOffset) * dayScale;

  const fspPowerKw = cfg.fspCount * HARDWARE.fspReactor.powerKw;
  const fspHeatKw = cfg.fspCount * HARDWARE.fspReactor.heatKw;

  // Time-stepped simulation
  const dtHours = world.stepHours;
  const dtDays = dtHours / world.hoursPerDay;
  const totalSteps = Math.round(world.durationDays / dtDays);

  const batteryCapKwh = cfg.batteryMwh * 1000.0;
  const batteryFloorKwh = batteryCapKwh * (1.0 - HARDWARE.battery.maxDoD);
  const battOneWayEff = Math.sqrt(HARDWARE.battery.roundTripEff); // Symmetric charge/discharge loss
  let batteryKwh = batteryCapKwh;

  // Separate cryogenic tanks for fuel (LH2 or CH4) and oxidizer (LOX), capped at 1.05x targetPropT
  const ofRatio = world.id === "moon" ? HARDWARE.isruPlant.moonOF : HARDWARE.isruPlant.marsOF;
  const tankCapKg = cfg.targetPropT * 1050.0;
  const fuelCapKg = tankCapKg / (1.0 + ofRatio);
  const oxCapKg = tankCapKg - fuelCapKg;
  let storedFuelKg = 0.0;
  let storedOxKg = 0.0;

  let totalPropProducedKg = 0.0;
  let totalBoiloffKg = 0.0;
  let totalWaterMinedKg = 0.0;
  let totalCrewWaterNeedKg = 0.0;
  let totalCrewWaterFromIsruKg = 0.0;
  let totalCrewO2NeedKg = 0.0;
  let totalCrewO2FromIsruKg = 0.0;
  let excessO2BufferKg = 0.0;

  let blackoutHours = 0.0;
  let eventBlackoutHours = 0.0;
  let minBatteryPct = batteryCapKwh > 0 ? 100.0 : null;
  let peakSimIsruKw = 0.0;
  let peakSimZboKw = 0.0;
  let firstFailure = null;

  const isru = HARDWARE.isruPlant;
  const lunarEnergy = world.id === "moon" ? lunarIsruEnergy(cfg.moonIceWtPct, cfg.moonIceDepthM) : null;
  const iceTableViable = world.id === "moon" ? lunarEnergy.viable : true;
  const psrCommsUptime = world.id === "moon"
    ? (cfg.lunarlinkRelay ? HARDWARE.lunarlinkRelay.relayUptimeFactor : HARDWARE.lunarlinkRelay.noRelayUptimeFactor)
    : 1.0;
  const activeIceWtPct = world.id === "moon" ? lunarEnergy.wtPct : world.iceWtPct;

  const kwhPerKgProp = world.id === "moon" ? lunarEnergy.kwhPerKgProp : isru.marsKwhPerKgProp;
  const usablePropPerKgWater = world.id === "moon" ? isru.moonUsablePropPerKgWater : isru.marsUsablePropPerKgWater;
  const excessO2PerKgWater = world.id === "moon" ? isru.moonExcessO2PerKgWater : isru.marsExcessO2PerKgWater;
  const waterMineKwhPerKg = world.id === "moon" ? lunarEnergy.waterMineKwhPerKg : isru.marsWaterMineKwhPerKg;
  const o2ElecKwhPerKg = world.id === "moon" ? isru.moonO2ElectrolysisKwhPerKg : isru.marsO2ElectrolysisKwhPerKg;

  const passiveFuelFracPerDay =
    (world.id === "moon" ? HARDWARE.zboCryo.passiveMoonLh2PctDay : HARDWARE.zboCryo.passiveMarsCh4PctSol) / 100.0;
  const passiveOxFracPerDay =
    (world.id === "moon" ? HARDWARE.zboCryo.passiveMoonLoxPctDay : HARDWARE.zboCryo.passiveMarsLoxPctSol) / 100.0;

  const effSolarDustDecay =
    (world.dustDecayPctPerDay / 100.0) * (cfg.dustShield ? 1.0 - HARDWARE.dustShield.solarMitigationFactor : 1.0);

  // Even step multiple eliminates diurnal aliasing in telemetry charts
  const stepsPerDay = Math.round(1.0 / dtDays);
  const rawBucket = Math.max(stepsPerDay, Math.floor(totalSteps / 90));
  const sampleEvery = Math.max(stepsPerDay, Math.round(rawBucket / stepsPerDay) * stepsPerDay);
  const series = [];
  let bCount = 0, bGenSum = 0, bSolarSum = 0, bLoadSum = 0, bInEvent = false, bBlackout = false;

  const usablePropKg = () => Math.min(storedFuelKg * (1.0 + ofRatio), storedOxKg * (1.0 + 1.0 / ofRatio));

  for (let step = 0; step < totalSteps; step++) {
    // Evaluate at step midpoint so 4 steps/sol sample 03:00, 09:00, 15:00, 21:00 symmetrically
    const day = (step + 0.5) * dtDays;
    const env = solarEnvironment(world, day);

    const dustRetention = Math.max(0.45, Math.exp(-effSolarDustDecay * day));
    const solarKw =
      (cfg.solarM2 * env.irradianceWm2 * HARDWARE.solarArray.cellEfficiency * HARDWARE.solarArray.deliveryEfficiency * dustRetention) /
      1000.0;
    const genKw = fspPowerKw + solarKw;

    // 1. PRIORITY 1 — Crew Life Support (never shed to run ZBO!)
    let surplusKw = genKw - lifeSupportKw;
    let lifeSupportMet = true;
    if (surplusKw < 0) {
      const deficitKwh = -surplusKw * dtHours;
      const availNetKwh = Math.max(0, batteryKwh - batteryFloorKwh) * battOneWayEff;
      if (availNetKwh >= deficitKwh) {
        batteryKwh -= deficitKwh / battOneWayEff;
        surplusKw = 0;
      } else {
        const shortfallFrac = deficitKwh > 0 ? Math.max(0, 1.0 - availNetKwh / deficitKwh) : 1.0;
        const stepBlackoutH = dtHours * shortfallFrac;
        batteryKwh = batteryFloorKwh;
        lifeSupportMet = false;
        blackoutHours += stepBlackoutH;
        if (env.inEvent) eventBlackoutHours += stepBlackoutH;
        if (!firstFailure) {
          const dayIdx = Math.floor(step * dtDays) + 1;
          firstFailure = {
            day: dayIdx,
            code: env.inEvent ? "EVENT_BLACKOUT" : "POWER_BLACKOUT",
            reason: env.inEvent
              ? `${world.dayUnit === "sol" ? "Sol" : "Day"} ${dayIdx}: Life-support blackout during ${world.eventName}`
              : `${world.dayUnit === "sol" ? "Sol" : "Day"} ${dayIdx}: Life-support power exhausted`,
          };
        }
        surplusKw = 0;
      }
    }

    // 2. PRIORITY 2 — Active ZBO Cryocooling (sheddable during deficits -> proportional boil-off, NEVER starves crew or yields to ISRU!)
    const totalStoredT = (storedFuelKg + storedOxKg) / 1000.0;
    const wantedZboKw = cfg.zboCryo && totalStoredT > 0.01 ? activeZboPowerKw(world.id, totalStoredT) : 0.0;
    let zboCoverage = 0.0; // 0 = passive boil-off, 1 = full ZBO
    let zboUsedKw = 0.0;
    if (wantedZboKw > 0 && lifeSupportMet) {
      if (surplusKw >= wantedZboKw) {
        surplusKw -= wantedZboKw;
        zboUsedKw = wantedZboKw;
        zboCoverage = 1.0;
      } else {
        const zboDeficitKwh = (wantedZboKw - surplusKw) * dtHours;
        // Only tap battery for ZBO if keeping >= 35% SoC reserve for crew survival!
        const safeReserveKwh = batteryFloorKwh + (batteryCapKwh - batteryFloorKwh) * 0.35;
        const availZboKwh = Math.max(0, batteryKwh - safeReserveKwh) * battOneWayEff;
        if (availZboKwh >= zboDeficitKwh) {
          batteryKwh -= zboDeficitKwh / battOneWayEff;
          surplusKw = 0;
          zboUsedKw = wantedZboKw;
          zboCoverage = 1.0;
        } else if (surplusKw > 0) {
          // Consume available Priority-2 surplus for partial cryocooling before Priority-3 ISRU can touch power
          zboCoverage = Math.min(1.0, surplusKw / wantedZboKw);
          zboUsedKw = surplusKw;
          surplusKw = 0;
        }
      }
    }
    if (zboUsedKw > peakSimZboKw) peakSimZboKw = zboUsedKw;
    const zboFullyMet = !wantedZboKw || zboCoverage >= 0.999;

    // 3. Recharge battery before diverting surplus power to ISRU
    if (surplusKw > 0 && batteryCapKwh > 0 && batteryKwh < batteryCapKwh) {
      const roomInputKwh = (batteryCapKwh - batteryKwh) / battOneWayEff;
      const chargeInputKwh = Math.min(surplusKw * dtHours, roomInputKwh);
      batteryKwh += chargeInputKwh * battOneWayEff;
      surplusKw -= chargeInputKwh / dtHours;
    }

    // 4. PRIORITY 3 — ISRU (strictly gated on Priority-1 life support AND Priority-2 ZBO being met!)
    const crewWaterStepKg = netWaterKgPerDay * dtDays;
    const crewO2StepKg = netO2KgPerDay * dtDays;
    totalCrewWaterNeedKg += crewWaterStepKg;
    totalCrewO2NeedKg += crewO2StepKg;

    let isruUsedKw = 0.0;
    if (cfg.isruOn && iceTableViable && lifeSupportMet && zboFullyMet && surplusKw > 0.25 && cfg.isruPowerKw > 0) {
      const effectiveIsruKw = Math.min(cfg.isruPowerKw, surplusKw) * psrCommsUptime;
      let remIsruKwh = effectiveIsruKw * dtHours;

      // 4a. Direct water mining for crew potable make-up (1 kg ice -> 1 kg crew water; strict mass conservation!)
      const waterEnergyNeeded = crewWaterStepKg * waterMineKwhPerKg;
      const waterMadeKg = waterMineKwhPerKg > 0 ? Math.min(crewWaterStepKg, remIsruKwh / waterMineKwhPerKg) : 0;
      if (waterMadeKg > 0) {
        totalWaterMinedKg += waterMadeKg;
        totalCrewWaterFromIsruKg += waterMadeKg;
        remIsruKwh -= Math.min(remIsruKwh, waterEnergyNeeded);
      }

      // 4b. Propellant production: allow replenishing whichever tank still needs make-up (monotonic under passive boil-off!)
      const fuelRoomKg = Math.max(0, fuelCapKg - storedFuelKg);
      const oxRoomKg = Math.max(0, oxCapKg - storedOxKg);
      const maxPropByRoomKg = Math.max(fuelRoomKg * (1.0 + ofRatio), oxRoomKg * (1.0 + 1.0 / ofRatio));
      if (remIsruKwh > 0.05 && maxPropByRoomKg > 0.01) {
        const propMadeKg = Math.min(maxPropByRoomKg, remIsruKwh / kwhPerKgProp);
        const waterForPropKg = propMadeKg / usablePropPerKgWater;
        const fuelMadeKg = propMadeKg / (1.0 + ofRatio);
        const oxMadeKg = propMadeKg - fuelMadeKg;
        const oxOverflowKg = Math.max(0, storedOxKg + oxMadeKg - oxCapKg);
        storedFuelKg = Math.min(fuelCapKg, storedFuelKg + fuelMadeKg);
        storedOxKg = Math.min(oxCapKg, storedOxKg + oxMadeKg);
        totalPropProducedKg += propMadeKg;
        totalWaterMinedKg += waterForPropKg;
        excessO2BufferKg += waterForPropKg * excessO2PerKgWater + oxOverflowKg;
        remIsruKwh -= propMadeKg * kwhPerKgProp;
      }

      // 4c. Meet crew net O2 first from banked stoichiometric excess O2, else direct electrolysis
      let o2Needed = crewO2StepKg;
      if (excessO2BufferKg > 0) {
        const usedFromExcess = Math.min(o2Needed, excessO2BufferKg);
        excessO2BufferKg -= usedFromExcess;
        totalCrewO2FromIsruKg += usedFromExcess;
        o2Needed -= usedFromExcess;
      }
      if (o2Needed > 0 && remIsruKwh > 0.05) {
        const o2MadeKg = Math.min(o2Needed, remIsruKwh / o2ElecKwhPerKg);
        totalWaterMinedKg += o2MadeKg / 0.8881;
        totalCrewO2FromIsruKg += o2MadeKg;
        remIsruKwh -= o2MadeKg * o2ElecKwhPerKg;
      }

      isruUsedKw = effectiveIsruKw - remIsruKwh / dtHours;
    } else if (excessO2BufferKg > 0) {
      const usedFromExcess = Math.min(crewO2StepKg, excessO2BufferKg);
      excessO2BufferKg -= usedFromExcess;
      totalCrewO2FromIsruKg += usedFromExcess;
    }
    if (isruUsedKw > peakSimIsruKw) peakSimIsruKw = isruUsedKw;

    // 5. Cryogenic Propellant Boil-Off (TG-1106) proportional to unmet cryocooling fraction
    const passiveFrac = 1.0 - zboCoverage;
    if (passiveFrac > 0.001 && (storedFuelKg > 0 || storedOxKg > 0)) {
      const fuelLoss = storedFuelKg * passiveFuelFracPerDay * dtDays * passiveFrac;
      const oxLoss = storedOxKg * passiveOxFracPerDay * dtDays * passiveFrac;
      storedFuelKg = Math.max(0, storedFuelKg - fuelLoss);
      storedOxKg = Math.max(0, storedOxKg - oxLoss);
      totalBoiloffKg += fuelLoss + oxLoss;
    }

    const battPct = batteryCapKwh > 0 ? (batteryKwh / batteryCapKwh) * 100.0 : null;
    if (battPct !== null && battPct < minBatteryPct) minBatteryPct = battPct;

    bCount++;
    bGenSum += genKw;
    bSolarSum += solarKw;
    bLoadSum += lifeSupportKw + zboUsedKw + isruUsedKw;
    if (env.inEvent) bInEvent = true;
    if (!lifeSupportMet) bBlackout = true;

    if (bCount >= sampleEvery || step === totalSteps - 1) {
      series.push({
        day: Number(((step + 1) * dtDays).toFixed(1)),
        genKw: Number((bGenSum / bCount).toFixed(1)),
        solarKw: Number((bSolarSum / bCount).toFixed(1)),
        fspKw: Number(fspPowerKw.toFixed(1)),
        loadKw: Number((bLoadSum / bCount).toFixed(1)),
        propT: Number((usablePropKg() / 1000.0).toFixed(2)),
        boiloffT: Number((totalBoiloffKg / 1000.0).toFixed(2)),
        battPct: battPct === null ? null : Number(battPct.toFixed(1)),
        dustRetentionPct: cfg.solarM2 > 0 ? Number((dustRetention * 100).toFixed(1)) : null,
        inEvent: bInEvent,
        blackout: bBlackout,
      });
      bCount = 0;
      bGenSum = 0;
      bSolarSum = 0;
      bLoadSum = 0;
      bInEvent = false;
      bBlackout = false;
    }
  }

  // Second-law compliant multi-temperature radiator sizing (using actual simulated peak heat + dust margin!)
  const radDustPenalty = cfg.dustShield
    ? world.radiatorDustMaxLoss * (1.0 - HARDWARE.dustShield.radiatorMitigationFactor)
    : world.radiatorDustMaxLoss;
  const radDustFactor = 1.0 - radDustPenalty;

  const isruWasteFrac = world.id === "moon" ? isru.moonWasteHeatFrac : isru.marsWasteHeatFrac;
  const habHeatKw = lifeSupportKw;
  const procHeatKw = peakSimIsruKw * isruWasteFrac + peakSimZboKw;

  const habRadAreaM2 = habHeatKw / (radiatorKwPerM2(world.sinkK, HARDWARE.radiator.habTempK) * radDustFactor);
  const procRadAreaM2 = procHeatKw / (radiatorKwPerM2(world.sinkK, HARDWARE.radiator.procTempK) * radDustFactor);
  // FSP reactor radiator area is reported for transparency, but its mass is ALREADY inside FSP's 6.0 t!
  const fspRadAreaM2 = fspHeatKw / (radiatorKwPerM2(world.sinkK, HARDWARE.fspReactor.radiatorTempK) * radDustFactor);
  const baseRadiatorAreaM2 = habRadAreaM2 + procRadAreaM2;
  const totalRadiatorAreaM2 = baseRadiatorAreaM2 + fspRadAreaM2;
  const peakHeatKw = fspHeatKw + habHeatKw + procHeatKw;

  // Landed hardware mass breakdown (tonnes) — NO FSP radiator double-counting, INCLUDES cryo tanks!
  const habitatMassT = HARDWARE.habitat.baseMassT + cfg.crew * HARDWARE.habitat.massPerCrewT;
  const eclssMassT = cfg.crew * eclss.massPerCrewT;
  const fspMassT = cfg.fspCount * HARDWARE.fspReactor.massT;
  const solarMassT = (cfg.solarM2 * HARDWARE.solarArray.massKgPerM2) / 1000.0;
  const batteryMassT = (cfg.batteryMwh * 1000.0) / HARDWARE.battery.specificEnergyKwhPerT;
  const radiatorMassT = (baseRadiatorAreaM2 * HARDWARE.radiator.massKgPerM2) / 1000.0;
  const baseIsruMass = world.id === "moon" ? isru.moonMassT : isru.marsMassT;
  const isruMassT = cfg.isruOn && cfg.isruPowerKw > 0 ? baseIsruMass * Math.max(1.0, Math.pow(cfg.isruPowerKw / 45.0, 0.72)) : 0.0;
  const tankMassFrac = world.id === "moon" ? HARDWARE.cryoTank.moonTankMassFrac : HARDWARE.cryoTank.marsTankMassFrac;
  const tankMassT = cfg.isruOn && cfg.isruPowerKw > 0 ? cfg.targetPropT * tankMassFrac : 0.0;
  const zboMassT = cfg.zboCryo && cfg.isruOn && cfg.isruPowerKw > 0
    ? HARDWARE.zboCryo.baseMassT * Math.max(0.7, Math.pow(cfg.targetPropT / 30.0, 0.55))
    : 0.0;
  const dustMassT = cfg.dustShield ? HARDWARE.dustShield.massT : 0.0;
  const relayMassT = world.id === "moon"
    ? (cfg.lunarlinkRelay ? HARDWARE.lunarlinkRelay.terminalMassT : HARDWARE.lunarlinkRelay.surfaceTowerMassT)
    : 0.0;

  const hardwareMassT =
    habitatMassT + eclssMassT + fspMassT + solarMassT + batteryMassT + radiatorMassT + isruMassT + tankMassT + zboMassT + dustMassT + relayMassT;

  // Honest per-subsystem Moon -> Mars transfer commonality (%)
  const weightedSharedMassT =
    habitatMassT * HARDWARE.habitat.transferFactor +
    eclssMassT * HARDWARE.eclss.transferFactor +
    fspMassT * HARDWARE.fspReactor.transferFactor +
    solarMassT * HARDWARE.solarArray.transferFactor +
    batteryMassT * HARDWARE.battery.transferFactor +
    radiatorMassT * HARDWARE.radiator.transferFactor +
    isruMassT * HARDWARE.isruPlant.transferFactor +
    tankMassT * HARDWARE.cryoTank.transferFactor +
    zboMassT * HARDWARE.zboCryo.transferFactor +
    dustMassT * HARDWARE.dustShield.transferFactor +
    relayMassT * HARDWARE.lunarlinkRelay.transferFactor;
  const commonalityPct = hardwareMassT > 0 ? (weightedSharedMassT / hardwareMassT) * 100.0 : 0.0;

  // Strictly conserved Earth consumables: food + ANY crew water/O2 NOT actually produced by ISRU!
  const unmetWaterKg = Math.max(0, totalCrewWaterNeedKg - totalCrewWaterFromIsruKg);
  const unmetO2Kg = Math.max(0, totalCrewO2NeedKg - totalCrewO2FromIsruKg);
  const foodNeedKg = netFoodKgPerDay * world.durationDays;
  const earthConsumablesT = (foodNeedKg + unmetWaterKg + unmetO2Kg) / 1000.0;

  const allEarthConsumablesT =
    ((cfg.crew * (CREW_BVAD.o2KgPerCrewDay + CREW_BVAD.waterPotableKgPerCrewDay + CREW_BVAD.foodPackagedKgPerCrewDay)) *
      dayScale *
      world.durationDays) /
    1000.0;

  const totalLandedMassT = hardwareMassT + earthConsumablesT;
  const storedUsablePropT = usablePropKg() / 1000.0;
  const strandedPropT = Math.max(0, (storedFuelKg + storedOxKg - usablePropKg()) / 1000.0);
  const strandedSpecies = world.id === "moon" ? "LOX" : "CH₄";
  const boiloffT = totalBoiloffKg / 1000.0;
  const waterMinedT = totalWaterMinedKg / 1000.0;
  const regolithExcavatedT = waterMinedT / (activeIceWtPct / 100.0);
  const overburdenStrippedT = world.id === "moon" && cfg.moonIceDepthM > 0
    ? regolithExcavatedT * (0.6 * cfg.moonIceDepthM)
    : 0.0;

  const resupplySavedT = Math.max(0, allEarthConsumablesT - earthConsumablesT + storedUsablePropT);
  const isruActiveCfg = cfg.isruOn && cfg.isruPowerKw > 0;
  const propGoalMet = !isruActiveCfg || (iceTableViable && storedUsablePropT >= cfg.targetPropT - 0.05);
  const survived = blackoutHours === 0 && propGoalMet;

  if (!firstFailure && isruActiveCfg && !iceTableViable) {
    firstFailure = {
      day: 1,
      code: "ICE_TABLE_TOO_DEEP",
      reason: `Diviner Ice Table > 2.5 m (${cfg.moonIceDepthM.toFixed(1)} m): Too warm for shallow ice stability — pick a colder PSR on Lunar QuickMap or haul water from Earth`,
    };
  } else if (!firstFailure && isruActiveCfg && !propGoalMet) {
    const boiloffCaused = !cfg.zboCryo && totalPropProducedKg / 1000.0 >= cfg.targetPropT * 0.95;
    const commsHint = world.id === "moon" && !cfg.lunarlinkRelay ? " (Lunarlink OFF cut PSR mining uptime to 65%)" : "";
    const gradeHint = world.id === "moon" && activeIceWtPct <= 1.5 ? ` at ${activeIceWtPct.toFixed(1)} wt% PSR ore (${kwhPerKgProp.toFixed(1)} kWh/kg)` : "";
    firstFailure = {
      day: world.durationDays,
      code: boiloffCaused ? "CRYO_BOILOFF" : "PROP_SHORTFALL",
      reason: boiloffCaused
        ? `TG-1106 Cryo Boil-Off: Produced ${(totalPropProducedKg / 1000).toFixed(1)} t, lost ${boiloffT.toFixed(1)} t passively (${strandedPropT.toFixed(1)} t ${strandedSpecies} stranded off-ratio) — only ${storedUsablePropT.toFixed(1)} / ${cfg.targetPropT} t usable`
        : `Propellant shortfall: Stored ${storedUsablePropT.toFixed(1)} t of ${cfg.targetPropT} t ${world.propellantName}${gradeHint}${commsHint}`,
    };
  }

  const finalDustRetentionPct =
    cfg.solarM2 > 0 ? Number(Math.max(45, Math.exp(-effSolarDustDecay * world.durationDays) * 100).toFixed(1)) : null;

  return {
    world: world.id,
    worldName: world.name,
    config: cfg,
    survived,
    firstFailure,
    metrics: {
      totalLandedMassT: Number(totalLandedMassT.toFixed(1)),
      hardwareMassT: Number(hardwareMassT.toFixed(1)),
      earthConsumablesT: Number(earthConsumablesT.toFixed(2)),
      resupplySavedT: Number(resupplySavedT.toFixed(1)),
      storedPropT: Number(storedUsablePropT.toFixed(2)),
      producedPropT: Number((totalPropProducedKg / 1000.0).toFixed(2)),
      boiloffT: Number(boiloffT.toFixed(2)),
      strandedPropT: Number(strandedPropT.toFixed(2)),
      waterMinedT: Number(waterMinedT.toFixed(1)),
      regolithExcavatedT: Number(regolithExcavatedT.toFixed(0)),
      overburdenStrippedT: Number(overburdenStrippedT.toFixed(0)),
      activeIceWtPct: Number(activeIceWtPct.toFixed(1)),
      kwhPerKgProp: Number(kwhPerKgProp.toFixed(1)),
      psrCommsUptimePct: Math.round(psrCommsUptime * 100),
      iceTableViable,
      blackoutHours: Number(blackoutHours.toFixed(1)),
      eventBlackoutHours: Number(eventBlackoutHours.toFixed(1)),
      minBatteryPct: minBatteryPct === null ? null : Number(minBatteryPct.toFixed(1)),
      lifeSupportKw: Number(lifeSupportKw.toFixed(1)),
      peakHeatKw: Number(peakHeatKw.toFixed(1)),
      baseRadiatorAreaM2: Number(baseRadiatorAreaM2.toFixed(1)),
      fspRadiatorAreaM2: Number(fspRadAreaM2.toFixed(1)),
      radiatorAreaM2: Number(totalRadiatorAreaM2.toFixed(1)),
      finalDustRetentionPct,
      commonalityPct: Number(commonalityPct.toFixed(0)),
      propGoalMet,
      isruActive: isruActiveCfg,
    },
    massBreakdown: {
      habitatT: Number(habitatMassT.toFixed(1)),
      eclssT: Number(eclssMassT.toFixed(1)),
      fspT: Number(fspMassT.toFixed(1)),
      solarT: Number(solarMassT.toFixed(1)),
      batteryT: Number(batteryMassT.toFixed(1)),
      radiatorT: Number(radiatorMassT.toFixed(1)),
      isruT: Number(isruMassT.toFixed(1)),
      tankT: Number(tankMassT.toFixed(1)),
      zboT: Number(zboMassT.toFixed(1)),
      dustShieldT: Number(dustMassT.toFixed(1)),
      relayT: Number(relayMassT.toFixed(2)),
      consumablesT: Number(earthConsumablesT.toFixed(1)),
    },
    series,
  };
}

/**
 * 1-click architecture comparison derived DIRECTLY from canonical PRESETS (zero drift!).
 */
export function runTradeComparison(worldId) {
  const p = PRESETS[worldId === "mars" ? "mars" : "moon"];
  const variants = worldId === "mars"
    ? [
      { name: p.fsp_sustainable.label, cfg: { world: "mars", ...p.fsp_sustainable } },
      { name: "2× FSP — Passive Cryo (TG-1106)", cfg: { world: "mars", ...p.fsp_sustainable, zboCryo: false } },
      { name: p.solar_only.label, cfg: { world: "mars", ...p.solar_only } },
      { name: "2× FSP + Hydroponics (+4 kWe/crew)", cfg: { world: "mars", ...p.fsp_sustainable, eclss: "hydroponics" } },
    ]
    : [
      { name: p.fsp_sustainable.label, cfg: { world: "moon", ...p.fsp_sustainable } },
      { name: p.lcross_trap.label, cfg: { world: "moon", ...p.lcross_trap } },
      { name: "2× FSP · No Lunarlink (65% PSR Uptime)", cfg: { world: "moon", ...p.fsp_sustainable, lunarlinkRelay: false } },
      { name: p.passive_cryo_trap.label, cfg: { world: "moon", ...p.passive_cryo_trap } },
      { name: p.solar_only.label, cfg: { world: "moon", ...p.solar_only } },
    ];

  return variants.map((v) => {
    const r = simulateBase(v.cfg);
    return {
      name: v.name,
      survived: r.survived,
      landedMassT: r.metrics.totalLandedMassT,
      storedPropT: r.metrics.storedPropT,
      boiloffT: r.metrics.boiloffT,
      blackoutHours: r.metrics.blackoutHours,
      firstFailure: r.firstFailure?.reason || "Survives 100%",
    };
  });
}
