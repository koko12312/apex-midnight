import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { CarSpec, CarTuning, CarVisuals, VehicleState } from '../types/game';
import { CarRig } from './CarMeshBuilder';

const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const WHEEL_NAME_REGEX = /wheel|tire|rim|fl|fr|rl|rr/i;
const DEFAULT_WHEEL_RADIUS = 0.34;

let sharedDracoLoader: DRACOLoader | null = null;

function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(DRACO_DECODER_PATH);
  }
  return sharedDracoLoader;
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

function createFallbackWheel(
  radius: number,
  width: number,
  rimColor: string,
  caliperColor: string,
  isLeft: boolean,
  isFront: boolean
): { pivot: THREE.Group; wheelMesh: THREE.Group; disc: THREE.Mesh } {
  const pivot = new THREE.Group();

  const discMat = new THREE.MeshStandardMaterial({
    color: '#8e96a3',
    metalness: 0.85,
    roughness: 0.28,
    emissive: new THREE.Color('#ff4500'),
    emissiveIntensity: 0
  });
  const discGeo = new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, 0.028, 18);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.x = isLeft ? 0.04 : -0.04;
  pivot.add(disc);

  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColor,
    metalness: 0.5,
    roughness: 0.35
  });
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.08), caliperMat);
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
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheelMesh.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    metalness: 0.88,
    roughness: 0.22
  });
  const rimR = radius * 0.68;
  const spokeGeo = new THREE.BoxGeometry(0.025, rimR * 0.9, 0.035);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(width * 0.32, Math.cos(a) * rimR * 0.45, Math.sin(a) * rimR * 0.45);
    spoke.rotation.x = a;
    wheelMesh.add(spoke);
  }

  return { pivot, wheelMesh, disc };
}

const _tmpColor = new THREE.Color();
const _flameHot = new THREE.Color('#ffffff');

