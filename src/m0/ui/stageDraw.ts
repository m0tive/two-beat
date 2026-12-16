// Canvas drawing for the rehearsal stage and the results timeline. Pure draw functions: they take
// a snapshot and a 2D context already scaled to CSS pixels; no React, no state.
import { stressPulsePhase } from '../chart.ts';
import type { PacerView } from '../pacer.ts';
import type { ChartLine, Grade } from '../types.ts';
import { GRADE_COLOR, GRADE_FILL, withAlpha } from './gradeColors.ts';
import {
  beatInfo,
  currentWordIndex,
  dbToFrac,
  phraseRange,
  splitWord,
  timeToX,
  wrapWords,
  type TimelineModel,
} from './stageLayout.ts';
import type { PromptMode } from './settings.ts';
import { FONT_BODY, FONT_MARKER, handRing, PAL, tornRect } from './palette.ts';

const METER_W = 30;
/** Width reserved on the right for the paper meter strip. */
const METER_COL = 46;
const CARD_X = 10;
const CARD_Y = 8;

export interface PatientDraw {
  view: PacerView;
  /** Visual time the line is armed; before it a breath is shown (the pause between lines). */
  startsAt: number;
}

export interface ManicDraw {
  /** Line time 0 of the active line. */
  t0: number;
  /** Time of the first count-in beat (RunTiming.countInStart). */
  countInStart: number;
  /** Count in (4-3-2-1) before the line, else a breath (lines that follow each other). */
  countIn: boolean;
}

export interface StageSnapshot {
  /** AudioContext time now. */
  now: number;
  line: ChartLine | null;
  /** Exactly one of these is set while a run is active, both null when idle. */
  manic: ManicDraw | null;
  patient: PatientDraw | null;
  /** Two lines of instruction shown when idle. */
  hint: [string, string];
  bpm: number;
  /** Reference timing: line times the pulse flares on (stressed syllables); null = beat grid. */
  pulseTimes?: number[] | null;
  mode: PromptMode;
  ghost: boolean;
  levelDb: number;
  floorDb: number;
  voicedDb: number;
  holding: boolean;
  /** Draw the green "Speak is held" frame (hold-to-speak mode only). */
  showHold: boolean;
  /** Live word-grade tint along the card's side edges (level 0..1 already faded); null/0 = none. */
  pulse?: { grade: Grade; level: number } | null;
}

const PULSE_W = 26;

/** Quiet grade-coloured wash down both side edges of the card, clipped to the torn paper shape. */
function drawEdgePulse(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: StageSnapshot['pulse'],
) {
  if (!p || p.level <= 0.003) return;
  g.save();
  tornRect(g, 0, 0, w, h, 2.5, 3);
  g.clip();
  const c = GRADE_COLOR[p.grade];
  for (const left of [true, false]) {
    const x0 = left ? 0 : w;
    const x1 = left ? PULSE_W : w - PULSE_W;
    const grad = g.createLinearGradient(x0, 0, x1, 0);
    grad.addColorStop(0, withAlpha(c, p.level));
    grad.addColorStop(1, withAlpha(c, 0));
    g.fillStyle = grad;
    g.fillRect(left ? 0 : w - PULSE_W, 0, PULSE_W, h);
  }
  g.restore();
}

interface Cursor {
  idx: number;
  /** Line (chart) time. Infinity = every syllable counts as reached. */
  lineT: number;
  /** Seconds since the word was shown. */
  age: number;
  waiting: boolean;
  waitedS: number;
  /** Seconds since the prompter gave a word, and whether it was this word. */
  promptAge: number | null;
  promptedThis: boolean;
}

/** Kalam for body text (bold = weight 700). Permanent Marker has one weight, so it is never bolded. */
function fontFor(px: number, bold: boolean): string {
  return `${bold ? 'bold ' : ''}${Math.round(px)}px ${FONT_BODY}`;
}
function markerFor(px: number): string {
  return `${Math.round(px)}px ${FONT_MARKER}`;
}

