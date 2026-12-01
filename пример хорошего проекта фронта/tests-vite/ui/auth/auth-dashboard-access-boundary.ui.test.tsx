import { screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

import { DashboardAccessBoundary } from '../../../src/app/providers/router/guard/DashboardAccessBoundary';
import { appSessionManager } from '../../../src/features/auth/model/session/app-session-manager';
import { createAuthUser } from '../fixtures/auth-user.fixtures';
import { renderWithProviders } from '../test-env/render-with-providers';
import { resetAuthTestState } from './test-env/reset-auth-test-state';

const useRouteLoaderDataMock = vi.hoisted(() => vi.fn());
const useAuthenticationReadUserMeApiV1AuthUsersMeMock = vi.hoisted(() => vi.fn());

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('react-router-dom');

  return {
    ...actual,
    useRouteLoaderData: useRouteLoaderDataMock,
  };
});

vi.mock('@/shared/api/kubb', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@/shared/api/kubb');

  return {
    ...actual,
    useAuthenticationReadUserMeApiV1AuthUsersMe: useAuthenticationReadUserMeApiV1AuthUsersMeMock,
  };
});

describe('Auth доступ: DashboardAccessBoundary', () => {
  beforeEach(() => {
    resetAuthTestState();
    useRouteLoaderDataMock.mockReset();
    useAuthenticationReadUserMeApiV1AuthUsersMeMock.mockReset();
  });

  it('показывает экран ограничения, если у пользователя нет компании', async () => {
    useRouteLoaderDataMock.mockReturnValue(createAuthUser({ company_id: null }));
    useAuthenticationReadUserMeApiV1AuthUsersMeMock.mockReturnValue({
      data: undefined,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    renderWithProviders(
      <MemoryRouter>
        <DashboardAccessBoundary />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Вас пока не добавили в компанию')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Обновить' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
  });

  it('по кнопке "Обновить" вызывает refetch текущего пользователя', async () => {
    const refetch = vi.fn(async () => undefined);

    useRouteLoaderDataMock.mockReturnValue(createAuthUser({ company_id: null }));
    useAuthenticationReadUserMeApiV1AuthUsersMeMock.mockReturnValue({
      data: undefined,
      isFetching: false,
      isError: false,
      error: null,
      refetch,
    });

    const { user } = renderWithProviders(
      <MemoryRouter>
        <DashboardAccessBoundary />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: 'Обновить' }));

    await waitFor(() => {
      expect(refetch).toHaveBeenCalledTimes(1);
    });
  });

  it('по кнопке "Выйти" вызывает завершение сессии', async () => {
    const logoutSpy = vi.spyOn(appSessionManager, 'logout').mockResolvedValue(undefined);

    useRouteLoaderDataMock.mockReturnValue(createAuthUser({ company_id: null }));
    useAuthenticationReadUserMeApiV1AuthUsersMeMock.mockReturnValue({
      data: undefined,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    const { user } = renderWithProviders(
      <MemoryRouter>
        <DashboardAccessBoundary />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: 'Выйти' }));

    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1);
    });
  });
});
