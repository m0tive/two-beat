// The page's side of the recognition worker: one load, one check at a time, and `dispose` gives the
// memory back.
import type { FromWorker, LoadTimes, Recognised, ToWorker } from './protocol.ts';

export interface WorkerLike {
  postMessage(m: ToWorker, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
}

const newWorker = (): WorkerLike =>
  new Worker(new URL('./recognise.worker.ts', import.meta.url), { type: 'module' });

interface Waiting<T> {
  resolve: (v: T) => void;
  reject: (e: Error) => void;
}

export class Recogniser {
  private worker: WorkerLike | null = null;
  private loading: (Waiting<LoadTimes> & { progress: Progress }) | null = null;
  private check: (Waiting<Recognised> & { id: number }) | null = null;
  private ready = false;
  private nextId = 1;

  constructor(private create: () => WorkerLike = newWorker) {}

  get isReady(): boolean {
    return this.ready;
  }

  get busy(): boolean {
    return this.check !== null;
  }

  load(progress: Progress): Promise<LoadTimes> {
    if (this.loading) return Promise.reject(new Error('Already loading'));
    this.dispose();
    const worker = this.create();
    this.worker = worker;
    worker.onmessage = (e) => this.receive(e.data);
    // A worker that dies (out of memory, a script that will not load) says little: say what we can.
    worker.onerror = (e) => {
      e.preventDefault?.(); // handled here: the page's own error handlers must not see it
      this.fail(new Error(`The recognition worker stopped: ${e.message || 'no reason given'}`));
    };
    return new Promise((resolve, reject) => {
      this.loading = { resolve, reject, progress };
      worker.postMessage({ type: 'load' });
    });
  }

  /** `samples` is handed over to the worker and cannot be used here again. */
  recognise(samples: Float32Array, rate: number): Promise<Recognised> {
    const worker = this.worker;
    if (!worker || !this.ready) return Promise.reject(new Error('The model is not loaded'));
    if (this.check) return Promise.reject(new Error('A check is already running'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.check = { resolve, reject, id };
      worker.postMessage({ type: 'recognise', id, samples, rate }, [samples.buffer]);
    });
  }

  dispose(): void {
    this.fail(new Error('The model was unloaded'));
  }

  private fail(error: Error) {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    const { loading, check } = this;
    this.loading = null;
    this.check = null;
    loading?.reject(error);
    check?.reject(error);
  }

  private receive(m: FromWorker) {
    if (m.type === 'progress') this.loading?.progress(m.loaded, m.total);
    else if (m.type === 'starting') this.loading?.progress(null, null);
    else if (m.type === 'ready') {
      this.ready = true;
      this.loading?.resolve(m.times);
      this.loading = null;
    } else if (m.type === 'result' && m.id === this.check?.id) {
      this.check.resolve(m.result);
      this.check = null;
    } else if (m.type === 'error') {
      if (m.id === null) this.fail(new Error(m.message));
      else if (m.id === this.check?.id) {
        this.check.reject(new Error(m.message));
        this.check = null;
      }
    }
  }
}

/** Bytes so far and in all; (null, null) once the files are in and the model is starting. */
export type Progress = (loaded: number | null, total: number | null) => void;
