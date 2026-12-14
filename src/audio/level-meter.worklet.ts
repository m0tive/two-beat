// Posts {t, db} every 10 ms: RMS of the (already band-passed) input in dBFS.
// t = AudioContext time (s) of the start of the 10 ms window.
class LevelMeterProcessor extends AudioWorkletProcessor {
  private readonly frameLen = Math.max(1, Math.round(sampleRate * 0.01));
  private sumSq = 0;
  private count = 0;
  private startFrame = -1;

  process(inputs: Float32Array[][]): boolean {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    if (this.startFrame < 0) this.startFrame = currentFrame;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i] as number;
      this.sumSq += x * x;
      if (++this.count >= this.frameLen) {
        const rms = Math.sqrt(this.sumSq / this.count);
        const db = rms > 1e-6 ? 20 * Math.log10(rms) : -120;
        this.port.postMessage({ t: this.startFrame / sampleRate, db });
        this.startFrame = currentFrame + i + 1;
        this.sumSq = 0;
        this.count = 0;
      }
    }
    return true;
  }
}

registerProcessor('level-meter', LevelMeterProcessor);
