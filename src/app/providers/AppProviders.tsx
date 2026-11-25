import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, useMatch } from 'react-router-dom';
import { useLayoutEffect, type ReactNode } from 'react';
import {
  requireServerReportPreferences,
  startReportPreferencesSync,
} from '@/shared/api/preferences/reportPreferences';

const queryClient = new QueryClient();
requireServerReportPreferences();

function ReportPreferencesSync() {
  const account = useMatch('/account');
  const scanId = useMatch('/scans/:scanId')?.params.scanId;
  const needed = Boolean(account || (scanId && scanId.toLowerCase() !== 'new'));
  useLayoutEffect(() => (needed ? startReportPreferencesSync() : undefined), [needed]);
  return null;
}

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
