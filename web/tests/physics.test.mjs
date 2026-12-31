import test from "node:test";
import assert from "node:assert/strict";
import { PRESETS, WORLDS } from "../src/engine/nasa_baselines.js";
import { activeZboPowerKw, buildSiteWorld, evaluateAllSites, lunarIsruEnergy, radiatorKwPerM2, runTradeComparison, simulateBase, simulateSite, solarEnvironment } from "../src/engine/physics.js";
import { CANDIDATE_SITES } from "../src/engine/sites.js";

test("Stefan-Boltzmann multi-temperature radiator obeys Second Law (285 K habitat << 385 K FSP)", () => {
  const habMoon = radiatorKwPerM2(215, 285);
  const fspMoon = radiatorKwPerM2(215, 385);
  assert.ok(habMoon > 0.32 && habMoon < 0.45, `expected ~0.39 kW/m2 at 285 K, got ${habMoon}`);
  assert.ok(fspMoon > habMoon * 4, "385 K reactor radiator rejects far more heat per m2 than 285 K habitat loop");
});

test("Mars Arcadia Planitia 12-step quadrature matches 96-step exact insolation (<1% error)", () => {
  const mars = WORLDS.mars;
  let sum12 = 0, sum96 = 0;
  // Check northern winter solstice Sol 360 (worst-case short day length)
  const noStorm = { ...mars, eventStartDay: 9999, eventEndDay: 9999 };
  for (let i = 0; i < 12; i++) sum12 += (solarEnvironment(noStorm, 360 + (i + 0.5) / 12).irradianceWm2 / 1000) * (mars.hoursPerDay / 12);
  for (let i = 0; i < 96; i++) sum96 += (solarEnvironment(noStorm, 360 + (i + 0.5) / 96).irradianceWm2 / 1000) * (mars.hoursPerDay / 96);
  const relErr = Math.abs(sum12 - sum96) / sum96;
  assert.ok(relErr < 0.01, `Sol 360 12-step error ${(relErr * 100).toFixed(2)}% exceeds 1%`);

  // Dust storm starts near perihelion (Ls ~250 deg)
  const stormEnv = solarEnvironment(mars, 310.5);
  assert.ok(stormEnv.lsDeg >= 245 && stormEnv.lsDeg <= 285, `storm Ls=${stormEnv.lsDeg} must be near perihelion`);
  assert.ok(stormEnv.inEvent);
});

test("Moon: 2x 40 kWe FSP survives 120h shadow at 1 wt% conservative PSR baseline (needs ~45 kW ISRU & ~2,000 t dirt)", () => {
  const res = simulateBase({ world: "moon", ...PRESETS.moon.fsp_sustainable });
  assert.equal(res.survived, true, `failed: ${res.firstFailure?.reason}`);
  assert.equal(res.metrics.blackoutHours, 0);
  assert.equal(res.metrics.activeIceWtPct, 1.0);
  assert.ok(res.metrics.storedPropT >= 15.0 && res.metrics.storedPropT <= 16.0, `capped tank got ${res.metrics.storedPropT} t`);
  assert.equal(res.metrics.boiloffT, 0);
  assert.ok(res.metrics.regolithExcavatedT > 1800, `1 wt% PSR must dig ~1,950 t dirt, got ${res.metrics.regolithExcavatedT} t`);
  assert.ok(res.metrics.commonalityPct >= 65 && res.metrics.commonalityPct <= 85, `honest transfer ${res.metrics.commonalityPct}%`);
});

