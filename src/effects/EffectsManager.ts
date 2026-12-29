import * as THREE from 'three';
import { QualityLevel, VehicleState } from '../types/game';

export interface EffectSprites {
  smokeSprite: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
}

const MAX_SKID_QUADS = 900;
const SKID_HALF_WIDTH = 0.14;
const MAX_SMOKE = 220;
const MAX_SPARKS = 180;
const MAX_RAIN = 420;
const RAIN_CYLINDER_RADIUS = 16.5;
const RAIN_MIN_RADIUS = 2.2;
const RAIN_HEIGHT = 18.0;
const RAIN_STREAK_LEN = 0.85;
const RAIN_VX = 3.8;
const RAIN_VY = -28.0;
const RAIN_VZ = 1.4;
const RAIN_SPEED = Math.hypot(RAIN_VX, RAIN_VY, RAIN_VZ);
const RAIN_TAIL_DX = (-RAIN_VX / RAIN_SPEED) * RAIN_STREAK_LEN;
const RAIN_TAIL_DY = (-RAIN_VY / RAIN_SPEED) * RAIN_STREAK_LEN;
const RAIN_TAIL_DZ = (-RAIN_VZ / RAIN_SPEED) * RAIN_STREAK_LEN;
const MAX_TRACKED_VEHICLES = 12;
const TAIL_RIBBON_COUNT = 2;
const TAIL_RIBBON_POINTS = 28;
const TAIL_RIBBON_HALF_WIDTH = 0.040;
const TAIL_RIBBON_MAX_AGE = 0.16;

interface WheelTrail {
  active: boolean;
  x: number;
  y: number;
  z: number;
}

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseSize: number;
  alpha: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  r: number;
  g: number;
  b: number;
}

interface TailRibbonState {
  xs: Float32Array;
  ys: Float32Array;
  zs: Float32Array;
  ages: Float32Array;
  intensities: Float32Array;
  head: number;
  count: number;
  sampleAccum: number;
}

export class EffectsManager {
  private readonly scene: THREE.Scene;

  // Skidmark ring buffer
  private readonly skidGeo: THREE.BufferGeometry;
  private readonly skidMat: THREE.MeshBasicMaterial;
  private readonly skidMesh: THREE.Mesh;
  private readonly skidPos: Float32Array;
  private readonly skidCol: Float32Array;
  private skidHead = 0;
  private skidCount = 0;
  private readonly wheelTrails: WheelTrail[] = [];

  // Smoke pool (Points + ShaderMaterial)
  private readonly smokePool: SmokeParticle[] = [];
  private readonly smokePos: Float32Array;
  private readonly smokeSize: Float32Array;
  private readonly smokeAlpha: Float32Array;
  private readonly smokeGeo: THREE.BufferGeometry;
  private readonly smokeMat: THREE.ShaderMaterial;
  private readonly smokePoints: THREE.Points;
  private smokeCursor = 0;

  // Spark pool (velocity-stretched InstancedMesh)
  private readonly sparkPool: SparkParticle[] = [];
  private readonly sparkGeo: THREE.PlaneGeometry;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private readonly sparkMesh: THREE.InstancedMesh;
  private sparkCursor = 0;

  // Razor-thin angled night rain streaks (LineSegments)
  private readonly rainHeads: Float32Array;
  private readonly rainPos: Float32Array;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainLines: THREE.LineSegments;
  private rainInitialized = false;

  // NFS Heat glowing red taillight light-trail ribbons (2 pre-allocated ring buffers)
  private readonly tailRibbons: [TailRibbonState, TailRibbonState];
  private readonly tailPos: Float32Array;
  private readonly tailCol: Float32Array;
  private readonly tailGeo: THREE.BufferGeometry;
  private readonly tailTex: THREE.CanvasTexture;
  private readonly tailMat: THREE.MeshBasicMaterial;
  private readonly tailMesh: THREE.Mesh;

  // Reusable scratch objects to prevent GC stutter
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpTan = new THREE.Vector3();
  private readonly tmpToCam = new THREE.Vector3();
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpAxisZ = new THREE.Vector3(0, 0, 1);

