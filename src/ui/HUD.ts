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
  idleRpm?: number;
  redlineRpm?: number;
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

function getOrdinalSuffix(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return 'TH';
  switch (n % 10) {
    case 1:
      return 'ST';
    case 2:
      return 'ND';
    case 3:
      return 'RD';
    default:
      return 'TH';
  }
}

function getModeSubtitle(mode: GameMode): string {
  switch (mode) {
    case 'race':
      return 'NIGHT CIRCUIT';
    case 'drift':
      return 'DRIFT ZONE';
    case 'time_attack':
      return 'TIME ATTACK';
    case 'free_roam':
      return 'MIAMI NIGHT';
  }
}

function getModeTitle(mode: GameMode): string {
  switch (mode) {
    case 'race':
      return 'RACE';
    case 'drift':
      return 'DRIFT';
    case 'time_attack':
      return 'HOTLAP';
    case 'free_roam':
      return 'CRUISE';
  }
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
  private readonly minimapBgGrad: CanvasGradient | null;
  private readonly minimapConeGrad: CanvasGradient | null;

  private readonly posRankWrapEl: HTMLDivElement;
  private readonly posNumEl: HTMLSpanElement;
  private readonly posOrdEl: HTMLSpanElement;
  private readonly posTotalEl: HTMLSpanElement;
  private readonly posModeTitleEl: HTMLDivElement;
  private readonly posSubEl: HTMLDivElement;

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

  private readonly tachWrapEl: HTMLDivElement;
  private readonly rpmArcEl: SVGPathElement;
  private readonly speedValEl: HTMLDivElement;
  private readonly speedUnitEl: HTMLDivElement;
  private readonly gearEl: HTMLSpanElement;
  private readonly nosRowEl: HTMLDivElement;
  private readonly nosBottleEls: HTMLDivElement[];
  private readonly nosFillEls: HTMLDivElement[];
  private readonly turboFillEl: HTMLDivElement;
  private readonly turboValEl: HTMLSpanElement;

  private readonly steerBtnsWrap: HTMLDivElement;
  private readonly wheelEl: HTMLDivElement;
  private readonly wheelSpokeEl: HTMLDivElement;
  private readonly shiftColEl: HTMLDivElement;

  private readonly finishBodyEl: HTMLDivElement;
  private readonly muteBtnEl: HTMLButtonElement;

  // 250 deg arc on radius 78 -> 2 * pi * 78 * (250 / 360) = 340.3392
  private readonly arcTotalLength = 340.34;
  private isTouchDevice: boolean;
  private mutedVisual = false;
  private wheelPointerId: number | null = null;
  private wheelCenterX = 0;
  private wheelCenterY = 0;
  private cleanupFns: (() => void)[] = [];

  // Lightweight caches to minimize per-frame DOM churn
  private lastSpeed = -1;
  private lastUnit = '';
  private lastGear = -99;
  private lastRedline = false;
  private lastNosActive = false;
  private lastPos = -1;
  private lastTotalRacers = -1;
  private lastLap = -1;
  private lastTotalLaps = -1;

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

    // 1. Main NFS Heat Minimalist HUD Container
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'hud-root hidden';
    this.hudEl.innerHTML = `
      <div class="hud-top-row">
        <div class="hud-pos-cluster">
          <div class="hud-pos-rank" data-pos="rank">
            <span class="hud-pos-num" data-pos="num">1</span><span class="hud-pos-ord" data-pos="ord">ST</span>
            <span class="hud-pos-div">/</span>
            <span class="hud-pos-total" data-pos="total">6</span>
          </div>
          <div class="hud-pos-mode-title hidden" data-pos="mode-title">DRIFT</div>
          <div class="hud-pos-sub" data-pos="sub">NIGHT CIRCUIT</div>
        </div>

        <div class="hud-center-stack">
          <div class="hud-race-bar">
            <div class="hud-stat-cell" data-cell="lap">
              <div class="hud-stat-label">LAP</div>
              <div class="hud-stat-value accent" data-val="lap">1/3</div>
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
          <div class="hud-drift-banner hidden">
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

      <div class="hud-minimap-wrap">
        <canvas class="hud-minimap-canvas" width="180" height="180"></canvas>
      </div>

      <div class="hud-bottom-row">
        <div class="hud-tach-wrap">
          <div class="hud-tach-ring">
            <svg class="hud-tach-svg" viewBox="0 0 200 200" aria-hidden="true">
              <defs>
                <linearGradient id="tachGrad" x1="12%" y1="88%" x2="88%" y2="12%">
                  <stop offset="0%" stop-color="#00f0ff" />
                  <stop offset="52%" stop-color="#d8fbff" />
                  <stop offset="76%" stop-color="#ffffff" />
                  <stop offset="89%" stop-color="#ff3366" />
                  <stop offset="100%" stop-color="#ff1040" />
                </linearGradient>
                <filter id="tachGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="2.4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <path
                d="M 36.11 144.74 A 78 78 0 1 1 163.89 144.74"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                stroke-width="9.5"
                stroke-linecap="round"
              />
              <path
                d="M 176.82 86.46 A 78 78 0 0 1 163.89 144.74"
                fill="none"
                stroke="rgba(255,20,68,0.34)"
                stroke-width="9.5"
                stroke-linecap="round"
              />
              <path
                d="M 46.75 137.28 A 65 65 0 1 1 153.25 137.28"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                stroke-width="1.2"
              />
              <path
                data-tach="arc"
                d="M 36.11 144.74 A 78 78 0 1 1 163.89 144.74"
                fill="none"
                stroke="url(#tachGrad)"
                stroke-width="9.5"
                stroke-linecap="round"
                stroke-dasharray="340.34"
                stroke-dashoffset="340.34"
                filter="url(#tachGlow)"
              />
            </svg>
            <div class="hud-tach-center">
              <div class="hud-speed-val" data-tach="speed">0</div>
              <div class="hud-speed-unit" data-tach="unit">KM/H</div>
              <div class="hud-gear-row">
                <span class="hud-gear-val" data-tach="gear">N</span>
              </div>
            </div>
          </div>

          <div class="hud-nos-boost-panel">
            <div class="hud-nos-row" data-nos="row">
              <span class="hud-nos-label">NOS</span>
              <div class="hud-nos-bottles">
                <div class="hud-nos-bottle"><div class="hud-nos-fill" data-nos-seg="0"></div></div>
                <div class="hud-nos-bottle"><div class="hud-nos-fill" data-nos-seg="1"></div></div>
                <div class="hud-nos-bottle"><div class="hud-nos-fill" data-nos-seg="2"></div></div>
                <div class="hud-nos-bottle"><div class="hud-nos-fill" data-nos-seg="3"></div></div>
                <div class="hud-nos-bottle"><div class="hud-nos-fill" data-nos-seg="4"></div></div>
              </div>
            </div>
            <div class="hud-boost-row">
              <span class="hud-boost-label">PSI</span>
              <div class="hud-boost-track">
                <div class="hud-boost-fill" data-bar="turbo-fill"></div>
              </div>
              <span class="hud-boost-val" data-bar="turbo-val">0.0</span>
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

    // Cache DOM refs & minimap gradients
    this.minimapCanvas = this.hudEl.querySelector('.hud-minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    if (this.minimapCtx) {
      const half = this.minimapCanvas.width * 0.5;
      const bgGrad = this.minimapCtx.createRadialGradient(half, half, 8, half, half, half);
      bgGrad.addColorStop(0, 'rgba(10, 18, 34, 0.78)');
      bgGrad.addColorStop(0.74, 'rgba(6, 11, 22, 0.88)');
      bgGrad.addColorStop(1, 'rgba(3, 6, 14, 0.96)');
      this.minimapBgGrad = bgGrad;

      const coneGrad = this.minimapCtx.createLinearGradient(0, 0, 0, -42);
      coneGrad.addColorStop(0, 'rgba(0, 240, 255, 0.28)');
      coneGrad.addColorStop(1, 'rgba(0, 240, 255, 0)');
      this.minimapConeGrad = coneGrad;
    } else {
      this.minimapBgGrad = null;
      this.minimapConeGrad = null;
    }

    this.posRankWrapEl = this.hudEl.querySelector('[data-pos="rank"]') as HTMLDivElement;
    this.posNumEl = this.hudEl.querySelector('[data-pos="num"]') as HTMLSpanElement;
    this.posOrdEl = this.hudEl.querySelector('[data-pos="ord"]') as HTMLSpanElement;
    this.posTotalEl = this.hudEl.querySelector('[data-pos="total"]') as HTMLSpanElement;
    this.posModeTitleEl = this.hudEl.querySelector('[data-pos="mode-title"]') as HTMLDivElement;
    this.posSubEl = this.hudEl.querySelector('[data-pos="sub"]') as HTMLDivElement;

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

    this.tachWrapEl = this.hudEl.querySelector('.hud-tach-wrap') as HTMLDivElement;
    this.rpmArcEl = this.hudEl.querySelector('[data-tach="arc"]') as SVGPathElement;
    this.speedValEl = this.hudEl.querySelector('[data-tach="speed"]') as HTMLDivElement;
    this.speedUnitEl = this.hudEl.querySelector('[data-tach="unit"]') as HTMLDivElement;
    this.gearEl = this.hudEl.querySelector('[data-tach="gear"]') as HTMLSpanElement;

    this.nosRowEl = this.hudEl.querySelector('[data-nos="row"]') as HTMLDivElement;
    this.nosBottleEls = Array.from(this.hudEl.querySelectorAll<HTMLDivElement>('.hud-nos-bottle'));
    this.nosFillEls = Array.from(this.hudEl.querySelectorAll<HTMLDivElement>('[data-nos-seg]'));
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

    this.posRankWrapEl.classList.toggle('hidden', !isRace);
    this.posModeTitleEl.classList.toggle('hidden', isRace);
    if (!isRace) {
      this.posModeTitleEl.textContent = getModeTitle(mode);
    }
    this.posSubEl.textContent = getModeSubtitle(mode);

    this.lapCellEl.classList.toggle('hidden', !isRace && !isTimeAttack);
    this.subCellEl.classList.toggle('hidden', mode === 'free_roam');

    if (isDrift) {
      this.timeLabelEl.textContent = 'TIME LEFT';
      this.subLabelEl.textContent = 'SCORE';
    } else {
      this.timeLabelEl.textContent = 'TIME';
      this.subLabelEl.textContent = 'BEST';
    }

    // Reset cached values on mode entry
    this.lastPos = -1;
    this.lastTotalRacers = -1;
    this.lastLap = -1;
    this.lastTotalLaps = -1;
  }

  private applyTouchLayout(settings: GameSettings): void {
    const showTouch =
      settings.showTouchControls === 'on' ||
      (settings.showTouchControls === 'auto' && this.isTouchDevice);

    this.touchEl.classList.toggle('hidden', !showTouch);
    this.hudEl.classList.toggle('touch-active', showTouch);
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

    // Speed & Unit
    const speed =
      settings.units === 'mph'
        ? Math.round(state.speedKmh * 0.621371)
        : Math.round(state.speedKmh);
    if (speed !== this.lastSpeed) {
      this.lastSpeed = speed;
      this.speedValEl.textContent = String(speed);
    }

    const unitStr = settings.units === 'mph' ? 'MPH' : 'KM/H';
    if (unitStr !== this.lastUnit) {
      this.lastUnit = unitStr;
      this.speedUnitEl.textContent = unitStr;
    }

    // Gear (VehiclePhysics uses gear === 0 for Reverse, 1+ for forward gears)
    if (state.gear !== this.lastGear) {
      this.lastGear = state.gear;
      if (state.gear <= 0) this.gearEl.textContent = 'R';
      else this.gearEl.textContent = String(state.gear);
    }

    // RPM Arc scaled dynamically to each real car's factory idle..redline range
    const idleRpm = raceData.idleRpm ?? 850;
    const redlineRpm = raceData.redlineRpm ?? 7500;
    const maxScaleRpm = redlineRpm * 1.06;
    const rpmNorm = Math.max(
      0,
      Math.min(1, (state.rpm - idleRpm) / Math.max(1000, maxScaleRpm - idleRpm))
    );
    const dashOffset = this.arcTotalLength * (1 - rpmNorm);
    this.rpmArcEl.style.strokeDashoffset = dashOffset.toFixed(1);

    const isRedline = state.rpm >= redlineRpm * 0.92;
    if (isRedline !== this.lastRedline) {
      this.lastRedline = isRedline;
      this.tachWrapEl.classList.toggle('redline', isRedline);
    }

    // 5 Segmented Glowing Cyan NOS Bottles (state.nitro is 0..100, 20% per bottle)
    const nosRatio = Math.max(0, Math.min(1, state.nitro / 100));
    for (let i = 0; i < 5; i++) {
      const segFill = Math.max(0, Math.min(1, (nosRatio - i * 0.2) * 5));
      this.nosFillEls[i].style.width = `${(segFill * 100).toFixed(1)}%`;
      this.nosBottleEls[i].classList.toggle('full', segFill >= 0.99);
      this.nosBottleEls[i].classList.toggle('empty', segFill <= 0.01);
    }

    if (state.nitroActive !== this.lastNosActive) {
      this.lastNosActive = state.nitroActive;
      this.nosRowEl.classList.toggle('active', state.nitroActive);
    }

    // Compact Boost PSI readout
    const psi = Math.max(0, state.turboPsi);
    const psiNorm = Math.min(100, (psi / 24) * 100);
    this.turboFillEl.style.width = `${psiNorm.toFixed(0)}%`;
    this.turboValEl.textContent = psi.toFixed(1);

    // Top-Left Position indicator (Race mode)
    if (
      raceData.mode === 'race' &&
      (raceData.position !== this.lastPos || raceData.totalRacers !== this.lastTotalRacers)
    ) {
      this.lastPos = raceData.position;
      this.lastTotalRacers = raceData.totalRacers;
      this.posNumEl.textContent = String(raceData.position);
      this.posOrdEl.textContent = getOrdinalSuffix(raceData.position);
      this.posTotalEl.textContent = String(raceData.totalRacers);
    }

    // Top-Center Lap / Time / Best
    if (
      (raceData.mode === 'race' || raceData.mode === 'time_attack') &&
      (raceData.lap !== this.lastLap || raceData.totalLaps !== this.lastTotalLaps)
    ) {
      this.lastLap = raceData.lap;
      this.lastTotalLaps = raceData.totalLaps;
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

    // Circular Minimap
    this.drawMinimap(raceData);
  }

  private drawMinimap(data: RaceHudData): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;

    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radius = cx - 2;
    const scale = 0.28;

    ctx.clearRect(0, 0, w, h);

    ctx.save();
    // Circular radar mask
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    // Midnight radial backdrop
    ctx.fillStyle = this.minimapBgGrad ?? 'rgba(6, 10, 20, 0.88)';
    ctx.fillRect(0, 0, w, h);

    // Subtle radar range rings
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.75, 0, Math.PI * 2);
    ctx.stroke();

    // World-space rotated map (player heading always UP)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(data.playerPos.yaw);
    ctx.translate(-data.playerPos.x * scale, -data.playerPos.z * scale);

    // Clean glowing road ribbon
    const pts = data.minimapPoints;
    if (pts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x * scale, pts[0].z * scale);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * scale, pts[i].z * scale);
      }
      ctx.closePath();
      ctx.lineJoin = 'round';

      // Dark road casing
      ctx.lineWidth = 11;
      ctx.strokeStyle = 'rgba(20, 32, 54, 0.88)';
      ctx.stroke();

      // Frosted silver-cyan road surface
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = 'rgba(210, 242, 255, 0.36)';
      ctx.stroke();

      // Crisp glowing neon racing line
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.88)';
      ctx.stroke();
    }

    // Checkpoints
    ctx.fillStyle = '#ffb800';
    for (let i = 0; i < data.checkpoints.length; i++) {
      const cp = data.checkpoints[i];
      ctx.beginPath();
      ctx.arc(cp.x * scale, cp.z * scale, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rival dots (neon magenta with bright center)
    for (let i = 0; i < data.aiPositions.length; i++) {
      const ai = data.aiPositions[i];
      const ax = ai.x * scale;
      const az = ai.z * scale;
      ctx.beginPath();
      ctx.arc(ax, az, 4.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 42, 133, 0.95)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ax, az, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    ctx.restore();

    // Forward radar cone + Player chevron at center
    ctx.save();
    ctx.translate(cx, cy);

    if (this.minimapConeGrad) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-20, -40);
      ctx.lineTo(20, -40);
      ctx.closePath();
      ctx.fillStyle = this.minimapConeGrad;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.2, 6);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-6.2, 6);
    ctx.closePath();
    ctx.fillStyle = '#00f0ff';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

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
