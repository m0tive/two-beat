import { describe, expect, it } from 'vitest';
import { initialPtt, pttStep, type PttCmd, type PttEvent, type PttState } from './ptt.ts';

function run(start: PttState, events: PttEvent[]): { state: PttState; cmds: PttCmd[] } {
  let state = start;
  const cmds: PttCmd[] = [];
  for (const e of events) {
    const r = pttStep(state, e);
    state = r.state;
    cmds.push(...r.cmds);
  }
  return { state, cmds };
}
const types = (c: PttCmd[]) => c.map((x) => x.type);

describe('open-on-press', () => {
  it('mutes at once, opens the mic, sends when it arrives, closes on release', () => {
    const a = pttStep(initialPtt(), { type: 'press' });
    expect(a.state).toMatchObject({
      held: true,
      muteIncoming: true,
      phase: 'acquiring',
      sending: false,
    });
    expect(types(a.cmds)).toEqual(['muteIncoming', 'announce', 'openMic']);
    const b = pttStep(a.state, { type: 'micReady', acquireId: 1 });
    expect(b.state).toMatchObject({ phase: 'live', sending: true });
    expect(b.cmds).toEqual([{ type: 'send', on: true, pressId: 1 }]);
    const c = pttStep(b.state, { type: 'release' });
    expect(c.state).toMatchObject({
      held: false,
      sending: false,
      muteIncoming: false,
      phase: 'idle',
    });
    expect(types(c.cmds)).toEqual(['muteIncoming', 'send', 'announce', 'closeMic']);
  });

  it('closes a mic that arrives after release', () => {
    const { state, cmds } = run(initialPtt(), [
      { type: 'press' },
      { type: 'release' },
      { type: 'micReady', acquireId: 1 },
    ]);
    expect(state.phase).toBe('idle');
    expect(state.sending).toBe(false);
    expect(types(cmds).at(-1)).toBe('closeMic');
    expect(cmds.filter((c) => c.type === 'send')).toHaveLength(0);
  });

  it('does not open a second mic when pressed again while acquiring', () => {
    const { state, cmds } = run(initialPtt(), [
      { type: 'press' },
      { type: 'release' },
      { type: 'press' },
      { type: 'micReady', acquireId: 1 },
    ]);
    expect(cmds.filter((c) => c.type === 'openMic')).toHaveLength(1);
    expect(state).toMatchObject({ phase: 'live', sending: true, pressId: 2 });
  });

  it('records a failed mic and stays muted while held', () => {
    const { state } = run(initialPtt(), [
      { type: 'press' },
      { type: 'micFailed', acquireId: 1, error: 'NotAllowedError' },
    ]);
    expect(state).toMatchObject({
      phase: 'idle',
      sending: false,
      error: 'NotAllowedError',
      held: true,
    });
    expect(state.muteIncoming).toBe(true);
  });
});

describe('keep-open', () => {
  const start = initialPtt('keep-open');
  it('keeps the mic after release and reuses it', () => {
    const first = run(start, [
      { type: 'press' },
      { type: 'micReady', acquireId: 1 },
      { type: 'release' },
    ]);
    expect(first.state.phase).toBe('live');
    expect(first.cmds.some((c) => c.type === 'closeMic')).toBe(false);
    const second = pttStep(first.state, { type: 'press' });
    expect(types(second.cmds)).toEqual(['muteIncoming', 'announce', 'send']);
    expect(second.state.sending).toBe(true);
  });
  it('switching to open-on-press closes an idle open mic', () => {
    const live = run(start, [
      { type: 'press' },
      { type: 'micReady', acquireId: 1 },
      { type: 'release' },
    ]).state;
    const r = pttStep(live, { type: 'strategy', strategy: 'open-on-press' });
    expect(r.state.phase).toBe('idle');
    expect(r.cmds).toEqual([{ type: 'closeMic' }]);
  });
});

describe('hidden', () => {
  it('ends a hold, unmutes, announces and closes the mic for either strategy', () => {
    for (const strat of ['open-on-press', 'keep-open'] as const) {
      const live = run(initialPtt(strat), [
        { type: 'press' },
        { type: 'micReady', acquireId: 1 },
      ]).state;
      const r = pttStep(live, { type: 'hidden' });
      expect(r.state).toMatchObject({
        held: false,
        phase: 'idle',
        sending: false,
        muteIncoming: false,
      });
      expect(types(r.cmds)).toEqual(['send', 'muteIncoming', 'announce', 'closeMic']);
    }
  });
  it('closes an idle kept-open mic', () => {
    const live = run(initialPtt('keep-open'), [
      { type: 'press' },
      { type: 'micReady', acquireId: 1 },
      { type: 'release' },
    ]).state;
    expect(pttStep(live, { type: 'hidden' }).cmds).toEqual([{ type: 'closeMic' }]);
  });
  it('closes a mic that finishes opening after the hide', () => {
    const { cmds } = run(initialPtt(), [
      { type: 'press' },
      { type: 'hidden' },
      { type: 'micReady', acquireId: 1 },
    ]);
    expect(types(cmds).filter((t) => t === 'closeMic')).toHaveLength(2);
  });
  it('is quiet when nothing is going on', () => {
    expect(pttStep(initialPtt(), { type: 'hidden' }).cmds).toEqual([]);
  });
});
