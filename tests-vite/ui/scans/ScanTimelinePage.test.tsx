import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanTimelinePage } from '@/pages/scans/ScanTimelinePage';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoIds } from '@/shared/api/scans/scanComparisonFixture';
import type { ScanListPage, ScanSummary } from '@/shared/api/scans/scanTransport';
import { chooseScanSelect } from './scanSelectTestUtils';

const repo = 'registry-1.docker.io/example/timeline';
const otherRepo = 'registry-1.docker.io/example/other';
const digestA = `sha256:${'a'.repeat(64)}`;
const digestB = `sha256:${'b'.repeat(64)}`;
const createdAt = '2026-10-01T12:34:56.000Z';
const id = (suffix: number) => `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
const scan = (suffix: number, options: Partial<ScanSummary> = {}): ScanSummary => ({
  scanId: id(suffix),
  state: 'completed',
  digest: digestA,
  platform: 'linux/amd64',
  targetLabel: `${repo}@${options.digest ?? digestA}`,
  createdAt,
  ...options,
});
const page = (scans: ScanSummary[], nextCursor: string | null = null): ScanListPage => ({
  scans,
  nextCursor,
});
const live = (listPage: LiveContext['transport']['listPage'], owner = 'alice'): LiveContext => ({
  scope: ['live-scans', 1, owner],
  transport: {
    ...fixtureScanTransport,
    kind: 'live',
    listPage,
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    cancel: vi.fn(),
    sbom: vi.fn(),
    vuln: vi.fn(),
  },
});
function mount(value: LiveContext | null = null, demo = false) {
  const client = new QueryClient();
  const tree = (session: LiveContext | null) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[demo ? '/demo/scans/timeline' : '/scans/timeline']}>
        <LiveScanContext.Provider value={session}>
          <ScanTimelinePage demo={demo} />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree(value));

  return { owner: (session: LiveContext) => view.rerender(tree(session)) };
}

const track = () => screen.getByRole('list', { name: 'Сохранённые проверки' });
const rows = () => within(track()).getAllByRole('listitem');
function deferred() {
  let resolve!: (value: ScanListPage) => void;
  const promise = new Promise<ScanListPage>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('uses pinned fixture references for demo grouping, shows fixture dates, and links to demo comparisons', async () => {
  const session = live(vi.fn());
  mount(session, true);
  await screen.findByRole('list', { name: 'Сохранённые проверки' });
  expect(screen.getByRole('combobox', { name: 'Репозиторий' })).toHaveTextContent(
    'registry-1.docker.io/example/compare-demo',
  );
  expect(rows().some((entry) => entry.textContent?.includes(compareDemoIds.a))).toBe(true);
  expect(rows().some((entry) => entry.querySelector('time')?.dateTime.startsWith('2026-'))).toBe(true);
  expect(
    within(track())
      .getAllByRole('link', { name: /^Сравнить/ })
      .every((link) => link.getAttribute('href')?.startsWith('/demo/scans/compare?a=')),
  ).toBe(true);
  expect(session.transport.listPage).not.toHaveBeenCalled();
});

it('preserves live order and changes builds by exact digest, including repeat and return links across pages', async () => {
  const notify = vi.spyOn(toast, 'error');
  const continuation = deferred();
  const listPage = vi
    .fn()
    .mockResolvedValueOnce(
      page(
        [
          scan(6, { state: 'queued' }),
          scan(5),
          scan(4, { state: 'partial' }),
          scan(3, { digest: digestB, createdAt: undefined }),
          scan(7, { platform: 'linux/arm64' }),
          scan(8, { targetLabel: `${otherRepo}@${digestA}` }),
          scan(9, { targetLabel: `${repo}:latest`, imageReference: `${repo}@${digestA}` }),
          scan(10, { targetLabel: `${repo}:latest@${digestA}` }),
          scan(11, { targetLabel: `${repo}@${digestB}` }),
        ],
        '10:2',
      ),
    )
    .mockRejectedValueOnce(new Error('network'))
    .mockReturnValueOnce(continuation.promise);
  const session = live(listPage);
  const user = userEvent.setup();
  mount(session);
  await screen.findByRole('list', { name: 'Сохранённые проверки' });
  expect(rows()).toHaveLength(3);
  expect(rows()[0]).toHaveTextContent(id(5));
  expect(rows()[1]).toHaveTextContent(id(4));
  expect(rows()[2]).toHaveTextContent('Дата недоступна');
  expect(rows()[0].querySelector('time')).toHaveAttribute('datetime', createdAt);
  expect(screen.getByText('Проверки без подтверждённой сборки: 3')).toBeVisible();
  expect(within(rows()[0]).getByRole('link')).toHaveAttribute('href', `/scans/compare?a=${id(4)}&b=${id(5)}`);
  expect(within(rows()[1]).getByRole('link')).toHaveAttribute('href', `/scans/compare?a=${id(3)}&b=${id(4)}`);
  expect(screen.getByText('Показано проверок образов: 9. Доступна следующая страница.')).toBeVisible();
  expect(screen.getByText('Проверок образов в работе: 1.')).toBeVisible();

  const older = screen.getByRole('button', { name: 'Показать ещё' });
  older.focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith('Не удалось загрузить историю', expect.any(Object)),
  );
  expect(older).toHaveAccessibleName('Показать ещё');
  expect(older).toHaveFocus();
  expect(rows()).toHaveLength(3);
  await user.keyboard('{Enter}');
  expect(older).toHaveAttribute('aria-disabled', 'true');
  await user.keyboard('{Enter}');
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, '10:2', '10:2']);
  await act(async () => continuation.resolve(page([scan(1, { createdAt: '2026-09-01T00:00:00Z' })])));
  expect(older).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Обновить историю' })).toHaveFocus();
  expect(screen.getByText('Сборки: 2 · Проверки: 4')).toBeVisible();
  expect(rows()[1]).toHaveTextContent('Возврат к прежней сборке');
  expect(rows()[1]).toHaveTextContent(digestA);
  expect(rows()[2]).toHaveTextContent(digestB);
  expect(within(rows()[1]).getByRole('link', { name: /^Сравнить проверки этой сборки/ })).toHaveAttribute(
    'href',
    `/scans/compare?a=${id(1)}&b=${id(4)}`,
  );
  expect(within(rows()[2]).getByRole('link')).toHaveAttribute('href', `/scans/compare?a=${id(1)}&b=${id(3)}`);

  const platform = screen.getByRole('combobox', { name: 'Платформа' });
  platform.focus();
  await user.keyboard('{Enter}');
  const arm = within(await screen.findByRole('listbox')).getByRole('option', { name: 'linux/arm64' });
  await user.keyboard('{ArrowDown}');
  expect(arm).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(platform).toHaveFocus();
  expect(platform).toHaveTextContent('linux/amd64');
  expect(rows()).toHaveLength(4);
  await user.keyboard('{ArrowDown}');
  await user.keyboard('{ArrowDown}{Enter}');
  expect(platform).toHaveFocus();
  expect(platform).toHaveTextContent('linux/arm64');
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toHaveTextContent(id(7));
  expect(within(track()).queryAllByRole('link')).toHaveLength(0);
  const repository = screen.getByRole('combobox', { name: 'Репозиторий' });
  await chooseScanSelect(repository, otherRepo);
  expect(repository).toHaveFocus();
  expect(repository).toHaveTextContent(otherRepo);
  expect(platform).toHaveTextContent('linux/amd64');
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toHaveTextContent(id(8));
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, '10:2', '10:2']);
  for (const method of ['list', 'get', 'sbom', 'vuln', 'create', 'cancel'] as const) {
    expect(session.transport[method]).not.toHaveBeenCalled();
  }
});

it('does not advertise a blocked continuation after a failed refresh', async () => {
  const first = page([scan(2)], '2:1');
  const listPage = vi
    .fn()
    .mockResolvedValueOnce(first)
    .mockRejectedValueOnce(new Error('500'))
    .mockResolvedValue(first);
  const user = userEvent.setup();
  mount(live(listPage));
  expect(await screen.findByText(/Доступна следующая страница/)).toBeVisible();
  const refresh = screen.getByRole('button', { name: 'Обновить историю' });
  await user.click(refresh);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument());
  expect(screen.queryByText(/Доступна следующая страница/)).not.toBeInTheDocument();
  expect(rows()[0]).toHaveTextContent(id(2));
  await user.click(refresh);
  expect(await screen.findByRole('button', { name: 'Показать ещё' })).toBeVisible();
});

it('removes exhausted pagination without stealing focus when timeline access returns', async () => {
  const newer = scan(2);
  const older = scan(1);
  const fullPage = page([newer, older]);
  const listPage = vi
    .fn()
    .mockResolvedValueOnce(page([newer], '2:1'))
    .mockResolvedValueOnce(page([older]))
    .mockResolvedValue(fullPage);
  const session = live(listPage);
  const user = userEvent.setup();
  const view = mount(session);
  await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Обновить историю' })).toHaveFocus();

  view.owner({
    ...session,
    transport: {
      ...session.transport,
      capabilities: { ...session.transport.capabilities, list: false },
    },
  });
  expect(screen.queryByRole('button', { name: 'Обновить историю' })).not.toBeInTheDocument();
  const historyLink = screen.getByRole('link', { name: 'Мои проверки' });
  historyLink.focus();

  view.owner(session);
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  expect(historyLink).toHaveFocus();

  view.owner({ ...session, scope: ['live-scans', 2, 'alice'] });
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, '2:1', undefined, undefined]);
});

it('distinguishes unconfirmed history from empty history and discards records across owner changes or denial', async () => {
  const notify = vi.spyOn(toast, 'error');
  const firstPage = deferred();
  const continuation = deferred();
  const listPage = vi.fn().mockReturnValueOnce(firstPage.promise).mockReturnValueOnce(continuation.promise);
  const user = userEvent.setup();
  const view = mount(live(listPage));
  expect(screen.getByText('Загружаем историю…')).toBeVisible();
  expect(screen.queryByText('Пока нет проверок образов.')).toBeNull();
  await act(async () => firstPage.resolve(page([scan(1)], '2:1')));
  expect(rows()[0]).toHaveTextContent(id(1));
  await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

  const newOwnerPage = deferred();
  view.owner(live(vi.fn().mockReturnValueOnce(newOwnerPage.promise), 'bob'));
  expect(listPage.mock.calls[1][1].aborted).toBe(true);
  await act(async () => continuation.resolve(page([scan(9)])));
  expect(screen.queryByText(id(1))).toBeNull();
  expect(screen.queryByText(id(9))).toBeNull();
  expect(screen.queryByText('Пока нет проверок образов.')).toBeNull();
  await act(async () => newOwnerPage.resolve(page([])));
  expect(screen.getByText('Пока нет проверок образов.')).toBeVisible();
  expect(screen.getByRole('link', { name: 'общей истории' })).toHaveAttribute('href', '/scans');

  view.owner(
    live(
      vi
        .fn()
        .mockResolvedValueOnce(page([scan(2)], '2:1'))
        .mockRejectedValueOnce(new ScanAccessError(403)),
      'carol',
    ),
  );
  await screen.findByRole('list', { name: 'Сохранённые проверки' });
  await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
  await waitFor(() => expect(notify).toHaveBeenCalledWith('Нет доступа к истории', expect.any(Object)));
  expect(screen.queryByText(id(2))).toBeNull();
  expect(screen.queryByText('Пока нет проверок образов.')).toBeNull();
});
