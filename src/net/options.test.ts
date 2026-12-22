import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STUN,
  iceServers,
  inviteUrl,
  newRoom,
  normaliseRoom,
  parseBroker,
  parseOptions,
  peerIdFor,
  sharedParams,
} from './options.ts';
import type { IceConfig } from './iceConfig.ts';

const q = (s: string) => new URLSearchParams(s);

describe('parseOptions', () => {
  it('defaults to the public broker, auto ICE and no Worker URL', () => {
    const o = parseOptions(q(''), undefined);
    expect(o).toEqual({
      join: null,
      broker: null,
      iceMode: 'auto',
      iceUrl: null,
      stunUrls: null,
      forceFail: [],
      iceTimeoutMs: null,
      sendGainDb: null,
    });
    // Without a Worker answer, auto means STUN only: no dead TURN servers.
    expect(iceServers(o).map((s) => String(s.urls))).toEqual(DEFAULT_STUN);
    expect(iceServers(parseOptions(q('ice=stun'))).map((s) => String(s.urls))).toEqual(
      DEFAULT_STUN,
    );
  });
  it('reads the test-only force-fail and ice-timeout', () => {
    const o = parseOptions(q('force-fail=0,2,x&ice-timeout=3000'));
    expect(o.forceFail).toEqual([0, 2]);
    expect(o.iceTimeoutMs).toBe(3000);
    expect(sharedParams(q('force-fail=1&ice-timeout=2000&join=x')).toString()).toBe(
      'force-fail=1&ice-timeout=2000',
    );
  });
  it('reads the send-gain field-tuning override, clamped to 0..30 dB', () => {
    expect(parseOptions(q('send-gain=12')).sendGainDb).toBe(12);
    expect(parseOptions(q('send-gain=99')).sendGainDb).toBe(30);
    expect(parseOptions(q('send-gain=-5')).sendGainDb).toBe(0);
    expect(parseOptions(q('send-gain=abc')).sendGainDb).toBeNull();
    expect(parseOptions(q('send-gain=')).sendGainDb).toBeNull();
    expect(sharedParams(q('send-gain=9&join=x')).toString()).toBe('send-gain=9');
  });
  it('reads a local broker, plain http for localhost', () => {
    const o = parseOptions(q('broker=localhost:9000&join=ABC-12&ice=none'));
    expect(o.broker).toEqual({ host: 'localhost', port: 9000, path: '/', secure: false });
    expect(o.join).toBe('abc12');
    expect(iceServers(o)).toEqual([]);
  });
  it('uses the fetched servers in auto mode only', () => {
    const ice = { servers: [{ urls: 'turn:x', username: 'u', credential: 'c' }] } as IceConfig;
    expect(iceServers(parseOptions(q(''), undefined), ice)).toEqual(ice.servers);
    expect(iceServers(parseOptions(q('ice=stun'), undefined), ice).map((s) => s.urls)).toEqual(
      DEFAULT_STUN,
    );
  });
  it('takes the Worker URL from ?ice-url= over the build default, and shares it', () => {
    expect(parseOptions(q(''), 'https://w.example').iceUrl).toBe('https://w.example');
    expect(parseOptions(q('ice-url=http://localhost:8787'), 'https://w.example').iceUrl).toBe(
      'http://localhost:8787',
    );
    expect(sharedParams(q('ice-url=http://localhost:8787&join=x')).toString()).toBe(
      'ice-url=http%3A%2F%2Flocalhost%3A8787',
    );
  });
  it('takes a custom STUN list', () => {
    const o = parseOptions(q('ice=stun&stun=example.org:3478,stun:b.example'));
    expect(iceServers(o).map((s) => s.urls)).toEqual(['stun:example.org:3478', 'stun:b.example']);
  });
});

describe('parseBroker', () => {
  it('handles hosts, ports, paths and the secure flag', () => {
    expect(parseBroker('peers.example.com', null)).toEqual({
      host: 'peers.example.com',
      port: 443,
      path: '/',
      secure: true,
    });
    expect(parseBroker('10.0.0.5:9000/myapp', null)).toEqual({
      host: '10.0.0.5',
      port: 9000,
      path: '/myapp/',
      secure: false,
    });
    expect(parseBroker('x.test:8443', '1')?.secure).toBe(true);
    expect(parseBroker('bad host', null)).toBeNull();
  });
});

describe('rooms and invites', () => {
  it('makes short unambiguous codes', () => {
    const r = newRoom(() => 0.5);
    expect(r).toHaveLength(5);
    expect(newRoom()).toMatch(/^[a-z2-9]{5}$/);
    expect(newRoom()).not.toMatch(/[ilo01]/);
  });
  it('normalises typed codes and peer ids', () => {
    expect(normaliseRoom(' K4M-9Q ')).toBe('k4m9q');
    expect(normaliseRoom(peerIdFor('k4m9q'))).toBe('k4m9q');
  });
  it('builds an invite that carries the broker settings', () => {
    const params = q('broker=localhost:9000&ice=none&join=ignored&junk=1');
    const url = inviteUrl(
      'https://example.github.io/two-beat/?x=1#/link?broker=localhost:9000',
      'k4m9q',
      sharedParams(params),
    );
    expect(url).toBe(
      'https://example.github.io/two-beat/#/link?join=k4m9q&broker=localhost%3A9000&ice=none',
    );
  });
});
