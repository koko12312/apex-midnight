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
  // Start with a tiny procedural fallback canvas so rendering is seamless while streaming
  const fallbackTex = new THREE.CanvasTexture(createSolidFallbackCanvas(fallbackHex, 32));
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
 * (reflecting Miami neon & HDRI) while damp tarmac keeps crisp mineral micro-roughness.
 */
function createWetAsphaltRoughness(
  url: string,
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // Precompute seamless puddle mask (0 = damp tarmac, 1 = mirror puddle)
  const puddleMask = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pIdx = y * size + x;
      const nx = Math.cos((x / size) * Math.PI * 2) * 2.1 + 4.3;
      const ny = Math.sin((y / size) * Math.PI * 2) * 2.1 + 4.3;
      const n1 = fbm2D(nx + x * 0.011, ny + y * 0.011, 3);
      const grain = (hash2D(x * 1.3, y * 1.7) - 0.5) * 0.07;

      const mask = Math.max(0, Math.min(1, (n1 - 0.53) / 0.14));
      puddleMask[pIdx] = mask;

      const r = 0.44 * (1 - mask) + 0.06 * mask + grain * (1 - mask * 0.85);
      const byte = Math.max(12, Math.min(220, Math.round(r * 255)));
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

  // Asynchronously blend Poly Haven roughness texture into the damp tarmac areas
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
      const baseRough = (src[i * 4] / 255) * 0.58; // Darkened slightly for humid Miami night
      const blended = baseRough * (1 - mask) + 0.055 * mask;
      const byte = Math.max(12, Math.min(225, Math.round(blended * 255)));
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
 * Transparent US right-hand traffic road markings decal texture:
 * - Solid white outer shoulders
 * - Double yellow centerline
 * - Dashed white lane dividers (4-lane boulevard)
 * - Periodic crisp white zebra crosswalk stripes near top of repeat cycle
 */
function createRoadMarkingsAlpha(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 1024;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // Subtle weathered paint noise helper
  const drawWeatheredRect = (
    x: number,
    y: number,
    rw: number,
    rh: number,
    color: string
  ) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, rw, rh);
    // Subtle micro-wear streaks
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let sy = y; sy < y + rh; sy += 6) {
      if (hash2D(x * 0.3, sy * 0.7) > 0.65) {
        ctx.fillRect(x, sy, rw, 2);
      }
    }
  };

  // Solid white outer shoulders
  drawWeatheredRect(16, 0, 8, h, 'rgba(235, 242, 250, 0.85)');
  drawWeatheredRect(w - 24, 0, 8, h, 'rgba(235, 242, 250, 0.85)');

  // US Double Yellow Centerline
  drawWeatheredRect(w * 0.5 - 10, 0, 6, h, 'rgba(246, 186, 28, 0.92)');
  drawWeatheredRect(w * 0.5 + 4, 0, 6, h, 'rgba(246, 186, 28, 0.92)');

  // Dashed white lane dividers (left & right 2-lane carriageways)
  const dashLen = 78;
  const gapLen = 82;
  for (let y = 24; y < h - 120; y += dashLen + gapLen) {
    drawWeatheredRect(Math.round(w * 0.265) - 3, y, 6, dashLen, 'rgba(230, 238, 248, 0.78)');
    drawWeatheredRect(Math.round(w * 0.735) - 3, y, 6, dashLen, 'rgba(230, 238, 248, 0.78)');
  }

  // Crisp US Zebra Crosswalk decal at the top of each long tile cycle
  const crosswalkY = h - 76;
  const crosswalkH = 54;
  ctx.fillStyle = 'rgba(238, 244, 252, 0.74)';
  for (let x = 36; x < w - 52; x += 28) {
    // Leave small gap over double yellow centerline
    if (Math.abs(x + 8 - w * 0.5) < 18) continue;
    ctx.fillRect(x, crosswalkY, 15, crosswalkH);
  }
  // Stop bar on right-hand side before crosswalk
  ctx.fillStyle = 'rgba(240, 245, 252, 0.8)';
  ctx.fillRect(w * 0.5 + 16, crosswalkY - 22, w * 0.5 - 44, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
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
    ctx.fillStyle = i % 2 === 0 ? '#e31b2c' : '#eef3f8';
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

/**
 * 4 High-Detail Photorealistic Miami Night Architectural Facade Textures:
 * 0: glass_tower       — Sleek curtain-wall glass skyscrapers with warm/cool lit offices
 * 1: neon_commercial   — Glowing Miami cyan/magenta commercial storefronts & Art Deco accents
 * 2: waterfront_condo  — Brickell concrete + recessed balcony luxury condos
 * 3: concrete_midrise  — Downtown Miami concrete/stucco mid-rise with rhythmic window bays
 */
function createMiamiBuildingTextures(anisotropy: number): THREE.CanvasTexture[] {
  const w = 512;
  const h = 512;

  const finalize = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  // [0] glass_tower: Sleek Brickell glass curtain wall
  const buildGlassTower = (): THREE.CanvasTexture => {
    const [canvas, ctx] = makeCanvas(w, h);
    ctx.fillStyle = '#070c16';
    ctx.fillRect(0, 0, w, h);

    const cols = 16;
    const rows = 24;
    const cw = w / cols;
    const ch = h / rows;

    for (let r = 0; r < rows; r++) {
      // Spandrel glass floor band
      ctx.fillStyle = '#0c1526';
      ctx.fillRect(0, r * ch, w, 5);

      const officeCluster = hash2D(r * 1.9, 13.7);
      const floorLitProb = officeCluster > 0.55 ? 0.58 : 0.22;

      for (let c = 0; c < cols; c++) {
        const n = hash2D(c * 2.7 + 5.1, r * 4.3 + 9.2);
        const x = c * cw + 2;
        const y = r * ch + 6;
        const pw = cw - 4;
        const ph = ch - 8;

        if (n < floorLitProb) {
          const tint = hash2D(c * 7.3, r * 3.1);
          const grad = ctx.createLinearGradient(x, y, x, y + ph);
          if (tint > 0.72) {
            // Cool cyan-white corporate LED
            grad.addColorStop(0, '#c8f4ff');
            grad.addColorStop(1, '#3aa8d8');
          } else if (tint > 0.22) {
            // Warm architectural interior
            grad.addColorStop(0, '#fff0cc');
            grad.addColorStop(1, '#d89b44');
          } else {
            // Subtle Miami aqua accent suite
            grad.addColorStop(0, '#6ef7ff');
            grad.addColorStop(1, '#007ea8');
          }
          ctx.globalAlpha = 0.55 + 0.45 * hash2D(c * 11.1, r * 5.3);
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, pw, ph);

          // Interior blinds / ceiling light bar
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = '#09101d';
          ctx.fillRect(x, y + ph * 0.65, pw, ph * 0.35);
          ctx.globalAlpha = 1;
        } else {
          // Dark reflective blue-slate glass pane
          const reflect = 14 + Math.floor(hash2D(c, r) * 14);
          ctx.fillStyle = `rgb(${reflect - 4}, ${reflect + 4}, ${reflect + 18})`;
          ctx.fillRect(x, y, pw, ph);
        }
      }
    }

    // Crisp vertical aluminum curtain-wall mullions
    ctx.fillStyle = '#182438';
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(c * cw, 0, 2, h);
    }
    return finalize(canvas);
  };

  // [1] neon_commercial: Glowing Miami cyan/magenta commercial storefronts & Art Deco fins
  const buildNeonCommercial = (): THREE.CanvasTexture => {
    const [canvas, ctx] = makeCanvas(w, h);
    ctx.fillStyle = '#0d101c';
    ctx.fillRect(0, 0, w, h);

    const cols = 10;
    const rows = 16;
    const cw = w / cols;
    const ch = h / rows;

    for (let r = 0; r < rows; r++) {
      const isStorefront = r >= rows - 2;
      const isNeonBand = r === rows - 3 || r === 1;

      if (isNeonBand) {
        const neonCol = r === 1 ? '#00f0ff' : '#ff2a85';
        ctx.fillStyle = neonCol;
        ctx.fillRect(0, r * ch + ch * 0.4, w, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, r * ch + ch * 0.4 + 2, w, 2);
        continue;
      }

      for (let c = 0; c < cols; c++) {
        const x = c * cw + 4;
        const y = r * ch + 5;
        const pw = cw - 8;
        const ph = ch - 9;

        if (isStorefront) {
          // Bright retail / nightclub storefront bays
          const mode = hash2D(c * 4.1, r * 2.9);
          ctx.fillStyle =
            mode > 0.66 ? '#ff3a96' : mode > 0.33 ? '#00e8ff' : '#ffbe55';
          ctx.globalAlpha = 0.85;
          ctx.fillRect(x, y, pw, ph);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 2, y + 2, pw - 4, ph - 4);
        } else {
          const lit = hash2D(c * 3.7 + 21, r * 6.1 + 7) < 0.42;
          if (lit) {
            const pick = hash2D(c, r * 5.2);
            ctx.fillStyle =
              pick > 0.65 ? '#ff64b4' : pick > 0.3 ? '#66f2ff' : '#ffe0a3';
            ctx.globalAlpha = 0.55 + 0.4 * hash2D(c * 8, r);
            ctx.fillRect(x, y, pw, ph);
            ctx.globalAlpha = 1;
          } else {
            ctx.fillStyle = '#131829';
            ctx.fillRect(x, y, pw, ph);
          }
        }
      }
    }

    // Art Deco vertical concrete fins
    ctx.fillStyle = '#1c2336';
    for (let c = 0; c < cols; c += 2) {
      ctx.fillRect(c * cw, 0, 5, h);
    }
    return finalize(canvas);
  };

  // [2] waterfront_condo: Brickell / Biscayne Bay white-concrete & recessed balcony condos
  const buildWaterfrontCondo = (): THREE.CanvasTexture => {
    const [canvas, ctx] = makeCanvas(w, h);
    ctx.fillStyle = '#191f2b';
    ctx.fillRect(0, 0, w, h);

    const cols = 8;
    const rows = 20;
    const cw = w / cols;
    const ch = h / rows;

    for (let r = 0; r < rows; r++) {
      // Bright Miami concrete balcony slab
      ctx.fillStyle = '#333d4f';
      ctx.fillRect(0, r * ch, w, 6);
      ctx.fillStyle = '#4c5970';
      ctx.fillRect(0, r * ch, w, 2);

      for (let c = 0; c < cols; c++) {
        const x = c * cw + 5;
        const y = r * ch + 7;
        const pw = cw - 10;
        const ph = ch - 9;

        const lit = hash2D(c * 5.3 + 41, r * 2.9 + 17) < 0.38;
        if (lit) {
          // Warm residential interior behind sliding glass doors
          const warm = hash2D(c * 2.1, r * 9.3) > 0.25;
          ctx.fillStyle = warm ? '#ffd89a' : '#b8eeff';
          ctx.globalAlpha = 0.52 + 0.42 * hash2D(c, r * 4.7);
          ctx.fillRect(x + 4, y + 1, pw - 8, ph - 4);
          ctx.globalAlpha = 1;
        } else {
          // Shaded recessed balcony pocket
          ctx.fillStyle = '#0b0f18';
          ctx.fillRect(x, y, pw, ph);
        }

        // Glass balcony railing tint at lower half
        ctx.fillStyle = 'rgba(72, 140, 185, 0.24)';
        ctx.fillRect(x, y + ph * 0.52, pw, ph * 0.48);
        ctx.fillStyle = 'rgba(180, 210, 235, 0.35)';
        ctx.fillRect(x, y + ph * 0.52, pw, 1.5);
      }
    }

    // Concrete structural shear walls between condo units
    ctx.fillStyle = '#2a3242';
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(c * cw, 0, 5, h);
    }
    return finalize(canvas);
  };

  // [3] concrete_midrise: Miami Downtown stucco/concrete mid-rise
  const buildConcreteMidrise = (): THREE.CanvasTexture => {
    const [canvas, ctx] = makeCanvas(w, h);
    ctx.fillStyle = '#1b1f29';
    ctx.fillRect(0, 0, w, h);

    // Subtle concrete texture grain
    for (let i = 0; i < 1800; i++) {
      const gx = hash2D(i, 3.1) * w;
      const gy = hash2D(i, 9.7) * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(gx, gy, 4, 3);
    }

    const cols = 12;
    const rows = 18;
    const cw = w / cols;
    const ch = h / rows;

    for (let r = 0; r < rows; r++) {
      // Concrete cornice lintel
      ctx.fillStyle = '#2b3140';
      ctx.fillRect(0, r * ch, w, 4);

      for (let c = 0; c < cols; c++) {
        const x = c * cw + 6;
        const y = r * ch + 7;
        const pw = cw - 12;
        const ph = ch - 11;

        const lit = hash2D(c * 4.7 + 77, r * 3.3 + 19) < 0.34;
        if (lit) {
          const isWarm = hash2D(c * 6.1, r * 2.2) > 0.3;
          ctx.fillStyle = isWarm ? '#ffca7a' : '#8ae4ff';
          ctx.globalAlpha = 0.5 + 0.45 * hash2D(c * 2.9, r * 8.1);
          ctx.fillRect(x, y, pw, ph);
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = '#0c1019';
          ctx.fillRect(x, y, pw, ph);
        }
      }
    }
    return finalize(canvas);
  };

  return [
    buildGlassTower(),
    buildNeonCommercial(),
    buildWaterfrontCondo(),
    buildConcreteMidrise()
  ];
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

  // Poly Haven Concrete Wall (viaduct decks & pillars)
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
    loadPolyHavenTexture(loader, './assets/textures/miami_glass_tower.jpg', true, Math.min(4, aniso), '#172336'),
    loadPolyHavenTexture(loader, './assets/textures/miami_artdeco_retail.jpg', true, Math.min(4, aniso), '#1c2030'),
    loadPolyHavenTexture(loader, './assets/textures/miami_condo_balcony.jpg', true, Math.min(4, aniso), '#202634'),
    loadPolyHavenTexture(loader, './assets/textures/miami_concrete_office.jpg', true, Math.min(4, aniso), '#1d222c')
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
