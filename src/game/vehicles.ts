import * as THREE from 'three';
import { VehicleMaterialTextures } from './textures';
import { CarSpec } from './types';

export type TrafficType = 'sedan' | 'suv' | 'truck';

export interface PlayerVehicleRig {
  group: THREE.Group;
  applySpec: (spec: CarSpec) => void;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Group[];
  taillightMats: THREE.MeshBasicMaterial[];
  nitroOuterFlames: THREE.Mesh[];
  nitroInnerFlames: THREE.Mesh[];
  underglowMesh: THREE.Mesh;
  brakeGlowLights: THREE.Mesh[];
  headlightBeams: THREE.Mesh[];
  dispose: () => void;
}

export interface TrafficVehicleHandle {
  group: THREE.Group;
  halfLen: number;
  halfWidth: number;
  wheels: THREE.Object3D[];
}

export interface SharedTrafficAssets {
  shadowTex: THREE.CanvasTexture;
  tireMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  trimMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  brakeMat: THREE.MeshStandardMaterial;
  caliperMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
  cargoMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
}

// --- True Parametric Multi-Station Loft Geometry Builders ---

interface LoftStation {
  z: number;
  halfW: number;
  yBottom: number;
  yTop: number;
  yShoulder: number; // height (0..1 normalized between bottom & top) of widest bulge
  tumblehome: number; // upper deck width ratio relative to halfW (creates sculpted inward taper)
  rockerTuck: number; // lower sill width ratio relative to halfW
  crown: number; // center-line arch upward on hood/roof/deck
  roundness: number; // superellipse softness exponent (2 = ellipse, 4 = crisp sculpted fender)
}

