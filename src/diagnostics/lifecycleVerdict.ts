import type { TestStatus } from '../report/store.ts';

/** What the "Switching apps" card saw, for the verdict. Times are ms on performance.now(). */
export interface LifecycleObservation {
  wentHidden: boolean;
  /** The mic track's readyState at the moment the page hid (after the engine's release ran). */
  trackAtHide: string | null;
  /** The engine entered 'released' while the page was hidden. */
  releasedWhileHidden: boolean;
  /** How many times the mic was started again after the release (one tap each). */
  resumeAttempts: number;
  /** Did the last resume attempt end with the mic live? */
  resumed: boolean;
  contextState: string | null;
  trackState: string | null;
  /** Permission state before / after the resume tap (microphone). */
  permissionBefore?: string;
  permissionAfter?: string;
  /** Page became visible -> tap (starting), and tap -> live. */
  visibleToTapMs: number | null;
  tapToLiveMs: number | null;
}

export interface LifecycleVerdict {
  status: TestStatus;
  summary: string;
}

const secs = (ms: number | null) => (ms === null ? '?' : `${(ms / 1000).toFixed(1)} s`);

/**
 * Pass rule: the mic was released while the page was hidden (track ended, so the OS mic indicator
 * goes off), and one tap brought it back live with the audio running. A mic still live after
 * hiding is a privacy and battery problem; needing more than one tap is a warning.
 */
export function judgeLifecycle(o: LifecycleObservation): LifecycleVerdict {
  const perm =
    o.permissionBefore !== undefined || o.permissionAfter !== undefined
      ? ` Permission ${o.permissionBefore ?? '?'} before the tap, ${o.permissionAfter ?? '?'} after.`
      : '';
  if (!o.wentHidden) {
    return { status: 'warn', summary: 'The page was never hidden, so nothing was tested.' };
  }
  if (!o.releasedWhileHidden || o.trackAtHide !== 'ended') {
    return {
      status: 'warn',
      summary: `The mic was not released while the page was hidden (track ${o.trackAtHide ?? 'none'}).${perm}`,
    };
  }
  if (o.resumeAttempts === 0) {
    return {
      status: 'running',
      summary: 'Mic released while hidden. Tap "Turn the mic back on" to finish the test.',
    };
  }
  if (!o.resumed) {
    return {
      status: 'fail',
      summary: `The mic did not come back after the tap (audio ${o.contextState ?? '?'}, mic ${o.trackState ?? 'none'}).${perm}`,
    };
  }
  const live = o.contextState === 'running' && o.trackState === 'live';
  const timing = `Tap came ${secs(o.visibleToTapMs)} after returning; mic live ${secs(o.tapToLiveMs)} later.`;
  if (!live) {
    return {
      status: 'warn',
      summary: `Mic restarted but is not fully live (audio ${o.contextState ?? '?'}, mic ${o.trackState ?? 'none'}). ${timing}${perm}`,
    };
  }
  if (o.resumeAttempts > 1) {
    return {
      status: 'warn',
      summary: `Released while hidden, but it took ${o.resumeAttempts} taps to bring the mic back. ${timing}${perm}`,
    };
  }
  return {
    status: 'pass',
    summary: `Mic released while hidden and back on with one tap. ${timing}${perm}`,
  };
}
