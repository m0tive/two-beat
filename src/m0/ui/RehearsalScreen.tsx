// The main rehearsal screen: stage canvas, speak/cue buttons, results and settings.
// React owns menus/layout only. Live data (levels, onsets, hold) lives in refs and is drawn from a
// requestAnimationFrame loop; nothing at ~100 Hz goes through setState.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { AudioEngine, LevelFrame, Onset } from '../../audio/api.ts';
import { downloadBlob } from '../../report/actions.ts';
import { errorMessage } from '../../diagnostics/util.ts';
import { buildLine, HAMLET } from '../chart.ts';
import { scoreTake } from '../score.ts';
import type { Calibration, ChartLine, TakeLog } from '../types.ts';
import { CanvasView } from './CanvasView.tsx';
import { buildSessionExport, buildTakeLog, jsonBlob, sessionFilename } from './files.ts';
import { ResultsPanel, type TakeResult } from './ResultsPanel.tsx';
import {
  detectorFromSettings,
  loadSettings,
  saveSettings,
  scoreParamsFromSettings,
  timingFromBpm,
  type M0Settings,
} from './settings.ts';
import { SettingsDrawer } from './SettingsDrawer.tsx';
import { SpeakButton } from './SpeakButton.tsx';
import { drawStage } from './stageDraw.ts';
import { beatPhaseS, clickSchedule, runTiming } from './stageLayout.ts';

interface Run {
  line: ChartLine;
  lineIndex: number;
  cueT: number;
  t0: number;
  countInStart: number;
  endT: number;
  frames: LevelFrame[];
  onsets: Onset[];
  down: number | null;
  up: number | null;
  wavStartT: number;
  wav: Promise<Blob | null>;
  cancelled: boolean;
}

type Phase = 'idle' | 'running' | 'scoring' | 'results';

