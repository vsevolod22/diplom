import { queryClient } from '@/shared/api/query-client';
import { useAuthStore } from '../store/authStore';

/**
 * Причины сброса сессии.
 */
type SessionInvalidationReason = 'api_401' | 'manual_logout' | 'bootstrap_failed';

interface InvalidateSessionInput {
  // Причина, попадающая в диагностику и журнал.
  reason: SessionInvalidationReason;
  // Нужно ли перенаправлять пользователя на страницу входа.
  redirectToLogin?: boolean;
}

const noop = () => undefined;
let navigateToLogin: () => void = noop;
let isInvalidatingSession = false;

/**
 * Обновляет функцию перехода на страницу входа, которую вызывает менеджер сессии.
 */
const setNavigateToLogin = (nextNavigateToLogin?: (() => void) | null) => {
  navigateToLogin = nextNavigateToLogin ?? noop;
};

/**
 * Полностью очищает запросы предыдущей пользовательской сессии.
 */
const clearSessionQueryCache = async () => {
  await queryClient.cancelQueries({}, { silent: true });
  queryClient.removeQueries();
};

/**
 * Поднимает сессию, если access token валиден.
 */
const establishSession = (accessToken: string | null | undefined) => {
  if (typeof accessToken !== 'string' || accessToken.length === 0) {
    return false;
  }

  isInvalidatingSession = false;
  useAuthStore.getState().setAccessToken(accessToken);
  return true;
};

/**
 * Сбрасывает состояние сессии и очищает пользовательский кеш запросов.
 */
const invalidateSession = async ({ reason, redirectToLogin = true }: InvalidateSessionInput) => {
  if (isInvalidatingSession && reason === 'api_401') {
    return;
  }

  isInvalidatingSession = true;

  console.warn('[auth:session] invalidate session', { reason, redirectToLogin });

  useAuthStore.getState().clearAccessToken();
  await clearSessionQueryCache();

  if (redirectToLogin) {
    navigateToLogin();
  }
};

/**
 * Явный выход пользователя из системы.
 */
const logout = async () => {
  await invalidateSession({ reason: 'manual_logout' });
};

export const appSessionManager = {
  establishSession,
  invalidateSession,
  logout,
  clearSessionQueryCache,
  setNavigateToLogin,
};
