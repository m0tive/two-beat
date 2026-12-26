// The end-of-scene review as plain data: the whole scene in order, with what each player managed.
// Pure and JSON-able (no React, DOM or audio), so it can later be built from several players'
// results and sent between phones. A character is played by a player or by the robot; one player may
// play several. Scores are weighted by words.
import type { Grade, TakeScore } from '../m0/types.ts';
import { misheard } from '../words/align.ts';
import type { PerformanceResult, ResultWord } from './performance.ts';
import {
  IMPACT_POINTS,
  LINE_POINTS,
  PERFECT_POINTS,
  SOFT_PENALTY,
  type SpeechPoints,
} from './points.ts';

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
  /** Said on time. null: never reached, or said by the robot. */
  hit: boolean | null;
  /** An impact word given real emphasis, or not. null: not an impact word, or not measured. */
  impact: boolean | null;
  /** The word check found it in what was said, or not. null: the line was not checked. */
  right: boolean | null;
  /** With `right` false: what was heard in its place, '' for nothing. */
  heard: string;
  /** A soft word said too loud. */
  thumped?: true;
}

/** What the word check heard for a line, and whether it judged the line said. */
export interface LineCheck {
  heard: string;
  said: boolean;
}

export interface SpokenTurn {
  kind: 'line';
  speaker: string;
  /** null: the robot. */
  player: string | null;
  lines: ReviewWord[][];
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
  /** Of the words in lines that were checked. */
  right: Count;
  /** Of all the words: never reached is not a hit. */
  hits: Count;
  /** Of the impact words whose emphasis was measured. */
  impact: Count;
}

export interface Count {
  got: number;
  of: number;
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

/** A performed line: its words with their marks, and its score (null if never started). */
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
  points: number;
  trial: number;
  right: Count;
  hits: Count;
  impact: Count;
}

const emptyTally = (): Tally => ({
  words: 0,
  points: 0,
  trial: 0,
  right: { got: 0, of: 0 },
  hits: { got: 0, of: 0 },
  impact: { got: 0, of: 0 },
});

const mark = (c: Count, value: boolean | null) => {
  if (value === null) return;
  c.of++;
  if (value) c.got++;
};

function count(t: Tally, line: PerformedLine): void {
  t.words += line.words.length;
  for (const w of line.words) {
    mark(t.right, w.right);
    mark(t.hits, w.hit === true);
    mark(t.impact, w.impact);
  }
  const take = line.take;
  if (!take) return;
  const n = take.attempted ?? 0;
  t.points += take.score * n;
  const timing = take.timingScore ?? take.score;
  const beats = take.emphasis?.used ? take.emphasis.score : null;
  // As in the real score, a line whose emphasis could not be measured goes by timing alone.
  const share = beats === null ? 0 : TRIAL_BEATS_SHARE;
  t.trial += ((1 - share) * timing + share * (beats ?? 0)) * n;
}

const scoreOf = (t: Tally): ReviewScore => ({
  score: Math.round(t.points / Math.max(1, t.words)),
  trial: Math.round(t.trial / Math.max(1, t.words)),
  right: t.right,
  hits: t.hits,
  impact: t.impact,
});

/** For made-up results: every hit is a perfect one, and a line with no wrong word was said. */
function pointsOf(turns: readonly ReviewTurn[]): SpeechPoints {
  const sum = { total: 0, max: 0 };
  for (const turn of turns) {
    if (turn.kind !== 'line' || turn.player === null) continue;
    for (const line of turn.lines) {
      for (const w of line) {
        if (w.hit) sum.total += PERFECT_POINTS;
        if (w.impact) sum.total += IMPACT_POINTS;
        if (w.impact !== null) sum.max += IMPACT_POINTS;
        if (w.thumped) sum.total = Math.max(0, sum.total - SOFT_PENALTY);
      }
      if (line.every((w) => w.right)) sum.total += LINE_POINTS;
      sum.max += line.length * PERFECT_POINTS + LINE_POINTS;
    }
  }
  return sum;
}

/** A word with no marks: the robot's, or never reached. */
const plain = (text: string): ReviewWord => ({
  text,
  hit: null,
  impact: null,
  right: null,
  heard: '',
});

/** A line with no result: nothing reached, nothing scored. */
const unperformed = (text: string): PerformedLine => ({
  words: text.split(/\s+/).filter(Boolean).map(plain),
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
    if (player !== null) {
      let part = characters.get(speaker);
      if (!part) characters.set(speaker, (part = emptyTally()));
      let mine = players.get(player);
      if (!mine) players.set(player, (mine = emptyTally()));
      for (const line of lines) {
        for (const t of [total, part, mine]) count(t, line);
      }
    }
    return {
      kind: 'line',
      speaker,
      player,
      lines: lines.map((l) => l.words.map((w) => (player === null ? plain(w.text) : w))),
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

const hitOf = (grade: Grade | null) => (grade === null ? null : grade !== 'miss');

/** A spoken line's words with their marks; `check` is what was heard of it, if it was checked. */
function marked(words: readonly ResultWord[], check: LineCheck | null): ReviewWord[] {
  const texts = words.map((w) => w.text);
  const wrong = check && misheard(texts, check.heard, check.said);
  return words.map((w, i) => ({
    text: w.text,
    hit: hitOf(w.grade),
    impact: w.impact,
    right: wrong ? wrong[i] === null : null,
    heard: wrong?.[i] ?? '',
    ...(w.thumped ? { thumped: w.thumped } : {}),
  }));
}

/** The review of one finished speech: a turn for each run of lines by one speaker, all yours.
 *  `checks` is by line. */
export function reviewOfSpeech(
  result: PerformanceResult,
  points?: SpeechPoints,
  checks: readonly (LineCheck | null)[] = [],
): SceneReview {
  const scene: { speaker: string; lines: PerformedLine[] }[] = [];
  result.lines.forEach((line, i) => {
    const speaker = titleCase(line.speaker);
    let turn = scene[scene.length - 1];
    if (turn?.speaker !== speaker) scene.push((turn = { speaker, lines: [] }));
    turn.lines.push({ words: marked(line.words, checks[i] ?? null), take: line.take });
  });
  return buildReview({
    title: result.title,
    players: [SOLO],
    casting: Object.fromEntries(scene.map((t) => [t.speaker, SOLO.id])),
    scene,
    points,
  });
}

/** The three figures of a review, by name; one with nothing to count is left out. */
export const figuresOf = ({ right, hits, impact }: ReviewScore) =>
  (
    [
      { key: 'words', label: 'Right words', ...right },
      { key: 'hits', label: 'Hits', ...hits },
      { key: 'impact', label: 'Impact', ...impact },
    ] as const
  ).filter((f) => f.of > 0);

/** "A", "A and B", "A, B and C". */
export const listed = (names: readonly string[]): string =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** A line with a word the check did not hear. */
export const hasWrong = (words: readonly ReviewWord[]): boolean =>
  words.some((w) => w.right === false);

/** A turn with a wrong or missing word. */
export const hasSlip = (turn: ReviewTurn): boolean =>
  turn.kind === 'line' && turn.lines.some(hasWrong);
