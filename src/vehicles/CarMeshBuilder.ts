import * as THREE from 'three';
import {
  CarSpec,
  CarTuning,
  CarVisuals,
  HoodStyle,
  PaintFinish,
  RimStyle,
  SpoilerStyle,
  VehicleState
} from '../types/game';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelPivots: THREE.Group[];
  wheelMeshes: THREE.Group[];
  brakeDiscs: THREE.Mesh[];
  headlights: THREE.Mesh[];
  taillights: THREE.Mesh[];
  underglowMesh: THREE.Mesh;
  underglowLight?: THREE.PointLight;
  headlightSpot?: THREE.SpotLight;
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  applyVisuals(visuals: CarVisuals, tuning: CarTuning): void;
  updateFromState(state: VehicleState, dt: number): void;
  dispose(): void;
}

const WHEEL_RADIUS = 0.34;
const FRONT_TIRE_WIDTH = 0.255;
const REAR_TIRE_WIDTH = 0.285;

// Reusable scratch objects to keep updateFromState allocation-free
const _tmpColor = new THREE.Color();
const _flameHotColor = new THREE.Color('#ffffff');

function createProceduralCarbonTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#14171f';
    ctx.fillRect(0, 0, size, size);
    const step = 8;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const checker = ((x / step) + (y / step)) % 2 === 0;
        ctx.fillStyle = checker ? '#232834' : '#101218';
        ctx.fillRect(x, y, step - 1, step - 1);
        ctx.fillStyle = checker ? '#2d3342' : '#181c24';
        ctx.fillRect(x + 1, y + 1, step - 3, step - 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createUnderglowTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 6, w * 0.5, h * 0.5, h * 0.48);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.8, 'rgba(255,255,255,0.14)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSideProfileShape(spec: CarSpec): THREE.Shape {
  const {
    length,
    height,
    frontOverhang,
    rearOverhang,
    cabinLength,
    noseSlope,
    rearDeckHeight,
    style
  } = spec.body;

  const halfLen = length * 0.5;
  const frontZ = -halfLen;
  const rearZ = halfLen;
  const groundClearance = 0.14;

  const frontAxleZ = frontZ + frontOverhang;
  const rearAxleZ = rearZ - rearOverhang;

  // Nose & hood heights
  const splitterH = groundClearance + 0.04;
  const noseTipH = groundClearance + 0.24 - noseSlope * 0.18;
  const hoodBaseH = style === 'muscle' ? 0.82 : style === 'hypercar' || style === 'supercar' ? 0.66 : 0.72;
  const beltlineH = Math.max(hoodBaseH + 0.06, rearDeckHeight);
  const roofH = height;

  // Cabin start/end along Z (negative is front)
  const isMidEngine = style === 'exotic' || style === 'supercar' || style === 'hypercar';
  const windshieldBaseZ = isMidEngine ? frontAxleZ + 0.28 : frontAxleZ + 0.48;
  const roofStartZ = windshieldBaseZ + cabinLength * 0.34;
  const roofEndZ = roofStartZ + cabinLength * 0.44;
  const rearDeckZ = Math.min(rearZ - 0.14, roofEndZ + cabinLength * 0.28);

  const shape = new THREE.Shape();
  // Draw in (x = carZ, y = height) so rotateY(-PI/2) maps x -> Z, extrudeZ -> X
  shape.moveTo(frontZ + 0.06, splitterH);
  shape.lineTo(frontZ, noseTipH);
  shape.lineTo(frontZ + 0.14, noseTipH + 0.12);
  shape.quadraticCurveTo(
    (frontZ + windshieldBaseZ) * 0.5,
    hoodBaseH + (style === 'muscle' ? 0.04 : -0.02),
    windshieldBaseZ,
    hoodBaseH
  );
  shape.lineTo(roofStartZ, roofH);
  shape.quadraticCurveTo(
    (roofStartZ + roofEndZ) * 0.5,
    roofH + 0.025,
    roofEndZ,
    roofH - 0.03
  );
  shape.lineTo(rearDeckZ, rearDeckHeight);
  shape.lineTo(rearZ - 0.04, rearDeckHeight - 0.03);
  shape.lineTo(rearZ, rearDeckHeight - 0.18);
  shape.lineTo(rearZ - 0.08, groundClearance + 0.08);

  // Rear wheel arch cutout
  shape.lineTo(rearAxleZ + 0.38, groundClearance + 0.04);
  shape.absarc(rearAxleZ, WHEEL_RADIUS * 0.92, 0.39, 0.12, Math.PI - 0.12, false);
  shape.lineTo(rearAxleZ - 0.38, groundClearance);

  // Rocker panel
  shape.lineTo(frontAxleZ + 0.38, groundClearance);

  // Front wheel arch cutout
  shape.absarc(frontAxleZ, WHEEL_RADIUS * 0.92, 0.39, 0.12, Math.PI - 0.12, false);
  shape.lineTo(frontZ + 0.06, splitterH);

  return shape;
}

