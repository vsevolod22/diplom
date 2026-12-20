import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanListPage } from '@/pages/scans/ScanListPage';
import { ScanHistoryWorkspace } from '@/pages/scans/ScanHistoryWorkspace/ScanHistoryWorkspace';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import {
  parseCurrentList,
  parseCurrentStatus,
  type ScanSummary,
  type ScanTransport,
} from '@/shared/api/scans/scanTransport';

const busyDigest = `sha256:${'b'.repeat(64)}`;
const nginxDigest = `sha256:${'c'.repeat(64)}`;
const busyImage = `registry-1.docker.io/library/busybox@${busyDigest}`;
const nginxImage = `registry-1.docker.io/library/nginx@${nginxDigest}`;
const busyId = '00000000-0000-4000-8000-000000000011';
const nginxId = '00000000-0000-4000-8000-000000000012';
const extraId = '00000000-0000-4000-8000-000000000013';
const platform = 'linux/amd64';
const busyLine = `${busyImage} ${platform}`;
const nginxLine = `${nginxImage} ${platform}`;
const listTrigger = 'Сверить образы релиза';
const coverageTrigger = 'Сверить охват релиза';
const resultList = 'Результаты сверки образов';
const coverageResults = 'Охват сервисов релиза';

const saved = (
  scanId: string,
  image: string,
  digest: string,
  state: ScanSummary['state'] = 'partial',
): ScanSummary => ({
  scanId,
  state,
  targetLabel: image,
  digest,
  platform,
});
const pageOf = (scans: ScanSummary[], nextCursor: string | null = null) =>
  parseCurrentList({ scans, nextCursor });
const fullPage = pageOf([saved(busyId, busyImage, busyDigest), saved(nginxId, nginxImage, nginxDigest)]);

function coverageStatus(scan: ScanSummary) {
  const sbom = { check: 'sbom', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_TIMEOUT' };
  const secret = {
    check: 'secret',
    coverage: 'image',
    outcome: 'checked',
    findingCount: 1,
    errorCode: null,
    scannerVersion: null,
  };

  return parseCurrentStatus({
    scanId: scan.scanId,
    state: scan.state,
    digest: scan.digest!,
    platform: scan.platform!,
    imageReference: scan.targetLabel,
    profile: PUBLIC_IMAGE_PROFILE,
    checks: ['secret', 'sbom'],
    perCheck: { secret, sbom },
    result: null,
  });
}

function ReportPage() {
  const { scanId } = useParams();
  const navigate = useNavigate();

  return (
    <main>
      <h1>Отчёт проверки</h1>
      <p>{decodeURIComponent(scanId ?? '')}</p>
      <button type="button" onClick={() => navigate(-1)}>
        Назад
      </button>
      <button type="button" onClick={() => navigate('/scans?view=image-tools')}>
        Новый список
      </button>
    </main>
  );
}

type ListPage = NonNullable<ScanTransport['listPage']>;

function Workspace() {
  const tools = useLocation().search === '?view=image-tools';

  return (
    <ScanHistoryWorkspace activeTab={tools ? 'image-tools' : 'history'}>
      {tools ? <ScanListPage embedded /> : <p>Все проверки</p>}
    </ScanHistoryWorkspace>
  );
}

function mountRoute({
  listPage,
  get = vi.fn<ScanTransport['get']>(),
  owner = 'alice',
  workspace = false,
}: {
  listPage: ListPage;
  get?: ScanTransport['get'];
  owner?: string;
  workspace?: boolean;
}) {
  const client = new QueryClient();
  transitionScanSession(owner, client, true);
  const session = scanSession();
  const scope = ['live-scans', session.generation, owner] as const;
  const transport: ScanTransport = {
    ...unavailableScanTransport,
    kind: 'live',
    capabilities: { ...unavailableScanTransport.capabilities, list: true },
    listPage,
    get,
    list: vi.fn<ScanTransport['list']>(),
    create: vi.fn<ScanTransport['create']>(),
  };
  const tree = (live: LiveContext) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/scans?view=image-tools']}>
        <LiveScanContext.Provider value={live}>
          <Routes>
            <Route path="/scans" element={workspace ? <Workspace /> : <ScanListPage embedded />} />
            <Route path="/scans/:scanId" element={<ReportPage />} />
          </Routes>
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree({ scope, transport }));

  return {
    client,
    get,
    live: { scope, transport },
    rerender: (live: LiveContext) => view.rerender(tree(live)),
  };
}

const imageInput = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Образы и платформы' });
const coverageInput = () =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Сервисы и требуемые проверки' });

async function openDetails(name: string) {
  const trigger = await screen.findByRole('button', { name });
  fireEvent.click(trigger);

  return trigger;
}

