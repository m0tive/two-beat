// Posts {t, db, f0} every 10 ms. t = AudioContext time (s) of the start of the 10 ms window.
//   input 0: the band-passed mic (300-3000 Hz) -> db = its RMS in dBFS.
//   input 1: the raw mic -> f0 = pitch (Hz, 0.1 Hz steps) of the newest ~29 ms window, or null.
// The band-pass removes the fundamental, so pitch has to come from the raw input. YIN only runs on
// frames louder than pitchGateDb (the engine sets it to the noise floor + 6 dB), so silence is free.
import { PitchTracker } from './pitchTrack.ts';

class LevelMeterProcessor extends AudioWorkletProcessor {
  private readonly frameLen = Math.max(1, Math.round(sampleRate * 0.01));
  private readonly pitch = new PitchTracker(sampleRate);
  private pitchGateDb = -65;
  private sumSq = 0;
  private count = 0;
  private startFrame = -1;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<{ type: string; db?: number }>) => {
      if (e.data.type === 'pitchGate' && typeof e.data.db === 'number')
        this.pitchGateDb = e.data.db;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    const raw = inputs[1]?.[0];
    if (this.startFrame < 0) this.startFrame = currentFrame;
    // Raw samples are pushed per hop slice so the pitch window always ends at the hop's end.
    let from = 0;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i] as number;
      this.sumSq += x * x;
      if (++this.count >= this.frameLen) {
        if (raw) this.pitch.push(raw.subarray(from, i + 1));
        from = i + 1;
        const rms = Math.sqrt(this.sumSq / this.count);
        const db = rms > 1e-6 ? 20 * Math.log10(rms) : -120;
        let f0: number | null = null;
        if (raw && db >= this.pitchGateDb) {
          const hz = this.pitch.f0();
          if (hz !== null) f0 = Math.round(hz * 10) / 10;
        }
        this.port.postMessage({ t: this.startFrame / sampleRate, db, f0 });
        this.startFrame = currentFrame + i + 1;
        this.sumSq = 0;
        this.count = 0;
      }
    }
    if (raw && from < raw.length) this.pitch.push(raw.subarray(from));
    return true;
  }
}

registerProcessor('level-meter', LevelMeterProcessor);
