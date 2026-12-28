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
  private lastPanTime = 0;
  private lastPinchDist: number | null = null;
  private lastPinchAngle: number | null = null;
  private lastPinchMidY: number | null = null;
  private dragMode: 'pan' | 'orbit' = 'pan';

  private keysDown = new Set<string>();
  private velX = 0;
  private velZ = 0;
  private hoverTimer = 0;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private tmpVec = new THREE.Vector3();
  private tmpNdc = new THREE.Vector2();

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
    this.velX = 0;
    this.velZ = 0;
    this.goalOrbit = this.computeDefaultOrbit();
  }

  public toggleTilt(): void {
    const base = this.goalOrbit ?? this.orbit;
    const isHigh = base.polar < 0.78;
    this.goalOrbit = {
      ...base,
      polar: isHigh ? 1.04 : 0.58,
    };
  }

  public focusTerminalInterior(): void {
    this.velX = 0;
    this.velZ = 0;
    this.goalOrbit = {
      targetX: 21.4,
      targetZ: 4.1,
      azimuth: -0.18,
      polar: 0.72,
      distance: 30,
    };
  }

  public focusWorldPoint(wx: number, wy: number): void {
    this.velX = 0;
    this.velZ = 0;
    this.goalOrbit = {
      ...this.orbit,
      targetX: clamp(wx, 4, 36),
      targetZ: clamp(wy, 4, 24),
    };
  }

  public zoomBy(factor: number, focusX?: number, focusZ?: number): void {
    const base = this.goalOrbit ?? this.orbit;
    const nextDist = clamp(base.distance * factor, 10, 62);
    if (focusX !== undefined && focusZ !== undefined && factor < 1) {
      this.goalOrbit = {
        ...base,
        targetX: clamp(base.targetX + (focusX - base.targetX) * 0.45, 2, 39),
        targetZ: clamp(base.targetZ + (focusZ - base.targetZ) * 0.45, 2, 26),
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
    // Smooth camera-basis WASD / Arrow panning
    let forward = 0;
    let right = 0;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) forward += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) forward -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) right += 1;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) right -= 1;

    if (forward !== 0 || right !== 0) {
      this.goalOrbit = null;
      this.velX = 0;
      this.velZ = 0;
      const mag = Math.hypot(forward, right);
      forward /= mag;
      right /= mag;
      const speed = this.orbit.distance * 0.55;
      const sinA = Math.sin(this.orbit.azimuth);
      const cosA = Math.cos(this.orbit.azimuth);
      // Screen right = (cosA, -sinA), screen forward = (-sinA, -cosA)
      this.orbit.targetX = clamp(
        this.orbit.targetX + (right * cosA - forward * sinA) * speed * dt,
        2,
        39
      );
      this.orbit.targetZ = clamp(
        this.orbit.targetZ + (-right * sinA - forward * cosA) * speed * dt,
        2,
        26
      );
    } else if (!this.goalOrbit && this.pointers.size === 0 && (Math.abs(this.velX) > 0.05 || Math.abs(this.velZ) > 0.05)) {
      // Smooth post-drag pan inertia
      this.orbit.targetX = clamp(this.orbit.targetX + this.velX * dt, 2, 39);
      this.orbit.targetZ = clamp(this.orbit.targetZ + this.velZ * dt, 2, 26);
      const decay = Math.exp(-10 * dt);
      this.velX *= decay;
      this.velZ *= decay;
    }

    if (this.goalOrbit) {
      const t = 1 - Math.exp(-8.5 * dt);
      this.orbit.targetX += (this.goalOrbit.targetX - this.orbit.targetX) * t;
      this.orbit.targetZ += (this.goalOrbit.targetZ - this.orbit.targetZ) * t;
      this.orbit.azimuth += (this.goalOrbit.azimuth - this.orbit.azimuth) * t;
      this.orbit.polar += (this.goalOrbit.polar - this.orbit.polar) * t;
      this.orbit.distance += (this.goalOrbit.distance - this.orbit.distance) * t;
      if (
        Math.hypot(this.goalOrbit.targetX - this.orbit.targetX, this.goalOrbit.targetZ - this.orbit.targetZ) < 0.03 &&
        Math.abs(this.goalOrbit.azimuth - this.orbit.azimuth) < 0.004 &&
        Math.abs(this.goalOrbit.polar - this.orbit.polar) < 0.004 &&
        Math.abs(this.goalOrbit.distance - this.orbit.distance) < 0.04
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
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/stale pointer IDs on some touch browsers
    }
    const p = this.getCanvasPos(e);
    this.pointers.set(e.pointerId, p);
    this.goalOrbit = null;
    this.velX = 0;
    this.velZ = 0;

    if (this.pointers.size === 1) {
      this.dragMoved = false;
      this.downPos = p;
      this.lastPan = p;
      this.lastPanTime = performance.now();
      this.dragMode = e.button === 1 || e.button === 2 || e.shiftKey ? 'orbit' : 'pan';
      if (e.button === 1) e.preventDefault();
    } else if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.lastPinchAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      this.lastPinchMidY = (pts[0].y + pts[1].y) * 0.5;
      this.dragMoved = true;
    }
  };

  private updateHoverCursor(cx: number, cy: number): void {
    const now = performance.now();
    if (now - this.hoverTimer < 45) return;
    this.hoverTimer = now;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w <= 0 || h <= 0) return;

    for (const f of this.engine.flights) {
      this.tmpVec.set(f.x, f.z + 0.55, f.y).project(this.camera);
      if (this.tmpVec.z > 1) continue;
      const sx = (this.tmpVec.x * 0.5 + 0.5) * w;
      const sy = (-this.tmpVec.y * 0.5 + 0.5) * h;
      if (Math.hypot(cx - sx, cy - sy) < 38) {
        this.canvas.style.cursor = 'pointer';
        return;
      }
    }

    const hit = this.raycastGround(cx, cy);
    if (hit) {
      for (const stand of this.engine.stands) {
        const hw = stand.maxSize === 'XL' ? 2.1 : stand.maxSize === 'L' ? 1.9 : stand.maxSize === 'M' ? 1.75 : 1.5;
        const hh = stand.maxSize === 'XL' ? 2.1 : 1.85;
        if (Math.abs(hit.x - stand.wx) < hw && Math.abs(hit.z - stand.wy - 0.2) < hh) {
          this.canvas.style.cursor = 'pointer';
          return;
        }
      }
    }
    this.canvas.style.cursor = 'grab';
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse' && this.pointers.size === 0) {
        const p = this.getCanvasPos(e);
        if (p.x >= 0 && p.y >= 0 && p.x <= this.canvas.clientWidth && p.y <= this.canvas.clientHeight) {
          this.updateHoverCursor(p.x, p.y);
        }
      }
      return;
    }
    const p = this.getCanvasPos(e);
    this.pointers.set(e.pointerId, p);

    if (this.pointers.size === 1 && this.lastPan) {
      const dx = p.x - this.lastPan.x;
      const dy = p.y - this.lastPan.y;
      if (this.downPos && Math.hypot(p.x - this.downPos.x, p.y - this.downPos.y) > 8) {
        this.dragMoved = true;
      }

      if (this.dragMoved) {
        this.canvas.style.cursor = 'grabbing';
        if (this.dragMode === 'orbit') {
          this.orbit.azimuth -= dx * 0.0075;
          this.orbit.polar = clamp(this.orbit.polar - dy * 0.006, 0.42, 1.24);
        } else {
          const panScale = this.orbit.distance * 0.00125;
          const sinA = Math.sin(this.orbit.azimuth);
          const cosA = Math.cos(this.orbit.azimuth);
          const dWorldX = -dx * cosA * panScale - dy * sinA * panScale;
          const dWorldZ = dx * sinA * panScale - dy * cosA * panScale;
          this.orbit.targetX = clamp(this.orbit.targetX + dWorldX, 2, 39);
          this.orbit.targetZ = clamp(this.orbit.targetZ + dWorldZ, 2, 26);

          const now = performance.now();
          const dt = Math.max(0.008, (now - this.lastPanTime) / 1000);
          this.velX = dWorldX / dt;
          this.velZ = dWorldZ / dt;
          this.lastPanTime = now;
        }
      }
      this.lastPan = p;
    } else if (this.pointers.size === 2) {
      this.canvas.style.cursor = 'grabbing';
      const pts = Array.from(this.pointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      const midY = (pts[0].y + pts[1].y) * 0.5;
      if (this.lastPinchDist && this.lastPinchDist > 10) {
        this.orbit.distance = clamp(this.orbit.distance * (this.lastPinchDist / dist), 10, 62);
      }
      if (this.lastPinchAngle !== null) {
        let dAng = ang - this.lastPinchAngle;
        while (dAng > Math.PI) dAng -= Math.PI * 2;
        while (dAng < -Math.PI) dAng += Math.PI * 2;
        if (Math.abs(dAng) > 0.006) {
          this.orbit.azimuth += dAng * 0.9;
        }
      }
      if (this.lastPinchMidY !== null) {
        const dMidY = midY - this.lastPinchMidY;
        if (Math.abs(dMidY) > 0.6) {
          this.orbit.polar = clamp(this.orbit.polar - dMidY * 0.0045, 0.42, 1.24);
        }
      }
      this.lastPinchDist = dist;
      this.lastPinchAngle = ang;
      this.lastPinchMidY = midY;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const p = this.getCanvasPos(e);
    const wasTap = this.pointers.size === 1 && !this.dragMoved && this.dragMode === 'pan';
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) {
      this.lastPinchDist = null;
      this.lastPinchAngle = null;
      this.lastPinchMidY = null;
    }
    this.lastPan = this.pointers.size === 1 ? Array.from(this.pointers.values())[0] : null;
    if (this.pointers.size === 0) {
      this.canvas.style.cursor = 'grab';
      // Zero out momentum if finger paused before releasing
      if (performance.now() - this.lastPanTime > 120) {
        this.velX = 0;
        this.velZ = 0;
      }
    }
    if (wasTap) {
      this.velX = 0;
      this.velZ = 0;
      this.handleTap(p.x, p.y);
    }
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) {
      this.lastPinchDist = null;
      this.lastPinchAngle = null;
      this.lastPinchMidY = null;
    }
    if (this.pointers.size === 0) {
      this.lastPan = null;
      this.velX = 0;
      this.velZ = 0;
      this.canvas.style.cursor = 'grab';
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const p = this.getCanvasPos(e);
    const base = this.goalOrbit ?? this.orbit;
    const clampedDelta = clamp(e.deltaY, -120, 120);
    const factor = Math.pow(1.0014, clampedDelta);
    const nextDist = clamp(base.distance * factor, 10, 62);

    // Smooth zoom-to-cursor: anchor the terrain point under the mouse when zooming in
    let nextTargetX = base.targetX;
    let nextTargetZ = base.targetZ;
    if (nextDist < base.distance) {
      const hit = this.raycastGround(p.x, p.y);
      if (hit) {
        const pull = clamp(1 - nextDist / base.distance, 0, 0.35);
        nextTargetX = clamp(base.targetX + (hit.x - base.targetX) * pull, 2, 39);
        nextTargetZ = clamp(base.targetZ + (hit.z - base.targetZ) * pull, 2, 26);
      }
    }
    this.goalOrbit = {
      ...base,
      targetX: nextTargetX,
      targetZ: nextTargetZ,
      distance: nextDist,
    };
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      this.keysDown.add(e.code);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keysDown.clear();
    this.pointers.clear();
    this.velX = 0;
    this.velZ = 0;
    this.canvas.style.cursor = 'grab';
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private raycastGround(cx: number, cy: number): { x: number; z: number } | null {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w <= 0 || h <= 0) return null;
    this.tmpNdc.set((cx / w) * 2 - 1, -(cy / h) * 2 + 1);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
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
    for (const f of this.engine.flights) {
      this.tmpVec.set(f.x, f.z + 0.55, f.y).project(this.camera);
      if (this.tmpVec.z > 1) continue;
      const sx = (this.tmpVec.x * 0.5 + 0.5) * w;
      const sy = (-this.tmpVec.y * 0.5 + 0.5) * h;
      const d = Math.hypot(cx - sx, cy - sy);
      if (d < bestDist) {
        bestDist = d;
        bestFlightId = f.id;
      }
    }

    // 2. If a flight awaiting a stand is selected, allow direct 3D tarmac stand tapping
    // (and guide the user instead of accidentally deselecting into Stand Inspector!)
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
        const hw = stand.maxSize === 'XL' ? 2.1 : stand.maxSize === 'L' ? 1.9 : stand.maxSize === 'M' ? 1.75 : 1.5;
        const hh = stand.maxSize === 'XL' ? 2.1 : 1.85;
        if (Math.abs(hit.x - stand.wx) < hw && Math.abs(hit.z - stand.wy - 0.2) < hh) {
          if (!stand.unlocked) {
            this.engine.selectStand(stand.id);
            return;
          }
          if (stand.occupiedBy || stand.reservedBy) {
            this.engine.pushToast(`Stand ${stand.id} is busy — pick a highlighted green stand.`, 'warn');
            return;
          }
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
    this.canvas.style.cursor = 'grab';
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('lostpointercapture', this.handlePointerCancel);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  public destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('lostpointercapture', this.handlePointerCancel);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }
}

export { AIRPORT };
