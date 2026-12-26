import { describe, expect, it } from 'vitest';
import { RUNTIME_FILE, type FileSpec } from './manifest.ts';

// Node's file reader, typed here so that Node's types stay out of the app's code.
const fsName: string = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as {
  readFileSync(path: string): Uint8Array<ArrayBuffer>;
};

async function matches(spec: FileSpec, path: string) {
  const bytes = new Uint8Array(fs.readFileSync(path));
  expect(bytes.byteLength).toBe(spec.bytes);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  expect([...digest].map((b) => b.toString(16).padStart(2, '0')).join('')).toBe(spec.sha256);
}

describe('manifest', () => {
  it('names the installed runtime (update it with the package)', async () => {
    await matches(RUNTIME_FILE, `node_modules/onnxruntime-web/dist/${RUNTIME_FILE.name}`);
  });
});
