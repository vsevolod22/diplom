import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import { requireServerReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { ReportPreferencesSync } from './ReportPreferencesSync';

const queryClient = new QueryClient();
requireServerReportPreferences();

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Toaster
          theme="dark"
          position="top-right"
          visibleToasts={2}
          duration={5500}
          richColors
          closeButton
          containerAriaLabel="Уведомления"
          toastOptions={{ closeButtonAriaLabel: 'Закрыть уведомление' }}
        />
        <ReportPreferencesSync />
        {children}
      </BrowserRouter>
    </QueryClientProvider>
  );
}
