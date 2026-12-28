import * as THREE from 'three';

export interface CityTextures {
  asphaltColor: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  curbTexture: THREE.CanvasTexture;
  carbonTexture: THREE.CanvasTexture;
  buildingTextures: THREE.CanvasTexture[];
  neonSignTextures: THREE.CanvasTexture[];
  smokeSprite: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
  dispose(): void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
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

function createAsphaltColor(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);

  // Base dark wet tarmac
  ctx.fillStyle = '#141821';
  ctx.fillRect(0, 0, size, size);

  // Aggregate mineral grain & subtle tire wear bands
  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const grain = (hash2D(x, y) - 0.5) * 18;
      const macro = (fbm2D(x * 0.025, y * 0.025, 3) - 0.5) * 14;

      // Subtle darker wheel-path wear in 4 lanes
      const u = x / size;
      const laneWear =
        Math.exp(-Math.pow((u - 0.25) * 11, 2)) +
        Math.exp(-Math.pow((u - 0.39) * 11, 2)) +
        Math.exp(-Math.pow((u - 0.61) * 11, 2)) +
        Math.exp(-Math.pow((u - 0.75) * 11, 2));

      const delta = grain + macro - laneWear * 6;
      data[idx] = Math.max(8, Math.min(48, 20 + delta));
      data[idx + 1] = Math.max(10, Math.min(52, 24 + delta));
      data[idx + 2] = Math.max(14, Math.min(62, 33 + delta));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Solid outer edge lines
  ctx.fillStyle = 'rgba(220, 232, 246, 0.78)';
  ctx.fillRect(14, 0, 7, size);
  ctx.fillRect(size - 21, 0, 7, size);

  // Double-yellow centerlines
  ctx.fillStyle = 'rgba(240, 178, 32, 0.88)';
  ctx.fillRect(size * 0.5 - 9, 0, 5, size);
  ctx.fillRect(size * 0.5 + 4, 0, 5, size);

