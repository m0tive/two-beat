import { useEffect, useRef } from 'react';
import { fontsReady } from './palette.ts';
import { useNoTouchGestures } from '../../ui/useNoTouchGestures.ts';

export type DrawFn = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/**
 * A canvas that fills its box. With `animate` it redraws from requestAnimationFrame (draw reads
 * refs; React never re-renders for it). Otherwise it redraws when `draw` changes or on resize.
 */
export function CanvasView({
  draw,
  animate = false,
  className,
  label,
  noGestures = false,
}: {
  draw: DrawFn;
  animate?: boolean;
  className?: string;
  label?: string;
  /** Stop iOS pinch/scroll/selection gestures on the canvas (taps still click). */
  noGestures?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useNoTouchGestures(ref, { enabled: noGestures, blockTaps: false });
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  }, [draw]);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    let raf = 0;
    let cancelled = false;
    // Canvas text must not stick on the fallback face: draw nothing until the web fonts are in.
    let fontsOk = false;
    const paint = () => {
      if (!fontsOk) return;
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawRef.current(g, w, h);
    };
    const loop = () => {
      paint();
      raf = requestAnimationFrame(loop);
    };
    void fontsReady().then(() => {
      if (cancelled) return;
      fontsOk = true;
      if (animate) raf = requestAnimationFrame(loop);
      else paint();
    });
    const ro = new ResizeObserver(() => {
      if (!animate) paint();
    });
    ro.observe(canvas);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [animate, draw]);

  return <canvas ref={ref} className={className} role="img" aria-label={label} />;
}
