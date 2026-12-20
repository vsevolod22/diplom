import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const baseURL = 'http://127.0.0.1:4189';

export default defineConfig({
  testDir: '.',
  testMatch: 'report-tabs.mock.spec.ts',
  outputDir: '../test-results/report-tabs-mock',
  workers: 1,
  use: {
    baseURL,
    channel: 'chrome',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    storageState: acceptedSiteAgreement(baseURL),
  },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command:
      'pnpm exec vite --config tests-e2e/report-task-39.vite.config.ts --host 127.0.0.1 --port 4189 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
});
