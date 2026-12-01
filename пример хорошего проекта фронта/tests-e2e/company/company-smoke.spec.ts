import { expect, test } from '@playwright/test';

import {
  APP_ORIGIN,
  TEST_COMPANY_TITLE,
  createCompanyStorageState,
  installWebSocketStub,
  mockCompanyApi,
} from './company-test-fixtures';

test.use({
  storageState: createCompanyStorageState(APP_ORIGIN),
});

test.describe('company smoke', () => {
  test('открывает страницу компании и диалог добавления в реальном браузере', async ({
    context,
    page,
  }) => {
    await installWebSocketStub(context);
    await mockCompanyApi(context);

    await page.goto('/company');

    await expect(page.getByRole('heading', { name: TEST_COMPANY_TITLE })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Добавить' })).toBeVisible();

    await page.getByRole('button', { name: 'Добавить' }).click();

    await expect(page.getByRole('heading', { name: 'Добавление участника' })).toBeVisible();
  });
});
