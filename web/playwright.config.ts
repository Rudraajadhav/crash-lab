import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // Uses the Chrome already on this computer, with a clean temporary profile.
  use: { channel: 'chrome', baseURL: 'http://localhost:4173' },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    // A made-up leaderboard address. The tests answer for it.
    env: { VITE_SUPABASE_URL: 'http://leaderboard.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' },
  },
  workers: 1,
});
