# V2 fixes after risk review

## 1) `src/features/auth/model/api/users/current-user-query-options.ts`

```ts
import { queryOptions } from '@tanstack/react-query';
import {
  authenticationReadUserMeApiV1AuthUsersMeQueryKey,
  authenticationReadUserMeApiV1AuthUsersMeQueryOptions,
} from '@/shared/api/kubb';
import type { AuthenticationReadUserMeApiV1AuthUsersMe200 } from '@/shared/api/kubb/types';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';

export type CurrentUser = AuthenticationReadUserMeApiV1AuthUsersMe200;

export const currentUserQueryKey = authenticationReadUserMeApiV1AuthUsersMeQueryKey;

/**
 * Сырым response-вариант нужен для queryClient.ensureQueryData в middleware,
 * потому что ensureQueryData работает как fetchQuery и не использует select.
 */
export const currentUserResponseQueryOptions = () =>
  queryOptions({
    ...authenticationReadUserMeApiV1AuthUsersMeQueryOptions(kubbAuthClientConfig),
    meta: {
      authScope: 'private' as const,
    },
  });

/**
 * UI-вариант для useQuery/useCurrentUser.
 */
export const currentUserQueryOptions = () =>
  queryOptions({
    ...currentUserResponseQueryOptions(),
    select: (response) => response.data,
  });
```

## 2) `src/features/auth/index.ts`

```ts
export { useAuthStore } from './model/store/authStore';
export {
  currentUserQueryOptions,
  currentUserResponseQueryOptions,
  currentUserQueryKey,
  type CurrentUser,
} from './model/api/users/current-user-query-options';
export { useCurrentUser } from './model/api/users/use-current-user';
export { appSessionManager } from './model/session/app-session-manager';
export { useAuthInitialization } from './model/session/use-auth-initialization';

export { LoginForm } from './modules/login/LoginForm';
export { RegisterForm } from './modules/register/RegisterForm';
export { ForgotPasswordForm } from './modules/reset-password/ForgotPasswordForm';
export { VerifyCodeForm } from './modules/reset-password/VerifyCodeForm';
export { ResetPasswordForm } from './modules/reset-password/ResetPasswordForm';
export { AuthPageContainer } from './ui/AuthPageContainer/AuthPageContainer';
```

## 3) `src/features/auth/model/store/authStore.ts`

```ts
import { create } from 'zustand';

export type SessionStatus = 'bootstrapping' | 'authenticated' | 'anonymous';

interface AuthState {
  access_token: string | null;
  sessionStatus: SessionStatus;
  setAccessToken: (token: string) => void;
  clearAccessToken: () => void;
  setSessionStatus: (status: SessionStatus) => void;
}

/**
 * Access token хранится только в памяти.
 * Отдельный sessionStatus нужен, чтобы не привязывать роутинг к «сырому» факту наличия строки токена.
 */
export const useAuthStore = create<AuthState>((set) => ({
  access_token: null,
  sessionStatus: 'bootstrapping',
  setAccessToken: (token) => {
    set({ access_token: token, sessionStatus: 'authenticated' });
  },
  clearAccessToken: () => {
    set({ access_token: null, sessionStatus: 'anonymous' });
  },
  setSessionStatus: (status) => {
    set((state) => ({
      sessionStatus: status,
      access_token: status === 'anonymous' ? null : state.access_token,
    }));
  },
}));
```

## 4) `src/features/auth/model/session/app-session-manager.ts`

```ts
import { queryClient } from '@/shared/api/query-client';
import { currentUserQueryKey } from '../api/users/current-user-query-options';
import { useAuthStore } from '../store/authStore';

type SessionInvalidationReason = 'api_401' | 'manual_logout' | 'bootstrap_failed';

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
  await queryClient.cancelQueries(
    {
      predicate: (query) => isPrivateQueryMeta(query.meta),
    },
    { silent: true },
  );

  queryClient.removeQueries({
    predicate: (query) => isPrivateQueryMeta(query.meta),
  });

  // Belt-and-suspenders на случай старого кеша без meta.
  queryClient.removeQueries({ queryKey: currentUserQueryKey() });
};

const establishSession = (accessToken: string | null | undefined) => {
  if (typeof accessToken !== 'string' || accessToken.length === 0) {
    return false;
  }

  isInvalidatingSession = false;
  useAuthStore.getState().setAccessToken(accessToken);
  return true;
};

const invalidateSession = async ({ reason, redirectToLogin = true }: InvalidateSessionInput) => {
  if (isInvalidatingSession && reason === 'api_401') {
    return;
  }

  isInvalidatingSession = true;

  console.warn('[auth:session] invalidate session', { reason, redirectToLogin });

  useAuthStore.getState().clearAccessToken();
  await clearPrivateQueryCache();

  if (redirectToLogin) {
    navigateToLogin();
  }
};

const logout = async () => {
  await invalidateSession({ reason: 'manual_logout' });
};

export const appSessionManager = {
  establishSession,
  invalidateSession,
  logout,
  setNavigateToLogin,
};
```

