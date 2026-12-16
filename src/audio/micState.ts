/**
 * The mic's lifecycle as a tiny pure state machine, so UIs can tell "released because the page was
 * hidden" from "never started".
 *
 *   off      never started, or stopped on purpose
 *   starting getUserMedia / graph set-up in flight
 *   live     mic open and graph built
 *   released the page was hidden: tracks stopped, graph gone, context suspended. Needs a tap.
 */
export type MicState = 'off' | 'starting' | 'live' | 'released';

export type MicEvent =
  | { type: 'start' }
  | { type: 'started' }
  /** `before` is the state start() began in, so a failed retry from 'released' stays 'released'. */
  | { type: 'failed'; before: MicState }
  | { type: 'release' }
  | { type: 'stop' };

export function micReducer(state: MicState, ev: MicEvent): MicState {
  switch (ev.type) {
    case 'start':
      // Already live: start() is idempotent and must not flicker the UI.
      return state === 'live' ? 'live' : 'starting';
    case 'started':
      return state === 'starting' ? 'live' : state;
    case 'failed':
      // Only a failure of the attempt in flight counts: a release in the meantime wins.
      return state === 'starting' ? (ev.before === 'released' ? 'released' : 'off') : state;
    case 'release':
      return state === 'off' ? 'off' : 'released';
    case 'stop':
      return 'off';
  }
}

/** True when the mic should be shown as paused with a "turn it back on" control. */
export const needsResume = (s: MicState): boolean => s === 'released';

/** Message of the error start() throws when release()/stop() overtook it. */
export const RELEASED_DURING_START = 'Released while starting (the page was hidden)';

/** True for the error above: the page was hidden mid-start, so there is nothing to report. */
export function isReleasedDuringStart(e: unknown): boolean {
  const msg = (e as { info?: { message?: unknown } } | null)?.info?.message;
  return msg === RELEASED_DURING_START;
}
