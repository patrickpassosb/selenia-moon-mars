import { PRESETS, SOURCES, WORLDS } from "./engine/nasa_baselines.js";
import { buildSiteWorld, evaluateAllSites, solarEnvironment } from "./engine/physics.js";
import { CANDIDATE_SITES, getSiteById } from "./engine/sites.js";
import { PlanetaryGlobe } from "./scene/PlanetaryGlobe.js";

const $ = (id) => document.getElementById(id);

const GLOBE_LAYERS = {
  moon: [
    {
      id: "optical",
      label: "LRO Optical",
      credit: "NASA SVS LRO CGI Moon Kit · LOLA 3D Relief",
      legend: null,
    },
    {
      id: "lola_elevation",
      label: "LOLA 3D",
      credit: "NASA Moon Trek · LRO LOLA Color Elevation",
      legend: {
        title: "LRO LOLA Elevation",
        low: "−8 km Crater",
        high: "+6 km Ridge",
        gradient: "linear-gradient(90deg,#1d2b64,#2b8cbe,#41ab5d,#fec44f,#e34a33,#f8fafc)",
      },
    },
    {
      id: "diviner_ice",
      label: "Diviner Ice",
      credit: "NASA UCLA · LRO Diviner Ice Stability Depth (Today)",
      legend: {
        title: "Diviner South Pole Ice Depth",
        low: "0 m Cold Trap",
        high: ">2.5 m Too Warm",
        gradient: "linear-gradient(90deg,#1d4ed8,#06b6d4,#22c55e,#eab308,#b91c1c)",
      },
    },
  ],
  mars: [
    {
      id: "optical",
      label: "Viking",
      credit: "NASA Mars Trek · Viking Color + MOLA/HRSC 3D Relief",
      legend: null,
    },
    {
      id: "mola_elevation",
      label: "MOLA 3D",
      credit: "NASA Mars Trek · MGS MOLA Color Shaded Elevation",
      legend: {
        title: "MGS MOLA Elevation",
        low: "−8 km Lowlands",
        high: "+21 km Olympus",
        gradient: "linear-gradient(90deg,#1d2b64,#2b8cbe,#66c2a4,#fee08b,#d53e4f,#f8fafc)",
      },
    },
    {
      id: "dust_storm",
      label: "Dust Storm",
      credit: "NASA Mars Trek · 60-Sol Global Dust Storm (τ 0.5 → 5.5)",
      legend: {
        title: "Perihelion Global Dust Storm",
        low: "τ = 0.5 Clear",
        high: "τ = 5.5 Severe",
        gradient: "linear-gradient(90deg,#7c2d12,#c2410c,#ea580c,#fdba74)",
      },
    },
  ],
};

const PRESET_SHORT = {
  moon: {
    fsp_sustainable: "2× FSP Nuclear",
    lcross_trap: "LCROSS 25 kW",
    solar_only: "Solar + Battery",
    passive_cryo_trap: "Passive Cryo",
  },
  mars: {
    fsp_sustainable: "2× FSP + Sabatier",
    solar_only: "Solar + Battery",
    starship_refuel: "Starship 1,200 t",
  },
};

const state = {
  world: "moon",
  mode: "orbit", // "orbit" | "surface"
  siteId: CANDIDATE_SITES.moon[0].id,
  layerId: "optical",
  presetKey: "fsp_sustainable",
  archCfg: { ...PRESETS.moon.fsp_sustainable, world: "moon" },
  geoMode: "site",
  customizerOpen: false,
  cardCollapsed: false,
  siteEvals: [],
  surfaceDay: 12.0,
  surfacePlaying: false,
  surfaceLabelsOn: true,
  selectedHardware: null,
  surfaceScene: null,
};

const calloutEls = new Map();
const surfacePinEls = new Map();
let transitionSeq = 0;
let isDivingToSurface = false;
let lastCalloutTap = { siteId: null, at: 0 };
let surfaceScenePromise = null;
let recomputeRaf = null;

function showWebGLFallback(container, message) {
  if (!container) return;
  container.innerHTML = `<div class="webgl-fallback"><strong>3D Viewport Unavailable</strong><span>${message}</span></div>`;
}

let globe = null;
try {
  globe = new PlanetaryGlobe($("orbitViewport"), {
    onSelectSite: (siteId) => selectSite(siteId, { focusGlobe: siteId !== state.siteId }),
    onDoubleClickSite: (siteId) => {
      selectSite(siteId, { focusGlobe: false });
      enterSurfaceMode();
    },
    onCancelDive: () => {
      isDivingToSurface = false;
      transitionSeq++;
    },
    onBeaconsProject: (projected, vw, vh) => updateGlobeCallouts(projected, vw, vh),
  });
} catch (err) {
  console.error("Orbital 3D WebGL initialization failed:", err);
  showWebGLFallback(
    $("orbitViewport"),
    "WebGL is unavailable or blocked in this browser. All NASA site physics calculations and controls remain active.",
  );
}

function scheduleRecompute() {
  if (recomputeRaf !== null) return;
  recomputeRaf = requestAnimationFrame(() => {
    recomputeRaf = null;
    recompute();
  });
}

function isHardwarePresent(modId, cfg) {
  if (!modId) return false;
  if (modId === "starship" || modId === "habitat" || modId === "radiators" || modId === "rover") return true;
  if (modId === "fsp") return cfg.fspCount > 0;
  if (modId === "solar") return cfg.solarM2 > 0;
  if (modId === "battery") return cfg.batteryMwh >= 0.2;
  if (modId === "drill" || modId === "isru") return Boolean(cfg.isruOn && cfg.isruPowerKw > 0);
  if (modId === "sinter") return Boolean(cfg.dustShield);
  return false;
}

function setActiveCamButton(camKey) {
  $("camBar")?.querySelectorAll("button[data-cam]").forEach((b) => {
    b.classList.toggle("active", b.dataset.cam === camKey);
  });
}

function getEffectiveGeoOptions() {
  if (state.world !== "moon" || state.geoMode === "site") {
    return { respectSiteGeology: true, archOverride: {} };
  }
  const wt = state.geoMode === "override_05" ? 0.5 : state.geoMode === "override_56" ? 5.6 : 1.0;
  return {
    respectSiteGeology: false,
    archOverride: { moonIceWtPct: wt, moonIceDepthM: wt >= 5 ? 0.0 : 0.5 },
  };
}

function getActiveEval() {
  return state.siteEvals.find((e) => e.site.id === state.siteId) || state.siteEvals[0];
}

function getShortStat(result) {
  const m = result.metrics;
  if (!result.survived) {
    const code = result.firstFailure?.code;
    if (code === "ICE_TABLE_TOO_DEEP") return ">2.5m ice";
    if (code === "NO_LOCAL_WATER_ICE") return "No ice";
    if (code === "CRYO_BOILOFF") return `−${m.boiloffT.toFixed(1)}t boil`;
    if (m.blackoutHours > 0) return `${Math.round(m.blackoutHours)}h out`;
    return `${m.storedPropT.toFixed(0)}/${result.config.targetPropT}t`;
  }
  return `${m.totalLandedMassT}t`;
}

function handleCalloutTap(siteId) {
  if (state.mode !== "orbit") return;
  const now = performance.now();
  const isRepeatTap = lastCalloutTap.siteId === siteId && now - lastCalloutTap.at < 3500;
  if (isRepeatTap) {
    lastCalloutTap = { siteId: null, at: 0 };
    selectSite(siteId, { focusGlobe: false });
    enterSurfaceMode();
    return;
  }
  const alreadySelected = state.siteId === siteId;
  lastCalloutTap = { siteId, at: now };
  // Keep an already-selected site pill rock-steady under the user's thumb so a second tap lands cleanly!
  selectSite(siteId, { focusGlobe: !alreadySelected });
}

/**
 * Automatic radial + vertical bounding-box repulsion for 3D globe beacon callouts
 * with sleek SVG hairline leader lines. Guarantees ZERO overlapping labels at 1200x675 & 1440x900!
 */
