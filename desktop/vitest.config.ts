import { defineConfig } from 'vitest/config';
// Preserved historical recovery sources under docs/ are archives, not runnable tests.
export default defineConfig({ test: { exclude: ['**/node_modules/**', '**/dist/**', 'docs/**'] } });
