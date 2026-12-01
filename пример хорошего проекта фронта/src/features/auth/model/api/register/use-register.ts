import {
  useAuthenticationRegisterUserApiV1AuthUsersSignup,
} from '@/shared/api/kubb';
import { kubbPublicHookClientOptions } from '@/shared/api/kubb-client-config';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { UserRegisterDTO } from '@/shared/api/kubb/types';
import { appSessionManager } from '../../session/app-session-manager';

/**
 * Регистрирует пользователя и поднимает in-memory сессию.
 * Не заполняет current-user cache ответом signup, потому что signup DTO не является строгим контрактом /me.
 */
export function useRegister() {
  // Мутация регистрации пользователя.
  const registerMutation = useAuthenticationRegisterUserApiV1AuthUsersSignup({
    ...kubbPublicHookClientOptions,
    mutation: {
      async onSuccess(response) {
        await appSessionManager.clearSessionQueryCache();

        // Поднимает текущую сессию в памяти приложения.
        const data = response.data;
        const hasSession = appSessionManager.establishSession(data.access_token);

        if (!hasSession) {
          return;
        }
      },
      onError(error) {
        console.error('Registration error:', error);
      },
    },
  });

  // Запускает регистрацию пользователя с подготовленным payload.
  const register = (data: UserRegisterDTO) => {
    registerMutation.mutate({ data });
  };

  const { detail } = parseApiError(registerMutation.error);
  const errorMessage = registerMutation.isError ? formatApiErrorMessage(detail) : undefined;

  return {
    register,
    isPending: registerMutation.isPending,
    isSuccess: registerMutation.isSuccess,
    isError: registerMutation.isError,
    errorMessage,
    data: registerMutation.data?.data,
  };
}
