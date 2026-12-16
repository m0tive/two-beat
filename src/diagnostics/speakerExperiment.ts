import type { TestStatus } from '../report/store.ts';

/**
 * Candidate iOS audio-session settings for "loud speaker while the mic is open".
 * `before` is applied before getUserMedia, `afterMic` right after it resolves. A null `before`
 * means the page never touches `navigator.audioSession.type` (it is 'auto' after the engine's
 * stop(), which resets it).
 */
export interface Candidate {
  id: string;
  label: string;
  before: string | null;
  afterMic: string | null;
  /**
   * What to ask getUserMedia for. 'raw' = the engine's own (echo cancellation, noise suppression
   * and auto gain all off). 'aec' = only echoCancellation: true, the rest left to the browser
   * (voice processing on: Safari may route the output differently). 'bare' = `{audio: true}`.
   */
  audio?: 'raw' | 'aec' | 'bare';
}

/** The getUserMedia audio constraints a candidate asks for. */
export function audioConstraintsFor(c: Candidate): MediaTrackConstraints | true {
  switch (c.audio ?? 'raw') {
    case 'aec':
      return { echoCancellation: true };
    case 'bare':
      return true;
    case 'raw':
      return { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  }
}

export const CANDIDATES: readonly Candidate[] = [
  { id: 'untouched', label: 'Leave untouched (auto)', before: null, afterMic: null },
  { id: 'play-and-record', label: 'play-and-record', before: 'play-and-record', afterMic: null },
  { id: 'playback', label: 'playback', before: 'playback', afterMic: null },
  { id: 'ambient', label: 'ambient', before: 'ambient', afterMic: null },
  {
    id: 'auto-after-mic',
    label: 'auto, set after the mic opens',
    before: 'play-and-record',
    afterMic: 'auto',
  },
  // Voice-processing experiments: does Safari route differently when echo cancellation is on?
  {
    id: 'aec-auto',
    label: 'Echo cancellation on, untouched (auto)',
    before: null,
    afterMic: null,
    audio: 'aec',
  },
  {
    id: 'aec-play-and-record',
    label: 'Echo cancellation on, play-and-record',
    before: 'play-and-record',
    afterMic: null,
    audio: 'aec',
  },
  {
    id: 'bare-audio',
    label: 'No audio constraints at all (audio: true)',
    before: null,
    afterMic: null,
    audio: 'bare',
  },
];

export const ANSWERS = ['Loud speaker', 'Quiet earpiece', "Didn't hear it"] as const;
/** Recorded instead of an answer when the trial threw (the question is skipped). */
export const ERROR_ANSWER = 'Error: the trial failed';
export const answerKey = (id: string) => `heard-${id}`;

export interface SettingResult {
  id: string;
  /** audioSession.type before the attempt. */
  typeBefore: string | null;
  /** audioSession.type read back right after setting (and after the mic opened). */
  typeAfterSet: string | null;
  /** audioSession.type read back while the tone played. */
  typeDuring: string | null;
  micTrack: { readyState: string; muted: boolean; enabled: boolean } | null;
  contextState: string;
  /** The constraints asked for, and what track.getSettings() returned. */
  requested: MediaTrackConstraints | boolean | null;
  trackSettings: MediaTrackSettings | null;
  /** AudioContext latencies (s) read while the tone played; earpiece and speaker may differ. */
  outputLatency: number | null;
  baseLatency: number | null;
  micBeforeDb: number | null;
  micDuringDb: number | null;
  error?: string;
  /** The trial threw (getUserMedia, session type, context...): no question is asked. */
  threw?: boolean;
  /** Filled in from the tester's answer. */
  answer?: string;
}

export const isMicLive = (r: SettingResult): boolean =>
  r.micTrack?.readyState === 'live' && !r.micTrack.muted && r.contextState === 'running';

export function buildExperimentResult(
  results: Record<string, SettingResult>,
  answers: Record<string, string>,
): { status: TestStatus; summary: string; results: Record<string, SettingResult> } {
  const merged: Record<string, SettingResult> = {};
  for (const [id, r] of Object.entries(results)) {
    const answer = r.threw ? ERROR_ANSWER : answers[answerKey(id)];
    merged[id] = answer ? { ...r, answer } : r;
  }
  const tried = CANDIDATES.filter((c) => merged[c.id]);
  const name = (id: string) => CANDIDATES.find((c) => c.id === id)?.label ?? id;
  const loud = tried.filter((c) => {
    const r = merged[c.id];
    return r && r.answer === 'Loud speaker' && isMicLive(r);
  });
  const loudDeadMic = tried.filter((c) => {
    const r = merged[c.id];
    return r && r.answer === 'Loud speaker' && !isMicLive(r);
  });
  const errored = tried.filter((c) => merged[c.id]?.threw);
  const answered = tried.filter((c) => merged[c.id]?.answer && !merged[c.id]?.threw).length;
  const parts = [`Tried ${tried.length} of ${CANDIDATES.length}, answered ${answered}.`];
  if (errored.length > 0) {
    parts.push(`Errored: ${errored.map((c) => name(c.id)).join(', ')}.`);
  }
  if (loud.length > 0) {
    parts.push(`Loud speaker with the mic still live: ${loud.map((c) => name(c.id)).join(', ')}.`);
  } else if (answered > 0) {
    parts.push('No setting yet gave the loud speaker with a live mic.');
  }
  if (loudDeadMic.length > 0) {
    parts.push(`Loud but the mic was not live: ${loudDeadMic.map((c) => name(c.id)).join(', ')}.`);
  }
  const status: TestStatus = loud.length > 0 ? 'pass' : tried.length === 0 ? 'idle' : 'warn';
  return { status, summary: parts.join(' '), results: merged };
}
