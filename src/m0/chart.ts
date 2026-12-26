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
  impact?: true;
  soft?: true;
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
    const marked = groups[i] ?? '';
    const impact = marked.startsWith('*');
    const soft = marked.startsWith('_');
    const group = impact || soft ? marked.slice(1) : marked;
    if (/[*_]/.test(group)) {
      throw new Error(
        `Line "${src.text}": one mark, * or _, at the start of a word's group ("${marked}")`,
      );
    }
    const parts = group.split('-').filter((p) => p.length > 0);
    if (parts.length === 0) {
      throw new Error(`Line "${src.text}": word "${text}" has no syllables ("${group}")`);
    }
    const syllables = parts.map((p) => ({ text: p.toLowerCase(), stressed: isStressed(p) }));
    // Emphasis is measured on the stressed syllable: without one there is nothing to measure.
    if (impact && !syllables.some((s) => s.stressed)) {
      throw new Error(`Line "${src.text}": impact word "${text}" has no stressed syllable`);
    }
    return { text, syllables, ...(impact ? { impact } : {}), ...(soft ? { soft } : {}) };
  });
  // A soft word is judged against an impact word already said.
  const first = words.findIndex((w) => w.impact);
  const early = words.find((w, i) => w.soft && (first < 0 || i < first));
  if (early) {
    throw new Error(`Line "${src.text}": soft word "${early.text}" has no impact word before it`);
  }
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
    words.push({
      text: pw.text,
      syllables,
      start,
      end: start,
      phrase,
      ...(pw.impact ? { impact: pw.impact } : {}),
      ...(pw.soft ? { soft: pw.soft } : {}),
    });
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
      syllables: 'to *BE or *NOT _to BE that IS the *QUES-tion',
    },
    {
      speaker: H,
      text: "Whether 'tis nobler in the mind to suffer",
      syllables: "WHETH-er 'tis *NO-bler IN _the *MIND _to *SUF-fer",
    },
    {
      speaker: H,
      text: 'The slings and arrows of outrageous fortune,',
      syllables: 'the *SLINGS _and *AR-rows OF *out-RA-geous FOR-tune',
    },
    {
      speaker: H,
      text: 'Or to take arms against a sea of troubles',
      syllables: 'or TO take *ARMS a-GAINST _a *SEA _of *TROU-bles',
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

const S = 'SONNET 18';
/**
 * Sonnet 18 (1609 Quarto text, modern spelling). Stress is the verse template (x / x / x / x / x /),
 * i.e. the METRICAL stress, not the dictionary's: "SOME-time" is "some-TIME", "temperate" is
 * "TEM-per-ATE" (promoted last syllable). The same stress is stored in the reference reading.
 */
export const SONNET_18: Chart = {
  id: 'sonnet-18',
  title: 'Sonnet 18: Shall I compare thee',
  lines: [
    {
      speaker: S,
      text: "Shall I compare thee to a summer's day?",
      syllables: "shall I com-PARE thee TO a SUM-mer's DAY",
    },
    {
      speaker: S,
      text: 'Thou art more lovely and more temperate:',
      syllables: 'thou ART more LOVE-ly AND more TEM-per-ATE',
    },
    {
      speaker: S,
      text: 'Rough winds do shake the darling buds of May,',
      syllables: 'rough WINDS do SHAKE the DAR-ling BUDS of MAY',
    },
    {
      speaker: S,
      text: "And summer's lease hath all too short a date;",
      syllables: "and SUM-mer's LEASE hath ALL too SHORT a DATE",
    },
    {
      speaker: S,
      text: 'Sometime too hot the eye of heaven shines,',
      syllables: 'some-TIME too HOT the EYE of HEAV-en SHINES',
    },
    {
      speaker: S,
      text: "And often is his gold complexion dimm'd;",
      syllables: "and OF-ten IS his GOLD com-PLEX-ion DIMM'D",
    },
    {
      speaker: S,
      text: 'And every fair from fair sometime declines,',
      syllables: 'and EV-ery FAIR from FAIR some-TIME de-CLINES',
    },
    {
      speaker: S,
      text: "By chance or nature's changing course untrimm'd;",
      syllables: "by CHANCE or NA-ture's CHANG-ing COURSE un-TRIMM'D",
    },
    {
      speaker: S,
      text: 'But thy eternal summer shall not fade,',
      syllables: 'but THY e-TER-nal SUM-mer SHALL not FADE',
    },
    {
      speaker: S,
      text: "Nor lose possession of that fair thou ow'st;",
      syllables: "nor LOSE pos-SES-sion OF that FAIR thou OW'ST",
    },
    {
      speaker: S,
      text: "Nor shall death brag thou wander'st in his shade,",
      syllables: "nor SHALL death BRAG thou WAN-der'st IN his SHADE",
    },
    {
      speaker: S,
      text: "When in eternal lines to time thou grow'st:",
      syllables: "when IN e-TER-nal LINES to TIME thou GROW'ST",
    },
    {
      speaker: S,
      text: 'So long as men can breathe or eyes can see,',
      syllables: 'so LONG as MEN can BREATHE or EYES can SEE',
    },
    {
      speaker: S,
      text: 'So long lives this, and this gives life to thee.',
      syllables: 'so LONG lives THIS and THIS gives LIFE to THEE',
    },
  ],
};

/** Line times of the stressed syllables: the "beats" of a reference reading. */
export function stressTimes(line: ChartLine): number[] {
  const out: number[] = [];
  for (const w of line.words) for (const s of w.syllables) if (s.stressed) out.push(s.t);
  return out;
}

/** How long a stress pulse takes to fade (s), at most. */
export const STRESS_PULSE_S = 0.5;

/**
 * Pulse phase 0..1 at line time `t` for the reference timing: 0 at a stressed syllable, rising to 1
 * over STRESS_PULSE_S or until the next stressed syllable, then resting at 1. null before the first.
 */
export function stressPulsePhase(times: number[], t: number): number | null {
  let k = -1;
  for (let i = 0; i < times.length; i++) {
    if ((times[i] as number) <= t) k = i;
    else break;
  }
  if (k < 0) return null;
  const at = times[k] as number;
  const next = times[k + 1];
  const span = next === undefined ? STRESS_PULSE_S : Math.min(STRESS_PULSE_S, next - at);
  return Math.min(1, (t - at) / Math.max(0.05, span));
}
