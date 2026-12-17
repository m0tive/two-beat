/** Tiny spring helpers shared by the puppets and the camera. All pure, no DOM. */

export interface Spring {
  x: number;
  v: number;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Damping coefficient for stiffness `k` and damping ratio `zeta` (1 = critical, <1 = bouncy). */
export const dampingFor = (k: number, zeta: number): number => 2 * zeta * Math.sqrt(k);

const MAX_SUBSTEP = 1 / 120;

/**
 * Advance a spring toward `target` (semi-implicit Euler, sub-stepped so stiff springs stay stable
 * on a dropped frame). `extra` is an extra acceleration, e.g. inertia from the body moving.
 */
export function stepSpring(
  s: Spring,
  target: number,
  dt: number,
  k: number,
  c: number,
  extra = 0,
): void {
  const n = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (k * (target - s.x) - c * s.v + extra) * h;
    s.x += s.v * h;
  }
}
