// Canvas drawing for the rehearsal stage and the results timeline. Pure draw functions: they take
// a snapshot and a 2D context already scaled to CSS pixels; no React, no state.
import type { PacerView } from '../pacer.ts';
import type { ChartLine } from '../types.ts';
import { GRADE_FILL } from './gradeColors.ts';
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

export const COLORS = {
  bg: '#1a0b0d',
  panel: '#2a0f12',
  cream: '#f5e6c8',
  dim: '#7d6a55',
  muted: '#c9b48a',
  gold: '#f0b43c',
  ok: '#7fd17f',
  bad: '#ff6a5a',
  curtain: '#b3262f',
} as const;

const SERIF = 'Georgia, "Times New Roman", serif';
const METER_W = 14;
const METER_PAD = 8;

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
  mode: PromptMode;
  ghost: boolean;
  levelDb: number;
  floorDb: number;
  voicedDb: number;
  holding: boolean;
  /** Draw the green "Speak is held" frame (hold-to-speak mode only). */
  showHold: boolean;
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

function fontFor(px: number, bold: boolean): string {
  return `${bold ? 'bold ' : ''}${Math.round(px)}px ${SERIF}`;
}

export function drawStage(g: CanvasRenderingContext2D, w: number, h: number, s: StageSnapshot) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = COLORS.bg;
  g.fillRect(0, 0, w, h);
  const contentW = w - METER_W - METER_PAD * 3;
  const cx = contentW / 2 + METER_PAD;

  drawMeter(g, w, h, s);

  const { manic, patient } = s;
  const running = (manic !== null || patient !== null) && s.line !== null;
  const lineT = manic ? s.now - manic.t0 : 0;
  const beat = manic ? beatInfo(s.now, manic.countInStart, s.bpm) : null;
  if (patient) {
    const v = patient.view;
    const live = v.started && !v.waiting && v.beatPhase !== null;
    drawPulse(g, cx, 40, live ? (v.beatPhase as number) : 0, live, true);
  } else {
    drawPulse(g, cx, 40, beat?.phase ?? 0, beat !== null && beat.beat >= 0, running);
  }

  if (s.holding && s.showHold) {
    g.strokeStyle = COLORS.ok;
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
  }

  const line = s.line;
  if (!line) return;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (!running) {
    g.fillStyle = COLORS.muted;
    g.font = fontFor(18, false);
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
      g.fillStyle = COLORS.muted;
      g.font = fontFor(26, true);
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
      g.fillStyle = COLORS.gold;
      g.font = fontFor(Math.min(h * 0.4, 180), true);
      g.fillText(String(beat.countNumber), 0, 0);
      g.restore();
      g.fillStyle = COLORS.dim;
      g.font = fontFor(18, false);
      g.fillText('Get ready…', cx, big ? h * 0.7 : h * 0.1 + 40);
      if (big) {
        const first = words[0];
        if (first && s.ghost) {
          g.fillStyle = COLORS.dim;
          g.font = fontFor(30, true);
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
        g.fillStyle = COLORS.muted;
        g.font = fontFor(26, true);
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
        tint: cur.promptedThis && flash > 0 ? COLORS.bad : undefined,
        glow: cur.waiting ? 8 + 14 * breathe : 0,
      },
    );
    const next = words[cur.idx + 1];
    if (s.ghost && next) {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgba(245,230,200,0.28)';
      g.font = fontFor(28, true);
      g.fillText(next.text, cx, h * 0.45 + h * 0.25);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (patient && !patient.view.started) {
      g.fillStyle = COLORS.gold;
      g.font = fontFor(20, true);
      g.fillText('Say it to start', cx, h * 0.72);
    } else if (cur.waiting && cur.waitedS > 0.4) {
      g.fillStyle = COLORS.gold;
      g.font = fontFor(18, true);
      g.fillText('Say it…', cx, h * 0.72);
    }
    if (cur.promptAge !== null && cur.promptAge < 1) {
      g.fillStyle = `rgba(255,106,90,${(1 - cur.promptAge).toFixed(2)})`;
      g.font = fontFor(20, true);
      g.fillText('prompted', cx, h * 0.8);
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
  g.fillStyle = cur.promptAge !== null && cur.promptAge < 1 ? COLORS.bad : COLORS.gold;
  g.font = fontFor(20, true);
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
  g.strokeStyle = COLORS.muted;
  g.globalAlpha = 0.6;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, h * 0.24, 14 + 22 * f, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = COLORS.dim;
  g.font = fontFor(20, false);
  g.fillText('Breathe…', cx, h * 0.36);
  drawWrapped(g, line, cx, h * 0.6, contentW - 16, 26, -1, true);
}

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
  g.strokeStyle = running ? COLORS.muted : COLORS.dim;
  g.beginPath();
  g.arc(cx, cy, 16, 0, Math.PI * 2);
  g.stroke();
  if (active) {
    const a = 1 - phase;
    g.fillStyle = `rgba(240,180,60,${(0.9 * a * a).toFixed(3)})`;
    g.beginPath();
    g.arc(cx, cy, 16, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = `rgba(240,180,60,${(0.7 * a).toFixed(3)})`;
    g.beginPath();
    g.arc(cx, cy, 16 + 22 * phase, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

function drawMeter(g: CanvasRenderingContext2D, w: number, h: number, s: StageSnapshot) {
  const x = w - METER_W - METER_PAD;
  const top = 10;
  const bottom = h - 10;
  const H = bottom - top;
  g.fillStyle = COLORS.panel;
  g.fillRect(x, top, METER_W, H);
  const f = dbToFrac(s.levelDb);
  g.fillStyle = s.levelDb >= s.voicedDb ? COLORS.ok : COLORS.muted;
  g.fillRect(x, bottom - f * H, METER_W, f * H);
  const mark = (db: number, color: string, label: string) => {
    const y = bottom - dbToFrac(db) * H;
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x - 6, y);
    g.lineTo(x + METER_W, y);
    g.stroke();
    g.fillStyle = color;
    g.font = '10px system-ui, sans-serif';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.fillText(label, x - 8, y);
  };
  mark(s.floorDb, COLORS.dim, 'floor');
  mark(s.voicedDb, COLORS.gold, 'voice');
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
  opts: { tint?: string; glow?: number } = {},
) {
  const parts = splitWord(text, syllables);
  const hasStress = parts.some((p) => p.stressed);
  const size = (stressed: boolean) => (stressed || !hasStress ? 1 : 0.62);
  const measure = (px: number) =>
    parts.map((p) => {
      g.font = fontFor(px * size(p.stressed), p.stressed);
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
  let x = -totalW / 2;
  const baseline = px * 0.35;
  parts.forEach((p, i) => {
    const reached = lineT >= p.t - 0.02;
    g.font = fontFor(px * size(p.stressed), p.stressed);
    g.fillStyle = opts.tint ?? (reached ? (p.stressed ? COLORS.cream : COLORS.muted) : COLORS.dim);
    if (opts.glow) {
      g.shadowColor = COLORS.gold;
      g.shadowBlur = opts.glow;
    }
    g.fillText(p.text, x, baseline);
    g.shadowBlur = 0;
    if (p.stressed) {
      g.fillStyle = reached ? COLORS.gold : COLORS.dim;
      g.fillRect(x, baseline + px * 0.07, widths[i] as number, Math.max(3, px * 0.05));
    }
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
      g.fillStyle = dimAll
        ? COLORS.dim
        : isCur
          ? COLORS.gold
          : past
            ? COLORS.cream
            : mode === 'phrase'
              ? COLORS.muted
              : COLORS.dim;
      g.fillText((line.words[i] as { text: string }).text, x, y);
      x += (widths[i] as number) + spaceW;
    }
    y += lh;
  }
}

// ---- Results timeline ----------------------------------------------------------------------------

export function drawTimeline(g: CanvasRenderingContext2D, w: number, h: number, m: TimelineModel) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = COLORS.bg;
  g.fillRect(0, 0, w, h);
  const X = (t: number) => timeToX(t, m.tMin, m.tMax, w);
  const top = 16;
  const axisY = h - 18;
  const mid = top + (axisY - top) / 2;

  // word windows, coloured by grade
  for (const wd of m.words) {
    g.fillStyle = wd.grade ? GRADE_FILL[wd.grade] : 'rgba(255,255,255,0.08)';
    g.fillRect(X(wd.t0) + 1, 2, Math.max(1, X(wd.t1) - X(wd.t0) - 2), 8);
  }
  // voiced shading
  g.fillStyle = 'rgba(127,209,127,0.22)';
  for (const v of m.voiced) g.fillRect(X(v.t0), top, Math.max(1.5, X(v.t1) - X(v.t0)), axisY - top);
  // hold span
  if (m.hold) {
    g.fillStyle = COLORS.curtain;
    g.fillRect(X(m.hold.t0), axisY - 7, Math.max(2, X(m.hold.t1) - X(m.hold.t0)), 6);
  }
  // t = 0 and axis
  g.strokeStyle = '#4a1a1e';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, mid + 0.5);
  g.lineTo(w, mid + 0.5);
  g.moveTo(X(0) + 0.5, top);
  g.lineTo(X(0) + 0.5, axisY);
  g.stroke();
  // expected syllables above the midline, stressed taller
  g.strokeStyle = COLORS.cream;
  for (const t of m.ticks) {
    g.lineWidth = t.stressed ? 3 : 2;
    const len = t.stressed ? (mid - top) * 0.95 : (mid - top) * 0.5;
    g.beginPath();
    g.moveTo(X(t.t), mid);
    g.lineTo(X(t.t), mid - len);
    g.stroke();
  }
  // detected onsets below it
  g.strokeStyle = COLORS.gold;
  g.lineWidth = 2;
  for (const t of m.onsets) {
    g.beginPath();
    g.moveTo(X(t), mid);
    g.lineTo(X(t), mid + (axisY - mid) * 0.8);
    g.stroke();
  }
  // seconds labels
  g.fillStyle = COLORS.muted;
  g.font = '10px system-ui, sans-serif';
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';
  for (let s = 0; s <= m.tMax; s++) g.fillText(`${s}s`, X(s), h - 3);
}
