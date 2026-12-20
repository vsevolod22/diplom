import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { useScanListPages } from '@/features/scan-history';
import { ScanListPage } from '@/pages/scans/ScanListPage';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { createAuthorizedScanTransport, ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
const root = '/api/v1/browser/scans';
const digest = `sha256:${'a'.repeat(64)}`;
const row = (n: number, state: ScanSummary['state'] = 'completed') => ({
  scanId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  state,
  targetLabel: 'library/nginx:alpine',
  digest,
  platform: 'linux/amd64',
});
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const clients: QueryClient[] = [];
function client() {
  const value = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(value);

  return value;
}

function mount() {
  const value = client();
  render(
    <QueryClientProvider client={value}>
      <MemoryRouter>
        <LiveScanSession>
          <ScanListPage />
        </LiveScanSession>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return value;
}

beforeEach(() =>
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  ),
);
afterEach(() => {
  cleanup();
  for (const item of clients.splice(0)) {
    item.clear();
  }
  transitionScanSession(null, new QueryClient(), true);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('B3 first page renders immediately; next failure preserves accepted rows; explicit retry only', async () => {
  const notify = vi.spyOn(toast, 'error');
  const paths: string[] = [];
  let failed = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return reply({ id: 'website-b-owner', email: 'owner@example.test' });
      }

      paths.push(path);

      if (path === `${root}?limit=50`) {
        return reply({ scans: [row(2)], nextCursor: '100:90' });
      }

      if (path === `${root}?limit=50&cursor=100%3A90`) {
        return failed
          ? reply({ errorCode: 'SCANNER_UNAVAILABLE' }, 503)
          : reply({ scans: [row(1)], nextCursor: null });
      }

      throw Error('Unexpected list crawl');
    }),
  );
  mount();
  await screen.findByRole('link', { name: new RegExp(row(2).scanId) });
  expect(paths).toEqual([`${root}?limit=50`]);
  const listStatus = screen.getByRole('status', { name: 'Список проверок загружен' });
  expect(listStatus).toHaveTextContent('Показано проверок: 1. Доступна следующая страница.');
  const report = screen.getByRole('link', {
    name: `Открыть отчёт: ${row(2).targetLabel}, ID ${row(2).scanId}`,
  });
  expect(report).toHaveAttribute('href', `/scans/${row(2).scanId}`);
  expect(report).toHaveAccessibleDescription('Завершён');
  expect(report).not.toHaveTextContent('Открыть отчёт');
  expect(report.querySelector('a, button, input, select, textarea, summary, [tabindex]')).toBeNull();
  expect(screen.getByText('Завершён')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(listStatus).toHaveTextContent('Загружаем страницу…');
  expect(listStatus).toHaveAccessibleName('Загрузка списка проверок');
  await waitFor(() => expect(notify).toHaveBeenCalledWith('Не удалось обновить список', expect.any(Object)));
  expect(screen.getByRole('link', { name: new RegExp(row(2).scanId) })).toBeVisible();
  expect(paths).toHaveLength(2);
  failed = false;
  expect(listStatus).toHaveTextContent('Показано проверок: 1.');
  expect(listStatus).toHaveAccessibleName('Список проверок загружен');
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(listStatus).toHaveTextContent('Загружаем страницу…');
  await screen.findByRole('link', { name: new RegExp(row(1).scanId) });
  expect(paths).toHaveLength(3);
  expect(document.querySelector('.workbench-v2__snapshot')).toHaveTextContent('Показано проверок: 2.');
  expect(listStatus).toHaveTextContent('Показано проверок: 2. Следующих страниц нет.');
});
it('B3 initial error retries explicitly; failed first-page reload preserves accepted history', async () => {
  const notify = vi.spyOn(toast, 'error');
  let reads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return reply({ id: 'website-b-owner', email: 'owner@example.test' });
      }

      reads++;

      return reads === 2
        ? reply({ scans: [row(1)], nextCursor: null })
        : reply({ errorCode: 'SCANNER_UNAVAILABLE' }, 503);
    }),
  );
  mount();
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith('Не удалось загрузить проверки', expect.any(Object)),
  );
  expect(reads).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  await screen.findByRole('link', { name: new RegExp(row(1).scanId) });
  expect(reads).toBe(2);
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  await waitFor(() => expect(notify).toHaveBeenCalledWith('Не удалось обновить список', expect.any(Object)));
  expect(screen.getByRole('link', { name: new RegExp(row(1).scanId) })).toBeVisible();
  expect(reads).toBe(3);
});
it('keeps an earlier empty history from looking current when a manual reload fails', async () => {
  const notify = vi.spyOn(toast, 'error');
  let reads = 0;
  let finish!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return reply({ id: 'website-b-owner', email: 'owner@example.test' });
      }

      if (++reads === 1) {
        return reply({ scans: [], nextCursor: null });
      }

      if (reads === 2) {
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      }

      return reply({ scans: [], nextCursor: null });
    }),
  );
  mount();
  const emptyName = 'Проверок пока нет';
  await screen.findByRole('heading', { name: emptyName });
  const status = screen.getByRole('status', { name: 'Список проверок загружен' });
  expect(status).toHaveTextContent('Показано проверок: 0. Следующих страниц нет.');
  const reload = screen.getByRole('button', { name: 'Обновить список' });
  reload.focus();
  fireEvent.click(reload);
  expect(screen.queryByRole('heading', { name: emptyName })).toBeNull();
  expect(reload).toHaveAttribute('aria-disabled', 'true');
  expect(reload).toHaveFocus();
  fireEvent.click(reload);
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  await act(async () => finish(reply({ errorCode: 'SCANNER_UNAVAILABLE' }, 503)));
  expect(notify).toHaveBeenCalledWith('Не удалось обновить список', expect.any(Object));
  expect(status).toBeEmptyDOMElement();
  expect(screen.queryByRole('heading', { name: emptyName })).toBeNull();
  expect(reload).toHaveAccessibleName('Обновить список');
  expect(reload).toHaveFocus();
  expect(reads).toBe(2);
  fireEvent.click(reload);
  await screen.findByRole('heading', { name: emptyName });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(reads).toBe(3);
});
it.each([401, 403] as const)('B3 next-page %s hides accepted private rows', async (status) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      path === '/api/v1/auth/me'
        ? reply({ id: 'website-b-owner', email: 'owner@example.test' })
        : path.includes('cursor=')
          ? reply({}, status)
          : reply({ scans: [row(2)], nextCursor: '100:90' }),
    ),
  );
  mount();
  await screen.findByRole('link', { name: new RegExp(row(2).scanId) });
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  await waitFor(() => expect(screen.queryByRole('link', { name: new RegExp(row(2).scanId) })).toBeNull());
  expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
});
it('B3 session invalidation prevents late page publication and preserves unrelated cache', async () => {
  let finish!: (value: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      path === '/api/v1/auth/me'
        ? reply({ id: 'website-b-owner', email: 'owner@example.test' })
        : new Promise<Response>((resolve) => {
            finish = resolve;
          }),
    ),
  );
  const value = mount();
  value.setQueryData(['unrelated'], 'retained');
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  await act(async () => {
    transitionScanSession(null, value, true);
    finish(reply({ scans: [row(1)], nextCursor: null }));
  });
  expect(screen.queryByRole('link', { name: new RegExp(row(1).scanId) })).toBeNull();
  expect(value.getQueryData(['unrelated'])).toBe('retained');
});
it('B3 active refresh is at most five loaded rows per tick, round-robin, no history crawl', async () => {
  const paths: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      paths.push(path);

      return path.includes('?')
        ? reply({ scans: Array.from({ length: 8 }, (_, i) => row(i + 1, 'running')), nextCursor: '100:90' })
        : reply({ ...row(Number(path.slice(-12)), 'running'), result: null });
    }),
  );
  const value = client();
  const transport = createAuthorizedScanTransport({ subject: 'owner', currentSubject: () => 'owner' });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={value}>{children}</QueryClientProvider>
  );
  vi.useFakeTimers();
  const view = renderHook(() => useScanListPages(transport, ['owner', 1], false), { wrapper });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(view.result.current.snapshot?.scans).toHaveLength(8);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2100);
  });
  expect(paths.filter((path) => !path.includes('?'))).toHaveLength(5);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2100);
  });
  const refreshed = paths.filter((path) => !path.includes('?'));
  expect(refreshed).toHaveLength(10);
  expect(new Set(refreshed).size).toBe(8);
  expect(paths.filter((path) => path.includes('?'))).toEqual([`${root}?limit=50`]);
});
it('B3 transport refuses changed-bound and nondecreasing continuation cursors', async () => {
  const transport = createAuthorizedScanTransport({ subject: 'owner', currentSubject: () => 'owner' });
  for (const cursor of ['101:80', '100:90', '100:91']) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply({ scans: [row(1)], nextCursor: cursor })),
    );
    await expect(transport.listPage!('100:90')).rejects.toThrow();
  }
});
it('B3 status authorization failure pauses refresh and surfaces auth rather than crawling', async () => {
  const value = client();
  const transport = createAuthorizedScanTransport({ subject: 'owner', currentSubject: () => 'owner' });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      path.includes('?') ? reply({ scans: [row(1, 'running')], nextCursor: null }) : reply({}, 401),
    ),
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={value}>{children}</QueryClientProvider>
  );
  vi.useFakeTimers();
  const view = renderHook(() => useScanListPages(transport, ['owner', 2], false), { wrapper });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(view.result.current.snapshot).not.toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2100);
  });
  expect(view.result.current.error).toBeInstanceOf(ScanAccessError);
});

