import { describe, expect, it } from 'vitest';
import type { LevelFrame, Onset } from '../audio/api.ts';
import { synth } from '../m0/synthTake.ts';
import type { ChartLine } from '../m0/types.ts';
import { performanceSetup, PIECE_LINES } from './piece.ts';
import {
  FORCE_FROM_DB,
  FORCE_RANGE_DB,
  Performance,
  voiceLevel,
  VOICE_FROM_DB,
  VOICE_RANGE_DB,
} from './performance.ts';

const FLOOR = -60;
const setup = performanceSetup('test', FLOOR);
const lines = setup.lines;

/**
 * When each syllable is said, if the player reads along: line by line, a breath between. With `lag`,
 * every word after a line's first comes that much after its place, and the voice carries on between
 * syllables, as a reader's does.
 */
function reading(
  which: readonly ChartLine[],
  startAt: number,
  lag = 0,
): { frames: LevelFrame[]; onsets: Onset[]; ends: number[]; starts: number[]; lag: number } {
  const bursts: { from: number; to: number; db: number; f0: number }[] = [];
  const onsets: Onset[] = [];
  const ends: number[] = [];
  const starts: number[] = [];
  let t = startAt;
  for (const line of which) {
    // M0's synthetic take has a syllable's burst at its chart time; shift it to here.
    const take = synth(line, { db: -25, f0: 200, len: 0.22 }, { db: -36, f0: 150, len: 0.14 }, {});
    const shift = t - take.t0;
    const late = (at: number) => (at >= (line.words[1]?.start ?? Infinity) ? lag : 0);
    for (const o of take.onsets) {
      const by = shift + late(o.t - take.t0 + 0.001);
      onsets.push({ t: o.t + by, peakDb: o.peakDb });
      const f = take.frames.filter((x) => x.t >= o.t && x.db > -70);
      const first = f[0] as LevelFrame;
      const len = first.db > -30 ? 0.22 : 0.14;
      bursts.push({ from: o.t + by, to: o.t + by + len, db: first.db, f0: first.f0 ?? 150 });
    }
    starts.push(t);
    ends.push(t + line.duration);
    // A lagged reader takes a touch longer over the breath, so as not to speak as the line is armed.
    t += line.duration + 60 / setup.bpm + (lag ? 0.05 : 0);
  }
  const frames: LevelFrame[] = [];
  for (let x = startAt - 1; x < t + 30; x += 0.01) {
    const b = bursts.find((s) => x >= s.from && x < s.to);
    // Between a line's syllables a reader is not silent.
    const on = lag > 0 && starts.some((s, i) => x >= s && x < (ends[i] as number) + lag);
    const quiet = on ? { db: -42, f0: 150 } : { db: -75, f0: null };
    frames.push({ t: x, db: b ? b.db : quiet.db, f0: b ? b.f0 : quiet.f0 });
  }
  return { frames, onsets, ends, starts, lag };
}

interface Script {
  holds?: [number, number | null][];
  until: number;
  /** The voice lag judged with, if not the reading's own. */
  lagS?: number;
  /** Silence: no onsets and quiet frames. */
  mute?: boolean;
}

/** Feed the audio and the button in time order, stepping at 60 fps as the page does. */
function perform(p: Performance, audio: ReturnType<typeof reading>, script: Script, fps = 60) {
  p.lagS = script.lagS ?? audio.lag;
  let fi = 0;
  let oi = 0;
  const events = (script.holds ?? []).flatMap(([d, u]) => [
    { t: d, down: true },
    ...(u === null ? [] : [{ t: u, down: false }]),
  ]);
  let ei = 0;
  const words: string[] = [];
  let last = '';
  for (let now = 9; now < script.until; now += 1 / fps) {
    while (ei < events.length && (events[ei] as { t: number }).t <= now) {
      const e = events[ei++] as { t: number; down: boolean };
      if (e.down) p.press(e.t);
      else p.release(e.t);
    }
    while (fi < audio.frames.length && (audio.frames[fi] as LevelFrame).t <= now) {
      const f = audio.frames[fi++] as LevelFrame;
      p.level(script.mute ? { t: f.t, db: -75 } : f);
    }
    while (oi < audio.onsets.length && (audio.onsets[oi] as Onset).t <= now) {
      const o = audio.onsets[oi++] as Onset;
      if (!script.mute) p.onset(o);
    }
    const v = p.update(now);
    const key = v.word < 0 ? '' : `${v.line}.${v.word}`;
    if (key && key !== last) words.push(key);
    last = key;
    if (v.done) return { words, at: now };
  }
  return { words, at: script.until };
}

