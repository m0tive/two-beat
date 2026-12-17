# TODO

Working list of development threads. Milestones and their goals are in [DESIGN.md §17](DESIGN.md); this file tracks what's in flight, what's blocked and what's next. Keep entries short and link to docs or commits. Move finished items to **Done (recent)**, and prune that list now and then.

## In progress

- **Cardboard-box restyle** (DESIGN §15): landed in the working tree, awaiting review. Box (open-topped cuboid: full-height walls with rims, front frame with the wobbly cut-card opening about 4.2 x 2.4 actors inset on all sides, floor out to the walls so the wings are hidden strips behind the side bars where puppets (x to 8.8) can wait, backdrop painted wall to wall up to the rim, label/sticker/arrows/tape decals, pencil guide), lawn and garden; four layers (front hedge and crate, four actor lanes 0.1 apart with two extra puppets Jester and Squire, angled main scenery, backdrop); long-lens camera with a vertical stretch to match the mock-ups; retuned look-around. Card, floorboards, lawn and garden are one GLSL bake program (mode uniform) rendered once at load into small render targets (1024x512 floor, 512x512 card, small lawn/garden, no mips on the blurred ones). Loader groups box+lawn, scenery, actors, with per-step compile and GPU upload tasks, a timer that drives reveals without rAF, and a 5 s GPU-step watchdog. URL switches for device A/B: `?gl-mips=0`, `?gl-tex=bitmap|data`, `?gl-compile=async|sync|lazy`, `?gl-pr=1`. Open: real drawn art for puppets and scenery; phone GPU timings of the new bakes and choosing defaults for the gl-* switches from device data (defaults are only measured in software GL); the wide shot now frames the whole box plus lawn beyond the rim (about half the opening wide, not 40%); masking tape removed, one parcel-tape strip over the top edge; re-check the framing on real phones. Supersedes the theatre polish items below.
- **M1 polish** (`#/m1`), after the rework landed:
  - when zoomed, hide or shrink the near audience rows and the stage lip (they fill the bottom third);
  - less roof in the wide shot (`WIDE_FIT` / `WIDE_FOCUS_Y` in `cameraRig.ts`);
  - the lamp cones look beige;
  - torsos are boxy;
  - a hold-point prop (peg);
  - check real fps and touch hit sizes on a phone;
  - Back while loading: it was only slow, and hidden during the font wait. The router's navigation is a React transition that competed with the paint queue (about 0.8 s from tap to landing at 6x throttle), and Back did not exist until fonts were in. Now Back is there from the first frame and, on press, aborts everything first (AbortSignal checked between paint tasks, font wait cancelled, render loop stopped, geometries/materials/textures/renderer disposed, `forceContextLoss`); popstate does the same. About 130-200 ms to landing at 6x throttle; `window.__twoBeatLive` counters (loops, pumps, renderers) read 0 afterwards. Still open: the lazy route chunk shows nothing for the first moments, so Back cannot exist before it arrives.
  - look around in the wide shot (`lookAround.ts`): drag on empty stage pans, pinch zooms about the midpoint, wheel / ctrl+wheel zooms; rubber-banded and capped, springs back underdamped on release. A second finger on empty stage during a puppet drag is ignored. Not in the zoomed shot. Needs a feel check on a real phone (caps `LOOK_CAP`, spring `LOOK_RELEASE`).
  - startup (phone: long black screen; Firefox Android took ~95 s to finish painting): reworked to a blocking "Setting the stage…" loader. Web fonts are awaited first (3 s timeout, spinner only); the art is painted with real crayon textures in a time-budgeted loop (35 ms slices, MessageChannel yield, no idle callbacks, no full render per frame while loading) in three reveal groups: floor+house, then scenery, then actors, each fading and sliding in. Nothing on the stage is touchable until all three are in; Back stays. The Debug panel (shown when ready) has the build, per-group timings and a Copy details button (JSON); after 8 s of loading the loader offers Copy details too. Firefox renders at pixel ratio 1.5 and no MSAA. Still open: confirm the new timings on the real phone (Firefox and Chrome) with Copy details; chromium 4x throttle with software GL is ~2.5-2.9 s, short of the 2 s goal; OffscreenCanvas / ImageBitmap uploads are the next lever.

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

