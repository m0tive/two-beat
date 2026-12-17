/**
 * Why did (or did not) the two phones connect? Pure helpers: classify candidate addresses WITHOUT
 * keeping them, snapshot candidate-pair states from getStats, and turn it all into a one-line diagnosis.
 * Raw IP addresses and ports never leave this module's inputs.
 */
import { candidateType, type CandidateType, type StatsReportLike } from './iceStats.ts';

export type AddrClass =
  | 'mdns'
  | 'private-v4'
  | 'cgnat-v4'
  | 'public-v4'
  | 'link-local'
  | 'ipv6-ula'
  | 'ipv6-global'
  | 'none';

/** A candidate with everything identifying removed. */
export interface CandSig {
  type: CandidateType;
  protocol: 'udp' | 'tcp' | 'unknown';
  cls: AddrClass;
}

export interface CandidateSeen extends CandSig {
  channel: 'data' | 'audio';
  side: 'local' | 'remote';
  /** ms since the session started. */
  t: number;
  /** Which connection attempt (Attempt.n) this belongs to. */
  attempt?: number;
}

export interface PairSnap {
  local: CandSig;
  remote: CandSig;
  state: string;
  nominated: boolean;
  requestsSent?: number;
  responsesReceived?: number;
  requestsReceived?: number;
  responsesSent?: number;
}

export interface PairSnapshot {
  channel: 'data' | 'audio';
  t: number;
  attempt?: number;
  iceState?: string;
  why: string;
  localCandidates: CandSig[];
  remoteCandidates: CandSig[];
  pairs: PairSnap[];
}

export type MicResult =
  'granted' | 'denied' | 'no-mic' | 'error' | 'unsupported' | 'timeout' | 'skipped';

export interface MicWarmup {
  /** The option was on. */
  requested: boolean;
  result: MicResult;
  /** Time spent waiting for the prompt/stream, ms. */
  ms: number | null;
  /** True once every track was stopped (the mic is not held). */
  released: boolean;
  error?: string;
}

/** Why a hold on the mic ended. */
export type MicStopReason =
  | 'connected'
  | 'audio-ready'
  | 'cap'
  | 'attempt-failed'
  | 'next-attempt'
  | 'probe-done'
  | 'page-hidden'
  | 'left'
  | 'restarted';

/** One stretch of keeping the mic open while connecting (so the browser shows real local IPs). */
export interface MicHold {
  /** What the hold served: a main attempt number, or a probe number. */
  kind: 'main' | 'probe';
  /** Attempt.n for 'main', probe number for 'probe' (0 = carried from the tap, before any attempt). */
  ref: number;
  startReason: string;
  startedAtMs: number;
  /** Null while still held. */
  stoppedAtMs: number | null;
  heldMs: number | null;
  stopReason: MicStopReason | null;
  /** Time the mic took to arrive, ms (0 when carried over from the tap). */
  acquireMs: number;
  result: MicResult;
  /** Address classes of the local host candidates gathered during the hold. */
  localHostClasses: AddrClass[];
  /** True = a real (non-mDNS) host address appeared; null = no host candidate seen. */
  realHostIp: boolean | null;
}

/** One try at the main connection (the first, and at most one automatic retry). */
export interface Attempt {
  /** 1, 2 in the order this phone saw them. */
  n: number;
  /** The guest's id for this attempt; both phones' reports line up on it (null from older clients). */
  attemptId: string | null;
  /** 'driver' = this phone called connect() (guest); 'follower' = it answered (host). */
  origin: 'driver' | 'follower';
  /** ICE mode name: auto | stun | none. */
  iceMode: string;
  /** A test-only ?force-fail=0 broke this attempt on purpose. */
  forced: boolean;
  startedAtMs: number;
  endedAtMs: number | null;
  outcome: 'pending' | 'connected' | 'failed';
  micHeld: boolean;
  /** Local and remote candidate classes seen on the data channel during the attempt. */
  local: CandSig[];
  remote: CandSig[];
  /** One line: how the candidate pairs fared. */
  pairOutcome: string;
  /** Time from the start of the attempt to the open data channel, ms. */
  ms: number | null;
  reason: string | null;
}

