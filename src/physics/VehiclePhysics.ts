import { getEffectiveSpec, interpolateTorque } from '../data/cars';
import {
  CarSpec,
  CarTuning,
  CarUpgrades,
  ControlInput,
  GameSettings,
  TrackSample,
  VehicleState,
  WheelRuntime
} from '../types/game';

const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 8;
const GRAVITY = 9.81;
const AIR_DENSITY = 1.225;
const WHEEL_RADIUS = 0.34;
const FRONTAL_AREA = 2.1;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function moveTowards(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function createEmptyWheel(): WheelRuntime {
  return {
    compression: 0.5,
    spinAngle: 0,
    steerAngle: 0,
    slipRatio: 0,
    slipAngle: 0,
    load: 3000,
    onGround: true,
    skidIntensity: 0,
    worldPos: { x: 0, y: 0, z: 0 }
  };
}

function pacejkaLateral(slipAngleRad: number, loadN: number, mu: number): number {
  const B = 10.5;
  const C = 1.45;
  const D = mu * loadN;
  const E = -0.35;
  const x = B * slipAngleRad;
  return D * Math.sin(C * Math.atan(x - E * (x - Math.atan(x))));
}

export class VehiclePhysics {
  private baseSpec: CarSpec;
  private effSpec: CarSpec;
  private upgrades: CarUpgrades;
  private tuning: CarTuning;
  private settings: GameSettings;

  private accumulator = 0;
  private prevShiftUp = false;
  private prevShiftDown = false;
  private prevThrottle = 0;

  private pitchVel = 0;
  private rollVel = 0;
  private heaveVel = 0;

  private longAccel = 0;
  private latAccel = 0;
  private driftScoreAccum = 0;

  private readonly _scrapePoint = { x: 0, y: 0, z: 0 };
  private state: VehicleState;

  constructor(
    spec: CarSpec,
    upgrades: CarUpgrades,
    tuning: CarTuning,
    settings: GameSettings
  ) {
    this.baseSpec = spec;
    this.upgrades = { ...upgrades };
    this.tuning = { ...tuning };
    this.settings = { ...settings };
    this.effSpec = getEffectiveSpec(spec, upgrades, tuning);

    this.state = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      yawRate: 0,
      pitch: 0,
      roll: 0,
      heave: 0,
      speedKmh: 0,
      localVx: 0,
      localVz: 0,
      rpm: this.effSpec.idleRpm,
      gear: 1,
      shifting: false,
      shiftTimer: 0,
      turboPsi: 0,
      nitro: 100,
      nitroActive: false,
      throttle: 0,
      brake: 0,
      handbrake: 0,
      steerAngle: 0,
      brakeLight: false,
      backfireTimer: 0,
      driftAngleDeg: 0,
      isDrifting: false,
      currentDriftScore: 0,
      driftMultiplier: 1,
      driftChainTime: 0,
      totalDriftScore: 0,
      offRoad: false,
      wallScrapeIntensity: 0,
      wallScrapePoint: null,
      wheels: [
        createEmptyWheel(),
        createEmptyWheel(),
        createEmptyWheel(),
        createEmptyWheel()
      ]
    };
  }

  public applyConfig(
    spec: CarSpec,
    upgrades: CarUpgrades,
    tuning: CarTuning,
    settings: GameSettings
  ): void {
    this.baseSpec = spec;
    this.upgrades = { ...upgrades };
    this.tuning = { ...tuning };
    this.settings = { ...settings };
    this.effSpec = getEffectiveSpec(spec, upgrades, tuning);
    if (this.state.gear > this.effSpec.gearRatios.length) {
      this.state.gear = this.effSpec.gearRatios.length;
    }
    this.state.rpm = clamp(this.state.rpm, this.effSpec.idleRpm, this.effSpec.maxRpm);
  }

  public reset(x: number, y: number, z: number, yaw: number): void {
    this.accumulator = 0;
    this.prevShiftUp = false;
    this.prevShiftDown = false;
    this.prevThrottle = 0;
    this.pitchVel = 0;
    this.rollVel = 0;
    this.heaveVel = 0;
    this.longAccel = 0;
    this.latAccel = 0;
    this.driftScoreAccum = 0;

    const s = this.state;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = 0;
    s.vy = 0;
    s.vz = 0;
    s.yaw = yaw;
    s.yawRate = 0;
    s.pitch = 0;
    s.roll = 0;
    s.heave = 0;
    s.speedKmh = 0;
    s.localVx = 0;
    s.localVz = 0;
    s.rpm = this.effSpec.idleRpm;
    s.gear = 1;
    s.shifting = false;
    s.shiftTimer = 0;
    s.turboPsi = 0;
    s.nitro = 100;
    s.nitroActive = false;
    s.throttle = 0;
    s.brake = 0;
    s.handbrake = 0;
    s.steerAngle = 0;
    s.brakeLight = false;
    s.backfireTimer = 0;
    s.driftAngleDeg = 0;
    s.isDrifting = false;
    s.currentDriftScore = 0;
    s.driftMultiplier = 1;
    s.driftChainTime = 0;
    s.offRoad = false;
    s.wallScrapeIntensity = 0;
    s.wallScrapePoint = null;

    this.updateWheelPositions();
  }

  public getState(): VehicleState {
    return this.state;
  }

  public step(
    dt: number,
    input: ControlInput,
    sampleTrack: (x: number, z: number) => TrackSample
  ): VehicleState {
    const clampedDt = clamp(dt, 0, MAX_FRAME_DT);
    this.accumulator += clampedDt;

    // Edge-trigger manual shifts once per frame
    const shiftUpEdge = input.shiftUp && !this.prevShiftUp;
    const shiftDownEdge = input.shiftDown && !this.prevShiftDown;
    this.prevShiftUp = input.shiftUp;
    this.prevShiftDown = input.shiftDown;

    if (this.settings.manualTransmission) {
      if (shiftUpEdge && this.state.gear < this.effSpec.gearRatios.length) {
        this.triggerShift(this.state.gear + 1);
      } else if (shiftDownEdge && this.state.gear > 0) {
        this.triggerShift(this.state.gear - 1);
      }
    }

    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this.substep(FIXED_DT, input, sampleTrack);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps >= MAX_SUBSTEPS) {
      this.accumulator = 0;
    }

    return this.state;
  }

  private triggerShift(targetGear: number): void {
    const s = this.state;
    if (targetGear === s.gear) return;
    const isUpshift = targetGear > s.gear;
    s.gear = targetGear;
    s.shifting = true;
    s.shiftTimer = this.effSpec.shiftTime;
    if (isUpshift && s.rpm > this.effSpec.redlineRpm * 0.78) {
      s.backfireTimer = 0.16;
    }
  }

  private substep(
    dt: number,
    input: ControlInput,
    sampleTrack: (x: number, z: number) => TrackSample
  ): void {
    const s = this.state;
    const spec = this.effSpec;
    const assist = this.settings.assistPreset;

    const throttle = clamp(input.throttle, 0, 1);
    const brake = clamp(input.brake, 0, 1);
    const handbrake = clamp(input.handbrake, 0, 1);
    const steerInput = clamp(input.steer, -1, 1);

    s.throttle = throttle;
    s.brake = brake;
    s.handbrake = handbrake;
    s.brakeLight = brake > 0.08 || handbrake > 0.15;
    if (s.backfireTimer > 0) {
      s.backfireTimer = Math.max(0, s.backfireTimer - dt);
    }

    // Three.js rotation.y = yaw: forward = (-sin(yaw), 0, -cos(yaw)), right = (cos(yaw), 0, -sin(yaw))
    const sinY = Math.sin(s.yaw);
    const cosY = Math.cos(s.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const localVx = s.vx * rightX + s.vz * rightZ;
    const localVz = s.vx * fwdX + s.vz * fwdZ;
    s.localVx = localVx;
    s.localVz = localVz;

    const speedMs = Math.hypot(s.vx, s.vz);
    s.speedKmh = speedMs * 3.6;

    // Sample track at current position
    const sample = sampleTrack(s.x, s.z);
    s.offRoad = sample.surface === 'offroad';
    const surfaceGrip =
      sample.surface === 'asphalt'
        ? 1.0
        : sample.surface === 'curb'
          ? 0.94
          : 0.62;

    // Drift angle (deg)
    const driftAngleRad =
      speedMs > 1.5 ? Math.atan2(localVx, Math.max(1.5, Math.abs(localVz))) : 0;
    s.driftAngleDeg = driftAngleRad * (180 / Math.PI);

    // Speed-sensitive steering limit + Forza Simcade Assist Layer
    const speedSteerAtten =
      assist === 'arcade'
        ? 1 / (1 + Math.pow(speedMs / 28, 1.35))
        : assist === 'sport'
          ? 1 / (1 + Math.pow(speedMs / 34, 1.3))
          : 1 / (1 + Math.pow(speedMs / 45, 1.25));

    const maxSteer = spec.maxSteerAngle * Math.max(0.24, speedSteerAtten);
    let targetSteer = steerInput * maxSteer;

    // Smooth counter-steer stabilization during high slip angles
    // Note: localVx < 0 (sliding left) means car nose is to the right; counter-steer is LEFT (steer < 0).
    // localVx > 0 (sliding right) means car nose is to the left; counter-steer is RIGHT (steer > 0).
    if (localVz > 4.0 && Math.abs(s.driftAngleDeg) > 10) {
      const counterAssistGain =
        assist === 'arcade' ? 0.62 : assist === 'sport' ? 0.42 : 0.14;
      const desiredCounter = clamp(driftAngleRad * 0.85, -maxSteer, maxSteer);
      const blend =
        counterAssistGain * clamp((Math.abs(s.driftAngleDeg) - 10) / 28, 0, 1);
      targetSteer = targetSteer * (1 - blend * 0.55) + desiredCounter * blend;
    }

    const steerRate =
      Math.sign(targetSteer) !== Math.sign(s.steerAngle) ? 6.5 : 4.2;
    s.steerAngle = moveTowards(s.steerAngle, targetSteer, steerRate * dt);

    // Shift timer
    if (s.shifting) {
      s.shiftTimer -= dt;
      if (s.shiftTimer <= 0) {
        s.shifting = false;
        s.shiftTimer = 0;
      }
    }

    // Auto transmission & reverse logic
    if (!this.settings.manualTransmission) {
      if (s.gear === 1 && localVz < 1.5 && brake > 0.25 && throttle < 0.1) {
        this.triggerShift(0);
      } else if (s.gear === 0 && throttle > 0.2 && localVz > -2.0) {
        this.triggerShift(1);
      }
    }

    // Engine RPM from wheel speed
    const numGears = spec.gearRatios.length;
    const activeGearRatio =
      s.gear === 0
        ? -3.4
        : spec.gearRatios[clamp(s.gear - 1, 0, numGears - 1)];
    const totalRatio = Math.abs(activeGearRatio) * spec.finalDrive;
    const wheelOmega = localVz / WHEEL_RADIUS;
    const coupledRpm =
      Math.abs((wheelOmega * 60) / (2 * Math.PI)) * totalRatio;

    const freeRevTarget =
      spec.idleRpm + throttle * (spec.redlineRpm - spec.idleRpm) * 0.92;
    const targetRpm =
      s.shifting || speedMs < 2.0
        ? Math.max(coupledRpm, freeRevTarget)
        : Math.max(spec.idleRpm, coupledRpm);

    s.rpm = clamp(
      moveTowards(s.rpm, targetRpm, (s.shifting ? 11000 : 16000) * dt),
      spec.idleRpm,
      spec.maxRpm
    );

    // Auto upshift / downshift
    if (!this.settings.manualTransmission && !s.shifting && s.gear >= 1) {
      if (s.rpm > spec.redlineRpm * 0.94 && s.gear < numGears && throttle > 0.25) {
        this.triggerShift(s.gear + 1);
      } else if (s.rpm < spec.redlineRpm * 0.46 && s.gear > 1) {
        this.triggerShift(s.gear - 1);
      }
    }

    // Turbo PSI boost lag & blow-off
    if (spec.turboMaxPsi > 0) {
      const rpmSpool = clamp(
        (s.rpm - spec.idleRpm) / Math.max(1, spec.redlineRpm - spec.idleRpm),
        0,
        1
      );
      const targetPsi = throttle * rpmSpool * spec.turboMaxPsi;
      const psiRate = targetPsi > s.turboPsi ? 24 : 45;
      s.turboPsi = moveTowards(s.turboPsi, targetPsi, psiRate * dt);
      if (this.prevThrottle > 0.65 && throttle < 0.15 && s.turboPsi > 7) {
        s.backfireTimer = Math.max(s.backfireTimer, 0.14);
      }
    } else {
      s.turboPsi = 0;
    }
    this.prevThrottle = throttle;

    // NOS boost
    const nitroDrainRate = Math.max(12, 22 - this.upgrades.nitrous * 1.8);
    const nitroPassiveRegen = 2.4 + this.upgrades.nitrous * 1.1;
    s.nitroActive =
      input.nitro > 0.5 && s.nitro > 1.0 && throttle > 0.2 && s.gear >= 1;
    if (s.nitroActive) {
      s.nitro = Math.max(0, s.nitro - nitroDrainRate * dt);
    } else {
      s.nitro = Math.min(100, s.nitro + nitroPassiveRegen * dt);
    }

    // Engine drive force
    const revLimiterCut = s.rpm >= spec.maxRpm * 0.99 ? 0.15 : 1.0;
    const shiftTorqueCut = s.shifting ? 0.18 : 1.0;
    const turboBoostMult =
      spec.turboMaxPsi > 0 ? 0.88 + 0.16 * (s.turboPsi / Math.max(1, spec.turboMaxPsi)) : 1.0;
    const nosMult = s.nitroActive ? 1.45 : 1.0;

    const engineTorque =
      interpolateTorque(spec.torqueCurve, s.rpm) *
      throttle *
      revLimiterCut *
      shiftTorqueCut *
      turboBoostMult *
      nosMult;

    let totalDriveForce =
      (engineTorque * activeGearRatio * spec.finalDrive * 0.9) / WHEEL_RADIUS;

    if (s.gear === 0) {
      // Reverse torque is positive throttle driving backward (-localVz)
      totalDriveForce =
        -(
          interpolateTorque(spec.torqueCurve, s.rpm) *
          throttle *
          3.4 *
          spec.finalDrive *
          0.85
        ) / WHEEL_RADIUS;
    }

    // 4-wheel vertical load with weight transfer + aero downforce
    const wheelbase = spec.body.wheelbase;
    const trackWidth = spec.body.trackWidth;
    const lf = wheelbase * (1 - spec.frontWeightBias);
    const lr = wheelbase * spec.frontWeightBias;

    const staticWeight = spec.massKg * GRAVITY;
    const downforce =
      0.5 * AIR_DENSITY * spec.downforceCoeff * FRONTAL_AREA * speedMs * speedMs;

    const dFzLong = (this.longAccel * spec.massKg * spec.cgHeight) / wheelbase;
    const dFzLat = (this.latAccel * spec.massKg * spec.cgHeight) / trackWidth;

    const frontAxleLoad = Math.max(
      400,
      staticWeight * spec.frontWeightBias + downforce * 0.42 - dFzLong
    );
    const rearAxleLoad = Math.max(
      400,
      staticWeight * (1 - spec.frontWeightBias) + downforce * 0.58 + dFzLong
    );

    const loadFL = Math.max(200, frontAxleLoad * 0.5 - dFzLat * 0.5);
    const loadFR = Math.max(200, frontAxleLoad * 0.5 + dFzLat * 0.5);
    const loadRL = Math.max(200, rearAxleLoad * 0.5 - dFzLat * 0.5);
    const loadRR = Math.max(200, rearAxleLoad * 0.5 + dFzLat * 0.5);

    // Drivetrain torque split
    let frontDriveSplit = 0;
    if (spec.drivetrain === 'FWD') frontDriveSplit = 1;
    else if (spec.drivetrain === 'AWD') frontDriveSplit = spec.awdFrontSplit;
    const rearDriveSplit = 1 - frontDriveSplit;

    let frontDriveForce = totalDriveForce * frontDriveSplit;
    let rearDriveForce = totalDriveForce * rearDriveSplit;

    // Braking force
    const brakeDir = localVz >= 0 ? -1 : 1;
    const absFactor = this.settings.abs ? 0.96 : 1.0;
    const totalBrakeForce =
      brake > 0.01 && !(s.gear === 0 && throttle > 0.05)
        ? brake * spec.brakeForce * absFactor * brakeDir
        : 0;
    const frontBrakeForce = totalBrakeForce * this.tuning.brakeBalance;
    const rearBrakeForce =
      totalBrakeForce * (1 - this.tuning.brakeBalance) +
      handbrake * spec.brakeForce * 0.65 * brakeDir;

    // Combine longitudinal forces per axle
    let fxFront = frontDriveForce + (Math.abs(localVz) > 0.2 ? frontBrakeForce : 0);
    let fxRear = rearDriveForce + (Math.abs(localVz) > 0.2 ? rearBrakeForce : 0);

    // TCS (Traction Control System)
    const muBase = spec.tireGrip * surfaceGrip;
    if (this.settings.tcs && throttle > 0.2 && handbrake < 0.1) {
      const maxFrontTraction = frontAxleLoad * muBase * 0.98;
      const maxRearTraction = rearAxleLoad * muBase * 0.98;
      if (Math.abs(fxFront) > maxFrontTraction) {
        fxFront = Math.sign(fxFront) * maxFrontTraction;
      }
      if (Math.abs(fxRear) > maxRearTraction) {
        fxRear = Math.sign(fxRear) * maxRearTraction;
      }
    }

    // Lateral slip angles at front and rear axles
    // Positive right-hand yawRate turns nose left => front axle moves -lf*yawRate along +right
    const vFrontRight = localVx - lf * s.yawRate;
    const vRearRight = localVx + lr * s.yawRate;

    const delta = s.steerAngle;
    const cosD = Math.cos(delta);
    const sinD = Math.sin(delta);

    const vFrontWheelFwd = localVz * cosD + vFrontRight * sinD;
    const vFrontWheelLat = -localVz * sinD + vFrontRight * cosD;

    const minSpeedForSlip = 1.8;
    const alphaFront =
      speedMs > minSpeedForSlip
        ? Math.atan2(vFrontWheelLat, Math.max(minSpeedForSlip, Math.abs(vFrontWheelFwd)))
        : 0;
    const alphaRear =
      speedMs > minSpeedForSlip
        ? Math.atan2(vRearRight, Math.max(minSpeedForSlip, Math.abs(localVz)))
        : 0;

    // Rear lateral grip modulation (handbrake + drift blend)
    const driftBlend = clamp((Math.abs(s.driftAngleDeg) - 10) / 25, 0, 1);
    const rearDriftGripMult =
      1 - driftBlend * (1 - spec.driftGripRatio);
    const handbrakeRearMult = 1 - handbrake * 0.68; // ~0.32 when handbrake = 1
    const muFront = muBase;
    const muRear = muBase * rearDriftGripMult * handbrakeRearMult;

    // Pacejka lateral tire forces (opposing slip velocity)
    let fyFrontWheel = -pacejkaLateral(alphaFront, frontAxleLoad, muFront);
    let fyRear = -pacejkaLateral(alphaRear, rearAxleLoad, muRear);

    // Friction circle clamping per axle
    const maxFricFront = muFront * frontAxleLoad;
    const magFront = Math.hypot(fxFront, fyFrontWheel);
    if (magFront > maxFricFront && magFront > 1) {
      const scale = maxFricFront / magFront;
      fxFront *= scale;
      fyFrontWheel *= scale;
    }

    const maxFricRear = muRear * rearAxleLoad;
    const magRear = Math.hypot(fxRear, fyRear);
    if (magRear > maxFricRear && magRear > 1) {
      const scale = maxFricRear / magRear;
      fxRear *= scale;
      fyRear *= scale;
    }

    // Rotate front wheel forces into car local frame
    const localFxFront = fxFront * cosD - fyFrontWheel * sinD;
    const localFyFront = fxFront * sinD + fyFrontWheel * cosD;

    // Aerodynamic drag & rolling resistance
    const dragForce =
      0.5 * AIR_DENSITY * spec.dragCoeff * FRONTAL_AREA * speedMs * speedMs;
    const rollingResist =
      (s.offRoad ? 0.065 : 0.014) * staticWeight +
      (brake > 0.1 && Math.abs(localVz) < 0.8 ? 8000 : 0);

    const dragFwd = speedMs > 0.1 ? -(localVz / speedMs) * (dragForce + rollingResist) : 0;
    const dragRight = speedMs > 0.1 ? -(localVx / speedMs) * dragForce : 0;

    const totalLocalFwd = localFxFront + fxRear + dragFwd;
    const totalLocalRight = localFyFront + fyRear + dragRight;

    // Yaw moment + Forza Simcade drift stability damping
    const Iz =
      spec.massKg * (wheelbase * wheelbase * 0.28 + trackWidth * trackWidth * 0.12);
    let yawTorque = -lf * localFyFront + lr * fyRear;

    // Gentle speed-proportional yaw damping + spinout prevention in arcade/sport
    const yawDamp =
      assist === 'arcade' ? 2800 : assist === 'sport' ? 1900 : 950;
    yawTorque -= s.yawRate * yawDamp;

    if (assist !== 'sim' && Math.abs(s.driftAngleDeg) > 46 && speedMs > 8) {
      const excessDeg = Math.abs(s.driftAngleDeg) - 46;
      const saveTorque =
        Math.sign(s.driftAngleDeg) *
        excessDeg *
        (assist === 'arcade' ? 320 : 180);
      yawTorque += saveTorque;
    }

    // Integrate linear & angular velocities
    const prevLocalVx = localVx;
    const prevLocalVz = localVz;

    const worldFx = totalLocalFwd * fwdX + totalLocalRight * rightX;
    const worldFz = totalLocalFwd * fwdZ + totalLocalRight * rightZ;

    s.vx += (worldFx / spec.massKg) * dt;
    s.vz += (worldFz / spec.massKg) * dt;
    s.yawRate += (yawTorque / Iz) * dt;

    // Low-speed stop settle
    if (speedMs < 0.35 && throttle < 0.05 && brake > 0.1) {
      s.vx *= 0.85;
      s.vz *= 0.85;
      s.yawRate *= 0.8;
    }

    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.yaw += s.yawRate * dt;

    // Update accelerations for weight transfer & visual body roll/pitch
    const newLocalVx = s.vx * rightX + s.vz * rightZ;
    const newLocalVz = s.vx * fwdX + s.vz * fwdZ;
    this.longAccel = clamp((newLocalVz - prevLocalVz) / dt, -25, 25);
    this.latAccel = clamp((newLocalVx - prevLocalVx) / dt + s.yawRate * newLocalVz, -28, 28);

    // Track surface height & guardrail wall collision
    const postSample = sampleTrack(s.x, s.z);
    s.y = postSample.point.y;
    s.vy = 0;

    const wallLimit = postSample.halfWidth - 1.1;
    if (Math.abs(postSample.lateralOffset) > wallLimit) {
      const side = Math.sign(postSample.lateralOffset);
      const penetration = Math.abs(postSample.lateralOffset) - wallLimit;

      // Push gently back inside
      s.x -= postSample.right.x * side * penetration;
      s.z -= postSample.right.z * side * penetration;

      // Project outward normal velocity with low restitution (0.22)
      const vDotNormal =
        s.vx * postSample.right.x * side + s.vz * postSample.right.z * side;
      if (vDotNormal > 0) {
        const impulse = (1 + 0.22) * vDotNormal;
        s.vx -= postSample.right.x * side * impulse;
        s.vz -= postSample.right.z * side * impulse;
        s.yawRate *= 0.65;

        s.wallScrapeIntensity = clamp(vDotNormal / 10 + s.speedKmh / 240, 0.15, 1);
        this._scrapePoint.x = s.x + postSample.right.x * side * (trackWidth * 0.52);
        this._scrapePoint.y = s.y + 0.45;
        this._scrapePoint.z = s.z + postSample.right.z * side * (trackWidth * 0.52);
        s.wallScrapePoint = this._scrapePoint;

        // Hard wall hit resets unbanked drift score
        if (vDotNormal > 6.0 && s.currentDriftScore > 0) {
          s.currentDriftScore = 0;
          s.driftMultiplier = 1;
          s.driftChainTime = 0;
          this.driftScoreAccum = 0;
        }
      } else {
        s.wallScrapeIntensity = clamp(s.speedKmh / 260, 0.1, 0.5);
        this._scrapePoint.x = s.x + postSample.right.x * side * (trackWidth * 0.52);
        this._scrapePoint.y = s.y + 0.45;
        this._scrapePoint.z = s.z + postSample.right.z * side * (trackWidth * 0.52);
        s.wallScrapePoint = this._scrapePoint;
      }
    } else {
      s.wallScrapeIntensity = Math.max(0, s.wallScrapeIntensity - dt * 4);
      if (s.wallScrapeIntensity <= 0.01) {
        s.wallScrapeIntensity = 0;
        s.wallScrapePoint = null;
      }
    }

    // Drift scoring
    const absDrift = Math.abs(s.driftAngleDeg);
    if (s.speedKmh > 35 && absDrift > 13 && !s.offRoad) {
      s.isDrifting = true;
      s.driftChainTime = 1.6;
      const angleFactor = clamp(absDrift / 30, 0.4, 2.2);
      const speedFactor = clamp(s.speedKmh / 100, 0.4, 2.5);
      this.driftScoreAccum += dt * 420 * angleFactor * speedFactor;
      s.driftMultiplier = clamp(
        1 + Math.floor(this.driftScoreAccum / 1400) * 0.5,
        1,
        5
      );
      s.currentDriftScore = Math.round(this.driftScoreAccum * s.driftMultiplier);
      s.nitro = Math.min(100, s.nitro + dt * (5.5 + this.upgrades.nitrous * 1.4));
    } else {
      s.isDrifting = false;
      if (s.driftChainTime > 0) {
        s.driftChainTime -= dt;
        if (s.driftChainTime <= 0) {
          s.driftChainTime = 0;
          s.totalDriftScore += s.currentDriftScore;
          s.currentDriftScore = 0;
          s.driftMultiplier = 1;
          this.driftScoreAccum = 0;
        }
      }
    }

    // Visual spring-damper pitch, roll, heave
    const suspStiffNorm = spec.suspensionStiffness / 45000;
    const targetPitch = clamp(-this.longAccel * 0.0042 / suspStiffNorm, -0.09, 0.09);
    const targetRoll = clamp(this.latAccel * 0.0048 / suspStiffNorm, -0.11, 0.11);
    const targetHeave = clamp(-downforce / 95000, -0.06, 0.03);

    const kSpring = 85 * suspStiffNorm;
    const cDamp = 14;

    this.pitchVel += ((targetPitch - s.pitch) * kSpring - this.pitchVel * cDamp) * dt;
    this.rollVel += ((targetRoll - s.roll) * kSpring - this.rollVel * cDamp) * dt;
    this.heaveVel += ((targetHeave - s.heave) * kSpring - this.heaveVel * cDamp) * dt;

    s.pitch += this.pitchVel * dt;
    s.roll += this.rollVel * dt;
    s.heave += this.heaveVel * dt;

    // Update 4 WheelRuntime entries
    const wheelSpinDelta = (newLocalVz / WHEEL_RADIUS) * dt;
    const frontSkid = clamp((Math.abs(alphaFront) - 0.14) * 3.0, 0, 1);
    const rearSkid = clamp(
      Math.max((Math.abs(alphaRear) - 0.12) * 3.2, handbrake * (speedMs > 3 ? 0.9 : 0)),
      0,
      1
    );

    const loads = [loadFL, loadFR, loadRL, loadRR];
    const slipAngles = [alphaFront, alphaFront, alphaRear, alphaRear];
    const skids = [frontSkid, frontSkid, rearSkid, rearSkid];
    const steers = [s.steerAngle, s.steerAngle, 0, 0];

    for (let i = 0; i < 4; i++) {
      const w = s.wheels[i];
      w.load = loads[i];
      w.compression = clamp(loads[i] / (staticWeight * 0.65), 0.1, 1.0);
      w.spinAngle = (w.spinAngle + wheelSpinDelta) % (Math.PI * 2);
      w.steerAngle = steers[i];
      w.slipAngle = slipAngles[i];
      w.slipRatio = throttle > 0.5 && i >= 2 ? 0.15 : 0;
      w.onGround = true;
      w.skidIntensity = skids[i];
    }

    this.updateWheelPositions();
  }

  private updateWheelPositions(): void {
    const s = this.state;
    const halfTrack = this.effSpec.body.trackWidth * 0.5;
    const lf = this.effSpec.body.wheelbase * (1 - this.effSpec.frontWeightBias);
    const lr = this.effSpec.body.wheelbase * this.effSpec.frontWeightBias;

    const sinY = Math.sin(s.yaw);
    const cosY = Math.cos(s.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    // FL, FR, RL, RR
    const longOffsets = [lf, lf, -lr, -lr];
    const latOffsets = [-halfTrack, halfTrack, -halfTrack, halfTrack];

    for (let i = 0; i < 4; i++) {
      const wp = s.wheels[i].worldPos;
      wp.x = s.x + fwdX * longOffsets[i] + rightX * latOffsets[i];
      wp.y = s.y + WHEEL_RADIUS;
      wp.z = s.z + fwdZ * longOffsets[i] + rightZ * latOffsets[i];
    }
  }
}
