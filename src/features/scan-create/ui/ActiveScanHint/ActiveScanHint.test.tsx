import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { BROWSER_SCANS_PATH as base } from '@/shared/api/scans/scanTransport';
import { ActiveScanHint } from './ActiveScanHint';
import type { ImageEligibility } from '../../scanCreateSchema';

const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/library/alpine@${digest}`;
const eligibility: ImageEligibility = {
  imageReference: image,
  eligible: true,
  eligibility: 'public-hub-profile',
  reason: 'READY',
  allowedCheckSets: [['secret']],
};
const scanId = 'c3e21eca-f3c7-4617-8742-fc3abed04200';
const row = { scanId, digest, platform: 'linux/amd64', targetLabel: image, state: 'queued' };
const status = {
  scanId,
  digest,
  platform: row.platform,
  imageReference: image,
  checks: ['secret'],
  state: 'running',
  result: null,
};
const name = 'Найти активный запуск';
const json = (body: unknown) => new Response(JSON.stringify(body));
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function context(owner: string): LiveContext {
  transitionScanSession(owner, client, true);
  const { generation } = scanSession();

  return {
    scope: ['live-scans', generation, owner],
    transport: createAuthorizedScanTransport({
      subject: owner,
      currentSubject: () => (scanSession().generation === generation ? scanSession().subject : null),
    }),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { resolve, promise };
}

afterEach(() => {
  cleanup();
  transitionScanSession(null, client, true);
  client.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('checks only on explicit activation and leaves admission and focus alone', async () => {
  const page = deferred<Response>();
  const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === `${base}/images/eligibility`) {
      return json(eligibility);
    }

    if (path === `${base}?limit=50`) {
      return page.promise;
    }

    if (path === `${base}/${scanId}`) {
      return json(status);
    }

    throw new Error(`Unexpected ${init?.method} ${path}`);
  });
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/scans/new']}>
        <LiveScanContext.Provider value={context('alice')}>
          <ScanCreatePage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  fireEvent.change(screen.getByLabelText('Адрес образа в Docker Hub'), { target: { value: image } });
  const confirmation = within(screen.getByRole('region', { name: /Подтверждение/ }));
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  await waitFor(
    () => expect(fetcher.mock.calls.map(([path]) => path)).toEqual([`${base}/images/eligibility`]),
    { timeout: 3500 },
  );
  const check = await confirmation.findByRole('button', { name });
  const launch = confirmation.getByRole('button', { name: 'Запустить проверку' });
  expect(launch).toBeEnabled();
  fetcher.mockClear();
  check.focus();
  const user = userEvent.setup();
  await user.keyboard('{Enter}');
  expect(check).toHaveAttribute('aria-disabled', 'true');
  expect(check).toHaveAccessibleDescription('Ищем в истории…');
  expect(launch).toBeEnabled();
  await user.keyboard(' ');
  await act(async () => page.resolve(json({ scans: [row], nextCursor: '50:20' })));
  expect(check).toHaveFocus();
  expect(check).toHaveAccessibleDescription('Такая проверка выполняется.');
  expect(confirmation.getByRole('link', { name: 'Открыть найденную проверку' })).toHaveAttribute(
    'href',
    `/scans/${scanId}`,
  );
  expect(fetcher.mock.calls.map(([path, init]) => [path, init?.method])).toEqual([
    [`${base}?limit=50`, 'GET'],
    [`${base}/${scanId}`, 'GET'],
  ]);
  expect(launch).toBeEnabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /Состав образа/ }));
  expect(confirmation.queryByRole('link', { name: 'Открыть найденную проверку' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Проверка доступности…' })).toBeDisabled();
});

it.each(['list', 'status'] as const)(
  'disables the lookup during launch and aborts a pending %s GET',
  async (phase) => {
    const lookup = deferred<Response>();
    const preflight = deferred<Response>();
    const receipt = deferred<Response>();
    const listPath = `${base}?limit=50`;
    const statusPath = `${base}/${scanId}`;
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    let eligibilityCalls = 0;
    let listCalls = 0;
    const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === `${base}/images/eligibility`) {
        return ++eligibilityCalls === 1 ? json(eligibility) : preflight.promise;
      }

      if (path === listPath && init?.method === 'GET') {
        if (++listCalls > 1) {
          return json({ scans: [], nextCursor: null });
        }

        return phase === 'list' ? lookup.promise : json({ scans: [row], nextCursor: null });
      }

      if (path === statusPath && init?.method === 'GET' && phase === 'status') {
        return lookup.promise;
      }

      if (path === base && init?.method === 'POST') {
        return receipt.promise;
      }

      throw new Error(`Unexpected ${init?.method} ${path}`);
    });
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/scans/new']}>
          <LiveScanContext.Provider value={context('alice')}>
            <ScanCreatePage />
          </LiveScanContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByText('Указать адрес вручную'));
    fireEvent.change(screen.getByLabelText('Адрес образа в Docker Hub'), { target: { value: image } });
    const confirmation = within(screen.getByRole('region', { name: /Подтверждение/ }));
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await waitFor(
      () =>
        expect(fetcher.mock.calls.filter(([path]) => path === `${base}/images/eligibility`)).toHaveLength(1),
      { timeout: 3500 },
    );
    const check = await confirmation.findByRole('button', { name });
    const launch = confirmation.getByRole('button', { name: 'Запустить проверку' });
    expect(launch).toBeEnabled();
    fireEvent.click(check);
    const pendingPath = phase === 'list' ? listPath : statusPath;
    await waitFor(() => expect(fetcher.mock.calls.some(([path]) => path === pendingPath)).toBe(true));
    const signal = fetcher.mock.calls.find(([path]) => path === pendingPath)?.[1]?.signal;
    const gets = () => fetcher.mock.calls.filter(([, init]) => init?.method === 'GET').map(([path]) => path);
    const initialGets = phase === 'list' ? [listPath] : [listPath, statusPath];
    expect(signal?.aborted).toBe(false);
    expect(launch).toBeEnabled();

    const user = userEvent.setup();
    now += 30_001;
    await user.click(launch);
    expect(confirmation.getByText('Проверяем доступность…')).toBeVisible();
    expect(check).toBeDisabled();
    expect(signal?.aborted).toBe(true);
    expect(launch).toHaveFocus();
    fireEvent.click(check);
    await act(async () =>
      lookup.resolve(json(phase === 'list' ? { scans: [row], nextCursor: null } : status)),
    );
    expect(gets()).toEqual(initialGets);
    expect(confirmation.queryByRole('link', { name: 'Открыть найденную проверку' })).toBeNull();

    expect(
      fetcher.mock.calls.filter(([path, init]) => path === base && init?.method === 'POST'),
    ).toHaveLength(0);
    await act(async () => preflight.resolve(json(eligibility)));
    expect(launch).toHaveAttribute('aria-disabled', 'true');
    expect(confirmation.getByText('Ждём подтверждения запуска…')).toBeVisible();
    expect(check).toBeDisabled();
    fireEvent.click(check);
    expect(gets()).toEqual(initialGets);
    expect(
      fetcher.mock.calls.filter(([path, init]) => path === base && init?.method === 'POST'),
    ).toHaveLength(1);

    await act(async () => receipt.resolve(new Response(null, { status: 500 })));
    expect(check).toBeEnabled();
    expect(gets()).toEqual(initialGets);
    fireEvent.click(check);
    await confirmation.findByText(
      'На первой странице истории не найден активный запуск для этого образа и набора проверок.',
    );
    expect(gets()).toEqual([...initialGets, listPath]);
  },
);

it.each(['image', 'checks', 'profile', 'owner', 'generation', 'unmount'] as const)(
  'aborts on %s change and ignores late reads',
  async (change) => {
    const live = context('alice');
    const pending = deferred<Response>();
    const fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(pending.promise);
    vi.stubGlobal('fetch', fetcher);
    const tree = (
      session: LiveContext,
      reference: string,
      checks: Array<'secret' | 'config'>,
      profile = eligibility.eligibility,
    ) => (
      <MemoryRouter>
        <LiveScanContext.Provider value={session}>
          <ActiveScanHint
            image={reference}
            checks={checks}
            eligibility={{ ...eligibility, eligibility: profile, imageReference: reference }}
          />
        </LiveScanContext.Provider>
      </MemoryRouter>
    );
    const view = render(tree(live, image, ['secret']));
    fireEvent.click(screen.getByRole('button', { name }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    const signal = fetcher.mock.calls[0][1]?.signal;

    if (change === 'unmount') {
      view.unmount();
    } else {
      view.rerender(
        tree(
          change === 'owner' ? context('bob') : change === 'generation' ? context('alice') : live,
          change === 'image' ? image.replace('alpine', 'other') : image,
          change === 'checks' ? ['config'] : ['secret'],
          change === 'profile' ? 'alpine-only' : undefined,
        ),
      );
    }

    expect(signal?.aborted).toBe(true);
    await act(async () => pending.resolve(json({ scans: [row], nextCursor: null })));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link')).toBeNull();

    if (change !== 'unmount') {
      expect(screen.getByRole('button', { name })).not.toHaveAccessibleDescription();
    }
  },
);

it('distinguishes an unreadable page from an unconfirmed match and retries only on request', async () => {
  const live = context('alice');
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(json({ scans: [], nextCursor: null }));
  vi.stubGlobal('fetch', fetcher);
  render(
    <MemoryRouter>
      <LiveScanContext.Provider value={live}>
        <ActiveScanHint image={image} checks={['secret']} eligibility={eligibility} />
      </LiveScanContext.Provider>
    </MemoryRouter>,
  );
  const check = screen.getByRole('button', { name });
  fireEvent.click(check);
  await screen.findByText('Не удалось загрузить историю.');
  expect(screen.getByRole('link', { name: 'Открыть список проверок' })).toHaveAttribute('href', '/scans');
  expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(check);
  await screen.findByText(
    'На первой странице истории не найден активный запуск для этого образа и набора проверок.',
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('aborts the status GET for the previous owner and never displays its late result', async () => {
  const pending = deferred<Response>();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(json({ scans: [row], nextCursor: null }))
    .mockReturnValueOnce(pending.promise);
  vi.stubGlobal('fetch', fetcher);
  const tree = (live: LiveContext) => (
    <MemoryRouter>
      <LiveScanContext.Provider value={live}>
        <ActiveScanHint image={image} checks={['secret']} eligibility={eligibility} />
      </LiveScanContext.Provider>
    </MemoryRouter>
  );
  const view = render(tree(context('alice')));
  fireEvent.click(screen.getByRole('button', { name }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  const signal = fetcher.mock.calls[0][1]?.signal;
  expect(fetcher.mock.calls[1]).toEqual([
    `${base}/${scanId}`,
    expect.objectContaining({ method: 'GET', signal }),
  ]);
  view.rerender(tree(context('bob')));
  expect(signal?.aborted).toBe(true);
  await act(async () => pending.resolve(json(status)));
  expect(screen.queryByRole('link')).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('times out a pending lookup, retries only manually, and ignores a late response from the first attempt', async () => {
  vi.useFakeTimers();
  const first = deferred<Response>();
  const second = deferred<Response>();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  vi.stubGlobal('fetch', fetcher);
  render(
    <MemoryRouter>
      <LiveScanContext.Provider value={context('alice')}>
        <ActiveScanHint image={image} checks={['secret']} eligibility={eligibility} />
      </LiveScanContext.Provider>
    </MemoryRouter>,
  );
  const check = screen.getByRole('button', { name });
  check.focus();
  fireEvent.click(check);
  await act(async () => vi.advanceTimersByTimeAsync(10_000));
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(check).toHaveAccessibleDescription('Время поиска истекло.');
  expect(check).toHaveFocus();
  expect(check).not.toHaveAttribute('aria-disabled');
  expect(fetcher).toHaveBeenCalledTimes(1);

  fireEvent.click(check);
  await act(async () => first.resolve(json({ scans: [row], nextCursor: null })));
  fireEvent.click(check);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(check).toHaveAttribute('aria-disabled', 'true');
  await act(async () => second.resolve(json({ scans: [], nextCursor: null })));
  expect(check).toHaveAccessibleDescription(
    'На первой странице истории не найден активный запуск для этого образа и набора проверок.',
  );
  expect(screen.queryByRole('link', { name: 'Открыть найденную проверку' })).toBeNull();
});

it('does not expose the lookup in demo, even with a live session present', () => {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/demo/scans/new']}>
        <LiveScanContext.Provider value={context('alice')}>
          <ScanCreatePage demo />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.queryByRole('button', { name })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});
