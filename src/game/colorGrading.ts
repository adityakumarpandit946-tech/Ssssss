import * as THREE from 'three';
import { BiomeId, ColorGradePreset } from './types';

export interface GradeProfile {
  exposure: number; // linear pre-tonemap multiplier trim
  contrast: number; // S-curve contrast around mid-gray
  saturation: number; // chroma scale (0 = grayscale noir, 1 = neutral, 1.35 = vivid)
  temperature: number; // -0.2 cool .. +0.2 warm
  tint: number; // -0.15 green .. +0.15 magenta
  lift: [number, number, number]; // shadow RGB bias
  gamma: [number, number, number]; // midtone RGB power
  gain: [number, number, number]; // highlight RGB multiplier
  vignetteStrength: number;
  vignetteSoftness: number;
  grain: number;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
}

export const BIOME_COLOR_GRADES: Record<BiomeId, GradeProfile> = {
  sunset: {
    exposure: 1.04,
    contrast: 1.09,
    saturation: 1.18,
    temperature: 0.055,
    tint: 0.015,
    lift: [0.012, -0.004, 0.028], // deep indigo-violet shadow floor
    gamma: [1.02, 0.99, 0.96],
    gain: [1.06, 1.01, 0.92], // golden amber highlights
    vignetteStrength: 0.28,
    vignetteSoftness: 0.65,
    grain: 0.012,
    bloomStrength: 0.34,
    bloomThreshold: 0.78,
    bloomRadius: 0.42,
  },
  desert: {
    exposure: 1.02,
    contrast: 1.12,
    saturation: 1.14,
    temperature: 0.075,
    tint: -0.008,
    lift: [-0.018, 0.006, 0.026], // teal-cooled shadows vs warm sand
    gamma: [1.04, 1.0, 0.93],
    gain: [1.08, 1.02, 0.90],
    vignetteStrength: 0.3,
    vignetteSoftness: 0.62,
    grain: 0.014,
    bloomStrength: 0.28,
    bloomThreshold: 0.84,
    bloomRadius: 0.38,
  },
  snow: {
    exposure: 1.02,
    contrast: 1.06,
    saturation: 1.05,
    temperature: -0.055,
    tint: 0.0,
    lift: [-0.008, 0.006, 0.032], // crisp alpine blue shadows
    gamma: [0.97, 1.0, 1.04],
    gain: [0.98, 1.01, 1.06],
    vignetteStrength: 0.22,
    vignetteSoftness: 0.68,
    grain: 0.009,
    bloomStrength: 0.32,
    bloomThreshold: 0.82,
    bloomRadius: 0.45,
  },
  night: {
    exposure: 1.14,
    contrast: 1.15,
    saturation: 1.24,
    temperature: -0.035,
    tint: 0.03,
    lift: [-0.008, 0.002, 0.036], // cobalt crushed blacks
    gamma: [0.96, 1.0, 1.05],
    gain: [1.04, 1.02, 1.10],
    vignetteStrength: 0.38,
    vignetteSoftness: 0.56,
    grain: 0.018,
    bloomStrength: 0.56,
    bloomThreshold: 0.62,
    bloomRadius: 0.52,
  },
};

