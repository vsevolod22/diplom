import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

// Current-worktree Vite, synthetic identity; every API response intercepted. Never native auth/scans/providers.
const evidence = `tests-e2e/test-results/loading-profile-report-mock-${randomUUID()}`;
await mkdir(evidence, { recursive: true });
const server = await createServer({
  configFile: 'tests-e2e/report-task-39.vite.config.ts',
  server: { host: '127.0.0.1', port: 0 },
});
let browser,
  stage = 'startup';
const results = [];
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true });
  for (const width of process.argv.includes('--375-only') ? [375] : [375, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const failures = [],
      unexpected = [],
      posts = [],
      errors = [];
    const check = async (name, operation) => {
      try {
        await operation();
      } catch (error) {
        failures.push({ name, error: String(error.message).slice(0, 500) });
      }
    };
    page.on('pageerror', (error) => errors.push(error.name));
    await page.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());

      if (url.origin !== origin) {
        unexpected.push('external-denied');

        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      const json = (body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

      if (url.pathname === '/api/v1/auth/me' && request.method() === 'GET') {
        return json({ id: 'synthetic-ux-owner', email: 'synthetic-ux@example.invalid' });
      }

      if (url.pathname === '/api/v1/auth/change-password' && request.method() === 'POST') {
        posts.push('mock-change-password');
        expect(request.postDataJSON()).toEqual({
          currentPassword: 'synthetic-old-password',
          newPassword: 'synthetic-new-password',
        });

        return json({ errorCode: 'INVALID_CREDENTIALS' }, 401);
      }

      if (request.method() !== 'GET') {
        unexpected.push('mutation-denied');

        return route.abort();
      }

      if (url.pathname.includes('/llm/')) {
        return json({ errorCode: 'LLM_UNAVAILABLE' }, 503);
      }

      unexpected.push(`unhandled-get:${url.pathname}`);

      return route.abort();
    });
    const overflow = async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    stage = `${width}:account`;
    await page.goto(`${origin}/account`);
    await expect(page.getByText('synthetic-ux@example.invalid', { exact: true })).toBeVisible();
    const passwordDetails = page
      .locator('details')
      .filter({ has: page.locator('summary').filter({ hasText: 'Сменить пароль' }) });
    await expect(passwordDetails).not.toHaveAttribute('open');
    await passwordDetails.locator('summary').click();
    const form = page.getByRole('form', { name: 'Смена пароля' });
    await form.getByLabel('Текущий пароль', { exact: true }).fill('synthetic-old-password');
    await form.getByLabel('Новый пароль', { exact: true }).fill('synthetic-new-password');
    await form.getByLabel('Повторите новый пароль', { exact: true }).fill('synthetic-new-password');
    await form.getByRole('button', { name: 'Сменить пароль и выйти везде' }).click();
    expect(posts).toEqual([]);
    await form.getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Сменить пароль и выйти везде' }).click();
    await expect(page.getByRole('alert')).toContainText('Текущий пароль не подошёл');
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    await expect(form.getByLabel('Новый пароль', { exact: true })).toHaveValue('synthetic-new-password');
    await check('account overflow', overflow);
    await page.screenshot({ path: `${evidence}/synthetic-account-${width}.png` });
    stage = `${width}:demo-report`;
    await page.goto(`${origin}/demo/scans/partial-demo`);
    const overview = page.locator('.scan-report-overview');
    await expect(overview).toBeVisible();
    await check('partial visible', async () => expect(overview).toContainText('Результаты неполны'));
    await check('singular correct', async () => expect(overview).not.toContainText('1 находок'));
    const unknown = overview.locator('[data-result="unknown"]');
    await check('unknown not zero', async () => {
      expect(await unknown.count()).toBeGreaterThan(0);
      expect(await unknown.allTextContents()).not.toContain('0 находок');
    });
    await page.evaluate(() => scrollTo(0, 0));
    const fold = await overview.locator('dl').evaluate((element) => ({
      top: Math.round(element.getBoundingClientRect().top),
      bottom: Math.round(element.getBoundingClientRect().bottom),
      height: innerHeight,
    }));
    await check('whole counts above fold', async () => expect(fold.bottom).toBeLessThanOrEqual(fold.height));
    await check('report overflow', overflow);
    await page.screenshot({ path: `${evidence}/synthetic-demo-${width}.png` });
    await overview.getByRole('link', { name: 'Посмотреть ограничения' }).click();
    await expect(
      page.locator('details').filter({ has: page.locator('summary#scan-a1-coverage') }),
    ).toHaveAttribute('open');
    expect(posts).toEqual(['mock-change-password']);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
    results.push({
      width,
      mode: 'current-worktree-mocked-auth-not-native',
      fold,
      failures,
      mockAuthPOST: posts.length,
      livePOST: 0,
      scanPOST: 0,
      providerPOST: 0,
      pageErrors: errors,
    });
    await context.close();
  }
} catch (error) {
  results.push({ stage, error: String(error.message).slice(0, 800) });
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
  await writeFile(`${evidence}/results.json`, JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ evidence, results }, null, 2));

  if (results.some((result) => result.error || result.failures?.length)) {
    process.exitCode = 1;
  }
}
