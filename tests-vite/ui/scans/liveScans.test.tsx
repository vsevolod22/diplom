import { chooseScanSelect } from './scanSelectTestUtils';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { ScanListPage } from '@/pages/scans/ScanListPage';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { readPendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}
beforeEach(() => vi.stubGlobal('IntersectionObserver', Observer));
const id = '00000000-0000-4000-8000-000000000001';
const digest = `sha256:${'a'.repeat(64)}`;
const row = {
  scanId: id,
  state: 'completed',
  digest,
  platform: 'linux/amd64',
  targetLabel: 'private/alpine',
};
const json = (data: unknown) => ({ ok: true, status: 200, json: async () => data });

// Independent synthetic server: complete datasets are sliced at the requested legal page size.
// No client normalizer/parser generates the response or silently repairs malformed row data.
function reportPage(path: string, payload: Record<string, unknown>) {
  const url = new URL(path, window.location.origin);
  expect(url.searchParams.get('view')).toBe('report-v1');
  const kind = url.pathname.endsWith('/results')
    ? 'secret'
    : url.pathname.endsWith('/sbom')
      ? 'sbom'
      : 'vuln';
  const limit = Number(url.searchParams.get('limit'));

  if (kind === 'vuln') {
    expect(limit).toBe(7);
  } else {
    expect([5, 10, 25, 50]).toContain(limit);
  }

  const cursor = url.searchParams.get('cursor');
  let offset = 0;

  if (cursor !== null) {
    if (kind === 'vuln') {
      const token = JSON.parse(atob(cursor.replace(/-/g, '+').replace(/_/g, '/')));
      expect(token).toEqual({ v: 1, q: 'c'.repeat(64), r: 'd'.repeat(64), o: expect.any(Number) });
      expect(Number.isSafeInteger(token.o)).toBe(true);
      expect(token.o % 7).toBe(0);
      expect(token.o).toBeGreaterThanOrEqual(0);
      offset = token.o;
    } else {
      expect(cursor).toMatch(/^fixture:\d+$/);
      offset = Number(cursor.slice('fixture:'.length));
    }
  }

  const key = kind === 'sbom' ? 'components' : 'findings';
  const all = payload[key] as unknown[];
  const rows = all.slice(offset, offset + limit);
  const coverage = kind === 'secret' ? (payload.coverage as Record<string, unknown> | null) : payload;
  const checked = coverage?.outcome === 'checked';
  const total = checked
    ? kind === 'sbom'
      ? payload.componentCount
      : kind === 'secret'
        ? coverage?.findingCount
        : payload.findingCount
    : null;
  const sort = kind === 'vuln' ? 'severity:desc' : kind === 'sbom' ? 'name:asc' : 'ruleId:asc';
  expect(url.searchParams.get('sort')).toBe(sort);
  const nextOffset = offset + rows.length;
  const nextCursor =
    nextOffset >= all.length
      ? null
      : kind === 'vuln'
        ? btoa(JSON.stringify({ v: 1, q: 'c'.repeat(64), r: 'd'.repeat(64), o: nextOffset }))
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '')
        : `fixture:${nextOffset}`;

  return {
    ...payload,
    [key]: rows,
    nextCursor,
    page: {
      version: 1,
      limit,
      offset,
      returnedCount: rows.length,
      totalCount: total,
      matchedCount: total,
      sort,
      filters:
        kind === 'vuln'
          ? { severity: null }
          : kind === 'sbom'
            ? { ecosystem: null, name: null }
            : { ruleId: null, linePresence: null },
    },
  };
}

async function expectCve(cveId: string) {
  const id = await screen.findByText(cveId, { selector: '.scan-vuln-row__identifier' });
  const row = within(id.closest('li')!);
  expect(row.getByText('Высокая оценка', { exact: true })).toBeTruthy();

  return row;
}

const imagePage = (
  items: Array<{ label: string; reference: string; scannable: boolean }>,
  nextCursor: string | null = null,
  pages = 1,
) => ({
  items: items.map((item) => ({
    ...item,
    eligibility: item.scannable ? 'alpine-only' : 'unsupported',
    reason: item.scannable ? 'Alpine only' : 'найден в Docker Hub, сканирование пока недоступно',
    kind: item.scannable ? 'tag' : 'repository',
    tagConfirmed: item.scannable,
    checks: {
      secret: item.scannable,
      sbom: item.scannable,
      vuln: item.scannable ? 'conditional' : 'unsupported',
    },
  })),
  nextCursor,
  state: nextCursor ? 'more-available' : 'terminal',
  loaded: items.length,
  pages,
  policy: {
    pageSize: 12,
    maxPages: 5,
    maxCandidates: 60,
    maxActivePerProcess: 8,
    maxActivePerSubject: 2,
    maxRequestsPerSubject: 30,
    rateWindowMs: 60_000,
    maxSessions: 1024,
    maxRateEntries: 1024,
    scope: 'process-local',
  },
});

afterEach(() => {
  cleanup();
  transitionScanSession(null, new QueryClient(), true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function ScanRoutePath() {
  const { pathname } = useLocation();

  return (
    <span hidden data-testid="scan-route-path">
      {pathname}
    </span>
  );
}

function mount(path: string, ownEligibility = false) {
  // Runtime has its own contract and must not consume image-search or eligibility responses.
  const scanFetch = fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      if (input.startsWith('/api/v1/browser/runtime/')) {
        return Promise.resolve(
          new Response(JSON.stringify({ errorCode: 'RUNTIME_UNAVAILABLE' }), { status: 503 }),
        );
      }

      const url = new URL(input, window.location.origin);

      // Independent repository bootstrap; each discovery case owns only the subsequent tag pages.
      if (
        url.pathname.endsWith('/images') &&
        url.searchParams.get('q') === 'fixture-catalog' &&
        !url.searchParams.has('repository')
      ) {
        return Promise.resolve(
          json(
            imagePage([
              {
                label: 'library/alpine',
                reference: 'registry-1.docker.io/library/alpine:bootstrap',
                scannable: true,
              },
            ]),
          ),
        );
      }

      return scanFetch(input, init);
    }),
  );

  // Existing discovery tests mock Hub pages only. Dispatch the new independent
  // read-only endpoint without consuming those pagination fixtures.
  if (!ownEligibility) {
    const original = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string, init?: RequestInit) =>
        input === '/api/v1/browser/scans/images/eligibility'
          ? Promise.resolve(
              json({
                imageReference: JSON.parse(String(init?.body)).imageReference,
                eligible: true,
                eligibility: 'public-hub-profile',
                allowedCheckSets: Array.from({ length: 15 }, (_, mask) =>
                  ['secret', 'sbom', 'vuln', 'config'].filter((_, bit) => (mask + 1) & (1 << bit)),
                ),
                reason: 'READY',
              }),
            )
          : original(input, init),
      ),
    );
  }

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<h1>Главная тестовая страница</h1>} />
          <Route path="/account" element={<DemoAuthPage mode="account" />} />
          <Route path="/login" element={<DemoAuthPage mode="login" />} />
          <Route
            path="/scans"
            element={
              <LiveScanSession>
                <ScanListPage />
              </LiveScanSession>
            }
          />
          <Route
            path="/scans/new"
            element={
              <LiveScanSession>
                <ScanCreatePage />
              </LiveScanSession>
            }
          />
          <Route
            path="/scans/:scanId"
            element={
              <LiveScanSession>
                <ScanRoutePath />
                <ScanDetailPage />
              </LiveScanSession>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return client;
}

function pinnedButton() {
  const toggle = screen.getByText('Указать адрес вручную');

  if (!toggle.closest('details')!.open) {
    fireEvent.click(toggle);
  }

  const saved = screen.getByText('Общий пример адреса nginx');

  if (!saved.closest('details')!.open) {
    fireEvent.click(saved);
  }

  return screen.getByRole('button', { name: 'Выбрать закреплённый nginx' });
}

async function tagSearch() {
  const search = await screen.findByRole('combobox', { name: 'Репозиторий Docker Hub' });
  fireEvent.change(search, { target: { value: 'fixture-catalog' } });
  fireEvent.click(await screen.findByRole('option', { name: 'library/alpine' }));

  return screen.getByRole('combobox', { name: 'Версия образа (тег)' });
}

async function selectAlpine() {
  await screen.findByRole('form', { name: 'Параметры скана' });
  const toggle = screen.getByText('Указать адрес вручную');

  if (!toggle.closest('details')!.open) {
    fireEvent.click(toggle);
  }

  fireEvent.change(screen.getByLabelText('Адрес образа в Docker Hub'), {
    target: { value: 'registry-1.docker.io/library/alpine:3.21' },
  });
}

async function launchScan() {
  const launch = await screen.findByRole('button', { name: 'Запустить проверку' }, { timeout: 3500 });
  await waitFor(() => expect(launch.hasAttribute('disabled')).toBe(false));
  fireEvent.click(launch);
}

function retainPrivateCache(client: QueryClient) {
  // List fetches now use gcTime: 0. Seed retained owner-scoped data explicitly to test session eviction too.
  const session = scanSession();
  expect(session.subject).not.toBeNull();
  const key = ['live-scans', session.generation, session.subject, 'retained-test-page'];
  client.setQueryDefaults(key, { gcTime: Infinity });
  client.setQueryData(key, { scans: [row] });
  expect(client.getQueryData(key)).toEqual({ scans: [row] });

  return key;
}

function LoginReturnDestination() {
  const location = useLocation();

  return (
    <output aria-label="Login return destination">
      {JSON.stringify({
        returnTo: location.state?.returnTo,
        safeReturnTo: safeAuthReturnTo(location.state?.returnTo),
      })}
    </output>
  );
}

describe('scan login return destinations', () => {
  const destinations = ['/scans/new', '/scans', `/scans/${id}`];
  const imageTools = '/scans?view=image-tools';
  const compare = '/scans/github/compare';
  const baselineId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const baseline = `baseline=${baselineId}`;
  const candidate = 'candidate=bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
  const pair = `${compare}?${baseline}&${candidate}`;
  const cases = [
    ...destinations.flatMap((destination) => [
      { path: `${destination}/`, destination, githubEnabled: false },
      {
        path: `${destination}/?next=https://example.invalid/#private-fragment`,
        destination,
        githubEnabled: false,
      },
    ]),
    { path: imageTools, destination: imageTools, githubEnabled: true },
    { path: imageTools, destination: '/scans', githubEnabled: false },
    { path: `${imageTools}&other=1`, destination: '/scans', githubEnabled: true },
    { path: `${imageTools}#private-fragment`, destination: '/scans', githubEnabled: true },
    { path: pair, destination: pair, githubEnabled: true },
    { path: `${compare}?${baseline}&${baseline}`, destination: compare, githubEnabled: true },
    { path: `${pair}#private-fragment`, destination: compare, githubEnabled: true },
  ];

  afterEach(() => vi.unstubAllEnvs());

  describe.each(['anonymous', 'transient session error'] as const)('%s', (sessionState) => {
    it.each(cases)(
      'redirects with the safe destination for $path (GitHub: $githubEnabled)',
      async ({ path, destination, githubEnabled }) => {
        vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', githubEnabled ? 'true' : 'false');
        const fetcher = vi.fn(async (input: string) => {
          if (input !== '/api/v1/auth/me') {
            throw new Error(`Unexpected request: ${input}`);
          }

          const status =
            sessionState === 'transient session error' && fetcher.mock.calls.length === 1 ? 503 : 401;

          return { ...json(null), ok: false, status };
        });
        vi.stubGlobal('fetch', fetcher);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
        render(
          <QueryClientProvider client={client}>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route
                  path="/scans/new"
                  element={
                    <LiveScanSession>
                      <p>Private create page</p>
                    </LiveScanSession>
                  }
                />
                <Route
                  path="/scans"
                  element={
                    <LiveScanSession>
                      <p>Private history page</p>
                    </LiveScanSession>
                  }
                />
                <Route
                  path="/scans/:scanId"
                  element={
                    <LiveScanSession>
                      <p>Private report page</p>
                    </LiveScanSession>
                  }
                />
                <Route
                  path={compare}
                  element={
                    <LiveScanSession>
                      <p>Private comparison page</p>
                    </LiveScanSession>
                  }
                />
                <Route path="/login" element={<LoginReturnDestination />} />
              </Routes>
            </MemoryRouter>
          </QueryClientProvider>,
        );

        const forwarded = await screen.findByLabelText('Login return destination');
        expect(JSON.parse(forwarded.textContent!)).toEqual({
          returnTo: destination,
          safeReturnTo: destination,
        });
        expect(screen.queryByText(/Private (create|history|report|comparison) page/)).not.toBeInTheDocument();
        expect(fetcher).toHaveBeenCalledTimes(sessionState === 'anonymous' ? 1 : 2);
      },
    );
  });

  it('keeps the raw safe-helper allowlist strict for hostile paths, query strings, fragments and trailing slashes', () => {
    for (const destination of destinations) {
      expect(safeAuthReturnTo(destination)).toBe(destination);
      for (const suffix of ['/', '?next=/account', '#private-fragment', '%2f', '/..', '\\']) {
        expect(safeAuthReturnTo(`${destination}${suffix}`)).toBe('/account');
      }
    }
    for (const path of [
      '//example.invalid/scans',
      'https://example.invalid/scans',
      '/scans/%2e%2e/account',
      '/scans/not-a-uuid',
      null,
      undefined,
    ]) {
      expect(safeAuthReturnTo(path)).toBe('/account');
    }
  });

  it('only accepts exact image-tools and canonical compare queries when opted in', () => {
    const allowed = [
      imageTools,
      `${compare}?${baseline}`,
      `${compare}?${candidate}`,
      pair,
      `${compare}?${candidate}&${baseline}`,
    ];
    vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
    for (const path of allowed) {
      expect(safeAuthReturnTo(path)).toBe(path);
    }
    for (const path of [
      '/scans/?view=image-tools',
      '/scans?view=image%2Dtools',
      `${imageTools}&view=image-tools`,
      '/scans/new?view=image-tools',
      `${compare}?`,
      `${compare}?${baseline}&${baseline}`,
      `${compare}?${candidate}&${candidate}`,
      `${pair}&other=1`,
      `${pair}&`,
      `${pair}#private-fragment`,
      `${pair}\n`,
      `${compare}?${baseline}%26${candidate}`,
      `${compare}?%62aseline=${baselineId}`,
      `${compare}?baseline=${baselineId.replace('-', '%2D')}`,
      `${compare}?baseline=${baselineId.toUpperCase()}`,
      `${compare}?baseline=${baselineId.replace('-4aaa', '-7aaa')}`,
      `${compare}?baseline=${baselineId.replace('-8aaa', '-7aaa')}`,
    ]) {
      expect(safeAuthReturnTo(path)).toBe('/account');
    }

    vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'false');
    for (const path of allowed) {
      expect(safeAuthReturnTo(path)).toBe('/account');
    }
  });
});

