import {
  authenticationRouterVerifyPasswordRecoveryCodeApiV1AuthVerifyPasswordRecoveryCodeMutationResponseSchema,
  useAuthenticationRouterVerifyPasswordRecoveryCodeApiV1AuthVerifyPasswordRecoveryCode,
} from '@/shared/api/kubb';
import { kubbPublicHookClientOptions } from '@/shared/api/kubb-client-config';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { PasswordResetCodeVerifyRequestDTO } from '@/shared/api/kubb/types';
import { useMemo } from 'react';
import { z } from 'zod/v4';

const verifyRecoveryCodeResponseSchema =
  authenticationRouterVerifyPasswordRecoveryCodeApiV1AuthVerifyPasswordRecoveryCodeMutationResponseSchema.or(
    z.object({
      token: z.string(),
    }),
  );

type VerifyRecoveryCodeResponse = z.infer<typeof verifyRecoveryCodeResponseSchema>;

/**
 * Проверяет код восстановления пароля и возвращает токен для следующего шага.
 * @returns Хендлер `verifyCode`, флаги статуса запроса, сообщение об ошибке и ответ API.
 */
export function useVerifyRecoveryCode() {
  const verifyMutation = useAuthenticationRouterVerifyPasswordRecoveryCodeApiV1AuthVerifyPasswordRecoveryCode({
    ...kubbPublicHookClientOptions,
    mutation: {
      onError(error) {
        console.error('Code verification error:', error);
      },
    },
  });

  // Запускает проверку введённого кода восстановления.
  const verifyCode = (params: PasswordResetCodeVerifyRequestDTO) => {
    verifyMutation.mutate({ data: params });
  };

  const { detail } = parseApiError(verifyMutation.error);
  const errorMessage = verifyMutation.isError ? formatApiErrorMessage(detail) : undefined;
  const data: VerifyRecoveryCodeResponse | undefined = useMemo(() => {
    const parsedResponse = verifyRecoveryCodeResponseSchema.safeParse(verifyMutation.data?.data);
    return parsedResponse.success ? parsedResponse.data : undefined;
  }, [verifyMutation.data?.data]);

  return {
    verifyCode,
    isPending: verifyMutation.isPending,
    isSuccess: verifyMutation.isSuccess,
    isError: verifyMutation.isError,
    errorMessage,
    data,
  };
}
