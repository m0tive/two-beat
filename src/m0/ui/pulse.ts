// Timing and fade maths for the live word-grade pulse at the stage edge. Pure, unit-tested.

export const PULSE = {
  /** Peak opacity of the edge tint, and how long it takes to fade out (s). */
  peak: 0.5,
  fadeS: 0.7,
  /** A stressed word the player leaned on: a little stronger and longer. */
  leanedPeak: 0.72,
  leanedFadeS: 0.95,
  /** prefers-reduced-motion: a static tint for this long, no fade. */
  reducedS: 0.45,
  reducedAlpha: 0.32,
};

/** Edge tint opacity (0..1) `ageS` seconds after the word's grade was shown. */
export function pulseLevel(ageS: number, leaned: boolean, reduced: boolean): number {
  if (ageS < 0) return 0;
  if (reduced) return ageS < PULSE.reducedS ? PULSE.reducedAlpha : 0;
  const fade = leaned ? PULSE.leanedFadeS : PULSE.fadeS;
  if (ageS >= fade) return 0;
  const k = 1 - ageS / fade;
  return (leaned ? PULSE.leanedPeak : PULSE.peak) * k * k;
}

/** How long a pulse stays visible (s). */
export function pulseDuration(leaned: boolean, reduced: boolean): number {
  return reduced ? PULSE.reducedS : leaned ? PULSE.leanedFadeS : PULSE.fadeS;
}
