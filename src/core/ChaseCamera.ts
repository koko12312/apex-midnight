import * as THREE from 'three';
import { CameraMode, VehicleState } from '../types/game';

const CAMERA_MODES: CameraMode[] = [
  'chase_near',
  'chase_far',
  'hood',
  'bumper',
  'orbit'
];

export class ChaseCamera {
  public mode: CameraMode = 'chase_near';

  private readonly pos = new THREE.Vector3(0, 3, 8);
  private readonly lookAt = new THREE.Vector3(0, 1, 0);
  private readonly targetPos = new THREE.Vector3();
  private readonly targetLook = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly velDir = new THREE.Vector3();

  private currentFov = 62;
  private orbitYaw = 0.55;
  private initialized = false;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private nitroPullback = 0;
  private prevGear = 1;
  private shiftKickTimer = 0;
  private rumbleClock = 0;

  public cycleMode(): CameraMode {
    const idx = CAMERA_MODES.indexOf(this.mode);
    this.mode = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    return this.mode;
  }

  public reset(state: VehicleState, camera: THREE.PerspectiveCamera): void {
    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    this.pos.set(state.x - fx * 4.65, state.y + 1.44, state.z - fz * 4.65);
    this.lookAt.set(state.x + fx * 9.5, state.y + 1.06, state.z + fz * 9.5);
    this.currentFov = 62;
    this.nitroPullback = 0;
    this.prevGear = state.gear;
    this.shiftKickTimer = 0;
    this.rumbleClock = 0;
    this.initialized = true;
    camera.position.copy(this.pos);
    camera.lookAt(this.lookAt);
    camera.fov = this.currentFov;
    camera.updateProjectionMatrix();
  }

  public addImpactShake(intensity: number): void {
    this.shakeIntensity = Math.min(0.45, Math.max(this.shakeIntensity, intensity));
    this.shakeTimer = 0.22;
  }

