import { AIRPORT, ALPINE_TREES } from './airport';
import { drawDetailedAircraft, drawDetailedVehicle } from './aircraftRenderer';
import { AIRLINE_MAP, canFitStand } from './data';
import { GameEngine } from './engine';
import {
  TILE_H,
  TILE_W,
  drawIsoBox,
  drawIsoCylinder,
  drawIsoPoly,
  drawIsoRect,
  worldToCanvas,
} from './iso';
import {
  getAsphaltPattern,
  getConcreteApronPattern,
  getGrassPattern,
  getWaterPattern,
} from './textures';
import type { CameraState, Flight, StandState } from './types';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getLightingProfile(timeOfDay: number): {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  mountainFar: string;
  mountainNearLit: string;
  mountainNearShade: string;
  mistColor: string;
  nightFactor: number;
  sunsetFactor: number;
} {
  let nightFactor = 0;
  let sunsetFactor = 0;
  if (timeOfDay >= 0.45 && timeOfDay < 0.7) {
    const t = (timeOfDay - 0.45) / 0.25;
    sunsetFactor = Math.sin(t * Math.PI);
    nightFactor = Math.max(0, (t - 0.55) / 0.45) * 0.78;
  } else if (timeOfDay >= 0.7 && timeOfDay < 0.92) {
    nightFactor = 0.86;
  } else if (timeOfDay >= 0.92) {
    const t = (timeOfDay - 0.92) / 0.08;
    nightFactor = (1 - t) * 0.86;
    sunsetFactor = Math.sin(t * Math.PI) * 0.6;
  }

  if (nightFactor > 0.55) {
    return {
      skyTop: '#0a1222',
      skyMid: '#152238',
      skyBottom: '#1f334a',
      mountainFar: '#162436',
      mountainNearLit: '#263850',
      mountainNearShade: '#141f30',
      mistColor: 'rgba(26, 46, 68, 0.36)',
      nightFactor,
      sunsetFactor,
    };
  }
  if (sunsetFactor > 0.35) {
    return {
      skyTop: '#2e3f6e',
      skyMid: '#c47166',
      skyBottom: '#f7b267',
      mountainFar: '#6b6380',
      mountainNearLit: '#a87d76',
      mountainNearShade: '#4a4e69',
      mistColor: 'rgba(247, 190, 130, 0.28)',
      nightFactor,
      sunsetFactor,
    };
  }
  return {
    skyTop: '#4a8fd4',
    skyMid: '#8cc2eb',
    skyBottom: '#d9ecf7',
    mountainFar: '#8aa7c2',
    mountainNearLit: '#9fb0be',
    mountainNearShade: '#5d738c',
    mistColor: 'rgba(218, 236, 248, 0.36)',
    nightFactor,
    sunsetFactor,
  };
}

interface DrawableItem {
  depth: number;
  draw: () => void;
}

const PARKED_CARS = [
  { x: 12.2, y: 2.3, color: '#ef4444' },
  { x: 13.0, y: 2.3, color: '#f8fafc' },
  { x: 13.8, y: 2.3, color: '#334155' },
  { x: 15.1, y: 2.3, color: '#3b82f6' },
  { x: 15.9, y: 2.3, color: '#e2e8f0' },
  { x: 17.3, y: 2.3, color: '#10b981' },
  { x: 24.4, y: 2.3, color: '#f59e0b' },
  { x: 25.2, y: 2.3, color: '#f8fafc' },
  { x: 26.0, y: 2.3, color: '#475569' },
  { x: 27.6, y: 2.3, color: '#dc2626' },
  { x: 28.4, y: 2.3, color: '#cbd5e1' },
];

