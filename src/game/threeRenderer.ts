import * as THREE from 'three';
import { AIRPORT, ALPINE_TREES } from './airport';
import { AIRLINE_MAP, canFitStand } from './data';
import { GameEngine } from './engine';
import {
  type AircraftRig,
  type VehicleRig,
  createAircraftModel,
  createVehicleModel,
  updateAircraftModel,
  updateVehicleModel,
} from './threeModels';
import {
  createAsphaltTexture,
  createConcreteApronTexture,
  createGrassTexture,
  createRunwayTexture,
  createTerminalSignTexture,
  createWaterTexture,
} from './threeTextures';
import type { StandState } from './types';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getLightingFactors(timeOfDay: number): { night: number; sunset: number } {
  let night = 0;
  let sunset = 0;
  if (timeOfDay >= 0.45 && timeOfDay < 0.7) {
    const t = (timeOfDay - 0.45) / 0.25;
    sunset = Math.sin(t * Math.PI);
    night = Math.max(0, (t - 0.55) / 0.45) * 0.82;
  } else if (timeOfDay >= 0.7 && timeOfDay < 0.92) {
    night = 0.88;
  } else if (timeOfDay >= 0.92) {
    const t = (timeOfDay - 0.92) / 0.08;
    night = (1 - t) * 0.88;
    sunset = Math.sin(t * Math.PI) * 0.6;
  }
  return { night, sunset };
}

interface StandVisual {
  id: string;
  padMat: THREE.MeshBasicMaterial;
  borderMat: THREE.LineBasicMaterial;
  jetbridgeGroup?: THREE.Group;
  supDot: THREE.Mesh;
}

export class ThreeSceneRenderer {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private apronGlowLights: THREE.PointLight[] = [];
  private fog: THREE.Fog;
  private skyColor = new THREE.Color();
  private daySky = new THREE.Color('#8ec5ee');
  private duskSky = new THREE.Color('#e9986b');
  private nightSky = new THREE.Color('#132238');

  private radarBar!: THREE.Object3D;
  private towerBeacon!: THREE.Mesh;
  private windsockGroup!: THREE.Group;
  private glassMats: THREE.MeshStandardMaterial[] = [];
  private approachLights: THREE.MeshBasicMaterial[] = [];
  private taxiLightsGroup!: THREE.Group;
  private clouds: Array<{ mesh: THREE.Group; speed: number; baseX: number }> = [];
  private waterTex!: THREE.CanvasTexture;

  private standVisuals = new Map<string, StandVisual>();
  private aircraftRigs = new Map<string, AircraftRig>();
  private vehicleRigs = new Map<string, VehicleRig>();
  private smokeMeshes: THREE.Mesh[] = [];
  private smokeGeo = new THREE.SphereGeometry(1, 8, 8);

