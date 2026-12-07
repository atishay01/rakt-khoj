import assert from 'node:assert/strict';
import test from 'node:test';
import {
  confirmationCue,
  locationLabel,
  normalizeVoiceText,
  readRequest,
  readResults,
  retryReply,
  speechLocale,
} from '../src/replies.mjs';
import { localCommand, regional, voiceLanguages } from '../src/voice-languages.mjs';
import { replyLanguage } from '../server/language.mjs';

test('Hindi and Hinglish confirmation variants trigger only for standalone commands', () => {
  for (const phrase of [
    'khoj shuru kare',
    'Khoj shuru karein.',
    '“खोज शुरू करें।”',
    'खोज शुरू करे',
    'खोज शुरू करो।',
    'सर्च कीजिए।',
    'search karo please',
    'confirm the search',
  ]) {
    assert.equal(localCommand(phrase, 'hi'), 'confirm', phrase);
  }
  for (const phrase of [
    'खोज शुरू करें या पहले ब्लड ग्रुप बदलें?',
    'khoj shuru kare mat',
    'please change to B negative',
    'खोज शुरू मत करो',
  ]) {
    assert.equal(localCommand(phrase, 'hi'), null, phrase);
  }
});

test('short medical labels keep the active language and clear language switches take effect', () => {
  assert.equal(replyLanguage('PRBC.', 'en', 'hi'), 'hi');
  assert.equal(replyLanguage('Chandigarh mein blood centre ke phone numbers dikhao.', 'hi', 'hi'), 'hinglish');
  assert.equal(replyLanguage('Find blood donation camps there for the next seven days.', null, 'hinglish'), 'en');
  assert.equal(replyLanguage('चंडीगढ़ में ओ पॉज़िटिव रक्त चाहिए।', 'en', 'en'), 'hi');
});

test('request readback preserves the blood group sign and component across languages', () => {
  const plan = { task: 'stock', group: 'AB-Ve', component: 'Packed Red Blood Cells', units: 2, state: 'Delhi' };
  assert.match(readRequest(plan, [], 'en'), /AB negative, Packed Red Blood Cells/);
  assert.match(readRequest(plan, [], 'hi'), /ए बी नेगेटिव पैक्ड रेड ब्लड सेल्स/);
  assert.match(readRequest(plan, ['component'], 'hinglish'), /ब्लड कंपोनेंट/);
  assert.equal(speechLocale('hinglish'), 'hi-IN');
});

test('directory readback speaks the listing phone as individual digits', () => {
  const results = {
    source: 'live',
    plan: { task: 'directory' },
    centres: [{ name: 'Centre A', phone: '011-12345678' }],
  };
  assert.match(readResults(results, 'hi'), /फ़ोन नंबर 0 1 1 1 2 3 4 5 6 7 8/);
});

test('Punjabi confirmation keeps the search details together and ends with the reusable cue', () => {
  const plan = {
    task: 'stock',
    group: 'O+Ve',
    component: 'Packed Red Blood Cells',
    state: 'Uttarakhand',
    district: 'Nainital',
  };
  const reply = normalizeVoiceText(readRequest(plan, [], 'pa'), 'pa');
  assert.match(reply, /^ਓ ਪਾਜ਼ਿਟਿਵ .*, ਨੈਨੀਤਾਲ, ਉੱਤਰਾਖੰਡ/);
  assert.ok(reply.endsWith(confirmationCue('pa')));
});

test('regional voice options have local clarification, confirmation and digit pronunciation', () => {
  const plan = { task: 'stock', group: 'O-Ve', component: 'Packed Red Blood Cells', units: 2, state: 'Delhi' };
  assert.equal(new Set(voiceLanguages.map((item) => item.model).filter(Boolean)).size, 12);
  for (const [language, profile] of Object.entries(regional)) {
    assert.equal(localCommand(profile.confirm + '।', language), 'confirm');
    assert.equal(localCommand(profile.read, language), 'results');
    assert.ok(readRequest(plan, ['component'], language));
    assert.match(normalizeVoiceText(readRequest(plan, [], language), language), new RegExp(profile.digits[2]));
  }
  assert.match(readRequest(plan, [], 'ta'), /ஓ நெகட்டிவ்/);
  assert.match(readRequest({ ...plan, group: 'O+Ve' }, [], 'ta'), /ஓ பாசிட்டிவ்/);
});

test('every voice language has the data it needs and the 22 scheduled languages are all offered', () => {
  const ids = voiceLanguages.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const code of [
    'as',
    'bn',
    'brx',
    'doi',
    'gu',
    'hi',
    'kn',
    'ks',
    'kok',
    'mai',
    'ml',
    'mni',
    'mr',
    'ne',
    'or',
    'pa',
    'sa',
    'sat',
    'sd',
    'ta',
    'te',
    'ur',
  ]) {
    assert.ok(ids.includes(code), code);
  }
  for (const option of voiceLanguages) {
    assert.ok(option.label && option.name && option.locale && Array.isArray(option.voices), option.id);
    // A language reads in its own script only when it has a reviewed profile or a Ninada voice.
    assert.ok(option.model || option.translated === false || regional[option.id], option.id);
  }
});

test('untranslated languages read replies in English instead of Hindi', () => {
  const plan = { task: 'stock', group: 'O-Ve', component: 'Packed Red Blood Cells', units: 2, state: 'Delhi' };
  for (const language of ['brx', 'ks', 'mni', 'sat']) {
    assert.match(readRequest(plan, [], language), /O negative, Packed Red Blood Cells/);
    assert.match(readRequest(plan, ['state'], language), /Which state/);
    assert.match(retryReply(language), /Please try again/);
    assert.equal(confirmationCue(language), 'Say “confirm search” to continue.');
  }
});

test('scripts the transliteration library cannot write keep place names as published', () => {
  assert.equal(locationLabel({ state: 'Delhi', district: 'Lucknow' }, 'ur'), 'Lucknow, Delhi');
  assert.match(locationLabel({ state: 'Delhi' }, 'ne'), /दिल्ली/);
  const request = readRequest({ task: 'stock', group: 'AB+Ve', component: 'Plasma', state: 'Delhi' }, [], 'ur');
  assert.match(request, /اے بی پازیٹو Plasma/);
});
