import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import { useTheme } from '@/shared/hooks/useTheme';
import { requireServerReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { ReportPreferencesSync } from './ReportPreferencesSync';
import { PreferenceLeaveGuard } from '@/shared/ui/feedback/PreferenceLeaveGuard';

const queryClient = new QueryClient();
requireServerReportPreferences();

export function AppProviders({ children }: { children: ReactNode }) {
  const theme = useTheme();

  return (
    <QueryClientProvider client={queryClient}>
      <PreferenceLeaveGuard>
        <Toaster
          theme={theme}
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
      </PreferenceLeaveGuard>
    </QueryClientProvider>
  );
}
