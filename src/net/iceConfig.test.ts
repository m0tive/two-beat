import { describe, expect, it } from 'vitest';
import {
  fetchIce,
  iceSourceOf,
  normaliseIceUrl,
  relayLine,
  relayOnlyServers,
  stunOnly,
} from './iceConfig.ts';
import { DEFAULT_STUN } from './options.ts';

const OK_BODY = {
  iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    {
      urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443'],
      username: 'user-secret',
      credential: 'pass-secret',
    },
  ],
  relay: 'ok',
  ttl: 7200,
};
const reply =
  (body: unknown, status = 200): typeof fetch =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
const stunUrls = (c: { servers: RTCIceServer[] }) => c.servers.map((s) => s.urls);

describe('normaliseIceUrl', () => {
  it('needs https (http only for localhost) and adds /ice to a bare origin', () => {
    expect(normaliseIceUrl('https://w.example.workers.dev')?.toString()).toBe(
      'https://w.example.workers.dev/ice',
    );
    expect(normaliseIceUrl('https://w.example/custom')?.pathname).toBe('/custom');
    expect(normaliseIceUrl('http://localhost:8787')?.toString()).toBe('http://localhost:8787/ice');
    expect(normaliseIceUrl('http://evil.example')).toBeNull();
    expect(normaliseIceUrl('javascript:alert(1)')).toBeNull();
    expect(normaliseIceUrl('not a url')).toBeNull();
    expect(normaliseIceUrl('')).toBeNull();
    expect(normaliseIceUrl(null)).toBeNull();
  });
});

describe('fetchIce', () => {
  it('is not-configured without a URL and never calls fetch', async () => {
    let called = false;
    const c = await fetchIce(null, null, {
      fetchFn: () => {
        called = true;
        return Promise.reject(new Error('no'));
      },
    });
    expect(called).toBe(false);
    expect(c.status).toBe('not-configured');
    expect(c.configured).toBe(false);
    expect(stunUrls(c)).toEqual(DEFAULT_STUN);
    expect(c.relayServers).toEqual([]);
  });
  it('returns the Worker servers when relay is ok', async () => {
    const c = await fetchIce('https://w.example', null, { fetchFn: reply(OK_BODY) });
    expect(c.status).toBe('ok');
    expect(c.ttl).toBe(7200);
    expect(c.host).toBe('w.example');
    expect(c.servers).toHaveLength(2);
    expect(c.relayServers).toHaveLength(1);
  });
  it.each(['capped', 'disabled', 'unavailable'])(
    'falls back to STUN for relay=%s',
    async (relay) => {
      const body = { iceServers: [{ urls: ['stun:x:1'] }], relay };
      const c = await fetchIce('https://w.example', null, { fetchFn: reply(body) });
      expect(c.status).toBe(relay);
      expect(stunUrls(c)).toEqual(DEFAULT_STUN);
      expect(c.relayServers).toEqual([]);
    },
  );
  it('does not trust relay=ok without credentials', async () => {
    const body = { iceServers: [{ urls: ['stun:x:1'] }], relay: 'ok' };
    const c = await fetchIce('https://w.example', null, { fetchFn: reply(body) });
    expect(c.status).toBe('unavailable');
    expect(stunUrls(c)).toEqual(DEFAULT_STUN);
  });
  it('is unreachable on HTTP errors, network errors, bad JSON and timeouts', async () => {
    const bad = [
      reply({}, 429),
      (() => Promise.reject(new TypeError('network'))) as typeof fetch,
      (() => Promise.resolve(new Response('<html>'))) as typeof fetch,
      ((_u: unknown, init?: RequestInit) =>
        new Promise((_res, rej) =>
          init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))),
        )) as typeof fetch,
    ];
    for (const fetchFn of bad) {
      const c = await fetchIce('https://w.example', ['stun:s:1'], { fetchFn, timeoutMs: 20 });
      expect(c.status).toBe('unreachable');
      expect(c.configured).toBe(true);
      expect(stunUrls(c)).toEqual(['stun:s:1']);
    }
  });
  it('keeps credentials out of the report summary', async () => {
    const c = await fetchIce('https://w.example/ice?x=1', null, { fetchFn: reply(OK_BODY) });
    const json = JSON.stringify(iceSourceOf(c));
    expect(json).not.toMatch(/secret|username|credential/);
    expect(iceSourceOf(c)).toMatchObject({ host: 'w.example', status: 'ok', ttl: 7200 });
    expect(json).not.toMatch(/x=1/);
  });
});

describe('relayOnlyServers', () => {
  const relay = stunOnly('ok', null).servers.concat(OK_BODY.iceServers.slice(1));
  it('keeps only matching turn urls, and keeps the credentials with them', () => {
    expect(relayOnlyServers(relay, 'udp3478')).toEqual([
      {
        urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
        username: 'user-secret',
        credential: 'pass-secret',
      },
    ]);
    expect(relayOnlyServers(relay, 'tls443')?.[0]?.urls).toEqual(['turns:turn.cloudflare.com:443']);
  });
  it('is null when nothing matches', () => {
    expect(relayOnlyServers([], 'tls443')).toBeNull();
    expect(
      relayOnlyServers([{ urls: 'turn:t:80?transport=tcp', username: 'u' }], 'udp3478'),
    ).toBeNull();
  });
});

describe('relayLine', () => {
  it('words each status for the Connection card', () => {
    const line = (status: Parameters<typeof stunOnly>[0]) => relayLine(stunOnly(status, null));
    expect(line('ok')).toBe('ready');
    expect(line('capped')).toBe('paused (monthly cap)');
    expect(line('disabled')).toBe('off');
    expect(line('not-configured')).toBe('not set up');
    expect(relayLine(null)).toMatch(/checking/);
  });
});
