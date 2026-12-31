import { PRESETS, SOURCES, WORLDS } from "./engine/nasa_baselines.js";
import { runTradeComparison, simulateBase, solarEnvironment } from "./engine/physics.js";
import { OffworldScene } from "./scene/OffworldScene.js";

const $ = (id) => document.getElementById(id);

const state = {
  world: "moon",
  presetKey: "fsp_sustainable",
  cfg: { ...PRESETS.moon.fsp_sustainable, world: "moon" },
  result: null,
  day: 12.0,
  playing: false,
};

let scene = null;
try {
  scene = new OffworldScene($("viewport"));
} catch (err) {
  $("viewport").innerHTML = `<div class="webgl-fallback"><strong>WebGL 3D unavailable in this browser.</strong><p>The physics trade-study engine, presets, and telemetry charts remain 100% live.</p></div>`;
}

function syncInputsFromCfg() {
  const c = state.cfg;
  $("inFsp").value = c.fspCount;
  $("valFsp").textContent = `${c.fspCount} (${c.fspCount * 40} kWe)`;
  $("inSolar").value = c.solarM2;
  $("valSolar").textContent = `${c.solarM2} m²`;
  $("inBatt").value = c.batteryMwh;
  $("valBatt").textContent = `${Number(c.batteryMwh).toFixed(1)} MWh`;
  $("inCrew").value = c.crew;
  $("valCrew").textContent = `${c.crew}`;
  $("inEclss").value = c.eclss;
  $("inIsru").value = c.isruOn ? c.isruPowerKw : 0;
  $("valIsru").textContent = c.isruOn && c.isruPowerKw > 0 ? `${c.isruPowerKw} kW` : "Off";
  $("inTargetProp").value = String(c.targetPropT);
  $("valTargetProp").textContent = `${c.targetPropT} t`;
  $("inZbo").checked = c.zboCryo;
  $("inDust").checked = c.dustShield;

  const isMoon = state.world === "moon";
  $("moonIsruControls").style.display = isMoon ? "flex" : "none";
  if (isMoon) {
    const wt = Number(c.moonIceWtPct ?? 1.0);
    const dep = Number(c.moonIceDepthM ?? 0.5);
    $("inIceWt").value = String(wt);
    $("valIceWt").textContent = wt >= 5 ? `${wt.toFixed(1)} wt% (LCROSS Outlier)` : `${wt.toFixed(1)} wt% (${Math.round(100 / wt)} kg/kg)`;
    $("inIceDepth").value = String(dep);
    $("valIceDepth").textContent = dep < 0
      ? `${dep.toFixed(1)} m (Surface Stable)`
      : dep <= 2.5
        ? `${dep.toFixed(1)} m (1B-yr Dig Depth)`
        : `${dep.toFixed(1)} m (>2.5m Too Warm!)`;
    $("inLunarlink").checked = Boolean(c.lunarlinkRelay ?? true);
  }
}

function renderPresets() {
  const presets = PRESETS[state.world];
  $("presetList").innerHTML = Object.entries(presets)
    .map(
      ([key, p]) =>
        `<button class="preset-btn ${state.presetKey === key ? "active" : ""}" data-preset="${key}">${p.label}</button>`,
    )
    .join("");
  $("presetList").querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.preset;
      state.presetKey = k;
      state.cfg = { ...PRESETS[state.world][k], world: state.world };
      syncInputsFromCfg();
      renderPresets();
      recompute();
    };
  });
}

