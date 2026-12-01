import {
  useAuthenticationRouterResetPasswordWithCodeApiV1AuthResetPasswordWithCodeToken,
} from '@/shared/api/kubb';
import { kubbPublicHookClientOptions } from '@/shared/api/kubb-client-config';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { PasswordResetCodeRequestDTO } from '@/shared/api/kubb/types';

/**
 * Сбрасывает пароль по коду восстановления и очищает форму после успеха.
 * @returns Хендлер `resetPassword`, флаги статуса запроса, сообщение об ошибке и ответ API.
 */
export function useResetPassword() {
  const resetMutation = useAuthenticationRouterResetPasswordWithCodeApiV1AuthResetPasswordWithCodeToken({
    ...kubbPublicHookClientOptions,
    mutation: {
      onError(error) {
        console.error('Reset password error:', error);
      },
    },
  });

  // Отправляет новый пароль вместе с email и токеном подтверждения.
  const resetPassword = (token: string, body: PasswordResetCodeRequestDTO) => {
    resetMutation.mutate({
      token,
      data: body,
    });
  };

  const { detail } = parseApiError(resetMutation.error);
  const errorMessage = resetMutation.isError ? formatApiErrorMessage(detail) : undefined;

  return {
    resetPassword,
    isPending: resetMutation.isPending,
    isSuccess: resetMutation.isSuccess,
    isError: resetMutation.isError,
    errorMessage,
    data: resetMutation.data?.data,
  };
}
