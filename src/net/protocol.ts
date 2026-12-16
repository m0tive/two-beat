/** Messages on the data channel (JSON). All times named "shared" are on the host's clock, in ms. */

export type NetworkAnswer = 'same Wi-Fi' | 'different Wi-Fi' | 'mobile data' | "don't know";
export const NETWORK_ANSWERS: NetworkAnswer[] = [
  'same Wi-Fi',
  'different Wi-Fi',
  'mobile data',
  "don't know",
];

export interface FlashMsg {
  beat: number;
  sharedMs: number;
}

export type LinkMsg =
  | { t: 'hello'; role: 'host' | 'guest'; name: string; ua: string; build: string }
  | { t: 'ping'; id: number; t0: number }
  | { t: 'pong'; id: number; t0: number; t1: number; t2: number }
  | { t: 'beat'; id: number; startShared: number; bpm: number; count: number }
  | { t: 'flashes'; id: number; flashes: FlashMsg[] }
  | { t: 'ptt-down'; pressId: number; strategy: string; sharedMs: number; name: string }
  | { t: 'ptt-up'; pressId: number; sharedMs: number }
  | { t: 'ptt-heard'; pressId: number; heardSharedMs: number | null; note?: string }
  | { t: 'answers'; answers: Record<string, string> }
  | { t: 'bye'; reason: string };

const TYPES = new Set([
  'hello',
  'ping',
  'pong',
  'beat',
  'flashes',
  'ptt-down',
  'ptt-up',
  'ptt-heard',
  'answers',
  'bye',
]);

/** Accepts only objects with a known `t`; the rest of the shape is trusted (two test phones). */
export function parseMsg(data: unknown): LinkMsg | null {
  let v = data;
  if (typeof data === 'string') {
    try {
      v = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object') return null;
  const t = (v as { t?: unknown }).t;
  return typeof t === 'string' && TYPES.has(t) ? (v as LinkMsg) : null;
}
