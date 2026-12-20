import { expect, test as base, type Page } from '@playwright/test';

// Opt-in: this file is not in the shared Playwright config's testMatch.
// Use a scratch config with this file in testMatch; it needs no webServer.
const origin = 'http://127.0.0.1:8081';
const me = '/api/v1/auth/me';
const readiness = '/api/v1/auth/password-reset/status';
const allowedApi = new Set([me, readiness]);
const routes = [
  { path: '/login', title: 'Вход', heading: 'Вход', control: 'Войти' },
  { path: '/register', title: 'Регистрация', heading: 'Создать аккаунт', control: 'Создать аккаунт' },
  {
    path: '/forgot-password',
    title: 'Восстановление доступа',
    heading: 'Восстановить доступ',
    control: 'Запросить восстановление',
  },
  { path: '/account', title: 'Вход', heading: 'Вход', control: 'Войти', redirectsToLogin: true },
  { path: '/scans', title: 'Вход', heading: 'Вход', control: 'Войти', redirectsToLogin: true },
];
const staticTypes = new Set(['script', 'stylesheet', 'image', 'font', 'manifest']);

const test = base.extend<{ apiReads: Array<{ path: string; status: number }> }>({
  apiReads: async ({ context, page }, run) => {
    const reads: Array<{ path: string; status: number }> = [];
    const blocked: string[] = [];
    const errors: string[] = [];
    expect(await context.cookies()).toEqual([]);
    await context.routeWebSocket('**/*', (socket) => {
      blocked.push('WebSocket');
      socket.close();
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const api = url.pathname.startsWith('/api/');
      const navigation = request.isNavigationRequest();

      if (
        request.method() !== 'GET' ||
        request.postData() !== null ||
        url.origin !== origin ||
        (api && (!allowedApi.has(url.pathname) || url.search)) ||
        (navigation && !routes.some(({ path }) => url.pathname === path && !url.search)) ||
        (!api && !navigation && !staticTypes.has(request.resourceType()))
      ) {
        blocked.push(`${request.method()} ${url.origin === origin ? url.pathname : 'off-origin'}`);

        return route.abort();
      }

      // Do not follow redirects: Playwright routing does not intercept every redirect hop.
      const response = await route.fetch({ maxRedirects: 0 });
      try {
        if (response.status() >= 300 && response.status() < 400 && response.headers().location) {
          blocked.push(`redirect ${url.pathname}`);

          return await route.abort();
        }

        if (api) {
          reads.push({ path: url.pathname, status: response.status() });
        }

        return await route.fulfill({ response });
      } finally {
        await response.dispose();
      }
    });
    await run(reads);
    expect(blocked, 'unexpected network attempts (all were blocked)').toEqual([]);
    expect(errors, 'uncaught browser errors').toEqual([]);
    expect((await context.cookies()).filter(({ name }) => name === 'demo_session')).toEqual([]);
  },
});

test.use({
  browserName: 'chromium',
  serviceWorkers: 'block',
  contextOptions: { reducedMotion: 'reduce' },
  storageState: { cookies: [], origins: [] },
  launchOptions: {
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--proxy-server=http://127.0.0.1:1',
      '--proxy-bypass-list=<-loopback>;127.0.0.1:8081',
    ],
  },
});

function waitForApi(page: Page, path: string) {
  return page.waitForResponse(
    (response) => response.url() === `${origin}${path}` && response.request().method() === 'GET',
  );
}

for (const width of [320, 375, 768, 1024, 1280, 1440]) {
  test.describe(`live GET-only ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const route of routes) {
      test(route.path, async ({ page, apiReads }) => {
        const forgot = route.path === '/forgot-password';
        const apiPath = forgot ? readiness : me;
        const api = waitForApi(page, apiPath);
        expect((await page.goto(`${origin}${route.path}`))?.status()).toBe(200);
        await expect(page).toHaveURL(`${origin}${route.redirectsToLogin ? '/login' : route.path}`);
        await expect(page).toHaveTitle(`${route.title} — OCI / VISION`);
        const main = page.getByRole('main');
        const heading = main.getByRole('heading', { level: 1, name: route.heading, exact: true });
        await expect(heading).toBeVisible();

        if (route.redirectsToLogin) {
          await expect(page.locator('#site-content')).toBeFocused();
          await page.keyboard.press('Shift+Tab');
        } else {
          await page.keyboard.press('Tab');
        }

        await expect(page.getByRole('link', { name: 'Перейти к содержимому', exact: true })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(heading).toBeFocused();
        const control = main.getByRole('button', {
          name: route.control,
          exact: true,
        });
        const result = await api;

        if (forgot) {
          expect(result.status()).toBe(200);
          const status = await result.json();

          if (status.available === true) {
            expect(status).toEqual({ available: true, delivery: 'configured' });
            await expect(control).toBeEnabled();
          } else {
            expect(status).toEqual({
              available: false,
              reason: expect.stringMatching(
                /^(DELIVERY_NOT_CONFIGURED|DELIVERY_CONFIGURATION_INVALID|AUTH_UNAVAILABLE)$/,
              ),
              action: 'CONTACT_OPERATOR',
            });
            const availability = main.locator('#recovery-availability');
            await expect(availability).toBeVisible();

            if (status.reason === 'AUTH_UNAVAILABLE') {
              await expect(availability).toContainText('Сервис аккаунтов временно недоступен.');
              await expect(availability).toContainText('Попробуйте позже');
            } else {
              await expect(availability).toContainText('Отправка писем для восстановления недоступна.');
              await expect(availability).toContainText('Обратитесь к оператору сервиса');
            }

            await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
            await expect(control).toBeDisabled();
            await expect(main.getByRole('link', { name: 'Вернуться ко входу', exact: true })).toHaveAttribute(
              'href',
              '/login',
            );
          }
        } else {
          expect(result.status()).toBe(401);
          await expect(main.getByLabel('Email', { exact: true })).toBeEditable();
          await expect(main.getByLabel('Пароль', { exact: true })).toBeEditable();
          await expect(control).toBeEnabled();
          await expect(main.getByRole('link', { name: 'Посмотреть пример без входа' })).toHaveAttribute(
            'href',
            '/demo/scans',
          );

          if (route.redirectsToLogin) {
            expect(await page.evaluate(() => history.state.usr)).toEqual({ returnTo: route.path });
            await expect(main.getByRole('heading', { name: 'Безопасность' })).toHaveCount(0);
            await expect(main.getByRole('link', { name: /^Открыть отчёт:/ })).toHaveCount(0);
          }
        }

        await expect(control).toBeVisible();
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
          .toBeLessThanOrEqual(0);
        for (const target of [heading, control]) {
          const bounds = await target.boundingBox();
          expect(bounds).not.toBeNull();
          expect(bounds!.x).toBeGreaterThanOrEqual(-0.5);
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 0.5);
        }
        expect(apiReads).toEqual([{ path: apiPath, status: forgot ? 200 : 401 }]);
      });
    }
  });
}
