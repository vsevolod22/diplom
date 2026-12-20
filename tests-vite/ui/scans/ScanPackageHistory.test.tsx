import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanTimelinePage } from '@/pages/scans/ScanTimelinePage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { PACKAGE_LOOKUP_LIMIT } from '@/features/saved-package-lookup';
import { parseScanReportEvidence } from '@/features/saved-report/evidence';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { normalizeReportQuery } from '@/shared/api/scans/reportView';
import type { ScanListPage, ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { chooseScanSelect } from './scanSelectTestUtils';

const repository = 'registry-1.docker.io/example/history';
const otherRepository = 'registry-1.docker.io/example/elsewhere';
const platform = 'linux/amd64';
const otherPlatform = 'linux/arm64';
const checkedAt = '2026-11-15T14:00:00Z';
const createdAt = '2026-11-01T13:00:00Z';
const name = '@example/widget';
const version = '1:2.0.0+fix';
const digest = (number: number) => `sha256:${number.toString(16).padStart(64, '0')}`;
const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const scan = (number: number, build: number = number, options: Partial<ScanSummary> = {}): ScanSummary => ({
  scanId: id(number),
  state: 'completed',
  targetLabel: `${repository}@${digest(build)}`,
  digest: digest(build),
  platform,
  createdAt,
  ...options,
});

function session(page: ScanListPage, owner = 'alice') {
  const get = vi.fn<ScanTransport['get']>();
  const sbom = vi.fn<ScanTransport['sbom']>();
  const listPage = vi.fn<NonNullable<ScanTransport['listPage']>>().mockResolvedValue(page);
  const otherReads = { list: vi.fn(), results: vi.fn(), vuln: vi.fn(), dependencies: vi.fn() };
  const writes = { create: vi.fn(), cancel: vi.fn(), subscribeEvents: vi.fn() };
  const transport: ScanTransport = {
    ...fixtureScanTransport,
    ...otherReads,
    ...writes,
    kind: 'live',
    listPage,
    get,
    sbom,
  };
  const live: LiveContext = { scope: ['live-scans', 1, owner], transport };

  return { live, get, sbom, listPage, otherReads, writes };
}

function mount(live: LiveContext | null, demo = false) {
  const client = new QueryClient();
  const tree = (value: LiveContext | null) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[demo ? '/demo/scans/timeline' : '/scans/timeline']}>
        <LiveScanContext.Provider value={value}>
          <ScanTimelinePage demo={demo} />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree(live));

  return { owner: (value: LiveContext) => view.rerender(tree(value)), unmount: view.unmount };
}

const panel = () => within(screen.getByRole('region', { name: 'История версии пакета' }));
const button = () => panel().getByRole('button', { name: 'Найти версию' });
const resultList = () => panel().queryByRole('list', { name: 'Версия пакета по сборкам' });
const rows = async () =>
  within(await panel().findByRole('list', { name: 'Версия пакета по сборкам' })).getAllByRole('listitem');

async function fill(
  user: ReturnType<typeof userEvent.setup>,
  requestedName = name,
  requestedVersion = version,
) {
  await screen.findByRole('heading', { name: 'История версии пакета' });
  await user.selectOptions(panel().getByLabelText('Экосистема'), 'npm');
  await user.type(panel().getByRole('textbox', { name: 'Имя пакета' }), requestedName);
  await user.type(panel().getByRole('textbox', { name: 'Точная версия' }), requestedVersion);
}

const statusFor = (entry: ScanSummary, perCheck?: ScanStatus['perCheck']): ScanStatus => ({
  ...entry,
  imageReference: entry.targetLabel,
  perCheck,
});

