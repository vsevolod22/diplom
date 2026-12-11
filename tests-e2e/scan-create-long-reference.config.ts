import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import baseConfig from './playwright.config';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const baseURL = 'http://127.0.0.1:4197';

// Keep the shared suite's explicit testMatch unchanged; reuse its isolated Vite setup.
export default defineConfig({
  ...baseConfig,
  testMatch: 'scan-create-long-reference.spec.ts',
  outputDir: '/tmp/scan-create-long-reference-results',
  workers: 1,
  use: { ...baseConfig.use, baseURL, storageState: acceptedSiteAgreement(baseURL) },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command:
      'pnpm exec vite --config tests-e2e/report-task-39.vite.config.ts --host 127.0.0.1 --port 4197 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
