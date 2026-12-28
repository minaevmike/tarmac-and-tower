import type { AircraftSize, AircraftSpec, AirlineSpec, ServiceType, StandSpec, VehicleSpec, VehicleType } from './types';

export const SIZE_ORDER: Record<AircraftSize, number> = {
  S: 1,
  M: 2,
  L: 3,
};

export function canFitStand(aircraftSize: AircraftSize, standMaxSize: AircraftSize): boolean {
  return SIZE_ORDER[aircraftSize] <= SIZE_ORDER[standMaxSize];
}

export const SERVICE_META: Record<
  ServiceType,
  { label: string; shortLabel: string; vehicleType: VehicleType; icon: string }
> = {
  deboard: { label: 'Deboard', shortLabel: 'Deboard', vehicleType: 'bus', icon: 'users' },
  baggage: { label: 'Baggage', shortLabel: 'Bags', vehicleType: 'baggage', icon: 'briefcase' },
  fuel: { label: 'Refuel', shortLabel: 'Fuel', vehicleType: 'fuel', icon: 'fuel' },
  catering: { label: 'Catering', shortLabel: 'Cater', vehicleType: 'catering', icon: 'utensils' },
  board: { label: 'Board', shortLabel: 'Board', vehicleType: 'bus', icon: 'users-check' },
  pushback: { label: 'Pushback', shortLabel: 'Push', vehicleType: 'pushback', icon: 'truck' },
};

export const AIRCRAFT_SPECS: Record<string, AircraftSpec> = {
  atr72: {
    id: 'atr72',
    name: 'ATR 72-600',
    shortName: 'ATR 72',
    size: 'S',
    engine: 'turboprop',
    payout: 650,
    xp: 65,
    turnaroundTarget: 95,
    hasCatering: false,
    serviceDuration: { deboard: 9, baggage: 11, fuel: 10, catering: 0, board: 10, pushback: 7 },
    scale: 0.92,
    wingSpan: 1.55,
    length: 1.65,
  },
  dh8d: {
    id: 'dh8d',
    name: 'Dash 8-400',
    shortName: 'DH8D',
    size: 'S',
    engine: 'turboprop',
    payout: 720,
    xp: 72,
    turnaroundTarget: 95,
    hasCatering: false,
    serviceDuration: { deboard: 9, baggage: 11, fuel: 11, catering: 0, board: 10, pushback: 7 },
    scale: 0.96,
    wingSpan: 1.62,
    length: 1.78,
  },
  e190: {
    id: 'e190',
    name: 'Embraer E190',
    shortName: 'E190',
    size: 'S',
    engine: 'jet',
    payout: 950,
    xp: 90,
    turnaroundTarget: 100,
    hasCatering: false,
    serviceDuration: { deboard: 10, baggage: 12, fuel: 12, catering: 0, board: 11, pushback: 7 },
    scale: 1.02,
    wingSpan: 1.72,
    length: 1.98,
  },
  a320n: {
    id: 'a320n',
    name: 'Airbus A320neo',
    shortName: 'A320n',
    size: 'M',
    engine: 'jet',
    payout: 1650,
    xp: 145,
    turnaroundTarget: 125,
    hasCatering: true,
    serviceDuration: { deboard: 13, baggage: 15, fuel: 15, catering: 12, board: 14, pushback: 8 },
    scale: 1.18,
    wingSpan: 2.15,
    length: 2.35,
  },
  b738: {
    id: 'b738',
    name: 'Boeing 737-800',
    shortName: 'B738',
    size: 'M',
    engine: 'jet',
    payout: 1750,
    xp: 155,
    turnaroundTarget: 125,
    hasCatering: true,
    serviceDuration: { deboard: 13, baggage: 16, fuel: 15, catering: 12, board: 14, pushback: 8 },
    scale: 1.2,
    wingSpan: 2.18,
    length: 2.4,
  },
  b789: {
    id: 'b789',
    name: 'Boeing 787-9',
    shortName: 'B789',
    size: 'L',
    engine: 'jet',
    payout: 3400,
    xp: 280,
    turnaroundTarget: 160,
    hasCatering: true,
    serviceDuration: { deboard: 18, baggage: 20, fuel: 21, catering: 16, board: 19, pushback: 10 },
    scale: 1.46,
    wingSpan: 3.15,
    length: 3.25,
    isWidebody: true,
  },
  a359: {
    id: 'a359',
    name: 'Airbus A350-900',
    shortName: 'A359',
    size: 'L',
    engine: 'jet',
    payout: 3800,
    xp: 310,
    turnaroundTarget: 165,
    hasCatering: true,
    serviceDuration: { deboard: 19, baggage: 21, fuel: 22, catering: 17, board: 20, pushback: 10 },
    scale: 1.52,
    wingSpan: 3.3,
    length: 3.45,
    isWidebody: true,
  },
};

