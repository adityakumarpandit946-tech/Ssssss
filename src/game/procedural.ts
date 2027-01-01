import * as THREE from 'three';

/**
 * Dedicated procedural modeling factory for Highway Racer 3D.
 * All builders assemble composite multi-part THREE.Group silhouettes
 * with bottom-center ground pivots and varied PBR surface geometry.
 */

export function createWBeamGuardrailGeometry(length: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.04, -0.15);
  shape.quadraticCurveTo(0.05, -0.14, 0.06, -0.075);
  shape.quadraticCurveTo(-0.03, 0.0, 0.06, 0.075);
  shape.quadraticCurveTo(0.05, 0.14, -0.04, 0.15);
  shape.lineTo(-0.08, 0.14);
  shape.quadraticCurveTo(0.01, 0.12, 0.01, 0.075);
  shape.quadraticCurveTo(-0.08, 0.0, 0.01, -0.075);
  shape.quadraticCurveTo(0.01, -0.12, -0.08, -0.14);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    curveSegments: 8,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -length / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createUndulatingTerrainGeometry(
  width: number,
  length: number,
  side: number,
  seed: number,
  amplitude: number
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 18, 12);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    // Distance outward from highway shoulder edge
    const distFromShoulder = side > 0 ? (lx + width / 2) / width : (width / 2 - lx) / width;
    const ramp = THREE.MathUtils.smoothstep(distFromShoulder, 0.08, 0.88);
    // Ensure seamless Z tiling across adjacent segments using periodic sin(2*PI*z/length)
    const phaseZ = (lz / length) * Math.PI * 2;
    const wave =
      Math.sin(distFromShoulder * Math.PI * 2.5 + seed) * 0.55 +
      Math.cos(phaseZ * 2.0 + distFromShoulder * 4.0) * 0.28 +
      Math.sin(phaseZ * 3.0 - seed * 0.5) * 0.17;
    const y = Math.max(-0.06, ramp * (0.45 + wave * 0.65) * amplitude);
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createSculptedPeakGeometry(radius: number, height: number, seed: number): THREE.ConeGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 30, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const normH = (y + height / 2) / height;
    const angle = Math.atan2(z, x);
    const ridge =
      Math.sin(angle * 4 + seed) * 0.15 +
      Math.cos(angle * 7 - seed * 1.3) * 0.08 +
      Math.sin(normH * 6 + seed) * 0.06;
    const scale = 1 + ridge * (1 - normH * 0.62);
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
    if (normH > 0.15 && normH < 0.98) {
      pos.setY(i, y + Math.sin(angle * 3 + seed) * height * 0.045 * (1 - normH));
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function createSculptedMesaGeometry(
  topR: number,
  botR: number,
  height: number,
  seed: number
): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(topR, botR, height, 28, 8);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    // Horizontal sedimentary rock strata bands + craggy vertical fractures
    const strata = Math.sin(y * 2.4 + seed) * 0.065 + Math.cos(y * 5.2) * 0.025;
    const crag = Math.sin(angle * 5 + seed) * 0.12 + Math.cos(angle * 9 - seed) * 0.055;
    const factor = 1 + strata + crag;
    pos.setX(i, x * factor);
    pos.setZ(i, z * factor);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createScallopedPineConeGeometry(
  radius: number,
  height: number,
  seed: number
): THREE.ConeGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 22, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const normH = THREE.MathUtils.clamp((y + height / 2) / height, 0, 1);
    const invH = Math.max(0, 1 - normH);
    const angle = Math.atan2(z, x);
    const ripple = 1 + Math.sin(angle * 7 + seed) * 0.14 * invH;
    const droop = -Math.pow(invH, 1.8) * Math.max(0, Math.sin(angle * 7 + seed)) * 0.12;
    pos.setXYZ(i, x * ripple, y + droop, z * ripple);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createSnowdriftGeometry(radius: number, seed: number): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(radius, 24, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wave = 1 + Math.sin(x * 0.7 + seed) * 0.09 + Math.cos(z * 0.6 - seed) * 0.08;
    pos.setXYZ(i, x * wave, y * 0.56 * wave, z * wave);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createCoinLatheGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0, -0.055),
    new THREE.Vector2(0.35, -0.055),
    new THREE.Vector2(0.39, -0.072),
    new THREE.Vector2(0.425, -0.058),
    new THREE.Vector2(0.435, 0),
    new THREE.Vector2(0.425, 0.058),
    new THREE.Vector2(0.39, 0.072),
    new THREE.Vector2(0.35, 0.055),
    new THREE.Vector2(0, 0.055),
  ];
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createCoinStarGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const points = 4;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 0.21 : 0.085;
    const a = (i * Math.PI) / points;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.145,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Composite procedural branching broadleaf tree with curved trunk, 3 limbs, and sculpted foliage crowns.
 */