function savedSboms(
  service: ReturnType<typeof session>,
  records: { entry: ScanSummary; versions?: string[]; date?: string; broken?: boolean }[],
) {
  const reports = new Map(records.map((record) => [record.entry.scanId, record]));
  service.get.mockImplementation(async (scanId) => {
    const record = reports.get(scanId);

    if (!record) {
      throw new Error('Unexpected scan');
    }

    return statusFor(
      record.entry,
      record.versions && {
        sbom: {
          check: 'sbom',
          coverage: 'image',
          outcome: 'checked',
          scannerVersion: 'test',
          checkedAt: record.date ?? checkedAt,
          componentCount: record.versions.length + 1,
        },
      },
    );
  });
  service.sbom.mockImplementation(async (scanId, cursor, _signal, query) => {
    const record = reports.get(scanId);

    if (!record?.versions || cursor !== undefined || !query) {
      throw new Error('Unexpected SBOM');
    }

    const components = [
      { ecosystem: 'gem' as const, name, version },
      ...record.versions.map((version) => ({ ecosystem: 'npm' as const, name, version })),
    ];

    return {
      outcome: 'checked',
      coverage: 'image',
      scannerVersion: 'test',
      image: record.entry.targetLabel,
      platform,
      checkedAt: record.date ?? checkedAt,
      os: { name: 'debian', version: '12' },
      components,
      componentCount: components.length,
      nextCursor: null,
      page: {
        version: 1,
        ...normalizeReportQuery('sbom', query),
        offset: record.broken ? 1 : 0,
        totalCount: components.length,
        matchedCount: components.length,
        returnedCount: components.length,
      },
    };
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

afterEach(cleanup);

it('restores a completed lookup on Back only for the same sample and query', async () => {
  const user = userEvent.setup();
  const client = new QueryClient();
  transitionScanSession('alice', client, true);
  const entry = scan(1);
  const service = session({ scans: [entry], nextCursor: null });
  service.live.scope = ['live-scans', scanSession().generation, 'alice'];
  savedSboms(service, [{ entry }]);
  function Report() {
    const navigate = useNavigate();

    return (
      <button type="button" onClick={() => navigate(-1)}>
        Назад
      </button>
    );
  }

  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/scans/timeline']}>
        <LiveScanContext.Provider value={service.live}>
          <Routes>
            <Route path="/scans/timeline" element={<ScanTimelinePage />} />
            <Route path="/scans/:scanId" element={<Report />} />
          </Routes>
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await fill(user);
  await user.click(button());
  await user.click(within((await rows())[0]).getByRole('link'));
  await user.click(screen.getByRole('button', { name: 'Назад' }));
  await screen.findByRole('list', { name: 'Версия пакета по сборкам' });
  expect(panel().getByRole('status')).toHaveTextContent(/^Достоверных SBOM: 0 из 1\.$/);
  expect(panel().getByRole('textbox', { name: 'Точная версия' })).toHaveValue(version);
  expect(service.get).toHaveBeenCalledTimes(1);
  await user.selectOptions(panel().getByLabelText('Экосистема'), 'apk');
  expect(resultList()).not.toBeInTheDocument();
  transitionScanSession(null, client);
});

it('reads only on explicit submit, preserves history order, and keeps the last terminal SBOM gap instead of falling back', async () => {
  const missing = scan(1, 1, { createdAt: undefined });
  const olderRepeat = scan(2, 2);
  const absent = scan(3, 3);
  const other = scan(4, 4);
  const lastRepeat = scan(5, 2, { state: 'failed' });
  const firstExact = scan(6, 6, { createdAt: '2026-11-05T00:00:00Z' });
  const lastExact = scan(7, 7, { createdAt: '2026-10-01T00:00:00Z' });
  const queued = scan(8, 2, { state: 'queued' });
  const service = session({
    scans: [queued, lastExact, firstExact, lastRepeat, other, absent, olderRepeat, missing],
    nextCursor: '20:1',
  });
  savedSboms(service, [
    { entry: missing, versions: [version], broken: true },
    { entry: olderRepeat, versions: [version] },
    { entry: absent, versions: [] },
    { entry: other, versions: [`${version}.next`, '1.0.0'] },
    { entry: lastRepeat },
    { entry: firstExact, versions: [version] },
    { entry: lastExact, versions: [version], date: '2026-11-10T14:00:00Z' },
  ]);
  const user = userEvent.setup();
  mount(service.live);
  await fill(user);
  expect(service.get).not.toHaveBeenCalled();
  expect(service.sbom).not.toHaveBeenCalled();
  expect(panel().getByText(/Выборка неполная · Сборок: 6/)).toBeVisible();
  button().focus();
  await user.keyboard('{Enter}');
  const result = await rows();
  expect(service.get.mock.calls.map(([scanId]) => scanId)).toEqual(
    [missing, absent, other, lastRepeat, firstExact, lastExact].map(({ scanId }) => scanId),
  );
  expect(service.sbom.mock.calls.map(([scanId]) => scanId)).not.toContain(lastRepeat.scanId);
  expect(service.listPage).toHaveBeenCalledTimes(1);
  for (const method of Object.values({ ...service.otherReads, ...service.writes })) {
    expect(method).not.toHaveBeenCalled();
  }
  expect(result).toHaveLength(6);
  expect(result[0]).toHaveTextContent('Нет достоверного SBOM');
  expect(result[0]).toHaveTextContent('Дата записи в истории: недоступна');
  expect(within(result[0]).queryByRole('link')).not.toBeInTheDocument();
  expect(result[1]).toHaveTextContent('Точная версия не обнаружена');
  expect(result[1]).not.toHaveTextContent('Обнаружены другие версии');
  expect(within(result[1]).getByRole('link')).toHaveAttribute('href', `/scans/${absent.scanId}`);
  expect(result[2]).toHaveTextContent(`Обнаружены другие версии: ${version}.next, 1.0.0`);
  expect(result[3]).toHaveTextContent('Нет достоверного SBOM');
  expect(within(result[3]).getByRole('link')).toHaveAttribute('href', `/scans/${lastRepeat.scanId}`);
  expect(result[4]).toHaveTextContent('Точная версия найдена');
  expect(result[4]).toHaveTextContent('впервые обнаружена среди проверенных в этой выборке');
  expect(result[4]).toHaveTextContent(firstExact.digest ?? 'missing digest');
  expect(result[4]).toHaveTextContent(platform);
  expect(Array.from(result[4].querySelectorAll('time'), ({ dateTime }) => dateTime)).toEqual([
    firstExact.createdAt,
    checkedAt,
  ]);
  const exact = new URL(
    within(result[4]).getByRole('link').getAttribute('href') ?? '',
    'https://example.test',
  );
  expect(exact.pathname).toBe(`/scans/${firstExact.scanId}`);
  expect(parseScanReportEvidence(exact.hash)).toEqual({
    kind: 'sbom',
    row: { name, version, ecosystem: 'npm' },
  });
  expect(result[5]).toHaveTextContent('Точная версия найдена');
  expect(result[5]).not.toHaveTextContent('впервые обнаружена');
  expect(panel().getByRole('status')).toHaveTextContent(/^Достоверных SBOM: 4 из 6\.$/);
  expect(panel().getByText(/по порядку записей в хронологии, а не по дате SBOM/)).toBeVisible();
  expect(button()).toHaveFocus();
});

it('limits the latest unique digest for the selected group, and does not re-run when earlier pages are loaded', async () => {
  const count = PACKAGE_LOOKUP_LIMIT + 2;
  const group = Array.from({ length: count }, (_, index) => scan(count - index));
  const extraPlatform = scan(30, 30, { platform: otherPlatform });
  const extraRepository = scan(31, 31, { targetLabel: `${otherRepository}@${digest(31)}` });
  const service = session({
    scans: [group[0], scan(32, count), extraPlatform, extraRepository, ...group.slice(1)],
    nextCursor: '40:17',
  });
  savedSboms(
    service,
    group.map((entry) => ({ entry })),
  );
  const user = userEvent.setup();
  mount(service.live);
  await fill(user, 'two words');
  await user.click(button());
  expect(panel().getByRole('alert')).toHaveTextContent('без пробелов внутри');
  await user.selectOptions(panel().getByLabelText('Экосистема'), 'deb');
  expect(panel().getByRole('textbox', { name: 'Имя пакета' })).toHaveAccessibleDescription(
    /без пробелов внутри/,
  );
  expect(panel().getByRole('textbox', { name: 'Точная версия' })).not.toBeInvalid();
  await user.selectOptions(panel().getByLabelText('Экосистема'), 'npm');
  expect(service.get).not.toHaveBeenCalled();
  const nameInput = panel().getByRole('textbox', { name: 'Имя пакета' });
  await user.clear(nameInput);
  await user.type(nameInput, name);
  expect(panel().queryByRole('alert')).not.toBeInTheDocument();
  await user.click(button());
  expect(await rows()).toHaveLength(PACKAGE_LOOKUP_LIMIT);
  expect(panel().getByText(/Выборка неполная · Сборок: 12/)).toBeVisible();
  expect(service.get.mock.calls.map(([scanId]) => scanId)).toEqual(
    group
      .slice(0, PACKAGE_LOOKUP_LIMIT)
      .reverse()
      .map(({ scanId }) => scanId),
  );
  expect(panel().queryByText(/впервые обнаружена/)).not.toBeInTheDocument();
  expect(service.listPage).toHaveBeenCalledTimes(1);
  service.listPage.mockResolvedValueOnce({ scans: [scan(50), scan(51, 3)], nextCursor: null });
  await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(await panel().findByText(/Выборка неполная · Сборок: 12/)).toBeVisible();
  expect(resultList()).not.toBeInTheDocument();
  expect(nameInput).toHaveValue(name);
  expect(panel().getByRole('status')).toHaveTextContent('Запустите поиск заново');
  expect(service.get).toHaveBeenCalledTimes(PACKAGE_LOOKUP_LIMIT);
  expect(service.listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, '40:17']);
});

it('aborts pending reads on platform, repository and owner changes and unmount; late responses cannot populate the new view', async () => {
  const base = scan(1);
  const arm = scan(2, 2, { platform: otherPlatform });
  const other = scan(3, 3, { targetLabel: `${otherRepository}@${digest(3)}` });
  const service = session({ scans: [base, arm, other], nextCursor: null });
  const pending = [deferred<ScanStatus>(), deferred<ScanStatus>(), deferred<ScanStatus>()];
  for (const request of pending) {
    service.get.mockReturnValueOnce(request.promise);
  }
  const nextOwner = session({ scans: [scan(4)], nextCursor: null }, 'bob');
  const nextPending = deferred<ScanStatus>();
  nextOwner.get.mockReturnValue(nextPending.promise);
  const user = userEvent.setup({ skipHover: true });
  const view = mount(service.live);
  await fill(user);
  await user.click(button());
  expect(button()).toHaveFocus();
  expect(button()).toHaveAttribute('aria-disabled', 'true');
  await user.keyboard('{Enter}');
  expect(service.get).toHaveBeenCalledTimes(1);
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Платформа' }), otherPlatform, user);
  expect(service.get.mock.calls[0][1]?.aborted).toBe(true);
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Платформа' }), platform, user);
  expect(panel().getByRole('status')).toHaveTextContent('Поиск прерван');
  expect(button()).not.toHaveAttribute('aria-disabled');
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Платформа' }), otherPlatform, user);
  expect(service.get).toHaveBeenCalledTimes(1);
  await user.click(button());
  expect(service.get.mock.calls[1][0]).toBe(arm.scanId);
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Репозиторий' }), otherRepository, user);
  expect(service.get.mock.calls[1][1]?.aborted).toBe(true);
  expect(service.get).toHaveBeenCalledTimes(2);
  await user.click(button());
  expect(service.get.mock.calls[2][0]).toBe(other.scanId);
  view.owner(nextOwner.live);
  expect(service.get.mock.calls[2][1]?.aborted).toBe(true);
  await act(async () =>
    pending.forEach((request, index) => request.resolve(statusFor([base, arm, other][index]))),
  );
  await screen.findByRole('heading', { name: 'История версии пакета' });
  expect(resultList()).not.toBeInTheDocument();
  expect(nextOwner.get).not.toHaveBeenCalled();
  expect(service.sbom).not.toHaveBeenCalled();
  expect(panel().getByRole('textbox', { name: 'Имя пакета' })).toHaveValue('');
  await fill(user);
  await user.click(button());
  view.unmount();
  expect(nextOwner.get.mock.calls[0][1]?.aborted).toBe(true);
  await act(async () => nextPending.resolve(statusFor(scan(4))));
  expect(nextOwner.sbom).not.toHaveBeenCalled();
});

it('aborts an in-flight SBOM read when editing the exact version, without applying a late result to a new request', async () => {
  const entry = scan(1);
  const service = session({ scans: [entry], nextCursor: null });
  savedSboms(service, [{ entry, versions: [version] }]);
  const readSbom = service.sbom.getMockImplementation();

  if (!readSbom) {
    throw new Error('Missing saved report fixture');
  }

  const pending = deferred<void>();
  service.sbom.mockImplementationOnce(async (...args) => {
    await pending.promise;

    return readSbom(...args);
  });
  const user = userEvent.setup();
  mount(service.live);
  await fill(user);
  await user.click(button());
  await waitFor(() => expect(service.sbom).toHaveBeenCalledTimes(1));
  const versionInput = panel().getByRole('textbox', { name: 'Точная версия' });
  await user.clear(versionInput);
  expect(service.sbom.mock.calls[0][2]?.aborted).toBe(true);
  await user.type(versionInput, '2.0.1');
  expect(service.sbom).toHaveBeenCalledTimes(1);
  await user.click(button());
  expect((await rows())[0]).toHaveTextContent('Точная версия не обнаружена');
  await act(async () => pending.resolve());
  expect(panel().getByText(/Результаты для/)).toHaveTextContent(`${name} 2.0.1`);
  expect((await rows())[0]).toHaveTextContent('Точная версия не обнаружена');
});

it('does not present a denied SBOM read as absence or leave previous results visible', async () => {
  const entry = scan(1);
  const service = session({ scans: [entry], nextCursor: null });
  savedSboms(service, [{ entry, versions: [version] }]);
  const user = userEvent.setup();
  mount(service.live);
  await fill(user);
  await user.click(button());
  expect(await rows()).toHaveLength(1);
  service.sbom.mockRejectedValueOnce(new ScanAccessError(403));
  await user.click(button());
  expect(await panel().findByRole('alert')).toHaveTextContent(
    'Сохранённые отчёты недоступны этому аккаунту.',
  );
  expect(resultList()).not.toBeInTheDocument();
  expect(button()).toHaveFocus();
  await waitFor(() => expect(button()).not.toHaveAttribute('aria-disabled'));
});

it('uses the saved fixture reports locally and links to a demo evidence route', async () => {
  const user = userEvent.setup();
  mount(null, true);
  await fill(user, 'example-web', '1.0.0');
  await user.click(button());
  const result = await rows();
  expect(result).toHaveLength(2);
  expect(within(result[0]).getByRole('link')).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/demo\/scans\/compare-demo-a#scan-evidence\?/),
  );
  expect(result[1]).toHaveTextContent('Обнаружены другие версии: 2.0.0');
  expect(within(result[1]).getByRole('link')).toHaveAttribute('href', '/demo/scans/compare-demo-partial');
});
