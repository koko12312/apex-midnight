import * as THREE from 'three';
import { TrackSample } from '../types/game';

export interface SpeedTrap {
  id: string;
  name: string;
  s: number;
  point: { x: number; y: number; z: number };
  tangent: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
  targetKmh: number;
}

interface ControlNode {
  x: number;
  y: number;
  z: number;
  halfWidth: number;
}

const RAW_CONTROL_NODES: ControlNode[] = [
  // Start / Finish Downtown Straight (heading -Z)
  { x: 0, y: 0, z: 215, halfWidth: 12.2 },
  { x: 0, y: 0, z: 35, halfWidth: 12.2 },
  { x: 0, y: 0, z: -165, halfWidth: 12.0 },
  // North-East Sweeper
  { x: 65, y: 0, z: -305, halfWidth: 11.5 },
  { x: 225, y: 0, z: -360, halfWidth: 11.5 },
  // Harbor Drift Hairpins (extra wide 25-26m)
  { x: 385, y: 0, z: -290, halfWidth: 12.8 },
  { x: 475, y: 0, z: -135, halfWidth: 13.0 },
  { x: 325, y: 0, z: -35, halfWidth: 13.0 },
  { x: 475, y: 0, z: 100, halfWidth: 13.0 },
  { x: 380, y: 0.5, z: 260, halfWidth: 12.0 },
  // Expressway Climb -> 11m Elevated Neon Tunnel
  { x: 235, y: 5.4, z: 375, halfWidth: 11.0 },
  { x: 65, y: 11.0, z: 415, halfWidth: 10.8 },
  { x: -135, y: 11.0, z: 415, halfWidth: 10.8 },
  { x: -325, y: 11.0, z: 340, halfWidth: 10.8 },
  // West Descent
  { x: -440, y: 5.5, z: 180, halfWidth: 11.2 },
  { x: -420, y: 0.4, z: 0, halfWidth: 11.8 },
  // Waterfront Chicane & Final Sweeper
  { x: -305, y: 0, z: -115, halfWidth: 11.6 },
  { x: -205, y: 0, z: 25, halfWidth: 11.5 },
  { x: -280, y: 0, z: 190, halfWidth: 11.8 },
  { x: -200, y: 0, z: 315, halfWidth: 12.0 },
  { x: -80, y: 0, z: 325, halfWidth: 12.2 },
  { x: 0, y: 0, z: 285, halfWidth: 12.2 }
];

const LUT_COUNT = 1200;
const DENSE_STEPS = 4800;
const GRID_CELL_SIZE = 24;

export class Track {
  private readonly samples: TrackSample[] = [];
  private readonly totalLength: number;
  private readonly grid = new Map<number, number[]>();
  private readonly checkpoints: TrackSample[] = [];
  private readonly speedTraps: SpeedTrap[] = [];
  private readonly minimapPoints: { x: number; z: number }[] = [];

