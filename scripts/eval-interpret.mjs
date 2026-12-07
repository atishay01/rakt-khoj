// Sends sample sentences to the real model and reports which ones it misreads.
// Needs GROQ_API_KEY. Run: npm run eval            (every language)
//                          npm run eval -- hi ta   (only these)
// Calls are spaced out for Groq's free tier, so a full run takes several minutes.
import { readFile } from 'node:fs/promises';
import { createApp } from '../server/app.mjs';

try {
  process.loadEnvFile();
} catch {}
if (!process.env.GROQ_API_KEY) {
  console.error('Set GROQ_API_KEY to run this check.');
  process.exit(1);
}
const { languages } = JSON.parse(await readFile(new URL('./interpret-sentences.json', import.meta.url), 'utf8'));
const chosen = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(languages);
const gap = Number(process.env.EVAL_GAP_MS || 13000);
/** @param {number} ms */
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// A different address per request keeps the app's own rate limit out of the way.
const server = createApp({ env: { ...process.env, TRUST_PROXY_HOPS: '1' }, log: () => {} });
await new Promise((done) => server.listen(0, '127.0.0.1', () => done(undefined)));
const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/api/interpret`;

let count = 0;
/**
 * @param {string} language
 * @param {string} text
 */
async function interpret(language, text) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'x-forwarded-for': `eval-${++count}` },
      body: JSON.stringify({ text, language }),
    });
    if (response.status !== 429 || attempt === 4) return { status: response.status, body: await response.json() };
    await wait(30000);
  }
}

let passed = 0;
let total = 0;
for (const language of chosen) {
  if (!languages[language]) {
    console.log(`skip ${language}: no sentences`);
    continue;
  }
  for (const { text, expect } of languages[language]) {
    if (total++) await wait(gap);
    const { status, body } = await interpret(language, text);
    const wrong =
      status === 200
        ? Object.entries(expect)
            .filter(([key, value]) => body.plan[key] !== value)
            .map(([key, value]) => `${key}: expected ${value}, got ${body.plan[key]}`)
        : [`request failed (${status}): ${body.error}`];
    if (!wrong.length) passed++;
    console.log(
      `${wrong.length ? 'FAIL' : 'ok  '} ${language.padEnd(8)} ${text}${wrong.length ? `\n         ${wrong.join('; ')}` : ''}`,
    );
  }
}
console.log(`\n${passed} of ${total} understood correctly.`);
server.closeAllConnections();
server.close();
process.exitCode = passed === total ? 0 : 1;