## 5) `src/features/auth/model/session/use-auth-initialization.ts`

```ts
import { authenticationRouterRefreshTokenApiV1AuthTokenRefresh } from '@/shared/api/kubb';
import { kubbPublicClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import { useEffect, useState } from 'react';
import { appSessionManager } from './app-session-manager';
import { useAuthStore } from '../store/authStore';

const SESSION_RESTORE_MAX_ATTEMPTS = 2;
const SESSION_RESTORE_RETRY_DELAY_MS = 400;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Инициализирует auth-сессию при старте приложения.
 * Добавлен мягкий retry на сетевые/bootstrap ошибки, но не на 401.
 */
export const useAuthInitialization = (): boolean => {
  const [isInitialized, setIsInitialized] = useState(false);
  const setSessionStatus = useAuthStore((state) => state.setSessionStatus);

  useEffect(() => {
    let isMounted = true;
    setSessionStatus('bootstrapping');

    const initializeAuth = async () => {
      try {
        for (let attempt = 1; attempt <= SESSION_RESTORE_MAX_ATTEMPTS; attempt += 1) {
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

            return;
          } catch (error) {
            const { status } = parseApiError(error);

            if (status === 401) {
              await appSessionManager.invalidateSession({
                reason: 'api_401',
                redirectToLogin: false,
              });
              return;
            }

            if (attempt === SESSION_RESTORE_MAX_ATTEMPTS) {
              await appSessionManager.invalidateSession({
                reason: 'bootstrap_failed',
                redirectToLogin: false,
              });
              return;
            }

            await sleep(SESSION_RESTORE_RETRY_DELAY_MS * attempt);
          }
        }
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
  }, [setSessionStatus]);

  return isInitialized;
};
```

## 6) `src/features/auth/model/api/login/use-login.ts`

```ts
import {
  useAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken,
} from '@/shared/api/kubb';
import { kubbPublicClientConfig } from '@/shared/api/kubb-client-config';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { BodyAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken } from '@/shared/api/kubb/types';
import { queryClient } from '@/shared/api/query-client';
import { appSessionManager } from '../../session/app-session-manager';
import { currentUserQueryKey } from '../users/current-user-query-options';

/**
 * Выполняет вход пользователя по email и паролю.
 * Прогрев current user оставляем маршрутизации, чтобы не дублировать ответственность.
 */
export function useLogin() {
  const loginMutation = useAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken({
    client: {
      ...kubbPublicClientConfig,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    },
    mutation: {
      onSuccess(response) {
        const hasSession = appSessionManager.establishSession(response.data.access_token);

        if (!hasSession) {
          console.warn('⚠️ No access_token in response!');
          return;
        }

        void queryClient.cancelQueries({ queryKey: currentUserQueryKey() }, { silent: true });
        queryClient.removeQueries({ queryKey: currentUserQueryKey() });
      },
      onError(error) {
        console.error('❌ Login error:', error);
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
}
```

## 7) `src/features/auth/model/api/register/use-register.ts`

```ts
import {
  useAuthenticationRegisterUserApiV1AuthUsersSignup,
} from '@/shared/api/kubb';
import { kubbPublicHookClientOptions } from '@/shared/api/kubb-client-config';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { UserRegisterDTO } from '@/shared/api/kubb/types';
import { queryClient } from '@/shared/api/query-client';
import { appSessionManager } from '../../session/app-session-manager';
import { currentUserQueryKey } from '../users/current-user-query-options';

/**
 * Регистрирует пользователя и поднимает in-memory сессию.
 * Не заполняет current-user cache ответом signup, потому что signup DTO не является строгим контрактом /me.
 */
export function useRegister() {
  const registerMutation = useAuthenticationRegisterUserApiV1AuthUsersSignup({
    ...kubbPublicHookClientOptions,
    mutation: {
      onSuccess(response) {
        const hasSession = appSessionManager.establishSession(response.data.access_token);

        if (!hasSession) {
          return;
        }

        void queryClient.cancelQueries({ queryKey: currentUserQueryKey() }, { silent: true });
        queryClient.removeQueries({ queryKey: currentUserQueryKey() });
      },
      onError(error) {
        console.error('Registration error:', error);
      },
    },
  });

  const register = (data: UserRegisterDTO) => {
    registerMutation.mutate({ data });
  };

  const { detail } = parseApiError(registerMutation.error);
  const errorMessage = registerMutation.isError ? formatApiErrorMessage(detail) : undefined;

  return {
    register,
    isPending: registerMutation.isPending,
    isSuccess: registerMutation.isSuccess,
    isError: registerMutation.isError,
    errorMessage,
    data: registerMutation.data?.data,
  };
}
```

## 8) `src/app/providers/router/middleware/auth-middleware.ts`

