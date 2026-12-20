import { chromium, expect } from '@playwright/test';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

// Actual deployed public UI. No API stubs, cookies seeded, accounts or mutations.
const origin = 'http://127.0.0.1:8081';
const loginOnly = process.argv.includes('--login-only');
const folder = `tests-e2e/test-results/public-final-ux-${randomUUID()}`;
await mkdir(folder, { recursive: false });
const result = {
  mode: 'actual-anonymous-readonly-no-mock-auth',
  pages: [],
  http: {},
  assets: [],
  blocked: [],
  errors: [],
  screenshots: [],
  browserClosed: false,
};
let browser,
  stage = 'startup';
const assetReads = [];
try {
  browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--no-first-run',
      '--proxy-server=http://public-product-denied.invalid:1',
      '--proxy-bypass-list=<-loopback>;127.0.0.1:8081',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  for (const width of [375, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    let releaseChunk,
      chunkPath,
      held = false,
      unexpectedAuthenticated = false,
      lastMe;
    await page.routeWebSocket('**/*', (socket) => {
      result.blocked.push('websocket');
      socket.close();
    });
    await context.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());

      if (
        url.origin !== origin ||
        request.method() !== 'GET' ||
        (url.pathname.startsWith('/api/') && url.pathname !== '/api/v1/auth/me')
      ) {
        result.blocked.push({ method: request.method(), path: url.pathname });

        return route.abort();
      }

      if (!loginOnly && !held && /\/assets\/DemoAuthPage[^/]*\.js$/.test(url.pathname)) {
        held = true;
        chunkPath = url.pathname;
        // Delay the real server response; do not substitute its content or identity.
        await new Promise((resolve) => {
          releaseChunk = resolve;
        });
      }

      return route.continue();
    });
    page.on('pageerror', (error) => result.errors.push({ width, name: error.name }));
    page.on('response', (response) => {
      const path = new URL(response.url()).pathname;

      if (path.startsWith('/api/') || response.request().isNavigationRequest()) {
        const key = `GET ${path} ${response.status()}`;
        result.http[key] = (result.http[key] ?? 0) + 1;
      }

      if (path === '/api/v1/auth/me') {
        lastMe = response.status();

        if (lastMe === 200) {
          unexpectedAuthenticated = true;
        }
      }

      if (/\/assets\/DemoAuthPage[^/]*\.js$/.test(path)) {
        assetReads.push(
          response.body().then((body) => {
            result.assets.push({
              width,
              path,
              status: response.status(),
              bytes: body.length,
              sha256: createHash('sha256').update(body).digest('hex'),
            });
          }),
        );
      }
    });
    const safe = () => {
      if (unexpectedAuthenticated) {
        throw new Error('Unexpected authenticated fresh context: stop before private evidence');
      }
    };
    const noOverflow = async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    const shot = async (name) => {
      safe();
      const path = `${folder}/${name}-${width}.png`;
      await page.screenshot({ path });
      result.screenshots.push(path);
    };
    const check = async (name, operation) => {
      stage = `${width}:${name}`;
      try {
        const detail = await operation();
        result.pages.push({ width, name, result: 'PASS', ...detail });
      } catch (error) {
        result.pages.push({
          width,
          name,
          result: 'FAIL',
          error: String(error.message)
            .replace(/\u001b\[[0-9;]*m/g, '')
            .slice(0, 900),
        });
        process.exitCode = 1;
      }
    };

    if (loginOnly) {
      await check('anonymous-login-brand', async () => {
        await page.goto(`${origin}/login`, { waitUntil: 'domcontentloaded', timeout: 10000 });
        await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
        await expect.poll(() => lastMe).toBe(401);
        safe();
        await expect(
          page.getByRole('link', { name: 'OCI / VISION — на главную', exact: true }),
        ).toBeVisible();
        await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
        await expect(page.getByLabel('Пароль', { exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toContainText('Рады вас видеть.');
        await noOverflow();
        await shot('public-login');

        return { auth: lastMe, previousMismatch: 'runner expected obsolete login copy' };
      });
      await Promise.all(assetReads);
      await context.close();
      continue;
    }

    await check('real-chunk-delayed-loader', async () => {
      await page.goto(`${origin}/login`, { waitUntil: 'commit', timeout: 10000 });
      await expect.poll(() => typeof releaseChunk).toBe('function');
      const loader = page.getByRole('main', { name: 'Загрузка страницы', exact: true });
      await expect(loader).toBeVisible();
      await expect(loader.getByRole('status')).toHaveAttribute('aria-live', 'polite');
      await expect(loader).not.toContainText(/\d+%|\d+ секунд/);
      await noOverflow();
      await shot('public-loader');

      return { chunk: chunkPath, responseSubstituted: false };
    });
    // Always release the single held chunk, including assertion failure; never retry navigation/scan.
    releaseChunk?.();
    await check('anonymous-login-brand', async () => {
      await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
      await expect.poll(() => lastMe).toBe(401);
      safe();
      await expect(page.getByRole('link', { name: 'OCI / VISION — на главную', exact: true })).toBeVisible();
      await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Пароль', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Рады вас видеть.');
      await noOverflow();
      await shot('public-login');

      return { auth: lastMe };
    });
    await check('anonymous-account-gate', async () => {
      await page.goto(`${origin}/account`, { waitUntil: 'domcontentloaded', timeout: 10000 });
      await expect(page.getByRole('heading', { name: 'Войдите в свой аккаунт', exact: true })).toBeVisible();
      safe();
      await expect(page.getByRole('link', { name: 'Войти', exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Создать аккаунт', exact: true })).toBeVisible();
      await expect(page.getByRole('form', { name: 'Смена пароля' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Выйти из аккаунта' })).toHaveCount(0);
      await noOverflow();

      return { privateProfileVerified: false, screenshot: false };
    });
    await check('public-demo-report', async () => {
      await page.goto(`${origin}/demo/scans/partial-demo`, { waitUntil: 'domcontentloaded', timeout: 10000 });
      safe();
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
      await shot('public-demo-report');
      expect(fold.bottom).toBeLessThanOrEqual(fold.height);
      await noOverflow();

      return { fold, nativeScan: false };
    });
    await Promise.all(assetReads);
    await context.close();
  }
} catch (error) {
  result.pages.push({ stage, result: 'FAIL', error: String(error.message).slice(0, 900) });
  process.exitCode = 1;
} finally {
  await browser?.close();
  result.browserClosed = true;

  if (result.blocked.length || result.errors.length) {
    process.exitCode = 1;
  }

  await writeFile(`${folder}/results.json`, JSON.stringify(result, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ folder, ...result }, null, 2));
}
