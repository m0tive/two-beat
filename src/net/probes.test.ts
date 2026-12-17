import { describe, expect, it } from 'vitest';
import type { CandSig, PairSnap } from './diagnose.ts';
import {
  initialSeq,
  isRelayPair,
  mainVerdict,
  makeAttemptId,
  mayRetryMain,
  pairOutcome,
  parseAttemptId,
  parseProbeMeta,
  probeIce,
  PROBES,
  probesVerdict,
  probeWorked,
  seqStep,
  seqTimeoutMs,
  winningPair,
  type ProbeRecord,
  type SeqCmd,
  type SeqState,
} from './probes.ts';

const sig = (type: CandSig['type'], cls: CandSig['cls'] = 'private-v4'): CandSig => ({
  type,
  protocol: 'udp',
  cls,
});

function run(events: Parameters<typeof seqStep>[1][], from: SeqState = initialSeq()) {
  let state = from;
  const cmds: SeqCmd[] = [];
  for (const e of events) {
    const r = seqStep(state, e);
    state = r.state;
    cmds.push(...r.cmds);
  }
  return { state, cmds };
}

describe('probe table and ICE', () => {
  it('has the four probes in the agreed order; only the first holds the mic', () => {
    expect(PROBES.map((p) => p.mode)).toEqual(['stun-mic', 'stun', 'relay', 'relay-tls']);
    expect(PROBES.map((p) => p.mic)).toEqual([true, false, false, false]);
    expect(PROBES[2]?.timeoutMs).toBeGreaterThan(PROBES[0]?.timeoutMs ?? 0);
  });
  const relay: RTCIceServer[] = [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    {
      urls: [
        'turn:turn.cloudflare.com:3478?transport=udp',
        'turn:turn.cloudflare.com:3478?transport=tcp',
        'turn:turn.cloudflare.com:80?transport=tcp',
        'turns:turn.cloudflare.com:5349?transport=tcp',
        'turns:turn.cloudflare.com:443?transport=tcp',
      ],
      username: 'u',
      credential: 'c',
    },
  ];
  it('relay probes force the relay policy and use only their own urls; stun probes do not', () => {
    expect(probeIce('stun')?.iceTransportPolicy).toBe('all');
    expect(probeIce('stun')?.iceServers.every((s) => String(s.urls).startsWith('stun:'))).toBe(
      true,
    );
    const udp = probeIce('relay', null, false, relay);
    expect(udp?.iceTransportPolicy).toBe('relay');
    expect(udp?.iceServers.flatMap((s) => s.urls)).toEqual([
      'turn:turn.cloudflare.com:3478?transport=udp',
    ]);
    const tls = probeIce('relay-tls', null, false, relay);
    expect(tls?.iceTransportPolicy).toBe('relay');
    expect(tls?.iceServers.flatMap((s) => s.urls)).toEqual([
      'turns:turn.cloudflare.com:443?transport=tcp',
    ]);
  });
  it('relay probes have nothing to use without credentials (skipped)', () => {
    expect(probeIce('relay')).toBeNull();
    expect(probeIce('relay-tls', null, false, [])).toBeNull();
  });
  it('a forced probe cannot gather anything', () => {
    const b = probeIce('stun', null, true);
    expect(b?.iceServers).toEqual([]);
    expect(b?.iceTransportPolicy).toBe('relay');
  });
});

describe('metadata', () => {
  it('parses probe metadata and rejects junk', () => {
    expect(parseProbeMeta({ probe: 2, mode: 'stun', runId: 3 })).toEqual({
      probe: 2,
      mode: 'stun',
      runId: 3,
    });
    expect(parseProbeMeta({ probe: 2, mode: 'bogus' })).toBeNull();
    expect(parseProbeMeta(undefined)).toBeNull();
    expect(parseProbeMeta({ attemptId: 'x' })).toBeNull();
  });
  it('attempt ids round trip and are bounded', () => {
    expect(parseAttemptId({ attemptId: makeAttemptId('ab12', 2) })).toBe('ab12-2');
    expect(parseAttemptId({})).toBeNull();
    expect(parseAttemptId({ attemptId: 'x'.repeat(100) })?.length).toBe(40);
  });
  it('allows exactly one automatic retry of the main connection', () => {
    expect(mayRetryMain(0)).toBe(true);
    expect(mayRetryMain(1)).toBe(true);
    expect(mayRetryMain(2)).toBe(false);
  });
});

