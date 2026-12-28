import * as THREE from 'three';
import { ALPINE_TREES } from './airport';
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
import type { AirportConfig, BiomeType, RunwayGeometry, StandState } from './types';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface AtmosphereKeyframe {
  t: number;
  night: number;
  dusk: number;
  sunInt: number;
  hemiInt: number;
  sunColor: THREE.Color;
  sunPos: THREE.Vector3;
  hemiSky: THREE.Color;
}

const ATMOSPHERE_KEYFRAMES: AtmosphereKeyframe[] = [
  {
    t: 0.0,
    night: 0.28,
    dusk: 0.72,
    sunInt: 0.95,
    hemiInt: 0.62,
    sunColor: new THREE.Color('#ffba86'),
    sunPos: new THREE.Vector3(28, 12, 22),
    hemiSky: new THREE.Color('#fcd5b4'),
  },
  {
    t: 0.12,
    night: 0.0,
    dusk: 0.0,
    sunInt: 1.78,
    hemiInt: 0.88,
    sunColor: new THREE.Color('#fff7e6'),
    sunPos: new THREE.Vector3(24, 24, 28),
    hemiSky: new THREE.Color('#dbeafe'),
  },
  {
    t: 0.28,
    night: 0.0,
    dusk: 0.0,
    sunInt: 1.88,
    hemiInt: 0.94,
    sunColor: new THREE.Color('#fffaf0'),
    sunPos: new THREE.Vector3(14, 28, 32),
    hemiSky: new THREE.Color('#e0f2fe'),
  },
  {
    t: 0.44,
    night: 0.0,
    dusk: 0.18,
    sunInt: 1.72,
    hemiInt: 0.84,
    sunColor: new THREE.Color('#ffe5bd'),
    sunPos: new THREE.Vector3(-6, 22, 30),
    hemiSky: new THREE.Color('#fde6c8'),
  },
  {
    t: 0.58,
    night: 0.14,
    dusk: 1.0,
    sunInt: 1.32,
    hemiInt: 0.64,
    sunColor: new THREE.Color('#ffa45e'),
    sunPos: new THREE.Vector3(-22, 13, 24),
    hemiSky: new THREE.Color('#fdba74'),
  },
  {
    t: 0.69,
    night: 0.72,
    dusk: 0.45,
    sunInt: 0.55,
    hemiInt: 0.48,
    sunColor: new THREE.Color('#8fb4e8'),
    sunPos: new THREE.Vector3(-18, 16, 20),
    hemiSky: new THREE.Color('#64748b'),
  },
  {
    t: 0.82,
    night: 0.92,
    dusk: 0.0,
    sunInt: 0.36,
    hemiInt: 0.42,
    sunColor: new THREE.Color('#93c5fd'),
    sunPos: new THREE.Vector3(-10, 22, 18),
    hemiSky: new THREE.Color('#334155'),
  },
  {
    t: 0.92,
    night: 0.72,
    dusk: 0.35,
    sunInt: 0.48,
    hemiInt: 0.48,
    sunColor: new THREE.Color('#a5b4fc'),
    sunPos: new THREE.Vector3(20, 14, 18),
    hemiSky: new THREE.Color('#6366f1'),
  },
  {
    t: 1.0,
    night: 0.28,
    dusk: 0.72,
    sunInt: 0.95,
    hemiInt: 0.62,
    sunColor: new THREE.Color('#ffba86'),
    sunPos: new THREE.Vector3(28, 12, 22),
    hemiSky: new THREE.Color('#fcd5b4'),
  },
];

const _duskGround = new THREE.Color('#7c5c43');
const _nightGround = new THREE.Color('#182436');
const _cloudDay = new THREE.Color('#ffffff');
const _cloudDusk = new THREE.Color('#ffd4b2');
const _cloudNight = new THREE.Color('#2c3e55');

function sampleAtmosphere(
  rawT: number,
  daySky: THREE.Color,
  duskSky: THREE.Color,
  nightSky: THREE.Color,
  dayGround: THREE.Color,
  out: {
    night: number;
    dusk: number;
    sunInt: number;
    hemiInt: number;
    skyColor: THREE.Color;
    sunColor: THREE.Color;
    sunPos: THREE.Vector3;
    hemiSky: THREE.Color;
    hemiGround: THREE.Color;
  }
): void {
  const t = ((rawT % 1) + 1) % 1;
  let a = ATMOSPHERE_KEYFRAMES[0];
  let b = ATMOSPHERE_KEYFRAMES[1];
  for (let i = 0; i < ATMOSPHERE_KEYFRAMES.length - 1; i++) {
    if (t >= ATMOSPHERE_KEYFRAMES[i].t && t <= ATMOSPHERE_KEYFRAMES[i + 1].t) {
      a = ATMOSPHERE_KEYFRAMES[i];
      b = ATMOSPHERE_KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, b.t - a.t);
  const u = smoothstep(0, 1, (t - a.t) / span);

  out.night = a.night + (b.night - a.night) * u;
  out.dusk = a.dusk + (b.dusk - a.dusk) * u;
  out.sunInt = a.sunInt + (b.sunInt - a.sunInt) * u;
  out.hemiInt = a.hemiInt + (b.hemiInt - a.hemiInt) * u;
  out.sunColor.copy(a.sunColor).lerp(b.sunColor, u);
  out.sunPos.copy(a.sunPos).lerp(b.sunPos, u);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, u);

  out.skyColor.copy(daySky).lerp(duskSky, out.dusk).lerp(nightSky, out.night);
  out.hemiGround
    .copy(dayGround)
    .lerp(_duskGround, out.dusk * 0.45)
    .lerp(_nightGround, out.night * 0.82);
}

interface StandVisual {
  id: string;
  padMat: THREE.MeshBasicMaterial;
  borderMat: THREE.LineBasicMaterial;
  jetbridgeGroup: THREE.Group;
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
  private dayGroundColor = new THREE.Color('#5d8a4b');
  private displayTimeOfDay: number | null = null;
  private lastRenderMs = 0;
  private atmoOut = {
    night: 0,
    dusk: 0,
    sunInt: 1.88,
    hemiInt: 0.94,
    skyColor: new THREE.Color('#8ec5ee'),
    sunColor: new THREE.Color('#fffaf0'),
    sunPos: new THREE.Vector3(14, 28, 32),
    hemiSky: new THREE.Color('#e0f2fe'),
    hemiGround: new THREE.Color('#5d8a4b'),
  };

