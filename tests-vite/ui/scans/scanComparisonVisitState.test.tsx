import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanComparePage } from '@/pages/scans/ScanComparePage';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import {
  compareDemoIds,
  compareDemoScans,
  compareDemoStatus,
} from '@/shared/api/scans/scanComparisonFixture';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';

const releaseSummary = 'Сводка проверки релиза';
const bulletinSummary = 'Проверить версию пакета из бюллетеня';
const clients: QueryClient[] = [];
const aId = '00000000-0000-4000-8000-0000000000a1';
const bId = '00000000-0000-4000-8000-0000000000b1';

function liveTransport(): LiveContext['transport'] {
  const demo = (id: string) => (id === aId ? compareDemoIds.a : compareDemoIds.b);
  const scans = compareDemoScans()
    .filter((scan) => scan.scanId === compareDemoIds.a || scan.scanId === compareDemoIds.b)
    .map((scan) => ({ ...scan, scanId: scan.scanId === compareDemoIds.a ? aId : bId }));

  return {
    ...fixtureScanTransport,
    kind: 'live',
    capabilities: { list: true, create: false, cancel: false, events: false },
    async listPage() {
      return { scans, nextCursor: null };
    },
    async get(id, signal) {
      signal?.throwIfAborted();

      return { ...compareDemoStatus(demo(id)), scanId: id };
    },
    results: (id, ...args) => fixtureScanTransport.results(demo(id), ...args),
    sbom: (id, ...args) => fixtureScanTransport.sbom(demo(id), ...args),
    vuln: (id, ...args) => fixtureScanTransport.vuln(demo(id), ...args),
  };
}

function mountCompare(demo: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const base = demo ? '/demo/scans' : '/scans';
  const query = demo ? `a=${compareDemoIds.a}&b=${compareDemoIds.b}` : `a=${aId}&b=${bId}`;
  const router = createMemoryRouter(
    [
      { path: `${base}/compare`, element: <ScanComparePage demo={demo} /> },
      { path: base, element: <div>История</div> },
      { path: `${base}/:scanId`, element: <ScanDetailPage demo={demo} /> },
    ],
    { initialEntries: [`${base}/compare?${query}`] },
  );
  const transport = liveTransport();
  const session = { generation: 1, subject: 'visit-owner' };
  const view = render(
    <QueryClientProvider client={client}>
      {demo ? (
        <RouterProvider router={router} />
      ) : (
        <LiveScanContext.Provider
          value={{ scope: ['live-scans', session.generation, session.subject], transport }}
        >
          <RouterProvider router={router} />
        </LiveScanContext.Provider>
      )}
    </QueryClientProvider>,
  );

  return { ...view, router, client, transport };
}

async function fillAndOpenEvidence(router: ReturnType<typeof mountCompare>['router']) {
  const user = userEvent.setup();
  const card = within(await screen.findByRole('region', { name: releaseSummary }));
  await user.click(card.getByText(bulletinSummary));
  const details = card.getByText(bulletinSummary).closest('details')!;
  expect(details).toHaveAttribute('open');
  await user.selectOptions(card.getByRole('combobox', { name: 'Экосистема' }), 'npm');
  await user.type(card.getByRole('textbox', { name: 'Имя пакета' }), 'example-web');
  await user.type(card.getByRole('textbox', { name: 'Точная версия' }), '1.0.0');
  await user.click(card.getByRole('button', { name: 'Сверить с SBOM' }));
  expect(card.getByRole('link', { name: 'Точная запись SBOM A' })).toBeVisible();
  expect(card.getByRole('link', { name: 'Охват SBOM в B' })).toHaveAttribute(
    'href',
    expect.stringContaining('#report-coverage-heading'),
  );
  await user.click(card.getByRole('link', { name: 'Точная запись SBOM A' }));
  expect(await screen.findByRole('heading', { name: 'Запись из SBOM' })).toBeVisible();
  expect(router.state.location.hash).toContain('#scan-evidence?kind=sbom');
  await act(async () => {
    await router.navigate(-1);
  });
  const restored = within(await screen.findByRole('region', { name: releaseSummary }));

  return { card: restored, details: restored.getByText(bulletinSummary).closest('details')!, router };
}