it('B1 background polling keeps the list count, live region, and focused row stable', async () => {
  const value = client();
  const active = row(1, 'running');
  let finish!: (scan: ScanSummary & { percent: null }) => void;
  const get = vi.fn(
    () =>
      new Promise<ScanSummary & { percent: null }>((resolve) => {
        finish = resolve;
      }),
  );
  const listPage = vi.fn(async () => ({ scans: [active], nextCursor: null }));
  const transport = {
    ...unavailableScanTransport,
    kind: 'live' as const,
    capabilities: { list: true, create: false, cancel: false, events: false },
    get,
    listPage,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Unexpected network request');
    }),
  );
  vi.useFakeTimers();
  render(
    <QueryClientProvider client={value}>
      <MemoryRouter>
        <LiveScanContext.Provider value={{ scope: ['live-scans', 1, 'list-a11y-owner'], transport }}>
          <ScanListPage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  const region = screen.getByRole('status', { name: 'Список проверок загружен' });
  const link = screen.getByRole('link', { name: new RegExp(active.scanId) });
  link.focus();
  const updates: string[] = [];
  const observer = new MutationObserver(() => updates.push(region.textContent ?? ''));
  observer.observe(region, { childList: true, characterData: true, subtree: true });
  try {
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(document.querySelector('.workbench-v2__snapshot')).toHaveTextContent('Показано проверок: 1.');
      await act(async () => {
        finish({ ...active, percent: null });
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(document.querySelector('.workbench-v2__snapshot')).toHaveTextContent('Показано проверок: 1.');
    }
    expect(get).toHaveBeenCalledTimes(2);
    expect(listPage).toHaveBeenCalledTimes(1);
    expect(updates).toEqual([]);
    expect(region).toHaveTextContent('Показано проверок: 1.');
    expect(screen.getByRole('link', { name: new RegExp(active.scanId) })).toBe(link);
    expect(link).toHaveFocus();
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    observer.disconnect();
  }
});

