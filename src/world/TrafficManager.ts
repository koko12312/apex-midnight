import * as THREE from 'three';
import { QualityLevel, TrackSample, VehicleState } from '../types/game';
import { Track } from './Track';

interface TrafficCar {
  s: number;
  speedMs: number;
  baseSpeedMs: number;
  laneFactor: number; // -0.52 (outer oncoming) or -0.28 (inner oncoming)
  avoidOffset: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

const TRAFFIC_PALETTE = [
  '#cfd6e0', // Pearl Silver
  '#232b38', // Midnight Charcoal
  '#1b365d', // Deep Navy
  '#8c1d2c', // Wine Red
  '#e6ebf2', // Arctic White
  '#46505e', // Slate Metallic
  '#141820', // Obsidian Black
  '#6e5b47', // Dark Bronze
  '#284c5c', // Midnight Teal
  '#a6adb8'  // Titanium Grey
];

function createRoadGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.58)');
    grad.addColorStop(0.68, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function mergeNonIndexedGeometries(
  parts: THREE.BufferGeometry[],
  includeUv: boolean,
  includeColor: boolean
): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (let i = 0; i < parts.length; i++) {
    const src = parts[i];
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const pos = g.getAttribute('position');
    totalVerts += pos.count;
    normalized.push(g);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = includeUv ? new Float32Array(totalVerts * 2) : null;
  const colors = includeColor ? new Float32Array(totalVerts * 3) : null;

  let vertOffset = 0;
  for (let i = 0; i < normalized.length; i++) {
    const g = normalized[i];
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = g.getAttribute('normal') as THREE.BufferAttribute;
    const uv = includeUv ? (g.getAttribute('uv') as THREE.BufferAttribute | undefined) : undefined;
    const col = includeColor
      ? (g.getAttribute('color') as THREE.BufferAttribute | undefined)
      : undefined;

    for (let v = 0; v < pos.count; v++) {
      const idx3 = (vertOffset + v) * 3;
      positions[idx3] = pos.getX(v);
      positions[idx3 + 1] = pos.getY(v);
      positions[idx3 + 2] = pos.getZ(v);

      normals[idx3] = norm.getX(v);
      normals[idx3 + 1] = norm.getY(v);
      normals[idx3 + 2] = norm.getZ(v);

      if (uvs) {
        const idx2 = (vertOffset + v) * 2;
        uvs[idx2] = uv ? uv.getX(v) : 0;
        uvs[idx2 + 1] = uv ? uv.getY(v) : 0;
      }

      if (colors) {
        colors[idx3] = col ? col.getX(v) : 1;
        colors[idx3 + 1] = col ? col.getY(v) : 1;
        colors[idx3 + 2] = col ? col.getZ(v) : 1;
      }
    }

    vertOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) {
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  if (colors) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return merged;
}

function buildBodyGeometry(): THREE.BufferGeometry {
  // Side-view silhouette in 2D: x = longitudinal Z (-2.18 front .. +2.18 rear), y = height
  const shape = new THREE.Shape();
  shape.moveTo(-2.14, 0.24);
  shape.lineTo(2.14, 0.26);
  shape.lineTo(2.18, 0.56);
  shape.lineTo(2.08, 0.84);
  shape.lineTo(1.36, 0.86);
  shape.lineTo(-0.82, 0.84);
  shape.lineTo(-1.86, 0.72);
  shape.lineTo(-2.18, 0.52);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.055,
    bevelSegments: 2,
    curveSegments: 2
  });

  // Center extrusion depth along local Z, then rotate -90 deg around Y:
  // (x2d, y2d, zDepth) -> (-zDepth, y2d, x2d) so front is -Z and width is X
  extrude.translate(0, 0, -0.83);
  extrude.rotateY(-Math.PI / 2);
  extrude.computeVertexNormals();
  return extrude;
}

function buildCabinAndTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Sleek tinted glass greenhouse
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-0.86, 0.80);
  cabinShape.lineTo(1.44, 0.82);
  cabinShape.lineTo(0.76, 1.32);
  cabinShape.lineTo(-0.18, 1.34);
  cabinShape.closePath();

  const cabin = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.34,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 2
  });
  cabin.translate(0, 0, -0.67);
  cabin.rotateY(-Math.PI / 2);
  parts.push(cabin);

  // Four dark wheels tucked cleanly into fenders
  const wheelPositions: [number, number, number][] = [
    [-0.84, 0.31, -1.32],
    [0.84, 0.31, -1.32],
    [-0.84, 0.31, 1.30],
    [0.84, 0.31, 1.30]
  ];
  for (let i = 0; i < wheelPositions.length; i++) {
    const [wx, wy, wz] = wheelPositions[i];
    const wheel = new THREE.CylinderGeometry(0.31, 0.31, 0.24, 10);
    wheel.rotateZ(Math.PI / 2);
    wheel.translate(wx, wy, wz);
    parts.push(wheel);
  }

  // Dark front grille & rear diffuser trim
  const grille = new THREE.BoxGeometry(1.06, 0.22, 0.08);
  grille.translate(0, 0.44, -2.21);
  parts.push(grille);

  const diffuser = new THREE.BoxGeometry(1.38, 0.16, 0.08);
  diffuser.translate(0, 0.29, 2.20);
  parts.push(diffuser);

  const merged = mergeNonIndexedGeometries(parts, false, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
  }
  return merged;
}

function buildHeadlightsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let side = -1; side <= 1; side += 2) {
    const lamp = new THREE.BoxGeometry(0.38, 0.105, 0.12);
    lamp.translate(side * 0.64, 0.62, -2.18);
    parts.push(lamp);

    const drl = new THREE.BoxGeometry(0.42, 0.04, 0.09);
    drl.translate(side * 0.64, 0.54, -2.20);
    parts.push(drl);
  }
  const merged = mergeNonIndexedGeometries(parts, false, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
  }
  return merged;
}

function buildTaillightsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let side = -1; side <= 1; side += 2) {
    const lamp = new THREE.BoxGeometry(0.46, 0.10, 0.09);
    lamp.translate(side * 0.62, 0.70, 2.20);
    parts.push(lamp);
  }
  const bar = new THREE.BoxGeometry(0.56, 0.036, 0.07);
  bar.translate(0, 0.70, 2.21);
  parts.push(bar);

  const merged = mergeNonIndexedGeometries(parts, false, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
  }
  return merged;
}

function createColoredGroundQuad(
  width: number,
  length: number,
  x: number,
  y: number,
  z: number,
  r: number,
  g: number,
  b: number
): THREE.BufferGeometry {
  const plane = new THREE.PlaneGeometry(width, length);
  plane.rotateX(-Math.PI / 2);
  plane.translate(x, y, z);
  const count = plane.getAttribute('position').count;
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    cols[i * 3] = r;
    cols[i * 3 + 1] = g;
    cols[i * 3 + 2] = b;
  }
  plane.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return plane;
}

function buildRoadGlowGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Twin forward wet-road warm-white headlight beam pools
    createColoredGroundQuad(2.7, 11.2, -0.78, 0.06, -7.7, 0.44, 0.39, 0.29),
    createColoredGroundQuad(2.7, 11.2, 0.78, 0.06, -7.7, 0.44, 0.39, 0.29),
    // Brighter near-bumper headlight hot-core splash on wet asphalt
    createColoredGroundQuad(2.4, 3.6, 0.0, 0.065, -3.7, 0.38, 0.34, 0.25),
    // Rear crimson taillight wet-road reflection pool
    createColoredGroundQuad(3.0, 5.4, 0.0, 0.06, 4.7, 0.48, 0.04, 0.06)
  ];

  const merged = mergeNonIndexedGeometries(parts, true, true);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
  }
  return merged;
}

