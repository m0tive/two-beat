// The main rehearsal screen: stage canvas, speak/cue buttons, results and settings.
// React owns menus/layout only. Live data (levels, onsets, hold, pacer) lives in refs and is drawn
// from a requestAnimationFrame loop; nothing at ~100 Hz goes through setState.
//
// A "run" is one speech: one line, or (continuous) lines idx..end one after another. It is made of
// segments, one per line. Frames and onsets are kept for the whole run and sliced per line when the
// run ends, so late-arriving events land in the right line.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { AudioEngine, LevelFrame, Onset, WavRecording } from '../../audio/api.ts';
import { MicResumePrompt } from '../../diagnostics/MicResumePrompt.tsx';
import { useMicState } from '../../diagnostics/engine.ts';
import { downloadBlob } from '../../report/actions.ts';
import { errorMessage } from '../../diagnostics/util.ts';
import { micErrorText } from './micError.ts';
import { buildLine, stressTimes } from '../chart.ts';
import { LiveGrader } from '../liveGrade.ts';
import { DEFAULT_PACER, Pacer } from '../pacer.ts';
import { pieceById, publicUrl } from '../pieces.ts';
import { defaultSpan, referenceToChartLines } from '../reference.ts';
import { scoreTake } from '../score.ts';
import type { Calibration, ChartLine, Grade, PacedTiming, TakeLog } from '../types.ts';
import { CanvasView } from './CanvasView.tsx';
import { buildSessionExport, buildTakeLog, jsonBlob, sessionFilename } from './files.ts';
import { ResultsPanel, type TakeResult } from './ResultsPanel.tsx';
import { holdForWindow, type HoldInterval } from './runLogic.ts';
import {
  detectorFromSettings,
  loadSettings,
  maxWaitFromSettings,
  saveSettings,
  scoreParamsFromSettings,
  timingFromBpm,
  type M0Settings,
} from './settings.ts';
import { playSpan, type ListenHandle } from './listen.ts';
import { SettingsDrawer } from './SettingsDrawer.tsx';
import { SpeakButton } from './SpeakButton.tsx';
import { pulseLevel } from './pulse.ts';
import { drawStage } from './stageDraw.ts';
import { beatPhaseS, clickSchedule, runTiming, TAIL_S } from './stageLayout.ts';
import { SummaryPanel, type RunResult } from './SummaryPanel.tsx';
import { useReading } from './useReading.ts';

interface Seg {
  line: ChartLine;
  lineIndex: number;
  /** Frames/onsets of this line start here. */
  sliceFrom: number;
  /** Patient: when the line is armed (a breath is shown before it). Manic: = t0. */
  startsAt: number;
  pacer: Pacer | null;
  /** Live per-word grades for the edge pulse; null when Live feedback is off. */
  grader: LiveGrader | null;
  /** Reference timing: line times of the stressed syllables the pulse flares on. */
  pulseTimes: number[] | null;
  /** Manic only. */
  t0: number;
  countInStart: number;
  countIn: boolean;
  /** When the line's last word ended, once known. */
  endAt: number | null;
  /** End of this line's frames/onsets, set when the next line starts. */
  sliceTo: number | null;
}

interface Run {
  chartId: string;
  reference: boolean;
  continuous: boolean;
  patient: boolean;
  openMic: boolean;
  startIndex: number;
  lines: ChartLine[];
  bpm: number;
  maxWaitBeats: number;
  micOffsetMs: number;
  cueT: number;
  segs: Seg[];
  cur: Seg;
  frames: LevelFrame[];
  onsets: Onset[];
  holds: HoldInterval[];
  /** The whole-run recording, stopped by finishRun (or discarded on cancel/unmount). */
  rec: WavRecording | null;
  /** AudioContext time of the WAV's first sample, or null when nothing is being recorded. */
  wavStartT: number | null;
  wavReadyAt: number | null;
  wav: Promise<Blob | null>;
  cancelled: boolean;
  /** End was pressed at this AudioContext time. */
  stopAt: number | null;
}

type Phase = 'idle' | 'running' | 'scoring' | 'results';

