import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Генерирует service worker с точным списком файлов сборки (precache).
 * Своё решение вместо workbox: ноль зависимостей, полный контроль над офлайн-логикой.
 */
function genesisServiceWorker(): Plugin {
  return {
    name: 'genesis-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const publicFiles = ['index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon.svg'];
      const precache = ['./', ...new Set([...files, ...publicFiles])].map((f) => (f === './' ? f : './' + f));
      const version = Date.now().toString(36);
      const template = readFileSync(resolve(__dirname, 'src/sw-template.js'), 'utf8');
      const source = template.replace('__PRECACHE__', JSON.stringify(precache)).replace('__VERSION__', JSON.stringify(version));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), genesisServiceWorker()],
  build: { chunkSizeWarningLimit: 800 },
  server: { proxy: { '/api': 'http://localhost:8787' } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
