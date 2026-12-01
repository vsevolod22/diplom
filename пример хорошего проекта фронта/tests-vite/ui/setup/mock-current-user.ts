import { vi } from 'vitest';

import { authenticationReadUsersApiV1AuthUsers } from '../../../src/shared/api/kubb/client/authenticationReadUsersApiV1AuthUsers';
import type { AuthenticationReadUsersApiV1AuthUsersQueryParams } from '../../../src/shared/api/kubb/types/AuthenticationReadUsersApiV1AuthUsers';
import type { UsersPublicDTO } from '../../../src/shared/api/kubb/types/UsersPublicDTO';
import { appSessionManager } from '../../../src/features/auth/model/session/app-session-manager';
import { kubbAuthClientConfig } from '../../../src/shared/api/kubb-client-config';
import { createAuthUser } from '../fixtures/auth-user.fixtures';
import { useAuthStore } from '../../../src/features/auth/model/store/authStore';
import { UserPublicDTO } from '@/shared/api/kubb';

export interface MockCurrentUserState {
  user: UserPublicDTO | null;
  error: unknown;
  isLoading: boolean;
  isSuccess: boolean;
  isError: boolean;
  errorMessage?: string;
  refetch: () => Promise<unknown>;
}

const createMockCurrentUserState = (overrides: Partial<MockCurrentUserState> = {}): MockCurrentUserState => ({
  user: createAuthUser(),
  error: null,
  isLoading: false,
  isSuccess: true,
  isError: false,
  errorMessage: undefined,
  refetch: async () => undefined,
  ...overrides,
});

const currentUserStateRef = {
  current: createMockCurrentUserState(),
};

const fetchListUsers = async (
  _queryClient: unknown,
  params?: AuthenticationReadUsersApiV1AuthUsersQueryParams,
): Promise<UsersPublicDTO> => {
  const response = await authenticationReadUsersApiV1AuthUsers(
    {
      params,
    },
    kubbAuthClientConfig,
  );

  return response.data;
};

export const resetMockCurrentUser = () => {
  currentUserStateRef.current = createMockCurrentUserState();
};

export const setMockCurrentUser = (overrides: Partial<MockCurrentUserState>) => {
  currentUserStateRef.current = createMockCurrentUserState({
    ...currentUserStateRef.current,
    ...overrides,
  });
};

export const setMockCurrentUserRole = (
  role: UserPublicDTO['role'],
  overrides: Partial<UserPublicDTO> = {},
) => {
  currentUserStateRef.current = createMockCurrentUserState({
    user: createAuthUser({
      role,
      ...overrides,
    }),
  });
};

export const setMockCurrentUserWithoutCompany = () => {
  currentUserStateRef.current = createMockCurrentUserState({
    user: createAuthUser({
      company_id: null,
    }),
  });
};

export const setMockCurrentUserLoading = () => {
  currentUserStateRef.current = createMockCurrentUserState({
    user: null,
    isLoading: true,
    isSuccess: false,
  });
};

vi.mock('@/features/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth')>();

  return {
    ...actual,
    appSessionManager,
    fetchListUsers,
    useAuthStore,
    useCurrentUser: vi.fn(() => currentUserStateRef.current),
  };
});
