import { vi } from 'vitest';

import { createAuthUser } from '../../fixtures/auth-user.fixtures';

const useRouteLoaderDataMock = vi.hoisted(() => vi.fn());

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('react-router-dom');

  return {
    ...actual,
    useRouteLoaderData: useRouteLoaderDataMock,
  };
});

export const resetMockSettingsRouteLoader = () => {
  useRouteLoaderDataMock.mockReset();
  useRouteLoaderDataMock.mockReturnValue(createAuthUser());
};

resetMockSettingsRouteLoader();
