import { createApp } from './app.mjs';
import { createLog } from './log.mjs';

try {
  process.loadEnvFile();
} catch (error) {
  if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
    console.warn('Could not load .env. Use environment variables instead.');
}
const PORT = Number(process.env.PORT || 3000);
const log = createLog();
const server = createApp({ log });
server.listen(PORT, '0.0.0.0', () => log('info', 'listening', { url: `http://localhost:${PORT}` }));

// Let in-flight requests finish when the host stops or redeploys the container.
let stopping = false;
/** @param {NodeJS.Signals} signal */
function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  log('info', 'shutdown', { signal });
  setTimeout(() => process.exit(1), 10000).unref();
  server.close(() => process.exit(0));
  server.closeIdleConnections();
}
for (const signal of /** @type {const} */ (['SIGTERM', 'SIGINT'])) process.on(signal, () => shutdown(signal));
