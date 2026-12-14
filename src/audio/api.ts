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
}

/** One ~10 ms loudness frame. t = AudioContext time (s), db = band-passed RMS dBFS. */
export interface LevelFrame {
  t: number;
  db: number;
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

export interface AudioEngine {
  readonly context: AudioContext;
  /** getUserMedia (AEC/NS/AGC off) + worklets + band-pass chain. Must be called from a user gesture. */
  start(): Promise<MicSettingsReport>;
  stop(): void;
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
  runClapCalibration(opts: {
    count: number;
    intervalS: number;
    audibleClick?: boolean;
    onBeat?: (i: number, t: number) => void;
  }): Promise<ClapResult>;
  /** Raw mic (pre-filter), 16-bit PCM mono WAV at the context sample rate. */
  recordWav(seconds: number): Promise<Blob>;
  /** Map performance.now()/event.timeStamp (ms) to AudioContext time (s). */
  perfToAudioTime(perfMs: number): number;
  clockMappingStats(): ClockMappingStats;
  /** Re-acquire the mic / resume the context after backgrounding. */
  /** contextState may be the non-standard 'interrupted' on iOS, hence string. */
  recover(): Promise<{ contextState: string; trackState: string }>;
}
