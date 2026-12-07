// Drives the built app in headless Chrome. Run `npm run build` first, then `npm run test:browser`.
// e-RaktKosh and the model are faked, so no network or key is needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import test, { after, before, describe } from 'node:test';
import { createApp } from '../../server/app.mjs';
import { createUpstream } from '../../server/upstream.mjs';
import { localDatabase, prepared } from '../../server/db.mjs';
import { voiceLanguages } from '../../src/voice-languages.mjs';
import { openChrome } from './chrome.mjs';

const axe = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const stockPlan = {
  task: 'stock',
  state: 'Chandigarh',
  district: 'Chandigarh',
  group: 'O+Ve',
  component: 'Packed Red Blood Cells',
  units: 2,
  governmentOnly: false,
  startDate: null,
  endDate: null,
};
const tomorrow = new Date(Date.now() + 19800000 + 86400000).toISOString().slice(0, 10);

let chrome;
let server;
let base;
let clock = Date.now();
let sourceDown = false;
let plan = stockPlan;
let externalRequests = [];
let pageErrors = [];
let preload;
let db;

async function eraktkosh(url) {
  if (sourceDown) return new Response('', { status: 404 });
  if (url.includes('nearbyBB'))
    return Response.json({
      data: [
        [
          '1',
          'Government Blood Centre With A Very Long Name Indeed<br/>Room 164, Sector 16, Chandigarh<br/>Phone: 1722752046',
          'Govt.',
          '<p>Available, O+Ve:17</p>',
          '2026-01-01 09:00:00',
        ],
        ['2', 'Community Blood Centre<br/>Sector 37, Chandigarh', 'Charitable/Vol', '<p>Available, O+Ve:1</p>', ''],
      ],
    });
  if (url.includes('bloodbanks'))
    return Response.json([{ hospitalCode: 1, hospitalName: 'Example Centre', mobileNo: '1722501166' }]);
  if (url.includes('camps'))
    return Response.json([
      {
        campReqNo: 1,
        campName: 'Example Camp',
        campVenue: 'Community Hall',
        dateToSort: tomorrow,
        contact: '1234567890',
      },
    ]);
  return new Response('', { status: 404 });
}

const click = (selector) => chrome.run(`document.querySelector(${JSON.stringify(selector)}).click()`);
const text = () => chrome.run('document.body.innerText');
const present = (selector) => chrome.run(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);