export const addressClass = (addr: string | undefined | null): AddrClass => {
  if (!addr) return 'none';
  const a = addr.trim().toLowerCase();
  if (a === '') return 'none';
  if (a.endsWith('.local')) return 'mdns';
  if (a.includes(':')) {
    if (a.startsWith('::ffff:')) return addressClass(a.slice(7));
    if (a.startsWith('fe80') || a === '::1') return 'link-local';
    if (a.startsWith('fc') || a.startsWith('fd')) return 'ipv6-ula';
    return 'ipv6-global';
  }
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(a);
  if (!m) return 'none';
  const x = Number(m[1]);
  const y = Number(m[2]);
  if (x === 169 && y === 254) return 'link-local';
  if (x === 10 || x === 127 || (x === 192 && y === 168) || (x === 172 && y >= 16 && y <= 31)) {
    return 'private-v4';
  }
  if (x === 100 && y >= 64 && y <= 127) return 'cgnat-v4';
  return 'public-v4';
};

const protocolOf = (v: unknown): CandSig['protocol'] => {
  const p = typeof v === 'string' ? v.toLowerCase() : '';
  return p === 'udp' || p === 'tcp' ? p : 'unknown';
};

/** From "candidate:1 1 udp 2113 1.2.3.4 5 typ srflx raddr ..." (the address is dropped here). */
export function sigFromLine(line: string): CandSig {
  const t = line.replace(/^a=/, '').trim().split(/\s+/);
  const typ = t.indexOf('typ');
  return {
    type: candidateType(typ >= 0 ? t[typ + 1] : undefined),
    protocol: protocolOf(t[2]),
    cls: addressClass(t[4]),
  };
}

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const count = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

function sigFromStats(c: Record<string, unknown> | undefined): CandSig {
  if (!c) return { type: 'unknown', protocol: 'unknown', cls: 'none' };
  return {
    type: candidateType(c['candidateType']),
    protocol: protocolOf(c['protocol']),
    cls: addressClass(str(c['address']) ?? str(c['ip'])),
  };
}

/** Candidate lists and pair states out of a getStats() report. */
export function snapshotStats(
  report: StatsReportLike,
): Pick<PairSnapshot, 'localCandidates' | 'remoteCandidates' | 'pairs'> {
  const byId = new Map<string, Record<string, unknown>>();
  const localCandidates: CandSig[] = [];
  const remoteCandidates: CandSig[] = [];
  const rawPairs: Record<string, unknown>[] = [];
  report.forEach((v, k) => {
    byId.set(str(v['id']) ?? k, v);
    if (v['type'] === 'local-candidate') localCandidates.push(sigFromStats(v));
    else if (v['type'] === 'remote-candidate') remoteCandidates.push(sigFromStats(v));
    else if (v['type'] === 'candidate-pair') rawPairs.push(v);
  });
  const pairs: PairSnap[] = rawPairs.map((p) => {
    const out: PairSnap = {
      local: sigFromStats(byId.get(str(p['localCandidateId']) ?? '')),
      remote: sigFromStats(byId.get(str(p['remoteCandidateId']) ?? '')),
      state: str(p['state']) ?? 'unknown',
      nominated: p['nominated'] === true,
    };
    const rs = count(p['requestsSent']);
    if (rs !== undefined) out.requestsSent = rs;
    const rr = count(p['responsesReceived']);
    if (rr !== undefined) out.responsesReceived = rr;
    const rq = count(p['requestsReceived']);
    if (rq !== undefined) out.requestsReceived = rq;
    const rsp = count(p['responsesSent']);
    if (rsp !== undefined) out.responsesSent = rsp;
    return out;
  });
  return { localCandidates, remoteCandidates, pairs };
}

export const sigKey = (s: CandSig): string => `${s.type}/${s.protocol}/${s.cls}`;

/** Union by (type, protocol, class). */
export function mergeSigs(...lists: CandSig[][]): CandSig[] {
  const seen = new Map<string, CandSig>();
  for (const l of lists) for (const s of l) seen.set(sigKey(s), s);
  return [...seen.values()];
}

export function micResultFromError(name: string | undefined): MicResult {
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'denied';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-mic';
  return 'error';
}

