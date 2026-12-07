import assert from 'node:assert/strict';
import test from 'node:test';
import { createUpstream } from '../server/upstream.mjs';

const source = (overrides = {}) => ({
  name: 'directory',
  url: 'https://example.test/a',
  ttl: 1000,
  timeout: 1000,
  valid: Array.isArray,
  ...overrides,
});

// Replies are used in order and the last one repeats.
function fake(...replies) {
  const request = async () => {
    const reply = replies[Math.min(request.calls++, replies.length - 1)];
    if (reply instanceof Error) throw reply;
    return reply.clone();
  };
  request.calls = 0;
  return request;
}
const ok = () => Response.json([1]);
const status = (code) => new Response('', { status: code });

test('an answer is reused until it expires and keeps the time it was fetched', async () => {
  let clock = 100;
  const request = fake(ok());
  const upstream = createUpstream({ request, now: () => clock });
  assert.equal((await upstream.get(source())).fetchedAt, 100);
  clock = 900;
  assert.equal((await upstream.get(source())).fetchedAt, 100);
  assert.equal(request.calls, 1);
  clock = 1100;
  assert.equal((await upstream.get(source())).fetchedAt, 1100);
  assert.equal(request.calls, 2);
});

test('simultaneous identical searches share one call', async () => {
  const request = fake(ok());
  const upstream = createUpstream({ request });
  await Promise.all([upstream.get(source()), upstream.get(source()), upstream.get(source())]);
  assert.equal(request.calls, 1);
});

test('the cache stays bounded', async () => {
  const request = fake(ok());
  const upstream = createUpstream({ request, maxEntries: 1 });
  await upstream.get(source());
  await upstream.get(source({ url: 'https://example.test/b' }));
  await upstream.get(source());
  assert.equal(request.calls, 3);
});

test('a network or server error is retried once, but a timeout or client error is not', async () => {
  for (const first of [new TypeError('fetch failed'), status(503)]) {
    const request = fake(first, ok());
    assert.deepEqual((await createUpstream({ request, retryDelay: 0 }).get(source())).data, [1]);
    assert.equal(request.calls, 2);
  }
  const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
  for (const [reply, reason] of [
    [timeout, 'timeout'],
    [status(404), 'http-404'],
  ]) {
    const request = fake(reply);
    await assert.rejects(createUpstream({ request, retryDelay: 0 }).get(source()), { reason, status: 502 });
    assert.equal(request.calls, 1);
  }
});

test('an unexpected reply is rejected and not cached', async () => {
  for (const reply of [new Response('<html>maintenance</html>'), Response.json({ message: 'changed' })]) {
    const request = fake(reply, ok());
    const upstream = createUpstream({ request });
    await assert.rejects(upstream.get(source()), { reason: 'bad-response' });
    assert.deepEqual((await upstream.get(source())).data, [1]);
  }
});

test('repeated failures pause calls to that endpoint only, then one test call restores it', async () => {
  let clock = 0;
  let healthy = false;
  let calls = 0;
  const events = [];
  const upstream = createUpstream({
    now: () => clock,
    threshold: 2,
    cooldown: 5000,
    log: (level, event) => events.push(event),
    request: async () => {
      calls++;
      return healthy ? ok() : status(404);
    },
  });
  await assert.rejects(upstream.get(source()), { reason: 'http-404' });
  assert.deepEqual(upstream.status(['directory', 'camps']), { directory: 'failing', camps: 'unknown' });
  await assert.rejects(upstream.get(source()), { reason: 'http-404' });
  await assert.rejects(upstream.get(source()), { reason: 'circuit-open' });
  assert.equal(calls, 2);
  assert.equal(upstream.status(['directory']).directory, 'down');

  await assert.rejects(upstream.get(source({ name: 'camps', url: 'https://example.test/camps' })), {
    reason: 'http-404',
  });
  assert.equal(calls, 3);

  clock = 5000;
  healthy = true;
  const probe = upstream.get(source());
  await assert.rejects(upstream.get(source({ url: 'https://example.test/other' })), { reason: 'circuit-open' });
  await probe;
  assert.equal(upstream.status(['directory']).directory, 'ok');
  assert.equal(events.at(-1), 'source_recovered');
});
