import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { ScanRoutes } from '@/app/routes/ScanRoutes';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { GitHubScansPage } from '@/pages/scans/GitHubScansPage';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import { BROWSER_SESSION_QUERY_KEY } from '@/shared/api/auth/readBrowserSession';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import type { GitHubScanIntent } from '@/shared/api/scans/githubScanTransport';

const endpoint = '/api/v1/browser/github-scans';
const route = '/scans/github';
const repositoryLabel = 'Репозиторий или коммит GitHub';
const scanId = '00000000-0000-4000-8000-000000000001';
const createdAt = '2026-12-10T10:00:00.000Z';
const stageUpdatedAt = '2026-12-10T10:00:29.000Z';
const commitUrl = `https://github.com/owner/commit/commit/${'a'.repeat(40)}`;
const fixtureOwner = { id: 'github-fixture-owner', email: 'owner@example.invalid' };
let client: QueryClient;

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function open(path: string) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ScanRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockBrowserApi(
  handle: (path: string, init?: RequestInit) => Response | Promise<Response>,
  readSession = () => json(fixtureOwner),
) {
  const unexpected: string[] = [];
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/auth/me' && (init?.method ?? 'GET') === 'GET') return readSession();
    try {
      return await handle(path, init);
    } catch (error) {
      unexpected.push(`${init?.method ?? 'GET'} ${path}`);
      throw error;
    }
  });
  vi.stubGlobal('fetch', fetch);
  return { fetch, unexpected };
}

function mockHeldCreates(afterLogout: 401 | 503 = 401) {
  let session: typeof fixtureOwner | 401 | 503 = fixtureOwner;
  const completedScan = { scanId, commitUrl, state: 'cancelled', createdAt };
  const posts: Array<{
    owner: string;
    intent: GitHubScanIntent;
    signal?: AbortSignal | null;
    releaseReceipt: () => void;
  }> = [];
  const api = mockBrowserApi(
    (path, init) => {
      if (path === endpoint && init?.method === 'POST' && typeof session !== 'number') {
        // The fixture records acceptance immediately, but the client's response can arrive late.
        const owner = session.id;
        const intent = JSON.parse(String(init.body)) as GitHubScanIntent;
        return new Promise<Response>((resolve) => {
          posts.push({
            owner,
            intent,
            signal: init.signal,
            releaseReceipt: () => resolve(json({ scanId }, 202)),
          });
        });
      }
      if (path === endpoint && init?.method === 'GET') {
        const accepted = typeof session !== 'number' && posts[0]?.owner === session.id;
        return json({ scans: accepted ? [completedScan] : [], nextCursor: null });
      }
      if (path === `${endpoint}/${scanId}` && init?.method === 'GET') return json(completedScan);
      if (afterLogout === 503 && init?.method === 'GET' && typeof session !== 'number') {
        if (path === '/api/v1/auth/chat-consent') return json({ subject: session.id, policyVersion: null, revision: null });
        if (path === '/api/v1/auth/ai-usage') return json({}, 503);
      }
      if (path === '/api/v1/auth/logout' && init?.method === 'POST') {
        session = afterLogout;
        return new Response(null, { status: 204 });
      }
      throw new Error('Unexpected request');
    },
    () => (typeof session === 'number' ? json({}, session) : json(session)),
  );
  onTestFinished(async () => {
    await act(async () => {
      for (const post of posts) post.releaseReceipt();
    });
  });
  return {
    ...api,
    posts,
    setSession: (value: typeof session) => {
      session = value;
    },
    detailReads: () => api.fetch.mock.calls.filter(([path]) => path === `${endpoint}/${scanId}`),
  };
}

async function gitHubLaunchFields() {
  const form = await screen.findByRole('form', { name: 'Проверка коммита GitHub' });
  return {
    form,
    input: within(form).getByRole('textbox', { name: repositoryLabel }),
    permission: within(form).getByRole('checkbox', { name: /У меня есть разрешение/ }),
    launch: within(form).getByRole('button', { name: 'Запустить проверку' }),
  };
}

async function launchGitHubCommit(target = commitUrl) {
  const fields = await gitHubLaunchFields();
  fireEvent.change(fields.input, { target: { value: target } });
  fireEvent.click(fields.permission);
  fireEvent.click(fields.launch);
  return fields;
}

