# Two Beat: Design Doc

*Living document. It replaces the original planning notes (see `notes/original-notes.md`).*

## 1. Pitch
Two Beat is a silly party rhythm game for theatre. Two (to four) friends perform short scenes from public-domain plays on their phones, in the same room or apart. Each player does three things at once:
- slides their paper puppet on stage,
- strikes poses,
- holds a button to speak their lines as the words flash up one at a time.

The mood is a manic, doomed attempt to get the play right. Failure is funny and never stops the show.

It's a niche, weird indie game, not a mass-market one. A secondary audience is theatre students learning lines. The core has to be genuine enough to help with that.

## 2. Core loop
1. **The camera snaps to you.** Your cue light flickers a beat before the cut.
2. **Pose window.** There's a short gap after your partner's line. Strike a pose for bonus points.
3. **Enter / pose / speak.** Slide your puppet to its mark (right thumb). Swipe poses (right thumb). **Hold the Speak bar** (either thumb) and say the line as the words slide past.
4. **Release.** The camera whips to the next actor. Watch and listen.
5. **Misses become gags.** The scene keeps going.
6. **Curtain call.** The review (the machine score), the applause (player awards), and an optional replay.

## 3. Players and modes
- **Where it is played:** mostly somewhere private, where people feel comfortable reading lines aloud to their phone (owner). "Party" describes the mood, not a loud room: do not design around noisy places unless play shows it matters.
- **1–4 players**; 2 is the sweet spot. Scenes declare a supported range (`@players 1-4`).
- **Together:** players are in the same room. No voice is relayed between phones.
- **Apart:** players are remote. Push-to-talk voice between phones.
- **Solo modes:**
  - **Monologue:** one character.
  - **One-person show:** you play every part, with quick changes between characters.
  - **With the robot understudy:** you play your part and the robot plays the rest.
- **Robot understudy:** any unfilled role is played by a harsh, deliberately terrible robot voice and a cardboard-box puppet. It hits every mark with mechanical precision; the humans flail. (See §9.)
- **Missed cue:** the scene pushes on. The prompter hisses the line and your puppet mouths along limply. Nobody steals lines.

## 4. Controls and tasks
- **Phone in portrait, two thumbs**, held two-handed with the thumbs at the bottom, like typing. Bottom-left: the speak button. The puppet is dragged directly on stage. The word prompt sits in the middle and the stage fills the top.
- **Safe areas:** the layout must cope with notches, browser bars showing and hiding, and the Android gesture bar, so keep the thumb zones clear of them. No orientation lock is needed.
- The task types map to rhythm-game note types:

| Task | Note type | Input | Scored on |
|---|---|---|---|
| Enter / Exit | slide | drag the puppet to a mark, into the wings, or vertically (see below) | reaching the target within the window |
| Pose | flick | swipe a direction (kneel, point, clutch heart, swoon, stab…) | correct direction, timing |
| Speak | hold | hold to take the stage, release at the end of the line | press and release timing, plus mic syllables |

- **Vertical entrances:** the portrait stage is a tall proscenium, so the wings are short. Entrances and exits can also come from above (lowered from the flies; drag down from the top) or below (rising through a trapdoor; drag up from the bottom).
- **Chords:** holding speak while posing is the harder pattern. Easy charts keep tasks apart; harder ones overlap them.
- **Handover beat:** every handover between actors has a gap: camera snap, then a pose window, then the line. It absorbs network delay, so players never talk over each other. The gap length is set per handover in the scene data, and fast exchanges can shrink it.
- **Camera:** it follows the active actor for everyone. Who has focus comes from the chart and the shared clock, not the network. Whip pans with a slight zoom overshoot, like a stagehand yanking the spotlight. A brief warning before each cut keeps it fair. Following the focused actor suits the narrow portrait frame, which usually holds one puppet.
- **Hold-button details for mobile web:**
  - Pointer events with `setPointerCapture`; treat `pointercancel` as a release.
  - CSS: `user-select: none`, `-webkit-touch-callout: none`, `touch-action: none`.
  - Spacebar for desktop.
- **Playful interference while waiting (parked):** cosmetic, rate-limited tomato and rose throws, with no effect on scoring.

