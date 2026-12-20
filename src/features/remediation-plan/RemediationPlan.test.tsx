import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError, ScanHttpError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoIds, compareDemoStatus } from '@/shared/api/scans/scanComparisonFixture';
import { normalizeReportQuery } from '@/shared/api/scans/reportView';
import type { ScanStatus, ScanTransport, VulnFinding } from '@/shared/api/scans/scanTransport';
import { RemediationPlan } from './index';
import { buildRemediationPlan } from './plan';
import { readRemediationEvidence } from './readEvidence';

afterEach(cleanup);

const demoStatus = compareDemoStatus(compareDemoIds.a);
const scanId = 'c523aa77-2894-4198-9172-082412376853';
const checkedAt = '2026-07-12T10:00:00.000Z';
const scannerVersion = '0.69.3';
const status: ScanStatus = {
  scanId,
  state: 'completed',
  imageReference: demoStatus.imageReference,
  digest: demoStatus.digest,
  platform: 'linux/amd64',
  checks: ['secret', 'vuln', 'config'],
  config: demoStatus.config,
  perCheck: {
    config: demoStatus.perCheck?.config,
    secret: {
      check: 'secret',
      coverage: 'image',
      outcome: 'checked',
      findingCount: 2,
      checkedAt,
      scannerVersion,
    },
    vuln: {
      check: 'vuln',
      coverage: 'image',
      outcome: 'checked',
      findingCount: 2,
      checkedAt,
      scannerVersion,
    },
  },
};

const makeFinding = (index: number, patch: Partial<VulnFinding> = {}): VulnFinding => ({
  findingId: `vuln-${index}`,
  cveId: `CVE-2026-${1000 + index}`,
  ecosystem: 'npm',
  packageName: 'example-web',
  installedVersion: '1.0.0',
  fixedVersion: '2.0.0',
  severity: 'HIGH',
  ...patch,
});

function makeTransport(rows = [makeFinding(0), makeFinding(1, { fixedVersion: null })]) {
  const vuln = vi.fn<ScanTransport['vuln']>(async (_, cursor) => {
    const offset = Number(cursor ?? 0);
    const findings = rows.slice(offset, offset + 50);

    return {
      outcome: 'checked',
      coverage: 'image',
      image: status.imageReference!,
      platform: 'linux/amd64',
      checkedAt,
      scannerVersion,
      findingCount: rows.length,
      findings,
      nextCursor: offset + findings.length < rows.length ? String(offset + findings.length) : null,
      page: {
        version: 1,
        ...normalizeReportQuery('vuln', { view: 'report-v1', limit: 50 }),
        offset,
        returnedCount: findings.length,
        totalCount: rows.length,
        matchedCount: rows.length,
      },
    };
  });
  const results = vi.fn<ScanTransport['results']>(async () => ({
    findings: [
      {
        findingId: 'secret-0-0',
        category: 'secret',
        severity: 'unknown',
        ruleId: 'rule-0123456789abcdef',
        line: 3,
        location: 'PRIVATE-FILE',
        evidenceRef: 'SECRET-MATERIAL',
      },
      {
        findingId: 'secret-0-1',
        category: 'secret',
        severity: 'unknown',
        ruleId: 'rule-0123456789abcdef',
        line: 4,
        evidenceRef: 'SECRET-MATERIAL',
      },
    ],
    nextCursor: null,
    page: {
      version: 1,
      ...normalizeReportQuery('secret', { view: 'report-v1', limit: 50 }),
      offset: 0,
      returnedCount: 2,
      totalCount: 2,
      matchedCount: 2,
    },
    coverage: [{ check: 'Secrets', status: 'checked', scannerVersion, checkedAt, findingCount: 2 }],
  }));

  return { ...fixtureScanTransport, kind: 'live' as const, vuln, results };
}

function mount(transport = makeTransport(), viewStatus = status) {
  const client = new QueryClient();
  const onNavigateSource = vi.fn(() => true);
  const tree = (owner: string) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RemediationPlan
          demo={false}
          scope={['owners', owner]}
          status={viewStatus}
          transport={transport}
          onNavigateSource={onNavigateSource}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );

  return { ...render(tree('one')), tree, client, onNavigateSource };
}

