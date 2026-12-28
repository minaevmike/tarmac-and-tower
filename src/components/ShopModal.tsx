import React from 'react';
import {
  X,
  Globe2,
  Building2,
  Store,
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
  Users,
  Cloud,
  CloudRain,
  Snowflake,
  Wind,
} from 'lucide-react';
import { AIRPORT_CONFIGS, AIRPORT_ORDER } from '../game/airports';
import {
  AIRCRAFT_SIZE_META,
  AIRCRAFT_SIZE_ORDER,
  AIRCRAFT_SPECS,
  AIRLINE_CONTRACT_TIERS,
  AIRLINE_INVEST_GAIN,
  AIRLINE_SPECS,
  CREW_SPEED_COSTS,
  CREW_SPEED_MAX_LEVEL,
  FACILITY_SPECS,
  SIZE_ORDER,
  SUPERVISOR_COST,
  TOWER_ASSISTANT_COST,
  TOWER_ASSISTANT_MIN_LEVEL,
  VEHICLE_ORDER,
  VEHICLE_SPECS,
  getAirlineInvestCost,
  getAirlineLoyaltyTier,
  getCrewSpeedMultiplier,
  getFacilityUpgradeCost,
  getVehiclePurchaseCost,
} from '../game/data';
import type { AirportId, FacilityType, TimeMode, UISnapshot, VehicleType, WeatherMode, WeatherType } from '../game/types';

export type ShopTab = 'airports' | 'stands' | 'terminal' | 'fleet' | 'airlines' | 'tower';

