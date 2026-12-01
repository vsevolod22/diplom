import { Loader } from '@/shared/ui';
import { Suspense, useEffect, useMemo } from 'react';
import {
  createBrowserRouter,
  type RouteObject,
  RouterProvider as ReactRouterProvider,
} from 'react-router-dom';
import { adminSessionManager, ADMIN_AUTH_ROUTES, useAdminAuthInitialization } from '../../../features/auth';
import { AdminLoginPage } from '../../../pages/auth/login';
import { AdminNotFoundPage } from '../../../pages';
import { AdminAppShell } from '../../../shared/ui/AdminAppShell';
import { AdminRouteErrorPage } from '../../../shared/ui/AdminRouteErrorPage';
import { userLoader } from './loader/user-loader';
import { AdminAccessBoundary } from './guard/AdminAccessBoundary';
import { authenticatedMiddleware } from './middleware/authenticated-middleware';
import { guestOnlyMiddleware } from './middleware/guest-only-middleware';
import { ADMIN_LAYOUT_ROUTE_ID, ADMIN_ROUTES } from './routes/routes';

const createAdminAppRouter = () =>
  createBrowserRouter([
    {
      path: '/admin',
      hydrateFallbackElement: <Loader type="page" />,
      errorElement: (
        <Suspense fallback={<Loader type="page" />}>
          <AdminRouteErrorPage />
        </Suspense>
      ),
      children: [
        {
          path: 'auth',
          middleware: [guestOnlyMiddleware],
          children: [
            {
              path: 'login',
              element: <AdminLoginPage />,
            },
            {
              path: 'register',
              element: <AdminLoginPage />,
            },
            {
              path: 'forgot-password',
              element: <AdminLoginPage />,
            },
            {
              path: 'verify-code',
              element: <AdminLoginPage />,
            },
            {
              path: 'reset-password',
              element: <AdminLoginPage />,
            },
            {
              index: true,
              element: <AdminLoginPage />,
            },
          ],
        },
        {
          id: ADMIN_LAYOUT_ROUTE_ID,
          middleware: [authenticatedMiddleware],
          loader: userLoader,
          element: <AdminAccessBoundary />,
          children: [
            {
              element: <AdminAppShell />,
              children: Object.values(ADMIN_ROUTES satisfies Record<string, RouteObject>),
            },
          ],
        },
      ],
    },
    {
      path: '*',
      element: <AdminNotFoundPage />,
    },
  ]);

export const AdminAppRouterProvider = () => {
  const isAuthInitialized = useAdminAuthInitialization({ refreshWithoutAccessToken: true });
  const appRouter = useMemo(() => {
    if (!isAuthInitialized) {
      return null;
    }

    return createAdminAppRouter();
  }, [isAuthInitialized]);

  useEffect(() => {
    if (!appRouter) {
      return;
    }

    adminSessionManager.setNavigateToLogin(() => {
      void appRouter.navigate(ADMIN_AUTH_ROUTES.login, { replace: true });
    });

    return () => {
      adminSessionManager.setNavigateToLogin(null);
    };
  }, [appRouter]);

  if (!isAuthInitialized || !appRouter) {
    return <Loader type="page" />;
  }

  return <ReactRouterProvider router={appRouter} />;
};
