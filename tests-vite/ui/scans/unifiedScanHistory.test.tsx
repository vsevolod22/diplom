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

    if (path === FIRST_PAGE) {
      return reply({ scans: [image, github], nextCursor: continuation });
    }

    if (path === `${FIRST_PAGE}&cursor=${continuation}`) {
      return reply({ scans: [older], nextCursor: null });
    }

    if (path === filtered) {
      return reply({ scans: [], nextCursor: null });
    }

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
  expect(githubLink).toHaveTextContent(`${githubRepo} · SHA ${githubSha.slice(0, 12)}`);
  expect(githubLink.querySelector('h2')).not.toHaveTextContent(githubSha);
  expect(githubLink).toHaveAccessibleName(expect.stringContaining(`${githubSha}, ID ${github.scanId}`));
  expect(imageLink).toHaveAccessibleName(expect.stringContaining(`${DIGEST}, ID ${image.scanId}`));
  expect(imageLink).not.toHaveAccessibleName(/sha256:.*sha256:/);
  expect(githubLink).toHaveTextContent('Коммит GitHub');
  expect(githubLink).toHaveTextContent('Дата неизвестна');
  expect(within(history).getByRole('link', { name: 'Новая проверка' })).toHaveAttribute('href', '/scans/new');
  expect(requests).toEqual([FIRST_PAGE]);
  const counts = () => history.querySelector('.scan-history__counts');
  expect(counts()).toHaveTextContent(/^Загружено 2 · Образы: 1 · Коммиты GitHub: 1$/);
  expect(history.querySelector('.workbench-v2__snapshot')).toBeNull();
  expect(within(history).queryByText(/Чтобы повторить проверку/)).not.toBeInTheDocument();
  expect(screen.getByRole('status', { name: 'Список проверок загружен' })).toHaveTextContent(
    'Показано проверок: 2. Доступна следующая страница.',
  );

  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  await screen.findByRole('link', { name: new RegExp(older.scanId) });
  expect(
    within(history)
      .getAllByRole('listitem')
      .map((item) => item.querySelector('a')?.getAttribute('href')),
  ).toEqual([`/scans/${image.scanId}`, `/scans/github/${github.scanId}`, `/scans/${older.scanId}`]);
  expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  expect(counts()).toHaveTextContent(/^Всего 3 · Образы: 2 · Коммиты GitHub: 1$/);
  expect(screen.getByRole('status', { name: 'Список проверок загружен' })).toHaveTextContent(
    'Показано проверок: 3. Следующих страниц нет.',
  );
  expect(router.state.location.search).toBe('');

  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  expect(await screen.findByRole('button', { name: 'Показать ещё' })).toBeVisible();
  expect(screen.queryByRole('link', { name: new RegExp(older.scanId) })).not.toBeInTheDocument();
  expect(counts()).toHaveTextContent(/^Загружено 2 · Образы: 1 · Коммиты GitHub: 1$/);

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

it('counts only rows matching the active source filter and never calls a partial page a total', async () => {
  mockBrowserApi((path) => {
    if (path === `${ENDPOINT}?source=image`) {
      return reply({ scans: [image], nextCursor: null });
    }

    if (path === `${ENDPOINT}?source=github`) {
      return reply({ scans: [github], nextCursor: continuation });
    }

    throw new Error('Unexpected request');
  });
  const { router } = open('/scans?source=image');
  await screen.findByRole('link', { name: new RegExp(image.scanId) });
  const counts = () => document.querySelector('.scan-history__counts');
  expect(counts()).toHaveTextContent(/^Всего 1$/);
  expect(screen.getByRole('status', { name: 'Список проверок загружен' })).toHaveTextContent(
    'Показано проверок: 1. Следующих страниц нет.',
  );

  await chooseScanSelect(screen.getByRole('combobox', { name: 'Тип проверки' }), 'Коммит GitHub');
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  await screen.findByRole('link', { name: new RegExp(github.scanId) });
  expect(router.state.location.search).toBe('?source=github');
  expect(counts()).toHaveTextContent(/^Загружено 1$/);
  expect(screen.getByRole('status', { name: 'Список проверок загружен' })).toHaveTextContent(
    'Показано проверок: 1. Доступна следующая страница.',
  );
});

