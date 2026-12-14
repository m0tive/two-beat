# Device reports

Results from the Step 0a phone check (https://m0tive.github.io/two-beat/).
Each row summarises one run; key numbers are copied from the report JSON.
Audio recordings are never committed (see `.gitignore`); keep them locally for detector tuning.

| Date | Phone | Browser | Build | Mic processing off | Loopback (measured / reported) | Clap offset | Notes |
|---|---|---|---|---|---|---|---|
| 2026-12-14 | Motorola (tester: "Moto G5, I think"; Firefox UA says Android 16) | Firefox 162 | 11ca79c | n/a | n/a | n/a | Mic start failed: `NotAllowedError`, no permission prompt shown. 81 TTS voices. Recorder: webm/ogg opus only. |
| 2026-12-14 | same phone | Chrome 159 (UA frozen at "Android 10; K") | 11ca79c | Yes (AEC/NS/AGC all false, 48 kHz, latency 20–40 ms range) | **175 ms** (7 of 8 identical) / 31 ms | Invalid: audible click was picked up by the mic | Speaker routing: loud speaker. Noise floor −73.8 dB. Syllable read: 10 detected vs ~11 expected. Clock mapping: getOutputTimestamp, raw jitter 25 ms but tap spacing error ≤ 2.8 ms. Touch event delay ~6 ms. Visual tap test unreliable (too fast, window too wide). One long-press `contextmenu` in two-thumb. Lifecycle: recovered, wake lock re-acquired. 64 fps. 0 TTS voices (voices hadn't loaded yet; see re-run). |
| 2026-12-14 | same phone | Firefox 162 | 7253347 | n/a | n/a | n/a | Mic start failed at getUserMedia: `NotAllowedError`, permission state "prompt" before and after, no prompt. Suspected cause: Android hasn't granted Firefox the microphone (unconfirmed, see findings). |
| 2026-12-14 | same phone | Chrome 159 | 7253347 | Yes | (not re-run) | **−15 ms** (7 of 8, spread 65 ms; 60 BPM, count-in, vibration toggle on) | Visual tap: 8 of 8, **+40 ms** after the flash (spread 48 ms). Vibration was not felt (phone vibrates for notifications; not silent/DND). Two-thumb: long-press menu event still counted although blocked. 92 TTS voices. 63 fps. |

## Findings so far
- **Measure latency; never trust the browser's figure.** Chrome reported 31 ms output+base latency; the measured speaker→mic round trip was 175 ms.
- **Android Chrome honours raw-mic constraints**, so scoring can use unprocessed audio.
- **Speech voices load late.** The first Chrome run reported 0 voices; the re-run reported 92 (Firefox: 81). Voices are available on this phone, but the list arrives asynchronously. Pre-rendering the robot's lines is still the more consistent plan.
- **Most of this phone's latency is on the speaker side (inference).** Claps on a visual beat land at about 0 ms on the mic clock (−15 ms), while the speaker→mic round trip is 175 ms. So mic input is fast and speaker output is roughly 150 ms. Visual cues and mic scoring line up; anything the game plays (robot voice, effects, music, replay audio) will sound ~150 ms late unless scheduled early by a measured per-device offset. One tester, one phone, and human timing is part of the clap number.
- **Firefox for Android refuses the mic instantly when the app itself lacks Android's microphone permission** (inference from Firefox's MediaManager source: an instant `NotAllowedError` with no prompt comes from the browser front end denying the request; related Mozilla bugs 1902460 and 1966690 describe Android reporting "prompt" while access is blocked). Check Android Settings → Apps → Firefox → Permissions → Microphone.
- **Vibration (`navigator.vibrate`) was not felt in Chrome** with 40 ms pulses, though the phone vibrates for notifications. Next build records whether the browser accepted each request and adds a vibration test.
- **Detector tuning (offline, one 10 s reading of "To be or not to be")**: defaults prominence 6 dB / smoothing 30 ms found 31 onsets; 3 dB / 20 ms / 100 ms refractory found 38 (closer to the ~40 syllables spoken). Steady connected speech still loses syllables: a known limit of loudness-only detection.
