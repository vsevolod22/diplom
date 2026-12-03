import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { loadScanComparison } from '@/features/scans/comparison/reports';
import { ScanComparisonResults } from '@/features/scans/comparison/presentation';
import { compareSeverityEvidence, compareVulnerabilities, type ScanSnapshot } from '@/features/scans/comparison/analysis';
import { projectSeverityEvidence } from '@/features/scans/comparison/model/scanSeverityEvidence';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { compareDemoIds as ids } from '@/shared/api/scans/scanComparisonFixture';
import type { ScanTransport, VulnFinding } from '@/shared/api/scans/scanTransport';
import type { AdvisoryV1 } from '@/shared/api/scans/vulnAdvisory';

const cveId = 'CVE-2099-1002';
const vector = 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:L/A:N';
const largerImpact = 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:N';
const resultName = `Что изменилось в оценке: ${cveId}`;
const differentValues = 'Есть различия в сохранённых значениях по одному и тому же источнику.';
const valuesUnconfirmed = 'Изменение значений по одному и тому же источнику не подтверждено.';
type Assessment = AdvisoryV1['assessments'][number];
type SeverityFields = Partial<Pick<VulnFinding, 'severity' | 'severitySources' | 'advisory'>>;

const sourceAssessment = (source: Assessment['source'], data: Partial<Assessment> = {}): Assessment => ({
  source,
  severity: null,
  cvss: null,
  title: { value: 'Синтетический заголовок', state: 'available', redacted: false },
  description: { value: null, state: 'missing', redacted: false },
  language: null,
  fixedVersion: null,
  provenanceRef: `target-${'1'.repeat(64)}`,
  ...data,
});

const cvss31 = (reportedScore: number | null, vector: string): NonNullable<Assessment['cvss']> => ({
  family: 'v3',
  version: '3.1',
  versionState: 'available',
  reportedScore,
  scoreState: reportedScore === null ? 'missing' : 'available',
  vector,
  vectorState: 'available',
});

const advisory = (...assessments: Assessment[]): AdvisoryV1 => ({
  schemaVersion: 1,
  state: 'available',
  assessments,
  references: [],
  conflicts: [],
  conflictState: 'none',
  limitations: [],
});

function pair(a: SeverityFields, b: SeverityFields, options?: { duplicate?: boolean; incomplete?: boolean }) {
  const vuln = vi.fn<ScanTransport['vuln']>(async (id, cursor, signal, query) => {
    const report = await fixtureScanTransport.vuln(id, cursor, signal, query);
    if (report.outcome !== 'checked') return report;
    const findings = report.findings.map((row) =>
      row.cveId === cveId ? { ...row, ...(id === ids.a ? a : b) } : row,
    );
    if (options?.duplicate && id === ids.b) {
      const source = findings.find((row) => row.cveId === cveId);
      if (!source) throw new Error('Missing synthetic CVE');
      // Replace the unrelated finding while keeping the saved counts intact.
      findings[1] = { ...source, findingId: 'b-second-occurrence', installedVersion: '2.1.0' };
    }
    const page = options?.incomplete && id === ids.b ? undefined : report.page;
    return { ...report, findings, page };
  });
  return {
    vuln,
    snapshots: loadScanComparison(
      { ...fixtureScanTransport, vuln },
      ids.a,
      ids.b,
      new AbortController().signal,
    ),
  };
}

async function renderPackages(snapshots: readonly [ScanSnapshot, ScanSnapshot], changesOnly = false) {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <ScanComparisonResults
        snapshots={snapshots}
        listPath="/demo/scans"
        selectors={[undefined, undefined]}
        actions={null}
        reassessment={{ active: false, toggleTo: '?' }}
      />
    </MemoryRouter>,
  );
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'По пакетам' }));
  if (changesOnly) await user.click(screen.getByRole('checkbox', { name: 'Только изменения' }));
  await user.click(screen.getByText('npm / example-web', { selector: 'summary strong' }));
  await screen.findByRole('heading', { name: 'Уязвимости (CVE)' });
}

afterEach(cleanup);

