import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { reportStore } from '../report/store.ts';
import { getEngine } from './engine.ts';
import { iqr, matchTapsToBeats, median, round } from './stats.ts';
import { BeatCircle, Card, Question } from './ui.tsx';
import { fmt } from './util.ts';

function capture(e: RPointerEvent<HTMLElement>) {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    /* pointer may already be gone */
  }
}

export function TouchClockCard() {
  const [count, setCount] = useState(0);
  const taps = useRef<{ perfMs: number; audioS: number; delayMs: number }[]>([]);

  const finish = async () => {
    const engine = await getEngine();
    const stats = engine.clockMappingStats();
    const t = taps.current;
    // Compare spacing in perf time vs mapped audio time: should match.
    const drift: number[] = [];
    for (let i = 1; i < t.length; i++) {
      const a = t[i] as (typeof t)[number];
      const b = t[i - 1] as (typeof t)[number];
      drift.push(Math.abs((a.audioS - b.audioS) * 1000 - (a.perfMs - b.perfMs)));
    }
    const maxDrift = drift.length ? Math.max(...drift) : null;
    reportStore.update('touch-clock', {
      status: stats.method === 'outputTimestamp' && (maxDrift ?? 0) < 5 ? 'pass' : 'warn',
      summary: `Clock method: ${stats.method}, jitter ${fmt(stats.jitterMs, 2, ' ms')} (${stats.samples} samples). Tap time spacing error up to ${fmt(maxDrift, 2, ' ms')}. Touch event delay about ${fmt(median(t.map((x) => x.delayMs)), 1, ' ms')}.`,
      data: { clock: stats, taps: t, maxSpacingErrorMs: maxDrift },
    });
  };

  return (
    <Card
      id="touch-clock"
      n={10}
      title="Tap timing"
      instruction="Tap the big button 10 times, at any speed."
    >
      <button
        type="button"
        className="pad"
        onPointerDown={(e) => {
          void (async () => {
            if (count >= 10) return;
            const delayMs = performance.now() - e.timeStamp;
            const engine = await getEngine();
            void engine.context.resume().catch(() => undefined);
            taps.current.push({
              perfMs: round(e.timeStamp, 2) ?? 0,
              audioS: round(engine.perfToAudioTime(e.timeStamp), 5) ?? 0,
              delayMs: round(delayMs, 2) ?? 0,
            });
            const n = taps.current.length;
            setCount(n);
            if (n === 10) await finish();
          })();
        }}
      >
        Tap me ({count}/10)
      </button>
      {count > 0 && (
        <button
          type="button"
          className="link"
          onClick={() => {
            taps.current = [];
            setCount(0);
            reportStore.update('touch-clock', { status: 'idle', summary: '' });
          }}
        >
          Start over
        </button>
      )}
    </Card>
  );
}

export function VisualTapCard() {
  const beat = useRef<HTMLDivElement>(null);
  const taps = useRef<number[]>([]);
  const beats = useRef<number[]>([]);
  const [running, setRunning] = useState(false);
  const raf = useRef(0);

  const start = () => {
    taps.current = [];
    const t0 = performance.now() + 1500;
    const sched = Array.from({ length: 8 }, (_, i) => t0 + i * (60000 / 90));
    beats.current = sched;
    setRunning(true);
    reportStore.update('visual-tap', { status: 'running', summary: '' });
    let next = 0;
    const loop = (now: number) => {
      if (next < sched.length && now >= (sched[next] as number)) {
        const el = beat.current;
        el?.classList.add('on');
        window.setTimeout(() => el?.classList.remove('on'), 140);
        next++;
      }
      if (now < (sched.at(-1) as number) + 900) {
        raf.current = requestAnimationFrame(loop);
      } else {
        setRunning(false);
        const offsets = matchTapsToBeats(taps.current, sched, 400);
        const med = median(offsets);
        reportStore.update('visual-tap', {
          status: offsets.length >= 5 ? 'pass' : 'warn',
          summary: `Matched ${offsets.length} of 8 taps. You tapped ${fmt(med, 0, ' ms')} after the flash (spread ${fmt(iqr(offsets), 0, ' ms')}). Includes screen delay.`,
          data: {
            offsetsMs: offsets.map((o) => round(o, 1)),
            medianMs: round(med),
            iqrMs: round(iqr(offsets)),
          },
        });
      }
    };
    raf.current = requestAnimationFrame(loop);
  };

  return (
    <Card
      id="visual-tap"
      n={11}
      title="Tap on the flash"
      instruction="Tap the pad each time the circle flashes. 8 flashes."
    >
      <BeatCircle ref={beat} label="Tap!" />
      <button
        type="button"
        className="pad"
        disabled={!running}
        onPointerDown={(e) => taps.current.push(e.timeStamp)}
      >
        {running ? 'TAP' : 'Press Start first'}
      </button>
      <button type="button" className="btn primary" disabled={running} onClick={start}>
        {running ? 'Go…' : 'Start'}
      </button>
    </Card>
  );
}

