import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RacingAudioEngine } from './audio';
import { ParticlePool } from './particles';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  BiomeId,
  CHECKPOINT_INTERVAL_M,
  CLAMP_MAX,
  CLAMP_MIN,
  EndReason,
  EventPopupMessage,
  GameMode,
  GameScreen,
  getCarSpec,
  HudSnapshot,
  LANES,
  NITRO_DURATION,
  ROAD_WIDTH,
  TIME_ATTACK_BONUS,
  TIME_ATTACK_START,
} from './types';
import {
  buildPlayerVehicle,
  buildPoliceVehicle,
  buildTrafficVehicle,
  PlayerVehicleRig,
  PoliceVehicleRig,
  SharedTrafficAssets,
  TrafficType,
  TrafficVehicleHandle,
} from './vehicles';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onEventPopup: (msg: EventPopupMessage) => void;
  onRunEnd: (result: {
    score: number;
    coinsEarned: number;
    distanceMeters: number;
    nearMisses: number;
    mode: GameMode;
    biomeId: BiomeId;
    endReason: EndReason;
  }) => void;
  onWebglFallback?: () => void;
}

interface TrafficEntry {
  handle: TrafficVehicleHandle;
  speed: number;
  passed: boolean;
  oncoming: boolean;
}

interface BiomeVisualConfig {
  bg: number;
  fogColor: number;
  fogDensity: number;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  sunColor: number;
  haloColor: number;
  haloOpacity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  rimColor: number;
  rimIntensity: number;
  mountainColor: number;
  roadTint: number;
  roadRoughness: number;
  showHeadlights: boolean;
  showSnow: boolean;
  showStars: boolean;
}

const BIOME_VISUALS: Record<BiomeId, BiomeVisualConfig> = {
  sunset: {
    bg: 0x1f2544,
    fogColor: 0xd68464,
    fogDensity: 0.0076,
    skyTop: 0x162147,
    skyMid: 0x7c3a7d,
    skyHorizon: 0xf08c4b,
    sunColor: 0xfde68a,
    haloColor: 0xfb923c,
    haloOpacity: 0.28,
    hemiSky: 0xfde68a,
    hemiGround: 0x1e293b,
    hemiIntensity: 0.92,
    keyColor: 0xffcf99,
    keyIntensity: 1.45,
    rimColor: 0x38bdf8,
    rimIntensity: 0.62,
    mountainColor: 0x2d2a4a,
    roadTint: 0xffffff,
    roadRoughness: 0.9,
    showHeadlights: false,
    showSnow: false,
    showStars: false,
  },
  desert: {
    bg: 0x3a2a24,
    fogColor: 0xe3a872,
    fogDensity: 0.0082,
    skyTop: 0x1d4ed8,
    skyMid: 0xe09052,
    skyHorizon: 0xfcd39d,
    sunColor: 0xfffbeb,
    haloColor: 0xfbbf24,
    haloOpacity: 0.34,
    hemiSky: 0xfff0c2,
    hemiGround: 0x92400e,
    hemiIntensity: 1.08,
    keyColor: 0xffe4b5,
    keyIntensity: 1.65,
    rimColor: 0xfb923c,
    rimIntensity: 0.45,
    mountainColor: 0x8a4829,
    roadTint: 0xebe0d2,
    roadRoughness: 0.94,
    showHeadlights: false,
    showSnow: false,
    showStars: false,
  },
  snow: {
    bg: 0x1e2f4f,
    fogColor: 0xb9d3ec,
    fogDensity: 0.0084,
    skyTop: 0x1e3a5f,
    skyMid: 0x6488b4,
    skyHorizon: 0xdbeafe,
    sunColor: 0xf0f9ff,
    haloColor: 0xbae6fd,
    haloOpacity: 0.32,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x475569,
    hemiIntensity: 1.15,
    keyColor: 0xeff6ff,
    keyIntensity: 1.35,
    rimColor: 0x7dd3fc,
    rimIntensity: 0.72,
    mountainColor: 0x567194,
    roadTint: 0xdce7f5,
    roadRoughness: 0.72,
    showHeadlights: false,
    showSnow: true,
    showStars: false,
  },
  night: {
    bg: 0x050816,
    fogColor: 0x0d1330,
    fogDensity: 0.0082,
    skyTop: 0x020617,
    skyMid: 0x1e1b4b,
    skyHorizon: 0x3b1f5e,
    sunColor: 0xe0f2fe,
    haloColor: 0x22d3ee,
    haloOpacity: 0.22,
    hemiSky: 0x4f46e5,
    hemiGround: 0x0f172a,
    hemiIntensity: 0.65,
    keyColor: 0x93c5fd,
    keyIntensity: 0.95,
    rimColor: 0xf472b6,
    rimIntensity: 0.95,
    mountainColor: 0x131836,
    roadTint: 0xaab4c7,
    roadRoughness: 0.36,
    showHeadlights: true,
    showSnow: false,
    showStars: true,
  },
};

const SEG_LEN = 32;
const NUM_SEGS = 7;
const TRAFFIC_COLORS = [0xe11d48, 0x2563eb, 0x059669, 0xd97706, 0x7c3aed, 0xdb2777, 0xe2e8f0, 0x0891b2];
const ROOF_COLORS = [0x7c2d12, 0x334155, 0x451a03, 0x1e293b];

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function clampX(x: number): number {
  return Math.max(CLAMP_MIN, Math.min(CLAMP_MAX, x));
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => m.dispose());
    } else {
      mesh.material?.dispose();
    }
  });
}

