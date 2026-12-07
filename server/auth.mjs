// Admin sign-in with Google (OpenID Connect, authorization code flow with PKCE) and admin sessions.
// Only addresses listed in ADMIN_EMAILS get in. Visitors never sign in: search stays anonymous.
//
// Needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ADMIN_EMAILS and PUBLIC_URL, the site's own address,
// from which Google's redirect URI <PUBLIC_URL>/api/auth/callback is made.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from './http.mjs';
/** @import { IncomingMessage, ServerResponse } from 'node:http' */
/** @import { Audit } from './audit.mjs' */
/** @import { Database, Request } from './db.mjs' */
/** @import { Log } from './log.mjs' */

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const sessionHours = 12;

const token = () => randomBytes(32).toString('base64url');
/** @param {string} value */
const sha256 = (value) => createHash('sha256').update(value).digest();
/** @param {string} a @param {string} b */
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * @param {object} options
 * @param {NodeJS.ProcessEnv} options.env
 * @param {Database} options.db
 * @param {Audit} options.audit
 * @param {Log} options.log
 * @param {Request} [options.request]
 * @param {() => number} [options.now]
 */
export function createAuth({ env, db, audit, log, request = fetch, now = Date.now }) {
  const clientId = env.GOOGLE_CLIENT_ID || '';
  const clientSecret = env.GOOGLE_CLIENT_SECRET || '';
  const admins = new Set(
    String(env.ADMIN_EMAILS || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
  const publicUrl = String(env.PUBLIC_URL || '').replace(/\/+$/, '');
  const ready = Boolean(clientId && clientSecret && admins.size && /^https?:\/\/[^/]+$/.test(publicUrl));
  const origin = ready ? new URL(publicUrl).origin : null;
  const secure = publicUrl.startsWith('https:');
  // __Host- cookies must be Secure, so plain http (local development) uses the bare names.
  const sessionCookie = `${secure ? '__Host-' : ''}rk_session`;
  const flowCookie = `${secure ? '__Host-' : ''}rk_signin`;
  const redirectUri = `${publicUrl}/api/auth/callback`;

  /** @param {string} name @param {string} value @param {number} seconds */
  const cookie = (name, value, seconds) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
  /** @param {ServerResponse} res @param {string} location @param {string[]} [setCookies] */
  const redirect = (res, location, setCookies = []) => {
    res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', 'Set-Cookie': setCookies });
    res.end();
  };

  /**
   * The ID token's claims. It came straight from Google's token endpoint over TLS, which OpenID Connect
   * Core 3.1.3.7 accepts in place of checking its signature; the claims are still checked.
   * @param {string} idToken
   * @param {string} nonce
   */
  function verifiedEmail(idToken, nonce) {
    const claims = JSON.parse(Buffer.from(String(idToken).split('.')[1] || '', 'base64url').toString());
    const valid =
      ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) &&
      claims.aud === clientId &&
      Number(claims.exp) * 1000 > now() &&
      typeof claims.nonce === 'string' &&
      same(claims.nonce, nonce) &&
      claims.email_verified === true &&
      typeof claims.email === 'string';
    return valid ? claims.email.toLowerCase() : null;
  }

  return {
    ready,

    /** @param {ServerResponse} res */
    startSignIn(res) {
      if (!ready) return redirect(res, '/admin/?error=setup');
      const state = token();
      const verifier = token();
      const nonce = token();
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email',
        state,
        nonce,
        code_challenge: sha256(verifier).toString('base64url'),
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
      redirect(res, `${GOOGLE_AUTH}?${params}`, [cookie(flowCookie, `${state}.${verifier}.${nonce}`, 600)]);
    },

    /**
     * Google sends the admin back here. Every outcome ends on the admin page.
     * @param {IncomingMessage} req
     * @param {ServerResponse} res
     * @param {URL} url
     */
    async finishSignIn(req, res, url) {
      const clear = cookie(flowCookie, '', 0);
      /** @param {string} error @param {string} [reason] */
      const fail = (error, reason) => {
        if (reason) log('warn', 'sign_in_failed', { reason });
        redirect(res, `/admin/?error=${error}`, [clear]);
      };
      if (!ready) return fail('setup');
      const [state, verifier, nonce] = (cookies(req)[flowCookie] || '').split('.');
      const returned = url.searchParams.get('state') || '';
      if (!state || !verifier || !nonce || !same(state, returned)) return fail('expired');
      if (url.searchParams.has('error') || !url.searchParams.get('code')) return fail('cancelled');

      let email;
      try {
        const response = await request(GOOGLE_TOKEN, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code: /** @type {string} */ (url.searchParams.get('code')),
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
            code_verifier: verifier,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) return fail('failed', `google_${response.status}`);
        email = verifiedEmail((await response.json()).id_token, nonce);
      } catch (error) {
        return fail('failed', /** @type {Error} */ (error).name);
      }
      if (!email) return fail('failed', 'invalid_token');
      // Someone else's address is not kept, only that a refusal happened.
      if (!admins.has(email)) {
        await audit.record(null, 'sign_in_refused');
        return fail('not-allowed');
      }

      const session = token();
      await db.query('INSERT INTO sessions (token_hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)', [
        sha256(session).toString('hex'),
        email,
        now(),
        now() + sessionHours * 3600000,
      ]);
      await audit.record(email, 'signed_in');
      redirect(res, '/admin/', [clear, cookie(sessionCookie, session, sessionHours * 3600)]);
    },

    /**
     * The signed-in admin's email, or null. Removing an address from ADMIN_EMAILS ends its sessions.
     * @param {IncomingMessage} req
     */
    async admin(req) {
      const session = cookies(req)[sessionCookie];
      if (!ready || !session || session.length > 100) return null;
      const [row] = await db.query('SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?', [
        sha256(session).toString('hex'),
        now(),
      ]);
      const email = row ? String(row.email) : null;
      return email && admins.has(email) ? email : null;
    },

    /**
     * @param {IncomingMessage} req
     * @param {ServerResponse} res
     * @param {string} email
     */
    async signOut(req, res, email) {
      const session = cookies(req)[sessionCookie] || '';
      await db.query('DELETE FROM sessions WHERE token_hash = ?', [sha256(session).toString('hex')]);
      await audit.record(email, 'signed_out');
      res.writeHead(204, { 'Set-Cookie': cookie(sessionCookie, '', 0), 'Cache-Control': 'no-store' });
      res.end();
    },

    /**
     * Whether a request that changes something came from the site's own pages. With SameSite cookies
     * this stops other sites from acting for a signed-in admin.
     * @param {IncomingMessage} req
     */
    sameOrigin: (req) => Boolean(origin) && req.headers.origin === origin,
  };
}

/** @typedef {ReturnType<typeof createAuth>} Auth */
