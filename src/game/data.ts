import { AIRPORT_CONFIGS } from './airports';
import type { AircraftSize, AircraftSpec, AirlineSpec, FacilitySpec, FacilityType, ServiceType, StandSpec, VehicleSpec, VehicleType } from './types';

export const SIZE_ORDER: Record<AircraftSize, number> = {
  XS: 1,
  S: 2,
  M: 3,
  L: 4,
  XL: 5,
};

export const AIRCRAFT_SIZE_ORDER: AircraftSize[] = ['XS', 'S', 'M', 'L', 'XL'];

export const AIRCRAFT_SIZE_META: Record<
  AircraftSize,
  { label: string; seats: string; examples: string }
> = {
  XS: { label: 'Private Jet', seats: '8–15 pax', examples: 'PC-24, Citation' },
  S: { label: 'Regional', seats: '60–110 pax', examples: 'Dash 8, ATR 72, E190' },
  M: { label: 'Narrowbody', seats: '150–200 pax', examples: 'A320neo, B737-800' },
  L: { label: 'Widebody', seats: '250–350 pax', examples: 'B787-9, A350-900' },
  XL: { label: 'Super-Heavy', seats: '450–550 pax', examples: 'A380-800, B747-8i' },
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
  pc24: {
    id: 'pc24',
    name: 'Pilatus PC-24',
    shortName: 'PC-24',
    size: 'XS',
    engine: 'jet',
    engineCount: 2,
    isRearEngine: true,
    paxCapacity: 10,
    payout: 920,
    xp: 80,
    turnaroundTarget: 80,
    hasCatering: false,
    serviceDuration: { deboard: 6, baggage: 7, fuel: 8, catering: 0, board: 6, pushback: 6 },
    scale: 0.78,
    wingSpan: 1.38,
    length: 1.48,
  },
  c56x: {
    id: 'c56x',
    name: 'Citation XLS+',
    shortName: 'C56X',
    size: 'XS',
    engine: 'jet',
    engineCount: 2,
    isRearEngine: true,
    paxCapacity: 12,
    payout: 880,
    xp: 75,
    turnaroundTarget: 80,
    hasCatering: false,
    serviceDuration: { deboard: 6, baggage: 7, fuel: 8, catering: 0, board: 6, pushback: 6 },
    scale: 0.76,
    wingSpan: 1.32,
    length: 1.42,
  },
  atr72: {
    id: 'atr72',
    name: 'ATR 72-600',
    shortName: 'ATR 72',
    size: 'S',
    engine: 'turboprop',
    engineCount: 2,
    paxCapacity: 72,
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
    engineCount: 2,
    paxCapacity: 78,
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
    engineCount: 2,
    paxCapacity: 104,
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
    engineCount: 2,
    paxCapacity: 180,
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
    engineCount: 2,
    paxCapacity: 186,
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
    engineCount: 2,
    paxCapacity: 290,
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
    engineCount: 2,
    paxCapacity: 325,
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
  b748: {
    id: 'b748',
    name: 'Boeing 747-8i',
    shortName: 'B748',
    size: 'XL',
    engine: 'jet',
    engineCount: 4,
    paxCapacity: 467,
    payout: 5900,
    xp: 440,
    turnaroundTarget: 190,
    hasCatering: true,
    serviceDuration: { deboard: 23, baggage: 25, fuel: 26, catering: 20, board: 24, pushback: 12 },
    scale: 1.65,
    wingSpan: 3.7,
    length: 3.85,
    isWidebody: true,
    hasHump: true,
  },
  a388: {
    id: 'a388',
    name: 'Airbus A380-800',
    shortName: 'A380',
    size: 'XL',
    engine: 'jet',
    engineCount: 4,
    paxCapacity: 525,
    payout: 6400,
    xp: 490,
    turnaroundTarget: 200,
    hasCatering: true,
    serviceDuration: { deboard: 25, baggage: 27, fuel: 28, catering: 22, board: 26, pushback: 13 },
    scale: 1.72,
    wingSpan: 3.95,
    length: 3.95,
    isWidebody: true,
    isDoubleDeck: true,
  },
};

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
    allowedAircraft: ['atr72', 'e190', 'a320n', 'b789', 'a359', 'b748'],
  },
  {
    iata: 'NJ',
    name: 'Alpine Executive',
    callsign: 'EXECJET',
    primaryColor: '#f8fafc',
    secondaryColor: '#1e293b',
    tailColor: '#1e293b',
    textColor: '#fbbf24',
    unlockCost: 900,
    minLevel: 1,
    routes: ['GVA', 'MXP', 'ZRH'],
    allowedAircraft: ['pc24', 'c56x'],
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
    routes: ['ZRH', 'GVA'],
    allowedAircraft: ['pc24', 'e190', 'a320n'],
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
    allowedAircraft: ['e190', 'b738', 'b789'],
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
    allowedAircraft: ['a320n', 'b789', 'a359', 'a388'],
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
  {
    iata: 'UA',
    name: 'United Airlines',
    callsign: 'UNITED',
    primaryColor: '#f8fafc',
    secondaryColor: '#005daa',
    tailColor: '#005daa',
    textColor: '#38bdf8',
    unlockCost: 3600,
    minLevel: 3,
    routes: ['EWR', 'ORD'],
    allowedAircraft: ['b738', 'b789'],
  },
  {
    iata: 'DL',
    name: 'Delta Air Lines',
    callsign: 'DELTA',
    primaryColor: '#f8fafc',
    secondaryColor: '#003366',
    tailColor: '#003366',
    textColor: '#e11d48',
    unlockCost: 3900,
    minLevel: 3,
    routes: ['JFK', 'ATL'],
    allowedAircraft: ['a320n', 'a359', 'b789'],
  },
  {
    iata: 'EK',
    name: 'Emirates',
    callsign: 'EMIRATES',
    primaryColor: '#f8fafc',
    secondaryColor: '#d71921',
    tailColor: '#d71921',
    textColor: '#fbbf24',
    unlockCost: 4800,
    minLevel: 3,
    routes: ['DXB'],
    allowedAircraft: ['b789', 'a359', 'a388'],
  },
];