it('shows the API image tag together with the pinned digest without lending it to same-digest rows', async () => {
  const pinned = `registry-1.docker.io/library/nginx@${DIGEST}`;
  const tagged: ScanHistoryRow = {
    ...image,
    scanId: '00000000-0000-4000-8000-000000000011',
    target: pinned,
    imageTag: 'alpine',
    state: 'completed',
  };
  const digestOnly: ScanHistoryRow = {
    scanId: '00000000-0000-4000-8000-000000000012',
    source: 'image',
    target: pinned,
    state: 'completed',
    createdAt: tagged.createdAt,
  };
  mockBrowserApi((path) => {
    if (path === FIRST_PAGE) {
      return reply({ scans: [tagged, digestOnly], nextCursor: null });
    }

    throw new Error('Unexpected request');
  });
  open();
  const taggedLink = await screen.findByRole('link', { name: new RegExp(tagged.scanId) });
  const digestLink = screen.getByRole('link', { name: new RegExp(digestOnly.scanId) });
  const taggedFull = `registry-1.docker.io/library/nginx:alpine@${DIGEST}`;
  expect(taggedLink.querySelector('h2')).toHaveTextContent('registry-1.docker.io/library/nginx:alpine');
  expect(taggedLink).toHaveTextContent(`${DIGEST.slice(0, 19)}…`);
  expect(taggedLink).toHaveAttribute('title', taggedFull);
  expect(taggedLink).toHaveAccessibleName(expect.stringContaining(`${DIGEST}, ID ${tagged.scanId}`));
  expect(taggedLink.querySelector('code')).toHaveAttribute('title', DIGEST);
  const taggedFavorite = within(taggedLink.closest('li')!).getByRole('button', {
    name: /Добавить в избранное/,
  });
  expect(taggedFavorite).toHaveAccessibleName(expect.stringContaining(taggedFull));
  fireEvent.click(taggedFavorite);
  const favorites = within(screen.getByRole('region', { name: /Избранное/ }));
  expect(favorites.getByRole('link')).toHaveTextContent('registry-1.docker.io/library/nginx:alpine');
  expect(favorites.getByRole('button')).toHaveAccessibleName(
    `Удалить из избранного: Docker, ${taggedFull}, ID ${tagged.scanId}`,
  );
  expect(digestLink.querySelector('h2')).toHaveTextContent('registry-1.docker.io/library/nginx');
  expect(digestLink).not.toHaveTextContent('alpine');
  expect(digestLink).toHaveTextContent(`${DIGEST.slice(0, 19)}…`);
  expect(digestLink).toHaveAttribute('title', pinned);
  expect(digestLink).toHaveAccessibleName(expect.stringContaining(`${DIGEST}, ID ${digestOnly.scanId}`));
  const digestFavorite = within(digestLink.closest('li')!).getByRole('button', {
    name: /Добавить в избранное/,
  });
  expect(digestFavorite).toHaveAccessibleName(expect.stringContaining(pinned));
  expect(digestFavorite).not.toHaveAccessibleName(/alpine/);
});

