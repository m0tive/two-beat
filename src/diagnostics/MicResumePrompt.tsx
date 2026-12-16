import { useState } from 'react';
import type { AudioEngine } from '../audio/api.ts';
import { isReleasedDuringStart } from '../audio/micState.ts';
import { micErrorText } from '../m0/ui/micError.ts';
import { useMicState } from './engine.ts';

/**
 * Shown when the mic was released because the page was hidden. The browser needs a tap to open the
 * mic again (and may ask for permission again), so we never do it silently. Renders nothing in any
 * other state. `overlay` floats it over a full-screen stage (M0); otherwise it is a sticky banner.
 */
export function MicResumePrompt({
  engine,
  overlay = false,
  actionLabel = 'Turn the mic back on',
  onResume,
}: {
  engine: AudioEngine | null;
  overlay?: boolean;
  actionLabel?: string;
  /** Replaces "start the mic again" (M0 just dismisses: the next Cue opens the mic itself). */
  onResume?: () => void;
}) {
  const state = useMicState(engine);
  const [error, setError] = useState<string | null>(null);
  if (!engine || (state !== 'released' && state !== 'starting')) return null;
  const starting = state === 'starting';

  const resume = () => {
    setError(null);
    if (onResume) {
      onResume();
      return;
    }
    // start() must begin inside this tap (getUserMedia / AudioContext.resume need the gesture).
    engine.start().then(
      () => setError(null),
      (e: unknown) => {
        if (!isReleasedDuringStart(e)) setError(micErrorText(e));
      },
    );
  };

  const body = (
    <div className="mic-resume" role="alert">
      <p className="mic-resume-title">Mic paused while you were away.</p>
      <p className="mic-resume-sub">Tap to continue.</p>
      <button type="button" className="btn big primary" disabled={starting} onClick={resume}>
        {starting ? 'Turning on…' : actionLabel}
      </button>
      {error && <p className="m0-error mic-resume-error">{error}</p>}
    </div>
  );
  return overlay ? (
    <div className="mic-resume-overlay">{body}</div>
  ) : (
    <div className="mic-resume-banner">{body}</div>
  );
}
