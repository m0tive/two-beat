// Speech recognition off the main thread: ONNX Runtime Web (WebAssembly, one thread, as GitHub
// Pages cannot send the headers that threads need). Audio arrives, is turned into text, and is
// gone; nothing is kept between checks.
import * as ort from 'onnxruntime-web/wasm';
import glueUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import runtimeUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import { greedyDecode, parseTokens, tokensToWords, wordsToText } from './decode.ts';
import { download } from './download.ts';
import { BINS } from './fbank.ts';
import { MODEL_BASE, MODEL_FILES, RUNTIME_FILE } from './manifest.ts';
import { encoderInput } from './prep.ts';
import type { FromWorker, Recognised, ToWorker } from './protocol.ts';

const scope = self as unknown as {
  postMessage(m: FromWorker): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
};

// The runtime creates its own memory; keep a hold of it to report how big it grows.
let memory: WebAssembly.Memory | null = null;
const keep = (m: WebAssembly.Memory) => {
  memory = m;
};
WebAssembly.Memory = class extends WebAssembly.Memory {
  constructor(d: WebAssembly.MemoryDescriptor) {
    super(d);
    keep(this);
  }
};
const wasmBytes = () => memory?.buffer.byteLength ?? null;

const WIDTH = 160;
let loaded: {
  encoder: ort.InferenceSession;
  decoder: ort.InferenceSession;
  joiner: ort.InferenceSession;
  pieces: string[];
} | null = null;

async function load() {
  const t0 = performance.now();
  const files = [
    { ...RUNTIME_FILE, url: new URL(runtimeUrl, self.location.href).href },
    ...MODEL_FILES.map((f) => ({
      ...f,
      url: new URL(MODEL_BASE + f.name, self.location.href).href,
    })),
  ];
  const got = await download(
    files,
    (n, total) => scope.postMessage({ type: 'progress', loaded: n, total }),
    { fetch: (u) => fetch(u), caches: self.caches, subtle: self.crypto.subtle },
  );
  const filesMs = performance.now() - t0;
  scope.postMessage({ type: 'starting' });
  const [runtime, encoder, decoder, joiner, tokens] = got.buffers as [
    ArrayBuffer,
    ArrayBuffer,
    ArrayBuffer,
    ArrayBuffer,
    ArrayBuffer,
  ];
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = { mjs: new URL(glueUrl, self.location.href).href };
  ort.env.wasm.wasmBinary = runtime;
  const session = (bytes: ArrayBuffer) =>
    ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] });
  // One at a time: less memory at the peak than all at once.
  loaded = {
    encoder: await session(encoder),
    decoder: await session(decoder),
    joiner: await session(joiner),
    pieces: parseTokens(new TextDecoder().decode(tokens)),
  };
  const totalMs = performance.now() - t0;
  scope.postMessage({
    type: 'ready',
    times: {
      filesMs,
      sessionsMs: totalMs - filesMs,
      totalMs,
      cachedFiles: got.cached,
      files: files.length,
      fetchedBytes: got.fetched,
      hashed: got.hashed,
      wasmBytes: wasmBytes(),
    },
  });
}

async function recognise(samples: Float32Array, rate: number): Promise<Recognised> {
  if (!loaded) throw new Error('The model is not loaded');
  const { encoder, decoder, joiner, pieces } = loaded;
  const t0 = performance.now();
  const input = encoderInput(samples, rate);
  const t1 = performance.now();
  const out = await encoder.run({
    x: new ort.Tensor('float32', input.data, [1, input.frames, BINS]),
    x_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(input.frames)), [1]),
  });
  const frames = Number((out['enc_lens'] as ort.Tensor).data[0]);
  const { ids, at } = await greedyDecode(
    (out['enc'] as ort.Tensor).data as Float32Array,
    frames,
    WIDTH,
    {
      async decode(context) {
        const y = new ort.Tensor('int64', BigInt64Array.from(context, BigInt), [1, context.length]);
        return (await decoder.run({ y }))['d']!.data as Float32Array;
      },
      async join(frame, decoded) {
        const r = await joiner.run({
          e: new ort.Tensor('float32', frame, [1, WIDTH]),
          d: new ort.Tensor('float32', decoded, [1, WIDTH]),
        });
        return r['logit']!.data as Float32Array;
      },
    },
  );
  const words = tokensToWords(ids, at, pieces);
  return {
    text: wordsToText(words),
    words,
    featuresMs: t1 - t0,
    modelMs: performance.now() - t1,
    encoderFrames: frames,
    wasmBytes: wasmBytes(),
  };
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'load') {
    load().catch((err: unknown) =>
      scope.postMessage({ type: 'error', id: null, message: message(err) }),
    );
  } else {
    recognise(m.samples, m.rate).then(
      (result) => scope.postMessage({ type: 'result', id: m.id, result }),
      (err: unknown) => scope.postMessage({ type: 'error', id: m.id, message: message(err) }),
    );
  }
};
