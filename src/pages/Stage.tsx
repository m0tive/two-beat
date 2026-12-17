import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router';
import type { HeadLook } from '../stage/puppetSim.ts';
import { StageRenderer } from '../stage/StageRenderer.ts';
import {
  createStageSim,
  cycleSelected,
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

const LOOKS: HeadLook[] = ['auto', 'left', 'right'];

/**
 * M1 prototype: a back-garden cardboard stage seen by a phone-sized camera. Tap your puppet to
 * zoom in, drag it to place it, drag a hand or foot to pin it, tap a pinned limb to let go.
 */
export default function Stage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);
  const simRef = useRef<StageSim | null>(null);

  const [selected, setSelected] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [debug, setDebug] = useState(false);
  const [look, setLook] = useState<HeadLook>('auto');
  const [error, setError] = useState<string | null>(null);

  useNoTouchGestures(rootRef, { blockTaps: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    const view = viewRef.current;
    if (!canvas || !view) return;
    const sim = createStageSim();
    simRef.current = sim;
    sim.onSelect = setSelected;
    sim.onMode = setZoomed;
    (window as unknown as { __twoBeatStage?: StageSim }).__twoBeatStage = sim;
    let renderer: StageRenderer;
    try {
      renderer = new StageRenderer(canvas, sim);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'WebGL is not available';
      queueMicrotask(() => setError(msg));
      return;
    }
    const fit = () => {
      const r = view.getBoundingClientRect();
      renderer.resize(r.width, r.height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(view);

    let raf = 0;
    let last = performance.now();
    let frames = 0;
    let acc = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      last = now;
      stepSim(sim, dt);
      renderer.render();
      frames++;
      acc += dt;
      if (acc >= 0.5) {
        if (fpsRef.current) {
          fpsRef.current.textContent = `${Math.round(frames / acc)} fps · ${renderer.drawCalls} draws`;
        }
        frames = 0;
        acc = 0;
      }
    };
    raf = requestAnimationFrame(loop);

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
      setError('The graphics context was lost. Reload the page.');
    };
    canvas.addEventListener('webglcontextlost', onLost);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      canvas.removeEventListener('webglcontextlost', onLost);
      renderer.dispose();
      simRef.current = null;
      delete (window as unknown as { __twoBeatStage?: StageSim }).__twoBeatStage;
    };
  }, []);

  // Pointer handling on the stage itself. pointercancel is a release, never a tap.
  const local = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    const sim = simRef.current;
    if (!sim) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    pointerDown(sim, e.pointerId, p.x, p.y, e.timeStamp);
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const sim = simRef.current;
    if (!sim) return;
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
        <canvas
          ref={canvasRef}
          className="stage-canvas"
          aria-label="Cardboard stage with two puppets"
        />
        <Link className="stage-chip stage-back" to="/" onPointerDown={stop}>
          Back
        </Link>
        <button
          type="button"
          className="stage-chip stage-debug-toggle"
          aria-expanded={debug}
          onPointerDown={stop}
          onClick={() => setDebug((d) => !d)}
        >
          Debug
        </button>
        {zoomed ? (
          <button
            type="button"
            className="stage-chip stage-wide"
            onPointerDown={stop}
            onClick={() => simRef.current && setWide(simRef.current)}
          >
            Wide
          </button>
        ) : (
          <p className="stage-hint">tap your puppet</p>
        )}
        {debug && (
          <div className="stage-debug" onPointerDown={stop}>
            <div className="stage-debug-row">
              <span ref={fpsRef}>- fps</span>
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
        {error && <p className="stage-error">{error}</p>}
      </div>
      <button type="button" className="stage-speak" disabled onPointerDown={stop}>
        Speak
        <small>coming in M2</small>
      </button>
    </div>
  );
}
