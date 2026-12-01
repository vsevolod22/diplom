import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { requireServerReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { ReportPreferencesSync } from './ReportPreferencesSync';

const queryClient = new QueryClient();
requireServerReportPreferences();

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ReportPreferencesSync />
        {children}
      </BrowserRouter>
    </QueryClientProvider>
  );
}
