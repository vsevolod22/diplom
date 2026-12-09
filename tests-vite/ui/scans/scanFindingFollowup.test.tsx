import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ScanFindingFollowup } from '@/features/scans/comparison/presentation';
import { ScanReportSections } from '@/features/scans/report/sections';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { countVulnerabilityIdentifiers } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import {
  compareDemoIds as ids,
  compareDemoSbom,
  compareDemoStatus,
  compareDemoVuln,
} from '@/shared/api/scans/scanComparisonFixture';

const unavailable = 'Сравнение находки недоступно.';
const absentSbom = 'Пакет не найден в проверенном SBOM.';
const notDetected = 'Не обнаружено в B при сопоставимой проверке.';
const cveAfter = 'B: установленная версия по отчёту CVE';
const sbomAfter = 'B: версия по SBOM';

function snapshot(id: string) {
  const status = compareDemoStatus(id);
  const vuln = compareDemoVuln(id);
  const sbom = compareDemoSbom(id);
  if (sbom.outcome !== 'checked') throw new Error('Expected a checked SBOM fixture');
  return {
    status,
    invalidReports: [],
    vuln: vuln.outcome === 'checked' ? { metadata: vuln, rows: vuln.findings } : undefined,
    sbom: { metadata: sbom, rows: sbom.components },
  };
}

function checkedSnapshot(id: string) {
  const item = snapshot(id);
  if (!item.vuln) throw new Error('Expected a checked CVE fixture');
  return { ...item, vuln: item.vuln };
}

function syncCveCounts({ status, vuln }: ReturnType<typeof checkedSnapshot>) {
  const coverage = status.perCheck?.vuln;
  if (!coverage) throw new Error('Expected a checked CVE status');
  coverage.findingCount = vuln.metadata.findingCount = vuln.rows.length;
  status.identifierCounts = vuln.metadata.identifierCounts = countVulnerabilityIdentifiers(vuln.rows);
}

function syncSbomCounts({ status, sbom }: ReturnType<typeof snapshot>) {
  const coverage = status.perCheck?.sbom;
  if (!coverage) throw new Error('Expected a checked SBOM status');
  coverage.componentCount = sbom.metadata.componentCount = sbom.rows.length;
}

function evidence(name: 'CVE' | 'SBOM') {
  const heading = name === 'CVE' ? 'Результат проверки CVE' : 'Состав пакетов (SBOM)';
  return within(screen.getByRole('heading', { name: heading }).closest('section')!);
}

afterEach(cleanup);

describe('follow-up entry from a verified report card', () => {
  it.each([
    [false, '/scans/compare'],
    [true, '/demo/scans/compare'],
  ] as const)('keeps the selected original A and finding in the %s demo mode', async (demo, path) => {
    const status = compareDemoStatus(ids.a);
    status.checks = ['vuln'];
    const transport = {
      ...fixtureScanTransport,
      kind: demo ? 'fixture' : 'live',
    } as const;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={client}>
        <ScanReportSections
          status={status}
          transport={transport}
          scope={['follow-up-fixture']}
          demo={demo}
          filter="all"
          onResetFilter={() => {}}
        />
      </QueryClientProvider>,
    );
    try {
      const finding = checkedSnapshot(ids.a).vuln.rows[1];
      const link = await screen.findByRole('link', {
        name: `Сравнить находку ${finding.cveId}: npm / example-web`,
      });
      const url = new URL((link as HTMLAnchorElement).href);
      expect(url.pathname).toBe(path);
      expect([...url.searchParams]).toEqual([
        ['a', ids.a],
        ['finding', finding.findingId],
      ]);
    } finally {
      view.unmount();
      client.clear();
    }
  });

  it('encodes opaque IDs as values, without passing any other finding fields', () => {
    const finding = { ...checkedSnapshot(ids.a).vuln.rows[0], findingId: 'row&b=forged#fragment' };
    render(<VulnAdvisoryCard finding={finding} comparisonOrigin={{ scanId: 'scan&A', demo: false }} />);
    const url = new URL((screen.getByRole('link', { name: /Сравнить находку/ }) as HTMLAnchorElement).href);
    expect(url.hash).toBe('');
    expect([...url.searchParams]).toEqual([
      ['a', 'scan&A'],
      ['finding', finding.findingId],
    ]);
  });

  it.each(['DLA-123-1', 'TEMP-1234567-ABCDEF', 'cve-2099-1001'])(
    'does not offer CVE follow-up for %s',
    (cveId) => {
      const finding = { ...checkedSnapshot(ids.a).vuln.rows[0], cveId };
      render(<VulnAdvisoryCard finding={finding} comparisonOrigin={{ scanId: ids.a, demo: true }} />);
      expect(screen.queryByRole('link', { name: /Сравнить находку/ })).not.toBeInTheDocument();
    },
  );
});

