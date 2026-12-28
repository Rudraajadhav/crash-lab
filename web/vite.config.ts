import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const here = import.meta.dirname;

export default defineConfig({
  plugins: [react()],
  // The findings page reads research/results.json, one folder up.
  server: { fs: { allow: ['..'] } },
  worker: { format: 'es' },
  test: {
    // Some tests run many whole crashes. GitHub's computers need over 5 seconds.
    testTimeout: 60_000,
    include: ['src/**/*.test.ts', '../supabase/tests/*.test.ts'],
    // The Supabase folder has no packages of its own, so its tests borrow ours.
    alias: Object.fromEntries(['obscenity', '@electric-sql/pglite', 'vitest'].map((name) => [name, `${here}/node_modules/${name}`])),
  },
});
