import { describe, expect, it } from 'vitest';
import {
  classifyAddress,
  gatheredCandidates,
  pathKind,
  selectedPair,
  typFromCandidateLine,
  type AddressKind,
  type CandidateType,
  type SelectedPair,
} from './iceStats.ts';

type S = Record<string, unknown>;
const mk = (entries: S[]): Map<string, S> => new Map(entries.map((e) => [e['id'] as string, e]));

const wifiReport = mk([
  { id: 'T1', type: 'transport', selectedCandidatePairId: 'P2' },
  {
    id: 'P1',
    type: 'candidate-pair',
    state: 'failed',
    localCandidateId: 'L1',
    remoteCandidateId: 'R1',
  },
  {
    id: 'P2',
    type: 'candidate-pair',
    state: 'succeeded',
    nominated: true,
    localCandidateId: 'L2',
    remoteCandidateId: 'R2',
    currentRoundTripTime: 0.012,
    totalRoundTripTime: 0.06,
    responsesReceived: 5,
    availableOutgoingBitrate: 300000,
    bytesSent: 10,
    bytesReceived: 20,
  },
  {
    id: 'L1',
    type: 'local-candidate',
    candidateType: 'srflx',
    protocol: 'udp',
    address: '81.2.3.4',
  },
  {
    id: 'L2',
    type: 'local-candidate',
    candidateType: 'host',
    protocol: 'udp',
    address: '192.168.1.5',
    networkType: 'wifi',
  },
  { id: 'R1', type: 'remote-candidate', candidateType: 'srflx', protocol: 'udp' },
  {
    id: 'R2',
    type: 'remote-candidate',
    candidateType: 'host',
    protocol: 'udp',
    address: 'abc-123.local',
  },
]);

describe('selectedPair', () => {
  it('follows the transport to the pair in use', () => {
    const p = selectedPair(wifiReport);
    expect(p?.local).toEqual({
      type: 'host',
      protocol: 'udp',
      networkType: 'wifi',
      addressKind: 'private',
    });
    expect(p?.remote.type).toBe('host');
    expect(p?.remote.addressKind).toBe('mdns');
    expect(p?.currentRttMs).toBeCloseTo(12);
    expect(p?.meanRttMs).toBeCloseTo(12);
    expect(p?.pairsTried).toBe(2);
    expect(p?.pairsFailed).toBe(1);
    expect(pathKind(p)).toBe('same-network');
  });

  it('falls back to a nominated pair when there is no transport entry (Firefox/Safari)', () => {
    const r = mk([
      {
        id: 'P',
        type: 'candidate-pair',
        state: 'succeeded',
        nominated: true,
        localCandidateId: 'L',
        remoteCandidateId: 'R',
      },
      { id: 'L', type: 'local-candidate', candidateType: 'srflx', protocol: 'udp' },
      { id: 'R', type: 'remote-candidate', candidateType: 'prflx', protocol: 'udp' },
    ]);
    expect(pathKind(selectedPair(r))).toBe('direct-via-nat');
  });

  it('detects relays and strips the url to a host', () => {
    const r = mk([
      { id: 'T', type: 'transport', selectedCandidatePairId: 'P' },
      { id: 'P', type: 'candidate-pair', localCandidateId: 'L', remoteCandidateId: 'R' },
      {
        id: 'L',
        type: 'local-candidate',
        candidateType: 'relay',
        protocol: 'udp',
        relayProtocol: 'tcp',
        url: 'turn:eu-0.turn.peerjs.com:3478?transport=udp',
      },
      { id: 'R', type: 'remote-candidate', candidateType: 'host', protocol: 'udp' },
    ]);
    const p = selectedPair(r);
    expect(pathKind(p)).toBe('relayed');
    expect(p?.local.server).toBe('eu-0.turn.peerjs.com:3478');
    expect(p?.local.relayProtocol).toBe('tcp');
  });

  it('returns null with no pair', () => {
    expect(selectedPair(mk([]))).toBeNull();
    expect(pathKind(null)).toBe('unknown');
  });
});

describe('helpers', () => {
  it('counts gathered local candidates', () => {
    expect(gatheredCandidates(wifiReport)).toMatchObject({ host: 1, srflx: 1, relay: 0 });
  });
  it('classifies addresses', () => {
    expect(classifyAddress('10.0.0.2')).toBe('private');
    expect(classifyAddress('172.20.1.1')).toBe('private');
    expect(classifyAddress('172.40.1.1')).toBe('public');
    expect(classifyAddress('100.72.1.1')).toBe('cgnat');
    expect(classifyAddress('fe80::1')).toBe('ipv6');
    expect(classifyAddress('8.8.8.8')).toBe('public');
    expect(classifyAddress(undefined)).toBe('unknown');
  });
  it('reads the type from a candidate line', () => {
    expect(typFromCandidateLine('candidate:1 1 udp 1 1.2.3.4 5 typ srflx raddr 0.0.0.0')).toBe(
      'srflx',
    );
    expect(typFromCandidateLine('garbage')).toBe('unknown');
  });
});

describe('pathKind: hidden LAN peers', () => {
  const side = (type: CandidateType, addressKind: AddressKind) => ({
    type,
    protocol: 'udp',
    addressKind,
  });
  it('treats host (private) to prflx as the same network', () => {
    expect(
      pathKind({
        local: side('host', 'private'),
        remote: side('prflx', 'unknown'),
      } as SelectedPair),
    ).toBe('same-network');
  });
  it('keeps srflx pairs as across the internet', () => {
    expect(
      pathKind({
        local: side('srflx', 'public'),
        remote: side('prflx', 'unknown'),
      } as SelectedPair),
    ).toBe('direct-via-nat');
  });
});
