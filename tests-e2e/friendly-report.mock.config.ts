import { randomUUID } from 'node:crypto';
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  outputDir: `test-results/friendly-report-${randomUUID()}`,
  testMatch: 'friendly-report.mock.spec.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 30000,
  use: {
    baseURL: 'http://127.0.0.1:4197', browserName: 'chromium', reducedMotion: 'reduce',
    serviceWorkers: 'block', screenshot: 'off', trace: 'off', video: 'off',
  },
  webServer: {
    command: 'pnpm exec vite --config tests-e2e/report-task-39.vite.config.ts --host 127.0.0.1 --port 4197 --strictPort',
    url: 'http://127.0.0.1:4197', reuseExistingServer: false, timeout: 30000,
  },
});
