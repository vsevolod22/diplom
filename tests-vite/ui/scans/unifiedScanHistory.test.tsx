import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { ScanRoutes } from '@/app/routes/ScanRoutes';
import { BROWSER_SESSION_QUERY_KEY } from '@/shared/api/auth/readBrowserSession';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import type { ScanHistoryRow } from '@/shared/api/scans/scanHistoryTransport';
import { chooseScanSelect } from './scanSelectTestUtils';

const ENDPOINT = '/api/v1/browser/scan-history';
const FIRST_PAGE = `${ENDPOINT}?source=all`;
const IMAGE_LIST = '/api/v1/browser/scans?limit=50';
const DIGEST = `sha256:${'a'.repeat(64)}`;
const githubRepo = 'owner/example';
const githubSha = 'b'.repeat(40);
const image: ScanHistoryRow = {
  scanId: '00000000-0000-4000-8000-000000000001',
  source: 'image',
  target: `registry-1.docker.io/library/alpine@${DIGEST}`,
  state: 'running',
  createdAt: '2026-12-10T10:00:00.000Z',
};
const github: ScanHistoryRow = {
  scanId: '00000000-0000-4000-8000-000000000002',
  source: 'github',
  target: `https://github.com/${githubRepo}/commit/${githubSha}`,
  state: 'completed',
  createdAt: null,
};
const continuation = 'Y3Vyc29yLTE';
let client: QueryClient;

const reply = (data: object, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function open(path = '/scans') {
  const router = createMemoryRouter([{ path: '*', element: <ScanRoutes /> }], { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router };
}

function mockBrowserApi(
  handle: (path: string, init?: RequestInit) => Response | Promise<Response>,
  currentOwner = () => 'first-owner',
) {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/auth/me') {
      const owner = currentOwner();
      return owner ? reply({ id: owner, email: `${owner}@example.test` }) : reply({}, 401);
    }
    return handle(path, init);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => {
  client = new QueryClient();
  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
});

afterEach(() => {
  cleanup();
  transitionScanSession(null, client, true);
  client.clear();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('shows mixed records and applies source, state and search before asking for another page', async () => {
  const older = { ...image, scanId: '00000000-0000-4000-8000-000000000003', state: 'partial' };
  const filtered = `${ENDPOINT}?source=github&state=completed&q=owner+%26+repo`;
  const requests: string[] = [];
  mockBrowserApi((path, init) => {
    expect(init).toMatchObject({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    });
    requests.push(path);
    if (path === FIRST_PAGE) return reply({ scans: [image, github], nextCursor: continuation });
    if (path === `${FIRST_PAGE}&cursor=${continuation}`) return reply({ scans: [older], nextCursor: null });
    if (path === filtered) return reply({ scans: [], nextCursor: null });
    throw new Error('Unexpected request');
  });

  const { router } = open();
  const title = await screen.findByRole('heading', { name: 'Мои проверки', level: 1 });
  const history = title.closest('section')!;
  const imageLink = await within(history).findByRole('link', {
    name: /^Ход проверки: registry-1\.docker\.io\/library\/alpine .*Образ/,
  });
  const githubLink = within(history).getByRole('link', {
    name: /^Открыть отчёт: .*Коммит GitHub .*Дата неизвестна/,
  });
  expect(imageLink).toHaveAttribute('href', `/scans/${image.scanId}`);
  expect(imageLink).toHaveTextContent('Образ');
  expect(imageLink.querySelector('time')).toHaveAttribute('datetime', image.createdAt);
  expect(githubLink).toHaveAttribute('href', `/scans/github/${github.scanId}`);
  expect(githubLink).toHaveAttribute('title', github.target);
  expect(githubLink).toHaveTextContent(`${githubRepo} · ${githubSha.slice(0, 12)}`);
  expect(githubLink.querySelector('h2')).not.toHaveTextContent(githubSha);
  expect(githubLink).toHaveAccessibleName(expect.stringContaining(`${githubSha}, ID ${github.scanId}`));
  expect(imageLink).toHaveAccessibleName(expect.stringContaining(`${DIGEST}, ID ${image.scanId}`));
  expect(githubLink).toHaveTextContent('Коммит GitHub');
  expect(githubLink).toHaveTextContent('Дата неизвестна');
  expect(within(history).getByRole('link', { name: 'Новая проверка' })).toHaveAttribute('href', '/scans/new');
  expect(requests).toEqual([FIRST_PAGE]);

  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  await screen.findByRole('link', { name: new RegExp(older.scanId) });
  expect(
    within(history)
      .getAllByRole('listitem')
      .map((item) => item.querySelector('a')?.getAttribute('href')),
  ).toEqual([`/scans/${image.scanId}`, `/scans/github/${github.scanId}`, `/scans/${older.scanId}`]);
  expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  expect(router.state.location.search).toBe('');

  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  expect(await screen.findByRole('button', { name: 'Показать ещё' })).toBeVisible();
  expect(screen.queryByRole('link', { name: new RegExp(older.scanId) })).not.toBeInTheDocument();

  await chooseScanSelect(screen.getByRole('combobox', { name: 'Тип проверки' }), 'Коммит GitHub');
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Статус' }), 'Завершён');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по цели' }), {
    target: { value: ' owner & repo ' },
  });
  expect(requests).toEqual([FIRST_PAGE, `${FIRST_PAGE}&cursor=${continuation}`, FIRST_PAGE]);
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  expect(await screen.findByRole('heading', { name: 'По фильтрам ничего не найдено' })).toBeVisible();
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  expect(router.state.location.search).toBe('?source=github&state=completed&q=owner+%26+repo');
  expect(requests).toEqual([FIRST_PAGE, `${FIRST_PAGE}&cursor=${continuation}`, FIRST_PAGE, filtered]);
});