beforeEach(() => {
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    client.clear();
  }
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it('retains the chosen direction while visiting history without applying the pair', async () => {
  const { router } = mountCompare(false);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Поменять A и B' }));
  const url = router.state.location.pathname + router.state.location.search;
  await act(() => router.navigate('/scans'));
  await screen.findByText('История');
  await act(() => router.navigate(url));
  await screen.findByText(bulletinSummary);
  const [a, b] = screen.getAllByRole('combobox');
  expect(a).toHaveTextContent(bId);
  expect(b).toHaveTextContent(aId);
  expect(router.state.location.search).toBe(`?a=${aId}&b=${bId}`);
});

it('explicitly reselecting a demo example discards the unapplied selection', async () => {
  mountCompare(true);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Поменять A и B' }));
  expect(screen.getAllByRole('combobox')[0]).toHaveTextContent(compareDemoIds.b);
  await user.click(screen.getByRole('link', { name: 'Обновление пакета' }));
  const [a, b] = screen.getAllByRole('combobox');
  expect(a).toHaveTextContent(compareDemoIds.a);
  expect(b).toHaveTextContent(compareDemoIds.b);
});

it('keeps unsaved text per direction and reconciles the latest version on return from a report', async () => {
  const { router } = mountCompare(false);
  const user = userEvent.setup();
  const field = () => screen.findByRole('textbox', { name: 'Заметка к паре' });
  fireEvent.change(await field(), { target: { value: 'Сохранено' } });
  await user.click(screen.getByRole('button', { name: 'Сохранить заметку' }));
  const key = localStorage.key(0)!;
  fireEvent.change(await field(), { target: { value: 'Мой черновик' } });
  await user.click(screen.getByRole('button', { name: 'Поменять A и B' }));
  await user.click(screen.getByRole('button', { name: 'Сравнить' }));
  expect(await field()).toHaveValue('');
  await act(() => router.navigate(-1));
  expect(await field()).toHaveValue('Мой черновик');
  expect(JSON.parse(localStorage.getItem(key)!).text).toBe('Сохранено');
  const next = JSON.stringify({ version: 1, text: 'Из другой вкладки' });
  localStorage.setItem(key, next);
  fireEvent(window, new StorageEvent('storage', { key, newValue: next }));
  await user.click(screen.getByRole('link', { name: 'Открыть отчёт B' }));
  await waitFor(() => expect(router.state.location.pathname).toBe(`/scans/${bId}`));
  localStorage.setItem(key, JSON.stringify({ version: 1, text: 'Новый вариант' }));
  await act(() => router.navigate(-1));
  expect(await field()).toHaveValue('Мой черновик');
  expect(screen.getByText('Новый вариант')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Оставить мою' })).toBeVisible();
});

it('restores the package filter and open version links after a mode switch and Back', async () => {
  const { router } = mountCompare(true);
  const user = userEvent.setup();
  const packages = () => screen.findByRole('button', { name: 'По пакетам' });
  const link = () => screen.findByRole('link', { name: 'Открыть example-web 1.0.0 в SBOM A' });
  await user.click(await packages());
  await user.click(screen.getByRole('checkbox', { name: 'Только изменения' }));
  await user.click(screen.getByText('npm / example-web', { selector: 'summary strong' }));
  expect(await link()).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'По категориям' }));
  await user.click(await packages());
  expect(screen.getByRole('checkbox', { name: 'Только изменения' })).toBeChecked();
  await user.click(await link());
  await screen.findByRole('heading', { name: 'Запись из SBOM' });
  await act(() => router.navigate(-1));
  expect(await packages()).toHaveAttribute('aria-pressed', 'true');
  expect(await link()).toBeVisible();
  await waitFor(async () => expect(await link()).toHaveFocus());
  expect(window.scrollBy).toHaveBeenCalledOnce();
  expect(screen.getByRole('checkbox', { name: 'Только изменения' })).toBeChecked();
});

