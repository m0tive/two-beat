import { useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../audio/api.ts';
import { reportStore } from '../report/store.ts';
import { getEngine } from './engine.ts';
import { Card, RunButton } from './ui.tsx';
import { errorMessage } from './util.ts';

interface WakeLockLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', cb: () => void): void;
}
interface WakeLockApi {
  request(type: 'screen'): Promise<WakeLockLike>;
}

export function LifecycleCard() {
  const [active, setActive] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [state, setState] = useState('');
  const cleanups = useRef<(() => void)[]>([]);
  const wake = useRef<WakeLockLike | null>(null);
  const wentHidden = useRef(false);
  const engineRef = useRef<AudioEngine | null>(null);
  const trackCleanup = useRef<(() => void) | null>(null);

  const note = (name: string, detail?: unknown) => {
    reportStore.logEvent('lifecycle', name, detail);
    setLog((l) => [...l.slice(-30), `${(performance.now() / 1000).toFixed(1)}s ${name}`]);
  };

  const requestWake = async (): Promise<string> => {
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api) {
      note('wakelock-unsupported');
      return 'unsupported';
    }
    try {
      const lock = await api.request('screen');
      wake.current = lock;
      lock.addEventListener('release', () => note('wakelock-release'));
      note('wakelock-acquired');
      return 'acquired';
    } catch (e) {
      note('wakelock-error', errorMessage(e));
      return `error: ${errorMessage(e)}`;
    }
  };

  const attachTrack = (engine: AudioEngine) => {
    trackCleanup.current?.();
    trackCleanup.current = null;
    const t = engine.track;
    if (!t) return;
    const ons = (['mute', 'unmute', 'ended'] as const).map((n) => {
      const f = () => note(`track-${n}`, { readyState: t.readyState, muted: t.muted });
      t.addEventListener(n, f);
      return () => t.removeEventListener(n, f);
    });
    trackCleanup.current = () => ons.forEach((f) => f());
  };

  const describe = (engine: AudioEngine) =>
    `Audio: ${engine.context.state}. Mic: ${engine.track ? `${engine.track.readyState}${engine.track.muted ? ', muted' : ''}` : 'none'}. Screen lock: ${wake.current ? (wake.current.released ? 'released' : 'held') : 'none'}.`;

  const stopAll = () => {
    cleanups.current.forEach((f) => f());
    cleanups.current = [];
    trackCleanup.current?.();
    trackCleanup.current = null;
  };
  useEffect(() => stopAll, []);

  const start = async () => {
    stopAll();
    setLog([]);
    wentHidden.current = false;
    const engine = await getEngine();
    engineRef.current = engine;
    const wl = await requestWake();
    const add = <T extends EventTarget>(target: T, name: string, fn: (e: Event) => void) => {
      target.addEventListener(name, fn);
      cleanups.current.push(() => target.removeEventListener(name, fn));
    };
    add(document, 'visibilitychange', () => {
      note('visibilitychange', document.visibilityState);
      if (document.visibilityState === 'hidden') wentHidden.current = true;
      else {
        setState(describe(engine));
        // Wake lock is auto-released on hide; take it again.
        void requestWake();
      }
    });
    add(window, 'pagehide', () => note('pagehide'));
    add(window, 'pageshow', (e) =>
      note('pageshow', { persisted: (e as PageTransitionEvent).persisted }),
    );
    add(engine.context, 'statechange', () => note('context-statechange', engine.context.state));
    attachTrack(engine);
    setState(describe(engine));
    setActive(true);
    reportStore.update('lifecycle', {
      status: 'running',
      summary: `Wake lock: ${wl}. Now switch to another app for 5 seconds, then come back.`,
      data: { wakeLock: wl },
    });
  };

  const resume = async () => {
    const engine = engineRef.current ?? (await getEngine());
    const before = describe(engine);
    let result: { contextState: string; trackState: string };
    try {
      result = await engine.recover();
    } catch (e) {
      note('recover-error', errorMessage(e));
      reportStore.update('lifecycle', {
        status: 'fail',
        summary: `Could not resume: ${errorMessage(e)}`,
        data: { before },
      });
      return;
    }
    attachTrack(engine);
    const wl = await requestWake();
    const ok = result.contextState === 'running' && result.trackState === 'live';
    note('recover', result);
    setState(describe(engine));
    reportStore.update('lifecycle', {
      status: ok ? 'pass' : 'warn',
      summary: `${ok ? 'Recovered' : 'Did not fully recover'} (audio ${result.contextState}, mic ${result.trackState}). Wake lock: ${wl}.${wentHidden.current ? '' : ' Note: the page was never hidden.'}`,
      data: { before, recovered: ok, ...result, wakeLockAfter: wl, wentHidden: wentHidden.current },
    });
  };

  return (
    <Card
      id="lifecycle"
      n={15}
      title="Switching apps"
      instruction="Tap Start, switch to another app for 5 seconds, then come back and tap Resume."
    >
      <RunButton id="lifecycle" label="Start" onRun={start} />
      {active && (
        <>
          <p className="mono">{state}</p>
          <button type="button" className="btn primary big" onClick={() => void resume()}>
            Tap to resume
          </button>
          <ul className="log mono">
            {log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
