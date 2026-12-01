# Routing/Auth/Session refactor

## Delete

- `src/app/providers/router/guards/AccessRoute.tsx`
- `src/app/providers/router/guards/CompanyGuard.tsx`
- `src/app/providers/router/loader/userLoader.tsx`

## CHANGE: `src/app/providers/router/RouterProvider.tsx`

```tsx
import { appSessionManager, useAuthInitialization } from '@/features/auth';
import { Loader } from '@/shared/ui';
import { Suspense, useEffect } from 'react';
import { createBrowserRouter, RouterProvider as ReactRouterProvider, type RouteObject } from 'react-router-dom';
import { HomeLayout } from '../layout/Layout';
import { DashboardAccessBoundary } from './components/DashboardAccessBoundary';
import { userLoader } from './loader/userLoader';
import { authenticatedMiddleware, guestOnlyMiddleware } from './middleware/auth-middleware';
import { DASHBOARD_LAYOUT_ROUTE_ID, DASHBOARD_ROUTES } from './routes/routes';
import {
  ErrorPage,
  LoginPage,
  RegisterPage,
  ForgotPasswordPage,
  VerifyCodePage,
  ResetPasswordPage,
  NotFoundPage,
} from '@/pages/utils';

const appRouter = createBrowserRouter([
  {
    path: '/',
    errorElement: (
      <Suspense fallback={<Loader type="page" />}>
        <ErrorPage />
      </Suspense>
    ),
    children: [
      {
        path: 'auth',
        middleware: [guestOnlyMiddleware],
        children: [
          {
            path: 'login',
            element: <LoginPage />,
          },
          {
            path: 'register',
            element: <RegisterPage />,
          },
          {
            path: 'forgot-password',
            element: <ForgotPasswordPage />,
          },
          {
            path: 'verify-code',
            element: <VerifyCodePage />,
          },
          {
            path: 'reset-password',
            element: <ResetPasswordPage />,
          },
          {
            index: true,
            element: <LoginPage />,
          },
        ],
      },
      {
        id: DASHBOARD_LAYOUT_ROUTE_ID,
        middleware: [authenticatedMiddleware],
        loader: userLoader,
        element: <DashboardAccessBoundary />,
        children: [
          {
            element: <HomeLayout />,
            children: Object.values(DASHBOARD_ROUTES satisfies Record<string, RouteObject>),
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

/**
 * Поднимает корневой роутер приложения после завершения auth bootstrap.
 * Пока refresh-проверка не завершена, рендерит полноэкранный Loader.
 */
export const RouterProvider = () => {
  const isAuthInitialized = useAuthInitialization();

  useEffect(() => {
    appSessionManager.setNavigateToLogin(() => {
      void appRouter.navigate('/auth/login', { replace: true });
    });

    return () => {
      appSessionManager.setNavigateToLogin(null);
    };
  }, []);

  if (!isAuthInitialized) {
    return <Loader type="page" />;
  }

  return <ReactRouterProvider router={appRouter} />;
};

```

## ADD: `src/app/providers/router/components/DashboardAccessBoundary.tsx`

```tsx
import { appSessionManager, currentUserQueryOptions } from '@/features/auth';
import { DASHBOARD_LAYOUT_ROUTE_ID } from '@/app/providers/router/routes/routes';
import { Button } from '@/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { Outlet, useRouteLoaderData } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { CurrentUser } from '@/features/auth';

/**
 * Проверяет бизнес-доступ к dashboard по данным текущего пользователя.
 * Auth уже гарантирован middleware, поэтому здесь остаётся только UI-ветка без компании.
 */
export const DashboardAccessBoundary = () => {
  const { t } = useTranslation('company');
  const loaderUser = useRouteLoaderData(DASHBOARD_LAYOUT_ROUTE_ID) as CurrentUser | null | undefined;
  const { data: currentUser = loaderUser ?? null, isFetching, refetch } = useQuery({
    ...currentUserQueryOptions(),
    initialData: loaderUser ?? undefined,
  });

  const handleRefetch = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const handleLogout = useCallback(() => {
    appSessionManager.logout();
  }, []);

  if (currentUser?.company_id) {
    return <Outlet />;
  }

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
};

```

