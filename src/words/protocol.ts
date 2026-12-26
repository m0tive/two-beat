// Messages between the page and the recognition worker.
import type { HeardWord } from './decode.ts';

export interface LoadTimes {
  /** Getting the files (network or cache), ms. */
  filesMs: number;
  /** Starting the runtime and building the three networks, ms. */
  sessionsMs: number;
  totalMs: number;
  cachedFiles: number;
  files: number;
  fetchedBytes: number;
  hashed: boolean;
  /** Size of the WebAssembly memory after loading, if it could be seen. */
  wasmBytes: number | null;
}

export interface Recognised {
  text: string;
  /** The same words, each with when it was heard. */
  words: HeardWord[];
  featuresMs: number;
  modelMs: number;
  encoderFrames: number;
  wasmBytes: number | null;
}

export type ToWorker =
  { type: 'load' } | { type: 'recognise'; id: number; samples: Float32Array; rate: number };

export type FromWorker =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'starting' }
  | { type: 'ready'; times: LoadTimes }
  | { type: 'result'; id: number; result: Recognised }
  | { type: 'error'; id: number | null; message: string };
