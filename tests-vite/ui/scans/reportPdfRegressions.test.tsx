import { findErrorToast, mountAiToasts } from './aiToasts';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { prepareGitHubReport } from '@/features/report-pdf/model/githubReportDocument';
import { prepareImageReport } from '@/features/report-pdf/model/imageReportDocument';
import { ReportPdfButton } from '@/features/report-pdf/ui/ReportPdfButton/ReportPdfButton';
import { usePdfEvidenceNavigation } from '@/features/report-pdf';
import { GitHubScanHttpError, type GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';

const downloadBlobFile = vi.hoisted(() => vi.fn());
vi.mock('@/shared/utils/downloadBlobFile', () => ({ downloadBlobFile }));
vi.mock('@/features/report-pdf/model/createReportPdf', () => ({
  createReportPdf: async () => new Blob([], { type: 'application/pdf' }),
}));

const scanId = '00000000-0000-4000-8000-000000000001';
const commitUrl = `https://github.com/owner/example/commit/${'a'.repeat(40)}`;
const timestamp = '2026-12-10T10:00:00.000Z';
const staticFinding = { ruleId: 'private-key-format', path: `git-file-${'d'.repeat(64)}`, line: null };
const advisory = (id: string, severity: 'LOW' | 'HIGH' | 'CRITICAL') => ({
  id,
  severity,
  packageName: 'fixture-kit',
  installedVersion: '1.0.0',
  fixedVersion: null,
  manifest: 'package-lock.json',
});

function sourceDocument() {
  const report: GitHubSourceReport = {
    version: 1,
    commitUrl,
    archiveSha256: 'e'.repeat(64),
    checkedAt: timestamp,
    trackedFiles: 25,
    inspectedFiles: 25,
    omittedFiles: 0,
    dependencies: { outcome: 'checked', lockfiles: ['package-lock.json'], packages: [] },
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: timestamp,
      findings: [
        advisory('CVE-2026-1000', 'LOW'),
        advisory('CVE-2026-1001', 'CRITICAL'),
        advisory('CVE-2026-1002', 'HIGH'),
        advisory('CVE-2026-1003', 'CRITICAL'),
      ],
    },
    secrets: {
      outcome: 'partial',
      inspectedFiles: 25,
      findingsComplete: false,
      findings: Array(3).fill(staticFinding),
    },
    configuration: {
      outcome: 'partial',
      inspectedFiles: 21,
      findingsComplete: false,
      findings: Array(2).fill({ ...staticFinding, ruleId: 'dockerfile-root-user' }),
    },
  };

  return prepareGitHubReport({ scanId, commitUrl, state: 'partial', createdAt: timestamp, report });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('retains the saved GitHub severity counts and stable priority order in the PDF', () => {
  const pdf = sourceDocument();
  expect(pdf.facts).toContainEqual({
    label: 'Уязвимости по серьёзности',
    value: 'критические: 2 · высокие: 1 · средние: 0 · низкие: 1 · неизвестные: 0',
  });
  const rows = pdf.findings.find(({ title }) => title === 'Уязвимости зависимостей')?.rows;
  expect(rows?.map(({ title }) => title.split(' · ')[0])).toEqual([
    'CVE-2026-1001',
    'CVE-2026-1003',
    'CVE-2026-1002',
    'CVE-2026-1000',
  ]);
});

it('marks truncated static lists and records their separate inspected-file counts', () => {
  const pdf = sourceDocument();
  expect(pdf.coverage).toEqual(
    expect.arrayContaining([
      {
        label: 'Возможные секреты',
        result: 'Частично · сохранено находок: 3 (список обрезан). Проверено файлов: 25 из 25.',
        tone: 'warning',
      },
      {
        label: 'Конфигурация',
        result: 'Частично · сохранено находок: 2 (список обрезан). Проверено файлов: 21 из 25.',
        tone: 'warning',
      },
    ]),
  );
});

it('explains how to recover from a failed image scan with no completed checks', async () => {
  const pdf = await prepareImageReport(
    { scanId, state: 'failed', checks: ['config'], imageReference: 'nginx:alpine' },
    fixtureScanTransport,
    false,
    new AbortController().signal,
  );
  expect(pdf.plan.join(' ')).toMatch(/Ни одна проверка не завершена.*повторите сканирование/);
  expect(pdf.plan.join(' ')).not.toContain('Нулевой результат');
});

it('distinguishes a requested digest from a verified digest and an inventory from zero findings', async () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  const target = { scanId, digest, platform: 'linux/amd64', imageReference: `library/nginx@${digest}` };
  const signal = new AbortController().signal;
  const failed = await prepareImageReport(
    {
      ...target,
      state: 'failed',
      checks: ['config'],
      perCheck: {
        config: { check: 'config', coverage: 'image', outcome: 'failed', reason: 'OCI_IDENTITY_REJECTED' },
      },
    },
    fixtureScanTransport,
    false,
    signal,
  );
  expect(failed.facts).toContainEqual({ label: 'Заданный digest', value: digest });
  expect(failed.facts).toContainEqual({ label: 'Идентичность образа', value: 'Не подтверждена' });
  const mixed = await prepareImageReport(
    {
      ...target,
      state: 'partial',
      checks: ['config', 'sbom'],
      perCheck: {
        config: { check: 'config', coverage: 'image', outcome: 'failed', reason: 'OCI_IDENTITY_REJECTED' },
        sbom: { check: 'sbom', coverage: 'image', outcome: 'checked', componentCount: 72 },
      },
    },
    fixtureScanTransport,
    false,
    signal,
  );
  expect(mixed.facts).toContainEqual({ label: 'Идентичность образа', value: 'Не подтверждена' });
  const inventory = await prepareImageReport(
    {
      ...target,
      state: 'completed',
      checks: ['sbom'],
      perCheck: { sbom: { check: 'sbom', coverage: 'image', outcome: 'checked', componentCount: 72 } },
    },
    fixtureScanTransport,
    false,
    signal,
  );
  expect(inventory.facts).toContainEqual({ label: 'Проверенный digest', value: digest });
  expect(inventory.plan.join(' ')).toContain('Пакетов: 72');
  expect(inventory.plan.join(' ')).not.toContain('Нулевой результат');
  const clear = await prepareImageReport(
    {
      ...target,
      state: 'completed',
      checks: ['secret'],
      perCheck: { secret: { check: 'secret', coverage: 'image', outcome: 'checked', findingCount: 0 } },
    },
    fixtureScanTransport,
    false,
    signal,
  );
  expect(clear.plan.join(' ')).toContain('Нулевой результат');
});

