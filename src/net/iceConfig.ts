/**
 * ICE servers for the link test: fetched from our Cloudflare Worker (see worker/ and
 * docs/proposals/cloudflare-turn.md), falling back to STUN only. Pure apart from `fetchIce` (takes an
 * injectable fetch) and `relayGatherCheck` (needs RTCPeerConnection). Credentials never go in the report.
 */
import { DEFAULT_STUN } from './options.ts';

export type RelayStatus =
  'ok' | 'capped' | 'disabled' | 'unavailable' | 'unreachable' | 'not-configured';

export const ICE_FETCH_TIMEOUT_MS = 4000;
export const RELAY_CHECK_TIMEOUT_MS = 5000;

/** Result of one self-check: can this phone gather a relay candidate at all? */
export interface RelayCheck {
  ran: boolean;
  /** null when it did not run. */
  ok: boolean | null;
  ms: number | null;
  /** Relay candidates seen (transport to the TURN server where the browser says: udp, tcp, tls). */
  protocols: string[];
  /** TURN servers that failed, by `host:port` and the browser's error code (never credentials). */
  errors: { server: string; code: number }[];
  note: string | null;
}

export interface IceConfig {
  /** For the main connection: relay-capable when status is ok, else STUN only. */
  servers: RTCIceServer[];
  /** Only the entries that carry TURN credentials (empty unless status is ok). */
  relayServers: RTCIceServer[];
  status: RelayStatus;
  ttl: number | null;
  fetchMs: number | null;
  /** Host of the Worker URL, for the report (no path, no query). */
  host: string | null;
  configured: boolean;
  relayCheck: RelayCheck | null;
}

/** What goes in the report: no credentials, no usernames. */
export interface IceSource {
  configured: boolean;
  host: string | null;
  status: RelayStatus;
  ttl: number | null;
  fetchMs: number | null;
  relayCheck: RelayCheck | null;
}

export const iceSourceOf = (c: IceConfig): IceSource => ({
  configured: c.configured,
  host: c.host,
  status: c.status,
  ttl: c.ttl,
  fetchMs: c.fetchMs,
  relayCheck: c.relayCheck,
});

const stunServers = (stunUrls: string[] | null): RTCIceServer[] =>
  (stunUrls ?? DEFAULT_STUN).map((urls) => ({ urls }));

export function stunOnly(
  status: RelayStatus,
  stunUrls: string[] | null,
  extra: Partial<IceConfig> = {},
): IceConfig {
  return {
    servers: stunServers(stunUrls),
    relayServers: [],
    status,
    ttl: null,
    fetchMs: null,
    host: null,
    configured: status !== 'not-configured',
    relayCheck: null,
    ...extra,
  };
}

/** Accept https, or http only for localhost; add /ice when only an origin was given. Null = not usable. */
export function normaliseIceUrl(raw: string | null | undefined): URL | null {
  if (!raw?.trim()) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null;
  if (u.pathname === '/' || u.pathname === '') u.pathname = '/ice';
  return u;
}

const urlsOf = (s: RTCIceServer): string[] => ([] as string[]).concat(s.urls);

function parseServers(v: unknown): RTCIceServer[] | null {
  if (!Array.isArray(v)) return null;
  const out: RTCIceServer[] = [];
  for (const e of v as Record<string, unknown>[]) {
    const urls = typeof e?.['urls'] === 'string' ? [e['urls']] : e?.['urls'];
    if (!Array.isArray(urls) || !urls.every((u) => typeof u === 'string')) return null;
    const s: RTCIceServer = { urls: urls };
    if (typeof e['username'] === 'string') s.username = e['username'];
    if (typeof e['credential'] === 'string') s.credential = e['credential'];
    out.push(s);
  }
  return out;
}

const KNOWN: RelayStatus[] = ['ok', 'capped', 'disabled', 'unavailable'];

export interface FetchIceOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
}

