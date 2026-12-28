import {
  CarSpec,
  CarTuning,
  CarUpgrades,
  CarVisuals,
  ComputedCarStats,
  RimStyle,
  SpoilerStyle
} from '../types/game';

export const UPGRADE_TIERS = ['Stock', 'Street', 'Sport', 'Pro', 'Race'] as const;

export const UPGRADE_COSTS: Record<keyof CarUpgrades, number[]> = {
  engine: [0, 2200, 5200, 10500, 19500],
  turbo: [0, 2500, 6000, 12000, 22000],
  transmission: [0, 1600, 3800, 7500, 14000],
  tires: [0, 1800, 4200, 8800, 16000],
  suspension: [0, 1500, 3500, 7000, 13000],
  brakes: [0, 1400, 3200, 6400, 11800],
  weight: [0, 2000, 4800, 9600, 18000],
  nitrous: [0, 1800, 4000, 8200, 15000]
};

export const PAINT_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Midnight Cyan', hex: '#00d8ff' },
  { name: 'Neon Magenta', hex: '#ff2a85' },
  { name: 'Bayside Blue', hex: '#1458ff' },
  { name: 'Apex Orange', hex: '#ff5e1a' },
  { name: 'Crimson Red', hex: '#e01b24' },
  { name: 'Venom Lime', hex: '#76ff03' },
  { name: 'Solar Gold', hex: '#ffc400' },
  { name: 'Pearl White', hex: '#f0f4fa' },
  { name: 'Gunmetal', hex: '#434b59' },
  { name: 'Obsidian', hex: '#11141b' },
  { name: 'Royal Violet', hex: '#7b2cbf' },
  { name: 'Emerald', hex: '#00c896' }
];

export const RIM_CATALOG: { id: RimStyle; name: string }[] = [
  { id: 'five_spoke', name: '5-Spoke Forged' },
  { id: 'mesh', name: 'BBS Mesh' },
  { id: 'six_spoke', name: 'TE6 Street' },
  { id: 'turbofan', name: 'Aero Turbofan' },
  { id: 'deep_dish', name: 'Deep Dish Drift' }
];

export const SPOILER_CATALOG: { id: SpoilerStyle; name: string }[] = [
  { id: 'none', name: 'Clean Deck' },
  { id: 'lip', name: 'Ducktail Lip' },
  { id: 'street', name: 'Street Wing' },
  { id: 'gt_carbon', name: 'GT Carbon' },
  { id: 'chassis', name: 'Chassis Mount' }
];

