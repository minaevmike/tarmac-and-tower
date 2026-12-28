import React from 'react';
import {
  X,
  Building2,
  Truck,
  Plane,
  Radio,
  Sun,
  Sunset,
  Moon,
  Clock,
  RotateCcw,
  Zap,
  Check,
} from 'lucide-react';
import {
  AIRLINE_SPECS,
  CREW_SPEED_COSTS,
  CREW_SPEED_MAX_LEVEL,
  SUPERVISOR_COST,
  TOWER_ASSISTANT_COST,
  TOWER_ASSISTANT_MIN_LEVEL,
  VEHICLE_ORDER,
  VEHICLE_SPECS,
  getAirlineLoyaltyTier,
  getCrewSpeedMultiplier,
  getVehiclePurchaseCost,
} from '../game/data';
import type { TimeMode, UISnapshot, VehicleType } from '../game/types';

export type ShopTab = 'stands' | 'fleet' | 'airlines' | 'tower';

interface ShopModalProps {
  open: boolean;
  tab: ShopTab;
  snap: UISnapshot;
  onChangeTab: (tab: ShopTab) => void;
  onClose: () => void;
  onUnlockStand: (id: string) => void;
  onBuySupervisor: (id: string) => void;
  onToggleSupervisor: (id: string) => void;
  onBuyVehicle: (type: VehicleType) => void;
  onUpgradeCrewSpeed: () => void;
  onUnlockAirline: (iata: string) => void;
  onUnlockTowerAssistant: () => void;
  onToggleTowerAssistant: () => void;
  onSetTimeMode: (mode: TimeMode) => void;
  onResetSave: () => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  open,
  tab,
  snap,
  onChangeTab,
  onClose,
  onUnlockStand,
  onBuySupervisor,
  onToggleSupervisor,
  onBuyVehicle,
  onUpgradeCrewSpeed,
  onUnlockAirline,
  onUnlockTowerAssistant,
  onToggleTowerAssistant,
  onSetTimeMode,
  onResetSave,
}) => {
  if (!open) return null;

  const crewNextCost = snap.crewSpeedLevel < CREW_SPEED_MAX_LEVEL ? CREW_SPEED_COSTS[snap.crewSpeedLevel] : 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="shop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Innsbruck Operations Shop</h2>
            <p className="modal-sub">Available Budget: <strong>€{snap.cash.toLocaleString()}</strong></p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close shop">
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs">
          <button className={`m-tab ${tab === 'stands' ? 'active' : ''}`} onClick={() => onChangeTab('stands')}>
            <Building2 size={15} /> Stands
          </button>
          <button className={`m-tab ${tab === 'fleet' ? 'active' : ''}`} onClick={() => onChangeTab('fleet')}>
            <Truck size={15} /> Fleet
          </button>
          <button className={`m-tab ${tab === 'airlines' ? 'active' : ''}`} onClick={() => onChangeTab('airlines')}>
            <Plane size={15} /> Airlines
          </button>
          <button className={`m-tab ${tab === 'tower' ? 'active' : ''}`} onClick={() => onChangeTab('tower')}>
            <Radio size={15} /> Tower
          </button>
        </div>

        <div className="modal-body">
          {tab === 'stands' && (
            <div className="shop-list">
              {snap.stands.map((s) => (
                <div key={s.id} className="shop-card">
                  <div className="sc-info">
                    <div className="sc-title">
                      <strong>Stand {s.id}</strong>
                      <span className={`size-chip size-${s.maxSize}`}>Max {s.maxSize}</span>
                      {s.jetbridge && <span className="jb-chip">Jetbridge (+25% speed)</span>}
                    </div>
                    <div className="sc-desc">
                      {s.unlocked
                        ? s.supervisorUnlocked
                          ? `Ramp Supervisor ${s.supervisorEnabled ? 'active (auto-dispatches crews)' : 'paused'}`
                          : 'Hire a Ramp Supervisor to auto-handle this gate'
                        : `Expand apron to serve ${s.maxSize} aircraft`}
                    </div>
                  </div>
                  <div className="sc-actions">
                    {!s.unlocked ? (
                      <button
                        className="buy-btn"
                        disabled={snap.cash < s.cost}
                        onClick={() => onUnlockStand(s.id)}
                      >
                        Unlock · €{s.cost.toLocaleString()}
                      </button>
                    ) : !s.supervisorUnlocked ? (
                      <button
                        className="buy-btn secondary"
                        disabled={snap.cash < SUPERVISOR_COST}
                        onClick={() => onBuySupervisor(s.id)}
                      >
                        Auto Crew · €{SUPERVISOR_COST.toLocaleString()}
                      </button>
                    ) : (
                      <button
                        className={`toggle-btn ${s.supervisorEnabled ? 'on' : ''}`}
                        onClick={() => onToggleSupervisor(s.id)}
                      >
                        {s.supervisorEnabled ? 'Auto ON' : 'Auto OFF'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'fleet' && (
            <div className="shop-list">
              <div className="shop-card highlight">
                <div className="sc-info">
                  <div className="sc-title">
                    <Zap size={15} />
                    <strong>Ground Crew Training</strong>
                    <span className="jb-chip">Lv.{snap.crewSpeedLevel}/{CREW_SPEED_MAX_LEVEL}</span>
                  </div>
                  <div className="sc-desc">
                    All services run at <strong>{Math.round(getCrewSpeedMultiplier(snap.crewSpeedLevel) * 100)}%</strong> speed
                  </div>
                </div>
                <div className="sc-actions">
                  {snap.crewSpeedLevel >= CREW_SPEED_MAX_LEVEL ? (
                    <span className="maxed-pill"><Check size={14} /> Maxed</span>
                  ) : (
                    <button
                      className="buy-btn"
                      disabled={snap.cash < crewNextCost}
                      onClick={onUpgradeCrewSpeed}
                    >
                      Upgrade · €{crewNextCost.toLocaleString()}
                    </button>
                  )}
                </div>
              </div>

              {VEHICLE_ORDER.map((type) => {
                const spec = VEHICLE_SPECS[type];
                const summary = snap.vehicleSummary[type];
                const cost = getVehiclePurchaseCost(type, summary.total);
                const maxed = summary.total >= spec.maxCount;
                return (
                  <div key={type} className="shop-card">
                    <div className="sc-info">
                      <div className="sc-title">
                        <span className="vehicle-swatch" style={{ background: spec.color, borderColor: spec.accentColor }} />
                        <strong>{spec.name}</strong>
                        <span className="count-pill">
                          {summary.total}/{spec.maxCount} ({summary.idle} idle)
                        </span>
                      </div>
                      <div className="sc-desc">Handle multiple stands simultaneously without waiting.</div>
                    </div>
                    <div className="sc-actions">
                      {maxed ? (
                        <span className="maxed-pill"><Check size={14} /> Max Fleet</span>
                      ) : (
                        <button
                          className="buy-btn"
                          disabled={snap.cash < cost}
                          onClick={() => onBuyVehicle(type)}
                        >
                          Buy +1 · €{cost.toLocaleString()}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'airlines' && (
            <div className="shop-list">
              {AIRLINE_SPECS.map((airline) => {
                const unlocked = snap.unlockedAirlines.includes(airline.iata);
                const loyalty = snap.airlineLoyalty[airline.iata] ?? 0;
                const { tier, bonusPct, nextTierXp } = getAirlineLoyaltyTier(loyalty);
                const lockedLevel = snap.level < airline.minLevel;

                return (
                  <div key={airline.iata} className="shop-card">
                    <div className="sc-info">
                      <div className="sc-title">
                        <span className="airline-badge" style={{ background: airline.tailColor, color: airline.textColor }}>
                          {airline.iata}
                        </span>
                        <strong>{airline.name}</strong>
                        {airline.isCargo && <span className="cargo-chip">CARGO +15%</span>}
                      </div>
                      <div className="sc-desc">
                        Routes: {airline.routes.join(', ')} · Fleet: {airline.allowedAircraft.map((a) => a.toUpperCase()).join(', ')}
                      </div>
                      {unlocked && (
                        <div className="loyalty-line">
                          Tier {tier} (+{bonusPct}% pay) · {loyalty}/{nextTierXp} XP
                        </div>
                      )}
                    </div>
                    <div className="sc-actions">
                      {unlocked ? (
                        <span className="maxed-pill"><Check size={14} /> Active</span>
                      ) : lockedLevel ? (
                        <span className="locked-pill">Lv.{airline.minLevel} req.</span>
                      ) : (
                        <button
                          className="buy-btn"
                          disabled={snap.cash < airline.unlockCost}
                          onClick={() => onUnlockAirline(airline.iata)}
                        >
                          Sign · €{airline.unlockCost.toLocaleString()}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'tower' && (
            <div className="shop-list">
              <div className="shop-card highlight">
                <div className="sc-info">
                  <div className="sc-title">
                    <Radio size={15} />
                    <strong>Tower Assistant (Auto-ATC)</strong>
                  </div>
                  <div className="sc-desc">
                    Automatically clears landings, assigns free compatible stands, and clears takeoffs for a relaxing diorama mode.
                  </div>
                </div>
                <div className="sc-actions">
                  {snap.towerAssistantUnlocked ? (
                    <button
                      className={`toggle-btn ${snap.towerAssistantEnabled ? 'on' : ''}`}
                      onClick={onToggleTowerAssistant}
                    >
                      {snap.towerAssistantEnabled ? 'Auto-ATC ON' : 'Auto-ATC OFF'}
                    </button>
                  ) : snap.level < TOWER_ASSISTANT_MIN_LEVEL ? (
                    <span className="locked-pill">Lv.{TOWER_ASSISTANT_MIN_LEVEL} req.</span>
                  ) : (
                    <button
                      className="buy-btn"
                      disabled={snap.cash < TOWER_ASSISTANT_COST}
                      onClick={onUnlockTowerAssistant}
                    >
                      Unlock · €{TOWER_ASSISTANT_COST.toLocaleString()}
                    </button>
                  )}
                </div>
              </div>

              <div className="shop-card">
                <div className="sc-info">
                  <div className="sc-title">
                    <strong>Time of Day Lighting</strong>
                  </div>
                  <div className="sc-desc">Choose the Alpine lighting mood for Innsbruck.</div>
                </div>
                <div className="time-btns">
                  {(
                    [
                      { id: 'auto', label: 'Auto', icon: <Clock size={13} /> },
                      { id: 'day', label: 'Day', icon: <Sun size={13} /> },
                      { id: 'sunset', label: 'Dusk', icon: <Sunset size={13} /> },
                      { id: 'night', label: 'Night', icon: <Moon size={13} /> },
                    ] as Array<{ id: TimeMode; label: string; icon: React.ReactNode }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      className={`time-chip ${snap.timeMode === m.id ? 'active' : ''}`}
                      onClick={() => onSetTimeMode(m.id)}
                    >
                      {m.icon} {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="shop-card">
                <div className="sc-info">
                  <div className="sc-title"><strong>Airport Stats</strong></div>
                  <div className="sc-desc">
                    Flights Completed: <strong>{snap.flightsCompleted}</strong> · Lifetime Earnings: <strong>€{snap.totalEarned.toLocaleString()}</strong>
                  </div>
                </div>
                <button
                  className="danger-btn"
                  onClick={() => {
                    if (window.confirm('Reset all Innsbruck airport progress and start fresh?')) {
                      onResetSave();
                      onClose();
                    }
                  }}
                >
                  <RotateCcw size={14} /> Reset Save
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