export function resolveColorGrade(biomeId: BiomeId, preset: ColorGradePreset): GradeProfile {
  const base = BIOME_COLOR_GRADES[biomeId];
  if (preset === 'auto') return base;

  if (preset === 'cinema') {
    return {
      ...base,
      exposure: base.exposure * 0.99,
      contrast: 1.18,
      saturation: 1.02,
      lift: [0.004, 0.006, 0.022],
      gamma: [1.01, 0.995, 0.985],
      gain: [1.05, 1.02, 0.94],
      vignetteStrength: 0.42,
      vignetteSoftness: 0.55,
      grain: 0.024,
      bloomStrength: Math.min(0.62, base.bloomStrength + 0.08),
    };
  }

  if (preset === 'vivid') {
    return {
      ...base,
      exposure: base.exposure * 1.04,
      contrast: 1.14,
      saturation: 1.38,
      vignetteStrength: 0.18,
      grain: 0.006,
      bloomStrength: Math.min(0.65, base.bloomStrength + 0.12),
    };
  }

  if (preset === 'tealorange') {
    return {
      ...base,
      exposure: base.exposure * 1.01,
      contrast: 1.17,
      saturation: 1.2,
      temperature: 0.03,
      tint: -0.012,
      lift: [-0.032, 0.018, 0.048],
      gamma: [1.01, 0.99, 0.97],
      gain: [1.14, 1.01, 0.84],
      vignetteStrength: 0.34,
      grain: 0.014,
      bloomStrength: Math.min(0.58, base.bloomStrength + 0.06),
    };
  }

  // noir
  return {
    ...base,
    exposure: base.exposure * 1.03,
    contrast: 1.32,
    saturation: 0.06,
    temperature: -0.02,
    tint: 0.0,
    lift: [-0.012, -0.012, -0.004],
    gamma: [0.98, 0.98, 1.0],
    gain: [1.08, 1.06, 1.04],
    vignetteStrength: 0.48,
    vignetteSoftness: 0.5,
    grain: 0.032,
    bloomStrength: Math.min(0.45, base.bloomStrength + 0.04),
  };
}

export const ColorGradingShader = {
  name: 'HighwayColorGradingShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uExposure: { value: 1.04 },
    uContrast: { value: 1.09 },
    uSaturation: { value: 1.18 },
    uTemperature: { value: 0.05 },
    uTint: { value: 0.01 },
    uLift: { value: new THREE.Vector3(0.01, 0.0, 0.025) },
    uGamma: { value: new THREE.Vector3(1.02, 0.99, 0.96) },
    uGain: { value: new THREE.Vector3(1.06, 1.01, 0.92) },
    uVignetteStrength: { value: 0.28 },
    uVignetteSoftness: { value: 0.65 },
    uChromaticAberration: { value: 0.0 },
    uGrain: { value: 0.012 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uTemperature;
    uniform float uTint;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uVignetteStrength;
    uniform float uVignetteSoftness;
    uniform float uChromaticAberration;
    uniform float uGrain;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Subtle dynamic edge chromatic split (ramps smoothly during nitro boost)
      vec3 col;
      if (uChromaticAberration > 0.0001) {
        vec2 offset = centered * dist * uChromaticAberration;
        float r = texture2D(tDiffuse, clamp(vUv + offset, 0.0, 1.0)).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, clamp(vUv - offset, 0.0, 1.0)).b;
        col = vec3(r, g, b);
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // 1. Pre-grade exposure trim in linear HDR space
      col *= uExposure;

      // 2. White balance (warm/cool temperature & green/magenta tint)
      col.r *= 1.0 + uTemperature * 0.55;
      col.b *= 1.0 - uTemperature * 0.55;
      col.g *= 1.0 - uTint * 0.35;

      // 3. DaVinci-style 3-way Lift / Gamma / Gain in soft shouldered linear domain
      vec3 lifted = max(col + uLift * (1.0 - clamp(col, 0.0, 1.0)), 0.0);
      vec3 gained = lifted * uGain;
      col = pow(max(gained, 0.0), 1.0 / max(uGamma, vec3(0.1)));

      // 4. Filmic S-curve contrast around perceptual mid-gray pivot
      float pivot = 0.18;
      col = max(pivot * pow(max(col / pivot, 0.0001), vec3(uContrast)), 0.0);

      // 5. Vibrance-aware saturation (protects extreme HDR highlights from clipping)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float highlightProtect = 1.0 / (1.0 + max(luma - 1.0, 0.0) * 0.65);
      float sat = mix(1.0, uSaturation, highlightProtect);
      col = max(mix(vec3(luma), col, sat), 0.0);

      // 6. Optical lens vignette
      float vig = smoothstep(uVignetteSoftness + 0.32, uVignetteSoftness - 0.18, dist);
      col *= mix(1.0 - uVignetteStrength, 1.0, vig);

      // 7. Ultra-subtle cinema micro-grain (kept in linear domain)
      float n = (hash12(gl_FragCoord.xy + fract(uTime) * 197.0) - 0.5) * uGrain;
      col = max(col + n, 0.0);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
