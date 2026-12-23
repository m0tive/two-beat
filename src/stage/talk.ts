/**
 * Talking (DESIGN section 15): a puppet's voice level, 0 to 1, into how open its paper mouth is, and
 * its syllables into a head thrown back and forward like a hand puppet's. Pure and deterministic:
 * all state is in `TalkState`, time only comes in as `dt`, and nothing is allocated per step.
 */
import { dampingFor, stepSpring, type Spring } from './spring.ts';

/** Levels under this are noise. */
export const TALK_DEAD = 0.1;
/** The mouth's poses, as fractions of its full height: it snaps between them like paper. */
export const MOUTH_HALF = 0.65;
export const MOUTH_WIDE = 1;
/** A pose is kept at least this long (s), so it cannot flicker. */
export const MOUTH_HOLD = 0.05;
/** How far a syllable throws the head (rad), from the quietest to the loudest. */
export const ROCK_MIN = 0.1;
export const ROCK_BACK = 0.5;
export const ROCK_FORWARD = 0.42;

/** Time constants (s): quick to open, a little slower to close. */
const ATTACK = 0.02;
const RELEASE = 0.05;
/** What the level is compared with, to tell a wavering voice from a held note. */
const SLOW = 0.16;
/** A held note is flapped this often (Hz), this deep. */
const FLAP_HZ = 4.3;
const FLAP_DEPTH = 0.93;
/** The head's spring: there in about 0.1 s, with a small overshoot. */
const ROCK_K = 700;
const ROCK_C = dampingFor(ROCK_K, 0.5);
/** When to open to half and to wide, and when to fall back (hysteresis). */
const HALF_ON = 0.2;
const HALF_OFF = 0.13;
const WIDE_ON = 0.68;
const WIDE_OFF = 0.56;

/** What an actor is saying, set from outside every frame. */
export interface Speech {
  /** Speak is held: the head keeps its last throw until this ends. */
  speaking: boolean;
  /** Counts up with every syllable heard. */
  syllables: number;
  /** How loud the latest syllable has been so far, 0 to 1. */
  force: number;
}

export const newSpeech = (): Speech => ({ speaking: false, syllables: 0, force: 0 });

export interface TalkState {
  /** The smoothed level, and a slower one behind it. */
  env: number;
  slow: number;
  flap: number;
  /** Seconds since the mouth's pose changed. */
  held: number;
  /** The mouth's height: 0 shut, MOUTH_HALF or MOUTH_WIDE. */
  mouth: number;
  /** The syllable the head last answered, and the way it threw it: 1 back, -1 forward, 0 neither. */
  heard: number;
  side: -1 | 0 | 1;
  /** The head's lean (rad), back positive whichever way the puppet faces. */
  rock: Spring;
}

export const newTalk = (): TalkState => ({
  env: 0,
  slow: 0,
  flap: 0,
  held: MOUTH_HOLD,
  mouth: 0,
  heard: 0,
  side: 0,
  rock: { x: 0, v: 0 },
});

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
const follow = (from: number, to: number, tau: number, dt: number) =>
  to + (from - to) * Math.exp(-dt / tau);

export function stepTalk(t: TalkState, voice: number, speech: Speech, dt: number): void {
  if (!(dt > 0)) return;
  stepHead(t, speech, dt);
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
}

/**
 * Each syllable throws the head the other way, further the louder it is, and it stays there until
 * the next one. The first goes back, so in verse the strong beats (da-DUM) nod forward.
 */
function stepHead(t: TalkState, s: Speech, dt: number): void {
  if (!s.speaking) t.side = 0;
  else if (s.syllables !== t.heard) t.side = t.side === 1 ? -1 : 1;
  t.heard = s.syllables;
  const most = t.side < 0 ? ROCK_FORWARD : ROCK_BACK;
  const aim = t.side * (ROCK_MIN + (most - ROCK_MIN) * clamp01(s.force));
  stepSpring(t.rock, aim, dt, ROCK_K, ROCK_C);
  if (aim === 0 && Math.abs(t.rock.x) < 1e-3 && Math.abs(t.rock.v) < 1e-2) t.rock.x = t.rock.v = 0;
}
