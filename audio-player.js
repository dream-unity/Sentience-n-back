'use strict';
// Bundled neural letter and phrase recordings are joined into one trial
// buffer before scheduling. Optional whole-digit recordings keep their own bus.
// Playback never invokes browser speech synthesis or a per-trial media element.
(function exposeRelationalSpeech(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.__relationalSpeech = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const source = typeof document !== 'undefined' ? document.currentScript?.src || document.baseURI : 'http://localhost/audio-player.js';
  const AUDIO_BASE = new URL('audio/', source).href;
  const TOKEN_PATTERN = /^[a-z][a-z0-9-]*$/;
  const LETTERS = Object.freeze('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
  const RATES = Object.freeze([1, 1.25, 1.5]);
  const SAMPLE_RATE = 22050;
  // Startup protection belongs to the controller's initial scheduled start.
  // Do not insert a new artificial lead-in or tail on every queued trial.
  const LEAD_SECONDS = 0, TAIL_SECONDS = 0;
  const CACHE_LIMIT = 96, PROCESSED_CACHE_LIMIT = 144, DECODE_TIMEOUT_MS = 15000;
  const decodedByContext = new WeakMap(), processedByContext = new WeakMap();
  let defaultDecoder = null;
  const bound = (value, minimum, maximum, fallback) => Number.isFinite(Number(value)) ? Math.max(minimum, Math.min(maximum, Number(value))) : fallback;

  // The top half of the control is deliberately a stronger speech boost:
  // 100% = unity; 150% = +10 dB; 200% = +20 dB before peak control.
  // This is a control scale, not a claim about subjective perceived loudness.
  const MAX_PREMISE_GAIN = 10;
  const premiseBoostGain = volume => volume <= 1 ? volume : Math.pow(10, volume - 1);
  let premisePeakCurve = null;
  function getPremisePeakCurve() {
    if (premisePeakCurve) return premisePeakCurve;
    const count = 65537, curve = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const x = (2 * i / (count - 1) - 1) * MAX_PREMISE_GAIN;
      const magnitude = Math.abs(x);
      curve[i] = magnitude <= .8 ? x : Math.sign(x) * (.8 + .18 * Math.tanh((magnitude - .8) / .18));
    }
    // Exact zero prevents a DC signal while paused or muted.
    curve[(count - 1) / 2] = 0;
    premisePeakCurve = curve;
    return curve;
  }

  function normaliseSettings(settings = {}) {
    const rate = Number(settings.rate);
    return { rate: RATES.includes(rate) ? rate : 1, gap: bound(settings.gap, 0, 2, 0),
      volume: bound(settings.volume, 0, 1, .85), premiseVolume: bound(settings.premiseVolume, 0, 2, .8),
      listeningOnly: settings.listeningOnly === true };
  }
  function decoderFor(context) {
    if (context && typeof context.decodeAudioData === 'function') return context;
    const environment = typeof window !== 'undefined' ? window : globalThis;
    const AudioContext = environment.AudioContext || environment.webkitAudioContext;
    if (!AudioContext) throw new Error('This browser cannot decode relational audio.');
    if (!defaultDecoder || defaultDecoder.state === 'closed') defaultDecoder = new AudioContext();
    return defaultDecoder;
  }
  function numberRecording(digit) {
    const environment = typeof window !== 'undefined' ? window : globalThis;
    const data = environment.__numberSpeechData;
    if (!Number.isInteger(digit) || digit < 1 || digit > 9 || !data || data.format !== 'pcm-s16le' ||
      !Number.isInteger(data.sampleRate) || data.sampleRate < 8000 || data.sampleRate > 96000) throw new Error('Number audio is invalid or unavailable.');
    const encoded = data.clips?.average?.[digit];
    if (typeof encoded !== 'string' || !encoded.length) throw new Error('Number audio recording is missing.');
    const binary = atob(encoded);
    if (!binary.length || binary.length % 2) throw new Error('Number audio samples are invalid.');
    const bytes = new ArrayBuffer(44 + binary.length), view = new DataView(bytes);
    const label = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
    label(0, 'RIFF'); view.setUint32(4, bytes.byteLength - 8, true); label(8, 'WAVE'); label(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, data.sampleRate, true); view.setUint32(28, data.sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); label(36, 'data'); view.setUint32(40, binary.length, true);
    const payload = new Uint8Array(bytes, 44);
    for (let i = 0; i < binary.length; i++) payload[i] = binary.charCodeAt(i);
    return bytes;
  }
  function decodeClip(key, decoderContext, number = false) {
    const context = decoderFor(decoderContext), cacheKey = number ? `number:${key}` : key;
    let cache = decodedByContext.get(context);
    if (!cache) { cache = new Map(); decodedByContext.set(context, cache); }
    if (cache.has(cacheKey)) {
      const found = cache.get(cacheKey); cache.delete(cacheKey); cache.set(cacheKey, found); return found;
    }
    if (!number && (typeof key !== 'string' || !TOKEN_PATTERN.test(key))) return Promise.reject(new Error('Invalid premise audio token.'));
    const pending = new Promise((resolve, reject) => {
      let settled = false;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeout = setTimeout(() => finish(null, new Error('Relational audio decoding timed out. Tap Resume to retry.')), DECODE_TIMEOUT_MS);
      function finish(buffer, error) {
        if (settled) return;
        settled = true; clearTimeout(timeout); controller?.abort();
        if (error) reject(error);
        else if (!buffer || !Number.isFinite(buffer.sampleRate) || buffer.sampleRate <= 0 || !buffer.length || !buffer.numberOfChannels) reject(new Error('Relational audio decoded to an invalid recording.'));
        else resolve(buffer);
      }
      async function load() {
        let recording;
        if (number) recording = numberRecording(key);
        else {
          const environment = typeof window !== 'undefined' ? window : globalThis;
          const clips = environment.__nestedAudioClips?.clips;
          if (clips) {
            const encoded = clips[key];
            if (typeof encoded !== 'string' || !encoded.length) throw new Error('Premise audio is missing: ' + key);
            const binary = atob(encoded), bytes = new Uint8Array(binary.length);
            for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
            recording = bytes.buffer;
          } else {
            const response = await fetch(new URL(key + '.ogg', AUDIO_BASE), { signal: controller?.signal });
            if (!response.ok) throw new Error('Premise audio could not load. Tap Resume to retry.');
            recording = await response.arrayBuffer();
          }
        }
        if (settled) return;
        const result = context.decodeAudioData(recording, buffer => finish(buffer), () => finish(null, new Error('The browser could not decode a relational audio recording.')));
        if (result && typeof result.then === 'function') result.then(buffer => finish(buffer), () => finish(null, new Error('The browser could not decode a relational audio recording.')));
      }
      load().catch(error => finish(null, error));
    });
    cache.set(cacheKey, pending);
    while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
    pending.catch(() => { if (cache.get(cacheKey) === pending) cache.delete(cacheKey); });
    return pending;
  }
  function monoSamples(buffer) {
    const samples = new Float32Array(buffer.length);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const input = buffer.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) samples[i] += input[i] / buffer.numberOfChannels;
    }
    return samples;
  }
  function trimEdgeSilence(input, sampleRate) {
    let peak = 0;
    for (let i = 0; i < input.length; i++) peak = Math.max(peak, Math.abs(input[i]));
    // A deliberately low threshold retains quiet consonants and breath sounds.
    // Only the two outer edges are inspected; pauses within speech are untouched.
    const threshold = Math.max(0.000001, peak * .0001);
    let first = 0, last = input.length - 1;
    while (first < input.length && Math.abs(input[first]) < threshold) first++;
    while (last > first && Math.abs(input[last]) < threshold) last--;
    if (first === input.length) return { samples: input.slice(), start: 0, end: input.length, leadingRemoved: 0, trailingRemoved: 0 };
    const start = Math.max(0, first - Math.round(.018 * sampleRate));
    const end = Math.min(input.length, last + 1 + Math.round(.025 * sampleRate));
    return { samples: input.slice(start, end), start, end, leadingRemoved: start, trailingRemoved: input.length - end };
  }
  function timeStretch(input, sampleRate, rate) {
    if (rate === 1 || input.length < 2) return input.slice();
    // Waveform-similarity overlap-add shortens speech without resampling it.
    // Each analysis window retains the original pitch; aligned overlaps avoid
    // the pitch increase that AudioBufferSourceNode.playbackRate would produce.
    const hop = Math.max(16, Math.round(.02 * sampleRate)), window = hop * 2;
    const length = Math.max(1, Math.round(input.length / rate));
    if (length < window || input.length < window) return input.slice();
    const output = new Float32Array(length);
    output.set(input.subarray(0, window));
    const radius = Math.max(1, Math.round(.008 * sampleRate));
    const stride = Math.max(1, Math.floor(sampleRate / 8000));
    let previous = 0, filled = window;
    function copyWindow(position, source, overlap) {
      for (let i = 0; i < overlap; i++) {
        const mix = (i + 1) / (overlap + 1);
        output[position + i] = output[position + i] * (1 - mix) + input[source + i] * mix;
      }
      output.set(input.subarray(source + overlap, source + window), position + overlap);
      filled = position + window;
    }
    for (let position = hop; position + window < length; position += hop) {
      const ideal = Math.min(input.length - window, Math.round(position * rate));
      const low = Math.max(previous + 1, ideal - radius), high = Math.min(input.length - window, ideal + radius);
      let best = Math.max(low, Math.min(high, ideal)), score = -Infinity, energy = 0;
      for (let i = 0; i < hop; i += stride) energy += output[position + i] * output[position + i];
      const correlation = source => {
        let dot = 0, candidateEnergy = 0;
        for (let i = 0; i < hop; i += stride) {
          const value = input[source + i]; dot += output[position + i] * value; candidateEnergy += value * value;
        }
        return dot / (Math.sqrt(energy * candidateEnergy) + 1e-15) - .0001 * Math.abs(source - ideal) / radius;
      };
      if (energy > 1e-12 && high >= low) {
        for (let candidate = low; candidate <= high; candidate += stride) {
          const value = correlation(candidate);
          if (value > score) { score = value; best = candidate; }
        }
        const coarse = best;
        for (let candidate = Math.max(low, coarse - stride + 1); candidate <= Math.min(high, coarse + stride - 1); candidate++) {
          const value = correlation(candidate);
          if (value > score) { score = value; best = candidate; }
        }
      }
      copyWindow(position, best, hop); previous = best;
    }
    // Anchor the end to the actual complete recording, preserving the final
    // consonant and its retained safety margin rather than truncating a frame.
    const finalPosition = length - window, overlap = Math.max(0, Math.min(window, filled - finalPosition));
    copyWindow(finalPosition, input.length - window, overlap);
    return output;
  }
  function processedClip(part, config, context) {
    let cache = processedByContext.get(context);
    if (!cache) { cache = new Map(); processedByContext.set(context, cache); }
    const key = `${part.type}:${part.key}@${config.rate}`;
    if (cache.has(key)) { const found = cache.get(key); cache.delete(key); cache.set(key, found); return found; }
    const pending = decodeClip(part.key, context, part.type === 'number').then(buffer => {
      const trimmed = trimEdgeSilence(monoSamples(buffer), buffer.sampleRate);
      return { samples: timeStretch(trimmed.samples, buffer.sampleRate, config.rate), sampleRate: buffer.sampleRate,
        originalSamples: buffer.length, trimmedSamples: trimmed.samples.length,
        leadingRemoved: trimmed.leadingRemoved, trailingRemoved: trimmed.trailingRemoved };
    });
    cache.set(key, pending);
    while (cache.size > PROCESSED_CACHE_LIMIT) cache.delete(cache.keys().next().value);
    pending.catch(() => { if (cache.get(key) === pending) cache.delete(key); });
    return pending;
  }
  function statementParts(statement, index, gapAfter) {
    const environment = typeof window !== 'undefined' ? window : globalThis;
    const core = environment.__relationalPremiseCore;
    if (!core || typeof core.speechParts !== 'function') throw new Error('Relational speech rules are unavailable.');
    const tokens = core.speechParts(statement);
    if (!Array.isArray(tokens) || !tokens.length || tokens.some(key => typeof key !== 'string' || !TOKEN_PATTERN.test(key))) throw new Error('Cannot speak an invalid relational premise.');
    return tokens.map((key, tokenIndex) => ({ type: 'statement', key,
      text: key, statementIndex: index, statement, gapAfter: tokenIndex === tokens.length - 1 ? gapAfter : 0 }));
  }
  async function combine(parts, settings, decoderContext) {
    const config = normaliseSettings(settings), context = decoderFor(decoderContext);
    const processed = await Promise.all(parts.map(part => processedClip(part, config, context)));
    const sampleRate = processed[0].sampleRate;
    if (processed.some(clip => clip.sampleRate !== sampleRate)) throw new Error('Relational recordings decoded at inconsistent sample rates. Tap Resume to retry.');
    const clips = parts.map((part, i) => ({ ...part, ...processed[i], gapSamples: Math.round(part.gapAfter * sampleRate) }));
    const length = clips.reduce((sum, part) => sum + part.samples.length + part.gapSamples, 0);
    const samples = new Float32Array(length), markers = [], segments = [];
    let cursor = 0;
    for (const part of clips) {
      const start = cursor / sampleRate, end = (cursor + part.samples.length) / sampleRate;
      const previous = markers[markers.length - 1];
      if (previous?.index === part.statementIndex) previous.end = end;
      else markers.push({ index: part.statementIndex, statement: part.statement, start, end });
      samples.set(part.samples, cursor);
      segments.push({ type: part.type, key: part.key, text: part.text, start, end,
        originalSamples: part.originalSamples, trimmedSamples: part.trimmedSamples,
        leadingRemoved: part.leadingRemoved, trailingRemoved: part.trailingRemoved });
      cursor += part.samples.length + part.gapSamples;
    }
    return { samples, sampleRate, duration: length / sampleRate, playbackDuration: length / sampleRate,
      rate: config.rate, volume: config.volume, markers, segments };
  }
  async function buildTrialSequence(trial, settings = {}, decoderContext) {
    if (!trial || !Array.isArray(trial.premises) || trial.premises.length !== 1) throw new Error('A nested relational trial needs exactly one premise.');
    const config = normaliseSettings(settings), hasPrefixes = Object.hasOwn(trial, 'numberPrefixes'), hasSuffixes = Object.hasOwn(trial, 'numberSuffixes');
    for (const [field, label] of [['numberPrefixes', 'prefixes'], ['numberSuffixes', 'suffixes']]) {
      if (Object.hasOwn(trial, field) && (!Array.isArray(trial[field]) || trial[field].length !== trial.premises.length ||
        !Array.from(trial[field]).every(digit => Number.isInteger(digit) && digit >= 1 && digit <= 9))) throw new Error(`Number ${label} must contain one digit from 1 to 9 for each premise.`);
    }
    const parts = [];
    trial.premises.forEach((statement, index) => {
      const gapAfter = index < trial.premises.length - 1 ? config.gap : 0;
      const spoken = statementParts(statement, index, hasSuffixes ? 0 : gapAfter);
      if (hasPrefixes) parts.push({ type: 'number', key: trial.numberPrefixes[index], text: String(trial.numberPrefixes[index]), statementIndex: index, statement, gapAfter: 0 });
      parts.push(...spoken);
      if (hasSuffixes) parts.push({ type: 'number', key: trial.numberSuffixes[index], text: String(trial.numberSuffixes[index]), statementIndex: index, statement, gapAfter });
    });
    return combine(parts, config, decoderContext);
  }

  function createPlayer(environment = typeof window !== 'undefined' ? window : globalThis) {
    let context = null, preparation = null, disposed = false, generation = 0, preparationGeneration = 0;
    let progressTimer = null, pumping = false, nextId = 0, abortPreparation = null, contextListener = null;
    let premiseGain = null, premisePeakControl = null, premiseVolume = .8, explicitPremiseVolume = false;
    const active = new Set(), drains = new Set();
    const diagnostics = { backend: 'persistent-webaudio', contextsCreated: 0, prepared: 0, scheduled: 0,
      completed: 0, cancelled: 0, failed: 0, lateSchedules: 0, ambientRequested: false, lastError: '' };
    const later = (callback, delay) => environment.setTimeout(callback, delay);
    const clear = handle => { if (handle !== null && handle !== undefined) environment.clearTimeout(handle); };
    const available = () => !disposed && !!(environment.AudioContext || environment.webkitAudioContext);
    const audioTime = () => context ? context.currentTime : 0;
    const aborted = () => { const error = new Error('Audio preparation cancelled.'); error.name = 'AbortError'; return error; };

    function applyPremiseVolume(smooth = true) {
      if (!context || !premiseGain) return;
      const parameter = premiseGain.gain, time = context.currentTime;
      // Keep the WaveShaper input within [-1, 1] even at maximum boost.
      // Its curve restores this fixed scaling and gently controls large peaks.
      const target = premiseBoostGain(premiseVolume) / MAX_PREMISE_GAIN;
      if (smooth && context.state === 'running' && typeof parameter.linearRampToValueAtTime === 'function') {
        // All scheduled premise sources share this bus. A short transition
        // avoids a click while changing the currently sounding recording.
        if (typeof parameter.cancelAndHoldAtTime === 'function') parameter.cancelAndHoldAtTime(time);
        else {
          const current = parameter.value;
          parameter.cancelScheduledValues?.(time);
          parameter.setValueAtTime(current, time);
        }
        parameter.linearRampToValueAtTime(target, time + .012);
      } else {
        parameter.cancelScheduledValues?.(time);
        if (typeof parameter.setValueAtTime === 'function') parameter.setValueAtTime(target, time);
        else parameter.value = target;
      }
    }
    function setPremiseVolume(value) {
      premiseVolume = bound(value, 0, 2, premiseVolume);
      explicitPremiseVolume = true;
      applyPremiseVolume();
      return premiseVolume;
    }

    function requestAmbient() {
      // Chromium's direct Web Audio output already avoids media-element audio
      // focus. The optional Audio Session API requests mixing on supporting UAs.
      try {
        const session = environment.navigator?.audioSession;
        if (session && session.type !== 'ambient') session.type = 'ambient';
        diagnostics.ambientRequested = !!session && session.type === 'ambient';
      } catch (_) { /* Unsupported/read-only implementations use direct Web Audio. */ }
    }
    function prepare() {
      if (!available()) return Promise.resolve(false);
      if (preparation) return preparation;
      requestAmbient();
      let preparedContext, resume, prepToken;
      try {
        if (!context || context.state === 'closed') {
          const AudioContext = environment.AudioContext || environment.webkitAudioContext;
          try { context = new AudioContext({ latencyHint: 'playback', sampleRate: SAMPLE_RATE }); }
          catch (_) { context = new AudioContext({ latencyHint: 'playback' }); }
          diagnostics.contextsCreated++;
          premiseGain = context.createGain();
          premisePeakControl = context.createWaveShaper();
          premisePeakControl.curve = getPremisePeakCurve();
          // No extra latency, filter ringing or gaps between recorded premises.
          // The non-oversampled curve also gives a deterministic sample ceiling.
          premisePeakControl.oversample = 'none';
          premiseGain.connect(premisePeakControl);
          premisePeakControl.connect(context.destination);
          applyPremiseVolume(false);
          const observed = context;
          contextListener = () => {
            if (context !== observed || observed.state === 'running' || (!active.size && !drains.size)) return;
            const error = new Error('Audio was interrupted. Tap Resume to replay the trial.');
            for (const item of [...active]) item.finish(false, error);
            for (const drain of [...drains]) drain.finish(false);
          };
          context.addEventListener?.('statechange', contextListener);
        }
        preparedContext = context; prepToken = ++preparationGeneration;
        // Called synchronously in Start/Test/Resume's gesture; no Audio element,
        // media URL, unlock clip, keepalive tone or per-trial focus request.
        resume = preparedContext.state === 'running' ? Promise.resolve() : preparedContext.resume();
      } catch (_) { return Promise.resolve(false); }
      let timeout, abortThisPreparation;
      const pending = Promise.race([
        Promise.resolve(resume).then(() => !disposed && context === preparedContext && preparationGeneration === prepToken && preparedContext.state === 'running', () => false),
        new Promise(resolve => { timeout = later(() => resolve(false), 3000); }),
        new Promise(resolve => { abortThisPreparation = () => resolve(false); abortPreparation = abortThisPreparation; })
      ]).finally(() => {
        clear(timeout);
        if (preparation === pending) preparation = null;
        if (abortPreparation === abortThisPreparation) abortPreparation = null;
      });
      preparation = pending;
      return pending;
    }
    async function prepareTrial(trial, settings = {}) {
      const token = generation, config = normaliseSettings(settings);
      if (!explicitPremiseVolume) {
        premiseVolume = config.premiseVolume;
        applyPremiseVolume();
      }
      const ready = await prepare(), decoderContext = context;
      if (token !== generation || disposed) throw aborted();
      if (!ready || !decoderContext) throw new Error('The browser could not start audio. Tap Resume or Test audio.');
      const sequence = await buildTrialSequence(trial, config, decoderContext);
      if (token !== generation || context !== decoderContext || disposed) throw aborted();
      const length = sequence.samples.length, sampleRate = sequence.sampleRate;
      const hasNumbers = sequence.segments.some(segment => segment.type === 'number');
      const premiseBuffer = decoderContext.createBuffer(1, length, sampleRate);
      const numberBuffer = hasNumbers ? decoderContext.createBuffer(1, length, sampleRate) : null;
      const premiseSamples = premiseBuffer.getChannelData(0), numberSamples = numberBuffer?.getChannelData(0);
      let premisePeak = 0, numberPeak = 0;
      for (const segment of sequence.segments) {
        const first = Math.round(segment.start * sampleRate), last = Math.round(segment.end * sampleRate);
        for (let i = first; i < last; i++) {
          const amplitude = Math.abs(sequence.samples[i]);
          if (segment.type === 'number') numberPeak = Math.max(numberPeak, amplitude);
          else premisePeak = Math.max(premisePeak, amplitude);
        }
      }
      // Sentence gain remains live on its own output bus. Number gain is
      // independent and remains the chosen session setting. Safety scaling
      // is separate per stream, so one stream cannot attenuate the other.
      const premiseSafetyGain = premisePeak ? Math.min(1, .98 / premisePeak) : 1;
      const numberAppliedGain = numberPeak ? Math.min(config.volume, .98 / numberPeak) : config.volume;
      for (const segment of sequence.segments) {
        const first = Math.round(segment.start * sampleRate), last = Math.round(segment.end * sampleRate);
        const output = segment.type === 'number' ? numberSamples : premiseSamples;
        const gain = segment.type === 'number' ? numberAppliedGain : premiseSafetyGain;
        for (let i = first; i < last; i++) output[i] = sequence.samples[i] * gain;
      }
      // Retain a combined pre-master buffer for callers inspecting prepared
      // waveforms. Playback uses only the two isolated tracks below.
      const buffer = hasNumbers ? decoderContext.createBuffer(1, length, sampleRate) : premiseBuffer;
      if (hasNumbers) {
        const combined = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) combined[i] = premiseSamples[i] + numberSamples[i];
      }
      diagnostics.prepared++;
      return { buffer, premiseBuffer, numberBuffer, sampleRate, duration: buffer.duration,
        playbackDuration: buffer.duration, rate: config.rate, volume: config.volume,
        appliedGain: numberAppliedGain, numberAppliedGain, premiseSafetyGain,
        markers: sequence.markers, segments: sequence.segments, generation: token };
    }
    function pump() {
      clear(progressTimer); progressTimer = null;
      if (!active.size || !context) return;
      pumping = true;
      const time = context.currentTime;
      for (const item of [...active]) item.notify(time);
      pumping = false;
      if (active.size) progressTimer = later(pump, 12);
    }
    function schedulePrepared(prepared, options = {}) {
      if (!available() || !context || context.state !== 'running') throw new Error('Audio is not ready. Tap Resume to retry.');
      if (!prepared?.buffer || !Number.isFinite(prepared.duration) || prepared.duration <= 0) throw new Error('Prepared audio is invalid.');
      if (prepared.generation !== undefined && prepared.generation !== generation) throw aborted();
      const scheduledContext = context, premiseSource = context.createBufferSource();
      const numberSource = prepared.numberBuffer ? context.createBufferSource() : null;
      const sources = numberSource ? [premiseSource, numberSource] : [premiseSource];
      const requested = Number.isFinite(options.when) ? options.when : context.currentTime;
      const startTime = Math.max(context.currentTime, requested), endTime = startTime + prepared.duration;
      if (requested < context.currentTime - .001) diagnostics.lateSchedules++;
      premiseSource.buffer = prepared.premiseBuffer || prepared.buffer;
      premiseSource.playbackRate.value = 1; premiseSource.connect(premiseGain);
      if (numberSource) {
        numberSource.buffer = prepared.numberBuffer; numberSource.playbackRate.value = 1;
        numberSource.connect(context.destination);
      }
      let settled = false, started = false, nextMarker = 0, watchdog = null, resolveFinished, rejectFinished;
      let remainingSources = sources.length;
      const finished = new Promise((resolve, reject) => { resolveFinished = resolve; rejectFinished = reject; });
      const item = {
        id: ++nextId, startTime, endTime,
        notify(time) {
          if (settled || time < startTime) return;
          try {
            if (!started) { started = true; if (typeof options.onStart === 'function') options.onStart(ticket); }
            if (settled) return;
            while (nextMarker < prepared.markers.length && time - startTime >= prepared.markers[nextMarker].start) {
              const marker = prepared.markers[nextMarker++];
              if (typeof options.onStatement === 'function') options.onStatement(marker.index, marker.statement);
              if (settled) return;
            }
          } catch (error) { item.finish(false, error); }
        },
        finish(ok, error) {
          if (settled) return;
          settled = true; active.delete(item); clear(watchdog);
          for (const source of sources) {
            source.onended = null;
            if (!ok) { try { source.stop(); } catch (_) {} }
            try { source.disconnect(); } catch (_) {}
          }
          if (!active.size) { clear(progressTimer); progressTimer = null; }
          if (error) { diagnostics.failed++; diagnostics.lastError = error.message || String(error); rejectFinished(error); }
          else { diagnostics[ok ? 'completed' : 'cancelled']++; resolveFinished(ok); }
        },
        snapshot() { return { id: item.id, startTime, endTime, started, duration: prepared.duration, trackCount: sources.length }; }
      };
      const ticket = { id: item.id, startTime, endTime, duration: prepared.duration, finished,
        cancel: () => item.finish(false), get started() { return started; } };
      for (const source of sources) source.onended = () => {
        if (settled) return;
        item.notify(scheduledContext.currentTime);
        if (settled) return;
        const complete = scheduledContext.currentTime + 128 / prepared.sampleRate >= endTime;
        if (!complete) item.finish(false, new Error('Audio ended before the complete trial. Tap Resume to retry.'));
        else if (--remainingSources === 0) item.finish(true);
      };
      active.add(item); diagnostics.scheduled++;
      try {
        for (const source of sources) source.start(startTime);
        watchdog = later(() => item.finish(false, new Error('Audio did not finish. Tap Resume to retry.')),
          Math.max(0, endTime - context.currentTime) * 1000 + 10000);
        if (progressTimer === null && !pumping) progressTimer = later(pump, 0);
      } catch (error) { item.finish(false, error); }
      return ticket;
    }
    function cancel() {
      generation++; preparationGeneration++;
      if (abortPreparation) { abortPreparation(); abortPreparation = null; }
      preparation = null;
      for (const item of [...active]) item.finish(false);
      for (const drain of [...drains]) drain.finish(false);
      clear(progressTimer); progressTimer = null;
    }
    function drainOutput() {
      // onended marks rendering completion. The device can still be emitting
      // buffered samples. Wait only before scored response time or the FINAL
      // release; never insert this delay between continuously queued trials.
      const drainingContext = context, token = generation;
      if (!drainingContext || drainingContext.state !== 'running' || disposed) return Promise.resolve(false);
      const reported = Math.max(0, Number(drainingContext.baseLatency) || 0) + Math.max(0, Number(drainingContext.outputLatency) || 0);
      const milliseconds = (Math.max(.06, reported) + .02) * 1000;
      return new Promise(resolve => {
        let finished = false, timer;
        const pending = { finish(ok) {
          if (finished) return;
          finished = true; clear(timer); drains.delete(pending); resolve(ok);
        } };
        drains.add(pending);
        timer = later(() => pending.finish(token === generation && context === drainingContext && drainingContext.state === 'running' && !disposed), milliseconds);
      });
    }
    async function playTrial(trial, settings = {}, onStatement) {
      cancel();
      const token = generation;
      try {
        const prepared = await prepareTrial(trial, settings);
        if (token !== generation || disposed) return false;
        const finished = await schedulePrepared(prepared, { when: audioTime() + .025, onStatement }).finished;
        return finished ? await drainOutput() : false;
      } catch (error) { if (token !== generation || error.name === 'AbortError') return false; throw error; }
    }
    function release() {
      cancel();
      const retiring = context; context = null;
      try { premiseGain?.disconnect(); } catch (_) {}
      try { premisePeakControl?.disconnect(); } catch (_) {}
      premiseGain = null; premisePeakControl = null;
      if (retiring && contextListener) retiring.removeEventListener?.('statechange', contextListener);
      contextListener = null;
      if (retiring) { decodedByContext.delete(retiring); processedByContext.delete(retiring); }
      try { Promise.resolve(retiring?.close()).catch(() => {}); } catch (_) {}
    }
    function dispose() { disposed = true; release(); }
    function getState() { return { ...diagnostics, contextState: context?.state || 'closed',
      audioTime: audioTime(), sampleRate: context?.sampleRate || null,
      premiseVolume, premiseBoostGain: premiseBoostGain(premiseVolume),
      effectivePremiseGain: premiseGain ? premiseGain.gain.value * MAX_PREMISE_GAIN : null,
      premisePeakControl: !!premisePeakControl,
      baseLatency: Number(context?.baseLatency) || 0, outputLatency: Number(context?.outputLatency) || 0,
      generation, outputDrainsPending: drains.size, queued: [...active].map(item => item.snapshot()) }; }
    return { prepare, prepareTrial, schedulePrepared, playTrial, drainOutput, audioTime, getState, setPremiseVolume, cancel, release, dispose, available };
  }
  return Object.freeze({ createPlayer, buildTrialSequence, decodeClip, normaliseSettings, trimEdgeSilence, timeStretch,
    RATES, LETTERS, SAMPLE_RATE, LEAD_SECONDS, TAIL_SECONDS, CACHE_LIMIT });
});