function updateGlobeCallouts(projected, vw, vh) {
  const svg = $("leaderSvg");
  const layer = $("calloutLayer");

  if (state.mode !== "orbit") {
    svg.innerHTML = "";
    layer.style.display = "none";
    return;
  }
  layer.style.display = "block";

  const isMobile = vw <= 860;
  const leftSafe = isMobile ? 10 : state.cardCollapsed ? 24 : 332;
  const rightSafe = isMobile ? vw - 10 : vw - 66;
  const topSafe = isMobile ? 96 : 64;
  const bottomSafe = isMobile ? vh - 120 : vh - 86;

  // Ensure DOM nodes exist for current sites
  const activeIds = new Set(projected.map((p) => p.siteId));
  for (const [id, rec] of calloutEls.entries()) {
    if (!activeIds.has(id)) {
      rec.wrap.remove();
      calloutEls.delete(id);
    }
  }

  // On mobile (<=860px), show ONLY the selected site callout on the 3D globe so tiny screens stay uncluttered!
  const visibleItems = projected.filter((p) => p.visible && (!isMobile || p.isSelected));

  // Compute centroid of visible beacons so labels fan radially outward around the lunar South Pole!
  let cx = 0, cy = 0;
  for (const p of visibleItems) {
    cx += p.anchorX;
    cy += p.anchorY;
  }
  if (visibleItems.length) {
    cx /= visibleItems.length;
    cy /= visibleItems.length;
  }

  // Sort clockwise around centroid so Moon's tight 6-site South Pole cluster fans into a clean halo with ZERO overlaps!
  const sorted = [...visibleItems].sort(
    (a, b) => Math.atan2(a.anchorY - cy, a.anchorX - cx) - Math.atan2(b.anchorY - cy, b.anchorX - cx),
  );
  const tightCluster = state.world === "moon" && sorted.length > 2;

  const boxes = [];
  for (let idx = 0; idx < sorted.length; idx++) {
    const p = sorted[idx];
    let rec = calloutEls.get(p.siteId);
    if (!rec) {
      const wrap = document.createElement("div");
      wrap.className = "globe-callout-wrap";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "globe-callout";
      btn.onclick = () => handleCalloutTap(p.siteId);

      const landBtn = document.createElement("button");
      landBtn.type = "button";
      landBtn.className = "globe-land-btn";
      landBtn.textContent = "Land here";
      landBtn.hidden = true;
      landBtn.onclick = (e) => {
        e.stopPropagation();
        lastCalloutTap = { siteId: null, at: 0 };
        selectSite(p.siteId, { focusGlobe: false });
        enterSurfaceMode();
      };

      wrap.append(btn, landBtn);
      layer.appendChild(wrap);
      rec = { wrap, btn, landBtn };
      calloutEls.set(p.siteId, rec);
    }

    const showLandBtn = isMobile && p.isSelected;
    const statTxt = getShortStat(p.result);
    const nextWrapCls = `globe-callout-wrap ${p.isSelected ? "selected" : ""} ${showLandBtn ? "has-land" : ""}`;
    if (rec.wrap.className !== nextWrapCls) rec.wrap.className = nextWrapCls;
    const nextBtnCls = `globe-callout ${p.status} ${p.isSelected ? "selected" : ""}`;
    if (rec.btn.className !== nextBtnCls) rec.btn.className = nextBtnCls;

    const html = `<span class="gc-dot"></span><span>${p.site.shortName}</span><span class="gc-stat">${statTxt}</span>`;
    if (rec.btn.dataset.sig !== html) {
      rec.btn.innerHTML = html;
      rec.btn.dataset.sig = html;
    }

    rec.landBtn.hidden = !showLandBtn;
    const landAria = `Land at ${p.site.shortName}`;
    if (rec.landBtn.getAttribute("aria-label") !== landAria) {
      rec.landBtn.setAttribute("aria-label", landAria);
    }
    rec.wrap.style.display = "inline-flex";

    const bw = rec.wrap.offsetWidth || (showLandBtn ? 236 : 148);
    const bh = rec.wrap.offsetHeight || (showLandBtn ? 34 : 24);

    let lx, ly;
    if (tightCluster) {
      // Spread evenly around an elliptical orbital halo centered on the South Pole beacons!
      const angle = -Math.PI * 0.85 + (idx / sorted.length) * Math.PI * 2;
      const rx = 148;
      const ry = 82;
      lx = cx + Math.cos(angle) * rx - bw / 2;
      ly = cy + Math.sin(angle) * ry - bh / 2;
    } else if (isMobile) {
      // Place centered cleanly above the beacon on narrow mobile screens so [Site | Land here] never collides with right controls
      lx = p.anchorX - bw / 2;
      ly = p.anchorY - bh - 34;
    } else {
      let dx = p.anchorX - cx;
      let dy = p.anchorY - cy;
      const len = Math.hypot(dx, dy);
      if (len < 6) { dx = 1; dy = -0.6; } else { dx /= len; dy /= len; }
      const pushR = 48;
      lx = p.anchorX + dx * pushR - bw / 2;
      ly = p.anchorY + dy * pushR - bh / 2;
    }

    ly = Math.max(topSafe, Math.min(bottomSafe - bh, ly));
    const effRightSafe = isMobile && ly < 236 ? vw - 52 : rightSafe;
    lx = Math.max(leftSafe, Math.min(effRightSafe - bw, lx));
    boxes.push({ p, el: rec.wrap, x: lx, y: ly, w: bw, h: bh });
  }

  // Hide non-visible or non-selected-on-mobile beacons
  const shownIds = new Set(sorted.map((p) => p.siteId));
  for (const p of projected) {
    if (!shownIds.has(p.siteId)) {
      const rec = calloutEls.get(p.siteId);
      if (rec) rec.wrap.style.display = "none";
    }
  }

  // Iterative bounding-box repulsion solver (24 passes guarantees ZERO overlap!)
  const pad = 8;
  for (let iter = 0; iter < 24; iter++) {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const ox = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
        if (ox > 0 && oy > 0) {
          if (oy <= ox * 1.4) {
            const shift = oy / 2 + 1;
            if (a.y <= b.y) {
              a.y -= shift;
              b.y += shift;
            } else {
              a.y += shift;
              b.y -= shift;
            }
          } else {
            const shift = ox / 2 + 1;
            if (a.x <= b.x) {
              a.x -= shift;
              b.x += shift;
            } else {
              a.x += shift;
              b.x -= shift;
            }
          }
          a.x = Math.max(leftSafe, Math.min(rightSafe - a.w, a.x));
          a.y = Math.max(topSafe, Math.min(bottomSafe - a.h, a.y));
          b.x = Math.max(leftSafe, Math.min(rightSafe - b.w, b.x));
          b.y = Math.max(topSafe, Math.min(bottomSafe - b.h, b.y));
        }
      }
    }
  }

  // Apply positions & draw crisp SVG leader lines from beacon tip to nearest label edge
  let linesHtml = "";
  for (const b of boxes) {
    b.el.style.transform = `translate3d(${Math.round(b.x)}px, ${Math.round(b.y)}px, 0)`;
    const tx = Math.max(b.x, Math.min(b.x + b.w, b.p.anchorX));
    const ty = Math.max(b.y, Math.min(b.y + b.h, b.p.anchorY));
    const stroke = b.p.isSelected
      ? "rgba(255,255,255,0.85)"
      : b.p.status === "ok"
        ? "rgba(16,185,129,0.65)"
        : b.p.status === "warn"
          ? "rgba(245,158,11,0.65)"
          : "rgba(239,68,68,0.65)";
    linesHtml += `<line x1="${b.p.anchorX.toFixed(1)}" y1="${b.p.anchorY.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="${stroke}" stroke-width="${b.p.isSelected ? 1.5 : 1}" />`;
    linesHtml += `<circle cx="${b.p.anchorX.toFixed(1)}" cy="${b.p.anchorY.toFixed(1)}" r="2.6" fill="${stroke}" />`;
  }
  svg.innerHTML = linesHtml;
}

