import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { QualityLevel, TrackSample } from '../types/game';
import { RealCityTextures } from './RealTextures';
import { Track } from './Track';

export interface StreetscapeBuildResult {
  group: THREE.Group;
  dispose(): void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createNeonSignAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 512, 512);

  const signs: { text: string; color: string; bg: string }[] = [
    { text: 'HOTEL', color: '#ff3b9a', bg: '#160918' },
    { text: 'CLUB 305', color: '#00f0ff', bg: '#07161e' },
    { text: 'MIAMI 24H', color: '#ffb800', bg: '#1b1407' },
    { text: 'CAFÉ BAY', color: '#45ff9a', bg: '#081a12' }
  ];

  signs.forEach((s, i) => {
    const x = (i % 2) * 256;
    const y = Math.floor(i / 2) * 256;
    ctx.fillStyle = s.bg;
    ctx.fillRect(x + 8, y + 8, 240, 240);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 6;
    ctx.strokeRect(x + 16, y + 16, 224, 224);

    ctx.fillStyle = s.color;
    ctx.font = 'bold 42px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 14;
    ctx.fillText(s.text, x + 128, y + 104);
    ctx.font = 'bold 20px "Segoe UI", sans-serif';
    ctx.fillStyle = '#e8f4ff';
    ctx.fillText('OPEN LATE', x + 128, y + 164);
    ctx.shadowBlur = 0;
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createStorefrontTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dark weathered Miami night masonry/concrete facade
  ctx.fillStyle = '#141922';
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle horizontal concrete courses & weathered grime near street level
  for (let y = 0; y < 512; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, y, 1024, 2);
  }
  const grime = ctx.createLinearGradient(0, 410, 0, 512);
  grime.addColorStop(0, 'rgba(5,7,10,0)');
  grime.addColorStop(1, 'rgba(4,6,9,0.75)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 410, 1024, 102);

  // Upper 2nd-floor office/apartment dark windows
  for (let i = 0; i < 8; i++) {
    const wx = 26 + i * 124;
    const lit = i % 3 === 0 || i === 5;
    ctx.fillStyle = '#090d14';
    ctx.fillRect(wx - 4, 34, 92, 114);
    if (lit) {
      const wg = ctx.createLinearGradient(wx, 38, wx, 144);
      wg.addColorStop(0, i % 2 === 0 ? '#c99b60' : '#5f9eb8');
      wg.addColorStop(0.55, i % 2 === 0 ? '#5a3d22' : '#213f4f');
      wg.addColorStop(1, '#0e141c');
      ctx.fillStyle = wg;
    } else {
      ctx.fillStyle = '#101620';
    }
    ctx.fillRect(wx, 38, 84, 106);
    // Blinds & mullions
    ctx.fillStyle = 'rgba(8, 12, 18, 0.72)';
    ctx.fillRect(wx + 40, 38, 4, 106);
    ctx.fillRect(wx, 88, 84, 4);
  }

  // Ground-floor dark concrete sign band + subtle neon accent strip
  ctx.fillStyle = '#0e131b';
  ctx.fillRect(0, 178, 1024, 44);
  ctx.fillStyle = '#00d8ec';
  ctx.fillRect(0, 182, 512, 4);
  ctx.fillStyle = '#ff3898';
  ctx.fillRect(512, 182, 512, 4);

  // 4 Ground-level recessed glass retail shopfronts with deep interiors & warm display lights
  for (let i = 0; i < 4; i++) {
    const x = 20 + i * 252;
    // Recessed masonry column frame
    ctx.fillStyle = '#1e2532';
    ctx.fillRect(x - 10, 228, 12, 284);
    ctx.fillStyle = '#090c12';
    ctx.fillRect(x + 2, 232, 224, 248);

    // Subtle recessed warm/cool interior lighting (realistic night glass, never pastel whiteout)
    const grad = ctx.createLinearGradient(x, 236, x, 476);
    if (i % 2 === 0) {
      grad.addColorStop(0, '#a87842');
      grad.addColorStop(0.32, '#4a321c');
      grad.addColorStop(0.75, '#181414');
      grad.addColorStop(1, '#0a0c10');
    } else {
      grad.addColorStop(0, '#448ca8');
      grad.addColorStop(0.32, '#1d3c4c');
      grad.addColorStop(0.75, '#0e1720');
      grad.addColorStop(1, '#080b10');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x + 8, 238, 212, 236);

    // Interior ceiling light tubes + merchandise shelves + dark doorway
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,165,0.55)' : 'rgba(155,235,255,0.5)';
    ctx.fillRect(x + 28, 246, 64, 6);
    ctx.fillRect(x + 128, 246, 64, 6);

    ctx.fillStyle = 'rgba(6, 9, 14, 0.72)';
    ctx.fillRect(x + 76, 238, 6, 236);
    ctx.fillRect(x + 150, 238, 6, 236);
    ctx.fillRect(x + 8, 360, 212, 5);
    // Dark store shelves / silhouettes
    ctx.fillRect(x + 18, 382, 48, 86);
    ctx.fillRect(x + 162, 374, 48, 94);

    // Small glowing neon OPEN sign inside alternating shops
    if (i === 0 || i === 2) {
      ctx.fillStyle = i === 0 ? '#ff3a7c' : '#00f0ff';
      ctx.fillRect(x + 94, 306, 42, 18);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWarehouseTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b2028';
  ctx.fillRect(0, 0, 512, 256);

  // Corrugated vertical steel siding ribs + dark concrete dado base
  for (let x = 0; x < 512; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, 0, 4, 256);
  }
  ctx.fillStyle = '#161a22';
  ctx.fillRect(0, 198, 512, 58);

  // 2 Recessed steel roller loading doors with caution stripes
  for (const dx of [44, 286]) {
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(dx, 92, 174, 164);
    for (let y = 98; y < 252; y += 10) {
      ctx.fillStyle = '#181e28';
      ctx.fillRect(dx + 6, y, 162, 5);
    }
    // Warm security wall-pack light above door
    ctx.fillStyle = '#f2b866';
    ctx.fillRect(dx + 74, 68, 26, 8);
  }

  // Dark clerestory upper industrial windows
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#4e6f86' : '#10151d';
    ctx.fillRect(28 + i * 80, 22, 46, 22);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createParkingDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#202630';
  ctx.fillRect(0, 0, 512, 512);

  for (let floor = 0; floor < 4; floor++) {
    const y = floor * 128;
    // Open deep shadowed garage bay
    ctx.fillStyle = '#070a0f';
    ctx.fillRect(0, y + 38, 512, 82);

    // Crisp recessed overhead fluorescent tube banks inside each parking level
    for (let lx = 26; lx < 500; lx += 96) {
      ctx.fillStyle = '#c8ecff';
      ctx.fillRect(lx, y + 44, 42, 6);
      const glow = ctx.createLinearGradient(0, y + 48, 0, y + 110);
      glow.addColorStop(0, 'rgba(120, 195, 235, 0.22)');
      glow.addColorStop(1, 'rgba(120, 195, 235, 0.0)');
      ctx.fillStyle = glow;
      ctx.fillRect(lx - 10, y + 48, 62, 62);
    }

    // Wire safety cables across bay
    ctx.fillStyle = 'rgba(130, 145, 165, 0.24)';
    ctx.fillRect(0, y + 88, 512, 2);
    ctx.fillRect(0, y + 104, 512, 2);

    // Weathered precast concrete columns & spandrel parapet
    ctx.fillStyle = '#2b323e';
    for (let cx = 0; cx < 512; cx += 128) {
      ctx.fillRect(cx, y, 20, 128);
    }
    ctx.fillStyle = '#303846';
    ctx.fillRect(0, y, 512, 38);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, y + 34, 512, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFoliageClusterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const rand = seededRand(90210);
  // Paint 140 organic overlapping dark subtropical leaves into a lush irregular canopy silhouette
  for (let i = 0; i < 140; i++) {
    const angle = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.62) * 96;
    const cx = 128 + Math.cos(angle) * rad;
    const cy = 128 + Math.sin(angle) * rad;
    const lw = 14 + rand() * 18;
    const lh = 7 + rand() * 9;
    const rot = rand() * Math.PI;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    const shade = Math.floor(20 + rand() * 34);
    const gCol = Math.floor(42 + rand() * 54);
    const bCol = Math.floor(24 + rand() * 26);
    ctx.fillStyle = `rgb(${shade}, ${gCol}, ${bCol})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGasSpillTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.38, 'rgba(255, 255, 255, 0.48)');
  grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function remapQuadrantUVs(geo: THREE.BufferGeometry, quadIndex: number): void {
  const uv = geo.getAttribute('uv');
  if (!uv) return;
  const qx = quadIndex % 2;
  // Canvas Y=0 is top (V=1 in Three.js), Y=256 is bottom (V=0 in Three.js)
  const qy = quadIndex < 2 ? 1 : 0;
  const uMin = qx * 0.5 + 0.02;
  const uSpan = 0.46;
  const vMin = qy * 0.5 + 0.02;
  const vSpan = 0.46;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uMin + uv.getX(i) * uSpan, vMin + uv.getY(i) * vSpan);
  }
  uv.needsUpdate = true;
}

function pushBox(
  bucket: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  matrix: THREE.Matrix4,
  metricTileW = 0,
  metricTileH = 0,
  atlasQuadrant = -1
): void {
  const g = new THREE.BoxGeometry(w, h, d);
  if (atlasQuadrant >= 0) {
    remapQuadrantUVs(g, atlasQuadrant);
  } else if (metricTileW > 0 && metricTileH > 0) {
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const ny = nrm.getY(i);
      if (Math.abs(ny) > 0.75) {
        // Dark rooftop / bottom edge strip (zero stretched windows on roofs)
        uv.setXY(i, 0.02, 0.02);
      } else {
        const horiz = Math.abs(nrm.getX(i)) > 0.5 ? pos.getZ(i) + d * 0.5 : pos.getX(i) + w * 0.5;
        const vert = pos.getY(i) + h * 0.5;
        uv.setXY(i, horiz / metricTileW, vert / metricTileH);
      }
    }
    uv.needsUpdate = true;
  }
  g.applyMatrix4(matrix);
  bucket.push(g.index ? g.toNonIndexed() : g);
  g.dispose();
}

export function buildMiamiStreetscape(
  track: Track,
  textures: RealCityTextures,
  quality: QualityLevel
): StreetscapeBuildResult {
  const group = new THREE.Group();
  group.name = 'MiamiStreetscape';

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const signAtlas = createNeonSignAtlas();
  const storefrontTex = createStorefrontTexture();
  const warehouseTex = createWarehouseTexture();
  const parkingTex = createParkingDeckTexture();
  const foliageTex = createFoliageClusterTexture();
  const gasSpillTex = createGasSpillTexture();
  ownedTex.push(signAtlas, storefrontTex, warehouseTex, parkingTex, foliageTex, gasSpillTex);

  const totalLen = track.getTotalLength();
  const samples = track.getSamples();
  const rand = seededRand(3052026);

  const matConcrete = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#606978',
      map: textures.concreteColor,
      normalMap: textures.concreteNormal,
      roughnessMap: textures.concreteRoughness,
      roughness: 0.86,
      metalness: 0.06,
      envMapIntensity: 0.45
    })
  );
  const matDarkMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e2430',
      metalness: 0.72,
      roughness: 0.38,
      envMapIntensity: 0.38
    })
  );
  const matStorefront = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#788394',
      map: storefrontTex,
      emissiveMap: storefrontTex,
      emissive: new THREE.Color('#ffdcb2'),
      emissiveIntensity: 0.56,
      roughness: 0.56,
      metalness: 0.18,
      envMapIntensity: 0.45
    })
  );
  const matWarehouse = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#848e9e',
      map: warehouseTex,
      normalMap: textures.concreteNormal,
      emissiveMap: warehouseTex,
      emissive: new THREE.Color('#f0c888'),
      emissiveIntensity: 0.24,
      roughness: 0.82,
      metalness: 0.18,
      envMapIntensity: 0.38
    })
  );
  const matParking = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#848d9c',
      map: parkingTex,
      emissiveMap: parkingTex,
      emissive: new THREE.Color('#a4d8f0'),
      emissiveIntensity: 0.48,
      roughness: 0.78,
      metalness: 0.12,
      envMapIntensity: 0.20
    })
  );
  const matNeonPink = trackMat(new THREE.MeshBasicMaterial({ color: '#ff3898' }));
  const matNeonCyan = trackMat(new THREE.MeshBasicMaterial({ color: '#00f0ff' }));
  const matWarmWhite = trackMat(new THREE.MeshBasicMaterial({ color: '#fff3dc' }));
  const matAwning = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1b222e',
      roughness: 0.72,
      metalness: 0.18,
      envMapIntensity: 0.22
    })
  );
  const matSign = trackMat(
    new THREE.MeshBasicMaterial({
      map: signAtlas
    })
  );

  const isClearOfTrack = (x: number, z: number, minMargin: number): boolean => {
    const sp = track.sampleAt(x, z);
    return Math.abs(sp.lateralOffset) >= sp.halfWidth + minMargin;
  };

  // Helper to build a local frame matrix at (x, y, z) facing yaw
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  const composeAt = (x: number, y: number, z: number, yaw: number): THREE.Matrix4 => {
    tmpPos.set(x, y, z);
    tmpQuat.setFromAxisAngle(yAxis, yaw);
    return tmpMat.compose(tmpPos, tmpQuat, tmpScale).clone();
  };

  // Occupied s-ranges for intersections & gas stations so street walls never collide with them
  const reservedS: { s: number; side: number; radius: number }[] = [];

  // =========================================================================
  // 1. 4 HERO ILLUMINATED 24H GAS STATIONS (NFS Heat 02:25 signature!)
  // =========================================================================
  const gasFracs: { f: number; side: -1 | 1; accent: 'pink' | 'cyan' }[] = [
    { f: 0.036, side: -1, accent: 'pink' },
    { f: 0.115, side: 1, accent: 'cyan' },
    { f: 0.44, side: 1, accent: 'cyan' },
    { f: 0.68, side: -1, accent: 'pink' },
    { f: 0.89, side: -1, accent: 'cyan' }
  ];

  const gasConcrete: THREE.BufferGeometry[] = [];
  const gasCanopyLight: THREE.BufferGeometry[] = [];
  const gasTrimPink: THREE.BufferGeometry[] = [];
  const gasTrimCyan: THREE.BufferGeometry[] = [];
  const gasStore: THREE.BufferGeometry[] = [];
  const gasSpillPink: THREE.BufferGeometry[] = [];
  const gasSpillCyan: THREE.BufferGeometry[] = [];

  for (const gf of gasFracs) {
    const sp = track.sampleByDistance(totalLen * gf.f);
    if (sp.point.y > 1.2 || sp.inTunnel) continue;
    const off = (sp.halfWidth + 14.5) * gf.side;
    const gx = sp.point.x + sp.right.x * off;
    const gz = sp.point.z + sp.right.z * off;
    if (!isClearOfTrack(gx, gz, 9)) continue;

    const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
    const base = composeAt(gx, sp.point.y, gz, yaw);
    reservedS.push({ s: sp.s, side: gf.side, radius: 26 });

    // Concrete forecourt slab
    pushBox(gasConcrete, 15, 0.22, 26, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.11, 0)));
    // Baked radial forecourt & roadside wet-asphalt canopy light spill (NFS Heat 02:25 signature!)
    const spillPlane = new THREE.PlaneGeometry(20, 30);
    spillPlane.rotateX(-Math.PI / 2);
    spillPlane.applyMatrix4(
      base.clone().multiply(new THREE.Matrix4().makeTranslation(-3.4 * gf.side, 0.24, 0))
    );
    (gf.accent === 'pink' ? gasSpillPink : gasSpillCyan).push(
      spillPlane.index ? spillPlane.toNonIndexed() : spillPlane
    );
    spillPlane.dispose();
    // Cantilevered canopy roof at y = 5.4m
    pushBox(gasConcrete, 10.5, 0.9, 22, base.clone().multiply(new THREE.Matrix4().makeTranslation(-1.2 * gf.side, 5.45, 0)));
    // Bright warm-white recessed underside canopy light panels
    pushBox(gasCanopyLight, 8.8, 0.12, 19.5, base.clone().multiply(new THREE.Matrix4().makeTranslation(-1.2 * gf.side, 4.96, 0)));
    // Glowing neon fascia trim around canopy edge
    const trimBucket = gf.accent === 'pink' ? gasTrimPink : gasTrimCyan;
    pushBox(trimBucket, 10.8, 0.28, 22.3, base.clone().multiply(new THREE.Matrix4().makeTranslation(-1.2 * gf.side, 5.65, 0)));

    // 4 concrete support columns & 4 fuel pumps
    for (const pz of [-6.5, -2.2, 2.2, 6.5]) {
      pushBox(gasConcrete, 0.55, 5.1, 0.55, base.clone().multiply(new THREE.Matrix4().makeTranslation(-1.2 * gf.side, 2.55, pz)));
      pushBox(gasConcrete, 1.2, 1.5, 0.85, base.clone().multiply(new THREE.Matrix4().makeTranslation(-2.6 * gf.side, 0.85, pz)));
      pushBox(gasCanopyLight, 0.9, 0.45, 0.92, base.clone().multiply(new THREE.Matrix4().makeTranslation(-2.6 * gf.side, 1.25, pz)));
    }

    // Illuminated convenience store behind canopy (metric 18m x 9m storefront UVs)
    pushBox(gasStore, 6.2, 4.4, 18.0, base.clone().multiply(new THREE.Matrix4().makeTranslation(5.4 * gf.side, 2.2, 0)), 18, 9);
    // Roadside price totem sign
    pushBox(gasConcrete, 0.5, 7.2, 1.8, base.clone().multiply(new THREE.Matrix4().makeTranslation(-6.4 * gf.side, 3.6, -10.5)));
    pushBox(trimBucket, 0.62, 2.2, 1.65, base.clone().multiply(new THREE.Matrix4().makeTranslation(-6.4 * gf.side, 5.6, -10.5)));
  }

  // =========================================================================
  // 2. 5 CONCRETE HIGHWAY OVERPASS BRIDGES CROSSING OVER THE ROAD (NFS Heat 07:05!)
  // =========================================================================
  const bridgeFracs = [0.09, 0.50, 0.62, 0.76, 0.93];
  const bridgeConcrete: THREE.BufferGeometry[] = [];
  const bridgeLights: THREE.BufferGeometry[] = [];

  for (const bf of bridgeFracs) {
    const sp = track.sampleByDistance(totalLen * bf);
    if (sp.point.y > 1.0 || sp.inTunnel) continue;
    const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
    const base = composeAt(sp.point.x, sp.point.y, sp.point.z, yaw);
    const spanW = sp.halfWidth * 2 + 34;

    // Massive concrete box-girder bridge deck spanning overhead
    pushBox(bridgeConcrete, spanW, 2.5, 11.5, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 7.65, 0)));
    // Side concrete parapet rails atop bridge
    pushBox(bridgeConcrete, spanW, 1.0, 0.6, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 9.3, -5.4)));
    pushBox(bridgeConcrete, spanW, 1.0, 0.6, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 9.3, 5.4)));
    // Retaining abutment walls framing both sides of the street
    const abutX = sp.halfWidth + 5.5;
    pushBox(bridgeConcrete, 7.5, 7.2, 12.2, base.clone().multiply(new THREE.Matrix4().makeTranslation(-abutX, 3.6, 0)));
    pushBox(bridgeConcrete, 7.5, 7.2, 12.2, base.clone().multiply(new THREE.Matrix4().makeTranslation(abutX, 3.6, 0)));
    // Recessed glowing white/cyan ceiling luminaire strips under bridge
    for (const lx of [-sp.halfWidth * 0.55, 0, sp.halfWidth * 0.55]) {
      pushBox(bridgeLights, 2.6, 0.14, 9.2, base.clone().multiply(new THREE.Matrix4().makeTranslation(lx, 6.34, 0)));
    }
  }

  // =========================================================================
  // 3. PERPENDICULAR CROSS-STREET INTERSECTIONS & ZEBRA CROSSWALKS
  // =========================================================================
  const interFracs = [0.07, 0.14, 0.48, 0.56, 0.66, 0.74, 0.84, 0.96];
  const crossRoadGeos: THREE.BufferGeometry[] = [];
  const crosswalkGeos: THREE.BufferGeometry[] = [];

  const matCrossRoad = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1b202a',
      map: textures.asphaltColor,
      normalMap: textures.asphaltNormal,
      roughness: 0.45,
      metalness: 0.15
    })
  );
  const matCrosswalk = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#d8e2ee',
      transparent: true,
      opacity: 0.82
    })
  );

  for (const inf of interFracs) {
    const sp = track.sampleByDistance(totalLen * inf);
    if (sp.point.y > 0.8 || sp.inTunnel) continue;
    const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
    const base = composeAt(sp.point.x, sp.point.y, sp.point.z, yaw);

    for (const side of [-1, 1] as const) {
      // Keep Bayfront east side open over Biscayne Bay water
      const cx = sp.point.x + sp.right.x * (sp.halfWidth + 28) * side;
      if (cx > 266) continue;
      reservedS.push({ s: sp.s, side, radius: 18 });

      // Cross-street asphalt branching 85m outward
      pushBox(
        crossRoadGeos,
        85,
        0.08,
        14.5,
        base.clone().multiply(new THREE.Matrix4().makeTranslation((sp.halfWidth + 43) * side, 0.02, 0))
      );

      // Zebra crosswalk stripes at cross-street mouth
      for (let k = -5; k <= 5; k++) {
        pushBox(
          crosswalkGeos,
          2.8,
          0.04,
          0.55,
          base.clone().multiply(new THREE.Matrix4().makeTranslation((sp.halfWidth + 2.4) * side, 0.08, k * 1.2))
        );
      }
    }
  }

  // =========================================================================
  // 4. DENSE EYE-LEVEL STREET WALLS (RETAIL, WAREHOUSES, PARKING GARAGES, AWNINGS, SIGNS)
  // =========================================================================
  const retailBuckets: THREE.BufferGeometry[] = [];
  const warehouseBuckets: THREE.BufferGeometry[] = [];
  const parkingBuckets: THREE.BufferGeometry[] = [];
  const awningBuckets: THREE.BufferGeometry[] = [];
  const signBuckets: THREE.BufferGeometry[] = [];

  const isReserved = (sVal: number, side: number): boolean => {
    for (const r of reservedS) {
      if (r.side !== side) continue;
      const d = Math.abs(sVal - r.s);
      const wrapD = Math.min(d, totalLen - d);
      if (wrapD < r.radius) return true;
    }
    return false;
  };

  const bStep = quality === 'low' ? 18 : 13;
  for (let i = 0; i < samples.length; i += bStep) {
    const sp = samples[i];
    if (sp.point.y > 1.4 || sp.inTunnel) continue;
    const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);

    for (const side of [-1, 1] as const) {
      if (isReserved(sp.s, side)) continue;
      const depth = 13 + rand() * 7;
      const width = 18 + rand() * 11;
      const off = (sp.halfWidth + 4.2 + depth * 0.5) * side;
      const bx = sp.point.x + sp.right.x * off;
      const bz = sp.point.z + sp.right.z * off;

      // Leave open Biscayne Bay ocean view east of x = 258
      if (bx > 258) continue;
      if (!isClearOfTrack(bx, bz, depth * 0.5 + 2.5)) continue;

      const base = composeAt(bx, sp.point.y, bz, yaw);
      const roll = rand();

      if (roll < 0.46) {
        // Retail storefront podium + projecting awning + neon vertical sign (metric 18m x 9.5m UVs)
        const h = 8.2 + rand() * 3.0;
        pushBox(retailBuckets, depth, h, width, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, h * 0.5, 0)), 18, 9.5);
        // Projecting dark storefront awning facing the street
        const streetFaceX = -(depth * 0.5 + 1.15) * side;
        pushBox(
          awningBuckets,
          2.2,
          0.35,
          width * 0.82,
          base.clone().multiply(new THREE.Matrix4().makeTranslation(streetFaceX, 3.85, 0))
        );
        // Glowing neon vertical blade sign (remapped to 1 single crisp quadrant of the 2x2 atlas)
        if (rand() < 0.65) {
          const signQuad = Math.floor(rand() * 4);
          pushBox(
            signBuckets,
            1.6,
            3.6,
            0.35,
            base.clone().multiply(
              new THREE.Matrix4().makeTranslation(-(depth * 0.5 + 1.1) * side, 5.9, (rand() - 0.5) * width * 0.5)
            ),
            0,
            0,
            signQuad
          );
        }
      } else if (roll < 0.76) {
        // Industrial concrete warehouse with roller loading doors (NFS Heat 03:35 style, metric 18m x 9m UVs)
        const h = 8.5 + rand() * 4.5;
        pushBox(warehouseBuckets, depth, h, width, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, h * 0.5, 0)), 18, 9);
      } else {
        // Open multi-level concrete parking deck with glowing interior tubes (metric 18m x 14m UVs)
        const h = 14.5 + rand() * 7.5;
        pushBox(parkingBuckets, depth, h, width, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, h * 0.5, 0)), 18, 14);
      }
    }
  }

  // Merge all batched architectural buckets into minimal draw calls
  const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, castShadow = false) => {
    if (geos.length === 0) return;
    const m = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!m) return;
    trackGeo(m);
    const mesh = new THREE.Mesh(m, mat);
    mesh.castShadow = castShadow && quality === 'high';
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  const matGasSpillPink = trackMat(
    new THREE.MeshBasicMaterial({
      map: gasSpillTex,
      color: '#ff9ad6',
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  const matGasSpillCyan = trackMat(
    new THREE.MeshBasicMaterial({
      map: gasSpillTex,
      color: '#88f4ff',
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );

  addMerged([...gasConcrete, ...bridgeConcrete], matConcrete, true);
  addMerged([...gasCanopyLight, ...bridgeLights], matWarmWhite);
  addMerged(gasTrimPink, matNeonPink);
  addMerged(gasTrimCyan, matNeonCyan);
  addMerged(gasSpillPink, matGasSpillPink);
  addMerged(gasSpillCyan, matGasSpillCyan);
  addMerged([...gasStore, ...retailBuckets], matStorefront, true);
  addMerged(warehouseBuckets, matWarehouse, true);
  addMerged(parkingBuckets, matParking, true);
  addMerged(awningBuckets, matAwning);
  addMerged(signBuckets, matSign);
  addMerged(crossRoadGeos, matCrossRoad);
  addMerged(crosswalkGeos, matCrosswalk);

  // =========================================================================
  // 5. LUSH LEAFY STREET TREES, SIDEWALK HEDGES, BUS SHELTERS & CURBSIDE PARKED CARS
  // =========================================================================
  const treeSpots: { x: number; y: number; z: number; scale: number; yaw: number }[] = [];
  const hedgeSpots: { x: number; y: number; z: number; yaw: number }[] = [];
  const shelterSpots: { x: number; y: number; z: number; yaw: number }[] = [];
  const parkedSpots: { x: number; y: number; z: number; yaw: number }[] = [];

  const propStep = quality === 'low' ? 16 : 9;
  for (let i = 0; i < samples.length; i += propStep) {
    const sp = samples[i];
    if (sp.point.y > 1.2 || sp.inTunnel) continue;
    const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);

    for (const side of [-1, 1] as const) {
      if (isReserved(sp.s, side)) continue;
      const curbOff = (sp.halfWidth + 2.4) * side;
      const cx = sp.point.x + sp.right.x * curbOff;
      const cz = sp.point.z + sp.right.z * curbOff;

      if (i % (propStep * 2) === 0) {
        treeSpots.push({
          x: cx + sp.right.x * 1.4 * side,
          y: sp.point.y,
          z: cz + sp.right.z * 1.4 * side,
          scale: 0.85 + rand() * 0.45,
          yaw: rand() * Math.PI * 2
        });
      } else {
        hedgeSpots.push({
          x: cx + sp.right.x * 1.2 * side,
          y: sp.point.y,
          z: cz + sp.right.z * 1.2 * side,
          yaw
        });
      }

      if (i % (propStep * 7) === 0 && side === -1) {
        shelterSpots.push({
          x: cx + sp.right.x * 0.8 * side,
          y: sp.point.y,
          z: cz + sp.right.z * 0.8 * side,
          yaw
        });
      } else if (i % (propStep * 4) === 0 && parkedSpots.length < 36 && Math.abs(sp.curvature) < 0.004) {
        parkedSpots.push({
          x: sp.point.x + sp.right.x * (sp.halfWidth + 2.15) * side,
          y: sp.point.y + 0.14,
          z: sp.point.z + sp.right.z * (sp.halfWidth + 2.15) * side,
          yaw: side > 0 ? yaw : yaw + Math.PI
        });
      }
    }
  }

  const dummy = new THREE.Object3D();

  // Alpha-tested lush leafy subtropical street trees (layered foliage leaf-cards, NOT polygonal balls!)
  if (treeSpots.length > 0) {
    const trunkParts: THREE.BufferGeometry[] = [];
    const mainTrunk = new THREE.CylinderGeometry(0.16, 0.28, 3.9, 7);
    mainTrunk.translate(0, 1.95, 0);
    trunkParts.push(mainTrunk.toNonIndexed());
    mainTrunk.dispose();
    // 3 organic branching limbs reaching into the crown
    const limbDirs: [number, number, number][] = [
      [0.45, 0.45, 0.3],
      [-0.4, 0.48, -0.35],
      [0.25, 0.42, -0.5]
    ];
    for (const [rx, ry, rz] of limbDirs) {
      const limb = new THREE.CylinderGeometry(0.06, 0.12, 1.85, 5);
      limb.rotateZ(rx);
      limb.rotateX(rz);
      limb.translate(Math.sin(-rx) * 0.75, 3.45 + ry * 0.5, Math.sin(rz) * 0.75);
      trunkParts.push(limb.toNonIndexed());
      limb.dispose();
    }
    const trunkGeo = trackGeo(mergeGeometries(trunkParts, false)!);
    trunkParts.forEach((g) => g.dispose());
    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2b221c',
        roughness: 0.94,
        envMapIntensity: 0.15
      })
    );
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);

    // 10 intersecting angled foliage leaf-cluster cards forming an organic dark coastal canopy
    const canopyParts: THREE.BufferGeometry[] = [];
    const cards: [number, number, number, number, number, number, number][] = [
      [0, 5.1, 0, 4.6, 0.0, 0.25, 0.0],
      [0, 5.1, 0, 4.6, Math.PI * 0.33, -0.22, 0.18],
      [0, 5.1, 0, 4.6, Math.PI * 0.66, 0.18, -0.24],
      [1.2, 4.6, 0.85, 3.5, 0.4, 0.55, 0.3],
      [-1.15, 4.7, -0.75, 3.6, 1.2, -0.45, 0.25],
      [0.5, 4.4, -1.15, 3.4, 2.1, 0.38, -0.4],
      [-0.85, 4.5, 1.05, 3.3, 2.8, -0.35, -0.3],
      [0, 5.8, 0, 3.8, 0.8, 1.15, 0.1],
      [0, 4.1, 0, 4.2, 1.9, 1.25, -0.15]
    ];
    for (const [cx, cy, cz, size, ry, rx, rz] of cards) {
      const card = new THREE.PlaneGeometry(size, size);
      card.rotateX(rx);
      card.rotateY(ry);
      card.rotateZ(rz);
      card.translate(cx, cy, cz);
      canopyParts.push(card.toNonIndexed());
      card.dispose();
    }
    const canopyGeo = trackGeo(mergeGeometries(canopyParts, false)!);
    canopyParts.forEach((g) => g.dispose());
    const canopyMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: foliageTex,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        color: '#2e4a36',
        roughness: 0.90,
        metalness: 0.02,
        envMapIntensity: 0.18
      })
    );
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeSpots.length);

    treeSpots.forEach((t, idx) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      canopies.setMatrixAt(idx, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    group.add(trunks, canopies);
  }

  // Trimmed sidewalk planter hedges
  if (hedgeSpots.length > 0) {
    const hedgeGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.9, 5.2));
    const hedgeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#142c1c', roughness: 0.9 }));
    const hedges = new THREE.InstancedMesh(hedgeGeo, hedgeMat, hedgeSpots.length);
    hedgeSpots.forEach((h, idx) => {
      dummy.position.set(h.x, h.y + 0.55, h.z);
      dummy.rotation.set(0, h.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hedges.setMatrixAt(idx, dummy.matrix);
    });
    hedges.instanceMatrix.needsUpdate = true;
    group.add(hedges);
  }

  // Illuminated Bus Stop Shelters (frame + glowing ad panel)
  if (shelterSpots.length > 0) {
    const shParts: THREE.BufferGeometry[] = [];
    const roof = new THREE.BoxGeometry(1.9, 0.14, 4.6);
    roof.translate(0, 2.55, 0);
    const back = new THREE.BoxGeometry(0.12, 2.5, 4.4);
    back.translate(-0.85, 1.25, 0);
    shParts.push(roof.toNonIndexed(), back.toNonIndexed());
    roof.dispose();
    back.dispose();
    const shGeo = trackGeo(mergeGeometries(shParts, false)!);
    shParts.forEach((g) => g.dispose());
    const shelters = new THREE.InstancedMesh(shGeo, matDarkMetal, shelterSpots.length);

    const adGeo = trackGeo(new THREE.BoxGeometry(0.22, 1.8, 1.15));
    remapQuadrantUVs(adGeo, 2);
    const adPanels = new THREE.InstancedMesh(adGeo, matSign, shelterSpots.length);

    shelterSpots.forEach((s, idx) => {
      dummy.position.set(s.x, s.y + 0.14, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      shelters.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(s.x, s.y + 1.25, s.z);
      dummy.updateMatrix();
      adPanels.setMatrixAt(idx, dummy.matrix);
    });
    shelters.instanceMatrix.needsUpdate = true;
    adPanels.instanceMatrix.needsUpdate = true;
    group.add(shelters, adPanels);
  }

  // Curbside Parked Cars
  if (parkedSpots.length > 0) {
    const bodyParts: THREE.BufferGeometry[] = [];
    const lower = new THREE.BoxGeometry(1.82, 0.68, 4.35);
    lower.translate(0, 0.56, 0);
    const cabin = new THREE.BoxGeometry(1.52, 0.54, 2.15);
    cabin.translate(0, 1.12, 0.15);
    bodyParts.push(lower.toNonIndexed(), cabin.toNonIndexed());
    lower.dispose();
    cabin.dispose();
    const carGeo = trackGeo(mergeGeometries(bodyParts, false)!);
    bodyParts.forEach((g) => g.dispose());
    const carMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#2d3544',
        metalness: 0.6,
        roughness: 0.28,
        clearcoat: 0.8
      })
    );
    const cars = new THREE.InstancedMesh(carGeo, carMat, parkedSpots.length);
    const palette = [
      new THREE.Color('#222a38'),
      new THREE.Color('#3c2028'),
      new THREE.Color('#1f3246'),
      new THREE.Color('#424852'),
      new THREE.Color('#2c2436')
    ];
    parkedSpots.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cars.setMatrixAt(idx, dummy.matrix);
      cars.setColorAt(idx, palette[idx % palette.length]);
    });
    cars.instanceMatrix.needsUpdate = true;
    if (cars.instanceColor) cars.instanceColor.needsUpdate = true;
    group.add(cars);
  }

  // =========================================================================
  // 6. DISTANT ILLUMINATED MIAMI BEACH SKYLINE & BAYSIDE MARINA PIERS ACROSS BISCAYNE BAY
  // =========================================================================
  const beachTowers: THREE.BufferGeometry[] = [];
  const pierGeos: THREE.BufferGeometry[] = [];
  const yachtGeos: THREE.BufferGeometry[] = [];

  for (let i = 0; i < 42; i++) {
    const bx = 560 + rand() * 340;
    const bz = -820 + (i / 42) * 1640 + (rand() - 0.5) * 45;
    const bw = 22 + rand() * 26;
    const bd = 22 + rand() * 26;
    const bh = 38 + Math.pow(rand(), 1.3) * 135;
    const box = new THREE.BoxGeometry(bw, bh, bd);
    box.translate(bx, bh * 0.5 - 0.4, bz);
    // Metric UVs for clean distant skyline windows
    const pos = box.getAttribute('position');
    const nrm = box.getAttribute('normal');
    const uv = box.getAttribute('uv');
    for (let v = 0; v < pos.count; v++) {
      const horiz = Math.abs(nrm.getX(v)) > 0.5 ? pos.getZ(v) : pos.getX(v);
      uv.setXY(v, horiz / 24, pos.getY(v) / 28);
    }
    uv.needsUpdate = true;
    beachTowers.push(box.toNonIndexed());
    box.dispose();
  }

  // 6 Bayside Marina wooden piers & moored yacht silhouettes along Biscayne Bay (x = 270..325)
  for (let p = 0; p < 6; p++) {
    const pz = -260 + p * 115;
    const pier = new THREE.BoxGeometry(46, 0.5, 4.2);
    pier.translate(295, 0.15, pz);
    pierGeos.push(pier.toNonIndexed());
    pier.dispose();

    const yacht = new THREE.BoxGeometry(11.5, 2.4, 3.6);
    yacht.translate(302 + (p % 2) * 8, 0.9, pz + 6.5);
    yachtGeos.push(yacht.toNonIndexed());
    yacht.dispose();
  }

  const matBeachSkyline = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#a8bed4',
      map: textures.buildingTextures[2],
      emissiveMap: textures.buildingTextures[2],
      emissive: new THREE.Color('#ffe2ba'),
      emissiveIntensity: 0.72,
      roughness: 0.4,
      metalness: 0.35
    })
  );
  const matYacht = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cfd8e4',
      emissive: new THREE.Color('#ffe4b8'),
      emissiveIntensity: 0.18,
      roughness: 0.3,
      metalness: 0.2
    })
  );

  addMerged(beachTowers, matBeachSkyline);
  addMerged(pierGeos, matConcrete);
  addMerged(yachtGeos, matYacht);

  return {
    group,
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTex) t.dispose();
    }
  };
}
