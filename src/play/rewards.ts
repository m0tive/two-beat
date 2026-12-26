// What the player wins, on screen (the owner's mock-up, B): confetti and "+3" from each word hit,
// "Impact +2" for an impact word said big, "-1" for a soft word thumped, a theatre mask as each line
// ends, and the total on a paper ticket. Made once and written from the
// render loop, never through React; only transform and opacity move. It takes no touches.
import { Confetti, MASK_SCRAPS, wordScraps } from './confetti.ts';
import { GOOD_POINTS, IMPACT_POINTS, LINE_POINTS, PERFECT_POINTS, SOFT_PENALTY } from './points.ts';

/** Where things are, from the left edge and the words' line (px): the word just said... */
const WORD_X = 64;
const WORD_Y = 40;
/** ...then "Impact", just below its card... */
const IMPACT_X = 70;
const IMPACT_Y = 74;
/** ..."-1", low on the other side of its card from the "+3"... */
const THUMP_X = 106;
const THUMP_Y = 36;
/** ...and the mask below that. */
const MASK_X = 62;
const MASK_Y = 132;
/** The confetti canvas is never sharper than this. */
const MAX_RATIO = 1.5;

/** A mask holds about a second, then falls (s). */
const MASK_HOLD_S = 0.95;
const MASK_FALL_S = 1.35;
const FALL_PX = 430;

export interface Rewards {
  /** A word gave these points. */
  word(points: number): void;
  /** An impact word was said big. */
  impact(): void;
  /** A soft word was thumped. */
  thump(): void;
  /** A line was checked. */
  mask(said: boolean): void;
  /** The total on the ticket; null puts the ticket away. */
  total(points: number | null): void;
  /** Every frame. */
  step(): void;
  /** The speech is over or thrown away: everything goes. */
  clear(): void;
}

const SHAPE = 'M8 14Q50 2 92 13Q98 50 84 78Q68 102 50 104Q30 101 16 78Q2 48 8 14Z';
const face = (fill: string, edge: string, features: string) =>
  `<svg width="86" height="92" viewBox="-2 -2 108 114"><path d="${SHAPE}" fill="${edge}" transform="translate(5 6)"/><path d="${SHAPE}" fill="${fill}"/>${features}</svg>`;
const INK = '#2a2320';
const COMEDY = face(
  '#f4c93c',
  '#d9a21f',
  `<path d="M20 40Q30 24 43 38Q31 34 20 40ZM57 38Q70 24 81 40Q69 34 57 38Z" fill="${INK}"/><path d="M20 57Q50 70 80 57Q74 90 50 91Q27 90 20 57Z" fill="${INK}"/><path d="M33 81Q50 72 67 81Q60 88 50 88Q40 88 33 81Z" fill="#c4432f"/><circle cx="17" cy="54" r="6" fill="#e58a4a"/><circle cx="83" cy="54" r="6" fill="#e58a4a"/>`,
);
const TRAGEDY = face(
  '#7f9fc4',
  '#5b7ca4',
  `<path d="M20 38Q32 34 43 44Q31 50 20 46ZM57 44Q68 34 81 38Q80 47 70 49Q62 49 57 44Z" fill="${INK}"/><path d="M25 88Q30 62 50 62Q70 62 75 88Q63 74 50 74Q37 74 25 88Z" fill="${INK}"/><path d="M29 54Q36 64 30 69Q22 66 29 54Z" fill="#dbe9f5"/>`,
);
const STUB = 'M3 5L108 2V18Q100 21 100 28Q101 35 109 37V53L4 54V38Q12 35 12 28Q11 20 3 18Z';
const TICKET = `<svg width="112" height="56" viewBox="0 0 112 56"><path d="${STUB}" fill="#c8902e" transform="translate(2 3)"/><path d="${STUB}" fill="#f3dc8c"/><path d="M22 9L90 7V47L22 48Z" fill="none" stroke="#b8542f" stroke-width="2" stroke-dasharray="5 4"/><text x="56" y="39" text-anchor="middle" font-size="30" fill="#1d1a16">0</text></svg>`;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - (1 - clamp(x)) ** 3;
const at = (x: number, y: number, turn: number, scale: number) =>
  `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${turn.toFixed(1)}deg) scale(${scale.toFixed(3)})`;

/** `seconds` sampled into keyframes. */
function frames(seconds: number, pose: (t: number) => Keyframe): Keyframe[] {
  const n = Math.ceil(seconds / 0.05);
  return Array.from({ length: n + 1 }, (_, i) => ({
    offset: i / n,
    ...pose((seconds * i) / n),
  }));
}

