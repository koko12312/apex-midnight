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
  { name: 'Classic Red', hex: '#d41c24' },
  { name: 'Bayside Blue', hex: '#1458ff' },
  { name: 'Midnight Cyan', hex: '#00d8ff' },
  { name: 'Neon Magenta', hex: '#ff2a85' },
  { name: 'Papaya Orange', hex: '#ff6600' },
  { name: 'Giallo Modena', hex: '#ffd000' },
  { name: 'British Racing Green', hex: '#0d4f2b' },
  { name: 'Championship White', hex: '#f2f5fa' },
  { name: 'Guards Silver', hex: '#b4bcc8' },
  { name: 'Carbon Gunmetal', hex: '#38404d' },
  { name: 'Obsidian Black', hex: '#11141b' },
  { name: 'Midnight Purple', hex: '#4a1d6b' }
];

export const RIM_CATALOG: { id: RimStyle; name: string }[] = [
  { id: 'five_spoke', name: '5-Spoke Forged' },
  { id: 'mesh', name: 'BBS Mesh' },
  { id: 'six_spoke', name: 'TE37 6-Spoke' },
  { id: 'turbofan', name: 'Aero Turbofan' },
  { id: 'deep_dish', name: 'Deep Dish Drift' }
];

export const SPOILER_CATALOG: { id: SpoilerStyle; name: string }[] = [
  { id: 'none', name: 'Clean Factory' },
  { id: 'lip', name: 'Ducktail Lip' },
  { id: 'street', name: 'Street Wing' },
  { id: 'gt_carbon', name: 'GT Carbon' },
  { id: 'chassis', name: 'Chassis Mount' }
];