it('restores applied filters from the address after reset, Back, opening image tools, and a fresh mount', async () => {
  const search = `?source=github&state=completed&q=${encodeURIComponent(githubRepo)}`;
  const filtered = `${ENDPOINT}${search}`;
  mockBrowserApi((path) => {
    if (path === filtered) return reply({ scans: [github], nextCursor: null });
    if (path === FIRST_PAGE || path === IMAGE_LIST) return reply({ scans: [], nextCursor: null });
    throw new Error('Unexpected request');
  });
  const findCommit = () => screen.findByRole('link', { name: new RegExp(github.scanId) });
  const view = open(`/scans${search}`);
  await findCommit();
  const source = screen.getByRole('combobox', { name: 'Тип проверки' });
  const status = screen.getByRole('combobox', { name: 'Статус' });
  expect(source).toHaveTextContent('Коммит GitHub');
  expect(status).toHaveTextContent('Завершён');
  expect(screen.getByRole('searchbox', { name: 'Поиск по цели' })).toHaveValue(githubRepo);

  fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));
  expect(await screen.findByRole('heading', { name: 'Проверок пока нет' })).toBeVisible();
  expect(view.router.state.location.search).toBe('');
  expect(source).toHaveTextContent('Все типы');
  expect(status).toHaveTextContent('Все статусы');
  expect(screen.getByRole('searchbox', { name: 'Поиск по цели' })).toHaveValue('');

  await act(async () => view.router.navigate(-1));
  await findCommit();
  expect(view.router.state.location.search).toBe(search);
  expect(source).toHaveTextContent('Коммит GitHub');
  expect(status).toHaveTextContent('Завершён');
  expect(screen.getByRole('searchbox', { name: 'Поиск по цели' })).toHaveValue(githubRepo);
  await act(async () => view.router.navigate(1));
  expect(source).toHaveTextContent('Все типы');
  expect(status).toHaveTextContent('Все статусы');
  await act(async () => view.router.navigate(-1));
  await findCommit();
  const tools = screen.getByRole('tab', { name: 'Инструменты образов' });
  fireEvent.keyDown(tools, { key: 'Enter' });
  expect(await screen.findByRole('heading', { name: 'Инструменты образов' })).toBeVisible();
  expect(view.router.state.location.search).toBe('?view=image-tools');

  await act(async () => view.router.navigate(-1));
  await findCommit();
  const { pathname, search: currentSearch } = view.router.state.location;
  expect(currentSearch).toBe(search);
  view.unmount();
  client.clear();
  open(`${pathname}${currentSearch}`);
  expect(await findCommit()).toBeVisible();
  expect(screen.getByRole('searchbox', { name: 'Поиск по цели' })).toHaveValue(githubRepo);
});