/** The smiling mask wobbles and flutters down; the sad one tips and drops. */
export function maskFrames(said: boolean): Keyframe[] {
  return frames(MASK_HOLD_S + MASK_FALL_S, (u) => {
    const inn = easeOut(u / 0.22);
    const h = Math.max(0, u - MASK_HOLD_S);
    const q = h / MASK_FALL_S;
    const x = MASK_X + Math.sin(h * 3.4) * (said ? 16 : 5);
    const y = MASK_Y + FALL_PX * (said ? q * 0.5 + q * q * 0.5 : q * q);
    const turn = said
      ? Math.sin(u * 9) * 7 * (1 - clamp(u - 0.6)) + Math.sin(h * 3.4 + 1) * 14 * clamp(h * 3)
      : -10 * inn - 26 * q;
    return {
      transform: at(x, y, turn, (1.5 - 0.5 * inn) * (1 - 0.35 * clamp(q))),
      opacity: inn * (1 - clamp((q - 0.7) / 0.3)),
    };
  });
}

/** A number that pops up, rises a little and fades. */
function popFrames(x: number, y: number, rise: number, seconds: number): Keyframe[] {
  return frames(seconds, (a) => ({
    transform: at(x, y - rise * easeOut(a / (seconds - 0.1)), -6, 0.7 + 0.4 * easeOut(a / 0.15)),
    opacity: clamp((seconds - a) * 4),
  }));
}

/** Reduced motion: it appears where it rests, and fades. */
function stillFrames(x: number, y: number): Keyframe[] {
  const transform = at(x, y, 0, 1);
  return [
    { transform, opacity: 0 },
    { transform, opacity: 1, offset: 0.08 },
    { transform, opacity: 1, offset: 0.75 },
    { transform, opacity: 0 },
  ];
}

/** An element that is shown only while its animation runs. */
interface Actor {
  el: HTMLElement;
  playing: Animation | null;
}

interface Kind {
  actors: Actor[];
  next: number;
  keyframes: Keyframe[];
  still: Keyframe[];
  ms: number;
}

