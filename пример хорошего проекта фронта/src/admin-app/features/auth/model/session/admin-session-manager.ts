import { adminQueryClient } from '../../../../shared/api/query-client';
import { adminCurrentUserQueryKey } from '../api/use-admin-current-user';
import { useAdminAuthStore } from '../store/auth-store';

type SessionInvalidationReason = 'api_401' | 'manual_logout' | 'bootstrap_failed' | 'forbidden';

interface InvalidateSessionInput {
  reason: SessionInvalidationReason;
  redirectToLogin?: boolean;
}

const noop = () => undefined;
let navigateToLogin: () => void = noop;
let isInvalidatingSession = false;

const setNavigateToLogin = (nextNavigateToLogin?: (() => void) | null) => {
  navigateToLogin = nextNavigateToLogin ?? noop;
};

const isPrivateQueryMeta = (meta: unknown): boolean => {
  if (!meta || typeof meta !== 'object') {
    return false;
  }

  return (meta as { authScope?: unknown }).authScope === 'private';
};

const clearPrivateQueryCache = async () => {
  await adminQueryClient.cancelQueries(
    {
      predicate: (query) => isPrivateQueryMeta(query.meta),
    },
    { silent: true },
  );

  adminQueryClient.removeQueries({
    predicate: (query) => isPrivateQueryMeta(query.meta),
  });

  adminQueryClient.removeQueries({ queryKey: adminCurrentUserQueryKey() });
};

const establishSession = (accessToken: string | null | undefined) => {
  if (typeof accessToken !== 'string' || accessToken.length === 0) {
    return false;
  }

  isInvalidatingSession = false;
  useAdminAuthStore.getState().setAccessToken(accessToken);
  return true;
};

const invalidateSession = async ({ reason, redirectToLogin = true }: InvalidateSessionInput) => {
  if (isInvalidatingSession && reason === 'api_401') {
    return;
  }

  isInvalidatingSession = true;

  console.warn('[admin-auth:session] invalidate session', { reason, redirectToLogin });

  useAdminAuthStore.getState().clearAccessToken();
  await clearPrivateQueryCache();

  if (redirectToLogin) {
    navigateToLogin();
  }
};

const logout = async () => {
  await invalidateSession({ reason: 'manual_logout' });
};

export const adminSessionManager = {
  establishSession,
  invalidateSession,
  logout,
  setNavigateToLogin,
};