export const CAR_ROSTER: CarSpec[] = [
  {
    id: 'miata_na8',
    year: 1994,
    name: 'Mazda MX-5 Miata (NA8)',
    brand: 'Mazda',
    category: 'Roadster Classic',
    price: 0,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'I4_NA',
    engineCode: '1.8L BP-ZE DOHC I4',
    transmissionName: '5-Speed Manual',
    torqueCurve: [
      [1000, 108],
      [2500, 126],
      [4000, 144],
      [5000, 152],
      [6500, 139],
      [7000, 122]
    ],
    idleRpm: 850,
    redlineRpm: 7000,
    maxRpm: 7200,
    gearRatios: [3.136, 1.888, 1.33, 1.0, 0.814],
    finalDrive: 4.1,
    shiftTime: 0.17,
    massKg: 1010,
    frontWeightBias: 0.52,
    cgHeight: 0.42,
    dragCoeff: 0.38,
    frontalAreaM2: 1.72,
    downforceCoeff: 0.28,
    wheelRadiusM: 0.285,
    tireGrip: 1.12,
    driftGripRatio: 0.8,
    suspensionStiffness: 34000,
    suspensionDamping: 3600,
    antiRollStiffness: 15000,
    maxSteerAngle: 0.66,
    brakeForce: 12200,
    turboMaxPsi: 0,
    turboThresholdRpm: 3400,
    turboSpoolRate: 3.5,
    hybridTorqueNm: 0,
    yawInertiaFactor: 0.86,
    hasPopupHeadlights: true,
    defaultColor: '#d41c24',
    glbPath: './assets/cars/miata.glb',
    body: {
      length: 3.95,
      width: 1.68,
      height: 1.23,
      wheelbase: 2.265,
      trackWidth: 1.42,
      frontOverhang: 0.82,
      rearOverhang: 0.865,
      cabinLength: 1.45,
      cabinHeight: 0.42,
      noseSlope: 0.26,
      rearDeckHeight: 0.74,
      style: 'jdm'
    },
    realStatsNote:
      '1,010 kg curb weight, 52/48 balance, Torsen LSD & iconic pop-up headlights. Momentum cornering king.'
  },
  {
    id: 'bmw_m3_e30',
    year: 1988,
    name: 'BMW M3 (E30)',
    brand: 'BMW',
    category: 'DTM Homologation',
    price: 18000,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'I4_NA',
    engineCode: '2.3L S14B23 ITB I4',
    transmissionName: '5-Speed Getrag 265 Dogleg',
    torqueCurve: [
      [1000, 155],
      [2800, 196],
      [4750, 240],
      [6000, 228],
      [6750, 208],
      [7300, 185]
    ],
    idleRpm: 900,
    redlineRpm: 7250,
    maxRpm: 7450,
    gearRatios: [3.72, 2.4, 1.77, 1.26, 1.0],
    finalDrive: 3.25,
    shiftTime: 0.16,
    massKg: 1200,
    frontWeightBias: 0.53,
    cgHeight: 0.46,
    dragCoeff: 0.33,
    frontalAreaM2: 1.92,
    downforceCoeff: 0.42,
    wheelRadiusM: 0.305,
    tireGrip: 1.15,
    driftGripRatio: 0.79,
    suspensionStiffness: 41000,
    suspensionDamping: 4100,
    antiRollStiffness: 18500,
    maxSteerAngle: 0.64,
    brakeForce: 14200,
    turboMaxPsi: 0,
    turboThresholdRpm: 3600,
    turboSpoolRate: 3.5,
    hybridTorqueNm: 0,
    yawInertiaFactor: 0.92,
    defaultColor: '#f2f5fa',
    glbPath: './assets/cars/e30_m3.glb',
    rigOverride: {
      rotationYOffset: Math.PI
    },
    body: {
      length: 4.35,
      width: 1.68,
      height: 1.37,
      wheelbase: 2.562,
      trackWidth: 1.43,
      frontOverhang: 0.85,
      rearOverhang: 0.94,
      cabinLength: 1.9,
      cabinHeight: 0.48,
      noseSlope: 0.14,
      rearDeckHeight: 0.84,
      style: 'skyline'
    },
    realStatsNote:
      'High-revving S14 four-cylinder with individual throttle bodies, box-flared fenders, and Getrag dogleg 5MT.'
  },
  {
    id: 'nissan_s15',
    year: 1999,
    name: 'Nissan Silvia S15 Spec-R',
    brand: 'Nissan',
    category: 'JDM Drift Icon',
    price: 28000,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'I4_TURBO',
    engineCode: '2.0L SR20DET T28 Turbo I4',
    transmissionName: '6-Speed Manual (AZ6)',
    torqueCurve: [
      [1000, 160],
      [2400, 210],
      [3800, 260],
      [4800, 275],
      [6400, 266],
      [7200, 225]
    ],
    idleRpm: 900,
    redlineRpm: 7200,
    maxRpm: 7500,
    gearRatios: [3.626, 2.2, 1.541, 1.213, 1.0, 0.767],
    finalDrive: 3.692,
    shiftTime: 0.15,
    massKg: 1240,
    frontWeightBias: 0.51,
    cgHeight: 0.44,
    dragCoeff: 0.3,
    frontalAreaM2: 1.9,
    downforceCoeff: 0.46,
    wheelRadiusM: 0.31,
    tireGrip: 1.18,
    driftGripRatio: 0.76,
    suspensionStiffness: 43000,
    suspensionDamping: 4300,
    antiRollStiffness: 19000,
    maxSteerAngle: 0.68,
    brakeForce: 15200,
    turboMaxPsi: 11.5,
    turboThresholdRpm: 3100,
    turboSpoolRate: 4.8,
    hybridTorqueNm: 0,
    yawInertiaFactor: 0.9,
    defaultColor: '#00d8ff',
    glbPath: './assets/cars/s15.glb',
    rigOverride: {
      wheelRadius: [0.28, 0.28, 0.265, 0.265],
      wheelPos: [
        [-0.861, 0.281, -1.388],
        [0.861, 0.281, -1.388],
        [-0.858, 0.29, 1.323],
        [0.858, 0.29, 1.323]
      ],
      nitroAnchor: [
        [-0.18, 0.14, 2.22],
        [0.18, 0.14, 2.22]
      ],
      lampZ: [-2.48, 2.39]
    },
    body: {
      length: 4.445,
      width: 1.695,
      height: 1.285,
      wheelbase: 2.525,
      trackWidth: 1.47,
      frontOverhang: 0.94,
      rearOverhang: 0.98,
      cabinLength: 1.85,
      cabinHeight: 0.43,
      noseSlope: 0.24,
      rearDeckHeight: 0.78,
      style: 'jdm'
    },
    realStatsNote:
      '51/49 chassis balance, ball-bearing T28 turbo SR20DET, helical LSD, and 6-speed close-ratio manual.'
  },
  {
    id: 'porsche_930',
    year: 1986,
    name: 'Porsche 911 Turbo (930)',
    brand: 'Porsche',
    category: 'Air-Cooled Widowmaker',
    price: 45000,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'FLAT6_TURBO',
    engineCode: '3.3L 930/66 Turbo Flat-6',
    transmissionName: '4-Speed Manual (930/36)',
    torqueCurve: [
      [1000, 200],
      [2400, 255],
      [3400, 345],
      [4000, 412],
      [5500, 382],
      [6800, 305]
    ],
    idleRpm: 850,
    redlineRpm: 6800,
    maxRpm: 7000,
    gearRatios: [2.25, 1.3, 0.893, 0.625],
    finalDrive: 4.22,
    shiftTime: 0.21,
    massKg: 1300,
    frontWeightBias: 0.4,
    cgHeight: 0.45,
    dragCoeff: 0.4,
    frontalAreaM2: 1.88,
    downforceCoeff: 0.55,
    wheelRadiusM: 0.32,
    tireGrip: 1.2,
    driftGripRatio: 0.74,
    suspensionStiffness: 47000,
    suspensionDamping: 4600,
    antiRollStiffness: 20500,
    maxSteerAngle: 0.6,
    brakeForce: 16800,
    turboMaxPsi: 12.0,
    turboThresholdRpm: 3600,
    turboSpoolRate: 2.3,
    hybridTorqueNm: 0,
    yawInertiaFactor: 1.18,
    defaultColor: '#b4bcc8',
    glbPath: './assets/cars/porsche_930.glb',
    rigOverride: {
      wheelRadius: [0.363, 0.363, 0.356, 0.356],
      wheelPos: [
        [-0.857, 0.356, -1.411],
        [0.857, 0.356, -1.388],
        [-0.879, 0.356, 1.173],
        [0.879, 0.356, 1.173]
      ],
      nitroAnchor: [
        [-0.18, 0.18, 2.26],
        [0.18, 0.18, 2.26]
      ],
      lampZ: [-2.45, 2.43]
    },
    body: {
      length: 4.29,
      width: 1.775,
      height: 1.31,
      wheelbase: 2.272,
      trackWidth: 1.5,
      frontOverhang: 0.96,
      rearOverhang: 1.06,
      cabinLength: 1.72,
      cabinHeight: 0.44,
      noseSlope: 0.25,
      rearDeckHeight: 0.78,
      style: 'exotic'
    },
    realStatsNote:
      '40/60 rear-engine pendulum weight bias, whale-tail aero, long 4-speed ratios, and explosive KKK K27 turbo hit.'
  },
  {
    id: 'skyline_r34',
    year: 1999,
    name: 'Nissan Skyline GT-R (BNR34)',
    brand: 'Nissan',
    category: 'JDM AWD Legend',
    price: 62000,
    drivetrain: 'AWD',
    awdFrontSplit: 0.32,
    engineType: 'I6_TT',
    engineCode: '2.6L RB26DETT Twin-Turbo I6',
    transmissionName: '6-Speed Getrag V160',
    torqueCurve: [
      [1000, 210],
      [2800, 305],
      [4400, 392],
      [6000, 385],
      [6800, 355],
      [8000, 305]
    ],
    idleRpm: 950,
    redlineRpm: 8000,
    maxRpm: 8300,
    gearRatios: [3.827, 2.36, 1.685, 1.312, 1.0, 0.793],
    finalDrive: 3.545,
    shiftTime: 0.14,
    massKg: 1560,
    frontWeightBias: 0.56,
    cgHeight: 0.46,
    dragCoeff: 0.34,
    frontalAreaM2: 2.05,
    downforceCoeff: 0.72,
    wheelRadiusM: 0.328,
    tireGrip: 1.26,
    driftGripRatio: 0.83,
    suspensionStiffness: 50000,
    suspensionDamping: 4900,
    antiRollStiffness: 23500,
    maxSteerAngle: 0.62,
    brakeForce: 18200,
    turboMaxPsi: 14.5,
    turboThresholdRpm: 3500,
    turboSpoolRate: 4.1,
    hybridTorqueNm: 0,
    yawInertiaFactor: 1.0,
    defaultColor: '#1458ff',
    glbPath: './assets/cars/skyline_r34.glb',
    rigOverride: {
      wheelRadius: [0.328, 0.328, 0.328, 0.328],
      wheelPos: [
        [-0.719, 0.328, -1.408],
        [0.719, 0.328, -1.408],
        [-0.719, 0.328, 1.287],
        [0.719, 0.328, 1.287]
      ],
      nitroAnchor: [
        [-0.18, 0.18, 2.16],
        [0.18, 0.18, 2.16]
      ],
      lampZ: [-2.35, 2.33]
    },
    body: {
      length: 4.6,
      width: 1.785,
      height: 1.36,
      wheelbase: 2.665,
      trackWidth: 1.49,
      frontOverhang: 0.95,
      rearOverhang: 0.985,
      cabinLength: 1.95,
      cabinHeight: 0.45,
      noseSlope: 0.18,
      rearDeckHeight: 0.82,
      style: 'skyline'
    },
    realStatsNote:
      'ATTESA E-TS PRO torque-vectoring AWD, 8,000 RPM RB26DETT twin-turbo I6 (~320 hp real dyno), Getrag 6MT.'
  },
  {
    id: 'porsche_992',
    year: 2020,
    name: 'Porsche 911 Carrera 4S (992)',
    brand: 'Porsche',
    category: 'Modern Sports GT',
    price: 92000,
    drivetrain: 'AWD',
    awdFrontSplit: 0.34,
    engineType: 'FLAT6_TT',
    engineCode: '3.0L Twin-Turbo Flat-6',
    transmissionName: '8-Speed PDK Dual-Clutch',
    torqueCurve: [
      [1000, 320],
      [2300, 530],
      [4000, 530],
      [5000, 528],
      [6500, 480],
      [7500, 415]
    ],
    idleRpm: 800,
    redlineRpm: 7500,
    maxRpm: 7700,
    gearRatios: [4.89, 3.17, 2.15, 1.56, 1.21, 1.0, 0.83, 0.66],
    finalDrive: 3.18,
    shiftTime: 0.06,
    massKg: 1582,
    frontWeightBias: 0.4,
    cgHeight: 0.41,
    dragCoeff: 0.31,
    frontalAreaM2: 2.02,
    downforceCoeff: 0.88,
    wheelRadiusM: 0.345,
    tireGrip: 1.33,
    driftGripRatio: 0.84,
    suspensionStiffness: 56000,
    suspensionDamping: 5400,
    antiRollStiffness: 27000,
    maxSteerAngle: 0.59,
    brakeForce: 21000,
    turboMaxPsi: 17.5,
    turboThresholdRpm: 2000,
    turboSpoolRate: 7.5,
    hybridTorqueNm: 0,
    yawInertiaFactor: 0.96,
    defaultColor: '#38404d',
    glbPath: './assets/cars/porsche_992.glb',
    body: {
      length: 4.519,
      width: 1.852,
      height: 1.3,
      wheelbase: 2.45,
      trackWidth: 1.59,
      frontOverhang: 1.01,
      rearOverhang: 1.059,
      cabinLength: 1.78,
      cabinHeight: 0.42,
      noseSlope: 0.27,
      rearDeckHeight: 0.77,
      style: 'exotic'
    },
    realStatsNote:
      '530 Nm flat torque table from 2,300–5,000 RPM, lightning 8-speed PDK shifts, rear-biased AWD launch grip.'
  },
  {
    id: 'ferrari_458',
    year: 2010,
    name: 'Ferrari 458 Italia',
    brand: 'Ferrari',
    category: 'Mid-Engine Exotic',
    price: 135000,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'V8_FPC_NA',
    engineCode: '4.5L F136 Flat-Plane NA V8',
    transmissionName: '7-Speed Getrag F1 DCT',
    torqueCurve: [
      [1000, 310],
      [3000, 440],
      [4800, 505],
      [6000, 540],
      [8000, 495],
      [9000, 442]
    ],
    idleRpm: 1050,
    redlineRpm: 9000,
    maxRpm: 9200,
    gearRatios: [3.08, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69],
    finalDrive: 5.14,
    shiftTime: 0.055,
    massKg: 1485,
    frontWeightBias: 0.42,
    cgHeight: 0.38,
    dragCoeff: 0.33,
    frontalAreaM2: 1.92,
    downforceCoeff: 1.05,
    wheelRadiusM: 0.34,
    tireGrip: 1.36,
    driftGripRatio: 0.82,
    suspensionStiffness: 59000,
    suspensionDamping: 5600,
    antiRollStiffness: 28000,
    maxSteerAngle: 0.57,
    brakeForce: 22500,
    turboMaxPsi: 0,
    turboThresholdRpm: 3500,
    turboSpoolRate: 5.0,
    hybridTorqueNm: 0,
    yawInertiaFactor: 0.84,
    defaultColor: '#d41c24',
    glbPath: './assets/cars/ferrari_458.glb',
    rigOverride: {
      nitroAnchor: [
        [-0.09, 0.24, 2.24],
        [0.09, 0.24, 2.24]
      ]
    },
    body: {
      length: 4.527,
      width: 1.937,
      height: 1.213,
      wheelbase: 2.65,
      trackWidth: 1.67,
      frontOverhang: 0.94,
      rearOverhang: 0.937,
      cabinLength: 1.72,
      cabinHeight: 0.39,
      noseSlope: 0.31,
      rearDeckHeight: 0.74,
      style: 'exotic'
    },
    realStatsNote:
      'Last naturally aspirated mid-engine Ferrari V8: 9,000 RPM flat-plane shriek, 42/58 balance, 55 ms F1 DCT.'
  },
  {
    id: 'lambo_centenario',
    year: 2017,
    name: 'Lamborghini Centenario LP 770-4',
    brand: 'Lamborghini',
    category: 'V12 Supercar',
    price: 195000,
    drivetrain: 'AWD',
    awdFrontSplit: 0.3,
    engineType: 'V12_NA',
    engineCode: '6.5L L539 NA V12',
    transmissionName: '7-Speed ISR Automated Manual',
    torqueCurve: [
      [1000, 410],
      [3000, 560],
      [5500, 690],
      [7000, 665],
      [8500, 628],
      [8600, 600]
    ],
    idleRpm: 1100,
    redlineRpm: 8600,
    maxRpm: 8800,
    gearRatios: [3.08, 2.1, 1.51, 1.15, 0.93, 0.79, 0.69],
    finalDrive: 4.36,
    shiftTime: 0.085,
    massKg: 1675,
    frontWeightBias: 0.43,
    cgHeight: 0.37,
    dragCoeff: 0.34,
    frontalAreaM2: 2.0,
    downforceCoeff: 1.35,
    wheelRadiusM: 0.365,
    tireGrip: 1.41,
    driftGripRatio: 0.84,
    suspensionStiffness: 63000,
    suspensionDamping: 6000,
    antiRollStiffness: 31000,
    maxSteerAngle: 0.56,
    brakeForce: 24500,
    turboMaxPsi: 0,
    turboThresholdRpm: 3500,
    turboSpoolRate: 5.0,
    hybridTorqueNm: 0,
    yawInertiaFactor: 0.9,
    defaultColor: '#ffd000',
    glbPath: './assets/cars/centenario.glb',
    rigOverride: {
      wheelRadius: [0.359, 0.359, 0.38, 0.38],
      wheelPos: [
        [-0.861, 0.365, -1.37],
        [0.864, 0.365, -1.342],
        [-0.856, 0.38, 1.351],
        [0.852, 0.38, 1.351]
      ],
      nitroAnchor: [
        [-0.18, 0.14, 2.23],
        [0.18, 0.14, 2.23]
      ],
      lampZ: [-2.28, 2.39]
    },
    body: {
      length: 4.924,
      width: 2.062,
      height: 1.143,
      wheelbase: 2.7,
      trackWidth: 1.72,
      frontOverhang: 1.1,
      rearOverhang: 1.124,
      cabinLength: 1.72,
      cabinHeight: 0.35,
      noseSlope: 0.36,
      rearDeckHeight: 0.7,
      style: 'supercar'
    },
    realStatsNote:
      '759 hp naturally aspirated 6.5L V12 screaming to 8,600 RPM, carbon monocoque, Haldex AWD & active rear aero.'
  },
  {
    id: 'mclaren_p1',
    year: 2014,
    name: 'McLaren P1',
    brand: 'McLaren',
    category: 'Hybrid Hypercar',
    price: 280000,
    drivetrain: 'RWD',
    awdFrontSplit: 0,
    engineType: 'V8_TT_HYBRID',
    engineCode: '3.8L M838TQ TT V8 + E-Motor',
    transmissionName: '7-Speed Graziano DCT',
    torqueCurve: [
      [1000, 440],
      [2500, 620],
      [4000, 720],
      [5800, 720],
      [7200, 685],
      [7500, 640]
    ],
    idleRpm: 1000,
    redlineRpm: 7500,
    maxRpm: 7750,
    gearRatios: [3.28, 2.32, 1.72, 1.33, 1.06, 0.85, 0.69],
    finalDrive: 3.7,
    shiftTime: 0.045,
    massKg: 1490,
    frontWeightBias: 0.42,
    cgHeight: 0.35,
    dragCoeff: 0.34,
    frontalAreaM2: 1.94,
    downforceCoeff: 1.75,
    wheelRadiusM: 0.345,
    tireGrip: 1.48,
    driftGripRatio: 0.82,
    suspensionStiffness: 68000,
    suspensionDamping: 6400,
    antiRollStiffness: 34000,
    maxSteerAngle: 0.56,
    brakeForce: 26500,
    turboMaxPsi: 20.3,
    turboThresholdRpm: 2600,
    turboSpoolRate: 6.8,
    hybridTorqueNm: 260,
    yawInertiaFactor: 0.82,
    defaultColor: '#ff6600',
    glbPath: './assets/cars/mclaren_p1.glb',
    rigOverride: {
      rotationYOffset: Math.PI
    },
    body: {
      length: 4.588,
      width: 1.946,
      height: 1.188,
      wheelbase: 2.67,
      trackWidth: 1.66,
      frontOverhang: 0.96,
      rearOverhang: 0.958,
      cabinLength: 1.7,
      cabinHeight: 0.35,
      noseSlope: 0.36,
      rearDeckHeight: 0.71,
      style: 'hypercar'
    },
    realStatsNote:
      '903 hp / 900 Nm combined output. Instant 260 Nm IPAS e-motor torque fill eliminates turbo lag; 600 kg Race downforce.'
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
    spoiler: 'none',
    rimStyle: 'five_spoke',
    rimColor: '#c9d1dc',
    caliperColor: '#ff2a4b',
    underglowEnabled: false,
    underglowColor: '#00f0ff',
    windowTint: 0.72,
    headlightColor: '#e4f5ff',
    flameColor: '#00d8ff',
    popupsOpen: spec.hasPopupHeadlights ? true : false
  };
}

