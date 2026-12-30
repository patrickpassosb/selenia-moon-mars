import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// Exact material palette ported from selenia-godot/scripts/world/Fleet.gd
const PAINT = {
  Ceramic_White: 0xf5f6f6,
  Steel_Hull: 0xced7dd,
  Steel_Dark: 0x586574,
  TPS_Black: 0x202730,
  MLI_Gold: 0xffba48,
  SpaceX_Orange: 0xff6023,
  Cryo_Blue: 0x308fff,
  Plant_Green: 0x1a475f,
  Solar_Cell: 0x132748,
};
const LAMPS = {
  Glow_Rad: 0xff7326,
  Glow_Hydro: 0x52efff,
  Glow_Warm: 0xffd697,
  Glow_Cyan: 0x74edff,
};

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function smoothNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function fbm(x, z) {
  let v = 0, amp = 0.5, freq = 0.045;
  for (let i = 0; i < 4; i++) {
    v += (smoothNoise(x * freq, z * freq) * 2 - 1) * amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return v;
}
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function iceDist(x, z) {
  return Math.hypot((x - 30) * 1.12, z) + fbm(x, z) * 2.1;
}

export function terrainHeight(x, z) {
  const d = Math.hypot(x, z);
  const n = fbm(x, z);
  const rim = smoothstep(38, 72, d + n * 8);
  const hills = 4.2 + fbm(x * 0.48, z * 0.48) * 11 + n * 5;
  let h = rim * hills * 0.52 + 5.5 * smoothstep(70, 150, d) * Math.abs(fbm(x * 0.3, z * 0.3));
  const bowl = iceDist(x, z);
  h += -5.0 + smoothstep(11, 22, bowl) * 5.0 + 1.4 * Math.exp(-Math.pow((bowl - 22) / 3.0, 2));
  h += 5.8 * smoothstep(14, 34, -x + n * 3) * smoothstep(0, 16, -z);
  h += 7.5 * smoothstep(30, 44, -z) * Math.exp(-Math.pow(x / 27, 2));
  h += n * 0.65;
  const padFlat = smoothstep(5.5, 7.2, Math.hypot(x + 12, z));
  return h * padFlat;
}

export class OffworldScene {
  constructor(container) {
    this.container = container;
    this.worldId = "moon";
    this._coloredWorld = null;
    this.stormLevel = 0;
    this.eclipseDark = false;
    this.overview = false;
    this.elapsed = 0;
    this.threeClock = new THREE.Clock();
    this.glbs = new Map();
    this.glbGeos = new Set(); // Track original GLB geometries so _disposeGroup never destroys cached templates
    this.solarPivots = [];
    this.rover = null;
    this.dynamicGroup = new THREE.Group();
    this.cablesGroup = new THREE.Group();
    this.caveGroup = new THREE.Group();
    this.marsGantryHolder = null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030710);
    this.marsFog = new THREE.FogExp2(0x9e5836, 0.0026);

    this.camera = new THREE.PerspectiveCamera(46, container.clientWidth / container.clientHeight, 0.4, 900);
    this.camera.position.set(-23, 18, 52);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.28;
    roomEnv.dispose();
    pmrem.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.475;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 135;
    this.controls.target.set(1.5, 2.0, -3);

    this.texLoader = new THREE.TextureLoader();
    this.gltfLoader = new GLTFLoader();
    this.matCache = new Map();
    this.sharedGeos = this._createSharedGeos();

    this._initLightsAndSky();
    this._initTerrainAndCave();
    this._initBoulders();
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.cablesGroup);

    window.addEventListener("resize", () => this._onResize());
    this._loadAllModels().then(() => {
      this._buildStaticPadAndRover();
      if (this._pendingConfig) this.updateBase(this._pendingConfig, this._pendingResult);
    });
    this._animate();
  }

  _createSharedGeos() {
    // Shared procedural geometries (2.8 m pad skirts prevent floating gaps on sloped crater rims!)
    return {
      padSmall: new THREE.CylinderGeometry(3.4, 3.85, 2.8, 16),
      padMed: new THREE.CylinderGeometry(3.8, 4.25, 2.8, 16),
      padLarge: new THREE.CylinderGeometry(5.85, 6.3, 2.8, 16),
      ringSmall: new THREE.TorusGeometry(3.15, 0.055, 6, 24),
      ringMed: new THREE.TorusGeometry(3.55, 0.055, 6, 24),
      ringLarge: new THREE.TorusGeometry(5.6, 0.055, 6, 28),
      padMark: new THREE.BoxGeometry(0.65, 0.06, 0.16),
      radFrame: new THREE.BoxGeometry(4.15, 4.86, 0.22),
      radCore: new THREE.BoxGeometry(3.85, 4.45, 0.26),
      solarMast: new THREE.CylinderGeometry(0.24, 0.28, 6.0, 8),
      solarBoom: new THREE.BoxGeometry(10.4, 0.3, 0.42),
      solarWing: new THREE.BoxGeometry(4.9, 9.6, 0.14),
      hydroGlass: new THREE.SphereGeometry(3.3, 20, 14),
      zboBeacon: new THREE.SphereGeometry(0.45, 12, 10),
    };
  }

  _disposeGroup(group) {
    const sharedGeoSet = new Set(Object.values(this.sharedGeos));
    const cachedMatSet = new Set(this.matCache.values());
    group.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry && !sharedGeoSet.has(obj.geometry) && !this.glbGeos.has(obj.geometry)) {
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !cachedMatSet.has(m) && !m.userData?.fromGlb) {
            m.dispose();
          }
        }
      }
    });
    while (group.children.length) group.remove(group.children[0]);
  }

  _initLightsAndSky() {
    this.sun = new THREE.DirectionalLight(0xf4f8ff, 2.7);
    this.sun.position.set(62, 34, 48);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 220;
    const d = 70;
    Object.assign(this.sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d });
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun);

    this.fill = new THREE.DirectionalLight(0x91bbff, 0.35);
    this.fill.position.set(-48, 24, -40);
    this.scene.add(this.fill);

    this.hemi = new THREE.HemisphereLight(0xa3bde3, 0x131924, 0.42);
    this.scene.add(this.hemi);

    // Starfield + Earth globe (visible on Moon only)
    this.lunarSkyGroup = new THREE.Group();
    const starPos = [];
    for (let i = 0; i < 1400; i++) {
      const theta = hash2(i, 1.3) * Math.PI * 2;
      const phi = Math.acos(0.05 + hash2(i, 7.9) * 0.95);
      const r = 380;
      starPos.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    this.lunarSkyGroup.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xd8e8ff, size: 1.5, sizeAttenuation: true })));

    const earthCanvas = document.createElement("canvas");
    earthCanvas.width = 256; earthCanvas.height = 128;
    const ectx = earthCanvas.getContext("2d");
    ectx.fillStyle = "#0f3d8a";
    ectx.fillRect(0, 0, 256, 128);
    for (let y = 0; y < 128; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const land = fbm(x * 0.9, y * 0.9);
        const cloud = fbm(x * 1.4 + 40, y * 1.4 + 12);
        if (land > 0.14) {
          ectx.fillStyle = land > 0.34 ? "#8d7448" : "#2d6a42";
          ectx.fillRect(x, y, 2, 2);
        }
        if (cloud > 0.18) {
          ectx.fillStyle = `rgba(255,255,255,${Math.min(0.9, (cloud - 0.18) * 2.2)})`;
          ectx.fillRect(x, y, 2, 2);
        }
      }
    }
    const earthTex = new THREE.CanvasTexture(earthCanvas);
    earthTex.colorSpace = THREE.SRGBColorSpace;
    this.earthMesh = new THREE.Mesh(
      new THREE.SphereGeometry(13, 32, 24),
      new THREE.MeshStandardMaterial({ map: earthTex, roughness: 0.65, metalness: 0.05, emissive: 0x0c2b5e, emissiveIntensity: 0.45 }),
    );
    this.earthMesh.position.set(88, 30, -220);
    this.lunarSkyGroup.add(this.earthMesh);
    this.scene.add(this.lunarSkyGroup);

    // Martian atmospheric sky dome (supports Clear Day, Dust Storm, and Martian Night)
    this.marsSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uStorm: { value: 0.0 },
        uNight: { value: 0.0 },
      },
      vertexShader: `varying vec3 vPos; void main(){ vPos = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform float uStorm;
        uniform float uNight;
        varying vec3 vPos;
        void main() {
          float h = clamp(vPos.y, 0.0, 1.0);
          vec3 clearSky = mix(vec3(0.76, 0.44, 0.27), vec3(0.16, 0.09, 0.09), smoothstep(0.0, 0.72, h));
          vec3 stormSky = mix(vec3(0.68, 0.33, 0.14), vec3(0.32, 0.14, 0.07), smoothstep(0.0, 0.72, h));
          vec3 nightSky = mix(vec3(0.08, 0.06, 0.08), vec3(0.02, 0.02, 0.04), smoothstep(0.0, 0.65, h));
          vec3 dayCol = mix(clearSky, stormSky, uStorm);
          vec3 col = mix(dayCol, nightSky, uNight);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.marsSkyDome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), this.marsSkyMat);
    this.marsSkyDome.visible = false;
    this.scene.add(this.marsSkyDome);
  }

  _loadTex(file, isColor = false, repeat = 12) {
    const tex = this.texLoader.load(`${import.meta.env.BASE_URL}assets/textures/${file}`);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _initTerrainAndCave() {
    const size = 240, segs = 136;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    this._terrainBaseIce = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, terrainHeight(x, z));
      this._terrainBaseIce[i] = 1.0 - smoothstep(11, 21, iceDist(x, z));
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    this.terrainGeo = geo;

    this.terrainMat = new THREE.MeshStandardMaterial({
      map: this._loadTex("lunar_regolith_albedo.webp", true, 16),
      normalMap: this._loadTex("lunar_regolith_normal_gl.webp", false, 16),
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: this._loadTex("lunar_regolith_roughness.webp", false, 16),
      roughness: 0.92,
      metalness: 0.04,
      vertexColors: true,
      color: 0xb8c5d6,
    });
    const terrain = new THREE.Mesh(geo, this.terrainMat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    // Lunar volcanic lava tube arch (hidden on Mars Arcadia Planitia flat glacial plain!)
    this.cliffMat = new THREE.MeshStandardMaterial({
      map: this._loadTex("lunar_cliff_albedo.webp", true, 4),
      normalMap: this._loadTex("lunar_cliff_normal_gl.webp", false, 4),
      roughnessMap: this._loadTex("lunar_cliff_roughness.webp", false, 4),
      roughness: 0.94,
      color: 0x6e798c,
      side: THREE.DoubleSide,
    });
    const archGeo = new THREE.CylinderGeometry(13.5, 16.5, 18, 22, 6, true, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateY(Math.PI / 2);
    const ap = archGeo.attributes.position;
    for (let i = 0; i < ap.count; i++) {
      const vx = ap.getX(i), vy = ap.getY(i), vz = ap.getZ(i);
      const jitter = fbm(vx * 3.1, vz * 3.1) * 1.4;
      ap.setXYZ(i, vx + jitter * 0.6, Math.max(-1, vy * 0.72 + jitter * 0.5), vz + jitter * 0.6);
    }
    archGeo.computeVertexNormals();
    const cave = new THREE.Mesh(archGeo, this.cliffMat);
    cave.position.set(0, -0.5, -31);
    cave.castShadow = true;
    cave.receiveShadow = true;
    this.caveGroup.add(cave);

    const caveBack = new THREE.Mesh(
      new THREE.SphereGeometry(12, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x03060c }),
    );
    caveBack.position.set(0, 1.5, -37);
    caveBack.scale.set(1.1, 0.7, 0.4);
    this.caveGroup.add(caveBack);
    this.scene.add(this.caveGroup);
  }

  _initBoulders() {
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rp = rockGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const vx = rp.getX(i), vy = rp.getY(i), vz = rp.getZ(i);
      const s = 0.8 + 0.35 * hash2(Math.round(vx * 10), Math.round(vz * 10 + vy * 7));
      rp.setXYZ(i, vx * s, vy * s * 0.65, vz * s * 1.15);
    }
    rockGeo.computeVertexNormals();
    const count = 320;
    const rocks = new THREE.InstancedMesh(rockGeo, this.cliffMat, count);
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const rx = (hash2(i, 3.1) * 2 - 1) * 85;
      const rz = (hash2(i, 9.7) * 2 - 1) * 85;
      if (Math.hypot(rx + 12, rz) < 12 || (Math.abs(rx) < 42 && Math.abs(rz) < 36)) {
        dummy.scale.setScalar(0.001);
      } else {
        const rad = 0.14 + Math.pow(hash2(i, 5.4), 4) * 1.65;
        dummy.position.set(rx, terrainHeight(rx, rz) + rad * 0.15, rz);
        dummy.rotation.set(hash2(i, 1.1) * 0.5, hash2(i, 2.2) * Math.PI * 2, hash2(i, 3.3) * 0.5);
        dummy.scale.setScalar(rad);
      }
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    this.scene.add(rocks);
  }

  _getStyledMaterial(name) {
    if (this.matCache.has(name)) return this.matCache.get(name);
    let mat;
    if (LAMPS[name]) {
      mat = new THREE.MeshStandardMaterial({
        color: LAMPS[name],
        emissive: LAMPS[name],
        emissiveIntensity: 1.8,
        roughness: 0.3,
      });
    } else {
      const hex = PAINT[name] ?? 0x8b98a8;
      const isDark = name === "TPS_Black" || name === "Solar_Cell";
      const isGold = name === "MLI_Gold";
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: isDark ? 0.65 : isGold ? 0.32 : 0.42,
        metalness: isGold ? 0.82 : name === "Ceramic_White" ? 0.08 : 0.55,
      });
    }
    this.matCache.set(name, mat);
    return mat;
  }

  async _loadAllModels() {
    const names = [
      "starship_hls",
      "mars_pad_gantry",
      "kilopower_krusty",
      "radiator_base",
      "ice_drill_gantry",
      "electrolyzer_soxe",
      "habitat_dome",
      "hydroponics_dome",
      "solar_base",
      "ltv_rover",
      "mre_sinter_plant",
      "megapack_bank",
    ];
    await Promise.all(
      names.map(
        (n) =>
          new Promise((resolve) => {
            this.gltfLoader.load(
              `${import.meta.env.BASE_URL}assets/models/${n}.glb`,
              (gltf) => {
                gltf.scene.traverse((obj) => {
                  if (obj.isMesh) {
                    obj.castShadow = true;
                    obj.receiveShadow = true;
                    if (obj.geometry) this.glbGeos.add(obj.geometry);
                    const matName = obj.material?.name || "";
                    if (PAINT[matName] || LAMPS[matName]) {
                      obj.material = this._getStyledMaterial(matName);
                    } else if (obj.material) {
                      obj.material.userData = { ...(obj.material.userData || {}), fromGlb: true };
                    }
                  }
                });
                this.glbs.set(n, gltf.scene);
                resolve();
              },
              undefined,
              (err) => {
                console.error(`Failed to load GLB asset: ${n}.glb`, err);
                resolve();
              },
            );
          }),
      ),
    );
  }

  _spawnModel(name, scale, x, z, rotY = 0, parent = this.dynamicGroup) {
    const tpl = this.glbs.get(name);
    const holder = new THREE.Group();
    const y = terrainHeight(x, z);
    holder.position.set(x, y, z);
    if (tpl) {
      const clone = tpl.clone(true);
      clone.scale.setScalar(scale);
      clone.rotation.y = rotY;
      holder.add(clone);
    }
    parent.add(holder);
    return holder;
  }

  _addFoundationPad(parent, size = "med", isStarship = false) {
    const padGeo = size === "large" ? this.sharedGeos.padLarge : size === "small" ? this.sharedGeos.padSmall : this.sharedGeos.padMed;
    const ringGeo = size === "large" ? this.sharedGeos.ringLarge : size === "small" ? this.sharedGeos.ringSmall : this.sharedGeos.ringMed;
    const pad = new THREE.Mesh(padGeo, this._getStyledMaterial("Steel_Dark"));
    pad.position.y = -1.33; // Top stays at +0.07 while 2.8 m skirt seats solidly into sloped terrain!
    pad.receiveShadow = true;
    parent.add(pad);
    const ring = new THREE.Mesh(ringGeo, this._getStyledMaterial(isStarship ? "Ceramic_White" : "Steel_Hull"));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    parent.add(ring);
    if (isStarship) {
      const r = 5.45;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const mark = new THREE.Mesh(this.sharedGeos.padMark, this._getStyledMaterial("SpaceX_Orange"));
        mark.position.set(Math.cos(a) * r, 0.1, Math.sin(a) * r);
        mark.rotation.y = -a;
        parent.add(mark);
      }
    }
  }

  _buildStaticPadAndRover() {
    const pad = this._spawnModel("starship_hls", 10.65, -12, 0, -1.05, this.scene);
    this._addFoundationPad(pad, "large", true);
    const beacon = new THREE.PointLight(0x6ddfff, 8, 16);
    beacon.position.set(2.5, 2.5, 3.5);
    pad.add(beacon);

    // Mars service gantry next to landing pad (visible only on Mars!)
    this.marsGantryHolder = this._spawnModel("mars_pad_gantry", 10.0, -21.5, 2.5, 0.35, this.scene);
    this.marsGantryHolder.visible = this.worldId === "mars";

    // LTV Rover patrolled on an obstacle-free southern lane (clear of ALL building pads!)
    this.rover = this._spawnModel("ltv_rover", 6.2, 2, 16, 0.2, this.scene);
    const headLight = new THREE.PointLight(0x63eaff, 7, 15);
    headLight.position.set(1.6, 1.3, 0);
    this.rover.add(headLight);
  }

  _addCable(ax, az, bx, bz, color = 0x62e4ff) {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      pts.push(new THREE.Vector3(x, terrainHeight(x, z) + 0.18, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 16, 0.075, 5, false),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72 }),
    );
    this.cablesGroup.add(tube);
  }

  updateBase(cfg, result) {
    this._pendingConfig = cfg;
    this._pendingResult = result;
    if (!this.glbs.size) return;

    // Properly dispose dynamic geometries & materials to prevent WebGL GPU memory leaks!
    this._disposeGroup(this.dynamicGroup);
    this._disposeGroup(this.cablesGroup);
    this.solarPivots = [];

    const cableColor = cfg.world === "mars" ? 0xff9e64 : 0x62e4ff;

    // 1. Shielded Habitat (0, -23.5)
    const hab = this._spawnModel("habitat_dome", 9.0, 0, -23.5, -0.75);
    this._addFoundationPad(hab, "med");
    const habLight = new THREE.PointLight(0xffc988, 9, 18);
    habLight.position.set(0, 3, 3);
    hab.add(habLight);
    this._addCable(-12, 0, 0, -23.5, cableColor);

    // 2. Hydroponics / Science Biodome (10, -10)
    if (cfg.eclss === "hydroponics" || cfg.crew >= 4) {
      const lab = this._spawnModel("hydroponics_dome", 8.5, 10, -10, -0.4);
      this._addFoundationPad(lab, "med");
      if (cfg.eclss === "hydroponics") {
        const glass = new THREE.Mesh(
          this.sharedGeos.hydroGlass,
          new THREE.MeshStandardMaterial({
            color: 0x50d6b8,
            emissive: 0x1a7f6c,
            emissiveIntensity: 0.45,
            transparent: true,
            opacity: 0.36,
            roughness: 0.15,
          }),
        );
        glass.position.y = 1.1;
        glass.scale.set(1.0, 0.72, 0.92);
        lab.add(glass);
      }
      this._addCable(0, -23.5, 10, -10, cableColor);
    }

    // 3. FSP Nuclear Reactors — >=13 m spacing from mars_pad_gantry, solar, rad, battery & sinter!
    const fspSlots = [
      [0, 1],
      [-24, -10],
      [-12, -16],
      [-33, 12],
    ];
    const visualFsp = Math.min(4, cfg.fspCount);
    for (let i = 0; i < visualFsp; i++) {
      const [rx, rz] = fspSlots[i];
      const fsp = this._spawnModel("kilopower_krusty", 7.8, rx, rz, i * 0.8);
      this._addFoundationPad(fsp, "small");
      const glow = new THREE.PointLight(0xff8e3c, 10, 16);
      glow.position.set(0, 3.6, 0);
      fsp.add(glow);
      this._addCable(rx, rz, 0, -23.5, 0xffa64d);
    }

    // 4. Deployable Thermal Radiators (well clear of rover lane z=15..18 and solar slots!)
    const radSlots = [
      [11, 7.5],
      [-37, -6],
    ];
    const visualRads = cfg.fspCount > 0 || cfg.isruOn ? Math.min(2, Math.max(1, Math.ceil(result.metrics.peakHeatKw / 180))) : 1;
    const heatNorm = Math.min(1, result.metrics.peakHeatKw / 320);
    // Connect radiator power/coolant line to FSP #1 if nuclear exists, otherwise to Habitat (never empty dirt!)
    const [radTargetX, radTargetZ] = visualFsp > 0 ? fspSlots[0] : [0, -23.5];
    for (let i = 0; i < visualRads; i++) {
      const [rx, rz] = radSlots[i];
      const rad = this._spawnModel("radiator_base", 8.2, rx, rz, 0.25);
      this._addFoundationPad(rad, "small");
      const finMat = new THREE.MeshStandardMaterial({
        color: 0xb84622,
        emissive: 0xff6d24,
        emissiveIntensity: 0.45 + heatNorm * 1.1,
        roughness: 0.4,
      });
      for (const side of [-1, 1]) {
        const frame = new THREE.Mesh(this.sharedGeos.radFrame, this._getStyledMaterial("Steel_Hull"));
        frame.position.set(side * 2.4, 4.1, 0);
        frame.castShadow = true;
        rad.add(frame);
        const core = new THREE.Mesh(this.sharedGeos.radCore, finMat);
        core.position.set(side * 2.4, 4.1, 0);
        rad.add(core);
      }
      this._addCable(rx, rz, radTargetX, radTargetZ, 0xff8e42);
    }

    // 5. Solar Arrays — >=13 m spacing from FSP, Radiators, Habitat, and each other!
    if (cfg.solarM2 > 0) {
      const solarSlots = [
        [22, -16],
        [14, -29],
        [-22, -26],
        [-36, -24],
      ];
      const visualSolar = Math.min(4, Math.max(1, Math.ceil(cfg.solarM2 / 400)));
      for (let i = 0; i < visualSolar; i++) {
        const [sx, sz] = solarSlots[i];
        const sol = this._spawnModel("solar_base", 8.4, sx, sz, 0);
        this._addFoundationPad(sol, "small");
        const mast = new THREE.Mesh(this.sharedGeos.solarMast, this._getStyledMaterial("Steel_Hull"));
        mast.position.y = 3.0;
        sol.add(mast);
        const pivot = new THREE.Group();
        pivot.position.y = 5.7;
        pivot.add(new THREE.Mesh(this.sharedGeos.solarBoom, this._getStyledMaterial("MLI_Gold")));
        for (const side of [-1, 1]) {
          const wing = new THREE.Mesh(this.sharedGeos.solarWing, this._getStyledMaterial("Solar_Cell"));
          wing.position.set(side * 2.75, 0, 0);
          wing.castShadow = true;
          pivot.add(wing);
        }
        sol.add(pivot);
        this.solarPivots.push(pivot);
        this._addCable(sx, sz, 0, -23.5, 0xffd166);
      }
    }

    // 6. Battery Bank (Megapack) when battery >= 0.4 MWh
    if (cfg.batteryMwh >= 0.4) {
      const batt = this._spawnModel("megapack_bank", 7.2, -12, 11.5, 0.35);
      this._addFoundationPad(batt, "small");
      this._addCable(-12, 11.5, -12, 0, cableColor);
    }

    // 7. ISRU Excavation in Ice Crater (27, 0) + Chemical / Cryo Plant (15, -2) with ZBO indicator beacon!
    if (cfg.isruOn && cfg.isruPowerKw > 0) {
      const drill = this._spawnModel("ice_drill_gantry", 8.0, 27, 0, -0.5);
      this._addFoundationPad(drill, "med");
      const chem = this._spawnModel("electrolyzer_soxe", 8.3, 15, -2, 0.2);
      this._addFoundationPad(chem, "med");
      const zboColor = cfg.zboCryo ? 0x4de6ff : 0xff5a36;
      const chemGlow = new THREE.PointLight(zboColor, cfg.zboCryo ? 10 : 6, 16);
      chemGlow.position.set(0, 3.2, 2.2);
      chem.add(chemGlow);
      const zboOrb = new THREE.Mesh(
        this.sharedGeos.zboBeacon,
        new THREE.MeshBasicMaterial({ color: zboColor }),
      );
      zboOrb.position.set(0, 4.9, 0);
      chem.add(zboOrb);
      this._addCable(27, 0, 15, -2, zboColor);
      this._addCable(15, -2, -12, 0, zboColor);
    }

    // 8. Sintered Regolith Pad / Dust Mitigation Plant (-4, 10.5)
    if (cfg.dustShield) {
      const sinter = this._spawnModel("mre_sinter_plant", 8.4, -4, 10.5, 0.25);
      this._addFoundationPad(sinter, "small");
      this._addCable(-4, 10.5, -12, 0, 0xffb797);
    }
  }

  setEnvironment(worldId, inEvent, sunlit) {
    this.worldId = worldId;
    const isMars = worldId === "mars";
    this.stormLevel = isMars && inEvent ? 1.0 : 0.0;
    const isMarsNight = isMars && !sunlit;
    this.eclipseDark = !isMars && (inEvent || !sunlit);

    this.lunarSkyGroup.visible = !isMars;
    this.marsSkyDome.visible = isMars;
    this.caveGroup.visible = !isMars; // Hide lunar volcanic lava tube on flat Mars Arcadia Planitia
    if (this.marsGantryHolder) this.marsGantryHolder.visible = isMars;

    this.marsSkyMat.uniforms.uStorm.value = this.stormLevel;
    this.marsSkyMat.uniforms.uNight.value = isMarsNight ? 1.0 : 0.0;

    // Only recolor & upload the 18,769 terrain vertices when switching worlds (NOT every 100ms tick!)
    if (this._coloredWorld !== worldId) {
      this._coloredWorld = worldId;
      const colAttr = this.terrainGeo.attributes.color;
      for (let i = 0; i < colAttr.count; i++) {
        const ice = this._terrainBaseIce[i];
        if (isMars) {
          colAttr.setXYZ(
            i,
            0.84 * (1 - ice * 0.28) + ice * 0.45,
            0.45 * (1 - ice * 0.15) + ice * 0.52,
            0.27 * (1 - ice * 0.1) + ice * 0.62,
          );
        } else {
          colAttr.setXYZ(i, 0.72 * (1 - ice * 0.55) + ice * 0.25, 0.78 * (1 - ice * 0.25) + ice * 0.55, 0.92);
        }
      }
      colAttr.needsUpdate = true;
    }

    if (isMars) {
      this.terrainMat.color.setHex(this.stormLevel > 0.5 ? 0xc97b52 : 0xe39f78);
      this.cliffMat.color.setHex(0x8c4c34);
      this.sun.color.setHex(this.stormLevel > 0.5 ? 0xc96a35 : 0xffd5ad);
      this.sun.intensity = isMarsNight ? 0.12 : this.stormLevel > 0.5 ? 0.55 : 2.25;
      this.fill.color.setHex(isMarsNight ? 0x45608a : 0xe0966b);
      this.fill.intensity = isMarsNight ? 0.22 : this.stormLevel > 0.5 ? 0.32 : 0.42;
      this.hemi.color.setHex(isMarsNight ? 0x2a354d : this.stormLevel > 0.5 ? 0xb5592b : 0xdf9467);
      this.hemi.groundColor.setHex(isMarsNight ? 0x0b0a0e : 0x3a1c11);
      this.hemi.intensity = isMarsNight ? 0.26 : this.stormLevel > 0.5 ? 0.72 : 0.58;
      this.marsFog.color.setHex(isMarsNight ? 0x161218 : this.stormLevel > 0.5 ? 0xa34c24 : 0x9e5836);
      this.marsFog.density = isMarsNight ? 0.0045 : this.stormLevel > 0.5 ? 0.0155 : 0.0026;
      this.scene.fog = this.marsFog;
      this.scene.background.setHex(isMarsNight ? 0x0c0b10 : this.stormLevel > 0.5 ? 0x6e3116 : 0x572a1c);
    } else {
      this.terrainMat.color.setHex(0xb8c5d6);
      this.cliffMat.color.setHex(0x6e798c);
      this.sun.color.setHex(0xf4f8ff);
      this.sun.intensity = this.eclipseDark ? 0.14 : 2.7;
      this.fill.color.setHex(0x91bbff);
      this.fill.intensity = this.eclipseDark ? 0.18 : 0.34;
      this.hemi.color.setHex(0xa3bde3);
      this.hemi.groundColor.setHex(0x131924);
      this.hemi.intensity = this.eclipseDark ? 0.22 : 0.42;
      this.scene.fog = null;
      this.scene.background.setHex(0x030710);
    }
  }

  toggleCameraView() {
    this.overview = !this.overview;
    if (this.overview) {
      this.camera.position.set(-4, 62, 58);
      this.controls.target.set(3, 0, -4);
    } else {
      this.camera.position.set(-23, 18, 52);
      this.controls.target.set(1.5, 2.0, -3);
    }
    this.controls.update();
    return this.overview;
  }

  _onResize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(this.threeClock.getDelta(), 0.1);
    this.elapsed += dt;

    // Obstacle-free southern patrol lane (z=16..18.5, x=2..21 — >= 7.5 m clear of ALL pads!)
    if (this.rover) {
      const t = (Math.sin(this.elapsed * 0.22) + 1) * 0.5;
      const rx = 2 + t * 19;
      const rz = 16.5 + Math.sin(t * Math.PI) * 2.2;
      const tNext = (Math.sin((this.elapsed + 0.05) * 0.22) + 1) * 0.5;
      const nextX = 2 + tNext * 19;
      const nextZ = 16.5 + Math.sin(tNext * Math.PI) * 2.2;
      this.rover.position.set(rx, terrainHeight(rx, rz) + 0.05, rz);
      this.rover.rotation.y = Math.atan2(-(nextZ - rz), nextX - rx);
    }

    for (const p of this.solarPivots) {
      p.rotation.y = Math.sin(this.elapsed * 0.18) * 0.35;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
