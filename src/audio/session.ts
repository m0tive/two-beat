/**
 * iOS Safari's Audio Session API. Tiny and dependency-free so both the engine and the phone
 * check can import it.
 */
export interface AudioSessionLike {
  type?: string;
}

/**
 * The session type the engine sets while the mic is open. "play-and-record" is what we ship, but
 * on iPhone it can route sound to the quiet earpiece. The phone check's "Speaker on iPhone" card
 * finds which value works; change it here (one line) once we know.
 */
export const AUDIO_SESSION_TYPE_WHILE_MIC = 'play-and-record';

export const getAudioSession = (): AudioSessionLike | undefined =>
  (navigator as unknown as { audioSession?: AudioSessionLike }).audioSession;
