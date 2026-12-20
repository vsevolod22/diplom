import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';
import { observe, parse } from '../events';
import { WorkspaceNotifications } from './WorkspaceNotifications';

const client = new QueryClient();
const scanId = crypto.randomUUID();
const now = '2026-01-01T00:00:00Z';

afterEach(() => {
  cleanup();
  transitionScanSession(null, client);
  client.clear();
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('keeps verified GitHub identity and failure detail when opening and reading notifications', async () => {
  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
  transitionScanSession('first', client);
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkspaceNotifications />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const scope = ['live-scans', scanSession().generation, 'first'];
  const commitUrl = `https://github.com/owner/example/commit/${'b'.repeat(40)}`;
  const secondId = crypto.randomUUID();
  act(() => {
    client.setQueryData([...scope, 'github', 'detail', scanId], { scanId, commitUrl, state: 'running' });
    client.setQueryData([...scope, 'github', 'detail', secondId], {
      scanId: secondId,
      commitUrl,
      state: 'running',
    });
    client.setQueryData([...scope, 'scan-history', {}], {
      pages: [
        {
          scans: [
            { scanId, source: 'github', target: commitUrl, state: 'failed' },
            { scanId: secondId, source: 'github', target: commitUrl, state: 'completed' },
          ],
        },
      ],
    });
  });
  const bell = screen.getByRole('button', { name: 'Уведомления, непрочитанных: 2' });
  await user.click(bell);
  const panel = screen.getByRole('dialog', { name: 'Уведомления' });
  expect(panel).toHaveAccessibleDescription('Непрочитанных: 2');
  const link = within(panel).getByRole('link', { name: 'Проверка не удалась' });
  expect(link).toHaveAccessibleDescription(
    expect.stringContaining('GitHub · owner/example · SHA bbbbbbbbbbbb'),
  );
  expect(link).toHaveAttribute('href', `/scans/github/${scanId}#github-status`);
  expect(within(panel).queryByText('Подробности доступны в отчёте.')).toBeNull();
  act(() => {
    client.setQueryData([...scope, 'github', 'detail', scanId], {
      scanId,
      commitUrl,
      state: 'failed',
      failureCode: 'GITHUB_UNAVAILABLE',
    });
  });
  expect(link).toHaveAccessibleDescription(expect.stringContaining('GitHub не ответил на запрос архива.'));
  await user.keyboard('{Escape}');
  expect(bell).toHaveFocus();
  expect(bell).toHaveAccessibleName('Уведомления, непрочитанных: 2');

  await user.click(bell);
  await user.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Проверка не удалась' }));
  expect(bell).toHaveAccessibleName('Уведомления, непрочитанных: 1');
  await user.click(bell);
  const reopened = screen.getByRole('dialog');
  expect(reopened).toHaveAccessibleDescription('Непрочитанных: 1');
  await user.click(within(reopened).getByRole('button', { name: 'Прочитать все' }));
  expect(reopened).toHaveAccessibleDescription('Все прочитаны');
});

it('does not invalidate a running notice another tab confirmed after the filtered request started', async () => {
  transitionScanSession('first', client);
  const user = userEvent.setup();
  const key = workspacePreferenceStorageKey('notifications', false);
  const queued = observe([], [{ scanId, state: 'queued' }], now);
  localStorage.setItem(key, JSON.stringify(queued));
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkspaceNotifications />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const queryKey = [
    'live-scans',
    scanSession().generation,
    'first',
    'scan-history',
    { source: 'image', state: 'running', q: '' },
  ];
  const page = { pages: [{ scans: [], nextCursor: null }] };
  let release!: () => void;
  const pending = client.fetchQuery({
    queryKey,
    queryFn: () =>
      new Promise<typeof page>((resolve) => {
        release = () => resolve(page);
      }),
  });
  const running = observe(queued, [{ scanId, state: 'running' }], now);
  act(() => {
    localStorage.setItem(key, JSON.stringify(running));
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: JSON.stringify(running) }));
  });
  await act(async () => {
    release();
    await pending;
  });
  await user.click(screen.getByRole('button', { name: 'Уведомления' }));
  expect(screen.getByRole('link', { name: 'Идёт проверка' })).toBeVisible();
  await act(async () => {
    await client.fetchQuery({ queryKey, queryFn: async () => page });
  });
  expect(screen.getByRole('link', { name: 'Статус проверки требует уточнения' })).toBeVisible();
});

it('keeps a result that arrived while confirming the older unread list', async () => {
  transitionScanSession('first', client);
  const secondId = crypto.randomUUID();
  const key = workspacePreferenceStorageKey('notifications', false);
  const pending = observe(
    [],
    [
      { scanId, state: 'running' },
      { scanId: secondId, state: 'running' },
    ],
    now,
  );
  localStorage.setItem(key, JSON.stringify(observe(pending, [{ scanId, state: 'completed' }], now)));
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkspaceNotifications />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Уведомления, непрочитанных: 1' }));
  await user.click(screen.getByRole('button', { name: 'Очистить' }));
  act(() => {
    client.setQueryData(['live-scans', scanSession().generation, 'first', 'scan', secondId], {
      scanId: secondId,
      state: 'completed',
    });
  });
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Очистить' }));
  expect(screen.getByRole('link')).toHaveAttribute('href', `/scans/${secondId}`);
  expect(screen.getByRole('dialog')).toHaveAccessibleDescription('Непрочитанных: 1');
});

