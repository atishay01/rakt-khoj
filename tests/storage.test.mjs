import assert from 'node:assert/strict';
import test from 'node:test';
import { localDatabase, openDatabase, prepared, tursoDatabase } from '../server/db.mjs';
import { createLog } from '../server/log.mjs';

test('the Turso client sends one pipeline with typed values and reads the rows back', async () => {
  const sent = [];
  const db = tursoDatabase({
    url: 'libsql://rakt-khoj-team.turso.io/',
    token: 'secret-token',
    request: async (url, init) => {
      sent.push({ url, init, body: JSON.parse(init.body) });
      return Response.json({
        results: [
          {
            type: 'ok',
            response: {
              type: 'execute',
              result: {
                cols: [{ name: 'id' }, { name: 'name' }, { name: 'gone' }, { name: 'ratio' }],
                rows: [
                  [
                    { type: 'integer', value: '7' },
                    { type: 'text', value: 'Key' },
                    { type: 'null' },
                    { type: 'float', value: 0.5 },
                  ],
                ],
              },
            },
          },
          { type: 'ok', response: { type: 'close' } },
        ],
      });
    },
  });
  const rows = await db.query('SELECT ? , ?, ?, ?', [7, 'Key', null, 0.5]);
  assert.deepEqual(rows, [{ id: 7, name: 'Key', gone: null, ratio: 0.5 }]);
  assert.equal(sent[0].url, 'https://rakt-khoj-team.turso.io/v2/pipeline');
  assert.equal(sent[0].init.headers.Authorization, 'Bearer secret-token');
  assert.deepEqual(sent[0].body.requests, [
    {
      type: 'execute',
      stmt: {
        sql: 'SELECT ? , ?, ?, ?',
        args: [
          { type: 'integer', value: '7' },
          { type: 'text', value: 'Key' },
          { type: 'null' },
          { type: 'float', value: 0.5 },
        ],
      },
    },
    { type: 'close' },
  ]);
});

test('a storage failure is a 503 with a safe message, and is retried on the next call', async () => {
  const lines = [];
  let fail = true;
  const raw = localDatabase();
  const flaky = {
    ...raw,
    batch: async (statements) => {
      if (fail) throw new Error('Turso answered 500');
      return raw.batch(statements);
    },
  };
  const db = prepared(flaky, { log: createLog((line) => lines.push(line)) });
  await assert.rejects(db.query('SELECT 1 AS one'), { status: 503, message: /Storage is unavailable/ });
  assert.equal(JSON.parse(lines[0]).event, 'database_error');
  fail = false;
  assert.deepEqual(
    { ...(await db.query('SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = ?', ['table']))[0] },
    {
      tables: 4,
    },
  );
});

test('old sessions, usage and audit entries are removed at start-up', async () => {
  const raw = localDatabase();
  const log = () => {};
  const now = Date.parse('2026-12-07T00:00:00Z');
  await prepared(raw, { log, now: () => now }).query('SELECT 1');
  await raw.batch([
    { sql: 'INSERT INTO sessions VALUES (?, ?, ?, ?)', args: ['old', 'a@b.c', 0, now - 1] },
    { sql: 'INSERT INTO sessions VALUES (?, ?, ?, ?)', args: ['new', 'a@b.c', 0, now + 1000] },
    { sql: 'INSERT INTO api_usage VALUES (?, ?, ?)', args: [1, '2026-08-01', 5] },
    { sql: 'INSERT INTO api_usage VALUES (?, ?, ?)', args: [1, '2026-12-01', 5] },
    { sql: 'INSERT INTO audit_log (at, action) VALUES (?, ?)', args: [now - 400 * 86400000, 'signed_in'] },
    { sql: 'INSERT INTO audit_log (at, action) VALUES (?, ?)', args: [now - 86400000, 'signed_in'] },
  ]);
  await prepared(raw, { log, now: () => now }).query('SELECT 1');
  const [counts] = await raw.query(
    'SELECT (SELECT COUNT(*) FROM sessions) AS sessions, (SELECT COUNT(*) FROM api_usage) AS usage, (SELECT COUNT(*) FROM audit_log) AS audit',
  );
  assert.deepEqual({ ...counts }, { sessions: 1, usage: 1, audit: 1 });
});

test('DATABASE_URL chooses Turso, a local file or memory', () => {
  assert.equal(openDatabase({ DATABASE_URL: 'libsql://x.turso.io', DATABASE_TOKEN: 't' }).kind, 'turso');
  assert.equal(openDatabase({}).kind, 'memory');
});
