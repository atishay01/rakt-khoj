import assert from 'node:assert/strict';
import test from 'node:test';
import { forgetResult, loadResult, saveResult } from '../src/saved-results.mjs';
import { initialLowData, rememberLowData } from '../src/low-data.mjs';
import { freshestStock } from '../src/stock-fallback.mjs';

function memory() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: (key) => items.delete(key),
    items,
  };
}
const blocked = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {},
};
const now = Date.parse('2026-12-07T12:00:00Z');
const stock = {
  source: 'live',
  fetchedAt: '2026-12-07T12:00:00.000Z',
  plan: { task: 'stock' },
  centres: [{ id: '1', updatedAt: '2026-12-06T20:00:00.000Z', freshness: 'recent' }],
};

test('only live results with listings are saved, and nothing but results and filters', () => {
  const storage = memory();
  assert.equal(saveResult({ ...stock, source: 'demo' }, storage), false);
  assert.equal(saveResult({ ...stock, centres: [] }, storage), false);
  assert.equal(saveResult({ ...stock, transcript: 'private words' }, storage), true);
  assert.deepEqual(Object.keys(JSON.parse([...storage.items.values()][0])).sort(), [
    'centres',
    'fetchedAt',
    'plan',
    'source',
  ]);
  assert.equal(loadResult(storage, now).saved, true);
  forgetResult(storage);
  assert.equal(loadResult(storage, now), null);
});

test('saved stock ages while it waits, and is deleted after a day', () => {
  const storage = memory();
  saveResult(stock, storage);
  assert.equal(loadResult(storage, now).centres[0].freshness, 'recent');
  assert.equal(loadResult(storage, now + 10 * 3600000).centres[0].freshness, 'old');
  assert.equal(loadResult(storage, now + 25 * 3600000), null);
  assert.equal(storage.items.size, 0);
});

test('saved camps drop the days that have passed in India', () => {
  const storage = memory();
  saveResult({ ...stock, plan: { task: 'camps' }, centres: [{ date: '2026-12-07' }, { date: '2026-12-09' }] }, storage);
  // 19:00 UTC on the 7th is already the 8th in India.
  assert.deepEqual(loadResult(storage, Date.parse('2026-12-07T19:00:00Z')).centres, [{ date: '2026-12-09' }]);
});

test('blocked or damaged storage never breaks the app', () => {
  assert.equal(saveResult(stock, blocked), false);
  assert.equal(loadResult(blocked, now), null);
  const damaged = memory();
  damaged.setItem('rakt-khoj.last-results', '{not json');
  assert.equal(loadResult(damaged, now), null);
});

test('low-data mode follows the connection until the visitor chooses', () => {
  const storage = memory();
  assert.equal(initialLowData(storage, undefined), false);
  assert.equal(initialLowData(storage, { effectiveType: '4g' }), false);
  for (const connection of [{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }]) {
    assert.equal(initialLowData(storage, connection), true);
  }
  rememberLowData(false, storage);
  assert.equal(initialLowData(storage, { saveData: true }), false);
  rememberLowData(true, storage);
  assert.equal(initialLowData(storage, { effectiveType: '4g' }), true);
  assert.equal(initialLowData(blocked, { saveData: true }), true);
});

test('live stock prefers a fresh server answer, then the browser, then the older answer', async () => {
  const fresh = { id: 'server' };
  const old = { id: 'old', stale: true };
  const direct = async () => ({ id: 'browser' });
  const fail = (message) => async () => {
    throw new Error(message);
  };
  assert.equal((await freshestStock(async () => fresh, fail('unused'))).id, 'server');
  assert.equal((await freshestStock(async () => old, direct)).id, 'browser');
  assert.equal((await freshestStock(async () => old, fail('blocked'))).id, 'old');
  assert.equal((await freshestStock(fail('server down'), direct)).id, 'browser');
  await assert.rejects(freshestStock(fail('server down'), fail('blocked')), /server down/);
});
