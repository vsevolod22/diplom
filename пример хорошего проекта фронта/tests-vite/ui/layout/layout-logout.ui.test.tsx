import './test-env/mock-layout-deps';

import { screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { appSessionManager } from '../../../src/features/auth';
import { renderLayoutRouter, setViewportWidth } from './test-env/layout-router';

describe('HomeLayout: выход из аккаунта', () => {
  it('открывает подтверждение и закрывает его по отмене', async () => {
    setViewportWidth(1280);
    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Выход' }));
    expect(await screen.findByRole('heading', { name: 'Вы точно хотите выйти из аккаунта?' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Отменить' }));

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Вы точно хотите выйти из аккаунта?' })).not.toBeInTheDocument();
    });
  });

  it('вызывает выход по подтверждению', async () => {
    setViewportWidth(1280);
    const logoutSpy = vi.spyOn(appSessionManager, 'logout').mockResolvedValue(undefined);
    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Выход' }));
    await user.click(await screen.findByRole('button', { name: 'Да' }));

    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1);
    });
  });
});