  constructor(canvas: HTMLCanvasElement, engine: GameEngine) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = this.daySky.clone();
    this.fog = new THREE.Fog('#c8e2f4', 52, 138);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 220);

    // Lighting rig
    this.hemiLight = new THREE.HemisphereLight('#d6ecff', '#5d8a4b', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff8eb', 1.85);
    this.sunLight.position.set(14, 28, 32);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 95;
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.target.position.set(20, 0, 14);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Warm apron floodlights for dusk/night
    for (const x of [11.5, 19.5, 27.5]) {
      const pl = new THREE.PointLight('#ffd98a', 0, 16, 1.5);
      pl.position.set(x, 3.2, 8.8);
      this.scene.add(pl);
      this.apronGlowLights.push(pl);
    }

    // Build static 3D Innsbruck diorama
    this.buildValleyAndMountains();
    this.buildRiverInn();
    this.buildLandside();
    this.buildAirportPavement();
    this.buildStands(engine.stands);
    this.buildTerminal();
    this.buildControlTower();
    this.buildHangarDepot();
    this.buildFuelFarm();
    this.buildWindsock();
    this.buildTrees();
    this.buildClouds();
    this.buildAirportLights();
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private buildValleyAndMountains(): void {
    // Wide seamless meadow valley
    const grassTex = createGrassTexture();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, metalness: 0.0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(20, 0, 14);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Sculpted 3D Nordkette Alpine Mountains encircling the horizon!
    const rockMat = new THREE.MeshStandardMaterial({ color: '#6b7a8c', roughness: 0.9, flatShading: true });
    const snowMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.65, flatShading: true });
    const forestMat = new THREE.MeshStandardMaterial({ color: '#3b6440', roughness: 0.92, flatShading: true });

    const peaks: Array<[number, number, number, number]> = [
      // Northern Nordkette wall behind terminal
      [-16, -24, 15, 16],
      [-2, -26, 17, 19],
      [11, -28, 16, 21],
      [25, -29, 18, 22],
      [39, -27, 16, 20],
      [53, -25, 16, 17],
      [67, -22, 14, 15],
      // Secondary foothills closer behind access road
      [-10, -14, 11, 9],
      [6, -15, 10, 8],
      [20, -16, 12, 9.5],
      [35, -15, 11, 8.5],
      [50, -13, 12, 9],
      // Far west & east valley ridges framing approach/departure
      [-32, 6, 15, 14],
      [-34, 24, 16, 15],
      [72, 8, 15, 15],
      [74, 26, 16, 16],
    ];

    for (let i = 0; i < peaks.length; i++) {
      const [px, pz, rad, h] = peaks[i];
      const mg = new THREE.Group();
      mg.position.set(px, 0, pz);

      const base = new THREE.Mesh(
        new THREE.ConeGeometry(rad, h * 0.55, 7),
        forestMat
      );
      base.position.y = h * 0.27;
      base.rotation.y = i * 0.7;
      base.receiveShadow = true;
      mg.add(base);

      const mid = new THREE.Mesh(
        new THREE.ConeGeometry(rad * 0.72, h * 0.72, 6),
        rockMat
      );
      mid.position.y = h * 0.52;
      mid.rotation.y = i * 1.1;
      mid.castShadow = true;
      mid.receiveShadow = true;
      mg.add(mid);

      if (h > 11) {
        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(rad * 0.34, h * 0.34, 6),
          snowMat
        );
        cap.position.y = h * 0.85;
        cap.rotation.y = i * 1.1;
        mg.add(cap);
      }
      this.scene.add(mg);
    }
  }

  private buildRiverInn(): void {
    // Sandy gravel river bank
    const bank = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 5.2),
      new THREE.MeshStandardMaterial({ color: '#c4ba9f', roughness: 0.96 })
    );
    bank.rotation.x = -Math.PI / 2;
    bank.position.set(20, 0.012, 27.6);
    bank.receiveShadow = true;
    this.scene.add(bank);

    // Shimmering turquoise River Inn
    this.waterTex = createWaterTexture();
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 3.8),
      new THREE.MeshStandardMaterial({
        map: this.waterTex,
        roughness: 0.18,
        metalness: 0.25,
      })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(20, 0.024, 27.6);
    water.receiveShadow = true;
    this.scene.add(water);
  }

  private buildLandside(): void {
    const asphalt = createAsphaltTexture(12, 1);
    const roadMat = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.9 });

    // Access boulevard behind terminal
    const road = new THREE.Mesh(new THREE.PlaneGeometry(68, 1.3), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(20, 0.018, 3.55);
    road.receiveShadow = true;
    this.scene.add(road);

    // Two parking lots
    for (const [px, pw] of [
      [14.8, 7.2],
      [26.6, 6.2],
    ]) {
      const lot = new THREE.Mesh(new THREE.PlaneGeometry(pw, 1.7), roadMat);
      lot.rotation.x = -Math.PI / 2;
      lot.position.set(px, 0.019, 2.2);
      lot.receiveShadow = true;
      this.scene.add(lot);
    }

    // Colorful 3D miniature parked cars
    const cars: Array<[number, string]> = [
      [12.0, '#ef4444'],
      [12.85, '#f8fafc'],
      [13.7, '#334155'],
      [15.0, '#3b82f6'],
      [15.85, '#e2e8f0'],
      [17.2, '#10b981'],
      [24.3, '#f59e0b'],
      [25.2, '#f8fafc'],
      [26.1, '#475569'],
      [27.7, '#dc2626'],
      [28.6, '#cbd5e1'],
    ];
    for (const [cx, color] of cars) {
      const car = new THREE.Group();
      car.position.set(cx, 0, 2.25);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.14, 0.56),
        new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25 })
      );
      body.position.y = 0.09;
      body.castShadow = true;
      car.add(body);
      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.11, 0.3),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2, metalness: 0.5 })
      );
      cab.position.set(0, 0.2, -0.02);
      car.add(cab);
      this.scene.add(car);
    }
  }

  private buildAirportPavement(): void {
    const asphalt = createAsphaltTexture(6, 1);
    const taxiMat = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.9 });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: createConcreteApronTexture(),
      roughness: 0.85,
    });

    const addFlat = (x1: number, z1: number, x2: number, z2: number, y: number, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };

    // Service road
    addFlat(3.8, 6.8, 37.4, 8.1, 0.02, taxiMat);

    // Concrete Apron (A1..A6)
    addFlat(7.4, 8.1, 33.5, 14.2, 0.022, concreteMat);

    // Departure lane & hold-short connector
    addFlat(4.1, 12.1, 8.2, 13.9, 0.02, taxiMat);
    addFlat(4.1, 12.1, 6.3, 18.8, 0.02, taxiMat);

    // Taxiway Alpha
    addFlat(4.1, 14.7, 35.2, 16.5, 0.02, taxiMat);

    // Exits E1 & E2
    addFlat(AIRPORT.exitE1X - 0.95, 15.6, AIRPORT.exitE1X + 0.95, 19.2, 0.02, taxiMat);
    addFlat(AIRPORT.exitE2X - 0.95, 15.6, AIRPORT.exitE2X + 0.95, 19.2, 0.02, taxiMat);

    // Runway shoulders
    addFlat(
      AIRPORT.runwayXStart - 0.5,
      AIRPORT.runwayY - AIRPORT.runwayHalfWidth - 0.38,
      AIRPORT.runwayXEnd + 0.5,
      AIRPORT.runwayY + AIRPORT.runwayHalfWidth + 0.38,
      0.018,
      new THREE.MeshStandardMaterial({ color: '#58626d', roughness: 0.94 })
    );

    // Main Runway 08/26 with crisp high-res markings CanvasTexture
    const rwyW = AIRPORT.runwayXEnd - AIRPORT.runwayXStart;
    const rwyH = AIRPORT.runwayHalfWidth * 2;
    const rwyMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(rwyW, rwyH),
      new THREE.MeshStandardMaterial({ map: createRunwayTexture(), roughness: 0.88 })
    );
    rwyMesh.rotation.x = -Math.PI / 2;
    rwyMesh.position.set(
      (AIRPORT.runwayXStart + AIRPORT.runwayXEnd) * 0.5,
      0.026,
      AIRPORT.runwayY
    );
    rwyMesh.receiveShadow = true;
    this.scene.add(rwyMesh);

    // Painted yellow taxiway centerlines
    const yellowMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const addLine = (x1: number, z1: number, x2: number, z2: number, w = 0.09) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), yellowMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -Math.atan2(dz, dx);
      m.position.set((x1 + x2) * 0.5, 0.032, (z1 + z2) * 0.5);
      this.scene.add(m);
    };

    addLine(5.2, AIRPORT.taxiAlphaY, AIRPORT.exitE2X, AIRPORT.taxiAlphaY);
    addLine(AIRPORT.holdShortX, AIRPORT.apronDepY, 31.2, AIRPORT.apronDepY);
    addLine(AIRPORT.holdShortX, AIRPORT.apronDepY, AIRPORT.holdShortX, AIRPORT.runwayY);
    addLine(AIRPORT.exitE1X, AIRPORT.taxiAlphaY, AIRPORT.exitE1X, AIRPORT.runwayY);
    addLine(AIRPORT.exitE2X, AIRPORT.taxiAlphaY, AIRPORT.exitE2X, AIRPORT.runwayY);

    // Hold-short double yellow bar + red 3D runway sign
    addLine(4.3, 18.2, 6.1, 18.2, 0.14);
    addLine(4.3, 17.92, 6.1, 17.92, 0.08);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.34, 0.18),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
    );
    sign.position.set(6.75, 0.22, 17.95);
    sign.castShadow = true;
    this.scene.add(sign);
  }

  private buildStands(stands: StandState[]): void {
    for (const s of stands) {
      const hw = s.maxSize === 'L' ? 2.1 : s.maxSize === 'M' ? 1.65 : 1.4;
      const hh = s.maxSize === 'L' ? 1.9 : 1.65;
      const w = hw * 2;
      const h = hh * 1.72;
      const cz = s.wy + hh * 0.14;

      const padMat = new THREE.MeshBasicMaterial({
        color: '#10b981',
        transparent: true,
        opacity: 0.04,
        side: THREE.DoubleSide,
      });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(w, h), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(s.wx, 0.028, cz);
      this.scene.add(pad);

      // Stand outline border
      const pts = [
        new THREE.Vector3(s.wx - hw, 0.036, s.wy - hh * 0.72),
        new THREE.Vector3(s.wx + hw, 0.036, s.wy - hh * 0.72),
        new THREE.Vector3(s.wx + hw, 0.036, s.wy + hh),
        new THREE.Vector3(s.wx - hw, 0.036, s.wy + hh),
        new THREE.Vector3(s.wx - hw, 0.036, s.wy - hh * 0.72),
      ];
      const borderMat = new THREE.LineBasicMaterial({ color: '#dc2626' });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), borderMat);
      this.scene.add(line);

      // Yellow lead-in T-line
      const lead = new THREE.Mesh(
        new THREE.PlaneGeometry(0.08, Math.abs(AIRPORT.apronDepY - (s.wy - 0.55))),
        new THREE.MeshBasicMaterial({ color: '#facc15' })
      );
      lead.rotation.x = -Math.PI / 2;
      lead.position.set(s.wx, 0.034, (AIRPORT.apronDepY + s.wy - 0.55) * 0.5);
      this.scene.add(lead);

      const tStop = new THREE.Mesh(
        new THREE.PlaneGeometry(0.85, 0.1),
        new THREE.MeshBasicMaterial({ color: '#facc15' })
      );
      tStop.rotation.x = -Math.PI / 2;
      tStop.position.set(s.wx, 0.035, s.wy - 0.55);
      this.scene.add(tStop);

      // Optional 3D Jetbridge for stands A4..A6
      let jetbridgeGroup: THREE.Group | undefined;
      if (s.jetbridge) {
        jetbridgeGroup = new THREE.Group();
        const bridge = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.52, s.wy - 0.7 - 6.7),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.38, metalness: 0.2 })
        );
        bridge.position.set(s.wx - 0.68, 0.92, (6.7 + s.wy - 0.7) * 0.5);
        bridge.castShadow = true;
        jetbridgeGroup.add(bridge);

        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(0.57, 0.24, s.wy - 0.75 - 6.7),
          new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.15, metalness: 0.65 })
        );
        glass.position.set(s.wx - 0.68, 0.95, (6.7 + s.wy - 0.7) * 0.5);
        jetbridgeGroup.add(glass);

        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.14, 0.7, 10),
          new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.6 })
        );
        pillar.position.set(s.wx - 0.68, 0.35, s.wy - 1.25);
        pillar.castShadow = true;
        jetbridgeGroup.add(pillar);

        jetbridgeGroup.visible = s.unlocked;
        this.scene.add(jetbridgeGroup);
      }

      // Supervisor active dot indicator
      const supDot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.08, 16),
        new THREE.MeshBasicMaterial({ color: '#0ea5e9' })
      );
      supDot.position.set(s.wx - hw + 0.42, 0.05, s.wy - hh * 0.48);
      supDot.visible = false;
      this.scene.add(supDot);

      this.standVisuals.set(s.id, { id: s.id, padMat, borderMat, jetbridgeGroup, supDot });
    }
  }

  private buildTerminal(): void {
    const g = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.75 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#4fa8d5',
      emissive: '#fbbf24',
      emissiveIntensity: 0,
      roughness: 0.14,
      metalness: 0.65,
    });
    this.glassMats.push(glassMat);

    const timberMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.68 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#e8edf2', roughness: 0.6 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.5 });

    // Stone base plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(21.8, 0.24, 2.45), concreteMat);
    plinth.position.set(20.75, 0.12, 5.6);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    // Lower reflective glass concourse
    const lower = new THREE.Mesh(new THREE.BoxGeometry(21.4, 1.05, 2.2), glassMat);
    lower.position.set(20.75, 0.76, 5.6);
    lower.castShadow = true;
    lower.receiveShadow = true;
    g.add(lower);

    // Architectural vertical mullions along glass concourse
    for (let x = 10.6; x <= 31.0; x += 1.55) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.08, 2.26), darkMetal);
      m.position.set(x, 0.76, 5.6);
      g.add(m);
    }

    // Warm Alpine cedar timber upper mezzanine
    const upper = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.76, 1.95), timberMat);
    upper.position.set(20.75, 1.66, 5.5);
    upper.castShadow = true;
    upper.receiveShadow = true;
    g.add(upper);

    // Cantilevered overhanging roof canopy
    const roof = new THREE.Mesh(new THREE.BoxGeometry(22.6, 0.22, 2.85), roofMat);
    roof.position.set(20.75, 2.15, 5.6);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // 3D Skylights glowing warmly at night
    for (const sx of [14.5, 20.75, 27.0]) {
      const sky = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 1.15), glassMat);
      sky.position.set(sx, 2.34, 5.55);
      sky.castShadow = true;
      g.add(sky);
    }

    // Rooftop HVAC units
    for (const hx of [17.7, 23.8]) {
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 0.8), concreteMat);
      hvac.position.set(hx, 2.38, 5.35);
      hvac.castShadow = true;
      g.add(hvac);
    }

    // Crisp mounted 3D INNSBRUCK · INN roof parapet sign
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.72, 0.14),
      new THREE.MeshStandardMaterial({ map: createTerminalSignTexture(), roughness: 0.35 })
    );
    signBoard.position.set(20.75, 2.48, 6.95);
    signBoard.castShadow = true;
    g.add(signBoard);

    this.scene.add(g);
  }

  private buildControlTower(): void {
    const g = new THREE.Group();
    g.position.set(7.2, 0, 4.6);

    const concrete = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7 });
    const slate = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.55 });
    const cabGlass = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#fde047',
      emissiveIntensity: 0,
      roughness: 0.12,
      metalness: 0.72,
    });
    this.glassMats.push(cabGlass);

    const podium = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.55, 1.45), slate);
    podium.position.y = 0.275;
    podium.castShadow = true;
    g.add(podium);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 2.6, 8), concrete);
    shaft.position.y = 1.8;
    shaft.castShadow = true;
    g.add(shaft);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.55, 0.32, 8), slate);
    collar.position.y = 3.2;
    collar.castShadow = true;
    g.add(collar);

    const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.92, 0.85, 8), cabGlass);
    cab.position.y = 3.76;
    cab.castShadow = true;
    g.add(cab);

    const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.12, 0.18, 8), concrete);
    roof.position.y = 4.26;
    roof.castShadow = true;
    g.add(roof);

    // Rotating 3D radar scanner
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.7, 6), slate);
    mast.position.y = 4.65;
    g.add(mast);

    const radarGroup = new THREE.Group();
    radarGroup.position.y = 4.98;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.14, 0.12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
    );
    radarGroup.add(bar);
    g.add(radarGroup);
    this.radarBar = radarGroup;

    // Red blinking aviation beacon
    this.towerBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#ef4444' })
    );
    this.towerBeacon.position.y = 5.22;
    g.add(this.towerBeacon);

    this.scene.add(g);
  }

  private buildHangarDepot(): void {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 1.05, 1.4),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.65 })
    );
    wall.position.set(5.55, 0.525, 6.08);
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(3.15, 0.16, 1.65),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5 })
    );
    roof.position.set(5.55, 1.12, 6.08);
    roof.castShadow = true;
    g.add(roof);

    // Dark recessed garage bays
    const bayMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.8 });
    for (const bx of [4.65, 5.55, 6.45]) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.64, 0.08), bayMat);
      bay.position.set(bx, 0.32, 6.77);
      g.add(bay);
    }
    this.scene.add(g);
  }

  private buildFuelFarm(): void {
    const g = new THREE.Group();
    // Concrete containment bund
    const bund = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.12, 1.95),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 })
    );
    bund.position.set(35.4, 0.06, 6.05);
    bund.receiveShadow = true;
    g.add(bund);

    for (const tx of [34.65, 36.15]) {
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.58, 0.58, 1.25, 18),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.2 })
      );
      tank.position.set(tx, 0.72, 6.05);
      tank.castShadow = true;
      tank.receiveShadow = true;
      g.add(tank);

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.59, 0.59, 0.16, 18),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 })
      );
      band.position.set(tx, 0.92, 6.05);
      g.add(band);
    }

    // Pipe bridge
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.6, roughness: 0.3 })
    );
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(35.4, 1.15, 6.05);
    g.add(pipe);

    this.scene.add(g);
  }

  private buildWindsock(): void {
    const g = new THREE.Group();
    g.position.set(8.6, 0, 22.8);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.045, 1.45, 8),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
    );
    pole.position.y = 0.725;
    pole.castShadow = true;
    g.add(pole);

    const sock = new THREE.Group();
    sock.position.set(0, 1.38, 0);
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11 - i * 0.015, 0.095 - i * 0.015, 0.24, 10),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? '#f97316' : '#ffffff', roughness: 0.7 })
      );
      seg.rotation.z = -Math.PI / 2;
      seg.position.x = 0.14 + i * 0.23;
      sock.add(seg);
    }
    g.add(sock);
    this.windsockGroup = sock;
    this.scene.add(g);
  }

  private buildTrees(): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
    const greens = ['#234d34', '#2d6140', '#38754b'];
    const greenMats = greens.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true }));

    for (const t of ALPINE_TREES) {
      const tg = new THREE.Group();
      tg.position.set(t.x, 0, t.y);
      const s = t.scale;

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * s, 0.11 * s, 0.55 * s, 6), trunkMat);
      trunk.position.y = 0.275 * s;
      trunk.castShadow = true;
      tg.add(trunk);

      const mat = greenMats[t.shade % greenMats.length];
      for (let i = 0; i < 3; i++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry((0.62 - i * 0.14) * s, (0.9 - i * 0.12) * s, 7), mat);
        cone.position.y = (0.72 + i * 0.44) * s;
        cone.castShadow = true;
        cone.receiveShadow = true;
        tg.add(cone);
      }
      this.scene.add(tg);
    }
  }

  private buildClouds(): void {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      transparent: true,
      opacity: 0.82,
    });
    const layout: Array<[number, number, number, number]> = [
      [4, 15.5, -18, 0.65],
      [22, 17.5, -21, 0.45],
      [40, 16.0, -19, 0.55],
      [-10, 17.0, -12, 0.7],
    ];
    for (const [bx, by, bz, speed] of layout) {
      const cg = new THREE.Group();
      cg.position.set(bx, by, bz);
      const puffs: Array<[number, number, number, number]> = [
        [0, 0, 0, 1.5],
        [-1.4, -0.25, 0.2, 1.1],
        [1.5, -0.2, -0.1, 1.2],
        [0.4, 0.55, 0.1, 1.0],
      ];
      for (const [px, py, pz, r] of puffs) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 7), cloudMat);
        s.scale.set(1.25, 0.62, 0.9);
        s.position.set(px, py, pz);
        cg.add(s);
      }
      this.scene.add(cg);
      this.clouds.push({ mesh: cg, speed, baseX: bx });
    }
  }

  private buildAirportLights(): void {
    // Runway edge lights
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
    const amberMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
    const bulbGeo = new THREE.SphereGeometry(0.065, 6, 6);
    for (let x = AIRPORT.runwayXStart + 0.8; x <= AIRPORT.runwayXEnd - 0.8; x += 2.6) {
      for (const side of [-1, 1]) {
        const bulb = new THREE.Mesh(bulbGeo, x > AIRPORT.runwayXEnd - 6 ? amberMat : edgeMat);
        bulb.position.set(x, 0.08, AIRPORT.runwayY + side * (AIRPORT.runwayHalfWidth + 0.16));
        this.scene.add(bulb);
      }
    }

    // Sequenced flashing approach rabbit lights
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mat);
      b.position.set(AIRPORT.runwayXStart - 1.2 - i * 1.45, 0.12, AIRPORT.runwayY);
      this.scene.add(b);
      this.approachLights.push(mat);
    }

    // PAPI lights (2 red, 2 white)
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.12, 0.16),
        new THREE.MeshBasicMaterial({ color: i < 2 ? '#ef4444' : '#fef9c3' })
      );
      p.position.set(7.4, 0.08, AIRPORT.runwayY - 2.18 - i * 0.28);
      this.scene.add(p);
    }

    // Blue taxiway edge lights (visible primarily dusk/night)
    this.taxiLightsGroup = new THREE.Group();
    const blueMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    for (let x = 6.5; x <= 33; x += 3.2) {
      for (const tz of [AIRPORT.taxiAlphaY - 0.9, AIRPORT.taxiAlphaY + 0.9]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), blueMat);
        b.position.set(x, 0.08, tz);
        this.taxiLightsGroup.add(b);
      }
    }
    this.scene.add(this.taxiLightsGroup);
  }

  public render(engine: GameEngine, overlayCtx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
    const { night, sunset } = getLightingFactors(engine.getEffectiveTimeOfDay());

    // 1. Dynamic Sky, Fog & Lighting
    if (night > 0.5) {
      this.skyColor.copy(this.daySky).lerp(this.nightSky, night);
      this.hemiLight.intensity = 0.42;
      this.sunLight.intensity = 0.35;
      this.sunLight.color.set('#93c5fd');
      this.sunLight.position.set(-10, 22, 18);
    } else if (sunset > 0.25) {
      this.skyColor.copy(this.daySky).lerp(this.duskSky, sunset);
      this.hemiLight.intensity = 0.65;
      this.sunLight.intensity = 1.45;
      this.sunLight.color.set('#ffb370');
      this.sunLight.position.set(-22, 14, 24);
    } else {
      this.skyColor.copy(this.daySky);
      this.hemiLight.intensity = 0.92;
      this.sunLight.intensity = 1.85;
      this.sunLight.color.set('#fff8eb');
      this.sunLight.position.set(14, 28, 32);
    }
    (this.scene.background as THREE.Color).copy(this.skyColor);
    this.fog.color.copy(this.skyColor);

    const glow = Math.max(night * 1.15, sunset * 0.45);
    for (const gm of this.glassMats) gm.emissiveIntensity = glow;
    for (const pl of this.apronGlowLights) pl.intensity = glow * 2.2;
    this.taxiLightsGroup.visible = night > 0.2 || sunset > 0.4;

    // Animate radar, beacon, windsock, water & clouds
    this.radarBar.rotation.y = engine.simTime * 2.2;
    this.towerBeacon.visible = Math.sin(engine.simTime * 4.5) > 0.15;
    this.windsockGroup.rotation.y = Math.sin(engine.simTime * 2.4) * 0.18;
    this.windsockGroup.rotation.z = -0.06 + Math.sin(engine.simTime * 4.2) * 0.05;
    this.waterTex.offset.x = (engine.simTime * 0.05) % 1;

    for (const c of this.clouds) {
      c.mesh.position.x = -25 + ((c.baseX + 25 + engine.simTime * c.speed) % 90);
      c.mesh.visible = night < 0.7;
    }

    const activeSeq = Math.floor(engine.simTime * 6) % 4;
    this.approachLights.forEach((m, i) => {
      m.color.set(activeSeq === 3 - i ? '#ffffff' : '#0284c7');
    });

    // 2. Sync Stand Visuals
    const selectedFlight = engine.flights.find((f) => f.id === engine.selectedFlightId) ?? null;
    const assignMode =
      selectedFlight &&
      !selectedFlight.standId &&
      (selectedFlight.state === 'APPROACHING' ||
        selectedFlight.state === 'LANDING' ||
        selectedFlight.state === 'WAIT_STAND');

    for (const s of engine.stands) {
      const sv = this.standVisuals.get(s.id);
      if (!sv) continue;
      const canAssign = Boolean(
        assignMode &&
          selectedFlight &&
          s.unlocked &&
          !s.occupiedBy &&
          !s.reservedBy &&
          canFitStand(selectedFlight.size, s.maxSize)
      );

      if (canAssign) {
        sv.padMat.color.set('#10b981');
        sv.padMat.opacity = 0.24 + 0.15 * Math.sin(engine.simTime * 5);
        sv.borderMat.color.set('#34d399');
      } else if (s.reservedBy) {
        sv.padMat.color.set('#38bdf8');
        sv.padMat.opacity = 0.2;
        sv.borderMat.color.set('#38bdf8');
      } else if (s.unlocked) {
        sv.padMat.opacity = 0.02;
        sv.borderMat.color.set('#dc2626');
      } else {
        sv.padMat.color.set('#0f172a');
        sv.padMat.opacity = 0.18;
        sv.borderMat.color.set('#94a3b8');
      }

      if (sv.jetbridgeGroup) sv.jetbridgeGroup.visible = s.unlocked;
      sv.supDot.visible = s.unlocked && s.supervisorUnlocked && s.supervisorEnabled;
    }

    // 3. Sync Aircraft 3D Rigs
    const aliveFlights = new Set<string>();
    for (const f of engine.flights) {
      aliveFlights.add(f.id);
      let rig = this.aircraftRigs.get(f.id);
      if (!rig) {
        rig = createAircraftModel(f);
        this.scene.add(rig.group);
        this.aircraftRigs.set(f.id, rig);
      }
      updateAircraftModel(rig, f, engine.simTime, f.id === engine.selectedFlightId, night);
    }
    for (const [id, rig] of this.aircraftRigs.entries()) {
      if (!aliveFlights.has(id)) {
        this.scene.remove(rig.group);
        this.aircraftRigs.delete(id);
      }
    }

    // 4. Sync Vehicle 3D Rigs
    const aliveVehicles = new Set<string>();
    for (const v of engine.vehicles) {
      aliveVehicles.add(v.id);
      let rig = this.vehicleRigs.get(v.id);
      if (!rig) {
        rig = createVehicleModel(v);
        this.scene.add(rig.group);
        this.vehicleRigs.set(v.id, rig);
      }
      updateVehicleModel(rig, v, engine.simTime, night);
    }
    for (const [id, rig] of this.vehicleRigs.entries()) {
      if (!aliveVehicles.has(id)) {
        this.scene.remove(rig.group);
        this.vehicleRigs.delete(id);
      }
    }

    // 5. Sync 3D Touchdown Smoke Particles
    while (this.smokeMeshes.length < engine.particles.length) {
      const m = new THREE.Mesh(
        this.smokeGeo,
        new THREE.MeshBasicMaterial({ color: '#f1f5f9', transparent: true, opacity: 0.5 })
      );
      this.scene.add(m);
      this.smokeMeshes.push(m);
    }
    for (let i = 0; i < this.smokeMeshes.length; i++) {
      const m = this.smokeMeshes[i];
      if (i < engine.particles.length) {
        const p = engine.particles[i];
        m.visible = true;
        m.position.set(p.x, p.z + 0.1, p.y);
        m.scale.setScalar(p.radius * 0.9);
        (m.material as THREE.MeshBasicMaterial).opacity = clamp(1 - p.age / p.maxAge, 0, 1) * 0.55;
      } else {
        m.visible = false;
      }
    }

    // 6. Render WebGL 3D Scene
    this.renderer.render(this.scene, this.camera);

    // 7. Render crisp 2D projected overlay badges & popups
    this.renderOverlay(overlayCtx, viewW, viewH, engine);
  }

  private renderOverlay(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    engine: GameEngine
  ): void {
    ctx.clearRect(0, 0, viewW, viewH);
    const tmp = new THREE.Vector3();

    const toScreen = (wx: number, wy: number, wz: number) => {
      tmp.set(wx, wy, wz).project(this.camera);
      if (tmp.z > 1) return null;
      return {
        x: (tmp.x * 0.5 + 0.5) * viewW,
        y: (-tmp.y * 0.5 + 0.5) * viewH,
      };
    };

    // Stand labels (clean, minimal ground tags)
    for (const s of engine.stands) {
      const sp = toScreen(s.wx, 0.08, s.wy + 1.25);
      if (!sp) continue;
      ctx.save();
      if (s.unlocked) {
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const txt = `${s.id} · ${s.maxSize}`;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillText(txt, sp.x + 1, sp.y + 1);
        ctx.fillStyle = '#fde047';
        ctx.fillText(txt, sp.x, sp.y);
      } else {
        const txt = `${s.id} · €${(s.cost / 1000).toFixed(s.cost % 1000 === 0 ? 0 : 1)}k`;
        ctx.font = '700 9.5px system-ui, sans-serif';
        const tw = ctx.measureText(txt).width + 12;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(sp.x - tw / 2, sp.y - 8.5, tw, 17, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, sp.x, sp.y + 0.5);
      }
      ctx.restore();
    }

    // Crisp floating callsign pills above aircraft
    for (const f of engine.flights) {
      const airline = AIRLINE_MAP[f.airlineIata];
      const sp = toScreen(f.x, f.z + 1.55, f.y);
      if (!sp) continue;

      let badgeText = f.flightNumber;
      let badgeColor = 'rgba(56, 189, 248, 0.75)';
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
        const doneSum = f.services.reduce((acc, t) => acc + t.progress, 0);
        ringProgress = doneSum / total;
        badgeText = `${f.flightNumber} ${Math.round(ringProgress * 100)}%`;
        badgeColor = f.waitingAlert ? '#fbbf24' : '#38bdf8';
      }

      const selected = f.id === engine.selectedFlightId;
      const py = sp.y + (f.waitingAlert ? Math.sin(engine.simTime * 4.5) * 2 : 0);

      ctx.save();
      ctx.font = '700 10.5px system-ui, sans-serif';
      const textW = ctx.measureText(badgeText).width;
      const pw = textW + (ringProgress !== null ? 24 : 15);
      const ph = 19;

      ctx.fillStyle = selected ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.78)';
      ctx.strokeStyle = selected ? '#38bdf8' : badgeColor;
      ctx.lineWidth = selected ? 2 : 1.3;
      ctx.beginPath();
      ctx.roundRect(sp.x - pw / 2, py - ph / 2, pw, ph, 9.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = airline.tailColor;
      ctx.beginPath();
      ctx.arc(sp.x - pw / 2 + 8, py, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, sp.x - pw / 2 + 14, py + 0.5);

      if (ringProgress !== null) {
        const rx = sp.x + pw / 2 - 9;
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

    // Rising payout popups
    for (const pop of engine.popups) {
      const sp = toScreen(pop.x, pop.z + 1.5, pop.y);
      if (!sp) continue;
      const alpha = clamp(1 - pop.age / pop.maxAge, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillText(pop.text, sp.x + 1, sp.y + 1.5);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, sp.x, sp.y);
      if (pop.subText) {
        ctx.font = '700 10.5px system-ui, sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(pop.subText, sp.x, sp.y + 14);
      }
      ctx.restore();
    }
  }

  public dispose(): void {
    this.renderer.dispose();
  }
}
