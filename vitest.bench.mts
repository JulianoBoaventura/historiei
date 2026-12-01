import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.mts';

/** Só gera os planos do benchmark do motor de render (ver tests/bench/bench.mjs). */
const merged = mergeConfig(base, defineConfig({ test: { testTimeout: 120_000 } }));
merged.test!.include = ['tests/bench/**/*.test.ts'];
export default merged;
