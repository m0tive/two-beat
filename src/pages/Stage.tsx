import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router';
import { live } from '../stage/liveCounters.ts';
import type { HeadLook } from '../stage/puppetSim.ts';
import { StageRenderer } from '../stage/StageRenderer.ts';
import { BUILD, builtText } from '../build.ts';
import { buildDiagnostics } from '../stage/diagnostics.ts';
import { loadFonts } from '../stage/fonts.ts';
import { readGlOptions } from '../stage/glOptions.ts';
import { GROUP_BLURB, GROUP_LABEL, GROUPS, type GroupId } from '../stage/loadPlan.ts';
import { bakeSummary, glSummary, groupSummary, summary } from '../stage/startupPerf.ts';
import {
  createStageSim,
  cycleSelected,
  lookWheel,
  pointerCancel,
  pointerDown,
  pointerMove,
  pointerUp,
  PUPPET_NAMES,
  resetPoses,
  selectPuppet,
  setWide,
  stepSim,
  type StageSim,
} from '../stage/stageSim.ts';
import { useNoTouchGestures } from '../ui/useNoTouchGestures.ts';

function glRenderer(r: StageRenderer | null): string {
  try {
    const g = r?.renderer.getContext();
    const x = g?.getExtension('WEBGL_debug_renderer_info');
    return g ? String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : 'none';
  } catch {
    return 'n/a';
  }
}

