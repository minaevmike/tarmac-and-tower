import * as THREE from 'three';
import { AIRPORT } from './airport';
import { GameEngine } from './engine';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export interface OrbitState {
  targetX: number;
  targetZ: number;
  azimuth: number; // radians around Y axis
  polar: number; // radians down from +Y (0.5 = high overhead, 1.25 = low cinematic)
  distance: number;
}

export class ThreeInputController {
  private canvas: HTMLCanvasElement;
  private engine: GameEngine;
  public camera: THREE.PerspectiveCamera;
  public orbit: OrbitState;
  private goalOrbit: OrbitState | null = null;

  private pointers = new Map<number, { x: number; y: number }>();
  private dragMoved = false;
  private downPos: { x: number; y: number } | null = null;
  private lastPan: { x: number; y: number } | null = null;
  private lastPinchDist: number | null = null;
  private lastPinchAngle: number | null = null;
  private dragMode: 'pan' | 'orbit' = 'pan';

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(canvas: HTMLCanvasElement, engine: GameEngine, camera: THREE.PerspectiveCamera) {
    this.canvas = canvas;
    this.engine = engine;
    this.camera = camera;
    this.orbit = this.computeDefaultOrbit();
    this.applyCamera();
    this.bind();
  }

  private computeDefaultOrbit(): OrbitState {
    const w = this.canvas.clientWidth || window.innerWidth;
    const isMobile = w < 640;
    return {
      targetX: isMobile ? 16.5 : 19.2,
      targetZ: isMobile ? 13.5 : 13.0,
      azimuth: -0.28, // Classic 3/4 view showing RWY 08, Tower, Terminal, Stands, Fuel Farm & 3D Nordkette peaks!
      polar: isMobile ? 0.96 : 1.0,
      distance: isMobile ? 43 : 42,
    };
  }

  public resetCamera(): void {
    this.goalOrbit = this.computeDefaultOrbit();
  }

  public focusTerminalInterior(): void {
    this.goalOrbit = {
      targetX: 21.4,
      targetZ: 4.1,
      azimuth: -0.18,
      polar: 0.72,
      distance: 30,
    };
  }

  public focusWorldPoint(wx: number, wy: number): void {
    this.goalOrbit = {
      ...this.orbit,
      targetX: clamp(wx, 4, 36),
      targetZ: clamp(wy, 6, 22),
    };
  }

  public zoomBy(factor: number, focusX?: number, focusZ?: number): void {
    const base = this.goalOrbit ?? this.orbit;
    const nextDist = clamp(base.distance * factor, 11, 62);
    if (focusX !== undefined && focusZ !== undefined && factor < 1) {
      this.goalOrbit = {
        ...base,
        targetX: clamp(base.targetX + (focusX - base.targetX) * 0.45, 4, 36),
        targetZ: clamp(base.targetZ + (focusZ - base.targetZ) * 0.45, 6, 22),
        distance: nextDist,
      };
    } else {
      this.goalOrbit = { ...base, distance: nextDist };
    }
  }

  public orbitBy(deltaAzimuth: number): void {
    const base = this.goalOrbit ?? this.orbit;
    this.goalOrbit = {
      ...base,
      azimuth: base.azimuth + deltaAzimuth,
    };
  }

  public update(dt: number): void {
    if (this.goalOrbit) {
      const t = Math.min(1, dt * 6);
      this.orbit.targetX += (this.goalOrbit.targetX - this.orbit.targetX) * t;
      this.orbit.targetZ += (this.goalOrbit.targetZ - this.orbit.targetZ) * t;
      this.orbit.azimuth += (this.goalOrbit.azimuth - this.orbit.azimuth) * t;
      this.orbit.polar += (this.goalOrbit.polar - this.orbit.polar) * t;
      this.orbit.distance += (this.goalOrbit.distance - this.orbit.distance) * t;
      if (
        Math.hypot(this.goalOrbit.targetX - this.orbit.targetX, this.goalOrbit.targetZ - this.orbit.targetZ) < 0.05 &&
        Math.abs(this.goalOrbit.azimuth - this.orbit.azimuth) < 0.005 &&
        Math.abs(this.goalOrbit.distance - this.orbit.distance) < 0.05
      ) {
        this.orbit = { ...this.goalOrbit };
        this.goalOrbit = null;
      }
    }
    this.applyCamera();
  }

  public applyCamera(): void {
    const { targetX, targetZ, azimuth, polar, distance } = this.orbit;
    const sinP = Math.sin(polar);
    const cosP = Math.cos(polar);
    const camX = targetX + Math.sin(azimuth) * sinP * distance;
    const camY = Math.max(2.5, cosP * distance);
    const camZ = targetZ + Math.cos(azimuth) * sinP * distance;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(targetX, 0.4, targetZ);
  }

