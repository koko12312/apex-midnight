import { InputManager } from '../input/InputManager';
import { GameMode, GameSettings, VehicleState } from '../types/game';

export interface RaceHudData {
  mode: GameMode;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  elapsedMs: number;
  bestLapMs: number | null;
  countdownText: string | null;
  speedTrapText: string | null;
  driftTimeLeftSec: number;
  minimapPoints: { x: number; z: number }[];
  checkpoints: { x: number; z: number }[];
  aiPositions: { x: number; z: number }[];
  playerPos: { x: number; z: number; yaw: number };
}

export interface FinishResultData {
  mode: GameMode;
  position: number;
  totalRacers: number;
  totalTimeMs: number;
  bestLapMs: number | null;
  driftScore: number;
  medal: string;
  rewardCredits: number;
  newBestRecord: boolean;
}

export interface HUDCallbacks {
  onCycleCamera: () => void;
  onTogglePause: () => void;
  onResetCar: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onRestartRace: () => void;
  onExitToMenu: () => void;
  onOpenGarage: () => void;
}

function formatTimeMs(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const centis = Math.floor((safe % 1000) / 10);
  const mStr = mins < 10 ? `0${mins}` : `${mins}`;
  const sStr = secs < 10 ? `0${secs}` : `${secs}`;
  const cStr = centis < 10 ? `0${centis}` : `${centis}`;
  return `${mStr}:${sStr}.${cStr}`;
}

export class HUD {
  private readonly root: HTMLElement;
  private readonly input: InputManager;
  private readonly callbacks: HUDCallbacks;

  private readonly hudEl: HTMLDivElement;
  private readonly touchEl: HTMLDivElement;
  private readonly pauseEl: HTMLDivElement;
  private readonly finishEl: HTMLDivElement;

  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D | null;

  private readonly posCellEl: HTMLDivElement;
  private readonly posValEl: HTMLDivElement;
  private readonly lapCellEl: HTMLDivElement;
  private readonly lapValEl: HTMLDivElement;
  private readonly timeLabelEl: HTMLDivElement;
  private readonly timeValEl: HTMLDivElement;
  private readonly subCellEl: HTMLDivElement;
  private readonly subLabelEl: HTMLDivElement;
  private readonly subValEl: HTMLDivElement;

  private readonly driftBannerEl: HTMLDivElement;
  private readonly driftScoreEl: HTMLSpanElement;
  private readonly driftMultEl: HTMLSpanElement;
  private readonly driftTotalEl: HTMLDivElement;

  private readonly countdownEl: HTMLDivElement;
  private readonly speedTrapEl: HTMLDivElement;

  private readonly rpmArcEl: SVGPathElement;
  private readonly speedValEl: HTMLDivElement;
  private readonly speedUnitEl: HTMLDivElement;
  private readonly gearEl: HTMLDivElement;
  private readonly nosFillEl: HTMLDivElement;
  private readonly nosPctEl: HTMLSpanElement;
  private readonly turboFillEl: HTMLDivElement;
  private readonly turboValEl: HTMLSpanElement;

  private readonly steerBtnsWrap: HTMLDivElement;
  private readonly wheelEl: HTMLDivElement;
  private readonly wheelSpokeEl: HTMLDivElement;
  private readonly shiftColEl: HTMLDivElement;

  private readonly finishBodyEl: HTMLDivElement;
  private readonly muteBtnEl: HTMLButtonElement;

  private readonly arcTotalLength = 345.575; // 240deg arc radius ~82.5 -> 2*pi*82.5*(240/360)
  private isTouchDevice: boolean;
  private mutedVisual = false;
  private wheelPointerId: number | null = null;
  private wheelCenterX = 0;
  private wheelCenterY = 0;
  private cleanupFns: (() => void)[] = [];

