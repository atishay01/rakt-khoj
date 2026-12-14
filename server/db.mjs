// Storage for admin sessions, API keys, API usage and the audit log. Never for dictation, search
// filters, visitor addresses or patient details.
//
// DATABASE_URL picks where it lives:
//   libsql://… or https://…  a Turso database, reached over HTTPS with DATABASE_TOKEN (production)
//   file:path                a SQLite file through Node's built-in node:sqlite (local development)
//   unset                    memory only: everything is lost when the server stops
// Both speak SQLite, so the same SQL runs everywhere and the server needs no database package.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { httpError } from './http.mjs';
/** @import { Log } from './log.mjs' */
/** @import { Storage } from '../src/types.ts' */

/** @typedef {string | number | null} Value */
/** @typedef {{ sql: string, args?: Value[] }} Statement */
/** @typedef {Record<string, Value>} Row */
/**
 * @typedef {object} Database
 * @property {Storage} kind
 * @property {(sql: string, args?: Value[]) => Promise<Row[]>} query
 * @property {(statements: Statement[]) => Promise<Row[][]>} batch Runs in order, but not as one transaction.
 * @property {() => void} close
 */
/** @typedef {(url: string, init: RequestInit) => Promise<Response>} Request */

const day = 86400000;
const schema = [
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS api_keys (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    daily_limit INTEGER NOT NULL,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    revoked_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS api_usage (
    key_id INTEGER NOT NULL,
    day TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (key_id, day)
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY,
    at INTEGER NOT NULL,
    actor TEXT,
    action TEXT NOT NULL,
    target TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS audit_log_at ON audit_log (at)',
];

/**
 * A SQLite database in this process: a file, or memory when path is ':memory:'.
 * @param {string} path
 * @returns {Database}
 */
export function localDatabase(path = ':memory:') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  /** @param {Statement} statement */
  const run = ({ sql, args = [] }) => /** @type {Row[]} */ (db.prepare(sql).all(...args));
  return {
    kind: path === ':memory:' ? 'memory' : 'file',
    query: async (sql, args) => run({ sql, args }),
    batch: async (statements) => statements.map(run),
    close: () => db.close(),
  };
}

/** @param {Value} value */
function hranaValue(value) {
  if (value === null) return { type: 'null' };
  if (typeof value === 'number')
    return Number.isInteger(value) ? { type: 'integer', value: String(value) } : { type: 'float', value };
  return { type: 'text', value };
}

/**
 * A Turso (libSQL) database over its HTTP API: https://docs.turso.tech/sdk/http/reference
 * @param {object} options
 * @param {string} options.url libsql://… or https://…
 * @param {string} options.token
 * @param {Request} [options.request]
 * @returns {Database}
 */
export function tursoDatabase({ url, token, request = fetch }) {
  const endpoint = `${url.replace(/^libsql:\/\//, 'https://').replace(/\/+$/, '')}/v2/pipeline`;
  /** @param {Statement[]} statements */
  async function batch(statements) {
    const response = await request(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          ...statements.map(({ sql, args = [] }) => ({ type: 'execute', stmt: { sql, args: args.map(hranaValue) } })),
          { type: 'close' },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Turso answered ${response.status}`);
    const { results } = await response.json();
    return statements.map((_, index) => {
      const item = results?.[index];
      if (item?.type !== 'ok') throw new Error(`Turso statement failed: ${item?.error?.code || 'no result'}`);
      const { cols, rows } = item.response.result;
      return rows.map((/** @type {any[]} */ row) =>
        Object.fromEntries(
          row.map((cell, column) => [
            cols[column].name,
            cell.type === 'null' ? null : cell.type === 'integer' ? Number(cell.value) : cell.value,
          ]),
        ),
      );
    });
  }
  return {
    kind: 'turso',
    query: async (sql, args) => (await batch([{ sql, args }]))[0],
    batch,
    close: () => {},
  };
}

/**
 * The database the environment asks for. createApp passes it through prepared().
 * @param {NodeJS.ProcessEnv} env
 * @param {{ request?: Request }} [options]
 * @returns {Database}
 */
export function openDatabase(env, { request } = {}) {
  const url = env.DATABASE_URL || '';
  return /^(libsql|https?):\/\//.test(url)
    ? tursoDatabase({ url, token: env.DATABASE_TOKEN || '', request })
    : localDatabase(url.startsWith('file:') ? url.slice(5) : ':memory:');
}

/**
 * The database with its tables created on first use and old rows removed. Failures become a 503 with
 * a safe message; the log gets the reason without any values.
 * @param {Database} raw
 * @param {{ log: Log, now?: () => number }} options
 * @returns {Database}
 */
export function prepared(raw, { log, now = Date.now }) {
  /** @type {Promise<unknown> | null} */
  let ready = null;
  /**
   * @template T
   * @param {() => Promise<T>} work
   */
  async function guarded(work) {
    try {
      ready ??= raw
        .batch([
          ...schema.map((sql) => ({ sql })),
          // Old rows go at start-up: expired sessions, usage after 90 days, audit entries after a year.
          { sql: 'DELETE FROM sessions WHERE expires_at < ?', args: [now()] },
          { sql: 'DELETE FROM api_usage WHERE day < ?', args: [new Date(now() - 90 * day).toISOString().slice(0, 10)] },
          { sql: 'DELETE FROM audit_log WHERE at < ?', args: [now() - 365 * day] },
        ])
        .catch((error) => {
          ready = null;
          throw error;
        });
      await ready;
      return await work();
    } catch (caught) {
      // SQLite's messages name tables and columns, never the bound values.
      const error = /** @type {Error} */ (caught);
      log('warn', 'database_error', { kind: raw.kind, name: error.name, reason: error.message.slice(0, 160) });
      throw httpError(503, 'Storage is unavailable. Please try again shortly.');
    }
  }
  return {
    kind: raw.kind,
    query: (sql, args) => guarded(() => raw.query(sql, args)),
    batch: (statements) => guarded(() => raw.batch(statements)),
    close: () => raw.close(),
  };
}
