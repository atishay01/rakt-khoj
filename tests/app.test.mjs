import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { posix, sep } from 'node:path';
import { createApp } from '../server/app.mjs';
import { createLog } from '../server/log.mjs';
import { createUpstream } from '../server/upstream.mjs';
import { runCanary } from '../scripts/canary.mjs';

const plan = {
  task: 'stock',
  state: 'Chandigarh',
  district: 'Chandigarh',
  group: 'O+Ve',
  component: 'Packed Red Blood Cells',
  units: 2,
  governmentOnly: false,
};
const formReply = () =>
  Response.json({ data: [['1', 'Form Centre<br/>Sector 12', 'Govt.', '<p>Available, O+Ve:3</p>', '']] });
const portalReply = () =>
  Response.json([
    {
      hospitalCode: 2,
      hospitalname: 'Portal Centre',
      components: { 'Packed Red Blood Cells': { available_WithQty: 'O+Ve : 5' } },
    },
  ]);
const down = () => new Response('', { status: 404 });

async function start(t, { request = async () => down(), env = {}, now } = {}) {
  const lines = [];
  const log = createLog((line) => lines.push(line));
  const server = createApp({ env, log, upstream: createUpstream({ request, log, retryDelay: 0, now }) });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, data, headers = {}) => {
    const response = await fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(data) });
    return { status: response.status, body: await response.json() };
  };
  return { base, post, lines };
}

test('live stock comes through the server and is reused across blood groups', async (t) => {
  const urls = [];
  const { post } = await start(t, {
    request: async (url) => {
      urls.push(url);
      return formReply();
    },
  });
  const first = await post('/api/search', { plan });
  assert.equal(first.status, 200);
  assert.equal(first.body.source, 'live');
  assert.deepEqual(
    first.body.centres.map((centre) => [centre.name, centre.stock]),
    [['Form Centre', 3]],
  );

  const second = await post('/api/search', { plan: { ...plan, group: 'B-Ve' } });
  assert.equal(second.body.centres[0].stock, null);
  assert.equal(second.body.fetchedAt, first.body.fetchedAt);
  assert.equal(urls.length, 1);
});

test('the portal answers when the stock form fails, and health reports it', async (t) => {
  const { post, base } = await start(t, {
    request: async (url) => (url.includes('nearbyBB') ? down() : portalReply()),
  });
  const reply = await post('/api/search', { plan });
  assert.equal(reply.body.centres[0].name, 'Portal Centre');
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.sources['stock-form'], 'failing');
  assert.equal(health.sources['portal-stock'], 'ok');
});

test('when e-RaktKosh is down the visitor gets a clear message, and demo mode still works', async (t) => {
  const { post } = await start(t);
  const live = await post('/api/search', { plan });
  assert.equal(live.status, 502);
  assert.match(live.body.error, /e-RaktKosh is unavailable/);
  const demo = await post('/api/search', { plan, demo: true });
  assert.equal(demo.status, 200);
  assert.equal(demo.body.source, 'demo');
});

test('during an outage the last good answer is shown, marked as old, and only for so long', async (t) => {
  let clock = Date.now();
  let healthy = true;
  const { post } = await start(t, { now: () => clock, request: async () => (healthy ? formReply() : down()) });
  const first = await post('/api/search', { plan });
  assert.equal(first.body.stale, undefined);

  healthy = false;
  clock += 5 * 60000;
  const old = await post('/api/search', { plan });
  assert.equal(old.status, 200);
  assert.equal(old.body.stale, true);
  assert.equal(old.body.fetchedAt, first.body.fetchedAt);
  assert.equal(old.body.centres[0].name, 'Form Centre');

  clock += 30 * 60000;
  assert.equal((await post('/api/search', { plan })).status, 502);
});

test('a missing asset is a 404, while other unknown paths get the app', async (t) => {
  const { base } = await start(t);
  const asset = await fetch(`${base}/assets/gone-abc123.js`);
  assert.equal(asset.status, 404);
  assert.match(asset.headers.get('content-type'), /json/);
});

test('logs hold no search filters, dictation or visitor details', async (t) => {
  const { post, lines } = await start(t);
  await post('/api/search', { plan });
  await post('/api/interpret', { text: 'Ramesh needs blood in Lucknow' });
  await post('/api/Lucknow', {});
  const output = lines.join('\n');
  assert.match(output, /"event":"source_failed"/);
  assert.match(output, /"route":"\/api\/search","status":502/);
  assert.match(output, /"route":"other","status":404/);
  assert.doesNotMatch(output, /Chandigarh|Lucknow|Ramesh|O\+Ve|127\.0\.0\.1|stateCode/);
});

test('the rate limit counts visitors separately only behind a trusted proxy', async (t) => {
  for (const [env, expected] of [
    [{ TRUST_PROXY_HOPS: '1' }, 200],
    [{}, 429],
  ]) {
    const { post } = await start(t, { env });
    const search = (address) => post('/api/search', { plan, demo: true }, { 'x-forwarded-for': address });
    for (let count = 0; count < 40; count++) assert.equal((await search('203.0.113.1')).status, 200);
    assert.equal((await search('203.0.113.1')).status, 429);
    assert.equal((await search('203.0.113.2')).status, expected);
  }
});

test('the canary passes on good replies and fails when stock can no longer be read', async () => {
  const reply = (quantity) => async (url) => {
    if (url.includes('nearbyBB'))
      return Response.json({ data: [['1', 'Centre<br/>Sector 12', 'Govt.', quantity, '']] });
    if (url.includes('blood-availability')) return portalReply();
    if (url.includes('bloodbanks')) return Response.json([{ hospitalCode: 1, hospitalName: 'Centre' }]);
    return Response.json([]);
  };
  const check = async (quantity) => {
    const report = [];
    const healthy = await runCanary({
      upstream: createUpstream({ request: reply(quantity) }),
      report: (line) => report.push(line),
    });
    return { healthy, report };
  };
  assert.equal((await check('Available, O+Ve:3')).healthy, true);
  const changed = await check('O positive has three bags');
  assert.equal(changed.healthy, false);
  assert.equal(changed.report.filter((line) => line.startsWith('FAIL')).length, 1);
});

test('the Docker build stage copies every server file the browser code imports', () => {
  const copied = readFileSync('Dockerfile', 'utf8')
    .match(/^COPY (server\/.+) \.\/server\/\r?$/m)[1]
    .split(' ');
  const needed = new Set();
  // Only imports that run: type-only imports and JSDoc @import comments vanish from the bundle.
  const imports = (path) => readFileSync(path, 'utf8').matchAll(/^(?:import|export)(?! type)[^;]*? from '([^']+)'/gm);
  const follow = (path) => {
    for (const [, target] of imports(path)) {
      const file = posix.join(posix.dirname(path), target);
      if (!file.startsWith('server/') || needed.has(file)) continue;
      needed.add(file);
      follow(file);
    }
  };
  for (const name of readdirSync('src', { recursive: true })) {
    if (/\.(mjs|js|ts|tsx)$/.test(name)) follow(posix.join('src', name.split(sep).join('/')));
  }
  assert.ok(needed.size > 0, 'no server imports were found, so this test is not looking in the right place');
  for (const file of needed) assert.ok(copied.includes(file), `${file} is missing from the Dockerfile build stage`);
});
