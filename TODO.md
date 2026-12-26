# TODO

Working list of development threads. Milestones and their goals are in [DESIGN.md §17](DESIGN.md); this file tracks what's in flight, what's blocked and what's next. Keep entries short and link to docs or commits. Move finished items to **Done (recent)**, and prune that list now and then.

## In progress

- **Loading order**: the stage is set back to front (ground and garden, box, scenery, actors; DESIGN §15), so the garden no longer pops in last. To judge on a phone: the box now waits for the garden to be painted (about 0.8 s later at 4x CPU throttle in software GL).
- **M2: speak on stage** (`#/play`, DESIGN §5 and §16). First playable piece done: zoom on an actor, hold Speak, four lines of Hamlet slide past over their head (said, to say, next), live tint, a wide Speak bar. The end-of-scene review is built for solo (notes, then the marked script; DESIGN §6), awaiting the owner's look. Left: pose holds and failure gags (both on hold, owner), more lines and the 3 starter scenes via the compiler, scene picker (M2b). Weak: the game's score has only been driven by a synthetic voice; the pacer is re-run about 30 times a second while speaking; no projection meter.
  - **To check on a phone** (Firefox Android first):
    - **unfamiliar words** (`#/play?text=random`, new silly sentences at every go, `play/randomText.ts`): how much harder are they than Hamlet, and what do both scores say;
    - **scoring, being compared:** the review shows today's score and a trial score with more for the big syllables. The owner finds perfect words hard to get and 70 easy. Likely causes: perfect is within 90 ms; a word with no clear start of its own is always "good", never perfect; and "good" is worth 60%, so an all-good line is already about 66 for timing. Decide on the weights, then remove the loser;
    - the review, first from `#/play?review=sample`: do the notes read at a glance and is the arrival (about 1.5 s) lively but smooth; in the long script, swiping, dragging the strip at the right, and **Next slip**; is the script too long to be worth reading;
    - a real speech to the end with Speak still held: the notes appear, lifting the thumb presses nothing, **Again** is ready to speak, **Done** leaves the wide shot;
    - the first tap asks for the mic, and a press afterwards starts at once (also after hiding the page and coming back);
    - the Speak bar held by either thumb while the other drags the puppet, its hands and feet: comfortable, no lost release, no long-press menu, no stray zoom;
    - a second thumb on the held bar, then lifted: the speech goes on;
    - Android's swipe-up from the bottom edge: does it miss the bar, and does holding the bar ever start it?
    - the sliding words at speed: are the middle word and the small next one readable, does seeing the next word help or distract, and is the slide smooth in Firefox;
    - the sun rays on an impact word: smooth in Firefox with no hitch as they burst, bright enough on the small card;
    - the 1 s "Shh" is enough in a real room; words move on with a real voice at 90 bpm; grades feel fair without clap calibration (mic offset 0);
    - the voice level on the puppet: quiet speech moves it, room noise does not;
    - the mouth and the head's back-and-forward rocking (`talk.ts`) were tuned on made-up speech: does the mouth keep up with a real voice and shut between words, does the head flip once per syllable, and does talking against shouting show (`FORCE_*` in `performance.ts`)? The bear is already open-mouthed at rest, so he shows it least;
    - someone reading faster than 90 bpm gets ahead of the words (they wait for you but do not speed up): is that annoying?
    - fps while speaking, and no hitch as words pop.
