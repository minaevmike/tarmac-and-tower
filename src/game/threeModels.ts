import * as THREE from 'three';
import { AIRCRAFT_SPECS, AIRLINE_MAP } from './data';
import {
  createAircraftContactShadowTexture,
  getFuselageLiveryTextures,
  getTailLiveryTexture,
  getTurbofanFaceTexture,
  getVehicleContactShadowTexture,
  getWingSurfaceTexture,
} from './threeTextures';
import type { AircraftSpec, Flight, Vehicle } from './types';

export interface AircraftRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  gearGroup: THREE.Group;
  props: THREE.Group[];
  fans: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  strobeMesh: THREE.Mesh;
  beaconMesh: THREE.Mesh;
  lightCone: THREE.Mesh;
  fusMat: THREE.MeshStandardMaterial;
  selRing: THREE.Mesh;
}

export interface VehicleRig {
  group: THREE.Group;
  beaconMesh: THREE.Mesh;
  liftBox?: THREE.Group;
  headlightMats: THREE.MeshBasicMaterial[];
  carts?: THREE.Group[];
}

function wingTrailingEdgeX(
  yFrac: number,
  rootB: number,
  kinkSpanFrac: number,
  kinkB: number,
  tipB: number
): number {
  if (yFrac <= kinkSpanFrac) {
    const t = yFrac / kinkSpanFrac;
    return rootB + (kinkB - rootB) * t;
  }
  const t = (yFrac - kinkSpanFrac) / (1 - kinkSpanFrac);
  return kinkB + (tipB - kinkB) * t;
}

function wingLeadingEdgeX(
  yFrac: number,
  rootF: number,
  kinkSpanFrac: number,
  kinkF: number,
  tipF: number
): number {
  if (yFrac <= kinkSpanFrac) {
    const t = yFrac / kinkSpanFrac;
    return rootF + (kinkF - rootF) * t;
  }
  const t = (yFrac - kinkSpanFrac) / (1 - kinkSpanFrac);
  return kinkF + (tipF - kinkF) * t;
}

/**
 * Generates NACA-style closed airfoil profile coordinates in chord fraction u ∈ [0, 1]
 * (0 = leading edge, 1 = trailing edge).
 * Ordering: TE -> Upper Surface -> LE -> Lower Surface -> TE.
 */
function sampleAirfoilProfile(camber: number, thickness: number, halfSteps = 9): Array<{ u: number; y: number }> {
  const pts: Array<{ u: number; y: number }> = [];
  // Upper surface TE (1) -> LE (0) using cosine clustering for smooth rounded nose
  for (let i = 0; i <= halfSteps; i++) {
    const beta = (i / halfSteps) * Math.PI;
    const u = 0.5 * (1 + Math.cos(beta));
    const yt =
      5 *
      thickness *
      (0.2969 * Math.sqrt(Math.max(0, u)) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);
    const yc = camber * (1 - Math.pow(2 * u - 1, 2));
    pts.push({ u, y: yc + yt });
  }
  // Lower surface LE (skip 0) -> TE (1)
  for (let i = 1; i <= halfSteps; i++) {
    const beta = (i / halfSteps) * Math.PI;
    const u = 0.5 * (1 - Math.cos(beta));
    const yt =
      5 *
      thickness *
      (0.2969 * Math.sqrt(Math.max(0, u)) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);
    const yc = camber * (1 - Math.pow(2 * u - 1, 2));
    pts.push({ u, y: yc - yt });
  }
  return pts;
}

/**
 * Builds a seamless multi-station lofted 3D cambered tapered airfoil wing (side = +1 starboard +Z, -1 port -Z).
 * UV convention: u = chordFrac (0=LE -> 1=TE), v = spanFrac (0=root -> 1=tip).
 */
