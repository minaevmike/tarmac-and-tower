import React from 'react';
import {
  Pause,
  Play,
  Volume2,
  VolumeX,
  ShoppingBag,
  Plane,
  Crosshair,
  Sun,
  Sunset,
  Moon,
} from 'lucide-react';
import type { SimSpeed, UISnapshot } from '../game/types';

interface TopBarProps {
  snap: UISnapshot;
  onPauseToggle: () => void;
  onSpeed: (speed: SimSpeed) => void;
  onMuteToggle: () => void;
  onOpenShop: (tab: 'stands' | 'fleet' | 'airlines' | 'tower') => void;
  onResetCam: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  snap,
  onPauseToggle,
  onSpeed,
  onMuteToggle,
  onOpenShop,
  onResetCam,
}) => {
  const xpRange = Math.max(1, snap.xpForNextLevel - snap.xpForCurrentLevel);
  const xpPct = Math.min(100, Math.max(0, ((snap.xp - snap.xpForCurrentLevel) / xpRange) * 100));

  const timeIcon =
    snap.timeOfDay >= 0.7 || snap.timeMode === 'night' ? (
      <Moon size={14} />
    ) : snap.timeOfDay >= 0.45 || snap.timeMode === 'sunset' ? (
      <Sunset size={14} />
    ) : (
      <Sun size={14} />
    );

  return (
    <header className="top-bar">
      <div className="top-group">
        <div className="airport-badge" title="Innsbruck Airport (LOWI)">
          <span className="iata-code">INN</span>
          <span className="airport-sub hide-sm">Innsbruck</span>
        </div>

        <div className="stat-pill cash-pill">
          <span className="currency">€</span>
          <span>{snap.cash.toLocaleString()}</span>
        </div>

        <div className="stat-pill level-pill" title={`Level ${snap.level} · ${snap.flightsCompleted} flights handled`}>
          <span className="lvl-label">Lv.{snap.level}</span>
          <div className="xp-bar-track">
            <div className="xp-bar-fill" style={{ width: `${xpPct}%` }} />
          </div>
        </div>

        <div className={`runway-pill hide-sm ${snap.runwayOccupied ? 'busy' : 'clear'}`}>
          <span className="rwy-dot" />
          <span>{snap.runwayOccupied ? `08 ${snap.runwayOwnerLabel}` : 'RWY 08 Clear'}</span>
        </div>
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

        <button className="icon-btn hide-sm" onClick={onResetCam} title="Center Airport Camera" aria-label="Center camera">
          <Crosshair size={15} />
        </button>

        <button className="icon-btn" onClick={onMuteToggle} title={snap.muted ? 'Unmute audio' : 'Mute audio'} aria-label="Toggle audio">
          {snap.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>

        <button className="action-chip hide-sm" onClick={() => onOpenShop('airlines')}>
          <Plane size={14} />
          <span>Airlines</span>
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
