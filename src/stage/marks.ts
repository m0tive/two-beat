/** Tape marks on the floor. No scoring yet; the stage just shows who is standing on one. */
export interface Mark {
  id: string;
  label: string;
  x: number;
}

export const MARKS: readonly Mark[] = [
  { id: 'm1', label: 'mark 1', x: -2.6 },
  { id: 'm2', label: 'mark 2', x: 2.6 },
];

export const MARK_TOLERANCE = 0.3;

export function markAt(
  x: number,
  marks: readonly Mark[] = MARKS,
  tol = MARK_TOLERANCE,
): Mark | null {
  let best: Mark | null = null;
  let bestD = tol;
  for (const m of marks) {
    const d = Math.abs(m.x - x);
    if (d <= bestD) {
      best = m;
      bestD = d;
    }
  }
  return best;
}
