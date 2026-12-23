// The ONLY place the UI couples to the audio implementation (src/audio/index.ts).
import { useSyncExternalStore } from 'react';
import type { AudioEngine } from '../audio/api.ts';
import type { MicState } from '../audio/micState.ts';

let engine: AudioEngine | null = null;
let loading: Promise<AudioEngine> | null = null;

/** Start loading the audio module early so getEngine() stays within the user gesture. */
export function preloadEngine(): void {
  void getEngine().catch(() => undefined);
}

export function getEngine(): Promise<AudioEngine> {
  if (engine) return Promise.resolve(engine);
  loading ??= import('../audio/index.ts').then((m) => {
    const e = m.createAudioEngine();
    // Privacy and battery: the moment the page is hidden the mic is released, whichever page or
    // card is showing. Coming back never reopens it; the user taps (see MicResumePrompt).
    const release = () => e.release('hidden');
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') release();
    });
    window.addEventListener('pagehide', release);
    engine = e;
    return e;
  });
  return loading;
}

// ---- "mic started" state -------------------------------------------------------------------
let started: AudioEngine | null = null;
const listeners = new Set<() => void>();

export function setMicStarted(e: AudioEngine | null): void {
  started = e;
  listeners.forEach((l) => l());
}

export function useMicEngine(): AudioEngine | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => started,
  );
}

/** The engine while its mic is open (inside a test run by withMic), or a friendly error. */
export function requireMic(): AudioEngine {
  if (started?.state !== 'live') {
    throw new Error('The mic is off. Each test opens it from its own Run button.');
  }
  return started;
}

/** Close the mic if a test has it open (e.g. the tester skipped the running test). */
export function closeMic(): void {
  started?.stop();
}

/** The engine's mic state, live. 'off' when there is no engine yet. */
export function useMicState(e: AudioEngine | null): MicState {
  return useSyncExternalStore(
    (cb) => (e ? e.onStateChange(cb) : () => undefined),
    () => e?.state ?? 'off',
  );
}

// Audio-session helpers (dependency-free, so safe to import eagerly).
export {
  AUDIO_SESSION_TYPE_WHILE_MIC,
  getAudioSession,
  type AudioSessionLike,
} from '../audio/session.ts';