describe('focused finding comparison', () => {
  it('selects one A row among CVEs for the same package and uses versions from the respective reports', () => {
    const a = checkedSnapshot(ids.a);
    const b = checkedSnapshot(ids.b);
    const [, finding] = a.vuln.rows;
    b.vuln.rows = b.vuln.rows.map((row) => ({ ...row, installedVersion: '2.1.0' }));
    render(<ScanFindingFollowup a={a} b={b} findingId={finding.findingId} />);
    expect(screen.getByText(finding.cveId)).toBeVisible();
    expect(screen.queryByText(a.vuln.rows[0].cveId)).not.toBeInTheDocument();
    expect(evidence('CVE').getByText('Сохранилось:')).toBeVisible();
    expect(evidence('CVE').getByText('1.0.0')).toBeVisible();
    expect(evidence('CVE').getByText('2.1.0')).toBeVisible();
    expect(evidence('SBOM').getByText('2.0.0')).toBeVisible();
  });

  it('does not equate an absent CVE with a removed package or a confirmed fix', () => {
    const a = checkedSnapshot(ids.a);
    render(<ScanFindingFollowup a={a} b={snapshot(ids.b)} findingId={a.vuln.rows[0].findingId} />);
    expect(evidence('CVE').getByText(notDetected)).toBeVisible();
    expect(evidence('CVE').getByText(/Это не подтверждает устранение уязвимости/)).toBeVisible();
    expect(evidence('CVE').queryByText(cveAfter)).not.toBeInTheDocument();
    expect(evidence('SBOM').getByText('2.0.0')).toBeVisible();
    expect(screen.queryByText(/исправлено/i)).not.toBeInTheDocument();
  });

  it.each(['missing', 'duplicate', 'non-CVE', 'invalid report'] as const)(
    'returns only generic unavailable when the A selection is %s',
    (condition) => {
      const a = checkedSnapshot(ids.a);
      const b = checkedSnapshot(ids.b);
      const [finding, another] = a.vuln.rows;
      const findingId = 'untrusted selection';
      if (condition === 'duplicate') {
        a.vuln.rows = [
          { ...finding, findingId },
          { ...another, findingId, cveId: 'DLA-123-1' },
        ];
      } else if (condition === 'non-CVE') {
        a.vuln.rows = [{ ...finding, findingId, cveId: 'DLA-123-1' }];
      } else if (condition === 'invalid report') {
        a.vuln.rows = [{ ...finding, findingId }];
      }
      render(
        <ScanFindingFollowup
          a={{ ...a, invalidReports: condition === 'invalid report' ? ['vuln'] : [] }}
          b={b}
          findingId={findingId}
        />,
      );
      expect(screen.getByText(unavailable)).toBeVisible();
      expect(screen.queryByText(/untrusted selection|example-web|CVE-2099|DLA-123/)).not.toBeInTheDocument();
    },
  );

  it.each(['A', 'B'] as const)(
    'does not pair multiple %s CVE instances even when A has a unique finding ID',
    (side) => {
      const a = checkedSnapshot(ids.a);
      const b = checkedSnapshot(ids.b);
      const finding = a.vuln.rows[1];
      const item = side === 'A' ? a : b;
      item.vuln.rows = [
        ...item.vuln.rows,
        { ...finding, findingId: 'other-instance', installedVersion: '9.9.9' },
      ];
      syncCveCounts(item);
      render(<ScanFindingFollowup a={a} b={b} findingId={finding.findingId} />);
      expect(evidence('CVE').getByText(/Несколько записей этой CVE/)).toBeVisible();
      expect(evidence('CVE').queryByText(cveAfter)).not.toBeInTheDocument();
      expect(evidence('SBOM').getByText('2.0.0')).toBeVisible();
    },
  );

  it('does not choose one of multiple matching SBOM entries or hide the CVE result', () => {
    const a = checkedSnapshot(ids.a);
    const b = checkedSnapshot(ids.b);
    b.sbom.rows = [...b.sbom.rows, { ecosystem: 'npm', name: 'example-web', version: '3.0.0' }];
    syncSbomCounts(b);
    render(<ScanFindingFollowup a={a} b={b} findingId={a.vuln.rows[0].findingId} />);
    expect(evidence('CVE').getByText(notDetected)).toBeVisible();
    expect(evidence('SBOM').getByText(/В SBOM есть несколько записей/)).toBeVisible();
    expect(evidence('SBOM').queryByText(sbomAfter)).not.toBeInTheDocument();
    expect(evidence('SBOM').queryByText(absentSbom)).not.toBeInTheDocument();
  });

  it('keeps verified SBOM versions available when CVE is not comparable', () => {
    const a = checkedSnapshot(ids.a);
    render(<ScanFindingFollowup a={a} b={snapshot(ids.partial)} findingId={a.vuln.rows[0].findingId} />);
    expect(evidence('CVE').getByText(/DB_UNAVAILABLE/)).toBeVisible();
    expect(evidence('CVE').queryByText(notDetected)).not.toBeInTheDocument();
    expect(evidence('SBOM').getByText('2.0.0')).toBeVisible();
  });

  it('does not infer SBOM absence when its complete report is unverified, even if CVE is comparable', () => {
    const a = checkedSnapshot(ids.a);
    const b = { ...checkedSnapshot(ids.b), sbom: undefined, invalidReports: ['sbom' as const] };
    render(<ScanFindingFollowup a={a} b={b} findingId={a.vuln.rows[0].findingId} />);
    expect(evidence('CVE').getByText(notDetected)).toBeVisible();
    expect(evidence('SBOM').getByText(/не удалось подтвердить полный отчёт/)).toBeVisible();
    expect(evidence('SBOM').queryByText(absentSbom)).not.toBeInTheDocument();
  });

  it.each([
    ['vuln', 'CVE', notDetected, cveAfter],
    ['sbom', 'SBOM', absentSbom, sbomAfter],
  ] as const)('does not infer absence after losing one %s row from B', (check, name, absent, after) => {
    const a = checkedSnapshot(ids.a);
    const b = checkedSnapshot(ids.b);
    const finding = a.vuln.rows[1];
    const originalCount = b[check].rows.length;
    if (check === 'vuln') {
      b.vuln.rows = b.vuln.rows.filter((row) => row.cveId !== finding.cveId);
    } else {
      b.sbom.rows = b.sbom.rows.filter(
        (row) => row.ecosystem !== finding.ecosystem || row.name !== finding.packageName,
      );
    }
    expect(b[check].rows).toHaveLength(originalCount - 1);
    expect(b[check].rows.length).toBeGreaterThan(0);

    render(<ScanFindingFollowup a={a} b={b} findingId={finding.findingId} />);
    const partial = evidence(name);
    expect(partial.getByText('Несопоставимо.')).toBeVisible();
    expect(partial.getByText(/число строк не соответствует полному отчёту/)).toBeVisible();
    expect(partial.queryByText(absent)).not.toBeInTheDocument();
    expect(partial.queryByText(after)).not.toBeInTheDocument();
    expect(evidence(name === 'CVE' ? 'SBOM' : 'CVE').getByText('2.0.0')).toBeVisible();
  });

  it('matches package name case and ecosystem exactly and does not use A’s finding ID in B', () => {
    const a = checkedSnapshot(ids.a);
    const b = checkedSnapshot(ids.b);
    const finding = a.vuln.rows[0];
    b.vuln.rows = [
      { ...finding, packageName: 'Example-Web', installedVersion: '4.0.0' },
      { ...finding, ecosystem: 'deb', findingId: 'different-ecosystem', installedVersion: '5.0.0' },
    ];
    b.sbom.rows = [
      { ecosystem: 'npm', name: 'Example-Web', version: '4.0.0' },
      { ecosystem: 'deb', name: finding.packageName, version: '5.0.0' },
    ];
    syncCveCounts(b);
    syncSbomCounts(b);
    render(<ScanFindingFollowup a={a} b={b} findingId={finding.findingId} />);
    expect(evidence('CVE').getByText(notDetected)).toBeVisible();
    expect(evidence('SBOM').getByText('1.0.0')).toBeVisible();
    expect(evidence('SBOM').getByText(absentSbom)).toBeVisible();
    expect(screen.queryByText(/^[45]\.0\.0$/)).not.toBeInTheDocument();
  });
});
