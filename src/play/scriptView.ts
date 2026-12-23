// The script screen's arithmetic: which lines are in view, for the strip's box, and where "Next
// slip" goes. Pixels in, pixels or line numbers out.

export interface Span {
  top: number;
  height: number;
}

/** A scroll position as a line number with a fraction: 2.5 is half way through the third line. */
export function lineAt(lines: readonly Span[], y: number): number {
  let i = 0;
  while (i < lines.length && (lines[i] as Span).top + (lines[i] as Span).height <= y) i++;
  const line = lines[i];
  if (!line) return lines.length;
  return i + Math.max(0, (y - line.top) / Math.max(1, line.height));
}

/**
 * The turn to scroll to: the first with a slip that is not wholly in view and starts below the top,
 * else (past the last) the first with a slip. -1 if there are none.
 */
export function nextSlip(
  turns: readonly (Span & { slip: boolean })[],
  scrollTop: number,
  viewHeight: number,
): number {
  const next = turns.findIndex(
    (t) => t.slip && t.top > scrollTop + 8 && t.top + t.height > scrollTop + viewHeight + 1,
  );
  return next >= 0 ? next : turns.findIndex((t) => t.slip);
}
