// Pre-rehearsal steps: start the mic, measure the noise floor, calibrate.
import { useEffect, useRef, useState } from 'react';
import type { AudioEngine, ClapResult, LoopbackResult } from '../../audio/api.ts';
import { getEngine, preloadEngine, setMicStarted } from '../../diagnostics/engine.ts';
import { errorMessage, flashElement, fmt } from '../../diagnostics/util.ts';
import type { Calibration } from '../types.ts';
import { micErrorText } from './micError.ts';

/**
 * Close the mic after a measurement. A mic that was released because the page was hidden stays in
 * that state so the "Mic paused" prompt shows (stop() would hide it).
 */
function closeUnlessPaused(engine: AudioEngine): void {
  if (engine.state !== 'released') engine.stop();
}

export function StartStep({ onStarted }: { onStarted: (e: AudioEngine) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    preloadEngine();
  }, []);

  // No await before getUserMedia: getEngine() is already resolved by preloadEngine().
  // The mic is only open while it is used: this tap opens it for the noise-floor measurement.
  const start = () => {
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const e = await getEngine();
        await e.start();
        setMicStarted(e);
        onStarted(e);
      } catch (err) {
        setError(micErrorText(err));
        setBusy(false);
      }
    })();
  };

  return (
    <section className="card">
      <h2>Rehearsal</h2>
      <p>
        Words flash up one at a time on a steady beat. Hold <b>Speak</b> while you say them, and the
        mic scores your timing. Use a quiet room. The mic is only on while you are reading a line or
        measuring, and off while you look at results.
      </p>
      <button className="btn big primary" disabled={busy} onClick={start}>
        {busy ? 'Starting…' : 'Start microphone'}
      </button>
      {error && <p className="summary m0-error">{error}</p>}
    </section>
  );
}

