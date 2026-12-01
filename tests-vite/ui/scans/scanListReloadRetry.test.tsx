import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { ScanListPage } from '@/pages/scans/ScanListPage';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanListPage as ScanPage, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';

const row = (scanId: string, state: ScanSummary['state'] = 'completed'): ScanSummary => ({
  scanId,
  state,
  targetLabel: `image/${scanId}`,
});

function deferPage() {
  let resolve!: (page: ScanPage) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<ScanPage>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function mountList(listPage: NonNullable<ScanTransport['listPage']>, get = vi.fn<ScanTransport['get']>()) {
  const transport: ScanTransport = {
    ...unavailableScanTransport,
    kind: 'live',
    capabilities: { ...unavailableScanTransport.capabilities, list: true },
    listPage,
    get,
  };
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/scans']}>
        <LiveScanContext.Provider value={{ scope: ['live-scans', 1, 'test-owner'], transport }}>
          <ScanListPage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('retries a failed first-page reload without using the retained cursor', async () => {
  const user = userEvent.setup();
  const previous: ScanSummary = { scanId: 'previous', state: 'completed', targetLabel: 'Previous image' };
  const fresh: ScanSummary = { scanId: 'fresh', state: 'completed', targetLabel: 'Fresh image' };
  const continuation: ScanSummary = { scanId: 'continuation', state: 'completed', targetLabel: 'Next image' };
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockResolvedValueOnce({ scans: [previous], nextCursor: 'old-cursor' })
    .mockRejectedValueOnce(new Error('First page unavailable'))
    .mockResolvedValueOnce({ scans: [fresh], nextCursor: 'fresh-cursor' })
    .mockResolvedValueOnce({ scans: [continuation], nextCursor: null });
  mountList(listPage);

  const previousRow = await screen.findByRole('link', { name: /Previous image/ });
  const reload = screen.getByRole('button', { name: 'Обновить список' });
  reload.focus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('Показаны последние полученные проверки.');
  expect(previousRow).toBeVisible();
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, undefined]);

  expect(screen.queryByRole('button', { name: 'Повторить загрузку страницы' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Повторить загрузку списка' })).toBe(reload);
  expect(reload).toHaveFocus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(listPage).toHaveBeenCalledTimes(3));
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, undefined, undefined]);
  expect(await screen.findByRole('link', { name: /Fresh image/ })).toBeVisible();
  expect(previousRow).not.toBeInTheDocument();
  expect(reload).toHaveFocus();

  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(await screen.findByRole('link', { name: /Next image/ })).toBeVisible();
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([
    undefined,
    undefined,
    undefined,
    'fresh-cursor',
  ]);
});

it('keeps the initial retry during loading and another failure, then focuses the history heading on success', async () => {
  const user = userEvent.setup();
  const failedRetry = deferPage();
  const successfulRetry = deferPage();
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockRejectedValueOnce(new Error('Initial read unavailable'))
    .mockReturnValueOnce(failedRetry.promise)
    .mockReturnValueOnce(successfulRetry.promise);
  mountList(listPage);

  const retry = await screen.findByRole('button', { name: 'Повторить загрузку' });
  retry.focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Загружаем список…' })).toBe(retry);
  expect(retry).toHaveFocus();
  expect(retry).toHaveAttribute('aria-disabled', 'true');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Проверок пока нет' })).not.toBeInTheDocument();
  await user.keyboard('{Enter} ');
  fireEvent.click(retry);
  expect(listPage).toHaveBeenCalledTimes(2);

  await act(async () => failedRetry.reject(new Error('Still unavailable')));
  expect(screen.getByRole('button', { name: 'Повторить загрузку' })).toBe(retry);
  expect(retry).toHaveFocus();
  expect(retry).not.toHaveAttribute('aria-disabled');
  await user.keyboard('{Enter}');
  await act(async () => successfulRetry.resolve({ scans: [], nextCursor: null }));
  expect(screen.getByRole('heading', { name: 'Проверок пока нет' })).toBeVisible();
  expect(retry).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Мои проверки' })).toHaveFocus();
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, undefined, undefined]);
});

it('does not pull focus back from navigation after the initial retry succeeds', async () => {
  const user = userEvent.setup();
  const pending = deferPage();
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockRejectedValueOnce(new Error('Initial read unavailable'))
    .mockReturnValueOnce(pending.promise);
  mountList(listPage);

  const retry = await screen.findByRole('button', { name: 'Повторить загрузку' });
  retry.focus();
  await user.keyboard('{Enter}');
  await user.tab({ shift: true });
  const logout = screen.getByRole('button', { name: 'Выйти' });
  expect(logout).toHaveFocus();
  await act(async () => pending.resolve({ scans: [row('first')], nextCursor: null }));
  expect(screen.getByRole('link', { name: 'Открыть отчёт: image/first, ID first' })).toBeVisible();
  expect(logout).toHaveFocus();
  expect(listPage).toHaveBeenCalledTimes(2);
});

