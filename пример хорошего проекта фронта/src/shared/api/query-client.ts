import { QueryClient } from '@tanstack/react-query';
import { parseApiError } from './parse-api-error';

const QUERY_RETRY_LIMIT = 1;

/**
 * Определяет, нужно ли повторять query после ошибки API.
 * Принимает число неудачных попыток и ошибку, возвращает `true` для разрешенного retry.
 */
export const shouldRetryQuery = (failureCount: number, error: unknown): boolean => {
  const { status } = parseApiError(error);

  if (status === 401) {
    // Не повторяет запрос, если пользователь не авторизован.
    return false;
  }

  return failureCount < QUERY_RETRY_LIMIT;
};

/**
 * Хранит общие настройки React Query для всего приложения.
 * Параметры не принимает, возвращает экземпляр `QueryClient`.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000,
    },
    mutations: {
      retry: 0,
    },
  },
});