it.each([encodeURIComponent('я'.repeat(129)), 'valid%09text', 'first&q=second'])(
  'ignores invalid URL filters and never forwards cursor or owner parameters: %s',
  async (query) => {
    const fetch = mockBrowserApi((path) => {
      expect(path).toBe(FIRST_PAGE);
      return reply({ scans: [], nextCursor: null });
    });
    const { router } = open(
      `/scans?source=image&source=github&state=cancelling&q=${query}&cursor=${continuation}&owner=other`,
    );
    expect(await screen.findByRole('heading', { name: 'Проверок пока нет' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Тип проверки' })).toHaveTextContent('Все типы');
    expect(screen.getByRole('combobox', { name: 'Статус' })).toHaveTextContent('Все статусы');
    const searchbox = screen.getByRole('searchbox', { name: 'Поиск по цели' });
    expect(searchbox).toHaveValue('');

    fireEvent.change(searchbox, { target: { value: 'я'.repeat(129) } });
    const apply = screen.getByRole('button', { name: 'Применить' });
    apply.focus();
    fireEvent.click(apply);
    expect(searchbox).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Введите более короткий поисковый запрос');
    expect(fetch.mock.calls.filter(([path]) => path.startsWith(ENDPOINT))).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(router.state.location.search).toBe('');
    expect(searchbox).toHaveValue('');
  },
);

it('keeps links with the same short SHA distinguishable and searches the complete target', async () => {
  const shortSha = 'a'.repeat(12);
  const repository = 'owner/commit';
  const firstSha = shortSha + 'b'.repeat(28);
  const secondSha = shortSha + 'c'.repeat(28);
  const first = { ...github, target: `https://github.com/${repository}/commit/${firstSha}` };
  const second = {
    ...github,
    scanId: '00000000-0000-4000-8000-000000000004',
    target: `https://github.com/${repository}/commit/${secondSha}`,
  };
  mockBrowserApi((path) => {
    if (path === FIRST_PAGE) return reply({ scans: [first, second], nextCursor: null });
    const search = new URLSearchParams({ source: 'all', q: second.target });
    if (path === `${ENDPOINT}?${search}`) return reply({ scans: [second], nextCursor: null });
    throw new Error('Unexpected request');
  });
  open();
  const firstLink = await screen.findByRole('link', { name: new RegExp(firstSha) });
  const secondLink = screen.getByRole('link', { name: new RegExp(secondSha) });
  expect(firstLink).toHaveTextContent(`${repository} · ${shortSha}`);
  expect(secondLink).toHaveTextContent(`${repository} · ${shortSha}`);
  expect(firstLink).toHaveAttribute('title', first.target);
  expect(secondLink).toHaveAttribute('title', second.target);
  expect(secondLink).toHaveAttribute('href', `/scans/github/${second.scanId}`);

  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по цели' }), {
    target: { value: second.target },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  expect(await screen.findByRole('link', { name: new RegExp(secondSha) })).toBeVisible();
  expect(firstLink).not.toBeInTheDocument();
});

it('separates loading, a closed-wire failure, and a confirmed empty history', async () => {
  const notify = vi.spyOn(toast, 'error');
  let finish!: (response: Response) => void;
  const fetch = mockBrowserApi(
    vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      )
      .mockImplementationOnce(() => reply({ scans: [], nextCursor: null })),
  );
  open();
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  expect(screen.getByRole('status', { name: 'Загрузка списка проверок' })).toHaveTextContent(
    'Загружаем список…',
  );
  expect(screen.queryByRole('heading', { name: 'Проверок пока нет' })).not.toBeInTheDocument();

  await act(async () =>
    finish(reply({ scans: [{ ...github, report: { secret: 'private' } }], nextCursor: null })),
  );
  await waitFor(() => expect(notify).toHaveBeenCalledWith('Не удалось загрузить проверки', expect.any(Object)));
  expect(screen.queryByRole('link', { name: new RegExp(github.scanId) })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Проверок пока нет' })).not.toBeInTheDocument();
  expect(fetch.mock.calls.filter(([path]) => path === FIRST_PAGE)).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  expect(await screen.findByRole('heading', { name: 'Проверок пока нет' })).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetch.mock.calls.filter(([path]) => path === FIRST_PAGE)).toHaveLength(2);
});

it('hides accepted history and confirms expiration before redirecting when a continuation returns 401', async () => {
  let sessionOwner = 'first-owner';
  mockBrowserApi((path) => {
    if (path === FIRST_PAGE) return reply({ scans: [github], nextCursor: continuation });
    if (path === `${FIRST_PAGE}&cursor=${continuation}`) {
      sessionOwner = '';
      return reply({}, 401);
    }
    throw new Error('Unexpected request');
  }, () => sessionOwner);
  const { router } = open();
  const row = await screen.findByRole('link', { name: new RegExp(github.scanId) });

  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(await screen.findByRole('heading', { name: 'Вход' })).toBeVisible();
  expect(router.state.location).toMatchObject({ pathname: '/login', state: { returnTo: '/scans' } });
  expect(row).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Проверок пока нет' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
});

it('retains both verified pages while refreshing and after a 503, until page one succeeds', async () => {
  const nextPath = `${FIRST_PAGE}&cursor=${continuation}`;
  let firstPageReads = 0;
  let failRefresh: ((response: Response) => void) | undefined;
  const fetch = mockBrowserApi((path) => {
    if (path === nextPath) return reply({ scans: [github], nextCursor: null });
    if (path !== FIRST_PAGE) throw new Error('Unexpected request');
    firstPageReads += 1;
    if (firstPageReads === 1) return reply({ scans: [image], nextCursor: continuation });
    if (firstPageReads === 2) {
      return new Promise<Response>((resolve) => { failRefresh = resolve; });
    }
    return reply({ scans: [], nextCursor: null });
  });
  open();
  const first = await screen.findByRole('link', { name: new RegExp(image.scanId) });
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  const second = await screen.findByRole('link', { name: new RegExp(github.scanId) });
  const refresh = screen.getByRole('button', { name: 'Обновить список' });
  refresh.focus();
  fireEvent.click(refresh);

  await waitFor(() => expect(failRefresh).toBeTypeOf('function'));
  expect(first).toBeVisible();
  expect(second).toBeVisible();
  await act(async () => failRefresh?.(reply({}, 503)));
  await waitFor(() => expect(refresh).not.toHaveAttribute('aria-disabled'));
  expect(first).toBeVisible();
  expect(second).toBeVisible();
  expect(refresh).toHaveFocus();
  expect(screen.getByText('Показаны данные последней успешной загрузки.')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Проверок пока нет' })).not.toBeInTheDocument();

  fireEvent.click(refresh);
  expect(await screen.findByRole('heading', { name: 'Проверок пока нет' })).toBeVisible();
  expect(first).not.toBeInTheDocument();
  expect(second).not.toBeInTheDocument();
  expect(refresh).toHaveFocus();
  expect(fetch.mock.calls.filter(([path]) => path.startsWith(ENDPOINT)).map(([path]) => path))
    .toEqual([FIRST_PAGE, nextPath, FIRST_PAGE, FIRST_PAGE]);
});

it('aborts pagination and removes accepted rows and query data when the verified owner changes', async () => {
  let owner = 'first-owner';
  let originalSignal: AbortSignal | undefined;
  let finish!: (response: Response) => void;
  mockBrowserApi(
    (path, init) => {
      if (owner !== 'first-owner' && path === FIRST_PAGE) return reply({ scans: [], nextCursor: null });
      if (path === FIRST_PAGE) return reply({ scans: [image], nextCursor: continuation });
      if (path === `${FIRST_PAGE}&cursor=${continuation}`) {
        originalSignal = init?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      }
      throw new Error('Unexpected request');
    },
    () => owner,
  );

  open();
  const first = await screen.findByRole('link', { name: new RegExp(image.scanId) });
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  await waitFor(() => expect(originalSignal).toBeDefined());

  owner = 'second-owner';
  await act(async () => client.invalidateQueries({ queryKey: BROWSER_SESSION_QUERY_KEY }));
  expect(await screen.findByRole('heading', { name: 'Проверок пока нет' })).toBeVisible();
  expect(originalSignal?.aborted).toBe(true);
  await act(async () => finish(reply({ scans: [github], nextCursor: null })));
  expect(screen.queryByRole('link', { name: new RegExp(github.scanId) })).not.toBeInTheDocument();
  expect(first).not.toBeInTheDocument();
  expect(client.getQueriesData({ queryKey: ['live-scans'] }).map(([key]) => key[2])).toEqual([
    'second-owner',
  ]);
});

it('keeps the existing image tools, comparison, and timeline routes and leaves local and demo histories standalone', async () => {
  const savedImage = {
    scanId: image.scanId,
    state: 'completed',
    targetLabel: image.target,
    digest: DIGEST,
    platform: 'linux/amd64',
  };
  const fetch = mockBrowserApi((path) => {
    if (path === FIRST_PAGE) return reply({ scans: [github], nextCursor: null });
    if (path === IMAGE_LIST) return reply({ scans: [savedImage], nextCursor: null });
    throw new Error('Unexpected request');
  });

  const enabled = open();
  const tools = await screen.findByRole('tab', { name: 'Инструменты образов' });
  expect(screen.getByRole('tab', { name: 'Сравнить коммиты GitHub' })).toBeVisible();
  fireEvent.keyDown(tools, { key: 'Enter' });
  expect(await screen.findByRole('heading', { name: 'Инструменты образов' })).toBeVisible();
  expect(await screen.findByRole('link', { name: new RegExp(savedImage.scanId) })).toBeVisible();
  expect(enabled.router.state.location.search).toBe('?view=image-tools');
  expect(screen.getByRole('tab', { name: 'История' })).toHaveAttribute('aria-selected', 'false');
  expect(screen.getByRole('tab', { name: 'Сравнить образы' })).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Хронология образов' })).toBeVisible();
  enabled.unmount();

  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'false');
  const local = open();
  expect(await screen.findByRole('link', { name: new RegExp(savedImage.scanId) })).toBeVisible();
  expect(screen.queryByRole('tab', { name: 'Инструменты образов' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Сравнить проверки' })).toHaveAttribute('href', '/scans/compare');
  expect(screen.getByRole('link', { name: 'Хронология проверок' })).toHaveAttribute('href', '/scans/timeline');
  local.unmount();

  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
  open('/demo/scans');
  expect(await screen.findByRole('note')).toHaveTextContent(/^Демо$/);
  expect(screen.queryByRole('searchbox', { name: 'Поиск по цели' })).not.toBeInTheDocument();
  expect(fetch.mock.calls.filter(([path]) => path.startsWith(ENDPOINT))).toHaveLength(1);
});

it('does not poll running records or automatically continue an idle history', async () => {
  await Promise.all([
    import('@/pages/scans/ScanHistoryWorkspace/ScanHistoryWorkspace'),
    import('@/pages/scans/ScanListPage'),
  ]);
  vi.useFakeTimers();
  const fetch = mockBrowserApi((path) => {
    if (path === FIRST_PAGE) return reply({ scans: [image], nextCursor: continuation });
    throw new Error('Unexpected request');
  });
  open();
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByRole('link', { name: new RegExp(image.scanId) })).toBeVisible();
  await act(async () => vi.advanceTimersByTimeAsync(120_000));
  expect(fetch.mock.calls.filter(([path]) => path !== '/api/v1/auth/me').map(([path]) => path)).toEqual([
    FIRST_PAGE,
  ]);
});
