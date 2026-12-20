import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const baseURL = 'http://127.0.0.1:4206';

export default defineConfig({
  testDir: '.',
  testMatch: 'public-shell.mock.spec.ts',
  outputDir: '../test-results/public-shell-mock',
  workers: 1,
  use: {
    baseURL,
    browserName: 'chromium',
    serviceWorkers: 'block',
    storageState: acceptedSiteAgreement(baseURL),
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: '320px', use: { viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true } },
    { name: '375px', use: { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true } },
    { name: '768px', use: { viewport: { width: 768, height: 900 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command:
      'pnpm exec vite --config tests-e2e/report-task-39.vite.config.ts --host 127.0.0.1 --port 4206 --strictPort',
    env: { VITE_GITHUB_SCAN_ENABLED: 'true' },
    url: baseURL,
    reuseExistingServer: false,
  },
});
