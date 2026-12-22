/**
 * The audio half of the link: the call's silent placeholder stream, the mic, the sender swap that
 * implements push-to-talk, the far side's stream (played, and listened to for level), and mute.
 *
 * PeerJS cannot add tracks after the call starts, so each phone enters the call with a silent track
 * and push-to-talk swaps the sender's track (RTCRtpSender.replaceTrack) between the mic and nothing.
 */
import type { PttStrategy } from './ptt.ts';
import { SEND_CHAIN, type SendChainReport, applyRamp, dbToGain, planRamp } from './sendChain.ts';

export interface MicOptions {
  /** true = browser voice processing (echo cancellation, noise suppression, auto gain). */
  processing: boolean;
  /** Makeup gain (dB) override for the sent voice, from ?send-gain=; null = SEND_CHAIN.makeupDb. */
  makeupDb?: number | null;
}

/** The processed copy of the mic that is sent to the partner (see sendChain.ts). */
interface SendPath {
  source: MediaStreamAudioSourceNode;
  nodes: AudioNode[];
  gate: GainNode;
  dest: MediaStreamAudioDestinationNode;
  track: MediaStreamTrack;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function rmsDb(buf: Float32Array<ArrayBufferLike>): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] as number;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / Math.max(1, buf.length));
  return rms > 1e-7 ? 20 * Math.log10(rms) : -140;
}

/**
 * Mic constraints for every getUserMedia on the link page. The mic held open while connecting
 * must ask for the same processing as the push-to-talk mic: Firefox shares one capture per
 * device, so a held `{audio: true}` track forced echo cancellation, noise suppression and auto
 * gain onto the push-to-talk track (seen in a two-phone Firefox report).
 */
export function micConstraints(processing: boolean): MediaTrackConstraints {
  return {
    echoCancellation: processing,
    noiseSuppression: processing,
    autoGainControl: processing,
  };
}

export class AudioLink {
  readonly ctx: AudioContext;
  readonly element: HTMLAudioElement;
  private readonly silentDest: MediaStreamAudioDestinationNode;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Float32Array<ArrayBuffer> | null = null;
  private remoteSource: MediaStreamAudioSourceNode | null = null;
  private pc: RTCPeerConnection | null = null;
  private mic: MediaStream | null = null;
  private micTrack: MediaStreamTrack | null = null;
  private path: SendPath | null = null;
  /** Bumped on every send(on/off) so a stale fade-in or detach gives up. */
  private sendSeq = 0;
  micSettings: MediaTrackSettings | null = null;

  constructor() {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctor({ latencyHint: 'interactive' });
    this.silentDest = this.ctx.createMediaStreamDestination();
    this.element = document.createElement('audio');
    this.element.autoplay = true;
    this.element.setAttribute('playsinline', '');
    this.element.style.display = 'none';
    document.body.appendChild(this.element);
  }

