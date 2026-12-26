// Fetching the files: from the Cache API when an earlier visit kept them, otherwise from our site
// with progress. Either way size and hash are checked before the bytes are used.
import type { FileSpec } from './manifest.ts';

export const CACHE_NAME = 'two-beat-word-model-v1';

export interface Wanted extends FileSpec {
  url: string;
}

export interface Downloaded {
  buffers: ArrayBuffer[];
  /** How many files came from the cache. */
  cached: number;
  /** Bytes read from the network (after any compression was undone). */
  fetched: number;
  /** Whether SHA-256 could be checked (it needs a secure context). */
  hashed: boolean;
}

export interface Sources {
  fetch: (url: string) => Promise<Response>;
  caches?: Pick<CacheStorage, 'open'>;
  subtle?: Pick<SubtleCrypto, 'digest'>;
}

async function problem(
  buffer: ArrayBuffer,
  file: FileSpec,
  subtle: Sources['subtle'],
): Promise<string | null> {
  if (buffer.byteLength !== file.bytes) {
    return `got ${buffer.byteLength} bytes, expected ${file.bytes}`;
  }
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', buffer);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex === file.sha256 ? null : 'the contents do not match';
}

async function readWithProgress(response: Response, on: (bytes: number) => void) {
  if (!response.body) {
    const all = await response.arrayBuffer();
    on(all.byteLength);
    return all;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
    on(total);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out.buffer;
}

export async function download(
  files: readonly Wanted[],
  onProgress: (loaded: number, total: number) => void,
  sources: Sources,
): Promise<Downloaded> {
  const total = files.reduce((n, f) => n + f.bytes, 0);
  // Storage can be refused (private browsing, full disk): then just download.
  const cache = await sources.caches?.open(CACHE_NAME).catch(() => undefined);
  const buffers: ArrayBuffer[] = [];
  let done = 0;
  let cached = 0;
  let fetched = 0;
  for (const file of files) {
    onProgress(done, total);
    let buffer: ArrayBuffer | null = null;
    const hit = await cache?.match(file.url).catch(() => undefined);
    if (hit) {
      const kept = await hit.arrayBuffer().catch(() => null);
      if (kept && (await problem(kept, file, sources.subtle)) === null) {
        buffer = kept;
        cached++;
      } else await cache?.delete(file.url).catch(() => false);
    }
    if (!buffer) {
      let response: Response;
      try {
        response = await sources.fetch(file.url);
      } catch {
        throw new Error(`Could not download ${file.name}. Check the connection and try again.`);
      }
      if (!response.ok) {
        throw new Error(
          `Could not download ${file.name} (HTTP ${response.status}).` +
            (response.status === 404 ? ' The speech model may not be published yet.' : ''),
        );
      }
      try {
        buffer = await readWithProgress(response, (n) => onProgress(done + n, total));
      } catch {
        throw new Error(`The download of ${file.name} broke off. Try again.`);
      }
      const wrong = await problem(buffer, file, sources.subtle);
      if (wrong) {
        throw new Error(
          `${file.name} is not the expected file (${wrong}). The speech model may not be published yet.`,
        );
      }
      fetched += buffer.byteLength;
      await cache?.put(file.url, new Response(buffer.slice(0))).catch(() => undefined);
    }
    buffers.push(buffer);
    done += file.bytes;
  }
  onProgress(total, total);
  // Entries from older builds (the runtime's name changes) are not worth their space.
  const keep = new Set(files.map((f) => new URL(f.url, 'http://x').pathname));
  for (const key of (await cache?.keys().catch(() => undefined)) ?? []) {
    if (!keep.has(new URL(key.url).pathname)) await cache?.delete(key).catch(() => false);
  }
  return { buffers, cached, fetched, hashed: !!sources.subtle };
}
