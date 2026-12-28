import * as THREE from 'three';
import { QualityLevel, VehicleState } from '../types/game';

export interface EffectSprites {
  smokeSprite: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
}

const MAX_SKID_QUADS = 900;
const SKID_HALF_WIDTH = 0.14;
const MAX_SMOKE = 220;
const MAX_SPARKS = 160;
const MAX_RAIN = 650;
const MAX_TRACKED_VEHICLES = 12;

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

  // Night rain streaks
  private readonly rainPos: Float32Array;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.PointsMaterial;
  private readonly rainPoints: THREE.Points;

  // Reusable scratch objects to prevent GC stutter
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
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

    // 3. Spark pool setup (velocity-stretched quads)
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
        life: 0.35
      });
    }
    this.sparkGeo = new THREE.PlaneGeometry(0.14, 0.72);
    this.sparkMat = new THREE.MeshBasicMaterial({
      map: textures.sparkSprite,
      color: '#ffcf70',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;
    this.sparkMesh.renderOrder = 6;
    this.scene.add(this.sparkMesh);

    // 4. Night rain streaks setup
    this.rainPos = new Float32Array(MAX_RAIN * 3);
    for (let i = 0; i < MAX_RAIN; i++) {
      this.rainPos[i * 3] = (Math.random() - 0.5) * 36;
      this.rainPos[i * 3 + 1] = Math.random() * 20;
      this.rainPos[i * 3 + 2] = (Math.random() - 0.5) * 36;
    }
    this.rainGeo = new THREE.BufferGeometry();
    const rPosAttr = new THREE.BufferAttribute(this.rainPos, 3);
    rPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.rainGeo.setAttribute('position', rPosAttr);

    this.rainMat = new THREE.PointsMaterial({
      color: '#8cc8ff',
      size: 0.14,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.rainPoints = new THREE.Points(this.rainGeo, this.rainMat);
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);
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

    // Wall-scrape sparks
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
            -state.vz * 0.35 + (Math.random() - 0.5) * 9
          );
        }
      }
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
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = this.smokePool[i];
      if (!p.active) {
        this.smokeAlpha[i] = 0;
        continue;
      }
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

    (this.smokeGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.smokeGeo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    (this.smokeGeo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
  }

  private spawnSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number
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
      this.sparkMesh.setMatrixAt(visibleCount++, this.tmpMat);
    }

    this.sparkMesh.count = visibleCount;
    if (visibleCount > 0) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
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
      this.rainPoints.visible = false;
      return;
    }
    this.rainPoints.visible = true;
    const activeCount = quality === 'medium' ? 320 : MAX_RAIN;
    this.rainGeo.setDrawRange(0, activeCount);

    const boxW = 36;
    const boxH = 20;
    const minX = cameraPos.x - boxW * 0.5;
    const maxX = cameraPos.x + boxW * 0.5;
    const minY = cameraPos.y - 4;
    const maxY = cameraPos.y + boxH - 4;
    const minZ = cameraPos.z - boxW * 0.5;
    const maxZ = cameraPos.z + boxW * 0.5;

    for (let i = 0; i < activeCount; i++) {
      const idx = i * 3;
      let rx = this.rainPos[idx] + 2.4 * dt;
      let ry = this.rainPos[idx + 1] - 26.0 * dt;
      let rz = this.rainPos[idx + 2] + 0.8 * dt;

      if (ry < minY) ry = maxY - ((minY - ry) % boxH);
      if (ry > maxY) ry = minY + ((ry - minY) % boxH);
      if (rx < minX) rx += boxW;
      else if (rx > maxX) rx -= boxW;
      if (rz < minZ) rz += boxW;
      else if (rz > maxZ) rz -= boxW;

      this.rainPos[idx] = rx;
      this.rainPos[idx + 1] = ry;
      this.rainPos[idx + 2] = rz;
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

    this.scene.remove(this.rainPoints);
    this.rainGeo.dispose();
    this.rainMat.dispose();
  }
}
