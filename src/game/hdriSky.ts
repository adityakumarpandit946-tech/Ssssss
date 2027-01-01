import * as THREE from 'three';
import { BiomeId } from './types';

export interface HdriSkyResult {
  equirectTexture: THREE.DataTexture;
  envMap: THREE.Texture;
  sunDirection: THREE.Vector3;
  dispose: () => void;
}

interface SkyPalette {
  zenith: [number, number, number];
  mid: [number, number, number];
  horizon: [number, number, number];
  ground: [number, number, number];
  sunColor: [number, number, number];
  sunDir: [number, number, number]; // normalized vector pointing toward sun/moon
  sunIntensity: number; // linear HDR peak luminance
  sunSize: number; // angular cosine power
  mieColor: [number, number, number];
  mieStrength: number;
  cloudTint: [number, number, number];
  cloudLit: [number, number, number];
  cloudDensity: number;
  stars: boolean;
  aurora: boolean;
}

const SKY_PALETTES: Record<BiomeId, SkyPalette> = {
  sunset: {
    zenith: [0.05, 0.08, 0.28],
    mid: [0.42, 0.16, 0.44],
    horizon: [1.35, 0.46, 0.18],
    ground: [0.09, 0.08, 0.12],
    sunColor: [4.8, 2.9, 1.35],
    sunDir: [0.0, 0.16, -0.987],
    sunIntensity: 1.35,
    sunSize: 420,
    mieColor: [1.8, 0.72, 0.28],
    mieStrength: 1.05,
    cloudTint: [0.32, 0.15, 0.28],
    cloudLit: [2.1, 0.95, 0.45],
    cloudDensity: 0.46,
    stars: false,
    aurora: false,
  },
  desert: {
    zenith: [0.08, 0.28, 0.85],
    mid: [0.68, 0.46, 0.28],
    horizon: [1.55, 0.95, 0.52],
    ground: [0.38, 0.22, 0.11],
    sunColor: [5.5, 4.6, 3.2],
    sunDir: [0.06, 0.24, -0.969],
    sunIntensity: 1.3,
    sunSize: 380,
    mieColor: [2.0, 1.35, 0.65],
    mieStrength: 0.92,
    cloudTint: [0.85, 0.65, 0.48],
    cloudLit: [2.2, 1.85, 1.35],
    cloudDensity: 0.22,
    stars: false,
    aurora: false,
  },
  snow: {
    zenith: [0.09, 0.24, 0.52],
    mid: [0.36, 0.56, 0.84],
    horizon: [1.18, 1.36, 1.62],
    ground: [0.36, 0.44, 0.56],
    sunColor: [3.8, 4.2, 4.9],
    sunDir: [-0.05, 0.21, -0.976],
    sunIntensity: 1.15,
    sunSize: 300,
    mieColor: [1.25, 1.55, 1.95],
    mieStrength: 0.72,
    cloudTint: [0.62, 0.74, 0.90],
    cloudLit: [1.95, 2.08, 2.25],
    cloudDensity: 0.54,
    stars: false,
    aurora: false,
  },
  night: {
    zenith: [0.006, 0.012, 0.05],
    mid: [0.055, 0.045, 0.18],
    horizon: [0.22, 0.08, 0.34],
    ground: [0.02, 0.028, 0.06],
    sunColor: [2.4, 3.1, 4.6], // crisp bright moon for specular car highlights
    sunDir: [0.0, 0.2, -0.98],
    sunIntensity: 1.1,
    sunSize: 520,
    mieColor: [0.22, 0.78, 1.15],
    mieStrength: 0.55,
    cloudTint: [0.04, 0.05, 0.14],
    cloudLit: [0.32, 0.58, 0.85],
    cloudDensity: 0.3,
    stars: true,
    aurora: true,
  },
};

