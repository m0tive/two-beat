/** Pull the connection path out of an RTCPeerConnection.getStats() report. Pure: takes a Map-like. */

export type CandidateType = 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';

/** Coarse address class, so a report says "same LAN" or "mobile NAT" without leaking an IP. */
export type AddressKind = 'private' | 'cgnat' | 'public' | 'ipv6' | 'mdns' | 'unknown';

export interface StatsReportLike {
  forEach(cb: (value: Record<string, unknown>, key: string) => void): void;
}

export interface CandidateInfo {
  type: CandidateType;
  protocol: string;
  /** 'wifi' | 'cellular' | 'ethernet' | ... when the browser exposes it (Chrome local candidates). */
  networkType?: string;
  addressKind: AddressKind;
  /** Only for relay candidates: the protocol used to reach the TURN server. */
  relayProtocol?: string;
  /** Only for srflx/relay candidates: which STUN/TURN server gave it (host name, no IP of ours). */
  server?: string;
}

export interface SelectedPair {
  local: CandidateInfo;
  remote: CandidateInfo;
  /** currentRoundTripTime (s) from STUN checks, converted to ms. */
  currentRttMs?: number;
  /** Mean of the STUN round trips so far, ms. */
  meanRttMs?: number;
  availableOutgoingBitrate?: number;
  bytesSent?: number;
  bytesReceived?: number;
  /** Count of candidate pairs checked/failed, for "how hard was it to connect". */
  pairsTried: number;
  pairsFailed: number;
}

export type PathKind = 'same-network' | 'direct-via-nat' | 'relayed' | 'unknown';

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

export function candidateType(v: unknown): CandidateType {
  return v === 'host' || v === 'srflx' || v === 'prflx' || v === 'relay' ? v : 'unknown';
}

export function classifyAddress(addr: string | undefined): AddressKind {
  if (!addr) return 'unknown';
  if (addr.endsWith('.local')) return 'mdns';
  if (addr.includes(':')) return 'ipv6';
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(addr);
  if (!m) return 'unknown';
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) return 'private';
  if (a === 169 && b === 254) return 'private';
  if (a === 100 && b >= 64 && b <= 127) return 'cgnat';
  return 'public';
}

function candidateInfo(c: Record<string, unknown> | undefined): CandidateInfo {
  if (!c) return { type: 'unknown', protocol: 'unknown', addressKind: 'unknown' };
  const info: CandidateInfo = {
    type: candidateType(c['candidateType']),
    protocol: str(c['protocol']) ?? 'unknown',
    addressKind: classifyAddress(str(c['address']) ?? str(c['ip'])),
  };
  const nt = str(c['networkType']);
  if (nt) info.networkType = nt;
  const rp = str(c['relayProtocol']);
  if (rp) info.relayProtocol = rp;
  const url = str(c['url']);
  if (url) info.server = url.replace(/^(stun|turns?):/, '').replace(/\?.*$/, '');
  return info;
}

/** Index a report by id, and collect the entries by type. */
function index(report: StatsReportLike) {
  const byId = new Map<string, Record<string, unknown>>();
  const all: Record<string, unknown>[] = [];
  report.forEach((v, k) => {
    byId.set(str(v['id']) ?? k, v);
    all.push(v);
  });
  return { byId, all };
}

/** The candidate pair in use: transport.selectedCandidatePairId, else the nominated/selected one. */
export function selectedPair(report: StatsReportLike): SelectedPair | null {
  const { byId, all } = index(report);
  let pair: Record<string, unknown> | undefined;
  const transport = all.find((s) => s['type'] === 'transport' && str(s['selectedCandidatePairId']));
  if (transport) pair = byId.get(str(transport['selectedCandidatePairId']) as string);
  const pairs = all.filter((s) => s['type'] === 'candidate-pair');
  if (!pair) {
    pair =
      pairs.find((s) => s['selected'] === true) ??
      pairs.find((s) => s['nominated'] === true && s['state'] === 'succeeded') ??
      pairs.find((s) => s['state'] === 'succeeded');
  }
  if (!pair) return null;
  const out: SelectedPair = {
    local: candidateInfo(byId.get(str(pair['localCandidateId']) ?? '')),
    remote: candidateInfo(byId.get(str(pair['remoteCandidateId']) ?? '')),
    pairsTried: pairs.length,
    pairsFailed: pairs.filter((s) => s['state'] === 'failed').length,
  };
  const rtt = num(pair['currentRoundTripTime']);
  if (rtt !== undefined) out.currentRttMs = rtt * 1000;
  const total = num(pair['totalRoundTripTime']);
  const responses = num(pair['responsesReceived']);
  if (total !== undefined && responses) out.meanRttMs = (total / responses) * 1000;
  const bitrate = num(pair['availableOutgoingBitrate']);
  if (bitrate !== undefined) out.availableOutgoingBitrate = bitrate;
  const sent = num(pair['bytesSent']);
  if (sent !== undefined) out.bytesSent = sent;
  const recv = num(pair['bytesReceived']);
  if (recv !== undefined) out.bytesReceived = recv;
  return out;
}

/** How many local candidates of each type were gathered (no srflx at all means STUN was unreachable). */
export function gatheredCandidates(report: StatsReportLike): Record<CandidateType, number> {
  const counts: Record<CandidateType, number> = {
    host: 0,
    srflx: 0,
    prflx: 0,
    relay: 0,
    unknown: 0,
  };
  report.forEach((v) => {
    if (v['type'] === 'local-candidate') counts[candidateType(v['candidateType'])]++;
  });
  return counts;
}

export function pathKind(p: SelectedPair | null): PathKind {
  if (!p) return 'unknown';
  if (p.local.type === 'relay' || p.remote.type === 'relay') return 'relayed';
  if (p.local.type === 'host' && p.remote.type === 'host') return 'same-network';
  // A peer-reflexive remote seen from a private host address is almost always the other phone
  // on the same LAN whose host candidate was hidden (mDNS) and learned during the checks.
  if (p.local.type === 'host' && p.local.addressKind === 'private' && p.remote.type === 'prflx')
    return 'same-network';
  if (p.local.type === 'unknown' || p.remote.type === 'unknown') return 'unknown';
  return 'direct-via-nat';
}

export const PATH_TEXT: Record<PathKind, string> = {
  'same-network': 'Direct, same network',
  'direct-via-nat': 'Direct, across the internet (STUN worked)',
  relayed: 'Relayed through a TURN server',
  unknown: 'Unknown',
};

/** Candidate type from an RTCIceCandidate string, e.g. "candidate:1 1 udp 2113 1.2.3.4 5 typ srflx raddr ...". */
export function typFromCandidateLine(line: string): CandidateType {
  const m = /\styp\s(\w+)/.exec(line);
  return candidateType(m?.[1]);
}