## ADD: `src/app/providers/router/context/current-user-context.ts`

```ts
import type { CurrentUser } from '@/features/auth';
import { createContext } from 'react-router';

export const currentUserContext = createContext<CurrentUser | null>(null);

```

## ADD: `src/app/providers/router/middleware/auth-middleware.ts`

```ts
import { currentUserQueryOptions, useAuthStore } from '@/features/auth';
import { AUTH_ROUTES } from '@/features/auth/model/constants/auth-routes';
import { parseApiError } from '@/shared/api/parse-api-error';
import { queryClient } from '@/shared/api/query-client';
import { replace, type RouteObject } from 'react-router';
import { currentUserContext } from '../context/current-user-context';

type AppMiddleware = NonNullable<RouteObject['middleware']>[number];

/**
 * Не пускает авторизованного пользователя на login/register ветку.
 */
export const guestOnlyMiddleware: AppMiddleware = async () => {
  if (useAuthStore.getState().access_token) {
    throw replace(AUTH_ROUTES.home);
  }
};

/**
 * Гарантирует наличие access token и подготавливает current user до запуска loaders.
 */
export const authenticatedMiddleware: AppMiddleware = async ({ context }) => {
  const accessToken = useAuthStore.getState().access_token;

  if (!accessToken) {
    throw replace(AUTH_ROUTES.login);
  }

  try {
    const currentUser = await queryClient.ensureQueryData(currentUserQueryOptions());
    context.set(currentUserContext, currentUser);
  } catch (error) {
    const { status } = parseApiError(error);

    if (status === 401) {
      throw replace(AUTH_ROUTES.login);
    }

    throw error;
  }
};

```

## RENAME: `src/app/providers/router/loader/userLoader.ts`

```ts
import type { LoaderFunctionArgs } from 'react-router';
import { currentUserContext } from '../context/current-user-context';

/**
 * Возвращает current user, подготовленного route middleware.
 */
export const userLoader = async ({ context }: LoaderFunctionArgs) => {
  return context.get(currentUserContext);
};

```

## CHANGE: `src/app/providers/router/routes/routes.tsx`

```tsx
import {
  MainPage,
  SettingsPage,
  MeetingsPage,
  CreateMeetingPage,
  UploadMeetingPage,
  MeetingPage,
  ProjectsPage,
  ProjectDetailsPage,
  CompanyPage,
  HelpCenterPage,
} from '@/pages/dashboard';
import type { RouteObject } from 'react-router';

export const DASHBOARD_LAYOUT_ROUTE_ID = 'dashboard-layout';

export const DASHBOARD_ROUTES = {
  index: {
    index: true,
    element: <MainPage />,
  },
  settings: {
    path: 'settings',
    element: <SettingsPage />,
  },
  meetings: {
    path: 'meetings',
    element: <MeetingsPage />,
  },
  meetingCreate: {
    path: 'meetings/create',
    element: <CreateMeetingPage />,
  },
  meetingCreateWithLoad: {
    path: 'meetings/upload',
    element: <UploadMeetingPage />,
  },
  meetingView: {
    path: 'meetings/:id',
    element: <MeetingPage />,
  },
  projects: {
    path: 'projects',
    element: <ProjectsPage />,
  },
  projectDetails: {
    path: 'projects/:projectId',
    element: <ProjectDetailsPage />,
  },
  company: {
    path: 'company',
    element: <CompanyPage />,
  },
  helpCenter: {
    path: 'help-center',
    element: <HelpCenterPage />,
  },
} satisfies Record<string, RouteObject>;

```

## CHANGE: `src/features/auth/index.ts`

