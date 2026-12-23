// The word to say, written into the DOM from the render loop: nothing here goes through React, and
// the DOM is touched only when something changes. Animations move and fade only (no layout).
import type { ChartWord, Grade } from '../m0/types.ts';
import { GRADE_TEXT } from '../m0/ui/gradeColors.ts';
import { splitWord } from '../m0/ui/stageLayout.ts';

export type WordsPlacement = 'top' | 'bottom';

/** `?words=top|bottom` (before the `#` or inside the hash route). */
export function wordsPlacementFrom(href: string): WordsPlacement {
  return /[?&]words=bottom(?:[&#]|$)/.test(href) ? 'bottom' : 'top';
}

export interface WordShown {
  /** Identifies the word on screen: a new key pops a new word. */
  key: string;
  word: ChartWord;
  waiting: boolean;
  grade: Grade | null;
}

/** What to draw: a word, a small prompt, or (both null) nothing. */
export interface WordsState {
  shown: WordShown | null;
  prompt: string | null;
  /** The newest graded word, to tint the one that has just left. */
  gradedKey: string | null;
  graded: Grade | null;
}

export interface WordsElements {
  /** The paper label and, in it, the word. */
  say: HTMLElement;
  word: HTMLElement;
  /** The word that has just been said, drifting off in its grade's colour. */
  ghost: HTMLElement;
  prompt: HTMLElement;
}

export class WordView {
  private key: string | null = null;
  private ghostKey: string | null = null;
  private prompt: string | null = null;
  private waiting = false;
  private grade: Grade | null = null;
  private ghostGrade: Grade | null = null;

  constructor(
    private readonly els: WordsElements,
    private readonly stillness: () => boolean,
  ) {}

  write(s: WordsState): void {
    const { els } = this;
    const key = s.shown?.key ?? null;
    if (key !== this.key) {
      if (this.key !== null) this.leave();
      this.key = key;
      this.grade = null;
      this.waiting = false;
      els.word.style.color = '';
      els.say.classList.remove('waiting');
      els.say.classList.toggle('on', s.shown !== null);
      if (s.shown) this.pop(s.shown.word);
    }
    if (s.shown) {
      if (s.shown.waiting !== this.waiting) {
        this.waiting = s.shown.waiting;
        els.say.classList.toggle('waiting', this.waiting);
      }
      if (s.shown.grade !== this.grade) {
        this.grade = s.shown.grade;
        els.word.style.color = this.grade ? GRADE_TEXT[this.grade] : '';
      }
    }
    if (s.graded && s.gradedKey === this.ghostKey && s.graded !== this.ghostGrade) {
      this.ghostGrade = s.graded;
      els.ghost.style.color = GRADE_TEXT[s.graded];
    }
    if (s.prompt !== this.prompt) {
      this.prompt = s.prompt;
      els.prompt.textContent = s.prompt ?? '';
      els.prompt.classList.toggle('on', s.prompt !== null);
    }
  }

  private pop(word: ChartWord): void {
    const { els } = this;
    els.word.textContent = '';
    for (const part of splitWord(word.text, word.syllables)) {
      const span = els.word.ownerDocument.createElement('span');
      span.textContent = part.text;
      if (part.stressed) span.className = 'stressed';
      els.word.appendChild(span);
    }
    if (this.stillness()) return;
    els.word.animate?.(
      [
        { transform: 'scale(0.55)', opacity: 0 },
        { transform: 'scale(1.1)', opacity: 1, offset: 0.65 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 170, easing: 'ease-out' },
    );
  }

  /** The current word goes: a small copy drifts off and fades, taking its grade's colour. */
  private leave(): void {
    const { els } = this;
    this.ghostKey = this.key;
    this.ghostGrade = this.grade;
    els.ghost.textContent = els.word.textContent;
    els.ghost.style.color = els.word.style.color;
    const still = this.stillness();
    const at = (y: number) => `translate(-50%, ${still ? 0 : y}px)`;
    els.ghost.animate?.(
      [
        { transform: at(0), opacity: 1 },
        { transform: at(8), opacity: 1, offset: 0.7 },
        { transform: at(14), opacity: 0 },
      ],
      { duration: 1100 },
    );
  }
}