describe('LOCAL server-authoritative saved target', () => {
  const reference =
    'registry-1.docker.io/library/nginx@sha256:0dcc88822d45581e65ae329f8be769762bf628d3b2bb7d2a077d4aa5c98b30e3';
  const sets = [['secret'], ['sbom'], ['vuln'], ['secret', 'sbom', 'vuln']];
  const eligibility = (eligible = true, reason = eligible ? 'READY' : 'SCANNER_UNAVAILABLE') => ({
    imageReference: reference,
    eligible,
    eligibility: 'qualified-exact-profile',
    allowedCheckSets: sets,
    qualificationId: 'nginx-local-0dcc-v1',
    reason,
  });
  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem('scan-target-v1:alice', reference);
  });
  afterEach(() => sessionStorage.clear());

  it('TASK35 counts slow overlap, settled rerenders and focus TTL without an identity storm', async () => {
    let finish!: (value: ReturnType<typeof json>) => void;
    let reads = 0;
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.endsWith('/images/eligibility')) {
          reads++;

          if (reads === 1) {
            return new Promise<ReturnType<typeof json>>((resolve) => {
              finish = resolve;
            });
          }

          return json(eligibility());
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    mount('/scans/new', true);
    await waitFor(() => expect(finish).toBeTypeOf('function'), { timeout: 3500 });
    const pause = () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 180));
      });
    fireEvent(window, new Event('focus'));
    await pause();
    fireEvent(window, new Event('focus'));
    await pause();
    expect(reads).toBe(1);
    await act(async () => finish(json(eligibility())));
    const card = pinnedButton();
    fireEvent.click(card);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    fireEvent(window, new Event('focus'));
    await pause();
    expect(reads).toBe(1);
    now += 5001;
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(reads).toBe(2), { timeout: 3500 });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Запустить проверку' })).toBeEnabled());
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  }, 12000);

  it('TASK35 drops superseded queued SBOM behind slow Secrets and sends only latest CVE', async () => {
    sessionStorage.setItem('scan-target-v1:alice', reference);
    const reads: string[] = [];
    let finish!: (value: ReturnType<typeof json>) => void;
    let activeSignal!: AbortSignal;
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.endsWith('/images/eligibility')) {
          reads.push(JSON.parse(String(init?.body)).checks.join(','));

          if (reads.length === 2) {
            activeSignal = init?.signal as AbortSignal;

            return new Promise<ReturnType<typeof json>>((resolve) => {
              finish = resolve;
            });
          }

          return json(eligibility());
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    mount('/scans/new', true);
    await screen.findByRole('radio', { name: 'Состав пакетов (SBOM)' }, { timeout: 3500 });
    now += 5001;
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(finish).toBeTypeOf('function'), { timeout: 3500 });
    fireEvent.click(screen.getByRole('radio', { name: 'Состав пакетов (SBOM)' }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Уязвимости' }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    });
    expect(reads).toEqual(['secret', 'secret']);
    expect(activeSignal.aborted).toBe(false);
    await act(async () => finish(json(eligibility())));
    await waitFor(() => expect(reads).toEqual(['secret', 'secret', 'vuln']), { timeout: 2000 });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Запустить проверку' })).toBeEnabled());
    expect((screen.getByRole('radio', { name: 'Уязвимости' }) as HTMLInputElement).checked).toBe(true);
  }, 20000);

  it('revalidates saved digest without Hub, retains four sets through readiness changes and uses historical copy', async () => {
    sessionStorage.setItem('scan-target-v1:alice', reference);
    let ready = false,
      now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const requests: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        requests.push(path);

        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.endsWith('/images/eligibility')) {
          return json(eligibility(ready));
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    mount('/scans/new', true);
    await waitFor(pinnedButton);
    await screen.findByRole(
      'radio',
      { name: 'Поиск секретов + Состав пакетов (SBOM) + Уязвимости' },
      { timeout: 3500 },
    );
    expect(screen.getByRole('button', { name: 'Повторить проверку доступности' })).toBeEnabled();
    expect((screen.getByLabelText('Адрес образа в Docker Hub') as HTMLInputElement).value).toBe(reference);
    expect(screen.queryByRole('checkbox', { name: /^Настройки.*Пользователь образа/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    expect(requests.some((path) => path.includes('/images?'))).toBe(false);
    ready = true;
    now += 5001;
    fireEvent(window, new Event('focus'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    expect(requests.filter((path) => path.endsWith('/images/eligibility'))).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить проверку доступности' }));
    await waitFor(() =>
      expect(requests.filter((path) => path.endsWith('/images/eligibility'))).toHaveLength(2),
    );
    fireEvent.click(
      screen.getByRole('radio', { name: 'Поиск секретов + Состав пакетов (SBOM) + Уязвимости' }),
    );
    await waitFor(() =>
      expect(
        (
          screen.getByRole('radio', {
            name: 'Поиск секретов + Состав пакетов (SBOM) + Уязвимости',
          }) as HTMLInputElement
        ).checked,
      ).toBe(true),
    );
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Запустить проверку' })).toBeEnabled(), {
      timeout: 3500,
    });
    expect(requests.filter((path) => path.endsWith('/images/eligibility'))).toHaveLength(3);
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(sessionStorage.getItem('scan-target-v1:alice')).toBe(reference);
  }, 12000);

  it('rechecks a replay after lost receipt, blocks it while ineligible, and preserves the exact key', async () => {
    const notify = vi.spyOn(toast, 'error');
    const posts: Array<{ imageReference: string; checks: string[]; idempotencyKey: string }> = [];
    let ready = true,
      eligibilityRequests = 0,
      now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.endsWith('/images/eligibility')) {
          eligibilityRequests++;

          return json(eligibility(ready));
        }

        if (path === '/api/v1/browser/scans' && init?.method === 'POST') {
          posts.push(JSON.parse(String(init.body)));
          throw new TypeError('response lost after acceptance');
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    mount('/scans/new', true);
    const card = await waitFor(pinnedButton);
    await screen.findByRole('radio', { name: 'Поиск секретов' }, { timeout: 3500 });
    fireEvent.click(card);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await launchScan();
    await waitFor(() => expect(posts).toHaveLength(1));
    await waitFor(() =>
      expect(notify).toHaveBeenLastCalledWith('Запуск не подтверждён.', { id: 'scan-launch' }),
    );
    expect(eligibilityRequests).toBe(1);
    ready = false;
    now += 5001;
    fireEvent(window, new Event('focus'));
    const retry = await screen.findByRole(
      'button',
      { name: 'Повторить проверку доступности' },
      { timeout: 3500 },
    );
    expect(eligibilityRequests).toBe(2);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    fireEvent.click(retry);
    await waitFor(() => expect(eligibilityRequests).toBe(3));
    await waitFor(() =>
      expect(retry).toHaveAccessibleDescription(/Сканер недоступен.*запрос запуска не отправлен/i),
    );
    expect(posts).toHaveLength(1);
    ready = true;
    fireEvent.click(retry);
    await screen.findByText(/Доступность подтверждена.*запрос запуска не отправлен/i);
    expect(eligibilityRequests).toBe(4);
    expect(posts).toHaveLength(1);
    await launchScan();
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toEqual(posts[0]);
    expect(eligibilityRequests).toBe(5);
    expect(posts[0]).toMatchObject({ imageReference: reference, checks: ['secret'] });
  }, 15000);

  for (const change of ['checks', 'target', 'checks-back', 'target-back', 'subject', 'unmount'] as const) {
    it(
      change.startsWith('target')
        ? `locks ${change} interaction during pending submit and preserves its accepted receipt`
        : `cancels pending submit after stale ${change}, even if eligibility later succeeds`,
      async () => {
        const posts: Array<{ imageReference: string; checks: string[]; idempotencyKey: string }> = [];
        let holdNext = false;
        let now = Date.now();
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        let finish!: (value: ReturnType<typeof json>) => void;
        vi.stubGlobal(
          'fetch',
          vi.fn(async (path: string, init?: RequestInit) => {
            if (path === '/api/v1/auth/me') {
              return json({ id: 'alice', email: 'alice@example.com' });
            }

            if (path.endsWith('/images/eligibility')) {
              if (holdNext) {
                holdNext = false;

                return new Promise<ReturnType<typeof json>>((resolve) => {
                  finish = resolve;
                });
              }

              return json(eligibility());
            }

            if (path === '/api/v1/browser/scans' && init?.method === 'POST') {
              posts.push(JSON.parse(String(init.body)));

              return json({ scanId: id });
            }

            if (path.endsWith('/results?limit=50')) {
              return json({ findings: [], nextCursor: null, coverage: null });
            }

            return json({ scanId: id, state: 'queued', result: null });
          }),
        );
        const client = mount('/scans/new', true);
        const card = await waitFor(pinnedButton);
        await screen.findByRole('radio', { name: 'Поиск секретов' }, { timeout: 3500 });
        fireEvent.click(card);
        expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();

        if (change.startsWith('target')) {
          fireEvent.click(screen.getByText('Тестовые образы', { selector: 'summary' }));
        }

        now += 30_001;
        holdNext = true;
        fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
        await waitFor(() => expect(finish).toBeTypeOf('function'));

        if (change.startsWith('checks')) {
          fireEvent.click(screen.getByRole('radio', { name: 'Состав пакетов (SBOM)' }));

          if (change === 'checks-back') {
            fireEvent.click(screen.getByRole('radio', { name: 'Поиск секретов' }));
          }
        } else if (change.startsWith('target')) {
          const alternative = screen.getByRole('button', { name: /Node 18.17.1/ });
          expect(alternative.matches(':disabled')).toBe(true);
          expect(card.matches(':disabled')).toBe(true);
          fireEvent.click(alternative);

          if (change === 'target-back') {
            fireEvent.click(card);
          }
        } else if (change === 'subject') {
          act(() => {
            transitionScanSession('bob', client);
            client.setQueryData(['demo-auth', 'me'], { id: 'bob', email: 'bob@example.com' });
          });
        } else {
          cleanup();
        }

        expect(posts).toHaveLength(0);
        await act(async () => finish(json(eligibility())));

        if (change.startsWith('target')) {
          await waitFor(() => expect(posts).toHaveLength(1));
          expect(posts[0]).toMatchObject({ imageReference: reference, checks: ['secret'] });
          expect(await screen.findByRole('heading', { level: 1, name: 'Ход проверки' })).toBeTruthy();
          expect(posts).toHaveLength(1);

          return;
        }

        expect(posts).toHaveLength(0);

        if (change === 'subject' || change === 'unmount') {
          return;
        }

        await waitFor(
          () =>
            expect(screen.getByRole('button', { name: 'Запустить проверку' }).hasAttribute('disabled')).toBe(
              false,
            ),
          { timeout: 3500 },
        );
        fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
        await waitFor(() => expect(posts).toHaveLength(1));
        expect(posts[0]).toMatchObject({
          imageReference: reference,
          checks: change.startsWith('checks') && change !== 'checks-back' ? ['sbom'] : ['secret'],
        });
        expect(await screen.findByRole('heading', { level: 1, name: 'Ход проверки' })).toBeTruthy();
      },
      15000,
    );
  }
  it('TASK35 rate wait spans checks, keeps selection and never automatically launches or polls eligibility', async () => {
    let reads = 0,
      posts = 0,
      now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.endsWith('/images/eligibility')) {
          if (++reads === 2 || reads === 4) {
            return {
              ok: false,
              status: 429,
              headers: new Headers({ 'Retry-After': '5' }),
              json: async () => ({
                errorCode: 'IMAGE_SEARCH_RATE_LIMITED',
                limitReason: 'rate',
                retryAfterSeconds: 5,
              }),
            };
          }

          return json({ ...eligibility(), allowedCheckSets: sets });
        }

        if (init?.method === 'POST') {
          posts++;
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    const client = mount('/scans/new', true);
    const card = await waitFor(pinnedButton);
    await screen.findByRole('radio', { name: 'Поиск секретов' }, { timeout: 3500 });
    fireEvent.click(card);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    now += 30_001;
    fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Ожидание сервера' })).toHaveTextContent(
        'Слишком много запросов на проверку доступности.',
      ),
    );
    expect(posts).toBe(0);
    expect(reads).toBe(2);
    expect((screen.getByLabelText('Адрес образа в Docker Hub') as HTMLInputElement).value).toBe(reference);
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    fireEvent.click(screen.getByRole('radio', { name: 'Состав пакетов (SBOM)' }));
    fireEvent(window, new Event('focus'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    });
    expect(reads).toBe(2);
    expect(posts).toBe(0);
    now += 5001;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1050));
    });
    expect(reads).toBe(2); // Expiry is not an automatic request.
    fireEvent(window, new Event('focus'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    expect(reads).toBe(2); // Returning to the tab is not consent to retry.
    const retry = screen.getByRole('button', { name: 'Повторить проверку доступности' });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);
    await waitFor(() => expect(reads).toBe(3));
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Ожидание сервера' })).toBeNull());
    expect((screen.getByRole('radio', { name: 'Состав пакетов (SBOM)' }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect(posts).toBe(0);
    now += 5001;
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(reads).toBe(4), { timeout: 3500 });
    expect(screen.getByRole('status', { name: 'Ожидание сервера' })).toBeTruthy();
    act(() => {
      transitionScanSession('bob', client);
      client.setQueryData(['demo-auth', 'me'], { id: 'bob', email: 'bob@example.com' });
    });
    await waitFor(() => expect(sessionStorage.getItem('scan-target-v1:alice')).toBeNull());
    expect(screen.queryByRole('status', { name: 'Ожидание сервера' })).toBeNull();
    expect(screen.queryByText(/Лимит частоты проверки допуска:/)).toBeNull();
    expect(screen.queryByText(/Выбранная цель \(сохраняется отдельно/)).toBeNull();
  }, 20000);
  for (const status of [401, 403]) {
    it(`TASK35 auth ${status} requires explicit recheck and launch with a new eligibility check`, async () => {
      const user = userEvent.setup();
      const notify = vi.spyOn(toast, 'error');
      const posts: unknown[] = [];
      let reads = 0,
        authReads = 0,
        now = Date.now();
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string, init?: RequestInit) => {
          if (path === '/api/v1/auth/me') {
            authReads++;

            return json({ id: 'alice', email: 'alice@example.com' });
          }

          if (path.endsWith('/images/eligibility')) {
            return ++reads === 1 ? { ok: false, status } : json(eligibility());
          }

          if (path === '/api/v1/browser/scans' && init?.method === 'POST') {
            posts.push(JSON.parse(String(init.body)));

            return json({ scanId: id });
          }

          return json({ scanId: id, state: 'queued', result: null });
        }),
      );
      mount('/scans/new', true);
      await waitFor(
        () =>
          expect(notify).toHaveBeenCalledWith(
            status === 401 ? 'Не удалось подтвердить доступ к сканированию.' : 'Нет доступа к сканированию.',
            expect.any(Object),
          ),
        { timeout: 3500 },
      );
      expect(authReads).toBe(status === 401 ? 2 : 1);
      now += 60_001;
      fireEvent(window, new Event('focus'));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 180));
      });
      expect(reads).toBe(1);
      expect(posts).toHaveLength(0);
      expect(screen.queryByRole('status', { name: 'Ожидание сервера' })).toBeNull();
      expect(screen.queryByText(/можно повторить вручную|повтор пока недоступен/)).toBeNull();
      expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
      const retry = screen.getByRole('button', { name: 'Повторить проверку доступности' });
      expect(retry).toBeEnabled();
      retry.focus();
      await user.keyboard('{Enter}');
      await waitFor(() => expect(reads).toBe(2));
      expect(posts).toHaveLength(0);
      const launch = await screen.findByRole('button', { name: 'Запустить проверку' }, { timeout: 3500 });
      expect(launch).toBeEnabled();
      launch.focus();
      await user.keyboard('{Enter}');
      await waitFor(() =>
        expect(posts).toEqual([
          {
            imageReference: reference,
            checks: ['secret'],
            scope: 'image',
            idempotencyKey: expect.any(String),
          },
        ]),
      );
      expect(reads).toBe(2);
    }, 12000);
  }
  it('TASK35 admission wait blocks repeat POST until manual retry, without eligibility polling', async () => {
    const posts: unknown[] = [];
    let reads = 0,
      now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.endsWith('/images/eligibility')) {
          reads++;

          return json(eligibility());
        }

        if (init?.method === 'POST') {
          posts.push(JSON.parse(String(init.body)));

          return {
            ok: false,
            status: 429,
            headers: new Headers({ 'Retry-After': '60' }),
            json: async () => ({ errorCode: 'SCAN_CAPACITY', retryAfterSeconds: 60 }),
          };
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    mount('/scans/new', true);
    const card = await waitFor(pinnedButton);
    await screen.findByRole('radio', { name: 'Поиск секретов' }, { timeout: 3500 });
    fireEvent.click(card);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    const submit = screen.getByRole('button', { name: 'Запустить проверку' });
    await launchScan();
    expect(await screen.findByText(/Повтор через \d+ с\./)).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Ожидание сервера' })).toHaveTextContent('Скан не создан.');
    expect(submit.hasAttribute('disabled')).toBe(true);
    fireEvent.click(submit);
    expect(posts).toHaveLength(1);
    expect(reads).toBe(1);
    now += 60_001;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1050));
    });
    expect(posts).toHaveLength(1);
    expect(reads).toBe(1);
    await waitFor(() => expect(submit.hasAttribute('disabled')).toBe(false));
    expect(
      screen.getByText('Скан не создан. Достигнут лимит запуска сканов. Можно повторить вручную.'),
    ).toBeVisible();
    fireEvent.click(submit);
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toEqual(posts[0]);
    expect(reads).toBe(2);
  }, 15000);

  it('an expired preview is checked again and a negative result blocks the create request', async () => {
    let reads = 0,
      posts = 0,
      now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.endsWith('/images/eligibility')) {
          return json(eligibility(++reads === 1));
        }

        if (init?.method === 'POST') {
          posts++;
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    mount('/scans/new', true);
    const card = await waitFor(pinnedButton);
    await screen.findByRole('radio', { name: 'Поиск секретов' }, { timeout: 3500 });
    fireEvent.click(card);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    now += 30_001;
    await launchScan();
    const retry = await screen.findByRole(
      'button',
      { name: 'Повторить проверку доступности' },
      { timeout: 3500 },
    );
    expect(retry).toHaveAccessibleDescription(/Сканер недоступен.*запрос запуска не отправлен/i);
    expect(reads).toBe(2);
    expect(posts).toBe(0);
  }, 10000);

  for (const change of ['checks', 'subject'] as const) {
    it(`ignores stale eligibility after ${change}`, async () => {
      sessionStorage.setItem('scan-target-v1:alice', reference);
      let finish!: (value: ReturnType<typeof json>) => void;
      let reads = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) => {
          if (path === '/api/v1/auth/me') {
            return json({ id: 'alice', email: 'alice@example.com' });
          }

          if (path.endsWith('/images/eligibility')) {
            if (++reads === 1) {
              return json(eligibility());
            }

            return new Promise<ReturnType<typeof json>>((resolve) => {
              finish = resolve;
            });
          }

          return json({ scans: [], nextCursor: null });
        }),
      );
      const client = mount('/scans/new', true);
      await screen.findByRole('radio', { name: 'Состав пакетов (SBOM)' }, { timeout: 3500 });
      fireEvent.click(screen.getByRole('radio', { name: 'Состав пакетов (SBOM)' }));
      await waitFor(() => expect(finish).toBeTypeOf('function'), { timeout: 3500 });

      if (change === 'checks') {
        fireEvent.click(screen.getByRole('radio', { name: 'Уязвимости' }));
      } else {
        act(() => {
          transitionScanSession('bob', client);
          client.setQueryData(['demo-auth', 'me'], { id: 'bob', email: 'bob@example.com' });
        });
        await waitFor(() => expect(sessionStorage.getItem('scan-target-v1:alice')).toBeNull());
      }

      await act(async () => finish(json(eligibility())));

      if (change === 'checks') {
        expect(screen.getByRole('button', { name: 'Проверка доступности…' }).hasAttribute('disabled')).toBe(
          true,
        );
      } else {
        expect(sessionStorage.getItem('scan-target-v1:alice')).toBeNull();
      }
    }, 12000);
  }
});

