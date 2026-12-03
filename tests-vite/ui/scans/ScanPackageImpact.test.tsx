import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ScanPackageImpact } from '@/pages/scans/ScanPackageImpact';
import { MAX_RELEASE_INPUT_LENGTH, MAX_RELEASE_LINES } from '@/pages/scans/releaseImageVerification';
import type { SbomRow } from '@/pages/scans/scanComparison';
import { PACKAGE_LOOKUP_LIMIT } from '@/features/saved-package-lookup';
import { parseScanReportEvidence } from '@/features/saved-report/evidence';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { normalizeReportQuery } from '@/shared/api/scans/reportView';
import type { ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';

const platform = 'linux/amd64';
const checkedAt = '2026-11-15T09:00:00.000Z';
const pkg = { ecosystem: 'npm', name: '@team/test+pkg', version: '1.0+build' } as const;

function scan(scanId: string, n: number, overrides: Partial<ScanSummary> = {}): ScanSummary {
  const digest = `sha256:${n.toString(16).padStart(64, 'a')}`;
  const imageReference = `registry-1.docker.io/demo/worker@${digest}`;
  return {
    scanId,
    digest,
    platform,
    state: 'completed',
    targetLabel: imageReference,
    imageReference,
    ...overrides,
  };
}

function sbomStatus(status: ScanStatus, componentCount: number): ScanStatus {
  return {
    ...status,
    perCheck: {
      sbom: {
        check: 'sbom',
        coverage: 'image',
        outcome: 'checked',
        scannerVersion: 'test',
        checkedAt,
        componentCount,
      },
    },
  };
}

function makeTransport(scans: ScanSummary[], componentsById: Record<string, SbomRow[]> = {}) {
  const get = vi.fn<ScanTransport['get']>(async (id) => {
    const status = scans.find((entry) => entry.scanId === id);
    if (!status) throw new ScanNotFoundError();
    const rows = componentsById[id];
    return rows ? sbomStatus(status, rows.length) : status;
  });
  const sbom = vi.fn<ScanTransport['sbom']>(async (id, _cursor, _signal, query) => {
    const status = scans.find((entry) => entry.scanId === id);
    const components = componentsById[id];
    if (!status?.imageReference || status.platform !== platform || !query || !components)
      throw new Error('Unexpected SBOM request');
    return {
      outcome: 'checked',
      coverage: 'image',
      image: status.imageReference,
      platform: status.platform,
      os: { name: 'alpine', version: '3.21' },
      componentCount: components.length,
      scannerVersion: 'test',
      checkedAt,
      components,
      nextCursor: null,
      page: {
        ...normalizeReportQuery('sbom', query),
        version: 1,
        offset: 0,
        totalCount: components.length,
        returnedCount: components.length,
        matchedCount: components.length,
      },
    };
  });
  const list = vi.fn(unavailableScanTransport.list);
  const create = vi.fn(unavailableScanTransport.create);
  const listPage = vi.fn(unavailableScanTransport.listPage!);
  const transport: ScanTransport = {
    ...unavailableScanTransport,
    capabilities: { ...unavailableScanTransport.capabilities, list: true },
    get,
    sbom,
    list,
    create,
    listPage,
  };
  return { transport, get, sbom, list, listPage, create };
}

type Props = React.ComponentProps<typeof ScanPackageImpact>;
function mount(
  calls: ReturnType<typeof makeTransport>,
  scans: ScanSummary[],
  overrides: Partial<Props> = {},
) {
  let props: Props = {
    transport: calls.transport,
    scans,
    complete: false,
    scope: ['live-scans', 1, 'first-owner'],
    demo: false,
    ...overrides,
  };
  const tree = () => (
    <MemoryRouter>
      <ScanPackageImpact {...props} />
    </MemoryRouter>
  );
  const view = render(tree());
  open();
  return (changes: Partial<Props>) => {
    props = { ...props, ...changes };
    view.rerender(tree());
  };
}

const open = () => fireEvent.click(screen.getByText('Проверить пакет в образах'));
const input = (name: string) => screen.getByRole('textbox', { name });
const images = () => input('Образы и платформы');
const selection = (name: string) => screen.getByRole('radio', { name });
const submit = () => screen.getByRole('button', { name: 'Проверить пакет' });
const save = () => screen.queryByRole('button', { name: 'Сохранить в лист проверки' });
const releaseLine = (entry: ScanSummary, targetPlatform = entry.platform) =>
  `${entry.targetLabel} ${targetPlatform}`;
const group = (name: RegExp) => within(screen.getByRole('region', { name }));
const ready = () => screen.findByRole('heading', { name: 'Результаты поиска пакета' });
function fillQuery() {
  fireEvent.change(screen.getByRole('combobox', { name: 'Экосистема' }), {
    target: { value: pkg.ecosystem },
  });
  fireEvent.change(input('Имя пакета'), { target: { value: ` ${pkg.name} ` } });
  fireEvent.change(input('Точная версия'), { target: { value: pkg.version } });
}
function fillRelease(value: string) {
  fireEvent.click(selection('Состав релиза'));
  fireEvent.change(images(), { target: { value } });
  fillQuery();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

afterEach(cleanup);

it('needs an explicit area and checks only the exact release targets, with three distinct outcomes and safe evidence', async () => {
  const newestActive = scan('active', 1, { state: 'running' });
  const found = scan('saved/one', 1);
  const absent = scan('absent', 2);
  const failed = scan('failed', 3, { state: 'failed' });
  const notFound = scan('not-found', 4);
  const wrongPlatform = scan('wrong-platform', 5, { platform: 'linux/arm64/v8' });
  const wrongRepository = scan('wrong-repo', 6);
  const wrongDigest = scan('different-digest', 7);
  const tag = scan('tag-only', 8, { targetLabel: 'registry-1.docker.io/demo/worker:stable' });
  const unopened = scan('unlisted-in-release', 9);
  const scans = [
    newestActive,
    found,
    absent,
    failed,
    scan('older-success', 3),
    notFound,
    wrongPlatform,
    wrongRepository,
    wrongDigest,
    tag,
    unopened,
  ];
  const otherVersion = { ...pkg, version: '1.0+older' };
  const calls = makeTransport(scans, {
    [found.scanId]: [pkg, otherVersion],
    absent: [otherVersion, { ...pkg, ecosystem: 'pypi' }],
    'older-success': [pkg],
  });

  const originalGet = calls.get.getMockImplementation()!;
  calls.get.mockImplementation(async (id, signal) => {
    if (id === failed.scanId)
      return {
        ...failed,
        perCheck: { sbom: { check: 'sbom', coverage: 'image', outcome: 'failed', checkedAt } },
      };
    if (id === notFound.scanId) throw new ScanNotFoundError();
    return originalGet(id, signal);
  });
  const onSaveBulletin = vi.fn();
  mount(calls, scans, { onSaveBulletin });
  fillQuery();
  expect(selection('Состав релиза')).not.toBeChecked();
  expect(selection('Загруженная история')).not.toBeChecked();
  fireEvent.click(submit());
  expect(screen.getByRole('alert')).toHaveTextContent('Выберите область поиска');
  expect(calls.get).not.toHaveBeenCalled();
  expect(save()).not.toBeInTheDocument();

  const unknownRepo = scan('request-only', 6, {
    targetLabel: wrongRepository.targetLabel.replace('/worker@', '/other@'),
  });
  const targets = [
    found,
    absent,
    failed,
    notFound,
    { ...wrongPlatform, platform },
    unknownRepo,
    scan('missing-digest', 18),
    scan('missing-pin', 8),
  ];
  fillRelease(targets.map((target) => releaseLine(target)).join('\n'));
  fireEvent.click(submit());
  await ready();
  expect(calls.get.mock.calls.map(([id]) => id)).toEqual([
    found.scanId,
    absent.scanId,
    failed.scanId,
    notFound.scanId,
  ]);
  expect(calls.sbom.mock.calls.map(([id]) => id)).toEqual([found.scanId, absent.scanId]);
  expect(calls.list).not.toHaveBeenCalled();
  expect(calls.listPage).not.toHaveBeenCalled();
  expect(calls.create).not.toHaveBeenCalled();
  expect(screen.getByText(/История загружена не полностью/)).toBeVisible();

  const foundGroup = group(/^Версия найдена \(1\)$/);
  expect(foundGroup.getByText(found.targetLabel)).toBeVisible();
  expect(foundGroup.getByText(platform)).toBeVisible();
  expect(foundGroup.getByText(checkedAt)).toHaveAttribute('datetime', checkedAt);
  const exactLink = foundGroup.getByRole('link', { name: `Открыть версию ${pkg.version} в SBOM` });
  const href = exactLink.getAttribute('href')!;
  expect(href.split('#')[0]).toBe('/scans/saved%2Fone');
  expect(parseScanReportEvidence(new URL(href, 'https://test.invalid').hash)).toEqual({
    kind: 'sbom',
    row: pkg,
  });
  expect(
    foundGroup.getByRole('link', { name: `Открыть версию ${otherVersion.version} в SBOM` }),
  ).toBeVisible();

  const absentGroup = group(/^Не найдена в проверенном SBOM \(1\)$/);
  expect(absentGroup.getByRole('link', { name: 'Открыть весь отчёт' })).toHaveAttribute(
    'href',
    '/scans/absent',
  );
  expect(
    absentGroup.queryByRole('link', { name: `Открыть версию ${pkg.version} в SBOM` }),
  ).not.toBeInTheDocument();
  const unavailableGroup = group(/^Нет достоверного SBOM \(6\)$/);
  expect(unavailableGroup.getAllByRole('link')).toHaveLength(1);
  expect(unavailableGroup.getByRole('link')).toHaveAttribute('href', '/scans/failed');
  expect(unavailableGroup.getByText(checkedAt)).toBeVisible();
  expect(unavailableGroup.getByText('Выбранная запись недоступна.')).toBeVisible();
  expect(unavailableGroup.getAllByText(/В загруженной истории нет записи/)).toHaveLength(4);
  expect(onSaveBulletin).not.toHaveBeenCalled();
  fireEvent.click(save()!);
  expect(onSaveBulletin).toHaveBeenCalledExactlyOnceWith({
    query: pkg,
    images: targets.map((target) => ({ image: target.targetLabel, platform: target.platform })),
  });
});

it('caps history at unique pinned pairs, keeps uncovered pairs separate and freezes the scope until the next submit', async () => {
  const withNoPackage = scan('empty-for-query', 0);
  const activeOnly = scan('active', 1, { state: 'running' });
  const page = Array.from({ length: PACKAGE_LOOKUP_LIMIT }, (_, i) => scan(`scan-${i}`, i + 2));
  const scans = [
    withNoPackage,
    scan('duplicate', 0),
    activeOnly,
    ...page,
    scan('second-platform', 2, { platform: 'linux/arm64' }),
    scan('digest-mismatch', 20, { digest: page[0].digest }),
  ];
  const calls = makeTransport(scans, { 'empty-for-query': [{ ...pkg, name: '@team/unrelated' }] });
  const onSaveBulletin = vi.fn();
  const update = mount(calls, scans, { onSaveBulletin });
  fireEvent.click(selection('Загруженная история'));
  fillQuery();
  fireEvent.click(submit());
  await ready();
  expect(screen.getByText(/Выборка: 12 из 15/)).toHaveTextContent(
    'лимит — 12. Часть пар не входит в выборку из-за лимита.',
  );
  expect(calls.get.mock.calls.map(([id]) => id)).toEqual([
    withNoPackage.scanId,
    ...page.slice(0, 10).map(({ scanId }) => scanId),
  ]);
  expect(
    group(/^Не найдена в проверенном SBOM \(1\)$/).getByText('В этом SBOM нет версий указанного пакета.'),
  ).toBeVisible();
  expect(group(/^Нет достоверного SBOM \(11\)$/).getByText(/только незавершённые проверки/)).toBeVisible();
  expect(save()).not.toBeInTheDocument();
  update({ scans: [withNoPackage], complete: true });
  expect(screen.getByText(/Выборка: 12 из 15/)).toBeVisible();
  expect(screen.getByText(/История загружена не полностью/)).toBeVisible();
  fireEvent.click(submit());
  await ready();
  expect(screen.getByText(/Выборка: 1 из 1/)).toBeVisible();
  expect(screen.queryByText(/История загружена не полностью/)).not.toBeInTheDocument();
});

it('does not turn a changed status identity or an incomplete report into absence or a report link', async () => {
  const foreign = scan('foreign', 1);
  const incomplete = scan('incomplete', 2);
  const reopened = scan('reopened', 3);
  const scans = [foreign, incomplete, reopened];
  const calls = makeTransport(scans, { incomplete: [pkg] });
  const originalGet = calls.get.getMockImplementation()!;
  calls.get.mockImplementation(async (id, signal) => {
    if (id === foreign.scanId) return { ...foreign, scanId: 'different-owner-record' };
    if (id === reopened.scanId) return { ...reopened, state: 'running' };
    return originalGet(id, signal);
  });
  const originalSbom = calls.sbom.getMockImplementation()!;
  calls.sbom.mockImplementation(async (...args) => ({
    ...(await originalSbom(...args)),
    nextCursor: 'broken',
  }));
  mount(calls, scans);
  fillRelease(scans.map((target) => releaseLine(target)).join('\n'));
  fireEvent.click(submit());
  await ready();
  expect(group(/^Нет достоверного SBOM \(3\)$/).queryByRole('link')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Не найдена в проверенном SBOM (0)' })).toBeVisible();
  expect(calls.sbom.mock.calls.map(([id]) => id)).toEqual([incomplete.scanId]);
});

it('rejects all rows on invalid or oversized release input and clears a previously valid draft on edit', async () => {
  const row = scan('no-sbom', 1);
  const validLine = releaseLine(row);
  const calls = makeTransport([row]);
  const onSaveBulletin = vi.fn();
  mount(calls, [row], { onSaveBulletin });
  fillRelease(`${validLine}\n\nregistry-1.docker.io/demo/worker:stable linux/amd64`);
  fireEvent.click(submit());
  expect(screen.getByRole('alert')).toHaveTextContent('Строка 3: нужна полная ссылка');
  expect(images()).toHaveAttribute('aria-invalid', 'true');
  expect(save()).not.toBeInTheDocument();
  fireEvent.change(images(), {
    target: {
      value: Array(MAX_RELEASE_LINES + 1)
        .fill(validLine)
        .join('\n'),
    },
  });
  fireEvent.click(submit());
  expect(screen.getByRole('alert')).toHaveTextContent(`не больше ${MAX_RELEASE_LINES}`);
  fireEvent.change(images(), { target: { value: validLine.padEnd(MAX_RELEASE_INPUT_LENGTH + 1, ' ') } });
  fireEvent.click(submit());
  expect(screen.getByRole('alert')).toHaveTextContent(`до ${MAX_RELEASE_INPUT_LENGTH} символов`);
  expect(calls.get).not.toHaveBeenCalled();
  expect(onSaveBulletin).not.toHaveBeenCalled();

  fireEvent.change(images(), { target: { value: `${validLine}\n${validLine}` } });
  fireEvent.click(submit());
  await ready();
  expect(calls.get).toHaveBeenCalledTimes(1);
  fireEvent.click(save()!);
  expect(onSaveBulletin).toHaveBeenCalledExactlyOnceWith({
    query: pkg,
    images: Array(2).fill({ image: row.targetLabel, platform }),
  });
  fireEvent.change(input('Имя пакета'), { target: { value: 'invalid name' } });
  expect(save()).not.toBeInTheDocument();
  fireEvent.click(submit());
  expect(screen.getByRole('alert')).toHaveTextContent('без внутренних пробелов');
  expect(calls.get).toHaveBeenCalledTimes(1);
  expect(onSaveBulletin).toHaveBeenCalledTimes(1);
});

it('remains keyboard operable, prevents a duplicate submit and aborts on area change', async () => {
  const user = userEvent.setup();
  const row = scan('deferred', 1);
  const calls = makeTransport([row]);
  const deferredGet = deferred<ScanStatus>();
  calls.get.mockReturnValue(deferredGet.promise);
  mount(calls, [row]);
  selection('Состав релиза').focus();
  await user.keyboard('{ArrowRight}');
  expect(selection('Загруженная история')).toBeChecked();
  fillQuery();
  submit().focus();
  await user.keyboard('{Enter}{Enter}');
  expect(submit()).toHaveFocus();
  expect(submit()).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('Читаем сохранённые SBOM');
  expect(calls.get).toHaveBeenCalledTimes(1);
  const signal = calls.get.mock.calls[0][1];
  await user.click(selection('Состав релиза'));
  expect(signal?.aborted).toBe(true);
  await act(async () => {
    deferredGet.resolve(sbomStatus(row, 1));
  });
  expect(calls.sbom).not.toHaveBeenCalled();
  expect(screen.queryByRole('heading', { name: 'Результаты поиска пакета' })).not.toBeInTheDocument();
});

it('erases rendered evidence, input and late responses after a session change even on the same transport', async () => {
  const row = scan('owner-private', 1);
  const calls = makeTransport([row], { [row.scanId]: [pkg] });
  const update = mount(calls, [row], { onSaveBulletin: vi.fn() });
  fillRelease(releaseLine(row));
  fireEvent.click(submit());
  await ready();
  expect(screen.getByRole('link')).toHaveAttribute('href', expect.stringContaining(row.scanId));
  update({ scope: ['live-scans', 2, 'second-owner'] });
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  open();
  expect(input('Имя пакета')).toHaveValue('');
  expect(selection('Состав релиза')).not.toBeChecked();
  expect(save()).not.toBeInTheDocument();

  const deferredGet = deferred<ScanStatus>();
  calls.get.mockReturnValueOnce(deferredGet.promise);
  fillRelease(releaseLine(row));
  fireEvent.click(submit());
  const signal = calls.get.mock.calls.at(-1)?.[1];
  update({ scope: ['live-scans', 3, 'second-owner'], scans: [] });
  expect(signal?.aborted).toBe(true);
  open();
  await act(async () => {
    deferredGet.resolve(sbomStatus(row, 1));
  });
  expect(calls.sbom).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('heading', { name: 'Результаты поиска пакета' })).not.toBeInTheDocument();
  expect(save()).not.toBeInTheDocument();
});

it.each([401, 403] as const)('discards all report results after an access error (%s)', async (status) => {
  const allowed = scan('allowed', 1);
  const denied = scan('denied', 2);
  const scans = [allowed, denied];
  const calls = makeTransport(scans, { allowed: [pkg] });
  const onSaveBulletin = vi.fn();
  mount(calls, scans, { onSaveBulletin });
  fillRelease(releaseLine(allowed));
  fireEvent.click(submit());
  await ready();
  expect(screen.getByRole('link')).toBeInTheDocument();
  calls.get.mockRejectedValueOnce(new ScanAccessError(status));
  fireEvent.change(images(), { target: { value: scans.map((target) => releaseLine(target)).join('\n') } });
  fireEvent.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent(
    status === 401 ? 'Сессия больше не действует' : 'Нет доступа к сохранённым отчётам',
  );
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Результаты поиска пакета' })).not.toBeInTheDocument();
  fireEvent.click(save()!);
  expect(onSaveBulletin).toHaveBeenCalledExactlyOnceWith({
    query: pkg,
    images: scans.map(({ targetLabel: image }) => ({ image, platform })),
  });
});

it('reports zero eligible targets without querying or implying the package is absent', async () => {
  const calls = makeTransport([]);
  mount(calls, []);
  fireEvent.click(selection('Загруженная история'));
  fillQuery();
  fireEvent.click(submit());
  expect(await screen.findByText(/Поиск по SBOM не выполнялся/)).toBeVisible();
  expect(screen.getByText(/Выборка: 0 из 0/)).toBeVisible();
  expect(screen.getByText(/История загружена не полностью/)).toBeVisible();
  expect(calls.get).not.toHaveBeenCalled();
});
