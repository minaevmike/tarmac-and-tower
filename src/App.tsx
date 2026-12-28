import React, { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Crosshair, RotateCcw, RotateCw, Eye, EyeOff, Layers, HelpCircle, X } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { FlightPanel } from './components/FlightPanel';
import { ShopModal, type ShopTab } from './components/ShopModal';
import { soundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { ThreeInputController } from './game/threeInput';
import { ThreeSceneRenderer } from './game/threeRenderer';
import type { ServiceType, SimSpeed, UISnapshot } from './game/types';

export const App: React.FC = () => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const inputRef = useRef<ThreeInputController | null>(null);
  const rendererRef = useRef<ThreeSceneRenderer | null>(null);

  const [snap, setSnap] = useState<UISnapshot | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTab, setShopTab] = useState<ShopTab>('stands');
  const [interiorView, setInteriorView] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);

  useEffect(() => {
    if (snap) {
      document.title = `Tarmac & Tower — ${snap.airportShortName} (${snap.currentAirportId})`;
    }
  }, [snap?.currentAirportId, snap?.airportShortName]);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!glCanvas || !overlayCanvas) return;
    const overlayCtx = overlayCanvas.getContext('2d');
    if (!overlayCtx) return;

    const engine = new GameEngine((nextSnap) => setSnap(nextSnap));
    const renderer = new ThreeSceneRenderer(glCanvas, engine);
    const input = new ThreeInputController(glCanvas, engine, renderer.camera);

    engineRef.current = engine;
    inputRef.current = input;
    rendererRef.current = renderer;
    engine.emitSnapshot();

    let viewW = 1;
    let viewH = 1;
    const resize = () => {
      const rect = glCanvas.getBoundingClientRect();
      viewW = Math.max(1, rect.width);
      viewH = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.resize(viewW, viewH);
      overlayCanvas.width = Math.max(1, Math.round(viewW * dpr));
      overlayCanvas.height = Math.max(1, Math.round(viewH * dpr));
      overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(glCanvas);

    let raf = 0;
    let lastTime = performance.now();
    let uiTimer = 0;

    let lastAirportVer = engine.airportVersion;
    const loop = (now: number) => {
      const realDt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;

      engine.tick(realDt);
      if (engine.airportVersion !== lastAirportVer) {
        lastAirportVer = engine.airportVersion;
        renderer.rebuildAirport(engine);
        input.resetCamera();
      }
      input.update(realDt);
      renderer.render(engine, overlayCtx, viewW, viewH);

      uiTimer += realDt;
      if (uiTimer >= 0.12 && (!engine.paused || engine.isSnapshotDirty())) {
        uiTimer = 0;
        engine.emitSnapshot();
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const onUnlockAudio = () => soundEngine.unlock();
    window.addEventListener('pointerdown', onUnlockAudio, { once: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.target instanceof HTMLButtonElement) e.target.blur();
        engine.setPaused(!engine.paused);
      } else if (e.key === '1') {
        engine.setSimSpeed(1);
      } else if (e.key === '2') {
        engine.setSimSpeed(2);
      } else if (e.key === '3') {
        engine.setSimSpeed(4);
      } else if (e.key === 'q' || e.key === 'Q') {
        input.orbitBy(-0.45);
      } else if (e.key === 'e' || e.key === 'E') {
        input.orbitBy(0.45);
      } else if (e.key === 'r' || e.key === 'R') {
        input.resetCamera();
        soundEngine.playClick();
      } else if (e.key === '=' || e.key === '+') {
        input.zoomBy(0.84);
      } else if (e.key === '-' || e.key === '_') {
        input.zoomBy(1.18);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const nextUrgent =
          engine.flights.find((f) => f.state === 'HOLD_SHORT') ??
          engine.flights.find((f) => f.state === 'WAIT_STAND') ??
          engine.flights.find((f) => f.state === 'SERVICING' && f.services.some((s) => s.status === 'ready')) ??
          engine.flights.find((f) => f.state === 'APPROACHING');
        if (nextUrgent) {
          engine.selectFlight(nextUrgent.id);
          input.focusWorldPoint(
            Math.max(4, Math.min(34, nextUrgent.x)),
            Math.max(8, Math.min(20, nextUrgent.y))
          );
        }
      } else if (e.key === 't' || e.key === 'T') {
        setInteriorView((prev) => {
          const next = !prev;
          renderer.setInteriorView(next);
          if (next) input.focusTerminalInterior();
          soundEngine.playClick();
          return next;
        });
      } else if (e.key === 'Escape') {
        setShopOpen(false);
        setControlsOpen(false);
        engine.selectFlight(null);
        engine.selectStand(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onUnlockAudio);
      engine.saveGame();
      input.destroy();
      renderer.dispose();
    };
  }, []);

  const toggleInteriorView = () => {
    setInteriorView((prev) => {
      const next = !prev;
      rendererRef.current?.setInteriorView(next);
      if (next) {
        inputRef.current?.focusTerminalInterior();
      }
      soundEngine.playClick();
      return next;
    });
  };

  const handleSelectFlight = (id: string | null) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.selectFlight(id);
    if (id) {
      const f = engine.flights.find((item) => item.id === id);
      if (f && inputRef.current) {
        inputRef.current.focusWorldPoint(Math.max(4, Math.min(34, f.x)), Math.max(8, Math.min(20, f.y)));
      }
    }
  };

  return (
    <div className="app-shell">
      {snap && (
        <TopBar
          snap={snap}
          onPauseToggle={() => engineRef.current?.setPaused(!snap.paused)}
          onSpeed={(s: SimSpeed) => engineRef.current?.setSimSpeed(s)}
          onMuteToggle={() => engineRef.current?.toggleMute()}
          onOpenShop={(tab) => {
            setShopTab(tab);
            setShopOpen(true);
            soundEngine.playClick();
          }}
          onDispatchSnowplows={() => engineRef.current?.dispatchSnowplows()}
        />
      )}

      <div className="workspace">
        <div className="canvas-wrap">
          <canvas ref={glCanvasRef} className="game-canvas" />
          <canvas ref={overlayCanvasRef} className="overlay-canvas" />

          {snap && snap.toasts.length > 0 && (
            <div className="toast-stack" aria-live="polite">
              {snap.toasts.map((t) => (
                <div key={t.id} className={`toast toast-${t.tone}`}>
                  {t.text}
                </div>
              ))}
            </div>
          )}

          {snap && snap.flightsCompleted === 0 && snap.flights.length > 0 && !shopOpen && (() => {
            const first = snap.flights[0];
            const openStands = snap.stands.filter((s) => s.unlocked);
            const s1 = openStands[0]?.id ?? 'a stand';
            const s2 = openStands[1]?.id;
            let hint: React.ReactNode = null;
            if (first.state === 'APPROACHING') {
              hint = <>Tap <strong>{first.flightNumber}</strong> · Clear to Land · Assign <strong>{s1}</strong> · Drag/Rotate 3D</>;
            } else if (first.state === 'WAIT_STAND') {
              hint = <>Assign <strong>{first.flightNumber}</strong> to Stand <strong>{s1}</strong>{s2 ? <> or <strong>{s2}</strong></> : null}</>;
            } else if (first.state === 'SERVICING' && first.services.some((s) => s.status === 'ready')) {
              hint = <>Tap <strong>Dispatch Ready</strong> on <strong>{first.flightNumber}</strong></>;
            } else if (first.state === 'HOLD_SHORT') {
              hint = <>Tap <strong>Clear for Takeoff</strong> for your first payout!</>;
            }
            return hint ? <div className="hint-pill">{hint}</div> : null;
          })()}

          {controlsOpen && (
            <div className="controls-popover" role="dialog" aria-label="Controls guide">
              <div className="cp-header">
                <strong>Controls &amp; Shortcuts</strong>
                <button
                  className="close-mini"
                  onClick={() => setControlsOpen(false)}
                  aria-label="Close controls guide"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="cp-list">
                <div className="cp-row"><span className="cp-key">Drag / WASD</span><span>Pan camera</span></div>
                <div className="cp-row"><span className="cp-key">Right-Drag / Q·E</span><span>Orbit 3D view</span></div>
                <div className="cp-row"><span className="cp-key">Scroll / + -</span><span>Zoom to cursor</span></div>
                <div className="cp-row"><span className="cp-key">2-Finger Drag</span><span>Pinch, twist &amp; tilt</span></div>
                <div className="cp-row"><span className="cp-key">T</span><span>Inside terminal view</span></div>
                <div className="cp-row"><span className="cp-key">Tab</span><span>Jump to urgent flight</span></div>
                <div className="cp-row"><span className="cp-key">Space · 1·2·3</span><span>Pause · Speed 1x/2x/4x</span></div>
                <div className="cp-row"><span className="cp-key">R / Esc</span><span>Reset view / Close</span></div>
              </div>
            </div>
          )}

          <div className="cam-controls" role="group" aria-label="3D Camera controls">
            <button
              className={`cam-pill-btn ${interiorView ? 'active' : ''}`}
              onClick={toggleInteriorView}
              aria-label="Toggle inside terminal view"
              aria-pressed={interiorView}
              title="Toggle Terminal Interior Cutaway (T)"
            >
              {interiorView ? <EyeOff size={15} /> : <Eye size={15} />}
              <span>{interiorView ? 'Outside' : 'Inside'}</span>
            </button>
            <div className="cam-grid">
              <button
                className="cam-btn"
                onClick={() => inputRef.current?.orbitBy(-0.55)}
                aria-label="Rotate left"
                title="Rotate 3D Left (Q)"
              >
                <RotateCcw size={15} />
              </button>
              <button
                className="cam-btn"
                onClick={() => inputRef.current?.orbitBy(0.55)}
                aria-label="Rotate right"
                title="Rotate 3D Right (E)"
              >
                <RotateCw size={15} />
              </button>
              <button
                className="cam-btn"
                onClick={() => {
                  inputRef.current?.toggleTilt();
                  soundEngine.playClick();
                }}
                aria-label="Toggle top-down or 3D tilt"
                title="Toggle Top-Down / 3D Tilt"
              >
                <Layers size={15} />
              </button>
              <button
                className="cam-btn"
                onClick={() => {
                  if (interiorView) {
                    inputRef.current?.zoomBy(0.82);
                  } else {
                    const f = engineRef.current?.flights.find(
                      (item) => item.id === engineRef.current?.selectedFlightId
                    );
                    inputRef.current?.zoomBy(0.82, f?.x, f?.y);
                  }
                }}
                aria-label="Zoom in"
                title="Zoom in (+)"
              >
                <ZoomIn size={16} />
              </button>
              <button
                className="cam-btn"
                onClick={() => inputRef.current?.zoomBy(1.22)}
                aria-label="Zoom out"
                title="Zoom out (-)"
              >
                <ZoomOut size={16} />
              </button>
              <button
                className="cam-btn"
                onClick={() => {
                  inputRef.current?.resetCamera();
                  soundEngine.playClick();
                }}
                aria-label="Center airport"
                title="Reset Camera (R)"
              >
                <Crosshair size={15} />
              </button>
              <button
                className={`cam-btn ${controlsOpen ? 'active' : ''}`}
                onClick={() => {
                  setControlsOpen((v) => !v);
                  soundEngine.playClick();
                }}
                aria-label="Controls help"
                aria-pressed={controlsOpen}
                title="Controls & Keyboard Shortcuts"
              >
                <HelpCircle size={15} />
              </button>
            </div>
          </div>
        </div>

        {snap && (
          <FlightPanel
            snap={snap}
            onSelectFlight={handleSelectFlight}
            onSelectStand={(id) => engineRef.current?.selectStand(id)}
            onClearLanding={(id) => engineRef.current?.clearLanding(id)}
            onAssignStand={(fid, sid) => engineRef.current?.assignStand(fid, sid)}
            onDispatchService={(fid, svc: ServiceType) => engineRef.current?.dispatchService(fid, svc)}
            onDispatchAll={(fid) => engineRef.current?.dispatchAllReady(fid)}
            onClearTakeoff={(id) => engineRef.current?.clearTakeoff(id)}
            onUnlockTerminal={(id) => engineRef.current?.unlockTerminal(id)}
            onUnlockStand={(id) => engineRef.current?.unlockStand(id)}
            onBuyAirBridge={(id) => engineRef.current?.buyAirBridge(id)}
            onBuySupervisor={(id) => engineRef.current?.buySupervisor(id)}
            onToggleSupervisor={(id) => engineRef.current?.toggleSupervisor(id)}
            onDispatchSnowplows={() => engineRef.current?.dispatchSnowplows()}
          />
        )}
      </div>

      {snap && (
        <ShopModal
          open={shopOpen}
          tab={shopTab}
          snap={snap}
          onChangeTab={setShopTab}
          onClose={() => setShopOpen(false)}
          onUnlockAirport={(id) => engineRef.current?.unlockAirport(id)}
          onSwitchAirport={(id) => engineRef.current?.switchAirport(id)}
          onUnlockTerminal={(id) => engineRef.current?.unlockTerminal(id)}
          onUnlockStand={(id) => engineRef.current?.unlockStand(id)}
          onBuyAirBridge={(id) => engineRef.current?.buyAirBridge(id)}
          onBuySupervisor={(id) => engineRef.current?.buySupervisor(id)}
          onToggleSupervisor={(id) => engineRef.current?.toggleSupervisor(id)}
          onUpgradeFacility={(type) => engineRef.current?.upgradeFacility(type)}
          onBuyVehicle={(type) => engineRef.current?.buyVehicle(type)}
          onUpgradeCrewSpeed={() => engineRef.current?.upgradeCrewSpeed()}
          onUnlockAirline={(iata) => engineRef.current?.unlockAirline(iata)}
          onInvestAirline={(iata) => engineRef.current?.investInAirline(iata)}
          onUpgradeAirlineContract={(iata) => engineRef.current?.upgradeAirlineContract(iata)}
          onUnlockTowerAssistant={() => engineRef.current?.unlockTowerAssistant()}
          onToggleTowerAssistant={() => engineRef.current?.toggleTowerAssistant()}
          onSetTimeMode={(m) => engineRef.current?.setTimeMode(m)}
          onSetWeatherMode={(m) => engineRef.current?.setWeatherMode(m)}
          onDispatchSnowplows={() => engineRef.current?.dispatchSnowplows()}
          onResetSave={() => engineRef.current?.resetSave()}
        />
      )}
    </div>
  );
};

export default App;
