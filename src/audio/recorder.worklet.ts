// Collects raw mono input only while recording; posts Float32Array chunks
// (transferred) to the main thread as { type: 'chunk', data, t } where t is the AudioContext time of
// the chunk's first sample. 'stop' flushes nothing (chunks are already posted) and answers
// { type: 'stopped' }, which message ordering guarantees arrives after the last chunk.
// Idle cost is a single boolean check.
class RecorderProcessor extends AudioWorkletProcessor {
  private recording = false;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<{ type: string }>) => {
      if (e.data.type === 'start') this.recording = true;
      else if (e.data.type === 'stop') {
        this.recording = false;
        this.port.postMessage({ type: 'stopped' });
      }
    };
  }

  process(inputs: Float32Array[][]): boolean {
    if (!this.recording) return true;
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    const copy = new Float32Array(ch);
    this.port.postMessage({ type: 'chunk', data: copy, t: currentTime }, [copy.buffer]);
    return true;
  }
}

registerProcessor('recorder', RecorderProcessor);
