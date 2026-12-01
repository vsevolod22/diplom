import { screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';

import { renderProjectsPage } from './test-env/projects-router';
import { setViewportWidth } from '../layout/test-env/layout-router';

vi.mock('@/features/integrations', () => ({
  ProjectIntegrationsTab: () => <div>Интеграции проекта</div>,
}));

describe('ProjectsPage: создание проекта', () => {
  it('валидирует шаг информации и позволяет вернуться назад без потери данных', async () => {
    setViewportWidth(1280);
    const { user } = renderProjectsPage();

    expect(await screen.findByText('Мои проекты')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Добавить' }));
    expect((await screen.findAllByText('Создание проекта')).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Далее' }));
    expect(screen.getByPlaceholderText('Введите текст')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Помогает сориентироваться в проектах')).toBeInTheDocument();
    expect(screen.queryByText('Добавить участников')).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText('Введите текст'), 'Новый стратегический проект');
    await user.type(screen.getByPlaceholderText('Помогает сориентироваться в проектах'), 'Описание пилотного проекта');
    await user.click(screen.getByRole('button', { name: 'Далее' }));

    expect(await screen.findByText('Добавить участников')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Назад' }));
    expect(await screen.findByDisplayValue('Новый стратегический проект')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Описание пилотного проекта')).toBeInTheDocument();
  });

  it('добавляет и удаляет участников, создаёт проект и обновляет список', async () => {
    setViewportWidth(1280);
    const { user } = renderProjectsPage();

    expect(await screen.findByText('Мои проекты')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Добавить' }));
    await user.type(screen.getByPlaceholderText('Введите текст'), 'Проект автотестов');
    await user.type(screen.getByPlaceholderText('Помогает сориентироваться в проектах'), 'Интеграционное покрытие проектов');
    await user.click(screen.getByRole('button', { name: 'Далее' }));

    expect(await screen.findByText('Добавить участников')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Открыть подсказки участников' }));
    await user.click(await screen.findByText('Илья Разработчик'));
    expect(await screen.findByText('Илья Разработчик')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить участника' }));
    await waitFor(() => {
      expect(screen.queryByText('Илья Разработчик')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Открыть подсказки участников' }));
    await user.click(await screen.findByText('Мария Участник'));
    expect(await screen.findByText('Мария Участник')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Далее' }));
    expect(await screen.findByText('Интеграции проекта')).toBeInTheDocument();

    const createButton = screen.getByRole('button', { name: 'Создать' });
    await user.click(createButton);

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Создание проекта' })).not.toBeInTheDocument();
    });

    expect(await screen.findByText('Проект автотестов')).toBeInTheDocument();
    const createdCard = screen.getByText('Проект автотестов').closest('.cursor-pointer');

    if (!(createdCard instanceof HTMLElement)) {
      throw new Error('Не найдена карточка созданного проекта');
    }

    expect(within(createdCard).getByText(/Создан/)).toBeInTheDocument();
  });
});
