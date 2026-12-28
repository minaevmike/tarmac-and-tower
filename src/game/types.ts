export type AircraftSize = 'XS' | 'S' | 'M' | 'L' | 'XL';

export type AirportId = 'INN' | 'SMV' | 'ZRH' | 'AMS' | 'JFK' | 'DXB';

export type RunwayConfigType = 'single' | 'crossing' | 'parallel';

export type BiomeType =
  | 'alpine'
  | 'swiss_snow'
  | 'swiss_hills'
  | 'dutch_polder'
  | 'coastal_city'
  | 'desert_skyline';

export type FacilityType =
  | 'baggage_claim'
  | 'duty_free'
  | 'toilets'
  | 'cafes'
  | 'taxis'
  | 'public_transport'
  | 'parking'
  | 'lounges';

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

export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'snow' | 'sandstorm';

export type WeatherMode = 'auto' | WeatherType;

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
  engineCount: 2 | 4;
  paxCapacity: number;
  payout: number;
  xp: number;
  turnaroundTarget: number; // seconds for cozy +20% on-time bonus
  serviceDuration: Record<ServiceType, number>; // base seconds
  hasCatering: boolean;
  scale: number; // visual multiplier
  wingSpan: number;
  length: number;
  isWidebody?: boolean;
  isRearEngine?: boolean;
  isDoubleDeck?: boolean;
  hasHump?: boolean;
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

export interface FacilitySpec {
  type: FacilityType;
  name: string;
  shortName: string;
  description: string;
  startLevel: number;
  maxLevel: number;
  baseCost: number;
  costMult: number;
  incomePerPax: number; // € per passenger per payout cycle per level
  capacityPerLevel: number;
  comfortPerLevel: number;
  baggageSpeedPerLevel?: number;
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
  outboundFlightNumber: string;
  airlineIata: string;
  aircraftId: string;
  size: AircraftSize;
  pax: number;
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
  servicedStandId?: string | null;
  runwayClearLanding: boolean;
  runwayClearTakeoff: boolean;

  // Servicing & Delay Penalties
  services: ServiceTask[];
  serviceTimer: number; // seconds elapsed while awaiting stand/servicing/takeoff
  turnaroundTarget: number;
  onTimeBonusLost: boolean;
  delaySeconds: number;
  delayPenaltyCash: number;
  delayPenaltyRel: number;
  delayWarnedMinor: boolean;
  delayWarnedSevere: boolean;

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
  terminalId: string;
  wx: number;
  wy: number;
  maxSize: AircraftSize;
  cost: number;
  unlockedByDefault: boolean;
  jetbridge: boolean; // starts with an air bridge installed
  airBridgeCost: number;
  heading: number;
  label: string;
}

export interface StandState extends StandSpec {
  unlocked: boolean;
  airBridgeInstalled: boolean;
  supervisorUnlocked: boolean;
  supervisorEnabled: boolean;
  occupiedBy: string | null;
  reservedBy: string | null;
  flightsHandled: number;
  revenueEarned: number;
}

export interface RunwayGeometry {
  labelA: string;
  labelB: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  halfWidth: number;
}

export interface TerminalSpec {
  id: string; // 'T1', 'T2', 'T3'
  name: string;
  shortLabel: string;
  signText: string;
  xStart: number;
  xEnd: number;
  accentColor: string;
  unlockCost: number;
  unlockedByDefault: boolean;
  capacityBonus: number;
  incomeBonusPct: number;
}

export interface TerminalState extends TerminalSpec {
  unlocked: boolean;
  standCount: number;
  unlockedStandCount: number;
}

export interface AirportConfig {
  id: AirportId;
  icao: string;
  name: string;
  shortName: string;
  country: string;
  biome: BiomeType;
  tagline: string;
  unlockCost: number;
  minLevel: number;
  payoutMult: number;
  maxAircraftSize: AircraftSize;
  runwayConfig: RunwayConfigType;
  landingRwyLabel: string;
  takeoffRwyLabel: string;
  landingRwy: RunwayGeometry;
  takeoffRwy: RunwayGeometry;
  taxiAlphaY: number;
  apronDepY: number;
  holdShortX: number;
  holdShortY: number;
  exitE1X: number;
  exitE2X: number;
  apronEntries: number[];
  serviceRoadY: number;
  touchdownX: number;
  weatherWeights: Partial<Record<WeatherType, number>>;
  terminals: TerminalSpec[];
  stands: StandSpec[];
  preferredSizes?: AircraftSize[];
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
  speed: number;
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

export interface AirportSaveState {
  terminalUnlocks?: Record<string, boolean>;
  standUnlocks: Record<string, boolean>;
  standAirBridges: Record<string, boolean>;
  standSupervisors: Record<string, { unlocked: boolean; enabled: boolean }>;
  standStats?: Record<string, { flightsHandled: number; revenueEarned: number }>;
  vehicleCounts: Record<VehicleType, number>;
  facilities: Record<FacilityType, number>;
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
  airlineContracts?: Record<string, number>; // 0=Standard, 1=Gold, 2=Platinum
  airlineStreaks?: Record<string, number>; // consecutive on-time flights
  currentAirportId: AirportId;
  unlockedAirports: AirportId[];
  airports: Partial<Record<AirportId, AirportSaveState>>;
  crewSpeedLevel: number;
  towerAssistantUnlocked: boolean;
  towerAssistantEnabled: boolean;
  timeMode: TimeMode;
  timeOfDay?: number;
  weatherMode?: WeatherMode;
  muted: boolean;
  // Legacy v1 fields (kept optional for clean migration)
  standUnlocks?: Record<string, boolean>;
  standSupervisors?: Record<string, { unlocked: boolean; enabled: boolean }>;
  vehicleCounts?: Record<VehicleType, number>;
}

export interface CameraState {
  x: number;
  y: number;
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
  timeOfDay: number;
  weather: WeatherType;
  weatherMode: WeatherMode;
  runwaySnow: number;
  runwaySnowClosed: boolean;
  snowplowActive: boolean;
  snowplowProgress: number;
  muted: boolean;

  currentAirportId: AirportId;
  airportName: string;
  airportShortName: string;
  airportIcao: string;
  unlockedAirports: AirportId[];
  runwayConfig: RunwayConfigType;
  landingRwyLabel: string;
  takeoffRwyLabel: string;
  landingRwyBusy: boolean;
  landingRwyOwnerLabel: string | null;
  takeoffRwyBusy: boolean;
  takeoffRwyOwnerLabel: string | null;

  // Legacy convenience aliases
  runwayOccupied: boolean;
  runwayOwnerLabel: string | null;

  // Passenger management
  passengersInTerminal: number;
  passengerCapacity: number;
  comfortPct: number;
  passiveIncomePerMin: number;
  facilities: Record<FacilityType, number>;

  crewSpeedLevel: number;
  towerAssistantUnlocked: boolean;
  towerAssistantEnabled: boolean;
  unlockedAirlines: string[];
  airlineLoyalty: Record<string, number>;
  airlineContracts: Record<string, number>;
  airlineStreaks: Record<string, number>;
  terminals: TerminalState[];
  stands: StandState[];
  flights: Flight[];
  selectedFlightId: string | null;
  selectedStandId: string | null;
  vehicleSummary: Record<VehicleType, { total: number; idle: number; busy: number }>;
  toasts: ToastMessage[];
  affordableCount: number;
}
