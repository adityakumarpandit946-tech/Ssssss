import * as THREE from 'three';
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

function createCoupeBodyGeometry(width: number, length: number): THREE.ExtrudeGeometry {
  // Side profile in XY where X = front-to-back (-length/2 is front, +length/2 is rear), Y = height
  const shape = new THREE.Shape();
  const hl = length / 2;

  shape.moveTo(-hl + 0.08, 0.34);
  shape.lineTo(hl - 0.05, 0.34);
  shape.lineTo(hl, 0.5);
  shape.lineTo(hl - 0.06, 0.84);
  shape.lineTo(hl - 0.45, 0.92);
  shape.lineTo(-hl + 1.05, 0.9);
  shape.lineTo(-hl + 0.35, 0.78);
  shape.lineTo(-hl, 0.62);
  shape.lineTo(-hl, 0.4);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.05,
    bevelSegments: 2,
  });

  // Center depth along Z, then rotate so length runs along Z and width runs along X
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createCabinGeometry(width: number, length: number, height: number, isSUV: boolean): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hl = length / 2;
  const frontSlope = isSUV ? 0.45 : 0.62;
  const rearSlope = isSUV ? 0.24 : 0.58;

  shape.moveTo(-hl, 0);
  shape.lineTo(hl, 0);
  shape.lineTo(hl - rearSlope, height);
  shape.lineTo(-hl + frontSlope, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createContactShadow(width: number, length: number, shadowTex: THREE.CanvasTexture): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.85, length + 0.85),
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

function createWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  brakeMat: THREE.Material
): { pivot: THREE.Group; spinGroup: THREE.Group } {
  const pivot = new THREE.Group();
  const spinGroup = new THREE.Group();

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  const hubGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  spinGroup.add(hub);

  const innerGeo = new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, width + 0.035, 10);
  innerGeo.rotateZ(Math.PI / 2);
  const inner = new THREE.Mesh(innerGeo, brakeMat);
  spinGroup.add(inner);

  // 5 spoke bars for visible rotation cue
  const spokeGeo = new THREE.BoxGeometry(width + 0.045, radius * 1.12, 0.055);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.rotation.x = (i * Math.PI) / 3;
    spinGroup.add(spoke);
  }

  pivot.add(spinGroup);
  return { pivot, spinGroup };
}

