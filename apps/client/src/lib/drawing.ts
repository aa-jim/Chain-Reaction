import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  INK_COLORS,
  type DrawingPayload,
  type InkColor,
  type Stroke,
} from '@exquisite-chain/shared-types';

const inkCache = new Map<InkColor, string>();

/**
 * Resolves canvas ink colours from the CSS custom properties in tokens.css
 * (canvas 2D contexts cannot consume var() directly).
 */
export function resolveInkColor(color: InkColor): string {
  const cached = inkCache.get(color);
  if (cached) return cached;
  let value = '';
  try {
    value = getComputedStyle(document.documentElement).getPropertyValue(`--ink-${color}`).trim();
  } catch {
    value = '';
  }
  if (!value) value = 'CanvasText';
  inkCache.set(color, value);
  return value;
}

/** Paints a single stroke in canonical 900×600 coordinates (the caller applies the transform). */
export function paintStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const points = stroke.points;
  if (points.length === 0) return;

  const ink = resolveInkColor(stroke.color);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const first = points[0];
  if (!first) return;

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(first.x, first.y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index];
    const next = points[index + 1];
    if (!point || !next) continue;
    ctx.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  }
  const last = points[points.length - 1];
  if (last) ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

/**
 * Paints every stroke onto a backing store of `widthPx` × `heightPx`, mapping the canonical
 * 900×600 vector space onto the whole surface (aspect ratio is enforced by CSS).
 */
export function paintDrawing(
  ctx: CanvasRenderingContext2D,
  strokes: readonly Stroke[],
  widthPx: number,
  heightPx: number,
): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, widthPx, heightPx);
  ctx.setTransform(widthPx / CANVAS_WIDTH, 0, 0, heightPx / CANVAS_HEIGHT, 0, 0);
  for (const stroke of strokes) paintStroke(ctx, stroke);
  ctx.restore();
}

/** Picks a device pixel ratio that keeps the canvas crisp without wasting memory on large screens. */
export function canvasDpr(): number {
  return Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);
}

export function clampToCanvas(value: number, max: number): number {
  return Math.min(Math.max(value, 0), max);
}

export function drawingStrokes(drawing: DrawingPayload | readonly Stroke[]): readonly Stroke[] {
  if ('strokes' in drawing) return drawing.strokes;
  return drawing;
}

export function countDrawingPoints(strokes: readonly Stroke[]): number {
  let total = 0;
  for (const stroke of strokes) total += stroke.points.length;
  return total;
}

export function emptyDrawing(): DrawingPayload {
  return { strokes: [] };
}

export function isInkColor(value: string): value is InkColor {
  return (INK_COLORS as readonly string[]).includes(value);
}
