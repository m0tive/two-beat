// The end-of-scene review as plain data: the whole scene in order, with what each player managed.
// Pure and JSON-able (no React, DOM or audio), so it can later be built from several players'
// results and sent between phones. A character is played by a player or by the robot; one player may
// play several. Every measure is weighted by words.
import type { Grade, TakeScore } from '../m0/types.ts';
import { hintFor, type HintTake, type PerformanceResult } from './performance.ts';

export interface ReviewPlayer {
  id: string;
  name: string;
}

/** Who played a character: a player's id, or null for the robot. */
export interface ReviewPart {
  character: string;
  player: string | null;
}

export interface ReviewWord {
  text: string;
  /** null: never reached, or said by the robot. */
  grade: Grade | null;
}

export interface SpokenTurn {
  kind: 'line';
  speaker: string;
  /** null: the robot. */
  player: string | null;
  lines: ReviewWord[][];
  /** 0-100; null for the robot. */
  score: number | null;
  /** Only where there is something to say. */
  note: string | null;
}

export type ReviewTurn = SpokenTurn | { kind: 'direction'; text: string };

export interface ReviewScore {
  /** 0-100 over all the words; words never reached count as nothing. */
  score: number;
  /** 0-100 over the words reached; null if none were. */
  onTime: number | null;
  /** 0-100 over the lines where emphasis was measured; null if it was not. */
  bigBeats: number | null;
  /** Words not missed, of all the words (never reached counts as not said). */
  said: number;
  words: number;
}

export interface SceneReview {
  title: string;
  /** Made-up results, for looking at the screens. */
  sample: boolean;
  players: ReviewPlayer[];
  /** In order of first appearance. */
  parts: ReviewPart[];
  turns: ReviewTurn[];
  total: ReviewScore;
  /** By player id. */
  byPlayer: Record<string, ReviewScore>;
  /** By character, for the characters players played. */
  byPart: Record<string, ReviewScore>;
  verdict: string;
  /** The one thing to try next time. */
  tip: string | null;
}

/** What the review reads from a line's score (a TakeScore is one). */
export type LineScore = HintTake &
  Pick<TakeScore, 'score' | 'timingScore' | 'medianOffsetMs' | 'attempted'>;

/** A performed line: its words with their grades, and its score (null if never started). */
export interface PerformedLine {
  words: ReviewWord[];
  take: LineScore | null;
}

export type SceneEntry =
  | { direction: string }
  /** A turn. A line that is only text has no result (the robot's, or a player never got to it). */
  | { speaker: string; lines: (string | PerformedLine)[] };

export interface SceneInput {
  title: string;
  sample?: boolean;
  players: ReviewPlayer[];
  /** Character to player id. A character not listed is the robot's. */
  casting: Record<string, string>;
  scene: SceneEntry[];
}

/** By total, the first that fits. */
const VERDICTS: readonly (readonly [number, string])[] = [
  [90, 'Put this one on the posters.'],
  [70, 'They’d pay to see it again.'],
  [50, 'Nobody asked for a refund.'],
  [25, 'Well. You turned up.'],
  [0, 'The curtain did most of the work.'],
];

export const verdictFor = (score: number): string =>
  (VERDICTS.find(([from]) => score >= from) ?? VERDICTS[VERDICTS.length - 1]!)[1];

interface Tally {
  words: number;
  said: number;
  misses: number;
  perfect: number;
  attempted: number;
  points: number;
  timing: number;
  beats: number;
  beatWords: number;
  offset: number;
  offsetWords: number;
  letGo: boolean;
}

const emptyTally = (): Tally => ({
  words: 0,
  said: 0,
  misses: 0,
  perfect: 0,
  attempted: 0,
  points: 0,
  timing: 0,
  beats: 0,
  beatWords: 0,
  offset: 0,
  offsetWords: 0,
  letGo: false,
});

function count(t: Tally, line: PerformedLine): void {
  t.words += line.words.length;
  for (const w of line.words) {
    if (w.grade && w.grade !== 'miss') t.said++;
    if (w.grade === 'miss') t.misses++;
    if (w.grade === 'perfect') t.perfect++;
  }
  const take = line.take;
  if (!take) return;
  const n = take.attempted ?? 0;
  t.attempted += n;
  t.points += take.score * n;
  t.timing += (take.timingScore ?? take.score) * n;
  if (take.emphasis?.used && take.emphasis.score !== null) {
    t.beats += take.emphasis.score * n;
    t.beatWords += n;
  }
  if (take.medianOffsetMs !== null) {
    t.offset += take.medianOffsetMs * n;
    t.offsetWords += n;
  }
  const release = take.hold.releaseOffsetMs;
  if (release !== null && release < -300) t.letGo = true;
}

const over = (sum: number, n: number) => (n > 0 ? Math.round(sum / n) : null);