export function createBranchingTreeGroup(
  seed: number,
  trunkMat: THREE.Material,
  foliageMats: THREE.Material[],
  side: number
): THREE.Group {
  const group = new THREE.Group();

  // Organic curved main trunk via TubeGeometry
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(Math.sin(seed) * 0.09, 0.85, Math.cos(seed) * 0.07),
    new THREE.Vector3(side * 0.06, 1.75, Math.sin(seed * 2) * 0.06),
  ]);
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 12, 0.17, 10, false), trunkMat);
  trunk.castShadow = true;
  group.add(trunk);

  // Flared root collar sitting flush at y = 0
  const root = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 0.32, 10), trunkMat);
  root.position.y = 0.16;
  group.add(root);

  // 3 branching limbs radiating outward
  const limbAngles = [0.2 + seed * 0.4, 2.3 + seed * 0.4, 4.4 + seed * 0.4];
  limbAngles.forEach((ang, idx) => {
    const dirX = Math.cos(ang);
    const dirZ = Math.sin(ang);
    const endX = dirX * (0.62 + (idx % 2) * 0.2);
    const endY = 2.45 + idx * 0.16;
    const endZ = dirZ * (0.58 + ((idx + 1) % 2) * 0.18);

    const limbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.04, 1.48, 0),
      new THREE.Vector3(endX * 0.55, 2.02, endZ * 0.55),
      new THREE.Vector3(endX, endY, endZ),
    ]);
    const limb = new THREE.Mesh(new THREE.TubeGeometry(limbCurve, 8, 0.085, 8, false), trunkMat);
    group.add(limb);

    const crownGeo = new THREE.IcosahedronGeometry(0.86 + (idx === 1 ? 0.24 : 0), 2);
    const pos = crownGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const bump = 1 + Math.sin(vx * 3.8 + seed + idx) * 0.12 + Math.cos(vz * 3.6 - idx) * 0.11;
      pos.setXYZ(i, vx * bump, vy * bump * 0.86, vz * bump);
    }
    crownGeo.computeVertexNormals();

    const crown = new THREE.Mesh(crownGeo, foliageMats[idx % foliageMats.length]);
    crown.position.set(endX, endY + 0.34, endZ);
    crown.castShadow = true;
    group.add(crown);
  });

  // Top canopy crown tying the silhouette together
  const topCrown = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.06, 2),
    foliageMats[Math.abs(Math.floor(seed)) % foliageMats.length]
  );
  topCrown.scale.set(1.1, 0.82, 1.05);
  topCrown.position.set(0, 3.05, 0);
  topCrown.castShadow = true;
  group.add(topCrown);

  return group;
}

/**
 * Multi-ribbed pleated Saguaro cactus with curved tubular arms & rounded blossom caps.
 */
function createRibbedCylinderGeometry(
  topR: number,
  botR: number,
  height: number,
  ribs = 8
): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(topR, botR, height, ribs * 4, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const flute = 1 + Math.cos(angle * ribs) * 0.14;
    pos.setX(i, x * flute);
    pos.setZ(i, z * flute);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createPleatedCactusGroup(
  seed: number,
  cactusMat: THREE.Material,
  flowerMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const h = 2.25 + (Math.abs(seed) % 3) * 0.32;

  const stem = new THREE.Mesh(createRibbedCylinderGeometry(0.18, 0.24, h, 8), cactusMat);
  stem.position.y = h / 2;
  stem.castShadow = true;
  group.add(stem);

  const stemCap = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 12), cactusMat);
  stemCap.position.y = h;
  group.add(stemCap);

  // Subtle desert blossom bud atop select cacti
  if (Math.abs(Math.floor(seed)) % 2 === 0) {
    const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08, 0), flowerMat);
    flower.position.set(0.03, h + 0.18, 0);
    group.add(flower);
  }

  const curveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, h * 0.52, 0),
    new THREE.Vector3(-0.44, h * 0.54, 0),
    new THREE.Vector3(-0.5, h * 0.84, 0),
  ]);
  const armL = new THREE.Mesh(new THREE.TubeGeometry(curveL, 14, 0.115, 12, false), cactusMat);
  armL.castShadow = true;
  group.add(armL);
  const capL = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), cactusMat);
  capL.position.set(-0.5, h * 0.84, 0);
  group.add(capL);

  const curveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, h * 0.62, 0),
    new THREE.Vector3(0.42, h * 0.64, 0),
    new THREE.Vector3(0.46, h * 0.90, 0),
  ]);
  const armR = new THREE.Mesh(new THREE.TubeGeometry(curveR, 14, 0.105, 12, false), cactusMat);
  armR.castShadow = true;
  group.add(armR);
  const capR = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), cactusMat);
  capR.position.set(0.46, h * 0.90, 0);
  group.add(capR);

  return group;
}

