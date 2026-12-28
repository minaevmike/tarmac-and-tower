// Cached procedural offscreen CanvasPatterns for tactile 2.5D diorama surfaces

type PaletteKey = 'day' | 'dusk' | 'night';

interface PatternCache {
  grass: Partial<Record<PaletteKey, CanvasPattern | null>>;
  asphalt: Partial<Record<PaletteKey, CanvasPattern | null>>;
  concrete: Partial<Record<PaletteKey, CanvasPattern | null>>;
  water: Partial<Record<PaletteKey, CanvasPattern | null>>;
}

const cache: PatternCache = {
  grass: {},
  asphalt: {},
  concrete: {},
  water: {},
};

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function resolvePaletteKey(nightFactor: number, sunsetFactor: number): PaletteKey {
  if (nightFactor > 0.5) return 'night';
  if (sunsetFactor > 0.35) return 'dusk';
  return 'day';
}

export function getGrassPattern(
  ctx: CanvasRenderingContext2D,
  nightFactor: number,
  sunsetFactor: number
): CanvasPattern | string {
  const key = resolvePaletteKey(nightFactor, sunsetFactor);
  if (key in cache.grass && cache.grass[key]) return cache.grass[key]!;

  const size = 128;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return '#6f9f5d';

  const base =
    key === 'night' ? '#1c3329' : key === 'dusk' ? '#587846' : '#73a35a';
  const warm =
    key === 'night' ? '#244133' : key === 'dusk' ? '#6c8b4f' : '#85b564';
  const cool =
    key === 'night' ? '#152720' : key === 'dusk' ? '#466338' : '#618f4b';

  octx.fillStyle = base;
  octx.fillRect(0, 0, size, size);

  const rand = seededRandom(1337);
  // Soft organic meadow blotches
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 14;
    octx.fillStyle = rand() > 0.45 ? warm : cool;
    octx.globalAlpha = 0.22 + rand() * 0.16;
    octx.beginPath();
    octx.ellipse(x, y, r, r * 0.6, rand() * Math.PI, 0, Math.PI * 2);
    octx.fill();
  }

  // Fine grass blade speckles
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    octx.fillStyle = rand() > 0.5 ? 'rgba(255,255,235,0.09)' : 'rgba(15,35,20,0.12)';
    octx.globalAlpha = 1;
    octx.fillRect(x, y, 2, 1.5);
  }

  const pat = ctx.createPattern(off, 'repeat');
  cache.grass[key] = pat;
  return pat ?? base;
}

export function getAsphaltPattern(
  ctx: CanvasRenderingContext2D,
  nightFactor: number,
  sunsetFactor: number
): CanvasPattern | string {
  const key = resolvePaletteKey(nightFactor, sunsetFactor);
  if (key in cache.asphalt && cache.asphalt[key]) return cache.asphalt[key]!;

  const size = 96;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return '#3a424d';

  const base =
    key === 'night' ? '#202630' : key === 'dusk' ? '#363d47' : '#3d4550';
  octx.fillStyle = base;
  octx.fillRect(0, 0, size, size);

  const rand = seededRandom(4242);
  // Subtle tarmac aggregate grain
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const light = rand() > 0.48;
    octx.fillStyle = light ? 'rgba(226, 232, 240, 0.08)' : 'rgba(10, 15, 24, 0.16)';
    octx.fillRect(x, y, 1.5 + rand() * 1.2, 1.5);
  }

  // Slight worn patches
  for (let i = 0; i < 14; i++) {
    octx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
    octx.beginPath();
    octx.arc(rand() * size, rand() * size, 8 + rand() * 14, 0, Math.PI * 2);
    octx.fill();
  }

  const pat = ctx.createPattern(off, 'repeat');
  cache.asphalt[key] = pat;
  return pat ?? base;
}

export function getConcreteApronPattern(
  ctx: CanvasRenderingContext2D,
  nightFactor: number,
  sunsetFactor: number
): CanvasPattern | string {
  const key = resolvePaletteKey(nightFactor, sunsetFactor);
  if (key in cache.concrete && cache.concrete[key]) return cache.concrete[key]!;

  const size = 96;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return '#9aa3ad';

  const base =
    key === 'night' ? '#3d4654' : key === 'dusk' ? '#86898f' : '#9ca5ae';
  octx.fillStyle = base;
  octx.fillRect(0, 0, size, size);

  const rand = seededRandom(7777);
  // Subtle concrete slab tonal blocks
  const step = 32;
  for (let gx = 0; gx < size; gx += step) {
    for (let gy = 0; gy < size; gy += step) {
      const shade = (rand() - 0.5) * 0.09;
      octx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(15,23,42,${-shade})`;
      octx.fillRect(gx, gy, step, step);
    }
  }

  // Expansion joint lines
  octx.strokeStyle = key === 'night' ? 'rgba(15,23,42,0.45)' : 'rgba(51,65,85,0.22)';
  octx.lineWidth = 1;
  for (let i = 0; i <= size; i += step) {
    octx.beginPath();
    octx.moveTo(i + 0.5, 0);
    octx.lineTo(i + 0.5, size);
    octx.stroke();
    octx.beginPath();
    octx.moveTo(0, i + 0.5);
    octx.lineTo(size, i + 0.5);
    octx.stroke();
  }

  // Fine mineral grain
  for (let i = 0; i < 220; i++) {
    octx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.09)';
    octx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  const pat = ctx.createPattern(off, 'repeat');
  cache.concrete[key] = pat;
  return pat ?? base;
}

export function getWaterPattern(
  ctx: CanvasRenderingContext2D,
  nightFactor: number,
  sunsetFactor: number
): CanvasPattern | string {
  const key = resolvePaletteKey(nightFactor, sunsetFactor);
  if (key in cache.water && cache.water[key]) return cache.water[key]!;

  const size = 96;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return '#4ca2be';

  const base =
    key === 'night' ? '#1c445c' : key === 'dusk' ? '#497d99' : '#4fa6c2';
  octx.fillStyle = base;
  octx.fillRect(0, 0, size, size);

  const rand = seededRandom(9090);
  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 10 + rand() * 18;
    octx.strokeStyle =
      key === 'night' ? 'rgba(148, 210, 240, 0.14)' : 'rgba(240, 252, 255, 0.25)';
    octx.lineWidth = 1.4;
    octx.beginPath();
    octx.moveTo(x, y);
    octx.quadraticCurveTo(x + w * 0.5, y - 2, x + w, y);
    octx.stroke();
  }

  const pat = ctx.createPattern(off, 'repeat');
  cache.water[key] = pat;
  return pat ?? base;
}
