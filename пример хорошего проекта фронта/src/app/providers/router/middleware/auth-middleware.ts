import { currentUserResponseQueryOptions, useAuthStore, type CurrentUser } from '@/features/auth';
import { AUTH_ROUTES } from '@/features/auth';
import { parseApiError } from '@/shared/api/parse-api-error';
import { queryClient } from '@/shared/api/query-client';
import { replace } from 'react-router-dom';
import { currentUserContext } from '../loader/current-user-context';
import { AppMiddleware } from './middleware';

/**
 * Гарантирует наличие access token и подготавливает current user до запуска loaders.
 */
export const authenticatedMiddleware: AppMiddleware = async ({ context }) => {
  // Текущий access token из клиентского хранилища.
  const accessToken = useAuthStore.getState().access_token;

  if (!accessToken) {
    throw replace(AUTH_ROUTES.login);
  }

  try {
    // ensureQueryData не применяет UI-level select, поэтому здесь нужен сырой response-вариант.
    const currentUserResponse = await queryClient.ensureQueryData(currentUserResponseQueryOptions());
    const currentUser: CurrentUser = currentUserResponse.data;
    // Прокидывает текущего пользователя в router context для последующих загрузчиков.
    context.set(currentUserContext, currentUser);
  } catch (error) {
    const { status } = parseApiError(error);

    if (status === 401) {
      throw replace(AUTH_ROUTES.login);
    }

    throw error;
  }
};
