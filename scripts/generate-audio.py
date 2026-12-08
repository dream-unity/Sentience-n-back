#!/usr/bin/env python3
"""Rebuild the hosted speech vocabulary with Piper and ffmpeg.

Install piper-tts==1.9.0 into a virtualenv. Download the model/config referenced
in audio/manifest.json outside this repository, then pass --model PATH.
The model is a build dependency; only the small produced recordings are shipped.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
import onnxruntime as ort
from piper_tts import PiperVoice, SynthesisConfig
from piper_tts.config import PiperConfig

ROOT = Path(__file__).resolve().parents[1]
MODEL_SHA256 = "5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a"
CONFIG_SHA256 = "7e1f4634af596d83cca997fb7a931ba80b70f8a316a2655ee69c55365e0ace14"
SOURCE = "https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/high"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--vocabulary", type=Path, default=ROOT / "audio/vocabulary.json")
    parser.add_argument("--output", type=Path, default=ROOT / "audio")
    args = parser.parse_args()
    config_path = Path(str(args.model) + ".json")
    if sha256(args.model) != MODEL_SHA256 or sha256(config_path) != CONFIG_SHA256:
        raise ValueError("The voice model/config do not match the documented build inputs.")
    vocabulary = json.loads(args.vocabulary.read_text())
    config = PiperConfig.from_dict(json.loads(config_path.read_text()))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    options.log_severity_level = 3
    voice = PiperVoice(
        session=ort.InferenceSession(str(args.model), options, providers=["CPUExecutionProvider"]),
        config=config,
    )
    synthesis = SynthesisConfig(length_scale=0.9, noise_scale=0.35, noise_w_scale=0.5)
    args.output.mkdir(parents=True, exist_ok=True)
    clips = {}
    bank = {}
    with tempfile.TemporaryDirectory(prefix="sentience-clips-") as scratch:
        for key, text in vocabulary.items():
            wav = Path(scratch) / (key + ".wav")
            with wave.open(str(wav), "wb") as recording:
                voice.synthesize_wav(text, recording, synthesis)
            with wave.open(str(wav), "rb") as recording:
                rate = recording.getframerate()
                samples = np.frombuffer(recording.readframes(recording.getnframes()), dtype="<i2").astype(np.float64) / 32768.0
            # Preserve quiet consonants; remove only edge silence, with guards.
            peak = float(np.max(np.abs(samples)))
            voiced = np.flatnonzero(np.abs(samples) >= max(1e-6, peak * 0.0001))
            if not len(voiced):
                raise ValueError(f"Empty synthesized recording: {key}")
            samples = samples[max(0, int(voiced[0]) - int(rate * .012)):min(len(samples), int(voiced[-1]) + int(rate * .018) + 1)]
            peak = float(np.max(np.abs(samples)))
            rms = float(np.sqrt(np.mean(samples * samples)))
            gain = min(.14 / max(rms, 1e-9), .82 / max(peak, 1e-9))
            pcm = np.clip(samples * gain * 32767, -32768, 32767).astype("<i2")
            with wave.open(str(wav), "wb") as recording:
                recording.setparams((1, 2, rate, len(pcm), "NONE", "not compressed"))
                recording.writeframes(pcm.tobytes())
            output = args.output / (key + ".ogg")
            subprocess.run([
                "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(wav), "-ac", "1", "-ar", "24000", "-c:a", "libopus",
                "-b:a", "24k", "-application", "voip", str(output),
            ], check=True)
            clips[key] = {"text": text, "file": output.name, "bytes": output.stat().st_size,
                          "durationSeconds": round(len(pcm) / rate, 4), "sha256": sha256(output)}
            bank[key] = base64.b64encode(output.read_bytes()).decode("ascii")
            print(f"{key}: {clips[key]['durationSeconds']}s / {output.stat().st_size} bytes", flush=True)
    manifest = {
        "version": 1, "voice": "Piper LJSpeech high", "source": SOURCE,
        "dataset": "https://keithito.com/LJ-Speech-Dataset/", "datasetLicense": "Public domain",
        "piperVersion": "1.9.0", "modelSha256": MODEL_SHA256, "configSha256": CONFIG_SHA256,
        "processing": "Neural letter and phrase clips, conservative edge trim, constant gain, mono Opus 24 kbit/s. Joined into a trial buffer before playback.",
        "clips": clips,
    }
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    payload = {"version": 1, "format": "audio/ogg; codecs=opus", "voice": "Piper LJSpeech high", "clips": bank}
    (ROOT / "audio-clips.js").write_text(
        "/* Locally generated neural phrase and letter recordings. See audio/manifest.json. */\n"
        "(function(root){'use strict';const data=" + json.dumps(payload, separators=(",", ":")) +
        ";Object.freeze(data.clips);root.__nestedAudioClips=Object.freeze(data);})(globalThis);\n"
    )


if __name__ == "__main__":
    main()
