import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { revalidateBrowserSession } from '@/shared/api/auth/revalidateBrowserSession';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';

const owner = { id: 'cached-owner-a', email: 'cached-a@example.invalid' };
const replacement = { id: 'verified-owner-b', email: 'verified-b@example.invalid' };
const authKey = ['demo-auth', 'me'];
const sentinelKey = ['unrelated-settings'];
const sentinel = { theme: 'preserve-me' };
const clients: QueryClient[] = [];
function response(status: number, body?: object) {
  return new Response(body ? JSON.stringify(body) : null, {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function deferredResponse() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function PrivateView() {
  const session = useLiveScanSession();

  return <p>Private owner: {session?.scope[2]}</p>;
}

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    transitionScanSession(null, client, true);
    client.clear();
  }
  vi.unstubAllGlobals();
});

async function setup(boundary: 'account' | 'live') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  client.setQueryData(authKey, owner);
  client.setQueryData(sentinelKey, sentinel);
  transitionScanSession(owner.id, client, true);
  const pending: ReturnType<typeof deferredResponse>[] = [];
  let hold = false;
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    if (String(input) !== '/api/v1/auth/me' || (init?.method ?? 'GET') !== 'GET') {
      throw new Error(`Forbidden request in session regression: ${String(input)}`);
    }

    if (!hold) {
      return response(200, owner);
    }

    const request = deferredResponse();
    // Intentionally ignore abort: obsolete network responses must not restore authority.
    pending.push(request);

    return request.promise;
  });
  vi.stubGlobal('fetch', fetchMock);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/account']}>
        {boundary === 'account' ? (
          <DemoAuthPage mode="account" />
        ) : (
          <LiveScanSession>
            <PrivateView />
          </LiveScanSession>
        )}
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const visibleOwner = (user: typeof owner) =>
    boundary === 'account' ? screen.queryByText(user.email) : screen.queryByText(`Private owner: ${user.id}`);
  await waitFor(() => expect(visibleOwner(owner)).toBeInTheDocument());
  await waitFor(() => expect(client.isFetching()).toBe(0));
  hold = true;
  function hidden() {
    expect(visibleOwner(owner)).not.toBeInTheDocument();
    expect(visibleOwner(replacement)).not.toBeInTheDocument();
    expect(screen.queryByText(owner.id, { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Выйти из аккаунта' })).not.toBeInTheDocument();
    expect(client.getQueryData(sentinelKey)).toEqual(sentinel);
  }

  function start() {
    let result!: ReturnType<typeof revalidateBrowserSession>;
    act(() => {
      result = revalidateBrowserSession(client);
    });
    // Register rejection handling before any cancellation can settle the request.
    const settled = result.then(
      (value) => ({ value }),
      (error) => ({ error }),
    );
    expect(scanSession().subject).toBeNull();
    hidden();

    return settled;
  }

  return { client, pending, visibleOwner, hidden, start, fetchMock };
}

describe.each(['account', 'live'] as const)('reactive auth revalidation: actual %s boundary', (boundary) => {
  it.each(['replacement', 'stalled-same-owner', '401'] as const)(
    'hides cached private UI immediately and while pending: %s',
    async (outcome) => {
      const h = await setup(boundary);
      const result = h.start();
      await waitFor(() => expect(h.pending).toHaveLength(1));
      for (let turn = 0; turn < 3; turn++) {
        await act(async () => {
          await Promise.resolve();
        });
        h.hidden();
        expect(h.client.getQueryData(authKey)).toEqual(owner);
      }
      const next = outcome === 'replacement' ? replacement : owner;
      await act(async () => {
        h.pending[0].resolve(outcome === '401' ? response(401) : response(200, next));
        expect(await result).toEqual({ value: outcome === '401' ? null : next });
      });

      if (outcome === '401') {
        h.hidden();
        expect(scanSession().subject).toBeNull();
        expect(h.client.getQueryData(authKey)).toBeNull();
      } else {
        await waitFor(() => expect(h.visibleOwner(next)).toBeInTheDocument());
        expect(scanSession().subject).toBe(next.id);

        if (outcome === 'replacement') {
          expect(h.visibleOwner(owner)).not.toBeInTheDocument();
        }
      }

      expect(h.client.getQueryData(sentinelKey)).toEqual(sentinel);
      expect(h.fetchMock.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);
    },
  );

  it.each(['before', 'after'] as const)(
    'superseded ignored-abort response arriving %s newer confirmation cannot restore old authority',
    async (order) => {
      const h = await setup(boundary);
      const first = h.start();
      await waitFor(() => expect(h.pending).toHaveLength(1));
      const second = h.start();
      await waitFor(() => expect(h.pending).toHaveLength(2));

      if (order === 'before') {
        await act(async () => {
          h.pending[0].resolve(response(200, owner));
          await first;
        });
        h.hidden();
        expect(scanSession().subject).toBeNull();
      }

      await act(async () => {
        h.pending[1].resolve(response(200, replacement));
        expect(await second).toEqual({ value: replacement });
      });
      await waitFor(() => expect(h.visibleOwner(replacement)).toBeInTheDocument());

      if (order === 'after') {
        await act(async () => {
          h.pending[0].resolve(response(200, owner));
          await first;
        });
        expect(h.visibleOwner(replacement)).toBeInTheDocument();
      }

      expect(h.visibleOwner(owner)).not.toBeInTheDocument();
      expect(scanSession().subject).toBe(replacement.id);
      expect(h.client.getQueryData(authKey)).toEqual(replacement);
      expect(h.client.getQueryData(sentinelKey)).toEqual(sentinel);
    },
  );
});