  // Dashed white lane dividers (left & right inner lanes)
  ctx.fillStyle = 'rgba(215, 228, 244, 0.72)';
  const dashLen = 64;
  const gapLen = 64;
  for (let y = 16; y < size; y += dashLen + gapLen) {
    ctx.fillRect(Math.round(size * 0.265), y, 5, dashLen);
    ctx.fillRect(Math.round(size * 0.735) - 5, y, 5, dashLen);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltRoughness(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Periodic-friendly puddle mask mixed with damp tarmac (0.06 puddles, 0.42 tarmac)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Seamless-ish sampling via trig warp
      const nx = Math.cos((x / size) * Math.PI * 2) * 2.2 + 4.5;
      const ny = Math.sin((y / size) * Math.PI * 2) * 2.2 + 4.5;
      const n1 = fbm2D(nx + x * 0.012, ny + y * 0.012, 3);
      const grain = (hash2D(x * 1.3, y * 1.7) - 0.5) * 0.06;

      // Smooth transition between mirror-smooth rain puddles (0.06) and damp tarmac (0.42)
      const puddleMask = Math.max(0, Math.min(1, (n1 - 0.52) / 0.14));
      const r = 0.42 * (1 - puddleMask) + 0.06 * puddleMask + grain * (1 - puddleMask * 0.8);
      const byte = Math.max(12, Math.min(200, Math.round(r * 255)));

      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltNormal(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const hL = hash2D((x - 1 + size) % size, y);
      const hR = hash2D((x + 1) % size, y);
      const hD = hash2D(x, (y - 1 + size) % size);
      const hU = hash2D(x, (y + 1) % size);

      const strength = 0.38;
      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);

      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCurbTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#edf2f7';
  ctx.fillRect(0, 0, size, size);

  // Alternating crisp red/white rumble blocks
  const blocks = 4;
  const blockH = size / blocks;
  for (let i = 0; i < blocks; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#e3192b' : '#edf2f7';
    ctx.fillRect(0, i * blockH, size, blockH);
  }

  // Subtle edge bevel shadow and tire scuffing
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
  grad.addColorStop(0.15, 'rgba(0, 0, 0, 0.0)');
  grad.addColorStop(0.85, 'rgba(0, 0, 0, 0.0)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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

function createBuildingTexture(
  primaryGlow: string,
  secondaryGlow: string,
  seed: number
): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  // Dark skyscraper curtain wall
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, w, h);

  const cols = 12;
  const rows = 32;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    // Structural floor band
    ctx.fillStyle = '#0d1220';
    ctx.fillRect(0, r * cellH, w, 2);

    const floorLitProb = 0.28 + 0.35 * hash2D(r, seed * 7.1);
    for (let c = 0; c < cols; c++) {
      const n = hash2D(c * 3.1 + seed * 19.3, r * 5.7 + seed * 11.7);
      if (n < floorLitProb) {
        const useAlt = hash2D(c + seed, r * 2.3) > 0.78;
        const alpha = 0.45 + 0.55 * hash2D(c * 9.1, r * 4.2 + seed);
        ctx.fillStyle = useAlt ? secondaryGlow : primaryGlow;
        ctx.globalAlpha = alpha;
        ctx.fillRect(
          c * cellW + 3,
          r * cellH + 3,
          cellW - 6,
          cellH - 6
        );
      } else {
        // Dark reflective glass pane
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#0b101d';
        ctx.fillRect(
          c * cellW + 3,
          r * cellH + 3,
          cellW - 6,
          cellH - 6
        );
      }
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createNeonSignTexture(
  label: string,
  primary: string,
  accent: string
): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const [canvas, ctx] = makeCanvas(w, h);

  ctx.fillStyle = '#06080f';
  ctx.fillRect(0, 0, w, h);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1);
  }

  // Outer neon border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 16;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Inner accent corner ticks
  ctx.strokeStyle = primary;
  ctx.lineWidth = 2;
  ctx.shadowColor = primary;
  ctx.shadowBlur = 12;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Neon text
  ctx.font = '900 50px "Segoe UI", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = primary;
  ctx.shadowBlur = 24;
  ctx.fillStyle = primary;
  ctx.fillText(label, w / 2, h / 2 + 2);

  // Crisp hot inner core
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createSmokeSprite(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Layered soft radial puffs for organic tire smoke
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

export function createCityTextures(): CityTextures {
  const asphaltColor = createAsphaltColor();
  const asphaltRoughness = createAsphaltRoughness();
  const asphaltNormal = createAsphaltNormal();
  const curbTexture = createCurbTexture();
  const carbonTexture = createCarbonTexture();

  const buildingTextures = [
    createBuildingTexture('#00e5ff', '#a8f8ff', 1),
    createBuildingTexture('#ffae2b', '#ffe299', 2),
    createBuildingTexture('#ff2a85', '#ff99c8', 3),
    createBuildingTexture('#d8ebff', '#5cc8ff', 4)
  ];

  const neonSignTextures = [
    createNeonSignTexture('APEX MIDNIGHT', '#00f0ff', '#ff2a85'),
    createNeonSignTexture('TURBO LABS', '#00e5ff', '#38bdf8'),
    createNeonSignTexture('DRIFT ZONE', '#ff8811', '#ff2a85'),
    createNeonSignTexture('NITRO 98', '#ff2a85', '#00f0ff')
  ];

  const smokeSprite = createSmokeSprite();
  const sparkSprite = createSparkSprite();

  return {
    asphaltColor,
    asphaltRoughness,
    asphaltNormal,
    curbTexture,
    carbonTexture,
    buildingTextures,
    neonSignTextures,
    smokeSprite,
    sparkSprite,
    dispose() {
      asphaltColor.dispose();
      asphaltRoughness.dispose();
      asphaltNormal.dispose();
      curbTexture.dispose();
      carbonTexture.dispose();
      for (const t of buildingTextures) t.dispose();
      for (const t of neonSignTextures) t.dispose();
      smokeSprite.dispose();
      sparkSprite.dispose();
    }
  };
}
