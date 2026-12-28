import type {
  AircraftSize,
  AirportConfig,
  AirportId,
  ServiceType,
  StandSpec,
  Vec2,
} from './types';

function makeStand(
  id: string,
  wx: number,
  wy: number,
  maxSize: AircraftSize,
  cost: number,
  unlockedByDefault: boolean,
  jetbridge: boolean,
  terminalId = 'T1'
): StandSpec {
  const bridgeCosts: Record<AircraftSize, number> = {
    XS: 750,
    S: 900,
    M: 1400,
    L: 2200,
    XL: 3200,
  };
  return {
    id,
    terminalId,
    wx,
    wy,
    maxSize,
    cost,
    unlockedByDefault,
    jetbridge,
    airBridgeCost: bridgeCosts[maxSize],
    heading: -Math.PI / 2,
    label: id,
  };
}

export const AIRPORT_CONFIGS: Record<AirportId, AirportConfig> = {
  INN: {
    id: 'INN',
    icao: 'LOWI',
    name: 'Innsbruck Airport',
    shortName: 'Innsbruck',
    country: 'Austria',
    biome: 'alpine',
    tagline: 'Cozy Tyrol Alpine hub with single runway 08/26',
    unlockCost: 0,
    minLevel: 1,
    payoutMult: 1.0,
    maxAircraftSize: 'L',
    runwayConfig: 'single',
    landingRwyLabel: '08',
    takeoffRwyLabel: '08',
    landingRwy: { labelA: '08', labelB: '26', startX: 4.0, startY: 20.0, endX: 38.0, endY: 20.0, halfWidth: 1.55 },
    takeoffRwy: { labelA: '08', labelB: '26', startX: 4.0, startY: 20.0, endX: 38.0, endY: 20.0, halfWidth: 1.55 },
    taxiAlphaY: 15.6,
    apronDepY: 13.0,
    holdShortX: 5.2,
    holdShortY: 17.8,
    exitE1X: 25.0,
    exitE2X: 33.8,
    apronEntries: [16.0, 25.0, 33.8],
    serviceRoadY: 7.45,
    touchdownX: 11.0,
    weatherWeights: { clear: 45, cloudy: 18, rain: 15, snow: 22 },
    terminals: [
      {
        id: 'T1',
        name: 'Main Terminal',
        shortLabel: 'T1 · Main',
        signText: 'INNSBRUCK · INN',
        xStart: 9.4,
        xEnd: 33.4,
        accentColor: '#b45309',
        unlockCost: 0,
        unlockedByDefault: true,
        capacityBonus: 0,
        incomeBonusPct: 0,
      },
    ],
    stands: [
      makeStand('A1', 10.0, 9.5, 'S', 0, true, false, 'T1'),
      makeStand('A2', 14.0, 9.5, 'S', 0, true, false, 'T1'),
      makeStand('A3', 18.0, 9.5, 'M', 1200, false, false, 'T1'),
      makeStand('A4', 22.0, 9.5, 'M', 2400, false, true, 'T1'),
      makeStand('A5', 26.0, 9.5, 'M', 4200, false, true, 'T1'),
      makeStand('A6', 30.5, 9.5, 'L', 7800, false, true, 'T1'),
    ],
  },
  SMV: {
    id: 'SMV',
    icao: 'LSZS',
    name: 'Samedan · St. Moritz',
    shortName: 'St. Moritz',
    country: 'Switzerland',
    biome: 'swiss_snow',
    tagline: 'High-altitude Swiss snow valley for VIP business & regional jets',
    unlockCost: 6500,
    minLevel: 2,
    payoutMult: 1.35,
    maxAircraftSize: 'M',
    runwayConfig: 'single',
    landingRwyLabel: '03',
    takeoffRwyLabel: '03',
    landingRwy: { labelA: '03', labelB: '21', startX: 4.0, startY: 20.0, endX: 37.0, endY: 20.0, halfWidth: 1.45 },
    takeoffRwy: { labelA: '03', labelB: '21', startX: 4.0, startY: 20.0, endX: 37.0, endY: 20.0, halfWidth: 1.45 },
    taxiAlphaY: 15.6,
    apronDepY: 13.0,
    holdShortX: 5.2,
    holdShortY: 17.8,
    exitE1X: 24.5,
    exitE2X: 32.8,
    apronEntries: [15.6, 24.5, 32.8],
    serviceRoadY: 7.45,
    touchdownX: 10.5,
    weatherWeights: { clear: 38, cloudy: 12, snow: 50 },
    preferredSizes: ['XS', 'S', 'M'],
    terminals: [
      {
        id: 'T1',
        name: 'Engadin Terminal',
        shortLabel: 'T1 · Engadin',
        signText: 'ST. MORITZ · SMV',
        xStart: 9.4,
        xEnd: 33.4,
        accentColor: '#92400e',
        unlockCost: 0,
        unlockedByDefault: true,
        capacityBonus: 0,
        incomeBonusPct: 0,
      },
    ],
    stands: [
      makeStand('S1', 10.0, 9.5, 'XS', 0, true, false, 'T1'),
      makeStand('S2', 13.6, 9.5, 'S', 0, true, false, 'T1'),
      makeStand('S3', 17.4, 9.5, 'S', 1400, false, false, 'T1'),
      makeStand('S4', 21.4, 9.5, 'M', 2800, false, false, 'T1'),
      makeStand('S5', 25.4, 9.5, 'M', 4400, false, true, 'T1'),
      makeStand('S6', 29.8, 9.5, 'M', 6200, false, true, 'T1'),
    ],
  },
  ZRH: {
    id: 'ZRH',
    icao: 'LSZH',
    name: 'Zurich Airport',
    shortName: 'Zurich',
    country: 'Switzerland',
    biome: 'swiss_hills',
    tagline: 'Major Swiss hub with crossing runways 16 & 28 up to XL heavies',
    unlockCost: 14000,
    minLevel: 3,
    payoutMult: 1.25,
    maxAircraftSize: 'XL',
    runwayConfig: 'crossing',
    landingRwyLabel: '16',
    takeoffRwyLabel: '28',
    landingRwy: { labelA: '16', labelB: '34', startX: 4.0, startY: 20.6, endX: 38.5, endY: 20.6, halfWidth: 1.55 },
    takeoffRwy: { labelA: '28', labelB: '10', startX: 5.2, startY: 17.8, endX: 35.5, endY: 25.6, halfWidth: 1.45 },
    taxiAlphaY: 15.6,
    apronDepY: 13.0,
    holdShortX: 5.2,
    holdShortY: 16.5,
    exitE1X: 25.5,
    exitE2X: 34.0,
    apronEntries: [14.3, 25.5, 34.0, 37.4],
    serviceRoadY: 7.45,
    touchdownX: 11.5,
    weatherWeights: { clear: 35, cloudy: 18, rain: 17, snow: 30 },
    terminals: [
      {
        id: 'T1',
        name: 'Terminal 1 · Dock A/B',
        shortLabel: 'T1 · Dock A/B',
        signText: 'ZURICH · T1',
        xStart: 8.4,
        xEnd: 21.2,
        accentColor: '#b45309',
        unlockCost: 0,
        unlockedByDefault: true,
        capacityBonus: 0,
        incomeBonusPct: 0,
      },
      {
        id: 'T2',
        name: 'Terminal 2 · Dock E',
        shortLabel: 'T2 · Dock E',
        signText: 'ZURICH · T2',
        xStart: 22.6,
        xEnd: 37.2,
        accentColor: '#0369a1',
        unlockCost: 6500,
        unlockedByDefault: false,
        capacityBonus: 180,
        incomeBonusPct: 15,
      },
    ],
    stands: [
      makeStand('B1', 9.2, 9.5, 'S', 0, true, false, 'T1'),
      makeStand('B2', 12.6, 9.5, 'M', 0, true, true, 'T1'),
      makeStand('B3', 16.0, 9.5, 'M', 1800, true, true, 'T1'),
      makeStand('B4', 19.6, 9.5, 'M', 3200, false, true, 'T1'),
      makeStand('B5', 23.4, 9.5, 'L', 5500, false, true, 'T2'),
      makeStand('B6', 27.6, 9.5, 'L', 8200, false, true, 'T2'),
      makeStand('B7', 31.8, 9.5, 'XL', 12500, false, true, 'T2'),
      makeStand('B8', 35.8, 9.5, 'XS', 2400, false, false, 'T2'),
    ],
  },
  AMS: {
    id: 'AMS',
    icao: 'EHAM',
    name: 'Amsterdam Schiphol',
    shortName: 'Amsterdam',
    country: 'Netherlands',
    biome: 'dutch_polder',
    tagline: 'Tulip fields, windmills & independent parallel runways 18R / 24',
    unlockCost: 24000,
    minLevel: 4,
    payoutMult: 1.35,
    maxAircraftSize: 'XL',
    runwayConfig: 'parallel',
    landingRwyLabel: '18R',
    takeoffRwyLabel: '24',
    landingRwy: { labelA: '18R', labelB: '36L', startX: 4.0, startY: 23.3, endX: 39.0, endY: 23.3, halfWidth: 1.55 },
    takeoffRwy: { labelA: '24', labelB: '06', startX: 4.0, startY: 18.8, endX: 39.0, endY: 18.8, halfWidth: 1.45 },
    taxiAlphaY: 15.6,
    apronDepY: 13.0,
    holdShortX: 5.2,
    holdShortY: 17.0,
    exitE1X: 26.0,
    exitE2X: 34.4,
    apronEntries: [14.3, 26.0, 34.4, 37.4],
    serviceRoadY: 7.45,
    touchdownX: 11.5,
    weatherWeights: { clear: 35, cloudy: 23, rain: 30, snow: 12 },
    terminals: [
      {
        id: 'T1',
        name: 'Terminal 1 · Pier C/D',
        shortLabel: 'T1 · Pier C/D',
        signText: 'SCHIPHOL · T1',
        xStart: 8.4,
        xEnd: 21.2,
        accentColor: '#0284c7',
        unlockCost: 0,
        unlockedByDefault: true,
        capacityBonus: 0,
        incomeBonusPct: 0,
      },
      {
        id: 'T2',
        name: 'Terminal 2 · Pier E/F',
        shortLabel: 'T2 · Pier E/F',
        signText: 'SCHIPHOL · T2',
        xStart: 22.6,
        xEnd: 37.2,
        accentColor: '#0f766e',
        unlockCost: 8500,
        unlockedByDefault: false,
        capacityBonus: 220,
        incomeBonusPct: 15,
      },
    ],
    stands: [
      makeStand('C1', 9.2, 9.5, 'S', 0, true, false, 'T1'),
      makeStand('C2', 12.6, 9.5, 'M', 0, true, true, 'T1'),
      makeStand('C3', 16.0, 9.5, 'M', 2200, true, true, 'T1'),
      makeStand('C4', 19.6, 9.5, 'M', 3600, false, true, 'T1'),
      makeStand('C5', 23.4, 9.5, 'L', 6000, false, true, 'T2'),
      makeStand('C6', 27.6, 9.5, 'L', 8800, false, true, 'T2'),
      makeStand('C7', 31.8, 9.5, 'XL', 13500, false, true, 'T2'),
      makeStand('C8', 35.8, 9.5, 'L', 9800, false, true, 'T2'),
    ],
  },
  JFK: {
    id: 'JFK',
    icao: 'KJFK',
    name: 'New York JFK',
    shortName: 'New York',
    country: 'United States',
    biome: 'coastal_city',
    tagline: 'Manhattan skyline gateway with crossing runways 13L & 22R',
    unlockCost: 38000,
    minLevel: 5,
    payoutMult: 1.5,
    maxAircraftSize: 'XL',
    runwayConfig: 'crossing',
    landingRwyLabel: '13L',
    takeoffRwyLabel: '22R',
    landingRwy: { labelA: '13L', labelB: '31R', startX: 4.0, startY: 20.6, endX: 39.0, endY: 20.6, halfWidth: 1.6 },
    takeoffRwy: { labelA: '22R', labelB: '04L', startX: 5.2, startY: 17.8, endX: 35.5, endY: 25.6, halfWidth: 1.5 },
    taxiAlphaY: 15.6,
    apronDepY: 13.0,
    holdShortX: 5.2,
    holdShortY: 16.5,
    exitE1X: 25.5,
    exitE2X: 34.4,
    apronEntries: [14.6, 25.5, 34.4, 37.6],
    serviceRoadY: 7.45,
    touchdownX: 11.5,
    weatherWeights: { clear: 38, cloudy: 18, rain: 17, snow: 27 },
    terminals: [
      {
        id: 'T1',
        name: 'Terminal 1 · Domestic',
        shortLabel: 'T1 · Domestic',
        signText: 'JFK · TERM 1',
        xStart: 8.4,
        xEnd: 17.8,
        accentColor: '#1d4ed8',
        unlockCost: 0,
        unlockedByDefault: true,
        capacityBonus: 0,
        incomeBonusPct: 0,
      },
      {
        id: 'T2',
        name: 'Terminal 4 · International',
        shortLabel: 'T2 · Int\'l',
        signText: 'JFK · TERM 4',
        xStart: 19.2,
        xEnd: 29.6,
        accentColor: '#0f766e',
        unlockCost: 9000,
        unlockedByDefault: false,
        capacityBonus: 200,
        incomeBonusPct: 15,
      },
      {
        id: 'T3',
        name: 'Terminal 8 · Flagship',
        shortLabel: 'T3 · Flagship',
        signText: 'JFK · TERM 8',
        xStart: 31.0,
        xEnd: 38.0,
        accentColor: '#7c2d12',
        unlockCost: 13500,
        unlockedByDefault: false,
        capacityBonus: 220,
        incomeBonusPct: 20,
      },
    ],
    stands: [
      makeStand('T1', 9.2, 9.5, 'M', 0, true, true, 'T1'),
      makeStand('T2', 12.8, 9.5, 'M', 0, true, true, 'T1'),
      makeStand('T3', 16.4, 9.5, 'L', 3500, true, true, 'T1'),
      makeStand('T4', 20.4, 9.5, 'L', 6500, false, true, 'T2'),
      makeStand('T5', 24.4, 9.5, 'L', 9000, false, true, 'T2'),
      makeStand('T6', 28.4, 9.5, 'XL', 14500, false, true, 'T2'),
      makeStand('T7', 32.6, 9.5, 'XL', 18000, false, true, 'T3'),
      makeStand('T8', 36.2, 9.5, 'M', 4800, false, true, 'T3'),
    ],
  },
  DXB: {
    id: 'DXB',
    icao: 'OMDB',
    name: 'Dubai International',
    shortName: 'Dubai',
    country: 'UAE',
    biome: 'desert_skyline',
    tagline: 'Super-hub oasis with independent parallel mega-runways 12L / 12R',
    unlockCost: 55000,
    minLevel: 6,
    payoutMult: 1.65,
    maxAircraftSize: 'XL',
    runwayConfig: 'parallel',
    landingRwyLabel: '12L',
    takeoffRwyLabel: '12R',
    landingRwy: { labelA: '12L', labelB: '30R', startX: 4.0, startY: 23.3, endX: 39.5, endY: 23.3, halfWidth: 1.65 },
    takeoffRwy: { labelA: '12R', labelB: '30L', startX: 4.0, startY: 18.8, endX: 39.5, endY: 18.8, halfWidth: 1.55 },
    taxiAlphaY: 15.6,
    apronDepY: 13.0,
    holdShortX: 5.2,
    holdShortY: 17.0,
    exitE1X: 26.2,
    exitE2X: 34.8,
    apronEntries: [14.8, 26.2, 34.8, 38.0],
    serviceRoadY: 7.45,
    touchdownX: 11.5,
    weatherWeights: { clear: 72, cloudy: 8, sandstorm: 20 },
    terminals: [
      {
        id: 'T1',
        name: 'Terminal 1 · Concourse D',
        shortLabel: 'T1 · Conc. D',
        signText: 'DUBAI · T1',
        xStart: 8.4,
        xEnd: 18.2,
        accentColor: '#d97706',
        unlockCost: 0,
        unlockedByDefault: true,
        capacityBonus: 0,
        incomeBonusPct: 0,
      },
      {
        id: 'T2',
        name: 'Terminal 2 · Concourse B',
        shortLabel: 'T2 · Conc. B',
        signText: 'DUBAI · T2',
        xStart: 19.6,
        xEnd: 29.8,
        accentColor: '#0284c7',
        unlockCost: 11000,
        unlockedByDefault: false,
        capacityBonus: 240,
        incomeBonusPct: 15,
      },
      {
        id: 'T3',
        name: 'Terminal 3 · A380 Hub',
        shortLabel: 'T3 · A380 Hub',
        signText: 'DUBAI · T3',
        xStart: 31.2,
        xEnd: 38.4,
        accentColor: '#991b1b',
        unlockCost: 16500,
        unlockedByDefault: false,
        capacityBonus: 280,
        incomeBonusPct: 25,
      },
    ],
    stands: [
      makeStand('D1', 9.2, 9.5, 'M', 0, true, true, 'T1'),
      makeStand('D2', 12.8, 9.5, 'L', 0, true, true, 'T1'),
      makeStand('D3', 16.8, 9.5, 'L', 4500, true, true, 'T1'),
      makeStand('D4', 20.8, 9.5, 'XL', 11000, false, true, 'T2'),
      makeStand('D5', 24.8, 9.5, 'L', 8500, false, true, 'T2'),
      makeStand('D6', 28.8, 9.5, 'XL', 16000, false, true, 'T2'),
      makeStand('D7', 33.0, 9.5, 'XL', 20000, false, true, 'T3'),
      makeStand('D8', 36.8, 9.5, 'L', 12000, false, true, 'T3'),
    ],
  },
};

