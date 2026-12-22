import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@price-truth-checker/shared': path.resolve(__dirname, 'shared/src/index.ts'),
    },
  },
  test: {
    include: [
      'shared/test/**/*.test.ts',
      'extension/test/**/*.test.ts',
      'worker/test/**/*.test.ts',
      'companion/test/**/*.test.ts',
    ],
    environment: 'node',
    globals: false,
    testTimeout: 15000,
  },
});