function buildLoftedBodyGeometry(stations: LoftStation[], ringSegs = 32): THREE.BufferGeometry {
  const numStations = stations.length;
  const ringStride = ringSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const minZ = stations[0].z;
  const maxZ = stations[numStations - 1].z;
  const spanZ = Math.max(0.001, maxZ - minZ);

  const sampleStation = (st: LoftStation, angle: number): [number, number] => {
    // angle: 0 = top-center, PI/2 = right side (+X), PI = bottom-center, 3PI/2 = left side (-X)
    const sx = Math.sin(angle);
    const cy = Math.cos(angle);
    const absX = Math.abs(sx);
    const signX = sx >= 0 ? 1 : -1;

    // Superellipse shaping for crisp automotive panel curvature
    const exp = 2 / Math.max(1.2, st.roundness);
    const pX = Math.pow(absX, exp);
    const pY = Math.pow(Math.abs(cy), exp) * (cy >= 0 ? 1 : -1);

    // Smooth vertical coordinate mapped around shoulder height
    const h = st.yTop - st.yBottom;
    const midY = st.yBottom + h * st.yShoulder;
    let y: number;
    let widthFactor: number;

    if (pY >= 0) {
      // Upper half: beltline shoulder -> arched hood/deck crown
      y = midY + (st.yTop - midY) * pY;
      widthFactor = THREE.MathUtils.lerp(1.0, st.tumblehome, Math.pow(pY, 1.35));
      // Add smooth center crown curve toward centerline
      y += st.crown * Math.pow(1 - absX, 1.6) * pY;
    } else {
      // Lower half: beltline shoulder -> tucked underbody rocker sill
      const tLow = -pY;
      y = midY - (midY - st.yBottom) * tLow;
      widthFactor = THREE.MathUtils.lerp(1.0, st.rockerTuck, Math.pow(tLow, 1.5));
    }

    const x = signX * st.halfW * pX * widthFactor;
    return [x, y];
  };

  for (let i = 0; i < numStations; i++) {
    const st = stations[i];
    const vCoord = (st.z - minZ) / spanZ;
    for (let j = 0; j <= ringSegs; j++) {
      const u = j / ringSegs;
      const angle = u * Math.PI * 2;
      const [x, y] = sampleStation(st, angle);
      positions.push(x, y, st.z);
      uvs.push(u, vCoord);
    }
  }

  // Side surface quads (winding: t_z x t_a points outward)
  for (let i = 0; i < numStations - 1; i++) {
    const rowA = i * ringStride;
    const rowB = (i + 1) * ringStride;
    for (let j = 0; j < ringSegs; j++) {
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + j + 1;
      const d = rowA + j + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Front cap (normal faces -Z)
  const frontSt = stations[0];
  const frontCenterIdx = positions.length / 3;
  positions.push(0, (frontSt.yBottom + frontSt.yTop) * 0.5, frontSt.z - 0.025);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringSegs; j++) {
    indices.push(frontCenterIdx, j, j + 1);
  }

  // Rear cap (normal faces +Z)
  const rearSt = stations[numStations - 1];
  const rearRow = (numStations - 1) * ringStride;
  const rearCenterIdx = positions.length / 3;
  positions.push(0, (rearSt.yBottom + rearSt.yTop) * 0.5, rearSt.z + 0.025);
  uvs.push(0.5, 1);
  for (let j = 0; j < ringSegs; j++) {
    indices.push(rearCenterIdx, rearRow + j + 1, rearRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createLoftedSupercarBody(width: number, length: number): THREE.BufferGeometry {
  const hw = width / 2;
  const hl = length / 2;
  // Multi-station automotive loft with pinched cockpit waist, flared wheel haunches, plunging nose & ducktail rear
  const stations: LoftStation[] = [
    { z: -hl - 0.04, halfW: hw * 0.72, yBottom: 0.34, yTop: 0.56, yShoulder: 0.45, tumblehome: 0.88, rockerTuck: 0.82, crown: 0.03, roundness: 2.3 },
    { z: -hl + 0.16, halfW: hw * 0.90, yBottom: 0.30, yTop: 0.69, yShoulder: 0.48, tumblehome: 0.88, rockerTuck: 0.86, crown: 0.045, roundness: 2.8 },
    // Front wheel haunch flare
    { z: -hl * 0.68, halfW: hw * 1.04, yBottom: 0.30, yTop: 0.84, yShoulder: 0.52, tumblehome: 0.86, rockerTuck: 0.88, crown: 0.055, roundness: 3.1 },
    { z: -hl * 0.42, halfW: hw * 1.01, yBottom: 0.30, yTop: 0.89, yShoulder: 0.54, tumblehome: 0.85, rockerTuck: 0.90, crown: 0.04, roundness: 3.2 },
    // Sculpted pinched waist / side air-channel door section
    { z: -hl * 0.05, halfW: hw * 0.95, yBottom: 0.30, yTop: 0.91, yShoulder: 0.58, tumblehome: 0.83, rockerTuck: 0.89, crown: 0.02, roundness: 3.0 },
    { z: hl * 0.25, halfW: hw * 0.99, yBottom: 0.30, yTop: 0.94, yShoulder: 0.56, tumblehome: 0.82, rockerTuck: 0.90, crown: 0.025, roundness: 3.1 },
    // Muscular flared rear haunches
    { z: hl * 0.62, halfW: hw * 1.08, yBottom: 0.31, yTop: 0.96, yShoulder: 0.54, tumblehome: 0.84, rockerTuck: 0.88, crown: 0.035, roundness: 3.2 },
    { z: hl * 0.86, halfW: hw * 0.99, yBottom: 0.34, yTop: 0.92, yShoulder: 0.56, tumblehome: 0.88, rockerTuck: 0.86, crown: 0.03, roundness: 3.0 },
    // Rear ducktail fascia & diffuser kick-up
    { z: hl + 0.02, halfW: hw * 0.84, yBottom: 0.40, yTop: 0.82, yShoulder: 0.58, tumblehome: 0.90, rockerTuck: 0.84, crown: 0.02, roundness: 2.6 },
  ];
  return buildLoftedBodyGeometry(stations, 36);
}

function createLoftedCanopyGeometry(width: number, length: number, height: number): THREE.BufferGeometry {
  const hw = width / 2;
  const hl = length / 2;
  // Smooth fighter-jet teardrop canopy with raked windshield, arched roof dome & fastback rear glass
  const stations: LoftStation[] = [
    { z: -hl, halfW: hw * 0.72, yBottom: 0.0, yTop: 0.07, yShoulder: 0.3, tumblehome: 0.88, rockerTuck: 0.96, crown: 0.015, roundness: 2.2 },
    { z: -hl + 0.28, halfW: hw * 0.90, yBottom: 0.0, yTop: height * 0.48, yShoulder: 0.22, tumblehome: 0.82, rockerTuck: 0.98, crown: 0.04, roundness: 2.4 },
    { z: -hl + 0.64, halfW: hw * 0.94, yBottom: 0.0, yTop: height * 0.92, yShoulder: 0.22, tumblehome: 0.76, rockerTuck: 0.98, crown: 0.06, roundness: 2.5 },
    { z: 0.02, halfW: hw * 0.92, yBottom: 0.0, yTop: height * 0.98, yShoulder: 0.24, tumblehome: 0.74, rockerTuck: 0.98, crown: 0.065, roundness: 2.5 },
    { z: hl * 0.45, halfW: hw * 0.86, yBottom: 0.0, yTop: height * 0.68, yShoulder: 0.24, tumblehome: 0.78, rockerTuck: 0.96, crown: 0.045, roundness: 2.4 },
    { z: hl * 0.82, halfW: hw * 0.74, yBottom: 0.0, yTop: height * 0.26, yShoulder: 0.28, tumblehome: 0.84, rockerTuck: 0.95, crown: 0.02, roundness: 2.2 },
    { z: hl, halfW: hw * 0.56, yBottom: 0.0, yTop: 0.05, yShoulder: 0.3, tumblehome: 0.9, rockerTuck: 0.95, crown: 0.01, roundness: 2.0 },
  ];
  return buildLoftedBodyGeometry(stations, 28);
}

function createLoftedWingGeometry(
  span: number,
  centerChord: number,
  tipChord: number,
  thickness: number,
  archHeight = 0.055
): THREE.BufferGeometry {
  // True 3D swept, tapered & arched lofted airfoil wing along X
  const spanSegs = 20;
  const ringSegs = 18;
  const stride = ringSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= spanSegs; i++) {
    const u = i / spanSegs;
    const xNorm = u * 2 - 1; // -1..+1
    const x = xNorm * (span / 2);
    const absX = Math.abs(xNorm);
    const chord = THREE.MathUtils.lerp(centerChord, tipChord, Math.pow(absX, 1.3));
    const yArch = archHeight * (1 - xNorm * xNorm);
    const zSweep = absX * absX * 0.07;

    for (let j = 0; j <= ringSegs; j++) {
      const v = j / ringSegs;
      const theta = v * Math.PI * 2;
      // Airfoil ring goes trailing(+Z) -> top(-Z) -> bottom(+Z) so t_x x t_ring points UP (+Y)
      const zLocal = Math.cos(theta) * (chord / 2);
      const tNorm = (zLocal / (chord / 2) + 1) * 0.5; // 0 = leading(-Z), 1 = trailing(+Z)
      const camber = Math.sin(tNorm * Math.PI) * thickness * 0.35;
      const env = Math.sin(Math.pow(1 - tNorm, 0.85) * Math.PI) * thickness;
      const yLocal = yArch + camber + (Math.sin(theta) >= 0 ? env * 0.68 : -env * 0.42);
      // Slight downforce pitch angle
      const pitchY = (tNorm - 0.5) * 0.055;
      positions.push(x, yLocal + pitchY, zLocal + zSweep);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < spanSegs; i++) {
    const rowA = i * stride;
    const rowB = (i + 1) * stride;
    for (let j = 0; j < ringSegs; j++) {
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + j + 1;
      const d = rowA + j + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSedanBodyGeometry(width: number, length: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hl = length / 2;

  shape.moveTo(-hl + 0.12, 0.32);
  shape.lineTo(hl - 0.16, 0.32);
  shape.quadraticCurveTo(hl + 0.03, 0.34, hl + 0.02, 0.56);
  shape.bezierCurveTo(hl + 0.02, 0.76, hl - 0.06, 0.88, hl - 0.24, 0.90);
  shape.lineTo(hl - 0.82, 0.92);
  shape.bezierCurveTo(0.2, 0.94, -0.65, 0.91, -hl + 0.65, 0.87);
  shape.bezierCurveTo(-hl + 0.22, 0.83, -hl - 0.02, 0.72, -hl - 0.02, 0.54);
  shape.quadraticCurveTo(-hl - 0.02, 0.35, -hl + 0.12, 0.32);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    curveSegments: 18,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.055,
    bevelSegments: 4,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createSuvBodyGeometry(width: number, length: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hl = length / 2;

  shape.moveTo(-hl + 0.12, 0.36);
  shape.lineTo(hl - 0.16, 0.36);
  shape.quadraticCurveTo(hl + 0.04, 0.38, hl + 0.03, 0.64);
  shape.bezierCurveTo(hl + 0.03, 0.92, hl - 0.04, 1.06, hl - 0.18, 1.08);
  shape.lineTo(-hl + 0.92, 1.08);
  shape.bezierCurveTo(-hl + 0.48, 1.06, -hl + 0.14, 0.96, -hl, 0.82);
  shape.bezierCurveTo(-hl - 0.04, 0.68, -hl - 0.02, 0.42, -hl + 0.12, 0.36);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    curveSegments: 18,
    bevelEnabled: true,
    bevelThickness: 0.085,
    bevelSize: 0.06,
    bevelSegments: 4,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createTruckCabGeometry(width: number, length: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hl = length / 2;

  shape.moveTo(-hl + 0.10, 0.42);
  shape.lineTo(hl - 0.06, 0.42);
  shape.lineTo(hl, 1.72);
  shape.quadraticCurveTo(hl - 0.06, 2.08, hl - 0.32, 2.12);
  shape.bezierCurveTo(0.1, 2.06, -0.35, 1.92, -hl + 0.42, 1.78);
  shape.quadraticCurveTo(-hl + 0.12, 1.66, -hl + 0.04, 1.18);
  shape.bezierCurveTo(-hl - 0.04, 0.92, -hl - 0.03, 0.56, -hl + 0.10, 0.42);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    curveSegments: 18,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.05,
    bevelSegments: 4,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius: number,
  bevelSegments = 4
): THREE.ExtrudeGeometry {
  const hw = width / 2 - radius;
  const hh = height / 2 - radius;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh - radius);
  shape.lineTo(hw, -hh - radius);
  shape.quadraticCurveTo(hw + radius, -hh - radius, hw + radius, -hh);
  shape.lineTo(hw + radius, hh);
  shape.quadraticCurveTo(hw + radius, hh + radius, hw, hh + radius);
  shape.lineTo(-hw, hh + radius);
  shape.quadraticCurveTo(-hw - radius, hh + radius, -hw - radius, hh);
  shape.lineTo(-hw - radius, -hh);
  shape.quadraticCurveTo(-hw - radius, -hh - radius, -hw, -hh - radius);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - radius * 2),
    curveSegments: 12,
    bevelEnabled: true,
    bevelThickness: radius,
    bevelSize: radius,
    bevelSegments,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function createCabinGeometry(
  width: number,
  length: number,
  height: number,
  variant: 'sedan' | 'suv'
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hl = length / 2;

  shape.moveTo(-hl, 0);
  shape.lineTo(hl, 0);

  if (variant === 'suv') {
    shape.bezierCurveTo(hl - 0.08, height * 0.45, hl - 0.16, height * 0.94, hl - 0.34, height);
    shape.quadraticCurveTo(0, height + 0.06, -hl + 0.56, height);
    shape.bezierCurveTo(-hl + 0.32, height * 0.94, -hl + 0.14, height * 0.42, -hl, 0);
  } else {
    shape.bezierCurveTo(hl - 0.18, height * 0.52, hl - 0.36, height * 0.96, hl - 0.56, height);
    shape.quadraticCurveTo(-0.05, height + 0.06, -hl + 0.66, height);
    shape.bezierCurveTo(-hl + 0.38, height * 0.95, -hl + 0.18, height * 0.46, -hl, 0);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    curveSegments: 20,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.04,
    bevelSegments: 4,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createFenderArchGeometry(outerRadius: number, width: number): THREE.ExtrudeGeometry {
  const innerRadius = outerRadius * 0.82;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, -0.08, Math.PI + 0.08, false);
  shape.absarc(0, 0, innerRadius, Math.PI + 0.08, -0.08, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createAirfoilStrutGeometry(width: number, chord: number, thickness: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hc = chord / 2;
  shape.moveTo(-hc, 0.01);
  shape.bezierCurveTo(-hc * 0.4, thickness * 0.72, hc * 0.4, thickness * 0.58, hc, thickness * 0.18);
  shape.quadraticCurveTo(hc + 0.02, thickness * 0.04, hc, -thickness * 0.04);
  shape.bezierCurveTo(hc * 0.35, -thickness * 0.38, -hc * 0.35, -thickness * 0.55, -hc, -0.02);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    curveSegments: 16,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createHollowExhaustGeometry(outerRadius: number, length: number): THREE.LatheGeometry {
  const innerRadius = outerRadius * 0.76;
  const pts = [
    new THREE.Vector2(innerRadius, 0),
    new THREE.Vector2(outerRadius, 0),
    new THREE.Vector2(outerRadius, length * 0.88),
    new THREE.Vector2(outerRadius * 0.94, length),
    new THREE.Vector2(innerRadius * 1.04, length),
    new THREE.Vector2(innerRadius, length * 0.9),
    new THREE.Vector2(innerRadius, length * 0.15),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createNitroPlumeGeometry(maxRadius: number, length: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = t * length;
    const r = Math.sin(Math.pow(1 - t, 0.75) * Math.PI * 0.55) * maxRadius * (1 - t * 0.25);
    pts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createProfiledTireGeometry(radius: number, width: number): THREE.LatheGeometry {
  const hw = width / 2;
  const innerR = radius * 0.67;
  const shoulderR = radius * 0.955;
  const pts = [
    new THREE.Vector2(innerR, -hw * 0.82),
    new THREE.Vector2(radius * 0.80, -hw * 0.98),
    new THREE.Vector2(shoulderR, -hw),
    new THREE.Vector2(radius, -hw * 0.78),
    new THREE.Vector2(radius, -hw * 0.24),
    new THREE.Vector2(radius * 0.986, -hw * 0.18),
    new THREE.Vector2(radius * 0.986, hw * 0.18),
    new THREE.Vector2(radius, hw * 0.24),
    new THREE.Vector2(radius, hw * 0.78),
    new THREE.Vector2(shoulderR, hw),
    new THREE.Vector2(radius * 0.80, hw * 0.98),
    new THREE.Vector2(innerR, hw * 0.82),
    new THREE.Vector2(innerR, -hw * 0.82),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createCurvedSplitterGeometry(width: number): THREE.ExtrudeGeometry {
  const hw = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.quadraticCurveTo(-hw - 0.06, -0.18, -hw + 0.12, -0.34);
  shape.quadraticCurveTo(0, -0.44, hw - 0.12, -0.34);
  shape.quadraticCurveTo(hw + 0.06, -0.18, hw, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    curveSegments: 20,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createMirrorHousingGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.01, -0.12),
    new THREE.Vector2(0.055, -0.09),
    new THREE.Vector2(0.072, 0.0),
    new THREE.Vector2(0.06, 0.09),
    new THREE.Vector2(0.01, 0.11),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.rotateZ(Math.PI / 2);
  geo.scale(1.0, 0.72, 1.25);
  geo.computeVertexNormals();
  return geo;
}

function createLightbarDomeGeometry(width: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hw = width / 2;
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.quadraticCurveTo(hw + 0.04, 0.09, hw - 0.04, 0.13);
  shape.lineTo(-hw + 0.04, 0.13);
  shape.quadraticCurveTo(-hw - 0.04, 0.09, -hw, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    curveSegments: 16,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -0.11);
  geo.computeVertexNormals();
  return geo;
}

function createPushBarGroup(width: number, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const railGeo = new THREE.CylinderGeometry(0.036, 0.036, width, 16);
  railGeo.rotateZ(Math.PI / 2);
  const topBar = new THREE.Mesh(railGeo, mat);
  topBar.position.set(0, 0.68, -0.02);
  group.add(topBar);
  const lowBar = new THREE.Mesh(railGeo, mat);
  lowBar.position.set(0, 0.44, -0.02);
  group.add(lowBar);
  const uprightGeo = new THREE.CylinderGeometry(0.04, 0.044, 0.46, 14);
  [-width * 0.34, width * 0.34].forEach((ux) => {
    const up = new THREE.Mesh(uprightGeo, mat);
    up.position.set(ux, 0.54, 0);
    up.rotation.x = 0.12;
    group.add(up);
  });
  return group;
}

function createContactShadow(width: number, length: number, shadowTex: THREE.CanvasTexture): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.9, length + 0.9),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  return mesh;
}

interface WheelGeoBundle {
  tireGeo: THREE.LatheGeometry;
  barrelGeo: THREE.CylinderGeometry;
  lipGeo: THREE.TorusGeometry;
  rotorGeo: THREE.CylinderGeometry;
  hubCapGeo: THREE.CylinderGeometry;
  lugRingGeo: THREE.TorusGeometry;
  spokeGeo: THREE.BoxGeometry;
  caliperGeo: THREE.ExtrudeGeometry;
  valveStemGeo: THREE.CylinderGeometry;
}

function createWheelGeos(radius: number, width: number): WheelGeoBundle {
  const tireGeo = createProfiledTireGeometry(radius, width);

  const barrelGeo = new THREE.CylinderGeometry(radius * 0.67, radius * 0.67, width * 0.86, 28);
  barrelGeo.rotateZ(Math.PI / 2);

  const lipGeo = new THREE.TorusGeometry(radius * 0.67, radius * 0.048, 12, 32);
  lipGeo.rotateY(Math.PI / 2);

  const rotorGeo = new THREE.CylinderGeometry(radius * 0.50, radius * 0.50, width * 0.14, 24);
  rotorGeo.rotateZ(Math.PI / 2);

  const hubCapGeo = new THREE.CylinderGeometry(radius * 0.17, radius * 0.19, width * 0.16, 18);
  hubCapGeo.rotateZ(Math.PI / 2);

  const lugRingGeo = new THREE.TorusGeometry(radius * 0.21, radius * 0.022, 8, 18);
  lugRingGeo.rotateY(Math.PI / 2);

  const spokeGeo = new THREE.BoxGeometry(width * 0.14, radius * 0.50, radius * 0.072);

  const calShape = new THREE.Shape();
  calShape.absarc(0, 0, radius * 0.56, -0.45, 0.45, false);
  calShape.absarc(0, 0, radius * 0.36, 0.45, -0.45, true);
  calShape.closePath();
  const caliperGeo = new THREE.ExtrudeGeometry(calShape, {
    depth: width * 0.24,
    curveSegments: 12,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  caliperGeo.translate(0, 0, -width * 0.12);
  caliperGeo.rotateY(Math.PI / 2);
  caliperGeo.computeVertexNormals();

  const valveStemGeo = new THREE.CylinderGeometry(0.01, 0.012, 0.04, 8);
  return { tireGeo, barrelGeo, lipGeo, rotorGeo, hubCapGeo, lugRingGeo, spokeGeo, caliperGeo, valveStemGeo };
}

function buildWheelFromBundle(
  geos: WheelGeoBundle,
  width: number,
  isLeftSide: boolean,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  brakeMat: THREE.Material,
  caliperMat: THREE.Material,
  accentDarkMat: THREE.Material
): { pivot: THREE.Group; spinGroup: THREE.Group } {
  const pivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  const sideSign = isLeftSide ? -1 : 1;

  const tire = new THREE.Mesh(geos.tireGeo, tireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  const barrel = new THREE.Mesh(geos.barrelGeo, accentDarkMat);
  spinGroup.add(barrel);

  const lipOuter = new THREE.Mesh(geos.lipGeo, rimMat);
  lipOuter.position.x = sideSign * (width * 0.43);
  spinGroup.add(lipOuter);

  const lipInner = new THREE.Mesh(geos.lipGeo, accentDarkMat);
  lipInner.position.x = -sideSign * (width * 0.42);
  spinGroup.add(lipInner);

  const rotor = new THREE.Mesh(geos.rotorGeo, brakeMat);
  rotor.position.x = sideSign * (width * 0.06);
  spinGroup.add(rotor);

  const caliper = new THREE.Mesh(geos.caliperGeo, caliperMat);
  caliper.position.x = sideSign * (width * 0.12);
  caliper.rotation.x = isLeftSide ? Math.PI * 0.18 : -Math.PI * 0.18;
  pivot.add(caliper);

  const faceX = sideSign * (width * 0.36);
  for (let i = 0; i < 5; i++) {
    const baseAngle = (i * Math.PI * 2) / 5;
    for (const splay of [-0.17, 0.17]) {
      const spoke = new THREE.Mesh(geos.spokeGeo, rimMat);
      const a = baseAngle + splay;
      const dist = Math.abs(geos.hubCapGeo.parameters.radiusTop) * 2.15;
      spoke.position.set(faceX, Math.cos(a) * dist, Math.sin(a) * dist);
      spoke.rotation.x = baseAngle + splay * 1.4;
      spinGroup.add(spoke);
    }
  }

  const hubCap = new THREE.Mesh(geos.hubCapGeo, rimMat);
  hubCap.position.x = sideSign * (width * 0.38);
  spinGroup.add(hubCap);

  const lugRing = new THREE.Mesh(geos.lugRingGeo, accentDarkMat);
  lugRing.position.x = sideSign * (width * 0.42);
  spinGroup.add(lugRing);

  const valve = new THREE.Mesh(geos.valveStemGeo, rimMat);
  valve.position.set(sideSign * (width * 0.41), 0.21, 0);
  spinGroup.add(valve);

  pivot.add(spinGroup);
  return { pivot, spinGroup };
}

// --- Shared Cached High-Poly Geometries for Traffic Vehicles ---

interface TrafficGeoCache {
  sedanBody: THREE.ExtrudeGeometry;
  sedanCabin: THREE.ExtrudeGeometry;
  sedanRoof: THREE.ExtrudeGeometry;
  sedanArch: THREE.ExtrudeGeometry;
  suvBody: THREE.ExtrudeGeometry;
  suvCabin: THREE.ExtrudeGeometry;
  suvRoof: THREE.ExtrudeGeometry;
  suvArch: THREE.ExtrudeGeometry;
  suvRail: THREE.CylinderGeometry;
  truckChassis: THREE.ExtrudeGeometry;
  truckCargo: THREE.ExtrudeGeometry;
  truckCargoRib: THREE.BoxGeometry;
  truckCab: THREE.ExtrudeGeometry;
  truckWindshield: THREE.ExtrudeGeometry;
  truckTank: THREE.CylinderGeometry;
  truckRollDoor: THREE.ExtrudeGeometry;
  mirror: THREE.LatheGeometry;
  carWheel: WheelGeoBundle;
  truckWheel: WheelGeoBundle;
  lampBar: THREE.ExtrudeGeometry;
}

let cachedTrafficGeos: TrafficGeoCache | null = null;

function getTrafficGeoCache(): TrafficGeoCache {
  if (cachedTrafficGeos) return cachedTrafficGeos;

  const sedanLen = 3.95;
  const sedanWid = 1.74;
  const suvLen = 4.2;
  const suvWid = 1.82;
  const truckWid = 2.02;

  const suvRail = new THREE.CylinderGeometry(0.028, 0.028, 1.56, 12);
  suvRail.rotateX(Math.PI / 2);

  const truckTank = new THREE.CylinderGeometry(0.18, 0.18, 0.92, 16);
  truckTank.rotateX(Math.PI / 2);

  cachedTrafficGeos = {
    sedanBody: createSedanBodyGeometry(sedanWid, sedanLen),
    sedanCabin: createCabinGeometry(sedanWid - 0.26, 2.08, 0.46, 'sedan'),
    sedanRoof: createRoundedBoxGeometry(sedanWid - 0.42, 0.06, 0.98, 0.02, 3),
    sedanArch: createFenderArchGeometry(0.39, 0.14),
    suvBody: createSuvBodyGeometry(suvWid, suvLen),
    suvCabin: createCabinGeometry(suvWid - 0.24, 2.52, 0.62, 'suv'),
    suvRoof: createRoundedBoxGeometry(suvWid - 0.36, 0.075, 1.76, 0.025, 3),
    suvArch: createFenderArchGeometry(0.41, 0.16),
    suvRail,
    truckChassis: createRoundedBoxGeometry(truckWid - 0.12, 0.36, 5.2, 0.05, 3),
    truckCargo: createRoundedBoxGeometry(truckWid, 1.82, 3.38, 0.08, 3),
    truckCargoRib: new THREE.BoxGeometry(truckWid + 0.03, 1.66, 0.08),
    truckCab: createTruckCabGeometry(truckWid - 0.12, 1.52),
    truckWindshield: createRoundedBoxGeometry(truckWid - 0.28, 0.56, 0.1, 0.03, 3),
    truckTank,
    truckRollDoor: createRoundedBoxGeometry(truckWid - 0.2, 1.54, 0.08, 0.025, 2),
    mirror: createMirrorHousingGeometry(),
    carWheel: createWheelGeos(0.34, 0.24),
    truckWheel: createWheelGeos(0.42, 0.28),
    lampBar: createRoundedBoxGeometry(0.40, 0.11, 0.08, 0.025, 3),
  };
  return cachedTrafficGeos;
}

// --- Public Vehicle Builders ---

export function buildPlayerVehicle(
  initialSpec: CarSpec,
  shadowTex: THREE.CanvasTexture,
  vehTex?: VehicleMaterialTextures
): PlayerVehicleRig {
  const group = new THREE.Group();
  const bodyLen = 4.08;
  const bodyWid = 1.80;

  group.add(createContactShadow(bodyWid, bodyLen, shadowTex));

  // Glossy automotive pearlescent clearcoat PBR paint
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialSpec.color),
    metalness: 0.82,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.5,
    reflectivity: 1.0,
    envMapIntensity: 1.4,
    iridescence: 0.0,
    iridescenceIOR: 1.38,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x091326,
    metalness: 0.94,
    roughness: 0.035,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.52,
    specularIntensity: 1.0,
    envMapIntensity: 1.5,
  });
  // Carbon-fiber full PBR weave (albedo + tangent normal + roughness + clearcoat + sheen)
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: vehTex ? 0xffffff : 0x111827,
    map: vehTex?.carbonMap ?? null,
    normalMap: vehTex?.carbonNormalMap ?? null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: vehTex?.carbonRoughnessMap ?? null,
    metalness: 0.46,
    roughness: vehTex ? 0.62 : 0.38,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
    anisotropy: 0.42,
    envMapIntensity: 1.2,
  });
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    normalMap: vehTex?.metalBrushedNormalMap ?? null,
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughnessMap: vehTex?.metalBrushedRoughnessMap ?? null,
    metalness: 0.98,
    roughness: vehTex ? 0.32 : 0.12,
    anisotropy: 0.65,
    envMapIntensity: 1.55,
  });
  const exhaustInnerMat = new THREE.MeshStandardMaterial({
    color: 0x020617,
    metalness: 0.1,
    roughness: 0.95,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x141c2b,
    normalMap: vehTex?.tireTreadNormalMap ?? null,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: vehTex?.tireRoughnessMap ?? null,
    metalness: 0.05,
    roughness: vehTex ? 1.0 : 0.88,
  });
  const brakeDiscMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: vehTex?.brakeRotorMap ?? null,
    normalMap: vehTex?.brakeRotorNormalMap ?? null,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: vehTex?.brakeRotorRoughnessMap ?? null,
    metalnessMap: vehTex?.brakeRotorMetalnessMap ?? null,
    metalness: vehTex ? 1.0 : 0.88,
    roughness: vehTex ? 0.72 : 0.30,
    anisotropy: 0.55,
    envMapIntensity: 1.35,
  });
  const caliperMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialSpec.accent),
    metalness: 0.58,
    roughness: 0.22,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.25,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialSpec.accent),
    metalness: 0.76,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.38,
  });
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    normalMap: vehTex?.metalBrushedNormalMap ?? null,
    normalScale: new THREE.Vector2(0.3, 0.3),
    metalness: 0.96,
    roughness: 0.16,
    anisotropy: 0.58,
    envMapIntensity: 1.5,
  });

  // True multi-station LOFTED supercar body shell
  const bodyMesh = new THREE.Mesh(createLoftedSupercarBody(bodyWid, bodyLen), bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Curved carbon front splitter + corner aero canards
  const splitter = new THREE.Mesh(createCurvedSplitterGeometry(bodyWid + 0.18), trimMat);
  splitter.position.set(0, 0.31, -bodyLen / 2 + 0.30);
  splitter.castShadow = true;
  group.add(splitter);

  const canardGeo = createAirfoilStrutGeometry(0.18, 0.28, 0.02);
  [-1, 1].forEach((side) => {
    const canard = new THREE.Mesh(canardGeo, trimMat);
    canard.position.set(side * (bodyWid / 2 + 0.08), 0.44, -bodyLen / 2 + 0.26);
    canard.rotation.z = side * 0.18;
    group.add(canard);
  });

  // Carbon side skirts
  const skirtGeo = createRoundedBoxGeometry(0.16, 0.095, 2.34, 0.025, 3);
  [-1, 1].forEach((side) => {
    const skirt = new THREE.Mesh(skirtGeo, trimMat);
    skirt.position.set(side * (bodyWid / 2 + 0.04), 0.32, 0.0);
    skirt.castShadow = true;
    group.add(skirt);
  });

  // Recessed front grille & dual side air intakes
  const grille = new THREE.Mesh(createRoundedBoxGeometry(bodyWid * 0.56, 0.18, 0.12, 0.03, 3), trimMat);
  grille.position.set(0, 0.45, -bodyLen / 2 - 0.02);
  group.add(grille);

  const sideIntakeGeo = createRoundedBoxGeometry(0.28, 0.13, 0.10, 0.025, 2);
  [-0.64, 0.64].forEach((ix) => {
    const intake = new THREE.Mesh(sideIntakeGeo, trimMat);
    intake.position.set(ix, 0.46, -bodyLen / 2 + 0.01);
    group.add(intake);
  });

  // Recessed carbon hood extractor vent
  const hoodVent = new THREE.Mesh(createRoundedBoxGeometry(0.58, 0.04, 0.54, 0.015, 3), trimMat);
  hoodVent.position.set(0, 0.89, -1.04);
  hoodVent.rotation.x = -0.11;
  group.add(hoodVent);

  // True LOFTED teardrop aerodynamic glass canopy + roof cap + shark-fin
  const cabinMesh = new THREE.Mesh(createLoftedCanopyGeometry(bodyWid - 0.24, 2.26, 0.50), glassMat);
  cabinMesh.position.set(0, 0.88, 0.22);
  cabinMesh.castShadow = true;
  group.add(cabinMesh);

  const roofCap = new THREE.Mesh(createRoundedBoxGeometry(bodyWid - 0.54, 0.055, 0.78, 0.022, 4), bodyMat);
  roofCap.position.set(0, 1.375, 0.18);
  roofCap.castShadow = true;
  group.add(roofCap);

  const sharkFin = new THREE.Mesh(createAirfoilStrutGeometry(0.035, 0.22, 0.08), trimMat);
  sharkFin.rotation.z = Math.PI / 2;
  sharkFin.position.set(0, 1.42, 0.48);
  group.add(sharkFin);

  // Sculpted teardrop aerodynamic side mirrors
  const mirrorGeo = createMirrorHousingGeometry();
  const stalkGeo = new THREE.CylinderGeometry(0.02, 0.028, 0.16, 12);
  stalkGeo.rotateZ(Math.PI / 2);
  [-1, 1].forEach((side) => {
    const stalk = new THREE.Mesh(stalkGeo, trimMat);
    stalk.position.set(side * (bodyWid / 2 + 0.02), 0.94, -0.44);
    stalk.rotation.z = side * 0.22;
    group.add(stalk);

    const housing = new THREE.Mesh(mirrorGeo, bodyMat);
    housing.position.set(side * (bodyWid / 2 + 0.12), 0.98, -0.44);
    group.add(housing);
  });

  // Widebody sculpted fender flares over all 4 wheel arches
  const wRadius = 0.34;
  const wWidth = 0.28;
  const wX = bodyWid / 2 + 0.06;
  const wZ = bodyLen * 0.31;
  const archGeo = createFenderArchGeometry(wRadius + 0.078, 0.16);
  [
    [-wX + 0.02, -wZ],
    [wX - 0.02, -wZ],
    [-wX + 0.02, wZ],
    [wX - 0.02, wZ],
  ].forEach(([ax, az]) => {
    const arch = new THREE.Mesh(archGeo, bodyMat);
    arch.position.set(ax, wRadius + 0.01, az);
    arch.castShadow = true;
    group.add(arch);
  });

  // Sculpted carbon rear diffuser with 5 aero strakes
  const diffuser = new THREE.Mesh(createRoundedBoxGeometry(bodyWid - 0.14, 0.18, 0.22, 0.03, 3), trimMat);
  diffuser.position.set(0, 0.37, bodyLen / 2 - 0.02);
  group.add(diffuser);

  const finGeo = new THREE.BoxGeometry(0.03, 0.16, 0.24);
  [-0.54, -0.27, 0, 0.27, 0.54].forEach((fx) => {
    const fin = new THREE.Mesh(finGeo, trimMat);
    fin.position.set(fx, 0.35, bodyLen / 2 + 0.04);
    group.add(fin);
  });

  // Standard 3D LOFTED swept/tapered carbon airfoil GT Spoiler
  const spoilerGroup = new THREE.Group();
  const spoilerBlade = new THREE.Mesh(
    createLoftedWingGeometry(bodyWid + 0.14, 0.31, 0.23, 0.055, 0.045),
    trimMat
  );
  spoilerBlade.position.set(0, 1.19, bodyLen / 2 - 0.20);
  spoilerBlade.castShadow = true;
  spoilerGroup.add(spoilerBlade);

  const strutGeo = createAirfoilStrutGeometry(0.055, 0.22, 0.03);
  [-0.56, 0.56].forEach((sx) => {
    const strut = new THREE.Mesh(strutGeo, trimMat);
    strut.rotation.z = Math.PI / 2;
    strut.position.set(sx, 1.07, bodyLen / 2 - 0.22);
    spoilerGroup.add(strut);
  });
  [-1, 1].forEach((side) => {
    const endplate = new THREE.Mesh(createRoundedBoxGeometry(0.03, 0.18, 0.30, 0.01, 2), trimMat);
    endplate.position.set(side * (bodyWid / 2 + 0.07), 1.17, bodyLen / 2 - 0.15);
    spoilerGroup.add(endplate);
  });
  group.add(spoilerGroup);

  // Conditional Style Kit: racing stripe & hypercar LOFTED swan-neck dual-wing
  const racingStripe = new THREE.Mesh(createRoundedBoxGeometry(0.32, 0.024, bodyLen - 0.38, 0.008, 2), accentMat);
  racingStripe.position.set(0, 0.945, -0.02);
  racingStripe.visible = false;
  group.add(racingStripe);

  const roofStripe = new THREE.Mesh(createRoundedBoxGeometry(0.28, 0.022, 0.76, 0.008, 2), accentMat);
  roofStripe.position.set(0, 1.405, 0.18);
  roofStripe.visible = false;
  group.add(roofStripe);

  const extraWingGroup = new THREE.Group();
  const topBlade = new THREE.Mesh(
    createLoftedWingGeometry(bodyWid + 0.42, 0.42, 0.30, 0.072, 0.068),
    accentMat
  );
  topBlade.position.set(0, 1.40, bodyLen / 2 - 0.12);
  topBlade.castShadow = true;
  extraWingGroup.add(topBlade);
  [-0.66, 0.66].forEach((sx) => {
    const tallPost = new THREE.Mesh(createRoundedBoxGeometry(0.06, 0.46, 0.18, 0.015, 2), trimMat);
    tallPost.position.set(sx, 1.17, bodyLen / 2 - 0.16);
    tallPost.rotation.x = 0.16;
    extraWingGroup.add(tallPost);
  });
  [-1, 1].forEach((side) => {
    const endplate = new THREE.Mesh(createRoundedBoxGeometry(0.045, 0.26, 0.42, 0.012, 2), accentMat);
    endplate.position.set(side * (bodyWid / 2 + 0.21), 1.37, bodyLen / 2 - 0.06);
    extraWingGroup.add(endplate);
  });
  extraWingGroup.visible = false;
  group.add(extraWingGroup);

  const underglowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyWid + 0.78, bodyLen + 0.5),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(initialSpec.accent),
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.04;
  underglowMesh.visible = false;
  group.add(underglowMesh);

  // Contoured LED Headlights, night beams & dynamic brake taillights
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const taillightMats: THREE.MeshBasicMaterial[] = [];
  const brakeGlowLights: THREE.Mesh[] = [];
  const headlightBeams: THREE.Mesh[] = [];
  const beamGeo = new THREE.PlaneGeometry(1.18, 7.6);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const hlHousingGeo = createRoundedBoxGeometry(0.46, 0.11, 0.12, 0.025, 3);
  const hlLensGeo = createRoundedBoxGeometry(0.40, 0.065, 0.08, 0.02, 3);
  const tlHousingGeo = createRoundedBoxGeometry(0.50, 0.12, 0.09, 0.025, 3);
  const tlLensGeo = createRoundedBoxGeometry(0.44, 0.072, 0.06, 0.02, 3);

  [-bodyWid * 0.34, bodyWid * 0.34].forEach((lx) => {
    const hlHousing = new THREE.Mesh(hlHousingGeo, trimMat);
    hlHousing.position.set(lx, 0.62, -bodyLen / 2 - 0.01);
    group.add(hlHousing);

    const hl = new THREE.Mesh(hlLensGeo, headlightMat);
    hl.position.set(lx, 0.62, -bodyLen / 2 - 0.04);
    group.add(hl);

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(lx * 1.15, 0.05, -bodyLen / 2 - 3.8);
    beam.visible = false;
    group.add(beam);
    headlightBeams.push(beam);

    const tlHousing = new THREE.Mesh(tlHousingGeo, trimMat);
    tlHousing.position.set(lx, 0.74, bodyLen / 2 + 0.01);
    group.add(tlHousing);

    const tlMat = new THREE.MeshBasicMaterial({ color: 0x991b1b });
    const tl = new THREE.Mesh(tlLensGeo, tlMat);
    tl.position.set(lx, 0.74, bodyLen / 2 + 0.035);
    group.add(tl);
    taillightMats.push(tlMat);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.74, 0.38),
      new THREE.MeshBasicMaterial({
        color: 0xff2222,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    glow.position.set(lx, 0.74, bodyLen / 2 + 0.095);
    glow.visible = false;
    group.add(glow);
    brakeGlowLights.push(glow);
  });

  // Sculpted full-width rear center light bar
  const centerBarMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  const centerBar = new THREE.Mesh(
    createRoundedBoxGeometry(bodyWid * 0.42, 0.045, 0.06, 0.015, 2),
    centerBarMat
  );
  centerBar.position.set(0, 0.74, bodyLen / 2 + 0.035);
  group.add(centerBar);
  taillightMats.push(centerBarMat);

  // Quad-tip hollow Lathe exhausts + smooth teardrop dual-layer nitro plumes
  const nitroOuterFlames: THREE.Mesh[] = [];
  const nitroInnerFlames: THREE.Mesh[] = [];
  const outerFlameGeo = createNitroPlumeGeometry(0.145, 1.05);
  const innerFlameGeo = createNitroPlumeGeometry(0.082, 0.62);

  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });

  const exhaustPipeGeo = createHollowExhaustGeometry(0.072, 0.24);
  const boreGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16);
  boreGeo.rotateX(Math.PI / 2);

  [-0.48, -0.32, 0.32, 0.48].forEach((ex) => {
    const pipe = new THREE.Mesh(exhaustPipeGeo, chromeMat);
    pipe.position.set(ex, 0.38, bodyLen / 2 - 0.04);
    group.add(pipe);

    const bore = new THREE.Mesh(boreGeo, exhaustInnerMat);
    bore.position.set(ex, 0.38, bodyLen / 2 + 0.15);
    group.add(bore);
  });

  [-0.40, 0.40].forEach((ex) => {
    const outer = new THREE.Mesh(outerFlameGeo, outerFlameMat);
    outer.position.set(ex, 0.38, bodyLen / 2 + 0.18);
    outer.visible = false;
    group.add(outer);
    nitroOuterFlames.push(outer);

    const inner = new THREE.Mesh(innerFlameGeo, innerFlameMat);
    inner.position.set(ex, 0.38, bodyLen / 2 + 0.18);
    inner.visible = false;
    group.add(inner);
    nitroInnerFlames.push(inner);
  });

  const wheelGeos = createWheelGeos(wRadius, wWidth);
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];

  const wheelDefs: Array<[number, number, boolean, boolean]> = [
    [-wX, -wZ, true, true],
    [wX, -wZ, true, false],
    [-wX, wZ, false, true],
    [wX, wZ, false, false],
  ];

  wheelDefs.forEach(([wx, wz, isFront, isLeft]) => {
    const { pivot, spinGroup } = buildWheelFromBundle(
      wheelGeos,
      wWidth,
      isLeft,
      tireMat,
      rimMat,
      brakeDiscMat,
      caliperMat,
      trimMat
    );
    pivot.position.set(wx, wRadius, wz);
    group.add(pivot);
    wheels.push(spinGroup);
    if (isFront) frontWheelPivots.push(pivot);
  });

  const applySpec = (spec: CarSpec): void => {
    bodyMat.color.set(spec.color);
    bodyMat.iridescence = spec.style === 'hyper' || spec.style === 'neon' ? 0.24 : 0.0;
    accentMat.color.set(spec.accent);
    caliperMat.color.set(spec.accent);

    const showStripe = spec.style === 'gt' || spec.style === 'viper';
    racingStripe.visible = showStripe;
    roofStripe.visible = showStripe;

    const showExtraWing = spec.style === 'viper' || spec.style === 'hyper';
    extraWingGroup.visible = showExtraWing;
    spoilerGroup.visible = !showExtraWing;

    const showGlow = spec.style === 'neon' || spec.style === 'hyper';
    underglowMesh.visible = showGlow;
    (underglowMesh.material as THREE.MeshBasicMaterial).color.set(spec.accent);

    rimMat.color.set(spec.style === 'neon' || spec.style === 'hyper' ? spec.accent : 0xe2e8f0);
  };

  applySpec(initialSpec);

  const dispose = (): void => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry) geos.add(m.geometry);
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mats.add(mat));
        } else if (m.material) {
          mats.add(m.material);
        }
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };

  return {
    group,
    applySpec,
    wheels,
    frontWheelPivots,
    taillightMats,
    nitroOuterFlames,
    nitroInnerFlames,
    underglowMesh,
    brakeGlowLights,
    headlightBeams,
    dispose,
  };
}