describe('RemediationPlan', () => {
  it('distinguishes missing evidence from a checked report with no findings', async () => {
    const transport = makeTransport();
    mount(transport, await fixtureScanTransport.get('unsupported-demo'));
    fireEvent.click(screen.getByRole('button', { name: 'Показать план' }));
    expect(await screen.findByText(/Недостаточно данных для плана/)).toBeDefined();
    expect(screen.getByText('Не запрашивалось')).toBeDefined();
    expect(transport.vuln).not.toHaveBeenCalled();
    expect(transport.results).not.toHaveBeenCalled();
  });

  it('focuses the first revealed action when the last show-more button disappears', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => makeFinding(i, { packageName: `pkg-${i}` }));
    mount(makeTransport(rows), {
      ...status,
      perCheck: {
        ...status.perCheck,
        vuln: { ...status.perCheck!.vuln!, findingCount: rows.length },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Показать план' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Показать ещё 5' }));
    expect(document.activeElement).toBe(screen.getAllByRole('heading', { level: 4 })[5]);
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё 2' }));
    expect(document.activeElement).toBe(screen.getAllByRole('heading', { level: 4 })[10]);
  });

  it('loads on disclosure, ranks concrete actions, and links scrubbed proof and verification', async () => {
    const transport = makeTransport();
    const { onNavigateSource } = mount(transport);
    expect(transport.vuln).not.toHaveBeenCalled();
    expect(transport.results).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Показать план' }));
    await screen.findByText(/Сверьте ветку пакета/);
    expect(screen.getByText(/Общая версия исправления не подтверждена/)).toBeDefined();
    expect(screen.queryByText(/обновите до указанной сканером версии/)).toBeNull();
    const headings = screen.getAllByRole('heading', { level: 4 }).map(({ textContent }) => textContent);
    expect(headings).toEqual([
      'Проверьте возможные секреты',
      'Пакет example-web',
      'USER не задан: по умолчанию root',
    ]);
    expect(screen.getAllByText('Рассмотрено 2 из 2')).toHaveLength(2);
    expect(screen.getByText('2.0.0', { selector: 'strong > code' })).toBeDefined();
    expect(screen.queryByText(/SECRET-MATERIAL|PRIVATE-FILE/)).toBeNull();
    expect(screen.getAllByText('rule-0123456789abcdef')).toHaveLength(1);
    fireEvent.click(screen.getByText('Совпадения по правилам (2)'));
    expect(screen.getByText('secret-0-1')).toBeDefined();
    fireEvent.click(screen.getAllByRole('link', { name: 'Открыть раздел отчёта' })[0]);
    expect(onNavigateSource).toHaveBeenCalledWith('secret');
    fireEvent.click(screen.getByText('Идентификаторы и проверка (2)'));
    const advisory = screen.getByText('CVE-2026-1000', { selector: 'code' }).closest('li')!;
    expect(within(advisory).getByRole('link', { name: 'Находка vuln-0' }).getAttribute('href')).toBe(
      `/scans/${scanId}#scan-evidence?kind=vuln&id=vuln-0`,
    );
    expect(
      within(advisory)
        .getByRole('link', { name: 'Сравнить с новой проверкой: example-web, CVE-2026-1000' })
        .getAttribute('href'),
    ).toBe(`/scans/compare?a=${scanId}&finding=vuln-0`);
    expect(
      screen
        .getByRole('link', { name: 'Сравнить с новой проверкой: example-web, CVE-2026-1001' })
        .getAttribute('href'),
    ).toBe(`/scans/compare?a=${scanId}&finding=vuln-1`);
    expect(screen.getByRole('link', { name: 'Открыть новую проверку образа' }).getAttribute('href')).toBe(
      '/scans/new',
    );
  });

  it('aborts on collapse and owner change without accepting the old response', async () => {
    const transport = makeTransport();
    const requests: { signal?: AbortSignal; reject: (error: Error) => void }[] = [];
    transport.vuln.mockImplementation(
      (_id, _cursor, signal) => new Promise((_resolve, reject) => requests.push({ signal, reject })),
    );
    const { rerender, tree, client } = mount(transport);
    fireEvent.click(screen.getByRole('button', { name: 'Показать план' }));
    await waitFor(() => expect(requests).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть план' }));
    expect(requests[0].signal?.aborted).toBe(true);
    requests[0].reject(new Error('late'));
    fireEvent.click(screen.getByRole('button', { name: 'Показать план' }));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(client.getQueryCache().findAll({ queryKey: ['owners', 'one', 'remediation-plan'] }).length).toBe(
      1,
    );
    rerender(tree('two'));
    expect(requests[1].signal?.aborted).toBe(true);
    requests[1].reject(new Error('late'));
    expect(screen.getByRole('button', { name: 'Показать план' })).toBeDefined();
    expect(screen.queryByText(/Утрачен|Сверьте ветку/i)).toBeNull();
  });

  it('retains expanded verified rules on a transient retry failure but drops every action on denial', async () => {
    const transport = makeTransport();
    transport.vuln.mockRejectedValueOnce(new ScanHttpError(503, null));
    mount(transport);
    fireEvent.click(screen.getByText('Показать план'));
    const rules = await screen.findByText('Совпадения по правилам (2)');
    fireEvent.click(rules);
    transport.results.mockRejectedValueOnce(new ScanHttpError(503, null));
    fireEvent.click(screen.getByText('Загрузить ещё раз'));
    await screen.findByText('example-web');
    expect(screen.getAllByRole('heading', { level: 4 })[0].textContent).toBe('Проверьте возможные секреты');
    expect(rules.closest('details')?.open).toBe(true);
    expect(screen.getByText('secret-0-1')).toBeDefined();
    expect(screen.getByText(/ранее загруженные данные/)).toBeDefined();
    transport.results.mockRejectedValueOnce(new ScanNotFoundError());
    fireEvent.click(screen.getByText('Загрузить ещё раз'));
    await screen.findByRole('button', { name: 'План недоступен · повторить' });
    expect(screen.queryByText('secret-0-1')).toBeNull();
    expect(screen.queryByText('example-web')).toBeNull();
  });

  it.each([true, false])('focuses newly loaded packages only while retry retains focus: %s', async (stay) => {
    const transport = makeTransport();
    transport.vuln.mockRejectedValueOnce(new ScanHttpError(503, null));
    mount(transport);
    fireEvent.click(screen.getByText('Показать план'));
    const retry = await screen.findByText('Загрузить ещё раз');
    retry.focus();
    fireEvent.click(retry);
    const toggle = screen.getByText('Свернуть план');

    if (!stay) {
      toggle.focus();
    }

    const heading = (await screen.findByText('example-web')).closest('h4');
    expect(document.activeElement).toBe(stay ? heading : toggle);
  });

  it('marks source links unavailable during a status read and restores them on confirmation', async () => {
    const { client, onNavigateSource } = mount();
    let release!: () => void;
    const pending = client.fetchQuery({
      queryKey: ['owners', 'one', 'scan', scanId],
      queryFn: () =>
        new Promise<ScanStatus>((resolve) => {
          release = () => resolve(status);
        }),
    });
    fireEvent.click(screen.getByText('Показать план'));
    const source = (await screen.findAllByRole('link', { name: /Переход недоступен/ }))[0];
    expect(source.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(source);
    expect(onNavigateSource).not.toHaveBeenCalled();
    release();
    await pending;
    await waitFor(() => expect(source.textContent).toBe('Открыть раздел отчёта'));
    fireEvent.click(source);
    expect(onNavigateSource).toHaveBeenCalledWith('secret');
  });

  it('withholds all actions when one category loses access', async () => {
    const transport = makeTransport();
    const error = vi.spyOn(toast, 'error');
    transport.vuln.mockRejectedValueOnce(new ScanAccessError(403));
    mount(transport);
    fireEvent.click(screen.getByRole('button', { name: 'Показать план' }));
    const retry = await screen.findByRole('button', { name: 'План недоступен · повторить' });
    expect(error).toHaveBeenCalledWith('Отчёт больше недоступен', expect.anything());
    error.mockRestore();
    expect(screen.queryByText(/сначала самое срочное|Доступ к сохранённым данным/)).toBeNull();
    expect(screen.queryByText('Проверьте возможные секреты')).toBeNull();
    expect(screen.queryByText('USER не задан: по умолчанию root')).toBeNull();
    fireEvent.click(retry);
    expect(await screen.findByText('Проверьте возможные секреты')).toBeDefined();
  });
});

