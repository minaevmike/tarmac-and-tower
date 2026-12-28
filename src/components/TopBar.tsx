import React from 'react';
import {
  Pause,
  Play,
  Volume2,
  VolumeX,
  ShoppingBag,
  Users,
  Sun,
  Sunset,
  Moon,
  ChevronDown,
  Cloud,
  CloudRain,
  Snowflake,
  Wind,
} from 'lucide-react';
import type { ShopTab } from './ShopModal';
import type { SimSpeed, UISnapshot } from '../game/types';

interface TopBarProps {
  snap: UISnapshot;
  onPauseToggle: () => void;
  onSpeed: (speed: SimSpeed) => void;
  onMuteToggle: () => void;
  onOpenShop: (tab: ShopTab) => void;
  onDispatchSnowplows: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  snap,
  onPauseToggle,
  onSpeed,
  onMuteToggle,
  onOpenShop,
  onDispatchSnowplows,
}) => {
  const xpRange = Math.max(1, snap.xpForNextLevel - snap.xpForCurrentLevel);
  const xpPct = Math.min(100, Math.max(0, ((snap.xp - snap.xpForCurrentLevel) / xpRange) * 100));

  const timeIcon =
    snap.timeMode === 'night' || (snap.timeMode === 'auto' && snap.timeOfDay >= 0.69 && snap.timeOfDay < 0.92) ? (
      <Moon size={14} />
    ) : snap.timeMode === 'sunset' || (snap.timeMode === 'auto' && (snap.timeOfDay >= 0.48 || snap.timeOfDay < 0.07)) ? (
      <Sunset size={14} />
    ) : (
      <Sun size={14} />
    );

  const weatherIcon =
    snap.weather === 'snow' ? (
      <Snowflake size={13} />
    ) : snap.weather === 'rain' ? (
      <CloudRain size={13} />
    ) : snap.weather === 'sandstorm' ? (
      <Wind size={13} />
    ) : snap.weather === 'cloudy' ? (
      <Cloud size={13} />
    ) : (
      <Sun size={13} />
    );

  const weatherClass = snap.snowplowActive
    ? 'plowing'
    : snap.runwaySnowClosed
      ? 'snow-closed'
      : snap.runwaySnow >= 45
        ? 'snow-warn'
        : snap.weather === 'sandstorm'
          ? 'sand'
          : snap.weather === 'snow'
            ? 'snow'
            : snap.weather === 'rain'
              ? 'rain'
              : '';

  const weatherLabel = snap.snowplowActive
    ? `Plowing ${Math.round(snap.snowplowProgress * 100)}%`
    : snap.runwaySnow >= 10
      ? snap.runwaySnowClosed
        ? `${snap.runwaySnow}% Clear!`
        : `${snap.runwaySnow}% Snow`
      : snap.weather === 'sandstorm'
        ? 'Sand'
        : snap.weather.charAt(0).toUpperCase() + snap.weather.slice(1);

  return (
    <header className="top-bar">
      <div className="top-group">
        <button
          className="airport-badge"
          onClick={() => onOpenShop('airports')}
          title={`${snap.airportName} — Click to switch or unlock airports`}
          aria-label={`Current airport ${snap.currentAirportId}. Open airport selector.`}
        >
          <span className="iata-code">{snap.currentAirportId}</span>
          <span className="airport-sub hide-sm">{snap.airportShortName}</span>
          <ChevronDown size={13} />
        </button>

        <div className="stat-pill cash-pill">
          <span className="currency">€</span>
          <span>{snap.cash.toLocaleString()}</span>
        </div>

        <button
          className="stat-pill pax-pill"
          onClick={() => onOpenShop('terminal')}
          title={`Terminal: ${snap.passengersInTerminal}/${snap.passengerCapacity} passengers · ${snap.comfortPct}% comfort · +€${snap.passiveIncomePerMin}/min`}
          aria-label={`Passengers ${snap.passengersInTerminal}, comfort ${snap.comfortPct} percent`}
        >
          <Users size={13} />
          <span>{snap.passengersInTerminal}</span>
          <span className={`comfort-tag ${snap.comfortPct >= 85 ? 'good' : snap.comfortPct >= 70 ? 'mid' : 'low'}`}>
            {snap.comfortPct}%
          </span>
        </button>

        <div className="stat-pill level-pill hide-xs" title={`Level ${snap.level} · ${snap.flightsCompleted} flights handled`}>
          <span className="lvl-label">Lv.{snap.level}</span>
          <div className="xp-bar-track">
            <div className="xp-bar-fill" style={{ width: `${xpPct}%` }} />
          </div>
        </div>

        <button
          className={`weather-pill ${weatherClass}`}
          onClick={() => {
            if (!snap.snowplowActive && snap.runwaySnow >= 10) {
              onDispatchSnowplows();
            } else {
              onOpenShop('tower');
            }
          }}
          title={
            snap.snowplowActive
              ? `Snowplows clearing runway (${Math.round(snap.snowplowProgress * 100)}%)`
              : snap.runwaySnow >= 10
                ? `Runway snow ${snap.runwaySnow}% — Click to dispatch Snowplows!`
                : `Weather: ${snap.weather} — Click to open Tower Weather settings`
          }
          aria-label={`Weather ${snap.weather}, runway snow ${snap.runwaySnow} percent`}
        >
          {weatherIcon}
          <span className={snap.runwaySnow >= 10 || snap.snowplowActive ? '' : 'hide-xs'}>
            {weatherLabel}
          </span>
        </button>

        {snap.runwayConfig === 'single' ? (
          <div
            className={`runway-pill hide-sm ${snap.snowplowActive ? 'plowing' : snap.runwaySnowClosed ? 'snow' : snap.landingRwyBusy ? 'busy' : 'clear'}`}
          >
            <span className="rwy-dot" />
            <span>{snap.landingRwyBusy ? `${snap.landingRwyLabel} ${snap.landingRwyOwnerLabel}` : `RWY ${snap.landingRwyLabel}`}</span>
          </div>
        ) : (
          <div className="rwy-dual-wrap hide-sm">
            <div
              className={`runway-pill ${snap.snowplowActive ? 'plowing' : snap.runwaySnowClosed ? 'snow' : snap.landingRwyBusy ? 'busy' : 'clear'}`}
            >
              <span className="rwy-dot" />
              <span>L {snap.landingRwyLabel}</span>
            </div>
            <div
              className={`runway-pill ${snap.snowplowActive ? 'plowing' : snap.runwaySnowClosed ? 'snow' : snap.takeoffRwyBusy ? 'busy' : 'clear'}`}
            >
              <span className="rwy-dot" />
              <span>T/O {snap.takeoffRwyLabel}</span>
            </div>
          </div>
        )}
      </div>

      <div className="top-group">
        <div className="speed-group" role="group" aria-label="Simulation speed">
          <button
            className={`icon-btn ${snap.paused ? 'active' : ''}`}
            onClick={onPauseToggle}
            title="Pause / Resume (Space)"
            aria-label={snap.paused ? 'Resume' : 'Pause'}
          >
            {snap.paused ? <Play size={14} /> : <Pause size={14} />}
          </button>
          {([1, 2, 4] as SimSpeed[]).map((spd) => (
            <button
              key={spd}
              className={`speed-btn ${!snap.paused && snap.simSpeed === spd ? 'active' : ''}`}
              onClick={() => onSpeed(spd)}
              aria-label={`Speed ${spd}x`}
            >
              {spd}x
            </button>
          ))}
        </div>

        <button className="icon-btn" onClick={onMuteToggle} title={snap.muted ? 'Unmute audio' : 'Mute audio'} aria-label="Toggle audio">
          {snap.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>

        <button
          className="action-chip primary"
          onClick={() => onOpenShop('stands')}
          aria-label={`Open Shop${snap.affordableCount > 0 ? ` (${snap.affordableCount} upgrades available)` : ''}`}
        >
          {timeIcon}
          <ShoppingBag size={14} />
          <span className="hide-xs">Shop</span>
          {snap.affordableCount > 0 && <span className="badge-dot">{snap.affordableCount}</span>}
        </button>
      </div>
    </header>
  );
};
