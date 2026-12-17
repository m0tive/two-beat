/** Link-test settings from the URL, and the room code helpers. Pure. */

export type IceMode = 'stun' | 'peerjs' | 'none';

export interface BrokerConfig {
  host: string;
  port: number;
  path: string;
  secure: boolean;
}

export interface LinkOptions {
  /** Room code to join, from ?join=. */
  join: string | null;
  /** null = the public PeerJS cloud broker (the library's default). */
  broker: BrokerConfig | null;
  iceMode: IceMode;
  /** Explicit STUN URLs from ?stun=a,b (overrides the default list). */
  stunUrls: string[] | null;
  /** Test only: break on purpose, from ?force-fail=0,1 (0 = the first main attempt, 9 = every main attempt, n = probe n). */
  forceFail: number[];
  /** Test only: ms to wait per attempt or probe, from ?ice-timeout=3000 (null = the defaults). */
  iceTimeoutMs: number | null;
}

/** STUN only: used by the probes and by ?ice=stun. */
export const DEFAULT_STUN = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun.cloudflare.com:3478',
];

/** PeerJS 1.5's own default list includes its free TURN relays; the main connection uses it (relay allowed). */
export const PEERJS_DEFAULT_ICE: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  {
    urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
    username: 'peerjs',
    credential: 'peerjsp',
  },
];

export const ROOM_PREFIX = 'twobeat-';
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const ROOM_LENGTH = 5;

export function parseBroker(spec: string, secureParam: string | null): BrokerConfig | null {
  const m = /^([^:/\s]+)(?::(\d+))?(\/\S*)?$/.exec(spec.trim());
  if (!m) return null;
  const host = m[1] as string;
  const local =
    host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.endsWith('.local');
  const secure = secureParam !== null ? secureParam !== '0' && secureParam !== 'false' : !local;
  const port = m[2] ? Number(m[2]) : secure ? 443 : 80;
  const path = m[3] ?? '/';
  return { host, port, path: path.endsWith('/') ? path : `${path}/`, secure };
}

export function parseOptions(params: URLSearchParams): LinkOptions {
  const brokerSpec = params.get('broker');
  const ice = params.get('ice');
  const stun = params.get('stun');
  const timeout = Number(params.get('ice-timeout'));
  return {
    forceFail: (params.get('force-fail') ?? '')
      .split(',')
      .filter((x) => x.trim() !== '')
      .map((x) => Number(x))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 9),
    iceTimeoutMs: Number.isFinite(timeout) && timeout >= 500 ? timeout : null,
    join: normaliseRoom(params.get('join') ?? '') || null,
    broker: brokerSpec ? parseBroker(brokerSpec, params.get('secure')) : null,
    iceMode: ice === 'stun' || ice === 'none' ? ice : 'peerjs',
    stunUrls: stun
      ? stun
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => (/^stuns?:/.test(s) ? s : `stun:${s}`))
      : null,
  };
}

export function iceServers(o: LinkOptions): RTCIceServer[] {
  if (o.iceMode === 'none') return [];
  if (o.iceMode === 'peerjs') return PEERJS_DEFAULT_ICE;
  return (o.stunUrls ?? DEFAULT_STUN).map((urls) => ({ urls }));
}

/** Query string that makes another phone use the same broker and ICE settings. */
export function sharedParams(params: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams();
  for (const k of ['broker', 'secure', 'ice', 'stun', 'force-fail', 'ice-timeout']) {
    const v = params.get(k);
    if (v !== null) out.set(k, v);
  }
  return out;
}

export function inviteUrl(baseHref: string, room: string, shared: URLSearchParams): string {
  const url = new URL(baseHref);
  const q = new URLSearchParams({ join: room });
  shared.forEach((v, k) => q.set(k, v));
  return `${url.origin}${url.pathname}#/link?${q.toString()}`;
}

export function newRoom(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < ROOM_LENGTH; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return s;
}

/** What people type or paste: any case, spaces, dashes, or the whole peer id. */
export function normaliseRoom(raw: string): string {
  return raw
    .toLowerCase()
    .replace(new RegExp(`^\\s*${ROOM_PREFIX}`), '')
    .replace(/[^a-z0-9]/g, '');
}

export const peerIdFor = (room: string): string => `${ROOM_PREFIX}${room}`;

export function describeOptions(o: LinkOptions): Record<string, unknown> {
  return {
    broker: o.broker ?? 'public PeerJS cloud (0.peerjs.com)',
    iceMode: o.iceMode,
    iceServers: iceServers(o).map((s) => s.urls),
  };
}
