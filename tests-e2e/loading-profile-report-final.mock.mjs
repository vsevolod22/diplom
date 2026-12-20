import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

// Current-worktree UI served by Vite, not the deployed/native site. Synthetic auth, all API intercepted.
const evidence = `tests-e2e/test-results/loading-profile-report-final-${randomUUID()}`;
await mkdir(evidence, { recursive: true });
const server = await createServer({
  configFile: 'tests-e2e/report-task-39.vite.config.ts',
  server: { host: '127.0.0.1', port: 0 },
});
const owner = { id: 'synthetic-final-owner', email: 'synthetic-final@example.invalid' };
const results = [];
let browser,
  stage = 'startup';
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true });
  for (const width of [375, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const unexpected = [],
      errors = [];
    let post = 0,
      authGET = 0,
      releaseModule;
    let delayModule = true;
    page.on('pageerror', (error) => errors.push(error.name));
    await page.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url());

      if (url.origin !== origin) {
        unexpected.push('external');

        return route.abort();
      }

      if (req.method() !== 'GET') {
        post++;

        return route.abort();
      }

      if (delayModule && url.pathname === '/src/pages/auth/DemoAuthPage.tsx') {
        delayModule = false;
        await new Promise((resolve) => {
          releaseModule = resolve;
        });

        return route.continue();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      const json = (body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

      if (url.pathname === '/api/v1/auth/me') {
        authGET++;

        return json(owner);
      }

      if (url.pathname === '/api/v1/auth/report-preferences') {
        return json({ subject: owner.id, language: 'original', autoSummary: false, revision: null });
      }

      if (url.pathname === '/api/v1/auth/chat-consent') {
        return json({ subject: owner.id, policyVersion: null, revision: null });
      }

      if (url.pathname === '/api/v1/auth/ai-usage') {
        return route.fulfill({ status: 503 });
      }

      if (url.pathname.includes('/llm/')) {
        return json({ errorCode: 'LLM_UNAVAILABLE' }, 503);
      }

      unexpected.push(url.pathname);

      return route.abort();
    });
    const overflow = async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    stage = `${width}:delayed-loader`;
    await page.goto(`${origin}/account`, { waitUntil: 'commit' });
    await expect.poll(() => typeof releaseModule).toBe('function');
    const loader = page.getByRole('main', { name: 'Загрузка страницы', exact: true });
    await expect(loader).toBeVisible();
    await expect(loader.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    await expect(loader).not.toContainText(/\d+%|\d+ секунд/);
    await overflow();
    await page.screenshot({ path: `${evidence}/synthetic-loader-${width}.png` });
    releaseModule();
    stage = `${width}:profile`;
    await expect(page.getByText('synthetic-final@example.invalid', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Безопасность', exact: true })).toBeVisible();
    const security = page
      .locator('details')
      .filter({ has: page.locator('summary').filter({ hasText: 'Сменить пароль' }) });
    await expect(security).not.toHaveAttribute('open');
    await overflow();
    await page.screenshot({ path: `${evidence}/synthetic-profile-${width}.png`, fullPage: true });
    stage = `${width}:report`;
    await page.goto(`${origin}/demo/scans/partial-demo`);
    const overview = page.locator('.scan-report-overview');
    await expect(overview).toBeVisible();
    await expect(overview).toContainText('Результаты неполны');
    await expect(overview).toContainText('1 находка');
    await expect(overview).not.toContainText('1 находок');
    expect(await overview.locator('[data-result="unknown"]').count()).toBeGreaterThan(0);
    await page.evaluate(() => scrollTo(0, 0));
    const fold = await overview.locator('dl').evaluate((el) => ({
      top: Math.round(el.getBoundingClientRect().top),
      bottom: Math.round(el.getBoundingClientRect().bottom),
      height: innerHeight,
    }));
    expect(fold.bottom).toBeLessThanOrEqual(fold.height);
    await overflow();
    await page.screenshot({ path: `${evidence}/synthetic-report-${width}.png` });
    const coverageSummary = page.locator('summary#scan-a1-coverage');
    const coverage = page.locator('details').filter({ has: coverageSummary });
    await expect(coverage).toHaveAttribute('open');
    await coverageSummary.click();
    await expect(coverage).not.toHaveAttribute('open');
    const coverageLink = overview.getByRole('link', { name: 'Что осталось непроверенным' });
    await expect(coverageLink).toHaveAttribute('href', '#scan-a1-coverage');
    await coverageLink.click();
    await expect(page).toHaveURL(`${origin}/demo/scans/partial-demo#scan-a1-coverage`);
    await expect(coverage).toHaveAttribute('open');
    expect(post).toBe(0);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
    results.push({
      width,
      mode: 'current-worktree-mocked-auth-demo-report-not-native',
      result: 'PASS',
      fold,
      authGET,
      post,
      unexpected,
      errors,
      loader: 'actual-lazy-module-held-no-replacement-markup',
    });
    await context.close();
  }
} catch (error) {
  results.push({ stage, result: 'FAIL', error: String(error.message).slice(0, 1200) });
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
  await writeFile(`${evidence}/results.json`, JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ evidence, results }, null, 2));
}
