// Paper scraps falling down the left of the screen (the owner's mock-up, B). A fixed pool, each
// scrap placed from its age alone, drawn flat on one small 2D canvas: no allocation per frame.

/** Scrap colours, as in the mock-up. */
export const SCRAP_COLOURS = ['#f3e354', '#e0503a', '#4f8f5b', '#f6f2e8', '#5b86b8'] as const;
/** A scrap is gone this long after it starts (s). */
export const SCRAP_LIFE_S = 2.6;
export const POOL = 96;
export const MASK_SCRAPS = 18;
/** Scraps for a word worth 3, 2 and 0 points. */
export const wordScraps = (points: number): number => (points >= 3 ? 11 : points > 0 ? 6 : 0);

interface Scrap {
  alive: boolean;
  /** When it starts (s). */
  from: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fall: number;
  /** Turn rate (rad/s) and the phase of its sway and flip. */
  spin: number;
  phase: number;
  /** Half size. */
  w: number;
  h: number;
  colour: string;
}

/** The outline, in units of the half size. */
const SHAPE = [-0.86, -0.57, 0.71, -0.86, 0.86, 0.57, -0.57, 0.86] as const;

export class Confetti {
  private readonly pool: Scrap[] = Array.from({ length: POOL }, () => ({
    alive: false,
    from: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    fall: 0,
    spin: 0,
    phase: 0,
    w: 0,
    h: 0,
    colour: '',
  }));
  private next = 0;
  alive = 0;

  constructor(private readonly random: () => number = Math.random) {}

  /** A word's scraps, or (`big`) the larger burst of a smiling mask. */
  burst(x: number, y: number, count: number, now: number, big = false): void {
    const r = this.random;
    for (let i = 0; i < count; i++) {
      const s = this.pool[this.next] as Scrap;
      this.next = (this.next + 1) % POOL;
      if (!s.alive) this.alive++;
      s.alive = true;
      s.from = now + (big ? 0.2 + r() * 0.2 : r() * 0.15);
      s.x = x + (r() - 0.5) * (big ? 70 : 62);
      s.y = y;
      s.vx = (r() - 0.5) * (big ? 110 : 36);
      s.vy = big ? -(90 + r() * 90) : -(60 + r() * 70);
      s.fall = 150 + r() * 110;
      s.spin = (r() - 0.5) * 9;
      s.phase = r() * 6;
      s.w = big ? 7 : (9 + r() * 8) / 2;
      s.h = big ? 6.5 : (9 + r() * 7) / 2;
      s.colour = SCRAP_COLOURS[i % SCRAP_COLOURS.length] as string;
    }
  }

  clear(): void {
    for (const s of this.pool) s.alive = false;
    this.alive = 0;
  }

  /** Draw every scrap as it is at `now`. The canvas has just been cleared. */
  draw(ctx: CanvasRenderingContext2D, now: number, ratio: number): void {
    for (const s of this.pool) {
      if (!s.alive) continue;
      const a = now - s.from;
      if (a > SCRAP_LIFE_S) {
        s.alive = false;
        this.alive--;
        continue;
      }
      if (a <= 0) continue;
      const up = Math.min(a, 0.45);
      const x = s.x + s.vx * Math.min(a, 0.6) + Math.sin(a * 4 + s.phase) * 9;
      const y = s.y + s.vy * up * (1 - up) + s.fall * 0.8 * Math.max(0, a - 0.15);
      const turn = s.spin * a;
      const flip = Math.cos(a * 7 + s.phase);
      const cos = Math.cos(turn) * ratio;
      const sin = Math.sin(turn) * ratio;
      ctx.setTransform(cos * flip, sin * flip, -sin, cos, x * ratio, y * ratio);
      ctx.globalAlpha = Math.min(1, (SCRAP_LIFE_S - a) * 2);
      ctx.fillStyle = s.colour;
      ctx.beginPath();
      ctx.moveTo(SHAPE[0] * s.w, SHAPE[1] * s.h);
      ctx.lineTo(SHAPE[2] * s.w, SHAPE[3] * s.h);
      ctx.lineTo(SHAPE[4] * s.w, SHAPE[5] * s.h);
      ctx.lineTo(SHAPE[6] * s.w, SHAPE[7] * s.h);
      ctx.fill();
    }
  }
}