const imageDetails = () => imageInput().closest('details')!;
const coverageDetails = () => coverageInput().closest('details')!;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('keeps both open forms and the image result when returning via workspace tabs', async () => {
  const user = userEvent.setup();
  const { get } = mountRoute({ listPage: vi.fn().mockResolvedValue(fullPage), workspace: true });
  await openDetails(listTrigger);
  fireEvent.change(imageInput(), { target: { value: busyLine } });
  fireEvent.click(screen.getByRole('button', { name: 'Сверить' }));
  await openDetails(coverageTrigger);
  const value = `api ${busyLine} secret\nworker ${nginxLine} sbom`;
  fireEvent.change(coverageInput(), { target: { value } });
  await user.click(screen.getByRole('tab', { name: 'История' }));
  expect(screen.getByText('Все проверки')).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'Инструменты образов' }));
  expect(await screen.findByRole('link', { name: 'Открыть отчёт — строка 1' })).toHaveAttribute(
    'href',
    `/scans/${busyId}`,
  );
  expect(imageInput()).toHaveValue(busyLine);
  expect(coverageInput()).toHaveValue(value);
  expect(imageDetails()).toHaveAttribute('open');
  expect(coverageDetails()).toHaveAttribute('open');
  expect(get).not.toHaveBeenCalled();
});