  public update(
    dt: number,
    state: VehicleState,
    camera: THREE.PerspectiveCamera
  ): void {
    if (!this.initialized) {
      this.reset(state, camera);
      return;
    }

    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.rumbleClock += safeDt;

    // Detect upshift for subtle NFS Heat shift-kick camera punch
    if (state.gear > this.prevGear && state.speedKmh > 25) {
      this.shiftKickTimer = 0.16;
    }
    this.prevGear = state.gear;
    if (this.shiftKickTimer > 0) {
      this.shiftKickTimer = Math.max(0, this.shiftKickTimer - safeDt);
    }
    const shiftKickNorm = this.shiftKickTimer / 0.16;

    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    this.forward.set(fx, 0, fz);
    this.right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));

    const speedMs = Math.hypot(state.vx, state.vz);
    const speedRatio = Math.min(1, state.speedKmh / 300);

    // Smooth dramatic NOS camera pullback (+0.65m)
    const targetNitroPull = state.nitroActive ? 0.65 : 0;
    this.nitroPullback +=
      (targetNitroPull - this.nitroPullback) * (1 - Math.exp(-8.5 * safeDt));

    // Velocity-blended direction so the camera swings outside drift apexes
    if (speedMs > 5.0) {
      this.velDir.set(state.vx / speedMs, 0, state.vz / speedMs);
      const driftBlend = this.mode === 'chase_far' ? 0.55 : 0.42;
      this.velDir.lerp(this.forward, 1 - driftBlend).normalize();
    } else {
      this.velDir.copy(this.forward);
    }

    // Dynamic FOV: 62° at rest -> 83° at 300 km/h, +9° dramatic surge on NOS
    let targetFov = 62 + speedRatio * 21 + (state.nitroActive ? 9 : 0);

    if (this.mode === 'chase_near' || this.mode === 'chase_far') {
      const isNear = this.mode === 'chase_near';
      const shiftKickBack = shiftKickNorm * shiftKickNorm * 0.16;
      const dist = isNear
        ? 4.65 + speedRatio * 0.85 + this.nitroPullback + shiftKickBack
        : 6.8 + speedRatio * 1.05 + this.nitroPullback * 1.1 + shiftKickBack;
      const height = isNear
        ? 1.44 + speedRatio * 0.12
        : 2.25 + speedRatio * 0.16;
      const lookAhead = isNear ? 9.5 : 8.5;
      const lookY = isNear ? state.y + 1.06 : state.y + 1.12;

      this.targetPos.set(
        state.x - this.velDir.x * dist,
        state.y + height - state.pitch * 0.35,
        state.z - this.velDir.z * dist
      );
      this.targetLook.set(
        state.x + this.forward.x * lookAhead,
        lookY,
        state.z + this.forward.z * lookAhead
      );

      const posDamp = 1 - Math.exp(-11.2 * safeDt);
      const lookDamp = 1 - Math.exp(-16.0 * safeDt);
      this.pos.lerp(this.targetPos, posDamp);
      this.lookAt.lerp(this.targetLook, lookDamp);
    } else if (this.mode === 'hood') {
      targetFov = 66 + speedRatio * 16 + (state.nitroActive ? 7 : 0);
      this.pos.set(
        state.x + this.forward.x * 0.45,
        state.y + 1.18 + state.heave,
        state.z + this.forward.z * 0.45
      );
      this.lookAt.set(
        state.x + this.forward.x * 20,
        state.y + 1.02 - state.pitch * 2.5,
        state.z + this.forward.z * 20
      );
    } else if (this.mode === 'bumper') {
      targetFov = 70 + speedRatio * 16 + (state.nitroActive ? 7 : 0);
      this.pos.set(
        state.x + this.forward.x * 2.15,
        state.y + 0.52 + state.heave,
        state.z + this.forward.z * 2.15
      );
      this.lookAt.set(
        state.x + this.forward.x * 22,
        state.y + 0.55 - state.pitch * 2.5,
        state.z + this.forward.z * 22
      );
    } else {
      // Orbit showcase cam
      this.orbitYaw += safeDt * 0.45;
      const dist = 6.2;
      this.targetPos.set(
        state.x + Math.sin(state.yaw + this.orbitYaw) * dist,
        state.y + 2.0,
        state.z + Math.cos(state.yaw + this.orbitYaw) * dist
      );
      this.targetLook.set(state.x, state.y + 0.85, state.z);
      this.pos.lerp(this.targetPos, 1 - Math.exp(-8 * safeDt));
      this.lookAt.lerp(this.targetLook, 1 - Math.exp(-12 * safeDt));
    }

    // Impact + shift-kick + high-speed tarmac rumble micro-shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - safeDt);
      const decay = this.shakeTimer / 0.22;
      shakeX += (Math.random() - 0.5) * this.shakeIntensity * decay;
      shakeY += (Math.random() - 0.5) * this.shakeIntensity * decay;
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }

    if (shiftKickNorm > 0) {
      const kick = shiftKickNorm * 0.032;
      shakeX += Math.sin(this.rumbleClock * 95) * kick * 0.6;
      shakeY += Math.cos(this.rumbleClock * 110) * kick;
    }

    const highSpeedFactor = Math.max(0, (state.speedKmh - 115) / 185);
    const rumbleAmp =
      highSpeedFactor * highSpeedFactor * 0.018 +
      (state.nitroActive ? 0.022 : 0) +
      (state.backfireTimer > 0 ? 0.012 : 0);
    if (rumbleAmp > 0.0005) {
      shakeX +=
        (Math.sin(this.rumbleClock * 53) * 0.6 + (Math.random() - 0.5) * 0.8) *
        rumbleAmp;
      shakeY +=
        (Math.cos(this.rumbleClock * 67) * 0.6 + (Math.random() - 0.5) * 0.8) *
        rumbleAmp;
    }

    camera.position.set(this.pos.x + shakeX, this.pos.y + shakeY, this.pos.z);
    camera.lookAt(this.lookAt);

    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-8.2 * safeDt));
    if (Math.abs(camera.fov - this.currentFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }
  }
}
