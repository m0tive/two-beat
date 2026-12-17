/**
 * Player pins: screen-space markers over the actors' heads. They are game UI, not part of the
 * set, so they live in the HTML overlay and are placed here from projected head positions.
 */

export const PIN_STYLES = ['a', 'b', 'c', 'd'] as const;
export type PinStyle = (typeof PIN_STYLES)[number];
export const DEFAULT_PIN_STYLE: PinStyle = 'b';

export const PIN_STYLE_NAMES: Record<PinStyle, string> = {
  a: 'map pin',
  b: 'paper tag',
  c: 'chevron',
  d: 'badge',
};

/** One flat UI colour per player slot (deliberately not from the in-world palette). */
export const PIN_COLOURS = ['#ff3d71', '#1e9bff', '#ffb000', '#1fc16b'] as const;

export const pinStyleFrom = (text: string): PinStyle => {
  const m = /[?&]pins=([a-d])\b/i.exec(text);
  return (m?.[1]?.toLowerCase() as PinStyle | undefined) ?? DEFAULT_PIN_STYLE;
};

export const nextPinStyle = (s: PinStyle): PinStyle =>
  PIN_STYLES[(PIN_STYLES.indexOf(s) + 1) % PIN_STYLES.length] ?? DEFAULT_PIN_STYLE;

export interface PinBox {
  /** Half the pin's width, and how far it rises above and hangs below its tip, in px. */
  halfW: number;
  up: number;
  down: number;
  /** Room kept clear at the very top for the Back and Debug chips. */
  topPad: number;
  /** Room kept clear at the bottom (the Speak button). */
  bottomPad: number;
}

export interface PinPlace {
  /** Where the pin's tip goes, in view px. */
  x: number;
  y: number;
  /** -1 / 1 when the actor is off the left / right side and the pin sits on the edge pointing there. */
  edge: -1 | 0 | 1;
  clamped: boolean;
}

/** Keep a pin's whole body on screen; flag a side clamp so the pin can point toward its actor. */
export function layoutPin(
  sx: number,
  sy: number,
  view: { w: number; h: number },
  box: PinBox,
): PinPlace {
  const lo = box.halfW;
  const hi = view.w - box.halfW;
  const x = Math.min(Math.max(sx, lo), Math.max(lo, hi));
  const yLo = box.topPad + box.up;
  const yHi = view.h - box.bottomPad - box.down;
  const y = Math.min(Math.max(sy, yLo), Math.max(yLo, yHi));
  const edge = sx < lo ? -1 : sx > hi ? 1 : 0;
  return { x, y, edge, clamped: edge !== 0 || y !== sy };
}
