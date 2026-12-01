import { screen, waitFor, within } from '@testing-library/react';

import { renderProjectsPage } from './test-env/projects-router';
import { setViewportWidth } from '../layout/test-env/layout-router';

describe('ProjectsPage: список проектов', () => {
  it('показывает список, переключает вкладки, фильтрует поиск и открывает страницу проекта', async () => {
    setViewportWidth(1280);
    const { user } = renderProjectsPage();

    expect(await screen.findByText('Мои проекты')).toBeInTheDocument();
    expect(await screen.findByText('Alpha Project')).toBeInTheDocument();
    expect(screen.queryByText('Beta Freeze')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Замороженные' }));
    expect(await screen.findByText('Beta Freeze')).toBeInTheDocument();
    expect(screen.queryByText('Alpha Project')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Архив' }));
    expect(await screen.findByText('Gamma Archive')).toBeInTheDocument();

    await user.clear(screen.getByPlaceholderText('Найти'));
    await user.type(screen.getByPlaceholderText('Найти'), 'gamma');

    await waitFor(() => {
      expect(screen.getByText('Gamma Archive')).toBeInTheDocument();
    });

    await user.clear(screen.getByPlaceholderText('Найти'));
    await user.type(screen.getByPlaceholderText('Найти'), 'zzz');

    await waitFor(() => {
      expect(screen.getByText('Проекты не найдены')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Действительные' }));
    await user.clear(screen.getByPlaceholderText('Найти'));

    expect(await screen.findByText('Alpha Project')).toBeInTheDocument();
    await user.click(screen.getByText('Alpha Project'));

    expect(await screen.findByRole('heading', { name: 'Страница проекта' })).toBeInTheDocument();
    expect(screen.getByTestId('route-location')).toHaveTextContent('/projects/77777777-7777-4777-8777-777777777777');
  });

  it('открывает подтверждение удаления, отменяет и затем удаляет проект из списка', async () => {
    setViewportWidth(1280);
    const { user } = renderProjectsPage();

    expect(await screen.findByText('Alpha Project')).toBeInTheDocument();
    const projectCard = screen.getByText('Alpha Project').closest('.cursor-pointer');

    if (!(projectCard instanceof HTMLElement)) {
      throw new Error('Не найдена карточка проекта Alpha Project');
    }

    await user.click(within(projectCard).getByRole('button'));
    await user.click(screen.getByRole('button', { name: 'Удалить' }));

    expect(
      await screen.findByText(/При удалении проекта «Alpha Project» все данные будут стерты без возможности восстановления/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'ОТМЕНА' }));

    await waitFor(() => {
      expect(
        screen.queryByText(/При удалении проекта «Alpha Project» все данные будут стерты без возможности восстановления/i),
      ).not.toBeInTheDocument();
    });

    await user.click(within(projectCard).getByRole('button'));
    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    await user.click(screen.getByRole('button', { name: 'ДА' }));

    await waitFor(() => {
      expect(screen.queryByText('Alpha Project')).not.toBeInTheDocument();
    });
  });
});
