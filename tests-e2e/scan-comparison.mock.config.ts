import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const baseURL = 'http://127.0.0.1:4179';

export default defineConfig({
  testDir: '.',
  testMatch: ['scan-comparison.mock.spec.ts', 'scan-failure-summary.mock.spec.ts'],
  outputDir: '../test-results/scan-comparison-mock',
  workers: 1,
  use: {
    baseURL,
    browserName: 'chromium',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    storageState: acceptedSiteAgreement(baseURL),
  },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command:
      'pnpm exec vite --config tests-e2e/report-task-39.vite.config.ts --host 127.0.0.1 --port 4179 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
