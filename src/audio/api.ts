import type { MicState } from './micState.ts';

// Shared contract between the audio engine (src/audio/**) and the diagnostics UI.
// Changes here must be agreed by both sides.

export interface MicSettingsReport {
  requested: MediaTrackConstraints;
  /** track.getSettings(): what the browser actually gave us. */
  settings: MediaTrackSettings;
  capabilities?: MediaTrackCapabilities;
  trackLabel: string;
  contextSampleRate: number;
  baseLatency?: number;
  outputLatency?: number;
  workletLoaded: boolean;
  /** navigator.audioSession?.type (Safari only). */
  audioSessionType?: string;
  /** navigator.permissions microphone state before/after the attempt ('unsupported' if the query fails). */
  permissionBefore?: string;
  permissionAfter?: string;
}

export type MicStage = 'permission/getUserMedia' | 'audio-context' | 'worklet-load' | 'graph';

/** Attached as `.info` to the Error thrown by AudioEngine.start() when it fails. */
export interface MicErrorInfo {
  stage: MicStage;
  name: string;
  message: string;
  /** OverconstrainedError.constraint, if any. */
  constraint?: string;
  permissionBefore: string;
  permissionAfter: string;
}

/**
 * One ~10 ms loudness frame. t = AudioContext time (s), db = band-passed RMS dBFS, f0 = pitch (Hz)
 * from the raw mic: null when unvoiced or too quiet, absent in frames from older take logs.
 */
export interface LevelFrame {
  t: number;
  db: number;
  f0?: number | null;
}

/** A detected syllable or clap onset, in AudioContext time (s). */
export interface Onset {
  t: number;
  peakDb: number;
}

export interface DetectorParams {
  /** Absolute dBFS gate (noise floor + offset). */
  gateDb: number;
  /** Minimum rise above the preceding dip. */
  prominenceDb: number;
  /** Minimum spacing between onsets. */
  refractoryMs: number;
  smoothingMs: number;
  /** Onsets are ignored for this long after a detector reset (first frame after reset starts the clock). */
  warmupMs: number;
}

export interface LoopbackResult {
  latenciesMs: number[];
  medianMs: number | null;
  detected: number;
  expected: number;
  /** (baseLatency + outputLatency) * 1000 when the browser reports them. */
  reportedMs?: number;
}

export interface ClapResult {
  offsetsMs: number[];
  medianMs: number | null;
  spreadMs: number | null;
  detected: number;
  expected: number;
}

export interface ClockMappingStats {
  method: 'outputTimestamp' | 'fallback';
  jitterMs: number;
  samples: number;
}

/** A recording in progress, from AudioEngine.startRecording. */
export interface WavRecording {
  /** AudioContext time (s) of the first recorded sample (what take logs call wavStartT). */
  readonly startT: number;
  /** Stops and resolves with the WAV of everything captured so far. Idempotent. */
  stop(): Promise<Blob>;
  /** Stops and throws the audio away (e.g. on unmount). Idempotent; `done` still resolves. */
  discard(): void;
  /** Resolves with the WAV when the recording ends for any reason: stop(), maxSeconds, engine stop. */
  readonly done: Promise<Blob>;
}

export interface AudioEngine {
  readonly context: AudioContext;
  /** getUserMedia (AEC/NS/AGC off) + worklets + band-pass chain. Must be called from a user gesture. */
  start(): Promise<MicSettingsReport>;
  /**
   * Closes the mic and suspends the context. The context and the loaded worklet modules are kept,
   * so the next start() only re-acquires the MediaStream and rebuilds the source side of the graph.
   * The app opens the mic only while something uses it and calls this when that finishes.
   */
  stop(): void;
  /**
   * Resumes the context and samples the clock without opening the mic (for tests that only need
   * tap-to-audio-time mapping). Call from a tap; stop() ends it.
   */
  startClock(): Promise<void>;
  /**
   * Gives the mic back (page hidden): discards any recording, stops the mic tracks, disconnects
   * the graph and suspends the context. Does nothing when the engine is 'off'. start() (from a tap)
   * brings it back; nothing reopens it on its own.
   */
  release(reason?: string): void;
  /** 'off' | 'starting' | 'live' | 'released' (released = paused because the page was hidden). */
  readonly state: MicState;
  /** Called after every state change. Returns an unsubscribe function. */
  onStateChange(cb: (state: MicState, prev: MicState, reason?: string) => void): () => void;
  /** The report from the most recent successful start(), if any. */
  readonly lastReport: MicSettingsReport | null;
  /** The live mic track, if started (for lifecycle event logging). */
  readonly track: MediaStreamTrack | null;
  /** ~100 Hz frames. Returns an unsubscribe function. */
  onLevel(cb: (f: LevelFrame) => void): () => void;
  onOnset(cb: (o: Onset) => void): () => void;
  setDetectorParams(p: Partial<DetectorParams>): void;
  getDetectorParams(): DetectorParams;
  /** Also sets gate = floor + 6 dB. */
  measureNoiseFloor(seconds: number): Promise<{ floorDb: number }>;
  playTone(opts: { freq: number; seconds: number; gain?: number }): Promise<void>;
  /** Returns the scheduled AudioContext times of each click. */
  playClicks(opts: { count: number; intervalS: number; startDelayS?: number }): {
    clickTimes: number[];
  };
  measureLoopbackLatency(opts?: { clicks?: number }): Promise<LoopbackResult>;
  /**
   * Schedules countIn unscored beats followed by count scored beats. onBeat's index runs over all
   * beats (0..countIn+count-1); beats with i < countIn are not scored. The UI never sets audibleClick
   * (the mic hears the speaker). The match window is derived from intervalS.
   */
  runClapCalibration(opts: {
    count: number;
    countIn?: number;
    intervalS: number;
    audibleClick?: boolean;
    onBeat?: (i: number, t: number) => void;
  }): Promise<ClapResult>;
  /**
   * Starts recording the raw mic (pre-filter) as 16-bit PCM mono WAV at the context sample rate.
   * Resolves once the first sample has arrived. One recording at a time (rejects if one is active).
   * maxSeconds (default and hard cap 600) ends it early on its own.
   */
  startRecording(opts?: { maxSeconds?: number }): Promise<WavRecording>;
  /**
   * Streams the raw mic (pre-filter) in chunks of about 2048 samples, each with the AudioContext
   * time of its first one, until the returned function is called or the mic closes. It shares the
   * recorder: throws if a recording or another stream is active, or the mic is not running.
   */
  streamSamples(cb: (samples: Float32Array, t: number) => void): () => void;
  /** Fixed-length convenience over startRecording. */
  recordWav(seconds: number): Promise<Blob>;
  /** Map performance.now()/event.timeStamp (ms) to AudioContext time (s). */
  perfToAudioTime(perfMs: number): number;
  clockMappingStats(): ClockMappingStats;
}
