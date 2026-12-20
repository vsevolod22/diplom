import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScanShell } from '@/widgets/scan-shell';
import { toast } from 'sonner';
import * as session from '@/shared/api/auth/scanSession';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), dismiss: vi.fn() } }));

const logoutRequest = vi.fn<typeof fetch>();
const owner = { id: 'logout-test-owner', email: 'logout@example.invalid' };
const liveKey = ['live-scans', 'logout-test'];
const liveData = ['synthetic-scan'];
const accountKey = ['demo-auth', 'me'];
let queryClient: QueryClient;

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function mountShell(waitForCancellation?: Promise<void>) {
  const initialSession = session.scanSession();
  const transition = vi.spyOn(session, 'transitionScanSession');
  const cancel = queryClient.cancelQueries.bind(queryClient);
  const cancelQueries = vi.spyOn(queryClient, 'cancelQueries').mockImplementation((...args) => {
    const cancelled = cancel(...args);

    // Hold only the shell's unfiltered cancellation, not the session's scoped cancellation.
    return args.length === 0 && waitForCancellation ? cancelled.then(() => waitForCancellation) : cancelled;
  });
  const clear = vi.spyOn(queryClient, 'clear');
  const router = createMemoryRouter(
    [
      {
        path: '/scans',
        element: (
          <ScanShell demo={false}>
            <h1>Проверки</h1>
          </ScanShell>
        ),
      },
      {
        path: '/scans/new',
        element: (
          <ScanShell key="create" demo={false}>
            <h1>Новая проверка</h1>
          </ScanShell>
        ),
      },
      { path: '/login', element: <h1>Вход</h1> },
      { path: '/account', element: <h1>Аккаунт</h1> },
    ],
    { initialEntries: ['/scans'] },
  );
  const navigate = vi.spyOn(router, 'navigate');

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return { initialSession, router, navigate, transition, cancelQueries, clear };
}

function clickLogout() {
  fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
  expect(logoutRequest).toHaveBeenCalledTimes(1);
}

beforeEach(() => {
  vi.stubGlobal('fetch', logoutRequest);
  queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  session.transitionScanSession(owner.id, queryClient);
  queryClient.setQueryData(liveKey, liveData);
  queryClient.setQueryData(accountKey, owner);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  logoutRequest.mockReset();
  session.transitionScanSession(null, queryClient);
  queryClient.clear();
});

describe('ScanShell logout', () => {
  it('forces a guest session before navigating to login, then awaits cancellation before clearing the cache', async () => {
    logoutRequest.mockResolvedValue(new Response(null, { status: 204 }));
    const cancellation = deferred();
    const { initialSession, router, navigate, transition, cancelQueries, clear } = mountShell(
      cancellation.promise,
    );

    clickLogout();
    await screen.findByRole('heading', { name: 'Вход' });

    expect(router.state.location.pathname).toBe('/login');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(transition).toHaveBeenCalledExactlyOnceWith(null, queryClient, true);
    expect(session.scanSession()).toEqual({ subject: null, generation: initialSession.generation + 1 });
    expect(transition.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0]);

    expect(cancelQueries).toHaveBeenCalledWith();
    const cancelAllIndex = cancelQueries.mock.calls.findIndex((args) => args.length === 0);
    const cancelAllOrder = cancelQueries.mock.invocationCallOrder[cancelAllIndex];
    expect(navigate.mock.invocationCallOrder[0]).toBeLessThan(cancelAllOrder);
    expect(clear).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(accountKey)).toEqual(owner);

    await act(async () => cancellation.resolve());

    expect(clear).toHaveBeenCalledTimes(1);
    expect(cancelAllOrder).toBeLessThan(clear.mock.invocationCallOrder[0]);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it('shows only a toast without changing session, cache, or route when logout is rejected', async () => {
    logoutRequest.mockRejectedValue(new Error('Synthetic logout rejection'));
    const { initialSession, router, navigate, transition, cancelQueries, clear } = mountShell();

    clickLogout();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Не удалось выйти. Повторите попытку.',
        expect.objectContaining({ closeButton: true }),
      ),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeEnabled();
    expect(router.state.location.pathname).toBe('/scans');
    expect(navigate).not.toHaveBeenCalled();
    expect(transition).not.toHaveBeenCalled();
    expect(cancelQueries).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(session.scanSession()).toEqual(initialSession);
    expect(queryClient.getQueryData(liveKey)).toEqual(liveData);
    expect(queryClient.getQueryData(accountKey)).toEqual(owner);
  });

  it('clears session and cache without navigating when logout succeeds after the shell unmounts', async () => {
    const response = deferred();
    logoutRequest.mockReturnValue(response.promise.then(() => new Response(null, { status: 204 })));
    const { initialSession, router, navigate, transition, cancelQueries, clear } = mountShell();

    clickLogout();
    expect(screen.getByRole('button', { name: 'Выходим…' })).toBeDisabled();
    await act(async () => {
      await router.navigate('/account');
    });
    expect(screen.getByRole('heading', { name: 'Аккаунт' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Проверки' })).not.toBeInTheDocument();
    expect(session.scanSession()).toEqual(initialSession);
    expect(queryClient.getQueryData(accountKey)).toEqual(owner);
    navigate.mockClear();

    await act(async () => response.resolve());

    expect(transition).toHaveBeenCalledExactlyOnceWith(null, queryClient, true);
    expect(session.scanSession()).toEqual({ subject: null, generation: initialSession.generation + 1 });
    expect(cancelQueries).toHaveBeenCalledWith();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(navigate).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/account');
  });

  it('keeps the new scan header locked while the history logout is pending', async () => {
    const response = deferred();
    logoutRequest.mockReturnValue(response.promise.then(() => new Response(null, { status: 503 })));
    const { router } = mountShell();
    clickLogout();
    await act(async () => {
      await router.navigate('/scans/new');
    });
    const pending = screen.getByRole('button', { name: 'Выходим…' });
    expect(pending).toBeDisabled();
    fireEvent.click(pending);
    expect(logoutRequest).toHaveBeenCalledOnce();
    await act(async () => response.resolve());
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeEnabled();
  });
});