/** Ask the Worker for ICE servers. Never throws: any failure becomes STUN only with a status. */
export async function fetchIce(
  rawUrl: string | null,
  stunUrls: string[] | null,
  o: FetchIceOptions = {},
): Promise<IceConfig> {
  const url = normaliseIceUrl(rawUrl);
  if (!url) return stunOnly('not-configured', stunUrls, { configured: false });
  const now = o.now ?? (() => performance.now());
  const t0 = now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? ICE_FETCH_TIMEOUT_MS);
  const base = { host: url.host };
  try {
    const res = await (o.fetchFn ?? fetch)(url.toString(), {
      signal: ctl.signal,
      cache: 'no-store',
      credentials: 'omit',
    });
    const fetchMs = Math.round(now() - t0);
    if (!res.ok) return stunOnly('unreachable', stunUrls, { ...base, fetchMs });
    const body = (await res.json()) as Record<string, unknown>;
    const claimed = KNOWN.find((k) => k === body['relay']) ?? 'unavailable';
    const servers = parseServers(body['iceServers']);
    const relayServers = (servers ?? []).filter((s) => s.username && s.credential);
    if (claimed !== 'ok' || !servers || relayServers.length === 0) {
      return stunOnly(claimed === 'ok' ? 'unavailable' : claimed, stunUrls, { ...base, fetchMs });
    }
    const ttl = typeof body['ttl'] === 'number' ? body['ttl'] : null;
    return { ...stunOnly('ok', stunUrls, base), servers, relayServers, ttl, fetchMs };
  } catch {
    return stunOnly('unreachable', stunUrls, { ...base, fetchMs: Math.round(now() - t0) });
  } finally {
    clearTimeout(timer);
  }
}

export type RelayKind = 'udp3478' | 'tls443';

/** Only the TURN urls a relay-only probe should use (UDP on 3478, or TURN/TLS on 443); null if none. */
export function relayOnlyServers(relay: RTCIceServer[], kind: RelayKind): RTCIceServer[] | null {
  const wanted = (u: string): boolean => {
    if (kind === 'tls443') return /^turns:[^?]+:443(\?|$)/.test(u);
    return /^turn:[^?]+:3478(\?|$)/.test(u) && !/transport=tcp/.test(u);
  };
  const out = relay
    .map((s) => ({ ...s, urls: urlsOf(s).filter(wanted) }))
    .filter((s) => s.urls.length > 0);
  return out.length > 0 ? out : null;
}

/** One line for the Connection card. */
export function relayLine(c: Pick<IceSource, 'status' | 'relayCheck'> | null): string {
  if (!c) return 'checking…';
  const chk = c.relayCheck;
  switch (c.status) {
    case 'ok':
      return chk?.ran
        ? chk.ok
          ? `ready (this phone reached it in ${chk.ms} ms)`
          : 'set up, but this phone could not reach the relay'
        : 'ready';
    case 'capped':
      return 'paused (monthly cap)';
    case 'disabled':
      return 'off';
    case 'not-configured':
      return 'not set up';
    case 'unavailable':
      return 'unavailable (could not check usage)';
    case 'unreachable':
      return 'unreachable (using STUN only)';
  }
}

const NO_CHECK = (note: string): RelayCheck => ({
  ran: false,
  ok: null,
  ms: null,
  protocols: [],
  errors: [],
  note,
});

/** Gather only: does a relay-only RTCPeerConnection produce a relay candidate within the timeout? */
export async function relayGatherCheck(
  relay: RTCIceServer[],
  timeoutMs = RELAY_CHECK_TIMEOUT_MS,
): Promise<RelayCheck> {
  if (relay.length === 0) return NO_CHECK('no relay credentials');
  if (typeof RTCPeerConnection === 'undefined') return NO_CHECK('RTCPeerConnection unavailable');
  const t0 = performance.now();
  const pc = new RTCPeerConnection({ iceServers: relay, iceTransportPolicy: 'relay' });
  const res: RelayCheck = { ran: true, ok: false, ms: null, protocols: [], errors: [], note: null };
  return new Promise<RelayCheck>((resolve) => {
    let done = false;
    const finish = (note: string | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      res.note = note;
      pc.close();
      resolve(res);
    };
    const timer = setTimeout(() => finish('no relay candidate before the timeout'), timeoutMs);
    pc.addEventListener('icecandidate', (ev) => {
      const c = ev.candidate;
      if (!c) return finish(res.ok ? null : 'gathering finished with no relay candidate');
      if (c.type !== 'relay' && !/ typ relay/.test(c.candidate)) return;
      const proto = (c as unknown as { relayProtocol?: string }).relayProtocol ?? c.protocol ?? '?';
      if (!res.protocols.includes(proto)) res.protocols.push(proto);
      if (!res.ok) {
        res.ok = true;
        res.ms = Math.round(performance.now() - t0);
        // Give a moment for other transports, then stop.
        setTimeout(() => finish(null), 300);
      }
    });
    pc.addEventListener('icecandidateerror', (ev) => {
      const e = ev;
      if (res.errors.length < 6) {
        res.errors.push({
          server: (e.url ?? '').replace(/^turns?:/, '').split('?')[0] ?? '',
          code: e.errorCode,
        });
      }
    });
    pc.createDataChannel('relay-check');
    pc.createOffer()
      .then((o) => pc.setLocalDescription(o))
      .catch((e: unknown) => finish(e instanceof Error ? e.message : 'offer failed'));
  });
}
