import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { useRememberHistory } from './useHistoryReturn';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('restores a visited row and replaces an old scroll offset with zero on a second visit', async () => {
  const client = new QueryClient();
  transitionScanSession('history-owner', client, true);
  const scope = ['live-scans', scanSession().generation, 'history-owner'] as const;
  const scroll = vi.fn();
  vi.stubGlobal('scrollTo', scroll);
  function List() {
    const rememberRow = useRememberHistory(scope, '', true);

    return (
      <Link to="/report" id="row" onClick={rememberRow}>
        Строка
      </Link>
    );
  }

  const router = createMemoryRouter([
    { path: '/', element: <List /> },
    { path: '/report', element: <div>Отчёт</div> },
  ]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  try {
    for (const position of [240, 0]) {
      vi.stubGlobal('scrollY', position);
      fireEvent.scroll(window);
      fireEvent.click(screen.getByRole('link'));
      await screen.findByText('Отчёт');
      vi.stubGlobal('scrollY', 90);
      await act(() => router.navigate(-1));
      await waitFor(() => expect(screen.getByRole('link')).toHaveFocus());
      expect(scroll).toHaveBeenLastCalledWith({ top: position, behavior: 'instant' });
    }
  } finally {
    cleanup();
    router.dispose();
    transitionScanSession(null, client, true);
    client.clear();
  }
});
