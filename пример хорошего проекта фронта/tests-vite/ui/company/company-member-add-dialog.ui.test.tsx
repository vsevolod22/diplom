import { screen, waitFor } from '@testing-library/react';

import { CompanyPageFeature } from '../../../src/features/company/modules/CompanyPageFeature/CompanyPageFeature';
import {
  createUserPublicDto,
  TEST_COMPANY_MEMBER_THREE_ID,
} from './fixtures/company.fixtures';
import { setCompanyLookupUsers } from './msw/company.scenario';
import { renderWithProviders } from '../test-env/render-with-providers';

describe('CompanyMemberAddDialog', () => {
  it('показывает ошибки обязательных полей', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Добавить' }));
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Введите ФИО')).toBeInTheDocument();
    expect(screen.getByText('Введите корректную почту')).toBeInTheDocument();
    expect(screen.getByText('Выберите должность')).toBeInTheDocument();
  });

  it('не позволяет добавить самого себя', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Добавить' }));

    await user.type(screen.getByPlaceholderText('Введите ФИО'), 'Анна Администратор');
    await user.type(screen.getByPlaceholderText('Введите корпоративную почту'), 'admin@autobrief.test');
    await user.type(screen.getByPlaceholderText('Введите должность'), 'Руководитель');

    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Нельзя добавить самого себя в компанию')).toBeInTheDocument();
  });

  it('добавляет участника, закрывает диалог и обновляет список', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    setCompanyLookupUsers([
      createUserPublicDto({
        id: TEST_COMPANY_MEMBER_THREE_ID,
        email: 'new.member@autobrief.test',
        full_name: 'Новый Сотрудник',
        spec: 'Дизайнер',
      }),
    ]);

    await user.click(screen.getByRole('button', { name: 'Добавить' }));

    await user.type(screen.getByPlaceholderText('Введите ФИО'), 'Новый Сотрудник');
    await user.type(screen.getByPlaceholderText('Введите корпоративную почту'), 'new.member@autobrief.test');
    await user.type(screen.getByPlaceholderText('Введите должность'), 'Дизайнер');

    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByText('Добавление участника')).not.toBeInTheDocument();
    });

    expect(await screen.findByText('Новый Сотрудник')).toBeInTheDocument();
    expect(screen.getByText('new.member@autobrief.test')).toBeInTheDocument();
  });
});
