import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const baseURL = 'http://127.0.0.1:4186';

export default defineConfig({
  testDir: '.',
  testMatch: 'scan-scene-task-28.spec.ts',
  outputDir: '../test-results/scan-scene-task-28/playwright-results',
  workers: 1,
  use: { baseURL, browserName: 'chromium', storageState: acceptedSiteAgreement(baseURL) },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command: 'env -u AUTH_DEV_PROXY_TARGET pnpm exec vite --host 127.0.0.1 --port 4186 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
