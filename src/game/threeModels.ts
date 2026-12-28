import * as THREE from 'three';
import { AIRCRAFT_SPECS, AIRLINE_MAP } from './data';
import { getTailLiveryTexture } from './threeTextures';
import type { Flight, Vehicle } from './types';

export interface AircraftRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  gearGroup: THREE.Group;
  props: THREE.Group[];
  strobeMesh: THREE.Mesh;
  beaconMesh: THREE.Mesh;
  lightCone: THREE.Mesh;
  windowMat: THREE.MeshStandardMaterial;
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

export function createAircraftModel(f: Flight): AircraftRig {
  const spec = AIRCRAFT_SPECS[f.aircraftId];
  const airline = AIRLINE_MAP[f.airlineIata];
  const isProp = spec.engine === 'turboprop';

  const group = new THREE.Group();
  group.rotation.order = 'YXZ';

  // Selection ring resting flat on ground (outside bodyGroup pitch)
  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(spec.length * 0.72, spec.length * 0.84, 36),
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    })
  );
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.04;
  selRing.visible = false;
  group.add(selRing);

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const scale = 1.08;
  const len = spec.length * scale;
  const halfLen = len * 0.5;
  const halfSpan = spec.wingSpan * 0.62 * scale;
  const bodyR = (spec.isWidebody ? 0.25 : spec.size === 'M' ? 0.2 : 0.16) * scale;
  const fusY = bodyR + 0.18; // gear clearance

  const fusColor =
    airline.iata === 'KL'
      ? '#00a1de'
      : airline.iata === 'D0'
        ? '#ffd000'
        : '#f8fafc';
  const bellyColor =
    airline.iata === 'OS'
      ? '#d91f26'
      : airline.iata === 'BA'
        ? '#0f2d6b'
        : airline.iata === 'HV'
          ? '#00b159'
          : airline.iata === 'LH'
            ? '#05164d'
            : airline.iata === 'U2'
              ? '#ff6600'
              : airline.iata === 'D0'
                ? '#eab308'
                : '#cbd5e1';

  const fusMat = new THREE.MeshStandardMaterial({
    color: fusColor,
    roughness: 0.28,
    metalness: 0.18,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.34,
    metalness: 0.22,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: bellyColor,
    roughness: 0.32,
    metalness: 0.16,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.16,
    metalness: 0.72,
  });

  // Main cylindrical fuselage along local +X
  const cylLen = len * 0.66;
  const fusCyl = new THREE.Mesh(new THREE.CylinderGeometry(bodyR, bodyR, cylLen, 18), fusMat);
  fusCyl.rotation.z = Math.PI / 2;
  fusCyl.position.y = fusY;
  fusCyl.castShadow = true;
  fusCyl.receiveShadow = true;
  bodyGroup.add(fusCyl);

  // Carrier cheatline / belly stripe
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(bodyR * 1.015, bodyR * 1.015, cylLen * 0.88, 18, 1, false, Math.PI * 0.6, Math.PI * 0.8),
    bellyMat
  );
  stripe.rotation.z = Math.PI / 2;
  stripe.position.set(-0.04, fusY - 0.01, 0);
  bodyGroup.add(stripe);

  // Rounded aerodynamic nose cone
  const nose = new THREE.Mesh(new THREE.SphereGeometry(bodyR, 16, 12), fusMat);
  nose.scale.set(1.55, 0.96, 0.96);
  nose.position.set(cylLen * 0.5, fusY - 0.015, 0);
  nose.castShadow = true;
  bodyGroup.add(nose);

  // Tapered tail cone
  const tailCone = new THREE.Mesh(new THREE.CylinderGeometry(bodyR * 0.26, bodyR, len * 0.34, 14), fusMat);
  tailCone.rotation.z = Math.PI / 2;
  tailCone.position.set(-cylLen * 0.5 - len * 0.16, fusY + bodyR * 0.12, 0);
  tailCone.castShadow = true;
  bodyGroup.add(tailCone);

  // Sleek recessed cockpit windshield visor fitted smoothly to nose contour
  const cockpit = new THREE.Mesh(
    new THREE.SphereGeometry(bodyR * 0.92, 12, 8, 0, Math.PI * 2, 0.48, 0.34),
    darkMat
  );
  cockpit.scale.set(1.42, 0.98, 0.98);
  cockpit.rotation.z = -Math.PI * 0.42;
  cockpit.position.set(cylLen * 0.5 + bodyR * 0.14, fusY + bodyR * 0.02, 0);
  bodyGroup.add(cockpit);

  // Cabin window strips (warm emissive at night!)
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    emissive: '#fde68a',
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  if (!f.isCargo) {
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(cylLen * 0.82, bodyR * 0.14, 0.02), windowMat);
      strip.position.set(0.02, fusY + bodyR * 0.2, side * (bodyR * 0.97));
      bodyGroup.add(strip);
    }
  }

  // Extruded 3D Wings (left & right)
  const wingY = isProp ? fusY + bodyR * 0.72 : fusY - bodyR * 0.24;
  const wingShape = isProp
    ? makeWingShape(halfLen * 0.22, -halfLen * 0.18, halfLen * 0.12, -halfLen * 0.16, halfSpan)
    : makeWingShape(halfLen * 0.22, -halfLen * 0.22, -halfLen * 0.24, -halfLen * 0.42, halfSpan);
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  wingGeo.translate(0, 0, -0.0275);

  for (const side of [-1, 1]) {
    const wMesh = new THREE.Mesh(wingGeo, wingMat);
    // Rotate shape from XY plane to XZ horizontal plane
    wMesh.rotation.x = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    wMesh.position.y = wingY;
    // Slight realistic dihedral upward angle
    wMesh.rotation.z = side === 1 ? 0.0 : 0.0;
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    bodyGroup.add(wMesh);

    // Upturned Winglet for jets
    if (!isProp) {
      const wlColor = airline.iata === 'U2' ? '#ff6600' : airline.tailColor;
      const wl = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.24, 0.03),
        new THREE.MeshStandardMaterial({ color: wlColor, roughness: 0.3 })
      );
      wl.position.set(-halfLen * 0.33, wingY + 0.12, side * halfSpan);
      wl.rotation.z = -0.35;
      wl.castShadow = true;
      bodyGroup.add(wl);
    }

    // Wingtip Nav Light (red port = -Z, green starboard = +Z)
    const tipZ = side * halfSpan;
    const tipX = isProp ? 0 : -halfLen * 0.29;
    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 8, 8),
      new THREE.MeshBasicMaterial({ color: side === -1 ? '#ef4444' : '#22c55e' })
    );
    nav.position.set(tipX, wingY + 0.03, tipZ);
    bodyGroup.add(nav);
  }

  // Engines & Spinning 3D Propellers
  const props: THREE.Group[] = [];
  const engColor =
    airline.iata === 'OS'
      ? '#d91f26'
      : airline.iata === 'U2'
        ? '#ff6600'
        : airline.iata === 'HV'
          ? '#00b159'
          : airline.iata === 'D0'
            ? '#eab308'
            : '#e2e8f0';
  const engMat = new THREE.MeshStandardMaterial({ color: engColor, roughness: 0.3, metalness: 0.3 });

  for (const side of [-1, 1]) {
    const ez = side * halfSpan * (isProp ? 0.36 : 0.34);
    const ex = isProp ? halfLen * 0.09 : halfLen * 0.02;
    const ey = isProp ? wingY - 0.07 : wingY - 0.15;
    const er = isProp ? 0.07 : spec.isWidebody ? 0.13 : 0.1;
    const el = isProp ? 0.36 : spec.isWidebody ? 0.42 : 0.32;

    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(er * 0.84, er, el, 14), engMat);
    nacelle.rotation.z = Math.PI / 2;
    nacelle.position.set(ex, ey, ez);
    nacelle.castShadow = true;
    bodyGroup.add(nacelle);

    const intake = new THREE.Mesh(
      new THREE.CylinderGeometry(er * 0.85, er * 0.85, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.3 })
    );
    intake.rotation.z = Math.PI / 2;
    intake.position.set(ex + el * 0.5, ey, ez);
    bodyGroup.add(intake);

    if (isProp) {
      const propGroup = new THREE.Group();
      propGroup.position.set(ex + el * 0.54, ey, ez);
      const bladeMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 });
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.38, 0.045), bladeMat);
        blade.rotation.x = (b * Math.PI) / 2;
        propGroup.add(blade);
      }
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.21, 16),
        new THREE.MeshBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.22, side: THREE.DoubleSide })
      );
      disc.rotation.y = Math.PI / 2;
      propGroup.add(disc);
      bodyGroup.add(propGroup);
      props.push(propGroup);
    }
  }

  // Swept 3D Vertical Tail Fin with Carrier Livery Texture
  const finH = isProp ? 0.82 : spec.isWidebody ? 1.05 : 0.84;
  const tailTex = getTailLiveryTexture(airline.iata, airline.tailColor);
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.56, 0);
  finShape.lineTo(0.22, finH);
  finShape.lineTo(-0.18, finH * 0.96);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.055, bevelEnabled: false });
  // Normalize UVs onto 0..1 across fin bounding box so carrier logo centers cleanly
  const posAttr = finGeo.attributes.position;
  const uvAttr = finGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const u = (posAttr.getX(i) + 0.18) / 0.74;
    const v = posAttr.getY(i) / finH;
    uvAttr.setXY(i, u, v);
  }
  uvAttr.needsUpdate = true;

  const finMesh = new THREE.Mesh(
    finGeo,
    new THREE.MeshStandardMaterial({ map: tailTex, roughness: 0.34, metalness: 0.12 })
  );
  finMesh.position.set(-halfLen * 0.98, fusY + bodyR * 0.35, -0.028);
  finMesh.castShadow = true;
  bodyGroup.add(finMesh);

  // Horizontal Stabilizers (T-tail on turboprops!)
  const hsY = isProp ? fusY + bodyR * 0.35 + finH - 0.06 : fusY + bodyR * 0.18;
  const hsX = isProp ? -halfLen * 1.0 : -halfLen * 0.84;
  const hsShape = makeWingShape(0.22, -0.18, -0.05, -0.22, halfSpan * 0.38);
  const hsGeo = new THREE.ExtrudeGeometry(hsShape, { depth: 0.035, bevelEnabled: false });
  hsGeo.translate(0, 0, -0.0175);
  for (const side of [-1, 1]) {
    const hs = new THREE.Mesh(hsGeo, wingMat);
    hs.rotation.x = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    hs.position.set(hsX, hsY, 0);
    hs.castShadow = true;
    bodyGroup.add(hs);
  }

  // Retractable 3D Landing Gear
  const gearGroup = new THREE.Group();
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 });
  const strutMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.25 });
  const gearPositions: Array<[number, number]> = [
    [halfLen * 0.56, 0],
    [-0.08, -bodyR * 0.95],
    [-0.08, bodyR * 0.95],
  ];
  for (const [gx, gz] of gearPositions) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 6), strutMat);
    strut.position.set(gx, 0.14, gz);
    gearGroup.add(strut);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.045, 10), wheelMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(gx, 0.06, gz);
    gearGroup.add(wheel);
  }
  bodyGroup.add(gearGroup);

  // Blinking White Tail Strobe & Red Top Beacon
  const strobeMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#ffffff' })
  );
  strobeMesh.position.set(-halfLen * 1.06, fusY + bodyR * 0.22, 0);
  bodyGroup.add(strobeMesh);

  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#ef4444' })
  );
  beaconMesh.position.set(0.08, fusY + bodyR + 0.04, 0);
  bodyGroup.add(beaconMesh);

  // Crisp nose/wing-root landing light lenses
  for (const lz of [-bodyR * 0.85, bodyR * 0.85]) {
    const lens = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    lens.position.set(halfLen * 0.36, fusY - bodyR * 0.22, lz);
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

  return { group, bodyGroup, gearGroup, props, strobeMesh, beaconMesh, lightCone, windowMat, selRing };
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

  // Subtle ground/flare light cone only at dusk/night
  const lightsOn =
    f.state === 'LANDING' || f.state === 'TAKEOFF' || f.state === 'TAXI_IN' || f.state === 'TAXI_OUT';
  rig.lightCone.visible = lightsOn && nightFactor > 0.35 && f.z < 1.2;

  // Warm cabin window glow at dusk/night
  rig.windowMat.emissiveIntensity = nightFactor > 0.25 ? 0.9 * nightFactor : 0;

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
