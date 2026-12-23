import type { AudioEngine, MicSettingsReport } from '../audio/api.ts';
import { reportStore } from '../report/store.ts';
import { getEngine, setMicStarted } from '../mic/engine.ts';
import { micErrorAdvice, micErrorInfo } from '../mic/advice.ts';

/** Records a detailed failed result for a mic start error; rethrows anything that is not one. */
export function reportMicFailure(id: string, e: unknown): void {
  const info = micErrorInfo(e);
  if (!info) throw e;
  const advice = micErrorAdvice(info);
  reportStore.update(id, {
    status: 'fail',
    summary:
      `Failed at ${info.stage}: ${info.name}${info.message ? ` (${info.message})` : ''}. ` +
      `Mic permission was "${info.permissionBefore}" before, "${info.permissionAfter}" after.` +
      (advice ? ` ${advice}` : ''),
    data: { ...info },
  });
}

/** Open the mic for one test. Resolves null (after recording the failure under `id`) if it won't open. */
export async function openMic(
  id: string,
): Promise<{ engine: AudioEngine; report: MicSettingsReport } | null> {
  // getEngine() is already resolved (preloadEngine), so start() still begins inside the tap.
  const engine = await getEngine();
  try {
    const report = await engine.start();
    setMicStarted(engine);
    return { engine, report };
  } catch (e) {
    reportMicFailure(id, e);
    return null;
  }
}

export const INTERRUPTED_SUMMARY =
  'Interrupted: you left the page, so the mic was turned off. Run this test again.';

/**
 * Runs one mic test: opens the mic (from the Run tap), runs `fn`, and always closes the mic again
 * when it finishes, throws or is interrupted. If the page was hidden meanwhile (the engine
 * released the mic) the test is marked interrupted instead of reporting a half measurement.
 */
export async function withMic<T>(
  id: string,
  fn: (engine: AudioEngine, report: MicSettingsReport) => Promise<T>,
): Promise<T | undefined> {
  const opened = await openMic(id);
  if (!opened) return undefined;
  const { engine, report } = opened;
  const interrupted = () => engine.state === 'released';
  try {
    const out = await fn(engine, report);
    if (interrupted()) {
      reportStore.update(id, { status: 'warn', summary: INTERRUPTED_SUMMARY });
      return undefined;
    }
    return out;
  } catch (e) {
    if (interrupted()) {
      reportStore.update(id, { status: 'warn', summary: INTERRUPTED_SUMMARY });
      return undefined;
    }
    throw e;
  } finally {
    engine.stop();
  }
}
