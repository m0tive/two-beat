// "Did they say the words?": compare only the letters of what was heard and what was expected.
// The level was chosen offline (notes/word-matching.md) to reject very few honest lines.

export const PASS_LEVEL = 0.294;

/** Lowercase a-z and apostrophes, no spaces. */
export function letters(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .match(/[a-z']+/g);
  return (words ?? []).filter((w) => /[a-z]/.test(w)).join('');
}

export function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0] as number;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j] as number;
      row[j] = Math.min(
        above + 1,
        (row[j - 1] as number) + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return row[b.length] as number;
}

export function compare(expected: string, heard: string): { alike: number; pass: boolean } {
  const a = letters(expected);
  const b = letters(heard);
  const alike = 1 - editDistance(a, b) / Math.max(1, a.length, b.length);
  return { alike, pass: alike >= PASS_LEVEL };
}