const sleepMs = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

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
  const [drawer, setDrawer] = useState(false);
  const [takeCount, setTakeCount] = useState(0);
  const [runError, setRunError] = useState<string | null>(null);
  const browser = calibration.browser;

  const bpm = settings.bpm;
  const timing = useMemo(() => timingFromBpm(bpm), [bpm]);
  const chart = useMemo(() => {
    try {
      const lines = HAMLET.lines.map((src) => buildLine(src, timing));
      return { lines, error: lines.length === 0 ? 'The chart has no lines yet.' : null };
    } catch (e) {
      return { lines: [] as ChartLine[], error: `Could not build the chart: ${errorMessage(e)}` };
    }
  }, [timing]);
  const lines = chart.lines;
  const idx = Math.min(lineIndex, Math.max(0, lines.length - 1));
  const line = lines[idx] ?? null;

  // Refs the rAF loop and the audio callbacks read.
  const runRef = useRef<Run | null>(null);
  const takesRef = useRef<TakeLog[]>([]);
  const holdingRef = useRef(false);
  const levelRef = useRef(-120);
  const live = useRef({ settings, line, floorDb });
  useEffect(() => {
    live.current = { settings, line, floorDb };
  });

  const updateSettings = useCallback((s: M0Settings) => {
    setSettingsState(s);
    saveSettings(s);
  }, []);

  // Detector params follow the settings and this session's floor.
  useEffect(() => {
    engine.setDetectorParams(detectorFromSettings(settings, floorDb));
  }, [engine, settings, floorDb]);

  // Level frames and onsets: refs only.
  useEffect(() => {
    const offLevel = engine.onLevel((f) => {
      const prev = levelRef.current;
      levelRef.current = f.db >= prev ? f.db : prev * 0.88 + f.db * 0.12;
      const r = runRef.current;
      if (r && f.t >= r.cueT && f.t <= r.endT) r.frames.push(f);
    });
    const offOnset = engine.onOnset((o) => {
      const r = runRef.current;
      if (r && o.t >= r.cueT && o.t <= r.endT) r.onsets.push(o);
    });
    return () => {
      offLevel();
      offOnset();
    };
  }, [engine]);

  // Wake lock while here; re-acquire and recover the mic when the page comes back.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const acquire = async () => {
      try {
        const l = await navigator.wakeLock.request('screen');
        if (dead) await l.release();
        else lock = l;
      } catch {
        /* unsupported or refused: not essential */
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      void acquire();
      void engine
        .recover()
        .then(() => {
          const { settings: s, floorDb: f } = live.current;
          engine.setDetectorParams(detectorFromSettings(s, f));
        })
        .catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => undefined);
    };
  }, [engine]);

  // Abandon any run on unmount.
  useEffect(
    () => () => {
      if (runRef.current) runRef.current.cancelled = true;
      runRef.current = null;
    },
    [],
  );

  const finish = useCallback(
    (run: Run) => {
      const { settings: s, floorDb: fl } = live.current;
      const hold = { down: run.down, up: run.up };
      const params = scoreParamsFromSettings(s);
      try {
        const score = scoreTake(
          {
            line: run.line,
            t0: run.t0,
            frames: run.frames,
            onsets: run.onsets,
            hold,
            calibration: { micOffsetMs: calibration.micOffsetMs, floorDb: fl },
          },
          params,
        );
        const log = buildTakeLog({
          build: { commit: __COMMIT__, builtAt: __BUILD_TIME__ },
          browser,
          userAgent: navigator.userAgent,
          chartId: HAMLET.id,
          lineIndex: run.lineIndex,
          timing: timingFromBpm(s.bpm),
          line: run.line,
          t0: run.t0,
          calibration: { ...calibration, floorDb: fl },
          detector: engine.getDetectorParams(),
          scoreParams: params,
          frames: run.frames,
          onsets: run.onsets,
          hold,
          wavStartT: run.wavStartT,
          score,
          recordedAt: new Date(),
        });
        takesRef.current.push(log);
        setTakeCount(takesRef.current.length);
        const res: TakeResult = { log, wav: null, floorDb: fl };
        runRef.current = null;
        setResult(res);
        setPhase('results');
        void run.wav.then((wav) => {
          if (wav) setResult((cur) => (cur && cur.log === log ? { ...cur, wav } : cur));
        });
      } catch (e) {
        runRef.current = null;
        setRunError(`Scoring failed: ${errorMessage(e)}`);
        setPhase('idle');
      }
    },
    [browser, calibration, engine],
  );

  const cue = useCallback(async () => {
    const { settings: s, line: l, floorDb: fl } = live.current;
    if (!l || runRef.current) return;
    setRunError(null);
    setResult(null);
    try {
      await engine.context.resume();
      // Fresh detector settings. setDetectorParams does NOT reset the detector state.
      engine.setDetectorParams(detectorFromSettings(s, fl));
      const cueT = engine.context.currentTime;
      const tm = runTiming(cueT, s.bpm, l.duration, beatPhaseS(l, s.bpm));
      const run: Run = {
        line: l,
        lineIndex: idx,
        cueT,
        t0: tm.t0,
        countInStart: tm.countInStart,
        endT: tm.endT,
        frames: [],
        onsets: [],
        // Already holding Speak when cueing counts as pressed at the cue.
        down: holdingRef.current ? cueT : null,
        up: null,
        wavStartT: cueT,
        wav: Promise.resolve(null),
        cancelled: false,
      };
      runRef.current = run;
      setPhase('running');
      run.wavStartT = engine.context.currentTime;
      run.wav = engine.recordWav(tm.totalS).catch(() => null);
      if (s.clicks && calibration.loopbackMs !== null) {
        engine.playClicks(clickSchedule(cueT, tm.countInStart, s.bpm, calibration.loopbackMs));
      }
      // Wait for the tail; onsets reach us a little after they happen.
      while (!run.cancelled && engine.context.currentTime < run.endT + 0.25) await sleepMs(50);
      if (run.cancelled) return;
      setPhase('scoring');
      finish(run);
    } catch (e) {
      runRef.current = null;
      setRunError(errorMessage(e));
      setPhase('idle');
    }
  }, [engine, idx, calibration.loopbackMs, finish]);

  const cancel = () => {
    if (runRef.current) runRef.current.cancelled = true;
    runRef.current = null;
    setPhase('idle');
  };

  const onPress = (perfMs: number) => {
    holdingRef.current = true;
    const t = engine.perfToAudioTime(perfMs);
    const r = runRef.current;
    if (r && r.down === null && t >= r.cueT) r.down = t;
  };
  const onRelease = (perfMs: number) => {
    holdingRef.current = false;
    const t = engine.perfToAudioTime(perfMs);
    const r = runRef.current;
    if (r && r.down !== null && t >= r.down) r.up = t;
  };

  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => {
      const { settings: s, line: l, floorDb: fl } = live.current;
      const r = runRef.current;
      drawStage(g, w, h, {
        now: engine.context.currentTime,
        line: l,
        t0: r ? r.t0 : null,
        countInStart: r ? r.countInStart : 0,
        bpm: s.bpm,
        mode: s.promptMode,
        ghost: s.ghost,
        levelDb: levelRef.current,
        floorDb: fl,
        voicedDb: fl + s.voicedAboveFloorDb,
        holding: holdingRef.current,
      });
    },
    [engine],
  );

  const go = (delta: number) => {
    if (lines.length === 0) return;
    setLineIndex((i) => (Math.min(i, lines.length - 1) + delta + lines.length) % lines.length);
    setResult(null);
    setPhase('idle');
  };

  const exportSession = () => {
    downloadBlob(
      jsonBlob(buildSessionExport(takesRef.current)),
      sessionFilename(browser, new Date()),
    );
  };

  const busy = phase === 'running' || phase === 'scoring';
  const err = chart.error ?? runError;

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

      <div className="m0-stage">
        <CanvasView className="m0-canvas" animate draw={draw} label="Stage" />
        {err && <p className="summary m0-error m0-stage-error">{err}</p>}
        {phase === 'results' && result && (
          <ResultsPanel
            result={result}
            takeCount={takeCount}
            onRetry={() => {
              setResult(null);
              setPhase('idle');
              void cue();
            }}
            onNext={() => go(1)}
            onExportSession={exportSession}
          />
        )}
      </div>

      {phase !== 'results' && (
        <div className="m0-controls">
          <SpeakButton onPress={onPress} onRelease={onRelease} keyboardEnabled={!drawer} />
          <button
            className="m0-cue"
            disabled={!line || phase === 'scoring'}
            onClick={() => (phase === 'running' ? cancel() : void cue())}
          >
            {phase === 'running' ? 'Stop' : 'Cue'}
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