export const AIRPORT_ORDER: AirportId[] = ['INN', 'SMV', 'ZRH', 'AMS', 'JFK', 'DXB'];

export interface TreeProp {
  x: number;
  y: number;
  scale: number;
  shade: number;
}

// Hand-placed perimeter trees shared across hub biomes
export const ALPINE_TREES: TreeProp[] = [
  { x: 1.5, y: 3.5, scale: 1.05, shade: 0 },
  { x: 2.8, y: 4.8, scale: 0.9, shade: 1 },
  { x: 1.2, y: 7.2, scale: 1.15, shade: 2 },
  { x: 2.0, y: 10.6, scale: 0.95, shade: 0 },
  { x: 1.4, y: 13.8, scale: 1.1, shade: 1 },
  { x: 2.4, y: 16.2, scale: 0.85, shade: 2 },
  { x: 1.0, y: 23.6, scale: 1.2, shade: 0 },
  { x: 3.2, y: 24.4, scale: 0.95, shade: 1 },
  { x: 6.5, y: 24.0, scale: 1.05, shade: 2 },
  { x: 9.8, y: 24.6, scale: 0.9, shade: 0 },
  { x: 14.2, y: 24.2, scale: 1.12, shade: 1 },
  { x: 18.5, y: 24.7, scale: 0.92, shade: 2 },
  { x: 23.0, y: 24.1, scale: 1.18, shade: 0 },
  { x: 27.6, y: 24.5, scale: 0.96, shade: 1 },
  { x: 32.0, y: 24.0, scale: 1.1, shade: 2 },
  { x: 36.4, y: 24.4, scale: 1.02, shade: 0 },
  { x: 40.2, y: 23.8, scale: 1.2, shade: 1 },
  { x: 40.5, y: 17.0, scale: 1.0, shade: 0 },
  { x: 41.2, y: 14.0, scale: 1.15, shade: 2 },
  { x: 40.0, y: 10.6, scale: 0.92, shade: 1 },
  { x: 39.2, y: 7.4, scale: 1.08, shade: 0 },
  { x: 38.6, y: 4.4, scale: 1.18, shade: 2 },
  { x: 34.0, y: 3.2, scale: 0.95, shade: 1 },
  { x: 29.0, y: 2.8, scale: 1.1, shade: 0 },
  { x: 24.5, y: 2.6, scale: 0.9, shade: 2 },
  { x: 19.2, y: 2.9, scale: 1.15, shade: 1 },
  { x: 13.8, y: 2.7, scale: 0.98, shade: 0 },
  { x: 8.8, y: 2.8, scale: 1.08, shade: 2 },
  { x: 4.6, y: 3.1, scale: 0.92, shade: 1 },
  // Distant foothills cluster
  { x: 11.5, y: 1.2, scale: 1.25, shade: 2 },
  { x: 16.5, y: 1.0, scale: 1.18, shade: 0 },
  { x: 22.0, y: 1.1, scale: 1.3, shade: 1 },
  { x: 27.2, y: 1.2, scale: 1.15, shade: 2 },
  { x: 32.5, y: 1.4, scale: 1.22, shade: 0 },
];

