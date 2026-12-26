// The sun rays behind an impact word said big: thin beams of uneven length and spacing that fade at
// the tips, over a soft yellow halo (the owner's sketch; these gradients are the owner's exception
// to the flat art). The two sets of rays are painted once, as SVG backgrounds, and only transform
// and opacity move, so it stays cheap on a phone.

/** The whole burst, and when it is at full strength (ms). */
export const BURST_MS = 850;
const FULL_FROM_MS = 70;
const FULL_TO_MS = 450;
/** The rays have grown to their length by here (ms). */
const GROWN_MS = 220;

/** A ray set's SVG: `n` thin beams round the middle of a 300 unit square. */
function raySet(n: number, turn: number, random: () => number): string {
  let paths = '';
  for (let i = 0; i < n; i++) {
    const angle = ((i + turn + (random() - 0.5) * 0.75) / n) * Math.PI * 2;
    const long = random();
    const length = 62 + long ** 1.6 * 78;
    const w = 1.6 + random() * 2.6;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const at = (r: number, side: number) =>
      `${(c * r - s * side).toFixed(1)} ${(s * r + c * side).toFixed(1)}`;
    paths +=
      `<path d="M${at(18, w)}L${at(length, w * 0.45)}L${at(length, -w * 0.45)}` +
      `L${at(18, -w)}Z" fill="url(#f${long > 0.55 ? 1 : 0})"/>`;
  }
  const fade = (r: number, i: number) =>
    `<radialGradient id="f${i}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${r}">` +
    '<stop offset=".35" stop-color="#fff3a0"/>' +
    '<stop offset=".6" stop-color="#ffdf4a" stop-opacity=".95"/>' +
    '<stop offset="1" stop-color="#ffd23a" stop-opacity="0"/></radialGradient>';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-150 -150 300 300">' +
    `<defs>${fade(80, 0)}${fade(128, 1)}</defs>${paths}</svg>`
  );
}

/** The two sets, the same every time. */
export function raySets(): [string, string] {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return [raySet(17, 0, random), raySet(15, 0.5, random)];
}

/**
 * One set's growth and shimmer: the two turn and breathe against each other. `way` is 1 or -1.
 */
export function rayFrames(way: 1 | -1): Keyframe[] {
  return [0, 70, 140, GROWN_MS, 340, 460, 580, 700, BURST_MS].map((ms) => {
    const t = ms / 1000;
    const grown = 0.45 + 0.55 * (1 - (1 - Math.min(1, ms / GROWN_MS)) ** 3);
    const breath = 1 + (way > 0 ? 0.05 : -0.07) * Math.sin(t * 14);
    return {
      offset: ms / BURST_MS,
      transform: `rotate(${(way * t * 7).toFixed(2)}deg) scale(${(grown * breath).toFixed(3)})`,
    };
  });
}

/** How much wider the burst is behind a longer word. */
export const rayStretch = (letters: number) =>
  Math.min(1.45, Math.max(1, 1 + (letters - 4) * 0.07));

let images: string[] | null = null;

/** One burst, made once and reused. `el` is placed behind a word's card by the word view. */
export class Burst {
  readonly el: HTMLElement;
  private readonly fx: HTMLElement;
  private readonly wide: HTMLElement;
  private readonly rays: HTMLElement[];
  private playing: Animation[] = [];

  constructor(doc: Document) {
    const make = (className: string, parent?: HTMLElement) => {
      const el = doc.createElement('div');
      el.className = className;
      parent?.append(el);
      return el;
    };
    this.el = make('play-burst');
    this.el.setAttribute('aria-hidden', 'true');
    this.fx = make('play-burst-fx', this.el);
    this.wide = make('play-burst-wide', this.fx);
    make('play-halo', this.wide);
    images ??= raySets().map((svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
    this.rays = images.map((image) => {
      const el = make('play-rays', this.wide);
      el.style.backgroundImage = image;
      return el;
    });
  }

  /** `still` (reduced motion): only a softer glow that fades. */
  fire(letters: number, still: boolean): void {
    this.stop();
    if (!this.fx.animate) return;
    this.fx.style.display = 'block';
    this.wide.style.transform = `scaleX(${rayStretch(letters).toFixed(2)})`;
    for (const r of this.rays) r.style.display = still ? 'none' : '';
    const full = still ? 0.7 : 1;
    const fade = this.fx.animate(
      [
        { opacity: 0 },
        { opacity: full, offset: FULL_FROM_MS / BURST_MS },
        { opacity: full, offset: FULL_TO_MS / BURST_MS },
        { opacity: 0 },
      ],
      { duration: BURST_MS },
    );
    fade.onfinish = () => this.stop();
    this.playing = [fade];
    if (still) return;
    this.rays.forEach((r, i) => {
      this.playing.push(r.animate(rayFrames(i === 0 ? 1 : -1), { duration: BURST_MS }));
    });
  }

  stop(): void {
    for (const a of this.playing) a.cancel();
    this.playing = [];
    this.fx.style.display = '';
  }
}
