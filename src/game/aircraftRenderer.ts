import { AIRCRAFT_SPECS, AIRLINE_MAP } from './data';
import { worldToCanvas } from './iso';
import type { CameraState, Flight, Vehicle } from './types';

interface Pt {
  x: number;
  y: number;
}

function projLocal(
  wx: number,
  wy: number,
  wz: number,
  heading: number,
  fwd: number,
  right: number,
  up: number,
  cam: CameraState,
  viewW: number,
  viewH: number
): Pt {
  const cf = Math.cos(heading);
  const sf = Math.sin(heading);
  const cr = -sf;
  const sr = cf;
  return worldToCanvas(
    wx + cf * fwd + cr * right,
    wy + sf * fwd + sr * right,
    wz + up,
    cam,
    viewW,
    viewH
  );
}

function polyPath(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function strokePoly(ctx: CanvasRenderingContext2D, pts: Pt[], color: string, width: number): void {
  polyPath(ctx, pts);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawOrientedIsoBox(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  wz: number,
  heading: number,
  hl: number, // half-length along forward axis
  hw: number, // half-width along right axis
  h: number, // height along +Z
  cam: CameraState,
  viewW: number,
  viewH: number,
  topColor: string,
  sideColorA: string,
  sideColorB: string,
  strokeColor = 'rgba(15, 23, 42, 0.35)'
): void {
  const p = (f: number, r: number, u: number) =>
    projLocal(wx, wy, wz, heading, f, r, u, cam, viewW, viewH);

  const bFL = p(hl, -hw, 0);
  const bFR = p(hl, hw, 0);
  const bBR = p(-hl, hw, 0);
  const bBL = p(-hl, -hw, 0);

  const tFL = p(hl, -hw, h);
  const tFR = p(hl, hw, h);
  const tBR = p(-hl, hw, h);
  const tBL = p(-hl, -hw, h);

  // Back-face culling by signed area (screen y down): only draw faces facing viewer
  const faces: Array<{ pts: Pt[]; color: string; avgY: number }> = [
    { pts: [bFL, bFR, tFR, tFL], color: sideColorA, avgY: (bFL.y + bFR.y) * 0.5 },
    { pts: [bFR, bBR, tBR, tFR], color: sideColorB, avgY: (bFR.y + bBR.y) * 0.5 },
    { pts: [bBR, bBL, tBL, tBR], color: sideColorA, avgY: (bBR.y + bBL.y) * 0.5 },
    { pts: [bBL, bFL, tFL, tBL], color: sideColorB, avgY: (bBL.y + bFL.y) * 0.5 },
  ];
  faces.sort((a, b) => a.avgY - b.avgY);

  // Draw the two frontmost side faces
  for (let i = 2; i < 4; i++) {
    polyPath(ctx, faces[i].pts);
    ctx.fillStyle = faces[i].color;
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(0.7, 0.9 * cam.zoom);
    ctx.stroke();
  }

  // Top face
  polyPath(ctx, [tFL, tFR, tBR, tBL]);
  ctx.fillStyle = topColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(0.7, 0.9 * cam.zoom);
  ctx.stroke();
}

export function drawDetailedAircraft(
  ctx: CanvasRenderingContext2D,
  f: Flight,
  cam: CameraState,
  viewW: number,
  viewH: number,
  simTime: number,
  selected: boolean,
  night: number
): void {
  const spec = AIRCRAFT_SPECS[f.aircraftId];
  const airline = AIRLINE_MAP[f.airlineIata];
  const isProp = spec.engine === 'turboprop';
  const z = cam.zoom;

  // Generous hero scale so aircraft command presence at their stands
  const scaleBoost = 1.18;
  const halfLen = (spec.length * 0.52) * scaleBoost;
  const halfSpan = (spec.wingSpan * 0.6) * scaleBoost;
  const bodyR = (spec.isWidebody ? 0.27 : spec.size === 'M' ? 0.21 : 0.165) * scaleBoost;
  const fusZ = f.z + 0.22; // landing gear clearance above ground

  const pt = (fwd: number, right: number, up = 0) =>
    projLocal(f.x, f.y, fusZ, f.heading, fwd, right, up, cam, viewW, viewH);
  const gPt = (fwd: number, right: number) =>
    projLocal(f.x, f.y, 0.01, f.heading, fwd + f.z * 0.35, right + f.z * 0.25, 0, cam, viewW, viewH);

  // 1. Selection Halo on ground
  if (selected) {
    const center = worldToCanvas(f.x, f.y, 0.02, cam, viewW, viewH);
    const pulse = 1 + 0.07 * Math.sin(simTime * 5);
    const rx = (halfLen + 0.65) * 34 * z * pulse;
    const ry = rx * 0.5;
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.lineWidth = Math.max(2, 2.5 * z);
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 2. Soft Ground Contact Shadow
  const shadowAlpha = Math.max(0.11, 0.3 - f.z * 0.05);
  ctx.save();
  ctx.fillStyle = `rgba(12, 20, 32, ${shadowAlpha})`;
  // Fuselage shadow
  polyPath(ctx, [
    gPt(halfLen * 0.96, 0),
    gPt(halfLen * 0.45, bodyR * 1.15),
    gPt(-halfLen * 0.55, bodyR * 1.05),
    gPt(-halfLen * 0.96, 0),
    gPt(-halfLen * 0.55, -bodyR * 1.05),
    gPt(halfLen * 0.45, -bodyR * 1.15),
  ]);
  ctx.fill();
  // Wing shadow
  polyPath(ctx, [
    gPt(halfLen * 0.2, 0),
    gPt(isProp ? halfLen * 0.08 : -halfLen * 0.22, -halfSpan),
    gPt(isProp ? -halfLen * 0.16 : -halfLen * 0.36, -halfSpan * 0.96),
    gPt(-halfLen * 0.15, 0),
    gPt(isProp ? -halfLen * 0.16 : -halfLen * 0.36, halfSpan * 0.96),
    gPt(isProp ? halfLen * 0.08 : -halfLen * 0.22, halfSpan),
  ]);
  ctx.fill();
  ctx.restore();

  // 3. Nose Taxi / Landing Light Cone
  const lightsOn =
    f.state === 'LANDING' || f.state === 'TAKEOFF' || f.state === 'TAXI_IN' || f.state === 'TAXI_OUT';
  if (lightsOn && (night > 0.2 || f.state === 'LANDING' || f.state === 'TAKEOFF')) {
    const nose = pt(halfLen * 0.95, 0, -0.05);
    const farL = pt(halfLen + 2.4, -0.75, -0.18);
    const farR = pt(halfLen + 2.4, 0.75, -0.18);
    const g = ctx.createLinearGradient(nose.x, nose.y, (farL.x + farR.x) * 0.5, (farL.y + farR.y) * 0.5);
    g.addColorStop(0, `rgba(254, 249, 195, ${night > 0.3 ? 0.38 : 0.18})`);
    g.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = g;
    polyPath(ctx, [nose, farL, farR]);
    ctx.fill();
  }

  // Helper: draw one wing (far wing drawn before fuselage, near wing after)
  const wingZ = isProp ? bodyR * 0.65 : -bodyR * 0.15;
  const drawWing = (side: -1 | 1) => {
    const rootF = isProp ? halfLen * 0.18 : halfLen * 0.2;
    const rootB = isProp ? -halfLen * 0.18 : -halfLen * 0.22;
    const tipF = isProp ? halfLen * 0.06 : -halfLen * 0.24;
    const tipB = isProp ? -halfLen * 0.15 : -halfLen * 0.41;

    const wPts = [
      pt(rootF, side * bodyR * 0.45, wingZ),
      pt(tipF, side * halfSpan, wingZ + (isProp ? 0.02 : 0.1)),
      pt(tipB, side * halfSpan * 0.98, wingZ + (isProp ? 0.02 : 0.1)),
      pt(rootB, side * bodyR * 0.45, wingZ),
    ];

    const wGrad = ctx.createLinearGradient(wPts[0].x, wPts[0].y, wPts[1].x, wPts[1].y);
    wGrad.addColorStop(0, '#f1f5f9');
    wGrad.addColorStop(0.65, '#e2e8f0');
    wGrad.addColorStop(1, '#cbd5e1');

    polyPath(ctx, wPts);
    ctx.fillStyle = wGrad;
    ctx.fill();
    strokePoly(ctx, wPts, 'rgba(30, 41, 59, 0.36)', Math.max(0.7, 0.85 * z));

    // Trailing edge flap/aileron seam
    ctx.beginPath();
    const flA = pt(rootB + 0.12, side * bodyR * 0.6, wingZ);
    const flB = pt(tipB + 0.06, side * halfSpan * 0.82, wingZ + (isProp ? 0.01 : 0.08));
    ctx.moveTo(flA.x, flA.y);
    ctx.lineTo(flB.x, flB.y);
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.28)';
    ctx.lineWidth = Math.max(0.6, 0.75 * z);
    ctx.stroke();

    // Upturned Winglet for modern jets
    if (!isProp) {
      const wlColor = airline.iata === 'U2' ? '#ff6600' : airline.secondaryColor;
      const wlPts = [
        pt(tipF, side * halfSpan, wingZ + 0.1),
        pt(tipF - 0.08, side * (halfSpan + 0.04), wingZ + 0.26),
        pt(tipB - 0.02, side * (halfSpan + 0.03), wingZ + 0.24),
        pt(tipB, side * halfSpan * 0.98, wingZ + 0.1),
      ];
      polyPath(ctx, wlPts);
      ctx.fillStyle = wlColor;
      ctx.fill();
    }

    // Engine nacelle
    const engFwd = isProp ? halfLen * 0.07 : halfLen * 0.01;
    const engR = side * halfSpan * (isProp ? 0.36 : 0.34);
    const engZ = isProp ? wingZ - 0.02 : wingZ - 0.13;
    const engL = isProp ? 0.22 : spec.isWidebody ? 0.26 : 0.2;
    const engW = isProp ? 0.075 : spec.isWidebody ? 0.105 : 0.085;
    const engColor =
      airline.iata === 'OS'
        ? '#dc2626'
        : airline.iata === 'U2'
          ? '#ff6600'
          : airline.iata === 'HV'
            ? '#00b159'
            : airline.iata === 'D0'
              ? '#eab308'
              : '#cbd5e1';

    const eF = pt(engFwd + engL, engR, engZ);
    const eB = pt(engFwd - engL * 0.85, engR, engZ);
    ctx.save();
    ctx.strokeStyle = engColor;
    ctx.lineWidth = Math.max(4, engW * 54 * z);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eB.x, eB.y);
    ctx.lineTo(eF.x, eF.y);
    ctx.stroke();

    // Metallic intake lip
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(eF.x, eF.y, Math.max(1.8, engW * 24 * z), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = Math.max(0.8, 1.0 * z);
    ctx.stroke();

    // Turboprop spinning translucent disc
    if (isProp) {
      const propTip = pt(engFwd + engL + 0.04, engR, engZ);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.38)';
      ctx.lineWidth = Math.max(0.8, 1 * z);
      const pr = Math.max(5, 9 * z);
      ctx.beginPath();
      ctx.ellipse(propTip.x, propTip.y, pr * 0.42, pr, Math.sin(f.heading) * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Spinning blade line
      const ang = f.propAngle;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.lineWidth = Math.max(1, 1.5 * z);
      ctx.beginPath();
      ctx.moveTo(propTip.x + Math.cos(ang) * pr * 0.35, propTip.y + Math.sin(ang) * pr);
      ctx.lineTo(propTip.x - Math.cos(ang) * pr * 0.35, propTip.y - Math.sin(ang) * pr);
      ctx.stroke();
    }
    ctx.restore();

    // Wingtip Nav Light
    const tipLight = pt(tipF - 0.06, side * halfSpan, wingZ + 0.11);
    const navColor = side === -1 ? '#ef4444' : '#22c55e';
    ctx.fillStyle = navColor;
    ctx.beginPath();
    ctx.arc(tipLight.x, tipLight.y, Math.max(1.5, 2.2 * z), 0, Math.PI * 2);
    ctx.fill();
    if (night > 0.25) {
      ctx.fillStyle = side === -1 ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.3)';
      ctx.beginPath();
      ctx.arc(tipLight.x, tipLight.y, Math.max(4, 6 * z), 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Horizontal stabilizer
  const drawHStab = (side: -1 | 1) => {
    const hsZ = isProp ? bodyR + 0.56 : 0.08; // T-tail on Dash 8 / ATR 72!
    const hPts = [
      pt(-halfLen * 0.66, side * 0.04, hsZ),
      pt(-halfLen * 0.88, side * halfSpan * 0.36, hsZ + 0.03),
      pt(-halfLen * 1.0, side * halfSpan * 0.34, hsZ + 0.03),
      pt(-halfLen * 0.9, side * 0.04, hsZ),
    ];
    polyPath(ctx, hPts);
    ctx.fillStyle = airline.iata === 'OS' || airline.iata === 'LX' ? '#e2e8f0' : '#e2e8f0';
    ctx.fill();
    strokePoly(ctx, hPts, 'rgba(30, 41, 59, 0.34)', Math.max(0.6, 0.75 * z));
  };

  // Determine which side (-1 left / +1 right) is farther from the camera
  const testLeft = pt(0, -1, 0);
  const testRight = pt(0, 1, 0);
  const farSide: -1 | 1 = testLeft.y < testRight.y ? -1 : 1;
  const nearSide: -1 | 1 = farSide === -1 ? 1 : -1;

  // Draw far-side horizontal stabilizer & wing first (behind fuselage)
  if (!isProp) drawHStab(farSide);
  drawWing(farSide);

  // 4. Cylindrical 3D-Shaded Fuselage
  const nose = pt(halfLen, 0, -0.02);
  const tail = pt(-halfLen, 0, 0.08);
  const fdx = nose.x - tail.x;
  const fdy = nose.y - tail.y;
  const fAngle = Math.atan2(fdy, fdx);
  const screenLen = Math.hypot(fdx, fdy);
  const screenR = Math.max(4.5, bodyR * 36 * z);

  ctx.save();
  ctx.translate((nose.x + tail.x) * 0.5, (nose.y + tail.y) * 0.5);
  ctx.rotate(fAngle);

  // Main fuselage base capsule gradient (lit crown -> shaded belly)
  const bodyColorTop =
    airline.iata === 'KL'
      ? '#00a1de'
      : airline.iata === 'D0'
        ? '#ffd000'
        : '#ffffff';
  const bodyColorMid =
    airline.iata === 'KL'
      ? '#38bdf8'
      : airline.iata === 'D0'
        ? '#facc15'
        : '#f1f5f9';
  const bodyColorBelly =
    airline.iata === 'OS'
      ? '#dc2626'
      : airline.iata === 'BA'
        ? '#0f2d6b'
        : airline.iata === 'HV'
          ? '#00b159'
          : airline.iata === 'D0'
            ? '#eab308'
            : '#b6c2cf';

  const fusGrad = ctx.createLinearGradient(0, -screenR * 1.1, 0, screenR * 1.1);
  fusGrad.addColorStop(0, bodyColorTop);
  fusGrad.addColorStop(0.55, bodyColorMid);
  fusGrad.addColorStop(1, bodyColorBelly);

  ctx.beginPath();
  ctx.moveTo(-screenLen * 0.5, -screenR * 0.22);
  ctx.quadraticCurveTo(-screenLen * 0.3, -screenR * 0.96, screenLen * 0.28, -screenR * 0.95);
  ctx.quadraticCurveTo(screenLen * 0.54, -screenR * 0.6, screenLen * 0.54, 0);
  ctx.quadraticCurveTo(screenLen * 0.54, screenR * 0.6, screenLen * 0.28, screenR * 0.95);
  ctx.quadraticCurveTo(-screenLen * 0.3, screenR * 0.96, -screenLen * 0.5, screenR * 0.22);
  ctx.closePath();
  ctx.fillStyle = fusGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.lineWidth = Math.max(0.8, 0.95 * z);
  ctx.stroke();

  // Carrier cheatline / rear livery sweep
  if (airline.iata === 'LH' || airline.iata === 'U2') {
    ctx.fillStyle = airline.iata === 'LH' ? '#05164d' : '#ff6600';
    ctx.beginPath();
    ctx.moveTo(-screenLen * 0.5, -screenR * 0.22);
    ctx.lineTo(-screenLen * 0.2, -screenR * 0.88);
    ctx.lineTo(-screenLen * 0.1, screenR * 0.88);
    ctx.lineTo(-screenLen * 0.5, screenR * 0.22);
    ctx.closePath();
    ctx.fill();
  } else if (airline.iata === 'D0') {
    ctx.fillStyle = '#d40511';
    ctx.fillRect(-screenLen * 0.32, -screenR * 0.16, screenLen * 0.56, screenR * 0.3);
  } else if (airline.iata === 'KL') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-screenLen * 0.36, screenR * 0.25, screenLen * 0.72, screenR * 0.45);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(-screenLen * 0.36, screenR * 0.18, screenLen * 0.72, screenR * 0.1);
  } else if (airline.iata === 'BA') {
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(-screenLen * 0.3, -screenR * 0.12, screenLen * 0.54, screenR * 0.14);
  } else if (airline.iata === 'OS') {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-screenLen * 0.32, screenR * 0.26, screenLen * 0.64, screenR * 0.35);
  }

  // Tiny passenger window row
  if (!f.isCargo) {
    ctx.fillStyle = night > 0.4 ? '#fef08a' : 'rgba(15, 23, 42, 0.62)';
    const winCount = spec.size === 'L' ? 12 : spec.size === 'M' ? 9 : 6;
    for (let i = 0; i < winCount; i++) {
      const wx = -screenLen * 0.26 + (i / Math.max(1, winCount - 1)) * screenLen * 0.56;
      ctx.fillRect(wx, -screenR * 0.34, Math.max(1.2, 2.0 * z), Math.max(1, 1.8 * z));
    }
  }

  // Wrap-around dark cockpit windshield with subtle highlight
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(screenLen * 0.34, -screenR * 0.48);
  ctx.quadraticCurveTo(screenLen * 0.47, -screenR * 0.24, screenLen * 0.47, 0);
  ctx.quadraticCurveTo(screenLen * 0.47, screenR * 0.24, screenLen * 0.34, screenR * 0.48);
  ctx.quadraticCurveTo(screenLen * 0.39, 0, screenLen * 0.34, -screenR * 0.48);
  ctx.fill();
  ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
  ctx.beginPath();
  ctx.ellipse(screenLen * 0.41, -screenR * 0.14, 2 * z, 1 * z, 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Draw near-side wing & horizontal stabilizer (in front of lower fuselage)
  drawWing(nearSide);
  if (!isProp) drawHStab(nearSide);

  // 5. True Vertical +Z Upright Tail Fin with Carrier Livery Artwork
  const finBaseF = pt(-halfLen * 0.5, 0, 0.08);
  const finBaseB = pt(-halfLen * 0.94, 0, 0.12);
  const finTopF = pt(-halfLen * 0.78, 0, isProp ? 0.86 : spec.isWidebody ? 0.95 : 0.78);
  const finTopB = pt(-halfLen * 1.02, 0, isProp ? 0.82 : spec.isWidebody ? 0.91 : 0.74);

  const finPts = [finBaseF, finBaseB, finTopB, finTopF];
  polyPath(ctx, finPts);
  ctx.fillStyle = airline.tailColor;
  ctx.fill();
  strokePoly(ctx, finPts, 'rgba(15, 23, 42, 0.42)', Math.max(0.7, 0.9 * z));

  // Carrier Tail Emblem
  const finCx = (finBaseF.x + finBaseB.x + finTopB.x + finTopF.x) * 0.25;
  const finCy = (finBaseF.y + finBaseB.y + finTopB.y + finTopF.y) * 0.25;
  ctx.save();
  if (airline.iata === 'LX') {
    // Crisp white Swiss cross
    ctx.fillStyle = '#ffffff';
    const cs = Math.max(2.8, 3.8 * z);
    ctx.fillRect(finCx - cs * 0.9, finCy - cs * 0.3, cs * 1.8, cs * 0.6);
    ctx.fillRect(finCx - cs * 0.3, finCy - cs * 0.9, cs * 0.6, cs * 1.8);
  } else if (airline.iata === 'LH') {
    // Golden Lufthansa circle emblem
    ctx.strokeStyle = '#f5b700';
    ctx.lineWidth = Math.max(1.2, 1.8 * z);
    ctx.beginPath();
    ctx.arc(finCx, finCy, Math.max(2.5, 4 * z), 0, Math.PI * 2);
    ctx.stroke();
  } else if (airline.iata === 'OS') {
    // White Austrian chevron stripe
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.5, 2.2 * z);
    ctx.beginPath();
    ctx.moveTo(finCx - 4 * z, finCy + 2.5 * z);
    ctx.lineTo(finCx + 1 * z, finCy - 2 * z);
    ctx.lineTo(finCx + 4.5 * z, finCy + 1.5 * z);
    ctx.stroke();
  } else if (airline.iata === 'D0') {
    // DHL red diagonal bars
    ctx.strokeStyle = '#d40511';
    ctx.lineWidth = Math.max(1.8, 2.4 * z);
    ctx.beginPath();
    ctx.moveTo(finCx - 5 * z, finCy + 2 * z);
    ctx.lineTo(finCx + 5 * z, finCy - 2 * z);
    ctx.stroke();
  } else if (airline.iata === 'BA') {
    // Red ribbon accent
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = Math.max(1.8, 2.4 * z);
    ctx.beginPath();
    ctx.moveTo(finCx - 4 * z, finCy + 3 * z);
    ctx.lineTo(finCx + 4 * z, finCy - 2 * z);
    ctx.stroke();
  }
  ctx.restore();

  // T-tail horizontal stabilizer sits cleanly on top of the vertical fin for ATR / Dash 8
  if (isProp) {
    drawHStab(farSide);
    drawHStab(nearSide);
  }

  // 6. Anti-collision Beacon & Strobe
  if (Math.sin(simTime * 7 + f.x * 0.5) > 0.72) {
    const bTop = pt(0.1, 0, bodyR + 0.08);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(bTop.x, bTop.y, Math.max(1.8, 2.4 * z), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
    ctx.beginPath();
    ctx.arc(bTop.x, bTop.y, Math.max(4.5, 6.5 * z), 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawDetailedVehicle(
  ctx: CanvasRenderingContext2D,
  v: Vehicle,
  cam: CameraState,
  viewW: number,
  viewH: number,
  simTime: number,
  night: number
): void {
  const z = cam.zoom;
  const p = (f: number, r: number, u = 0) =>
    projLocal(v.x, v.y, 0.01, v.heading, f, r, u, cam, viewW, viewH);

  // Soft ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  const shL = v.type === 'bus' ? 0.56 : 0.38;
  const shW = v.type === 'bus' ? 0.24 : 0.19;
  polyPath(ctx, [p(shL, -shW), p(shL, shW), p(-shL, shW), p(-shL, -shW)]);
  ctx.fill();

  const beaconOn = (v.state === 'to_stand' || v.state === 'working') && Math.sin(simTime * 9 + v.homeIndex) > 0.1;

  if (v.type === 'bus') {
    // Sleek airport apron shuttle bus
    drawOrientedIsoBox(
      ctx,
      v.x,
      v.y,
      0.04,
      v.heading,
      0.52,
      0.2,
      0.34,
      cam,
      viewW,
      viewH,
      '#f8fafc',
      '#0284c7',
      '#0369a1'
    );
    // Dark panoramic glass band
    drawOrientedIsoBox(
      ctx,
      v.x,
      v.y,
      0.16,
      v.heading,
      0.49,
      0.205,
      0.13,
      cam,
      viewW,
      viewH,
      '#e2e8f0',
      '#0f172a',
      '#1e293b',
      'rgba(148,163,184,0.2)'
    );
    // Roof AC unit
    drawOrientedIsoBox(
      ctx,
      v.x,
      v.y,
      0.38,
      v.heading,
      0.18,
      0.12,
      0.06,
      cam,
      viewW,
      viewH,
      '#e2e8f0',
      '#cbd5e1',
      '#94a3b8'
    );
  } else if (v.type === 'baggage') {
    // Tow tractor + 2 colorful loaded baggage carts behind it!
    drawOrientedIsoBox(
      ctx,
      v.x,
      v.y,
      0.03,
      v.heading,
      0.2,
      0.14,
      0.2,
      cam,
      viewW,
      viewH,
      '#fbbf24',
      '#f59e0b',
      '#d97706'
    );
    const bagColors = ['#ef4444', '#3b82f6', '#10b981', '#a855f7'];
    for (let i = 1; i <= 2; i++) {
      const cx = v.x - Math.cos(v.heading) * (0.48 * i);
      const cy = v.y - Math.sin(v.heading) * (0.48 * i);
      drawOrientedIsoBox(
        ctx,
        cx,
        cy,
        0.02,
        v.heading,
        0.18,
        0.13,
        0.09,
        cam,
        viewW,
        viewH,
        '#cbd5e1',
        '#94a3b8',
        '#64748b'
      );
      // Tiny stacked suitcases
      drawOrientedIsoBox(
        ctx,
        cx,
        cy,
        0.11,
        v.heading,
        0.12,
        0.1,
        0.1,
        cam,
        viewW,
        viewH,
        bagColors[(i + v.homeIndex) % bagColors.length],
        bagColors[(i + 1 + v.homeIndex) % bagColors.length],
        '#1e293b'
      );
    }
  } else if (v.type === 'fuel') {
    // White/red JET A-1 fuel tanker
    const cabX = v.x + Math.cos(v.heading) * 0.24;
    const cabY = v.y + Math.sin(v.heading) * 0.24;
    const tankX = v.x - Math.cos(v.heading) * 0.14;
    const tankY = v.y - Math.sin(v.heading) * 0.14;
    drawOrientedIsoBox(
      ctx,
      tankX,
      tankY,
      0.06,
      v.heading,
      0.28,
      0.16,
      0.26,
      cam,
      viewW,
      viewH,
      '#ffffff',
      '#e2e8f0',
      '#dc2626'
    );
    drawOrientedIsoBox(
      ctx,
      cabX,
      cabY,
      0.04,
      v.heading,
      0.14,
      0.15,
      0.24,
      cam,
      viewW,
      viewH,
      '#ef4444',
      '#dc2626',
      '#b91c1c'
    );
  } else if (v.type === 'catering') {
    // Hi-lift catering truck (raises box body when actively servicing!)
    const liftZ = v.state === 'working' ? 0.24 + Math.sin(simTime * 1.4) * 0.02 : 0.08;
    const cabX = v.x + Math.cos(v.heading) * 0.24;
    const cabY = v.y + Math.sin(v.heading) * 0.24;
    drawOrientedIsoBox(
      ctx,
      v.x,
      v.y,
      0.02,
      v.heading,
      0.34,
      0.15,
      0.08,
      cam,
      viewW,
      viewH,
      '#475569',
      '#334155',
      '#1e293b'
    );
    drawOrientedIsoBox(
      ctx,
      v.x - Math.cos(v.heading) * 0.08,
      v.y - Math.sin(v.heading) * 0.08,
      liftZ,
      v.heading,
      0.28,
      0.17,
      0.32,
      cam,
      viewW,
      viewH,
      '#f8fafc',
      '#a78bfa',
      '#7c3aed'
    );
    drawOrientedIsoBox(
      ctx,
      cabX,
      cabY,
      0.04,
      v.heading,
      0.12,
      0.14,
      0.2,
      cam,
      viewW,
      viewH,
      '#e2e8f0',
      '#0f172a',
      '#64748b'
    );
  } else {
    // Chunky low-profile yellow Pushback Tug
    drawOrientedIsoBox(
      ctx,
      v.x,
      v.y,
      0.02,
      v.heading,
      0.26,
      0.18,
      0.18,
      cam,
      viewW,
      viewH,
      '#facc15',
      '#eab308',
      '#1e293b'
    );
  }

  // Headlights at dusk/night
  if (night > 0.3 || v.state === 'to_stand') {
    const hl1 = p(0.42, -0.1, 0.1);
    const hl2 = p(0.42, 0.1, 0.1);
    ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
    ctx.beginPath();
    ctx.arc(hl1.x, hl1.y, Math.max(1.2, 1.8 * z), 0, Math.PI * 2);
    ctx.arc(hl2.x, hl2.y, Math.max(1.2, 1.8 * z), 0, Math.PI * 2);
    ctx.fill();
  }

  // Amber roof beacon when active/en route
  if (beaconOn) {
    const bp = p(0, 0, v.type === 'bus' ? 0.46 : 0.34);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, Math.max(1.6, 2.2 * z), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, Math.max(4, 5.5 * z), 0, Math.PI * 2);
    ctx.fill();
  }
}
