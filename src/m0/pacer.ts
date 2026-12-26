// M0 patient pacer: decides, for ONE line, when each word is shown. Pure and deterministic: the state
// is a function of (line, params, the events fed in, `now`) only. Every update() re-simulates the
// whole line from the stored events, so the answer never depends on how often update() is called, and
// an event that arrives late (mic latency) simply changes the past the next time you ask.
//
// Time: every time in this file is visual (AudioContext) time. A mic event at mic time m happened at
// visual time m - micOffsetMs/1000. Only events while the Speak button is held count.
//
// Rules
// - Start: word 0 is shown and waiting from the start. The first counted onset is the first syllable
//   of word 0: wordShownAt[0] = that onset, chart time 0 = that moment, then chart time runs in real
//   time. (The orchestrator's brief says the anchor syllable falls on the hit; for word 0 that differs
//   only when its first syllable is unstressed and the word is longer than one syllable, and scoring
//   is then consistent: expected = shown + (syllable.t - word.start).)
// - Hit for word i: the first unused onset at or after wordShownAt[i] - anticipationMs. Onsets are
//   consumed in order, one per word.
// - Hang: word i+1 is due at chart time words[i+1].start (the line's end for the last word). If word i
//   has no hit by then, we first try the CONTINUATION rule, otherwise chart time freezes there and word
//   i stays shown.
// - Continuation: at that boundary, if the player is voiced AND some onset (used or not) happened
//   within continueWithinBeats before it, word i counts as continued. Nothing is consumed. A hum with
//   no fresh onset stops counting after continueWithinBeats.
// - Re-anchoring: a hit that arrives while frozen restarts the clock locally: chart time is set to
//   word i's anchor syllable (first stressed, else first) at the hit, so the rest of word i plays out
//   from the hit and word i+1 is shown (anchor -> end of word i) later. A hit before the boundary
//   changes nothing (the grid is kept). Lateness is NOT forgiven by moving the grid for later words:
//   each late word only shifts the rest by what it costs.
// - Prompter: if word i has hung maxWaitBeats beats (Infinity = never), it is marked prompted and we
//   move on exactly as if it had been hit at that moment (same re-anchoring). A later onset is not
//   given to it.
// - End: after the last word is hit/prompted, its remainder plays out; that moment is endAt.
import { stressPulsePhase } from './chart.ts';
import { anchorSyllable } from './score.ts';
import type { ChartLine, PacedTiming } from './types.ts';

export interface PacerParams {
  bpm: number;
  micOffsetMs: number;
  /** Beats a word may hang before the prompter gives it. Infinity = never prompt. */
  maxWaitBeats: number;
  /** An onset this long before a word is shown still counts for it. Default 150. */
  anticipationMs: number;
  /** Continuation window in beats. Default 1. */
  continueWithinBeats: number;
  /**
   * The voice a continuation needs may be this long before the boundary (s): the closure of a "t"
   * or "k" falls silent right on it. Default 0: voiced at the boundary itself.
   */
  boundaryVoiceS?: number;
  /** Visual time before which events are ignored (when the line was armed). Default -Infinity. */
  armedAt?: number;
  /** Open mic: events count whether or not Speak is held. */
  openMic?: boolean;
  /**
   * Reference timing: the pulse follows these line times (stressed syllables) instead of the
   * metronome beat grid.
   */
  pulseTimes?: number[];
}

export const DEFAULT_PACER: Omit<PacerParams, 'bpm' | 'micOffsetMs'> = {
  maxWaitBeats: 2,
  anticipationMs: 150,
  continueWithinBeats: 1,
};

/** A card that waited past its time for its word. */
export interface Hang {
  word: number;
  /** How long it waited (s). */
  s: number;
  /** The prompter gave the word. */
  given: boolean;
}

export interface PacerView {
  /** The word being shown (0 before the start). */
  word: number;
  /** True before the first hit and while the current word hangs. */
  waiting: boolean;
  started: boolean;
  /** The last word's window is over (now >= endAt). */
  done: boolean;
  /** Visual time the current word was shown (the first hit for word 0); null before the start. */
  shownAt: number | null;
  /** Seconds the current word has hung (0 when not hanging). */
  waitedS: number;
  /** Chart time (s) now, frozen while hanging; null before the start. */
  chartT: number | null;
  /** 0..1 within the current beat (beat grid of the chart), null before the start. */
  beatPhase: number | null;
  /** Visual time the line ends, once known (can be in the future). */
  endAt: number | null;
  /** The most recent prompter event. */
  lastPrompt: { at: number; word: number } | null;
}