/**
 * Multi-tier alpine evergreen pine with drooping scalloped boughs & layered snow ledges.
 */
export function createAlpinePineGroup(
  seed: number,
  trunkMat: THREE.Material,
  pineMat: THREE.Material,
  snowMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.25, 1.6, 12), trunkMat);
  trunk.position.y = 0.8;
  trunk.castShadow = true;
  group.add(trunk);

  const tiers = [
    { r: 1.52, h: 2.15, y: 2.05, sr: 1.24, sh: 0.72, sy: 2.48 },
    { r: 1.18, h: 1.85, y: 3.12, sr: 0.94, sh: 0.64, sy: 3.50 },
    { r: 0.82, h: 1.45, y: 4.02, sr: 0.66, sh: 0.56, sy: 4.34 },
  ];
  tiers.forEach((t, idx) => {
    const bough = new THREE.Mesh(createScallopedPineConeGeometry(t.r, t.h, seed + idx * 1.4), pineMat);
    bough.position.y = t.y;
    bough.castShadow = true;
    group.add(bough);

    const snow = new THREE.Mesh(
      createScallopedPineConeGeometry(t.sr, t.sh, seed + idx * 1.4 + 0.5),
      snowMat
    );
    snow.position.y = t.sy;
    group.add(snow);
  });

  return group;
}

/**
 * Multi-part procedural Sunset building: plinth, facade, cornice, pitched mansard crown, awning & rooftop HVAC.
 */
export function createSunsetBuildingGroup(
  w: number,
  h: number,
  d: number,
  side: number,
  facadeMat: THREE.Material,
  roofMat: THREE.Material,
  plinthMat: THREE.Material,
  awningMat: THREE.Material,
  metalMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  // Concrete foundation plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, 0.36, d + 0.28), plinthMat);
  plinth.position.y = 0.18;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Main textured body
  const house = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
  house.position.y = h / 2 + 0.24;
  house.castShadow = true;
  house.receiveShadow = true;
  group.add(house);

  // Stepped cornice & pitched mansard roofline
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.68, 0.26, d + 0.68), roofMat);
  cornice.position.y = h + 0.37;
  group.add(cornice);

  const crown = new THREE.Mesh(
    new THREE.CylinderGeometry(Math.min(w, d) * 0.36, Math.max(w, d) * 0.56, 0.96, 4),
    roofMat
  );
  crown.rotation.y = Math.PI / 4;
  crown.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
  crown.position.y = h + 0.96;
  group.add(crown);

  // Rooftop HVAC mechanical box & exhaust duct
  const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.56, 1.35), metalMat);
  hvac.position.set(side * 0.4, h + 1.44, -0.5);
  group.add(hvac);

  // Curved storefront awning
  const awning = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.46, 4.0, 12, 1, false, 0, Math.PI),
    awningMat
  );
  awning.rotation.x = Math.PI / 2;
  awning.rotation.z = side > 0 ? Math.PI : 0;
  awning.position.set(-side * (w / 2 + 0.1), 2.38, 0);
  group.add(awning);

  // Balcony slab accent ledge
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, d * 0.72), plinthMat);
  ledge.position.set(-side * (w / 2 + 0.14), 2.86, 0);
  group.add(ledge);

  return group;
}

/**
 * Multi-tier cyberpunk/Art-Deco skyscraper with podium, setback crown, neon vertical ribs, spire & beacon.
 */