- **Multiple actors per player:** several "YOU" pins, each naming its character, and a "<Character> is next!" warning with a headshot before a cue, so the player has to find and grab the right actor (ties in with the casting screen, M2b, and doubled parts).
- Interaction: only your own actor is interactive (drag, pick); the other actors are unclickable. M1 still lets every actor be dragged, which is deliberate for now.
- **Scene picker and casting screen (M2b, after M2):** scene card with title, source play and summary; actor headshots to pick your part (or a group of doubled parts). Becomes the multiplayer lobby in M4. See DESIGN §12 and §17.
- **Cue-driven camera (M2 or later):** when it's not your line, cut out to the wide shot so you watch the others perform; as your cue approaches, zoom in on your actor for your line or stage direction. Open question: zoom automatically, or make zooming in yourself part of the challenge (a missed cue costs a point). See DESIGN §18.
- **Performance phase:** compressed GPU textures (KTX2/Basis) in atlases for the drawn art; move any remaining canvas painting off the main thread (OffscreenCanvas in a worker); measure on real phones (Firefox and Chrome on Android, iPhone).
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

- Firefox for Android: right after load it showed 30 fps with CPU-backed canvases against 49 with `gl-canvas=gpu` (one reading each). Check whether it settles, or whether CPU canvases cost something every frame.

## Done (recent)

- Player pins (`pins.ts`, styles `?pins=a|b|c|d`, Debug cycle button) replace the pink selection ring: HTML markers above each head, projected every frame without React state, shown once the actors have landed. Default style d (number badge, picked by the owner); off screen only your own pins stay, clamped to the edge with an arrow.

- Torso handling: a crouch (drag down) is kept on release instead of snapping to standing; a lifted actor falls under gravity when released (`falling` in `PuppetState`, `FALL_GRAVITY` 22, landing dip) instead of hovering, and can be caught mid-fall; releasing the up/down keys counts as a release.
- Legs: knees always bend forward (toward the toes, which now follow the facing; `solveKnee`), dangling legs keep a slight forward bend, and a leg whose knee rises above the waist is drawn in front of the torso (hysteresis band, per leg).
- Zoomed shot dropped (`ZOOM_FIT` 3.5 x 6.4, `ZOOM_Y_OFFSET` -0.2): head about 33% from the top, torso and raised arms in shot; placeholder spoken line "To be, or not to be" (Permanent Marker on a paper strip, HTML overlay in Stage.tsx, fades with zoom, debug toggle) above the Speak button until M2.
- Load drop-in has no black frame: pieces appear at full colour (the fade-from-black is gone) and drop in as placed.
- Wide shot framed lower (same 24 degree pitch, `WIDE_FOCUS_Y` 1.9): back rim at the top edge, lip about 78% down, bottom quarter lawn for the UI.
- Look-around pan stays where released while the view is within the box's walls; past them (rubber band) it springs to the nearest in-range spot; vertical pan and pinch still spring back; Wide resets.
- "Tap your puppet" shows only until the first selection this visit (pink ring stays).
- Loading: scenery and actors are lowered into the open box from above with a small bounce (as if placed by hand), instead of sliding up from below.
- Walking steps one foot at a time: the leading foot steps first as the torso pulls away, the trailing foot when its leg is about straight (98% of reach); 0.15-0.25 s arcs, one foot always planted, feet settle under the body when the drag stops; pinned feet never auto-step.
- Zoom-in/out spring is calmer: damping 0.78 (about 2% overshoot, settled in ~0.6 s), smaller whip kick; look-release and drag-follow springs untouched.
- Puppets face the way they were last moved (no snapping to nearby actors); a flip mirrors head, torso, arms and arm poses, while legs and pinned feet stay put.
- The box is an open-topped cuboid: full-height walls with a visible rim, the front an inset frame, the floor running into wings behind the frame.
- Firefox for Android startup fixed: 16 s → 1.1 s on the test phone (Chrome 1.25–1.6 s). Cause: reading GPU-painted 2D canvases back for texture upload (13–105 s stalls). Fix: CPU-backed canvases (`willReadFrequently`), the default; `?gl-canvas=gpu` restores the old path. `gl-tex=bitmap` was slowest on both browsers and looked broken while loading on Firefox; don't use it.
- M1 rework to the approved mock-ups: the phone is a camera onto the whole stage, crayon cut-out puppets with dangling legs and holds, depth planes, angled flats (see commit).
- `TODO.md` added.
- Cloudflare TURN Worker with a monthly cap: `worker/`, wired into `#/link` (4ca7750).
- M1 first slice: toy-theatre stage and rod puppets (49bf512), being reworked above.
- Design decisions: camera onto a whole stage, crayon cut-out puppets, angled flats, talking wobble (9c6e05d, 999c30a).
- Research: Firefox for Android WebRTC, Cloudflare TURN proposal with a spending cap.
- Step 0b iterations: mic held while connecting, connection probes, diagnosis.
- Sonnet 18 reference reading in M0 (f06f8cc).
