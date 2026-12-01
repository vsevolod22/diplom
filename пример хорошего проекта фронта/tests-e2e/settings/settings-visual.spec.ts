import { expect, test, type Page } from '@playwright/test';

import {
  APP_ORIGIN,
  createSettingsStorageState,
  expectStableScreenshot,
  installTimerFreeze,
  installWebSocketStub,
  mockSettingsApi,
} from './settings-test-fixtures';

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

const openSettingsPage = async (page: Page) => {
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();
};

const waitForSettingsContent = async (page: Page) => {
  await expect(page.getByRole('heading', { name: 'Личная информация' })).toBeVisible();
  await expect(page.getByText('Важные уведомления').first()).toBeVisible();
};

const getEditableField = (page: Page, placeholder: string) =>
  page.locator('[data-slot="input-group"]').filter({
    has: page.getByPlaceholder(placeholder),
  });

for (const viewport of VIEWPORTS) {
  test.describe(`settings visual ${viewport.name}`, () => {
    test.use({
      ...viewport.use,
      colorScheme: 'light',
      storageState: createSettingsStorageState(APP_ORIGIN),
    });

    test.beforeEach(async ({ context }) => {
      await installTimerFreeze(context);
      await installWebSocketStub(context);
    });

    test('page: базовый экран настроек', async ({ context, page }) => {
      await mockSettingsApi(context);
      await openSettingsPage(page);
      await waitForSettingsContent(page);

      await expectStableScreenshot(page, `${viewport.name}-settings-overview.png`);
    });

    test('profile: измененное поле показывает inline actions', async ({ context, page }) => {
      await mockSettingsApi(context);
      await openSettingsPage(page);

      const nameInput = page.getByPlaceholder('Введите ФИО');
      await nameInput.fill('Анна Администратор QA');

      const nameField = getEditableField(page, 'Введите ФИО');
      await expect(nameField.locator('[data-slot="button"]')).toHaveCount(2);

      await expectStableScreenshot(page, `${viewport.name}-settings-profile-dirty-field.png`);
    });

    test('profile: server validation error при сохранении email', async ({ context, page }) => {
      await mockSettingsApi(context, {
        updateUserStatus: 422,
        updateUserDetail: 'Такой email уже существует',
      });
      await openSettingsPage(page);

      const emailInput = page.getByPlaceholder('Введите email');
      await emailInput.fill('taken@autobrief.test');

      const emailField = getEditableField(page, 'Введите email');
      await emailField.locator('[data-slot="button"]').first().click();

      await expect(page.getByText('Такой email уже существует')).toBeVisible();
      await expectStableScreenshot(page, `${viewport.name}-settings-profile-email-server-error.png`);
    });

    test('notifications: ошибка загрузки секции', async ({ context, page }) => {
      await mockSettingsApi(context, {
        notificationSettingsStatus: 500,
      });
      await openSettingsPage(page);

      await expect(page.getByText('Не удалось загрузить настройки уведомлений')).toBeVisible();
      await expectStableScreenshot(page, `${viewport.name}-settings-notifications-load-error.png`);
    });
  });
}
