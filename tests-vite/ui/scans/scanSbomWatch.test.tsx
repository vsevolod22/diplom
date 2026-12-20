import '@testing-library/jest-dom/vitest';
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import { ScanListPage } from '@/pages/scans/ScanListPage';
import {
  readSbomWatch,
  SBOM_WATCH_LIMIT,
  sbomWatchStatus,
  setSbomWatch,
} from '@/features/scan-sbom-watch/scanSbomWatch';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import {
  createAuthorizedScanTransport,
  ScanAccessError,
  ScanNotFoundError,
} from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';

const owner = 'watch-owner';
const scanId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const id = scanId(1);
const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/library/alpine@${digest}`;
const storageKey = `diplom:sbom-watch:v1:${owner}`;
const base = '/api/v1/browser/scans';
const clients: QueryClient[] = [];
const running = {
  scanId: id,
  state: 'running',
  imageReference: image,
  digest,
  platform: 'linux/amd64',
  checks: ['sbom'],
  perCheck: { sbom: null },
  progress: {
    basis: 'durable-outcomes-v1',
    requestedChecks: ['sbom'],
    outcomes: { sbom: 'checked' },
    resolvedChecks: 1,
    checkedChecks: 1,
  },
} satisfies ScanStatus;
const published = {
  scanId: id,
  state: 'partial',
  imageReference: image,
  digest,
  platform: 'linux/amd64',
  checks: ['secret', 'sbom'],
  perCheck: {
    secret: null,
    sbom: {
      check: 'sbom',
      coverage: 'image',
      outcome: 'checked',
      componentCount: 2,
      checkedAt: '2026-01-01T00:00:00Z',
      scannerVersion: 'test',
    },
  },
} satisfies ScanStatus;

function mount(path: string, context: LiveContext) {
  const client = new QueryClient();
  clients.push(client);
  const content = (current = context) => (
    <QueryClientProvider client={client}>
      <LiveScanContext.Provider value={current}>
        <MemoryRouter initialEntries={[path]}>
          <Link to="/other">Уйти из истории</Link>
          <Routes>
            <Route path="/scans" element={<ScanListPage />} />
            <Route path="/scans/:scanId" element={<ScanDetailPage />} />
            <Route path="/other" element={<Link to="/scans">Вернуться в историю</Link>} />
          </Routes>
        </MemoryRouter>
      </LiveScanContext.Provider>
    </QueryClientProvider>
  );

  return { ...render(content()), content };
}

const watch = () => within(screen.getByRole('region', { name: 'Жду SBOM' }));
const json = (body: unknown) => new Response(JSON.stringify(body));
const transportWith = (get: ScanTransport['get']): ScanTransport => ({
  ...unavailableScanTransport,
  kind: 'live',
  capabilities: { list: true, create: false, cancel: false, events: false },
  list: async () => [],
  get,
});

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
  for (const client of clients.splice(0)) {
    client.clear();
  }
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('stores only validated, bounded scan IDs under the owner key and removes the last record', () => {
  localStorage.setItem(storageKey, JSON.stringify([id, id, '../scans', { scanId: scanId(2), image }]));
  expect(readSbomWatch(owner)).toEqual([id]);
  expect(readSbomWatch('other-owner')).toEqual([]);
  expect(setSbomWatch(owner, '../scans', true)).toBe('unavailable');
  for (let n = 2; n <= SBOM_WATCH_LIMIT; n++) {
    expect(setSbomWatch(owner, scanId(n), true)).toBe('saved');
  }
  expect(setSbomWatch(owner, scanId(SBOM_WATCH_LIMIT + 1), true)).toBe('full');
  const ids = readSbomWatch(owner);
  expect(ids).toHaveLength(SBOM_WATCH_LIMIT);
  expect(localStorage.getItem(storageKey)).toBe(JSON.stringify(ids));
  for (const watchedId of ids ?? []) {
    expect(setSbomWatch(owner, watchedId, false)).toBe('saved');
  }
  expect(localStorage.getItem(storageKey)).toBeNull();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage disabled');
  });
  expect(setSbomWatch(owner, id, true)).toBe('unavailable');
});

it('does not infer readiness from overall completion or from an unpublished checkpoint', () => {
  expect(sbomWatchStatus(running)).toBe('waiting');
  expect(sbomWatchStatus(published)).toBe('ready');
  expect(sbomWatchStatus({ scanId: id, state: 'completed', checks: ['sbom'] })).toBe('unknown');
  expect(
    sbomWatchStatus({ scanId: id, state: 'cancelled', checks: ['sbom'], perCheck: { sbom: null } }),
  ).toBe('not-produced');
  expect(sbomWatchStatus({ scanId: id, state: 'running', checks: ['vuln'] })).toBe('unknown');
  expect(sbomWatchStatus({ ...running, state: 'completed' })).toBe('unknown');
});

it('marks a scan in detail, checks it outside the loaded history, then opens the published report on the next visit', async () => {
  let status: ScanStatus = running;
  const fetchRequest = vi.fn(async (path: string, init?: RequestInit) => {
    expect(init?.method).toBe('GET');

    if (path === `${base}?limit=50`) {
      return json({ scans: [], nextCursor: null });
    }

    if (path === `${base}/${id}`) {
      return json({ ...status, result: null });
    }

    throw new Error(`Unexpected request: ${path}`);
  });
  vi.stubGlobal('fetch', fetchRequest);
  const transport = createAuthorizedScanTransport({ subject: owner, currentSubject: () => owner });
  const showSuccess = vi.spyOn(toast, 'success');
  mount(`/scans/${id}`, { scope: ['live-scans', 1, owner], transport });
  const mark = await screen.findByRole('button', { name: 'Жду SBOM', pressed: false });
  fireEvent.click(mark);
  expect(mark).toHaveAttribute('aria-pressed', 'true');
  expect(showSuccess).toHaveBeenCalledWith('Отметка сохранена.', { id: `sbom-watch:${id}` });
  expect(screen.queryByText(/Отметка хранится/)).not.toBeInTheDocument();
  expect(screen.queryByText(/автоматические уведомления/)).not.toBeInTheDocument();
  expect(localStorage.getItem(storageKey)).toBe(JSON.stringify([id]));

  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Путь к отчёту' })).getByRole('link', {
      name: 'Мои проверки',
    }),
  );
  await watch().findByText('Ожидаем SBOM.');
  expect(watch().queryByRole('link')).toBeNull();
  expect(fetchRequest.mock.calls.filter(([path]) => path === `${base}/${id}`)).toHaveLength(2);

  status = published;
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
  });
  expect(watch().getByText('Ожидаем SBOM.')).toBeVisible();
  expect(fetchRequest.mock.calls.filter(([path]) => path === `${base}/${id}`)).toHaveLength(2);

  fireEvent.click(screen.getByRole('link', { name: 'Уйти из истории' }));
  fireEvent.click(screen.getByRole('link', { name: 'Вернуться в историю' }));
  const report = await watch().findByRole('link', { name: 'Открыть отчёт' });
  expect(report).toHaveAttribute('href', `/scans/${id}`);
  expect(fetchRequest.mock.calls.filter(([path]) => path === `${base}/${id}`)).toHaveLength(3);
  fireEvent.click(report);
  expect(await screen.findByRole('heading', { name: 'Отчёт по образу' })).toBeVisible();
  const remove = await screen.findByRole('button', { name: 'Снять отметку «Жду SBOM»' });
  fireEvent.click(remove);
  const dialog = screen.getByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
  expect(readSbomWatch(owner)).toEqual([id]);
  fireEvent.click(remove);
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Снять отметку' }));
  expect(readSbomWatch(owner)).toEqual([]);
  expect(remove).not.toBeInTheDocument();
  expect(fetchRequest.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
});

it('publishes the finished watch when the list refreshes, without guessing readiness from state', async () => {
  setSbomWatch(owner, id, true);
  let status: ScanStatus = running;
  const get = vi.fn(async () => status);
  const transport = {
    ...transportWith(get),
    listPage: async () => ({
      scans: [{ scanId: id, state: status.state, targetLabel: image }],
      nextCursor: null,
    }),
  };
  mount('/scans', { scope: ['live-scans', 1, owner], transport });
  await watch().findByText('Ожидаем SBOM.');
  status = published;
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  expect(await watch().findByRole('link')).toHaveAttribute('href', `/scans/${id}`);
  expect(get).toHaveBeenCalledTimes(2);
});

it('renders each watch independently, aborts removed reads and guards the next row from a double click', async () => {
  setSbomWatch(owner, id, true);
  setSbomWatch(owner, scanId(2), true);
  let delayed: AbortSignal | undefined;
  const transport = transportWith(async (requested, signal) => {
    if (requested === id) {
      return published;
    }

    delayed = signal;

    return new Promise<ScanStatus>(() => {});
  });
  mount('/scans', { scope: ['live-scans', 1, owner], transport });
  expect(await watch().findByRole('link')).toHaveAttribute('href', `/scans/${id}`);
  expect(watch().getByText('Проверяем статус SBOM…')).toBeVisible();
  const [first, second] = watch().getAllByRole('button', { name: 'Снять отметку' });
  fireEvent.click(first, { detail: 1, clientX: 90, clientY: 210 });
  fireEvent.click(second, { detail: 2, clientX: 90, clientY: 210 });
  expect(delayed?.aborted).toBe(true);
  expect(readSbomWatch(owner)).toEqual([id]);
  expect(watch().getByRole('link')).toHaveAttribute('href', `/scans/${id}`);
});

it('updates the visible set when another tab removes or adds an owner watch', async () => {
  setSbomWatch(owner, id, true);
  mount('/scans', { scope: ['live-scans', 1, owner], transport: transportWith(async () => published) });
  await watch().findByRole('link');
  localStorage.removeItem(storageKey);
  fireEvent(window, new StorageEvent('storage', { key: storageKey, newValue: null }));
  expect(watch().queryByRole('button')).toBeNull();
  expect(watch().getByText('Отмеченных сканов больше нет.')).toBeVisible();
  localStorage.setItem(storageKey, JSON.stringify([id]));
  fireEvent(window, new StorageEvent('storage', { key: storageKey, newValue: JSON.stringify([id]) }));
  expect(await watch().findByRole('link')).toHaveAttribute('href', `/scans/${id}`);
});

it('keeps negative and unknown results distinct, including 404, transport failure and a mismatched scan ID', async () => {
  const ids = Array.from({ length: 4 }, (_, n) => scanId(n + 1));
  for (const item of ids) {
    setSbomWatch(owner, item, true);
  }
  const get = vi.fn<ScanTransport['get']>(async (requested) => {
    if (requested === ids[0]) {
      return { scanId: requested, state: 'partial', checks: ['sbom'], perCheck: { sbom: null } };
    }

    if (requested === ids[1]) {
      throw new ScanNotFoundError();
    }

    if (requested === ids[2]) {
      throw new TypeError('Network failure');
    }

    return published;
  });
  mount('/scans', { scope: ['live-scans', 1, owner], transport: transportWith(get) });
  await watch().findByText('Результат SBOM не получен.');
  expect(watch().getAllByText('Статус SBOM неизвестен.')).toHaveLength(3);
  expect(watch().queryByRole('link')).toBeNull();
  expect(watch().queryByText(image.split('@')[0])).toBeNull();
  const row = watch()
    .getAllByRole('listitem')
    .find((item) => item.textContent?.includes(id))!;
  const remove = within(row).getByRole('button', { name: 'Снять отметку' });
  const showSuccess = vi.spyOn(toast, 'success');
  remove.focus();
  fireEvent.click(remove);
  expect(watch().getByRole('heading')).toHaveFocus();
  expect(watch().queryByText(id)).toBeNull();
  expect(readSbomWatch(owner)).not.toContain(id);
  expect(showSuccess).toHaveBeenCalledWith('Отметка снята.', { id: `sbom-watch:${id}` });
  expect(get).toHaveBeenCalledTimes(4);
});

it('does not expose a ready link if the same visit hits an authorization failure', async () => {
  setSbomWatch(owner, id, true);
  setSbomWatch(owner, scanId(2), true);
  const transport = transportWith(async (requested) => {
    if (requested === id) {
      return published;
    }

    throw new ScanAccessError(403);
  });
  mount('/scans', { scope: ['live-scans', 1, owner], transport });
  await waitFor(() => expect(watch().getAllByText('Статус SBOM неизвестен.')).toHaveLength(2));
  expect(watch().queryByRole('link')).toBeNull();
  expect(watch().queryByText(image.split('@')[0])).toBeNull();
});

it('aborts outstanding reads on an owner change and ignores the old response', async () => {
  setSbomWatch(owner, id, true);
  let finish!: (value: ScanStatus) => void;
  const pending = new Promise<ScanStatus>((resolve) => {
    finish = resolve;
  });
  const get = vi.fn<ScanTransport['get']>(() => pending);
  const transport = transportWith(get);
  const view = mount('/scans', { scope: ['live-scans', 1, owner], transport });
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  const signal = get.mock.calls[0][1];
  view.rerender(view.content({ scope: ['live-scans', 2, 'other-owner'], transport }));
  expect(signal?.aborted).toBe(true);
  await act(async () => finish(published));
  expect(screen.queryByRole('region', { name: 'Жду SBOM' })).toBeNull();
  expect(get).toHaveBeenCalledTimes(1);
});
