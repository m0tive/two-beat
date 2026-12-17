import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router';
import type { CameraMode } from '../stage/cameraRig.ts';
import { DragTracker, zoneGain } from '../stage/dragInput.ts';
import { POSE_NAMES, type PoseName } from '../stage/skeleton.ts';
import { StageRenderer } from '../stage/StageRenderer.ts';
import {
  createStageSim,
  PUPPET_NAMES,
  cycleSelected,
  puppetAt,
  selectPuppet,
  setCameraMode,
  setPose,
  setTarget,
  stepSim,
  type StageSim,
} from '../stage/stageSim.ts';
import { useNoTouchGestures } from '../ui/useNoTouchGestures.ts';

const POSE_LABELS: Record<PoseName, string> = {
  idle: 'Idle',
  point: 'Point',
  clutchHeart: 'Clutch heart',
  despair: 'Despair',
};

/** M1 prototype: a cardboard toy-theatre stage with two rod puppets you slide left and right. */
export default function Stage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<StageSim | null>(null);
  const rendererRef = useRef<StageRenderer | null>(null);
  const [tracker] = useState(() => new DragTracker());

  const [selected, setSelected] = useState(0);
  const [debug, setDebug] = useState(false);
  const [camMode, setCamMode] = useState<CameraMode>('follow');
  const [error, setError] = useState<string | null>(null);

  useNoTouchGestures(rootRef, { blockTaps: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    const view = viewRef.current;
    if (!canvas || !view) return;
    const sim = createStageSim();
    simRef.current = sim;
    sim.onSelect = setSelected;
    let renderer: StageRenderer;
    try {
      renderer = new StageRenderer(canvas, sim);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'WebGL is not available';
      queueMicrotask(() => setError(msg));
      return;
    }
    rendererRef.current = renderer;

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
    let lastMark = '';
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
      const label = renderer.markLabel();
      if (label !== lastMark) {
        lastMark = label;
        if (markRef.current) markRef.current.textContent = label;
      }
    };
    raf = requestAnimationFrame(loop);

    const keys = (down: boolean) => (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        if (down) sim.keyDir = dir;
        else if (sim.keyDir === dir) sim.keyDir = 0;
        e.preventDefault();
      } else if (down && !e.repeat && (e.key === ' ' || e.key === 'Tab')) {
        cycleSelected(sim);
        e.preventDefault();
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
      rendererRef.current = null;
      simRef.current = null;
    };
  }, []);

  // Pointer handling: a drag in the thumb zone slides the selected puppet; a drag on a puppet
  // selects and slides it. pointercancel is a release, never a tap.
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    const source = e.currentTarget.dataset.source === 'zone' ? 'zone' : 'stage';
    const sim = simRef.current;
    const renderer = rendererRef.current;
    if (!sim || !renderer) return;
    let puppet = sim.selected;
    let gain: number;
    if (source === 'stage') {
      const at = renderer.pick(e.clientX, e.clientY);
      puppet = puppetAt(sim, at.x, at.y);
      if (puppet < 0) return;
      selectPuppet(sim, puppet);
      gain = renderer.unitsPerPixel();
    } else {
      gain = zoneGain(e.currentTarget.getBoundingClientRect().width);
    }
    const p = sim.puppets[puppet];
    if (!p) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    tracker.start({
      pointerId: e.pointerId,
      source,
      puppet,
      startX: e.clientX,
      startY: e.clientY,
      startT: e.timeStamp,
      startTarget: p.targetX,
      gain,
    });
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const r = tracker.move(e.pointerId, e.clientX, e.clientY);
    if (r && simRef.current) setTarget(simRef.current, r.puppet, r.targetX);
  };
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    const r = tracker.end(e.pointerId, e.timeStamp);
    if (r?.tap && r.drag.source === 'zone' && simRef.current) cycleSelected(simRef.current);
  };
  const cancel = (e: ReactPointerEvent<HTMLElement>) => tracker.cancel(e.pointerId);

  const choosePose = (pose: PoseName) => {
    const sim = simRef.current;
    if (sim) setPose(sim, sim.selected, pose);
  };
  const chooseCamera = (mode: CameraMode) => {
    const sim = simRef.current;
    if (sim) setCameraMode(sim, mode);
    setCamMode(mode);
  };

  return (
    <div className="stage-page" ref={rootRef}>
      <title>Stage prototype (M1) | Two Beat</title>
      <div
        className="stage-view"
        ref={viewRef}
        data-source="stage"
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
        <Link className="stage-chip stage-back" to="/" onPointerDown={(e) => e.stopPropagation()}>
          Back
        </Link>
        <button
          type="button"
          className="stage-chip stage-debug-toggle"
          aria-expanded={debug}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setDebug((d) => !d)}
        >
          Debug
        </button>
        {debug && (
          <div className="stage-debug" onPointerDown={(e) => e.stopPropagation()}>
            <div className="stage-debug-row">
              <span ref={fpsRef}>- fps</span>
            </div>
            <div className="stage-debug-row">
              {PUPPET_NAMES.map((n, i) => (
                <button
                  type="button"
                  key={n}
                  className={selected === i ? 'chosen' : ''}
                  onClick={() => simRef.current && selectPuppet(simRef.current, i)}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="stage-debug-row">
              {POSE_NAMES.map((n) => (
                <button type="button" key={n} onClick={() => choosePose(n)}>
                  {POSE_LABELS[n]}
                </button>
              ))}
            </div>
            <div className="stage-debug-row">
              {(['follow', 'wide'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  className={camMode === m ? 'chosen' : ''}
                  onClick={() => chooseCamera(m)}
                >
                  {m === 'follow' ? 'Follow camera' : 'Wide camera'}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="stage-mark-badge" ref={markRef} aria-live="polite" />
        {error && <p className="stage-error">{error}</p>}
      </div>
      <div className="stage-thumbs">
        <button type="button" className="stage-speak" disabled>
          Speak
          <small>coming in M2</small>
        </button>
        <div
          className="stage-zone"
          ref={zoneRef}
          data-source="zone"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
        >
          <strong>{PUPPET_NAMES[selected] ?? ''}</strong>
          <span>slide to move</span>
          <small>tap to switch puppet</small>
        </div>
      </div>
    </div>
  );
}
