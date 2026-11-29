import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Relative base so dist/ works from any static host or subfolder.
export default defineConfig({
  base: './',
  server: { port: 5173 },
  build: {
    chunkSizeWarningLimit: 2000, // Phaser alone is ~1.2MB minified
    // Two pages: the game, and the price-free gift details page its "Open link" buttons open.
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), gift: resolve(import.meta.dirname, 'gift.html') } },
  },
});
