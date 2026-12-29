import {
  CAR_ROSTER,
  UPGRADE_COSTS,
  createDefaultTuning,
  createDefaultUpgrades,
  createDefaultVisuals,
  getCarSpec
} from '../data/cars';
import {
  CarTuning,
  CarUpgrades,
  CarVisuals,
  GameSettings,
  SaveData
} from '../types/game';

const STORAGE_KEY = 'apex_midnight_save_v2';
const STARTER_CAR_IDS = ['nissan_s15', 'ferrari_458', 'miata_na8'] as const;
const DEFAULT_SELECTED_CAR_ID = 'nissan_s15';
const STARTING_CREDITS = 25000;

export function createDefaultSettings(): GameSettings {
  return {
    quality: 'medium',
    steeringMode: 'buttons',
    assistPreset: 'sport',
    abs: true,
    tcs: false,
    manualTransmission: false,
    units: 'kmh',
    masterVolume: 0.75,
    engineVolume: 0.85,
    sfxVolume: 0.8,
    showTouchControls: 'auto'
  };
}

export class SaveManager {
  private data: SaveData;

  constructor() {
    this.data = this.load();
  }

  private createInitialData(): SaveData {
    const upgrades: Record<string, CarUpgrades> = {};
    const visuals: Record<string, CarVisuals> = {};
    const tuning: Record<string, CarTuning> = {};

    for (const id of STARTER_CAR_IDS) {
      const spec = getCarSpec(id);
      upgrades[id] = createDefaultUpgrades();
      visuals[id] = createDefaultVisuals(spec);
      tuning[id] = createDefaultTuning();
    }

    return {
      credits: STARTING_CREDITS,
      ownedCarIds: [...STARTER_CAR_IDS],
      selectedCarId: DEFAULT_SELECTED_CAR_ID,
      upgrades,
      visuals,
      tuning,
      bestLapMs: null,
      bestDriftScore: 0,
      racesWon: 0,
      settings: createDefaultSettings()
    };
  }

