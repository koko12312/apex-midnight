import {
  CAR_ROSTER,
  PAINT_SWATCHES,
  RIM_CATALOG,
  SPOILER_CATALOG,
  UPGRADE_COSTS,
  UPGRADE_TIERS,
  computeCarStats,
  getCarSpec
} from '../data/cars';
import { SaveManager } from '../state/SaveManager';
import {
  AssistPreset,
  CarTuning,
  CarUpgrades,
  CarVisuals,
  GameMode,
  GameSettings,
  HoodStyle,
  PaintFinish,
  QualityLevel,
  SteeringMode
} from '../types/game';

export interface MenuGarageCallbacks {
  onStartMode: (mode: GameMode) => void;
  onSelectOrBuyCar: (carId: string) => void;
  onUpgradePart: (carId: string, part: keyof CarUpgrades) => void;
  onVisualChange: (carId: string, patch: Partial<CarVisuals>) => void;
  onTuningChange: (carId: string, patch: Partial<CarTuning>) => void;
  onResetTuning: (carId: string) => void;
  onImportGlb: (carId: string, dataUrl: string | undefined) => void;
  onSettingsChange: (patch: Partial<GameSettings>) => void;
  onGarageFocus: (
    focus: 'overview' | 'paint' | 'wheels' | 'aero' | 'engine' | 'lighting'
  ) => void;
  onPlayClick: () => void;
}

type GarageTab = 'cars' | 'upgrades' | 'visuals' | 'tuning';

const UPGRADE_PARTS: { key: keyof CarUpgrades; label: string }[] = [
  { key: 'engine', label: 'Engine Block' },
  { key: 'turbo', label: 'Turbo / Forced Ind.' },
  { key: 'transmission', label: 'Transmission' },
  { key: 'tires', label: 'Racing Tires' },
  { key: 'suspension', label: 'Coilover Suspension' },
  { key: 'brakes', label: 'Carbon Brakes' },
  { key: 'weight', label: 'Weight Reduction' },
  { key: 'nitrous', label: 'Nitrous Oxide' }
];

const PAINT_FINISHES: { id: PaintFinish; label: string }[] = [
  { id: 'gloss', label: 'Gloss' },
  { id: 'metallic', label: 'Metallic' },
  { id: 'matte', label: 'Matte' },
  { id: 'pearlescent', label: 'Pearl' },
  { id: 'satin', label: 'Satin' },
  { id: 'chrome', label: 'Chrome' }
];

const HOOD_STYLES: { id: HoodStyle; label: string }[] = [
  { id: 'body', label: 'Body Color' },
  { id: 'carbon', label: 'Carbon Fiber' },
  { id: 'matte_black', label: 'Matte Black' }
];

export class MenuAndGarageUI {
  private readonly root: HTMLElement;
  private readonly saveManager: SaveManager;
  private readonly callbacks: MenuGarageCallbacks;

  private readonly menuEl: HTMLDivElement;
  private readonly garageEl: HTMLDivElement;
  private readonly settingsEl: HTMLDivElement;

  private readonly menuCreditsEl: HTMLDivElement;
  private readonly menuCarBannerEl: HTMLDivElement;

  private readonly garageCreditsEl: HTMLDivElement;
  private readonly garageCarTitleEl: HTMLDivElement;
  private readonly garageCarSubEl: HTMLDivElement;
  private readonly garagePiEl: HTMLDivElement;
  private readonly garageDrawerEl: HTMLDivElement;
  private readonly garageTabsEl: HTMLDivElement;

  private activeTab: GarageTab = 'cars';
  private hoveredUpgrade: keyof CarUpgrades | null = null;
  private cleanupFns: (() => void)[] = [];

