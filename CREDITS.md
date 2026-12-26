# Credits

Public-domain material needs no credit, but we give it anyway.

## Reference reading (Sonnet 18)
- **Reading:** Sonnet 18, from *Shakespeare's Sonnets (version 4)*, read by Elizabeth Klett for LibriVox, public domain. LibriVox catalogue page: https://librivox.org/2101 (section 02, "Sonnets 11-20"). The clip in `public/reference/sonnet-18/sonnet-18-klett.mp3` is a trimmed, mono, re-encoded cut of that recording (about 52 s); the rest of the recording is not in this repository. LibriVox recordings are released into the public domain: https://librivox.org/pages/public-domain/
- **Text:** William Shakespeare, Sonnet 18 (1609 Quarto, modern spelling). Public domain.
- **Alignment:** word and phone timings in `public/reference/sonnet-18/sonnet-18-klett.json` were made with the [Montreal Forced Aligner](https://github.com/MontrealCorpusTools/Montreal-Forced-Aligner) (MIT licence, McAuliffe et al.), using the `english_us_arpa` acoustic model and pronunciation dictionary (v3.0.0), which are licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): "english_us_arpa acoustic model v3.0.0 and english_us_arpa dictionary v3.0.0, Montreal Corpus Tools, https://github.com/MontrealCorpusTools/mfa-models, CC BY 4.0". The dictionary derives from CMUdict (BSD-style licence, Carnegie Mellon University). The models are only used offline to make the JSON; they are not shipped. Syllables and stress were derived by our own scripts (`scripts/reference/`). The JSON is a derived work of the models' output; the credit above applies to it.

## Fonts
- **Permanent Marker**, Copyright 2010 Font Diner, Inc., [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0), via [`@fontsource/permanent-marker`](https://fontsource.org/fonts/permanent-marker).
- **Kalam**, Copyright 2014 Indian Type Foundry, [SIL Open Font License 1.1](https://openfontlicense.org/), via [`@fontsource/kalam`](https://fontsource.org/fonts/kalam).

## Speech recognition (the word test at `#/words`)
The model is not in this repository: the page fetches it from [two-beat-models](https://github.com/m0tive/two-beat-models), which holds its licence and the script that converts it.
- **Model:** [sanoASR 2M](https://huggingface.co/ampixa/sanoasr) by Ampixa Labs, [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). Changed by us: converted to ONNX with 8-bit integer weights.
- **Training data:** [LibriSpeech](https://www.openslr.org/12) (V. Panayotov, G. Chen, D. Povey and S. Khudanpur, 2015), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Libraries
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT licence), Copyright Microsoft Corporation: runs the speech model.
- [`uqr`](https://github.com/unjs/uqr) (MIT licence), QR code encoder for the invite link on `#/link`.

## Texts
- *Hamlet* (Shakespeare), the "To be, or not to be" speech. Public domain.