it('keeps a failed clear recoverable and saves the hidden records on explicit retry', async () => {
  transitionScanSession('quota', client);
  const key = workspacePreferenceStorageKey('notifications', false);
  localStorage.setItem(key, JSON.stringify(observe([], [{ scanId, state: 'running' }], now)));
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkspaceNotifications />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Уведомления' }));
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  await user.click(screen.getByRole('button', { name: 'Очистить' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Изменения уведомлений не сохранены');
  expect(parse(JSON.parse(localStorage.getItem(key)!))[0].hidden).toBe(false);
  write.mockRestore();
  await user.click(screen.getByRole('button', { name: 'Повторить сохранение' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(parse(JSON.parse(localStorage.getItem(key)!))[0].hidden).toBe(true);
});

it('advances pending notices without reopening cleared items until a terminal update', () => {
  const rows = (...states: string[]) => states.map((state) => ({ scanId, state }));
  const queued = observe([], rows('queued'), now);
  const running = observe(queued, rows('running', 'queued'), now);
  expect(running).toMatchObject([{ state: 'running', read: true }]);
  const cleared = [{ ...running[0], hidden: true }];
  const cancelling = observe(cleared, rows('cancelling', 'running'), now);
  expect(cancelling).toMatchObject([{ state: 'cancelling', hidden: true }]);
  const done = observe(cancelling, rows('cancelled', 'queued'), now);
  expect(done).toMatchObject([{ state: 'cancelled', hidden: false, read: false }]);
  expect(parse([done[0], null, { ...done[0], read: true }])).toEqual([{ ...done[0], read: true }]);
});

it('marks a missing running state unconfirmed across remounts until a new observation', async () => {
  transitionScanSession('first', client);
  const user = userEvent.setup();
  const tree = (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkspaceNotifications />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree);
  const scope = ['live-scans', scanSession().generation, 'first', 'scan-history'];
  const running = [...scope, { source: 'image', state: 'running', q: '' }];
  const target = `registry-1.docker.io/library/alpine@sha256:${'a'.repeat(64)}`;
  act(() => {
    client.setQueryData(running, {
      pages: [{ scans: [{ scanId, target, state: 'running' }], nextCursor: null }],
    });
    client.setQueryData(running, { pages: [{ scans: [], nextCursor: null }] });
  });
  view.unmount();
  render(tree);
  const bell = screen.getByRole('button', { name: 'Уведомления' });
  await user.click(bell);
  const panel = screen.getByRole('dialog');
  expect(within(panel).queryByRole('link', { name: 'Идёт проверка' })).not.toBeInTheDocument();
  expect(within(panel).getByRole('link', { name: 'Статус проверки требует уточнения' })).toHaveAttribute(
    'href',
    `/scans/${scanId}`,
  );
  act(() => {
    client.setQueryData([...scope, { source: 'all', state: '', q: '' }], {
      pages: [{ scans: [{ scanId, target, state: 'completed' }], nextCursor: null }],
    });
  });
  expect(within(panel).getByRole('link', { name: 'Проверка завершена' })).toBeVisible();
  expect(panel).toHaveAccessibleDescription('Непрочитанных: 1');
});

it('reconciles GitHub pages with detail only within the current owner and generation', () => {
  transitionScanSession('first', client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkspaceNotifications />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const key = workspacePreferenceStorageKey('notifications', false);
  const records = () => parse(JSON.parse(localStorage.getItem(key) ?? '[]'));
  const scope = ['live-scans', scanSession().generation, 'first', 'github'];
  const list = (state: string) => {
    act(() => {
      client.setQueryData([...scope, 'list'], { pages: [null, { scans: [{ scanId, state }] }] });
    });
  };
  act(() => {
    client.setQueryData([...scope, 'detail', scanId], { scanId, state: 'queued' });
  });
  list('running');
  expect(records()).toMatchObject([{ source: 'github', state: 'running' }]);
  list('completed');
  expect(records()).toMatchObject([{ source: 'github', state: 'completed', read: false }]);
  act(() => transitionScanSession('second', client));
  const late = () => {
    act(() => {
      client.setQueryData([...scope, 'list'], {
        pages: [{ scans: [{ scanId: crypto.randomUUID(), state: 'running' }] }],
      });
    });
  };
  late();
  expect(localStorage.getItem(workspacePreferenceStorageKey('notifications', false))).toBeNull();
  act(() => transitionScanSession('first', client));
  late();
  expect(records()).toHaveLength(1);
});
