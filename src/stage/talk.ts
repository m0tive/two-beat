/**
 * Talking (DESIGN section 15): a puppet's voice level, 0 to 1, into how open its paper mouth is and
 * how its head is jiggled. Pure and deterministic: all state is in `TalkState`, time only comes in
 * as `dt`, and nothing is allocated per step.
 */

/** Levels under this are noise. */
export const TALK_DEAD = 0.1;
/** The mouth's poses, as fractions of its full height: it snaps between them like paper. */
export const MOUTH_HALF = 0.65;
export const MOUTH_WIDE = 1;
/** A pose is kept at least this long (s), so it cannot flicker. */
export const MOUTH_HOLD = 0.05;
/** The most the head rocks (rad) and nods down (world units); it lifts a third of that. */
export const ROCK_MAX = 0.11;
export const BOB_MAX = 0.024;

/** Time constants (s): quick to open, a little slower to close. */
const ATTACK = 0.02;
const RELEASE = 0.05;
/** What the level is compared with, to tell a wavering voice from a held note. */
const SLOW = 0.16;
/** A held note is flapped this often (Hz), this deep. */
const FLAP_HZ = 4.3;
const FLAP_DEPTH = 0.93;
/** How often the head swings (Hz), from quiet to loud. */
const ROCK_HZ = 2.4;
const ROCK_HZ_LOUD = 1.2;
/** When to open to half and to wide, and when to fall back (hysteresis). */
const HALF_ON = 0.2;
const HALF_OFF = 0.13;
const WIDE_ON = 0.68;
const WIDE_OFF = 0.56;

export interface TalkState {
  /** The smoothed level, and a slower one behind it. */
  env: number;
  slow: number;
  flap: number;
  swing: number;
  /** Seconds since the mouth's pose changed. */
  held: number;
  /** The mouth's height: 0 shut, MOUTH_HALF or MOUTH_WIDE. */
  mouth: number;
  /** Added to the head's angle (rad) and height (world units). */
  rock: number;
  bob: number;
}

export const newTalk = (seed = 0): TalkState => ({
  env: 0,
  slow: 0,
  flap: 0,
  swing: seed % (Math.PI * 2),
  held: MOUTH_HOLD,
  mouth: 0,
  rock: 0,
  bob: 0,
});

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
const follow = (from: number, to: number, tau: number, dt: number) =>
  to + (from - to) * Math.exp(-dt / tau);

export function stepTalk(t: TalkState, voice: number, dt: number): void {
  if (!(dt > 0)) return;
  // NaN and anything under the dead zone count as silence.
  const level = clamp01((voice - TALK_DEAD) / (1 - TALK_DEAD));
  t.env = follow(t.env, level, level > t.env ? ATTACK : RELEASE, dt);
  if (level === 0 && t.env < 0.02) t.env = 0;
  t.slow = follow(t.slow, t.env, SLOW, dt);
  if (t.env === 0) t.slow = 0;

  // A held note hardly differs from its own average: flap the mouth for it.
  const wavering = clamp01(Math.abs(t.env - t.slow) * 6);
  t.flap = t.env === 0 ? 0 : (t.flap + dt * FLAP_HZ * Math.PI * 2) % (Math.PI * 2);
  const flap = 1 - FLAP_DEPTH * (1 - wavering) * (0.5 - 0.5 * Math.cos(t.flap));
  // Rises and dips are exaggerated, so syllables show.
  const want = clamp01(Math.sqrt(t.env) * 0.95 + (t.env - t.slow) * 1.4) * flap;

  t.held += dt;
  let next = t.mouth;
  if (t.env === 0) next = 0;
  else if (want > WIDE_ON) next = MOUTH_WIDE;
  else if (want > HALF_ON)
    next = t.mouth === MOUTH_WIDE && want > WIDE_OFF ? MOUTH_WIDE : MOUTH_HALF;
  else if (want < HALF_OFF) next = 0;
  else if (t.mouth !== 0) next = MOUTH_HALF;
  if (next !== t.mouth && t.held >= MOUTH_HOLD) {
    t.mouth = next;
    t.held = 0;
  }

  t.swing = (t.swing + dt * (ROCK_HZ + ROCK_HZ_LOUD * t.env) * Math.PI * 2) % (Math.PI * 20);
  // Two unrelated swings, so it does not tick like a clock; the weights add to 1.
  t.rock = ROCK_MAX * t.env * (0.7 * Math.sin(t.swing) + 0.3 * Math.sin(t.swing * 2.3 + 1));
  const nod = Math.sin(t.swing * 1.7);
  t.bob = BOB_MAX * t.env * (nod < 0 ? nod : nod / 3);
}