function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2D(xi, yi);
  const b = hash2D(xi + 1, yi);
  const c = hash2D(xi, yi + 1);
  const d = hash2D(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < 4; i++) {
    sum += valueNoise(x * freq, y * freq) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates a zero-dependency procedural floating-point HDR equirectangular sky map
 * and pre-filtered PMREM environment map for biome-matched PBR reflections.
 */
export function generateProceduralHdriSky(
  renderer: THREE.WebGLRenderer,
  biomeId: BiomeId,
  width = 256,
  height = 128
): HdriSkyResult {
  const p = SKY_PALETTES[biomeId];
  const sunDir = new THREE.Vector3(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
  const data = new Float32Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    // v = 0 at bottom (nadir), 1 at top (zenith)
    const v = (y + 0.5) / height;
    const phi = (1 - v) * Math.PI; // 0 = zenith, PI = nadir
    const sinPhi = Math.sin(phi);
    const dirY = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      // Three.js EquirectangularReflectionMapping maps u = atan(dir.z, dir.x) / (2*PI) + 0.5,
      // so u=0.25 (theta = -PI/2) faces straight down the highway along -Z.
      const u = (x + 0.5) / width;
      const theta = (u - 0.5) * Math.PI * 2;
      const dirX = sinPhi * Math.cos(theta);
      const dirZ = sinPhi * Math.sin(theta);

      let r = 0;
      let g = 0;
      let b = 0;

      if (dirY >= 0) {
        const tMid = smoothstep(0.0, 0.28, dirY);
        const tTop = smoothstep(0.24, 0.85, dirY);
        r = THREE.MathUtils.lerp(p.horizon[0], p.mid[0], tMid);
        g = THREE.MathUtils.lerp(p.horizon[1], p.mid[1], tMid);
        b = THREE.MathUtils.lerp(p.horizon[2], p.mid[2], tMid);

        r = THREE.MathUtils.lerp(r, p.zenith[0], tTop);
        g = THREE.MathUtils.lerp(g, p.zenith[1], tTop);
        b = THREE.MathUtils.lerp(b, p.zenith[2], tTop);
      } else {
        const tGround = smoothstep(0.0, -0.35, dirY);
        r = THREE.MathUtils.lerp(p.horizon[0] * 0.55, p.ground[0], tGround);
        g = THREE.MathUtils.lerp(p.horizon[1] * 0.55, p.ground[1], tGround);
        b = THREE.MathUtils.lerp(p.horizon[2] * 0.55, p.ground[2], tGround);
      }

      const sunDot = Math.max(0, dirX * sunDir.x + dirY * sunDir.y + dirZ * sunDir.z);

      // Mie forward scattering atmospheric glow halo
      const mie = Math.pow(sunDot, 7.0) * p.mieStrength * smoothstep(-0.08, 0.14, dirY);
      r += p.mieColor[0] * mie;
      g += p.mieColor[1] * mie;
      b += p.mieColor[2] * mie;

      // Soft volumetric clouds sunlit by sun direction
      if (dirY > 0.03) {
        const invY = 1.0 / (dirY + 0.18);
        const cu = dirX * invY * 1.4 + 3.2;
        const cv = dirZ * invY * 1.4 + 7.1;
        const n = fbm(cu, cv);
        const cloudMask =
          smoothstep(1.0 - p.cloudDensity - 0.18, 1.0 - p.cloudDensity + 0.22, n) *
          smoothstep(0.03, 0.22, dirY) *
          smoothstep(0.95, 0.35, dirY);
        const silver = Math.pow(sunDot, 4.0) * 0.9 + 0.1;
        const cr = THREE.MathUtils.lerp(p.cloudTint[0], p.cloudLit[0], silver);
        const cg = THREE.MathUtils.lerp(p.cloudTint[1], p.cloudLit[1], silver);
        const cb = THREE.MathUtils.lerp(p.cloudTint[2], p.cloudLit[2], silver);

        r = THREE.MathUtils.lerp(r, cr, cloudMask * 0.72);
        g = THREE.MathUtils.lerp(g, cg, cloudMask * 0.72);
        b = THREE.MathUtils.lerp(b, cb, cloudMask * 0.72);
      }

      // Crisp night cyber aurora ribbons
      if (p.aurora && dirY > 0.12 && dirY < 0.75) {
        const wave = Math.sin(dirX * 7.5 + Math.cos(dirZ * 3.0) * 1.6);
        const band =
          smoothstep(0.12, 0.28, dirY) *
          smoothstep(0.75, 0.36, dirY) *
          Math.pow(Math.max(0, wave * 0.5 + 0.5), 4.0);
        r += 0.08 * band;
        g += 0.55 * band;
        b += 0.72 * band;
      }

      // HDR Solar / Lunar core & corona (values > 1.0 drive real PBR clearcoat highlights + bloom)
      const disc = Math.pow(sunDot, p.sunSize) * p.sunIntensity;
      const corona = Math.pow(sunDot, 28.0) * 0.65 * p.sunIntensity;
      r += p.sunColor[0] * (disc + corona);
      g += p.sunColor[1] * (disc + corona);
      b += p.sunColor[2] * (disc + corona);

      // Pinpoint night stars baked into HDRI sky
      if (p.stars && dirY > 0.08) {
        const starVal = hash2D(x * 1.7 + 13.0, y * 1.7 + 7.0);
        if (starVal > 0.992) {
          const boost = (starVal - 0.992) * 260.0;
          r += 0.9 * boost;
          g += 0.95 * boost;
          b += 1.2 * boost;
        }
      }

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const gl = renderer.getContext();
  const supportsFloatLinear = Boolean(gl && gl.getExtension('OES_texture_float_linear'));
  const texFilter = supportsFloatLinear ? THREE.LinearFilter : THREE.NearestFilter;

  const equirectTexture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  equirectTexture.mapping = THREE.EquirectangularReflectionMapping;
  equirectTexture.minFilter = texFilter;
  equirectTexture.magFilter = texFilter;
  equirectTexture.colorSpace = THREE.LinearSRGBColorSpace;
  equirectTexture.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(equirectTexture);
  pmrem.dispose();

  return {
    equirectTexture,
    envMap: envTarget.texture,
    sunDirection: sunDir,
    dispose: () => {
      equirectTexture.dispose();
      envTarget.dispose();
    },
  };
}