async function recheckSession() {
  await act(async () => client.refetchQueries({ queryKey: BROWSER_SESSION_QUERY_KEY, exact: true }));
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
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('gates both GitHub routes off on the local build and preserves the exact enabled login destination', async () => {
  expect(safeAuthReturnTo(route)).toBe(route);
  expect(safeAuthReturnTo(`${route}/compare`)).toBe(`${route}/compare`);
  expect(safeAuthReturnTo(`${route}/${scanId}`)).toBe(`${route}/${scanId}`);
  expect(safeAuthReturnTo(`${route}/${scanId}?other=1`)).toBe('/account');
  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'false');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  for (const path of [route, `${route}/${scanId}`, `${route}/compare`]) {
    const view = open(path);
    expect(await screen.findByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
    expect(safeAuthReturnTo(path)).toBe('/account');
    view.unmount();
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('offers the GitHub link only from the public build’s ordinary scan form', async () => {
  const { unexpected } = mockBrowserApi((path) => {
    if (path.startsWith('/api/v1/browser/runtime/')) return json({}, 404);
    throw new Error('Unexpected request');
  });
  for (const [path, enabled, visible] of [
    ['/scans/new', 'true', true],
    ['/scans/new', 'false', false],
    ['/demo/scans/new', 'true', false],
  ] as const) {
    vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', enabled);
    const view = open(path);
    await screen.findByRole('form', { name: 'Параметры скана' });
    const link = screen.queryByRole('link', { name: 'Проверить коммит GitHub' });
    if (visible) expect(link).toHaveAttribute('href', route);
    else expect(link).not.toBeInTheDocument();
    view.unmount();
  }
  expect(unexpected).toEqual([]);
});

const repo = { full_name: 'team/widget', private: false, default_branch: 'release/stable' };
const headSha = '1234567890abcdef1234567890abcdef12345678';
const headUrl = `https://github.com/team/widget/commit/${headSha}`;

function mockRepositoryApi() {
  const posts: GitHubScanIntent[] = [];
  const { unexpected } = mockBrowserApi((path, init) => {
    if (path === endpoint && init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as GitHubScanIntent);
      return json({ scanId }, 202);
    }
    if ((init?.method ?? 'GET') !== 'GET') throw new Error('Unexpected request');
    if (path === endpoint) return json({ scans: [], nextCursor: null });
    if (path === `${endpoint}/${scanId}`) {
      return json({ scanId, commitUrl: headUrl, state: 'cancelled', createdAt });
    }
    if (path.startsWith('https://api.github.com/search/repositories?')) {
      const { searchParams } = new URL(path);
      expect(searchParams.get('q')).toBe('widget is:public');
      expect(searchParams.get('page')).toBe('1');
      const item = { ...repo, stargazers_count: 12, language: 'TypeScript' };
      return json({ total_count: 2, items: [{ ...item, full_name: 'other/widget' }, item] });
    }
    if (path === 'https://api.github.com/repos/team/widget') return json(repo);
    if (path === 'https://api.github.com/repos/team/widget/git/ref/heads/release/stable') {
      return json({ ref: 'refs/heads/release/stable', object: { type: 'commit', sha: headSha } });
    }
    if (path === 'https://api.github.com/repos/team/missing') return json({}, 404);
    throw new Error('Unexpected request');
  });
  return { posts, unexpected };
}

it('resolves a repository URL to its default branch and posts the full SHA only after consent and launch', async () => {
  const { posts, unexpected } = mockRepositoryApi();
  open(route);
  const { input, permission, launch } = await gitHubLaunchFields();
  fireEvent.change(input, { target: { value: 'https://github.com/Team/Widget.git' } });
  expect(permission).toBeDisabled();
  expect(await screen.findByText('release/stable')).toBeVisible();
  expect(screen.getByText(headSha.slice(0, 7))).toBeVisible();
  expect(permission).not.toBeChecked();
  expect(launch).toBeDisabled();
  fireEvent.click(launch);
  expect(posts).toHaveLength(0);
  fireEvent.click(permission);
  expect(launch).toBeEnabled();
  expect(posts).toHaveLength(0);
  fireEvent.click(launch);
  expect(await screen.findByText('Отменён', { exact: true })).toBeVisible();
  expect(posts).toEqual([{ commitUrl: headUrl, authorized: true, idempotencyKey: expect.any(String) }]);
  expect(unexpected).toEqual([]);
});

it('resolves only the selected repository when searching by name', async () => {
  const { posts, unexpected } = mockRepositoryApi();
  open(route);
  const { input, permission, launch } = await gitHubLaunchFields();
  fireEvent.change(input, { target: { value: 'widget' } });
  fireEvent.click(screen.getByRole('button', { name: 'Найти' }));
  const selected = await screen.findByRole('button', { name: /team\/widget/ });
  expect(screen.getByRole('button', { name: /other\/widget/ })).toBeVisible();
  expect(permission).toBeDisabled();
  fireEvent.click(selected);
  expect(input).toHaveValue('team/widget');
  expect(input).toHaveFocus();
  expect(selected).not.toBeInTheDocument();
  expect(await screen.findByText(headSha.slice(0, 7))).toBeVisible();
  expect(permission).toBeEnabled();
  expect(permission).not.toBeChecked();
  expect(launch).toBeDisabled();
  expect(posts).toHaveLength(0);
  expect(unexpected).toEqual([]);
});

it('clears the previous SHA and consent immediately and blocks launch when the next repository is unavailable', async () => {
  const { posts, unexpected } = mockRepositoryApi();
  open(route);
  const { input, permission, launch } = await gitHubLaunchFields();
  fireEvent.change(input, { target: { value: 'team/widget' } });
  const preview = await screen.findByText(headSha.slice(0, 7));
  fireEvent.click(permission);
  expect(launch).toBeEnabled();
  fireEvent.change(input, { target: { value: 'team/missing' } });
  expect(preview).not.toBeInTheDocument();
  expect(permission).not.toBeChecked();
  expect(permission).toBeDisabled();
  expect(launch).toBeDisabled();
  expect(await screen.findByText(/^Репозиторий или ветка недоступны/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Повторить запрос' })).toBeEnabled();
  expect(launch).toBeDisabled();
  expect(posts).toHaveLength(0);
  expect(unexpected).toEqual([]);
});

it('prefills each public repository example, clears permission, and sends no POST', async () => {
  const { fetch, unexpected } = mockBrowserApi((path, init) => {
    if (path === endpoint && init?.method === 'GET') return json({ scans: [], nextCursor: null });
    throw new Error('Unexpected request');
  });
  open(route);
  const examples = await screen.findByText('Примеры коммитов', { selector: 'summary' });
  fireEvent.click(examples);
  const input = screen.getByRole('textbox', { name: repositoryLabel });
  const permission = screen.getByRole('checkbox', { name: /У меня есть разрешение/ });
  const submit = screen.getByRole('button', { name: 'Запустить проверку' });
  expect(input).toHaveValue('');
  expect(permission).toBeDisabled();
  expect(permission).not.toBeChecked();
  fireEvent.change(input, { target: { value: commitUrl } });
  for (const [label, url] of [
    [
      'GitHub Hello World',
      'https://github.com/octocat/hello-world/commit/7fd1a60b01f91b314f59955a4e4d4e80d8edf11d',
    ],
    ['Bootstrap 5.3.8', 'https://github.com/twbs/bootstrap/commit/25aa8cc0b32f0d1a54be575347e6d84b70b1acd7'],
    ['Vite 7.3.1', 'https://github.com/vitejs/vite/commit/95e8923f35d0252c9f6eb2d5e358c084542706f1'],
  ]) {
    fireEvent.click(permission);
    expect(permission).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(input).toHaveValue(url);
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(permission).not.toBeChecked();
    expect(submit).toBeDisabled();
  }
  expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
  expect(unexpected).toEqual([]);
});

it('previews a short SHA and copies the full SHA only on request without moving focus', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText');
  const errors = vi.spyOn(toast, 'error');
  const { fetch, unexpected } = mockBrowserApi((path, init) => {
    if (path === endpoint && init?.method === 'GET') return json({ scans: [], nextCursor: null });
    throw new Error('Unexpected request');
  });
  open(route);
  const input = await screen.findByRole('textbox', { name: repositoryLabel });
  fireEvent.change(input, { target: { value: commitUrl } });
  expect(screen.getByText('a'.repeat(7))).toBeVisible();
  expect(screen.queryByText('a'.repeat(40))).not.toBeInTheDocument();
  expect(writeText).not.toHaveBeenCalled();

  const copy = screen.getByRole('button', { name: 'Скопировать полный SHA' });
  copy.focus();
  await user.keyboard('{Enter}');
  expect(writeText).toHaveBeenCalledExactlyOnceWith('a'.repeat(40));
  expect(await screen.findByText('SHA скопирован.')).toHaveAttribute('role', 'status');
  expect(copy).toHaveFocus();
  expect(input).toHaveValue(commitUrl);

  writeText.mockRejectedValueOnce(new Error('Clipboard unavailable'));
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(errors.mock.calls.map(([message]) => message)).toContain('Не удалось скопировать SHA.'),
  );
  expect(screen.queryByText('Не удалось скопировать SHA.')).not.toBeInTheDocument();
  expect(copy).toHaveFocus();
  expect(input).toHaveValue(commitUrl);
  expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
  expect(unexpected).toEqual([]);
});

it.each(['{Enter}', ' '])('launches with %j only on the named button after permission', async (key) => {
  const user = userEvent.setup();
  const { fetch, unexpected } = mockBrowserApi((path, init) => {
    if (path === endpoint && init?.method === 'GET') return json({ scans: [], nextCursor: null });
    if (path === endpoint && init?.method === 'POST') return json({ scanId }, 202);
    if (path === `${endpoint}/${scanId}` && init?.method === 'GET') {
      return json({ scanId, commitUrl, state: 'cancelled', createdAt });
    }
    throw new Error('Unexpected request');
  });
  const launches = () =>
    fetch.mock.calls.filter(([path, init]) => path === endpoint && init?.method === 'POST');
  open(route);
  const { form, input, permission, launch } = await gitHubLaunchFields();
  fireEvent.change(input, { target: { value: commitUrl } });
  expect(launch).toBeDisabled();
  permission.focus();
  await user.keyboard(' ');
  expect(permission).toBeChecked();
  expect(launches()).toHaveLength(0);

  input.focus();
  await user.keyboard('{Enter}');
  expect(launches()).toHaveLength(0);
  expect(input).toHaveFocus();
  expect(permission).toBeChecked();
  fireEvent.submit(form);
  expect(launches()).toHaveLength(0);

  permission.focus();
  await user.tab();
  expect(launch).toHaveFocus();
  await user.keyboard(key);
  expect(await screen.findByText('Отменён', { exact: true })).toBeVisible();
  expect(launches()).toHaveLength(1);
  expect(JSON.parse(String(launches()[0][1]?.body))).toEqual({
    commitUrl,
    authorized: true,
    idempotencyKey: expect.any(String),
  });
  expect(unexpected).toEqual([]);
});

it('requires explicit permission, retries a lost receipt with the same key, and opens the returned report', async () => {
  const firstUrl = `https://github.com/fixture/one/commit/${'1'.repeat(40)}`;
  const nextUrl = `https://github.com/fixture/two/commit/${'2'.repeat(40)}`;
  const posts: unknown[] = [];
  const errors = vi.spyOn(toast, 'error');
  const { fetch, unexpected } = mockBrowserApi((path, init) => {
    if (path === endpoint && init?.method === 'POST') {
      expect(init).toMatchObject({ credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
      posts.push(JSON.parse(String(init.body)));
      // The first request may have committed; no usable receipt reached the UI.
      if (posts.length === 1) return new Response('unconfirmed', { status: 502 });
      return json({ scanId }, 202);
    }
    if (path === endpoint) {
      return json({
        scans: [
          {
            scanId: '00000000-0000-4000-8000-000000000002',
            commitUrl: firstUrl,
            state: 'completed',
            createdAt,
          },
        ],
        nextCursor: '12:9',
      });
    }
    if (path === `${endpoint}?cursor=12%3A9`) {
      return json({
        scans: [
          {
            scanId: '00000000-0000-4000-8000-000000000003',
            commitUrl: nextUrl,
            state: 'cancelled',
            createdAt,
          },
        ],
        nextCursor: null,
      });
    }
    if (path === `${endpoint}/${scanId}`) {
      return json({
        scanId,
        commitUrl,
        state: 'partial',
        createdAt,
        report: {
          version: 1,
          commitUrl,
          archiveSha256: 'e'.repeat(64),
          checkedAt: createdAt,
          trackedFiles: 3,
          inspectedFiles: 2,
          omittedFiles: 1,
          dependencies: { outcome: 'checked', lockfiles: ['package-lock.json'], packages: [] },
          vulnerabilities: { outcome: 'unsupported', dbUpdatedAt: null, findings: [] },
          secrets: { outcome: 'checked', inspectedFiles: 2, findings: [] },
          configuration: { outcome: 'partial', inspectedFiles: 1, findings: [] },
        },
      });
    }
    throw new Error('Unexpected request');
  });
  const view = open(route);
  const first = await screen.findByRole('link', { name: `fixture/one · ${'1'.repeat(40)}` });
  expect(first).toHaveTextContent(`fixture/one · ${'1'.repeat(12)}`);
  expect(first).toHaveAttribute('title', firstUrl);
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(await screen.findByRole('link', { name: `fixture/two · ${'2'.repeat(40)}` })).toHaveAttribute(
    'title',
    nextUrl,
  );
  expect(posts).toHaveLength(0);

  const input = screen.getByRole('textbox', { name: repositoryLabel });
  const permission = () => screen.getByRole('checkbox', { name: /У меня есть разрешение/ });
  const submit = screen.getByRole('button', { name: 'Запустить проверку' });
  fireEvent.change(input, { target: { value: `${commitUrl}?ref=main` } });
  expect(permission()).toBeDisabled();
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: commitUrl } });
  expect(permission()).not.toBeChecked();
  expect(submit).toBeDisabled();
  fireEvent.click(permission());
  fireEvent.click(submit);
  expect(input).toHaveAttribute('readonly');
  await waitFor(() =>
    expect(errors.mock.calls.map(([message]) => message)).toContain('Запуск не подтверждён.'),
  );
  expect(permission()).not.toBeChecked();
  expect(screen.getByRole('button', { name: 'Запустить проверку' })).toBeDisabled();
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([path, init]) => path === endpoint && init?.method === 'GET'),
    ).toHaveLength(2),
  );
  expect(posts).toEqual([
    {
      commitUrl,
      authorized: true,
      idempotencyKey: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      ),
    },
  ]);

  view.unmount();
  open(route);
  expect(await screen.findByRole('textbox', { name: repositoryLabel })).toHaveValue(commitUrl);
  const retry = screen.getByRole('button', { name: 'Запустить проверку' });
  expect(retry).toBeDisabled();
  expect(posts).toHaveLength(1);
  fireEvent.click(permission());
  fireEvent.click(retry);

  const report = await screen.findByRole('region', { name: 'Результаты проверки' });
  expect(posts).toEqual([posts[0], posts[0]]);
  expect(screen.getByRole('link', { name: 'a'.repeat(40) })).toHaveAttribute('href', commitUrl);
  expect(screen.getByRole('link', { name: 'owner/commit' })).toHaveAttribute(
    'href',
    'https://github.com/owner/commit',
  );
  const status = screen.getByRole('region', { name: 'Статус проверки' });
  expect(within(status).getByRole('status')).toHaveTextContent('Частичный результат');
  expect(within(status).queryByText('Результаты неполны.', { exact: false })).not.toBeInTheDocument();
  const coverage = within(report).getByRole('region', { name: 'Охват проверки' });
  expect(within(coverage).getAllByText('Найдено: 0', { exact: true })).toHaveLength(2);
  expect(within(coverage).getByText('Не поддерживается')).toBeVisible();
  expect(within(coverage).getByText('Частично · итог неизвестен')).toBeVisible();
  expect(unexpected).toEqual([]);
});

