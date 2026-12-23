// The words to say, written into the DOM from the render loop: nothing here goes through React, and
// the DOM is touched only when something changes. A few cards are made once and reused; moving them
// is left to CSS transitions, which carry on from wherever a card is if the next word comes early.
import type { ChartWord, Grade } from '../m0/types.ts';
import { GRADE_TEXT } from '../m0/ui/gradeColors.ts';
import { splitWord } from '../m0/ui/stageLayout.ts';
import { slotPose, type Slot, type WordPos } from './wordTrio.ts';

export interface WordCard {
  /** The word's place in the script: the same key is the same card, wherever it has moved. */
  key: string;
  pos: WordPos;
  word: ChartWord;
  grade: Grade | null;
}

/** What to draw: the cards, or a small prompt, or (all null) nothing. */
export interface WordsState {
  prev: WordCard | null;
  now: WordCard | null;
  next: WordCard | null;
  /** The word to say is waiting to be said. */
  waiting: boolean;
  prompt: string | null;
}

const SLOTS = ['prev', 'now', 'next'] as const;
/** Three on screen, one leaving, and spares for words that come faster than the slide. */
export const POOL = 6;

interface Card {
  el: HTMLElement;
  word: HTMLElement;
  key: string | null;
  slot: Slot;
  grade: Grade | null;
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

  constructor(private readonly root: HTMLElement) {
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
      root.append(el);
      return { el, word, key: null, slot: 'past', grade: null, w: 0, h: 0, left: 0 };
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
    for (const c of this.cards) {
      if (c.key === null || c.key === s.prev?.key) continue;
      if (c.key !== s.now?.key && c.key !== s.next?.key) this.leave(c);
    }
    let current: Card | null = null;
    for (const slot of SLOTS) {
      const want = s[slot];
      if (!want) continue;
      const c = this.cards.find((x) => x.key === want.key) ?? this.enter(want, slot);
      if (c.slot !== slot) this.move(c, slot);
      if (c.grade !== want.grade) {
        c.grade = want.grade;
        c.word.style.color = c.grade ? GRADE_TEXT[c.grade] : '';
      }
      if (slot === 'now') current = c;
    }
    const waiting = s.waiting ? current : null;
    if (waiting !== this.waiting) {
      this.waiting?.el.classList.remove('waiting');
      waiting?.el.classList.add('waiting');
      this.waiting = waiting;
    }
  }

  /** A free card takes the word and is put where it slides in from, ready to move. */
  private enter(want: WordCard, slot: 'prev' | 'now' | 'next'): Card {
    let c = this.cards[0] as Card;
    for (const x of this.cards) {
      if (x.key === null && (c.key !== null || x.left < c.left)) c = x;
    }
    c.key = want.key;
    c.grade = null;
    c.word.textContent = '';
    c.word.style.color = '';
    for (const part of splitWord(want.word.text, want.word.syllables)) {
      const span = c.word.ownerDocument.createElement('span');
      span.textContent = part.text;
      if (part.stressed) span.className = 'stressed';
      c.word.appendChild(span);
    }
    c.w = c.el.offsetWidth;
    c.h = c.el.offsetHeight;
    c.el.style.transition = 'none';
    this.move(c, slot === 'prev' ? 'past' : 'ahead');
    void c.el.offsetWidth; // the start is taken in before the move from it
    c.el.style.transition = '';
    return c;
  }

  private move(c: Card, slot: Slot): void {
    c.slot = slot;
    c.el.dataset.slot = slot;
    c.el.setAttribute('aria-hidden', String(slot !== 'now'));
    const p = slotPose(slot, this.root.clientWidth, c.w, c.h);
    c.el.style.transform =
      `translate(-50%, -50%) translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) ` +
      `scale(${p.scale.toFixed(3)}) rotate(-1.5deg)`;
    c.el.style.opacity = String(p.opacity);
  }

  /** Off the screen on its own side, and free to be used again. */
  private leave(c: Card): void {
    this.move(c, c.slot === 'next' ? 'ahead' : 'past');
    c.key = null;
    c.left = ++this.leavings;
  }

  /** The speech is over or thrown away: the cards just go. */
  private clear(): void {
    this.up = false;
    this.root.classList.remove('up');
    for (const c of this.cards) {
      c.el.style.transition = 'none';
      c.el.style.opacity = '0';
      c.key = null;
      c.el.classList.remove('waiting');
    }
    this.waiting = null;
  }
}