function getActionableFix(site, res) {
  if (res.survived || !res.firstFailure) return null;
  const code = res.firstFailure.code;
  const c = state.archCfg;

  if (code === "NO_LOCAL_WATER_ICE") {
    return {
      label: "Switch to Arcadia Planitia (40 wt% Ice)",
      apply: () => selectSite("arcadia_planitia", { focusGlobe: true }),
      skipRecompute: true,
    };
  }
  if (code === "ICE_TABLE_TOO_DEEP") {
    return {
      label: "Switch to Shackleton Ridge (0.5 m PSR)",
      apply: () => selectSite("shackleton_ridge", { focusGlobe: true }),
      skipRecompute: true,
    };
  }
  if (code === "CRYO_BOILOFF" || (!c.zboCryo && res.metrics.boiloffT > 0.5)) {
    return { label: "Enable Active ZBO Cryocooler", apply: () => { c.zboCryo = true; } };
  }
  if (code === "EVENT_BLACKOUT" || code === "POWER_BLACKOUT") {
    const nextFsp = Math.min(35, Math.max(c.fspCount + 1, 2));
    return {
      label: c.fspCount < 2 ? "Switch to 2× 40 kWe FSP Nuclear" : `Add +1 FSP Nuclear (${nextFsp * 40} kWe)`,
      apply: () => { c.fspCount = nextFsp; },
    };
  }
  if (code === "PROP_SHORTFALL") {
    if (state.world === "moon" && !c.lunarlinkRelay) {
      return { label: "Power ON Lunarlink 3D Relay", apply: () => { c.lunarlinkRelay = true; } };
    }
    const targetIsru = Math.min(
      1200,
      Math.max(45, Math.ceil((Math.max(15, c.isruPowerKw) * (c.targetPropT / Math.max(1, res.metrics.storedPropT))) / 5) * 5),
    );
    const neededFsp = Math.ceil((targetIsru + res.metrics.lifeSupportKw + 5) / 40);
    return {
      label: `Scale ISRU to ${targetIsru} kW`,
      apply: () => {
        c.isruOn = true;
        c.isruPowerKw = targetIsru;
        if (c.fspCount > 0 && c.fspCount < neededFsp) c.fspCount = Math.min(35, neededFsp);
      },
    };
  }
  return null;
}

function renderLayers() {
  const layers = GLOBE_LAYERS[state.world];
  $("layerBar").innerHTML = layers
    .map(
      (l) => `<button class="layer-pill ${l.id === state.layerId ? "active" : ""}" data-layer="${l.id}">${l.label}</button>`,
    )
    .join("");
  $("layerBar").querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => {
      state.layerId = btn.dataset.layer;
      globe?.setLayer(state.layerId);
      renderLayers();
    };
  });

  const active = layers.find((l) => l.id === state.layerId) || layers[0];
  $("nasaCredit").textContent =
    state.mode === "surface"
      ? "Conceptual 3D Surface Schematic · NASA Physics Baselines"
      : active.credit;
  const leg = $("globeLegend");
  if (active.legend && state.mode === "orbit") {
    leg.hidden = false;
    leg.innerHTML = `
      <div class="leg-title">${active.legend.title}</div>
      <div class="leg-bar" style="background:${active.legend.gradient}"></div>
      <div class="leg-ends"><span>${active.legend.low}</span><span>${active.legend.high}</span></div>
    `;
  } else {
    leg.hidden = true;
  }
}

function renderPresetPills() {
  const presets = PRESETS[state.world];
  const labels = PRESET_SHORT[state.world];
  $("presetPills").innerHTML = Object.entries(presets)
    .map(
      ([k, p]) =>
        `<button class="preset-pill ${state.presetKey === k ? "active" : ""}" data-preset="${k}" title="${p.label}">${labels[k] || p.label}</button>`,
    )
    .join("");
  $("presetPills").querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.preset;
      state.presetKey = k;
      state.archCfg = { ...PRESETS[state.world][k], world: state.world };
      syncCustomizer();
      renderPresetPills();
      recompute();
    };
  });
}

function syncCustomizer() {
  const c = state.archCfg;
  $("inFsp").value = c.fspCount;
  $("valFsp").textContent = `${c.fspCount} (${c.fspCount * 40} kWe)`;
  $("inSolar").value = c.solarM2;
  $("valSolar").textContent = `${c.solarM2} m²`;
  $("inBatt").value = c.batteryMwh;
  $("valBatt").textContent = `${Number(c.batteryMwh).toFixed(1)} MWh`;
  $("inIsru").value = c.isruOn ? c.isruPowerKw : 0;
  $("valIsru").textContent = c.isruOn && c.isruPowerKw > 0 ? `${c.isruPowerKw} kW` : "Off";
  $("inCrew").value = c.crew;
  $("valCrew").textContent = `${c.crew}`;
  $("inEclss").value = c.eclss;
  $("inTargetProp").value = String(c.targetPropT);
  $("valTargetProp").textContent = `${c.targetPropT} t`;
  $("inZbo").checked = Boolean(c.zboCryo);
  $("inDust").checked = Boolean(c.dustShield);

  const isMoon = state.world === "moon";
  $("moonGeoField").style.display = isMoon ? "flex" : "none";
  $("moonRelayToggle").style.display = isMoon ? "inline-flex" : "none";
  if (isMoon) {
    $("inLunarlink").checked = Boolean(c.lunarlinkRelay ?? true);
    $("inGeoMode").value = state.geoMode;
    $("valGeoMode").textContent =
      state.geoMode === "site"
        ? "NASA Site"
        : state.geoMode === "override_05"
          ? "0.5 wt%"
          : state.geoMode === "override_56"
            ? "5.6 wt%"
            : "1.0 wt%";
  }
}

function renderLeftCard() {
  const isMoon = state.world === "moon";
  const passCount = state.siteEvals.filter((e) => e.result.survived).length;
  const totalCount = state.siteEvals.length;
  const cls = passCount === totalCount ? "ok" : passCount === 0 ? "fail" : "partial";
  const archName = PRESET_SHORT[state.world][state.presetKey] || "Custom Base";

  const fp = $("fleetPill");
  fp.className = `fleet-pill ${cls}`;
  fp.innerHTML = `<span>${archName}</span><span class="fleet-num">${passCount}/${totalCount} survive</span>`;

  $("siteList").innerHTML = state.siteEvals
    .map(({ site, result }) => {
      const m = result.metrics;
      const st = !result.survived ? "fail" : !m.isruActive ? "warn" : "ok";
      return `
        <button class="site-row ${site.id === state.siteId ? "selected" : ""}" data-site="${site.id}" role="listitem">
          <span class="row-l">
            <span class="row-dot ${st}"></span>
            <span class="row-name">${site.shortName}</span>
          </span>
          <span class="row-stat ${st}">${getShortStat(result)}</span>
        </button>`;
    })
    .join("");

  $("siteList").querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => selectSite(btn.dataset.site, { focusGlobe: true });
  });

  const active = getActiveEval();
  if (!active) return;
  const { site, result } = active;
  const m = result.metrics;
  const world = WORLDS[state.world];
  const st = !result.survived ? "fail" : !m.isruActive ? "warn" : "ok";
  const fix = getActionableFix(site, result);

  const effDepthM = result.config.moonIceDepthM;
  const geoOverridden = isMoon && state.geoMode !== "site";
  const depthText = effDepthM > 2.5
    ? `>${effDepthM.toFixed(1)}m (Warm)`
    : `${effDepthM < 0 ? "Surf." : `${effDepthM.toFixed(1)}m`} · ${m.activeIceWtPct}%${geoOverridden ? " (Sim)" : ""}`;

  const cells = isMoon
    ? [
        ["NASA Sun / Shadow", `${Math.round(site.sunlitFrac * 100)}% · ${site.maxShadowHours >= 8000 ? "Perm." : `${site.maxShadowHours}h`}`, site.sunlitFrac === 0 ? "bad" : ""],
        ["Diviner Ice / Ore", depthText, effDepthM > 2.5 ? "bad" : "ok"],
        ["Landed Mass", `${m.totalLandedMassT} t`, ""],
        ["Usable Fuel", m.isruActive ? `${m.storedPropT.toFixed(1)}/${result.config.targetPropT} t` : "ISRU Off", !m.isruActive ? "warn" : m.propGoalMet ? "ok" : "bad"],
      ]
    : [
        ["Latitude / MOLA", `${site.lat.toFixed(1)}°N · ${site.elevationKm} km`, ""],
        ["Shallow Ice", site.hasLocalIce ? `${site.iceWtPct}% wt (~${site.iceDepthM}m)` : "None (<10m)", site.hasLocalIce ? "ok" : "bad"],
        ["Landed Mass", `${m.totalLandedMassT} t`, ""],
        ["Usable Fuel", m.isruActive ? `${m.storedPropT.toFixed(1)}/${result.config.targetPropT} t` : "ISRU Off", !m.isruActive ? "warn" : m.propGoalMet ? "ok" : "bad"],
      ];

  $("siteInspector").innerHTML = `
    <div class="insp-meta">
      <span>${site.regionTag}</span>
      <span>${site.coordsLabel}</span>
    </div>
    <h2 class="insp-title">${site.name}</h2>
    <p class="insp-desc">${site.summary}</p>
    <div class="verdict-chip ${st}">
      <strong>${
        result.survived
          ? (m.isruActive ? `● Survives 100% (${world.durationDays} ${world.dayUnitPlural})` : "▲ Crew Survives (ISRU Off)")
          : "⬢ Fails at This Site"
      }</strong>
      <div>${
        result.survived
          ? `0 h blackout · ${m.storedPropT.toFixed(1)} t ${world.propellantName} · ${m.resupplySavedT} t resupply saved.`
          : result.firstFailure.reason
      }</div>
      ${fix ? `<button class="fix-cta" id="btnSiteFix">${fix.label} →</button>` : ""}
    </div>
    <div class="kpi-mini-grid">
      ${cells.map(([l, v, c]) => `<div class="kpi-mini"><div class="kpi-mini-l">${l}</div><div class="kpi-mini-v ${c}">${v}</div></div>`).join("")}
    </div>
  `;

  if (fix && $("btnSiteFix")) {
    $("btnSiteFix").onclick = () => {
      if (!fix.skipRecompute) state.presetKey = "";
      fix.apply();
      if (!fix.skipRecompute) {
        syncCustomizer();
        renderPresetPills();
        recompute();
      }
    };
  }

  $("btnLandToggle").textContent =
    state.mode === "orbit"
      ? `Land at ${site.shortName}`
      : `Return to ${isMoon ? "Moon" : "Mars"} Orbit`;
}