export interface PoliceVehicleRig {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  redBeaconMat: THREE.MeshBasicMaterial;
  blueBeaconMat: THREE.MeshBasicMaterial;
  redHalo: THREE.Mesh;
  blueHalo: THREE.Mesh;
  dispose: () => void;
}

export function buildPoliceVehicle(
  shadowTex: THREE.CanvasTexture,
  vehTex?: VehicleMaterialTextures
): PoliceVehicleRig {
  const group = new THREE.Group();
  const bodyLen = 4.18;
  const bodyWid = 1.86;

  group.add(createContactShadow(bodyWid, bodyLen, shadowTex));

  const darkMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.78,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.38,
  });
  const whiteMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    metalness: 0.48,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.3,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x091326,
    metalness: 0.94,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    ior: 1.52,
    envMapIntensity: 1.5,
  });
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    normalMap: vehTex?.metalBrushedNormalMap ?? null,
    normalScale: new THREE.Vector2(0.28, 0.28),
    metalness: 0.96,
    roughness: 0.18,
    anisotropy: 0.55,
    envMapIntensity: 1.48,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x141c2b,
    normalMap: vehTex?.tireTreadNormalMap ?? null,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: vehTex?.tireRoughnessMap ?? null,
    metalness: 0.05,
    roughness: vehTex ? 1.0 : 0.88,
  });
  const brakeDiscMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: vehTex?.brakeRotorMap ?? null,
    normalMap: vehTex?.brakeRotorNormalMap ?? null,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: vehTex?.brakeRotorRoughnessMap ?? null,
    metalnessMap: vehTex?.brakeRotorMetalnessMap ?? null,
    metalness: vehTex ? 1.0 : 0.85,
    roughness: vehTex ? 0.72 : 0.32,
    anisotropy: 0.5,
    envMapIntensity: 1.3,
  });
  const caliperMat = new THREE.MeshPhysicalMaterial({
    color: 0xef4444,
    metalness: 0.52,
    roughness: 0.26,
    clearcoat: 0.88,
    envMapIntensity: 1.25,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: vehTex ? 0xffffff : 0x111827,
    map: vehTex?.carbonMap ?? null,
    normalMap: vehTex?.carbonNormalMap ?? null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: vehTex?.carbonRoughnessMap ?? null,
    metalness: 0.44,
    roughness: vehTex ? 0.65 : 0.58,
    clearcoat: 0.7,
    envMapIntensity: 1.15,
  });
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    normalMap: vehTex?.metalBrushedNormalMap ?? null,
    normalScale: new THREE.Vector2(0.22, 0.22),
    metalness: 0.98,
    roughness: 0.14,
    anisotropy: 0.6,
    envMapIntensity: 1.55,
  });

  // True LOFTED interceptor coupe chassis + white door wrap
  const bodyMesh = new THREE.Mesh(createLoftedSupercarBody(bodyWid, bodyLen), darkMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const doorBand = new THREE.Mesh(
    createRoundedBoxGeometry(bodyWid + 0.08, 0.46, 1.54, 0.04, 3),
    whiteMat
  );
  doorBand.position.set(0, 0.62, 0.08);
  group.add(doorBand);

  const bullBar = createPushBarGroup(bodyWid * 0.62, darkMat);
  bullBar.position.set(0, 0, -bodyLen / 2 - 0.12);
  group.add(bullBar);

  const wRadius = 0.34;
  const wX = bodyWid / 2 + 0.06;
  const wZ = bodyLen * 0.31;
  const archGeo = createFenderArchGeometry(wRadius + 0.075, 0.15);
  [
    [-wX + 0.02, -wZ],
    [wX - 0.02, -wZ],
    [-wX + 0.02, wZ],
    [wX - 0.02, wZ],
  ].forEach(([ax, az]) => {
    const arch = new THREE.Mesh(archGeo, darkMat);
    arch.position.set(ax, wRadius + 0.01, az);
    group.add(arch);
  });

  // Lofted teardrop glass canopy + crowned white roof
  const cabinMesh = new THREE.Mesh(createLoftedCanopyGeometry(bodyWid - 0.24, 2.26, 0.50), glassMat);
  cabinMesh.position.set(0, 0.88, 0.20);
  cabinMesh.castShadow = true;
  group.add(cabinMesh);

  const roofCap = new THREE.Mesh(
    createRoundedBoxGeometry(bodyWid - 0.50, 0.065, 0.88, 0.025, 4),
    whiteMat
  );
  roofCap.position.set(0, 1.38, 0.18);
  group.add(roofCap);

  const mirrorGeo = createMirrorHousingGeometry();
  [-1, 1].forEach((side) => {
    const housing = new THREE.Mesh(mirrorGeo, darkMat);
    housing.position.set(side * (bodyWid / 2 + 0.12), 0.98, -0.44);
    group.add(housing);
  });

  const barMount = new THREE.Mesh(createRoundedBoxGeometry(1.20, 0.075, 0.26, 0.02, 3), darkMat);
  barMount.position.set(0, 1.44, 0.12);
  group.add(barMount);

  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const blueBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const domeGeo = createLightbarDomeGeometry(0.46);

  const redBeacon = new THREE.Mesh(domeGeo, redBeaconMat);
  redBeacon.position.set(-0.30, 1.47, 0.12);
  group.add(redBeacon);

  const blueBeacon = new THREE.Mesh(domeGeo, blueBeaconMat);
  blueBeacon.position.set(0.30, 1.47, 0.12);
  group.add(blueBeacon);

  const redHalo = new THREE.Mesh(
    new THREE.SphereGeometry(0.54, 24, 20),
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.36, depthWrite: false })
  );
  redHalo.position.set(-0.32, 1.55, 0.12);
  group.add(redHalo);

  const blueHalo = new THREE.Mesh(
    new THREE.SphereGeometry(0.54, 24, 20),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.36, depthWrite: false })
  );
  blueHalo.position.set(0.32, 1.55, 0.12);
  group.add(blueHalo);

  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const lampGeo = createRoundedBoxGeometry(0.44, 0.10, 0.08, 0.025, 3);
  [-bodyWid * 0.34, bodyWid * 0.34].forEach((lx) => {
    const hl = new THREE.Mesh(lampGeo, headMat);
    hl.position.set(lx, 0.62, -bodyLen / 2 - 0.03);
    group.add(hl);

    const tl = new THREE.Mesh(lampGeo, tailMat);
    tl.position.set(lx, 0.74, bodyLen / 2 + 0.03);
    group.add(tl);
  });

  const exhaustPipeGeo = createHollowExhaustGeometry(0.072, 0.22);
  [-0.42, 0.42].forEach((ex) => {
    const pipe = new THREE.Mesh(exhaustPipeGeo, chromeMat);
    pipe.position.set(ex, 0.38, bodyLen / 2 - 0.03);
    group.add(pipe);
  });

  const wheelGeos = createWheelGeos(wRadius, 0.26);
  const wheels: THREE.Object3D[] = [];
  [
    [-wX, -wZ, true],
    [wX, -wZ, false],
    [-wX, wZ, true],
    [wX, wZ, false],
  ].forEach(([wx, wz, isLeft]) => {
    const { pivot, spinGroup } = buildWheelFromBundle(
      wheelGeos,
      0.26,
      isLeft as boolean,
      tireMat,
      rimMat,
      brakeDiscMat,
      caliperMat,
      trimMat
    );
    pivot.position.set(wx as number, wRadius, wz as number);
    group.add(pivot);
    wheels.push(spinGroup);
  });

  const dispose = (): void => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry) geos.add(m.geometry);
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mats.add(mat));
        } else if (m.material) {
          mats.add(m.material);
        }
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };

  return { group, wheels, redBeaconMat, blueBeaconMat, redHalo, blueHalo, dispose };
}

