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
  scoreParamsFromSettings,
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
  it('stores the piece and timing source, dropping unknown values', () => {
    const s = memStore();
    saveSettings({ ...DEFAULT_SETTINGS, piece: 'sonnet-18', timingSource: 'reference' }, s);
    expect(loadSettings(s)).toMatchObject({ piece: 'sonnet-18', timingSource: 'reference' });
    const bad = sanitizeSettings({ piece: 'macbeth', timingSource: 'tap' });
    expect(bad.piece).toBe(DEFAULT_SETTINGS.piece);
    expect(bad.timingSource).toBe('beat-grid');
  });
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
  it('loads old stored settings with the new pacing defaults', () => {
    const old = memStore({ [SETTINGS_KEY]: JSON.stringify({ bpm: 100, ghost: false }) });
    expect(loadSettings(old)).toMatchObject({
      bpm: 100,
      pacing: 'patient',
      maxWaitBeats: 2,
      waitNever: false,
      continuous: true,
    });
    const s = sanitizeSettings({ pacing: 'manic', maxWaitBeats: 20, continuous: false });
    expect(s).toMatchObject({ pacing: 'manic', maxWaitBeats: 8, continuous: false });
    expect(sanitizeSettings({ pacing: 'fast' }).pacing).toBe('patient');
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

  it('emphasis weight and live feedback settings', () => {
    expect(DEFAULT_SETTINGS.emphasis).toBe('normal');
    expect(DEFAULT_SETTINGS.liveFeedback).toBe(true);
    expect(scoreParamsFromSettings(DEFAULT_SETTINGS).emphasisWeight).toBe(0.2);
    expect(scoreParamsFromSettings({ ...DEFAULT_SETTINGS, emphasis: 'light' }).emphasisWeight).toBe(
      0.1,
    );
    expect(scoreParamsFromSettings({ ...DEFAULT_SETTINGS, emphasis: 'off' }).emphasisWeight).toBe(
      0,
    );
    const s = sanitizeSettings({ emphasis: 'loud', liveFeedback: false });
    expect(s.emphasis).toBe('normal');
    expect(s.liveFeedback).toBe(false);
    expect(sanitizeSettings({ emphasis: 'off' }).emphasis).toBe('off');
  });
});
