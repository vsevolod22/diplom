import { expect, test, type Page } from '@playwright/test';

import {
  APP_ORIGIN,
  TEST_PROJECT_ALPHA_ID,
  createProjectDetailsStorageState,
  expectStableScreenshot,
  installTimerFreeze,
  installWebSocketStub,
  mockProjectDetailsApi,
} from './project-details-test-fixtures';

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

const openProjectDetailsPage = async (page: Page) => {
  await page.goto(`/projects/${TEST_PROJECT_ALPHA_ID}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Проект Альфа' })).toBeVisible();
};

const waitForProjectDetailsContent = async (page: Page) => {
  await expect(page.getByText('Главный контур аналитики и отчетности')).toBeVisible();
  await expect(page.getByText('Синк по аналитике')).toBeVisible();
  await expect(page.getByText('Демо клиентского кабинета')).toBeVisible();
};

const openStartMeetingModal = async (page: Page) => {
  await page.getByRole('button', { name: 'Добавить' }).click();
  await page.getByRole('menuitem', { name: 'Начать встречу' }).click();
  await expect(page.getByPlaceholder('Введите ссылку на встречу')).toBeVisible();
};

const openProjectSettingsDialog = async (page: Page) => {
  await page.getByRole('button', { name: 'Настройки' }).click();
  await expect(page.getByText('Настройки проекта')).toBeVisible();
  await expect(page.getByPlaceholder('Введите текст')).toBeVisible();
};

const openProjectAccessTab = async (page: Page) => {
  await page.getByRole('button', { name: 'Участники' }).click();
  const settingsDialog = page.getByRole('dialog', { name: 'Настройки проекта' });
  if (await settingsDialog.count()) {
    await expect(settingsDialog).toBeVisible();
    await settingsDialog.getByRole('button', { name: 'Участники' }).click();
  } else {
    await expect(page.getByRole('heading', { name: 'Настройки проекта' })).toBeVisible();
  }

  await expect(page.getByText('Добавленные участники будут иметь доступ ко всем встречам данного проекта')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Поиск участника' })).toBeVisible();
};

for (const viewport of VIEWPORTS) {
  test.describe(`project details visual ${viewport.name}`, () => {
    test.use({
      ...viewport.use,
      colorScheme: 'light',
      storageState: createProjectDetailsStorageState(APP_ORIGIN),
    });

    test.beforeEach(async ({ context }) => {
      await installTimerFreeze(context);
      await installWebSocketStub(context);
    });

    test('page: базовый экран проекта', async ({ context, page }) => {
      await mockProjectDetailsApi(context);
      await openProjectDetailsPage(page);
      await waitForProjectDetailsContent(page);

      await expectStableScreenshot(page, `${viewport.name}-project-details-overview.png`);
    });

    test('page: модал старта встречи из проекта', async ({ context, page }) => {
      await mockProjectDetailsApi(context);
      await openProjectDetailsPage(page);
      await waitForProjectDetailsContent(page);
      await openStartMeetingModal(page);

      await expectStableScreenshot(page, `${viewport.name}-project-details-start-meeting-modal.png`);
    });

    test('settings: вкладка профиля проекта', async ({ context, page }) => {
      await mockProjectDetailsApi(context);
      await openProjectDetailsPage(page);
      await openProjectSettingsDialog(page);

      await expectStableScreenshot(page, `${viewport.name}-project-details-settings-about.png`);
    });

    test('settings: вкладка участников проекта', async ({ context, page }) => {
      await mockProjectDetailsApi(context);
      await openProjectDetailsPage(page);
      await openProjectAccessTab(page);

      await expectStableScreenshot(page, `${viewport.name}-project-details-settings-access.png`);
    });
  });
}
