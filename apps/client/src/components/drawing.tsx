import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MAX_POINTS_PER_STROKE,
  MAX_STROKE_TIME,
  type BrushWidth,
  type DrawingPayload,
  type InkColor,
  type Stroke,
  type StrokePoint,
} from '@exquisite-chain/shared-types';
import {
  canvasDpr,
  clampToCanvas,
  drawingStrokes,
  paintDrawing,
} from '../lib/drawing';
import { cx } from './ui';
import styles from './drawing.module.css';

// ---------------------------------------------------------------------------
// Read-only drawing surface (reveal, interpret preview, ballots, receipts)
// ---------------------------------------------------------------------------

interface DrawingViewProps {
  drawing: DrawingPayload | readonly Stroke[];
  /** Accessible label for the drawing. */
  label: string;
  className?: string;
  /** Paper grid background on by default; off for thumbnails is still on, just smaller squares. */
  grid?: 'full' | 'compact' | 'none';
}

export function DrawingView({ drawing, label, className, grid = 'full' }: DrawingViewProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokes = useMemo(() => drawingStrokes(drawing), [drawing]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return undefined;

    const paint = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const dpr = canvasDpr();
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      paintDrawing(ctx, strokes, width, height);
    };

    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [strokes]);

  return (
    <div
      ref={wrapRef}
      className={cx(
        styles.paper,
        grid === 'compact' && styles.paperCompact,
        grid === 'none' && styles.paperPlain,
        className,
      )}
      role="img"
      aria-label={label}
    >
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Interactive drawing canvas
// ---------------------------------------------------------------------------

interface DrawingCanvasProps {
  strokes: readonly Stroke[];
  onStroke: (stroke: Stroke) => void;
  width: BrushWidth;
  color: InkColor;
  disabled?: boolean;
  label: string;
  className?: string;
}

/** Pointer-driven canvas. Points are stored in the canonical 900×600 space. */
export function DrawingCanvas({
  strokes,
  onStroke,
  width,
  color,
  disabled = false,
  label,
  className,
}: DrawingCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<Stroke | null>(null);
  const startRef = useRef(0);
  const lastPointTimeRef = useRef(0);
  const strokesRef = useRef(strokes);
  const onStrokeRef = useRef(onStroke);
  const [active, setActive] = useState(false);

  strokesRef.current = strokes;
  onStrokeRef.current = onStroke;

  const repaint = () => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const rect = wrap.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const dpr = canvasDpr();
    const widthPx = Math.max(1, Math.round(rect.width * dpr));
    const heightPx = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== widthPx || canvas.height !== heightPx) {
      canvas.width = widthPx;
      canvas.height = heightPx;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const all = liveRef.current ? [...strokesRef.current, liveRef.current] : strokesRef.current;
    paintDrawing(ctx, all, widthPx, heightPx);
  };

  useEffect(() => {
    repaint();
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const observer = new ResizeObserver(repaint);
    observer.observe(wrap);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes]);

  // Cancel an in-flight stroke if the turn ends underneath the pointer.
  useEffect(() => {
    if (!disabled) return;
    liveRef.current = null;
    setActive(false);
    repaint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): StrokePoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const x = clampToCanvas(((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH, CANVAS_WIDTH);
    const y = clampToCanvas(((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT, CANVAS_HEIGHT);
    const t = Math.min(MAX_STROKE_TIME, Math.max(0, Math.round(performance.now() - startRef.current)));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, t };
  };

  const handleDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const point = pointFromEvent(event);
    if (!point) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort (older browsers).
    }
    startRef.current = performance.now();
    lastPointTimeRef.current = startRef.current;
    liveRef.current = { color, width, points: [{ ...point, t: 0 }] };
    setActive(true);
    repaint();
  };

  const handleMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const live = liveRef.current;
    if (!live) return;
    event.preventDefault();
    if (live.points.length >= MAX_POINTS_PER_STROKE) return;
    const last = live.points[live.points.length - 1];
    if (!last) return;
    const now = performance.now();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const nx = clampToCanvas(((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH, CANVAS_WIDTH);
    const ny = clampToCanvas(((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT, CANVAS_HEIGHT);
    const distance = Math.hypot(nx - last.x, ny - last.y);
    // Keep vector payloads small: sample by distance and by time for slow, deliberate marks.
    if (distance < 0.9 && now - lastPointTimeRef.current < 28) return;
    if (live.points.length === 1 && distance < 0.6) return;
    const t = Math.min(MAX_STROKE_TIME, Math.max(0, Math.round(now - startRef.current)));
    live.points.push({
      x: Math.round(nx * 10) / 10,
      y: Math.round(ny * 10) / 10,
      t,
    });
    lastPointTimeRef.current = now;
    repaint();
  };

  const finishStroke = (event?: ReactPointerEvent<HTMLCanvasElement>) => {
    const live = liveRef.current;
    if (!live) return;
    liveRef.current = null;
    setActive(false);
    if (event) {
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // ignore
      }
    }
    if (live.points.length > 0) {
      onStrokeRef.current({ color: live.color, width: live.width, points: live.points });
    } else {
      repaint();
    }
  };

  return (
    <div ref={wrapRef} className={cx(styles.paper, styles.interactive, className)}>
      <canvas
        ref={canvasRef}
        className={cx(styles.canvas, styles.drawCanvas)}
        role="img"
        aria-label={label}
        data-drawing={active ? 'active' : 'idle'}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onLostPointerCapture={finishStroke}
      />
      <div className={styles.marginLine} aria-hidden="true" />
    </div>
  );
}
