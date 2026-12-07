// A small headless Chrome driver over the DevTools protocol, so the tests need no browser library.
// Set CHROME_PATH if Chrome or Edge is installed somewhere unusual.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const candidates = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function openChrome() {
  const executable = candidates.find((path) => path && existsSync(path));
  if (!executable) throw new Error('Chrome or Edge was not found. Set CHROME_PATH.');
  const profile = mkdtempSync(join(tmpdir(), 'rakt-khoj-chrome-'));
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--mute-audio',
      ...(process.env.CI ? ['--no-sandbox'] : []),
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let port;
  for (let attempt = 0; attempt < 200 && !port; attempt++) {
    await wait(100);
    try {
      port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    } catch {}
  }
  if (!port) throw new Error('The browser did not start.');
  const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((item) => item.type === 'page');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, failed) => {
    socket.onopen = done;
    socket.onerror = failed;
  });

  let id = 0;
  const waiting = new Map();
  const handlers = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return handlers.forEach((handler) => handler(message));
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

  async function run(expression) {
    const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || expression);
    return reply.result.value;
  }
  async function until(expression, what = expression) {
    for (let attempt = 0; attempt < 150; attempt++) {
      // The page may be between navigations, in which case try again.
      if (await run(expression).catch(() => false)) return;
      await wait(100);
    }
    throw new Error(`Timed out waiting for: ${what}`);
  }
  async function close() {
    socket.close();
    const exited = new Promise((done) => child.once('exit', done));
    child.kill();
    await Promise.race([exited, wait(3000)]);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    } catch {}
  }
  return { send, run, until, wait, close, on: (handler) => handlers.push(handler) };
}
