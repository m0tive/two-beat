import { beforeAll, describe, expect, it } from 'vitest';
import { download, type Sources, type Wanted } from './download.ts';

const bytes = new TextEncoder().encode('a small synthetic file');
const file: Wanted = {
  name: 'f.bin',
  url: 'https://example.test/f.bin',
  bytes: bytes.length,
  sha256: '',
};

beforeAll(async () => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  file.sha256 = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
});

function fakes(serve: () => Response) {
  const kept = new Map<string, Uint8Array>();
  let asked = 0;
  const cache = {
    match: (url: string) =>
      Promise.resolve(kept.has(url) ? new Response(kept.get(url)!.slice()) : undefined),
    put: async (url: string, r: Response) => {
      kept.set(url, new Uint8Array(await r.arrayBuffer()));
    },
    delete: (url: string) => Promise.resolve(kept.delete(url)),
    keys: () => Promise.resolve([]),
  };
  const sources: Sources = {
    fetch: () => {
      asked++;
      return Promise.resolve(serve());
    },
    caches: { open: () => Promise.resolve(cache as unknown as Cache) },
    subtle: crypto.subtle,
  };
  return { sources, kept, asked: () => asked };
}

const good = () => new Response(bytes.slice());
const run = (s: Sources) => download([file], () => undefined, s);

describe('download', () => {
  it('fetches once, keeps it, and uses the kept copy next time', async () => {
    const f = fakes(good);
    const progress: number[] = [];
    const first = await download([file], (n) => progress.push(n), f.sources);
    expect(first).toMatchObject({ cached: 0, fetched: bytes.length, hashed: true });
    expect(progress.at(-1)).toBe(bytes.length);
    const second = await run(f.sources);
    expect(second).toMatchObject({ cached: 1, fetched: 0 });
    expect(f.asked()).toBe(1);
  });

  it('throws a kept copy away if it does not match', async () => {
    const f = fakes(good);
    f.kept.set(file.url, new Uint8Array(bytes.length));
    expect(await run(f.sources)).toMatchObject({ cached: 0, fetched: bytes.length });
  });

  it('refuses a missing, wrong or unreachable file, and does not keep it', async () => {
    const missing = fakes(() => new Response('no', { status: 404 }));
    await expect(run(missing.sources)).rejects.toThrow(/404.*may not be published/);
    const page = fakes(() => new Response('<!doctype html>'));
    await expect(run(page.sources)).rejects.toThrow(/not the expected file \(got 15 bytes/);
    const altered = fakes(() => new Response(new Uint8Array(bytes.length)));
    await expect(run(altered.sources)).rejects.toThrow(/contents do not match/);
    expect(altered.kept.size).toBe(0);
    const offline = fakes(good);
    offline.sources.fetch = () => Promise.reject(new TypeError('offline'));
    await expect(run(offline.sources)).rejects.toThrow(/Check the connection/);
  });

  it('works where storage is refused', async () => {
    const f = fakes(good);
    f.sources.caches = { open: () => Promise.reject(new Error('denied')) };
    expect(await run(f.sources)).toMatchObject({ cached: 0, fetched: bytes.length });
  });
});