function drawTelemetryChart(res) {
  const canvas = $("telemetryChart");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || 320;
  const cssH = 146;
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = cssW, H = cssH;
  ctx.clearRect(0, 0, W, H);

  const world = WORLDS[state.world];
  const s = res.series;
  if (!s.length) return;

  const padL = 8, padR = 8, padT = 16, padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // Shade extreme event window (120h Winter Topographic Shadow or 60-sol Perihelion Dust Storm)
  const evX1 = padL + (world.eventStartDay / world.durationDays) * plotW;
  const evX2 = padL + (world.eventEndDay / world.durationDays) * plotW;
  ctx.fillStyle = "rgba(255, 110, 64, 0.24)";
  ctx.fillRect(evX1, padT, Math.max(4, evX2 - evX1), plotH);

  // Axis baseline
  ctx.strokeStyle = "rgba(148, 184, 212, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, padT + plotH);
  ctx.lineTo(W - padR, padT + plotH);
  ctx.stroke();

  const maxGen = Math.max(10, ...s.map((p) => p.genKw));
  const maxProp = Math.max(res.config.targetPropT, ...s.map((p) => p.propT), 1);

  // Target propellant dashed line
  if (res.metrics.isruActive) {
    const targY = padT + plotH - (res.config.targetPropT / maxProp) * plotH;
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = "rgba(117, 239, 190, 0.45)";
    ctx.beginPath();
    ctx.moveTo(padL, targY);
    ctx.lineTo(W - padR, targY);
    ctx.stroke();
    ctx.restore();
  }

  // Daily-average power generation curve (gold), anchored cleanly from day 0
  ctx.strokeStyle = "#ffbd61";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  const y0Gen = padT + plotH - (s[0].genKw / maxGen) * plotH;
  ctx.moveTo(padL, y0Gen);
  s.forEach((pt) => {
    const x = padL + (pt.day / world.durationDays) * plotW;
    const y = padT + plotH - (pt.genKw / maxGen) * plotH;
    ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Usable stored propellant curve (green), anchored from (0, 0)
  ctx.strokeStyle = "#75efbe";
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(padL, padT + plotH);
  s.forEach((pt) => {
    const x = padL + (pt.day / world.durationDays) * plotW;
    const y = padT + plotH - (pt.propT / maxProp) * plotH;
    ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Current scrubber cursor
  const curX = padL + (state.day / world.durationDays) * plotW;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(curX, padT);
  ctx.lineTo(curX, padT + plotH);
  ctx.stroke();

  // Y-axis max scale labels + X-axis labels
  ctx.font = "10px ui-monospace, monospace";
  ctx.fillStyle = "#ffbd61";
  ctx.fillText(`max ${Math.round(maxGen)} kW`, padL, 11);
  ctx.fillStyle = "#75efbe";
  const fuelMaxTxt = `max ${maxProp >= 100 ? Math.round(maxProp) : maxProp.toFixed(1)} t`;
  ctx.fillText(fuelMaxTxt, W - padR - ctx.measureText(fuelMaxTxt).width, 11);

  ctx.fillStyle = "#8aa5bc";
  ctx.fillText("0", padL, H - 4);
  const endTxt = `${world.durationDays} ${world.dayUnitPlural}`;
  ctx.fillText(endTxt, W - padR - ctx.measureText(endTxt).width, H - 4);

  ctx.fillStyle = "#ff9e64";
  const evW = ctx.measureText(world.eventShort).width;
  const evLabelX = Math.min(W - padR - evW, Math.max(padL + 64, evX1 + (evX2 - evX1 - evW) / 2));
  ctx.fillText(world.eventShort, evLabelX, padT + 11);
}

function updateTimeUI() {
  const world = WORLDS[state.world];
  const env = solarEnvironment(world, state.day);
  const unitCap = world.dayUnit === "sol" ? "Sol" : "Day";
  const dayDisplay = Math.floor(state.day) + 1;
  const tod = world.id === "mars"
    ? (env.sunlit ? " · Day" : " · Night")
    : "";
  $("timeDay").textContent = `${unitCap} ${String(dayDisplay).padStart(3, "0")} / ${world.durationDays}${tod}`;

  const ts = $("timeState");
  if (env.inEvent) {
    ts.textContent = world.eventName;
    ts.className = "time-state event";
  } else {
    ts.textContent = env.sunlit
      ? `Sunlit · ${env.irradianceWm2.toFixed(0)} W/m²`
      : world.id === "mars"
        ? `Martian Night · Ls ${env.lsDeg ?? 0}°`
        : "Polar Ridge Shadow";
    ts.className = "time-state";
  }
  scene?.setEnvironment(state.world, env.inEvent, env.sunlit);
  if (state.result) drawTelemetryChart(state.result);
}

function updateJumpButtonLabel() {
  const world = WORLDS[state.world];
  $("btnJumpEvent").textContent = window.innerWidth <= 640
    ? (world.id === "mars" ? "Storm" : "Shadow")
    : (world.id === "mars" ? "Jump to Dust Storm" : "Jump to 120h Shadow");
}

function recompute() {
  const world = WORLDS[state.world];
  const res = simulateBase(state.cfg);
  state.result = res;
  const m = res.metrics;

  document.body.classList.toggle("mars-theme", state.world === "mars");
  $("worldSubtitle").textContent = `${world.name} · ${world.coords}`;
  $("btnMoon").classList.toggle("active", state.world === "moon");
  $("btnMars").classList.toggle("active", state.world === "mars");

  // Top KPI strip
  const propKpiVal = m.isruActive ? `${m.storedPropT.toFixed(1)} / ${res.config.targetPropT} t` : "ISRU Off";
  const propKpiCls = !m.isruActive ? "warn" : m.propGoalMet ? "ok" : "bad";
  $("kpiStrip").innerHTML = `
    <div class="kpi-item"><span class="kpi-lbl">Status</span><span class="kpi-val ${res.survived ? "ok" : "bad"}">${res.survived ? "SURVIVES" : "FAILS"}</span></div>
    <div class="kpi-item"><span class="kpi-lbl">Landed Mass</span><span class="kpi-val">${m.totalLandedMassT} t</span></div>
    <div class="kpi-item"><span class="kpi-lbl">Usable Fuel</span><span class="kpi-val ${propKpiCls}">${propKpiVal}</span></div>
    <div class="kpi-item"><span class="kpi-lbl">Boil-Off</span><span class="kpi-val ${m.boiloffT > 0.5 ? "bad" : "ok"}">${m.boiloffT.toFixed(1)} t</span></div>
    <div class="kpi-item"><span class="kpi-lbl">Blackout</span><span class="kpi-val ${m.blackoutHours > 0 ? "bad" : "ok"}">${m.blackoutHours} h</span></div>
    <div class="kpi-item"><span class="kpi-lbl">Moon→Mars</span><span class="kpi-val ${res.survived ? "ok" : ""}">${m.commonalityPct}%</span></div>
  `;

  // Verdict ("What Breaks First?")
  const vc = $("verdictCard");
  vc.className = `verdict-card ${res.survived ? "ok" : "fail"}`;
  vc.innerHTML = res.survived
    ? m.isruActive
      ? `<strong>Survives 100% of ${world.durationDays} ${world.dayUnitPlural}</strong>Zero blackout hours. Stored ${m.storedPropT} t usable ${world.propellantName}, cutting ${m.resupplySavedT} t of Earth resupply.`
      : `<strong>Survives 100% (ISRU Off)</strong>Zero blackout hours for ${res.config.crew} crew. Earth consumables: ${m.earthConsumablesT} t / cycle (no local propellant made).`
    : `<strong>What Breaks First</strong>${res.firstFailure.reason}`;

  // Detailed metrics
  const dustTxt = m.finalDustRetentionPct === null ? "N/A (No Solar)" : `${m.finalDustRetentionPct}%`;
  const battTxt = m.minBatteryPct === null ? "No Battery" : `${m.minBatteryPct}%`;
  const iceCellVal = state.world === "moon" && m.overburdenStrippedT > 0
    ? `${m.waterMinedT} t / ${m.regolithExcavatedT} t (+${m.overburdenStrippedT}t cap)`
    : `${m.waterMinedT} t / ${m.regolithExcavatedT} t`;
  const commsCell = state.world === "moon"
    ? `<div class="m-cell"><div class="lbl">ISRU Energy / PSR Uptime</div><div class="val">${m.kwhPerKgProp} kWh/kg · ${m.psrCommsUptimePct}%</div></div>`
    : `<div class="m-cell"><div class="lbl">Solar Dust Retent.</div><div class="val">${dustTxt}</div></div>`;
  $("detailMetrics").innerHTML = `
    <div class="m-cell"><div class="lbl">Life Support Load</div><div class="val">${m.lifeSupportKw} kWe</div></div>
    <div class="m-cell"><div class="lbl">Hab+ISRU / FSP Rad</div><div class="val">${m.baseRadiatorAreaM2} / ${m.fspRadiatorAreaM2} m²</div></div>
    <div class="m-cell"><div class="lbl">Earth Resupply</div><div class="val">${m.earthConsumablesT} t / cycle</div></div>
    <div class="m-cell"><div class="lbl">Ice / Regolith (${m.activeIceWtPct}%)</div><div class="val">${iceCellVal}</div></div>
    ${commsCell}
    <div class="m-cell"><div class="lbl">Min Battery / Tanks</div><div class="val">${battTxt} · ${res.massBreakdown.tankT} t</div></div>
  `;

  // Trade comparison table (always shows boil-off!)
  const trades = runTradeComparison(state.world);
  $("tradeList").innerHTML = trades
    .map(
      (t) => `
      <div class="trade-row ${t.survived ? "ok" : "fail"}">
        <div class="trade-top"><span>${t.name}</span><span>${t.landedMassT} t</span></div>
        <div class="trade-sub">${t.survived ? `✓ ${t.storedPropT} t fuel · ${t.boiloffT} t boil-off · 0 h blackout` : `✗ ${t.firstFailure}`}</div>
      </div>`,
    )
    .join("");

  // Timeline event marker & step granularity (0.25 sol on Mars so Day & Night both work!)
  const inTime = $("inTime");
  inTime.max = world.durationDays - 0.5;
  inTime.step = world.id === "mars" ? "0.25" : "1";
  if (state.day >= world.durationDays) state.day = world.id === "mars" ? 16.5 : 12.0;
  inTime.value = String(state.day);

  const em = $("eventMarker");
  em.style.left = `${(world.eventStartDay / world.durationDays) * 100}%`;
  em.style.width = `${Math.max(1.8, ((world.eventEndDay - world.eventStartDay) / world.durationDays) * 100)}%`;
  updateJumpButtonLabel();

  scene?.updateBase(state.cfg, res);
  updateTimeUI();
}

function switchWorld(worldId) {
  state.world = worldId;
  state.presetKey = "fsp_sustainable";
  state.cfg = { ...PRESETS[worldId].fsp_sustainable, world: worldId };
  // Land Mars at 16.5 (midday clear sky) so user sees lit Arcadia Planitia first, and can scrub to .0 for night!
  state.day = worldId === "mars" ? 16.5 : 12.0;
  syncInputsFromCfg();
  renderPresets();
  recompute();
}

// Wire controls
$("btnMoon").onclick = () => switchWorld("moon");
$("btnMars").onclick = () => switchWorld("mars");

const bindSlider = (id, key, transform = Number) => {
  $(id).oninput = (e) => {
    state.presetKey = "";
    const val = transform(e.target.value);
    if (key === "isruPowerKw") {
      state.cfg.isruOn = val > 0;
      state.cfg.isruPowerKw = val;
    } else {
      state.cfg[key] = val;
    }
    syncInputsFromCfg();
    renderPresets();
    recompute();
  };
};
bindSlider("inFsp", "fspCount");
bindSlider("inSolar", "solarM2");
bindSlider("inBatt", "batteryMwh", parseFloat);
bindSlider("inCrew", "crew");
bindSlider("inIsru", "isruPowerKw");

$("inTargetProp").onchange = (e) => {
  state.presetKey = "";
  state.cfg.targetPropT = Number(e.target.value);
  syncInputsFromCfg();
  renderPresets();
  recompute();
};
$("inEclss").onchange = (e) => {
  state.presetKey = "";
  state.cfg.eclss = e.target.value;
  renderPresets();
  recompute();
};
$("inZbo").onchange = (e) => {
  state.presetKey = "";
  state.cfg.zboCryo = e.target.checked;
  renderPresets();
  recompute();
};
$("inDust").onchange = (e) => {
  state.presetKey = "";
  state.cfg.dustShield = e.target.checked;
  renderPresets();
  recompute();
};
$("inIceWt").onchange = (e) => {
  state.presetKey = "";
  state.cfg.moonIceWtPct = Number(e.target.value);
  syncInputsFromCfg();
  renderPresets();
  recompute();
};
$("inIceDepth").oninput = (e) => {
  state.presetKey = "";
  state.cfg.moonIceDepthM = Number(e.target.value);
  syncInputsFromCfg();
  renderPresets();
  recompute();
};
$("inLunarlink").onchange = (e) => {
  state.presetKey = "";
  state.cfg.lunarlinkRelay = e.target.checked;
  syncInputsFromCfg();
  renderPresets();
  recompute();
};

$("inTime").oninput = (e) => {
  state.day = Number(e.target.value);
  updateTimeUI();
};

$("btnJumpEvent").onclick = () => {
  const w = WORLDS[state.world];
  // Jump to midday inside the event (for Mars, .5 = sunlit noon inside storm!)
  state.day = Math.floor((w.eventStartDay + w.eventEndDay) / 2) + (w.id === "mars" ? 0.5 : 0);
  $("inTime").value = String(state.day);
  updateTimeUI();
};

$("btnPlay").onclick = () => {
  state.playing = !state.playing;
  $("btnPlay").textContent = state.playing ? "⏸ Pause" : "▶ Play";
};

setInterval(() => {
  if (!state.playing) return;
  const w = WORLDS[state.world];
  // Fractional step (+0.75 sols on Mars) lets users watch real Martian day/night cycles during playback
  state.day = (state.day + (w.id === "mars" ? 0.75 : 1.5)) % w.durationDays;
  $("inTime").value = String(state.day);
  updateTimeUI();
}, 120);

$("btnCam").onclick = () => {
  if (!scene) return;
  const ov = scene.toggleCameraView();
  $("btnCam").textContent = ov ? "Horizon" : "Overview";
};

$("btnCollapseLeft").onclick = () => {
  const c = $("leftPanel").classList.toggle("collapsed");
  $("btnCollapseLeft").textContent = c ? "+" : "−";
  if (!c && window.innerWidth <= 820) $("rightPanel").classList.remove("mobile-open");
};
$("btnCollapseRight").onclick = () => {
  if (window.innerWidth <= 820) {
    $("rightPanel").classList.remove("mobile-open");
    return;
  }
  const c = $("rightPanel").classList.toggle("collapsed");
  $("btnCollapseRight").textContent = c ? "+" : "−";
};
$("btnMobileTelemetry").onclick = () => {
  const open = $("rightPanel").classList.toggle("mobile-open");
  if (open) {
    $("leftPanel").classList.add("collapsed");
    $("btnCollapseLeft").textContent = "+";
    if (state.result) drawTelemetryChart(state.result);
  }
};

// Plain-English Assumptions & Sources Modal (re-rendered dynamically so scientists can read active numbers with zero code!)
function renderSourcesModal() {
  const r = state.result;
  const c = state.cfg;
  const m = r.metrics;
  const isMoon = state.world === "moon";

  const activeBullets = isMoon
    ? [
      `<strong>Lunar Ice Ore Grade: ${m.activeIceWtPct}% wt</strong> — Requires <strong>${Math.round(100 / m.activeIceWtPct)} kg of Moon dirt per 1 kg of water</strong> (${m.kwhPerKgProp} kWh/kg 6:1 LOX/LH₂). Default is <strong>1.0 wt%</strong> (conservative average PSR concentration per Prof. Paul G. Lucey, Univ. of Hawaiʻi — since LCROSS Cabeus 5.6 wt% was the coldest, highest-H anomaly on the Moon and is not representative).`,
      `<strong>Diviner Depth-to-Ice-Table: ${Number(c.moonIceDepthM ?? 0.5).toFixed(1)} m</strong> — Thermal stability predicts where ice is <em>permitted</em> for ~1 billion years, NOT guaranteed. Negative (&lt;0 m) = surface stable; 0–2.5 m = dig depth to strip dry overburden; &gt;2.5 m = too warm/deep for shallow mining. Verify real sites on <a href="https://quickmap.lroc.asu.edu" target="_blank" rel="noopener noreferrer">Lunar QuickMap</a> layer <em>"South Pole Ice Depth Stability - Current"</em>.`,
      `<strong>PSR Shadowed-Crater Comms (${c.lunarlinkRelay ? "Lunarlink ON · 98% uptime" : "Direct-to-Earth / Rim Tower · 65% uptime"})</strong> — Deep South Pole PSR floors lack direct line-of-sight to Earth; orbital relay constellations (SpaceX Lunarlink FCC Dec 28, 2026: 288 lunar-orbit sats) enable continuous robotic excavation and surface navigation.`,
      `<strong>Lighting &amp; Worst-Case Shadow (Shackleton Rim 89.5°S)</strong> — 86% sunlit connecting ridge (Mazarico et al. 2011) plus a 120-hour continuous winter topographic shadow that breaks solar+battery unless oversized.`,
      `<strong>Cryogenic Boil-Off (TG-1106)</strong> — Passive MLI boils off 20 K LH₂ at 0.55%/day (~9× faster than LOX at 0.06%/day), stranding off-ratio LOX unless Active ZBO cryocooling is powered.`,
    ]
    : [
      `<strong>Martian Buried Ice (Arcadia Planitia 46.7°N): 40 wt%</strong> — Shallow mid-latitude ice sheets detected by MRO/SHARAD (Bramson 2015) and MRO/MCS + THEMIS (Piqueux 2019). Water-fed Sabatier produces 2.00 kg of 3.5:1 Methalox per 1 kg H₂O at 13.0 kWh/kg.`,
      `<strong>60-Sol Perihelion Global Dust Storm</strong> — Optical depth τ jumps from 0.5 (clear) to 5.5 (Appelbaum &amp; Flood, NASA TM-102299) across Sols 300–360 near Ls 251°, cutting solar power dramatically and exposing solar-only blackouts.`,
      `<strong>ECLSS &amp; Power Priority</strong> — Crew life support (${m.lifeSupportKw} kWe) is Priority 1, Active ZBO cryocooling is Priority 2 (sheddable before crew blackout), and ISRU is Priority 3.`,
    ];

  $("sourcesContent").innerHTML =
    `<div class="src-item assump-hero">
      <strong>Plain-English Active Model Assumptions (${isMoon ? "Moon · Shackleton" : "Mars · Arcadia"})</strong>
      <ul class="assump-list">${activeBullets.map((b) => `<li>${b}</li>`).join("")}</ul>
    </div>` +
    SOURCES.map(
      (s) => `
      <div class="src-item">
        <strong>${s.id} — ${s.title}</strong>
        <a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.url}</a>
        ${s.gaps ? `<div style="margin-top:4px;font-family:var(--mono);font-size:11px;color:#ffbd61">Modeled Tech Gaps: ${s.gaps.join(", ")}</div>` : ""}
      </div>`,
    ).join("") +
    `<div class="src-item">
      <strong>Explicit Scope, Mass Basis &amp; Limitations</strong>
      This is a conceptual systems trade-study simulator, not mission-certified flight software. Trade comparisons report <strong>Total Landed Mass</strong> (hardware + cryo tanks + Earth consumables), not BVAD weighted Equivalent System Mass (ESM). Radiators split into 285 K habitat loops, 305 K ISRU/ZBO loops, and FSP's own 385 K radiator (already included inside NASA's 6.0 t FSP mass). Potable water (3.5 kg/CM-day) excludes hygiene/laundry loops, and food (1.83 kg/CM-day) is hydrated packaged mass. The 3D base is a compressed schematic (real FSP uses ~1 km standoff or regolith shielding). Omits MTBF spares logistics, local LOLA boulder ray-tracing, and financial ROI guesses.
    </div>`;
}

$("btnSources").onclick = () => {
  renderSourcesModal();
  $("sourcesDialog").showModal();
};
$("btnCloseSources").onclick = () => $("sourcesDialog").close();

// Export JSON
$("btnExport").onclick = () => {
  const blob = new Blob([JSON.stringify(state.result, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `selenia-${state.world}-${state.presetKey || "custom"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Start control drawer collapsed on narrow screens so the 3D base shines immediately
if (window.innerWidth <= 820) {
  $("leftPanel").classList.add("collapsed");
  $("btnCollapseLeft").textContent = "+";
}
window.addEventListener("resize", () => {
  updateJumpButtonLabel();
  if (state.result) drawTelemetryChart(state.result);
});

// Expose clean hook for automated QA
window.__selenia = { state, switchWorld, recompute, updateTimeUI, scene };

// Boot
syncInputsFromCfg();
renderPresets();
recompute();