const all = reading(lines, 10);
const end = all.ends[all.ends.length - 1] as number;
const wordCount = lines.reduce((n, l) => n + l.words.length, 0);

describe('performance', () => {
  it('is the first lines of the soliloquy, spoken by its speaker', () => {
    expect(lines).toHaveLength(PIECE_LINES);
    expect(lines[0]?.text).toBe('To be, or not to be, that is the question:');
    expect(lines.every((l) => l.speaker === 'HAMLET')).toBe(true);
  });

  it('scores a good take well, showing every word once and in order', () => {
    const p = new Performance(setup, 2);
    expect(p.slot).toBe(2);
    expect(p.view.phase).toBe('idle');
    const run = perform(p, all, { holds: [[9.6, null]], until: end + 20 });
    const r = p.result;
    expect(p.view.phase).toBe('done');
    expect(r?.score).toBeGreaterThanOrEqual(90);
    expect(run.words).toHaveLength(wordCount);
    expect(r?.lines.flatMap((l) => l.words).filter((w) => w.grade === 'perfect').length).toBe(
      r?.scores.reduce((n, s) => n + s.counts.perfect, 0),
    );
    expect(run.at).toBeLessThan(end + 3);
    expect(r?.scores[0]?.hold.grade).toBe('perfect');
    expect(r?.lines.map((l) => l.speaker)).toEqual(['HAMLET', 'HAMLET', 'HAMLET', 'HAMLET']);
  });

  it('scores the same however slowly the frames come', () => {
    const slow = new Performance(setup);
    perform(slow, all, { holds: [[9.6, null]], until: end + 20 }, 0.7);
    expect(slow.result?.scores).toHaveLength(PIECE_LINES);
    expect(slow.result?.score).toBeGreaterThanOrEqual(90);
  });

  it('goes armed, then speaking, and grades words as it goes', () => {
    const p = new Performance(setup);
    perform(p, all, { holds: [[9.6, null]], until: 9.9 });
    expect(p.view.phase).toBe('armed');
    expect(p.view.word).toBe(0);
    expect(p.view.waiting).toBe(true);
    p.reset();
    perform(p, all, { holds: [[9.6, null]], until: 12.5 });
    expect(p.view.phase).toBe('speaking');
    expect(p.view.graded).not.toBeNull();
    expect(p.view.gradedLine).toBe(0);
  });

  it('reports each line said to its end with its stretch of audio, and every live grade', () => {
    const p = new Performance(setup);
    perform(p, all, { holds: [[9.6, null]], until: end + 20 });
    expect(p.finished.map((f) => f.index)).toEqual([0, 1, 2, 3]);
    expect(p.finished[0]?.from).toBe(9.6);
    for (const [i, f] of p.finished.entries()) {
      expect(f.to).toBeCloseTo(f.endAt + Math.min(0.8, 60 / setup.bpm));
      if (i > 0) expect(f.from).toBe(p.finished[i - 1]?.to);
    }
    expect(p.graded).toHaveLength(wordCount);
    // Impact and soft words are judged too, each once and in order; only impact words are told
    // their emphasis.
    const judged = lines.flatMap((l, i) =>
      l.words.flatMap((w, k) => (w.impact || w.soft ? [`${i}.${k}`] : [])),
    );
    expect(p.judged.map((j) => `${j.line}.${j.word}`)).toEqual(judged);
    for (const j of p.judged) {
      if (!lines[j.line]!.words[j.word]!.impact) expect(j.impact).toBeNull();
    }
    expect(p.judged.some((j) => j.impact !== null)).toBe(true);
    for (const [i, l] of p.result!.lines.entries()) {
      expect(l.words.map((w) => w.grade)).toEqual(l.words.map((_, k) => p.gradeOf(i, k)));
    }
    const before = p.attempt;
    p.reset();
    expect(p.attempt).toBeGreaterThan(before);
    expect(p.finished).toHaveLength(0);
  });

  it('judges each word on its own voice when it comes after its card', () => {
    const chosen = (p: Performance) =>
      p.judged.filter((j) => lines[j.line]!.words[j.word]!.impact).map((j) => j.impact);
    const late = reading(lines, 10, 0.45);
    const p = new Performance(setup);
    perform(p, late, { holds: [[9.6, null]], until: end + 20 });
    expect(chosen(p).filter(Boolean).length).toBeGreaterThanOrEqual(chosen(p).length - 1);
    expect(p.judged.some((j) => j.voice?.soft?.thumped)).toBe(false);
    // Looked for in the card's time, most are missed.
    const q = new Performance(setup);
    perform(q, late, { holds: [[9.6, null]], until: end + 20, lagS: 0 });
    expect(chosen(q).filter(Boolean).length).toBeLessThan(chosen(p).filter(Boolean).length);
  });

  it('judges a word only when its lagged window has closed, and the last one before the end', () => {
    const p = new Performance(setup);
    const late = reading(lines, 10, 0.45);
    const when = new Map<string, number>();
    const shown = new Map<string, number>();
    let now = 9;
    const update = p.update.bind(p);
    p.update = (t) => {
      const v = update(t);
      now = t;
      if (v.word >= 0 && !shown.has(`${v.line}.${v.word}`)) shown.set(`${v.line}.${v.word}`, t);
      for (const j of p.judged)
        if (!when.has(`${j.line}.${j.word}`)) when.set(`${j.line}.${j.word}`, t);
      return v;
    };
    perform(p, late, { holds: [[9.6, null]], until: end + 20 });
    for (const [key, at] of when) {
      const [line, word] = key.split('.').map(Number) as [number, number];
      const next = shown.get(`${line}.${word + 1}`);
      if (next !== undefined) expect(at).toBeGreaterThanOrEqual(next + 0.45);
    }
    const last = p.judged.at(-1)!;
    expect(last.line).toBe(PIECE_LINES - 1);
    expect(now - when.get(`${last.line}.${last.word}`)!).toBeGreaterThanOrEqual(0.35);
  });

  it('judges what it has when a speech is stopped early', () => {
    const p = new Performance(setup);
    const first = reading(lines.slice(0, 1), 10, 0.45);
    const stop = 10 + (lines[0] as ChartLine).duration / 2;
    perform(p, first, { holds: [[9.6, stop]], until: stop + 30 });
    expect(p.view.phase).toBe('done');
    const graded = p.graded.filter((g) => {
      const w = lines[g.line]!.words[g.word]!;
      return w.impact || w.soft;
    });
    expect(p.judged).toHaveLength(graded.length);
  });

  it('counts syllables for the head while Speak is held, each as loud as it gets', () => {
    const p = new Performance(setup);
    p.press(10);
    p.onset({ t: 10.1, peakDb: FLOOR + FORCE_FROM_DB });
    expect(p.update(10.1)).toMatchObject({ speaking: true, syllables: 1, force: 0 });
    p.level({ t: 10.15, db: FLOOR + FORCE_FROM_DB + FORCE_RANGE_DB / 2 });
    p.level({ t: 10.16, db: FLOOR });
    expect(p.update(10.2).force).toBeCloseTo(0.5);
    p.onset({ t: 10.4, peakDb: FLOOR + FORCE_FROM_DB });
    expect(p.update(10.4)).toMatchObject({ syllables: 2, force: 0 });
    p.release(10.5);
    p.onset({ t: 10.6, peakDb: 0 });
    expect(p.update(10.6)).toMatchObject({ speaking: false, syllables: 2 });
  });

  it('keeps the voice level at 0 unless Speak is held', () => {
    const p = new Performance(setup);
    p.level({ t: 10, db: -25 });
    expect(p.update(10).level).toBe(0);
    p.press(10);
    p.level({ t: 10.01, db: -25 });
    expect(p.update(10.02).level).toBe(1);
    expect(p.update(11).level).toBe(0); // the mic went quiet
    p.level({ t: 11, db: -25 });
    p.release(11.01);
    expect(p.update(11.02).level).toBe(0);
  });

  it('maps loudness above the floor onto 0 to 1', () => {
    expect(voiceLevel(FLOOR, FLOOR)).toBe(0);
    expect(voiceLevel(FLOOR + VOICE_FROM_DB, FLOOR)).toBe(0);
    expect(voiceLevel(FLOOR + VOICE_FROM_DB + VOICE_RANGE_DB / 2, FLOOR)).toBeCloseTo(0.5);
    expect(voiceLevel(0, FLOOR)).toBe(1);
  });

  it('goes back to idle when nothing was said', () => {
    const p = new Performance(setup);
    perform(p, all, { holds: [[9.6, 11]], until: 14, mute: true });
    expect(p.view.phase).toBe('idle');
    expect(p.result).toBeNull();
  });

  it('gives up on a held Speak with only silence', () => {
    const p = new Performance(setup);
    perform(p, all, { holds: [[9.6, null]], until: 30, mute: true });
    expect(p.view.phase).toBe('idle');
    expect(p.result).toBeNull();
  });

  it('takes a later press as the start when the first one said nothing', () => {
    const p = new Performance(setup);
    perform(p, all, {
      holds: [
        [9.1, 9.3],
        [9.7, null],
      ],
      until: end + 20,
    });
    expect(p.result?.score).toBeGreaterThanOrEqual(90);
    expect(p.result?.scores[0]?.hold.grade).toBe('perfect');
  });

  it('does not mind a release after the last word', () => {
    const p = new Performance(setup);
    perform(p, all, { holds: [[9.6, end + 0.6]], until: end + 20 });
    expect(p.result?.scores.at(-1)?.hold.grade).toBe('perfect');
    expect(p.result?.score).toBeGreaterThanOrEqual(90);
  });

  it('lets the player release between lines and press again', () => {
    const p = new Performance(setup);
    const gapped = reading(lines, 10);
    const holds: [number, number | null][] = gapped.starts.map((s, i) => [
      s - 0.2,
      i === lines.length - 1 ? null : (gapped.ends[i] as number) + 0.3,
    ]);
    perform(p, gapped, { holds, until: end + 20 });
    expect(p.result?.scores).toHaveLength(PIECE_LINES);
    expect(p.result?.score).toBeGreaterThanOrEqual(85);
  });

  it('wraps up an abandoned speech, counting only what was said', () => {
    const p = new Performance(setup);
    const first = reading(lines.slice(0, 1), 10);
    const stop = (first.ends[0] as number) + 0.3;
    const run = perform(p, first, { holds: [[9.6, stop]], until: stop + 30 });
    expect(p.view.phase).toBe('done');
    expect(run.at - stop).toBeLessThan(8);
    const r = p.result;
    expect(r?.score).toBeGreaterThan(10);
    expect(r?.score).toBeLessThan(40);
    expect(r?.lines[0]?.words.every((w) => w.grade !== null)).toBe(true);
    expect(r?.lines[3]?.words.every((w) => w.grade === null)).toBe(true);
  });

  it('gives no credit for words read after Speak was let go', () => {
    const p = new Performance(setup);
    const line = lines[0] as ChartLine;
    const mid = 10 + line.duration / 2;
    perform(p, reading(lines.slice(0, 1), 10), { holds: [[9.6, mid]], until: end + 30 });
    const words = p.result?.lines[0]?.words ?? [];
    const late = words.filter((_w, i) => 10 + (line.words[i]?.start ?? 0) > mid + 0.2);
    expect(late.length).toBeGreaterThan(2);
    expect(late.every((w) => w.grade === 'miss' || w.grade === null)).toBe(true);
    expect(late[0]?.grade).toBe('miss');
  });

  it('reset throws the speech away and ignores what arrives after', () => {
    const p = new Performance(setup);
    perform(p, all, { holds: [[9.6, null]], until: 12 });
    p.reset();
    p.onset({ t: 12.1, peakDb: -25 });
    p.release(12.2);
    expect(p.update(13)).toMatchObject({ phase: 'idle', word: -1, level: 0, graded: null });
    expect(p.result).toBeNull();
  });

  it('does not restart once done until reset', () => {
    const p = new Performance(setup);
    perform(p, all, { holds: [[9.6, null]], until: end + 20 });
    p.press(end + 30);
    expect(p.view.phase).toBe('done');
    p.reset();
    p.press(end + 31);
    expect(p.view.phase).toBe('armed');
  });
});
