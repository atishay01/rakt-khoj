// Who did what in the admin area. Entries name the admin and the API key involved, nothing else:
// never dictation, search filters, visitor addresses, patient details or key secrets.
/** @import { Database } from './db.mjs' */
/** @import { AuditAction, AuditEntry } from '../src/types.ts' */

/**
 * @param {Database} db
 * @param {() => number} [now]
 */
export function createAudit(db, now = Date.now) {
  return {
    /**
     * @param {string | null} actor The admin's email, or null when nobody is signed in.
     * @param {AuditAction} action
     * @param {string | null} [target] For example "key 3 (Hospital app)".
     */
    async record(actor, action, target = null) {
      await db.query('INSERT INTO audit_log (at, actor, action, target) VALUES (?, ?, ?, ?)', [
        now(),
        actor,
        action,
        target,
      ]);
    },
    /** @returns {Promise<AuditEntry[]>} */
    async recent(limit = 200) {
      const rows = await db.query('SELECT id, at, actor, action, target FROM audit_log ORDER BY id DESC LIMIT ?', [
        limit,
      ]);
      return rows.map((row) => ({
        id: Number(row.id),
        at: new Date(Number(row.at)).toISOString(),
        actor: /** @type {string | null} */ (row.actor),
        action: /** @type {AuditAction} */ (row.action),
        target: /** @type {string | null} */ (row.target),
      }));
    },
  };
}

/** @typedef {ReturnType<typeof createAudit>} Audit */
