// Calls to e-RaktKosh: reuse recent answers, retry a brief failure once, and stop calling
// an endpoint for a while when it keeps failing.
const unavailable = 'e-RaktKosh is unavailable. Try again or choose Try a demo.';

export class SourceError extends Error {
  constructor(reason) {
    super(unavailable);
    this.name = 'SourceError';
    this.status = 502;
    this.reason = reason;
  }
}

// Timeouts are not retried, because the visitor has already waited the full time.
const retryable = error => error.reason === 'network' || /^http-5/.test(error.reason);

export function createUpstream({
  request = fetch, now = Date.now, log = () => {},
  retryDelay = 300, threshold = 3, cooldown = 30000, maxEntries = 300,
} = {}) {
  const cache = new Map();
  const pending = new Map();
  const circuits = new Map();

  function circuit(name) {
    if (!circuits.has(name)) circuits.set(name, { failures: 0, openUntil: 0, probing: false });
    return circuits.get(name);
  }

  async function attempt({ url, timeout, valid }) {
    let data;
    try {
      const response = await request(url, {
        signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json' }, redirect: 'error',
      });
      if (!response.ok) {
        response.body?.cancel().catch(() => {});
        throw new SourceError(`http-${response.status}`);
      }
      data = await response.json();
    } catch (error) {
      if (error instanceof SourceError) throw error;
      if (error.name === 'TimeoutError') throw new SourceError('timeout');
      throw new SourceError(error instanceof SyntaxError ? 'bad-response' : 'network');
    }
    if (!valid(data)) throw new SourceError('bad-response');
    return data;
  }

  async function guarded(source) {
    const state = circuit(source.name);
    const open = state.failures >= threshold;
    // After the cooldown, one request tests the endpoint while the others keep failing fast.
    if (open && (now() < state.openUntil || state.probing)) throw new SourceError('circuit-open');
    if (open) state.probing = true;
    try {
      let data;
      try {
        data = await attempt(source);
      } catch (error) {
        if (open || !retryable(error)) throw error;
        await new Promise(done => setTimeout(done, retryDelay));
        data = await attempt(source);
      }
      if (state.failures >= threshold) log('info', 'source_recovered', { source: source.name });
      state.failures = 0;
      return data;
    } catch (error) {
      state.failures += 1;
      if (state.failures >= threshold) state.openUntil = now() + cooldown;
      log('warn', 'source_failed', { source: source.name, reason: error.reason, failures: state.failures });
      throw error;
    } finally {
      if (open) state.probing = false;
    }
  }

  return {
    // fetchedAt is when e-RaktKosh actually answered, so a cached result never looks newer than it is.
    async get(source) {
      const hit = cache.get(source.url);
      if (hit && now() < hit.expires) return hit;
      if (!pending.has(source.url)) {
        pending.set(source.url, guarded(source).then(data => {
          const entry = { data, fetchedAt: now(), expires: now() + source.ttl };
          cache.delete(source.url);
          cache.set(source.url, entry);
          if (cache.size > maxEntries) cache.delete(cache.keys().next().value);
          return entry;
        }).finally(() => pending.delete(source.url)));
      }
      return pending.get(source.url);
    },
    // The last good answer, for use only after a fresh one could not be fetched.
    stale(source) {
      const entry = cache.get(source.url);
      return entry && now() - entry.fetchedAt <= source.maxStale ? entry : null;
    },
    // Based on real traffic only. 'unknown' means nobody has asked since the server started.
    status(names) {
      return Object.fromEntries(names.map(name => {
        const state = circuits.get(name);
        if (!state) return [name, 'unknown'];
        return [name, state.failures >= threshold ? 'down' : state.failures ? 'failing' : 'ok'];
      }));
    },
  };
}
