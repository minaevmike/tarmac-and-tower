import * as THREE from 'three';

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

export function createGrassTexture(): THREE.CanvasTexture {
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
  return finalizeTexture(c, 26, 26, true);
}

export function createAsphaltTexture(rx = 6, ry = 1): THREE.CanvasTexture {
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
  return finalizeTexture(c, rx, ry, true);
}

export function createConcreteApronTexture(): THREE.CanvasTexture {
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
  return finalizeTexture(c, 5, 2, true);
}

export function createRunwayTexture(): THREE.CanvasTexture {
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

  // Threshold zebra bars (west 08 & east 26)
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

  // Crisp "08" and "26" runway numerals oriented facing approach direction
  ctx.fillStyle = 'rgba(248,250,252,0.94)';
  ctx.font = '900 84px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.save();
  ctx.translate(200, H / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('08', 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(W - 200, H / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('26', 0, 0);
  ctx.restore();

  return finalizeTexture(c, 1, 1, true);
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
    // easyJet subtle white italic bar
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(36, 110, 184, 34);
  }

  const tex = finalizeTexture(c, 1, 1, true);
  tailCache.set(iata, tex);
  return tex;
}

export function createTerminalSignTexture(): THREE.CanvasTexture {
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
  ctx.font = '800 44px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('INNSBRUCK · INN', W / 2, H / 2 + 2);
  return finalizeTexture(c, 1, 1, true);
}

export function createWaterTexture(): THREE.CanvasTexture {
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
  return finalizeTexture(c, 8, 1.5, true);
}