export const AIRLINE_MAP: Record<string, AirlineSpec> = Object.fromEntries(
  AIRLINE_SPECS.map((a) => [a.iata, a])
);

export const STAND_SPECS: StandSpec[] = AIRPORT_CONFIGS.INN.stands;

export const FACILITY_SPECS: FacilitySpec[] = [
  {
    type: 'baggage_claim',
    name: 'Baggage Claims',
    shortName: 'Baggage Hall',
    description: '+15% baggage service speed & +55 terminal capacity per level',
    startLevel: 1,
    maxLevel: 5,
    baseCost: 1100,
    costMult: 1.75,
    incomePerPax: 0,
    capacityPerLevel: 55,
    comfortPerLevel: 3,
    baggageSpeedPerLevel: 0.15,
  },
  {
    type: 'duty_free',
    name: 'Duty Free Shops',
    shortName: 'Duty Free',
    description: 'High-margin retail spending from departing & connecting passengers',
    startLevel: 0,
    maxLevel: 5,
    baseCost: 1200,
    costMult: 1.7,
    incomePerPax: 0.55,
    capacityPerLevel: 20,
    comfortPerLevel: 2,
  },
  {
    type: 'toilets',
    name: 'Restrooms / Toilets',
    shortName: 'Toilets',
    description: 'Keeps terminal comfort high during busy rush waves',
    startLevel: 1,
    maxLevel: 5,
    baseCost: 700,
    costMult: 1.65,
    incomePerPax: 0,
    capacityPerLevel: 120,
    comfortPerLevel: 5,
  },
  {
    type: 'cafes',
    name: 'Cafes & Dining',
    shortName: 'Cafes',
    description: 'Steady passenger income plus a cozy comfort boost',
    startLevel: 0,
    maxLevel: 5,
    baseCost: 950,
    costMult: 1.68,
    incomePerPax: 0.4,
    capacityPerLevel: 35,
    comfortPerLevel: 4,
  },
  {
    type: 'taxis',
    name: 'Taxi Stand',
    shortName: 'Taxis',
    description: 'Arrival transfer fees & visible yellow taxis lined up outside',
    startLevel: 0,
    maxLevel: 5,
    baseCost: 900,
    costMult: 1.65,
    incomePerPax: 0.32,
    capacityPerLevel: 45,
    comfortPerLevel: 3,
  },
  {
    type: 'public_transport',
    name: 'Public Transport',
    shortName: 'Rail / Bus',
    description: 'Airport express train adds massive passenger capacity & comfort',
    startLevel: 0,
    maxLevel: 5,
    baseCost: 1600,
    costMult: 1.8,
    incomePerPax: 0.25,
    capacityPerLevel: 200,
    comfortPerLevel: 6,
  },
  {
    type: 'parking',
    name: 'Parking Lots',
    shortName: 'Parking',
    description: 'Multi-story garage earns parking fees & boosts capacity',
    startLevel: 0,
    maxLevel: 5,
    baseCost: 1400,
    costMult: 1.75,
    incomePerPax: 0.38,
    capacityPerLevel: 95,
    comfortPerLevel: 2,
  },
  {
    type: 'lounges',
    name: 'Business Lounges',
    shortName: 'Lounges',
    description: 'Premium rooftop sky-lounge paying top income & comfort',
    startLevel: 0,
    maxLevel: 5,
    baseCost: 2200,
    costMult: 1.85,
    incomePerPax: 0.85,
    capacityPerLevel: 45,
    comfortPerLevel: 6,
  },
];

