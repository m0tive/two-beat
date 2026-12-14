# Device reports

Results from the Step 0a phone check (https://m0tive.github.io/two-beat/).
Each row summarises one run; key numbers are copied from the report JSON.
Audio recordings are never committed (see `.gitignore`); keep them locally for detector tuning.

| Date | Phone | Browser | Build | Mic processing off | Loopback (measured / reported) | Clap offset | Notes |
|---|---|---|---|---|---|---|---|
| 2026-12-14 | Motorola (tester: "Moto G5, I think"; Firefox UA says Android 16) | Firefox 162 | 11ca79c | n/a | n/a | n/a | Mic start failed: `NotAllowedError`, no permission prompt shown. 81 TTS voices. Recorder: webm/ogg opus only. |
| 2026-12-14 | same phone | Chrome 159 (UA frozen at "Android 10; K") | 11ca79c | Yes (AEC/NS/AGC all false, 48 kHz, latency 20–40 ms range) | **175 ms** (7 of 8 identical) / 31 ms | Invalid: audible click was picked up by the mic | Speaker routing: loud speaker. Noise floor −73.8 dB. Syllable read: 10 detected vs ~11 expected. Clock mapping: getOutputTimestamp, raw jitter 25 ms but tap spacing error ≤ 2.8 ms. Touch event delay ~6 ms. Visual tap test unreliable (too fast, window too wide). One long-press `contextmenu` in two-thumb. Lifecycle: recovered, wake lock re-acquired. 64 fps. 0 TTS voices. |

## Findings so far
- **Measure latency; never trust the browser's figure.** Chrome reported 31 ms output+base latency; the measured speaker→mic round trip was 175 ms.
- **Android Chrome honours raw-mic constraints**, so scoring can use unprocessed audio.
- **Chrome on this phone exposes no speechSynthesis voices** (Firefox exposes 81): pre-rendering the robot's lines is the safer plan.
- **Detector tuning (offline, one 10 s reading of "To be or not to be")**: defaults prominence 6 dB / smoothing 30 ms found 31 onsets; 3 dB / 20 ms / 100 ms refractory found 38 (closer to the ~40 syllables spoken). Steady connected speech still loses syllables: a known limit of loudness-only detection.
