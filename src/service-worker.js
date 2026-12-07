// Lets the app open without a connection. vite.config.ts fills in the two values below.
// /api/ is never cached here, so an old stock answer can never pass for a live one.
const version = '__VERSION__';
const shell = __SHELL__;
const shellCache = `rakt-khoj-shell-${version}`;
const assetCache = 'rakt-khoj-assets';
const cached = (request) => caches.match(request, { ignoreVary: true });

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(shellCache).then((cache) => cache.addAll(shell)));
});

// A new version waits until the app is closed, so an open page keeps the files it started with.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name === assetCache || (name.startsWith('rakt-khoj-shell-') && name !== shellCache))
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Pages come from the network first, so updates arrive as soon as there is a connection.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then(
        async (response) => (response.status < 500 ? response : (await cached('/index.html')) || response),
        async () => (await cached('/index.html')) || Response.error(),
      ),
    );
    return;
  }

  // The speech runtime is too large to keep a second copy of.
  const asset = url.pathname.startsWith('/assets/') && !url.pathname.endsWith('.wasm');
  if (!asset && !shell.includes(url.pathname)) return;
  event.respondWith(
    cached(request).then(
      (hit) =>
        hit ||
        fetch(request).then((response) => {
          if (asset && response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(assetCache).then((cache) => cache.put(request, copy)));
          }
          return response;
        }),
    ),
  );
});
