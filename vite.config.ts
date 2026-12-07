import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Writes dist/sw.js with the files the app needs in order to open without a connection.
// Voices, rarely used scripts and the admin page are left out to keep the first visit small.
function serviceWorker(): Plugin {
  return {
    name: 'rakt-khoj-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = new Set<string>();
      const add = (name: string) => {
        if (files.has(name)) return;
        files.add(name);
        const item = bundle[name];
        if (item?.type === 'chunk') item.imports.forEach(add);
      };
      for (const [name, item] of Object.entries(bundle)) {
        if (
          item.type === 'chunk'
            ? (item.isEntry && item.name !== 'admin') || name.includes('stock-source')
            : (name.endsWith('.css') && !name.startsWith('assets/admin-')) ||
              /inter-tight-latin-(ext-)?wght-normal/.test(name)
        )
          add(name);
      }
      const shell = [
        '/index.html',
        '/manifest.webmanifest',
        '/icons/icon.svg',
        '/icons/icon-192.png',
        ...[...files].sort().map((name) => `/${name}`),
      ];
      const template = readFileSync('src/service-worker.js', 'utf8');
      const version = createHash('sha256')
        .update(
          JSON.stringify(shell) + template + readFileSync('index.html') + readFileSync('public/manifest.webmanifest'),
        )
        .digest('hex')
        .slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace('__VERSION__', version).replace('__SHELL__', JSON.stringify(shell)),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  worker: { format: 'es' },
  // The admin area is a second page, served at /admin/.
  build: { rollupOptions: { input: { index: 'index.html', admin: 'admin/index.html' } } },
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
});