it('renders the API imageTag in Docker list rows with the pinned digest and keeps legacy digest-only rows tagless', async () => {
  const pinned = `registry-1.docker.io/library/nginx@${digest}`;
  const tagged = { ...row(2), targetLabel: pinned, imageTag: 'alpine' };
  const digestOnly = { ...row(3), targetLabel: pinned };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return reply({ id: 'website-b-owner', email: 'owner@example.test' });
      }

      if (path === `${root}?limit=50`) {
        return reply({ scans: [tagged, digestOnly], nextCursor: null });
      }

      throw Error('Unexpected list crawl');
    }),
  );
  mount();
  const taggedLink = await screen.findByRole('link', { name: new RegExp(tagged.scanId) });
  const digestLink = screen.getByRole('link', { name: new RegExp(digestOnly.scanId) });
  expect(taggedLink.querySelector('h2')).toHaveTextContent('registry-1.docker.io/library/nginx:alpine');
  expect(taggedLink).toHaveTextContent(`${digest.slice(0, 19)}…`);
  expect(digestLink.querySelector('h2')).toHaveTextContent(
    'registry-1.docker.io/library/nginx · точная сборка',
  );
  expect(digestLink.querySelector('h2')).not.toHaveTextContent('alpine');
  expect(digestLink).toHaveTextContent(`${digest.slice(0, 19)}…`);
});