it.each(['before', 'during'])(
  'retains the original key after /me 503 and ignores the old receipt %s explicit retry',
  async (timing) => {
    const user = userEvent.setup();
    const api = mockHeldCreates();
    open(route);
    const initial = await launchGitHubCommit();
    expect(api.posts).toHaveLength(1);
    const first = api.posts[0];
    expect(first.owner).toBe(fixtureOwner.id);
    expect(initial.input).toHaveAttribute('readonly');

    api.setSession(503);
    await recheckSession();
    expect(await screen.findByRole('main', { name: 'Проверки' })).toBeVisible();
    expect(scanSession().subject).toBeNull();
    expect(initial.form).not.toBeInTheDocument();
    expect(first.signal?.aborted).toBe(true);

    api.setSession(fixtureOwner);
    await recheckSession();
    const restored = await gitHubLaunchFields();
    expect(restored.form).not.toBe(initial.form);
    expect(restored.input).toHaveValue(commitUrl);
    expect(restored.permission).not.toBeChecked();
    expect(restored.launch).toBeDisabled();
    expect(await screen.findByRole('link', { name: `owner/commit · ${'a'.repeat(40)}` })).toBeVisible();
    expect(api.posts).toHaveLength(1);

    if (timing === 'before') {
      await act(async () => first.releaseReceipt());
      expect(api.detailReads()).toHaveLength(0);
      expect(restored.launch).toBeDisabled();
    }
    await user.click(restored.permission);
    restored.input.focus();
    await user.keyboard('{Enter}');
    fireEvent.submit(restored.form);
    expect(api.posts).toHaveLength(1);

    await user.click(restored.launch);
    expect(api.posts).toHaveLength(2);
    expect(api.posts[1].owner).toBe(first.owner);
    expect(api.posts[1].intent).toEqual(first.intent);
    if (timing === 'during') {
      await act(async () => first.releaseReceipt());
      expect(api.detailReads()).toHaveLength(0);
      expect(restored.form).toBeInTheDocument();
      expect(restored.launch).toHaveAttribute('aria-disabled', 'true');
    }
    await act(async () => api.posts[1].releaseReceipt());
    expect(await screen.findByRole('region', { name: 'Статус проверки' })).toBeVisible();
    expect(api.detailReads()).toHaveLength(1);
    expect(api.posts).toHaveLength(2);
    expect(api.unexpected).toEqual([]);
  },
);

