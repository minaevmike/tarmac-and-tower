import * as THREE from 'three';
import { AIRCRAFT_SPECS, AIRLINE_MAP } from './data';
import { getFuselageLiveryTextures, getTailLiveryTexture } from './threeTextures';
import type { AircraftSpec, Flight, Vehicle } from './types';

export interface AircraftRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  gearGroup: THREE.Group;
  props: THREE.Group[];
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

function makeWingShape(rootF: number, rootB: number, tipF: number, tipB: number, halfSpan: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(rootF, 0);
  s.lineTo(tipF, halfSpan);
  s.lineTo(tipB, halfSpan * 0.98);
  s.lineTo(rootB, 0);
  s.closePath();
  return s;
}

/**
 * Realistic cranked Yehudi trailing-edge swept jet wing shape.
 * Shape lies in XY plane (+X = forward/nose, +Y = outward span).
 */
function makeCrankedWingShape(
  rootF: number,
  rootB: number,
  kinkSpanFrac: number,
  kinkF: number,
  kinkB: number,
  tipF: number,
  tipB: number,
  halfSpan: number
): THREE.Shape {
  const ky = halfSpan * kinkSpanFrac;
  const s = new THREE.Shape();
  s.moveTo(rootF, 0);
  s.lineTo(kinkF, ky);
  s.lineTo(tipF, halfSpan);
  s.lineTo(tipB, halfSpan * 0.99);
  s.lineTo(kinkB, ky);
  s.lineTo(rootB, 0);
  s.closePath();
  return s;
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

    if (t < 0.30) {
      // Upswept tailcone: belly sweeps sharply upward while crown tapers gently
      const u = t / 0.30;
      const topBase = spec.isDoubleDeck ? 1.24 : 1.0;
      const botBase = spec.isDoubleDeck ? -1.06 : -1.0;
      const tailTopEnd = 0.50;
      const tailBotEnd = 0.18;
      yTop = bodyR * (tailTopEnd + (topBase - tailTopEnd) * Math.pow(u, 0.48));
      yBot = bodyR * (tailBotEnd + (botBase - tailBotEnd) * Math.pow(u, 0.86));
      rz = bodyR * Math.max(0.11, 0.15 + 0.85 * Math.pow(u, 0.64));
    } else if (t > 0.80) {
      // Rounded slightly drooped airliner radome nose
      const u = (t - 0.80) / 0.20;
      const rad = Math.sqrt(Math.max(0.0004, 1 - Math.pow(u, 2.08)));
      const droop = -0.15 * bodyR * Math.pow(u, 1.25);
      const topBase = spec.isDoubleDeck ? 1.24 : 1.0;
      const botBase = spec.isDoubleDeck ? -1.06 : -1.0;
      const mid0 = (topBase + botBase) * 0.5 * bodyR;
      const ry0 = (topBase - botBase) * 0.5 * bodyR;
      // Slightly fuller cheek/brow tapering into radome
      const cy = mid0 + droop;
      yTop = cy + ry0 * rad;
      yBot = cy - ry0 * rad;
      rz = bodyR * Math.max(0.02, rad);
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

export function createAircraftModel(f: Flight): AircraftRig {
  const spec = AIRCRAFT_SPECS[f.aircraftId];
  const airline = AIRLINE_MAP[f.airlineIata];
  const isProp = spec.engine === 'turboprop';
  const isBizJet = Boolean(spec.isRearEngine);

  const group = new THREE.Group();
  group.rotation.order = 'YXZ';

  // Selection ring resting flat on ground (outside bodyGroup pitch)
  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(spec.length * 0.84, spec.length * 0.91, 44),
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    })
  );
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.04;
  selRing.visible = false;
  group.add(selRing);

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  // Sleek realistic airliner proportions (longer fuselage & higher-aspect-ratio wings)
  const len = spec.length * 1.32;
  const halfLen = len * 0.5;
  const halfSpan = spec.wingSpan * 0.72;
  const bodyR = spec.isDoubleDeck
    ? 0.275
    : spec.isWidebody
      ? 0.235
      : spec.size === 'M'
        ? 0.176
        : spec.size === 'XS'
          ? 0.118
          : 0.142;
  const gearH = spec.isWidebody ? 0.24 : spec.size === 'M' ? 0.19 : 0.16;
  const fusY = bodyR + gearH;

  // High-res painted airline fuselage livery + emissive individual cabin windows
  const livery = getFuselageLiveryTextures(airline.iata, spec, Boolean(f.isCargo));
  const fusMat = new THREE.MeshStandardMaterial({
    map: livery.map,
    emissive: new THREE.Color('#ffe8a3'),
    emissiveMap: livery.emissiveMap,
    emissiveIntensity: 0,
    roughness: 0.24,
    metalness: 0.16,
  });

  const wingMat = new THREE.MeshStandardMaterial({
    color: airline.iata === 'D0' ? '#facc15' : '#e5e7eb',
    roughness: 0.3,
    metalness: 0.26,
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
  const silverMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.16,
    metalness: 0.88,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    roughness: 0.28,
    metalness: 0.8,
  });
  const throatMat = new THREE.MeshStandardMaterial({
    color: '#090d16',
    roughness: 0.55,
    metalness: 0.4,
  });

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

  // Subtle sculpted wing-root belly fairing on low-wing jets
  const wingY = isProp ? fusY + bodyR * 0.72 : fusY - bodyR * 0.44;
  if (!isProp) {
    const fairing = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), fairingMat);
    fairing.scale.set(len * 0.21, bodyR * 0.58, bodyR * (spec.isWidebody ? 1.18 : 1.08));
    fairing.position.set(-len * 0.02, fusY - bodyR * 0.62, 0);
    fairing.castShadow = true;
    bodyGroup.add(fairing);
  }

  // Realistic Cranked Yehudi Swept Wings (Jets) or High Tapered Wings (Turboprops)
  const dihedral = isProp ? 0.032 : spec.isWidebody ? 0.085 : 0.07;
  const rootF = isProp ? halfLen * 0.20 : halfLen * 0.26;
  const rootB = isProp ? -halfLen * 0.16 : -halfLen * 0.28;
  const kinkFrac = 0.34;
  const kinkF = isProp ? halfLen * 0.15 : halfLen * 0.04;
  const kinkB = isProp ? -halfLen * 0.15 : -halfLen * 0.28;
  const tipF = isProp ? halfLen * 0.08 : -halfLen * 0.31;
  const tipB = isProp ? -halfLen * 0.13 : -halfLen * 0.48;

  const wingShape = isProp
    ? makeWingShape(rootF, rootB, tipF, tipB, halfSpan)
    : makeCrankedWingShape(rootF, rootB, kinkFrac, kinkF, kinkB, tipF, tipB, halfSpan);
  const wingThick = spec.isWidebody ? 0.048 : 0.036;
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: wingThick,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  wingGeo.translate(0, 0, -wingThick * 0.5);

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
  const wlMat = new THREE.MeshStandardMaterial({ color: wlColor, roughness: 0.28, metalness: 0.18 });
  const isRakedTip = spec.id === 'b789' || spec.id === 'b748';
  const isA350Curved = spec.id === 'a359';

  for (const side of [-1, 1]) {
    // Pivot at wing root so dihedral rotates wing, flap canoes, winglet & nav light together!
    const wingPivot = new THREE.Group();
    wingPivot.position.set(0, wingY, 0);
    wingPivot.rotation.x = -dihedral * side;
    bodyGroup.add(wingPivot);

    const wMesh = new THREE.Mesh(wingGeo, wingMat);
    wMesh.rotation.x = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    wingPivot.add(wMesh);

    // Aerodynamic flap track fairing canoes under swept jet wings
    if (!isProp && !isBizJet) {
      const fStations = spec.isWidebody ? [0.28, 0.48, 0.68, 0.84] : [0.30, 0.52, 0.72];
      for (const yf of fStations) {
        const fx = wingTrailingEdgeX(yf, rootB, kinkFrac, kinkB, tipB);
        const canoe = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), wingMat);
        canoe.scale.set(0.16 * (spec.isWidebody ? 1.25 : 0.9), 0.032, 0.028);
        canoe.position.set(fx - 0.04, -wingThick * 0.62, side * halfSpan * yf);
        wingPivot.add(canoe);
      }
    }

    // Model-specific wingtips
    const tipMidX = (tipF + tipB) * 0.5;
    if (!isProp) {
      if (isRakedTip) {
        // Sleek swept-back raked wingtip extension (Boeing 787-9 / 747-8i)
        const rakedShape = new THREE.Shape();
        rakedShape.moveTo(tipF, 0);
        rakedShape.lineTo(tipF - 0.28, halfSpan * 0.11);
        rakedShape.lineTo(tipB - 0.16, halfSpan * 0.10);
        rakedShape.lineTo(tipB, 0);
        rakedShape.closePath();
        const rakedGeo = new THREE.ExtrudeGeometry(rakedShape, { depth: 0.026, bevelEnabled: false });
        rakedGeo.translate(0, 0, -0.013);
        const raked = new THREE.Mesh(rakedGeo, wingMat);
        raked.rotation.x = (side === 1 ? Math.PI / 2 : -Math.PI / 2) - side * 0.14;
        raked.position.set(0, 0.01, side * (halfSpan * 0.985));
        raked.castShadow = true;
        wingPivot.add(raked);
      } else if (isA350Curved) {
        // Graceful curved Airbus A350 scimitar blended winglet
        const wlShape = new THREE.Shape();
        wlShape.moveTo(0.14, 0);
        wlShape.quadraticCurveTo(0.02, 0.18, -0.18, 0.34);
        wlShape.lineTo(-0.24, 0.32);
        wlShape.quadraticCurveTo(-0.1, 0.15, -0.04, 0);
        wlShape.closePath();
        const wlGeo = new THREE.ExtrudeGeometry(wlShape, { depth: 0.024, bevelEnabled: false });
        wlGeo.translate(0, 0, -0.012);
        const wl = new THREE.Mesh(wlGeo, wlMat);
        wl.position.set(tipMidX, 0.01, side * halfSpan * 0.99);
        wl.rotation.x = side * 0.26;
        wl.castShadow = true;
        wingPivot.add(wl);
      } else {
        // Crisp canted sharklet / blended winglet (A320neo, B737-800, E190, A380, PC-24)
        const wlH = spec.size === 'XS' ? 0.16 : spec.isWidebody ? 0.30 : 0.23;
        const wlShape = new THREE.Shape();
        wlShape.moveTo(0.11, 0);
        wlShape.lineTo(-0.08, wlH);
        wlShape.lineTo(-0.17, wlH * 0.95);
        wlShape.lineTo(-0.07, 0);
        wlShape.closePath();
        const wlGeo = new THREE.ExtrudeGeometry(wlShape, { depth: 0.022, bevelEnabled: false });
        wlGeo.translate(0, 0, -0.011);
        const wl = new THREE.Mesh(wlGeo, wlMat);
        wl.position.set(tipMidX, 0.01, side * halfSpan * 0.985);
        wl.rotation.x = side * 0.18;
        wl.castShadow = true;
        wingPivot.add(wl);
      }
    }

    // Wingtip Navigation Light (red port = -Z, green starboard = +Z)
    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 8, 8),
      new THREE.MeshBasicMaterial({ color: side === -1 ? '#ef4444' : '#22c55e' })
    );
    nav.position.set(isRakedTip ? tipF - 0.26 : tipF, 0.02, side * (isRakedTip ? halfSpan * 1.09 : halfSpan));
    wingPivot.add(nav);
  }

  // Engines: Swept Pylons + Hollow Metallic Turbofans (2/4) or 6-Blade Turboprops!
  const props: THREE.Group[] = [];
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
  const engMat = new THREE.MeshStandardMaterial({ color: engColor, roughness: 0.26, metalness: 0.28 });

  const engineMounts: Array<{ ex: number; ey: number; ez: number; er: number; el: number; side: number; outboard?: boolean }> = [];
  if (isBizJet) {
    // Twin aft fuselage pods (Pilatus PC-24 / Citation XLS+)
    for (const side of [-1, 1]) {
      engineMounts.push({
        ex: -halfLen * 0.50,
        ey: fusY + bodyR * 0.24,
        ez: side * (bodyR + 0.105),
        er: 0.072,
        el: 0.36,
        side,
      });
    }
  } else if (spec.engineCount === 4) {
    // Quad-jets (Airbus A380-800 / Boeing 747-8i)
    for (const side of [-1, 1]) {
      const inboardZ = halfSpan * 0.31;
      const outZ = halfSpan * 0.60;
      engineMounts.push({
        ex: halfLen * 0.08,
        ey: wingY + Math.sin(dihedral) * inboardZ - 0.19,
        ez: side * inboardZ,
        er: 0.132,
        el: 0.50,
        side,
      });
      engineMounts.push({
        ex: -halfLen * 0.07,
        ey: wingY + Math.sin(dihedral) * outZ - 0.165,
        ez: side * outZ,
        er: 0.118,
        el: 0.44,
        side,
        outboard: true,
      });
    }
  } else {
    for (const side of [-1, 1]) {
      const ezAbs = halfSpan * (isProp ? 0.35 : 0.34);
      const wingLocalY = wingY + Math.sin(dihedral) * ezAbs;
      engineMounts.push({
        ex: isProp ? halfLen * 0.11 : halfLen * 0.05,
        ey: isProp ? wingLocalY - 0.065 : wingLocalY - (spec.isWidebody ? 0.21 : 0.175),
        ez: side * ezAbs,
        er: isProp ? 0.074 : spec.isWidebody ? 0.155 : 0.118,
        el: isProp ? 0.46 : spec.isWidebody ? 0.54 : 0.42,
        side,
      });
    }
  }

  for (const { ex, ey, ez, er, el, side } of engineMounts) {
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
      // Swept engine mounting pylon (stops cleanly flush INSIDE wing underside — no poke-through!)
      if (isBizJet) {
        const stub = new THREE.Mesh(new THREE.BoxGeometry(el * 0.52, 0.04, 0.14), wingMat);
        stub.position.set(ex - 0.01, ey - 0.01, ez - side * 0.08);
        bodyGroup.add(stub);
      } else {
        const wingLocalY = wingY + Math.sin(dihedral) * Math.abs(ez);
        const topY = wingLocalY - wingThick * 0.15;
        const botY = ey + er * 0.62;
        const pH = Math.max(0.06, topY - botY);
        const pylonShape = new THREE.Shape();
        pylonShape.moveTo(el * 0.24, 0);
        pylonShape.lineTo(el * 0.36, pH);
        pylonShape.lineTo(-el * 0.32, pH);
        pylonShape.lineTo(-el * 0.36, 0);
        pylonShape.closePath();
        const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, { depth: 0.036, bevelEnabled: false });
        pylonGeo.translate(0, 0, -0.018);
        const pylon = new THREE.Mesh(pylonGeo, wingMat);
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
      const lip = new THREE.Mesh(new THREE.TorusGeometry(er * 0.85, er * 0.068, 10, 22), silverMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(ex + el * 0.49, ey, ez);
      bodyGroup.add(lip);

      // Recessed dark fan face inside the throat
      const fan = new THREE.Mesh(new THREE.CircleGeometry(er * 0.77, 18), throatMat);
      fan.rotation.y = Math.PI / 2;
      fan.position.set(ex + el * 0.30, ey, ez);
      bodyGroup.add(fan);

      // Cone spinner inside intake throat
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(er * 0.24, el * 0.22, 12), titaniumMat);
      spinner.rotation.z = -Math.PI / 2;
      spinner.position.set(ex + el * 0.35, ey, ez);
      bodyGroup.add(spinner);

      // Rear titanium exhaust nozzle + sharp tailcone core plug
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(er * 0.56, er * 0.68, el * 0.28, 16), titaniumMat);
      nozzle.rotation.z = Math.PI / 2;
      nozzle.position.set(ex - el * 0.48, ey, ez);
      bodyGroup.add(nozzle);

      const corePlug = new THREE.Mesh(new THREE.ConeGeometry(er * 0.28, el * 0.34, 12), throatMat);
      corePlug.rotation.z = Math.PI / 2;
      corePlug.position.set(ex - el * 0.64, ey, ez);
      bodyGroup.add(corePlug);
    }
  }

  // Swept 3D Vertical Tail Fin + Forward Dorsal Fin Fillet (sleek real-world proportions!)
  const finH = isProp ? 0.72 : spec.isDoubleDeck ? 1.06 : spec.isWidebody ? 0.90 : spec.size === 'XS' ? 0.54 : 0.72;
  const finC = isProp ? 0.54 : spec.isDoubleDeck ? 0.98 : spec.isWidebody ? 0.84 : spec.size === 'XS' ? 0.46 : 0.62;
  const finBack = -finC * 0.42;
  const tailTex = getTailLiveryTexture(airline.iata, airline.tailColor);
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(finC, 0);
  finShape.lineTo(finC * 0.18, finH);
  finShape.lineTo(finBack, finH * 0.94);
  finShape.closePath();

  const finDepth = spec.isWidebody ? 0.052 : 0.04;
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: finDepth,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  finGeo.translate(0, 0, -finDepth * 0.5);
  const posAttr = finGeo.attributes.position;
  const uvAttr = finGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const u = (posAttr.getX(i) - finBack) / (finC - finBack);
    const v = posAttr.getY(i) / finH;
    uvAttr.setXY(i, u, v);
  }
  uvAttr.needsUpdate = true;

  const finMesh = new THREE.Mesh(
    finGeo,
    new THREE.MeshStandardMaterial({ map: tailTex, roughness: 0.3, metalness: 0.12 })
  );
  finMesh.position.set(-halfLen * 0.92 - finC * 0.06, fusY + bodyR * 0.24, 0);
  finMesh.castShadow = true;
  bodyGroup.add(finMesh);

  // Smooth forward-sloping dorsal fin fillet blending vertical fin into fuselage spine
  const filletShape = new THREE.Shape();
  filletShape.moveTo(0, 0);
  filletShape.lineTo(finC * 0.98, 0);
  filletShape.lineTo(finC * 0.14, finH * 0.22);
  filletShape.closePath();
  const filletGeo = new THREE.ExtrudeGeometry(filletShape, { depth: finDepth * 0.84, bevelEnabled: false });
  filletGeo.translate(0, 0, -finDepth * 0.42);
  const fillet = new THREE.Mesh(
    filletGeo,
    new THREE.MeshStandardMaterial({ color: airline.tailColor, roughness: 0.3 })
  );
  fillet.position.set(finMesh.position.x + finC * 0.52, fusY + bodyR * 0.36, 0);
  bodyGroup.add(fillet);

  // Horizontal Stabilizers with realistic upward dihedral (T-tail on turboprops & XS rear-engine jets!)
  const hasTTail = isProp || isBizJet;
  const hsY = hasTTail ? fusY + bodyR * 0.24 + finH - 0.04 : fusY + bodyR * 0.28;
  const hsX = hasTTail ? -halfLen * 0.99 : -halfLen * 0.86;
  const hsShape = makeWingShape(0.24, -0.18, -0.07, -0.25, halfSpan * 0.39);
  const hsGeo = new THREE.ExtrudeGeometry(hsShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1,
  });
  hsGeo.translate(0, 0, -0.016);
  const hsDihedral = hasTTail ? -0.02 : 0.085;
  for (const side of [-1, 1]) {
    const hsPivot = new THREE.Group();
    hsPivot.position.set(hsX, hsY, 0);
    hsPivot.rotation.x = -hsDihedral * side;
    const hs = new THREE.Mesh(hsGeo, wingMat);
    hs.rotation.x = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    hs.castShadow = true;
    hsPivot.add(hs);
    bodyGroup.add(hsPivot);
  }

  // Detailed Retractable Multi-Wheel 3D Landing Gear
  const gearGroup = new THREE.Group();
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.88 });
  const strutMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.78, roughness: 0.22 });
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

  // Blinking White Tail Strobe & Red Top Anti-Collision Beacon
  const strobeMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.048, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#ffffff' })
  );
  strobeMesh.position.set(-halfLen - bodyR * 0.44, fusY + bodyR * 0.34, 0);
  bodyGroup.add(strobeMesh);

  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.044, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#ef4444' })
  );
  const topCrown = spec.isDoubleDeck ? bodyR * 1.24 : bodyR;
  beaconMesh.position.set(0.08, fusY + topCrown + 0.035, 0);
  bodyGroup.add(beaconMesh);

  // Crisp wing-root landing light lenses
  for (const lz of [-bodyR * 0.92, bodyR * 0.92]) {
    const lens = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    lens.position.set(rootF * 0.85, wingY + 0.01, lz);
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

  return { group, bodyGroup, gearGroup, props, strobeMesh, beaconMesh, lightCone, fusMat, selRing };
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

  // Spin turboprops
  for (const p of rig.props) {
    p.rotation.x = f.propAngle;
  }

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

  const wheelMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 });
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
    new THREE.MeshBasicMaterial({ color: '#fbbf24' })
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