it('keeps pagination focused through failure and append, then hands off when the cursor is exhausted', async () => {
  const user = userEvent.setup();
  const failedPage = deferPage();
  const retryPage = deferPage();
  const lastPage = deferPage();
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockResolvedValueOnce({ scans: [row('first')], nextCursor: 'first-cursor' })
    .mockReturnValueOnce(failedPage.promise)
    .mockReturnValueOnce(retryPage.promise)
    .mockReturnValueOnce(lastPage.promise);
  mountList(listPage);

  const more = await screen.findByRole('button', { name: 'Показать ещё' });
  const reload = screen.getByRole('button', { name: 'Обновить список' });
  more.focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Показать ещё' })).toBe(more);
  expect(screen.getByRole('status', { name: 'Загрузка списка проверок' })).toHaveTextContent(
    'Загружаем страницу…',
  );
  expect(more).toHaveFocus();
  expect(more).toHaveAttribute('aria-disabled', 'true');
  expect(reload).toHaveAttribute('aria-disabled', 'true');
  await user.keyboard('{Enter} ');
  fireEvent.click(reload);
  expect(listPage).toHaveBeenCalledTimes(2);

  await act(async () => failedPage.reject(new Error('Next page unavailable')));
  expect(screen.getByRole('button', { name: 'Повторить загрузку страницы' })).toBe(more);
  expect(more).toHaveFocus();
  await user.keyboard('{Enter}');
  await act(async () => retryPage.resolve({ scans: [row('second')], nextCursor: 'second-cursor' }));
  expect(screen.getByRole('button', { name: 'Показать ещё' })).toBe(more);
  expect(more).toHaveFocus();

  await user.keyboard('{Enter}');
  await act(async () => lastPage.resolve({ scans: [row('third')], nextCursor: null }));
  expect(screen.getByRole('link', { name: 'Открыть отчёт: image/third, ID third' })).toBeVisible();
  expect(more).not.toBeInTheDocument();
  expect(reload).toHaveFocus();
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([
    undefined,
    'first-cursor',
    'first-cursor',
    'second-cursor',
  ]);
});

it.each(['row', 'body'] as const)(
  'leaves focus on the %s if the user moved before the last page arrived',
  async (destination) => {
    const user = userEvent.setup();
    const pending = deferPage();
    const listPage = vi
      .fn<NonNullable<ScanTransport['listPage']>>()
      .mockResolvedValueOnce({ scans: [row('first')], nextCursor: 'cursor' })
      .mockReturnValueOnce(pending.promise);
    mountList(listPage);

    const more = await screen.findByRole('button', { name: 'Показать ещё' });
    const link = screen.getByRole('link', { name: 'Открыть отчёт: image/first, ID first' });
    more.focus();
    await user.keyboard('{Enter}');
    await user.tab({ shift: true });
    expect(link).toHaveFocus();
    if (destination === 'body') link.blur();
    await act(async () => pending.resolve({ scans: [], nextCursor: null }));
    expect(more).not.toBeInTheDocument();
    expect(destination === 'body' ? document.body : link).toHaveFocus();
    expect(listPage).toHaveBeenCalledTimes(2);
  },
);

it.each([401, 403] as const)(
  'does not restore a history action or retain rows on HTTP %s',
  async (status) => {
    const user = userEvent.setup();
    const pending = deferPage();
    const listPage = vi
      .fn<NonNullable<ScanTransport['listPage']>>()
      .mockResolvedValueOnce({ scans: [row('first')], nextCursor: 'cursor' })
      .mockReturnValueOnce(pending.promise);
    mountList(listPage);

    const more = await screen.findByRole('button', { name: 'Показать ещё' });
    more.focus();
    await user.keyboard('{Enter}');
    await act(async () => pending.reject(new ScanAccessError(status)));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      status === 401 ? /Сессия больше не действует/ : /Проверки пока недоступны/,
    );
    expect(screen.queryByRole('link', { name: /image\/first/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Обновить список' })).not.toBeInTheDocument();
    expect(more).not.toBeInTheDocument();
    expect(document.body).toHaveFocus();
    expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, 'cursor']);
  },
);

it('hands focus off when the active-refresh retry disappears, without reading a page', async () => {
  vi.useFakeTimers();
  const active = row('active', 'running');
  const get = vi
    .fn<ScanTransport['get']>()
    .mockRejectedValueOnce(new Error('Refresh unavailable'))
    .mockResolvedValueOnce({ ...active, state: 'completed' });
  const listPage = vi.fn(async () => ({ scans: [active], nextCursor: null }));
  mountList(listPage, get);

  await act(async () => vi.advanceTimersByTimeAsync(1));
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  const retry = screen.getByRole('button', { name: 'Повторить обновление активных проверок' });
  retry.focus();
  fireEvent.click(retry);
  expect(retry).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Обновить список' })).toHaveFocus();
  expect(listPage).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(2001));
  expect(get).toHaveBeenCalledTimes(2);
  expect(listPage).toHaveBeenCalledTimes(1);
});