export class IsoRenderer {
  public render(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    engine: GameEngine,
    cam: CameraState
  ): void {
    const light = getLightingProfile(engine.getEffectiveTimeOfDay());
    const night = light.nightFactor;
    const sunset = light.sunsetFactor;

    // 1. Full-Bleed Alpine Valley Ground (textured meadow extends infinitely—zero ugly grey slab!)
    const grassPat = getGrassPattern(ctx, night, sunset);
    ctx.fillStyle = grassPat;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle sunlit diagonal meadow bands
    ctx.save();
    for (let x = -18; x < 64; x += 6) {
      drawIsoRect(
        ctx,
        x,
        -12,
        x + 3,
        42,
        0,
        cam,
        viewW,
        viewH,
        night > 0.5 ? 'rgba(255,255,255,0.015)' : 'rgba(255,250,220,0.045)'
      );
    }
    ctx.restore();

    // 2. Soft Upper Horizon Sky & Continuous Nordkette Mountain Range (behind all buildings!)
    this.drawAlpineHorizon(ctx, viewW, viewH, light, engine.simTime);

    // 3. River Inn flowing gracefully along the southern Tyrol valley
    this.drawRiverInn(ctx, viewW, viewH, cam, engine.simTime, night, sunset);

    // 3. Landside Access Road, Drop-off Plaza & Parking Lot behind Terminal
    this.drawLandside(ctx, viewW, viewH, cam, night, sunset);

    // 4. Airport Pavement (Textured Runway 08/26, Taxiways, Rubber Marks, Concrete Apron)
    this.drawAirportPavement(ctx, viewW, viewH, engine, cam, night, sunset);

    // 5. Stands (painted bays, safety clearance boxes, flat isometric stencils)
    const selectedFlight = engine.flights.find((f) => f.id === engine.selectedFlightId) ?? null;
    const assignMode =
      selectedFlight &&
      !selectedFlight.standId &&
      (selectedFlight.state === 'APPROACHING' ||
        selectedFlight.state === 'LANDING' ||
        selectedFlight.state === 'WAIT_STAND');

    for (const stand of engine.stands) {
      const canAssign = Boolean(
        assignMode &&
          selectedFlight &&
          stand.unlocked &&
          !stand.occupiedBy &&
          !stand.reservedBy &&
          canFitStand(selectedFlight.size, stand.maxSize)
      );
      this.drawStandMarking(ctx, viewW, viewH, stand, cam, engine.simTime, canAssign, night);
    }

    // 6. Touchdown Smoke Particles (under aircraft)
    for (const s of engine.particles) {
      const p = worldToCanvas(s.x, s.y, s.z, cam, viewW, viewH);
      const life = clamp(1 - s.age / s.maxAge, 0, 1);
      ctx.fillStyle = `rgba(241, 245, 249, ${life * 0.62})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s.radius * 30 * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Depth-sorted 2.5D Architecture, Trees, Vehicles & Volumetric Aircraft
    const items: DrawableItem[] = [];

    for (const tree of ALPINE_TREES) {
      items.push({
        depth: tree.x + tree.y,
        draw: () => this.drawAlpineTree(ctx, tree.x, tree.y, tree.scale, tree.shade, cam, viewW, viewH, night),
      });
    }

    // Parked miniature landside cars
    for (const car of PARKED_CARS) {
      items.push({
        depth: car.x + car.y,
        draw: () => this.drawParkedCar(ctx, car.x, car.y, car.color, cam, viewW, viewH),
      });
    }

    // Innsbruck Alpine-Modern Terminal
    items.push({
      depth: 20.8 + 5.7,
      draw: () => this.drawTerminal(ctx, cam, viewW, viewH, night, sunset),
    });

    // Iconic ATC Control Tower
    items.push({
      depth: 7.2 + 4.9,
      draw: () => this.drawControlTower(ctx, cam, viewW, viewH, engine.simTime, night),
    });

    // Animated Windsock near Runway 08
    items.push({
      depth: 8.6 + 22.8,
      draw: () => this.drawWindsock(ctx, 8.6, 22.8, cam, viewW, viewH, engine.simTime),
    });

    // Alpine Hangar / Ground Equipment Depot
    items.push({
      depth: 5.6 + 6.4,
      draw: () => this.drawHangarDepot(ctx, cam, viewW, viewH, night),
    });

    // Bunded Fuel Farm Tanks
    items.push({
      depth: 35.4 + 6.2,
      draw: () => this.drawFuelFarm(ctx, cam, viewW, viewH, night),
    });

    // Jetbridges on unlocked A4-A6
    for (const stand of engine.stands) {
      if (stand.jetbridge && stand.unlocked) {
        items.push({
          depth: stand.wx + 7.6,
          draw: () => this.drawJetbridge(ctx, stand, cam, viewW, viewH, night),
        });
      }
    }

    // True 2.5D Extruded Ground Vehicles
    for (const v of engine.vehicles) {
      items.push({
        depth: v.x + v.y,
        draw: () => drawDetailedVehicle(ctx, v, cam, viewW, viewH, engine.simTime, night),
      });
    }

    // True 2.5D Volumetric Aircraft
    for (const f of engine.flights) {
      const airBoost = f.z > 0.25 ? 90 : 0;
      items.push({
        depth: f.x + f.y + 0.15 + airBoost,
        draw: () =>
          drawDetailedAircraft(
            ctx,
            f,
            cam,
            viewW,
            viewH,
            engine.simTime,
            f.id === engine.selectedFlightId,
            night
          ),
      });
    }

    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) {
      item.draw();
    }

    // 8. Apron Floodlight Warm Pools at Dusk/Night
    if (night > 0.22 || sunset > 0.45) {
      const glowStrength = Math.max(night * 0.28, sunset * 0.12);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const x of [11.5, 19.5, 27.5]) {
        const gp = worldToCanvas(x, 9.5, 0, cam, viewW, viewH);
        const rad = 140 * cam.zoom;
        const g = ctx.createRadialGradient(gp.x, gp.y, 4, gp.x, gp.y, rad);
        g.addColorStop(0, `rgba(255, 232, 165, ${glowStrength})`);
        g.addColorStop(1, 'rgba(255, 232, 165, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(gp.x, gp.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 10. Sleek Floating Aircraft Tags
    for (const f of engine.flights) {
      this.drawFlightOverlay(ctx, f, cam, viewW, viewH, engine.simTime, f.id === engine.selectedFlightId);
    }

    // 11. Rising Cash/Bonus Popups
    for (const pop of engine.popups) {
      const p = worldToCanvas(pop.x, pop.y, pop.z + 1.35, cam, viewW, viewH);
      const alpha = clamp(1 - pop.age / pop.maxAge, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = `800 ${Math.max(14, 16 * clamp(cam.zoom, 0.85, 1.3))}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillText(pop.text, p.x + 1, p.y + 1.5);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, p.x, p.y);
      if (pop.subText) {
        ctx.font = `700 ${Math.max(9.5, 10.5 * clamp(cam.zoom, 0.85, 1.25))}px system-ui, sans-serif`;
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(pop.subText, p.x, p.y + 14);
      }
      ctx.restore();
    }

