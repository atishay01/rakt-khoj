import assert from 'node:assert/strict';
import test from 'node:test';
import { english } from '../src/ui-english.mjs';
import { uiText } from '../src/ui-language.mjs';
import { voiceLanguages } from '../src/voice-languages.mjs';
import catalogs from '../src/ui-translations.json' with { type: 'json' };

test('every voice language translates the interface and preserves its template values', () => {
  const variables = (text) => [...text.matchAll(/\{\w+\}/g)].map((match) => match[0]).sort();
  for (const { id } of voiceLanguages.filter((item) => item.id !== 'en' && item.translated !== false)) {
    const catalog = catalogs[id];
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(english).sort(), id);
    assert.notEqual(uiText(id)('review'), english.review, id);
    for (const [key, message] of Object.entries(english)) {
      assert.ok(catalog[key].trim(), `${id}.${key}`);
      assert.deepEqual(variables(catalog[key]), variables(message), `${id}.${key}`);
    }
  }
  assert.match(uiText('pa')('sayConfirm', { command: 'ਖੋਜ ਸ਼ੁਰੂ ਕਰੋ' }), /ਖੋਜ ਸ਼ੁਰੂ ਕਰੋ/u);
  assert.equal(uiText('en')('listings', { count: 5 }), '5 listings');
  // Languages without a reviewed translation fall back to English instead of showing guesses.
  for (const { id } of voiceLanguages.filter((item) => item.translated === false)) {
    assert.equal(catalogs[id], undefined, id);
    assert.equal(uiText(id)('review'), english.review, id);
  }
});
