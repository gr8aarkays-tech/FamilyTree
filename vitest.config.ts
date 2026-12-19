import { defineConfig } from 'vitest/config';

// Standalone test config (kept separate from vite.config.ts so the PWA plugin
// is not loaded while running unit tests).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
});
