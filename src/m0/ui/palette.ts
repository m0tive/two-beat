// Back-garden palette for canvas drawing. CSS twin: the custom properties at the top of styles.css.
// Text colours are tuned for 4.5:1 on PAPER (large text, 24px and up, only needs 3:1).
export const PAL = {
  kraft: '#c9a67a',
  paper: '#f6f1e6',
  ink: '#1e1b18',
  /** Secondary text on paper. */
  muted: '#4a3e30',
  /** Small dim text on paper (upcoming words). */
  dim: '#6b5b45',
  /** Big dim text on paper only (3:1 at 24px+). */
  faint: '#857a6b',
  red: '#a32620',
  redMark: '#c8312b',
  highlighter: '#f2e35a',
  green: '#2e7d3a',
} as const;

export const FONT_MARKER = '"Permanent Marker", "Marker Felt", "Comic Sans MS", cursive';
export const FONT_BODY = 'Kalam, "Comic Sans MS", "Marker Felt", cursive';

let ready: Promise<void> | null = null;
/** Resolves once both web fonts are loaded (or failed: the fallback faces then stay). */
export function fontsReady(): Promise<void> {
  ready ??= (async () => {
    if (typeof document === 'undefined' || !document.fonts) return;
    try {
      await Promise.all([
        document.fonts.load(`24px "Permanent Marker"`),
        document.fonts.load('400 18px Kalam'),
        document.fonts.load('700 18px Kalam'),
      ]);
    } catch {
      // fall back to the system faces
    }
  })();
  return ready;
}

/** Deterministic wobble in [-1, 1] so hand-drawn shapes hold still between frames. */
export function jitter(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/** A closed, slightly torn-edged rectangle path. */
export function tornRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  amp = 2.5,
  seed = 1,
) {
  g.beginPath();
  const step = 28;
  const nx = Math.max(2, Math.round(w / step));
  const ny = Math.max(2, Math.round(h / step));
  const p = (px: number, py: number, k: number) =>
    g.lineTo(px + jitter(seed + k) * amp * 0.5, py + jitter(seed + k + 0.5) * amp);
  g.moveTo(x, y + jitter(seed) * amp);
  for (let i = 1; i <= nx; i++) p(x + (w * i) / nx, y, i);
  for (let i = 1; i <= ny; i++) p(x + w, y + (h * i) / ny, 20 + i);
  for (let i = 1; i <= nx; i++) p(x + w - (w * i) / nx, y + h, 40 + i);
  for (let i = 1; i < ny; i++) p(x, y + h - (h * i) / ny, 60 + i);
  g.closePath();
}

/** A wobbly hand-drawn ring (closed loop that slightly overshoots). */
export function handRing(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, seed = 1) {
  g.beginPath();
  const n = 28;
  for (let i = 0; i <= n + 3; i++) {
    const a = (i / n) * Math.PI * 2 - 1.2;
    const rr = r * (1 + 0.05 * jitter(seed + (i % n)) + (i > n ? 0.04 * (i - n) : 0));
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
}
