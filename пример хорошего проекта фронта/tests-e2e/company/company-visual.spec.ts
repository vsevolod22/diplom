import { expect, test, type Page } from '@playwright/test';

import {
  APP_ORIGIN,
  TEST_COMPANY_MEMBER_NAME,
  TEST_COMPANY_MEMBER_ID,
  TEST_COMPANY_TITLE,
  createCompanyStorageState,
  expectStableScreenshot,
  installTimerFreeze,
  installWebSocketStub,
  mockCompanyApi,
  stabilizePage,
} from './company-test-fixtures';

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

const openCompanyPage = async (page: Page) => {
  await page.goto('/company', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: TEST_COMPANY_TITLE })).toBeVisible();
  await stabilizePage(page);
};

const fillAddMemberForm = async (page: Page) => {
  await page.getByPlaceholder('Введите ФИО').fill('Новый Сотрудник');
  await page.getByPlaceholder('Введите корпоративную почту').fill('member.one@autobrief.test');
  await page.getByPlaceholder('Введите должность').fill('Дизайнер');
};

const openRolesTab = async (page: Page) => {
  await openCompanyPage(page);
  await page.getByRole('tab', { name: 'Роли' }).click();
  await expect(page.getByText('Администратор')).toBeVisible();
};

const openMemberActionsMenu = async (page: Page) => {
  const memberCard = page.locator('article').filter({ hasText: TEST_COMPANY_MEMBER_NAME }).first();
  await expect(memberCard).toBeVisible();
  await memberCard.getByRole('button', { name: 'Действия с участником' }).click();
};

const openEditDialog = async (page: Page) => {
  await openCompanyPage(page);
  await openMemberActionsMenu(page);
  await page.getByRole('menuitem', { name: 'Редактировать' }).click();
  await expect(page.getByRole('heading', { name: 'Изменения данных' })).toBeVisible();
};

const openDeleteDialog = async (page: Page) => {
  await openCompanyPage(page);
  await openMemberActionsMenu(page);
  await page.getByRole('menuitem', { name: 'Удалить' }).click();
  await expect(page.getByRole('heading', { name: 'Удалить участника?' })).toBeVisible();
};

for (const viewport of VIEWPORTS) {
  test.describe(`company visual ${viewport.name}`, () => {
    test.use({
      ...viewport.use,
      colorScheme: 'light',
      storageState: createCompanyStorageState(APP_ORIGIN),
    });

    test.beforeEach(async ({ context }) => {
      await installTimerFreeze(context);
      await installWebSocketStub(context);
    });

    test('overview: участники', async ({ context, page }) => {
      await mockCompanyApi(context);
      await openCompanyPage(page);
      await expectStableScreenshot(page, `${viewport.name}-company-overview-users.png`);
    });

    test('overview: роли', async ({ context, page }) => {
      await mockCompanyApi(context);
      await openRolesTab(page);
      await expectStableScreenshot(page, `${viewport.name}-company-overview-roles.png`);
    });

    test('member add: диалог/дровер', async ({ context, page }) => {
      await mockCompanyApi(context);
      await openCompanyPage(page);
      await page.getByRole('button', { name: 'Добавить' }).click();
      await expect(page.getByRole('heading', { name: 'Добавление участника' })).toBeVisible();
      await expectStableScreenshot(page, `${viewport.name}-company-member-add.png`);
    });

    test('member edit: диалог/дровер', async ({ context, page }) => {
      await mockCompanyApi(context);
      await openEditDialog(page);
      await expectStableScreenshot(page, `${viewport.name}-company-member-edit.png`);
    });

    test('member delete: confirm dialog', async ({ context, page }) => {
      await mockCompanyApi(context);
      await openDeleteDialog(page);
      await expectStableScreenshot(page, `${viewport.name}-company-member-delete.png`);
    });

    test('page: пустой доступ без компании', async ({ context, page }) => {
      await mockCompanyApi(context, {
        currentUser: {
          company_id: null,
        },
      });

      await page.goto('/company', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Вас пока не добавили в компанию' })).toBeVisible();
      await expectStableScreenshot(page, `${viewport.name}-company-no-company-access.png`);
    });

    test('page: ошибка загрузки компании', async ({ context, page }) => {
      await mockCompanyApi(context, {
        companyStatus: 500,
        companyErrorDetail: 'Временная ошибка',
      });

      await page.goto('/company', { waitUntil: 'domcontentloaded' });
      await expect(page.getByText('Не удалось загрузить компанию')).toBeVisible();
      await expect(page.getByText('Временная ошибка')).toBeVisible();
      await expectStableScreenshot(page, `${viewport.name}-company-load-error.png`);
    });

    test('overview: участник без прав администратора', async ({ context, page }) => {
      await mockCompanyApi(context, {
        currentUser: {
          id: TEST_COMPANY_MEMBER_ID,
          email: 'member.one@autobrief.test',
          full_name: TEST_COMPANY_MEMBER_NAME,
          role: 'user',
        },
      });

      await openCompanyPage(page);
      await expect(page.getByRole('button', { name: 'Добавить' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Действия с участником' })).toHaveCount(0);
      await expectStableScreenshot(page, `${viewport.name}-company-overview-user-no-admin-rights.png`);
    });

    test('member add: server error', async ({ context, page }) => {
      await mockCompanyApi(context, {
        addMemberStatus: 500,
        addMemberErrorDetail: 'Сервер временно недоступен',
      });

      await openCompanyPage(page);
      await page.getByRole('button', { name: 'Добавить' }).click();
      await expect(page.getByRole('heading', { name: 'Добавление участника' })).toBeVisible();

      await fillAddMemberForm(page);
      await page.getByRole('button', { name: 'Сохранить' }).click();

      await expect(page.getByText('Сервер временно недоступен')).toBeVisible();
      await expectStableScreenshot(page, `${viewport.name}-company-member-add-server-error.png`);
    });

    test('member edit: server error', async ({ context, page }) => {
      await mockCompanyApi(context, {
        updateMemberStatus: 500,
        updateMemberErrorDetail: 'Не удалось обновить участника',
      });

      await openEditDialog(page);
      await page.getByPlaceholder('Введите должность').fill('Тимлид');
      await page.getByRole('button', { name: 'Сохранить' }).click();

      await expect(page.getByText('Не удалось обновить участника')).toBeVisible();
      await expectStableScreenshot(page, `${viewport.name}-company-member-edit-server-error.png`);
    });
  });
}
