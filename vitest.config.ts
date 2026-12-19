import { defineConfig } from 'vitest/config';
import path from 'node:path';

/**
 * Vite 5 (used by Vitest 2) predates `node:sqlite`, so its resolver strips the
 * `node:` prefix and tries to load a bare `sqlite` package. Force the builtin
 * to stay external before the default resolver sees it.
 */
const externalNodeSqlite = {
  name: 'consoul-external-node-sqlite',
  enforce: 'pre' as const,
  resolveId(id: string) {
    if (id === 'node:sqlite' || id === 'sqlite') {
      return { id: 'node:sqlite', external: true };
    }
    return null;
  },
};

export default defineConfig({
  plugins: [externalNodeSqlite],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['./tests/unit/setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
