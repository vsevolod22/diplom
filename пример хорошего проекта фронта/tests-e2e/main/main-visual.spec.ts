import { expect, test, type Page } from '@playwright/test';

import {
  APP_ORIGIN,
  createMainStorageState,
  expectStableScreenshot,
  installTimerFreeze,
  installWebSocketStub,
  mockMainApi,
} from './main-test-fixtures';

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

const openMainPage = async (page: Page) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Последние встречи')).toBeVisible();
};

const waitForMainContent = async (page: Page) => {
  await expect(page.getByText('Проект Альфа').first()).toBeVisible();
  await expect(page.getByText('Проект Бета').first()).toBeVisible();
  await expect(page.getByText('Синк по аналитике')).toBeVisible();
};

const openStartRecordingModal = async (page: Page) => {
  await page.getByRole('button', { name: 'Начать запись' }).click();
  await expect(page.getByPlaceholder('Введите ссылку на встречу')).toBeVisible();
};

const openCreateProjectDialogFromEmptyState = async (page: Page) => {
  await page.getByRole('button', { name: 'Добавить' }).click();
  await expect(page.getByPlaceholder('Введите текст')).toBeVisible();
  await expect(page.getByPlaceholder('Помогает сориентироваться в проектах')).toBeVisible();
};

for (const viewport of VIEWPORTS) {
  test.describe(`main visual ${viewport.name}`, () => {
    test.use({
      ...viewport.use,
      colorScheme: 'light',
      storageState: createMainStorageState(APP_ORIGIN),
    });

    test.beforeEach(async ({ context }) => {
      await installTimerFreeze(context);
      await installWebSocketStub(context);
    });

    test('page: обзор главного дашборда', async ({ context, page }) => {
      await mockMainApi(context);
      await openMainPage(page);
      await waitForMainContent(page);

      await expectStableScreenshot(page, `${viewport.name}-main-overview.png`);
    });

    test('page: модал старта записи', async ({ context, page }) => {
      await mockMainApi(context);
      await openMainPage(page);
      await openStartRecordingModal(page);

      await expectStableScreenshot(page, `${viewport.name}-main-start-recording-modal.png`);
    });

    test('page: пустое состояние главной страницы', async ({ context, page }) => {
      await mockMainApi(context, {
        projects: [],
        meetings: {
          items: [],
          next_cursor: null,
        },
      });
      await openMainPage(page);

      await expect(page.getByText('Тут пока ничего нет')).toBeVisible();
      await expectStableScreenshot(page, `${viewport.name}-main-empty-state.png`);
    });

    test('page: создание проекта из пустого состояния', async ({ context, page }) => {
      await mockMainApi(context, {
        projects: [],
        meetings: {
          items: [],
          next_cursor: null,
        },
      });
      await openMainPage(page);
      await openCreateProjectDialogFromEmptyState(page);

      await expectStableScreenshot(page, `${viewport.name}-main-create-project-dialog.png`);
    });
  });
}
