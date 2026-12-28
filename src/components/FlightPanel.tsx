import React, { useEffect, useMemo, useState } from 'react';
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
  Snowflake,
  X,
} from 'lucide-react';
import {
  AIRCRAFT_SIZE_META,
  AIRCRAFT_SIZE_ORDER,
  AIRCRAFT_SPECS,
  AIRLINE_CONTRACT_TIERS,
  AIRLINE_MAP,
  SERVICE_META,
  SIZE_ORDER,
  SUPERVISOR_COST,
  canFitStand,
  getAirlineLoyaltyTier,
} from '../game/data';
import type { Flight, ServiceType, StandState, UISnapshot } from '../game/types';

interface FlightPanelProps {
  snap: UISnapshot;
  onSelectFlight: (id: string | null) => void;
  onSelectStand: (id: string | null) => void;
  onClearLanding: (id: string) => void;
  onAssignStand: (flightId: string, standId: string) => void;
  onDispatchService: (flightId: string, service: ServiceType) => void;
  onDispatchAll: (flightId: string) => void;
  onClearTakeoff: (id: string) => void;
  onUnlockTerminal: (terminalId: string) => void;
  onUnlockStand: (standId: string) => void;
  onBuyAirBridge: (standId: string) => void;
  onBuySupervisor: (standId: string) => void;
  onToggleSupervisor: (standId: string) => void;
  onDispatchSnowplows: () => void;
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

function getFlightPhaseLabel(f: Flight, landingLabel: string, takeoffLabel: string): { label: string; tone: string } {
  switch (f.state) {
    case 'APPROACHING':
      return { label: 'Final Approach', tone: 'blue' };
    case 'LANDING':
      return { label: `Landing ${landingLabel}`, tone: 'cyan' };
    case 'WAIT_STAND':
      return { label: 'Assign Gate', tone: 'amber' };
    case 'TAXI_IN':
      return { label: `Taxi → ${f.standId}`, tone: 'cyan' };
    case 'SERVICING':
      return { label: `Stand ${f.standId}`, tone: f.waitingAlert ? 'amber' : 'blue' };
    case 'PUSHBACK':
      return { label: 'Pushing Back', tone: 'cyan' };
    case 'TAXI_OUT':
      return { label: `Taxi → ${takeoffLabel}`, tone: 'cyan' };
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
  onSelectStand,
  onClearLanding,
  onAssignStand,
  onDispatchService,
  onDispatchAll,
  onClearTakeoff,
  onUnlockTerminal,
  onUnlockStand,
  onBuyAirBridge,
  onBuySupervisor,
  onToggleSupervisor,
  onDispatchSnowplows,
}) => {
  const [tab, setTab] = useState<FilterTab>('arrivals');

  const selected = useMemo(
    () => snap.flights.find((f) => f.id === snap.selectedFlightId) ?? null,
    [snap.flights, snap.selectedFlightId]
  );

  const selectedStand = useMemo(
    () => snap.stands.find((s) => s.id === snap.selectedStandId) ?? null,
    [snap.stands, snap.selectedStandId]
  );

  const counts = useMemo(() => {
    let arr = 0;
    let grd = 0;
    let dep = 0;
    let arrAlert = 0;
    let grdAlert = 0;
    let depAlert = 0;
    for (const f of snap.flights) {
      const needsAct =
        f.waitingAlert ||
        f.state === 'APPROACHING' ||
        f.state === 'WAIT_STAND' ||
        f.state === 'HOLD_SHORT' ||
        (f.state === 'SERVICING' && f.services.some((t) => t.status === 'ready'));
      if (isArrival(f)) {
        arr++;
        if (needsAct) arrAlert++;
      } else if (isGround(f)) {
        grd++;
        if (needsAct) grdAlert++;
      } else {
        dep++;
        if (needsAct) depAlert++;
      }
    }
    return { arr, grd, dep, arrAlert, grdAlert, depAlert };
  }, [snap.flights]);

  // Auto-sync queue tab when a flight is selected from the 3D scene or Tab shortcut
  useEffect(() => {
    if (!snap.selectedFlightId) return;
    const f = snap.flights.find((item) => item.id === snap.selectedFlightId);
    if (!f) return;
    if (isArrival(f)) setTab('arrivals');
    else if (isGround(f)) setTab('ground');
    else setTab('departures');
  }, [snap.selectedFlightId]);

  // Highest-priority flight needing attention (not already selected)
  const urgentFlight = useMemo(() => {
    const f =
      snap.flights.find((x) => x.id !== snap.selectedFlightId && x.state === 'HOLD_SHORT') ??
      snap.flights.find((x) => x.id !== snap.selectedFlightId && x.state === 'WAIT_STAND') ??
      snap.flights.find(
        (x) =>
          x.id !== snap.selectedFlightId &&
          x.state === 'SERVICING' &&
          x.services.some((s) => s.status === 'ready')
      ) ??
      snap.flights.find((x) => x.id !== snap.selectedFlightId && x.state === 'APPROACHING') ??
      null;
    if (!f) return null;
    const actionLabel =
      f.state === 'HOLD_SHORT'
        ? 'Clear T/O'
        : f.state === 'WAIT_STAND'
          ? 'Assign Gate'
          : f.state === 'SERVICING'
            ? 'Dispatch Crew'
            : 'Clear to Land';
    return { flight: f, actionLabel };
  }, [snap.flights, snap.selectedFlightId]);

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
    const tierInfo = getAirlineLoyaltyTier(snap.airlineLoyalty[f.airlineIata] ?? 0);
    const cLv = snap.airlineContracts[f.airlineIata] ?? 0;
    const contractName = AIRLINE_CONTRACT_TIERS[cLv]?.name ?? 'Standard';
    const phase = getFlightPhaseLabel(f, snap.landingRwyLabel, snap.takeoffRwyLabel);
    const compatibleStands = snap.stands.filter(
      (s) => s.unlocked && !s.occupiedBy && (!s.reservedBy || s.reservedBy === f.id) && canFitStand(f.size, s.maxSize)
    );
    const readyServices = f.services.filter((t) => t.status === 'ready');
    const bonusRemaining = Math.max(0, f.turnaroundTarget - f.serviceTimer);
    const bonusPct = Math.max(0, Math.min(100, (bonusRemaining / Math.max(1, f.turnaroundTarget)) * 100));
    const isDelayed = f.delaySeconds > 0;
    const isSevere = f.delaySeconds > 45;

    return (
      <div className="selected-card">
        <div className="sel-accent" style={{ background: airline.tailColor }} />
        <div className="sel-header">
          <div>
            <div className="sel-title-row">
              <span className="airline-dot" style={{ background: airline.tailColor }} />
              <strong className="sel-flight-no">{f.flightNumber}</strong>
              <span
                className={`size-chip size-${f.size}`}
                title={`${AIRCRAFT_SIZE_META[f.size].label} (${AIRCRAFT_SIZE_META[f.size].seats}) · e.g. ${AIRCRAFT_SIZE_META[f.size].examples}`}
              >
                {f.size} · {AIRCRAFT_SIZE_META[f.size].label}
              </span>
              {f.isCargo && <span className="cargo-chip">CARGO</span>}
              {cLv === 1 && <span className="gold-chip">GOLD</span>}
              {cLv >= 2 && <span className="plat-chip">PLAT</span>}
            </div>
            <div className="sel-sub">
              {airline.name} · {spec.name} · T{tierInfo.tier} {tierInfo.title}
              {cLv > 0 ? ` (${contractName})` : ''}
            </div>
            <div className="sel-route">
              {isDeparture(f) ? `${snap.currentAirportId} → ${f.destination}` : `${f.origin} → ${snap.currentAirportId}`}
              <span className="payout-tag">€{f.basePayout.toLocaleString()}</span>
              {!f.isCargo && <span className="pax-mini">{f.pax} pax</span>}
            </div>
          </div>
          <div className="sel-right">
            {f.standId && f.state === 'SERVICING' ? (
              <button
                className={`phase-badge clickable tone-${phase.tone}`}
                onClick={() => onSelectStand(f.standId)}
                title={`View Stand ${f.standId} stats & upgrades`}
              >
                {phase.label}
              </button>
            ) : (
              <span className={`phase-badge tone-${phase.tone}`}>{phase.label}</span>
            )}
            <button
              className="close-mini"
              onClick={() => onSelectFlight(null)}
              aria-label="Close flight card"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {f.state === 'APPROACHING' && (
          <div className="action-stack">
            {snap.runwaySnowClosed && !snap.snowplowActive && (
              <button className="big-action-btn snow" onClick={onDispatchSnowplows}>
                <Snowflake size={18} />
                <span>Clear Snow from Runway ({snap.runwaySnow}%)</span>
              </button>
            )}
            <button
              className="big-action-btn sky"
              disabled={snap.landingRwyBusy}
              onClick={() => onClearLanding(f.id)}
            >
              <PlaneLanding size={18} />
              <span>
                {snap.snowplowActive
                  ? `Snowplows Clearing (${Math.round(snap.snowplowProgress * 100)}%)`
                  : snap.runwaySnowClosed
                    ? `RWY ${snap.landingRwyLabel} Snowbound`
                    : snap.landingRwyBusy
                      ? `RWY ${snap.landingRwyLabel} Busy (${snap.landingRwyOwnerLabel})`
                      : `Clear to Land · RWY ${snap.landingRwyLabel}`}
              </span>
            </button>
          </div>
        )}

        {!f.standId && (f.state === 'APPROACHING' || f.state === 'LANDING' || f.state === 'WAIT_STAND') && (
          <div className="stand-picker">
            <div className="mini-label">
              {f.state === 'WAIT_STAND'
                ? `Assign a Stand (needs ${f.size}+)`
                : `Pre-Assign Stand (needs ${f.size}+)`}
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
                    <span>{s.maxSize}{s.airBridgeInstalled ? ' AB' : ''}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {f.state === 'SERVICING' && (
          <div className="service-section">
            <div className="bonus-row">
              <div className="bonus-label">
                {isDelayed ? (
                  <span className={isSevere ? 'delay-severe' : 'delay-warn'}>
                    {isSevere ? 'Severe Delay' : 'Delayed'} +{Math.ceil(f.delaySeconds)}s · Fine -€{f.delayPenaltyCash.toLocaleString()}
                    {f.delayPenaltyRel > 0 ? ` · -${f.delayPenaltyRel} Rel` : ''}
                  </span>
                ) : (
                  <span className="bonus-good">
                    <Sparkles size={12} /> +20% On-Time Bonus · {Math.ceil(bonusRemaining)}s
                  </span>
                )}
              </div>
              <div className="bonus-track">
                <div
                  className={`bonus-fill ${isDelayed ? (isSevere ? 'severe' : 'warn') : ''}`}
                  style={{ width: `${isDelayed ? 100 : bonusPct}%` }}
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
                const avail =
                  task.usesJetbridge && (task.type === 'deboard' || task.type === 'board')
                    ? 'AB'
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
                      <span className="svc-avail">
                        {isDone ? 'Done' : isBusy ? (task.status === 'enroute' ? 'En route' : `${Math.round(task.progress * 100)}%`) : avail}
                      </span>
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

        {f.state === 'HOLD_SHORT' && (
          <div className="action-stack">
            {isDelayed && (
              <div className={`delay-inline ${isSevere ? 'severe' : 'warn'}`}>
                {isSevere ? 'Severe Delay' : 'Delayed'} +{Math.ceil(f.delaySeconds)}s · Fine -€{f.delayPenaltyCash.toLocaleString()}
                {f.delayPenaltyRel > 0 ? ` · -${f.delayPenaltyRel} Rel` : ''}
              </div>
            )}
            {snap.runwaySnowClosed && !snap.snowplowActive && (
              <button className="big-action-btn snow" onClick={onDispatchSnowplows}>
                <Snowflake size={18} />
                <span>Clear Snow from Runway ({snap.runwaySnow}%)</span>
              </button>
            )}
            <button
              className="big-action-btn emerald"
              disabled={snap.takeoffRwyBusy}
              onClick={() => onClearTakeoff(f.id)}
            >
              <PlaneTakeoff size={18} />
              <span>
                {snap.snowplowActive
                  ? `Snowplows Clearing (${Math.round(snap.snowplowProgress * 100)}%)`
                  : snap.runwaySnowClosed
                    ? `RWY ${snap.takeoffRwyLabel} Snowbound`
                    : snap.takeoffRwyBusy
                      ? `RWY ${snap.takeoffRwyLabel} Busy (${snap.takeoffRwyOwnerLabel})`
                      : `Clear for Takeoff · RWY ${snap.takeoffRwyLabel}`}
              </span>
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

  const renderSelectedStandCard = (s: StandState) => {
    const compatSizes = AIRCRAFT_SIZE_ORDER.filter(
      (sz) => SIZE_ORDER[sz] <= SIZE_ORDER[s.maxSize]
    );
    const meta = AIRCRAFT_SIZE_META[s.maxSize];
    const parentTerm = snap.terminals.find((t) => t.id === s.terminalId);
    const termLocked = Boolean(parentTerm && !parentTerm.unlocked);
    const linkedFlightId = s.occupiedBy ?? s.reservedBy;
    const linkedFlight = linkedFlightId ? snap.flights.find((f) => f.id === linkedFlightId) ?? null : null;
    const statusLabel = termLocked
      ? `${s.terminalId} Locked`
      : !s.unlocked
        ? 'Locked'
        : s.occupiedBy
          ? 'Occupied'
          : s.reservedBy
            ? 'Reserved'
            : 'Available';
    const statusTone = !s.unlocked ? 'blue' : s.occupiedBy ? 'amber' : s.reservedBy ? 'cyan' : 'emerald';
    const shortfall = Math.max(0, s.cost - snap.cash);

    return (
      <div className="selected-card">
        <div className="sel-accent" style={{ background: !s.unlocked ? '#64748b' : '#38bdf8' }} />
        <div className="sel-header">
          <div>
            <div className="sel-title-row">
              <strong className="sel-flight-no">Stand {s.id}</strong>
              {snap.terminals.length > 1 && (
                <span className="count-pill">{s.terminalId}</span>
              )}
              <span className={`size-chip size-${s.maxSize}`}>
                Up to {s.maxSize} · {meta.label}
              </span>
              {s.airBridgeInstalled && <span className="jb-chip">Air Bridge</span>}
            </div>
            <div className="sel-sub">
              {termLocked && parentTerm
                ? `Connected to ${parentTerm.name} (build terminal first)`
                : s.unlocked
                  ? s.supervisorUnlocked
                    ? `Auto-Crew ${s.supervisorEnabled ? 'ON' : 'OFF'} · Ready for ops`
                    : 'Remote stand — tap below to upgrade'
                  : `Expansion pad at ${snap.airportShortName}`}
            </div>
          </div>
          <div className="sel-right">
            <span className={`phase-badge tone-${statusTone}`}>{statusLabel}</span>
            <button
              className="close-mini"
              onClick={() => onSelectStand(null)}
              aria-label="Close stand card"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="stand-stats-grid">
          <div className="stand-stat-box">
            <span className="ss-label">Fits Aircraft</span>
            <strong className="ss-val">{compatSizes.join(' · ')}</strong>
            <span className="ss-sub">e.g. {meta.examples}</span>
          </div>
          <div className="stand-stat-box">
            <span className="ss-label">Boarding</span>
            <strong className="ss-val">
              {s.airBridgeInstalled ? 'Air Bridge (+30%)' : s.jetbridge ? 'Includes Bridge' : 'Remote Bus'}
            </strong>
          </div>
          <div className="stand-stat-box">
            <span className="ss-label">Flights Handled</span>
            <strong className="ss-val">{s.flightsHandled}</strong>
          </div>
          <div className="stand-stat-box">
            <span className="ss-label">Revenue Earned</span>
            <strong className="ss-val emerald">€{s.revenueEarned.toLocaleString()}</strong>
          </div>
        </div>

        <div className="action-stack">
          {!s.unlocked ? (
            termLocked && parentTerm ? (
              <button
                className="big-action-btn sky"
                disabled={snap.cash < parentTerm.unlockCost}
                onClick={() => onUnlockTerminal(parentTerm.id)}
              >
                {snap.cash >= parentTerm.unlockCost
                  ? `Build ${parentTerm.name} First · €${parentTerm.unlockCost.toLocaleString()}`
                  : `Need €${(parentTerm.unlockCost - snap.cash).toLocaleString()} for ${parentTerm.id}`}
              </button>
            ) : (
              <button
                className="big-action-btn emerald"
                disabled={snap.cash < s.cost}
                onClick={() => onUnlockStand(s.id)}
              >
                {snap.cash >= s.cost
                  ? `Buy Stand ${s.id} · €${s.cost.toLocaleString()}`
                  : `Need €${shortfall.toLocaleString()} more (€${s.cost.toLocaleString()})`}
              </button>
            )
          ) : (
            <>
              {linkedFlight && (
                <button className="big-action-btn sky" onClick={() => onSelectFlight(linkedFlight.id)}>
                  View {linkedFlight.flightNumber} ({s.occupiedBy ? 'Parked' : 'Inbound'})
                </button>
              )}
              <div className="stand-upgrade-row">
                {!s.airBridgeInstalled && (
                  <button
                    className="buy-btn secondary"
                    disabled={snap.cash < s.airBridgeCost}
                    onClick={() => onBuyAirBridge(s.id)}
                  >
                    Air Bridge · €{s.airBridgeCost.toLocaleString()}
                  </button>
                )}
                {!s.supervisorUnlocked ? (
                  <button
                    className="buy-btn"
                    disabled={snap.cash < SUPERVISOR_COST}
                    onClick={() => onBuySupervisor(s.id)}
                  >
                    Auto-Crew · €{SUPERVISOR_COST.toLocaleString()}
                  </button>
                ) : (
                  <button
                    className={`toggle-btn ${s.supervisorEnabled ? 'on' : ''}`}
                    onClick={() => onToggleSupervisor(s.id)}
                  >
                    Auto-Crew {s.supervisorEnabled ? 'ON' : 'OFF'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside className={`flight-panel ${selected || selectedStand ? 'has-selected' : ''}`}>
      {selected ? renderSelectedCard(selected) : selectedStand ? renderSelectedStandCard(selectedStand) : null}

      {(snap.runwaySnow >= 60 || snap.snowplowActive) && (
        <div className={`snow-banner ${snap.snowplowActive ? 'plowing' : snap.runwaySnowClosed ? 'closed' : ''}`}>
          <div className="snow-banner-main">
            <Snowflake size={14} />
            <span>
              {snap.snowplowActive
                ? `Snowplows clearing · ${Math.round(snap.snowplowProgress * 100)}%`
                : snap.runwaySnowClosed
                  ? `Runway snowbound (${snap.runwaySnow}%)`
                  : `Heavy snow (${snap.runwaySnow}%)`}
            </span>
          </div>
          {snap.snowplowActive ? (
            <div className="snow-banner-track">
              <div
                className="snow-banner-fill"
                style={{ width: `${Math.round(snap.snowplowProgress * 100)}%` }}
              />
            </div>
          ) : (
            <button className="snow-banner-btn" onClick={onDispatchSnowplows}>
              Clear Snow
            </button>
          )}
        </div>
      )}

      {urgentFlight && (
        <button
          className="urgent-banner"
          onClick={() => onSelectFlight(urgentFlight.flight.id)}
          title="Jump to next urgent flight (Tab)"
        >
          <span className="urgent-dot" />
          <span className="urgent-text">
            <strong>{urgentFlight.flight.flightNumber}</strong> · {urgentFlight.actionLabel}
          </span>
          <span className="urgent-cta">Tab →</span>
        </button>
      )}

      <div className="panel-tabs">
        <button
          className={`panel-tab ${tab === 'arrivals' ? 'active' : ''}`}
          onClick={() => setTab('arrivals')}
        >
          Arrivals <span className="tab-count">{counts.arr}</span>
          {counts.arrAlert > 0 && <span className="tab-alert-dot" aria-label={`${counts.arrAlert} awaiting action`} />}
        </button>
        <button
          className={`panel-tab ${tab === 'ground' ? 'active' : ''}`}
          onClick={() => setTab('ground')}
        >
          Ground <span className="tab-count">{counts.grd}</span>
          {counts.grdAlert > 0 && <span className="tab-alert-dot" aria-label={`${counts.grdAlert} awaiting action`} />}
        </button>
        <button
          className={`panel-tab ${tab === 'departures' ? 'active' : ''}`}
          onClick={() => setTab('departures')}
        >
          Departures <span className="tab-count">{counts.dep}</span>
          {counts.depAlert > 0 && <span className="tab-alert-dot" aria-label={`${counts.depAlert} awaiting action`} />}
        </button>
      </div>

      <div className="flight-list">
        {filteredFlights.length === 0 ? (
          <div className="empty-list">No flights in this queue right now.</div>
        ) : (
          filteredFlights.map((f) => {
            const airline = AIRLINE_MAP[f.airlineIata];
            const spec = AIRCRAFT_SPECS[f.aircraftId];
            const phase = getFlightPhaseLabel(f, snap.landingRwyLabel, snap.takeoffRwyLabel);
            const activeSel = f.id === snap.selectedFlightId;
            const canQuickLand = f.state === 'APPROACHING' && !snap.landingRwyBusy;
            const canQuickTakeoff = f.state === 'HOLD_SHORT' && !snap.takeoffRwyBusy;
            const readyCount = f.state === 'SERVICING' ? f.services.filter((t) => t.status === 'ready').length : 0;

            return (
              <div
                key={f.id}
                role="button"
                tabIndex={0}
                className={`flight-strip ${activeSel ? 'selected' : ''} ${f.waitingAlert ? 'alert' : ''}`}
                onClick={() => onSelectFlight(f.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onSelectFlight(f.id);
                }}
              >
                <span className="strip-bar" style={{ background: airline.tailColor }} />
                <div className="strip-main">
                  <div className="strip-row">
                    <strong>{f.flightNumber}</strong>
                    <span className="strip-ac">{spec.shortName}</span>
                    {f.delaySeconds > 0 && (
                      <span className={`late-chip ${f.delaySeconds > 45 ? 'severe' : ''}`}>LATE</span>
                    )}
                    <span
                      className={`size-chip tiny size-${f.size}`}
                      title={`${AIRCRAFT_SIZE_META[f.size].label} (${AIRCRAFT_SIZE_META[f.size].seats})`}
                    >
                      {f.size}
                    </span>
                  </div>
                  <div className="strip-row muted">
                    <span>
                      {isDeparture(f)
                        ? `${snap.currentAirportId} → ${f.destination}`
                        : `${f.origin} → ${snap.currentAirportId}`}
                    </span>
                    {canQuickLand ? (
                      <button
                        className="strip-quick-btn sky"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearLanding(f.id);
                        }}
                      >
                        Land
                      </button>
                    ) : canQuickTakeoff ? (
                      <button
                        className="strip-quick-btn emerald"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearTakeoff(f.id);
                        }}
                      >
                        T/O
                      </button>
                    ) : readyCount > 0 ? (
                      <button
                        className="strip-quick-btn emerald"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDispatchAll(f.id);
                        }}
                      >
                        Crew ({readyCount})
                      </button>
                    ) : (
                      <span className={`phase-text tone-${phase.tone}`}>{phase.label}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
