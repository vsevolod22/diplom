import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const baseURL = 'http://127.0.0.1:4178';

export default defineConfig({
  testDir: '.',
  // Playwright clears outputDir at startup. Other suites keep evidence in sibling directories.
  outputDir: '../test-results/browser-regression',
  testMatch: [
    'scans.accessibility.spec.ts',
    'auth.demo.spec.ts',
    'frontend-review.report.spec.ts',
    'scan-report-behavior.mock.spec.ts',
    'ordinary-chat-consent.mock.spec.ts',
    'report-tabs.mock.spec.ts',
  ],
  use: {
    baseURL,
    browserName: 'chromium',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    storageState: acceptedSiteAgreement(baseURL),
  },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command:
      'pnpm exec vite --config tests-e2e/browser-regression.vite.config.ts --host 127.0.0.1 --port 4178 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
