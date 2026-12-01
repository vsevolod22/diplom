import { queryOptions } from '@tanstack/react-query';
import {
  useAuthenticationReadUserMeApiV1AuthUsersMe,
  authenticationReadUserMeApiV1AuthUsersMeQueryKey,
  authenticationReadUserMeApiV1AuthUsersMeQueryOptions,
} from '@/shared/api/kubb';
import i18n from '@/shared/config/i18n/i18n';
import type { UserPublicDTO } from '@/shared/api/kubb/types';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';

/**
 * Канонический тип текущего пользователя из API-контракта.
 */
export type CurrentUser = UserPublicDTO;

/**
 * Фабрика ключа запроса текущего пользователя.
 */
export const currentUserQueryKey = authenticationReadUserMeApiV1AuthUsersMeQueryKey;

/**
 * Сырым response-вариант нужен для queryClient.ensureQueryData в middleware,
 * потому что ensureQueryData работает как fetchQuery и не использует select.
 */
export const currentUserResponseQueryOptions = () =>
  queryOptions({
    ...authenticationReadUserMeApiV1AuthUsersMeQueryOptions(kubbAuthClientConfig),
    meta: {
      // Метка для выборочной очистки приватного кеша при сбросе сессии.
      authScope: 'private' as const,
    },
  });

/**
 * Хук для получения текущего пользователя.
 * Работает поверх единого query key `/auth/users/me`.
 */
export function useCurrentUser() {
  // Запрос текущего пользователя с единым ключом и каноническим Kubb-хуком.
  const query = useAuthenticationReadUserMeApiV1AuthUsersMe<CurrentUser>({
    client: kubbAuthClientConfig,
    query: {
      meta: {
        // Метка для выборочной очистки приватного кеша при сбросе сессии.
        authScope: 'private' as const,
      },
      select: (response): CurrentUser => response.data,
    },
  });

  const errorMessage = query.isError
    ? i18n.t('auth:errors.load_current_user', { defaultValue: 'Ошибка загрузки данных пользователя' })
    : undefined;

  return {
    user: query.data ?? null,
    error: query.error,
    isLoading: query.isPending,
    isSuccess: query.isSuccess,
    isError: query.isError,
    errorMessage,
    refetch: query.refetch,
  };
}
