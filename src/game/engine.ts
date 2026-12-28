import {
  AIRPORT,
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
} from './airport';
import { soundEngine } from './audio';
import {
  AIRCRAFT_SPECS,
  AIRLINE_MAP,
  AIRLINE_SPECS,
  CREW_SPEED_COSTS,
  CREW_SPEED_MAX_LEVEL,
  SERVICE_META,
  STAND_SPECS,
  STARTING_CASH,
  SUPERVISOR_COST,
  TOWER_ASSISTANT_COST,
  TOWER_ASSISTANT_MIN_LEVEL,
  VEHICLE_ORDER,
  VEHICLE_SPECS,
  canFitStand,
  getAirlineLoyaltyTier,
  getCrewSpeedMultiplier,
  getLevelFromXp,
  getVehiclePurchaseCost,
  getXpThresholdForLevel,
} from './data';
import { clearSave, loadSave, writeSave } from './storage';
import type {
  AircraftSize,
  Flight,
  FloatingPopup,
  SaveData,
  ServiceTask,
  ServiceType,
  SimSpeed,
  SmokeParticle,
  StandState,
  TimeMode,
  ToastMessage,
  UISnapshot,
  Vec2,
  Vehicle,
  VehicleType,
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
  public timeOfDay = 0.24; // warm morning daylight
  public crewSpeedLevel = 1;
  public towerAssistantUnlocked = false;
  public towerAssistantEnabled = false;
  public unlockedAirlines: string[] = ['OS', 'LH'];
  public airlineLoyalty: Record<string, number> = { OS: 0, LH: 0 };

  public stands: StandState[] = [];
  public flights: Flight[] = [];
  public vehicles: Vehicle[] = [];
  public popups: FloatingPopup[] = [];
  public particles: SmokeParticle[] = [];
  public toasts: ToastMessage[] = [];

  public selectedFlightId: string | null = null;
  public simTime = 0; // accumulated animated time (seconds)

  private spawnTimer = 3.5;
  private saveTimer = 0;
  private supervisorTimer = 0;
  private towerTimer = 0;
  private flightNumCounter = 412;
  private onSnapshot?: (snap: UISnapshot) => void;
  private snapshotDirty = true;

  constructor(onSnapshot?: (snap: UISnapshot) => void) {
    this.onSnapshot = onSnapshot;
    this.initDefaultState();
    this.hydrateFromSave();
    this.spawnInitialTraffic();
  }

  private initDefaultState(): void {
    this.stands = STAND_SPECS.map((s) => ({
      ...s,
      unlocked: s.unlockedByDefault,
      supervisorUnlocked: false,
      supervisorEnabled: false,
      occupiedBy: null,
      reservedBy: null,
    }));

    this.vehicles = [];
    for (const type of VEHICLE_ORDER) {
      const spec = VEHICLE_SPECS[type];
      for (let i = 0; i < spec.startCount; i++) {
        this.vehicles.push(this.createVehicle(type, i));
      }
    }
  }

  private createVehicle(type: VehicleType, index: number): Vehicle {
    const home = getVehicleHomePos(type, index);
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
    this.crewSpeedLevel = Math.min(CREW_SPEED_MAX_LEVEL, Math.max(1, save.crewSpeedLevel ?? 1));
    this.towerAssistantUnlocked = Boolean(save.towerAssistantUnlocked);
    this.towerAssistantEnabled = Boolean(save.towerAssistantEnabled);
    this.timeMode = save.timeMode ?? 'auto';
    soundEngine.muted = Boolean(save.muted);

    for (const stand of this.stands) {
      if (save.standUnlocks?.[stand.id]) {
        stand.unlocked = true;
      }
      const sup = save.standSupervisors?.[stand.id];
      if (sup) {
        stand.supervisorUnlocked = sup.unlocked;
        stand.supervisorEnabled = sup.enabled;
      }
    }

    if (save.vehicleCounts) {
      this.vehicles = [];
      for (const type of VEHICLE_ORDER) {
        const spec = VEHICLE_SPECS[type];
        const count = Math.min(
          spec.maxCount,
          Math.max(spec.startCount, save.vehicleCounts[type] ?? spec.startCount)
        );
        for (let i = 0; i < count; i++) {
          this.vehicles.push(this.createVehicle(type, i));
        }
      }
    }
  }

  public saveGame(): void {
    const standUnlocks: Record<string, boolean> = {};
    const standSupervisors: Record<string, { unlocked: boolean; enabled: boolean }> = {};
    for (const s of this.stands) {
      standUnlocks[s.id] = s.unlocked;
      standSupervisors[s.id] = { unlocked: s.supervisorUnlocked, enabled: s.supervisorEnabled };
    }
    const vehicleCounts = {} as Record<VehicleType, number>;
    for (const type of VEHICLE_ORDER) {
      vehicleCounts[type] = this.vehicles.filter((v) => v.type === type).length;
    }
    const data: SaveData = {
      version: 1,
      cash: Math.round(this.cash),
      xp: Math.round(this.xp),
      level: this.level,
      flightsCompleted: this.flightsCompleted,
      totalEarned: Math.round(this.totalEarned),
      unlockedAirlines: [...this.unlockedAirlines],
      airlineLoyalty: { ...this.airlineLoyalty },
      standUnlocks,
      standSupervisors,
      vehicleCounts,
      crewSpeedLevel: this.crewSpeedLevel,
      towerAssistantUnlocked: this.towerAssistantUnlocked,
      towerAssistantEnabled: this.towerAssistantEnabled,
      timeMode: this.timeMode,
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
    this.unlockedAirlines = ['OS', 'LH'];
    this.airlineLoyalty = { OS: 0, LH: 0 };
    this.flights = [];
    this.popups = [];
    this.particles = [];
    this.toasts = [];
    this.selectedFlightId = null;
    this.initDefaultState();
    this.spawnInitialTraffic();
    this.pushToast('Airport progress reset to a fresh Innsbruck day.', 'info');
    this.markDirty();
  }

  private spawnInitialTraffic(): void {
    // Immediate welcoming arrival: Austrian Airlines banking smoothly onto RWY 08 final
    const f1 = this.createFlight('OS', 'dh8d');
    const holdCx = -9.5;
    const holdCy = AIRPORT.runwayY + 4.4;
    const holdRx = 7.6;
    const holdRy = 4.4;
    f1.holdPhase = -Math.PI * 0.72;
    f1.x = holdCx + Math.cos(f1.holdPhase) * holdRx;
    f1.y = holdCy + Math.sin(f1.holdPhase) * holdRy;
    f1.z = 3.6;
    f1.heading = Math.atan2(Math.cos(f1.holdPhase) * holdRy, -Math.sin(f1.holdPhase) * holdRx);
    f1.bank = 0.28;
    f1.waypoints = buildApproachPath();
    this.flights.push(f1);
    this.selectedFlightId = f1.id;

    // A second arrival follows gently behind after a few seconds
    this.spawnTimer = 8.0;
  }

  private createFlight(forceAirline?: string, forceAircraft?: string): Flight {
    const unlockedStands = this.stands.filter((s) => s.unlocked);
    const maxUnlockedSize: AircraftSize = unlockedStands.some((s) => s.maxSize === 'L')
      ? 'L'
      : unlockedStands.some((s) => s.maxSize === 'M')
        ? 'M'
        : 'S';

    let airlineIata = forceAirline;
    if (!airlineIata) {
      const candidates = this.unlockedAirlines.filter((iata) => {
        const spec = AIRLINE_MAP[iata];
        if (!spec) return false;
        return spec.allowedAircraft.some((aid) => canFitStand(AIRCRAFT_SPECS[aid].size, maxUnlockedSize));
      });
      airlineIata = candidates.length > 0
        ? candidates[Math.floor(Math.random() * candidates.length)]
        : 'OS';
    }

    const airline = AIRLINE_MAP[airlineIata] ?? AIRLINE_SPECS[0];
    let aircraftId = forceAircraft;
    if (!aircraftId) {
      const compatible = airline.allowedAircraft.filter((aid) =>
        canFitStand(AIRCRAFT_SPECS[aid].size, maxUnlockedSize)
      );
      aircraftId = compatible.length > 0
        ? compatible[Math.floor(Math.random() * compatible.length)]
        : 'dh8d';
    }

    const aircraft = AIRCRAFT_SPECS[aircraftId];
    const origin = airline.routes[Math.floor(Math.random() * airline.routes.length)];
    const num = this.flightNumCounter++;
    const loyalty = this.airlineLoyalty[airline.iata] ?? 0;
    const { bonusPct } = getAirlineLoyaltyTier(loyalty);
    const cargoBonus = airline.isCargo ? 1.15 : 1.0;

    return {
      id: uid('flt'),
      flightNumber: `${airline.iata}${num}`,
      airlineIata: airline.iata,
      aircraftId: aircraft.id,
      size: aircraft.size,
      origin,
      destination: origin,
      isCargo: Boolean(airline.isCargo),
      state: 'APPROACHING',
      x: AIRPORT.approachStartX,
      y: AIRPORT.runwayY,
      z: 3.8,
      heading: 0,
      speed: 2.25,
      waypoints: buildApproachPath(),
      standId: null,
      runwayClearLanding: false,
      runwayClearTakeoff: false,
      services: [],
      serviceTimer: 0,
      turnaroundTarget: aircraft.turnaroundTarget,
      onTimeBonusLost: false,
      basePayout: Math.round(aircraft.payout * cargoBonus * (1 + bonusPct / 100)),
      xpReward: aircraft.xp,
      propAngle: 0,
      approachTime: 0,
      waitingAlert: false,
      bank: 0,
      holdPhase: -Math.PI * 0.65 - this.flights.filter((fl) => fl.state === 'APPROACHING').length * 1.85,
    };
  }

  public getEffectiveTimeOfDay(): number {
    switch (this.timeMode) {
      case 'day':
        return 0.25;
      case 'sunset':
        return 0.62;
      case 'night':
        return 0.88;
      case 'auto':
      default:
        return this.timeOfDay;
    }
  }

  public isRunwayOccupied(): { occupied: boolean; owner: Flight | null } {
    const owner = this.flights.find((f) => f.state === 'LANDING' || f.state === 'TAKEOFF') ?? null;
    return { occupied: owner !== null, owner };
  }

  public tick(realDt: number): void {
    const clampedRealDt = Math.min(realDt, 0.05);

    // UI popups and toasts always animate smoothly even when paused
    this.updatePopupsAndToasts(clampedRealDt);

    if (this.paused) {
      if (this.snapshotDirty) this.emitSnapshot();
      return;
    }

    const dt = clampedRealDt * this.simSpeed;
    this.simTime += dt;

    // Gentle day/golden-hour/night cycle (~6 minutes real time at 1x)
    if (this.timeMode === 'auto') {
      this.timeOfDay = (this.timeOfDay + dt * 0.0028) % 1;
    }

    this.updateSpawner(dt);
    this.updateFlights(dt);
    this.updateVehicles(dt);
    this.updateAutomation(dt);

    // Periodic autosave
    this.saveTimer += clampedRealDt;
    if (this.saveTimer >= 5.0) {
      this.saveTimer = 0;
      this.saveGame();
    }

    this.snapshotDirty = true;
  }

  public emitSnapshot(): void {
    this.snapshotDirty = false;
    if (!this.onSnapshot) return;
    const { occupied, owner } = this.isRunwayOccupied();
    const vehicleSummary = {} as Record<VehicleType, { total: number; idle: number; busy: number }>;
    for (const type of VEHICLE_ORDER) {
      const list = this.vehicles.filter((v) => v.type === type);
      const idle = list.filter((v) => v.state === 'idle').length;
      vehicleSummary[type] = { total: list.length, idle, busy: list.length - idle };
    }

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
      muted: soundEngine.muted,
      runwayOccupied: occupied,
      runwayOwnerLabel: owner ? owner.flightNumber : null,
      crewSpeedLevel: this.crewSpeedLevel,
      towerAssistantUnlocked: this.towerAssistantUnlocked,
      towerAssistantEnabled: this.towerAssistantEnabled,
      unlockedAirlines: [...this.unlockedAirlines],
      airlineLoyalty: { ...this.airlineLoyalty },
      stands: this.stands.map((s) => ({ ...s })),
      flights: this.flights.map((f) => ({
        ...f,
        services: f.services.map((t) => ({ ...t })),
      })),
      selectedFlightId: this.selectedFlightId,
      vehicleSummary,
      toasts: this.toasts.map((t) => ({ ...t })),
      affordableCount: this.countAffordableUpgrades(),
    });
  }

  private countAffordableUpgrades(): number {
    let count = 0;
    for (const s of this.stands) {
      if (!s.unlocked && this.cash >= s.cost) count++;
    }
    for (const type of VEHICLE_ORDER) {
      const spec = VEHICLE_SPECS[type];
      const cur = this.vehicles.filter((v) => v.type === type).length;
      if (cur < spec.maxCount && this.cash >= getVehiclePurchaseCost(type, cur)) count++;
    }
    for (const airline of AIRLINE_SPECS) {
      if (
        !this.unlockedAirlines.includes(airline.iata) &&
        this.level >= airline.minLevel &&
        this.cash >= airline.unlockCost
      ) {
        count++;
      }
    }
    if (this.crewSpeedLevel < CREW_SPEED_MAX_LEVEL && this.cash >= CREW_SPEED_COSTS[this.crewSpeedLevel]) {
      count++;
    }
    return count;
  }

  private markDirty(): void {
    this.snapshotDirty = true;
    this.emitSnapshot();
  }

  private updateSpawner(dt: number): void {
    const unlockedCount = this.stands.filter((s) => s.unlocked).length;
    const maxFlights = Math.min(unlockedCount + 3, 9);
    const approachingCount = this.flights.filter((f) => f.state === 'APPROACHING').length;
    if (this.flights.length >= maxFlights || approachingCount >= 3) return;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const f = this.createFlight();
      this.flights.push(f);
      if (!this.selectedFlightId) {
        this.selectedFlightId = f.id;
      }
      // Cozy, comfortable pacing
      this.spawnTimer = Math.max(9.5, 19 - unlockedCount * 1.4) + Math.random() * 4;
      this.pushToast(`${f.flightNumber} inbound from ${f.origin}`, 'info');
    }
  }

  private updateFlights(dt: number): void {
    const toRemove: string[] = [];

    for (const f of this.flights) {
      f.propAngle += dt * (f.state === 'SERVICING' ? 0.5 : 22);

      switch (f.state) {
        case 'APPROACHING': {
          f.approachTime += dt;
          if (f.runwayClearLanding && !this.isRunwayOccupied().occupied) {
            this.beginLandingIntercept(f);
            soundEngine.playAtcClear();
            break;
          }
          // Smooth, continuous oval holding circuit west of Runway 08
          const qIdx = this.getApproachQueueIndex(f);
          const holdCx = -9.5;
          const holdCy = AIRPORT.runwayY + 4.4;
          const holdRx = 7.6;
          const holdRy = 4.4;
          const omega = 0.48;
          f.holdPhase += dt * omega;

          const tx = holdCx + Math.cos(f.holdPhase) * holdRx;
          const ty = holdCy + Math.sin(f.holdPhase) * holdRy;
          const tz = 3.8 + qIdx * 0.95;

          const vx = -Math.sin(f.holdPhase) * holdRx * omega;
          const vy = Math.cos(f.holdPhase) * holdRy * omega;
          const targetHeading = Math.atan2(vy, vx);

          // Blend smoothly from spawn position onto the holding oval
          const blend = Math.min(1, dt * 2.8);
          f.x += (tx - f.x) * blend;
          f.y += (ty - f.y) * blend;
          f.z += (tz - f.z) * Math.min(1, dt * 1.8);
          f.heading = lerpAngle(f.heading, targetHeading, dt * 4.5);
          // Positive bank = right wing down (oval turns right heading E -> S -> W -> N)
          const targetBank = 0.28 + Math.min(0.1, Math.abs(Math.cos(f.holdPhase)) * 0.08);
          f.bank += (targetBank - f.bank) * Math.min(1, dt * 3.5);
          f.waitingAlert = true;
          break;
        }

        case 'LANDING': {
          // Smooth intercept -> continuous glide slope -> touchdown -> rollout
          const target = f.waypoints[0];
          if (!target) {
            const stand = f.standId ? this.stands.find((s) => s.id === f.standId) : null;
            const exitX = chooseRunwayExitX(f.size, stand?.wx);
            f.waypoints = buildLandingRolloutPath(exitX);
            break;
          }
          const dx = target.x - f.x;
          const dy = target.y - f.y;
          const dist = Math.hypot(dx, dy);

          if (f.z > 0.01 || (f.waypoints.length > 1 && f.x < AIRPORT.touchdownX - 0.5)) {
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

            // Realistic continuous glide slope descent to touchdown
            const targetZ = Math.min(4.2, Math.max(0, (remDist / 23.0) * 3.6));
            f.z += (targetZ - f.z) * Math.min(1, dt * 4.0);

            const distToTD = Math.hypot(finalWp.x - f.x, finalWp.y - f.y);
            if (distToTD < 0.55 || (f.x >= AIRPORT.touchdownX && Math.abs(f.y - AIRPORT.runwayY) < 1.1)) {
              f.z = 0;
              f.y = AIRPORT.runwayY;
              f.heading = 0;
              f.bank = 0;
              this.spawnTouchdownSmoke(f.x, f.y);
              const stand = f.standId ? this.stands.find((s) => s.id === f.standId) : null;
              const exitX = chooseRunwayExitX(f.size, stand?.wx);
              f.waypoints = buildLandingRolloutPath(exitX);
              f.speed = 6.2;
            }
          } else {
            // Rollout on runway then turn onto Exit connector
            f.bank += (0 - f.bank) * Math.min(1, dt * 6);
            const onRunway = f.y >= AIRPORT.runwayY - 0.65;
            const desiredSpeed = onRunway ? Math.max(2.6, f.speed - dt * 1.45) : 2.35;
            f.speed = desiredSpeed;
            if (dist <= f.speed * dt + 0.08) {
              f.x = target.x;
              f.y = target.y;
              f.waypoints.shift();
              if (f.waypoints.length === 0) {
                // Exited runway cleanly!
                if (f.standId) {
                  const stand = this.stands.find((s) => s.id === f.standId);
                  if (stand) {
                    f.state = 'TAXI_IN';
                    f.waitingAlert = false;
                    f.waypoints = buildTaxiToStandPath(f.x, f.y, stand);
                    break;
                  }
                }
                f.state = 'WAIT_STAND';
                f.waitingAlert = true;
                f.waypoints = buildWaitStandPath(f.x, f.y);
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
          // Reverse smoothly out of the stand facing north while backing south-west
          const target = f.waypoints[0];
          if (!target) {
            f.state = 'TAXI_OUT';
            f.heading = Math.PI; // facing west on apron lane
            f.waypoints = buildTaxiToHoldShortPath(f.x);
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
              // Release stand once pushed back!
              const stand = this.stands.find((s) => s.id === f.standId);
              if (stand && stand.occupiedBy === f.id) {
                stand.occupiedBy = null;
              }
              f.standId = null;
              f.state = 'TAXI_OUT';
              f.heading = Math.PI;
              f.waypoints = buildTaxiToHoldShortPath(f.x);
              this.pushToast(`${f.flightNumber} taxiing to Runway 08`, 'info');
            }
          } else {
            f.x += (dx / dist) * pushSpeed * dt;
            f.y += (dy / dist) * pushSpeed * dt;
            // Nose rotates smoothly from north (-pi/2) to west (pi)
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
            this.pushToast(`${f.flightNumber} ready at holding point 08`, 'info');
          }
          break;
        }

        case 'HOLD_SHORT': {
          f.waitingAlert = true;
          if (f.runwayClearTakeoff && !this.isRunwayOccupied().occupied) {
            f.state = 'TAKEOFF';
            f.waitingAlert = false;
            f.waypoints = buildTakeoffPath();
            f.speed = 2.0;
            soundEngine.playTakeoff();
          }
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
            // Lineup onto runway threshold
            f.speed = 2.5;
          } else if (f.waypoints.length === 2) {
            // Accelerate down runway 08
            f.speed = Math.min(10.5, f.speed + dt * 3.8);
          } else {
            // Rotate & climb out into the Alpine sky!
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
      // Smooth ground separation so planes never clip on taxiways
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
          return false;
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
    const mult = getCrewSpeedMultiplier(this.crewSpeedLevel);
    const usesJetbridge = stand.jetbridge;
    const jbFactor = usesJetbridge ? 0.75 : 1.0;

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
        duration: spec.serviceDuration.baggage / mult,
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
    f.services = tasks;
    f.serviceTimer = 0;
    f.waitingAlert = false;
    this.pushToast(`${f.flightNumber} parked at ${stand.id} — ready for ground crew`, 'info');
  }

  private updateServicing(f: Flight, dt: number): void {
    f.serviceTimer += dt;
    if (f.serviceTimer > f.turnaroundTarget) {
      f.onTimeBonusLost = true;
    }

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

    // Unlock board after deboard finishes
    const deboard = f.services.find((t) => t.type === 'deboard');
    const board = f.services.find((t) => t.type === 'board');
    if (deboard?.status === 'done' && board?.status === 'locked') {
      board.status = 'ready';
    }

    // Unlock pushback once all other tasks finish
    const pushback = f.services.find((t) => t.type === 'pushback');
    const othersDone = f.services
      .filter((t) => t.type !== 'pushback')
      .every((t) => t.status === 'done');
    if (othersDone && pushback?.status === 'locked') {
      pushback.status = 'ready';
      f.waitingAlert = true;
      this.pushToast(`${f.flightNumber} boarding complete — ready for pushback`, 'info');
    }

    // Alert if any task is ready and waiting on player
    f.waitingAlert = f.services.some((t) => t.status === 'ready');

    if (pushbackFinished) {
      const stand = this.stands.find((s) => s.id === f.standId);
      if (stand) {
        f.state = 'PUSHBACK';
        f.waitingAlert = false;
        f.waypoints = buildPushbackPath(stand);
        // Immediate tiny cash advance feels super cozy & rewarding
        soundEngine.playAtcClear();
      }
    }
  }

  private releaseVehicle(vehicleId: string): void {
    const v = this.vehicles.find((item) => item.id === vehicleId);
    if (!v) return;
    const home = getVehicleHomePos(v.type, v.homeIndex);
    v.state = 'returning';
    v.targetFlightId = null;
    v.targetStandId = null;
    v.targetService = null;
    v.waypoints = buildVehicleReturnPath({ x: v.x, y: v.y }, home);
  }

  private updateVehicles(dt: number): void {
    for (const v of this.vehicles) {
      if (v.state === 'idle' || v.state === 'working') continue;
      const spec = VEHICLE_SPECS[v.type];
      const target = v.waypoints[0];
      if (!target) {
        if (v.state === 'to_stand') {
          v.state = 'working';
          // Start the linked service task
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
    // Per-stand Ramp Supervisors auto-dispatch ready ground services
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

    // Tower Assistant auto-clears landings, assigns compatible stands & clears takeoffs
    if (this.towerAssistantUnlocked && this.towerAssistantEnabled) {
      this.towerTimer += dt;
      if (this.towerTimer >= 1.1) {
        this.towerTimer = 0;
        const rwyBusy = this.isRunwayOccupied().occupied;
        if (!rwyBusy) {
          const hold = this.flights.find((f) => f.state === 'HOLD_SHORT' && !f.runwayClearTakeoff);
          if (hold) {
            this.clearTakeoff(hold.id, true);
          } else {
            const appr = this.flights.find((f) => f.state === 'APPROACHING' && !f.runwayClearLanding);
            if (appr) this.clearLanding(appr.id, true);
          }
        }
        // Auto-assign stands to waiting or landing aircraft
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
    const onTime = !f.onTimeBonusLost;
    const bonusCash = onTime ? Math.round(f.basePayout * 0.2) : 0;
    const totalCash = f.basePayout + bonusCash;
    const loyaltyGain = onTime ? Math.round(f.xpReward * 0.75) : Math.round(f.xpReward * 0.5);

    this.cash += totalCash;
    this.totalEarned += totalCash;
    this.flightsCompleted++;

    const prevLevel = this.level;
    this.xp += f.xpReward;
    this.level = getLevelFromXp(this.xp);
    this.airlineLoyalty[f.airlineIata] = (this.airlineLoyalty[f.airlineIata] ?? 0) + loyaltyGain;

    this.popups.push({
      id: uid('pop'),
      x: Math.min(36, f.x),
      y: f.y - 0.5,
      z: Math.min(2.6, f.z),
      text: `+€${totalCash.toLocaleString()}`,
      subText: onTime ? 'ON-TIME +20%' : 'DEPARTED',
      color: onTime ? '#34d399' : '#facc15',
      age: 0,
      maxAge: 2.3,
    });

    soundEngine.playCash();
    this.pushToast(
      `${f.flightNumber} departed! +€${totalCash.toLocaleString()}${onTime ? ' (On-Time Bonus)' : ''}`,
      'success'
    );

    if (this.level > prevLevel) {
      soundEngine.playLevelUp();
      this.pushToast(`Airport Level ${this.level} reached! New contracts unlocked.`, 'success');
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
    if (flightId) soundEngine.playClick();
    this.markDirty();
  }

  private beginLandingIntercept(f: Flight): void {
    f.state = 'LANDING';
    f.speed = 5.6;
    f.waitingAlert = false;
    // Intercept Runway 08 final cleanly if still off-centerline or far east in circuit
    if (f.x > -6.0 || Math.abs(f.y - AIRPORT.runwayY) > 1.2) {
      f.waypoints = [
        { x: -12.0, y: AIRPORT.runwayY },
        { x: AIRPORT.touchdownX, y: AIRPORT.runwayY },
      ];
    } else {
      f.waypoints = [{ x: AIRPORT.touchdownX, y: AIRPORT.runwayY }];
    }
  }

  public clearLanding(flightId: string, silent = false): boolean {
    const f = this.flights.find((item) => item.id === flightId);
    if (!f || f.state !== 'APPROACHING') return false;
    const { occupied, owner } = this.isRunwayOccupied();
    if (occupied && owner?.id !== f.id) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast(`Runway 08 busy (${owner?.flightNumber}). Wait a moment!`, 'warn');
        this.markDirty();
      }
      return false;
    }
    f.runwayClearLanding = true;
    this.beginLandingIntercept(f);
    if (!silent) {
      soundEngine.playAtcClear();
      this.pushToast(`${f.flightNumber} cleared to land Runway 08`, 'info');
    }
    this.markDirty();
    return true;
  }

  public assignStand(flightId: string, standId: string, silent = false): boolean {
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

    // Release previous reservation if changing stand
    if (f.standId && f.standId !== stand.id) {
      const prev = this.stands.find((s) => s.id === f.standId);
      if (prev && prev.reservedBy === f.id) prev.reservedBy = null;
    }

    f.standId = stand.id;
    stand.reservedBy = f.id;
    if (f.state === 'WAIT_STAND') {
      f.state = 'TAXI_IN';
      f.waitingAlert = false;
      f.waypoints = buildTaxiToStandPath(f.x, f.y, stand);
    }

    if (!silent) {
      soundEngine.playAtcClear();
      this.pushToast(`${f.flightNumber} assigned to Stand ${stand.id}`, 'info');
    }
    this.markDirty();
    return true;
  }

  public dispatchService(flightId: string, serviceType: ServiceType, silent = false): boolean {
    const f = this.flights.find((item) => item.id === flightId);
    if (!f || f.state !== 'SERVICING' || !f.standId) return false;
    const task = f.services.find((t) => t.type === serviceType);
    if (!task || task.status !== 'ready') return false;

    const stand = this.stands.find((s) => s.id === f.standId);
    if (!stand) return false;

    // Jetbridge stands handle deboard/board directly without consuming a bus!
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
    vehicle.waypoints = buildVehicleToStandPath({ x: vehicle.x, y: vehicle.y }, stand, serviceType);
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
    const f = this.flights.find((item) => item.id === flightId);
    if (!f || f.state !== 'HOLD_SHORT') return false;
    const { occupied, owner } = this.isRunwayOccupied();
    if (occupied && owner?.id !== f.id) {
      if (!silent) {
        soundEngine.playWarn();
        this.pushToast(`Runway 08 busy (${owner?.flightNumber}). Wait for clearance!`, 'warn');
        this.markDirty();
      }
      return false;
    }
    f.runwayClearTakeoff = true;
    f.state = 'TAKEOFF';
    f.waitingAlert = false;
    f.waypoints = buildTakeoffPath();
    f.speed = 2.1;
    if (!silent) {
      soundEngine.playTakeoff();
      this.pushToast(`${f.flightNumber} cleared for takeoff Runway 08!`, 'info');
    }
    this.markDirty();
    return true;
  }

  // ---------- Upgrades & Shop ----------

  public unlockStand(standId: string): boolean {
    const s = this.stands.find((st) => st.id === standId);
    if (!s || s.unlocked || this.cash < s.cost) return false;
    this.cash -= s.cost;
    s.unlocked = true;
    soundEngine.playLevelUp();
    this.pushToast(`Stand ${s.id} (${s.maxSize}${s.jetbridge ? ' Jetbridge' : ''}) opened!`, 'success');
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

  public buyVehicle(type: VehicleType): boolean {
    const spec = VEHICLE_SPECS[type];
    const current = this.vehicles.filter((v) => v.type === type).length;
    if (current >= spec.maxCount) return false;
    const cost = getVehiclePurchaseCost(type, current);
    if (this.cash < cost) return false;
    this.cash -= cost;
    this.vehicles.push(this.createVehicle(type, current));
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
    soundEngine.playLevelUp();
    this.pushToast(`Contract signed with ${spec.name} (${spec.iata})!`, 'success');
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

  public getVehicleHomePreview(type: VehicleType): Vec2 {
    return getVehicleHomePos(type, 0);
  }
}
