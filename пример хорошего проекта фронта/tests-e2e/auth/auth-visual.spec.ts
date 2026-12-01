import {
  expect,
  test,
  type BrowserContext,
  type Page,
  type Route,
} from '@playwright/test';

const APP_ORIGIN = 'http://127.0.0.1:4173';

const VISUAL_STORAGE_STATE = {
  cookies: [],
  origins: [
    {
      origin: APP_ORIGIN,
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
};

const VIEWPORTS = [
  {
    name: 'desktop',
    use: {
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
    },
  },
  {
    name: 'mobile',
    use: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    },
  },
] as const;

const fulfillJson = async (route: Route, status: number, data: unknown) => {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(data),
  });
};

const installTimerFreeze = async (context: BrowserContext) => {
  await context.addInitScript(() => {
    const nativeSetInterval = window.setInterval;

    window.setInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      if (timeout === 1000) {
        return 0;
      }

      return nativeSetInterval(handler, timeout, ...args);
    }) as typeof window.setInterval;
  });
};

const mockAuthApi = async (context: BrowserContext) => {
  await context.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname === '/api/v1/auth/token/refresh/' && method === 'POST') {
      await fulfillJson(route, 401, { detail: 'Unauthorized' });
      return;
    }

    if (url.pathname === '/api/v1/auth/login/access-token/' && method === 'POST') {
      await fulfillJson(route, 401, { detail: 'Invalid email or password' });
      return;
    }

    if (url.pathname === '/api/v1/auth/password-recovery/' && method === 'POST') {
      await fulfillJson(route, 200, { message: 'Recovery code sent' });
      return;
    }

    if (url.pathname === '/api/v1/auth/verify-password-recovery-code/' && method === 'POST') {
      await fulfillJson(route, 200, { token: 'recovery-token', message: 'Code verified' });
      return;
    }

    if (url.pathname.startsWith('/api/v1/auth/reset-password-with-code/') && method === 'POST') {
      await fulfillJson(route, 200, { message: 'Password reset successful' });
      return;
    }

    if (url.pathname === '/api/v1/auth/users/signup/' && method === 'POST') {
      await fulfillJson(route, 409, { detail: 'Email already exists' });
      return;
    }

    await fulfillJson(route, 404, {
      detail: `Unhandled mock: ${method} ${url.pathname}`,
    });
  });
};

const stabilizePage = async (page: Page) => {
  await page.addStyleTag({
    content: `
      *,
      *::before,
      *::after {
        animation: none !important;
        transition: none !important;
        caret-color: transparent !important;
      }
    `,
  });

  await page.evaluate(async () => {
    if (document.fonts) {
      await document.fonts.ready;
    }
  });
};

const expectAuthScreenshot = async (page: Page, snapshotName: string) => {
  await stabilizePage(page);

  await expect(page).toHaveScreenshot(snapshotName, {
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
  });
};

const openVerifyCodeStep = async (page: Page) => {
  await page.goto('/auth/forgot-password', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Отправить код' })).toBeVisible();

  await page.locator('input[type="email"]').fill('user@autobrief.test');
  await page.getByRole('button', { name: 'Отправить код' }).click();

  await expect(page).toHaveURL(/\/auth\/verify-code$/);
  await expect(page.getByText('Введите код')).toBeVisible();
};

for (const viewport of VIEWPORTS) {
  test.describe(`auth visual ${viewport.name}`, () => {
    test.use({
      ...viewport.use,
      storageState: VISUAL_STORAGE_STATE,
    });

    test.beforeEach(async ({ context }) => {
      await installTimerFreeze(context);
      await mockAuthApi(context);
    });

    test('login: базовый экран', async ({ page }) => {
      await page.goto('/auth/login', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();

      await expectAuthScreenshot(page, `${viewport.name}-login-base.png`);
    });

    test('login: ошибка авторизации', async ({ page }) => {
      await page.goto('/auth/login', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();

      await page.locator('input[type="email"]').fill('user@autobrief.test');
      await page.locator('input[type="password"]').fill('Password1!');
      await page.getByRole('button', { name: 'Войти' }).click();

      await expect(page.getByText('Неверный email или пароль')).toBeVisible();
      await expectAuthScreenshot(page, `${viewport.name}-login-error.png`);
    });

    test('register: базовый экран', async ({ page }) => {
      await page.goto('/auth/register', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: 'Зарегистрироваться' })).toBeVisible();

      await expectAuthScreenshot(page, `${viewport.name}-register-base.png`);
    });

    test('register: открыт валидатор пароля', async ({ page }) => {
      await page.goto('/auth/register', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: 'Зарегистрироваться' })).toBeVisible();

      const passwordInput = page.locator('input[type="password"]').first();
      await passwordInput.click();
      await passwordInput.fill('Pass1');

      await expect(page.getByText('Требования к паролю')).toBeVisible();
      await expectAuthScreenshot(page, `${viewport.name}-register-password-validator.png`);
    });

    test('forgot-password: базовый экран', async ({ page }) => {
      await page.goto('/auth/forgot-password', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: 'Отправить код' })).toBeVisible();

      await expectAuthScreenshot(page, `${viewport.name}-forgot-password-base.png`);
    });

    test('verify-code: экран ввода кода', async ({ page }) => {
      await openVerifyCodeStep(page);
      await expectAuthScreenshot(page, `${viewport.name}-verify-code-base.png`);
    });

    test('reset-password: базовый экран', async ({ page }) => {
      await page.goto('/auth/reset-password', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: 'Применить' })).toBeVisible();
      await expectAuthScreenshot(page, `${viewport.name}-reset-password-base.png`);
    });
  });
}
