import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const baseURL = 'http://127.0.0.1:4187';

export default defineConfig({
  testDir: '.',
  testMatch: 'scan-scene-task-28-palette.spec.ts',
  outputDir: '../test-results/scan-scene-task-28-palette/playwright-results',
  reporter: [['list'], ['json', { outputFile: 'test-results/scan-scene-task-28-palette/results.json' }]],
  workers: 1,
  use: { baseURL, browserName: 'chromium', storageState: acceptedSiteAgreement(baseURL) },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command:
      'pnpm exec vite --config tests-e2e/scan-scene-task-28-palette.vite.config.ts --host 127.0.0.1 --port 4187 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
