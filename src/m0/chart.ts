// M0 chart building: turns an authored LineSource ("to BE or NOT...") into a timed ChartLine.
//
// Timing model: one tick = half a beat = 60 / bpm / 2 s. Each syllable occupies one tick; commas and
// full stops add rest ticks after the word.
//
// Stress snapping (TimingOptions.snapStressToBeat): ticks count from the first syllable at tick 0.
// The FIRST stressed syllable of the line defines the beat phase (its tick parity): a line that opens
// with an unstressed pickup ("to BE ...") puts BE on tick 1, so beats are the odd ticks for that line.
// Every later stressed syllable that would land off that phase waits one extra tick (the gap is added
// to the preceding word's window). Unstressed syllables are never moved on their own, they simply
// follow. Rests then shift the phase only until the next stress snaps back.
import type { Chart, ChartLine, ChartWord, LineSource, Syllable, TimingOptions } from './types.ts';

export const DEFAULT_TIMING: TimingOptions = {
  bpm: 90,
  commaRestTicks: 1,
  stopRestTicks: 2,
  snapStressToBeat: true,
};

export interface ParsedSyllable {
  text: string;
  stressed: boolean;
}
export interface ParsedWord {
  text: string;
  syllables: ParsedSyllable[];
}
export interface ParsedLine {
  speaker: string;
  text: string;
  words: ParsedWord[];
}

/** Stressed = has an uppercase letter and no lowercase letters (apostrophes etc. ignored). */
export function isStressed(syllable: string): boolean {
  return /\p{Lu}/u.test(syllable) && !/\p{Ll}/u.test(syllable);
}

function splitWs(s: string): string[] {
  return s.split(/\s+/).filter((w) => w.length > 0);
}

export function parseLine(src: LineSource): ParsedLine {
  const display = splitWs(src.text);
  const groups = splitWs(src.syllables);
  if (display.length !== groups.length) {
    throw new Error(
      `Line "${src.text}": ${display.length} words but ${groups.length} syllable groups.\n` +
        `  words:     ${display.join(' | ')}\n  syllables: ${groups.join(' | ')}`,
    );
  }
  const words = display.map((text, i): ParsedWord => {
    const group = groups[i] ?? '';
    const parts = group.split('-').filter((p) => p.length > 0);
    if (parts.length === 0) {
      throw new Error(`Line "${src.text}": word "${text}" has no syllables ("${group}")`);
    }
    return {
      text,
      syllables: parts.map((p) => ({ text: p.toLowerCase(), stressed: isStressed(p) })),
    };
  });
  return { speaker: src.speaker, text: src.text, words };
}

export type RestKind = 'comma' | 'stop' | null;

/** Punctuation class at the end of a display word, ignoring trailing quotes and brackets. */
export function restKind(word: string): RestKind {
  const core = word.replace(/["'‘’“”)\]}]+$/u, '');
  if (/[.?!…]$/u.test(core)) return 'stop';
  if (/[,;:—–-]$/u.test(core)) return 'comma';
  return null;
}

export function buildLine(src: LineSource, timing: TimingOptions): ChartLine {
  const parsed = parseLine(src);
  const tickS = 60 / timing.bpm / 2;
  let tick = 0;
  let phase: number | null = null;
  let phrase = 0;
  const words: ChartWord[] = [];

  for (const pw of parsed.words) {
    const syllables: Syllable[] = [];
    for (const ps of pw.syllables) {
      if (timing.snapStressToBeat && ps.stressed) {
        if (phase === null) phase = tick % 2;
        else if (tick % 2 !== phase) tick += 1;
      }
      syllables.push({ text: ps.text, stressed: ps.stressed, t: tick * tickS });
      tick += 1;
    }
    const start = syllables[0]?.t ?? tick * tickS;
    words.push({ text: pw.text, syllables, start, end: start, phrase });
    const kind = restKind(pw.text);
    if (kind) {
      tick += kind === 'comma' ? timing.commaRestTicks : timing.stopRestTicks;
      phrase += 1;
    }
  }
  words.forEach((w, i) => {
    const next = words[i + 1];
    const last = w.syllables[w.syllables.length - 1];
    w.end = next ? next.start : (last?.t ?? w.start) + tickS;
  });
  return {
    speaker: parsed.speaker,
    text: parsed.text,
    words,
    duration: words[words.length - 1]?.end ?? 0,
  };
}

export function buildChart(chart: Chart, timing: TimingOptions): ChartLine[] {
  return chart.lines.map((l) => buildLine(l, timing));
}

const H = 'HAMLET';
export const HAMLET: Chart = {
  id: 'hamlet-3-1',
  title: 'Hamlet: To be, or not to be',
  lines: [
    {
      speaker: H,
      text: 'To be, or not to be, that is the question:',
      syllables: 'to BE or NOT to BE that IS the QUES-tion',
    },
    {
      speaker: H,
      text: "Whether 'tis nobler in the mind to suffer",
      syllables: "WHETH-er 'tis NO-bler IN the MIND to SUF-fer",
    },
    {
      speaker: H,
      text: 'The slings and arrows of outrageous fortune,',
      syllables: 'the SLINGS and AR-rows OF out-RA-geous FOR-tune',
    },
    {
      speaker: H,
      text: 'Or to take arms against a sea of troubles',
      syllables: 'or TO take ARMS a-GAINST a SEA of TROU-bles',
    },
    {
      speaker: H,
      text: 'And by opposing end them. To die: to sleep;',
      syllables: 'and BY op-POS-ing END them TO DIE to SLEEP',
    },
    {
      speaker: H,
      text: 'No more; and by a sleep to say we end',
      syllables: 'no MORE and BY a SLEEP to SAY we END',
    },
    {
      speaker: H,
      text: 'The heart-ache and the thousand natural shocks',
      syllables: 'the HEART-ache AND the THOU-sand NAT-ral SHOCKS',
    },
    {
      speaker: H,
      text: "That flesh is heir to, 'tis a consummation",
      syllables: "that FLESH is HEIR to 'TIS a CON-sum-MA-tion",
    },
    {
      speaker: H,
      text: "Devoutly to be wish'd. To die, to sleep;",
      syllables: "de-VOUT-ly TO be WISH'D to DIE to SLEEP",
    },
    {
      speaker: H,
      text: "To sleep: perchance to dream: ay, there's the rub;",
      syllables: "to SLEEP per-CHANCE to DREAM ay THERE'S the RUB",
    },
  ],
};