describe('cookie-session live scans', () => {
  for (const action of [
    'keep',
    'search',
    'manual',
    'checks',
    'moved-then-body',
    'tab',
    'unowned',
    'pointer',
  ] as const) {
    it(`surviving pagination keeps focus unless the user moves: ${action}`, async () => {
      const user = userEvent.setup();
      const item = {
        label: 'Alpine · focused',
        reference: 'registry-1.docker.io/library/alpine:focused',
        scannable: true,
      };
      let finish!: (value: ReturnType<typeof json>) => void;
      let requests = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) => {
          if (path === '/api/v1/auth/me') {
            return json({ id: 'alice', email: 'alice@example.com' });
          }

          if (++requests === 1) {
            return json(imagePage([item], 'a'.repeat(48)));
          }

          return new Promise<ReturnType<typeof json>>((resolve) => {
            finish = resolve;
          });
        }),
      );
      mount('/scans/new');
      const search = await tagSearch();
      fireEvent.change(search, { target: { value: 'focused' } });
      const target = await screen.findByRole('option', { name: 'focused' });
      fireEvent.click(target);
      const confirmation = screen.getByRole('button', { name: 'Ограничения проверки' });
      const more = screen.getByRole('button', { name: 'Показать ещё' });

      if (action === 'unowned') {
        search.focus();
        fireEvent.click(more);
      } else if (action === 'pointer') {
        await user.click(more);
      } else {
        more.focus();
        await user.keyboard('{Enter}');
      }

      await waitFor(() => expect(more).toHaveAttribute('aria-disabled', 'true'));
      await waitFor(() => expect(requests).toBe(2));
      expect(document.activeElement).toBe(action === 'unowned' ? search : more);
      fireEvent.click(more);
      expect(requests).toBe(2);

      if (action === 'search') {
        search.focus();
      }

      if (action === 'manual') {
        screen.getByText('Указать адрес вручную', { selector: 'summary' }).focus();
      }

      if (action === 'checks') {
        confirmation.focus();
      }

      if (action === 'moved-then-body') {
        search.focus();
        search.blur();
      }

      if (action === 'tab') {
        await user.keyboard('{Tab}');
        (document.activeElement as HTMLElement).blur();
      }

      const expected = document.activeElement;
      await act(async () => finish(json({ ...imagePage([], 'b'.repeat(48), 2), loaded: 1 })));
      expect(more).not.toHaveAttribute('aria-disabled');
      expect(document.activeElement).toBe(expected);
      expect(search).toHaveValue('focused');
      expect(confirmation).toBeVisible();
      expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    });
  }

  for (const outcome of ['success', 'failure'] as const) {
    for (const change of ['query', 'sign-out', 'subject', 'session', 'unmount'] as const) {
      it(`does not restore stale pagination focus after ${change}: ${outcome}`, async () => {
        const user = userEvent.setup();
        let finish!: (value: ReturnType<typeof json>) => void;
        vi.stubGlobal(
          'fetch',
          vi.fn(async (path: string) => {
            if (path === '/api/v1/auth/me') {
              return json({ id: 'alice', email: 'alice@example.com' });
            }

            if (path.includes('&cursor=')) {
              return new Promise<ReturnType<typeof json>>((resolve) => {
                finish = resolve;
              });
            }

            return json(imagePage([], 'a'.repeat(48)));
          }),
        );
        const client = mount('/scans/new');
        const search = await tagSearch();
        fireEvent.change(search, { target: { value: 'old' } });
        const more = await screen.findByRole('button', { name: 'Показать ещё' });
        more.focus();
        await user.keyboard('{Enter}');
        await waitFor(() => expect(more).toHaveAttribute('aria-disabled', 'true'));
        await waitFor(() => expect(finish).toBeTypeOf('function'));
        const focus = vi.spyOn(more, 'focus');

        if (change === 'query') {
          search.focus();
          fireEvent.change(search, { target: { value: '' } });
        } else if (change === 'unmount') {
          cleanup();
        } else {
          transitionScanSession(
            change === 'sign-out' ? null : change === 'session' ? 'alice' : 'bob',
            client,
            change === 'session',
          );
        }

        await act(async () =>
          finish(
            outcome === 'success'
              ? json(imagePage([], 'b'.repeat(48), 2))
              : { ok: false, status: 503, json: async () => ({ errorCode: 'IMAGE_SEARCH_UNAVAILABLE' }) },
          ),
        );
        expect(focus).not.toHaveBeenCalled();
        focus.mockRestore();
      });
    }
  }
  for (const status of [410, 503]) {
    it(`distinguishes ${status}, retires cursor, restarts without losing scan intent or loaded results`, async () => {
      const notify = vi.spyOn(toast, 'error');
      const user = userEvent.setup();
      const item = {
        label: 'Alpine · retained',
        reference: 'registry-1.docker.io/library/alpine:retained',
        scannable: true,
      };
      let finishRestart!: (value: ReturnType<typeof json>) => void;
      const restart = new Promise<ReturnType<typeof json>>((resolve) => {
        finishRestart = resolve;
      });
      const requests: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) => {
          if (path === '/api/v1/auth/me') {
            return json({ id: 'alice', email: 'alice@example.com' });
          }

          requests.push(path);

          if (requests.length === 1) {
            return json(imagePage([item], 'a'.repeat(48)));
          }

          if (requests.length === 2) {
            return {
              ok: false,
              status,
              json: async () => ({
                errorCode: status === 410 ? 'IMAGE_SEARCH_EXPIRED' : 'IMAGE_SEARCH_UNAVAILABLE',
              }),
            };
          }

          return restart;
        }),
      );
      mount('/scans/new');
      fireEvent.change(await tagSearch(), { target: { value: 'retained' } });
      fireEvent.click(await screen.findByRole('option', { name: 'retained' }));
      expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
      const more = screen.getByRole('button', { name: 'Показать ещё' });
      more.focus();
      await user.keyboard('{Enter}');
      const retry = await screen.findByRole('button', { name: 'Начать новый поиск' });
      expect(notify).toHaveBeenCalledWith(
        status === 410 ? 'Срок поиска истёк.' : 'Не удалось загрузить продолжение каталога.',
        expect.any(Object),
      );
      expect(screen.getByLabelText('Состояние поиска Docker Hub')).toBeEmptyDOMElement();
      expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
      expect(document.activeElement).toBe(retry);
      expect(screen.getByRole('option', { name: 'retained' }).getAttribute('aria-selected')).toBe('true');
      expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
      await user.keyboard('{Enter}');
      await waitFor(() => expect(requests).toHaveLength(3));
      expect(retry).toHaveAttribute('aria-disabled', 'true');
      expect(retry).toHaveFocus();
      const firstUrl = new URL(requests[0], 'http://localhost');
      const restartUrl = new URL(requests[2], 'http://localhost');
      expect(restartUrl.searchParams.has('cursor')).toBe(false);
      expect(restartUrl.searchParams.get('generation')).not.toBe(firstUrl.searchParams.get('generation'));
      expect(screen.getByRole('option', { name: 'retained' })).toBeTruthy();
      expect(screen.getByText('Загружаем теги…')).toBeTruthy();
      await act(async () => finishRestart(json(imagePage([]))));
      expect(screen.getByRole('option', { name: 'retained' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByText('registry-1.docker.io/library/alpine:retained')).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Версия образа (тег)' }));
    });
  }

  for (const quota of [false, true]) {
    for (const movedFocus of [false, true]) {
      it(`terminal pagination: quota=${quota}, movedFocus=${movedFocus}`, async () => {
        const user = userEvent.setup();
        const item = {
          label: 'Alpine · focus',
          reference: 'registry-1.docker.io/library/alpine:focus',
          scannable: true,
        };
        let finish!: (value: ReturnType<typeof json>) => void;
        let pageCalls = 0;
        vi.stubGlobal(
          'fetch',
          vi.fn(async (path: string) => {
            if (path === '/api/v1/auth/me') {
              return json({ id: 'alice', email: 'alice@example.com' });
            }

            pageCalls++;

            if (pageCalls === 1) {
              return json(imagePage([item], 'a'.repeat(48)));
            }

            if (quota && pageCalls < 5) {
              return json({ ...imagePage([], String(pageCalls).repeat(48), pageCalls), loaded: 1 });
            }

            return new Promise<ReturnType<typeof json>>((resolve) => {
              finish = resolve;
            });
          }),
        );
        mount('/scans/new');
        const search = await tagSearch();
        fireEvent.change(search, { target: { value: 'focus' } });
        await screen.findByRole('option', { name: 'focus' });

        if (quota) {
          for (let page = 2; page <= 4; page++) {
            const more = screen.getByRole('button', { name: 'Показать ещё' });
            more.focus();
            await user.keyboard('{Enter}');
            await waitFor(() => expect(pageCalls).toBe(page));
            await waitFor(() => expect(more).not.toHaveAttribute('aria-disabled'));
            expect(document.activeElement).toBe(more);
          }
        }

        const more = screen.getByRole('button', { name: 'Показать ещё' });
        more.focus();
        await user.keyboard('{Enter}');
        await waitFor(() => expect(pageCalls).toBe(quota ? 5 : 2));

        if (movedFocus) {
          search.focus();
        }

        await act(async () =>
          finish(
            json({
              ...imagePage([], null, quota ? 5 : 2),
              loaded: 1,
              state: quota ? 'quota-exhausted' : 'terminal',
            }),
          ),
        );
        expect(document.activeElement).toBe(
          movedFocus || !quota ? search : screen.getByRole('status', { name: 'Состояние поиска Docker Hub' }),
        );
        expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
      });
    }
  }

  for (const lateFailure of [false, true]) {
    it(`ignores ${lateFailure ? 'failure' : 'success'} from a restarted generation after another query`, async () => {
      let resolveRestart!: (value: ReturnType<typeof json>) => void;
      let rejectRestart!: (error: Error) => void;
      const pending = new Promise<ReturnType<typeof json>>((resolve, reject) => {
        resolveRestart = resolve;
        rejectRestart = reject;
      });
      let calls = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) => {
          if (path === '/api/v1/auth/me') {
            return json({ id: 'alice', email: 'alice@example.com' });
          }

          if (path.includes('q=new')) {
            return json(
              imagePage(
                [
                  {
                    label: 'new-discovery',
                    reference: 'registry-1.docker.io/library/alpine:new-result',
                    scannable: true,
                  },
                ],
                'b'.repeat(48),
              ),
            );
          }

          if (++calls === 1) {
            return { ok: false, status: 410, json: async () => ({ errorCode: 'IMAGE_SEARCH_EXPIRED' }) };
          }

          return pending;
        }),
      );
      mount('/scans/new');
      const search = await tagSearch();
      fireEvent.change(search, { target: { value: 'old' } });
      fireEvent.click(await screen.findByRole('button', { name: 'Начать новый поиск' }));
      await waitFor(() => expect(calls).toBe(2));
      fireEvent.change(search, { target: { value: 'new' } });
      expect(await screen.findByRole('option', { name: 'new-result' })).toBeTruthy();
      search.focus();
      await act(async () => {
        if (lateFailure) {
          rejectRestart(Error('late restart'));
        } else {
          resolveRestart(json(imagePage([])));
        }
      });
      expect(screen.getByRole('option', { name: 'new-result' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Показать ещё' }).hasAttribute('disabled')).toBe(false);
      expect(screen.queryByRole('button', { name: 'Начать новый поиск' })).toBeNull();
      expect(document.activeElement).toBe(search);
    });
  }

  it('retries initial failure with a fresh generation', async () => {
    const requests: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        requests.push(path);

        return requests.length === 1
          ? { ok: false, status: 503, json: async () => ({ errorCode: 'IMAGE_SEARCH_UNAVAILABLE' }) }
          : json(imagePage([]));
      }),
    );
    mount('/scans/new');
    fireEvent.change(await tagSearch(), { target: { value: 'nginx' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Начать новый поиск' }));
    expect(await screen.findByRole('option', { name: 'nginx' })).toHaveAttribute('data-exact', 'true');
    expect(new URL(requests[0], 'http://localhost').searchParams.get('generation')).not.toBe(
      new URL(requests[1], 'http://localhost').searchParams.get('generation'),
    );
  });
  for (const lateFailure of [false, true]) {
    it(`ignores stale ${lateFailure ? 'failure' : 'success'} when abort is ignored`, async () => {
      const notify = vi.spyOn(toast, 'error');
      let resolveOld!: (value: ReturnType<typeof json>) => void;
      let rejectOld!: (reason: Error) => void;
      const pending = new Promise<ReturnType<typeof json>>((resolve, reject) => {
        resolveOld = resolve;
        rejectOld = reject;
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) => {
          if (path === '/api/v1/auth/me') {
            return json({ id: 'alice', email: 'alice@example.com' });
          }

          if (path.includes('q=old')) {
            return pending;
          }

          return json(
            imagePage(
              [
                {
                  label: 'new-result',
                  reference: 'registry-1.docker.io/library/alpine:new-result',
                  scannable: true,
                },
              ],
              'b'.repeat(48),
            ),
          );
        }),
      );
      mount('/scans/new');
      const search = await tagSearch();
      fireEvent.change(search, { target: { value: 'old' } });
      await waitFor(() =>
        expect(vi.mocked(fetch).mock.calls.some(([path]) => String(path).includes('q=old'))).toBe(true),
      );
      fireEvent.change(search, { target: { value: 'new' } });
      expect(await screen.findByRole('option', { name: 'new-result' })).toBeTruthy();
      await act(async () => {
        if (lateFailure) {
          rejectOld(Error('late'));
        } else {
          resolveOld(
            json(
              imagePage([
                {
                  label: 'old-result',
                  reference: 'registry-1.docker.io/library/alpine:old',
                  scannable: true,
                },
              ]),
            ),
          );
        }
      });
      expect(screen.queryByRole('option', { name: 'old' })).toBeNull();
      expect(screen.queryByText(/Каталог недоступен/)).toBeNull();
      expect(notify).not.toHaveBeenCalledWith('Каталог недоступен.', expect.any(Object));
      expect(screen.getByRole('button', { name: 'Показать ещё' }).hasAttribute('disabled')).toBe(false);
      fireEvent.change(search, { target: { value: '' } });
      expect(screen.queryByRole('option', { name: 'new-result' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
    });
  }

  for (const change of ['clear', 'invalid', 'unmount', 'sign-out', 'subject'] as const) {
    it(`ignores a pending response after ${change}`, async () => {
      let resolveOld!: (value: ReturnType<typeof json>) => void;
      const pending = new Promise<ReturnType<typeof json>>((resolve) => {
        resolveOld = resolve;
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) =>
          path === '/api/v1/auth/me' ? json({ id: 'alice', email: 'alice@example.com' }) : pending,
        ),
      );
      const client = mount('/scans/new');
      const search = await tagSearch();
      fireEvent.change(search, { target: { value: 'pending' } });
      await waitFor(() =>
        expect(vi.mocked(fetch).mock.calls.some(([path]) => String(path).includes('q=pending'))).toBe(true),
      );

      if (change === 'clear' || change === 'invalid') {
        fireEvent.change(search, { target: { value: change === 'clear' ? '' : 'https://evil.example' } });
      } else if (change === 'unmount') {
        cleanup();
      } else {
        transitionScanSession(change === 'sign-out' ? null : 'bob', client);
      }

      await act(async () =>
        resolveOld(
          json(
            imagePage(
              [
                {
                  label: 'stale-result',
                  reference: 'registry-1.docker.io/library/alpine:stale',
                  scannable: true,
                },
              ],
              'a'.repeat(48),
            ),
          ),
        ),
      );
      expect(screen.queryByRole('option', { name: 'stale' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
    });
  }

  it('merges explicit pages and an empty terminal page without losing selection or focus', async () => {
    const first = {
      label: 'Alpine · custom-one',
      reference: 'registry-1.docker.io/library/alpine:custom-one',
      scannable: true,
    };
    const second = {
      label: 'Alpine · custom-two',
      reference: 'registry-1.docker.io/library/alpine:custom-two',
      scannable: true,
    };
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        calls++;

        if (calls === 1) {
          return json(imagePage([first], 'a'.repeat(48)));
        }

        if (calls === 2) {
          return json({ ...imagePage([first, second], 'b'.repeat(48), 2), loaded: 2 });
        }

        return json({ ...imagePage([], null, 3), loaded: 2 });
      }),
    );
    mount('/scans/new');
    const search = await tagSearch();
    fireEvent.change(search, { target: { value: 'custom' } });
    const selected = await screen.findByRole('option', { name: 'custom-one' });
    fireEvent.click(selected);
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(await screen.findByRole('option', { name: 'custom-two' })).toBeTruthy();
    expect(screen.getAllByRole('option', { name: 'custom-one' })).toHaveLength(1);
    expect(document.activeElement).toBe(search);
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull());
    expect(screen.getByRole('option', { name: /custom-one/, selected: true })).toBeTruthy();
    expect(screen.queryByText(/Ничего не найдено/)).toBeNull();
    expect(calls).toBe(3);
  });

  it('pages explicitly, keeps selection and prior results on failure, rejects unknown eligibility', async () => {
    const notify = vi.spyOn(toast, 'error');
    const first = {
      label: 'Alpine · unique-tag',
      reference: 'registry-1.docker.io/library/alpine:unique-tag',
      scannable: true,
    };
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path.includes('&cursor=')) {
        return { ok: false, status: 503, json: async () => ({}) };
      }

      return json(imagePage([first], 'a'.repeat(48)));
    });
    vi.stubGlobal('fetch', fetchMock);
    mount('/scans/new');
    const search = await tagSearch();
    fireEvent.change(search, { target: { value: 'unique' } });
    fireEvent.click(await screen.findByRole('option', { name: 'unique-tag' }));
    expect(fetchMock.mock.calls.filter(([path]) => path.includes('/images')).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith('Не удалось загрузить продолжение каталога.', expect.any(Object)),
    );
    expect(screen.getByRole('option', { name: 'unique-tag' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('registry-1.docker.io/library/alpine:unique-tag')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'unknown' } });
    fetchMock.mockImplementation(async (path: string) =>
      path === '/api/v1/auth/me'
        ? json({ id: 'alice', email: 'alice@example.com' })
        : json({ ...imagePage([first]), items: [{ ...first, eligibility: 'unknown' }] }),
    );
    await waitFor(() => expect(notify).toHaveBeenCalledWith('Каталог недоступен.', expect.any(Object)));
    expect(screen.queryByRole('option', { name: 'unique-tag' })).toBeNull();
  });
  it('TASK35 GET access fence stops disconnected polling after session rejection', async () => {
    let reads = 0;
    vi.stubGlobal('EventSource', undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        reads++;

        return reads === 1
          ? json({ scanId: id, state: 'running', checks: ['sbom'], perCheck: { sbom: null }, result: null })
          : { ok: false, status: 401 };
      }),
    );
    mount(`/scans/${id}`);
    await screen.findByRole('progressbar');
    await waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument(), { timeout: 3000 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2100));
    });
    expect(reads).toBe(2);
  });

  it('TASK35 SSE bursts coalesce around a slow GET; stage/checks stay authoritative and terminal closes stream', async () => {
    let emit!: (type: string, data?: unknown) => void;
    const close = vi.fn();
    vi.stubGlobal(
      'EventSource',
      class {
        close = close;
        handlers = new Map<string, (event: MessageEvent) => void>();
        constructor() {
          emit = (type, data) =>
            this.handlers.get(type)?.(new MessageEvent(type, { data: JSON.stringify(data) }));
        }
        addEventListener(type: string, handler: (event: MessageEvent) => void) {
          this.handlers.set(type, handler);
        }
      },
    );
    let reads = 0;
    let finish!: (value: ReturnType<typeof json>) => void;
    const snapshot = (state = 'running') => ({
      scanId: id,
      state,
      checks: ['secret', 'sbom'],
      perCheck: { secret: null, sbom: null },
      result: null,
    });
    const statusUrl = `/api/v1/browser/scans/${id}`;
    const contextUrl = `${statusUrl}/llm/context`;
    const fetchMock = vi.fn(async (path: string, _init?: RequestInit) => {
      void _init;

      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path === `${statusUrl}/results?limit=50`) {
        return json({ findings: [], nextCursor: null, coverage: null });
      }

      if (path === contextUrl) {
        return new Response(JSON.stringify({ errorCode: 'LLM_REPORT_UNAVAILABLE' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (path !== statusUrl) {
        throw new Error(`Unexpected request: ${path}`);
      }

      if (++reads === 2) {
        return new Promise<ReturnType<typeof json>>((resolve) => {
          finish = resolve;
        });
      }

      return json(snapshot(reads >= 3 ? 'completed' : 'running'));
    });
    vi.stubGlobal('fetch', fetchMock);
    mount(`/scans/${id}`);
    await waitFor(() => expect(emit).toBeTypeOf('function'));
    fireEvent.click(screen.getByRole('button', { name: 'Данные проверки' }));
    const facts = screen.getByRole('dialog', { name: 'Данные проверки' });
    expect(within(facts).getByText('Не указан', { selector: 'dd' })).toBeVisible();
    fireEvent.click(within(facts).getByRole('button', { name: 'Закрыть' }));
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
    const pending = screen.getByRole('list', { name: 'Проверки без подтверждённого результата' });
    expect(pending.textContent).not.toContain('Пропущено');
    expect(pending.textContent).toContain('Поиск секретов: ожидаем результат');
    expect(pending.textContent).toContain('Состав пакетов (SBOM): ожидаем результат');
    expect(pending.textContent).not.toContain('текущий этап указан сервером выше');
    act(() => {
      emit('open');
      for (let index = 0; index < 20; index++) {
        emit('scan', { scanId: id, state: 'completed', percent: null });
      }
    });
    expect(screen.queryByRole('status', { name: 'Состояние realtime' })).toBeNull();
    await waitFor(() => expect(finish).toBeTypeOf('function'), { timeout: 2000 });
    act(() => {
      for (let index = 0; index < 20; index++) {
        emit('scan', { scanId: id, state: 'completed', percent: null });
      }
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    expect(reads).toBe(2);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
    // SSE terminal hints cannot authorize summary availability before a confirmed GET snapshot.
    expect(fetchMock.mock.calls.filter(([path]) => path === contextUrl)).toHaveLength(0);
    expect(
      fetchMock.mock.calls.filter(
        ([path, init]) => path === `${statusUrl}/llm/summary` && init?.method === 'POST',
      ),
    ).toHaveLength(0);
    act(() => emit('error'));
    expect(screen.queryByRole('status', { name: 'Состояние realtime' })).toBeNull();
    act(() => emit('open'));
    await act(async () => finish(json(snapshot())));
    await waitFor(() => expect(close).toHaveBeenCalled(), { timeout: 2000 });
    expect(reads).toBe(3);
    expect(fetchMock.mock.calls.filter(([path]) => path === statusUrl)).toHaveLength(3);
    // Confirmed completion permits one passive availability read, never generation intent.
    await waitFor(() => expect(fetchMock.mock.calls.filter(([path]) => path === contextUrl)).toHaveLength(1));
    expect(
      fetchMock.mock.calls.filter(
        ([path, init]) => path === `${statusUrl}/llm/summary` && init?.method === 'POST',
      ),
    ).toHaveLength(0);
    const terminal = screen.getByText('Ход проверки', { selector: 'summary' });
    expect(terminal.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(terminal);
    expect(terminal.closest('details')).toHaveAttribute('open');
    expect(screen.queryByRole('status', { name: 'Состояние realtime' })).toBeNull();
    expect(fetchMock.mock.calls.some(([path]) => path.includes('eligibility'))).toBe(false);
  });

  it('uses SSE only as a hint for a fresh GET and closes after terminal snapshot', async () => {
    const streams: Array<{
      path: string;
      close: ReturnType<typeof vi.fn>;
      emit: (type: string, data?: unknown) => void;
    }> = [];
    vi.stubGlobal(
      'EventSource',
      class {
        close = vi.fn();
        handlers = new Map<string, (event: MessageEvent) => void>();
        constructor(public path: string) {
          streams.push({
            path,
            close: this.close,
            emit: (type, data) =>
              this.handlers.get(type)?.(new MessageEvent(type, { data: JSON.stringify(data) })),
          });
        }
        addEventListener(type: string, handler: (event: MessageEvent) => void) {
          this.handlers.set(type, handler);
        }
      },
    );
    let state = 'running';
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path.endsWith('/results?limit=50')) {
        return json({ findings: [], nextCursor: null, coverage: null });
      }

      return json({ scanId: id, state, result: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = mount(`/scans/${id}`);
    await waitFor(() => expect(streams).toHaveLength(1));
    expect(streams[0].path).toBe(`/api/v1/browser/scans/${id}/events`);
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['demo-auth', 'me'] });
    });
    expect(streams).toHaveLength(1);
    expect(streams[0].close).not.toHaveBeenCalled();
    const before = fetchMock.mock.calls.filter(([path]) => path === `/api/v1/browser/scans/${id}`).length;
    state = 'completed';
    act(() => streams[0].emit('scan', { scanId: id, state: 'completed', percent: null }));
    await waitFor(
      () =>
        expect(
          fetchMock.mock.calls.filter(([path]) => path === `/api/v1/browser/scans/${id}`).length,
        ).toBeGreaterThan(before),
      { timeout: 2000 },
    );
    await waitFor(() => expect(streams[0].close).toHaveBeenCalled());
    expect(screen.getAllByText('Завершён').length).toBeGreaterThan(0);
  });
  it('does not request scans or display fixtures for anonymous users', async () => {
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      void path;
      void options;

      return { status: 401, ok: false };
    });
    vi.stubGlobal('fetch', fetchMock);
    mount('/scans');
    expect(await screen.findByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/v1/auth/me']);
    expect(screen.queryByText(/library\/alpine:latest \(демо\)/)).toBeNull();
  });

  it('explains a 403 scan permission separately from a valid login', async () => {
    const reportError = vi.spyOn(toast, 'error');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) =>
        path === '/api/v1/auth/me'
          ? json({ id: 'alice', email: 'alice@example.com' })
          : { ok: false, status: 403 },
      ),
    );
    mount('/scans');
    await waitFor(() =>
      expect(reportError).toHaveBeenCalledWith('Нет доступа к проверкам', expect.anything()),
    );
    expect(screen.queryByRole('heading', { name: 'Вход', level: 1 })).not.toBeInTheDocument();
  });

  it('loads authorized list, detail and results without a token or SSE/cancel', async () => {
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      void options;

      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path.startsWith('/api/v1/browser/scans?')) {
        return json({ scans: [row], nextCursor: null });
      }

      if (path.includes('/results?')) {
        return json(
          reportPage(path, {
            findings: [],
            nextCursor: null,
            coverage: {
              findingCount: 0,
              check: 'secret',
              coverage: 'image',
              outcome: 'checked',
              errorCode: null,
              scannerVersion: null,
            },
          }),
        );
      }

      return json({
        scanId: id,
        state: 'completed',
        digest,
        platform: 'linux/amd64',
        result: {
          findingCount: 0,
          check: 'secret',
          coverage: 'image',
          outcome: 'checked',
          errorCode: null,
          scannerVersion: null,
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = mount('/scans');
    expect(await screen.findByText('private/alpine')).toBeTruthy();
    expect(
      screen
        .getAllByRole('link', { name: /Новая проверка/ })
        .some((link) => link.getAttribute('href') === '/scans/new'),
    ).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain('Authorization');
    expect(fetchMock.mock.calls.every(([, options]) => options?.credentials === 'same-origin')).toBe(true);
    cleanup();
    client.clear();
    mount(`/scans/${id}`);
    expect(await screen.findByText('Совпадений во всём отчёте Возможные секреты: 0')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Отменить скан' })).toBeNull();
    expect(screen.queryByText('Отмена недоступна в текущем состоянии.')).toBeNull();
    expect(
      fetchMock.mock.calls.some(
        ([path]) => path === `/api/v1/browser/scans/${id}/results?view=report-v1&limit=25&sort=ruleId%3Aasc`,
      ),
    ).toBe(true);
  });

  it('lets users inspect remote repositories and tags without treating discovery as launch authority', async () => {
    const reference = 'registry-1.docker.io/library/nginx:latest';
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path.endsWith('/images/eligibility')) {
        return json({
          imageReference: reference,
          eligible: false,
          eligibility: 'unsupported',
          allowedCheckSets: [],
          reason: 'UNSUPPORTED_SCAN',
        });
      }

      const url = new URL(path, window.location.origin);

      if (url.pathname.endsWith('/images')) {
        const page = imagePage([{ label: 'nginx', reference, scannable: false }]);

        return json({
          ...page,
          items: page.items.map((item) => ({
            ...item,
            kind: url.searchParams.has('repository') ? 'tag' : 'repository',
            tagConfirmed: url.searchParams.has('repository'),
          })),
        });
      }

      throw new Error(`Unexpected discovery request: ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    mount('/scans/new', true);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Репозиторий Docker Hub' }), {
      target: { value: 'nginx' },
    });
    fireEvent.click(await screen.findByRole('option', { name: 'library/nginx' }));
    expect(fetchMock.mock.calls.some(([path]) => path.endsWith('/images/eligibility'))).toBe(false);
    fireEvent.click(await screen.findByRole('option', { name: 'latest' }));
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    const unsupported = await screen.findByRole(
      'button',
      { name: 'Измените образ или набор проверок' },
      { timeout: 3500 },
    );
    expect(unsupported).toBeDisabled();
    fireEvent.click(unsupported);
    expect(fetchMock.mock.calls.filter(([path]) => path.endsWith('/images/eligibility'))).toHaveLength(1);
    expect(screen.getByText(reference)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([path]) => path === '/api/v1/browser/scans')).toBe(false);
  });

  for (const tag of ['3.16.9', '3.21.3']) {
    it(`submits server-discovered Alpine ${tag} outside presets, retaining selection after pagination failure`, async () => {
      const notify = vi.spyOn(toast, 'error');
      const reference = `registry-1.docker.io/library/alpine:${tag}`;
      const posts: Array<{
        imageReference: string;
        scope: string;
        checks: string[];
        idempotencyKey: string;
      }> = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string, init?: RequestInit) => {
          if (path === '/api/v1/auth/me') {
            return json({ id: 'alice', email: 'alice@example.com' });
          }

          if (path.includes('/images?')) {
            if (path.includes('cursor=')) {
              return { ok: false, status: 503 };
            }

            return json(
              imagePage([{ label: `Alpine · ${tag}`, reference, scannable: true }], 'a'.repeat(48)),
            );
          }

          if (path === '/api/v1/browser/scans' && init?.method === 'POST') {
            posts.push(JSON.parse(String(init.body)));

            return json({ scanId: id });
          }

          if (path.endsWith('/results?limit=50')) {
            return json({ findings: [], nextCursor: null, coverage: null });
          }

          return json({ scanId: id, state: 'queued', result: null });
        }),
      );
      mount('/scans/new');
      fireEvent.change(await tagSearch(), { target: { value: tag } });
      fireEvent.click(
        await screen.findByRole('option', { name: new RegExp(`${tag.replaceAll('.', '\\.')}`) }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
      await waitFor(() =>
        expect(notify).toHaveBeenCalledWith('Не удалось загрузить продолжение каталога.', expect.any(Object)),
      );
      expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
      await launchScan();
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toEqual({
        imageReference: reference,
        scope: 'image',
        checks: ['secret'],
        idempotencyKey: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        ),
      });
      expect(await screen.findByRole('heading', { level: 1, name: 'Ход проверки' })).toBeTruthy();
      expect(screen.getByTestId('scan-route-path').textContent).toBe(`/scans/${id}`);
    }, 12000);
  }

  it('selects the verified old Alpine digest without substituting a mutable tag', async () => {
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path === '/api/v1/browser/scans' && options?.method === 'POST') {
        return json({ scanId: id });
      }

      return json({ scanId: id, state: 'queued', result: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    mount('/scans/new');
    await screen.findByRole('form', { name: 'Параметры скана' });
    fireEvent.click(screen.getByText('Тестовые образы', { selector: 'summary' }));
    fireEvent.click(screen.getByRole('button', { name: /Alpine 3.16 · точная сборка/ }));
    expect(document.body.textContent).not.toContain('нашла 4 CVE');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Уязвимости.*Проверка по базе CVE$/ }));
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await launchScan();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([path, options]) => path === '/api/v1/browser/scans' && options?.method === 'POST',
        ),
      ).toBe(true),
    );
    const request = fetchMock.mock.calls.find(
      ([path, options]) => path === '/api/v1/browser/scans' && options?.method === 'POST',
    );
    expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({
      imageReference:
        'registry-1.docker.io/library/alpine@sha256:0db9d004361b106932f8c7632ae54d56e92c18281e2dd203127d77405020abf6',
      scope: 'image',
      checks: ['secret', 'vuln'],
    });
  }, 10000);
  it('submits confirmed scope once and navigates only after a validated receipt', async () => {
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path === '/api/v1/browser/scans' && options?.method === 'POST') {
        return json({
          scanId: id,
          statusUrl: `/api/v1/scans/${id}`,
          eventsUrl: `/api/v1/scans/${id}/events`,
        });
      }

      if (path.endsWith('/results?limit=50')) {
        return json({ findings: [], nextCursor: null, coverage: null });
      }

      return json({ scanId: id, state: 'queued', result: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    mount('/scans/new');
    const button = await screen.findByRole('button', { name: 'Запустить проверку' });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText('Адрес образа в Docker Hub')).toHaveProperty('value', '');
    await selectAlpine();
    expect(screen.getByRole('button', { name: 'Проверка доступности…' }).hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await launchScan();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([path, options]) => path === '/api/v1/browser/scans' && options?.method === 'POST',
        ),
      ).toBe(true),
    );
    const post = fetchMock.mock.calls.find(([path]) => path === '/api/v1/browser/scans');
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
      imageReference: 'registry-1.docker.io/library/alpine:3.21',
      scope: 'image',
      checks: ['secret'],
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Ход проверки' })).toBeTruthy();
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([path]) => path === `/api/v1/browser/scans/${id}`)).toBe(true),
    );
    expect(fetchMock.mock.calls.every(([path]) => !path.startsWith('/api/v1/scans'))).toBe(true);
  }, 10000);

  it('launches a selected SBOM check without requesting other results', async () => {
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path === '/api/v1/browser/scans' && options?.method === 'POST') {
        return json({ scanId: id });
      }

      return json({ scanId: id, state: 'queued', result: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    mount('/scans/new');
    await selectAlpine();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Возможные секретыПоиск ключей и паролей$/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /^Состав образаСписок пакетов и версий$/ }));
    expect(
      screen.getByRole('checkbox', { name: /^Уязвимости.*Проверка по базе CVE$/ }).hasAttribute('disabled'),
    ).toBe(false);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await launchScan();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([path, options]) => path === '/api/v1/browser/scans' && options?.method === 'POST',
        ),
      ).toBe(true),
    );
    const body = JSON.parse(
      String(fetchMock.mock.calls.find(([path]) => path === '/api/v1/browser/scans')?.[1]?.body),
    );
    expect(body).toMatchObject({ checks: ['sbom'], scope: 'image' });
    expect(typeof body.idempotencyKey).toBe('string');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ход проверки' })).toBeTruthy();
    expect(await screen.findAllByText('Неизвестно', { selector: 'dd' })).toHaveLength(4);
    expect(fetchMock.mock.calls.some(([path]) => path.includes('/sbom?') || path.includes('/results?'))).toBe(
      false,
    );
  }, 10000);
  it('submits all checks canonically and reports missing CVE DB as unavailable', async () => {
    const notify = vi.spyOn(toast, 'error');
    const posts: string[][] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, options?: RequestInit) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path === '/api/v1/browser/scans' && options?.method === 'POST') {
          posts.push(JSON.parse(String(options.body)).checks);

          return { ok: false, status: 503, json: async () => ({ errorCode: 'SCAN_UNAVAILABLE' }) };
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    mount('/scans/new');
    await selectAlpine();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Уязвимости.*Проверка по базе CVE$/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /^Состав образаСписок пакетов и версий$/ }));
    expect(screen.queryByRole('checkbox', { name: /Host|хост/i })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await launchScan();
    await waitFor(() => expect(posts).toEqual([['secret', 'sbom', 'vuln']]));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('Запуск не подтверждён.', { id: 'scan-launch' }));
    expect(screen.queryByText(/0 CVE/)).toBeNull();
  }, 10000);
  it('renders independent partial outcomes and paginates subject-scoped CVE findings', async () => {
    const secret = {
      check: 'secret',
      coverage: 'image',
      outcome: 'checked',
      findingCount: 0,
      scannerVersion: '0.69.3',
      errorCode: null,
    };
    const failedSbom = { check: 'sbom', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_TIMEOUT' };
    const checkedVuln = {
      check: 'vuln',
      coverage: 'image',
      outcome: 'checked',
      findingCount: 8,
      scannerVersion: '0.69.3',
      checkedAt: 'today',
    };
    const finding = (n: number) => ({
      findingId: `vuln-${n}`,
      cveId: `CVE-2026-${String(n).padStart(4, '0')}`,
      ecosystem: 'apk',
      packageName: 'busybox',
      installedVersion: '1',
      severity: 'HIGH',
      fixedVersion: null,
    });
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path.includes('/results?')) {
        return json(reportPage(path, { findings: [], nextCursor: null, coverage: secret }));
      }

      if (path.includes('/sbom?')) {
        return json(
          reportPage(path, {
            outcome: 'failed',
            coverage: 'image',
            reason: 'SCAN_TIMEOUT',
            errorCode: 'SCAN_TIMEOUT',
            components: [],
            nextCursor: null,
          }),
        );
      }

      if (path.includes('/vuln?')) {
        return json(
          reportPage(path, {
            outcome: 'checked',
            coverage: 'image',
            image: `registry-1.docker.io/library/alpine@${digest}`,
            platform: 'linux/amd64',
            findingCount: 8,
            scannerVersion: '0.69.3',
            checkedAt: 'today',
            findings: Array.from({ length: 8 }, (_, index) => finding(index + 1)),
            nextCursor: null,
          }),
        );
      }

      return json({
        scanId: id,
        state: 'partial',
        digest,
        platform: 'linux/amd64',
        checks: ['secret', 'sbom', 'vuln'],
        perCheck: { secret, sbom: failedSbom, vuln: checkedVuln },
        result: null,
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    mount(`/scans/${id}`);
    await expectCve('CVE-2026-0001');
    expect(screen.queryByRole('tablist', { name: 'Разделы отчёта' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Исходы проверок' })).toBeVisible();
    const sbom = screen.getByText('Пакеты образа (SBOM)', { selector: 'summary' });
    expect(sbom).toBeVisible();
    fireEvent.click(sbom);
    expect(await within(sbom.closest('details')!).findByText('Сбой · не проверено')).toBeVisible();
    expect(screen.getByText('Совпадений во всём отчёте Уязвимости: 8')).toBeVisible();
    expect(
      await within(screen.getByRole('region', { name: 'Результаты Уязвимости' })).findByText('Строки 1–7'),
    ).toBeVisible();
    expect(screen.queryByLabelText('Строк на странице · Уязвимости')).toBeNull();
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' })).getByRole('button', {
        name: 'Следующая страница',
      }),
    );
    await expectCve('CVE-2026-0008');
    const continuation = fetchMock.mock.calls
      .map(([path]) => new URL(path, window.location.origin))
      .find((url) => url.pathname.endsWith('/vuln') && url.searchParams.has('cursor'));
    expect(continuation?.pathname).toBe(`/api/v1/browser/scans/${id}/vuln`);
    expect(continuation?.searchParams.get('limit')).toBe('7');
    expect(continuation?.searchParams.get('sort')).toBe('severity:desc');
    expect(
      JSON.parse(atob(continuation!.searchParams.get('cursor')!.replace(/-/g, '+').replace(/_/g, '/'))),
    ).toEqual({ v: 1, q: 'c'.repeat(64), r: 'd'.repeat(64), o: 7 });
  });
  it.each(['partial', 'failed'])(
    'renders DB_UNAVAILABLE and unknown CVE count for %s and remount',
    async (state) => {
      const failed = {
        check: 'vuln',
        coverage: 'image',
        outcome: 'failed',
        errorCode: 'SCAN_FAILED',
        reason: 'DB_UNAVAILABLE',
        checksVersion: 'trivy-0.69.3-archive-v1',
        scannerVersion: '0.69.3',
        checkedAt: '2026-10-06T16:00:00.000Z',
      };
      const secret = {
        check: 'secret',
        coverage: 'image',
        outcome: 'checked',
        findingCount: 0,
        scannerVersion: '0.69.3',
        errorCode: null,
      };
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) => {
          if (path === '/api/v1/auth/me') {
            return json({ id: 'alice', email: 'alice@example.com' });
          }

          if (path.includes('/vuln?')) {
            return json(
              reportPage(path, {
                outcome: 'failed',
                coverage: 'image',
                errorCode: 'SCAN_FAILED',
                reason: 'DB_UNAVAILABLE',
                findings: [],
                nextCursor: null,
              }),
            );
          }

          if (path.includes('/results?')) {
            return json(reportPage(path, { findings: [], nextCursor: null, coverage: secret }));
          }

          return json({
            scanId: id,
            state,
            digest,
            platform: 'linux/amd64',
            checks: state === 'partial' ? ['secret', 'vuln'] : ['vuln'],
            perCheck: state === 'partial' ? { secret, vuln: failed } : { vuln: failed },
            result: null,
          });
        }),
      );
      for (let visit = 0; visit < 2; visit++) {
        mount(`/scans/${id}`);
        const vuln = within(await screen.findByRole('region', { name: 'Результаты Уязвимости' }));
        expect(await vuln.findByText(/База уязвимостей недоступна/)).toBeTruthy();
        expect(vuln.getByRole('status')).toHaveTextContent('Сбой · не проверено');
        expect(screen.queryByText(/Находок в проверенной области:/)).toBeNull();
        cleanup();
      }
    },
  );
  it('does not attribute CVE counts to a different pinned image', async () => {
    const notify = vi.spyOn(toast, 'error');
    const checkedVuln = {
      check: 'vuln',
      coverage: 'image',
      outcome: 'checked',
      findingCount: 0,
      scannerVersion: '0.69.3',
      checkedAt: 'today',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.includes('/vuln?')) {
          return json(
            reportPage(path, {
              outcome: 'checked',
              coverage: 'image',
              image: `registry-1.docker.io/library/alpine@sha256:${'b'.repeat(64)}`,
              platform: 'linux/amd64',
              findingCount: 0,
              scannerVersion: '0.69.3',
              checkedAt: 'today',
              findings: [],
              nextCursor: null,
            }),
          );
        }

        return json({
          scanId: id,
          state: 'completed',
          digest,
          platform: 'linux/amd64',
          checks: ['vuln'],
          perCheck: { vuln: checkedVuln },
          result: checkedVuln,
        });
      }),
    );
    mount(`/scans/${id}`);
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith(
        'Уязвимости: Не удалось подтвердить страницу отчёта.',
        expect.any(Object),
      ),
    );
    expect(screen.queryByText(/Полный итог Уязвимости/)).toBeNull();
    expect(screen.queryByRole('navigation', { name: /Пагинация Уязвимости/ })).toBeNull();
    expect(screen.queryByText(/Находок в проверенной области:/)).toBeNull();
  });
  it('does not call a 503 CVE response a clean result', async () => {
    const notify = vi.spyOn(toast, 'error');
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path.includes('/vuln?')) {
        return { ok: false, status: 503, json: async () => ({ errorCode: 'SCAN_UNAVAILABLE' }) };
      }

      return json({
        scanId: id,
        state: 'partial',
        checks: ['vuln'],
        perCheck: {
          vuln: {
            check: 'vuln',
            coverage: 'image',
            outcome: 'checked',
            findingCount: 1,
            scannerVersion: '0.69.3',
            checkedAt: 'today',
          },
        },
        result: null,
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    mount(`/scans/${id}`);
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith('Уязвимости: Не удалось загрузить страницу.', expect.any(Object)),
    );
    expect(screen.getByText('Итог неизвестен')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Повторить загрузку Уязвимости' })).toBeTruthy();
    expect(screen.queryByText(/Находок в проверенной области:/)).toBeNull();
  });
  it('rotates the attempt key on check change after a rejected request', async () => {
    const posts: Array<{ checks: string[]; idempotencyKey: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, options?: RequestInit) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path === '/api/v1/browser/scans' && options?.method === 'POST') {
          posts.push(JSON.parse(String(options.body)));

          return { ok: false, status: 400, json: async () => ({ errorCode: 'INVALID_SCAN_REQUEST' }) };
        }

        return json({ scans: [], nextCursor: null });
      }),
    );
    mount('/scans/new');
    await selectAlpine();
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await launchScan();
    await waitFor(() => expect(posts).toHaveLength(1));
    fireEvent.click(screen.getByRole('checkbox', { name: /^Состав образаСписок пакетов и версий$/ }));
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await launchScan();
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts.map((post) => post.checks)).toEqual([['secret'], ['secret', 'sbom']]);
    expect(posts[1].idempotencyKey).not.toBe(posts[0].idempotencyKey);
  }, 15000);
  it('shows checked SBOM pages and failed coverage only for a status-identified SBOM', async () => {
    const checked = {
      outcome: 'checked',
      coverage: 'image',
      image: `registry-1.docker.io/library/alpine@${digest}`,
      platform: 'linux/amd64',
      os: { name: 'alpine', version: '3.21' },
      componentCount: 6,
      scannerVersion: '0.69.3',
      checkedAt: '2026-01-01',
      components: ['busybox', 'lib-a', 'lib-b', 'lib-c', 'lib-d', 'musl'].map((name) => ({
        ecosystem: 'apk',
        name,
        version: '1',
      })),
      nextCursor: null,
    };
    let failed = false;
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path.includes('/sbom?')) {
        return json(
          reportPage(
            path,
            failed
              ? {
                  coverage: 'image',
                  outcome: 'failed',
                  reason: 'SCAN_TIMEOUT',
                  errorCode: 'SCAN_TIMEOUT',
                  components: [],
                  nextCursor: null,
                }
              : checked,
          ),
        );
      }

      return json({
        scanId: id,
        digest,
        platform: 'linux/amd64',
        state: 'completed',
        result: failed
          ? { check: 'sbom', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_TIMEOUT' }
          : {
              check: 'sbom',
              coverage: 'image',
              outcome: 'checked',
              componentCount: 6,
              scannerVersion: '0.69.3',
              checkedAt: '2026-01-01',
            },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = mount(`/scans/${id}`);
    expect(await screen.findByText('busybox')).toBeTruthy();
    expect(screen.getByText(/ОС alpine 3.21/)).toBeTruthy();
    await chooseScanSelect(screen.getByLabelText('Строк на странице · Пакеты'), '5');
    await screen.findByText('Строки 1–5');
    fireEvent.click(screen.getByRole('button', { name: 'Далее · Пакеты · сверху' }));
    expect(await screen.findByText('musl')).toBeTruthy();
    expect(screen.getByText('Строки 6–6')).toBeTruthy();
    expect(fetchMock.mock.calls.some(([path]) => path.includes('/results?'))).toBe(false);
    failed = true;
    await client.invalidateQueries({ queryKey: ['live-scans'] });
    await waitFor(() => {
      expect(within(screen.getByLabelText('Пакеты SBOM')).getByText('Сбой · не проверено')).toBeTruthy();
    });
    expect(screen.queryByText('musl')).toBeNull();
    expect(document.body.textContent).not.toContain('0 CVE');
  });

  it('shows a confirmed validation error rather than unknown outcome for a rejected target', async () => {
    const notify = vi.spyOn(toast, 'error');
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path === '/api/v1/browser/scans' && options?.method === 'POST') {
        return { ok: false, status: 400, json: async () => ({ errorCode: 'INVALID_SCAN_REQUEST' }) };
      }

      return json({ scans: [], nextCursor: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    mount('/scans/new');
    await selectAlpine();
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await launchScan();
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith('Скан не создан. Проверьте адрес образа и набор проверок.', {
        id: 'scan-launch',
      }),
    );
    expect(notify).not.toHaveBeenCalledWith('Запуск не подтверждён.', expect.any(Object));
    expect(readPendingCreateIntent(scanSession())).toBeNull();
  }, 10000);

  it('does not redirect away from another page when a previous scan logout finishes late', async () => {
    let finish!: (value: { ok: boolean; status: number }) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path === '/api/v1/auth/logout') {
          return new Promise<{ ok: boolean; status: number }>((resolve) => {
            finish = resolve;
          });
        }

        return json({ scans: [row], nextCursor: null });
      }),
    );
    const client = mount('/scans');
    await screen.findByText('private/alpine');
    const privateKey = retainPrivateCache(client);
    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    const home = screen.getAllByRole('link').find((link) => link.getAttribute('href') === '/');
    expect(home).toBeTruthy();
    fireEvent.click(home!);
    await screen.findByRole('heading', { name: 'Главная тестовая страница' });
    await act(async () => finish({ ok: true, status: 204 }));
    expect(screen.getByRole('heading', { name: 'Главная тестовая страница' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Вход' })).toBeNull();
    expect(client.getQueryData(privateKey)).toBeUndefined();
    expect(scanSession().subject).toBeNull();
  });

  it('shows logout on real scans, revokes the server cookie and clears private cache without opening account', async () => {
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      void options;

      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path === '/api/v1/auth/logout') {
        return { ok: true, status: 204 };
      }

      return json({ scans: [row], nextCursor: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = mount('/scans');
    expect(await screen.findByText('private/alpine')).toBeTruthy();
    const privateKey = retainPrivateCache(client);
    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([path, options]) => path === '/api/v1/auth/logout' && options?.method === 'POST',
      ),
    ).toBe(true);
    expect(client.getQueryData(privateKey)).toBeUndefined();
    expect(screen.queryByText('private/alpine')).toBeNull();
  });

  it('removes authorized scans when /auth/me reports an expired or revoked session', async () => {
    let valid = true;
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        return valid ? json({ id: 'alice', email: 'alice@example.com' }) : { ok: false, status: 401 };
      }

      return json({ scans: [row], nextCursor: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = mount('/scans');
    expect(await screen.findByText('private/alpine')).toBeTruthy();
    const privateKey = retainPrivateCache(client);
    valid = false;
    await client.invalidateQueries({ queryKey: ['demo-auth', 'me'] });
    expect(await screen.findByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
    expect(screen.queryByText('private/alpine')).toBeNull();
    expect(client.getQueryData(privateKey)).toBeUndefined();
  });

  it('hides private scans after a failed session check and restores them on the next verified read', async () => {
    const reportError = vi.spyOn(toast, 'error');
    let fail = false;
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/me') {
        if (fail) {
          throw new TypeError('Failed to fetch');
        }

        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path === '/api/v1/auth/logout') {
        return { ok: true, status: 204 };
      }

      return json({ scans: [row], nextCursor: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = mount('/scans');
    expect(await screen.findByText('private/alpine')).toBeTruthy();
    fail = true;
    await client.invalidateQueries({ queryKey: ['demo-auth', 'me'] });
    await waitFor(() =>
      expect(reportError).toHaveBeenCalledWith('Не удалось проверить сессию', expect.anything()),
    );
    expect(screen.queryByText('private/alpine')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Вход', level: 1 })).not.toBeInTheDocument();
    expect(client.getQueryCache().findAll({ queryKey: ['live-scans'] })).toHaveLength(0);
    expect(fetchMock.mock.calls.some(([path]) => path === '/api/v1/auth/logout')).toBe(false);
    fail = false;
    await client.invalidateQueries({ queryKey: ['demo-auth', 'me'] });
    expect(await screen.findByText('private/alpine')).toBeTruthy();
    expect(fetchMock.mock.calls.some(([path]) => path === '/api/v1/auth/logout')).toBe(false);
  });

  it('replaces prior subject data after /auth/me changes', async () => {
    let subject = 'alice';
    const fetchMock = vi.fn(async (path: string) =>
      path === '/api/v1/auth/me'
        ? json({ id: subject, email: `${subject}@example.com` })
        : json({ scans: [{ ...row, targetLabel: subject }], nextCursor: null }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = mount('/scans');
    expect(await screen.findByText('alice')).toBeTruthy();
    const previous = retainPrivateCache(client);
    subject = 'bob';
    await client.invalidateQueries({ queryKey: ['demo-auth', 'me'] });
    expect(await screen.findByText('bob')).toBeTruthy();
    expect(screen.queryByText('alice')).toBeNull();
    expect(client.getQueryData(previous)).toBeUndefined();
  });

  it('clears live caches on logout and subject change', async () => {
    let loggedIn = true;
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      void options;

      if (path === '/api/v1/auth/me') {
        return loggedIn ? json({ id: 'alice', email: 'alice@example.com' }) : { ok: false, status: 401 };
      }

      if (path === '/api/v1/auth/logout') {
        loggedIn = false;

        return json({});
      }

      return json({ scans: [row], nextCursor: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = mount('/scans');
    expect(await screen.findByText('private/alpine')).toBeTruthy();
    retainPrivateCache(client);
    const old = client.getQueryCache().findAll({ queryKey: ['live-scans'] });
    expect(old.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('link', { name: 'Аккаунт' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Выйти из аккаунта' }));
    expect(await screen.findByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
    expect(client.getQueryCache().findAll({ queryKey: ['live-scans'] })).toHaveLength(0);
    expect(client.getQueryData(old[0].queryKey)).toBeUndefined();
    transitionScanSession('bob', client, true);
    expect(client.getQueryCache().findAll({ queryKey: ['live-scans'] })).toHaveLength(0);
  });
});

describe('durable cancellation detail', () => {
  it.each(['button', 'SSE'] as const)(
    'refreshes the authoritative snapshot after %s, preserves checkpoints and stops realtime',
    async (mode) => {
      let cancelled = false;
      let emit: (value: unknown) => void = () => {};
      const close = vi.fn();
      vi.stubGlobal(
        'EventSource',
        class {
          close = close;
          addEventListener(name: string, handler: (event: { data: string }) => void) {
            if (name === 'scan') {
              emit = (value) => handler({ data: JSON.stringify(value) });
            }
          }
        },
      );

      const secret = {
        check: 'secret',
        coverage: 'image',
        outcome: 'checked',
        findingCount: 1,
        errorCode: null,
        scannerVersion: '0.69.3',
      };
      const calls: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string, init?: RequestInit) => {
          calls.push(path);

          if (path === '/api/v1/auth/me') {
            return json({ id: 'cancel-owner', email: 'cancel@example.com' });
          }

          if (path.endsWith('/cancel')) {
            expect(init?.method).toBe('POST');
            expect(init?.body).toBe('{}');
            cancelled = true;

            return json({ scanId: id, state: 'cancelled' });
          }

          if (path.includes('/results?')) {
            return json(
              reportPage(path, {
                findings: [
                  { findingId: 'saved-secret', ruleId: 'saved-rule', line: 0, evidenceRef: 'redacted-ref' },
                ],
                coverage: secret,
                nextCursor: null,
              }),
            );
          }

          if (path === `/api/v1/browser/scans/${id}`) {
            return json({
              scanId: id,
              state: cancelled ? 'cancelled' : 'running',
              digest,
              platform: 'linux/amd64',
              checks: ['secret', 'sbom', 'vuln'],
              perCheck: { secret: cancelled ? secret : null, sbom: null, vuln: null },
              result: null,
            });
          }

          return new Response('{}', { status: 404 });
        }),
      );
      let client = mount(`/scans/${id}`);
      await screen.findByRole('button', { name: 'Отменить скан' });

      if (mode === 'button') {
        const user = userEvent.setup();
        const trigger = screen.getByRole('button', { name: 'Отменить скан' });
        await user.click(trigger);
        expect(calls.filter((path) => path.endsWith('/cancel'))).toHaveLength(0);
        await user.click(
          within(screen.getByRole('alertdialog', { name: 'Отменить скан?' })).getByRole('button', {
            name: 'Продолжить сканирование',
          }),
        );
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(calls.filter((path) => path.endsWith('/cancel'))).toHaveLength(0);
        await user.click(trigger);
        await user.click(
          within(screen.getByRole('alertdialog', { name: 'Отменить скан?' })).getByRole('button', {
            name: 'Подтвердить отмену',
          }),
        );
      } else {
        // An event is only a hint: a false terminal hint cannot publish coverage.
        act(() => emit({ scanId: id, state: 'cancelled', percent: null }));
        expect(screen.queryByText('ID: saved-secret')).toBeNull();
        cancelled = true;
        act(() => emit({ scanId: id, state: 'cancelled', percent: null }));
      }

      await screen.findByText('ID: saved-secret', {}, { timeout: 3000 });
      expect(screen.getByText('Отменён', { exact: true })).toBeTruthy();
      expect(screen.queryByRole('status', { name: 'Состояние realtime' })).toBeNull();
      const missing = screen.getByRole('list', {
        name: 'Проверки без подтверждённого результата',
        hidden: true,
      });
      expect(
        within(missing)
          .getAllByRole('listitem', { hidden: true })
          .map((item) => item.textContent),
      ).toEqual(['Состав пакетов (SBOM): результат не сохранён', 'Уязвимости: результат не сохранён']);
      expect(screen.getByText('Состав пакетов не сохранён.')).toBeTruthy();
      expect(screen.getByText('Результат проверки уязвимостей не сохранён.')).toBeTruthy();
      expect(screen.queryByText(/без публикации промежуточных результатов/)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Отменить скан' })).toBeNull();
      await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
      expect(calls.some((path) => /\/(sbom|vuln)\?/.test(path))).toBe(false);
      expect(calls.filter((path) => path.endsWith('/cancel'))).toHaveLength(mode === 'button' ? 1 : 0);
      cleanup();
      client.clear();
      client = mount(`/scans/${id}`);
      await screen.findByText('ID: saved-secret');
      expect(screen.getByText('Отменён', { exact: true })).toBeTruthy();
      cleanup();
      client.clear();
    },
  );
  it('states honestly that cancellation without checkpoints saved no completed results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'cancel-owner', email: 'cancel@example.com' });
        }

        if (path === `/api/v1/browser/scans/${id}`) {
          return json({
            scanId: id,
            state: 'cancelled',
            checks: ['secret', 'sbom', 'vuln'],
            perCheck: { secret: null, sbom: null, vuln: null },
            result: null,
          });
        }

        return new Response('{}', { status: 404 });
      }),
    );
    const client = mount(`/scans/${id}`);
    await screen.findByText('Отменён', { exact: true });
    const missing = screen.getByRole('list', {
      name: 'Проверки без подтверждённого результата',
      hidden: true,
    });
    expect(within(missing).getAllByRole('listitem', { hidden: true })).toHaveLength(3);
    expect(missing.textContent).toContain('Поиск секретов: результат не сохранён');
    expect(missing.textContent).toContain('Состав пакетов (SBOM): результат не сохранён');
    expect(missing.textContent).toContain('Уязвимости: результат не сохранён');
    expect(screen.queryByText(/Полный итог|0 CVE|0 находок/)).toBeNull();
    cleanup();
    client.clear();
  });
});

describe('Stage2 unified Findings detail', () => {
  const image = `registry-1.docker.io/library/alpine@${digest}`;
  const checkedAt = '2026-10-07T08:00:00.000Z';
  const source = (name: string, severity = 'HIGH') => ({
    source: name,
    provenanceRef: `target-${'a'.repeat(64)}`,
    title: { value: 'Bounds: 1 < 2 & 3 > 2', state: 'available', redacted: false },
    description: { value: 'Safe source text', state: 'truncated', redacted: true },
    language: null,
    severity,
    fixedVersion: null,
    cvss: {
      family: 'v3',
      version: '3.1',
      versionState: 'available',
      reportedScore: 0,
      scoreState: 'available',
      vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H',
      vectorState: 'available',
    },
  });
  const finding = (n: number, advisory = true) => ({
    findingId: `vuln-${n}`,
    cveId: `CVE-2026-${String(n).padStart(4, '0')}`,
    ecosystem: 'apk',
    packageName: `package-${n}`,
    installedVersion: '1',
    severity: 'HIGH',
    fixedVersion: null,
    severitySources: ['alpine'],
    provenanceRef: `target-${'a'.repeat(64)}`,
    ...(advisory
      ? {
          advisory: {
            schemaVersion: 1,
            state: 'available',
            assessments: [source('alpine'), source('nvd', 'LOW')],
            references: [],
            conflicts: ['severity'],
            conflictState: 'present',
            limitations: ['redaction', 'field_limit'],
          },
        }
      : {}),
  });
  const vulnPage = (path: string, count = 51, advisory = false) =>
    reportPage(path, {
      outcome: 'checked',
      coverage: 'image',
      image,
      platform: 'linux/amd64',
      findingCount: count,
      scannerVersion: '0.69.3',
      checkedAt,
      findings: Array.from({ length: count }, (_, n) => finding(n + 1, advisory)),
      nextCursor: null,
    });
  const secret = (count: number) => ({
    check: 'secret',
    coverage: 'image',
    outcome: 'checked',
    findingCount: count,
    scannerVersion: '0.69.3',
    errorCode: null,
  });
  const secretPage = (path: string, count = 52) =>
    reportPage(path, {
      findings: Array.from({ length: count }, (_, n) => ({
        findingId: `secret-${n + 1}`,
        ruleId: `secret-rule-${n + 1}`,
        line: 1,
        evidenceRef: 'redacted',
      })),
      nextCursor: null,
      coverage: secret(count),
    });
  const status = (checks = ['secret', 'vuln'], scanId = id, secrets = 52, cves = 51) => ({
    scanId,
    state: 'completed',
    digest,
    platform: 'linux/amd64',
    checks,
    perCheck: {
      ...(checks.includes('secret') ? { secret: secret(secrets) } : {}),
      ...(checks.includes('vuln')
        ? {
            vuln: {
              check: 'vuln',
              coverage: 'image',
              outcome: 'checked',
              findingCount: cves,
              scannerVersion: '0.69.3',
              checkedAt,
            },
          }
        : {}),
    },
    result: null,
  });

  it('shows CVE-only cards in the single visible Findings section, escaped source rows and explicit safe links without external requests', async () => {
    // This report interaction is outside the editor. jsdom has no layout hit-testing
    // for BlockNote's document-wide pointer observer; it must see no editor block.
    if (typeof document.elementsFromPoint !== 'function') {
      const original = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');
      Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => [] });
      onTestFinished(() => {
        if (original) {
          Object.defineProperty(document, 'elementsFromPoint', original);
        } else {
          Reflect.deleteProperty(document, 'elementsFromPoint');
        }
      });
    }

    // Less-than/plain ampersand remain text; no HTML, Markdown or source URL rendering.
    const f = finding(1234);
    f.advisory!.assessments.forEach((item) => {
      item.title.value = 'Bounds 1 < 2 & comparison';
    });
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const requests: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        requests.push(path);

        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.includes('/vuln?')) {
          return json({ ...vulnPage(path, 1), findings: [f] });
        }

        return json(status(['vuln'], id, 0, 1));
      }),
    );
    mount(`/scans/${id}`);
    const row = await expectCve('CVE-2026-1234');
    const findings = screen.getByRole('region', { name: 'Находки и исправления' });
    expect(screen.getAllByRole('heading', { name: 'Находки и исправления' })).toHaveLength(1);
    expect(within(findings).queryByText(/Bounds 1 < 2 & comparison/)).toBeNull();
    expect(within(findings).getByText('Расхождения источников: оценка опасности.')).toBeTruthy();
    fireEvent.click(row.getByRole('button', { name: 'Подробности находки' }));
    const dialog = screen.getByRole('dialog', { name: /Подробности находки/ });
    expect(within(dialog).getAllByText(/Bounds 1 < 2 & comparison/)).toHaveLength(2);
    expect(within(dialog).queryByText(/Язык источника:/)).toBeNull();
    expect(within(dialog).getAllByText(/оценка источника: 0/)).toHaveLength(2);
    expect(within(dialog).getAllByText(/Текст сокращён/)).toHaveLength(2);
    const calculatorLink = within(dialog).getByRole('link', { name: /FIRST/ });
    expect(calculatorLink).toHaveAttribute('href', 'https://www.first.org/cvss/calculator/3.1');
    expect(calculatorLink.getAttribute('rel')).toBe('noopener noreferrer');
    expect(calculatorLink.getAttribute('target')).toBe('_blank');
    expect(calculatorLink.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(dialog.querySelector('img, iframe, script')).toBeNull();
    const copied = vi.spyOn(toast, 'success');
    await user.click(within(dialog).getAllByRole('button', { name: 'Копировать вектор CVSS 3.1' })[0]);
    expect(writeText).toHaveBeenCalledWith(f.advisory!.assessments[0].cvss.vector);
    expect(copied).toHaveBeenCalledWith('Вектор скопирован', { id: 'cvss-copy' });
    expect(within(dialog).queryByText('Вектор скопирован')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть подробности' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const followup = within(findings).getByRole('link', {
      name: `Сравнить находку ${f.cveId}: ${f.ecosystem} / ${f.packageName}`,
    });
    expect(followup).toHaveAttribute('href', `/scans/compare?a=${id}&finding=${f.findingId}`);
    expect(followup).not.toHaveAttribute('target');
    const externalLinks = within(findings)
      .getAllByRole('link')
      .filter((link) => link !== followup);
    expect(externalLinks.map((link) => link.getAttribute('href'))).toEqual([
      'https://www.cve.org/CVERecord?id=CVE-2026-1234',
      'https://nvd.nist.gov/vuln/detail/CVE-2026-1234',
    ]);
    for (const link of externalLinks) {
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('referrerpolicy')).toBe('no-referrer');
      fireEvent.mouseOver(link);
    }
    expect(findings.querySelector('img, iframe, script')).toBeNull();
    expect(requests.every((path) => path.startsWith('/api/v1/'))).toBe(true);
    expect(requests.some((path) => path.includes('/results?'))).toBe(false);
    writeText.mockRestore();
  });

  it('keeps independent cursors for >50 rows and totals across report tabs and category filters', async () => {
    const user = userEvent.setup({ skipHover: true });
    const requests: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        requests.push(path);

        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.includes('/vuln?')) {
          return json(vulnPage(path));
        }

        if (path.includes('/results?')) {
          return json(secretPage(path));
        }

        return json(status());
      }),
    );
    mount(`/scans/${id}`);
    await expectCve('CVE-2026-0001');
    await screen.findByText('secret-rule-1', { selector: '.report-v2__secret-location code' });
    expect(
      await within(screen.getByRole('region', { name: 'Результаты Уязвимости' })).findByText('Строки 1–7'),
    ).toBeVisible();
    expect(screen.queryByLabelText('Строк на странице · Уязвимости')).toBeNull();
    await chooseScanSelect(screen.getByLabelText('Строк на странице · Возможные секреты'), '50');
    await within(screen.getByRole('region', { name: 'Возможные секреты' })).findByText('Строки 1–50');
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' })).getByRole('button', {
        name: 'Страница 8',
      }),
    );
    await expectCve('CVE-2026-0051');
    expect(screen.getByText('secret-rule-1', { selector: '.report-v2__secret-location code' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Далее · Возможные секреты · сверху' }));
    const findings = screen.getByRole('tabpanel', { name: 'Находки и исправления' });
    const secret = await within(findings).findByText('secret-rule-51', {
      selector: '.report-v2__secret-location code',
    });
    expect(secret).toBeVisible();
    const cve = within(findings).getByText('CVE-2026-0051', { selector: '.scan-vuln-row__identifier' });
    expect(cve).toBeVisible();
    const beforeNavigation = requests.length;
    await user.click(screen.getByRole('tab', { name: 'Что проверено' }));
    const coverage = screen.getByRole('tabpanel', { name: 'Что проверено' });
    expect(coverage).toBeVisible();
    expect(findings).not.toBeVisible();
    expect(
      screen.queryByRole('navigation', { name: 'Пагинация Уязвимости · сверху' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Находки и исправления' }));
    expect(screen.getByRole('tabpanel', { name: 'Находки и исправления' })).toBe(findings);
    expect(cve).toBeVisible();
    expect(secret).toBeVisible();
    expect(requests).toHaveLength(beforeNavigation);
    await chooseScanSelect(screen.getByRole('combobox', { name: 'Показать находки' }), 'Уязвимости пакетов');
    expect(screen.queryByRole('region', { name: 'Возможные секреты' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Результаты Уязвимости' })).toBeTruthy();
    expect(screen.getByText('CVE-2026-0051', { selector: '.scan-vuln-row__identifier' })).toBeTruthy();
    await chooseScanSelect(screen.getByRole('combobox', { name: 'Показать находки' }), 'Возможные секреты');
    expect(screen.queryByRole('region', { name: 'Результаты Уязвимости' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Возможные секреты' })).toBeTruthy();
    expect(screen.getByText('secret-rule-51', { selector: '.report-v2__secret-location code' })).toBeTruthy();
    await chooseScanSelect(screen.getByRole('combobox', { name: 'Показать находки' }), 'Все категории');
    expect(screen.getByText('CVE-2026-0051', { selector: '.scan-vuln-row__identifier' })).toBeTruthy();
    expect(screen.getByText('Совпадений во всём отчёте Уязвимости: 51')).toBeTruthy();
    expect(screen.getByText('Совпадений во всём отчёте Возможные секреты: 52')).toBeTruthy();
    expect(document.body.textContent).not.toContain('103');
    expect(requests).toHaveLength(beforeNavigation);
  });

  it('renders Secrets checked zero alongside CVE without substituting a combined zero', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.includes('/vuln?')) {
          return json(vulnPage(path, 1));
        }

        if (path.includes('/results?')) {
          return json(secretPage(path, 0));
        }

        return json(status(['secret', 'vuln'], id, 0, 1));
      }),
    );
    mount(`/scans/${id}`);
    await expectCve('CVE-2026-0001');
    await screen.findByText('Совпадений во всём отчёте Возможные секреты: 0');
    const secrets = within(screen.getByRole('region', { name: 'Возможные секреты' }));
    expect(secrets.queryByText('Итог неизвестен')).toBeNull();
    expect(screen.queryByText('Описание не сохранено в отчёте.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Подробности находки' }));
    const dialog = screen.getByRole('dialog', { name: /Подробности находки/ });
    expect(within(dialog).getByText('Описание не сохранено в отчёте.')).toBeTruthy();
    expect(within(dialog).queryByRole('link', { name: /FIRST/ })).toBeNull();
  });

  it('retains confirmed totals on independent later-page failures, without hiding the other dataset', async () => {
    const notify = vi.spyOn(toast, 'error');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (new URL(path, window.location.origin).searchParams.has('cursor')) {
          return { ok: false, status: 503, json: async () => ({}) };
        }

        if (path.includes('/vuln?')) {
          return json(vulnPage(path));
        }

        if (path.includes('/results?')) {
          return json(secretPage(path));
        }

        return json(status());
      }),
    );
    mount(`/scans/${id}`);
    await expectCve('CVE-2026-0001');
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' })).getByRole('button', {
        name: 'Следующая страница',
      }),
    );
    await within(screen.getByRole('region', { name: 'Результаты Уязвимости' })).findByText(
      'Показана предыдущая страница',
    );
    expect(notify).toHaveBeenCalledWith('Уязвимости: Не удалось загрузить страницу.', expect.any(Object));
    expect(screen.getByText('Совпадений во всём отчёте Уязвимости: 51')).toBeTruthy();
    expect(screen.getByText('secret-rule-1', { selector: '.report-v2__secret-location code' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Далее · Возможные секреты · сверху' }));
    await within(screen.getByRole('region', { name: 'Возможные секреты' })).findByText(
      'Показана предыдущая страница',
    );
    expect(notify).toHaveBeenCalledWith(
      'Возможные секреты: Не удалось загрузить страницу.',
      expect.any(Object),
    );
    expect(screen.queryByRole('button', { name: /^Повторить загрузку/ })).toBeNull();
    expect(screen.getByText('Совпадений во всём отчёте Возможные секреты: 52')).toBeTruthy();
  });

  it('keeps unknown schema and nonchecked Secrets outcomes unknown, with no raw fallback', async () => {
    const failed = {
      check: 'secret',
      coverage: 'image',
      outcome: 'failed',
      findingCount: null,
      scannerVersion: '0.69.3',
      errorCode: 'SCAN_FAILED',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/v1/auth/me') {
          return json({ id: 'alice', email: 'alice@example.com' });
        }

        if (path.includes('/vuln?')) {
          return json({
            ...vulnPage(path, 1),
            findings: [{ ...finding(1), advisory: { schemaVersion: 99, raw: 'DO_NOT_RENDER_RAW' } }],
          });
        }

        if (path.includes('/results?')) {
          return json(reportPage(path, { findings: [], nextCursor: null, coverage: failed }));
        }

        const snapshot = status(['secret', 'vuln'], id, 0, 1);

        return json({ ...snapshot, perCheck: { ...snapshot.perCheck, secret: failed } });
      }),
    );
    mount(`/scans/${id}`);
    await within(await screen.findByRole('region', { name: 'Результаты Уязвимости' })).findByText(
      'Итог неизвестен',
    );
    expect(
      within(screen.getByRole('region', { name: 'Возможные секреты' })).getByRole('status'),
    ).toHaveTextContent('Сбой · не проверено');
    expect(document.body.textContent).not.toContain('DO_NOT_RENDER_RAW');
    expect(
      screen.queryByText(
        /Совпадений во всём отчёте Уязвимости:|Совпадений во всём отчёте Возможные секреты:/,
      ),
    ).toBeNull();
    expect(screen.queryByText(/0 находок/)).toBeNull();
  });

  it.each(['subject', 'session', 'route'] as const)(
    'resets filters and all cursors and discards a pending CVE page after %s changes',
    async (change) => {
      const nextId = '00000000-0000-4000-8000-000000000002';
      let changed = false;
      let pendingPath = '';
      let finish!: (value: ReturnType<typeof json>) => void;
      const requests: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) => {
          requests.push(path);

          if (path === '/api/v1/auth/me') {
            return json({ id: 'alice', email: 'alice@example.com' });
          }

          if (path.includes('/vuln?') && new URL(path, window.location.origin).searchParams.has('cursor')) {
            pendingPath = path;

            return new Promise<ReturnType<typeof json>>((resolve) => {
              finish = resolve;
            });
          }

          if (path.includes('/vuln?')) {
            return json(vulnPage(path, changed ? 1 : 51));
          }

          if (path.includes('/results?')) {
            return json(secretPage(path, changed ? 1 : 52));
          }

          return json(
            status(
              ['secret', 'vuln'],
              path.includes(nextId) ? nextId : id,
              changed ? 1 : 52,
              changed ? 1 : 51,
            ),
          );
        }),
      );
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[`/scans/${id}`]}>
            <Link to={`/scans/${nextId}`}>Другой скан</Link>
            <Routes>
              <Route
                path="/scans/:scanId"
                element={
                  <LiveScanSession>
                    <ScanDetailPage />
                  </LiveScanSession>
                }
              />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await expectCve('CVE-2026-0001');
      await chooseScanSelect(screen.getByLabelText('Строк на странице · Возможные секреты'), '50');
      await within(screen.getByRole('region', { name: 'Возможные секреты' })).findByText('Строки 1–50');
      fireEvent.click(screen.getByRole('button', { name: 'Далее · Возможные секреты · сверху' }));
      await screen.findByText('secret-rule-51', { selector: '.report-v2__secret-location code' });
      fireEvent.click(
        within(screen.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' })).getByRole(
          'button',
          { name: 'Следующая страница' },
        ),
      );
      await waitFor(() => expect(finish).toBeTypeOf('function'));
      await chooseScanSelect(screen.getByRole('combobox', { name: 'Показать находки' }), 'Возможные секреты');
      changed = true;
      const boundary = requests.length;

      if (change === 'route') {
        fireEvent.click(screen.getByRole('link', { name: 'Другой скан' }));
      } else {
        act(() => {
          const subject = change === 'subject' ? 'bob' : 'alice';
          transitionScanSession(subject, client, change === 'session');
          client.setQueryData(['demo-auth', 'me'], {
            id: subject,
            email: `${subject}${change === 'session' ? '+renewed' : ''}@example.com`,
          });
        });
      }

      await screen.findByText('Совпадений во всём отчёте Уязвимости: 1');
      expect(screen.getByRole('combobox', { name: 'Показать находки' })).toHaveTextContent('Все категории');
      expect(
        screen.getByText('secret-rule-1', { selector: '.report-v2__secret-location code' }),
      ).toBeTruthy();
      await act(async () => finish(json(vulnPage(pendingPath))));
      expect(screen.queryByText('CVE-2026-0008', { selector: '.scan-vuln-row__identifier' })).toBeNull();
      expect(
        screen.queryByText('secret-rule-51', { selector: '.report-v2__secret-location code' }),
      ).toBeNull();
      expect(screen.getByText('Совпадений во всём отчёте Уязвимости: 1')).toBeTruthy();
      expect(screen.queryByRole('navigation', { name: /Пагинация Уязвимости/ })).toBeNull();
      expect(requests.slice(boundary).some((path) => path.includes('cursor='))).toBe(false);
    },
  );
});
