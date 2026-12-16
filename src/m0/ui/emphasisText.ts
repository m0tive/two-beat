// Plain-words rendering of an EmphasisScore for the results panels. Pure.
import type { EmphasisScore } from '../types.ts';

const sign = (v: number, digits: number) =>
  `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(digits)}`;

/** "pitch +4.1 st, loudness +5 dB, length +30%" (cues that could not be measured are left out). */
export function cueSummary(e: EmphasisScore): string {
  const parts: string[] = [];
  if (e.pitchSt !== null) parts.push(`pitch ${sign(e.pitchSt, 1)} st`);
  if (e.loudnessDb !== null) parts.push(`loudness ${sign(e.loudnessDb, 0)} dB`);
  if (e.lengthPct !== null) parts.push(`length ${sign(e.lengthPct, 0)}%`);
  return parts.length ? parts.join(', ') : 'nothing measurable';
}

/** The headline: "Emphasis 72: pitch ...", or why there is none. */
export function emphasisHeadline(e: EmphasisScore): string {
  if (!e.used || e.score === null) {
    const why =
      e.reason === 'no pitch data'
        ? 'this take was recorded without pitch tracking'
        : e.reason === 'too few syllables said'
          ? 'too few stressed and unstressed syllables were said'
          : 'the cues could not be measured';
    return `Emphasis not scored: ${why}.`;
  }
  return `Emphasis ${e.score}: ${cueSummary(e)}.`;
}

/** How the score is used: "Counts 20% of the score." */
export function emphasisWeightNote(e: EmphasisScore): string {
  if (!e.used) return '';
  return e.weight > 0
    ? `Counts ${Math.round(e.weight * 100)}% of the score.`
    : 'Not counted in the score (Emphasis weight is off).';
}
