import { useAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken } from '@/shared/api/kubb';
import type { BodyAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken } from '@/shared/api/kubb/types';
import { kubbPublicClientConfig } from '@/shared/api/kubb-client-config';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import { adminQueryClient } from '../../../../shared/api/query-client';
import { adminSessionManager } from '../session/admin-session-manager';
import { adminCurrentUserQueryKey } from './use-admin-current-user';

export const useAdminLogin = () => {
  const loginMutation = useAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken({
    client: {
      ...kubbPublicClientConfig,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    },
    mutation: {
      onSuccess(response) {
        const hasSession = adminSessionManager.establishSession(response.data.access_token);

        if (!hasSession) {
          return;
        }

        void adminQueryClient.cancelQueries({ queryKey: adminCurrentUserQueryKey() }, { silent: true });
        adminQueryClient.removeQueries({ queryKey: adminCurrentUserQueryKey() });
      },
    },
  });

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
};