it('restores applied filters from the address after reset, Back, opening image tools, and a fresh mount', async () => {
  const search = `?source=github&state=completed&q=${encodeURIComponent(githubRepo)}`;
  const filtered = `${ENDPOINT}${search}`;
  mockBrowserApi((path) => {
    if (path === filtered) {
      return reply({ scans: [github], nextCursor: null });
    }

    if (path === FIRST_PAGE || path === IMAGE_LIST) {
      return reply({ scans: [], nextCursor: null });
    }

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
    expect(screen.getByRole('alert')).toHaveTextContent('Уберите 1 символ с конца.');
    expect(searchbox.nextElementSibling).toBe(screen.getByRole('alert'));
    expect(searchbox).toHaveAccessibleDescription('Уберите 1 символ с конца.');
    expect(fetch.mock.calls.filter(([path]) => path.startsWith(ENDPOINT))).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(router.state.location.search).toBe('');
    expect(searchbox).toHaveValue('');
  },
);

it('counts whole characters at the end of a mixed search and updates the hint as it is shortened', async () => {
  mockBrowserApi(() => reply({ scans: [], nextCursor: null }));
  open();
  const search = await screen.findByRole('searchbox');
  const full = 'я'.repeat(128);
  fireEvent.change(search, { target: { value: `${full}а👩‍💻` } });
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  expect(search).toHaveAccessibleDescription('Уберите 2 символа с конца.');
  fireEvent.change(search, { target: { value: `${full}а` } });
  expect(search).toHaveAccessibleDescription('Уберите 1 символ с конца.');
  fireEvent.change(search, { target: { value: full } });
  expect(search).not.toHaveAttribute('aria-invalid');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps an invalid query flagged through a type change until the invalid character is removed', async () => {
  mockBrowserApi(() => reply({ scans: [], nextCursor: null }));
  open();
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: 'owner/\texample' } });
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Тип проверки' }), 'Коммит GitHub');
  expect(search).toHaveAttribute('aria-invalid', 'true');
  expect(search).toHaveAccessibleDescription(/табуляцию/);
  fireEvent.change(search, { target: { value: githubRepo } });
  expect(search).not.toHaveAttribute('aria-invalid');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps unapplied filters on same-address navigation and removes just the selected chip', async () => {
  mockBrowserApi(() => reply({ scans: [], nextCursor: null }));
  const { router } = open('/scans?source=image&q=nginx');
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: 'busybox' } });
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Статус' }), 'Ошибка');
  await act(() => router.navigate('/scans?source=image&q=nginx', { replace: true }));
  expect(search).toHaveValue('busybox');
  fireEvent.click(screen.getByRole('button', { name: 'Снять фильтр: Тип: Образ' }));
  expect(router.state.location.search).toBe('?q=nginx');
  expect(search).toHaveValue('busybox');
  expect(screen.getByRole('combobox', { name: 'Статус' })).toHaveTextContent('Ошибка');
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  expect(router.state.location.search).toBe('?state=failed&q=busybox');
  await act(() => router.navigate(-1));
  expect(search).toHaveValue('nginx');
});

it('distinguishes a search chip from the identically named status', async () => {
  mockBrowserApi(() => reply({ scans: [], nextCursor: null }));
  const { router } = open('/scans?state=failed&q=Ошибка');
  expect(await screen.findByRole('button', { name: 'Снять фильтр: Статус: Ошибка' })).toHaveTextContent(
    'Статус: Ошибка',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Снять фильтр: Поиск: Ошибка' }));
  expect(router.state.location.search).toBe('?state=failed');
});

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
    if (path === FIRST_PAGE) {
      return reply({ scans: [first, second], nextCursor: null });
    }

    const search = new URLSearchParams({ source: 'all', q: second.target });

    if (path === `${ENDPOINT}?${search}`) {
      return reply({ scans: [second], nextCursor: null });
    }

    throw new Error('Unexpected request');
  });
  open();
  const firstLink = await screen.findByRole('link', { name: new RegExp(firstSha) });
  const secondLink = screen.getByRole('link', { name: new RegExp(secondSha) });
  expect(firstLink).toHaveTextContent(`${repository} · SHA ${shortSha}`);
  expect(secondLink).toHaveTextContent(`${repository} · SHA ${shortSha}`);
  expect(firstLink).toHaveAttribute('title', first.target);
  expect(secondLink).toHaveAttribute('title', second.target);
  expect(secondLink).toHaveAttribute('href', `/scans/github/${second.scanId}`);

  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по цели' }), {
    target: { value: second.target },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  expect(await screen.findByRole('link', { name: new RegExp(secondSha) })).toBeVisible();
  expect(firstLink).not.toBeInTheDocument();
  expect(document.querySelector('.scan-history__counts')).toHaveTextContent(
    /^Всего 1 · Образы: 0 · Коммиты GitHub: 1$/,
  );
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
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith(
      'Не удалось загрузить историю',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Повторить' }) }),
    ),
  );
  expect(screen.queryByRole('link', { name: new RegExp(github.scanId) })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Проверок пока нет' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeEnabled();
  expect(fetch.mock.calls.filter(([path]) => path === FIRST_PAGE)).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  expect(await screen.findByRole('heading', { name: 'Проверок пока нет' })).toBeVisible();
  expect(screen.getByRole('status', { name: 'Список проверок загружен' })).toHaveTextContent(
    'Показано проверок: 0. Следующих страниц нет.',
  );
  expect(screen.queryByRole('status', { name: 'Загрузка списка проверок' })).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetch.mock.calls.filter(([path]) => path === FIRST_PAGE)).toHaveLength(2);
});

