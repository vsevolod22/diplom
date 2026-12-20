import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const port = 4193;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: '.',
  testMatch: 'scan-journey-lane-b.spec.ts',
  outputDir: '/tmp/scan-journey-lane-b-results',
  workers: 1,
  use: {
    baseURL,
    browserName: 'chromium',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    storageState: acceptedSiteAgreement(baseURL),
  },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command: `pnpm exec vite --config tests-e2e/report-task-39.vite.config.ts --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
