// Keys for the public API. Only a SHA-256 hash of each key is stored: the key itself is shown once,
// when it is made, and must never be logged or put in a URL.
import { createHash, randomBytes } from 'node:crypto';
import { httpError } from './http.mjs';
/** @import { Database, Row } from './db.mjs' */
/** @import { ApiKey, UsageDay } from '../src/types.ts' */

const minute = 60000;
export const perMinute = 60;
const keyPattern = /^rk_[A-Za-z0-9_-]{32}$/;

/** @param {string} secret */
const hash = (secret) => createHash('sha256').update(secret).digest('hex');
/** @param {number} time */
const utcDay = (time) => new Date(time).toISOString().slice(0, 10);
/** @param {unknown} time */
const iso = (time) => (time == null ? null : new Date(Number(time)).toISOString());

/** @param {Row} row @returns {ApiKey} */
const apiKey = (row) => ({
  id: Number(row.id),
  name: String(row.name),
  prefix: String(row.prefix),
  dailyLimit: Number(row.daily_limit),
  createdBy: String(row.created_by),
  createdAt: /** @type {string} */ (iso(row.created_at)),
  revokedAt: iso(row.revoked_at),
  usedToday: Number(row.used_today || 0),
  lastUsed: row.last_used == null ? null : String(row.last_used),
});

/**
 * @param {Database} db
 * @param {{ now?: () => number }} [options]
 */
export function createApiKeys(db, { now = Date.now } = {}) {
  // Keys seen in the last minute, so most API calls need one database round trip instead of two.
  /** @type {Map<string, { key: { id: number, name: string, dailyLimit: number }, until: number }>} */
  const known = new Map();
  /** @type {Map<number, { start: number, count: number }>} */
  const minutes = new Map();

  /** @param {number} id */
  async function find(id) {
    const rows = await db.query(
      `SELECT k.*, (SELECT count FROM api_usage WHERE key_id = k.id AND day = ?) AS used_today,
        (SELECT MAX(day) FROM api_usage WHERE key_id = k.id) AS last_used
      FROM api_keys k WHERE k.id = ?`,
      [utcDay(now()), id],
    );
    return rows[0] ? apiKey(rows[0]) : null;
  }

  return {
    /**
     * @param {{ name: unknown, dailyLimit: unknown, createdBy: string }} input
     * @returns {Promise<{ key: ApiKey, secret: string }>}
     */
    async create({ name, dailyLimit, createdBy }) {
      const label = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
      if (!label || label.length > 60 || /[\p{Cc}]/u.test(label))
        throw httpError(400, 'Give the key a name of up to 60 characters.');
      const limit = dailyLimit == null || dailyLimit === '' ? 1000 : Number(dailyLimit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100000)
        throw httpError(400, 'The daily limit must be a whole number from 1 to 100,000.');
      const secret = `rk_${randomBytes(24).toString('base64url')}`;
      const [row] = await db.query(
        `INSERT INTO api_keys (name, prefix, key_hash, daily_limit, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
        [label, secret.slice(0, 10), hash(secret), limit, createdBy, now()],
      );
      return { key: /** @type {ApiKey} */ (await find(Number(row.id))), secret };
    },

    /** @returns {Promise<ApiKey[]>} */
    async list() {
      const rows = await db.query(
        `SELECT k.*, (SELECT count FROM api_usage WHERE key_id = k.id AND day = ?) AS used_today,
          (SELECT MAX(day) FROM api_usage WHERE key_id = k.id) AS last_used
        FROM api_keys k ORDER BY k.id DESC`,
        [utcDay(now())],
      );
      return rows.map(apiKey);
    },

    /**
     * @param {unknown} id
     * @returns {Promise<ApiKey | null>} The key, or null when there is no such key in use.
     */
    async revoke(id) {
      if (!Number.isInteger(id)) throw httpError(400, 'Choose a key to revoke.');
      const rows = await db.query(
        'UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL RETURNING id',
        [now(), /** @type {number} */ (id)],
      );
      known.clear();
      return rows.length ? find(/** @type {number} */ (id)) : null;
    },

    /**
     * The key in use with this secret, or null.
     * @param {string} secret
     */
    async authenticate(secret) {
      if (!keyPattern.test(secret)) return null;
      const keyHash = hash(secret);
      const cached = known.get(keyHash);
      if (cached && cached.until > now()) return cached.key;
      const [row] = await db.query(
        'SELECT id, name, daily_limit FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL',
        [keyHash],
      );
      if (!row) return null;
      const key = { id: Number(row.id), name: String(row.name), dailyLimit: Number(row.daily_limit) };
      if (known.size > 1000) known.clear();
      known.set(keyHash, { key, until: now() + minute });
      return key;
    },

    /**
     * Counts one call. Returns how many seconds to wait when the key is over a limit, else 0.
     * Refused calls are not counted, so a day's count never passes the key's limit.
     * @param {{ id: number, dailyLimit: number }} key
     */
    async use(key) {
      const time = now();
      const bucket = minutes.get(key.id);
      if (!bucket || time - bucket.start >= minute) minutes.set(key.id, { start: time, count: 1 });
      else if (++bucket.count > perMinute) return Math.ceil((bucket.start + minute - time) / 1000);
      const counted = await db.query(
        `INSERT INTO api_usage (key_id, day, count) VALUES (?, ?, 1)
        ON CONFLICT (key_id, day) DO UPDATE SET count = count + 1 WHERE count < ?
        RETURNING count`,
        [key.id, utcDay(time), key.dailyLimit],
      );
      if (counted.length) return 0;
      const midnight = Date.parse(`${utcDay(time)}T00:00:00Z`) + 86400000;
      return Math.ceil((midnight - time) / 1000);
    },

    /**
     * Calls per key per day, newest first.
     * @returns {Promise<UsageDay[]>}
     */
    async usage(days = 14) {
      const rows = await db.query(
        'SELECT key_id, day, count FROM api_usage WHERE day >= ? ORDER BY day DESC, key_id DESC',
        [utcDay(now() - (days - 1) * 86400000)],
      );
      return rows.map((row) => ({ keyId: Number(row.key_id), day: String(row.day), count: Number(row.count) }));
    },
  };
}

/** @typedef {ReturnType<typeof createApiKeys>} ApiKeys */