export class HighwayEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly audio: RacingAudioEngine;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTextureSet;
  private playerRig!: PlayerVehicleRig;
  private policeRig!: PoliceVehicleRig;
  private particles!: ParticlePool;
  private sharedTrafficAssets!: SharedTrafficAssets;

  // Dynamic environment references
  private skyMat!: THREE.ShaderMaterial;
  private sunDiscMat!: THREE.MeshBasicMaterial;
  private sunHaloMat!: THREE.MeshBasicMaterial;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private mountainMat!: THREE.MeshStandardMaterial;
  private snowPoints!: THREE.Points;
  private starPoints!: THREE.Points;
  private roadMaterials: THREE.MeshStandardMaterial[] = [];

  private segments: THREE.Group[] = [];
  private traffic: TrafficEntry[] = [];
  private coins: THREE.Mesh[] = [];
  private nitroOrbs: THREE.Mesh[] = [];
  private checkpointGate: THREE.Group | null = null;
  private coinGeo!: THREE.CylinderGeometry;
  private coinMat!: THREE.MeshStandardMaterial;
  private coinRimGeo!: THREE.TorusGeometry;
  private coinRimMat!: THREE.MeshStandardMaterial;
  private orbGeo!: THREE.SphereGeometry;
  private orbMat!: THREE.MeshStandardMaterial;
  private orbRingGeo!: THREE.TorusGeometry;
  private orbRingMat!: THREE.MeshBasicMaterial;

  private frameId = 0;
  private isDisposed = false;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private eventSeq = 1;
  private crashHitstop = 0;
  private pendingEndReason: EndReason | null = null;

  // Game configuration & state
  private screen: GameScreen = 'home';
  private running = false;
  private paused = false;
  private selectedCarId = 'street_red';
  private mode: GameMode = 'oneway';
  private biomeId: BiomeId = 'sunset';

  private laneIndex = 1;
  private playerX: number = LANES[1];
  private targetX: number = LANES[1];
  private speed = 22;
  private readonly minBrakeSpeed = 7;
  private readonly baseMaxSpeed = 48;
  private readonly gasBonusSpeed = 18;
  private readonly nitroMaxSpeed = 76;
  private braking = false;
  private gassing = false;
  private nitro = 100;
  private nitroTimer = 0;
  private nitroActive = false;
  private score = 0;
  private coinsEarned = 0;
  private nearMisses = 0;
  private combo = 0;
  private comboTimer = 0;
  private distanceKm = 0;
  private spawnTimer = 0.7;
  private coinTimer = 0.9;
  private orbTimer = 5.2;
  private shake = 0;
  private orbitAngle = 0.58;
  private sparkAccum = 0;

  // Mode-specific state
  private timeRemaining = TIME_ATTACK_START;
  private nextCheckpointMeters = CHECKPOINT_INTERVAL_M;
  private policeGap = 65; // 0 = busted, 100 = safe distance
  private sirenAccum = 0;
  private sirenHigh = false;
  private policeX: number = LANES[1];

  private readonly _lookTarget = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    initialCarId: string,
    initialMode: GameMode,
    initialBiome: BiomeId,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.selectedCarId = initialCarId;
    this.mode = initialMode;
    this.biomeId = initialBiome;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.audio = new RacingAudioEngine();

    this.initScene();
    this.bindEvents();
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private initScene(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.callbacks.onWebglFallback?.();
      return;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.scene = new THREE.Scene();
    const initialVis = BIOME_VISUALS[this.biomeId];
    this.scene.background = new THREE.Color(initialVis.bg);
    this.scene.fog = new THREE.FogExp2(initialVis.fogColor, initialVis.fogDensity);

    // Studio environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    // Dynamic Sky Dome Shader
    const skyGeo = new THREE.SphereGeometry(210, 28, 18);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(initialVis.skyTop) },
        midColor: { value: new THREE.Color(initialVis.skyMid) },
        horizonColor: { value: new THREE.Color(initialVis.skyHorizon) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.26, h));
          col = mix(col, topColor, smoothstep(0.26, 0.78, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, this.skyMat));

    // Sun / Moon disc & halo
    this.sunHaloMat = new THREE.MeshBasicMaterial({
      color: initialVis.haloColor,
      transparent: true,
      opacity: initialVis.haloOpacity,
      fog: false,
      depthWrite: false,
    });
    const sunHalo = new THREE.Mesh(new THREE.CircleGeometry(28, 32), this.sunHaloMat);
    sunHalo.position.set(0, 19, -172);
    this.scene.add(sunHalo);

    this.sunDiscMat = new THREE.MeshBasicMaterial({
      color: initialVis.sunColor,
      fog: false,
    });
    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(14, 32), this.sunDiscMat);
    sunDisc.position.set(0, 19, -170);
    this.scene.add(sunDisc);

    // Night starfield
    this.starPoints = this.buildStarField();
    this.starPoints.visible = initialVis.showStars;
    this.scene.add(this.starPoints);

    // Falling snow particles
    this.snowPoints = this.buildSnowField();
    this.snowPoints.visible = initialVis.showSnow;
    this.scene.add(this.snowPoints);

    // Distant horizon mountains
    this.buildHorizonMountains(initialVis.mountainColor);

    // Camera
    const aspect = width / Math.max(1, height);
    this.camera = new THREE.PerspectiveCamera(aspect < 0.75 ? 68 : 58, aspect, 0.1, 260);

    // 3-point lighting rig (1 shadow caster)
    this.hemiLight = new THREE.HemisphereLight(
      initialVis.hemiSky,
      initialVis.hemiGround,
      initialVis.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initialVis.keyColor, initialVis.keyIntensity);
    this.sunLight.position.set(16, 28, -32);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 90;
    const sd = 20;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(initialVis.rimColor, initialVis.rimIntensity);
    this.rimLight.position.set(-14, 10, 22);
    this.scene.add(this.rimLight);

    // Shared traffic materials
    this.sharedTrafficAssets = {
      shadowTex: this.textures.contactShadowMap,
      tireMat: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.88, metalness: 0.08 }),
      glassMat: new THREE.MeshStandardMaterial({ color: 0x091122, roughness: 0.08, metalness: 0.92 }),
      trimMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.25 }),
      rimMat: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.9 }),
      brakeMat: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.8 }),
      headMat: new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
      tailMat: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      cargoMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.56, metalness: 0.1 }),
    };

    // Collectible geometries & materials
    this.coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 18);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.92,
      roughness: 0.16,
      emissive: 0xca8a04,
      emissiveIntensity: 0.42,
    });
    this.coinRimGeo = new THREE.TorusGeometry(0.44, 0.045, 8, 20);
    this.coinRimMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      metalness: 0.95,
      roughness: 0.1,
    });

    this.orbGeo = new THREE.SphereGeometry(0.36, 16, 16);
    this.orbMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.5,
      roughness: 0.08,
      emissive: 0x0284c7,
      emissiveIntensity: 0.95,
    });
    this.orbRingGeo = new THREE.TorusGeometry(0.54, 0.04, 8, 24);
    this.orbRingMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.85,
    });

    // Player car
    this.playerRig = buildPlayerVehicle(
      getCarSpec(this.selectedCarId),
      this.textures.contactShadowMap
    );
    this.playerRig.group.position.set(this.playerX, 0, 2.2);
    this.playerRig.headlightBeams.forEach((b) => {
      b.visible = initialVis.showHeadlights;
    });
    this.scene.add(this.playerRig.group);

    // Police cruiser (hidden unless Police Chase mode active)
    this.policeRig = buildPoliceVehicle(this.textures.contactShadowMap);
    this.policeRig.group.visible = false;
    this.scene.add(this.policeRig.group);

    // Pooled particle effects
    this.particles = new ParticlePool(160);
    this.scene.add(this.particles.mesh);

    // Build initial highway segments for the selected biome & mode
    this.rebuildSegments();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildStarField(): THREE.Points {
    const count = 320;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 185;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r * 0.55 + 22;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe0f2fe,
      size: 1.4,
      transparent: true,
      opacity: 0.85,
      fog: false,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private buildSnowField(): THREE.Points {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = Math.random() * 18;
      positions[i * 3 + 2] = -Math.random() * 90 + 14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 0.28,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private buildHorizonMountains(colorHex: number): void {
    this.mountainMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.95,
      metalness: 0.02,
      fog: true,
    });
    const peaks = [
      { x: -120, r: 46, h: 48, z: -158 },
      { x: -72, r: 38, h: 36, z: -162 },
      { x: -34, r: 28, h: 24, z: -166 },
      { x: 36, r: 30, h: 26, z: -165 },
      { x: 78, r: 42, h: 40, z: -160 },
      { x: 126, r: 48, h: 52, z: -156 },
    ];
    peaks.forEach((p) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(p.r, p.h, 7), this.mountainMat);
      cone.position.set(p.x, p.h / 2 - 4, p.z);
      cone.rotation.y = p.x * 0.1;
      this.scene.add(cone);
    });
  }

  private applyBiomeAtmosphere(): void {
    const vis = BIOME_VISUALS[this.biomeId];
    this.scene.background = new THREE.Color(vis.bg);
    (this.scene.fog as THREE.FogExp2).color.setHex(vis.fogColor);
    (this.scene.fog as THREE.FogExp2).density = vis.fogDensity;

    this.skyMat.uniforms.topColor.value.setHex(vis.skyTop);
    this.skyMat.uniforms.midColor.value.setHex(vis.skyMid);
    this.skyMat.uniforms.horizonColor.value.setHex(vis.skyHorizon);

    this.sunDiscMat.color.setHex(vis.sunColor);
    this.sunHaloMat.color.setHex(vis.haloColor);
    this.sunHaloMat.opacity = vis.haloOpacity;

    this.hemiLight.color.setHex(vis.hemiSky);
    this.hemiLight.groundColor.setHex(vis.hemiGround);
    this.hemiLight.intensity = vis.hemiIntensity;

    this.sunLight.color.setHex(vis.keyColor);
    this.sunLight.intensity = vis.keyIntensity;

    this.rimLight.color.setHex(vis.rimColor);
    this.rimLight.intensity = vis.rimIntensity;

    this.mountainMat.color.setHex(vis.mountainColor);
    this.starPoints.visible = vis.showStars;
    this.snowPoints.visible = vis.showSnow;

    this.playerRig.headlightBeams.forEach((b) => {
      b.visible = vis.showHeadlights;
    });
  }

  private rebuildSegments(): void {
    for (const seg of this.segments) {
      this.scene.remove(seg);
      disposeObjectTree(seg);
    }
    this.segments = [];
    this.roadMaterials = [];

    for (let i = 0; i < NUM_SEGS; i++) {
      const seg = this.buildSegment(i);
      seg.position.z = -i * SEG_LEN + 12;
      this.scene.add(seg);
      this.segments.push(seg);
    }
  }

  private updateRoadTexturesForMode(): void {
    const tex = this.mode === 'twoway' ? this.textures.asphaltTwoWayMap : this.textures.asphaltMap;
    for (const mat of this.roadMaterials) {
      if (mat.map !== tex) {
        mat.map = tex;
        mat.needsUpdate = true;
      }
    }
  }

  private buildSegment(seedIndex: number): THREE.Group {
    const seg = new THREE.Group();
    const vis = BIOME_VISUALS[this.biomeId];
    const roadTex =
      this.mode === 'twoway' ? this.textures.asphaltTwoWayMap : this.textures.asphaltMap;

    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughnessMap: this.textures.asphaltRoughnessMap,
      color: vis.roadTint,
      roughness: vis.roadRoughness,
      metalness: this.biomeId === 'night' ? 0.35 : 0.08,
    });
    this.roadMaterials.push(roadMat);

    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, SEG_LEN), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    seg.add(road);

    const walkMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalkMap,
      color:
        this.biomeId === 'desert'
          ? 0xd6b48c
          : this.biomeId === 'snow'
            ? 0xdbeafe
            : this.biomeId === 'night'
              ? 0x334155
              : 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
    });

    const groundTex =
      this.biomeId === 'desert'
        ? this.textures.desertSandMap
        : this.biomeId === 'snow'
          ? this.textures.snowGroundMap
          : this.textures.grassMap;
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      color: this.biomeId === 'night' ? 0x1e293b : 0xffffff,
      roughness: 0.98,
      metalness: 0.0,
    });

    const railMat = new THREE.MeshStandardMaterial({
      color: this.biomeId === 'desert' ? 0xb45309 : this.biomeId === 'night' ? 0x38bdf8 : 0xcbd5e1,
      metalness: 0.72,
      roughness: 0.35,
      emissive: this.biomeId === 'night' ? 0x0284c7 : 0x000000,
      emissiveIntensity: this.biomeId === 'night' ? 0.45 : 0,
    });
    const poleMat = new THREE.MeshStandardMaterial({
      color: this.biomeId === 'desert' ? 0x78350f : 0x334155,
      metalness: this.biomeId === 'desert' ? 0.1 : 0.65,
      roughness: 0.45,
    });
    const lampMat = new THREE.MeshBasicMaterial({
      color:
        this.biomeId === 'night'
          ? seedIndex % 2 === 0
            ? 0x22d3ee
            : 0xf472b6
          : this.biomeId === 'snow'
            ? 0xe0f2fe
            : 0xfef08a,
    });

    [-1, 1].forEach((side) => {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.18, SEG_LEN), walkMat);
      walk.position.set(side * (ROAD_WIDTH / 2 + 1.15), 0.09, 0);
      walk.receiveShadow = true;
      seg.add(walk);

      const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, SEG_LEN), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(side * (ROAD_WIDTH / 2 + 32.3), -0.02, 0);
      ground.receiveShadow = true;
      seg.add(ground);

      // Guardrail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, SEG_LEN), railMat);
      rail.position.set(side * (ROAD_WIDTH / 2 + 0.18), 0.66, 0);
      seg.add(rail);
      for (let pz = -SEG_LEN / 2 + 2; pz < SEG_LEN / 2; pz += 8) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.12), poleMat);
        post.position.set(side * (ROAD_WIDTH / 2 + 0.22), 0.36, pz);
        seg.add(post);
      }

      if (this.biomeId === 'sunset') {
        this.populateSunsetSide(seg, side, seedIndex);
      } else if (this.biomeId === 'desert') {
        this.populateDesertSide(seg, side, seedIndex);
      } else if (this.biomeId === 'snow') {
        this.populateSnowSide(seg, side, seedIndex);
      } else {
        this.populateNightSide(seg, side, seedIndex);
      }

      // Streetlamps
      for (let tz = -SEG_LEN / 2 + 4; tz < SEG_LEN / 2; tz += 16) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.9, 6), poleMat);
        pole.position.set(side * (ROAD_WIDTH / 2 + 1.0), 2.45, tz + 6.0);
        seg.add(pole);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 0.08), poleMat);
        arm.position.set(side * (ROAD_WIDTH / 2 + 0.42), 4.82, tz + 6.0);
        seg.add(arm);

        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), lampMat);
        lamp.position.set(side * (ROAD_WIDTH / 2 - 0.14), 4.7, tz + 6.0);
        seg.add(lamp);
      }
    });

    // Night Neon glowing overhead arch
    if (this.biomeId === 'night' && seedIndex % 2 === 0) {
      const archColor = seedIndex % 4 === 0 ? 0x22d3ee : 0xf472b6;
      const archMat = new THREE.MeshBasicMaterial({ color: archColor });
      const archGroup = new THREE.Group();
      const postGeo = new THREE.BoxGeometry(0.32, 6.2, 0.32);
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.7 });

      const leftP = new THREE.Mesh(postGeo, darkMat);
      leftP.position.set(-(ROAD_WIDTH / 2 + 0.9), 3.1, 0);
      archGroup.add(leftP);
      const rightP = new THREE.Mesh(postGeo, darkMat);
      rightP.position.set(ROAD_WIDTH / 2 + 0.9, 3.1, 0);
      archGroup.add(rightP);

      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.2, 0.28, 0.28), darkMat);
      crossbar.position.set(0, 6.2, 0);
      archGroup.add(crossbar);

      const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 1.8, 0.12, 0.32), archMat);
      neonStrip.position.set(0, 6.04, 0);
      archGroup.add(neonStrip);

      seg.add(archGroup);
    }

    return seg;
  }

  private populateSunsetSide(seg: THREE.Group, side: number, seedIndex: number): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b3a19, roughness: 0.95 });
    const foliageMatA = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 });
    const foliageMatB = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });

    for (let i = 0; i < 3; i++) {
      const hz = -SEG_LEN / 2 + 5.5 + i * 10.5;
      const hash = Math.abs(seedIndex * 13 + i * 7 + (side > 0 ? 3 : 0));
      const hH = 3.8 + (hash % 4) * 0.9;
      const hW = 4.6 + (hash % 3) * 0.7;
      const hD = 6.2;
      const facadeMap = this.textures.facadeMaps[hash % this.textures.facadeMaps.length];
      const roofCol = ROOF_COLORS[hash % ROOF_COLORS.length];

      const house = new THREE.Mesh(
        new THREE.BoxGeometry(hW, hH, hD),
        new THREE.MeshStandardMaterial({ map: facadeMap, roughness: 0.84, metalness: 0.04 })
      );
      house.position.set(side * (ROAD_WIDTH / 2 + 7.2), hH / 2, hz);
      house.castShadow = !this.isSoftwareGl;
      house.receiveShadow = true;
      seg.add(house);

      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(hW + 0.55, 0.42, hD + 0.55),
        new THREE.MeshStandardMaterial({ color: roofCol, roughness: 0.88 })
      );
      roof.position.set(side * (ROAD_WIDTH / 2 + 7.2), hH + 0.21, hz);
      seg.add(roof);

      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.14, 3.8),
        new THREE.MeshStandardMaterial({ color: side > 0 ? 0xe11d48 : 0x2563eb, roughness: 0.68 })
      );
      awning.position.set(side * (ROAD_WIDTH / 2 + 7.2 - hW / 2 - 0.38), 2.15, hz);
      awning.rotation.z = side * 0.26;
      seg.add(awning);
    }

    for (let tz = -SEG_LEN / 2 + 3.5; tz < SEG_LEN / 2; tz += 16) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.9, 7), trunkMat);
      trunk.position.set(side * (ROAD_WIDTH / 2 + 2.65), 0.95, tz);
      seg.add(trunk);

      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.18, 0), foliageMatA);
      crown1.position.set(side * (ROAD_WIDTH / 2 + 2.65), 2.55, tz);
      seg.add(crown1);

      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.86, 0), foliageMatB);
      crown2.position.set(side * (ROAD_WIDTH / 2 + 2.65) + side * 0.28, 3.15, tz + 0.3);
      seg.add(crown2);
    }
  }

  private populateDesertSide(seg: THREE.Group, side: number, seedIndex: number): void {
    const rockMatA = new THREE.MeshStandardMaterial({ color: 0xa14f2a, roughness: 0.96, metalness: 0.02 });
    const rockMatB = new THREE.MeshStandardMaterial({ color: 0xc26d3a, roughness: 0.94, metalness: 0.02 });
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x2f6d34, roughness: 0.88 });

    // Layered sandstone mesas / rock outcrops
    for (let i = 0; i < 2; i++) {
      const mz = -SEG_LEN / 2 + 8 + i * 16;
      const hash = Math.abs(seedIndex * 11 + i * 5 + (side > 0 ? 4 : 0));
      const baseH = 4.2 + (hash % 4) * 1.4;
      const baseR = 4.0 + (hash % 3) * 1.1;

      const mesa = new THREE.Mesh(
        new THREE.CylinderGeometry(baseR * 0.72, baseR, baseH, 7),
        hash % 2 === 0 ? rockMatA : rockMatB
      );
      mesa.position.set(side * (ROAD_WIDTH / 2 + 9.2 + (hash % 3)), baseH / 2 - 0.1, mz);
      mesa.rotation.y = hash * 0.6;
      seg.add(mesa);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(baseR * 0.56, baseR * 0.74, 1.3, 7),
        rockMatB
      );
      cap.position.set(mesa.position.x, baseH + 0.5, mz);
      cap.rotation.y = hash * 0.6;
      seg.add(cap);
    }

    // Saguaro cacti
    for (let tz = -SEG_LEN / 2 + 4; tz < SEG_LEN / 2; tz += 10) {
      const cx = side * (ROAD_WIDTH / 2 + 3.2 + (Math.abs(seedIndex + tz) % 2) * 1.1);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.3, 8), cactusMat);
      stem.position.set(cx, 1.15, tz);
      seg.add(stem);

      const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.9, 6), cactusMat);
      armL.position.set(cx - 0.35, 1.45, tz);
      armL.rotation.z = Math.PI / 4;
      seg.add(armL);

      const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.85, 6), cactusMat);
      armR.position.set(cx + 0.34, 1.72, tz);
      armR.rotation.z = -Math.PI / 4;
      seg.add(armR);
    }
  }

  private populateSnowSide(seg: THREE.Group, side: number, seedIndex: number): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1a, roughness: 0.95 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x164e3b, roughness: 0.88 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 });

    // Snowdrifts & alpine boulders
    for (let i = 0; i < 2; i++) {
      const dz = -SEG_LEN / 2 + 8 + i * 16;
      const hash = Math.abs(seedIndex * 9 + i * 3 + (side > 0 ? 1 : 0));
      const drift = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2 + (hash % 3) * 0.8, 0), snowMat);
      drift.scale.set(1.4, 0.68, 1.6);
      drift.position.set(side * (ROAD_WIDTH / 2 + 9.0), 0.75, dz);
      seg.add(drift);
    }

    // Snow-capped evergreen pine trees
    for (let tz = -SEG_LEN / 2 + 3.5; tz < SEG_LEN / 2; tz += 10.5) {
      const px = side * (ROAD_WIDTH / 2 + 3.1 + (Math.abs(seedIndex + Math.floor(tz)) % 2) * 1.4);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 1.4, 7), trunkMat);
      trunk.position.set(px, 0.7, tz);
      seg.add(trunk);

      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.2, 7), pineMat);
      cone1.position.set(px, 2.1, tz);
      seg.add(cone1);

      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.85, 7), pineMat);
      cone2.position.set(px, 3.25, tz);
      seg.add(cone2);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.0, 7), snowMat);
      cap.position.set(px, 3.85, tz);
      seg.add(cap);
    }
  }

  private populateNightSide(seg: THREE.Group, side: number, seedIndex: number): void {
    for (let i = 0; i < 3; i++) {
      const bz = -SEG_LEN / 2 + 5.5 + i * 10.5;
      const hash = Math.abs(seedIndex * 17 + i * 5 + (side > 0 ? 2 : 0));
      const h = 11 + (hash % 5) * 3.4;
      const w = 5.2 + (hash % 3) * 0.9;
      const d = 7.2;
      const towerMap = this.textures.nightTowerMaps[hash % this.textures.nightTowerMaps.length];

      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          map: towerMap,
          emissiveMap: towerMap,
          emissive: 0xffffff,
          emissiveIntensity: 0.7,
          roughness: 0.32,
          metalness: 0.65,
        })
      );
      tower.position.set(side * (ROAD_WIDTH / 2 + 8.0), h / 2, bz);
      seg.add(tower);
    }
  }

  private ensureCheckpointGate(): THREE.Group {
    if (this.checkpointGate) return this.checkpointGate;
    const g = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const bannerMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    [-1, 1].forEach((side) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 6.2, 0.42), poleMat);
      post.position.set(side * (ROAD_WIDTH / 2 + 0.5), 3.1, 0);
      g.add(post);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.8, 0.48), glowMat);
      strip.position.set(side * (ROAD_WIDTH / 2 + 0.5), 3.0, 0);
      g.add(strip);
    });

    const beam = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 1.6, 0.85, 0.45), poleMat);
    beam.position.set(0, 6.1, 0);
    g.add(beam);

    const beamGlow = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 1.2, 0.2, 0.5), glowMat);
    beamGlow.position.set(0, 5.68, 0);
    g.add(beamGlow);

    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH + 0.2, 5.6), bannerMat);
    curtain.position.set(0, 2.8, 0);
    g.add(curtain);

    this.checkpointGate = g;
    this.scene.add(g);
    return g;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.clearScheduledFrame();
  };

  private handleContextRestored = (): void => {
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  };

  private handleResize = (): void => {
    if (!this.renderer || !this.camera) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.75 ? 68 : 58;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
      if (this.running) {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (!this.running || this.paused) return;
    if (e.repeat) return;

    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault();
      this.shiftLane(-1);
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      this.shiftLane(1);
    } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
      e.preventDefault();
      this.setBraking(true);
    } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      e.preventDefault();
      this.setGassing(true);
    } else if (e.code === 'Space' || e.key === 'Shift') {
      e.preventDefault();
      this.triggerNitro();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') this.setBraking(false);
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') this.setGassing(false);
  };

  private handleWindowBlur = (): void => {
    this.setBraking(false);
    this.setGassing(false);
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.setBraking(false);
      this.setGassing(false);
      if (this.running && !this.paused) {
        this.audio.updateContinuous(false, 0, false);
      }
    }
  };

  // --- Public API ---

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public setSoundEnabled(enabled: boolean): void {
    this.audio.setEnabled(enabled);
    if (!enabled) this.audio.updateContinuous(false, 0, false);
  }

  public setBiome(biomeId: BiomeId): void {
    if (this.biomeId === biomeId) return;
    this.biomeId = biomeId;
    this.applyBiomeAtmosphere();
    this.rebuildSegments();
  }

  public setMode(mode: GameMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.updateRoadTexturesForMode();
    if (!this.running && this.policeRig) {
      this.policeRig.group.visible = false;
    }
  }

  public setScreen(screen: GameScreen): void {
    this.screen = screen;
    if (screen === 'home' || screen === 'garage' || screen === 'leaderboard') {
      this.running = false;
      this.paused = false;
      this.pendingEndReason = null;
      this.crashHitstop = 0;
      this.setBraking(false);
      this.setGassing(false);
      this.audio.updateContinuous(false, 0, false);
      this.clearEntities();
      this.particles.clear();
      this.policeRig.group.visible = false;
      if (this.checkpointGate) this.checkpointGate.visible = false;
      this.playerRig.applySpec(getCarSpec(this.selectedCarId));
    }
  }

  public previewCar(carId: string): void {
    this.playerRig.applySpec(getCarSpec(carId));
  }

  public setSelectedCar(carId: string): void {
    this.selectedCarId = carId;
    this.playerRig.applySpec(getCarSpec(carId));
  }

  public playCoinChime(): void {
    this.audio.unlock();
    this.audio.playCoin();
  }

  public startRace(): void {
    this.audio.unlock();
    this.audio.playStart();

    this.screen = 'playing';
    this.running = true;
    this.paused = false;
    this.pendingEndReason = null;
    this.crashHitstop = 0;

    this.laneIndex = this.mode === 'twoway' ? 1 : 1;
    this.playerX = LANES[this.laneIndex];
    this.targetX = LANES[this.laneIndex];
    this.speed = 22;
    this.braking = false;
    this.gassing = false;
    this.nitro = 100;
    this.nitroTimer = 0;
    this.nitroActive = false;
    this.score = 0;
    this.coinsEarned = 0;
    this.nearMisses = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.distanceKm = 0;
    this.spawnTimer = 0.7;
    this.coinTimer = 0.9;
    this.orbTimer = 5.2;
    this.shake = 0;

    // Reset mode-specific state
    this.timeRemaining = TIME_ATTACK_START;
    this.nextCheckpointMeters = CHECKPOINT_INTERVAL_M;
    this.policeGap = 65;
    this.policeX = LANES[1];
    this.sirenAccum = 0;

    this.clearEntities();
    this.particles.clear();
    this.updateRoadTexturesForMode();

    this.playerRig.group.position.set(this.playerX, 0, 2.2);
    this.playerRig.group.rotation.set(0, 0, 0);
    this.playerRig.applySpec(getCarSpec(this.selectedCarId));
    this.playerRig.headlightBeams.forEach((b) => {
      b.visible = BIOME_VISUALS[this.biomeId].showHeadlights;
    });

    if (this.mode === 'police') {
      this.policeRig.group.visible = true;
      this.policeRig.group.position.set(this.policeX, 0, 6.2);
    } else {
      this.policeRig.group.visible = false;
    }

    if (this.mode === 'timeattack') {
      const gate = this.ensureCheckpointGate();
      gate.visible = false;
    } else if (this.checkpointGate) {
      this.checkpointGate.visible = false;
    }

    this.emitHud();
  }

  public togglePause(): boolean {
    if (!this.running || this.pendingEndReason !== null) return false;
    this.paused = !this.paused;
    this.screen = this.paused ? 'paused' : 'playing';
    this.setBraking(false);
    this.setGassing(false);
    if (this.paused) this.audio.updateContinuous(false, 0, false);
    this.emitHud();
    return this.paused;
  }

  public shiftLane(dir: -1 | 1): void {
    if (!this.running || this.paused || this.pendingEndReason !== null) return;
    this.audio.unlock();
    const next = Math.max(0, Math.min(2, this.laneIndex + dir));
    if (next !== this.laneIndex) {
      this.laneIndex = next;
      this.targetX = clampX(LANES[next]);
      this.audio.playShift();
    }
  }

  public setBraking(active: boolean): void {
    const next = active && this.running && !this.paused && this.pendingEndReason === null;
    if (next && !this.braking) {
      this.audio.unlock();
      this.audio.playBrake(this.speed);
    }
    this.braking = next;
    if (this.braking) this.gassing = false;
    this.emitHud();
  }

  public setGassing(active: boolean): void {
    const next =
      active && this.running && !this.paused && this.pendingEndReason === null && !this.braking;
    if (next && !this.gassing) this.audio.unlock();
    this.gassing = next;
    this.emitHud();
  }

  public triggerNitro(): void {
    if (!this.running || this.paused || this.pendingEndReason !== null) return;
    this.audio.unlock();
    if (this.nitroActive || this.nitro < 99.5) return;
    this.nitroActive = true;
    this.nitroTimer = NITRO_DURATION;
    if (this.mode === 'police') {
      this.policeGap = Math.min(100, this.policeGap + 12);
    }
    this.audio.playNitro();
    this.particles.spawnBurst(this.playerX, 0.55, 4.4, 0x38bdf8, 16, 6.5, 1.1, 2);
    this.emitPopup('NITRO 10.0s!', 'cyan');
    this.emitHud();
  }

  // --- Spawners ---

  private clearEntities(): void {
    this.traffic.forEach((t) => this.scene.remove(t.handle.group));
    this.traffic = [];
    this.coins.forEach((c) => this.scene.remove(c));
    this.coins = [];
    this.nitroOrbs.forEach((o) => this.scene.remove(o));
    this.nitroOrbs = [];
  }

  private spawnTraffic(): void {
    const blocked = new Set<number>();
    for (const t of this.traffic) {
      if (t.handle.group.position.z < -56) {
        LANES.forEach((lx, idx) => {
          if (Math.abs(t.handle.group.position.x - lx) < 1.25) blocked.add(idx);
        });
      }
    }
    if (blocked.size >= 2) return;

    const openLanes = [0, 1, 2].filter((idx) => !blocked.has(idx));
    const laneIdx = openLanes[Math.floor(Math.random() * openLanes.length)];
    const oncoming = this.mode === 'twoway' && laneIdx === 0;
    const r = Math.random();
    const type: TrafficType = r < 0.24 ? 'truck' : r < 0.55 ? 'suv' : 'sedan';
    const color = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
    const handle = buildTrafficVehicle(color, type, this.sharedTrafficAssets);
    handle.group.position.set(LANES[laneIdx], 0, -104);
    if (oncoming) {
      handle.group.rotation.y = Math.PI;
    }
    this.scene.add(handle.group);
    this.traffic.push({
      handle,
      speed: oncoming ? 22 + Math.random() * 10 : 12 + Math.random() * 8,
      passed: false,
      oncoming,
    });
  }

  private spawnCoin(): void {
    const laneX = LANES[Math.floor(Math.random() * 3)];
    const coinGroup = new THREE.Mesh(this.coinGeo, this.coinMat);
    const rim = new THREE.Mesh(this.coinRimGeo, this.coinRimMat);
    coinGroup.add(rim);
    coinGroup.position.set(laneX, 0.78, -96);
    this.scene.add(coinGroup);
    this.coins.push(coinGroup);
  }

  private spawnNitroOrb(): void {
    const laneX = LANES[Math.floor(Math.random() * 3)];
    const orb = new THREE.Mesh(this.orbGeo, this.orbMat);
    const ring = new THREE.Mesh(this.orbRingGeo, this.orbRingMat);
    orb.add(ring);
    orb.position.set(laneX, 0.88, -100);
    this.scene.add(orb);
    this.nitroOrbs.push(orb);
  }

  private emitPopup(text: string, tone: EventPopupMessage['tone']): void {
    this.callbacks.onEventPopup({ id: this.eventSeq++, text, tone });
  }

  private emitHud(): void {
    const distMeters = Math.floor(this.distanceKm * 1000);
    this.callbacks.onHudUpdate({
      score: Math.floor(this.score),
      coins: this.coinsEarned,
      distanceMeters: distMeters,
      speedKmh: Math.round(this.speed * 3.1),
      nitroPercent: this.nitro,
      nitroTimer: this.nitroTimer,
      nitroActive: this.nitroActive,
      nitroReady: this.nitro >= 99.5,
      combo: this.combo,
      braking: this.braking,
      gassing: this.gassing,
      mode: this.mode,
      biomeId: this.biomeId,
      timeRemaining: Math.max(0, this.timeRemaining),
      nextCheckpointMeters: Math.max(0, this.nextCheckpointMeters - distMeters),
      policeGap: Math.max(0, Math.min(100, this.policeGap)),
    });
  }

  private triggerEnd(reason: EndReason): void {
    if (this.pendingEndReason !== null) return;
    this.pendingEndReason = reason;
    this.crashHitstop = reason === 'crash' ? 0.06 : 0.03;
    this.setBraking(false);
    this.setGassing(false);
    this.audio.updateContinuous(false, 0, false);

    if (reason === 'crash') {
      this.audio.playCrash();
      this.shake = 1.15;
      this.particles.spawnBurst(this.playerX, 0.85, 1.0, 0xf97316, 26, 9.5, 1.2, 11);
      this.particles.spawnBurst(this.playerX, 0.9, 1.2, 0xfef08a, 14, 12, 0.85, 10);
    } else if (reason === 'busted') {
      this.audio.playBusted();
      this.shake = 0.7;
    } else {
      this.audio.playCheckpoint();
    }
  }

  private finalizeEnd(): void {
    const reason = this.pendingEndReason ?? 'crash';
    this.running = false;
    this.paused = false;
    this.pendingEndReason = null;
    this.screen = 'gameover';
    this.callbacks.onRunEnd({
      score: Math.floor(this.score),
      coinsEarned: this.coinsEarned,
      distanceMeters: Math.floor(this.distanceKm * 1000),
      nearMisses: this.nearMisses,
      mode: this.mode,
      biomeId: this.biomeId,
      endReason: reason,
    });
  }

  // --- Loop & Pacing ---

  private clearScheduledFrame(): void {
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
      this.frameId = 0;
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.isDisposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.isDisposed || !this.renderer) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.snowPoints.visible) {
      this.updateSnow(dt);
    }

    if (this.pendingEndReason !== null) {
      this.crashHitstop -= dt;
      this.particles.update(dt, 4);
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.2);
      this.camera.position.x += (Math.random() - 0.5) * 0.5 * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * 0.35 * this.shake;
      if (this.crashHitstop <= 0) this.finalizeEnd();
    } else if (this.running && !this.paused) {
      this.updateSimulation(dt, now);
    } else if (this.screen === 'home' || this.screen === 'garage' || this.screen === 'leaderboard') {
      this.updateShowroomCamera(dt, now);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private updateSnow(dt: number): void {
    const pos = this.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const fallSpeed = 3.2;
    const forward = this.running && !this.paused ? this.speed * 0.55 : 2.5;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - fallSpeed * dt;
      let z = pos.getZ(i) + forward * dt;
      let x = pos.getX(i) + Math.sin(y * 0.8 + i) * 0.4 * dt;
      if (y < 0) y = 17.5;
      if (z > 16) z = -84;
      if (x > 22) x = -22;
      if (x < -22) x = 22;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  private updateSimulation(dt: number, now: number): void {
    const spec = getCarSpec(this.selectedCarId);

    // Nitro
    if (this.nitroActive) {
      this.nitroTimer -= dt;
      if (this.nitroTimer <= 0) {
        this.nitroTimer = 0;
        this.nitroActive = false;
        this.nitro = 0;
      } else {
        this.nitro = (this.nitroTimer / NITRO_DURATION) * 100;
      }
    } else {
      this.nitro = Math.min(100, this.nitro + dt * 12.5);
    }

    // Speed
    if (this.braking) {
      this.speed = THREE.MathUtils.damp(this.speed, this.minBrakeSpeed, 6.5, dt);
    } else {
      const cruiseTarget = Math.min(this.baseMaxSpeed + spec.speedBonus, 24 + this.distanceKm * 4.5);
      const targetSpeed = this.nitroActive
        ? this.nitroMaxSpeed + spec.speedBonus
        : this.gassing
          ? Math.min(
              this.baseMaxSpeed + spec.speedBonus + this.gasBonusSpeed,
              cruiseTarget + this.gasBonusSpeed
            )
          : cruiseTarget;
      this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, this.gassing ? 4.8 : 2.8, dt);
    }

    this.distanceKm += (this.speed * dt) / 1000;
    const modeScoreMult = this.mode === 'twoway' ? 1.35 : this.mode === 'police' ? 1.2 : 1.0;
    this.score += this.speed * dt * (this.nitroActive ? 2.2 : 1.0) * modeScoreMult;
    this.playerX = clampX(THREE.MathUtils.damp(this.playerX, this.targetX, spec.handling, dt));

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // --- Mode-Specific Updates ---
    if (this.mode === 'timeattack') {
      this.timeRemaining -= dt;
      const distM = this.distanceKm * 1000;
      const gate = this.ensureCheckpointGate();
      const remainingToGate = this.nextCheckpointMeters - distM;

      if (remainingToGate <= 115 && remainingToGate > -12) {
        gate.visible = true;
        gate.position.z = 2.2 - remainingToGate;
      } else {
        gate.visible = false;
      }

      if (distM >= this.nextCheckpointMeters) {
        this.timeRemaining += TIME_ATTACK_BONUS;
        this.score += 500;
        this.nextCheckpointMeters += CHECKPOINT_INTERVAL_M;
        this.audio.playCheckpoint();
        this.particles.spawnBurst(this.playerX, 2.0, 1.0, 0x22d3ee, 18, 7.5, 1.1, 4);
        this.emitPopup(`CHECKPOINT +${TIME_ATTACK_BONUS}s`, 'cyan');
      }

      if (this.timeRemaining <= 0) {
        this.timeRemaining = 0;
        this.triggerEnd('timeup');
        return;
      }
    }

    if (this.mode === 'police') {
      const patrolSpeed = 30 + Math.min(20, this.distanceKm * 5.2);
      const speedDiff = this.speed - patrolSpeed;
      // Driving fast pushes police back; braking or cruising slow lets them close in
      this.policeGap += (speedDiff * 0.65 - (this.braking ? 14 : 0)) * dt;
      this.policeGap = Math.max(0, Math.min(100, this.policeGap));

      // Police cruiser tracks behind player with dramatic alternating lights
      const lateralOffset = this.playerX > 0.8 ? -1.45 : this.playerX < -0.8 ? 1.45 : 0;
      this.policeX = THREE.MathUtils.damp(this.policeX, clampX(this.playerX + lateralOffset), 3.6, dt);
      const targetZ = 5.4 + (this.policeGap / 100) * 4.2;
      this.policeRig.group.position.set(this.policeX, 0, targetZ);
      for (const w of this.policeRig.wheels) {
        w.rotation.x -= (this.speed * 0.8) * dt;
      }

      const flashOn = Math.floor(now / 140) % 2 === 0;
      this.policeRig.redBeaconMat.color.setHex(flashOn ? 0xff2222 : 0x450a0a);
      this.policeRig.blueBeaconMat.color.setHex(!flashOn ? 0x38bdf8 : 0x082f49);
      this.policeRig.redHalo.visible = flashOn;
      this.policeRig.blueHalo.visible = !flashOn;

      this.sirenAccum += dt;
      if (this.sirenAccum >= 0.36) {
        this.sirenAccum = 0;
        this.sirenHigh = !this.sirenHigh;
        this.audio.playSirenPulse(this.sirenHigh, 1 - this.policeGap / 100);
      }

      if (this.policeGap <= 0) {
        this.triggerEnd('busted');
        return;
      }
    }

    this.audio.updateContinuous(true, this.speed, this.nitroActive);

    // Scroll highway segments
    for (const seg of this.segments) {
      seg.position.z += this.speed * dt;
      if (seg.position.z > SEG_LEN + 20) seg.position.z -= NUM_SEGS * SEG_LEN;
    }

    // Player car animation
    const prevX = this.playerRig.group.position.x;
    this.playerRig.group.position.x = this.playerX;
    const vx = (this.playerX - prevX) / Math.max(dt, 0.001);
    const steerNorm = THREE.MathUtils.clamp(vx / 12, -1, 1);

    this.playerRig.group.rotation.y = THREE.MathUtils.damp(
      this.playerRig.group.rotation.y,
      -steerNorm * 0.22,
      11,
      dt
    );
    this.playerRig.group.rotation.z = THREE.MathUtils.damp(
      this.playerRig.group.rotation.z,
      steerNorm * 0.095,
      11,
      dt
    );
    const targetPitch = this.braking ? 0.072 : this.nitroActive ? -0.045 : this.gassing ? -0.028 : 0;
    this.playerRig.group.rotation.x = THREE.MathUtils.damp(
      this.playerRig.group.rotation.x,
      targetPitch,
      10,
      dt
    );

    const wheelSpin = this.speed * dt * 0.72;
    for (const w of this.playerRig.wheels) w.rotation.x -= wheelSpin;
    for (const pivot of this.playerRig.frontWheelPivots) pivot.rotation.y = -steerNorm * 0.34;
    const tailColor = this.braking ? 0xff1e1e : 0x881337;
    for (const mat of this.playerRig.taillightMats) mat.color.setHex(tailColor);
    for (const glow of this.playerRig.brakeGlowLights) glow.visible = this.braking;

    for (let i = 0; i < this.playerRig.nitroOuterFlames.length; i++) {
      const outer = this.playerRig.nitroOuterFlames[i];
      const inner = this.playerRig.nitroInnerFlames[i];
      outer.visible = this.nitroActive;
      inner.visible = this.nitroActive;
      if (this.nitroActive) {
        outer.scale.set(1, 1, 0.75 + Math.random() * 0.85);
        inner.scale.set(1, 1, 0.7 + Math.random() * 0.7);
      }
    }

    if (this.nitroActive) {
      this.sparkAccum += dt;
      if (this.sparkAccum >= 0.03) {
        this.sparkAccum = 0;
        this.particles.spawnExhaustSpark(this.playerX - 0.42, 0.38, 4.65, 0x38bdf8);
        this.particles.spawnExhaustSpark(this.playerX + 0.42, 0.38, 4.65, 0xfef08a);
      }
    }

    // Dynamic chase camera with FOV kick
    const aspect =
      (this.container.clientWidth || window.innerWidth) /
      Math.max(1, this.container.clientHeight || window.innerHeight);
    const baseFov = aspect < 0.75 ? 68 : 58;
    const desiredFov =
      baseFov +
      (this.nitroActive ? 10 : this.gassing ? 4.5 : THREE.MathUtils.clamp((this.speed - 22) * 0.14, 0, 4));
    if (Math.abs(this.camera.fov - desiredFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    const camY = aspect < 0.75 ? 3.25 : this.mode === 'police' ? 3.2 : 2.8;
    const camZ = aspect < 0.75 ? 9.1 : this.mode === 'police' ? 8.9 : 7.5;
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * 0.45 * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * 0.35 * this.shake : 0;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.5);

    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      this.playerX * 0.7 + shakeX,
      7.5,
      dt
    );
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, camY + shakeY, 5.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(
      this.camera.position.z,
      camZ + (this.nitroActive ? 0.75 : 0),
      5.5,
      dt
    );
    this.camera.rotation.z = THREE.MathUtils.damp(
      this.camera.rotation.z,
      -steerNorm * 0.032,
      6,
      dt
    );
    this._lookTarget.set(this.playerX * 0.45, 1.0, -13);
    this.camera.lookAt(this._lookTarget);

    this.sunLight.position.x = 16 + this.playerX * 0.5;

    // Traffic AI & collisions
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTraffic();
      this.spawnTimer = Math.max(0.55, 1.28 - this.distanceKm * 0.06);
    }

    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
      const pos = t.handle.group.position;
      const moveSpeed = t.oncoming ? this.speed + t.speed * 0.65 : this.speed - t.speed * 0.3;
      pos.z += moveSpeed * dt;
      for (const w of t.handle.wheels) w.rotation.x -= t.speed * dt * 0.65;

      const dz = Math.abs(pos.z - 2.2);
      const dx = Math.abs(pos.x - this.playerX);

      if (dz < t.handle.halfLen + 1.55 && dx < 1.32) {
        this.triggerEnd('crash');
        return;
      }

      if (!t.passed && pos.z > 4.0) {
        t.passed = true;
        if (dx < 2.95) {
          this.combo = Math.min(5, this.combo + 1);
          this.comboTimer = 3.0;
          this.nearMisses += 1;
          const mult = t.oncoming ? 2 : 1;
          const bonus = 50 * this.combo * mult;
          this.score += bonus;
          if (this.mode === 'police') {
            this.policeGap = Math.min(100, this.policeGap + 8);
          }
          this.audio.playNearMiss(this.combo);
          this.emitPopup(
            t.oncoming ? `ONCOMING +${bonus}` : `NEAR MISS +${bonus}`,
            t.oncoming ? 'rose' : 'amber'
          );
        }
      }

      if (pos.z > 20) {
        this.scene.remove(t.handle.group);
        this.traffic.splice(i, 1);
      }
    }

    // Gold coins
    this.coinTimer -= dt;
    if (this.coinTimer <= 0) {
      this.spawnCoin();
      this.coinTimer = 1.12;
    }
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.position.z += this.speed * dt;
      c.rotation.y += dt * 4.5;
      c.position.y = 0.78 + Math.sin(now * 0.006 + i) * 0.08;

      if (Math.abs(c.position.z - 2.2) < 2.25 && Math.abs(c.position.x - this.playerX) < 1.48) {
        this.coinsEarned += 50;
        this.score += 50;
        this.audio.playCoin();
        this.particles.spawnBurst(c.position.x, 0.85, c.position.z, 0xfacc15, 10, 5.2, 0.85, 8);
        this.emitPopup('+50 COINS', 'emerald');
        this.scene.remove(c);
        this.coins.splice(i, 1);
      } else if (c.position.z > 18) {
        this.scene.remove(c);
        this.coins.splice(i, 1);
      }
    }

    // Nitro orbs
    this.orbTimer -= dt;
    if (this.orbTimer <= 0) {
      this.spawnNitroOrb();
      this.orbTimer = 5.4 + Math.random() * 2.5;
    }
    for (let i = this.nitroOrbs.length - 1; i >= 0; i--) {
      const o = this.nitroOrbs[i];
      o.position.z += this.speed * dt;
      o.rotation.y += dt * 3.0;
      o.rotation.x += dt * 1.8;
      o.position.y = 0.9 + Math.sin(now * 0.008 + i) * 0.14;

      if (Math.abs(o.position.z - 2.2) < 2.25 && Math.abs(o.position.x - this.playerX) < 1.48) {
        this.nitro = Math.min(100, this.nitro + 25);
        if (this.nitroActive) {
          this.nitroTimer = Math.min(NITRO_DURATION, this.nitroTimer + 2.5);
        }
        this.audio.playOrb();
        this.particles.spawnBurst(o.position.x, 0.9, o.position.z, 0x38bdf8, 14, 5.8, 0.95, 5);
        this.emitPopup('NITRO +25%', 'cyan');
        this.scene.remove(o);
        this.nitroOrbs.splice(i, 1);
      } else if (o.position.z > 18) {
        this.scene.remove(o);
        this.nitroOrbs.splice(i, 1);
      }
    }

    this.particles.update(dt, this.speed);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateShowroomCamera(dt: number, now: number): void {
    this.audio.updateContinuous(false, 0, false);
    this.orbitAngle += dt * 0.28;

    this.playerRig.group.position.set(0, 0, 2.2);
    this.playerRig.group.rotation.set(0, 0, 0);
    for (const mat of this.playerRig.taillightMats) mat.color.setHex(0x991b1b);
    for (const glow of this.playerRig.brakeGlowLights) glow.visible = false;
    for (const f of this.playerRig.nitroOuterFlames) f.visible = false;
    for (const f of this.playerRig.nitroInnerFlames) f.visible = false;

    const width = this.container.clientWidth || window.innerWidth;
    const isGarage = this.screen === 'garage';
    const radius = width < 640 ? 7.4 : isGarage ? 6.6 : 6.4;

    const camX = Math.sin(this.orbitAngle) * radius;
    const camZ = 2.2 + Math.cos(this.orbitAngle) * radius;
    const camY = 2.15 + Math.sin(now * 0.0007) * 0.2;

    this.camera.position.set(camX, camY, camZ);
    const baseFov =
      width / Math.max(1, this.container.clientHeight || window.innerHeight) < 0.75 ? 64 : 52;
    if (Math.abs(this.camera.fov - baseFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, baseFov, 4, dt);
      this.camera.updateProjectionMatrix();
    }
    this._lookTarget.set(isGarage && width >= 900 ? -1.4 : 0, 0.85, 2.2);
    this.camera.lookAt(this._lookTarget);
  }

  public dispose(): void {
    this.isDisposed = true;
    this.clearScheduledFrame();

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.audio.dispose();
    this.clearEntities();
    for (const seg of this.segments) {
      disposeObjectTree(seg);
    }
    if (this.checkpointGate) disposeObjectTree(this.checkpointGate);
    this.playerRig?.dispose();
    this.policeRig?.dispose();
    this.particles?.dispose();
    this.textures?.dispose();

    this.coinGeo?.dispose();
    this.coinMat?.dispose();
    this.coinRimGeo?.dispose();
    this.coinRimMat?.dispose();
    this.orbGeo?.dispose();
    this.orbMat?.dispose();
    this.orbRingGeo?.dispose();
    this.orbRingMat?.dispose();

    if (this.sharedTrafficAssets) {
      Object.values(this.sharedTrafficAssets).forEach((val) => {
        if (val instanceof THREE.Material) val.dispose();
      });
    }

    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
    }
  }
}
