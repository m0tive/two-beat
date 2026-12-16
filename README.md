# Two Beat

A silly party rhythm game for theatre: friends perform short scenes from public-domain plays on their phones, sliding paper puppets on stage, striking poses, and holding a button to speak their lines as the words flash up one at a time.

- [DESIGN.md](DESIGN.md): the design doc
- [notes/original-notes.md](notes/original-notes.md): the original planning notes
- [CREDITS.md](CREDITS.md): credits and licences (the reference reading, alignment model, fonts)

## Try it
- https://m0tive.github.io/two-beat/ : landing page
- [Phone check](https://m0tive.github.io/two-beat/#/check): Step 0a platform diagnostics (mic, speaker latency, touch, timing). Ends with a report to send back.
- [Rehearsal prototype (M0)](https://m0tive.github.io/two-beat/#/m0): read the first lines of "To be, or not to be", or Sonnet 18, as the words flash up. Hold Speak while talking; the mic scores your timing word by word. Sonnet 18 can also take its timing from a recorded reading (Settings: Piece, Timing; press Listen to hear it first).
- [Link test](https://m0tive.github.io/two-beat/#/link): Step 0b, two phones. One taps Host and shares the invite link; the other opens it and taps Join. It reports connection route (STUN only, no TURN), round trip, clock sync, a side-by-side beat flash and push-to-talk audio; each phone ends with its own JSON report. Try it on the same Wi-Fi, different Wi-Fi and mobile data. For a local signalling server: `npx peerjs --port 9000` and add `?broker=localhost:9000` (also `&ice=none|peerjs`, `&stun=host:port`) to the link.

## Development
Node 26 (see `.nvmrc`). `npm ci`, then `npm run dev`. Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

Offline tools:
- `scripts/reference/align-sonnet-18.sh`: rebuilds the Sonnet 18 clip and alignment JSON (`public/reference/sonnet-18/`) from the LibriVox recording with the Montreal Forced Aligner; see [scripts/reference/README.md](scripts/reference/README.md).
- `npm run analyse -- take.wav [key=value ...]`: run the onset detector over a recorded WAV.
- `npm run score-takes -- take.json [key=value ...]`: re-score M0 takes or a session export with different scoring settings.
