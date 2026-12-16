import { describe, expect, it } from 'vitest';
import {
  addressClass,
  diagnose,
  mergeSigs,
  micResultFromError,
  sigFromLine,
  snapshotStats,
  type CandSig,
  type DiagnoseInput,
} from './diagnose.ts';

describe('addressClass', () => {
  it.each([
    ['abcd-1234.local', 'mdns'],
    ['192.168.1.20', 'private-v4'],
    ['10.0.0.5', 'private-v4'],
    ['172.20.1.1', 'private-v4'],
    ['172.32.1.1', 'public-v4'],
    ['100.64.0.1', 'cgnat-v4'],
    ['100.127.255.1', 'cgnat-v4'],
    ['100.128.0.1', 'public-v4'],
    ['8.8.8.8', 'public-v4'],
    ['169.254.3.4', 'link-local'],
    ['fe80::1', 'link-local'],
    ['fd12:3456::1', 'ipv6-ula'],
    ['2001:db8::1', 'ipv6-global'],
    ['::ffff:192.168.0.2', 'private-v4'],
    ['', 'none'],
    [undefined, 'none'],
    ['garbage', 'none'],
  ])('%s -> %s', (a, c) => expect(addressClass(a)).toBe(c));
});

describe('sigFromLine', () => {
  it('drops the address and port', () => {
    const s = sigFromLine('candidate:1 1 udp 2113937151 abc.local 54321 typ host generation 0');
    expect(s).toEqual({ type: 'host', protocol: 'udp', cls: 'mdns' });
    expect(JSON.stringify(s)).not.toContain('54321');
  });
  it('reads srflx tcp', () => {
    expect(
      sigFromLine('a=candidate:2 1 tcp 100 1.2.3.4 9 typ srflx raddr 0.0.0.0 rport 0'),
    ).toEqual({
      type: 'srflx',
      protocol: 'tcp',
      cls: 'public-v4',
    });
  });
});

describe('snapshotStats', () => {
  it('summarises pairs with classes only', () => {
    const entries: Record<string, unknown>[] = [
      {
        id: 'L1',
        type: 'local-candidate',
        candidateType: 'host',
        protocol: 'udp',
        address: 'x.local',
      },
      {
        id: 'R1',
        type: 'remote-candidate',
        candidateType: 'srflx',
        protocol: 'udp',
        address: '5.6.7.8',
      },
      {
        id: 'P1',
        type: 'candidate-pair',
        localCandidateId: 'L1',
        remoteCandidateId: 'R1',
        state: 'in-progress',
        nominated: false,
        requestsSent: 4,
        responsesReceived: 0,
      },
    ];
    const snap = snapshotStats({ forEach: (cb) => entries.forEach((e) => cb(e, String(e['id']))) });
    expect(snap.pairs[0]).toMatchObject({
      local: { type: 'host', cls: 'mdns' },
      remote: { type: 'srflx', cls: 'public-v4' },
      state: 'in-progress',
      requestsSent: 4,
    });
    expect(JSON.stringify(snap)).not.toMatch(/5\.6\.7\.8|x\.local/);
  });
});

describe('micResultFromError / mergeSigs', () => {
  it('maps errors', () => {
    expect(micResultFromError('NotAllowedError')).toBe('denied');
    expect(micResultFromError('NotFoundError')).toBe('no-mic');
    expect(micResultFromError('AbortError')).toBe('error');
  });
  it('dedupes', () => {
    const a: CandSig = { type: 'host', protocol: 'udp', cls: 'mdns' };
    expect(mergeSigs([a], [{ ...a }])).toHaveLength(1);
  });
});

const host = (cls: CandSig['cls']): CandSig => ({ type: 'host', protocol: 'udp', cls });
const srflx: CandSig = { type: 'srflx', protocol: 'udp', cls: 'public-v4' };
const base = (x: Partial<DiagnoseInput>): DiagnoseInput => ({
  connected: false,
  iceMode: 'stun',
  local: [host('mdns'), srflx],
  remote: [host('mdns'), srflx],
  pairs: [],
  mic: null,
  ...x,
});
const deadPair = {
  local: srflx,
  remote: srflx,
  state: 'in-progress',
  nominated: false,
  requestsSent: 5,
  responsesReceived: 0,
  requestsReceived: 0,
};

describe('diagnose', () => {
  it('mDNS plus no hairpin', () => {
    const d = diagnose(base({ pairs: [deadPair] }));
    expect(d).toContain('hidden (mDNS)');
    expect(d).toContain('hairpin');
  });
  it('mentions the mic when granted but still hidden', () => {
    const d = diagnose(
      base({
        pairs: [deadPair],
        mic: { requested: true, result: 'granted', ms: 5, released: true },
      }),
    );
    expect(d).toContain('did not unhide');
  });
  it('no remote candidates', () => {
    expect(diagnose(base({ remote: [] }))).toContain('no remote candidates');
  });
  it('client isolation', () => {
    const d = diagnose(
      base({
        local: [host('private-v4'), srflx],
        remote: [host('private-v4'), srflx],
        pairs: [deadPair],
      }),
    );
    expect(d).toContain('client isolation');
  });
  it('one-way', () => {
    const d = diagnose(
      base({
        local: [host('private-v4')],
        remote: [host('private-v4')],
        pairs: [{ ...deadPair, requestsReceived: 3 }],
      }),
    );
    expect(d).toContain('one-way');
  });
  it('ipv6 mismatch', () => {
    const d = diagnose(
      base({ local: [host('ipv6-global')], remote: [host('private-v4')], pairs: [] }),
    );
    expect(d).toContain('IPv6');
  });
  it('connected, with relay note', () => {
    const relay = {
      ...deadPair,
      local: { ...srflx, type: 'relay' as const },
      state: 'succeeded',
      nominated: true,
    };
    expect(diagnose(base({ connected: true, pairs: [relay] }))).toContain('relay');
  });
});
