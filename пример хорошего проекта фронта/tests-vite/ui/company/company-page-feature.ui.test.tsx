import { screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';

import { CompanyPageFeature } from '../../../src/features/company/modules/CompanyPageFeature/CompanyPageFeature';
import {
  TEST_COMPANY_ID,
  TEST_COMPANY_MEMBER_ID,
} from './fixtures/company.fixtures';
import { server } from '../msw/server';
import {
  setMockCurrentUserRole,
  setMockCurrentUserWithoutCompany,
} from '../setup/mock-current-user';
import { renderWithProviders } from '../test-env/render-with-providers';

const TEST_API_BASE_URL = 'http://localhost';
const companyDetailsUrl = `${TEST_API_BASE_URL}/api/v1/company/:company_id/`;

describe('CompanyPageFeature', () => {
  it('показывает скелетон во время загрузки компании и затем успешный экран', async () => {
    server.use(
      http.get(companyDetailsUrl, async ({ params }) => {
        if (params.company_id !== TEST_COMPANY_ID) {
          return HttpResponse.json({ detail: 'Компания не найдена' }, { status: 404 });
        }

        await delay(150);

        return HttpResponse.json({
          id: TEST_COMPANY_ID,
          title: 'АвтоБриф',
          desc: 'Команда платформы и внутренних инструментов',
          is_delete: false,
          created_at: '2026-03-24T10:00:00.000Z',
          creator_id: '22222222-2222-4222-8222-222222222222',
          members: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              company_id: TEST_COMPANY_ID,
              full_name: 'Анна Администратор',
              email: 'admin@autobrief.test',
              spec: 'Руководитель',
              role: 'admin',
              image_url: null,
            },
          ],
        });
      }),
    );

    const { container } = renderWithProviders(<CompanyPageFeature />);

    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    expect(screen.queryByText('Не удалось загрузить компанию')).not.toBeInTheDocument();

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();
  });

  it('показывает сообщение, если у пользователя нет компании', async () => {
    setMockCurrentUserWithoutCompany();

    renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByText('Для текущего пользователя не указана компания. Обратитесь к администратору.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Добавить' })).not.toBeInTheDocument();
  });

  it('показывает ошибку загрузки и позволяет повторить запрос', async () => {
    let requestCount = 0;

    server.use(
      http.get(companyDetailsUrl, ({ params }) => {
        if (params.company_id !== TEST_COMPANY_ID) {
          return HttpResponse.json({ detail: 'Компания не найдена' }, { status: 404 });
        }

        requestCount += 1;

        if (requestCount === 1) {
          return HttpResponse.json({ detail: 'Временная ошибка' }, { status: 500 });
        }

        return HttpResponse.json({
          id: TEST_COMPANY_ID,
          title: 'АвтоБриф',
          desc: 'Команда платформы и внутренних инструментов',
          is_delete: false,
          created_at: '2026-03-24T10:00:00.000Z',
          creator_id: '22222222-2222-4222-8222-222222222222',
          members: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              company_id: TEST_COMPANY_ID,
              full_name: 'Анна Администратор',
              email: 'admin@autobrief.test',
              spec: 'Руководитель',
              role: 'admin',
              image_url: null,
            },
          ],
        });
      }),
    );

    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByText('Не удалось загрузить компанию')).toBeInTheDocument();
    expect(screen.getByText('Временная ошибка')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Повторить попытку' }));

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();
    expect(requestCount).toBe(2);
  });

  it('позволяет администратору переключать вкладки и видеть кнопку добавления', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Добавить' })).toBeInTheDocument();
    expect(screen.getByText('Мария Участник')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Роли' }));

    expect(await screen.findByText('Администратор')).toBeInTheDocument();
    expect(screen.getByText('Пользователь')).toBeInTheDocument();
  });

  it('не показывает кнопку добавления для обычного участника', async () => {
    setMockCurrentUserRole('user', {
      id: TEST_COMPANY_MEMBER_ID,
      email: 'member.one@autobrief.test',
      full_name: 'Мария Участник',
    });

    renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Добавить' })).not.toBeInTheDocument();
    });
  });
});
