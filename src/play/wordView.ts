// The words to say, written into the DOM from the render loop: nothing here goes through React, and
// the DOM is touched only when something changes. A few cards are made once and reused; moving them
// is left to CSS transitions, which carry on from wherever a card is if the next word comes early.
// Each card has a burst of rays of its own, on a layer behind all the cards, that moves with it.
// A word is judged after its card has moved left, so a card there may stay past its time until it
// has been judged and seen; the newer ones wait behind it, unseen, and take their turns.
import type { ChartWord } from '../m0/types.ts';
import { splitWord } from '../m0/ui/stageLayout.ts';
import { Burst } from './rays.ts';
import { goldGoes, holdOver, SIDE_SCALE, slotPose, type Slot, type WordPos } from './wordTrio.ts';

export interface WordCard {
  /** The word's place in the script: the same key is the same card, wherever it has moved. */
  key: string;
  pos: WordPos;
  word: ChartWord;
  /** An impact word that was given real emphasis. */
  leaned: boolean;
  /** A soft word that was thumped. */
  thumped: boolean;
  /** An impact word judged without impact. */
  missed: boolean;
  /** An impact or soft word not judged yet. */
  pending: boolean;
}

/** What to draw: the cards, or a small prompt, or (all null) nothing. */
export interface WordsState {
  prev: WordCard | null;
  now: WordCard | null;
  next: WordCard | null;
  /** The word to say is waiting to be said. */
  waiting: boolean;
  prompt: string | null;
  /** Brings a card that has left the three up to date. */
  refresh: (card: WordCard) => void;
}

const SLOTS = ['prev', 'now', 'next'] as const;
/** Three on screen, some held on the left, and spares for words that come faster than the slide. */
export const POOL = 8;

/** A short sharp shake, dying away. */
const SHAKE: Keyframe[] = [0, -16, 15, -13, 11, -8, 5, -2, 0].map((x) => ({
  transform: `translateX(${x}px) rotate(${x * 0.6}deg)`,
}));
const SHAKE_MS = 350;

interface Card {
  el: HTMLElement;
  say: HTMLElement;
  word: HTMLElement;
  burst: Burst;
  key: string | null;
  /** What it was last asked to show. */
  want: WordCard | null;
  slot: Slot;
  /** The order it came to the left in: the oldest there is in front. */
  arrived: number;
  /** While held: when it was due to leave (s). */
  due: number | null;
  /** When its result was put on it (s). */
  seen: number | null;
  behind: boolean;
  leaned: boolean;
  thumped: boolean;
  shaking: Animation | null;
  /** The card's own size, read when its word is set. */
  w: number;
  h: number;
  /** When it last left the screen: the longest gone is reused first. */
  left: number;
}