export const FACILITY_MAP: Record<FacilityType, FacilitySpec> = Object.fromEntries(
  FACILITY_SPECS.map((f) => [f.type, f])
) as Record<FacilityType, FacilitySpec>;

export function getFacilityUpgradeCost(type: FacilityType, currentLevel: number): number {
  const spec = FACILITY_MAP[type];
  const steps = Math.max(0, currentLevel - spec.startLevel);
  return Math.round((spec.baseCost * Math.pow(spec.costMult, steps)) / 50) * 50;
}

export function getDefaultFacilities(): Record<FacilityType, number> {
  const out = {} as Record<FacilityType, number>;
  for (const spec of FACILITY_SPECS) out[spec.type] = spec.startLevel;
  return out;
}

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
export const CREW_SPEED_COSTS = [0, 900, 1800, 3200, 5200];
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

export interface AirlineRelationshipTier {
  tier: number;
  title: string;
  minXp: number;
  nextTierXp: number;
  bonusPct: number;
  slaGraceSec: number;
  fineReductionPct: number;
  trafficWeight: number;
}

export const AIRLINE_RELATIONSHIP_TIERS: AirlineRelationshipTier[] = [
  { tier: 1, title: 'New Partner', minXp: 0, nextTierXp: 120, bonusPct: 0, slaGraceSec: 0, fineReductionPct: 0, trafficWeight: 1.0 },
  { tier: 2, title: 'Preferred Carrier', minXp: 120, nextTierXp: 320, bonusPct: 8, slaGraceSec: 10, fineReductionPct: 0.1, trafficWeight: 1.25 },
  { tier: 3, title: 'Key Partner', minXp: 320, nextTierXp: 650, bonusPct: 16, slaGraceSec: 20, fineReductionPct: 0.2, trafficWeight: 1.5 },
  { tier: 4, title: 'Alliance Hub', minXp: 650, nextTierXp: 1100, bonusPct: 26, slaGraceSec: 30, fineReductionPct: 0.3, trafficWeight: 1.75 },
  { tier: 5, title: 'Flagship Partner', minXp: 1100, nextTierXp: 1100, bonusPct: 38, slaGraceSec: 40, fineReductionPct: 0.4, trafficWeight: 2.0 },
];

export const AIRLINE_INVEST_GAIN = 85;

export function getAirlineInvestCost(loyaltyXp: number): number {
  const { tier } = getAirlineLoyaltyTier(loyaltyXp);
  return 550 + (tier - 1) * 350;
}

export const AIRLINE_CONTRACT_TIERS = [
  { level: 0, name: 'Standard', cost: 0, minTier: 1, bonusPct: 0, trafficMult: 1.0, speedMult: 1.0 },
  { level: 1, name: 'Gold', cost: 1500, minTier: 2, bonusPct: 15, trafficMult: 1.5, speedMult: 1.0 },
  { level: 2, name: 'Platinum', cost: 3500, minTier: 3, bonusPct: 30, trafficMult: 2.0, speedMult: 1.15 },
];

export function getAirlineLoyaltyTier(loyaltyXp: number): AirlineRelationshipTier {
  let active = AIRLINE_RELATIONSHIP_TIERS[0];
  for (const t of AIRLINE_RELATIONSHIP_TIERS) {
    if (loyaltyXp >= t.minXp) active = t;
  }
  return active;
}

export const STARTING_CASH = 2000;
