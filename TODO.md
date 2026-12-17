# TODO

Working list of development threads. Milestones and their goals are in [DESIGN.md §17](DESIGN.md); this file tracks what's in flight, what's blocked and what's next. Keep entries short and link to docs or commits. Move finished items to **Done (recent)**, and prune that list now and then.

## In progress

- **M1 rework: stage and puppets** (`#/m1`). Rebuild to match the approved mock-ups and DESIGN §4/§15:
  - the phone is a camera onto the whole stage: opens wide, tap your puppet to zoom in, the camera leads and the puppet follows on a spring;
  - no rods or visible pins; dangling legs; the profile head looks at the other actor;
  - drag the torso, hands and feet to holds; knees bend when the feet are on the floor;
  - each puppet on its own depth plane; crayon cut-out look; flats angled in towards centre stage; a crate; uneven boards.

## Waiting on the owner

- **Cloudflare relay setup.** Follow [worker/README.md](worker/README.md):
  - create a TURN key and an analytics-only API token;
  - run `wrangler secret put` for the four secrets, then deploy;
  - add a $1 budget alert;
  - send the Worker URL, so it can go into `VITE_ICE_URL`.
- **Network tests for step 0b** (`#/link`):
  - phone hotspot: confirms whether the mesh router blocks phone-to-phone traffic;
  - Chrome on both phones;
  - check the mesh app for client isolation or a guest network;
  - once the relay is live, rerun on the same Wi-Fi, on different networks and on mobile data, and send both reports.
- **Playtests:**
  - M0 emphasis scoring and the live edge glow, on Android and iPhone;
  - Sonnet 18 with the reference reading;
  - iPhone: rerun the speaker-routing card, and check whether audio returns to normal loudness after the mic closes;
  - M1 on a real phone, once the rework lands: fps (debug panel), drag feel, zoom.

## Next

- **Step 0b, finish:** with the relay live, measure clock sync, the beat flash and push-to-talk over a working connection. Then write a short verdict in DESIGN §10.
- **M0 close-out write-up:**
  - comma leniency;
  - emphasis tuning;
  - edge-glow strength;
  - stumble attribution (a mid-word falter gets blamed on the next word);
  - calibration simplification.
- **M2: speak on stage.** Combine M0 speaking with the M1 stage:
  - the word prompt in the middle band;
  - the Speak button wired to the M0 hold, mic and scoring;
  - the head wobbles with your voice;
  - pose holds, failure gags, the review, and the 3 starter scenes via the compiler.

## Later / ideas

- Entrances from the flies and through a trapdoor.
- Pose flicks, perhaps.
- Landscape view.
- In-game art editor: MS Paint-style brushes, a cut-out per body part, alpha masks (DESIGN §15).
- Replace the PeerJS broker with our own signalling on the same Worker (see the [TURN proposal](docs/proposals/cloudflare-turn.md), "Later").
- The real game should only accept our own ICE Worker, not `?ice-url=` from an invite link.
- Remaining items on the DESIGN §17 roadmap: M3 robot understudy, M4 two phones, M5 curtain call, M6 3–4 players.

## Known issues

- iPhone output is quiet while the mic is live (the WebKit capture session). Accepted for now; see [docs/research/ios-audio.md](docs/research/ios-audio.md).
- The `#/link` push-to-talk latency crept up to about 1 s with the fake mic in local tests. Not explained yet.
- Firefox for Android hides local addresses (mDNS) unless the mic is live. We work around it by holding the mic open while connecting; see [docs/research/firefox-android-webrtc.md](docs/research/firefox-android-webrtc.md).

## Done (recent)

- Cloudflare TURN Worker with a monthly cap: `worker/`, wired into `#/link` (4ca7750).
- M1 first slice: toy-theatre stage and rod puppets (49bf512), being reworked above.
- Design decisions: camera onto a whole stage, crayon cut-out puppets, angled flats, talking wobble (9c6e05d, 999c30a).
- Research: Firefox for Android WebRTC, Cloudflare TURN proposal with a spending cap.
- Step 0b iterations: mic held while connecting, connection probes, diagnosis.
- Sonnet 18 reference reading in M0 (f06f8cc).
