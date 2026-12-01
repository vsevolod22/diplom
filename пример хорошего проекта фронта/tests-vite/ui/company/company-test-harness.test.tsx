import { screen } from '@testing-library/react';

import { fetchListUsers, useCurrentUser } from '@/features/auth';
import { companiesGetOneCompanyApiV1CompanyCompanyIdQueryOptions } from '../../../src/shared/api/kubb/hooks/useCompaniesGetOneCompanyApiV1CompanyCompanyId';
import { kubbAuthClientConfig } from '../../../src/shared/api/kubb-client-config';
import {
  createUserPublicDto,
  TEST_COMPANY_ID,
  TEST_COMPANY_MEMBER_THREE_ID,
} from './fixtures/company.fixtures';
import { setCompanyLookupUsers } from './msw/company.scenario';
import { setMockCurrentUserRole } from '../setup/mock-current-user';
import { createTestQueryClient } from '../test-env/create-test-query-client';
import { renderWithProviders } from '../test-env/render-with-providers';

const CurrentUserProbe = () => {
  const { user, isLoading } = useCurrentUser();

  if (isLoading) {
    return <span>Загрузка пользователя</span>;
  }

  return (
    <section>
      <h1>{user?.full_name ?? 'Нет пользователя'}</h1>
      <p>{user?.role ?? 'нет роли'}</p>
      <p>{user?.company_id ?? 'нет компании'}</p>
    </section>
  );
};

describe('company test harness', () => {
  it('подменяет текущего пользователя через fixture роли', () => {
    setMockCurrentUserRole('admin', {
      full_name: 'Анна Администратор',
      company_id: TEST_COMPANY_ID,
    });

    renderWithProviders(<CurrentUserProbe />);

    expect(screen.getByRole('heading', { name: 'Анна Администратор' })).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText(TEST_COMPANY_ID)).toBeInTheDocument();
  });

  it('загружает пользователей для company-сценария через boundary auth и msw', async () => {
    const queryClient = createTestQueryClient();

    setCompanyLookupUsers([
      createUserPublicDto({
        id: TEST_COMPANY_MEMBER_THREE_ID,
        email: 'new.member@autobrief.test',
        full_name: 'Новый Сотрудник',
        spec: 'Дизайнер',
      }),
    ]);

    const response = await fetchListUsers(queryClient, {
      q: 'новый',
      limit: 10,
    });

    expect(response.count).toBe(1);
    expect(response.data[0]?.email).toBe('new.member@autobrief.test');
    expect(response.data[0]?.full_name).toBe('Новый Сотрудник');
  });

  it('загружает DTO компании через сгенерированные queryOptions Kubb и msw', async () => {
    const queryClient = createTestQueryClient();

    const response = await queryClient.fetchQuery(
      companiesGetOneCompanyApiV1CompanyCompanyIdQueryOptions(
        {
          company_id: TEST_COMPANY_ID,
        },
        kubbAuthClientConfig,
      ),
    );

    expect(response.data.id).toBe(TEST_COMPANY_ID);
    expect(response.data.title).toBe('АвтоБриф');
    expect(response.data.members).toHaveLength(3);
  });
});