describe('seqStep', () => {
  it('walks one probe through start, ack, go, result', () => {
    const r = run([{ type: 'begin', runId: 1 }]);
    expect(r.cmds).toEqual([{ c: 'send-start', n: 1 }]);
    const a = seqStep(r.state, { type: 'ack', n: 1 });
    expect(a.cmds).toEqual([{ c: 'send-go', n: 1 }]);
    const b = seqStep(a.state, { type: 'result', n: 1 });
    expect(b.cmds).toEqual([
      { c: 'finalize', n: 1, why: null },
      { c: 'send-start', n: 2 },
    ]);
  });
  it('runs all four probes then finishes', () => {
    const ev: Parameters<typeof seqStep>[1][] = [{ type: 'begin', runId: 1 }];
    for (const p of PROBES) ev.push({ type: 'ack', n: p.n }, { type: 'result', n: p.n });
    const r = run(ev);
    expect(r.state.running).toBe(false);
    expect(r.state.done).toEqual([1, 2, 3, 4]);
    expect(r.cmds[r.cmds.length - 1]).toEqual({ c: 'finished', aborted: false });
  });
  it('ignores stale or out-of-order events', () => {
    const s = run([{ type: 'begin', runId: 1 }]).state;
    expect(seqStep(s, { type: 'ack', n: 2 }).cmds).toEqual([]);
    expect(seqStep(s, { type: 'result', n: 1 }).cmds).toEqual([]); // not acked yet
    expect(seqStep(s, { type: 'begin', runId: 9 }).cmds).toEqual([]); // already running
    expect(seqStep(initialSeq(), { type: 'ack', n: 1 }).cmds).toEqual([]);
  });
  it('a missing ack times out, finalises with a reason and moves on', () => {
    const s = run([{ type: 'begin', runId: 1 }]).state;
    const r = seqStep(s, { type: 'timeout', n: 1 });
    expect(r.cmds[0]).toMatchObject({ c: 'finalize', n: 1 });
    expect((r.cmds[0] as { why: string }).why).toMatch(/acknowledged/);
    expect(r.cmds[1]).toEqual({ c: 'send-start', n: 2 });
  });
  it('a missing result times out with its own reason', () => {
    const s = run([
      { type: 'begin', runId: 1 },
      { type: 'ack', n: 1 },
    ]).state;
    const r = seqStep(s, { type: 'timeout', n: 1 });
    expect((r.cmds[0] as { why: string }).why).toMatch(/no result/);
  });
  it('abort finalises the current probe and stops', () => {
    const s = run([{ type: 'begin', runId: 1 }]).state;
    const r = seqStep(s, { type: 'abort' });
    expect(r.cmds).toEqual([
      { c: 'finalize', n: 1, why: 'the main connection dropped' },
      { c: 'finished', aborted: true },
    ]);
    expect(r.state.running).toBe(false);
    expect(seqStep(r.state, { type: 'abort' }).cmds).toEqual([]);
  });
  it('can run again after finishing', () => {
    const first = run([{ type: 'begin', runId: 1 }, { type: 'abort' }]).state;
    expect(seqStep(first, { type: 'begin', runId: 2 }).cmds).toEqual([{ c: 'send-start', n: 1 }]);
  });
  it('timeouts: short for the ack, probe time plus grace for the result, override wins', () => {
    const s0 = run([{ type: 'begin', runId: 1 }]).state;
    const ack = seqTimeoutMs(s0, null) ?? 0;
    const s1 = seqStep(s0, { type: 'ack', n: 1 }).state;
    const res = seqTimeoutMs(s1, null) ?? 0;
    expect(res).toBeGreaterThan(ack);
    expect(seqTimeoutMs(s1, 1000)).toBeLessThan(res);
    expect(seqTimeoutMs(initialSeq(), null)).toBeNull();
  });
});