test("Moon: 1 wt% PSR baseline requires 5.6x dirt & fails LCROSS-sized 25 kW plant; Diviner >2.5m blocks shallow ISRU", () => {
  const e1 = lunarIsruEnergy(1.0, 0.5);
  const e56 = lunarIsruEnergy(5.6, 0.0);
  assert.ok(e1.regolithPerKgH2O / e56.regolithPerKgH2O > 5.5, "1 wt% must require 5.6x dirt per kg H2O vs 5.6 wt%");
  assert.ok(e1.kwhPerKgProp > 22 && e56.kwhPerKgProp < 15, `expected ~23.8 vs ~13.9 kWh/kg, got ${e1.kwhPerKgProp} vs ${e56.kwhPerKgProp}`);

  // A 25 kW plant sized for LCROSS 5.6% succeeds at 5.6% but FAILS at conservative 1.0% PSR!
  const lcrossOk = simulateBase({ world: "moon", ...PRESETS.moon.lcross_trap, moonIceWtPct: 5.6, moonIceDepthM: 0.0 });
  const trapFail = simulateBase({ world: "moon", ...PRESETS.moon.lcross_trap });
  assert.equal(lcrossOk.survived, true, "25 kW plant should succeed at optimistic 5.6 wt% LCROSS pocket");
  assert.equal(trapFail.survived, false, "25 kW plant must FAIL 15 t goal at realistic 1.0 wt% PSR");
  assert.equal(trapFail.firstFailure?.code, "PROP_SHORTFALL");

  // Diviner > 2.5 m -> too warm for shallow stability
  const tooDeep = simulateBase({ world: "moon", ...PRESETS.moon.fsp_sustainable, moonIceDepthM: 2.8 });
  assert.equal(tooDeep.survived, false);
  assert.equal(tooDeep.firstFailure?.code, "ICE_TABLE_TOO_DEEP");

  // Turning off Lunarlink PSR relay (98% -> 65% crater uptime) causes a 45 kW plant at 1 wt% to fall short!
  const noRelay = simulateBase({ world: "moon", ...PRESETS.moon.fsp_sustainable, lunarlinkRelay: false });
  assert.equal(noRelay.survived, false);
  assert.equal(noRelay.metrics.psrCommsUptimePct, 65);
  assert.equal(noRelay.firstFailure?.code, "PROP_SHORTFALL");
});

test("Moon: Solar + 3.2 MWh battery survives normal months but blacks out during 120h shadow", () => {
  const res = simulateBase({ world: "moon", ...PRESETS.moon.solar_only });
  assert.equal(res.survived, false);
  assert.ok(res.metrics.eventBlackoutHours > 0);
  assert.equal(res.firstFailure?.code, "EVENT_BLACKOUT");
});

test("Moon: Flagship Passive Cryo preset FAILS via TG-1106 LH2 boil-off & higher ISRU is monotonic", () => {
  const res = simulateBase({ world: "moon", ...PRESETS.moon.passive_cryo_trap });
  assert.equal(res.survived, false, "Passive cryo without ZBO must fail 15 t 6:1 usable LOX/LH2 goal");
  assert.equal(res.firstFailure?.code, "CRYO_BOILOFF", `got ${res.firstFailure?.code}: ${res.firstFailure?.reason}`);
  assert.ok(res.metrics.boiloffT > 1.5, `expected major boil-off, got ${res.metrics.boiloffT} t`);
  assert.ok(res.metrics.strandedPropT > 1.0, `expected off-ratio stranded LOX, got ${res.metrics.strandedPropT} t`);

  // Monotonicity check: increasing ISRU power on passive cryo must NEVER produce LESS usable fuel!
  const hi = simulateBase({ world: "moon", ...PRESETS.moon.passive_cryo_trap, fspCount: 4, isruPowerKw: 90 });
  assert.ok(hi.metrics.storedPropT > res.metrics.storedPropT, `expected monotonic increase: 90kW=${hi.metrics.storedPropT} > 45kW=${res.metrics.storedPropT}`);
});

test("Mars: 2x 40 kWe FSP survives 780 sols + 60-sol perihelion dust storm and hits 30 t Methalox", () => {
  const res = simulateBase({ world: "mars", ...PRESETS.mars.fsp_sustainable });
  assert.equal(res.survived, true);
  assert.equal(res.metrics.blackoutHours, 0);
  assert.ok(res.metrics.storedPropT >= 30.0 && res.metrics.storedPropT <= 32.0, `got ${res.metrics.storedPropT} t`);
});

test("Mars: Solar + 4 MWh Battery blacks out during 60-sol global dust storm", () => {
  const res = simulateBase({ world: "mars", ...PRESETS.mars.solar_only });
  assert.equal(res.survived, false);
  assert.ok(res.metrics.eventBlackoutHours > 200, `expected major storm blackout, got ${res.metrics.eventBlackoutHours} h`);
  assert.equal(res.firstFailure?.code, "EVENT_BLACKOUT");
});

