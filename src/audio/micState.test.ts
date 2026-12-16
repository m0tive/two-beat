import { describe, expect, it } from 'vitest';
import {
  isReleasedDuringStart,
  micReducer,
  needsResume,
  RELEASED_DURING_START,
  type MicEvent,
  type MicState,
} from './micState.ts';

const run = (from: MicState, ...evs: MicEvent[]) => evs.reduce(micReducer, from);

describe('micReducer', () => {
  it('goes off -> starting -> live', () => {
    expect(run('off', { type: 'start' })).toBe('starting');
    expect(run('off', { type: 'start' }, { type: 'started' })).toBe('live');
  });
  it('start while live stays live', () => {
    expect(run('live', { type: 'start' })).toBe('live');
  });
  it('a failed first start goes back to off', () => {
    expect(run('off', { type: 'start' }, { type: 'failed', before: 'off' })).toBe('off');
  });
  it('a failed resume stays released (so the prompt stays up)', () => {
    expect(run('released', { type: 'start' }, { type: 'failed', before: 'released' })).toBe(
      'released',
    );
  });
  it('release from live or starting gives released; from off stays off', () => {
    expect(run('live', { type: 'release' })).toBe('released');
    expect(run('starting', { type: 'release' })).toBe('released');
    expect(run('off', { type: 'release' })).toBe('off');
    expect(run('released', { type: 'release' })).toBe('released');
  });
  it('a start attempt that loses to a release does not overwrite it', () => {
    const s = run('off', { type: 'start' }, { type: 'release' });
    expect(s).toBe('released');
    expect(micReducer(s, { type: 'failed', before: 'off' })).toBe('released');
    expect(micReducer(s, { type: 'started' })).toBe('released');
  });
  it('released -> start -> started is live again', () => {
    expect(run('released', { type: 'start' }, { type: 'started' })).toBe('live');
  });
  it('stop always gives off', () => {
    for (const s of ['off', 'starting', 'live', 'released'] as const) {
      expect(run(s, { type: 'stop' })).toBe('off');
    }
  });
  it('only released needs the resume prompt', () => {
    expect(needsResume('released')).toBe(true);
    expect(needsResume('off')).toBe(false);
    expect(needsResume('live')).toBe(false);
    expect(needsResume('starting')).toBe(false);
  });
});

describe('isReleasedDuringStart', () => {
  it('recognises the overtaken-start error', () => {
    expect(isReleasedDuringStart({ info: { message: RELEASED_DURING_START } })).toBe(true);
    expect(isReleasedDuringStart({ info: { message: 'Permission denied' } })).toBe(false);
    expect(isReleasedDuringStart(new Error('x'))).toBe(false);
    expect(isReleasedDuringStart(null)).toBe(false);
  });
});
