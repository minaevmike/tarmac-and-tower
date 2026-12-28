import type { CameraState } from './types';

export const TILE_W = 54;
export const TILE_H = 27;
export const ELEV_SCALE = 27;

/** Convert world coordinates (wx, wy, wz) to unscaled isometric coordinates. */
export function isoToScreen(wx: number, wy: number, wz = 0): { x: number; y: number } {
  return {
    x: (wx - wy) * (TILE_W * 0.5),
    y: (wx + wy) * (TILE_H * 0.5) - wz * ELEV_SCALE,
  };
}

/** Exact inverse of isoToScreen at ground plane (wz = 0). */
export function screenToIso(sx: number, sy: number): { x: number; y: number } {
  const hw = TILE_W * 0.5;
  const hh = TILE_H * 0.5;
  const wx = (sx / hw + sy / hh) * 0.5;
  const wy = (sy / hh - sx / hw) * 0.5;
  return { x: wx, y: wy };
}

/** Convert world coordinates to canvas CSS pixel coordinates. */
export function worldToCanvas(
  wx: number,
  wy: number,
  wz: number,
  cam: CameraState,
  viewW: number,
  viewH: number
): { x: number; y: number } {
  const p = isoToScreen(wx, wy, wz);
  const c = isoToScreen(cam.x, cam.y, 0);
  return {
    x: viewW * 0.5 + (p.x - c.x) * cam.zoom,
    y: viewH * 0.5 + (p.y - c.y) * cam.zoom,
  };
}

/** Convert canvas CSS pixel coordinates to world ground coordinates (wz = 0). */
export function canvasToWorld(
  cx: number,
  cy: number,
  cam: CameraState,
  viewW: number,
  viewH: number
): { x: number; y: number } {
  const c = isoToScreen(cam.x, cam.y, 0);
  const sx = c.x + (cx - viewW * 0.5) / cam.zoom;
  const sy = c.y + (cy - viewH * 0.5) / cam.zoom;
  return screenToIso(sx, sy);
}

/** Project a world-space heading vector to canvas-space angle & length factor. */
export function projectDirection(
  heading: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  originX: number,
  originY: number
): { angle: number; ux: number; uy: number } {
  const p0 = worldToCanvas(originX, originY, 0, cam, viewW, viewH);
  const p1 = worldToCanvas(originX + Math.cos(heading), originY + Math.sin(heading), 0, cam, viewW, viewH);
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  return { angle: Math.atan2(dy, dx), ux: dx / len, uy: dy / len };
}

export function drawIsoPoly(
  ctx: CanvasRenderingContext2D,
  points: Array<[number, number, number?]>,
  cam: CameraState,
  viewW: number,
  viewH: number,
  fill?: string | CanvasGradient | CanvasPattern,
  stroke?: string,
  lineWidth = 1
): void {
  if (points.length < 3) return;
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const [wx, wy, wz = 0] = points[i];
    const p = worldToCanvas(wx, wy, wz, cam, viewW, viewH);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function drawIsoRect(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  z: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  fill?: string | CanvasGradient | CanvasPattern,
  stroke?: string,
  lineWidth = 1
): void {
  drawIsoPoly(
    ctx,
    [
      [x1, y1, z],
      [x2, y1, z],
      [x2, y2, z],
      [x1, y2, z],
    ],
    cam,
    viewW,
    viewH,
    fill,
    stroke,
    lineWidth
  );
}

/**
 * Draw an extruded 2.5D isometric box spanning [x1..x2, y1..y2, zBase..zBase+height].
 * Visible faces are +y (south-west face), +x (south-east face), and top face.
 */
export function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  zBase: number,
  height: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  topColor: string,
  leftFaceColor: string,
  rightFaceColor: string,
  strokeColor?: string
): void {
  const zTop = zBase + height;

  // Front-left (+y edge: x1..x2, y=y2)
  drawIsoPoly(
    ctx,
    [
      [x1, y2, zBase],
      [x2, y2, zBase],
      [x2, y2, zTop],
      [x1, y2, zTop],
    ],
    cam,
    viewW,
    viewH,
    leftFaceColor,
    strokeColor,
    0.8
  );

  // Front-right (+x edge: x=x2, y1..y2)
  drawIsoPoly(
    ctx,
    [
      [x2, y1, zBase],
      [x2, y2, zBase],
      [x2, y2, zTop],
      [x2, y1, zTop],
    ],
    cam,
    viewW,
    viewH,
    rightFaceColor,
    strokeColor,
    0.8
  );

  // Top face
  drawIsoPoly(
    ctx,
    [
      [x1, y1, zTop],
      [x2, y1, zTop],
      [x2, y2, zTop],
      [x1, y2, zTop],
    ],
    cam,
    viewW,
    viewH,
    topColor,
    strokeColor,
    0.8
  );
}

/** Draw an isometric vertical cylinder (used for fuel tanks and tower base). */
export function drawIsoCylinder(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  zBase: number,
  height: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  topColor: string,
  sideColorLeft: string,
  sideColorRight: string
): void {
  const bot = worldToCanvas(cx, cy, zBase, cam, viewW, viewH);
  const top = worldToCanvas(cx, cy, zBase + height, cam, viewW, viewH);
  const rx = radius * TILE_W * 0.5 * cam.zoom * Math.SQRT2;
  const ry = radius * TILE_H * 0.5 * cam.zoom * Math.SQRT2;

  const grad = ctx.createLinearGradient(bot.x - rx, bot.y, bot.x + rx, bot.y);
  grad.addColorStop(0, sideColorLeft);
  grad.addColorStop(0.55, topColor);
  grad.addColorStop(1, sideColorRight);

  ctx.beginPath();
  ctx.moveTo(top.x - rx, top.y);
  ctx.lineTo(bot.x - rx, bot.y);
  ctx.ellipse(bot.x, bot.y, rx, ry, 0, Math.PI, 0, true);
  ctx.lineTo(top.x + rx, top.y);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Top cap
  ctx.beginPath();
  ctx.ellipse(top.x, top.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = topColor;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = Math.max(0.8, 0.8 * cam.zoom);
  ctx.stroke();
}
