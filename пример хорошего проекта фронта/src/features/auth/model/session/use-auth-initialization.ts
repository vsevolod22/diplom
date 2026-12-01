import { authenticationRouterRefreshTokenApiV1AuthTokenRefresh } from '@/shared/api/kubb';
import { kubbPublicClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import { useEffect, useState } from 'react';
import { appSessionManager } from './app-session-manager';
import { useAuthStore } from '../store/authStore';
import { isAccessTokenExpired } from '../utils/token-expired';

interface UseAuthInitializationOptions {
  // Для standalone-клиентов разрешает стартовый refresh даже без persisted access token.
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

    const hasSession = appSessionManager.establishSession(response.data.access_token);

    if (!hasSession) {
      await appSessionManager.invalidateSession({
        reason: 'bootstrap_failed',
        redirectToLogin: false,
      });
    }
  } catch (error) {
    const { status } = parseApiError(error);

    if (status === 401 || status === 403) {
      await appSessionManager.invalidateSession({
        reason: 'api_401',
        redirectToLogin: false,
      });
      return;
    }

    await appSessionManager.invalidateSession({
      reason: 'bootstrap_failed',
      redirectToLogin: false,
    });
  }
};

/**
 * Инициализирует auth-сессию при старте приложения.
 * При истёкшем access token делает единственную попытку refresh.
 */
export const useAuthInitialization = (options?: UseAuthInitializationOptions): boolean => {
  const refreshWithoutAccessToken = options?.refreshWithoutAccessToken ?? false;
  // Признак, что начальная инициализация завершена и можно показывать приложение.
  const [isInitialized, setIsInitialized] = useState(false);
  // Признак, что persisted-хранилище уже восстановлено и токен можно безопасно читать.
  const [isStoreHydrated, setIsStoreHydrated] = useState(() => useAuthStore.persist.hasHydrated());
  // Сеттер статуса сессии в клиентском хранилище.
  const setSessionStatus = useAuthStore((state) => state.setSessionStatus);

  useEffect(() => {
    if (isStoreHydrated) {
      return;
    }

    const unsubscribe = useAuthStore.persist.onFinishHydration(() => {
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
      const persistedAccessToken = useAuthStore.getState().access_token;

      try {
        // Если токен после перезагрузки ещё жив, сразу поднимаем сессию без refresh.
        if (persistedAccessToken && !isAccessTokenExpired(persistedAccessToken)) {
          appSessionManager.establishSession(persistedAccessToken);
          return;
        }

        const shouldAttemptRefresh = persistedAccessToken
          ? isAccessTokenExpired(persistedAccessToken)
          : refreshWithoutAccessToken;

        if (!shouldAttemptRefresh) {
          // Если токена нет, завершаем bootstrap в anonymous-режиме.
          useAuthStore.getState().setSessionStatus('anonymous');
          return;
        }

        await refreshSession();
        return;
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
