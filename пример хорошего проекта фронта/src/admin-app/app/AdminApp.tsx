import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/shared/ui';
import { AdminAppRouterProvider } from './providers/router/AdminAppRouterProvider';
import { ThemeProvider } from './providers/theme/ThemeProvider';
import { adminQueryClient } from '../shared/api/query-client';

export const AdminApp = () => {
  return (
    <ThemeProvider defaultTheme="dark" storageKey="admin-app-theme">
      <QueryClientProvider client={adminQueryClient}>
        <AdminAppRouterProvider />
        <Toaster richColors={true} />
      </QueryClientProvider>
    </ThemeProvider>
  );
};
