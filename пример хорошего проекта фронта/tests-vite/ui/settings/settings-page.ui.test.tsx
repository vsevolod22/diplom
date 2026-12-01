import './test-env/mock-settings-route-loader';

import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach } from 'vitest';

import { resetMockSettingsRouteLoader } from './test-env/mock-settings-route-loader';
import { server } from '../msw/server';
import { renderSettingsPage } from './test-env/settings-router';
import { setViewportWidth } from '../layout/test-env/layout-router';

const TEST_API_BASE_URL = 'http://localhost';

describe('SettingsPage: профиль, тема и язык', () => {
  beforeEach(() => {
    resetMockSettingsRouteLoader();
  });

  it('открывается по якорю уведомлений и прокручивает к секции', async () => {
    setViewportWidth(1280);
    renderSettingsPage(['/settings#notifications']);

    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
    expect(screen.getByTestId('route-location')).toHaveTextContent('/settings#notifications');
    expect((await screen.findAllByText('Уведомления')).length).toBeGreaterThan(1);
    expect(document.getElementById('notifications')).toBeInTheDocument();
  });

  it('сохраняет имя пользователя, сбрасывает изменения почты и показывает ошибку для слишком большого аватара', async () => {
    setViewportWidth(1280);
    server.use(
      http.post(`${TEST_API_BASE_URL}/api/v1/auth/users/me/avatar/`, () =>
        HttpResponse.json({ detail: 'File too large' }, { status: 422 }),
      ),
    );

    const { user, container } = renderSettingsPage();
    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument();

    const nameInput = screen.getByDisplayValue('Анна Администратор');
    await user.clear(nameInput);
    await user.type(nameInput, 'Анна Руководитель');

    const nameGroup = nameInput.closest('[data-slot="input-group"]');

    if (!(nameGroup instanceof HTMLElement)) {
      throw new Error('Не найдена группа поля имени');
    }

    await user.click(within(nameGroup).getAllByRole('button')[0]);
    expect(await screen.findByText('Настройки сохранены')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Анна Руководитель')).toBeInTheDocument();

    const emailInput = screen.getByDisplayValue('admin@autobrief.test');
    await user.clear(emailInput);
    await user.type(emailInput, 'draft@autobrief.test');

    const emailGroup = emailInput.closest('[data-slot="input-group"]');

    if (!(emailGroup instanceof HTMLElement)) {
      throw new Error('Не найдена группа поля почты');
    }

    await user.click(within(emailGroup).getAllByRole('button')[1]);
    expect(screen.getByDisplayValue('admin@autobrief.test')).toBeInTheDocument();

    const fileInput = container.querySelector('input[type="file"]');

    if (!(fileInput instanceof HTMLInputElement)) {
      throw new Error('Не найден скрытый input выбора аватара');
    }

    await user.upload(fileInput, new File(['binary'], 'avatar.png', { type: 'image/png' }));
    expect(await screen.findByText('Размер файла превышает 5.0 МБ')).toBeInTheDocument();
  });

  it('переключает тему и язык с сохранением состояния', async () => {
    setViewportWidth(1280);
    const { user } = renderSettingsPage();

    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument();

    await user.click(screen.getAllByText('Светлая')[0]);
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    await user.click(screen.getAllByText('Темная')[0]);
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    await user.click(screen.getByText('English'));

    await waitFor(() => {
      expect(window.localStorage.getItem('language')).toBe('en');
    });
  });
});
