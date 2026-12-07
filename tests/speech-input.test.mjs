import assert from 'node:assert/strict';
import test from 'node:test';
import {
  joinDraft,
  recognitionLocales,
  recognitionProblem,
  speechRecognitionClass,
  transcriptFrom,
} from '../src/speech-input.mjs';
import { voiceLanguages } from '../src/voice-languages.mjs';

const segment = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal });

test('every app language has a recognition locale and Punjabi falls back between spellings', () => {
  for (const { id } of voiceLanguages)
    assert.ok(
      recognitionLocales(id).every((locale) => /^[a-z]{2,3}(-[A-Za-z]{4})?-[A-Z]{2}$/.test(locale)),
      id,
    );
  assert.deepEqual(recognitionLocales('pa'), ['pa-Guru-IN', 'pa-IN']);
  assert.deepEqual(recognitionLocales('hinglish'), ['hi-IN']);
  assert.deepEqual(recognitionLocales('unknown'), ['en-IN']);
  // Manipuri and Santali have no browser recogniser, so voice input is hidden for them.
  assert.deepEqual(recognitionLocales('mni'), []);
  assert.deepEqual(recognitionLocales('sat'), []);
  assert.deepEqual(recognitionLocales('ur'), ['ur-IN', 'ur-PK']);
});

test('support check finds the standard or prefixed API and is false when missing', () => {
  class Standard {}
  class Prefixed {}
  assert.equal(speechRecognitionClass({ SpeechRecognition: Standard }), Standard);
  assert.equal(speechRecognitionClass({ webkitSpeechRecognition: Prefixed }), Prefixed);
  assert.equal(speechRecognitionClass({}), null);
});

test('transcripts join segments and are final only when every segment is', () => {
  assert.deepEqual(transcriptFrom([segment('find  blood', true), segment(' in Lucknow', false)]), {
    text: 'find blood in Lucknow',
    final: false,
  });
  assert.deepEqual(transcriptFrom([segment('find blood', true), segment('in Lucknow', true)]), {
    text: 'find blood in Lucknow',
    final: true,
  });
  assert.deepEqual(transcriptFrom([segment('   ', true)]), { text: '', final: false });
  assert.deepEqual(transcriptFrom(undefined), { text: '', final: false });
});

test('dictation is appended to the typed draft and respects the length limit', () => {
  assert.equal(joinDraft('', 'O positive'), 'O positive');
  assert.equal(joinDraft('Need blood ', ' in Pune'), 'Need blood in Pune');
  assert.equal(joinDraft('abc', 'defgh', 6), 'abc de');
});

test('recognition errors map to user messages and cancelling stays silent', () => {
  assert.equal(recognitionProblem('aborted'), null);
  assert.equal(recognitionProblem('not-allowed'), 'micDenied');
  assert.equal(recognitionProblem('service-not-allowed'), 'micDenied');
  assert.equal(recognitionProblem('no-speech'), 'micNoSpeech');
  assert.equal(recognitionProblem('audio-capture'), 'micNoDevice');
  assert.equal(recognitionProblem('language-not-supported'), 'micLanguage');
  assert.equal(recognitionProblem('network'), 'micFailed');
});