  private load(): SaveData {
    const fallback = this.createInitialData();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const validRosterIds = new Set(CAR_ROSTER.map((c) => c.id));
      const migratedOwned = (
        Array.isArray(parsed.ownedCarIds) ? parsed.ownedCarIds : []
      ).filter((id) => validRosterIds.has(id));
      for (const starterId of STARTER_CAR_IDS) {
        if (validRosterIds.has(starterId) && !migratedOwned.includes(starterId)) {
          migratedOwned.push(starterId);
        }
      }
      if (migratedOwned.length === 0) {
        migratedOwned.push(DEFAULT_SELECTED_CAR_ID);
      }
      const migratedSelected =
        parsed.selectedCarId &&
        validRosterIds.has(parsed.selectedCarId) &&
        migratedOwned.includes(parsed.selectedCarId)
          ? parsed.selectedCarId
          : migratedOwned.includes(DEFAULT_SELECTED_CAR_ID)
            ? DEFAULT_SELECTED_CAR_ID
            : migratedOwned[0];

      const merged: SaveData = {
        ...fallback,
        ...parsed,
        ownedCarIds: migratedOwned,
        selectedCarId: migratedSelected,
        upgrades: { ...fallback.upgrades, ...(parsed.upgrades ?? {}) },
        visuals: { ...fallback.visuals, ...(parsed.visuals ?? {}) },
        tuning: { ...fallback.tuning, ...(parsed.tuning ?? {}) },
        settings: { ...fallback.settings, ...(parsed.settings ?? {}) }
      };
      // Ensure every owned car has complete entries
      for (const id of merged.ownedCarIds) {
        const spec = getCarSpec(id);
        merged.upgrades[id] = {
          ...createDefaultUpgrades(),
          ...(merged.upgrades[id] ?? {})
        };
        merged.visuals[id] = {
          ...createDefaultVisuals(spec),
          ...(merged.visuals[id] ?? {})
        };
        merged.tuning[id] = {
          ...createDefaultTuning(),
          ...(merged.tuning[id] ?? {})
        };
      }
      return merged;
    } catch {
      return fallback;
    }
  }

  public save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota errors (e.g. very large custom GLB)
    }
  }

  public getData(): SaveData {
    return this.data;
  }

  public getCredits(): number {
    return this.data.credits;
  }

  public getSelectedCarId(): string {
    return this.data.selectedCarId;
  }

  public isCarOwned(carId: string): boolean {
    return this.data.ownedCarIds.includes(carId);
  }

  public getUpgrades(carId: string): CarUpgrades {
    if (!this.data.upgrades[carId]) {
      this.data.upgrades[carId] = createDefaultUpgrades();
    }
    return this.data.upgrades[carId];
  }

  public getVisuals(carId: string): CarVisuals {
    if (!this.data.visuals[carId]) {
      this.data.visuals[carId] = createDefaultVisuals(getCarSpec(carId));
    }
    return this.data.visuals[carId];
  }

  public getTuning(carId: string): CarTuning {
    if (!this.data.tuning[carId]) {
      this.data.tuning[carId] = createDefaultTuning();
    }
    return this.data.tuning[carId];
  }

  public getSettings(): GameSettings {
    return this.data.settings;
  }

  public selectCar(carId: string): boolean {
    if (!this.isCarOwned(carId)) return false;
    this.data.selectedCarId = carId;
    this.save();
    return true;
  }

  public buyCar(carId: string): boolean {
    const spec = getCarSpec(carId);
    if (this.isCarOwned(carId)) {
      return this.selectCar(carId);
    }
    if (this.data.credits < spec.price) return false;
    this.data.credits -= spec.price;
    this.data.ownedCarIds.push(carId);
    this.data.selectedCarId = carId;
    this.data.upgrades[carId] = createDefaultUpgrades();
    this.data.visuals[carId] = createDefaultVisuals(spec);
    this.data.tuning[carId] = createDefaultTuning();
    this.save();
    return true;
  }

  public purchaseUpgrade(
    carId: string,
    part: keyof CarUpgrades
  ): { ok: boolean; newLevel: number } {
    if (!this.isCarOwned(carId)) return { ok: false, newLevel: 0 };
    const upg = this.getUpgrades(carId);
    const current = upg[part];
    if (current >= 4) return { ok: false, newLevel: current };
    const next = current + 1;
    const cost = UPGRADE_COSTS[part][next];
    if (this.data.credits < cost) return { ok: false, newLevel: current };
    this.data.credits -= cost;
    upg[part] = next;
    this.save();
    return { ok: true, newLevel: next };
  }

  public updateVisuals(carId: string, patch: Partial<CarVisuals>): CarVisuals {
    const v = this.getVisuals(carId);
    Object.assign(v, patch);
    this.save();
    return v;
  }

  public updateTuning(carId: string, patch: Partial<CarTuning>): CarTuning {
    const t = this.getTuning(carId);
    Object.assign(t, patch);
    this.save();
    return t;
  }

  public resetTuning(carId: string): CarTuning {
    this.data.tuning[carId] = createDefaultTuning();
    this.save();
    return this.data.tuning[carId];
  }

  public updateSettings(patch: Partial<GameSettings>): GameSettings {
    Object.assign(this.data.settings, patch);
    this.save();
    return this.data.settings;
  }

  public addCredits(amount: number): void {
    if (amount <= 0) return;
    this.data.credits += Math.round(amount);
    this.save();
  }

  public recordRaceResult(opts: {
    won?: boolean;
    lapMs?: number | null;
    driftScore?: number;
    rewardCredits?: number;
  }): void {
    if (opts.won) this.data.racesWon += 1;
    if (
      opts.lapMs &&
      opts.lapMs > 0 &&
      (this.data.bestLapMs === null || opts.lapMs < this.data.bestLapMs)
    ) {
      this.data.bestLapMs = opts.lapMs;
    }
    if (opts.driftScore && opts.driftScore > this.data.bestDriftScore) {
      this.data.bestDriftScore = Math.round(opts.driftScore);
    }
    if (opts.rewardCredits && opts.rewardCredits > 0) {
      this.data.credits += Math.round(opts.rewardCredits);
    }
    this.save();
  }
}