  constructor(
    root: HTMLElement,
    input: InputManager,
    callbacks: HUDCallbacks
  ) {
    this.root = root;
    this.input = input;
    this.callbacks = callbacks;
    this.isTouchDevice =
      'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;

    // 1. Main HUD Container
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'hud-root hidden';
    this.hudEl.innerHTML = `
      <div class="hud-top-row">
        <div class="hud-minimap-wrap glass-panel">
          <canvas class="hud-minimap-canvas" width="144" height="144"></canvas>
        </div>
        <div class="hud-center-stack">
          <div class="hud-race-bar glass-panel">
            <div class="hud-stat-cell" data-cell="pos">
              <div class="hud-stat-label">POS</div>
              <div class="hud-stat-value accent" data-val="pos">1/4</div>
            </div>
            <div class="hud-stat-cell" data-cell="lap">
              <div class="hud-stat-label">LAP</div>
              <div class="hud-stat-value" data-val="lap">1/3</div>
            </div>
            <div class="hud-stat-cell">
              <div class="hud-stat-label" data-label="time">TIME</div>
              <div class="hud-stat-value" data-val="time">00:00.00</div>
            </div>
            <div class="hud-stat-cell" data-cell="sub">
              <div class="hud-stat-label" data-label="sub">BEST</div>
              <div class="hud-stat-value amber" data-val="sub">--:--.--</div>
            </div>
          </div>
          <div class="hud-drift-banner glass-panel hidden">
            <div>
              <span class="hud-drift-score" data-drift="curr">0</span>
              <span class="hud-drift-mult" data-drift="mult">x1.0</span>
            </div>
            <div class="hud-drift-sub" data-drift="total">TOTAL DRIFT: 0</div>
          </div>
          <div class="hud-speedtrap hidden"></div>
        </div>
        <div class="hud-top-actions">
          <button class="hud-icon-btn" data-act="cam" title="Cycle Camera (C)">CAM</button>
          <button class="hud-icon-btn" data-act="rst" title="Reset Car (R)">RST</button>
          <button class="hud-icon-btn" data-act="mute" title="Mute Audio">SND</button>
          <button class="hud-icon-btn" data-act="pause" title="Pause (Esc)">II</button>
        </div>
      </div>
      <div class="hud-countdown hidden"></div>
      <div class="hud-bottom-row">
        <div class="hud-tach-wrap glass-panel">
          <svg class="hud-tach-svg" viewBox="0 0 200 165">
            <defs>
              <linearGradient id="tachGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#00f0ff" />
                <stop offset="72%" stop-color="#ffb800" />
                <stop offset="100%" stop-color="#ff2a85" />
              </linearGradient>
            </defs>
            <path
              d="M 28.5 141.2 A 82.5 82.5 0 1 1 171.5 141.2"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              stroke-width="11"
              stroke-linecap="round"
            />
            <path
              data-tach="arc"
              d="M 28.5 141.2 A 82.5 82.5 0 1 1 171.5 141.2"
              fill="none"
              stroke="url(#tachGrad)"
              stroke-width="11"
              stroke-linecap="round"
              stroke-dasharray="345.575"
              stroke-dashoffset="345.575"
            />
          </svg>
          <div class="hud-tach-center">
            <div class="hud-speed-val" data-tach="speed">0</div>
            <div class="hud-speed-unit" data-tach="unit">KM/H</div>
            <div class="hud-gear-pill" data-tach="gear">N</div>
          </div>
          <div class="hud-bars-row">
            <div class="hud-mini-meter">
              <div class="hud-mini-meter-head">
                <span>NOS</span>
                <span data-bar="nos-pct">100%</span>
              </div>
              <div class="hud-meter-track">
                <div class="hud-meter-fill nos" data-bar="nos-fill"></div>
              </div>
            </div>
            <div class="hud-mini-meter">
              <div class="hud-mini-meter-head">
                <span>BOOST</span>
                <span data-bar="turbo-val">0.0</span>
              </div>
              <div class="hud-meter-track">
                <div class="hud-meter-fill turbo" data-bar="turbo-fill"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // 2. Touch Controls Layer
    this.touchEl = document.createElement('div');
    this.touchEl.className = 'touch-layer hidden';
    this.touchEl.innerHTML = `
      <div class="touch-cluster">
        <div class="touch-cluster" data-touch="btns">
          <button class="touch-btn" data-key="steerLeft">&lt;</button>
          <button class="touch-btn" data-key="steerRight">&gt;</button>
        </div>
        <div class="touch-wheel hidden" data-touch="wheel">
          <div class="touch-wheel-spoke"></div>
          <div class="touch-wheel-hub"></div>
        </div>
      </div>
      <div class="touch-cluster">
        <div class="touch-shift-col hidden" data-touch="shifts">
          <button class="touch-btn shift-pad" data-key="shiftUp">+</button>
          <button class="touch-btn shift-pad" data-key="shiftDown">-</button>
        </div>
        <button class="touch-btn btn-nos" data-key="nitro">NOS</button>
        <button class="touch-btn btn-hb" data-key="handbrake">HB</button>
        <button class="touch-btn pedal-brake" data-key="brake">BRK</button>
        <button class="touch-btn pedal-gas" data-key="throttle">GAS</button>
      </div>
    `;

    // 3. Pause Modal
    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'modal-backdrop hidden';
    this.pauseEl.innerHTML = `
      <div class="modal-card glass-panel">
        <h2 class="modal-title">RACE PAUSED</h2>
        <div class="modal-actions">
          <button class="neon-btn primary" data-pause="resume">RESUME</button>
          <button class="neon-btn" data-pause="restart">RESTART EVENT</button>
          <button class="neon-btn" data-pause="settings">SETTINGS</button>
          <button class="neon-btn magenta" data-pause="garage">GARAGE</button>
          <button class="neon-btn" data-pause="menu">EXIT TO MENU</button>
        </div>
      </div>
    `;

    // 4. Finish Modal
    this.finishEl = document.createElement('div');
    this.finishEl.className = 'modal-backdrop hidden';
    this.finishEl.innerHTML = `
      <div class="modal-card glass-panel">
        <h2 class="modal-title" data-finish="title">EVENT COMPLETE</h2>
        <div data-finish="body"></div>
        <div class="modal-actions">
          <button class="neon-btn primary" data-finish="restart">RACE AGAIN</button>
          <button class="neon-btn magenta" data-finish="garage">GO TO GARAGE</button>
          <button class="neon-btn" data-finish="menu">MAIN MENU</button>
        </div>
      </div>
    `;

    this.root.appendChild(this.hudEl);
    this.root.appendChild(this.touchEl);
    this.root.appendChild(this.pauseEl);
    this.root.appendChild(this.finishEl);

    // Cache DOM refs
    this.minimapCanvas = this.hudEl.querySelector('.hud-minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    this.posCellEl = this.hudEl.querySelector('[data-cell="pos"]') as HTMLDivElement;
    this.posValEl = this.hudEl.querySelector('[data-val="pos"]') as HTMLDivElement;
    this.lapCellEl = this.hudEl.querySelector('[data-cell="lap"]') as HTMLDivElement;
    this.lapValEl = this.hudEl.querySelector('[data-val="lap"]') as HTMLDivElement;
    this.timeLabelEl = this.hudEl.querySelector('[data-label="time"]') as HTMLDivElement;
    this.timeValEl = this.hudEl.querySelector('[data-val="time"]') as HTMLDivElement;
    this.subCellEl = this.hudEl.querySelector('[data-cell="sub"]') as HTMLDivElement;
    this.subLabelEl = this.hudEl.querySelector('[data-label="sub"]') as HTMLDivElement;
    this.subValEl = this.hudEl.querySelector('[data-val="sub"]') as HTMLDivElement;

    this.driftBannerEl = this.hudEl.querySelector('.hud-drift-banner') as HTMLDivElement;
    this.driftScoreEl = this.hudEl.querySelector('[data-drift="curr"]') as HTMLSpanElement;
    this.driftMultEl = this.hudEl.querySelector('[data-drift="mult"]') as HTMLSpanElement;
    this.driftTotalEl = this.hudEl.querySelector('[data-drift="total"]') as HTMLDivElement;

    this.countdownEl = this.hudEl.querySelector('.hud-countdown') as HTMLDivElement;
    this.speedTrapEl = this.hudEl.querySelector('.hud-speedtrap') as HTMLDivElement;

    this.rpmArcEl = this.hudEl.querySelector('[data-tach="arc"]') as SVGPathElement;
    this.speedValEl = this.hudEl.querySelector('[data-tach="speed"]') as HTMLDivElement;
    this.speedUnitEl = this.hudEl.querySelector('[data-tach="unit"]') as HTMLDivElement;
    this.gearEl = this.hudEl.querySelector('[data-tach="gear"]') as HTMLDivElement;
    this.nosFillEl = this.hudEl.querySelector('[data-bar="nos-fill"]') as HTMLDivElement;
    this.nosPctEl = this.hudEl.querySelector('[data-bar="nos-pct"]') as HTMLSpanElement;
    this.turboFillEl = this.hudEl.querySelector('[data-bar="turbo-fill"]') as HTMLDivElement;
    this.turboValEl = this.hudEl.querySelector('[data-bar="turbo-val"]') as HTMLSpanElement;

    this.steerBtnsWrap = this.touchEl.querySelector('[data-touch="btns"]') as HTMLDivElement;
    this.wheelEl = this.touchEl.querySelector('[data-touch="wheel"]') as HTMLDivElement;
    this.wheelSpokeEl = this.touchEl.querySelector('.touch-wheel-spoke') as HTMLDivElement;
    this.shiftColEl = this.touchEl.querySelector('[data-touch="shifts"]') as HTMLDivElement;

    this.finishBodyEl = this.finishEl.querySelector('[data-finish="body"]') as HTMLDivElement;
    this.muteBtnEl = this.hudEl.querySelector('[data-act="mute"]') as HTMLButtonElement;

    this.bindEvents();
  }

  private bindEvents(): void {
    const onHudClick = (e: Event) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'cam') this.callbacks.onCycleCamera();
      else if (act === 'rst') this.callbacks.onResetCar();
      else if (act === 'pause') this.callbacks.onTogglePause();
      else if (act === 'mute') {
        this.mutedVisual = !this.mutedVisual;
        this.muteBtnEl.textContent = this.mutedVisual ? 'MUTE' : 'SND';
        this.callbacks.onToggleMute();
      }
    };
    this.hudEl.addEventListener('click', onHudClick);
    this.cleanupFns.push(() => this.hudEl.removeEventListener('click', onHudClick));

    const onPauseClick = (e: Event) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-pause]');
      if (!btn) return;
      const act = btn.dataset.pause;
      if (act === 'resume') this.callbacks.onTogglePause();
      else if (act === 'restart') this.callbacks.onRestartRace();
      else if (act === 'settings') this.callbacks.onOpenSettings();
      else if (act === 'garage') this.callbacks.onOpenGarage();
      else if (act === 'menu') this.callbacks.onExitToMenu();
    };
    this.pauseEl.addEventListener('click', onPauseClick);
    this.cleanupFns.push(() => this.pauseEl.removeEventListener('click', onPauseClick));

    const onFinishClick = (e: Event) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-finish]');
      if (!btn) return;
      const act = btn.dataset.finish;
      if (act === 'restart') this.callbacks.onRestartRace();
      else if (act === 'garage') this.callbacks.onOpenGarage();
      else if (act === 'menu') this.callbacks.onExitToMenu();
    };
    this.finishEl.addEventListener('click', onFinishClick);
    this.cleanupFns.push(() => this.finishEl.removeEventListener('click', onFinishClick));

    // Touch buttons
    const touchBtns = this.touchEl.querySelectorAll<HTMLButtonElement>('[data-key]');
    touchBtns.forEach((btn) => {
      const key = btn.dataset.key as
        | 'steerLeft'
        | 'steerRight'
        | 'throttle'
        | 'brake'
        | 'handbrake'
        | 'nitro'
        | 'shiftUp'
        | 'shiftDown';

      const setPressed = (pressed: boolean) => {
        btn.classList.toggle('active', pressed);
        this.input.setTouchState({ [key]: pressed });
      };

      const onDown = (e: PointerEvent) => {
        e.preventDefault();
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        setPressed(true);
      };
      const onUp = (e: PointerEvent) => {
        e.preventDefault();
        setPressed(false);
      };

      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('lostpointercapture', onUp);

      this.cleanupFns.push(() => {
        btn.removeEventListener('pointerdown', onDown);
        btn.removeEventListener('pointerup', onUp);
        btn.removeEventListener('pointercancel', onUp);
        btn.removeEventListener('lostpointercapture', onUp);
      });
    });

    // Rotary virtual wheel
    const updateWheel = (clientX: number, clientY: number) => {
      const dx = clientX - this.wheelCenterX;
      const dy = clientY - this.wheelCenterY;
      // Angle relative to top (0 rad = straight up)
      const angle = Math.atan2(dx, -dy);
      const maxRad = Math.PI * 0.55;
      const clamped = Math.max(-maxRad, Math.min(maxRad, angle));
      const steer = clamped / maxRad;
      this.wheelSpokeEl.style.transform = `rotate(${(steer * 75).toFixed(1)}deg)`;
      this.input.setTouchState({ wheelSteer: steer });
    };

    const onWheelDown = (e: PointerEvent) => {
      e.preventDefault();
      this.wheelPointerId = e.pointerId;
      try {
        this.wheelEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const rect = this.wheelEl.getBoundingClientRect();
      this.wheelCenterX = rect.left + rect.width * 0.5;
      this.wheelCenterY = rect.top + rect.height * 0.5;
      updateWheel(e.clientX, e.clientY);
    };

    const onWheelMove = (e: PointerEvent) => {
      if (this.wheelPointerId !== e.pointerId) return;
      e.preventDefault();
      updateWheel(e.clientX, e.clientY);
    };

    const onWheelUp = (e: PointerEvent) => {
      if (this.wheelPointerId !== e.pointerId) return;
      this.wheelPointerId = null;
      this.wheelSpokeEl.style.transform = 'rotate(0deg)';
      this.input.setTouchState({ wheelSteer: 0 });
    };

    this.wheelEl.addEventListener('pointerdown', onWheelDown);
    this.wheelEl.addEventListener('pointermove', onWheelMove);
    this.wheelEl.addEventListener('pointerup', onWheelUp);
    this.wheelEl.addEventListener('pointercancel', onWheelUp);
    this.cleanupFns.push(() => {
      this.wheelEl.removeEventListener('pointerdown', onWheelDown);
      this.wheelEl.removeEventListener('pointermove', onWheelMove);
      this.wheelEl.removeEventListener('pointerup', onWheelUp);
      this.wheelEl.removeEventListener('pointercancel', onWheelUp);
    });
  }

  public show(mode: GameMode, settings: GameSettings): void {
    this.hudEl.classList.remove('hidden');
    this.pauseEl.classList.add('hidden');
    this.finishEl.classList.add('hidden');
    this.applyTouchLayout(settings);

    const isRace = mode === 'race';
    const isDrift = mode === 'drift';
    const isTimeAttack = mode === 'time_attack';

    this.posCellEl.classList.toggle('hidden', !isRace);
    this.lapCellEl.classList.toggle('hidden', !isRace && !isTimeAttack);
    this.subCellEl.classList.toggle('hidden', mode === 'free_roam');

    if (isDrift) {
      this.timeLabelEl.textContent = 'TIME LEFT';
      this.subLabelEl.textContent = 'DRIFT SCORE';
    } else {
      this.timeLabelEl.textContent = 'TIME';
      this.subLabelEl.textContent = 'BEST LAP';
    }
  }

  private applyTouchLayout(settings: GameSettings): void {
    const showTouch =
      settings.showTouchControls === 'on' ||
      (settings.showTouchControls === 'auto' && this.isTouchDevice);

    this.touchEl.classList.toggle('hidden', !showTouch);
    this.steerBtnsWrap.classList.toggle('hidden', settings.steeringMode !== 'buttons');
    this.wheelEl.classList.toggle('hidden', settings.steeringMode !== 'wheel');
    this.shiftColEl.classList.toggle('hidden', !settings.manualTransmission);
  }

  public hide(): void {
    this.hudEl.classList.add('hidden');
    this.touchEl.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.finishEl.classList.add('hidden');
  }

  public update(
    state: VehicleState,
    raceData: RaceHudData,
    settings: GameSettings
  ): void {
    this.applyTouchLayout(settings);

    // Speed & Gear
    const speed =
      settings.units === 'mph'
        ? Math.round(state.speedKmh * 0.621371)
        : Math.round(state.speedKmh);
    this.speedValEl.textContent = String(speed);
    this.speedUnitEl.textContent = settings.units === 'mph' ? 'MPH' : 'KM/H';

    if (state.gear < 0) this.gearEl.textContent = 'R';
    else if (state.gear === 0) this.gearEl.textContent = 'N';
    else this.gearEl.textContent = String(state.gear);

    // RPM Arc (normalize 800..9000 roughly)
    const rpmNorm = Math.max(0, Math.min(1, (state.rpm - 800) / 8000));
    const dashOffset = this.arcTotalLength * (1 - rpmNorm);
    this.rpmArcEl.style.strokeDashoffset = dashOffset.toFixed(1);

    // NOS & Turbo
    const nosPct = Math.max(0, Math.min(100, Math.round(state.nitro * 100)));
    this.nosFillEl.style.width = `${nosPct}%`;
    this.nosPctEl.textContent = `${nosPct}%`;

    const psi = Math.max(0, state.turboPsi);
    const psiNorm = Math.min(100, (psi / 24) * 100);
    this.turboFillEl.style.width = `${psiNorm.toFixed(0)}%`;
    this.turboValEl.textContent = `${psi.toFixed(1)} PSI`;

    // Top-center race info
    if (raceData.mode === 'race') {
      this.posValEl.textContent = `${raceData.position}/${raceData.totalRacers}`;
    }
    if (raceData.mode === 'race' || raceData.mode === 'time_attack') {
      this.lapValEl.textContent = `${raceData.lap}/${raceData.totalLaps}`;
    }

    if (raceData.mode === 'drift') {
      const secs = Math.max(0, Math.ceil(raceData.driftTimeLeftSec));
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      this.timeValEl.textContent = `${m}:${s < 10 ? '0' : ''}${s}`;
      this.subValEl.textContent = Math.round(state.totalDriftScore).toLocaleString();
    } else {
      this.timeValEl.textContent = formatTimeMs(raceData.elapsedMs);
      this.subValEl.textContent = raceData.bestLapMs
        ? formatTimeMs(raceData.bestLapMs)
        : '--:--.--';
    }

    // Drift combo banner
    const showDrift = state.isDrifting || state.currentDriftScore > 5;
    this.driftBannerEl.classList.toggle('hidden', !showDrift);
    if (showDrift) {
      this.driftScoreEl.textContent = Math.round(
        state.currentDriftScore
      ).toLocaleString();
      this.driftMultEl.textContent = `x${state.driftMultiplier.toFixed(1)}`;
      this.driftTotalEl.textContent = `TOTAL DRIFT: ${Math.round(
        state.totalDriftScore
      ).toLocaleString()}`;
      this.driftBannerEl.classList.toggle('pop', state.isDrifting);
    }

    // Countdown
    if (raceData.countdownText) {
      this.countdownEl.textContent = raceData.countdownText;
      this.countdownEl.classList.remove('hidden');
    } else {
      this.countdownEl.classList.add('hidden');
    }

    // Speed trap
    if (raceData.speedTrapText) {
      this.speedTrapEl.textContent = raceData.speedTrapText;
      this.speedTrapEl.classList.remove('hidden');
    } else {
      this.speedTrapEl.classList.add('hidden');
    }

    // Minimap
    this.drawMinimap(raceData);
  }

  private drawMinimap(data: RaceHudData): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;

    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = 0.24;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(6, 10, 18, 0.85)';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    // Rotate map opposite to player yaw so player heading is always UP
    ctx.rotate(data.playerPos.yaw);
    ctx.translate(-data.playerPos.x * scale, -data.playerPos.z * scale);

    // Track spline
    const pts = data.minimapPoints;
    if (pts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x * scale, pts[0].z * scale);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * scale, pts[i].z * scale);
      }
      ctx.closePath();
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.stroke();

      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.75)';
      ctx.stroke();
    }

    // Checkpoints
    ctx.fillStyle = '#ffb800';
    for (let i = 0; i < data.checkpoints.length; i++) {
      const cp = data.checkpoints[i];
      ctx.beginPath();
      ctx.arc(cp.x * scale, cp.z * scale, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // AI Racers
    ctx.fillStyle = '#ff2a85';
    for (let i = 0; i < data.aiPositions.length; i++) {
      const ai = data.aiPositions[i];
      ctx.beginPath();
      ctx.arc(ai.x * scale, ai.z * scale, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Player triangle at center pointing up
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fillStyle = '#00f0ff';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  public showPause(paused: boolean): void {
    this.pauseEl.classList.toggle('hidden', !paused);
  }

  public showFinish(result: FinishResultData): void {
    this.pauseEl.classList.add('hidden');
    const titleEl = this.finishEl.querySelector('[data-finish="title"]') as HTMLElement;
    titleEl.textContent =
      result.mode === 'race'
        ? `FINISHED P${result.position} / ${result.totalRacers}`
        : `${result.medal} MEDAL`;

    const bestLapStr = result.bestLapMs ? formatTimeMs(result.bestLapMs) : '--:--.--';
    this.finishBodyEl.innerHTML = `
      <div class="finish-grid">
        <div class="finish-stat">
          <div class="finish-stat-label">TOTAL TIME</div>
          <div class="finish-stat-val">${formatTimeMs(result.totalTimeMs)}</div>
        </div>
        <div class="finish-stat">
          <div class="finish-stat-label">BEST LAP</div>
          <div class="finish-stat-val">${bestLapStr}</div>
        </div>
        <div class="finish-stat">
          <div class="finish-stat-label">DRIFT SCORE</div>
          <div class="finish-stat-val">${Math.round(result.driftScore).toLocaleString()}</div>
        </div>
        <div class="finish-stat">
          <div class="finish-stat-label">REWARD</div>
          <div class="finish-stat-val" style="color: var(--amber)">+${result.rewardCredits.toLocaleString()} CR</div>
        </div>
      </div>
      ${
        result.newBestRecord
          ? `<div style="color: var(--cyan); font-family: var(--font-display); font-weight: 800; letter-spacing: 0.1em; text-align: center;">NEW PERSONAL RECORD!</div>`
          : ''
      }
    `;
    this.finishEl.classList.remove('hidden');
  }

  public hideFinish(): void {
    this.finishEl.classList.add('hidden');
  }

  public dispose(): void {
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
    this.hudEl.remove();
    this.touchEl.remove();
    this.pauseEl.remove();
    this.finishEl.remove();
  }
}
