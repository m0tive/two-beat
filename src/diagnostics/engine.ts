// The ONLY place the UI couples to the audio implementation (src/audio/index.ts).
import { useSyncExternalStore } from 'react';
import type { AudioEngine } from '../audio/api.ts';

let engine: AudioEngine | null = null;
let loading: Promise<AudioEngine> | null = null;

/** Start loading the audio module early so getEngine() stays within the user gesture. */
export function preloadEngine(): void {
  void getEngine().catch(() => undefined);
}

export function getEngine(): Promise<AudioEngine> {
  if (engine) return Promise.resolve(engine);
  loading ??= import('../audio/index.ts').then((m) => {
    engine = m.createAudioEngine();
    return engine;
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

/** Engine with the mic running, or a friendly error telling the tester what to do first. */
export function requireMic(): AudioEngine {
  if (!started) throw new Error('Please run "Microphone" (test 2) first.');
  return started;
}

// Audio-session helpers (dependency-free, so safe to import eagerly).
export {
  AUDIO_SESSION_TYPE_WHILE_MIC,
  getAudioSession,
  type AudioSessionLike,
} from '../audio/session.ts';