export function buildPlayerVehicle(
  initialSpec: CarSpec,
  shadowTex: THREE.CanvasTexture
): PlayerVehicleRig {
  const group = new THREE.Group();
  const bodyLen = 4.05;
  const bodyWid = 1.78;

  group.add(createContactShadow(bodyWid, bodyLen, shadowTex));

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialSpec.color),
    metalness: 0.78,
    roughness: 0.18,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0a1324,
    metalness: 0.94,
    roughness: 0.06,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.35,
    roughness: 0.68,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe5e7eb,
    metalness: 0.95,
    roughness: 0.16,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.08,
    roughness: 0.88,
  });
  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.85,
    roughness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialSpec.accent),
    metalness: 0.72,
    roughness: 0.24,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.2,
  });

  // Sculpted main aerodynamic body
  const bodyMesh = new THREE.Mesh(createCoupeBodyGeometry(bodyWid, bodyLen), bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Side skirts & front splitter for aggressive stance
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyWid + 0.12, 0.07, 0.34), trimMat);
  splitter.position.set(0, 0.32, -bodyLen / 2 + 0.05);
  group.add(splitter);

  [-1, 1].forEach((side) => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 2.25), trimMat);
    skirt.position.set(side * (bodyWid / 2 + 0.02), 0.34, 0.02);
    group.add(skirt);
  });

  // Sculpted front grille + hood vents
  const grille = new THREE.Mesh(new THREE.BoxGeometry(bodyWid * 0.56, 0.2, 0.09), trimMat);
  grille.position.set(0, 0.5, -bodyLen / 2 - 0.04);
  group.add(grille);

  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.52), trimMat);
  hoodVent.position.set(0, 0.86, -1.05);
  hoodVent.rotation.x = -0.14;
  group.add(hoodVent);

  // Beveled greenhouse cabin + roof cap
  const cabinMesh = new THREE.Mesh(createCabinGeometry(bodyWid - 0.28, 2.15, 0.44, false), glassMat);
  cabinMesh.position.set(0, 0.88, 0.22);
  cabinMesh.castShadow = true;
  group.add(cabinMesh);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(bodyWid - 0.42, 0.06, 0.88), bodyMat);
  roofCap.position.set(0, 1.33, 0.28);
  group.add(roofCap);

  // Side mirrors
  [-1, 1].forEach((side) => {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.08), trimMat);
    stalk.position.set(side * (bodyWid / 2 + 0.04), 0.93, -0.45);
    group.add(stalk);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.14), bodyMat);
    housing.position.set(side * (bodyWid / 2 + 0.12), 0.96, -0.45);
    group.add(housing);
  });

  // Rear diffuser
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(bodyWid - 0.16, 0.18, 0.18), trimMat);
  diffuser.position.set(0, 0.38, bodyLen / 2 + 0.02);
  group.add(diffuser);

  // Standard GT Spoiler
  const spoilerBlade = new THREE.Mesh(new THREE.BoxGeometry(bodyWid + 0.04, 0.06, 0.3), trimMat);
  spoilerBlade.position.set(0, 1.18, bodyLen / 2 - 0.22);
  spoilerBlade.castShadow = true;
  group.add(spoilerBlade);
  [-0.58, 0.58].forEach((sx) => {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.28, 0.18), trimMat);
    strut.position.set(sx, 1.04, bodyLen / 2 - 0.22);
    group.add(strut);
  });

  // Conditional style kit meshes
  const racingStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, bodyLen - 0.25), accentMat);
  racingStripe.position.set(0, 0.91, -0.04);
  racingStripe.visible = false;
  group.add(racingStripe);

  const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.86), accentMat);
  roofStripe.position.set(0, 1.365, 0.28);
  roofStripe.visible = false;
  group.add(roofStripe);

  const extraWingGroup = new THREE.Group();
  const topBlade = new THREE.Mesh(new THREE.BoxGeometry(bodyWid + 0.32, 0.07, 0.38), accentMat);
  topBlade.position.set(0, 1.38, bodyLen / 2 - 0.14);
  extraWingGroup.add(topBlade);
  [-0.68, 0.68].forEach((sx) => {
    const tallPost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.16), trimMat);
    tallPost.position.set(sx, 1.16, bodyLen / 2 - 0.16);
    extraWingGroup.add(tallPost);
  });
  [-1, 1].forEach((side) => {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.44), accentMat);
    endplate.position.set(side * (bodyWid / 2 + 0.16), 1.35, bodyLen / 2 - 0.14);
    extraWingGroup.add(endplate);
  });
  extraWingGroup.visible = false;
  group.add(extraWingGroup);

  const underglowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyWid + 0.72, bodyLen + 0.45),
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

  // Headlights, night beams & dynamic brake taillights
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const taillightMats: THREE.MeshBasicMaterial[] = [];
  const brakeGlowLights: THREE.Mesh[] = [];
  const headlightBeams: THREE.Mesh[] = [];
  const beamGeo = new THREE.PlaneGeometry(1.15, 7.2);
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

  [-bodyWid * 0.34, bodyWid * 0.34].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.08), headlightMat);
    hl.position.set(lx, 0.62, -bodyLen / 2 - 0.04);
    group.add(hl);

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(lx * 1.15, 0.05, -bodyLen / 2 - 3.6);
    beam.visible = false;
    group.add(beam);
    headlightBeams.push(beam);

    const tlMat = new THREE.MeshBasicMaterial({ color: 0x991b1b });
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.08), tlMat);
    tl.position.set(lx, 0.73, bodyLen / 2 + 0.03);
    group.add(tl);
    taillightMats.push(tlMat);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.34),
      new THREE.MeshBasicMaterial({
        color: 0xff2222,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    glow.position.set(lx, 0.73, bodyLen / 2 + 0.09);
    glow.visible = false;
    group.add(glow);
    brakeGlowLights.push(glow);
  });

  // Rear center light bar accent
  const centerBarMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  const centerBar = new THREE.Mesh(new THREE.BoxGeometry(bodyWid * 0.38, 0.05, 0.06), centerBarMat);
  centerBar.position.set(0, 0.73, bodyLen / 2 + 0.03);
  group.add(centerBar);
  taillightMats.push(centerBarMat);

  // Dual chrome exhausts + dual-layer nitro flame cones
  const nitroOuterFlames: THREE.Mesh[] = [];
  const nitroInnerFlames: THREE.Mesh[] = [];
  const outerFlameGeo = new THREE.ConeGeometry(0.14, 0.95, 8);
  outerFlameGeo.rotateX(Math.PI / 2);
  outerFlameGeo.translate(0, 0, 0.45);
  const innerFlameGeo = new THREE.ConeGeometry(0.08, 0.56, 8);
  innerFlameGeo.rotateX(Math.PI / 2);
  innerFlameGeo.translate(0, 0, 0.28);

  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });

  [-0.42, 0.42].forEach((ex) => {
    const pipeGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.26, 12);
    pipeGeo.rotateX(Math.PI / 2);
    const pipe = new THREE.Mesh(pipeGeo, chromeMat);
    pipe.position.set(ex, 0.38, bodyLen / 2 + 0.12);
    group.add(pipe);

    const outer = new THREE.Mesh(outerFlameGeo, outerFlameMat);
    outer.position.set(ex, 0.38, bodyLen / 2 + 0.22);
    outer.visible = false;
    group.add(outer);
    nitroOuterFlames.push(outer);

    const inner = new THREE.Mesh(innerFlameGeo, innerFlameMat);
    inner.position.set(ex, 0.38, bodyLen / 2 + 0.22);
    inner.visible = false;
    group.add(inner);
    nitroInnerFlames.push(inner);
  });

  // 4 detailed wheels with steering front pivots
  const wRadius = 0.34;
  const wWidth = 0.27;
  const wX = bodyWid / 2 + 0.02;
  const wZ = bodyLen * 0.31;
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];

  const wheelDefs: Array<[number, number, boolean]> = [
    [-wX, -wZ, true],
    [wX, -wZ, true],
    [-wX, wZ, false],
    [wX, wZ, false],
  ];

  wheelDefs.forEach(([wx, wz, isFront]) => {
    const { pivot, spinGroup } = createWheel(wRadius, wWidth, tireMat, rimMat, brakeDiscMat);
    pivot.position.set(wx, wRadius, wz);
    group.add(pivot);
    wheels.push(spinGroup);
    if (isFront) {
      frontWheelPivots.push(pivot);
    }
  });

  const applySpec = (spec: CarSpec): void => {
    bodyMat.color.set(spec.color);
    accentMat.color.set(spec.accent);

    const showStripe = spec.style === 'gt' || spec.style === 'viper';
    racingStripe.visible = showStripe;
    roofStripe.visible = showStripe;

    const showExtraWing = spec.style === 'viper' || spec.style === 'hyper';
    extraWingGroup.visible = showExtraWing;
    spoilerBlade.visible = !showExtraWing;

    const showGlow = spec.style === 'neon' || spec.style === 'hyper';
    underglowMesh.visible = showGlow;
    (underglowMesh.material as THREE.MeshBasicMaterial).color.set(spec.accent);

    rimMat.color.set(spec.style === 'neon' || spec.style === 'hyper' ? spec.accent : 0xe2e8f0);
  };

  applySpec(initialSpec);

  const dispose = (): void => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material.dispose();
        }
      }
    });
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