it('shows saved A/B sources and values separately and keeps evidence links under the change filter', async () => {
  const { vuln, snapshots } = pair(
    {
      severity: 'MEDIUM',
      severitySources: ['debian', 'nvd'],
      advisory: advisory(
        sourceAssessment('nvd', { severity: 'MEDIUM' }),
        sourceAssessment('nvd', { cvss: cvss31(0, vector) }),
      ),
    },
    {
      severity: 'HIGH',
      severitySources: ['ghsa', 'nvd'],
      advisory: advisory(
        sourceAssessment('nvd', { severity: 'HIGH' }),
        sourceAssessment('nvd', { cvss: cvss31(8.1, largerImpact) }),
        sourceAssessment('osv', { severity: 'LOW' }),
      ),
    },
  );
  await renderPackages(await snapshots, true);

  const explanation = within(screen.getByRole('region', { name: resultName }));
  const [left, right] = explanation.getAllByRole('definition');
  expect(left).toHaveTextContent('Итоговая оценка: MEDIUM');
  expect(left).toHaveTextContent('Сохранённые источники: debian, nvd');
  expect(left).toHaveTextContent('CVSS 3.1: 0');
  expect(within(left).getByText(vector)).toBeVisible();
  expect(right).toHaveTextContent('Итоговая оценка: HIGH');
  expect(right).toHaveTextContent('Сохранённые источники: ghsa, nvd');
  expect(right).toHaveTextContent('osv: LOW');
  expect(right).toHaveTextContent('CVSS 3.1: 8.1');
  expect(within(right).getByText(largerImpact)).toBeVisible();
  expect(explanation.getByText(/Сохранённые наборы источников различаются/)).toHaveTextContent(
    differentValues,
  );
  expect(explanation.getByText(/нельзя установить, почему сканер выбрал/)).toBeVisible();
  expect(explanation.queryByText('Синтетический заголовок')).not.toBeInTheDocument();
  expect(explanation.queryByRole('link')).not.toBeInTheDocument();
  for (const [side, id] of [
    ['A', ids.a],
    ['B', ids.b],
  ] as const) {
    expect(screen.getByRole('link', { name: new RegExp(`${cveId}.*отчёте ${side}`) })).toHaveAttribute(
      'href',
      `/demo/scans/${id}#scan-evidence?kind=vuln&id=${side.toLowerCase()}-${cveId}`,
    );
  }
  expect(vuln).toHaveBeenCalledTimes(2);
});

it('can report different saved vectors for the same source even when both scores are missing', async () => {
  const { snapshots } = pair(
    { severitySources: ['nvd'], advisory: advisory(sourceAssessment('nvd', { cvss: cvss31(null, vector) })) },
    {
      severity: 'HIGH',
      severitySources: ['nvd'],
      advisory: advisory(sourceAssessment('nvd', { cvss: cvss31(null, largerImpact) })),
    },
  );
  await renderPackages(await snapshots);
  const explanation = within(screen.getByRole('region', { name: resultName }));
  expect(explanation.getByText(/набор источников совпадает/)).toHaveTextContent(differentValues);
  expect(explanation.getAllByText(/балл недоступен/)).toHaveLength(2);
});

it('can confirm a change in the saved source set without advisory data', async () => {
  const { snapshots } = pair({ severitySources: ['nvd'] }, { severity: 'HIGH', severitySources: ['ghsa'] });
  await renderPackages(await snapshots);
  const explanation = within(screen.getByRole('region', { name: resultName }));
  expect(explanation.getByText(/Сохранённые наборы источников различаются/)).toHaveTextContent(
    valuesUnconfirmed,
  );
  expect(explanation.getAllByText('Нет доступных оценок или векторов по источникам.')).toHaveLength(2);
});

