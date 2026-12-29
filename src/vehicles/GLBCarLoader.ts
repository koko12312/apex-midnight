import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  CarSpec,
  CarTuning,
  CarVisuals,
  PaintFinish,
  VehicleState
} from '../types/game';
import { CarRig } from './CarMeshBuilder';

const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const WHEEL_NAME_REGEX =
  /(?:wheel|tire|tyre)(?:[_\-\s]?(?:fl|fr|rl|rr|bl|br|l|r))?|(?:^|[_\-\s])rims?(?:$|[_\-\s0-9])/i;
const WHEEL_EXCLUDE_REGEX =
  /steering|steer|wheelhouse|arch|well|fender|caliper|brake|hubcap_logo|trim|mirror|grille|glass|door|bumper|body|seat|interior|floor|frame|light|lamp/i;
const PAINT_NAME_REGEX = /paint|body|carpaint|chassis|exterior|coat|shell|red|blue|color/i;
const PAINT_EXCLUDE_REGEX =
  /glass|window|windshield|windscreen|tire|tyre|rubber|interior|seat|dash|chrome|mirror|light|lamp|lens|brake|caliper|grille|grill|exhaust|plate|logo|badge|emblem|carbon|rim|wheel|trim|plastic|underbody|floor|soft_top|watanabe|rotor|lug|hub/i;
const GLASS_NAME_REGEX = /glass|window|windshield|windscreen|tint/i;
const TAILLIGHT_REGEX = /tail|brake|rear.*light|lights_brakes|lights_position_back/i;
const ROTOR_CALIPER_REGEX = /rotor|disc|caliper/i;
const POPUP_NAME_REGEX =
  /headlight\(simple\)|headlight_l|headlight_r|popup|pop_up|headlight_lid/i;
const STRAY_MESH_REGEX =
  /glows|beam|light_cone|volumetric|light_ray|flare|shadow_plane|ground_shadow|backdrop/i;
const DEFAULT_WHEEL_RADIUS = 0.34;

let sharedDracoLoader: DRACOLoader | null = null;
const gltfSceneCache = new Map<string, Promise<THREE.Group>>();

function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(DRACO_DECODER_PATH);
  }
  return sharedDracoLoader;
}

function loadCachedGLTFScene(urlOrDataUrl: string): Promise<THREE.Group> {
  const existing = gltfSceneCache.get(urlOrDataUrl);
  if (existing) {
    return existing;
  }

  const loader = new GLTFLoader();
  loader.setDRACOLoader(getDracoLoader());

  const promise = loader
    .loadAsync(urlOrDataUrl)
    .then((gltf) => gltf.scene)
    .catch((err) => {
      gltfSceneCache.delete(urlOrDataUrl);
      throw err;
    });

  gltfSceneCache.set(urlOrDataUrl, promise);
  return promise;
}

function cloneSceneWithUniqueMaterials(template: THREE.Group): {
  model: THREE.Group;
  clonedMaterials: Set<THREE.Material>;
} {
  const model = template.clone(true);
  const clonedMaterials = new Set<THREE.Material>();
  const matMap = new Map<THREE.Material, THREE.Material>();

  const cloneMat = (mat: THREE.Material): THREE.Material => {
    const existing = matMap.get(mat);
    if (existing) return existing;
    const cloned = mat.clone();
    matMap.set(mat, cloned);
    clonedMaterials.add(cloned);
    return cloned;
  };

  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => cloneMat(m));
      } else if (obj.material) {
        obj.material = cloneMat(obj.material);
      }
    }
  });

  return { model, clonedMaterials };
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

function createContactShadowTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.08, w * 0.5, h * 0.5, w * 0.5);
    grad.addColorStop(0, 'rgba(0,0,0,0.92)');
    grad.addColorStop(0.42, 'rgba(0,0,0,0.78)');
    grad.addColorStop(0.72, 'rgba(0,0,0,0.34)');
    grad.addColorStop(0.9, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTaillightPoolTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    // Soft twin-lobe + center wet-road red reflection pool behind rear bumper
    const mainGrad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.34,
      w * 0.04,
      w * 0.5,
      h * 0.48,
      w * 0.5
    );
    mainGrad.addColorStop(0, 'rgba(255,30,45,0.95)');
    mainGrad.addColorStop(0.35, 'rgba(235,16,32,0.58)');
    mainGrad.addColorStop(0.72, 'rgba(180,8,20,0.18)');
    mainGrad.addColorStop(1, 'rgba(120,0,10,0)');
    ctx.fillStyle = mainGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle twin hotspot lobes aligned with left/right rear lamps
    const leftGrad = ctx.createRadialGradient(w * 0.3, h * 0.25, 2, w * 0.3, h * 0.32, w * 0.24);
    leftGrad.addColorStop(0, 'rgba(255,80,80,0.55)');
    leftGrad.addColorStop(1, 'rgba(255,20,30,0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, w, h);

    const rightGrad = ctx.createRadialGradient(w * 0.7, h * 0.25, 2, w * 0.7, h * 0.32, w * 0.24);
    rightGrad.addColorStop(0, 'rgba(255,80,80,0.55)');
    rightGrad.addColorStop(1, 'rgba(255,20,30,0)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFallbackWheel(
  radius: number,
  width: number,
  rimColor: string,
  caliperColor: string,
  isLeft: boolean,
  isFront: boolean,
  ownedGeometries: Set<THREE.BufferGeometry>,
  ownedMaterials: Set<THREE.Material>
): { pivot: THREE.Group; wheelMesh: THREE.Group; disc: THREE.Mesh } {
  const pivot = new THREE.Group();

  const discMat = new THREE.MeshStandardMaterial({
    color: '#8e96a3',
    metalness: 0.85,
    roughness: 0.28,
    emissive: new THREE.Color('#ff4500'),
    emissiveIntensity: 0
  });
  ownedMaterials.add(discMat);

  const discGeo = new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, 0.028, 18);
  discGeo.rotateZ(Math.PI / 2);
  ownedGeometries.add(discGeo);

  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.x = isLeft ? 0.04 : -0.04;
  pivot.add(disc);

  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColor,
    metalness: 0.5,
    roughness: 0.35
  });
  ownedMaterials.add(caliperMat);

  const caliperGeo = new THREE.BoxGeometry(0.06, 0.13, 0.08);
  ownedGeometries.add(caliperGeo);
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(isLeft ? 0.03 : -0.03, 0.04, isFront ? 0.1 : -0.1);
  pivot.add(caliper);

  const wheelMesh = new THREE.Group();
  if (isLeft) wheelMesh.rotation.y = Math.PI;
  pivot.add(wheelMesh);

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#15171c',
    roughness: 0.85,
    metalness: 0.05
  });
  ownedMaterials.add(tireMat);

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  ownedGeometries.add(tireGeo);

  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheelMesh.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    metalness: 0.88,
    roughness: 0.22
  });
  ownedMaterials.add(rimMat);

  const rimR = radius * 0.68;
  const spokeGeo = new THREE.BoxGeometry(0.025, rimR * 0.9, 0.035);
  ownedGeometries.add(spokeGeo);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(width * 0.32, Math.cos(a) * rimR * 0.45, Math.sin(a) * rimR * 0.45);
    spoke.rotation.x = a;
    wheelMesh.add(spoke);
  }

  return { pivot, wheelMesh, disc };
}

function applyPaintFinish(
  mat: THREE.MeshPhysicalMaterial,
  hexColor: string,
  finish: PaintFinish
): void {
  mat.color.set(hexColor);
  mat.iridescence = 0;
  mat.iridescenceIOR = 1.3;
  mat.sheen = 0;

  switch (finish) {
    case 'gloss':
      mat.metalness = 0.18;
      mat.roughness = 0.14;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.05;
      mat.envMapIntensity = 1.45;
      break;
    case 'metallic':
      mat.metalness = 0.68;
      mat.roughness = 0.2;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.07;
      mat.envMapIntensity = 1.55;
      break;
    case 'pearlescent':
      mat.metalness = 0.56;
      mat.roughness = 0.18;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.05;
      mat.iridescence = 0.85;
      mat.iridescenceIOR = 1.45;
      mat.envMapIntensity = 1.6;
      break;
    case 'satin':
      mat.metalness = 0.42;
      mat.roughness = 0.38;
      mat.clearcoat = 0.25;
      mat.clearcoatRoughness = 0.35;
      mat.envMapIntensity = 1.1;
      break;
    case 'matte':
      mat.metalness = 0.08;
      mat.roughness = 0.72;
      mat.clearcoat = 0.0;
      mat.clearcoatRoughness = 0.6;
      mat.envMapIntensity = 0.65;
      break;
    case 'chrome':
      mat.metalness = 1.0;
      mat.roughness = 0.05;
      mat.clearcoat = 0.8;
      mat.clearcoatRoughness = 0.04;
      mat.envMapIntensity = 2.0;
      break;
  }
  mat.needsUpdate = true;
}

function isLikelyBlackOrChrome(mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial): boolean {
  const c = mat.color;
  const luminance = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (luminance < 0.045) return true;
  if (mat.metalness > 0.9 && mat.roughness < 0.15 && luminance > 0.55) return true;
  return false;
}

function upgradeToPhysicalPaint(
  source: THREE.Material,
  ownedMaterials: Set<THREE.Material>
): THREE.MeshPhysicalMaterial {
  const std = source as THREE.MeshStandardMaterial;
  const phys = new THREE.MeshPhysicalMaterial({
    name: source.name,
    color: std.color ? std.color.clone() : new THREE.Color('#ffffff'),
    normalMap: std.normalMap ?? null,
    aoMap: std.aoMap ?? null,
    aoMapIntensity: std.aoMapIntensity ?? 1,
    bumpMap: std.bumpMap ?? null,
    bumpScale: std.bumpScale ?? 1,
    side: source.side,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0
  });
  ownedMaterials.add(phys);
  return phys;
}

