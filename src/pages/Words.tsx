// A test page for the word check (#/words), linked from nowhere in the game: does the small speech
// model load on a phone, how long does it take, does the stage stutter, and is it right?
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { AudioEngine } from '../audio/api.ts';
import { isReleasedDuringStart } from '../audio/micState.ts';
import { decodeWav } from '../audio/wav.ts';
import { BUILD } from '../build.ts';
import { HAMLET } from '../m0/chart.ts';
import { SpeakButton } from '../m0/ui/SpeakButton.tsx';
import { micErrorShort } from '../mic/advice.ts';
import { getEngine, preloadEngine, useMicState } from '../mic/engine.ts';
import { MicResumePrompt } from '../mic/MicResumePrompt.tsx';
import { browserName } from '../mic/util.ts';
import { randomLines } from '../play/randomText.ts';
import { canShareText, copyText, downloadText, shareText } from '../report/actions.ts';
import { frameStats, type Frame } from '../words/frameStats.ts';
import { DOWNLOAD_GZIP_MB, DOWNLOAD_RAW_MB } from '../words/manifest.ts';
import { Recogniser } from '../words/recogniser.ts';
import {
  LABEL_TEXT,
  LABELS,
  tally,
  type Go,
  type Label,
  type WordsReport,
} from '../words/report.ts';
import { compare, lettersAlike } from '../words/textRule.ts';
import type { StageInfo } from '../words/WordsStage.tsx';
import '../words/words.css';

// Lazy: three.js only downloads if the stage is asked for.
const WordsStage = lazy(() => import('../words/WordsStage.tsx'));

const HAMLET_LINES = HAMLET.lines.slice(0, 8).map((l) => l.text);
const MAX_HOLD_S = 15;
/** Shorter than this is a slip of the finger. */
const MIN_HOLD_S = 0.3;
/** How long the frames are watched before a go and after its check, ms. */
const WATCH_MS = 2000;
/** Left in the tab's storage while busy: if it is still there next time, the page was killed. */
const CRUMB = 'two-beat-words-busy';

function crumb(doing: 'loading' | 'checking' | null) {
  try {
    if (doing) sessionStorage.setItem(CRUMB, doing);
    else sessionStorage.removeItem(CRUMB);
  } catch {
    /* storage refused */
  }
}

function lastCrash(): string | null {
  try {
    const doing = sessionStorage.getItem(CRUMB);
    return doing
      ? `Last time, the page closed while it was ${doing}. The phone may have run out of memory.`
      : null;
  } catch {
    return null;
  }
}

