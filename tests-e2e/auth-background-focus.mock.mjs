import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

// One synthetic 375 viewport, current worktree. No native API/auth/provider requests.
const evidence = `tests-e2e/test-results/auth-background-focus-${randomUUID()}`;
await mkdir(evidence, { recursive: true });
const server = await createServer({
  configFile: 'tests-e2e/report-task-39.vite.config.ts',
  server: { host: '127.0.0.1', port: 0 },
});
let browser,
  stage = 'startup';
const result = {
  mode: 'mock-auth-current-worktree-not-native',
  width: 375,
  get: 0,
  post: 0,
  unexpected: [],
  checks: [],
};
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 375, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(5000);
  let owner = { id: 'synthetic-focus-owner', email: 'focus-owner@example.invalid' },
    pending = null,
    hold = false;
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.name));
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url());

    if (url.origin !== origin) {
      result.unexpected.push('external');

      return route.abort();
    }

    if (!url.pathname.startsWith('/api/')) {
      return route.continue();
    }

    if (req.method() !== 'GET') {
      result.post++;

      return route.abort();
    }

    if (url.pathname !== '/api/v1/auth/me') {
      result.unexpected.push(url.pathname);

      return route.abort();
    }

    result.get++;
    const reply = () =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(owner) });

    if (hold) {
      pending = reply;

      return;
    }

    return reply();
  });
  stage = 'initial';
  await page.goto(`${origin}/account`);
  await expect(page.getByText(owner.email, { exact: true })).toBeVisible();
  const details = page
    .locator('details')
    .filter({ has: page.locator('summary').filter({ hasText: 'Сменить пароль' }) });
  await details.locator('summary').click();
  const input = page.getByLabel('Новый пароль', { exact: true });
  await input.fill('synthetic-draft-password');
  const refetch = async () => {
    hold = true;
    pending = null;
    // TanStack Query's actual window-focus path, no production hooks or injected cache.
    await page.evaluate(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => Boolean(pending)).toBe(true);
    await expect(page.getByText(owner.email, { exact: true })).toHaveCount(0);
    await expect(page.getByRole('form', { name: 'Смена пароля' })).toHaveCount(0);
  };
  stage = 'same-owner-focus-restore';
  await input.focus();
  await refetch();
  await pending();
  hold = false;
  await expect(input).toHaveValue('synthetic-draft-password');
  await expect(details).toHaveAttribute('open');
  await expect(input).toBeFocused();
  result.checks.push('same-owner-private-hidden-draft-open-focus-restored');
  stage = 'no-focus-steal';
  await refetch();
  const publicLink = page.getByRole('link', { name: 'На главную', exact: true });
  await publicLink.focus();
  await pending();
  hold = false;
  await expect(input).toHaveValue('synthetic-draft-password');
  await expect(publicLink).toBeFocused();
  result.checks.push('public-focus-not-stolen');
  stage = 'owner-change';
  await input.focus();
  await refetch();
  owner = { id: 'synthetic-other-owner', email: 'other-owner@example.invalid' };
  await pending();
  hold = false;
  await expect(page.getByText(owner.email, { exact: true })).toBeVisible();
  await expect(details).not.toHaveAttribute('open');
  await details.locator('summary').click();
  await expect(input).toHaveValue('');
  expect(await input.evaluate((el) => el === document.activeElement)).toBe(false);
  result.checks.push('changed-owner-draft-cleared-no-old-focus');
  expect(result.post).toBe(0);
  expect(result.unexpected).toEqual([]);
  expect(errors).toEqual([]);
  result.result = 'PASS';
} catch (error) {
  result.result = 'FAIL';
  result.stage = stage;
  result.error = String(error.message).slice(0, 1000);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
  await writeFile(`${evidence}/results.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ evidence, ...result }, null, 2));
}