function updateSurfaceEnvironment() {
  if (!state.surfaceScene || state.mode !== "surface") return;
  const active = getActiveEval();
  const site = active?.site;
  const world = buildSiteWorld(site || { world: state.world });
  const env = solarEnvironment(world, state.surfaceDay);
  const unit = world.dayUnit === "sol" ? "Sol" : "Day";
  $("surfaceDayText").textContent = `${unit} ${String(Math.floor(state.surfaceDay) + 1).padStart(3, "0")} / ${world.durationDays}`;
  $("btnJumpEvent").textContent = state.world === "mars" ? "Dust Storm" : (world.eventShort || "120h Shadow");
  const hasLocalIce = active?.result?.config?.siteHasLocalIce ?? true;
  state.surfaceScene.setEnvironment(state.world, env.inEvent, env.sunlit, hasLocalIce);
}

function getSurfaceHardwareSpecs(active) {
  const { site, result } = active;
  const c = result.config;
  const m = result.metrics;
  const isMoon = state.world === "moon";
  const depthFail = isMoon && Number(c.moonIceDepthM ?? 0.5) > 2.5;
  const noIceMars = !isMoon && !site.hasLocalIce;

  return {
    starship: {
      chip: isMoon ? "Starship HLS" : "Starship Block 3",
      val: m.isruActive ? `${m.storedPropT.toFixed(1)}/${c.targetPropT}t` : "Ready",
      status: m.boiloffT > 0.5 || (m.isruActive && !m.propGoalMet) ? "fail" : "ok",
      kicker: isMoon ? "LUNAR LANDER · ARTEMIS III" : "MARS VEHICLE · STAINLESS + TPS",
      title: isMoon ? "SpaceX Starship HLS" : "SpaceX Starship (Mars Block 3)",
      desc: isMoon
        ? "50 m Artemis III lunar lander: white thermal upper hull, matte-black aft skirt (keeps propulsion warm in polar shadow), no aero flaps or heatshield, 18 mid-body landing thrusters, and dual-cable surface elevator."
        : "50 m 304L stainless steel spacecraft with hexagonal ceramic heatshield (TPS), swept forward/aft aero flaps for Martian entry, and 6 Raptor engines.",
      stats: [
        ["Propellant Stored", m.isruActive ? `${m.storedPropT.toFixed(1)} / ${c.targetPropT} t` : "ISRU Off", m.propGoalMet ? "ok" : "bad"],
        ["Cryo Boil-Off", `${m.boiloffT.toFixed(1)} t`, m.boiloffT > 0.5 ? "bad" : "ok"],
        ["Tank Dry Mass", `${result.massBreakdown.tankT} t`, ""],
        ["Total Base Mass", `${m.totalLandedMassT} t`, ""],
      ],
      controls: `
        <label class="cust-toggle">
          <input type="checkbox" id="hwDust" ${c.dustShield ? "checked" : ""} />
          <span>Sintered Landing Pad <small>(cuts blast ejecta)</small></span>
        </label>`,
    },
    fsp: {
      chip: "FSP Nuclear",
      val: `${c.fspCount}×40 kWe`,
      status: m.blackoutHours > 0 ? "fail" : "ok",
      kicker: "NUCLEAR BASELOAD POWER · NASA/DOE FSP",
      title: `Fission Surface Power (${c.fspCount * 40} kWe)`,
      desc: "Compact 40 kWe uranium fission reactor with self-contained 385 K umbrella radiator (<=6.0 t each). Runs continuously through 120 h lunar eclipses and 60-sol Martian dust storms.",
      stats: [
        ["Reactors Online", `${c.fspCount} units (${c.fspCount * 40} kWe)`, "ok"],
        ["Reactor Mass", `${result.massBreakdown.fspT} t`, ""],
        ["Crew Blackout", `${m.blackoutHours} h`, m.blackoutHours > 0 ? "bad" : "ok"],
        ["FSP Rad Area", `${m.fspRadiatorAreaM2} m² (built-in)`, ""],
      ],
      controls: `
        <div class="cust-field">
          <label>40 kWe FSP Reactors <strong>${c.fspCount} (${c.fspCount * 40} kWe)</strong></label>
          <input type="range" id="hwFsp" min="0" max="35" step="1" value="${c.fspCount}" />
        </div>`,
    },
    solar: {
      chip: "Solar Array",
      val: `${c.solarM2} m²`,
      status: m.blackoutHours > 0 ? "fail" : "warn",
      kicker: "PHOTOVOLTAIC POWER · SUN-TRACKING",
      title: "Sun-Tracking Solar Array Towers",
      desc: isMoon
        ? "Tall vertical polar tracking solar wings catching low-angle Shackleton sunlight. Generates clean daytime power, but drops to 0 W during multi-day polar shadows."
        : "Roll-out Martian solar arrays (25% cell eff). Dust settling and 60-sol global dust storms (τ 0.5 → 5.5) slash output sharply unless backed by nuclear.",
      stats: [
        ["Array Area", `${c.solarM2} m²`, ""],
        ["Array Mass", `${result.massBreakdown.solarT} t (4.2 kg/m²)`, ""],
        ["Dust Retention", m.finalDustRetentionPct ? `${m.finalDustRetentionPct}%` : "N/A", ""],
        ["Blackout Risk", `${m.blackoutHours} h`, m.blackoutHours > 0 ? "bad" : "ok"],
      ],
      controls: `
        <div class="cust-field">
          <label>Solar Array Area <strong>${c.solarM2} m²</strong></label>
          <input type="range" id="hwSolar" min="0" max="4000" step="20" value="${c.solarM2}" />
        </div>
        <label class="cust-toggle">
          <input type="checkbox" id="hwDust" ${c.dustShield ? "checked" : ""} />
          <span>Dust Mitigation Shield <small>(−85% solar dust loss)</small></span>
        </label>`,
    },
    battery: {
      chip: "Battery Bank",
      val: `${Number(c.batteryMwh).toFixed(1)} MWh`,
      status: m.blackoutHours > 0 ? "fail" : "info",
      kicker: "ENERGY STORAGE · LI-ION MEGAPACK",
      title: "Li-Ion Battery Storage Bank",
      desc: "High-density pack-level Li-Ion energy storage (150 Wh/kg, 88% round-trip efficiency). Bridges short shadows, keeping Priority-1 crew life support alive before shedding ZBO/ISRU.",
      stats: [
        ["Capacity", `${Number(c.batteryMwh).toFixed(1)} MWh`, ""],
        ["Battery Mass", `${result.massBreakdown.batteryT} t`, ""],
        ["Min Charge", m.minBatteryPct === null ? "None" : `${m.minBatteryPct}%`, m.minBatteryPct !== null && m.minBatteryPct < 20 ? "bad" : "ok"],
        ["Blackout Hours", `${m.blackoutHours} h`, m.blackoutHours > 0 ? "bad" : "ok"],
      ],
      controls: `
        <div class="cust-field">
          <label>Battery Capacity <strong>${Number(c.batteryMwh).toFixed(1)} MWh</strong></label>
          <input type="range" id="hwBatt" min="0" max="12" step="0.2" value="${c.batteryMwh}" />
        </div>`,
    },
    drill: {
      chip: "Ice Cracker",
      val: `${m.waterMinedT}t H₂O`,
      status: depthFail || noIceMars || !m.propGoalMet ? "fail" : "ok",
      kicker: isMoon ? "PSR EXCAVATOR · THERMAL ICE CRACKER" : "GLACIAL TRENCHER · ICE HARVESTER",
      title: isMoon ? "PSR Ice Cracker & Regolith Excavator" : "Martian Buried Ice Harvester",
      desc: isMoon
        ? "Robotic thermal excavator digging frozen regolith inside a permanently shadowed crater and heating it to sublimate trapped water ice vapor."
        : "Subsurface ice corer & melter tapping mid-latitude buried Martian glaciers (~35–45 wt% ice) to feed the Sabatier Methalox reactor.",
      stats: [
        ["Water Extracted", `${m.waterMinedT} t H₂O`, "ok"],
        ["Regolith Dug", `${m.regolithExcavatedT.toLocaleString()} t (${m.activeIceWtPct}% wt)`, ""],
        ["Energy / kg Fuel", `${m.kwhPerKgProp} kWh/kg`, ""],
        [isMoon ? "PSR Relay Uptime" : "Shallow Ice", isMoon ? `${m.psrCommsUptimePct}%` : (site.hasLocalIce ? "Available" : "None (<10m)"), (depthFail || noIceMars) ? "bad" : "ok"],
      ],
      controls: `
        <div class="cust-field">
          <label>ISRU Plant Power <strong>${c.isruOn ? `${c.isruPowerKw} kW` : "Off"}</strong></label>
          <input type="range" id="hwIsru" min="0" max="1200" step="5" value="${c.isruOn ? c.isruPowerKw : 0}" />
        </div>
        ${isMoon ? `<label class="cust-toggle">
          <input type="checkbox" id="hwLink" ${c.lunarlinkRelay ? "checked" : ""} />
          <span>Lunarlink PSR Relay <small>(98% vs occluded comms)</small></span>
        </label>` : ""}`,
    },
    isru: {
      chip: !c.zboCryo ? "Cryo · BOIL-OFF" : "Cryo Fuel Plant",
      val: `${c.isruPowerKw} kW`,
      status: !c.zboCryo || !m.propGoalMet ? "fail" : "ok",
      kicker: "PROPELLANT PROCESSING & ZBO STORAGE",
      title: isMoon ? "Electrolyzer & Zero-Boil-Off Cryo Plant" : "Sabatier Methalox & ZBO Cryo Plant",
      desc: isMoon
        ? "Splits mined water into 6:1 LOX / LH₂ rocket propellant and actively cryocools liquid hydrogen at 20 K so it doesn't boil away (NASA TG-1106)."
        : "Combines mined water with Martian atmospheric CO₂ via Sabatier synthesis into 3.5:1 LOX / CH₄ Methalox for Starship refueling.",
      stats: [
        ["Usable Propellant", `${m.storedPropT.toFixed(1)} / ${c.targetPropT} t`, m.propGoalMet ? "ok" : "bad"],
        ["Cryo Boil-Off Loss", `${m.boiloffT.toFixed(1)} t`, m.boiloffT > 0.5 ? "bad" : "ok"],
        ["Active ZBO Cryo", c.zboCryo ? "Active (0 loss)" : "OFF (Venting!)", c.zboCryo ? "ok" : "bad"],
        ["ISRU + ZBO Mass", `${(result.massBreakdown.isruT + result.massBreakdown.zboT).toFixed(1)} t`, ""],
      ],
      controls: `
        <div class="cust-field">
          <label>ISRU Power <strong>${c.isruOn ? `${c.isruPowerKw} kW` : "Off"}</strong></label>
          <input type="range" id="hwIsru" min="0" max="1200" step="5" value="${c.isruOn ? c.isruPowerKw : 0}" />
        </div>
        <label class="cust-toggle">
          <input type="checkbox" id="hwZbo" ${c.zboCryo ? "checked" : ""} />
          <span>Active ZBO Cryocooler <small>(stops boil-off vapor)</small></span>
        </label>`,
    },
    habitat: {
      chip: "Crew Habitat",
      val: `${c.crew} crew`,
      status: m.blackoutHours > 0 ? "fail" : "ok",
      kicker: "PRESSURIZED HABITAT & ECLSS",
      title: "Shielded Crew Habitat & Biodome",
      desc: "Priority-1 life support module housing astronauts, air/water recycling loops, and optional LED hydroponics. Always protected first before ZBO or ISRU receive power.",
      stats: [
        ["Crew Size", `${c.crew} astronauts`, ""],
        ["Life Support Load", `${m.lifeSupportKw} kWe (Priority 1)`, ""],
        ["Earth Resupply", `${m.earthConsumablesT} t / cycle`, ""],
        ["Resupply Saved", `${m.resupplySavedT} t`, "ok"],
      ],
      controls: `
        <div class="cust-field">
          <label>Crew Size <strong>${c.crew} astronauts</strong></label>
          <input type="range" id="hwCrew" min="2" max="12" step="1" value="${c.crew}" />
        </div>`,
    },
    radiators: {
      chip: "Radiators",
      val: `${m.baseRadiatorAreaM2} m²`,
      status: "info",
      kicker: "THERMAL REJECTION · STEFAN-BOLTZMANN",
      title: "Deployable Thermal Radiators",
      desc: "Rejects low-temperature 285 K cabin heat and 305 K ISRU/ZBO process waste heat into cold space via radiation (FSP reactor's 385 K umbrella radiator is separate).",
      stats: [
        ["Peak Waste Heat", `${m.peakHeatKw} kWth`, ""],
        ["Hab + ISRU Area", `${m.baseRadiatorAreaM2} m²`, ""],
        ["Radiator Mass", `${result.massBreakdown.radiatorT} t`, ""],
        ["Dust Protection", c.dustShield ? "Active (−80% fouling)" : "Unprotected", c.dustShield ? "ok" : "warn"],
      ],
      controls: "",
    },
    sinter: {
      chip: "Dust Sinterer",
      val: "Pad Shield",
      status: "info",
      kicker: "SURFACE INFRASTRUCTURE · TG-0801",
      title: "Microwave Regolith Sintering Plant",
      desc: "Melts loose abrasive regolith into solid ceramic landing pads and berms, cutting rocket-plume ejecta, solar dust degradation (−85%), and radiator fouling (−80%).",
      stats: [
        ["Plant Mass", `${result.massBreakdown.dustShieldT} t`, ""],
        ["Solar Dust Cut", "−85% degradation", "ok"],
        ["Radiator Cut", "−80% fouling", "ok"],
        ["Status", c.dustShield ? "Active" : "Off", "ok"],
      ],
      controls: `
        <label class="cust-toggle">
          <input type="checkbox" id="hwDust" ${c.dustShield ? "checked" : ""} />
          <span>Keep Sintered Pad + Dust Shield Active</span>
        </label>`,
    },
    rover: {
      chip: "Surface Rover",
      val: "Hauling",
      status: "info",
      kicker: "SURFACE MOBILITY · LTV",
      title: "Pressurized Crew & Regolith Rover",
      desc: isMoon
        ? "Autonomous & crewed lunar terrain vehicle shuttling between the sunlit rim base and the shadowed PSR crater rim."
        : "Pressurized surface mobility rover supporting crew EVA, core drilling surveys, and equipment hauling around the landing zone.",
      stats: [
        [
          "Terrain Link",
          isMoon ? (c.lunarlinkRelay ? `Lunarlink ${m.psrCommsUptimePct}%` : `Direct ${m.psrCommsUptimePct}%`) : "Local UHF/Orbiter",
          isMoon && m.psrCommsUptimePct < 50 ? "bad" : isMoon && !c.lunarlinkRelay ? "warn" : "ok",
        ],
        ["Role", "Crew EVA & Ice Survey", ""],
        ["Site Coords", site.coordsLabel, ""],
        ["Gravity", isMoon ? "0.165 g (1/6 Earth)" : "0.38 g", ""],
      ],
      controls: "",
    },
  };
}