  constructor() {
    const curvePts = RAW_CONTROL_NODES.map((n) => new THREE.Vector3(n.x, n.y, n.z));
    const curve = new THREE.CatmullRomCurve3(curvePts, true, 'catmullrom', 0.48);

    // Dense arc-length table for uniform arc-length parameterization
    const densePts: THREE.Vector3[] = new Array(DENSE_STEPS + 1);
    const denseArc: number[] = new Array(DENSE_STEPS + 1);
    denseArc[0] = 0;

    for (let i = 0; i <= DENSE_STEPS; i++) {
      const u = i / DENSE_STEPS;
      densePts[i] = curve.getPointAt(u);
      if (i > 0) {
        denseArc[i] = denseArc[i - 1] + densePts[i].distanceTo(densePts[i - 1]);
      }
    }
    this.totalLength = denseArc[DENSE_STEPS];

    // Helper to interpolate halfWidth smoothly around closed loop
    const nodeCount = RAW_CONTROL_NODES.length;
    const sampleHalfWidth = (u: number): number => {
      const f = ((u % 1) + 1) % 1 * nodeCount;
      const i0 = Math.floor(f) % nodeCount;
      const i1 = (i0 + 1) % nodeCount;
      const alpha = f - Math.floor(f);
      const smooth = alpha * alpha * (3 - 2 * alpha);
      return (
        RAW_CONTROL_NODES[i0].halfWidth * (1 - smooth) +
        RAW_CONTROL_NODES[i1].halfWidth * smooth
      );
    };

    // Resample uniformly by arc length into LUT_COUNT samples
    let denseIdx = 0;
    const up = new THREE.Vector3(0, 1, 0);
    const pTemp = new THREE.Vector3();

    for (let i = 0; i < LUT_COUNT; i++) {
      const targetS = (i / LUT_COUNT) * this.totalLength;
      while (denseIdx < DENSE_STEPS - 1 && denseArc[denseIdx + 1] < targetS) {
        denseIdx++;
      }
      const s0 = denseArc[denseIdx];
      const s1 = denseArc[denseIdx + 1];
      const frac = s1 > s0 ? (targetS - s0) / (s1 - s0) : 0;
      const u = (denseIdx + frac) / DENSE_STEPS;

      pTemp.lerpVectors(densePts[denseIdx], densePts[denseIdx + 1], frac);
      const halfWidth = sampleHalfWidth(u);
      const inTunnel = pTemp.y >= 10.35;

      this.samples.push({
        s: targetS,
        t: i / LUT_COUNT,
        point: { x: pTemp.x, y: pTemp.y, z: pTemp.z },
        tangent: { x: 0, y: 0, z: -1 },
        right: { x: 1, y: 0, z: 0 },
        normal: { x: 0, y: 1, z: 0 },
        lateralOffset: 0,
        halfWidth,
        curvature: 0,
        surface: 'asphalt',
        inTunnel,
        distToWall: halfWidth + 1.2
      });
    }

    // Compute smooth tangents, right vectors, normals, and signed curvature
    const tan = new THREE.Vector3();
    const right = new THREE.Vector3();
    const norm = new THREE.Vector3();
    const prevTan = new THREE.Vector3();
    const nextTan = new THREE.Vector3();

    for (let i = 0; i < LUT_COUNT; i++) {
      const prev = this.samples[(i - 1 + LUT_COUNT) % LUT_COUNT].point;
      const next = this.samples[(i + 1) % LUT_COUNT].point;
      tan.set(next.x - prev.x, next.y - prev.y, next.z - prev.z).normalize();

      // Right vector = tangent x up (in Three.js Y-up, (-z, 0, x) points right of forward)
      right.crossVectors(tan, up).normalize();
      norm.crossVectors(right, tan).normalize();

      const s = this.samples[i];
      s.tangent = { x: tan.x, y: tan.y, z: tan.z };
      s.right = { x: right.x, y: right.y, z: right.z };
      s.normal = { x: norm.x, y: norm.y, z: norm.z };
    }

    const ds = this.totalLength / LUT_COUNT;
    for (let i = 0; i < LUT_COUNT; i++) {
      const pIdx = (i - 3 + LUT_COUNT) % LUT_COUNT;
      const nIdx = (i + 3) % LUT_COUNT;
      const pt = this.samples[pIdx].tangent;
      const nt = this.samples[nIdx].tangent;
      prevTan.set(pt.x, 0, pt.z).normalize();
      nextTan.set(nt.x, 0, nt.z).normalize();
      const crossY = prevTan.z * nextTan.x - prevTan.x * nextTan.z;
      this.samples[i].curvature = crossY / (6 * ds);
    }

    // Build 2D spatial hash grid for O(1) sampleAt(x, z)
    for (let i = 0; i < LUT_COUNT; i++) {
      const pt = this.samples[i].point;
      const gx = Math.floor(pt.x / GRID_CELL_SIZE);
      const gz = Math.floor(pt.z / GRID_CELL_SIZE);
      // Register into 3x3 neighborhood so boundary queries always hit
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const key = this.cellKey(gx + dx, gz + dz);
          let bucket = this.grid.get(key);
          if (!bucket) {
            bucket = [];
            this.grid.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }

    // Checkpoints (6 evenly spaced gates around the circuit)
    const cpCount = 6;
    for (let c = 1; c <= cpCount; c++) {
      const s = (c / (cpCount + 1)) * this.totalLength;
      this.checkpoints.push(this.sampleByDistance(s));
    }

    // Speed Traps at iconic high-speed sections
    const trapConfigs: { id: string; name: string; frac: number; targetKmh: number }[] = [
      { id: 'trap_downtown', name: 'Downtown Straight', frac: 0.06, targetKmh: 255 },
      { id: 'trap_harbor', name: 'Harbor Exit', frac: 0.36, targetKmh: 210 },
      { id: 'trap_tunnel', name: 'Neon Tunnel', frac: 0.54, targetKmh: 285 },
      { id: 'trap_bayfront', name: 'Bayfront Sprint', frac: 0.91, targetKmh: 235 }
    ];
    for (const cfg of trapConfigs) {
      const smp = this.sampleByDistance(cfg.frac * this.totalLength);
      this.speedTraps.push({
        id: cfg.id,
        name: cfg.name,
        s: smp.s,
        point: { ...smp.point },
        tangent: { ...smp.tangent },
        right: { ...smp.right },
        targetKmh: cfg.targetKmh
      });
    }

    // Minimap polyline (200 points)
    const mapStep = Math.floor(LUT_COUNT / 200);
    for (let i = 0; i < LUT_COUNT; i += mapStep) {
      const p = this.samples[i].point;
      this.minimapPoints.push({ x: p.x, z: p.z });
    }
  }

  private cellKey(gx: number, gz: number): number {
    // Pack signed integer grid coords into a safe 53-bit integer key
    return (gx + 1024) * 2048 + (gz + 1024);
  }

  getTotalLength(): number {
    return this.totalLength;
  }

  getSamples(): readonly TrackSample[] {
    return this.samples;
  }

  getCheckpoints(): TrackSample[] {
    return this.checkpoints;
  }

  getSpeedTraps(): SpeedTrap[] {
    return this.speedTraps;
  }

  getMinimapPoints(): { x: number; z: number }[] {
    return this.minimapPoints;
  }

  sampleByDistance(s: number): TrackSample {
    const wrapped = ((s % this.totalLength) + this.totalLength) % this.totalLength;
    const fIdx = (wrapped / this.totalLength) * LUT_COUNT;
    const i0 = Math.floor(fIdx) % LUT_COUNT;
    return this.samples[i0];
  }

  sampleAt(x: number, z: number): TrackSample {
    const gx = Math.floor(x / GRID_CELL_SIZE);
    const gz = Math.floor(z / GRID_CELL_SIZE);
    const bucket = this.grid.get(this.cellKey(gx, gz));

    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (bucket && bucket.length > 0) {
      for (let i = 0; i < bucket.length; i++) {
        const idx = bucket[i];
        const pt = this.samples[idx].point;
        const dx = x - pt.x;
        const dz = z - pt.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    // Fallback coarse scan if far outside the road corridor
    if (bestDistSq === Infinity) {
      for (let i = 0; i < LUT_COUNT; i += 4) {
        const pt = this.samples[i].point;
        const dx = x - pt.x;
        const dz = z - pt.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      // Refine locally around best coarse hit
      const base = bestIdx;
      for (let offset = -4; offset <= 4; offset++) {
        const idx = (base + offset + LUT_COUNT) % LUT_COUNT;
        const pt = this.samples[idx].point;
        const dx = x - pt.x;
        const dz = z - pt.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    const base = this.samples[bestIdx];
    const dx = x - base.point.x;
    const dz = z - base.point.z;
    const lateralOffset = dx * base.right.x + dz * base.right.z;
    const absLat = Math.abs(lateralOffset);

    let surface: TrackSample['surface'] = 'asphalt';
    if (absLat > base.halfWidth + 0.35) {
      surface = 'offroad';
    } else if (absLat > base.halfWidth - 0.9) {
      surface = 'curb';
    }

    const distToWall = base.halfWidth + 1.2 - absLat;

    return {
      s: base.s,
      t: base.t,
      point: base.point,
      tangent: base.tangent,
      right: base.right,
      normal: base.normal,
      lateralOffset,
      halfWidth: base.halfWidth,
      curvature: base.curvature,
      surface,
      inTunnel: base.inTunnel,
      distToWall
    };
  }

  getStartGrid(
    count: number
  ): { x: number; y: number; z: number; yaw: number; s: number }[] {
    const grid: { x: number; y: number; z: number; yaw: number; s: number }[] = [];
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / 2);
      const col = i % 2;
      const s = this.totalLength - 12 - row * 10;
      const smp = this.sampleByDistance(s);
      const lat = col === 0 ? -3.4 : 3.4;
      const yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);

      grid.push({
        x: smp.point.x + smp.right.x * lat,
        y: smp.point.y,
        z: smp.point.z + smp.right.z * lat,
        yaw,
        s: smp.s
      });
    }
    return grid;
  }
}