export function QuietStep({
  engine,
  onDone,
}: {
  engine: AudioEngine;
  onDone: (floorDb: number) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  useEffect(() => {
    let cancelled = false;
    engine
      .measureNoiseFloor(2)
      .then(({ floorDb }) => {
        closeUnlessPaused(engine); // measurement over: close the mic
        if (!cancelled) onDoneRef.current(floorDb);
      })
      .catch((e: unknown) => {
        closeUnlessPaused(engine);
        if (!cancelled) setError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [engine, attempt]);
  return (
    <section className="card">
      <h2>Stay quiet…</h2>
      <p className="countdown">🤫</p>
      <p className="muted">Measuring the room noise for 2 seconds.</p>
      {error && (
        <>
          <p className="summary m0-error">{error}</p>
          <button
            className="btn big"
            onClick={() => {
              setError(null);
              // Reopen the mic inside this tap, then measure again.
              engine.start().then(
                () => setAttempt((a) => a + 1),
                (e: unknown) => setError(micErrorText(e)),
              );
            }}
          >
            Try again
          </button>
        </>
      )}
    </section>
  );
}

type CalPhase = 'loopback-intro' | 'loopback' | 'clap-intro' | 'clap' | 'clap-result';

export function CalibrationStep({
  engine,
  floorDb,
  browser,
  onDone,
}: {
  engine: AudioEngine;
  floorDb: number;
  browser: string;
  onDone: (c: Calibration) => void;
}) {
  const [phase, setPhase] = useState<CalPhase>('loopback-intro');
  const [loop, setLoop] = useState<LoopbackResult | null>(null);
  const [clap, setClap] = useState<ClapResult | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const beat = useRef<HTMLDivElement>(null);
  const loopbackMs = loop?.medianMs ?? null;

  const runLoopback = async () => {
    setError(null);
    setPhase('loopback');
    try {
      await engine.start(); // from the tap
      setLoop(await engine.measureLoopbackLatency());
    } catch (e) {
      setError(micErrorText(e));
      setLoop(null);
    } finally {
      closeUnlessPaused(engine);
    }
    setPhase('clap-intro');
  };

  const runClap = async () => {
    setError(null);
    setPhase('clap');
    setStatus('Get ready… 4');
    try {
      await engine.start(); // from the tap
      const res = await engine.runClapCalibration({
        count: 8,
        countIn: 4,
        intervalS: 1,
        // Never audible: the mic would hear the speaker and count it as a clap.
        audibleClick: false,
        onBeat: (i) => {
          flashElement(beat.current);
          setStatus(i < 4 ? `Get ready… ${4 - i}` : `Clap! ${i - 3} of 8`);
        },
      });
      setClap(res);
      setPhase('clap-result');
    } catch (e) {
      setError(micErrorText(e));
      setPhase('clap-intro');
    } finally {
      closeUnlessPaused(engine);
      setStatus('');
    }
  };

  const finish = (useClap: boolean) => {
    onDone({
      micOffsetMs: useClap ? (clap?.medianMs ?? 0) : 0,
      loopbackMs,
      floorDb,
      browser,
      measuredAt: new Date().toISOString(),
    });
  };

  const poor = clap !== null && clap.detected < 5;

  return (
    <section className="card">
      <h2>Calibration</h2>
      {phase === 'loopback-intro' && (
        <>
          <p>
            <b>Step 1: speaker delay.</b> Turn the volume up. The phone plays a few clicks and
            listens for them. It lets us line up the count-in clicks.
          </p>
          <button className="btn big primary" onClick={() => void runLoopback()}>
            Measure speaker delay
          </button>
          <button
            className="btn link"
            onClick={() => {
              setLoop(null);
              setPhase('clap-intro');
            }}
          >
            Skip (no audible count-in)
          </button>
        </>
      )}
      {phase === 'loopback' && <p className="countdown">Listening for clicks…</p>}
      {(phase === 'clap-intro' || phase === 'clap' || phase === 'clap-result') && (
        <p className="muted">
          Speaker delay:{' '}
          {loopbackMs === null
            ? 'not measured (count-in clicks off)'
            : `${fmt(loopbackMs, 0, ' ms')} (${loop?.detected ?? 0} of ${loop?.expected ?? 0} clicks heard)`}
        </p>
      )}
      {phase === 'clap-intro' && (
        <>
          <p>
            <b>Step 2: clap along.</b> Watch the circle. It flashes once a second and makes no
            sound. The first 4 flashes are a count-in (don&apos;t clap), then clap on each of 8
            flashes, like clapping along to music.
          </p>
          <button className="btn big primary" onClick={() => void runClap()}>
            Start clapping test
          </button>
        </>
      )}
      {(phase === 'clap' || phase === 'clap-intro') && (
        <div className="beat-wrap">
          <div className="beat-circle" ref={beat}>
            {phase === 'clap' ? '' : '○'}
          </div>
        </div>
      )}
      {phase === 'clap' && <p className="countdown">{status}</p>}
      {phase === 'clap-result' && clap && (
        <>
          <p className="summary">
            Heard {clap.detected} of {clap.expected} claps. You clapped{' '}
            {fmt(clap.medianMs, 0, ' ms')} after the beat (spread {fmt(clap.spreadMs, 0, ' ms')}).
          </p>
          {poor ? (
            <>
              <p className="muted">
                That is too few to trust. Clap louder and closer to the mic, or carry on with no
                correction.
              </p>
              <button className="btn big primary" onClick={() => void runClap()}>
                Try again
              </button>
              <button className="btn big" onClick={() => finish(false)}>
                Continue with 0 ms
              </button>
            </>
          ) : (
            <>
              <button className="btn big primary" onClick={() => finish(true)}>
                Looks good: start rehearsing
              </button>
              <button className="btn link" onClick={() => void runClap()}>
                Run the clap test again
              </button>
            </>
          )}
        </>
      )}
      {error && <p className="summary m0-error">{error}</p>}
    </section>
  );
}