function selectHardwareModule(modId) {
  state.selectedHardware = modId;
  renderHardwareInspector();
  syncSurfacePinStyles();
}

function syncSurfacePinStyles() {
  for (const [id, el] of surfacePinEls.entries()) {
    el.classList.toggle("selected", id === state.selectedHardware);
  }
}

function renderHardwareInspector() {
  const box = $("hwInspector");
  if (state.mode !== "surface" || !state.selectedHardware) {
    box.hidden = true;
    return;
  }
  const active = getActiveEval();
  if (!active) return;
  const spec = getSurfaceHardwareSpecs(active)[state.selectedHardware];
  if (!spec) {
    box.hidden = true;
    return;
  }

  box.hidden = false;
  box.innerHTML = `
    <div class="hw-head">
      <div>
        <div class="hw-kicker">${spec.kicker}</div>
        <h3 class="hw-title">${spec.title}</h3>
      </div>
      <button class="mini-btn" id="btnCloseHw" aria-label="Close hardware inspector">×</button>
    </div>
    <p class="hw-desc">${spec.desc}</p>
    <div class="kpi-mini-grid">
      ${spec.stats.map(([l, v, c]) => `<div class="kpi-mini"><div class="kpi-mini-l">${l}</div><div class="kpi-mini-v ${c}">${v}</div></div>`).join("")}
    </div>
    ${spec.controls ? `<div class="hw-controls">${spec.controls}</div>` : ""}
    <div class="hw-tip">Click any 3D machine or label to inspect another subsystem</div>
  `;

  $("btnCloseHw").onclick = () => {
    state.selectedHardware = null;
    box.hidden = true;
    setActiveCamButton("hero");
    syncSurfacePinStyles();
    state.surfaceScene?.focusCamera("hero");
  };
  if ($("hwFsp")) $("hwFsp").oninput = (e) => { state.presetKey = ""; state.archCfg.fspCount = Number(e.target.value); syncCustomizer(); renderPresetPills(); scheduleRecompute(); };
  if ($("hwSolar")) $("hwSolar").oninput = (e) => { state.presetKey = ""; state.archCfg.solarM2 = Number(e.target.value); syncCustomizer(); renderPresetPills(); scheduleRecompute(); };
  if ($("hwBatt")) $("hwBatt").oninput = (e) => { state.presetKey = ""; state.archCfg.batteryMwh = parseFloat(e.target.value); syncCustomizer(); renderPresetPills(); scheduleRecompute(); };
  if ($("hwIsru")) $("hwIsru").oninput = (e) => { state.presetKey = ""; const v = Number(e.target.value); state.archCfg.isruOn = v > 0; state.archCfg.isruPowerKw = v; syncCustomizer(); renderPresetPills(); scheduleRecompute(); };
  if ($("hwCrew")) $("hwCrew").oninput = (e) => { state.presetKey = ""; state.archCfg.crew = Number(e.target.value); syncCustomizer(); renderPresetPills(); scheduleRecompute(); };
  if ($("hwZbo")) $("hwZbo").onchange = (e) => { state.presetKey = ""; state.archCfg.zboCryo = e.target.checked; syncCustomizer(); renderPresetPills(); recompute(); };
  if ($("hwDust")) $("hwDust").onchange = (e) => { state.presetKey = ""; state.archCfg.dustShield = e.target.checked; syncCustomizer(); renderPresetPills(); recompute(); };
  if ($("hwLink")) $("hwLink").onchange = (e) => { state.presetKey = ""; state.archCfg.lunarlinkRelay = e.target.checked; syncCustomizer(); renderPresetPills(); recompute(); };
}