export const CAR_ROSTER: CarSpec[] = [
  {
    id: 'kurogane_s15',
    name: 'Kurogane S15-R',
    brand: 'Kurogane',
    category: 'JDM Drift',
    price: 0,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'I4_TURBO',
    torqueCurve: [
      [1000, 175],
      [2500, 235],
      [4200, 315],
      [5800, 330],
      [7000, 295],
      [7800, 240]
    ],
    idleRpm: 950,
    redlineRpm: 7400,
    maxRpm: 7900,
    gearRatios: [3.62, 2.19, 1.54, 1.18, 0.96, 0.79],
    finalDrive: 3.9,
    shiftTime: 0.16,
    massKg: 1240,
    frontWeightBias: 0.54,
    cgHeight: 0.44,
    dragCoeff: 0.31,
    downforceCoeff: 0.45,
    tireGrip: 1.12,
    driftGripRatio: 0.78,
    suspensionStiffness: 42000,
    suspensionDamping: 4200,
    antiRollStiffness: 18000,
    maxSteerAngle: 0.66,
    brakeForce: 14500,
    turboMaxPsi: 14,
    defaultColor: '#00d8ff',
    body: {
      length: 4.44,
      width: 1.84,
      height: 1.27,
      wheelbase: 2.54,
      trackWidth: 1.58,
      frontOverhang: 0.92,
      rearOverhang: 0.98,
      cabinLength: 1.85,
      cabinHeight: 0.43,
      noseSlope: 0.24,
      rearDeckHeight: 0.78,
      style: 'jdm'
    }
  },
  {
    id: 'valkyrie_gt350',
    name: 'Valkyrie GT-350',
    brand: 'Valkyrie',
    category: 'Street Muscle',
    price: 25000,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'V8_SC',
    torqueCurve: [
      [1000, 390],
      [2200, 520],
      [3800, 595],
      [5200, 580],
      [6400, 525],
      [7100, 440]
    ],
    idleRpm: 800,
    redlineRpm: 6700,
    maxRpm: 7200,
    gearRatios: [3.35, 2.08, 1.48, 1.14, 0.92, 0.74],
    finalDrive: 3.55,
    shiftTime: 0.19,
    massKg: 1580,
    frontWeightBias: 0.56,
    cgHeight: 0.48,
    dragCoeff: 0.34,
    downforceCoeff: 0.5,
    tireGrip: 1.14,
    driftGripRatio: 0.76,
    suspensionStiffness: 46000,
    suspensionDamping: 4600,
    antiRollStiffness: 21000,
    maxSteerAngle: 0.6,
    brakeForce: 16500,
    turboMaxPsi: 11,
    defaultColor: '#ff5e1a',
    body: {
      length: 4.72,
      width: 1.94,
      height: 1.35,
      wheelbase: 2.72,
      trackWidth: 1.66,
      frontOverhang: 1.0,
      rearOverhang: 1.0,
      cabinLength: 1.9,
      cabinHeight: 0.45,
      noseSlope: 0.14,
      rearDeckHeight: 0.84,
      style: 'muscle'
    }
  },
  {
    id: 'ryuji_r34',
    name: 'Ryuji R34 Apex',
    brand: 'Ryuji',
    category: 'Tuner Legend',
    price: 45000,
    drivetrain: 'AWD',
    awdFrontSplit: 0.3,
    engineType: 'I6_TT',
    torqueCurve: [
      [1000, 230],
      [2800, 340],
      [4500, 445],
      [6200, 465],
      [7500, 420],
      [8400, 355]
    ],
    idleRpm: 950,
    redlineRpm: 7900,
    maxRpm: 8500,
    gearRatios: [3.54, 2.26, 1.59, 1.22, 0.98, 0.8],
    finalDrive: 4.05,
    shiftTime: 0.14,
    massKg: 1460,
    frontWeightBias: 0.55,
    cgHeight: 0.45,
    dragCoeff: 0.32,
    downforceCoeff: 0.7,
    tireGrip: 1.24,
    driftGripRatio: 0.82,
    suspensionStiffness: 49000,
    suspensionDamping: 4800,
    antiRollStiffness: 23000,
    maxSteerAngle: 0.62,
    brakeForce: 17500,
    turboMaxPsi: 18,
    defaultColor: '#1458ff',
    body: {
      length: 4.6,
      width: 1.88,
      height: 1.33,
      wheelbase: 2.66,
      trackWidth: 1.61,
      frontOverhang: 0.95,
      rearOverhang: 0.99,
      cabinLength: 1.95,
      cabinHeight: 0.45,
      noseSlope: 0.18,
      rearDeckHeight: 0.82,
      style: 'skyline'
    }
  },
  {
    id: 'corsa_488',
    name: 'Corsa Stradale 488',
    brand: 'Corsa',
    category: 'Exotic Coupe',
    price: 85000,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'V8_TT',
    torqueCurve: [
      [1000, 360],
      [2500, 560],
      [4200, 720],
      [6000, 755],
      [7500, 680],
      [8300, 590]
    ],
    idleRpm: 1000,
    redlineRpm: 7900,
    maxRpm: 8400,
    gearRatios: [3.42, 2.28, 1.65, 1.27, 1.02, 0.84, 0.7],
    finalDrive: 3.7,
    shiftTime: 0.08,
    massKg: 1390,
    frontWeightBias: 0.43,
    cgHeight: 0.39,
    dragCoeff: 0.29,
    downforceCoeff: 0.95,
    tireGrip: 1.31,
    driftGripRatio: 0.81,
    suspensionStiffness: 55000,
    suspensionDamping: 5200,
    antiRollStiffness: 26000,
    maxSteerAngle: 0.58,
    brakeForce: 20500,
    turboMaxPsi: 19,
    defaultColor: '#e01b24',
    body: {
      length: 4.56,
      width: 1.97,
      height: 1.2,
      wheelbase: 2.65,
      trackWidth: 1.69,
      frontOverhang: 0.94,
      rearOverhang: 0.97,
      cabinLength: 1.72,
      cabinHeight: 0.39,
      noseSlope: 0.3,
      rearDeckHeight: 0.74,
      style: 'exotic'
    }
  },
  {
    id: 'aether_v10',
    name: 'Aether V10 GT',
    brand: 'Aether',
    category: 'Supercar',
    price: 130000,
    drivetrain: 'AWD',
    awdFrontSplit: 0.25,
    engineType: 'V10_NA',
    torqueCurve: [
      [1000, 320],
      [3000, 460],
      [5000, 560],
      [6800, 610],
      [8100, 585],
      [8800, 510]
    ],
    idleRpm: 1100,
    redlineRpm: 8400,
    maxRpm: 8900,
    gearRatios: [3.48, 2.34, 1.7, 1.31, 1.04, 0.86, 0.72],
    finalDrive: 3.9,
    shiftTime: 0.07,
    massKg: 1410,
    frontWeightBias: 0.44,
    cgHeight: 0.38,
    dragCoeff: 0.29,
    downforceCoeff: 1.15,
    tireGrip: 1.36,
    driftGripRatio: 0.84,
    suspensionStiffness: 58000,
    suspensionDamping: 5500,
    antiRollStiffness: 28000,
    maxSteerAngle: 0.56,
    brakeForce: 22000,
    turboMaxPsi: 0,
    defaultColor: '#ffc400',
    body: {
      length: 4.52,
      width: 1.98,
      height: 1.17,
      wheelbase: 2.62,
      trackWidth: 1.7,
      frontOverhang: 0.96,
      rearOverhang: 0.94,
      cabinLength: 1.68,
      cabinHeight: 0.37,
      noseSlope: 0.34,
      rearDeckHeight: 0.72,
      style: 'supercar'
    }
  },
  {
    id: 'apex_hyperion',
    name: 'Apex Hyperion-X',
    brand: 'Apex',
    category: 'Hypercar',
    price: 220000,
    drivetrain: 'AWD',
    awdFrontSplit: 0.35,
    engineType: 'V12_TT',
    torqueCurve: [
      [1000, 480],
      [2800, 760],
      [4800, 960],
      [6800, 1020],
      [8200, 950],
      [9000, 820]
    ],
    idleRpm: 1150,
    redlineRpm: 8600,
    maxRpm: 9200,
    gearRatios: [3.26, 2.24, 1.64, 1.27, 1.01, 0.83, 0.68],
    finalDrive: 3.65,
    shiftTime: 0.055,
    massKg: 1340,
    frontWeightBias: 0.45,
    cgHeight: 0.36,
    dragCoeff: 0.27,
    downforceCoeff: 1.55,
    tireGrip: 1.45,
    driftGripRatio: 0.85,
    suspensionStiffness: 64000,
    suspensionDamping: 6100,
    antiRollStiffness: 32000,
    maxSteerAngle: 0.55,
    brakeForce: 25500,
    turboMaxPsi: 24,
    defaultColor: '#ff2a85',
    body: {
      length: 4.68,
      width: 2.04,
      height: 1.13,
      wheelbase: 2.74,
      trackWidth: 1.74,
      frontOverhang: 0.96,
      rearOverhang: 0.98,
      cabinLength: 1.74,
      cabinHeight: 0.35,
      noseSlope: 0.36,
      rearDeckHeight: 0.7,
      style: 'hypercar'
    }
  }
];