function createCabinGlassShape(spec: CarSpec): THREE.Shape {
  const {
    length,
    height,
    frontOverhang,
    cabinLength,
    rearDeckHeight,
    style
  } = spec.body;

  const frontZ = -length * 0.5;
  const frontAxleZ = frontZ + frontOverhang;
  const isMidEngine = style === 'exotic' || style === 'supercar' || style === 'hypercar';
  const hoodBaseH = style === 'muscle' ? 0.82 : style === 'hypercar' || style === 'supercar' ? 0.66 : 0.72;
  const windshieldBaseZ = isMidEngine ? frontAxleZ + 0.32 : frontAxleZ + 0.52;
  const roofStartZ = windshieldBaseZ + cabinLength * 0.33;
  const roofEndZ = roofStartZ + cabinLength * 0.43;
  const rearDeckZ = windshieldBaseZ + cabinLength * 0.98;
  const roofH = height - 0.02;

  const shape = new THREE.Shape();
  shape.moveTo(windshieldBaseZ, hoodBaseH - 0.02);
  shape.lineTo(roofStartZ, roofH);
  shape.lineTo(roofEndZ, roofH - 0.025);
  shape.lineTo(rearDeckZ, Math.max(hoodBaseH, rearDeckHeight - 0.02));
  shape.closePath();
  return shape;
}

function applyPaintFinish(
  mat: THREE.MeshPhysicalMaterial,
  colorHex: string,
  finish: PaintFinish
): void {
  mat.color.set(colorHex);
  switch (finish) {
    case 'gloss':
      mat.metalness = 0.25;
      mat.roughness = 0.12;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.06;
      mat.iridescence = 0.0;
      break;
    case 'metallic':
      mat.metalness = 0.78;
      mat.roughness = 0.22;
      mat.clearcoat = 0.92;
      mat.clearcoatRoughness = 0.08;
      mat.iridescence = 0.0;
      break;
    case 'matte':
      mat.metalness = 0.12;
      mat.roughness = 0.78;
      mat.clearcoat = 0.0;
      mat.clearcoatRoughness = 0.8;
      mat.iridescence = 0.0;
      break;
    case 'pearlescent':
      mat.metalness = 0.55;
      mat.roughness = 0.18;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.05;
      mat.iridescence = 0.95;
      mat.iridescenceIOR = 1.42;
      mat.iridescenceThicknessRange = [180, 520];
      break;
    case 'satin':
      mat.metalness = 0.45;
      mat.roughness = 0.42;
      mat.clearcoat = 0.25;
      mat.clearcoatRoughness = 0.35;
      mat.iridescence = 0.0;
      break;
    case 'chrome':
      mat.metalness = 0.98;
      mat.roughness = 0.05;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.02;
      mat.iridescence = 0.0;
      break;
  }
  mat.needsUpdate = true;
}

