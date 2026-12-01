import './test-env/mock-settings-route-loader';

import { http, HttpResponse } from 'msw';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach } from 'vitest';

import { server } from '../msw/server';
import { resetMockSettingsRouteLoader } from './test-env/mock-settings-route-loader';
import { renderSettingsPage } from './test-env/settings-router';
import { setViewportWidth } from '../layout/test-env/layout-router';

const TEST_API_BASE_URL = 'http://localhost';

describe('SettingsPage: уведомления', () => {
  beforeEach(() => {
    resetMockSettingsRouteLoader();
  });

  it('загружает настройки и переключает группу и отдельный пункт', async () => {
    setViewportWidth(1280);
    const { user } = renderSettingsPage(['/settings#notifications']);

    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: 'Информационные уведомления' })).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(await screen.findByRole('switch', { name: 'Коментарии' })).toHaveAttribute('data-state', 'checked');

    await user.click(screen.getByRole('switch', { name: 'Информационные уведомления' }));

    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Информационные уведомления' })).toHaveAttribute(
        'data-state',
        'unchecked',
      );
      expect(screen.getByRole('switch', { name: 'Коментарии' })).toHaveAttribute('data-state', 'unchecked');
    });

    await user.click(screen.getByRole('switch', { name: 'Список to-do' }));

    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Список to-do' })).toHaveAttribute('data-state', 'unchecked');
    });
  });

  it('показывает ошибку загрузки и позволяет повторить запрос', async () => {
    setViewportWidth(1280);
    server.use(
      http.get(`${TEST_API_BASE_URL}/api/v1/notification-settings/`, () =>
        HttpResponse.json({ detail: 'Temporary failure' }, { status: 500 }),
      ),
    );

    const { user } = renderSettingsPage(['/settings#notifications']);

    expect(await screen.findByText('Не удалось загрузить настройки уведомлений')).toBeInTheDocument();

    server.use(
      http.get(`${TEST_API_BASE_URL}/api/v1/notification-settings/`, () =>
        HttpResponse.json([
          { id: 'setting-comments', group_key: 'comments', event_key: null, channel: 'ws', mode: 'center_only' },
          { id: 'setting-system', group_key: 'system', event_key: null, channel: 'ws', mode: 'center_only' },
        ]),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('switch', { name: 'Коментарии' })).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить настройки уведомлений')).not.toBeInTheDocument();
  });

  it('показывает ошибку сохранения и откатывает состояние переключателя', async () => {
    setViewportWidth(1280);
    server.use(
      http.put(`${TEST_API_BASE_URL}/api/v1/notification-settings/`, () =>
        HttpResponse.json({ detail: 'Не удалось сохранить настройки уведомлений' }, { status: 500 }),
      ),
    );

    const { user } = renderSettingsPage(['/settings#notifications']);

    const commentsSwitch = await screen.findByRole('switch', { name: 'Коментарии' });
    expect(commentsSwitch).toHaveAttribute('data-state', 'checked');

    await user.click(commentsSwitch);

    expect((await screen.findAllByText('Не удалось сохранить настройки уведомлений')).length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Коментарии' })).toHaveAttribute('data-state', 'checked');
    });
  });
});
