import { ControlInput, GameSettings } from '../types/game';

export type InputAction = 'camera' | 'pause' | 'reset';

export interface TouchControlsState {
  steerLeft: boolean;
  steerRight: boolean;
  wheelSteer: number;
  throttle: boolean;
  brake: boolean;
  handbrake: boolean;
  nitro: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
}

interface DeviceOrientationEventWithPermission extends DeviceOrientationEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export class InputManager {
  private keys = new Set<string>();
  private listeners = new Set<(action: InputAction) => void>();

  private touchState: TouchControlsState = {
    steerLeft: false,
    steerRight: false,
    wheelSteer: 0,
    throttle: false,
    brake: false,
    handbrake: false,
    nitro: false,
    shiftUp: false,
    shiftDown: false
  };

  private smoothSteer = 0;
  private tiltSteer = 0;
  private tiltActive = false;

  private prevTouchShiftUp = false;
  private prevTouchShiftDown = false;
  private prevPadShiftUp = false;
  private prevPadShiftDown = false;
  private prevPadCamera = false;
  private prevPadPause = false;
  private prevPadReset = false;

  private pendingShiftUp = false;
  private pendingShiftDown = false;
  private pendingReset = false;

  // Reused output object to avoid per-frame allocations
  private readonly output: ControlInput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    nitro: 0,
    shiftUp: false,
    shiftDown: false,
    reset: false
  };

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onDeviceOrientationBound: (e: DeviceOrientationEvent) => void;

  constructor() {
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onBlurBound = this.handleBlur.bind(this);
    this.onDeviceOrientationBound = this.handleDeviceOrientation.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('deviceorientation', this.onDeviceOrientationBound);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      return;
    }

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    const isRepeat = e.repeat || this.keys.has(code);
    this.keys.add(code);

    if (!isRepeat) {
      if (code === 'KeyE') this.pendingShiftUp = true;
      else if (code === 'KeyQ') this.pendingShiftDown = true;
      else if (code === 'KeyC') this.triggerAction('camera');
      else if (code === 'Escape') this.triggerAction('pause');
      else if (code === 'KeyR') this.triggerAction('reset');
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleBlur(): void {
    this.keys.clear();
    this.touchState.steerLeft = false;
    this.touchState.steerRight = false;
    this.touchState.wheelSteer = 0;
    this.touchState.throttle = false;
    this.touchState.brake = false;
    this.touchState.handbrake = false;
    this.touchState.nitro = false;
    this.touchState.shiftUp = false;
    this.touchState.shiftDown = false;
  }

  private handleDeviceOrientation(e: DeviceOrientationEvent): void {
    if (e.beta === null && e.gamma === null) return;
    this.tiltActive = true;

    const landscape = window.innerWidth >= window.innerHeight;
    let rawAngle = 0;
    if (landscape) {
      // In landscape, beta is typically the steering tilt axis; invert based on screen orientation
      const angle = window.screen?.orientation?.angle ?? 0;
      const sign = angle === 270 || angle === -90 ? -1 : 1;
      rawAngle = (e.beta ?? 0) * sign;
    } else {
      rawAngle = e.gamma ?? 0;
    }

    const maxTiltDeg = 32;
    const deadzoneDeg = 3.5;
    if (Math.abs(rawAngle) < deadzoneDeg) {
      this.tiltSteer = 0;
    } else {
      const adjusted =
        (Math.abs(rawAngle) - deadzoneDeg) / (maxTiltDeg - deadzoneDeg);
      const clamped = Math.min(1, Math.max(0, adjusted));
      // Slightly progressive curve for finer center control
      const curved = Math.pow(clamped, 1.35);
      this.tiltSteer = Math.sign(rawAngle) * curved;
    }
  }

  public async requestTiltPermission(): Promise<boolean> {
    const devOrient = window.DeviceOrientationEvent as unknown as
      | { requestPermission?: () => Promise<'granted' | 'denied'> }
      | undefined;

    if (devOrient && typeof devOrient.requestPermission === 'function') {
      try {
        const res = await devOrient.requestPermission();
        return res === 'granted';
      } catch {
        return false;
      }
    }

    // Also satisfy interface check if browser attaches it on prototype
    const proto = (DeviceOrientationEvent as unknown as {
      prototype?: DeviceOrientationEventWithPermission;
    })?.prototype;
    if (proto && typeof proto.requestPermission === 'function') {
      try {
        const res = await proto.requestPermission();
        return res === 'granted';
      } catch {
        return false;
      }
    }

    return true;
  }

  public setTouchState(patch: Partial<TouchControlsState>): void {
    if (patch.steerLeft !== undefined) this.touchState.steerLeft = patch.steerLeft;
    if (patch.steerRight !== undefined) this.touchState.steerRight = patch.steerRight;
    if (patch.wheelSteer !== undefined) {
      this.touchState.wheelSteer = Math.max(-1, Math.min(1, patch.wheelSteer));
    }
    if (patch.throttle !== undefined) this.touchState.throttle = patch.throttle;
    if (patch.brake !== undefined) this.touchState.brake = patch.brake;
    if (patch.handbrake !== undefined) this.touchState.handbrake = patch.handbrake;
    if (patch.nitro !== undefined) this.touchState.nitro = patch.nitro;
    if (patch.shiftUp !== undefined) this.touchState.shiftUp = patch.shiftUp;
    if (patch.shiftDown !== undefined) this.touchState.shiftDown = patch.shiftDown;
  }

  public triggerAction(action: InputAction): void {
    if (action === 'reset') {
      this.pendingReset = true;
    }
    this.listeners.forEach((cb) => cb(action));
  }

  public onAction(cb: (action: InputAction) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public poll(dt: number, settings: GameSettings): ControlInput {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    // 1. Keyboard
    const kbThrottle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const kbBrake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const kbLeft =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const kbRight =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const kbSteer = kbRight - kbLeft;
    const kbHandbrake = this.keys.has('Space') ? 1 : 0;
    const kbNitro =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1 : 0;

    // 2. Touch / Tilt
    let touchSteer = 0;
    if (settings.steeringMode === 'wheel') {
      touchSteer = this.touchState.wheelSteer;
    } else if (settings.steeringMode === 'tilt' && this.tiltActive) {
      touchSteer = this.tiltSteer;
    } else {
      touchSteer =
        (this.touchState.steerRight ? 1 : 0) -
        (this.touchState.steerLeft ? 1 : 0);
    }

    const touchShiftUpEdge = this.touchState.shiftUp && !this.prevTouchShiftUp;
    const touchShiftDownEdge =
      this.touchState.shiftDown && !this.prevTouchShiftDown;
    this.prevTouchShiftUp = this.touchState.shiftUp;
    this.prevTouchShiftDown = this.touchState.shiftDown;

    // 3. Gamepad API
    let padThrottle = 0;
    let padBrake = 0;
    let padSteer = 0;
    let padHandbrake = 0;
    let padNitro = 0;
    let padShiftUpEdge = false;
    let padShiftDownEdge = false;

    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    let activePad: Gamepad | null = null;
    for (let i = 0; i < gamepads.length; i++) {
      const gp = gamepads[i];
      if (gp && gp.connected) {
        activePad = gp;
        break;
      }
    }

    if (activePad) {
      const rawAxisX = activePad.axes[0] ?? 0;
      const deadzone = 0.1;
      if (Math.abs(rawAxisX) > deadzone) {
        const norm = (Math.abs(rawAxisX) - deadzone) / (1 - deadzone);
        padSteer = Math.sign(rawAxisX) * Math.pow(Math.min(1, norm), 1.25);
      }

      padThrottle = activePad.buttons[7]?.value ?? 0;
      padBrake = activePad.buttons[6]?.value ?? 0;
      padHandbrake =
        activePad.buttons[0]?.pressed || activePad.buttons[2]?.pressed ? 1 : 0;
      padNitro = activePad.buttons[1]?.pressed ? 1 : 0;

      const padUp = Boolean(activePad.buttons[5]?.pressed);
      const padDown = Boolean(activePad.buttons[4]?.pressed);
      padShiftUpEdge = padUp && !this.prevPadShiftUp;
      padShiftDownEdge = padDown && !this.prevPadShiftDown;
      this.prevPadShiftUp = padUp;
      this.prevPadShiftDown = padDown;

      const padCam = Boolean(
        activePad.buttons[3]?.pressed || activePad.buttons[8]?.pressed
      );
      if (padCam && !this.prevPadCamera) this.triggerAction('camera');
      this.prevPadCamera = padCam;

      const padPause = Boolean(activePad.buttons[9]?.pressed);
      if (padPause && !this.prevPadPause) this.triggerAction('pause');
      this.prevPadPause = padPause;

      const padReset = Boolean(activePad.buttons[12]?.pressed);
      if (padReset && !this.prevPadReset) this.triggerAction('reset');
      this.prevPadReset = padReset;
    }

    // 4. Combine & smooth progressive steering ramp
    let targetSteer = 0;
    let instantSteer = false;

    if (Math.abs(padSteer) > 0.01) {
      targetSteer = padSteer;
      instantSteer = true;
    } else if (
      settings.steeringMode === 'wheel' &&
      Math.abs(this.touchState.wheelSteer) > 0.001
    ) {
      targetSteer = this.touchState.wheelSteer;
      instantSteer = true;
    } else if (settings.steeringMode === 'tilt' && this.tiltActive) {
      targetSteer = this.tiltSteer;
    } else if (kbSteer !== 0) {
      targetSteer = kbSteer;
    } else if (touchSteer !== 0) {
      targetSteer = touchSteer;
    }

    if (instantSteer) {
      const rate = 16;
      this.smoothSteer +=
        (targetSteer - this.smoothSteer) * Math.min(1, safeDt * rate);
    } else {
      // Smooth progressive steering ramp for digital keys / buttons / tilt
      const rampInSpeed = 5.4;
      const returnSpeed = 8.2;
      if (Math.abs(targetSteer) > 0.01) {
        const diff = targetSteer - this.smoothSteer;
        const maxStep = rampInSpeed * safeDt;
        if (Math.abs(diff) <= maxStep) {
          this.smoothSteer = targetSteer;
        } else {
          this.smoothSteer += Math.sign(diff) * maxStep;
        }
      } else {
        const maxStep = returnSpeed * safeDt;
        if (Math.abs(this.smoothSteer) <= maxStep) {
          this.smoothSteer = 0;
        } else {
          this.smoothSteer -= Math.sign(this.smoothSteer) * maxStep;
        }
      }
    }

    this.output.throttle = Math.max(
      kbThrottle,
      this.touchState.throttle ? 1 : 0,
      padThrottle
    );
    this.output.brake = Math.max(
      kbBrake,
      this.touchState.brake ? 1 : 0,
      padBrake
    );
    this.output.steer = Math.max(-1, Math.min(1, this.smoothSteer));
    this.output.handbrake = Math.max(
      kbHandbrake,
      this.touchState.handbrake ? 1 : 0,
      padHandbrake
    );
    this.output.nitro = Math.max(
      kbNitro,
      this.touchState.nitro ? 1 : 0,
      padNitro
    );
    this.output.shiftUp =
      this.pendingShiftUp || touchShiftUpEdge || padShiftUpEdge;
    this.output.shiftDown =
      this.pendingShiftDown || touchShiftDownEdge || padShiftDownEdge;
    this.output.reset = this.pendingReset;

    this.pendingShiftUp = false;
    this.pendingShiftDown = false;
    this.pendingReset = false;

    return this.output;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('deviceorientation', this.onDeviceOrientationBound);
    this.listeners.clear();
  }
}