function buildRimStyleVariants(
  rimRadius: number,
  tireWidth: number,
  rimMat: THREE.MeshStandardMaterial,
  darkRimMat: THREE.MeshStandardMaterial
): Record<RimStyle, THREE.Group> {
  const variants = {} as Record<RimStyle, THREE.Group>;
  const styles: RimStyle[] = ['five_spoke', 'mesh', 'six_spoke', 'turbofan', 'deep_dish'];

  for (const style of styles) {
    const g = new THREE.Group();
    g.name = `rim_${style}`;

    // Outer lip
    const lipGeo = new THREE.TorusGeometry(rimRadius, 0.018, 10, 24);
    lipGeo.rotateY(Math.PI / 2);
    const lip = new THREE.Mesh(lipGeo, style === 'deep_dish' ? rimMat : darkRimMat);
    const lipOffset = style === 'deep_dish' ? tireWidth * 0.42 : tireWidth * 0.36;
    lip.position.x = lipOffset;
    g.add(lip);

    // Center hub
    const hubGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.05, 16);
    hubGeo.rotateZ(Math.PI / 2);
    const hub = new THREE.Mesh(hubGeo, rimMat);
    hub.position.x = style === 'deep_dish' ? tireWidth * 0.16 : tireWidth * 0.3;
    g.add(hub);

    const spokeX = style === 'deep_dish' ? tireWidth * 0.22 : tireWidth * 0.32;

    if (style === 'five_spoke') {
      const spokeGeo = new THREE.BoxGeometry(0.026, rimRadius * 0.9, 0.036);
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(angle) * rimRadius * 0.46, Math.sin(angle) * rimRadius * 0.46);
        spoke.rotation.x = angle;
        g.add(spoke);
      }
    } else if (style === 'six_spoke') {
      const spokeGeo = new THREE.BoxGeometry(0.028, rimRadius * 0.92, 0.03);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(angle) * rimRadius * 0.46, Math.sin(angle) * rimRadius * 0.46);
        spoke.rotation.x = angle;
        g.add(spoke);
      }
    } else if (style === 'mesh') {
      const spokeGeo = new THREE.BoxGeometry(0.018, rimRadius * 0.92, 0.016);
      for (let i = 0; i < 10; i++) {
        const baseAngle = (i / 10) * Math.PI * 2;
        for (const offset of [-0.14, 0.14]) {
          const angle = baseAngle + offset;
          const spoke = new THREE.Mesh(spokeGeo, rimMat);
          spoke.position.set(spokeX, Math.cos(angle) * rimRadius * 0.46, Math.sin(angle) * rimRadius * 0.46);
          spoke.rotation.x = angle + offset * 0.6;
          g.add(spoke);
        }
      }
    } else if (style === 'turbofan') {
      const discGeo = new THREE.CylinderGeometry(rimRadius * 0.96, rimRadius * 0.96, 0.022, 24);
      discGeo.rotateZ(Math.PI / 2);
      const disc = new THREE.Mesh(discGeo, rimMat);
      disc.position.x = spokeX + 0.02;
      g.add(disc);

      const finGeo = new THREE.BoxGeometry(0.028, rimRadius * 0.38, 0.018);
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        const fin = new THREE.Mesh(finGeo, darkRimMat);
        fin.position.set(spokeX + 0.028, Math.cos(angle) * rimRadius * 0.66, Math.sin(angle) * rimRadius * 0.66);
        fin.rotation.x = angle + 0.35;
        g.add(fin);
      }
    } else if (style === 'deep_dish') {
      const barrelGeo = new THREE.CylinderGeometry(rimRadius * 0.98, rimRadius * 0.98, tireWidth * 0.55, 24, 1, true);
      barrelGeo.rotateZ(Math.PI / 2);
      const barrelMat = rimMat.clone();
      barrelMat.side = THREE.DoubleSide;
      const barrel = new THREE.Mesh(barrelGeo, barrelMat);
      barrel.position.x = tireWidth * 0.18;
      g.add(barrel);

      const spokeGeo = new THREE.BoxGeometry(0.026, rimRadius * 0.88, 0.032);
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(angle) * rimRadius * 0.45, Math.sin(angle) * rimRadius * 0.45);
        spoke.rotation.x = angle;
        g.add(spoke);
      }
    }

    variants[style] = g;
  }

  return variants;
}

