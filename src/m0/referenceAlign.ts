// Build side of the reference readings: Montreal Forced Aligner TextGrid -> syllables with lexical
// and metrical stress. Used by scripts/reference/textgrid-to-json.ts, never by the game at runtime.
import { stressDisagrees } from './reference.ts';
import type {
  ReferenceLine,
  ReferencePhone,
  ReferenceSyllable,
  ReferenceWord,
} from './reference.ts';

export interface Interval {
  start: number;
  end: number;
  text: string;
}

export interface TextGrid {
  words: Interval[];
  phones: Interval[];
}

/** Read the "words" and "phones" interval tiers of a long-format Praat TextGrid. */
export function parseTextGrid(src: string): TextGrid {
  const out: TextGrid = { words: [], phones: [] };
  for (const tier of src.split(/item \[\d+\]:/).slice(1)) {
    const name = /name = "(.*?)"/.exec(tier)?.[1];
    if (name !== 'words' && name !== 'phones') continue;
    const re = /xmin = ([\d.eE+-]+)\s+xmax = ([\d.eE+-]+)\s+text = "(.*?)"/g;
    const list: Interval[] = [];
    for (const m of tier.matchAll(re)) {
      list.push({ start: Number(m[1]), end: Number(m[2]), text: m[3] ?? '' });
    }
    out[name] = list;
  }
  return out;
}

// ---- Syllabification ---------------------------------------------------------------------------

export const isVowel = (p: string) => /\d$/.test(p);
export const stressDigit = (p: string): 0 | 1 | 2 => {
  const d = /(\d)$/.exec(p)?.[1];
  return d === '1' ? 1 : d === '2' ? 2 : 0;
};
export const baseSymbol = (p: string) => p.replace(/\d$/, '');

const STOPS_FRICS = new Set(['P', 'B', 'T', 'D', 'K', 'G', 'F', 'V', 'TH', 'SH']);
const LIQUIDS_GLIDES = new Set(['L', 'R', 'W']);
const S_PLUS = new Set(['P', 'T', 'K', 'M', 'N', 'L', 'W', 'F']);

/** Is this consonant cluster a plausible English syllable onset? (simple maximal-onset rule) */
export function legalOnset(c: string[]): boolean {
  if (c.length === 0) return true;
  if (c.length === 1) return c[0] !== 'NG';
  const [a, b, d] = c as [string, string, string?];
  if (c.length === 2) {
    if (a === 'S') return S_PLUS.has(b);
    if (STOPS_FRICS.has(a) && LIQUIDS_GLIDES.has(b)) {
      return !(b === 'L' && (a === 'T' || a === 'D' || a === 'TH' || a === 'V' || a === 'SH'));
    }
    if (b === 'Y')
      return ['P', 'B', 'T', 'D', 'K', 'G', 'F', 'V', 'M', 'N', 'HH', 'L', 'S'].includes(a);
    return false;
  }
  if (c.length === 3 && d !== undefined) {
    return (
      a === 'S' &&
      (b === 'P' || b === 'T' || b === 'K') &&
      (d === 'R' || d === 'L' || d === 'W' || d === 'Y')
    );
  }
  return false;
}

/**
 * Group a word's phones (ARPAbet, stress digits on vowels) into syllables. Returns, per syllable,
 * the index range [from, to) into `phones`, and the index of its vowel. Each vowel is a nucleus;
 * a consonant cluster between two vowels goes to the following syllable as far as it is a legal
 * onset, the rest closes the previous syllable. Word-initial consonants are the first onset and
 * word-final ones the last coda. Returns [] for a word with no vowel.
 */
