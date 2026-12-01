import { authenticationRouterRefreshTokenApiV1AuthTokenRefresh } from '@/shared/api/kubb';
import { kubbPublicClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import { useEffect, useState } from 'react';
import { adminSessionManager } from './admin-session-manager';
import { useAdminAuthStore } from '../store/auth-store';
import { selectAdminAuthAccessToken, selectAdminAuthSetSessionStatus } from '../store/selectors';
import { isAccessTokenExpired } from '../utils/token-expired';

interface UseAdminAuthInitializationOptions {
  refreshWithoutAccessToken?: boolean;
}

const refreshSession = async () => {
  try {
    const response = await authenticationRouterRefreshTokenApiV1AuthTokenRefresh(
      {
        data: {},
      },
      kubbPublicClientConfig,
    );

    const hasSession = adminSessionManager.establishSession(response.data.access_token);

    if (!hasSession) {
      await adminSessionManager.invalidateSession({
        reason: 'bootstrap_failed',
        redirectToLogin: false,
      });
    }
  } catch (error) {
    const { status } = parseApiError(error);

    if (status === 401 || status === 403) {
      await adminSessionManager.invalidateSession({
        reason: 'api_401',
        redirectToLogin: false,
      });
      return;
    }

    await adminSessionManager.invalidateSession({
      reason: 'bootstrap_failed',
      redirectToLogin: false,
    });
  }
};

export const useAdminAuthInitialization = (options?: UseAdminAuthInitializationOptions): boolean => {
  const refreshWithoutAccessToken = options?.refreshWithoutAccessToken ?? false;
  const [isInitialized, setIsInitialized] = useState(false);
  const [isStoreHydrated, setIsStoreHydrated] = useState(() => useAdminAuthStore.persist.hasHydrated());
  const setSessionStatus = useAdminAuthStore(selectAdminAuthSetSessionStatus);

  useEffect(() => {
    if (isStoreHydrated) {
      return;
    }

    const unsubscribe = useAdminAuthStore.persist.onFinishHydration(() => {
      setIsStoreHydrated(true);
    });

    return unsubscribe;
  }, [isStoreHydrated]);

  useEffect(() => {
    if (!isStoreHydrated) {
      return;
    }

    let isMounted = true;
    setSessionStatus('bootstrapping');

    const initializeAuth = async () => {
      const persistedAccessToken = selectAdminAuthAccessToken(useAdminAuthStore.getState());

      try {
        if (persistedAccessToken && !isAccessTokenExpired(persistedAccessToken)) {
          adminSessionManager.establishSession(persistedAccessToken);
          return;
        }

        const shouldAttemptRefresh = persistedAccessToken
          ? isAccessTokenExpired(persistedAccessToken)
          : refreshWithoutAccessToken;

        if (!shouldAttemptRefresh) {
          selectAdminAuthSetSessionStatus(useAdminAuthStore.getState())('anonymous');
          return;
        }

        await refreshSession();
      } finally {
        if (isMounted) {
          setIsInitialized(true);
        }
      }
    };

    void initializeAuth();

    return () => {
      isMounted = false;
    };
  }, [isStoreHydrated, refreshWithoutAccessToken, setSessionStatus]);

  return isInitialized;
};