it('collapses both passports and reassessment groups when returning to report B’s link', async () => {
  const { router } = mountCompare(true);
  const user = userEvent.setup();
  await act(() =>
    router.navigate(`/demo/scans/compare?a=${compareDemoIds.b}&b=${compareDemoIds.reassessment}&mode=db`),
  );
  await screen.findByText('Переоценка одной сборки (CVE)');
  const disclosures = () => [
    ...screen.getAllByText('Параметры проверки'),
    screen.getByText('Только в B'),
    screen.getByText('В обоих отчётах'),
  ];
  for (const summary of disclosures()) {
    await user.click(summary);
    expect(summary.closest('details')).toHaveAttribute('open');
  }
  await user.click(screen.getByRole('link', { name: 'Открыть отчёт B' }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/demo/scans/${compareDemoIds.reassessment}`),
  );
  await act(() => router.navigate(-1));
  await screen.findByText('Переоценка одной сборки (CVE)');
  for (const summary of disclosures()) {
    expect(summary.closest('details')).not.toHaveAttribute('open');
  }
  await waitFor(() => expect(screen.getByRole('link', { name: 'Открыть отчёт B' })).toHaveFocus());
});

it.each([false, true])('returns retry focus only if the user did not move it (moved: %s)', async (moved) => {
  const { router, transport } = mountCompare(false);
  await screen.findByText(bulletinSummary);
  const sbom = transport.sbom;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(transport, 'sbom')
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementationOnce(async (...args) => {
      await pending;

      return sbom(...args);
    });
  await act(() =>
    router.navigate(`/scans/${aId}#scan-evidence?kind=sbom&ecosystem=npm&name=example-web&version=1.0.0`),
  );
  const retry = await screen.findByRole('button', { name: 'Повторить загрузку' });
  const fullReport = screen.getByRole('link', { name: 'Открыть полный отчёт' });
  const heading = screen.getByRole('heading', { name: 'Запись из SBOM' });
  retry.focus();
  fireEvent.click(retry);
  await waitFor(() => expect(retry).toHaveAttribute('aria-disabled', 'true'));

  if (moved) {
    fullReport.focus();
  }

  release();
  await screen.findByText('Версия по SBOM');
  expect(moved ? fullReport : heading).toHaveFocus();
});

it('rejects invalid and overlong versions intact and preserves the corrected result on hash navigation', async () => {
  const { router } = mountCompare(true);
  const user = userEvent.setup();
  await user.click(await screen.findByText(bulletinSummary));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Экосистема' }), 'npm');
  await user.type(screen.getByRole('textbox', { name: 'Имя пакета' }), 'example-web');
  const version = screen.getByRole('textbox', { name: 'Точная версия' });
  for (const [value, message] of [
    ['1.0 .0', 'Уберите пробелы.'],
    ['a'.repeat(86), 'Допустимо до 80 символов.'],
  ]) {
    fireEvent.change(version, { target: { value } });
    await user.click(screen.getByRole('button', { name: 'Сверить с SBOM' }));
    expect(version).toHaveFocus();
    expect(version).toHaveValue(value);
    expect(version).toHaveAccessibleDescription(message);
    expect(version).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/Точная версия в SBOM:/)).toBeNull();
  }
  fireEvent.change(version, { target: { value: '2.0.0' } });
  await user.click(screen.getByRole('button', { name: 'Сверить с SBOM' }));
  await act(() => router.navigate({ search: router.state.location.search, hash: '#compare-user' }));
  expect(screen.getByRole('textbox', { name: 'Точная версия' })).toHaveValue('2.0.0');
  expect(screen.getByRole('link', { name: 'Точная запись SBOM B' })).toHaveAttribute(
    'href',
    expect.stringContaining('version=2.0.0'),
  );
});

