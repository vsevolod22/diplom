import { scan } from 'react-scan';
import { createRoot } from 'react-dom/client';
import { appSessionManager, useAuthStore } from '@/features/auth';
import { ThemeProvider } from './app/providers/theme/ThemeProvider';
import './app/styles/index.css';
import './shared/config/i18n/i18n';
import { configureApiAuth } from '@/shared/api/request-client';
import { queryClient } from '@/shared/api/query-client';
import { Toaster } from '@/shared/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from './app/providers';

configureApiAuth({
  getAccessToken: () => useAuthStore.getState().access_token,
  onUnauthorized: () => {
    void appSessionManager.invalidateSession({ reason: 'api_401' });
  },
});

scan({
  enabled: import.meta.env.DEV,
  log: false,
});

createRoot(document.getElementById('root')!).render(
  <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
    <QueryClientProvider client={queryClient}>
      <RouterProvider />
      <Toaster richColors={true} />
    </QueryClientProvider>
  </ThemeProvider>,
);