it('drops the original key when /me verifies a different owner, even if the original owner returns', async () => {
  const api = mockHeldCreates();
  const otherOwner = { id: 'github-other-owner', email: 'other@example.invalid' };
  open(route);
  await launchGitHubCommit();
  expect(api.posts).toHaveLength(1);
  const first = api.posts[0];
  api.setSession(503);
  await recheckSession();
  expect(await screen.findByRole('main', { name: 'Проверки' })).toBeVisible();
  expect(scanSession().subject).toBeNull();

  api.setSession(otherOwner);
  await recheckSession();
  const other = await gitHubLaunchFields();
  expect(other.input).toHaveValue('');
  expect(other.permission).not.toBeChecked();
  expect(other.launch).toBeDisabled();
  expect(api.posts).toHaveLength(1);
  await launchGitHubCommit();
  expect(api.posts).toHaveLength(2);
  expect(api.posts[1].owner).toBe(otherOwner.id);
  expect(api.posts[1].intent.idempotencyKey).not.toBe(first.intent.idempotencyKey);
  await act(async () => first.releaseReceipt());
  expect(api.detailReads()).toHaveLength(0);
  expect(other.form).toBeInTheDocument();

  api.setSession(fixtureOwner);
  await recheckSession();
  const returned = await gitHubLaunchFields();
  expect(returned.input).toHaveValue('');
  expect(returned.permission).not.toBeChecked();
  expect(returned.launch).toBeDisabled();
  expect(api.posts).toHaveLength(2);
  expect(api.unexpected).toEqual([]);
});

