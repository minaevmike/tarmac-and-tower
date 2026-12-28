import type { AircraftSize, ServiceType, StandSpec, Vec2 } from './types';

// Deadlock-free Innsbruck (INN / LOWI) layout constants
export const AIRPORT = {
  // Single runway 08/26 (all operations proceed East: +x)
  runwayY: 20.0,
  runwayXStart: 4.0,
  runwayXEnd: 38.0,
  runwayHalfWidth: 1.55,

  // Strictly East -> West flows for zero deadlocks
  taxiAlphaY: 15.6, // Arrivals taxiway
  apronDepY: 13.0, // Departures apron lane
  holdShortX: 5.2,
  holdShortY: 17.8,
  lineupX: 5.2,

  // Rapid exits east of stands
  exitE1X: 25.0, // Small aircraft heading to A1-A4
  exitE2X: 33.8, // Medium/Large or aircraft heading to A5-A6

  // Service road connecting depot, fuel farm & stands
  serviceRoadY: 7.45,
  depotPos: { x: 5.8, y: 7.45 },
  fuelFarmPos: { x: 35.0, y: 7.45 },
  approachStartX: -12.0,
  touchdownX: 11.0,
  takeoffLiftX: 29.0,
  departureEndX: 56.0,

  // Default camera focus (frames runway 08, approach, terminal, tower, stands & fuel farm)
  defaultCamX: 19.6,
  defaultCamY: 13.0,
};

export interface TreeProp {
  x: number;
  y: number;
  scale: number;
  shade: number;
}

// Hand-placed Alpine evergreens around the perimeter of INN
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

export function chooseRunwayExitX(size: AircraftSize, standWx?: number): number {
  if (size !== 'S') return AIRPORT.exitE2X;
  if (standWx !== undefined && standWx >= 24.5) return AIRPORT.exitE2X;
  return AIRPORT.exitE1X;
}

export function buildApproachPath(): Vec2[] {
  return [{ x: AIRPORT.touchdownX, y: AIRPORT.runwayY }];
}

export function buildLandingRolloutPath(exitX: number): Vec2[] {
  return [
    { x: exitX, y: AIRPORT.runwayY },
    { x: exitX, y: AIRPORT.taxiAlphaY },
  ];
}

export function buildTaxiToStandPath(fromX: number, fromY: number, stand: StandSpec): Vec2[] {
  const pts: Vec2[] = [];
  if (fromY > AIRPORT.taxiAlphaY + 0.5) {
    // Still on or leaving runway
    pts.push({ x: fromX, y: AIRPORT.taxiAlphaY });
  }
  pts.push({ x: stand.wx, y: AIRPORT.taxiAlphaY });
  pts.push({ x: stand.wx, y: AIRPORT.apronDepY });
  pts.push({ x: stand.wx, y: stand.wy });
  return pts;
}

export function buildWaitStandPath(fromX: number, fromY: number): Vec2[] {
  const pts: Vec2[] = [];
  if (fromY > AIRPORT.taxiAlphaY + 0.5) {
    pts.push({ x: fromX, y: AIRPORT.taxiAlphaY });
  }
  // Wait peacefully on Taxiway Alpha west side of exits without blocking E1/E2
  const holdX = Math.min(fromX, 22.8);
  pts.push({ x: holdX, y: AIRPORT.taxiAlphaY });
  return pts;
}

export function buildPushbackPath(stand: StandSpec): Vec2[] {
  // Smooth pushback from stand into departure apron lane facing west
  return [
    { x: stand.wx, y: AIRPORT.apronDepY },
    { x: stand.wx - 1.2, y: AIRPORT.apronDepY },
  ];
}

export function buildTaxiToHoldShortPath(fromX: number): Vec2[] {
  return [
    { x: Math.min(fromX, AIRPORT.holdShortX), y: AIRPORT.apronDepY },
    { x: AIRPORT.holdShortX, y: AIRPORT.holdShortY },
  ];
}

export function buildTakeoffPath(): Vec2[] {
  return [
    { x: AIRPORT.lineupX, y: AIRPORT.runwayY },
    { x: AIRPORT.takeoffLiftX, y: AIRPORT.runwayY },
    { x: AIRPORT.departureEndX, y: AIRPORT.runwayY },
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

export function getVehicleHomePos(type: string, index: number): Vec2 {
  if (type === 'fuel') {
    return { x: 34.4 + (index % 3) * 0.85, y: AIRPORT.serviceRoadY - (index >= 3 ? 0.55 : 0) };
  }
  return { x: 4.5 + (index % 4) * 0.78, y: AIRPORT.serviceRoadY - (index >= 4 ? 0.5 : 0) };
}

export function buildVehicleToStandPath(
  from: Vec2,
  stand: StandSpec,
  service: ServiceType
): Vec2[] {
  const offset = getServiceDockOffset(service);
  const dock: Vec2 = { x: stand.wx + offset.x, y: stand.wy + offset.y };
  return [
    { x: from.x, y: AIRPORT.serviceRoadY },
    { x: dock.x, y: AIRPORT.serviceRoadY },
    dock,
  ];
}

export function buildVehicleReturnPath(from: Vec2, home: Vec2): Vec2[] {
  return [
    { x: from.x, y: AIRPORT.serviceRoadY },
    { x: home.x, y: AIRPORT.serviceRoadY },
    home,
  ];
}
