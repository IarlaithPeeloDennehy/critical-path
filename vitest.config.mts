import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'server-only': fileURLToPath(new URL('./tests/stubs/server-only.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    // Timing tests run separately (npm run test:perf) so parallel files can't make them flaky.
    exclude: ['tests/perf/**', 'node_modules/**'],
    setupFiles: ['tests/setup-dom.ts'],
    globals: true,
  },
});
