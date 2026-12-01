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

describe('CompanyMemberDeleteDialog', () => {
  it('открывает подтверждение удаления и позволяет отменить действие', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    await openMemberCardActions(user, 'Илья Разработчик');
    await user.click(await screen.findByRole('menuitem', { name: 'Удалить' }));

    expect(
      await screen.findByText('Вы действительно хотите удалить «Илья Разработчик» из компании? Доступ будет остановлен.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Отменить' }));

    await waitFor(() => {
      expect(
        screen.queryByText('Вы действительно хотите удалить «Илья Разработчик» из компании? Доступ будет остановлен.'),
      ).not.toBeInTheDocument();
    });

    expect(screen.getByText('Илья Разработчик')).toBeInTheDocument();
  });

  it('удаляет участника после подтверждения', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    await openMemberCardActions(user, 'Илья Разработчик');
    await user.click(await screen.findByRole('menuitem', { name: 'Удалить' }));
    await user.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() => {
      expect(screen.queryByText('Илья Разработчик')).not.toBeInTheDocument();
    });
  });

  it('не позволяет удалить самого себя', async () => {
    const { user } = renderWithProviders(<CompanyPageFeature />);

    expect(await screen.findByRole('heading', { name: 'АвтоБриф' })).toBeInTheDocument();

    await openMemberCardActions(user, 'Анна Администратор');

    await expect(screen.findByRole('menuitem', { name: 'Удалить' })).rejects.toThrow(
      'Unable to find role="menuitem" and name "Удалить"',
    );
    expect(screen.queryByText('Нельзя удалить самого себя из компании')).not.toBeInTheDocument();
    expect(screen.queryByText('Вы действительно хотите удалить «Анна Администратор» из компании? Доступ будет остановлен.')).not.toBeInTheDocument();
  });
});
