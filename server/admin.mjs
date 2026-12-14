// Routes for admin sign-in (/api/auth/…) and the admin area's API (/api/admin/…).
import { body, json } from './http.mjs';
/** @import { IncomingMessage, ServerResponse } from 'node:http' */
/** @import { ApiKeys } from './api-keys.mjs' */
/** @import { Audit } from './audit.mjs' */
/** @import { Auth } from './auth.mjs' */
/** @import { Database } from './db.mjs' */
/** @import { AdminSession } from '../src/types.ts' */

export const adminRoutes = [
  '/api/auth/login',
  '/api/auth/callback',
  '/api/auth/session',
  '/api/auth/logout',
  '/api/admin/keys',
  '/api/admin/keys/revoke',
  '/api/admin/usage',
  '/api/admin/audit',
];

/**
 * @param {object} options
 * @param {Auth} options.auth
 * @param {ApiKeys} options.apiKeys
 * @param {Audit} options.audit
 * @param {Database} options.db
 * @param {(req: IncomingMessage, res: ServerResponse) => boolean} options.rateLimit Per visitor, for everyone but signed-in admins.
 */
export function createAdmin({ auth, apiKeys, audit, db, rateLimit }) {
  /**
   * @param {IncomingMessage} req
   * @param {ServerResponse} res
   * @param {URL} url
   */
  return async function admin(req, res, url) {
    const route = `${req.method} ${url.pathname}`;
    if (route === 'GET /api/auth/login' || route === 'GET /api/auth/callback') {
      if (rateLimit(req, res)) return;
      return route.endsWith('login') ? auth.startSignIn(res) : auth.finishSignIn(req, res, url);
    }

    const email = await auth.admin(req);
    if (!email && rateLimit(req, res)) return;
    if (route === 'GET /api/auth/session') {
      /** @type {AdminSession} */
      const session = { signInReady: auth.ready, email, storage: db.kind };
      return json(res, 200, session);
    }
    if (!adminRoutes.includes(url.pathname)) return json(res, 404, { error: 'Endpoint not found.' });
    if (!email) return json(res, 401, { error: 'Please sign in.' });
    if (req.method === 'POST' && !auth.sameOrigin(req)) {
      return json(res, 403, { error: 'This request must come from the admin page.' });
    }

    if (route === 'POST /api/auth/logout') return auth.signOut(req, res, email);
    if (route === 'GET /api/admin/keys') return json(res, 200, { keys: await apiKeys.list() });
    if (route === 'POST /api/admin/keys') {
      const input = await body(req);
      const { key, secret } = await apiKeys.create({ ...input, createdBy: email });
      await audit.record(email, 'key_created', `key ${key.id} (${key.name})`);
      return json(res, 201, { key, secret });
    }
    if (route === 'POST /api/admin/keys/revoke') {
      const key = await apiKeys.revoke((await body(req)).id);
      if (!key) return json(res, 404, { error: 'That key does not exist or was already revoked.' });
      await audit.record(email, 'key_revoked', `key ${key.id} (${key.name})`);
      return json(res, 200, { key });
    }
    if (route === 'GET /api/admin/usage') return json(res, 200, { usage: await apiKeys.usage() });
    if (route === 'GET /api/admin/audit') return json(res, 200, { entries: await audit.recent() });
    return json(res, 405, { error: 'Method not allowed.' });
  };
}