export function buildPoliceVehicle(shadowTex: THREE.CanvasTexture): PoliceVehicleRig {
  const group = new THREE.Group();
  const bodyLen = 4.15;
  const bodyWid = 1.84;

  group.add(createContactShadow(bodyWid, bodyLen, shadowTex));

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.72,
    roughness: 0.22,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    metalness: 0.65,
    roughness: 0.24,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0a1324,
    metalness: 0.94,
    roughness: 0.06,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.2,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.08,
    roughness: 0.88,
  });
  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.85,
    roughness: 0.35,
  });

  // Main black chassis + white doors section
  const bodyMesh = new THREE.Mesh(createCoupeBodyGeometry(bodyWid, bodyLen), darkMat);
  bodyMesh.castShadow = true;
  group.add(bodyMesh);

  const doorBand = new THREE.Mesh(new THREE.BoxGeometry(bodyWid + 0.12, 0.44, 1.48), whiteMat);
  doorBand.position.set(0, 0.64, 0.06);
  group.add(doorBand);

  const pushBar = new THREE.Mesh(new THREE.BoxGeometry(bodyWid * 0.62, 0.32, 0.16), darkMat);
  pushBar.position.set(0, 0.56, -bodyLen / 2 - 0.1);
  group.add(pushBar);

  const cabinMesh = new THREE.Mesh(createCabinGeometry(bodyWid - 0.26, 2.15, 0.48, false), glassMat);
  cabinMesh.position.set(0, 0.88, 0.18);
  group.add(cabinMesh);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(bodyWid - 0.36, 0.08, 1.0), whiteMat);
  roofCap.position.set(0, 1.36, 0.22);
  group.add(roofCap);

  // Roof flashing siren lightbar
  const barMount = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.07, 0.24), darkMat);
  barMount.position.set(0, 1.43, 0.12);
  group.add(barMount);

  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const blueBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const redBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.2), redBeaconMat);
  redBeacon.position.set(-0.3, 1.5, 0.12);
  group.add(redBeacon);

  const blueBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.2), blueBeaconMat);
  blueBeacon.position.set(0.3, 1.5, 0.12);
  group.add(blueBeacon);

  const redHalo = new THREE.Mesh(
    new THREE.SphereGeometry(0.52, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.36, depthWrite: false })
  );
  redHalo.position.set(-0.32, 1.52, 0.12);
  group.add(redHalo);

  const blueHalo = new THREE.Mesh(
    new THREE.SphereGeometry(0.52, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.36, depthWrite: false })
  );
  blueHalo.position.set(0.32, 1.52, 0.12);
  group.add(blueHalo);

  // Headlights
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  [-bodyWid * 0.34, bodyWid * 0.34].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.08), headMat);
    hl.position.set(lx, 0.62, -bodyLen / 2 - 0.04);
    group.add(hl);
  });

  const wRadius = 0.34;
  const wX = bodyWid / 2 + 0.02;
  const wZ = bodyLen * 0.31;
  const wheels: THREE.Object3D[] = [];
  [
    [-wX, -wZ],
    [wX, -wZ],
    [-wX, wZ],
    [wX, wZ],
  ].forEach(([wx, wz]) => {
    const { pivot, spinGroup } = createWheel(wRadius, 0.26, tireMat, rimMat, brakeDiscMat);
    pivot.position.set(wx, wRadius, wz);
    group.add(pivot);
    wheels.push(spinGroup);
  });

  const dispose = (): void => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material.dispose();
        }
      }
    });
  };

  return { group, wheels, redBeaconMat, blueBeaconMat, redHalo, blueHalo, dispose };
}

