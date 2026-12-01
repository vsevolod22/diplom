import { queryClient } from '../../../../src/shared/api/query-client';
import { useAuthStore } from '../../../../src/features/auth/model/store/authStore';
import { usePasswordRecoveryStore } from '../../../../src/features/auth/model/store/passwordRecoveryStore';

/**
 * Сбрасывает auth-состояние и кеш между тестами, чтобы сценарии не влияли друг на друга.
 */
export const resetAuthTestState = () => {
  useAuthStore.setState({
    access_token: null,
    sessionStatus: 'anonymous',
  });
  usePasswordRecoveryStore.getState().clearData();
  queryClient.clear();
};