export class WordView {
  private readonly cards: Card[];
  private readonly promptEl: HTMLElement;
  private prompt: string | null = null;
  private waiting: Card | null = null;
  private up = false;
  private leavings = 0;
  private arrivals = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly stillness: () => boolean,
  ) {
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => {
      const el = root.ownerDocument.createElement(tag);
      el.className = className;
      return el;
    };
    this.promptEl = make('p', 'play-prompt');
    root.append(this.promptEl);
    this.cards = Array.from({ length: POOL }, () => {
      const el = make('div', 'play-card');
      const say = make('p', 'play-say');
      const word = make('span', 'play-word');
      say.append(word);
      el.append(say);
      el.dataset.slot = 'past';
      const burst = new Burst(root.ownerDocument);
      root.append(burst.el, el);
      const flags = { leaned: false, thumped: false, shaking: null, behind: false };
      const times = { arrived: 0, due: null, seen: null, left: 0 };
      const size = { w: 0, h: 0 };
      return {
        el,
        say,
        word,
        burst,
        key: null,
        want: null,
        slot: 'past',
        ...flags,
        ...times,
        ...size,
      };
    });
  }

  dispose(): void {
    this.root.textContent = '';
    this.root.classList.remove('up');
  }

  write(s: WordsState): void {
    if (s.prompt !== this.prompt) {
      this.prompt = s.prompt;
      this.promptEl.textContent = s.prompt ?? '';
      this.promptEl.classList.toggle('on', s.prompt !== null);
    }
    const up = s.prev !== null || s.now !== null || s.next !== null;
    if (!up) {
      if (this.up) this.clear();
      return;
    }
    if (!this.up) {
      this.up = true;
      this.root.classList.add('up');
    }
    const now = performance.now() / 1000;
    for (const c of this.cards) {
      if (c.key === null || c.key === s.prev?.key) continue;
      if (c.key === s.now?.key || c.key === s.next?.key) continue;
      if (c.slot !== 'prev') this.leave(c);
      else {
        c.due ??= now;
        s.refresh(c.want as WordCard);
      }
    }
    let current: Card | null = null;
    for (const slot of SLOTS) {
      const want = s[slot];
      if (!want) continue;
      const c = this.cards.find((x) => x.key === want.key) ?? this.enter(want, slot);
      if (c.slot !== slot) this.move(c, slot);
      c.want = want;
      c.due = null;
      if (slot === 'now') current = c;
    }
    this.turns(now);
    const waiting = s.waiting ? current : null;
    if (waiting !== this.waiting) {
      this.waiting?.el.classList.remove('waiting');
      waiting?.el.classList.add('waiting');
      this.waiting = waiting;
    }
  }

  /** Lets the held cards go when they may, and puts what is known on the card in front. */
  private turns(now: number): void {
    let front: Card | null = null;
    for (const c of this.cards) {
      if (c.key === null) continue;
      if (c.due !== null) {
        const { pending, missed, leaned, thumped } = c.want as WordCard;
        const seen = c.seen === null ? null : now - c.seen;
        if (holdOver(now - c.due, pending, missed || leaned || thumped, seen)) {
          this.leave(c);
          continue;
        }
      }
      if (c.slot === 'prev' && (!front || c.arrived < front.arrived)) front = c;
    }
    for (const c of this.cards) {
      if (c.key === null) continue;
      const behind = c.slot === 'prev' && c !== front;
      if (behind !== c.behind) {
        c.behind = behind;
        c.el.classList.toggle('behind', behind);
      }
      if (!behind) this.show(c, c.want as WordCard, now);
    }
  }

  private show(c: Card, want: WordCard, now: number): void {
    if (c.leaned !== want.leaned) {
      c.leaned = want.leaned;
      if (c.leaned) this.shine(c, want.word.text);
    }
    if (c.thumped !== want.thumped) {
      c.thumped = want.thumped;
      if (c.thumped && !this.stillness()) this.shake(c);
    }
    // Never taken off here: it stays off as the card slides away.
    if (goldGoes(c.slot, want.missed)) c.el.classList.add('missed');
    if (c.slot === 'prev' && (want.leaned || want.thumped || want.missed)) c.seen ??= now;
  }

  private shine(c: Card, text: string): void {
    const still = this.stillness();
    c.burst.fire(text.replace(/[^\p{L}\p{N}]/gu, '').length, still);
    if (still) return;
    c.say.animate?.([{ transform: 'none' }, { transform: 'scale(1.16)' }, { transform: 'none' }], {
      duration: 250,
    });
  }

  /** On the paper inside the card, whose transform is free of the slide. */
  private shake(c: Card): void {
    c.shaking = c.say.animate?.(SHAKE, { duration: SHAKE_MS }) ?? null;
    if (!c.shaking) return;
    c.el.classList.add('shaking');
    c.shaking.onfinish = () => c.el.classList.remove('shaking');
  }

  /** A free card takes the word and is put where it slides in from, ready to move. */
  private enter(want: WordCard, slot: 'prev' | 'now' | 'next'): Card {
    let c = this.cards[0] as Card;
    for (const x of this.cards) {
      if (x.key === null && (c.key !== null || x.left < c.left)) c = x;
    }
    c.key = want.key;
    c.leaned = c.thumped = c.behind = false;
    c.due = c.seen = null;
    c.shaking?.cancel();
    // A reused card has its gold back at once: only the going is a transition.
    c.el.classList.remove('shaking', 'missed', 'behind');
    // A soft word is small and light, so it is seen coming too.
    c.el.classList.toggle('soft', want.word.soft === true);
    // An impact word's card has a gold edge, so it is seen coming.
    c.el.classList.toggle('chosen', want.word.impact === true);
    c.burst.stop();
    c.word.textContent = '';
    for (const part of splitWord(want.word.text, want.word.syllables)) {
      const span = c.word.ownerDocument.createElement('span');
      span.textContent = part.text;
      if (part.stressed) span.className = 'stressed';
      c.word.appendChild(span);
    }
    c.w = c.el.offsetWidth;
    c.h = c.el.offsetHeight;
    c.el.style.transition = c.burst.el.style.transition = 'none';
    this.move(c, slot === 'prev' ? 'past' : 'ahead');
    void c.el.offsetWidth; // the start is taken in before the move from it
    c.el.style.transition = c.burst.el.style.transition = '';
    return c;
  }

  private move(c: Card, slot: Slot): void {
    if (slot === 'prev' && c.slot !== 'prev') c.arrived = ++this.arrivals;
    c.slot = slot;
    c.el.dataset.slot = slot;
    c.el.setAttribute('aria-hidden', String(slot !== 'now'));
    const p = slotPose(slot, this.root.clientWidth, c.w, c.h);
    const to = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    c.el.style.transform = `translate(-50%, -50%) ${to} scale(${p.scale.toFixed(3)}) rotate(-1.5deg)`;
    // The rays are drawn to the size of the card on the left, where they are nearly always seen.
    c.burst.el.style.transform = `${to} scale(${(p.scale / SIDE_SCALE.prev).toFixed(3)})`;
    c.el.style.opacity = c.burst.el.style.opacity = String(p.opacity);
  }

  /** Off the screen on its own side, and free to be used again. */
  private leave(c: Card): void {
    this.move(c, c.slot === 'next' ? 'ahead' : 'past');
    c.key = null;
    c.due = null;
    if (c.behind) {
      c.behind = false;
      c.el.classList.remove('behind');
    }
    c.left = ++this.leavings;
  }

  /** The speech is over or thrown away: the cards just go. */
  private clear(): void {
    this.up = false;
    this.root.classList.remove('up');
    for (const c of this.cards) {
      c.el.style.transition = c.burst.el.style.transition = 'none';
      c.el.style.opacity = c.burst.el.style.opacity = '0';
      c.burst.stop();
      c.shaking?.cancel();
      c.key = null;
      c.due = null;
      c.behind = false;
      c.el.classList.remove('shaking', 'behind', 'waiting');
    }
    this.waiting = null;
  }
}
