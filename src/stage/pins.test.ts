import { describe, expect, it } from 'vitest';
import { layoutPin, nextPinStyle, pinStyleFrom, type PinBox } from './pins.ts';

const view = { w: 400, h: 800 };
const box: PinBox = { halfW: 30, up: 40, down: 4, topPad: 40, bottomPad: 60 };

describe('layoutPin', () => {
  it('leaves an on-screen pin where it is', () => {
    expect(layoutPin(200, 300, view, box)).toEqual({ x: 200, y: 300, edge: 0, clamped: false });
  });
  it('clamps to the sides and points that way', () => {
    expect(layoutPin(-50, 300, view, box)).toMatchObject({ x: 30, edge: -1, clamped: true });
    expect(layoutPin(500, 300, view, box)).toMatchObject({ x: 370, edge: 1, clamped: true });
  });
  it('keeps the body clear of the top chips and the bottom button', () => {
    expect(layoutPin(200, 10, view, box)).toMatchObject({ y: 80, edge: 0, clamped: true });
    expect(layoutPin(200, 900, view, box)).toMatchObject({ y: 736 });
  });
  it('survives a view narrower than the pin', () => {
    const r = layoutPin(5, 300, { w: 40, h: 800 }, box);
    expect(Number.isFinite(r.x)).toBe(true);
  });
});

describe('pin style', () => {
  it('reads ?pins= from a hash URL and defaults to b', () => {
    expect(pinStyleFrom('http://x/two-beat/#/m1?pins=c')).toBe('c');
    expect(pinStyleFrom('?foo=1&pins=D')).toBe('d');
    expect(pinStyleFrom('http://x/#/m1')).toBe('b');
    expect(pinStyleFrom('?pins=z')).toBe('b');
  });
  it('cycles a to d and round', () => {
    expect(nextPinStyle('a')).toBe('b');
    expect(nextPinStyle('d')).toBe('a');
  });
});
