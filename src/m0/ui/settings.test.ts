import { describe, expect, it } from 'vitest';
import type { Calibration } from '../types.ts';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  calibrationKey,
  detectorFromSettings,
  loadCalibration,
  loadSettings,
  sanitizeSettings,
  saveCalibration,
  saveSettings,
  type KeyValueStore,
} from './settings.ts';

function memStore(
  init: Record<string, string> = {},
): KeyValueStore & { data: Record<string, string> } {
  const data = { ...init };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe('settings', () => {
  it('returns defaults when nothing or garbage is stored', () => {
    expect(loadSettings(memStore())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memStore({ [SETTINGS_KEY]: '{nope' }))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
  it('round-trips and clamps / drops bad values', () => {
    const s = memStore();
    saveSettings({ ...DEFAULT_SETTINGS, bpm: 120, promptMode: 'line', ghost: false }, s);
    expect(loadSettings(s)).toMatchObject({ bpm: 120, promptMode: 'line', ghost: false });
    const bad = sanitizeSettings({ bpm: 999, promptMode: 'nope', ghost: 'yes', goodMs: 'x' });
    expect(bad.bpm).toBe(160);
    expect(bad.promptMode).toBe('word');
    expect(bad.ghost).toBe(DEFAULT_SETTINGS.ghost);
    expect(bad.goodMs).toBe(DEFAULT_SETTINGS.goodMs);
  });
  it('maps detector settings relative to this session floor', () => {
    const d = detectorFromSettings({ ...DEFAULT_SETTINGS, gateAboveFloorDb: 8 }, -62);
    expect(d.gateDb).toBe(-54);
  });
});

describe('calibration storage', () => {
  const cal: Calibration = {
    micOffsetMs: 40,
    loopbackMs: null,
    floorDb: -60,
    browser: 'chrome',
    measuredAt: '2026-01-01T00:00:00.000Z',
  };
  it('is keyed per browser and validated', () => {
    const s = memStore();
    saveCalibration(cal, s);
    expect(s.data[calibrationKey('chrome')]).toBeDefined();
    expect(loadCalibration('chrome', s)).toEqual(cal);
    expect(loadCalibration('firefox', s)).toBeNull();
    s.setItem(calibrationKey('safari'), JSON.stringify({ micOffsetMs: 'x' }));
    expect(loadCalibration('safari', s)).toBeNull();
  });
});