## 5. Line prompting
- **In the game (M2, `#/play`):** torn paper cards over the actor's head, in the space under the top chips, clear of the face, feet and pool. The word to say is large in the middle; the word just said waits small at the left and the next one small at the right. When the word changes they all move one place left in 0.2 s, so the reader's eye takes words in from the right. Between lines the middle is empty. The order is the script's (line, word), whoever speaks. A long word shrinks to fit; the small cards sit low enough to tuck under the big one's edge without their words being covered. Stressed syllables are bigger, a word waiting to be said is faded, and an impact word's card has a thin gold outline so it is seen coming. Words are not coloured by their grade. **Seeing the next word makes the game easier**; hiding it is a possible harder setting later. Before the first press a faint hint says to hold Speak and say the first word. Words are DOM written from the render loop only when they change (a small pool of cards, `play/wordView.ts`, `wordTrio.ts`), moving and fading only; with reduced motion they change places without sliding.
- **One signal, one meaning (owner's rule).** Hit (said on time): confetti and "+3" or "+2". Impact (an impact word given real emphasis): sun rays and "Impact +2". Right words: the mask as each line ends. A word off the beat gets nothing.
- **Impact words** are chosen by hand, two or three a line, with a `*` in the scene data (`to *BE or *NOT`). The metre's stresses are not used: they would reward "is" and "of". Never a line's first word, which has nothing to be compared with.
- **Soft words (`play/thump.ts`):** one or two chosen small words a line, marked `_` in the scene data (`*NOT _to BE`) and shown in small, light lettering on a thin slip. Said at least 2 dB louder and 1 semitone higher than the impact word before it, the card shakes and costs 1 point, never below zero; the script page rings it in red. They are the only words ever punished. Nothing is judged unless both words were on time and measured: off the beat, a word's time holds some of its neighbour's voice. In two real readings the level would have wrongly caught 0 of 25 and 1 of 16. Saying every word loud is not caught by this, but it earns little impact.
- **Missed impact:** the gold outline fades once the card is on the left; an earned one keeps it.
- **The voice comes after the card (`play/voiceLag.ts`):** a reader says each word some time after its card appears: median 0.46 s in one real run, while short words are up for only 0.33 s. Only 24% of its words were said in their own card's time, so impact and soft words were mostly judged on a neighbour. Now every word after a line's first is measured that much later (about 90% right on the same run). The lag starts at 0.45 s and is learned from the times at which the word check hears each word, for the page visit only. Timing, hits and M0 are unchanged. A gold or soft card stays on the left until it has been judged and its result seen (0.8 s at most); the middle and right cards never wait.
- **Short closures:** a word with no onset of its own passes if the voice was on within 0.15 s before its card is due to go, so the silent start of a "t" ("to take") does not hang it. A real pause still does.
- **Sun rays for an impact word (owner's sketch, `play/rays.ts`):** thin rays of uneven length and spacing, tips fading out, over a soft yellow halo, behind that word's card wherever it is: they burst out, shimmer as two sets turning against each other, hold to 0.45 s and are gone by 0.85 s. Other words get none. A longer word gets a slightly wider burst. They go behind all the cards. **The gradients here are an owner-approved exception to the flat-art rule** (light, not paper). Cheap on purpose (Firefox on Android): the ray sets are SVG backgrounds made once, and only transform and opacity move; nothing in the WebGL scene, no filters. Reduced motion shows a still, softer glow that fades.
- **Confetti, points and masks (owner's choice of three mock-ups; `play/rewards.ts`, `play/confetti.ts`):** flat paper scraps fall down the left from each word hit (11 for perfect, 6 for good, none for a miss) with a "+3" or "+2", and the total goes up on a paper theatre ticket above the Speak bar. As each line ends a theatre mask pops up on the left: smiling, with a bigger burst and "+10", if the words were said; sad, with nothing taken away, if not; none if the line could not be checked. It holds about a second and falls. One small 2D canvas for the scraps, and transform and opacity for the rest. Reduced motion: no confetti, and still masks and numbers that fade.
- **TikTok-style subtitles:** one big word at a time, popping up on its beat. Each word stays up for its syllables: "O" flashes, "Wherefore" lingers.
- **Pacing** (M0 playtest: a clock-driven line "rushes on" and is hard to launch into):
  - **Patient (default):** the first word waits for your voice, then each word hangs until you say it (up to ~2 beats, then the prompter gives it as a miss). Timing is scored against when the word appeared and the rhythm from your last word: early, on time, late.
  - **Manic:** a count-in, then the line runs on the clock and never waits.
  - What counts as "said it": any syllable onset, or still talking with an onset in the last beat (connected speech). A steady "ummm" doesn't keep the words moving; a short "uh" still counts, like "la la la".
- **Continuous speeches:** a speech runs line after line with a breath between, and an End button stops it and shows the scores so far.
- **Stress shown by size:** stressed syllables appear bigger or bolder, which quietly teaches the iambic DUM.
- **Difficulty dials** (independent of each other):
  - **Prompt size:** one word (hard) → phrase chunks, split at punctuation and mid-line pauses → full line with a karaoke highlight (easy).
  - **Text fade:** full text → first letter of each word → cue only.
  - **Task overlap:** separate → chords.
  - **Optional:** a tiny ghost of the next word for a sliver of lookahead.
- **Two audiences:** party players will default to one word. Line-learners will use phrase or full-line mode, since one-word mode is bad for memorising. Both must be easy to reach.

## 6. Scoring
- **Generous by default, like a dance game.** Invested players can push for precision.
- **Speak score:**
  - Press and release timing.
  - Plus mic syllable timing while held: the right rough number of syllables inside each word's window.
  - Timing targets **vowel onsets** (the p-centre, the moment a syllable feels like it lands), not where the sound starts.
- **Mic-optional mode:** hold timing alone is scored, for trains and quiet nights. The mic is a bonus layer.
- **Detection:**
  - Band-pass the mic to roughly 300–3000 Hz, then take the loudness curve.
  - Peak-picking with a noise gate, a minimum prominence and a minimum gap between syllables.
  - Runs in an AudioWorklet.
- **Calibration at the start:**
  - Room noise floor.
  - A clap-on-the-beat latency test that covers the phone's own screen-to-mic loop. Cue it visually only: an audible click is heard by the mic and corrupts the result.
  - A speaker-to-mic loopback test for output latency, used to schedule game audio early.
  - **Calibrate per device *and* per browser; never trust the browser's reported latency.** The same Android phone measured a 175 ms round trip in Chrome and 73 ms in Firefox, while Chrome reported 31 ms. On that phone the mic side was fast and most of the delay was speaker output.
- **Projection meter:** driven by loudness.
- **"La la la" cheating is accepted;** social pressure handles it. A rough check of the words decides each line's mask (`play/lineCheck.ts`, `notes/word-matching.md`): the speech model runs on the phone, loads by itself after the stage, and keeps no audio. It never holds the game up: if it is not ready, fails or takes over 3 s, the line is just not checked. `?words=off` turns it off.
- **Emphasis (M0, on top of timing):** rewards iambic delivery and helps line-learners. A phone mic captures all three stress cues (real voice, stressed vs unstressed: about +8–9 semitones, +11–18 dB, +55–90% voiced length read with feeling; about 0 read flat).
  - **Pitch** is tracked on the raw mic, since the 300–3000 Hz band-pass removes the fundamental: low-pass and decimate to ~10 kHz, then YIN (70–400 Hz), every 10 ms, merged into the level frames as `f0`. Old take logs have no `f0`: emphasis is simply left out and their scores do not change.
  - **Per syllable said:** peak dB, median f0 (frames within 15 dB of the peak, octave-guarded), voiced length. A multi-syllable word is split at its onsets when their count matches its syllables, otherwise in proportion to the chart.
  - **Per line:** each cue's contrast is the mean over stressed syllables minus the mean over unstressed. Full score at +3 semitones, +6 dB, +40% length (0 at or below none), combined 0.45 / 0.35 / 0.2, a missing cue renormalising the rest. Needs 2 stressed and 2 unstressed syllables said.
  - **Take score:** 0.8 timing + 0.2 emphasis (setting: off / light 0.1 / normal 0.2); left out, with timing alone, when there is no pitch data or too few syllables. A stressed word whose stressed syllable beats the line's unstressed mean by half the full-score amount on pitch or loudness gets a star ("leaned on"); unstressed words are never punished.
- **Live feedback (M0):** after each word, a quiet tint down both side edges of the stage in its timing grade (green / amber / red), fading in ~0.7 s, a little stronger for a stressed word leaned on; a brief static tint under reduced motion. Graded by the same scoring on the data so far, once the word's window and padding have passed; setting "Live feedback" (default on).
- **End-of-scene review (built for solo; `play/review.ts`, `play/Review*.tsx`):** two steps. First the camera pulls back to the wide shot: a banner with the scene title, the points and a one-line verdict, and a jumble of paper notes on the grass (solo: right words, hits and impact, each "30/34"; a measure not taken has no note). Later there is one note per player, up to four, taped in the pin colour. **Script** opens the **marked script of the whole scene**: every line and stage direction in order, the player's turns barred and bold. The three figures stay at the top, each written with its own mark, so they are the key as well. A hit is underlined and an impact highlighted in yellow. Wrong words read like a **corrected transcript**: what was heard is struck out on the line with the script's word in red above it, or a red ^ where nothing was heard; words that sound alike are left alone. A strip maps the scene, lines with a correction in red, and **Next slip** goes to the next one. It belongs to the scene, not to an actor: scenes are long, speakers take turns and one player may play several parts, so the data is kept by player and by part. `#/play?review=sample` shows a long made-up one. There are **no tips or comments** on how to improve (tried, removed by the owner): only the numbers, the marks and the verdict. While the owner compares scoring, the banner also shows a **trial score** (timing 65%, big syllables 35%, against 80% and 20% for the real one; `TRIAL_BEATS_SHARE`).
- **The review vs. the applause:** the machine score is kept separate from the players' vote.
- **Points (`play/points.ts`):** perfect 3, good 2, miss 0, an impact word given emphasis 2 more, a line said 10. Only a thumped soft word takes one away. The review shows the same total, "312 of 400", out of what could be won: lines that could not be checked do not count towards it. The older score out of 100 and the trial score stay beside it in small print while the owner compares them.
- **Grades:** Perfect / Good / Miss per word, a summary per line, and an overall review at the end.

## 7. Failure gags
| Failure | Gag |
|---|---|
| Missed entrance | A stagehand's hand shoves your puppet on |
| Wrong or missing pose | The puppet strikes it anyway, late, and wobbles |
| Missed line | The prompter hisses the line; your puppet mouths along limply |
| Early release | The line cuts off; the audience coughs |
| General disaster | Puppets topple; the audience throws fruit |

## 8. Audio and voice
- **Solo play is open mic by default:** no Speak button; the mic counts whenever a line is running. Holding is a setting (M0 playtest: the button is a chore in solo).
- **Push-to-talk in multiplayer, and you can't hear others while you talk.** The speak button *is* push-to-talk, in scenes and in the lobby.
  - While you hold: your mic is sent and scored, and all incoming audio (partners and robot) is muted locally.
  - While you're not holding: your mic isn't sent, and you hear others.
  - Multiple people can talk at once, but they don't hear each other.
  - **Voice comes from an actor.** The Speak button only shows while you have one of your actors selected, so every voice belongs to someone on stage. There's no Speak button in the wide shot.
  - **Who's talking, zoomed in:** when someone else speaks, a small inset shows their actor's head (wobbling with their voice). It also tells you, while you're holding Speak yourself, whose voice you are muting.
  - **Who's talking, wide shot:** no inset; the speaker's pin changes instead (e.g. a speech-bubble or pulsing badge), since their actor is already in view.
  - **Talking wobble** applies throughout: a speaker's puppet head wobbles and its mouth moves with their voice, yours from your mic and a partner's from their incoming audio (see §15).
- **Echo is solved by design**, so echo cancellation, noise suppression and auto gain can stay **off**. You get raw mic audio for scoring, with no switching settings mid-session.
- **Sent voice is the raw mic through our own chain; scoring reads the raw mic.** Browser voice processing stays off by default (syllable scoring needs unprocessed audio). Two-phone Android Firefox test: processing off, the partner heard a very quiet voice (no auto gain); processing on, loud and clear but with a click as push-to-talk connected (audio entering at full level instantly). So only the *sent* copy is processed: raw mic, high-pass 90 Hz, compressor (-30 dB, knee 10, 5:1, 5 ms / 150 ms), makeup gain (default +2 dB on top of the compressor's automatic makeup of about +14 dB), a fast limiter at -3 dB, then a gate gain into a `MediaStreamDestination` whose track sits in the RTP sender. The gate is shut when the track is switched in and ramps 0 to 1 over 15 ms; on release it ramps to 0 over 20 ms before the track is detached, so neither end clicks. Measured in Chromium with a fake mic: a -29 dBFS-speaking voice is sent at about -16 and a -21 dBFS one at about -13, peaks under -3 dBFS (target: -18 to -14 dBFS RMS). The chain is built once per mic stream (no new context per press). The "Voice processing" checkbox stays as an alternative: browser processing on, our compressor and makeup bypassed, fade kept. Constants are in `net/sendChain.ts`, are written to the link report (`sendChain`), and `?send-gain=<dB>` (0 to 30) overrides the makeup for field tuning. The receiving side is unchanged (an `<audio>` element, muted while you talk).
- **Together mode:** voice is never relayed; you hear each other in the room. Each mic only scores inside its owner's windows, behind the noise gate.
- **The mic is open only while it is used.** Each test or run opens it from its own tap and closes it when it ends (tracks stopped, context suspended), so it is off while results show and in the background. The `AudioContext` and the loaded worklets are kept, so reopening only re-acquires the stream and rebuilds the source side of the graph. **The game (`#/play`) is the exception:** its first Speak tap opens the mic, the room is measured for 1 s ("Shh…"), and it then stays open while the player is on that page, so that each later press is instant. Leaving the page closes it. Nothing is recorded there. Without a stored M0 clap calibration the game assumes a mic offset of 0 ms (as M0 does when the clap test is skipped; the one phone measured was about -15 ms). When the page is hidden (`visibilitychange` or `pagehide`) the engine also releases the mic at once: any run in flight is abandoned and not scored, and on return the user sees "Mic paused while you were away. Tap to continue" instead of the mic silently reopening (browsers need a tap for `getUserMedia` and context resume anyway, and may ask for permission again). On iOS the context resume must still happen inside the tap.
- **Game sound effects** (hiss, splats) are kept short and out of the player's own scoring windows, or ducked during holds.
- **Game audio is scheduled early by the measured output latency** (robot voice, effects, music, replay audio), so it lines up with the visuals. Speaker output can lag by ~150 ms.
- **No vibration.** The game assumes no haptics: Firefox for Android has no Vibration API, iOS never had one, and Android Chrome accepted requests that the phone then ignored. All cues are visual.
- **Musical scenes (later):** a backing track leaks into the mic. Require headphones for these scenes; maybe subtract the known track later.
- **Known risks to test early on real iPhones:**
  - iOS may ignore the requested mic settings.
  - iOS may route playback to the earpiece while the mic is open. **Confirmed** on an iPhone with Safari 27.2: with the mic open and echo cancellation off, all sound plays very quietly (it sounded like the earpiece), whatever `navigator.audioSession` type is set (`playback`/`ambient` are refused during capture). Open WebKit bugs (333225, 326286) describe the same: WebKit's capture mode lowers output by about 20 dB, possibly still on the loudspeaker; echo cancellation on is reported loud (and, on 27.2, no longer crackly) but processes the mic. Whether playback returns to normal after the mic is stopped is unproven on iOS 27; test it on the device. For now we accept quieter iPhone audio while the mic is open, and keep the mic closed whenever it isn't needed. Details, sources and other iOS pitfalls (silent switch, Bluetooth call mode, interruptions, sample-rate changes, permission persistence): [docs/research/ios-audio.md](docs/research/ios-audio.md).
  - The audio context must be resumed from a tap.
  - Recovering after switching apps.
  - Keeping the screen awake with the Wake Lock API.
  - Bluetooth headsets drop to a low-quality call mode, so recommend wired earbuds or the phone's own mic.

## 9. Robot understudy
- **Voice:**
  - Built-in scenes use text-to-speech clips pre-rendered at build time.
  - User scenes need runtime generation. That's an open question: weigh the browser's built-in speech API against an open-source synth compiled for the browser, and check its licence (espeak-ng is GPL).
  - Robotised by our own Web Audio chain: ring modulation at about 30–50 Hz, bitcrushing, a tinny band-pass. Don't imitate any specific famous robot voice.
- **Timing:** words are stretched or sliced exactly onto the chart.
- **Deterministic and local:** each phone plays the robot from the chart and the shared clock. Nothing is sent over the network, and replays come free.
- **Puppet:** a cardboard box with dryer-hose arms, jerky snapping motion and exact landings.
- **Optional scripted glitches:** a stuck word, reading stage directions aloud ("EXIT. PURSUED. BY. A. BEAR."), mispronunciations.
- **Doubles as the dev bot player** for testing multiplayer logic without a network.

## 10. Networking
- **No game server.** Phones connect directly with WebRTC through PeerJS.
- **Data:** a star shape. Everyone connects to the host phone, and the host is the authority for game state, chat and the chart.
- **Push-to-talk audio:** everyone connects to everyone (up to 6 connections for 4 players). Only people currently talking send audio.
- **Signalling:** the public PeerJS broker for the prototype; a tiny Cloudflare Worker later if needed.
- **Network traversal:** connect first with the widest ICE list (STUN plus TURN relay, policy `all`), so ICE still picks a direct pair when one works and falls back to the relay otherwise. PeerJS's free TURN servers turned out to be unreachable (discontinued), so a relay of our own is needed: see [the Cloudflare TURN proposal](docs/proposals/cloudflare-turn.md). Step 0b showed why: two Android Firefox phones on the same home Wi-Fi could not connect with STUN only, because Firefox hides host addresses behind mDNS `.local` names (which the other phone could not resolve) unless a capture is live, and the router had no NAT hairpin for the public-address pair.
- **Mic during connection setup:** game setup asks for mic permission, and the mic is held open briefly while a connection is negotiated (so browsers expose real host addresses), then released. This is the one exception to "mic only while used" (§8), and the page shows when it is open.
- **Connection probes (test page):** once the main connection is up, the host coordinates extra probe connections over it (STUN with and without the mic open, relay only, relay over TCP) to learn which paths a network supports, without timing guesswork between phones.
- **Invites:** a link with the room in the URL hash, sent by text message.
- **Clock sync:** an NTP-style ping exchange with the host, keeping the lowest-round-trip sample. Scene start is scheduled about 2 s into the future.
- **Delayed partner audio:** incoming voice lags about 150–300 ms. The handover beat absorbs it. The game clock stays the authority, and any clipped tail of audio is accepted.
- **Hosting:** a static frontend on GitHub Pages (HTTPS, so the mic works). Set `base: '/two-beat/'` in the Vite config (see §16).

## 11. Replays
- **Game state must be a pure function of chart + input log + clock.** That makes a replay a re-simulation, not a video.
- **Audio:**
  - Each phone records its own raw mic during its own turns, timestamped on the shared clock.
  - After the curtain, the clips are swapped over the data channel (Opus, under 1 MB per player per scene).
- **Audience view:** a fixed wide camera without the focus snaps.
- **Privacy:** audio lives in memory and is **deleted unless everyone agrees** to keep it.
- **Export:** a video clip made by recording the stage canvas plus mixed audio with `MediaRecorder`. No server, and shareable. Because the game is played in portrait, exports are already in Reels/TikTok shape.
- **A backend is needed only for sharing replays with outsiders** (links, storage, spectators). Later.

## 12. Social layer
- **Scene and casting screen** (from M2b): a scene card (title, source play, a short summary, player count) and headshots of the actors; each player picks an actor, or a group of parts when a scene doubles roles. Unclaimed parts go to the robot. In multiplayer it doubles as the lobby, showing who has picked what.
- **Text chat** in the lobby, before and after scenes. It runs over the data channel and is themed as notes passed behind the curtain. Push-to-talk voice also works in the lobby.
- **End-of-show awards:** several categories rather than a single "best actor". For example: most dramatic death, best recovery, most convincing la-la, most wooden performance (the robot can win).
- **Later:**
  - Spectator mode with live roses and tomatoes and an audience vote (needs a backend).
  - Lobby customisation of puppets.
  - A public scene gallery (needs a backend and moderation).

## 13. Content
### Sources and copyright
- Public-domain texts only. Rule of thumb: the author died more than 70 years ago, and any translation is old too, since public-domain status varies by country.
- Modern translations, modern editions and recordings carry their own copyright.
- User-made scenes shared by link are the user's responsibility.

### Metre: rhythm mode per passage
| Mode | Timing from | Examples |
|---|---|---|
| Free (prose) | reference reading or punctuation | Wilde; Shakespeare's prose scenes |
| Metrical | stress template (e.g. `x/x/x/x/x/`) plus reference reading | blank verse; trochaic witches and fairies; nonsense verse |
| Musical (later) | backing track tempo and time signature | Gilbert & Sullivan patter songs (own backing tracks; a kazoo-and-piano pit band) |

**Other candidate sources:**
- Marlowe (*Doctor Faustus*)
- Webster (*The Duchess of Malfi*: excessive deaths)
- Wilde (*Earnest*: rapid prose exchanges)
- Sheridan (*The Rivals*)
- Rostand's *Cyrano*, Hooker translation (the duel ballade; check its copyright per country)
- Lear and Carroll (warm-ups)
- Victorian melodrama

### Starter scenes
| Scene | Teaches | Players |
|---|---|---|
| *The Winter's Tale* 3.3: Antigonus and "Exit, pursued by a bear" | slide, speak (tutorial) | 1 |
| *Hamlet*: "To be or not to be", first ~12 lines | speak, poses, scansion (11-syllable line with an extra unstressed ending); Yorick's skull as a deliberate wrong-scene joke | 1 |
| *A Midsummer Night's Dream* 5.1: Pyramus and Thisbe's deaths | everything: entrances, stab poses on the beat, Moonshine's exit, role switch | 1–2 (later 3) |

**Latin and French scenes (ideas; check the text against a proper edition):** *Henry V* 3.4, Katherine's English lesson, mostly in French; *The Taming of the Shrew* 3.1, courting by pretending to translate Latin; *The Merry Wives of Windsor* 4.1, the Latin lesson. Short and silly, good for two or a few players. If the word check is ever used, such lines are marked and skipped (`notes/word-matching.md`).

### Reference readings
- **LibriVox** (recordings released into the public domain) as the primary free source.
- **Forced alignment** turns text + audio into timings automatically:
  - Montreal Forced Aligner gives timings for individual speech sounds, including vowel onsets.
  - WhisperX gives word-level timings.
- **Text-to-speech with timestamps** as a fallback; also the robot's voice.
- **Choice made (M0):** Sonnet 18 read by Elizabeth Klett for LibriVox (public domain), cut to one ~52 s clip under `public/reference/sonnet-18/`, forced-aligned with the Montreal Forced Aligner (`english_us_arpa`, CC BY 4.0 models) into word, syllable and phone timings, with lexical and metrical stress. M0 can time Sonnet 18 from it ("Timing: reference reading") and has a Listen button. Reference audio in the repo is limited to that clip; see [CREDITS.md](CREDITS.md), [scripts/reference/README.md](scripts/reference/README.md) and the survey of free readings, aligners and TTS in [docs/research/reference-audio.md](docs/research/reference-audio.md).
- **Later:** drama students or hobbyist voice actors under a simple written release with a flat fee. Never commercial recordings.

## 14. Scene format and pipeline
### Source format (plain text, readable and easy to diff)
```
@title   Pyramus and Thisbe
@set     moonlit-garden
@players 1-3
@cast 1: A=PYRAMUS,THISBE,MOONSHINE
@cast 2: A=PYRAMUS,MOONSHINE  B=THISBE
@cast 3: A=PYRAMUS  B=THISBE  C=MOONSHINE

[Enter PYRAMUS]
PYRAMUS: Sweet Moon, I thank thee for thy sunny beams;
...
[Stabs himself]
PYRAMUS: Thus die I, thus, thus, thus.
```
- Any cast slot may be marked `robot`.
- "All" lines are spoken by everyone at once.

### Compiler
- **One pure TypeScript module.** A Node build script uses it for the built-in scenes, and the editor runs the same module in the browser later.
- **Output:** a versioned chart JSON containing:
  - words with syllables, stress and timings,
  - phrase chunks,
  - task events per slot,
  - handover gaps,
  - camera focus,
  - set and puppet IDs.

### Automatic processing steps
1. **Parse** speakers, lines and stage directions. A lenient importer for Gutenberg text.
2. **Syllables and stress:**
   - CMU dictionary, loaded only in the editor or build step, never in the game.
   - Plus an archaic override list: thou, 'tis, o'er, th', -est, -eth, -èd.
   - Plus a rule-based fallback for unknown words.
3. **Scansion:** fit each verse line to its stress template by choosing among pronunciation variants and elisions. **Flag lines that don't fit** rather than guessing.
4. **Verse or prose detection**, which the author can override.
5. **Phrase chunks** from punctuation and mid-line pauses.
6. **Timing:**
   - Ideally from a reference reading via forced alignment, or tap-to-time.
   - Otherwise a beat grid with rests for punctuation (about half a beat per comma, a full beat per full stop).
7. **Tasks from stage directions:** Enter / Exit / Exeunt become slides; "dies", "kneels", "stabs" and similar become poses via a keyword table. Anything unrecognised becomes a note for the author.
8. **Casting suggestions per player count:**
   - Hard rule: no player gets two characters who are on stage together.
   - Soft goals: balance syllables, give quick changes enough time, give everyone at least one good moment.
   - Up to ~10 characters and 4 players is small enough to try every combination. The author then adjusts by hand.
   - The lobby shows each slot's share of lines.
   - Doubling triggers a quick-change gag.

### Editor (in phases)
1. Text format + compiler as a build script; hand-tuned starter scenes.
2. A dev-only timing-capture page: alignment import, or tap or read-aloud onsets.
3. Script view (syllable dots, click to fix stress, flagged lines) plus **playtest from any line**.
4. Timeline view (lanes per slot, drag timings), Gutenberg import, and validation warnings (overlaps, short changes, unscanned lines, a character speaking while off stage).
5. Sharing user scenes as a compressed link in the URL hash or as a file. The host sends the chart to the other phones when a scene starts.

## 15. Look and art
- Paper puppet actors on a makeshift cardboard stage.
- **Puppets:**
  - All catalogue figures share **one jointed skeleton** (head, torso, arms, maybe legs), each part a paper cut-out on a pivot.
  - **Jointed like a shadow puppet, but no rods:** separate cut-out parts (head, torso, upper and lower arms, hands, thighs, shins, feet), joined invisibly at pivots (no visible pins). Arms and legs dangle and swing from the torso.
  - **Facing follows movement:** a puppet faces the way it was last moved (left or right) and keeps that facing when it stops; tiny jitters do not flip it.
  - **Turning is a sheet of paper turned over** (`turn.ts`, `turnDraw.ts`; owner's call: the whole body flips, not only the head). The puppet narrows about the torso's middle to a thin edge and opens facing the other way, in about 0.3 s with a slight overshoot in width, never back through edge-on. **Everything mirrors together:** head, hair, hat, beard, torso, arms, held prop, skirt, legs, feet and joint shadows, so two-colour motley stays lined up (each limb keeps its own colour and changes sides). It is drawing only: nothing leaves the puppet's plane.
    - The turn is a spring from -1 to 1 in the simulation, and its size is the drawn width (never under 0.05). The pose is mirrored as it passes zero, so no frame is drawn with a negative width, the draw order stays the one list, and turning back half way needs nothing special.
    - Near edge-on (width under 0.22) a pale sliver of card, feet to hat, shows the edge: one extra quad in the puppet's mesh and a small atlas cell, lit like the rest.
    - **Held limbs stay put.** A held foot (dragged or pinned) and a hand under a finger do not move: the limb reaches from the turning shoulder or hip to the same point, its bend foreshortening, and is never drawn narrower than 0.45. The pair such a limb belongs to does not change sides. A hand pinned to the body (let go) turns with it.
    - Hit testing uses the unsquashed pose, so it matches the picture as soon as the turn ends.
  - **Handling:** drag the puppet itself, not a separate touch pad. Drag the torso to place it, then drag a hand or foot to a hold to pose it. Hand holds are pinned relative to the body, so the pose travels with the actor; foot holds are pinned to the floor, so feet stay planted until the body moves too far. Feet rest on the floor, so standing legs bend slightly at the knee. Standing feet rest **0.18 back** from under the body, away from the way the actor faces (the same for everyone): shoes point forward and knees bend forward, so ankles centred under the body read as leaning backwards. The body itself does not tilt. A resting foot takes a small step to its spot when it is 0.3 off, or only 0.1 in front of it. Drag the torso down and the actor crouches (knees bend forward, feet planted) and stays crouched when released; drag it up past standing and the feet leave the floor and the legs dangle, and on release the actor falls back to the stage under light gravity and lands with a small knee-bend absorb.
  - **The elbow of a held arm** (`elbow.ts`, one rule for everyone; owner approved) normally hangs: below the arm when the hand is out, outward when it is up. It takes the other side (below and out) only when the hand is across the body. The hand's direction from the shoulder is measured in the torso's frame, mirrored to the arm's own side (0 down, 90 out, 180 up, 270 across): "across" runs from a high switch (225 degrees, or 195 for a hand tucked in by the chin) round to a low one (-15 for the front arm and 12 for the rear when nearly straight, so an arm hanging relaxed keeps the bend it has). The more the arm folds, the further out the low switch moves (up to about 25), so a hand held close to the ribs has its elbow out to the side and never folded across the chest. A switch needs the hand 8 degrees past it. The pink hold rings are drawn in front of the puppet on the line to the camera, so they cover the wrist from any angle.
    - **Picking a hand up moves nothing:** it is taken by its wrist, and the elbow starts on the side it is on.
    - **A change of side is a swivel, not a jump** (0.18 s, eased, part of the simulation): the elbow keeps its place along the shoulder-to-hand line while its offset eases through zero, the two arm pieces drawn shorter as if it swung round in depth. The hand stays under the finger; it can turn back half way; let go mid-swing, the pieces grow back as the arm swings free. A free arm let go outside its joint limits swings back into them.
    - Legs keep their own rules.
  - **Depth:** each character stands on its own slightly different depth plane, so a nearer puppet hides part of one behind it when they overlap.
  - **Talking wobble (M2):** a speaking puppet's mouth opens and shuts and its head rocks. The mouth is driven by `PuppetState.voice` (0 silent to 1 loud; the mic loudness envelope, or a partner's audio over the network). `talk.ts` turns the level into poses: a dead zone against noise, quick to open and a little slower to shut, three poses the mouth snaps between (shut, half, wide), syllables exaggerated, and a held note still flapped. Nothing but the mouth and head moves.
    - **The head is a hand puppet's (owner's idea):** each syllable the mic's detector hears throws it the other way, back then forward, and it stays there until the next one; letting go of Speak brings it upright. The louder the syllable, the further it goes (about 6 to 29 degrees back, 24 forward, with a small overshoot). The range was set from real phone takes, where syllables peaked 10 to 37 dB above the room's floor: a typical one goes about half way, and shouting goes all the way. The first goes back, so in iambic verse the strong beats nod forward. Driven by `PuppetState.speech` (Speak held, a syllable count and the latest one's loudness), so a partner's phone only has to send those.
    - **The mouth is one small cut-out** (`wardrobe/mouths.ts`, slot `mouth`) in the puppet's own mesh and atlas, stretched down from the upper lip; it has no height when shut, so a silent face is the painted one, and it casts no joint shadow. A dark hole, lower lip and tongue; the jester's grin opens wider with its teeth; the bear's lower jaw drops. With any beard the mouth opens below the moustache.
  - **Look:** back-garden production, not refined costumes: cut-out body parts painted or coloured in with crayon, with wobbly cut edges and visible strokes. Refine later (see the in-game art editor idea).
  - A pose is a set of joint angles, so every pose works on every puppet.
  - Customisation means swapping cut-out pieces.
  - **Costumes are data** on one set of rules, chosen so that a character creator stays small. **Every character has the same joints, limb lengths, movement and draw order.** A costume (`costume.ts`) only chooses the art for each cut-out, how big that piece of paper is, and what hangs in the fixed slots (`SLOTS`). It cannot move a joint or pick a layer. Back to front, always: long hair, legs, torso, skirt, arms, head, hairline, hat, beard, open mouth, prop, hands. So a leg never comes in front of the body, a beard hangs out over a mail hood, and a hand can cover a face. `partCell` can give one limb art of its own (it goes with the actual limb through a turn). A hat is always one cut-out (the jester's three points and bells included), so it moves as one object. Each puppet is one mesh, one 1024 atlas and a small shadow sheet, drawn in two draws (pieces, then joint shadows), painted in flat warm crayon patches (see **Edges, lines and joint shadows**).
  - **Edges, lines and joint shadows** (owner's choice from mock-ups: paper cut-outs, not drawings).
    - **No outer outlines**, on the puppets or on the painted set. Drawn lines inside a shape stay (folds, seams, planks, features, the hat band, the crate's bracing).
    - **One exception, the face line:** the skull (a bear's snout and lower jaw) has a thin line in a darker, warmer version of its own colour (`faceLineTone`), so nose and chin read in the wide view. The neck's sides are a darker skin tone.
    - **Mouths** are dark red, unless that hardly shows on the skin; then the same red is lightened just until it is clearly lighter than the skin (`lipTone`, one rule for every swatch).
    - **Joint shadows:** wherever one cut-out lies on another of the same puppet, a small soft shadow shows round the upper one, on every joint and under skirts and tunics, never on the scenery, floor or another puppet. These are the one gradient the art allows (they are tiny). How: each cut-out's silhouette, at a quarter of the atlas's density and box-blurred, on one 288 px sheet (`puppetShadow.ts`, made at load as its own step); pieces are drawn in painter order, marking the stencil with the puppet's number, then a shadow quad per piece just behind it, passing only on that mark (`puppetMesh.ts`; a skirt has a shadow grid). Long hair casts none (nothing lies under it), nor do the open mouth or the hold rings.
    - **Smooth edges:** puppet pieces and the set's cut-outs are blended, not only alpha tested, with the edge colour bled a few pixels into the clear (`bleedPixelEdges`), so the atlas is always uploaded as pixels, whatever `gl-tex` says. Puppets are drawn after the scenery, far lanes first.
  - **A character is a `Look`** (`wardrobe/look.ts`): six choices and four colours, any mix of them a whole character.
    - **Outfit** (torso, sleeves, hands, legs, shoes, skirt and paper sizes together): waistcoat, gown, robe, armour, motley, fur.
    - **Face** (the head without hair or hat): youth, lady, elder, soldier, jester, bear.
    - **Hair** (one choice paints the hairline on the head and the length behind): none, curls, long, fringe, tuft. **Beard:** none, long, moustache. **Hat:** none, cap, circlet, morion with mail hood, jester. **Prop:** none, spear (the spear brings the bent arm).
    - **Colours:** skin, hair, main, second, seven swatches each (`palette.ts`). Linen, leather, brass, steel and mail are fixed; all other tones are worked out from the four. Fur, and a bear's face, take the hair colour.
    - **Hats fit everyone by one rule:** all sit at the forehead. A hat with a `brim` line has the hairline above it cut away; a hood (`hidesHair`) drops the hairline. A face gives a `fit` (offset and scale for hats and hair) and a `mouth` (the same for beards), which is all the bear needs; its near ear is painted again over hair and hats.
    - **Atlas:** if a mix does not fit at 200 px per unit, the whole puppet is painted coarser (steps down to 0.72; a test packs every mix, and the presets stay at full). The last four painted atlases are kept by look (4 MB each).
    - **Codes:** the nearest preset and what differs, e.g. `lady.main-teal.hat-cap` (keys `outfit face hair beard hat prop skin haircol main second`). Unknown words are ignored. A code is relative to the presets, so editing a preset changes what its codes mean; between phones on different builds that would need a fixed base or a version.
  - **The presets** are only named looks (`presets.ts`): the four archetypes (the default cast), the **Jester** (motley, three-pointed hat with bells, curly shoes) and the **Bear** on its hind legs (ragged fur, pale belly, claws, open snout). `?cast=bear.hat-jester,lady.main-teal,oldman,guard.hat-none` dresses the slots from a link (`castOptions.ts`; plain preset names still work). Debug chooses an actor, cycles its preset or any one choice or colour, deals a random look, and copies a link to the cast.
  - **Still needed for a real creator screen:** its own UI with a large preview, names and pictures for options and swatches (not ids), saving a player's look, sending codes between phones, and keeping paint off the tap (about 40 ms per change unthrottled).
  - **What the Jester and Bear showed about the one skeleton:** both fit without a special rule. Limits: a bear's limbs are still human lengths and it stands and walks like a person, so it reads as a paper bear suit; and arms that pivot at the shoulders cannot stand far from a wide body, so the body art must be drawn narrower than the arms. The outfit, not the player, chooses the paper sizes.
  - **Free arms** feel only part of the body's jolts (`FREE_ARM_GIVE`, `FREE_ARM_JOLT_MAX`): a drag of 3 to 5 units a second swings the forearm about 25 to 50 degrees, a jerk about 70 (more on a very long one).
  - **Four archetypes**, each with its own main colour and silhouette: the **Youth** (blue waistcoat, white puffed sleeves, brown breeches, stockings, curls and a feathered cap), the **Lady** (plum gown open over a cream panel, long auburn hair), the **Old man** (purple robe, bald, white beard) and the **Guard** (morion, mail, mustard tabard, spear).
  - **Rules:** long hair is drawn behind the torso and arms; a beard over the chest but behind the arms; a skirt or robe hangs from the torso and is always in front of the legs, with the toes peeping out. It **settles instead of sinking** (`skirt.ts`, one rule for the slot, from the owner's sketch): the `skirt` piece is a 4 by 6 grid in the same mesh and draw; the waist stays on the torso, and once the natural hem would go below the floor it rests level on it while the middle spreads into a wide bell (up to 1.75 times), folds more in the lower half, tucks its hem a little when deep, and gives way further on a side where a knee or ankle would poke out. A skirt too short to reach the floor (the guard's flap, the jester's tunic) never changes. A spear stays upright with a slight lean rather than turning with the forearm, is never a touch target, and stays in the same actual hand through a turn (that arm rests bent and is steadier).
- **The world: a puppet show in a cardboard box on the lawn, on a summer's day.** You and your friends are both actors and audience. The makers are imagined as late teens or young adults: DIY amateur dramatics or a school art project, fun but not childish (no children's-party palette).
  - **The box:** a landscape moving box, an **open-topped cuboid** (no lid): the side walls and back wall are as tall as the front face and all have visible card thickness, so from above the rims of front, sides and back form one rectangle. The front face is a **frame**: the opening (about 4.2 × 1.9 actor heights, box about 1.5 deep and its walls 2.2 tall, so a strip of garden shows above the back rim in the wide shot) is hand-cut and inset from the outer walls on every side (side bars about 0.6, top bar about 0.3, bottom lip), and the floor runs out to the side walls, so the strips behind the side bars are the **wings** (actors can wait there, partly or fully hidden by the frame, then enter). Looking down over the top bar you see the inner side walls, the backdrop painted up to the back rim, and beyond the rim the out-of-focus lawn. There are no curtains, stage lamps or flaps (the one bit of theatre light is the spotlight on zoom, below, and it has no fitting in the world): the proscenium is just the hand-cut edge of the card (wobbly knife line, off pencil guide on the top bar, one strip of parcel tape). A torn delivery label and a "FRAGILE" sticker fragment sit on the front; nothing branded or real.
  - **Box front: flaps (chosen).** The front frame's top bar is gone; the side bars stay as full-height flaps flush with the side walls, so the wings stay hidden and the box reads as open at the top. `?box=frame|open|flaps` (parsed with the other stage options in `glOptions.ts`; default `flaps`) keeps the alternatives for comparison: `frame` is the old full frame (the description above). `open` (from a mock-up the owner liked): no frame above the lip at all, so the box is open at the top and at the front. The front is only a lip across the full width, 0.5 actor heights tall in all (0.4 below the floor line as before plus 0.1 above it: a sixth to a fifth of the wall height, tall enough to carry the upside-down "THIS WAY UP" arrows, label and sticker, low enough to hide only the very front of the floor). The side walls run full height to the front edge, so their cut front ends and the lip's top show as corrugated card, with a strip of parcel tape over the lip's right corner. No pencil guide or "cut here" (nothing to cut). Camera and panning are unchanged; the wings become visible. `flaps`: only the top bar is dropped; the side bars stay as full-height flaps flush with the side walls (a U of cut edge, tape over the right flap), so the wings stay hidden. Open question for `open`: puppets waiting in the wings are now in plain view, so wings would have to move outside the box (beside it) or actors wait further out in x behind the side walls.
  - **Floorboards** are drawn on the card, so the card's brown is the wood.
  - **Cardboard look (box):** the card faces are baked in the card program and are deliberately plain, after the mock-up's flat stiff panels: one calm warm tan (the front measures about sRGB 204, 149, 87 and the stage floor 217, 158, 91; the mock-up's floor is 216, 154, 88, its left wall 212, 152, 90 and its shaded front lip 188, 136, 80. Matching the lip alone made the whole box too dark, because our big front flaps and floor took the shade colour), a little broad tonal variation, small slim flat brush dabs (two overlapping layers on different grids, one mostly horizontal and one mostly vertical, each a flat tone within about 5% of the base, slightly soft edges; bigger, stronger dabs read as spots), sparse tiny flecks, one or two short horizontal nicks per tile and a barely visible flute line. No relief, creases or blur ramps (owner's rule: gradients look cheap). Each panel looks at a different offset, scale and mirroring of the tile so the repeat does not show. The floorboards reuse it at lower wear. The **cut edges and rims** (lip top, flap tops and sides, side and back rims) are one 1024×128 repeating texture baked on the GPU (`edge`): a cross-section of corrugated card with a light liner on each side, a wavy flute sheet between them (lit on the rising side, shaded on the falling one), dark hollows that are darkest deep inside, and per-flute width, height, tone and a few crushed flutes. One flute is 1.25 card thicknesses (`FLUTE_PITCH`), the same in world units on every edge; `u` runs along the wall's length and `v` across its thickness (`rimUv`, `cutEdge`). The alpha holds the hollow depth, and `edgeMaterial.ts` shifts the lookup by the view direction times it (one extra texture read, `?edge=flat` turns it off): a subtle rounding of the flutes when panning, kept because it costs one read on a few pixels. **Z-fighting:** the knife-cut lip top (z 0 to -thickness) was coplanar with the floor (y = 0, z 0 to -depth) wherever the cut's wobble clamped to 0, flickering at oblique angles; the floor now starts behind the lip (`floorRect`) and the cut stays `FLOOR_LIFT` above the floor line. The camera near plane is 16 (was 10), safe because the nearest visible geometry is about 20 away. **Weight cues:** one vertex-coloured alpha mesh of flat quads (`constructionCues`, no gradients): thin crisp dark brown strokes where the front meets the side panels and under the rims, a thin crisp slightly irregular lighter edge line with small flat worn nicks along outer edges and the bottom, and a flat warm brown tone with a ragged brushy edge where the inner walls meet the floor and the back wall; the floor bake has a thin crisp dark line along the back of the lip. Shadows are warm brown, never black; the darkest flute hollows are about #4a3020.
  - **Outside the box** the real world is only hinted at, out of focus: grass along the bottom, lawn at the sides, a house just visible over the top.
  - **Lawn experiment (`?grass=flat|base|tufts`, `?grass-n=<count>`; default `tufts` since the owner approved the look; `flat` is the old lawn):** a painterly cartoon lawn, the style taken from the owner's mock-up (painted in code, nothing copied). The world is miniature (puppets are about 15 cm paper figures), so the grass is big. **Art rule: no gradients anywhere in the grass.** Every tone change is a flat painted shape over another, with irregular brushy edges a couple of pixels soft; shadows are opaque dark green paint, never black or grey at partial alpha. One shared palette (`grassPalette.ts`: warm yellow-green lawn `#8db234`, tufts `#65953b`, contact shades `#52702e` and `#3a5729`, small shadows `#749436`) feeds the lawn bake, the box-foot painting, the fringe and the sprites. (1) **Lawn** (`base`): a 512×512 repeating tile of 20 world units written in the bake program: one nearly uniform lawn colour, a few flat patches 5 to 10% darker or lighter (threshold on noise, wobbled by a finer noise, softened over about 2 px), and many short thin curved strokes a few per cent lighter or darker (calm, evenly spread). The same brightness runs right up to the box. (2) **Box foot** (`boxFoot.ts`): one alpha mesh of a few flat quads, its texture painted once on a CPU canvas (a 1024×512 atlas of world rectangles, so the shady side gets about 80 px per world unit across; depth writes off so it cannot cut the tops off sprites). **Shady left side:** the box's cast shade from the one sun (see below), a slanted patch about 3.2 units wide from the front-left corner. It is one dark green laid over the lawn at about 37% (`SHADE_PAINT`), so the lawn's own patches and strokes run straight through it: the same grass, only unlit (about `#678f38` throughout (a second, deeper tone near the wall read as a strip)). The shade is straight-ish at large scale and broken at small scale by little grass marks pointing up the screen, clots and sunlit gaps; the only really dark green is a thin broken strip against the card. (Big dark blade clumps in several tones were tried first and read as a bush.) A few hand-placed tufts and daisies stand in it (`shadeSprites`), tinted. **Sunny right side:** only a thin broken line of darker blades. **Front:** a skirt of exactly the lawn colour for the fringe to stand on and the thin dark line under it. (3) **Fringe**: a 512×128 tile that repeats along x: one row of flat blades in the lawn's own three tones over a solid lawn-coloured skirt (the skirt's top is itself a dense row of short blades in exactly the lawn colour, and taller blades start inside it), so the lawn seems to end in blades and no foot shows. Medium blades with small clusters of 2 to 4 taller leaning ones and real gaps. One quad stands along the front 0.8 units out from the card, mostly medium and tall blades (very short ones looked odd), so they overlap the card's lowest edge and the thin shadow shows only between them. Its ends run down to short blades, so no upright edge shows at the corners. The sides have no fringe (blades there read as a stray patch). It sits 0.08 units above the lawn: the depth buffer is coarse at this distance and a quad that dips into the lawn is cut off in a straight line. (4) **Tufts** (4 hand-designed variants in an explicit blade list: 4 or 5 separate fat pointed blades fanned wide from one point with lawn showing between them, about twice as wide as tall, small, medium, large, small in spirit, outer ones nearly horizontal, flat mid green, one small flat shadow patch at the foot) and (5) **daisies** (2 variants: 6 separate fat oval petals with lawn-coloured gaps, flat cream, golden centre with one lighter dab, flat shadow shape offset to the left, away from the sun), in a 768×512 atlas (3×2 cells of 256 px) painted once on a CPU canvas; one alpha-blended `InstancedMesh`, sparse and evenly spaced (dart throwing, `grassPlacement.ts`, seeded and pure), nothing inside the box footprint plus a 3 unit margin, smaller right in front of the box. Tufts (about 2.5 units wide) lean back 26° and tint by a few per cent; daisies lie nearly flat (tilted 13° up from the ground plane toward the camera, turned only a little, so the painted shadow stays on the shady side) so they face the sky: fully flat would be a 0.41-high sliver at the 24° camera pitch, this keeps them about 0.6 as high as wide. Blending is used because they are few and never overlap: no sorting. Default 320 sprites, 40% daisies. Sprites standing in the box's shadow are tinted darker and a little cooler (per instance, from `sun.ts`). Measurements and the recommendation are in TODO.md.
  - **One sun (`sun.ts`):** high, from the right and a little from the front, so shadows fall left and slightly back (0.29 across and 0.15 back per unit of height: stylised, a longer shadow would fill the side of the screen). Used by the box's lawn shadow, the shade of sprites, the floor, and the puppets' and scenery's floor shadows (shifted left and back, the puppets' a little slanted, further when lifted). In the box the right wall throws a shade over floor, back wall, scenery and actors (next bullet); the left and back walls keep only a thin contact tone on the floor; the inner left wall is brighter than the inner right one, the outer left wall darker than the outer right one. The far trunk's shadow and lit strokes follow the same sun. No ramps on the floor bake; the actors' and scenery's soft floor blobs are still radial.
  - **Sun in the box (`?sun=on|off`, default on):** no shadow map. The box is still and made of straight walls, so each pixel makes one test (`sunDistance` in `sun.ts`, with the GLSL written from the same constants): trace toward the sun until the ray leaves the box by the right wall or the front; it is shaded if it leaves below the rim, and at the front only right of the flap's edge (`open` has no flap; the `frame` top bar is ignored). Inside the box the sun is stylised lower and more to the side than on the lawn (0.68 across and 0.12 back per unit of height), so the shade covers about 3.7 units of floor past the flap (roughly the right quarter of the opening), less higher up, and its edge crosses the actors' lanes as one diagonal of about 60 degrees; P3's home spot stands half in it. The flap adds only a small corner near the front. The shade multiplies colour by about 0.82 to 0.9 (cooler, never grey), with a crisp edge about 2 px soft that wobbles in short straight cuts fixed in the world. The floor gets it in its bake (kept with `sun=off`); puppets, painted scenery, the tabs they stand in and the inner right wall get it in their material (`sunMaterial.ts`, two more shader programs, no extra pass, texture or draw). A puppet's parts are all tested on its lane's plane, so the depth steps between limbs leave no seam, and soft floor shadows are fainter inside the shade.
  - **Loading order:** back to front of the world, each group appearing whole (`loadPlan.ts`): (1) the ground (lawn, tufts, far garden), simply there, with no drop; (2) the box, with the shade and grass at its foot; (3) the backdrop and set pieces, lowered in from above; (4) the actors, lowered in last. Nothing appears after the actors.
  - **Far garden (`?garden=on|off`, default on):** what the top of a phone sees when pinched all the way out: a pale, dusty, flat fence of wide planks across the back (32 world units behind the box front, in front of the lawn plane's edge) with a low ragged dark-green foliage line at its foot; deep flowerbed mounds (rows of dense chunky leaves in four flat greens from the lawn's palette in `grassPalette.ts`, darkest and tallest at the fence, a broken sliver of soil and a ragged fringe along the front only; lilac, mauve and small pale daisies about 1.5 to 2 units across, in loose clusters kept apart); an open stretch of lawn between the beds; and one tree trunk left of the box, a single silhouette flaring into seven pointed roots with flat furrow patches and an irregular flat dark-green shadow to its left. Only the lower part of anything shows, and the box rim hides most of it when centred, so the beds and trunk are seen on the sides when panned. Painted in code, softened on the CPU at load (the same gentle blur on everything, colour bled into clear pixels, no post-processing), no gradients. Three draw calls (fence, foliage, trunk), three textures about 1.3 MB with mips, nothing per frame. It loads with the lawn, in the first group, in small steps; if any step fails none of it shows and the flat placeholder plane stays. Coverage is computed from the real camera at the zoom-out cap, every pan extreme and the vertical cap, on 330 to 432 px wide views up to 1:3 tall (`gardenLayout.ts`, tested). The camera pans by translation from far away, so rows at different depths barely differ in parallax.
  - **Palette:** kraft and fluting browns, cream paper, masking-tape beige, lawn green, ochre, terracotta red, faded indigo, pencil charcoal; the painted set is bright and warm (below).
  - **Painted scenery** (`setArt.ts`, `PALETTE`): matched on screen to the mock-up so it does not look grey beside the lighter lawn and card: clear blue sky in two flat tones with calm close-toned strokes and very little speckle, warm cream clouds and castle wall with short tan stone strokes, red roofs, blue-green far hills, fresh near hills, orange-brown crates. Foliage is overlapping leafy dabs in three flat greens with small paper flowers, not hatching. The sun is high on the right: lighter flat patches on the right and top (bushes, crowns, towers, roofs, trunk, crate edges), darker on the left and bottom. No gradients and no outlines: flats are told apart by colour and tone. `FLAT_COLOUR` (loading placeholders) is the average of each painted canvas.
  - **Camera:** high and looking slightly down (about 24°, a low camera so only a thin strip of the box top shows) with a long lens, so the box reads as a shallow diorama, smaller than life.
- **Depth layers** (measured from the front of the box, in actor heights; a top-down map lives with the mock-ups):
  1. **Front scenery** (0–0.25): one or two short pieces (about half an actor tall), such as a low hedge or a crate, that actors can walk behind.
  2. **Actor band** (0.35–0.7): one thin lane per actor, about 0.1 apart, so actors simply pass each other.
  3. **Main scenery** (0.8–1.25): most of the set. Side flats are turned 10–25° toward the centre and never cross in front of the actor band.
  4. **Backdrop** (1.35–1.5): the painted back wall, with cut-outs stood just in front of it for slight parallax.
- **Sets:** a predefined catalogue of "low-quality" cardboard Shakespearean scenes made of layered flats (backdrop, middle props, wings), in the same crayon cut-out style as the puppets. The layers move at different speeds when the camera moves.
  - Flats are angled to face in towards the centre of the stage, not square to the audience, for a slight sense of depth.
  - The floor is uneven boards of different widths, converging towards the back, which carries the perspective.
  - Standard set dressing includes paper cut-out crates as well as trees, walls and bushes.
- **Camera onto a whole stage:** the phone is a camera looking into the whole box, not a fixed frame drawn on the screen.
  - A scene opens on a wide shot: the whole box from the front lip to its back rim, with a little lawn beyond, and roughly the middle half of its width. The side walls, the wings and the garden beyond appear only when you pan, or drag a puppet towards an edge.
  - In the wide shot you can look around: drag to pan and pinch to zoom. A horizontal pan that ends over the stage stays where you left it (so you can look into the wings, then tap an actor there); past the box's outer walls it rubber-bands and springs back to the nearest in-range spot. Vertical pan and pinch zoom always spring back, and Wide returns to the default centred shot. The wide shot sits high (back rim at the top edge, lip about three quarters down) leaving the bottom quarter of lawn for the UI.
  - Tapping your puppet zooms in on it, filling about half the screen height.
  - Dragging the torso moves the camera first, and the puppet follows on an invisible spring.
  - In portrait even the wide shot can't fit the whole stage; a landscape view may come later.
  - **Spotlight on zoom** (`spotlight.ts`, owner's choice from mock-ups: "a bit of magical realism in the otherwise real paper puppet world"). As the camera zooms in on an actor, the daylight dims to a cool dusk and a warm pool opens on the floor under them; that actor stays fully and warmly lit. Zooming out brings the sun back. **The wide shot is always daylight:** pinching and panning there never dim it, and the dimming cannot rise unless the camera is in its zoomed mode.
    - Everything else dims: set, floor, box, lawn, garden, other actors (desaturated a little, multiplied by about 118, 124, 172). The lit actor and the pool are multiplied by 255, 250, 226. UI is HTML and does not dim.
    - The level follows the camera's own zoom distance, eased, so it stays in step through interrupted zooms. Going from one zoomed actor straight to another, the light cross-fades and the pool glides across (about 0.4 s).
    - The pool (an ellipse with a slightly soft rim) is part of the floor's shading, so whatever stands in front hides it and it cannot spill onto the box front or lawn; floor shadows lie on it as usual. It follows a dragged or crouched actor, and stays on the floor, softer and wider, under a lifted one.
    - The sun's hard shade from the box wall fades out as the lights go down, everywhere (actors, floor, scenery), so it never cuts across the pool.
    - No lights in the three.js sense, and the light itself needs no extra draw, pass or texture: the stock unlit materials get a few uniforms, and in the wide shot the shader skips the work on one uniform test. A multiply quad over the screen was not used: a pool drawn after it would need more than a doubling to lift the floor back, and the lit actor would have had to leave the painter's order.
    - **Beam and dust** (`beam.ts`, approved from mock-ups, `?beam=on|off`, default on). A faint warm cone falls from directly above the lit actor, brightest overhead and faded to nothing before it reaches the floor, painted behind the actor; dust specks drift in it, fading in and out, mostly above the actor and a few in front. The dust hangs in the stage's air and does not travel with the light: a moving beam leaves some specks dark and shows new ones. The light rises and sinks with the actor, so the beam is always as wide around them: lifting widens the pool, crouching narrows it. Zooming in, the beam and dust come up with the light; zooming out they go first, in about 0.1 s, ahead of the pool and the dusk (`beamLevel`). **This soft gradient is an owner-approved exception to the flat-paint rule:** it is light in the air, not paint on card. Two additive draws while the light is on (hidden in the wide shot), no pass or texture; the two programs are compiled with the rest and first drawn, adding nothing, as the actors are revealed. The floor shadow moves with the light (`floorShadow.ts`): it slides from the sun's offset to straight under the feet as the level rises, and turns and narrows with it.
- Each scene names a default set and default figures; the lobby can override them later.
- **Authored art, not AI-generated.** AI images are fine for previz and placeholders; everything that ships is drawn by people.
- **Art editor (backlog):** draw sets and puppets in the game, on phone or computer, with MS Paint-style tools (brushes, fill, shapes, eraser).
  - **Set pieces:** draw each flat, then place it in the scene as 2D cardboard scenery on a layer (backdrop, middle, wings).
  - **Puppets:** draw each body part of the shared skeleton on its own canvas. Start from a square or rectangle base; an alpha mask cuts out complex shapes. Pivot points come from the skeleton, so every pose still works.
  - Drawings save as small images plus metadata, so they can travel with a scene link or file, and later fill the lobby's customisation and a gallery.
- **Gradient exceptions** to the flat art: the puppets' joint shadows, the spotlight's beam and the sun rays behind an impact word (§5); nothing else in the UI.
- **UI** (word prompt, Speak, Back, Wide and Debug chips) uses Permanent Marker and Kalam on paper and tape labels: consistently themed, but outside the world of the production. Player pins (screen-space HTML, not in the world) float above each actor's head, one flat colour per player slot, and the player's own reads "YOU"; there is no selection ring. When an actor is off screen only your own pins stay, clamped to the edge with an arrow so you can find yourself; other players' pins just hide. In the zoomed shot the others' pins fade out and yours shrinks to a quiet marker. A player can control several actors (doubled parts), so they can have several pins: each "YOU" pin also names its character ("YOU · PRINCE"), all in the player's colour. Picking the right actor is part of the challenge: before a cue a warning flashes up ("The Prince is next!" with the Prince's headshot) and you have to remember that you are the Prince and grab him. Style is set with `?pins=a|b|c|d` (default d, a round number badge: P1–P4, yours reads "YOU") or the Debug panel.
- **Phone layout (portrait):** the stage fills the screen behind the UI. The word pops up big over the actor's head (§5), Speak is a wide bar across the bottom, so it works with either hand, and the puppet is dragged directly on stage with the other thumb; a small projection meter showing loudness is still to come. Portrait matches the TikTok-subtitle look and vertical video. Handle safe areas (notches, browser bars, Android gesture bar).

## 16. Tech stack and architecture rules
- **One game page (`#/play`), one test bench (`#/m0`).** The stage prototype became the game; old `#/m1` links redirect with their query. M0 stays as the scoring test page. Both take pacing, grading and scoring from `src/m0`, and the mic pieces from `src/mic`.
- **The performance is its own module (`src/play/performance.ts`):** one performer's speech (script position, clock, holds, frames and onsets, phase idle, armed, speaking, done; then the score), with no React, DOM, three.js or audio objects, times passed in. It belongs to a puppet slot and its lines name their speaker, so more performers can be added. It strings M0's pacer, live grader and scorer together line by line in hold-to-speak mode; the score is over the whole speech, words never reached counting as nothing. It gives up on a speech that is left: Speak up for 6 s (1.5 s if nothing was said: back to idle), or a line unstarted for 15 s. `controller.ts` joins it to the page: it writes the word cards (`wordView.ts`) and each puppet's `voice` (mic level 8 to 34 dB above the room's floor as 0 to 1, only while Speak is held, only the performer) every frame.
- **Speak rules on the stage:** the button is a bar across the bottom (about 76 px high, slimmer on short screens, clear of the actor's feet and pool, 24 px above the safe area so Android's swipe-up misses it). It shows only while zoomed in. A second finger on it does nothing, a finger that slides off keeps holding, and a drag that began on the stage passes over it. The review's buttons take its place and ignore touches for their first 0.4 s. While it is held no tap zooms out or changes actor and Wide is off; the other thumb still drags the puppet and its limbs. Zooming out, choosing another actor or hiding the page ends a speech unscored.
- **TypeScript, React, Vite**; deployed to **GitHub Pages**.
- **Hosting:** a GitHub Pages project site served at `/two-beat/` (Vite `base: '/two-beat/'`), deployed by GitHub Actions on push to main.
- **Tooling:** ESLint, Prettier, husky + lint-staged pre-commit hooks, Vitest. Node LTS pinned in `.nvmrc` (bumped by hand). Dependabot opens a monthly grouped npm PR and a monthly Actions PR; TypeScript minors are held back until typescript-eslint supports them.
- **React runs menus and layout only.** The stage and meters draw on a canvas, and the game's words are DOM written directly, from a `requestAnimationFrame` loop reading refs or a store (zustand or `useSyncExternalStore`). Never send loudness frames through `setState`.
- **One master clock:** `AudioContext.currentTime`, plus the offset from clock sync.
- **AudioWorklet:**
  - Loaded via Vite: `import url from './x.worklet.ts?worker&url'`, then `audioWorklet.addModule(url)`.
  - Needs its own tsconfig or reference types for the worklet's global scope.
- **Determinism:** game state is a function of chart + input log + clock (for replays, the robot and the bot).
- **Never hard-code 2 players:**
  - `players[]` with slot IDs; every chart event names its slot.
  - The camera follows the active slot.
  - The `@cast` table exists from day one.

## 17. Roadmap
| Milestone | Contents | Answers |
|---|---|---|
| **Step 0a: Platform diagnostics** | A guided diagnostics page deployed to GitHub Pages, checking: mic constraints honoured (`getSettings`); speaker/earpiece routing; automatic speaker→mic loopback latency; clap calibration; raw WAV recording for offline detector tuning; wired vs. Bluetooth headset comparison; touch-event→audio-clock mapping; two-thumb multitouch; visual tap latency; portrait layout and safe areas; background/return lifecycle (AudioContext, mic track, Wake Lock); frame rate; `MediaRecorder` formats; `speechSynthesis` voices. Ends with a Copy/Share report. Device reports are kept in `notes/device-reports/`; the recordings become a detector regression test set | What do real phones actually do? Android first; iOS via a volunteer |
| **Step 0b: Two-phone connectivity** | PeerJS with STUN only, tried across the same Wi-Fi, different networks and mobile data; round trip and clock sync with a side-by-side beat flash; a push-to-talk audio channel, muted while talking. Built as `#/link` (see README); the audio call starts with a silent placeholder track and push-to-talk swaps the sender's track (PeerJS cannot add tracks later); two mic strategies are compared (open on press vs keep open and toggle) | Does the connection hold without TURN? Is clock sync good enough? |
| **M0: Syllable prototype** | Solo, one scene: word-by-word prompts on a beat, live mic meter, detected vs. expected syllables, calibration, tuning sliders, log export | Does mic syllable timing feel good? |
| **M1: Stage and puppets** | Portrait cardboard stage (layered flats at different depths, proscenium, wings, flies and trapdoor), prototype jointed paper puppets, dragging a puppet left and right to marks, camera follow with whip pans. Built as its own route; the M0 rehearsal page stays in place for playtesting | Does the stage read on a phone? Does dragging a puppet feel good? |
| **M2: Speak on stage (solo game loop)** (in progress: speaking the opening of one speech on `#/play` with a score) | Combine the M0 speaking with the M1 stage: hold-to-speak while the puppet performs (its head wobbles with your voice), poses, failure gags, scoring and review; the 3 starter scenes via the compiler | Is juggling enter, pose and speak fun and readable? |
| **M2b: Scene picker and casting** | Follow-up to M2: a lobby-style screen before a scene. A scene card (title, which play it's from, a short summary of what happens, player count), headshots of the scene's actors, and you pick your actor (or a group of parts in a doubled, multi-part scene); unpicked parts go to the robot later. Single-phone first; the same screen becomes the multiplayer lobby in M4 | Can players pick a scene and a part without help? |
| **M3: Robot understudy and bot** | Pre-rendered robot voice with effects, robot puppet, bot player from input logs | Solo with a partner; multiplayer testing without a network |
| **M4: Two phones** | PeerJS, host authority, clock sync, our own TURN relay (see [the proposal](docs/proposals/cloudflare-turn.md)), lobby with text chat, push-to-talk with mute-while-talking, Together and Apart modes | Does remote play hold up? iOS audio quirks |
| **M5: Curtain call** | Awards vote, replay with the audience camera, audio swap, video export | |
| **M6: 3–4 players** | Casting tables, audio between every pair, quick-change gags | |
| **Later** | Editor phases 3–5, musical mode, stress scoring beyond M0, customisation, spectators, gallery | |

## 18. Risks and open questions
- **Cue-driven camera:** cut to the wide shot to watch others' lines and zoom in on your actor as your cue approaches. Auto zoom, or player zooms in themselves and risks missing the cue (losing a point)?
- **Syllable detection quality** on real speech, at real speed, on phone mics. M0 tests this.
- **iOS Safari:** whether it honours the mic settings, the earpiece routing problem, recovering after switching apps.
- **Testing platforms:** the developer is on Android, so Android comes first. Chrome on Android tends to honour the audio constraints, but round-trip audio latency varies widely across models (tens of ms to 200+). iOS testing relies on a volunteer running the self-guided diagnostics page (Step 0a) and sharing its copyable report. All iOS browsers use WebKit outside the EU, so Safari covers almost all iPhone users. A cloud device farm can check layout but not mic behaviour.
- **Is one-word prompting readable** at verse speed, or just frustrating?
- **Does a metronomic beat make verse sound like a nursery rhyme?** Reference-reading timing is the mitigation.
- **Connection failure rate without TURN** on mobile data.
- **Licence choice for runtime robot speech.**
- **Scoring weights** between hold timing, syllables and tasks. Tune by feel.
- **Pose input:** swipe directions vs. a pose wheel. Start with swipes.

## 19. Parked ideas
- Interference throws while waiting.
- Phone-tilt posing.
- Haptic (vibration) cues: unavailable or ignored on the phones tested.
- Limb-dragging puppetry.
- In-game group voice through a media server (LiveKit or similar).
- Shared TV screen (couch co-op is not core).
- Leaderboards.
- Speech recognition (full transcription; for rough word matching see `notes/word-matching.md`).
