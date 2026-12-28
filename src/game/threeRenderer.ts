import * as THREE from 'three';
import { ALPINE_TREES, getFuelFarmX } from './airports';
import { AIRLINE_MAP, canFitStand } from './data';
import { GameEngine } from './engine';
import {
  type AircraftRig,
  type VehicleRig,
  createAircraftModel,
  createVehicleModel,
  disposeObject3D,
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
import type { AirportConfig, BiomeType, FacilityType, RunwayGeometry, StandState } from './types';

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
    sunInt: 0.92,
    hemiInt: 0.74,
    sunColor: new THREE.Color('#ffba86'),
    sunPos: new THREE.Vector3(24, 18, 22),
    hemiSky: new THREE.Color('#fcd5b4'),
  },
  {
    t: 0.12,
    night: 0.0,
    dusk: 0.0,
    sunInt: 1.56,
    hemiInt: 1.0,
    sunColor: new THREE.Color('#fff7e6'),
    sunPos: new THREE.Vector3(22, 26, 26),
    hemiSky: new THREE.Color('#dbeafe'),
  },
  {
    t: 0.28,
    night: 0.0,
    dusk: 0.0,
    sunInt: 1.62,
    hemiInt: 1.06,
    sunColor: new THREE.Color('#fffaf0'),
    sunPos: new THREE.Vector3(14, 30, 28),
    hemiSky: new THREE.Color('#e0f2fe'),
  },
  {
    t: 0.44,
    night: 0.0,
    dusk: 0.18,
    sunInt: 1.52,
    hemiInt: 0.96,
    sunColor: new THREE.Color('#ffe5bd'),
    sunPos: new THREE.Vector3(-8, 24, 28),
    hemiSky: new THREE.Color('#fde6c8'),
  },
  {
    t: 0.58,
    night: 0.14,
    dusk: 1.0,
    sunInt: 1.24,
    hemiInt: 0.78,
    sunColor: new THREE.Color('#ffa45e'),
    sunPos: new THREE.Vector3(-22, 18, 22),
    hemiSky: new THREE.Color('#fdba74'),
  },
  {
    t: 0.69,
    night: 0.72,
    dusk: 0.45,
    sunInt: 0.55,
    hemiInt: 0.54,
    sunColor: new THREE.Color('#8fb4e8'),
    sunPos: new THREE.Vector3(-18, 18, 20),
    hemiSky: new THREE.Color('#64748b'),
  },
  {
    t: 0.82,
    night: 0.92,
    dusk: 0.0,
    sunInt: 0.36,
    hemiInt: 0.46,
    sunColor: new THREE.Color('#93c5fd'),
    sunPos: new THREE.Vector3(-10, 22, 18),
    hemiSky: new THREE.Color('#334155'),
  },
  {
    t: 0.92,
    night: 0.72,
    dusk: 0.35,
    sunInt: 0.48,
    hemiInt: 0.52,
    sunColor: new THREE.Color('#a5b4fc'),
    sunPos: new THREE.Vector3(20, 18, 18),
    hemiSky: new THREE.Color('#6366f1'),
  },
  {
    t: 1.0,
    night: 0.28,
    dusk: 0.72,
    sunInt: 0.92,
    hemiInt: 0.74,
    sunColor: new THREE.Color('#ffba86'),
    sunPos: new THREE.Vector3(24, 18, 22),
    hemiSky: new THREE.Color('#fcd5b4'),
  },
];

