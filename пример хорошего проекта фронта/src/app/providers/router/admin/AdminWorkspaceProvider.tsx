import { QueryClientProvider } from '@tanstack/react-query';
import { Outlet, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { Loader } from '@/shared/ui';
import {
  ADMIN_AUTH_ROUTES,
  adminSessionManager,
  useAdminAuthInitialization,
} from '../../../../admin-app/features/auth';
import { ThemeProvider } from '../../../../admin-app/app/providers/theme/ThemeProvider';
import { adminQueryClient } from '../../../../admin-app/shared/api/query-client';

export const AdminWorkspaceProvider = () => {
  const navigate = useNavigate();
  const isAdminAuthInitialized = useAdminAuthInitialization({ refreshWithoutAccessToken: true });

  useEffect(() => {
    adminSessionManager.setNavigateToLogin(() => {
      void navigate(ADMIN_AUTH_ROUTES.login, { replace: true });
    });

    return () => {
      adminSessionManager.setNavigateToLogin(null);
    };
  }, [navigate]);

  if (!isAdminAuthInitialized) {
    return <Loader type="page" />;
  }

  return (
    <ThemeProvider defaultTheme="dark" storageKey="admin-app-theme">
      <QueryClientProvider client={adminQueryClient}>
        <Outlet />
      </QueryClientProvider>
    </ThemeProvider>
  );
};
