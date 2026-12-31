import * as THREE from "three";

/**
 * High-detail, physically faithful SpaceX Starship 3D model builder (50 m tall x 9 m diameter).
 * Two real-world flight variants:
 *   - "moon": SpaceX Artemis III Starship HLS — tall slender pointed ogive (5.8:1), satin lunar-white
 *             thermal hull with crisp panel seams, high segmented photovoltaic belt, flush curved dark
 *             flight-deck visor, 18 mid-body lunar landing thruster nozzles, open cargo bay + cantilevered
 *             elevator boom & railed lunar surface platform, 4 sculpted white flared HLS landing legs
 *             with aerodynamic fairings & pistons, IDSS nose docking collar, 6 aft Raptor bells.
 *   - "mars": SpaceX Starship Block 3 — mirror-brushed 304L stainless steel with welded ring seams,
 *             180-deg hexagonal black ceramic TPS heatshield, swept forward & aft aero flaps with hinge
 *             aero-covers, 6 Mars landing legs, 6 aft Raptor nozzles.
 */

function buildStarshipOgiveLathe(radius, cylH, noseH, segments = 64, isHls = false) {
  const pts = [];
  // Aft engine skirt rim
  pts.push(new THREE.Vector2(radius * 0.965, 0.0));
  pts.push(new THREE.Vector2(radius, 0.2));

  // Cylindrical fuselage with subtle stainless ring weld grooves
  const ringCount = 10;
  for (let i = 1; i <= ringCount; i++) {
    const y = (i / ringCount) * cylH;
    pts.push(new THREE.Vector2(radius, y - 0.035));
    pts.push(new THREE.Vector2(radius * 0.994, y));
    pts.push(new THREE.Vector2(radius, y + 0.035));
  }

  // Authentic SpaceX Starship tall tangent-ogive nosecone (sleek, pointed, NOT a stubby egg!)
  // Circular-arc tangent ogive: radius of curvature rho = (R^2 + L^2) / (2*R)
  const rho = (radius * radius + noseH * noseH) / (2 * radius);
  const noseSteps = 28;
  const tipCapFrac = isHls ? 0.94 : 0.955; // HLS terminates cleanly at NASA IDSS nose docking adapter
  for (let i = 1; i <= noseSteps; i++) {
    const u = (i / noseSteps) * tipCapFrac;
    const dy = u * noseH;
    const r = Math.sqrt(Math.max(0, rho * rho - dy * dy)) - (rho - radius);
    pts.push(new THREE.Vector2(Math.max(isHls ? 0.24 : 0.08, r), cylH + dy));
  }
  if (isHls) {
    // Crisp flat docking ring shoulder on HLS nose
    pts.push(new THREE.Vector2(0.24, cylH + noseH * 0.96));
    pts.push(new THREE.Vector2(0.0, cylH + noseH * 0.96));
  } else {
    // Smooth rounded stainless nosecap on Mars Starship
    pts.push(new THREE.Vector2(0.0, cylH + noseH));
  }
  return new THREE.LatheGeometry(pts, segments);
}

function createTiledTpsTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#171b22";
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = "rgba(75, 85, 102, 0.45)";
  ctx.lineWidth = 1;
  const r = 10;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let row = -1; row < 512 / dy + 2; row++) {
    for (let col = -1; col < 256 / dx + 2; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const px = cx + Math.cos(a) * (r - 0.6);
        const py = cy + Math.sin(a) * (r - 0.6);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const shade = 20 + (((row * 31 + col * 17) & 7) * 2);
      ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 7})`;
      ctx.fill();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrushedSteelTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, "#bfc7d1");
  grad.addColorStop(0.3, "#e8eef5");
  grad.addColorStop(0.55, "#aeb7c4");
  grad.addColorStop(0.8, "#dce3ec");
  grad.addColorStop(1.0, "#bfc7d1");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 36) {
    ctx.fillStyle = "rgba(45, 56, 72, 0.34)";
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    ctx.fillRect(0, y + 2, 256, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHlsThermalHullTexture() {
  // Crisp NASA/SpaceX Artemis III satin lunar-white thermal coat with fine ring seams,
  // dark propellant vent ports, and sleek clean "HLS" aerospace fuselage markings.
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0.0, "#f5f8fc");
  grad.addColorStop(0.55, "#edf2f7");
  grad.addColorStop(1.0, "#dde4ee");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle vertical thermal-panel seams
  ctx.strokeStyle = "rgba(100, 116, 139, 0.14)";
  ctx.lineWidth = 1;
  for (let x = 0; x < 1024; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 1024);
    ctx.stroke();
  }

  // Horizontal stainless-ring weld seams under thermal white paint
  for (let y = 80; y < 1024; y += 68) {
    ctx.fillStyle = "rgba(71, 85, 105, 0.22)";
    ctx.fillRect(0, y, 1024, 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.fillRect(0, y + 2, 1024, 1);
  }

  // Clean vertical SpaceX-style dark charcoal lettering on leeward/forward faces
  ctx.save();
  ctx.fillStyle = "#1e293b";
  ctx.font = "800 22px Inter, Arial, sans-serif";
  ctx.textAlign = "center";
  const labelCols = [256, 768];
  const letters = ["S", "T", "A", "R", "S", "H", "I", "P"];
  for (const cx of labelCols) {
    letters.forEach((ch, idx) => {
      ctx.fillText(ch, cx, 565 + idx * 30);
    });
    // Small clean NASA-style mission stripe above lettering
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(cx - 26, 524, 52, 4);
    ctx.fillStyle = "#1e293b";
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSolarBeltTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0b1426";
  ctx.fillRect(0, 0, 512, 128);
  // Crisp individual solar wafer cell grid with subtle metallic blue sheen
  for (let x = 0; x < 512; x += 32) {
    const g = ctx.createLinearGradient(x, 0, x + 32, 128);
    g.addColorStop(0, "#10203d");
    g.addColorStop(0.5, "#193058");
    g.addColorStop(1, "#0d1a33");
    ctx.fillStyle = g;
    ctx.fillRect(x + 2, 6, 28, 116);
    ctx.strokeStyle = "rgba(148, 184, 212, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 2, 6, 28, 116);
    for (let y = 24; y < 118; y += 22) {
      ctx.fillStyle = "rgba(148, 184, 212, 0.22)";
      ctx.fillRect(x + 2, y, 28, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildAeroFlap(shapePts, depth, mainMat, hingeMat) {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(shapePts[0][0], shapePts[0][1]);
  for (let i = 1; i < shapePts.length; i++) shape.lineTo(shapePts[i][0], shapePts[i][1]);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth / 2);
  const flap = new THREE.Mesh(geo, mainMat);
  flap.castShadow = true;
  flap.receiveShadow = true;
  group.add(flap);

  const minY = Math.min(...shapePts.map((p) => p[1]));
  const maxY = Math.max(...shapePts.map((p) => p[1]));
  const hingeH = maxY - minY;
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, hingeH * 0.94, 12), hingeMat);
  hinge.position.set(0.02, (minY + maxY) / 2, 0);
  hinge.castShadow = true;
  group.add(hinge);
  return group;
}

export function createStarshipModel(variant = "moon") {
  const isMars = variant === "mars";
  const root = new THREE.Group();

  // Authentic SpaceX Starship 50 m tall x 9 m diameter (slender ~5.6:1 fineness ratio!)
  const R = isMars ? 1.56 : 1.46;
  const skirtLift = isMars ? 1.45 : 1.85;
  const cylH = isMars ? 10.4 : 9.8;
  const noseH = isMars ? 6.25 : 6.45; // True tall pointed Starship ogive!

  const hullMat = isMars
    ? new THREE.MeshStandardMaterial({
        map: createBrushedSteelTexture(),
        color: 0xe8eff7,
        metalness: 0.68,
        roughness: 0.26,
      })
    : new THREE.MeshStandardMaterial({
        map: createHlsThermalHullTexture(),
        color: 0xf7faff,
        metalness: 0.12,
        roughness: 0.36,
      });

  const whiteAeroMat = new THREE.MeshStandardMaterial({
    color: 0xf0f4fa,
    metalness: 0.15,
    roughness: 0.34,
  });

  const tpsMat = isMars
    ? new THREE.MeshStandardMaterial({
        map: createTiledTpsTexture(),
        color: 0x1d232d,
        metalness: 0.22,
        roughness: 0.72,
      })
    : null;

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x26303e,
    metalness: 0.76,
    roughness: 0.36,
  });

  const chromePistonMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4f0,
    metalness: 0.88,
    roughness: 0.18,
  });

  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0x3b4454,
    metalness: 0.86,
    roughness: 0.30,
  });

  const visorGlassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1526,
    emissive: 0x3b5878,
    emissiveIntensity: 0.32,
    metalness: 0.75,
    roughness: 0.10,
    transparent: true,
    opacity: 0.74,
  });

  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d1,
    emissive: 0xffd584,
    emissiveIntensity: 1.25,
    roughness: 0.15,
  });

  // 1. Primary 64-segment Tall Pointed Tangent-Ogive Starship Hull
  const hullGeo = buildStarshipOgiveLathe(R, cylH, noseH, 64, !isMars);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = skirtLift;
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);

  // 2. Aft Engine Skirt & 6-Raptor Engine Cluster (3x Raptor Vacuum + 3x Raptor Sea-Level)
  const skirtInside = new THREE.Mesh(
    new THREE.CylinderGeometry(R * 0.94, R * 0.94, 1.0, 32, 1, true),
    darkSteelMat,
  );
  skirtInside.position.y = skirtLift + 0.5;
  root.add(skirtInside);

  const enginePlate = new THREE.Mesh(new THREE.CircleGeometry(R * 0.94, 32), darkSteelMat);
  enginePlate.rotation.x = Math.PI / 2;
  enginePlate.position.y = skirtLift + 0.78;
  root.add(enginePlate);

  const rvacGeo = new THREE.CylinderGeometry(0.16, 0.42, 0.92, 20, 1, true);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const bell = new THREE.Mesh(rvacGeo, nozzleMat);
    bell.position.set(Math.cos(a) * (R * 0.52), skirtLift + 0.25, Math.sin(a) * (R * 0.52));
    root.add(bell);
  }
  const rslGeo = new THREE.CylinderGeometry(0.13, 0.25, 0.72, 16, 1, true);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const bell = new THREE.Mesh(rslGeo, nozzleMat);
    bell.position.set(Math.cos(a) * (R * 0.21), skirtLift + 0.34, Math.sin(a) * (R * 0.21));
    root.add(bell);
  }

  // 3. Variant-Specific Real-World SpaceX Hardware
  if (isMars) {
    // ==================== MARS: SPACEX STARSHIP BLOCK 3 ====================
    // A. Authentic 180° Windward Black Ceramic TPS Heatshield matching the exact tangent-ogive!
    const rho = (R * R + noseH * noseH) / (2 * R);
    const tpsPts = [new THREE.Vector2(R * 1.012, 0.05), new THREE.Vector2(R * 1.012, cylH)];
    for (let i = 1; i <= 26; i++) {
      const dy = (i / 26) * noseH * 0.96;
      const r = Math.sqrt(Math.max(0, rho * rho - dy * dy)) - (rho - R);
      tpsPts.push(new THREE.Vector2(Math.max(0.08, r * 1.012), cylH + dy));
    }
    const tpsGeo = new THREE.LatheGeometry(tpsPts, 36, Math.PI / 2, Math.PI);
    const tpsShell = new THREE.Mesh(tpsGeo, tpsMat);
    tpsShell.position.y = skirtLift;
    tpsShell.castShadow = true;
    tpsShell.receiveShadow = true;
    root.add(tpsShell);

    // B. Iconic Swept Aft Flaps
    const aftPts = [
      [0.0, 0.0],
      [1.82, 0.42],
      [1.54, 3.15],
      [0.0, 4.35],
    ];
    for (const side of [-1, 1]) {
      const aftFlap = buildAeroFlap(aftPts, 0.21, tpsMat, darkSteelMat);
      aftFlap.position.set(side * (R - 0.08), skirtLift + 0.15, 0.12);
      aftFlap.scale.x = side;
      aftFlap.rotation.y = side * -0.14;
      root.add(aftFlap);
    }

    // C. Iconic Swept Forward Flaps
    const fwdPts = [
      [0.0, 0.0],
      [1.22, 0.30],
      [0.98, 1.92],
      [0.0, 2.85],
    ];
    for (const side of [-1, 1]) {
      const fwdFlap = buildAeroFlap(fwdPts, 0.16, tpsMat, darkSteelMat);
      fwdFlap.position.set(side * (R * 0.72), skirtLift + cylH + 1.65, 0.12);
      fwdFlap.scale.x = side;
      fwdFlap.rotation.y = side * -0.18;
      fwdFlap.rotation.z = side * 0.22;
      root.add(fwdFlap);
    }

    // D. Crew Cabin Panoramic Windows on gleaming stainless leeward face (+Z)
    for (let i = -3; i <= 3; i++) {
      const ang = i * 0.17;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.38, 0.10), windowGlowMat);
      win.position.set(Math.sin(ang) * (R * 0.90), skirtLift + cylH + 0.95, Math.cos(ang) * (R * 0.90));
      win.rotation.y = ang;
      root.add(win);
    }

    // E. 6 Folded-Out Mars Landing Legs
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const legGroup = new THREE.Group();
      legGroup.rotation.y = a;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.25, 10), darkSteelMat);
      strut.position.set(R + 0.35, 0.92, 0);
      strut.rotation.z = 0.34;
      strut.castShadow = true;
      legGroup.add(strut);
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.35, 8), darkSteelMat);
      brace.position.set(R + 0.18, 0.65, 0);
      brace.rotation.z = -0.58;
      legGroup.add(brace);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.12, 12), darkSteelMat);
      foot.position.set(R + 0.72, 0.08, 0);
      legGroup.add(foot);
      root.add(legGroup);
    }
  } else {
    // ==================== MOON: REAL SPACEX ARTEMIS III STARSHIP HLS ====================
    const rho = (R * R + noseH * noseH) / (2 * R);
    const ogiveRadiusAt = (dy) => Math.sqrt(Math.max(0, rho * rho - dy * dy)) - (rho - R);

    // A. NASA IDSS Top Docking Adapter Collar (where Orion docks in lunar orbit!)
    const idssBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 0.34, 24), darkSteelMat);
    idssBase.position.y = skirtLift + cylH + noseH * 0.96 + 0.14;
    root.add(idssBase);
    const idssRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 10, 24), chromePistonMat);
    idssRing.rotation.x = Math.PI / 2;
    idssRing.position.y = skirtLift + cylH + noseH * 0.96 + 0.32;
    root.add(idssRing);

    // B. Sleek High Wrap-Around Photovoltaic Solar Belt (thin, crisp segmented black/navy cells — matches NASA HLS renders!)
    const solarMat = new THREE.MeshStandardMaterial({
      map: createSolarBeltTexture(),
      metalness: 0.45,
      roughness: 0.24,
      emissive: 0x0a1c3b,
      emissiveIntensity: 0.25,
    });
    const solarY0 = 0.55;
    const solarY1 = 1.65;
    const solarR0 = ogiveRadiusAt(solarY0) * 1.008;
    const solarR1 = ogiveRadiusAt(solarY1) * 1.008;
    const solarBelt = new THREE.Mesh(
      new THREE.CylinderGeometry(solarR1, solarR0, solarY1 - solarY0, 48, 1, true),
      solarMat,
    );
    solarBelt.position.y = skirtLift + cylH + (solarY0 + solarY1) / 2;
    root.add(solarBelt);

    // C. Iconic Flush Curved Dark Flight-Deck Panoramic Visor (replaces blocky yellow bricks!)
    const visorY0 = 2.05;
    const visorY1 = 2.72;
    const vR0 = ogiveRadiusAt(visorY0) * 1.012;
    const vR1 = ogiveRadiusAt(visorY1) * 1.012;
    // Wide sleek wrap-around dark glass bridge visor (74° front arc!)
    const visorGeo = new THREE.CylinderGeometry(vR1, vR0, visorY1 - visorY0, 24, 1, true, -0.65, 1.30);
    const visor = new THREE.Mesh(visorGeo, visorGlassMat);
    visor.position.y = skirtLift + cylH + (visorY0 + visorY1) / 2;
    root.add(visor);
    // Subtle dark titanium visor frame strips top/bottom + 4 thin vertical mullions
    for (const [vy, vr] of [[visorY0, vR0], [visorY1, vR1]]) {
      const trim = new THREE.Mesh(
        new THREE.CylinderGeometry(vr * 1.004, vr * 1.004, 0.06, 24, 1, true, -0.67, 1.34),
        darkSteelMat,
      );
      trim.position.y = skirtLift + cylH + vy;
      root.add(trim);
    }
    // Warm subtle cabin-glow strip recessed inside the center flight deck visor
    const deckGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(vR1 * 0.996, vR0 * 0.996, 0.24, 16, 1, true, -0.45, 0.90),
      windowGlowMat,
    );
    deckGlow.position.y = skirtLift + cylH + (visorY0 + visorY1) / 2 - 0.08;
    root.add(deckGlow);

    // D. Signature Artemis III HLS Ring of 18 Mid-Body Lunar Landing Thrusters (6x 3-nozzle recessed pods!)
    const thrusterBandY = skirtLift + cylH - 0.85;
    // Subtle dark titanium recessed collar band around mid-body thruster ring
    const thrusterRingBand = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 1.006, R * 1.006, 0.52, 48, 1, true),
      darkSteelMat,
    );
    thrusterRingBand.position.y = thrusterBandY;
    root.add(thrusterRingBand);

    const podBoxGeo = new THREE.BoxGeometry(0.56, 0.44, 0.22);
    const thrNozGeo = new THREE.CylinderGeometry(0.048, 0.11, 0.28, 12);
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2 + Math.PI / 6;
      const pod = new THREE.Group();
      pod.rotation.y = a;
      const housing = new THREE.Mesh(podBoxGeo, whiteAeroMat);
      housing.position.set(0, thrusterBandY + 0.04, R + 0.03);
      pod.add(housing);
      for (const tx of [-0.17, 0, 0.17]) {
        const noz = new THREE.Mesh(thrNozGeo, nozzleMat);
        noz.position.set(tx, thrusterBandY - 0.24, R + 0.13);
        noz.rotation.x = 0.34; // Angled outward away from propellant tanks!
        pod.add(noz);
      }
      root.add(pod);
    }

    // E. Iconic Artemis III Open Cargo Bay + White Cantilevered Elevator Crane Boom + Railed Surface Platform!
    const bayY = skirtLift + cylH - 2.65;
    const bayRecess = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.55, 0.28), darkSteelMat);
    bayRecess.position.set(0, bayY, R - 0.04);
    root.add(bayRecess);
    // Warm airlock interior glow strip
    const bayLight = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.10), windowGlowMat);
    bayLight.position.set(0, bayY + 0.58, R + 0.07);
    root.add(bayLight);

    // White cantilevered elevator boom extending cleanly outward from the airlock
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 1.15), whiteAeroMat);
    boom.position.set(0, bayY + 0.72, R + 0.48);
    boom.castShadow = true;
    root.add(boom);

    // Dual taut stainless hoist cables dropping from boom down to the railed elevator platform
    const elevH = bayY + 0.68 - 1.95;
    for (const cx of [-0.38, 0.38]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, elevH, 6), chromePistonMat);
      cable.position.set(cx, 1.95 + elevH / 2, R + 0.88);
      root.add(cable);
    }
    // White lunar surface elevator deck + safety handrail cage (descending toward the pad!)
    const platGroup = new THREE.Group();
    platGroup.position.set(0, 1.95, R + 0.88);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.12, 0.78), whiteAeroMat);
    deck.castShadow = true;
    platGroup.add(deck);
    // Handrail posts + top rail
    for (const [px, pz] of [[-0.45, -0.35], [0.45, -0.35], [-0.45, 0.35], [0.45, 0.35]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.76, 6), whiteAeroMat);
      post.position.set(px, 0.42, pz);
      platGroup.add(post);
    }
    const topRailF = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.04), whiteAeroMat);
    topRailF.position.set(0, 0.80, 0.35);
    platGroup.add(topRailF);
    for (const sx of [-0.45, 0.45]) {
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.72), whiteAeroMat);
      sideRail.position.set(sx, 0.80, 0);
      platGroup.add(sideRail);
    }
    root.add(platGroup);

    // F. External Vertical Propellant Raceway Spine running cleanly down the side
    const raceway = new THREE.Mesh(new THREE.BoxGeometry(0.16, cylH * 0.86, 0.22), whiteAeroMat);
    raceway.position.set(-R - 0.04, skirtLift + cylH * 0.44, 0);
    root.add(raceway);

    // G. 4 Sculpted Matte-Black & White Flared SpaceX Artemis III HLS Landing Legs (mounted cleanly into the black aft skirt!)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Group();
      leg.rotation.y = a;

      // Sculpted aerodynamic leg fairing blending flush into the matte-black lower aft skirt
      const fairing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.34, 2.75, 16), darkSteelMat);
      fairing.scale.set(0.85, 1.0, 0.65);
      fairing.position.set(R + 0.06, skirtLift + 1.48, 0);
      fairing.castShadow = true;
      leg.add(fairing);

      // Thick white tapered main leg strut
      const upperLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 2.35, 14), whiteAeroMat);
      upperLeg.position.set(R + 0.56, 2.25, 0);
      upperLeg.rotation.z = 0.44;
      upperLeg.castShadow = true;
      leg.add(upperLeg);

      // Gleaming silver telescoping hydraulic shock-absorber rod extending to the wide lunar footpad
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.75, 12), chromePistonMat);
      piston.position.set(R + 1.18, 0.88, 0);
      piston.rotation.z = 0.44;
      piston.castShadow = true;
      leg.add(piston);

      // Twin angled dark-titanium lower A-frame deployment braces
      for (const bz of [-0.14, 0.14]) {
        const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.05, 8), darkSteelMat);
        brace.position.set(R + 0.52, 0.76, bz);
        brace.rotation.z = 1.08;
        leg.add(brace);
      }

      // Wide articulated lunar footpad dish gripping the sintered pad
      const footBase = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.56, 0.16, 18), darkSteelMat);
      footBase.position.set(R + 1.56, 0.09, 0);
      footBase.castShadow = true;
      footBase.receiveShadow = true;
      leg.add(footBase);
      const footCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.10, 14), chromePistonMat);
      footCap.position.set(R + 1.56, 0.20, 0);
      leg.add(footCap);

      root.add(leg);
    }

    // Authentic Artemis III HLS Matte-Black Thermal Lower Engine Skirt (~16% of hull height — keeps propulsion warm in polar shadow!)
    const blackSkirtMat = new THREE.MeshStandardMaterial({
      color: 0x161920,
      metalness: 0.35,
      roughness: 0.62,
    });
    const aftSkirtH = 2.65;
    const aftBand = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 1.005, R * 1.005, aftSkirtH, 64, 1, true),
      blackSkirtMat,
    );
    aftBand.position.y = skirtLift + aftSkirtH / 2 + 0.04;
    root.add(aftBand);

    // Subtle crisp metallic separation seam where thermal-white tanks meet matte-black engine bay
    const seamRing = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 1.009, R * 1.009, 0.08, 48, 1, true),
      chromePistonMat,
    );
    seamRing.position.y = skirtLift + aftSkirtH + 0.06;
    root.add(seamRing);
  }

  return root;
}