export function getCarSpec(id: string): CarSpec {
  return CAR_ROSTER.find((c) => c.id === id) ?? CAR_ROSTER[0];
}

export function createDefaultUpgrades(): CarUpgrades {
  return {
    engine: 0,
    turbo: 0,
    transmission: 0,
    tires: 0,
    suspension: 0,
    brakes: 0,
    weight: 0,
    nitrous: 0
  };
}

export function createDefaultVisuals(spec: CarSpec): CarVisuals {
  return {
    primaryColor: spec.defaultColor,
    secondaryColor: '#161a24',
    finish: 'metallic',
    hood: 'body',
    spoiler: spec.body.style === 'hypercar' ? 'gt_carbon' : 'street',
    rimStyle: 'five_spoke',
    rimColor: '#c9d1dc',
    caliperColor: '#ff2a4b',
    underglowEnabled: true,
    underglowColor: '#00f0ff',
    windowTint: 0.75,
    headlightColor: '#d9f4ff',
    flameColor: '#00d8ff'
  };
}

export function createDefaultTuning(): CarTuning {
  return {
    finalDriveOffset: 0,
    stiffnessOffset: 0,
    rideHeightOffset: 0,
    camberFront: -2.0,
    camberRear: -1.5,
    brakeBalance: 0.56,
    driftBias: 0.0
  };
}

export function interpolateTorque(
  curve: [number, number][],
  rpm: number
): number {
  if (curve.length === 0) return 300;
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [r1, t1] = curve[i - 1];
    const [r2, t2] = curve[i];
    if (rpm <= r2) {
      const alpha = (rpm - r1) / Math.max(1, r2 - r1);
      return t1 + (t2 - t1) * alpha;
    }
  }
  return curve[curve.length - 1][1];
}

