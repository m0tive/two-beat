// The game's stage, animated, beside the word check: does the check make it stutter? Zoomed in on
// one puppet, as when a line is spoken. Not to be touched.
import { useEffect, useRef, useState } from 'react';
import { readCast } from '../stage/castOptions.ts';
import { loadFonts } from '../stage/fonts.ts';
import { readGlOptions } from '../stage/glOptions.ts';
import { StageRenderer } from '../stage/StageRenderer.ts';
import { createStageSim, selectPuppet, setSpeaking, stepSim } from '../stage/stageSim.ts';

export interface StageInfo {
  ready: boolean;
  width: number;
  height: number;
  pixelRatio: number;
}

export default function WordsStage({
  speaking,
  onInfo,
  onError,
}: {
  speaking: boolean;
  onInfo: (info: StageInfo) => void;
  onError: (message: string) => void;
}) {
  const viewRef = useRef<HTMLDivElement>(null);
  const speakingRef = useRef(speaking);
  const calls = useRef({ onInfo, onError });
  useEffect(() => {
    speakingRef.current = speaking;
    calls.current = { onInfo, onError };
  });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'stage-canvas';
    canvas.setAttribute('aria-label', 'Cardboard box stage with puppets');
    view.prepend(canvas);
    const abort = new AbortController();
    const sim = createStageSim(undefined, readCast());
    let renderer: StageRenderer;
    try {
      renderer = new StageRenderer(canvas, sim, readGlOptions());
    } catch (e) {
      calls.current.onError(`The stage could not start: ${String(e)}`);
      canvas.remove();
      return;
    }
    let raf = 0;
    let told = false;
    const size = { width: 0, height: 0 };
    renderer.start(
      loadFonts(undefined, undefined, abort.signal).then((r) => {
        renderer.perf.fonts = r;
      }),
    );
    const fit = () => {
      const r = view.getBoundingClientRect();
      size.width = Math.round(r.width);
      size.height = Math.round(r.height);
      renderer.resize(r.width, r.height);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(view);
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (!renderer.wantsRender(performance.now())) return;
      try {
        setSpeaking(sim, speakingRef.current);
        stepSim(sim, dt);
        renderer.render();
      } catch (e) {
        cancelAnimationFrame(raf);
        calls.current.onError(`The stage stopped: ${String(e)}`);
        return;
      }
      if (renderer.ready && !told) {
        told = true;
        selectPuppet(sim, 0);
        setReady(true);
        calls.current.onInfo({ ready: true, ...size, pixelRatio: renderer.pixelRatio });
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      abort.abort();
      watch.disconnect();
      renderer.dispose();
      canvas.remove();
    };
  }, []);

  return (
    <div className="words-stage">
      <div ref={viewRef} className="stage-view" />
      {!ready && <p className="words-stage-wait">Painting the stage…</p>}
    </div>
  );
}
