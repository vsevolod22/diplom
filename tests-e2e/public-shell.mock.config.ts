import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4206';

export default defineConfig({
  testDir: '.',
  testMatch: 'public-shell.mock.spec.ts',
  outputDir: '../test-results/public-shell-mock',
  workers: 1,
  use: { baseURL, browserName: 'chromium', serviceWorkers: 'block' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: '320px', use: { viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command:
      'pnpm exec vite --config tests-e2e/report-task-39.vite.config.ts --host 127.0.0.1 --port 4206 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
});
