import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@renderer': resolve(__dirname, 'src/renderer/src'),
      electron: resolve(__dirname, 'tests/unit/main/electron-stub.ts'),
    },
  },
  test: {
    globals: true,
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    pool: 'forks',
    // Os testes de banco (SQLite + migrações) passam de 5 s nos runners Windows do GitHub,
    // que são bem mais lentos que uma máquina comum; 5 s gerava falhas por tempo.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