export function createDefaultTuning(): CarTuning {
  return {
    finalDriveOffset: 0,
    stiffnessOffset: 0,
    rideHeightOffset: 0,
    camberFront: -1.8,
    camberRear: -1.4,
    brakeBalance: 0.56,
    driftBias: 0.0
  };
}

export function interpolateTorque(
  curve: [number, number][],
  rpm: number
): number {
  if (curve.length === 0) return 250;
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
  const engineMult = 1 + upgrades.engine * 0.105;
  const turboMult = 1 + upgrades.turbo * 0.095;
  const totalTorqueMult = engineMult * turboMult;

  const shiftFactor = Math.max(0.45, 1 - upgrades.transmission * 0.12);
  const massFactor = 1 - upgrades.weight * 0.042;
  const gripBonus = upgrades.tires * 0.062;
  const suspFactor = 1 + upgrades.suspension * 0.08 + tuning.stiffnessOffset * 0.25;
  const brakeFactor = 1 + upgrades.brakes * 0.12;
  const finalDriveFactor = 1 + tuning.finalDriveOffset * 0.18;

  const redlineBonus = upgrades.engine * 175;
  const newRedline = base.redlineRpm + redlineBonus;
  const newMaxRpm = base.maxRpm + redlineBonus;

  const scaledCurve: [number, number][] = base.torqueCurve.map(([r, t]) => [
    r === base.idleRpm
      ? r
      : r +
        redlineBonus *
          ((r - base.idleRpm) / Math.max(1, base.maxRpm - base.idleRpm)),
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
        : upgrades.turbo * 4.5,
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
  for (let rpm = eff.idleRpm; rpm <= eff.redlineRpm; rpm += 200) {
    const tq = interpolateTorque(eff.torqueCurve, rpm) + eff.hybridTorqueNm * 0.72;
    if (tq > peakTorque) peakTorque = tq;
    const hp = (tq * rpm) / 7127;
    if (hp > peakHp) peakHp = hp;
  }

  const pwr = peakHp / (eff.massKg / 1000);
  const topGear = eff.gearRatios[eff.gearRatios.length - 1];
  const gearingMaxKmh =
    ((eff.redlineRpm / (topGear * eff.finalDrive)) *
      (2 * Math.PI * eff.wheelRadiusM) *
      60) /
    1000;
  const powerWatts = peakHp * 745.7;
  const aeroTopMs = Math.cbrt(
    powerWatts / Math.max(0.15, 0.5 * 1.225 * eff.dragCoeff * eff.frontalAreaM2)
  );
  const aeroTopKmh = aeroTopMs * 3.6;
  const topSpeedKmh = Math.round(Math.min(gearingMaxKmh * 1.05, aeroTopKmh));

  const awdLaunchBonus = eff.drivetrain === 'AWD' ? 0.82 : 1.0;
  const rearTractionBonus = eff.frontWeightBias < 0.44 ? 0.91 : 1.0;
  const gripLaunchFactor = 1.22 / eff.tireGrip;
  const zeroToHundred = Number(
    Math.max(
      2.1,
      Math.min(
        9.2,
        (1340 / Math.max(100, pwr)) *
          awdLaunchBonus *
          rearTractionBonus *
          gripLaunchFactor
      )
    ).toFixed(1)
  );

  const handlingScore = Number(
    Math.min(
      10,
      Math.max(
        4.0,
        (eff.tireGrip - 0.85) * 8.0 +
          eff.downforceCoeff * 1.2 +
          (1.0 - eff.yawInertiaFactor) * 3.0
      )
    ).toFixed(1)
  );

  const brakingScore = Number(
    Math.min(
      10,
      Math.max(4.0, (eff.brakeForce / eff.massKg) * 0.44 + eff.tireGrip * 1.5)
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
