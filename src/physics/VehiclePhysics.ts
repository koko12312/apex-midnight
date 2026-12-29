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
  private prevRearSlipRatio = 0;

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
    this.prevRearSlipRatio = 0;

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

    const wheelRadius = spec.wheelRadiusM;
    const frontalArea = spec.frontalAreaM2;
    const wheelbase = spec.body.wheelbase;
    const trackWidth = spec.body.trackWidth;
    // Distance from CG to front axle (a) and rear axle (b)
    const a = wheelbase * (1 - spec.frontWeightBias);
    const b = wheelbase * spec.frontWeightBias;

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

    // Engine RPM from wheel speed using exact wheelRadiusM
    const numGears = spec.gearRatios.length;
    const activeGearRatio =
      s.gear === 0
        ? -3.4
        : spec.gearRatios[clamp(s.gear - 1, 0, numGears - 1)];
    const totalRatio = Math.abs(activeGearRatio) * spec.finalDrive;
    const wheelOmega = localVz / wheelRadius;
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

    const rpmNorm = clamp(
      (s.rpm - spec.idleRpm) / Math.max(1, spec.redlineRpm - spec.idleRpm),
      0,
      1
    );
    const isNaturallyAspirated =
      spec.turboMaxPsi === 0 && spec.hybridTorqueNm === 0;

    // Authentic forced induction spooling using turboThresholdRpm & turboSpoolRate
    let turboBoostMult = 1.0;
    if (spec.turboMaxPsi > 0) {
      const rpmAboveIdle = Math.max(0, s.rpm - spec.idleRpm);
      const thresholdSpan = Math.max(400, spec.turboThresholdRpm - spec.idleRpm);
      const postThresholdSpan = Math.max(
        600,
        (spec.redlineRpm - spec.turboThresholdRpm) * 0.45
      );

      let spoolFactor: number;
      if (s.rpm < spec.turboThresholdRpm) {
        // Sub-threshold exhaust energy: low boost before threshold RPM
        const subNorm = clamp(rpmAboveIdle / thresholdSpan, 0, 1);
        spoolFactor = subNorm * subNorm * 0.18;
      } else {
        // Rapidly builds boost past turboThresholdRpm
        const onBoostNorm = clamp(
          (s.rpm - spec.turboThresholdRpm) / postThresholdSpan,
          0,
          1
        );
        spoolFactor = 0.18 + 0.82 * Math.pow(onBoostNorm, 0.78);
      }

      const targetPsi = throttle * spoolFactor * spec.turboMaxPsi;
      const spoolUpRate =
        spec.turboSpoolRate * spec.turboMaxPsi * (0.45 + 0.55 * spoolFactor);
      const blowOffRate = Math.max(35, spec.turboMaxPsi * 3.2);
      const psiRate = targetPsi > s.turboPsi ? spoolUpRate : blowOffRate;
      s.turboPsi = moveTowards(s.turboPsi, targetPsi, psiRate * dt);

      if (this.prevThrottle > 0.65 && throttle < 0.15 && s.turboPsi > 7) {
        s.backfireTimer = Math.max(s.backfireTimer, 0.14);
      }

      const boostFrac = s.turboPsi / Math.max(1, spec.turboMaxPsi);
      // Old-school low-spoolRate turbos (e.g. 930 K27) have deeper off-boost lag & harder hit
      const offBoostFloor = clamp(
        0.64 + (spec.turboSpoolRate - 2.0) * 0.035,
        0.64,
        0.84
      );
      turboBoostMult = offBoostFloor + (1.04 - offBoostFloor) * boostFrac;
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

    // Engine drive force: ICE + instant hybrid e-motor torque fill + crisp lift-off engine braking
    const revLimiterCut = s.rpm >= spec.maxRpm * 0.99 ? 0.15 : 1.0;
    const shiftTorqueCut = s.shifting ? 0.18 : 1.0;
    const nosMult = s.nitroActive ? 1.45 : 1.0;

    const baseCurveTorque = interpolateTorque(spec.torqueCurve, s.rpm);
    const iceTorque = baseCurveTorque * throttle * turboBoostMult;
    const hybridTorque =
      spec.hybridTorqueNm > 0
        ? spec.hybridTorqueNm * throttle * (1 - 0.35 * rpmNorm)
        : 0;

    let engineTorque =
      (iceTorque + hybridTorque) * revLimiterCut * shiftTorqueCut * nosMult;

    // Engine braking on lift-off: crisp on NA engines, also drives weight transfer on rear-engine cars
    if (throttle < 0.08 && s.gear >= 1 && !s.shifting && localVz > 2.0) {
      const liftFactor = 1 - throttle / 0.08;
      const engineBrakeRatio = isNaturallyAspirated ? 0.24 : 0.18;
      const rpmBrakeScale = 0.35 + 0.65 * rpmNorm;
      engineTorque -=
        baseCurveTorque * engineBrakeRatio * rpmBrakeScale * liftFactor;
    }

    let totalDriveForce =
      (engineTorque * activeGearRatio * spec.finalDrive * 0.9) / wheelRadius;

    if (s.gear === 0) {
      // Reverse torque is positive throttle driving backward (-localVz)
      const reverseTorque =
        (baseCurveTorque * throttle + hybridTorque) * 3.4 * spec.finalDrive * 0.85;
      totalDriveForce = -reverseTorque / wheelRadius;
    }

    // 4-wheel vertical load with weight transfer + aero downforce using frontalAreaM2
    const staticWeight = spec.massKg * GRAVITY;
    const downforce =
      0.5 * AIR_DENSITY * spec.downforceCoeff * frontalArea * speedMs * speedMs;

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

    const muBase = spec.tireGrip * surfaceGrip;

    // Dynamic ATTESA-style AWD torque split
    let frontDriveSplit = 0;
    if (spec.drivetrain === 'FWD') {
      frontDriveSplit = 1;
    } else if (spec.drivetrain === 'AWD') {
      const baseRearDemand =
        Math.abs(totalDriveForce) * (1 - spec.awdFrontSplit);
      const rearGripCap = Math.max(500, rearAxleLoad * muBase);
      const demandSlip = clamp((baseRearDemand / rearGripCap - 0.55) / 0.65, 0, 1);
      const effectiveRearSlip = clamp(
        Math.max(this.prevRearSlipRatio, demandSlip),
        0,
        1
      );
      const dynamicFrontShift = clamp(effectiveRearSlip * 0.15, 0, 0.15);
      frontDriveSplit = clamp(spec.awdFrontSplit + dynamicFrontShift, 0, 0.5);
    }
    const rearDriveSplit = 1 - frontDriveSplit;

    const frontDriveForce = totalDriveForce * frontDriveSplit;
    const rearDriveForce = totalDriveForce * rearDriveSplit;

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
    let fxFront =
      frontDriveForce + (Math.abs(localVz) > 0.2 ? frontBrakeForce : 0);
    let fxRear =
      rearDriveForce + (Math.abs(localVz) > 0.2 ? rearBrakeForce : 0);

    const fxFrontRaw = fxFront;
    const fxRearRaw = fxRear;

    // TCS (Traction Control System)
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
    // Positive right-hand yawRate turns nose left => front axle moves -a*yawRate along +right
    const vFrontRight = localVx - a * s.yawRate;
    const vRearRight = localVx + b * s.yawRate;

    const delta = s.steerAngle;
    const cosD = Math.cos(delta);
    const sinD = Math.sin(delta);

    const vFrontWheelFwd = localVz * cosD + vFrontRight * sinD;
    const vFrontWheelLat = -localVz * sinD + vFrontRight * cosD;

    const minSpeedForSlip = 1.8;
    const alphaFront =
      speedMs > minSpeedForSlip
        ? Math.atan2(
            vFrontWheelLat,
            Math.max(minSpeedForSlip, Math.abs(vFrontWheelFwd))
          )
        : 0;
    const alphaRear =
      speedMs > minSpeedForSlip
        ? Math.atan2(vRearRight, Math.max(minSpeedForSlip, Math.abs(localVz)))
        : 0;

    // Rear lateral grip modulation (handbrake + drift blend)
    const driftBlend = clamp((Math.abs(s.driftAngleDeg) - 10) / 25, 0, 1);
    const rearDriftGripMult = 1 - driftBlend * (1 - spec.driftGripRatio);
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

    // Track rear & front longitudinal slip ratio for ATTESA AWD and wheel telemetry
    const frontSlipRatio = clamp(
      Math.abs(fxFrontRaw) / Math.max(500, maxFricFront) - 0.65,
      0,
      1
    );
    const rearSlipRatio = clamp(
      Math.max(
        Math.abs(fxRearRaw) / Math.max(500, maxFricRear) - 0.55,
        handbrake * (speedMs > 2 ? 0.85 : 0)
      ),
      0,
      1
    );
    this.prevRearSlipRatio = moveTowards(
      this.prevRearSlipRatio,
      rearSlipRatio,
      8.0 * dt
    );

    // Rotate front wheel forces into car local frame
    const localFxFront = fxFront * cosD - fyFrontWheel * sinD;
    const localFyFront = fxFront * sinD + fyFrontWheel * cosD;

    // Aerodynamic drag & rolling resistance using exact frontalAreaM2
    const dragForce =
      0.5 * AIR_DENSITY * spec.dragCoeff * frontalArea * speedMs * speedMs;
    const rollingResist =
      (s.offRoad ? 0.065 : 0.014) * staticWeight +
      (brake > 0.1 && Math.abs(localVz) < 0.8 ? 8000 : 0);

    const dragFwd =
      speedMs > 0.1 ? -(localVz / speedMs) * (dragForce + rollingResist) : 0;
    const dragRight = speedMs > 0.1 ? -(localVx / speedMs) * dragForce : 0;

    const totalLocalFwd = localFxFront + fxRear + dragFwd;
    const totalLocalRight = localFyFront + fyRear + dragRight;

    // Authentic yaw moment of inertia: Iz = mass * (a * b) * yawInertiaFactor
    const Iz = spec.massKg * (a * b) * spec.yawInertiaFactor;
    let yawTorque = -a * localFyFront + b * fyRear;

    // Lift-off pendulum moment for rear-engine cars (e.g. 1986 Porsche 930)
    if (
      spec.frontWeightBias <= 0.42 &&
      spec.yawInertiaFactor > 1.05 &&
      throttle < 0.12 &&
      speedMs > 12 &&
      Math.abs(this.latAccel) > 4.5
    ) {
      const liftIntensity = 1 - throttle / 0.12;
      const rearBiasExcess = (0.45 - spec.frontWeightBias) * 10; // ~0.5 for 930
      const assistScale =
        assist === 'arcade' ? 0.45 : assist === 'sport' ? 0.8 : 1.15;
      // Positive latAccel (turning left, nose rotating +yaw) => lift-off adds oversteer rotation
      const pendulumTorque =
        -Math.sign(this.latAccel) *
        Math.min(18, Math.abs(this.latAccel)) *
        liftIntensity *
        rearBiasExcess *
        145 *
        assistScale;
      yawTorque += pendulumTorque;
    }

    // Speed-proportional yaw damping scaled to car inertia + spinout prevention in arcade/sport
    const inertiaScale = Iz / 2000;
    const yawDamp =
      (assist === 'arcade' ? 2500 : assist === 'sport' ? 1650 : 780) *
      clamp(inertiaScale, 0.55, 1.45);
    yawTorque -= s.yawRate * yawDamp;

    if (assist !== 'sim' && Math.abs(s.driftAngleDeg) > 46 && speedMs > 8) {
      const excessDeg = Math.abs(s.driftAngleDeg) - 46;
      const saveTorque =
        Math.sign(s.driftAngleDeg) *
        excessDeg *
        (assist === 'arcade' ? 320 : 180) *
        clamp(inertiaScale, 0.6, 1.35);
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
    this.latAccel = clamp(
      (newLocalVx - prevLocalVx) / dt + s.yawRate * newLocalVz,
      -28,
      28
    );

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

        s.wallScrapeIntensity = clamp(
          vDotNormal / 10 + s.speedKmh / 240,
          0.15,
          1
        );
        this._scrapePoint.x =
          s.x + postSample.right.x * side * (trackWidth * 0.52);
        this._scrapePoint.y = s.y + 0.45;
        this._scrapePoint.z =
          s.z + postSample.right.z * side * (trackWidth * 0.52);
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
        this._scrapePoint.x =
          s.x + postSample.right.x * side * (trackWidth * 0.52);
        this._scrapePoint.y = s.y + 0.45;
        this._scrapePoint.z =
          s.z + postSample.right.z * side * (trackWidth * 0.52);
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
      s.nitro = Math.min(
        100,
        s.nitro + dt * (5.5 + this.upgrades.nitrous * 1.4)
      );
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
    const targetPitch = clamp(
      (-this.longAccel * 0.0042) / suspStiffNorm,
      -0.09,
      0.09
    );
    const targetRoll = clamp(
      (this.latAccel * 0.0048) / suspStiffNorm,
      -0.11,
      0.11
    );
    const targetHeave = clamp(-downforce / 95000, -0.06, 0.03);

    const kSpring = 85 * suspStiffNorm;
    const cDamp = 14;

    this.pitchVel +=
      ((targetPitch - s.pitch) * kSpring - this.pitchVel * cDamp) * dt;
    this.rollVel +=
      ((targetRoll - s.roll) * kSpring - this.rollVel * cDamp) * dt;
    this.heaveVel +=
      ((targetHeave - s.heave) * kSpring - this.heaveVel * cDamp) * dt;

    s.pitch += this.pitchVel * dt;
    s.roll += this.rollVel * dt;
    s.heave += this.heaveVel * dt;

    // Update 4 WheelRuntime entries (zero allocations)
    // Realistic rear handbrake wheel lock + burnout wheelspin on driven wheels
    const wheelSpinDelta = (newLocalVz / wheelRadius) * dt;
    const isFrontDriven = frontDriveSplit > 0.05;
    const isRearDriven = rearDriveSplit > 0.05;
    const rearLocked = handbrake > 0.35;
    const driveDir = s.gear === 0 ? -1 : 1;

    let frontSpinDelta = wheelSpinDelta;
    if (isFrontDriven && frontSlipRatio > 0.2 && throttle > 0.15) {
      const slipNorm = clamp((frontSlipRatio - 0.2) / 0.8, 0, 1);
      const burnoutMult = 1.35 + slipNorm * 0.45;
      const boosted = wheelSpinDelta * burnoutMult;
      const minLaunchDelta = driveDir * (9 + slipNorm * 16) * dt;
      frontSpinDelta =
        Math.abs(boosted) < Math.abs(minLaunchDelta) ? minLaunchDelta : boosted;
    }

    let rearSpinDelta = wheelSpinDelta;
    if (rearLocked) {
      // Rear wheels physically lock under handbrake
      rearSpinDelta = 0;
    } else if (isRearDriven && rearSlipRatio > 0.2 && throttle > 0.15) {
      const slipNorm = clamp((rearSlipRatio - 0.2) / 0.8, 0, 1);
      const burnoutMult = 1.35 + slipNorm * 0.45;
      const boosted = wheelSpinDelta * burnoutMult;
      const minLaunchDelta = driveDir * (9 + slipNorm * 16) * dt;
      rearSpinDelta =
        Math.abs(boosted) < Math.abs(minLaunchDelta) ? minLaunchDelta : boosted;
    }

    const frontSkid = clamp(
      Math.max((Math.abs(alphaFront) - 0.14) * 3.0, frontSlipRatio * 0.85),
      0,
      1
    );
    const rearLockSkid =
      rearLocked && speedMs > 1.5
        ? clamp(0.8 + (handbrake - 0.35) * 0.32, 0.8, 1.0)
        : 0;
    const rearSkid = clamp(
      Math.max(
        (Math.abs(alphaRear) - 0.12) * 3.2,
        rearSlipRatio * 0.9,
        handbrake * (speedMs > 3 ? 0.9 : 0),
        rearLockSkid
      ),
      0,
      1
    );

    const invCompDenom = 1 / (staticWeight * 0.65);

    const wFL = s.wheels[0];
    wFL.load = loadFL;
    wFL.compression = clamp(loadFL * invCompDenom, 0.1, 1.0);
    wFL.spinAngle = (wFL.spinAngle + frontSpinDelta) % (Math.PI * 2);
    wFL.steerAngle = s.steerAngle;
    wFL.slipAngle = alphaFront;
    wFL.slipRatio = frontSlipRatio;
    wFL.onGround = true;
    wFL.skidIntensity = frontSkid;

    const wFR = s.wheels[1];
    wFR.load = loadFR;
    wFR.compression = clamp(loadFR * invCompDenom, 0.1, 1.0);
    wFR.spinAngle = (wFR.spinAngle + frontSpinDelta) % (Math.PI * 2);
    wFR.steerAngle = s.steerAngle;
    wFR.slipAngle = alphaFront;
    wFR.slipRatio = frontSlipRatio;
    wFR.onGround = true;
    wFR.skidIntensity = frontSkid;

    const wRL = s.wheels[2];
    wRL.load = loadRL;
    wRL.compression = clamp(loadRL * invCompDenom, 0.1, 1.0);
    wRL.spinAngle = (wRL.spinAngle + rearSpinDelta) % (Math.PI * 2);
    wRL.steerAngle = 0;
    wRL.slipAngle = alphaRear;
    wRL.slipRatio = rearSlipRatio;
    wRL.onGround = true;
    wRL.skidIntensity = rearSkid;

    const wRR = s.wheels[3];
    wRR.load = loadRR;
    wRR.compression = clamp(loadRR * invCompDenom, 0.1, 1.0);
    wRR.spinAngle = (wRR.spinAngle + rearSpinDelta) % (Math.PI * 2);
    wRR.steerAngle = 0;
    wRR.slipAngle = alphaRear;
    wRR.slipRatio = rearSlipRatio;
    wRR.onGround = true;
    wRR.skidIntensity = rearSkid;

    this.updateWheelPositions();
  }

  private updateWheelPositions(): void {
    const s = this.state;
    const wheelRadius = this.effSpec.wheelRadiusM;
    const halfTrack = this.effSpec.body.trackWidth * 0.5;
    const lf = this.effSpec.body.wheelbase * (1 - this.effSpec.frontWeightBias);
    const lr = this.effSpec.body.wheelbase * this.effSpec.frontWeightBias;

    const sinY = Math.sin(s.yaw);
    const cosY = Math.cos(s.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;
    const wy = s.y + wheelRadius;

    // FL
    const wp0 = s.wheels[0].worldPos;
    wp0.x = s.x + fwdX * lf - rightX * halfTrack;
    wp0.y = wy;
    wp0.z = s.z + fwdZ * lf - rightZ * halfTrack;

    // FR
    const wp1 = s.wheels[1].worldPos;
    wp1.x = s.x + fwdX * lf + rightX * halfTrack;
    wp1.y = wy;
    wp1.z = s.z + fwdZ * lf + rightZ * halfTrack;

    // RL
    const wp2 = s.wheels[2].worldPos;
    wp2.x = s.x - fwdX * lr - rightX * halfTrack;
    wp2.y = wy;
    wp2.z = s.z - fwdZ * lr - rightZ * halfTrack;

    // RR
    const wp3 = s.wheels[3].worldPos;
    wp3.x = s.x - fwdX * lr + rightX * halfTrack;
    wp3.y = wy;
    wp3.z = s.z - fwdZ * lr + rightZ * halfTrack;
  }
}
