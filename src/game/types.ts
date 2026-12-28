export type AircraftSize = 'S' | 'M' | 'L';

export type ServiceType =
  | 'deboard'
  | 'baggage'
  | 'fuel'
  | 'catering'
  | 'board'
  | 'pushback';

export type VehicleType = 'bus' | 'baggage' | 'fuel' | 'catering' | 'pushback';

export type FlightState =
  | 'APPROACHING'
  | 'LANDING'
  | 'WAIT_STAND'
  | 'TAXI_IN'
  | 'SERVICING'
  | 'PUSHBACK'
  | 'TAXI_OUT'
  | 'HOLD_SHORT'
  | 'TAKEOFF';

export type TimeMode = 'auto' | 'day' | 'sunset' | 'night';

export type SimSpeed = 1 | 2 | 4;

export interface Vec2 {
  x: number;
  y: number;
}

export interface AircraftSpec {
  id: string;
  name: string;
  shortName: string;
  size: AircraftSize;
  engine: 'turboprop' | 'jet';
  payout: number;
  xp: number;
  turnaroundTarget: number; // seconds for cozy +20% on-time bonus
  serviceDuration: Record<ServiceType, number>; // base seconds
  hasCatering: boolean;
  scale: number; // visual multiplier
  wingSpan: number;
  length: number;
  isWidebody?: boolean;
}

export interface AirlineSpec {
  iata: string;
  name: string;
  callsign: string;
  primaryColor: string;
  secondaryColor: string;
  tailColor: string;
  textColor: string;
  unlockCost: number;
  minLevel: number;
  routes: string[];
  allowedAircraft: string[];
  isCargo?: boolean;
}

export interface ServiceTask {
  type: ServiceType;
  label: string;
  status: 'locked' | 'ready' | 'enroute' | 'active' | 'done';
  progress: number; // 0..1
  duration: number; // seconds
  elapsed: number;
  vehicleId: string | null;
  usesJetbridge: boolean;
}

export interface Flight {
  id: string;
  flightNumber: string;
  airlineIata: string;
  aircraftId: string;
  size: AircraftSize;
  origin: string;
  destination: string;
  isCargo: boolean;
  state: FlightState;

  // World position & orientation
  x: number;
  y: number;
  z: number; // altitude in world units (0 = ground)
  heading: number; // radians in world space
  speed: number;

  // Navigation
  waypoints: Vec2[];
  standId: string | null;
  runwayClearLanding: boolean;
  runwayClearTakeoff: boolean;

  // Servicing
  services: ServiceTask[];
  serviceTimer: number; // seconds elapsed since entering SERVICING
  turnaroundTarget: number;
  onTimeBonusLost: boolean;

  // Rewards
  basePayout: number;
  xpReward: number;

  // Visual helpers
  propAngle: number;
  approachTime: number;
  waitingAlert: boolean;
  bank: number; // roll angle (radians, + = right wing down)
  holdPhase: number; // holding circuit orbital phase (radians)
}

export interface StandSpec {
  id: string;
  wx: number;
  wy: number;
  maxSize: AircraftSize;
  cost: number;
  unlockedByDefault: boolean;
  jetbridge: boolean;
  heading: number; // parked heading (radians, facing north toward terminal = -Math.PI/2)
  label: string;
}

export interface StandState extends StandSpec {
  unlocked: boolean;
  supervisorUnlocked: boolean;
  supervisorEnabled: boolean;
  occupiedBy: string | null; // flight id
  reservedBy: string | null; // flight id pre-assigned
}

export interface VehicleSpec {
  type: VehicleType;
  name: string;
  shortName: string;
  color: string;
  accentColor: string;
  startCount: number;
  maxCount: number;
  baseCost: number;
  costStep: number;
  speed: number; // world units / sec
}

export interface Vehicle {
  id: string;
  type: VehicleType;
  state: 'idle' | 'to_stand' | 'working' | 'returning';
  x: number;
  y: number;
  heading: number;
  waypoints: Vec2[];
  targetFlightId: string | null;
  targetStandId: string | null;
  targetService: ServiceType | null;
  homeIndex: number;
}

export interface FloatingPopup {
  id: string;
  x: number;
  y: number;
  z: number;
  text: string;
  subText?: string;
  color: string;
  age: number;
  maxAge: number;
}

export interface SmokeParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  age: number;
  maxAge: number;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'warn';
  age: number;
  maxAge: number;
}

export interface SaveData {
  version: number;
  cash: number;
  xp: number;
  level: number;
  flightsCompleted: number;
  totalEarned: number;
  unlockedAirlines: string[];
  airlineLoyalty: Record<string, number>;
  standUnlocks: Record<string, boolean>;
  standSupervisors: Record<string, { unlocked: boolean; enabled: boolean }>;
  vehicleCounts: Record<VehicleType, number>;
  crewSpeedLevel: number;
  towerAssistantUnlocked: boolean;
  towerAssistantEnabled: boolean;
  timeMode: TimeMode;
  muted: boolean;
}

export interface CameraState {
  x: number; // world center x
  y: number; // world center y
  zoom: number;
}

export interface UISnapshot {
  cash: number;
  xp: number;
  level: number;
  xpForCurrentLevel: number;
  xpForNextLevel: number;
  flightsCompleted: number;
  totalEarned: number;
  paused: boolean;
  simSpeed: SimSpeed;
  timeMode: TimeMode;
  timeOfDay: number; // 0..1
  muted: boolean;
  runwayOccupied: boolean;
  runwayOwnerLabel: string | null;
  crewSpeedLevel: number;
  towerAssistantUnlocked: boolean;
  towerAssistantEnabled: boolean;
  unlockedAirlines: string[];
  airlineLoyalty: Record<string, number>;
  stands: StandState[];
  flights: Flight[];
  selectedFlightId: string | null;
  vehicleSummary: Record<VehicleType, { total: number; idle: number; busy: number }>;
  toasts: ToastMessage[];
  affordableCount: number;
}
