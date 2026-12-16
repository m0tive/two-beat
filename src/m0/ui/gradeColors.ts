// The one place grade colours are decided: traffic light. Green = perfect, amber = good, red = miss.
// CSS twin: the .g-perfect / .g-good / .g-miss classes in styles.css (--ok-text, --warn-text,
// --bad-text, tuned for text on paper); use those classes for DOM text, this map for canvas drawing.
import type { Grade } from '../types.ts';

/** Marks and fills (felt-tip pen colours). */
export const GRADE_COLOR: Record<Grade, string> = {
  perfect: '#2e7d3a',
  good: '#d98a0b',
  miss: '#c8312b',
};

/** Text colours on paper, 4.5:1 or better. */
export const GRADE_TEXT: Record<Grade, string> = {
  perfect: '#22602c',
  good: '#8a5300',
  miss: '#a32620',
};

/** Translucent fills for the results timeline. */
export const GRADE_FILL: Record<Grade, string> = {
  perfect: 'rgba(46,125,58,0.55)',
  good: 'rgba(217,138,11,0.6)',
  miss: 'rgba(200,49,43,0.55)',
};

export const GRADE_LABEL: Record<Grade, string> = {
  perfect: 'perfect (green)',
  good: 'good (amber)',
  miss: 'miss (red)',
};

/** "#rrggbb" as an rgba() string. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
