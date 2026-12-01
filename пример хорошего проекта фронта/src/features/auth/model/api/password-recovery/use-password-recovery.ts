import {
  useAuthenticationRecoverPasswordApiV1AuthPasswordRecovery,
} from '@/shared/api/kubb';
import { kubbPublicHookClientOptions } from '@/shared/api/kubb-client-config';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { EmailDTO } from '@/shared/api/kubb/types';

/**
 * Отправляет email для запуска сценария восстановления пароля.
 * @returns Хендлер `sendRecoveryCode`, флаги статуса запроса, сообщение об ошибке и ответ API.
 */
export function usePasswordRecovery() {
  const recoveryMutation = useAuthenticationRecoverPasswordApiV1AuthPasswordRecovery({
    ...kubbPublicHookClientOptions,
    mutation: {
      onError(error) {
        console.error('Password recovery error:', error);
      },
    },
  });

  // Отправляет запрос на генерацию и отправку кода восстановления.
  const sendRecoveryCode = (email: string) => {
    const body: EmailDTO = { email };
    recoveryMutation.mutate({ data: body });
  };

  const { detail } = parseApiError(recoveryMutation.error);
  const errorMessage = recoveryMutation.isError
    ? formatApiErrorMessage(detail)
    : undefined;

  return {
    sendRecoveryCode,
    isPending: recoveryMutation.isPending,
    isSuccess: recoveryMutation.isSuccess,
    isError: recoveryMutation.isError,
    errorMessage,
    data: recoveryMutation.data?.data,
  };
}
