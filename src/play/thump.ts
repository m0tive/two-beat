// Soft words: was one thumped? It is compared with the impact word said before it, on the same
// per-syllable measures as emphasis: its loudest syllable's peak and its highest syllable's pitch.
// Pure.
import { toSemitones, type SyllableMeasure } from '../m0/emphasis.ts';
import type { ChartWord } from '../m0/types.ts';

/** Thumped: at least this much louder AND this much higher than the impact word. */
export const THUMP = { db: 2, st: 1 } as const;

/** A word's peak (dB) and pitch (semitones over 100 Hz); null when not measured. */
export interface Level {
  db: number | null;
  st: number | null;
}

export interface SoftCheck {
  /** The impact word it was compared with; null if none before it was said. */
  against: string | null;
  /** The soft word less the impact word. */
  db: number | null;
  st: number | null;
  /** null: could not be measured, which is never punished. */
  thumped: boolean | null;
}

export interface VoiceNote {
  line: number;
  text: string;
  level: Level;
  /** For an impact word: whether it earned its points; null if not measured. */
  earned?: boolean | null;
  /** For a soft word; an impact word has none. */
  soft?: SoftCheck;
}

const highest = (xs: number[]) => (xs.length ? Math.max(...xs) : null);

export function wordLevel(ms: readonly SyllableMeasure[], word: number): Level {
  const mine = ms.filter((m) => m.word === word);
  return {
    db: highest(mine.map((m) => m.peakDb)),
    st: highest(mine.flatMap((m) => (m.f0 === null ? [] : [toSemitones(m.f0)]))),
  };
}

/** Against the nearest impact word before it that was said. Off the beat, a word's time holds some of
 *  its neighbour's voice, so unless both were on time (`hit`) nothing is judged. */
export function judgeSoft(
  words: readonly ChartWord[],
  ms: readonly SyllableMeasure[],
  word: number,
  hit: (word: number) => boolean,
): SoftCheck {
  let k = word - 1;
  while (k >= 0 && !(words[k]?.impact && ms.some((m) => m.word === k))) k--;
  const mine = wordLevel(ms, word);
  const theirs = wordLevel(ms, k);
  const db = mine.db === null || theirs.db === null ? null : mine.db - theirs.db;
  const st = mine.st === null || theirs.st === null ? null : mine.st - theirs.st;
  const known = db !== null && st !== null && hit(word) && hit(k);
  const thumped = known ? db >= THUMP.db && st >= THUMP.st : null;
  return { against: words[k]?.text ?? null, db, st, thumped };
}

/** What is kept of a graded word: nothing unless it is an impact or a soft word. */
export function noteVoice(
  words: readonly ChartWord[],
  ms: readonly SyllableMeasure[],
  line: number,
  word: number,
  hit: (word: number) => boolean,
): VoiceNote | null {
  const w = words[word];
  if (!w || !(w.impact || w.soft)) return null;
  const note: VoiceNote = { line, text: w.text, level: wordLevel(ms, word) };
  if (w.soft) note.soft = judgeSoft(words, ms, word, hit);
  return note;
}

const num = (x: number | null) => (x === null ? '?' : x.toFixed(1));
const signed = (x: number | null) => (x !== null && x >= 0 ? '+' : '') + num(x);
const verdict = (t: boolean | null) => (t === null ? 'not judged' : t ? 'THUMPED' : 'ok');
const bare = (text: string) => text.replace(/[^\p{L}\p{N}']/gu, '');

const against = (s: SoftCheck) =>
  `${signed(s.db)} dB ${signed(s.st)} st vs ${s.against ? bare(s.against) : 'nothing'}: ${verdict(s.thumped)}`;

/** The debug panel's line for the last soft word judged. */
export function lastSoftText(notes: readonly VoiceNote[]): string {
  const last = [...notes].reverse().find((n) => n.soft);
  return `Soft word: ${last?.soft ? `${bare(last.text)} ${against(last.soft)}` : 'none yet'}`;
}

/** Every impact and soft word of a speech with its numbers, for setting the level. */
export function voicesText(
  notes: readonly VoiceNote[],
  lag: { value: number; learned: boolean },
): string {
  const words = notes.map((n) => {
    const level = `${n.line + 1} ${n.soft ? '_' : '*'}${bare(n.text)} ${num(n.level.db)} dB ${num(n.level.st)} st`;
    if (n.soft) return `${level} (${against(n.soft)})`;
    return `${level} ${n.earned ? 'IMPACT' : n.earned === false ? 'no impact' : 'not judged'}`;
  });
  const from = lag.learned ? 'learned' : 'default';
  return `Speech: lag ${lag.value.toFixed(2)} s ${from}; ${words.join('; ') || 'none yet'}`;
}

/** A card waiting longer than this is worth a mention (s). */
const HUNG_S = 0.15;

/** The debug panel's line for the cards that waited for their word, line by line. */
export function paceText(
  hangs: readonly { line: number; word: number; s: number; given: boolean }[],
  text: (line: number, word: number) => string,
): string {
  const lines = new Map<number, string[]>();
  for (const h of hangs) {
    if (h.s <= HUNG_S) continue;
    const words = lines.get(h.line) ?? [];
    lines.set(h.line, words);
    words.push(`${bare(text(h.line, h.word))} ${h.s.toFixed(2)}${h.given ? ' (given)' : ''}`);
  }
  const all = [...lines].map(([line, words]) => `${line + 1}: ${words.join(', ')}`);
  return `Pace: ${all.join('; ') || 'nothing hung'}`;
}
