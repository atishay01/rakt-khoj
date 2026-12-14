import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../server/app.mjs';
import { localDatabase } from '../server/db.mjs';
import { createLog } from '../server/log.mjs';
import { createUpstream } from '../server/upstream.mjs';

const site = 'http://admin.test';
const env = {
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  ADMIN_EMAILS: 'Admin@Example.org, second@example.org',
  PUBLIC_URL: site,
};
const stockForm = () =>
  Response.json({ data: [['1', 'Form Centre<br/>Sector 12', 'Govt.', '<p>Available, O+Ve:3</p>', '']] });
const idToken = (claims) => `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;

async function start(t, { appEnv = env, eraktkosh = async () => stockForm(), now = Date.now } = {}) {
  const lines = [];
  const log = createLog((line) => lines.push(line));
  const raw = localDatabase();
  const google = { claims: {}, calls: [] };
  const request = async (url, init) => {
    google.calls.push({ url, body: String(init.body) });
    return Response.json({ id_token: idToken(google.claims) });
  };
  const server = createApp({
    env: appEnv,
    log,
    db: raw,
    request,
    upstream: createUpstream({ request: eraktkosh, log, retryDelay: 0, now }),
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  async function signIn(email = 'admin@example.org', claims = {}) {
    const login = await fetch(`${base}/api/auth/login`, { redirect: 'manual' });
    const google_ = new URL(login.headers.get('location'));
    const flow = login.headers.getSetCookie()[0].split(';')[0];
    google.claims = {
      iss: 'https://accounts.google.com',
      aud: 'client-id',
      exp: Date.now() / 1000 + 600,
      nonce: google_.searchParams.get('nonce'),
      email,
      email_verified: true,
      ...claims,
    };
    const state = claims.state ?? google_.searchParams.get('state');
    const callback = await fetch(`${base}/api/auth/callback?state=${state}&code=the-code`, {
      redirect: 'manual',
      headers: { cookie: flow },
    });
    const session = callback.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith('rk_session=') && !/Max-Age=0/.test(cookie));
    return { login, google: google_, to: callback.headers.get('location'), cookie: session?.split(';')[0] };
  }

  const call = async (path, { cookie, method = 'GET', data, origin = site, key } = {}) => {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (data) headers['content-type'] = 'application/json';
    if (method === 'POST') headers.origin = origin;
    if (key) headers.authorization = `Bearer ${key}`;
    const response = await fetch(`${base}${path}`, { method, headers, body: data && JSON.stringify(data) });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  };
  return { base, lines, raw, google, signIn, call };
}

test('Google sign-in lets in listed admins only, and keeps no address of anyone else', async (t) => {
  const { signIn, call, google, raw } = await start(t);

  const refused = await signIn('stranger@example.org');
  assert.equal(refused.to, '/admin/?error=not-allowed');
  assert.equal(refused.cookie, undefined);
  const params = refused.google.searchParams;
  assert.equal(refused.google.origin + refused.google.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(params.get('redirect_uri'), `${site}/api/auth/callback`);
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.match(refused.login.headers.getSetCookie()[0], /HttpOnly; SameSite=Lax; Max-Age=600/);
  assert.match(google.calls[0].body, /code_verifier=/);

  assert.equal((await signIn('admin@example.org', { email_verified: false })).to, '/admin/?error=failed');
  assert.equal((await signIn('admin@example.org', { aud: 'another-app' })).to, '/admin/?error=failed');
  assert.equal((await signIn('admin@example.org', { nonce: 'replayed' })).to, '/admin/?error=failed');
  assert.equal((await signIn('admin@example.org', { state: 'forged' })).to, '/admin/?error=expired');

  const { to, cookie } = await signIn('ADMIN@example.org');
  assert.equal(to, '/admin/');
  assert.ok(cookie);
  const session = await call('/api/auth/session', { cookie });
  assert.deepEqual(session.body, { signInReady: true, email: 'admin@example.org', storage: 'memory' });
  assert.equal((await call('/api/auth/session')).body.email, null);

  const stored = JSON.stringify(await raw.query('SELECT * FROM sessions'));
  assert.doesNotMatch(stored, /stranger/);
  assert.doesNotMatch(stored, new RegExp(cookie.split('=')[1]));

  assert.equal(
    (await call('/api/auth/logout', { method: 'POST', cookie, origin: 'https://evil.example' })).status,
    403,
  );
  assert.equal((await call('/api/auth/logout', { method: 'POST', cookie })).status, 204);
  assert.equal((await call('/api/auth/session', { cookie })).body.email, null);

  const audit = (await raw.query('SELECT actor, action FROM audit_log ORDER BY id')).map((row) => ({ ...row }));
  assert.deepEqual(audit, [
    { actor: null, action: 'sign_in_refused' },
    { actor: 'admin@example.org', action: 'signed_in' },
    { actor: 'admin@example.org', action: 'signed_out' },
  ]);
});

test('without the Google settings the admin page says so and nobody can sign in', async (t) => {
  const { base, call } = await start(t, { appEnv: { ADMIN_EMAILS: 'admin@example.org' } });
  assert.deepEqual((await call('/api/auth/session')).body, { signInReady: false, email: null, storage: 'memory' });
  const login = await fetch(`${base}/api/auth/login`, { redirect: 'manual' });
  assert.equal(login.headers.get('location'), '/admin/?error=setup');
  assert.equal((await call('/api/admin/keys')).status, 401);
});

test('admins issue and revoke API keys, and the key is shown once and never stored or logged', async (t) => {
  const { signIn, call, raw, lines } = await start(t);
  assert.equal((await call('/api/admin/keys')).status, 401);
  const { cookie } = await signIn();

  assert.equal((await call('/api/admin/keys', { method: 'POST', cookie, data: { name: '' } })).status, 400);
  assert.equal(
    (await call('/api/admin/keys', { method: 'POST', cookie, data: { name: 'x', dailyLimit: 0 } })).status,
    400,
  );
  assert.equal(
    (await call('/api/admin/keys', { method: 'POST', cookie, origin: 'https://evil.example', data: { name: 'x' } }))
      .status,
    403,
  );
  const made = await call('/api/admin/keys', {
    method: 'POST',
    cookie,
    data: { name: ' Hospital  app ', dailyLimit: 2 },
  });
  assert.equal(made.status, 201);
  const { key, secret } = made.body;
  assert.match(secret, /^rk_[\w-]{32}$/);
  assert.equal(key.name, 'Hospital app');
  assert.equal(key.prefix, secret.slice(0, 10));
  assert.equal(key.dailyLimit, 2);
  assert.equal(key.createdBy, 'admin@example.org');

  const listed = await call('/api/admin/keys', { cookie });
  assert.equal(listed.body.keys.length, 1);
  assert.doesNotMatch(JSON.stringify(listed.body), new RegExp(secret));

  const stock = '/api/v1/stock?state=chandigarh&district=Chandigarh&group=O%2B&component=packed%20red%20blood%20cells';
  const first = await call(stock, { key: secret });
  assert.equal(first.status, 200);
  assert.deepEqual(
    first.body.data.map((centre) => [centre.name, centre.stock]),
    [['Form Centre', 3]],
  );
  assert.equal(first.body.meta.query.group, 'O+Ve');
  assert.equal(first.body.meta.stale, false);
  assert.match(first.body.meta.notice, /Not affiliated with e-RaktKosh/);
  assert.equal((await call('/api/v1/catalog', { key: secret })).status, 200);
  const limited = await call(stock, { key: secret });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 60);
  assert.equal((await call('/api/admin/keys', { cookie })).body.keys[0].usedToday, 2);
  assert.equal((await call('/api/admin/usage', { cookie })).body.usage[0].count, 2);

  assert.equal((await call('/api/admin/keys/revoke', { method: 'POST', cookie, data: { id: key.id } })).status, 200);
  assert.equal((await call('/api/admin/keys/revoke', { method: 'POST', cookie, data: { id: key.id } })).status, 404);
  assert.equal((await call('/api/v1/catalog', { key: secret })).status, 401);
  assert.ok((await call('/api/admin/keys', { cookie })).body.keys[0].revokedAt);

  const audit = await call('/api/admin/audit', { cookie });
  assert.deepEqual(
    audit.body.entries.map((entry) => [entry.action, entry.target]),
    [
      ['key_revoked', `key ${key.id} (Hospital app)`],
      ['key_created', `key ${key.id} (Hospital app)`],
      ['signed_in', null],
    ],
  );
  const everything = JSON.stringify(await raw.query('SELECT * FROM api_keys')) + lines.join('\n');
  assert.doesNotMatch(everything, new RegExp(secret));
  assert.doesNotMatch(lines.join('\n'), /Chandigarh|O\+Ve|admin@example/);
});

test('the public API checks its key and filters, explains mistakes and labels old answers', async (t) => {
  let down = false;
  let clock = Date.now();
  const { signIn, call, base } = await start(t, {
    now: () => clock,
    eraktkosh: async (url) =>
      down
        ? new Response('', { status: 503 })
        : url.includes('bloodbanks')
          ? Response.json([{ hospitalCode: 1, hospitalName: 'Example Centre', mobileNo: '1722501166' }])
          : stockForm(),
  });
  const { cookie } = await signIn();
  const { secret } = (await call('/api/admin/keys', { method: 'POST', cookie, data: { name: 'Tester' } })).body;

  const missing = await call('/api/v1/stock?state=Chandigarh');
  assert.equal(missing.status, 401);
  assert.equal(missing.headers.get('www-authenticate'), 'Bearer');
  assert.equal(missing.headers.get('access-control-allow-origin'), '*');
  assert.equal((await call('/api/v1/catalog', { key: 'rk_not-a-real-key-not-a-real-key-x' })).status, 401);
  const viaHeader = await fetch(`${base}/api/v1/catalog`, { headers: { 'x-api-key': secret } });
  assert.equal(viaHeader.status, 200);
  const catalog = await viaHeader.json();
  assert.ok(catalog.data.states.find((state) => state.name === 'Chandigarh').districts.includes('Chandigarh'));
  assert.ok(catalog.data.groups.includes('AB-Ve'));

  const ask = (query) => call(`/api/v1/${query}`, { key: secret });
  const needs = await ask('stock?state=Chandigarh&district=Chandigarh');
  assert.equal(needs.status, 400);
  assert.deepEqual(needs.body.missing, ['group', 'component']);
  assert.match((await ask('stock?group=O+Ve')).body.error, /%2B/);
  assert.match((await ask('centres?state=Chandigarh&colour=red')).body.error, /Unknown parameter: colour/);
  assert.match((await ask('centres?state=Atlantis')).body.error, /state/);
  assert.match(
    (await ask('stock?state=Chandigarh&district=Chandigarh&group=Opos&component=Blood')).body.error,
    /Unknown component/,
  );
  assert.equal(
    (await ask('stock?state=Chandigarh&district=Chandigarh&group=Opos&component=Whole%20Blood&units=x')).status,
    400,
  );

  const centres = await ask('centres?state=Chandigarh');
  assert.equal(centres.status, 200);
  assert.equal(centres.body.data[0].name, 'Example Centre');
  assert.deepEqual(centres.body.meta.query, { state: 'Chandigarh', district: null });

  down = true;
  clock += 61 * 60000;
  const old = await ask('centres?state=Chandigarh');
  assert.equal(old.body.meta.stale, true);
  assert.equal((await ask('stock?state=Chandigarh&district=Chandigarh&group=AB-&component=Plasma')).status, 502);

  const preflight = await fetch(`${base}/api/v1/stock`, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
  const spec = await fetch(`${base}/api/v1/openapi.json`);
  assert.equal(spec.status, 200);
  assert.equal((await spec.json()).openapi, '3.1.0');
});