interface Sim {
  shownAt: (number | null)[];
  prompted: boolean[];
  promptAt: (number | null)[];
  endAt: number | null;
  started: boolean;
  /** Word being shown. */
  cur: number;
  /** Has the current word got its hit (onset or continuation) yet? */
  curHit: boolean;
  frozenSince: number | null;
  /** The waits that are over. */
  hangs: Hang[];
  chartT: number | null;
  done: boolean;
}

interface Interval {
  from: number;
  to: number;
}

function beatPhaseOffset(line: ChartLine, beat: number): number {
  for (const w of line.words)
    for (const s of w.syllables)
      if (s.stressed) {
        const r = ((s.t % beat) + beat) % beat;
        return r > beat - 1e-6 || r < 1e-6 ? 0 : r;
      }
  return 0;
}

export class Pacer {
  private readonly line: ChartLine;
  private readonly p: PacerParams;
  private readonly beat: number;
  private readonly off: number;
  private readonly phaseS: number;
  private readonly onsets: number[] = [];
  private readonly held: Interval[] = [];
  private readonly voicedIv: Interval[] = [];
  private voicedOpen: number | null = null;
  private sim: Sim;

  constructor(line: ChartLine, params: PacerParams) {
    this.line = line;
    this.p = params;
    this.beat = 60 / params.bpm;
    this.off = params.micOffsetMs / 1000;
    this.phaseS = beatPhaseOffset(line, this.beat);
    this.sim = this.simulate(-Infinity);
  }

  /** Detector onset at mic time `tMic`. */
  onset(tMic: number): void {
    const v = tMic - this.off;
    let i = this.onsets.length;
    while (i > 0 && (this.onsets[i - 1] as number) > v) i--;
    this.onsets.splice(i, 0, v);
  }

  /** One level frame at mic time `tMic`. */
  voiced(tMic: number, isVoiced: boolean): void {
    const t = tMic - this.off;
    if (isVoiced) {
      if (this.voicedOpen === null) this.voicedOpen = t;
    } else if (this.voicedOpen !== null) {
      this.voicedIv.push({ from: this.voicedOpen, to: Math.max(t, this.voicedOpen) });
      this.voicedOpen = null;
    }
  }

  /** Speak button at visual time `t`. */
  hold(down: boolean, t: number): void {
    const last = this.held[this.held.length - 1];
    if (down) {
      if (!last || last.to !== Infinity) this.held.push({ from: t, to: Infinity });
    } else if (last && last.to === Infinity) {
      last.to = Math.max(t, last.from);
    }
  }

  private heldAt(t: number): boolean {
    if (this.p.openMic) return true;
    return this.held.some((h) => t >= h.from && t <= h.to);
  }

  /** Voiced at `t`, or within `slack` before it, with Speak held at `t`. */
  private voicedAt(t: number, slack = 0): boolean {
    if (!this.heldAt(t)) return false;
    if (this.voicedOpen !== null && t >= this.voicedOpen) return true;
    return this.voicedIv.some((v) => t >= v.from && t - slack <= v.to);
  }

  update(now: number): PacerView {
    this.sim = this.simulate(now);
    return this.view(now);
  }

  /** Timing as of the last update(). */
  timing(): PacedTiming {
    const s = this.sim;
    return {
      wordShownAt: [...s.shownAt],
      prompted: [...s.prompted],
      endAt: s.done ? s.endAt : null,
    };
  }

  /** Every wait as of the last update(), the one still going at `now` included. */
  hangs(now: number): Hang[] {
    const { hangs, frozenSince, cur, done } = this.sim;
    if (done || frozenSince === null) return hangs;
    return [...hangs, { word: cur, s: now - frozenSince, given: false }];
  }

  /**
   * Timing for a run that was stopped at `now`: like timing(), but a current word that was never hit
   * (still waiting, or just shown) is dropped, so it is not scored.
   */
  timingAtStop(now: number): PacedTiming {
    this.sim = this.simulate(now);
    const s = this.sim;
    const t = this.timing();
    if (!s.done) {
      for (let i = s.cur; i < t.wordShownAt.length; i++) {
        if (i === s.cur && s.curHit) continue;
        t.wordShownAt[i] = null;
      }
    }
    return t;
  }

