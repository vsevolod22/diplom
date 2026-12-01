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

vi.mock('@/shared/hooks', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@/shared/hooks');
  const user = createAuthUser();

  return {
    ...actual,
    useProfileUser: () => ({
      userData: user,
      avatarUrl: null,
      initials: 'АА',
      isLoading: false,
      isFetching: false,
      isAvatarImageLoading: false,
      isAvatarImageError: false,
      refetch: vi.fn(),
    }),
  };
});

useRouteLoaderDataMock.mockReturnValue(createAuthUser());
