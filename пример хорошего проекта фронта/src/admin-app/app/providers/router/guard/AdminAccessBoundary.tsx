import { useEffect, useRef } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { Loader } from '@/shared/ui';
import {
  ADMIN_AUTH_ROUTES,
  adminSessionManager,
  hasAdminRouteAccess,
  useAdminCurrentUser,
  useAdminAuthStore,
} from '../../../../features/auth';
import { selectAdminAuthAccessToken } from '../../../../features/auth/model/store/selectors';

/**
 * Проверяет доступ в admin workspace после bootstrap standalone auth-store.
 */
export const AdminAccessBoundary = () => {
  const accessToken = useAdminAuthStore(selectAdminAuthAccessToken);
  const { user, isLoading, isError } = useAdminCurrentUser();
  const invalidationReasonRef = useRef<'api_401' | 'forbidden' | null>(null);

  const hasAccess = hasAdminRouteAccess(user);
  const shouldInvalidateForApiError = Boolean(accessToken) && !isLoading && isError;
  const shouldInvalidateForForbidden = Boolean(accessToken) && !isLoading && Boolean(user) && !hasAccess;

  useEffect(() => {
    if (!shouldInvalidateForApiError || invalidationReasonRef.current === 'api_401') {
      return;
    }

    invalidationReasonRef.current = 'api_401';

    void adminSessionManager.invalidateSession({
      reason: 'api_401',
      redirectToLogin: false,
    });
  }, [shouldInvalidateForApiError]);

  useEffect(() => {
    if (!shouldInvalidateForForbidden || invalidationReasonRef.current === 'forbidden') {
      return;
    }

    invalidationReasonRef.current = 'forbidden';

    void adminSessionManager.invalidateSession({
      reason: 'forbidden',
      redirectToLogin: false,
    });
  }, [shouldInvalidateForForbidden]);

  useEffect(() => {
    if (accessToken) {
      return;
    }

    invalidationReasonRef.current = null;
  }, [accessToken]);

  if (!accessToken) {
    return <Navigate to={ADMIN_AUTH_ROUTES.login} replace />;
  }

  if (isLoading || shouldInvalidateForApiError || shouldInvalidateForForbidden) {
    return <Loader type="page" />;
  }

  return <Outlet />;
};