export function drawStage(g: CanvasRenderingContext2D, w: number, h: number, s: StageSnapshot) {
  g.clearRect(0, 0, w, h);
  const cw = Math.max(40, w - CARD_X - METER_COL);
  const ch = Math.max(40, h - CARD_Y * 2);
  // The stage is a sheet of paper sitting a degree off straight.
  g.save();
  g.translate(CARD_X + cw / 2, CARD_Y + ch / 2);
  g.rotate(-0.012);
  g.translate(-cw / 2, -ch / 2);
  g.fillStyle = 'rgba(30,27,24,0.16)';
  tornRect(g, 0, 7, cw, ch, 2.5, 3);
  g.fill();
  g.fillStyle = PAL.paper;
  tornRect(g, 0, 0, cw, ch, 2.5, 3);
  g.fill();
  drawEdgePulse(g, cw, ch, s.pulse);
  drawStageBody(g, cw, ch, s);
  g.restore();
  drawMeter(g, w, h, s);
}

function drawStageBody(g: CanvasRenderingContext2D, w: number, h: number, s: StageSnapshot) {
  const contentW = w - 20;
  const cx = w / 2;

  const { manic, patient } = s;
  const running = (manic !== null || patient !== null) && s.line !== null;
  const lineT = manic ? s.now - manic.t0 : 0;
  const beat = manic ? beatInfo(s.now, manic.countInStart, s.bpm) : null;
  if (patient) {
    const v = patient.view;
    const live = v.started && !v.waiting && v.beatPhase !== null;
    drawPulse(g, cx, 48, live ? (v.beatPhase as number) : 0, live, true);
  } else if (manic && s.pulseTimes && lineT >= 0) {
    const ph = stressPulsePhase(s.pulseTimes, lineT);
    drawPulse(g, cx, 48, ph ?? 1, ph !== null, running);
  } else {
    drawPulse(g, cx, 48, beat?.phase ?? 0, beat !== null && beat.beat >= 0, running);
  }

  if (s.holding && s.showHold) {
    g.strokeStyle = PAL.green;
    g.lineWidth = 5;
    tornRect(g, 3, 3, w - 6, h - 6, 2, 9);
    g.stroke();
  }

  const line = s.line;
  if (!line) return;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (!running) {
    g.fillStyle = PAL.muted;
    g.font = fontFor(19, false);
    g.fillText(s.hint[0], cx, h * 0.22);
    g.fillText(s.hint[1], cx, h * 0.22 + 26);
    drawWrapped(g, line, cx, h * 0.55, contentW - 16, 26, -1, true);
    return;
  }

  const words = line.words;
  const big = s.mode === 'word';
  let cur: Cursor | null = null;

  if (patient) {
    const v = patient.view;
    if (s.now < patient.startsAt) {
      drawBreath(g, cx, h, contentW, s.now, patient.startsAt, line, s.bpm);
      return;
    }
    const promptAge = v.lastPrompt ? s.now - v.lastPrompt.at : null;
    const promptedThis = v.lastPrompt !== null && v.lastPrompt.word === v.word;
    if (!v.started) {
      cur = {
        idx: 0,
        lineT: Infinity,
        age: 1,
        waiting: true,
        waitedS: 0,
        promptAge: null,
        promptedThis: false,
      };
    } else if (v.done) {
      g.fillStyle = PAL.muted;
      g.font = markerFor(28);
      g.fillText('Listening…', cx, h * 0.5);
      return;
    } else {
      cur = {
        idx: v.word,
        lineT: v.chartT ?? 0,
        age: v.shownAt === null ? 1 : s.now - v.shownAt,
        waiting: v.waiting,
        waitedS: v.waitedS,
        promptAge,
        promptedThis,
      };
    }
  } else if (manic) {
    // The count-in stops at line time 0: a pickup word ("To" in "to BE") lands on the "and" of the
    // last count, so it must replace the number rather than hide under it.
    if (beat && manic.countIn && beat.countNumber !== null && lineT < 0) {
      const pop = 1 + 0.3 * (1 - beat.phase);
      g.save();
      g.translate(cx, big ? h * 0.42 : h * 0.26);
      g.scale(pop, pop);
      g.fillStyle = PAL.red;
      g.font = markerFor(Math.min(h * 0.4, 180));
      g.fillText(String(beat.countNumber), 0, 0);
      g.restore();
      g.fillStyle = PAL.dim;
      g.font = fontFor(19, false);
      g.fillText('Get ready…', cx, big ? h * 0.7 : h * 0.1 + 40);
      if (big) {
        const first = words[0];
        if (first && s.ghost) {
          g.fillStyle = PAL.faint;
          g.font = markerFor(32);
          g.fillText(first.text, cx, h * 0.8);
        }
      } else {
        drawWrapped(g, line, cx, h * 0.62, contentW - 16, 24, 0, false, s.mode);
      }
      return;
    }
    if (lineT < 0) {
      drawBreath(g, cx, h, contentW, s.now, manic.t0, line, s.bpm);
      return;
    }
    const idx = currentWordIndex(line, lineT);
    if (idx === null) {
      if (lineT >= line.duration) {
        g.fillStyle = PAL.muted;
        g.font = markerFor(28);
        g.fillText('Listening…', cx, h * 0.5);
      }
      return;
    }
    const word = words[idx];
    cur = {
      idx,
      lineT,
      age: lineT - (word?.start ?? 0),
      waiting: false,
      waitedS: 0,
      promptAge: null,
      promptedThis: false,
    };
  }
  if (!cur) return;

  if (big) {
    const word = words[cur.idx];
    if (!word) return;
    const pop = 1 + 0.22 * Math.max(0, 1 - cur.age / 0.12);
    const flash = cur.promptAge !== null && cur.promptAge < 0.8 ? 1 - cur.promptAge / 0.8 : 0;
    const shake = cur.promptedThis ? Math.sin(s.now * 70) * 8 * flash : 0;
    const breathe = cur.waiting ? 0.5 + 0.5 * Math.sin(s.now * 2 * Math.PI * 1.2) : 0;
    drawBigWord(
      g,
      word.text,
      word.syllables,
      cur.lineT,
      cx + shake,
      h * 0.45,
      contentW - 16,
      h * 0.26,
      pop * (1 + 0.035 * breathe),
      {
        tint: cur.promptedThis && flash > 0 ? PAL.red : undefined,
        glow: cur.waiting ? 0.55 + 0.45 * breathe : 0,
      },
    );
    const next = words[cur.idx + 1];
    if (s.ghost && next) {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = PAL.faint;
      g.font = markerFor(30);
      g.fillText(next.text, cx, h * 0.45 + h * 0.25);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (patient && !patient.view.started) {
      g.fillStyle = PAL.muted;
      g.font = fontFor(21, true);
      g.fillText('Say it to start', cx, h * 0.72);
    } else if (cur.waiting && cur.waitedS > 0.4) {
      g.fillStyle = PAL.muted;
      g.font = fontFor(20, true);
      g.fillText('Say it…', cx, h * 0.72);
    }
    if (cur.promptAge !== null && cur.promptAge < 1) {
      g.globalAlpha = 0.25 + 0.75 * (1 - cur.promptAge);
      g.fillStyle = PAL.red;
      g.font = fontFor(21, true);
      g.fillText('prompted', cx, h * 0.8);
      g.globalAlpha = 1;
    }
  } else if (s.mode === 'phrase') {
    const [from, to] = phraseRange(line, cur.idx);
    drawWrapped(g, line, cx, h * 0.48, contentW - 16, 40, cur.idx, false, 'phrase', from, to);
    drawPatientNote(g, cx, h, patient, cur);
  } else {
    drawWrapped(g, line, cx, h * 0.5, contentW - 16, 30, cur.idx, false, 'line');
    drawPatientNote(g, cx, h, patient, cur);
  }
}

function drawPatientNote(
  g: CanvasRenderingContext2D,
  cx: number,
  h: number,
  patient: PatientDraw | null,
  cur: Cursor,
) {
  if (!patient) return;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = cur.promptAge !== null && cur.promptAge < 1 ? PAL.red : PAL.muted;
  g.font = fontFor(21, true);
  const note = !patient.view.started
    ? 'Say it to start'
    : cur.promptAge !== null && cur.promptAge < 1
      ? 'prompted'
      : cur.waiting && cur.waitedS > 0.4
        ? 'Say it…'
        : '';
  if (note) g.fillText(note, cx, h * 0.82);
}

/** The pause between lines: a slow ring and the next line, dimmed. */
function drawBreath(
  g: CanvasRenderingContext2D,
  cx: number,
  h: number,
  contentW: number,
  now: number,
  until: number,
  line: ChartLine,
  bpm: number,
) {
  const total = Math.max(0.2, (60 / bpm) * 2);
  const f = Math.min(1, Math.max(0, 1 - (until - now) / total));
  g.save();
  g.strokeStyle = PAL.muted;
  g.globalAlpha = 0.7;
  g.lineWidth = 3;
  g.lineCap = 'round';
  handRing(g, cx, h * 0.24, 14 + 22 * f, 5);
  g.stroke();
  g.restore();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = PAL.dim;
  g.font = fontFor(21, false);
  g.fillText('Breathe…', cx, h * 0.36);
  drawWrapped(g, line, cx, h * 0.6, contentW - 16, 26, -1, true);
}

/** The beat: a hand-drawn ring with a red dot that flares on each beat. */
function drawPulse(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  phase: number,
  active: boolean,
  running: boolean,
) {
  g.save();
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.strokeStyle = running ? PAL.ink : PAL.faint;
  handRing(g, cx, cy, 17, 2);
  g.stroke();
  const a = active ? 1 - phase : 0;
  if (running) {
    g.fillStyle = PAL.redMark;
    g.globalAlpha = 0.3 + 0.7 * a * a;
    g.beginPath();
    g.arc(cx, cy, 6 + 4 * a * a, 0, Math.PI * 2);
    g.fill();
  }
  if (active) {
    g.globalAlpha = 0.7 * a;
    g.strokeStyle = PAL.redMark;
    handRing(g, cx, cy, 17 + 22 * phase, 4);
    g.stroke();
  }
  g.restore();
}

/** The projection meter: a paper strip with a felt-tip fill and a dashed "voice" line. */
function drawMeter(g: CanvasRenderingContext2D, w: number, h: number, s: StageSnapshot) {
  const sw = METER_W;
  const x = w - sw - 8;
  const top = 12;
  const bottom = h - 12;
  const H = bottom - top;
  g.save();
  g.translate(x + sw / 2, top + H / 2);
  g.rotate(0.026);
  g.translate(-sw / 2, -H / 2);
  g.fillStyle = 'rgba(30,27,24,0.16)';
  tornRect(g, 0, 5, sw, H, 1.5, 7);
  g.fill();
  g.fillStyle = PAL.paper;
  tornRect(g, 0, 0, sw, H, 1.5, 7);
  g.fill();
  const pad = 6;
  const inner = H - pad * 2;
  const f = dbToFrac(s.levelDb);
  g.fillStyle = s.levelDb >= s.voicedDb ? PAL.redMark : '#8c7f6c';
  if (f > 0) {
    const fh = Math.max(2, f * inner);
    g.beginPath();
    g.roundRect(pad, H - pad - fh, sw - pad * 2, fh, [7, 3, 2, 3]);
    g.fill();
  }
  // floor: a faint dotted tick; voice: the dashed line the voice has to cross
  const yOf = (db: number) => H - pad - dbToFrac(db) * inner;
  g.strokeStyle = PAL.faint;
  g.lineWidth = 2;
  g.setLineDash([2, 4]);
  g.beginPath();
  g.moveTo(1, yOf(s.floorDb));
  g.lineTo(sw - 1, yOf(s.floorDb));
  g.stroke();
  g.strokeStyle = PAL.ink;
  g.lineWidth = 3;
  g.setLineDash([6, 4]);
  g.beginPath();
  g.moveTo(-3, yOf(s.voicedDb));
  g.lineTo(sw + 3, yOf(s.voicedDb));
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

/** One big word, syllable by syllable: stressed parts large and bold, unstressed smaller. */
function drawBigWord(
  g: CanvasRenderingContext2D,
  text: string,
  syllables: Parameters<typeof splitWord>[1],
  lineT: number,
  cx: number,
  cy: number,
  maxW: number,
  baseSize: number,
  pop: number,
  /** glow: highlighter opacity while waiting for the word (0 = off). */
  opts: { tint?: string; glow?: number } = {},
) {
  const parts = splitWord(text, syllables);
  const hasStress = parts.some((p) => p.stressed);
  const size = (stressed: boolean) => (stressed || !hasStress ? 1 : 0.62);
  const measure = (px: number) =>
    parts.map((p) => {
      g.font = markerFor(px * size(p.stressed));
      return g.measureText(p.text).width;
    });
  let px = Math.min(baseSize, 130);
  let widths = measure(px);
  const total = widths.reduce((a, b) => a + b, 0);
  if (total > maxW) {
    px *= maxW / total;
    widths = measure(px);
  }
  const totalW = widths.reduce((a, b) => a + b, 0);
  g.save();
  g.translate(cx, cy);
  g.scale(pop, pop);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const baseline = px * 0.35;
  // Highlighter swipe behind the stressed part(s), drawn first so it never covers a neighbour.
  let x = -totalW / 2;
  parts.forEach((p, i) => {
    const wi = widths[i] as number;
    if (p.stressed) {
      const reached = lineT >= p.t - 0.02;
      g.fillStyle = PAL.highlighter;
      g.globalAlpha = opts.glow ? opts.glow : reached ? 1 : 0.5;
      g.beginPath();
      g.roundRect(x - px * 0.06, baseline - px * 0.46, wi + px * 0.12, px * 0.62, [
        px * 0.04,
        px * 0.14,
        px * 0.06,
        px * 0.12,
      ]);
      g.fill();
      g.globalAlpha = 1;
    }
    x += wi;
  });
  x = -totalW / 2;
  parts.forEach((p, i) => {
    const reached = lineT >= p.t - 0.02;
    g.font = markerFor(px * size(p.stressed));
    g.fillStyle = opts.tint ?? (reached ? (p.stressed ? PAL.ink : PAL.muted) : PAL.faint);
    g.fillText(p.text, x, baseline);
    x += widths[i] as number;
  });
  g.restore();
}

/** Wrapped text for phrase/line mode and the idle preview. */
function drawWrapped(
  g: CanvasRenderingContext2D,
  line: ChartLine,
  cx: number,
  cy: number,
  maxW: number,
  px: number,
  curIdx: number,
  dimAll: boolean,
  mode: PromptMode = 'line',
  from = 0,
  to = line.words.length,
) {
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  // Measure at the bold size so highlighting never reflows.
  g.font = fontFor(px, true);
  const widths = line.words.map((w) => g.measureText(w.text).width);
  const spaceW = g.measureText(' ').width;
  const rows = wrapWords(widths, spaceW, maxW, from, to);
  const lh = px * 1.35;
  let y = cy - ((rows.length - 1) * lh) / 2;
  for (const row of rows) {
    const rowW = row.reduce((a, i) => a + (widths[i] as number), 0) + spaceW * (row.length - 1);
    let x = cx - rowW / 2;
    for (const i of row) {
      const isCur = i === curIdx;
      const past = curIdx >= 0 && i < curIdx;
      g.font = fontFor(px, isCur);
      if (isCur && !dimAll) {
        g.fillStyle = PAL.highlighter;
        g.beginPath();
        g.roundRect(x - 4, y - px * 0.5, (widths[i] as number) + 8, px * 0.95, [3, 9, 4, 8]);
        g.fill();
      }
      g.fillStyle = dimAll
        ? PAL.dim
        : isCur
          ? PAL.ink
          : past
            ? PAL.ink
            : mode === 'phrase'
              ? PAL.muted
              : PAL.dim;
      g.fillText((line.words[i] as { text: string }).text, x, y);
      x += (widths[i] as number) + spaceW;
    }
    y += lh;
  }
}

// ---- Results timeline ----------------------------------------------------------------------------

export function drawTimeline(g: CanvasRenderingContext2D, w: number, h: number, m: TimelineModel) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = PAL.paper;
  tornRect(g, 1, 1, w - 2, h - 2, 2, 11);
  g.fill();
  const X = (t: number) => timeToX(t, m.tMin, m.tMax, w);
  const top = 16;
  const axisY = h - 18;
  const mid = top + (axisY - top) / 2;

  // word windows, coloured by grade
  for (const wd of m.words) {
    g.fillStyle = wd.grade ? GRADE_FILL[wd.grade] : 'rgba(30,27,24,0.12)';
    g.fillRect(X(wd.t0) + 1, 2, Math.max(1, X(wd.t1) - X(wd.t0) - 2), 8);
  }
  // voiced shading
  g.fillStyle = 'rgba(46,125,58,0.2)';
  for (const v of m.voiced) g.fillRect(X(v.t0), top, Math.max(1.5, X(v.t1) - X(v.t0)), axisY - top);
  // hold span
  if (m.hold) {
    g.fillStyle = PAL.highlighter;
    g.strokeStyle = PAL.ink;
    g.lineWidth = 1;
    const hx = X(m.hold.t0);
    const hw = Math.max(2, X(m.hold.t1) - X(m.hold.t0));
    g.fillRect(hx, axisY - 8, hw, 7);
    g.strokeRect(hx + 0.5, axisY - 7.5, hw - 1, 6);
  }
  // t = 0 and axis
  g.strokeStyle = 'rgba(30,27,24,0.35)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, mid + 0.5);
  g.lineTo(w, mid + 0.5);
  g.moveTo(X(0) + 0.5, top);
  g.lineTo(X(0) + 0.5, axisY);
  g.stroke();
  // expected syllables above the midline, stressed taller
  g.strokeStyle = PAL.ink;
  g.lineCap = 'round';
  for (const t of m.ticks) {
    g.lineWidth = t.stressed ? 3 : 2;
    const len = t.stressed ? (mid - top) * 0.95 : (mid - top) * 0.5;
    g.beginPath();
    g.moveTo(X(t.t), mid);
    g.lineTo(X(t.t), mid - len);
    g.stroke();
  }
  // detected onsets below it: longer and heavier = louder, relative to this take
  g.strokeStyle = PAL.redMark;
  for (const o of m.onsets) {
    g.lineWidth = 2 + 1.5 * o.level;
    g.beginPath();
    g.moveTo(X(o.t), mid);
    g.lineTo(X(o.t), mid + (axisY - mid) * (0.25 + 0.7 * o.level));
    g.stroke();
  }
  // seconds labels
  g.fillStyle = PAL.muted;
  g.font = `12px ${FONT_BODY}`;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';
  for (let s = 0; s <= m.tMax; s++) g.fillText(`${s}s`, X(s), h - 3);
}
