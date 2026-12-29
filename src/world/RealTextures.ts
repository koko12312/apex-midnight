import * as THREE from 'three';

export interface RealCityTextures {
  asphaltColor: THREE.Texture;
  asphaltNormal: THREE.Texture;
  asphaltRoughness: THREE.Texture;
  trackAsphaltColor: THREE.Texture;
  trackAsphaltNormal: THREE.Texture;
  trackAsphaltRoughness: THREE.Texture;
  concreteColor: THREE.Texture;
  concreteNormal: THREE.Texture;
  concreteRoughness: THREE.Texture;
  pavementColor: THREE.Texture;
  pavementNormal: THREE.Texture;
  pavementRoughness: THREE.Texture;
  roadMarkingsAlpha: THREE.CanvasTexture;
  chevronSignTexture: THREE.CanvasTexture;
  curbTexture: THREE.CanvasTexture;
  carbonTexture: THREE.CanvasTexture;
  groundAerial: THREE.Texture;
  buildingTextures: THREE.Texture[];
  neonSignTextures: THREE.CanvasTexture[];
  smokeSprite: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
  dispose(): void;
}

function makeCanvas(
  width: number,
  height: number
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context');
  }
  return [canvas, ctx];
}

function hash2D(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise2D(x: number, y: number): number {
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

function fbm2D(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

function createSolidFallbackCanvas(hex: string, size = 64): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function loadPolyHavenTexture(
  loader: THREE.TextureLoader,
  url: string,
  isColor: boolean,
  anisotropy: number,
  fallbackHex: string
): THREE.Texture {
  const fallbackTex = new THREE.CanvasTexture(
    createSolidFallbackCanvas(fallbackHex, 32)
  );
  fallbackTex.wrapS = THREE.RepeatWrapping;
  fallbackTex.wrapT = THREE.RepeatWrapping;
  fallbackTex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  fallbackTex.anisotropy = anisotropy;

  loader.load(
    url,
    (loaded) => {
      fallbackTex.image = loaded.image;
      fallbackTex.needsUpdate = true;
      loaded.dispose();
    },
    undefined,
    () => {
      // Keep fallback canvas silently if asset is unavailable
    }
  );

  return fallbackTex;
}

/**
 * Generates a wet-puddle roughness canvas immediately, then blends in the real
 * Poly Haven asphalt roughness map once loaded so rain puddles stay mirror-smooth
 * while damp tarmac preserves crisp mineral micro-roughness.
 */
function createWetAsphaltRoughness(
  url: string,
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  const puddleMask = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pIdx = y * size + x;
      const nx = Math.cos((x / size) * Math.PI * 2) * 2.1 + 4.3;
      const ny = Math.sin((y / size) * Math.PI * 2) * 2.1 + 4.3;
      const n1 = fbm2D(nx + x * 0.011, ny + y * 0.011, 3);
      const grain = (hash2D(x * 1.3, y * 1.7) - 0.5) * 0.06;

      const mask = Math.max(0, Math.min(1, (n1 - 0.52) / 0.14));
      puddleMask[pIdx] = mask;

      const r = 0.42 * (1 - mask) + 0.055 * mask + grain * (1 - mask * 0.88);
      const byte = Math.max(10, Math.min(220, Math.round(r * 255)));
      const idx = pIdx * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const [tmpCanvas, tmpCtx] = makeCanvas(size, size);
    tmpCtx.drawImage(img, 0, 0, size, size);
    const src = tmpCtx.getImageData(0, 0, size, size).data;
    const out = ctx.createImageData(size, size);
    const dst = out.data;

    for (let i = 0; i < size * size; i++) {
      const mask = puddleMask[i];
      const baseRough = (src[i * 4] / 255) * 0.56;
      const blended = baseRough * (1 - mask) + 0.05 * mask;
      const byte = Math.max(10, Math.min(225, Math.round(blended * 255)));
      const o = i * 4;
      dst[o] = byte;
      dst[o + 1] = byte;
      dst[o + 2] = byte;
      dst[o + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
    tex.needsUpdate = true;
  };
  img.src = url;

  return tex;
}

/**
 * Ultra-crisp US 4-lane boulevard & expressway road markings (1024x2048):
 * - Razor-sharp solid white outer edge shoulders
 * - Crisp US double-yellow centerline
 * - Crisp dashed white lane dividers (MUTCD 1:2.6 stripe/gap rhythm)
 * - Crisp painted US straight lane arrows oriented along traffic flow
 * - Subtle photorealistic tire-scuff micro-weathering
 */
function createRoadMarkingsAlpha(anisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 2048;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  const drawStripe = (
    x: number,
    y: number,
    rw: number,
    rh: number,
    color: string,
    wearAmount = 0.08
  ) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, rw, rh);

    // Subtle crisp asphalt aggregate micro-wear without blurring edges
    ctx.fillStyle = `rgba(0, 0, 0, ${wearAmount})`;
    for (let sy = y; sy < y + rh; sy += 8) {
      if (hash2D(x * 0.17, sy * 0.43) > 0.72) {
        ctx.fillRect(x + 1, sy, Math.max(1, rw - 2), 2);
      }
    }
  };

  // Solid white outer shoulders (crisp edge lines)
  drawStripe(28, 0, 14, h, 'rgba(244, 248, 255, 0.94)', 0.07);
  drawStripe(w - 42, 0, 14, h, 'rgba(244, 248, 255, 0.94)', 0.07);

  // Sharp US Double-Yellow Centerline with crisp dark median gap
  const center = w * 0.5;
  drawStripe(center - 19, 0, 13, h, 'rgba(252, 194, 26, 0.97)', 0.06);
  drawStripe(center + 6, 0, 13, h, 'rgba(252, 194, 26, 0.97)', 0.06);

  // Dashed white lane dividers (4 balanced dashes per 2048px cycle)
  const leftLaneDiv = Math.round(w * 0.268);
  const rightLaneDiv = Math.round(w * 0.732);
  const cycleCount = 4;
  const stepH = h / cycleCount;
  const dashH = Math.round(stepH * 0.36);

  for (let i = 0; i < cycleCount; i++) {
    const y0 = Math.round(i * stepH + stepH * 0.12);
    drawStripe(leftLaneDiv - 6, y0, 12, dashH, 'rgba(242, 247, 255, 0.90)', 0.08);
    drawStripe(rightLaneDiv - 6, y0, 12, dashH, 'rgba(242, 247, 255, 0.90)', 0.08);
  }

  // Helper to draw crisp US MUTCD painted road lane arrow
  // pointingUp = true points toward +V (forward along track S, top of canvas -> y=0)
  // Note: Three.js CanvasTexture flipY=true maps canvas y=0 to v=1 (+S forward!)
  const drawLaneArrow = (cx: number, cy: number, pointingForward: boolean) => {
    ctx.save();
    ctx.translate(cx, cy);
    if (!pointingForward) {
      ctx.rotate(Math.PI);
    }

    ctx.fillStyle = 'rgba(238, 245, 255, 0.86)';
    ctx.beginPath();
    // Sleek elongated highway perspective arrow (MUTCD elongated proportions)
    ctx.moveTo(0, -145); // Sharp tip
    ctx.lineTo(44, -46); // Right barb outer
    ctx.lineTo(18, -56); // Right barb inner notch
    ctx.lineTo(18, 135); // Right shaft base
    ctx.lineTo(-18, 135); // Left shaft base
    ctx.lineTo(-18, -56); // Left barb inner notch
    ctx.lineTo(-44, -46); // Left barb outer
    ctx.closePath();
    ctx.fill();

    // Subtle tire-track wear across arrow center
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fillRect(-10, -145, 20, 280);
    ctx.restore();
  };

  // Right-hand carriageways (US driving side -> forward along track)
  const rightInnerLaneX = w * 0.618;
  const rightOuterLaneX = w * 0.848;
  drawLaneArrow(rightInnerLaneX, h * 0.52, true);
  drawLaneArrow(rightOuterLaneX, h * 0.52, true);

  // Left-hand carriageways (opposing direction arrows)
  const leftInnerLaneX = w * 0.382;
  const leftOuterLaneX = w * 0.152;
  drawLaneArrow(leftInnerLaneX, h * 0.52, false);
  drawLaneArrow(leftOuterLaneX, h * 0.52, false);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp retroreflective yellow/black highway hairpin turn chevron sign (`>>>`)
 * inspired by NFS Heat Palm City / Florida DOT W1-8 alignment chevrons.
 * Arrows point RIGHT (`>>>`); mirror UVs on left-hand turns to point LEFT (`<<<`).
 */
function createChevronSignTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);

  // High-visibility retroreflective MUTCD highway yellow base with subtle night sheen
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#ffd426');
  bgGrad.addColorStop(0.5, '#f5b800');
  bgGrad.addColorStop(1, '#d89b00');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle prismatic retroreflective diamond micro-pattern
  ctx.strokeStyle = 'rgba(255, 250, 210, 0.14)';
  ctx.lineWidth = 1;
  const step = 16;
  for (let y = -h; y < h * 2; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + w * 0.5);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y - w * 0.5);
    ctx.stroke();
  }

  // Crisp outer black metal frame + inner border inset
  ctx.strokeStyle = '#0c0e12';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  ctx.strokeStyle = 'rgba(255, 224, 96, 0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Three razor-sharp bold black `>>>` highway chevrons
  ctx.fillStyle = '#090b0f';
  const chevronCount = 3;
  const startX = 48;
  const spacing = 140;
  const thick = 56;
  const tipOffset = 82;
  const topY = 30;
  const botY = h - 30;
  const midY = h * 0.5;

  for (let i = 0; i < chevronCount; i++) {
    const x0 = startX + i * spacing;
    ctx.beginPath();
    ctx.moveTo(x0, topY);
    ctx.lineTo(x0 + thick, topY);
    ctx.lineTo(x0 + thick + tipOffset, midY);
    ctx.lineTo(x0 + thick, botY);
    ctx.lineTo(x0, botY);
    ctx.lineTo(x0 + tipOffset, midY);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle mounting bolt rivets top/bottom center
  const drawBolt = (bx: number, by: number) => {
    ctx.fillStyle = '#303642';
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#808a9c';
    ctx.beginPath();
    ctx.arc(bx - 1.2, by - 1.2, 2, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBolt(w * 0.25, 28);
  drawBolt(w * 0.25, h - 28);
  drawBolt(w * 0.75, 28);
  drawBolt(w * 0.75, h - 28);

  // Subtle edge vignette for realistic highway sign weathering
  const vig = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    h * 0.25,
    w * 0.5,
    h * 0.5,
    w * 0.62
  );
  vig.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createCurbTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  const blocks = 4;
  const blockH = size / blocks;
  for (let i = 0; i < blocks; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d81e2c' : '#e6ecf4';
    ctx.fillRect(0, i * blockH, size, blockH);
  }

  // Bevel & rubber tire scuffing
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.16, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(0.84, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createCarbonTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#101319';
  ctx.fillRect(0, 0, size, size);

  const step = 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const diag = ((x + y) / step) % 2 === 0;
      ctx.fillStyle = diag ? '#222834' : '#151922';
      ctx.fillRect(x, y, step - 1, step - 1);
      ctx.fillStyle = diag ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y, step / 2, step / 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMiamiSignTexture(
  label: string,
  sublabel: string,
  primary: string,
  accent: string,
  isHighwayGreen: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const [canvas, ctx] = makeCanvas(w, h);

  if (isHighwayGreen) {
    // Classic US Interstate / Miami expressway illuminated green gantry sign
    ctx.fillStyle = '#063d28';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#e8f4ee';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 42px "Segoe UI", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h * 0.44);

    ctx.fillStyle = primary;
    ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
    ctx.fillText(sublabel, w / 2, h * 0.78);
  } else {
    // Glowing Miami midnight neon arch banner
    ctx.fillStyle = '#060812';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 16;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 12;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.font = '900 46px "Segoe UI", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = primary;
    ctx.shadowBlur = 22;
    ctx.fillStyle = primary;
    ctx.fillText(label, w / 2, h * 0.48);

    ctx.shadowBlur = 5;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, w / 2, h * 0.48);

    if (sublabel) {
      ctx.font = '700 16px "Segoe UI", Arial, sans-serif';
      ctx.shadowColor = accent;
      ctx.shadowBlur = 10;
      ctx.fillStyle = accent;
      ctx.fillText(sublabel, w / 2, h * 0.8);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createSmokeSprite(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 0, y: 0, r: 58, a: 0.45 },
    { x: -12, y: -8, r: 42, a: 0.32 },
    { x: 14, y: 6, r: 40, a: 0.3 },
    { x: -4, y: 12, r: 38, a: 0.28 }
  ];

  for (const p of puffs) {
    const grad = ctx.createRadialGradient(
      cx + p.x,
      cy + p.y,
      2,
      cx + p.x,
      cy + p.y,
      p.r
    );
    grad.addColorStop(0, `rgba(235, 242, 252, ${p.a})`);
    grad.addColorStop(0.45, `rgba(205, 218, 234, ${p.a * 0.55})`);
    grad.addColorStop(1, 'rgba(180, 195, 215, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx + p.x, cy + p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSparkSprite(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(255, 224, 130, 0.95)');
  grad.addColorStop(0.55, 'rgba(255, 130, 30, 0.55)');
  grad.addColorStop(1, 'rgba(255, 70, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createRealCityTextures(maxAnisotropy: number): RealCityTextures {
  const aniso = Math.max(1, Math.min(8, Math.floor(maxAnisotropy || 4)));
  const loader = new THREE.TextureLoader();

  // Poly Haven PBR Asphalt 02
  const asphaltColor = loadPolyHavenTexture(
    loader,
    './assets/textures/asphalt_02_diff.jpg',
    true,
    aniso,
    '#1c2028'
  );
  const asphaltNormal = loadPolyHavenTexture(
    loader,
    './assets/textures/asphalt_02_nor.jpg',
    false,
    aniso,
    '#8080ff'
  );
  const asphaltRoughness = createWetAsphaltRoughness(
    './assets/textures/asphalt_02_rough.jpg',
    aniso
  );

  // Poly Haven Track Asphalt
  const trackAsphaltColor = loadPolyHavenTexture(
    loader,
    './assets/textures/asphalt_track_diff.jpg',
    true,
    aniso,
    '#1a1e26'
  );
  const trackAsphaltNormal = loadPolyHavenTexture(
    loader,
    './assets/textures/asphalt_track_nor.jpg',
    false,
    aniso,
    '#8080ff'
  );
  const trackAsphaltRoughness = loadPolyHavenTexture(
    loader,
    './assets/textures/asphalt_track_rough.jpg',
    false,
    aniso,
    '#666666'
  );

  // Poly Haven Concrete Wall (viaduct decks, Jersey barriers & pillars)
  const concreteColor = loadPolyHavenTexture(
    loader,
    './assets/textures/concrete_wall_diff.jpg',
    true,
    aniso,
    '#323844'
  );
  const concreteNormal = loadPolyHavenTexture(
    loader,
    './assets/textures/concrete_wall_nor.jpg',
    false,
    aniso,
    '#8080ff'
  );
  const concreteRoughness = loadPolyHavenTexture(
    loader,
    './assets/textures/concrete_wall_rough.jpg',
    false,
    aniso,
    '#b8b8b8'
  );

  // Poly Haven Brick Pavement (Miami sidewalks & Bayfront promenade)
  const pavementColor = loadPolyHavenTexture(
    loader,
    './assets/textures/brick_pavement_diff.jpg',
    true,
    aniso,
    '#2a2d36'
  );
  const pavementNormal = loadPolyHavenTexture(
    loader,
    './assets/textures/brick_pavement_nor.jpg',
    false,
    aniso,
    '#8080ff'
  );
  const pavementRoughness = loadPolyHavenTexture(
    loader,
    './assets/textures/brick_pavement_rough.jpg',
    false,
    aniso,
    '#999999'
  );

  const roadMarkingsAlpha = createRoadMarkingsAlpha(aniso);
  const chevronSignTexture = createChevronSignTexture(aniso);
  const curbTexture = createCurbTexture(Math.min(4, aniso));
  const carbonTexture = createCarbonTexture();

  // Real night-graded Downtown Miami / Biscayne Bay satellite aerial mosaic
  const groundAerial = loadPolyHavenTexture(
    loader,
    './assets/textures/miami_ground_aerial.jpg',
    true,
    aniso,
    '#0d1524'
  );
  groundAerial.wrapS = THREE.ClampToEdgeWrapping;
  groundAerial.wrapT = THREE.ClampToEdgeWrapping;

  // Photorealistic Miami architectural night facade textures
  const buildingTextures: THREE.Texture[] = [
    loadPolyHavenTexture(
      loader,
      './assets/textures/miami_glass_tower.jpg',
      true,
      Math.min(4, aniso),
      '#172336'
    ),
    loadPolyHavenTexture(
      loader,
      './assets/textures/miami_artdeco_retail.jpg',
      true,
      Math.min(4, aniso),
      '#1c2030'
    ),
    loadPolyHavenTexture(
      loader,
      './assets/textures/miami_condo_balcony.jpg',
      true,
      Math.min(4, aniso),
      '#202634'
    ),
    loadPolyHavenTexture(
      loader,
      './assets/textures/miami_concrete_office.jpg',
      true,
      Math.min(4, aniso),
      '#1d222c'
    )
  ];

  const neonSignTextures = [
    createMiamiSignTexture(
      'BISCAYNE BLVD',
      'US-1 NORTH  •  BAYFRONT PARK',
      '#7ef9ff',
      '#ffffff',
      true,
      aniso
    ),
    createMiamiSignTexture(
      'BRICKELL BAY',
      'DOWNTOWN MIAMI  •  EXIT 2A',
      '#ffd166',
      '#ffffff',
      true,
      aniso
    ),
    createMiamiSignTexture(
      'I-95 EXPRESS',
      'MACARTHUR VIADUCT  •  MIAMI BEACH',
      '#7ef9ff',
      '#ffffff',
      true,
      aniso
    ),
    createMiamiSignTexture(
      'APEX MIDNIGHT',
      'MIAMI BISCAYNE CIRCUIT',
      '#00f0ff',
      '#ff2a85',
      false,
      aniso
    )
  ];

  const smokeSprite = createSmokeSprite();
  const sparkSprite = createSparkSprite();

  return {
    asphaltColor,
    asphaltNormal,
    asphaltRoughness,
    trackAsphaltColor,
    trackAsphaltNormal,
    trackAsphaltRoughness,
    concreteColor,
    concreteNormal,
    concreteRoughness,
    pavementColor,
    pavementNormal,
    pavementRoughness,
    roadMarkingsAlpha,
    chevronSignTexture,
    curbTexture,
    carbonTexture,
    groundAerial,
    buildingTextures,
    neonSignTextures,
    smokeSprite,
    sparkSprite,
    dispose() {
      asphaltColor.dispose();
      asphaltNormal.dispose();
      asphaltRoughness.dispose();
      trackAsphaltColor.dispose();
      trackAsphaltNormal.dispose();
      trackAsphaltRoughness.dispose();
      concreteColor.dispose();
      concreteNormal.dispose();
      concreteRoughness.dispose();
      pavementColor.dispose();
      pavementNormal.dispose();
      pavementRoughness.dispose();
      roadMarkingsAlpha.dispose();
      chevronSignTexture.dispose();
      curbTexture.dispose();
      carbonTexture.dispose();
      groundAerial.dispose();
      for (const t of buildingTextures) t.dispose();
      for (const t of neonSignTextures) t.dispose();
      smokeSprite.dispose();
      sparkSprite.dispose();
    }
  };
}