describe('remediation evidence and version policy', () => {
  it('groups occurrence IDs and never resolves contradictions by choosing a version', () => {
    const actions = buildRemediationPlan(
      status,
      [
        makeFinding(0),
        makeFinding(1, { cveId: 'CVE-2026-1000', severity: 'CRITICAL', fixedVersion: '3.0.0' }),
        makeFinding(2, { fixedVersion: '2.0.0,3.0.0' }),
        makeFinding(3, { fixedVersion: '1.0.0' }),
        makeFinding(4, { installedVersion: '1:2.0-r0', fixedVersion: '1:2.0-r1', ecosystem: 'apk' }),
      ],
      [],
    );
    const packages = actions.filter((action) => action.kind === 'package');
    expect(packages).toHaveLength(2);
    expect(packages[0]).toMatchObject({
      severity: 'CRITICAL',
      targets: [],
      advisories: [
        { id: 'CVE-2026-1000', findingIds: ['vuln-0', 'vuln-1'], conflict: true, version: null },
        { id: 'CVE-2026-1002', version: null },
        { id: 'CVE-2026-1003', version: null },
      ],
    });
    expect(packages[1].targets).toEqual(['1:2.0-r1']);
  });

  it('supports real report contracts in demo and caps reads at 150 rows per check', async () => {
    const demo = await readRemediationEvidence(
      demoStatus,
      fixtureScanTransport,
      new AbortController().signal,
    );
    expect(demo.vuln).toMatchObject({ state: 'complete', total: 2 });
    const rows = Array.from({ length: 151 }, (_, index) => makeFinding(index));
    const transport = makeTransport(rows);
    const big: ScanStatus = {
      ...status,
      perCheck: { vuln: { ...status.perCheck!.vuln!, findingCount: rows.length } },
    };
    const report = await readRemediationEvidence(big, transport, new AbortController().signal);
    expect(transport.vuln.mock.calls.map(([, cursor]) => cursor)).toEqual([undefined, '50', '100']);
    expect(transport.results).not.toHaveBeenCalled();
    expect(report.vuln).toMatchObject({ state: 'limited', total: 151 });
    expect('rows' in report.vuln ? report.vuln.rows.length : 0).toBe(150);
  });

  it('does not reuse past rows when a retry contradicts the saved report', async () => {
    const transport = makeTransport();
    const signal = new AbortController().signal;
    const verified = await readRemediationEvidence(status, transport, signal);
    expect(verified.vuln.state).toBe('complete');
    const mismatch = makeTransport([makeFinding(0), makeFinding(0)]);
    const retry = await readRemediationEvidence(status, mismatch, signal, verified);
    expect(retry.vuln).toEqual({ state: 'error' });
    expect(retry.secrets.state).toBe('complete');
  });

  it('does not keep a verified prefix after a mismatched report page', async () => {
    const rows = Array.from({ length: 51 }, (_, index) => makeFinding(index));
    rows[50] = { ...rows[50], findingId: rows[0].findingId };
    const transport = makeTransport(rows);
    const duplicated: ScanStatus = {
      ...status,
      perCheck: { ...status.perCheck, vuln: { ...status.perCheck!.vuln!, findingCount: rows.length } },
    };
    const report = await readRemediationEvidence(duplicated, transport, new AbortController().signal);
    expect(report.vuln).toEqual({ state: 'error' });
    expect(report.secrets).toMatchObject({ state: 'complete', total: 2 });
  });
});
