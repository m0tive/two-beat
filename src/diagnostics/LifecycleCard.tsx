import { useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../audio/api.ts';
import type { MicState } from '../audio/micState.ts';
import { reportStore } from '../report/store.ts';
import { getEngine, useMicState } from '../mic/engine.ts';
import { MicResumePrompt } from '../mic/MicResumePrompt.tsx';
import { openMic } from './withMic.ts';
import { judgeLifecycle, type LifecycleObservation } from './lifecycleVerdict.ts';
import { Card, RunButton } from './ui.tsx';
import { errorMessage } from '../mic/util.ts';

interface WakeLockLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', cb: () => void): void;
}
interface WakeLockApi {
  request(type: 'screen'): Promise<WakeLockLike>;
}

async function micPermission(): Promise<string> {
  try {
    return (await navigator.permissions.query({ name: 'microphone' })).state;
  } catch {
    return 'unsupported';
  }
}

const EMPTY: LifecycleObservation = {
  wentHidden: false,
  trackAtHide: null,
  releasedWhileHidden: false,
  resumeAttempts: 0,
  resumed: false,
  contextState: null,
  trackState: null,
  visibleToTapMs: null,
  tapToLiveMs: null,
};

/**
 * Expectation: when the page is hidden the app releases the mic (so the phone's mic indicator goes
 * off and the battery is spared). Coming back shows a "Turn the mic back on" button (the shared
 * MicResumePrompt); one tap must bring the mic live again.
 */
export function LifecycleCard() {
  const [active, setActive] = useState(false);
  /** True from Start until the mic has come back (the resume prompt belongs to this test only). */
  const [waiting, setWaiting] = useState(false);
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const micState = useMicState(engine);
  const [log, setLog] = useState<string[]>([]);
  const cleanups = useRef<(() => void)[]>([]);
  const wake = useRef<WakeLockLike | null>(null);
  const obs = useRef<LifecycleObservation>({ ...EMPTY });
  const track = useRef<MediaStreamTrack | null>(null);
  const times = useRef({ visibleAt: 0, tapAt: 0 });

  const note = (name: string, detail?: unknown) => {
    reportStore.logEvent('lifecycle', name, detail);
    setLog((l) => [...l.slice(-30), `${(performance.now() / 1000).toFixed(1)}s ${name}`]);
  };

  const releaseWake = () => {
    const l = wake.current;
    wake.current = null;
    void l?.release().catch(() => undefined);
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

  const stopAll = () => {
    cleanups.current.forEach((f) => f());
    cleanups.current = [];
    releaseWake();
  };
  useEffect(
    () => () => {
      cleanups.current.forEach((f) => f());
      cleanups.current = [];
      void wake.current?.release().catch(() => undefined);
    },
    [],
  );

  const publish = () => {
    const v = judgeLifecycle(obs.current);
    reportStore.update('lifecycle', {
      status: v.status,
      summary: v.summary,
      data: { ...obs.current },
    });
  };

  const onState = (e: AudioEngine, s: MicState, prev: MicState, reason?: string) => {
    note(`mic-${s}`, { from: prev, reason });
    const o = obs.current;
    if (s === 'released') {
      if (prev === 'starting') {
        // A resume attempt that ended back at 'released' = it failed (denied, busy...).
        o.resumed = false;
        o.trackState = 'none';
        o.contextState = e.context.state;
        void micPermission().then((p) => {
          o.permissionAfter = p;
          publish();
        });
        return;
      }
      o.releasedWhileHidden = document.visibilityState === 'hidden';
      o.trackAtHide = track.current?.readyState ?? null;
      o.contextState = e.context.state;
      releaseWake();
    } else if (s === 'starting') {
      times.current.tapAt = performance.now();
      o.resumeAttempts += 1;
      o.visibleToTapMs = times.current.visibleAt
        ? Math.round(times.current.tapAt - times.current.visibleAt)
        : null;
      void micPermission().then((p) => (o.permissionBefore = p));
    } else if (s === 'live' && prev === 'starting') {
      o.tapToLiveMs = Math.round(performance.now() - times.current.tapAt);
      o.resumed = true;
      const t = e.track;
      o.trackState = t ? `${t.readyState}${t.muted ? '+muted' : ''}` : 'none';
      o.contextState = e.context.state;
      o.permissionBefore = e.lastReport?.permissionBefore ?? o.permissionBefore;
      o.permissionAfter = e.lastReport?.permissionAfter;
      track.current = t;
      void requestWake();
      publish();
      // The test is over: nothing uses the mic any more, so close it.
      setWaiting(false);
      releaseWake();
      e.stop();
      return;
    }
    publish();
  };

  const start = async () => {
    stopAll();
    setLog([]);
    obs.current = { ...EMPTY };
    times.current = { visibleAt: 0, tapAt: 0 };
    const e = await getEngine();
    setEngine(e);
    // The test opens the mic for itself, from this tap.
    e.stop();
    if (!(await openMic('lifecycle'))) return;
    track.current = e.track;
    const wl = await requestWake();
    const add = <T extends EventTarget>(target: T, name: string, fn: (ev: Event) => void) => {
      target.addEventListener(name, fn);
      cleanups.current.push(() => target.removeEventListener(name, fn));
    };
    add(document, 'visibilitychange', () => {
      note('visibilitychange', document.visibilityState);
      if (document.visibilityState === 'hidden') {
        obs.current.wentHidden = true;
        // The shared handler (mic/engine.ts) already ran: the track should be ended.
        obs.current.trackAtHide = track.current?.readyState ?? null;
        releaseWake();
      } else {
        times.current.visibleAt = performance.now();
      }
    });
    add(window, 'pagehide', () => note('pagehide'));
    add(window, 'pageshow', (ev) =>
      note('pageshow', { persisted: (ev as PageTransitionEvent).persisted }),
    );
    add(e.context, 'statechange', () => note('context-statechange', e.context.state));
    cleanups.current.push(e.onStateChange((s, prev, reason) => onState(e, s, prev, reason)));
    setActive(true);
    setWaiting(true);
    reportStore.update('lifecycle', {
      status: 'running',
      summary: `Wake lock: ${wl}. Now switch to another app for 5 seconds, then come back and tap "Turn the mic back on".`,
      data: { wakeLock: wl },
    });
  };

  return (
    <Card
      id="lifecycle"
      n={16}
      title="Switching apps"
      instruction="Tap Start (it opens the mic for this test), switch to another app for 5 seconds, then come back. The mic should switch off while you are away; tap the button that appears to turn it back on."
    >
      <RunButton id="lifecycle" label="Start" onRun={start} />
      {waiting && <MicResumePrompt engine={engine} />}
      {active && engine && (
        <>
          <p className="mono">
            Mic: {micState}. Audio: {engine.context.state}.
          </p>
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
