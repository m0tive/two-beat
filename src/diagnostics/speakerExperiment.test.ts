import { describe, expect, it } from 'vitest';
import {
  audioConstraintsFor,
  buildExperimentResult,
  CANDIDATES,
  ERROR_ANSWER,
  isMicLive,
  type SettingResult,
} from './speakerExperiment.ts';

const base = (id: string, live = true): SettingResult => ({
  id,
  typeBefore: 'auto',
  typeAfterSet: id,
  typeDuring: id,
  micTrack: { readyState: live ? 'live' : 'ended', muted: false, enabled: true },
  contextState: 'running',
  requested: null,
  trackSettings: null,
  outputLatency: null,
  baseLatency: null,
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
    expect(r.summary).toContain(`Tried 1 of ${CANDIDATES.length}, answered 1.`);
  });
});

describe('new voice-processing trials', () => {
  const get = (id: string) => CANDIDATES.find((c) => c.id === id);
  it('keeps the five original trials and adds three', () => {
    expect(CANDIDATES.map((c) => c.id)).toEqual([
      'untouched',
      'play-and-record',
      'playback',
      'ambient',
      'auto-after-mic',
      'aec-auto',
      'aec-play-and-record',
      'bare-audio',
    ]);
  });
  it('asks for the right constraints', () => {
    expect(audioConstraintsFor(get('untouched')!)).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    });
    expect(audioConstraintsFor(get('aec-auto')!)).toEqual({ echoCancellation: true });
    expect(audioConstraintsFor(get('aec-play-and-record')!)).toEqual({ echoCancellation: true });
    expect(audioConstraintsFor(get('bare-audio')!)).toBe(true);
    expect(get('aec-play-and-record')?.before).toBe('play-and-record');
  });
});

describe('trials that threw', () => {
  it('are recorded as an error, whatever the stored answer, and not counted as answered', () => {
    const threw: SettingResult = {
      ...base('playback', false),
      threw: true,
      error: 'InvalidStateError',
    };
    const r = buildExperimentResult(
      { playback: threw, untouched: base('untouched') },
      { 'heard-playback': "Didn't hear it", 'heard-untouched': 'Quiet earpiece' },
    );
    expect(r.results['playback']?.answer).toBe(ERROR_ANSWER);
    expect(r.summary).toContain('answered 1.');
    expect(r.summary).toContain('Errored: playback.');
  });
});
