// Reference readings: the JSON shape written by scripts/reference (forced alignment of a recorded
// reading) and its conversion to M0 chart lines. Pure and unit-tested. All times in the JSON are
// seconds from the start of the committed clip.
import { restKind } from './chart.ts';
import type { ChartLine, ChartWord, Syllable } from './types.ts';

export interface ReferencePhone {
  /** ARPAbet symbol with the stress digit on vowels ("AH0", "S"). */
  p: string;
  start: number;
  end: number;
}

export interface ReferenceSyllable {
  /** The syllable's phones, lower-case without stress digits, dot-separated: "s.ah.m". */
  text: string;
  phones: ReferencePhone[];
  /** First onset consonant start .. last coda consonant end. */
  start: number;
  end: number;
  /** Start of the vowel: where the syllable "lands" (the p-centre target), used as the chart time. */
  nucleusStart: number;
  /** ARPAbet stress digit of the vowel: 0 none, 1 primary, 2 secondary. */
  lexicalStress: 0 | 1 | 2;
  /** Stress from the verse template (x / x / ...): true on the beats. */
  metricalStress: boolean;
}

export interface ReferenceWord {
  text: string;
  start: number;
  end: number;
  syllables: ReferenceSyllable[];
}

export interface ReferenceLine {
  text: string;
  /** First word start .. last word end. */
  start: number;
  end: number;
  words: ReferenceWord[];
  /** Syllable count (the verse template has 10, or 11 with a feminine ending). */
  syllableCount: number;
  /** Indices (counted over the line's syllables) where lexical and metrical stress disagree. */
  stressMismatches: number[];
}

export interface ReferenceReading {
  kind: 'two-beat-reference-reading';
  schemaVersion: 1;
  /** What the piece is and where the audio came from. */
  title: string;
  source: string;
  reader: string;
  licence: string;
  credit: string;
  /** The aligner, its models and their licence. */
  alignment: string;
  /** Clip file name next to this JSON. */
  audioFile: string;
  sampleRate: number;
  durationS: number;
  /** Seconds of the clip before the first word of the first line. */
  offsetS: number;
  lines: ReferenceLine[];
}

/** Which stress disagreements to flag: a primary-stress syllable off the beat, or an unstressed one on it. */
export function stressDisagrees(lexical: 0 | 1 | 2, metrical: boolean): boolean {
  if (lexical === 2) return false; // secondary stress can go either way
  return (lexical === 1) !== metrical;
}

export function isReferenceReading(v: unknown): v is ReferenceReading {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Partial<ReferenceReading>;
  return r.kind === 'two-beat-reference-reading' && r.schemaVersion === 1 && Array.isArray(r.lines);
}

/** Syllable text for the chart: kept short; only its length matters to the stage layout. */
function chartSyllable(s: ReferenceSyllable, t0: number): Syllable {
  return { text: s.text, stressed: s.metricalStress, t: s.nucleusStart - t0 };
}

/**
 * Convert an alignment to chart lines. Line time 0 is the first syllable's vowel start, like the
 * beat-grid charts. A word's window runs from its first vowel start to the next word's first vowel
 * start; the last word's window ends where its speech ends. Stress is the metrical stress.
 */
export function referenceToChartLines(
  reading: ReferenceReading,
  speaker: string,
  lineSpan: (line: ReferenceLine) => { from: number; to: number } = defaultSpan,
): ChartLine[] {
  return reading.lines.map((rl) => {
    const first = rl.words[0]?.syllables[0];
    const t0 = first ? first.nucleusStart : rl.start;
    let phrase = 0;
    const words: ChartWord[] = rl.words.map((rw) => {
      const syllables = rw.syllables.map((s) => chartSyllable(s, t0));
      const start = syllables[0]?.t ?? rw.start - t0;
      const w: ChartWord = { text: rw.text, syllables, start, end: start, phrase };
      if (restKind(rw.text)) phrase += 1;
      return w;
    });
    words.forEach((w, i) => {
      const next = words[i + 1];
      const lastWord = rl.words[i];
      w.end = next ? next.start : Math.max(w.start + 0.05, (lastWord?.end ?? 0) - t0);
    });
    const span = lineSpan(rl);
    return {
      speaker,
      text: rl.text,
      words,
      duration: words[words.length - 1]?.end ?? 0,
      refAudio: { from: span.from, to: span.to, t0 },
    };
  });
}

/** Clip span to play for "listen to this line": a little before the first word, a little after the last. */
export function defaultSpan(line: ReferenceLine): { from: number; to: number } {
  return { from: Math.max(0, line.start - 0.15), to: line.end + 0.25 };
}
