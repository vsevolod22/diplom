import { expect, test, type Page } from '@playwright/test';

import {
  APP_ORIGIN,
  createProjectsStorageState,
  expectStableScreenshot,
  installTimerFreeze,
  installWebSocketStub,
  mockProjectsApi,
} from './projects-test-fixtures';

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

const openProjectsPage = async (page: Page) => {
  await page.goto('/projects', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Мои проекты').first()).toBeVisible();
};

const waitForProjectsContent = async (page: Page) => {
  await expect(page.getByText('Проект Альфа')).toBeVisible();
  await expect(page.getByText('Проект Бета')).toBeVisible();
};

const openDeleteDialog = async (page: Page) => {
  const projectCard = page
    .getByText('Проект Альфа')
    .locator('xpath=ancestor::div[contains(@class,"cursor-pointer")]')
    .first();

  await projectCard.locator('button').click();
  await page.getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByRole('dialog').getByText('При удалении проекта «Проект Альфа»')).toBeVisible();
};

for (const viewport of VIEWPORTS) {
  test.describe(`projects visual ${viewport.name}`, () => {
    test.use({
      ...viewport.use,
      colorScheme: 'light',
      storageState: createProjectsStorageState(APP_ORIGIN),
    });

    test.beforeEach(async ({ context }) => {
      await installTimerFreeze(context);
      await installWebSocketStub(context);
    });

    test('page: базовый экран проектов', async ({ context, page }) => {
      await mockProjectsApi(context);
      await openProjectsPage(page);
      await waitForProjectsContent(page);

      await expectStableScreenshot(page, `${viewport.name}-projects-overview.png`);
    });

    test('page: поиск без результатов', async ({ context, page }) => {
      await mockProjectsApi(context);
      await openProjectsPage(page);

      await page.getByPlaceholder('Найти').fill('совсем несуществующий проект');
      await expect(page.getByText('Проекты не найдены')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-projects-search-empty.png`);
    });

    test('create: открытый диалог создания проекта', async ({ context, page }) => {
      await mockProjectsApi(context);
      await openProjectsPage(page);

      await page.getByRole('button', { name: 'Добавить' }).click();
      await expect(page.getByPlaceholder('Введите текст')).toBeVisible();
      await expect(page.getByPlaceholder('Помогает сориентироваться в проектах')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-projects-create-dialog.png`);
    });

    test('delete: подтверждение удаления проекта', async ({ context, page }) => {
      await mockProjectsApi(context);
      await openProjectsPage(page);
      await waitForProjectsContent(page);
      await openDeleteDialog(page);

      await expectStableScreenshot(page, `${viewport.name}-projects-delete-dialog.png`);
    });
  });
}