function buildAirfoilWingGeometry(
  side: 1 | -1,
  halfSpan: number,
  rootF: number,
  rootB: number,
  kinkSpanFrac: number,
  kinkF: number,
  kinkB: number,
  tipF: number,
  tipB: number,
  rootThickRatio: number,
  tipThickRatio: number,
  camber: number,
  isProp: boolean
): THREE.BufferGeometry {
  const stations = isProp ? [0, 0.35, 0.7, 1.0] : [0, 0.1, kinkSpanFrac, 0.68, 1.0];
  const profPts = sampleAirfoilProfile(camber, 1.0, 9); // thickness scaled per station
  const nProf = profPts.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const z = side * s * halfSpan;
    const leX = isProp
      ? rootF + (tipF - rootF) * s
      : wingLeadingEdgeX(s, rootF, kinkSpanFrac, kinkF, tipF);
    const teX = isProp
      ? rootB + (tipB - rootB) * s
      : wingTrailingEdgeX(s, rootB, kinkSpanFrac, kinkB, tipB);
    const chord = Math.max(0.05, leX - teX);
    const tRatio = rootThickRatio + (tipThickRatio - rootThickRatio) * s;

    for (let j = 0; j < nProf; j++) {
      const p = profPts[j];
      const x = leX - p.u * chord;
      const y = p.y * tRatio * chord;
      positions.push(x, y, z);
      uvs.push(p.u, s);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < nProf - 1; j++) {
      const a = i * nProf + j;
      const b = (i + 1) * nProf + j;
      const c = i * nProf + (j + 1);
      const d = (i + 1) * nProf + (j + 1);
      if (side === 1) {
        // (+Z) x (+X) = +Y outward
        indices.push(a, b, c);
        indices.push(b, d, c);
      } else {
        // (+X) x (-Z) = +Y outward
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  // Close wingtip cleanly with a centroid fan
  const tipBase = (stations.length - 1) * nProf;
  const tipLe = isProp ? rootF + (tipF - rootF) : tipF;
  const tipTe = isProp ? rootB + (tipB - rootB) : tipB;
  const tipCenterIdx = positions.length / 3;
  positions.push((tipLe + tipTe) * 0.5, 0, side * halfSpan);
  uvs.push(0.5, 1.0);
  for (let j = 0; j < nProf - 1; j++) {
    const c0 = tipBase + j;
    const c1 = tipBase + j + 1;
    if (side === 1) {
      indices.push(tipCenterIdx, c1, c0);
    } else {
      indices.push(tipCenterIdx, c0, c1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek symmetric tapered 3D airfoil vertical tail fin extending upward along +Y.
 * UV convention: u = 0 (trailing) -> 1 (leading), v = 0 (root) -> 1 (tip).
 */
function buildSymmetricAirfoilFinGeometry(
  finC: number,
  finH: number,
  finBack: number,
  rootThick: number,
  tipThick: number
): THREE.BufferGeometry {
  const stations = [
    { v: 0.0, le: finC, te: 0, thick: rootThick },
    { v: 0.35, le: finC * 0.72, te: finBack * 0.36, thick: rootThick * 0.78 },
    { v: 0.72, le: finC * 0.42, te: finBack * 0.74, thick: rootThick * 0.54 },
    { v: 1.0, le: finC * 0.18, te: finBack, thick: tipThick },
  ];
  const profPts = sampleAirfoilProfile(0, 1.0, 8);
  const nProf = profPts.length;
  const minX = finBack;
  const maxX = finC;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const y = st.v * finH;
    const chord = Math.max(0.05, st.le - st.te);
    for (let j = 0; j < nProf; j++) {
      const p = profPts[j];
      const x = st.le - p.u * chord;
      const z = p.y * st.thick;
      positions.push(x, y, z);
      uvs.push((x - minX) / Math.max(0.01, maxX - minX), st.v);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < nProf - 1; j++) {
      const a = i * nProf + j;
      const b = (i + 1) * nProf + j;
      const c = i * nProf + (j + 1);
      const d = (i + 1) * nProf + (j + 1);
      // Starboard (+Z): (+X) x (+Y) = +Z outward
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Cap top edge cleanly
  const topBase = (stations.length - 1) * nProf;
  const topCenter = positions.length / 3;
  positions.push((finC * 0.18 + finBack) * 0.5, finH, 0);
  uvs.push(0.5, 1.0);
  for (let j = 0; j < nProf - 1; j++) {
    indices.push(topCenter, topBase + j, topBase + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Builds a seamless 22-station x 26-radial airliner fuselage along local +X (tail=-halfLen -> nose=+halfLen)
 * with drooped elliptical radome nose, upswept tailcone, optional A380 double-deck oval cross-section,
 * and smoothly lofted Boeing 747-8 upper-deck hump.
 * Outward CCW winding: (a, c, b) and (b, c, d).
 * UV convention (flipY = false): u = t (0 tail -> 1 nose), v = 0 top spine, 0.25 starboard, 0.5 belly, 0.75 port.
 */
function buildFuselageGeometry(spec: AircraftSpec, len: number, bodyR: number): THREE.BufferGeometry {
  const halfLen = len * 0.5;
  const stations = [
    0.0, 0.025, 0.065, 0.12, 0.18, 0.245, 0.30, 0.36, 0.45, 0.54, 0.60, 0.66, 0.71, 0.76, 0.80,
    0.84, 0.88, 0.92, 0.955, 0.98, 0.994, 1.0,
  ];
  const nRad = 26;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const t = stations[i];
    const x = -halfLen + t * len;

    let yTop = bodyR;
    let yBot = -bodyR;
    let rz = bodyR;

    if (spec.isDoubleDeck) {
      yTop = bodyR * 1.24;
      yBot = -bodyR * 1.06;
    }

    if (t < 0.29) {
      // Upswept tailcone: belly sweeps sharply upward while crown tapers gently
      const u = t / 0.29;
      const topBase = spec.isDoubleDeck ? 1.22 : 1.0;
      const botBase = spec.isDoubleDeck ? -1.04 : -1.0;
      const tailTopEnd = 0.48;
      const tailBotEnd = 0.17;
      yTop = bodyR * (tailTopEnd + (topBase - tailTopEnd) * Math.pow(u, 0.48));
      yBot = bodyR * (tailBotEnd + (botBase - tailBotEnd) * Math.pow(u, 0.86));
      rz = bodyR * Math.max(0.10, 0.13 + 0.87 * Math.pow(u, 0.64));
    } else if (t > 0.77) {
      // Sleeker aerodynamic ogive radome nose with subtle cockpit brow droop
      const u = (t - 0.77) / 0.23;
      const rad = Math.sqrt(Math.max(0.0004, 1 - Math.pow(u, 2.02)));
      const droop = -0.17 * bodyR * Math.pow(u, 1.28);
      const topBase = spec.isDoubleDeck ? 1.22 : 1.0;
      const botBase = spec.isDoubleDeck ? -1.04 : -1.0;
      const mid0 = (topBase + botBase) * 0.5 * bodyR;
      const ry0 = (topBase - botBase) * 0.5 * bodyR;
      const cy = mid0 + droop;
      yTop = cy + ry0 * rad;
      yBot = cy - ry0 * rad;
      rz = bodyR * Math.max(0.018, rad);
    }

    // Smoothly lofted Boeing 747-8 upper-deck hump (keeps belly flat!)
    if (spec.hasHump) {
      const humpUp = smoothstep(0.55, 0.66, t);
      const humpDown = 1 - smoothstep(0.79, 0.88, t);
      const hump = humpUp * humpDown;
      yTop += bodyR * 0.44 * hump;
      rz = Math.max(rz, bodyR * (0.86 * hump + (1 - hump) * 0));
    }

    const cy = (yTop + yBot) * 0.5;
    const ry = Math.max(0.012 * bodyR, (yTop - yBot) * 0.5);

    for (let j = 0; j <= nRad; j++) {
      const v = j / nRad;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Slightly squircle cabin cross-section on widebodies & A380 for authentic slab sides
      const power = spec.isDoubleDeck ? 0.88 : spec.isWidebody ? 0.94 : 1.0;
      const py = cy + ry * Math.sign(cosT) * Math.pow(Math.abs(cosT), power);
      const pz = rz * Math.sign(sinT) * Math.pow(Math.abs(sinT), power);

      positions.push(x, py, pz);
      uvs.push(t, v);
    }
  }

  const stride = nRad + 1;
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < nRad; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = i * stride + (j + 1);
      const d = (i + 1) * stride + (j + 1);
      // Outward CCW winding verified against (+X) x (+Z)
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a hollow sculpted turbofan cowling via LatheGeometry.
 * When rotated by rotation.z = -PI/2, +Y aligns with +X (front intake).
 */
function buildTurbofanCowlGeometry(er: number, el: number): THREE.LatheGeometry {
  const half = el * 0.5;
  const pts = [
    new THREE.Vector2(er * 0.68, -half * 0.82), // rear exhaust lip inner
    new THREE.Vector2(er * 0.78, -half * 0.82), // rear exhaust lip outer
    new THREE.Vector2(er * 0.92, -half * 0.35), // aft cowling taper
    new THREE.Vector2(er * 1.03, half * 0.08), // max fan case diameter
    new THREE.Vector2(er * 0.99, half * 0.68), // forward cowl
    new THREE.Vector2(er * 0.90, half * 0.98), // outer intake lip curve
    new THREE.Vector2(er * 0.82, half * 1.0), // intake leading edge
    new THREE.Vector2(er * 0.76, half * 0.86), // inner lip curve
    new THREE.Vector2(er * 0.74, half * 0.32), // deep hollow intake throat
  ];
  return new THREE.LatheGeometry(pts, 20);
}

function makeWheelBogie(
  x: number,
  y: number,
  z: number,
  wheelR: number,
  wheelW: number,
  isQuad: boolean,
  wheelMat: THREE.MeshStandardMaterial,
  hubMat: THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const zOffs = [-wheelW * 1.35, wheelW * 1.35];
  const xOffs = isQuad ? [-wheelR * 1.45, wheelR * 1.45] : [0];

  if (isQuad) {
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(wheelR * 3.1, wheelR * 0.38, wheelW * 1.1),
      hubMat
    );
    g.add(beam);
  }
  const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 12);
  const hubGeo = new THREE.CylinderGeometry(wheelR * 0.45, wheelR * 0.45, wheelW * 1.06, 10);
  for (const xo of xOffs) {
    for (const zo of zOffs) {
      const tire = new THREE.Mesh(tireGeo, wheelMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(xo, 0, zo);
      tire.castShadow = true;
      g.add(tire);
      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(xo, 0, zo);
      g.add(hub);
    }
  }
  return g;
}

function markShared<T extends THREE.Material>(mat: T): T {
  mat.userData.shared = true;
  return mat;
}

const SHARED_SILVER_MAT = markShared(
  new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.16, metalness: 0.88 })
);
const SHARED_TITANIUM_MAT = markShared(
  new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.28, metalness: 0.8 })
);
const SHARED_THROAT_MAT = markShared(
  new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.55, metalness: 0.4 })
);
const SHARED_FAN_FACE_MAT = markShared(
  new THREE.MeshStandardMaterial({ map: getTurbofanFaceTexture(), roughness: 0.34, metalness: 0.72 })
);
const SHARED_WHEEL_MAT = markShared(
  new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.88 })
);
const SHARED_STRUT_MAT = markShared(
  new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.78, roughness: 0.22 })
);
const SHARED_NAV_RED_MAT = markShared(new THREE.MeshBasicMaterial({ color: '#ef4444' }));
const SHARED_NAV_GREEN_MAT = markShared(new THREE.MeshBasicMaterial({ color: '#22c55e' }));
const SHARED_WHITE_LIGHT_MAT = markShared(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
const SHARED_RED_BEACON_MAT = markShared(new THREE.MeshBasicMaterial({ color: '#ef4444' }));
const SHARED_VEH_WHEEL_MAT = markShared(
  new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 })
);
const SHARED_VEH_AMBER_MAT = markShared(new THREE.MeshBasicMaterial({ color: '#fbbf24' }));

