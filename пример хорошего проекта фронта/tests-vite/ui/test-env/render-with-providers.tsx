import type { PropsWithChildren, ReactElement } from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';

import { ThemeProvider } from '../../../src/app/providers/theme/ThemeProvider';
import { Toaster } from '../../../src/shared/ui';
import { createTestQueryClient } from './create-test-query-client';
import { testI18n } from './test-i18n';

interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
  queryClient?: QueryClient;
}

interface ProvidersProps extends PropsWithChildren {
  queryClient: QueryClient;
}

const Providers = ({ children, queryClient }: ProvidersProps) => (
  <I18nextProvider i18n={testI18n}>
    <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme-test">
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster richColors />
      </QueryClientProvider>
    </ThemeProvider>
  </I18nextProvider>
);

export const renderWithProviders = (ui: ReactElement, options: RenderWithProvidersOptions = {}) => {
  const { queryClient = createTestQueryClient(), ...renderOptions } = options;
  const user = userEvent.setup();

  return {
    user,
    queryClient,
    ...render(ui, {
      wrapper: ({ children }) => <Providers queryClient={queryClient}>{children}</Providers>,
      ...renderOptions,
    }),
  };
};
