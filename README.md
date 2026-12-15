# Two Beat

A silly party rhythm game for theatre: friends perform short scenes from public-domain plays on their phones, sliding paper puppets on stage, striking poses, and holding a button to speak their lines as the words flash up one at a time.

- [DESIGN.md](DESIGN.md): the design doc
- [notes/original-notes.md](notes/original-notes.md): the original planning notes

## Try it
- https://m0tive.github.io/two-beat/ : landing page
- [Phone check](https://m0tive.github.io/two-beat/#/check): Step 0a platform diagnostics (mic, speaker latency, touch, timing). Ends with a report to send back.
- [Rehearsal prototype (M0)](https://m0tive.github.io/two-beat/#/m0): read the first lines of "To be, or not to be" as the words flash up on a beat. Hold Speak while talking; the mic scores your timing word by word.

## Development
Node 26 (see `.nvmrc`). `npm ci`, then `npm run dev`. Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

Offline tools:
- `npm run analyse -- take.wav [key=value ...]`: run the onset detector over a recorded WAV.
- `npm run score-takes -- take.json [key=value ...]`: re-score M0 takes or a session export with different scoring settings.
