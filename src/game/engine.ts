import {
  AIRPORT_CONFIGS,
  AIRPORT_ORDER,
  buildApproachPath,
  buildLandingRolloutPath,
  buildPushbackPath,
  buildTakeoffPath,
  buildTaxiToHoldShortPath,
  buildTaxiToStandPath,
  buildVehicleReturnPath,
  buildVehicleToStandPath,
  buildWaitStandPath,
  chooseRunwayExitX,
  getVehicleHomePos,
} from './airports';
import { soundEngine } from './audio';
import {
  AIRCRAFT_SPECS,
  AIRLINE_CONTRACT_TIERS,
  AIRLINE_INVEST_GAIN,
  AIRLINE_MAP,
  AIRLINE_SPECS,
  CREW_SPEED_COSTS,
  CREW_SPEED_MAX_LEVEL,
  FACILITY_MAP,
  FACILITY_SPECS,
  SERVICE_META,
  STARTING_CASH,
  SUPERVISOR_COST,
  TOWER_ASSISTANT_COST,
  TOWER_ASSISTANT_MIN_LEVEL,
  VEHICLE_ORDER,
  VEHICLE_SPECS,
  canFitStand,
  getAirlineInvestCost,
  getAirlineLoyaltyTier,
  getCrewSpeedMultiplier,
  getDefaultFacilities,
  getFacilityUpgradeCost,
  getLevelFromXp,
  getVehiclePurchaseCost,
  getXpThresholdForLevel,
} from './data';
import { pickRealFlightSchedule } from './schedules';
import { clearSave, loadSave, writeSave } from './storage';
import type {
  AircraftSize,
  AirportConfig,
  AirportId,
  AirportSaveState,
  FacilityType,
  Flight,
  FloatingPopup,
  SaveData,
  ServiceTask,
  ServiceType,
  SimSpeed,
  SmokeParticle,
  StandState,
  TerminalState,
  TimeMode,
  ToastMessage,
  UISnapshot,
  Vehicle,
  VehicleType,
  WeatherMode,
  WeatherType,
} from './types';

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function lerpAngle(from: number, to: number, t: number): number {
  const diff = normalizeAngle(to - from);
  return from + diff * Math.min(1, t);
}

function clampBank(b: number): number {
  return Math.max(-0.42, Math.min(0.42, b));
}

let nextId = 1;
function uid(prefix: string): string {
  return `${prefix}_${nextId++}`;
}

export class GameEngine {
  public cash = STARTING_CASH;
  public xp = 0;
  public level = 1;
  public flightsCompleted = 0;
  public totalEarned = 0;
  public paused = false;
  public simSpeed: SimSpeed = 1;
  public timeMode: TimeMode = 'auto';
  public timeOfDay = 0.24;
  public weather: WeatherType = 'clear';
  public weatherMode: WeatherMode = 'auto';
  public runwaySnow = 0; // 0..100
  public snowplowActive = false;
  public snowplowProgress = 0; // 0..1
  private snowplowStartSnow = 0;
  private weatherTimer = 60;
  private snowWarn50 = false;
  private snowWarn80 = false;
  private plowSprayTimer = 0;
  public crewSpeedLevel = 1;
  public towerAssistantUnlocked = false;
  public towerAssistantEnabled = false;
  public unlockedAirlines: string[] = ['OS', 'LH'];
  public airlineLoyalty: Record<string, number> = { OS: 0, LH: 0 };
  public airlineContracts: Record<string, number> = {};
  public airlineStreaks: Record<string, number> = {};

  // Multi-airport progression
  public currentAirportId: AirportId = 'INN';
  public unlockedAirports: AirportId[] = ['INN'];
  public airportVersion = 1; // incremented on airport switch to trigger 3D rebuild
  private airportStates: Partial<Record<AirportId, AirportSaveState>> = {};

  // Active airport live state
  public terminals: TerminalState[] = [];
  public stands: StandState[] = [];
  public facilities: Record<FacilityType, number> = getDefaultFacilities();
  public flights: Flight[] = [];
  public vehicles: Vehicle[] = [];
  public popups: FloatingPopup[] = [];
  public particles: SmokeParticle[] = [];
  public toasts: ToastMessage[] = [];

  // Passenger economy
  public passengersInTerminal = 28;
  private paxIncomeTimer = 8.0;

  public selectedFlightId: string | null = null;
  public selectedStandId: string | null = null;
  public simTime = 0;

  private spawnTimer = 3.5;
  private saveTimer = 0;
  private supervisorTimer = 0;
  private towerTimer = 0;
  private onSnapshot?: (snap: UISnapshot) => void;
  private snapshotDirty = true;

