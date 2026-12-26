import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs, so dist/ works from any folder on a static host.
  base: './',
  // Phaser alone is over Vite's default 500 kB warning.
  build: { chunkSizeWarningLimit: 2000 },
});