function buildSpoilers(
  spec: CarSpec,
  bodyMat: THREE.MeshPhysicalMaterial,
  carbonMat: THREE.MeshPhysicalMaterial,
  trimMat: THREE.MeshStandardMaterial
): Record<SpoilerStyle, THREE.Group> {
  const { length, width, rearDeckHeight } = spec.body;
  const rearZ = length * 0.5;
  const deckY = rearDeckHeight - 0.01;
  const wingW = width * 0.88;

  const spoilers = {} as Record<SpoilerStyle, THREE.Group>;

  // 1. None
  spoilers.none = new THREE.Group();

  // 2. Ducktail Lip
  const lipGroup = new THREE.Group();
  const lipGeo = new THREE.BoxGeometry(width * 0.84, 0.075, 0.14);
  const lipMesh = new THREE.Mesh(lipGeo, bodyMat);
  lipMesh.position.set(0, deckY + 0.025, rearZ - 0.09);
  lipMesh.rotation.x = -0.35;
  lipGroup.add(lipMesh);
  spoilers.lip = lipGroup;

  // 3. Street Wing
  const streetGroup = new THREE.Group();
  const streetBlade = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.032, 0.2), bodyMat);
  streetBlade.position.set(0, deckY + 0.16, rearZ - 0.14);
  streetBlade.rotation.x = 0.08;
  streetGroup.add(streetBlade);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.11), trimMat);
    strut.position.set(side * (wingW * 0.28), deckY + 0.08, rearZ - 0.14);
    streetGroup.add(strut);
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.24), trimMat);
    endplate.position.set(side * (wingW * 0.5), deckY + 0.16, rearZ - 0.14);
    streetGroup.add(endplate);
  }
  spoilers.street = streetGroup;

  // 4. GT Carbon
  const gtGroup = new THREE.Group();
  const gtBlade = new THREE.Mesh(new THREE.BoxGeometry(wingW * 1.06, 0.028, 0.26), carbonMat);
  gtBlade.position.set(0, deckY + 0.28, rearZ - 0.1);
  gtBlade.rotation.x = 0.12;
  gtGroup.add(gtBlade);
  for (const side of [-1, 1]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.28, 0.14), trimMat);
    upright.position.set(side * (wingW * 0.26), deckY + 0.14, rearZ - 0.12);
    upright.rotation.x = -0.12;
    gtGroup.add(upright);
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.14, 0.3), carbonMat);
    endplate.position.set(side * (wingW * 0.53), deckY + 0.27, rearZ - 0.1);
    gtGroup.add(endplate);
  }
  spoilers.gt_carbon = gtGroup;

  // 5. Chassis Mount
  const chassisGroup = new THREE.Group();
  const chBlade = new THREE.Mesh(new THREE.BoxGeometry(wingW * 1.1, 0.03, 0.28), carbonMat);
  chBlade.position.set(0, deckY + 0.38, rearZ + 0.03);
  chBlade.rotation.x = 0.14;
  chassisGroup.add(chBlade);
  for (const side of [-1, 1]) {
    const swan = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.52, 0.12), trimMat);
    swan.position.set(side * (wingW * 0.24), deckY + 0.12, rearZ + 0.02);
    swan.rotation.x = 0.14;
    chassisGroup.add(swan);
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.16, 0.32), carbonMat);
    endplate.position.set(side * (wingW * 0.55), deckY + 0.37, rearZ + 0.03);
    chassisGroup.add(endplate);
  }
  spoilers.chassis = chassisGroup;

  return spoilers;
}

