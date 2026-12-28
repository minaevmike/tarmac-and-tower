import * as THREE from 'three';
import type { AircraftSpec } from './types';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

let cachedGrassTex: THREE.CanvasTexture | null = null;

export function createGrassTexture(): THREE.CanvasTexture {
  if (cachedGrassTex) return cachedGrassTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6da155';
  ctx.fillRect(0, 0, size, size);

  const rand = seededRandom(1337);
  // Subtle sunlit mowing stripes
  for (let x = 0; x < size; x += 64) {
    ctx.fillStyle = 'rgba(255, 250, 210, 0.05)';
    ctx.fillRect(x, 0, 32, size);
  }
  // Organic meadow patches
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = rand() > 0.45 ? '#82b661' : '#588844';
    ctx.globalAlpha = 0.2 + rand() * 0.16;
    ctx.beginPath();
    ctx.ellipse(
      rand() * size,
      rand() * size,
      6 + rand() * 18,
      4 + rand() * 12,
      rand() * Math.PI,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Fine blade grain
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,230,0.1)' : 'rgba(20,42,20,0.14)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  cachedGrassTex = finalizeTexture(c, 26, 26, true);
  return cachedGrassTex;
}

const asphaltTexCache = new Map<string, THREE.CanvasTexture>();

export function createAsphaltTexture(rx = 6, ry = 1): THREE.CanvasTexture {
  const key = `${rx}_${ry}`;
  const cached = asphaltTexCache.get(key);
  if (cached) return cached;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3b434d';
  ctx.fillRect(0, 0, size, size);

  const rand = seededRandom(4242);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rand() > 0.48 ? 'rgba(226,232,240,0.08)' : 'rgba(10,14,22,0.16)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  for (let i = 0; i < 32; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.06)';
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 12 + rand() * 24, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = finalizeTexture(c, rx, ry, true);
  asphaltTexCache.set(key, tex);
  return tex;
}

let cachedConcreteTex: THREE.CanvasTexture | null = null;

