import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { createBrowserRouter, Link, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { SITE_AGREEMENT_STORAGE_KEY, SITE_AGREEMENT_VERSION } from '@/app/agreement/acceptance';
import { AppProviders } from '@/app/providers/AppProviders';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { readReportPreferencesSyncStatus } from '@/shared/api/preferences/reportPreferences';

const sessionClient = new QueryClient();
const paths = [
  '/scans/NeW',
  '/scans',
  '/demo/scans/report',
  '/scans/compare',
  '/scans/report',
  '/account',
  '/scans/report/extra',
  '/scans/timeline',
];

function RouteLinks({ onMount }: { onMount: () => void }) {
  useLayoutEffect(() => {
    onMount();
  }, [onMount]);

  return paths.map((path) => (
    <Link key={path} to={path}>
      {path}
    </Link>
  ));
}

function navigate(path: string) {
  fireEvent.click(screen.getByRole('link', { name: path }));
  expect(window.location.pathname).toBe(path);
}

afterEach(() => {
  cleanup();
  transitionScanSession(null, sessionClient, true);
  sessionClient.clear();
  localStorage.removeItem(SITE_AGREEMENT_STORAGE_KEY);
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('syncs report preferences only while a matching route is mounted', () => {
  const fetchMock = vi.fn<typeof fetch>(() => new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', fetchMock);
  window.history.replaceState(null, '', '/account');
  localStorage.setItem(SITE_AGREEMENT_STORAGE_KEY, SITE_AGREEMENT_VERSION);
  transitionScanSession('preferences-owner', sessionClient, true);
  expect(readReportPreferencesSyncStatus()).toBe('inactive');
  expect(fetchMock).not.toHaveBeenCalled();

  const router = createBrowserRouter([
    {
      path: '*',
      element: (
        <AppProviders>
          <RouteLinks onMount={() => expect(readReportPreferencesSyncStatus()).toBe('loading')} />
        </AppProviders>
      ),
    },
  ]);
  const { unmount } = render(<RouterProvider router={router} />);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const accountSignal = fetchMock.mock.calls[0][1]?.signal;
  expect(accountSignal?.aborted).toBe(false);

  for (const path of ['/scans/NeW', '/scans', '/demo/scans/report']) {
    navigate(path);
    expect(readReportPreferencesSyncStatus()).toBe('inactive');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  }
  expect(accountSignal?.aborted).toBe(true);

  navigate('/scans/compare');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const compareSignal = fetchMock.mock.calls[1][1]?.signal;
  for (const path of ['/scans/report', '/account']) {
    navigate(path);
    expect(readReportPreferencesSyncStatus()).toBe('loading');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(compareSignal?.aborted).toBe(false);
  }

  navigate('/scans/report/extra');
  expect(readReportPreferencesSyncStatus()).toBe('inactive');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(compareSignal?.aborted).toBe(true);

  navigate('/scans/timeline');
  expect(fetchMock).toHaveBeenCalledTimes(3);
  const timelineSignal = fetchMock.mock.calls[2][1]?.signal;
  expect(timelineSignal?.aborted).toBe(false);
  unmount();
  router.dispose();
  expect(timelineSignal?.aborted).toBe(true);
  expect(readReportPreferencesSyncStatus()).toBe('inactive');
  expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method])).toEqual(
    Array.from({ length: 3 }, () => ['/api/v1/auth/report-preferences', 'GET']),
  );
});
