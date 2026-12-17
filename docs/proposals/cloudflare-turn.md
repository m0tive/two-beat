# Proposal: Cloudflare TURN relay via a tiny Worker

*Status: built, awaiting deploy (December 2026). The Worker is in `worker/` and the site side is in `src/net/`; the owner steps below are still to do. Differences from this plan: see "As built" at the end.*

## Why

Step 0b (`#/link`) could not connect two Android phones running Firefox 162 on the same home Wi-Fi:

1. **No mic capture:** both phones offered only mDNS (`.local`) host candidates, which the other phone never resolved. The only pairs left were host → remote server-reflexive, which need NAT hairpinning; they got no responses.
2. **Mic held open during negotiation:** real private IPv4 and global IPv6 host candidates appeared on both sides, yet every same-LAN pair still failed. The most likely cause is the Wi-Fi blocking phone-to-phone traffic (client isolation). Other possibilities, such as an Android local-network restriction or a Firefox bug, rank lower.
3. **No relay to fall back on:** every PeerJS TURN server (`turn:eu-0/us-0.turn.peerjs.com:3478`) raised `icecandidateerror` 701 ("couldn't reach the STUN or TURN server"), and no relay candidate was gathered. A PeerJS maintainer has said the project's free TURN was discontinued ([peers/peerjs#1182](https://github.com/peers/peerjs/issues/1182)).

A relay we control, reachable on port 443, rescues isolated or restrictive networks. Remote ("Apart") play on mobile data needs it anyway. DESIGN §10 already planned "Cloudflare or Metered TURN later as a config change", and "a tiny Cloudflare Worker later if needed".

## How it works with a static site

GitHub Pages can't hold a secret, so a Cloudflare Worker sits in between and mints short-lived credentials.

```
Phone (GitHub Pages site)          Cloudflare Worker (secret lives here)     Cloudflare TURN API
        |  GET /ice  ───────────────>  |                                          |
        |                              |  POST …/turn/keys/{KEY_ID}/credentials/  |
        |                              |       generate-ice-servers               |
        |                              |  Authorization: Bearer <API token>  ───> |
        |                              |  <── { iceServers: [stun, turn, turns],  |
        |                              |        username, credential (expires) }  |
        |  <── same JSON (CORS ok)     |                                          |
        |
        └─ new Peer({ config: { iceServers } })
```

