/**
 * The paper turn (DESIGN section 15), the simulation's side: the whole puppet narrows about its own
 * middle to a thin edge and opens facing the other way. `turn` is a spring from -1 to 1 whose size
 * is how wide the puppet is drawn; the pose itself is mirrored as it passes edge-on, so there is
 * never a negative width to draw and the draw order needs no special case. Pure; the drawing side
 * is in turnDraw.ts.
 */
import { dampingFor, stepSpring, type Spring } from './spring.ts';

/** About 0.3 s, with a paper flap's slight overshoot in width and no second pass edge-on. */
export const TURN_K = 170;
export const TURN_ZETA = 0.78;
/** The narrowest a puppet is ever drawn, as a fraction of its width. */
export const TURN_MIN = 0.05;

/** Advance the turn toward `want`; returns the side the pose should face now. */
export function stepTurn(turn: Spring, want: -1 | 1, look: -1 | 1, dt: number): -1 | 1 {
  stepSpring(turn, want, dt, TURN_K, dampingFor(TURN_K, TURN_ZETA));
  return turn.x > 0 ? 1 : turn.x < 0 ? -1 : look;
}

/** How wide the puppet is drawn (1 when not turning). */
export const turnWidth = (turn: number): number => Math.max(TURN_MIN, Math.abs(turn));

/**
 * A limb that stays where it is while the rest turns: a held foot (pinned to the floor, or under a
 * finger) and a hand under a finger. A hand pinned to the body turns with it.
 */
export const isAnchored = (l: { kind: 'arm' | 'leg'; hold: unknown; finger: boolean }): boolean =>
  l.hold !== null && (l.kind === 'leg' || l.finger);