it('announces an unavailable source finding and announces success only after a successful retry', async () => {
  const { router, transport } = mountCompare(false);
  await screen.findByText(bulletinSummary);
  await act(() => router.navigate(`/scans/compare?a=${aId}&finding=a-CVE-2099-1001`));
  vi.spyOn(transport, 'vuln').mockRejectedValueOnce(new Error('offline'));
  await act(() => router.navigate(`/scans/compare?a=${aId}&b=${bId}&finding=a-CVE-2099-1001`));
  await screen.findByText('Сравнение находки недоступно.');
  expect(screen.getByText(/Сравнение находки недоступно. Повторите сравнение./)).toHaveAttribute(
    'role',
    'status',
  );
  expect(screen.queryByText(/Сравнение выбранной находки готово/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Сравнить' }));
  expect(await screen.findByText(/Сравнение выбранной находки готово/)).toHaveAttribute('role', 'status');
});

it.each([true, false])(
  'restores bulletin disclosure, entered fields, executed query and both links after Back in %s mode',
  async (demo) => {
    const { router } = mountCompare(demo);
    const { card, details } = await fillAndOpenEvidence(router);
    expect(details).toHaveAttribute('open');
    expect(card.getByRole('combobox', { name: 'Экосистема' })).toHaveValue('npm');
    expect(card.getByRole('textbox', { name: 'Имя пакета' })).toHaveValue('example-web');
    expect(card.getByRole('textbox', { name: 'Точная версия' })).toHaveValue('1.0.0');
    const result = within(
      card.getByText(/^Точная версия в SBOM: A — найдена, B — не найдена\./).closest('[aria-live]')!,
    );
    expect(result.getByRole('link', { name: 'Точная запись SBOM A' })).toHaveAttribute(
      'href',
      expect.stringContaining('#scan-evidence?kind=sbom&ecosystem=npm&name=example-web&version=1.0.0'),
    );
    expect(result.getByRole('link', { name: 'Охват SBOM в B' })).toHaveAttribute(
      'href',
      expect.stringContaining('#report-coverage-heading'),
    );
    expect(localStorage.length).toBe(0);
  },
);

it('does not carry bulletin state into a different visit or pair', async () => {
  const first = mountCompare(true);
  await fillAndOpenEvidence(first.router);
  first.unmount();
  clients.splice(0).forEach((client) => client.clear());
  const second = mountCompare(true);
  const card = within(await screen.findByRole('region', { name: releaseSummary }));
  expect(card.getByText(bulletinSummary).closest('details')).not.toHaveAttribute('open');
  expect(card.getByRole('combobox', { name: 'Экосистема' })).toHaveValue('');
  expect(card.getByRole('textbox', { name: 'Имя пакета' })).toHaveValue('');
  expect(card.getByRole('textbox', { name: 'Точная версия' })).toHaveValue('');
  expect(card.queryByRole('link', { name: 'Точная запись SBOM A' })).not.toBeInTheDocument();
  second.unmount();
});

it('does not carry bulletin state to a different pair within the same router', async () => {
  const view = mountCompare(true);
  await fillAndOpenEvidence(view.router);
  await act(async () => {
    await view.router.navigate(`/demo/scans/compare?a=${compareDemoIds.a}&b=${compareDemoIds.partial}`);
  });
  const card = within(await screen.findByRole('region', { name: releaseSummary }));
  expect(card.getByText(bulletinSummary).closest('details')).not.toHaveAttribute('open');
  expect(card.getByRole('combobox', { name: 'Экосистема' })).toHaveValue('');
  expect(card.getByRole('textbox', { name: 'Имя пакета' })).toHaveValue('');
  expect(card.getByRole('textbox', { name: 'Точная версия' })).toHaveValue('');
  expect(card.queryByRole('link', { name: 'Точная запись SBOM A' })).not.toBeInTheDocument();
});
