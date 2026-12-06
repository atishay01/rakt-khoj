import assert from 'node:assert/strict';
import test from 'node:test';
import { pickVoice } from '../src/device-voice.mjs';

const voice = (lang, localService = true) => ({ lang, localService, name: lang });

test('a three-letter language never matches a two-letter one that starts the same way', () => {
  const voices = [voice('ko-KR'), voice('mn-MN')];
  assert.equal(pickVoice(voices, ['kok-IN']), null);
  assert.equal(pickVoice(voices, ['mni-IN']), null);
  assert.equal(pickVoice([...voices, voice('kok-IN')], ['kok-IN']).lang, 'kok-IN');
});

test('it tries each language in order and prefers an exact, on-device voice', () => {
  const voices = [voice('hi-IN', false), voice('hi-IN'), voice('ur-PK')];
  assert.equal(pickVoice(voices, ['mai-IN', 'hi-IN']), voices[1]);
  assert.equal(pickVoice(voices, ['ur-IN', 'ur-PK']), voices[2]);
  assert.equal(pickVoice(voices, []), null);
});

test('it understands Android style tags such as hi_IN', () => {
  const voices = [voice('hi_IN')];
  assert.equal(pickVoice(voices, ['hi-IN']), voices[0]);
});
