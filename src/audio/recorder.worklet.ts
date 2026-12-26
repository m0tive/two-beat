// Collects raw mono input only while recording or streaming.
// Recording posts every chunk (transferred) as { type: 'chunk', data, t } where t is the
// AudioContext time of the chunk's first sample. 'stop' flushes nothing (chunks are already posted)
// and answers { type: 'stopped' }, which message ordering guarantees arrives after the last chunk.
// Streaming ('stream' with a size, until 'endStream') gathers chunks into blocks of that many
// samples, posted as { type: 'samples', data, t }, so the main thread is not flooded.
// Idle cost is two checks.
class RecorderProcessor extends AudioWorkletProcessor {
  private recording = false;
  private block: Float32Array<ArrayBuffer> | null = null;
  private size = 0;
  private filled = 0;
  private blockT = 0;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<{ type: string; size?: number }>) => {
      if (e.data.type === 'start') this.recording = true;
      else if (e.data.type === 'stop') {
        this.recording = false;
        this.port.postMessage({ type: 'stopped' });
      } else if (e.data.type === 'stream') {
        this.size = e.data.size ?? 2048;
        this.block = new Float32Array(this.size);
        this.filled = 0;
      } else if (e.data.type === 'endStream') this.block = null;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    if (!this.recording && !this.block) return true;
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    if (this.block) this.gather(ch);
    else {
      const copy = new Float32Array(ch);
      this.port.postMessage({ type: 'chunk', data: copy, t: currentTime }, [copy.buffer]);
    }
    return true;
  }

  private gather(ch: Float32Array): void {
    const block = this.block as Float32Array<ArrayBuffer>;
    if (this.filled === 0) this.blockT = currentTime;
    block.set(ch.subarray(0, this.size - this.filled), this.filled);
    this.filled += Math.min(ch.length, this.size - this.filled);
    if (this.filled < this.size) return;
    this.port.postMessage({ type: 'samples', data: block, t: this.blockT }, [block.buffer]);
    this.block = new Float32Array(this.size);
    this.filled = 0;
  }
}

registerProcessor('recorder', RecorderProcessor);