export function getEffectiveSpec(
  base: CarSpec,
  upgrades: CarUpgrades,
  tuning: CarTuning
): CarSpec {
  const engineMult = 1 + upgrades.engine * 0.11;
  const turboMult = 1 + upgrades.turbo * 0.095;
  const totalTorqueMult = engineMult * turboMult;

  const shiftFactor = Math.max(0.45, 1 - upgrades.transmission * 0.12);
  const massFactor = 1 - upgrades.weight * 0.045;
  const gripBonus = upgrades.tires * 0.065;
  const suspFactor = 1 + upgrades.suspension * 0.08 + tuning.stiffnessOffset * 0.25;
  const brakeFactor = 1 + upgrades.brakes * 0.12;
  const finalDriveFactor = 1 + tuning.finalDriveOffset * 0.18;

  const redlineBonus = upgrades.engine * 180;
  const newRedline = base.redlineRpm + redlineBonus;
  const newMaxRpm = base.maxRpm + redlineBonus;

  const scaledCurve: [number, number][] = base.torqueCurve.map(([r, t]) => [
    r === base.idleRpm ? r : r + redlineBonus * ((r - base.idleRpm) / Math.max(1, base.maxRpm - base.idleRpm)),
    Math.round(t * totalTorqueMult)
  ]);

  return {
    ...base,
    torqueCurve: scaledCurve,
    redlineRpm: newRedline,
    maxRpm: newMaxRpm,
    finalDrive: base.finalDrive * finalDriveFactor,
    shiftTime: base.shiftTime * shiftFactor,
    massKg: Math.round(base.massKg * massFactor),
    tireGrip: base.tireGrip + gripBonus,
    driftGripRatio: Math.max(
      0.58,
      Math.min(0.92, base.driftGripRatio - tuning.driftBias * 0.14)
    ),
    suspensionStiffness: base.suspensionStiffness * suspFactor,
    suspensionDamping: base.suspensionDamping * (1 + upgrades.suspension * 0.07),
    antiRollStiffness: base.antiRollStiffness * (1 + upgrades.suspension * 0.09),
    brakeForce: base.brakeForce * brakeFactor,
    turboMaxPsi:
      base.turboMaxPsi > 0
        ? base.turboMaxPsi + upgrades.turbo * 3.5
        : upgrades.turbo * 4.2,
    cgHeight: Math.max(0.32, base.cgHeight + tuning.rideHeightOffset * 0.05)
  };
}

export function computeCarStats(
  base: CarSpec,
  upgrades: CarUpgrades,
  tuning: CarTuning
): ComputedCarStats {
  const eff = getEffectiveSpec(base, upgrades, tuning);

  let peakHp = 0;
  let peakTorque = 0;
  for (let rpm = eff.idleRpm; rpm <= eff.maxRpm; rpm += 200) {
    const tq = interpolateTorque(eff.torqueCurve, rpm);
    if (tq > peakTorque) peakTorque = tq;
    const hp = (tq * rpm) / 7127;
    if (hp > peakHp) peakHp = hp;
  }

  const pwr = peakHp / (eff.massKg / 1000); // HP per ton
  const topGear = eff.gearRatios[eff.gearRatios.length - 1];
  const wheelRadius = 0.34;
  const gearingMaxKmh =
    ((eff.redlineRpm / (topGear * eff.finalDrive)) *
      (2 * Math.PI * wheelRadius) *
      60) /
    1000;
  // Aero limited top speed
  const powerWatts = peakHp * 745.7;
  const aeroTopMs = Math.cbrt(
    powerWatts / Math.max(0.15, 0.5 * 1.225 * eff.dragCoeff * 2.1)
  );
  const aeroTopKmh = aeroTopMs * 3.6;
  const topSpeedKmh = Math.round(Math.min(gearingMaxKmh * 1.04, aeroTopKmh));

  const awdLaunchBonus = eff.drivetrain === 'AWD' ? 0.82 : 1.0;
  const gripLaunchFactor = 1.22 / eff.tireGrip;
  const zeroToHundred = Number(
    Math.max(
      1.8,
      Math.min(8.5, (1480 / Math.max(120, pwr)) * awdLaunchBonus * gripLaunchFactor)
    ).toFixed(1)
  );

  const handlingScore = Number(
    Math.min(
      10,
      Math.max(3.5, (eff.tireGrip - 0.85) * 8.2 + eff.downforceCoeff * 1.45)
    ).toFixed(1)
  );

  const brakingScore = Number(
    Math.min(
      10,
      Math.max(4.0, (eff.brakeForce / eff.massKg) * 0.45 + eff.tireGrip * 1.5)
    ).toFixed(1)
  );

  const rawPi =
    pwr * 0.78 +
    topSpeedKmh * 0.52 +
    handlingScore * 28 +
    brakingScore * 12 +
    upgrades.nitrous * 12 -
    130;

  const pi = Math.round(Math.max(150, Math.min(999, rawPi)));
  let piClass: ComputedCarStats['piClass'] = 'D';
  if (pi >= 900) piClass = 'S2';
  else if (pi >= 800) piClass = 'S';
  else if (pi >= 700) piClass = 'A';
  else if (pi >= 600) piClass = 'B';
  else if (pi >= 500) piClass = 'C';

  return {
    pi,
    piClass,
    hp: Math.round(peakHp),
    torqueNm: Math.round(peakTorque),
    weightKg: eff.massKg,
    topSpeedKmh,
    zeroToHundred,
    handlingScore,
    brakingScore
  };
}