export function chooseRunwayExitX(cfg: AirportConfig, size: AircraftSize, standWx?: number): number {
  if (size !== 'XS' && size !== 'S') return cfg.exitE2X;
  if (standWx !== undefined && standWx >= 24.5) return cfg.exitE2X;
  return cfg.exitE1X;
}

export function buildApproachPath(cfg: AirportConfig): Vec2[] {
  return [{ x: cfg.touchdownX, y: cfg.landingRwy.startY }];
}

export function buildLandingRolloutPath(cfg: AirportConfig, exitX: number): Vec2[] {
  return [
    { x: exitX, y: cfg.landingRwy.startY },
    { x: exitX, y: cfg.taxiAlphaY },
  ];
}

export function buildTaxiToStandPath(cfg: AirportConfig, fromX: number, fromY: number, stand: StandSpec): Vec2[] {
  const entryX =
    cfg.apronEntries.find((ex) => ex >= stand.wx - 0.05) ??
    cfg.apronEntries[cfg.apronEntries.length - 1];

  const raw: Vec2[] = [];
  if (fromY > cfg.taxiAlphaY + 0.4) {
    raw.push({ x: fromX, y: cfg.taxiAlphaY });
  }
  raw.push({ x: entryX, y: cfg.taxiAlphaY });
  raw.push({ x: entryX, y: cfg.apronDepY });
  raw.push({ x: stand.wx, y: cfg.apronDepY });
  raw.push({ x: stand.wx, y: stand.wy });

  const pts: Vec2[] = [];
  let prevX = fromX;
  let prevY = fromY;
  for (const p of raw) {
    if (Math.hypot(p.x - prevX, p.y - prevY) >= 0.12) {
      pts.push(p);
      prevX = p.x;
      prevY = p.y;
    }
  }
  if (pts.length === 0) {
    pts.push({ x: stand.wx, y: stand.wy });
  }
  return pts;
}