it.each(['explicit logout', 'account logout with a failed session read', 'confirmed anonymous after an outage'])(
  'drops the key on %s and requires a new launch',
  async (boundary) => {
    const logoutInAccount = boundary === 'account logout with a failed session read';
    const api = mockHeldCreates(logoutInAccount ? 503 : 401);
    const view = open(route);
    await launchGitHubCommit();
    expect(api.posts).toHaveLength(1);
    if (logoutInAccount) {
      fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: 'Аккаунт' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Выйти из аккаунта' }));
      await waitFor(() => expect(client.getQueryState(BROWSER_SESSION_QUERY_KEY)?.status).toBe('error'));
    } else if (boundary === 'explicit logout') {
      fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
    } else {
      api.setSession(503);
      await recheckSession();
      expect(await screen.findByRole('main', { name: 'Проверки' })).toBeVisible();
      expect(scanSession().subject).toBeNull();
      api.setSession(401);
      await recheckSession();
    }
    if (!logoutInAccount) {
      expect(await screen.findByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
    }
    expect(scanSession().subject).toBeNull();
    expect(api.posts[0].signal?.aborted).toBe(true);

    view.unmount();
    api.setSession(fixtureOwner);
    open(route);
    const fresh = await gitHubLaunchFields();
    expect(fresh.input).toHaveValue('');
    expect(fresh.permission).not.toBeChecked();
    expect(fresh.launch).toBeDisabled();
    await act(async () => api.posts[0].releaseReceipt());
    expect(api.detailReads()).toHaveLength(0);
    expect(api.posts).toHaveLength(1);
    await launchGitHubCommit();
    expect(api.posts).toHaveLength(2);
    expect(api.posts[1].owner).toBe(fixtureOwner.id);
    expect(api.posts[1].intent.idempotencyKey).not.toBe(api.posts[0].intent.idempotencyKey);
    expect(api.unexpected).toEqual([]);
  },
);

it('keeps the original uncertain key when a manual retry receives a validation error', async () => {
  const posts: GitHubScanIntent[] = [];
  const { unexpected } = mockBrowserApi((path, init) => {
    if (path === endpoint && init?.method === 'GET') return json({ scans: [], nextCursor: null });
    if (path === endpoint && init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as GitHubScanIntent);
      return posts.length === 1 ? json({}, 502) : json({}, 400);
    }
    throw new Error('Unexpected request');
  });
  open(route);
  const { permission, launch } = await launchGitHubCommit();
  for (const expectedCount of [1, 2, 3]) {
    await waitFor(() => expect(launch).toBeDisabled());
    expect(posts).toHaveLength(expectedCount);
    expect(posts.at(-1)).toEqual(posts[0]);
    expect(permission).not.toBeChecked();
    if (expectedCount === 3) break;
    fireEvent.click(permission);
    fireEvent.click(launch);
  }
  expect(unexpected).toEqual([]);
});