  private view(now: number): PacerView {
    const s = this.sim;
    const waiting = !s.started || s.frozenSince !== null;
    let lastPrompt: PacerView['lastPrompt'] = null;
    s.promptAt.forEach((at, word) => {
      if (at !== null && (lastPrompt === null || at > lastPrompt.at)) lastPrompt = { at, word };
    });
    return {
      word: s.cur,
      waiting: waiting && !s.done,
      started: s.started,
      done: s.done,
      shownAt: s.shownAt[s.cur] ?? null,
      waitedS: s.frozenSince !== null ? Math.max(0, now - s.frozenSince) : 0,
      chartT: s.chartT,
      beatPhase:
        s.chartT === null
          ? null
          : this.p.pulseTimes
            ? (stressPulsePhase(this.p.pulseTimes, s.chartT) ?? 1)
            : ((((s.chartT - this.phaseS) / this.beat) % 1) + 1) % 1,
      endAt: s.endAt,
      lastPrompt,
    };
  }

  private simulate(now: number): Sim {
    const { line, beat } = this;
    const words = line.words;
    const n = words.length;
    const antic = this.p.anticipationMs / 1000;
    const contS = this.p.continueWithinBeats * beat;
    const waitS = this.p.maxWaitBeats * beat;
    const armedAt = this.p.armedAt ?? -Infinity;

    const shownAt: (number | null)[] = new Array<number | null>(n).fill(null);
    const prompted: boolean[] = new Array<boolean>(n).fill(false);
    const promptAt: (number | null)[] = new Array<number | null>(n).fill(null);
    const out: Sim = {
      shownAt,
      prompted,
      promptAt,
      endAt: null,
      started: false,
      cur: 0,
      curHit: false,
      frozenSince: null,
      hangs: [],
      chartT: null,
      done: false,
    };
    if (n === 0) return out;

    // Counted onsets: held, after arming, already happened.
    const ons = this.onsets.filter((v) => v >= armedAt && v <= now && this.heldAt(v));
    const h0 = ons[0];
    if (h0 === undefined) return out;
    out.started = true;
    shownAt[0] = h0;
    out.curHit = true;

    const startOf = (i: number) => (words[i] as { start: number }).start;
    const anchorChart = (i: number) => {
      const w = words[i] as (typeof words)[number];
      return anchorSyllable(w).t;
    };
    let v0 = h0;
    let c0 = startOf(0);
    let p = 1; // next onset index that may be consumed
    let i = 0;
    for (;;) {
      const w = words[i] as (typeof words)[number];
      const nextStart = i + 1 < n ? startOf(i + 1) : w.end;
      const tb = v0 + (nextStart - c0);
      // The hit for word i: first unused onset at/after shownAt - anticipation.
      let hitIdx = -1;
      if (i === 0) hitIdx = 0;
      else {
        const from = (shownAt[i] as number) - antic;
        for (let j = p; j < ons.length; j++)
          if ((ons[j] as number) >= from) {
            hitIdx = j;
            break;
          }
      }
      const hitT = hitIdx >= 0 ? (ons[hitIdx] as number) : undefined;
      out.cur = i;
      out.curHit = hitT !== undefined;
      if (tb > now) {
        out.chartT = c0 + (now - v0);
        return out;
      }
      let next: number; // when word i+1 is shown (or the line ends)
      if (hitT !== undefined && hitT <= tb) {
        p = hitIdx + 1;
        next = tb;
      } else if (
        this.voicedAt(tb, this.p.boundaryVoiceS) &&
        ons.some((o) => o <= tb && tb - o <= contS + 1e-9) // any recent onset, used or not
      ) {
        out.curHit = true;
        next = tb;
      } else {
        const deadline = tb + waitS;
        if (hitT !== undefined && hitT <= deadline) {
          out.hangs.push({ word: i, s: hitT - tb, given: false });
          p = hitIdx + 1;
          v0 = hitT;
          c0 = anchorChart(i);
          next = v0 + (nextStart - c0);
        } else if (deadline <= now) {
          out.hangs.push({ word: i, s: waitS, given: true });
          prompted[i] = true;
          promptAt[i] = deadline;
          out.curHit = false;
          v0 = deadline;
          c0 = anchorChart(i);
          next = v0 + (nextStart - c0);
        } else {
          out.frozenSince = tb;
          out.chartT = nextStart;
          return out;
        }
      }
      if (i === n - 1) {
        out.endAt = next;
        out.done = now >= next;
        out.chartT = out.done ? nextStart : c0 + (now - v0);
        return out;
      }
      if (next > now) {
        out.chartT = c0 + (now - v0);
        return out;
      }
      i += 1;
      shownAt[i] = next;
    }
  }
}