/** Recording continues this long after the run ends so the last word is not clipped. */
const WAV_TAIL_S = 0.5;

/** Read through a function so TypeScript does not narrow the state across awaits. */
const isPaused = (e: AudioEngine) => e.state === 'released';

/** A WAV with no samples is just this header. */
const WAV_HEADER_BYTES = 44;

const sleepMs = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function idleHint(s: M0Settings): [string, string] {
  if (s.pacing === 'manic') {
    return s.mic === 'open'
      ? ['Tap Cue for a count-in,', 'then read along with the words.']
      : ['Hold Speak while you talk.', 'Tap Cue when you are ready.'];
  }
  return s.mic === 'open'
    ? ['Tap Cue (or the stage), then say', 'the first word to begin.']
    : ['Hold Speak and say the', 'first word to begin.'];
}

export function RehearsalScreen({
  engine,
  calibration,
  floorDb,
  onRecalibrate,
}: {
  engine: AudioEngine;
  calibration: Calibration;
  floorDb: number;
  onRecalibrate: () => void;
}) {
  const [settings, setSettingsState] = useState<M0Settings>(loadSettings);
  const [lineIndex, setLineIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<TakeResult | null>(null);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [wavReadyAt, setWavReadyAt] = useState<number | null>(null);
  const [wavInS, setWavInS] = useState<number | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [takeCount, setTakeCount] = useState(0);
  const [runError, setRunError] = useState<string | null>(null);
  const browser = calibration.browser;
  const micState = useMicState(engine);
  const micPaused = micState === 'released';

  const bpm = settings.bpm;
  const timing = useMemo(() => timingFromBpm(bpm), [bpm]);
  const piece = pieceById(settings.piece);
  const readingState = useReading(piece);
  const reading = readingState.reading;
  // Reference timing needs a piece with a reading; until it has loaded the beat grid is not used
  // (the screen says it is loading) and if it fails the beat grid takes over.
  const wantReference = piece.reference !== null && settings.timingSource === 'reference';
  const useReference = wantReference && reading !== null;
  const chart = useMemo(() => {
    try {
      if (wantReference && readingState.loading) {
        return { lines: [] as ChartLine[], error: 'Loading the reading…' };
      }
      if (useReference && reading) {
        const speaker = piece.chart.lines[0]?.speaker ?? '';
        const lines = referenceToChartLines(reading, speaker);
        return { lines, error: null };
      }
      const lines = piece.chart.lines.map((src) => buildLine(src, timing));
      return {
        lines,
        error:
          lines.length === 0
            ? 'The chart has no lines yet.'
            : wantReference
              ? `${readingState.error ?? 'No reading.'} Using the beat grid.`
              : null,
      };
    } catch (e) {
      return { lines: [] as ChartLine[], error: `Could not build the chart: ${errorMessage(e)}` };
    }
  }, [
    timing,
    piece,
    reading,
    readingState.loading,
    readingState.error,
    useReference,
    wantReference,
  ]);
  const lines = chart.lines;
  const idx = Math.min(lineIndex, Math.max(0, lines.length - 1));
  const line = lines[idx] ?? null;

  // Refs the rAF loop and the audio callbacks read.
  const runRef = useRef<Run | null>(null);
  const startingRef = useRef(false);
  const phaseRef = useRef<Phase>('idle');
  const takesRef = useRef<TakeLog[]>([]);
  const holdingRef = useRef(false);
  const levelRef = useRef(-120);
  /** The newest live word grade, drawn as a fading tint at the stage edge. */
  const pulseRef = useRef<{ grade: Grade; leaned: boolean; at: number } | null>(null);
  const reducedMotionRef = useRef(false);
  /** Resolves when the previous run's recording has been closed (one recorder at a time). */
  const recBusy = useRef<Promise<unknown>>(Promise.resolve());
  const live = useRef({
    settings,
    line,
    lines,
    idx,
    floorDb,
    chartId: piece.chart.id,
    reference: useReference,
  });
  useEffect(() => {
    live.current = {
      settings,
      line,
      lines,
      idx,
      floorDb,
      chartId: piece.chart.id,
      reference: useReference,
    };
    phaseRef.current = phase;
  });

  const updateSettings = useCallback((s: M0Settings) => {
    setSettingsState((prev) => {
      if (prev.piece !== s.piece) {
        setLineIndex(0);
        setResult(null);
        setRunResult(null);
        setPhase('idle');
      }
      return s;
    });
    saveSettings(s);
  }, []);

  // ---- Listen: play the reference reading (mic closed) --------------------------------------------
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listenRef = useRef<ListenHandle | null>(null);
  const [listening, setListening] = useState<'line' | 'all' | null>(null);
  const [listenError, setListenError] = useState<string | null>(null);
  const stopListen = useCallback(() => {
    listenRef.current?.stop();
    listenRef.current = null;
  }, []);
  useEffect(() => stopListen, [stopListen]);

  // Detector params follow the settings and this session's floor.
  useEffect(() => {
    engine.setDetectorParams(detectorFromSettings(settings, floorDb));
  }, [engine, settings, floorDb]);

  const speakVisible = settings.mic === 'hold' && phase !== 'results';
  // Whenever the Speak button is not on screen, nothing is held (it cannot send a release).
  useEffect(() => {
    if (!speakVisible) {
      holdingRef.current = false;
      const r = runRef.current;
      const last = r?.holds[r.holds.length - 1];
      if (r && last && last.up === null) {
        last.up = engine.context.currentTime;
        r.cur.pacer?.hold(false, last.up);
      }
    }
  }, [speakVisible, engine]);

  // Level frames and onsets: refs only. They also feed the current line's pacer.
  useEffect(() => {
    const offLevel = engine.onLevel((f) => {
      const prev = levelRef.current;
      levelRef.current = f.db >= prev ? f.db : prev * 0.88 + f.db * 0.12;
      const r = runRef.current;
      if (r && f.t >= r.cueT) {
        r.frames.push(f);
        const { settings: s, floorDb: fl } = live.current;
        r.cur.pacer?.voiced(f.t, f.db >= fl + s.voicedAboveFloorDb);
      }
    });
    const offOnset = engine.onOnset((o) => {
      const r = runRef.current;
      if (r && o.t >= r.cueT) {
        r.onsets.push(o);
        r.cur.pacer?.onset(o.t);
      }
    });
    return () => {
      offLevel();
      offOnset();
    };
  }, [engine]);

  // prefers-reduced-motion: the edge pulse becomes a brief static tint.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const on = (e: MediaQueryListEvent) => (reducedMotionRef.current = e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // Wake lock while the page is visible. Hiding releases it (the browser does too); coming back
  // takes it again. The mic itself is NOT reopened here: see the released handler below.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const release = () => {
      const l = lock;
      lock = null;
      void l?.release().catch(() => undefined);
    };
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || lock) return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (dead || document.visibilityState !== 'visible') await l.release();
        else lock = l;
      } catch {
        /* unsupported or refused: not essential */
      }
    };
    void acquire();
    const onVis = () => (document.visibilityState === 'visible' ? void acquire() : release());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', onVis);
      release();
    };
  }, []);

  // The mic is released when the page is hidden (see diagnostics/engine.ts). A run in flight is
  // abandoned cleanly: the drivers stop, the recording is discarded and the partial take is not
  // scored. Takes already completed stay in the session. When the user turns the mic back on,
  // the detector gets this screen's settings again.
  useEffect(
    () =>
      engine.onStateChange((s, prev) => {
        if (s !== 'live') levelRef.current = -120; // no stale meter while the mic is off
        if (s === 'released') {
          const r = runRef.current;
          if (r) {
            r.cancelled = true;
            r.rec?.discard();
            runRef.current = null;
            holdingRef.current = false;
            pulseRef.current = null;
            setRunError('Run abandoned: you left the page, so the mic was turned off. Not scored.');
          }
          // A finished take's WAV may still be closing; it is gone with the mic.
          setWavReadyAt(null);
          setPhase((p) => (p === 'running' || p === 'scoring' ? 'idle' : p));
        } else if (s === 'live' && prev !== 'live') {
          const { settings: st, floorDb: f } = live.current;
          engine.setDetectorParams(detectorFromSettings(st, f));
        }
      }),
    [engine],
  );

  // Abandon any run on unmount.
  useEffect(
    () => () => {
      if (runRef.current) {
        runRef.current.cancelled = true;
        runRef.current.rec?.discard();
      }
      runRef.current = null;
      engine.stop(); // leaving the screen: the mic goes off
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // "WAV ready in N s" countdown (1 Hz, UI only).
  const wavPending =
    phase === 'results' &&
    wavReadyAt !== null &&
    (runResult ? runResult.wav === null : result?.wav === null);
  useEffect(() => {
    if (!wavPending || wavReadyAt === null) return;
    const tick = () => setWavInS(Math.max(0, wavReadyAt - engine.context.currentTime));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [wavPending, wavReadyAt, engine]);

  // ---- Run construction ---------------------------------------------------------------------------

  const makeSeg = (
    run: Run,
    lineIndex: number,
    p: {
      sliceFrom: number;
      startsAt: number;
      t0?: number;
      countInStart?: number;
      countIn?: boolean;
    },
  ): Seg => {
    const ln = run.lines[lineIndex] as ChartLine;
    let pacer: Pacer | null = null;
    if (run.patient) {
      pacer = new Pacer(ln, {
        ...DEFAULT_PACER,
        bpm: run.bpm,
        ...(run.reference ? { pulseTimes: stressTimes(ln) } : {}),
        micOffsetMs: run.micOffsetMs,
        maxWaitBeats: run.maxWaitBeats,
        armedAt: p.startsAt,
        openMic: run.openMic,
      });
      for (const h of run.holds) {
        pacer.hold(true, h.down);
        if (h.up !== null) pacer.hold(false, h.up);
      }
    }
    const { settings: s, floorDb: fl } = live.current;
    const grader = s.liveFeedback
      ? new LiveGrader({
          line: ln,
          openMic: run.openMic,
          t0: p.t0 ?? 0,
          from: p.sliceFrom,
          calibration: { micOffsetMs: run.micOffsetMs, floorDb: fl },
          params: scoreParamsFromSettings(s),
        })
      : null;
    return {
      line: ln,
      lineIndex,
      sliceFrom: p.sliceFrom,
      startsAt: p.startsAt,
      pacer,
      grader,
      pulseTimes: run.reference ? stressTimes(ln) : null,
      t0: p.t0 ?? 0,
      countInStart: p.countInStart ?? 0,
      countIn: p.countIn ?? false,
      endAt: null,
      sliceTo: null,
    };
  };

  const finishRun = (run: Run, stopAt: number | null) => {
    // Stop the recording a short tail after the run ends; the WAV is ready right after that.
    const rec = run.rec;
    // The mic is only open while a run is in progress: close it once the recording has its tail,
    // unless a new run has already started.
    const closeMic = () => {
      if (!runRef.current && !startingRef.current && engine.state === 'live') engine.stop();
    };
    if (!rec) queueMicrotask(closeMic);
    if (rec) {
      run.wavReadyAt = engine.context.currentTime + WAV_TAIL_S + 0.1;
      run.wav = sleepMs(WAV_TAIL_S * 1000)
        .then(() => rec.stop())
        .finally(closeMic)
        // A recording the engine discarded (mic released) comes back as a header-only WAV.
        .then((b) => (b.size > WAV_HEADER_BYTES ? b : null))
        .catch(() => null);
      recBusy.current = run.wav;
    }
    const { settings: s, floorDb: fl } = live.current;
    const params = scoreParamsFromSettings(s);
    const finalNow = engine.context.currentTime;
    const logs: TakeLog[] = [];
    try {
      for (const seg of run.segs) {
        const stopped = stopAt !== null && seg === run.cur;
        const sliceTo = seg.sliceTo ?? (stopped ? stopAt : (seg.endAt ?? finalNow) + TAIL_S);
        let t0: number;
        let paced: PacedTiming | undefined;
        if (seg.pacer) {
          let tm: PacedTiming;
          if (stopped) tm = seg.pacer.timingAtStop(stopAt);
          else {
            seg.pacer.update(finalNow);
            tm = seg.pacer.timing();
          }
          const first = tm.wordShownAt[0];
          if (first === null || first === undefined) continue;
          t0 = first;
          paced = tm;
        } else {
          t0 = seg.t0;
          if (stopped && stopAt < seg.t0 + seg.line.duration) {
            // Stopped mid-line on the clock: only words whose window has fully elapsed count.
            const shown = seg.line.words.map((w) => (t0 + w.end <= stopAt ? t0 + w.start : null));
            if (shown[0] === null || shown[0] === undefined) continue;
            paced = { wordShownAt: shown, prompted: shown.map(() => false), endAt: null };
          }
        }
        const frames = run.frames.filter((f) => f.t >= seg.sliceFrom && f.t <= sliceTo);
        const onsets = run.onsets.filter((o) => o.t >= seg.sliceFrom && o.t <= sliceTo);
        const hold = run.openMic
          ? { down: null, up: null }
          : holdForWindow(run.holds, seg.sliceFrom, sliceTo);
        const cal = { micOffsetMs: calibration.micOffsetMs, floorDb: fl };
        const score = scoreTake(
          {
            line: seg.line,
            t0,
            frames,
            onsets,
            hold,
            calibration: cal,
            paced,
            openMic: run.openMic,
          },
          params,
        );
        logs.push(
          buildTakeLog({
            build: { commit: __COMMIT__, builtAt: __BUILD_TIME__ },
            browser,
            userAgent: navigator.userAgent,
            chartId: run.chartId,
            lineIndex: seg.lineIndex,
            timing: timingFromBpm(run.bpm),
            timingSource: run.reference ? 'reference' : 'beat-grid',
            line: seg.line,
            t0,
            calibration: { ...calibration, floorDb: fl },
            detector: engine.getDetectorParams(),
            scoreParams: params,
            frames,
            onsets,
            hold,
            pacing: run.patient ? 'patient' : 'manic',
            mic: run.openMic ? 'open' : 'hold',
            paced,
            liveGrades: seg.grader?.grades,
            wavStartT: run.wavStartT,
            score,
            recordedAt: new Date(),
          }),
        );
      }
    } catch (e) {
      runRef.current = null;
      setRunError(`Scoring failed: ${errorMessage(e)}`);
      setPhase('idle');
      return;
    }
    runRef.current = null;
    if (logs.length === 0) {
      setRunError('Nothing to score yet: no words were reached.');
      setPhase('idle');
      return;
    }
    takesRef.current.push(...logs);
    setTakeCount(takesRef.current.length);
    setWavReadyAt(run.wavReadyAt);
    if (run.continuous) {
      setResult(null);
      setRunResult({ logs, wav: null, wavInS: null, floorDb: fl });
      void run.wav.then((wav) => {
        if (wav) setRunResult((cur) => (cur && cur.logs === logs ? { ...cur, wav } : cur));
      });
    } else {
      const log = logs[0] as TakeLog;
      setRunResult(null);
      setResult({ log, wav: null, floorDb: fl });
      void run.wav.then((wav) => {
        if (wav) setResult((cur) => (cur && cur.log === log ? { ...cur, wav } : cur));
      });
    }
    setPhase('results');
  };

  /** Arm and run one speech. `startDown`: Speak was pressed at this time (it armed the run). */
  const begin = useCallback(
    async (startDown: number | null) => {
      const { settings: s, lines: ls, idx: startIdx, floorDb: fl } = live.current;
      if (ls.length === 0 || runRef.current || startingRef.current) return;
      if (engine.state === 'released') return; // the "Mic paused" prompt is showing
      startingRef.current = true;
      stopListen();
      setRunError(null);
      setResult(null);
      setRunResult(null);
      try {
        // The mic is only open while a run needs it: this tap opens it (and resumes the audio
        // context inside the gesture, which iOS requires). finishRun closes it again.
        await engine.start();
        await recBusy.current;
        // One WAV for the whole run, stopped by finishRun. Started before the cue so that
        // wavStartT <= cueT; wavStartT is the recorder's own first-sample time.
        let rec: WavRecording | null = null;
        try {
          rec = await engine.startRecording();
        } catch {
          /* no WAV this run (recorder busy or unavailable) */
        }
        if (engine.state !== 'live') {
          rec?.discard();
          return; // the page was hidden while we were getting ready
        }
        // Fresh detector settings. setDetectorParams does NOT reset the detector state.
        engine.setDetectorParams(detectorFromSettings(s, fl));
        const cueT = engine.context.currentTime;
        const patient = s.pacing === 'patient';
        const openMic = s.mic === 'open';
        const continuous = s.continuous;
        const first = ls[startIdx] as ChartLine;
        const runLines = ls;
        const beat = 60 / s.bpm;
        const holds: HoldInterval[] = [];
        if (!openMic) {
          if (startDown !== null) holds.push({ down: startDown, up: null });
          else if (holdingRef.current) holds.push({ down: cueT, up: null });
          // Released while we were waiting for the audio context.
          if (!holdingRef.current && holds[0]) holds[0].up = cueT;
        }
        const tm = runTiming(cueT, s.bpm, first.duration, beatPhaseS(first, s.bpm));
        const run = {
          chartId: live.current.chartId,
          reference: live.current.reference,
          continuous,
          patient,
          openMic,
          startIndex: startIdx,
          lines: runLines,
          bpm: s.bpm,
          maxWaitBeats: maxWaitFromSettings(s),
          micOffsetMs: calibration.micOffsetMs,
          cueT,
          segs: [] as Seg[],
          frames: [] as LevelFrame[],
          onsets: [] as Onset[],
          holds,
          rec,
          wavStartT: rec ? rec.startT : null,
          wavReadyAt: null as number | null,
          wav: Promise.resolve(null),
          cancelled: false,
          stopAt: null as number | null,
        } as Omit<Run, 'cur'> & { cur?: Seg };
        const seg0 = makeSeg(run as Run, startIdx, {
          sliceFrom: cueT,
          startsAt: patient ? cueT : tm.t0,
          t0: tm.t0,
          countInStart: tm.countInStart,
          countIn: true,
        });
        run.cur = seg0;
        run.segs.push(seg0);
        const full = run as Run;
        runRef.current = full;
        pulseRef.current = null;
        setPhase('running');
        setLineIndex(startIdx);

        if (!patient && s.clicks && calibration.loopbackMs !== null) {
          engine.playClicks(clickSchedule(cueT, tm.countInStart, s.bpm, calibration.loopbackMs));
        }

        // Driver: advance lines and finish. (The stage reads the pacer itself from rAF.)
        const pauseS = patient ? beat : 2 * beat;
        for (;;) {
          await sleepMs(30);
          if (full.cancelled || runRef.current !== full) return;
          if (full.stopAt !== null) return; // End: finishRun is called by end()
          const now = engine.context.currentTime;
          const seg = full.cur;
          if (seg.endAt === null) {
            if (seg.pacer) {
              const v = seg.pacer.update(now);
              if (v.done && v.endAt !== null) seg.endAt = v.endAt;
            } else seg.endAt = seg.t0 + seg.line.duration;
          }
          // The previous line's last word is still being graded while the next line starts.
          for (const sg of full.segs.slice(-2)) {
            if (!sg.grader) continue;
            sg.pacer?.update(now);
            const fresh = sg.grader.poll(now, {
              frames: full.frames,
              onsets: full.onsets,
              hold: full.openMic
                ? { down: null, up: null }
                : holdForWindow(full.holds, sg.sliceFrom, now),
              ...(sg.pacer ? { paced: sg.pacer.timing() } : {}),
            });
            const g = fresh[fresh.length - 1];
            if (g) pulseRef.current = { grade: g.grade, leaned: g.leaned === true, at: now };
          }
          if (seg.endAt === null || now < seg.endAt + 0.25) continue;
          const nextIdx = seg.lineIndex + 1;
          if (continuous && nextIdx < full.lines.length) {
            seg.sliceTo = seg.endAt + Math.min(TAIL_S, pauseS);
            const startsAt = seg.endAt + pauseS;
            const next = makeSeg(full, nextIdx, {
              sliceFrom: seg.sliceTo,
              startsAt,
              t0: startsAt,
              countInStart: startsAt,
              countIn: false,
            });
            full.segs.push(next);
            full.cur = next;
            setLineIndex(nextIdx);
          } else if (now >= seg.endAt + TAIL_S + 0.25) {
            setPhase('scoring');
            finishRun(full, null);
            return;
          }
        }
      } catch (e) {
        runRef.current?.rec?.discard();
        runRef.current = null;
        if (!isPaused(engine)) engine.stop();
        setRunError(micErrorText(e));
        setPhase('idle');
      } finally {
        startingRef.current = false;
      }
    },
    // finishRun/makeSeg read refs and stable props only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [engine, calibration, stopListen],
  );

  const end = async () => {
    const run = runRef.current;
    if (!run || run.stopAt !== null) return;
    run.stopAt = engine.context.currentTime;
    setPhase('scoring');
    await sleepMs(150); // let the last frames and onsets arrive
    if (runRef.current === run && !run.cancelled) finishRun(run, run.stopAt);
  };

  const cancel = () => {
    if (runRef.current) {
      runRef.current.cancelled = true;
      runRef.current.rec?.discard();
    }
    runRef.current = null;
    if (!isPaused(engine)) engine.stop();
    setPhase('idle');
  };

  const onPress = (perfMs: number) => {
    holdingRef.current = true;
    const t = engine.perfToAudioTime(perfMs);
    const r = runRef.current;
    if (r) {
      const last = r.holds[r.holds.length - 1];
      if (!last || last.up !== null) {
        r.holds.push({ down: t, up: null });
        r.cur.pacer?.hold(true, t);
      }
    } else if (phaseRef.current === 'idle' && live.current.settings.pacing === 'patient') {
      void begin(t); // Speak arms a patient run
    }
  };
  const onRelease = (perfMs: number) => {
    holdingRef.current = false;
    const t = engine.perfToAudioTime(perfMs);
    const r = runRef.current;
    const last = r?.holds[r.holds.length - 1];
    if (r && last && last.up === null && t >= last.down) {
      last.up = t;
      r.cur.pacer?.hold(false, t);
    }
  };

  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => {
      const { settings: s, line: l, floorDb: fl } = live.current;
      const r = runRef.current;
      const seg = r?.cur ?? null;
      const now = engine.context.currentTime;
      const p = pulseRef.current;
      const pulse =
        p && s.liveFeedback && r
          ? { grade: p.grade, level: pulseLevel(now - p.at, p.leaned, reducedMotionRef.current) }
          : null;
      drawStage(g, w, h, {
        now,
        line: seg ? seg.line : l,
        manic:
          seg && !seg.pacer
            ? { t0: seg.t0, countInStart: seg.countInStart, countIn: seg.countIn }
            : null,
        patient: seg?.pacer ? { view: seg.pacer.update(now), startsAt: seg.startsAt } : null,
        hint: idleHint(s),
        bpm: s.bpm,
        pulseTimes: seg?.pulseTimes ?? null,
        mode: s.promptMode,
        ghost: s.ghost,
        levelDb: levelRef.current,
        floorDb: fl,
        voicedDb: fl + s.voicedAboveFloorDb,
        holding: holdingRef.current,
        showHold: s.mic === 'hold',
        pulse,
      });
    },
    [engine],
  );

  const listen = async (what: 'line' | 'all') => {
    const ref = piece.reference;
    if (!ref || !reading) return;
    if (listenRef.current) {
      stopListen();
      return;
    }
    setListenError(null);
    if (engine.state === 'live') engine.stop(); // the mic is closed while the reading plays
    const rl = reading.lines[idx];
    const span = what === 'all' || !rl ? { from: 0, to: reading.durationS } : defaultSpan(rl);
    const audio = (audioRef.current ??= new Audio());
    setListening(what);
    const handle = await playSpan(audio, publicUrl(ref.audioPath), span.from, span.to, (error) => {
      listenRef.current = null;
      setListening(null);
      if (error) setListenError(error);
    });
    listenRef.current = handle;
  };

  const go = (delta: number) => {
    stopListen();
    if (lines.length === 0) return;
    setLineIndex((i) => (Math.min(i, lines.length - 1) + delta + lines.length) % lines.length);
    setResult(null);
    setRunResult(null);
    setPhase('idle');
  };

  const exportSession = () => {
    downloadBlob(
      jsonBlob(buildSessionExport(takesRef.current)),
      sessionFilename(browser, new Date()),
    );
  };

  const retry = () => {
    const start = runResult?.logs[0]?.lineIndex ?? result?.log.lineIndex ?? idx;
    setLineIndex(start);
    live.current = { ...live.current, idx: start, line: lines[start] ?? null };
    setResult(null);
    setRunResult(null);
    setPhase('idle');
    void begin(null);
  };

  const busy = phase === 'running' || phase === 'scoring';
  const err = chart.error ?? runError;
  const tapToStart = phase === 'idle' && settings.mic === 'open' && line !== null && !micPaused;

  return (
    <div className="m0">
      <header className="m0-top">
        <Link to="/" className="m0-icon" aria-label="Back to Two Beat">
          ←
        </Link>
        <div className="m0-line-nav">
          <button
            className="m0-icon"
            aria-label="Previous line"
            disabled={busy}
            onClick={() => go(-1)}
          >
            ‹
          </button>
          <span>
            Line {lines.length ? idx + 1 : 0} / {lines.length}
          </span>
          <button className="m0-icon" aria-label="Next line" disabled={busy} onClick={() => go(1)}>
            ›
          </button>
        </div>
        <button className="m0-icon" aria-label="Settings" onClick={() => setDrawer(true)}>
          ⚙
        </button>
      </header>
      <div className="m0-speaker">{line?.speaker ?? ''}</div>

      <div className="m0-stage" onClick={tapToStart ? () => void begin(null) : undefined}>
        <CanvasView className="m0-canvas" animate draw={draw} label="Stage" noGestures />
        {err && <p className="summary m0-error m0-stage-error">{err}</p>}
        <MicResumePrompt
          engine={engine}
          overlay
          actionLabel="Continue"
          // The next Cue opens the mic itself; continuing just clears the pause.
          onResume={() => engine.stop()}
        />
        {phase === 'results' && runResult && (
          <SummaryPanel
            result={{ ...runResult, wavInS: wavPending ? wavInS : null }}
            takeCount={takeCount}
            onRetry={retry}
            onExportSession={exportSession}
          />
        )}
        {phase === 'results' && result && (
          <ResultsPanel
            result={{ ...result, wavInS: wavPending ? wavInS : null }}
            takeCount={takeCount}
            onRetry={retry}
            onNext={() => go(1)}
            onExportSession={exportSession}
          />
        )}
      </div>

      {phase === 'idle' && piece.reference && (
        <div className="m0-listen">
          <button
            className="btn"
            disabled={!reading || micPaused}
            onClick={() => void listen('line')}
          >
            {listening === 'line' ? 'Stop' : 'Listen: this line'}
          </button>
          <button
            className="btn"
            disabled={!reading || micPaused}
            onClick={() => void listen('all')}
          >
            {listening === 'all' ? 'Stop' : 'Listen: whole sonnet'}
          </button>
          <span className="m0-credit">
            {piece.reference.credit}
            {listenError ? ` (${listenError})` : ''}
          </span>
        </div>
      )}
      {phase !== 'results' && (
        <div className="m0-controls">
          {speakVisible && (
            <SpeakButton onPress={onPress} onRelease={onRelease} keyboardEnabled={!drawer} />
          )}
          <button
            className={`m0-cue${speakVisible ? '' : ' wide'}`}
            disabled={!line || phase === 'scoring' || micPaused}
            onClick={() => (phase === 'running' ? void end() : void begin(null))}
          >
            {phase === 'running' ? 'End' : 'Cue'}
          </button>
        </div>
      )}

      {drawer && (
        <SettingsDrawer
          settings={settings}
          hasLoopback={calibration.loopbackMs !== null}
          onChange={updateSettings}
          onRecalibrate={() => {
            cancel();
            onRecalibrate();
          }}
          onClose={() => setDrawer(false)}
        />
      )}
    </div>
  );
}
