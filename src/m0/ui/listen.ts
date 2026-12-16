// "Listen": play a span of the reference clip through an <audio> element (the mic is closed).
export interface ListenHandle {
  stop: () => void;
}

/**
 * Play `from..to` seconds of `url`. `onEnd` runs once when the span ends, is stopped, or fails.
 * Must be called from a tap (autoplay rules). Resolves once playback has started.
 */
export async function playSpan(
  audio: HTMLAudioElement,
  url: string,
  from: number,
  to: number,
  onEnd: (error: string | null) => void,
): Promise<ListenHandle> {
  if (!audio.src.endsWith(url) && audio.src !== url) audio.src = url;
  audio.preload = 'auto';
  let finished = false;
  const tick: { id?: ReturnType<typeof setInterval> } = {};
  const finish = (error: string | null) => {
    if (finished) return;
    finished = true;
    clearInterval(tick.id);
    audio.removeEventListener('ended', onEnded);
    audio.removeEventListener('error', onError);
    audio.pause();
    onEnd(error);
  };
  const onEnded = () => finish(null);
  const onError = () => finish('The reading could not be played.');
  audio.addEventListener('ended', onEnded);
  audio.addEventListener('error', onError);
  try {
    if (audio.readyState < 1) {
      await new Promise<void>((resolve, reject) => {
        const ok = () => {
          cleanup();
          resolve();
        };
        const bad = () => {
          cleanup();
          reject(new Error('load failed'));
        };
        const cleanup = () => {
          audio.removeEventListener('loadedmetadata', ok);
          audio.removeEventListener('error', bad);
        };
        audio.addEventListener('loadedmetadata', ok);
        audio.addEventListener('error', bad);
      });
    }
    audio.currentTime = from;
    await audio.play();
  } catch (e) {
    finish(
      e instanceof Error && e.name === 'NotAllowedError'
        ? 'Tap Listen again to play.'
        : 'The reading could not be played.',
    );
    return { stop: () => undefined };
  }
  tick.id = setInterval(() => {
    if (audio.currentTime >= to) finish(null);
  }, 25);
  return { stop: () => finish(null) };
}
