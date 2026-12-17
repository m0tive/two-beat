/**
 * Two Beat ICE Worker: GET /ice returns short-lived Cloudflare TURN credentials, or STUN only when the
 * relay is off, over its monthly cap, or its usage cannot be checked. See docs/proposals/cloudflare-turn.md.
 *
 * Docs used:
 *  - credentials: https://developers.cloudflare.com/realtime/turn/generate-credentials/
 *  - usage:       https://developers.cloudflare.com/realtime/turn/analytics/ (GraphQL `callsTurnUsageAdaptiveGroups`)
 *  - rate limit:  https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
 * Nothing secret is ever logged or returned except the credentials minted for the caller.
 */
import {
  allowedOrigin,
  decide,
  egressFromGraphql,
  monthRange,
  STUN_ONLY,
  type RelayStatus,
  type RTCIceServerLike,
} from './logic.ts';

export interface Env {
  TURN_KEY_ID: string;
  TURN_KEY_API_TOKEN: string;
  ANALYTICS_API_TOKEN: string;
  ACCOUNT_ID: string;
  CAP_GB: string;
  RELAY_ENABLED: string;
  ALLOWED_ORIGINS: string;
  /** Absent on plans without the rate-limiting binding; the check is then skipped. */
  RATE_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
}

const TTL = 7200;
const USAGE_CACHE_S = 300;

const QUERY = `query($account: String!, $from: Date!, $to: Date!) {
  viewer { accounts(filter: { accountTag: $account }) {
    callsTurnUsageAdaptiveGroups(limit: 100, filter: { date_geq: $from, date_leq: $to }) { sum { egressBytes } }
  } }
}`;

/**
 * The Cache API only works on custom domains (not *.workers.dev), so a copy also lives in this
 * isolate's memory. Isolates are reused but not guaranteed, so each layer is best effort.
 */
let memo: { key: string; bytes: number; at: number } | null = null;

/** This month's TURN egress in bytes (UTC), cached 5 minutes; null if the query failed (never cached). */
async function monthlyEgress(env: Env, now: Date): Promise<number | null> {
  const { from, to } = monthRange(now);
  const id = `${env.ACCOUNT_ID}/${from}`;
  if (memo && memo.key === id && now.getTime() - memo.at < USAGE_CACHE_S * 1000) return memo.bytes;
  const key = new Request(`https://usage.invalid/${id}`);
  const hit = await caches.default.match(key);
  if (hit) return ((await hit.json()) as { bytes: number }).bytes;
  try {
    const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.ANALYTICS_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: QUERY, variables: { account: env.ACCOUNT_ID, from, to } }),
    });
    const bytes = res.ok ? egressFromGraphql(await res.json()) : null;
    if (bytes === null) return null;
    memo = { key: id, bytes, at: now.getTime() };
    await caches.default.put(
      key,
      Response.json({ bytes }, { headers: { 'Cache-Control': `max-age=${USAGE_CACHE_S}` } }),
    );
    return bytes;
  } catch {
    return null;
  }
}

async function mint(env: Env): Promise<RTCIceServerLike[] | null> {
  try {
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: TTL }),
      },
    );
    const body = (await res.json()) as { iceServers?: RTCIceServerLike[] };
    return res.ok && Array.isArray(body.iceServers) ? body.iceServers : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = allowedOrigin(req.headers.get('Origin'), env.ALLOWED_ORIGINS);
    const cors: Record<string, string> = {
      Vary: 'Origin',
      'Cache-Control': 'no-store',
      ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    };
    if (url.pathname !== '/ice') return new Response('not found', { status: 404, headers: cors });
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: origin ? 204 : 403,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'GET',
          'Access-Control-Max-Age': '600',
        },
      });
    }
    if (req.method !== 'GET' || !origin) {
      return new Response('forbidden', { status: req.method === 'GET' ? 403 : 405, headers: cors });
    }
    const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown';
    if (env.RATE_LIMITER && !(await env.RATE_LIMITER.limit({ key: ip })).success) {
      return new Response('slow down', { status: 429, headers: { ...cors, 'Retry-After': '60' } });
    }

    const now = new Date();
    const usage = env.RELAY_ENABLED === 'true' ? await monthlyEgress(env, now) : null;
    let relay: RelayStatus = decide({
      enabled: env.RELAY_ENABLED,
      capGb: env.CAP_GB,
      usageBytes: usage,
    });
    if (relay === 'ok') {
      const iceServers = await mint(env);
      if (iceServers) {
        return Response.json(
          {
            iceServers,
            relay,
            ttl: TTL,
            expiresAt: new Date(now.getTime() + TTL * 1000).toISOString(),
          },
          { headers: cors },
        );
      }
      relay = 'unavailable';
    }
    return Response.json({ iceServers: STUN_ONLY, relay }, { headers: cors });
  },
} satisfies ExportedHandler<Env>;
