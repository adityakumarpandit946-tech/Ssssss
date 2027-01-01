import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RacingAudioEngine } from './audio';
import { ColorGradingShader, resolveColorGrade } from './colorGrading';
import { generateProceduralHdriSky, HdriSkyResult } from './hdriSky';
import { SpeedMotionBlurShader } from './motionBlur';
import { ParticlePool } from './particles';
import { createRoadPlanarReflection, RoadPlanarReflection } from './planarReflection';
import { createVolumetricLightRig, VolumetricLightRig } from './volumetricLight';
import {
  createAlpinePineGroup,
  createBranchingTreeGroup,
  createCoinLatheGeometry,
  createCoinStarGeometry,
  createCyberSkyscraperGroup,
  createHighwayGantryGroup,
  createPleatedCactusGroup,
  createSculptedMesaGeometry,
  createSculptedPeakGeometry,
  createSnowdriftGeometry,
  createSunsetBuildingGroup,
  createUndulatingTerrainGeometry,
  createWBeamGuardrailGeometry,
} from './procedural';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  BiomeId,
  CHECKPOINT_INTERVAL_M,
  CLAMP_MAX,
  CLAMP_MIN,
  ColorGradePreset,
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
  isTruck: boolean;
}

interface InstancedPropState {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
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
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !mesh.geometry.userData?.shared) geos.add(mesh.geometry);
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => m && mats.add(m));
    } else if (mesh.material) {
      mats.add(mesh.material);
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

// Procedural geometry builders live in ./procedural.ts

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

  // Dynamic environment references (procedural HDRI sky + volumetric rig + planar reflector)
  private hdriSky: HdriSkyResult | null = null;
  private roadReflection: RoadPlanarReflection | null = null;
  private volumetricLights: VolumetricLightRig | null = null;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private mountainMat!: THREE.MeshStandardMaterial;
  private snowPoints!: THREE.Points;
  private starPoints!: THREE.Points;
  private roadMaterials: THREE.MeshPhysicalMaterial[] = [];

  // Post-processing colour grading & speed motion blur pipeline (GPU browsers)
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private motionBlurPass: ShaderPass | null = null;
  private gradePass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;
  private nitroGradeMix = 0;
  private motionBlurMix = 0;
  private roadScroll = 0;

  // GPU Instanced highway props (single draw call each)
  private reflectorStudsMesh!: THREE.InstancedMesh;
  private reflectorStuds: InstancedPropState[] = [];
  private bollardMarkersMesh!: THREE.InstancedMesh;
  private bollardMarkers: InstancedPropState[] = [];
  private scatterMesh!: THREE.InstancedMesh;
  private scatterProps: InstancedPropState[] = [];
  private readonly _instDummy = new THREE.Object3D();
  private readonly _instColor = new THREE.Color();

  private segments: THREE.Group[] = [];
  private traffic: TrafficEntry[] = [];
  private coins: THREE.Mesh[] = [];
  private nitroOrbs: THREE.Mesh[] = [];
  private checkpointGate: THREE.Group | null = null;
  private coinGeo!: THREE.LatheGeometry;
  private coinMat!: THREE.MeshPhysicalMaterial;
  private coinRimGeo!: THREE.TorusGeometry;
  private coinRimMat!: THREE.MeshPhysicalMaterial;
  private coinEmblemGeo!: THREE.ExtrudeGeometry;
  private orbGeo!: THREE.SphereGeometry;
  private orbMat!: THREE.MeshPhysicalMaterial;
  private orbCoreGeo!: THREE.OctahedronGeometry;
  private orbCoreMat!: THREE.MeshBasicMaterial;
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
  private colorGradePreset: ColorGradePreset = 'auto';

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
    initialGrade: ColorGradePreset,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.selectedCarId = initialCarId;
    this.mode = initialMode;
    this.biomeId = initialBiome;
    this.colorGradePreset = initialGrade;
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
    this.scene.fog = new THREE.FogExp2(initialVis.fogColor, initialVis.fogDensity);

    // Procedural HDRI equirectangular sky & pre-filtered PMREM IBL reflections
    this.hdriSky = generateProceduralHdriSky(this.renderer, this.biomeId);
    this.scene.background = this.hdriSky.equirectTexture;
    this.scene.environment = this.hdriSky.envMap;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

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
    this.sunLight.position.set(16, 26, -24);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.radius = 4.5;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 85;
    const sdX = 16;
    const sdZ = 26;
    this.sunLight.shadow.camera.left = -sdX;
    this.sunLight.shadow.camera.right = sdX;
    this.sunLight.shadow.camera.top = sdZ;
    this.sunLight.shadow.camera.bottom = -sdZ;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.target.position.set(0, 0, -4);
    this.scene.add(this.sunLight.target);
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(initialVis.rimColor, initialVis.rimIntensity);
    this.rimLight.position.set(-14, 10, 22);
    this.scene.add(this.rimLight);

    // Shared traffic full-PBR materials (paired with cached high-poly vehicle geometries)
    this.sharedTrafficAssets = {
      shadowTex: this.textures.contactShadowMap,
      tireMat: new THREE.MeshStandardMaterial({
        color: 0x141c2b,
        normalMap: this.textures.vehicle.tireTreadNormalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: this.textures.vehicle.tireRoughnessMap,
        roughness: 1.0,
        metalness: 0.05,
      }),
      glassMat: new THREE.MeshPhysicalMaterial({
        color: 0x091122,
        roughness: 0.04,
        metalness: 0.94,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        ior: 1.52,
        envMapIntensity: 1.45,
      }),
      trimMat: new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.66,
        metalness: 0.3,
      }),
      rimMat: new THREE.MeshPhysicalMaterial({
        color: 0xcbd5e1,
        normalMap: this.textures.vehicle.metalBrushedNormalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughness: 0.18,
        metalness: 0.94,
        anisotropy: 0.52,
        envMapIntensity: 1.4,
      }),
      brakeMat: new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: this.textures.vehicle.brakeRotorMap,
        normalMap: this.textures.vehicle.brakeRotorNormalMap,
        metalnessMap: this.textures.vehicle.brakeRotorMetalnessMap,
        roughness: 0.36,
        metalness: 1.0,
      }),
      caliperMat: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.55 }),
      headMat: new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
      tailMat: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      cargoMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.48, metalness: 0.18 }),
      chromeMat: new THREE.MeshPhysicalMaterial({
        color: 0xf1f5f9,
        normalMap: this.textures.vehicle.metalBrushedNormalMap,
        roughness: 0.12,
        metalness: 0.98,
        anisotropy: 0.62,
        envMapIntensity: 1.55,
      }),
    };

    // High-poly sculpted collectible geometries & full-PBR materials
    this.coinGeo = createCoinLatheGeometry();
    this.coinMat = new THREE.MeshPhysicalMaterial({
      color: 0xfacc15,
      normalMap: this.textures.vehicle.metalBrushedNormalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      metalness: 0.96,
      roughness: 0.12,
      anisotropy: 0.68,
      emissive: 0xca8a04,
      emissiveIntensity: 0.45,
      envMapIntensity: 1.5,
    });
    this.coinRimGeo = new THREE.TorusGeometry(0.44, 0.046, 14, 40);
    this.coinRimMat = new THREE.MeshPhysicalMaterial({
      color: 0xfef08a,
      metalness: 0.98,
      roughness: 0.08,
      clearcoat: 0.8,
      envMapIntensity: 1.55,
    });
    this.coinEmblemGeo = createCoinStarGeometry();

    this.orbGeo = new THREE.SphereGeometry(0.36, 32, 24);
    this.orbMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      metalness: 0.35,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.85,
      iridescenceIOR: 1.45,
      ior: 1.5,
      emissive: 0x0284c7,
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.9,
    });
    this.orbCoreGeo = new THREE.OctahedronGeometry(0.18, 1);
    this.orbCoreMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
    this.orbRingGeo = new THREE.TorusGeometry(0.55, 0.036, 12, 36);
    this.orbRingMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.9,
    });

    // Player car (lofted body + carbon/tread/rotor CanvasTextures)
    this.playerRig = buildPlayerVehicle(
      getCarSpec(this.selectedCarId),
      this.textures.contactShadowMap,
      this.textures.vehicle
    );
    this.playerRig.group.position.set(this.playerX, 0, 2.2);
    this.playerRig.headlightBeams.forEach((b) => {
      b.visible = initialVis.showHeadlights;
    });
    this.scene.add(this.playerRig.group);

    // Police cruiser (hidden unless Police Chase mode active)
    this.policeRig = buildPoliceVehicle(this.textures.contactShadowMap, this.textures.vehicle);
    this.policeRig.group.visible = false;
    this.scene.add(this.policeRig.group);

    // Pooled particle effects (GPU InstancedMesh)
    this.particles = new ParticlePool(160);
    this.scene.add(this.particles.mesh);

    // Global GPU-instanced highway reflector studs, marker bollards & biome scatter props
    this.initGpuInstancedProps();
    this.applyBiomeToInstancedProps();

    // Volumetric crepuscular horizon god-rays + twin 3D LED headlight haze cones
    this.volumetricLights = createVolumetricLightRig(this.biomeId);
    this.scene.add(this.volumetricLights.group);

    // Translucent Fresnel planar road reflection (GPU browsers)
    if (!this.isSoftwareGl) {
      this.roadReflection = createRoadPlanarReflection(this.biomeId);
      this.scene.add(this.roadReflection.mesh);
    }

    // Build initial highway segments for the selected biome & mode
    this.rebuildSegments();

    // Post-processing: Render -> Selective Bloom -> Radial Speed Motion Blur -> Colour Grading -> Output
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
        0.34,
        0.42,
        0.78
      );
      this.composer.addPass(this.bloomPass);

      this.motionBlurPass = new ShaderPass(SpeedMotionBlurShader);
      this.composer.addPass(this.motionBlurPass);

      this.gradePass = new ShaderPass(ColorGradingShader);
      this.composer.addPass(this.gradePass);

      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);

      this.renderer.compile(this.scene, this.camera);
    }

    this.applyColorGrade();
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
      roughness: 0.94,
      metalness: 0.03,
      fog: true,
    });
    const peaks = [
      { x: -120, r: 46, h: 48, z: -158, seed: 1.1 },
      { x: -72, r: 38, h: 36, z: -162, seed: 2.7 },
      { x: -34, r: 28, h: 24, z: -166, seed: 4.3 },
      { x: 36, r: 30, h: 26, z: -165, seed: 5.9 },
      { x: 78, r: 42, h: 40, z: -160, seed: 7.2 },
      { x: 126, r: 48, h: 52, z: -156, seed: 8.8 },
    ];
    peaks.forEach((p) => {
      const mountain = new THREE.Mesh(
        createSculptedPeakGeometry(p.r, p.h, p.seed),
        this.mountainMat
      );
      mountain.position.set(p.x, p.h / 2 - 4, p.z);
      mountain.rotation.y = p.x * 0.1;
      this.scene.add(mountain);
    });
  }

  private applyBiomeAtmosphere(): void {
    const vis = BIOME_VISUALS[this.biomeId];
    (this.scene.fog as THREE.FogExp2).color.setHex(vis.fogColor);
    (this.scene.fog as THREE.FogExp2).density = vis.fogDensity;

    // Regenerate procedural HDRI sky & PMREM IBL reflections for the active biome
    const prevSky = this.hdriSky;
    this.hdriSky = generateProceduralHdriSky(this.renderer, this.biomeId);
    this.scene.background = this.hdriSky.equirectTexture;
    this.scene.environment = this.hdriSky.envMap;
    prevSky?.dispose();

    this.roadReflection?.setBiome(this.biomeId);
    this.volumetricLights?.setBiome(this.biomeId);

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

    if (this.reflectorStudsMesh) {
      this.applyBiomeToInstancedProps();
    }

    this.applyColorGrade();
  }

  private applyColorGrade(): void {
    const profile = resolveColorGrade(this.biomeId, this.colorGradePreset);
    // Software WebGL fallback keeps calibrated exposure without multi-pass shader cost
    if (!this.gradePass || !this.bloomPass) {
      if (this.renderer) {
        this.renderer.toneMappingExposure = 1.08 * profile.exposure;
      }
      return;
    }

    this.renderer.toneMappingExposure = 1.04;
    const u = this.gradePass.uniforms;
    u.uExposure.value = profile.exposure;
    u.uContrast.value = profile.contrast;
    u.uSaturation.value = profile.saturation;
    u.uTemperature.value = profile.temperature;
    u.uTint.value = profile.tint;
    u.uLift.value.set(profile.lift[0], profile.lift[1], profile.lift[2]);
    u.uGamma.value.set(profile.gamma[0], profile.gamma[1], profile.gamma[2]);
    u.uGain.value.set(profile.gain[0], profile.gain[1], profile.gain[2]);
    u.uVignetteStrength.value = profile.vignetteStrength;
    u.uVignetteSoftness.value = profile.vignetteSoftness;
    u.uGrain.value = profile.grain;

    this.bloomPass.strength = profile.bloomStrength;
    this.bloomPass.threshold = profile.bloomThreshold;
    this.bloomPass.radius = profile.bloomRadius;
  }

  private initGpuInstancedProps(): void {
    // 1. Highway raised cat-eye reflector studs (84 instances = 1 draw call)
    const studGeo = new THREE.BoxGeometry(0.16, 0.045, 0.24);
    const studMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const studCount = 84;
    this.reflectorStudsMesh = new THREE.InstancedMesh(studGeo, studMat, studCount);
    this.reflectorStudsMesh.frustumCulled = false;
    this.reflectorStuds = [];
    const studCols = [-ROAD_WIDTH / 2 + 0.18, -1.35, 1.35, ROAD_WIDTH / 2 - 0.18];
    const rows = studCount / studCols.length;
    for (let r = 0; r < rows; r++) {
      const z = -112 + r * 6.5;
      studCols.forEach((x) => {
        this.reflectorStuds.push({ x, y: 0.025, z, sx: 1, sy: 1, sz: 1, rotY: 0 });
      });
    }
    this.syncInstancedTransforms(this.reflectorStudsMesh, this.reflectorStuds);
    this.scene.add(this.reflectorStudsMesh);

    // 2. Roadside angled reflective bollard markers (42 instances = 1 draw call)
    const bollardGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.92, 10);
    const bollardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.45,
      emissive: 0x1e293b,
      emissiveIntensity: 0.35,
    });
    const bollardCount = 42;
    this.bollardMarkersMesh = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCount);
    this.bollardMarkersMesh.castShadow = !this.isSoftwareGl;
    this.bollardMarkersMesh.frustumCulled = false;
    this.bollardMarkers = [];
    for (let i = 0; i < bollardCount / 2; i++) {
      const z = -116 + i * 6.6;
      this.bollardMarkers.push({ x: -(ROAD_WIDTH / 2 + 0.52), y: 0.46, z, sx: 1, sy: 1, sz: 1, rotY: 0 });
      this.bollardMarkers.push({ x: ROAD_WIDTH / 2 + 0.52, y: 0.46, z, sx: 1, sy: 1, sz: 1, rotY: 0 });
    }
    this.syncInstancedTransforms(this.bollardMarkersMesh, this.bollardMarkers);
    this.scene.add(this.bollardMarkersMesh);

    // 3. Biome-aware roadside boulders/shrubs/ice-crystals scatter (96 instances = 1 draw call)
    const scatterGeo = new THREE.DodecahedronGeometry(0.45, 1);
    const scatterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.06,
    });
    const scatterCount = 96;
    this.scatterMesh = new THREE.InstancedMesh(scatterGeo, scatterMat, scatterCount);
    this.scatterMesh.castShadow = !this.isSoftwareGl;
    this.scatterMesh.receiveShadow = true;
    this.scatterMesh.frustumCulled = false;
    this.scatterProps = [];
    for (let i = 0; i < scatterCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = ROAD_WIDTH / 2 + 2.8 + Math.random() * 14.5;
      const z = -124 + Math.random() * 146;
      const baseScale = 0.68 + Math.random() * 0.92;
      this.scatterProps.push({
        x: side * dist,
        y: 0.16 * baseScale,
        z,
        sx: baseScale * (0.85 + Math.random() * 0.45),
        sy: baseScale * (0.55 + Math.random() * 0.55),
        sz: baseScale * (0.85 + Math.random() * 0.45),
        rotY: Math.random() * Math.PI * 2,
      });
    }
    this.syncInstancedTransforms(this.scatterMesh, this.scatterProps);
    this.scene.add(this.scatterMesh);
  }

  private syncInstancedTransforms(mesh: THREE.InstancedMesh, items: InstancedPropState[]): void {
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      this._instDummy.position.set(p.x, p.y, p.z);
      this._instDummy.rotation.set(0, p.rotY, 0);
      this._instDummy.scale.set(p.sx, p.sy, p.sz);
      this._instDummy.updateMatrix();
      mesh.setMatrixAt(i, this._instDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }

  private applyBiomeToInstancedProps(): void {
    // Color cat-eye reflector studs per mode/biome
    for (let i = 0; i < this.reflectorStuds.length; i++) {
      const colIdx = i % 4;
      if (this.biomeId === 'night') {
        this._instColor.setHex(colIdx === 0 || colIdx === 3 ? 0x22d3ee : 0xf472b6);
      } else if (this.mode === 'twoway' && colIdx === 1) {
        this._instColor.setHex(0xef4444);
      } else {
        this._instColor.setHex(colIdx === 0 || colIdx === 3 ? 0xf8fafc : 0xfacc15);
      }
      this.reflectorStudsMesh.setColorAt(i, this._instColor);
    }
    if (this.reflectorStudsMesh.instanceColor) {
      this.reflectorStudsMesh.instanceColor.needsUpdate = true;
    }

    // Color bollard markers per biome
    const bollardMat = this.bollardMarkersMesh.material as THREE.MeshStandardMaterial;
    bollardMat.emissive.setHex(
      this.biomeId === 'night' ? 0x0284c7 : this.biomeId === 'snow' ? 0x60a5fa : 0x78350f
    );
    bollardMat.emissiveIntensity = this.biomeId === 'night' ? 0.9 : 0.25;
    for (let i = 0; i < this.bollardMarkers.length; i++) {
      const isLeft = i % 2 === 0;
      if (this.biomeId === 'night') {
        this._instColor.setHex(isLeft ? 0x22d3ee : 0xf472b6);
      } else if (this.biomeId === 'snow') {
        this._instColor.setHex(isLeft ? 0xe0f2fe : 0xf97316);
      } else {
        this._instColor.setHex(isLeft ? 0xfbbf24 : 0xf8fafc);
      }
      this.bollardMarkersMesh.setColorAt(i, this._instColor);
    }
    if (this.bollardMarkersMesh.instanceColor) {
      this.bollardMarkersMesh.instanceColor.needsUpdate = true;
    }

    // Color scatter boulders/shrubs/ice-crystals with subtle per-instance tint variation
    const palette =
      this.biomeId === 'desert'
        ? [0xb45309, 0x9a3412, 0xc26d3a, 0xd97706]
        : this.biomeId === 'snow'
          ? [0xe2e8f0, 0xcbd5e1, 0xbfdbfe, 0xf8fafc]
          : this.biomeId === 'night'
            ? [0x1e293b, 0x334155, 0x0e7490, 0x4c1d95]
            : [0x166534, 0x15803d, 0x475569, 0x3f6212];
    for (let i = 0; i < this.scatterProps.length; i++) {
      this._instColor.setHex(palette[i % palette.length]);
      this._instColor.offsetHSL(0, 0, (Math.sin(i * 1.7) * 0.06));
      this.scatterMesh.setColorAt(i, this._instColor);
    }
    if (this.scatterMesh.instanceColor) {
      this.scatterMesh.instanceColor.needsUpdate = true;
    }
  }

  private scrollGpuInstancedProps(dz: number): void {
    const scrollWrap = (mesh: THREE.InstancedMesh, items: InstancedPropState[], minZ: number, maxZ: number) => {
      const span = maxZ - minZ;
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        p.z += dz;
        if (p.z > maxZ) p.z -= span;
        this._instDummy.position.set(p.x, p.y, p.z);
        this._instDummy.rotation.set(0, p.rotY, 0);
        this._instDummy.scale.set(p.sx, p.sy, p.sz);
        this._instDummy.updateMatrix();
        mesh.setMatrixAt(i, this._instDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    scrollWrap(this.reflectorStudsMesh, this.reflectorStuds, -112, 24.5);
    scrollWrap(this.bollardMarkersMesh, this.bollardMarkers, -116, 22.6);
    scrollWrap(this.scatterMesh, this.scatterProps, -124, 22);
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

    // Full PBR asphalt with tangent-space normals, roughness map & biome-aware wet clearcoat
    const roadMat = new THREE.MeshPhysicalMaterial({
      map: roadTex,
      roughnessMap: this.textures.asphaltRoughnessMap,
      normalMap: this.textures.asphaltNormalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: vis.roadTint,
      roughness: this.biomeId === 'night' ? 0.56 : vis.roadRoughness,
      metalness: this.biomeId === 'night' ? 0.32 : 0.06,
      clearcoat: this.biomeId === 'night' ? 0.86 : this.biomeId === 'snow' ? 0.28 : 0.0,
      clearcoatRoughness: this.biomeId === 'night' ? 0.14 : 0.38,
      envMapIntensity: this.biomeId === 'night' ? 1.35 : 0.85,
    });
    this.roadMaterials.push(roadMat);

    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, SEG_LEN), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    seg.add(road);

    const walkMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalkMap,
      normalMap: this.textures.sidewalkNormalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      color:
        this.biomeId === 'desert'
          ? 0xd6b48c
          : this.biomeId === 'snow'
            ? 0xdbeafe
            : this.biomeId === 'night'
              ? 0x334155
              : 0xffffff,
      roughness: 0.9,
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
      normalMap: this.textures.groundNormalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: this.textures.groundRoughnessMap,
      color: this.biomeId === 'night' ? 0x1e293b : 0xffffff,
      roughness: this.biomeId === 'snow' ? 0.78 : 1.0,
      metalness: 0.0,
    });

    const railMat = new THREE.MeshPhysicalMaterial({
      color: this.biomeId === 'desert' ? 0xb45309 : this.biomeId === 'night' ? 0x38bdf8 : 0xcbd5e1,
      normalMap: this.textures.vehicle.metalBrushedNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      metalness: 0.84,
      roughness: 0.28,
      anisotropy: 0.45,
      emissive: this.biomeId === 'night' ? 0x0284c7 : 0x000000,
      emissiveIntensity: this.biomeId === 'night' ? 0.48 : 0,
      envMapIntensity: 1.25,
    });
    const poleMat = new THREE.MeshStandardMaterial({
      color: this.biomeId === 'desert' ? 0x78350f : 0x334155,
      normalMap: this.textures.vehicle.metalBrushedNormalMap,
      metalness: this.biomeId === 'desert' ? 0.12 : 0.74,
      roughness: 0.42,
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

    const terrainAmp = this.biomeId === 'desert' ? 2.4 : this.biomeId === 'snow' ? 1.9 : 1.1;

    [-1, 1].forEach((side) => {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.18, SEG_LEN), walkMat);
      walk.position.set(side * (ROAD_WIDTH / 2 + 1.15), 0.09, 0);
      walk.receiveShadow = true;
      seg.add(walk);

      // Undulating procedural roadside terrain strip (seamless Z periodicity)
      const terrain = new THREE.Mesh(
        createUndulatingTerrainGeometry(62, SEG_LEN, side, seedIndex * 0.4, terrainAmp),
        groundMat
      );
      terrain.position.set(side * (ROAD_WIDTH / 2 + 33.2), -0.02, 0);
      terrain.receiveShadow = true;
      seg.add(terrain);

      // Sculpted W-beam steel guardrail + GPU-instanced posts (1 draw call per side)
      const rail = new THREE.Mesh(createWBeamGuardrailGeometry(SEG_LEN), railMat);
      rail.position.set(side * (ROAD_WIDTH / 2 + 0.18), 0.66, 0);
      rail.castShadow = !this.isSoftwareGl;
      rail.receiveShadow = true;
      if (side < 0) rail.rotation.y = Math.PI;
      seg.add(rail);

      const postCount = Math.floor(SEG_LEN / 8);
      const postsMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.06, 0.072, 0.78, 12),
        poleMat,
        postCount
      );
      postsMesh.castShadow = !this.isSoftwareGl;
      let pIdx = 0;
      for (let pz = -SEG_LEN / 2 + 2; pz < SEG_LEN / 2 && pIdx < postCount; pz += 8) {
        this._instDummy.position.set(side * (ROAD_WIDTH / 2 + 0.24), 0.39, pz);
        this._instDummy.rotation.set(0, 0, 0);
        this._instDummy.scale.set(1, 1, 1);
        this._instDummy.updateMatrix();
        postsMesh.setMatrixAt(pIdx++, this._instDummy.matrix);
      }
      postsMesh.instanceMatrix.needsUpdate = true;
      postsMesh.computeBoundingSphere();
      seg.add(postsMesh);

      if (this.biomeId === 'sunset') {
        this.populateSunsetSide(seg, side, seedIndex);
      } else if (this.biomeId === 'desert') {
        this.populateDesertSide(seg, side, seedIndex);
      } else if (this.biomeId === 'snow') {
        this.populateSnowSide(seg, side, seedIndex);
      } else {
        this.populateNightSide(seg, side, seedIndex);
      }

      // Sculpted curved gooseneck streetlamps
      for (let tz = -SEG_LEN / 2 + 4; tz < SEG_LEN / 2; tz += 16) {
        const baseX = side * (ROAD_WIDTH / 2 + 1.0);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.10, 4.4, 16), poleMat);
        pole.position.set(baseX, 2.2, tz + 6.0);
        seg.add(pole);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.28, 14), poleMat);
        collar.position.set(baseX, 0.14, tz + 6.0);
        seg.add(collar);

        const armCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(baseX, 4.35, tz + 6.0),
          new THREE.Vector3(baseX - side * 0.16, 4.92, tz + 6.0),
          new THREE.Vector3(baseX - side * 0.78, 5.05, tz + 6.0),
          new THREE.Vector3(baseX - side * 1.16, 4.86, tz + 6.0),
        ]);
        const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 16, 0.048, 10, false), poleMat);
        seg.add(arm);

        const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.14, 16), poleMat);
        hood.position.set(baseX - side * 1.16, 4.80, tz + 6.0);
        seg.add(hood);

        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), lampMat);
        lamp.scale.set(1.1, 0.55, 1.1);
        lamp.position.set(baseX - side * 1.16, 4.72, tz + 6.0);
        seg.add(lamp);
      }
    });

    // Procedural overhead highway truss sign gantry (every 3rd segment on daytime biomes)
    if (this.biomeId !== 'night' && seedIndex % 3 === 1) {
      const gantry = createHighwayGantryGroup(
        ROAD_WIDTH,
        this.textures.highwaySignMaps[this.biomeId],
        poleMat,
        walkMat,
        lampMat,
        !this.isSoftwareGl
      );
      seg.add(gantry);
    }

    // Night Neon curved overhead arch + cyber sign gantry
    if (this.biomeId === 'night' && seedIndex % 2 === 0) {
      const archColor = seedIndex % 4 === 0 ? 0x22d3ee : 0xf472b6;
      const archMat = new THREE.MeshBasicMaterial({ color: archColor });
      const archGroup = new THREE.Group();
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.34, metalness: 0.82 });
      const halfSpan = ROAD_WIDTH / 2 + 0.9;

      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-halfSpan, 0, 0),
        new THREE.Vector3(-halfSpan, 5.1, 0),
        new THREE.Vector3(-halfSpan * 0.55, 6.45, 0),
        new THREE.Vector3(halfSpan * 0.55, 6.45, 0),
        new THREE.Vector3(halfSpan, 5.1, 0),
        new THREE.Vector3(halfSpan, 0, 0),
      ]);
      const archFrame = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 36, 0.22, 12, false), darkMat);
      archGroup.add(archFrame);

      const neonCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-halfSpan + 0.22, 0.5, 0.08),
        new THREE.Vector3(-halfSpan + 0.22, 4.95, 0.08),
        new THREE.Vector3(-halfSpan * 0.52, 6.18, 0.08),
        new THREE.Vector3(halfSpan * 0.52, 6.18, 0.08),
        new THREE.Vector3(halfSpan - 0.22, 4.95, 0.08),
        new THREE.Vector3(halfSpan - 0.22, 0.5, 0.08),
      ]);
      const neonStrip = new THREE.Mesh(new THREE.TubeGeometry(neonCurve, 36, 0.075, 10, false), archMat);
      archGroup.add(neonStrip);

      if (seedIndex % 4 === 0) {
        const signGantry = createHighwayGantryGroup(
          ROAD_WIDTH,
          this.textures.highwaySignMaps.night,
          darkMat,
          walkMat,
          archMat,
          false
        );
        signGantry.position.z = -12;
        archGroup.add(signGantry);
      }

      seg.add(archGroup);
    }

    return seg;
  }

  private populateSunsetSide(seg: THREE.Group, side: number, seedIndex: number): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b3a19, roughness: 0.96, metalness: 0.0 });
    const foliageMats = [
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.84 }),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.82 }),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.8 }),
    ];
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92, metalness: 0.04 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.34, metalness: 0.78 });

    for (let i = 0; i < 3; i++) {
      const hz = -SEG_LEN / 2 + 5.5 + i * 10.5;
      const hash = Math.abs(seedIndex * 13 + i * 7 + (side > 0 ? 3 : 0));
      const hH = 3.8 + (hash % 4) * 0.9;
      const hW = 4.6 + (hash % 3) * 0.7;
      const hD = 6.2;
      const facadeMap = this.textures.facadeMaps[hash % this.textures.facadeMaps.length];
      const roofCol = ROOF_COLORS[hash % ROOF_COLORS.length];
      const hx = side * (ROAD_WIDTH / 2 + 7.2);

      // Full PBR facade (rough matte stucco vs glossy recessed glass windows)
      const facadeMat = new THREE.MeshStandardMaterial({
        map: facadeMap,
        normalMap: this.textures.facadeNormalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: this.textures.facadeRoughnessMap,
        roughness: 1.0,
        metalness: 0.14,
      });
      const roofMat = new THREE.MeshStandardMaterial({ color: roofCol, roughness: 0.86 });
      const awningMat = new THREE.MeshStandardMaterial({
        color: side > 0 ? 0xe11d48 : 0x2563eb,
        roughness: 0.62,
      });

      const building = createSunsetBuildingGroup(
        hW,
        hH,
        hD,
        side,
        facadeMat,
        roofMat,
        plinthMat,
        awningMat,
        metalMat
      );
      building.position.set(hx, 0, hz);
      seg.add(building);
    }

    for (let tz = -SEG_LEN / 2 + 3.5; tz < SEG_LEN / 2; tz += 16) {
      const tree = createBranchingTreeGroup(seedIndex * 5 + tz + side, trunkMat, foliageMats, side);
      tree.position.set(side * (ROAD_WIDTH / 2 + 2.65), 0, tz);
      seg.add(tree);
    }
  }

  private populateDesertSide(seg: THREE.Group, side: number, seedIndex: number): void {
    const rockMatA = new THREE.MeshStandardMaterial({
      color: 0xa14f2a,
      normalMap: this.textures.groundNormalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.96,
      metalness: 0.02,
    });
    const rockMatB = new THREE.MeshStandardMaterial({
      color: 0xc26d3a,
      normalMap: this.textures.groundNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.94,
      metalness: 0.02,
    });
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x2f6d34, roughness: 0.84 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.55 });

    for (let i = 0; i < 2; i++) {
      const mz = -SEG_LEN / 2 + 8 + i * 16;
      const hash = Math.abs(seedIndex * 11 + i * 5 + (side > 0 ? 4 : 0));
      const baseH = 4.2 + (hash % 4) * 1.4;
      const baseR = 4.0 + (hash % 3) * 1.1;
      const mx = side * (ROAD_WIDTH / 2 + 9.2 + (hash % 3));

      const mesa = new THREE.Mesh(
        createSculptedMesaGeometry(baseR * 0.72, baseR, baseH, hash),
        hash % 2 === 0 ? rockMatA : rockMatB
      );
      mesa.position.set(mx, baseH / 2 - 0.1, mz);
      mesa.rotation.y = hash * 0.6;
      seg.add(mesa);

      const cap = new THREE.Mesh(
        createSculptedMesaGeometry(baseR * 0.56, baseR * 0.76, 1.35, hash + 3.1),
        rockMatB
      );
      cap.position.set(mx, baseH + 0.52, mz);
      cap.rotation.y = hash * 0.6;
      seg.add(cap);
    }

    // Multi-ribbed pleated procedural Saguaro cacti with blossom buds
    for (let tz = -SEG_LEN / 2 + 4; tz < SEG_LEN / 2; tz += 10) {
      const cx = side * (ROAD_WIDTH / 2 + 3.2 + (Math.abs(seedIndex + tz) % 2) * 1.1);
      const cactus = createPleatedCactusGroup(seedIndex * 3 + tz, cactusMat, flowerMat);
      cactus.position.set(cx, 0, tz);
      cactus.rotation.y = (seedIndex + tz) * 0.7;
      seg.add(cactus);
    }
  }

  private populateSnowSide(seg: THREE.Group, side: number, seedIndex: number): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1a, roughness: 0.96 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x164e3b, roughness: 0.86 });
    const snowMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      normalMap: this.textures.groundNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.56,
      sheen: 0.35,
      sheenColor: new THREE.Color(0xe0f2fe),
    });

    for (let i = 0; i < 2; i++) {
      const dz = -SEG_LEN / 2 + 8 + i * 16;
      const hash = Math.abs(seedIndex * 9 + i * 3 + (side > 0 ? 1 : 0));
      const drift = new THREE.Mesh(
        createSnowdriftGeometry(3.2 + (hash % 3) * 0.8, hash),
        snowMat
      );
      drift.scale.set(1.35, 0.92, 1.55);
      drift.position.set(side * (ROAD_WIDTH / 2 + 9.0), 0.35, dz);
      seg.add(drift);
    }

    // Multi-tier drooping scalloped alpine pines with layered snow caps
    for (let tz = -SEG_LEN / 2 + 3.5; tz < SEG_LEN / 2; tz += 10.5) {
      const px = side * (ROAD_WIDTH / 2 + 3.1 + (Math.abs(seedIndex + Math.floor(tz)) % 2) * 1.4);
      const pine = createAlpinePineGroup(seedIndex * 3 + tz, trunkMat, pineMat, snowMat);
      pine.position.set(px, 0, tz);
      seg.add(pine);
    }
  }

  private populateNightSide(seg: THREE.Group, side: number, seedIndex: number): void {
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      normalMap: this.textures.vehicle.metalBrushedNormalMap,
      roughness: 0.34,
      metalness: 0.78,
    });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const neonPalette = [0x22d3ee, 0xf472b6, 0xa78bfa];

    for (let i = 0; i < 3; i++) {
      const bz = -SEG_LEN / 2 + 5.5 + i * 10.5;
      const hash = Math.abs(seedIndex * 17 + i * 5 + (side > 0 ? 2 : 0));
      const h = 11 + (hash % 5) * 3.4;
      const w = 5.2 + (hash % 3) * 0.9;
      const d = 7.2;
      const bx = side * (ROAD_WIDTH / 2 + 8.0);
      const towerMap = this.textures.nightTowerMaps[hash % this.textures.nightTowerMaps.length];
      const neonMat = new THREE.MeshBasicMaterial({ color: neonPalette[hash % neonPalette.length] });

      // Full PBR curtain-wall skyscraper (reflective glass panes vs matte mullions)
      const towerMat = new THREE.MeshPhysicalMaterial({
        map: towerMap,
        normalMap: this.textures.nightTowerNormalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: this.textures.nightTowerRoughnessMap,
        emissiveMap: towerMap,
        emissive: 0xffffff,
        emissiveIntensity: 0.78,
        roughness: 1.0,
        metalness: 0.78,
        clearcoat: 0.65,
        envMapIntensity: 1.25,
      });

      const skyscraper = createCyberSkyscraperGroup(
        w,
        h,
        d,
        side,
        hash % 2 === 0,
        towerMat,
        trimMat,
        neonMat,
        beaconMat
      );
      skyscraper.position.set(bx, 0, bz);
      seg.add(skyscraper);
    }
  }

  private ensureCheckpointGate(): THREE.Group {
    if (this.checkpointGate) return this.checkpointGate;
    const g = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.28 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const bannerMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    [-1, 1].forEach((side) => {
      const px = side * (ROAD_WIDTH / 2 + 0.55);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.45, 20), poleMat);
      base.position.set(px, 0.225, 0);
      g.add(base);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 6.2, 20), poleMat);
      post.position.set(px, 3.1, 0);
      g.add(post);

      const strip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.7, 14), glowMat);
      strip.position.set(px - side * 0.24, 3.0, 0);
      g.add(strip);
    });

    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-(ROAD_WIDTH / 2 + 0.55), 5.6, 0),
      new THREE.Vector3(-ROAD_WIDTH * 0.28, 6.35, 0),
      new THREE.Vector3(ROAD_WIDTH * 0.28, 6.35, 0),
      new THREE.Vector3(ROAD_WIDTH / 2 + 0.55, 5.6, 0),
    ]);
    const archBeam = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.34, 14, false), poleMat);
    g.add(archBeam);

    const beamGlow = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.11, 10, false), glowMat);
    beamGlow.position.y = -0.34;
    g.add(beamGlow);

    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH + 0.3, 5.5), bannerMat);
    curtain.position.set(0, 2.75, 0);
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
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(width / 2)),
        Math.max(1, Math.floor(height / 2))
      );
    }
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

  public setColorGrade(preset: ColorGradePreset): void {
    if (this.colorGradePreset === preset) return;
    this.colorGradePreset = preset;
    this.applyColorGrade();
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
      isTruck: type === 'truck',
    });
  }

  private spawnCoin(): void {
    const laneX = LANES[Math.floor(Math.random() * 3)];
    const coinGroup = new THREE.Mesh(this.coinGeo, this.coinMat);
    const rim = new THREE.Mesh(this.coinRimGeo, this.coinRimMat);
    coinGroup.add(rim);
    const emblem = new THREE.Mesh(this.coinEmblemGeo, this.coinRimMat);
    coinGroup.add(emblem);
    coinGroup.position.set(laneX, 0.78, -96);
    this.scene.add(coinGroup);
    this.coins.push(coinGroup);
  }

  private spawnNitroOrb(): void {
    const laneX = LANES[Math.floor(Math.random() * 3)];
    const orb = new THREE.Mesh(this.orbGeo, this.orbMat);
    const core = new THREE.Mesh(this.orbCoreGeo, this.orbCoreMat);
    orb.add(core);
    const ringA = new THREE.Mesh(this.orbRingGeo, this.orbRingMat);
    ringA.rotation.x = Math.PI / 5;
    orb.add(ringA);
    const ringB = new THREE.Mesh(this.orbRingGeo, this.orbRingMat);
    ringB.rotation.y = Math.PI / 2;
    ringB.rotation.x = -Math.PI / 4;
    orb.add(ringB);
    orb.position.set(laneX, 0.88, -100);
    this.scene.add(orb);
    this.nitroOrbs.push(orb);
  }

  private emitPopup(text: string, tone: EventPopupMessage['tone']): void {
    this.callbacks.onEventPopup({ id: this.eventSeq++, text, tone });
  }

  private emitHud(): void {
    const distMeters = Math.floor(this.distanceKm * 1000);
    const speedKmh = Math.round(this.speed * 3.1);
    const gear =
      speedKmh < 42 ? 1 : speedKmh < 80 ? 2 : speedKmh < 120 ? 3 : speedKmh < 162 ? 4 : speedKmh < 204 ? 5 : 6;
    const trafficBlips = this.traffic
      .filter((t) => t.handle.group.position.z > -90 && t.handle.group.position.z < 12)
      .slice(0, 10)
      .map((t) => ({
        lane: Math.max(-1, Math.min(1, t.handle.group.position.x / 2.7)),
        zNorm: Math.max(0, Math.min(1, (12 - t.handle.group.position.z) / 102)),
        oncoming: t.oncoming,
        isTruck: t.isTruck,
      }));
    this.callbacks.onHudUpdate({
      score: Math.floor(this.score),
      coins: this.coinsEarned,
      distanceMeters: distMeters,
      speedKmh,
      gear,
      playerX: this.playerX,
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
      trafficBlips,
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

    const timeSec = now * 0.001;
    const targetNitroMix = this.running && !this.paused && this.nitroActive ? 1 : 0;
    this.nitroGradeMix = THREE.MathUtils.damp(this.nitroGradeMix, targetNitroMix, 6, dt);

    // Animate volumetric god-rays, headlight cones & planar road reflection ripples
    this.volumetricLights?.update(timeSec, this.playerX, this.nitroGradeMix);
    this.roadReflection?.update(timeSec, this.roadScroll);

    // Dynamic post-process speed motion blur + colour grading (nitro chromatic aberration + bloom kick)
    if (this.gradePass && this.bloomPass && this.composer) {
      const speedNorm = THREE.MathUtils.clamp((this.speed - 24) / 52, 0, 1);
      const targetBlur =
        this.running && !this.paused
          ? speedNorm * 0.38 + (this.gassing ? 0.14 : 0) + (this.nitroActive ? 0.58 : 0)
          : 0;
      this.motionBlurMix = THREE.MathUtils.damp(this.motionBlurMix, targetBlur, 5.5, dt);

      if (this.motionBlurPass) {
        this.motionBlurPass.uniforms.uStrength.value = this.motionBlurMix;
        this.motionBlurPass.uniforms.uTime.value = timeSec;
      }

      const profile = resolveColorGrade(this.biomeId, this.colorGradePreset);
      this.gradePass.uniforms.uTime.value = timeSec;
      this.gradePass.uniforms.uChromaticAberration.value = this.nitroGradeMix * 0.0065;
      this.bloomPass.strength = profile.bloomStrength + this.nitroGradeMix * 0.22;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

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

    // Track shadow-casting sun & target snapped to shadow-map texel grid to prevent shadow swimming
    const texelSize = (16 * 2) / 2048;
    const snappedTargetX = Math.round((this.playerX * 0.5) / texelSize) * texelSize;
    this.sunLight.position.set(16 + snappedTargetX, 26, -24);
    this.sunLight.target.position.set(snappedTargetX, 0, -4);
    this.sunLight.target.updateMatrixWorld();

    // Advance road reflection ripple scroll & GPU-instanced props
    const scrollDz = this.speed * dt;
    this.roadScroll += scrollDz;
    this.scrollGpuInstancedProps(scrollDz);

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
    if (this.reflectorStudsMesh) {
      this.reflectorStudsMesh.geometry.dispose();
      (this.reflectorStudsMesh.material as THREE.Material).dispose();
    }
    if (this.bollardMarkersMesh) {
      this.bollardMarkersMesh.geometry.dispose();
      (this.bollardMarkersMesh.material as THREE.Material).dispose();
    }
    if (this.scatterMesh) {
      this.scatterMesh.geometry.dispose();
      (this.scatterMesh.material as THREE.Material).dispose();
    }
    this.textures?.dispose();

    this.coinGeo?.dispose();
    this.coinMat?.dispose();
    this.coinRimGeo?.dispose();
    this.coinRimMat?.dispose();
    this.coinEmblemGeo?.dispose();
    this.orbGeo?.dispose();
    this.orbMat?.dispose();
    this.orbCoreGeo?.dispose();
    this.orbCoreMat?.dispose();
    this.orbRingGeo?.dispose();
    this.orbRingMat?.dispose();

    if (this.sharedTrafficAssets) {
      Object.values(this.sharedTrafficAssets).forEach((val) => {
        if (val instanceof THREE.Material) val.dispose();
      });
    }

    this.hdriSky?.dispose();
    this.roadReflection?.dispose();
    this.volumetricLights?.dispose();

    if (this.bloomPass) this.bloomPass.dispose();
    if (this.outputPass) this.outputPass.dispose();
    if (this.composer) this.composer.dispose();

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