export async function loadCustomGLBCar(
  urlOrDataUrl: string,
  spec: CarSpec,
  visuals: CarVisuals,
  tuning: CarTuning,
  isPlayer: boolean,
  _carbonTex?: THREE.Texture
): Promise<CarRig> {
  const loader = new GLTFLoader();
  loader.setDRACOLoader(getDracoLoader());

  const gltf = await loader.loadAsync(urlOrDataUrl);
  const model = gltf.scene;

  const root = new THREE.Group();
  root.name = `glb_car_${spec.id}`;

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'bodyGroup';
  root.add(bodyGroup);

  // Compute raw bounding box & normalize scale to spec.body.length
  const rawBox = new THREE.Box3().setFromObject(model);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const maxHoriz = Math.max(rawSize.z, rawSize.x, 0.001);
  // If model is wider along X than Z, rotate 90 deg so longest axis aligns with Z
  if (rawSize.x > rawSize.z * 1.15) {
    model.rotation.y = Math.PI / 2;
    model.updateMatrixWorld(true);
    rawBox.setFromObject(model);
    rawBox.getSize(rawSize);
  }

  const longitudinal = Math.max(rawSize.z, 0.001);
  const scale = spec.body.length / longitudinal;
  model.scale.multiplyScalar(scale);
  model.updateMatrixWorld(true);

  // Center X/Z and place bottom at y = 0
  const scaledBox = new THREE.Box3().setFromObject(model);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  model.position.x -= scaledCenter.x;
  model.position.z -= scaledCenter.z;
  model.position.y -= scaledBox.min.y;
  model.updateMatrixWorld(true);

  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  bodyGroup.add(model);

  // Detect wheel nodes by name regex (top-most matching nodes)
  const detectedWheels: THREE.Object3D[] = [];
  const collectWheels = (node: THREE.Object3D): void => {
    if (node !== model && WHEEL_NAME_REGEX.test(node.name)) {
      detectedWheels.push(node);
      return;
    }
    for (const child of node.children) {
      collectWheels(child);
    }
  };
  collectWheels(model);

  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const brakeDiscs: THREE.Mesh[] = [];
  const wheelBaseY: number[] = [];

  if (detectedWheels.length >= 4) {
    // Compute world-space center of each detected wheel and pick 4 corner wheels
    const entries = detectedWheels.map((node) => {
      const b = new THREE.Box3().setFromObject(node);
      const c = new THREE.Vector3();
      const s = new THREE.Vector3();
      b.getCenter(c);
      b.getSize(s);
      return { node, center: c, radius: Math.max(0.25, s.y * 0.5) };
    });

    // Sort into FL (x<0, z<0), FR (x>=0, z<0), RL (x<0, z>=0), RR (x>=0, z>=0)
    const fronts = [...entries].sort((a, b) => a.center.z - b.center.z).slice(0, 2);
    const rears = [...entries].sort((a, b) => b.center.z - a.center.z).slice(0, 2);
    fronts.sort((a, b) => a.center.x - b.center.x);
    rears.sort((a, b) => a.center.x - b.center.x);
    const ordered = [fronts[0], fronts[1], rears[0], rears[1]];

    for (let i = 0; i < 4; i++) {
      const item = ordered[i];
      const pivot = new THREE.Group();
      pivot.name = `wheelPivot_${i}`;
      pivot.position.copy(item.center);
      root.add(pivot);
      wheelPivots.push(pivot);
      wheelBaseY.push(item.center.y);

      const spinGroup = new THREE.Group();
      spinGroup.name = `wheelMesh_${i}`;
      pivot.add(spinGroup);
      wheelMeshes.push(spinGroup);

      // Re-parent detected wheel node into spinGroup preserving world transform
      spinGroup.attach(item.node);

      // Add a subtle brake disc inside pivot
      const discMat = new THREE.MeshStandardMaterial({
        color: '#8e96a3',
        metalness: 0.85,
        roughness: 0.28,
        emissive: new THREE.Color('#ff4500'),
        emissiveIntensity: 0
      });
      const discGeo = new THREE.CylinderGeometry(item.radius * 0.5, item.radius * 0.5, 0.024, 16);
      discGeo.rotateZ(Math.PI / 2);
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.x = item.center.x < 0 ? 0.03 : -0.03;
      pivot.add(disc);
      brakeDiscs.push(disc);
    }
  } else {
    // Fallback: attach 4 procedural wheels at spec.body axle positions
    const halfLen = spec.body.length * 0.5;
    const frontAxleZ = -halfLen + spec.body.frontOverhang;
    const rearAxleZ = halfLen - spec.body.rearOverhang;
    const halfTrack = spec.body.trackWidth * 0.5;
    const coords: [number, number, boolean][] = [
      [-halfTrack, frontAxleZ, true],
      [halfTrack, frontAxleZ, true],
      [-halfTrack, rearAxleZ, false],
      [halfTrack, rearAxleZ, false]
    ];

    for (let i = 0; i < 4; i++) {
      const [wx, wz, isFront] = coords[i];
      const built = createFallbackWheel(
        DEFAULT_WHEEL_RADIUS,
        isFront ? 0.255 : 0.285,
        visuals.rimColor,
        visuals.caliperColor,
        wx < 0,
        isFront
      );
      built.pivot.position.set(wx, DEFAULT_WHEEL_RADIUS, wz);
      root.add(built.pivot);
      wheelPivots.push(built.pivot);
      wheelMeshes.push(built.wheelMesh);
      brakeDiscs.push(built.disc);
      wheelBaseY.push(DEFAULT_WHEEL_RADIUS);
    }
  }

  // Headlights & Taillights (minimal emissive markers if needed by rig interface)
  const headlights: THREE.Mesh[] = [];
  const taillights: THREE.Mesh[] = [];

  // Underglow
  const underglowTex = createUnderglowTexture();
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
    new THREE.PlaneGeometry(spec.body.width * 1.35, spec.body.length * 1.12),
    underglowMat
  );
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.03;
  root.add(underglowMesh);

  // Exhaust flames
  const rearZ = spec.body.length * 0.5;
  const exhaustOffset = spec.body.width * 0.26;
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
  flameLeft.position.set(-exhaustOffset, 0.22, rearZ + 0.04);
  flameLeft.visible = false;
  bodyGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameGeo, flameMatRight);
  flameRight.position.set(exhaustOffset, 0.22, rearZ + 0.04);
  flameRight.visible = false;
  bodyGroup.add(flameRight);

  let headlightSpot: THREE.SpotLight | undefined;
  let underglowLight: THREE.PointLight | undefined;
  if (isPlayer) {
    headlightSpot = new THREE.SpotLight(visuals.headlightColor, 3.8, 52, Math.PI / 4.8, 0.45, 1.4);
    headlightSpot.position.set(0, 0.56, -spec.body.length * 0.5 + 0.1);
    headlightSpot.target.position.set(0, 0, -spec.body.length * 0.5 - 18);
    bodyGroup.add(headlightSpot);
    bodyGroup.add(headlightSpot.target);

    underglowLight = new THREE.PointLight(visuals.underglowColor, 2.2, 5.5, 1.8);
    underglowLight.position.set(0, 0.22, 0);
    root.add(underglowLight);
  }

  let currentVisuals: CarVisuals = { ...visuals };
  let currentTuning: CarTuning = { ...tuning };
  let brakeHeat = 0;
  let flameClock = 0;

  function applyVisuals(nextVisuals: CarVisuals, nextTuning: CarTuning): void {
    currentVisuals = nextVisuals;
    currentTuning = nextTuning;

    if (headlightSpot) {
      headlightSpot.color.set(nextVisuals.headlightColor);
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
    const safeDt = Math.min(0.05, Math.max(0, dt));

    bodyGroup.position.y = currentTuning.rideHeightOffset + state.heave;
    bodyGroup.rotation.set(state.pitch, 0, -state.roll);

    for (let i = 0; i < 4; i++) {
      const wState = state.wheels[i];
      const pivot = wheelPivots[i];
      pivot.position.y = wheelBaseY[i] + wState.compression * 0.11;
      if (i < 2) {
        pivot.rotation.y = wState.steerAngle;
      }
      wheelMeshes[i].rotation.x = -wState.spinAngle;
    }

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
        _tmpColor.lerp(_flameHot, 0.35);
      }
      (flameLeft.material as THREE.MeshBasicMaterial).color.copy(_tmpColor);
      (flameRight.material as THREE.MeshBasicMaterial).color.copy(_tmpColor);
    }
  }

  function dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>([underglowTex]);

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
    textures.forEach((t) => t.dispose());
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