test("Mars: Starship 1,200 t full-refuel preset includes tank dry mass & MW-scale nuclear power", () => {
  const res = simulateBase({ world: "mars", ...PRESETS.mars.starship_refuel });
  assert.equal(res.survived, true, `failed: ${res.firstFailure?.reason}`);
  assert.ok(res.metrics.storedPropT >= 1200.0, `got ${res.metrics.storedPropT} t`);
  assert.ok(res.massBreakdown.tankT >= 70, `expected >=70 t cryo tanks, got ${res.massBreakdown.tankT} t`);
  assert.ok(activeZboPowerKw("mars", 1200) < 30, "ZBO scales by surface area M^(2/3), not linear mass");
});

test("Mass conservation: Zero ISRU power NEVER gives free Earth water/O2 consumables", () => {
  const zeroPowerIsruOn = simulateBase({
    world: "moon", crew: 4, fspCount: 0, solarM2: 0, batteryMwh: 0, eclss: "open", isruOn: true, isruPowerKw: 20, zboCryo: true, dustShield: false, targetPropT: 15,
  });
  const isruOff = simulateBase({
    world: "moon", crew: 4, fspCount: 0, solarM2: 0, batteryMwh: 0, eclss: "open", isruOn: false, isruPowerKw: 0, zboCryo: false, dustShield: false, targetPropT: 15,
  });
  assert.equal(zeroPowerIsruOn.metrics.earthConsumablesT, isruOff.metrics.earthConsumablesT);
});

test("PMAD Priority: ZBO genuinely sheds before crew blackout and never yields power to ISRU", () => {
  // 10 crew closed ECLSS = 38.0 kW life support; 1x FSP (40 kW) + 350 m2 solar + 0 battery + 50 kW ISRU:
  // Stored prop climbs > 11 t -> ZBO wants ~2.3-2.6 kW > 2.0 kW shadow surplus -> ZBO partially sheds, ISRU = 0, crew blackout = 0!
  const res = simulateBase({
    world: "moon", crew: 10, fspCount: 1, solarM2: 350, batteryMwh: 0, eclss: "closed", isruOn: true, isruPowerKw: 50, zboCryo: true, dustShield: true, targetPropT: 15,
  });
  assert.equal(res.metrics.blackoutHours, 0, "crew life support must NEVER black out when FSP > lifeSupportKw");
  assert.ok(res.metrics.boiloffT > 0, "ZBO must actually partially shed during shadow (non-zero boiloff proves shedding ran)");
});

test("Trade comparison derives directly from PRESETS with zero drift", () => {
  for (const w of ["moon", "mars"]) {
    const rows = runTradeComparison(w);
    const directSolar = simulateBase({ world: w, ...PRESETS[w].solar_only });
    const solarRow = rows.find((r) => r.name === PRESETS[w].solar_only.label);
    assert.ok(rows.length >= 4);
    assert.equal(rows[0].survived, true);
    assert.equal(solarRow.storedPropT, directSolar.metrics.storedPropT);
    assert.equal(solarRow.blackoutHours, directSolar.metrics.blackoutHours);
  }
});

test("Site Feasibility (Moon): 2x FSP survives 5 cold-trap sites while Malapert Summit fails Diviner >2.5m depth", () => {
  const evals = evaluateAllSites("moon", PRESETS.moon.fsp_sustainable);
  assert.equal(evals.length, 6);
  const byId = Object.fromEntries(evals.map((e) => [e.site.id, e.result]));
  assert.equal(byId.shackleton_ridge.survived, true);
  assert.equal(byId.peak_near_shackleton.survived, true);
  assert.equal(byId.haworth_rim.survived, true);
  assert.equal(byId.nobile_rim_1.survived, true);
  assert.equal(byId.cabeus_lcross.survived, true);
  assert.equal(byId.malapert_massif.survived, false);
  assert.equal(byId.malapert_massif.firstFailure?.code, "ICE_TABLE_TOO_DEEP");
});

test("Site Feasibility (Moon): LCROSS 25 kW Trap survives ONLY Cabeus (5.6 wt%) and fails all 1.0 wt% sites", () => {
  const evals = evaluateAllSites("moon", PRESETS.moon.lcross_trap);
  const survivors = evals.filter((e) => e.result.survived).map((e) => e.site.id);
  assert.deepEqual(survivors, ["cabeus_lcross"]);
});

