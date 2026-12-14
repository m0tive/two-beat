export type Pace = 'normal' | 'fast' | 'mumbled';

export const PACES: readonly Pace[] = ['normal', 'fast', 'mumbled'];

export interface Take {
  pace: Pace;
  detected: number;
  expected: number;
  onsetTimesS: number[];
  recording: { durationS: number; peakDb: number | null } | null;
}

/** One-line summary using the latest take per pace, in the fixed pace order. */
export function takesSummary(takes: readonly Take[]): string {
  const latest = new Map<Pace, Take>();
  for (const t of takes) latest.set(t.pace, t);
  const parts = PACES.filter((p) => latest.has(p)).map((p) => `${p} ${latest.get(p)!.detected}`);
  if (parts.length === 0) return '';
  const expected = takes[takes.length - 1]!.expected;
  return `Takes: ${parts.join(', ')} (expected about ${expected} each). Just for information.`;
}