export function buildWaitStandPath(cfg: AirportConfig, fromX: number, fromY: number): Vec2[] {
  const pts: Vec2[] = [];
  if (fromY > cfg.taxiAlphaY + 0.4) {
    pts.push({ x: fromX, y: cfg.taxiAlphaY });
  }
  const holdX =
    fromX > cfg.exitE1X + 2.0 ? cfg.exitE2X - 1.8 : Math.min(fromX, cfg.exitE1X - 1.8);
  pts.push({ x: holdX, y: cfg.taxiAlphaY });
  return pts;
}

export function buildPushbackPath(cfg: AirportConfig, stand: StandSpec): Vec2[] {
  return [
    { x: stand.wx, y: cfg.apronDepY },
    { x: stand.wx - 1.2, y: cfg.apronDepY },
  ];
}

export function buildTaxiToHoldShortPath(cfg: AirportConfig, fromX: number): Vec2[] {
  return [
    { x: Math.min(fromX, cfg.holdShortX), y: cfg.apronDepY },
    { x: cfg.holdShortX, y: cfg.holdShortY },
  ];
}

export function buildTakeoffPath(cfg: AirportConfig): Vec2[] {
  const r = cfg.takeoffRwy;
  const dx = r.endX - r.startX;
  const dy = r.endY - r.startY;
  const liftFrac = 0.78;
  return [
    { x: r.startX + 1.0, y: r.startY + (dy / Math.max(1, dx)) * 1.0 },
    { x: r.startX + dx * liftFrac, y: r.startY + dy * liftFrac },
    { x: r.endX + 18.0, y: r.endY + (dy / Math.max(1, dx)) * 18.0 },
  ];
}

