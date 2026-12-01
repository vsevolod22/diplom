import { appSessionManager, useAuthInitialization } from '@/features/auth';
import { Loader } from '@/shared/ui';
import { Suspense, useEffect, useMemo } from 'react';
import {
  createBrowserRouter,
  RouterProvider as ReactRouterProvider,
  type RouteObject,
} from 'react-router-dom';
import { HomeLayout } from '../layout/Layout';
import { DashboardAccessBoundary } from './guard/DashboardAccessBoundary';
import { userLoader } from './loader/userLoader';
import { authenticatedMiddleware } from './middleware/auth-middleware';
import { DASHBOARD_LAYOUT_ROUTE_ID, DASHBOARD_ROUTES } from './routes/routes';
import {
  ErrorPage,
  ForgotPasswordPage,
  LoginPage,
  NotFoundPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyCodePage,
} from '@/pages/utils';
import { guestOnlyMiddleware } from './middleware/guest-only-middleware';

/**
 * Корневая схема маршрутов приложения.
 * Содержит ветку авторизации, защищённую ветку кабинета и страницу для неизвестных путей.
 */
const createAppRouter = () =>
  createBrowserRouter([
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
  // Признак того, что восстановление сессии завершено и можно монтировать роутер.
  const isAuthInitialized = useAuthInitialization();
  // Роутер должен создаваться только после bootstrap сессии, иначе middleware успевают
  // выполнить redirect на основании ещё не гидратированного auth-store.
  const appRouter = useMemo(() => {
    if (!isAuthInitialized) {
      return null;
    }
    return createAppRouter();
  }, [isAuthInitialized]);

  useEffect(() => {
    if (!appRouter) {
      return;
    }

    // Регистрирует функцию перехода на страницу входа для менеджера сессии.
    appSessionManager.setNavigateToLogin(() => {
      void appRouter.navigate('/auth/login', { replace: true });
    });

    return () => {
      appSessionManager.setNavigateToLogin(null);
    };
  }, [appRouter]);

  if (!isAuthInitialized || !appRouter) {
    return <Loader type="page" />;
  }

  return <ReactRouterProvider router={appRouter} />;
};
