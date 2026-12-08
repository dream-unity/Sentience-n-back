# Speech recordings

The premise recordings are generated letter and phrase clips from **Piper LJSpeech high**. They are embedded in `../audio-clips.js`, assembled into a single audio buffer for each premise, then scheduled through Web Audio. They are not complete pre-recorded sentences, and playback does not use browser speech synthesis. The loaded bank needs no network requests during a session.

Voice source: <https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/high>

Dataset: [The LJ Speech Dataset](https://keithito.com/LJ-Speech-Dataset/), public domain according to the voice model card included in this directory.

`manifest.json` records the voice model and configuration hashes, the synthesis version, each spoken segment, processing, duration and asset hash. `vocabulary.json` is the complete source vocabulary. Run `scripts/generate-audio.py --model /path/to/en_US-ljspeech-high.onnx` with Piper TTS 1.9.0, NumPy, ONNX Runtime and ffmpeg available to rebuild the recordings and bank. The individual `.ogg` files are build intermediates; the JavaScript bank contains their complete bytes. Keep model/config build dependencies outside this repository.

Optional digit recordings remain the original Asterisk Core Sounds Australian English recordings by Cameron / CAMSOWN, copyright 2010–2013, under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Their unchanged source and processing provenance is embedded in `../number-speech-data.js`.