```ts
import { useAuthStore } from '@/features/auth';
import { currentUserResponseQueryOptions } from '@/features/auth/model/api/users/current-user-query-options';
import { AUTH_ROUTES } from '@/features/auth/model/constants/auth-routes';
import { parseApiError } from '@/shared/api/parse-api-error';
import { queryClient } from '@/shared/api/query-client';
import { replace, type RouteObject } from 'react-router';
import { currentUserContext } from '../context/current-user-context';

type AppMiddleware = NonNullable<RouteObject['middleware']>[number];

/**
 * На auth-ветку пускаем только тех, у кого bootstrap уже подтвердил сессию.
 */
export const guestOnlyMiddleware: AppMiddleware = async () => {
  const { sessionStatus } = useAuthStore.getState();

  if (sessionStatus === 'authenticated') {
    throw replace(AUTH_ROUTES.home);
  }
};

/**
 * Проверяет клиентскую auth-сессию до запуска loaders.
 * 401 не редиректит вручную: это уже делает глобальный onUnauthorized.
 */
export const authenticatedMiddleware: AppMiddleware = async ({ context }) => {
  const { access_token, sessionStatus } = useAuthStore.getState();

  if (sessionStatus !== 'authenticated' || !access_token) {
    throw replace(AUTH_ROUTES.login);
  }

  try {
    const response = await queryClient.ensureQueryData(currentUserResponseQueryOptions());
    context.set(currentUserContext, response.data);
  } catch (error) {
    const { status } = parseApiError(error);

    if (status === 401) {
      // Сессия будет очищена и редирект выполнен глобальным onUnauthorized.
      return;
    }

    throw error;
  }
};
```

## 9) `src/app/providers/router/components/DashboardAccessBoundary.tsx`

```tsx
import { DASHBOARD_LAYOUT_ROUTE_ID } from '@/app/providers/router/routes/routes';
import { appSessionManager, currentUserQueryOptions, type CurrentUser } from '@/features/auth';
import { Button } from '@/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useRouteLoaderData } from 'react-router-dom';

/**
 * Auth уже подтверждён middleware.
 * Здесь остаётся только бизнес-ветка "нет компании" и отдельная ветка на случай,
 * если текущий пользователь не был проброшен в loader context.
 */
export const DashboardAccessBoundary = () => {
  const { t } = useTranslation('company');
  const loaderUser = useRouteLoaderData(DASHBOARD_LAYOUT_ROUTE_ID) as CurrentUser | null | undefined;

  const { data: currentUser, isFetching, isError, error, refetch } = useQuery({
    ...currentUserQueryOptions(),
    initialData: loaderUser ?? undefined,
    enabled: false,
  });

  const handleRefetch = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const handleLogout = useCallback(() => {
    void appSessionManager.logout();
  }, []);

  if (!currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6 py-10">
        <div className="w-full max-w-xl space-y-4 rounded-3xl border border-fill-quaternary bg-fill-secondary px-8 py-10 text-center shadow-lg">
          <div className="space-y-2">
            <p className="text-sm font-semibold uppercase tracking-widest text-text-tertiary">
              {t('guard.access_limited')}
            </p>
            <h1 className="text-2xl font-semibold leading-tight text-text-primary md:text-3xl">
              {t('guard.unavailable_title', {
                defaultValue: 'Не удалось подтвердить доступ к кабинету',
              })}
            </h1>
            <p className="text-base text-text-secondary">
              {isError && error instanceof Error
                ? error.message
                : t('guard.unavailable_description', {
                    defaultValue: 'Повторите попытку или выполните вход заново.',
                  })}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <Button size="md" onClick={handleRefetch} disabled={isFetching}>
              {isFetching ? t('guard.refreshing') : t('guard.refresh')}
            </Button>
            <Button size="md" variant="secondary" onClick={handleLogout}>
              {t('guard.logout')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser.company_id) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6 py-10">
        <div className="w-full max-w-xl space-y-4 rounded-3xl border border-fill-quaternary bg-fill-secondary px-8 py-10 text-center shadow-lg">
          <div className="space-y-2">
            <p className="text-sm font-semibold uppercase tracking-widest text-text-tertiary">
              {t('guard.access_limited')}
            </p>
            <h1 className="text-2xl font-semibold leading-tight text-text-primary md:text-3xl">
              {t('guard.no_company_title')}
            </h1>
            <p className="text-base text-text-secondary">{t('guard.contact_admin')}</p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <Button size="md" onClick={handleRefetch} disabled={isFetching}>
              {isFetching ? t('guard.refreshing') : t('guard.refresh')}
            </Button>
            <Button size="md" variant="secondary" onClick={handleLogout}>
              {t('guard.logout')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
};
```

## 10) `src/main.tsx`

```ts
configureApiAuth({
  getAccessToken: () => useAuthStore.getState().access_token,
  onUnauthorized: () => {
    void appSessionManager.invalidateSession({ reason: 'api_401' });
  },
});
```

## 11) `src/react-router.d.ts`

Оставить как есть:

```ts
declare module 'react-router' {
  interface Future {
    v8_middleware: true;
  }
}
```
