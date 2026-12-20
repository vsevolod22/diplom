import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
const server = await createServer({ envDir: false, server: { host: '127.0.0.1', port: 0 } });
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
    const token = 'Synthetic54_'.padEnd(43, 'x'),
      password = 'я'.repeat(6);
    let logged = true,
      configured = false,
      tokenLeaked = false;
    const unexpected = [],
      errors = [],
      posts = [];
    page.on('pageerror', (error) => errors.push(error.name));
    page.on('console', (message) => {
      if (message.text().includes(token)) {
        tokenLeaked = true;
      }
    });
    await context.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());

      if (request.url().includes(token)) {
        tokenLeaked = true;

        return route.abort();
      }

      if (url.origin !== origin) {
        unexpected.push('external');

        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      const json = (body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

      if (url.pathname === '/api/v1/auth/me' && request.method() === 'GET') {
        return logged ? json({ id: 'synthetic54', email: 'synthetic54@example.test' }) : json({}, 401);
      }

      if (url.pathname === '/api/v1/auth/password-reset/status' && request.method() === 'GET') {
        return json(
          configured
            ? { available: true, delivery: 'configured' }
            : { available: false, reason: 'DELIVERY_NOT_CONFIGURED', action: 'CONTACT_OPERATOR' },
        );
      }

      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        posts.push(url.pathname);

        if (url.pathname === '/api/v1/auth/change-password') {
          expect(body).toEqual({ currentPassword: password, newPassword: ' synthetic-new-password ' });

          return json({ errorCode: 'INVALID_CREDENTIALS' }, 401);
        }

        if (url.pathname === '/api/v1/auth/revoke-all') {
          expect(body).toEqual({ currentPassword: password });
          logged = false;

          return route.fulfill({ status: 204 });
        }

        if (url.pathname === '/api/v1/auth/password-reset/request') {
          expect(body).toEqual({ email: 'synthetic54@example.test' });

          return json({ status: 'accepted' }, 202);
        }

        if (url.pathname === '/api/v1/auth/password-reset/confirm') {
          expect(body).toEqual({ token, newPassword: password });

          return route.fulfill({ status: 204 });
        }
      }

      unexpected.push(url.pathname);

      return route.abort();
    });
    const noOverflow = async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    stage = `${width}:account`;
    await page.goto(`${origin}/account`);
    await page.getByLabel('Текущий пароль', { exact: true }).fill(password);
    await page.getByLabel('Новый пароль', { exact: true }).fill(' synthetic-new-password ');
    await page.getByLabel('Повторите новый пароль', { exact: true }).fill(' synthetic-new-password ');
    await page.getByRole('button', { name: 'Сменить пароль и выйти везде' }).click();
    await expect(
      page.getByText('Текущий пароль не подошёл. Проверьте его и попробуйте снова.'),
    ).toBeVisible();
    await expect(page.getByText('synthetic54@example.test', { exact: true })).toBeVisible();
    await noOverflow();
    await page.getByRole('button', { name: 'Выйти со всех устройств' }).click();
    await expect(page).toHaveURL(`${origin}/login`);
    stage = `${width}:forgot`;
    await page.getByRole('link', { name: 'Забыли пароль?' }).click();
    await expect(page).toHaveTitle('Восстановление доступа — OCI / VISION');
    await expect(page.getByText(/Оператору сайта нужно настроить и проверить доставку/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Запросить восстановление' })).toBeDisabled();
    configured = true;
    await page.getByRole('button', { name: 'Повторить проверку доступности' }).click();
    await page.getByLabel('Email аккаунта', { exact: true }).fill('Synthetic54@Example.Test');
    await page.getByRole('button', { name: 'Запросить восстановление' }).click();
    await expect(page.getByText(/Это не подтверждение отправки или доставки письма/)).toBeVisible();
    await noOverflow();
    stage = `${width}:fragment`;
    await page.goto(`${origin}/reset-password#token=${token}`);
    await expect(page).toHaveURL(`${origin}/reset-password`);
    await expect(page).toHaveTitle('Новый пароль — OCI / VISION');
    expect(await page.content()).not.toContain(token);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(
      token,
    );
    await page.locator('form').getByLabel('Новый пароль', { exact: true }).fill(password);
    await page.locator('form').getByLabel('Повторите новый пароль', { exact: true }).fill(password);
    await noOverflow();
    await page.getByRole('button', { name: 'Сохранить новый пароль' }).click();
    await expect(page).toHaveURL(`${origin}/login`);
    expect(posts).toEqual([
      '/api/v1/auth/change-password',
      '/api/v1/auth/revoke-all',
      '/api/v1/auth/password-reset/request',
      '/api/v1/auth/password-reset/confirm',
    ]);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
    expect(tokenLeaked).toBe(false);
    console.log(
      JSON.stringify({
        width,
        mode: 'mock-only-not-native',
        result: 'PASS',
        authPOST: 4,
        scanPOST: 0,
        providerPOST: 0,
        overflow: 0,
        tokenLeaked: false,
      }),
    );
    await context.close();
  }
} catch (error) {
  console.error(`TASK54 mock stage=${stage}`);
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
