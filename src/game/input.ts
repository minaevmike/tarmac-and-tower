import { AIRPORT } from './airport';
import { GameEngine } from './engine';
import { TILE_H, TILE_W, canvasToWorld, worldToCanvas } from './iso';
import type { CameraState } from './types';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export class InputController {
  private canvas: HTMLCanvasElement;
  private engine: GameEngine;
  public cam: CameraState;
  private targetCam: CameraState | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragMoved = false;
  private lastPan: { x: number; y: number } | null = null;
  private lastPinchDist: number | null = null;
  private downPos: { x: number; y: number } | null = null;
  private onCameraChange?: () => void;

  constructor(canvas: HTMLCanvasElement, engine: GameEngine, onCameraChange?: () => void) {
    this.canvas = canvas;
    this.engine = engine;
    this.onCameraChange = onCameraChange;
    this.cam = {
      x: AIRPORT.defaultCamX,
      y: AIRPORT.defaultCamY,
      zoom: this.computeDefaultZoom(),
    };
    this.bind();
  }

  private computeDefaultZoom(): number {
    const w = this.canvas.clientWidth || window.innerWidth;
    if (w < 600) return 0.44;
    if (w < 900) return 0.56;
    return 0.7;
  }

  public resetCamera(): void {
    this.targetCam = {
      x: AIRPORT.defaultCamX,
      y: AIRPORT.defaultCamY,
      zoom: this.computeDefaultZoom(),
    };
  }

  public zoomBy(factor: number): void {
    this.targetCam = null;
    this.cam.zoom = clamp(this.cam.zoom * factor, 0.42, 2.2);
  }

  public focusWorldPoint(wx: number, wy: number): void {
    this.targetCam = {
      x: clamp(wx, 4, 37),
      y: clamp(wy, 5, 23),
      zoom: this.cam.zoom,
    };
  }

  public update(dt: number): void {
    if (!this.targetCam) return;
    const t = Math.min(1, dt * 6);
    this.cam.x += (this.targetCam.x - this.cam.x) * t;
    this.cam.y += (this.targetCam.y - this.cam.y) * t;
    this.cam.zoom += (this.targetCam.zoom - this.cam.zoom) * t;
    if (
      Math.hypot(this.targetCam.x - this.cam.x, this.targetCam.y - this.cam.y) < 0.04 &&
      Math.abs(this.targetCam.zoom - this.cam.zoom) < 0.004
    ) {
      this.cam = { ...this.targetCam };
      this.targetCam = null;
    }
  }

  private getCanvasCoords(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.getCanvasCoords(e);
    this.pointers.set(e.pointerId, p);
    this.targetCam = null;

    if (this.pointers.size === 1) {
      this.dragMoved = false;
      this.downPos = p;
      this.lastPan = p;
      this.lastPinchDist = null;
    } else if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.dragMoved = true;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.getCanvasCoords(e);
    this.pointers.set(e.pointerId, p);

    const viewW = this.canvas.clientWidth;
    const viewH = this.canvas.clientHeight;

    if (this.pointers.size === 1 && this.lastPan) {
      const dx = p.x - this.lastPan.x;
      const dy = p.y - this.lastPan.y;
      if (this.downPos && Math.hypot(p.x - this.downPos.x, p.y - this.downPos.y) > 8) {
        this.dragMoved = true;
      }
      if (this.dragMoved) {
        // Convert screen pixel pan delta to world coordinates
        const sx = dx / this.cam.zoom;
        const sy = dy / this.cam.zoom;
        const hw = TILE_W * 0.5;
        const hh = TILE_H * 0.5;
        const dwx = (sx / hw + sy / hh) * 0.5;
        const dwy = (sy / hh - sx / hw) * 0.5;
        this.cam.x = clamp(this.cam.x - dwx, 0, 40);
        this.cam.y = clamp(this.cam.y - dwy, 3, 25);
        this.onCameraChange?.();
      }
      this.lastPan = p;
    } else if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (this.lastPinchDist && this.lastPinchDist > 10) {
        const before = canvasToWorld(midX, midY, this.cam, viewW, viewH);
        const factor = dist / this.lastPinchDist;
        this.cam.zoom = clamp(this.cam.zoom * factor, 0.42, 2.2);
        const after = canvasToWorld(midX, midY, this.cam, viewW, viewH);
        this.cam.x = clamp(this.cam.x + (before.x - after.x), 0, 40);
        this.cam.y = clamp(this.cam.y + (before.y - after.y), 3, 25);
      }
      this.lastPinchDist = dist;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const p = this.getCanvasCoords(e);
    const wasTap = this.pointers.size === 1 && !this.dragMoved;
    this.pointers.delete(e.pointerId);

    if (this.pointers.size < 2) {
      this.lastPinchDist = null;
    }
    if (this.pointers.size === 1) {
      this.lastPan = Array.from(this.pointers.values())[0];
    } else {
      this.lastPan = null;
    }

    if (wasTap) {
      this.handleTap(p.x, p.y);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.targetCam = null;
    const p = this.getCanvasCoords(e);
    const viewW = this.canvas.clientWidth;
    const viewH = this.canvas.clientHeight;
    const before = canvasToWorld(p.x, p.y, this.cam, viewW, viewH);
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    this.cam.zoom = clamp(this.cam.zoom * factor, 0.42, 2.2);
    const after = canvasToWorld(p.x, p.y, this.cam, viewW, viewH);
    this.cam.x = clamp(this.cam.x + (before.x - after.x), 0, 40);
    this.cam.y = clamp(this.cam.y + (before.y - after.y), 3, 25);
  };

  private handleTap(cx: number, cy: number): void {
    const viewW = this.canvas.clientWidth;
    const viewH = this.canvas.clientHeight;

    // 1. Check flights first (generous mobile-friendly hit radius)
    let bestFlightId: string | null = null;
    let bestDist = 42;
    for (const f of this.engine.flights) {
      const fp = worldToCanvas(f.x, f.y, f.z + 0.35, this.cam, viewW, viewH);
      const d = Math.hypot(cx - fp.x, cy - fp.y);
      if (d < bestDist) {
        bestDist = d;
        bestFlightId = f.id;
      }
    }

    // 2. If a flight awaiting a stand is selected, allow tapping a free stand directly!
    const selected = this.engine.flights.find((f) => f.id === this.engine.selectedFlightId);
    if (
      selected &&
      !selected.standId &&
      (selected.state === 'APPROACHING' ||
        selected.state === 'LANDING' ||
        selected.state === 'WAIT_STAND')
    ) {
      const wp = canvasToWorld(cx, cy, this.cam, viewW, viewH);
      for (const stand of this.engine.stands) {
        if (!stand.unlocked || stand.occupiedBy || stand.reservedBy) continue;
        if (Math.abs(wp.x - stand.wx) < 2.0 && Math.abs(wp.y - stand.wy) < 2.0) {
          this.engine.assignStand(selected.id, stand.id);
          return;
        }
      }
    }

    if (bestFlightId) {
      this.engine.selectFlight(bestFlightId);
      return;
    }

    // 3. Tapping an occupied stand selects the parked flight
    const wp = canvasToWorld(cx, cy, this.cam, viewW, viewH);
    for (const stand of this.engine.stands) {
      if (stand.occupiedBy && Math.abs(wp.x - stand.wx) < 2.0 && Math.abs(wp.y - stand.wy) < 2.0) {
        this.engine.selectFlight(stand.occupiedBy);
        return;
      }
    }

    // 4. Deselect on empty ground tap
    this.engine.selectFlight(null);
  }

  private bind(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  public destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
  }
}