```ts
export { useAuthStore } from './model/store/authStore';
export {
  currentUserQueryKey,
  currentUserQueryOptions,
  fetchCurrentUser,
  type CurrentUser,
} from './model/api/users/current-user-query-options';
export { fetchListUsers, listUsersQueryOptions, type ListUsersQueryParams } from './model/api/users/list-users-query-options';
export { useCurrentUser } from './model/api/users/use-current-user';
export { useListUsers } from './model/api/users/use-list-users';
export { appSessionManager } from './model/session/app-session-manager';
export { useAuthInitialization } from './model/session/use-auth-initialization';
export { LoginForm } from './modules/login/LoginForm';
export { RegisterForm } from './modules/register/RegisterForm';
export { ResetPasswordForm } from './modules/reset-password/ResetPasswordForm';
export { ForgotPasswordForm } from './modules/reset-password/ForgotPasswordForm';
export { VerifyCodeForm } from './modules/reset-password/VerifyCodeForm';
export { AuthPageContainer } from './ui/AuthPageContainer/AuthPageContainer';

```

## CHANGE: `src/features/auth/model/api/login/use-login.ts`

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
import { currentUserQueryKey, currentUserQueryOptions } from '../users/current-user-query-options';

/**
 * Выполняет вход пользователя по email и паролю и поднимает in-memory сессию.
 * После успешного логина прогревает query текущего пользователя.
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

        queryClient.removeQueries({ queryKey: currentUserQueryKey() });
        void queryClient.prefetchQuery(currentUserQueryOptions());
      },
      onError(error) {
        console.error('❌ Login error:', error);
      },
    },
  });

  // Запускает мутацию входа с текущими значениями формы.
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

## CHANGE: `src/features/auth/model/api/register/use-register.ts`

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
import { currentUserQueryKey, type CurrentUser } from '../users/current-user-query-options';

/**
 * Регистрирует пользователя, поднимает in-memory сессию
 * и сразу заполняет cache текущего пользователя.
 */
