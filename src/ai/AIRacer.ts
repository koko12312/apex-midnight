import {
  createDefaultTuning,
  createDefaultUpgrades,
  interpolateTorque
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

const US_RIGHT_LANE_OFFSET = 2.5;
const GRAVITY = 9.81;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function estimatePeakHp(spec: CarSpec): number {
  let peakHp = 100;
  for (let rpm = spec.idleRpm; rpm <= spec.redlineRpm; rpm += 250) {
    const tq =
      interpolateTorque(spec.torqueCurve, rpm) + spec.hybridTorqueNm * 0.72;
    const hp = (tq * rpm) / 7127;
    if (hp > peakHp) peakHp = hp;
  }
  return peakHp;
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

  private laneOffset = US_RIGHT_LANE_OFFSET;
  private targetLaneOffset = US_RIGHT_LANE_OFFSET;
  private prevS = 0;
  private readonly powerToWeight: number;
  private readonly maxBrakeDecel: number;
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

    const peakHp = estimatePeakHp(spec);
    this.powerToWeight = peakHp / Math.max(0.5, spec.massKg / 1000);
    // Tire-limited & brake-limited usable deceleration (m/s^2)
    const brakeLimited = spec.brakeForce / Math.max(600, spec.massKg);
    const tireLimited = spec.tireGrip * GRAVITY * 0.88;
    this.maxBrakeDecel = clamp(Math.min(brakeLimited, tireLimited), 7.5, 14.5);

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
    this.laneOffset = US_RIGHT_LANE_OFFSET;
    this.targetLaneOffset = US_RIGHT_LANE_OFFSET;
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

    const speedMs = state.speedKmh / 3.6;

    // Right-hand US lane preference (+2.5m baseline) with clean left-side overtaking
    const maxSafeLane = Math.max(1.5, currentSample.halfWidth - 2.4);
    const preferredCruiseLane = Math.min(US_RIGHT_LANE_OFFSET, maxSafeLane);

    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let desiredLane = preferredCruiseLane;
    let closestAheadDist = clamp(24 + speedMs * 0.35, 24, 44);

    for (let i = 0; i < allPositions.length; i++) {
      const other = allPositions[i];
      if (other.id === this.id) continue;
      const dx = other.x - state.x;
      const dz = other.z - state.z;
      const ahead = dx * fwdX + dz * fwdZ;
      const lateral = dx * rightX + dz * rightZ;

      if (ahead > -2.5 && ahead < closestAheadDist && Math.abs(lateral) < 3.4) {
        closestAheadDist = ahead;
        // Prefer US left-side pass when space exists; fall back to right-hand lane if blocker is far left
        const otherTrackLateral = currentSample.lateralOffset + lateral;
        const leftPassLane = otherTrackLateral - 3.6;
        const rightPassLane = otherTrackLateral + 3.6;
        if (leftPassLane >= -maxSafeLane) {
          desiredLane = leftPassLane;
        } else if (rightPassLane <= maxSafeLane) {
          desiredLane = rightPassLane;
        } else {
          desiredLane =
            otherTrackLateral >= 0 ? -maxSafeLane * 0.72 : maxSafeLane * 0.72;
        }
      }
    }

    this.targetLaneOffset = clamp(desiredLane, -maxSafeLane, maxSafeLane);
    const laneBlend = clamp(dt * 2.2, 0, 1);
    this.laneOffset += (this.targetLaneOffset - this.laneOffset) * laneBlend;

    // Pure-pursuit look-ahead scaled gracefully across 128 hp -> 903 hp speeds
    const lookAhead = clamp(16 + speedMs * 0.52, 16, 65);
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

    // Slightly calmer steering gain at hypercar speeds to prevent straight-line weave
    const steerGain = clamp(2.15 - speedMs * 0.0075, 1.35, 2.15);
    const steerCmd = clamp(aimAngle * steerGain, -1, 1);

    // Kinematic curvature & braking lookahead scaled to car speed and stopping power
    const usableDecel = this.maxBrakeDecel * clamp(effectiveSkill, 0.8, 1.08);
    // Include aero downforce grip contribution at high speed for supercars/hypercars
    const aeroGripBonus =
      (0.5 * 1.225 * this.spec.downforceCoeff * this.spec.frontalAreaM2 * speedMs * speedMs) /
      Math.max(1000, this.spec.massKg * GRAVITY);
    const cornerLatAccel =
      (this.spec.tireGrip + aeroGripBonus * 0.65) * 9.8 * effectiveSkill;

    const brakeHorizon = clamp(
      (speedMs * speedMs) / (2 * usableDecel) + 22,
      45,
      210
    );

    let maxFutureCurv = Math.abs(targetSample.curvature);
    let requiredEntrySpeed = 135;

    // Evaluate 4 lookahead stations along braking horizon
    for (let i = 1; i <= 4; i++) {
      const dist = lookAhead + (brakeHorizon - lookAhead) * (i * 0.25);
      const sampleAhead = track.sampleByDistance((newS + dist) % totalLen);
      const curv = Math.abs(sampleAhead.curvature);
      if (curv > maxFutureCurv) {
        maxFutureCurv = curv;
      }
      if (curv > 0.0022) {
        const vCorner = Math.sqrt(cornerLatAccel / curv);
        // Kinematics: max speed now that can still decelerate to vCorner in distance `dist`
        const brakeDist = Math.max(0, dist - 10);
        const vAllowedNow = Math.sqrt(
          vCorner * vCorner + 2 * usableDecel * brakeDist
        );
        if (vAllowedNow < requiredEntrySpeed) {
          requiredEntrySpeed = vAllowedNow;
        }
      }
    }

    // Also respect immediate corner speed at current look-ahead target
    if (Math.abs(targetSample.curvature) > 0.0022) {
      const vImmediate = Math.sqrt(
        cornerLatAccel / Math.abs(targetSample.curvature)
      );
      if (vImmediate < requiredEntrySpeed) {
        requiredEntrySpeed = vImmediate;
      }
    }

    let throttleCmd = clamp(0.9 * effectiveSkill, 0.74, 1.0);
    let brakeCmd = 0;

    if (speedMs > requiredEntrySpeed * 1.04) {
      const overspeed =
        (speedMs - requiredEntrySpeed) / Math.max(8, requiredEntrySpeed);
      brakeCmd = clamp(overspeed * 1.75, 0.14, 1.0);
      throttleCmd = 0;
    } else if (speedMs > requiredEntrySpeed * 0.94) {
      throttleCmd *= 0.45;
    }

    // High-power RWD corner-exit throttle modulation (keeps 903 hp P1 & 930 Turbo planted)
    if (
      brakeCmd === 0 &&
      this.spec.drivetrain === 'RWD' &&
      this.powerToWeight > 260
    ) {
      const powerFactor = clamp((this.powerToWeight - 260) / 380, 0, 1);
      const steerLoad = clamp((Math.abs(steerCmd) - 0.3) / 0.65, 0, 1);
      const slipLoad = clamp((Math.abs(state.driftAngleDeg) - 8) / 22, 0, 1);
      const modulation = Math.max(steerLoad * 0.38, slipLoad * 0.55) * powerFactor;
      throttleCmd *= 1 - modulation;
    }

    // NOS on straights
    const onStraight =
      Math.abs(steerCmd) < 0.12 &&
      maxFutureCurv < 0.0038 &&
      state.speedKmh > 85 &&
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
