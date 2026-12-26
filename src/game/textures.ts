import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltTwoWayMap: THREE.CanvasTexture;
  asphaltRoughnessMap: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  desertSandMap: THREE.CanvasTexture;
  snowGroundMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  facadeMaps: THREE.CanvasTexture[];
  nightTowerMaps: THREE.CanvasTexture[];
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

function buildAsphaltTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  twoWayMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const drawBase = (ctx: CanvasRenderingContext2D, rCtx?: CanvasRenderingContext2D) => {
    ctx.fillStyle = '#1f2836';
    ctx.fillRect(0, 0, 512, 512);
    if (rCtx) {
      rCtx.fillStyle = '#d4d4d4';
      rCtx.fillRect(0, 0, 512, 512);
    }

    const trackCenters = [102, 256, 410];
    trackCenters.forEach((cx) => {
      const grad = ctx.createLinearGradient(cx - 46, 0, cx + 46, 0);
      grad.addColorStop(0, 'rgba(10, 14, 22, 0)');
      grad.addColorStop(0.28, 'rgba(10, 14, 22, 0.28)');
      grad.addColorStop(0.5, 'rgba(25, 32, 44, 0.04)');
      grad.addColorStop(0.72, 'rgba(10, 14, 22, 0.28)');
      grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 46, 0, 92, 512);

      if (rCtx) {
        const rGrad = rCtx.createLinearGradient(cx - 46, 0, cx + 46, 0);
        rGrad.addColorStop(0, 'rgba(255,255,255,0)');
        rGrad.addColorStop(0.3, 'rgba(120,120,120,0.4)');
        rGrad.addColorStop(0.7, 'rgba(120,120,120,0.4)');
        rGrad.addColorStop(1, 'rgba(255,255,255,0)');
        rCtx.fillStyle = rGrad;
        rCtx.fillRect(cx - 46, 0, 92, 512);
      }
    });

    for (let i = 0; i < 6200; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const size = 1 + Math.random() * 1.6;
      const v = 24 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 12})`;
      ctx.fillRect(x, y, size, size);

      if (rCtx) {
        const rv = 175 + Math.floor(Math.random() * 70);
        rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
        rCtx.fillRect(x, y, size, size);
      }
    }

    ctx.strokeStyle = 'rgba(10, 15, 24, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 256);
    ctx.lineTo(512, 256);
    ctx.stroke();

    // Crisp outer edge lines
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(10, 0, 10, 512);
    ctx.fillRect(492, 0, 10, 512);

    ctx.fillStyle = '#f59e0b';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(0, y, 6, 30);
      ctx.fillRect(506, y, 6, 30);
    }
  };

  const [colCanvas, ctx] = makeCanvas(512, 512);
  const [rCanvas, rCtx] = makeCanvas(512, 512);
  drawBase(ctx, rCtx);
  ctx.fillStyle = '#facc15';
  [179, 333].forEach((lx) => {
    for (let y = 16; y < 512; y += 128) {
      ctx.fillRect(lx - 4, y, 8, 66);
    }
  });

  // Two-Way road texture: solid double red/amber warning line separating left oncoming lane
  const [twCanvas, twCtx] = makeCanvas(512, 512);
  drawBase(twCtx);
  // Subtle red tint along left oncoming lane shoulder
  twCtx.fillStyle = 'rgba(239, 68, 68, 0.08)';
  twCtx.fillRect(20, 0, 152, 512);
  // Double solid warning divider at x = 179
  twCtx.fillStyle = '#f59e0b';
  twCtx.fillRect(171, 0, 6, 512);
  twCtx.fillRect(182, 0, 6, 512);
  // Dashed white lane divider between the two forward lanes
  twCtx.fillStyle = '#f8fafc';
  for (let y = 16; y < 512; y += 128) {
    twCtx.fillRect(329, y, 8, 66);
  }

  return {
    map: applyTextureSettings(new THREE.CanvasTexture(colCanvas), true, anisotropy, 1, 2),
    twoWayMap: applyTextureSettings(new THREE.CanvasTexture(twCanvas), true, anisotropy, 1, 2),
    roughnessMap: applyTextureSettings(new THREE.CanvasTexture(rCanvas), false, anisotropy, 1, 2),
  };
}

function buildSidewalkTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#8b95a5';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    const v = 120 + Math.floor(Math.random() * 36);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.45)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.55)';
  ctx.lineWidth = 3;
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 1, 4);
}

function buildGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1b5431';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2200; i++) {
    const g = 75 + Math.floor(Math.random() * 44);
    const r = 24 + Math.floor(Math.random() * 24);
    const b = 32 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 4);
  }

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 6, 4);
}

function buildDesertSandTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#c88a4b';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle wind-swept dune ripples
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? 'rgba(245, 200, 130, 0.22)' : 'rgba(130, 68, 28, 0.16)';
    ctx.fillRect(0, y, 256, 6);
  }

  for (let i = 0; i < 2400; i++) {
    const r = 175 + Math.floor(Math.random() * 50);
    const g = 115 + Math.floor(Math.random() * 42);
    const b = 55 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgba(${r},${g},${b},0.6)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 6, 4);
}

function buildSnowGroundTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#dcebfa';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2200; i++) {
    const bright = Math.random() > 0.45;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.65)' : 'rgba(147,197,253,0.28)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 6, 4);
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

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillRect(0, 168, 256, 8);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 162, 256, 6);

  for (let row = 0; row < 2; row++) {
    const wy = 34 + row * 68;
    for (let col = 0; col < 3; col++) {
      const wx = 26 + col * 76;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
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
      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.fillRect(wx + 23, wy, 2, 36);
      ctx.fillRect(wx, wy + 17, 48, 2);
    }
  }

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 1, 1);
}

function buildNightTowerTexture(neonColor: string, anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#090f20';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle vertical structural ribs
  ctx.fillStyle = '#111b36';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 4, 512);
  }

  // Lit glowing office windows grid
  for (let y = 18; y < 490; y += 26) {
    for (let x = 14; x < 240; x += 32) {
      const r = Math.random();
      if (r > 0.36) {
        ctx.fillStyle = r > 0.78 ? neonColor : r > 0.56 ? '#fde68a' : '#38bdf8';
        ctx.fillRect(x, y, 16, 12);
      } else {
        ctx.fillStyle = '#16213d';
        ctx.fillRect(x, y, 16, 12);
      }
    }
  }

  // Crisp glowing horizontal neon crown band
  ctx.fillStyle = neonColor;
  ctx.fillRect(0, 8, 256, 8);
  ctx.fillRect(0, 496, 256, 6);

  return applyTextureSettings(new THREE.CanvasTexture(canvas), true, anisotropy, 1, 1);
}

export function createProceduralTextures(anisotropy: number): ProceduralTextureSet {
  const asphalt = buildAsphaltTextures(anisotropy);
  const sidewalkMap = buildSidewalkTexture(anisotropy);
  const grassMap = buildGrassTexture(anisotropy);
  const desertSandMap = buildDesertSandTexture(anisotropy);
  const snowGroundMap = buildSnowGroundTexture(anisotropy);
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

  const nightTowerMaps = ['#22d3ee', '#f472b6', '#a78bfa'].map((col) =>
    buildNightTowerTexture(col, anisotropy)
  );

  return {
    asphaltMap: asphalt.map,
    asphaltTwoWayMap: asphalt.twoWayMap,
    asphaltRoughnessMap: asphalt.roughnessMap,
    sidewalkMap,
    grassMap,
    desertSandMap,
    snowGroundMap,
    contactShadowMap,
    facadeMaps,
    nightTowerMaps,
    dispose: () => {
      asphalt.map.dispose();
      asphalt.twoWayMap.dispose();
      asphalt.roughnessMap.dispose();
      sidewalkMap.dispose();
      grassMap.dispose();
      desertSandMap.dispose();
      snowGroundMap.dispose();
      contactShadowMap.dispose();
      facadeMaps.forEach((m) => m.dispose());
      nightTowerMaps.forEach((m) => m.dispose());
    },
  };
}