it('resumes active history polling after a transient 503', async () => {
  const notify = vi.spyOn(toast, 'error');
  await Promise.all([
    import('@/pages/scans/ScanHistoryWorkspace/ScanHistoryWorkspace'),
    import('@/pages/scans/ScanListPage'),
  ]);
  vi.useFakeTimers();
  let reads = 0;
  mockBrowserApi((path) => {
    if (path !== FIRST_PAGE) {
      throw new Error('Unexpected request');
    }

    reads++;

    if (reads === 2) {
      return reply({}, 503);
    }

    return reply({ scans: [{ ...image, state: reads === 1 ? 'running' : 'completed' }], nextCursor: null });
  });
  open();
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByRole('link', { name: new RegExp(image.scanId) })).toHaveTextContent('Выполняется');
  await act(async () => vi.advanceTimersByTimeAsync(10_100));
  expect(notify).toHaveBeenCalledWith('Не удалось обновить историю', expect.any(Object));
  await act(async () => vi.advanceTimersByTimeAsync(10_100));
  expect(screen.getByRole('link', { name: new RegExp(image.scanId) })).toHaveTextContent('Завершён');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(reads).toBe(3);
});

it('hides accepted history and confirms expiration before redirecting when a continuation returns 401', async () => {
  let sessionOwner = 'first-owner';
  mockBrowserApi(
    (path) => {
      if (path === FIRST_PAGE) {
        return reply({ scans: [github], nextCursor: continuation });
      }

      if (path === `${FIRST_PAGE}&cursor=${continuation}`) {
        sessionOwner = '';

        return reply({}, 401);
      }

      throw new Error('Unexpected request');
    },
    () => sessionOwner,
  );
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
    if (path === nextPath) {
      return reply({ scans: [github], nextCursor: null });
    }

    if (path !== FIRST_PAGE) {
      throw new Error('Unexpected request');
    }

    firstPageReads += 1;

    if (firstPageReads === 1) {
      return reply({ scans: [image], nextCursor: continuation });
    }

    if (firstPageReads === 2) {
      return new Promise<Response>((resolve) => {
        failRefresh = resolve;
      });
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
  expect(fetch.mock.calls.filter(([path]) => path.startsWith(ENDPOINT)).map(([path]) => path)).toEqual([
    FIRST_PAGE,
    nextPath,
    FIRST_PAGE,
    FIRST_PAGE,
  ]);
});

it('keeps confirmed rows per filter across a failed manual refresh and Back', async () => {
  let outage = false;
  mockBrowserApi((path) => {
    if (path === FIRST_PAGE) {
      return reply({ scans: [github], nextCursor: null });
    }

    if (path === `${ENDPOINT}?source=image`) {
      return outage ? reply({}, 503) : reply({ scans: [image], nextCursor: null });
    }

    throw new Error('Unexpected request');
  });
  const { router } = open('/scans?source=image');
  await screen.findByRole('link', { name: new RegExp(image.scanId) });
  outage = true;
  const refresh = screen.getByRole('button', { name: 'Обновить список' });
  fireEvent.click(refresh);
  await screen.findByText('Показаны данные последней успешной загрузки.');
  await waitFor(() => expect(refresh).not.toHaveAttribute('aria-disabled'));
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));
  await screen.findByRole('link', { name: new RegExp(github.scanId) });
  expect(screen.queryByRole('link', { name: new RegExp(image.scanId) })).toBeNull();
  await act(() => router.navigate(-1));
  await waitFor(() => expect(refresh).not.toHaveAttribute('aria-disabled'));
  expect(screen.getByRole('link', { name: new RegExp(image.scanId) })).toBeVisible();
  expect(screen.getByText('Показаны данные последней успешной загрузки.')).toBeVisible();
  outage = false;
  fireEvent.click(refresh);
  await waitFor(() => expect(screen.queryByText('Показаны данные последней успешной загрузки.')).toBeNull());
});

