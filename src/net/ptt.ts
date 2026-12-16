/**
 * Push-to-talk as a pure state machine, so the rules are testable without a microphone.
 *
 * Rules (DESIGN.md section 8):
 *  - While held: the mic is sent and everything incoming is muted locally.
 *  - While not held: nothing is sent and incoming audio plays.
 *  - 'open-on-press': the mic exists only while used (getUserMedia on press, stopped on release).
 *  - 'keep-open': the first press opens it and it stays open (track.enabled is toggled), until the
 *    page is hidden or the strategy is changed.
 *  - Hiding the page always closes the mic and ends any hold.
 */

export type PttStrategy = 'open-on-press' | 'keep-open';

export type PttPhase = 'idle' | 'acquiring' | 'live';

export interface PttState {
  strategy: PttStrategy;
  held: boolean;
  phase: PttPhase;
  /** Mic audio is going to the other phone. */
  sending: boolean;
  /** Incoming audio is silenced because we are talking. */
  muteIncoming: boolean;
  /** Id of the latest press (0 = none yet). */
  pressId: number;
  /** Id handed to the mic request in flight. */
  acquireId: number;
  error: string | null;
}

export type PttEvent =
  | { type: 'press' }
  | { type: 'release' }
  | { type: 'micReady'; acquireId: number }
  | { type: 'micFailed'; acquireId: number; error: string }
  | { type: 'hidden' }
  | { type: 'strategy'; strategy: PttStrategy };

export type PttCmd =
  | { type: 'openMic'; acquireId: number }
  | { type: 'closeMic' }
  | { type: 'send'; on: boolean; pressId: number }
  | { type: 'muteIncoming'; on: boolean }
  | { type: 'announce'; talking: boolean; pressId: number };

export interface PttStep {
  state: PttState;
  cmds: PttCmd[];
}

export const initialPtt = (strategy: PttStrategy = 'open-on-press'): PttState => ({
  strategy,
  held: false,
  phase: 'idle',
  sending: false,
  muteIncoming: false,
  pressId: 0,
  acquireId: 0,
  error: null,
});

export function pttStep(s: PttState, ev: PttEvent): PttStep {
  const cmds: PttCmd[] = [];
  switch (ev.type) {
    case 'press': {
      if (s.held) return { state: s, cmds };
      const pressId = s.pressId + 1;
      const next: PttState = { ...s, held: true, pressId, muteIncoming: true, error: null };
      cmds.push({ type: 'muteIncoming', on: true }, { type: 'announce', talking: true, pressId });
      if (s.phase === 'live') {
        next.sending = true;
        cmds.push({ type: 'send', on: true, pressId });
      } else if (s.phase === 'idle') {
        next.phase = 'acquiring';
        next.acquireId = s.acquireId + 1;
        cmds.push({ type: 'openMic', acquireId: next.acquireId });
      }
      return { state: next, cmds };
    }
    case 'release': {
      if (!s.held) return { state: s, cmds };
      const next: PttState = { ...s, held: false, sending: false, muteIncoming: false };
      cmds.push({ type: 'muteIncoming', on: false });
      if (s.sending) cmds.push({ type: 'send', on: false, pressId: s.pressId });
      cmds.push({ type: 'announce', talking: false, pressId: s.pressId });
      if (s.phase === 'live' && s.strategy === 'open-on-press') {
        next.phase = 'idle';
        cmds.push({ type: 'closeMic' });
      }
      return { state: next, cmds };
    }
    case 'micReady': {
      if (s.phase !== 'acquiring' || ev.acquireId !== s.acquireId) {
        // Late arrival after a hide or strategy change: nobody wants this stream.
        return { state: s, cmds: [{ type: 'closeMic' }] };
      }
      if (s.held) {
        cmds.push({ type: 'send', on: true, pressId: s.pressId });
        return { state: { ...s, phase: 'live', sending: true }, cmds };
      }
      // Let go before the mic arrived.
      if (s.strategy === 'open-on-press') {
        return { state: { ...s, phase: 'idle' }, cmds: [{ type: 'closeMic' }] };
      }
      return { state: { ...s, phase: 'live' }, cmds };
    }
    case 'micFailed': {
      if (s.phase !== 'acquiring' || ev.acquireId !== s.acquireId) return { state: s, cmds };
      return { state: { ...s, phase: 'idle', sending: false, error: ev.error }, cmds };
    }
    case 'hidden': {
      const next: PttState = {
        ...s,
        held: false,
        phase: 'idle',
        sending: false,
        muteIncoming: false,
      };
      if (s.held) {
        if (s.sending) cmds.push({ type: 'send', on: false, pressId: s.pressId });
        cmds.push(
          { type: 'muteIncoming', on: false },
          { type: 'announce', talking: false, pressId: s.pressId },
        );
      }
      if (s.phase !== 'idle') cmds.push({ type: 'closeMic' });
      return { state: next, cmds };
    }
    case 'strategy': {
      if (ev.strategy === s.strategy) return { state: s, cmds };
      const next: PttState = { ...s, strategy: ev.strategy };
      // Switching to open-on-press while an idle mic is kept open: close it now.
      if (ev.strategy === 'open-on-press' && s.phase === 'live' && !s.held) {
        next.phase = 'idle';
        cmds.push({ type: 'closeMic' });
      }
      return { state: next, cmds };
    }
  }
}
