import { queryOptions, type QueryClient } from '@tanstack/react-query';
import {
  useAuthenticationReadUsersApiV1AuthUsers,
  authenticationReadUsersApiV1AuthUsersQueryOptions,
} from '@/shared/api/kubb';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import type {
  AuthenticationReadUsersApiV1AuthUsersQueryParams,
  UsersPublicDTO,
} from '@/shared/api/kubb/types';
import { normalizeListUsersQueryParams } from '../../utils/normalize-list-users-query-params';

export type ListUsersQueryParams = AuthenticationReadUsersApiV1AuthUsersQueryParams;

const getGeneratedListUsersQueryOptions = (params?: ListUsersQueryParams) =>
  authenticationReadUsersApiV1AuthUsersQueryOptions(
    { params: normalizeListUsersQueryParams(params) },
    kubbAuthClientConfig,
  );

/**
 * Возвращает feature-level query options для списка пользователей поверх Kubb pipeline.
 * @param params Параметры поиска, смещения и лимита.
 * @returns Query options с canonical queryKey/queryFn и нормализованным ответом.
 */
export const listUsersQueryOptions = (params?: ListUsersQueryParams) => {
  return queryOptions({
    ...getGeneratedListUsersQueryOptions(params),
    select: (response) => response.data,
  });
};

/**
 * Выполняет queryClient-based загрузку списка пользователей через тот же feature pipeline.
 * @param queryClient QueryClient приложения.
 * @param params Параметры поиска, смещения и лимита.
 * @returns Нормализованный ответ списка пользователей.
 */
export const fetchListUsers = async (queryClient: QueryClient, params?: ListUsersQueryParams) => {
  const response = await queryClient.fetchQuery(getGeneratedListUsersQueryOptions(params));
  return response.data;
};

interface UseListUsersOptions {
  enabled?: boolean;
}

/**
 * Загружает список пользователей системы с поиском и пагинацией.
 * @param params Параметры поиска, смещения и лимита.
 * @param options Дополнительные настройки выполнения запроса.
 * @returns Список пользователей, количество, флаги загрузки/ошибки и `refetch`.
 */
export function useListUsers(params?: ListUsersQueryParams, options?: UseListUsersOptions) {
  const normalizedParams = normalizeListUsersQueryParams(params);
  const query = useAuthenticationReadUsersApiV1AuthUsers<UsersPublicDTO>(
    {
      params: normalizedParams,
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: options?.enabled,
        select: (response): UsersPublicDTO => response.data,
      },
    },
  );

  const { detail } = parseApiError(query.error);
  const errorMessage = query.isError ? formatApiErrorMessage(detail) : undefined;

  // Подставляет пустую структуру, пока запрос ещё не вернул данные.
  const responseData: UsersPublicDTO = query.data ?? { data: [], count: 0 };

  return {
    users: responseData.data,
    count: responseData.count,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isError: query.isError,
    errorMessage,
    refetch: query.refetch,
  };
}
