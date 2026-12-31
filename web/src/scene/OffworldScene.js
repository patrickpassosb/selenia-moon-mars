import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createStarshipModel } from "./StarshipMesh.js";

// Realistic NASA / SpaceX flight-hardware PBR palette (titanium, satin white thermal coat, Kapton gold, anodized charcoal — ZERO cartoonish bright neon plastics!)
const PAINT = {
  Ceramic_White: 0xe9eef4,
  Steel_Hull: 0xb8c2ce,
  Steel_Dark: 0x262c35,
  TPS_Black: 0x161920,
  MLI_Gold: 0xc99a45,
  SpaceX_Orange: 0xb85832, // Restrained aerospace copper/terracotta accent instead of toy neon orange!
  Cryo_Blue: 0x4b749f,
  Plant_Green: 0x233845,
  Solar_Cell: 0x121d33,
};
const LAMPS = {
  Glow_Rad: 0xc86432,
  Glow_Hydro: 0x7cb8c9,
  Glow_Warm: 0xe6c896,
  Glow_Cyan: 0x8db4cc,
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
  let h = rim * hills * 0.52 + 6.8 * smoothstep(68, 145, d) * Math.abs(fbm(x * 0.3, z * 0.3));
  // Permanently Shadowed Ice Crater bowl at (+30, 0)
  const bowl = iceDist(x, z);
  h += -5.2 + smoothstep(11, 22, bowl) * 5.2 + 1.5 * Math.exp(-Math.pow((bowl - 22) / 3.0, 2));
  // Sculpted Shackleton Rim backdrop ridge (replaces the old placeholder black tube!)
  h += 6.2 * smoothstep(14, 34, -x + n * 3) * smoothstep(0, 16, -z);
  h += 9.5 * smoothstep(32, 54, -z + n * 4) * Math.exp(-Math.pow(x / 38, 2));
  h += n * 0.68;
  const padFlat = smoothstep(5.5, 7.2, Math.hypot(x + 12, z));
  return h * padFlat;
}

const CAMERA_PRESETS = {
  // Pull hero camera back so the FULL 50m Starship HLS (pad to docking nosecap!) sits cleanly inside 1200x675!
  hero: { pos: [-30, 18.5, 56], target: [2.0, 5.4, -3] },
  heroMobile: { pos: [-18, 28, 82], target: [2.5, 4.0, -4] },
  top: { pos: [-3, 66, 56], target: [4, 0, -4] },
  starship: { pos: [-31, 13.5, 31], target: [-12, 8.8, 0] },
  fsp: { pos: [-11, 9.5, 17], target: [0, 3.2, 1] },
  solar: { pos: [35, 14.5, -2], target: [22, 6.2, -16] },
  battery: { pos: [-22, 8.5, 23], target: [-12, 2.6, 11.5] },
  drill: { pos: [39, 10.5, 15], target: [27, 2.4, 0] },
  isru: { pos: [24, 10.5, 19], target: [15, 2.6, -2] },
  habitat: { pos: [-14, 10.5, -5], target: [3, 2.8, -19] },
  radiators: { pos: [23, 9.5, 22], target: [11, 3.6, 7.5] },
  sinter: { pos: [-14, 8.5, 24], target: [-4, 2.5, 10.5] },
  rover: { pos: [14, 8.5, 30], target: [10, 1.5, 17] },
};

export class OffworldScene {
  constructor(container, { onSelectModule = null, onAnchorsUpdate = null } = {}) {
    this.container = container;
    this.onSelectModule = onSelectModule;
    this.onAnchorsUpdate = onAnchorsUpdate;

    this.worldId = "moon";
    this.hasLocalIce = true;
    this._coloredKey = null;
    this.stormLevel = 0;
    this.eclipseDark = false;
    this.activeCamPreset = "hero";
    this.selectedModuleId = null;
    this.elapsed = 0;
    this._shadowTick = 0;
    this.active = true;
    this._disposed = false;
    this._rafId = null;
    this._lastHoverPickMs = 0;
    this.sidebarOffsetPx = 0;
    this.threeClock = new THREE.Clock();

    this.glbs = new Map();
    this.glbGeos = new Set();
    this.solarPivots = [];
    this.rover = null;
    this.dynamicGroup = new THREE.Group();
    this.cablesGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.marsGantryHolder = null;
    this.starshipHolder = null;

    // Diegetic FX pools
    this.cablePulses = [];
    this.boiloffPlumes = [];
    this.lunarlinkSats = [];
    this.warningHalos = [];

    // Click-to-inspect & screen-projected callout anchors
    this.moduleAnchors = new Map();
    this.pickables = [];
    this.raycaster = new THREE.Raycaster();
    this.pointerDownPos = null;
    this._tmpVec = new THREE.Vector3();

    // Smooth camera tween state
    this.camAnim = null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02050b);
    this.marsFog = new THREE.FogExp2(0x9e5836, 0.0026);

    const aspect = container.clientWidth / Math.max(1, container.clientHeight);
    const isPortrait = aspect < 0.85;
    this.camera = new THREE.PerspectiveCamera(isPortrait ? 52 : 44, aspect, 0.4, 900);
    const initCam = isPortrait ? CAMERA_PRESETS.heroMobile : CAMERA_PRESETS.hero;
    this.camera.position.set(...initCam.pos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.14;
    roomEnv.dispose();
    pmrem.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.475;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 135;
    this.controls.target.set(...CAMERA_PRESETS.hero.target);
    this.controls.addEventListener("start", () => {
      // Immediately hand control back to user if they drag/zoom mid-transition
      this.camAnim = null;
    });

    this.texLoader = new THREE.TextureLoader();
    this.gltfLoader = new GLTFLoader();
    this.matCache = new Map();
    this.sharedGeos = this._createSharedGeos();

    this._initLightsAndSky();
    this._initTerrain();
    this._initBoulders();
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.cablesGroup);
    this.scene.add(this.fxGroup);

