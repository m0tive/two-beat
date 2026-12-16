import { useEffect, useRef } from 'react';
import type { AudioEngine } from '../audio/api.ts';

const WINDOW_S = 6;
const MIN_DB = -90;
const MAX_DB = -10;
const METER_W = 14;

interface Pt {
  t: number;
  db: number;
}

/**
 * Live loudness trace + meter. Draws from refs in a rAF loop; React never re-renders per frame.
 */
export function Trace({ engine }: { engine: AudioEngine }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const levels: Pt[] = [];
    const onsets: number[] = [];
    let last = MIN_DB;

    const offLevel = engine.onLevel((f) => {
      levels.push({ t: f.t, db: f.db });
      last = f.db;
      const cutoff = f.t - WINDOW_S - 1;
      while (levels.length > 0 && (levels[0] as Pt).t < cutoff) levels.shift();
    });
    const offOnset = engine.onOnset((o) => {
      onsets.push(o.t);
      if (onsets.length > 64) onsets.shift();
    });

    let raf = 0;
    let cssW = 0;
    let cssH = 0;
    const yOf = (db: number) => {
      const c = Math.min(MAX_DB, Math.max(MIN_DB, db));
      return cssH - ((c - MIN_DB) / (MAX_DB - MIN_DB)) * cssH;
    };

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w !== cssW || h !== cssH) {
        cssW = w;
        cssH = h;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#f6f1e6';
      ctx.fillRect(0, 0, cssW, cssH);

      const plotW = cssW - METER_W - 4;
      const now = engine.context.currentTime;
      const xOf = (t: number) => plotW - ((now - t) / WINDOW_S) * plotW;

      // grid
      ctx.strokeStyle = 'rgba(30,27,24,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const db of [-70, -50, -30]) {
        ctx.moveTo(0, yOf(db));
        ctx.lineTo(plotW, yOf(db));
      }
      ctx.stroke();

      // gate
      const gate = engine.getDetectorParams().gateDb;
      ctx.strokeStyle = '#6b5b45';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, yOf(gate));
      ctx.lineTo(plotW, yOf(gate));
      ctx.stroke();
      ctx.setLineDash([]);

      // trace
      ctx.strokeStyle = '#1e1b18';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let first = true;
      for (const p of levels) {
        const x = xOf(p.t);
        if (x < 0) continue;
        if (first) ctx.moveTo(x, yOf(p.db));
        else ctx.lineTo(x, yOf(p.db));
        first = false;
      }
      ctx.stroke();

      // onset ticks
      ctx.strokeStyle = '#c8312b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (const t of onsets) {
        const x = xOf(t);
        if (x < 0 || x > plotW) continue;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cssH);
      }
      ctx.stroke();

      // meter
      const my = yOf(last);
      ctx.fillStyle = '#e4dccb';
      ctx.fillRect(cssW - METER_W, 0, METER_W, cssH);
      ctx.fillStyle = last > gate ? '#c8312b' : '#8c7f6c';
      ctx.fillRect(cssW - METER_W, my, METER_W, cssH - my);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      offLevel();
      offOnset();
    };
  }, [engine]);

  return <canvas ref={canvasRef} className="trace-canvas" aria-label="Live loudness trace" />;
}