export function buildProceduralCar(
  spec: CarSpec,
  visuals: CarVisuals,
  tuning: CarTuning,
  isPlayer: boolean,
  carbonTex?: THREE.Texture
): CarRig {
  const root = new THREE.Group();
  root.name = `car_${spec.id}`;

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'bodyGroup';
  root.add(bodyGroup);

  const ownedTextures: THREE.Texture[] = [];
  const activeCarbonTex = carbonTex ?? createProceduralCarbonTexture();
  if (!carbonTex) {
    ownedTextures.push(activeCarbonTex);
  }

  // Shared car materials
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: visuals.primaryColor,
    metalness: 0.78,
    roughness: 0.22,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08
  });

  const hoodMat = bodyMat.clone();

  const trimMat = new THREE.MeshStandardMaterial({
    color: visuals.secondaryColor,
    metalness: 0.35,
    roughness: 0.55
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: '#1b1f29',
    map: activeCarbonTex,
    metalness: 0.25,
    roughness: 0.25,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#070a10',
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.45 + visuals.windowTint * 0.45
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: '#11131a',
    roughness: 0.85,
    metalness: 0.1
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#d8e0eb',
    metalness: 0.95,
    roughness: 0.15
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#15171c',
    roughness: 0.85,
    metalness: 0.05
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: visuals.rimColor,
    metalness: 0.88,
    roughness: 0.22
  });

  const darkRimMat = new THREE.MeshStandardMaterial({
    color: '#1b1f27',
    metalness: 0.7,
    roughness: 0.35
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: visuals.caliperColor,
    metalness: 0.5,
    roughness: 0.35
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: new THREE.Color(visuals.headlightColor),
    emissiveIntensity: 2.6,
    roughness: 0.1
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#330006',
    emissive: new THREE.Color('#ff1128'),
    emissiveIntensity: 1.1,
    roughness: 0.15
  });

  const { length, width, height, frontOverhang, rearOverhang, cabinLength, rearDeckHeight, style } = spec.body;
  const halfLen = length * 0.5;
  const frontZ = -halfLen;
  const rearZ = halfLen;
  const frontAxleZ = frontZ + frontOverhang;
  const rearAxleZ = rearZ - rearOverhang;

  // 1. Main Sculpted Body Shell
  const bodyWidth = width - 0.12;
  const bodyShape = createSideProfileShape(spec);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyWidth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
    curveSegments: 12
  });
  bodyGeo.translate(0, 0, -bodyWidth * 0.5);
  bodyGeo.rotateY(-Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  // 2. Sculpted Hood Panel (swappable: body / carbon / matte_black)
  const isMidEngine = style === 'exotic' || style === 'supercar' || style === 'hypercar';
  const hoodZStart = frontZ + 0.18;
  const hoodZEnd = isMidEngine ? frontAxleZ + 0.25 : frontAxleZ + 0.44;
  const hoodLen = Math.max(0.5, hoodZEnd - hoodZStart);
  const hoodH = style === 'muscle' ? 0.81 : style === 'hypercar' || style === 'supercar' ? 0.65 : 0.71;
  const hoodMesh = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 0.74, 0.045, hoodLen),
    hoodMat
  );
  hoodMesh.position.set(0, hoodH - spec.body.noseSlope * 0.08, (hoodZStart + hoodZEnd) * 0.5);
  hoodMesh.rotation.x = spec.body.noseSlope * 0.24;
  hoodMesh.castShadow = true;
  bodyGroup.add(hoodMesh);

  // Hood vents / muscle bulge
  if (style === 'muscle') {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.58), trimMat);
    scoop.position.set(0, hoodMesh.position.y + 0.04, hoodMesh.position.z + 0.08);
    bodyGroup.add(scoop);
  } else {
    for (const side of [-1, 1]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.28), trimMat);
      vent.position.set(side * 0.26, hoodMesh.position.y + 0.022, hoodMesh.position.z - 0.05);
      vent.rotation.x = hoodMesh.rotation.x;
      bodyGroup.add(vent);
    }
  }

  // 3. Dark Tinted Cabin Greenhouse + Interior Seats/Roll-cage
  const cabinWidth = width * 0.78;
  const cabinShape = createCabinGlassShape(spec);
  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: cabinWidth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  cabinGeo.translate(0, 0, -cabinWidth * 0.5);
  cabinGeo.rotateY(-Math.PI / 2);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  bodyGroup.add(cabinMesh);

  // Roof cap
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(cabinWidth * 0.92, 0.045, cabinLength * 0.44),
    bodyMat
  );
  const roofCenterZ = isMidEngine ? frontAxleZ + 0.65 : frontAxleZ + 0.9;
  roofCap.position.set(0, height - 0.01, roofCenterZ);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // Interior bucket seats & roll-cage silhouette
  for (const side of [-1, 1]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.1), interiorMat);
    seatBack.position.set(side * 0.28, height - 0.34, roofCenterZ + 0.1);
    seatBack.rotation.x = 0.18;
    bodyGroup.add(seatBack);

    const cagePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.45, 8), trimMat);
    cagePillar.position.set(side * (cabinWidth * 0.4), height - 0.24, roofCenterZ + 0.28);
    cagePillar.rotation.x = -0.35;
    bodyGroup.add(cagePillar);
  }
  const cageCross = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, cabinWidth * 0.8, 8), trimMat);
  cageCross.rotation.z = Math.PI / 2;
  cageCross.position.set(0, height - 0.14, roofCenterZ + 0.24);
  bodyGroup.add(cageCross);

  // Side mirrors
  for (const side of [-1, 1]) {
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.06), trimMat);
    mirrorArm.position.set(side * (width * 0.47), hoodH + 0.08, roofCenterZ - 0.42);
    bodyGroup.add(mirrorArm);
    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.065, 0.09), bodyMat);
    mirrorHousing.position.set(side * (width * 0.52), hoodH + 0.09, roofCenterZ - 0.4);
    bodyGroup.add(mirrorHousing);
  }

  // 4. Beveled Fender Flares & Inner Wheel Wells
  const flareGeo = new THREE.TorusGeometry(0.41, 0.048, 8, 18, Math.PI);
  flareGeo.rotateY(Math.PI / 2);
  const wellGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.28, 16, 1, false, 0, Math.PI);
  wellGeo.rotateZ(Math.PI / 2);

  for (const axleZ of [frontAxleZ, rearAxleZ]) {
    for (const side of [-1, 1]) {
      const flare = new THREE.Mesh(flareGeo, bodyMat);
      flare.position.set(side * (width * 0.47), WHEEL_RADIUS * 0.94, axleZ);
      bodyGroup.add(flare);

      const well = new THREE.Mesh(wellGeo, interiorMat);
      well.position.set(side * (width * 0.35), WHEEL_RADIUS * 0.94, axleZ);
      bodyGroup.add(well);
    }
  }

  // 5. Recessed Front Grille, Front Splitter, Side Skirts, Rear Diffuser
  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.58, 0.16, 0.06), interiorMat);
  grille.position.set(0, 0.28, frontZ + 0.03);
  bodyGroup.add(grille);

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(width * 0.98, 0.03, 0.26), carbonMat);
  splitter.position.set(0, 0.14, frontZ + 0.06);
  bodyGroup.add(splitter);

  const skirtLen = Math.max(0.8, rearAxleZ - frontAxleZ - 0.78);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, skirtLen), trimMat);
    skirt.position.set(side * (width * 0.48), 0.15, (frontAxleZ + rearAxleZ) * 0.5);
    bodyGroup.add(skirt);
  }

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.14, 0.18), carbonMat);
  diffuser.position.set(0, 0.21, rearZ - 0.05);
  bodyGroup.add(diffuser);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.13, 0.18), trimMat);
    fin.position.set(i * (width * 0.16), 0.2, rearZ - 0.04);
    bodyGroup.add(fin);
  }

  // 6. Metallic Exhaust Tips & Animated Exhaust Flames
  const exhaustGeo = new THREE.CylinderGeometry(0.046, 0.05, 0.14, 14);
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaustOffset = width * 0.26;
  const exhaustY = 0.22;
  const exhaustZ = rearZ + 0.01;

  for (const side of [-1, 1]) {
    const tipOuter = new THREE.Mesh(exhaustGeo, chromeMat);
    tipOuter.position.set(side * exhaustOffset, exhaustY, exhaustZ);
    bodyGroup.add(tipOuter);

    if (style === 'supercar' || style === 'hypercar' || style === 'exotic' || style === 'muscle') {
      const tipInner = new THREE.Mesh(exhaustGeo, chromeMat);
      tipInner.position.set(side * (exhaustOffset - 0.11), exhaustY, exhaustZ);
      bodyGroup.add(tipInner);
    }
  }

  const flameMatLeft = new THREE.MeshBasicMaterial({
    color: visuals.flameColor,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const flameMatRight = flameMatLeft.clone();
  const flameGeo = new THREE.ConeGeometry(0.065, 0.55, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.27);

  const flameLeft = new THREE.Mesh(flameGeo, flameMatLeft);
  flameLeft.position.set(-exhaustOffset, exhaustY, exhaustZ + 0.05);
  flameLeft.visible = false;
  bodyGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameGeo, flameMatRight);
  flameRight.position.set(exhaustOffset, exhaustY, exhaustZ + 0.05);
  flameRight.visible = false;
  bodyGroup.add(flameRight);

  // 7. Swappable Spoilers
  const spoilerVariants = buildSpoilers(spec, bodyMat, carbonMat, trimMat);
  for (const key of Object.keys(spoilerVariants) as SpoilerStyle[]) {
    bodyGroup.add(spoilerVariants[key]);
  }

  // 8. LED Headlights & Taillights
  const headlights: THREE.Mesh[] = [];
  const hlGeo = new THREE.BoxGeometry(0.28, 0.06, 0.08);
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(side * (width * 0.34), 0.44, frontZ + 0.05);
    hl.rotation.y = side * -0.18;
    bodyGroup.add(hl);
    headlights.push(hl);
  }

  const taillights: THREE.Mesh[] = [];
  const tlGeo = new THREE.BoxGeometry(0.32, 0.065, 0.06);
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(tlGeo, taillightMat);
    tl.position.set(side * (width * 0.33), rearDeckHeight - 0.14, rearZ - 0.01);
    bodyGroup.add(tl);
    taillights.push(tl);
  }

  // 9. Underglow Mesh
  const underglowTex = createUnderglowTexture();
  ownedTextures.push(underglowTex);
  const underglowMat = new THREE.MeshBasicMaterial({
    color: visuals.underglowColor,
    map: underglowTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const underglowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.35, length * 1.12),
    underglowMat
  );
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.03;
  root.add(underglowMesh);

  // Player-only lights
  let headlightSpot: THREE.SpotLight | undefined;
  let underglowLight: THREE.PointLight | undefined;
  if (isPlayer) {
    headlightSpot = new THREE.SpotLight(visuals.headlightColor, 3.8, 52, Math.PI / 4.8, 0.45, 1.4);
    headlightSpot.position.set(0, 0.56, frontZ + 0.1);
    headlightSpot.target.position.set(0, 0.0, frontZ - 18);
    bodyGroup.add(headlightSpot);
    bodyGroup.add(headlightSpot.target);

    underglowLight = new THREE.PointLight(visuals.underglowColor, 2.2, 5.5, 1.8);
    underglowLight.position.set(0, 0.22, 0);
    root.add(underglowLight);
  }

  // 10. 4 Wheels: FL, FR, RL, RR
  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const brakeDiscs: THREE.Mesh[] = [];
  const wheelRimVariants: Record<RimStyle, THREE.Group>[] = [];

  const halfTrack = spec.body.trackWidth * 0.5;
  const wheelCoords: [number, number, boolean][] = [
    [-halfTrack, frontAxleZ, true],  // FL
    [halfTrack, frontAxleZ, true],   // FR
    [-halfTrack, rearAxleZ, false],  // RL
    [halfTrack, rearAxleZ, false]    // RR
  ];

  const discMatBase = new THREE.MeshStandardMaterial({
    color: '#8e96a3',
    metalness: 0.85,
    roughness: 0.28,
    emissive: new THREE.Color('#ff4500'),
    emissiveIntensity: 0
  });

  for (let i = 0; i < 4; i++) {
    const [wx, wz, isFront] = wheelCoords[i];
    const tireW = isFront ? FRONT_TIRE_WIDTH : REAR_TIRE_WIDTH;
    const rimR = WHEEL_RADIUS * 0.68;

    const pivot = new THREE.Group();
    pivot.name = `wheelPivot_${i}`;
    pivot.position.set(wx, WHEEL_RADIUS, wz);
    root.add(pivot);
    wheelPivots.push(pivot);

    // Non-spinning brake disc & caliper on pivot
    const discMat = discMatBase.clone();
    const discGeo = new THREE.CylinderGeometry(rimR * 0.82, rimR * 0.82, 0.028, 20);
    discGeo.rotateZ(Math.PI / 2);
    const discMesh = new THREE.Mesh(discGeo, discMat);
    discMesh.position.x = wx < 0 ? 0.04 : -0.04;
    pivot.add(discMesh);
    brakeDiscs.push(discMesh);

    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.09), caliperMat);
    caliper.position.set(wx < 0 ? 0.03 : -0.03, 0.05, isFront ? 0.11 : -0.11);
    pivot.add(caliper);

    // Spinning wheel group
    const wheelGroup = new THREE.Group();
    wheelGroup.name = `wheelMesh_${i}`;
    // Flip left wheels so outer face points outward (-X)
    if (wx < 0) {
      wheelGroup.rotation.y = Math.PI;
    }
    pivot.add(wheelGroup);
    wheelMeshes.push(wheelGroup);

    // Tire
    const tireGeo = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, tireW, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    tireMesh.castShadow = true;
    wheelGroup.add(tireMesh);

    // Inner rim drum
    const drumGeo = new THREE.CylinderGeometry(rimR, rimR, tireW * 0.86, 20);
    drumGeo.rotateZ(Math.PI / 2);
    const drumMesh = new THREE.Mesh(drumGeo, darkRimMat);
    wheelGroup.add(drumMesh);

    // Rim style variants
    const rimVars = buildRimStyleVariants(rimR, tireW, rimMat, darkRimMat);
    for (const styleKey of Object.keys(rimVars) as RimStyle[]) {
      wheelGroup.add(rimVars[styleKey]);
    }
    wheelRimVariants.push(rimVars);
  }

  let currentVisuals: CarVisuals = { ...visuals };
  let currentTuning: CarTuning = { ...tuning };
  let brakeHeat = 0;
  let flameClock = 0;

  function applyVisuals(nextVisuals: CarVisuals, nextTuning: CarTuning): void {
    currentVisuals = nextVisuals;
    currentTuning = nextTuning;

    applyPaintFinish(bodyMat, nextVisuals.primaryColor, nextVisuals.finish);
    trimMat.color.set(nextVisuals.secondaryColor);

    // Hood style
    const hoodChoice: HoodStyle = nextVisuals.hood;
    if (hoodChoice === 'body') {
      hoodMesh.material = bodyMat;
    } else if (hoodChoice === 'carbon') {
      hoodMesh.material = carbonMat;
    } else {
      hoodMat.color.set('#14161c');
      hoodMat.metalness = 0.1;
      hoodMat.roughness = 0.84;
      hoodMat.clearcoat = 0;
      hoodMat.iridescence = 0;
      hoodMat.needsUpdate = true;
      hoodMesh.material = hoodMat;
    }

    // Spoiler style
    for (const key of Object.keys(spoilerVariants) as SpoilerStyle[]) {
      spoilerVariants[key].visible = key === nextVisuals.spoiler;
    }

    // Rim style & colors
    rimMat.color.set(nextVisuals.rimColor);
    caliperMat.color.set(nextVisuals.caliperColor);
    for (const rimSet of wheelRimVariants) {
      for (const key of Object.keys(rimSet) as RimStyle[]) {
        rimSet[key].visible = key === nextVisuals.rimStyle;
      }
    }

    // Window tint
    glassMat.opacity = 0.35 + THREE.MathUtils.clamp(nextVisuals.windowTint, 0, 1) * 0.58;
    glassMat.needsUpdate = true;

    // Headlight & Underglow colors
    headlightMat.emissive.set(nextVisuals.headlightColor);
    if (headlightSpot) {
      headlightSpot.color.set(nextVisuals.headlightColor);
    }

    underglowMesh.visible = nextVisuals.underglowEnabled;
    underglowMat.color.set(nextVisuals.underglowColor);
    if (underglowLight) {
      underglowLight.visible = nextVisuals.underglowEnabled;
      underglowLight.color.set(nextVisuals.underglowColor);
    }

    // Stance: ride height + camber
    bodyGroup.position.y = nextTuning.rideHeightOffset;

    const frontCamberRad = THREE.MathUtils.degToRad(nextTuning.camberFront);
    const rearCamberRad = THREE.MathUtils.degToRad(nextTuning.camberRear);
    // Negative camber tilts top inward toward x = 0
    wheelPivots[0].rotation.z = frontCamberRad;   // FL (x < 0)
    wheelPivots[1].rotation.z = -frontCamberRad;  // FR (x > 0)
    wheelPivots[2].rotation.z = rearCamberRad;    // RL (x < 0)
    wheelPivots[3].rotation.z = -rearCamberRad;   // RR (x > 0)
  }

  function updateFromState(state: VehicleState, dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.yaw;

    bodyGroup.position.y = currentTuning.rideHeightOffset + state.heave;
    bodyGroup.rotation.set(state.pitch, 0, -state.roll);

    for (let i = 0; i < 4; i++) {
      const wState = state.wheels[i];
      const pivot = wheelPivots[i];
      pivot.position.y = WHEEL_RADIUS + wState.compression * 0.11;
      if (i < 2) {
        pivot.rotation.y = wState.steerAngle;
      }
      wheelMeshes[i].rotation.x = -wState.spinAngle;
    }

    // Brake disc thermal glow
    const brakingHeavy = state.brake > 0.2 && state.speedKmh > 25;
    if (brakingHeavy) {
      brakeHeat = Math.min(1, brakeHeat + safeDt * 2.4 * state.brake);
    } else {
      brakeHeat = Math.max(0, brakeHeat - safeDt * 0.9);
    }
    for (let i = 0; i < brakeDiscs.length; i++) {
      const mat = brakeDiscs[i].material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = brakeHeat * 2.4;
    }

    // Taillight braking intensity
    taillightMat.emissiveIntensity = state.brakeLight ? 3.4 : 1.1;

    // Exhaust flames (NOS or backfire)
    const showFlame = state.nitroActive || state.backfireTimer > 0;
    flameLeft.visible = showFlame;
    flameRight.visible = showFlame;
    if (showFlame) {
      flameClock += safeDt * 60;
      const flicker = 0.78 + Math.sin(flameClock * 1.9) * 0.22 + Math.cos(flameClock * 3.1) * 0.12;
      const lenScale = state.nitroActive ? 1.35 * flicker : 0.75 * flicker;
      const radScale = state.nitroActive ? 1.05 : 0.85;
      flameLeft.scale.set(radScale, radScale, lenScale);
      flameRight.scale.set(radScale, radScale, lenScale);

      _tmpColor.set(currentVisuals.flameColor);
      if (state.nitroActive) {
        _tmpColor.lerp(_flameHotColor, 0.35);
      }
      (flameLeft.material as THREE.MeshBasicMaterial).color.copy(_tmpColor);
      (flameRight.material as THREE.MeshBasicMaterial).color.copy(_tmpColor);
    }
  }

  function dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry);
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => materials.add(m));
        } else if (obj.material) {
          materials.add(obj.material);
        }
      }
    });

    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    ownedTextures.forEach((t) => t.dispose());
  }

  applyVisuals(visuals, tuning);

  return {
    root,
    bodyGroup,
    wheelPivots,
    wheelMeshes,
    brakeDiscs,
    headlights,
    taillights,
    underglowMesh,
    underglowLight,
    headlightSpot,
    flameLeft,
    flameRight,
    applyVisuals,
    updateFromState,
    dispose
  };
}