// A fresh visit. `language: null` shows the first-run language picker.
async function visit({ language = 'en', lowData = true, keepStorage = false } = {}) {
  if (preload) await chrome.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: preload });
  const settings = { 'rakt-khoj.voice-language': language, 'rakt-khoj.low-data': lowData ? 'on' : null };
  preload = (
    await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
    if (!sessionStorage.getItem('prepared')) {
      ${keepStorage ? '' : 'localStorage.clear();'}
      for (const [key, value] of Object.entries(${JSON.stringify(settings)})) if (value) localStorage.setItem(key, value);
      sessionStorage.setItem('prepared', '1');
    }`,
    })
  ).identifier;
  await chrome.run('sessionStorage.clear()').catch(() => {});
  await chrome.send('Page.navigate', { url: `${base}/?visit=${Math.random()}` });
  await chrome.until(
    "document.readyState === 'complete' && !!document.querySelector('#page-title')",
    'the app to render',
  );
}

async function ask(next = stockPlan) {
  plan = next;
  await chrome.run("document.querySelector('#dictation').focus()");
  await chrome.send('Input.insertText', { text: 'a request' });
  await chrome.until("!document.querySelector('.send').disabled");
  await click('.send');
  await chrome.until("!!document.querySelector('.request-actions button:not([disabled])')", 'the confirm button');
}

async function search(next) {
  await ask(next);
  await click('.request-actions button');
  await chrome.until("!!document.querySelector('#results-title')", 'results');
}

async function accessibility(screen) {
  // Wait for button colour transitions to finish, or contrast is measured halfway through one.
  await chrome.wait(300);
  await chrome.run(`${axe};true`);
  const violations =
    await chrome.run(`axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })
    .then(result => result.violations.map(v => v.id + ': ' + v.help + ' -> ' + v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')))`);
  assert.deepEqual(violations, [], `${screen}:\n${violations.join('\n')}`);
}

describe('the built app in a browser', () => {
  before(async () => {
    // The admin page's requests must come from PUBLIC_URL, so the port is chosen first.
    const port = await new Promise((done) => {
      const probe = createServer().listen(0, '127.0.0.1', () => {
        const { port } = probe.address();
        probe.close(() => done(port));
      });
    });
    base = `http://127.0.0.1:${port}`;
    db = localDatabase();
    server = createApp({
      env: {
        GOOGLE_CLIENT_ID: 'id',
        GOOGLE_CLIENT_SECRET: 'secret',
        ADMIN_EMAILS: 'admin@example.org',
        PUBLIC_URL: base,
      },
      log: () => {},
      db,
      upstream: createUpstream({ request: eraktkosh, now: () => clock, retryDelay: 0, threshold: 1000 }),
    });
    await new Promise((done) => server.listen(port, '127.0.0.1', done));
    chrome = await openChrome();
    chrome.on(({ method, params }) => {
      if (method === 'Runtime.exceptionThrown') pageErrors.push(params.exceptionDetails.exception?.description);
      if (method !== 'Fetch.requestPaused') return;
      const { requestId, request } = params;
      if (request.url.startsWith(`${base}/api/interpret`)) {
        const body = Buffer.from(JSON.stringify({ plan, missing: [], reasoning: 'test', language: 'en' })).toString(
          'base64',
        );
        chrome.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
          body,
        });
      } else if (request.url.startsWith(base)) {
        chrome.send('Fetch.continueRequest', { requestId });
      } else {
        externalRequests.push(request.url);
        chrome.send('Fetch.failRequest', { requestId, errorReason: 'Failed' });
      }
    });
    await chrome.send('Page.enable');
    await chrome.send('Runtime.enable');
    await chrome.send('Network.enable');
    // The service worker has its own test below.
    await chrome.send('Network.setBypassServiceWorker', { bypass: true });
    await chrome.send('Fetch.enable', { patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }] });
  });

  after(async () => {
    await chrome?.close();
    server.closeAllConnections();
    server.close();
  });

  test('low-data mode chosen on first visit downloads no voice', async () => {
    externalRequests = [];
    await visit({ language: null, lowData: false });
    await chrome.until("!!document.querySelector('dialog[open] .low-data input')", 'the language picker');
    await accessibility('language picker');
    await click('.low-data input');
    await chrome.run(
      "[...document.querySelectorAll('.voice-option')].find(b => b.textContent.trim() === 'English').click()",
    );
    await chrome.wait(500);
    assert.equal(await present('dialog[open]'), false);
    assert.deepEqual(externalRequests, []);
    assert.equal(await chrome.run("localStorage.getItem('rakt-khoj.low-data')"), 'on');
  });

  test('without low-data mode the download dialog offers it', async () => {
    externalRequests = [];
    await visit({ language: null, lowData: false });
    await chrome.until("!!document.querySelector('dialog[open] .voice-option')");
    // Hold the voice download open so the dialog stays on screen.
    await chrome.run('window.Worker = class { postMessage() {} terminate() { window.terminated = true; } }');
    await chrome.run(
      "[...document.querySelectorAll('.voice-option')].find(b => b.textContent.trim() === 'English').click()",
    );
    await chrome.until("!!document.querySelector('.download-dialog[open]')", 'the download dialog');
    await accessibility('download dialog');
    await click('.download-dialog .text-button');
    await chrome.until("!document.querySelector('dialog[open]')");
    assert.equal(await chrome.run('window.terminated'), true);
    assert.equal(await chrome.run("localStorage.getItem('rakt-khoj.low-data')"), 'on');
  });

  test('stock results lead with a call button and directions', async () => {
    await visit();
    await accessibility('search screen');
    await ask();
    await accessibility('request ready');
    await click('.request-actions button');
    await chrome.until("!!document.querySelector('.centre .call')", 'a call button');
    const call = await chrome.run(
      "(() => { const a = document.querySelector('.centre .call'); const box = a.getBoundingClientRect(); return { href: a.getAttribute('href'), name: a.textContent, height: box.height }; })()",
    );
    assert.equal(call.href, 'tel:1722752046');
    assert.match(call.name, /Call now 1722752046, Government Blood Centre/);
    assert.ok(call.height >= 56, `call button is ${call.height}px tall`);
    const map = new URL(await chrome.run("document.querySelector('.centre .directions').href"));
    assert.equal(map.origin, 'https://www.google.com');
    assert.match(map.searchParams.get('query'), /Government Blood Centre.*Sector 16/);
    assert.equal(await present('.stale-note'), false);
    await accessibility('stock results');
  });

  test('a whole search works from the keyboard, with focus always visible', async () => {
    await visit();
    plan = stockPlan;
    const press = async (key, code, text) => {
      const event = { key, code: key, windowsVirtualKeyCode: code };
      await chrome.send('Input.dispatchKeyEvent', { type: 'keyDown', ...event, text });
      await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    };
    async function tabTo(selector) {
      for (let count = 0; count < 40; count++) {
        await press('Tab', 9);
        const focus = await chrome.run(`(() => { const element = document.activeElement;
          const ringed = element.matches('textarea') ? element.closest('.input-wrap') : element;
          return { found: element.matches(${JSON.stringify(selector)}), visible: element === document.body || getComputedStyle(ringed).outlineStyle !== 'none', name: element.outerHTML.slice(0, 80) }; })()`);
        assert.ok(focus.visible, `no focus outline on ${focus.name}`);
        if (focus.found) return;
      }
      assert.fail(`${selector} cannot be reached with Tab`);
    }
    await tabTo('#dictation');
    await chrome.send('Input.insertText', { text: 'a request' });
    await press('Enter', 13, '\r');
    await chrome.until("!!document.querySelector('.request-actions button:not([disabled])')");
    await tabTo('.request-actions button');
    await press('Enter', 13, '\r');
    await chrome.until("document.activeElement?.id === 'results-title'", 'focus to move to the results');
    await tabTo('.centre .call');
    await tabTo('.centre .directions');
  });

  test('during an outage older results are labelled, and they can be reopened or deleted', async () => {
    await visit();
    await search();
    clock += 5 * 60000;
    sourceDown = true;
    try {
      await click('.results-nav button');
      await chrome.until("!!document.querySelector('.request-actions button')");
      await click('.request-actions button');
      await chrome.until("!!document.querySelector('.stale-note')", 'the saved-results notice');
      await accessibility('older results');

      await visit({ keepStorage: true });
      await chrome.until("!!document.querySelector('.view-saved')", 'the saved results button');
      await accessibility('search screen with saved results');
      await click('.view-saved');
      await chrome.until(
        "!!document.querySelector('.stale-note') && !!document.querySelector('.centre .call')",
        'saved results',
      );
      await chrome.run("[...document.querySelectorAll('.results .text-button')].at(-1).click()");
      await chrome.until("!!document.querySelector('#page-title')");
      await chrome.until("document.activeElement?.id === 'dictation'", 'focus to return to the request field');
      assert.equal(await present('.view-saved'), false);
      assert.equal(await chrome.run("localStorage.getItem('rakt-khoj.last-results')"), null);
    } finally {
      sourceDown = false;
    }
  });

  test('contacts and camps are accessible and callable', async () => {
    for (const task of ['directory', 'camps']) {
      await visit();
      await search({ task, state: 'Chandigarh', district: 'Chandigarh', startDate: tomorrow, endDate: tomorrow });
      await chrome.until("!!document.querySelector('.centre .call')", `${task} call button`);
      assert.ok(await present('.centre .directions'));
      await accessibility(`${task} results`);
    }
  });

  test('right-to-left Urdu and the demo pass the same checks', async () => {
    await visit({ language: 'ur' });
    assert.equal(await chrome.run('document.documentElement.dir'), 'rtl');
    await search();
    await accessibility('Urdu results');
    await visit();
    await chrome.run("document.querySelector('.modes button:last-child').click()");
    await accessibility('demo');
  });

  test('every language fits a 320px wide phone without sideways scrolling', async () => {
    await chrome.send('Emulation.setDeviceMetricsOverride', {
      width: 320,
      height: 640,
      deviceScaleFactor: 1,
      mobile: true,
    });
    const overflow = () => chrome.run('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    const wide = [];
    try {
      for (const { id } of voiceLanguages) {
        await visit({ language: id });
        if ((await overflow()) > 0) wide.push(`${id}: search screen`);
        await search();
        if ((await overflow()) > 0) wide.push(`${id}: results`);
      }
      await visit({ language: null });
      await chrome.until("!!document.querySelector('dialog[open]')");
      const dialog = await chrome.run(
        "(() => { const d = document.querySelector('dialog[open]'); return d.scrollWidth - d.clientWidth; })()",
      );
      if (dialog > 0) wide.push('language picker');
    } finally {
      await chrome.send('Emulation.clearDeviceMetricsOverride');
    }
    assert.deepEqual(wide, []);
  });

  test('the admin page offers sign-in, then issues and revokes a key', async () => {
    const open = async (path, ready) => {
      await chrome.send('Page.navigate', { url: `${base}${path}` });
      await chrome.until(
        `document.readyState === 'complete' && !!document.querySelector(${JSON.stringify(ready)})`,
        ready,
      );
    };
    await open('/admin/?error=not-allowed', '#sign-in-title');
    assert.match(await text(), /not an admin of this site/);
    assert.equal(await chrome.run("document.querySelector('a.button').getAttribute('href')"), '/api/auth/login');
    await accessibility('admin sign-in');

    // A session as Google sign-in would leave it, without going to Google.
    const session = 'browser-test-session';
    await prepared(db, { log: () => {} }).query('INSERT INTO sessions VALUES (?, ?, ?, ?)', [
      createHash('sha256').update(session).digest('hex'),
      'admin@example.org',
      Date.now(),
      Date.now() + 3600000,
    ]);
    await chrome.send('Network.setCookie', { name: 'rk_session', value: session, url: base });
    await open('/admin/', '#api-keys-title');
    await chrome.run("document.querySelector('.new-key input').focus()");
    await chrome.send('Input.insertText', { text: 'Hospital app' });
    await click('.new-key button');
    await chrome.until("!!document.querySelector('.secret code')", 'the new key');
    assert.match(await chrome.run("document.querySelector('.secret code').textContent"), /^rk_/);
    await chrome.until("document.body.innerText.includes('Created')", 'the audit entry');
    await accessibility('admin dashboard');

    await chrome.run('window.confirm = () => true');
    await click('#keys-title + .table button');
    await chrome.until("document.body.innerText.includes('Revoked')", 'the revoked key');
    await click('.who button');
    await chrome.until("!!document.querySelector('#sign-in-title')", 'signing out');
  });

  test('once visited, the app opens without a connection and says so', async () => {
    await chrome.send('Network.setBypassServiceWorker', { bypass: false });
    await visit();
    await search();
    await chrome.run('navigator.serviceWorker.ready.then(() => true)');
    await chrome.until('!!navigator.serviceWorker.controller', 'the service worker to take control');
    // Stop the server: whatever loads now comes from the device.
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    await visit({ keepStorage: true });
    await chrome.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await chrome.run("window.dispatchEvent(new Event('offline'))");
    await chrome.until("!!document.querySelector('.offline-note')", 'the offline notice');
    await accessibility('offline');
    await click('.view-saved');
    await chrome.until("!!document.querySelector('.centre .call')", 'saved contacts offline');
    assert.match(await text(), /Government Blood Centre/);
  });

  test('no screen threw a script error', () => {
    assert.deepEqual(pageErrors, []);
  });
});
