import * as THREE from 'three';
import { BiomeId } from './types';

export interface VehicleMaterialTextures {
  carbonMap: THREE.CanvasTexture;
  carbonNormalMap: THREE.CanvasTexture;
  carbonRoughnessMap: THREE.CanvasTexture;
  carbonBumpMap: THREE.CanvasTexture;
  tireTreadBumpMap: THREE.CanvasTexture;
  tireTreadNormalMap: THREE.CanvasTexture;
  tireRoughnessMap: THREE.CanvasTexture;
  brakeRotorMap: THREE.CanvasTexture;
  brakeRotorNormalMap: THREE.CanvasTexture;
  brakeRotorRoughnessMap: THREE.CanvasTexture;
  brakeRotorMetalnessMap: THREE.CanvasTexture;
  metalBrushedNormalMap: THREE.CanvasTexture;
  metalBrushedRoughnessMap: THREE.CanvasTexture;
}

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltTwoWayMap: THREE.CanvasTexture;
  asphaltRoughnessMap: THREE.CanvasTexture;
  asphaltNormalMap: THREE.CanvasTexture;
  asphaltBumpMap: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkNormalMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  desertSandMap: THREE.CanvasTexture;
  snowGroundMap: THREE.CanvasTexture;
  groundNormalMap: THREE.CanvasTexture;
  groundRoughnessMap: THREE.CanvasTexture;
  groundBumpMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  facadeMaps: THREE.CanvasTexture[];
  facadeNormalMap: THREE.CanvasTexture;
  facadeRoughnessMap: THREE.CanvasTexture;
  nightTowerMaps: THREE.CanvasTexture[];
  nightTowerNormalMap: THREE.CanvasTexture;
  nightTowerRoughnessMap: THREE.CanvasTexture;
  highwaySignMaps: Record<BiomeId, THREE.CanvasTexture>;
  vehicle: VehicleMaterialTextures;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function applyTextureSettings(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height canvas into a seamless tangent-space RGB normal map
 * using a wrapped 3×3 Sobel filter.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dX;
      const ny = -dY;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return applyTextureSettings(new THREE.CanvasTexture(outCanvas), false, anisotropy, repeatX, repeatY);
}

function buildAsphaltTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  twoWayMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const drawBase = (
    ctx: CanvasRenderingContext2D,
    rCtx?: CanvasRenderingContext2D,
    bCtx?: CanvasRenderingContext2D
  ) => {
    ctx.fillStyle = '#1f2836';
    ctx.fillRect(0, 0, 512, 512);
    if (rCtx) {
      rCtx.fillStyle = '#d4d4d4';
      rCtx.fillRect(0, 0, 512, 512);
    }
    if (bCtx) {
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, 512, 512);
    }

    // Polished tire-wear tracks in all 3 lanes (lower roughness for realistic specular streak)
    const trackCenters = [102, 256, 410];
    trackCenters.forEach((cx) => {
      const grad = ctx.createLinearGradient(cx - 48, 0, cx + 48, 0);
      grad.addColorStop(0, 'rgba(10, 14, 22, 0)');
      grad.addColorStop(0.28, 'rgba(8, 12, 20, 0.34)');
      grad.addColorStop(0.5, 'rgba(25, 32, 44, 0.04)');
      grad.addColorStop(0.72, 'rgba(8, 12, 20, 0.34)');
      grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 48, 0, 96, 512);

      if (rCtx) {
        const rGrad = rCtx.createLinearGradient(cx - 48, 0, cx + 48, 0);
        rGrad.addColorStop(0, 'rgba(255,255,255,0)');
        rGrad.addColorStop(0.3, 'rgba(68,68,68,0.68)');
        rGrad.addColorStop(0.7, 'rgba(68,68,68,0.68)');
        rGrad.addColorStop(1, 'rgba(255,255,255,0)');
        rCtx.fillStyle = rGrad;
        rCtx.fillRect(cx - 48, 0, 96, 512);
      }

      if (bCtx) {
        const bGrad = bCtx.createLinearGradient(cx - 48, 0, cx + 48, 0);
        bGrad.addColorStop(0, 'rgba(128,128,128,0)');
        bGrad.addColorStop(0.3, 'rgba(92,92,92,0.4)');
        bGrad.addColorStop(0.7, 'rgba(92,92,92,0.4)');
        bGrad.addColorStop(1, 'rgba(128,128,128,0)');
        bCtx.fillStyle = bGrad;
        bCtx.fillRect(cx - 48, 0, 96, 512);
      }
    });

    // Subtle puddle/damp sheen patches encoded into roughness map for wet PBR reflections
    if (rCtx) {
      for (let i = 0; i < 8; i++) {
        const px = 40 + ((i * 73) % 432);
        const py = 30 + ((i * 119) % 452);
        const rx = 28 + (i % 3) * 18;
        const ry = 42 + (i % 2) * 24;
        const pGrad = rCtx.createRadialGradient(px, py, 4, px, py, ry);
        pGrad.addColorStop(0, 'rgba(38,38,38,0.42)');
        pGrad.addColorStop(1, 'rgba(38,38,38,0)');
        rCtx.fillStyle = pGrad;
        rCtx.beginPath();
        rCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        rCtx.fill();
      }
    }

    // Fine stone aggregate grain across albedo, roughness & height/normal maps
    for (let i = 0; i < 8600; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const size = 1 + Math.random() * 1.7;
      const v = 22 + Math.floor(Math.random() * 38);
      ctx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 12})`;
      ctx.fillRect(x, y, size, size);

      if (rCtx) {
        const rv = 158 + Math.floor(Math.random() * 88);
        rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.55)`;
        rCtx.fillRect(x, y, size, size);
      }
      if (bCtx) {
        const bv = 64 + Math.floor(Math.random() * 132);
        bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
        bCtx.fillRect(x, y, size, size);
      }
    }

    // Tar expansion joint crack & sealing strips
    ctx.strokeStyle = 'rgba(10, 15, 24, 0.52)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 256);
    ctx.lineTo(512, 256);
    ctx.stroke();

    if (bCtx) {
      bCtx.strokeStyle = '#181818';
      bCtx.lineWidth = 3;
      bCtx.beginPath();
      bCtx.moveTo(0, 256);
      bCtx.lineTo(512, 256);
      bCtx.stroke();
    }

    // Crisp outer shoulder lines & raised rumble strips
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(10, 0, 10, 512);
    ctx.fillRect(492, 0, 10, 512);

    ctx.fillStyle = '#f59e0b';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(0, y, 6, 30);
      ctx.fillRect(506, y, 6, 30);
      if (bCtx) {
        bCtx.fillStyle = '#ececec';
        bCtx.fillRect(0, y, 7, 26);
        bCtx.fillRect(505, y, 7, 26);
      }
    }
  };

  const [colCanvas, ctx] = makeCanvas(512, 512);
  const [rCanvas, rCtx] = makeCanvas(512, 512);
  const [bCanvas, bCtx] = makeCanvas(512, 512);
  drawBase(ctx, rCtx, bCtx);
  ctx.fillStyle = '#facc15';
  [179, 333].forEach((lx) => {
    for (let y = 16; y < 512; y += 128) {
      ctx.fillRect(lx - 4, y, 8, 66);
      bCtx.fillStyle = '#cfcfcf';
      bCtx.fillRect(lx - 4, y, 8, 66);
      rCtx.fillStyle = '#909090';
      rCtx.fillRect(lx - 4, y, 8, 66);
    }
  });

  const [twCanvas, twCtx] = makeCanvas(512, 512);
  drawBase(twCtx);
  twCtx.fillStyle = 'rgba(239, 68, 68, 0.08)';
  twCtx.fillRect(20, 0, 152, 512);
  twCtx.fillStyle = '#f59e0b';
  twCtx.fillRect(171, 0, 6, 512);
  twCtx.fillRect(182, 0, 6, 512);
  twCtx.fillStyle = '#f8fafc';
  for (let y = 16; y < 512; y += 128) {
    twCtx.fillRect(329, y, 8, 66);
  }

  return {
    map: applyTextureSettings(new THREE.CanvasTexture(colCanvas), true, anisotropy, 1, 2),
    twoWayMap: applyTextureSettings(new THREE.CanvasTexture(twCanvas), true, anisotropy, 1, 2),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 1, 2),
    normalMap: heightCanvasToNormalTexture(bCanvas, 2.2, anisotropy, 1, 2),
    bumpMap: applyTextureSettings(new THREE.CanvasTexture(bCanvas), false, anisotropy, 1, 2),
  };
}

function buildCarbonFiberTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 128;
  const [cCanvas, ctx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#808080';
  rCtx.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const ix = (x / cell) | 0;
      const iy = (y / cell) | 0;
      const phase = (ix + iy) % 4;

      if (phase === 0 || phase === 1) {
        const g = ctx.createLinearGradient(x, y, x + cell, y);
        g.addColorStop(0, '#0a0f1d');
        g.addColorStop(0.5, '#3b4a62');
        g.addColorStop(1, '#111827');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cell, cell - 1);

        const bg = bCtx.createLinearGradient(x, y, x + cell, y);
        bg.addColorStop(0, '#2a2a2a');
        bg.addColorStop(0.5, '#ececec');
        bg.addColorStop(1, '#2a2a2a');
        bCtx.fillStyle = bg;
        bCtx.fillRect(x, y, cell, cell - 1);

        rCtx.fillStyle = '#424242';
        rCtx.fillRect(x, y, cell, cell - 1);
      } else {
        const g = ctx.createLinearGradient(x, y, x, y + cell);
        g.addColorStop(0, '#0b1220');
        g.addColorStop(0.5, '#253144');
        g.addColorStop(1, '#0f172a');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cell - 1, cell);

        const bg = bCtx.createLinearGradient(x, y, x, y + cell);
        bg.addColorStop(0, '#222222');
        bg.addColorStop(0.5, '#cbcbcb');
        bg.addColorStop(1, '#222222');
        bCtx.fillStyle = bg;
        bCtx.fillRect(x, y, cell - 1, cell);

        rCtx.fillStyle = '#9c9c9c';
        rCtx.fillRect(x, y, cell - 1, cell);
      }
    }
  }

  return {
    map: applyTextureSettings(new THREE.CanvasTexture(cCanvas), true, anisotropy, 6, 6),
    normalMap: heightCanvasToNormalTexture(bCanvas, 2.8, anisotropy, 6, 6),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 6, 6),
    bumpMap: applyTextureSettings(new THREE.CanvasTexture(bCanvas), false, anisotropy, 6, 6),
  };
}

function buildTireTreadTextures(anisotropy: number): {
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [canvas, ctx] = makeCanvas(256, 256);
  const [rCanvas, rCtx] = makeCanvas(256, 256);

  ctx.fillStyle = '#cfcfcf';
  ctx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, 256, 256);

  // Longitudinal water-evacuation channels
  ctx.fillStyle = '#1a1a1a';
  rCtx.fillStyle = '#f5f5f5';
  [52, 112, 144, 204].forEach((x) => {
    ctx.fillRect(x - 6, 0, 12, 256);
    rCtx.fillRect(x - 6, 0, 12, 256);
  });

  // Angled shoulder sipes & tread blocks
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 5;
  rCtx.strokeStyle = '#f2f2f2';
  rCtx.lineWidth = 5;
  for (let y = -16; y < 272; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y + 10);
    ctx.lineTo(118, y);
    ctx.moveTo(256, y + 10);
    ctx.lineTo(138, y);
    ctx.stroke();

    rCtx.beginPath();
    rCtx.moveTo(0, y + 10);
    rCtx.lineTo(118, y);
    rCtx.moveTo(256, y + 10);
    rCtx.lineTo(138, y);
    rCtx.stroke();
  }

  return {
    bumpMap: applyTextureSettings(new THREE.CanvasTexture(canvas), false, anisotropy, 4, 2),
    normalMap: heightCanvasToNormalTexture(canvas, 3.0, anisotropy, 4, 2),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 4, 2),
  };
}

function buildBrakeRotorTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const [hCanvas, hCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);
  const [mCanvas, mCtx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#526175';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#b4b4b4';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#585858';
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = '#f0f0f0';
  mCtx.fillRect(0, 0, size, size);

  // Concentric brushed steel wear rings
  for (let r = 20; r < 124; r += 3) {
    const shade = 105 + Math.floor(Math.sin(r * 0.9) * 28);
    ctx.strokeStyle = `rgb(${shade}, ${shade + 6}, ${shade + 14})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    const hVal = 155 + Math.floor(Math.sin(r * 0.9) * 35);
    hCtx.strokeStyle = `rgb(${hVal},${hVal},${hVal})`;
    hCtx.lineWidth = 2;
    hCtx.beginPath();
    hCtx.arc(cx, cy, r, 0, Math.PI * 2);
    hCtx.stroke();

    const rVal = 65 + Math.floor(Math.abs(Math.cos(r * 0.7)) * 45);
    rCtx.strokeStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.arc(cx, cy, r, 0, Math.PI * 2);
    rCtx.stroke();
  }

  // Dark anodized inner hat (lower metalness, higher roughness)
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  rCtx.fillStyle = '#b8b8b8';
  rCtx.beginPath();
  rCtx.arc(cx, cy, 42, 0, Math.PI * 2);
  rCtx.fill();
  mCtx.fillStyle = '#707070';
  mCtx.beginPath();
  mCtx.arc(cx, cy, 42, 0, Math.PI * 2);
  mCtx.fill();

  // Cross-drilled ventilation holes
  ctx.fillStyle = '#090f1d';
  hCtx.fillStyle = '#101010';
  rCtx.fillStyle = '#f5f5f5';
  mCtx.fillStyle = '#101010';
  for (let arm = 0; arm < 10; arm++) {
    const baseAngle = (arm * Math.PI * 2) / 10;
    for (let step = 0; step < 3; step++) {
      const r = 64 + step * 18;
      const a = baseAngle + step * 0.14;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      [ctx, hCtx, rCtx, mCtx].forEach((c) => {
        c.beginPath();
        c.arc(px, py, 3.8, 0, Math.PI * 2);
        c.fill();
      });
    }
  }

  return {
    map: applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 1, 1),
    normalMap: heightCanvasToNormalTexture(hCanvas, 2.5, anisotropy, 1, 1),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 1, 1),
    metalnessMap: applyTextureSettings(new THREE.CanvasTexture(mCanvas), false, anisotropy, 1, 1),
  };
}

function buildBrushedMetalTextures(anisotropy: number): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [hCanvas, hCtx] = makeCanvas(256, 256);
  const [rCanvas, rCtx] = makeCanvas(256, 256);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = '#525252';
  rCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const shade = 104 + Math.floor(Math.random() * 48);
    hCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    hCtx.fillRect(0, y, 256, 1);

    const rShade = 42 + Math.floor(Math.random() * 68);
    rCtx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
    rCtx.fillRect(0, y, 256, 1);
  }

  return {
    normalMap: heightCanvasToNormalTexture(hCanvas, 1.4, anisotropy, 2, 2),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 2, 2),
  };
}

function buildSidewalkTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const [canvas, ctx] = makeCanvas(256, 256);
  const [hCanvas, hCtx] = makeCanvas(256, 256);

  ctx.fillStyle = '#8b95a5';
  ctx.fillRect(0, 0, 256, 256);
  hCtx.fillStyle = '#b4b4b4';
  hCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 118 + Math.floor(Math.random() * 42);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.48)`;
    ctx.fillRect(x, y, 2, 2);

    const hv = 135 + Math.floor(Math.random() * 55);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.58)';
  ctx.lineWidth = 3;
  hCtx.strokeStyle = '#383838';
  hCtx.lineWidth = 4;
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    hCtx.beginPath();
    hCtx.moveTo(0, y);
    hCtx.lineTo(256, y);
    hCtx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();
  hCtx.beginPath();
  hCtx.moveTo(128, 0);
  hCtx.lineTo(128, 256);
  hCtx.stroke();

  // Hazard curb edge striping
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);
  ctx.fillStyle = '#475569';
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(0, y, 10, 32);
    ctx.fillRect(246, y, 10, 32);
  }

  return {
    map: applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 1, 4),
    normalMap: heightCanvasToNormalTexture(hCanvas, 2.0, anisotropy, 1, 4),
  };
}

function buildGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1b5431';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 3000; i++) {
    const g = 72 + Math.floor(Math.random() * 52);
    const r = 22 + Math.floor(Math.random() * 28);
    const b = 28 + Math.floor(Math.random() * 22);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 4);
  }

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 6, 4);
}

function buildDesertSandTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#c88a4b';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 16) {
    const grad = ctx.createLinearGradient(0, y, 0, y + 16);
    grad.addColorStop(0, 'rgba(245, 200, 130, 0.30)');
    grad.addColorStop(0.5, 'rgba(195, 130, 68, 0.0)');
    grad.addColorStop(1, 'rgba(120, 58, 22, 0.24)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, 256, 16);
  }

  for (let i = 0; i < 3000; i++) {
    const r = 175 + Math.floor(Math.random() * 52);
    const g = 115 + Math.floor(Math.random() * 44);
    const b = 55 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgba(${r},${g},${b},0.62)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 6, 4);
}

function buildSnowGroundTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#dcebfa';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 3000; i++) {
    const bright = Math.random() > 0.40;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.75)' : 'rgba(147,197,253,0.34)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 6, 4);
}

function buildGroundPbrTextures(anisotropy: number): {
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [canvas, ctx] = makeCanvas(256, 256);
  const [rCanvas, rCtx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, 256, 256);

  // Subtle horizontal ripple waves
  for (let y = 0; y < 256; y += 16) {
    const grad = ctx.createLinearGradient(0, y, 0, y + 16);
    grad.addColorStop(0, 'rgba(210,210,210,0.35)');
    grad.addColorStop(0.5, 'rgba(128,128,128,0)');
    grad.addColorStop(1, 'rgba(60,60,60,0.32)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, 256, 16);
  }

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 70 + Math.floor(Math.random() * 116);
    ctx.fillStyle = `rgba(${v},${v},${v},0.48)`;
    ctx.fillRect(x, y, 4, 3);

    const rv = 175 + Math.floor(Math.random() * 75);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.5)`;
    rCtx.fillRect(x, y, 4, 3);
  }

  return {
    bumpMap: applyTextureSettings(new THREE.CanvasTexture(canvas), false, anisotropy, 6, 4),
    normalMap: heightCanvasToNormalTexture(canvas, 2.2, anisotropy, 6, 4),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 6, 4),
  };
}

function buildContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);
  ctx.save();
  ctx.translate(64, 128);
  ctx.scale(1, 2);
  const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildFacadeTexture(baseHex: string, accentHex: string, anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let y = 0; y < 256; y += 16) {
    ctx.fillRect(0, y, 256, 1.5);
  }

  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.055)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillRect(0, 168, 256, 10);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 161, 256, 7);

  for (let row = 0; row < 2; row++) {
    const wy = 34 + row * 68;
    for (let col = 0; col < 3; col++) {
      const wx = 26 + col * 76;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(wx - 4, wy - 4, 56, 44);
      const lit = (row + col) % 2 === 0;
      const wGrad = ctx.createLinearGradient(wx, wy, wx, wy + 36);
      if (lit) {
        wGrad.addColorStop(0, '#fef08a');
        wGrad.addColorStop(1, '#f59e0b');
      } else {
        wGrad.addColorStop(0, '#334155');
        wGrad.addColorStop(1, '#1e293b');
      }
      ctx.fillStyle = wGrad;
      ctx.fillRect(wx, wy, 48, 36);

      ctx.fillStyle = lit ? 'rgba(255,255,255,0.28)' : 'rgba(148,163,184,0.22)';
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + 22, wy);
      ctx.lineTo(wx + 8, wy + 36);
      ctx.lineTo(wx, wy + 36);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.fillRect(wx + 23, wy, 2, 36);
      ctx.fillRect(wx, wy + 17, 48, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(wx - 6, wy + 38, 60, 4);
    }
  }

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 1, 1);
}

function buildFacadePbrMaps(anisotropy: number): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [hCanvas, hCtx] = makeCanvas(256, 256);
  const [rCanvas, rCtx] = makeCanvas(256, 256);

  // Rough stucco base
  hCtx.fillStyle = '#a0a0a0';
  hCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, 256, 256);

  // Brick/stucco courses
  hCtx.fillStyle = '#787878';
  for (let y = 0; y < 256; y += 16) {
    hCtx.fillRect(0, y, 256, 2);
  }
  // Raised cornice band
  hCtx.fillStyle = '#dcdcdc';
  hCtx.fillRect(0, 0, 256, 14);
  hCtx.fillRect(0, 160, 256, 12);

  // Recessed mirror-smooth glass windows
  for (let row = 0; row < 2; row++) {
    const wy = 34 + row * 68;
    for (let col = 0; col < 3; col++) {
      const wx = 26 + col * 76;
      hCtx.fillStyle = '#202020';
      hCtx.fillRect(wx, wy, 48, 36);
      // Raised sill & mullions
      hCtx.fillStyle = '#f0f0f0';
      hCtx.fillRect(wx - 6, wy + 38, 60, 4);
      hCtx.fillRect(wx + 23, wy, 2, 36);
      hCtx.fillRect(wx, wy + 17, 48, 2);

      // Glossy glass roughness vs matte walls
      rCtx.fillStyle = '#1f1f1f';
      rCtx.fillRect(wx, wy, 48, 36);
    }
  }

  return {
    normalMap: heightCanvasToNormalTexture(hCanvas, 2.4, anisotropy, 1, 1),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 1, 1),
  };
}

function buildNightTowerTexture(neonColor: string, anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#090f20';
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = '#142042';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 5, 512);
  }
  ctx.fillStyle = '#0f172a';
  for (let y = 0; y < 512; y += 26) {
    ctx.fillRect(0, y, 256, 4);
  }

  for (let y = 18; y < 490; y += 26) {
    for (let x = 14; x < 240; x += 32) {
      const r = Math.random();
      if (r > 0.34) {
        ctx.fillStyle = r > 0.78 ? neonColor : r > 0.56 ? '#fde68a' : '#38bdf8';
        ctx.fillRect(x, y, 16, 12);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(x, y, 16, 3);
      } else {
        ctx.fillStyle = '#16213d';
        ctx.fillRect(x, y, 16, 12);
      }
    }
  }

  ctx.fillStyle = neonColor;
  ctx.fillRect(0, 8, 256, 8);
  ctx.fillRect(0, 248, 256, 4);
  ctx.fillRect(0, 496, 256, 6);

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 1, 1);
}

function buildNightTowerPbrMaps(anisotropy: number): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [hCanvas, hCtx] = makeCanvas(256, 512);
  const [rCanvas, rCtx] = makeCanvas(256, 512);

  // Recessed smooth glass panels
  hCtx.fillStyle = '#404040';
  hCtx.fillRect(0, 0, 256, 512);
  rCtx.fillStyle = '#222222';
  rCtx.fillRect(0, 0, 256, 512);

  // Protruding rougher metal mullions
  hCtx.fillStyle = '#e0e0e0';
  rCtx.fillStyle = '#9c9c9c';
  for (let x = 0; x < 256; x += 32) {
    hCtx.fillRect(x, 0, 6, 512);
    rCtx.fillRect(x, 0, 6, 512);
  }
  for (let y = 0; y < 512; y += 26) {
    hCtx.fillRect(0, y, 256, 5);
    rCtx.fillRect(0, y, 256, 5);
  }

  return {
    normalMap: heightCanvasToNormalTexture(hCanvas, 2.2, anisotropy, 1, 1),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 1, 1),
  };
}

function buildHighwaySignTexture(
  bgHex: string,
  borderHex: string,
  line1: string,
  line2: string,
  anisotropy: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 50px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line1, 256, 58);

  ctx.fillStyle = borderHex;
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(line2, 256, 114);

  // Subtle metallic highway reflector sheen
  const sheen = ctx.createLinearGradient(0, 0, 512, 160);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 160);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(anisotropy: number): ProceduralTextureSet {
  const asphalt = buildAsphaltTextures(anisotropy);
  const carbon = buildCarbonFiberTextures(anisotropy);
  const tireTread = buildTireTreadTextures(anisotropy);
  const brakeRotor = buildBrakeRotorTextures(anisotropy);
  const metalBrushed = buildBrushedMetalTextures(anisotropy);
  const sidewalk = buildSidewalkTextures(anisotropy);
  const grassMap = buildGrassTexture(anisotropy);
  const desertSandMap = buildDesertSandTexture(anisotropy);
  const snowGroundMap = buildSnowGroundTexture(anisotropy);
  const groundPbr = buildGroundPbrTextures(anisotropy);
  const contactShadowMap = buildContactShadowTexture();

  const facadeConfigs: Array<[string, string]> = [
    ['#d98f79', '#9a3412'],
    ['#cbd5e1', '#1e3a8a'],
    ['#e5c99f', '#b45309'],
    ['#9db4ab', '#166534'],
    ['#b8a6c9', '#581c87'],
  ];
  const facadeMaps = facadeConfigs.map(([base, accent]) =>
    buildFacadeTexture(base, accent, anisotropy)
  );
  const facadePbr = buildFacadePbrMaps(anisotropy);

  const nightTowerMaps = ['#22d3ee', '#f472b6', '#a78bfa'].map((col) =>
    buildNightTowerTexture(col, anisotropy)
  );
  const nightTowerPbr = buildNightTowerPbrMaps(anisotropy);

  const highwaySignMaps: Record<BiomeId, THREE.CanvasTexture> = {
    sunset: buildHighwaySignTexture('#065f46', '#fde047', 'COASTAL HWY 1', 'EXIT 42  ▲  2 KM', anisotropy),
    desert: buildHighwaySignTexture('#78350f', '#fdba74', 'CANYON ROUTE 66', 'RED ROCK  ▲  4 KM', anisotropy),
    snow: buildHighwaySignTexture('#1e3a8a', '#bae6fd', 'ALPINE PASS 9', 'SUMMIT  ▲  3 KM', anisotropy),
    night: buildHighwaySignTexture('#0f172a', '#22d3ee', 'CYBER EXPRESS', 'SECTOR 7  ▲  1 KM', anisotropy),
  };

  return {
    asphaltMap: asphalt.map,
    asphaltTwoWayMap: asphalt.twoWayMap,
    asphaltRoughnessMap: asphalt.roughnessMap,
    asphaltNormalMap: asphalt.normalMap,
    asphaltBumpMap: asphalt.bumpMap,
    sidewalkMap: sidewalk.map,
    sidewalkNormalMap: sidewalk.normalMap,
    grassMap,
    desertSandMap,
    snowGroundMap,
    groundNormalMap: groundPbr.normalMap,
    groundRoughnessMap: groundPbr.roughnessMap,
    groundBumpMap: groundPbr.bumpMap,
    contactShadowMap,
    facadeMaps,
    facadeNormalMap: facadePbr.normalMap,
    facadeRoughnessMap: facadePbr.roughnessMap,
    nightTowerMaps,
    nightTowerNormalMap: nightTowerPbr.normalMap,
    nightTowerRoughnessMap: nightTowerPbr.roughnessMap,
    highwaySignMaps,
    vehicle: {
      carbonMap: carbon.map,
      carbonNormalMap: carbon.normalMap,
      carbonRoughnessMap: carbon.roughnessMap,
      carbonBumpMap: carbon.bumpMap,
      tireTreadBumpMap: tireTread.bumpMap,
      tireTreadNormalMap: tireTread.normalMap,
      tireRoughnessMap: tireTread.roughnessMap,
      brakeRotorMap: brakeRotor.map,
      brakeRotorNormalMap: brakeRotor.normalMap,
      brakeRotorRoughnessMap: brakeRotor.roughnessMap,
      brakeRotorMetalnessMap: brakeRotor.metalnessMap,
      metalBrushedNormalMap: metalBrushed.normalMap,
      metalBrushedRoughnessMap: metalBrushed.roughnessMap,
    },
    dispose: () => {
      asphalt.map.dispose();
      asphalt.twoWayMap.dispose();
      asphalt.roughnessMap.dispose();
      asphalt.normalMap.dispose();
      asphalt.bumpMap.dispose();
      carbon.map.dispose();
      carbon.normalMap.dispose();
      carbon.roughnessMap.dispose();
      carbon.bumpMap.dispose();
      tireTread.bumpMap.dispose();
      tireTread.normalMap.dispose();
      tireTread.roughnessMap.dispose();
      brakeRotor.map.dispose();
      brakeRotor.normalMap.dispose();
      brakeRotor.roughnessMap.dispose();
      brakeRotor.metalnessMap.dispose();
      metalBrushed.normalMap.dispose();
      metalBrushed.roughnessMap.dispose();
      sidewalk.map.dispose();
      sidewalk.normalMap.dispose();
      grassMap.dispose();
      desertSandMap.dispose();
      snowGroundMap.dispose();
      groundPbr.normalMap.dispose();
      groundPbr.roughnessMap.dispose();
      groundPbr.bumpMap.dispose();
      contactShadowMap.dispose();
      facadeMaps.forEach((m) => m.dispose());
      facadePbr.normalMap.dispose();
      facadePbr.roughnessMap.dispose();
      nightTowerMaps.forEach((m) => m.dispose());
      nightTowerPbr.normalMap.dispose();
      nightTowerPbr.roughnessMap.dispose();
      Object.values(highwaySignMaps).forEach((m) => m.dispose());
    },
  };
}