export interface DiagnoseInput {
  connected: boolean;
  iceMode: string;
  /** The relay (TURN) was offered to this phone: the Worker said ok and the main connection could use it. */
  relayOffered?: boolean;
  local: CandSig[];
  remote: CandSig[];
  pairs: PairSnap[];
  mic: MicWarmup | null;
  holds?: MicHold[];
}

const sum = (xs: (number | undefined)[]): number => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

/** One plain-language sentence on why the connection worked or did not. */
export function diagnose(i: DiagnoseInput): string {
  const openHolds = (i.holds ?? []).filter(
    (h) => h.result === 'granted' && h.startReason !== 'warm-up',
  );
  const micNote =
    openHolds.length > 0 && openHolds.every((h) => h.realHostIp !== true)
      ? ' The mic was held open while connecting and the browser still hid the local addresses.'
      : openHolds.length > 0
        ? ' The mic was held open while connecting, which unhid the local addresses.'
        : i.mic?.requested && i.mic.result === 'granted'
          ? ' The mic warm-up was granted but did not unhide them (some browsers only unhide while the mic is open or when permission is remembered).'
          : i.mic?.requested && i.mic.result !== 'granted'
            ? ` The mic warm-up did not succeed (${i.mic.result}), which can leave addresses hidden.`
            : ' The mic warm-up was off.';
  const mdnsHost = (l: CandSig[]): boolean => l.some((c) => c.type === 'host' && c.cls === 'mdns');
  if (i.connected) {
    const won = i.pairs.find((p) => p.nominated && p.state === 'succeeded');
    const how = won ? ` (${won.local.type}/${won.remote.type})` : '';
    const relay = won && (won.local.type === 'relay' || won.remote.type === 'relay');
    return `connected${how}${relay ? ', through the relay (TURN): no direct route worked' : ''}`;
  }
  if (i.local.length === 0)
    return 'no local candidates were gathered: ICE gathering produced nothing';
  if (i.remote.length === 0) {
    return 'no remote candidates received: the other phone\u2019s addresses never reached this one (signalling dropped them, or the other phone gathered none)';
  }
  const hasSrflx = i.local.some((c) => c.type === 'srflx');
  const hiddenHosts = mdnsHost(i.local) || mdnsHost(i.remote);
  const answered = sum(i.pairs.map((p) => p.responsesReceived));
  if (answered === 0 && hiddenHosts) {
    return (
      'local addresses hidden (mDNS) and no hairpin path: the phones probably cannot resolve each other\u2019s .local names, ' +
      'and the router does not loop traffic for the public address back inside (NAT hairpin).' +
      micNote
    );
  }
  const sent = sum(i.pairs.map((p) => p.requestsSent));
  const got = sum(i.pairs.map((p) => p.requestsReceived));
  if (sent > 0 && answered === 0 && got === 0) {
    return 'pairs got no responses in either direction: possibly Wi-Fi client isolation (AP isolation) or a firewall between the phones';
  }
  if (sent > 0 && answered === 0 && got > 0) {
    return 'one-way traffic: checks reach this phone but replies do not get back (asymmetric NAT or firewall)';
  }
  const has = (l: CandSig[], re: RegExp): boolean => l.some((c) => re.test(c.cls));
  const v6only = (l: CandSig[]): boolean => has(l, /^ipv6/) && !has(l, /-v4$/);
  const v4only = (l: CandSig[]): boolean => has(l, /-v4$/) && !has(l, /^ipv6/);
  if ((v6only(i.local) && v4only(i.remote)) || (v6only(i.remote) && v4only(i.local))) {
    return 'IPv6 only on one side and IPv4 only on the other: no address family in common';
  }
  if (i.relayOffered && i.iceMode === 'auto' && !i.local.some((c) => c.type === 'relay')) {
    return 'relay mode was on but no relay candidate was gathered: the relay (TURN) servers were unreachable from this phone';
  }
  if (!hasSrflx && i.iceMode !== 'none') {
    return 'no public (srflx) address found: STUN did not answer, so only same-network routes were possible';
  }
  return 'no working route found; the cause is not clear from the candidates (see pairSnapshots)';
}
