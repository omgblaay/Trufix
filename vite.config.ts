import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  // Vite rejects unknown Host headers; allow Cloudflare quick-tunnel hostnames.
  server: { allowedHosts: ['.trycloudflare.com'] },
  preview: { allowedHosts: ['.trycloudflare.com'] },
  // Two pages: the game and the animation showcase (/showcase.html).
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        showcase: resolve(import.meta.dirname, 'showcase.html'),
        versions: resolve(import.meta.dirname, 'versions.html'),
      },
    },
  },
});
