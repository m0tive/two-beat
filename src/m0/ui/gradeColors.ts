// The one place grade colours are decided: traffic light. Green = perfect, amber = good, red = miss.
// CSS twin: the .g-perfect / .g-good / .g-miss classes in styles.css use the same variables
// (--ok, --warn, --bad); use those classes for DOM text, this map for canvas drawing.
import type { Grade } from '../types.ts';

export const GRADE_COLOR: Record<Grade, string> = {
  perfect: '#7fd17f',
  good: '#f0b43c',
  miss: '#ff6a5a',
};

/** Translucent fills for the results timeline. */
export const GRADE_FILL: Record<Grade, string> = {
  perfect: 'rgba(127,209,127,0.45)',
  good: 'rgba(240,180,60,0.45)',
  miss: 'rgba(255,106,90,0.45)',
};

export const GRADE_LABEL: Record<Grade, string> = {
  perfect: 'perfect (green)',
  good: 'good (amber)',
  miss: 'miss (red)',
};
