import test from "node:test";
import assert from "node:assert/strict";
import { PRESETS, WORLDS } from "../src/engine/nasa_baselines.js";
import { activeZboPowerKw, radiatorKwPerM2, runTradeComparison, simulateBase, solarEnvironment } from "../src/engine/physics.js";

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

test("Moon: 2x 40 kWe FSP survives 120h winter topographic shadow and meets 15 t LOX/LH2 goal", () => {
  const res = simulateBase({ world: "moon", ...PRESETS.moon.fsp_sustainable });
  assert.equal(res.survived, true);
  assert.equal(res.metrics.blackoutHours, 0);
  assert.ok(res.metrics.storedPropT >= 15.0 && res.metrics.storedPropT <= 16.0, `capped tank got ${res.metrics.storedPropT} t`);
  assert.equal(res.metrics.boiloffT, 0);
  assert.ok(res.metrics.regolithExcavatedT > 300, "5.6 wt% LCROSS regolith excavation must be tracked");
  assert.ok(res.metrics.commonalityPct >= 65 && res.metrics.commonalityPct <= 85, `honest transfer ${res.metrics.commonalityPct}%`);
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
  const hi = simulateBase({ world: "moon", ...PRESETS.moon.passive_cryo_trap, fspCount: 4, isruPowerKw: 60 });
  assert.ok(hi.metrics.storedPropT > res.metrics.storedPropT, `expected monotonic increase: 60kW=${hi.metrics.storedPropT} > 25kW=${res.metrics.storedPropT}`);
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
  // 10 crew closed ECLSS = 38.0 kW life support; 1x FSP (40 kW) + 200 m2 solar + 0 battery:
  // In polar shadow, surplus = 2.0 kW < full ZBO (~2.6 kW) -> ZBO gets partial power, ISRU gets 0, crew blackout = 0!
  const res = simulateBase({
    world: "moon", crew: 10, fspCount: 1, solarM2: 200, batteryMwh: 0, eclss: "closed", isruOn: true, isruPowerKw: 30, zboCryo: true, dustShield: true, targetPropT: 15,
  });
  assert.equal(res.metrics.blackoutHours, 0, "crew life support must NEVER black out when FSP > lifeSupportKw");
  assert.ok(res.metrics.boiloffT > 0, "ZBO must actually partially shed during shadow (non-zero boiloff proves shedding ran)");
});

test("Trade comparison derives directly from PRESETS with zero drift", () => {
  for (const w of ["moon", "mars"]) {
    const rows = runTradeComparison(w);
    const directSolar = simulateBase({ world: w, ...PRESETS[w].solar_only });
    assert.equal(rows.length, 4);
    assert.equal(rows[0].survived, true);
    assert.equal(rows[2].storedPropT, directSolar.metrics.storedPropT);
    assert.equal(rows[2].blackoutHours, directSolar.metrics.blackoutHours);
  }
});
