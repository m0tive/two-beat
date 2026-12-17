# two-beat-ice: TURN credentials Worker

A small Cloudflare Worker for the Two Beat link test. `GET /ice` returns ICE servers: Cloudflare TURN credentials valid for 2 hours, or STUN only when the relay is off, over its monthly cap, or its usage cannot be checked. Design and reasoning: [docs/proposals/cloudflare-turn.md](../docs/proposals/cloudflare-turn.md).

Stay on the Workers **free plan**: it cannot be billed, and past its daily request limit it simply errors (which the site treats as "no relay").

## One-time setup

1. **TURN key.** Cloudflare dashboard, Realtime, TURN Server, **Create TURN key**. Save the key ID (`TURN_KEY_ID`) and the API token shown once (`TURN_KEY_API_TOKEN`).
2. **Analytics token.** My Profile, API Tokens, Create Token, custom: permission **Account, Account Analytics, Read**, nothing else, limited to your account (`ANALYTICS_API_TOKEN`).
3. **Account ID.** Shown on the dashboard overview page, or in the URL after `dash.cloudflare.com/` (`ACCOUNT_ID`).
4. **Deploy** (Node 26, from this folder):
   ```
   npm install
   npx wrangler login
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   npx wrangler secret put ANALYTICS_API_TOKEN
   npx wrangler secret put ACCOUNT_ID
   npx wrangler deploy
   ```
   (`secret put` before the first deploy offers to create the Worker; say yes.) Deploy prints the URL, `https://two-beat-ice.<account>.workers.dev`.
5. **Budget alert.** Dashboard, Billing, Spend management (budget alerts): add one at about $1. Cloudflare cannot hard-cap TURN spend, so this is only a backstop email; the real cap is `CAP_GB`.
6. **Point the site at it.** Put `VITE_ICE_URL=https://two-beat-ice.<account>.workers.dev` in `.env.production` in the repo root (not a secret) and redeploy the site, or try it first with `?ice-url=<url>` on the link-test page.

## Changing settings

Variables are in `wrangler.toml` under `[vars]`. Edit and run `npx wrangler deploy`, or change them in the dashboard (Workers, two-beat-ice, Settings, Variables; note a later deploy resets them to the file).

- **Kill switch:** `RELAY_ENABLED = "false"` makes every request STUN only, immediately for new requests. Set it back to `"true"` to resume.
- **Cap:** `CAP_GB = "100"` (decimal GB of TURN egress this UTC month). Cloudflare's free allowance is stated as 1,000 GB; confirm it in the dashboard.
- **Allowed sites:** `ALLOWED_ORIGINS` is a comma-separated list of exact origins. Add one if the site moves.
- **Rate limit:** `[[ratelimits]]` in `wrangler.toml` (6 requests a minute per IP). If your plan lacks the binding the Worker skips the check.
- **Deleting the TURN key** in the dashboard stops new credentials at the source. Whether it cancels credentials already issued is not documented; they expire within 2 hours anyway.

## Testing

```
npm test                 # unit tests (origin check, cap decision, month range, GraphQL parsing)
npm run typecheck
npx wrangler dev         # local; put fake or real secrets in .dev.vars (git-ignored)
curl -i -H 'Origin: https://m0tive.github.io' https://two-beat-ice.<account>.workers.dev/ice
curl -i https://two-beat-ice.<account>.workers.dev/ice     # no Origin: 403
```

With fake secrets the upstream calls fail and the Worker answers `relay: "unavailable"`, which is the fail-closed path.

## What `relay` means in the reply

| `relay` | Meaning | Site shows |
| --- | --- | --- |
| `ok` | TURN credentials included (`ttl`, `expiresAt` too) | Relay: ready |
| `capped` | This month's egress is at or above `CAP_GB`; STUN only | Relay: paused (monthly cap) |
| `disabled` | `RELAY_ENABLED` is not `true`; STUN only | Relay: off |
| `unavailable` | Usage could not be read, or Cloudflare would not mint credentials: fail closed; STUN only | Relay: unavailable |

The site itself also reports `unreachable` (the Worker did not answer within 4 s or returned an error, including 429 from the rate limit) and `not-configured` (no URL). All of them fall back to STUN only; direct connections still work.

Notes: the usage figure is cached 5 minutes (Cache API on custom domains, isolate memory otherwise), so the cap can overshoot by a few minutes of traffic plus Cloudflare's reporting lag. An origin check is not authentication; it only stops casual use from other sites.