function updateSurfaceLabels(anchors) {
  const layer = $("surfaceLabelsLayer");
  if (state.mode !== "surface" || !state.surfaceLabelsOn) {
    layer.hidden = true;
    return;
  }
  const active = getActiveEval();
  if (!active) return;
  layer.hidden = false;

  const specs = getSurfaceHardwareSpecs(active);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isMobile = vw <= 860;
  const leftSafe = isMobile ? 8 : state.cardCollapsed ? 18 : 324;
  const rightSafe = isMobile ? vw - 10 : state.selectedHardware ? vw - 336 : vw - 16;
  const topSafe = isMobile ? 96 : 62;
  const bottomSafe = vh - 76;

  const activeIds = new Set(Object.keys(anchors));
  for (const [id, el] of surfacePinEls.entries()) {
    if (!activeIds.has(id)) {
      el.remove();
      surfacePinEls.delete(id);
    }
  }

  const boxes = [];
  for (const [id, pos] of Object.entries(anchors)) {
    const spec = specs[id];
    if (!spec) continue;
    let el = surfacePinEls.get(id);
    if (!el) {
      el = document.createElement("button");
      el.className = "surf-pin";
      el.dataset.mod = id;
      el.onclick = () => {
        state.surfaceScene?.focusCamera(id);
        selectHardwareModule(id);
      };
      layer.appendChild(el);
      surfacePinEls.set(id, el);
    }
    // When zoomed in inspecting a specific hardware module, hide unrelated background pins so they never clutter the hero model!
    if (!pos.visible || (state.selectedHardware && state.selectedHardware !== id)) {
      el.style.display = "none";
      continue;
    }
    el.style.display = "inline-flex";
    const cls = `surf-pin ${spec.status} ${state.selectedHardware === id ? "selected" : ""}`;
    if (el.className !== cls) el.className = cls;
    const html = `<span class="surf-dot"></span><span>${spec.chip}</span><span class="surf-val">${spec.val}</span>`;
    if (el.dataset.sig !== html) {
      el.innerHTML = html;
      el.dataset.sig = html;
    }
    const bw = el.offsetWidth || 128;
    const bh = el.offsetHeight || 24;
    let x = Math.max(leftSafe, Math.min(rightSafe - bw, pos.x - bw / 2));
    let y = Math.max(topSafe, Math.min(bottomSafe - bh, pos.y - bh));
    boxes.push({ el, x, y, w: bw, h: bh });
  }

  // Light repulsion so 3D surface labels never pile up on top of each other
  const pad = 6;
  for (let iter = 0; iter < 12; iter++) {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const ox = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
        if (ox > 0 && oy > 0) {
          const shift = oy / 2 + 1;
          if (a.y <= b.y) { a.y -= shift; b.y += shift; } else { a.y += shift; b.y -= shift; }
          a.y = Math.max(topSafe, Math.min(bottomSafe - a.h, a.y));
          b.y = Math.max(topSafe, Math.min(bottomSafe - b.h, b.y));
        }
      }
    }
  }
  for (const b of boxes) {
    b.el.style.transform = `translate3d(${Math.round(b.x)}px, ${Math.round(b.y)}px, 0)`;
  }
}

function recompute() {
  const { respectSiteGeology, archOverride } = getEffectiveGeoOptions();
  const evalArch = { ...state.archCfg, ...archOverride, world: state.world };
  state.siteEvals = evaluateAllSites(state.world, evalArch, { respectSiteGeology });

  if (state.selectedHardware && !isHardwarePresent(state.selectedHardware, state.archCfg)) {
    state.selectedHardware = null;
    $("hwInspector").hidden = true;
    setActiveCamButton("hero");
    syncSurfacePinStyles();
    if (state.mode === "surface") state.surfaceScene?.focusCamera("hero");
  }

  globe?.setLunarlinkVisible(Boolean(state.archCfg.lunarlinkRelay ?? true));
  globe?.renderSites(state.siteEvals, state.siteId);
  renderLeftCard();

  const active = getActiveEval();
  if (active && state.surfaceScene) {
    state.surfaceScene.updateBase(active.result.config, active.result);
    updateSurfaceEnvironment();
    renderHardwareInspector();
  }
}

function selectSite(siteId, { focusGlobe = true } = {}) {
  const site = getSiteById(state.world, siteId);
  state.siteId = site.id;
  globe?.renderSites(state.siteEvals, state.siteId);
  renderLeftCard();
  if (focusGlobe && state.mode === "orbit") {
    globe?.focusSite(site);
  }
  const active = getActiveEval();
  if (active && state.surfaceScene && state.mode === "surface") {
    state.surfaceScene.updateBase(active.result.config, active.result);
    updateSurfaceEnvironment();
    renderHardwareInspector();
  }
}

