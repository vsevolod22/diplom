import { expect, test, type BrowserContext, type Route } from '@playwright/test';

const APP_ORIGIN = 'http://127.0.0.1:4173';
const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const TEST_USER_ID = '22222222-2222-4222-8222-222222222222';

const createAuthStorageState = (origin = APP_ORIGIN) => ({
  cookies: [],
  origins: [
    {
      origin,
      localStorage: [
        {
          name: 'language',
          value: 'ru',
        },
        {
          name: 'vite-ui-theme',
          value: 'dark',
        },
        {
          name: 'auth-storage',
          value: JSON.stringify({
            state: { access_token: null },
            version: 0,
          }),
        },
      ],
    },
  ],
});

const fulfillJson = async (route: Route, status: number, data: unknown) => {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(data),
  });
};

const mockAuthAndDashboardApi = async (context: BrowserContext) => {
  await context.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname === '/api/v1/auth/login/access-token/' && method === 'POST') {
      await fulfillJson(route, 200, {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        access_ttl: 3600,
        refresh_ttl: 86_400,
      });
      return;
    }

    if (url.pathname === '/api/v1/auth/token/refresh/' && method === 'POST') {
      await fulfillJson(route, 401, { detail: 'Unauthorized' });
      return;
    }

    if (url.pathname === '/api/v1/auth/users/me/' && method === 'GET') {
      await fulfillJson(route, 200, {
        id: TEST_USER_ID,
        email: 'member@autobrief.test',
        role: 'admin',
        is_superuser: false,
        company_id: TEST_COMPANY_ID,
        full_name: 'Тестовый Пользователь',
        image_url: null,
        spec: 'Руководитель',
        is_delete: false,
        lang: 'ru',
        is_meeting_notif: true,
        is_summary_notif: true,
        permissions: [],
      });
      return;
    }

    if (url.pathname === '/api/v1/notifications/' && method === 'GET') {
      await fulfillJson(route, 200, {
        items: [],
        nextCursor: null,
      });
      return;
    }

    if (url.pathname === '/api/v1/notifications/counters/' && method === 'GET') {
      await fulfillJson(route, 200, {
        unread: 0,
        system: 0,
        action: 0,
        info: 0,
      });
      return;
    }

    if (url.pathname === '/api/v1/notification-settings/' && method === 'GET') {
      await fulfillJson(route, 200, []);
      return;
    }

    if (url.pathname === '/api/v1/project/' && method === 'GET') {
      await fulfillJson(route, 200, []);
      return;
    }

    if (url.pathname === '/api/v1/meeting/' && method === 'GET') {
      await fulfillJson(route, 200, {
        items: [],
        next_cursor: null,
      });
      return;
    }

    await fulfillJson(route, 404, {
      detail: `Unhandled mock: ${method} ${url.pathname}`,
    });
  });
};

test.use({
  storageState: createAuthStorageState(APP_ORIGIN),
});

test.describe('auth smoke', () => {
  test('вход, выход и запрет доступа к защищённому маршруту после выхода', async ({
    context,
    page,
  }) => {
    await mockAuthAndDashboardApi(context);

    await page.goto('/auth/login', { waitUntil: 'domcontentloaded' });

    await page.getByPlaceholder('example@mail.com').fill('member@autobrief.test');
    await page.getByPlaceholder('Введите пароль').fill('Aa1!aaaa');
    await page.getByRole('button', { name: 'Войти' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: 'Выход' })).toBeVisible();

    await page.getByRole('button', { name: 'Выход' }).click();
    await expect(page.getByText('Вы точно хотите выйти из аккаунта?')).toBeVisible();
    await page.getByRole('button', { name: 'Да' }).click();

    await expect(page).toHaveURL(/\/auth\/login$/);
    await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();

    await page.goto('/projects', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/auth\/login$/);
  });
});
