/**
 * The send path of push-to-talk: the raw mic is processed by our own Web Audio chain before it goes
 * to the partner, so the loudness and the start/stop do not depend on the browser's voice processing.
 *
 *   raw mic -> high-pass -> compressor -> makeup gain -> limiter -> gate -> MediaStreamDestination
 *
 * Why (two-phone Android Firefox test): with browser processing off the partner heard a very quiet
 * voice (no auto gain), with it on the voice was loud but clicked as push-to-talk connected (audio
 * starting at full level instantly). Scoring needs the unprocessed mic, so only the SENT copy is
 * processed; the raw stream is untouched. The gate ramps 0 -> 1 on press and 1 -> 0 on release.
 *
 * Pure helpers and constants live here; the node graph is built in audioLink.ts.
 */

/** A raw phone mic at arm's length speaks around -30..-20 dBFS RMS (peaks ~-12). We want what the
 *  partner receives at about -18..-14 dBFS RMS. The compressor already adds an automatic makeup
 *  (Web Audio compensates the threshold/ratio curve at ~0.6 of its depth); MAKEUP_DB
 *  is the extra on top. Measured in Chromium with a fake mic (syllable-like test signal): with 0 dB
 *  extra a -29 dBFS-speaking voice is sent at about -18 and a -21 dBFS one at about -15; 2 dB
 *  puts them at about -16 and -13 with peaks under -3 dBFS (the limiter's ceiling). */
export const SEND_CHAIN = {
  highpassHz: 90,
  comp: { thresholdDb: -30, kneeDb: 10, ratio: 5, attackMs: 5, releaseMs: 150 },
  /** Fixed boost after the compressor. Override in the field with ?send-gain=<dB>. */
  makeupDb: 2,
  /** Catches what the boost would clip: fast, hard, just under full scale. */
  limiter: { thresholdDb: -3, kneeDb: 0, ratio: 20, attackMs: 1, releaseMs: 50 },
  fadeInMs: 15,
  fadeOutMs: 20,
} as const;

export const SEND_GAIN_MIN_DB = 0;
export const SEND_GAIN_MAX_DB = 30;

export const dbToGain = (db: number): number => 10 ** (db / 20);
export const gainToDb = (g: number): number => (g > 1e-9 ? 20 * Math.log10(g) : -180);

export function clampSendGainDb(db: number): number {
  return Math.min(SEND_GAIN_MAX_DB, Math.max(SEND_GAIN_MIN_DB, db));
}

/** Parse ?send-gain= (dB). Missing or not a number -> null (use the default). Clamped to 0..30. */
export function parseSendGain(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? clampSendGainDb(n) : null;
}

export interface SendChainReport {
  highpassHz: number;
  comp: { thresholdDb: number; kneeDb: number; ratio: number; attackMs: number; releaseMs: number };
  limiter: {
    thresholdDb: number;
    kneeDb: number;
    ratio: number;
    attackMs: number;
    releaseMs: number;
  };
  /** The makeup actually used (0 when the browser's own processing is on and our chain is bypassed). */
  makeupDb: number;
  fadeInMs: number;
  fadeOutMs: number;
  /** false = browser voice processing is on, so the compressor and makeup are skipped. */
  customChain: boolean;
}

/** What the link report records about the send path. */
export function sendChainReport(
  processing: boolean,
  makeupOverrideDb: number | null,
): SendChainReport {
  return {
    highpassHz: SEND_CHAIN.highpassHz,
    comp: { ...SEND_CHAIN.comp },
    limiter: { ...SEND_CHAIN.limiter },
    makeupDb: processing ? 0 : (makeupOverrideDb ?? SEND_CHAIN.makeupDb),
    fadeInMs: SEND_CHAIN.fadeInMs,
    fadeOutMs: SEND_CHAIN.fadeOutMs,
    customChain: !processing,
  };
}

export interface Ramp {
  /** Value to pin at `startAt` (the gate's current value). */
  from: number;
  to: number;
  startAt: number;
  endAt: number;
}

/** A linear gain ramp from the current value, starting now, lasting `ms`. */
export function planRamp(from: number, to: number, nowSec: number, ms: number): Ramp {
  return { from, to, startAt: nowSec, endAt: nowSec + Math.max(0, ms) / 1000 };
}

/** Apply a ramp to a gain AudioParam, replacing anything scheduled. */
export function applyRamp(
  param: Pick<AudioParam, 'cancelScheduledValues' | 'setValueAtTime' | 'linearRampToValueAtTime'>,
  r: Ramp,
): void {
  param.cancelScheduledValues(r.startAt);
  param.setValueAtTime(r.from, r.startAt);
  param.linearRampToValueAtTime(r.to, r.endAt);
}