  private airportGroup = new THREE.Group();
  private builtAirportVersion = -1;
  private radarBar: THREE.Object3D | null = null;
  private towerBeacon: THREE.Mesh | null = null;
  private windsockGroup: THREE.Group | null = null;
  private glassMats: THREE.MeshStandardMaterial[] = [];
  private skylineWindowMats: THREE.MeshStandardMaterial[] = [];
  private windmillBlades: THREE.Object3D[] = [];
  private approachLights: THREE.MeshBasicMaterial[] = [];
  private taxiLightsGroup: THREE.Group | null = null;
  private taxiLightMat: THREE.MeshBasicMaterial | null = null;
  private cloudMat: THREE.MeshStandardMaterial | null = null;
  private clouds: Array<{ mesh: THREE.Group; speed: number; baseX: number }> = [];
  private waterTex: THREE.CanvasTexture | null = null;

  // Dynamic facility groups toggled/scaled by levels
  private facilityGroups: {
    baggageHall: THREE.Group | null;
    dutyFree: THREE.Group | null;
    cafes: THREE.Group | null;
    lounges: THREE.Group | null;
    taxis: THREE.Group | null;
    publicTransport: THREE.Group | null;
    parkingLevels: THREE.Group[];
  } = {
    baggageHall: null,
    dutyFree: null,
    cafes: null,
    lounges: null,
    taxis: null,
    publicTransport: null,
    parkingLevels: [],
  };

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
    this.fog = new THREE.Fog('#c8e2f4', 56, 148);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 240);

    this.hemiLight = new THREE.HemisphereLight('#d6ecff', '#5d8a4b', 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff8eb', 1.85);
    this.sunLight.position.set(14, 28, 32);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 100;
    const d = 30;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.target.position.set(20, 0, 14);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    for (const x of [11.5, 19.5, 27.5]) {
      const pl = new THREE.PointLight('#ffd98a', 0, 18, 1.5);
      pl.position.set(x, 3.2, 8.8);
      this.scene.add(pl);
      this.apronGlowLights.push(pl);
    }

    this.scene.add(this.airportGroup);
    this.rebuildAirport(engine);
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  public rebuildAirport(engine: GameEngine): void {
    // Clear previous airport meshes cleanly
    while (this.airportGroup.children.length > 0) {
      this.airportGroup.remove(this.airportGroup.children[0]);
    }
    this.standVisuals.clear();
    this.aircraftRigs.clear();
    this.vehicleRigs.clear();
    this.smokeMeshes = [];
    this.glassMats = [];
    this.skylineWindowMats = [];
    this.windmillBlades = [];
    this.approachLights = [];
    this.clouds = [];
    this.cloudMat = null;
    this.taxiLightMat = null;
    this.facilityGroups = {
      baggageHall: null,
      dutyFree: null,
      cafes: null,
      lounges: null,
      taxis: null,
      publicTransport: null,
      parkingLevels: [],
    };

    const cfg = engine.getAirportConfig();
    this.builtAirportVersion = engine.airportVersion;

    // Sky palette tuned per biome
    if (cfg.biome === 'swiss_snow') {
      this.daySky.set('#a8d2f4');
      this.dayGroundColor.set('#cbd5e1');
    } else if (cfg.biome === 'desert_skyline') {
      this.daySky.set('#84c7f2');
      this.dayGroundColor.set('#d4a36a');
    } else if (cfg.biome === 'dutch_polder') {
      this.daySky.set('#8ec5ee');
      this.dayGroundColor.set('#6aa356');
    } else {
      this.daySky.set('#8ec5ee');
      this.dayGroundColor.set('#5d8a4b');
    }
    this.hemiLight.groundColor.copy(this.dayGroundColor);

    this.buildBiomeEnvironment(cfg.biome);
    this.buildLandside(cfg);
    this.buildAirportPavement(cfg);
    this.buildStands(cfg, engine.stands);
    this.buildTerminal(cfg);
    this.buildFacilityStructures(cfg);
    this.buildControlTower();
    this.buildHangarDepot();
    this.buildFuelFarm();
    this.buildWindsock(cfg);
    this.buildBiomeProps(cfg.biome, cfg);
    this.buildClouds();
    this.buildAirportLights(cfg);
  }

  private buildBiomeEnvironment(biome: BiomeType): void {
    // Ground plane
    let groundMat: THREE.MeshStandardMaterial;
    if (biome === 'swiss_snow') {
      groundMat = new THREE.MeshStandardMaterial({ color: '#e8eff7', roughness: 0.88 });
    } else if (biome === 'desert_skyline') {
      groundMat = new THREE.MeshStandardMaterial({ color: '#dec08f', roughness: 0.94 });
    } else {
      groundMat = new THREE.MeshStandardMaterial({ map: createGrassTexture(), roughness: 0.92 });
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(20, 0, 14);
    ground.receiveShadow = true;
    this.airportGroup.add(ground);

    // Water feature (River Inn / Glacial Lake / Dutch Canals / Jamaica Bay / Arabian Gulf)
    this.waterTex = createWaterTexture();
    const waterColor =
      biome === 'swiss_snow' ? '#5ea4c7' : biome === 'desert_skyline' ? '#29a3b8' : '#3f9ec2';
    const waterZ = biome === 'dutch_polder' ? 28.4 : 29.0;
    const waterWidth = biome === 'coastal_city' || biome === 'desert_skyline' ? 9.5 : 4.2;

    const bankColor =
      biome === 'swiss_snow'
        ? '#cbd5e1'
        : biome === 'desert_skyline'
          ? '#e8d0a4'
          : biome === 'coastal_city'
            ? '#94a3b8'
            : '#c4ba9f';

    const bank = new THREE.Mesh(
      new THREE.PlaneGeometry(180, waterWidth + 1.8),
      new THREE.MeshStandardMaterial({ color: bankColor, roughness: 0.95 })
    );
    bank.rotation.x = -Math.PI / 2;
    bank.position.set(20, 0.012, waterZ);
    bank.receiveShadow = true;
    this.airportGroup.add(bank);

    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(180, waterWidth),
      new THREE.MeshStandardMaterial({ map: this.waterTex, color: waterColor, roughness: 0.18, metalness: 0.28 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(20, 0.024, waterZ);
    water.receiveShadow = true;
    this.airportGroup.add(water);

    // Mountains for Alpine / Swiss biomes
    if (biome === 'alpine' || biome === 'swiss_snow' || biome === 'swiss_hills') {
      const rockMat = new THREE.MeshStandardMaterial({
        color: biome === 'swiss_snow' ? '#7b8a9e' : '#6b7a8c',
        roughness: 0.9,
        flatShading: true,
      });
      const snowMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6, flatShading: true });
      const baseMat = new THREE.MeshStandardMaterial({
        color: biome === 'swiss_snow' ? '#dbe7f3' : '#3b6440',
        roughness: 0.92,
        flatShading: true,
      });
      const scaleH = biome === 'swiss_snow' ? 1.2 : biome === 'swiss_hills' ? 0.72 : 1.0;

      const peaks: Array<[number, number, number, number]> = [
        [-16, -24, 15, 16],
        [-2, -26, 17, 19],
        [11, -28, 16, 21],
        [25, -29, 18, 22],
        [39, -27, 16, 20],
        [53, -25, 16, 17],
        [67, -22, 14, 15],
        [-10, -14, 11, 9],
        [6, -15, 10, 8],
        [20, -16, 12, 9.5],
        [35, -15, 11, 8.5],
        [50, -13, 12, 9],
        [-34, 8, 15, 14],
        [72, 10, 15, 15],
      ];

      for (let i = 0; i < peaks.length; i++) {
        const [px, pz, rad, rawH] = peaks[i];
        const h = rawH * scaleH;
        const mg = new THREE.Group();
        mg.position.set(px, 0, pz);

        const base = new THREE.Mesh(new THREE.ConeGeometry(rad, h * 0.56, 7), baseMat);
        base.position.y = h * 0.28;
        base.rotation.y = i * 0.7;
        base.receiveShadow = true;
        mg.add(base);

        const mid = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.72, h * 0.72, 6), rockMat);
        mid.position.y = h * 0.52;
        mid.rotation.y = i * 1.1;
        mid.castShadow = true;
        mg.add(mid);

        if (h > 9.5 || biome === 'swiss_snow') {
          const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.42, h * 0.42, 6), snowMat);
          cap.position.y = h * 0.8;
          cap.rotation.y = i * 1.1;
          mg.add(cap);
        }
        this.airportGroup.add(mg);
      }
    }

    // Dutch Polder Tulip Fields & Canal Strips
    if (biome === 'dutch_polder') {
      const tulipColors = ['#e11d48', '#facc15', '#a855f7', '#fb923c', '#ec4899'];
      for (let i = 0; i < 6; i++) {
        const strip = new THREE.Mesh(
          new THREE.PlaneGeometry(5.5, 1.4),
          new THREE.MeshStandardMaterial({ color: tulipColors[i % tulipColors.length], roughness: 0.9 })
        );
        strip.rotation.x = -Math.PI / 2;
        strip.position.set(2 + i * 6.8, 0.015, -5.5 - (i % 2) * 2.2);
        this.airportGroup.add(strip);
      }
      // Second north canal
      const canal = new THREE.Mesh(
        new THREE.PlaneGeometry(140, 2.2),
        new THREE.MeshStandardMaterial({ map: this.waterTex, roughness: 0.2 })
      );
      canal.rotation.x = -Math.PI / 2;
      canal.position.set(20, 0.018, -1.6);
      this.airportGroup.add(canal);
    }

    // New York Manhattan Skyline
    if (biome === 'coastal_city') {
      const winMat = new THREE.MeshStandardMaterial({
        color: '#475569',
        emissive: '#fef08a',
        emissiveIntensity: 0,
        roughness: 0.3,
        metalness: 0.65,
      });
      this.skylineWindowMats.push(winMat);
      for (let i = 0; i < 20; i++) {
        const bx = -10 + i * 3.4;
        const bz = -18 - (i % 3) * 3.5;
        const bw = 2.0 + (i % 3) * 0.6;
        const bh = 6 + ((i * 7) % 14);
        const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw * 0.9), winMat);
        tower.position.set(bx, bh * 0.5, bz);
        tower.castShadow = true;
        this.airportGroup.add(tower);
        if (i === 9) {
          // Iconic spire landmark
          const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.32, 6.5, 6), winMat);
          spire.position.set(bx, bh + 3.2, bz);
          this.airportGroup.add(spire);
        }
      }
    }

    // Dubai Golden Dunes & Futuristic Burj Skyline
    if (biome === 'desert_skyline') {
      const duneMat = new THREE.MeshStandardMaterial({ color: '#d9b173', roughness: 0.96, flatShading: true });
      for (let i = 0; i < 10; i++) {
        const dune = new THREE.Mesh(new THREE.SphereGeometry(8 + (i % 3) * 3, 9, 6), duneMat);
        dune.scale.set(1.8, 0.25, 1.0);
        dune.position.set(-14 + i * 9, 0.2, -16 - (i % 2) * 6);
        this.airportGroup.add(dune);
      }
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#93c5fd',
        emissive: '#38bdf8',
        emissiveIntensity: 0,
        roughness: 0.14,
        metalness: 0.85,
      });
      this.skylineWindowMats.push(glassMat);
      for (let i = 0; i < 12; i++) {
        const bx = -2 + i * 4.2;
        const bz = -20 - (i % 2) * 3;
        const bh = i === 6 ? 28 : 7 + ((i * 5) % 11);
        const bldg = new THREE.Mesh(
          i === 6
            ? new THREE.ConeGeometry(1.8, bh, 6)
            : new THREE.BoxGeometry(2.1, bh, 2.0),
          glassMat
        );
        bldg.position.set(bx, bh * 0.5, bz);
        this.airportGroup.add(bldg);
      }
      // Tall spire tip
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.18, 6, 6), glassMat);
      tip.position.set(23.2, 30.5, -20);
      this.airportGroup.add(tip);
    }
  }

  private buildBiomeProps(biome: BiomeType, cfg: AirportConfig): void {
    const maxRwyZ = Math.max(cfg.landingRwy.endY, cfg.takeoffRwy.endY) + 2.8;

    if (biome === 'desert_skyline') {
      // Palm trees around oasis & perimeter
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#78563c', roughness: 0.9 });
      const leafMat = new THREE.MeshStandardMaterial({ color: '#3b8c4e', roughness: 0.78 });
      for (const t of ALPINE_TREES) {
        if (t.y > 16 && t.y < maxRwyZ) continue;
        const pg = new THREE.Group();
        pg.position.set(t.x, 0, t.y > 22 ? Math.max(t.y, maxRwyZ) : t.y);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 1.5, 6), trunkMat);
        trunk.position.y = 0.75;
        trunk.castShadow = true;
        pg.add(trunk);
        for (let b = 0; b < 5; b++) {
          const frond = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.95, 4), leafMat);
          frond.position.y = 1.55;
          frond.rotation.z = 1.05;
          frond.rotation.y = (b * Math.PI * 2) / 5;
          pg.add(frond);
        }
        this.airportGroup.add(pg);
      }
      return;
    }

    // Standard spruce trees (snow-dusted in St. Moritz!)
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
    const greens =
      biome === 'swiss_snow'
        ? ['#2d4e42', '#35594c', '#e8eff7']
        : ['#234d34', '#2d6140', '#38754b'];
    const greenMats = greens.map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true })
    );

    for (const t of ALPINE_TREES) {
      if (t.y > 16 && t.y < maxRwyZ) continue;
      const tg = new THREE.Group();
      tg.position.set(t.x, 0, t.y > 22 ? Math.max(t.y, maxRwyZ) : t.y);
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
      this.airportGroup.add(tg);
    }

    // Cozy Swiss Wooden Chalets in St. Moritz!
    if (biome === 'swiss_snow') {
      const woodMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.85 });
      const snowRoof = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 });
      for (const [cx, cz] of [
        [-2.5, 4.2],
        [-0.2, 6.4],
        [40.5, 5.2],
        [42.8, 7.6],
      ]) {
        const ch = new THREE.Group();
        ch.position.set(cx, 0, cz);
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 1.2), woodMat);
        body.position.y = 0.45;
        body.castShadow = true;
        ch.add(body);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.72, 4), snowRoof);
        roof.position.y = 1.24;
        roof.rotation.y = Math.PI / 4;
        roof.castShadow = true;
        ch.add(roof);
        this.airportGroup.add(ch);
      }
    }

    // Spinning 3D Dutch Windmills in Amsterdam!
    if (biome === 'dutch_polder') {
      const millMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7 });
      const sailMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.6 });
      for (const [mx, mz] of [
        [-2.5, 5.5],
        [42.5, 4.8],
        [4.5, -5.8],
      ]) {
        const mg = new THREE.Group();
        mg.position.set(mx, 0, mz);
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.65, 2.4, 8), millMat);
        tower.position.y = 1.2;
        tower.castShadow = true;
        mg.add(tower);
        const blades = new THREE.Group();
        blades.position.set(0, 2.05, 0.48);
        for (let b = 0; b < 4; b++) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.65, 0.04), sailMat);
          arm.rotation.z = (b * Math.PI) / 2;
          blades.add(arm);
        }
        mg.add(blades);
        this.windmillBlades.push(blades);
        this.airportGroup.add(mg);
      }
    }
  }

  private buildLandside(_cfg: AirportConfig): void {
    const asphalt = createAsphaltTexture(12, 1);
    const roadMat = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.9 });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(70, 1.35), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(20, 0.018, 3.55);
    road.receiveShadow = true;
    this.airportGroup.add(road);

    for (const [px, pw] of [
      [14.8, 7.2],
      [26.6, 6.2],
    ]) {
      const lot = new THREE.Mesh(new THREE.PlaneGeometry(pw, 1.7), roadMat);
      lot.rotation.x = -Math.PI / 2;
      lot.position.set(px, 0.019, 2.2);
      lot.receiveShadow = true;
      this.airportGroup.add(lot);
    }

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
      this.airportGroup.add(car);
    }
  }

  private addRunwayMesh(rwy: RunwayGeometry, yOffset = 0.026): void {
    const dx = rwy.endX - rwy.startX;
    const dz = rwy.endY - rwy.startY;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    const cx = (rwy.startX + rwy.endX) * 0.5;
    const cz = (rwy.startY + rwy.endY) * 0.5;

    // Paved shoulder
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(len + 1.0, rwy.halfWidth * 2 + 0.72),
      new THREE.MeshStandardMaterial({ color: '#58626d', roughness: 0.94 })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.rotation.z = -angle;
    sh.position.set(cx, yOffset - 0.008, cz);
    sh.receiveShadow = true;
    this.airportGroup.add(sh);

    // Main runway surface
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(len, rwy.halfWidth * 2),
      new THREE.MeshStandardMaterial({ map: createRunwayTexture(rwy.labelA, rwy.labelB), roughness: 0.88 })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -angle;
    mesh.position.set(cx, yOffset, cz);
    mesh.receiveShadow = true;
    this.airportGroup.add(mesh);
  }

  private buildAirportPavement(cfg: AirportConfig): void {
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
      this.airportGroup.add(mesh);
    };

    const maxEntryX = Math.max(cfg.exitE2X, ...cfg.apronEntries);
    const alphaEndX = maxEntryX + 1.2;
    const apronEndX = Math.max(38.4, maxEntryX + 1.2);

    addFlat(3.8, 6.8, 38.6, 8.1, 0.02, taxiMat);
    addFlat(7.0, 8.1, apronEndX, 14.2, 0.022, concreteMat);
    addFlat(4.1, 12.1, 8.2, 13.9, 0.02, taxiMat);
    addFlat(4.1, 12.1, 6.3, cfg.runwayConfig === 'parallel' ? 19.2 : 18.6, 0.02, taxiMat);
    addFlat(4.1, 14.7, alphaEndX, 16.5, 0.02, taxiMat);

    // Paved apron entry connectors bridging Taxiway Alpha across the grass median to the Concrete Apron
    for (const entryX of cfg.apronEntries) {
      addFlat(entryX - 0.95, 13.8, entryX + 0.95, 15.8, 0.0205, taxiMat);
    }

    // Exits from landing runway to Taxiway Alpha
    const exitBottom = cfg.landingRwy.startY;
    addFlat(cfg.exitE1X - 0.95, 15.6, cfg.exitE1X + 0.95, exitBottom, 0.02, taxiMat);
    addFlat(cfg.exitE2X - 0.95, 15.6, cfg.exitE2X + 0.95, exitBottom, 0.02, taxiMat);

    // Render 1 or 2 runways depending on airport configuration
    this.addRunwayMesh(cfg.landingRwy, 0.026);
    if (cfg.runwayConfig !== 'single') {
      this.addRunwayMesh(cfg.takeoffRwy, 0.029);
    }

    // Yellow taxiway centerlines
    const yellowMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const addLine = (x1: number, z1: number, x2: number, z2: number, w = 0.09) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), yellowMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -Math.atan2(dz, dx);
      m.position.set((x1 + x2) * 0.5, 0.034, (z1 + z2) * 0.5);
      this.airportGroup.add(m);
    };

    addLine(5.2, cfg.taxiAlphaY, maxEntryX, cfg.taxiAlphaY);
    addLine(cfg.holdShortX, cfg.apronDepY, maxEntryX, cfg.apronDepY);
    addLine(cfg.holdShortX, cfg.apronDepY, cfg.holdShortX, cfg.takeoffRwy.startY);
    addLine(cfg.exitE1X, cfg.taxiAlphaY, cfg.exitE1X, cfg.landingRwy.startY);
    addLine(cfg.exitE2X, cfg.taxiAlphaY, cfg.exitE2X, cfg.landingRwy.startY);
    for (const entryX of cfg.apronEntries) {
      addLine(entryX, cfg.apronDepY, entryX, cfg.taxiAlphaY);
    }

    // Hold-short double bar & red sign
    addLine(4.3, cfg.holdShortY + 0.25, 6.1, cfg.holdShortY + 0.25, 0.14);
    addLine(4.3, cfg.holdShortY, 6.1, cfg.holdShortY, 0.08);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.34, 0.18),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
    );
    sign.position.set(6.75, 0.22, cfg.holdShortY + 0.12);
    sign.castShadow = true;
    this.airportGroup.add(sign);
  }

  private buildStands(cfg: AirportConfig, stands: StandState[]): void {
    for (const s of stands) {
      const hw = s.maxSize === 'XL' ? 2.1 : s.maxSize === 'L' ? 1.9 : s.maxSize === 'M' ? 1.65 : 1.38;
      const hh = s.maxSize === 'XL' ? 2.0 : s.maxSize === 'L' ? 1.85 : 1.65;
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
      this.airportGroup.add(pad);

      const pts = [
        new THREE.Vector3(s.wx - hw, 0.036, s.wy - hh * 0.72),
        new THREE.Vector3(s.wx + hw, 0.036, s.wy - hh * 0.72),
        new THREE.Vector3(s.wx + hw, 0.036, s.wy + hh),
        new THREE.Vector3(s.wx - hw, 0.036, s.wy + hh),
        new THREE.Vector3(s.wx - hw, 0.036, s.wy - hh * 0.72),
      ];
      const borderMat = new THREE.LineBasicMaterial({ color: '#dc2626' });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), borderMat);
      this.airportGroup.add(line);

      const lead = new THREE.Mesh(
        new THREE.PlaneGeometry(0.08, Math.abs(cfg.apronDepY - (s.wy - 0.55))),
        new THREE.MeshBasicMaterial({ color: '#facc15' })
      );
      lead.rotation.x = -Math.PI / 2;
      lead.position.set(s.wx, 0.034, (cfg.apronDepY + s.wy - 0.55) * 0.5);
      this.airportGroup.add(lead);

      const tStop = new THREE.Mesh(
        new THREE.PlaneGeometry(0.85, 0.1),
        new THREE.MeshBasicMaterial({ color: '#facc15' })
      );
      tStop.rotation.x = -Math.PI / 2;
      tStop.position.set(s.wx, 0.035, s.wy - 0.55);
      this.airportGroup.add(tStop);

      // Buyable 3D Air Bridge on EVERY stand!
      const jetbridgeGroup = new THREE.Group();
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

      jetbridgeGroup.visible = s.unlocked && s.airBridgeInstalled;
      this.airportGroup.add(jetbridgeGroup);

      const supDot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.08, 16),
        new THREE.MeshBasicMaterial({ color: '#0ea5e9' })
      );
      supDot.position.set(s.wx - hw + 0.42, 0.05, s.wy - hh * 0.48);
      supDot.visible = false;
      this.airportGroup.add(supDot);

      this.standVisuals.set(s.id, { id: s.id, padMat, borderMat, jetbridgeGroup, supDot });
    }
  }

  private buildTerminal(cfg: AirportConfig): void {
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

    const upperColor =
      cfg.biome === 'desert_skyline'
        ? '#e2e8f0'
        : cfg.biome === 'dutch_polder'
          ? '#0284c7'
          : '#b45309';
    const timberMat = new THREE.MeshStandardMaterial({ color: upperColor, roughness: 0.6 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#e8edf2', roughness: 0.58 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.5 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.24, 2.45), concreteMat);
    plinth.position.set(21.4, 0.12, 5.6);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(23.6, 1.05, 2.2), glassMat);
    lower.position.set(21.4, 0.76, 5.6);
    lower.castShadow = true;
    lower.receiveShadow = true;
    g.add(lower);

    for (let x = 10.2; x <= 32.8; x += 1.65) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.08, 2.26), darkMetal);
      m.position.set(x, 0.76, 5.6);
      g.add(m);
    }

    const upper = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.76, 1.95), timberMat);
    upper.position.set(21.4, 1.66, 5.5);
    upper.castShadow = true;
    g.add(upper);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(24.8, 0.22, 2.85), roofMat);
    roof.position.set(21.4, 2.15, 5.6);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    for (const sx of [14.2, 21.4, 28.6]) {
      const sky = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 1.15), glassMat);
      sky.position.set(sx, 2.34, 5.55);
      g.add(sky);
    }

    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(5.0, 0.76, 0.14),
      new THREE.MeshStandardMaterial({
        map: createTerminalSignTexture(`${cfg.shortName.toUpperCase()} · ${cfg.id}`),
        roughness: 0.35,
      })
    );
    signBoard.position.set(21.4, 2.52, 6.95);
    signBoard.castShadow = true;
    g.add(signBoard);

    this.airportGroup.add(g);
  }

  private buildFacilityStructures(_cfg: AirportConfig): void {
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.75 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#fde047',
      emissiveIntensity: 0,
      roughness: 0.15,
      metalness: 0.65,
    });
    this.glassMats.push(glassMat);

    // 1. Baggage Claim Annex Hall (shows Lv 2+)
    const bagGroup = new THREE.Group();
    const bagHall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 1.8), concreteMat);
    bagHall.position.set(8.6, 0.46, 5.6);
    bagHall.castShadow = true;
    bagGroup.add(bagHall);
    const bagRoof = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.14, 2.0),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.5 })
    );
    bagRoof.position.set(8.6, 0.98, 5.6);
    bagGroup.add(bagRoof);
    bagGroup.visible = false;
    this.airportGroup.add(bagGroup);
    this.facilityGroups.baggageHall = bagGroup;

    // 2. Duty Free Glowing Pavilion (sleek dark-framed glass atrium on roof)
    const dfGroup = new THREE.Group();
    const dfBox = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.44, 1.05),
      new THREE.MeshStandardMaterial({ color: '#7c3aed', emissive: '#c084fc', emissiveIntensity: 0.22, roughness: 0.25, metalness: 0.45 })
    );
    dfBox.position.set(17.2, 2.48, 5.55);
    dfBox.castShadow = true;
    dfGroup.add(dfBox);
    const dfCap = new THREE.Mesh(
      new THREE.BoxGeometry(2.96, 0.1, 1.2),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45 })
    );
    dfCap.position.set(17.2, 2.74, 5.55);
    dfGroup.add(dfCap);
    dfGroup.visible = false;
    this.airportGroup.add(dfGroup);
    this.facilityGroups.dutyFree = dfGroup;

    // 3. Cafes & Dining Awning Pavilion
    const cafeGroup = new THREE.Group();
    const cafeBox = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.62, 0.95),
      new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 })
    );
    cafeBox.position.set(25.9, 2.56, 5.5);
    cafeBox.castShadow = true;
    cafeGroup.add(cafeBox);
    cafeGroup.visible = false;
    this.airportGroup.add(cafeGroup);
    this.facilityGroups.cafes = cafeGroup;

    // 4. Rooftop Glass Business Sky-Lounge
    const loungeGroup = new THREE.Group();
    const loungeDeck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.18, 2.2), concreteMat);
    loungeDeck.position.set(21.4, 2.38, 5.45);
    loungeGroup.add(loungeDeck);
    const loungeGlass = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.85, 1.8), glassMat);
    loungeGlass.position.set(21.4, 2.86, 5.45);
    loungeGlass.castShadow = true;
    loungeGroup.add(loungeGlass);
    const loungeCap = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 0.14, 2.1),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 })
    );
    loungeCap.position.set(21.4, 3.35, 5.45);
    loungeCap.castShadow = true;
    loungeGroup.add(loungeCap);
    loungeGroup.visible = false;
    this.airportGroup.add(loungeGroup);
    this.facilityGroups.lounges = loungeGroup;

    // 5. Yellow Airport Taxis lined up along landside curb
    const taxiGroup = new THREE.Group();
    const taxiMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 });
    for (let i = 0; i < 6; i++) {
      const tx = 18.2 + i * 0.95;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.34), taxiMat);
      t.position.set(tx, 0.14, 4.0);
      t.castShadow = true;
      taxiGroup.add(t);
    }
    taxiGroup.visible = false;
    this.airportGroup.add(taxiGroup);
    this.facilityGroups.taxis = taxiGroup;

    // 6. Public Transport Airport Express Station + 3D Silver/Blue Train
    const ptGroup = new THREE.Group();
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 0.16, 1.6),
      new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.35 })
    );
    canopy.position.set(21.4, 1.2, 2.85);
    canopy.castShadow = true;
    ptGroup.add(canopy);
    const train = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.56, 0.64),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.28, metalness: 0.4 })
    );
    train.position.set(21.4, 0.32, 2.85);
    train.castShadow = true;
    ptGroup.add(train);
    const trainStripe = new THREE.Mesh(
      new THREE.BoxGeometry(6.85, 0.14, 0.66),
      new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.35 })
    );
    trainStripe.position.set(21.4, 0.36, 2.85);
    ptGroup.add(trainStripe);
    ptGroup.visible = false;
    this.airportGroup.add(ptGroup);
    this.facilityGroups.publicTransport = ptGroup;

    // 7. Multi-Story Parking Garage (grows taller per level!)
    this.facilityGroups.parkingLevels = [];
    for (let lv = 0; lv < 5; lv++) {
      const floor = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.48, 2.2), concreteMat);
      slab.position.set(14.5, 0.26 + lv * 0.56, 1.9);
      slab.castShadow = true;
      slab.receiveShadow = true;
      floor.add(slab);
      floor.visible = false;
      this.airportGroup.add(floor);
      this.facilityGroups.parkingLevels.push(floor);
    }
  }

  private buildControlTower(): void {
    const g = new THREE.Group();
    g.position.set(6.8, 0, 4.4);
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
    g.add(collar);

    const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.92, 0.85, 8), cabGlass);
    cab.position.y = 3.76;
    cab.castShadow = true;
    g.add(cab);

    const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.12, 0.18, 8), concrete);
    roof.position.y = 4.26;
    g.add(roof);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.7, 6), slate);
    mast.position.y = 4.65;
    g.add(mast);

    const radarGroup = new THREE.Group();
    radarGroup.position.y = 4.98;
    radarGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.12), new THREE.MeshStandardMaterial({ color: '#f8fafc' })));
    g.add(radarGroup);
    this.radarBar = radarGroup;

    this.towerBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#ef4444' })
    );
    this.towerBeacon.position.y = 5.22;
    g.add(this.towerBeacon);

    this.airportGroup.add(g);
  }

  private buildHangarDepot(): void {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 1.05, 1.4),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.65 })
    );
    wall.position.set(5.45, 0.525, 6.08);
    wall.castShadow = true;
    g.add(wall);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(3.15, 0.16, 1.65),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5 })
    );
    roof.position.set(5.45, 1.12, 6.08);
    roof.castShadow = true;
    g.add(roof);
    const bayMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.8 });
    for (const bx of [4.55, 5.45, 6.35]) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.64, 0.08), bayMat);
      bay.position.set(bx, 0.32, 6.77);
      g.add(bay);
    }
    this.airportGroup.add(g);
  }

  private buildFuelFarm(): void {
    const g = new THREE.Group();
    const bund = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.12, 1.95),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 })
    );
    bund.position.set(36.0, 0.06, 6.05);
    bund.receiveShadow = true;
    g.add(bund);
    for (const tx of [35.25, 36.75]) {
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.58, 0.58, 1.25, 18),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
      );
      tank.position.set(tx, 0.72, 6.05);
      tank.castShadow = true;
      g.add(tank);
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.59, 0.59, 0.16, 18),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 })
      );
      band.position.set(tx, 0.92, 6.05);
      g.add(band);
    }
    this.airportGroup.add(g);
  }

  private buildWindsock(cfg: AirportConfig): void {
    const g = new THREE.Group();
    g.position.set(8.6, 0, cfg.landingRwy.startY + 2.8);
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
    this.airportGroup.add(g);
  }

  private buildClouds(): void {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      transparent: true,
      opacity: 0.84,
    });
    this.cloudMat = cloudMat;
    for (const [bx, by, bz, speed] of [
      [4, 16.5, -18, 0.65],
      [22, 18.5, -21, 0.45],
      [40, 17.0, -19, 0.55],
    ] as Array<[number, number, number, number]>) {
      const cg = new THREE.Group();
      cg.position.set(bx, by, bz);
      for (const [px, py, pz, r] of [
        [0, 0, 0, 1.5],
        [-1.4, -0.25, 0.2, 1.1],
        [1.5, -0.2, -0.1, 1.2],
      ]) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 7), cloudMat);
        s.scale.set(1.25, 0.62, 0.9);
        s.position.set(px, py, pz);
        cg.add(s);
      }
      this.airportGroup.add(cg);
      this.clouds.push({ mesh: cg, speed, baseX: bx });
    }
  }

  private buildAirportLights(cfg: AirportConfig): void {
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
    const bulbGeo = new THREE.SphereGeometry(0.065, 6, 6);
    const rwys = cfg.runwayConfig === 'single' ? [cfg.landingRwy] : [cfg.landingRwy, cfg.takeoffRwy];
    for (const r of rwys) {
      const dx = r.endX - r.startX;
      const dz = r.endY - r.startY;
      const len = Math.hypot(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      for (let d = 1; d < len - 1; d += 3.0) {
        for (const side of [-1, 1]) {
          const b = new THREE.Mesh(bulbGeo, edgeMat);
          b.position.set(
            r.startX + ux * d - uz * side * (r.halfWidth + 0.16),
            0.08,
            r.startY + uz * d + ux * side * (r.halfWidth + 0.16)
          );
          this.airportGroup.add(b);
        }
      }
    }

    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mat);
      b.position.set(cfg.landingRwy.startX - 1.2 - i * 1.45, 0.12, cfg.landingRwy.startY);
      this.airportGroup.add(b);
      this.approachLights.push(mat);
    }

    this.taxiLightsGroup = new THREE.Group();
    const blueMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0 });
    this.taxiLightMat = blueMat;
    for (let x = 6.5; x <= 33; x += 3.2) {
      for (const tz of [cfg.taxiAlphaY - 0.9, cfg.taxiAlphaY + 0.9]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), blueMat);
        b.position.set(x, 0.08, tz);
        this.taxiLightsGroup.add(b);
      }
    }
    this.airportGroup.add(this.taxiLightsGroup);
  }

  public render(engine: GameEngine, overlayCtx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
    if (this.builtAirportVersion !== engine.airportVersion) {
      this.rebuildAirport(engine);
    }

    const now = performance.now();
    const realDt = this.lastRenderMs > 0 ? clamp((now - this.lastRenderMs) / 1000, 0, 0.1) : 0.016;
    this.lastRenderMs = now;

    const targetTime = engine.getEffectiveTimeOfDay();
    if (this.displayTimeOfDay === null) {
      this.displayTimeOfDay = targetTime;
    } else {
      // Smoothly glide along the shortest circular path around [0, 1) even when paused
      let diff = targetTime - this.displayTimeOfDay;
      if (diff > 0.5) diff -= 1;
      if (diff < -0.5) diff += 1;
      const damp = 1 - Math.exp(-2.4 * realDt);
      this.displayTimeOfDay = (((this.displayTimeOfDay + diff * damp) % 1) + 1) % 1;
    }

    sampleAtmosphere(
      this.displayTimeOfDay,
      this.daySky,
      this.duskSky,
      this.nightSky,
      this.dayGroundColor,
      this.atmoOut
    );
    const { night, dusk } = this.atmoOut;

    this.skyColor.copy(this.atmoOut.skyColor);
    (this.scene.background as THREE.Color).copy(this.skyColor);
    this.fog.color.copy(this.skyColor);

    this.hemiLight.intensity = this.atmoOut.hemiInt;
    this.hemiLight.color.copy(this.atmoOut.hemiSky);
    this.hemiLight.groundColor.copy(this.atmoOut.hemiGround);
    this.sunLight.intensity = this.atmoOut.sunInt;
    this.sunLight.color.copy(this.atmoOut.sunColor);
    this.sunLight.position.copy(this.atmoOut.sunPos);

    const glow = Math.max(smoothstep(0.08, 0.85, night) * 1.15, smoothstep(0.15, 0.95, dusk) * 0.48);
    for (const gm of this.glassMats) gm.emissiveIntensity = glow;
    for (const sm of this.skylineWindowMats) {
      sm.emissiveIntensity = Math.max(smoothstep(0.12, 0.88, night) * 0.78, smoothstep(0.2, 0.95, dusk) * 0.3);
    }
    for (const pl of this.apronGlowLights) pl.intensity = glow * 2.2;

    if (this.taxiLightMat && this.taxiLightsGroup) {
      const taxiGlow = clamp((night * 1.35 + dusk * 0.65 - 0.12) / 0.55, 0, 1);
      this.taxiLightMat.opacity = taxiGlow;
      this.taxiLightsGroup.visible = taxiGlow > 0.01;
    }

    if (this.cloudMat) {
      this.cloudMat.opacity = clamp(0.84 * (1 - night * 0.88), 0.08, 0.84);
      this.cloudMat.color.copy(_cloudDay).lerp(_cloudDusk, dusk * 0.7).lerp(_cloudNight, night * 0.85);
    }

    if (this.radarBar) this.radarBar.rotation.y = engine.simTime * 2.2;
    if (this.towerBeacon) this.towerBeacon.visible = Math.sin(engine.simTime * 4.5) > 0.15;
    if (this.windsockGroup) {
      this.windsockGroup.rotation.y = Math.sin(engine.simTime * 2.4) * 0.18;
      this.windsockGroup.rotation.z = -0.06 + Math.sin(engine.simTime * 4.2) * 0.05;
    }
    if (this.waterTex) this.waterTex.offset.x = (engine.simTime * 0.05) % 1;
    for (const b of this.windmillBlades) b.rotation.z -= 0.025;

    for (const c of this.clouds) {
      c.mesh.position.x = -25 + ((c.baseX + 25 + engine.simTime * c.speed) % 90);
      c.mesh.visible = true;
    }

    const activeSeq = Math.floor(engine.simTime * 6) % 4;
    this.approachLights.forEach((m, i) => m.color.set(activeSeq === 3 - i ? '#ffffff' : '#0284c7'));

    // Sync visible 3D passenger facilities!
    if (this.facilityGroups.baggageHall) {
      this.facilityGroups.baggageHall.visible = (engine.facilities.baggage_claim ?? 1) >= 2;
    }
    if (this.facilityGroups.dutyFree) {
      this.facilityGroups.dutyFree.visible = (engine.facilities.duty_free ?? 0) >= 1;
    }
    if (this.facilityGroups.cafes) {
      this.facilityGroups.cafes.visible = (engine.facilities.cafes ?? 0) >= 1;
    }
    if (this.facilityGroups.lounges) {
      this.facilityGroups.lounges.visible = (engine.facilities.lounges ?? 0) >= 1;
    }
    if (this.facilityGroups.taxis) {
      this.facilityGroups.taxis.visible = (engine.facilities.taxis ?? 0) >= 1;
    }
    if (this.facilityGroups.publicTransport) {
      this.facilityGroups.publicTransport.visible = (engine.facilities.public_transport ?? 0) >= 1;
    }
    const parkLv = engine.facilities.parking ?? 0;
    this.facilityGroups.parkingLevels.forEach((fl, idx) => {
      fl.visible = idx < parkLv;
    });

    // Sync stands & air bridges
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
      const isSelectedStand = s.id === engine.selectedStandId;
      if (isSelectedStand) {
        sv.padMat.color.set('#38bdf8');
        sv.padMat.opacity = 0.28 + 0.1 * Math.sin(engine.simTime * 5);
        sv.borderMat.color.set('#7dd3fc');
      } else if (canAssign) {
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
      sv.jetbridgeGroup.visible = s.unlocked && s.airBridgeInstalled;
      sv.supDot.visible = s.unlocked && s.supervisorUnlocked && s.supervisorEnabled;
    }

    // Sync aircraft
    const aliveFlights = new Set<string>();
    for (const f of engine.flights) {
      aliveFlights.add(f.id);
      let rig = this.aircraftRigs.get(f.id);
      if (!rig) {
        rig = createAircraftModel(f);
        this.airportGroup.add(rig.group);
        this.aircraftRigs.set(f.id, rig);
      }
      updateAircraftModel(rig, f, engine.simTime, f.id === engine.selectedFlightId, night);
    }
    for (const [id, rig] of this.aircraftRigs.entries()) {
      if (!aliveFlights.has(id)) {
        this.airportGroup.remove(rig.group);
        this.aircraftRigs.delete(id);
      }
    }

    // Sync vehicles
    const aliveVehicles = new Set<string>();
    for (const v of engine.vehicles) {
      aliveVehicles.add(v.id);
      let rig = this.vehicleRigs.get(v.id);
      if (!rig) {
        rig = createVehicleModel(v);
        this.airportGroup.add(rig.group);
        this.vehicleRigs.set(v.id, rig);
      }
      updateVehicleModel(rig, v, engine.simTime, night);
    }
    for (const [id, rig] of this.vehicleRigs.entries()) {
      if (!aliveVehicles.has(id)) {
        this.airportGroup.remove(rig.group);
        this.vehicleRigs.delete(id);
      }
    }

    // Sync smoke puffs
    while (this.smokeMeshes.length < engine.particles.length) {
      const m = new THREE.Mesh(
        this.smokeGeo,
        new THREE.MeshBasicMaterial({ color: '#f1f5f9', transparent: true, opacity: 0.5 })
      );
      this.airportGroup.add(m);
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

    this.renderer.render(this.scene, this.camera);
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
        badgeText = f.delaySeconds > 0 ? `${f.flightNumber} +${Math.ceil(f.delaySeconds)}s` : `${f.flightNumber} · GATE`;
        badgeColor = f.delaySeconds > 45 ? '#ef4444' : '#fbbf24';
      } else if (f.state === 'HOLD_SHORT') {
        badgeText = f.delaySeconds > 0 ? `${f.flightNumber} +${Math.ceil(f.delaySeconds)}s` : `${f.flightNumber} · T/O`;
        badgeColor = f.delaySeconds > 45 ? '#ef4444' : f.delaySeconds > 0 ? '#fbbf24' : '#34d399';
      } else if (f.state === 'SERVICING') {
        const total = f.services.length || 1;
        const doneSum = f.services.reduce((acc, t) => acc + t.progress, 0);
        ringProgress = doneSum / total;
        badgeText =
          f.delaySeconds > 0
            ? `${f.flightNumber} +${Math.ceil(f.delaySeconds)}s`
            : `${f.flightNumber} ${Math.round(ringProgress * 100)}%`;
        badgeColor = f.delaySeconds > 45 ? '#ef4444' : f.delaySeconds > 0 || f.waitingAlert ? '#fbbf24' : '#38bdf8';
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