function describeFailure(
  what: string,
  e: unknown,
  r: StageRenderer | null,
  diag: NonNullable<StageSim['diag']>,
): string {
  const gl = glRenderer(r);
  return [
    `build: ${BUILD.commit} ${BUILD.builtAt}`,
    `what: ${what}`,
    `error: ${e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ''}` : typeof e === 'string' ? e : 'n/a'}`,
    `browser: ${navigator.userAgent}`,
    `gl: ${gl}`,
    `dpr: ${window.devicePixelRatio} view: ${innerWidth}x${innerHeight}`,
    `progress: ${diag.progress.done}/${diag.progress.total}`,
    `failures: ${diag.failures.join('; ') || 'none'}`,
    `errors: ${diag.errors.join('; ')}`,
    r ? summary(r.perf) : '',
    r ? bakeSummary(r.perf) : '',
    r ? glSummary(r.perf) : '',
  ].join('\n');
}

function copyText(text: string) {
  const fallback = () => {
    const t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try {
      document.execCommand('copy');
    } catch {
      /* the textarea above is selectable by hand */
    }
    t.remove();
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(fallback);
  else fallback();
}

const LOOKS: HeadLook[] = ['auto', 'left', 'right'];

/**
 * M1 prototype: a back-garden cardboard stage seen by a phone-sized camera. Tap your puppet to
 * zoom in, drag it to place it, drag a hand or foot to pin it, tap a pinned limb to let go.
 */
export default function Stage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  /** Stops everything the stage runs (idempotent). Back calls it on press, before navigating. */
  const teardownRef = useRef<(() => void) | null>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);
  const simRef = useRef<StageSim | null>(null);

  const [selected, setSelected] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  /** The player has selected a puppet at least once this visit: the tap prompt is done. */
  const [picked, setPicked] = useState(false);
  const [debug, setDebug] = useState(false);
  /** Debug toggle for the placeholder spoken line. */
  const [showLine, setShowLine] = useState(true);
  const [look, setLook] = useState<HeadLook>('auto');
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [ready, setReady] = useState(false);
  const [fontsDone, setFontsDone] = useState(false);
  const [slow, setSlow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, group: 'box' as GroupId | null });
  const [perfLine, setPerfLine] = useState('startup: ...');
  const [groupLine, setGroupLine] = useState('');
  const [bakeLine, setBakeLine] = useState('');
  const [glLine, setGlLine] = useState('');
  const rendererRef = useRef<StageRenderer | null>(null);
  const fpsText = useRef('n/a');

  useNoTouchGestures(rootRef, { blockTaps: false });

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    // The canvas belongs to this effect run, so its WebGL context can be released for good when
    // the run ends (a canvas React keeps would stay lost across a StrictMode remount).
    const canvas = document.createElement('canvas');
    canvas.className = 'stage-canvas';
    canvas.setAttribute('aria-label', 'Cardboard box stage with puppets');
    view.prepend(canvas);
    const abort = new AbortController();
    const sim = createStageSim();
    simRef.current = sim;
    sim.onSelect = setSelected;
    sim.onMode = (z) => {
      setZoomed(z);
      if (z) setPicked(true);
    };
    const diag: NonNullable<StageSim['diag']> = {
      perf: null,
      progress: { done: 0, total: 0 },
      failures: [],
      errors: [],
    };
    sim.diag = diag;
    (window as unknown as { __twoBeatStage?: StageSim }).__twoBeatStage = sim;
    let raf = 0;
    let loopLive = false;
    let renderer: StageRenderer | null = null;
    let dead = false;
    const stopLoop = () => {
      cancelAnimationFrame(raf);
      if (loopLive) {
        loopLive = false;
        live().loops--;
      }
    };
    // Anything that goes wrong becomes a visible card, never a silent black screen.
    const fail = (what: string, e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      diag.errors.push(`${what}: ${msg}`);
      if (dead) return;
      dead = true;
      stopLoop();
      setDetails(describeFailure(what, e, renderer, diag));
      setError(msg || what);
    };
    const onWinError = (ev: ErrorEvent) => fail('uncaught error', ev.error ?? ev.message);
    const onRejection = (ev: PromiseRejectionEvent) => fail('unhandled rejection', ev.reason);
    window.addEventListener('error', onWinError);
    window.addEventListener('unhandledrejection', onRejection);
    try {
      renderer = new StageRenderer(canvas, sim, readGlOptions());
    } catch (e) {
      fail('could not start WebGL', e);
      const cleanup = () => {
        window.removeEventListener('error', onWinError);
        window.removeEventListener('unhandledrejection', onRejection);
        canvas.remove();
        simRef.current = null;
      };
      teardownRef.current = cleanup;
      return cleanup;
    }
    const rd = renderer;
    rendererRef.current = rd;
    diag.perf = rd.perf;
    diag.failures = rd.failures;
    diag.progress = rd.progress;
    rd.onSlow = (msg) => diag.errors.push(msg);
    rd.onProgress = (p) => {
      if (dead) return;
      setProgress({ done: p.done, total: p.total, group: rd.currentGroup });
      setReady(rd.ready);
      setPerfLine(summary(rd.perf));
      setGroupLine(groupSummary(rd.perf, GROUP_LABEL, GROUPS));
      setBakeLine(bakeSummary(rd.perf));
      setGlLine(glSummary(rd.perf));
      if (rd.failures.length) setDetails(describeFailure('texture failures', null, rd, diag));
    };
    // Fonts first (short timeout), painting meanwhile; nothing is shown until the fonts are in.
    const fonts = loadFonts(undefined, undefined, abort.signal).then((r) => {
      if (dead) return;
      rd.perf.fonts = r;
      setFontsDone(true);
    });
    rd.start(fonts);
    const slowTimer = window.setTimeout(() => !dead && setSlow(true), 8000);
    const fit = () => {
      const r = view.getBoundingClientRect();
      rd.resize(r.width, r.height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(view);

    let last = performance.now();
    let frames = 0;
    let acc = 0;
    const loop = (now: number) => {
      if (dead) return;
      raf = requestAnimationFrame(loop);
      try {
        const dt = Math.min(0.25, (now - last) / 1000);
        last = now;
        // While loading, only render when a group is being revealed: painting gets the CPU.
        if (!rd.wantsRender(performance.now())) return;
        stepSim(sim, dt);
        rd.render();
        if (!rd.ready) return;
        frames++;
        acc += dt;
        if (acc >= 0.5) {
          fpsText.current = `${Math.round(frames / acc)} fps · ${rd.drawCalls} draws`;
          if (fpsRef.current) fpsRef.current.textContent = fpsText.current;
          frames = 0;
          acc = 0;
        }
      } catch (e) {
        fail('render loop', e);
      }
    };
    loopLive = true;
    live().loops++;
    raf = requestAnimationFrame(loop);

    // Wheel and trackpad pinch (ctrl+wheel) look around in the wide shot. Not passive: the browser
    // must not zoom the page.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!rd.ready) return;
      const r = view.getBoundingClientRect();
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1;
      lookWheel(sim, e.deltaY * px * (e.ctrlKey ? 3 : 1), e.clientX - r.left, e.clientY - r.top);
    };
    view.addEventListener('wheel', onWheel, { passive: false });

    const keys = (down: boolean) => (e: KeyboardEvent) => {
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const dir = k === 'ArrowLeft' ? -1 : 1;
        if (down) sim.keyX = dir;
        else if (sim.keyX === dir) sim.keyX = 0;
        e.preventDefault();
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        const dir = k === 'ArrowUp' ? 1 : -1;
        if (down) sim.keyY = dir;
        else if (sim.keyY === dir) sim.keyY = 0;
        e.preventDefault();
      } else if (down && !e.repeat && (k === ' ' || k === 'Tab')) {
        cycleSelected(sim);
        e.preventDefault();
      } else if (down && !e.repeat && (k === 'Escape' || k === 'w')) {
        setWide(sim);
      } else if (down && !e.repeat && k === 'r') {
        resetPoses(sim);
      }
    };
    const kd = keys(true);
    const ku = keys(false);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    const onLost = (e: Event) => {
      e.preventDefault();
      fail('webglcontextlost', new Error('The graphics context was lost. Reload the page.'));
    };
    canvas.addEventListener('webglcontextlost', onLost);

    // One teardown for Back, unmount, the browser back gesture and errors: stop the paint queue,
    // the font wait and the render loop; drop listeners; free every GPU resource. Idempotent.
    let torn = false;
    const teardown = () => {
      if (torn) return;
      torn = true;
      dead = true;
      abort.abort();
      window.clearTimeout(slowTimer);
      stopLoop();
      window.removeEventListener('error', onWinError);
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('popstate', teardown);
      ro.disconnect();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      view.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onLost);
      rd.dispose();
      canvas.remove();
      rendererRef.current = null;
      simRef.current = null;
      if ((window as unknown as { __twoBeatStage?: StageSim }).__twoBeatStage === sim)
        delete (window as unknown as { __twoBeatStage?: StageSim }).__twoBeatStage;
      if (teardownRef.current === teardown) teardownRef.current = null;
    };
    teardownRef.current = teardown;
    // The browser back gesture changes the history before React has re-rendered: stop right then.
    window.addEventListener('popstate', teardown);
    return teardown;
  }, []);

  // Pointer handling on the stage itself. pointercancel is a release, never a tap.
  const local = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    const sim = simRef.current;
    if (!sim || !rendererRef.current?.ready) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    pointerDown(sim, e.pointerId, p.x, p.y, e.timeStamp);
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const sim = simRef.current;
    if (!sim || !rendererRef.current?.ready) return;
    const p = local(e);
    pointerMove(sim, e.pointerId, p.x, p.y);
  };
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    const sim = simRef.current;
    if (sim) pointerUp(sim, e.pointerId, e.timeStamp);
  };
  const cancel = (e: ReactPointerEvent<HTMLElement>) => {
    const sim = simRef.current;
    if (sim) pointerCancel(sim, e.pointerId);
  };
  const stop = (e: ReactPointerEvent<HTMLElement>) => e.stopPropagation();

  const copyDiagnostics = () => {
    const rd = rendererRef.current;
    const sim = simRef.current;
    if (!rd || !sim?.diag?.perf) return;
    const d = buildDiagnostics({
      build: BUILD,
      ua: navigator.userAgent,
      gl: glRenderer(rd),
      dpr: window.devicePixelRatio,
      pixelRatio: rd.pixelRatio,
      view: { w: innerWidth, h: innerHeight },
      fps: fpsText.current,
      drawCalls: rd.drawCalls,
      programs: rd.renderer.info.programs?.length ?? 0,
      perf: sim.diag.perf,
      progress: sim.diag.progress,
      failures: sim.diag.failures,
      errors: sim.diag.errors,
    });
    copyText(JSON.stringify(d, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const chooseLook = (l: HeadLook) => {
    const sim = simRef.current;
    if (sim) sim.headLook = l;
    setLook(l);
  };

  return (
    <div className="stage-page" ref={rootRef}>
      <title>Stage prototype (M1) | Two Beat</title>
      <div
        className="stage-view"
        ref={viewRef}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        {/* Back is there from the first frame, above the loader, and stops everything on press. */}
        <Link
          className="stage-chip stage-back"
          to="/"
          onPointerDown={stop}
          onClick={() => teardownRef.current?.()}
        >
          Back
        </Link>
        {ready && (
          <button
            type="button"
            className="stage-chip stage-debug-toggle"
            aria-expanded={debug}
            onPointerDown={stop}
            onClick={() => setDebug((d) => !d)}
          >
            Debug
          </button>
        )}
        {!ready ? null : zoomed ? (
          <button
            type="button"
            className="stage-chip stage-wide"
            onPointerDown={stop}
            onClick={() => simRef.current && setWide(simRef.current)}
          >
            Wide
          </button>
        ) : (
          !picked && <p className="stage-hint">tap your puppet</p>
        )}
        {/* placeholder until M2: the spoken-line prompt, to judge its placement in the zoomed shot */}
        {ready && showLine && (
          <p className={`stage-line${zoomed ? ' shown' : ''}`} aria-hidden={!zoomed}>
            To be, or not to be
          </p>
        )}
        {ready && debug && (
          <div className="stage-debug" onPointerDown={stop}>
            <div className="stage-debug-row">
              <span>
                Build {BUILD.commit} · {builtText(BUILD.builtAt)}
              </span>
            </div>
            <div className="stage-debug-row">
              <span ref={fpsRef}>- fps</span>
            </div>
            <div className="stage-debug-row">
              <span>{groupLine}</span>
            </div>
            <div className="stage-debug-row">
              <span>{bakeLine}</span>
            </div>
            <div className="stage-debug-row">
              <span>{glLine}</span>
            </div>
            <div className="stage-debug-row">
              <span>{perfLine}</span>
            </div>
            <div className="stage-debug-row">
              <button type="button" onClick={copyDiagnostics}>
                {copied ? 'Copied' : 'Copy details'}
              </button>
            </div>
            <div className="stage-debug-row">
              {PUPPET_NAMES.map((n, i) => (
                <button
                  type="button"
                  key={n}
                  className={selected === i && zoomed ? 'chosen' : ''}
                  onClick={() => simRef.current && selectPuppet(simRef.current, i)}
                >
                  Zoom {n}
                </button>
              ))}
              <button
                type="button"
                className={zoomed ? '' : 'chosen'}
                onClick={() => simRef.current && setWide(simRef.current)}
              >
                Wide
              </button>
            </div>
            <div className="stage-debug-row">
              <span>Placeholder line:</span>
              <button
                type="button"
                className={showLine ? 'chosen' : ''}
                onClick={() => setShowLine((v) => !v)}
              >
                {showLine ? 'On' : 'Off'}
              </button>
            </div>
            <div className="stage-debug-row">
              <span>Head look:</span>
              {LOOKS.map((l) => (
                <button
                  type="button"
                  key={l}
                  className={look === l ? 'chosen' : ''}
                  onClick={() => chooseLook(l)}
                >
                  {l}
                </button>
              ))}
            </div>
            <div className="stage-debug-row">
              <button type="button" onClick={() => simRef.current && resetPoses(simRef.current)}>
                Reset poses and holds
              </button>
            </div>
          </div>
        )}
        {!ready && !error && (
          <div className="stage-loader" role="status" aria-live="polite">
            {!fontsDone ? (
              <span className="stage-spinner" aria-label="Loading" />
            ) : (
              <div className="stage-loader-card">
                <strong>
                  <span className="stage-spinner stage-spinner-small" aria-hidden="true" />
                  Setting the stage…
                </strong>
                <span className="stage-loader-blurb">
                  {progress.group ? GROUP_BLURB[progress.group] : ''}
                </span>
                <div
                  className="stage-loading-bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round((progress.done / Math.max(1, progress.total)) * 100)}
                >
                  <i style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
                </div>
                {slow && (
                  <button type="button" onPointerDown={stop} onClick={copyDiagnostics}>
                    {copied ? 'Copied' : 'Copy details'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {error && (
          <div className="stage-error" role="alert">
            <strong>The stage could not start</strong>
            <p>{error}</p>
            <textarea readOnly value={details} rows={5} onPointerDown={stop} />
            <button type="button" onPointerDown={stop} onClick={() => copyText(details)}>
              Copy details
            </button>
          </div>
        )}
      </div>
      {ready && (
        <button type="button" className="stage-speak" disabled onPointerDown={stop}>
          Speak
          <small>coming in M2</small>
        </button>
      )}
    </div>
  );
}
