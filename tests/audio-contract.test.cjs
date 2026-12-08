const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');
const vm = require('node:vm');
const core = require('../relational-core.js');
const speech = require('../audio-player.js');
const context = vm.createContext({});
vm.runInContext(readFileSync(join(__dirname, '../audio-clips.js'), 'utf8'), context);
vm.runInContext(readFileSync(join(__dirname, '../number-speech-data.js'), 'utf8'), context);
const bank = context.__nestedAudioClips;
const manifest = JSON.parse(readFileSync(join(__dirname, '../audio/manifest.json'), 'utf8'));

test('every generated speech form has four complete letter clips and matching spoken operation order', () => {
  for (const kind of ['distinct', 'merge', 'erase']) for (const style of ['before', 'after']) {
    const p = { kind, style, outer: 'A', inner: 'D', left: 'B', right: 'C' };
    const parts = core.speechParts(p);
    assert.equal(parts.filter(x => x.startsWith('letter-')).length, 4);
    assert.equal(new Set(parts.filter(x => x.startsWith('letter-'))).size, 4);
    for (const key of parts) assert.ok(bank.clips[key], `Missing recording: ${key}`);
    assert.equal(parts[0], style === 'before' ? 'letter-d' : 'letter-a');
    assert.equal(parts[1], style);
    assert.equal(parts[2], style === 'before' ? 'letter-a' : 'letter-d');
  }
});

test('bundled audio preserves every recording and its documented digest', () => {
  assert.equal(Object.keys(bank.clips).length, 34);
  for (const [key, record] of Object.entries(manifest.clips)) {
    const bytes = Buffer.from(bank.clips[key], 'base64');
    assert.equal(bytes.toString('ascii', 0, 4), 'OggS');
    assert.equal(bytes.length, record.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), record.sha256);
    assert.ok(record.durationSeconds > 0);
  }
  for (let n = 1; n <= 9; n++) assert.ok(context.__numberSpeechData.clips.average[n]);
});

test('the listening engine enforces one premise and keeps independent volume ranges', async () => {
  const settings = speech.normaliseSettings({ premiseVolume: 2, volume: .4, rate: 1.5 });
  assert.equal(settings.premiseVolume, 2);
  assert.equal(settings.volume, .4);
  assert.equal(settings.rate, 1.5);
  await assert.rejects(speech.buildTrialSequence({ premises: [] }), /exactly one premise/);
  await assert.rejects(speech.buildTrialSequence({ premises: [{}, {}] }), /exactly one premise/);
});