  constructor(onSnapshot?: (snap: UISnapshot) => void) {
    this.onSnapshot = onSnapshot;
    this.hydrateFromSave();
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('preview');
      if (p && p in AIRPORT_CONFIGS) {
        const pid = p as AirportId;
        this.unlockedAirports = [...AIRPORT_ORDER];
        this.currentAirportId = pid;
        this.cash = 120000;
        this.xp = 45000;
        this.level = getLevelFromXp(this.xp);
      }
    }
    this.loadAirportState(this.currentAirportId);
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      const w = qs.get('weather') as WeatherType | null;
      if (w && (['clear', 'cloudy', 'rain', 'snow', 'sandstorm'] as WeatherType[]).includes(w)) {
        this.weatherMode = w;
        this.weather = w;
        if (w === 'snow') {
          const sParam = qs.get('snow');
          const parsed = sParam !== null ? Number(sParam) : NaN;
          this.runwaySnow = Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 68;
          this.snowWarn50 = this.runwaySnow >= 50;
          this.snowWarn80 = this.runwaySnow >= 80;
        }
      }
    }
    this.spawnInitialTraffic();
  }

  public getAirportConfig(): AirportConfig {
    return AIRPORT_CONFIGS[this.currentAirportId];
  }

  private getDefaultAirportSave(id: AirportId): AirportSaveState {
    const cfg = AIRPORT_CONFIGS[id];
    const terminalUnlocks: Record<string, boolean> = {};
    for (const t of cfg.terminals) {
      terminalUnlocks[t.id] = t.unlockedByDefault;
    }
    const standUnlocks: Record<string, boolean> = {};
    const standAirBridges: Record<string, boolean> = {};
    const standSupervisors: Record<string, { unlocked: boolean; enabled: boolean }> = {};
    for (const s of cfg.stands) {
      standUnlocks[s.id] = s.unlockedByDefault;
      standAirBridges[s.id] = s.jetbridge;
      standSupervisors[s.id] = { unlocked: false, enabled: false };
    }
    const vehicleCounts = {} as Record<VehicleType, number>;
    for (const type of VEHICLE_ORDER) {
      vehicleCounts[type] = VEHICLE_SPECS[type].startCount;
    }
    return {
      terminalUnlocks,
      standUnlocks,
      standAirBridges,
      standSupervisors,
      vehicleCounts,
      facilities: getDefaultFacilities(),
    };
  }

  private snapshotCurrentAirportState(): void {
    const terminalUnlocks: Record<string, boolean> = {};
    for (const t of this.terminals) {
      terminalUnlocks[t.id] = t.unlocked;
    }
    const standUnlocks: Record<string, boolean> = {};
    const standAirBridges: Record<string, boolean> = {};
    const standSupervisors: Record<string, { unlocked: boolean; enabled: boolean }> = {};
    const standStats: Record<string, { flightsHandled: number; revenueEarned: number }> = {};
    for (const s of this.stands) {
      standUnlocks[s.id] = s.unlocked;
      standAirBridges[s.id] = s.airBridgeInstalled;
      standSupervisors[s.id] = { unlocked: s.supervisorUnlocked, enabled: s.supervisorEnabled };
      standStats[s.id] = { flightsHandled: s.flightsHandled, revenueEarned: Math.round(s.revenueEarned) };
    }
    const vehicleCounts = {} as Record<VehicleType, number>;
    for (const type of VEHICLE_ORDER) {
      vehicleCounts[type] = this.vehicles.filter((v) => v.type === type).length;
    }
    this.airportStates[this.currentAirportId] = {
      terminalUnlocks,
      standUnlocks,
      standAirBridges,
      standSupervisors,
      standStats,
      vehicleCounts,
      facilities: { ...this.facilities },
    };
  }

  private loadAirportState(id: AirportId): void {
    this.currentAirportId = id;
    const cfg = AIRPORT_CONFIGS[id];
    const st = this.airportStates[id] ?? this.getDefaultAirportSave(id);
    this.airportStates[id] = st;

    this.stands = cfg.stands.map((s) => ({
      ...s,
      unlocked: Boolean(st.standUnlocks?.[s.id] ?? s.unlockedByDefault),
      airBridgeInstalled: Boolean(st.standAirBridges?.[s.id] ?? s.jetbridge),
      supervisorUnlocked: Boolean(st.standSupervisors?.[s.id]?.unlocked),
      supervisorEnabled: Boolean(st.standSupervisors?.[s.id]?.enabled),
      occupiedBy: null,
      reservedBy: null,
      flightsHandled: st.standStats?.[s.id]?.flightsHandled ?? 0,
      revenueEarned: st.standStats?.[s.id]?.revenueEarned ?? 0,
    }));

    this.terminals = cfg.terminals.map((t) => {
      const termStands = this.stands.filter((s) => s.terminalId === t.id);
      const anyUnlockedStand = termStands.some((s) => s.unlocked);
      return {
        ...t,
        unlocked: Boolean(st.terminalUnlocks?.[t.id] ?? t.unlockedByDefault) || anyUnlockedStand,
        standCount: termStands.length,
        unlockedStandCount: termStands.filter((s) => s.unlocked).length,
      };
    });

    const defaults = getDefaultFacilities();
    this.facilities = { ...defaults, ...(st.facilities ?? {}) };

    this.vehicles = [];
    for (const type of VEHICLE_ORDER) {
      const spec = VEHICLE_SPECS[type];
      const count = Math.min(spec.maxCount, Math.max(spec.startCount, st.vehicleCounts?.[type] ?? spec.startCount));
      for (let i = 0; i < count; i++) {
        this.vehicles.push(this.createVehicle(cfg, type, i));
      }
    }

    this.flights = [];
    this.popups = [];
    this.particles = [];
    this.selectedFlightId = null;
    this.selectedStandId = null;
    this.passengersInTerminal = Math.max(24, this.stands.filter((s) => s.unlocked).length * 22);
    this.paxIncomeTimer = 6.5;
    this.runwaySnow = 0;
    this.snowplowActive = false;
    this.snowplowProgress = 0;
    this.snowplowStartSnow = 0;
    this.snowWarn50 = false;
    this.snowWarn80 = false;
    this.plowSprayTimer = 0;
    this.weatherTimer = 55;
    if (this.weatherMode === 'auto') {
      this.weather = 'clear';
    } else if (!(this.weatherMode in cfg.weatherWeights)) {
      this.weatherMode = 'auto';
      this.weather = 'clear';
    } else {
      this.weather = this.weatherMode;
    }
    this.airportVersion++;
  }

  private createVehicle(cfg: AirportConfig, type: VehicleType, index: number): Vehicle {
    const home = getVehicleHomePos(cfg, type, index);
    return {
      id: uid(`v_${type}`),
      type,
      state: 'idle',
      x: home.x,
      y: home.y,
      heading: Math.PI * 0.5,
      waypoints: [],
      targetFlightId: null,
      targetStandId: null,
      targetService: null,
      homeIndex: index,
    };
  }

  private hydrateFromSave(): void {
    const save = loadSave();
    if (!save) return;

    this.cash = save.cash;
    this.xp = save.xp;
    this.level = getLevelFromXp(this.xp);
    this.flightsCompleted = save.flightsCompleted ?? 0;
    this.totalEarned = save.totalEarned ?? 0;
    this.unlockedAirlines =
      Array.isArray(save.unlockedAirlines) && save.unlockedAirlines.length > 0
        ? save.unlockedAirlines
        : ['OS', 'LH'];
    this.airlineLoyalty = save.airlineLoyalty ?? { OS: 0, LH: 0 };
    this.airlineContracts = save.airlineContracts ?? {};
    this.airlineStreaks = save.airlineStreaks ?? {};
    this.crewSpeedLevel = Math.min(CREW_SPEED_MAX_LEVEL, Math.max(1, save.crewSpeedLevel ?? 1));
    this.towerAssistantUnlocked = Boolean(save.towerAssistantUnlocked);
    this.towerAssistantEnabled = Boolean(save.towerAssistantEnabled);
    this.timeMode = save.timeMode ?? 'auto';
    if (typeof save.timeOfDay === 'number' && Number.isFinite(save.timeOfDay)) {
      this.timeOfDay = ((save.timeOfDay % 1) + 1) % 1;
    }
    this.weatherMode = save.weatherMode ?? 'auto';
    soundEngine.muted = Boolean(save.muted);

    if (save.version === 2) {
      this.unlockedAirports =
        Array.isArray(save.unlockedAirports) && save.unlockedAirports.length > 0
          ? save.unlockedAirports.filter((id) => id in AIRPORT_CONFIGS)
          : ['INN'];
      this.currentAirportId =
        save.currentAirportId && save.currentAirportId in AIRPORT_CONFIGS
          ? save.currentAirportId
          : 'INN';
      this.airportStates = save.airports ?? {};
    } else {
      // Seamless migration from v1 Innsbruck save
      this.unlockedAirports = ['INN'];
      this.currentAirportId = 'INN';
      const innState = this.getDefaultAirportSave('INN');
      if (save.standUnlocks) innState.standUnlocks = { ...innState.standUnlocks, ...save.standUnlocks };
      if (save.standSupervisors) {
        innState.standSupervisors = { ...innState.standSupervisors, ...save.standSupervisors };
      }
      if (save.vehicleCounts) {
        innState.vehicleCounts = { ...innState.vehicleCounts, ...save.vehicleCounts };
      }
      this.airportStates = { INN: innState };
    }
  }

  public saveGame(): void {
    if (import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('preview')) {
      return;
    }
    this.snapshotCurrentAirportState();
    const data: SaveData = {
      version: 2,
      cash: Math.round(this.cash),
      xp: Math.round(this.xp),
      level: this.level,
      flightsCompleted: this.flightsCompleted,
      totalEarned: Math.round(this.totalEarned),
      unlockedAirlines: [...this.unlockedAirlines],
      airlineLoyalty: { ...this.airlineLoyalty },
      airlineContracts: { ...this.airlineContracts },
      airlineStreaks: { ...this.airlineStreaks },
      currentAirportId: this.currentAirportId,
      unlockedAirports: [...this.unlockedAirports],
      airports: { ...this.airportStates },
      crewSpeedLevel: this.crewSpeedLevel,
      towerAssistantUnlocked: this.towerAssistantUnlocked,
      towerAssistantEnabled: this.towerAssistantEnabled,
      timeMode: this.timeMode,
      timeOfDay: this.timeOfDay,
      weatherMode: this.weatherMode,
      muted: soundEngine.muted,
    };
    writeSave(data);
  }

  public resetSave(): void {
    clearSave();
    this.cash = STARTING_CASH;
    this.xp = 0;
    this.level = 1;
    this.flightsCompleted = 0;
    this.totalEarned = 0;
    this.paused = false;
    this.simSpeed = 1;
    this.crewSpeedLevel = 1;
    this.towerAssistantUnlocked = false;
    this.towerAssistantEnabled = false;
    this.weatherMode = 'auto';
    this.weather = 'clear';
    this.unlockedAirlines = ['OS', 'LH'];
    this.airlineLoyalty = { OS: 0, LH: 0 };
    this.airlineContracts = {};
    this.airlineStreaks = {};
    this.unlockedAirports = ['INN'];
    this.airportStates = {};
    this.toasts = [];
    this.loadAirportState('INN');
    this.spawnInitialTraffic();
    this.pushToast('Airport progress reset to a fresh Innsbruck day.', 'info');
    this.markDirty();
  }

  private spawnInitialTraffic(): void {
    const cfg = this.getAirportConfig();
    const defaultAirline = cfg.id === 'SMV' ? 'LX' : cfg.id === 'DXB' ? 'EK' : cfg.id === 'AMS' ? 'KL' : cfg.id === 'JFK' ? 'DL' : 'OS';
    const useAirline = this.unlockedAirlines.includes(defaultAirline) ? defaultAirline : this.unlockedAirlines[0];
    const defaultAircraft =
      cfg.id === 'SMV'
        ? 'pc24'
        : cfg.id === 'DXB'
          ? 'b789'
          : cfg.id === 'JFK'
            ? 'a320n'
            : cfg.id === 'ZRH'
              ? 'e190'
              : 'dh8d';

    const f1 = this.createFlight(useAirline, defaultAircraft);
    const holdCx = -9.5;
    const holdCy = cfg.landingRwy.startY + 4.4;
    const holdRx = 7.6;
    const holdRy = 4.4;
    f1.holdPhase = -Math.PI * 0.72;
    f1.x = holdCx + Math.cos(f1.holdPhase) * holdRx;
    f1.y = holdCy + Math.sin(f1.holdPhase) * holdRy;
    f1.z = 3.6;
    f1.heading = Math.atan2(Math.cos(f1.holdPhase) * holdRy, -Math.sin(f1.holdPhase) * holdRx);
    f1.bank = 0.28;
    f1.waypoints = buildApproachPath(cfg);
    this.flights.push(f1);
    this.selectedFlightId = f1.id;
    this.spawnTimer = 8.0;
  }

  private createFlight(forceAirline?: string, forceAircraft?: string): Flight {
    const cfg = this.getAirportConfig();
    const unlockedStands = this.stands.filter((s) => s.unlocked);
    const sizeOrder: AircraftSize[] = ['XS', 'S', 'M', 'L', 'XL'];
    let maxUnlockedSize: AircraftSize = 'S';
    for (const s of unlockedStands) {
      if (sizeOrder.indexOf(s.maxSize) > sizeOrder.indexOf(maxUnlockedSize)) {
        maxUnlockedSize = s.maxSize;
      }
    }

    let airlineIata = forceAirline;
    if (!airlineIata) {
      const candidates = this.unlockedAirlines.filter((iata) => {
        const spec = AIRLINE_MAP[iata];
        if (!spec) return false;
        return spec.allowedAircraft.some((aid) => canFitStand(AIRCRAFT_SPECS[aid].size, maxUnlockedSize));
      });
      if (candidates.length > 0) {
        // Weight airline arrival frequency by Relationship Tier + Contract Level
        const weighted = candidates.map((iata) => {
          const tierInfo = getAirlineLoyaltyTier(this.airlineLoyalty[iata] ?? 0);
          const cLv = this.airlineContracts[iata] ?? 0;
          const cMult = AIRLINE_CONTRACT_TIERS[cLv]?.trafficMult ?? 1.0;
          return { iata, w: tierInfo.trafficWeight * cMult };
        });
        const totalW = weighted.reduce((acc, item) => acc + item.w, 0);
        let pick = Math.random() * totalW;
        airlineIata = weighted[0].iata;
        for (const item of weighted) {
          pick -= item.w;
          if (pick <= 0) {
            airlineIata = item.iata;
            break;
          }
        }
      } else {
        airlineIata = 'OS';
      }
    }

    const airline = AIRLINE_MAP[airlineIata] ?? AIRLINE_SPECS[0];
    let aircraftId = forceAircraft;
    if (!aircraftId || !AIRCRAFT_SPECS[aircraftId] || !canFitStand(AIRCRAFT_SPECS[aircraftId].size, maxUnlockedSize)) {
      const compatible = airline.allowedAircraft.filter((aid) =>
        canFitStand(AIRCRAFT_SPECS[aid].size, maxUnlockedSize)
      );
      if (compatible.length > 0) {
        // Favor larger iconic planes slightly on bigger hubs
        const preferred = cfg.preferredSizes
          ? compatible.filter((aid) => cfg.preferredSizes!.includes(AIRCRAFT_SPECS[aid].size))
          : compatible;
        const pool = preferred.length > 0 ? preferred : compatible;
        aircraftId = pool[Math.floor(Math.random() * pool.length)];
      } else {
        aircraftId = maxUnlockedSize === 'XS' ? 'pc24' : 'dh8d';
      }
    }

    const aircraft = AIRCRAFT_SPECS[aircraftId];
    const activeNums = new Set(this.flights.map((fl) => fl.flightNumber));
    const sched = pickRealFlightSchedule(cfg.id, airline.iata, activeNums, airline.routes);
    const origin = sched.origin;
    const loyalty = this.airlineLoyalty[airline.iata] ?? 0;
    const tierInfo = getAirlineLoyaltyTier(loyalty);
    const cLv = this.airlineContracts[airline.iata] ?? 0;
    const contractBonusPct = AIRLINE_CONTRACT_TIERS[cLv]?.bonusPct ?? 0;
    const cargoBonus = airline.isCargo ? 1.15 : 1.0;
    const loadFactor = 0.72 + Math.random() * 0.24;
    const pax = airline.isCargo ? 0 : Math.max(4, Math.round(aircraft.paxCapacity * loadFactor));

    return {
      id: uid('flt'),
      flightNumber: sched.inbound,
      outboundFlightNumber: sched.outbound,
      airlineIata: airline.iata,
      aircraftId: aircraft.id,
      size: aircraft.size,
      pax,
      origin,
      destination: origin,
      isCargo: Boolean(airline.isCargo),
      state: 'APPROACHING',
      x: -16.0,
      y: cfg.landingRwy.startY + 4.4,
      z: 3.8,
      heading: 0,
      speed: 2.25,
      waypoints: buildApproachPath(cfg),
      standId: null,
      runwayClearLanding: false,
      runwayClearTakeoff: false,
      services: [],
      serviceTimer: 0,
      turnaroundTarget: aircraft.turnaroundTarget + tierInfo.slaGraceSec,
      onTimeBonusLost: false,
      delaySeconds: 0,
      delayPenaltyCash: 0,
      delayPenaltyRel: 0,
      delayWarnedMinor: false,
      delayWarnedSevere: false,
      basePayout: Math.round(
        aircraft.payout * cfg.payoutMult * cargoBonus * (1 + (tierInfo.bonusPct + contractBonusPct) / 100)
      ),
      xpReward: Math.round(aircraft.xp * (0.9 + cfg.payoutMult * 0.2)),
      propAngle: 0,
      approachTime: 0,
      waitingAlert: false,
      bank: 0,
      holdPhase: this.pickHoldPhase(),
    };
  }

  private pickHoldPhase(): number {
    const phases = this.flights
      .filter((fl) => fl.state === 'APPROACHING')
      .map((fl) => ((fl.holdPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2))
      .sort((a, b) => a - b);
    if (phases.length === 0) return -Math.PI * 0.65;
    let bestGap = -1;
    let bestMid = phases[0] + Math.PI;
    for (let i = 0; i < phases.length; i++) {
      const a = phases[i];
      const b = i === phases.length - 1 ? phases[0] + Math.PI * 2 : phases[i + 1];
      const gap = b - a;
      if (gap > bestGap) {
        bestGap = gap;
        bestMid = a + gap * 0.5;
      }
    }
    return bestMid;
  }

  public isSnapshotDirty(): boolean {
    return this.snapshotDirty;
  }

  public getEffectiveTimeOfDay(): number {
    switch (this.timeMode) {
      case 'day':
        return 0.28;
      case 'sunset':
        return 0.58;
      case 'night':
        return 0.82;
      case 'auto':
      default:
        return this.timeOfDay;
    }
  }

  public isLandingRunwayOccupied(): { occupied: boolean; owner: Flight | null; label: string | null } {
    const cfg = this.getAirportConfig();
    const owner =
      this.flights.find((f) =>
        cfg.runwayConfig === 'parallel'
          ? f.state === 'LANDING'
          : f.state === 'LANDING' || f.state === 'TAKEOFF'
      ) ?? null;
    if (owner) return { occupied: true, owner, label: owner.flightNumber };
    if (this.snowplowActive) return { occupied: true, owner: null, label: 'PLOWS' };
    if (this.runwaySnow >= 80) return { occupied: true, owner: null, label: 'SNOW' };
    return { occupied: false, owner: null, label: null };
  }

  public isTakeoffRunwayOccupied(): { occupied: boolean; owner: Flight | null; label: string | null } {
    const cfg = this.getAirportConfig();
    const owner =
      this.flights.find((f) =>
        cfg.runwayConfig === 'parallel'
          ? f.state === 'TAKEOFF'
          : f.state === 'LANDING' || f.state === 'TAKEOFF'
      ) ?? null;
    if (owner) return { occupied: true, owner, label: owner.flightNumber };
    if (this.snowplowActive) return { occupied: true, owner: null, label: 'PLOWS' };
    if (this.runwaySnow >= 80) return { occupied: true, owner: null, label: 'SNOW' };
    return { occupied: false, owner: null, label: null };
  }

  public isRunwayOccupied(): { occupied: boolean; owner: Flight | null; label: string | null } {
    return this.isLandingRunwayOccupied();
  }

  public getPassengerCapacity(): number {
    let cap = 120;
    for (const spec of FACILITY_SPECS) {
      cap += (this.facilities[spec.type] ?? 0) * spec.capacityPerLevel;
    }
    for (const t of this.terminals) {
      if (t.unlocked) cap += t.capacityBonus;
    }
    return cap;
  }

  public getComfortPct(): number {
    const cap = this.getPassengerCapacity();
    let baseComfort = 68;
    for (const spec of FACILITY_SPECS) {
      baseComfort += (this.facilities[spec.type] ?? 0) * spec.comfortPerLevel;
    }
    const crowdPenalty =
      this.passengersInTerminal > cap
        ? Math.min(35, Math.round(((this.passengersInTerminal - cap) / Math.max(1, cap)) * 55))
        : 0;
    return Math.max(45, Math.min(100, baseComfort - crowdPenalty));
  }

  public getPassiveIncomePerCycle(): number {
    const comfortFactor = 0.65 + (this.getComfortPct() / 100) * 0.55;
    let rate = 0;
    for (const spec of FACILITY_SPECS) {
      rate += (this.facilities[spec.type] ?? 0) * spec.incomePerPax;
    }
    // VIP lounge bonus at Samedan / Dubai
    const cfg = this.getAirportConfig();
    const termBonusPct = this.terminals.reduce(
      (acc, t) => acc + (t.unlocked ? t.incomeBonusPct : 0),
      0
    );
    return Math.round(rate * this.passengersInTerminal * comfortFactor * cfg.payoutMult * (1 + termBonusPct / 100));
  }

  public tick(realDt: number): void {
    const clampedRealDt = Math.min(realDt, 0.05);
    this.updatePopupsAndToasts(clampedRealDt);

    if (this.paused) {
      if (this.snapshotDirty) this.emitSnapshot();
      return;
    }

    const dt = clampedRealDt * this.simSpeed;
    this.simTime += dt;

    if (this.timeMode === 'auto') {
      this.timeOfDay = (this.timeOfDay + dt * 0.0018) % 1;
    }

    this.updateSpawner(dt);
    this.updateWeather(dt);
    this.updateFlights(dt);
    this.updateVehicles(dt);
    this.updatePassengers(dt);
    this.updateAutomation(dt);

    this.saveTimer += clampedRealDt;
    if (this.saveTimer >= 5.0) {
      this.saveTimer = 0;
      this.saveGame();
    }

    this.snapshotDirty = true;
  }

  private updatePassengers(dt: number): void {
    // Anchor terminal population gently to active parked/ground traffic so airport feels vibrant
    const activeStandPax = this.flights
      .filter((f) => f.state === 'SERVICING' || f.state === 'TAXI_IN' || f.state === 'WAIT_STAND')
      .reduce((acc, f) => acc + (f.isCargo ? 0 : Math.round(f.pax * 0.55)), 0);
    const unlockedCount = this.stands.filter((s) => s.unlocked).length;
    const targetPax = Math.max(20 + unlockedCount * 12, activeStandPax + 18 + (this.facilities.public_transport ?? 0) * 14);
    this.passengersInTerminal += (targetPax - this.passengersInTerminal) * Math.min(1, dt * 0.14);

    // Periodic cozy terminal revenue (Duty Free, Cafes, Taxis, Parking, Lounges)
    this.paxIncomeTimer -= dt;
    if (this.paxIncomeTimer <= 0) {
      this.paxIncomeTimer = 8.0;
      const income = this.getPassiveIncomePerCycle();
      if (income > 0) {
        this.cash += income;
        this.totalEarned += income;
        this.popups.push({
          id: uid('pop'),
          x: 20.8,
          y: 5.4,
          z: 2.8,
          text: `+€${income.toLocaleString()}`,
          subText: 'TERMINAL SHOPS',
          color: '#7dd3fc',
          age: 0,
          maxAge: 2.2,
        });
      }
    }
  }

  public emitSnapshot(): void {
    this.snapshotDirty = false;
    if (!this.onSnapshot) return;
    const cfg = this.getAirportConfig();
    const lRwy = this.isLandingRunwayOccupied();
    const tRwy = this.isTakeoffRunwayOccupied();
    const vehicleSummary = {} as Record<VehicleType, { total: number; idle: number; busy: number }>;
    for (const type of VEHICLE_ORDER) {
      const list = this.vehicles.filter((v) => v.type === type);
      const idle = list.filter((v) => v.state === 'idle').length;
      vehicleSummary[type] = { total: list.length, idle, busy: list.length - idle };
    }

    const cycleIncome = this.getPassiveIncomePerCycle();

    this.onSnapshot({
      cash: Math.round(this.cash),
      xp: Math.round(this.xp),
      level: this.level,
      xpForCurrentLevel: getXpThresholdForLevel(this.level),
      xpForNextLevel: getXpThresholdForLevel(this.level + 1),
      flightsCompleted: this.flightsCompleted,
      totalEarned: Math.round(this.totalEarned),
      paused: this.paused,
      simSpeed: this.simSpeed,
      timeMode: this.timeMode,
      timeOfDay: this.getEffectiveTimeOfDay(),
      weather: this.weather,
      weatherMode: this.weatherMode,
      runwaySnow: Math.round(this.runwaySnow),
      runwaySnowClosed: this.runwaySnow >= 80,
      snowplowActive: this.snowplowActive,
      snowplowProgress: this.snowplowProgress,
      muted: soundEngine.muted,
      currentAirportId: this.currentAirportId,
      airportName: cfg.name,
      airportShortName: cfg.shortName,
      airportIcao: cfg.icao,
      unlockedAirports: [...this.unlockedAirports],
      runwayConfig: cfg.runwayConfig,
      landingRwyLabel: cfg.landingRwyLabel,
      takeoffRwyLabel: cfg.takeoffRwyLabel,
      landingRwyBusy: lRwy.occupied,
      landingRwyOwnerLabel: lRwy.label,
      takeoffRwyBusy: tRwy.occupied,
      takeoffRwyOwnerLabel: tRwy.label,
      runwayOccupied: lRwy.occupied,
      runwayOwnerLabel: lRwy.label,
      passengersInTerminal: Math.round(this.passengersInTerminal),
      passengerCapacity: this.getPassengerCapacity(),
      comfortPct: this.getComfortPct(),
      passiveIncomePerMin: Math.round(cycleIncome * (60 / 8)),
      facilities: { ...this.facilities },
      crewSpeedLevel: this.crewSpeedLevel,
      towerAssistantUnlocked: this.towerAssistantUnlocked,
      towerAssistantEnabled: this.towerAssistantEnabled,
      unlockedAirlines: [...this.unlockedAirlines],
      airlineLoyalty: { ...this.airlineLoyalty },
      airlineContracts: { ...this.airlineContracts },
      airlineStreaks: { ...this.airlineStreaks },
      terminals: this.terminals.map((t) => {
        const termStands = this.stands.filter((s) => s.terminalId === t.id);
        return {
          ...t,
          standCount: termStands.length,
          unlockedStandCount: termStands.filter((s) => s.unlocked).length,
        };
      }),
      stands: this.stands.map((s) => ({ ...s })),
      flights: this.flights.map((f) => ({
        ...f,
        services: f.services.map((t) => ({ ...t })),
      })),
      selectedFlightId: this.selectedFlightId,
      selectedStandId: this.selectedStandId,
      vehicleSummary,
      toasts: this.toasts.map((t) => ({ ...t })),
      affordableCount: this.countAffordableUpgrades(),
    });
  }

  private countAffordableUpgrades(): number {
    let count = 0;
    for (const t of this.terminals) {
      if (!t.unlocked && this.cash >= t.unlockCost) count++;
    }
    for (const s of this.stands) {
      const parentTerm = this.terminals.find((t) => t.id === s.terminalId);
      if (!s.unlocked && (!parentTerm || parentTerm.unlocked) && this.cash >= s.cost) count++;
    }
    for (const f of FACILITY_SPECS) {
      const lv = this.facilities[f.type] ?? 0;
      if (lv < f.maxLevel && this.cash >= getFacilityUpgradeCost(f.type, lv)) count++;
    }
    for (const type of VEHICLE_ORDER) {
      const spec = VEHICLE_SPECS[type];
      const cur = this.vehicles.filter((v) => v.type === type).length;
      if (cur < spec.maxCount && this.cash >= getVehiclePurchaseCost(type, cur)) count++;
    }
    for (const id of AIRPORT_ORDER) {
      const cfg = AIRPORT_CONFIGS[id];
      if (!this.unlockedAirports.includes(id) && this.level >= cfg.minLevel && this.cash >= cfg.unlockCost) {
        count++;
      }
    }
    if (this.crewSpeedLevel < CREW_SPEED_MAX_LEVEL && this.cash >= CREW_SPEED_COSTS[this.crewSpeedLevel]) {
      count++;
    }
    for (const iata of this.unlockedAirlines) {
      const pts = this.airlineLoyalty[iata] ?? 0;
      const tierInfo = getAirlineLoyaltyTier(pts);
      const cLv = this.airlineContracts[iata] ?? 0;
      if (cLv < AIRLINE_CONTRACT_TIERS.length - 1) {
        const nextC = AIRLINE_CONTRACT_TIERS[cLv + 1];
        if (tierInfo.tier >= nextC.minTier && this.cash >= nextC.cost) count++;
      }
    }
    return count;
  }

  private markDirty(): void {
    this.snapshotDirty = true;
    this.emitSnapshot();
  }

  private updateSpawner(dt: number): void {
    const unlockedCount = this.stands.filter((s) => s.unlocked).length;
    const maxFlights = Math.min(unlockedCount + 3, 10);
    const approachingCount = this.flights.filter((f) => f.state === 'APPROACHING').length;
    if (this.flights.length >= maxFlights || approachingCount >= 3) return;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const f = this.createFlight();
      this.flights.push(f);
      if (!this.selectedFlightId) {
        this.selectedFlightId = f.id;
      }
      this.spawnTimer = Math.max(8.5, 18 - unlockedCount * 1.2) + Math.random() * 4;
      this.pushToast(`${f.flightNumber} inbound from ${f.origin}`, 'info');
    }
  }

  private updateFlights(dt: number): void {
    const cfg = this.getAirportConfig();
    const toRemove: string[] = [];

    for (const f of this.flights) {
      f.propAngle += dt * (f.state === 'SERVICING' ? 0.5 : 22);

      switch (f.state) {
        case 'APPROACHING': {
          f.approachTime += dt;
          if (f.runwayClearLanding && !this.isLandingRunwayOccupied().occupied) {
            this.beginLandingIntercept(f);
            soundEngine.playAtcClear();
            break;
          }
          const qIdx = this.getApproachQueueIndex(f);
          const holdCx = -9.5;
          const holdCy = cfg.landingRwy.startY + 4.4;
          const holdRx = 7.6;
          const holdRy = 4.4;
          let omega = 0.48;
          const myPhase = ((f.holdPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          for (const other of this.flights) {
            if (other.id === f.id || other.state !== 'APPROACHING') continue;
            const oPhase = ((other.holdPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            const ahead = ((oPhase - myPhase) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
            if (ahead > 0 && ahead < 0.75) {
              omega *= 0.72;
              break;
            }
          }
          f.holdPhase += dt * omega;

          const tx = holdCx + Math.cos(f.holdPhase) * holdRx;
          const ty = holdCy + Math.sin(f.holdPhase) * holdRy;
          const tz = 3.8 + qIdx * 0.95;

          const vx = -Math.sin(f.holdPhase) * holdRx * omega;
          const vy = Math.cos(f.holdPhase) * holdRy * omega;
          const targetHeading = Math.atan2(vy, vx);

          const blend = Math.min(1, dt * 2.8);
          f.x += (tx - f.x) * blend;
          f.y += (ty - f.y) * blend;
          f.z += (tz - f.z) * Math.min(1, dt * 1.8);
          f.heading = lerpAngle(f.heading, targetHeading, dt * 4.5);
          const targetBank = 0.28 + Math.min(0.1, Math.abs(Math.cos(f.holdPhase)) * 0.08);
          f.bank += (targetBank - f.bank) * Math.min(1, dt * 3.5);
          f.waitingAlert = true;
          break;
        }

        case 'LANDING': {
          const target = f.waypoints[0];
          if (!target) {
            const stand = f.standId ? this.stands.find((s) => s.id === f.standId) : null;
            const exitX = chooseRunwayExitX(cfg, f.size, stand?.wx);
            f.waypoints = buildLandingRolloutPath(cfg, exitX);
            break;
          }
          const dx = target.x - f.x;
          const dy = target.y - f.y;
          const dist = Math.hypot(dx, dy);

          if (f.z > 0.01 || (f.waypoints.length > 1 && f.x < cfg.touchdownX - 0.5)) {
            const finalWp = f.waypoints[f.waypoints.length - 1];
            let remDist = dist;
            for (let i = 0; i < f.waypoints.length - 1; i++) {
              remDist += Math.hypot(
                f.waypoints[i + 1].x - f.waypoints[i].x,
                f.waypoints[i + 1].y - f.waypoints[i].y
              );
            }
            const glideSpeed = 5.4;
            const targetH = Math.atan2(dy, dx);
            const hDiff = normalizeAngle(targetH - f.heading);
            f.heading = lerpAngle(f.heading, targetH, dt * 4.2);
            f.bank += (clampBank(-hDiff * 0.9) - f.bank) * Math.min(1, dt * 4.5);

            const step = glideSpeed * dt;
            if (dist <= step + 0.35 && f.waypoints.length > 1) {
              f.x = target.x;
              f.y = target.y;
              f.waypoints.shift();
            } else {
              f.x += (dx / Math.max(0.001, dist)) * step;
              f.y += (dy / Math.max(0.001, dist)) * step;
            }

            const targetZ = Math.min(4.2, Math.max(0, (remDist / 23.0) * 3.6));
            f.z += (targetZ - f.z) * Math.min(1, dt * 4.0);

            const distToTD = Math.hypot(finalWp.x - f.x, finalWp.y - f.y);
            if (distToTD < 0.55 || (f.x >= cfg.touchdownX && Math.abs(f.y - cfg.landingRwy.startY) < 1.1)) {
              f.z = 0;
              f.y = cfg.landingRwy.startY;
              f.heading = 0;
              f.bank = 0;
              this.spawnTouchdownSmoke(f.x, f.y);
              const stand = f.standId ? this.stands.find((s) => s.id === f.standId) : null;
              const exitX = chooseRunwayExitX(cfg, f.size, stand?.wx);
              f.waypoints = buildLandingRolloutPath(cfg, exitX);
              f.speed = 6.2;
            }
          } else {
            f.bank += (0 - f.bank) * Math.min(1, dt * 6);
            const onRunway = f.y >= cfg.landingRwy.startY - 0.65;
            const desiredSpeed = onRunway ? Math.max(2.6, f.speed - dt * 1.45) : 2.35;
            f.speed = desiredSpeed;
            if (dist <= f.speed * dt + 0.08) {
              f.x = target.x;
              f.y = target.y;
              f.waypoints.shift();
              if (f.waypoints.length === 0) {
                if (f.standId) {
                  const stand = this.stands.find((s) => s.id === f.standId);
                  if (stand) {
                    f.state = 'TAXI_IN';
                    f.waitingAlert = false;
                    f.waypoints = buildTaxiToStandPath(cfg, f.x, f.y, stand);
                    break;
                  }
                }
                f.state = 'WAIT_STAND';
                f.waitingAlert = true;
                f.waypoints = buildWaitStandPath(cfg, f.x, f.y);
                this.pushToast(`${f.flightNumber} vacated runway — assign a stand`, 'info');
              }
            } else {
              f.x += (dx / dist) * f.speed * dt;
              f.y += (dy / dist) * f.speed * dt;
              f.heading = lerpAngle(f.heading, Math.atan2(dy, dx), dt * 7);
            }
          }
          break;
        }

        case 'WAIT_STAND': {
          f.bank = 0;
          this.updateDelayPenalty(f, dt);
          this.moveAlongGroundWaypoints(f, 2.0, dt, false);
          f.waitingAlert = true;
          break;
        }

        case 'TAXI_IN': {
          f.bank = 0;
          const arrived = this.moveAlongGroundWaypoints(f, 2.45, dt, true);
          if (arrived) {
            const stand = this.stands.find((s) => s.id === f.standId);
            if (stand) {
              f.x = stand.wx;
              f.y = stand.wy;
              f.heading = stand.heading;
              stand.occupiedBy = f.id;
              stand.reservedBy = null;
              this.beginServicing(f, stand);
            }
          }
          break;
        }

        case 'SERVICING': {
          this.updateServicing(f, dt);
          break;
        }

        case 'PUSHBACK': {
          const target = f.waypoints[0];
          if (!target) {
            f.state = 'TAXI_OUT';
            f.heading = Math.PI;
            f.waypoints = buildTaxiToHoldShortPath(cfg, f.x);
            break;
          }
          const dx = target.x - f.x;
          const dy = target.y - f.y;
          const dist = Math.hypot(dx, dy);
          const pushSpeed = 1.25;
          if (dist <= pushSpeed * dt + 0.05) {
            f.x = target.x;
            f.y = target.y;
            f.waypoints.shift();
            if (f.waypoints.length === 0) {
              const stand = this.stands.find((s) => s.id === f.standId);
              if (stand && stand.occupiedBy === f.id) {
                stand.occupiedBy = null;
              }
              f.standId = null;
              f.state = 'TAXI_OUT';
              f.heading = Math.PI;
              f.waypoints = buildTaxiToHoldShortPath(cfg, f.x);
              this.pushToast(`${f.flightNumber} taxiing to Runway ${cfg.takeoffRwyLabel}`, 'info');
            }
          } else {
            f.x += (dx / dist) * pushSpeed * dt;
            f.y += (dy / dist) * pushSpeed * dt;
            const targetH = f.waypoints.length === 2 ? -Math.PI * 0.5 : Math.PI;
            f.heading = lerpAngle(f.heading, targetH, dt * 2.1);
          }
          break;
        }

        case 'TAXI_OUT': {
          const arrived = this.moveAlongGroundWaypoints(f, 2.55, dt, true);
          if (arrived) {
            f.state = 'HOLD_SHORT';
            f.heading = Math.PI * 0.5;
            f.waitingAlert = true;
            this.pushToast(`${f.flightNumber} ready at RWY ${cfg.takeoffRwyLabel}`, 'info');
          }
          break;
        }

        case 'HOLD_SHORT': {
          f.waitingAlert = true;
          this.updateDelayPenalty(f, dt);
          break;
        }

        case 'TAKEOFF': {
          f.bank = 0;
          const target = f.waypoints[0];
          if (!target) {
            this.completeFlight(f);
            toRemove.push(f.id);
            break;
          }
          const dx = target.x - f.x;
          const dy = target.y - f.y;
          const dist = Math.hypot(dx, dy);

          if (f.waypoints.length >= 3) {
            f.speed = 2.6;
          } else if (f.waypoints.length === 2) {
            f.speed = Math.min(10.5, f.speed + dt * 3.8);
          } else {
            f.speed = Math.min(11.8, f.speed + dt * 2.4);
            f.z += dt * 1.45;
          }

          if (dist <= f.speed * dt + 0.15) {
            f.x = target.x;
            f.y = target.y;
            f.waypoints.shift();
          } else {
            f.x += (dx / dist) * f.speed * dt;
            f.y += (dy / dist) * f.speed * dt;
            f.heading = lerpAngle(f.heading, Math.atan2(dy, dx), dt * 6);
          }
          break;
        }
      }
    }

    if (toRemove.length > 0) {
      this.flights = this.flights.filter((f) => !toRemove.includes(f.id));
      if (this.selectedFlightId && toRemove.includes(this.selectedFlightId)) {
        this.selectedFlightId = null;
      }
    }
  }

  private getApproachQueueIndex(flight: Flight): number {
    const approaching = this.flights.filter((f) => f.state === 'APPROACHING');
    return Math.max(0, approaching.indexOf(flight));
  }

  private moveAlongGroundWaypoints(
    f: Flight,
    baseSpeed: number,
    dt: number,
    checkYield: boolean
  ): boolean {
    const target = f.waypoints[0];
    if (!target) return true;

    const dx = target.x - f.x;
    const dy = target.y - f.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.08) {
      f.x = target.x;
      f.y = target.y;
      f.waypoints.shift();
      return f.waypoints.length === 0;
    }

    const dirX = dx / dist;
    const dirY = dy / dist;

    if (checkYield) {
      for (const other of this.flights) {
        if (other.id === f.id) continue;
        if (
          other.state !== 'TAXI_IN' &&
          other.state !== 'TAXI_OUT' &&
          other.state !== 'WAIT_STAND' &&
          other.state !== 'HOLD_SHORT' &&
          other.state !== 'PUSHBACK'
        ) {
          continue;
        }
        const ox = other.x - f.x;
        const oy = other.y - f.y;
        const oDist = Math.hypot(ox, oy);
        const dot = ox * dirX + oy * dirY;
        if (oDist < 2.9 && dot > 0.35) {
          const otherDirDot = Math.cos(other.heading) * dirX + Math.sin(other.heading) * dirY;
          // Break symmetry deterministically on rare head-on Taxiway Alpha encounters
          if (otherDirDot > -0.45 || f.id > other.id) {
            return false;
          }
        }
      }
    }

    const step = baseSpeed * dt;
    if (dist <= step) {
      f.x = target.x;
      f.y = target.y;
      f.waypoints.shift();
    } else {
      f.x += dirX * step;
      f.y += dirY * step;
    }
    f.heading = lerpAngle(f.heading, Math.atan2(dirY, dirX), dt * 6.5);
    return f.waypoints.length === 0;
  }

  private beginServicing(f: Flight, stand: StandState): void {
    const spec = AIRCRAFT_SPECS[f.aircraftId];
    const cLv = this.airlineContracts[f.airlineIata] ?? 0;
    const contractSpeed = AIRLINE_CONTRACT_TIERS[cLv]?.speedMult ?? 1.0;
    const mult = getCrewSpeedMultiplier(this.crewSpeedLevel) * contractSpeed;
    const bagLv = this.facilities.baggage_claim ?? 1;
    const bagMult = 1 + (bagLv - 1) * (FACILITY_MAP.baggage_claim.baggageSpeedPerLevel ?? 0.15);
    const usesJetbridge = stand.airBridgeInstalled;
    const jbFactor = usesJetbridge ? 0.7 : 1.0;

    // Deboarding passengers briefly boost terminal population
    if (!f.isCargo) {
      this.passengersInTerminal += Math.round(f.pax * 0.45);
    }

    const tasks: ServiceTask[] = [
      {
        type: 'deboard',
        label: f.isCargo ? 'Unload Cargo' : 'Deboard',
        status: 'ready',
        progress: 0,
        duration: (spec.serviceDuration.deboard * jbFactor) / mult,
        elapsed: 0,
        vehicleId: null,
        usesJetbridge,
      },
      {
        type: 'baggage',
        label: f.isCargo ? 'Cargo Sort' : 'Baggage',
        status: 'ready',
        progress: 0,
        duration: spec.serviceDuration.baggage / (mult * bagMult),
        elapsed: 0,
        vehicleId: null,
        usesJetbridge: false,
      },
      {
        type: 'fuel',
        label: 'Refuel',
        status: 'ready',
        progress: 0,
        duration: spec.serviceDuration.fuel / mult,
        elapsed: 0,
        vehicleId: null,
        usesJetbridge: false,
      },
    ];

    if (spec.hasCatering && !f.isCargo) {
      tasks.push({
        type: 'catering',
        label: 'Catering',
        status: 'ready',
        progress: 0,
        duration: spec.serviceDuration.catering / mult,
        elapsed: 0,
        vehicleId: null,
        usesJetbridge: false,
      });
    }

    tasks.push({
      type: 'board',
      label: f.isCargo ? 'Load Cargo' : 'Board',
      status: 'locked',
      progress: 0,
      duration: (spec.serviceDuration.board * jbFactor) / mult,
      elapsed: 0,
      vehicleId: null,
      usesJetbridge,
    });

    tasks.push({
      type: 'pushback',
      label: 'Pushback',
      status: 'locked',
      progress: 0,
      duration: spec.serviceDuration.pushback / mult,
      elapsed: 0,
      vehicleId: null,
      usesJetbridge: false,
    });

    f.state = 'SERVICING';
    f.servicedStandId = stand.id;
    f.services = tasks;
    f.waitingAlert = false;
    this.pushToast(`${f.flightNumber} parked at ${stand.id} — ready for ground crew`, 'info');
  }

  private updateDelayPenalty(f: Flight, dt: number): void {
    f.serviceTimer += dt;
    if (f.serviceTimer <= f.turnaroundTarget) return;

    f.onTimeBonusLost = true;
    f.delaySeconds = f.serviceTimer - f.turnaroundTarget;
    const tierInfo = getAirlineLoyaltyTier(this.airlineLoyalty[f.airlineIata] ?? 0);
    // Smooth fine ramps up to 50% base payout over 100s overdue (mitigated by Airline Relationship!)
    const fineFactor = Math.min(0.5, (f.delaySeconds / 100) * 0.5);
    f.delayPenaltyCash = Math.round(f.basePayout * fineFactor * (1 - tierInfo.fineReductionPct));

    if (f.delaySeconds > 45) {
      f.delayPenaltyRel = 28;
      if (!f.delayWarnedSevere) {
        f.delayWarnedSevere = true;
        soundEngine.playWarn();
        this.pushToast(`${f.flightNumber} severely delayed — relationship penalty!`, 'warn');
      }
    } else if (f.delaySeconds > 15) {
      f.delayPenaltyRel = 12;
      if (!f.delayWarnedMinor) {
        f.delayWarnedMinor = true;
        soundEngine.playWarn();
        this.pushToast(`${f.flightNumber} delayed — late fee accruing!`, 'warn');
      }
    }
  }

  private updateServicing(f: Flight, dt: number): void {
    const cfg = this.getAirportConfig();
    this.updateDelayPenalty(f, dt);

    let pushbackFinished = false;
    for (const task of f.services) {
      if (task.status === 'active') {
        task.elapsed += dt;
        task.progress = Math.min(1, task.elapsed / Math.max(0.5, task.duration));
        if (task.progress >= 1) {
          task.status = 'done';
          if (task.vehicleId) {
            this.releaseVehicle(task.vehicleId);
            task.vehicleId = null;
          }
          if (task.type === 'pushback') {
            pushbackFinished = true;
          }
        }
      }
    }

    const deboard = f.services.find((t) => t.type === 'deboard');
    const board = f.services.find((t) => t.type === 'board');
    if (deboard?.status === 'done' && board?.status === 'locked') {
      board.status = 'ready';
    }

    const pushback = f.services.find((t) => t.type === 'pushback');
    const othersDone = f.services
      .filter((t) => t.type !== 'pushback')
      .every((t) => t.status === 'done');
    if (othersDone && pushback?.status === 'locked') {
      pushback.status = 'ready';
      f.waitingAlert = true;
      this.pushToast(`${f.flightNumber} boarding complete — ready for pushback`, 'info');
    }

    f.waitingAlert = f.services.some((t) => t.status === 'ready');

    if (pushbackFinished) {
      const stand = this.stands.find((s) => s.id === f.standId);
      if (stand) {
        // Switch callsign to real-world odd/even outbound return flight number!
        f.flightNumber = f.outboundFlightNumber;
        f.state = 'PUSHBACK';
        f.waitingAlert = false;
        f.waypoints = buildPushbackPath(cfg, stand);
        soundEngine.playAtcClear();
      }
    }
  }

  private releaseVehicle(vehicleId: string): void {
    const cfg = this.getAirportConfig();
    const v = this.vehicles.find((item) => item.id === vehicleId);
    if (!v) return;
    const home = getVehicleHomePos(cfg, v.type, v.homeIndex);
    v.state = 'returning';
    v.targetFlightId = null;
    v.targetStandId = null;
    v.targetService = null;
    v.waypoints = buildVehicleReturnPath(cfg, { x: v.x, y: v.y }, home);
  }

  private updateVehicles(dt: number): void {
    for (const v of this.vehicles) {
      if (v.state === 'idle' || v.state === 'working') continue;
      const spec = VEHICLE_SPECS[v.type];
      const target = v.waypoints[0];
      if (!target) {
        if (v.state === 'to_stand') {
          v.state = 'working';
          const f = this.flights.find((item) => item.id === v.targetFlightId);
          const task = f?.services.find((t) => t.type === v.targetService);
          if (task && task.status === 'enroute') {
            task.status = 'active';
          }
        } else if (v.state === 'returning') {
          v.state = 'idle';
          v.heading = Math.PI * 0.5;
        }
        continue;
      }

      const dx = target.x - v.x;
      const dy = target.y - v.y;
      const dist = Math.hypot(dx, dy);
      const step = spec.speed * dt;
      if (dist <= step + 0.04) {
        v.x = target.x;
        v.y = target.y;
        v.waypoints.shift();
      } else {
        v.x += (dx / dist) * step;
        v.y += (dy / dist) * step;
        v.heading = lerpAngle(v.heading, Math.atan2(dy, dx), dt * 9);
      }
    }
  }

  private updateAutomation(dt: number): void {
    this.supervisorTimer += dt;
    if (this.supervisorTimer >= 0.7) {
      this.supervisorTimer = 0;
      for (const stand of this.stands) {
        if (!stand.unlocked || !stand.supervisorUnlocked || !stand.supervisorEnabled) continue;
        if (!stand.occupiedBy) continue;
        const flight = this.flights.find((f) => f.id === stand.occupiedBy);
        if (!flight || flight.state !== 'SERVICING') continue;
        this.dispatchAllReady(flight.id, true);
      }
    }

    if (this.towerAssistantUnlocked && this.towerAssistantEnabled) {
      this.towerTimer += dt;
      if (this.towerTimer >= 1.1) {
        this.towerTimer = 0;
        if (!this.snowplowActive && this.runwaySnow >= 60) {
          this.dispatchSnowplows(true);
        }
        if (!this.isTakeoffRunwayOccupied().occupied) {
          const hold = this.flights.find((f) => f.state === 'HOLD_SHORT' && !f.runwayClearTakeoff);
          if (hold) this.clearTakeoff(hold.id, true);
        }
        if (!this.isLandingRunwayOccupied().occupied) {
          const appr = this.flights.find((f) => f.state === 'APPROACHING' && !f.runwayClearLanding);
          if (appr) this.clearLanding(appr.id, true);
        }
        for (const f of this.flights) {
          if (f.standId) continue;
          if (f.state !== 'WAIT_STAND' && f.state !== 'LANDING' && f.state !== 'APPROACHING') continue;
          const freeStand = this.stands.find(
            (s) => s.unlocked && !s.occupiedBy && !s.reservedBy && canFitStand(f.size, s.maxSize)
          );
          if (freeStand) {
            this.assignStand(f.id, freeStand.id, true);
          }
        }
      }
    }
  }

  private completeFlight(f: Flight): void {
    const onTime = f.delaySeconds <= 0;
    const comfort = this.getComfortPct();
    const comfortBonusPct = comfort >= 95 ? 0.1 : comfort >= 85 ? 0.05 : 0;
    const airline = AIRLINE_MAP[f.airlineIata];
    const prevLoyalty = this.airlineLoyalty[f.airlineIata] ?? 0;
    const prevTier = getAirlineLoyaltyTier(prevLoyalty).tier;

    let totalCash = 0;
    let relDelta = 0;
    if (onTime) {
      const streak = (this.airlineStreaks[f.airlineIata] ?? 0) + 1;
      this.airlineStreaks[f.airlineIata] = streak;
      const bonusCash = Math.round(f.basePayout * 0.2) + Math.round(f.basePayout * comfortBonusPct);
      totalCash = f.basePayout + bonusCash;
      relDelta = 35 + Math.round(f.xpReward * 0.35) + (comfort >= 85 ? 10 : 0) + Math.min(25, streak * 5);
    } else {
      this.airlineStreaks[f.airlineIata] = 0;
      const comfortBonus = Math.round(f.basePayout * comfortBonusPct);
      totalCash = Math.max(Math.round(f.basePayout * 0.5), f.basePayout - f.delayPenaltyCash + comfortBonus);
      relDelta = -f.delayPenaltyRel;
    }

    this.cash += totalCash;
    this.totalEarned += totalCash;
    this.flightsCompleted++;

    if (f.servicedStandId) {
      const st = this.stands.find((s) => s.id === f.servicedStandId);
      if (st) {
        st.flightsHandled += 1;
        st.revenueEarned += totalCash;
      }
    }

    const prevLevel = this.level;
    this.xp += f.xpReward;
    this.level = getLevelFromXp(this.xp);
    this.airlineLoyalty[f.airlineIata] = Math.max(0, prevLoyalty + relDelta);
    const newTier = getAirlineLoyaltyTier(this.airlineLoyalty[f.airlineIata]).tier;

    this.popups.push({
      id: uid('pop'),
      x: Math.min(36, f.x),
      y: f.y - 0.5,
      z: Math.min(2.6, f.z),
      text: `+€${totalCash.toLocaleString()}`,
      subText: onTime
        ? `ON-TIME +20% · +${relDelta} REL`
        : f.delayPenaltyCash > 0
          ? `DELAYED -€${f.delayPenaltyCash.toLocaleString()}${f.delayPenaltyRel > 0 ? ` · -${f.delayPenaltyRel} REL` : ''}`
          : 'DEPARTED',
      color: onTime ? '#34d399' : f.delayPenaltyRel > 0 ? '#f87171' : '#fbbf24',
      age: 0,
      maxAge: 2.6,
    });

    if (onTime) {
      soundEngine.playCash();
      this.pushToast(
        `${f.flightNumber} on-time! +€${totalCash.toLocaleString()} (+${relDelta} ${f.airlineIata} rel)`,
        'success'
      );
    } else {
      soundEngine.playWarn();
      this.pushToast(
        `${f.flightNumber} delayed (+${Math.ceil(f.delaySeconds)}s) — fine -€${f.delayPenaltyCash.toLocaleString()}`,
        'warn'
      );
    }

    if (newTier > prevTier) {
      soundEngine.playLevelUp();
      this.pushToast(`${airline?.name ?? f.airlineIata} reached Tier ${newTier}!`, 'success');
    }

    if (this.level > prevLevel) {
      soundEngine.playLevelUp();
      this.pushToast(`Airport Level ${this.level} reached! New hubs & contracts unlocked.`, 'success');
    }

    this.saveGame();
    this.markDirty();
  }

  private spawnTouchdownSmoke(x: number, y: number): void {
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.particles.push({
        x: x - 0.15 + (Math.random() - 0.5) * 0.45,
        y: y + side * (0.28 + Math.random() * 0.25),
        z: 0.04,
        vx: -0.7 - Math.random() * 0.65,
        vy: side * (0.35 + Math.random() * 0.45),
        vz: 0.35 + Math.random() * 0.4,
        radius: 0.22 + Math.random() * 0.16,
        age: 0,
        maxAge: 1.15 + Math.random() * 0.55,
      });
    }
  }

  private updatePopupsAndToasts(dt: number): void {
    for (const p of this.popups) {
      p.age += dt;
      p.z += dt * 0.9;
    }
    this.popups = this.popups.filter((p) => p.age < p.maxAge);

    for (const s of this.particles) {
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vx *= 0.96;
      s.vy *= 0.96;
      s.radius += dt * 0.32;
    }
    this.particles = this.particles.filter((s) => s.age < s.maxAge);

    for (const t of this.toasts) {
      t.age += dt;
    }
    this.toasts = this.toasts.filter((t) => t.age < t.maxAge);
  }

  public pushToast(text: string, tone: 'info' | 'success' | 'warn'): void {
    this.toasts.push({
      id: uid('toast'),
      text,
      tone,
      age: 0,
      maxAge: 3.4,
    });
    if (this.toasts.length > 2) {
      this.toasts.shift();
    }
  }

  // ---------- Player Actions ----------

  public selectFlight(flightId: string | null): void {
    this.selectedFlightId = flightId;
    if (flightId) {
      this.selectedStandId = null;
      soundEngine.playClick();
    }
    this.markDirty();
  }

  public selectStand(standId: string | null): void {
    this.selectedStandId = standId;
    if (standId) {
      this.selectedFlightId = null;
      soundEngine.playClick();
    }
    this.markDirty();
  }

  private beginLandingIntercept(f: Flight): void {
    const cfg = this.getAirportConfig();
    f.state = 'LANDING';
    f.speed = 5.6;
    f.waitingAlert = false;
    if (f.x > -6.0 || Math.abs(f.y - cfg.landingRwy.startY) > 1.2) {
      f.waypoints = [
        { x: -12.0, y: cfg.landingRwy.startY },
        { x: cfg.touchdownX, y: cfg.landingRwy.startY },
      ];
    } else {
      f.waypoints = [{ x: cfg.touchdownX, y: cfg.landingRwy.startY }];
    }
  }

  private updateWeather(dt: number): void {
    const cfg = this.getAirportConfig();
    if (this.weatherMode === 'auto') {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        const entries = Object.entries(cfg.weatherWeights) as Array<[WeatherType, number]>;
        const others = entries.filter(([w]) => w !== this.weather);
        const pool = others.length > 0 ? others : entries;
        const total = pool.reduce((acc, [, weight]) => acc + (weight ?? 0), 0);
        let pick = Math.random() * Math.max(1, total);
        let next: WeatherType = this.weather;
        for (const [w, weight] of pool) {
          pick -= weight ?? 0;
          if (pick <= 0) {
            next = w;
            break;
          }
        }
        this.weather = next;
        this.weatherTimer = 65 + Math.random() * 40;
        if (next === 'snow') {
          this.pushToast(`Snowfall starting at ${cfg.shortName} — monitor runway snow!`, 'warn');
        } else if (next === 'rain') {
          this.pushToast(`Light rain moving across ${cfg.shortName}.`, 'info');
        } else if (next === 'sandstorm') {
          this.pushToast(`Sandstorm haze approaching ${cfg.shortName}!`, 'warn');
        } else if (next === 'clear') {
          this.pushToast(`Skies clearing at ${cfg.shortName}.`, 'success');
        }
      }
    }

    if (this.snowplowActive) {
      this.snowplowProgress = Math.min(1, this.snowplowProgress + dt / 8.5);
      this.runwaySnow = Math.max(0, this.snowplowStartSnow * (1 - this.snowplowProgress));

      this.plowSprayTimer -= dt;
      if (this.plowSprayTimer <= 0) {
        this.plowSprayTimer = 0.16;
        const rwys = cfg.runwayConfig === 'single' ? [cfg.landingRwy] : [cfg.landingRwy, cfg.takeoffRwy];
        for (const r of rwys) {
          const px = r.startX + (r.endX - r.startX) * this.snowplowProgress;
          const py = r.startY + (r.endY - r.startY) * this.snowplowProgress;
          this.particles.push({
            x: px - 0.35 + (Math.random() - 0.5) * 0.4,
            y: py + (Math.random() - 0.5) * 1.1,
            z: 0.18,
            vx: -0.6 - Math.random() * 0.5,
            vy: (Math.random() - 0.5) * 1.1,
            vz: 0.45 + Math.random() * 0.4,
            radius: 0.24 + Math.random() * 0.14,
            age: 0,
            maxAge: 0.9 + Math.random() * 0.35,
          });
        }
      }

      if (this.snowplowProgress >= 1) {
        this.snowplowActive = false;
        this.snowplowProgress = 0;
        this.runwaySnow = 0;
        this.snowWarn50 = false;
        this.snowWarn80 = false;
        soundEngine.playAtcClear();
        this.pushToast('Runway cleared of snow — flight ops resumed!', 'success');
        this.markDirty();
      }
    } else if (this.weather === 'snow') {
      this.runwaySnow = Math.min(100, this.runwaySnow + dt * 1.45);
      if (this.runwaySnow >= 50 && !this.snowWarn50) {
        this.snowWarn50 = true;
        soundEngine.playWarn();
        this.pushToast(`Runway snow at 50% — dispatch Snowplows soon!`, 'warn');
      }
      if (this.runwaySnow >= 80 && !this.snowWarn80) {
        this.snowWarn80 = true;
        soundEngine.playWarn();
        this.pushToast(`Runway snowbound (${Math.round(this.runwaySnow)}%) — ops paused until cleared!`, 'warn');
      }
    } else {
      this.runwaySnow = Math.max(0, this.runwaySnow - dt * 0.55);
      if (this.runwaySnow < 40) this.snowWarn50 = false;
      if (this.runwaySnow < 70) this.snowWarn80 = false;
    }
  }

  public dispatchSnowplows(silent = false): boolean {
    const cfg = this.getAirportConfig();
    if (this.snowplowActive || this.runwaySnow < 10) return false;
    const activeRwyFlight = this.flights.find((f) => f.state === 'LANDING' || f.state === 'TAKEOFF');
    if (activeRwyFlight) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast('Wait for active aircraft to vacate the runway before sending Snowplows!', 'warn');
        this.markDirty();
      }
      return false;
    }
    this.snowplowActive = true;
    this.snowplowProgress = 0;
    this.snowplowStartSnow = this.runwaySnow;
    this.plowSprayTimer = 0;
    if (!silent) {
      soundEngine.playDispatch();
      this.pushToast(
        `Snowplows dispatched to clear RWY ${cfg.landingRwyLabel}${cfg.runwayConfig !== 'single' ? ` & ${cfg.takeoffRwyLabel}` : ''}!`,
        'info'
      );
    }
    this.markDirty();
    return true;
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.weatherMode = mode;
    if (mode !== 'auto') {
      this.weather = mode;
      if (mode === 'snow' && this.runwaySnow < 28) {
        this.runwaySnow = 28;
      }
    } else {
      this.weatherTimer = 45;
    }
    soundEngine.playClick();
    this.saveGame();
    this.markDirty();
  }

  public clearLanding(flightId: string, silent = false): boolean {
    const cfg = this.getAirportConfig();
    const f = this.flights.find((item) => item.id === flightId);
    if (!f || f.state !== 'APPROACHING') return false;
    if (this.snowplowActive) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast('Snowplows are clearing the runway — wait a moment!', 'warn');
        this.markDirty();
      }
      return false;
    }
    if (this.runwaySnow >= 80) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast(`Runway snowbound (${Math.round(this.runwaySnow)}%) — dispatch Snowplows to clear it!`, 'warn');
        this.markDirty();
      }
      return false;
    }
    const { occupied, owner } = this.isLandingRunwayOccupied();
    if (occupied && owner?.id !== f.id) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast(`Runway ${cfg.landingRwyLabel} busy (${owner?.flightNumber}). Wait a moment!`, 'warn');
        this.markDirty();
      }
      return false;
    }
    f.runwayClearLanding = true;
    this.beginLandingIntercept(f);
    if (!silent) {
      soundEngine.playAtcClear();
      this.pushToast(`${f.flightNumber} cleared to land RWY ${cfg.landingRwyLabel}`, 'info');
    }
    this.markDirty();
    return true;
  }

  public assignStand(flightId: string, standId: string, silent = false): boolean {
    const cfg = this.getAirportConfig();
    const f = this.flights.find((item) => item.id === flightId);
    const stand = this.stands.find((s) => s.id === standId);
    if (!f || !stand || !stand.unlocked) return false;
    if (stand.occupiedBy && stand.occupiedBy !== f.id) return false;
    if (stand.reservedBy && stand.reservedBy !== f.id) return false;
    if (!canFitStand(f.size, stand.maxSize)) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast(`${stand.id} is too small for ${f.flightNumber} (${f.size})`, 'warn');
        this.markDirty();
      }
      return false;
    }

    if (f.standId && f.standId !== stand.id) {
      const prev = this.stands.find((s) => s.id === f.standId);
      if (prev && prev.reservedBy === f.id) prev.reservedBy = null;
    }

    f.standId = stand.id;
    stand.reservedBy = f.id;
    if (f.state === 'WAIT_STAND') {
      f.state = 'TAXI_IN';
      f.waitingAlert = false;
      f.waypoints = buildTaxiToStandPath(cfg, f.x, f.y, stand);
    }

    if (!silent) {
      soundEngine.playAtcClear();
      this.pushToast(`${f.flightNumber} assigned to Stand ${stand.id}`, 'info');
    }
    this.markDirty();
    return true;
  }

  public dispatchService(flightId: string, serviceType: ServiceType, silent = false): boolean {
    const cfg = this.getAirportConfig();
    const f = this.flights.find((item) => item.id === flightId);
    if (!f || f.state !== 'SERVICING' || !f.standId) return false;
    const task = f.services.find((t) => t.type === serviceType);
    if (!task || task.status !== 'ready') return false;

    const stand = this.stands.find((s) => s.id === f.standId);
    if (!stand) return false;

    if (task.usesJetbridge && (serviceType === 'deboard' || serviceType === 'board')) {
      task.status = 'active';
      task.vehicleId = null;
      if (!silent) soundEngine.playDispatch();
      this.markDirty();
      return true;
    }

    const vType = SERVICE_META[serviceType].vehicleType;
    const vehicle = this.vehicles.find((v) => v.type === vType && v.state === 'idle');
    if (!vehicle) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast(`All ${VEHICLE_SPECS[vType].shortName} units are busy! Buy more in Fleet.`, 'warn');
        this.markDirty();
      }
      return false;
    }

    vehicle.state = 'to_stand';
    vehicle.targetFlightId = f.id;
    vehicle.targetStandId = stand.id;
    vehicle.targetService = serviceType;
    vehicle.waypoints = buildVehicleToStandPath(cfg, { x: vehicle.x, y: vehicle.y }, stand, serviceType);
    task.status = 'enroute';
    task.vehicleId = vehicle.id;

    if (!silent) soundEngine.playDispatch();
    this.markDirty();
    return true;
  }

  public dispatchAllReady(flightId: string, silent = false): number {
    const f = this.flights.find((item) => item.id === flightId);
    if (!f || f.state !== 'SERVICING') return 0;
    let dispatched = 0;
    for (const task of f.services) {
      if (task.status === 'ready') {
        if (this.dispatchService(flightId, task.type, true)) {
          dispatched++;
        }
      }
    }
    if (dispatched > 0 && !silent) {
      soundEngine.playDispatch();
      this.markDirty();
    } else if (dispatched === 0 && !silent) {
      soundEngine.playWarn();
      this.pushToast('No idle vehicles available for ready services.', 'warn');
      this.markDirty();
    }
    return dispatched;
  }

  public clearTakeoff(flightId: string, silent = false): boolean {
    const cfg = this.getAirportConfig();
    const f = this.flights.find((item) => item.id === flightId);
    if (!f || f.state !== 'HOLD_SHORT') return false;
    if (this.snowplowActive) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast('Snowplows are clearing the runway — wait a moment!', 'warn');
        this.markDirty();
      }
      return false;
    }
    if (this.runwaySnow >= 80) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast(`Runway snowbound (${Math.round(this.runwaySnow)}%) — dispatch Snowplows to clear it!`, 'warn');
        this.markDirty();
      }
      return false;
    }
    const { occupied, owner } = this.isTakeoffRunwayOccupied();
    if (occupied && owner?.id !== f.id) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast(`Runway ${cfg.takeoffRwyLabel} busy (${owner?.flightNumber}). Wait!`, 'warn');
        this.markDirty();
      }
      return false;
    }
    f.runwayClearTakeoff = true;
    f.state = 'TAKEOFF';
    f.waitingAlert = false;
    f.waypoints = buildTakeoffPath(cfg);
    f.speed = 2.1;
    if (!silent) {
      soundEngine.playTakeoff();
      this.pushToast(`${f.flightNumber} cleared for takeoff RWY ${cfg.takeoffRwyLabel}!`, 'info');
    }
    this.markDirty();
    return true;
  }

  // ---------- Airports, Facilities & Shop ----------

  public unlockAirport(id: AirportId): boolean {
    if (this.unlockedAirports.includes(id)) return false;
    const cfg = AIRPORT_CONFIGS[id];
    if (!cfg || this.level < cfg.minLevel || this.cash < cfg.unlockCost) return false;
    this.cash -= cfg.unlockCost;
    this.unlockedAirports.push(id);
    soundEngine.playLevelUp();
    this.pushToast(`Unlocked ${cfg.name} (${cfg.id})!`, 'success');
    this.switchAirport(id);
    return true;
  }

  public switchAirport(id: AirportId): boolean {
    if (!this.unlockedAirports.includes(id) || id === this.currentAirportId) return false;
    this.snapshotCurrentAirportState();
    this.loadAirportState(id);
    this.spawnInitialTraffic();
    const cfg = AIRPORT_CONFIGS[id];
    soundEngine.playAtcClear();
    this.pushToast(`Switched tower to ${cfg.name} (${cfg.icao})`, 'info');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public unlockTerminal(terminalId: string): boolean {
    const t = this.terminals.find((term) => term.id === terminalId);
    if (!t || t.unlocked || this.cash < t.unlockCost) return false;
    this.cash -= t.unlockCost;
    t.unlocked = true;
    soundEngine.playLevelUp();
    this.pushToast(
      `${t.name} opened! (+${t.capacityBonus} pax${t.incomeBonusPct > 0 ? `, +${t.incomeBonusPct}% shop income` : ''})`,
      'success'
    );
    this.saveGame();
    this.markDirty();
    return true;
  }

  public unlockStand(standId: string): boolean {
    const s = this.stands.find((st) => st.id === standId);
    if (!s || s.unlocked) return false;
    const parentTerm = this.terminals.find((t) => t.id === s.terminalId);
    if (parentTerm && !parentTerm.unlocked) {
      soundEngine.playWarn();
      this.pushToast(`Build ${parentTerm.name} before unlocking Stand ${s.id}!`, 'warn');
      this.markDirty();
      return false;
    }
    if (this.cash < s.cost) return false;
    this.cash -= s.cost;
    s.unlocked = true;
    soundEngine.playLevelUp();
    this.pushToast(`Stand ${s.id} (Max ${s.maxSize}) opened!`, 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public buyAirBridge(standId: string): boolean {
    const s = this.stands.find((st) => st.id === standId);
    if (!s || !s.unlocked || s.airBridgeInstalled || this.cash < s.airBridgeCost) return false;
    this.cash -= s.airBridgeCost;
    s.airBridgeInstalled = true;
    soundEngine.playLevelUp();
    this.pushToast(`Air Bridge installed on Stand ${s.id}! (+30% boarding speed)`, 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public buySupervisor(standId: string): boolean {
    const s = this.stands.find((st) => st.id === standId);
    if (!s || !s.unlocked || s.supervisorUnlocked || this.cash < SUPERVISOR_COST) return false;
    this.cash -= SUPERVISOR_COST;
    s.supervisorUnlocked = true;
    s.supervisorEnabled = true;
    soundEngine.playCash();
    this.pushToast(`Ramp Supervisor hired for Stand ${s.id}!`, 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public toggleSupervisor(standId: string): void {
    const s = this.stands.find((st) => st.id === standId);
    if (!s || !s.supervisorUnlocked) return;
    s.supervisorEnabled = !s.supervisorEnabled;
    soundEngine.playClick();
    this.saveGame();
    this.markDirty();
  }

  public upgradeFacility(type: FacilityType): boolean {
    const spec = FACILITY_MAP[type];
    const current = this.facilities[type] ?? 0;
    if (current >= spec.maxLevel) return false;
    const cost = getFacilityUpgradeCost(type, current);
    if (this.cash < cost) return false;
    this.cash -= cost;
    this.facilities[type] = current + 1;
    soundEngine.playLevelUp();
    this.pushToast(`${spec.name} upgraded to Lv.${current + 1}!`, 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public buyVehicle(type: VehicleType): boolean {
    const cfg = this.getAirportConfig();
    const spec = VEHICLE_SPECS[type];
    const current = this.vehicles.filter((v) => v.type === type).length;
    if (current >= spec.maxCount) return false;
    const cost = getVehiclePurchaseCost(type, current);
    if (this.cash < cost) return false;
    this.cash -= cost;
    this.vehicles.push(this.createVehicle(cfg, type, current));
    soundEngine.playCash();
    this.pushToast(`New ${spec.name} added to your fleet!`, 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public upgradeCrewSpeed(): boolean {
    if (this.crewSpeedLevel >= CREW_SPEED_MAX_LEVEL) return false;
    const cost = CREW_SPEED_COSTS[this.crewSpeedLevel];
    if (this.cash < cost) return false;
    this.cash -= cost;
    this.crewSpeedLevel++;
    soundEngine.playLevelUp();
    this.pushToast(`Ground Crew Speed upgraded to Lv.${this.crewSpeedLevel}!`, 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public unlockAirline(iata: string): boolean {
    if (this.unlockedAirlines.includes(iata)) return false;
    const spec = AIRLINE_SPECS.find((a) => a.iata === iata);
    if (!spec || this.level < spec.minLevel || this.cash < spec.unlockCost) return false;
    this.cash -= spec.unlockCost;
    this.unlockedAirlines.push(iata);
    this.airlineLoyalty[iata] = 0;
    this.airlineContracts[iata] = 0;
    this.airlineStreaks[iata] = 0;
    soundEngine.playLevelUp();
    this.pushToast(`Contract signed with ${spec.name} (${spec.iata})!`, 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public investInAirline(iata: string): boolean {
    if (!this.unlockedAirlines.includes(iata)) return false;
    const spec = AIRLINE_SPECS.find((a) => a.iata === iata);
    const curPts = this.airlineLoyalty[iata] ?? 0;
    const prevTier = getAirlineLoyaltyTier(curPts);
    if (prevTier.tier >= 5) return false;
    const cost = getAirlineInvestCost(curPts);
    if (this.cash < cost) return false;

    this.cash -= cost;
    const nextPts = curPts + AIRLINE_INVEST_GAIN;
    this.airlineLoyalty[iata] = nextPts;
    const nextTier = getAirlineLoyaltyTier(nextPts);
    if (nextTier.tier > prevTier.tier) {
      soundEngine.playLevelUp();
      this.pushToast(`${spec?.name ?? iata} upgraded to ${nextTier.title} (Tier ${nextTier.tier})!`, 'success');
    } else {
      soundEngine.playCash();
      this.pushToast(`Invested in ${spec?.name ?? iata} (+${AIRLINE_INVEST_GAIN} Relationship)!`, 'success');
    }
    this.saveGame();
    this.markDirty();
    return true;
  }

  public upgradeAirlineContract(iata: string): boolean {
    if (!this.unlockedAirlines.includes(iata)) return false;
    const spec = AIRLINE_SPECS.find((a) => a.iata === iata);
    const curLv = this.airlineContracts[iata] ?? 0;
    if (curLv >= AIRLINE_CONTRACT_TIERS.length - 1) return false;
    const next = AIRLINE_CONTRACT_TIERS[curLv + 1];
    const tierInfo = getAirlineLoyaltyTier(this.airlineLoyalty[iata] ?? 0);
    if (tierInfo.tier < next.minTier || this.cash < next.cost) return false;

    this.cash -= next.cost;
    this.airlineContracts[iata] = next.level;
    soundEngine.playLevelUp();
    this.pushToast(`Signed ${next.name} Contract with ${spec?.name ?? iata}! (+${next.bonusPct}% pay)`, 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public unlockTowerAssistant(): boolean {
    if (
      this.towerAssistantUnlocked ||
      this.level < TOWER_ASSISTANT_MIN_LEVEL ||
      this.cash < TOWER_ASSISTANT_COST
    ) {
      return false;
    }
    this.cash -= TOWER_ASSISTANT_COST;
    this.towerAssistantUnlocked = true;
    this.towerAssistantEnabled = true;
    soundEngine.playLevelUp();
    this.pushToast('Tower Assistant online — auto-ATC available!', 'success');
    this.saveGame();
    this.markDirty();
    return true;
  }

  public toggleTowerAssistant(): void {
    if (!this.towerAssistantUnlocked) return;
    this.towerAssistantEnabled = !this.towerAssistantEnabled;
    soundEngine.playClick();
    this.saveGame();
    this.markDirty();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    soundEngine.playClick();
    this.markDirty();
  }

  public setSimSpeed(speed: SimSpeed): void {
    this.simSpeed = speed;
    this.paused = false;
    soundEngine.playClick();
    this.markDirty();
  }

  public setTimeMode(mode: TimeMode): void {
    this.timeMode = mode;
    soundEngine.playClick();
    this.saveGame();
    this.markDirty();
  }

  public toggleMute(): void {
    soundEngine.muted = !soundEngine.muted;
    if (!soundEngine.muted) soundEngine.playClick();
    this.saveGame();
    this.markDirty();
  }
}
