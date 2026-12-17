import { describe, expect, it } from 'vitest';
import { buildLinkReport, digest, linkReportToJson, type LinkReportInput } from './report.ts';

function input(extra: Partial<LinkReportInput> = {}): LinkReportInput {
  return {
    build: { commit: 'abc1234', buildTime: '2026-01-01T00:00:00Z' },
    now: new Date('2026-02-03T04:05:06Z'),
    role: 'guest',
    name: 'Guest',
    ua: 'UA',
    page: { visibility: 'visible', online: true },
    options: {},
    iceSource: {
      configured: true,
      host: 'ice.example.workers.dev',
      status: 'ok',
      ttl: 7200,
      fetchMs: 120,
      relayCheck: null,
    },
    room: 'k4m9q',
    timings: { signallingOpenMs: 312.4, dataOpenMs: 1801.2, audioCallOpenMs: null },
    paths: [
      {
        channel: 'data',
        takenAtMs: 3000,
        pair: {
          local: { type: 'srflx', protocol: 'udp', addressKind: 'public' },
          remote: { type: 'srflx', protocol: 'udp', addressKind: 'public' },
          currentRttMs: 41.234,
          pairsTried: 3,
          pairsFailed: 1,
        },
        path: 'direct-via-nat',
        pathText: 'x',
        gathered: { host: 1, srflx: 1 },
      },
    ],
    iceTimeline: [],
    candidates: [],
    pairSnapshots: [],
    micWarmup: null,
    micHolds: [],
    attempts: [],
    probes: [],
    failures: [],
    clock: {
      rtt: { n: 50, minMs: 20, medianMs: 30.5, p95Ms: 60, maxMs: 90 },
      offset: { offsetMs: 123.45, kept: 13, keptMaxRttMs: 25, spreadMs: 1, boundMs: 10 },
      stability: null,
      verdict: 'good',
      meaning: 'host clock minus this phone',
    },
    beats: [],
    ptt: [
      { pressId: 1, direction: 'sent', strategy: 'open-on-press', heardAfterMs: 420 },
      { pressId: 2, direction: 'sent', strategy: 'open-on-press', heardAfterMs: null },
    ],
    answers: { network: 'mobile data' },
    peerAnswers: {},
    peer: null,
    events: [],
    ...extra,
  };
}

describe('link report', () => {
  it('has schema fields, verdicts and survives JSON', () => {
    const r = buildLinkReport(input());
    expect(r).toMatchObject({
      schemaVersion: 4,
      app: 'two-beat-link',
      commit: 'abc1234',
      createdAt: '2026-02-03T04:05:06.000Z',
    });
    expect(r.verdicts).toEqual({
      connected: 'yes',
      connectedMode: 'none',
      diagnosis: 'connected',
      micWarmup: 'n/a',
      dataPath: 'direct-via-nat',
      audioPath: 'none',
      clockSync: 'good',
      beatsMeasured: 'not run',
      pttHeard: '1 of 2',
      main: 'no connection attempt yet',
      probes: 'not run',
      micHolds: 'none',
    });
    expect(JSON.parse(linkReportToJson(r))).toEqual(r);
  });
  it('summarises the main connection, a retry and the probes', () => {
    const attempt = (n: number, outcome: 'failed' | 'connected') => ({
      n,
      attemptId: `x-${n}`,
      origin: 'driver' as const,
      iceMode: 'auto',
      forced: false,
      startedAtMs: 0,
      endedAtMs: 1,
      outcome,
      micHeld: true,
      local: [],
      remote: [],
      pairOutcome: '',
      ms: outcome === 'connected' ? 1200 : null,
      reason: outcome === 'failed' ? 'timed out' : null,
    });
    const r = buildLinkReport(
      input({
        attempts: [attempt(1, 'failed'), attempt(2, 'connected')],
        probes: [
          {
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
            reason: 'no data channel after 12 s',
            ms: null,
            rttMs: null,
            pairOutcome: '',
            peerView: null,
          },
        ],
      }),
    );
    expect(r.main).toMatchObject({ connected: true, ms: 1200, micHeld: true, attempts: 2 });
    expect(r.verdicts['main']).toMatch(/after 1 failed/);
    expect(r.verdicts['probes']).toMatch(/failed \(no data channel/);
    expect(digest(r).join('\n')).toMatch(/Probes:/);
  });
  it('records the ICE source and relay status in the report and digest', () => {
    const r = buildLinkReport(input());
    expect(r.iceSource).toMatchObject({ status: 'ok', ttl: 7200, host: 'ice.example.workers.dev' });
    expect(digest(r).join('\n')).toMatch(/Relay: ok/);
  });
  it('has no addresses in it', () => {
    expect(linkReportToJson(buildLinkReport(input()))).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });
  it('digests', () => {
    const lines = digest(buildLinkReport(input()));
    expect(lines[0]).toContain('Signalling open 312 ms');
    expect(lines[1]).toContain('srflx/srflx');
    expect(lines[1]).toContain('41.2 ms');
    expect(lines[2]).toContain('20/30.5/60');
  });
  it('says never when the data channel did not open', () => {
    const r = buildLinkReport(
      input({ timings: { signallingOpenMs: 100, dataOpenMs: null, audioCallOpenMs: null } }),
    );
    expect(r.verdicts['connected']).toBe('no');
    expect(digest(r)[0]).toContain('never');
  });
});
