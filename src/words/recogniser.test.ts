import { describe, expect, it } from 'vitest';
import type { FromWorker, LoadTimes, Recognised, ToWorker } from './protocol.ts';
import { Recogniser, type WorkerLike } from './recogniser.ts';

function fake() {
  const sent: ToWorker[] = [];
  let ended = false;
  const worker: WorkerLike = {
    postMessage: (m) => void sent.push(m),
    terminate: () => (ended = true),
    onmessage: null,
    onerror: null,
  };
  const say = (data: FromWorker) => worker.onmessage?.({ data } as MessageEvent<FromWorker>);
  return { worker, sent, say, ended: () => ended };
}

async function loaded() {
  const f = fake();
  const r = new Recogniser(() => f.worker);
  const done = r.load(() => undefined);
  f.say({ type: 'ready', times: {} as LoadTimes });
  await done;
  return { f, r };
}

describe('recogniser', () => {
  it('never runs two checks at once', async () => {
    const { f, r } = await loaded();
    const first = r.recognise(new Float32Array(4), 16000);
    expect(r.busy).toBe(true);
    await expect(r.recognise(new Float32Array(4), 16000)).rejects.toThrow(/already/);
    f.say({ type: 'result', id: 1, result: { text: 'to be' } as Recognised });
    await expect(first).resolves.toMatchObject({ text: 'to be' });
    expect(r.busy).toBe(false);
  });

  it('gives up cleanly when disposed or when the worker dies', async () => {
    const { f, r } = await loaded();
    const check = r.recognise(new Float32Array(4), 16000);
    r.dispose();
    await expect(check).rejects.toThrow(/unloaded/);
    expect(f.ended()).toBe(true);
    await expect(r.recognise(new Float32Array(4), 16000)).rejects.toThrow(/not loaded/);

    const g = fake();
    const s = new Recogniser(() => g.worker);
    const load = s.load(() => undefined);
    g.worker.onerror?.({ message: 'out of memory' } as ErrorEvent);
    await expect(load).rejects.toThrow(/out of memory/);
    expect(g.ended()).toBe(true);
  });

  it('reports a failed load from the worker', async () => {
    const f = fake();
    const r = new Recogniser(() => f.worker);
    const load = r.load(() => undefined);
    f.say({ type: 'error', id: null, message: 'no model' });
    await expect(load).rejects.toThrow('no model');
  });
});
