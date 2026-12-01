import { expect, test, type Page } from '@playwright/test';

import {
  APP_ORIGIN,
  createMeetingStorageState,
  expectStableScreenshot,
  installTimerFreeze,
  installWebSocketStub,
  mockMeetingApi,
} from './meeting-test-fixtures';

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

const openMeetingsListPage = async (page: Page) => {
  await page.goto('/meetings', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Мои встречи' })).toBeVisible();
};

const openCreateMeetingPage = async (page: Page) => {
  await page.goto('/meetings/create', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Добавление встречи')).toBeVisible();
  await expect(page.getByPlaceholder('Введите название встречи')).toBeVisible();
};

const openUploadMeetingPage = async (page: Page) => {
  await page.goto('/meetings/upload', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Добавление встречи')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Прикрепить файл' })).toBeVisible();
};

const openStartRecordingModal = async (page: Page) => {
  await page.getByRole('button', { name: 'Добавить' }).click();
  await page.getByRole('menuitem', { name: 'Начать встречу' }).click();
  await expect(page.getByPlaceholder('Введите ссылку на встречу')).toBeVisible();
};

for (const viewport of VIEWPORTS) {
  test.describe(`meeting visual ${viewport.name}`, () => {
    test.use({
      ...viewport.use,
      colorScheme: 'light',
      storageState: createMeetingStorageState(APP_ORIGIN),
    });

    test.beforeEach(async ({ context }) => {
      await installTimerFreeze(context);
      await installWebSocketStub(context);
    });

    test('list: базовый экран встреч', async ({ context, page }) => {
      await mockMeetingApi(context);
      await openMeetingsListPage(page);
      await expect(page.getByText('Синк по аналитике')).toBeVisible();
      await expect(page.getByText('Демо клиентского кабинета')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-meeting-list-overview.png`);
    });

    test('list: поиск без результатов', async ({ context, page }) => {
      await mockMeetingApi(context);
      await openMeetingsListPage(page);

      await page.getByPlaceholder('Найти').fill('совсем несуществующая встреча');
      await expect(page.getByText('Встречи не найдены')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-meeting-list-search-empty.png`);
    });

    test('list: модал старта записи', async ({ context, page }) => {
      await mockMeetingApi(context);
      await openMeetingsListPage(page);
      await openStartRecordingModal(page);

      await expectStableScreenshot(page, `${viewport.name}-meeting-start-recording-modal.png`);
    });

    test('create: базовая страница создания встречи', async ({ context, page }) => {
      await mockMeetingApi(context);
      await openCreateMeetingPage(page);
      await expect(page.getByText('Участники')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-meeting-create-page.png`);
    });

    test('upload: базовая страница загрузки встречи', async ({ context, page }) => {
      await mockMeetingApi(context);
      await openUploadMeetingPage(page);
      await expect(page.getByText('Участники')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-meeting-upload-page.png`);
    });

    test('upload: диалог прикрепления файла', async ({ context, page }) => {
      await mockMeetingApi(context);
      await openUploadMeetingPage(page);

      await page.getByRole('button', { name: 'Прикрепить файл' }).click();
      await expect(page.getByText('Вставьте сюда файл для транскрипции')).toBeVisible();

      await expectStableScreenshot(page, `${viewport.name}-meeting-upload-dialog.png`);
    });
  });
}