export function createConcreteApronTexture(): THREE.CanvasTexture {
  if (cachedConcreteTex) return cachedConcreteTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9aa3ae';
  ctx.fillRect(0, 0, size, size);

  const rand = seededRandom(7777);
  const step = 64;
  for (let gx = 0; gx < size; gx += step) {
    for (let gy = 0; gy < size; gy += step) {
      const shade = (rand() - 0.5) * 0.08;
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(15,23,42,${-shade})`;
      ctx.fillRect(gx, gy, step, step);
    }
  }
  ctx.strokeStyle = 'rgba(45, 56, 72, 0.28)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  cachedConcreteTex = finalizeTexture(c, 5, 2, true);
  return cachedConcreteTex;
}

const runwayTexCache = new Map<string, THREE.CanvasTexture>();

export function createRunwayTexture(labelA = '08', labelB = '26'): THREE.CanvasTexture {
  const key = `${labelA}_${labelB}`;
  const cached = runwayTexCache.get(key);
  if (cached) return cached;

  const W = 2048;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // Base asphalt grain
  ctx.fillStyle = '#343b45';
  ctx.fillRect(0, 0, W, H);
  const rand = seededRandom(8080);
  for (let i = 0; i < 14000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(226,232,240,0.065)' : 'rgba(8,12,18,0.14)';
    ctx.fillRect(rand() * W, rand() * H, 2, 2);
  }

  // Rubber touchdown skid marks
  for (const xStart of [290, 1460]) {
    for (const yOff of [90, 166]) {
      const grad = ctx.createLinearGradient(xStart, 0, xStart + 320, 0);
      grad.addColorStop(0, 'rgba(10,12,16,0.0)');
      grad.addColorStop(0.25, 'rgba(10,12,16,0.45)');
      grad.addColorStop(0.7, 'rgba(10,12,16,0.38)');
      grad.addColorStop(1, 'rgba(10,12,16,0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(xStart, yOff - 18, 320, 36);
    }
  }

  // Edge stripes
  ctx.fillStyle = 'rgba(248,250,252,0.86)';
  ctx.fillRect(14, 14, W - 28, 7);
  ctx.fillRect(14, H - 21, W - 28, 7);

  // Threshold zebra bars
  for (let i = 0; i < 6; i++) {
    if (i === 3) continue;
    const y = 32 + i * 32;
    const yb = i < 3 ? y : y + 4;
    ctx.fillRect(28, yb, 96, 18);
    ctx.fillRect(W - 124, yb, 96, 18);
  }

  // Aiming point blocks
  ctx.fillRect(360, 56, 110, 26);
  ctx.fillRect(360, H - 82, 110, 26);
  ctx.fillRect(W - 470, 56, 110, 26);
  ctx.fillRect(W - 470, H - 82, 110, 26);

  // Centerline dashes
  for (let x = 280; x < W - 280; x += 112) {
    ctx.fillRect(x, H / 2 - 5, 62, 10);
  }

  // Dynamic runway numerals
  ctx.fillStyle = 'rgba(248,250,252,0.94)';
  ctx.font = labelA.length > 2 ? '900 72px system-ui, Arial, sans-serif' : '900 84px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.save();
  ctx.translate(200, H / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillText(labelA, 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(W - 200, H / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(labelB, 0, 0);
  ctx.restore();

  const tex = finalizeTexture(c, 1, 1, true);
  runwayTexCache.set(key, tex);
  return tex;
}

const tailCache = new Map<string, THREE.CanvasTexture>();

export function getTailLiveryTexture(iata: string, tailColor: string): THREE.CanvasTexture {
  const existing = tailCache.get(iata);
  if (existing) return existing;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = tailColor;
  ctx.fillRect(0, 0, size, size);

  if (iata === 'OS') {
    // Austrian white chevron
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(20, 220);
    ctx.lineTo(150, 72);
    ctx.lineTo(240, 145);
    ctx.lineTo(210, 185);
    ctx.lineTo(148, 128);
    ctx.lineTo(66, 224);
    ctx.closePath();
    ctx.fill();
  } else if (iata === 'LH') {
    // Lufthansa golden ring
    ctx.strokeStyle = '#f5b700';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(128, 122, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f5b700';
    ctx.beginPath();
    ctx.moveTo(86, 132);
    ctx.lineTo(176, 100);
    ctx.lineTo(142, 136);
    ctx.closePath();
    ctx.fill();
  } else if (iata === 'LX') {
    // SWISS crisp white cross
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(102, 52, 52, 152);
    ctx.fillRect(52, 102, 152, 52);
  } else if (iata === 'BA') {
    // British Airways sweeping ribbon
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.moveTo(0, 185);
    ctx.quadraticCurveTo(120, 90, 256, 70);
    ctx.lineTo(256, 118);
    ctx.quadraticCurveTo(128, 135, 0, 226);
    ctx.closePath();
    ctx.fill();
  } else if (iata === 'D0') {
    // DHL red diagonal bars
    ctx.fillStyle = '#d40511';
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(-0.35);
    ctx.fillRect(-130, -32, 260, 24);
    ctx.fillRect(-130, 8, 260, 24);
    ctx.restore();
  } else if (iata === 'KL') {
    // KLM crown bar
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(0, 200, size, 56);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(128, 108, 24, 0, Math.PI * 2);
    ctx.fill();
  } else if (iata === 'HV') {
    // Transavia subtle modern ring
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.arc(128, 128, 56, 0, Math.PI * 1.4);
    ctx.stroke();
  } else if (iata === 'U2') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(36, 110, 184, 34);
  } else if (iata === 'EK') {
    // Emirates UAE flag horizontal tail bands
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 62, size, 132);
    ctx.fillStyle = '#009739';
    ctx.fillRect(0, 62, size, 44);
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 150, size, 44);
    ctx.fillStyle = '#d71921';
    ctx.fillRect(0, 62, 60, 132);
  } else if (iata === 'DL') {
    // Delta bold red widget triangle
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.moveTo(128, 50);
    ctx.lineTo(208, 196);
    ctx.lineTo(48, 196);
    ctx.closePath();
    ctx.fill();
  } else if (iata === 'UA') {
    // United gold/cyan globe stripes
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 128, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(66, 128);
    ctx.lineTo(190, 128);
    ctx.stroke();
  } else if (iata === 'NJ') {
    // Alpine Executive gold chevron
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(50, 180);
    ctx.lineTo(128, 92);
    ctx.lineTo(206, 180);
    ctx.stroke();
  }

  const tex = finalizeTexture(c, 1, 1, true);
  tailCache.set(iata, tex);
  return tex;
}

const signTexCache = new Map<string, THREE.CanvasTexture>();

export function createTerminalSignTexture(title = 'INNSBRUCK · INN'): THREE.CanvasTexture {
  const cached = signTexCache.get(title);
  if (cached) return cached;

  const W = 512;
  const H = 96;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, W - 8, H - 8);
  ctx.fillStyle = '#f8fafc';
  ctx.font = title.length > 16 ? '800 38px system-ui, Arial, sans-serif' : '800 44px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, W / 2, H / 2 + 2);
  const tex = finalizeTexture(c, 1, 1, true);
  signTexCache.set(title, tex);
  return tex;
}

let cachedWaterTex: THREE.CanvasTexture | null = null;

export function createWaterTexture(): THREE.CanvasTexture {
  if (cachedWaterTex) return cachedWaterTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3f9ec2';
  ctx.fillRect(0, 0, size, size);

  const rand = seededRandom(9090);
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 18 + rand() * 32;
    ctx.strokeStyle = 'rgba(235, 252, 255, 0.34)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w * 0.5, y - 4, x + w, y);
    ctx.stroke();
  }
  cachedWaterTex = finalizeTexture(c, 8, 1.5, true);
  return cachedWaterTex;
}

export interface FuselageLiverySet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

const fuselageCache = new Map<string, FuselageLiverySet>();

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Generates paired 1024x512 fuselage color + emissive textures for sculpted BufferGeometry.
 * UV convention (flipY = false):
 *   u = 0 (tail) -> 1 (nose)
 *   v = 0 (top spine), 0.25 (starboard +Z), 0.50 (bottom belly), 0.75 (port -Z)
 * Starboard is drawn upright in y ∈ [0, H/2]; port is flipped vertically so u=0 (tail)->u=1 (nose)
 * stays identically aligned, and text is drawn mirrored in local X so airline titles read upright
 * & left-to-right on BOTH sides of the jet.
 */
export function getFuselageLiveryTextures(
  iata: string,
  spec: AircraftSpec,
  isCargo: boolean
): FuselageLiverySet {
  const key = `${iata}_${spec.id}_${isCargo ? 'C' : 'P'}`;
  const cached = fuselageCache.get(key);
  if (cached) return cached;

  const W = 1024;
  const H = 512;
  const halfH = H / 2;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = W;
  colCanvas.height = H;
  const ctx = colCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = W;
  emCanvas.height = H;
  const emCtx = emCanvas.getContext('2d')!;
  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, W, H);

  // Base fuselage paint
  const baseWhite =
    iata === 'KL'
      ? '#00a1de'
      : iata === 'D0'
        ? '#ffd000'
        : iata === 'EK'
          ? '#faf9f5'
          : '#f8fafc';
  ctx.fillStyle = baseWhite;
  ctx.fillRect(0, 0, W, H);

  const rand = seededRandom(iata.charCodeAt(0) * 313 + spec.id.charCodeAt(0) * 97);

  // Paint one half-band: y=0 top spine, y=128 mid-side, y=256 bottom belly, x=0 tail, x=1024 nose
  const drawSide = (c: CanvasRenderingContext2D, e: CanvasRenderingContext2D, isPort: boolean) => {
    // Helper so text reads upright & left-to-right on BOTH starboard (+Z) and port (-Z)
    // On port (under translate(0,H)+scale(1,-1)), left-to-right visually goes from larger x toward smaller x.
    const drawUprightText = (
      text: string,
      x: number,
      y: number,
      align: 'left' | 'center' | 'right',
      font: string,
      color: string
    ) => {
      c.save();
      c.font = font;
      c.fillStyle = color;
      c.textBaseline = 'middle';
      if (!isPort) {
        c.textAlign = align;
        c.fillText(text, x, y);
      } else {
        // Map align so the title occupies the same forward fuselage window on port
        const tw = c.measureText(text).width;
        const anchorX = align === 'left' ? x + tw : align === 'right' ? x - tw : x;
        c.translate(anchorX, y);
        c.scale(-1, 1);
        c.textAlign = align;
        c.fillText(text, 0, 0);
      }
      c.restore();
    };

    // 1. Subtle fuselage cylindrical shading along top-to-bottom
    const shadeGrad = c.createLinearGradient(0, 0, 0, halfH);
    shadeGrad.addColorStop(0.0, 'rgba(255,255,255,0.14)');
    shadeGrad.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    shadeGrad.addColorStop(0.82, 'rgba(15,23,42,0.08)');
    shadeGrad.addColorStop(1.0, 'rgba(15,23,42,0.18)');
    c.fillStyle = shadeGrad;
    c.fillRect(0, 0, W, halfH);

    // 2. Carrier-specific livery sweeps, bellies, and cheatlines
    if (iata === 'OS') {
      // Austrian: crisp white upper + iconic bright red lower belly curving up at tail
      c.fillStyle = '#d91f26';
      c.beginPath();
      c.moveTo(0, 118);
      c.quadraticCurveTo(220, 152, 420, 156);
      c.lineTo(1024, 156);
      c.lineTo(1024, halfH);
      c.lineTo(0, halfH);
      c.closePath();
      c.fill();
      // Subtle turquoise/sky accent wave separating belly
      c.strokeStyle = '#e2e8f0';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(0, 116);
      c.quadraticCurveTo(220, 150, 420, 154);
      c.lineTo(1024, 154);
      c.stroke();
    } else if (iata === 'LH') {
      // Lufthansa: modern navy sweeping tail & aft belly transition + silver-grey belly
      c.fillStyle = '#e2e8f0';
      c.fillRect(0, 168, W, halfH - 168);
      c.fillStyle = '#05164d';
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(315, 0);
      c.quadraticCurveTo(265, 118, 170, 198);
      c.lineTo(0, 224);
      c.closePath();
      c.fill();
      // Subtle gold accent line at sweep edge
      c.strokeStyle = '#f5b700';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(315, 0);
      c.quadraticCurveTo(265, 118, 170, 198);
      c.stroke();
    } else if (iata === 'LX') {
      // SWISS: clean white body, soft grey belly, thin red pinstripe
      c.fillStyle = '#e5e7eb';
      c.fillRect(0, 170, W, halfH - 170);
      c.fillStyle = '#cc1417';
      c.fillRect(0, 168, W, 3);
    } else if (iata === 'U2') {
      // easyJet: crisp white with energetic diagonal orange tail/aft sweep
      c.fillStyle = '#ff6600';
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(300, 0);
      c.quadraticCurveTo(325, 132, 410, halfH);
      c.lineTo(0, halfH);
      c.closePath();
      c.fill();
    } else if (iata === 'KL') {
      // KLM: sky-blue crown/side, dark-blue cheatline, pure white lower belly
      c.fillStyle = '#f8fafc';
      c.fillRect(0, 150, W, halfH - 150);
      c.fillStyle = '#034f84';
      c.fillRect(0, 140, W, 11);
      c.fillStyle = '#38bdf8';
      c.fillRect(0, 134, W, 6);
    } else if (iata === 'BA') {
      // British Airways: midnight navy belly curving up aft + crimson ribbon forward
      c.fillStyle = '#0f2d6b';
      c.beginPath();
      c.moveTo(0, 152);
      c.quadraticCurveTo(260, 170, 520, 166);
      c.lineTo(1024, 166);
      c.lineTo(1024, halfH);
      c.lineTo(0, halfH);
      c.closePath();
      c.fill();
      c.fillStyle = '#e11d48';
      c.beginPath();
      c.moveTo(680, 90);
      c.quadraticCurveTo(790, 74, 870, 92);
      c.quadraticCurveTo(785, 86, 680, 100);
      c.closePath();
      c.fill();
    } else if (iata === 'HV') {
      // Transavia: bold emerald belly sweeping up near tail
      c.fillStyle = '#00b159';
      c.beginPath();
      c.moveTo(0, 126);
      c.quadraticCurveTo(240, 156, 460, 162);
      c.lineTo(1024, 162);
      c.lineTo(1024, halfH);
      c.lineTo(0, halfH);
      c.closePath();
      c.fill();
    } else if (iata === 'EK') {
      // Emirates: subtle champagne-gold cheatline, pearlescent belly + red emblem strip
      c.fillStyle = '#ebe8e0';
      c.fillRect(0, 172, W, halfH - 172);
      c.fillStyle = '#d4af37';
      c.fillRect(0, 146, W, 4);
      c.fillStyle = '#d71921';
      c.fillRect(0, 152, W, 2);
      c.fillStyle = '#d71921';
      drawRoundRect(c, 520, 198, 220, 26, 6);
      c.fill();
      drawUprightText('EMIRATES', 630, 211, 'center', '800 16px system-ui, Arial, sans-serif', '#ffffff');
    } else if (iata === 'DL') {
      // Delta: deep navy lower belly with gentle upward tail curve
      c.fillStyle = '#003366';
      c.beginPath();
      c.moveTo(0, 134);
      c.quadraticCurveTo(250, 158, 490, 162);
      c.lineTo(1024, 162);
      c.lineTo(1024, halfH);
      c.lineTo(0, halfH);
      c.closePath();
      c.fill();
      c.fillStyle = '#e11d48';
      c.fillRect(0, 158, W, 3);
    } else if (iata === 'UA') {
      // United: modern swooping blue/cyan belt + metallic grey belly
      c.fillStyle = '#cbd5e1';
      c.fillRect(0, 168, W, halfH - 168);
      c.fillStyle = '#005daa';
      c.beginPath();
      c.moveTo(0, 108);
      c.quadraticCurveTo(280, 154, 620, 164);
      c.lineTo(1024, 164);
      c.lineTo(1024, 178);
      c.lineTo(0, 178);
      c.closePath();
      c.fill();
      c.fillStyle = '#38bdf8';
      c.fillRect(360, 160, 664, 4);
    } else if (iata === 'D0') {
      // DHL: iconic red twin horizontal speed stripes across yellow cargo hull
      c.fillStyle = '#d40511';
      c.fillRect(0, 126, W, 11);
      c.fillRect(0, 144, W, 11);
      c.fillStyle = '#eab308';
      c.fillRect(0, 178, W, halfH - 178);
    } else if (iata === 'NJ') {
      // Alpine Executive: sleek charcoal & gold cheatlines sweeping to tail
      c.fillStyle = '#1e293b';
      c.beginPath();
      c.moveTo(0, 82);
      c.quadraticCurveTo(180, 134, 420, 148);
      c.lineTo(1024, 148);
      c.lineTo(1024, 158);
      c.lineTo(0, 158);
      c.closePath();
      c.fill();
      c.fillStyle = '#f59e0b';
      c.fillRect(140, 142, 884, 5);
      c.fillStyle = '#cbd5e1';
      c.fillRect(0, 168, W, halfH - 168);
    }

    // 3. Subtle skin panel frame seams
    c.strokeStyle = iata === 'D0' ? 'rgba(120, 53, 15, 0.1)' : 'rgba(15, 23, 42, 0.055)';
    c.lineWidth = 1.0;
    for (let px = 120; px < 940; px += 74) {
      c.beginPath();
      c.moveTo(px, 0);
      c.lineTo(px, halfH);
      c.stroke();
    }

    // Radome nose cone seam
    c.strokeStyle = iata === 'KL' ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.22)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(956, 0);
    c.quadraticCurveTo(944, 128, 956, halfH);
    c.stroke();

    // 4. Bold readable airline titles forward above windows
    if (iata === 'D0') {
      drawUprightText('DHL', 540, 92, 'center', 'italic 900 44px system-ui, Arial, sans-serif', '#d40511');
    } else if (iata === 'NJ') {
      drawUprightText('ALPINE EXEC', 530, 82, 'left', 'italic 700 20px system-ui, Arial, sans-serif', '#1e293b');
    } else {
      const titleMap: Record<string, { text: string; color: string; size: number; italic?: boolean; x: number; y: number }> = {
        OS: { text: 'AUSTRIAN', color: '#d91f26', size: 28, x: 560, y: 74 },
        LH: { text: 'Lufthansa', color: '#05164d', size: 30, x: 556, y: 76 },
        LX: { text: 'SWISS', color: '#cc1417', size: 30, x: 580, y: 75 },
        U2: { text: 'easyJet', color: '#ff6600', size: 30, x: 555, y: 76 },
        KL: { text: 'KLM', color: '#ffffff', size: 34, x: 585, y: 72 },
        BA: { text: 'BRITISH AIRWAYS', color: '#0f2d6b', size: 21, x: 515, y: 76 },
        HV: { text: 'transavia', color: '#00b159', size: 28, x: 545, y: 75 },
        EK: { text: 'Emirates', color: '#b8860b', size: 34, x: 548, y: 72 },
        DL: { text: 'DELTA', color: '#003366', size: 30, x: 568, y: 75 },
        UA: { text: 'UNITED', color: '#005daa', size: 28, x: 568, y: 75 },
      };
      const t = titleMap[iata];
      if (t) {
        const font = `${t.italic ? 'italic ' : ''}800 ${t.size}px system-ui, Arial, sans-serif`;
        // Adjust slightly higher for double-deck A380 so titles sit cleanly between/above decks
        const ty = spec.isDoubleDeck ? 46 : spec.hasHump ? 86 : t.y;
        drawUprightText(t.text, t.x, ty, 'left', font, t.color);

        c.font = font;
        const tw = c.measureText(t.text).width;
        const emblemX = isPort ? t.x + tw + 18 : t.x - 16;

        // Crisp mini Swiss flag square next to SWISS title
        if (iata === 'LX') {
          c.fillStyle = '#cc1417';
          c.fillRect(emblemX - 11, ty - 11, 22, 22);
          c.fillStyle = '#ffffff';
          c.fillRect(emblemX - 3, ty - 7, 6, 14);
          c.fillRect(emblemX - 7, ty - 3, 14, 6);
        }
        // Crisp mini red Delta widget next to DELTA title
        if (iata === 'DL') {
          c.fillStyle = '#e11d48';
          c.beginPath();
          c.moveTo(emblemX, ty - 10);
          c.lineTo(emblemX + 10, ty + 9);
          c.lineTo(emblemX - 10, ty + 9);
          c.closePath();
          c.fill();
        }
      }
    }

    // 5. Cabin door outlines (authentic airliner entry & overwing doors)
    const doorStroke = iata === 'KL' ? 'rgba(255,255,255,0.62)' : 'rgba(30,41,59,0.5)';
    const doorFill = iata === 'KL' ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)';
    const drawDoor = (dx: number, dy: number, dw: number, dh: number) => {
      c.fillStyle = doorFill;
      c.strokeStyle = doorStroke;
      c.lineWidth = 2;
      drawRoundRect(c, dx, dy, dw, dh, 4);
      c.fill();
      c.stroke();
      // Tiny door porthole window
      c.fillStyle = '#0f172a';
      c.fillRect(dx + dw * 0.34, dy + dh * 0.22, dw * 0.32, dh * 0.16);
    };

    if (spec.isDoubleDeck) {
      drawDoor(768, 98, 19, 36);
      drawDoor(568, 98, 19, 36);
      drawDoor(310, 98, 19, 36);
      drawDoor(720, 56, 17, 30);
      drawDoor(480, 56, 17, 30);
      drawDoor(300, 56, 17, 30);
    } else if (spec.size === 'XS') {
      drawDoor(710, 94, 18, 36);
    } else {
      drawDoor(772, 92, 16, 36);
      if (spec.isWidebody) {
        drawDoor(596, 92, 16, 36);
        drawDoor(422, 92, 16, 36);
      } else {
        drawDoor(526, 94, 14, 30); // overwing exit
      }
      drawDoor(308, 92, 16, 36);
    }

    // 6. Individual rounded oval cabin windows (+ matching warm emissive night glow!)
    if (!isCargo) {
      const drawWindowRow = (
        xStart: number,
        xEnd: number,
        wy: number,
        ww: number,
        wh: number,
        step: number,
        skipRanges: Array<[number, number]>
      ) => {
        for (let wx = xStart; wx <= xEnd; wx += step) {
          if (skipRanges.some(([a, b]) => wx >= a && wx <= b)) continue;
          // Dark tinted glass frame
          c.fillStyle = '#0f172a';
          drawRoundRect(c, wx - ww / 2, wy - wh / 2, ww, wh, ww * 0.45);
          c.fill();
          // Subtle sky reflection glint on upper pane
          c.fillStyle = 'rgba(148, 163, 184, 0.34)';
          drawRoundRect(c, wx - ww * 0.34, wy - wh * 0.34, ww * 0.68, wh * 0.32, 2);
          c.fill();

          // Emissive warm cabin glow (with natural per-seat dim/bright variation)
          const lit = rand() > 0.14;
          if (lit) {
            const alpha = 0.55 + rand() * 0.45;
            e.fillStyle = `rgba(255, 226, 150, ${alpha.toFixed(2)})`;
            drawRoundRect(e, wx - ww * 0.38, wy - wh * 0.36, ww * 0.76, wh * 0.72, ww * 0.32);
            e.fill();
          }
        }
      };

      if (spec.isDoubleDeck) {
        // Airbus A380 twin full-length cabin decks
        drawWindowRow(338, 756, 118, 8.5, 11, 14, [
          [562, 594],
        ]);
        drawWindowRow(328, 708, 74, 8, 10.5, 14, [
          [474, 506],
        ]);
      } else if (spec.hasHump) {
        // Boeing 747-8i main deck + iconic upper-deck hump windows
        drawWindowRow(336, 756, 114, 8.5, 11.5, 14, [
          [416, 446],
          [590, 622],
        ]);
        drawWindowRow(614, 792, 62, 8, 10, 14, []);
      } else if (spec.size === 'XS') {
        // Business jet large panoramic oval windows
        drawWindowRow(420, 675, 108, 18, 16, 42, []);
      } else if (spec.isWidebody) {
        drawWindowRow(336, 756, 108, 9.5, 12.5, 16, [
          [416, 446],
          [590, 622],
        ]);
      } else {
        // Narrowbody / Regional single deck
        drawWindowRow(338, 756, 108, 9.5, 13, 18, [[518, 548]]);
      }
    }

    // 7. Seamless wrap-around 6-pane cockpit windshield (close to spine = no white forehead gap!)
    const isA350 = spec.id === 'a359';
    if (isA350) {
      // Iconic Airbus A350 black "raccoon mask" wrap-around visor
      c.fillStyle = '#0f172a';
      c.beginPath();
      c.moveTo(918, 3);
      c.quadraticCurveTo(926, 40, 902, 72);
      c.lineTo(840, 72);
      c.quadraticCurveTo(852, 42, 868, 3);
      c.closePath();
      c.fill();
    }

    const panes: Array<Array<[number, number]>> = [
      // Front main windshield pane (hugs spine at y=5 leaving only a thin center pillar)
      [
        [884, 5],
        [916, 14],
        [908, 42],
        [878, 38],
      ],
      // First Officer / Captain side-forward pane
      [
        [874, 42],
        [904, 45],
        [896, 68],
        [866, 66],
      ],
      // Rear cockpit sliding side window
      [
        [854, 44],
        [864, 45],
        [858, 67],
        [844, 65],
      ],
    ];
    for (const poly of panes) {
      c.fillStyle = '#0a1220';
      c.strokeStyle = isA350 ? '#1e293b' : '#cbd5e1';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) c.lineTo(poly[i][0], poly[i][1]);
      c.closePath();
      c.fill();
      c.stroke();

      // Subtle glossy sky tint across upper glass
      c.fillStyle = 'rgba(186, 230, 253, 0.28)';
      c.beginPath();
      c.moveTo(poly[0][0] + 2, poly[0][1] + 2);
      c.lineTo(poly[1][0] - 2, poly[1][1] + 2);
      c.lineTo((poly[1][0] + poly[2][0]) * 0.5, (poly[1][1] + poly[2][1]) * 0.5);
      c.lineTo((poly[0][0] + poly[3][0]) * 0.5, (poly[0][1] + poly[3][1]) * 0.5);
      c.closePath();
      c.fill();

      // Soft cockpit instrument glow at night
      e.fillStyle = 'rgba(125, 211, 252, 0.45)';
      e.beginPath();
      e.moveTo(poly[0][0] + 2, poly[0][1] + 2);
      for (let i = 1; i < poly.length; i++) e.lineTo(poly[i][0], poly[i][1]);
      e.closePath();
      e.fill();
    }
  };

  // Draw Starboard side (+Z, v ∈ [0, 0.5]) — upright, left-to-right!
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, halfH);
  ctx.clip();
  emCtx.save();
  emCtx.beginPath();
  emCtx.rect(0, 0, W, halfH);
  emCtx.clip();
  drawSide(ctx, emCtx, false);
  emCtx.restore();
  ctx.restore();

  // Draw Port side (-Z, v ∈ [0.5, 1.0]) — flipped vertically so y=0 (top spine) maps to v=1.0,
  // preserving exact nose/tail station alignment (u=0 tail -> u=1 nose)!
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, halfH, W, halfH);
  ctx.clip();
  ctx.translate(0, H);
  ctx.scale(1, -1);
  emCtx.save();
  emCtx.beginPath();
  emCtx.rect(0, halfH, W, halfH);
  emCtx.clip();
  emCtx.translate(0, H);
  emCtx.scale(1, -1);
  drawSide(ctx, emCtx, true);
  emCtx.restore();
  ctx.restore();

  const map = new THREE.CanvasTexture(colCanvas);
  map.flipY = false;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.flipY = false;
  emissiveMap.wrapS = THREE.ClampToEdgeWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 8;
  emissiveMap.needsUpdate = true;

  const set = { map, emissiveMap };
  fuselageCache.set(key, set);
  return set;
}

const wingTexCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a detailed 512x512 composite wing surface texture.
 * UV convention: u = chordFrac (0 = leading edge -> 1 = trailing edge),
 *                v = spanFrac  (0 = root -> 1 = tip).
 */
export function getWingSurfaceTexture(isYellowCargo: boolean, isProp: boolean): THREE.CanvasTexture {
  const key = `${isYellowCargo ? 'Y' : 'W'}_${isProp ? 'P' : 'J'}`;
  const cached = wingTexCache.get(key);
  if (cached) return cached;

  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  // Base composite skin
  ctx.fillStyle = isYellowCargo ? '#facc15' : '#e5e9ef';
  ctx.fillRect(0, 0, S, S);

  // Subtle spanwise chord shading so wings read with rich metallic volume
  const chordGrad = ctx.createLinearGradient(0, 0, S, 0);
  chordGrad.addColorStop(0.0, 'rgba(255,255,255,0.22)');
  chordGrad.addColorStop(0.28, 'rgba(255,255,255,0.06)');
  chordGrad.addColorStop(0.68, 'rgba(15,23,42,0.06)');
  chordGrad.addColorStop(1.0, 'rgba(15,23,42,0.14)');
  ctx.fillStyle = chordGrad;
  ctx.fillRect(0, 0, S, S);

  // Darker center wing-box torsion panel (corogard)
  if (!isYellowCargo) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.fillRect(S * 0.16, 0, S * 0.5, S * 0.88);
  }

  // Polished metallic silver leading-edge anti-ice slat strip (u ∈ [0, 0.13])
  const leGrad = ctx.createLinearGradient(0, 0, S * 0.135, 0);
  leGrad.addColorStop(0.0, '#f8fafc');
  leGrad.addColorStop(0.55, '#cbd5e1');
  leGrad.addColorStop(1.0, '#94a3b8');
  ctx.fillStyle = leGrad;
  ctx.fillRect(0, 0, S * 0.13, S);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.fillRect(S * 0.13, 0, 2, S);

  // Rib & panel seams
  ctx.strokeStyle = isYellowCargo ? 'rgba(120, 53, 15, 0.16)' : 'rgba(15, 23, 42, 0.11)';
  ctx.lineWidth = 1.2;
  for (let i = 1; i < 8; i++) {
    const vy = (S / 8) * i;
    ctx.beginPath();
    ctx.moveTo(0, vy);
    ctx.lineTo(S, vy);
    ctx.stroke();
  }
  for (const ux of [0.24, 0.42, 0.58]) {
    ctx.beginPath();
    ctx.moveTo(S * ux, 0);
    ctx.lineTo(S * ux, S);
    ctx.stroke();
  }

  // Spoilers, flaps & ailerons hinge lines (u = 0.68..0.96)
  ctx.strokeStyle = isYellowCargo ? 'rgba(120, 53, 15, 0.34)' : 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(S * 0.68, 0);
  ctx.lineTo(S * 0.68, S * 0.96);
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(S * 0.78, 0);
  ctx.lineTo(S * 0.78, S * 0.78);
  ctx.stroke();
  // Individual spoiler panel cuts
  for (let i = 1; i <= 5; i++) {
    const sy = S * (0.1 + i * 0.115);
    ctx.beginPath();
    ctx.moveTo(S * 0.68, sy);
    ctx.lineTo(S * 0.78, sy);
    ctx.stroke();
  }
  // Aileron cut line near tip
  ctx.beginPath();
  ctx.moveTo(S * 0.78, S * 0.78);
  ctx.lineTo(S, S * 0.78);
  ctx.stroke();
  // Flap edge bevel shading
  ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.fillRect(S * 0.78, 0, S * 0.22, S * 0.98);

  // Overwing emergency exit walkway lines on passenger jets
  if (!isYellowCargo && !isProp) {
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.72)';
    ctx.lineWidth = 3;
    ctx.strokeRect(S * 0.24, S * 0.04, S * 0.4, S * 0.28);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(S * 0.22, S * 0.35);
    ctx.lineTo(S * 0.66, S * 0.35);
    ctx.stroke();
    ctx.setLineDash([]);
    // Subtle dark non-slip walkway strip near root
    ctx.fillStyle = 'rgba(51, 65, 85, 0.14)';
    ctx.fillRect(S * 0.25, S * 0.05, S * 0.38, S * 0.07);
  }

  const tex = finalizeTexture(c, 1, 1, true);
  tex.flipY = false;
  wingTexCache.set(key, tex);
  return tex;
}

let cachedFanFaceTex: THREE.CanvasTexture | null = null;

/**
 * Generates a realistic 256x256 radial turbofan face with 22 curved swept blades.
 */
export function getTurbofanFaceTexture(): THREE.CanvasTexture {
  if (cachedFanFaceTex) return cachedFanFaceTex;
  const S = 256;
  const cx = S * 0.5;
  const cy = S * 0.5;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  // Dark metallic intake recess background
  const bg = ctx.createRadialGradient(cx, cy, S * 0.08, cx, cy, S * 0.5);
  bg.addColorStop(0.0, '#1e293b');
  bg.addColorStop(0.65, '#090d16');
  bg.addColorStop(1.0, '#020617');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // 22 curved wide-chord swept titanium fan blades
  const blades = 22;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const bladeGrad = ctx.createLinearGradient(0, -14, S * 0.44, 14);
    bladeGrad.addColorStop(0.0, '#334155');
    bladeGrad.addColorStop(0.55, '#64748b');
    bladeGrad.addColorStop(1.0, '#1e293b');
    ctx.fillStyle = bladeGrad;
    ctx.beginPath();
    ctx.moveTo(S * 0.08, -6);
    ctx.quadraticCurveTo(S * 0.28, -16, S * 0.46, -4);
    ctx.lineTo(S * 0.46, 10);
    ctx.quadraticCurveTo(S * 0.28, 2, S * 0.08, 8);
    ctx.closePath();
    ctx.fill();
    // Metallic leading-edge glint
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(S * 0.1, -6);
    ctx.quadraticCurveTo(S * 0.28, -15, S * 0.45, -3);
    ctx.stroke();
    ctx.restore();
  }

  // Dark shroud ring & metallic hub
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.47, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.115, 0, Math.PI * 2);
  ctx.stroke();

  cachedFanFaceTex = finalizeTexture(c, 1, 1, true);
  return cachedFanFaceTex;
}

const aircraftShadowCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a soft feathered top-down ambient-occlusion contact shadow matching an aircraft's silhouette.
 * Canvas +X maps to aircraft nose (+X), centered at (128, 128).
 */
export function createAircraftContactShadowTexture(spec: AircraftSpec): THREE.CanvasTexture {
  const cached = aircraftShadowCache.get(spec.id);
  if (cached) return cached;

  const S = 256;
  const cx = S * 0.5;
  const cy = S * 0.5;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  const isProp = spec.engine === 'turboprop';
  const drawSilhouette = () => {
    // Fuselage tube shadow
    ctx.beginPath();
    ctx.ellipse(cx, cy, S * 0.34, S * (spec.isWidebody ? 0.068 : 0.052), 0, 0, Math.PI * 2);
    ctx.fill();
    // Main swept wings
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + S * 0.08, cy);
      ctx.lineTo(cx - S * (isProp ? 0.02 : 0.15), cy + side * S * 0.39);
      ctx.lineTo(cx - S * (isProp ? 0.09 : 0.22), cy + side * S * 0.38);
      ctx.lineTo(cx - S * 0.11, cy);
      ctx.closePath();
      ctx.fill();
      // Horizontal stabilizer
      ctx.beginPath();
      ctx.moveTo(cx - S * 0.24, cy);
      ctx.lineTo(cx - S * 0.34, cy + side * S * 0.15);
      ctx.lineTo(cx - S * 0.38, cy + side * S * 0.14);
      ctx.lineTo(cx - S * 0.33, cy);
      ctx.closePath();
      ctx.fill();
    }
    // Engine nacelle blobs
    const ezs = spec.engineCount === 4 ? [0.12, 0.23] : [0.12];
    for (const side of [-1, 1]) {
      for (const ez of ezs) {
        ctx.beginPath();
        ctx.ellipse(cx + S * (ez > 0.18 ? -0.02 : 0.04), cy + side * S * ez, S * 0.055, S * 0.032, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // Multi-pass soft feathering
  ctx.save();
  if (typeof ctx.filter === 'string') {
    ctx.filter = 'blur(12px)';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
    drawSilhouette();
    ctx.filter = 'blur(5px)';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    drawSilhouette();
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    drawSilhouette();
  }
  ctx.restore();

  // Soft extra grounding core right under belly & main landing gear
  const core = ctx.createRadialGradient(cx, cy, S * 0.02, cx, cy, S * 0.2);
  core.addColorStop(0.0, 'rgba(15, 23, 42, 0.36)');
  core.addColorStop(1.0, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, S, S);

  const tex = finalizeTexture(c, 1, 1, true);
  aircraftShadowCache.set(spec.id, tex);
  return tex;
}

let cachedVehShadowTex: THREE.CanvasTexture | null = null;

/**
 * Generates a soft feathered 128x128 oval AO contact shadow for ground vehicles.
 */
export function getVehicleContactShadowTexture(): THREE.CanvasTexture {
  if (cachedVehShadowTex) return cachedVehShadowTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.06, S * 0.5, S * 0.5, S * 0.46);
  grad.addColorStop(0.0, 'rgba(15, 23, 42, 0.52)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.24)');
  grad.addColorStop(1.0, 'rgba(15, 23, 42, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  cachedVehShadowTex = finalizeTexture(c, 1, 1, true);
  return cachedVehShadowTex;
}
