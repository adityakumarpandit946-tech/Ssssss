import * as THREE from 'three';
import { BiomeId } from './types';

export interface VolumetricLightRig {
  group: THREE.Group;
  setBiome: (biomeId: BiomeId) => void;
  update: (timeSec: number, playerX: number, nitroMix: number) => void;
  dispose: () => void;
}

interface VolumetricBiomeCfg {
  rayColor: number;
  rayOpacity: number;
  headlightOpacity: number;
}

const VOL_BIOME_CFG: Record<BiomeId, VolumetricBiomeCfg> = {
  sunset: { rayColor: 0xffb36b, rayOpacity: 0.16, headlightOpacity: 0.06 },
  desert: { rayColor: 0xffe099, rayOpacity: 0.14, headlightOpacity: 0.0 },
  snow: { rayColor: 0xcbe8ff, rayOpacity: 0.13, headlightOpacity: 0.08 },
  night: { rayColor: 0x38bdf8, rayOpacity: 0.11, headlightOpacity: 0.24 },
};

function createGodRayMaterial(colorHex: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        // Axial fade from glowing horizon apex down into atmospheric haze
        float axial = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        // Lateral soft falloff across shaft width
        float lateral = pow(sin(vUv.x * 3.14159265), 1.85);
        // Subtle drifting atmospheric dust streaks
        float streaks = 0.78 + 0.22 * sin(vUv.x * 18.0 + uTime * 0.42 + vUv.y * 5.0);
        float alpha = axial * lateral * streaks * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

function createHeadlightConeMaterial(colorHex: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        // Smooth inverse-distance beam decay from headlamp lens toward highway
        float axial = pow(clamp(vUv.y, 0.0, 1.0), 1.65) * smoothstep(0.0, 0.18, vUv.y);
        float edge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.35);
        float alpha = axial * edge * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * Creates 3D procedural volumetric light shafts (crepuscular horizon god-rays)
 * and player LED headlight volumetric haze cones.
 */
export function createVolumetricLightRig(initialBiome: BiomeId): VolumetricLightRig {
  const group = new THREE.Group();
  const cfg = VOL_BIOME_CFG[initialBiome];

  const rayMat = createGodRayMaterial(cfg.rayColor, cfg.rayOpacity);
  const headlightMat = createHeadlightConeMaterial(0xe0f2fe, cfg.headlightOpacity);

  // 5 wide fanned volumetric crepuscular god-rays pouring from the horizon sun/moon
  const rayGeo = new THREE.PlaneGeometry(18, 128);
  const rayGroup = new THREE.Group();
  rayGroup.position.set(0, 18, -142);

  const raySpecs = [
    { x: -24, rz: 0.42, rx: -1.16, scaleX: 1.05 },
    { x: -11, rz: 0.21, rx: -1.2, scaleX: 1.2 },
    { x: 0, rz: 0.0, rx: -1.22, scaleX: 1.45 },
    { x: 12, rz: -0.22, rx: -1.2, scaleX: 1.18 },
    { x: 25, rz: -0.44, rx: -1.16, scaleX: 1.0 },
  ];
  raySpecs.forEach((s) => {
    const shaft = new THREE.Mesh(rayGeo, rayMat);
    shaft.position.set(s.x, -4, 48);
    shaft.rotation.set(s.rx, 0, s.rz);
    shaft.scale.set(s.scaleX, 1, 1);
    shaft.renderOrder = 3;
    rayGroup.add(shaft);
  });
  group.add(rayGroup);

  // Twin volumetric 3D headlight cones attached to follow player car
  const coneGroup = new THREE.Group();
  const coneGeo = new THREE.ConeGeometry(1.45, 11.5, 22, 1, true);
  // Orient apex at origin (0,0,0), flaring out along -Z ahead of the car
  coneGeo.translate(0, -5.75, 0);
  coneGeo.rotateX(Math.PI / 2);

  [-0.64, 0.64].forEach((lx) => {
    const cone = new THREE.Mesh(coneGeo, headlightMat);
    cone.position.set(lx, 0.56, 0.12);
    cone.rotation.x = -0.055;
    cone.renderOrder = 3;
    coneGroup.add(cone);
  });
  group.add(coneGroup);

  let baseRayOpacity = cfg.rayOpacity;
  let baseHeadlightOpacity = cfg.headlightOpacity;

  return {
    group,
    setBiome: (biomeId: BiomeId) => {
      const next = VOL_BIOME_CFG[biomeId];
      rayMat.uniforms.uColor.value.setHex(next.rayColor);
      baseRayOpacity = next.rayOpacity;
      baseHeadlightOpacity = next.headlightOpacity;
      rayMat.uniforms.uOpacity.value = baseRayOpacity;
      headlightMat.uniforms.uOpacity.value = baseHeadlightOpacity;
      coneGroup.visible = baseHeadlightOpacity > 0.005;
    },
    update: (timeSec: number, playerX: number, nitroMix: number) => {
      rayMat.uniforms.uTime.value = timeSec;
      rayMat.uniforms.uOpacity.value =
        baseRayOpacity * (0.88 + 0.12 * Math.sin(timeSec * 0.55)) + nitroMix * 0.06;
      rayGroup.rotation.z = Math.sin(timeSec * 0.14) * 0.025;

      coneGroup.position.set(playerX, 0, 0);
      headlightMat.uniforms.uOpacity.value = baseHeadlightOpacity + nitroMix * 0.06;
      coneGroup.visible = baseHeadlightOpacity + nitroMix * 0.06 > 0.005;
    },
    dispose: () => {
      rayGeo.dispose();
      coneGeo.dispose();
      rayMat.dispose();
      headlightMat.dispose();
    },
  };
}