/**
 * Recursively disposes non-shared geometries, materials, and owned textures under a 3D subtree.
 * Never disposes materials/geometries flagged with `userData.shared = true` or cached CanvasTextures.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      if (obj.geometry && !obj.geometry.userData?.shared) {
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || m.userData?.shared) continue;
        const anyMat = m as unknown as Record<string, unknown>;
        for (const key of ['map', 'emissiveMap', 'alphaMap', 'roughnessMap', 'metalnessMap', 'normalMap']) {
          const tex = anyMat[key];
          if (tex instanceof THREE.Texture && tex.userData?.ownedByMaterial) {
            tex.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

export function createAircraftModel(f: Flight): AircraftRig {
  const spec = AIRCRAFT_SPECS[f.aircraftId];
  const airline = AIRLINE_MAP[f.airlineIata];
  const isProp = spec.engine === 'turboprop';
  const isBizJet = Boolean(spec.isRearEngine);

  const group = new THREE.Group();
  group.rotation.order = 'YXZ';

  // Slimmer, realistic selection ring resting flat on ground
  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(spec.length * 0.88, spec.length * 0.915, 52),
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    })
  );
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.042;
  selRing.visible = false;
  group.add(selRing);

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  // Sleek realistic airliner proportions (longer fineness ratio ~9.5:1 - 10.5:1!)
  const len = spec.length * 1.42;
  const halfLen = len * 0.5;
  const halfSpan = spec.wingSpan * 0.74;
  const bodyR = spec.isDoubleDeck
    ? 0.258
    : spec.isWidebody
      ? 0.218
      : spec.size === 'M'
        ? 0.162
        : spec.size === 'XS'
          ? 0.112
          : 0.134;
  const gearH = spec.isWidebody ? 0.22 : spec.size === 'M' ? 0.175 : 0.15;
  const fusY = bodyR + gearH;

  // Soft feathered top-down ambient-occlusion ground contact shadow
  const shadowGeo = new THREE.PlaneGeometry(len * 1.18, halfSpan * 2.24);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: createAircraftContactShadowTexture(spec),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.036, 0);
  group.add(contactShadow);

  // High-res painted airline fuselage livery + emissive individual cabin windows
  const livery = getFuselageLiveryTextures(airline.iata, spec, Boolean(f.isCargo));
  const fusMat = new THREE.MeshStandardMaterial({
    map: livery.map,
    emissive: new THREE.Color('#ffe8a3'),
    emissiveMap: livery.emissiveMap,
    emissiveIntensity: 0,
    roughness: 0.22,
    metalness: 0.18,
    envMapIntensity: 0.95,
  });

  const wingTex = getWingSurfaceTexture(airline.iata === 'D0', isProp);
  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    roughness: 0.28,
    metalness: 0.28,
    envMapIntensity: 0.9,
  });
  const bellyFairingColor =
    airline.iata === 'OS'
      ? '#d91f26'
      : airline.iata === 'BA'
        ? '#0f2d6b'
        : airline.iata === 'HV'
          ? '#00b159'
          : airline.iata === 'DL'
            ? '#003366'
            : airline.iata === 'D0'
              ? '#eab308'
              : '#dce2ea';
  const fairingMat = new THREE.MeshStandardMaterial({
    color: bellyFairingColor,
    roughness: 0.3,
    metalness: 0.18,
  });
  const silverMat = SHARED_SILVER_MAT;
  const titaniumMat = SHARED_TITANIUM_MAT;
  const throatMat = SHARED_THROAT_MAT;

  // Seamless sculpted fuselage BufferGeometry (includes nose radome, upswept tailcone & 747 hump!)
  const fusGeo = buildFuselageGeometry(spec, len, bodyR);
  const fusMesh = new THREE.Mesh(fusGeo, fusMat);
  fusMesh.position.y = fusY;
  fusMesh.castShadow = true;
  fusMesh.receiveShadow = true;
  bodyGroup.add(fusMesh);

  // Metallic APU exhaust cone protruding from the upswept tailcone tip
  const apuCone = new THREE.Mesh(new THREE.CylinderGeometry(bodyR * 0.08, bodyR * 0.14, bodyR * 0.55, 10), titaniumMat);
  apuCone.rotation.z = Math.PI / 2;
  apuCone.position.set(-halfLen - bodyR * 0.18, fusY + bodyR * 0.33, 0);
  bodyGroup.add(apuCone);

  // Sleek elongated wing-root karman fairing on low-wing jets
  const wingY = isProp ? fusY + bodyR * 0.72 : fusY - bodyR * 0.42;
  if (!isProp) {
    const fairing = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), fairingMat);
    fairing.scale.set(len * 0.22, bodyR * 0.44, bodyR * (spec.isWidebody ? 1.12 : 1.04));
    fairing.position.set(-len * 0.01, fusY - bodyR * 0.62, 0);
    fairing.castShadow = true;
    bodyGroup.add(fairing);
  }

  // Lofted 3D Cambered Tapered Airfoil Wings (Jets) or High Tapered Wings (Turboprops)
  const dihedral = isProp ? 0.028 : spec.isWidebody ? 0.088 : 0.072;
  const rootF = isProp ? halfLen * 0.20 : halfLen * 0.27;
  const rootB = isProp ? -halfLen * 0.15 : -halfLen * 0.24;
  const kinkFrac = 0.34;
  const kinkF = isProp ? halfLen * 0.14 : halfLen * 0.05;
  const kinkB = isProp ? -halfLen * 0.14 : -halfLen * 0.24;
  const tipF = isProp ? halfLen * 0.07 : -halfLen * 0.30;
  const tipB = isProp ? -halfLen * 0.12 : -halfLen * 0.44;
  const wingThick = spec.isWidebody ? 0.055 : 0.04;

  // Wingtip accent color matches real carrier liveries
  const wlColor =
    airline.iata === 'U2'
      ? '#ff6600'
      : airline.iata === 'OS' || airline.iata === 'LX' || airline.iata === 'EK'
        ? '#d91f26'
        : airline.iata === 'HV'
          ? '#00b159'
          : airline.iata === 'LH'
            ? '#05164d'
            : airline.iata === 'D0'
              ? '#d40511'
              : airline.tailColor;
  const wlMat = new THREE.MeshStandardMaterial({ color: wlColor, roughness: 0.26, metalness: 0.2 });
  const isRakedTip = spec.id === 'b789' || spec.id === 'b748';
  const isA350Curved = spec.id === 'a359';

  for (const side of [-1, 1] as Array<-1 | 1>) {
    // Pivot at wing root so dihedral rotates wing, flap canoes, winglet & nav light together!
    const wingPivot = new THREE.Group();
    wingPivot.position.set(0, wingY, 0);
    wingPivot.rotation.x = -dihedral * side;
    bodyGroup.add(wingPivot);

    const wGeo = buildAirfoilWingGeometry(
      side,
      halfSpan,
      rootF,
      rootB,
      kinkFrac,
      kinkF,
      kinkB,
      tipF,
      tipB,
      isProp ? 0.11 : 0.125,
      isProp ? 0.075 : 0.07,
      isProp ? 0.018 : 0.022,
      isProp
    );
    const wMesh = new THREE.Mesh(wGeo, wingMat);
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    wingPivot.add(wMesh);

    // Slim aerodynamic flap-track fairing canoes tucked neatly under trailing edge
    if (!isProp && !isBizJet) {
      const fStations = spec.isWidebody ? [0.28, 0.48, 0.68, 0.84] : [0.30, 0.52, 0.72];
      for (const yf of fStations) {
        const fx = wingTrailingEdgeX(yf, rootB, kinkFrac, kinkB, tipB);
        const canoe = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), fairingMat);
        canoe.scale.set(0.11 * (spec.isWidebody ? 1.2 : 0.9), 0.022, 0.018);
        canoe.position.set(fx - 0.015, -wingThick * 0.34, side * halfSpan * yf);
        wingPivot.add(canoe);
      }
    }

    // Model-specific wingtips
    const tipMidX = (tipF + tipB) * 0.5;
    if (!isProp) {
      if (isRakedTip) {
        const rakedShape = new THREE.Shape();
        rakedShape.moveTo(tipF, 0);
        rakedShape.lineTo(tipF - 0.28, halfSpan * 0.11);
        rakedShape.lineTo(tipB - 0.16, halfSpan * 0.10);
        rakedShape.lineTo(tipB, 0);
        rakedShape.closePath();
        const rakedGeo = new THREE.ExtrudeGeometry(rakedShape, { depth: 0.016, bevelEnabled: false });
        rakedGeo.translate(0, 0, -0.008);
        const raked = new THREE.Mesh(rakedGeo, wingMat);
        raked.rotation.x = (side === 1 ? Math.PI / 2 : -Math.PI / 2) - side * 0.14;
        raked.position.set(0, 0.005, side * (halfSpan * 0.985));
        raked.castShadow = true;
        wingPivot.add(raked);
      } else if (isA350Curved) {
        const wlShape = new THREE.Shape();
        wlShape.moveTo(0.12, 0);
        wlShape.quadraticCurveTo(0.02, 0.17, -0.17, 0.31);
        wlShape.lineTo(-0.22, 0.29);
        wlShape.quadraticCurveTo(-0.09, 0.14, -0.04, 0);
        wlShape.closePath();
        const wlGeo = new THREE.ExtrudeGeometry(wlShape, { depth: 0.016, bevelEnabled: false });
        wlGeo.translate(0, 0, -0.008);
        const wl = new THREE.Mesh(wlGeo, wlMat);
        wl.position.set(tipMidX, 0.005, side * halfSpan * 0.99);
        wl.rotation.x = side * 0.26;
        wl.castShadow = true;
        wingPivot.add(wl);
      } else {
        const wlH = spec.size === 'XS' ? 0.14 : spec.isWidebody ? 0.26 : 0.20;
        const wlShape = new THREE.Shape();
        wlShape.moveTo(0.09, 0);
        wlShape.lineTo(-0.07, wlH);
        wlShape.lineTo(-0.15, wlH * 0.94);
        wlShape.lineTo(-0.06, 0);
        wlShape.closePath();
        const wlGeo = new THREE.ExtrudeGeometry(wlShape, { depth: 0.014, bevelEnabled: false });
        wlGeo.translate(0, 0, -0.007);
        const wl = new THREE.Mesh(wlGeo, wlMat);
        wl.position.set(tipMidX, 0.004, side * halfSpan * 0.985);
        wl.rotation.x = side * 0.18;
        wl.castShadow = true;
        wingPivot.add(wl);
      }
    }

    // Crisp scaled-down flush wingtip Navigation Light (red port = -Z, green starboard = +Z)
    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 8, 8),
      side === -1 ? SHARED_NAV_RED_MAT : SHARED_NAV_GREEN_MAT
    );
    nav.position.set(isRakedTip ? tipF - 0.26 : tipF - 0.01, 0.006, side * (isRakedTip ? halfSpan * 1.09 : halfSpan * 0.995));
    wingPivot.add(nav);
  }

  // Engines: Forward-Slung Hollow Metallic Turbofans (with spinning blades!) or 6-Blade Turboprops
  const props: THREE.Group[] = [];
  const fans: THREE.Mesh[] = [];
  const fanFaceMat = SHARED_FAN_FACE_MAT;
  const engColor =
    airline.iata === 'OS' || airline.iata === 'EK'
      ? '#d91f26'
      : airline.iata === 'U2'
        ? '#ff6600'
        : airline.iata === 'HV'
          ? '#00b159'
          : airline.iata === 'D0'
            ? '#eab308'
            : airline.iata === 'LH'
              ? '#05164d'
              : '#eef2f6';
  const engMat = new THREE.MeshStandardMaterial({ color: engColor, roughness: 0.24, metalness: 0.28, envMapIntensity: 0.95 });

  const engineMounts: Array<{ ex: number; ey: number; ez: number; er: number; el: number; side: number; outboard?: boolean; leX?: number }> = [];
  if (isBizJet) {
    for (const side of [-1, 1]) {
      engineMounts.push({
        ex: -halfLen * 0.50,
        ey: fusY + bodyR * 0.24,
        ez: side * (bodyR + 0.095),
        er: 0.068,
        el: 0.36,
        side,
      });
    }
  } else if (spec.engineCount === 4) {
    for (const side of [-1, 1]) {
      const inFrac = 0.31;
      const outFrac = 0.59;
      const inboardZ = halfSpan * inFrac;
      const outZ = halfSpan * outFrac;
      const inLe = wingLeadingEdgeX(inFrac, rootF, kinkFrac, kinkF, tipF);
      const outLe = wingLeadingEdgeX(outFrac, rootF, kinkFrac, kinkF, tipF);
      engineMounts.push({
        ex: inLe + 0.50 * 0.30,
        ey: wingY + Math.sin(dihedral) * inboardZ - 0.175,
        ez: side * inboardZ,
        er: 0.122,
        el: 0.50,
        side,
        leX: inLe,
      });
      engineMounts.push({
        ex: outLe + 0.44 * 0.28,
        ey: wingY + Math.sin(dihedral) * outZ - 0.155,
        ez: side * outZ,
        er: 0.108,
        el: 0.44,
        side,
        outboard: true,
        leX: outLe,
      });
    }
  } else {
    for (const side of [-1, 1]) {
      const spanFrac = isProp ? 0.34 : 0.33;
      const ezAbs = halfSpan * spanFrac;
      const wingLocalY = wingY + Math.sin(dihedral) * ezAbs;
      const leX = isProp
        ? rootF + (tipF - rootF) * spanFrac
        : wingLeadingEdgeX(spanFrac, rootF, kinkFrac, kinkF, tipF);
      const el = isProp ? 0.46 : spec.isWidebody ? 0.54 : 0.44;
      engineMounts.push({
        ex: isProp ? leX + 0.08 : leX + el * 0.34, // forward-slung ~65% ahead of wing leading edge!
        ey: isProp ? wingLocalY - 0.062 : wingLocalY - (spec.isWidebody ? 0.19 : 0.158),
        ez: side * ezAbs,
        er: isProp ? 0.07 : spec.isWidebody ? 0.145 : 0.112,
        el,
        side,
        leX,
      });
    }
  }

  for (const { ex, ey, ez, er, el, side, leX } of engineMounts) {
    if (isProp) {
      // Sleek elongated turboprop nacelle
      const nacelle = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 10),
        engMat
      );
      nacelle.scale.set(el * 0.66, er * 0.96, er * 0.92);
      nacelle.position.set(ex, ey, ez);
      nacelle.castShadow = true;
      bodyGroup.add(nacelle);

      // Intake chin scoop
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), throatMat);
      scoop.position.set(ex + el * 0.38, ey - er * 0.65, ez);
      bodyGroup.add(scoop);

      // 6-blade swept propeller + conical spinner
      const propGroup = new THREE.Group();
      propGroup.position.set(ex + el * 0.62, ey, ez);

      const spinner = new THREE.Mesh(new THREE.ConeGeometry(er * 0.58, 0.15, 12), silverMat);
      spinner.rotation.z = -Math.PI / 2;
      spinner.position.x = 0.065;
      propGroup.add(spinner);

      const bladeMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.38, metalness: 0.2 });
      const tipMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
      for (let b = 0; b < 6; b++) {
        const bladeHolder = new THREE.Group();
        bladeHolder.rotation.x = (b * Math.PI * 2) / 6;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.22, 0.036), bladeMat);
        blade.position.y = 0.12;
        blade.rotation.y = 0.26;
        bladeHolder.add(blade);
        const bTip = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.032, 0.032), tipMat);
        bTip.position.y = 0.235;
        bTip.rotation.y = 0.26;
        bladeHolder.add(bTip);
        propGroup.add(bladeHolder);
      }

      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.24, 20),
        new THREE.MeshBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.18, side: THREE.DoubleSide })
      );
      disc.rotation.y = Math.PI / 2;
      propGroup.add(disc);
      bodyGroup.add(propGroup);
      props.push(propGroup);
    } else {
      // Slim aerodynamic swept pylon connecting engine casing cleanly into wing underside & LE
      if (isBizJet) {
        const stub = new THREE.Mesh(new THREE.BoxGeometry(el * 0.46, 0.032, 0.12), fairingMat);
        stub.position.set(ex - 0.01, ey - 0.01, ez - side * 0.07);
        bodyGroup.add(stub);
      } else {
        const wingLocalY = wingY + Math.sin(dihedral) * Math.abs(ez);
        const topY = wingLocalY - wingThick * 0.05;
        const botY = ey + er * 0.62;
        const pH = Math.max(0.05, topY - botY);
        const backX = leX !== undefined ? Math.min(leX - ex - 0.06, -el * 0.36) : -el * 0.34;
        const pylonShape = new THREE.Shape();
        pylonShape.moveTo(el * 0.18, 0);
        pylonShape.lineTo(el * 0.08, pH);
        pylonShape.lineTo(backX, pH);
        pylonShape.lineTo(-el * 0.34, 0);
        pylonShape.closePath();
        const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, { depth: 0.024, bevelEnabled: false });
        pylonGeo.translate(0, 0, -0.012);
        const pylon = new THREE.Mesh(pylonGeo, fairingMat);
        pylon.position.set(ex, botY, ez);
        pylon.castShadow = true;
        bodyGroup.add(pylon);
      }

      // Hollow sculpted turbofan cowling
      const cowl = new THREE.Mesh(buildTurbofanCowlGeometry(er, el), engMat);
      cowl.rotation.z = -Math.PI / 2; // +Y lathe intake -> +X forward!
      cowl.position.set(ex, ey, ez);
      cowl.castShadow = true;
      bodyGroup.add(cowl);

      // Polished metallic silver intake lip ring
      const lip = new THREE.Mesh(new THREE.TorusGeometry(er * 0.85, er * 0.064, 10, 24), silverMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(ex + el * 0.49, ey, ez);
      bodyGroup.add(lip);

      // Spinning curved-blade radial titanium fan disc inside deep throat!
      const fan = new THREE.Mesh(new THREE.CircleGeometry(er * 0.78, 22), fanFaceMat);
      fan.rotation.y = Math.PI / 2;
      fan.position.set(ex + el * 0.32, ey, ez);
      bodyGroup.add(fan);
      fans.push(fan);

      // Glossy dark spinner cone inside intake throat
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(er * 0.21, el * 0.20, 12), throatMat);
      spinner.rotation.z = -Math.PI / 2;
      spinner.position.set(ex + el * 0.38, ey, ez);
      bodyGroup.add(spinner);

      // Rear titanium exhaust nozzle + sharp core plug (+ subtle Boeing chevron ring on 787/747-8)
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(er * 0.56, er * 0.68, el * 0.28, 16), titaniumMat);
      nozzle.rotation.z = Math.PI / 2;
      nozzle.position.set(ex - el * 0.48, ey, ez);
      bodyGroup.add(nozzle);

      if (spec.id === 'b789' || spec.id === 'b748') {
        const chevRing = new THREE.Mesh(new THREE.TorusGeometry(er * 0.68, er * 0.025, 6, 16), silverMat);
        chevRing.rotation.y = Math.PI / 2;
        chevRing.position.set(ex - el * 0.41, ey, ez);
        bodyGroup.add(chevRing);
      }

      const corePlug = new THREE.Mesh(new THREE.ConeGeometry(er * 0.26, el * 0.32, 12), throatMat);
      corePlug.rotation.z = Math.PI / 2;
      corePlug.position.set(ex - el * 0.64, ey, ez);
      bodyGroup.add(corePlug);
    }
  }

  // Sleek Tapered 3D Airfoil Vertical Tail Fin + Dorsal Fillet (realistic airliner height!)
  const finH = isProp ? 0.56 : spec.isDoubleDeck ? 0.86 : spec.isWidebody ? 0.72 : spec.size === 'XS' ? 0.42 : 0.54;
  const finC = finH * 0.96;
  const finBack = -finC * 0.40;
  const tailTex = getTailLiveryTexture(airline.iata, airline.tailColor);
  const finGeo = buildSymmetricAirfoilFinGeometry(
    finC,
    finH,
    finBack,
    spec.isWidebody ? 0.055 : 0.044,
    spec.isWidebody ? 0.022 : 0.018
  );

  const finMesh = new THREE.Mesh(
    finGeo,
    new THREE.MeshStandardMaterial({ map: tailTex, roughness: 0.26, metalness: 0.14, envMapIntensity: 0.9 })
  );
  finMesh.position.set(-halfLen * 0.91 - finC * 0.06, fusY + bodyR * 0.22, 0);
  finMesh.castShadow = true;
  bodyGroup.add(finMesh);

  // Smooth forward-sloping dorsal fin fillet blending vertical fin into fuselage spine
  const filletShape = new THREE.Shape();
  filletShape.moveTo(0, 0);
  filletShape.lineTo(finC * 0.85, 0);
  filletShape.lineTo(finC * 0.1, finH * 0.2);
  filletShape.closePath();
  const filletGeo = new THREE.ExtrudeGeometry(filletShape, { depth: 0.028, bevelEnabled: false });
  filletGeo.translate(0, 0, -0.014);
  const fillet = new THREE.Mesh(
    filletGeo,
    new THREE.MeshStandardMaterial({ color: airline.tailColor, roughness: 0.28 })
  );
  fillet.position.set(finMesh.position.x + finC * 0.56, fusY + bodyR * 0.34, 0);
  bodyGroup.add(fillet);

  // Horizontal Stabilizers with tapered 3D airfoil loft & upward dihedral
  const hasTTail = isProp || isBizJet;
  const hsY = hasTTail ? fusY + bodyR * 0.22 + finH - 0.04 : fusY + bodyR * 0.26;
  const hsX = hasTTail ? -halfLen * 0.99 : -halfLen * 0.86;
  const hsDihedral = hasTTail ? -0.02 : 0.08;
  for (const side of [-1, 1] as Array<-1 | 1>) {
    const hsPivot = new THREE.Group();
    hsPivot.position.set(hsX, hsY, 0);
    hsPivot.rotation.x = -hsDihedral * side;
    const hsGeo = buildAirfoilWingGeometry(
      side,
      halfSpan * 0.37,
      0.21,
      -0.15,
      0.4,
      0.06,
      -0.19,
      -0.07,
      -0.23,
      0.095,
      0.06,
      0.0,
      false
    );
    const hs = new THREE.Mesh(hsGeo, wingMat);
    hs.castShadow = true;
    hsPivot.add(hs);
    bodyGroup.add(hsPivot);
  }

  // Detailed Retractable Multi-Wheel 3D Landing Gear
  const gearGroup = new THREE.Group();
  const wheelMat = SHARED_WHEEL_MAT;
  const strutMat = SHARED_STRUT_MAT;
  const wheelR = spec.isWidebody ? 0.072 : 0.054;
  const wheelW = spec.isWidebody ? 0.036 : 0.026;
  const gearBottomY = wheelR;

  // Nose Gear: twin wheels, oleo strut, open nose gear bay door panel
  const noseX = halfLen * 0.62;
  const noseStrutH = fusY - bodyR * 0.7 - gearBottomY;
  const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, Math.max(0.14, noseStrutH), 8), strutMat);
  noseStrut.position.set(noseX, gearBottomY + Math.max(0.14, noseStrutH) * 0.5, 0);
  gearGroup.add(noseStrut);
  gearGroup.add(makeWheelBogie(noseX, gearBottomY, 0, wheelR * 0.82, wheelW * 0.9, false, wheelMat, strutMat));
  const noseDoor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.14), fairingMat);
  noseDoor.position.set(noseX - 0.02, fusY - bodyR * 0.94, 0.085);
  noseDoor.rotation.x = -Math.PI * 0.44;
  gearGroup.add(noseDoor);

  // Main Gear: twin wheels (XS/S/M) or 4-wheel bogie trucks (L/XL) + side brace struts
  const isQuadBogie = Boolean(spec.isWidebody);
  const mainZ = isProp ? bodyR * 0.98 : spec.isWidebody ? halfSpan * 0.19 : bodyR * 1.12;
  const mainX = -len * 0.05;
  const mainStrutH = Math.max(0.14, wingY - gearBottomY);
  for (const side of [-1, 1]) {
    const mz = side * mainZ;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, mainStrutH, 8), strutMat);
    strut.position.set(mainX, gearBottomY + mainStrutH * 0.5, mz);
    gearGroup.add(strut);
    // Diagonal side brace
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, mainStrutH * 0.72, 6), strutMat);
    brace.position.set(mainX, gearBottomY + mainStrutH * 0.55, mz - side * 0.075);
    brace.rotation.x = side * 0.55;
    gearGroup.add(brace);
    gearGroup.add(makeWheelBogie(mainX, gearBottomY, mz, wheelR, wheelW, isQuadBogie, wheelMat, strutMat));
  }
  // Extra center belly bogie on Airbus A380-800
  if (spec.isDoubleDeck) {
    const cStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, mainStrutH, 8), strutMat);
    cStrut.position.set(mainX - 0.12, gearBottomY + mainStrutH * 0.5, 0);
    gearGroup.add(cStrut);
    gearGroup.add(makeWheelBogie(mainX - 0.12, gearBottomY, 0, wheelR, wheelW, true, wheelMat, strutMat));
  }
  bodyGroup.add(gearGroup);

  // Realistic scaled-down lighting & roof antennas/satcom dome
  const strobeMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.024, 8, 8),
    SHARED_WHITE_LIGHT_MAT
  );
  strobeMesh.position.set(-halfLen - bodyR * 0.44, fusY + bodyR * 0.34, 0);
  bodyGroup.add(strobeMesh);

  const topCrown = spec.isDoubleDeck ? bodyR * 1.22 : bodyR;
  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 8, 8),
    SHARED_RED_BEACON_MAT
  );
  beaconMesh.position.set(0.06, fusY + topCrown + 0.018, 0);
  bodyGroup.add(beaconMesh);

  // Subtle VHF blade antenna on top spine
  const vhf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.01), silverMat);
  vhf.position.set(halfLen * 0.36, fusY + topCrown + 0.02, 0);
  vhf.rotation.z = -0.35;
  bodyGroup.add(vhf);

  // Sleek white Satcom Wi-Fi radome on M/L/XL airliners
  if (spec.size === 'M' || spec.size === 'L' || spec.size === 'XL') {
    const sat = new THREE.Mesh(
      new THREE.SphereGeometry(1, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25 })
    );
    sat.scale.set(0.11, 0.032, 0.045);
    sat.position.set(-halfLen * 0.14, fusY + topCrown + 0.012, 0);
    bodyGroup.add(sat);
  }

  // Crisp flush wing-root landing light lenses
  for (const lz of [-bodyR * 0.88, bodyR * 0.88]) {
    const lens = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 8, 8),
      SHARED_WHITE_LIGHT_MAT
    );
    lens.position.set(rootF * 0.90, wingY + 0.005, lz);
    bodyGroup.add(lens);
  }

  // Subtle dusk/night ground light cone (hidden in daylight so no megaphone cone floats ahead!)
  const lightCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 2.2, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.075,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  lightCone.rotation.z = Math.PI / 2 - 0.16;
  lightCone.position.set(halfLen + 0.95, 0.16, 0);
  lightCone.visible = false;
  bodyGroup.add(lightCone);

  return { group, bodyGroup, gearGroup, props, fans, contactShadow, strobeMesh, beaconMesh, lightCone, fusMat, selRing };
}

export function updateAircraftModel(
  rig: AircraftRig,
  f: Flight,
  simTime: number,
  selected: boolean,
  nightFactor: number
): void {
  rig.group.position.set(f.x, f.z, f.y);
  // World heading: +X east = 0, +Z south = +PI/2 -> Three.js rotation.y = -heading
  rig.group.rotation.y = -f.heading;

  // Dynamic pitch & bank attitude
  let targetPitch = 0;
  if (f.state === 'TAKEOFF' && f.z > 0.02) targetPitch = 0.2;
  else if (f.state === 'LANDING' && f.z > 0.7) targetPitch = -0.05; // gentle nose-down final descent
  else if (f.state === 'LANDING' && f.z > 0.02) targetPitch = 0.07; // smooth landing flare
  rig.bodyGroup.rotation.z += (targetPitch - rig.bodyGroup.rotation.z) * 0.12;
  rig.bodyGroup.rotation.x = f.bank;

  // Deploy landing gear on final approach; retract high in holding/climbout
  if (f.state === 'LANDING') {
    rig.gearGroup.visible = f.z < 2.3;
  } else if (f.state === 'APPROACHING') {
    rig.gearGroup.visible = false;
  } else {
    rig.gearGroup.visible = f.z < 0.65;
  }

  // Spin turboprops & curved turbofan blades (fast in flight/taxi, slow idle while parked)
  for (const p of rig.props) {
    p.rotation.x = f.propAngle;
  }
  const fanRate = f.state === 'SERVICING' ? 1.8 : 18.0;
  for (const fan of rig.fans) {
    fan.rotation.z = simTime * fanRate;
  }

  // Anchor ground AO contact shadow smoothly (fade out with altitude & night)
  const altFade = Math.max(0, 1 - f.z * 0.28);
  const nightFade = 1 - smoothstep(0.3, 0.9, nightFactor) * 0.65;
  rig.contactShadow.position.y = -f.z + 0.036;
  rig.contactShadow.visible = altFade > 0.05;
  (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.56 * altFade * nightFade;

  // Flashing beacons
  rig.strobeMesh.visible = Math.sin(simTime * 8.5 + f.x * 0.4) > 0.72;
  rig.beaconMesh.visible = Math.sin(simTime * 5 + f.y) > 0.4;

  // Subtle ground/flare light cone fading smoothly at dusk/night
  const lightsOn =
    f.state === 'LANDING' || f.state === 'TAKEOFF' || f.state === 'TAXI_IN' || f.state === 'TAXI_OUT';
  const coneGlow = smoothstep(0.28, 0.75, nightFactor);
  rig.lightCone.visible = lightsOn && coneGlow > 0.01 && f.z < 1.2;
  (rig.lightCone.material as THREE.MeshBasicMaterial).opacity = coneGlow * 0.085;

  // Warm individual cabin window & subtle cockpit glow fading smoothly at dusk/night
  const winGlow = smoothstep(0.10, 0.68, nightFactor);
  rig.fusMat.emissiveIntensity = winGlow * 1.15;

  // Only show ground selection ring when on/near the ground (no mid-air ring!)
  rig.selRing.visible = selected && f.z < 0.35;
  if (rig.selRing.visible) {
    const pulse = 1 + 0.06 * Math.sin(simTime * 5);
    rig.selRing.scale.set(pulse, pulse, 1);
  }
}

export function createVehicleModel(v: Vehicle): VehicleRig {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const headlightMats: THREE.MeshBasicMaterial[] = [];
  let liftBox: THREE.Group | undefined;
  let carts: THREE.Group[] | undefined;

  // Soft oval AO contact shadow grounding service vehicle on concrete apron
  const aoLen = v.type === 'bus' ? 1.45 : v.type === 'baggage' ? 2.1 : 1.05;
  const aoWid = v.type === 'bus' ? 0.66 : 0.54;
  const ao = new THREE.Mesh(
    new THREE.PlaneGeometry(aoLen, aoWid),
    new THREE.MeshBasicMaterial({
      map: getVehicleContactShadowTexture(),
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  ao.rotation.x = -Math.PI / 2;
  ao.position.set(v.type === 'baggage' ? -0.45 : 0, 0.032, 0);
  group.add(ao);

  const wheelMat = SHARED_VEH_WHEEL_MAT;
  const addWheels = (positions: Array<[number, number]>, r = 0.075) => {
    for (const [wx, wz] of positions) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.05, 8), wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, r, wz);
      group.add(w);
    }
  };

  if (v.type === 'bus') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.34, 0.42),
      new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.32, metalness: 0.2 })
    );
    body.position.y = 0.23;
    body.castShadow = true;
    group.add(body);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.07, 0.08, 0.43),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
    );
    roof.position.y = 0.4;
    group.add(roof);

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.14, 0.435),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.7 })
    );
    glass.position.y = 0.27;
    group.add(glass);

    addWheels([
      [0.34, 0.21],
      [0.34, -0.21],
      [-0.34, 0.21],
      [-0.34, -0.21],
    ]);
  } else if (v.type === 'baggage') {
    const tractor = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.22, 0.28),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.38 })
    );
    tractor.position.y = 0.16;
    tractor.castShadow = true;
    group.add(tractor);
    addWheels([
      [0.14, 0.14],
      [0.14, -0.14],
      [-0.14, 0.14],
      [-0.14, -0.14],
    ], 0.06);

    // 2 articulated baggage carts loaded with colorful 3D suitcases!
    carts = [];
    const bagPalette = ['#ef4444', '#3b82f6', '#10b981', '#a855f7', '#f97316'];
    for (let i = 1; i <= 2; i++) {
      const cart = new THREE.Group();
      cart.position.x = -0.46 * i;
      const bed = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.07, 0.26),
        new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5 })
      );
      bed.position.y = 0.09;
      bed.castShadow = true;
      cart.add(bed);
      for (let b = 0; b < 3; b++) {
        const bag = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.1, 0.12),
          new THREE.MeshStandardMaterial({ color: bagPalette[(i * 2 + b) % bagPalette.length], roughness: 0.55 })
        );
        bag.position.set((b - 1) * 0.1, 0.17, ((b % 2) - 0.5) * 0.06);
        bag.castShadow = true;
        cart.add(bag);
      }
      group.add(cart);
      carts.push(cart);
    }
  } else if (v.type === 'fuel') {
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.26, 0.3),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35 })
    );
    cab.position.set(0.26, 0.19, 0);
    cab.castShadow = true;
    group.add(cab);

    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.56, 14),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.28, metalness: 0.25 })
    );
    tank.rotation.z = Math.PI / 2;
    tank.position.set(-0.18, 0.22, 0);
    tank.castShadow = true;
    group.add(tank);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.165, 0.165, 0.1, 14),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
    );
    band.rotation.z = Math.PI / 2;
    band.position.set(-0.18, 0.22, 0);
    group.add(band);

    addWheels([
      [0.26, 0.16],
      [0.26, -0.16],
      [-0.24, 0.16],
      [-0.24, -0.16],
    ]);
  } else if (v.type === 'catering') {
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.1, 0.3),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 })
    );
    chassis.position.y = 0.1;
    chassis.castShadow = true;
    group.add(chassis);

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.24, 0.28),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35 })
    );
    cab.position.set(0.24, 0.22, 0);
    cab.castShadow = true;
    group.add(cab);

    liftBox = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.34, 0.34),
      new THREE.MeshStandardMaterial({ color: '#7c3aed', roughness: 0.36 })
    );
    box.position.set(-0.08, 0.34, 0);
    box.castShadow = true;
    liftBox.add(box);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(0.57, 0.05, 0.35),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
    );
    roof.position.set(-0.08, 0.51, 0);
    liftBox.add(roof);
    group.add(liftBox);

    addWheels([
      [0.24, 0.16],
      [0.24, -0.16],
      [-0.22, 0.16],
      [-0.22, -0.16],
    ]);
  } else {
    // Low-profile yellow Pushback Tug
    const tug = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.19, 0.36),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.38 })
    );
    tug.position.y = 0.14;
    tug.castShadow = true;
    group.add(tug);

    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.07, 0.38),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 })
    );
    bumper.position.y = 0.08;
    group.add(bumper);

    addWheels([
      [0.16, 0.19],
      [0.16, -0.19],
      [-0.16, 0.19],
      [-0.16, -0.19],
    ], 0.08);
  }

  // Headlights
  for (const side of [-0.12, 0.12]) {
    const hlMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), hlMat);
    hl.position.set(v.type === 'bus' ? 0.53 : 0.36, 0.15, side);
    group.add(hl);
    headlightMats.push(hlMat);
  }

  // Amber blinking beacon
  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 8, 8),
    SHARED_VEH_AMBER_MAT
  );
  beaconMesh.position.set(0, v.type === 'bus' ? 0.47 : v.type === 'catering' ? 0.56 : 0.36, 0);
  beaconMesh.visible = false;
  group.add(beaconMesh);

  return { group, beaconMesh, liftBox, headlightMats, carts };
}

export function updateVehicleModel(
  rig: VehicleRig,
  v: Vehicle,
  simTime: number,
  nightFactor: number
): void {
  rig.group.position.set(v.x, 0, v.y);
  rig.group.rotation.y = -v.heading;

  const active = v.state === 'to_stand' || v.state === 'working';
  rig.beaconMesh.visible = active && Math.sin(simTime * 9 + v.homeIndex) > 0.1;

  if (rig.liftBox) {
    const targetY = v.state === 'working' ? 0.24 : 0;
    rig.liftBox.position.y += (targetY - rig.liftBox.position.y) * 0.08;
  }

  for (const m of rig.headlightMats) {
    m.visible = nightFactor > 0.28 || v.state === 'to_stand';
  }
}
