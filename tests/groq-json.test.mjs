import assert from 'node:assert/strict';
import test from 'node:test';
import { groqPatch } from '../server/groq-json.mjs';

const options = {
  model: 'openai/gpt-oss-120b',
  key: 'test-key',
  messages: [],
  properties: { group: { type: ['string', 'null'], enum: ['O+Ve', null] } },
};
const validationError = () => Response.json({ error: { code: 'json_validate_failed' } }, { status: 400 });
const completion = (value) => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });

test('Groq JSON validation error retries once with JSON mode', async () => {
  const formats = [];
  const patch = await groqPatch({
    ...options,
    request: async (_, { body }) => {
      formats.push(JSON.parse(body).response_format.type);
      return formats.length === 1 ? validationError() : completion({ group: 'O+Ve' });
    },
  });
  assert.deepEqual(formats, ['json_schema', 'json_object']);
  assert.deepEqual(patch, { group: 'O+Ve' });
});

test('fallback rejects an invalid blood group and does not retry indefinitely', async () => {
  let calls = 0;
  await assert.rejects(
    groqPatch({
      ...options,
      request: async () => {
        calls += 1;
        return calls === 1 ? validationError() : completion({ group: 'unknown' });
      },
    }),
    { status: 502 },
  );
  assert.equal(calls, 2);
});

test('Groq rate limits are surfaced without a second request', async () => {
  let calls = 0;
  await assert.rejects(
    groqPatch({
      ...options,
      request: async () => {
        calls += 1;
        return Response.json({}, { status: 429 });
      },
    }),
    { status: 429 },
  );
  assert.equal(calls, 1);
});

test('a dropped connection or Groq server error is retried once', async () => {
  for (const first of [
    () => {
      throw new TypeError('fetch failed');
    },
    () => Response.json({}, { status: 503 }),
  ]) {
    let calls = 0;
    const patch = await groqPatch({
      ...options,
      retryDelay: 0,
      request: async () => (++calls === 1 ? first() : completion({ group: 'O+Ve' })),
    });
    assert.deepEqual(patch, { group: 'O+Ve' });
    assert.equal(calls, 2);
  }
  let calls = 0;
  await assert.rejects(
    groqPatch({
      ...options,
      retryDelay: 0,
      request: async () => {
        calls += 1;
        return Response.json({}, { status: 503 });
      },
    }),
    { status: 502 },
  );
  assert.equal(calls, 2);
});
