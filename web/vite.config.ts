import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const here = import.meta.dirname;

// The local preview sends the live site's headers, so the browser tests catch
// anything the security header would block.
const live = JSON.parse(readFileSync(`${here}/vercel.json`, 'utf8')).headers[0].headers as { key: string; value: string }[];
const board = process.env.VITE_SUPABASE_URL; // the tests use a made-up one
const headers = Object.fromEntries(
  live.map(({ key, value }) => [key, board ? value.replace(/https:\/\/\w+\.supabase\.co/, board) : value]),
);

export default defineConfig({
  plugins: [react()],
  // The findings page reads research/results.json, one folder up.
  server: { fs: { allow: ['..'] } },
  preview: { headers },
  worker: { format: 'es' },
  test: {
    // Some tests run many whole crashes. GitHub's computers need over 5 seconds.
    testTimeout: 60_000,
    include: ['src/**/*.test.ts', '../supabase/tests/*.test.ts'],
    // The Supabase folder has no packages of its own, so its tests borrow ours.
    alias: Object.fromEntries(['obscenity', '@electric-sql/pglite', 'vitest'].map((name) => [name, `${here}/node_modules/${name}`])),
  },
});
