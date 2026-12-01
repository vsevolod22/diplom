import { screen, waitFor, within } from '@testing-library/react';

import { CompanyPageFeature } from '../../../src/features/company/modules/CompanyPageFeature/CompanyPageFeature';
import { renderWithProviders } from '../test-env/render-with-providers';

const openMemberCardActions = async (
  user: ReturnType<typeof renderWithProviders>['user'],
  fullName: string,
) => {
  const memberCard = screen.getByText(fullName).closest('article');

  if (!memberCard) {
    throw new Error(`Не найдена карточка участника "${fullName}"`);
  }

  await user.click(within(memberCard).getByRole('button', { name: 'Действия с участником' }));
};

describe('CompanyMemberEditDialog', () => {
  it('открывает редактирование текущего пользователя в режиме read-only для identity и роли', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    await openMemberCardActions(user, 'Анна Администратор');
    await user.click(await screen.findByRole('menuitem', { name: 'Редактировать' }));

    expect(await screen.findByText('Изменения данных')).toBeInTheDocument();

    expect(screen.getByDisplayValue('Анна Администратор')).toHaveAttribute('readonly');
    expect(screen.getByDisplayValue('admin@autobrief.test')).toHaveAttribute('readonly');
    expect(screen.getByRole('combobox')).toBeDisabled();
    expect(screen.getByDisplayValue('Руководитель')).not.toBeDisabled();
  });

  it('обновляет должность и роль другого участника через диалог редактирования', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    await openMemberCardActions(user, 'Илья Разработчик');
    await user.click(await screen.findByRole('menuitem', { name: 'Редактировать' }));

    expect(await screen.findByText('Изменения данных')).toBeInTheDocument();

    await user.clear(screen.getByDisplayValue('Разработчик'));
    await user.type(screen.getByPlaceholderText('Введите должность'), 'Тимлид');

    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'Администратор' }));

    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByText('Изменения данных')).not.toBeInTheDocument();
    });

    const updatedCard = screen.getByText('Илья Разработчик').closest('article');

    if (!updatedCard) {
      throw new Error('Не найдена обновлённая карточка участника');
    }

    expect(within(updatedCard).getByText('Тимлид')).toBeInTheDocument();
    expect(within(updatedCard).getByText('Администратор')).toBeInTheDocument();
  });
});