  private getCanvasPos(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.getCanvasPos(e);
    this.pointers.set(e.pointerId, p);
    this.goalOrbit = null;

    if (this.pointers.size === 1) {
      this.dragMoved = false;
      this.downPos = p;
      this.lastPan = p;
      this.dragMode = e.button === 2 || e.shiftKey ? 'orbit' : 'pan';
    } else if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.lastPinchAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      this.dragMoved = true;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.getCanvasPos(e);
    this.pointers.set(e.pointerId, p);

    if (this.pointers.size === 1 && this.lastPan) {
      const dx = p.x - this.lastPan.x;
      const dy = p.y - this.lastPan.y;
      if (this.downPos && Math.hypot(p.x - this.downPos.x, p.y - this.downPos.y) > 8) {
        this.dragMoved = true;
      }

      if (this.dragMoved) {
        if (this.dragMode === 'orbit') {
          this.orbit.azimuth -= dx * 0.0075;
          this.orbit.polar = clamp(this.orbit.polar - dy * 0.006, 0.42, 1.24);
        } else {
          // Camera-basis ground panning so drag direction always feels natural at any orbit angle!
          const panScale = this.orbit.distance * 0.0012;
          const sinA = Math.sin(this.orbit.azimuth);
          const cosA = Math.cos(this.orbit.azimuth);
          // Screen right = (cosA, -sinA), screen forward on ground = (-sinA, -cosA)
          this.orbit.targetX = clamp(
            this.orbit.targetX - dx * cosA * panScale - dy * sinA * panScale,
            2,
            39
          );
          this.orbit.targetZ = clamp(
            this.orbit.targetZ + dx * sinA * panScale - dy * cosA * panScale,
            4,
            26
          );
        }
      }
      this.lastPan = p;
    } else if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      if (this.lastPinchDist && this.lastPinchDist > 10) {
        this.orbit.distance = clamp(this.orbit.distance * (this.lastPinchDist / dist), 12, 60);
      }
      if (this.lastPinchAngle !== null) {
        let dAng = ang - this.lastPinchAngle;
        while (dAng > Math.PI) dAng -= Math.PI * 2;
        while (dAng < -Math.PI) dAng += Math.PI * 2;
        this.orbit.azimuth += dAng * 0.9;
      }
      this.lastPinchDist = dist;
      this.lastPinchAngle = ang;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const p = this.getCanvasPos(e);
    const wasTap = this.pointers.size === 1 && !this.dragMoved && this.dragMode === 'pan';
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) {
      this.lastPinchDist = null;
      this.lastPinchAngle = null;
    }
    this.lastPan = this.pointers.size === 1 ? Array.from(this.pointers.values())[0] : null;
    if (wasTap) {
      this.handleTap(p.x, p.y);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.goalOrbit = null;
    const factor = e.deltaY < 0 ? 0.9 : 1.11;
    this.orbit.distance = clamp(this.orbit.distance * factor, 12, 60);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private raycastGround(cx: number, cy: number): { x: number; z: number } | null {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const ndc = new THREE.Vector2((cx / w) * 2 - 1, -(cy / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return { x: hit.x, z: hit.z };
    }
    return null;
  }

  private handleTap(cx: number, cy: number): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;

    // 1. Check aircraft using screen-space projected proximity (super reliable on touch!)
    let bestFlightId: string | null = null;
    let bestDist = 44;
    const tmp = new THREE.Vector3();
    for (const f of this.engine.flights) {
      tmp.set(f.x, f.z + 0.55, f.y).project(this.camera);
      if (tmp.z > 1) continue;
      const sx = (tmp.x * 0.5 + 0.5) * w;
      const sy = (-tmp.y * 0.5 + 0.5) * h;
      const d = Math.hypot(cx - sx, cy - sy);
      if (d < bestDist) {
        bestDist = d;
        bestFlightId = f.id;
      }
    }

    // 2. If a flight awaiting a stand is selected, allow direct 3D tarmac stand tapping!
    const selected = this.engine.flights.find((f) => f.id === this.engine.selectedFlightId);
    const hit = this.raycastGround(cx, cy);
    if (
      hit &&
      selected &&
      !selected.standId &&
      (selected.state === 'APPROACHING' ||
        selected.state === 'LANDING' ||
        selected.state === 'WAIT_STAND')
    ) {
      for (const stand of this.engine.stands) {
        if (!stand.unlocked || stand.occupiedBy || stand.reservedBy) continue;
        if (Math.abs(hit.x - stand.wx) < 2.0 && Math.abs(hit.z - stand.wy) < 2.0) {
          this.engine.assignStand(selected.id, stand.id);
          return;
        }
      }
    }

    if (bestFlightId) {
      this.engine.selectFlight(bestFlightId);
      return;
    }

    // 3. Tapping ANY stand (locked or unlocked) selects that stand to inspect stats or buy/upgrade it!
    if (hit) {
      for (const stand of this.engine.stands) {
        const hw = stand.maxSize === 'XL' ? 2.1 : stand.maxSize === 'L' ? 1.9 : stand.maxSize === 'M' ? 1.75 : 1.5;
        const hh = stand.maxSize === 'XL' ? 2.1 : 1.85;
        if (Math.abs(hit.x - stand.wx) < hw && Math.abs(hit.z - stand.wy - 0.2) < hh) {
          this.engine.selectStand(stand.id);
          return;
        }
      }
    }

    // 4. Empty tap deselects
    this.engine.selectFlight(null);
    this.engine.selectStand(null);
  }

  private bind(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }
}

export { AIRPORT };