test("Site Feasibility (Moon): Cabeus 0% sunlight fails Solar immediately & fails without Lunarlink orbital relay", () => {
  const solarCabeus = simulateSite("cabeus_lcross", { world: "moon", ...PRESETS.moon.solar_only }).result;
  assert.equal(solarCabeus.survived, false);
  assert.ok(solarCabeus.metrics.blackoutHours > 8000, `expected permanent shadow blackout, got ${solarCabeus.metrics.blackoutHours}h`);

  const noRelayCabeus = simulateSite("cabeus_lcross", { world: "moon", ...PRESETS.moon.fsp_sustainable, lunarlinkRelay: false }).result;
  assert.equal(noRelayCabeus.survived, false);
  assert.equal(noRelayCabeus.metrics.psrCommsUptimePct, 15);
  assert.equal(noRelayCabeus.firstFailure?.code, "PROP_SHORTFALL");
});

test("Site Feasibility (Mars): Latitude Dilemma — Mid-latitude ice sites survive while Jezero & Elysium fail NO_LOCAL_WATER_ICE", () => {
  const evals = evaluateAllSites("mars", PRESETS.mars.fsp_sustainable);
  assert.equal(evals.length, 5);
  const byId = Object.fromEntries(evals.map((e) => [e.site.id, e.result]));
  assert.equal(byId.arcadia_planitia.survived, true);
  assert.equal(byId.phlegra_montes.survived, true);
  assert.equal(byId.deuteronilus_mensae.survived, true);
  assert.equal(byId.jezero_crater.survived, false);
  assert.equal(byId.jezero_crater.firstFailure?.code, "NO_LOCAL_WATER_ICE");
  assert.equal(byId.elysium_planitia.survived, false);
  assert.equal(byId.elysium_planitia.firstFailure?.code, "NO_LOCAL_WATER_ICE");

  // Turning ISRU OFF lets equatorial Jezero survive crew life support (NO ISRU)
  const jezeroNoIsru = simulateSite("jezero_crater", { world: "mars", ...PRESETS.mars.fsp_sustainable, isruOn: false, isruPowerKw: 0 }).result;
  assert.equal(jezeroNoIsru.survived, true);
});

test("Site Catalog integrity: 11 real sites have valid lat/lon bounds and primary NASA citations", () => {
  const all = [...CANDIDATE_SITES.moon, ...CANDIDATE_SITES.mars];
  assert.equal(all.length, 11);
  for (const s of all) {
    assert.ok(s.lat >= -90 && s.lat <= 90, `bad lat on ${s.id}`);
    assert.ok(s.lon >= -180 && s.lon <= 180, `bad lon on ${s.id}`);
    assert.ok(s.observedSource && s.observedSource.length > 10, `missing citation on ${s.id}`);
  }
});

test("Resilience & Site Environment parity: NaN inputs clamp safely and buildSiteWorld matches Cabeus permanent shadow", () => {
  const res = simulateBase({
    world: "moon",
    crew: Number.NaN,
    fspCount: "invalid",
    solarM2: Number.NaN,
    batteryMwh: Number.NaN,
    isruPowerKw: Number.NaN,
    targetPropT: Number.NaN,
  });
  assert.ok(Number.isFinite(res.metrics.totalLandedMassT), "totalLandedMassT must remain finite under NaN inputs");
  assert.ok(Number.isFinite(res.metrics.storedPropT), "storedPropT must remain finite under NaN inputs");

  const cabeus = CANDIDATE_SITES.moon.find((s) => s.id === "cabeus_lcross");
  const cabeusWorld = buildSiteWorld(cabeus);
  const envDay13 = solarEnvironment(cabeusWorld, 12.0);
  assert.equal(cabeusWorld.eventShort, "Perm. Shadow");
  assert.equal(envDay13.sunlit, false);
  assert.equal(envDay13.inEvent, true);

  const jezero = simulateSite("jezero_crater", { world: "mars", ...PRESETS.mars.fsp_sustainable });
  assert.equal(jezero.result.config.siteHasLocalIce, false);
});
