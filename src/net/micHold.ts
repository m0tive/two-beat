/**
 * Keeps the microphone open for a short, capped stretch while a connection is being set up, so
 * browsers that hide local IPs (mDNS) until a capture is active show the real ones. Browser glue.
 * Never held while idle: each hold is tied to one connection attempt and always released.
 */
import {
  micResultFromError,
  type AddrClass,
  type MicHold,
  type MicResult,
  type MicStopReason,
} from './diagnose.ts';

const ACQUIRE_TIMEOUT_MS = 4000;

export class MicHolder {
  readonly holds: MicHold[] = [];
  private stream: MediaStream | null = null;
  private current: MicHold | null = null;
  private capTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private rel: () => number,
    private onChange: (open: boolean, note: string | null) => void,
    private hostClassesSince: (kind: MicHold['kind'], ref: number) => AddrClass[],
    private constraints: () => MediaTrackConstraints | boolean = () => true,
  ) {}

  get live(): boolean {
    return this.stream !== null;
  }

  /** Forget everything (a fresh start). */
  reset(): void {
    this.release('restarted');
    this.holds.length = 0;
  }

  private begin(
    stream: MediaStream,
    kind: MicHold['kind'],
    ref: number,
    startReason: string,
    acquireMs: number,
    capMs: number,
  ): void {
    this.release('next-attempt');
    this.stream = stream;
    const h: MicHold = {
      kind,
      ref,
      startReason,
      startedAtMs: Math.round(this.rel()),
      stoppedAtMs: null,
      heldMs: null,
      stopReason: null,
      acquireMs,
      result: 'granted',
      localHostClasses: [],
      realHostIp: null,
    };
    this.current = h;
    this.holds.push(h);
    clearTimeout(this.capTimer);
    this.capTimer = setTimeout(() => this.release('cap'), capMs);
    this.onChange(true, 'Mic open while connecting…');
  }

  /** Take over a stream the caller already got inside a tap. */
  adopt(
    stream: MediaStream,
    kind: MicHold['kind'],
    ref: number,
    startReason: string,
    capMs: number,
  ): void {
    this.begin(stream, kind, ref, startReason, 0, capMs);
  }

  /** The hold now serves a different attempt (the carried-over tap stream joins attempt 1). */
  retag(kind: MicHold['kind'], ref: number, capMs: number): void {
    if (!this.current) return;
    clearTimeout(this.capTimer);
    this.capTimer = setTimeout(() => this.release('cap'), capMs);
    this.current.kind = kind;
    this.current.ref = ref;
  }

  /** Ask for the mic and hold it. Resolves with the outcome; a late stream is stopped at once. */
  async acquire(
    kind: MicHold['kind'],
    ref: number,
    startReason: string,
    capMs: number,
  ): Promise<MicResult> {
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md?.getUserMedia) return this.failed(kind, ref, startReason, 'unsupported', 0);
    const t0 = this.rel();
    const pending = md.getUserMedia({ audio: this.constraints() });
    const out = await Promise.race([
      pending.then(
        (st) => ({ st }) as const,
        (e: unknown) => ({ e }) as const,
      ),
      new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ACQUIRE_TIMEOUT_MS)),
    ]);
    const ms = Math.round(this.rel() - t0);
    if (out === 'timeout') {
      void pending.then(
        (st) => st.getTracks().forEach((t) => t.stop()),
        () => undefined,
      );
      return this.failed(kind, ref, startReason, 'timeout', ms);
    }
    if ('st' in out) {
      this.begin(out.st, kind, ref, startReason, ms, capMs);
      return 'granted';
    }
    return this.failed(
      kind,
      ref,
      startReason,
      micResultFromError((out.e as { name?: string } | null)?.name),
      ms,
    );
  }

  /** A hold that never started: still recorded, so the report shows why the mic was not open. */
  private failed(
    kind: MicHold['kind'],
    ref: number,
    startReason: string,
    result: MicResult,
    acquireMs: number,
  ): MicResult {
    const at = Math.round(this.rel());
    this.holds.push({
      kind,
      ref,
      startReason,
      startedAtMs: at,
      stoppedAtMs: at,
      heldMs: 0,
      stopReason: null,
      acquireMs,
      result,
      localHostClasses: [],
      realHostIp: null,
    });
    return result;
  }

  release(reason: MicStopReason): void {
    clearTimeout(this.capTimer);
    const h = this.current;
    const st = this.stream;
    this.stream = null;
    this.current = null;
    if (st) st.getTracks().forEach((t) => t.stop());
    if (h && h.stoppedAtMs === null) {
      h.stoppedAtMs = Math.round(this.rel());
      h.heldMs = h.stoppedAtMs - h.startedAtMs;
      h.stopReason = reason;
      const classes = [...new Set(this.hostClassesSince(h.kind, h.ref))];
      h.localHostClasses = classes;
      h.realHostIp =
        classes.length === 0 ? null : classes.some((c) => c !== 'mdns' && c !== 'none');
    }
    this.onChange(false, null);
  }
}