export class RewardsView implements Rewards {
  private readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null = null;
  private readonly anchor: HTMLElement;
  private readonly ticket: HTMLElement;
  private readonly number: SVGTextElement | null;
  private readonly pops: Record<number, Kind>;
  private readonly impactPop: Kind;
  private readonly thumpPop: Kind;
  private readonly smile: Kind;
  private readonly frown: Kind;
  private readonly confetti = new Confetti();
  private shown: number | null = null;
  private drawing = false;
  private ratio = 1;
  private bumping: Animation | null = null;
  /** Points were just lost: the ticket dips. */
  private sank = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly stillness: () => boolean,
  ) {
    const doc = root.ownerDocument;
    const make = (className: string, parent: HTMLElement = root, html = '') => {
      const el = doc.createElement('div');
      el.className = className;
      el.innerHTML = html;
      parent.append(el);
      return el;
    };
    this.canvas = doc.createElement('canvas');
    this.canvas.className = 'play-confetti';
    root.append(this.canvas);
    this.anchor = make('play-prizes');
    const kind = (
      count: number,
      className: string,
      html: string,
      keyframes: Keyframe[],
      still: [number, number],
      seconds: number,
    ): Kind => ({
      actors: Array.from({ length: count }, () => ({
        el: make(className, this.anchor, html),
        playing: null,
      })),
      next: 0,
      keyframes,
      still: stillFrames(...still),
      ms: seconds * 1000,
    });
    const wordPop = (points: number) =>
      kind(
        3,
        'play-pop',
        `+${points}`,
        popFrames(WORD_X - 18, WORD_Y - 22, 24, 0.8),
        [WORD_X - 18, WORD_Y - 32],
        0.8,
      );
    this.smile = kind(
      2,
      'play-mask said',
      COMEDY,
      maskFrames(true),
      [MASK_X, MASK_Y],
      MASK_HOLD_S + MASK_FALL_S,
    );
    this.frown = kind(
      2,
      'play-mask',
      TRAGEDY,
      maskFrames(false),
      [MASK_X, MASK_Y],
      MASK_HOLD_S + MASK_FALL_S,
    );
    this.pops = {
      2: wordPop(2),
      3: wordPop(3),
      [LINE_POINTS]: kind(
        2,
        'play-pop big',
        `+${LINE_POINTS}`,
        popFrames(MASK_X + 62, MASK_Y - 16, 28, 1.1),
        [MASK_X + 62, MASK_Y - 30],
        1.1,
      ),
    };
    this.impactPop = kind(
      2,
      'play-pop impact',
      `Impact +${IMPACT_POINTS}`,
      popFrames(IMPACT_X, IMPACT_Y, 6, 0.9),
      [IMPACT_X, IMPACT_Y],
      0.9,
    );
    // It drops rather than rises.
    this.thumpPop = kind(
      2,
      'play-pop thump',
      `-${SOFT_PENALTY}`,
      popFrames(THUMP_X, THUMP_Y, -10, 0.9),
      [THUMP_X, THUMP_Y],
      0.9,
    );
    this.ticket = make('play-ticket', root, TICKET);
    this.number = this.ticket.querySelector('text');
  }

  word(points: number): void {
    const pop = this.pops[points];
    if (!pop) return;
    // The word before's is over: two numbers at once cannot be read.
    for (const k of [GOOD_POINTS, PERFECT_POINTS])
      this.pops[k]?.actors.forEach((a) => this.stop(a));
    this.play(pop);
    this.throw(WORD_X, WORD_Y, wordScraps(points));
  }

  impact(): void {
    this.play(this.impactPop);
  }

  thump(): void {
    this.sank = true;
    // The impact word before's, if still up, would seem to be this word's.
    this.impactPop.actors.forEach((a) => this.stop(a));
    this.play(this.thumpPop);
  }

  mask(said: boolean): void {
    this.play(said ? this.smile : this.frown);
    if (!said) return;
    this.play(this.pops[LINE_POINTS] as Kind);
    this.throw(MASK_X, MASK_Y, MASK_SCRAPS, true);
  }

  total(points: number | null): void {
    const sank = this.sank;
    this.sank = false;
    if (points === this.shown) return;
    const rose = points !== null && this.shown !== null && points > this.shown;
    if (points === null) this.ticket.classList.remove('on');
    else {
      if (this.number) this.number.textContent = String(points);
      this.ticket.classList.add('on');
    }
    this.shown = points;
    if (points === null || !(rose || sank) || this.stillness() || !this.ticket.animate) return;
    this.bumping?.cancel();
    this.bumping = this.ticket.animate(
      sank
        ? [
            { transform: 'rotate(-3deg)' },
            { transform: 'translateY(6px) rotate(-7deg) scale(0.92)', offset: 0.4 },
            { transform: 'rotate(-3deg)' },
          ]
        : [{ transform: 'rotate(1deg) scale(1.14)' }, { transform: 'rotate(-3deg) scale(1)' }],
      { duration: sank ? 300 : 220 },
    );
  }

  step(): void {
    if (!this.drawing || !this.ctx) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.confetti.draw(this.ctx, performance.now() / 1000, this.ratio);
    if (this.confetti.alive === 0) this.rest();
  }

  clear(): void {
    this.total(null);
    this.confetti.clear();
    if (this.drawing && this.ctx) {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.rest();
    }
    this.sank = false;
    const kinds = [this.smile, this.frown, this.impactPop, this.thumpPop];
    for (const k of [...kinds, ...Object.values(this.pops)]) {
      for (const a of k.actors) this.stop(a);
    }
  }

  dispose(): void {
    this.clear();
    this.root.textContent = '';
  }

  private rest(): void {
    this.drawing = false;
    this.canvas.style.visibility = '';
  }

  private throw(x: number, y: number, count: number, big = false): void {
    if (!count || this.stillness()) return;
    if (!this.drawing) {
      const ratio = Math.min(MAX_RATIO, this.root.ownerDocument.defaultView?.devicePixelRatio ?? 1);
      this.canvas.style.visibility = 'visible';
      const w = Math.round(this.canvas.clientWidth * ratio);
      const h = Math.round(this.canvas.clientHeight * ratio);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.ratio = ratio;
      this.ctx ??= this.canvas.getContext('2d');
      this.drawing = this.ctx !== null;
    }
    this.confetti.burst(x, this.anchor.offsetTop + y, count, performance.now() / 1000, big);
  }

  private play(kind: Kind): void {
    const actor = kind.actors[kind.next] as Actor;
    kind.next = (kind.next + 1) % kind.actors.length;
    this.stop(actor);
    if (!actor.el.animate) return;
    actor.el.style.display = 'block';
    actor.playing = actor.el.animate(this.stillness() ? kind.still : kind.keyframes, {
      duration: kind.ms,
    });
    actor.playing.onfinish = () => this.stop(actor);
  }

  private stop(actor: Actor): void {
    actor.playing?.cancel();
    actor.playing = null;
    actor.el.style.display = '';
  }
}