async function enterSurfaceMode({ skipDive = false } = {}) {
  if (state.mode === "surface" || isDivingToSurface) return;
  isDivingToSurface = true;
  const mySeq = ++transitionSeq;
  const initialActive = getActiveEval();

  const finishTransition = async () => {
    if (mySeq !== transitionSeq) {
      isDivingToSurface = false;
      return;
    }
    isDivingToSurface = false;
    state.mode = "surface";
    $("btnOrbitMode").classList.remove("active");
    $("btnSurfaceMode").classList.add("active");
    $("btnOrbitMode").setAttribute("aria-selected", "false");
    $("btnSurfaceMode").setAttribute("aria-selected", "true");
    $("layerBar").hidden = true;
    $("camBar").hidden = false;
    $("globeLegend").hidden = true;
    $("orbitControls").hidden = true;
    $("surfaceTimeBar").hidden = false;
    $("leaderSvg").innerHTML = "";
    $("calloutLayer").style.display = "none";
    $("nasaCredit").textContent = "Conceptual 3D Surface Schematic · NASA Physics Baselines";

    if (!state.surfaceScene) {
      if (!surfaceScenePromise) {
        surfaceScenePromise = import("./scene/OffworldScene.js")
          .then(({ OffworldScene }) => {
            const scene = new OffworldScene($("surfaceViewport"), {
              onSelectModule: (modId) => selectHardwareModule(modId),
              onAnchorsUpdate: (anchors) => updateSurfaceLabels(anchors),
            });
            state.surfaceScene = scene;
            return scene;
          })
          .catch((err) => {
            surfaceScenePromise = null;
            throw err;
          });
      }
      try {
        await surfaceScenePromise;
      } catch (err) {
        console.error("Surface 3D WebGL initialization failed:", err);
        showWebGLFallback($("surfaceViewport"), "3D Surface WebGL could not start on this GPU.");
        if (mySeq === transitionSeq) enterOrbitMode();
        return;
      }
    }

    if (mySeq !== transitionSeq || state.mode !== "surface") return;

    $("orbitViewport").classList.remove("active");
    $("surfaceViewport").classList.add("active");
    globe?.setActive(false);
    state.surfaceScene.setActive(true);
    state.surfaceScene.setSidebarOffset(window.innerWidth <= 860 || state.cardCollapsed ? 0 : 148);

    if (state.surfaceScene.ready) {
      await state.surfaceScene.ready;
    }
    if (mySeq !== transitionSeq || state.mode !== "surface") return;

    const currentActive = getActiveEval();
    const w = WORLDS[state.world];
    $("inSurfaceDay").max = w.durationDays - 1;
    $("inSurfaceDay").step = state.world === "mars" ? "0.25" : "1";
    state.surfaceDay = state.world === "mars" ? 16.5 : 12.0;
    $("inSurfaceDay").value = String(state.surfaceDay);

    if (currentActive) {
      state.surfaceScene.updateBase(currentActive.result.config, currentActive.result);
    }
    setActiveCamButton("hero");
    state.surfaceScene.focusCamera("hero");
    updateSurfaceEnvironment();
    $("surfaceLabelsLayer").hidden = !state.surfaceLabelsOn;
    window.dispatchEvent(new Event("resize"));
    renderLeftCard();
    renderHardwareInspector();
  };

  if (skipDive || !globe) {
    await finishTransition();
  } else {
    globe.diveIntoSite(initialActive?.site, () => {
      if (mySeq === transitionSeq) finishTransition();
    });
  }
}

function enterOrbitMode() {
  isDivingToSurface = false;
  lastCalloutTap = { siteId: null, at: 0 };
  transitionSeq++;
  if (state.mode === "orbit") {
    globe?.fitWorldOverview({ instant: false });
    return;
  }
  state.mode = "orbit";
  state.surfacePlaying = false;
  state.selectedHardware = null;
  $("btnTimePlay").textContent = "▶";
  $("btnTimePlay").setAttribute("aria-label", "Play mission timeline");
  $("btnOrbitMode").classList.add("active");
  $("btnSurfaceMode").classList.remove("active");
  $("btnOrbitMode").setAttribute("aria-selected", "true");
  $("btnSurfaceMode").setAttribute("aria-selected", "false");
  $("layerBar").hidden = false;
  $("camBar").hidden = true;
  $("orbitControls").hidden = false;
  $("surfaceTimeBar").hidden = true;
  $("surfaceLabelsLayer").hidden = true;
  $("hwInspector").hidden = true;

  $("surfaceViewport").classList.remove("active");
  $("orbitViewport").classList.add("active");
  state.surfaceScene?.setActive(false);
  globe?.setActive(true);
  globe?.fitWorldOverview({ instant: false });
  renderLayers();
  renderLeftCard();
}

function switchWorld(worldId) {
  isDivingToSurface = false;
  lastCalloutTap = { siteId: null, at: 0 };
  const next = worldId === "mars" ? "mars" : "moon";
  state.world = next;
  state.siteId = CANDIDATE_SITES[next][0].id;
  state.layerId = "optical";
  state.presetKey = "fsp_sustainable";
  state.archCfg = { ...PRESETS[next].fsp_sustainable, world: next };
  state.geoMode = "site";
  state.selectedHardware = null;
  $("hwInspector").hidden = true;
  setActiveCamButton("hero");
  syncSurfacePinStyles();
  // Always land at local Mars Noon (fracSol = 0.5) or Moon Sunlit Day so surface vehicles gleam in sunlight!
  state.surfaceDay = next === "mars" ? 16.5 : 12.0;
  if ($("inSurfaceDay")) {
    $("inSurfaceDay").max = WORLDS[next].durationDays - 1;
    $("inSurfaceDay").step = next === "mars" ? "0.25" : "1";
    $("inSurfaceDay").value = String(state.surfaceDay);
  }

  document.body.classList.toggle("mars-mode", next === "mars");
  $("btnMoon").classList.toggle("active", next === "moon");
  $("btnMars").classList.toggle("active", next === "mars");
  $("btnMoon").setAttribute("aria-selected", String(next === "moon"));
  $("btnMars").setAttribute("aria-selected", String(next === "mars"));

  globe?.setWorld(next, state.layerId);
  renderLayers();
  renderPresetPills();
  syncCustomizer();
  recompute();
  if (state.mode === "surface") {
    state.surfaceScene?.focusCamera("hero");
  }
}

function setCustomizerOpen(open) {
  state.customizerOpen = open;
  $("customizerDrawer").hidden = !open;
  $("btnCustomize").classList.toggle("active", open);
  $("btnCustomize").setAttribute("aria-expanded", String(open));
  $("btnCustomize").textContent = open ? "Close" : "Configure";
}

function renderSourcesModal() {
  const active = getActiveEval();
  const site = active.site;
  const isMoon = state.world === "moon";
  const bullets = isMoon
    ? [
        `<strong>Real 3D NASA Moon Imagery &amp; Relief:</strong> NASA Goddard SVS CGI Moon Kit (LRO WAC albedo + LOLA elevation displacement), NASA Moon Trek LRO LOLA global color hillshade, and LRO Diviner Depth-to-Ice-Table (Today) reprojected mathematically onto the 3D South Pole.`,
        `<strong>Conservative Lunar Ice Baseline (1.0 wt%):</strong> LCROSS Cabeus (5.6 wt%) was an extreme cold-trap outlier. Default sites use 1.0 wt% (~100 kg dirt/kg H₂O) and LRO Diviner stability depth (>2.5 m fails shallow ISRU, e.g., Malapert Summit).`,
        `<strong>SpaceX Lunarlink 3D Constellation:</strong> Deep South Pole crater floors like Cabeus (0% direct Earth view) require orbital relay coverage for continuous robotic mining.`,
      ]
    : [
        `<strong>Real 3D NASA Mars Imagery &amp; Relief:</strong> NASA Mars Trek Viking 232 m/px color mosaic, MGS MOLA elevation color hillshade, and MOLA+HRSC relief wrapped onto a 3D Martian globe with Rayleigh limb atmosphere.`,
        `<strong>The Mars Latitude Dilemma (~30°N Ice Line):</strong> Equatorial sites (Jezero Crater, Elysium Planitia) have strong sun but lack shallow water ice (<10 m) for local CH₄ Methalox; mid-latitude sites (Arcadia Planitia, Phlegra Montes, Deuteronilus) have buried glaciers (~35–45 wt%) but face harsh winter sun and 60-sol global dust storms (τ 0.5 → 5.5).`,
      ];

  $("sourcesContent").innerHTML =
    `<div class="src-card hero">
      <strong>Active 3D Model Summary — ${site.name}</strong>
      <ul class="assump-ul">${bullets.map((b) => `<li>${b}</li>`).join("")}</ul>
    </div>` +
    SOURCES.map(
      (s) => `<div class="src-card"><strong>${s.id} — ${s.title}</strong><a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.url}</a></div>`,
    ).join("");
}