- **M1 wrap-up** (the stage page, now the game at `#/play`; DESIGN §15). The box stage, puppets, camera, look-around, loader and player pins have all landed (see Done). Left before calling M1 done:
  - real drawn art for the scenery (crayon placeholders stand in);
  - characters are now looks (six choices, four colours; six presets; DESIGN §15), Debug dressing and `?cast=` codes, to judge on a phone. Weak: a bear in a wig barely shows against fur of the same colour; the cheek is faint on the darkest skin; a mix is painted coarser if its pieces are big; a skirted actor's dragged foot shows as a thin leg from behind the gown; the bear's upper arms read as one dark mass with the body when hanging; a settled skirt's outline is faceted at its widest point (4 by 6 grid) and a sliver of ankle can show under the hem in a deep crouch;
  - pick defaults for the `gl-*` switches from real-phone Copy details reports (only measured in software GL so far);
  - pins: overlap when actors stand close; they don't shrink with depth, so back-lane pins look detached;
  - re-check the deepest crouch (softened to −0.9, once looked cross-legged) and the pan speed (`LOOK_PAN_GAIN` 1.6) on a phone;
  - box front: owner chose `flaps` (now the default; `?box=frame|open` kept for comparison). Check the flaps' height and tape placement on a phone; the flaps look a little tall and plain (cardboard detail, maybe a slight taper).
  - lawn experiment (`?grass=flat|base|tufts`, `?grass-n=`; DESIGN §15), built for the owner to judge on a phone; now the default (owner likes the look; fps on real phones still to confirm, `?grass=flat` to compare). The fringe stands closer to the box with longer blades. Second pass after owner feedback: no gradients anywhere (flat painted shapes only), one shared warm yellow-green palette, uniform lawn up to the box, a flat dark green shadow band and tight shadow at the box foot with a lawn-coloured skirt under the fringe so blade feet are invisible, 4 hand-designed chunky tufts, 6-petal daisies lying nearly flat with a shadow. Needs the owner's eye on a phone (colour against the castle and card, fringe weight, side fringe is mostly off screen when panned). Measurements (software GL, Chromium, 432×802, CPU throttle 4, flat and tufts interleaved, 3 runs each, medians; fps pessimistic): flat 40 draws / 362 tris / 20 fps, full load 3.8 s; tufts n=320 (default) 44 / 1072 / 17 fps, 4.0 s (atlas+strip paint and upload about 70 ms, lawn+shadow bake about 80 ms vs 20). `base` renders (bare shadow band and lawn, no fringe). Still to check on Firefox Android (fps, load in Copy details).
  - whole new look against the old lawn without garden (software GL, CPU throttle 4, 3 runs each, medians): 15 vs 19 fps, full load 4.6 vs 4.2 s, 48 vs 42 draws. Confirm on a real phone, Firefox first.
  - painted set brightened to match the mock-up (DESIGN §15). Check on a phone: actor contrast against the brighter bushes and castle, and that the peach-cream clouds read well. Still weaker than the mock-up: castle stonework and leaf edges are plainer, no distant trees on the hills, clouds are flatter.
  - box cardboard (DESIGN §15, `?edge=flat|parallax`): corrugated cut edge baked as a real cross-section with a depth cue, plain calm warm card faces with flat brush dabs (no relief), flat crisp construction cues (worn edge lines and nicks, seam strokes, ragged-edged corner shade), floor moved behind the lip (z-fight fix), camera near 10 to 16. Software GL, 432×802, CPU throttle 4, median of 3, `grass=tufts`: draws 44 to 46, full load 3.9 s to 3.7 s (card bake about 480 ms to about 425 ms, edge bake 12 ms; software GL, medians of 3, so still check bake time on Firefox Android), triangles 1044 to about 2750 (cue quads), fps 17 both. To check on a phone: whether the parallax is worth keeping (subtle), and whether the faces need more dab contrast to match the mock-up's painterly panels.
  - one sun from the right (`sun.ts`, DESIGN §15) after the owner found the side shadows drawn-on: a calm see-through shade on the lawn to the left with a grass-mark edge, only a thin contact line on the right, floor shade from the right wall and flap, tinted sprites, shifted floor shadows. Box foot is painted on a CPU canvas at load (about 140 ms against 45 ms for the old bake, software GL, CPU throttle 4; full load 5.4 vs 5.3 s, fps 14 vs 15, medians of 3). To judge on a phone: shade width and strength, load time and fps on Firefox Android. Weak: floor blobs are still radial.
  - sun in the box (`?sun=on|off`, DESIGN §15): the right wall shades floor, back wall, scenery and actors with one test per pixel. Software GL, CPU throttle 4, medians of 3: fps 15 both, draws 49 both, programs 14 to 16, first frame 1.75 to 1.95 s, full load 4.17 to 4.30 s. To judge on a phone (Firefox Android): fps and load with `sun=off` against on, shade strength, reach and edge. Weak: a flap-wide step of the right-hand floor is mostly hidden behind the flap and crates; the front crate shows the flap's vertical edge while the actor behind it shows the wall's slanted one.
  - far garden (`?garden=on|off`, default on; DESIGN §15): painted fence, flowerbeds with daisies, tree trunk at the top of the max zoom-out view; 3 draw calls, about 1.5 MB, loads with the lawn (the first group). To judge on a phone; still to check on Firefox Android (load hitch, fps).
  - the lazy route chunk shows a blank screen for a moment, so Back can't exist before it arrives.

