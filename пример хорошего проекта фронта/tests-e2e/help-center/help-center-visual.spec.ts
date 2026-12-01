import { expect, test, type Page } from '@playwright/test';

import {
  APP_ORIGIN,
  createHelpCenterStorageState,
  expectStableScreenshot,
  installTimerFreeze,
  installWebSocketStub,
  mockHelpCenterApi,
} from './help-center-test-fixtures';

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

const openHelpCenterPage = async (page: Page) => {
  await page.goto('/help-center', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Поддержка' })).toBeVisible();
};

const openSupportModal = async (page: Page) => {
  await page.getByRole('button', { name: 'Написать нам' }).click();
  await expect(page.getByText('Если нужна помощь напишите нам')).toBeVisible();
};

const fillSupportForm = async (page: Page) => {
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Техническая проблема' }).click();
  await page.getByPlaceholder('Опишите, что произошло или какой вопрос нужно решить. Если это ошибка').fill(
    'После обновления страницы не открывается нужный раздел help center.',
  );
};

const faqSearchInput = (page: Page) => page.getByPlaceholder('Найти');

for (const viewport of VIEWPORTS) {
  test.describe(`help-center visual ${viewport.name}`, () => {
    test.use({
      ...viewport.use,
      colorScheme: 'light',
      storageState: createHelpCenterStorageState(APP_ORIGIN),
    });

    test.beforeEach(async ({ context }) => {
      await installTimerFreeze(context);
      await installWebSocketStub(context);
    });

    test('page: базовый экран help center', async ({ context, page }) => {
      await mockHelpCenterApi(context);
      await openHelpCenterPage(page);
      await expect(page.getByText('Встречи и записи')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-help-center-overview.png`);
    });

    test('page: поиск без результатов', async ({ context, page }) => {
      await mockHelpCenterApi(context);
      await openHelpCenterPage(page);

      await faqSearchInput(page).fill('совсем несуществующий запрос');
      await expect(page.getByText('Ничего не найдено')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-help-center-search-empty.png`);
    });

    test('support: открытая форма обращения', async ({ context, page }) => {
      await mockHelpCenterApi(context);
      await openHelpCenterPage(page);
      await openSupportModal(page);

      await expectStableScreenshot(page, `${viewport.name}-help-center-support-modal.png`);
    });

    test('support: ошибка отправки обращения', async ({ context, page }) => {
      await mockHelpCenterApi(context, {
        createTicketStatus: 500,
      });
      await openHelpCenterPage(page);
      await openSupportModal(page);
      await fillSupportForm(page);

      await page.getByRole('button', { name: 'Отправить' }).click();
      await expect(
        page.locator('[role="dialog"]').last().getByText('Не удалось отправить обращение. Попробуйте позже.'),
      ).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-help-center-support-submit-error.png`);
    });
  });
}