function computeMeshApproxArea(mesh: THREE.Mesh): number {
  const geo = mesh.geometry;
  if (!geo.boundingBox) {
    geo.computeBoundingBox();
  }
  if (!geo.boundingBox) return 0;
  const size = _tmpSize;
  geo.boundingBox.getSize(size);
  const s = mesh.getWorldScale(_tmpScale);
  const w = Math.abs(size.x * s.x);
  const h = Math.abs(size.y * s.y);
  const d = Math.abs(size.z * s.z);
  return 2 * (w * h + w * d + h * d);
}

const _tmpColor = new THREE.Color();
const _tmpCoreColor = new THREE.Color();
const _flameHot = new THREE.Color('#ffffff');
const _backfireOuterA = new THREE.Color('#ff4d06');
const _backfireOuterB = new THREE.Color('#ffaa1c');
const _backfireCore = new THREE.Color('#fff5d6');
const _nosPlasmaOuterA = new THREE.Color('#6a28ff');
const _nosPlasmaOuterB = new THREE.Color('#1eb8ff');
const _tmpSize = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();

export async function loadCustomGLBCar(
  urlOrDataUrl: string,
  spec: CarSpec,
  visuals: CarVisuals,
  tuning: CarTuning,
  isPlayer: boolean,
  _carbonTex?: THREE.Texture
): Promise<CarRig> {
  const templateScene = await loadCachedGLTFScene(urlOrDataUrl);
  const { model, clonedMaterials } = cloneSceneWithUniqueMaterials(templateScene);

  const ownedGeometries = new Set<THREE.BufferGeometry>();
  const ownedMaterials = new Set<THREE.Material>(clonedMaterials);
  const ownedTextures = new Set<THREE.Texture>();

  const root = new THREE.Group();
  root.name = `glb_car_${spec.id}`;

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'bodyGroup';
  root.add(bodyGroup);

  // 0. Strip stray light-cone/beam/glow helper meshes & embedded lights before calibration
  model.traverse((obj) => {
    if (obj instanceof THREE.Light) {
      obj.visible = false;
      return;
    }
    if (obj instanceof THREE.Mesh) {
      const matNames = (Array.isArray(obj.material) ? obj.material : [obj.material])
        .map((m) => m?.name || '')
        .join(' ');
      if (STRAY_MESH_REGEX.test(obj.name) || STRAY_MESH_REGEX.test(matNames)) {
        obj.visible = false;
      }
    }
  });

  // 1. Orientation & Scaling Calibration
  model.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(model);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  if (rawSize.x > rawSize.z * 1.15) {
    model.rotation.y += Math.PI / 2;
  }
  if (spec.rigOverride?.rotationYOffset) {
    model.rotation.y += spec.rigOverride.rotationYOffset;
  }

  model.updateMatrixWorld(true);
  rawBox.setFromObject(model);
  rawBox.getSize(rawSize);

  const longitudinal = Math.max(rawSize.z, 0.001);
  const scale = spec.body.length / longitudinal;
  model.scale.multiplyScalar(scale);
  model.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(model);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  const groundOffset = spec.rigOverride?.groundOffset ?? 0;

  model.position.x -= scaledCenter.x;
  model.position.z -= scaledCenter.z;
  model.position.y -= scaledBox.min.y - groundOffset;
  model.updateMatrixWorld(true);

  // Final calibrated bounding box for anchors
  const finalBox = new THREE.Box3().setFromObject(model);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);

  // 2. Smart Paint, Glass, Native Taillight & Pop-Up Headlight Detection
  const paintMaterials: THREE.MeshPhysicalMaterial[] = [];
  const glassMaterials: THREE.MeshPhysicalMaterial[] = [];
  const nativeTaillightMaterials: (THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial)[] = [];
  const nativeTaillightSet = new Set<THREE.Material>();
  const popupNodes: { node: THREE.Object3D; closedRotX: number }[] = [];

  const paintReplacementMap = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
  const glassReplacementMap = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
  const areaByMaterial = new Map<THREE.Material, number>();
  const meshesByMaterial = new Map<THREE.Material, THREE.Mesh[]>();

  model.traverse((obj) => {
    if (obj !== model && POPUP_NAME_REGEX.test(obj.name)) {
      popupNodes.push({ node: obj, closedRotX: obj.rotation.x });
    }

    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const approxArea = computeMeshApproxArea(obj);

    for (let mIdx = 0; mIdx < mats.length; mIdx++) {
      const mat = mats[mIdx];
      if (!mat) continue;

      const name = `${mat.name || ''} ${obj.name || ''}`;

      // Native emissive taillight material binding
      if (
        TAILLIGHT_REGEX.test(name) &&
        !ROTOR_CALIPER_REGEX.test(name) &&
        (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial)
      ) {
        if (!nativeTaillightSet.has(mat)) {
          nativeTaillightSet.add(mat);
          const emissiveSum = mat.emissive.r + mat.emissive.g + mat.emissive.b;
          if (emissiveSum < 0.08) {
            mat.emissive.set('#ff1224');
          }
          mat.emissiveIntensity = 1.1;
          mat.needsUpdate = true;
          nativeTaillightMaterials.push(mat);
        }
        continue;
      }

      const isGlass =
        GLASS_NAME_REGEX.test(name) ||
        (mat.transparent && mat.opacity < 0.85 && !PAINT_NAME_REGEX.test(mat.name || ''));

      if (isGlass) {
        let glassMat = glassReplacementMap.get(mat);
        if (!glassMat) {
          const std = mat as THREE.MeshStandardMaterial;
          glassMat = new THREE.MeshPhysicalMaterial({
            name: mat.name || 'car_glass',
            color: new THREE.Color('#0c131d'),
            metalness: 0.1,
            roughness: 0.06,
            clearcoat: 1.0,
            clearcoatRoughness: 0.04,
            transparent: true,
            opacity: THREE.MathUtils.clamp(visuals.windowTint, 0.25, 0.92),
            envMapIntensity: 1.8,
            side: std.side
          });
          glassReplacementMap.set(mat, glassMat);
          ownedMaterials.add(glassMat);
          glassMaterials.push(glassMat);
        }
        if (Array.isArray(obj.material)) {
          obj.material[mIdx] = glassMat;
        } else {
          obj.material = glassMat;
        }
        continue;
      }

      const isExplicitPaint =
        PAINT_NAME_REGEX.test(mat.name || '') && !PAINT_EXCLUDE_REGEX.test(mat.name || '');

      if (isExplicitPaint) {
        let phys = paintReplacementMap.get(mat);
        if (!phys) {
          phys = upgradeToPhysicalPaint(mat, ownedMaterials);
          paintReplacementMap.set(mat, phys);
          paintMaterials.push(phys);
        }
        if (Array.isArray(obj.material)) {
          obj.material[mIdx] = phys;
        } else {
          obj.material = phys;
        }
      } else if (
        !PAINT_EXCLUDE_REGEX.test(name) &&
        !mat.transparent &&
        mat instanceof THREE.MeshStandardMaterial &&
        !isLikelyBlackOrChrome(mat)
      ) {
        areaByMaterial.set(mat, (areaByMaterial.get(mat) ?? 0) + approxArea);
        const list = meshesByMaterial.get(mat);
        if (list) {
          list.push(obj);
        } else {
          meshesByMaterial.set(mat, [obj]);
        }
      }
    }
  });

  // Fallback: if no paint material matched by name, pick largest-area opaque body candidate
  if (paintMaterials.length === 0 && areaByMaterial.size > 0) {
    let bestMat: THREE.Material | null = null;
    let bestArea = -1;
    areaByMaterial.forEach((area, mat) => {
      if (area > bestArea) {
        bestArea = area;
        bestMat = mat;
      }
    });
    if (bestMat) {
      const targetMat: THREE.Material = bestMat;
      const phys = upgradeToPhysicalPaint(targetMat, ownedMaterials);
      paintMaterials.push(phys);
      const targetMeshes = meshesByMaterial.get(targetMat) ?? [];
      for (const mesh of targetMeshes) {
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => (m === targetMat ? phys : m));
        } else if (mesh.material === targetMat) {
          mesh.material = phys;
        }
      }
    }
  }

  bodyGroup.add(model);

  // 3. Wheel Detection & Quadrant Pivoting
  const detectedWheels: THREE.Object3D[] = [];
  const collectWheels = (node: THREE.Object3D): void => {
    if (
      node !== model &&
      WHEEL_NAME_REGEX.test(node.name) &&
      !WHEEL_EXCLUDE_REGEX.test(node.name)
    ) {
      const box = new THREE.Box3().setFromObject(node);
      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        box.getSize(size);
        // Reject oversized parent containers accidentally named with wheel keywords
        if (size.z < spec.body.length * 0.42 && size.y < spec.body.height * 0.85) {
          detectedWheels.push(node);
          return;
        }
      }
    }
    for (const child of node.children) {
      collectWheels(child);
    }
  };
  collectWheels(model);

  // Classify detected wheels into 4 quadrants: 0=FL (x<0,z<0), 1=FR (x>=0,z<0), 2=RL (x<0,z>=0), 3=RR (x>=0,z>=0)
  const quadrantBuckets: [
    THREE.Object3D[],
    THREE.Object3D[],
    THREE.Object3D[],
    THREE.Object3D[]
  ] = [[], [], [], []];

  for (const node of detectedWheels) {
    const b = new THREE.Box3().setFromObject(node);
    const c = new THREE.Vector3();
    b.getCenter(c);
    const isRight = c.x >= 0;
    const isRear = c.z >= 0;
    const qIdx = (isRear ? 2 : 0) + (isRight ? 1 : 0);
    quadrantBuckets[qIdx].push(node);
  }

  const hasAllFourQuadrants = quadrantBuckets.every((bucket) => bucket.length > 0);

  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const brakeDiscs: THREE.Mesh[] = [];
  const wheelBaseY: number[] = [];

  if (hasAllFourQuadrants) {
    for (let i = 0; i < 4; i++) {
      const nodes = quadrantBuckets[i];
      const combinedBox = new THREE.Box3();
      for (const n of nodes) {
        combinedBox.expandByObject(n);
      }
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      combinedBox.getCenter(center);
      combinedBox.getSize(size);

      const overridePos = spec.rigOverride?.wheelPos?.[i];
      const pivotPos = overridePos
        ? new THREE.Vector3(overridePos[0], overridePos[1], overridePos[2])
        : center;
      const radius =
        spec.rigOverride?.wheelRadius?.[i] ??
        Math.max(0.24, Math.min(0.45, size.y * 0.5 || spec.wheelRadiusM));

      const pivot = new THREE.Group();
      pivot.name = `wheelPivot_${i}`;
      pivot.position.copy(pivotPos);
      root.add(pivot);
      wheelPivots.push(pivot);
      wheelBaseY.push(pivotPos.y);

      const spinGroup = new THREE.Group();
      spinGroup.name = `wheelMesh_${i}`;
      pivot.add(spinGroup);
      wheelMeshes.push(spinGroup);

      // CRITICAL: update world matrices before attach() so wheel mesh local origin centers at (0,0,0) inside spinGroup!
      root.updateMatrixWorld(true);
      let hasNativeRotorOrCaliper = false;
      for (const n of nodes) {
        n.traverse((child) => {
          if (hasNativeRotorOrCaliper) return;
          if (ROTOR_CALIPER_REGEX.test(child.name || '')) {
            hasNativeRotorOrCaliper = true;
            return;
          }
          if (child instanceof THREE.Mesh) {
            const childMats = Array.isArray(child.material)
              ? child.material
              : [child.material];
            for (let cm = 0; cm < childMats.length; cm++) {
              if (ROTOR_CALIPER_REGEX.test(childMats[cm]?.name || '')) {
                hasNativeRotorOrCaliper = true;
                return;
              }
            }
          }
        });
        spinGroup.attach(n);
      }

      // Only add procedural brake disc when wheel nodes lack native rotor/caliper geometry
      if (!hasNativeRotorOrCaliper) {
        const discMat = new THREE.MeshStandardMaterial({
          color: '#8e96a3',
          metalness: 0.85,
          roughness: 0.28,
          emissive: new THREE.Color('#ff4500'),
          emissiveIntensity: 0
        });
        ownedMaterials.add(discMat);

        const discGeo = new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, 0.024, 16);
        discGeo.rotateZ(Math.PI / 2);
        ownedGeometries.add(discGeo);

        const disc = new THREE.Mesh(discGeo, discMat);
        disc.position.x = pivotPos.x < 0 ? 0.03 : -0.03;
        pivot.add(disc);
        brakeDiscs.push(disc);
      }
    }
  } else {
    // Fallback: attach 4 procedural wheels at rigOverride.wheelPos or spec.body axle coords
    const halfLen = spec.body.length * 0.5;
    const frontAxleZ = -halfLen + spec.body.frontOverhang;
    const rearAxleZ = halfLen - spec.body.rearOverhang;
    const halfTrack = spec.body.trackWidth * 0.5;
    const defaultRadius = spec.wheelRadiusM || DEFAULT_WHEEL_RADIUS;

    const fallbackCoords: [number, number, number, number, boolean][] = [
      [
        spec.rigOverride?.wheelPos?.[0]?.[0] ?? -halfTrack,
        spec.rigOverride?.wheelPos?.[0]?.[1] ?? (spec.rigOverride?.wheelRadius?.[0] ?? defaultRadius),
        spec.rigOverride?.wheelPos?.[0]?.[2] ?? frontAxleZ,
        spec.rigOverride?.wheelRadius?.[0] ?? defaultRadius,
        true
      ],
      [
        spec.rigOverride?.wheelPos?.[1]?.[0] ?? halfTrack,
        spec.rigOverride?.wheelPos?.[1]?.[1] ?? (spec.rigOverride?.wheelRadius?.[1] ?? defaultRadius),
        spec.rigOverride?.wheelPos?.[1]?.[2] ?? frontAxleZ,
        spec.rigOverride?.wheelRadius?.[1] ?? defaultRadius,
        true
      ],
      [
        spec.rigOverride?.wheelPos?.[2]?.[0] ?? -halfTrack,
        spec.rigOverride?.wheelPos?.[2]?.[1] ?? (spec.rigOverride?.wheelRadius?.[2] ?? defaultRadius),
        spec.rigOverride?.wheelPos?.[2]?.[2] ?? rearAxleZ,
        spec.rigOverride?.wheelRadius?.[2] ?? defaultRadius,
        false
      ],
      [
        spec.rigOverride?.wheelPos?.[3]?.[0] ?? halfTrack,
        spec.rigOverride?.wheelPos?.[3]?.[1] ?? (spec.rigOverride?.wheelRadius?.[3] ?? defaultRadius),
        spec.rigOverride?.wheelPos?.[3]?.[2] ?? rearAxleZ,
        spec.rigOverride?.wheelRadius?.[3] ?? defaultRadius,
        false
      ]
    ];

    for (let i = 0; i < 4; i++) {
      const [wx, wy, wz, rad, isFront] = fallbackCoords[i];
      const built = createFallbackWheel(
        rad,
        isFront ? 0.255 : 0.285,
        visuals.rimColor,
        visuals.caliperColor,
        wx < 0,
        isFront,
        ownedGeometries,
        ownedMaterials
      );
      built.pivot.position.set(wx, wy, wz);
      root.add(built.pivot);
      wheelPivots.push(built.pivot);
      wheelMeshes.push(built.wheelMesh);
      brakeDiscs.push(built.disc);
      wheelBaseY.push(wy);
    }
  }

  // 4. Headlights & Brake-Reactive Taillight Glow Accents (fallback only if no native taillights)
  const headlights: THREE.Mesh[] = [];
  const taillights: THREE.Mesh[] = [];

  const frontLampZ = spec.rigOverride?.lampZ?.[0] ?? finalBox.min.z - 0.01;
  const rearLampZ = spec.rigOverride?.lampZ?.[1] ?? finalBox.max.z + 0.01;
  const tailY = Math.max(0.42, finalSize.y * 0.56);
  const tailX = finalSize.x * 0.27;

  let fallbackTaillightMat: THREE.MeshStandardMaterial | null = null;
  if (nativeTaillightMaterials.length === 0) {
    fallbackTaillightMat = new THREE.MeshStandardMaterial({
      color: '#3a0408',
      emissive: new THREE.Color('#ff1022'),
      emissiveIntensity: 0.75,
      roughness: 0.15,
      metalness: 0.2,
      transparent: true,
      opacity: 0.88
    });
    ownedMaterials.add(fallbackTaillightMat);

    const tailGlowGeo = new THREE.BoxGeometry(finalSize.x * 0.15, 0.042, 0.022);
    ownedGeometries.add(tailGlowGeo);

    const tailLeft = new THREE.Mesh(tailGlowGeo, fallbackTaillightMat);
    tailLeft.position.set(-tailX, tailY, rearLampZ);
    bodyGroup.add(tailLeft);
    taillights.push(tailLeft);

    const tailRight = new THREE.Mesh(tailGlowGeo, fallbackTaillightMat);
    tailRight.position.set(tailX, tailY, rearLampZ);
    bodyGroup.add(tailRight);
    taillights.push(tailRight);
  }

  // 4b. Grounded Contact AO Shadow Plane underneath car
  const contactShadowTex = createContactShadowTexture();
  ownedTextures.add(contactShadowTex);

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false
  });
  ownedMaterials.add(contactShadowMat);

  const contactShadowGeo = new THREE.PlaneGeometry(finalSize.x * 1.18, finalSize.z * 1.12);
  ownedGeometries.add(contactShadowGeo);

  const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.set(0, 0.016, 0);
  contactShadowMesh.renderOrder = 2;
  root.add(contactShadowMesh);

  // 4c. Wet-Road Red Taillight Reflection Pool behind rear bumper
  const taillightPoolTex = createTaillightPoolTexture();
  ownedTextures.add(taillightPoolTex);

  const taillightPoolMat = new THREE.MeshBasicMaterial({
    map: taillightPoolTex,
    color: '#ff1a2c',
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  ownedMaterials.add(taillightPoolMat);

  const taillightPoolGeo = new THREE.PlaneGeometry(finalSize.x * 1.45, 3.2);
  ownedGeometries.add(taillightPoolGeo);

  const taillightPoolMesh = new THREE.Mesh(taillightPoolGeo, taillightPoolMat);
  taillightPoolMesh.rotation.x = -Math.PI / 2;
  taillightPoolMesh.position.set(0, 0.028, finalBox.max.z + 1.35);
  taillightPoolMesh.renderOrder = 3;
  root.add(taillightPoolMesh);

  // 5. Underglow
  const underglowTex = createUnderglowTexture();
  ownedTextures.add(underglowTex);

  const underglowMat = new THREE.MeshBasicMaterial({
    color: visuals.underglowColor,
    map: underglowTex,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  ownedMaterials.add(underglowMat);

  const underglowGeo = new THREE.PlaneGeometry(spec.body.width * 1.32, spec.body.length * 1.1);
  ownedGeometries.add(underglowGeo);

  const underglowMesh = new THREE.Mesh(underglowGeo, underglowMat);
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.025;
  underglowMesh.renderOrder = 3;
  root.add(underglowMesh);

  // 6. Dual-Layer NFS Heat Exhaust NOS / Backfire Flame Cones
  const rearZ = finalBox.max.z;
  const exhaustOffset = spec.body.width * 0.24;
  const leftAnchor = spec.rigOverride?.nitroAnchor?.[0] ?? [-exhaustOffset, 0.2, rearZ + 0.03];
  const rightAnchor = spec.rigOverride?.nitroAnchor?.[1] ?? [exhaustOffset, 0.2, rearZ + 0.03];

  const flameMatLeft = new THREE.MeshBasicMaterial({
    color: visuals.flameColor,
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const flameMatRight = flameMatLeft.clone();
  const flameCoreMatLeft = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const flameCoreMatRight = flameCoreMatLeft.clone();
  ownedMaterials.add(flameMatLeft);
  ownedMaterials.add(flameMatRight);
  ownedMaterials.add(flameCoreMatLeft);
  ownedMaterials.add(flameCoreMatRight);

  const flameOuterGeo = new THREE.ConeGeometry(0.088, 0.72, 12);
  flameOuterGeo.rotateX(Math.PI / 2);
  flameOuterGeo.translate(0, 0, 0.35);
  ownedGeometries.add(flameOuterGeo);

  const flameCoreGeo = new THREE.ConeGeometry(0.044, 0.44, 10);
  flameCoreGeo.rotateX(Math.PI / 2);
  flameCoreGeo.translate(0, 0, 0.21);
  ownedGeometries.add(flameCoreGeo);

  const flameLeft = new THREE.Mesh(flameOuterGeo, flameMatLeft);
  flameLeft.position.set(leftAnchor[0], leftAnchor[1], leftAnchor[2]);
  flameLeft.visible = false;
  const flameCoreLeft = new THREE.Mesh(flameCoreGeo, flameCoreMatLeft);
  flameLeft.add(flameCoreLeft);
  bodyGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameOuterGeo, flameMatRight);
  flameRight.position.set(rightAnchor[0], rightAnchor[1], rightAnchor[2]);
  flameRight.visible = false;
  const flameCoreRight = new THREE.Mesh(flameCoreGeo, flameCoreMatRight);
  flameRight.add(flameCoreRight);
  bodyGroup.add(flameRight);

  // 7. Player Headlight SpotLight & Underglow PointLight
  let headlightSpot: THREE.SpotLight | undefined;
  let underglowLight: THREE.PointLight | undefined;
  if (isPlayer) {
    headlightSpot = new THREE.SpotLight(
      visuals.headlightColor,
      2.6,
      54,
      Math.PI / 4.8,
      0.65,
      1.45
    );
    headlightSpot.position.set(0, Math.max(0.52, finalSize.y * 0.45), frontLampZ - 0.15);
    headlightSpot.target.position.set(0, 0, frontLampZ - 22);
    bodyGroup.add(headlightSpot);
    bodyGroup.add(headlightSpot.target);

    underglowLight = new THREE.PointLight(visuals.underglowColor, 2.0, 5.2, 1.8);
    underglowLight.position.set(0, 0.2, 0);
    root.add(underglowLight);
  }

  let currentVisuals: CarVisuals = { ...visuals };
  let currentTuning: CarTuning = { ...tuning };
  let brakeHeat = 0;
  let flameClock = 0;
  let popupProgress = visuals.popupsOpen ? 1 : 0;
  let hasUpdatedDriving = false;

  const applyPopupRotation = (progress: number): void => {
    // Blender-rigged popup_L / popup_R are modeled OPEN at rotation 0 around rear hood hinge.
    // Rotating by -(1 - progress) * 0.65 rad around X folds the painted top lids flush into the hood!
    const closedFoldRad = -0.65 * (1 - progress);
    for (let i = 0; i < popupNodes.length; i++) {
      const node = popupNodes[i].node;
      if (/^popup_[lr]$/i.test(node.name)) {
        node.rotation.x = popupNodes[i].closedRotX + closedFoldRad;
      } else if (/headlight\(simple\)/i.test(node.name)) {
        node.visible = progress > 0.12;
      } else {
        node.rotation.x = popupNodes[i].closedRotX - 0.62 * progress;
      }
    }
  };

  function applyVisuals(nextVisuals: CarVisuals, nextTuning: CarTuning): void {
    currentVisuals = nextVisuals;
    currentTuning = nextTuning;

    for (let i = 0; i < paintMaterials.length; i++) {
      applyPaintFinish(paintMaterials[i], nextVisuals.primaryColor, nextVisuals.finish);
    }

    const tintOpacity = THREE.MathUtils.clamp(nextVisuals.windowTint, 0.25, 0.92);
    for (let i = 0; i < glassMaterials.length; i++) {
      glassMaterials[i].opacity = tintOpacity;
    }

    // Immediate update in garage (before driving loop ticks)
    if (!hasUpdatedDriving) {
      popupProgress = nextVisuals.popupsOpen ? 1 : 0;
      applyPopupRotation(popupProgress);
    }

    if (headlightSpot) {
      headlightSpot.color.set(nextVisuals.headlightColor);
      headlightSpot.visible = spec.hasPopupHeadlights ? Boolean(nextVisuals.popupsOpen) : true;
    }

    underglowMesh.visible = nextVisuals.underglowEnabled;
    underglowMat.color.set(nextVisuals.underglowColor);
    if (underglowLight) {
      underglowLight.visible = nextVisuals.underglowEnabled;
      underglowLight.color.set(nextVisuals.underglowColor);
    }

    bodyGroup.position.y = nextTuning.rideHeightOffset;

    const frontCamberRad = THREE.MathUtils.degToRad(nextTuning.camberFront);
    const rearCamberRad = THREE.MathUtils.degToRad(nextTuning.camberRear);
    wheelPivots[0].rotation.z = frontCamberRad;
    wheelPivots[1].rotation.z = -frontCamberRad;
    wheelPivots[2].rotation.z = rearCamberRad;
    wheelPivots[3].rotation.z = -rearCamberRad;
  }

  function updateFromState(state: VehicleState, dt: number): void {
    hasUpdatedDriving = true;
    const safeDt = Math.min(0.05, Math.max(0, dt));

    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.yaw;

    bodyGroup.position.y = currentTuning.rideHeightOffset + state.heave;
    bodyGroup.rotation.set(state.pitch, 0, -state.roll);

    // Smooth pop-up headlight actuation
    if (popupNodes.length > 0) {
      const targetPopup = currentVisuals.popupsOpen ? 1 : 0;
      if (Math.abs(targetPopup - popupProgress) > 0.001) {
        const step = Math.min(1, safeDt * 6.5);
        popupProgress += (targetPopup - popupProgress) * step;
        applyPopupRotation(popupProgress);
      }
    }

    // Suspension compression, clamped front steering (±0.46 rad) & wheel spin
    for (let i = 0; i < 4; i++) {
      const wState = state.wheels[i];
      const pivot = wheelPivots[i];
      pivot.position.y = wheelBaseY[i] + wState.compression * 0.11;
      if (i < 2) {
        pivot.rotation.y = THREE.MathUtils.clamp(wState.steerAngle, -0.46, 0.46);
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

    // Brake-reactive taillight emissive intensity (native or fallback) + wet-road reflection pool
    if (nativeTaillightMaterials.length > 0) {
      const targetEmissive = state.brakeLight ? 4.8 : 1.1;
      for (let i = 0; i < nativeTaillightMaterials.length; i++) {
        nativeTaillightMaterials[i].emissiveIntensity = targetEmissive;
      }
    } else if (fallbackTaillightMat) {
      fallbackTaillightMat.emissiveIntensity = state.brakeLight ? 4.2 : 0.75;
    }
    const targetPoolOpacity = state.brakeLight ? 0.26 : 0.10;
    taillightPoolMat.opacity +=
      (targetPoolOpacity - taillightPoolMat.opacity) * Math.min(1, safeDt * 24);

    // Multi-layered NFS Heat NOS & backfire exhaust flames
    const showFlame = state.nitroActive || state.backfireTimer > 0;
    flameLeft.visible = showFlame;
    flameRight.visible = showFlame;
    if (showFlame) {
      flameClock += safeDt * 72;
      const flickerL =
        0.74 +
        Math.sin(flameClock * 2.1) * 0.24 +
        Math.cos(flameClock * 4.7) * 0.14;
      const flickerR =
        0.74 +
        Math.sin(flameClock * 2.35 + 1.4) * 0.24 +
        Math.cos(flameClock * 5.1 + 0.9) * 0.14;

      const radJitterL = 0.88 + Math.sin(flameClock * 3.9 + 0.4) * 0.18;
      const radJitterR = 0.88 + Math.cos(flameClock * 4.2 + 1.9) * 0.18;

      const isNos = state.nitroActive;
      const baseLen = isNos ? 1.55 : 0.92;
      const baseRad = isNos ? 1.12 : 0.92;

      flameLeft.scale.set(baseRad * radJitterL, baseRad * radJitterL, baseLen * flickerL);
      flameRight.scale.set(baseRad * radJitterR, baseRad * radJitterR, baseLen * flickerR);

      const coreLenL = 0.82 + Math.sin(flameClock * 6.3) * 0.22;
      const coreLenR = 0.82 + Math.cos(flameClock * 6.7 + 1.1) * 0.22;
      flameCoreLeft.scale.set(0.95, 0.95, coreLenL);
      flameCoreRight.scale.set(0.95, 0.95, coreLenR);

      const colorMix = 0.5 + 0.5 * Math.sin(flameClock * 3.3);
      if (isNos) {
        // Purple-blue NOS plasma outer cone + blinding white-hot inner core
        _tmpColor.copy(_nosPlasmaOuterA).lerp(_nosPlasmaOuterB, colorMix);
        _tmpCoreColor.copy(_flameHot);
        flameMatLeft.opacity = 0.88;
        flameMatRight.opacity = 0.88;
        flameCoreMatLeft.opacity = 0.98;
        flameCoreMatRight.opacity = 0.98;
      } else {
        // Fiery orange-gold shift backfire pop + hot white-yellow core
        _tmpColor.copy(_backfireOuterA).lerp(_backfireOuterB, colorMix);
        _tmpCoreColor.copy(_backfireCore);
        const popAlpha = Math.min(1, 0.55 + state.backfireTimer * 3.5);
        flameMatLeft.opacity = 0.82 * popAlpha;
        flameMatRight.opacity = 0.82 * popAlpha;
        flameCoreMatLeft.opacity = 0.94 * popAlpha;
        flameCoreMatRight.opacity = 0.94 * popAlpha;
      }
      flameMatLeft.color.copy(_tmpColor);
      flameMatRight.color.copy(_tmpColor);
      flameCoreMatLeft.color.copy(_tmpCoreColor);
      flameCoreMatRight.color.copy(_tmpCoreColor);
    }
  }

  function dispose(): void {
    // Only dispose instance-owned geometries/materials/textures; keep cached GLB geometries intact
    ownedGeometries.forEach((g) => g.dispose());
    ownedMaterials.forEach((m) => m.dispose());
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