const _duskGround = new THREE.Color('#7c5c43');
const _nightGround = new THREE.Color('#182436');
const _cloudDay = new THREE.Color('#ffffff');
const _cloudDusk = new THREE.Color('#ffd4b2');
const _cloudNight = new THREE.Color('#2c3e55');
const _weatherCloudySky = new THREE.Color('#9fb0c4');
const _weatherRainSky = new THREE.Color('#5f7288');
const _weatherSnowSky = new THREE.Color('#cbd5e1');
const _weatherSandSky = new THREE.Color('#d4a66a');
const _precipSnowColor = new THREE.Color('#ffffff');
const _precipRainColor = new THREE.Color('#bae6fd');
const _precipSandColor = new THREE.Color('#f5c97a');
const _padSelColor = new THREE.Color('#38bdf8');
const _borderSelColor = new THREE.Color('#7dd3fc');
const _padAssignColor = new THREE.Color('#10b981');
const _borderAssignColor = new THREE.Color('#34d399');
const _borderLockedColor = new THREE.Color('#94a3b8');
const _borderUnlockedColor = new THREE.Color('#dc2626');
const _padLockedColor = new THREE.Color('#0f172a');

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
  private taxiLightsMesh: THREE.InstancedMesh | null = null;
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

  // Terminal interior cutaway & living public transport animations
  private interiorView = false;
  private terminalShellGroup: THREE.Group | null = null;
  private terminalVisuals: Array<{
    id: string;
    builtGroup: THREE.Group;
    lockedPadGroup: THREE.Group;
    shellGroup: THREE.Group;
  }> = [];
  private interTerminalLinks: Array<{
    fromId: string;
    toId: string;
    group: THREE.Group;
    shuttle: THREE.Group;
    x1: number;
    x2: number;
  }> = [];
  private interiorFacilities: {
    baggage2: THREE.Group | null;
    dutyFree: THREE.Group | null;
    toilets: THREE.Group | null;
    cafes: THREE.Group | null;
    lounges: THREE.Group | null;
  } = {
    baggage2: null,
    dutyFree: null,
    toilets: null,
    cafes: null,
    lounges: null,
  };
  private carouselBags: Array<{ mesh: THREE.Mesh; phase: number; cx: number; cz: number; rx: number; rz: number }> = [];
  private passengers: Array<{
    group: THREE.Group;
    waypoints: Array<[number, number]>;
    speed: number;
    phase: number;
    minPax: number;
    requiresFacility?: FacilityType;
    yBase: number;
  }> = [];
  private expressTrainGroup: THREE.Group | null = null;
  private expressTrainExtraCar: THREE.Group | null = null;
  private expressTrainWindowMats: THREE.MeshStandardMaterial[] = [];
  private shuttleBusGroup: THREE.Group | null = null;
  private movingTaxiGroup: THREE.Group | null = null;

  public setInteriorView(enabled: boolean): void {
    this.interiorView = enabled;
  }

  private standVisuals = new Map<string, StandVisual>();
  private aircraftRigs = new Map<string, AircraftRig>();
  private vehicleRigs = new Map<string, VehicleRig>();
  private smokeMeshes: THREE.Mesh[] = [];
  private smokeGeo = new THREE.SphereGeometry(1, 8, 8);
  private aliveFlights = new Set<string>();
  private aliveVehicles = new Set<string>();
  private overlayTmp = new THREE.Vector3();
  private textWidthCache = new Map<string, number>();

  // Weather atmosphere, precipitation, runway snow & snowplows
  private wCloudy = 0;
  private wRain = 0;
  private wSnow = 0;
  private wSand = 0;
  private precipPoints: THREE.Points | null = null;
  private precipPos: Float32Array | null = null;
  private precipSeeds: Float32Array | null = null;
  private precipMat: THREE.PointsMaterial | null = null;
  private runwaySnowOverlays: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    rwy: RunwayGeometry;
    len: number;
    angle: number;
    ux: number;
    uz: number;
  }> = [];
  private snowplowTrucks: Array<{
    group: THREE.Group;
    beacon: THREE.Mesh;
    rwy: RunwayGeometry;
    offsetSide: number;
    lag: number;
    angle: number;
    ux: number;
    uz: number;
    len: number;
  }> = [];

  // Shadow frustum & procedural PMREM sky reflections
  private envRT: THREE.WebGLRenderTarget | null = null;
  private shadowMapSize = 2048;
  private lastShadowExtent = 25;
  private tmpCamFwd = new THREE.Vector3();
  private tmpFocus = new THREE.Vector3(20, 0, 14);
  private tmpSunDir = new THREE.Vector3();
  private tmpLightRight = new THREE.Vector3();
  private tmpLightUp = new THREE.Vector3();
  private tmpWorldUp = new THREE.Vector3(0, 1, 0);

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

    // Procedural PMREM sky environment map for realistic aluminum/paint/glass reflections
    this.buildEnvironmentMap();

    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 240);

    this.hemiLight = new THREE.HemisphereLight('#d6ecff', '#6b8f5e', 1.06);
    this.scene.add(this.hemiLight);

    this.shadowMapSize =
      this.renderer.capabilities.maxTextureSize >= 4096 && window.innerWidth >= 820 ? 4096 : 2048;
    this.sunLight = new THREE.DirectionalLight('#fff8eb', 1.62);
    this.sunLight.position.set(14, 30, 28);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 105;
    const d = 24;
    this.lastShadowExtent = d;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00012;
    this.sunLight.shadow.normalBias = 0.026;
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

  private buildEnvironmentMap(): void {
    const W = 256;
    const H = 128;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    // Smooth daylight sky -> bright horizon -> warm tarmac bounce gradient
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0.0, '#4f86c6');
    g.addColorStop(0.32, '#9ec9ed');
    g.addColorStop(0.49, '#f1f5f9');
    g.addColorStop(0.54, '#c7c1b4');
    g.addColorStop(0.75, '#8e968f');
    g.addColorStop(1.0, '#5f6861');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle soft sun lobe for crisp fuselage/window specular highlights
    const sunGrad = ctx.createRadialGradient(W * 0.62, H * 0.24, 2, W * 0.62, H * 0.24, 34);
    sunGrad.addColorStop(0.0, 'rgba(255, 250, 232, 0.95)');
    sunGrad.addColorStop(0.4, 'rgba(255, 244, 214, 0.4)');
    sunGrad.addColorStop(1.0, 'rgba(255, 244, 214, 0.0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, W, H);

    const eqTex = new THREE.CanvasTexture(c);
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    eqTex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.envRT = pmrem.fromEquirectangular(eqTex);
    this.scene.environment = this.envRT.texture;
    eqTex.dispose();
    pmrem.dispose();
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
    // Dispose and clear previous airport meshes cleanly to prevent GPU memory leaks
    while (this.airportGroup.children.length > 0) {
      const child = this.airportGroup.children[0];
      disposeObject3D(child);
      this.airportGroup.remove(child);
    }
    this.standVisuals.clear();
    this.aircraftRigs.clear();
    this.vehicleRigs.clear();
    this.textWidthCache.clear();
    this.smokeMeshes = [];
    this.glassMats = [];
    this.skylineWindowMats = [];
    this.windmillBlades = [];
    this.approachLights = [];
    this.clouds = [];
    this.cloudMat = null;
    this.taxiLightsMesh = null;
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
    this.terminalShellGroup = null;
    this.terminalVisuals = [];
    this.interTerminalLinks = [];
    this.interiorFacilities = {
      baggage2: null,
      dutyFree: null,
      toilets: null,
      cafes: null,
      lounges: null,
    };
    this.carouselBags = [];
    this.passengers = [];
    this.expressTrainGroup = null;
    this.expressTrainExtraCar = null;
    this.expressTrainWindowMats = [];
    this.shuttleBusGroup = null;
    this.movingTaxiGroup = null;
    this.precipPoints = null;
    this.precipPos = null;
    this.precipSeeds = null;
    this.precipMat = null;
    this.runwaySnowOverlays = [];
    this.snowplowTrucks = [];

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

    this.buildBiomeEnvironment(cfg.biome, cfg);
    this.buildLandside(cfg);
    this.buildAirportPavement(cfg);
    this.buildStands(cfg, engine.stands);
    this.buildTerminal(cfg);
    this.buildFacilityStructures(cfg);
    this.buildControlTower(cfg);
    this.buildHangarDepot();
    this.buildFuelFarm(cfg);
    this.buildWindsock(cfg);
    this.buildBiomeProps(cfg.biome, cfg);
    this.buildClouds();
    this.buildAirportLights(cfg);
    this.buildWeatherSystem(cfg);
  }

  private buildBiomeEnvironment(biome: BiomeType, cfg: AirportConfig): void {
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

      // Innsbruck iconic Bergisel Ski Jump tower & curved ramp on the ridge
      if (cfg.id === 'INN') {
        const bj = new THREE.Group();
        bj.position.set(5.0, 0, -10.5);
        const concrete = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.55 });
        const glass = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#fbbf24', emissiveIntensity: 0, roughness: 0.16, metalness: 0.7 });
        this.skylineWindowMats.push(glass);
        const stem = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 1.1), concrete);
        stem.position.set(0, 3.1, 0);
        stem.rotation.z = -0.18;
        stem.castShadow = true;
        bj.add(stem);
        const head = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 1.6), glass);
        head.position.set(0.65, 6.3, 0);
        head.castShadow = true;
        bj.add(head);
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.35, 1.1), concrete);
        ramp.position.set(-2.6, 2.5, 0);
        ramp.rotation.z = 0.62;
        bj.add(ramp);
        this.airportGroup.add(bj);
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
          // One World Trade Center chamfered silver-blue glass tower + spire
          const owtc = new THREE.Mesh(
            new THREE.CylinderGeometry(1.1, 1.65, 22, 8),
            new THREE.MeshStandardMaterial({
              color: '#93c5fd',
              emissive: '#38bdf8',
              emissiveIntensity: 0,
              roughness: 0.14,
              metalness: 0.82,
            })
          );
          this.skylineWindowMats.push(owtc.material as THREE.MeshStandardMaterial);
          owtc.position.set(bx, 11, bz);
          this.airportGroup.add(owtc);
          const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.24, 7.5, 6), new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.7 }));
          spire.position.set(bx, 25.5, bz);
          this.airportGroup.add(spire);
        }
      }

      // Iconic gull-wing TWA Flight Center landmark behind JFK terminals (clear of road & Express Rail!)
      const twa = new THREE.Group();
      twa.position.set(19.0, 0, -3.2);
      const twaWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42 });
      const twaGlass = new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: '#fde047', emissiveIntensity: 0, roughness: 0.12, metalness: 0.7 });
      this.glassMats.push(twaGlass);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 1.4, 16), twaGlass);
      core.scale.set(1.4, 1, 0.75);
      core.position.y = 0.7;
      twa.add(core);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 10, 0, Math.PI, 0, Math.PI * 0.45), twaWhite);
        wing.scale.set(1.25, 0.65, 0.72);
        wing.position.set(side * 1.4, 1.05, 0);
        wing.rotation.z = side * 0.24;
        wing.castShadow = true;
        twa.add(wing);
      }
      this.airportGroup.add(twa);

      // Miniature Statue of Liberty silhouette on an island in Jamaica Bay
      const sol = new THREE.Group();
      sol.position.set(12.0, 0, 30.5);
      const island = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.0, 0.35, 10), new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.9 }));
      island.position.y = 0.12;
      sol.add(island);
      const ped = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.6, 0.95), new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 0.75 }));
      ped.position.y = 1.05;
      sol.add(ped);
      const copper = new THREE.MeshStandardMaterial({ color: '#4db69c', roughness: 0.55 });
      const robe = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.85, 8), copper);
      robe.position.y = 2.75;
      sol.add(robe);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), copper);
      head.position.y = 3.78;
      sol.add(head);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.9, 6), copper);
      arm.position.set(0.32, 3.88, 0);
      arm.rotation.z = -0.25;
      sol.add(arm);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: '#fde047' }));
      flame.position.set(0.44, 4.34, 0);
      sol.add(flame);
      this.airportGroup.add(sol);
    }

    // Dubai Golden Dunes, 6-Tier Burj Khalifa & Burj Al Arab Sail Landmark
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
        if (i === 6) continue;
        const bx = -2 + i * 4.2;
        const bz = -20 - (i % 2) * 3;
        const bh = 7 + ((i * 5) % 11);
        const bldg = new THREE.Mesh(new THREE.BoxGeometry(2.1, bh, 2.0), glassMat);
        bldg.position.set(bx, bh * 0.5, bz);
        this.airportGroup.add(bldg);
      }

      // 6-tier tapering silver-glass Burj Khalifa with illuminated needle spire
      const burj = new THREE.Group();
      burj.position.set(23.2, 0, -21.0);
      const tiers = [
        { r: 2.3, h: 6.5, y: 3.25 },
        { r: 1.85, h: 5.5, y: 9.0 },
        { r: 1.4, h: 5.0, y: 14.0 },
        { r: 1.0, h: 4.5, y: 18.6 },
        { r: 0.65, h: 4.0, y: 22.8 },
        { r: 0.36, h: 3.6, y: 26.5 },
      ];
      for (const tier of tiers) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(tier.r * 0.86, tier.r, tier.h, 6), glassMat);
        m.position.y = tier.y;
        burj.add(m);
      }
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.22, 6.2, 6),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.2 })
      );
      spire.position.y = 31.3;
      burj.add(spire);
      const bTip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
      bTip.position.y = 34.4;
      burj.add(bTip);
      this.airportGroup.add(burj);

      // Iconic Burj Al Arab curved white sail hotel on an offshore island in the Arabian Gulf
      const baa = new THREE.Group();
      baa.position.set(34.0, 0, 30.8);
      const island = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 0.28, 14), new THREE.MeshStandardMaterial({ color: '#e8d0a4', roughness: 0.9 }));
      island.position.y = 0.1;
      baa.add(island);
      const sail = new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 14, 12, 0, Math.PI, 0, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
      );
      sail.scale.set(0.38, 1.9, 0.9);
      sail.position.set(0, 0.35, 0);
      sail.rotation.y = Math.PI * 0.35;
      baa.add(sail);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.8, 8), new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7 }));
      mast.position.set(-0.35, 3.0, 0);
      baa.add(mast);
      const helipad = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 12), new THREE.MeshStandardMaterial({ color: '#38bdf8' }));
      helipad.position.set(0.55, 4.3, 0.45);
      baa.add(helipad);
      this.airportGroup.add(baa);
    }
  }

  private buildBiomeProps(biome: BiomeType, cfg: AirportConfig): void {
    const maxRwyZ = Math.max(cfg.landingRwy.endY, cfg.takeoffRwy.endY) + 2.8;
    const validTrees = ALPINE_TREES.filter(
      (t) =>
        !(t.y > 16 && t.y < maxRwyZ) &&
        !(t.y >= -0.9 && t.y <= 3.7 && t.x >= 2 && t.x <= 39)
    );
    const dummy = new THREE.Object3D();

    if (biome === 'desert_skyline') {
      // Batched InstancedMesh palm trees around oasis & perimeter (2 draw calls total!)
      if (validTrees.length > 0) {
        const trunkMat = new THREE.MeshStandardMaterial({ color: '#78563c', roughness: 0.9 });
        const leafMat = new THREE.MeshStandardMaterial({ color: '#3b8c4e', roughness: 0.78 });
        const trunks = new THREE.InstancedMesh(
          new THREE.CylinderGeometry(0.07, 0.11, 1.5, 6),
          trunkMat,
          validTrees.length
        );
        trunks.castShadow = true;
        const fronds = new THREE.InstancedMesh(
          new THREE.ConeGeometry(0.24, 0.95, 4),
          leafMat,
          validTrees.length * 5
        );
        let fi = 0;
        validTrees.forEach((t, ti) => {
          const tz = t.y > 22 ? Math.max(t.y, maxRwyZ) : t.y;
          dummy.position.set(t.x, 0.75, tz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          trunks.setMatrixAt(ti, dummy.matrix);
          for (let b = 0; b < 5; b++) {
            dummy.position.set(t.x, 1.55, tz);
            dummy.rotation.set(0, (b * Math.PI * 2) / 5, 1.05);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            fronds.setMatrixAt(fi++, dummy.matrix);
          }
        });
        trunks.instanceMatrix.needsUpdate = true;
        fronds.instanceMatrix.needsUpdate = true;
        this.airportGroup.add(trunks, fronds);
      }
      return;
    }

    // Batched InstancedMesh spruce trees (snow-dusted in St. Moritz!) — 4 draw calls total!
    if (validTrees.length > 0) {
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
      const greenHexes =
        biome === 'swiss_snow'
          ? ['#2d4e42', '#35594c', '#e8eff7']
          : ['#234d34', '#2d6140', '#38754b'];
      const shadeColors = greenHexes.map((c) => new THREE.Color(c));
      const coneMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.85,
        flatShading: true,
      });

      const trunks = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.08, 0.11, 0.55, 6),
        trunkMat,
        validTrees.length
      );
      trunks.castShadow = true;
      const tiers = [0, 1, 2].map((i) => {
        const im = new THREE.InstancedMesh(
          new THREE.ConeGeometry(0.62 - i * 0.14, 0.9 - i * 0.12, 7),
          coneMat,
          validTrees.length
        );
        im.castShadow = true;
        im.receiveShadow = true;
        return im;
      });

      validTrees.forEach((t, ti) => {
        const tz = t.y > 22 ? Math.max(t.y, maxRwyZ) : t.y;
        const s = t.scale;
        dummy.position.set(t.x, 0.275 * s, tz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        trunks.setMatrixAt(ti, dummy.matrix);

        const col = shadeColors[t.shade % shadeColors.length];
        for (let i = 0; i < 3; i++) {
          dummy.position.set(t.x, (0.72 + i * 0.44) * s, tz);
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          tiers[i].setMatrixAt(ti, dummy.matrix);
          tiers[i].setColorAt(ti, col);
        }
      });

      trunks.instanceMatrix.needsUpdate = true;
      this.airportGroup.add(trunks);
      for (const im of tiers) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        this.airportGroup.add(im);
      }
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

    // Dynamic snow overlay blanket above runway
    const snowMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      roughness: 0.95,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const snowMesh = new THREE.Mesh(new THREE.PlaneGeometry(len, rwy.halfWidth * 2 + 0.25), snowMat);
    snowMesh.rotation.x = -Math.PI / 2;
    snowMesh.rotation.z = -angle;
    snowMesh.position.set(cx, yOffset + 0.005, cz);
    snowMesh.visible = false;
    this.airportGroup.add(snowMesh);
    this.runwaySnowOverlays.push({
      mesh: snowMesh,
      mat: snowMat,
      rwy,
      len,
      angle,
      ux: dx / Math.max(0.001, len),
      uz: dz / Math.max(0.001, len),
    });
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
    const fuelX = getFuelFarmX(cfg);
    const alphaEndX = maxEntryX + 1.2;
    const apronEndX = Math.max(38.4, maxEntryX + 1.2, fuelX - 1.2);
    const roadEndX = Math.max(38.6, fuelX + 2.6);

    addFlat(3.8, 6.8, roadEndX, 8.1, 0.02, taxiMat);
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
    // Multi-terminal mega-hubs (ZRH, AMS, JFK, DXB)
    if (cfg.terminals.length > 1) {
      this.buildMultiTerminals(cfg);
      return;
    }

    const g = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.75 });
    const floorMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.62, metalness: 0.06 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#60b8e5',
      emissive: '#fbbf24',
      emissiveIntensity: 0,
      roughness: 0.14,
      metalness: 0.55,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const roofGlassMat = new THREE.MeshStandardMaterial({
      color: '#4fa8d5',
      emissive: '#fbbf24',
      emissiveIntensity: 0,
      roughness: 0.14,
      metalness: 0.65,
    });
    this.glassMats.push(glassMat, roofGlassMat);

    const upperColor =
      cfg.biome === 'desert_skyline'
        ? '#e2e8f0'
        : cfg.biome === 'dutch_polder'
          ? '#0284c7'
          : '#b45309';
    const timberMat = new THREE.MeshStandardMaterial({ color: upperColor, roughness: 0.6 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#e8edf2', roughness: 0.58 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.5 });

    // Foundation plinth & terrazzo concourse floor
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.24, 2.65), concreteMat);
    plinth.position.set(21.4, 0.12, 5.6);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(23.6, 0.04, 2.45), floorMat);
    floorSlab.position.set(21.4, 0.255, 5.6);
    floorSlab.receiveShadow = true;
    g.add(floorSlab);

    // Subtle concourse walkway stripe along center spine
    const walkway = new THREE.Mesh(
      new THREE.BoxGeometry(23.2, 0.015, 0.56),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55 })
    );
    walkway.position.set(21.4, 0.28, 5.72);
    walkway.receiveShadow = true;
    g.add(walkway);

    // Four thin translucent architectural glass curtain walls so interior glows cleanly inside
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(23.6, 1.05, 0.04), glassMat);
    frontGlass.position.set(21.4, 0.78, 6.82);
    g.add(frontGlass);
    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(23.6, 1.05, 0.04), glassMat);
    backGlass.position.set(21.4, 0.78, 4.38);
    g.add(backGlass);
    const westGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.05, 2.44), glassMat);
    westGlass.position.set(9.6, 0.78, 5.6);
    g.add(westGlass);
    const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.05, 2.44), glassMat);
    eastGlass.position.set(33.2, 0.78, 5.6);
    g.add(eastGlass);

    // Perimeter dark-metal glass mullions (lowered framing)
    for (let x = 9.6; x <= 33.2; x += 2.36) {
      const mf = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.08, 0.08), darkMetal);
      mf.position.set(x, 0.78, 6.82);
      g.add(mf);
      const mb = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.08, 0.08), darkMetal);
      mb.position.set(x, 0.78, 4.38);
      g.add(mb);
    }

    // Removable roof/fascia shell hidden when Inside View cutaway is active
    const shell = new THREE.Group();
    if (cfg.id === 'SMV') {
      // St. Moritz (Engadin) steep pitched snow-covered chalet gable roof!
      const timberUpper = new THREE.Mesh(
        new THREE.BoxGeometry(22.4, 0.58, 2.1),
        new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.72 })
      );
      timberUpper.position.set(21.4, 1.56, 5.55);
      timberUpper.castShadow = true;
      shell.add(timberUpper);

      const gableShape = new THREE.Shape();
      gableShape.moveTo(-2.1, 0);
      gableShape.lineTo(2.1, 0);
      gableShape.lineTo(0, 1.75);
      gableShape.closePath();
      const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 25.0, bevelEnabled: false });
      gableGeo.rotateY(Math.PI / 2);
      gableGeo.translate(8.9, 1.82, 5.6);
      const snowRoof = new THREE.Mesh(
        gableGeo,
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.62 })
      );
      snowRoof.castShadow = true;
      snowRoof.receiveShadow = true;
      shell.add(snowRoof);

      const eaveTrim = new THREE.Mesh(
        new THREE.BoxGeometry(25.1, 0.14, 4.3),
        new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.65 })
      );
      eaveTrim.position.set(21.4, 1.84, 5.6);
      shell.add(eaveTrim);
    } else {
      // Innsbruck: warm Alpine timber fascia + sleek metallic overhang + Austrian red trim
      const upper = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.76, 1.95), timberMat);
      upper.position.set(21.4, 1.66, 5.5);
      upper.castShadow = true;
      shell.add(upper);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(24.8, 0.22, 2.95), roofMat);
      roof.position.set(21.4, 2.15, 5.6);
      roof.castShadow = true;
      roof.receiveShadow = true;
      shell.add(roof);

      const redTrim = new THREE.Mesh(
        new THREE.BoxGeometry(24.86, 0.08, 0.1),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
      );
      redTrim.position.set(21.4, 2.08, 7.06);
      shell.add(redTrim);

      for (const sx of [14.2, 21.4, 28.6]) {
        const sky = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 1.15), roofGlassMat);
        sky.position.set(sx, 2.34, 5.55);
        shell.add(sky);
      }
    }

    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(5.0, 0.76, 0.14),
      new THREE.MeshStandardMaterial({
        map: createTerminalSignTexture(`${cfg.shortName.toUpperCase()} · ${cfg.id}`),
        roughness: 0.35,
      })
    );
    signBoard.position.set(21.4, cfg.id === 'SMV' ? 2.65 : 2.52, cfg.id === 'SMV' ? 7.25 : 7.0);
    signBoard.castShadow = true;
    shell.add(signBoard);

    g.add(shell);
    this.terminalShellGroup = shell;

    // Detailed 3D interior rooms & animated baggage carousels
    this.buildTerminalInterior(g);
    this.buildTerminalPassengers(g);

    this.terminalVisuals.push({
      id: cfg.terminals[0].id,
      builtGroup: g,
      lockedPadGroup: new THREE.Group(),
      shellGroup: shell,
    });
    this.airportGroup.add(g);
  }

  private buildMultiTerminals(cfg: AirportConfig): void {
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.75 });
    const floorMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.62, metalness: 0.06 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#e8edf2', roughness: 0.58 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.5 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.32, metalness: 0.65 });
    const beltMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72 });
    const deskMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const seatMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.55 });
    const screenMat = new THREE.MeshStandardMaterial({
      color: '#0284c7',
      emissive: '#38bdf8',
      emissiveIntensity: 0.65,
      roughness: 0.2,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#60b8e5',
      emissive: '#fbbf24',
      emissiveIntensity: 0,
      roughness: 0.14,
      metalness: 0.55,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const roofGlassMat = new THREE.MeshStandardMaterial({
      color: '#4fa8d5',
      emissive: '#fbbf24',
      emissiveIntensity: 0,
      roughness: 0.14,
      metalness: 0.65,
    });
    this.glassMats.push(glassMat, roofGlassMat);

    const bagColors = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#a855f7'];
    const paxColors = ['#38bdf8', '#f43f5e', '#f59e0b', '#10b981', '#a855f7', '#e2e8f0'];
    const paxBodyGeo = new THREE.CylinderGeometry(0.06, 0.075, 0.21, 7);
    const paxHeadGeo = new THREE.SphereGeometry(0.05, 7, 6);
    const paxHeadMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.7 });

    cfg.terminals.forEach((term, tIdx) => {
      const w = term.xEnd - term.xStart;
      const cx = (term.xStart + term.xEnd) * 0.5;
      const builtGroup = new THREE.Group();

      // Foundation plinth & terrazzo interior floor
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, 2.65), concreteMat);
      plinth.position.set(cx, 0.12, 5.6);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      builtGroup.add(plinth);

      const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.35, 0.04, 2.45), floorMat);
      floorSlab.position.set(cx, 0.255, 5.6);
      floorSlab.receiveShadow = true;
      builtGroup.add(floorSlab);

      // Four translucent glass curtain walls
      for (const zWall of [4.38, 6.82]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 1.05, 0.04), glassMat);
        wall.position.set(cx, 0.78, zWall);
        builtGroup.add(wall);
      }
      for (const xWall of [term.xStart + 0.15, term.xEnd - 0.15]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.05, 2.44), glassMat);
        wall.position.set(xWall, 0.78, 5.6);
        builtGroup.add(wall);
      }
      const mulStep = Math.max(2.1, (w - 0.3) / 5);
      for (let mx = term.xStart + 0.15; mx <= term.xEnd - 0.12; mx += mulStep) {
        for (const mz of [4.38, 6.82]) {
          const mul = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.08, 0.08), darkMetal);
          mul.position.set(mx, 0.78, mz);
          builtGroup.add(mul);
        }
      }

      // Removable shell styled authentically per real-world airport!
      const shellGroup = new THREE.Group();
      const upper = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.9, 0.72, 1.9),
        new THREE.MeshStandardMaterial({
          color: cfg.id === 'AMS' ? '#facc15' : term.accentColor,
          roughness: 0.5,
        })
      );
      upper.position.set(cx, 1.64, 5.5);
      upper.castShadow = true;
      shellGroup.add(upper);

      if (cfg.id === 'DXB' || cfg.id === 'AMS' || cfg.id === 'ZRH') {
        // Signature sweeping metallic airfoil / barrel-vault roof!
        const vault = new THREE.Mesh(
          new THREE.CylinderGeometry(1.55, 1.55, w + 0.4, 20, 1, false, 0, Math.PI),
          new THREE.MeshStandardMaterial({
            color: cfg.id === 'DXB' ? '#e2e8f0' : '#cbd5e1',
            roughness: cfg.id === 'DXB' ? 0.24 : 0.38,
            metalness: cfg.id === 'DXB' ? 0.65 : 0.45,
          })
        );
        vault.rotation.z = Math.PI / 2;
        vault.scale.set(cfg.id === 'DXB' ? 0.56 : 0.42, 1, 1);
        vault.position.set(cx, 1.98, 5.6);
        vault.castShadow = true;
        vault.receiveShadow = true;
        shellGroup.add(vault);

        // Signature edge trim strip (Dubai glowing cyan LED, Schiphol black/yellow, Zurich Swiss red)
        const trimColor = cfg.id === 'DXB' ? '#06b6d4' : cfg.id === 'AMS' ? '#0f172a' : '#dc2626';
        const trimMat =
          cfg.id === 'DXB'
            ? new THREE.MeshStandardMaterial({ color: trimColor, emissive: '#22d3ee', emissiveIntensity: 0.6 })
            : new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.4 });
        const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, 0.1, 0.12), trimMat);
        trim.position.set(cx, 1.98, 7.12);
        shellGroup.add(trim);
      } else {
        // JFK modern bold blue/steel concourse roof
        const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.22, 2.9), roofMat);
        roof.position.set(cx, 2.13, 5.6);
        roof.castShadow = true;
        roof.receiveShadow = true;
        shellGroup.add(roof);

        const skyCount = w >= 11 ? 2 : 1;
        for (let si = 0; si < skyCount; si++) {
          const sx = skyCount === 1 ? cx : cx + (si === 0 ? -w * 0.24 : w * 0.24);
          const sky = new THREE.Mesh(new THREE.BoxGeometry(Math.min(3.2, w * 0.34), 0.18, 1.1), roofGlassMat);
          sky.position.set(sx, 2.32, 5.55);
          shellGroup.add(sky);
        }
      }

      const signW = Math.min(4.4, w * 0.62);
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(signW, 0.68, 0.14),
        new THREE.MeshStandardMaterial({
          map: createTerminalSignTexture(term.signText),
          roughness: 0.35,
        })
      );
      signBoard.position.set(cx, cfg.id === 'DXB' ? 2.66 : 2.5, 7.04);
      signBoard.castShadow = true;
      shellGroup.add(signBoard);
      builtGroup.add(shellGroup);

      // Proportional interior concourse inside each terminal (visible in Inside View!)
      const interior = new THREE.Group();
      const bagCx = term.xStart + Math.min(1.65, w * 0.22);
      const outerBelt = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 0.78), beltMat);
      outerBelt.position.set(bagCx, 0.36, 5.05);
      interior.add(outerBelt);
      const innerBelt = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.19, 0.36), steelMat);
      innerBelt.position.set(bagCx, 0.37, 5.05);
      interior.add(innerBelt);
      for (let bi = 0; bi < 4; bi++) {
        const bag = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.11, 0.12),
          new THREE.MeshStandardMaterial({ color: bagColors[(bi + tIdx) % bagColors.length], roughness: 0.5 })
        );
        bag.position.set(bagCx, 0.48, 5.05);
        interior.add(bag);
        this.carouselBags.push({
          mesh: bag,
          phase: tIdx * 0.8 + (bi / 4) * Math.PI * 2,
          cx: bagCx,
          cz: 5.05,
          rx: 0.72,
          rz: 0.26,
        });
      }

      // Check-in counters & glowing FIDS boards
      const checkCount = Math.max(2, Math.min(4, Math.floor((w - 3.6) / 2.2)));
      for (let ci = 0; ci < checkCount; ci++) {
        const dx = cx - (checkCount - 1) * 0.36 + ci * 0.72;
        const counter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.34), deskMat);
        counter.position.set(dx, 0.41, 4.92);
        interior.add(counter);
        const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.04), screenMat);
        monitor.position.set(dx, 0.72, 4.72);
        interior.add(monitor);
      }

      // Departure gate benches facing apron glass
      const benchCount = Math.max(2, Math.floor(w / 2.6));
      for (let gi = 0; gi < benchCount; gi++) {
        const gx = term.xStart + 1.3 + gi * ((w - 2.6) / Math.max(1, benchCount - 1));
        const bench = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.28), seatMat);
        bench.position.set(gx, 0.37, 6.4);
        interior.add(bench);
      }

      // Signature shop/lounge island at east end of each terminal
      const shopIsland = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.32, 0.72),
        new THREE.MeshStandardMaterial({
          color: tIdx === 0 ? '#7c3aed' : tIdx === 1 ? '#ea580c' : '#b45309',
          emissive: tIdx === 0 ? '#a855f7' : tIdx === 1 ? '#fb923c' : '#d97706',
          emissiveIntensity: 0.28,
          roughness: 0.35,
        })
      );
      shopIsland.position.set(term.xEnd - 1.35, 0.44, 5.1);
      interior.add(shopIsland);

      // Animated mini passengers strolling inside this terminal
      for (let pi = 0; pi < 5; pi++) {
        const pg = new THREE.Group();
        const body = new THREE.Mesh(
          paxBodyGeo,
          new THREE.MeshStandardMaterial({ color: paxColors[(pi + tIdx * 2) % paxColors.length], roughness: 0.65 })
        );
        body.position.y = 0.11;
        pg.add(body);
        const head = new THREE.Mesh(paxHeadGeo, paxHeadMat);
        head.position.y = 0.26;
        pg.add(head);
        const px1 = term.xStart + 1.0;
        const px2 = term.xEnd - 1.0;
        const pz = 5.4 + (pi % 2) * 0.45;
        pg.position.set(cx, 0.28, pz);
        interior.add(pg);
        this.passengers.push({
          group: pg,
          waypoints: [
            [px1, pz],
            [px2, pz],
          ],
          speed: 0.48 + (pi % 3) * 0.14,
          phase: (pi / 5 + tIdx * 0.2) % 1,
          minPax: 0,
          yBase: 0.28,
        });
      }

      builtGroup.add(interior);
      this.airportGroup.add(builtGroup);

      // Locked Terminal Construction Expansion Pad (visible until player buys the terminal!)
      const lockedPadGroup = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.14, 2.6),
        new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.92 })
      );
      pad.position.set(cx, 0.07, 5.6);
      pad.receiveShadow = true;
      lockedPadGroup.add(pad);

      // Yellow/amber construction perimeter outline
      const cPts = [
        new THREE.Vector3(term.xStart + 0.08, 0.16, 4.35),
        new THREE.Vector3(term.xEnd - 0.08, 0.16, 4.35),
        new THREE.Vector3(term.xEnd - 0.08, 0.16, 6.85),
        new THREE.Vector3(term.xStart + 0.08, 0.16, 6.85),
        new THREE.Vector3(term.xStart + 0.08, 0.16, 4.35),
      ];
      lockedPadGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(cPts),
          new THREE.LineBasicMaterial({ color: '#facc15' })
        )
      );

      // Stacked steel girders & miniature yellow tower crane silhouette
      const girderMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.6 });
      for (let gi = 0; gi < 3; gi++) {
        const gMesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.22), girderMat);
        gMesh.position.set(cx - 1.2, 0.22 + gi * 0.14, 5.7);
        lockedPadGroup.add(gMesh);
      }
      const craneMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.4 });
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 0.18), craneMat);
      mast.position.set(cx + 1.4, 1.4, 5.3);
      mast.castShadow = true;
      lockedPadGroup.add(mast);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 0.16), craneMat);
      jib.position.set(cx + 0.6, 2.7, 5.3);
      jib.castShadow = true;
      lockedPadGroup.add(jib);

      this.airportGroup.add(lockedPadGroup);
      this.terminalVisuals.push({
        id: term.id,
        builtGroup,
        lockedPadGroup,
        shellGroup,
      });
    });

    // Inter-terminal Glass SkyMetro People-Mover Skybridges + Animated Shuttles!
    for (let i = 0; i < cfg.terminals.length - 1; i++) {
      const tA = cfg.terminals[i];
      const tB = cfg.terminals[i + 1];
      const linkGroup = new THREE.Group();
      const x1 = tA.xEnd - 0.1;
      const x2 = tB.xStart + 0.1;
      const span = Math.max(0.8, x2 - x1);
      const midX = (x1 + x2) * 0.5;

      const deck = new THREE.Mesh(new THREE.BoxGeometry(span + 0.5, 0.12, 0.85), concreteMat);
      deck.position.set(midX, 1.42, 5.55);
      deck.castShadow = true;
      linkGroup.add(deck);

      const bridgeGlass = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#bae6fd',
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.42,
        roughness: 0.15,
      });
      for (const gz of [5.14, 5.96]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(span + 0.4, 0.48, 0.04), bridgeGlass);
        wall.position.set(midX, 1.72, gz);
        linkGroup.add(wall);
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(span + 0.5, 0.07, 0.9), steelMat);
      roof.position.set(midX, 1.98, 5.55);
      linkGroup.add(roof);

      // Animated People-Mover SkyMetro Shuttle Pod
      const shuttle = new THREE.Group();
      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.34, 0.48),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25, metalness: 0.3 })
      );
      pod.position.y = 0.24;
      shuttle.add(pod);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.77, 0.1, 0.5),
        new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#38bdf8', emissiveIntensity: 0.35 })
      );
      stripe.position.y = 0.2;
      shuttle.add(stripe);
      shuttle.position.set(midX, 1.42, 5.55);
      linkGroup.add(shuttle);

      linkGroup.visible = false;
      this.airportGroup.add(linkGroup);
      this.interTerminalLinks.push({
        fromId: tA.id,
        toId: tB.id,
        group: linkGroup,
        shuttle,
        x1: x1 + 0.22,
        x2: x2 - 0.22,
      });
    }
  }

  private buildTerminalInterior(parent: THREE.Group): void {
    const interior = new THREE.Group();
    const beltMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.32, metalness: 0.65 });
    const deskMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.62 });
    const seatMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.55 });
    const bagColors = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#a855f7', '#f97316'];

    const addCarousel = (target: THREE.Group, cx: number, cz: number, rx: number, rz: number, bagCount: number, phaseOffset: number) => {
      const outer = new THREE.Mesh(new THREE.BoxGeometry(rx * 2 + 0.32, 0.16, rz * 2 + 0.32), beltMat);
      outer.position.set(cx, 0.36, cz);
      target.add(outer);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(rx * 1.45, 0.19, rz * 0.9), steelMat);
      inner.position.set(cx, 0.37, cz);
      target.add(inner);
      for (let i = 0; i < bagCount; i++) {
        const bag = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.12, 0.13),
          new THREE.MeshStandardMaterial({ color: bagColors[(i + Math.round(phaseOffset * 3)) % bagColors.length], roughness: 0.5 })
        );
        bag.position.set(cx, 0.48, cz);
        target.add(bag);
        this.carouselBags.push({
          mesh: bag,
          phase: phaseOffset + (i / bagCount) * Math.PI * 2,
          cx,
          cz,
          rx,
          rz,
        });
      }
    };

    // 1. Baggage Claim (west concourse: carousel 1 always on, carousel 2 at baggage_claim >= 2)
    addCarousel(interior, 11.4, 5.1, 1.05, 0.36, 5, 0);
    const bag2 = new THREE.Group();
    addCarousel(bag2, 11.4, 6.08, 1.05, 0.34, 5, 1.1);
    bag2.visible = false;
    interior.add(bag2);
    this.interiorFacilities.baggage2 = bag2;

    // 2. Check-In Desks, Glowing FIDS Screens & Security Scanners (x = 13.8..17.6)
    const screenMat = new THREE.MeshStandardMaterial({
      color: '#0284c7',
      emissive: '#38bdf8',
      emissiveIntensity: 0.65,
      roughness: 0.2,
    });
    for (let i = 0; i < 4; i++) {
      const dx = 14.05 + i * 0.68;
      const counter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.36), deskMat);
      counter.position.set(dx, 0.41, 4.92);
      interior.add(counter);
      const topStrip = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.04, 0.38), woodMat);
      topStrip.position.set(dx, 0.55, 4.92);
      interior.add(topStrip);
      const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.04), screenMat);
      monitor.position.set(dx, 0.72, 4.72);
      interior.add(monitor);
    }
    // 2 Security metal-detector arches + X-ray belts
    for (const sx of [16.95, 17.52]) {
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.92), beltMat);
      belt.position.set(sx, 0.39, 5.25);
      interior.add(belt);
      const archL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.12), steelMat);
      archL.position.set(sx - 0.16, 0.54, 5.45);
      interior.add(archL);
      const archR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.12), steelMat);
      archR.position.set(sx + 0.16, 0.54, 5.45);
      interior.add(archR);
      const archTop = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.12), steelMat);
      archTop.position.set(sx, 0.8, 5.45);
      interior.add(archTop);
    }

    // 3. Duty Free Plaza (visible at duty_free >= 1)
    const df = new THREE.Group();
    const dfMat = new THREE.MeshStandardMaterial({
      color: '#6d28d9',
      emissive: '#a855f7',
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#d97706',
      emissiveIntensity: 0.22,
      roughness: 0.28,
      metalness: 0.7,
    });
    const dfRug = new THREE.Mesh(
      new THREE.BoxGeometry(2.85, 0.02, 1.35),
      new THREE.MeshStandardMaterial({ color: '#4c1d95', roughness: 0.85 })
    );
    dfRug.position.set(19.45, 0.285, 5.15);
    df.add(dfRug);
    for (const sx of [18.35, 20.55]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.44, 1.05), dfMat);
      shelf.position.set(sx, 0.5, 5.05);
      df.add(shelf);
    }
    const backShelf = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.46, 0.24), dfMat);
    backShelf.position.set(19.45, 0.51, 4.6);
    df.add(backShelf);
    const perfumeIsland = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.32, 14), goldMat);
    perfumeIsland.position.set(19.45, 0.44, 5.22);
    df.add(perfumeIsland);
    df.visible = false;
    interior.add(df);
    this.interiorFacilities.dutyFree = df;

    // 4. Restrooms / Toilets (visible at toilets >= 1)
    const toilets = new THREE.Group();
    const tileMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.3 });
    for (let i = 0; i < 4; i++) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.62), tileMat);
      wall.position.set(21.35 + i * 0.38, 0.49, 4.78);
      toilets.add(wall);
    }
    const wcBack = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.44, 0.08), tileMat);
    wcBack.position.set(21.92, 0.5, 4.48);
    toilets.add(wcBack);
    const signBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.16, 0.06),
      new THREE.MeshStandardMaterial({ color: '#06b6d4', emissive: '#22d3ee', emissiveIntensity: 0.45 })
    );
    signBlue.position.set(21.7, 0.78, 4.5);
    toilets.add(signBlue);
    const signPink = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.16, 0.06),
      new THREE.MeshStandardMaterial({ color: '#ec4899', emissive: '#f472b6', emissiveIntensity: 0.45 })
    );
    signPink.position.set(22.18, 0.78, 4.5);
    toilets.add(signPink);
    toilets.visible = false;
    interior.add(toilets);
    this.interiorFacilities.toilets = toilets;

    // 5. Cafes & Dining Bistro Area (visible at cafes >= 1)
    const cafes = new THREE.Group();
    const espressoCounter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.36), woodMat);
    espressoCounter.position.set(24.7, 0.42, 4.72);
    cafes.add(espressoCounter);
    const cafeAwning = new THREE.Mesh(
      new THREE.BoxGeometry(2.7, 0.08, 0.44),
      new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.5 })
    );
    cafeAwning.position.set(24.7, 0.74, 4.74);
    cafes.add(cafeAwning);
    const tableTopMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.45 });
    for (const [tx, tz] of [
      [23.7, 5.45],
      [24.45, 5.45],
      [25.2, 5.45],
      [25.95, 5.45],
    ]) {
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 10), tableTopMat);
      tbl.position.set(tx, 0.45, tz);
      cafes.add(tbl);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.16, 6), steelMat);
      leg.position.set(tx, 0.36, tz);
      cafes.add(leg);
    }
    cafes.visible = false;
    interior.add(cafes);
    this.interiorFacilities.cafes = cafes;

    // 6. Departure Gate Seating (always visible along apron-facing glass!)
    for (const gx of [18.4, 20.6, 22.8, 25.0, 27.2, 28.5]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 0.3), seatMat);
      bench.position.set(gx, 0.37, 6.42);
      interior.add(bench);
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 0.06), seatMat);
      back.position.set(gx, 0.48, 6.29);
      interior.add(back);
    }

    // 7. Business Sky-Lounge (east end, visible at lounges >= 1)
    const lounge = new THREE.Group();
    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.02, 2.0),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.9 })
    );
    carpet.position.set(31.3, 0.285, 5.58);
    lounge.add(carpet);
    const sofaMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.55 });
    for (const [sx, sz] of [
      [30.55, 5.0],
      [32.1, 5.0],
      [30.55, 6.1],
      [32.1, 6.1],
    ]) {
      const sofa = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.36), sofaMat);
      sofa.position.set(sx, 0.39, sz);
      lounge.add(sofa);
      const cTbl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.26), steelMat);
      cTbl.position.set(sx, 0.34, sz + (sz < 5.5 ? 0.38 : -0.38));
      lounge.add(cTbl);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 1.4), goldMat);
    bar.position.set(32.85, 0.43, 5.55);
    lounge.add(bar);
    lounge.visible = false;
    interior.add(lounge);
    this.interiorFacilities.lounges = lounge;

    parent.add(interior);
  }

  private buildTerminalPassengers(parent: THREE.Group): void {
    const bodyGeo = new THREE.CylinderGeometry(0.065, 0.08, 0.22, 7);
    const headGeo = new THREE.SphereGeometry(0.055, 7, 6);
    const headMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.7 });
    const palette = ['#38bdf8', '#f43f5e', '#f59e0b', '#10b981', '#a855f7', '#e2e8f0', '#fb923c', '#06b6d4'];

    const defs: Array<{
      waypoints: Array<[number, number]>;
      speed: number;
      phase: number;
      minPax: number;
      requiresFacility?: FacilityType;
      yBase?: number;
    }> = [
      // Concourse check-in / gate strolls
      { waypoints: [[14.2, 5.6], [16.8, 5.6], [18.2, 5.9], [23.0, 5.9], [26.8, 5.9], [16.0, 5.6]], speed: 0.78, phase: 0.0, minPax: 0 },
      { waypoints: [[15.0, 5.2], [17.4, 5.3], [21.0, 5.8], [27.8, 5.9], [20.0, 5.7]], speed: 0.66, phase: 0.25, minPax: 0 },
      { waypoints: [[18.0, 6.0], [22.0, 6.0], [27.0, 6.0], [22.0, 5.6]], speed: 0.62, phase: 0.5, minPax: 0 },
      { waypoints: [[14.1, 5.5], [14.8, 5.5], [15.5, 5.5], [16.2, 5.6]], speed: 0.45, phase: 0.1, minPax: 0 },
      { waypoints: [[17.1, 5.9], [19.4, 5.9], [23.8, 5.9], [28.0, 5.9]], speed: 0.72, phase: 0.7, minPax: 20 },
      { waypoints: [[19.5, 5.7], [15.6, 5.7], [14.0, 5.2], [16.5, 5.7]], speed: 0.68, phase: 0.85, minPax: 20 },
      { waypoints: [[26.5, 6.0], [21.4, 5.7], [21.4, 4.7], [21.4, 5.7]], speed: 0.7, phase: 0.35, minPax: 25 },
      { waypoints: [[14.6, 5.7], [17.6, 5.7], [24.2, 5.9], [28.2, 6.0]], speed: 0.74, phase: 0.55, minPax: 30 },
      { waypoints: [[15.2, 5.5], [17.0, 5.5], [19.0, 5.9], [25.5, 5.9]], speed: 0.64, phase: 0.18, minPax: 40 },
      { waypoints: [[21.4, 4.6], [21.4, 5.8], [27.5, 5.9], [23.0, 5.8]], speed: 0.76, phase: 0.62, minPax: 45 },
      { waypoints: [[16.4, 5.8], [20.2, 5.8], [26.0, 5.8], [28.4, 5.8]], speed: 0.58, phase: 0.9, minPax: 55 },
      { waypoints: [[14.4, 5.4], [17.2, 5.4], [22.4, 5.9], [19.0, 5.9]], speed: 0.69, phase: 0.41, minPax: 65 },
      // Baggage claim loops
      { waypoints: [[10.2, 5.6], [12.7, 5.6], [12.7, 4.7], [10.2, 4.7]], speed: 0.52, phase: 0.0, minPax: 0 },
      { waypoints: [[12.6, 5.6], [10.2, 5.6], [10.2, 4.7], [12.6, 4.7]], speed: 0.48, phase: 0.48, minPax: 15 },
      { waypoints: [[10.4, 6.4], [12.5, 6.4], [12.5, 5.6], [10.4, 5.6]], speed: 0.5, phase: 0.22, minPax: 0, requiresFacility: 'baggage_claim' },
      { waypoints: [[12.4, 5.6], [10.3, 5.6], [13.2, 5.6], [12.8, 6.3]], speed: 0.55, phase: 0.68, minPax: 30 },
      // Duty Free browsers
      { waypoints: [[18.7, 5.45], [20.2, 5.45], [20.2, 4.95], [18.7, 4.95]], speed: 0.4, phase: 0.1, minPax: 0, requiresFacility: 'duty_free' },
      { waypoints: [[20.1, 5.55], [18.8, 5.55], [18.8, 4.9], [20.1, 4.9]], speed: 0.44, phase: 0.55, minPax: 0, requiresFacility: 'duty_free' },
      { waypoints: [[19.1, 5.7], [19.8, 5.7], [19.8, 5.05], [19.1, 5.05]], speed: 0.36, phase: 0.8, minPax: 35, requiresFacility: 'duty_free' },
      // Cafe guests
      { waypoints: [[23.6, 5.1], [25.8, 5.1], [25.8, 5.8], [23.6, 5.8]], speed: 0.42, phase: 0.15, minPax: 0, requiresFacility: 'cafes' },
      { waypoints: [[25.7, 5.2], [23.8, 5.2], [23.8, 5.75], [25.7, 5.75]], speed: 0.38, phase: 0.6, minPax: 0, requiresFacility: 'cafes' },
      { waypoints: [[24.5, 5.0], [25.1, 5.0], [24.8, 5.85]], speed: 0.35, phase: 0.35, minPax: 30, requiresFacility: 'cafes' },
      // Business Lounge VIP guests
      { waypoints: [[30.2, 5.5], [32.3, 5.5], [32.3, 5.9], [30.2, 5.9]], speed: 0.36, phase: 0.2, minPax: 0, requiresFacility: 'lounges' },
      { waypoints: [[32.2, 5.45], [30.4, 5.45], [30.4, 4.9], [32.2, 4.9]], speed: 0.34, phase: 0.72, minPax: 0, requiresFacility: 'lounges' },
      // Express Rail <-> Skybridge <-> Terminal commuters!
      { waypoints: [[21.4, 1.55], [21.4, 4.35]], speed: 0.82, phase: 0.05, minPax: 0, requiresFacility: 'public_transport', yBase: 1.4 },
      { waypoints: [[21.6, 4.35], [21.6, 1.55]], speed: 0.78, phase: 0.52, minPax: 0, requiresFacility: 'public_transport', yBase: 1.4 },
      { waypoints: [[21.2, 1.55], [21.2, 4.35]], speed: 0.88, phase: 0.31, minPax: 0, requiresFacility: 'public_transport', yBase: 1.4 },
      { waypoints: [[21.5, 4.35], [21.5, 1.55]], speed: 0.74, phase: 0.82, minPax: 0, requiresFacility: 'public_transport', yBase: 1.4 },
      { waypoints: [[19.5, 1.55], [27.5, 1.55]], speed: 0.65, phase: 0.14, minPax: 0, requiresFacility: 'public_transport', yBase: 0.22 },
      { waypoints: [[27.4, 1.45], [19.6, 1.45]], speed: 0.68, phase: 0.64, minPax: 0, requiresFacility: 'public_transport', yBase: 0.22 },
    ];

    defs.forEach((d, idx) => {
      const pg = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: palette[idx % palette.length], roughness: 0.65 });
      const body = new THREE.Mesh(bodyGeo, mat);
      body.position.y = 0.11;
      pg.add(body);
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 0.27;
      pg.add(head);
      pg.position.set(d.waypoints[0][0], d.yBase ?? 0.28, d.waypoints[0][1]);
      parent.add(pg);
      this.passengers.push({
        group: pg,
        waypoints: d.waypoints,
        speed: d.speed,
        phase: d.phase,
        minPax: d.minPax,
        requiresFacility: d.requiresFacility,
        yBase: d.yBase ?? 0.28,
      });
    });
  }

  private buildFacilityStructures(cfg: AirportConfig): void {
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

    // 2. Duty Free Glowing Pavilion (rooftop exterior cap — hidden in Inside View!)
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

    // 3. Cafes & Dining Awning Pavilion (rooftop exterior — hidden in Inside View!)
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

    // 4. Rooftop Glass Business Sky-Lounge (hidden in Inside View!)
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

    // 5. Yellow Airport Taxis: static rank + animated cruising pickup cab!
    const taxiGroup = new THREE.Group();
    const taxiMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 });
    const cabGlassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.18, metalness: 0.6 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 });
    const makeTaxi = () => {
      const cg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.32), taxiMat);
      body.position.y = 0.12;
      body.castShadow = true;
      cg.add(body);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 0.28), cabGlassMat);
      cabin.position.set(-0.02, 0.24, 0);
      cg.add(cabin);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.16), new THREE.MeshBasicMaterial({ color: '#fef08a' }));
      sign.position.set(0, 0.32, 0);
      cg.add(sign);
      return cg;
    };
    for (let i = 0; i < 5; i++) {
      const t = makeTaxi();
      t.position.set(16.0 + i * 0.88, 0, 4.02);
      taxiGroup.add(t);
    }
    const movingTaxi = makeTaxi();
    movingTaxi.position.set(22.8, 0, 3.92);
    taxiGroup.add(movingTaxi);
    this.movingTaxiGroup = movingTaxi;
    taxiGroup.visible = false;
    this.airportGroup.add(taxiGroup);
    this.facilityGroups.taxis = taxiGroup;

    // 6. Full Animated Public Transport: Express Rail + Station Canopy + Pedestrian Skybridge + Shuttle Bus!
    const ptGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.28, metalness: 0.82 });
    const sleeperMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85 });
    const ballastMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.95 });

    // Full-width Express Rail Track behind Parking Garage (z = 0.25)
    const ballast = new THREE.Mesh(new THREE.BoxGeometry(68, 0.08, 0.95), ballastMat);
    ballast.position.set(20, 0.04, 0.25);
    ballast.receiveShadow = true;
    ptGroup.add(ballast);

    const sleeperPositions: number[] = [];
    for (let sx = -13.5; sx <= 53.5; sx += 0.95) sleeperPositions.push(sx);
    const sleepers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.16, 0.05, 0.72),
      sleeperMat,
      sleeperPositions.length
    );
    const slDummy = new THREE.Object3D();
    sleeperPositions.forEach((sx, i) => {
      slDummy.position.set(sx, 0.09, 0.25);
      slDummy.updateMatrix();
      sleepers.setMatrixAt(i, slDummy.matrix);
    });
    sleepers.instanceMatrix.needsUpdate = true;
    ptGroup.add(sleepers);
    for (const rz of [0.02, 0.48]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(68, 0.06, 0.06), steelMat);
      rail.position.set(20, 0.13, rz);
      ptGroup.add(rail);
    }

    // Modern Express Rail Station Platform (x = 18.6..28.6, clear of Parking Garage at x <= 17.3!)
    const platform = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.22, 1.15), concreteMat);
    platform.position.set(23.6, 0.11, 1.45);
    platform.receiveShadow = true;
    platform.castShadow = true;
    ptGroup.add(platform);
    const safetyLine = new THREE.Mesh(
      new THREE.BoxGeometry(9.9, 0.02, 0.08),
      new THREE.MeshBasicMaterial({ color: '#facc15' })
    );
    safetyLine.position.set(23.6, 0.225, 0.96);
    ptGroup.add(safetyLine);

    // Translucent arched station canopy & steel columns
    const canopyGlass = new THREE.Mesh(
      new THREE.BoxGeometry(9.4, 0.12, 1.55),
      new THREE.MeshStandardMaterial({
        color: '#0ea5e9',
        emissive: '#38bdf8',
        emissiveIntensity: 0.18,
        roughness: 0.25,
        metalness: 0.4,
        transparent: true,
        opacity: 0.84,
      })
    );
    canopyGlass.position.set(23.6, 1.38, 1.32);
    canopyGlass.castShadow = true;
    ptGroup.add(canopyGlass);
    for (const px of [19.4, 21.8, 25.4, 27.8]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.16, 8), steelMat);
      col.position.set(px, 0.78, 1.45);
      col.castShadow = true;
      ptGroup.add(col);
    }
    const stationSign = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.22, 0.1),
      new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: '#38bdf8', emissiveIntensity: 0.35 })
    );
    stationSign.position.set(23.6, 1.54, 2.08);
    ptGroup.add(stationSign);

    // Glass Pedestrian Skybridge connecting Station Platform (z=1.95) across road to Terminal (z=4.38)
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 2.6), concreteMat);
    bridgeDeck.position.set(21.4, 1.32, 3.16);
    bridgeDeck.castShadow = true;
    ptGroup.add(bridgeDeck);
    const bridgeSideMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#bae6fd',
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.42,
      roughness: 0.15,
    });
    for (const bx of [20.86, 21.94]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 2.55), bridgeSideMat);
      side.position.set(bx, 1.66, 3.16);
      ptGroup.add(side);
    }
    const bridgeRoof = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 2.65), steelMat);
    bridgeRoof.position.set(21.4, 1.96, 3.16);
    ptGroup.add(bridgeRoof);

    // Animated Multi-Car High-Speed Airport Express Train (regional livery per airport!)
    const trainLivery =
      cfg.id === 'INN'
        ? { body: '#e2e8f0', stripe: '#dc2626' }
        : cfg.id === 'SMV' || cfg.id === 'ZRH'
          ? { body: '#f8fafc', stripe: '#cc1417' }
          : cfg.id === 'AMS'
            ? { body: '#facc15', stripe: '#003082' }
            : cfg.id === 'JFK'
              ? { body: '#e2e8f0', stripe: '#0284c7' }
              : { body: '#f1f5f9', stripe: '#06b6d4' };
    const trainBodyMat = new THREE.MeshStandardMaterial({ color: trainLivery.body, roughness: 0.25, metalness: 0.35 });
    const trainStripeMat = new THREE.MeshStandardMaterial({ color: trainLivery.stripe, roughness: 0.3 });
    const trainWinMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#fde68a',
      emissiveIntensity: 0.1,
      roughness: 0.15,
      metalness: 0.7,
    });
    this.expressTrainWindowMats.push(trainWinMat);

    const makeCar = (isFront: boolean, isRear: boolean) => {
      const car = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.52, 0.56), trainBodyMat);
      shell.position.y = 0.26;
      shell.castShadow = true;
      car.add(shell);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.17, 0.11, 0.58), trainStripeMat);
      stripe.position.y = 0.16;
      car.add(stripe);
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.18, 0.58), trainWinMat);
      win.position.y = 0.34;
      car.add(win);
      if (isFront || isRear) {
        const dir = isFront ? 1 : -1;
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.62, 6), trainStripeMat);
        nose.rotation.z = dir * -Math.PI / 2;
        nose.scale.set(0.88, 1.0, 0.92);
        nose.position.set(dir * 1.32, 0.22, 0);
        car.add(nose);
        const hl = new THREE.Mesh(
          new THREE.SphereGeometry(0.05, 6, 6),
          new THREE.MeshBasicMaterial({ color: isFront ? '#fef9c3' : '#ef4444' })
        );
        hl.position.set(dir * 1.56, 0.22, 0);
        car.add(hl);
      }
      return car;
    };

    const trainGroup = new THREE.Group();
    trainGroup.position.set(23.6, 0.15, 0.25);
    const carLead = makeCar(true, false);
    carLead.position.x = 2.3;
    const carMid = makeCar(false, false);
    carMid.position.x = 0;
    const carRear = makeCar(false, true);
    carRear.position.x = -2.3;
    const carExtra = makeCar(false, false);
    carExtra.position.x = -4.6;
    carExtra.visible = false;
    trainGroup.add(carLead, carMid, carRear, carExtra);
    ptGroup.add(trainGroup);
    this.expressTrainGroup = trainGroup;
    this.expressTrainExtraCar = carExtra;

    // Curbside Bus Stop Shelter (x = 26.8, z = 4.18) + Animated Express Shuttle Bus
    const shelter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.56, 0.36), bridgeSideMat);
    shelter.position.set(26.8, 0.36, 4.18);
    ptGroup.add(shelter);
    const shRoof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 0.48), new THREE.MeshStandardMaterial({ color: '#0284c7' }));
    shRoof.position.set(26.8, 0.66, 4.18);
    ptGroup.add(shRoof);

    const bus = new THREE.Group();
    const busBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.42, 0.46),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.32 })
    );
    busBody.position.y = 0.28;
    busBody.castShadow = true;
    bus.add(busBody);
    const busStripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.13, 0.48),
      new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.35 })
    );
    busStripe.position.y = 0.18;
    bus.add(busStripe);
    const busWin = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.16, 0.48), trainWinMat);
    busWin.position.y = 0.36;
    bus.add(busWin);
    for (const [wx, wz] of [
      [-0.4, 0.22],
      [0.4, 0.22],
      [-0.4, -0.22],
      [0.4, -0.22],
    ]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 8), wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.08, wz);
      bus.add(w);
    }
    bus.position.set(26.8, 0, 3.38);
    ptGroup.add(bus);
    this.shuttleBusGroup = bus;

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

  private buildControlTower(cfg: AirportConfig): void {
    const g = new THREE.Group();
    g.position.set(6.8, 0, 4.4);
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.55 });
    const concrete = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7 });
    const slate = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.55 });
    const cabGlass = new THREE.MeshStandardMaterial({
      color: cfg.id === 'DXB' ? '#06b6d4' : '#38bdf8',
      emissive: '#fde047',
      emissiveIntensity: 0,
      roughness: 0.12,
      metalness: 0.72,
    });
    this.glassMats.push(cabGlass);

    let beaconY = 5.25;
    let radarY = 4.98;

    if (cfg.id === 'SMV') {
      // St. Moritz Engadin alpine timber & stone chalet tower with snowy pitched roof!
      const stone = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9 });
      const timber = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.78 });
      const podium = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 1.5), stone);
      podium.position.y = 0.325;
      podium.castShadow = true;
      g.add(podium);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.35, 0.95), timber);
      shaft.position.y = 1.8;
      shaft.castShadow = true;
      g.add(shaft);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.82, 1.65), cabGlass);
      cab.position.y = 3.38;
      cab.castShadow = true;
      g.add(cab);
      const snowCap = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.15, 4), whiteMat);
      snowCap.position.y = 4.35;
      snowCap.rotation.y = Math.PI / 4;
      snowCap.castShadow = true;
      g.add(snowCap);
      radarY = 5.05;
      beaconY = 5.32;
    } else if (cfg.id === 'ZRH') {
      // Zurich: tall slender white Swiss hexagonal tower with cantilevered dark cab & red/white radome
      const podium = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 1.6), slate);
      podium.position.y = 0.3;
      g.add(podium);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.56, 3.6, 6), whiteMat);
      shaft.position.y = 2.4;
      shaft.castShadow = true;
      g.add(shaft);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.52, 0.36, 6), slate);
      collar.position.y = 4.35;
      g.add(collar);
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.05, 0.92, 6), cabGlass);
      cab.position.y = 4.98;
      cab.castShadow = true;
      g.add(cab);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.22, 0.2, 6), new THREE.MeshStandardMaterial({ color: '#cc1417' }));
      roof.position.y = 5.54;
      g.add(roof);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), whiteMat);
      dome.position.y = 5.9;
      g.add(dome);
      radarY = 6.32;
      beaconY = 6.6;
    } else if (cfg.id === 'AMS') {
      // Amsterdam Schiphol: iconic tall dark charcoal steel tower with signature yellow/orange trim!
      const darkSteel = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.55 });
      const yellowTrim = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 });
      const podium = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.65, 1.7), darkSteel);
      podium.position.y = 0.325;
      g.add(podium);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.62, 4.1, 8), darkSteel);
      shaft.position.y = 2.65;
      shaft.castShadow = true;
      g.add(shaft);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 0.5, 0.38, 8), yellowTrim);
      collar.position.y = 4.82;
      g.add(collar);
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.15, 0.9, 8), cabGlass);
      cab.position.y = 5.46;
      cab.castShadow = true;
      g.add(cab);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.32, 0.22, 8), darkSteel);
      roof.position.y = 6.02;
      g.add(roof);
      const orangeBand = new THREE.Mesh(new THREE.CylinderGeometry(1.44, 1.44, 0.08, 8), new THREE.MeshStandardMaterial({ color: '#f97316' }));
      orangeBand.position.y = 6.14;
      g.add(orangeBand);
      radarY = 6.55;
      beaconY = 6.82;
    } else if (cfg.id === 'JFK') {
      // New York JFK: iconic tall white fluted octagonal tower with twin stacked decks & FAA spire
      const podium = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 1.8), concrete);
      podium.position.y = 0.35;
      g.add(podium);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.68, 4.3, 8), whiteMat);
      shaft.position.y = 2.8;
      shaft.castShadow = true;
      g.add(shaft);
      const subDeck = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.65, 0.42, 8), slate);
      subDeck.position.y = 5.05;
      g.add(subDeck);
      const cab1 = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.18, 0.56, 8), cabGlass);
      cab1.position.y = 5.54;
      cab1.castShadow = true;
      g.add(cab1);
      const midRing = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.28, 0.16, 8), whiteMat);
      midRing.position.y = 5.9;
      g.add(midRing);
      const cab2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.0, 0.62, 8), cabGlass);
      cab2.position.y = 6.28;
      cab2.castShadow = true;
      g.add(cab2);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.12, 0.18, 8), whiteMat);
      roof.position.y = 6.68;
      g.add(roof);
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 1.2, 6), slate);
      spire.position.y = 7.3;
      g.add(spire);
      radarY = 7.0;
      beaconY = 7.95;
    } else if (cfg.id === 'DXB') {
      // Dubai International: futuristic tall white sail-wing tower with flaring fins & cyan LED accents!
      const cyanGlow = new THREE.MeshStandardMaterial({ color: '#06b6d4', emissive: '#22d3ee', emissiveIntensity: 0.75 });
      const podium = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.75, 12), concrete);
      podium.position.y = 0.375;
      g.add(podium);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 4.9, 12), whiteMat);
      shaft.position.y = 3.1;
      shaft.castShadow = true;
      g.add(shaft);
      for (const side of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.2, 0.92), whiteMat);
        fin.position.set(side * 0.64, 3.3, 0);
        fin.rotation.z = side * -0.14;
        fin.castShadow = true;
        g.add(fin);
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 4.8, 0.08), cyanGlow);
        led.position.set(side * 0.74, 3.3, 0.44);
        led.rotation.z = side * -0.14;
        g.add(led);
      }
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 0.56, 0.44, 12), slate);
      collar.position.y = 5.6;
      g.add(collar);
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.24, 0.92, 12), cabGlass);
      cab.position.y = 6.26;
      cab.castShadow = true;
      g.add(cab);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.4, 0.22, 12), whiteMat);
      roof.position.y = 6.82;
      g.add(roof);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.05, 8, 20), cyanGlow);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 6.82;
      g.add(ring);
      radarY = 7.22;
      beaconY = 7.55;
    } else {
      // Innsbruck: modern Tyrolean concrete shaft with warm timber collar & Austrian red accent
      const podium = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.55, 1.45), slate);
      podium.position.y = 0.275;
      podium.castShadow = true;
      g.add(podium);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 2.6, 8), concrete);
      shaft.position.y = 1.8;
      shaft.castShadow = true;
      g.add(shaft);
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 0.55, 0.32, 8),
        new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.6 })
      );
      collar.position.y = 3.2;
      g.add(collar);
      const redBand = new THREE.Mesh(new THREE.CylinderGeometry(1.03, 1.03, 0.08, 8), new THREE.MeshStandardMaterial({ color: '#dc2626' }));
      redBand.position.y = 3.34;
      g.add(redBand);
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
      radarY = 4.98;
      beaconY = 5.22;
    }

    const radarGroup = new THREE.Group();
    radarGroup.position.y = radarY;
    radarGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.12), whiteMat));
    g.add(radarGroup);
    this.radarBar = radarGroup;

    this.towerBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#ef4444' })
    );
    this.towerBeacon.position.y = beaconY;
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

  private buildFuelFarm(cfg: AirportConfig): void {
    const fx = getFuelFarmX(cfg);
    const g = new THREE.Group();
    const bund = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.12, 1.95),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 })
    );
    bund.position.set(fx, 0.06, 6.05);
    bund.receiveShadow = true;
    g.add(bund);
    for (const tx of [fx - 0.75, fx + 0.75]) {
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
    const edgeCoords: Array<[number, number]> = [];
    for (const r of rwys) {
      const dx = r.endX - r.startX;
      const dz = r.endY - r.startY;
      const len = Math.hypot(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      for (let d = 1; d < len - 1; d += 3.0) {
        for (const side of [-1, 1]) {
          edgeCoords.push([
            r.startX + ux * d - uz * side * (r.halfWidth + 0.16),
            r.startY + uz * d + ux * side * (r.halfWidth + 0.16),
          ]);
        }
      }
    }
    const dummy = new THREE.Object3D();
    if (edgeCoords.length > 0) {
      const edgeBulbs = new THREE.InstancedMesh(bulbGeo, edgeMat, edgeCoords.length);
      edgeCoords.forEach(([ex, ez], i) => {
        dummy.position.set(ex, 0.08, ez);
        dummy.updateMatrix();
        edgeBulbs.setMatrixAt(i, dummy.matrix);
      });
      edgeBulbs.instanceMatrix.needsUpdate = true;
      this.airportGroup.add(edgeBulbs);
    }

    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mat);
      b.position.set(cfg.landingRwy.startX - 1.2 - i * 1.45, 0.12, cfg.landingRwy.startY);
      this.airportGroup.add(b);
      this.approachLights.push(mat);
    }

    const taxiCoords: Array<[number, number]> = [];
    for (let x = 6.5; x <= 33; x += 3.2) {
      for (const tz of [cfg.taxiAlphaY - 0.9, cfg.taxiAlphaY + 0.9]) {
        taxiCoords.push([x, tz]);
      }
    }
    const blueMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0 });
    this.taxiLightMat = blueMat;
    if (taxiCoords.length > 0) {
      const taxiBulbs = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.055, 6, 6),
        blueMat,
        taxiCoords.length
      );
      taxiCoords.forEach(([tx, tz], i) => {
        dummy.position.set(tx, 0.08, tz);
        dummy.updateMatrix();
        taxiBulbs.setMatrixAt(i, dummy.matrix);
      });
      taxiBulbs.instanceMatrix.needsUpdate = true;
      taxiBulbs.visible = false;
      this.taxiLightsMesh = taxiBulbs;
      this.airportGroup.add(taxiBulbs);
    }
  }

  private createSnowplowMesh(): { group: THREE.Group; beacon: THREE.Mesh } {
    const group = new THREE.Group();
    const cabMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.38, metalness: 0.15 });
    const hopperMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.42 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.32, metalness: 0.65 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.4 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.78 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.7 });

    // Chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.74), darkMat);
    chassis.position.set(-0.08, 0.24, 0);
    chassis.castShadow = true;
    group.add(chassis);

    // Orange Cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.56, 0.72), cabMat);
    cab.position.set(0.38, 0.6, 0);
    cab.castShadow = true;
    group.add(cab);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.62), glassMat);
    windshield.position.set(0.7, 0.68, 0);
    group.add(windshield);

    // Yellow Salt/De-ice Hopper Bed
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.44, 0.7), hopperMat);
    bed.position.set(-0.46, 0.56, 0);
    bed.castShadow = true;
    group.add(bed);

    // Wide Angled Front Plow Blade
    const bladeGroup = new THREE.Group();
    bladeGroup.position.set(1.04, 0.22, 0);
    bladeGroup.rotation.y = 0.22;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 1.38), bladeMat);
    blade.castShadow = true;
    bladeGroup.add(blade);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 1.4), edgeMat);
    edge.position.y = -0.14;
    bladeGroup.add(edge);
    group.add(bladeGroup);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.14, 10);
    wheelGeo.rotateX(Math.PI / 2);
    for (const [wx, wz] of [
      [0.42, 0.38],
      [0.42, -0.38],
      [-0.25, 0.38],
      [-0.25, -0.38],
      [-0.68, 0.38],
      [-0.68, -0.38],
    ]) {
      const w = new THREE.Mesh(wheelGeo, darkMat);
      w.position.set(wx, 0.16, wz);
      group.add(w);
    }

    // Headlights
    const hlMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
    for (const hz of [-0.24, 0.24]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), hlMat);
      hl.position.set(0.74, 0.4, hz);
      group.add(hl);
    }

    // Flashing Amber Roof Beacon
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.12, 0.16, 8),
      new THREE.MeshBasicMaterial({ color: '#fbbf24' })
    );
    beacon.position.set(0.38, 0.96, 0);
    group.add(beacon);

    group.visible = false;
    return { group, beacon };
  }

  private buildWeatherSystem(cfg: AirportConfig): void {
    // Soft radial sprite texture for snow / rain / sand particles
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.userData.ownedByMaterial = true;
    const count = 480;
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = -8 + Math.random() * 60;
      pos[i * 3 + 1] = Math.random() * 24;
      pos[i * 3 + 2] = -6 + Math.random() * 42;
      seeds[i * 2] = Math.random() * Math.PI * 2;
      seeds[i * 2 + 1] = 0.7 + Math.random() * 0.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#ffffff',
      map: tex,
      size: 0.28,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    this.airportGroup.add(pts);
    this.precipPoints = pts;
    this.precipPos = pos;
    this.precipSeeds = seeds;
    this.precipMat = mat;

    // 2 animated snowplow trucks
    const setups: Array<{ rwy: RunwayGeometry; offsetSide: number; lag: number }> =
      cfg.runwayConfig === 'single'
        ? [
            { rwy: cfg.landingRwy, offsetSide: -0.68, lag: 0 },
            { rwy: cfg.landingRwy, offsetSide: 0.68, lag: 0.07 },
          ]
        : [
            { rwy: cfg.landingRwy, offsetSide: 0, lag: 0 },
            { rwy: cfg.takeoffRwy, offsetSide: 0, lag: 0.02 },
          ];
    for (const s of setups) {
      const dx = s.rwy.endX - s.rwy.startX;
      const dz = s.rwy.endY - s.rwy.startY;
      const len = Math.max(0.001, Math.hypot(dx, dz));
      const { group, beacon } = this.createSnowplowMesh();
      this.airportGroup.add(group);
      this.snowplowTrucks.push({
        group,
        beacon,
        rwy: s.rwy,
        offsetSide: s.offsetSide,
        lag: s.lag,
        angle: Math.atan2(dz, dx),
        ux: dx / len,
        uz: dz / len,
        len,
      });
    }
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

    // Smoothly damp regional weather blend factors
    const wDamp = 1 - Math.exp(-1.8 * realDt);
    this.wCloudy += ((engine.weather === 'cloudy' ? 1 : 0) - this.wCloudy) * wDamp;
    this.wRain += ((engine.weather === 'rain' ? 1 : 0) - this.wRain) * wDamp;
    this.wSnow += ((engine.weather === 'snow' ? 1 : 0) - this.wSnow) * wDamp;
    this.wSand += ((engine.weather === 'sandstorm' ? 1 : 0) - this.wSand) * wDamp;
    const stormAmt = clamp(this.wRain + this.wSnow + this.wSand, 0, 1);

    this.skyColor.copy(this.atmoOut.skyColor);
    const nightDim = 1 - night * 0.65;
    if (this.wCloudy > 0.01) this.skyColor.lerp(_weatherCloudySky, this.wCloudy * 0.55 * nightDim);
    if (this.wRain > 0.01) this.skyColor.lerp(_weatherRainSky, this.wRain * 0.72 * nightDim);
    if (this.wSnow > 0.01) this.skyColor.lerp(_weatherSnowSky, this.wSnow * 0.62 * nightDim);
    if (this.wSand > 0.01) this.skyColor.lerp(_weatherSandSky, this.wSand * 0.72 * nightDim);

    (this.scene.background as THREE.Color).copy(this.skyColor);
    this.fog.color.copy(this.skyColor);
    this.fog.near = 56 - stormAmt * 28 - this.wCloudy * 6;
    this.fog.far = 148 - stormAmt * 66 - this.wCloudy * 14;

    this.hemiLight.intensity = this.atmoOut.hemiInt * (1 - this.wRain * 0.16);
    this.hemiLight.color.copy(this.atmoOut.hemiSky);
    this.hemiLight.groundColor.copy(this.atmoOut.hemiGround);
    this.sunLight.intensity = this.atmoOut.sunInt * (1 - this.wCloudy * 0.25 - this.wRain * 0.42 - this.wSnow * 0.34 - this.wSand * 0.32);
    this.sunLight.color.copy(this.atmoOut.sunColor);

    // Modulate procedural sky environment reflections smoothly with time & weather
    const envTarget = Math.max(0.2, (0.68 - stormAmt * 0.26 - this.wCloudy * 0.12) * (1 - night * 0.72));
    this.scene.environmentIntensity = envTarget;

    // Camera-tracking, texel-snapped shadow frustum (razor sharp close-ups + zero pan shimmer!)
    this.camera.getWorldDirection(this.tmpCamFwd);
    const hitT = this.tmpCamFwd.y < -0.08 ? -this.camera.position.y / this.tmpCamFwd.y : 28;
    const fx = clamp(this.camera.position.x + this.tmpCamFwd.x * hitT, 2, 38);
    const fz = clamp(this.camera.position.z + this.tmpCamFwd.z * hitT, 2, 24);
    this.tmpFocus.set(fx, 0, fz);
    const camDist = this.camera.position.distanceTo(this.tmpFocus);
    const shadowExtent = clamp(camDist * 0.62, 8.0, 26.0);
    if (Math.abs(shadowExtent - this.lastShadowExtent) > 0.25) {
      this.lastShadowExtent = shadowExtent;
      const sc = this.sunLight.shadow.camera;
      sc.left = -shadowExtent;
      sc.right = shadowExtent;
      sc.top = shadowExtent;
      sc.bottom = -shadowExtent;
      sc.updateProjectionMatrix();
    }

    // Normalized elevated sun direction (never grazing flat into shadow acne!)
    this.tmpSunDir.copy(this.atmoOut.sunPos).normalize();
    if (this.tmpSunDir.y < 0.42) {
      this.tmpSunDir.y = 0.42;
      this.tmpSunDir.normalize();
    }
    // Snap focus target to exact shadow-map texel grid in light space
    this.tmpLightRight.crossVectors(this.tmpWorldUp, this.tmpSunDir).normalize();
    this.tmpLightUp.crossVectors(this.tmpSunDir, this.tmpLightRight).normalize();
    const texelWorld = (this.lastShadowExtent * 2) / this.shadowMapSize;
    const lx = Math.round(this.tmpFocus.dot(this.tmpLightRight) / texelWorld) * texelWorld;
    const ly = Math.round(this.tmpFocus.dot(this.tmpLightUp) / texelWorld) * texelWorld;
    const lz = this.tmpFocus.dot(this.tmpSunDir);
    this.tmpFocus
      .set(0, 0, 0)
      .addScaledVector(this.tmpLightRight, lx)
      .addScaledVector(this.tmpLightUp, ly)
      .addScaledVector(this.tmpSunDir, lz);
    this.sunLight.target.position.copy(this.tmpFocus);
    this.sunLight.position.copy(this.tmpFocus).addScaledVector(this.tmpSunDir, 52);
    this.sunLight.target.updateMatrixWorld();

    const glow = Math.max(
      smoothstep(0.08, 0.85, night) * 1.15,
      smoothstep(0.15, 0.95, dusk) * 0.48,
      stormAmt * 0.32
    );
    for (const gm of this.glassMats) gm.emissiveIntensity = glow;
    for (const sm of this.skylineWindowMats) {
      sm.emissiveIntensity = Math.max(smoothstep(0.12, 0.88, night) * 0.78, smoothstep(0.2, 0.95, dusk) * 0.3);
    }
    for (const pl of this.apronGlowLights) pl.intensity = glow * 2.2;

    if (this.taxiLightMat && this.taxiLightsMesh) {
      const taxiGlow = clamp((night * 1.35 + dusk * 0.65 - 0.12) / 0.55, 0, 1);
      this.taxiLightMat.opacity = taxiGlow;
      this.taxiLightsMesh.visible = taxiGlow > 0.01;
    }

    if (this.cloudMat) {
      const stormCloudBoost = clamp(this.wCloudy * 0.15 + this.wRain * 0.2 + this.wSnow * 0.18, 0, 0.25);
      this.cloudMat.opacity = clamp((0.84 + stormCloudBoost) * (1 - night * 0.82), 0.12, 0.95);
      this.cloudMat.color
        .copy(_cloudDay)
        .lerp(_weatherRainSky, this.wRain * 0.65)
        .lerp(_weatherSandSky, this.wSand * 0.7)
        .lerp(_cloudDusk, dusk * 0.6)
        .lerp(_cloudNight, night * 0.82);
    }

    if (this.radarBar) this.radarBar.rotation.y = engine.simTime * 2.2;
    if (this.towerBeacon) this.towerBeacon.visible = Math.sin(engine.simTime * 4.5) > 0.15;
    if (this.windsockGroup) {
      const windAmp = 1 + stormAmt * 1.65;
      this.windsockGroup.rotation.y = Math.sin(engine.simTime * 2.4 * windAmp) * (0.18 * windAmp);
      this.windsockGroup.rotation.z = -0.06 + stormAmt * 0.08 + Math.sin(engine.simTime * 4.2 * windAmp) * (0.05 * windAmp);
    }

    // Animate 3D weather precipitation particles (snow / rain / sandstorm)
    if (this.precipPoints && this.precipPos && this.precipSeeds && this.precipMat) {
      const precipOpacity = Math.max(this.wSnow * 0.88, this.wRain * 0.68, this.wSand * 0.56);
      this.precipPoints.visible = precipOpacity > 0.02;
      if (this.precipPoints.visible) {
        this.precipMat.opacity = precipOpacity;
        if (this.wSnow >= this.wRain && this.wSnow >= this.wSand) {
          this.precipMat.color.copy(_precipSnowColor);
          this.precipMat.size = 0.34;
        } else if (this.wRain >= this.wSand) {
          this.precipMat.color.copy(_precipRainColor);
          this.precipMat.size = 0.22;
        } else {
          this.precipMat.color.copy(_precipSandColor);
          this.precipMat.size = 0.44;
        }

        const pDt = engine.paused ? 0 : realDt * Math.min(2, engine.simSpeed);
        const pos = this.precipPos;
        const seeds = this.precipSeeds;
        const count = pos.length / 3;
        const fallSpeed = this.wSnow >= this.wRain && this.wSnow >= this.wSand ? 2.6 : this.wRain >= this.wSand ? 14.5 : 1.1;
        const windX = this.wSand > this.wRain && this.wSand > this.wSnow ? 11.5 : this.wRain > this.wSnow ? -2.2 : 0.75;
        for (let i = 0; i < count; i++) {
          const i3 = i * 3;
          const phase = seeds[i * 2];
          const spd = seeds[i * 2 + 1];
          pos[i3] += (windX + (this.wSnow > 0.3 ? Math.sin(engine.simTime * 1.4 + phase) * 0.8 : 0)) * spd * pDt;
          pos[i3 + 1] -= fallSpeed * spd * pDt;
          pos[i3 + 2] += (this.wSand > 0.3 ? Math.cos(engine.simTime + phase) * 0.9 : 0) * pDt;
          if (pos[i3 + 1] < 0) pos[i3 + 1] += 24;
          if (pos[i3] < -8) pos[i3] += 60;
          if (pos[i3] > 52) pos[i3] -= 60;
          if (pos[i3 + 2] < -6) pos[i3 + 2] += 42;
          if (pos[i3 + 2] > 36) pos[i3 + 2] -= 42;
        }
        (this.precipPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    // Update dynamic runway snow overlays (visibly scraped clear as plows pass!)
    const snowFrac = clamp(engine.runwaySnow / 100, 0, 1);
    for (const ov of this.runwaySnowOverlays) {
      if (snowFrac <= 0.01 && !engine.snowplowActive) {
        ov.mesh.visible = false;
        continue;
      }
      ov.mesh.visible = true;
      const baseOp = engine.snowplowActive
        ? Math.max(0.25, Math.min(0.88, snowFrac * 1.1 + 0.15))
        : snowFrac * 0.88;
      ov.mat.opacity = baseOp;
      const rem = engine.snowplowActive ? Math.max(0.02, 1 - engine.snowplowProgress) : 1;
      ov.mesh.scale.x = rem;
      const startOffset = engine.snowplowActive ? engine.snowplowProgress : 0;
      const centerDist = ov.len * (startOffset + rem * 0.5);
      ov.mesh.position.set(
        ov.rwy.startX + ov.ux * centerDist,
        ov.mesh.position.y,
        ov.rwy.startY + ov.uz * centerDist
      );
    }

    // Animate 3D orange/yellow Snowplow Trucks along runway(s)
    const flashOn = Math.sin(engine.simTime * 14) > 0;
    for (const tr of this.snowplowTrucks) {
      tr.group.visible = engine.snowplowActive;
      if (!engine.snowplowActive) continue;
      const u = clamp((engine.snowplowProgress - tr.lag) / Math.max(0.1, 1 - tr.lag), 0, 1);
      const dist = u * tr.len;
      const px = tr.rwy.startX + tr.ux * dist - tr.uz * tr.offsetSide;
      const pz = tr.rwy.startY + tr.uz * dist + tr.ux * tr.offsetSide;
      tr.group.position.set(px, 0.03, pz);
      tr.group.rotation.y = -tr.angle;
      (tr.beacon.material as THREE.MeshBasicMaterial).color.set(flashOn ? '#fde047' : '#d97706');
    }
    if (this.waterTex) this.waterTex.offset.x = (engine.simTime * 0.05) % 1;
    for (let i = 0; i < this.windmillBlades.length; i++) {
      this.windmillBlades[i].rotation.z = -engine.simTime * 1.5 + i * 1.1;
    }

    for (const c of this.clouds) {
      c.mesh.position.x = -25 + ((c.baseX + 25 + engine.simTime * c.speed) % 90);
      c.mesh.visible = true;
    }

    const activeSeq = Math.floor(engine.simTime * 6) % 4;
    this.approachLights.forEach((m, i) => m.color.set(activeSeq === 3 - i ? '#ffffff' : '#0284c7'));

    // Sync visible 3D passenger facilities & terminal cutaway shells!
    const isMultiTerminal = engine.terminals.length > 1;
    for (const tv of this.terminalVisuals) {
      const tState = engine.terminals.find((t) => t.id === tv.id);
      const unlocked = Boolean(tState?.unlocked);
      tv.builtGroup.visible = unlocked;
      tv.lockedPadGroup.visible = !unlocked;
      tv.shellGroup.visible = unlocked && !this.interiorView;
    }
    for (const link of this.interTerminalLinks) {
      const aOpen = Boolean(engine.terminals.find((t) => t.id === link.fromId)?.unlocked);
      const bOpen = Boolean(engine.terminals.find((t) => t.id === link.toId)?.unlocked);
      link.group.visible = aOpen && bOpen;
      if (link.group.visible) {
        const u = (Math.sin(engine.simTime * 0.95) + 1) * 0.5;
        link.shuttle.position.x = link.x1 + (link.x2 - link.x1) * u;
      }
    }
    if (this.terminalShellGroup) {
      this.terminalShellGroup.visible = !this.interiorView;
    }
    if (this.facilityGroups.baggageHall) {
      this.facilityGroups.baggageHall.visible = !isMultiTerminal && (engine.facilities.baggage_claim ?? 1) >= 2;
    }
    if (this.facilityGroups.dutyFree) {
      this.facilityGroups.dutyFree.visible = !isMultiTerminal && !this.interiorView && (engine.facilities.duty_free ?? 0) >= 1;
    }
    if (this.facilityGroups.cafes) {
      this.facilityGroups.cafes.visible = !isMultiTerminal && !this.interiorView && (engine.facilities.cafes ?? 0) >= 1;
    }
    if (this.facilityGroups.lounges) {
      this.facilityGroups.lounges.visible = !isMultiTerminal && !this.interiorView && (engine.facilities.lounges ?? 0) >= 1;
    }
    if (this.facilityGroups.taxis) {
      this.facilityGroups.taxis.visible = (engine.facilities.taxis ?? 0) >= 1;
    }
    const ptLv = engine.facilities.public_transport ?? 0;
    if (this.facilityGroups.publicTransport) {
      this.facilityGroups.publicTransport.visible = ptLv >= 1;
    }
    if (this.expressTrainExtraCar) {
      this.expressTrainExtraCar.visible = ptLv >= 3;
    }
    const parkLv = engine.facilities.parking ?? 0;
    this.facilityGroups.parkingLevels.forEach((fl, idx) => {
      fl.visible = idx < parkLv;
    });

    // Sync terminal interior rooms
    if (this.interiorFacilities.baggage2) {
      this.interiorFacilities.baggage2.visible = (engine.facilities.baggage_claim ?? 1) >= 2;
    }
    if (this.interiorFacilities.dutyFree) {
      this.interiorFacilities.dutyFree.visible = (engine.facilities.duty_free ?? 0) >= 1;
    }
    if (this.interiorFacilities.toilets) {
      this.interiorFacilities.toilets.visible = (engine.facilities.toilets ?? 0) >= 1;
    }
    if (this.interiorFacilities.cafes) {
      this.interiorFacilities.cafes.visible = (engine.facilities.cafes ?? 0) >= 1;
    }
    if (this.interiorFacilities.lounges) {
      this.interiorFacilities.lounges.visible = (engine.facilities.lounges ?? 0) >= 1;
    }

    // Animate baggage carousel suitcases smoothly along oval tracks
    for (const b of this.carouselBags) {
      const ang = b.phase + engine.simTime * 0.95;
      b.mesh.position.set(b.cx + Math.cos(ang) * b.rx, 0.48, b.cz + Math.sin(ang) * b.rz);
      b.mesh.rotation.y = -ang;
    }

    // Animate Express Train arrival -> dwell at station -> departure cycle
    if (this.expressTrainGroup && ptLv >= 1) {
      const cycle = Math.max(16, 26 - (ptLv - 1) * 2.5);
      const t = engine.simTime % cycle;
      const arriveEnd = cycle * 0.34;
      const dwellEnd = arriveEnd + 5.5;
      let tx = 23.6;
      if (t < arriveEnd) {
        const u = t / arriveEnd;
        const easeOut = 1 - Math.pow(1 - u, 3);
        tx = -18 + (23.6 - -18) * easeOut;
      } else if (t < dwellEnd) {
        tx = 23.6;
      } else {
        const u = (t - dwellEnd) / Math.max(1, cycle - dwellEnd);
        const easeIn = Math.pow(u, 2.6);
        tx = 23.6 + (58 - 23.6) * easeIn;
      }
      this.expressTrainGroup.position.x = tx;
    }
    for (const m of this.expressTrainWindowMats) {
      m.emissiveIntensity = Math.max(smoothstep(0.08, 0.8, night) * 1.1, smoothstep(0.15, 0.9, dusk) * 0.55);
    }

    // Animate Airport Express Shuttle Bus along landside road (z = 3.38)
    if (this.shuttleBusGroup && ptLv >= 1) {
      const cycle = 22;
      const t = (engine.simTime + 4) % cycle;
      let bx = 26.8;
      if (t < 8) {
        const u = t / 8;
        bx = 46 + (26.8 - 46) * (1 - Math.pow(1 - u, 2.6));
      } else if (t < 12.5) {
        bx = 26.8;
      } else {
        const u = (t - 12.5) / 9.5;
        bx = 26.8 + (-8 - 26.8) * Math.pow(u, 2.2);
      }
      this.shuttleBusGroup.position.x = bx;
    }

    // Animate cruising yellow airport taxi along curb pickup lane (z = 3.92)
    if (this.movingTaxiGroup && (engine.facilities.taxis ?? 0) >= 1) {
      const cycle = 18;
      const t = engine.simTime % cycle;
      let mx = 22.8;
      if (t < 6.5) {
        const u = t / 6.5;
        mx = -6 + (22.8 - -6) * (1 - Math.pow(1 - u, 2.4));
      } else if (t < 10) {
        mx = 22.8;
      } else {
        const u = (t - 10) / 8;
        mx = 22.8 + (46 - 22.8) * Math.pow(u, 2.0);
      }
      this.movingTaxiGroup.position.x = mx;
    }

    // Animate miniature 3D passengers inside terminal & along Express Rail skybridge
    for (const p of this.passengers) {
      const facOk =
        !p.requiresFacility ||
        (p.requiresFacility === 'baggage_claim'
          ? (engine.facilities.baggage_claim ?? 1) >= 2
          : (engine.facilities[p.requiresFacility] ?? 0) >= 1);
      const show = facOk && engine.passengersInTerminal >= p.minPax;
      p.group.visible = show;
      if (!show) continue;

      const wps = p.waypoints;
      const segCount = wps.length;
      if (segCount === 0) continue;
      const rawPos = p.phase * segCount + Math.max(0, engine.simTime) * p.speed * 0.35;
      const totalPos = ((rawPos % segCount) + segCount) % segCount;
      const idx = Math.max(0, Math.min(segCount - 1, Math.floor(totalPos)));
      const nextIdx = (idx + 1) % segCount;
      const u = totalPos - idx;
      const px = wps[idx][0] + (wps[nextIdx][0] - wps[idx][0]) * u;
      const pz = wps[idx][1] + (wps[nextIdx][1] - wps[idx][1]) * u;
      const bob = Math.abs(Math.sin(Math.max(0, engine.simTime) * 7.5 + p.phase * 12)) * 0.03;
      p.group.position.set(px, p.yBase + bob, pz);
    }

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
        sv.padMat.color.copy(_padSelColor);
        sv.padMat.opacity = 0.28 + 0.1 * Math.sin(engine.simTime * 5);
        sv.borderMat.color.copy(_borderSelColor);
      } else if (canAssign) {
        sv.padMat.color.copy(_padAssignColor);
        sv.padMat.opacity = 0.24 + 0.15 * Math.sin(engine.simTime * 5);
        sv.borderMat.color.copy(_borderAssignColor);
      } else if (s.reservedBy) {
        sv.padMat.color.copy(_padSelColor);
        sv.padMat.opacity = 0.2;
        sv.borderMat.color.copy(_padSelColor);
      } else if (s.unlocked) {
        sv.padMat.opacity = 0.02;
        sv.borderMat.color.copy(_borderUnlockedColor);
      } else {
        sv.padMat.color.copy(_padLockedColor);
        sv.padMat.opacity = 0.18;
        sv.borderMat.color.copy(_borderLockedColor);
      }
      sv.jetbridgeGroup.visible = s.unlocked && s.airBridgeInstalled;
      sv.supDot.visible = s.unlocked && s.supervisorUnlocked && s.supervisorEnabled;
    }

    // Sync aircraft (reuse pre-allocated Set & dispose departed rigs!)
    this.aliveFlights.clear();
    for (const f of engine.flights) {
      this.aliveFlights.add(f.id);
      let rig = this.aircraftRigs.get(f.id);
      if (!rig) {
        rig = createAircraftModel(f);
        this.airportGroup.add(rig.group);
        this.aircraftRigs.set(f.id, rig);
      }
      updateAircraftModel(rig, f, engine.simTime, f.id === engine.selectedFlightId, night);
    }
    for (const [id, rig] of this.aircraftRigs.entries()) {
      if (!this.aliveFlights.has(id)) {
        disposeObject3D(rig.group);
        this.airportGroup.remove(rig.group);
        this.aircraftRigs.delete(id);
      }
    }

    // Sync vehicles (reuse pre-allocated Set & dispose removed rigs!)
    this.aliveVehicles.clear();
    for (const v of engine.vehicles) {
      this.aliveVehicles.add(v.id);
      let rig = this.vehicleRigs.get(v.id);
      if (!rig) {
        rig = createVehicleModel(v);
        this.airportGroup.add(rig.group);
        this.vehicleRigs.set(v.id, rig);
      }
      updateVehicleModel(rig, v, engine.simTime, night);
    }
    for (const [id, rig] of this.vehicleRigs.entries()) {
      if (!this.aliveVehicles.has(id)) {
        disposeObject3D(rig.group);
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
    const tmp = this.overlayTmp;

    const cachedTextW = (key: string, txt: string): number => {
      const hit = this.textWidthCache.get(key);
      if (hit !== undefined) return hit;
      const w = ctx.measureText(txt).width;
      this.textWidthCache.set(key, w);
      return w;
    };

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
        const tw = cachedTextW(`st_${s.id}`, txt) + 12;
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

    // Locked multi-terminal expansion pad pills (always visible so players spot buyable concourses!)
    if (engine.terminals.length > 1) {
      for (const t of engine.terminals) {
        if (t.unlocked) continue;
        const sp = toScreen((t.xStart + t.xEnd) * 0.5, 2.2, 5.6);
        if (!sp) continue;
        const txt = `${t.id} · €${(t.unlockCost / 1000).toFixed(t.unlockCost % 1000 === 0 ? 0 : 1)}k`;
        ctx.save();
        ctx.font = '800 10.5px system-ui, sans-serif';
        const tw = ctx.measureText(txt).width + 16;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(sp.x - tw / 2, sp.y - 10, tw, 20, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, sp.x, sp.y + 0.5);
        ctx.restore();
      }
    }

    // Crisp floating labels for Terminal Interior zones & Public Transport when Inside View is ON
    if (this.interiorView) {
      const labels: Array<{ x: number; y: number; z: number; text: string; color: string }> = [];
      if (engine.terminals.length > 1) {
        for (const t of engine.terminals) {
          if (!t.unlocked) continue;
          labels.push({
            x: (t.xStart + t.xEnd) * 0.5,
            y: 1.15,
            z: 5.5,
            text: t.shortLabel,
            color: t.accentColor,
          });
        }
        for (const link of this.interTerminalLinks) {
          if (!link.group.visible) continue;
          labels.push({
            x: (link.x1 + link.x2) * 0.5,
            y: 2.25,
            z: 5.55,
            text: 'SkyMetro',
            color: '#38bdf8',
          });
        }
      } else {
        labels.push(
          { x: 11.4, y: 0.95, z: 5.5, text: 'Baggage', color: '#f59e0b' },
          { x: 15.6, y: 0.95, z: 4.9, text: 'Check-in', color: '#38bdf8' },
          { x: 27.6, y: 0.95, z: 6.3, text: 'Gates', color: '#94a3b8' }
        );
        if ((engine.facilities.duty_free ?? 0) >= 1) {
          labels.push({ x: 19.45, y: 0.95, z: 5.1, text: 'Duty Free', color: '#c084fc' });
        }
        if ((engine.facilities.toilets ?? 0) >= 1) {
          labels.push({ x: 21.9, y: 0.95, z: 4.8, text: 'Toilets', color: '#22d3ee' });
        }
        if ((engine.facilities.cafes ?? 0) >= 1) {
          labels.push({ x: 24.7, y: 0.95, z: 5.1, text: 'Cafes', color: '#fb923c' });
        }
        if ((engine.facilities.lounges ?? 0) >= 1) {
          labels.push({ x: 31.3, y: 0.95, z: 5.5, text: 'VIP Lounge', color: '#fbbf24' });
        }
      }
      if ((engine.facilities.public_transport ?? 0) >= 1) {
        labels.push({ x: 23.6, y: 1.9, z: 1.3, text: 'Express Rail', color: '#38bdf8' });
        labels.push({ x: 26.8, y: 1.0, z: 4.1, text: 'Bus Stop', color: '#0ea5e9' });
      }

      for (const lbl of labels) {
        const sp = toScreen(lbl.x, lbl.y, lbl.z);
        if (!sp) continue;
        ctx.save();
        ctx.font = '700 9.5px system-ui, sans-serif';
        const tw = ctx.measureText(lbl.text).width + 12;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.strokeStyle = lbl.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(sp.x - tw / 2, sp.y - 8, tw, 16, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl.text, sp.x, sp.y + 0.5);
        ctx.restore();
      }
    }

    // Runway snow / snowplow status badge
    if (engine.snowplowActive || engine.runwaySnow >= 50) {
      const cfg = engine.getAirportConfig();
      const r = cfg.landingRwy;
      const sp = toScreen((r.startX + r.endX) * 0.5, 0.55, (r.startY + r.endY) * 0.5);
      if (sp) {
        const txt = engine.snowplowActive
          ? `PLOWS CLEARING · ${Math.round(engine.snowplowProgress * 100)}%`
          : engine.runwaySnow >= 80
            ? `RUNWAY SNOWBOUND · ${Math.round(engine.runwaySnow)}%`
            : `RUNWAY SNOW · ${Math.round(engine.runwaySnow)}%`;
        const stroke = engine.snowplowActive
          ? '#fbbf24'
          : engine.runwaySnow >= 80
            ? '#38bdf8'
            : '#f59e0b';
        ctx.save();
        ctx.font = '800 10.5px system-ui, sans-serif';
        const tw = ctx.measureText(txt).width + 18;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(sp.x - tw / 2, sp.y - 10.5, tw, 21, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = engine.snowplowActive ? '#fde68a' : engine.runwaySnow >= 80 ? '#7dd3fc' : '#fcd34d';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, sp.x, sp.y + 0.5);
        ctx.restore();
      }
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
    disposeObject3D(this.airportGroup);
    this.smokeGeo.dispose();
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    this.renderer.dispose();
  }
}