describe('summaries', () => {
  const pair = (l: CandSig['type'], r: CandSig['type'], nominated = true): PairSnap => ({
    local: sig(l),
    remote: sig(r),
    state: 'succeeded',
    nominated,
  });
  const rec = (o: Partial<ProbeRecord>): ProbeRecord => ({
    n: 1,
    mode: 'stun-mic',
    label: 'STUN only, mic open',
    micHeld: true,
    startedAtMs: 0,
    endedAtMs: 1,
    localClasses: [],
    remoteClasses: [],
    selectedPair: null,
    outcome: 'failed',
    reason: 'timed out',
    ms: null,
    rttMs: null,
    pairOutcome: '',
    peerView: null,
    ...o,
  });
  it('winningPair prefers the nominated pair', () => {
    expect(winningPair([pair('host', 'host', false), pair('srflx', 'relay')])?.remote.type).toBe(
      'relay',
    );
    expect(winningPair([])).toBeNull();
    expect(isRelayPair(winningPair([pair('host', 'relay')]))).toBe(true);
  });
  it('pairOutcome totals the checks', () => {
    expect(pairOutcome([])).toMatch(/no candidate pairs/);
    const p: PairSnap = {
      ...pair('host', 'srflx'),
      state: 'failed',
      requestsSent: 4,
      responsesReceived: 0,
    };
    expect(pairOutcome([p])).toMatch(/checks sent 4, replies 0/);
  });
  it('a probe that worked on one side only does not count as worked', () => {
    const ok = rec({ outcome: 'connected', peerView: rec({ outcome: 'failed' }) });
    expect(probeWorked(ok)).toBe(false);
    expect(probeWorked(rec({ outcome: 'connected' }))).toBe(true);
  });
  it('verdict says addresses stayed hidden with the mic open', () => {
    const holds = [
      {
        kind: 'probe',
        ref: 1,
        result: 'granted',
        realHostIp: false,
      },
    ] as never;
    const v = probesVerdict([rec({})], holds);
    expect(v).toMatch(/addresses hidden even with the mic open/);
    const none = [{ kind: 'probe', ref: 1, result: 'granted', realHostIp: null }] as never;
    expect(probesVerdict([rec({})], none)).toMatch(/no local addresses were gathered/);
  });
  it('verdict notes a direct path and the main verdict mentions relay not needed', () => {
    const direct = rec({
      outcome: 'connected',
      ms: 800,
      rttMs: 12,
      selectedPair: { local: sig('host'), remote: sig('host') },
    });
    expect(probesVerdict([direct], [])).toMatch(/direct path is available/);
    expect(mainVerdict('relay', [{ outcome: 'connected', reason: null }], [direct])).toMatch(
      /relay was not needed/,
    );
    expect(mainVerdict('direct', [{ outcome: 'connected', reason: null }], [direct])).not.toMatch(
      /not needed/,
    );
  });
  it('main verdict reports failures and retries', () => {
    expect(
      mainVerdict(
        'relay',
        [
          { outcome: 'failed', reason: 'x' },
          { outcome: 'connected', reason: null },
        ],
        [],
      ),
    ).toMatch(/after 1 failed/);
    expect(
      mainVerdict(
        'none',
        [
          { outcome: 'failed', reason: 'a' },
          { outcome: 'failed', reason: 'b' },
        ],
        [],
      ),
    ).toMatch(/no connection after 2/);
    expect(probesVerdict([], [])).toBe('not run');
  });
});
