import React, { useMemo, useState } from 'react';
import {
  PlaneLanding,
  PlaneTakeoff,
  Clock,
  CheckCircle2,
  Users,
  Briefcase,
  Fuel,
  Utensils,
  Truck,
  Zap,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { AIRCRAFT_SPECS, AIRLINE_MAP, SERVICE_META, canFitStand } from '../game/data';
import type { Flight, ServiceType, UISnapshot } from '../game/types';

interface FlightPanelProps {
  snap: UISnapshot;
  onSelectFlight: (id: string | null) => void;
  onClearLanding: (id: string) => void;
  onAssignStand: (flightId: string, standId: string) => void;
  onDispatchService: (flightId: string, service: ServiceType) => void;
  onDispatchAll: (flightId: string) => void;
  onClearTakeoff: (id: string) => void;
}

type FilterTab = 'arrivals' | 'ground' | 'departures';

function getServiceIcon(type: ServiceType) {
  switch (type) {
    case 'deboard':
    case 'board':
      return <Users size={15} />;
    case 'baggage':
      return <Briefcase size={15} />;
    case 'fuel':
      return <Fuel size={15} />;
    case 'catering':
      return <Utensils size={15} />;
    case 'pushback':
      return <Truck size={15} />;
  }
}

function getFlightPhaseLabel(f: Flight): { label: string; tone: string } {
  switch (f.state) {
    case 'APPROACHING':
      return { label: 'Final Approach', tone: 'blue' };
    case 'LANDING':
      return { label: 'Landing 08', tone: 'cyan' };
    case 'WAIT_STAND':
      return { label: 'Assign Gate', tone: 'amber' };
    case 'TAXI_IN':
      return { label: `Taxi → ${f.standId}`, tone: 'cyan' };
    case 'SERVICING':
      return { label: `Stand ${f.standId}`, tone: f.waitingAlert ? 'amber' : 'blue' };
    case 'PUSHBACK':
      return { label: 'Pushing Back', tone: 'cyan' };
    case 'TAXI_OUT':
      return { label: 'Taxi to 08', tone: 'cyan' };
    case 'HOLD_SHORT':
      return { label: 'Ready T/O', tone: 'emerald' };
    case 'TAKEOFF':
      return { label: 'Taking Off', tone: 'emerald' };
  }
}

function isArrival(f: Flight): boolean {
  return f.state === 'APPROACHING' || f.state === 'LANDING' || f.state === 'WAIT_STAND' || f.state === 'TAXI_IN';
}

function isGround(f: Flight): boolean {
  return f.state === 'SERVICING';
}

function isDeparture(f: Flight): boolean {
  return f.state === 'PUSHBACK' || f.state === 'TAXI_OUT' || f.state === 'HOLD_SHORT' || f.state === 'TAKEOFF';
}

export const FlightPanel: React.FC<FlightPanelProps> = ({
  snap,
  onSelectFlight,
  onClearLanding,
  onAssignStand,
  onDispatchService,
  onDispatchAll,
  onClearTakeoff,
}) => {
  const [tab, setTab] = useState<FilterTab>('arrivals');

  const selected = useMemo(
    () => snap.flights.find((f) => f.id === snap.selectedFlightId) ?? null,
    [snap.flights, snap.selectedFlightId]
  );

  const counts = useMemo(() => {
    let arr = 0;
    let grd = 0;
    let dep = 0;
    for (const f of snap.flights) {
      if (isArrival(f)) arr++;
      else if (isGround(f)) grd++;
      else dep++;
    }
    return { arr, grd, dep };
  }, [snap.flights]);

  const filteredFlights = useMemo(() => {
    return snap.flights.filter((f) => {
      if (tab === 'arrivals') return isArrival(f);
      if (tab === 'ground') return isGround(f);
      return isDeparture(f);
    });
  }, [snap.flights, tab]);

  const renderSelectedCard = (f: Flight) => {
    const airline = AIRLINE_MAP[f.airlineIata];
    const spec = AIRCRAFT_SPECS[f.aircraftId];
    const phase = getFlightPhaseLabel(f);
    const compatibleStands = snap.stands.filter(
      (s) => s.unlocked && !s.occupiedBy && (!s.reservedBy || s.reservedBy === f.id) && canFitStand(f.size, s.maxSize)
    );
    const readyServices = f.services.filter((t) => t.status === 'ready');
    const bonusRemaining = Math.max(0, f.turnaroundTarget - f.serviceTimer);
    const bonusPct = Math.max(0, Math.min(100, (bonusRemaining / Math.max(1, f.turnaroundTarget)) * 100));

    return (
      <div className="selected-card">
        <div className="sel-accent" style={{ background: airline.tailColor }} />
        <div className="sel-header">
          <div>
            <div className="sel-title-row">
              <span className="airline-dot" style={{ background: airline.tailColor }} />
              <strong className="sel-flight-no">{f.flightNumber}</strong>
              <span className={`size-chip size-${f.size}`}>{f.size}</span>
              {f.isCargo && <span className="cargo-chip">CARGO</span>}
            </div>
            <div className="sel-sub">
              {airline.name} · {spec.name}
            </div>
            <div className="sel-route">
              {isDeparture(f) ? `INN → ${f.destination}` : `${f.origin} → INN`}
              <span className="payout-tag">€{f.basePayout.toLocaleString()}</span>
            </div>
          </div>
          <div className="sel-right">
            <span className={`phase-badge tone-${phase.tone}`}>{phase.label}</span>
            <button
              className="close-mini"
              onClick={() => onSelectFlight(null)}
              aria-label="Close flight card"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Approach clearance */}
        {f.state === 'APPROACHING' && (
          <div className="action-stack">
            <button
              className="big-action-btn sky"
              disabled={snap.runwayOccupied}
              onClick={() => onClearLanding(f.id)}
            >
              <PlaneLanding size={18} />
              <span>{snap.runwayOccupied ? `Runway Busy (${snap.runwayOwnerLabel})` : 'Clear to Land · RWY 08'}</span>
            </button>
          </div>
        )}

        {/* Pre-assign or assign stand */}
        {!f.standId && (f.state === 'APPROACHING' || f.state === 'LANDING' || f.state === 'WAIT_STAND') && (
          <div className="stand-picker">
            <div className="mini-label">
              {f.state === 'WAIT_STAND' ? 'Assign a Stand' : 'Pre-Assign Stand (Optional)'}
            </div>
            {compatibleStands.length === 0 ? (
              <div className="empty-hint">No free {f.size}-compatible stands right now.</div>
            ) : (
              <div className="stand-chip-row">
                {compatibleStands.map((s) => (
                  <button
                    key={s.id}
                    className="stand-chip"
                    onClick={() => onAssignStand(f.id, s.id)}
                  >
                    <strong>{s.id}</strong>
                    <span>{s.maxSize}{s.jetbridge ? ' JB' : ''}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Servicing ground crew controls */}
        {f.state === 'SERVICING' && (
          <div className="service-section">
            <div className="bonus-row">
              <div className="bonus-label">
                {f.onTimeBonusLost ? (
                  <span className="cozy-note">Cozy mode — full base pay guaranteed</span>
                ) : (
                  <span className="bonus-good">
                    <Sparkles size={12} /> +20% On-Time Bonus · {Math.ceil(bonusRemaining)}s
                  </span>
                )}
              </div>
              <div className="bonus-track">
                <div
                  className={`bonus-fill ${f.onTimeBonusLost ? 'muted' : ''}`}
                  style={{ width: `${bonusPct}%` }}
                />
              </div>
            </div>

            {readyServices.length > 0 && (
              <button className="big-action-btn emerald" onClick={() => onDispatchAll(f.id)}>
                <Zap size={16} />
                <span>Dispatch Ready ({readyServices.length})</span>
              </button>
            )}

            <div className="service-grid">
              {f.services.map((task) => {
                const vType = SERVICE_META[task.type].vehicleType;
                const avail = task.usesJetbridge && (task.type === 'deboard' || task.type === 'board')
                  ? 'JB'
                  : `${snap.vehicleSummary[vType].idle}/${snap.vehicleSummary[vType].total}`;
                const isReady = task.status === 'ready';
                const isDone = task.status === 'done';
                const isBusy = task.status === 'active' || task.status === 'enroute';
                const isLocked = task.status === 'locked';

                return (
                  <button
                    key={task.type}
                    className={`svc-btn status-${task.status}`}
                    disabled={!isReady}
                    onClick={() => onDispatchService(f.id, task.type)}
                  >
                    <div className="svc-top">
                      {isDone ? <CheckCircle2 size={15} /> : isLocked ? <Lock size={14} /> : getServiceIcon(task.type)}
                      <span className="svc-avail">{isDone ? 'Done' : isBusy ? (task.status === 'enroute' ? 'En route' : `${Math.round(task.progress * 100)}%`) : avail}</span>
                    </div>
                    <div className="svc-name">{task.label}</div>
                    {(isBusy || isDone) && (
                      <div className="svc-bar">
                        <div className="svc-bar-fill" style={{ width: `${isDone ? 100 : task.progress * 100}%` }} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Departure clearance */}
        {f.state === 'HOLD_SHORT' && (
          <div className="action-stack">
            <button
              className="big-action-btn emerald"
              disabled={snap.runwayOccupied}
              onClick={() => onClearTakeoff(f.id)}
            >
              <PlaneTakeoff size={18} />
              <span>{snap.runwayOccupied ? `Runway Busy (${snap.runwayOwnerLabel})` : 'Clear for Takeoff · RWY 08'}</span>
            </button>
          </div>
        )}

        {(f.state === 'LANDING' || f.state === 'TAXI_IN' || f.state === 'PUSHBACK' || f.state === 'TAXI_OUT' || f.state === 'TAKEOFF') && (
          <div className="in-progress-note">
            <Clock size={14} />
            <span>
              {f.standId && f.state === 'LANDING' ? `Rolling out toward Stand ${f.standId}` : `${phase.label}...`}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className={`flight-panel ${selected ? 'has-selected' : ''}`}>
      {selected && renderSelectedCard(selected)}

      <div className="panel-tabs">
        <button
          className={`panel-tab ${tab === 'arrivals' ? 'active' : ''}`}
          onClick={() => setTab('arrivals')}
        >
          Arrivals <span className="tab-count">{counts.arr}</span>
        </button>
        <button
          className={`panel-tab ${tab === 'ground' ? 'active' : ''}`}
          onClick={() => setTab('ground')}
        >
          Ground <span className="tab-count">{counts.grd}</span>
        </button>
        <button
          className={`panel-tab ${tab === 'departures' ? 'active' : ''}`}
          onClick={() => setTab('departures')}
        >
          Departures <span className="tab-count">{counts.dep}</span>
        </button>
      </div>

      <div className="flight-list">
        {filteredFlights.length === 0 ? (
          <div className="empty-list">No flights in this queue right now.</div>
        ) : (
          filteredFlights.map((f) => {
            const airline = AIRLINE_MAP[f.airlineIata];
            const spec = AIRCRAFT_SPECS[f.aircraftId];
            const phase = getFlightPhaseLabel(f);
            const activeSel = f.id === snap.selectedFlightId;
            return (
              <button
                key={f.id}
                className={`flight-strip ${activeSel ? 'selected' : ''} ${f.waitingAlert ? 'alert' : ''}`}
                onClick={() => onSelectFlight(f.id)}
              >
                <span className="strip-bar" style={{ background: airline.tailColor }} />
                <div className="strip-main">
                  <div className="strip-row">
                    <strong>{f.flightNumber}</strong>
                    <span className="strip-ac">{spec.shortName}</span>
                    <span className={`size-chip tiny size-${f.size}`}>{f.size}</span>
                  </div>
                  <div className="strip-row muted">
                    <span>{isDeparture(f) ? `INN → ${f.destination}` : `${f.origin} → INN`}</span>
                    <span className={`phase-text tone-${phase.tone}`}>{phase.label}</span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