export interface SharedTrafficAssets {
  shadowTex: THREE.CanvasTexture;
  tireMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  brakeMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
  cargoMat: THREE.MeshStandardMaterial;
}

export function buildTrafficVehicle(
  colorHex: number,
  type: TrafficType,
  assets: SharedTrafficAssets
): TrafficVehicleHandle {
  const group = new THREE.Group();
  const isTruck = type === 'truck';
  const isSUV = type === 'suv';
  const bodyLen = isTruck ? 5.25 : isSUV ? 4.2 : 3.95;
  const bodyWid = isTruck ? 2.02 : isSUV ? 1.82 : 1.74;

  group.add(createContactShadow(bodyWid, bodyLen, assets.shadowTex));

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: isTruck ? 0.45 : 0.68,
    roughness: isTruck ? 0.42 : 0.24,
  });

  if (isTruck) {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(bodyWid, 0.42, bodyLen), assets.trimMat);
    chassis.position.y = 0.56;
    group.add(chassis);

    const cargo = new THREE.Mesh(new THREE.BoxGeometry(bodyWid, 1.78, 3.35), assets.cargoMat);
    cargo.position.set(0, 1.68, 0.72);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    group.add(cargo);

    const rearRollDoor = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWid - 0.16, 1.56, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6 })
    );
    rearRollDoor.position.set(0, 1.66, 2.41);
    group.add(rearRollDoor);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(bodyWid - 0.12, 1.24, 1.5), bodyMat);
    cab.position.set(0, 1.38, -1.65);
    cab.castShadow = true;
    group.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(bodyWid - 0.26, 0.54, 0.08), assets.glassMat);
    windshield.position.set(0, 1.6, -2.41);
    group.add(windshield);
  } else {
    const baseH = isSUV ? 0.66 : 0.48;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(bodyWid, baseH, bodyLen), bodyMat);
    chassis.position.y = 0.36 + baseH / 2;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const cabH = isSUV ? 0.64 : 0.44;
    const cabL = isSUV ? 2.48 : 2.04;
    const cabin = new THREE.Mesh(
      createCabinGeometry(bodyWid - 0.24, cabL, cabH, isSUV),
      assets.glassMat
    );
    cabin.position.set(0, 0.36 + baseH - 0.04, isSUV ? 0.24 : 0.12);
    cabin.castShadow = true;
    group.add(cabin);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWid - 0.36, 0.07, isSUV ? 1.72 : 0.96),
      bodyMat
    );
    roof.position.set(0, 0.36 + baseH + cabH - 0.02, isSUV ? 0.28 : 0.16);
    group.add(roof);

    if (isSUV) {
      [-0.58, 0.58].forEach((rx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.5), assets.trimMat);
        rail.position.set(rx, 0.36 + baseH + cabH + 0.05, 0.26);
        group.add(rail);
      });
    }

    [-1, 1].forEach((side) => {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.14), assets.trimMat);
      mirror.position.set(side * (bodyWid / 2 + 0.06), 0.36 + baseH + 0.08, -0.58);
      group.add(mirror);
    });
  }

  // Headlights & Taillights
  [-bodyWid * 0.34, bodyWid * 0.34].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), assets.headMat);
    hl.position.set(lx, 0.64, -bodyLen / 2 - 0.02);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), assets.tailMat);
    tl.position.set(lx, isTruck ? 0.62 : 0.72, bodyLen / 2 + 0.02);
    group.add(tl);
  });

  const wRadius = isTruck ? 0.42 : 0.34;
  const wX = bodyWid / 2 + 0.02;
  const wZ = bodyLen * 0.31;
  const wheels: THREE.Object3D[] = [];

  [
    [-wX, -wZ],
    [wX, -wZ],
    [-wX, wZ],
    [wX, wZ],
  ].forEach(([wx, wz]) => {
    const { pivot, spinGroup } = createWheel(
      wRadius,
      0.24,
      assets.tireMat,
      assets.rimMat,
      assets.brakeMat
    );
    pivot.position.set(wx, wRadius, wz);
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
