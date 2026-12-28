import * as THREE from 'three';
import { CarRig } from './CarMeshBuilder';

export type GarageFocus = 'overview' | 'paint' | 'wheels' | 'aero' | 'engine' | 'lighting';

interface FocusPreset {
  azimuth: number;
  polar: number;
  distance: number;
  target: [number, number, number];
}

const FOCUS_PRESETS: Record<GarageFocus, FocusPreset> = {
  overview: { azimuth: 0.68, polar: 1.24, distance: 5.4, target: [0, 0.55, 0] },
  paint: { azimuth: 0.95, polar: 1.18, distance: 4.5, target: [0, 0.68, -0.2] },
  wheels: { azimuth: 1.48, polar: 1.38, distance: 3.3, target: [0.65, 0.36, -0.6] },
  aero: { azimuth: 2.55, polar: 1.22, distance: 4.1, target: [0, 0.72, 1.45] },
  engine: { azimuth: -0.45, polar: 1.12, distance: 3.8, target: [0, 0.62, -1.25] },
  lighting: { azimuth: 0.28, polar: 1.36, distance: 4.4, target: [0, 0.38, -0.4] }
};

function createWetConcreteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#181c24';
    ctx.fillRect(0, 0, size, size);
    // Subtle brushed concrete & puddle variation
    for (let i = 0; i < 900; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * size;
      const y = (Math.sin(i * 78.233) * 43758.5453 % 1 + 1) % 1 * size;
      const r = 1 + (i % 4);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(x, y, r * 2, r);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class GarageScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly turntableGroup: THREE.Group;
  private readonly neonRingMat: THREE.MeshBasicMaterial;
  private readonly ownedTextures: THREE.Texture[] = [];
  private currentRig: CarRig | null = null;

  // Spherical camera state (current & target for smooth damping)
  private curAzimuth = FOCUS_PRESETS.overview.azimuth;
  private curPolar = FOCUS_PRESETS.overview.polar;
  private curDistance = FOCUS_PRESETS.overview.distance;
  private readonly curTarget = new THREE.Vector3(...FOCUS_PRESETS.overview.target);

  private dstAzimuth = FOCUS_PRESETS.overview.azimuth;
  private dstPolar = FOCUS_PRESETS.overview.polar;
  private dstDistance = FOCUS_PRESETS.overview.distance;
  private readonly dstTarget = new THREE.Vector3(...FOCUS_PRESETS.overview.target);

  private isDragging = false;
  private userIdleTimer = 0;
  private pulseClock = 0;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#06080f');
    this.scene.fog = new THREE.FogExp2('#06080f', 0.042);

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 120);
    this.turntableGroup = new THREE.Group();
    this.scene.add(this.turntableGroup);

    // 1. Reflective Wet Studio Floor
    const floorTex = createWetConcreteTexture();
    this.ownedTextures.push(floorTex);
    const floorMat = new THREE.MeshPhysicalMaterial({
      color: '#10141d',
      map: floorTex,
      roughness: 0.14,
      metalness: 0.28,
      clearcoat: 0.88,
      clearcoatRoughness: 0.09,
      reflectivity: 0.9
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(32, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 2. Turntable Plinth & Neon Rings
    const plinthGeo = new THREE.CylinderGeometry(3.15, 3.28, 0.07, 64);
    const plinthMat = new THREE.MeshPhysicalMaterial({
      color: '#141924',
      roughness: 0.22,
      metalness: 0.45,
      clearcoat: 0.7,
      clearcoatRoughness: 0.15
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = 0.035;
    plinth.receiveShadow = true;
    this.turntableGroup.add(plinth);

    this.neonRingMat = new THREE.MeshBasicMaterial({
      color: '#00e5ff',
      transparent: true,
      opacity: 0.95
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(3.16, 3.24, 64), this.neonRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.072;
    this.turntableGroup.add(outerRing);

    const innerRingMat = new THREE.MeshBasicMaterial({
      color: '#ff2a85',
      transparent: true,
      opacity: 0.42
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.58, 64), innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.072;
    this.turntableGroup.add(innerRing);

    // 3. Moody Concrete Accent Pillars with Cyan/Magenta Neon Strips
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#121620',
      roughness: 0.7,
      metalness: 0.2
    });
    const cyanStripMat = new THREE.MeshBasicMaterial({ color: '#00e5ff' });
    const magentaStripMat = new THREE.MeshBasicMaterial({ color: '#ff2a85' });

    const pillarCount = 8;
    const pillarRadius = 9.5;
    for (let i = 0; i < pillarCount; i++) {
      const angle = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(angle) * pillarRadius;
      const pz = Math.sin(angle) * pillarRadius;

      const pillarGroup = new THREE.Group();
      pillarGroup.position.set(px, 0, pz);
      pillarGroup.lookAt(0, 0, 0);

      const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.5, 0.65), pillarMat);
      col.position.y = 3.25;
      pillarGroup.add(col);

      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 5.2, 0.04),
        i % 2 === 0 ? cyanStripMat : magentaStripMat
      );
      strip.position.set(0, 2.8, 0.34);
      pillarGroup.add(strip);

      this.scene.add(pillarGroup);
    }

    // Overhead studio light gantry ring
    const gantry = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.045, 8, 48),
      new THREE.MeshBasicMaterial({ color: '#bfefff', transparent: true, opacity: 0.55 })
    );
    gantry.rotation.x = Math.PI / 2;
    gantry.position.y = 4.6;
    this.scene.add(gantry);

    // 4. Studio Lighting: Soft Overhead Key + Cyan/Magenta Rim Lights
    const hemi = new THREE.HemisphereLight('#9ec8ff', '#161020', 0.85);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#f4f7ff', 2.4);
    keyLight.position.set(3.5, 7.5, 4.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    this.scene.add(keyLight);

    const cyanRim = new THREE.SpotLight('#00e5ff', 26, 18, Math.PI / 3.5, 0.55, 1.5);
    cyanRim.position.set(-5.2, 2.6, -4.5);
    cyanRim.target.position.set(0, 0.6, 0);
    this.scene.add(cyanRim);
    this.scene.add(cyanRim.target);

    const magentaRim = new THREE.SpotLight('#ff2a85', 24, 18, Math.PI / 3.5, 0.55, 1.5);
    magentaRim.position.set(5.4, 2.4, 4.2);
    magentaRim.target.position.set(0, 0.6, 0);
    this.scene.add(magentaRim);
    this.scene.add(magentaRim.target);

    this.applyCameraFromSpherical();
  }

  setCarRig(rig: CarRig): void {
    if (this.currentRig && this.currentRig !== rig) {
      this.turntableGroup.remove(this.currentRig.root);
    }
    this.currentRig = rig;
    rig.root.position.set(0, 0.07, 0);
    rig.root.rotation.set(0, 0, 0);
    this.turntableGroup.add(rig.root);
  }

  setFocus(focus: GarageFocus): void {
    const preset = FOCUS_PRESETS[focus];
    this.dstAzimuth = preset.azimuth;
    this.dstPolar = preset.polar;
    this.dstDistance = preset.distance;
    this.dstTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    this.userIdleTimer = 0;
  }

  attachPointerControls(domElement: HTMLElement): () => void {
    const activePointers = new Map<number, { x: number; y: number }>();
    let prevPinchDist = 0;

    const getPinchDistance = (): number => {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return 0;
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      return Math.hypot(dx, dy);
    };

    const onPointerDown = (e: PointerEvent): void => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.isDragging = true;
      this.userIdleTimer = 2.5;
      if (activePointers.size === 2) {
        prevPinchDist = getPinchDistance();
      }
      domElement.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent): void => {
      const prev = activePointers.get(e.pointerId);
      if (!prev) return;

      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;
      this.userIdleTimer = 2.5;

      if (activePointers.size === 1) {
        this.dstAzimuth -= dx * 0.0075;
        this.dstPolar = THREE.MathUtils.clamp(this.dstPolar - dy * 0.006, 0.55, 1.48);
      } else if (activePointers.size >= 2) {
        const dist = getPinchDistance();
        if (prevPinchDist > 0 && dist > 0) {
          const delta = prevPinchDist - dist;
          this.dstDistance = THREE.MathUtils.clamp(this.dstDistance + delta * 0.015, 2.4, 8.5);
        }
        prevPinchDist = dist;
      }
    };

    const onPointerUp = (e: PointerEvent): void => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) prevPinchDist = 0;
      if (activePointers.size === 0) this.isDragging = false;
    };

    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      this.dstDistance = THREE.MathUtils.clamp(this.dstDistance + e.deltaY * 0.0035, 2.4, 8.5);
      this.userIdleTimer = 2.0;
    };

    domElement.addEventListener('pointerdown', onPointerDown);
    domElement.addEventListener('pointermove', onPointerMove);
    domElement.addEventListener('pointerup', onPointerUp);
    domElement.addEventListener('pointercancel', onPointerUp);
    domElement.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerup', onPointerUp);
      domElement.removeEventListener('pointercancel', onPointerUp);
      domElement.removeEventListener('wheel', onWheel);
    };
  }

  private applyCameraFromSpherical(): void {
    const sinP = Math.sin(this.curPolar);
    const x = this.curTarget.x + this.curDistance * sinP * Math.sin(this.curAzimuth);
    const y = this.curTarget.y + this.curDistance * Math.cos(this.curPolar);
    const z = this.curTarget.z + this.curDistance * sinP * Math.cos(this.curAzimuth);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.curTarget);
  }

  update(dt: number, allowAutoRotate: boolean): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    if (this.userIdleTimer > 0) {
      this.userIdleTimer = Math.max(0, this.userIdleTimer - safeDt);
    }

    if (allowAutoRotate && !this.isDragging && this.userIdleTimer <= 0) {
      this.dstAzimuth += safeDt * 0.22;
    }

    const damp = 1 - Math.exp(-8.5 * safeDt);
    this.curAzimuth += (this.dstAzimuth - this.curAzimuth) * damp;
    this.curPolar += (this.dstPolar - this.curPolar) * damp;
    this.curDistance += (this.dstDistance - this.curDistance) * damp;
    this.curTarget.lerp(this.dstTarget, damp);

    this.applyCameraFromSpherical();

    // Subtle neon turntable ring pulse
    this.pulseClock += safeDt * 2.4;
    this.neonRingMat.opacity = 0.78 + Math.sin(this.pulseClock) * 0.16;
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();

    this.scene.traverse((obj) => {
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
    this.ownedTextures.forEach((t) => t.dispose());
  }
}