it('drops the manual refresh snapshot when access is denied, even if a later read fails', async () => {
  let status = 200;
  mockBrowserApi((path) =>
    path === FIRST_PAGE
      ? reply({ scans: [image], nextCursor: null }, status)
      : reply({ scans: [github], nextCursor: null }),
  );
  const { router } = open();
  const row = await screen.findByRole('link', { name: new RegExp(image.scanId) });
  status = 403;
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  await waitFor(() => expect(row).not.toBeInTheDocument());
  expect(screen.queryByText('Показаны данные последней успешной загрузки.')).toBeNull();
  await act(() => router.navigate('/scans?source=github'));
  await screen.findByRole('link', { name: new RegExp(github.scanId) });
  status = 503;
  await act(() => router.navigate(-1));
  await screen.findByRole('button', { name: 'Повторить' });
  expect(screen.queryByRole('link', { name: new RegExp(image.scanId) })).toBeNull();
});

it('does not present a rejected continuation as the end of the list', async () => {
  mockBrowserApi((path) =>
    path === FIRST_PAGE
      ? reply({ scans: [image], nextCursor: continuation })
      : reply({ errorCode: 'INVALID_PAGINATION' }, 400),
  );
  open();
  const more = await screen.findByRole('button', { name: 'Показать ещё' });
  fireEvent.click(more);
  await waitFor(() => expect(more).not.toBeInTheDocument());
  expect(document.querySelector('.scan-history__counts')).toHaveTextContent(/^Загружено 1/);
  expect(screen.getByRole('status', { name: 'Список проверок загружен' })).not.toHaveTextContent(
    'Следующих страниц нет',
  );
});

