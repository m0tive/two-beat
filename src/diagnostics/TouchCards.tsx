import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { reportStore } from '../report/store.ts';
import { getEngine } from './engine.ts';
import { iqr, matchTapsToBeats, matchWindowMs, median, round } from './stats.ts';
import { BeatCircle, Card, Question } from './ui.tsx';
import {
  emptyTwoThumbCounts,
  newVibrationStats,
  tallyVibration,
  twoThumbVerdict,
  type TwoThumbCounts,
} from './verdicts.ts';
import { canVibrate, fmt, vibrate } from './util.ts';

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

const TAP_INTERVAL_MS = 1000; // 60 BPM
const TAP_COUNT_IN = 4;
const TAP_SCORED = 8;
const FLASH_MS = 140;

export function VisualTapCard() {
  const beat = useRef<HTMLDivElement>(null);
  const taps = useRef<number[]>([]);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [vib, setVib] = useState(false);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const start = () => {
    taps.current = [];
    const total = TAP_COUNT_IN + TAP_SCORED;
    // Scheduled against performance.now(); the "shown" time of each flash is the rAF timestamp of
    // the first frame in which the flash class is applied, so that is what taps are compared to.
    const t0 = performance.now() + 1500;
    const sched = Array.from({ length: total }, (_, i) => t0 + i * TAP_INTERVAL_MS);
    const shown: number[] = [];
    const vibStats = newVibrationStats(vib && canVibrate(), canVibrate());
    setRunning(true);
    setStatus('Get ready… 4');
    reportStore.update('visual-tap', { status: 'running', summary: '' });
    let next = 0;
    let offAt = 0;
    const loop = (now: number) => {
      if (offAt && now >= offAt) {
        beat.current?.classList.remove('on');
        offAt = 0;
      }
      if (next < total && now >= (sched[next] as number)) {
        beat.current?.classList.add('on');
        offAt = now + FLASH_MS;
        shown.push(now);
        if (vib) tallyVibration(vibStats, vibrate());
        setStatus(
          next < TAP_COUNT_IN
            ? `Get ready… ${TAP_COUNT_IN - next}`
            : `Beat ${next - TAP_COUNT_IN + 1} of ${TAP_SCORED}`,
        );
        next++;
      }
      if (now < (sched[total - 1] as number) + 900) {
        raf.current = requestAnimationFrame(loop);
        return;
      }
      beat.current?.classList.remove('on');
      setRunning(false);
      setStatus('');
      const scoredShown = shown.slice(TAP_COUNT_IN);
      const windowMs = matchWindowMs(TAP_INTERVAL_MS);
      const offsets = matchTapsToBeats(taps.current, scoredShown, windowMs);
      const med = median(offsets);
      const lateness = shown.map((s, i) => s - (sched[i] as number));
      reportStore.update('visual-tap', {
        status: offsets.length >= 5 ? 'pass' : 'warn',
        summary: `Matched ${offsets.length} of ${TAP_SCORED} taps. You tapped ${fmt(med, 0, ' ms')} after the flash (spread ${fmt(iqr(offsets), 0, ' ms')}). Includes screen delay. Flash time = first frame showing it.`,
        data: {
          offsetsMs: offsets.map((o) => round(o, 1)),
          medianMs: round(med),
          iqrMs: round(iqr(offsets)),
          bpm: 60,
          countIn: TAP_COUNT_IN,
          windowMs,
          tapsMs: taps.current.map((t) => round(t, 1)),
          flashShownMs: scoredShown.map((t) => round(t, 1)),
          flashLatenessMs: lateness.map((l) => round(l, 1)),
          flashTimeSource: 'rAF timestamp of first frame with flash class',
          vibration: vibStats,
        },
      });
    };
    raf.current = requestAnimationFrame(loop);
  };

  return (
    <Card
      id="visual-tap"
      n={11}
      title="Tap on the flash"
      instruction="The circle flashes once a second, a steady beat on purpose. Tap in time, like clapping along to music; it's fine to anticipate. The first 4 flashes are a count-in (just watch), then tap on each of 8 flashes."
    >
      <BeatCircle ref={beat} label="Tap!" />
      {status && <p className="countdown">{status}</p>}
      {canVibrate() && (
        <label className="check">
          <input
            type="checkbox"
            checked={vib}
            disabled={running}
            onChange={(e) => setVib(e.target.checked)}
          />
          Buzz the phone on each flash
        </label>
      )}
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

export function TwoThumbCard() {
  const [active, setActive] = useState(false);
  const [holding, setHolding] = useState(false);
  const holdId = useRef<number | null>(null);
  const dragId = useRef<number | null>(null);
  const both = useRef(false);
  const counts = useRef<TwoThumbCounts>(emptyTwoThumbCounts());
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
    counts.current = emptyTwoThumbCounts();
    both.current = false;
    // Bubble phase on document: element handlers (which preventDefault) have already run.
    const listen = (name: string, f: (e: Event) => void) => {
      document.addEventListener(name, f);
      return () => document.removeEventListener(name, f);
    };
    const fns = [
      listen('pointercancel', () => {
        counts.current.pointercancel++;
        reportStore.logEvent('two-thumb', 'pointercancel');
      }),
      listen('contextmenu', (e) => {
        if (e.defaultPrevented) counts.current.contextmenuBlocked++;
        else counts.current.contextmenuShown++;
        reportStore.logEvent('two-thumb', 'contextmenu', { prevented: e.defaultPrevented });
      }),
      listen('selectionchange', () => {
        counts.current.selectionchange++;
        const nonEmpty = (window.getSelection()?.toString() ?? '') !== '';
        if (nonEmpty) counts.current.selectionNonEmpty++;
        reportStore.logEvent('two-thumb', 'selectionchange', { nonEmpty });
      }),
    ];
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
    const weird = reportStore.getState().tests['two-thumb']?.answers?.['weirdPopup'] === 'Yes';
    const v = twoThumbVerdict(both.current, c, weird);
    reportStore.update('two-thumb', {
      ...v,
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
          onContextMenu={(e) => e.preventDefault()}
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
          onContextMenu={(e) => e.preventDefault()}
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
