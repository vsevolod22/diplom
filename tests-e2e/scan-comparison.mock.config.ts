import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'scan-comparison.mock.spec.ts',
  outputDir: '../test-results/scan-comparison-mock',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    browserName: 'chromium',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  },
});