  constructor(
    root: HTMLElement,
    saveManager: SaveManager,
    callbacks: MenuGarageCallbacks
  ) {
    this.root = root;
    this.saveManager = saveManager;
    this.callbacks = callbacks;

    // 1. Main Menu
    this.menuEl = document.createElement('div');
    this.menuEl.className = 'menu-root hidden';
    this.menuEl.innerHTML = `
      <div class="menu-header">
        <div class="brand-lockup">
          <h1 class="brand-title">APEX MIDNIGHT</h1>
          <div class="brand-sub">UNDERGROUND STREET &amp; DRIFT SERIES</div>
        </div>
        <div class="menu-header-right">
          <div class="credits-pill glass-panel" data-menu="credits">0 CR</div>
        </div>
      </div>

      <div class="menu-car-banner glass-panel" data-menu="car-banner"></div>

      <div class="menu-footer">
        <div class="mode-grid">
          <button class="mode-card" data-mode="race">
            <div class="mode-card-title">STREET RACE</div>
            <div class="mode-card-desc">3-Lap Midnight Circuit vs AI Rivals</div>
          </button>
          <button class="mode-card drift" data-mode="drift">
            <div class="mode-card-title">DRIFT CHALLENGE</div>
            <div class="mode-card-desc">Chain Angle &amp; Speed for High Multipliers</div>
          </button>
          <button class="mode-card" data-mode="time_attack">
            <div class="mode-card-title">TIME ATTACK</div>
            <div class="mode-card-desc">Solo Hotlap &amp; Sector Record Hunt</div>
          </button>
          <button class="mode-card" data-mode="free_roam">
            <div class="mode-card-title">FREE ROAM</div>
            <div class="mode-card-desc">Open Midnight Highway &amp; Speed Traps</div>
          </button>
        </div>
        <div class="menu-bottom-actions">
          <button class="neon-btn primary" data-menu-act="garage">GARAGE &amp; TUNING</button>
          <button class="neon-btn" data-menu-act="settings">SETTINGS</button>
        </div>
      </div>
    `;

    // 2. Interactive 3D Garage
    this.garageEl = document.createElement('div');
    this.garageEl.className = 'garage-root hidden';
    this.garageEl.innerHTML = `
      <div class="garage-top">
        <div class="garage-top-left">
          <button class="neon-btn sm" data-garage-act="back">BACK</button>
          <div class="garage-title-stack">
            <div class="garage-title-row">
              <div class="garage-car-title" data-garage="car-title">CAR</div>
              <div data-garage="pi-badge"></div>
            </div>
            <div class="car-telemetry-sub" data-garage="car-sub"></div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="credits-pill glass-panel" data-garage="credits">0 CR</div>
          <button class="neon-btn primary sm" data-garage-act="race">RACE NOW</button>
        </div>
      </div>
      <div class="garage-main">
        <div class="garage-drawer glass-panel" data-garage="drawer"></div>
      </div>
      <div class="garage-tabs" data-garage="tabs">
        <button class="garage-tab-btn active" data-tab="cars">CARS</button>
        <button class="garage-tab-btn" data-tab="upgrades">UPGRADES</button>
        <button class="garage-tab-btn" data-tab="visuals">VISUALS</button>
        <button class="garage-tab-btn" data-tab="tuning">PRO TUNING</button>
      </div>
    `;

    // 3. Settings Modal
    this.settingsEl = document.createElement('div');
    this.settingsEl.className = 'modal-backdrop hidden';
    this.settingsEl.innerHTML = `
      <div class="modal-card glass-panel" data-settings="card"></div>
    `;

    this.root.appendChild(this.menuEl);
    this.root.appendChild(this.garageEl);
    this.root.appendChild(this.settingsEl);

    this.menuCreditsEl = this.menuEl.querySelector('[data-menu="credits"]') as HTMLDivElement;
    this.menuCarBannerEl = this.menuEl.querySelector('[data-menu="car-banner"]') as HTMLDivElement;
    this.garageCreditsEl = this.garageEl.querySelector('[data-garage="credits"]') as HTMLDivElement;
    this.garageCarTitleEl = this.garageEl.querySelector('[data-garage="car-title"]') as HTMLDivElement;
    this.garageCarSubEl = this.garageEl.querySelector('[data-garage="car-sub"]') as HTMLDivElement;
    this.garagePiEl = this.garageEl.querySelector('[data-garage="pi-badge"]') as HTMLDivElement;
    this.garageDrawerEl = this.garageEl.querySelector('[data-garage="drawer"]') as HTMLDivElement;
    this.garageTabsEl = this.garageEl.querySelector('[data-garage="tabs"]') as HTMLDivElement;

    this.bindEvents();
  }

