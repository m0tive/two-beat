// Greedy transducer decoding: at each encoder frame the joiner proposes one token or "blank"; a
// token is kept and fed to the small decoder, which looks back two tokens.

export const BLANK = 0;
const CONTEXT = 2;

export interface Networks {
  /** The decoder's output for the last two tokens. */
  decode(context: readonly number[]): Promise<Float32Array>;
  /** Token scores for one encoder frame and a decoder output. */
  join(frame: Float32Array, decoded: Float32Array): Promise<Float32Array>;
}

export function argmax(v: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < v.length; i++) if ((v[i] as number) > (v[best] as number)) best = i;
  return best;
}

export interface Decoded {
  ids: number[];
  /** By token: the encoder frame it came out at. */
  at: number[];
}

/** One encoder frame is this long (s): the encoder takes four 10 ms feature frames to one. */
export const ENCODER_FRAME_S = 0.04;

/** `encoded` is `frames` rows of `width` values. */
export async function greedyDecode(
  encoded: Float32Array,
  frames: number,
  width: number,
  net: Networks,
): Promise<Decoded> {
  const tokens = [BLANK, BLANK];
  const at: number[] = [];
  let decoded = await net.decode(tokens.slice(-CONTEXT));
  for (let f = 0; f < frames; f++) {
    const token = argmax(await net.join(encoded.slice(f * width, (f + 1) * width), decoded));
    if (token !== BLANK) {
      tokens.push(token);
      at.push(f);
      decoded = await net.decode(tokens.slice(-CONTEXT));
    }
  }
  return { ids: tokens.slice(CONTEXT), at };
}

/** `tokens.txt`: one "piece id" per line. */
export function parseTokens(file: string): string[] {
  const pieces: string[] = [];
  for (const line of file.split('\n')) {
    const at = line.lastIndexOf(' ');
    if (at > 0) pieces[Number(line.slice(at + 1))] = line.slice(0, at);
  }
  return pieces;
}

export interface HeardWord {
  text: string;
  /** Where its first token came out, in seconds from the start of the audio. */
  t: number;
}

/** Sentence pieces back into words; "▁" starts a word, "<...>" are not said. */
export function tokensToWords(
  ids: readonly number[],
  at: readonly number[],
  pieces: readonly string[],
): HeardWord[] {
  const words: HeardWord[] = [];
  let fresh = true;
  ids.forEach((id, k) => {
    const piece = pieces[id] ?? '';
    if (/^<.*>$/.test(piece)) return;
    if (piece.startsWith('\u2581')) fresh = true;
    const text = piece.replace(/\u2581/g, '').toLowerCase();
    if (!text) return;
    if (fresh) words.push({ text, t: (at[k] ?? 0) * ENCODER_FRAME_S });
    else (words[words.length - 1] as HeardWord).text += text;
    fresh = false;
  });
  return words;
}

export const wordsToText = (words: readonly HeardWord[]): string =>
  words.map((w) => w.text).join(' ');
