import {
  createDefaultTuning,
  createDefaultUpgrades
} from '../data/cars';
import { VehiclePhysics } from '../physics/VehiclePhysics';
import {
  CarSpec,
  CarVisuals,
  ControlInput,
  GameSettings,
  TrackSample,
  VehicleState
} from '../types/game';

export interface ITrackPath {
  getTotalLength(): number;
  sampleByDistance(s: number): TrackSample;
  sampleAt(x: number, z: number): TrackSample;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

const AI_SETTINGS: GameSettings = {
  quality: 'medium',
  steeringMode: 'buttons',
  assistPreset: 'sport',
  abs: true,
  tcs: true,
  manualTransmission: false,
  units: 'kmh',
  masterVolume: 0,
  engineVolume: 0,
  sfxVolume: 0,
  showTouchControls: 'off'
};

export class AIRacer {
  public id: string;
  public name: string;
  public spec: CarSpec;
  public visuals: CarVisuals;
  public physics: VehiclePhysics;
  public lap = 0;
  public progressS = 0;
  public totalProgress = 0;
  public finished = false;
  public finishTimeMs = 0;
  public skill: number;

  private laneOffset = 0;
  private targetLaneOffset = 0;
  private prevS = 0;
  private readonly input: ControlInput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    nitro: 0,
    shiftUp: false,
    shiftDown: false,
    reset: false
  };

  constructor(
    id: string,
    name: string,
    spec: CarSpec,
    visuals: CarVisuals,
    skill: number
  ) {
    this.id = id;
    this.name = name;
    this.spec = spec;
    this.visuals = visuals;
    this.skill = clamp(skill, 0.5, 1.15);

    const upgrades = createDefaultUpgrades();
    const tuning = createDefaultTuning();
    this.physics = new VehiclePhysics(spec, upgrades, tuning, AI_SETTINGS);
  }

  public reset(
    x: number,
    y: number,
    z: number,
    yaw: number,
    startS: number
  ): void {
    this.physics.reset(x, y, z, yaw);
    this.lap = 0;
    this.progressS = startS;
    this.prevS = startS;
    this.totalProgress = startS;
    this.finished = false;
    this.finishTimeMs = 0;
    this.laneOffset = 0;
    this.targetLaneOffset = 0;
  }

  public update(
    dt: number,
    track: ITrackPath,
    playerTotalProgress: number,
    allPositions: { x: number; z: number; id: string }[]
  ): VehicleState {
    const state = this.physics.getState();
    const totalLen = Math.max(1, track.getTotalLength());
    const currentSample = track.sampleAt(state.x, state.z);
    const newS = currentSample.s;

    // Clean lap wrap detection across s = 0 start/finish line
    if (this.prevS > totalLen * 0.75 && newS < totalLen * 0.25) {
      this.lap += 1;
    } else if (this.prevS < totalLen * 0.25 && newS > totalLen * 0.75) {
      this.lap -= 1;
    }
    this.prevS = newS;
    this.progressS = newS;
    this.totalProgress = this.lap * totalLen + this.progressS;

    // Subtle fair rubberbanding (±8%)
    const gapMeters = playerTotalProgress - this.totalProgress;
    const rubberMult = clamp(1 + gapMeters / 1600, 0.92, 1.08);
    const effectiveSkill = this.skill * rubberMult;

    // Smooth lane-offset overtaking
    const maxSafeLane = Math.max(1.5, currentSample.halfWidth - 2.6);
    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let desiredLane = 0;
    let closestAheadDist = 26;

    for (let i = 0; i < allPositions.length; i++) {
      const other = allPositions[i];
      if (other.id === this.id) continue;
      const dx = other.x - state.x;
      const dz = other.z - state.z;
      const ahead = dx * fwdX + dz * fwdZ;
      const lateral = dx * rightX + dz * rightZ;

      if (ahead > -2.5 && ahead < closestAheadDist && Math.abs(lateral) < 3.4) {
        closestAheadDist = ahead;
        // Steer to the clearer side of the track relative to current lateralOffset
        if (currentSample.lateralOffset > 0) {
          desiredLane = -maxSafeLane * 0.65;
        } else if (currentSample.lateralOffset < 0) {
          desiredLane = maxSafeLane * 0.65;
        } else {
          desiredLane = lateral >= 0 ? -maxSafeLane * 0.6 : maxSafeLane * 0.6;
        }
      }
    }

    this.targetLaneOffset = clamp(desiredLane, -maxSafeLane, maxSafeLane);
    const laneBlend = clamp(dt * 2.2, 0, 1);
    this.laneOffset += (this.targetLaneOffset - this.laneOffset) * laneBlend;

    // Pure-pursuit look-ahead (18m - 45m)
    const speedMs = state.speedKmh / 3.6;
    const lookAhead = clamp(18 + speedMs * 0.48, 18, 45);
    const targetSample = track.sampleByDistance(
      (newS + lookAhead) % totalLen
    );

    const tx = targetSample.point.x + targetSample.right.x * this.laneOffset;
    const tz = targetSample.point.z + targetSample.right.z * this.laneOffset;

    const toTargetX = tx - state.x;
    const toTargetZ = tz - state.z;
    const localX = toTargetX * rightX + toTargetZ * rightZ;
    const localZ = toTargetX * fwdX + toTargetZ * fwdZ;

    const aimAngle =
      localZ >= 0
        ? Math.atan2(localX, Math.max(0.5, localZ))
        : Math.sign(localX || 1) * 1.2;

    const steerCmd = clamp(aimAngle * 2.1, -1, 1);

    // Curvature speed braking 50m - 110m ahead
    let maxFutureCurv = Math.abs(targetSample.curvature);
    const s50 = track.sampleByDistance((newS + 50) % totalLen);
    const s80 = track.sampleByDistance((newS + 80) % totalLen);
    const s110 = track.sampleByDistance((newS + 110) % totalLen);
    maxFutureCurv = Math.max(
      maxFutureCurv,
      Math.abs(s50.curvature),
      Math.abs(s80.curvature),
      Math.abs(s110.curvature)
    );

    // Safe cornering speed from lateral grip & curvature
    const cornerGrip = this.spec.tireGrip * 10.2 * effectiveSkill;
    const maxSafeSpeedMs =
      maxFutureCurv > 0.0025
        ? Math.sqrt(cornerGrip / maxFutureCurv)
        : 120;

    let throttleCmd = clamp(0.88 * effectiveSkill, 0.72, 1.0);
    let brakeCmd = 0;

    if (speedMs > maxSafeSpeedMs * 1.06) {
      const overspeed = (speedMs - maxSafeSpeedMs) / Math.max(8, maxSafeSpeedMs);
      brakeCmd = clamp(overspeed * 1.6, 0.15, 1.0);
      throttleCmd = 0;
    } else if (speedMs > maxSafeSpeedMs * 0.94) {
      throttleCmd *= 0.45;
    }

    // NOS on straights
    const onStraight =
      Math.abs(steerCmd) < 0.12 &&
      maxFutureCurv < 0.004 &&
      state.speedKmh > 90 &&
      state.nitro > 25 &&
      brakeCmd === 0;

    this.input.throttle = throttleCmd;
    this.input.brake = brakeCmd;
    this.input.steer = steerCmd;
    this.input.handbrake = 0;
    this.input.nitro = onStraight ? 1 : 0;

    return this.physics.step(dt, this.input, (x, z) => track.sampleAt(x, z));
  }
}
