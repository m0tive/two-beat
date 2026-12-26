import { describe, expect, it } from 'vitest';
import { HEARD_DELAY_S, MAX_LAG_S, VOICE_LAG_S, VoiceLag } from './voiceLag.ts';

const words = ['now', 'the', 'dog', 'ran', 'home'];
const cards = [10, 10.4, 10.8, 11.2, 11.6];
/** Each word after the first heard `lags` after its card. */
const heard = (...lags: number[]) =>
  words.map((text, k) => ({ text, t: (cards[k] as number) - 10 + (lags[k] ?? 0) + HEARD_DELAY_S }));

describe('the voice lag', () => {
  it('goes half way to the median of a line, leaving its first word out', () => {
    const lag = new VoiceLag();
    lag.learn(words, cards, heard(0, 0.55, 0.65, 0.6, 1.5), 10);
    expect(lag.learned).toBe(true);
    expect(lag.value).toBeCloseTo((VOICE_LAG_S + 0.625) / 2);
  });

  it('stays within its bounds', () => {
    const lag = new VoiceLag();
    for (let i = 0; i < 9; i++) lag.learn(words, cards, heard(0, 2, 2, 2, 2), 10);
    expect(lag.value).toBe(MAX_LAG_S);
  });

  it('learns nothing from too few words, or from words said as their cards came up', () => {
    const lag = new VoiceLag();
    lag.learn(words, cards, heard(0, 0.6, 0.6).slice(0, 3), 10);
    lag.learn(words, cards, heard(0, -0.1, 0, 0.6, 0.6), 10);
    lag.learn(words, [10, null, null, 11.2, 11.6], heard(0, 0.6, 0.6, 0.6, 0.6), 10);
    expect(lag).toMatchObject({ value: VOICE_LAG_S, learned: false });
  });
});
