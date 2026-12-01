import { queryOptions } from '@tanstack/react-query';
import {
  authenticationReadUserMeApiV1AuthUsersMeQueryKey,
  authenticationReadUserMeApiV1AuthUsersMeQueryOptions,
  useAuthenticationReadUserMeApiV1AuthUsersMe,
} from '@/shared/api/kubb';
import type { UserPublicDTO } from '@/shared/api/kubb/types';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';

export type AdminCurrentUser = UserPublicDTO;

export const adminCurrentUserQueryKey = authenticationReadUserMeApiV1AuthUsersMeQueryKey;

export const adminCurrentUserResponseQueryOptions = () =>
  queryOptions({
    ...authenticationReadUserMeApiV1AuthUsersMeQueryOptions(kubbAuthClientConfig),
    meta: {
      authScope: 'private' as const,
    },
  });

export const useAdminCurrentUser = () => {
  const query = useAuthenticationReadUserMeApiV1AuthUsersMe<AdminCurrentUser>({
    client: kubbAuthClientConfig,
    query: {
      meta: {
        authScope: 'private' as const,
      },
      select: (response): AdminCurrentUser => response.data,
    },
  });

  return {
    user: query.data ?? null,
    error: query.error,
    isLoading: query.isPending,
    isSuccess: query.isSuccess,
    isError: query.isError,
    refetch: query.refetch,
  };
};
