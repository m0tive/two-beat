// What the tester sends back: numbers, labels and the text that was heard. Never audio.
import type { FrameStats } from './frameStats.ts';
import type { LoadTimes } from './protocol.ts';

export const LABELS = ['said', 'silly', 'nonsense', 'wrong'] as const;
export type Label = (typeof LABELS)[number];
export const LABEL_TEXT: Record<Label, string> = {
  said: 'Said it',
  silly: 'Silly voice',
  nonsense: 'Nonsense',
  wrong: 'Wrong line',
};
/** Goes that ought to pass; the others ought to fail. */
const HONEST: readonly Label[] = ['said', 'silly'];

export interface Go {
  n: number;
  line: string;
  heard: string;
  /** How alike the sounds are; decides pass. */
  percent: number;
  /** How alike the spellings are, for comparison. */
  lettersPercent: number;
  pass: boolean;
  label: Label | null;
  audioSeconds: number;
  /** Loudest sample of the recording, 0 to 1, before scaling. */
  peak: number;
  featuresMs: number;
  modelMs: number;
  /** From letting go to the answer. */
  totalMs: number;
  /** The stage was running meanwhile. */
  stage: boolean;
  frames: { before: FrameStats; during: FrameStats; after: FrameStats | null };
}

export interface Tally {
  rows: { label: Label; goes: number; passed: number; failed: number }[];
  honest: number;
  honestRejected: number;
  nonsense: number;
  nonsenseCaught: number;
}

export function tally(goes: readonly Pick<Go, 'label' | 'pass'>[]): Tally {
  const rows = LABELS.map((label) => {
    const mine = goes.filter((g) => g.label === label);
    const passed = mine.filter((g) => g.pass).length;
    return { label, goes: mine.length, passed, failed: mine.length - passed };
  });
  const honest = rows.filter((r) => HONEST.includes(r.label));
  const rest = rows.filter((r) => !HONEST.includes(r.label));
  const sum = (from: typeof rows, key: 'goes' | 'failed') => from.reduce((n, r) => n + r[key], 0);
  return {
    rows,
    honest: sum(honest, 'goes'),
    honestRejected: sum(honest, 'failed'),
    nonsense: sum(rest, 'goes'),
    nonsenseCaught: sum(rest, 'failed'),
  };
}

export interface WordsReport {
  schemaVersion: 2;
  app: 'two-beat-words';
  buildTime: string;
  commit: string;
  createdAt: string;
  browser: Record<string, unknown>;
  load: (LoadTimes & { jsHeapBefore: number | null; jsHeapAfter: number | null }) | null;
  mic: Record<string, unknown> | null;
  stage: Record<string, unknown> | null;
  errors: string[];
  tally: Tally;
  goes: Go[];
}