  constructor(scene: THREE.Scene, textures: EffectSprites) {
    this.scene = scene;

    // 1. Skidmark ring buffer setup
    this.skidPos = new Float32Array(MAX_SKID_QUADS * 4 * 3);
    this.skidCol = new Float32Array(MAX_SKID_QUADS * 4 * 4);
    const skidIndices = new Uint16Array(MAX_SKID_QUADS * 6);
    for (let i = 0; i < MAX_SKID_QUADS; i++) {
      const v = i * 4;
      const idx = i * 6;
      skidIndices[idx] = v;
      skidIndices[idx + 1] = v + 1;
      skidIndices[idx + 2] = v + 2;
      skidIndices[idx + 3] = v + 1;
      skidIndices[idx + 4] = v + 3;
      skidIndices[idx + 5] = v + 2;
    }

    this.skidGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.skidPos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(this.skidCol, 4);
    colAttr.setUsage(THREE.DynamicDrawUsage);

    this.skidGeo.setAttribute('position', posAttr);
    this.skidGeo.setAttribute('color', colAttr);
    this.skidGeo.setIndex(new THREE.BufferAttribute(skidIndices, 1));
    this.skidGeo.setDrawRange(0, 0);

    this.skidMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide
    });
    this.skidMesh = new THREE.Mesh(this.skidGeo, this.skidMat);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.renderOrder = 2;
    this.scene.add(this.skidMesh);

    for (let i = 0; i < MAX_TRACKED_VEHICLES * 4; i++) {
      this.wheelTrails.push({ active: false, x: 0, y: 0, z: 0 });
    }

    // 2. Smoke pool setup
    this.smokePos = new Float32Array(MAX_SMOKE * 3);
    this.smokeSize = new Float32Array(MAX_SMOKE);
    this.smokeAlpha = new Float32Array(MAX_SMOKE);
    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool.push({
        active: false,
        x: 0,
        y: -500,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        baseSize: 1,
        alpha: 0
      });
    }

    this.smokeGeo = new THREE.BufferGeometry();
    const sPosAttr = new THREE.BufferAttribute(this.smokePos, 3);
    sPosAttr.setUsage(THREE.DynamicDrawUsage);
    const sSizeAttr = new THREE.BufferAttribute(this.smokeSize, 1);
    sSizeAttr.setUsage(THREE.DynamicDrawUsage);
    const sAlphaAttr = new THREE.BufferAttribute(this.smokeAlpha, 1);
    sAlphaAttr.setUsage(THREE.DynamicDrawUsage);

    this.smokeGeo.setAttribute('position', sPosAttr);
    this.smokeGeo.setAttribute('aSize', sSizeAttr);
    this.smokeGeo.setAttribute('aAlpha', sAlphaAttr);

    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: textures.smokeSprite },
        uColor: { value: new THREE.Color('#6a7891') }
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (280.0 / max(1.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(uColor, tex.a * vAlpha);
        }
      `
    });
    this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.renderOrder = 5;
    this.scene.add(this.smokePoints);

    // 3. Spark pool setup (velocity-stretched quads with per-instance color)
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPool.push({
        active: false,
        x: 0,
        y: -500,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.35,
        r: 1.0,
        g: 0.81,
        b: 0.44
      });
    }
    this.sparkGeo = new THREE.PlaneGeometry(0.14, 0.72);
    this.sparkMat = new THREE.MeshBasicMaterial({
      map: textures.sparkSprite,
      color: '#ffffff',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    // Pre-allocate instanceColor buffer once in constructor for zero-GC updates
    this.tmpColor.setRGB(1, 0.81, 0.44);
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkMesh.setColorAt(i, this.tmpColor);
    }
    if (this.sparkMesh.instanceColor) {
      this.sparkMesh.instanceColor.needsUpdate = true;
    }
    this.sparkMesh.count = 0;
    this.sparkMesh.renderOrder = 6;
    this.scene.add(this.sparkMesh);

    // 4. Razor-thin angled night rain streaks (LineSegments in tight camera cylinder)
    this.rainHeads = new Float32Array(MAX_RAIN * 3);
    this.rainPos = new Float32Array(MAX_RAIN * 2 * 3);
    for (let i = 0; i < MAX_RAIN; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius =
        RAIN_MIN_RADIUS + Math.sqrt(Math.random()) * (RAIN_CYLINDER_RADIUS - RAIN_MIN_RADIUS);
      const rx = Math.cos(angle) * radius;
      const ry = Math.random() * RAIN_HEIGHT;
      const rz = Math.sin(angle) * radius;
      this.rainHeads[i * 3] = rx;
      this.rainHeads[i * 3 + 1] = ry;
      this.rainHeads[i * 3 + 2] = rz;

      const pOff = i * 6;
      this.rainPos[pOff] = rx;
      this.rainPos[pOff + 1] = ry;
      this.rainPos[pOff + 2] = rz;
      this.rainPos[pOff + 3] = rx + RAIN_TAIL_DX;
      this.rainPos[pOff + 4] = ry + RAIN_TAIL_DY;
      this.rainPos[pOff + 5] = rz + RAIN_TAIL_DZ;
    }
    this.rainGeo = new THREE.BufferGeometry();
    const rPosAttr = new THREE.BufferAttribute(this.rainPos, 3);
    rPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.rainGeo.setAttribute('position', rPosAttr);

    this.rainMat = new THREE.LineBasicMaterial({
      color: '#a8c8d8',
      transparent: true,
      opacity: 0.16,
      depthWrite: false
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.renderOrder = 7;
    this.scene.add(this.rainLines);

    // 5. NFS Heat high-speed glowing red taillight light-trail ribbons (2 ring buffers)
    const createRibbonState = (): TailRibbonState => ({
      xs: new Float32Array(TAIL_RIBBON_POINTS),
      ys: new Float32Array(TAIL_RIBBON_POINTS),
      zs: new Float32Array(TAIL_RIBBON_POINTS),
      ages: new Float32Array(TAIL_RIBBON_POINTS),
      intensities: new Float32Array(TAIL_RIBBON_POINTS),
      head: 0,
      count: 0,
      sampleAccum: 0
    });
    this.tailRibbons = [createRibbonState(), createRibbonState()];

    const vertsPerRibbon = TAIL_RIBBON_POINTS * 2;
    const totalTailVerts = TAIL_RIBBON_COUNT * vertsPerRibbon;
    const segsPerRibbon = TAIL_RIBBON_POINTS - 1;
    this.tailPos = new Float32Array(totalTailVerts * 3);
    this.tailCol = new Float32Array(totalTailVerts * 4);
    const tailUvs = new Float32Array(totalTailVerts * 2);

    const tailIndices = new Uint16Array(TAIL_RIBBON_COUNT * segsPerRibbon * 6);
    let idxPtr = 0;
    for (let r = 0; r < TAIL_RIBBON_COUNT; r++) {
      const vBase = r * vertsPerRibbon;
      for (let s = 0; s < TAIL_RIBBON_POINTS; s++) {
        const u = s / segsPerRibbon;
        const uvOff = (vBase + s * 2) * 2;
        tailUvs[uvOff] = u;
        tailUvs[uvOff + 1] = 0;
        tailUvs[uvOff + 2] = u;
        tailUvs[uvOff + 3] = 1;
      }
      for (let s = 0; s < segsPerRibbon; s++) {
        const a = vBase + s * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        tailIndices[idxPtr++] = a;
        tailIndices[idxPtr++] = b;
        tailIndices[idxPtr++] = c;
        tailIndices[idxPtr++] = b;
        tailIndices[idxPtr++] = d;
        tailIndices[idxPtr++] = c;
      }
    }

    // Soft Gaussian cross-section alpha texture (bright crimson core at v=0.5, smooth zero edge at v=0/1)
    const ribbonCanvas = document.createElement('canvas');
    ribbonCanvas.width = 64;
    ribbonCanvas.height = 64;
    const rCtx = ribbonCanvas.getContext('2d')!;
    const rGrad = rCtx.createLinearGradient(0, 0, 0, 64);
    rGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    rGrad.addColorStop(0.22, 'rgba(255, 255, 255, 0.25)');
    rGrad.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)');
    rGrad.addColorStop(0.78, 'rgba(255, 255, 255, 0.25)');
    rGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(0, 0, 64, 64);
    this.tailTex = new THREE.CanvasTexture(ribbonCanvas);
    this.tailTex.colorSpace = THREE.SRGBColorSpace;
    this.tailTex.needsUpdate = true;

    this.tailGeo = new THREE.BufferGeometry();
    const tPosAttr = new THREE.BufferAttribute(this.tailPos, 3);
    tPosAttr.setUsage(THREE.DynamicDrawUsage);
    const tColAttr = new THREE.BufferAttribute(this.tailCol, 4);
    tColAttr.setUsage(THREE.DynamicDrawUsage);
    this.tailGeo.setAttribute('position', tPosAttr);
    this.tailGeo.setAttribute('color', tColAttr);
    this.tailGeo.setAttribute('uv', new THREE.BufferAttribute(tailUvs, 2));
    this.tailGeo.setIndex(new THREE.BufferAttribute(tailIndices, 1));

    this.tailMat = new THREE.MeshBasicMaterial({
      map: this.tailTex,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.tailMesh = new THREE.Mesh(this.tailGeo, this.tailMat);
    this.tailMesh.frustumCulled = false;
    this.tailMesh.renderOrder = 6;
    this.scene.add(this.tailMesh);
  }

  update(
    dt: number,
    playerState: VehicleState,
    aiStates: VehicleState[],
    cameraPos: THREE.Vector3,
    quality: QualityLevel
  ): void {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));

    // Process player + AI vehicles
    this.processVehicle(0, playerState, quality, true);
    const maxAi = Math.min(aiStates.length, MAX_TRACKED_VEHICLES - 1);
    for (let i = 0; i < maxAi; i++) {
      this.processVehicle(i + 1, aiStates[i], quality, false);
    }

    this.updateTaillightRibbons(clampedDt, playerState, cameraPos);
    this.updateSmoke(clampedDt);
    this.updateSparks(clampedDt);
    this.updateRain(clampedDt, cameraPos, quality);
  }

  private processVehicle(
    vehicleIdx: number,
    state: VehicleState,
    quality: QualityLevel,
    isPlayer: boolean
  ): void {
    const baseTrailIdx = vehicleIdx * 4;

    for (let w = 0; w < 4; w++) {
      const wheel = state.wheels[w];
      const trail = this.wheelTrails[baseTrailIdx + w];
      const wp = wheel.worldPos;

      if (wheel.onGround && wheel.skidIntensity > 0.25) {
        if (trail.active) {
          const dx = wp.x - trail.x;
          const dy = wp.y - trail.y;
          const dz = wp.z - trail.z;
          const distSq = dx * dx + dy * dy + dz * dz;

          if (distSq > 0.04 && distSq < 12.0) {
            this.pushSkidQuad(
              trail.x,
              trail.y + 0.03,
              trail.z,
              wp.x,
              wp.y + 0.03,
              wp.z,
              wheel.skidIntensity
            );
            trail.x = wp.x;
            trail.y = wp.y;
            trail.z = wp.z;
          } else if (distSq >= 12.0) {
            trail.x = wp.x;
            trail.y = wp.y;
            trail.z = wp.z;
          }
        } else {
          trail.active = true;
          trail.x = wp.x;
          trail.y = wp.y;
          trail.z = wp.z;
        }

        // Emit tire smoke puff
        const smokeProb =
          quality === 'low' ? (isPlayer ? 0.22 : 0.06) : isPlayer ? 0.65 : 0.25;
        if (wheel.skidIntensity > 0.32 && Math.random() < smokeProb) {
          this.spawnSmoke(
            wp.x,
            wp.y + 0.14,
            wp.z,
            state.vx * 0.18 + (Math.random() - 0.5) * 1.4,
            0.7 + Math.random() * 1.1,
            state.vz * 0.18 + (Math.random() - 0.5) * 1.4,
            wheel.skidIntensity
          );
        }
      } else {
        trail.active = false;
      }
    }

    // Wall-scrape sparks (warm metallic gold)
    if (state.wallScrapeIntensity > 0.1 && state.wallScrapePoint) {
      const sp = state.wallScrapePoint;
      const count = quality === 'low' ? 1 : isPlayer ? 3 : 2;
      for (let i = 0; i < count; i++) {
        if (Math.random() < state.wallScrapeIntensity) {
          this.spawnSpark(
            sp.x,
            sp.y + 0.25,
            sp.z,
            -state.vx * 0.35 + (Math.random() - 0.5) * 9,
            1.8 + Math.random() * 4.5,
            -state.vz * 0.35 + (Math.random() - 0.5) * 9,
            1.0,
            0.81,
            0.44
          );
        }
      }
    }

    // Fiery orange/purple exhaust backfire & nitro ember sparks from rear exhaust tips
    if (state.backfireTimer > 0 || state.nitroActive) {
      const spawnChance = quality === 'low' ? (isPlayer ? 0.45 : 0.12) : isPlayer ? 0.92 : 0.35;
      if (Math.random() < spawnChance) {
        const wRL = state.wheels[2].worldPos;
        const wRR = state.wheels[3].worldPos;
        const rearAxleX = (wRL.x + wRR.x) * 0.5;
        const rearAxleZ = (wRL.z + wRR.z) * 0.5;
        const trackW = Math.hypot(wRR.x - wRL.x, wRR.z - wRL.z) || 1.5;

        const sinY = Math.sin(state.yaw);
        const cosY = Math.cos(state.yaw);
        const fwdX = -sinY;
        const fwdZ = -cosY;
        const rightX = cosY;
        const rightZ = -sinY;

        const exhaustBack = 0.86;
        const exhaustHalfX = trackW * 0.27;
        const exhaustY = state.y + 0.24 + state.heave;
        const perPipe = state.backfireTimer > 0 && isPlayer && quality !== 'low' ? 2 : 1;

        for (let side = -1; side <= 1; side += 2) {
          const ex = rearAxleX - fwdX * exhaustBack + rightX * (exhaustHalfX * side);
          const ez = rearAxleZ - fwdZ * exhaustBack + rightZ * (exhaustHalfX * side);

          for (let k = 0; k < perPipe; k++) {
            const jetSpeed = (state.nitroActive ? 11.5 : 8.5) + Math.random() * 6.5;
            const spreadR = (Math.random() - 0.5) * 2.6;
            const vx = state.vx * 0.68 - fwdX * jetSpeed + rightX * spreadR;
            const vy = 0.6 + Math.random() * 2.1;
            const vz = state.vz * 0.68 - fwdZ * jetSpeed + rightZ * spreadR;

            if (state.nitroActive && Math.random() < 0.72) {
              // Purple-violet / electric plasma NOS ember spark
              const purpleShift = Math.random();
              this.spawnSpark(
                ex,
                exhaustY,
                ez,
                vx,
                vy,
                vz,
                0.55 + purpleShift * 0.35,
                0.28 + (1 - purpleShift) * 0.38,
                1.0
              );
            } else {
              // Fiery orange-gold shift backfire ember spark
              this.spawnSpark(
                ex,
                exhaustY,
                ez,
                vx,
                vy,
                vz,
                1.0,
                0.38 + Math.random() * 0.34,
                0.08 + Math.random() * 0.1
              );
            }
          }
        }
      }
    }
  }

  private updateTaillightRibbons(
    dt: number,
    state: VehicleState,
    cameraPos: THREE.Vector3
  ): void {
    const emitActive =
      state.speedKmh > 135 || state.isDrifting || state.nitroActive;

    const wRL = state.wheels[2].worldPos;
    const wRR = state.wheels[3].worldPos;
    const rearAxleX = (wRL.x + wRR.x) * 0.5;
    const rearAxleZ = (wRL.z + wRR.z) * 0.5;
    const trackW = Math.hypot(wRR.x - wRL.x, wRR.z - wRL.z) || 1.5;

    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const tailBack = 0.74;
    const tailHalfX = trackW * 0.43;
    const tailY = state.y + 0.76 + state.heave;

    const speedBoost = Math.min(1, Math.max(0, (state.speedKmh - 105) / 145));
    const headIntensity =
      (0.55 + speedBoost * 0.45) *
      (state.brakeLight ? 1.35 : 1.0) *
      (state.nitroActive ? 1.15 : 1.0);

    const vertsPerRibbon = TAIL_RIBBON_POINTS * 2;
    let anyVisible = false;

    for (let r = 0; r < TAIL_RIBBON_COUNT; r++) {
      const rb = this.tailRibbons[r];
      const sideSign = r === 0 ? -1 : 1;
      const hx = rearAxleX - fwdX * tailBack + rightX * (tailHalfX * sideSign);
      const hy = tailY;
      const hz = rearAxleZ - fwdZ * tailBack + rightZ * (tailHalfX * sideSign);

      // Age existing ring-buffer samples
      for (let i = 0; i < rb.count; i++) {
        const idx = (rb.head - i + TAIL_RIBBON_POINTS) % TAIL_RIBBON_POINTS;
        rb.ages[idx] += dt;
      }

      if (emitActive) {
        if (rb.count === 0) {
          rb.head = 0;
          rb.count = 1;
          rb.xs[0] = hx;
          rb.ys[0] = hy;
          rb.zs[0] = hz;
          rb.ages[0] = 0;
          rb.intensities[0] = headIntensity;
          rb.sampleAccum = 0;
        } else {
          const prevX = rb.xs[rb.head];
          const prevY = rb.ys[rb.head];
          const prevZ = rb.zs[rb.head];
          const dx = hx - prevX;
          const dy = hy - prevY;
          const dz = hz - prevZ;
          const distSq = dx * dx + dy * dy + dz * dz;

          if (distSq > 25.0) {
            // Teleport / car reset: restart ribbon cleanly
            rb.head = 0;
            rb.count = 1;
            rb.xs[0] = hx;
            rb.ys[0] = hy;
            rb.zs[0] = hz;
            rb.ages[0] = 0;
            rb.intensities[0] = headIntensity;
            rb.sampleAccum = 0;
          } else {
            rb.sampleAccum += dt;
            if (distSq > 0.06 || rb.sampleAccum >= 0.014) {
              rb.head = (rb.head + 1) % TAIL_RIBBON_POINTS;
              if (rb.count < TAIL_RIBBON_POINTS) {
                rb.count++;
              }
              rb.sampleAccum = 0;
            }
            rb.xs[rb.head] = hx;
            rb.ys[rb.head] = hy;
            rb.zs[rb.head] = hz;
            rb.ages[rb.head] = 0;
            rb.intensities[rb.head] = headIntensity;
          }
        }
      } else {
        // Trim expired tail points smoothly while fading out
        while (rb.count > 0) {
          const oldestIdx =
            (rb.head - (rb.count - 1) + TAIL_RIBBON_POINTS) % TAIL_RIBBON_POINTS;
          if (rb.ages[oldestIdx] >= TAIL_RIBBON_MAX_AGE) {
            rb.count--;
          } else {
            break;
          }
        }
      }

      const vBase = r * vertsPerRibbon;
      if (rb.count < 2) {
        for (let s = 0; s < TAIL_RIBBON_POINTS; s++) {
          const cOff = (vBase + s * 2) * 4;
          this.tailCol[cOff + 3] = 0;
          this.tailCol[cOff + 7] = 0;
        }
        continue;
      }

      anyVisible = true;
      const denom = Math.max(1, rb.count - 1);

      for (let s = 0; s < TAIL_RIBBON_POINTS; s++) {
        const clampedS = s < rb.count ? s : rb.count - 1;
        const idx = (rb.head - clampedS + TAIL_RIBBON_POINTS) % TAIL_RIBBON_POINTS;
        const px = rb.xs[idx];
        const py = rb.ys[idx];
        const pz = rb.zs[idx];

        // Compute tangent along ribbon without allocations
        const prevS = clampedS > 0 ? clampedS - 1 : 0;
        const nextS = clampedS < rb.count - 1 ? clampedS + 1 : rb.count - 1;
        const prevIdx = (rb.head - prevS + TAIL_RIBBON_POINTS) % TAIL_RIBBON_POINTS;
        const nextIdx = (rb.head - nextS + TAIL_RIBBON_POINTS) % TAIL_RIBBON_POINTS;

        this.tmpTan.set(
          rb.xs[prevIdx] - rb.xs[nextIdx],
          rb.ys[prevIdx] - rb.ys[nextIdx],
          rb.zs[prevIdx] - rb.zs[nextIdx]
        );
        if (this.tmpTan.lengthSq() < 1e-6) {
          this.tmpTan.set(fwdX, 0, fwdZ);
        } else {
          this.tmpTan.normalize();
        }

        this.tmpToCam.set(cameraPos.x - px, cameraPos.y - py, cameraPos.z - pz);
        const camDistSq = this.tmpToCam.lengthSq();
        const camDist = Math.sqrt(camDistSq);
        if (camDistSq < 1e-6) {
          this.tmpToCam.set(0, 1, 0);
        } else {
          this.tmpToCam.multiplyScalar(1 / camDist);
        }

        this.tmpSide.crossVectors(this.tmpTan, this.tmpToCam);
        if (this.tmpSide.lengthSq() < 1e-6) {
          this.tmpSide.set(0, 1, 0);
        } else {
          this.tmpSide.normalize();
        }

        // Smooth camera-proximity fade so taillight trails vanish cleanly before touching the chase cam
        const nearT = Math.max(0, Math.min(1, (camDist - 1.8) / (4.4 - 1.8)));
        const camNearFade = nearT * nearT * (3 - 2 * nearT);

        const distFrac = 1 - clampedS / denom;
        const ageFrac = Math.max(0, 1 - rb.ages[idx] / TAIL_RIBBON_MAX_AGE);
        const fade = distFrac * distFrac * ageFrac * camNearFade;
        const halfW = TAIL_RIBBON_HALF_WIDTH * (0.28 + 0.72 * distFrac);

        const pOff = (vBase + s * 2) * 3;
        this.tailPos[pOff] = px - this.tmpSide.x * halfW;
        this.tailPos[pOff + 1] = py - this.tmpSide.y * halfW;
        this.tailPos[pOff + 2] = pz - this.tmpSide.z * halfW;

        this.tailPos[pOff + 3] = px + this.tmpSide.x * halfW;
        this.tailPos[pOff + 4] = py + this.tmpSide.y * halfW;
        this.tailPos[pOff + 5] = pz + this.tmpSide.z * halfW;

        const alpha = s < rb.count ? Math.min(0.42, fade * 0.42 * rb.intensities[idx]) : 0;
        const cr = 1.0;
        const cg = 0.04;
        const cb = 0.06;

        const cOff = (vBase + s * 2) * 4;
        this.tailCol[cOff] = cr;
        this.tailCol[cOff + 1] = cg;
        this.tailCol[cOff + 2] = cb;
        this.tailCol[cOff + 3] = alpha;

        this.tailCol[cOff + 4] = cr;
        this.tailCol[cOff + 5] = cg;
        this.tailCol[cOff + 6] = cb;
        this.tailCol[cOff + 7] = alpha;
      }
    }

    this.tailMesh.visible = anyVisible;
    if (anyVisible) {
      (this.tailGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.tailGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private pushSkidQuad(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    intensity: number
  ): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return;

    const rx = (-dz / len) * SKID_HALF_WIDTH;
    const rz = (dx / len) * SKID_HALF_WIDTH;

    const vBase = this.skidHead * 4;
    const pOff = vBase * 3;
    const cOff = vBase * 4;

    // 4 vertices: prev-left, prev-right, curr-left, curr-right
    this.skidPos[pOff] = x0 - rx;
    this.skidPos[pOff + 1] = y0;
    this.skidPos[pOff + 2] = z0 - rz;

    this.skidPos[pOff + 3] = x0 + rx;
    this.skidPos[pOff + 4] = y0;
    this.skidPos[pOff + 5] = z0 + rz;

    this.skidPos[pOff + 6] = x1 - rx;
    this.skidPos[pOff + 7] = y1;
    this.skidPos[pOff + 8] = z1 - rz;

    this.skidPos[pOff + 9] = x1 + rx;
    this.skidPos[pOff + 10] = y1;
    this.skidPos[pOff + 11] = z1 + rz;

    const alpha = Math.min(0.68, 0.16 + intensity * 0.52);
    for (let k = 0; k < 4; k++) {
      this.skidCol[cOff + k * 4] = 0.035;
      this.skidCol[cOff + k * 4 + 1] = 0.04;
      this.skidCol[cOff + k * 4 + 2] = 0.055;
      this.skidCol[cOff + k * 4 + 3] = alpha;
    }

    this.skidHead = (this.skidHead + 1) % MAX_SKID_QUADS;
    if (this.skidCount < MAX_SKID_QUADS) {
      this.skidCount++;
    }

    const posAttr = this.skidGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.skidGeo.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.skidGeo.setDrawRange(0, this.skidCount * 6);
  }

  private spawnSmoke(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    intensity: number
  ): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;

    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = 0.55 + Math.random() * 0.35;
    p.baseSize = 0.75 + intensity * 0.9;
    p.alpha = Math.min(0.28, 0.1 + intensity * 0.18);
  }

  private updateSmoke(dt: number): void {
    let anyUpdated = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = this.smokePool[i];
      if (!p.active) {
        if (this.smokeAlpha[i] !== 0) {
          this.smokeAlpha[i] = 0;
          anyUpdated = true;
        }
        continue;
      }
      anyUpdated = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.smokeAlpha[i] = 0;
        continue;
      }
      const t = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 0.96;
      p.vz *= 0.96;

      this.smokePos[i * 3] = p.x;
      this.smokePos[i * 3 + 1] = p.y;
      this.smokePos[i * 3 + 2] = p.z;
      this.smokeSize[i] = p.baseSize * (1 + t * 2.4);
      this.smokeAlpha[i] = p.alpha * (1 - t) * (1 - t);
    }

    if (anyUpdated) {
      (this.smokeGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.smokeGeo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
      (this.smokeGeo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private spawnSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r = 1.0,
    g = 0.81,
    b = 0.44
  ): void {
    const s = this.sparkPool[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;

    s.active = true;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.age = 0;
    s.life = 0.22 + Math.random() * 0.22;
    s.r = r;
    s.g = g;
    s.b = b;
  }

  private updateSparks(dt: number): void {
    let visibleCount = 0;

    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparkPool[i];
      if (!s.active) continue;

      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }

      s.vy -= 18.0 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const speed = Math.hypot(s.vx, s.vy, s.vz);
      const t = s.age / s.life;

      this.tmpPos.set(s.x, s.y, s.z);
      if (speed > 0.05) {
        this.tmpDir.set(s.vx / speed, s.vy / speed, s.vz / speed);
        this.tmpQuat.setFromUnitVectors(this.tmpUp, this.tmpDir);
      } else {
        this.tmpQuat.identity();
      }
      const stretch = Math.max(0.4, Math.min(2.4, speed * 0.12)) * (1 - t * 0.6);
      this.tmpScale.set(1 - t * 0.5, stretch, 1);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      const fade = 1 - t * 0.75;
      this.tmpColor.setRGB(s.r * fade, s.g * fade, s.b * fade);
      this.sparkMesh.setMatrixAt(visibleCount, this.tmpMat);
      this.sparkMesh.setColorAt(visibleCount, this.tmpColor);
      visibleCount++;
    }

    this.sparkMesh.count = visibleCount;
    if (visibleCount > 0) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) {
        this.sparkMesh.instanceColor.needsUpdate = true;
      }
    }
    // Prevent unused field warning if any
    void this.tmpAxisZ;
  }

  private updateRain(
    dt: number,
    cameraPos: THREE.Vector3,
    quality: QualityLevel
  ): void {
    if (quality === 'low') {
      this.rainLines.visible = false;
      return;
    }
    this.rainLines.visible = true;
    const activeCount = quality === 'medium' ? 240 : MAX_RAIN;
    this.rainGeo.setDrawRange(0, activeCount * 2);

    const camX = cameraPos.x;
    const camY = cameraPos.y;
    const camZ = cameraPos.z;
    const minY = camY - 3.5;
    const maxY = minY + RAIN_HEIGHT;
    const maxRSq = RAIN_CYLINDER_RADIUS * RAIN_CYLINDER_RADIUS;
    const minRSq = RAIN_MIN_RADIUS * RAIN_MIN_RADIUS;
    const radSpan = RAIN_CYLINDER_RADIUS - RAIN_MIN_RADIUS;

    if (!this.rainInitialized) {
      for (let i = 0; i < MAX_RAIN; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = RAIN_MIN_RADIUS + Math.sqrt(Math.random()) * radSpan;
        const hOff = i * 3;
        this.rainHeads[hOff] = camX + Math.cos(angle) * radius;
        this.rainHeads[hOff + 1] = minY + Math.random() * RAIN_HEIGHT;
        this.rainHeads[hOff + 2] = camZ + Math.sin(angle) * radius;
      }
      this.rainInitialized = true;
    }

    const stepX = RAIN_VX * dt;
    const stepY = RAIN_VY * dt;
    const stepZ = RAIN_VZ * dt;

    for (let i = 0; i < activeCount; i++) {
      const hOff = i * 3;
      let rx = this.rainHeads[hOff] + stepX;
      let ry = this.rainHeads[hOff + 1] + stepY;
      let rz = this.rainHeads[hOff + 2] + stepZ;

      const dx = rx - camX;
      const dz = rz - camZ;
      const rSq = dx * dx + dz * dz;

      if (rSq > maxRSq || rSq < minRSq) {
        const angle = Math.random() * Math.PI * 2;
        const radius = RAIN_MIN_RADIUS + Math.sqrt(Math.random()) * radSpan;
        rx = camX + Math.cos(angle) * radius;
        rz = camZ + Math.sin(angle) * radius;
        if (ry < minY || ry > maxY) {
          ry = minY + Math.random() * RAIN_HEIGHT;
        }
      } else if (ry < minY) {
        ry = maxY - ((minY - ry) % RAIN_HEIGHT);
      } else if (ry > maxY) {
        ry = minY + ((ry - minY) % RAIN_HEIGHT);
      }

      this.rainHeads[hOff] = rx;
      this.rainHeads[hOff + 1] = ry;
      this.rainHeads[hOff + 2] = rz;

      const pOff = i * 6;
      this.rainPos[pOff] = rx;
      this.rainPos[pOff + 1] = ry;
      this.rainPos[pOff + 2] = rz;
      this.rainPos[pOff + 3] = rx + RAIN_TAIL_DX;
      this.rainPos[pOff + 4] = ry + RAIN_TAIL_DY;
      this.rainPos[pOff + 5] = rz + RAIN_TAIL_DZ;
    }

    (this.rainGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.skidHead = 0;
    this.skidCount = 0;
    this.skidGeo.setDrawRange(0, 0);
    for (const tr of this.wheelTrails) tr.active = false;

    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool[i].active = false;
      this.smokeAlpha[i] = 0;
    }
    (this.smokeGeo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPool[i].active = false;
    }
    this.sparkMesh.count = 0;

    for (let r = 0; r < TAIL_RIBBON_COUNT; r++) {
      this.tailRibbons[r].head = 0;
      this.tailRibbons[r].count = 0;
      this.tailRibbons[r].sampleAccum = 0;
    }
    this.tailMesh.visible = false;
  }

  dispose(): void {
    this.scene.remove(this.skidMesh);
    this.skidGeo.dispose();
    this.skidMat.dispose();

    this.scene.remove(this.smokePoints);
    this.smokeGeo.dispose();
    this.smokeMat.dispose();

    this.scene.remove(this.sparkMesh);
    this.sparkGeo.dispose();
    this.sparkMat.dispose();

    this.scene.remove(this.rainLines);
    this.rainGeo.dispose();
    this.rainMat.dispose();

    this.scene.remove(this.tailMesh);
    this.tailGeo.dispose();
    this.tailTex.dispose();
    this.tailMat.dispose();
  }
}
