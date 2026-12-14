# Two Beat

A silly party rhythm game for theatre. Players perform scenes from plays (starting with Shakespeare) by speaking the lines aloud and trying to keep up, one word at a time. The mood is a manic attempt to get the play right. It's a niche, weird game, not a mass-market one.

## Core concept
- Lines appear word by word to a beat. Players speak them aloud.
- Scoring works like a dance game: generous rough accuracy by default. Invested players push themselves to say the words correctly.
- Stage directions are part of play: drag your puppet on and off stage at the right moments. "Exit, pursued by a bear" is a natural set piece.
- Failure should be funny and should not end the scene: a prompter hisses the line, puppets topple, the audience throws fruit.
- Look: paper puppet actors on a makeshift cardboard stage.

## Players and modes
- Couch co-op / party game, played in the same room or remotely.
- Parts are split between players, who take turns.
- Open question: is it strictly 2 players, or 2+ with 2 as the sweet spot?
- Theatre students using it to learn lines is a secondary audience. The core must be genuine enough to help with memorising, while staying fun for anyone.

## Platform: web app, not native
- Setup like Jackbox: a shared screen shows the stage, and each player's phone is their mic and controller.
- Remote play: sync game state over WebSockets. Each phone scores its own player locally, so network lag never affects timing judgement.
- Remote players hear each other live over WebRTC voice. Audio is for the audience only. Cues come from the shared game clock, not from audio. Recommend headphones.

## Audio scoring (no speech recognition in v1)
- Read mic loudness with Web Audio (AudioWorklet / AnalyserNode). Detect syllable starts from peaks in loudness.
- Score: right rough number of syllables inside each word's or line's timing window, with tolerance.
- Projection meter from loudness.
- Required: a latency calibration step (clap on the beat) at session start. Phone and Bluetooth mic delays vary.
- Noise gate calibrated to the room. Only the speaking player's phone scores.
- Later / optional: stress detection (loudness, pitch, duration) to reward iambic DUM beats. Template matching against a reference read (MFCC + dynamic time warping) only if players abuse "la la la".
- "La la la" cheating is accepted. Social pressure handles it instead (see below).

## Social layer
- End-of-show vote / awards. Prefer several categories (most dramatic death, best recovery, most convincing lala) over a single "best actor", especially with 2 players.
- Possible spectator/audience mode through a link: throw roses or tomatoes live, vote at the end.
- Keep the machine score ("the review") separate from the vote ("the applause").
- Curtain-call highlight replay of performances. Audio is deleted by default and kept only if everyone agrees.

## Difficulty / line-learning
- Text fade levels: full text → first letter of each word → cue only. Fading to first letters is a real actor line-learning method.

## Content
- Public-domain texts (Shakespeare). Short scenes of 2–4 minutes. Fast exchanges suit levels; long speeches suit solo challenges.
- The Rude Mechanicals' play in *A Midsummer Night's Dream* fits the theme especially well.
- Verse scenes have a strict pulse from iambic pentameter; prose scenes are looser.
- Script data needs syllable counts and stress for each word (CMU Pronouncing Dictionary plus hand fixes for archaic words and elisions such as o'er and th').

## Open questions
- What happens on a missed cue: does the scene wait, push on, or let someone else steal the line?
- Strictly 2 players, or 2+?

## First prototype
One web page: show a scene word by word to a beat, draw a live mic loudness meter underneath, and mark detected syllables against the expected ones. The goal is to find out whether syllable timing alone feels good.