it('aborts pagination and removes accepted rows and query data when the verified owner changes', async () => {
  let owner = 'first-owner';
  let originalSignal: AbortSignal | undefined;
  let finish!: (response: Response) => void;
  mockBrowserApi(
    (path, init) => {
      if (owner !== 'first-owner' && path === FIRST_PAGE) {
        return reply({ scans: [], nextCursor: null });
      }

      if (path === FIRST_PAGE) {
        return reply({ scans: [image], nextCursor: continuation });
      }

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
    if (path === FIRST_PAGE) {
      return reply({ scans: [github], nextCursor: null });
    }

    if (path === IMAGE_LIST) {
      return reply({ scans: [savedImage], nextCursor: null });
    }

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
  expect(screen.getByRole('link', { name: 'Хронология проверок' })).toHaveAttribute(
    'href',
    '/scans/timeline',
  );
  local.unmount();

  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
  open('/demo/scans');
  expect(await screen.findByRole('note')).toHaveTextContent(/^Демо$/);
  expect(screen.queryByRole('searchbox', { name: 'Поиск по цели' })).not.toBeInTheDocument();
  expect(fetch.mock.calls.filter(([path]) => path.startsWith(ENDPOINT))).toHaveLength(1);
});

it('does not poll terminal-only records or automatically continue an idle history', async () => {
  await Promise.all([
    import('@/pages/scans/ScanHistoryWorkspace/ScanHistoryWorkspace'),
    import('@/pages/scans/ScanListPage'),
  ]);
  vi.useFakeTimers();
  const fetch = mockBrowserApi((path) => {
    if (path === FIRST_PAGE) {
      return reply({ scans: [{ ...image, state: 'completed' }], nextCursor: continuation });
    }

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

it('refreshes both loaded pages on return using their fresh cursors, without rereading while hidden', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  const freshCursor = 'Y3Vyc29yLTI';
  const initialSecond = `${FIRST_PAGE}&cursor=${continuation}`;
  const freshSecond = `${FIRST_PAGE}&cursor=${freshCursor}`;
  const older = { ...github, scanId: '00000000-0000-4000-8000-000000000003', state: 'queued' };
  let current = false;
  const paths: string[] = [];
  mockBrowserApi((path, init) => {
    expect(init?.method).toBe('GET');
    paths.push(path);

    if (path === FIRST_PAGE) {
      return current
        ? reply({
            scans: [older, github].map((row) => ({ ...row, state: 'completed' })),
            nextCursor: freshCursor,
          })
        : reply({ scans: [image, github], nextCursor: continuation });
    }

    if (path === initialSecond) {
      return reply({ scans: [older], nextCursor: null });
    }

    if (path === freshSecond) {
      return reply({ scans: [{ ...image, state: 'partial' }], nextCursor: null });
    }

    throw new Error('Unexpected request');
  });

  open();
  const imageLink = await screen.findByRole('link', { name: new RegExp(image.scanId) });
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  const olderLink = await screen.findByRole('link', { name: new RegExp(older.scanId) });
  expect(olderLink).toHaveTextContent('В очереди');
  imageLink.focus();

  vi.useFakeTimers();
  const firstUpdate = screen.getByText(/^История обновлена/).querySelector('time')?.dateTime;
  visibility.mockReturnValue('hidden');
  act(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  current = true;
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(paths).toEqual([FIRST_PAGE, initialSecond]);
  expect(imageLink).toHaveTextContent('Выполняется');

  visibility.mockReturnValue('visible');
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(5);
  });
  expect(paths).toEqual([FIRST_PAGE, initialSecond, FIRST_PAGE, freshSecond]);
  expect(imageLink).toHaveTextContent('Частичный результат');
  expect(imageLink).toHaveFocus();
  expect(olderLink).toHaveTextContent('Завершён');
  expect(screen.getAllByRole('link', { name: new RegExp(image.scanId) })).toHaveLength(1);
  expect(screen.getByText(/^История обновлена/).querySelector('time')?.dateTime).not.toBe(firstUpdate);
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(paths).toHaveLength(4);
});

it.each(['row', 'cursor'] as const)(
  'rejects a repeated %s in an automatic history refresh',
  async (duplicate) => {
    const notify = vi.spyOn(toast, 'error');
    const second = `${FIRST_PAGE}&cursor=${continuation}`;
    const thirdCursor = 'Y3Vyc29yLTM';
    const third = `${FIRST_PAGE}&cursor=${thirdCursor}`;
    const older = { ...github, scanId: '00000000-0000-4000-8000-000000000003' };
    let refreshing = false;
    mockBrowserApi((path) => {
      if (path === FIRST_PAGE) {
        return reply({ scans: [image], nextCursor: continuation });
      }

      if (path === second) {
        return reply({
          scans: [refreshing && duplicate === 'row' ? image : github],
          nextCursor: thirdCursor,
        });
      }

      if (path === third) {
        return reply({ scans: [older], nextCursor: refreshing ? continuation : null });
      }

      throw new Error('Unexpected request');
    });
    open();
    const imageLink = await screen.findByRole('link', { name: new RegExp(image.scanId) });
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    const githubLink = await screen.findByRole('link', { name: new RegExp(github.scanId) });
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    const olderLink = await screen.findByRole('link', { name: new RegExp(older.scanId) });

    refreshing = true;
    await act(async () => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await waitFor(() => expect(notify).toHaveBeenCalled());
    expect(imageLink).toBeVisible();
    expect(githubLink).toBeVisible();
    expect(olderLink).toBeVisible();
    expect(screen.getAllByRole('link', { name: new RegExp(image.scanId) })).toHaveLength(1);
  },
);