// Centralized real-world airline roster (easy to swap if ever desired)
export const AIRLINE_SPECS: AirlineSpec[] = [
  {
    iata: 'OS',
    name: 'Austrian Airlines',
    callsign: 'AUSTRIAN',
    primaryColor: '#f8fafc',
    secondaryColor: '#e11d48',
    tailColor: '#d91f26',
    textColor: '#ffffff',
    unlockCost: 0,
    minLevel: 1,
    routes: ['VIE'],
    allowedAircraft: ['dh8d', 'e190', 'a320n'],
  },
  {
    iata: 'LH',
    name: 'Lufthansa',
    callsign: 'LUFTHANSA',
    primaryColor: '#f8fafc',
    secondaryColor: '#05164d',
    tailColor: '#05164d',
    textColor: '#f5b700',
    unlockCost: 0,
    minLevel: 1,
    routes: ['FRA', 'MUC'],
    allowedAircraft: ['atr72', 'e190', 'a320n', 'b789', 'a359'],
  },
  {
    iata: 'U2',
    name: 'easyJet',
    callsign: 'EASY',
    primaryColor: '#f8fafc',
    secondaryColor: '#ff6600',
    tailColor: '#ff6600',
    textColor: '#ffffff',
    unlockCost: 800,
    minLevel: 1,
    routes: ['LGW', 'BRS'],
    allowedAircraft: ['a320n'],
  },
  {
    iata: 'LX',
    name: 'SWISS',
    callsign: 'SWISS',
    primaryColor: '#f8fafc',
    secondaryColor: '#dc2626',
    tailColor: '#cc1417',
    textColor: '#ffffff',
    unlockCost: 1100,
    minLevel: 1,
    routes: ['ZRH'],
    allowedAircraft: ['e190', 'a320n'],
  },
  {
    iata: 'HV',
    name: 'Transavia',
    callsign: 'TRANSAVIA',
    primaryColor: '#f8fafc',
    secondaryColor: '#00d66c',
    tailColor: '#00b159',
    textColor: '#ffffff',
    unlockCost: 1500,
    minLevel: 2,
    routes: ['AMS', 'RTM'],
    allowedAircraft: ['b738', 'a320n'],
  },
  {
    iata: 'KL',
    name: 'KLM',
    callsign: 'KLM',
    primaryColor: '#00a1de',
    secondaryColor: '#f8fafc',
    tailColor: '#00a1de',
    textColor: '#ffffff',
    unlockCost: 1800,
    minLevel: 2,
    routes: ['AMS'],
    allowedAircraft: ['e190', 'b738'],
  },
  {
    iata: 'BA',
    name: 'British Airways',
    callsign: 'SPEEDBIRD',
    primaryColor: '#f8fafc',
    secondaryColor: '#075aaa',
    tailColor: '#1d4ed8',
    textColor: '#ffffff',
    unlockCost: 2600,
    minLevel: 3,
    routes: ['LHR'],
    allowedAircraft: ['a320n', 'b789', 'a359'],
  },
  {
    iata: 'D0',
    name: 'DHL Air',
    callsign: 'WORLD EXPRESS',
    primaryColor: '#ffcc00',
    secondaryColor: '#d40511',
    tailColor: '#ffcc00',
    textColor: '#d40511',
    unlockCost: 3200,
    minLevel: 3,
    routes: ['LEJ'],
    allowedAircraft: ['b738', 'b789'],
    isCargo: true,
  },
];

export const AIRLINE_MAP: Record<string, AirlineSpec> = Object.fromEntries(
  AIRLINE_SPECS.map((a) => [a.iata, a])
);

