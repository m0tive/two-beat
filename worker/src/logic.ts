/** Pure decisions for the ICE Worker, kept apart from I/O so they can be unit tested. */

export type RelayStatus = 'ok' | 'capped' | 'disabled' | 'unavailable';

/** Exact match against the comma-separated allow-list; returns the origin to echo in CORS, or null. */
export function allowedOrigin(origin: string | null, list: string): string | null {
  if (!origin) return null;
  return list
    .split(',')
    .map((s) => s.trim())
    .includes(origin)
    ? origin
    : null;
}

/** First day of the current UTC month and today, as YYYY-MM-DD (the analytics `date_geq`/`date_leq` filters). */
export function monthRange(now: Date): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10);
  return { from: `${to.slice(0, 8)}01`, to };
}

/**
 * What to do with a request. `usageBytes` is this month's TURN egress, or null when it could not be
 * read: we then fail closed (no relay). Order matters: the kill switch wins, then unknown usage.
 */
export function decide(opts: {
  enabled: string | undefined;
  capGb: string | undefined;
  usageBytes: number | null;
}): RelayStatus {
  if (opts.enabled !== 'true') return 'disabled';
  const cap = Number(opts.capGb);
  if (opts.usageBytes === null || !Number.isFinite(cap) || cap < 0) return 'unavailable';
  return opts.usageBytes >= cap * 1e9 ? 'capped' : 'ok';
}

/** Total egress from the GraphQL reply (one row per group; we sum whatever rows come back), or null if malformed. */
export function egressFromGraphql(json: unknown): number | null {
  const j = json as {
    errors?: unknown[] | null;
    data?: {
      viewer?: {
        accounts?: { callsTurnUsageAdaptiveGroups?: { sum?: { egressBytes?: number } }[] }[];
      };
    };
  };
  if (j?.errors?.length) return null;
  const rows = j?.data?.viewer?.accounts?.[0]?.callsTurnUsageAdaptiveGroups;
  if (!Array.isArray(rows)) return null;
  let total = 0;
  for (const r of rows) {
    const n = r.sum?.egressBytes;
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    total += n;
  }
  return total;
}

export const STUN_ONLY: RTCIceServerLike[] = [
  { urls: ['stun:stun.cloudflare.com:3478'] },
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

export interface RTCIceServerLike {
  urls: string[];
  username?: string;
  credential?: string;
}
