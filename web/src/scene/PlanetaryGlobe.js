import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const GLOBE_R = 10.0;
const DEG2RAD = Math.PI / 180;

/**
 * Exact lat/lon -> 3D sphere point matching Three.js SphereGeometry UV mapping
 * for equirectangular NASA textures centered at 0°E ([-180°..+180°], [+90°..-90°]).
 */
export function latLonToVec3(latDeg, lonDeg, radius = GLOBE_R) {
  const phi = ((lonDeg + 180.0) / 360.0) * Math.PI * 2.0;
  const theta = ((90.0 - latDeg) / 180.0) * Math.PI;
  return new THREE.Vector3(
    -radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.cos(theta),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

const ATMOSPHERE_VERT = `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ATMOSPHERE_FRAG = `
  uniform vec3 uColor;
  uniform vec3 uSunDir;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(clamp(1.0 - max(dot(vNormal, viewDir), 0.0), 0.0, 1.0), 3.1);
    float sunFacing = smoothstep(-0.35, 0.75, dot(normalize(vWorldPos), normalize(uSunDir)));
    float alpha = fresnel * uIntensity * (0.28 + 0.72 * sunFacing);
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export class PlanetaryGlobe {
  constructor(container, { onSelectSite, onDoubleClickSite, onCancelDive, onBeaconsProject } = {}) {
    this.container = container;
    this.onSelectSite = onSelectSite;
    this.onDoubleClickSite = onDoubleClickSite;
    this.onCancelDive = onCancelDive;
    this.onBeaconsProject = onBeaconsProject;

    this.worldId = "moon";
    this.layerId = "optical";
    this.selectedSiteId = null;
    this.lunarlinkVisible = true;
    this.dustStormActive = false;
    this.autoRotate = false;
    this.active = true;
    this.sidebarOffsetPx = 148;

    this.textures = new Map();
    this.loader = new THREE.TextureLoader();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(this.renderer.domElement);

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03060c);

    this.camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      500,
    );
    this.camera.position.set(10.5, -24.0, 14.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 14.5;
    this.controls.maxDistance = 52.0;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.85;

    // Camera transition state
    this._camAnim = null;
    this._diveCallback = null;

    // Lighting — crisp solar beam + soft space bounce so craters & shadow side stay legible
    this.sunLight = new THREE.DirectionalLight(0xfffaf0, 3.05);
    this.sunLight.position.set(42, -14, 34);
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0x6da6e8, 0.42);
    this.fillLight.position.set(-34, 18, -28);
    this.scene.add(this.fillLight);

    this.hemiLight = new THREE.HemisphereLight(0x8bb8e8, 0x1b2436, 0.28);
    this.scene.add(this.hemiLight);

    // Starfield
    this._buildStarfield();

    // Planet mesh
    const sphereGeo = new THREE.SphereGeometry(GLOBE_R, 128, 96);
    this.planetMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.02,
      bumpScale: 0.16,
      displacementScale: 0.18,
    });
    this.planetMesh = new THREE.Mesh(sphereGeo, this.planetMat);
    this.scene.add(this.planetMesh);

    // Atmosphere Fresnel shell (Mars amber-cyan glow, subtle cool rim on Moon)
    this.atmoMat = new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_VERT,
      fragmentShader: ATMOSPHERE_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(0x9ec5ff) },
        uSunDir: { value: this.sunLight.position.clone().normalize() },
        uIntensity: { value: 0.24 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    this.atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_R * 1.018, 64, 48), this.atmoMat);
    this.scene.add(this.atmoMesh);

    // Mars outer halo & global dust storm envelope
    this.outerHaloMat = new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_VERT,
      fragmentShader: ATMOSPHERE_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(0xf97316) },
        uSunDir: { value: this.sunLight.position.clone().normalize() },
        uIntensity: { value: 0.72 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
    this.outerHaloMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_R * 1.065, 64, 48), this.outerHaloMat);
    this.outerHaloMesh.visible = false;
    this.scene.add(this.outerHaloMesh);

    this.dustMat = new THREE.MeshStandardMaterial({
      color: 0xd97a46,
      transparent: true,
      opacity: 0.0,
      roughness: 1.0,
      depthWrite: false,
    });
    this.dustMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_R * 1.028, 64, 48), this.dustMat);
    this.dustMesh.visible = false;
    this.scene.add(this.dustMesh);

    // Subtle polar / latitude scientific overlays
    this.overlayGroup = new THREE.Group();
    this.scene.add(this.overlayGroup);

    // Distant 3D Blue Earth along 0°E vector (+X) for Lunar orientation
    this._buildDistantEarth();

    // Animated SpaceX Lunarlink 3D polar orbital constellation
    this.lunarlinkGroup = new THREE.Group();
    this.lunarlinkSats = [];
    this._buildLunarlinkConstellation();
    this.scene.add(this.lunarlinkGroup);

    // Site Beacons group
    this.beaconsGroup = new THREE.Group();
    this.scene.add(this.beaconsGroup);
    this.beaconRecords = []; // { site, worldPos, tipPos, normal, status, group, pulseRing, orbMat }
    this.pickables = [];

    // Raycasting for click / double-click on 3D beacons
    this.raycaster = new THREE.Raycaster();
    this._downPt = null;
    this._lastClickSite = null;
    this._lastClickTime = 0;

    this._onPointerDown = (e) => {
      if (e.isPrimary === false) return;
      this._downPt = { x: e.clientX, y: e.clientY };
      this._camAnim = null;
      if (this._diveCallback) {
        this._diveCallback = null;
        this.onCancelDive?.();
      }
      this.controls.enabled = true;
    };
    this._onPointerUp = (e) => {
      if (e.isPrimary === false || !this._downPt) return;
      const moved = Math.hypot(e.clientX - this._downPt.x, e.clientY - this._downPt.y);
      this._downPt = null;
      if (moved > 11) return;
      const hit = this._pickBeacon(e);
      if (hit) {
        const now = performance.now();
        if (this._lastClickSite === hit && now - this._lastClickTime < 650) {
          this._lastClickSite = null;
          if (this.onDoubleClickSite) this.onDoubleClickSite(hit);
        } else {
          this._lastClickSite = hit;
          this._lastClickTime = now;
          if (this.onSelectSite) this.onSelectSite(hit);
        }
      }
    };
    this.renderer.domElement.addEventListener("pointerdown", this._onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this._onPointerUp);

    this._onContextLost = (e) => {
      e.preventDefault();
      this.setActive(false);
    };
    this._onContextRestored = () => {
      this.setActive(true);
    };
    this.renderer.domElement.addEventListener("webglcontextlost", this._onContextLost, false);
    this.renderer.domElement.addEventListener("webglcontextrestored", this._onContextRestored, false);

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);

    this._clock = new THREE.Clock();
    this._elapsed = 0;
    this._tmpVec = new THREE.Vector3();
    this._raf = null;
    this._startLoop();
  }

  _loadTex(relPath, srgb = true) {
    const cleanRel = relPath.replace(/^\/+/, "");
    const fullUrl = `${import.meta.env.BASE_URL}${cleanRel}`;
    if (this.textures.has(fullUrl)) return this.textures.get(fullUrl);
    const tex = this.loader.load(
      fullUrl,
      undefined,
      undefined,
      (err) => console.error(`Failed to load planetary texture: ${fullUrl}`, err),
    );
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this.textures.set(fullUrl, tex);
    return tex;
  }

  _buildStarfield() {
    const count = 2400;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xdbeafe),
      new THREE.Color(0xfef3c7),
      new THREE.Color(0x93c5fd),
    ];
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      const r = 135 + rand() * 85;
      const u = rand() * 2 - 1;
      const phi = rand() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(phi);
      pos[i * 3 + 1] = r * u;
      pos[i * 3 + 2] = r * s * Math.sin(phi);
      const c = palette[Math.floor(rand() * palette.length)];
      const b = 0.45 + rand() * 0.55;
      col[i * 3] = c.r * b;
      col[i * 3 + 1] = c.g * b;
      col[i * 3 + 2] = c.b * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.72,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      sizeAttenuation: true,
    });
    this.stars = new THREE.Points(geo, mat);
    this.scene.add(this.stars);
  }

  _buildDistantEarth() {
    this.earthGroup = new THREE.Group();
    // Place distant Earth along +X (0°E sub-Earth meridian!) tilted slightly above horizon
    this.earthGroup.position.set(78, 18, -22);

    const earthMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.55,
      roughness: 0.55,
    });
    const earthSphere = new THREE.Mesh(new THREE.SphereGeometry(2.3, 32, 24), earthMat);
    this.earthGroup.add(earthSphere);

    // Cloud band hint
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.35,
      wireframe: false,
    });
    const glow = new THREE.Mesh(new THREE.SphereGeometry(2.75, 24, 18), new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.earthGroup.add(glow);
    this.earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(2.34, 24, 18), cloudMat));
    this.scene.add(this.earthGroup);
  }

  _buildLunarlinkConstellation() {
    const orbitRadius = GLOBE_R * 1.185;
    const planeAngles = [0, Math.PI / 3, (2 * Math.PI) / 3];
    const ringMat = new THREE.LineBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.22,
    });
    const satGeo = new THREE.SphereGeometry(0.08, 8, 8);
    const satMat = new THREE.MeshBasicMaterial({ color: 0xf4f4f5 });

    for (let p = 0; p < planeAngles.length; p++) {
      const planeGroup = new THREE.Group();
      planeGroup.rotation.y = planeAngles[p];
      planeGroup.rotation.z = 0.08 * (p - 1);

      const ringPts = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(a) * orbitRadius, Math.sin(a) * orbitRadius, 0));
      }
      const ringLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts), ringMat);
      planeGroup.add(ringLine);

      const satsPerPlane = 18;
      for (let s = 0; s < satsPerPlane; s++) {
        const mesh = new THREE.Mesh(satGeo, satMat);
        const phase = (s / satsPerPlane) * Math.PI * 2 + p * 0.45;
        planeGroup.add(mesh);
        this.lunarlinkSats.push({ mesh, phase, speed: 0.14 + p * 0.015, r: orbitRadius });
      }
      this.lunarlinkGroup.add(planeGroup);
    }
  }

  _rebuildScientificOverlays() {
    while (this.overlayGroup.children.length) {
      const c = this.overlayGroup.children[0];
      c.geometry?.dispose?.();
      c.material?.dispose?.();
      this.overlayGroup.remove(c);
    }

    if (this.worldId === "moon") {
      // Crisp 85°S and 80°S South Pole reference circles on the 3D Moon!
      for (const lat of [-85, -80]) {
        const pts = [];
        for (let lon = -180; lon <= 180; lon += 4) {
          pts.push(latLonToVec3(lat, lon, GLOBE_R * 1.012));
        }
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: lat === -85 ? 0xe4e4e7 : 0x71717a,
            transparent: true,
            opacity: lat === -85 ? 0.42 : 0.22,
          }),
        );
        this.overlayGroup.add(line);
      }
    } else {
      // Mars: Subtle precision 30°N Shallow Water-Ice Boundary Ring + faint Equator ring!
      const icePts = [];
      const eqPts = [];
      for (let lon = -180; lon <= 180; lon += 3) {
        icePts.push(latLonToVec3(30, lon, GLOBE_R * 1.008));
        eqPts.push(latLonToVec3(0, lon, GLOBE_R * 1.006));
      }
      this.overlayGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(icePts),
          new THREE.LineBasicMaterial({ color: 0xe4e4e7, transparent: true, opacity: 0.65 }),
        ),
      );
      this.overlayGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(eqPts),
          new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2 }),
        ),
      );
    }
  }

  setWorld(worldId, layerId = "optical") {
    this._diveCallback = null;
    this.controls.enabled = true;
    this.worldId = worldId === "mars" ? "mars" : "moon";
    this.layerId = layerId;
    const isMoon = this.worldId === "moon";

    this.earthGroup.visible = isMoon;
    this.lunarlinkGroup.visible = isMoon && this.lunarlinkVisible;
    this.outerHaloMesh.visible = !isMoon;
    this.dustMesh.visible = !isMoon && this.dustStormActive;

    if (isMoon) {
      this.sunLight.position.set(38, -16, 30);
      this.sunLight.intensity = 3.1;
      this.fillLight.color.setHex(0x6da6e8);
      this.fillLight.intensity = 0.45;
      this.atmoMat.uniforms.uColor.value.setHex(0x94a3b8);
      this.atmoMat.uniforms.uIntensity.value = 0.18;
      this.planetMat.displacementScale = 0.18;
      this.planetMat.bumpScale = 0.14;
      this.planetMat.roughness = 0.94;
    } else {
      // Light Mars cleanly from the sunlit Arcadia / Phlegra / Elysium hemisphere with rich relief (zero blown highlights!)
      this.sunLight.position.set(-40, 24, -22);
      this.sunLight.intensity = 2.25;
      this.fillLight.color.setHex(0xfdba74);
      this.fillLight.intensity = 0.28;
      this.atmoMat.uniforms.uColor.value.setHex(0xfb923c);
      this.atmoMat.uniforms.uIntensity.value = 0.58;
      this.planetMat.displacementScale = 0.08;
      this.planetMat.bumpScale = 0.16;
      this.planetMat.roughness = 0.92;
    }
    this.atmoMat.uniforms.uSunDir.value.copy(this.sunLight.position).normalize();
    this.outerHaloMat.uniforms.uSunDir.value.copy(this.sunLight.position).normalize();

    this.setLayer(layerId);
    this._rebuildScientificOverlays();
    this.fitWorldOverview({ instant: false });
  }

  setLayer(layerId) {
    this.layerId = layerId;
    const isMoon = this.worldId === "moon";
    this.dustStormActive = !isMoon && layerId === "dust_storm";
    this.dustMesh.visible = this.dustStormActive;

    if (isMoon) {
      const mapUrl =
        layerId === "lola_elevation"
          ? "textures/moon_lola_color.jpg"
          : layerId === "diviner_ice"
            ? "textures/moon_diviner_polar.jpg"
            : "textures/moon_albedo.jpg";
      const bumpTex = this._loadTex("textures/moon_bump.jpg", false);
      this.planetMat.map = this._loadTex(mapUrl, true);
      this.planetMat.bumpMap = bumpTex;
      this.planetMat.displacementMap = bumpTex;
      this.planetMat.displacementScale = 0.18;
      this.planetMat.needsUpdate = true;
    } else {
      const mapUrl =
        layerId === "mola_elevation" ? "textures/mars_mola_color.jpg" : "textures/mars_albedo.jpg";
      const bumpTex = this._loadTex("textures/mars_bump.jpg", false);
      this.planetMat.map = this._loadTex(mapUrl, true);
      // Mars relief texture is shaded relief (not raw DEM), so use bumpMap only without vertex displacement distortion
      this.planetMat.bumpMap = bumpTex;
      this.planetMat.displacementMap = null;
      this.planetMat.displacementScale = 0.0;
      this.planetMat.needsUpdate = true;
    }
  }

  setLunarlinkVisible(visible) {
    this.lunarlinkVisible = Boolean(visible);
    this.lunarlinkGroup.visible = this.worldId === "moon" && this.lunarlinkVisible;
  }

  setSunAngle(deg) {
    const rad = deg * DEG2RAD;
    const y = this.worldId === "moon" ? -8 : 18;
    this.sunLight.position.set(Math.cos(rad) * 46, y, Math.sin(rad) * 46);
    this.atmoMat.uniforms.uSunDir.value.copy(this.sunLight.position).normalize();
    this.outerHaloMat.uniforms.uSunDir.value.copy(this.sunLight.position).normalize();
  }

  setSidebarOffset(px) {
    this.sidebarOffsetPx = px;
    this.resize();
  }

  fitWorldOverview({ instant = false } = {}) {
    const isMobile = (this.container.clientWidth || window.innerWidth) <= 860;
    const dist = isMobile ? 42.0 : 32.5;
    let targetPos;
    if (this.worldId === "moon") {
      // Full dramatic 3D Moon sphere suspended in space with South Pole beacons clearly framed!
      targetPos = latLonToVec3(-62, -22, dist);
    } else {
      // Frame Arcadia Planitia (selected), Phlegra Montes, & Elysium Planitia across the glowing 30°N ice ring!
      targetPos = latLonToVec3(26, 158, dist);
    }
    this._animateCameraTo(targetPos, instant ? 0 : 0.85);
  }

  focusSite(site, { close = false } = {}) {
    if (!site) return;
    const isMobile = (this.container.clientWidth || window.innerWidth) <= 860;
    const dist = close ? 16.5 : isMobile ? 34.0 : 25.5;
    const camLat = site.world === "moon" ? Math.min(-64, site.lat + 16) : site.lat + 6;
    const camLon = site.world === "moon" ? site.lon - 18 : site.lon + 8;
    const targetPos = latLonToVec3(camLat, camLon, dist);
    this._animateCameraTo(targetPos, 0.78);
  }

  diveIntoSite(site, onComplete) {
    if (!site) {
      if (onComplete) onComplete();
      return;
    }
    const targetPos = latLonToVec3(site.lat, site.lon, GLOBE_R * 1.18);
    this._animateCameraTo(targetPos, 0.58, { isDive: true, onComplete });
  }

  _animateCameraTo(endPos, duration = 0.75, { isDive = false, onComplete = null } = {}) {
    if (!isDive && this._diveCallback) {
      this._diveCallback = null;
      this.onCancelDive?.();
    }
    this._diveCallback = isDive ? onComplete : null;
    this.controls.enabled = !isDive;
    if (duration <= 0) {
      this._camAnim = null;
      this.camera.position.copy(endPos);
      this.camera.lookAt(0, 0, 0);
      this.controls.enabled = true;
      this.controls.update();
      if (isDive && onComplete) onComplete();
      return;
    }
    const startDir = this.camera.position.clone().normalize();
    const endDir = endPos.clone().normalize();
    // Safe spherical quaternion arc (immune to antipodal lerp collapse!)
    const dot = startDir.dot(endDir);
    const arcQuat = new THREE.Quaternion();
    if (dot < -0.999) {
      const ortho = Math.abs(startDir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const axis = new THREE.Vector3().crossVectors(startDir, ortho).normalize();
      arcQuat.setFromAxisAngle(axis, Math.PI);
    } else {
      arcQuat.setFromUnitVectors(startDir, endDir);
    }
    this._camAnim = {
      startDir,
      arcQuat,
      startDist: this.camera.position.length(),
      endDist: endPos.length(),
      startTime: performance.now(),
      duration: duration * 1000,
      isDive,
    };
  }

  renderSites(siteEvals, selectedSiteId) {
    this.selectedSiteId = selectedSiteId;

    // Clear old beacons
    while (this.beaconsGroup.children.length) {
      const ch = this.beaconsGroup.children[0];
      ch.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
      this.beaconsGroup.remove(ch);
    }
    this.beaconRecords = [];
    this.pickables = [];

    const upAxis = new THREE.Vector3(0, 1, 0);

    for (const { site, result } of siteEvals) {
      const m = result.metrics;
      const status = !result.survived ? "fail" : !m.isruActive ? "warn" : "ok";
      const isSelected = site.id === selectedSiteId;
      const hex = status === "ok" ? 0x22c55e : status === "warn" ? 0xeab308 : 0xef4444;

      const surfacePos = latLonToVec3(site.lat, site.lon, GLOBE_R * 1.012);
      const normal = surfacePos.clone().normalize();
      const stemLen = isSelected ? 1.55 : 0.92;
      const tipPos = normal.clone().multiplyScalar(GLOBE_R * 1.012 + stemLen);

      const g = new THREE.Group();
      g.position.copy(surfacePos);
      g.quaternion.setFromUnitVectors(upAxis, normal);

      // Surface ring footprint
      const ringGeo = new THREE.RingGeometry(0.16, isSelected ? 0.34 : 0.25, 24);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
      );
      ringMesh.position.y = 0.02;
      g.add(ringMesh);

      // Animated pulse ring for selected site
      let pulseRing = null;
      if (isSelected) {
        const pGeo = new THREE.RingGeometry(0.32, 0.42, 32);
        pGeo.rotateX(-Math.PI / 2);
        pulseRing = new THREE.Mesh(
          pGeo,
          new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }),
        );
        pulseRing.position.y = 0.03;
        g.add(pulseRing);
      }

      // Glowing vertical stem
      const stemGeo = new THREE.CylinderGeometry(0.028, 0.045, stemLen, 10);
      const stemMesh = new THREE.Mesh(
        stemGeo,
        new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: isSelected ? 0.96 : 0.78 }),
      );
      stemMesh.position.y = stemLen / 2;
      g.add(stemMesh);

      // Floating beacon orb at tip + invisible hit sphere for easy clicking
      const orbGeo = new THREE.SphereGeometry(isSelected ? 0.22 : 0.15, 16, 12);
      const orbMat = new THREE.MeshBasicMaterial({ color: isSelected ? 0xffffff : hex });
      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.position.y = stemLen;
      orb.userData.siteId = site.id;
      g.add(orb);

      const haloOrb = new THREE.Mesh(
        new THREE.SphereGeometry(isSelected ? 0.36 : 0.24, 14, 10),
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: isSelected ? 0.42 : 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      haloOrb.position.y = stemLen;
      haloOrb.userData.siteId = site.id;
      g.add(haloOrb);

      const hitSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitSphere.position.y = stemLen * 0.65;
      hitSphere.userData.siteId = site.id;
      g.add(hitSphere);
      this.pickables.push(hitSphere, orb, haloOrb);

      this.beaconsGroup.add(g);
      this.beaconRecords.push({ site, result, status, isSelected, surfacePos, tipPos, normal, pulseRing });
    }
  }

  _pickBeacon(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(mouse, this.camera);
    const planetHits = this.raycaster.intersectObject(this.planetMesh, false);
    const planetDist = planetHits.length ? planetHits[0].distance : Infinity;
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    const camPos = this.camera.position;
    for (const h of hits) {
      const siteId = h.object.userData.siteId;
      if (!siteId) continue;
      // Reject beacons occluded behind the planet sphere or on the far hemisphere!
      if (h.distance > planetDist + 0.25) continue;
      const rec = this.beaconRecords.find((r) => r.site.id === siteId);
      if (rec) {
        const toCam = camPos.clone().sub(rec.surfacePos).normalize();
        if (rec.normal.dot(toCam) <= -0.05) continue;
      }
      return siteId;
    }
    return null;
  }

  setActive(isActive) {
    const next = Boolean(isActive);
    this.active = next;
    if (next) {
      this.resize();
      this._clock.getDelta();
      this._startLoop();
    } else if (this._raf !== null) {
      cancelAnimationFrame(this._raf);
      this._raf = null;
    }
  }

  _startLoop() {
    if (this._raf === null && this.active) {
      this._raf = requestAnimationFrame(() => this._animate());
    }
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    const isMobile = w <= 860;
    if (!isMobile && this.sidebarOffsetPx > 0) {
      // Shift optical center cleanly into the open right space canvas so the 3D planet is never clipped by the left card!
      this.camera.setViewOffset(w, h, -this.sidebarOffsetPx, 0, w, h);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  zoomIn() {
    const dir = this.camera.position.clone().normalize();
    const nextDist = Math.max(this.controls.minDistance, this.camera.position.length() * 0.82);
    this._animateCameraTo(dir.multiplyScalar(nextDist), 0.35);
  }

  zoomOut() {
    const dir = this.camera.position.clone().normalize();
    const nextDist = Math.min(this.controls.maxDistance, this.camera.position.length() * 1.22);
    this._animateCameraTo(dir.multiplyScalar(nextDist), 0.35);
  }

  _projectBeacons() {
    if (!this.onBeaconsProject || !this.beaconRecords.length) return;
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    const camPos = this.camera.position;

    const projected = [];
    for (const rec of this.beaconRecords) {
      const toCam = camPos.clone().sub(rec.surfacePos).normalize();
      const facing = rec.normal.dot(toCam);
      this._tmpVec.copy(rec.tipPos).project(this.camera);
      const x = (this._tmpVec.x * 0.5 + 0.5) * w;
      const y = (-this._tmpVec.y * 0.5 + 0.5) * h;
      const inView = facing > -0.08 && this._tmpVec.z < 1 && x > -80 && x < w + 80 && y > -40 && y < h + 40;
      projected.push({
        siteId: rec.site.id,
        site: rec.site,
        result: rec.result,
        status: rec.status,
        isSelected: rec.isSelected,
        anchorX: x,
        anchorY: y,
        visible: inView,
      });
    }
    this.onBeaconsProject(projected, w, h);
  }

  _animate() {
    this._raf = null;
    if (!this.active) return;
    this._raf = requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.05, this._clock.getDelta());
    this._elapsed += dt;

    // Smooth quaternion-slerp camera orbit / dive-in interpolation
    if (this._camAnim) {
      const t = Math.min(1, (performance.now() - this._camAnim.startTime) / this._camAnim.duration);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const q = new THREE.Quaternion().slerp(this._camAnim.arcQuat, ease);
      const dir = this._camAnim.startDir.clone().applyQuaternion(q).normalize();
      const dist = this._camAnim.startDist + (this._camAnim.endDist - this._camAnim.startDist) * ease;
      this.camera.position.copy(dir.multiplyScalar(dist));
      this.camera.lookAt(0, 0, 0);
      if (t >= 1) {
        const wasDive = this._camAnim.isDive;
        this._camAnim = null;
        this.controls.enabled = true;
        if (wasDive && this._diveCallback) {
          const cb = this._diveCallback;
          this._diveCallback = null;
          cb();
        }
      }
    } else if (this.autoRotate) {
      const angle = dt * 0.08;
      this.camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    }

    // Animate SpaceX Lunarlink satellites in 3D polar orbits
    if (this.lunarlinkGroup.visible) {
      for (const s of this.lunarlinkSats) {
        const a = s.phase + this._elapsed * s.speed;
        s.mesh.position.set(Math.cos(a) * s.r, Math.sin(a) * s.r, 0);
      }
    }

    // Animate Mars global dust storm envelope
    if (this.dustMesh.visible) {
      this.dustMesh.rotation.y += dt * 0.14;
      this.dustMat.opacity = 0.28 + Math.sin(this._elapsed * 1.4) * 0.05;
    }

    // Animate selected beacon pulse ring
    for (const rec of this.beaconRecords) {
      if (rec.pulseRing) {
        const p = (this._elapsed * 1.15) % 1.0;
        const sc = 1.0 + p * 1.85;
        rec.pulseRing.scale.set(sc, sc, sc);
        rec.pulseRing.material.opacity = (1.0 - p) * 0.72;
      }
    }

    if (this.controls.enabled) {
      this.controls.update();
    }
    this.renderer.render(this.scene, this.camera);
    this._projectBeacons();
  }

  dispose() {
    this.setActive(false);
    window.removeEventListener("resize", this._onResize);
    this.renderer.domElement.removeEventListener("pointerdown", this._onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this._onPointerUp);
    this.renderer.domElement.removeEventListener("webglcontextlost", this._onContextLost);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this._onContextRestored);
    for (const tex of this.textures.values()) tex.dispose();
    this.textures.clear();
    this.scene.traverse((obj) => {
      obj.geometry?.dispose?.();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.controls.dispose();
    this.renderer.dispose();
  }
}
