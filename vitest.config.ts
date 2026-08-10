import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['packages/**/*.test.ts'], testTimeout: 15_000 }, resolve: { alias: { '@visual-test/shared': fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url)), '@visual-test/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)) } } });