it('blocks a ninth uncertain GitHub launch, preserves the oldest key, and frees a slot on receipt', async () => {
  const posts: GitHubScanIntent[] = [];
  let accepted: GitHubScanIntent | null = null;
  const errors = vi.spyOn(toast, 'error');
  const { unexpected } = mockBrowserApi((path, init) => {
    if (path === endpoint && init?.method === 'GET') return json({ scans: [], nextCursor: null });
    if (path === endpoint && init?.method === 'POST') {
      const intent = JSON.parse(String(init.body)) as GitHubScanIntent;
      posts.push(intent);
      return intent.idempotencyKey === accepted?.idempotencyKey ? json({ scanId }, 202) : json({}, 502);
    }
    if (path === `${endpoint}/${scanId}` && init?.method === 'GET' && accepted) {
      return json({ scanId, commitUrl: accepted.commitUrl, state: 'cancelled', createdAt });
    }
    throw new Error('Unexpected request');
  });
  const view = open(route);
  const commits = Array.from(
    { length: 9 },
    (_, index) => `https://github.com/owner/commit/commit/${String(index).padStart(40, '0')}`,
  );
  for (const target of commits.slice(0, 8)) {
    const { launch } = await launchGitHubCommit(target);
    await waitFor(() => expect(launch).toBeDisabled());
  }
  expect(posts.map(({ commitUrl }) => commitUrl)).toEqual(commits.slice(0, 8));
  expect(new Set(posts.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(8);

  await launchGitHubCommit(commits[8]);
  await waitFor(() =>
    expect(errors).toHaveBeenLastCalledWith(
      expect.stringContaining('Слишком много запусков без подтверждения.'),
      expect.any(Object),
    ),
  );
  expect(posts).toHaveLength(8);

  accepted = posts[0];
  await launchGitHubCommit(commits[0]);
  expect(await screen.findByRole('region', { name: 'Статус проверки' })).toBeVisible();
  expect(posts[8]).toEqual(accepted);
  view.unmount();
  open(route);
  const { launch } = await launchGitHubCommit(commits[8]);
  await waitFor(() => expect(launch).toBeDisabled());
  expect(posts).toHaveLength(10);
  expect(posts[9].commitUrl).toBe(commits[8]);
  expect(unexpected).toEqual([]);
});

it('shows persisted progress and clears it after cancellation and reload', async () => {
  let cancelled = false;
  const { fetch, unexpected } = mockBrowserApi((path, init) => {
    if (path === `${endpoint}/${scanId}` && init?.method === 'GET') {
      return json(
        cancelled
          ? { scanId, commitUrl, state: 'cancelled', createdAt }
          : { scanId, commitUrl, state: 'running', stage: 'analysis', stageUpdatedAt, createdAt },
      );
    }
    if (path === `${endpoint}/${scanId}/cancel` && init?.method === 'POST') {
      expect(init.body).toBe('{}');
      cancelled = true;
      return json({ state: 'cancelled' });
    }
    throw new Error('Unexpected request');
  });
  const view = open(`${route}/${scanId}`);
  const cancel = await screen.findByRole('button', { name: 'Отменить проверку' });
  expect(screen.getByRole('heading', { level: 1, name: 'Ход проверки' })).toBeVisible();
  const stageTime = screen.getByText('Этап обновлён').parentElement?.querySelector('time');
  expect(stageTime).toHaveAttribute('datetime', stageUpdatedAt);
  const steps = screen.getByRole('list', { name: 'Этапы проверки' });
  expect(within(steps).getByText('Анализ зависимостей').closest('li')).toHaveAttribute(
    'aria-current',
    'step',
  );
  expect(within(steps).getByText('Сохранение отчёта').closest('li')).not.toHaveAttribute('aria-current');
  expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
  cancel.focus();
  fireEvent.click(cancel);
  expect(await screen.findByText('Отменён', { exact: true })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Статус проверки' })).toHaveFocus();
  expect(screen.getByRole('heading', { level: 1, name: 'Проверка коммита GitHub' })).toBeVisible();
  expect(steps).not.toBeInTheDocument();
  expect(stageTime).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отменить проверку' })).not.toBeInTheDocument();

  view.unmount();
  client.clear();
  client = new QueryClient();
  open(`${route}/${scanId}`);
  expect(await screen.findByText('Отменён', { exact: true })).toBeVisible();
  expect(screen.queryByText('Этап обновлён')).not.toBeInTheDocument();
  expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  expect(unexpected).toEqual([]);
});

it('re-reads the terminal result after a cancellation conflict instead of showing an outdated notice', async () => {
  let finished = false;
  const { unexpected } = mockBrowserApi((path, init) => {
    if (path === `${endpoint}/${scanId}` && init?.method === 'GET') {
      return json(
        finished
          ? { scanId, commitUrl, state: 'completed', createdAt }
          : { scanId, commitUrl, state: 'running', stage: 'saving', createdAt },
      );
    }
    if (path === `${endpoint}/${scanId}/cancel` && init?.method === 'POST') {
      finished = true;
      return json({ errorCode: 'SCAN_ALREADY_FINISHED' }, 409);
    }
    throw new Error('Unexpected request');
  });
  open(`${route}/${scanId}`);
  const cancel = await screen.findByRole('button', { name: 'Отменить проверку' });
  expect(screen.getByRole('status')).toHaveTextContent('Сохранение отчёта');
  expect(screen.queryByText('Этап обновлён')).not.toBeInTheDocument();
  fireEvent.click(cancel);
  expect(await screen.findByText('Завершён', { exact: true })).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отменить проверку' })).not.toBeInTheDocument();
  expect(unexpected).toEqual([]);
});

it('toasts an unconfirmed cancellation after reading the current status', async () => {
  const errors = vi.spyOn(toast, 'error');
  const { fetch, unexpected } = mockBrowserApi((path, init) => {
    if (path === `${endpoint}/${scanId}` && init?.method === 'GET') {
      return json({ scanId, commitUrl, state: 'running', createdAt });
    }
    if (path === `${endpoint}/${scanId}/cancel` && init?.method === 'POST') return json({}, 502);
    throw new Error('Unexpected request');
  });
  open(`${route}/${scanId}`);
  const cancel = await screen.findByRole('button', { name: 'Отменить проверку' });
  fireEvent.click(cancel);
  await waitFor(() =>
    expect(errors.mock.calls.map(([message]) => message)).toContain('Отмена не подтверждена.'),
  );
  expect(fetch.mock.calls.filter(([path]) => path === `${endpoint}/${scanId}`)).toHaveLength(2);
  expect(cancel).not.toHaveAttribute('aria-disabled');
  expect(screen.queryByRole('button', { name: 'Обновить статус' })).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(unexpected).toEqual([]);
});

it('revalidates the session on a GitHub 401 before redirecting to sign in', async () => {
  let sessionReads = 0;
  const fetch = vi.fn(async (path: string) => {
    if (path === '/api/v1/auth/me') {
      sessionReads++;
      return sessionReads === 1
        ? json({ id: 'github-fixture-owner', email: 'owner@example.invalid' })
        : json({}, 401);
    }
    expect(path).toBe(`${endpoint}/${scanId}`);
    return json({}, 401);
  });
  vi.stubGlobal('fetch', fetch);
  open(`${route}/${scanId}`);

  expect(await screen.findByRole('heading', { name: 'Вход' })).toBeVisible();
  expect(sessionReads).toBeGreaterThanOrEqual(2);
  expect(fetch.mock.calls.filter(([path]) => path === `${endpoint}/${scanId}`)).toHaveLength(1);
});

it('drops an in-flight report response when the verified owner changes', async () => {
  let subject = 'github-fixture-owner';
  let originalSignal: AbortSignal | undefined;
  let resolveOriginal!: (response: Response) => void;
  const original = new Promise<Response>((resolve) => {
    resolveOriginal = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/v1/auth/me') return json({ id: subject, email: `${subject}@example.invalid` });
      expect(path).toBe(`${endpoint}/${scanId}`);
      expect(init?.method).toBe('GET');
      if (subject !== 'github-fixture-owner') return json({ errorCode: 'SCAN_NOT_FOUND' }, 404);
      originalSignal = init?.signal ?? undefined;
      return original;
    }),
  );
  open(`${route}/${scanId}`);
  await waitFor(() => expect(originalSignal).toBeDefined());

  subject = 'github-other-owner';
  await act(async () => client.invalidateQueries({ queryKey: BROWSER_SESSION_QUERY_KEY }));
  expect(await screen.findByText('Проверка недоступна.')).toBeVisible();
  expect(originalSignal?.aborted).toBe(true);

  await act(async () => resolveOriginal(json({ scanId, commitUrl, state: 'cancelled', createdAt })));
  expect(screen.queryByRole('link', { name: 'a'.repeat(40) })).not.toBeInTheDocument();
  expect(screen.queryByText('Отменён', { exact: true })).not.toBeInTheDocument();
});

function openLiveDetail() {
  const subject = fixtureOwner.id;
  transitionScanSession(subject, client, true);
  const { generation } = scanSession();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`${route}/${scanId}`]}>
        <LiveScanContext.Provider
          value={{ scope: ['live-scans', generation, subject], transport: unavailableScanTransport }}
        >
          <Routes>
            <Route path={`${route}/:scanId`} element={<GitHubScansPage />} />
          </Routes>
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('bounds polling and reads the confirmed outcome only after a manual refresh', async () => {
  vi.useFakeTimers();
  let state: 'running' | 'completed' = 'running';
  const { fetch, unexpected } = mockBrowserApi((path, init) => {
    if (path !== `${endpoint}/${scanId}` || init?.method !== 'GET') throw new Error('Unexpected request');
    return json({ scanId, commitUrl, state, createdAt });
  });
  openLiveDetail();

  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('heading', { level: 1, name: 'Ход проверки' })).toBeVisible();
  expect(screen.getByText('Проверка выполняется. Сервер пока не сообщил текущий этап.')).toBeVisible();
  expect(screen.queryByRole('list', { name: 'Этапы проверки' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Обновить статус' })).not.toBeInTheDocument();
  await act(async () => vi.advanceTimersByTimeAsync(300_000));
  expect(fetch).toHaveBeenCalledTimes(80);
  expect(screen.getByText(/^Автообновление остановлено\./)).toBeVisible();
  const refresh = screen.getByRole('button', { name: 'Обновить статус' });
  state = 'completed';
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(fetch).toHaveBeenCalledTimes(80);
  expect(screen.queryByText('Завершён', { exact: true })).not.toBeInTheDocument();
  refresh.focus();
  fireEvent.click(refresh);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(fetch).toHaveBeenCalledTimes(81);
  expect(screen.getByText('Завершён', { exact: true })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Статус проверки' })).toHaveFocus();
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(fetch).toHaveBeenCalledTimes(81);
  expect(unexpected).toEqual([]);
});

it('updates elapsed time quietly from the existing polls and clears the old stage on a worker retry', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-10T10:00:27.000Z'));
  let state: 'queued' | 'running' = 'queued';
  let stage: 'analysis' | 'download' | undefined;
  let stageTime = stageUpdatedAt;
  const { fetch, unexpected } = mockBrowserApi((path, init) => {
    if (path !== `${endpoint}/${scanId}` || init?.method !== 'GET') throw new Error('Unexpected request');
    return json({ scanId, commitUrl, state, createdAt, ...(stage ? { stage, stageUpdatedAt: stageTime } : {}) });
  });
  openLiveDetail();
  await act(async () => vi.advanceTimersByTimeAsync(1));

  const steps = screen.getByRole('list', { name: 'Этапы проверки' });
  const currentStep = () => steps.querySelector('[aria-current="step"]');
  const duration = () => screen.getByText('На этапе').parentElement?.querySelector('time');
  expect(currentStep()).toHaveTextContent('Очередь');
  expect(steps.querySelectorAll('[data-step-state="done"]')).toHaveLength(0);
  expect(screen.getByText('Ожидание в очереди').parentElement?.querySelector('time'))
    .toHaveAttribute('datetime', 'PT27S');
  expect(screen.getByText('Проверка начнётся, когда её возьмёт обработчик.')).toBeVisible();
  state = 'running';
  stage = 'analysis';
  await act(async () => vi.advanceTimersByTimeAsync(3000));

  const live = screen.getByRole('status');
  const announcements: string[] = [];
  const observer = new MutationObserver(() => announcements.push(live.textContent ?? ''));
  observer.observe(live, { childList: true, characterData: true, subtree: true });
  try {
    expect(currentStep()).toHaveTextContent('Анализ зависимостей');
    expect(steps.querySelectorAll('[data-step-state="done"]')).toHaveLength(3);
    expect(duration()).toHaveAttribute('datetime', 'PT1S');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();

    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(duration()).toHaveAttribute('datetime', 'PT4S');
    expect(announcements).toEqual([]);

    stage = 'download';
    stageTime = '2026-12-10T10:00:33.000Z';
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(currentStep()).toHaveTextContent('Загрузка архива');
    expect(steps.querySelectorAll('[data-step-state="done"]')).toHaveLength(1);
    expect(duration()).toHaveAttribute('datetime', 'PT3S');
    expect(announcements).toEqual(['Статус проверки: Выполняется · Загрузка архива']);

    stage = undefined;
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(steps).not.toBeInTheDocument();
    expect(screen.queryByText('На этапе')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(5);
  } finally {
    observer.disconnect();
  }
  expect(unexpected).toEqual([]);
});

it('offers a single in-place retry after a status read error and shows confirmed scan failure separately', async () => {
  let reads = 0;
  let finish!: (response: Response) => void;
  const { unexpected } = mockBrowserApi((path, init) => {
    if (path !== `${endpoint}/${scanId}` || init?.method !== 'GET') throw new Error('Unexpected request');
    reads++;
    if (reads === 1) return json({ scanId, commitUrl, state: 'running', stage: 'saving', createdAt });
    if (reads === 2) return json({}, 429);
    return new Promise<Response>((resolve) => { finish = resolve; });
  });
  openLiveDetail();
  await screen.findByRole('list', { name: 'Этапы проверки' });
  await act(async () => client.refetchQueries({ queryKey: ['live-scans', scanSession().generation, fixtureOwner.id, 'github', 'detail', scanId] }));

  expect(await screen.findByText('Слишком много запросов. Повторите позже.', { exact: true })).toBeVisible();
  expect(screen.queryByRole('list', { name: 'Этапы проверки' })).not.toBeInTheDocument();
  const refresh = screen.getByRole('button', { name: 'Обновить статус' });
  refresh.focus();
  fireEvent.click(refresh);
  await waitFor(() => expect(refresh).toHaveAttribute('aria-disabled', 'true'));
  fireEvent.click(refresh);
  expect(reads).toBe(3);
  expect(refresh).toHaveFocus();

  await act(async () => finish(json({ scanId, commitUrl, state: 'failed', failureCode: 'GITHUB_UNAVAILABLE', createdAt })));
  expect(await screen.findByText('GitHub не ответил на запрос архива.', { exact: true })).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Ошибка · GitHub не ответил на запрос архива.');
  expect(screen.getByRole('heading', { name: 'Статус проверки' })).toHaveFocus();
  expect(refresh).not.toBeInTheDocument();
  expect(unexpected).toEqual([]);
});