const scoreOf = (t: Tally): ReviewScore => ({
  score: Math.round(t.points / Math.max(1, t.words)),
  onTime: over(t.timing, t.attempted),
  bigBeats: over(t.beats, t.beatWords),
  said: t.said,
  words: t.words,
});

/** What there is to say about a turn, the most pressing first. */
const NOTES: readonly (readonly [(t: Tally) => boolean, string])[] = [
  [(t) => t.attempted === 0, 'Never got this far.'],
  [(t) => t.attempted < t.words, 'Stopped before the end.'],
  [(t) => t.misses > t.words * 0.25, 'Several words got away.'],
  [(t) => t.letGo, 'Let go of Speak too soon.'],
  [(t) => t.offsetWords > 0 && t.offset / t.offsetWords > 150, 'A shade behind the beat.'],
  [(t) => t.offsetWords > 0 && t.offset / t.offsetWords < -150, 'Galloped ahead of the beat.'],
  [(t) => t.beatWords > 0 && t.beats / t.beatWords < 40, 'The big syllables want more.'],
  [(t) => t.words > 3 && t.perfect === t.words, 'Not a word out of place.'],
];

const noteFor = (t: Tally): string | null => NOTES.find(([fits]) => fits(t))?.[1] ?? null;

/** A line with no result: nothing reached, nothing scored. */
const unperformed = (text: string): PerformedLine => ({
  words: text
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => ({ text: t, grade: null })),
  take: null,
});

export function buildReview(input: SceneInput): SceneReview {
  const total = emptyTally();
  const players = new Map(input.players.map((p) => [p.id, emptyTally()]));
  const characters = new Map<string, Tally>();
  const parts = new Map<string, string | null>();
  const performed: PerformedLine[] = [];

  const turns = input.scene.map((entry): ReviewTurn => {
    if ('direction' in entry) return { kind: 'direction', text: entry.direction };
    const { speaker } = entry;
    const player = input.casting[speaker] ?? null;
    parts.set(speaker, player);
    const lines = entry.lines.map((l) => (typeof l === 'string' ? unperformed(l) : l));
    const turn = emptyTally();
    if (player !== null) {
      let part = characters.get(speaker);
      if (!part) characters.set(speaker, (part = emptyTally()));
      let mine = players.get(player);
      if (!mine) players.set(player, (mine = emptyTally()));
      for (const line of lines) {
        performed.push(line);
        for (const t of [total, turn, part, mine]) count(t, line);
      }
    }
    return {
      kind: 'line',
      speaker,
      player,
      lines: lines.map((l) =>
        l.words.map((w) => ({ text: w.text, grade: player === null ? null : w.grade })),
      ),
      score: player === null ? null : scoreOf(turn).score,
      note: player === null ? null : noteFor(turn),
    };
  });

  const scores = (m: Map<string, Tally>) =>
    Object.fromEntries([...m].map(([k, t]) => [k, scoreOf(t)]));
  const score = scoreOf(total);
  return {
    title: input.title,
    sample: input.sample ?? false,
    players: input.players,
    parts: [...parts].map(([character, player]) => ({ character, player })),
    turns,
    total: score,
    byPlayer: scores(players),
    byPart: scores(characters),
    verdict: verdictFor(score.score),
    tip:
      performed.length === 0
        ? null
        : hintFor(
            performed,
            performed.map((l) => l.take ?? undefined),
          ),
  };
}

export const SOLO: ReviewPlayer = { id: 'p1', name: 'You' };

const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

/** The review of one finished speech: a turn for each run of lines by one speaker, all yours. */
export function reviewOfSpeech(title: string, result: PerformanceResult): SceneReview {
  const scene: { speaker: string; lines: PerformedLine[] }[] = [];
  for (const line of result.lines) {
    const speaker = titleCase(line.speaker);
    let turn = scene[scene.length - 1];
    if (turn?.speaker !== speaker) scene.push((turn = { speaker, lines: [] }));
    turn.lines.push({ words: line.words, take: line.take });
  }
  return buildReview({
    title,
    players: [SOLO],
    casting: Object.fromEntries(scene.map((t) => [t.speaker, SOLO.id])),
    scene,
  });
}

/** "A", "A and B", "A, B and C". */
export const listed = (names: readonly string[]): string =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** The worst grade in a line that was performed: what its mark on the strip shows. */
export function worstGrade(words: readonly ReviewWord[]): Grade | null {
  if (words.some((w) => w.grade === 'miss')) return 'miss';
  if (words.some((w) => w.grade === 'good')) return 'good';
  return words.some((w) => w.grade) ? 'perfect' : null;
}

/** A turn with a missed or nearly word. */
export const hasSlip = (turn: ReviewTurn): boolean =>
  turn.kind === 'line' &&
  turn.lines.some((l) => l.some((w) => w.grade === 'miss' || w.grade === 'good'));