interface ShopModalProps {
  open: boolean;
  tab: ShopTab;
  snap: UISnapshot;
  onChangeTab: (tab: ShopTab) => void;
  onClose: () => void;
  onUnlockAirport: (id: AirportId) => void;
  onSwitchAirport: (id: AirportId) => void;
  onUnlockTerminal: (id: string) => void;
  onUnlockStand: (id: string) => void;
  onBuyAirBridge: (id: string) => void;
  onBuySupervisor: (id: string) => void;
  onToggleSupervisor: (id: string) => void;
  onUpgradeFacility: (type: FacilityType) => void;
  onBuyVehicle: (type: VehicleType) => void;
  onUpgradeCrewSpeed: () => void;
  onUnlockAirline: (iata: string) => void;
  onInvestAirline: (iata: string) => void;
  onUpgradeAirlineContract: (iata: string) => void;
  onUnlockTowerAssistant: () => void;
  onToggleTowerAssistant: () => void;
  onSetTimeMode: (mode: TimeMode) => void;
  onSetWeatherMode: (mode: WeatherMode) => void;
  onDispatchSnowplows: () => void;
  onResetSave: () => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  open,
  tab,
  snap,
  onChangeTab,
  onClose,
  onUnlockAirport,
  onSwitchAirport,
  onUnlockTerminal,
  onUnlockStand,
  onBuyAirBridge,
  onBuySupervisor,
  onToggleSupervisor,
  onUpgradeFacility,
  onBuyVehicle,
  onUpgradeCrewSpeed,
  onUnlockAirline,
  onInvestAirline,
  onUpgradeAirlineContract,
  onUnlockTowerAssistant,
  onToggleTowerAssistant,
  onSetTimeMode,
  onSetWeatherMode,
  onDispatchSnowplows,
  onResetSave,
}) => {
  if (!open) return null;

  const crewNextCost = snap.crewSpeedLevel < CREW_SPEED_MAX_LEVEL ? CREW_SPEED_COSTS[snap.crewSpeedLevel] : 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="shop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{snap.airportName} ({snap.currentAirportId})</h2>
            <p className="modal-sub">
              Budget: <strong>€{snap.cash.toLocaleString()}</strong> · Passive: <strong>+€{snap.passiveIncomePerMin}/min</strong>
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close shop">
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs scrollable-tabs">
          <button className={`m-tab ${tab === 'airports' ? 'active' : ''}`} onClick={() => onChangeTab('airports')}>
            <Globe2 size={14} /> Airports
          </button>
          <button className={`m-tab ${tab === 'stands' ? 'active' : ''}`} onClick={() => onChangeTab('stands')}>
            <Building2 size={14} /> Stands
          </button>
          <button className={`m-tab ${tab === 'terminal' ? 'active' : ''}`} onClick={() => onChangeTab('terminal')}>
            <Store size={14} /> Terminal
          </button>
          <button className={`m-tab ${tab === 'fleet' ? 'active' : ''}`} onClick={() => onChangeTab('fleet')}>
            <Truck size={14} /> Fleet
          </button>
          <button className={`m-tab ${tab === 'airlines' ? 'active' : ''}`} onClick={() => onChangeTab('airlines')}>
            <Plane size={14} /> Airlines
          </button>
          <button className={`m-tab ${tab === 'tower' ? 'active' : ''}`} onClick={() => onChangeTab('tower')}>
            <Radio size={14} /> Tower
          </button>
        </div>

        <div className="modal-body">
          {tab === 'airports' && (
            <div className="shop-list">
              {AIRPORT_ORDER.map((id) => {
                const cfg = AIRPORT_CONFIGS[id];
                const unlocked = snap.unlockedAirports.includes(id);
                const isCurrent = snap.currentAirportId === id;
                const lockedLevel = snap.level < cfg.minLevel;
                const rwyLabel =
                  cfg.runwayConfig === 'parallel'
                    ? `Parallel 2× RWY (${cfg.landingRwyLabel}/${cfg.takeoffRwyLabel})`
                    : cfg.runwayConfig === 'crossing'
                      ? `Crossing 2× RWY (${cfg.landingRwyLabel}/${cfg.takeoffRwyLabel})`
                      : `Single RWY (${cfg.landingRwyLabel})`;

                return (
                  <div key={id} className={`shop-card ${isCurrent ? 'highlight' : ''}`}>
                    <div className="sc-info">
                      <div className="sc-title">
                        <span className="iata-chip">{cfg.id}</span>
                        <strong>{cfg.name}</strong>
                        <span className={`size-chip size-${cfg.maxAircraftSize}`}>
                          Up to {cfg.maxAircraftSize} · {AIRCRAFT_SIZE_META[cfg.maxAircraftSize].label}
                        </span>
                        <span className="jb-chip">{rwyLabel}</span>
                        <span className="count-pill">
                          {cfg.terminals.length} {cfg.terminals.length === 1 ? 'Terminal' : 'Terminals'}
                        </span>
                      </div>
                      <div className="sc-desc">
                        {cfg.country} · {cfg.tagline} · <strong>{cfg.payoutMult}× pay</strong>
                      </div>
                    </div>
                    <div className="sc-actions">
                      {isCurrent ? (
                        <span className="maxed-pill"><Check size={14} /> Active</span>
                      ) : unlocked ? (
                        <button
                          className="buy-btn secondary"
                          onClick={() => {
                            onSwitchAirport(id);
                            onClose();
                          }}
                        >
                          Switch Hub
                        </button>
                      ) : lockedLevel ? (
                        <span className="locked-pill">Lv.{cfg.minLevel} req.</span>
                      ) : (
                        <button
                          className="buy-btn"
                          disabled={snap.cash < cfg.unlockCost}
                          onClick={() => {
                            onUnlockAirport(id);
                            onClose();
                          }}
                        >
                          Buy · €{cfg.unlockCost.toLocaleString()}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'stands' && (
            <div className="shop-list">
              <div className="shop-card highlight size-guide-card">
                <div className="sc-info">
                  <div className="sc-title">
                    <strong>Aircraft Size Guide</strong>
                  </div>
                  <div className="sc-desc">Each stand fits its size and every smaller class below it:</div>
                  <div className="size-guide-bar">
                    {AIRCRAFT_SIZE_ORDER.map((sz) => (
                      <div key={sz} className="size-guide-item">
                        <span className={`size-chip size-${sz}`}>{sz}</span>
                        <div className="sgi-text">
                          <strong>{AIRCRAFT_SIZE_META[sz].label}</strong>
                          <span>{AIRCRAFT_SIZE_META[sz].seats} · {AIRCRAFT_SIZE_META[sz].examples}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {snap.stands.map((s) => {
                const sm = AIRCRAFT_SIZE_META[s.maxSize];
                const parentTerm = snap.terminals.find((t) => t.id === s.terminalId);
                const termLocked = Boolean(parentTerm && !parentTerm.unlocked);
                return (
                <div key={s.id} className="shop-card">
                  <div className="sc-info">
                    <div className="sc-title">
                      <strong>Stand {s.id}</strong>
                      {snap.terminals.length > 1 && (
                        <span className="count-pill">{s.terminalId}</span>
                      )}
                      <span className={`size-chip size-${s.maxSize}`}>
                        Up to {s.maxSize} · {sm.label}
                      </span>
                      {s.airBridgeInstalled && <span className="jb-chip">Air Bridge (+30% speed)</span>}
                    </div>
                    <div className="sc-desc">
                      {termLocked && parentTerm
                        ? `Requires ${parentTerm.name} to be built first`
                        : s.unlocked
                          ? `Fits up to ${sm.label} (${sm.examples}) · ${
                              s.supervisorUnlocked
                                ? `Ramp Supervisor ${s.supervisorEnabled ? 'active' : 'paused'}`
                                : 'Remote stand — upgrade with Air Bridge or Auto-Crew'
                            }`
                          : `Expand apron to serve up to ${sm.label} (${sm.examples})`}
                    </div>
                  </div>
                  <div className="sc-actions multi-actions">
                    {!s.unlocked ? (
                      termLocked && parentTerm ? (
                        <button
                          className="buy-btn"
                          disabled={snap.cash < parentTerm.unlockCost}
                          onClick={() => onUnlockTerminal(parentTerm.id)}
                        >
                          Build {parentTerm.id} · €{parentTerm.unlockCost.toLocaleString()}
                        </button>
                      ) : (
                        <button
                          className="buy-btn"
                          disabled={snap.cash < s.cost}
                          onClick={() => onUnlockStand(s.id)}
                        >
                          Unlock · €{s.cost.toLocaleString()}
                        </button>
                      )
                    ) : (
                      <>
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
                            Auto · €{SUPERVISOR_COST.toLocaleString()}
                          </button>
                        ) : (
                          <button
                            className={`toggle-btn ${s.supervisorEnabled ? 'on' : ''}`}
                            onClick={() => onToggleSupervisor(s.id)}
                          >
                            {s.supervisorEnabled ? 'Auto ON' : 'Auto OFF'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {tab === 'terminal' && (
            <div className="shop-list">
              <div className="shop-card highlight">
                <div className="sc-info">
                  <div className="sc-title">
                    <Users size={15} />
                    <strong>Terminal Passenger Overview</strong>
                    <span className="jb-chip">{snap.comfortPct}% Comfort</span>
                  </div>
                  <div className="sc-desc">
                    <strong>{snap.passengersInTerminal} / {snap.passengerCapacity}</strong> passengers in terminal · Earning{' '}
                    <strong>+€{snap.passiveIncomePerMin.toLocaleString()}/min</strong> from shops, cafes &amp; transport
                  </div>
                </div>
              </div>

              {snap.terminals.length > 1 && (
                <>
                  <div className="section-label">Airport Terminals ({snap.terminals.filter((t) => t.unlocked).length}/{snap.terminals.length} Built)</div>
                  {snap.terminals.map((t) => (
                    <div key={t.id} className={`shop-card ${t.unlocked ? 'highlight' : ''}`}>
                      <div className="sc-info">
                        <div className="sc-title">
                          <span className="iata-chip" style={{ background: t.accentColor }}>{t.id}</span>
                          <strong>{t.name}</strong>
                          <span className="count-pill">{t.unlockedStandCount}/{t.standCount} Stands</span>
                        </div>
                        <div className="sc-desc">
                          {t.capacityBonus > 0 ? `+${t.capacityBonus} pax capacity` : 'Main concourse hub'}
                          {t.incomeBonusPct > 0 ? ` · +${t.incomeBonusPct}% terminal shop income` : ''}
                          {t.unlocked ? ' · Connected via SkyMetro' : ' · Unlocks expansion stands & SkyMetro link'}
                        </div>
                      </div>
                      <div className="sc-actions">
                        {t.unlocked ? (
                          <span className="maxed-pill"><Check size={14} /> Open</span>
                        ) : (
                          <button
                            className="buy-btn"
                            disabled={snap.cash < t.unlockCost}
                            onClick={() => onUnlockTerminal(t.id)}
                          >
                            Build · €{t.unlockCost.toLocaleString()}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}

              {FACILITY_SPECS.map((spec) => {
                const lv = snap.facilities[spec.type] ?? spec.startLevel;
                const maxed = lv >= spec.maxLevel;
                const cost = getFacilityUpgradeCost(spec.type, lv);
                return (
                  <div key={spec.type} className="shop-card">
                    <div className="sc-info">
                      <div className="sc-title">
                        <strong>{spec.name}</strong>
                        <span className="count-pill">Lv.{lv}/{spec.maxLevel}</span>
                      </div>
                      <div className="sc-desc">{spec.description}</div>
                      <div className="level-pips">
                        {Array.from({ length: spec.maxLevel }).map((_, i) => (
                          <span key={i} className={`pip ${i < lv ? 'on' : ''}`} />
                        ))}
                      </div>
                    </div>
                    <div className="sc-actions">
                      {maxed ? (
                        <span className="maxed-pill"><Check size={14} /> Maxed</span>
                      ) : (
                        <button
                          className="buy-btn"
                          disabled={snap.cash < cost}
                          onClick={() => onUpgradeFacility(spec.type)}
                        >
                          {lv === 0 ? 'Build' : 'Upgrade'} · €{cost.toLocaleString()}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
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
                const info = getAirlineLoyaltyTier(loyalty);
                const cLv = snap.airlineContracts[airline.iata] ?? 0;
                const streak = snap.airlineStreaks[airline.iata] ?? 0;
                const lockedLevel = snap.level < airline.minLevel;
                const investCost = getAirlineInvestCost(loyalty);
                const nextContract =
                  cLv < AIRLINE_CONTRACT_TIERS.length - 1 ? AIRLINE_CONTRACT_TIERS[cLv + 1] : null;
                const range = Math.max(1, info.nextTierXp - info.minXp);
                const pct = info.tier >= 5 ? 100 : Math.min(100, Math.max(0, ((loyalty - info.minXp) / range) * 100));

                return (
                  <div key={airline.iata} className={`shop-card ${cLv >= 2 ? 'highlight' : ''}`}>
                    <div className="sc-info">
                      <div className="sc-title">
                        <span className="airline-badge" style={{ background: airline.tailColor, color: airline.textColor }}>
                          {airline.iata}
                        </span>
                        <strong>{airline.name}</strong>
                        {airline.isCargo && <span className="cargo-chip">CARGO +15%</span>}
                        {cLv === 1 && <span className="gold-chip">GOLD CONTRACT</span>}
                        {cLv >= 2 && <span className="plat-chip">PLATINUM HUB</span>}
                        {unlocked && streak >= 2 && <span className="streak-chip">{streak}× On-Time</span>}
                      </div>
                      <div className="sc-desc">
                        Routes: {airline.routes.join(', ')} · Fleet: {airline.allowedAircraft.map((a) => a.toUpperCase()).join(', ')}
                      </div>
                      <div className="fleet-size-row">
                        {Array.from(
                          new Set(airline.allowedAircraft.map((aid) => AIRCRAFT_SPECS[aid]?.size).filter(Boolean))
                        )
                          .sort((a, b) => SIZE_ORDER[a] - SIZE_ORDER[b])
                          .map((sz) => (
                            <span key={sz} className={`size-chip tiny size-${sz}`}>
                              {sz} · {AIRCRAFT_SIZE_META[sz].label}
                            </span>
                          ))}
                      </div>
                      {unlocked && (
                        <>
                          <div className="loyalty-line">
                            T{info.tier} {info.title} · +{info.bonusPct + (AIRLINE_CONTRACT_TIERS[cLv]?.bonusPct ?? 0)}% pay · +{info.slaGraceSec}s grace · -{Math.round(info.fineReductionPct * 100)}% fines
                          </div>
                          <div className="rel-bar-row">
                            <div className="rel-bar-track">
                              <div className="rel-bar-fill" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="rel-bar-text">
                              {info.tier >= 5 ? 'MAX' : `${loyalty}/${info.nextTierXp}`}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="sc-actions multi-actions">
                      {unlocked ? (
                        <>
                          {info.tier < 5 && (
                            <button
                              className="buy-btn secondary"
                              disabled={snap.cash < investCost}
                              onClick={() => onInvestAirline(airline.iata)}
                            >
                              Invest +{AIRLINE_INVEST_GAIN} · €{investCost.toLocaleString()}
                            </button>
                          )}
                          {nextContract ? (
                            <button
                              className="buy-btn"
                              disabled={info.tier < nextContract.minTier || snap.cash < nextContract.cost}
                              onClick={() => onUpgradeAirlineContract(airline.iata)}
                              title={info.tier < nextContract.minTier ? `Requires Relationship Tier ${nextContract.minTier}` : undefined}
                            >
                              {info.tier < nextContract.minTier
                                ? `${nextContract.name} (T${nextContract.minTier})`
                                : `${nextContract.name} · €${nextContract.cost.toLocaleString()}`}
                            </button>
                          ) : (
                            <span className="maxed-pill"><Check size={14} /> Platinum</span>
                          )}
                        </>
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
                    Automatically clears landings, assigns compatible stands, clears takeoffs, and dispatches Snowplows.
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
                  <div className="sc-title"><strong>Time of Day Lighting</strong></div>
                  <div className="sc-desc">Choose the lighting mood for {snap.airportShortName}.</div>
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
                  <div className="sc-title">
                    <Snowflake size={15} />
                    <strong>Weather &amp; Winter Ops</strong>
                  </div>
                  <div className="sc-desc">
                    Regional conditions for {snap.airportShortName}. Snow accumulates on runways and closes them at 80%.
                  </div>
                  {('snow' in AIRPORT_CONFIGS[snap.currentAirportId].weatherWeights || snap.runwaySnow > 0) && (
                    <div className="snow-meter-wrap">
                      <div className="snow-meter-label">
                        <span>Runway Snow</span>
                        <strong>{snap.snowplowActive ? `Plowing ${Math.round(snap.snowplowProgress * 100)}%` : `${snap.runwaySnow}%`}</strong>
                      </div>
                      <div className="snow-meter-track">
                        <div
                          className={`snow-meter-fill ${snap.runwaySnowClosed ? 'closed' : ''}`}
                          style={{ width: `${snap.runwaySnow}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div className="sc-actions multi-actions">
                  <div className="time-btns">
                    {(
                      [
                        { id: 'auto', label: 'Auto', icon: <Clock size={13} /> },
                        ...(Object.keys(AIRPORT_CONFIGS[snap.currentAirportId].weatherWeights) as WeatherType[]).map((w) => ({
                          id: w,
                          label: w === 'sandstorm' ? 'Sand' : w.charAt(0).toUpperCase() + w.slice(1),
                          icon:
                            w === 'snow' ? (
                              <Snowflake size={13} />
                            ) : w === 'rain' ? (
                              <CloudRain size={13} />
                            ) : w === 'sandstorm' ? (
                              <Wind size={13} />
                            ) : w === 'cloudy' ? (
                              <Cloud size={13} />
                            ) : (
                              <Sun size={13} />
                            ),
                        })),
                      ] as Array<{ id: WeatherMode; label: string; icon: React.ReactNode }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        className={`time-chip ${snap.weatherMode === m.id ? 'active' : ''}`}
                        onClick={() => onSetWeatherMode(m.id)}
                      >
                        {m.icon} {m.label}
                      </button>
                    ))}
                  </div>
                  {(snap.runwaySnow >= 10 || snap.snowplowActive) && (
                    <button
                      className="buy-btn secondary"
                      disabled={snap.snowplowActive}
                      onClick={onDispatchSnowplows}
                    >
                      {snap.snowplowActive
                        ? `Plowing ${Math.round(snap.snowplowProgress * 100)}%`
                        : `Dispatch Snowplows`}
                    </button>
                  )}
                </div>
              </div>

              <div className="shop-card">
                <div className="sc-info">
                  <div className="sc-title"><strong>Career Stats</strong></div>
                  <div className="sc-desc">
                    Flights Completed: <strong>{snap.flightsCompleted}</strong> · Lifetime Earnings: <strong>€{snap.totalEarned.toLocaleString()}</strong> · Hubs Unlocked: <strong>{snap.unlockedAirports.length}/{AIRPORT_ORDER.length}</strong>
                  </div>
                </div>
                <button
                  className="danger-btn"
                  onClick={() => {
                    if (window.confirm('Reset all airport progress and start fresh?')) {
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