it('does not infer a different source set or values from unknown, absent or omitted fields', async () => {
  const { snapshots } = pair(
    {
      severitySources: ['nvd', 'unknown'],
      advisory: advisory(sourceAssessment('nvd', { severity: 'MEDIUM', cvss: cvss31(5, vector) })),
    },
    {
      severity: 'HIGH',
      advisory: { ...advisory(), state: 'omitted', conflictState: 'unknown', limitations: ['report_budget'] },
    },
  );
  await renderPackages(await snapshots);
  const explanation = within(screen.getByRole('region', { name: resultName }));
  expect(explanation.getByText('Сохранённые источники: nvd, неизвестный источник')).toBeVisible();
  expect(explanation.getByText('Сохранённые источники: не указаны')).toBeVisible();
  expect(explanation.getByText(/Оценки по источникам не включены/)).toBeVisible();
  expect(explanation.getByText(/Нет подтверждённых данных для сравнения наборов/)).toHaveTextContent(
    valuesUnconfirmed,
  );
});

it('keeps source-only and advisory-only differences out of the existing CVE delta when severity and version stay the same', async () => {
  const { snapshots } = pair(
    { severitySources: ['nvd'], advisory: advisory(sourceAssessment('nvd', { severity: 'MEDIUM' })) },
    { severitySources: ['ghsa'], advisory: advisory(sourceAssessment('ghsa', { severity: 'HIGH' })) },
  );
  const [a, b] = await snapshots;
  if (!b.vuln) throw new Error('Missing synthetic report');
  b.vuln.rows = b.vuln.rows.map((row) => (row.cveId === cveId ? { ...row, installedVersion: '1.0.0' } : row));
  expect(compareVulnerabilities(a, b).delta?.unchanged.map(({ before }) => before.cveId)).toContain(cveId);
  await renderPackages([a, b]);
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
});

it.each(['version only', 'duplicate', 'incomplete', 'different check settings'] as const)(
  'does not expose the explanation for %s',
  async (scenario) => {
    const { snapshots } = pair(
      { severitySources: ['nvd'] },
      { severity: scenario === 'version only' ? 'MEDIUM' : 'HIGH', severitySources: ['ghsa'] },
      { duplicate: scenario === 'duplicate', incomplete: scenario === 'incomplete' },
    );
    const [a, b] = await snapshots;
    if (scenario === 'different check settings' && b.status.perCheck?.vuln) {
      b.status.perCheck.vuln.checksVersion = 'synthetic-different-settings';
    }
    await renderPackages([a, b]);
    expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
    if (scenario === 'duplicate')
      expect(screen.getByText('CVE не сопоставлены: несколько записей')).toBeVisible();
    if (scenario === 'incomplete' || scenario === 'different check settings') {
      expect(screen.getAllByText('CVE не сопоставимы.')).toHaveLength(2);
    }
  },
);

it('compares only available values for a known source and compatible CVSS version', async () => {
  const report = await fixtureScanTransport.vuln(ids.a);
  if (report.outcome !== 'checked') throw new Error('Missing synthetic report');
  const sample = report.findings[0];
  const project = (assessment: Assessment, limited = false) =>
    projectSeverityEvidence({
      ...sample,
      severitySources: ['nvd'],
      advisory: { ...advisory(assessment), conflictState: limited ? 'unknown' : 'none' },
    });
  const left = project(sourceAssessment('nvd', { cvss: cvss31(7.1, vector) }));
  const differentScore = sourceAssessment('nvd', { cvss: cvss31(9.0, vector) });
  expect(compareSeverityEvidence(left, project(differentScore)).valuesDiffer).toBe(true);
  expect(compareSeverityEvidence(left, project(differentScore, true)).valuesDiffer).toBe(false);
  expect(compareSeverityEvidence(left, project({ ...differentScore, source: 'ghsa' })).valuesDiffer).toBe(
    false,
  );
  expect(
    compareSeverityEvidence(
      project(sourceAssessment('nvd', { severity: 'UNKNOWN' })),
      project(sourceAssessment('nvd', { severity: 'HIGH' })),
    ).valuesDiffer,
  ).toBe(false);
  expect(
    compareSeverityEvidence(
      left,
      project(
        sourceAssessment('nvd', {
          cvss: {
            ...cvss31(9.0, vector),
            version: '3.0',
            vector: vector.replace('3.1', '3.0'),
          },
        }),
      ),
    ).valuesDiffer,
  ).toBe(false);
  expect(
    compareSeverityEvidence(left, project(sourceAssessment('nvd', { cvss: cvss31(null, vector) })))
      .valuesDiffer,
  ).toBe(false);
});