  private bindEvents(): void {
    const onMenuClick = (e: Event) => {
      const target = e.target as HTMLElement;
      const modeBtn = target.closest<HTMLElement>('[data-mode]');
      if (modeBtn) {
        this.callbacks.onPlayClick();
        this.callbacks.onStartMode(modeBtn.dataset.mode as GameMode);
        return;
      }
      const actBtn = target.closest<HTMLElement>('[data-menu-act]');
      if (actBtn) {
        this.callbacks.onPlayClick();
        if (actBtn.dataset.menuAct === 'garage') {
          this.showGarage();
        } else if (actBtn.dataset.menuAct === 'settings') {
          this.showSettingsModal(true);
        }
      }
    };
    this.menuEl.addEventListener('click', onMenuClick);
    this.cleanupFns.push(() => this.menuEl.removeEventListener('click', onMenuClick));

    const onGarageClick = (e: Event) => {
      const target = e.target as HTMLElement;

      const topAct = target.closest<HTMLElement>('[data-garage-act]');
      if (topAct) {
        this.callbacks.onPlayClick();
        if (topAct.dataset.garageAct === 'back') {
          this.showMainMenu();
        } else if (topAct.dataset.garageAct === 'race') {
          this.callbacks.onStartMode('race');
        }
        return;
      }

      const tabBtn = target.closest<HTMLElement>('[data-tab]');
      if (tabBtn) {
        this.callbacks.onPlayClick();
        this.activeTab = tabBtn.dataset.tab as GarageTab;
        this.hoveredUpgrade = null;
        this.updateTabButtons();
        this.focusCameraForTab(this.activeTab);
        this.renderGarageDrawer();
        return;
      }

      const carBtn = target.closest<HTMLElement>('[data-car-id]');
      if (carBtn) {
        this.callbacks.onPlayClick();
        const carId = carBtn.dataset.carId!;
        this.callbacks.onSelectOrBuyCar(carId);
        this.refresh();
        return;
      }

      const upgBtn = target.closest<HTMLElement>('[data-upg-part]');
      if (upgBtn) {
        this.callbacks.onPlayClick();
        const part = upgBtn.dataset.upgPart as keyof CarUpgrades;
        this.callbacks.onUpgradePart(this.saveManager.getSelectedCarId(), part);
        this.refresh();
        return;
      }

      const visBtn = target.closest<HTMLElement>('[data-vis-key]');
      if (visBtn) {
        this.callbacks.onPlayClick();
        const key = visBtn.dataset.visKey as keyof CarVisuals;
        const val = visBtn.dataset.visVal!;
        const carId = this.saveManager.getSelectedCarId();
        if (key === 'underglowEnabled') {
          this.callbacks.onVisualChange(carId, {
            underglowEnabled: val === 'true'
          });
        } else if (key === 'popupsOpen') {
          this.callbacks.onVisualChange(carId, {
            popupsOpen: val === 'true'
          });
        } else {
          this.callbacks.onVisualChange(carId, { [key]: val } as Partial<CarVisuals>);
        }
        if (key === 'rimStyle' || key === 'rimColor' || key === 'caliperColor') {
          this.callbacks.onGarageFocus('wheels');
        } else if (key === 'spoiler' || key === 'hood') {
          this.callbacks.onGarageFocus('aero');
        } else if (
          key === 'underglowEnabled' ||
          key === 'underglowColor' ||
          key === 'headlightColor' ||
          key === 'flameColor' ||
          key === 'popupsOpen'
        ) {
          this.callbacks.onGarageFocus('lighting');
        } else {
          this.callbacks.onGarageFocus('paint');
        }
        this.renderGarageDrawer();
        return;
      }

      const resetTuneBtn = target.closest<HTMLElement>('[data-tune-reset]');
      if (resetTuneBtn) {
        this.callbacks.onPlayClick();
        this.callbacks.onResetTuning(this.saveManager.getSelectedCarId());
        this.refresh();
        return;
      }

      const clearGlbBtn = target.closest<HTMLElement>('[data-glb-clear]');
      if (clearGlbBtn) {
        this.callbacks.onPlayClick();
        this.callbacks.onImportGlb(this.saveManager.getSelectedCarId(), undefined);
        this.renderGarageDrawer();
      }
    };
    this.garageEl.addEventListener('click', onGarageClick);
    this.cleanupFns.push(() => this.garageEl.removeEventListener('click', onGarageClick));

    const onGarageInput = (e: Event) => {
      const target = e.target as HTMLInputElement;
      const carId = this.saveManager.getSelectedCarId();

      if (target.dataset.visInput) {
        const key = target.dataset.visInput as keyof CarVisuals;
        if (key === 'windowTint') {
          this.callbacks.onVisualChange(carId, { windowTint: parseFloat(target.value) });
        } else {
          this.callbacks.onVisualChange(carId, {
            [key]: target.value
          } as Partial<CarVisuals>);
        }
        return;
      }

      if (target.dataset.tuneKey) {
        const key = target.dataset.tuneKey as keyof CarTuning;
        const val = parseFloat(target.value);
        this.callbacks.onTuningChange(carId, { [key]: val });
        const valSpan = this.garageDrawerEl.querySelector(
          `[data-tune-val="${key}"]`
        );
        if (valSpan) valSpan.textContent = val.toFixed(2);
      }
    };
    this.garageEl.addEventListener('input', onGarageInput);
    this.cleanupFns.push(() => this.garageEl.removeEventListener('input', onGarageInput));

    const onGarageChange = (e: Event) => {
      const target = e.target as HTMLInputElement;
      if (target.dataset.glbUpload !== undefined && target.files?.[0]) {
        const file = target.files[0];
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            this.callbacks.onImportGlb(
              this.saveManager.getSelectedCarId(),
              reader.result
            );
            this.renderGarageDrawer();
          }
        };
        reader.readAsDataURL(file);
      }
    };
    this.garageEl.addEventListener('change', onGarageChange);
    this.cleanupFns.push(() => this.garageEl.removeEventListener('change', onGarageChange));

    const onGarageMouseOver = (e: Event) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-upg-row]');
      const part = (row?.dataset.upgRow as keyof CarUpgrades) ?? null;
      if (part !== this.hoveredUpgrade && this.activeTab === 'upgrades') {
        this.hoveredUpgrade = part;
        this.updateUpgradeStatsHeader();
      }
    };
    this.garageEl.addEventListener('mouseover', onGarageMouseOver);
    this.cleanupFns.push(() =>
      this.garageEl.removeEventListener('mouseover', onGarageMouseOver)
    );

    const onSettingsClick = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target === this.settingsEl || target.closest('[data-set-close]')) {
        this.callbacks.onPlayClick();
        this.showSettingsModal(false);
        return;
      }
      const opt = target.closest<HTMLElement>('[data-set-key]');
      if (opt) {
        this.callbacks.onPlayClick();
        const key = opt.dataset.setKey as keyof GameSettings;
        const rawVal = opt.dataset.setVal!;
        if (key === 'abs' || key === 'tcs' || key === 'manualTransmission') {
          this.callbacks.onSettingsChange({ [key]: rawVal === 'true' });
        } else {
          this.callbacks.onSettingsChange({
            [key]: rawVal
          } as Partial<GameSettings>);
        }
        this.renderSettingsCard();
      }
    };
    this.settingsEl.addEventListener('click', onSettingsClick);
    this.cleanupFns.push(() =>
      this.settingsEl.removeEventListener('click', onSettingsClick)
    );

    const onSettingsInput = (e: Event) => {
      const target = e.target as HTMLInputElement;
      if (!target.dataset.setSlider) return;
      const key = target.dataset.setSlider as keyof GameSettings;
      const val = parseFloat(target.value);
      this.callbacks.onSettingsChange({ [key]: val });
      const label = this.settingsEl.querySelector(`[data-set-sval="${key}"]`);
      if (label) label.textContent = `${Math.round(val * 100)}%`;
    };
    this.settingsEl.addEventListener('input', onSettingsInput);
    this.cleanupFns.push(() =>
      this.settingsEl.removeEventListener('input', onSettingsInput)
    );
  }

  private focusCameraForTab(tab: GarageTab): void {
    if (tab === 'cars') this.callbacks.onGarageFocus('overview');
    else if (tab === 'upgrades') this.callbacks.onGarageFocus('engine');
    else if (tab === 'visuals') this.callbacks.onGarageFocus('paint');
    else this.callbacks.onGarageFocus('wheels');
  }

  private updateTabButtons(): void {
    const btns = this.garageTabsEl.querySelectorAll<HTMLButtonElement>('[data-tab]');
    btns.forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === this.activeTab);
    });
  }

  private renderPiBadge(pi: number, piClass: string): string {
    return `<span class="pi-badge class-${piClass}"><span class="pi-class">${piClass}</span><span class="pi-val">${pi}</span></span>`;
  }

  private formatWeightSplit(frontWeightBias: number): string {
    const front = Math.round(frontWeightBias * 100);
    return `${front}/${100 - front}`;
  }

  public showMainMenu(): void {
    this.garageEl.classList.add('hidden');
    this.settingsEl.classList.add('hidden');
    this.menuEl.classList.remove('hidden');
    this.refresh();
  }

  public showGarage(): void {
    this.menuEl.classList.add('hidden');
    this.settingsEl.classList.add('hidden');
    this.garageEl.classList.remove('hidden');
    this.updateTabButtons();
    this.focusCameraForTab(this.activeTab);
    this.refresh();
  }

  public showSettingsModal(open: boolean): void {
    this.settingsEl.classList.toggle('hidden', !open);
    if (open) {
      this.renderSettingsCard();
    }
  }

  public hideAll(): void {
    this.menuEl.classList.add('hidden');
    this.garageEl.classList.add('hidden');
    this.settingsEl.classList.add('hidden');
  }

  public refresh(): void {
    const credits = this.saveManager.getCredits();
    const carId = this.saveManager.getSelectedCarId();
    const spec = getCarSpec(carId);
    const upgrades = this.saveManager.getUpgrades(carId);
    const tuning = this.saveManager.getTuning(carId);
    const stats = computeCarStats(spec, upgrades, tuning);

    this.menuCreditsEl.textContent = `${credits.toLocaleString()} CR`;
    this.garageCreditsEl.textContent = `${credits.toLocaleString()} CR`;

    const weightSplit = this.formatWeightSplit(spec.frontWeightBias);
    const fullName = `${spec.year} ${spec.name}`;

    this.menuCarBannerEl.innerHTML = `
      <div class="menu-car-banner-info">
        <div class="menu-car-banner-head">
          <div>
            <div class="menu-car-kicker">SELECTED RIDE</div>
            <div class="menu-car-name">${fullName}</div>
          </div>
          ${this.renderPiBadge(stats.pi, stats.piClass)}
        </div>
        <div class="car-telemetry-sub">${spec.engineCode} · ${spec.transmissionName}</div>
        <div class="car-spec-pills">${spec.drivetrain} · ${weightSplit} · ${stats.hp} HP · ${stats.topSpeedKmh} KM/H</div>
        <div class="car-real-note">${spec.realStatsNote}</div>
      </div>
    `;

    this.garageCarTitleEl.textContent = fullName;
    this.garageCarSubEl.textContent = `${spec.engineCode} · ${spec.transmissionName} · ${spec.drivetrain} · ${weightSplit}`;
    this.garagePiEl.innerHTML = this.renderPiBadge(stats.pi, stats.piClass);

    if (!this.garageEl.classList.contains('hidden')) {
      this.renderGarageDrawer();
    }
  }

  private renderGarageDrawer(): void {
    if (this.activeTab === 'cars') this.renderCarsTab();
    else if (this.activeTab === 'upgrades') this.renderUpgradesTab();
    else if (this.activeTab === 'visuals') this.renderVisualsTab();
    else this.renderTuningTab();
  }

  private renderCarsTab(): void {
    const selectedId = this.saveManager.getSelectedCarId();
    const credits = this.saveManager.getCredits();

    let html = `<div class="garage-section-title">DEALERSHIP &amp; GARAGE</div>`;
    for (const car of CAR_ROSTER) {
      const owned = this.saveManager.isCarOwned(car.id);
      const isSelected = car.id === selectedId;
      const stats = computeCarStats(
        car,
        this.saveManager.getUpgrades(car.id),
        this.saveManager.getTuning(car.id)
      );
      const canAfford = credits >= car.price;
      const weightSplit = this.formatWeightSplit(car.frontWeightBias);

      html += `
        <div class="car-list-item ${isSelected ? 'selected' : ''}" data-car-id="${car.id}">
          <div class="car-item-head">
            <span>${car.year} ${car.name}</span>
            ${this.renderPiBadge(stats.pi, stats.piClass)}
          </div>
          <div class="car-telemetry-sub">${car.engineCode} · ${car.transmissionName}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.75rem;color:var(--text-muted);">
            <span>${car.category} · ${car.drivetrain} · ${weightSplit} · ${stats.hp} HP</span>
            <span style="font-weight:700;color:${
              isSelected
                ? 'var(--cyan)'
                : owned
                ? 'var(--green)'
                : canAfford
                ? 'var(--amber)'
                : 'var(--magenta)'
            }">
              ${isSelected ? 'EQUIPPED' : owned ? 'OWNED' : `${car.price.toLocaleString()} CR`}
            </span>
          </div>
          <div class="car-real-note">${car.realStatsNote}</div>
        </div>
      `;
    }
    this.garageDrawerEl.innerHTML = html;
  }

  private getPreviewStatsHtml(): string {
    const carId = this.saveManager.getSelectedCarId();
    const spec = getCarSpec(carId);
    const upg = this.saveManager.getUpgrades(carId);
    const tuning = this.saveManager.getTuning(carId);
    const curr = computeCarStats(spec, upg, tuning);

    let after = curr;
    if (this.hoveredUpgrade && upg[this.hoveredUpgrade] < 4) {
      const nextUpg: CarUpgrades = {
        ...upg,
        [this.hoveredUpgrade]: upg[this.hoveredUpgrade] + 1
      };
      after = computeCarStats(spec, nextUpg, tuning);
    }

    const fmtDelta = (a: number, b: number, unit = '') =>
      b > a ? `<span class="stat-delta">→ ${b}${unit}</span>` : '';

    return `
      <div class="stat-bar-row" style="padding:8px;border-radius:10px;background:rgba(0,0,0,0.28);border:1px solid rgba(255,255,255,0.08);">
        <div class="stat-bar-head"><span>PI Rating</span><span>${curr.pi} ${fmtDelta(curr.pi, after.pi)}</span></div>
        <div class="stat-bar-head"><span>Power</span><span>${curr.hp} HP ${fmtDelta(curr.hp, after.hp, ' HP')}</span></div>
        <div class="stat-bar-head"><span>Top Speed</span><span>${curr.topSpeedKmh} km/h ${fmtDelta(curr.topSpeedKmh, after.topSpeedKmh, ' km/h')}</span></div>
        <div class="stat-bar-head"><span>Handling</span><span>${curr.handlingScore} ${fmtDelta(curr.handlingScore, after.handlingScore)}</span></div>
      </div>
    `;
  }

  private updateUpgradeStatsHeader(): void {
    const el = this.garageDrawerEl.querySelector('[data-upg-stats]');
    if (el) el.innerHTML = this.getPreviewStatsHtml();
  }

  private renderUpgradesTab(): void {
    const carId = this.saveManager.getSelectedCarId();
    const upg = this.saveManager.getUpgrades(carId);
    const credits = this.saveManager.getCredits();

    let html = `
      <div class="garage-section-title">PERFORMANCE UPGRADES</div>
      <div data-upg-stats>${this.getPreviewStatsHtml()}</div>
    `;

    for (const part of UPGRADE_PARTS) {
      const level = upg[part.key];
      const maxed = level >= 4;
      const cost = maxed ? 0 : UPGRADE_COSTS[part.key][level + 1];
      const canBuy = !maxed && credits >= cost;

      let pips = '';
      for (let i = 1; i <= 4; i++) {
        pips += `<span class="upgrade-pip ${i <= level ? 'filled' : ''}"></span>`;
      }

      html += `
        <div class="upgrade-row" data-upg-row="${part.key}">
          <div>
            <div style="font-weight:700;font-size:0.84rem;">${part.label}</div>
            <div style="font-size:0.7rem;color:var(--text-muted);">${UPGRADE_TIERS[level]}</div>
            <div class="upgrade-pips">${pips}</div>
          </div>
          <button class="neon-btn sm ${canBuy ? 'primary' : ''}" data-upg-part="${part.key}" ${
        maxed || !canBuy ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''
      }>
            ${maxed ? 'MAX' : `${cost.toLocaleString()} CR`}
          </button>
        </div>
      `;
    }

    this.garageDrawerEl.innerHTML = html;
  }

  private renderVisualsTab(): void {
    const carId = this.saveManager.getSelectedCarId();
    const spec = getCarSpec(carId);
    const v = this.saveManager.getVisuals(carId);
    const popupsOpen = Boolean(v.popupsOpen);

    const swatchesHtml = PAINT_SWATCHES.map(
      (s) =>
        `<button class="swatch-btn ${
          v.primaryColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''
        }" style="background:${s.hex}" data-vis-key="primaryColor" data-vis-val="${s.hex}" title="${s.name}"></button>`
    ).join('');

    const finishesHtml = PAINT_FINISHES.map(
      (f) =>
        `<button class="chip-btn ${v.finish === f.id ? 'active' : ''}" data-vis-key="finish" data-vis-val="${f.id}">${f.label}</button>`
    ).join('');

    const hoodsHtml = HOOD_STYLES.map(
      (h) =>
        `<button class="chip-btn ${v.hood === h.id ? 'active' : ''}" data-vis-key="hood" data-vis-val="${h.id}">${h.label}</button>`
    ).join('');

    const spoilersHtml = SPOILER_CATALOG.map(
      (s) =>
        `<button class="chip-btn ${v.spoiler === s.id ? 'active' : ''}" data-vis-key="spoiler" data-vis-val="${s.id}">${s.name}</button>`
    ).join('');

    const rimsHtml = RIM_CATALOG.map(
      (r) =>
        `<button class="chip-btn ${v.rimStyle === r.id ? 'active' : ''}" data-vis-key="rimStyle" data-vis-val="${r.id}">${r.name}</button>`
    ).join('');

    this.garageDrawerEl.innerHTML = `
      <div class="garage-section-title">BODY PAINT</div>
      <div class="swatch-grid">${swatchesHtml}</div>
      <div class="setting-row">
        <span>Custom Paint</span>
        <input type="color" value="${v.primaryColor}" data-vis-input="primaryColor" />
      </div>
      <div class="chip-grid">${finishesHtml}</div>

      <div class="garage-section-title">HOOD &amp; AERO</div>
      <div class="chip-grid">${hoodsHtml}</div>
      <div class="chip-grid">${spoilersHtml}</div>

      <div class="garage-section-title">WHEELS &amp; BRAKES</div>
      <div class="chip-grid">${rimsHtml}</div>
      <div class="setting-row">
        <span>Rim Color</span>
        <input type="color" value="${v.rimColor}" data-vis-input="rimColor" />
      </div>
      <div class="setting-row">
        <span>Caliper Color</span>
        <input type="color" value="${v.caliperColor}" data-vis-input="caliperColor" />
      </div>

      <div class="garage-section-title">LIGHTING &amp; GLASS</div>
      ${
        spec.hasPopupHeadlights
          ? `<div class="setting-row">
        <span>Pop-Up Headlights</span>
        <button class="chip-btn popup-toggle-btn ${popupsOpen ? 'active' : ''}" data-vis-key="popupsOpen" data-vis-val="${!popupsOpen}">
          ${popupsOpen ? 'OPEN' : 'CLOSED'}
        </button>
      </div>`
          : ''
      }
      <div class="setting-row">
        <span>Underglow</span>
        <button class="chip-btn ${v.underglowEnabled ? 'active' : ''}" data-vis-key="underglowEnabled" data-vis-val="${!v.underglowEnabled}">
          ${v.underglowEnabled ? 'ON' : 'OFF'}
        </button>
      </div>
      <div class="setting-row">
        <span>Underglow Color</span>
        <input type="color" value="${v.underglowColor}" data-vis-input="underglowColor" />
      </div>
      <div class="setting-row">
        <span>Headlight Tint</span>
        <input type="color" value="${v.headlightColor}" data-vis-input="headlightColor" />
      </div>
      <div class="setting-row">
        <span>Exhaust Flame</span>
        <input type="color" value="${v.flameColor}" data-vis-input="flameColor" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Window Tint</span><span>${Math.round(v.windowTint * 100)}%</span></div>
        <input type="range" min="0" max="1" step="0.05" value="${v.windowTint}" data-vis-input="windowTint" />
      </div>

      <div class="garage-section-title">CUSTOM 3D MODEL (.GLB)</div>
      <div style="display:flex;gap:8px;align-items:center;">
        <label class="neon-btn sm" style="flex:1;">
          IMPORT .GLB
          <input type="file" accept=".glb,.gltf" data-glb-upload style="display:none;" />
        </label>
        ${
          v.customGlbDataUrl
            ? `<button class="neon-btn sm magenta" data-glb-clear>CLEAR</button>`
            : ''
        }
      </div>
    `;
  }

  private renderTuningTab(): void {
    const carId = this.saveManager.getSelectedCarId();
    const t = this.saveManager.getTuning(carId);

    const slider = (
      key: keyof CarTuning,
      label: string,
      min: number,
      max: number,
      step: number
    ) => `
      <div class="slider-row">
        <div class="slider-head">
          <span>${label}</span>
          <span data-tune-val="${key}">${t[key].toFixed(2)}</span>
        </div>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${t[key]}" data-tune-key="${key}" />
      </div>
    `;

    this.garageDrawerEl.innerHTML = `
      <div class="garage-section-title">PRO TUNING SETUP</div>
      ${slider('finalDriveOffset', 'Final Drive Ratio (Accel ↔ Top Speed)', -0.35, 0.35, 0.02)}
      ${slider('stiffnessOffset', 'Suspension Stiffness', -0.4, 0.4, 0.02)}
      ${slider('rideHeightOffset', 'Ride Height', -0.5, 0.5, 0.05)}
      ${slider('camberFront', 'Front Camber (deg)', -6.0, 0.0, 0.25)}
      ${slider('camberRear', 'Rear Camber (deg)', -6.0, 0.0, 0.25)}
      ${slider('brakeBalance', 'Brake Balance (Rear ↔ Front)', 0.35, 0.75, 0.01)}
      ${slider('driftBias', 'Drift Bias (Grip ↔ Loose)', -0.3, 0.6, 0.02)}
      <button class="neon-btn sm amber" data-tune-reset style="margin-top:6px;">RESET TO DEFAULT</button>
    `;
  }

  private renderSettingsCard(): void {
    const s = this.saveManager.getSettings();
    const card = this.settingsEl.querySelector('[data-settings="card"]') as HTMLDivElement;

    const chips = <T extends string>(
      key: keyof GameSettings,
      opts: { val: T; label: string }[],
      current: T
    ) =>
      `<div class="chip-grid">${opts
        .map(
          (o) =>
            `<button class="chip-btn ${current === o.val ? 'active' : ''}" data-set-key="${key}" data-set-val="${o.val}">${o.label}</button>`
        )
        .join('')}</div>`;

    card.innerHTML = `
      <h2 class="modal-title">SETTINGS</h2>
      <div class="setting-row">
        <span>Graphics Quality</span>
        ${chips<QualityLevel>(
          'quality',
          [
            { val: 'low', label: 'LOW' },
            { val: 'medium', label: 'MED' },
            { val: 'high', label: 'HIGH' }
          ],
          s.quality
        )}
      </div>
      <div class="setting-row">
        <span>Steering Mode</span>
        ${chips<SteeringMode>(
          'steeringMode',
          [
            { val: 'buttons', label: 'BUTTONS' },
            { val: 'wheel', label: 'WHEEL' },
            { val: 'tilt', label: 'TILT' }
          ],
          s.steeringMode
        )}
      </div>
      <div class="setting-row">
        <span>Handling Assist</span>
        ${chips<AssistPreset>(
          'assistPreset',
          [
            { val: 'arcade', label: 'ARCADE' },
            { val: 'sport', label: 'SPORT' },
            { val: 'sim', label: 'SIM' }
          ],
          s.assistPreset
        )}
      </div>
      <div class="setting-row">
        <span>ABS Brakes</span>
        <button class="chip-btn ${s.abs ? 'active' : ''}" data-set-key="abs" data-set-val="${!s.abs}">${s.abs ? 'ON' : 'OFF'}</button>
      </div>
      <div class="setting-row">
        <span>Traction Control (TCS)</span>
        <button class="chip-btn ${s.tcs ? 'active' : ''}" data-set-key="tcs" data-set-val="${!s.tcs}">${s.tcs ? 'ON' : 'OFF'}</button>
      </div>
      <div class="setting-row">
        <span>Transmission</span>
        <button class="chip-btn ${s.manualTransmission ? 'active' : ''}" data-set-key="manualTransmission" data-set-val="${!s.manualTransmission}">${s.manualTransmission ? 'MANUAL' : 'AUTO'}</button>
      </div>
      <div class="setting-row">
        <span>Speed Units</span>
        ${chips<'kmh' | 'mph'>(
          'units',
          [
            { val: 'kmh', label: 'KM/H' },
            { val: 'mph', label: 'MPH' }
          ],
          s.units
        )}
      </div>
      <div class="setting-row">
        <span>Touch Controls</span>
        ${chips<'auto' | 'on' | 'off'>(
          'showTouchControls',
          [
            { val: 'auto', label: 'AUTO' },
            { val: 'on', label: 'ON' },
            { val: 'off', label: 'OFF' }
          ],
          s.showTouchControls
        )}
      </div>
      <div class="slider-row" style="margin-top:8px;">
        <div class="slider-head"><span>Master Volume</span><span data-set-sval="masterVolume">${Math.round(s.masterVolume * 100)}%</span></div>
        <input type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" data-set-slider="masterVolume" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Engine Volume</span><span data-set-sval="engineVolume">${Math.round(s.engineVolume * 100)}%</span></div>
        <input type="range" min="0" max="1" step="0.05" value="${s.engineVolume}" data-set-slider="engineVolume" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>SFX Volume</span><span data-set-sval="sfxVolume">${Math.round(s.sfxVolume * 100)}%</span></div>
        <input type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" data-set-slider="sfxVolume" />
      </div>
      <div class="settings-attributions">
        <div class="settings-attributions-title">REAL-WORLD DATA &amp; ATTRIBUTIONS</div>
        <div class="settings-attributions-text">Map: &copy; OpenStreetMap contributors (Downtown Miami) &middot; PBR/HDRI: Poly Haven (CC0) &middot; 3D Cars: MIT/Open Community Models</div>
      </div>
      <div class="modal-actions">
        <button class="neon-btn primary" data-set-close>CLOSE</button>
      </div>
    `;
  }

  public dispose(): void {
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
    this.menuEl.remove();
    this.garageEl.remove();
    this.settingsEl.remove();
  }
}
