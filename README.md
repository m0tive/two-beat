# Two Beat

A silly party rhythm game for theatre: friends perform short scenes from public-domain plays on their phones, sliding paper puppets on stage, striking poses, and holding a button to speak their lines as the words flash up one at a time.

- [DESIGN.md](DESIGN.md): the design doc
- [notes/original-notes.md](notes/original-notes.md): the original planning notes
- [CREDITS.md](CREDITS.md): credits and licences (the reference reading, alignment model, fonts)

## Try it
- https://m0tive.github.io/two-beat/ : landing page
- [Phone check](https://m0tive.github.io/two-beat/#/check): Step 0a platform diagnostics (mic, speaker latency, touch, timing). Ends with a report to send back.
- [Play](https://m0tive.github.io/two-beat/#/play): the game so far. A back-garden cardboard stage seen by a phone-sized camera (three.js, lazy-loaded). It opens on a wide shot; tap a puppet to zoom in, tap empty stage or Wide to zoom out. Drag the puppet's torso to place it; drag a hand or foot to pin it, tap a pinned limb to let go. Zoomed in, tap Speak once to turn on the mic (nothing is recorded or sent), then hold the Speak bar across the bottom and say the opening of "To be, or not to be" as the words slide past (gold rays for a perfect one); you get a review at the end: notes on the grass, then the marked script (`?review=sample` shows a long made-up one; `?text=random` gives new made-up lines at every go). Desktop: Space is Speak when zoomed (cycles actors in the wide shot), Tab cycles, arrows move, W or Escape zooms out, R resets. `#/m1` links still work.
- [Rehearsal test page (M0)](https://m0tive.github.io/two-beat/#/m0): the scoring test bench: the first lines of "To be, or not to be", or Sonnet 18, with settings, calibration and take logs. Sonnet 18 can also take its timing from a recorded reading (Settings: Piece, Timing; press Listen to hear it first).
- [Link test](https://m0tive.github.io/two-beat/#/link): Step 0b, two phones. One taps Host and shares the invite link; the other opens it and taps Join. It reports connection route (direct or Cloudflare relay), round trip, clock sync, a side-by-side beat flash and push-to-talk audio; each phone ends with its own JSON report. Try it on the same Wi-Fi, different Wi-Fi and mobile data. For a local signalling server: `npx peerjs --port 9000` and add `?broker=localhost:9000` (also `&ice=stun|none`, `&stun=host:port`, `&ice-url=<worker url>`) to the link.

## Development
Node 26 (see `.nvmrc`). `npm ci`, then `npm run dev`. Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

Offline tools:
- `scripts/reference/align-sonnet-18.sh`: rebuilds the Sonnet 18 clip and alignment JSON (`public/reference/sonnet-18/`) from the LibriVox recording with the Montreal Forced Aligner; see [scripts/reference/README.md](scripts/reference/README.md).
- `npm run analyse -- take.wav [key=value ...]`: run the onset detector over a recorded WAV.
- `npm run score-takes -- take.json [key=value ...]`: re-score M0 takes or a session export with different scoring settings.

## Relay
The link test can fall back to a TURN relay on Cloudflare for networks where phones cannot reach each other directly. A small Worker in [worker/](worker/README.md) hands out short-lived credentials and stops issuing them once a monthly usage cap is reached (default 100 GB), so a mistake cannot become a bill. Without it the link test uses STUN only.

- The site finds the Worker through `VITE_ICE_URL` at build time (for example in `.env.production`: `VITE_ICE_URL=https://two-beat-ice.<account>.workers.dev`; it is not a secret). `?ice-url=<url>` overrides it and is carried in the invite link. Empty means not configured.
- The Connection card shows `Relay: ready`, `paused (monthly cap)`, `off` or `not set up`; the link report has the same in `iceSource`, never any credentials.
- Setup and the kill switch (`RELAY_ENABLED`): [worker/README.md](worker/README.md). Design: [docs/proposals/cloudflare-turn.md](docs/proposals/cloudflare-turn.md).
