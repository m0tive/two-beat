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

/** `encoded` is `frames` rows of `width` values. Returns the token ids. */
export async function greedyDecode(
  encoded: Float32Array,
  frames: number,
  width: number,
  net: Networks,
): Promise<number[]> {
  const tokens = [BLANK, BLANK];
  let decoded = await net.decode(tokens.slice(-CONTEXT));
  for (let f = 0; f < frames; f++) {
    const token = argmax(await net.join(encoded.slice(f * width, (f + 1) * width), decoded));
    if (token !== BLANK) {
      tokens.push(token);
      decoded = await net.decode(tokens.slice(-CONTEXT));
    }
  }
  return tokens.slice(CONTEXT);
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

/** Sentence pieces back into words; "▁" starts a word, "<...>" are not said. */
export function tokensToText(ids: readonly number[], pieces: readonly string[]): string {
  return ids
    .map((i) => pieces[i] ?? '')
    .filter((p) => !/^<.*>$/.test(p))
    .join('')
    .replace(/\u2581/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}
