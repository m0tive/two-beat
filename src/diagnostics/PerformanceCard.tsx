import { useRef } from 'react';
import { reportStore } from '../report/store.ts';
import { frameStats } from './stats.ts';
import { Card, RunButton } from './ui.tsx';
import { fmt } from '../mic/util.ts';

export function PerformanceCard() {
  const canvas = useRef<HTMLCanvasElement>(null);
  return (
    <Card
      id="performance"
      n={17}
      title="Smoothness"
      instruction="Tap Run and keep the page open for 5 seconds. Don't touch the screen."
    >
      <canvas ref={canvas} className="perf-canvas" width={300} height={80} />
      <RunButton
        id="performance"
        onRun={() =>
          new Promise<void>((resolve) => {
            const c = canvas.current;
            const ctx = c?.getContext('2d');
            const stamps: number[] = [];
            const t0 = performance.now();
            const loop = (now: number) => {
              stamps.push(now);
              if (c && ctx) {
                ctx.fillStyle = '#f6f1e6';
                ctx.fillRect(0, 0, c.width, c.height);
                ctx.fillStyle = '#c8312b';
                for (let i = 0; i < 12; i++) {
                  const x = ((now / 6 + i * 25) % (c.width + 20)) - 10;
                  const y = 40 + Math.sin(now / 200 + i) * 28;
                  ctx.beginPath();
                  ctx.arc(x, y, 8, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
              if (now - t0 < 5000) requestAnimationFrame(loop);
              else {
                const s = frameStats(stamps);
                const pct = s.frames ? (s.dropped / s.frames) * 100 : 0;
                reportStore.update('performance', {
                  status: s.fps >= 45 && pct < 5 ? 'pass' : s.fps >= 30 ? 'warn' : 'fail',
                  summary: `${fmt(s.fps, 0)} frames per second, ${s.dropped} slow frames (${fmt(pct, 1, '%')}), worst ${fmt(s.worstMs, 0, ' ms')}.`,
                  data: { ...s, droppedPercent: Math.round(pct * 10) / 10 },
                });
                resolve();
              }
            };
            requestAnimationFrame(loop);
          })
        }
      />
    </Card>
  );
}