export class TrafficManager {
  private readonly scene: THREE.Scene;
  private readonly samples: readonly TrackSample[];
  private readonly sampleCount: number;
  private readonly totalLength: number;
  private readonly cars: TrafficCar[] = [];

  // 5 ultra-lean instanced meshes = 5 draw calls total for all traffic cars
  private readonly bodyGeo: THREE.BufferGeometry;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly bodyMesh: THREE.InstancedMesh;

  private readonly cabinGeo: THREE.BufferGeometry;
  private readonly cabinMat: THREE.MeshStandardMaterial;
  private readonly cabinMesh: THREE.InstancedMesh;

  private readonly headlightGeo: THREE.BufferGeometry;
  private readonly headlightMat: THREE.MeshBasicMaterial;
  private readonly headlightMesh: THREE.InstancedMesh;

  private readonly taillightGeo: THREE.BufferGeometry;
  private readonly taillightMat: THREE.MeshBasicMaterial;
  private readonly taillightMesh: THREE.InstancedMesh;

  private readonly roadGlowTex: THREE.CanvasTexture;
  private readonly roadGlowGeo: THREE.BufferGeometry;
  private readonly roadGlowMat: THREE.MeshBasicMaterial;
  private readonly roadGlowMesh: THREE.InstancedMesh;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpTan = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpNorm = new THREE.Vector3();
  private readonly tmpAxisX = new THREE.Vector3();
  private readonly tmpBasis = new THREE.Matrix4();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene, track: Track, quality: QualityLevel) {
    this.scene = scene;
    this.samples = track.getSamples();
    this.sampleCount = this.samples.length;
    this.totalLength = track.getTotalLength();

    const count = quality === 'low' ? 10 : quality === 'medium' ? 12 : 14;

    // 1. Metallic sculpted body shell
    this.bodyGeo = buildBodyGeometry();
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.26,
      metalness: 0.64
    });
    this.bodyMesh = new THREE.InstancedMesh(this.bodyGeo, this.bodyMat, count);
    this.bodyMesh.frustumCulled = false;

    // 2. Tinted glass cabin + dark wheels & trim
    this.cabinGeo = buildCabinAndTrimGeometry();
    this.cabinMat = new THREE.MeshStandardMaterial({
      color: '#090d16',
      roughness: 0.16,
      metalness: 0.78
    });
    this.cabinMesh = new THREE.InstancedMesh(this.cabinGeo, this.cabinMat, count);
    this.cabinMesh.frustumCulled = false;

    // 3. Bright warm-white twin LED headlights
    this.headlightGeo = buildHeadlightsGeometry();
    this.headlightMat = new THREE.MeshBasicMaterial({
      color: '#fff6de',
      toneMapped: false
    });
    this.headlightMesh = new THREE.InstancedMesh(
      this.headlightGeo,
      this.headlightMat,
      count
    );
    this.headlightMesh.frustumCulled = false;

    // 4. Bright crimson twin LED taillights
    this.taillightGeo = buildTaillightsGeometry();
    this.taillightMat = new THREE.MeshBasicMaterial({
      color: '#ff182a',
      toneMapped: false
    });
    this.taillightMesh = new THREE.InstancedMesh(
      this.taillightGeo,
      this.taillightMat,
      count
    );
    this.taillightMesh.frustumCulled = false;

    // 5. Wet-road forward headlight + rear taillight projection glow planes
    this.roadGlowTex = createRoadGlowTexture();
    this.roadGlowGeo = buildRoadGlowGeometry();
    this.roadGlowMat = new THREE.MeshBasicMaterial({
      map: this.roadGlowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    this.roadGlowMesh = new THREE.InstancedMesh(
      this.roadGlowGeo,
      this.roadGlowMat,
      count
    );
    this.roadGlowMesh.frustumCulled = false;
    this.roadGlowMesh.renderOrder = 3;

    // Spawn evenly distributed oncoming traffic across both left-hand lanes
    const spacing = this.totalLength / count;
    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random per slot for natural variety
      const seed = (i * 0.61803398875) % 1;
      const jitter = (seed - 0.5) * spacing * 0.42;
      const s =
        (((i + 0.5) * spacing + jitter) % this.totalLength + this.totalLength) %
        this.totalLength;

      // Alternate outer oncoming lane (-0.52) and inner oncoming lane (-0.28)
      const isOuter = i % 3 !== 1;
      const laneFactor = isOuter ? -0.52 : -0.28;

      // Cruise speeds: 55–85 km/h (outer lane slightly steadier, inner slightly brisker)
      const kmh = isOuter ? 55 + seed * 18 : 66 + seed * 19;
      const speedMs = kmh / 3.6;

      // Subtle body proportion variation (coupe / sedan / crossover silhouettes)
      const styleSlot = i % 3;
      const scaleX = styleSlot === 2 ? 1.04 : styleSlot === 1 ? 0.97 : 1.0;
      const scaleY = styleSlot === 2 ? 1.12 : styleSlot === 1 ? 0.93 : 1.0;
      const scaleZ = styleSlot === 2 ? 1.03 : styleSlot === 1 ? 0.95 : 1.0;

      this.cars.push({
        s,
        speedMs,
        baseSpeedMs: speedMs,
        laneFactor,
        avoidOffset: 0,
        scaleX,
        scaleY,
        scaleZ
      });

      this.tmpColor.set(TRAFFIC_PALETTE[i % TRAFFIC_PALETTE.length]);
      this.bodyMesh.setColorAt(i, this.tmpColor);
    }

    if (this.bodyMesh.instanceColor) {
      this.bodyMesh.instanceColor.needsUpdate = true;
    }

    this.scene.add(this.bodyMesh);
    this.scene.add(this.cabinMesh);
    this.scene.add(this.headlightMesh);
    this.scene.add(this.taillightMesh);
    this.scene.add(this.roadGlowMesh);

    // Initialize transforms immediately so first rendered frame is populated
    this.update(0.001, null);
  }

  update(dt: number, playerState: VehicleState | null): void {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const count = this.cars.length;
    const totalLen = this.totalLength;
    const sampleCount = this.sampleCount;

    // 1. Advance oncoming traffic in -s direction with gentle same-lane spacing
    for (let i = 0; i < count; i++) {
      const car = this.cars[i];
      let targetSpeed = car.baseSpeedMs;

      // Check ahead in the -s direction for a slower car in the same lane
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const other = this.cars[j];
        if (Math.abs(car.laneFactor - other.laneFactor) > 0.08) continue;

        // Positive gap means `other` is ahead of `car` along -s
        const gap = ((car.s - other.s) % totalLen + totalLen) % totalLen;
        if (gap > 0.5 && gap < 28) {
          const factor = Math.max(0.2, (gap - 8) / 20);
          const capped = other.speedMs * (0.85 + 0.15 * factor);
          if (capped < targetSpeed) {
            targetSpeed = capped;
          }
        }
      }

      car.speedMs += (targetSpeed - car.speedMs) * Math.min(1, clampedDt * 3.5);
      car.s -= car.speedMs * clampedDt;
      if (car.s < 0) {
        car.s = ((car.s % totalLen) + totalLen) % totalLen;
      }

      // 2. Smoothly interpolate track sample (position, tangent, right, normal, halfWidth)
      const fIdx = (car.s / totalLen) * sampleCount;
      const i0 = Math.floor(fIdx) % sampleCount;
      const i1 = (i0 + 1) % sampleCount;
      const alpha = fIdx - Math.floor(fIdx);

      const s0 = this.samples[i0];
      const s1 = this.samples[i1];

      const halfWidth = s0.halfWidth + (s1.halfWidth - s0.halfWidth) * alpha;

      this.tmpPos.set(
        s0.point.x + (s1.point.x - s0.point.x) * alpha,
        s0.point.y + (s1.point.y - s0.point.y) * alpha,
        s0.point.z + (s1.point.z - s0.point.z) * alpha
      );

      this.tmpTan
        .set(
          s0.tangent.x + (s1.tangent.x - s0.tangent.x) * alpha,
          s0.tangent.y + (s1.tangent.y - s0.tangent.y) * alpha,
          s0.tangent.z + (s1.tangent.z - s0.tangent.z) * alpha
        )
        .normalize();

      this.tmpRight
        .set(
          s0.right.x + (s1.right.x - s0.right.x) * alpha,
          s0.right.y + (s1.right.y - s0.right.y) * alpha,
          s0.right.z + (s1.right.z - s0.right.z) * alpha
        )
        .normalize();

      this.tmpNorm
        .set(
          s0.normal.x + (s1.normal.x - s0.normal.x) * alpha,
          s0.normal.y + (s1.normal.y - s0.normal.y) * alpha,
          s0.normal.z + (s1.normal.z - s0.normal.z) * alpha
        )
        .normalize();

      // Gentle shoulder yield if player drifts onto the left oncoming lane close to this car
      let targetAvoid = 0;
      if (playerState) {
        const baseLat = halfWidth * car.laneFactor;
        const cx = this.tmpPos.x + this.tmpRight.x * baseLat;
        const cz = this.tmpPos.z + this.tmpRight.z * baseLat;
        const dx = playerState.x - cx;
        const dz = playerState.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < 900) {
          const latDelta = dx * this.tmpRight.x + dz * this.tmpRight.z;
          // If player is within ~3.8m laterally, nudge slightly toward outer left shoulder
          if (Math.abs(latDelta) < 3.8) {
            targetAvoid = -1.25;
          }
        }
      }
      car.avoidOffset += (targetAvoid - car.avoidOffset) * Math.min(1, clampedDt * 4.5);

      const latOffset = Math.max(
        -halfWidth + 1.35,
        halfWidth * car.laneFactor + car.avoidOffset
      );

      this.tmpPos.x += this.tmpRight.x * latOffset;
      this.tmpPos.y += this.tmpRight.y * latOffset;
      this.tmpPos.z += this.tmpRight.z * latOffset;

      // Oncoming right-handed basis:
      // local -Z = -tangent (travel direction), local +Y = normal, local +X = -right
      this.tmpAxisX.set(-this.tmpRight.x, -this.tmpRight.y, -this.tmpRight.z);
      this.tmpBasis.makeBasis(this.tmpAxisX, this.tmpNorm, this.tmpTan);
      this.tmpQuat.setFromRotationMatrix(this.tmpBasis);
      this.tmpScale.set(car.scaleX, car.scaleY, car.scaleZ);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

      this.bodyMesh.setMatrixAt(i, this.tmpMat);
      this.cabinMesh.setMatrixAt(i, this.tmpMat);
      this.headlightMesh.setMatrixAt(i, this.tmpMat);
      this.taillightMesh.setMatrixAt(i, this.tmpMat);
      this.roadGlowMesh.setMatrixAt(i, this.tmpMat);
    }

    this.bodyMesh.instanceMatrix.needsUpdate = true;
    this.cabinMesh.instanceMatrix.needsUpdate = true;
    this.headlightMesh.instanceMatrix.needsUpdate = true;
    this.taillightMesh.instanceMatrix.needsUpdate = true;
    this.roadGlowMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.bodyMesh);
    this.bodyGeo.dispose();
    this.bodyMat.dispose();

    this.scene.remove(this.cabinMesh);
    this.cabinGeo.dispose();
    this.cabinMat.dispose();

    this.scene.remove(this.headlightMesh);
    this.headlightGeo.dispose();
    this.headlightMat.dispose();

    this.scene.remove(this.taillightMesh);
    this.taillightGeo.dispose();
    this.taillightMat.dispose();

    this.scene.remove(this.roadGlowMesh);
    this.roadGlowGeo.dispose();
    this.roadGlowMat.dispose();
    this.roadGlowTex.dispose();
  }
}