export function createCyberSkyscraperGroup(
  w: number,
  h: number,
  d: number,
  side: number,
  hasSpire: boolean,
  towerMat: THREE.Material,
  trimMat: THREE.Material,
  neonMat: THREE.Material,
  beaconMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  // Heavy podium base
  const podium = new THREE.Mesh(new THREE.BoxGeometry(w + 0.75, 2.2, d + 0.65), trimMat);
  podium.position.y = 1.1;
  group.add(podium);

  // Main tower shaft
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat);
  shaft.position.y = h / 2 + 1.2;
  group.add(shaft);

  // Glowing vertical corner neon accent ribs facing the highway
  const roadFaceX = -side * (w / 2 + 0.05);
  [-d / 2 + 0.18, d / 2 - 0.18].forEach((rz) => {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.11, h * 0.92, 0.11), neonMat);
    rib.position.set(roadFaceX, h * 0.5 + 1.2, rz);
    group.add(rib);
  });

  // Upper setback terrace + glowing crown band
  const setbackH = 2.0;
  const setback = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, setbackH, d * 0.72), trimMat);
  setback.position.y = h + 1.2 + setbackH / 2;
  group.add(setback);

  const haloBand = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.22, d * 0.76), neonMat);
  haloBand.position.y = h + 1.2 + setbackH - 0.25;
  group.add(haloBand);

  if (hasSpire) {
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.24, 4.2, 12), trimMat);
    spire.position.y = h + 1.2 + setbackH + 2.1;
    group.add(spire);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), beaconMat);
    beacon.position.y = h + 1.2 + setbackH + 4.25;
    group.add(beacon);
  }

  return group;
}

/**
 * Iconic overhead highway steel truss sign gantry with concrete plinths, cross-bracing,
 * procedural CanvasTexture signboard & downlight fixtures.
 */
export function createHighwayGantryGroup(
  roadWidth: number,
  signTex: THREE.CanvasTexture,
  steelMat: THREE.Material,
  concreteMat: THREE.Material,
  lampMat: THREE.Material,
  castShadow: boolean
): THREE.Group {
  const group = new THREE.Group();
  const halfSpan = roadWidth / 2 + 1.15;
  const height = 6.2;

  [-1, 1].forEach((side) => {
    const x = side * halfSpan;
    // Beveled concrete footing plinth
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.7, 10), concreteMat);
    plinth.position.set(x, 0.35, 0);
    group.add(plinth);

    // Twin vertical truss legs
    [-0.22, 0.22].forEach((oz) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, height, 10), steelMat);
      leg.position.set(x, height / 2 + 0.35, oz);
      leg.castShadow = castShadow;
      group.add(leg);
    });

    // Horizontal cross-ties connecting twin legs
    for (let ry = 1.6; ry <= height; ry += 1.4) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.52), steelMat);
      tie.position.set(x, ry, 0);
      group.add(tie);
    }
  });

  // Overhead horizontal truss bridge
  const spanLen = halfSpan * 2 + 0.4;
  [-0.24, 0.24].forEach((oy) => {
    const chord = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, spanLen, 10), steelMat);
    chord.rotation.z = Math.PI / 2;
    chord.position.set(0, height + oy, 0);
    chord.castShadow = castShadow;
    group.add(chord);
  });

  // Diagonal web braces
  const webGeo = new THREE.BoxGeometry(0.08, 0.62, 0.08);
  for (let wx = -halfSpan + 0.8; wx < halfSpan - 0.5; wx += 1.4) {
    const brace = new THREE.Mesh(webGeo, steelMat);
    brace.position.set(wx, height, 0);
    brace.rotation.z = 0.52;
    group.add(brace);
  }

  // Main overhead directional signboard facing oncoming player (+Z)
  const signW = Math.min(roadWidth * 0.78, 7.2);
  const signH = signW * (160 / 512);
  const backing = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.18, signH + 0.16, 0.14), steelMat);
  backing.position.set(0, height, 0.28);
  backing.castShadow = castShadow;
  group.add(backing);

  const faceMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.34,
    metalness: 0.22,
    emissiveMap: signTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.24,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), faceMat);
  face.position.set(0, height, 0.36);
  group.add(face);

  // Overhead gantry sign floodlight bar
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(signW * 0.66, 0.08, 0.08), lampMat);
  lightBar.position.set(0, height - signH / 2 - 0.16, 0.44);
  group.add(lightBar);

  return group;
}