export function syllabify(phones: string[]): { from: number; to: number; nucleus: number }[] {
  const nuclei: number[] = [];
  phones.forEach((p, i) => {
    if (isVowel(p)) nuclei.push(i);
  });
  if (nuclei.length === 0) return [];
  const bounds: number[] = [0]; // start index of each syllable
  for (let k = 0; k + 1 < nuclei.length; k++) {
    const a = (nuclei[k] as number) + 1;
    const b = nuclei[k + 1] as number;
    let split = b; // all consonants closing the previous syllable
    for (let i = a; i < b; i++) {
      // longest suffix cluster phones[i..b) that is a legal onset
      if (legalOnset(phones.slice(i, b).map(baseSymbol))) {
        split = i;
        break;
      }
    }
    bounds.push(split);
  }
  bounds.push(phones.length);
  return nuclei.map((nucleus, k) => ({
    from: bounds[k] as number,
    to: bounds[k + 1] as number,
    nucleus,
  }));
}

// ---- Metre ---------------------------------------------------------------------------------------

/**
 * Iambic template (x / x / x / x / x /): beats on the 2nd, 4th, ... syllable. A line with 11
 * syllables has a feminine ending: the extra syllable is unstressed, so the same rule holds.
 */
export function metricalStress(syllableIndex: number): boolean {
  return syllableIndex % 2 === 1;
}

// ---- TextGrid -> reading lines -------------------------------------------------------------------

const round3 = (x: number) => Math.round(x * 1000) / 1000;

export interface LineInput {
  /** The line as displayed, words separated by single spaces. */
  text: string;
}

/**
 * Build reading lines from an alignment. `lines` are the displayed lines; their words (split on
 * whitespace) must match the non-empty word intervals of the TextGrid in order, starting at
 * `firstWordIndex` (to skip an announcement). Times are shifted by `-clipStart` (seconds, in the
 * TextGrid's time base) so they are relative to the clip.
 */
export function buildLines(
  grid: TextGrid,
  lines: LineInput[],
  firstWordIndex: number,
  clipStart: number,
): ReferenceLine[] {
  const spoken = grid.words.filter((w) => w.text !== '' && w.text !== '<eps>');
  const shift = (t: number) => round3(t - clipStart);
  let wi = firstWordIndex;
  return lines.map((l) => {
    const displayWords = l.text.split(/\s+/).filter((w) => w.length > 0);
    const words: ReferenceWord[] = displayWords.map((text) => {
      const iv = spoken[wi++];
      if (!iv) throw new Error(`The alignment has no word for "${text}"`);
      const phones = grid.phones.filter(
        (p) => p.text !== '' && p.start >= iv.start - 1e-6 && p.end <= iv.end + 1e-6,
      );
      const syl = syllabify(phones.map((p) => p.text));
      const syllables: ReferenceSyllable[] = syl.map((s) => {
        const ph: ReferencePhone[] = phones.slice(s.from, s.to).map((p) => ({
          p: p.text,
          start: shift(p.start),
          end: shift(p.end),
        }));
        const nuc = phones[s.nucleus] as Interval;
        return {
          text: ph.map((p) => baseSymbol(p.p).toLowerCase()).join('.'),
          phones: ph,
          start: ph[0]?.start ?? shift(nuc.start),
          end: ph[ph.length - 1]?.end ?? shift(nuc.end),
          nucleusStart: shift(nuc.start),
          lexicalStress: stressDigit(nuc.text),
          metricalStress: false, // set per line below
        };
      });
      return { text, start: shift(iv.start), end: shift(iv.end), syllables };
    });
    const all = words.flatMap((w) => w.syllables.map((s) => ({ s, poly: w.syllables.length > 1 })));
    const stressMismatches: number[] = [];
    all.forEach(({ s, poly }, i) => {
      s.metricalStress = metricalStress(i);
      // Dictionary stress on one-syllable words is unreliable ("and", "of" vary with the sentence),
      // so only words of two or more syllables can flag a disagreement.
      if (poly && stressDisagrees(s.lexicalStress, s.metricalStress)) stressMismatches.push(i);
    });
    return {
      text: l.text,
      start: words[0]?.start ?? 0,
      end: words[words.length - 1]?.end ?? 0,
      words,
      syllableCount: all.length,
      stressMismatches,
    };
  });
}