it('replaces the preceding download description on failure and names omissions on partial success', async () => {
  mountAiToasts();
  const confirm = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));
  const { rerender } = render(
    <ReportPdfButton prepare={sourceDocument} isCurrent={() => true} confirm={confirm} />,
  );
  const button = screen.getByRole('button', { name: 'Скачать PDF' });
  fireEvent.click(button);
  expect(await screen.findByText(/Проверьте загрузки:/)).toHaveTextContent(sourceDocument().filename);
  fireEvent.click(button);
  expect(await findErrorToast(/Не удалось скачать PDF/)).toBeVisible();
  expect(screen.queryByText(/Проверьте загрузки:/)).toBeNull();
  expect(downloadBlobFile).toHaveBeenCalledTimes(1);
  rerender(
    <ReportPdfButton
      prepare={() => ({ ...sourceDocument(), omittedSections: ['Уязвимости пакетов'] })}
      isCurrent={() => true}
    />,
  );
  fireEvent.click(button);
  expect(await screen.findByText('Браузеру передан неполный PDF')).toBeVisible();
  expect(screen.getByText('Пропущены находки: «Уязвимости пакетов».')).toBeVisible();
  expect(downloadBlobFile).toHaveBeenCalledTimes(2);
});

function GuardedReport({
  confirm,
  isCurrent = () => true,
}: {
  confirm: (signal: AbortSignal) => Promise<void>;
  isCurrent?: () => boolean;
}) {
  const guard = usePdfEvidenceNavigation();
  const { hash } = useLocation();

  return (
    <section onClickCapture={guard.onClickCapture}>
      {guard.dialog}
      <ReportPdfButton
        requestRef={guard.requestRef}
        prepare={sourceDocument}
        isCurrent={isCurrent}
        confirm={confirm}
      />
      <Link to="#scan-evidence?kind=vuln&id=vuln-0">Находка</Link>
      <output aria-label="Адрес">{hash}</output>
    </section>
  );
}

it.each([true, false])(
  'requires a decision before leaving for evidence during PDF confirmation (wait: %s)',
  async (wait) => {
    let release!: () => void;
    const confirm = vi.fn<(signal: AbortSignal) => Promise<void>>(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    render(
      <MemoryRouter>
        <GuardedReport confirm={confirm} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Скачать PDF' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('link', { name: 'Находка' }));
    expect(screen.getByRole('alertdialog')).toBeVisible();
    expect(downloadBlobFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: wait ? 'Дождаться PDF' : 'Прервать и перейти' }));
    expect(confirm.mock.calls[0][0].aborted).toBe(!wait);

    if (wait) {
      await waitFor(() => expect(screen.getByRole('link', { name: 'Находка' })).toHaveFocus());
    }

    await act(async () => release());
    expect(downloadBlobFile).toHaveBeenCalledTimes(wait ? 1 : 0);
    expect(screen.getByRole('status', { name: 'Адрес' }).textContent).toBe(
      wait ? '' : '#scan-evidence?kind=vuln&id=vuln-0',
    );
  },
);

it('closes the evidence prompt without downloading if access is lost during confirmation', async () => {
  let release!: () => void;
  let authorized = true;
  const confirm = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  render(
    <MemoryRouter>
      <GuardedReport confirm={confirm} isCurrent={() => authorized} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Скачать PDF' }));
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('link', { name: 'Находка' }));
  expect(screen.getByRole('alertdialog')).toBeVisible();
  authorized = false;
  await act(async () => release());
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(downloadBlobFile).not.toHaveBeenCalled();
  expect(screen.getByRole('status', { name: 'Адрес' })).toBeEmptyDOMElement();
});

it.each([new ScanNotFoundError(), new GitHubScanHttpError(404)])(
  'keeps PDF unavailable after the saved report disappears (%s)',
  async (error) => {
    const confirm = vi.fn().mockRejectedValue(error);
    mountAiToasts();
    render(<ReportPdfButton prepare={sourceDocument} isCurrent={() => true} confirm={confirm} />);
    const button = screen.getByRole('button', { name: 'Скачать PDF' });
    fireEvent.click(button);
    expect(await findErrorToast(/Отчёт больше недоступен/)).toBeVisible();
    expect(button).toHaveAccessibleDescription('Отчёт больше недоступен.');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(downloadBlobFile).not.toHaveBeenCalled();
  },
);