export function buildTrafficVehicle(
  colorHex: number,
  type: TrafficType,
  assets: SharedTrafficAssets
): TrafficVehicleHandle {
  const group = new THREE.Group();
  const geos = getTrafficGeoCache();
  const isTruck = type === 'truck';
  const isSUV = type === 'suv';
  const bodyLen = isTruck ? 5.25 : isSUV ? 4.2 : 3.95;
  const bodyWid = isTruck ? 2.02 : isSUV ? 1.82 : 1.74;

  group.add(createContactShadow(bodyWid, bodyLen, assets.shadowTex));

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: isTruck ? 0.42 : 0.68,
    roughness: isTruck ? 0.36 : 0.20,
    clearcoat: isTruck ? 0.45 : 0.92,
    clearcoatRoughness: 0.12,
  });

  if (isTruck) {
    const chassis = new THREE.Mesh(geos.truckChassis, assets.trimMat);
    chassis.position.y = 0.56;
    group.add(chassis);

    const cargo = new THREE.Mesh(geos.truckCargo, assets.cargoMat);
    cargo.position.set(0, 1.69, 0.72);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    group.add(cargo);

    for (const rz of [-0.6, 0.15, 0.9, 1.65]) {
      const rib = new THREE.Mesh(geos.truckCargoRib, assets.cargoMat);
      rib.position.set(0, 1.69, rz);
      group.add(rib);
    }

    const rearRollDoor = new THREE.Mesh(geos.truckRollDoor, assets.rimMat);
    rearRollDoor.position.set(0, 1.68, 2.42);
    group.add(rearRollDoor);

    const cab = new THREE.Mesh(geos.truckCab, bodyMat);
    cab.position.set(0, 0.32, -1.66);
    cab.castShadow = true;
    group.add(cab);

    const windshield = new THREE.Mesh(geos.truckWindshield, assets.glassMat);
    windshield.position.set(0, 1.66, -2.44);
    windshield.rotation.x = 0.16;
    group.add(windshield);

    [-0.96, 0.96].forEach((tx) => {
      const tank = new THREE.Mesh(geos.truckTank, assets.chromeMat);
      tank.position.set(tx, 0.54, -0.58);
      group.add(tank);
    });
  } else if (isSUV) {
    const chassis = new THREE.Mesh(geos.suvBody, bodyMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const cabin = new THREE.Mesh(geos.suvCabin, assets.glassMat);
    cabin.position.set(0, 1.04, 0.24);
    cabin.castShadow = true;
    group.add(cabin);

    const roof = new THREE.Mesh(geos.suvRoof, bodyMat);
    roof.position.set(0, 1.69, 0.28);
    group.add(roof);

    [-0.58, 0.58].forEach((rx) => {
      const rail = new THREE.Mesh(geos.suvRail, assets.trimMat);
      rail.position.set(rx, 1.77, 0.26);
      group.add(rail);
    });

    [-1, 1].forEach((side) => {
      const mirror = new THREE.Mesh(geos.mirror, assets.trimMat);
      mirror.position.set(side * (bodyWid / 2 + 0.12), 1.12, -0.58);
      group.add(mirror);
    });

    const wZ = bodyLen * 0.31;
    [
      [-bodyWid / 2 - 0.02, -wZ],
      [bodyWid / 2 + 0.02, -wZ],
      [-bodyWid / 2 - 0.02, wZ],
      [bodyWid / 2 + 0.02, wZ],
    ].forEach(([ax, az]) => {
      const arch = new THREE.Mesh(geos.suvArch, bodyMat);
      arch.position.set(ax, 0.36, az);
      group.add(arch);
    });
  } else {
    const chassis = new THREE.Mesh(geos.sedanBody, bodyMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const cabin = new THREE.Mesh(geos.sedanCabin, assets.glassMat);
    cabin.position.set(0, 0.88, 0.14);
    cabin.castShadow = true;
    group.add(cabin);

    const roof = new THREE.Mesh(geos.sedanRoof, bodyMat);
    roof.position.set(0, 1.37, 0.16);
    group.add(roof);

    [-1, 1].forEach((side) => {
      const mirror = new THREE.Mesh(geos.mirror, assets.trimMat);
      mirror.position.set(side * (bodyWid / 2 + 0.11), 0.96, -0.56);
      group.add(mirror);
    });

    const wZ = bodyLen * 0.31;
    [
      [-bodyWid / 2 - 0.02, -wZ],
      [bodyWid / 2 + 0.02, -wZ],
      [-bodyWid / 2 - 0.02, wZ],
      [bodyWid / 2 + 0.02, wZ],
    ].forEach(([ax, az]) => {
      const arch = new THREE.Mesh(geos.sedanArch, bodyMat);
      arch.position.set(ax, 0.35, az);
      group.add(arch);
    });
  }

  [-bodyWid * 0.34, bodyWid * 0.34].forEach((lx) => {
    const hl = new THREE.Mesh(geos.lampBar, assets.headMat);
    hl.position.set(lx, isTruck ? 0.82 : 0.64, -bodyLen / 2 - 0.02);
    group.add(hl);

    const tl = new THREE.Mesh(geos.lampBar, assets.tailMat);
    tl.position.set(lx, isTruck ? 0.62 : 0.72, bodyLen / 2 + 0.02);
    group.add(tl);
  });

  const wRadius = isTruck ? 0.42 : 0.34;
  const wWidth = isTruck ? 0.28 : 0.24;
  const wBundle = isTruck ? geos.truckWheel : geos.carWheel;
  const wX = bodyWid / 2 + 0.02;
  const wZ = bodyLen * 0.31;
  const wheels: THREE.Object3D[] = [];

  [
    [-wX, -wZ, true],
    [wX, -wZ, false],
    [-wX, wZ, true],
    [wX, wZ, false],
  ].forEach(([wx, wz, isLeft]) => {
    const { pivot, spinGroup } = buildWheelFromBundle(
      wBundle,
      wWidth,
      isLeft as boolean,
      assets.tireMat,
      assets.rimMat,
      assets.brakeMat,
      assets.caliperMat,
      assets.trimMat
    );
    pivot.position.set(wx as number, wRadius, wz as number);
    group.add(pivot);
    wheels.push(spinGroup);
  });

  return {
    group,
    halfLen: isTruck ? 2.42 : isSUV ? 1.92 : 1.82,
    halfWidth: bodyWid / 2,
    wheels,
  };
}