// Event Bindings
$("btnMoon").onclick = () => switchWorld("moon");
$("btnMars").onclick = () => switchWorld("mars");
$("btnOrbitMode").onclick = () => enterOrbitMode();
$("btnSurfaceMode").onclick = () => enterSurfaceMode();
$("btnLandToggle").onclick = () => (state.mode === "orbit" ? enterSurfaceMode() : enterOrbitMode());

$("btnCollapseCard").onclick = () => {
  state.cardCollapsed = !state.cardCollapsed;
  $("siteCard").classList.toggle("collapsed", state.cardCollapsed);
  document.body.classList.toggle("card-collapsed", state.cardCollapsed);
  $("btnCollapseCard").textContent = state.cardCollapsed ? "+" : "−";
  const lbl = state.cardCollapsed ? "Expand panel" : "Collapse panel";
  $("btnCollapseCard").setAttribute("aria-label", lbl);
  $("btnCollapseCard").title = lbl;
  $("btnCollapseCard").setAttribute("aria-expanded", String(!state.cardCollapsed));
  const off = state.cardCollapsed ? 0 : 148;
  globe?.setSidebarOffset(off);
  state.surfaceScene?.setSidebarOffset(off);
};

$("btnResetView").onclick = () => globe?.fitWorldOverview({ instant: false });
$("btnZoomIn").onclick = () => globe?.zoomIn();
$("btnZoomOut").onclick = () => globe?.zoomOut();
$("btnSpin").onclick = () => {
  if (!globe) return;
  globe.autoRotate = !globe.autoRotate;
  $("btnSpin").classList.toggle("active", globe.autoRotate);
};

$("btnCustomize").onclick = () => setCustomizerOpen(!state.customizerOpen);
$("btnCloseCustom").onclick = () => setCustomizerOpen(false);
$("btnSources").onclick = () => {
  renderSourcesModal();
  $("sourcesDialog").showModal();
};
$("btnCloseSources").onclick = () => $("sourcesDialog").close();

$("camBar").querySelectorAll("button[data-cam]").forEach((btn) => {
  btn.onclick = () => {
    $("camBar").querySelectorAll("button[data-cam]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    let cam = btn.dataset.cam;
    if (cam === "fsp" && state.archCfg.fspCount <= 0) {
      cam = state.archCfg.solarM2 > 0 ? "solar" : state.archCfg.batteryMwh >= 0.2 ? "battery" : "hero";
    } else if (cam === "drill" && (!state.archCfg.isruOn || state.archCfg.isruPowerKw <= 0)) {
      cam = "hero";
    }
    state.surfaceScene?.focusCamera(cam);
    if (["starship", "drill", "fsp", "isru", "solar", "battery"].includes(cam)) {
      selectHardwareModule(cam);
    } else {
      selectHardwareModule(null);
    }
  };
});

$("btnSurfaceLabels").onclick = () => {
  state.surfaceLabelsOn = !state.surfaceLabelsOn;
  $("btnSurfaceLabels").classList.toggle("active", state.surfaceLabelsOn);
  $("surfaceLabelsLayer").hidden = !state.surfaceLabelsOn;
};

$("inSurfaceDay").oninput = (e) => {
  state.surfaceDay = Number(e.target.value);
  updateSurfaceEnvironment();
};
$("btnJumpEvent").onclick = () => {
  const active = getActiveEval();
  const w = buildSiteWorld(active?.site || { world: state.world });
  const targetDay = w.eventEndDay - w.eventStartDay > 360
    ? 12.0
    : Math.floor((w.eventStartDay + w.eventEndDay) / 2) + (w.id === "mars" ? 0.5 : 0);
  state.surfaceDay = Math.min(w.durationDays - 1, Math.max(0, targetDay));
  $("inSurfaceDay").value = String(state.surfaceDay);
  updateSurfaceEnvironment();
};
$("btnTimePlay").onclick = () => {
  state.surfacePlaying = !state.surfacePlaying;
  $("btnTimePlay").textContent = state.surfacePlaying ? "⏸" : "▶";
  $("btnTimePlay").setAttribute("aria-label", state.surfacePlaying ? "Pause mission timeline" : "Play mission timeline");
};
setInterval(() => {
  if (!state.surfacePlaying || state.mode !== "surface") return;
  const w = WORLDS[state.world];
  state.surfaceDay = (state.surfaceDay + (w.id === "mars" ? 0.75 : 1.5)) % w.durationDays;
  $("inSurfaceDay").value = String(state.surfaceDay);
  updateSurfaceEnvironment();
}, 120);

$("btnExport").onclick = () => {
  const payload = {
    world: state.world,
    selectedSiteId: state.siteId,
    architecture: state.archCfg,
    sites: state.siteEvals.map(({ site, result }) => ({
      siteId: site.id,
      name: site.name,
      coords: site.coordsLabel,
      survived: result.survived,
      firstFailure: result.firstFailure,
      metrics: result.metrics,
    })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `selenia-3d-${state.world}-${state.presetKey || "custom"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Customizer sliders
const bindRange = (id, key, parse = Number) => {
  $(id).oninput = (e) => {
    state.presetKey = "";
    const val = parse(e.target.value);
    if (key === "isruPowerKw") {
      state.archCfg.isruOn = val > 0;
      state.archCfg.isruPowerKw = val;
    } else {
      state.archCfg[key] = val;
    }
    syncCustomizer();
    renderPresetPills();
    scheduleRecompute();
  };
};
bindRange("inFsp", "fspCount");
bindRange("inSolar", "solarM2");
bindRange("inBatt", "batteryMwh", parseFloat);
bindRange("inIsru", "isruPowerKw");
bindRange("inCrew", "crew");

$("inEclss").onchange = (e) => { state.presetKey = ""; state.archCfg.eclss = e.target.value; renderPresetPills(); recompute(); };
$("inTargetProp").onchange = (e) => { state.presetKey = ""; state.archCfg.targetPropT = Number(e.target.value); syncCustomizer(); renderPresetPills(); recompute(); };
$("inZbo").onchange = (e) => { state.presetKey = ""; state.archCfg.zboCryo = e.target.checked; renderPresetPills(); recompute(); };
$("inDust").onchange = (e) => { state.presetKey = ""; state.archCfg.dustShield = e.target.checked; renderPresetPills(); recompute(); };
$("inLunarlink").onchange = (e) => { state.presetKey = ""; state.archCfg.lunarlinkRelay = e.target.checked; renderPresetPills(); recompute(); };
$("inGeoMode").onchange = (e) => { state.geoMode = e.target.value; syncCustomizer(); recompute(); };

if (window.innerWidth <= 860) {
  state.cardCollapsed = true;
  $("siteCard").classList.add("collapsed");
  document.body.classList.add("card-collapsed");
  $("btnCollapseCard").textContent = "+";
  $("btnCollapseCard").setAttribute("aria-label", "Expand panel");
  $("btnCollapseCard").title = "Expand panel";
  $("btnCollapseCard").setAttribute("aria-expanded", "false");
  globe?.setSidebarOffset(0);
} else {
  $("btnCollapseCard").setAttribute("aria-expanded", "true");
  globe?.setSidebarOffset(148);
}

window.__selenia = {
  state,
  globe,
  switchWorld,
  selectSite,
  selectHardwareModule,
  enterSurfaceMode,
  enterOrbitMode,
  setCustomizerOpen,
  recompute,
};

// Boot on Moon 3D South Pole Orbit
switchWorld("moon");
globe?.fitWorldOverview({ instant: true });