    // 12. Subtle Atmospheric Color Grade
    if (sunset > 0.1) {
      ctx.fillStyle = `rgba(251, 146, 60, ${sunset * 0.09})`;
      ctx.fillRect(0, 0, viewW, viewH);
    }
    if (night > 0.2) {
      ctx.fillStyle = `rgba(12, 22, 42, ${night * 0.18})`;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  private drawAlpineHorizon(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    light: ReturnType<typeof getLightingProfile>,
    simTime: number
  ): void {
    // Only tint the very top edge so the valley stays bright, open, and readable!
    const h = Math.min(130, viewH * 0.2);
    const skyFade = ctx.createLinearGradient(0, 0, 0, h * 1.45);
    skyFade.addColorStop(0, light.skyTop);
    skyFade.addColorStop(0.45, light.skyBottom);
    skyFade.addColorStop(1, 'rgba(217, 236, 247, 0)');
    ctx.fillStyle = skyFade;
    ctx.fillRect(0, 0, viewW, h * 1.45);

    // Twinkling stars at night
    if (light.nightFactor > 0.5) {
      ctx.fillStyle = `rgba(248, 250, 252, ${light.nightFactor * 0.7})`;
      for (let i = 0; i < 26; i++) {
        const sx = ((i * 193) % 100) / 100 * viewW;
        const sy = ((i * 71) % 60) / 100 * h * 0.7;
        const r = i % 3 === 0 ? 1.4 : 0.9;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft drifting cumulus clouds tucked high in the upper sky
    if (light.nightFactor < 0.65) {
      ctx.fillStyle =
        light.sunsetFactor > 0.35
          ? 'rgba(255, 224, 195, 0.34)'
          : 'rgba(255, 255, 255, 0.42)';
      for (let i = 0; i < 3; i++) {
        const cx = ((i * 420 + simTime * (5 + i * 1.4)) % (viewW + 260)) - 130;
        const cy = 18 + (i % 2) * 14;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 46, 10, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - 24, cy + 3, 24, 7, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 26, cy + 2, 26, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Continuous Nordkette Alpine mountain ridge silhouette along top horizon
    const baseY = h * 0.96;
    const ridge: Array<[number, number]> = [
      [0, baseY - 38],
      [0.08, baseY - 68],
      [0.16, baseY - 40],
      [0.25, baseY - 58],
      [0.34, baseY - 28],
      [0.44, baseY - 42],
      [0.54, baseY - 22],
      [0.64, baseY - 36],
      [0.74, baseY - 26],
      [0.83, baseY - 56],
      [0.92, baseY - 74],
      [1.0, baseY - 44],
    ];

    ctx.fillStyle = light.mountainFar;
    ctx.globalAlpha = 0.62;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (const [rx, ry] of ridge) ctx.lineTo(viewW * rx, ry);
    ctx.lineTo(viewW, baseY);
    ctx.closePath();
    ctx.fill();

    // Sunlit ridge facets & snow crests
    for (let i = 1; i < ridge.length - 1; i++) {
      const [px, py] = ridge[i];
      if (py < ridge[i - 1][1] && py < ridge[i + 1][1]) {
        const cx = viewW * px;
        const leftX = viewW * ridge[i - 1][0];
        const rightX = viewW * ridge[i + 1][0];
        ctx.fillStyle = light.mountainNearLit;
        ctx.globalAlpha = 0.58;
        ctx.beginPath();
        ctx.moveTo(cx, py);
        ctx.lineTo(leftX, ridge[i - 1][1]);
        ctx.lineTo(leftX, baseY);
        ctx.lineTo(cx, baseY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = light.mountainNearShade;
        ctx.beginPath();
        ctx.moveTo(cx, py);
        ctx.lineTo(rightX, ridge[i + 1][1]);
        ctx.lineTo(rightX, baseY);
        ctx.lineTo(cx, baseY);
        ctx.closePath();
        ctx.fill();

        // Crisp snow cap on higher peaks
        if (baseY - py > 46) {
          ctx.fillStyle = light.nightFactor > 0.5 ? '#94a3b8' : '#f8fafc';
          ctx.globalAlpha = light.nightFactor > 0.5 ? 0.25 : 0.72;
          ctx.beginPath();
          ctx.moveTo(cx, py);
          ctx.lineTo(cx - (cx - leftX) * 0.36, py + 18);
          ctx.lineTo(cx, py + 14);
          ctx.lineTo(cx + (rightX - cx) * 0.34, py + 20);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;

    // Gentle valley mist right at mountain foot behind buildings
    const mist = ctx.createLinearGradient(0, baseY - 22, 0, baseY + 34);
    mist.addColorStop(0, 'rgba(255,255,255,0)');
    mist.addColorStop(0.45, light.mistColor);
    mist.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, baseY - 22, viewW, 56);
  }

  private drawRiverInn(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    cam: CameraState,
    simTime: number,
    night: number,
    sunset: number
  ): void {
    const waterPat = getWaterPattern(ctx, night, sunset);
    const gravelColor = night > 0.5 ? '#374151' : '#c9bfa8';

    // Gravel bank belt south of runway
    drawIsoPoly(
      ctx,
      [
        [-14, 26.1],
        [10, 25.4],
        [28, 26.5],
        [52, 25.2],
        [52, 29.8],
        [28, 30.8],
        [10, 29.6],
        [-14, 30.4],
      ],
      cam,
      viewW,
      viewH,
      gravelColor
    );

    // Turquoise Alpine River Inn water
    drawIsoPoly(
      ctx,
      [
        [-14, 26.5],
        [10, 25.8],
        [28, 26.9],
        [52, 25.6],
        [52, 29.3],
        [28, 30.3],
        [10, 29.1],
        [-14, 29.9],
      ],
      cam,
      viewW,
      viewH,
      waterPat
    );

    // Animated gentle river ripple streaks
    ctx.save();
    ctx.strokeStyle =
      night > 0.5 ? 'rgba(186, 230, 253, 0.18)' : 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = Math.max(1, 1.3 * cam.zoom);
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const rx = -6 + ((i * 6.5 + simTime * 0.75) % 52);
      const ry = 27.1 + (i % 3) * 0.68 + Math.sin(rx * 0.22) * 0.28;
      const a = worldToCanvas(rx, ry, 0, cam, viewW, viewH);
      const m = worldToCanvas(rx + 1.1, ry - 0.16, 0, cam, viewW, viewH);
      const b = worldToCanvas(rx + 2.2, ry, 0, cam, viewW, viewH);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(m.x, m.y, b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawLandside(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    cam: CameraState,
    night: number,
    sunset: number
  ): void {
    const asphalt = getAsphaltPattern(ctx, night, sunset);
    // Airport access boulevard north of terminal
    drawIsoRect(ctx, -4, 3.1, 44, 4.15, 0, cam, viewW, viewH, asphalt);
    // Parking bays behind terminal
    drawIsoRect(ctx, 11.4, 1.5, 18.4, 3.1, 0, cam, viewW, viewH, asphalt);
    drawIsoRect(ctx, 23.6, 1.5, 29.6, 3.1, 0, cam, viewW, viewH, asphalt);
    // White parking lane markings
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = Math.max(0.8, 1.0 * cam.zoom);
    for (let x = 11.8; x <= 18.0; x += 0.85) {
      this.strokeIsoLine(ctx, x, 1.85, x, 2.85, cam, viewW, viewH);
    }
    for (let x = 24.0; x <= 29.2; x += 0.85) {
      this.strokeIsoLine(ctx, x, 1.85, x, 2.85, cam, viewW, viewH);
    }
    ctx.restore();
    // Terminal landside plaza sidewalk
    drawIsoRect(ctx, 9.6, 4.15, 32.0, 4.6, 0, cam, viewW, viewH, '#cbd5e1');
  }

  private drawParkedCar(
    ctx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    color: string,
    cam: CameraState,
    viewW: number,
    viewH: number
  ): void {
    drawIsoBox(
      ctx,
      wx - 0.16,
      wy - 0.28,
      wx + 0.16,
      wy + 0.28,
      0.01,
      0.16,
      cam,
      viewW,
      viewH,
      color,
      color,
      '#1e293b',
      'rgba(15,23,42,0.3)'
    );
  }

  private drawAirportPavement(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    engine: GameEngine,
    cam: CameraState,
    night: number,
    sunset: number
  ): void {
    const asphalt = getAsphaltPattern(ctx, night, sunset);
    const concrete = getConcreteApronPattern(ctx, night, sunset);
    const shoulder = night > 0.5 ? '#2b3440' : '#5e6873';

    // Service road along terminal
    drawIsoRect(ctx, 3.8, 6.8, 37.4, 8.1, 0, cam, viewW, viewH, asphalt);

    // Concrete Apron slab (A1..A6) with crisp beveled rim
    drawIsoRect(
      ctx,
      7.4,
      8.1,
      33.5,
      14.2,
      0,
      cam,
      viewW,
      viewH,
      concrete,
      'rgba(30, 41, 59, 0.28)',
      1.4
    );

    // Departure lane connecting west to hold-short
    drawIsoRect(ctx, 4.1, 12.1, 8.2, 13.9, 0, cam, viewW, viewH, asphalt);
    drawIsoRect(ctx, 4.1, 12.1, 6.3, 18.8, 0, cam, viewW, viewH, asphalt);

    // Taxiway Alpha (arrivals)
    drawIsoRect(ctx, 4.1, 14.7, 35.2, 16.5, 0, cam, viewW, viewH, asphalt);

    // Rapid Exit Connectors E1 & E2
    drawIsoRect(
      ctx,
      AIRPORT.exitE1X - 0.95,
      15.6,
      AIRPORT.exitE1X + 0.95,
      19.2,
      0,
      cam,
      viewW,
      viewH,
      asphalt
    );
    drawIsoRect(
      ctx,
      AIRPORT.exitE2X - 0.95,
      15.6,
      AIRPORT.exitE2X + 0.95,
      19.2,
      0,
      cam,
      viewW,
      viewH,
      asphalt
    );

    // Runway 08/26 Paved Shoulders
    drawIsoRect(
      ctx,
      AIRPORT.runwayXStart - 0.5,
      AIRPORT.runwayY - AIRPORT.runwayHalfWidth - 0.38,
      AIRPORT.runwayXEnd + 0.5,
      AIRPORT.runwayY + AIRPORT.runwayHalfWidth + 0.38,
      0,
      cam,
      viewW,
      viewH,
      shoulder
    );

    // Runway 08/26 Main Asphalt Surface
    drawIsoRect(
      ctx,
      AIRPORT.runwayXStart,
      AIRPORT.runwayY - AIRPORT.runwayHalfWidth,
      AIRPORT.runwayXEnd,
      AIRPORT.runwayY + AIRPORT.runwayHalfWidth,
      0,
      cam,
      viewW,
      viewH,
      asphalt,
      'rgba(248, 250, 252, 0.45)',
      1.2
    );

    // Side runway edge stripes
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.lineWidth = Math.max(1.1, 1.5 * cam.zoom);
    this.strokeIsoLine(
      ctx,
      AIRPORT.runwayXStart + 0.3,
      AIRPORT.runwayY - AIRPORT.runwayHalfWidth + 0.14,
      AIRPORT.runwayXEnd - 0.3,
      AIRPORT.runwayY - AIRPORT.runwayHalfWidth + 0.14,
      cam,
      viewW,
      viewH
    );
    this.strokeIsoLine(
      ctx,
      AIRPORT.runwayXStart + 0.3,
      AIRPORT.runwayY + AIRPORT.runwayHalfWidth - 0.14,
      AIRPORT.runwayXEnd - 0.3,
      AIRPORT.runwayY + AIRPORT.runwayHalfWidth - 0.14,
      cam,
      viewW,
      viewH
    );
    ctx.restore();

    // Realistic dark rubber tire touchdown skid marks on Runway 08
    for (const side of [-0.45, 0.45]) {
      drawIsoRect(
        ctx,
        8.8,
        AIRPORT.runwayY + side - 0.24,
        14.6,
        AIRPORT.runwayY + side + 0.24,
        0,
        cam,
        viewW,
        viewH,
        'rgba(10, 14, 20, 0.34)'
      );
      drawIsoRect(
        ctx,
        29.2,
        AIRPORT.runwayY + side - 0.22,
        33.4,
        AIRPORT.runwayY + side + 0.22,
        0,
        cam,
        viewW,
        viewH,
        'rgba(10, 14, 20, 0.24)'
      );
    }

    // Aiming point solid white blocks
    for (const side of [-0.62, 0.62]) {
      drawIsoRect(
        ctx,
        9.4,
        AIRPORT.runwayY + side - 0.22,
        11.2,
        AIRPORT.runwayY + side + 0.22,
        0,
        cam,
        viewW,
        viewH,
        'rgba(248, 250, 252, 0.88)'
      );
    }

    // Runway white threshold zebra bars
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.lineWidth = Math.max(1.6, 2.8 * cam.zoom);
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const y = AIRPORT.runwayY + i * 0.36;
      this.strokeIsoLine(
        ctx,
        AIRPORT.runwayXStart + 0.55,
        y,
        AIRPORT.runwayXStart + 2.1,
        y,
        cam,
        viewW,
        viewH
      );
      this.strokeIsoLine(
        ctx,
        AIRPORT.runwayXEnd - 2.1,
        y,
        AIRPORT.runwayXEnd - 0.55,
        y,
        cam,
        viewW,
        viewH
      );
    }

    // Centerline dashes
    ctx.lineWidth = Math.max(1.4, 2.2 * cam.zoom);
    ctx.setLineDash([12 * cam.zoom, 10 * cam.zoom]);
    this.strokeIsoLine(
      ctx,
      AIRPORT.runwayXStart + 4.4,
      AIRPORT.runwayY,
      AIRPORT.runwayXEnd - 4.4,
      AIRPORT.runwayY,
      cam,
      viewW,
      viewH
    );
    ctx.restore();

    // True flat isometric pavement numbers "08" and "26"
    this.drawFlatIsoText(ctx, '08', AIRPORT.runwayXStart + 3.1, AIRPORT.runwayY, 0, cam, viewW, viewH, 18, 'rgba(248,250,252,0.92)');
    this.drawFlatIsoText(ctx, '26', AIRPORT.runwayXEnd - 3.1, AIRPORT.runwayY, 0, cam, viewW, viewH, 18, 'rgba(248,250,252,0.92)');

    // Taxiway yellow centerlines
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(1.2, 1.9 * cam.zoom);
    ctx.globalAlpha = 0.88;
    this.strokeIsoLine(ctx, 5.2, AIRPORT.taxiAlphaY, AIRPORT.exitE2X, AIRPORT.taxiAlphaY, cam, viewW, viewH);
    this.strokeIsoLine(ctx, AIRPORT.holdShortX, AIRPORT.apronDepY, 31.2, AIRPORT.apronDepY, cam, viewW, viewH);
    this.strokeIsoLine(ctx, AIRPORT.holdShortX, AIRPORT.apronDepY, AIRPORT.holdShortX, AIRPORT.runwayY, cam, viewW, viewH);
    this.strokeIsoLine(ctx, AIRPORT.exitE1X, AIRPORT.taxiAlphaY, AIRPORT.exitE1X, AIRPORT.runwayY, cam, viewW, viewH);
    this.strokeIsoLine(ctx, AIRPORT.exitE2X, AIRPORT.taxiAlphaY, AIRPORT.exitE2X, AIRPORT.runwayY, cam, viewW, viewH);
    ctx.restore();

    // Hold-short double bar & red runway guard sign
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(2, 3 * cam.zoom);
    this.strokeIsoLine(ctx, 4.3, 18.2, 6.1, 18.2, cam, viewW, viewH);
    ctx.setLineDash([4 * cam.zoom, 3 * cam.zoom]);
    this.strokeIsoLine(ctx, 4.3, 17.92, 6.1, 17.92, cam, viewW, viewH);
    ctx.restore();

    // Tiny red/white "08-26" hold-short sign box
    drawIsoBox(ctx, 6.45, 17.85, 6.95, 18.1, 0, 0.34, cam, viewW, viewH, '#dc2626', '#dc2626', '#991b1b');

    // Service road markings
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.42)';
    ctx.lineWidth = Math.max(1, 1.2 * cam.zoom);
    ctx.setLineDash([5 * cam.zoom, 6 * cam.zoom]);
    this.strokeIsoLine(ctx, 4.2, AIRPORT.serviceRoadY, 36.8, AIRPORT.serviceRoadY, cam, viewW, viewH);
    ctx.restore();

    // Runway Edge Lights + Taxiway Blue Edge Lights at Dusk/Night
    for (let x = AIRPORT.runwayXStart + 0.8; x <= AIRPORT.runwayXEnd - 0.8; x += 2.6) {
      for (const side of [-1, 1]) {
        const ly = AIRPORT.runwayY + side * (AIRPORT.runwayHalfWidth + 0.16);
        const p = worldToCanvas(x, ly, 0, cam, viewW, viewH);
        const r = Math.max(1.3, 2.0 * cam.zoom);
        if (night > 0.2) {
          ctx.fillStyle = `rgba(254, 249, 195, ${0.42 * night})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 3.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = x > AIRPORT.runwayXEnd - 6 ? '#f59e0b' : '#fef9c3';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (night > 0.25) {
      for (let x = 6.5; x <= 33; x += 3.2) {
        for (const ty of [AIRPORT.taxiAlphaY - 0.9, AIRPORT.taxiAlphaY + 0.9]) {
          const tp = worldToCanvas(x, ty, 0, cam, viewW, viewH);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, Math.max(1.2, 1.7 * cam.zoom), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Sequenced Approach Rabbit Lights
    for (let i = 0; i < 4; i++) {
      const ax = AIRPORT.runwayXStart - 1.1 - i * 1.45;
      const ap = worldToCanvas(ax, AIRPORT.runwayY, 0, cam, viewW, viewH);
      const seq = Math.floor(engine.simTime * 6) % 4 === 3 - i;
      ctx.fillStyle = seq ? '#ffffff' : 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, Math.max(1.6, (seq ? 3.6 : 2.1) * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
    }

    // PAPI indicator beside 08 touchdown
    for (let i = 0; i < 4; i++) {
      const pp = worldToCanvas(7.4, AIRPORT.runwayY - 2.18 - i * 0.28, 0, cam, viewW, viewH);
      ctx.fillStyle = i < 2 ? '#ef4444' : '#fef9c3';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, Math.max(1.4, 2.0 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawFlatIsoText(
    ctx: CanvasRenderingContext2D,
    text: string,
    wx: number,
    wy: number,
    rotationAngle: number,
    cam: CameraState,
    viewW: number,
    viewH: number,
    sizePx: number,
    color: string
  ): void {
    const p = worldToCanvas(wx, wy, 0.01, cam, viewW, viewH);
    ctx.save();
    ctx.translate(p.x, p.y);
    // Project isometric ground-plane basis matrix directly into 2D Canvas transform!
    const a = (TILE_W * 0.5 * cam.zoom) / 28;
    const b = (TILE_H * 0.5 * cam.zoom) / 28;
    ctx.transform(a, b, -a, b, 0, 0);
    if (rotationAngle) ctx.rotate(rotationAngle);
    ctx.fillStyle = color;
    ctx.font = `900 ${sizePx}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  private drawStandMarking(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    stand: StandState,
    cam: CameraState,
    simTime: number,
    canAssign: boolean,
    night: number
  ): void {
    const hw = stand.maxSize === 'L' ? 2.1 : stand.maxSize === 'M' ? 1.65 : 1.4;
    const hh = stand.maxSize === 'L' ? 1.9 : 1.65;

    let fill = stand.unlocked
      ? 'rgba(15, 23, 42, 0.06)'
      : 'rgba(15, 23, 42, 0.18)';
    let stroke = stand.unlocked
      ? 'rgba(220, 38, 38, 0.5)'
      : 'rgba(248, 250, 252, 0.34)';

    if (canAssign) {
      const pulse = 0.24 + 0.15 * Math.sin(simTime * 5);
      fill = `rgba(16, 185, 129, ${pulse})`;
      stroke = '#10b981';
    } else if (stand.reservedBy) {
      fill = 'rgba(56, 189, 248, 0.18)';
      stroke = '#0ea5e9';
    }

    // Safety equipment clearance rectangle around stand
    ctx.save();
    if (!stand.unlocked) ctx.setLineDash([5 * cam.zoom, 4 * cam.zoom]);
    drawIsoRect(
      ctx,
      stand.wx - hw,
      stand.wy - hh * 0.72,
      stand.wx + hw,
      stand.wy + hh,
      0,
      cam,
      viewW,
      viewH,
      fill,
      stroke,
      canAssign ? Math.max(2, 2.8 * cam.zoom) : Math.max(1, 1.4 * cam.zoom)
    );
    ctx.restore();

    if (stand.unlocked) {
      // Subtle concrete oil/wear patch under nose gear
      const wp = worldToCanvas(stand.wx, stand.wy + 0.1, 0, cam, viewW, viewH);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
      ctx.beginPath();
      ctx.ellipse(wp.x, wp.y, 18 * cam.zoom, 9 * cam.zoom, 0, 0, Math.PI * 2);
      ctx.fill();

      // Yellow lead-in line & stop bars
      ctx.save();
      ctx.strokeStyle = canAssign ? '#10b981' : '#facc15';
      ctx.lineWidth = Math.max(1.3, 1.8 * cam.zoom);
      this.strokeIsoLine(ctx, stand.wx, stand.wy - 0.55, stand.wx, AIRPORT.apronDepY, cam, viewW, viewH);
      this.strokeIsoLine(ctx, stand.wx - 0.4, stand.wy - 0.55, stand.wx + 0.4, stand.wy - 0.55, cam, viewW, viewH);
      ctx.restore();

      // True flat isometric ground stencil for Stand ID
      this.drawFlatIsoText(
        ctx,
        `${stand.id}`,
        stand.wx,
        stand.wy + hh * 0.72,
        0,
        cam,
        viewW,
        viewH,
        15,
        canAssign ? '#ecfdf5' : night > 0.5 ? '#fde047' : 'rgba(250, 204, 21, 0.92)'
      );
      this.drawFlatIsoText(
        ctx,
        stand.maxSize,
        stand.wx + hw * 0.58,
        stand.wy - hh * 0.42,
        0,
        cam,
        viewW,
        viewH,
        11,
        'rgba(248, 250, 252, 0.72)'
      );

      // Clean Supervisor active badge
      if (stand.supervisorUnlocked && stand.supervisorEnabled) {
        const sp = worldToCanvas(stand.wx - hw + 0.4, stand.wy - hh * 0.5, 0.05, cam, viewW, viewH);
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, Math.max(5, 6.5 * cam.zoom), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.max(7, 8 * cam.zoom)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('A', sp.x, sp.y + 0.5);
      }
    } else {
      // Clean non-emoji vector expansion pill for locked stands
      const lp = worldToCanvas(stand.wx, stand.wy + 0.25, 0.02, cam, viewW, viewH);
      ctx.save();
      const label = `${stand.id} · €${(stand.cost / 1000).toFixed(stand.cost % 1000 === 0 ? 0 : 1)}k`;
      ctx.font = `700 ${Math.max(8.5, 10 * clamp(cam.zoom, 0.75, 1.1))}px system-ui, sans-serif`;
      const tw = ctx.measureText(label).width + 14;
      const th = 18;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(lp.x - tw / 2, lp.y - th / 2, tw, th, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lp.x, lp.y + 0.5);
      ctx.restore();
    }
  }

  private drawTerminal(
    ctx: CanvasRenderingContext2D,
    cam: CameraState,
    viewW: number,
    viewH: number,
    night: number,
    sunset: number
  ): void {
    // Soft ambient occlusion foundation shadow
    drawIsoRect(ctx, 10.1, 4.65, 32.1, 7.2, 0, cam, viewW, viewH, 'rgba(12, 20, 32, 0.28)');

    // Stone base plinth
    drawIsoBox(
      ctx,
      9.9,
      4.45,
      31.6,
      6.78,
      0,
      0.18,
      cam,
      viewW,
      viewH,
      '#94a3b8',
      '#cbd5e1',
      '#64748b',
      'rgba(15,23,42,0.22)'
    );

    // Lower curtain-wall glass concourse (reflective cyan-blue day / warm amber dusk-night)
    const glassFront = night > 0.45 ? '#fbbf24' : sunset > 0.35 ? '#f59e0b' : '#4fa8d5';
    const glassSide = night > 0.45 ? '#d97706' : '#2d7aa6';
    drawIsoBox(
      ctx,
      10.0,
      4.5,
      31.5,
      6.7,
      0.18,
      0.92,
      cam,
      viewW,
      viewH,
      '#cbd5e1',
      glassFront,
      glassSide,
      'rgba(15, 23, 42, 0.28)'
    );

    // Glass curtain-wall vertical mullions & diagonal sky sheen
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.lineWidth = Math.max(0.8, 1.0 * cam.zoom);
    for (let x = 11.2; x <= 30.8; x += 1.45) {
      const b = worldToCanvas(x, 6.7, 0.18, cam, viewW, viewH);
      const t = worldToCanvas(x, 6.7, 1.1, cam, viewW, viewH);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
    }
    ctx.restore();

    // Warm Alpine cedar timber upper mezzanine
    drawIsoBox(
      ctx,
      11.3,
      4.6,
      30.2,
      6.42,
      1.1,
      0.68,
      cam,
      viewW,
      viewH,
      '#d97706',
      '#b45309',
      '#78350f',
      'rgba(15, 23, 42, 0.28)'
    );

    // Subtle timber slats accent on upper facade
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 237, 213, 0.24)';
    ctx.lineWidth = Math.max(0.7, 0.9 * cam.zoom);
    for (let x = 12.0; x <= 29.8; x += 1.1) {
      const b = worldToCanvas(x, 6.42, 1.12, cam, viewW, viewH);
      const t = worldToCanvas(x, 6.42, 1.76, cam, viewW, viewH);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
    }
    ctx.restore();

    // Cantilevered architectural roof canopy
    drawIsoBox(
      ctx,
      9.45,
      4.25,
      32.05,
      6.92,
      1.78,
      0.16,
      cam,
      viewW,
      viewH,
      night > 0.5 ? '#64748b' : '#e8edf2',
      '#475569',
      '#334155',
      'rgba(15, 23, 42, 0.28)'
    );

    // Roof Skylights (warm amber glow at night)
    for (const sx of [13.2, 19.6, 26.0]) {
      drawIsoBox(
        ctx,
        sx,
        4.95,
        sx + 3.2,
        6.1,
        1.94,
        0.09,
        cam,
        viewW,
        viewH,
        night > 0.45 ? '#fde68a' : '#7dd3fc',
        '#334155',
        '#1e293b'
      );
    }

    // Mini rooftop solar panels & HVAC units
    for (const hx of [17.4, 23.8]) {
      drawIsoBox(ctx, hx, 4.9, hx + 1.1, 5.65, 1.94, 0.22, cam, viewW, viewH, '#94a3b8', '#64748b', '#475569');
    }

    // Integrated architectural parapet sign (lies nicely in isometric angle on roof edge)
    const signCenter = worldToCanvas(20.75, 6.72, 1.88, cam, viewW, viewH);
    ctx.save();
    ctx.translate(signCenter.x, signCenter.y);
    const a = (TILE_W * 0.5 * cam.zoom) / 28;
    const b = (TILE_H * 0.5 * cam.zoom) / 28;
    ctx.transform(a, b, 0, Math.max(0.55, cam.zoom * 0.9), 0, 0);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-52, -9, 104, 18);
    ctx.fillStyle = night > 0.45 ? '#fef08a' : '#f8fafc';
    ctx.font = '800 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('INNSBRUCK · INN', 0, 0.5);
    ctx.restore();
  }

  private drawControlTower(
    ctx: CanvasRenderingContext2D,
    cam: CameraState,
    viewW: number,
    viewH: number,
    simTime: number,
    night: number
  ): void {
    // Contact shadow
    drawIsoRect(ctx, 6.75, 4.25, 8.5, 5.9, 0, cam, viewW, viewH, 'rgba(12, 20, 32, 0.28)');

    // Base podium
    drawIsoBox(ctx, 6.55, 4.0, 7.85, 5.2, 0, 0.45, cam, viewW, viewH, '#94a3b8', '#64748b', '#475569');

    // Tall concrete shaft with architectural ribs
    drawIsoBox(
      ctx,
      6.8,
      4.22,
      7.6,
      4.98,
      0.45,
      2.15,
      cam,
      viewW,
      viewH,
      '#cbd5e1',
      '#e8edf2',
      '#94a3b8',
      'rgba(15,23,42,0.24)'
    );

    // Observation deck collar
    drawIsoBox(ctx, 6.35, 3.82, 8.05, 5.38, 2.6, 0.22, cam, viewW, viewH, '#64748b', '#475569', '#334155');

    // Glazed cantilevered cab
    drawIsoBox(
      ctx,
      6.42,
      3.88,
      7.98,
      5.32,
      2.82,
      0.72,
      cam,
      viewW,
      viewH,
      '#475569',
      night > 0.45 ? '#fde047' : '#38bdf8',
      night > 0.45 ? '#f59e0b' : '#0284c7',
      'rgba(15,23,42,0.42)'
    );

    // Roof cap & safety rail
    drawIsoBox(ctx, 6.26, 3.74, 8.14, 5.46, 3.54, 0.14, cam, viewW, viewH, '#f1f5f9', '#64748b', '#334155');

    // Rotating radar scanner & red aviation beacon
    const mastBot = worldToCanvas(7.2, 4.6, 3.68, cam, viewW, viewH);
    const top = worldToCanvas(7.2, 4.6, 4.18, cam, viewW, viewH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(1.4, 2 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(mastBot.x, mastBot.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();

    const barLen = 13 * cam.zoom;
    const rx = Math.cos(simTime * 2.2) * barLen;
    const ry = Math.sin(simTime * 2.2) * barLen * 0.42;
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = Math.max(2, 2.8 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(top.x - rx, top.y - ry);
    ctx.lineTo(top.x + rx, top.y + ry);
    ctx.stroke();

    if (Math.sin(simTime * 4.5) > 0.2) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(top.x, top.y - 3 * cam.zoom, Math.max(2, 2.5 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(top.x, top.y - 3 * cam.zoom, Math.max(5, 7 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawWindsock(
    ctx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    cam: CameraState,
    viewW: number,
    viewH: number,
    simTime: number
  ): void {
    const base = worldToCanvas(wx, wy, 0, cam, viewW, viewH);
    const top = worldToCanvas(wx, wy, 1.05, cam, viewW, viewH);
    const z = cam.zoom;

    // White mast
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = Math.max(1.2, 1.8 * z);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();

    // Gently rippling orange-and-white striped sock pointing east
    const wave = Math.sin(simTime * 3.8) * 2.5 * z;
    const segs = 4;
    for (let i = 0; i < segs; i++) {
      const x0 = top.x + i * 4.2 * z;
      const y0 = top.y + i * 0.5 * z + wave * (i / segs);
      const h0 = (4.5 - i * 0.6) * z;
      const h1 = (4.5 - (i + 1) * 0.6) * z;
      ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x0, y0 - h0 * 0.5);
      ctx.lineTo(x0 + 4.3 * z, y0 + 0.5 * z - h1 * 0.5);
      ctx.lineTo(x0 + 4.3 * z, y0 + 0.5 * z + h1 * 0.5);
      ctx.lineTo(x0, y0 + h0 * 0.5);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawHangarDepot(
    ctx: CanvasRenderingContext2D,
    cam: CameraState,
    viewW: number,
    viewH: number,
    night: number
  ): void {
    drawIsoRect(ctx, 4.2, 5.7, 7.2, 7.1, 0, cam, viewW, viewH, 'rgba(12,20,32,0.22)');
    drawIsoBox(
      ctx,
      4.15,
      5.45,
      6.95,
      6.72,
      0,
      0.85,
      cam,
      viewW,
      viewH,
      '#cbd5e1',
      night > 0.45 ? '#fde68a' : '#475569',
      '#334155',
      'rgba(15,23,42,0.3)'
    );
    // Dark open garage bays
    for (const bx of [4.45, 5.35, 6.2]) {
      drawIsoBox(ctx, bx, 6.68, bx + 0.58, 6.75, 0.02, 0.52, cam, viewW, viewH, '#0f172a', '#0f172a', '#1e293b');
    }
    this.drawFlatIsoText(ctx, 'OPS', 5.55, 6.08, 0, cam, viewW, viewH, 10, '#334155');
  }

  private drawFuelFarm(
    ctx: CanvasRenderingContext2D,
    cam: CameraState,
    viewW: number,
    viewH: number,
    night: number
  ): void {
    // Concrete containment bund pad
    drawIsoRect(ctx, 33.7, 5.15, 37.1, 6.95, 0, cam, viewW, viewH, '#64748b', '#facc15', 1.4);
    drawIsoCylinder(ctx, 34.65, 6.0, 0.58, 0.06, 1.05, cam, viewW, viewH, '#f8fafc', '#cbd5e1', '#94a3b8');
    drawIsoCylinder(ctx, 36.15, 6.0, 0.58, 0.06, 1.05, cam, viewW, viewH, '#f8fafc', '#cbd5e1', '#94a3b8');

    // Crisp hazard band across front
    const lp = worldToCanvas(35.4, 6.0, 1.25, cam, viewW, viewH);
    ctx.fillStyle = night > 0.5 ? '#fca5a5' : '#b91c1c';
    ctx.font = `800 ${Math.max(8, 9 * cam.zoom)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('JET A-1', lp.x, lp.y);
  }

  private drawJetbridge(
    ctx: CanvasRenderingContext2D,
    stand: StandState,
    cam: CameraState,
    viewW: number,
    viewH: number,
    _night: number
  ): void {
    // Support pillar
    drawIsoBox(ctx, stand.wx - 0.8, stand.wy - 1.35, stand.wx - 0.55, stand.wy - 1.1, 0, 0.42, cam, viewW, viewH, '#64748b', '#475569', '#334155');
    // Elevated glass/steel bridge corridor
    drawIsoBox(
      ctx,
      stand.wx - 0.96,
      6.7,
      stand.wx - 0.42,
      stand.wy - 0.72,
      0.42,
      0.44,
      cam,
      viewW,
      viewH,
      '#f1f5f9',
      '#7dd3fc',
      '#94a3b8',
      'rgba(15,23,42,0.28)'
    );
  }

  private drawAlpineTree(
    ctx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    scale: number,
    shade: number,
    cam: CameraState,
    viewW: number,
    viewH: number,
    night: number
  ): void {
    const p = worldToCanvas(wx, wy, 0, cam, viewW, viewH);
    const s = scale * cam.zoom;
    const darks = night > 0.5 ? ['#0d241c', '#122e24', '#0b1d17'] : ['#1f4a32', '#26583b', '#1b402b'];
    const lights = night > 0.5 ? ['#173c2f', '#1d4939', '#143328'] : ['#3d7a4c', '#4a8e56', '#336b41'];

    // Soft elliptical shadow
    ctx.fillStyle = 'rgba(12, 20, 32, 0.22)';
    ctx.beginPath();
    ctx.ellipse(p.x + 5 * s, p.y + 1.5 * s, 11 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.fillStyle = '#4e3629';
    ctx.fillRect(p.x - 1.8 * s, p.y - 7 * s, 3.6 * s, 8 * s);

    // Three two-tone shaded Alpine spruce tiers (lit left, cool shaded right)
    const lit = lights[shade % lights.length];
    const drk = darks[shade % darks.length];
    for (let i = 0; i < 3; i++) {
      const yOff = -6.5 * s - i * 8.5 * s;
      const w = (12.5 - i * 2.8) * s;
      const h = (15 - i * 2.2) * s;

      // Left sunlit side
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + yOff - h);
      ctx.lineTo(p.x - w, p.y + yOff);
      ctx.lineTo(p.x, p.y + yOff + 1.5 * s);
      ctx.closePath();
      ctx.fill();

      // Right shaded side
      ctx.fillStyle = drk;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + yOff - h);
      ctx.lineTo(p.x + w, p.y + yOff);
      ctx.lineTo(p.x, p.y + yOff + 1.5 * s);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawFlightOverlay(
    ctx: CanvasRenderingContext2D,
    f: Flight,
    cam: CameraState,
    viewW: number,
    viewH: number,
    simTime: number,
    selected: boolean
  ): void {
    const airline = AIRLINE_MAP[f.airlineIata];
    const p = worldToCanvas(f.x, f.y, f.z + 1.25, cam, viewW, viewH);

    let badgeText = f.flightNumber;
    let badgeColor = 'rgba(56, 189, 248, 0.7)';
    let ringProgress: number | null = null;

    if (f.state === 'APPROACHING') {
      badgeText = `${f.flightNumber} · LAND`;
      badgeColor = '#38bdf8';
    } else if (f.state === 'WAIT_STAND') {
      badgeText = `${f.flightNumber} · GATE`;
      badgeColor = '#fbbf24';
    } else if (f.state === 'HOLD_SHORT') {
      badgeText = `${f.flightNumber} · T/O`;
      badgeColor = '#34d399';
    } else if (f.state === 'SERVICING') {
      const total = f.services.length || 1;
      const doneSum = f.services.reduce((acc, s) => acc + s.progress, 0);
      ringProgress = doneSum / total;
      badgeText = `${f.flightNumber} ${Math.round(ringProgress * 100)}%`;
      badgeColor = f.waitingAlert ? '#fbbf24' : '#38bdf8';
    }

    const pulseY = f.waitingAlert ? Math.sin(simTime * 4.5) * 2 : 0;
    const py = p.y - 14 * clamp(cam.zoom, 0.72, 1.15) + pulseY;

    ctx.save();
    ctx.font = '700 10px system-ui, sans-serif';
    const textW = ctx.measureText(badgeText).width;
    const pw = textW + (ringProgress !== null ? 24 : 15);
    const ph = 18;

    ctx.fillStyle = selected ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = selected ? '#38bdf8' : badgeColor;
    ctx.lineWidth = selected ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.roundRect(p.x - pw / 2, py - ph / 2, pw, ph, 9);
    ctx.fill();
    ctx.stroke();

    // Airline dot
    ctx.fillStyle = airline.tailColor;
    ctx.beginPath();
    ctx.arc(p.x - pw / 2 + 8, py, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, p.x - pw / 2 + 14, py + 0.5);

    if (ringProgress !== null) {
      const rx = p.x + pw / 2 - 9;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, py, 4.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(rx, py, 4.8, -Math.PI / 2, -Math.PI / 2 + ringProgress * Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private strokeIsoLine(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    cam: CameraState,
    viewW: number,
    viewH: number
  ): void {
    const a = worldToCanvas(x1, y1, 0, cam, viewW, viewH);
    const b = worldToCanvas(x2, y2, 0, cam, viewW, viewH);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

export { TILE_W, TILE_H };
