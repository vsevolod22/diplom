import {
  useAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken,
} from '@/shared/api/kubb';
import { kubbPublicClientConfig } from '@/shared/api/kubb-client-config';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { BodyAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken } from '@/shared/api/kubb/types';
import { appSessionManager } from '../../session/app-session-manager';

/**
 * Выполняет вход пользователя по email и паролю.
 * Прогрев current user оставляем маршрутизации, чтобы не дублировать ответственность.
 */
export function useLogin() {
  // Мутация входа пользователя по email/паролю.
  const loginMutation = useAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken({
    client: {
      ...kubbPublicClientConfig,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    },
    mutation: {
      async onSuccess(response) {
        await appSessionManager.clearSessionQueryCache();

        // Поднимает текущую сессию в памяти приложения.
        const hasSession = appSessionManager.establishSession(response.data.access_token);

        if (!hasSession) {
          console.warn('⚠️ No access_token in response!');
          return;
        }
      },
      onError(error) {
        console.error('❌ Login error:', error);
      },
    },
  });

  // Запускает мутацию входа с текущими значениями формы.
  const login = (email: string, password: string) => {
    const formData: BodyAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken = {
      email,
      password,
      grant_type: 'password',
      scope: '',
    };

    loginMutation.mutate({ data: formData });
  };

  const { detail } = parseApiError(loginMutation.error);
  const errorMessage = loginMutation.isError ? formatApiErrorMessage(detail) : undefined;

  return {
    login,
    isPending: loginMutation.isPending,
    isSuccess: loginMutation.isSuccess,
    isError: loginMutation.isError,
    errorMessage,
    data: loginMutation.data?.data,
  };
}