- **Endpoint:** `POST https://rtc.live.cloudflare.com/v1/turn/keys/$TURN_KEY_ID/credentials/generate-ice-servers`. Send the headers `Authorization: Bearer $TURN_KEY_API_TOKEN` and `Content-Type: application/json`, with the body `{"ttl": 86400}`. It returns `201` with `{ "iceServers": [ { "urls": [...], "username", "credential" } ] }`, ready to pass to `RTCPeerConnection` or PeerJS. Use this endpoint, not the older `credentials/generate`. ([docs](https://developers.cloudflare.com/realtime/turn/generate-credentials/))
- **URLs returned:**
  - STUN: `stun:stun.cloudflare.com:3478` and `:443`.
  - TURN: `turn:turn.cloudflare.com:3478` over UDP and over TCP, `turn:…:443` over UDP, and `turn:…:80` over TCP.
  - TURN over TLS: `turns:turn.cloudflare.com:5349` and `turns:…:443`.
  - ([service addresses](https://developers.cloudflare.com/realtime/turn/what-is-turn/))
- **Credential lifetime:** up to 48 hours. Credentials can be revoked early with `POST …/credentials/$USERNAME/revoke`. Cloudflare advises a TTL longer than the expected session, and supporting ICE restart for when a credential expires mid-session. ([FAQ](https://developers.cloudflare.com/realtime/turn/faq/))
- **Limits per allocation:** about 5 new IPs per second, 5–10 thousand packets per second, and 50–100 Mbps. The relay can't reach IPv6 peers. Neither limit matters for push-to-talk audio between up to four phones.

## Cost

- **STUN:** free and unlimited.
- **TURN:** $0.05 per GB sent from Cloudflare to the client. The [FAQ](https://developers.cloudflare.com/realtime/turn/faq/) and the [SFU pricing page](https://developers.cloudflare.com/realtime/sfu/platform/pricing/) say the first 1,000 GB a month is free, shared between TURN and the SFU. The [TURN overview](https://developers.cloudflare.com/realtime/turn/) instead suggests TURN is free only alongside the SFU. Confirm in the dashboard before relying on the free allowance.
- **Only relayed traffic counts.** Connections that ICE makes directly cost nothing. Push-to-talk Opus is a few GB per thousand player-hours.
- **Workers free plan:** 100,000 requests a day, which means one request per connection. ([limits](https://developers.cloudflare.com/workers/platform/limits/))

## Abuse controls

Cloudflare's example Worker warns that without a check "anyone can use your TURN key", and it doesn't include one itself. We would add:

- **Origin check:** answer only requests whose `Origin` is `https://m0tive.github.io`, or `localhost` in dev, and set CORS to that origin.
- **Rate limit:** use the Workers [rate-limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), a few requests a minute per IP. Its limits are approximate and per location, and whether the free plan includes it is unconfirmed, so test it.
- **Short TTL:** 2 hours rather than the full 48. The page refetches credentials before each connection anyway.
- **Spending cap:** see the next section.

An origin check is not authentication; a script can fake the header. The goal is to make casual misuse a nuisance, not to make it impossible. If abuse ever happens, rotate the key by creating a new one and deleting the old.

## Spending cap

This is an evening-and-weekend project, so if anything goes wrong the relay should stop working, not run up a bill.

**Cloudflare can't cap TURN spend itself.** Its [spending limits](https://developers.cloudflare.com/billing/manage/spend-management/) cover only Workers and Durable Objects ("Support for more products is coming soon"). For everything else, including TURN, the only control is a budget alert, which emails you while usage carries on. Even the supported limits are "not an exact maximum bill", because usage reporting and blocking take time.

So the cap lives in our Worker:

1. **Usage check before issuing credentials.** The Worker queries this calendar month's TURN `egressBytes` through the [GraphQL Analytics API](https://developers.cloudflare.com/realtime/turn/analytics/) (`callsTurnUsageAdaptiveGroups`). This needs a separate API token with only the "Account Analytics" read permission. If usage is at or above `CAP_GB` (default **100 GB**, a tenth of the free 1,000 GB), the Worker returns `{"iceServers": [<STUN only>], "relay": "capped"}` instead of minting credentials.
   - **The game degrades rather than failing:** direct connections still work, relay-only networks don't, and the connection screen and the `#/link` report say "relay paused: monthly cap reached".
   - **Caching:** the usage figure is cached for 5 minutes with the Workers Cache API, which is free, so there isn't a GraphQL query on every request.
   - **If the usage query fails,** the Worker fails closed: no relay.
2. **Short credential TTL (2 h).** Once the cap trips, credentials already issued expire within 2 hours. Cloudflare disconnects relays whose credentials have expired.
3. **Rate limiting plus the origin check** (above), so nobody can stockpile credentials just before the cap trips.
4. **Workers stays on the free plan.** It can't be billed: past 100,000 requests a day it just returns errors ([limits](https://developers.cloudflare.com/workers/platform/limits/)), and an error also means no relay.
5. **Kill switches:**
   - **Worker setting:** set the Worker variable `RELAY_ENABLED=false`, with `wrangler secret put` or in the dashboard. This takes effect immediately for new requests.
   - **Delete the TURN key in the dashboard.** I expect this to stop everything, but the docs don't say whether deleting a key cancels credentials already issued. Single credentials can also be revoked with `POST …/credentials/$USERNAME/revoke`.
6. **Budget alert at a low amount (for example $1)** as a backstop, to email you if anything gets past the cap.

**Worst-case overshoot** is what's already in flight once the cap trips: credentials already issued, each valid for up to 2 hours, plus up to 5 minutes of cache delay and Cloudflare's own lag in reporting usage. Each allocation is limited to roughly 50–100 Mbps. With rate limiting, a burst of misuse should stay well inside the 900 GB left before charges start, so the expected bill is $0. The only charges would be for egress beyond 1,000 GB in a month.

## Plan

1. **`worker/` folder:**
   - the Worker, about 60 lines: `GET /ice` → usage check (cached) → generate-ice-servers (2 h TTL) → JSON, plus the origin check, CORS, the rate limit, `CAP_GB` and `RELAY_ENABLED`;
   - `wrangler.toml`;
   - a README with the setup steps.
2. **Site:**
   - fetch `iceServers` from the Worker. Its URL comes from a build-time constant, overridable with `?ice-url=`;
   - drop PeerJS's dead TURN servers;
   - if the Worker can't be reached, fall back to STUN only (Cloudflare STUN plus Google);
   - also fall back to STUN only if the Worker answers `relay: "capped"` or `"disabled"`;
   - record in the report which source was used and the relay status, without credentials.
3. **`#/link` probes:**
   - Cloudflare relay only on UDP 3478;
   - Cloudflare relay only over TURN/TLS on 443;
   - plus a relay check of its own: gather with `iceTransportPolicy: "relay"` and look for a `relay` candidate.
4. **Docs:** update DESIGN §10, the README and CREDITS if needed.

### Owner steps (Cloudflare account)

1. Cloudflare dashboard → Realtime → TURN Server → **Create TURN key**. Save the key ID and the secret; the secret is shown only once.
2. Create an API token with only **Account Analytics: Read** for the usage check, and note your account ID.
3. In `worker/`, run `npx wrangler login`. Then run `npx wrangler secret put` for each of `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`, `ANALYTICS_API_TOKEN` and `ACCOUNT_ID`. Then run `npx wrangler deploy`. Leave the account on the Workers free plan.
4. Billing → Spend management: add a budget alert at a low amount, for example $1.
5. Share the Worker URL (`https://<name>.<account>.workers.dev`) so the site can be pointed at it.

## Later

The same Worker could replace the public PeerJS broker for signalling, for example by hosting a PeerJS-compatible server or our own small WebSocket signaller on Durable Objects. That would give us one small piece of infrastructure we control.

## Open questions

- Whether the free allowance applies to standalone TURN: see Cost above.
- Whether the rate-limiting binding is on the free plan.
- Whether TURN needs a payment method on file at all, and whether deleting a TURN key cancels credentials already issued.
- How quickly TURN usage shows up in GraphQL. This sets how much the cap can overshoot.
- Whether the relay works from Firefox for Android: the docs don't say, and the probes will tell us.
- Whether the home Wi-Fi in the failing test really isolates clients. Check with a phone-hotspot test and a Chrome-to-Chrome test.

## As built

- **Worker:** `worker/` (own `package.json`, `wrangler.toml`, tests, README with the owner steps). `GET /ice` only; the rate limit binding is skipped if absent; the usage check queries `callsTurnUsageAdaptiveGroups` with `date_geq`/`date_leq` (first of the UTC month to today), summing `egressBytes`.
- **Statuses** returned in `relay`: `ok`, `capped`, `disabled`, `unavailable` (usage query or credential minting failed, fail closed). The site adds `unreachable` (Worker did not answer in 4 s) and `not-configured`.
- **Usage cache:** the Cache API only works on custom domains, not `*.workers.dev`, so the Worker also keeps the figure in isolate memory for 5 minutes. On `workers.dev` that is best effort: an isolate that has been recycled queries again. That costs one GraphQL call, nothing more.
- **Site:** `src/net/iceConfig.ts`. The URL comes from `VITE_ICE_URL` or `?ice-url=` (https, or http for localhost). PeerJS's dead TURN servers and `?ice=peerjs` are gone. Probes 3 and 4 are now relay-only over UDP 3478 and over TURN/TLS 443, skipped with "no relay credentials" when there are none. Each phone also does a gather-only relay self-check (5 s) right after fetching credentials. The report is `schemaVersion` 4 with an `iceSource` block.