## Waiting on the owner

- **Cloudflare relay setup.** Follow [worker/README.md](worker/README.md):
  - create a TURN key and an analytics-only API token;
  - run `wrangler secret put` for the four secrets, then deploy;
  - add a $1 budget alert;
  - send the Worker URL, so it can go into `VITE_ICE_URL`.
- **Network tests for step 0b** (`#/link`):
  - Chrome on both phones;
  - check the mesh app for client isolation or a guest network;
  - once the relay is live, rerun on the same Wi-Fi, on different networks and on mobile data, and send both reports. The host's report card now has "Get guest's report" (pulled over the data channel), so copy, share or download both from the host phone.
- **Playtests:**
  - two phones, push-to-talk: compare the partner's loudness (try `?send-gain=`) with voice processing off and on, and listen for clicks when connecting and releasing;
  - M0 emphasis scoring and the live edge glow, on Android and iPhone;
  - Sonnet 18 with the reference reading;
  - iPhone: rerun the speaker-routing card, and check whether audio returns to normal loudness after the mic closes;
  - the stage (`#/play`) on a real phone: fps (Debug panel), drag and pinch feel, touch hit sizes, pin sizes, and the loader timings via Copy details (Firefox and Chrome).

## Next

- **Step 0b, finish:** with the relay live, measure clock sync, the beat flash and push-to-talk over a working connection. Then write a short verdict in DESIGN §10.
- **M0 close-out write-up:**
  - comma leniency;
  - emphasis tuning;
  - edge-glow strength;
  - stumble attribution (a mid-word falter gets blamed on the next word);
  - calibration simplification.

## Side thread: did they say the words?

Separate from the milestones, and blocks none of them. Findings, sizes and licences: `notes/word-matching.md`.

- **Done:** offline accuracy test of the smallest speech model (2.6 MB). Promising: about 2% of honest lines rejected, most nonsense caught, no read accent clearly worse.
- **Phone trial, first goes done** (`#/words`, Firefox for Android): checks take 1 s or less, with no stutter in one go with the stage on; 29 of 29 honest goes passed, 11 of them in silly voices or bad accents and 9 in an echoey room, nonsense was caught, one wrong line got through (by spelling). Still to test: a whole scene with the full-size stage, more cheating, more people.
- **Comparing by sound, not spelling:** built and on the test page, pass level 38.5%. All 20 honest goes so far would pass, and both cheats fail, one only just. Needs fresh goes on a phone.
- **Hit, impact and right words (`#/play`):** one signal each, gold outlines on impact words, and the script page as a corrected transcript. To check on a phone: whether emphasis earns impact reliably (weakest for "be," with only "To" before it), whether the outline is seen in time, and how often right words are crossed out.
- **Voice lag (`#/play`):** built, tuned on one reader's recording. The first soft-word run showed quiet gold words followed by very loud small ones: they were measured one card late. To check on a phone: the learned lag, whether -1s are now fair, and the "Pace" line in Debug for "take" (the player says it is not heard; the likely cause is fixed but not confirmed). A reader who carries straight on after a card has hung may still be measured late.
- **Soft words (`#/play`):** built. First feedback on impact: hard to hit on a few words, but trying harder worked, so its level stays for now. To do: set both levels from three goes (normal, every word loud, soft words thumped on purpose) with the "Speech" line in Debug. A few words said were crossed out, perhaps mumbled: watch how often.
- **In the game (`#/play`):** confetti, points on a ticket and a theatre mask for each line. To check on a phone: smoothness in Firefox with the confetti falling and the model working, whether masks come quickly enough and are right, and whether a line's audio is cut in the right place (Debug shows what was heard).
- **Then:**
  1. our own small runtime (about 3 MB in all), which only has to transcribe;
  2. a mark in the scene data for lines that are not in English, which the check skips (needed before any such scene);
