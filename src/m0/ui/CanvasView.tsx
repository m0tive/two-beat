import { useEffect, useRef } from 'react';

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
}: {
  draw: DrawFn;
  animate?: boolean;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  }, [draw]);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    let raf = 0;
    const paint = () => {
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
    if (animate) raf = requestAnimationFrame(loop);
    else paint();
    const ro = new ResizeObserver(() => {
      if (!animate) paint();
    });
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [animate, draw]);

  return <canvas ref={ref} className={className} role="img" aria-label={label} />;
}
