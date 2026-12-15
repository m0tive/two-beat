import { describe, expect, it } from 'vitest';
import { buildLine } from '../chart.ts';
import { DEFAULT_SCORE_PARAMS } from '../score.ts';
import type { Calibration } from '../types.ts';
import {
  buildSessionExport,
  buildTakeLog,
  sessionFilename,
  takeFilename,
  timestampForFilename,
} from './files.ts';

describe('buildTakeLog', () => {
  const timing = { bpm: 90, commaRestTicks: 1, stopRestTicks: 2, snapStressToBeat: true };
  const cal: Calibration = {
    micOffsetMs: 0,
    loopbackMs: null,
    floorDb: -60,
    browser: 'chrome',
    measuredAt: 'x',
  };
  const parts = {
    build: { commit: 'abc', builtAt: 't' },
    browser: 'chrome',
    userAgent: 'ua',
    chartId: 'c',
    lineIndex: 0,
    timing,
    line: buildLine({ speaker: 'X', text: 'to be', syllables: 'to BE' }, timing),
    t0: 1,
    calibration: cal,
    detector: { gateDb: -50, prominenceDb: 3, refractoryMs: 100, smoothingMs: 20, warmupMs: 0 },
    scoreParams: DEFAULT_SCORE_PARAMS,
    frames: [],
    onsets: [],
    hold: { down: null, up: null },
    mic: 'hold' as const,
    wavStartT: null,
    score: {
      words: [],
      hold: { pressOffsetMs: null, releaseOffsetMs: null, grade: 'miss' as const },
      counts: { perfect: 0, good: 0, miss: 0 },
      score: 0,
      medianOffsetMs: null,
    },
    recordedAt: new Date('2026-12-15T10:20:30.123Z'),
  };
  it('records manic takes without paced', () => {
    const log = buildTakeLog({ ...parts, pacing: 'manic' });
    expect(log.pacing).toBe('manic');
    expect('paced' in log).toBe(false);
    expect(log.recordedAt).toBe('2026-12-15T10:20:30.123Z');
  });
  it('records patient takes with the pacing, mic mode and paced timing', () => {
    const paced = { wordShownAt: [1, 1.5], prompted: [false, true], endAt: 2 };
    const log = buildTakeLog({ ...parts, pacing: 'patient', mic: 'open', paced });
    expect(log.pacing).toBe('patient');
    expect(log.mic).toBe('open');
    expect(log.paced).toEqual(paced);
  });
});

describe('filenames', () => {
  const d = new Date('2026-12-15T10:20:30.123Z');
  it('builds timestamps', () => {
    expect(timestampForFilename(d)).toBe('20261215-102030');
  });
  it('builds take filenames with a 1-based line number', () => {
    expect(takeFilename('chrome', 2, d, 'json')).toBe('m0-take-chrome-L3-20261215-102030.json');
    expect(takeFilename('firefox', 0, d, 'wav')).toBe('m0-take-firefox-L1-20261215-102030.wav');
    expect(sessionFilename('safari', d)).toBe('m0-session-safari-20261215-102030.json');
  });
  it('wraps takes in the session envelope', () => {
    expect(buildSessionExport([])).toEqual({
      kind: 'two-beat-m0-session',
      schemaVersion: 1,
      takes: [],
    });
  });
});
