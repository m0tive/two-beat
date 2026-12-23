// The game's microphone: opened by a tap, the room measured once, then held open while the player
// stays on the page. Hiding the page releases it (mic/engine.ts); MicResumePrompt brings it back.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../audio/api.ts';
import { isReleasedDuringStart } from '../audio/micState.ts';
import { getEngine, preloadEngine, useMicState } from '../mic/engine.ts';
import { micErrorShort } from '../mic/advice.ts';
import { detectorFor } from './piece.ts';

/** How long the room is listened to (s): a very short "Shh". */
export const QUIET_S = 1;

export type MicStep = 'off' | 'opening' | 'quiet' | 'ready' | 'error';

export function useGameMic(onReady: (engine: AudioEngine, floorDb: number) => void) {
  const [step, setStep] = useState<MicStep>('off');
  const [error, setError] = useState<string | null>(null);
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const busy = useRef(false);
  const gone = useRef(false);
  const floor = useRef<number | null>(null);
  const engineRef = useRef<AudioEngine | null>(null);
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  });

  useEffect(() => {
    gone.current = false;
    preloadEngine(); // so that the tap reaches getUserMedia without waiting for a download
    return () => {
      gone.current = true;
      engineRef.current?.stop(); // leaving the page: the mic goes off
    };
  }, []);

  /** Call from a tap. */
  const open = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    if (floor.current === null) setStep('opening');
    try {
      const e = await getEngine();
      if (gone.current) return;
      engineRef.current = e;
      setEngine(e);
      await e.start();
      if (floor.current === null) {
        setStep('quiet');
        const { floorDb } = await e.measureNoiseFloor(QUIET_S);
        if (gone.current) return;
        floor.current = floorDb;
        e.setDetectorParams(detectorFor(floorDb));
        ready.current(e, floorDb);
      }
      setStep('ready');
    } catch (err) {
      const e = engineRef.current;
      // Hidden meanwhile: not an error, the resume prompt takes over.
      if (isReleasedDuringStart(err) || e?.state === 'released') {
        setStep(floor.current === null ? 'off' : 'ready');
      } else {
        e?.stop();
        setError(micErrorShort(err, navigator.userAgent));
        setStep('error');
      }
    } finally {
      busy.current = false;
    }
  }, []);

  const dismiss = useCallback(() => {
    setError(null);
    setStep(engineRef.current?.state === 'live' ? 'ready' : 'off');
  }, []);

  /** Close the mic now (Back). */
  const close = useCallback(() => {
    gone.current = true;
    engineRef.current?.stop();
  }, []);

  const state = useMicState(engine);
  return { step, error, engine, paused: state === 'released', open, dismiss, close };
}