it('keeps the image list, disclosure and results across a report and Back, so the next report opens in one click', async () => {
  const user = userEvent.setup();
  const listPage = vi.fn<ListPage>().mockResolvedValue(fullPage);
  const { get } = mountRoute({ listPage });

  await openDetails(listTrigger);
  const value = `${busyLine}\n${nginxLine}`;
  fireEvent.change(imageInput(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Сверить' }));
  const results = within(screen.getByRole('list', { name: resultList }));
  expect(results.getByRole('link', { name: 'Открыть отчёт — строка 1' })).toHaveAttribute(
    'href',
    `/scans/${busyId}`,
  );
  expect(results.getByRole('link', { name: 'Открыть отчёт — строка 2' })).toHaveAttribute(
    'href',
    `/scans/${nginxId}`,
  );
  expect(screen.getByText(/Строк с точным совпадением: 2/)).toBeVisible();

  await user.click(results.getByRole('link', { name: 'Открыть отчёт — строка 1' }));
  expect(await screen.findByRole('heading', { name: 'Отчёт проверки' })).toBeVisible();
  expect(screen.getByText(busyId)).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Назад' }));
  const restored = within(await screen.findByRole('list', { name: resultList }));
  expect(imageDetails()).toHaveAttribute('open');
  expect(imageInput()).toHaveValue(value);
  expect(restored.getByRole('link', { name: 'Открыть отчёт — строка 1' })).toHaveAttribute(
    'href',
    `/scans/${busyId}`,
  );
  const next = restored.getByRole('link', { name: 'Открыть отчёт — строка 2' });
  expect(next).toHaveAttribute('href', `/scans/${nginxId}`);
  expect(get).not.toHaveBeenCalled();

  await user.click(next);
  expect(await screen.findByRole('heading', { name: 'Отчёт проверки' })).toBeVisible();
  expect(screen.getByText(nginxId)).toBeVisible();
  expect(listPage).toHaveBeenCalledTimes(2);
});

it('keeps the coverage manifest, disclosure and results across a report and Back without rereading reports', async () => {
  const user = userEvent.setup();
  const listPage = vi.fn<ListPage>().mockResolvedValue(fullPage);
  const get = vi.fn<ScanTransport['get']>(async (scanId) => {
    const scan = fullPage.scans.find((entry) => entry.scanId === scanId);

    if (!scan) {
      throw new Error('Unexpected scan');
    }

    return coverageStatus(scan);
  });
  mountRoute({ listPage, get });

  await openDetails(coverageTrigger);
  const value = [`web ${busyLine} sbom,vuln-os`, `worker ${nginxLine} sbom,vuln-os`].join('\n');
  fireEvent.change(coverageInput(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Сверить охват' }));
  const region = within(await screen.findByRole('region', { name: coverageResults }));
  expect(region.getByRole('heading', { name: 'web' })).toBeVisible();
  expect(region.getByRole('heading', { name: 'worker' })).toBeVisible();
  expect(region.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
    `/scans/${busyId}`,
    `/scans/${busyId}`,
    `/scans/${nginxId}`,
    `/scans/${nginxId}`,
  ]);
  expect(get.mock.calls.map(([scanId]) => scanId)).toEqual([busyId, nginxId]);

  await user.click(region.getAllByRole('link')[0]);
  expect(await screen.findByRole('heading', { name: 'Отчёт проверки' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Назад' }));

  const restored = within(await screen.findByRole('region', { name: coverageResults }));
  expect(coverageDetails()).toHaveAttribute('open');
  expect(coverageInput()).toHaveValue(value);
  expect(restored.getByRole('heading', { name: 'web' })).toBeVisible();
  expect(restored.getByRole('heading', { name: 'worker' })).toBeVisible();
  expect(restored.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
    `/scans/${busyId}`,
    `/scans/${busyId}`,
    `/scans/${nginxId}`,
    `/scans/${nginxId}`,
  ]);
  expect(get.mock.calls.map(([scanId]) => scanId)).toEqual([busyId, nginxId]);

  await user.click(restored.getAllByRole('link')[2]);
  expect(await screen.findByRole('heading', { name: 'Отчёт проверки' })).toBeVisible();
  expect(screen.getByText(nginxId)).toBeVisible();
});

it('keeps the draft but drops coverage results and does not reread when history changes on return', async () => {
  const user = userEvent.setup();
  const first = pageOf([saved(busyId, busyImage, busyDigest)]);
  const changed = pageOf([saved(busyId, busyImage, busyDigest), saved(extraId, busyImage, busyDigest)]);
  const listPage = vi.fn<ListPage>().mockResolvedValueOnce(first).mockResolvedValueOnce(changed);
  const get = vi.fn<ScanTransport['get']>(async (scanId) => {
    const scan = first.scans.find((entry) => entry.scanId === scanId);

    if (!scan) {
      throw new Error('Unexpected scan');
    }

    return coverageStatus(scan);
  });
  mountRoute({ listPage, get });

  await openDetails(coverageTrigger);
  const value = `web ${busyLine} sbom`;
  fireEvent.change(coverageInput(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Сверить охват' }));
  const region = await screen.findByRole('region', { name: coverageResults });
  await user.click(within(region).getByRole('link'));
  expect(await screen.findByRole('heading', { name: 'Отчёт проверки' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Назад' }));

  expect(await screen.findByText('Список отчётов изменился. Повторите сверку.')).toBeVisible();
  expect(coverageDetails()).toHaveAttribute('open');
  expect(coverageInput()).toHaveValue(value);
  expect(screen.queryByRole('region', { name: coverageResults })).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(1);
  expect(listPage).toHaveBeenCalledTimes(2);
});

it('recomputes restored image links against changed history instead of keeping stale results', async () => {
  const user = userEvent.setup();
  const first = fullPage;
  const changed = pageOf([saved(nginxId, nginxImage, nginxDigest)]);
  const listPage = vi.fn<ListPage>().mockResolvedValueOnce(first).mockResolvedValueOnce(changed);
  mountRoute({ listPage });

  await openDetails(listTrigger);
  const value = `${busyLine}\n${nginxLine}`;
  fireEvent.change(imageInput(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Сверить' }));
  const results = within(screen.getByRole('list', { name: resultList }));
  await user.click(results.getByRole('link', { name: 'Открыть отчёт — строка 1' }));
  expect(await screen.findByRole('heading', { name: 'Отчёт проверки' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Назад' }));

  const restored = within(await screen.findByRole('list', { name: resultList }));
  expect(imageDetails()).toHaveAttribute('open');
  expect(imageInput()).toHaveValue(value);
  expect(restored.queryByRole('link', { name: 'Открыть отчёт — строка 1' })).not.toBeInTheDocument();
  expect(restored.getByRole('link', { name: 'Открыть отчёт — строка 2' })).toHaveAttribute(
    'href',
    `/scans/${nginxId}`,
  );
  expect(restored.getByText('В полной истории отчёта нет.')).toBeVisible();
});

it('does not carry the tool draft to a new history visit or another session', async () => {
  const user = userEvent.setup();
  const listPage = vi.fn<ListPage>().mockResolvedValue(fullPage);
  const mounted = mountRoute({ listPage });

  await openDetails(listTrigger);
  const value = busyLine;
  fireEvent.change(imageInput(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Сверить' }));
  const results = within(screen.getByRole('list', { name: resultList }));
  await user.click(results.getByRole('link', { name: 'Открыть отчёт — строка 1' }));
  expect(await screen.findByRole('heading', { name: 'Отчёт проверки' })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Новый список' }));
  await screen.findByRole('heading', { name: 'Инструменты образов' });
  const freshTrigger = await screen.findByRole('button', { name: listTrigger });
  expect(imageDetails()).not.toHaveAttribute('open');
  fireEvent.click(freshTrigger);
  expect(imageDetails()).toHaveAttribute('open');
  expect(imageInput()).toHaveValue('');
  expect(screen.queryByRole('list', { name: resultList })).not.toBeInTheDocument();

  fireEvent.change(imageInput(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Сверить' }));
  expect(within(await screen.findByRole('list', { name: resultList })).getByRole('link')).toBeVisible();

  await act(async () => {
    transitionScanSession('bob', mounted.client, true);
  });
  const current = scanSession();
  const nextLive: LiveContext = {
    scope: ['live-scans', current.generation, 'bob'],
    transport: { ...mounted.live.transport, listPage },
  };
  mounted.rerender(nextLive);
  await screen.findByRole('heading', { name: 'Инструменты образов' });
  const nextTrigger = await screen.findByRole('button', { name: listTrigger });
  expect(imageDetails()).not.toHaveAttribute('open');
  fireEvent.click(nextTrigger);
  expect(imageDetails()).toHaveAttribute('open');
  expect(imageInput()).toHaveValue('');
  expect(screen.queryByRole('list', { name: resultList })).not.toBeInTheDocument();
  await waitFor(() => expect(listPage).toHaveBeenCalled());
});
