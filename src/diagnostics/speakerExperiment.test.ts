import { describe, expect, it } from 'vitest';
import { buildExperimentResult, isMicLive, type SettingResult } from './speakerExperiment.ts';

const base = (id: string, live = true): SettingResult => ({
  id,
  typeBefore: 'auto',
  typeAfterSet: id,
  typeDuring: id,
  micTrack: { readyState: live ? 'live' : 'ended', muted: false, enabled: true },
  contextState: 'running',
  micBeforeDb: -60,
  micDuringDb: -20,
});

describe('isMicLive', () => {
  it('needs a live unmuted track and a running context', () => {
    expect(isMicLive(base('a'))).toBe(true);
    expect(isMicLive(base('a', false))).toBe(false);
    expect(isMicLive({ ...base('a'), contextState: 'suspended' })).toBe(false);
    expect(isMicLive({ ...base('a'), micTrack: null })).toBe(false);
  });
});

describe('buildExperimentResult', () => {
  it('is idle before anything ran', () => {
    expect(buildExperimentResult({}, {}).status).toBe('idle');
  });
  it('passes when a setting was loud with a live mic', () => {
    const r = buildExperimentResult(
      { untouched: base('untouched'), 'play-and-record': base('play-and-record') },
      { 'heard-untouched': 'Quiet earpiece', 'heard-play-and-record': 'Loud speaker' },
    );
    expect(r.status).toBe('pass');
    expect(r.summary).toContain('Loud speaker with the mic still live: play-and-record.');
    expect(r.results['play-and-record']?.answer).toBe('Loud speaker');
  });
  it('does not count loud sound when the mic was dead', () => {
    const r = buildExperimentResult(
      { playback: base('playback', false) },
      { 'heard-playback': 'Loud speaker' },
    );
    expect(r.status).toBe('warn');
    expect(r.summary).toContain('Loud but the mic was not live: playback.');
  });
  it('warns while nothing is loud yet', () => {
    const r = buildExperimentResult(
      { ambient: base('ambient') },
      { 'heard-ambient': 'Quiet earpiece' },
    );
    expect(r.status).toBe('warn');
    expect(r.summary).toContain('Tried 1 of 5, answered 1.');
  });
});
