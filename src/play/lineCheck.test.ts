import { describe, expect, it, vi } from 'vitest';
import type { LoadTimes, Recognised } from '../words/protocol.ts';
import { checkText, LineChecker, wordsWanted, type Model } from './lineCheck.ts';

const settle = () => new Promise<void>((r) => setTimeout(r, 0));

/** A model whose load and checks are answered by hand. */
function fake() {
  const loads: { resolve: (t: LoadTimes) => void; reject: (e: Error) => void }[] = [];
  const checks: { resolve: (r: Recognised) => void; reject: (e: Error) => void }[] = [];
  const model = {
    isReady: false as boolean,
    load: () => new Promise<LoadTimes>((resolve, reject) => loads.push({ resolve, reject })),
    recognise: () => new Promise<Recognised>((resolve, reject) => checks.push({ resolve, reject })),
    dispose: vi.fn(),
  } satisfies Model;
  const hear = async (i: number, text: string) => {
    checks[i]!.resolve({ text } as Recognised);
    await settle();
  };
  return { model, loads, checks, hear };
}

async function ready() {
  const f = fake();
  const checker = new LineChecker(true, () => f.model);
  checker.load();
  f.model.isReady = true;
  f.loads[0]!.resolve({} as LoadTimes);
  await settle();
  return { ...f, checker };
}

const audio = () => new Float32Array(100);

describe('line check', () => {
  it('checks lines one at a time, in order', async () => {
    const { checker, checks, hear } = await ready();
    const got: string[] = [];
    checker.check('to be or not to be', audio(), 16000, 10, (v) => got.push(`a ${v}`));
    checker.check('that is the question', audio(), 16000, 10, (v) => got.push(`b ${v}`));
    expect(checks).toHaveLength(1);
    await hear(0, 'TO BE OR NOT TO BE');
    expect(checks).toHaveLength(2);
    checker.tick(1);
    await hear(1, 'la la la');
    checker.tick(2);
    expect(got).toEqual(['a said', 'b not said']);
    expect(checker.last?.heard).toBe('la la la');
    expect(checkText(checker)).toContain('heard “la la la”');
  });

  it('gives up on a late verdict, and carries on after a failed check', async () => {
    const { checker, checks, hear } = await ready();
    const got: string[] = [];
    checker.check('to be', audio(), 16000, 3, (v) => got.push(v));
    checker.tick(3.5);
    expect(got).toEqual(['unchecked']);
    checker.check('to be', audio(), 16000, 20, (v) => got.push(v));
    await hear(0, 'to be'); // the late one: ignored, and the next is sent
    expect(checks).toHaveLength(2);
    checks[1]!.reject(new Error('no memory'));
    await settle();
    checker.tick(4);
    expect(got).toEqual(['unchecked', 'unchecked']);
    expect(checker.ready).toBe(true);
    checker.check('to be', audio(), 16000, 20, (v) => got.push(v));
    await hear(2, 'to be');
    checker.tick(5);
    expect(got.at(-1)).toBe('said');
  });

  it('says nothing about a speech that was thrown away', async () => {
    const { checker, hear } = await ready();
    const done = vi.fn();
    checker.check('to be', audio(), 16000, 10, done);
    checker.cancel();
    await hear(0, 'to be');
    checker.tick(1);
    expect(done).not.toHaveBeenCalled();
  });

  it('leaves lines unchecked until the model is ready, and if it fails to load', async () => {
    const f = fake();
    const checker = new LineChecker(true, () => f.model);
    checker.load();
    const got: string[] = [];
    checker.check('to be', audio(), 16000, 10, (v) => got.push(v));
    checker.tick(1);
    expect(got).toEqual(['unchecked']);
    f.loads[0]!.reject(new Error('Could not download tokens.txt'));
    await settle();
    expect(checkText(checker)).toBe('Word check: failed: Could not download tokens.txt');
    checker.dispose();
    expect(f.model.dispose).toHaveBeenCalled();
    expect(checker.status.state).toBe('off');
  });

  it('is off with ?words=off or when saving data', () => {
    expect(wordsWanted('https://x.test/#/play', false)).toBe(true);
    expect(wordsWanted('https://x.test/#/play?words=off', false)).toBe(false);
    expect(wordsWanted('https://x.test/?words=off#/play', false)).toBe(false);
    expect(wordsWanted('https://x.test/#/play', true)).toBe(false);
    const create = vi.fn();
    new LineChecker(false, create).load();
    expect(create).not.toHaveBeenCalled();
  });
});