  /** Call from a tap. */
  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => undefined);
  }

  /** The stream to enter a call with: a silent track that stands in for "no mic". */
  get silentStream(): MediaStream {
    return this.silentDest.stream;
  }

  /** Remember the call's peer connection and play what comes back. */
  attach(pc: RTCPeerConnection, remote: MediaStream | null): void {
    this.pc = pc;
    if (remote) this.setRemote(remote);
  }

  setRemote(remote: MediaStream): void {
    if (this.element.srcObject === remote) return;
    this.element.srcObject = remote;
    this.remoteSource?.disconnect();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyserBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.remoteSource = this.ctx.createMediaStreamSource(remote);
    this.remoteSource.connect(this.analyser);
  }

  /** Try to start playback; false means the browser wants another tap. */
  async play(): Promise<boolean> {
    try {
      await this.element.play();
      return true;
    } catch {
      return false;
    }
  }

  get playing(): boolean {
    return !this.element.paused && this.element.srcObject !== null;
  }

  /** Current level of the incoming stream, dBFS, or null before a stream exists. */
  levelDb(): number | null {
    if (!this.analyser || !this.analyserBuf) return null;
    this.analyser.getFloatTimeDomainData(this.analyserBuf);
    return rmsDb(this.analyserBuf);
  }

  setIncomingMuted(muted: boolean): void {
    this.element.muted = muted;
  }

  private sender(): RTCRtpSender | null {
    const senders = this.pc?.getSenders() ?? [];
    return senders.find((s) => s.track?.kind === 'audio') ?? senders[0] ?? null;
  }

  async openMic(opts: MicOptions): Promise<MediaTrackSettings> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: micConstraints(opts.processing),
    });
    this.mic = stream;
    this.micTrack = stream.getAudioTracks()[0] ?? null;
    // The raw track stays enabled for anything that reads it; nothing leaves the phone until the
    // gate of the send path opens (and the sender carries the path's track).
    this.path = this.micTrack ? this.buildPath(stream, opts) : null;
    this.micSettings = this.micTrack?.getSettings() ?? {};
    return this.micSettings;
  }

  /** raw mic -> [high-pass -> compressor -> makeup -> limiter] -> gate -> destination. The gate starts shut. */
  private buildPath(stream: MediaStream, opts: MicOptions): SendPath {
    const ctx = this.ctx;
    const source = ctx.createMediaStreamSource(stream);
    const gate = ctx.createGain();
    gate.gain.value = 0;
    const dest = ctx.createMediaStreamDestination();
    const nodes: AudioNode[] = [];
    let last: AudioNode = source;
    if (!opts.processing) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = SEND_CHAIN.highpassHz;
      const setComp = (c: DynamicsCompressorNode, p: SendChainReport['comp']): void => {
        c.threshold.value = p.thresholdDb;
        c.knee.value = p.kneeDb;
        c.ratio.value = p.ratio;
        c.attack.value = p.attackMs / 1000;
        c.release.value = p.releaseMs / 1000;
      };
      const comp = ctx.createDynamicsCompressor();
      setComp(comp, SEND_CHAIN.comp);
      const makeup = ctx.createGain();
      makeup.gain.value = dbToGain(opts.makeupDb ?? SEND_CHAIN.makeupDb);
      const limiter = ctx.createDynamicsCompressor();
      setComp(limiter, SEND_CHAIN.limiter);
      nodes.push(hp, comp, makeup, limiter);
      for (const n of nodes) {
        last.connect(n);
        last = n;
      }
    }
    last.connect(gate);
    gate.connect(dest);
    nodes.push(gate);
    return {
      source,
      nodes,
      gate,
      dest,
      track: dest.stream.getAudioTracks()[0] as MediaStreamTrack,
    };
  }

  private fade(path: SendPath, to: number, ms: number): void {
    const g = path.gate.gain;
    applyRamp(g, planRamp(g.value, to, this.ctx.currentTime, ms));
  }

  private teardownPath(path: SendPath): void {
    path.source.disconnect();
    for (const n of path.nodes) n.disconnect();
    path.track.stop();
  }

  get micOpen(): boolean {
    return this.mic !== null;
  }

  async send(on: boolean, strategy: PttStrategy): Promise<void> {
    const sender = this.sender();
    const path = this.path;
    const seq = ++this.sendSeq;
    if (on) {
      if (!path) return;
      await this.resume(); // a suspended context would send silence and never ramp
      // The path's track is silent (gate shut) until the ramp below, so switching it in is click-free.
      if (sender && sender.track !== path.track) await sender.replaceTrack(path.track);
      if (seq !== this.sendSeq || this.path !== path) return; // released meanwhile
      this.fade(path, 1, SEND_CHAIN.fadeInMs);
      return;
    }
    if (path) {
      this.fade(path, 0, SEND_CHAIN.fadeOutMs);
      await sleep(SEND_CHAIN.fadeOutMs + 10);
      if (seq !== this.sendSeq) return; // pressed again during the fade
    }
    if (strategy === 'keep-open') return;
    if (sender) await this.detach(sender);
  }

  /** Stop sending the mic. replaceTrack(null) ends the RTP stream; fall back to the silent track. */
  private async detach(sender: RTCRtpSender): Promise<void> {
    try {
      await sender.replaceTrack(null);
    } catch {
      await sender.replaceTrack(this.silentDest.stream.getAudioTracks()[0] ?? null).catch(() => {});
    }
  }

  closeMic(): void {
    const sender = this.sender();
    const path = this.path;
    const stream = this.mic;
    this.mic = null;
    this.micTrack = null;
    this.path = null;
    this.sendSeq++;
    const finish = (): void => {
      if (sender && path && sender.track === path.track) void this.detach(sender);
      stream?.getTracks().forEach((t) => t.stop());
      if (path) this.teardownPath(path);
    };
    if (path) {
      // Let a fade-out in progress finish (release closes the mic straight after send(false)).
      this.fade(path, 0, SEND_CHAIN.fadeOutMs);
      setTimeout(finish, SEND_CHAIN.fadeOutMs + 10);
    } else finish();
  }

  destroy(): void {
    this.closeMic();
    this.remoteSource?.disconnect();
    this.element.srcObject = null;
    this.element.remove();
    void this.ctx.close().catch(() => {});
  }

  /** Map a performance.now() time (ms) to AudioContext time (s) for scheduling. */
  perfToAudioTime(perfMs: number): number {
    const ts =
      typeof this.ctx.getOutputTimestamp === 'function' ? this.ctx.getOutputTimestamp() : null;
    if (
      ts &&
      ts.contextTime !== undefined &&
      ts.performanceTime !== undefined &&
      ts.contextTime > 0
    ) {
      return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
    }
    return this.ctx.currentTime + (perfMs - performance.now()) / 1000;
  }

  clockInfo(): { outputLatencyMs?: number; baseLatencyMs?: number; method: string } {
    const info: { outputLatencyMs?: number; baseLatencyMs?: number; method: string } = {
      method:
        typeof this.ctx.getOutputTimestamp === 'function'
          ? 'getOutputTimestamp'
          : 'currentTime+performance.now',
    };
    if (typeof this.ctx.outputLatency === 'number')
      info.outputLatencyMs = this.ctx.outputLatency * 1000;
    if (typeof this.ctx.baseLatency === 'number') info.baseLatencyMs = this.ctx.baseLatency * 1000;
    return info;
  }

  /** A short click on the shared beat at `perfMs` (accent on the first beat). */
  beep(perfMs: number, accent: boolean): void {
    const t = Math.max(this.ctx.currentTime, this.perfToAudioTime(perfMs));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = accent ? 1320 : 880;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }
}
