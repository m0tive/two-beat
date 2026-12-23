import type { AudioEngine } from '../audio/api.ts';
import { getAudioSession } from '../mic/engine.ts';
import { audioConstraintsFor, type Candidate, type SettingResult } from './speakerExperiment.ts';
import { sleep } from '../mic/util.ts';

const peakDb = (peak: number) => (peak > 0 ? Math.round(20 * Math.log10(peak) * 10) / 10 : -120);

/**
 * Try one audio-session setting on a fresh AudioContext + mic stream, play a 1 s tone and measure
 * what the mic heard. Must be called straight from a tap: everything that needs the gesture (the
 * context resume, the session change, getUserMedia) is started before the first await.
 *
 * What it does, in order:
 *  1. Releases the engine's own mic (engine.stop(): session type goes playback, then auto) so
 *     the setting under test is not confounded by the engine's earlier 'play-and-record'.
 *  2. Applies `candidate.before` (nothing for "untouched"), then getUserMedia with the engine's
 *     constraints (no echo cancellation, noise suppression or AGC), then `candidate.afterMic`.
 *  3. Reads back audioSession.type, the track's settings, context state and latencies, plays the tone,
 *     measures mic peak dB before and during it.
 *  4. Tears down its own stream/context and, if the engine's mic was live, starts it again
 *     (engine.start() sets the engine's normal session type).
 */
export async function runSpeakerCandidate(
  candidate: Candidate,
  engine: AudioEngine | null,
): Promise<SettingResult> {
  const session = getAudioSession();
  const read = () => session?.type ?? null;
  const result: SettingResult = {
    id: candidate.id,
    typeBefore: null,
    typeAfterSet: null,
    typeDuring: null,
    micTrack: null,
    contextState: 'unknown',
    requested: null,
    trackSettings: null,
    outputLatency: null,
    baseLatency: null,
    micBeforeDb: null,
    micDuringDb: null,
  };
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let timer: number | undefined;
  let wasLive = false;
  try {
    // ---- synchronous part, inside the user gesture ----
    wasLive = engine?.state === 'live';
    engine?.stop();
    result.typeBefore = read();
    ctx = new AudioContext();
    const resumed = ctx.resume();
    const setType = (t: string | null) => {
      if (t === null || !session) return;
      try {
        session.type = t;
      } catch (e) {
        result.threw = true; // the browser refused this setting: record it as an error
        result.error = `could not set type "${t}": ${String(e)}`;
      }
    };
    setType(candidate.before);
    const audio = audioConstraintsFor(candidate);
    result.requested = audio;
    const gum = navigator.mediaDevices.getUserMedia({ audio });
    // ---- async part ----
    stream = await Promise.race([
      gum,
      sleep(10000).then(() => {
        throw new Error('getUserMedia took more than 10 s');
      }),
    ]);
    setType(candidate.afterMic);
    await resumed.catch(() => undefined);
    await ctx.resume().catch(() => undefined);
    result.typeAfterSet = read();

    const analyser = new AnalyserNode(ctx, { fftSize: 1024 });
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let phase: 'before' | 'during' = 'before';
    const peaks = { before: 0, during: 0 };
    timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      for (const v of buf) peaks[phase] = Math.max(peaks[phase], Math.abs(v));
    }, 25);
    await sleep(400);

    const t0 = ctx.currentTime + 0.05;
    const osc = new OscillatorNode(ctx, { type: 'sine', frequency: 440 });
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.5, t0 + 0.02);
    gain.gain.setValueAtTime(0.5, t0 + 0.98);
    gain.gain.linearRampToValueAtTime(0, t0 + 1);
    osc.connect(gain).connect(ctx.destination);
    const ended = new Promise<void>((r) => {
      osc.onended = () => r();
    });
    osc.start(t0);
    osc.stop(t0 + 1.01);
    await sleep(150);
    phase = 'during';
    result.typeDuring = read();
    const track = stream.getAudioTracks()[0];
    result.trackSettings = track ? track.getSettings() : null;
    result.outputLatency = Number.isFinite(ctx.outputLatency) ? ctx.outputLatency : null;
    result.baseLatency = Number.isFinite(ctx.baseLatency) ? ctx.baseLatency : null;
    result.micTrack = track
      ? { readyState: track.readyState, muted: track.muted, enabled: track.enabled }
      : null;
    result.contextState = ctx.state;
    await ended;
    result.micBeforeDb = peakDb(peaks.before);
    result.micDuringDb = peakDb(peaks.during);
  } catch (e) {
    result.threw = true;
    result.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    if (ctx) result.contextState = ctx.state;
  } finally {
    window.clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    await ctx?.close().catch(() => undefined);
    // Restore the engine's normal behaviour.
    if (engine && wasLive) {
      try {
        await engine.start();
      } catch (e) {
        result.error = `${result.error ?? ''} engine restart failed: ${String(e)}`.trim();
      }
    } else if (session && !engine) {
      try {
        session.type = 'auto';
      } catch {
        /* ignore */
      }
    }
  }
  return result;
}