export const STAND_SPECS: StandSpec[] = [
  {
    id: 'A1',
    wx: 10,
    wy: 9.5,
    maxSize: 'S',
    cost: 0,
    unlockedByDefault: true,
    jetbridge: false,
    heading: -Math.PI / 2,
    label: 'A1',
  },
  {
    id: 'A2',
    wx: 14,
    wy: 9.5,
    maxSize: 'S',
    cost: 0,
    unlockedByDefault: true,
    jetbridge: false,
    heading: -Math.PI / 2,
    label: 'A2',
  },
  {
    id: 'A3',
    wx: 18,
    wy: 9.5,
    maxSize: 'M',
    cost: 1200,
    unlockedByDefault: false,
    jetbridge: false,
    heading: -Math.PI / 2,
    label: 'A3',
  },
  {
    id: 'A4',
    wx: 22,
    wy: 9.5,
    maxSize: 'M',
    cost: 2400,
    unlockedByDefault: false,
    jetbridge: true,
    heading: -Math.PI / 2,
    label: 'A4',
  },
  {
    id: 'A5',
    wx: 26,
    wy: 9.5,
    maxSize: 'M',
    cost: 4200,
    unlockedByDefault: false,
    jetbridge: true,
    heading: -Math.PI / 2,
    label: 'A5',
  },
  {
    id: 'A6',
    wx: 30.5,
    wy: 9.5,
    maxSize: 'L',
    cost: 7800,
    unlockedByDefault: false,
    jetbridge: true,
    heading: -Math.PI / 2,
    label: 'A6',
  },
];

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  bus: {
    type: 'bus',
    name: 'Passenger Bus & Stairs',
    shortName: 'Bus',
    color: '#38bdf8',
    accentColor: '#0284c7',
    startCount: 2,
    maxCount: 6,
    baseCost: 500,
    costStep: 350,
    speed: 3.7,
  },
  baggage: {
    type: 'baggage',
    name: 'Baggage Loader',
    shortName: 'Baggage',
    color: '#fbbf24',
    accentColor: '#d97706',
    startCount: 2,
    maxCount: 6,
    baseCost: 450,
    costStep: 320,
    speed: 3.6,
  },
  fuel: {
    type: 'fuel',
    name: 'Fuel Tanker',
    shortName: 'Fuel',
    color: '#f8fafc',
    accentColor: '#ef4444',
    startCount: 2,
    maxCount: 6,
    baseCost: 550,
    costStep: 380,
    speed: 3.4,
  },
  catering: {
    type: 'catering',
    name: 'Catering Hi-Lift',
    shortName: 'Catering',
    color: '#a78bfa',
    accentColor: '#6d28d9',
    startCount: 1,
    maxCount: 5,
    baseCost: 700,
    costStep: 460,
    speed: 3.3,
  },
  pushback: {
    type: 'pushback',
    name: 'Pushback Tug',
    shortName: 'Pushback',
    color: '#facc15',
    accentColor: '#1e293b',
    startCount: 1,
    maxCount: 5,
    baseCost: 650,
    costStep: 440,
    speed: 3.8,
  },
};

export const VEHICLE_ORDER: VehicleType[] = ['bus', 'baggage', 'fuel', 'catering', 'pushback'];

export function getVehiclePurchaseCost(type: VehicleType, currentCount: number): number {
  const spec = VEHICLE_SPECS[type];
  const extra = Math.max(0, currentCount - spec.startCount);
  return spec.baseCost + extra * spec.costStep;
}

export const CREW_SPEED_MAX_LEVEL = 5;
export const CREW_SPEED_COSTS = [0, 900, 1800, 3200, 5200]; // index = currentLevel (1..4 -> upgrade to next)
export const SUPERVISOR_COST = 1200;
export const TOWER_ASSISTANT_COST = 5000;
export const TOWER_ASSISTANT_MIN_LEVEL = 3;

export function getCrewSpeedMultiplier(level: number): number {
  return 1 + (Math.max(1, level) - 1) * 0.18;
}

export function getXpThresholdForLevel(level: number): number {
  if (level <= 1) return 0;
  let total = 0;
  for (let i = 1; i < level; i++) {
    total += 220 + (i - 1) * 160;
  }
  return total;
}

export function getLevelFromXp(xp: number): number {
  let lvl = 1;
  while (lvl < 25 && xp >= getXpThresholdForLevel(lvl + 1)) {
    lvl++;
  }
  return lvl;
}

export function getAirlineLoyaltyTier(loyaltyXp: number): { tier: number; nextTierXp: number; bonusPct: number } {
  const thresholds = [0, 150, 400, 800, 1400, 2200];
  let tier = 1;
  for (let i = 1; i < thresholds.length; i++) {
    if (loyaltyXp >= thresholds[i]) tier = i + 1;
  }
  const nextTierXp = tier < thresholds.length ? thresholds[tier] : thresholds[thresholds.length - 1];
  const bonusPct = (tier - 1) * 5;
  return { tier, nextTierXp, bonusPct };
}

export const STARTING_CASH = 2000;
