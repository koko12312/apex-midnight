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

  private currentFov = 60;
  private orbitYaw = 0.55;
  private initialized = false;
  private shakeTimer = 0;
  private shakeIntensity = 0;

  public cycleMode(): CameraMode {
    const idx = CAMERA_MODES.indexOf(this.mode);
    this.mode = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    return this.mode;
  }

  public reset(state: VehicleState, camera: THREE.PerspectiveCamera): void {
    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    this.pos.set(state.x - fx * 6.4, state.y + 2.35, state.z - fz * 6.4);
    this.lookAt.set(state.x + fx * 6.0, state.y + 1.0, state.z + fz * 6.0);
    this.currentFov = 60;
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

    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    this.forward.set(fx, 0, fz);
    this.right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));

    const speedMs = Math.hypot(state.vx, state.vz);
    const speedRatio = Math.min(1, state.speedKmh / 310);

    // Velocity-blended direction so the camera swings outside drift apexes
    if (speedMs > 5.0) {
      this.velDir.set(state.vx / speedMs, 0, state.vz / speedMs);
      const driftBlend = this.mode === 'chase_far' ? 0.55 : 0.42;
      this.velDir.lerp(this.forward, 1 - driftBlend).normalize();
    } else {
      this.velDir.copy(this.forward);
    }

    let targetFov = 58 + speedRatio * 20 + (state.nitroActive ? 8 : 0);

    if (this.mode === 'chase_near' || this.mode === 'chase_far') {
      const dist = this.mode === 'chase_near' ? 6.1 + speedRatio * 0.9 : 7.9 + speedRatio * 1.1;
      const height = this.mode === 'chase_near' ? 2.15 : 2.75;
      const lookAhead = this.mode === 'chase_near' ? 5.8 : 7.2;

      this.targetPos.set(
        state.x - this.velDir.x * dist,
        state.y + height - state.pitch * 0.4,
        state.z - this.velDir.z * dist
      );
      this.targetLook.set(
        state.x + this.forward.x * lookAhead,
        state.y + 1.05,
        state.z + this.forward.z * lookAhead
      );

      const posDamp = 1 - Math.exp(-10.5 * dt);
      const lookDamp = 1 - Math.exp(-15.0 * dt);
      this.pos.lerp(this.targetPos, posDamp);
      this.lookAt.lerp(this.targetLook, lookDamp);
    } else if (this.mode === 'hood') {
      targetFov = 64 + speedRatio * 14 + (state.nitroActive ? 6 : 0);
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
      targetFov = 68 + speedRatio * 14 + (state.nitroActive ? 6 : 0);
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
      this.orbitYaw += dt * 0.45;
      const dist = 6.2;
      this.targetPos.set(
        state.x + Math.sin(state.yaw + this.orbitYaw) * dist,
        state.y + 2.0,
        state.z + Math.cos(state.yaw + this.orbitYaw) * dist
      );
      this.targetLook.set(state.x, state.y + 0.85, state.z);
      this.pos.lerp(this.targetPos, 1 - Math.exp(-8 * dt));
      this.lookAt.lerp(this.targetLook, 1 - Math.exp(-12 * dt));
    }

    // Impact + high-speed micro shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer / 0.22;
      shakeX += (Math.random() - 0.5) * this.shakeIntensity * decay;
      shakeY += (Math.random() - 0.5) * this.shakeIntensity * decay;
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }
    if (state.nitroActive || state.speedKmh > 220) {
      const micro = state.nitroActive ? 0.025 : 0.012;
      shakeX += (Math.random() - 0.5) * micro;
      shakeY += (Math.random() - 0.5) * micro;
    }

    camera.position.set(this.pos.x + shakeX, this.pos.y + shakeY, this.pos.z);
    camera.lookAt(this.lookAt);

    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-7 * dt));
    if (Math.abs(camera.fov - this.currentFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }
  }
}
