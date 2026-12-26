import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const origin = 'http://127.0.0.1:4317';

export default defineConfig({
  testDir: '.',
  testMatch: ['ordinary-report.mock.spec.ts', 'ordinary-chat-consent.mock.spec.ts'],
  outputDir: '../test-results/ordinary-report-mock',
  workers: 1,
  use: {
    baseURL: origin,
    browserName: 'chromium',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    storageState: acceptedSiteAgreement(origin),
  },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command:
      'pnpm exec vite --config tests-e2e/report-task-39.vite.config.ts --host 127.0.0.1 --port 4317 --strictPort',
    url: origin,
    reuseExistingServer: false,
  },
});