const jsHeap = () =>
  (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null;
const mb = (bytes: number | null) => (bytes === null ? 'n/a' : `${(bytes / 1e6).toFixed(1)} MB`);
const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Phase =
  | { at: 'intro' }
  | { at: 'loading'; loaded: number | null; total: number | null }
  | { at: 'ready' };

export default function Words() {
  const [phase, setPhase] = useState<Phase>({ at: 'intro' });
  const [error, setError] = useState<string | null>(null);
  const [crashed] = useState(lastCrash);
  const errors = useRef<string[]>(crashed ? [crashed] : []);
  const [load, setLoad] = useState<WordsReport['load']>(null);
  const [recogniser] = useState(() => new Recogniser());

  const [source, setSource] = useState<'hamlet' | 'random'>('hamlet');
  const [made, setMade] = useState(() => randomLines().map((l) => l.text));
  const [index, setIndex] = useState(0);
  const lines = source === 'hamlet' ? HAMLET_LINES : made;
  const line = lines[index] ?? '';

  const [stageOn, setStageOn] = useState(false);
  const [stage, setStage] = useState<StageInfo | null>(null);
  const lineCard = useRef<HTMLElement>(null);
  // The line, the stage and the Speak bar in one screen.
  useEffect(() => {
    if (stage) lineCard.current?.scrollIntoView({ block: 'start' });
  }, [stage]);
  const [step, setStep] = useState<'idle' | 'holding' | 'checking'>('idle');
  const [note, setNote] = useState<string | null>(null);
  const [goes, setGoes] = useState<Go[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const micState = useMicState(engine);
  const micInfo = useRef<WordsReport['mic']>(null);
  const hold = useRef<{
    at: number;
    line: string;
    stage: boolean;
    recording: ReturnType<AudioEngine['startRecording']>;
  } | null>(null);
  const busy = useRef(false);
  const gone = useRef(false);
  const frames = useRef<Frame[]>([]);
  /** Ends the watch on the frames after the last go. */
  const finishWatch = useRef<(() => void) | null>(null);

  const fail = useCallback((text: string) => {
    errors.current.push(text);
    setError(text);
  }, []);

  useEffect(() => {
    gone.current = false;
    preloadEngine();
    const leaving = () => crumb(null);
    window.addEventListener('pagehide', leaving);
    let raf = 0;
    let last = performance.now();
    const tick = () => {
      const at = performance.now();
      frames.current.push({ at, ms: at - last });
      if (frames.current.length > 6000) frames.current.splice(0, 1000);
      last = at;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // A hidden page draws nothing: that gap is not a stutter.
    const shown = () => (last = performance.now());
    document.addEventListener('visibilitychange', shown);
    return () => {
      gone.current = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', shown);
      window.removeEventListener('pagehide', leaving);
      finishWatch.current = null;
      recogniser.dispose(); // gives the model's memory back
      crumb(null);
    };
  }, [recogniser]);

  // Leaving the page: the mic goes off.
  useEffect(() => () => engine?.stop(), [engine]);

  const startLoad = async () => {
    setError(null);
    setPhase({ at: 'loading', loaded: 0, total: null });
    crumb('loading');
    const jsHeapBefore = jsHeap();
    try {
      const times = await recogniser.load((loaded, total) =>
        setPhase({ at: 'loading', loaded, total }),
      );
      setLoad({ ...times, jsHeapBefore, jsHeapAfter: jsHeap() });
      setPhase({ at: 'ready' });
    } catch (e) {
      if (gone.current) return;
      fail(`Loading failed: ${message(e)}`);
      setPhase({ at: 'intro' });
    }
    crumb(null);
  };

  const openMic = async () => {
    setError(null);
    let e: AudioEngine | null = null;
    try {
      e = await getEngine();
      if (gone.current) return;
      setEngine(e);
      const r = await e.start();
      if (gone.current) return e.stop();
      // The settings without the device's name or ids.
      const { echoCancellation, noiseSuppression, autoGainControl, sampleRate } = r.settings;
      micInfo.current = {
        contextSampleRate: r.contextSampleRate,
        sampleRate,
        echoCancellation,
        noiseSuppression,
        autoGainControl,
      };
    } catch (err) {
      if (isReleasedDuringStart(err) || e?.state === 'released') return;
      e?.stop();
      fail(micErrorShort(err, navigator.userAgent));
    }
  };

  const press = () => {
    // A go before the stage is painted would measure the painting.
    if (busy.current || (stageOn && !stage)) return;
    if (!engine || engine.state !== 'live') return void openMic();
    finishWatch.current?.();
    busy.current = true;
    setNote(null);
    setError(null);
    setStep('holding');
    const recording = engine.startRecording({ maxSeconds: MAX_HOLD_S });
    recording.catch(() => undefined); // reported on release
    hold.current = { at: performance.now(), line, stage: stageOn, recording };
  };

  const release = async () => {
    const held = hold.current;
    if (!held || !engine) return;
    hold.current = null;
    const releasedAt = performance.now();
    setStep('checking');
    try {
      const wav = await (await held.recording).stop();
      if (engine.state !== 'live' || document.visibilityState === 'hidden') {
        setNote('The page was hidden, so that go was thrown away.');
        return;
      }
      const audio = decodeWav(await wav.arrayBuffer());
      const audioSeconds = audio ? audio.samples.length / audio.sampleRate : 0;
      if (!audio || audioSeconds < MIN_HOLD_S) {
        setNote('Too short: hold the bar while you speak.');
        return;
      }
      let peak = 0;
      for (const v of audio.samples) peak = Math.max(peak, Math.abs(v));
      crumb('checking');
      // The samples move to the worker; no copy of the audio stays on this side.
      const r = await recogniser.recognise(audio.samples, audio.sampleRate);
      const doneAt = performance.now();
      if (gone.current) return;
      const { alike, pass } = compare(held.line, r.text);
      const n = (goes.at(-1)?.n ?? 0) + 1;
      const go: Go = {
        n,
        line: held.line,
        heard: r.text,
        percent: Math.round(alike * 100),
        lettersPercent: Math.round(lettersAlike(held.line, r.text) * 100),
        pass,
        label: null,
        audioSeconds: Math.round(audioSeconds * 100) / 100,
        peak: Math.round(peak * 1000) / 1000,
        featuresMs: Math.round(r.featuresMs),
        modelMs: Math.round(r.modelMs),
        totalMs: Math.round(doneAt - releasedAt),
        stage: held.stage,
        frames: {
          before: frameStats(frames.current, held.at - WATCH_MS, held.at),
          during: frameStats(frames.current, releasedAt, doneAt),
          after: null,
        },
      };
      setGoes((all) => [...all, go]);
      setLoad((l) => l && { ...l, wasmBytes: r.wasmBytes });
      let timer = 0;
      const finish = () => {
        window.clearTimeout(timer);
        finishWatch.current = null;
        const to = Math.min(performance.now(), doneAt + WATCH_MS);
        const after = frameStats(frames.current, doneAt, to);
        setGoes((all) =>
          all.map((g) => (g.n === n ? { ...g, frames: { ...g.frames, after } } : g)),
        );
      };
      finishWatch.current = finish;
      timer = window.setTimeout(() => finishWatch.current === finish && finish(), WATCH_MS);
    } catch (e) {
      if (!gone.current) fail(`The check failed: ${message(e)}`);
    } finally {
      crumb(null);
      busy.current = false;
      setStep('idle');
    }
  };

  const nextLine = () => {
    setNote(null);
    if (index + 1 < lines.length) return setIndex(index + 1);
    if (source === 'random') setMade(randomLines().map((l) => l.text));
    setIndex(0);
  };

  const setLabel = (n: number, label: Label) =>
    setGoes((all) =>
      all.map((g) => (g.n === n ? { ...g, label: g.label === label ? null : label } : g)),
    );

  const report = (): WordsReport => ({
    schemaVersion: 2,
    app: 'two-beat-words',
    buildTime: BUILD.builtAt,
    commit: BUILD.commit,
    createdAt: new Date().toISOString(),
    browser: {
      name: browserName(navigator.userAgent),
      userAgent: navigator.userAgent,
      cores: navigator.hardwareConcurrency,
      deviceMemoryGb: (navigator as { deviceMemory?: number }).deviceMemory ?? null,
      viewport: `${innerWidth}x${innerHeight}`,
      pixelRatio: devicePixelRatio,
      crossOriginIsolated,
    },
    load,
    mic: micInfo.current,
    stage: stageOn ? { ...stage } : null,
    errors: errors.current,
    tally: tally(goes),
    goes,
  });
  const reportText = () => JSON.stringify(report(), null, 2);

  const last = goes.at(-1);
  const score = tally(goes);
  const micOn = micState === 'live';

  return (
    <main className="page words-page">
      <header className="masthead">
        <h1>Word test</h1>
      </header>

      <p>
        <Link to="/">Back to the start</Link>
      </p>

      {phase.at !== 'ready' && (
        <section className="card">
          <p>
            Can your phone tell whether you said the line? Say it properly, in a silly voice, or
            cheat, and see what a small speech model on the phone makes of it.
          </p>
          <p>
            Your voice is kept in memory only until it has been checked, then thrown away. No audio
            is saved or sent anywhere.
          </p>
          <p>
            Loading downloads {DOWNLOAD_GZIP_MB} to {DOWNLOAD_RAW_MB} MB (17 MB unpacked) and may
            use about 250 MB of memory. A second visit should not download it again.
          </p>
          {phase.at === 'intro' ? (
            <button type="button" className="btn big primary" onClick={() => void startLoad()}>
              Load the speech model
            </button>
          ) : phase.loaded === null ? (
            <p role="status">Starting the model… this can take a while.</p>
          ) : (
            <p role="status">
              <progress value={phase.loaded} max={phase.total ?? undefined} />
              Downloading: {mb(phase.loaded)}
              {phase.total ? ` of ${mb(phase.total)}` : ''} unpacked
            </p>
          )}
        </section>
      )}

      {crashed && phase.at !== 'ready' && <p className="words-error">{crashed}</p>}
      {error && phase.at !== 'ready' && (
        <p className="words-error" role="alert">
          {error}
        </p>
      )}

      {phase.at === 'ready' && load && (
        <>
          <p>
            Model loaded in {seconds(load.totalMs)} (files {seconds(load.filesMs)},{' '}
            {load.cachedFiles} of {load.files} kept from before; start {seconds(load.sessionsMs)}).
            Its memory: {mb(load.wasmBytes)}.
          </p>

          <section className="card" ref={lineCard}>
            <p>
              Line {index + 1} of {lines.length}
            </p>
            <p className="words-line">{line}</p>
            <div className="words-row">
              <button type="button" className="btn" onClick={nextLine} disabled={step !== 'idle'}>
                Next line
              </button>
              <button
                type="button"
                className="btn"
                disabled={step !== 'idle'}
                onClick={() => {
                  setSource(source === 'hamlet' ? 'random' : 'hamlet');
                  setIndex(0);
                }}
              >
                {source === 'hamlet' ? 'Use made-up lines' : 'Use Hamlet'}
              </button>
            </div>
            <label className="words-switch">
              <input
                type="checkbox"
                checked={stageOn}
                disabled={step !== 'idle'}
                onChange={(e) => {
                  setStage(null);
                  setStageOn(e.target.checked);
                }}
              />
              Run with the stage
            </label>
          </section>

          {stageOn && (
            <Suspense fallback={<p>Fetching the stage…</p>}>
              <WordsStage speaking={step === 'holding'} onInfo={setStage} onError={fail} />
            </Suspense>
          )}

          <MicResumePrompt engine={engine} />
          {error && (
            <p className="words-error" role="alert">
              {error}
            </p>
          )}
          {note && <p role="status">{note}</p>}
          {step === 'checking' && <p role="status">Checking…</p>}

          {last && step !== 'checking' && (
            <section className="card" aria-live="polite">
              <p className={`words-verdict ${last.pass ? 'pass' : 'fail'}`}>
                {last.pass ? 'Pass' : 'Fail'}: {last.percent}% of sounds alike
              </p>
              <p className="words-heard">Heard: {last.heard ? `“${last.heard}”` : 'nothing'}</p>
              <p>
                Audio {last.audioSeconds} s. Took {seconds(last.totalMs)} (features{' '}
                {last.featuresMs} ms, model {last.modelMs} ms).
                {last.peak < 0.02 ? ' The recording was very quiet.' : ''}
              </p>
              {last.frames.after && (
                <p>
                  Frames, median / worst / over 50 ms. Before {framesText(last.frames.before)};
                  during {framesText(last.frames.during)}; after {framesText(last.frames.after)}.
                </p>
              )}
              <p>What did you do?</p>
              <div className="words-row">
                {LABELS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={`btn${last.label === l ? ' chosen' : ''}`}
                    aria-pressed={last.label === l}
                    onClick={() => setLabel(last.n, l)}
                  >
                    {LABEL_TEXT[l]}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <table className="words-table">
              <thead>
                <tr>
                  <th>You said</th>
                  <th>Goes</th>
                  <th>Passed</th>
                  <th>Failed</th>
                </tr>
              </thead>
              <tbody>
                {score.rows.map((r) => (
                  <tr key={r.label}>
                    <th>{LABEL_TEXT[r.label]}</th>
                    <td>{r.goes}</td>
                    <td>{r.passed}</td>
                    <td>{r.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Honest goes rejected: {score.honestRejected} of {score.honest}. Nonsense caught:{' '}
              {score.nonsenseCaught} of {score.nonsense}.
            </p>
          </section>
        </>
      )}

      {(phase.at === 'ready' || error || crashed) && (
        <section className="card">
          <p>The report holds timings, scores and the words heard. No audio.</p>
          <div className="words-row">
            <button
              type="button"
              className="btn"
              onClick={() =>
                void copyText(reportText()).then((ok) =>
                  setCopied(ok ? 'Copied.' : 'Could not copy: use Download.'),
                )
              }
            >
              Copy report
            </button>
            {canShareText() && (
              <button
                type="button"
                className="btn"
                onClick={() => void shareText('Two Beat word test', reportText())}
              >
                Share
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => downloadText(reportText(), 'words-report.json')}
            >
              Download
            </button>
          </div>
          {copied && <p role="status">{copied}</p>}
        </section>
      )}

      {phase.at === 'ready' && (
        <SpeakButton
          className="play-speak words-speak"
          label={
            stageOn && !stage
              ? 'Painting the stage…'
              : step === 'checking'
                ? 'Checking…'
                : micOn
                  ? 'Hold to speak'
                  : 'Turn on the mic'
          }
          keyboardEnabled={micOn}
          onPress={press}
          onRelease={() => void release()}
        />
      )}
    </main>
  );
}

const framesText = (f: { medianMs: number | null; worstMs: number | null; slow: number }) =>
  `${f.medianMs ?? '-'} / ${f.worstMs ?? '-'} ms / ${f.slow}`;
