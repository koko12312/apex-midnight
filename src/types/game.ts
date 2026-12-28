export type Drivetrain = 'FWD' | 'RWD' | 'AWD';

export type EngineType =
  | 'I4_NA'
  | 'I4_TURBO'
  | 'I6_TT'
  | 'FLAT6_TURBO'
  | 'FLAT6_TT'
  | 'V8_FPC_NA'
  | 'V8_SC'
  | 'V8_TT'
  | 'V8_TT_HYBRID'
  | 'V10_NA'
  | 'V12_NA'
  | 'V12_TT';

export type PaintFinish =
  | 'gloss'
  | 'metallic'
  | 'matte'
  | 'pearlescent'
  | 'satin'
  | 'chrome';

export type SpoilerStyle =
  | 'none'
  | 'lip'
  | 'street'
  | 'gt_carbon'
  | 'chassis';

export type RimStyle =
  | 'five_spoke'
  | 'mesh'
  | 'six_spoke'
  | 'turbofan'
  | 'deep_dish';

export type HoodStyle = 'body' | 'carbon' | 'matte_black';

export type GameMode = 'race' | 'drift' | 'time_attack' | 'free_roam';

export type QualityLevel = 'low' | 'medium' | 'high';

export type SteeringMode = 'buttons' | 'wheel' | 'tilt';

export type AssistPreset = 'arcade' | 'sport' | 'sim';

export type CameraMode =
  | 'chase_near'
  | 'chase_far'
  | 'hood'
  | 'bumper'
  | 'orbit';

export interface CarBodyProfile {
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  trackWidth: number;
  frontOverhang: number;
  rearOverhang: number;
  cabinLength: number;
  cabinHeight: number;
  noseSlope: number;
  rearDeckHeight: number;
  style: 'jdm' | 'muscle' | 'skyline' | 'exotic' | 'supercar' | 'hypercar';
}

export interface CarRigOverride {
  rotationYOffset?: number;
  groundOffset?: number;
  wheelRadius?: [number, number, number, number];
  wheelPos?: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number]
  ];
  nitroAnchor?: [[number, number, number], [number, number, number]];
  lampZ?: [number, number];
}

export interface CarSpec {
  id: string;
  year: number;
  name: string;
  brand: string;
  category: string;
  price: number;
  drivetrain: Drivetrain;
  awdFrontSplit: number;
  engineType: EngineType;
  engineCode: string;
  transmissionName: string;
  torqueCurve: [number, number][];
  idleRpm: number;
  redlineRpm: number;
  maxRpm: number;
  gearRatios: number[];
  finalDrive: number;
  shiftTime: number;
  massKg: number;
  frontWeightBias: number;
  cgHeight: number;
  dragCoeff: number;
  frontalAreaM2: number;
  downforceCoeff: number;
  wheelRadiusM: number;
  tireGrip: number;
  driftGripRatio: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  antiRollStiffness: number;
  maxSteerAngle: number;
  brakeForce: number;
  turboMaxPsi: number;
  turboThresholdRpm: number;
  turboSpoolRate: number;
  hybridTorqueNm: number;
  yawInertiaFactor: number;
  hasPopupHeadlights?: boolean;
  defaultColor: string;
  body: CarBodyProfile;
  glbPath: string;
  glbUrl?: string;
  rigOverride?: CarRigOverride;
  realStatsNote: string;
}

export interface CarUpgrades {
  engine: number;
  turbo: number;
  transmission: number;
  tires: number;
  suspension: number;
  brakes: number;
  weight: number;
  nitrous: number;
}

export interface CarVisuals {
  primaryColor: string;
  secondaryColor: string;
  finish: PaintFinish;
  hood: HoodStyle;
  spoiler: SpoilerStyle;
  rimStyle: RimStyle;
  rimColor: string;
  caliperColor: string;
  underglowEnabled: boolean;
  underglowColor: string;
  windowTint: number;
  headlightColor: string;
  flameColor: string;
  popupsOpen?: boolean;
  customGlbDataUrl?: string;
}

export interface CarTuning {
  finalDriveOffset: number;
  stiffnessOffset: number;
  rideHeightOffset: number;
  camberFront: number;
  camberRear: number;
  brakeBalance: number;
  driftBias: number;
}

export interface ComputedCarStats {
  pi: number;
  piClass: 'D' | 'C' | 'B' | 'A' | 'S' | 'S2';
  hp: number;
  torqueNm: number;
  weightKg: number;
  topSpeedKmh: number;
  zeroToHundred: number;
  handlingScore: number;
  brakingScore: number;
}

export interface ControlInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: number;
  nitro: number;
  shiftUp: boolean;
  shiftDown: boolean;
  reset: boolean;
}

export interface WheelRuntime {
  compression: number;
  spinAngle: number;
  steerAngle: number;
  slipRatio: number;
  slipAngle: number;
  load: number;
  onGround: boolean;
  skidIntensity: number;
  worldPos: { x: number; y: number; z: number };
}

export interface VehicleState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  yawRate: number;
  pitch: number;
  roll: number;
  heave: number;
  speedKmh: number;
  localVx: number;
  localVz: number;
  rpm: number;
  gear: number;
  shifting: boolean;
  shiftTimer: number;
  turboPsi: number;
  nitro: number;
  nitroActive: boolean;
  throttle: number;
  brake: number;
  handbrake: number;
  steerAngle: number;
  brakeLight: boolean;
  backfireTimer: number;
  driftAngleDeg: number;
  isDrifting: boolean;
  currentDriftScore: number;
  driftMultiplier: number;
  driftChainTime: number;
  totalDriftScore: number;
  offRoad: boolean;
  wallScrapeIntensity: number;
  wallScrapePoint: { x: number; y: number; z: number } | null;
  wheels: [WheelRuntime, WheelRuntime, WheelRuntime, WheelRuntime];
}

export interface TrackSample {
  s: number;
  t: number;
  point: { x: number; y: number; z: number };
  tangent: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
  lateralOffset: number;
  halfWidth: number;
  curvature: number;
  surface: 'asphalt' | 'curb' | 'offroad';
  inTunnel: boolean;
  distToWall: number;
}

export interface GameSettings {
  quality: QualityLevel;
  steeringMode: SteeringMode;
  assistPreset: AssistPreset;
  abs: boolean;
  tcs: boolean;
  manualTransmission: boolean;
  units: 'kmh' | 'mph';
  masterVolume: number;
  engineVolume: number;
  sfxVolume: number;
  showTouchControls: 'auto' | 'on' | 'off';
}

export interface SaveData {
  credits: number;
  ownedCarIds: string[];
  selectedCarId: string;
  upgrades: Record<string, CarUpgrades>;
  visuals: Record<string, CarVisuals>;
  tuning: Record<string, CarTuning>;
  bestLapMs: number | null;
  bestDriftScore: number;
  racesWon: number;
  settings: GameSettings;
}
