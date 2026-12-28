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
  overview: { azimuth: 0.72, polar: 1.26, distance: 5.25, target: [0, 0.56, 0] },
  paint: { azimuth: 0.98, polar: 1.19, distance: 4.35, target: [0, 0.66, -0.18] },
  wheels: { azimuth: 1.5, polar: 1.38, distance: 3.15, target: [0.68, 0.36, -0.58] },
  aero: { azimuth: 2.52, polar: 1.24, distance: 4.0, target: [0, 0.68, 1.38] },
  engine: { azimuth: -0.46, polar: 1.14, distance: 3.7, target: [0, 0.6, -1.2] },
  lighting: { azimuth: 0.28, polar: 1.36, distance: 4.25, target: [0, 0.4, -0.42] }
};

function createWetConcreteTextures(): {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 256;

  // Albedo canvas
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');
  if (actx) {
    actx.fillStyle = '#151922';
    actx.fillRect(0, 0, size, size);

    // Subtle concrete aggregate & expansion seam
    for (let i = 0; i < 1200; i++) {
      const x = (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1 * size;
      const y = (((Math.sin(i * 78.233) * 43758.5453) % 1) + 1) % 1 * size;
      const r = 1 + (i % 4);
      actx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.065)';
      actx.fillRect(x, y, r * 2, r);
    }

    // Fine showroom tile joints
    actx.strokeStyle = 'rgba(0,0,0,0.22)';
    actx.lineWidth = 1;
    actx.strokeRect(0.5, 0.5, size - 1, size - 1);
  }

  // Roughness / damp puddle map (darker = glossier wet reflection, lighter = matte concrete)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');
  if (rctx) {
    rctx.fillStyle = '#525252';
    rctx.fillRect(0, 0, size, size);

    // Organic damp reflection patches
    for (let i = 0; i < 18; i++) {
      const cx = (((Math.sin(i * 45.164) * 43758.5453) % 1) + 1) % 1 * size;
      const cy = (((Math.sin(i * 93.719) * 43758.5453) % 1) + 1) % 1 * size;
      const rad = 24 + (i % 5) * 14;
      const grad = rctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
      grad.addColorStop(0, 'rgba(18,18,18,0.85)');
      grad.addColorStop(0.6, 'rgba(38,38,38,0.45)');
      grad.addColorStop(1, 'rgba(82,82,82,0)');
      rctx.fillStyle = grad;
      rctx.beginPath();
      rctx.arc(cx, cy, rad, 0, Math.PI * 2);
      rctx.fill();
    }

    // Subtle micro-grain
    for (let i = 0; i < 700; i++) {
      const x = (((Math.sin(i * 21.731) * 43758.5453) % 1) + 1) % 1 * size;
      const y = (((Math.sin(i * 64.113) * 43758.5453) % 1) + 1) % 1 * size;
      rctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
      rctx.fillRect(x, y, 2, 2);
    }
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(12, 12);
  albedo.colorSpace = THREE.SRGBColorSpace;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(8, 8);

  return { albedo, roughness };
}

const _measureBox = new THREE.Box3();
const _measureSize = new THREE.Vector3();

export class GarageScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly turntableGroup: THREE.Group;
  private readonly neonRingMat: THREE.MeshBasicMaterial;
  private readonly ownedTextures: THREE.Texture[] = [];
  private currentRig: CarRig | null = null;
  private currentFocus: GarageFocus = 'overview';
  private carFrameScale = 1.0;
  private carCenterY = 0.56;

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
    this.scene.background = new THREE.Color('#070a12');
    this.scene.fog = new THREE.FogExp2('#070a12', 0.036);

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 120);
    this.turntableGroup = new THREE.Group();
    this.scene.add(this.turntableGroup);

    // 1. Photorealistic Damp Concrete Showroom Floor
    const floorMaps = createWetConcreteTextures();
    this.ownedTextures.push(floorMaps.albedo, floorMaps.roughness);

    const floorMat = new THREE.MeshPhysicalMaterial({
      color: '#111622',
      map: floorMaps.albedo,
      roughnessMap: floorMaps.roughness,
      roughness: 0.48,
      metalness: 0.2,
      clearcoat: 0.45,
      clearcoatRoughness: 0.24,
      reflectivity: 0.65,
      envMapIntensity: 0.45
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(34, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 2. Turntable Plinth & Neon Rings
    const plinthGeo = new THREE.CylinderGeometry(3.25, 3.4, 0.07, 72);
    const plinthMat = new THREE.MeshPhysicalMaterial({
      color: '#141a26',
      roughnessMap: floorMaps.roughness,
      roughness: 0.34,
      metalness: 0.35,
      clearcoat: 0.45,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.55
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = 0.035;
    plinth.receiveShadow = true;
    this.turntableGroup.add(plinth);

    this.neonRingMat = new THREE.MeshBasicMaterial({
      color: '#00e5ff',
      transparent: true,
      opacity: 0.92
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(3.26, 3.34, 72), this.neonRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.072;
    this.turntableGroup.add(outerRing);

    const innerRingMat = new THREE.MeshBasicMaterial({
      color: '#ff2a85',
      transparent: true,
      opacity: 0.38
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(2.68, 2.71, 72), innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.072;
    this.turntableGroup.add(innerRing);

    // 3. Architectural Showroom Pillars with Cyan/Magenta Accent Strips
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#111622',
      roughness: 0.62,
      metalness: 0.28
    });
    const cyanStripMat = new THREE.MeshBasicMaterial({ color: '#00e5ff' });
    const magentaStripMat = new THREE.MeshBasicMaterial({ color: '#ff2a85' });

    const pillarCount = 8;
    const pillarRadius = 9.8;
    for (let i = 0; i < pillarCount; i++) {
      const angle = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(angle) * pillarRadius;
      const pz = Math.sin(angle) * pillarRadius;

      const pillarGroup = new THREE.Group();
      pillarGroup.position.set(px, 0, pz);
      pillarGroup.lookAt(0, 0, 0);

      const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.8, 0.65), pillarMat);
      col.position.y = 3.4;
      pillarGroup.add(col);

      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 5.4, 0.04),
        i % 2 === 0 ? cyanStripMat : magentaStripMat
      );
      strip.position.set(0, 2.9, 0.34);
      pillarGroup.add(strip);

      this.scene.add(pillarGroup);
    }

    // Overhead studio softbox ring & light bars
    const gantry = new THREE.Mesh(
      new THREE.TorusGeometry(4.4, 0.045, 8, 56),
      new THREE.MeshBasicMaterial({ color: '#d8f4ff', transparent: true, opacity: 0.65 })
    );
    gantry.rotation.x = Math.PI / 2;
    gantry.position.y = 4.6;
    this.scene.add(gantry);

    const softboxMat = new THREE.MeshBasicMaterial({
      color: '#eef6ff',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide
    });
    const softboxBarL = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 4.6), softboxMat);
    softboxBarL.rotation.x = Math.PI / 2;
    softboxBarL.position.set(-1.7, 4.45, 0);
    this.scene.add(softboxBarL);

    const softboxBarR = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 4.6), softboxMat);
    softboxBarR.rotation.x = Math.PI / 2;
    softboxBarR.position.set(1.7, 4.45, 0);
    this.scene.add(softboxBarR);

    // 4. Photorealistic Studio Lighting (balanced to complement golden_bay_1k.hdr IBL)
    const hemi = new THREE.HemisphereLight('#c4dcff', '#161224', 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff7ec', 2.25);
    keyLight.position.set(3.8, 7.8, 4.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4.2;
    keyLight.shadow.camera.right = 4.2;
    keyLight.shadow.camera.top = 4.2;
    keyLight.shadow.camera.bottom = -4.2;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#9cc6ff', 0.9);
    fillLight.position.set(-4.5, 4.2, -3.8);
    this.scene.add(fillLight);

    const cyanRim = new THREE.SpotLight('#00e5ff', 22, 18, Math.PI / 3.4, 0.6, 1.5);
    cyanRim.position.set(-5.4, 2.5, -4.6);
    cyanRim.target.position.set(0, 0.55, 0);
    this.scene.add(cyanRim);
    this.scene.add(cyanRim.target);

    const magentaRim = new THREE.SpotLight('#ff2a85', 20, 18, Math.PI / 3.4, 0.6, 1.5);
    magentaRim.position.set(5.4, 2.3, 4.4);
    magentaRim.target.position.set(0, 0.55, 0);
    this.scene.add(magentaRim);
    this.scene.add(magentaRim.target);

    this.applyCameraFromSpherical();
  }

  setEnvironment(envMap: THREE.Texture | null): void {
    this.scene.environment = envMap;
  }

  setCarRig(rig: CarRig): void {
    if (this.currentRig && this.currentRig !== rig) {
      this.turntableGroup.remove(this.currentRig.root);
    }
    this.currentRig = rig;
    rig.root.position.set(0, 0.07, 0);
    rig.root.rotation.set(0, 0, 0);
    this.turntableGroup.add(rig.root);

    // Calibrate camera framing to car dimensions (3.95m Miata -> 4.92m Centenario)
    rig.root.updateMatrixWorld(true);
    _measureBox.setFromObject(rig.root);
    if (!_measureBox.isEmpty()) {
      _measureBox.getSize(_measureSize);
      const carLen = Math.max(3.6, _measureSize.z);
      this.carFrameScale = THREE.MathUtils.clamp(carLen / 4.45, 0.88, 1.16);
      this.carCenterY = THREE.MathUtils.clamp(_measureSize.y * 0.44 + 0.07, 0.46, 0.68);
    } else {
      this.carFrameScale = 1.0;
      this.carCenterY = 0.56;
    }

    this.applyFocusPreset(this.currentFocus, false);
  }

  private applyFocusPreset(focus: GarageFocus, resetIdle: boolean): void {
    const preset = FOCUS_PRESETS[focus];
    this.dstAzimuth = preset.azimuth;
    this.dstPolar = preset.polar;
    this.dstDistance = preset.distance * this.carFrameScale;
    const targetY =
      focus === 'overview'
        ? this.carCenterY
        : preset.target[1] * (this.carCenterY / 0.56);
    this.dstTarget.set(
      preset.target[0] * this.carFrameScale,
      targetY,
      preset.target[2] * this.carFrameScale
    );
    if (resetIdle) {
      this.userIdleTimer = 0;
    }
  }

  setFocus(focus: GarageFocus): void {
    this.currentFocus = focus;
    this.applyFocusPreset(focus, true);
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
          this.dstDistance = THREE.MathUtils.clamp(this.dstDistance + delta * 0.015, 2.3, 8.8);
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
      this.dstDistance = THREE.MathUtils.clamp(this.dstDistance + e.deltaY * 0.0035, 2.3, 8.8);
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
      this.dstAzimuth += safeDt * 0.2;
    }

    const damp = 1 - Math.exp(-8.5 * safeDt);
    this.curAzimuth += (this.dstAzimuth - this.curAzimuth) * damp;
    this.curPolar += (this.dstPolar - this.curPolar) * damp;
    this.curDistance += (this.dstDistance - this.curDistance) * damp;
    this.curTarget.lerp(this.dstTarget, damp);

    this.applyCameraFromSpherical();

    // Subtle neon turntable ring pulse
    this.pulseClock += safeDt * 2.4;
    this.neonRingMat.opacity = 0.76 + Math.sin(this.pulseClock) * 0.16;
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