export function useRegister() {
  const registerMutation = useAuthenticationRegisterUserApiV1AuthUsersSignup({
    ...kubbPublicHookClientOptions,
    mutation: {
      onSuccess(response) {
        const data = response.data;
        const hasSession = appSessionManager.establishSession(data.access_token);

        if (!hasSession) {
          return;
        }

        const {
          access_token: _accessToken,
          refresh_token: _refreshToken,
          access_ttl: _accessTtl,
          refresh_ttl: _refreshTtl,
          user_id: _userId,
          errs_validation: _errsValidation,
          ...currentUser
        } = data;

        queryClient.setQueryData(currentUserQueryKey(), currentUser as CurrentUser);
      },
      onError(error) {
        console.error('Registration error:', error);
      },
    },
  });

  // Запускает регистрацию пользователя с подготовленным payload.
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

## CHANGE: `src/features/auth/model/api/users/current-user-query-options.ts`

```ts
import { queryOptions } from '@tanstack/react-query';
import {
  authenticationReadUserMeApiV1AuthUsersMe,
  authenticationReadUserMeApiV1AuthUsersMeQueryKey,
} from '@/shared/api/kubb';
import type { AuthenticationReadUserMeApiV1AuthUsersMe200 } from '@/shared/api/kubb/types';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';

export type CurrentUser = AuthenticationReadUserMeApiV1AuthUsersMe200;

export const currentUserQueryKey = authenticationReadUserMeApiV1AuthUsersMeQueryKey;

export const fetchCurrentUser = async (): Promise<CurrentUser> => {
  const response = await authenticationReadUserMeApiV1AuthUsersMe(kubbAuthClientConfig);
  return response.data;
};

export const currentUserQueryOptions = () =>
  queryOptions({
    queryKey: currentUserQueryKey(),
    queryFn: fetchCurrentUser,
  });

```

## CHANGE: `src/features/auth/model/api/users/use-current-user.ts`

```ts
import { useQuery } from '@tanstack/react-query';
import i18n from '@/shared/config/i18n/i18n';
import { currentUserQueryOptions } from './current-user-query-options';

/**
 * Хук для получения текущего пользователя.
 * Работает поверх единого query key `/auth/users/me`.
 */
export function useCurrentUser() {
  const query = useQuery(currentUserQueryOptions());

  const errorMessage = query.isError
    ? i18n.t('auth:errors.load_current_user', { defaultValue: 'Ошибка загрузки данных пользователя' })
    : undefined;

  return {
    user: query.data ?? null,
    error: query.error,
    isLoading: query.isPending,
    isSuccess: query.isSuccess,
    isError: query.isError,
    errorMessage,
    refetch: query.refetch,
  };
}

```

## CHANGE: `src/features/auth/model/session/app-session-manager.ts`

```ts
import { queryClient } from '@/shared/api/query-client';
import { useAuthStore } from '../store/authStore';

type SessionInvalidationReason = 'api_401' | 'manual_logout' | 'bootstrap_failed';

interface InvalidateSessionInput {
  reason: SessionInvalidationReason;
  redirectToLogin?: boolean;
}

const noop = () => undefined;
let navigateToLogin: () => void = noop;

const setNavigateToLogin = (nextNavigateToLogin?: (() => void) | null) => {
  navigateToLogin = nextNavigateToLogin ?? noop;
};

const establishSession = (accessToken: string | null | undefined) => {
  if (typeof accessToken !== 'string' || accessToken.length === 0) {
    return false;
  }

  useAuthStore.getState().setAccessToken(accessToken);
  return true;
};

const invalidateSession = ({ reason, redirectToLogin = true }: InvalidateSessionInput) => {
  console.warn('[auth:session] invalidate session', { reason, redirectToLogin });

  useAuthStore.getState().clearAccessToken();
  queryClient.clear();

  if (redirectToLogin) {
    navigateToLogin();
  }
};

const logout = () => {
  invalidateSession({ reason: 'manual_logout' });
};

export const appSessionManager = {
  establishSession,
  invalidateSession,
  logout,
  setNavigateToLogin,
};

```

## CHANGE: `src/features/auth/model/session/use-auth-initialization.ts`

```ts
import { authenticationRouterRefreshTokenApiV1AuthTokenRefresh } from '@/shared/api/kubb';
import { kubbPublicClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import { useEffect, useState } from 'react';
import { appSessionManager } from './app-session-manager';

/**
 * Инициализирует auth-сессию при старте приложения.
 * Источник истинной долгоживущей сессии — refresh cookie, access token хранится только в памяти.
 */
export const useAuthInitialization = (): boolean => {
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const initializeAuth = async () => {
      try {
        const response = await authenticationRouterRefreshTokenApiV1AuthTokenRefresh(
          {
            data: {},
          },
          kubbPublicClientConfig,
        );

        const hasSession = appSessionManager.establishSession(response.data.access_token);

        if (!hasSession) {
          appSessionManager.invalidateSession({
            reason: 'bootstrap_failed',
            redirectToLogin: false,
          });
        }
      } catch (error) {
        const { status } = parseApiError(error);

        appSessionManager.invalidateSession({
          reason: status === 401 ? 'api_401' : 'bootstrap_failed',
          redirectToLogin: false,
        });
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
  }, []);

  return isInitialized;
};

```

## CHANGE: `src/features/auth/model/store/authStore.ts`

```ts
import { create } from 'zustand';

interface AuthState {
  access_token: string | null;
  setAccessToken: (token: string) => void;
  clearAccessToken: () => void;
}

/**
 * Хранит access token только в памяти приложения.
 * Refresh cookie остаётся источником долгоживущей сессии, а access token
 * переиздаётся во время bootstrap через refresh endpoint.
 */
export const useAuthStore = create<AuthState>((set) => ({
  access_token: null,
  setAccessToken: (token) => {
    set({ access_token: token });
  },
  clearAccessToken: () => {
    set({ access_token: null });
  },
}));

```

## ADD: `src/react-router.d.ts`

```ts
declare module 'react-router' {
  interface Future {
    v8_middleware: true;
  }
}

```

## CHANGE: `src/shared/hooks/useProfileUser/useProfileUser.ts`

```ts
import { currentUserQueryOptions, type CurrentUser } from '@/features/auth';
import { DASHBOARD_LAYOUT_ROUTE_ID } from '@/app/providers/router/routes/routes';
import { useImage } from '@/shared/hooks/useImage/useImage';
import { buildAvatarCacheBustedUrl, normalizeAvatarUrl } from '@/shared/utils/avatarCache';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouteLoaderData } from 'react-router-dom';

export type User = {
  email: string | null;
  is_delete: boolean | null;
  is_superuser: boolean | null;
  full_name: string | null;
  company_id: string | null;
  image_url: string | null;
  lang: string | null;
  spec?: string | null;
  is_meeting_notif: boolean | null;
  is_summary_notif: boolean | null;
  role: string | null;
  permissions: string[] | null;
  id: string | null;
};

/**
 * Загружает профиль текущего пользователя и нормализует данные для аватара интерфейса.
 * Возвращает пользователя, инициалы, URL аватара и флаги загрузки/обновления.
 */
export function useProfileUser() {
  const loaderUserData = useRouteLoaderData(DASHBOARD_LAYOUT_ROUTE_ID) as CurrentUser | undefined;
  const userQuery = useQuery(currentUserQueryOptions());
  const { data, isPending, isFetching, refetch, dataUpdatedAt } = userQuery;
  const queryUserData = data as User | undefined;

  const userData = (queryUserData ?? loaderUserData) as User | undefined;

  if (!userData) {
    throw new Error('User data is undefined');
  }

  // Вычисляет базовый URL аватара без cache-busting параметров.
  const avatarBaseUrl = useMemo(() => normalizeAvatarUrl(userData.image_url) || null, [userData.image_url]);

  // Хранит версию аватара для принудительного обновления изображения после refetch.
  const [avatarVersion, setAvatarVersion] = useState(() => (avatarBaseUrl ? Date.now() : 0));
  const previousAvatarBaseUrlRef = useRef<string | null>(avatarBaseUrl);
  const lastDataUpdateRef = useRef<number | null>(null);

  // Обновляет версию аватара, когда меняется базовый URL или timestamp запроса.
  useEffect(() => {
    if (!avatarBaseUrl) {
      previousAvatarBaseUrlRef.current = null;
      lastDataUpdateRef.current = null;
      setAvatarVersion((prev) => (prev === 0 ? prev : 0));
      return;
    }

    const baseChanged = previousAvatarBaseUrlRef.current !== avatarBaseUrl;
    const dataUpdated = typeof dataUpdatedAt === 'number' && dataUpdatedAt !== lastDataUpdateRef.current;

    if (!baseChanged && !dataUpdated) {
      return;
    }

    previousAvatarBaseUrlRef.current = avatarBaseUrl;
    lastDataUpdateRef.current = typeof dataUpdatedAt === 'number' ? dataUpdatedAt : lastDataUpdateRef.current;
    setAvatarVersion(Date.now());
  }, [avatarBaseUrl, dataUpdatedAt]);

  // Собирает итоговый URL аватара с cache-busting параметром.
  const avatarUrl = useMemo(() => {
    if (!avatarBaseUrl) {
      return null;
    }

    const version = avatarVersion || Date.now();
    return buildAvatarCacheBustedUrl(avatarBaseUrl, version);
  }, [avatarBaseUrl, avatarVersion]);

  const imageState = useImage(avatarUrl ?? '', {
    enabled: Boolean(avatarUrl),
    keys: [avatarUrl ?? ''],
    retry: 1,
    retryDelay: 500,
  });

  // Вычисляет инициалы пользователя для fallback-аватара.
  const initials = useMemo(() => {
    const rawName = (userData.full_name ?? '').trim();

    if (!rawName) {
      return '';
    }

    const names = rawName.split(/\s+/).filter(Boolean);

    if (names.length === 0) {
      return '';
    }

    const firstInitial = names[0][0]?.toUpperCase() ?? '';

    if (names.length > 1) {
      const lastInitial = names[names.length - 1][0]?.toUpperCase() ?? '';
      return `${firstInitial}${lastInitial}`.trim();
    }

    return firstInitial;
  }, [userData.full_name]);

  return {
    userData,
    avatarUrl,
    initials,
    isLoading: isPending && !queryUserData,
    isFetching,
    isAvatarImageLoading: imageState.isLoading || imageState.isFetching,
    isAvatarImageError: imageState.isError,
    refetch,
  };
}

```

