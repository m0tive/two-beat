class PlaceholderProcessor extends AudioWorkletProcessor {
  process(): boolean {
    return true;
  }
}

registerProcessor('placeholder', PlaceholderProcessor);
