import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { BiomeId, ROAD_WIDTH } from './types';

export interface RoadPlanarReflection {
  mesh: Reflector;
  setBiome: (biomeId: BiomeId) => void;
  update: (timeSec: number, scrollOffset: number) => void;
  dispose: () => void;
}

const BIOME_REFLECTIVITY: Record<BiomeId, { strength: number; tint: number }> = {
  sunset: { strength: 0.24, tint: 0xffd1aa },
  desert: { strength: 0.16, tint: 0xffe4b8 },
  snow: { strength: 0.30, tint: 0xdbeafe },
  night: { strength: 0.56, tint: 0xc2e9ff },
};

const WetRoadReflectorShader = {
  name: 'WetRoadPlanarReflectorShader',
  uniforms: {
    color: { value: new THREE.Color(0xc2e9ff) },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: new THREE.Matrix4() },
    uReflectivity: { value: 0.24 },
    uTime: { value: 0 },
    uScroll: { value: 0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vProjUv;
    varying vec3 vWorldPos;
    varying vec2 vUv;

    void main() {
      vUv = uv;
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPosition.xyz;
      vProjUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uReflectivity;
    uniform float uTime;
    uniform float uScroll;
    varying vec4 vProjUv;
    varying vec3 vWorldPos;
    varying vec2 vUv;

    float ripple(vec2 p) {
      return sin(p.x * 11.0 + uTime * 1.4) * cos(p.y * 6.5 - uScroll * 0.45) * 0.5
           + sin(p.x * 23.0 - p.y * 9.0 + uScroll * 0.2) * 0.5;
    }

    void main() {
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      // Schlick Fresnel approximation for horizontal road (normal = +Y)
      float ndv = clamp(viewDir.y, 0.0, 1.0);
      float fresnel = mix(0.18, 1.0, pow(1.0 - ndv, 3.2));

      // Subtle asphalt surface distortion mimicking damp micro-texture
      vec2 distort = vec2(
        ripple(vec2(vWorldPos.x * 1.1, vWorldPos.z * 0.35)),
        ripple(vec2(vWorldPos.x * 1.3 + 4.1, vWorldPos.z * 0.5))
      ) * 0.008 * vProjUv.w;

      vec4 projUv = vProjUv;
      projUv.xy += distort;
      vec3 refl = texture2DProj(tDiffuse, projUv).rgb;

      // Subtle polished tire-track sheen streaks across the 3 lanes
      float track = 0.75 + 0.25 * cos(vWorldPos.x * 2.32);

      // Soft lateral & far-distance fade so road edges never look clipped
      float edgeFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
      float dist = length(vWorldPos.xz - cameraPosition.xz);
      float distFade = smoothstep(115.0, 26.0, dist);

      float alpha = clamp(uReflectivity * fresnel * track * edgeFade * distFade, 0.0, 0.62);
      gl_FragColor = vec4(refl * color, alpha);
    }
  `,
};

/**
 * Creates a translucent Fresnel planar reflection plane sitting slightly above the asphalt
 * to reflect the player car, traffic, neon arches, gantries, skyscrapers, and HDRI sky.
 */
export function createRoadPlanarReflection(initialBiome: BiomeId): RoadPlanarReflection {
  const geo = new THREE.PlaneGeometry(ROAD_WIDTH - 0.1, 148);
  const cfg = BIOME_REFLECTIVITY[initialBiome];

  const reflector = new Reflector(geo, {
    clipBias: 0.004,
    textureWidth: 512,
    textureHeight: 512,
    color: cfg.tint,
    shader: WetRoadReflectorShader,
    multisample: 0,
  });

  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(0, 0.014, -56);
  reflector.renderOrder = 1;

  const mat = reflector.material as THREE.ShaderMaterial;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;
  mat.uniforms.uReflectivity.value = cfg.strength;

  return {
    mesh: reflector,
    setBiome: (biomeId: BiomeId) => {
      const next = BIOME_REFLECTIVITY[biomeId];
      mat.uniforms.uReflectivity.value = next.strength;
      (mat.uniforms.color.value as THREE.Color).setHex(next.tint);
    },
    update: (timeSec: number, scrollOffset: number) => {
      mat.uniforms.uTime.value = timeSec;
      mat.uniforms.uScroll.value = scrollOffset;
    },
    dispose: () => {
      reflector.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