    this._onResizeBound = () => this._onResize();
    this._tickBound = () => this._animate();
    this._onContextLostBound = (e) => {
      e.preventDefault();
      this._stopLoop();
    };
    this._onContextRestoredBound = () => {
      this.renderer.shadowMap.needsUpdate = true;
      if (this.active && !this._disposed) this._startLoop();
    };

    this._bindPointerPick();
    this.renderer.domElement.addEventListener("webglcontextlost", this._onContextLostBound);
    this.renderer.domElement.addEventListener("webglcontextrestored", this._onContextRestoredBound);
    window.addEventListener("resize", this._onResizeBound);
    this.ready = this._loadAllModels().then(() => {
      if (this._disposed) return;
      this._buildStaticPadAndRover();
      if (this._pendingConfig) this.updateBase(this._pendingConfig, this._pendingResult);
      this.renderer.shadowMap.needsUpdate = true;
    });
    this._startLoop();
  }

  _createSharedGeos() {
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
      zboBeacon: new THREE.SphereGeometry(0.42, 12, 10),
      pulseOrb: new THREE.SphereGeometry(0.22, 8, 8),
      vaporPuff: new THREE.SphereGeometry(0.55, 10, 8),
      satDot: new THREE.OctahedronGeometry(0.65, 0),
      warnRing: new THREE.TorusGeometry(5.0, 0.14, 8, 36),
    };
  }

  _disposeGroup(group) {
    const sharedGeoSet = new Set(Object.values(this.sharedGeos));
    const cachedMatSet = new Set(this.matCache.values());
    group.traverse((obj) => {
      if (obj.isMesh || obj.isLine) {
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

  _createCrispEarthTexture() {
    // High-resolution smooth crescent Earth with ocean specular gradient, natural landmasses & cloud swirls
    const w = 512, h = 256;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const lat = (y / h - 0.5) * Math.PI;
      const polar = Math.pow(Math.abs(Math.sin(lat)), 5.0);
      for (let x = 0; x < w; x++) {
        const u = x / w, v = y / h;
        const cont = fbm(u * 26 + 3.1, v * 15 + 1.7) + 0.35 * fbm(u * 58, v * 32);
        const cloud = fbm(u * 38 + 21.4, v * 22 + 8.9) + 0.4 * fbm(u * 80 + 5, v * 45);
        // Deep marine blue ocean
        let r = 8, g = 34, b = 96;
        if (cont > 0.14) {
          const arid = smoothstep(0.24, 0.44, cont);
          r = 28 * (1 - arid) + 138 * arid;
          g = 86 * (1 - arid) + 112 * arid;
          b = 48 * (1 - arid) + 74 * arid;
        }
        // Subtle polar ice caps
        r = r * (1 - polar * 0.7) + 215 * polar * 0.7;
        g = g * (1 - polar * 0.7) + 225 * polar * 0.7;
        b = b * (1 - polar * 0.7) + 238 * polar * 0.7;
        // Soft delicate cloud wisps (never hides whole hemisphere)
        const cl = smoothstep(0.24, 0.56, cloud) * 0.62;
        r = r * (1 - cl) + 248 * cl;
        g = g * (1 - cl) + 250 * cl;
        b = b * (1 - cl) + 255 * cl;
        const idx = (y * w + x) * 4;
        d[idx] = Math.min(255, Math.max(0, r));
        d[idx + 1] = Math.min(255, Math.max(0, g));
        d[idx + 2] = Math.min(255, Math.max(0, b));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _initLightsAndSky() {
    // Low-angle raking lunar south pole sun (Shackleton Rim 89.5°S -> dramatic long shadows!)
    this.sun = new THREE.DirectionalLight(0xfffaf2, 3.35);
    this.sun.position.set(84, 15, 42);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 14;
    this.sun.shadow.camera.far = 210;
    const d = 56;
    Object.assign(this.sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);

    // Subtle cold Earthshine bounce only — never washes out pitch-black lunar crater shadows
    this.fill = new THREE.DirectionalLight(0x749fd8, 0.11);
    this.fill.position.set(-54, 22, -46);
    this.scene.add(this.fill);

    this.hemi = new THREE.HemisphereLight(0x6e8cb8, 0x070b12, 0.10);
    this.scene.add(this.hemi);

    // Deep-space starfield + crisp crescent Earth with Fresnel atmosphere rim (Moon only)
    this.lunarSkyGroup = new THREE.Group();
    const starPos = [];
    const starCol = [];
    for (let i = 0; i < 1800; i++) {
      const theta = hash2(i, 1.3) * Math.PI * 2;
      const phi = Math.acos(0.03 + hash2(i, 7.9) * 0.97);
      const r = 400;
      starPos.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
      const tint = hash2(i, 4.1);
      const bright = 0.55 + 0.45 * hash2(i, 9.2);
      starCol.push(bright * (tint > 0.7 ? 1.0 : 0.86), bright * 0.92, bright * (tint < 0.3 ? 1.0 : 0.88));
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    starGeo.setAttribute("color", new THREE.Float32BufferAttribute(starCol, 3));
    this.lunarSkyGroup.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ vertexColors: true, size: 1.35, sizeAttenuation: true, transparent: true, opacity: 0.9 }),
      ),
    );

    const earthGroup = new THREE.Group();
    earthGroup.position.set(70, 27, -245);
    const earthTex = this._createCrispEarthTexture();
    this.earthMesh = new THREE.Mesh(
      new THREE.SphereGeometry(11.5, 48, 32),
      new THREE.MeshStandardMaterial({
        map: earthTex,
        roughness: 0.72,
        metalness: 0.04,
        emissive: 0x071a3c,
        emissiveIntensity: 0.22,
      }),
    );
    this.earthMesh.rotation.y = 1.9;
    earthGroup.add(this.earthMesh);

    // Subtle atmospheric blue Fresnel rim around Earth
    const atmoMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(clamp(1.0 + dot(vN, vV), 0.0, 1.0), 3.0); gl_FragColor = vec4(0.32, 0.68, 1.0, rim * 0.65); }`,
    });
    earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(12.2, 36, 24), atmoMat));
    this.lunarSkyGroup.add(earthGroup);
    this.scene.add(this.lunarSkyGroup);

    // Martian atmospheric sky dome (Clear Day, Perihelion Dust Storm, Martian Night)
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
          vec3 clearSky = mix(vec3(0.76, 0.44, 0.27), vec3(0.14, 0.08, 0.09), smoothstep(0.0, 0.72, h));
          vec3 stormSky = mix(vec3(0.68, 0.33, 0.14), vec3(0.30, 0.13, 0.07), smoothstep(0.0, 0.72, h));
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

  _initTerrain() {
    const size = 250, segs = 144;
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

    this.marsRegolithMap = this._loadTex("lunar_regolith_albedo.webp", true, 18);
    this.moonRegolithMap = this._createNeutralLunarTexture();

    this.terrainMat = new THREE.MeshStandardMaterial({
      map: this.moonRegolithMap,
      normalMap: this._loadTex("lunar_regolith_normal_gl.webp", false, 18),
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: this._loadTex("lunar_regolith_roughness.webp", false, 18),
      roughness: 0.96,
      metalness: 0.02,
      vertexColors: true,
      color: 0xd0d6e0,
    });
    const terrain = new THREE.Mesh(geo, this.terrainMat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    this.cliffMat = new THREE.MeshStandardMaterial({
      map: this.moonRegolithMap,
      normalMap: this._loadTex("lunar_cliff_normal_gl.webp", false, 4),
      roughnessMap: this._loadTex("lunar_cliff_roughness.webp", false, 4),
      roughness: 0.95,
      metalness: 0.03,
      color: 0x767f8c,
    });
  }

  _createNeutralLunarTexture() {
    const sz = 256;
    const c = document.createElement("canvas");
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(sz, sz);
    const d = img.data;
    for (let y = 0; y < sz; y++) {
      for (let x = 0; x < sz; x++) {
        const n = fbm(x * 0.14, y * 0.14) * 0.55 + fbm(x * 0.42 + 17, y * 0.42 + 9) * 0.25 + (hash2(x, y) - 0.5) * 0.16;
        const v = Math.max(76, Math.min(205, Math.round(138 + n * 62)));
        const idx = (y * sz + x) * 4;
        d[idx] = v;
        d[idx + 1] = v + 1;
        d[idx + 2] = v + 4;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(18, 18);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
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
    const count = 340;
    const rocks = new THREE.InstancedMesh(rockGeo, this.cliffMat, count);
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const rx = (hash2(i, 3.1) * 2 - 1) * 90;
      const rz = (hash2(i, 9.7) * 2 - 1) * 90;
      if (Math.hypot(rx + 12, rz) < 12 || (Math.abs(rx) < 42 && Math.abs(rz) < 34)) {
        dummy.scale.setScalar(0.001);
      } else {
        const rad = 0.14 + Math.pow(hash2(i, 5.4), 4) * 1.85;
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
        emissiveIntensity: 1.5,
        roughness: 0.3,
      });
    } else {
      const hex = PAINT[name] ?? 0x8b98a8;
      const isDark = name === "TPS_Black" || name === "Solar_Cell";
      const isGold = name === "MLI_Gold";
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: isDark ? 0.62 : isGold ? 0.28 : 0.40,
        metalness: isGold ? 0.88 : name === "Ceramic_White" ? 0.08 : 0.58,
      });
    }
    this.matCache.set(name, mat);
    return mat;
  }

  async _loadAllModels() {
    const names = [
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

  _tagPickable(holder, moduleId) {
    holder.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.moduleId = moduleId;
        this.pickables.push(obj);
      }
    });
  }

  _spawnModel(name, scale, x, z, rotY = 0, parent = this.dynamicGroup, moduleId = null) {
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
    if (moduleId) this._tagPickable(holder, moduleId);
    return holder;
  }

  _addFoundationPad(parent, size = "med", isStarship = false, moduleId = null) {
    const padGeo = size === "large" ? this.sharedGeos.padLarge : size === "small" ? this.sharedGeos.padSmall : this.sharedGeos.padMed;
    const ringGeo = size === "large" ? this.sharedGeos.ringLarge : size === "small" ? this.sharedGeos.ringSmall : this.sharedGeos.ringMed;
    const pad = new THREE.Mesh(padGeo, this._getStyledMaterial("Steel_Dark"));
    pad.position.y = -1.33;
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
    if (moduleId) {
      pad.userData.moduleId = moduleId;
      this.pickables.push(pad);
    }
  }

  _buildStaticPadAndRover() {
    // Authentic, real-proportion SpaceX Starship HLS (Moon) & Starship Block 3 (Mars)!
    this.starshipHolder = new THREE.Group();
    this.starshipHolder.position.set(-12, terrainHeight(-12, 0), 0);
    this._addFoundationPad(this.starshipHolder, "large", true, "starship");

    this.starshipMoonModel = createStarshipModel("moon");
    this.starshipMoonModel.rotation.y = -0.35; // Face glowing panoramic crew windows + elevator directly toward Hero & Starship cameras!
    this._tagPickable(this.starshipMoonModel, "starship");
    this.starshipHolder.add(this.starshipMoonModel);

    this.starshipMarsModel = createStarshipModel("mars");
    this.starshipMarsModel.rotation.y = -0.52; // 3/4 SpaceX hero angle: gleaming stainless hull + black TPS edge + swept forward & aft flaps!
    this.starshipMarsModel.visible = this.worldId === "mars";
    this._tagPickable(this.starshipMarsModel, "starship");
    this.starshipHolder.add(this.starshipMarsModel);

    this.starshipMoonModel.visible = this.worldId !== "mars";

    const beacon = new THREE.PointLight(0x6ddfff, 7, 18);
    beacon.position.set(2.5, 4.5, 4.5);
    this.starshipHolder.add(beacon);
    this.scene.add(this.starshipHolder);

    this.marsGantryHolder = this._spawnModel("mars_pad_gantry", 10.0, -21.5, 2.5, 0.35, this.scene, "starship");
    this.marsGantryHolder.visible = this.worldId === "mars";

    this.rover = this._spawnModel("ltv_rover", 6.2, 2, 16, 0.2, this.scene, "rover");
    const headLight = new THREE.PointLight(0x63eaff, 6, 14);
    headLight.position.set(1.6, 1.3, 0);
    this.rover.add(headLight);
  }

  _addCable(ax, az, bx, bz, color = 0x62e4ff, withPulse = true) {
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
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.52 }),
    );
    this.cablesGroup.add(tube);

    if (withPulse) {
      for (let k = 0; k < 2; k++) {
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
        const orb = new THREE.Mesh(this.sharedGeos.pulseOrb, mat);
        this.fxGroup.add(orb);
        this.cablePulses.push({ mesh: orb, curve, offset: k * 0.5, speed: 0.24 });
      }
    }
  }

  _addLunarlinkArc(drillX, drillZ, active) {
    if (active) {
      // Sleek translucent orbital trajectory arc high over Shackleton PSR + 3 orbiting Lunarlink relay micro-sats
      const arcPts = [];
      for (let i = 0; i <= 36; i++) {
        const a = -0.78 + (i / 36) * 1.56;
        arcPts.push(new THREE.Vector3(drillX + Math.sin(a) * 58, 34 + Math.cos(a) * 16 - 14, drillZ - 14 + Math.sin(a * 0.7) * 20));
      }
      const curve = new THREE.CatmullRomCurve3(arcPts);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
      const arcLine = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ color: 0x38d9ff, transparent: true, opacity: 0.34 }),
      );
      this.fxGroup.add(arcLine);

      for (let s = 0; s < 3; s++) {
        const sat = new THREE.Mesh(
          this.sharedGeos.satDot,
          new THREE.MeshBasicMaterial({ color: 0x7ef0ff }),
        );
        this.fxGroup.add(sat);
        this.lunarlinkSats.push({ mesh: sat, curve, phase: s / 3 });
      }

      // Faint downlink beam from orbital zenith to PSR drill
      const drillY = terrainHeight(drillX, drillZ) + 4.2;
      const apex = curve.getPoint(0.5);
      const beamPts = [apex, new THREE.Vector3(drillX, drillY, drillZ)];
      const beam = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(beamPts),
        new THREE.LineBasicMaterial({ color: 0x4be3ff, transparent: true, opacity: 0.28 }),
      );
      this.fxGroup.add(beam);
    } else {
      // Red/amber comms-loss warning ring over PSR ice drill
      const halo = new THREE.Mesh(
        this.sharedGeos.warnRing,
        new THREE.MeshBasicMaterial({ color: 0xffb302, transparent: true, opacity: 0.75 }),
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(drillX, terrainHeight(drillX, drillZ) + 0.55, drillZ);
      this.fxGroup.add(halo);
      this.warningHalos.push(halo);
    }
  }

  _addBoiloffPlume(x, z) {
    const baseY = terrainHeight(x, z) + 4.6;
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff7b54, transparent: true, opacity: 0.42 });
      const puff = new THREE.Mesh(this.sharedGeos.vaporPuff, mat);
      this.fxGroup.add(puff);
      this.boiloffPlumes.push({ mesh: puff, x, baseY, z, phase: i / 8 });
    }
  }

  updateBase(cfg, result) {
    this._pendingConfig = cfg;
    this._pendingResult = result;
    // Populate deterministic module anchors immediately so callouts never stack at (0,0) while GLBs stream
    this.moduleAnchors.clear();
    this.moduleAnchors.set("starship", new THREE.Vector3(-12, terrainHeight(-12, 0) + 12.2, 0));
    this.moduleAnchors.set("habitat", new THREE.Vector3(0, terrainHeight(0, -23.5) + 6.4, -23.5));
    if (cfg.fspCount > 0) this.moduleAnchors.set("fsp", new THREE.Vector3(0, terrainHeight(0, 1) + 7.2, 1));
    else if (cfg.solarM2 > 0) this.moduleAnchors.set("fsp", new THREE.Vector3(22, terrainHeight(22, -16) + 11.2, -16));
    this.moduleAnchors.set("radiators", new THREE.Vector3(10.5, terrainHeight(11, 7.5) + 8.6, 7.5));
    if (cfg.isruOn && cfg.isruPowerKw > 0) {
      this.moduleAnchors.set("isru", new THREE.Vector3(21.5, terrainHeight(15, -2) + 5.6, -1.0));
    }
    if (!this.glbs.size) return;

    this._disposeGroup(this.dynamicGroup);
    this._disposeGroup(this.cablesGroup);
    this._disposeGroup(this.fxGroup);
    this.solarPivots = [];
    this.cablePulses = [];
    this.boiloffPlumes = [];
    this.lunarlinkSats = [];
    this.warningHalos = [];
    this.moduleAnchors.clear();

    // Reset dynamic pickables while keeping static Starship & Rover pickables
    this.pickables = [];
    if (this.starshipHolder) this._tagPickable(this.starshipHolder, "starship");
    if (this.marsGantryHolder) this._tagPickable(this.marsGantryHolder, "starship");
    if (this.rover) this._tagPickable(this.rover, "rover");

    const cableColor = cfg.world === "mars" ? 0xb8865c : 0x94a3b8;
    this.moduleAnchors.set("starship", new THREE.Vector3(-12, terrainHeight(-12, 0) + 16.8, 0));
    if (this.rover) {
      this.moduleAnchors.set("rover", new THREE.Vector3(this.rover.position.x, this.rover.position.y + 3.4, this.rover.position.z));
    }

    // 1. Shielded Habitat (0, -23.5)
    const hab = this._spawnModel("habitat_dome", 9.0, 0, -23.5, -0.75, this.dynamicGroup, "habitat");
    this._addFoundationPad(hab, "med", false, "habitat");
    const habLight = new THREE.PointLight(0xffc988, 8, 18);
    habLight.position.set(0, 3, 3);
    hab.add(habLight);
    this._addCable(-12, 0, 0, -23.5, cableColor);
    this.moduleAnchors.set("habitat", new THREE.Vector3(0, terrainHeight(0, -23.5) + 6.4, -23.5));

    // 2. Hydroponics / Science Biodome (10, -10)
    if (cfg.eclss === "hydroponics" || cfg.crew >= 4) {
      const lab = this._spawnModel("hydroponics_dome", 8.5, 10, -10, -0.4, this.dynamicGroup, "habitat");
      this._addFoundationPad(lab, "med", false, "habitat");
      if (cfg.eclss === "hydroponics") {
        const glass = new THREE.Mesh(
          this.sharedGeos.hydroGlass,
          new THREE.MeshStandardMaterial({
            color: 0x50d6b8,
            emissive: 0x1a7f6c,
            emissiveIntensity: 0.42,
            transparent: true,
            opacity: 0.34,
            roughness: 0.15,
          }),
        );
        glass.position.y = 1.1;
        glass.scale.set(1.0, 0.72, 0.92);
        lab.add(glass);
      }
      this._addCable(0, -23.5, 10, -10, cableColor);
    }

    // 3. FSP Nuclear Reactors
    const fspSlots = [
      [0, 1],
      [-24, -10],
      [-12, -16],
      [-33, 12],
    ];
    const visualFsp = Math.min(4, cfg.fspCount);
    for (let i = 0; i < visualFsp; i++) {
      const [rx, rz] = fspSlots[i];
      const fsp = this._spawnModel("kilopower_krusty", 7.8, rx, rz, i * 0.8, this.dynamicGroup, "fsp");
      this._addFoundationPad(fsp, "small", false, "fsp");
      const glow = new THREE.PointLight(0xff8e3c, 9, 16);
      glow.position.set(0, 3.6, 0);
      fsp.add(glow);
      this._addCable(rx, rz, 0, -23.5, 0xb8865c);
    }
    if (visualFsp > 0) {
      this.moduleAnchors.set("fsp", new THREE.Vector3(0, terrainHeight(0, 1) + 7.2, 1));
    }

    // 4. Deployable Thermal Radiators (authentic ISS / NASA silver-white composite heat-rejection louver panels, NOT neon-orange billboards!)
    const radSlots = [
      [11, 7.5],
      [-37, -6],
    ];
    const visualRads = cfg.fspCount > 0 || cfg.isruOn ? Math.min(2, Math.max(1, Math.ceil(result.metrics.peakHeatKw / 180))) : 1;
    const heatNorm = Math.min(1, result.metrics.peakHeatKw / 320);
    const [radTargetX, radTargetZ] = visualFsp > 0 ? fspSlots[0] : [0, -23.5];
    for (let i = 0; i < visualRads; i++) {
      const [rx, rz] = radSlots[i];
      const rad = this._spawnModel("radiator_base", 8.2, rx, rz, 0.25, this.dynamicGroup, "radiators");
      this._addFoundationPad(rad, "small", false, "radiators");
      // Authentic NASA white-silver high-emissivity coating with subtle warm infrared shimmer when heavily loaded
      const finMat = new THREE.MeshStandardMaterial({
        color: 0xd8dfe8,
        emissive: 0x8f3f22,
        emissiveIntensity: 0.04 + heatNorm * 0.14,
        roughness: 0.36,
        metalness: 0.55,
      });
      for (const side of [-1, 1]) {
        const frame = new THREE.Mesh(this.sharedGeos.radFrame, this._getStyledMaterial("Steel_Dark"));
        frame.position.set(side * 2.4, 4.1, 0);
        frame.castShadow = true;
        frame.userData.moduleId = "radiators";
        this.pickables.push(frame);
        rad.add(frame);
        const core = new THREE.Mesh(this.sharedGeos.radCore, finMat);
        core.position.set(side * 2.4, 4.1, 0);
        core.userData.moduleId = "radiators";
        this.pickables.push(core);
        rad.add(core);
      }
      this._addCable(rx, rz, radTargetX, radTargetZ, 0x94a3b8);
    }
    this.moduleAnchors.set("radiators", new THREE.Vector3(10.5, terrainHeight(11, 7.5) + 8.6, 7.5));

    // 5. Solar Arrays (distinct clickable "solar" module!)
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
        const sol = this._spawnModel("solar_base", 8.4, sx, sz, 0, this.dynamicGroup, "solar");
        this._addFoundationPad(sol, "small", false, "solar");
        const mast = new THREE.Mesh(this.sharedGeos.solarMast, this._getStyledMaterial("Steel_Hull"));
        mast.position.y = 3.0;
        mast.userData.moduleId = "solar";
        this.pickables.push(mast);
        sol.add(mast);
        const pivot = new THREE.Group();
        pivot.position.y = 5.7;
        pivot.add(new THREE.Mesh(this.sharedGeos.solarBoom, this._getStyledMaterial("MLI_Gold")));
        for (const side of [-1, 1]) {
          const wing = new THREE.Mesh(this.sharedGeos.solarWing, this._getStyledMaterial("Solar_Cell"));
          wing.position.set(side * 2.75, 0, 0);
          wing.castShadow = true;
          wing.userData.moduleId = "solar";
          this.pickables.push(wing);
          pivot.add(wing);
        }
        sol.add(pivot);
        this.solarPivots.push(pivot);
        this._addCable(sx, sz, 0, -23.5, 0xffd166);
      }
      this.moduleAnchors.set("solar", new THREE.Vector3(22, terrainHeight(22, -16) + 11.4, -16));
    }

    // 6. Battery Bank (distinct clickable "battery" module!)
    if (cfg.batteryMwh >= 0.2) {
      const batt = this._spawnModel("megapack_bank", 7.2, -12, 11.5, 0.35, this.dynamicGroup, "battery");
      this._addFoundationPad(batt, "small", false, "battery");
      this._addCable(-12, 11.5, -12, 0, cableColor);
      this.moduleAnchors.set("battery", new THREE.Vector3(-12, terrainHeight(-12, 11.5) + 4.4, 11.5));
    }

    // 7. ISRU Ice Cracker / Excavator in Ice Crater (27, 0) + Chemical / Cryo Fuel Plant (15, -2)
    const siteHasIce = cfg.siteHasLocalIce !== false;
    this.hasLocalIce = siteHasIce;
    this._recolorTerrain(cfg.world, siteHasIce);

    if (cfg.isruOn && cfg.isruPowerKw > 0) {
      const moonTooDeep = cfg.world === "moon" && Number(cfg.moonIceDepthM ?? 0.5) > 2.5;
      const iceBlocked = !siteHasIce || moonTooDeep;

      const drill = this._spawnModel("ice_drill_gantry", 8.0, 27, 0, -0.5, this.dynamicGroup, "drill");
      this._addFoundationPad(drill, "med", false, "drill");
      const chem = this._spawnModel("electrolyzer_soxe", 8.3, 15, -2, 0.2, this.dynamicGroup, "isru");
      this._addFoundationPad(chem, "med", false, "isru");
      const zboColor = iceBlocked || !cfg.zboCryo ? 0xff3838 : 0x2dccff;
      const chemGlow = new THREE.PointLight(zboColor, !iceBlocked && cfg.zboCryo ? 9 : 7, 16);
      chemGlow.position.set(0, 3.2, 2.2);
      chem.add(chemGlow);
      const zboOrb = new THREE.Mesh(
        this.sharedGeos.zboBeacon,
        new THREE.MeshBasicMaterial({ color: zboColor }),
      );
      zboOrb.position.set(0, 4.9, 0);
      chem.add(zboOrb);
      this._addCable(27, 0, 15, -2, zboColor, !iceBlocked);
      this._addCable(15, -2, -12, 0, zboColor, !iceBlocked);
      this.moduleAnchors.set("drill", new THREE.Vector3(27, terrainHeight(27, 0) + 5.8, 0));
      this.moduleAnchors.set("isru", new THREE.Vector3(15, terrainHeight(15, -2) + 6.0, -2));

      // Diegetic boil-off vapor plume when Active ZBO is OFF (and fuel is actually being made)!
      if (!cfg.zboCryo && !iceBlocked) {
        this._addBoiloffPlume(15, -2);
      }

      // Blocked-ice warning halo (Moon Diviner >2.5m OR Mars dry equatorial sites with no shallow ice)
      if (iceBlocked) {
        const halo = new THREE.Mesh(
          this.sharedGeos.warnRing,
          new THREE.MeshBasicMaterial({ color: 0xff3838, transparent: true, opacity: 0.85 }),
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.set(27, terrainHeight(27, 0) + 0.6, 0);
        this.fxGroup.add(halo);
        this.warningHalos.push(halo);
      } else if (cfg.world === "moon") {
        this._addLunarlinkArc(27, 0, Boolean(cfg.lunarlinkRelay ?? true));
      }
    }

    // 8. Sintered Regolith Pad / Dust Mitigation Plant (-4, 10.5)
    if (cfg.dustShield) {
      const sinter = this._spawnModel("mre_sinter_plant", 8.4, -4, 10.5, 0.25, this.dynamicGroup, "sinter");
      this._addFoundationPad(sinter, "small", false, "sinter");
      this._addCable(-4, 10.5, -12, 0, 0xffb797, false);
      this.moduleAnchors.set("sinter", new THREE.Vector3(-4, terrainHeight(-4, 10.5) + 4.8, 10.5));
    }

    this.renderer.shadowMap.needsUpdate = true;
  }

  _recolorTerrain(worldId, hasLocalIce = true) {
    const isMars = worldId === "mars";
    const key = `${worldId}:${hasLocalIce ? 1 : 0}`;
    if (this._coloredKey === key) return;
    this._coloredKey = key;
    this.terrainMat.map = isMars ? this.marsRegolithMap : this.moonRegolithMap;
    this.cliffMat.map = isMars ? this.marsRegolithMap : this.moonRegolithMap;
    this.terrainMat.needsUpdate = true;
    this.cliffMat.needsUpdate = true;
    const colAttr = this.terrainGeo.attributes.color;
    for (let i = 0; i < colAttr.count; i++) {
      const ice = hasLocalIce ? this._terrainBaseIce[i] : 0.0;
      if (isMars) {
        colAttr.setXYZ(
          i,
          0.84 * (1 - ice * 0.28) + ice * 0.45,
          0.45 * (1 - ice * 0.15) + ice * 0.52,
          0.27 * (1 - ice * 0.1) + ice * 0.62,
        );
      } else {
        // Authentic Apollo silver-slate lunar regolith with icy blue-white PSR crater glint when cold-trap ice is present
        colAttr.setXYZ(
          i,
          0.70 * (1 - ice * 0.50) + ice * 0.28,
          0.72 * (1 - ice * 0.20) + ice * 0.54,
          0.75 * (1 - ice * 0.05) + ice * 0.84,
        );
      }
    }
    colAttr.needsUpdate = true;
  }

  setEnvironment(worldId, inEvent, sunlit, hasLocalIce = this.hasLocalIce) {
    this.worldId = worldId;
    this.hasLocalIce = Boolean(hasLocalIce);
    const isMars = worldId === "mars";
    this.stormLevel = isMars && inEvent ? 1.0 : 0.0;
    const isMarsNight = isMars && !sunlit;
    this.eclipseDark = !isMars && (inEvent || !sunlit);

    this.lunarSkyGroup.visible = !isMars;
    this.marsSkyDome.visible = isMars;
    if (this.marsGantryHolder) this.marsGantryHolder.visible = isMars;
    if (this.starshipMoonModel) this.starshipMoonModel.visible = !isMars;
    if (this.starshipMarsModel) this.starshipMarsModel.visible = isMars;

    this.marsSkyMat.uniforms.uStorm.value = this.stormLevel;
    this.marsSkyMat.uniforms.uNight.value = isMarsNight ? 1.0 : 0.0;

    this._recolorTerrain(worldId, this.hasLocalIce);

    if (isMars) {
      this.terrainMat.color.setHex(this.stormLevel > 0.5 ? 0xc97b52 : 0xe39f78);
      this.cliffMat.color.setHex(0x8c4c34);
      this.sun.position.set(66, 30, 44);
      this.sun.color.setHex(this.stormLevel > 0.5 ? 0xc96a35 : 0xffd5ad);
      this.sun.intensity = isMarsNight ? 0.10 : this.stormLevel > 0.5 ? 0.55 : 2.35;
      this.fill.color.setHex(isMarsNight ? 0x45608a : 0xe0966b);
      this.fill.intensity = isMarsNight ? 0.18 : this.stormLevel > 0.5 ? 0.30 : 0.38;
      this.hemi.color.setHex(isMarsNight ? 0x2a354d : this.stormLevel > 0.5 ? 0xb5592b : 0xdf9467);
      this.hemi.groundColor.setHex(isMarsNight ? 0x0b0a0e : 0x3a1c11);
      this.hemi.intensity = isMarsNight ? 0.22 : this.stormLevel > 0.5 ? 0.68 : 0.52;
      this.scene.environmentIntensity = isMarsNight ? 0.12 : 0.36;
      this.marsFog.color.setHex(isMarsNight ? 0x161218 : this.stormLevel > 0.5 ? 0xa34c24 : 0x9e5836);
      this.marsFog.density = isMarsNight ? 0.0045 : this.stormLevel > 0.5 ? 0.0155 : 0.0026;
      this.scene.fog = this.marsFog;
      this.scene.background.setHex(isMarsNight ? 0x0c0b10 : this.stormLevel > 0.5 ? 0x6e3116 : 0x572a1c);
    } else {
      // Stark low-angle Shackleton South Pole raking sun + cool Apollo silver-charcoal regolith
      this.terrainMat.color.setHex(0xbcc4d4);
      this.cliffMat.color.setHex(0x747c8a);
      this.sun.position.set(84, 15, 42);
      this.sun.color.setHex(0xf7faff);
      this.sun.intensity = this.eclipseDark ? 0.08 : 3.45;
      this.fill.color.setHex(0x749fd8);
      this.fill.intensity = this.eclipseDark ? 0.10 : 0.11;
      this.hemi.color.setHex(0x6e8cb8);
      this.hemi.groundColor.setHex(0x060a10);
      this.hemi.intensity = this.eclipseDark ? 0.12 : 0.10;
      this.scene.environmentIntensity = this.eclipseDark ? 0.08 : 0.14;
      this.scene.fog = null;
      this.scene.background.setHex(0x02050b);
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  focusCamera(presetId = "hero") {
    const isPortrait = this.container.clientWidth / Math.max(1, this.container.clientHeight) < 0.85;
    const key = presetId === "hero" && isPortrait ? "heroMobile" : presetId;
    const preset = CAMERA_PRESETS[key] || CAMERA_PRESETS.hero;
    this.activeCamPreset = presetId;
    this.camAnim = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...preset.pos),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...preset.target),
      t: 0,
      duration: 0.65,
    };
    return presetId;
  }

  toggleCameraView() {
    const next = this.activeCamPreset === "top" ? "hero" : "top";
    this.focusCamera(next);
    return next === "top";
  }

  setActive(isActive) {
    this.active = Boolean(isActive);
    if (this.active) {
      this._onResize();
      this._startLoop();
    } else {
      this._stopLoop();
    }
  }

  setSidebarOffset(px) {
    this.sidebarOffsetPx = px;
    this._onResize();
  }

  _isObjectVisible(obj) {
    let cur = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  _bindPointerPick() {
    const el = this.renderer.domElement;
    this._onPointerDownBound = (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    this._onPointerMoveBound = (e) => {
      if (!this.active || !this.pickables.length || e.buttons) return;
      const now = performance.now();
      if (now - this._lastHoverPickMs < 60) return;
      this._lastHoverPickMs = now;
      const rect = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickables, false);
      el.style.cursor = hits.some((h) => h.object.userData?.moduleId && this._isObjectVisible(h.object)) ? "pointer" : "grab";
    };
    this._onPointerUpBound = (e) => {
      if (!this.pointerDownPos) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      this.pointerDownPos = null;
      if (dist > 6) return; // User orbited/dragged, not clicked

      const rect = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickables, false);
      const hitMod = hits.find((h) => h.object.userData?.moduleId && this._isObjectVisible(h.object))?.object.userData.moduleId || null;
      if (hitMod) {
        this.selectedModuleId = hitMod;
        this.focusCamera(hitMod);
        this.onSelectModule?.(hitMod);
      }
    };
    el.addEventListener("pointerdown", this._onPointerDownBound);
    el.addEventListener("pointermove", this._onPointerMoveBound);
    el.addEventListener("pointerup", this._onPointerUpBound);
  }

  _projectAnchors() {
    if (!this.onAnchorsUpdate || !this.moduleAnchors.size) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const out = {};
    for (const [id, worldPos] of this.moduleAnchors.entries()) {
      this._tmpVec.copy(worldPos).project(this.camera);
      const inFront = this._tmpVec.z >= -1 && this._tmpVec.z <= 1;
      const x = (this._tmpVec.x * 0.5 + 0.5) * w;
      const y = (-this._tmpVec.y * 0.5 + 0.5) * h;
      const onScreen = inFront && x > 24 && x < w - 24 && y > 56 && y < h - 68;
      out[id] = { x, y, visible: onScreen };
    }
    this.onAnchorsUpdate(out);
  }

  _onResize() {
    const w = this.container.clientWidth, h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.fov = aspect < 0.85 ? 52 : 44;
    this.camera.aspect = aspect;
    if (w > 860 && this.sidebarOffsetPx > 0) {
      this.camera.setViewOffset(w, h, -this.sidebarOffsetPx, 0, w, h);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _startLoop() {
    if (this._disposed || !this.active || this._rafId !== null) return;
    this.threeClock.getDelta();
    this._rafId = requestAnimationFrame(this._tickBound);
  }

  _stopLoop() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _animate() {
    this._rafId = null;
    if (this._disposed || !this.active) return;
    this._rafId = requestAnimationFrame(this._tickBound);
    const dt = Math.min(this.threeClock.getDelta(), 0.1);
    this.elapsed += dt;

    // Smooth cubic ease-out camera transition
    if (this.camAnim) {
      this.camAnim.t += dt / this.camAnim.duration;
      const u = Math.min(1, this.camAnim.t);
      const ease = 1 - Math.pow(1 - u, 3);
      this.camera.position.lerpVectors(this.camAnim.startPos, this.camAnim.endPos, ease);
      this.controls.target.lerpVectors(this.camAnim.startTarget, this.camAnim.endTarget, ease);
      if (u >= 1) this.camAnim = null;
    }

    // Patrol LTV rover
    if (this.rover) {
      const t = (Math.sin(this.elapsed * 0.22) + 1) * 0.5;
      const rx = 2 + t * 19;
      const rz = 16.5 + Math.sin(t * Math.PI) * 2.2;
      const tNext = (Math.sin((this.elapsed + 0.05) * 0.22) + 1) * 0.5;
      const nextX = 2 + tNext * 19;
      const nextZ = 16.5 + Math.sin(tNext * Math.PI) * 2.2;
      this.rover.position.set(rx, terrainHeight(rx, rz) + 0.05, rz);
      this.rover.rotation.y = Math.atan2(-(nextZ - rz), nextX - rx);
      this.moduleAnchors.set("rover", new THREE.Vector3(rx, terrainHeight(rx, rz) + 3.4, rz));
    }

    for (const p of this.solarPivots) {
      p.rotation.y = Math.sin(this.elapsed * 0.18) * 0.35;
    }

    // Animate diegetic cable energy pulses (slow down during eclipse/storm)
    const flowMul = this.eclipseDark ? 0.25 : this.stormLevel > 0.5 ? 0.45 : 1.0;
    for (const cp of this.cablePulses) {
      const u = (this.elapsed * cp.speed * flowMul + cp.offset) % 1;
      cp.curve.getPointAt(u, cp.mesh.position);
      cp.mesh.material.opacity = 0.35 + 0.65 * flowMul;
    }

    // Animate boil-off cryo vapor puffs rising when ZBO OFF
    for (const bp of this.boiloffPlumes) {
      const u = (this.elapsed * 0.35 + bp.phase) % 1;
      bp.mesh.position.set(
        bp.x + Math.sin(this.elapsed * 1.4 + bp.phase * 6) * (0.4 + u * 1.2),
        bp.baseY + u * 7.5,
        bp.z + Math.cos(this.elapsed * 1.1 + bp.phase * 6) * (0.4 + u * 1.2),
      );
      bp.mesh.scale.setScalar(0.6 + u * 2.0);
      bp.mesh.material.opacity = (1 - u) * 0.46;
    }

    // Animate Lunarlink relay satellites gliding overhead
    for (const sat of this.lunarlinkSats) {
      const u = (this.elapsed * 0.065 + sat.phase) % 1;
      sat.curve.getPointAt(u, sat.mesh.position);
      sat.mesh.rotation.y = this.elapsed * 1.2;
    }

    // Pulse warning halos (Diviner >2.5m or Lunarlink OFF)
    for (const halo of this.warningHalos) {
      const pulse = 0.85 + 0.22 * Math.sin(this.elapsed * 3.8);
      halo.scale.setScalar(pulse);
      halo.material.opacity = 0.45 + 0.4 * Math.abs(Math.sin(this.elapsed * 3.8));
    }

    // Throttle shadow map redraws (every 4th frame) to cut laptop GPU shadow-pass load by 75%
    if (++this._shadowTick % 4 === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._projectAnchors();
  }

  dispose() {
    this._disposed = true;
    this._stopLoop();
    window.removeEventListener("resize", this._onResizeBound);
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this._onPointerDownBound);
    el.removeEventListener("pointermove", this._onPointerMoveBound);
    el.removeEventListener("pointerup", this._onPointerUpBound);
    el.removeEventListener("webglcontextlost", this._onContextLostBound);
    el.removeEventListener("webglcontextrestored", this._onContextRestoredBound);
    this._disposeGroup(this.dynamicGroup);
    this._disposeGroup(this.cablesGroup);
    this._disposeGroup(this.fxGroup);
    for (const g of Object.values(this.sharedGeos)) g.dispose();
    for (const m of this.matCache.values()) m.dispose();
    for (const g of this.glbGeos) g.dispose();
    this.terrainGeo?.dispose();
    this.terrainMat?.dispose();
    this.cliffMat?.dispose();
    this.moonRegolithMap?.dispose();
    this.marsRegolithMap?.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