- **If real voices fail it:** try the 6.7 MB model, then NVIDIA's 14 MB one (trained on more varied speech, but over the size limit).
- The no-model syllable pattern check catches "la la la" but not wrong lines, and rejects more honest ones: not a judge, but still an idea for the puppets' mouths.
- Could ask the makers of sanoASR to settle the licence of their 0.11 MB runtime.

## Later / ideas

- **Character creator screen:** the parts, colours and codes are built (DESIGN §15); it still needs its own UI, option names and pictures, saved looks and sending codes between phones.
- **Multiplayer talk UI (M4, partly M2):** Speak button only while one of your actors is selected (none in the wide shot); zoomed in, an inset of the speaking actor's head, which also shows who you're muting while you talk; wide shot, the speaker's pin changes instead; heads wobble with each speaker's voice. See DESIGN §8.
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
- **Same show on every phone (M3 to M5, not before):** puppet movement depends a little on frame rate, but the bot (M3), two phones (M4) and replays (M5) need the same inputs to give the same show (DESIGN §9 to §11). Fix the step size when the first of them needs it.
- **Very last job, when nothing else is queued (owner's call):** split `StageRenderer.ts` (loading, set, puppets, frame loop), test the loading order, and drop the switches already decided. Until then, put new work in its own files.
- Remaining items on the DESIGN §17 roadmap: M3 robot understudy, M4 two phones, M5 curtain call, M6 3–4 players.

## Known issues

- A foot pulled up close to the body puts the knee behind the back or hides the leg. Left as is by the owner's choice.
- iPhone output is quiet while the mic is live (the WebKit capture session). Accepted for now; see [docs/research/ios-audio.md](docs/research/ios-audio.md).
- The `#/link` push-to-talk latency crept up to about 1 s with the fake mic in local tests. Not explained yet.
- Firefox for Android hides local addresses (mDNS) unless the mic is live. We work around it by holding the mic open while connecting; see [docs/research/firefox-android-webrtc.md](docs/research/firefox-android-webrtc.md).

- Firefox for Android: right after load it showed 30 fps with CPU-backed canvases against 49 with `gl-canvas=gpu` (one reading each). Check whether it settles, or whether CPU canvases cost something every frame.

## Done (recent)

- Arm elbows (`elbow.ts`, DESIGN §15): the elbow hangs, swings out overhead, changes side only for a hand across the body, and swivels over instead of jumping; picking a hand up no longer twitches it. To check on a phone: raise the front hand from hanging to overhead, across the face and to the heart; reach forward; pick up each relaxed hand and the guard's spear hand; whether the swivel (0.18 s, arm pieces shortening) reads as paper.
- Hands close to the shoulder (owner report): the elbow goes out to the side instead of folding across the chest, and the pink rings sit on the wrists from the zoomed camera too (DESIGN §15).
- **Paper look** (DESIGN §15), all three steps, owner approved from mock-ups:
  - no outer outlines, a skin-toned face line, soft joint shadows, blended cut edges. To check on a phone (Firefox Android first): fps, load, a costume change, and that the set still reads without lines;
  - spotlight on zoom (`spotlight.ts`). Software GL, CPU throttle 4: zoomed fps about 7% lower (8.5 to 7.8). Owner checked it on a phone in Firefox: smooth, and the look is right. A light blur behind was tried and left out (zoomed fps 8.0 to 6.6); not needed;
  - spotlight beam and dust (`beam.ts`, `?beam=on|off`, default on; DESIGN §15), with the floor shadows sliding under the feet as the light rises; the beam rises and sinks with the actor, keeping its width around them, and the dust stays where it is while the beam travels. Software GL, zoomed: 35.7 ms a frame without, 38.3 ms with (7 to 9% more over three runs). To check on a phone, Firefox first: smoothness with `?beam=off` against on; drop the beam before the dust if it is slow;
  - stance (option C): standing feet rest 0.18 back, away from the way the actor faces;
  - whole-body turn (`turn.ts`): the puppet turns over like paper, card edge and all. Software GL, CPU throttle 4, medians of 4: idle fps 6.1 both, all actors turning 6.4 to 6.2, draws 50 both. To check on a phone: the turn's speed, whether the card edge registers, turning while walking. Weak: a turn while a second finger holds a hand can leave the guard's spear in the rear hand.
- A hat is one cut-out: the jester's three points no longer hang as separate swinging pieces (slots `hatBack`/`hatTip` and `dangle` removed).
- Box cut down from 2.7 to 2.2 actor heights (walls and front flaps), so the garden shows above it in the wide shot; the torn "FRAGI(LE)" sticker now breaks off at its torn edge.

- Push-to-talk voice now goes through our own send chain (`net/sendChain.ts`, `AudioLink.buildPath`): raw mic, high-pass, compressor, makeup gain, limiter, gate with a 15 ms fade-in and 20 ms fade-out, so the partner hears a normal level and no click at connect or release; scoring still reads the raw mic. Link report has `sendChain`; `?send-gain=<dB>` tunes the makeup. Measured in Chromium with a fake mic only, untested between real phones.

- Step 0b hotspot test (two Android phones, Firefox): connected directly first try (data 241 ms, audio 459 ms) and survived a 17 s app switch, so the home mesh router is what blocks phone-to-phone traffic. Follow-ups fixed from that report: an audio path to a hidden LAN peer (host to prflx) was labelled "across the internet", now "same network"; the mic held open while connecting asked for default processing, which Firefox forced onto the push-to-talk mic (echo cancellation, noise suppression, auto gain on), so every link-page mic now uses the same constraints; the report no longer includes the mic's device and group IDs. Still to watch: ~110-120 ms round trip on the hotspot, and the data link reading "disconnected" after the app switch while messages still flowed.
- Host can pull the guest's link report over the data channel (`report-request` / `report-part` messages, 12 KB parts, 256 KB cap, 8 s timeout) and copy, share or download one JSON with both phones labelled (`net/reportShare.ts`). Untested over a real connection (broker blocked in the sandbox).
- QR code of the invite link on the `#/link` Invite card (`uqr`, error correction M, inline SVG built from the module matrix in `net/qr.ts`), so the second phone can scan instead of being sent the link.
- Player pins (`pins.ts`, styles `?pins=a|b|c|d`, Debug cycle button) replace the pink selection ring: HTML markers above each head, projected every frame without React state, shown once the actors have landed. Default style d (number badge, picked by the owner); off screen only your own pins stay, clamped to the edge with an arrow.

- Torso handling: a crouch (drag down) is kept on release instead of snapping to standing; a lifted actor falls under gravity when released (`falling` in `PuppetState`, `FALL_GRAVITY` 22, landing dip) instead of hovering, and can be caught mid-fall; releasing the up/down keys counts as a release.
- Legs: knees always bend forward (toward the toes, which now follow the facing; `solveKnee`) and dangling legs keep a slight forward bend. Legs are always drawn behind the torso.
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
