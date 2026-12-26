// The end-of-scene review as plain data: the whole scene in order, with what each player managed.
// Pure and JSON-able (no React, DOM or audio), so it can later be built from several players'
// results and sent between phones. A character is played by a player or by the robot; one player may
// play several. Every measure is weighted by words.
import type { Grade, TakeScore } from '../m0/types.ts';
import type { PerformanceResult } from './performance.ts';
import { LINE_POINTS, PERFECT_POINTS, wordPoints, type SpeechPoints } from './points.ts';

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
}

export type ReviewTurn = SpokenTurn | { kind: 'direction'; text: string };

/** A second way to score, shown beside the real one while the owner compares them: the share of the
 *  score that the big syllables get (the real score gives them 20%). */
export const TRIAL_BEATS_SHARE = 0.35;

export interface ReviewScore {
  /** 0-100 over all the words; words never reached count as nothing. */
  score: number;
  /** The same performance scored the trial way. */
  trial: number;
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
  /** The headline: what the ticket showed at the end. */
  points: SpeechPoints;
  /** By player id. */
  byPlayer: Record<string, ReviewScore>;
  /** By character, for the characters players played. */
  byPart: Record<string, ReviewScore>;
  verdict: string;
}

/** What the review reads from a line's score (a TakeScore is one). */
export type LineScore = Pick<TakeScore, 'score' | 'timingScore' | 'attempted'> & {
  emphasis?: { used: boolean; score: number | null };
};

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
  /** The points as they were counted live; without them they are worked out from the grades. */
  points?: SpeechPoints;
}

/** By share of the points (%), the first that fits. */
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
  attempted: number;
  points: number;
  trial: number;
  timing: number;
  beats: number;
  beatWords: number;
}

const emptyTally = (): Tally => ({
  words: 0,
  said: 0,
  attempted: 0,
  points: 0,
  trial: 0,
  timing: 0,
  beats: 0,
  beatWords: 0,
});

function count(t: Tally, line: PerformedLine): void {
  t.words += line.words.length;
  for (const w of line.words) {
    if (w.grade && w.grade !== 'miss') t.said++;
  }
  const take = line.take;
  if (!take) return;
  const n = take.attempted ?? 0;
  t.attempted += n;
  t.points += take.score * n;
  const timing = take.timingScore ?? take.score;
  t.timing += timing * n;
  const beats = take.emphasis?.used ? take.emphasis.score : null;
  if (beats !== null) {
    t.beats += beats * n;
    t.beatWords += n;
  }
  // As in the real score, a line whose emphasis could not be measured goes by timing alone.
  const share = beats === null ? 0 : TRIAL_BEATS_SHARE;
  t.trial += ((1 - share) * timing + share * (beats ?? 0)) * n;
}

const over = (sum: number, n: number) => (n > 0 ? Math.round(sum / n) : null);

const scoreOf = (t: Tally): ReviewScore => ({
  score: Math.round(t.points / Math.max(1, t.words)),
  trial: Math.round(t.trial / Math.max(1, t.words)),
  onTime: over(t.timing, t.attempted),
  bigBeats: over(t.beats, t.beatWords),
  said: t.said,
  words: t.words,
});

/** For made-up results: a line with no missed word counts as said. */
function pointsOf(turns: readonly ReviewTurn[]): SpeechPoints {
  const sum = { total: 0, max: 0 };
  for (const turn of turns) {
    if (turn.kind !== 'line' || turn.player === null) continue;
    for (const line of turn.lines) {
      for (const w of line) sum.total += wordPoints(w.grade);
      if (line.every((w) => w.grade && w.grade !== 'miss')) sum.total += LINE_POINTS;
      sum.max += line.length * PERFECT_POINTS + LINE_POINTS;
    }
  }
  return sum;
}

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
    };
  });

  const scores = (m: Map<string, Tally>) =>
    Object.fromEntries([...m].map(([k, t]) => [k, scoreOf(t)]));
  const score = scoreOf(total);
  const points = input.points ?? pointsOf(turns);
  return {
    title: input.title,
    sample: input.sample ?? false,
    players: input.players,
    parts: [...parts].map(([character, player]) => ({ character, player })),
    turns,
    total: score,
    points,
    byPlayer: scores(players),
    byPart: scores(characters),
    verdict: verdictFor(Math.round((100 * points.total) / Math.max(1, points.max))),
  };
}

export const SOLO: ReviewPlayer = { id: 'p1', name: 'You' };

const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

/** The review of one finished speech: a turn for each run of lines by one speaker, all yours. */
export function reviewOfSpeech(result: PerformanceResult, points?: SpeechPoints): SceneReview {
  const scene: { speaker: string; lines: PerformedLine[] }[] = [];
  for (const line of result.lines) {
    const speaker = titleCase(line.speaker);
    let turn = scene[scene.length - 1];
    if (turn?.speaker !== speaker) scene.push((turn = { speaker, lines: [] }));
    turn.lines.push({ words: line.words, take: line.take });
  }
  return buildReview({
    title: result.title,
    players: [SOLO],
    casting: Object.fromEntries(scene.map((t) => [t.speaker, SOLO.id])),
    scene,
    points,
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