interface TwoThumbCounts {
  pointercancel: number;
  contextmenu: number;
  selectionchange: number;
}

export function TwoThumbCard() {
  const [active, setActive] = useState(false);
  const [holding, setHolding] = useState(false);
  const holdId = useRef<number | null>(null);
  const dragId = useRef<number | null>(null);
  const both = useRef(false);
  const counts = useRef<TwoThumbCounts>({ pointercancel: 0, contextmenu: 0, selectionchange: 0 });
  const puppet = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const cleanup = useRef<(() => void) | null>(null);

  const check = () => {
    if (holdId.current !== null && dragId.current !== null) both.current = true;
  };
  const movePuppet = (e: RPointerEvent<HTMLElement>) => {
    const a = area.current;
    const p = puppet.current;
    if (!a || !p) return;
    const r = a.getBoundingClientRect();
    const x = Math.min(r.width, Math.max(0, e.clientX - r.left));
    const y = Math.min(r.height, Math.max(0, e.clientY - r.top));
    p.style.transform = `translate(${x - 24}px, ${y - 24}px)`;
  };

  const start = () => {
    counts.current = { pointercancel: 0, contextmenu: 0, selectionchange: 0 };
    both.current = false;
    const on = (name: keyof TwoThumbCounts) => () => {
      counts.current[name]++;
      reportStore.logEvent('two-thumb', name);
    };
    const fns = (['pointercancel', 'contextmenu', 'selectionchange'] as const).map((n) => {
      const f = on(n);
      document.addEventListener(n, f, true);
      return () => document.removeEventListener(n, f, true);
    });
    cleanup.current = () => fns.forEach((f) => f());
    setActive(true);
    reportStore.update('two-thumb', { status: 'running', summary: '' });
  };

  const finish = () => {
    cleanup.current?.();
    cleanup.current = null;
    setActive(false);
    setHolding(false);
    holdId.current = null;
    dragId.current = null;
    const c = counts.current;
    const noisy = c.pointercancel + c.contextmenu + c.selectionchange;
    reportStore.update('two-thumb', {
      status: both.current ? (noisy > 0 ? 'warn' : 'pass') : 'fail',
      summary: `${both.current ? 'Hold and drag worked together.' : 'Never held and dragged at the same time.'} Cancelled touches ${c.pointercancel}, menus ${c.contextmenu}, text selections ${c.selectionchange}.`,
      data: { simultaneous: both.current, ...c },
    });
  };

  return (
    <Card
      id="two-thumb"
      n={12}
      title="Two thumbs"
      instruction="Tap Start. Hold the left button with one thumb and drag the circle on the right with the other. Then tap Done."
    >
      <div className="thumbs">
        <button
          type="button"
          className={`hold touch-area${holding ? ' on' : ''}`}
          disabled={!active}
          onPointerDown={(e) => {
            capture(e);
            holdId.current = e.pointerId;
            setHolding(true);
            check();
          }}
          onPointerUp={(e) => {
            if (holdId.current === e.pointerId) holdId.current = null;
            setHolding(false);
          }}
          onPointerCancel={(e) => {
            if (holdId.current === e.pointerId) holdId.current = null;
            setHolding(false);
          }}
          onLostPointerCapture={() => {
            holdId.current = null;
            setHolding(false);
          }}
        >
          HOLD
        </button>
        <div
          ref={area}
          className={`drag-area touch-area${active ? '' : ' off'}`}
          onPointerDown={(e) => {
            if (!active) return;
            capture(e);
            dragId.current = e.pointerId;
            movePuppet(e);
            check();
          }}
          onPointerMove={(e) => {
            if (dragId.current === e.pointerId) movePuppet(e);
          }}
          onPointerUp={(e) => {
            if (dragId.current === e.pointerId) dragId.current = null;
          }}
          onPointerCancel={(e) => {
            if (dragId.current === e.pointerId) dragId.current = null;
          }}
          onLostPointerCapture={() => {
            dragId.current = null;
          }}
        >
          <div ref={puppet} className="puppet" />
        </div>
      </div>
      {active ? (
        <button type="button" className="btn primary" onClick={finish}>
          Done
        </button>
      ) : (
        <button type="button" className="btn primary" onClick={start}>
          Start
        </button>
      )}
      <Question
        id="two-thumb"
        qkey="weirdPopup"
        text="Did anything weird pop up (magnifier, text selection, page scroll or zoom)?"
        options={['Yes', 'No']}
        judge={(a) => (a['weirdPopup'] === 'Yes' ? { status: 'warn' } : null)}
      />
    </Card>
  );
}