export function getServiceDockOffset(service: ServiceType): Vec2 {
  switch (service) {
    case 'deboard':
    case 'board':
      return { x: -1.15, y: 0.25 };
    case 'baggage':
      return { x: 1.05, y: 0.72 };
    case 'fuel':
      return { x: 1.35, y: -0.05 };
    case 'catering':
      return { x: -1.05, y: -0.78 };
    case 'pushback':
      return { x: 0.0, y: -1.18 };
  }
}

export function getFuelFarmX(cfg: AirportConfig): number {
  const lastEnd = cfg.terminals[cfg.terminals.length - 1]?.xEnd ?? 33.4;
  return Math.max(36.0, lastEnd + 2.4);
}

export function getVehicleHomePos(cfg: AirportConfig, type: string, index: number): Vec2 {
  if (type === 'fuel') {
    const base = getFuelFarmX(cfg) - 1.6;
    return { x: base + (index % 3) * 0.85, y: cfg.serviceRoadY - (index >= 3 ? 0.55 : 0) };
  }
  return { x: 4.5 + (index % 4) * 0.78, y: cfg.serviceRoadY - (index >= 4 ? 0.5 : 0) };
}

export function buildVehicleToStandPath(
  cfg: AirportConfig,
  from: Vec2,
  stand: StandSpec,
  service: ServiceType
): Vec2[] {
  const offset = getServiceDockOffset(service);
  const dock: Vec2 = { x: stand.wx + offset.x, y: stand.wy + offset.y };
  return [
    { x: from.x, y: cfg.serviceRoadY },
    { x: dock.x, y: cfg.serviceRoadY },
    dock,
  ];
}

export function buildVehicleReturnPath(cfg: AirportConfig, from: Vec2, home: Vec2): Vec2[] {
  return [
    { x: from.x, y: cfg.serviceRoadY },
    { x: home.x, y: cfg.serviceRoadY },
    home,
  ];
}
