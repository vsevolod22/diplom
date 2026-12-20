import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { ScanSnapshot, VulnRow } from '@/features/scans/comparison/analysis';
import { ScanComparisonResults } from '@/features/scans/comparison/presentation';
import { loadScanComparison } from '@/features/scans/comparison/reports';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { compareDemoIds as ids } from '@/shared/api/scans/scanComparisonFixture';

afterEach(cleanup);

const loadPair = (a: string = ids.a, b: string = ids.b) =>
  loadScanComparison(fixtureScanTransport, a, b, new AbortController().signal);
const summaryName = 'Изменения образа A → B';
const summary = () => within(screen.getByRole('region', { name: summaryName }));

function renderPair(
  a: ScanSnapshot,
  b: ScanSnapshot,
  options?: {
    reassessment?: boolean;
  },
) {
  return render(
    <MemoryRouter>
      <ScanComparisonResults
        snapshots={[a, b]}
        listPath="/demo/scans"
        selectors={[undefined, undefined]}
        actions={null}
        reassessment={{ active: options?.reassessment ?? false, toggleTo: '?' }}
      />
    </MemoryRouter>,
  );
}

function addFindings({ status, vuln }: ScanSnapshot, ...rows: VulnRow[]) {
  if (!vuln || !status.perCheck?.vuln) {
    throw new Error('Expected CVE fixture');
  }

  vuln.rows.push(...rows);
  status.perCheck.vuln.findingCount = vuln.metadata.findingCount = vuln.rows.length;
}

it('shows the A/B distribution, package evidence and CVE turnover even with equal totals', async () => {
  renderPair(...(await loadPair()));
  const card = summary();
  const high = within(card.getByRole('row', { name: 'HIGH 1 0' }));
  expect(high.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['1', '0']);
  expect(card.getByText('Всего: A — 2, B — 2')).toBeVisible();
  expect(card.getByRole('heading', { name: 'Изменения версий по SBOM: 1' })).toBeVisible();
  expect(card.getByRole('link', { name: '2.0.0' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.b}#scan-evidence?kind=sbom&ecosystem=npm&name=example-web&version=2.0.0`,
  );
  expect(card.getByRole('heading', { name: 'Новые записи CVE в B: 1' })).toBeVisible();
  expect(card.getByRole('link', { name: 'CVE-2099-1003, example-parser: запись в B' })).toBeVisible();
  expect(card.getByRole('heading', { name: 'Записи CVE не обнаружены в B: 1' })).toBeVisible();
  expect(card.getByRole('link', { name: 'CVE-2099-1001, example-web: запись в A' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.a}#scan-evidence?kind=vuln&id=a-CVE-2099-1001`,
  );
  expect(card.getByText('Отсутствие записи в B не доказывает исправление уязвимости.')).toBeVisible();

  const detailLink = card.getByRole('link', { name: 'К полному сравнению' });
  const mode = screen.getByRole('button', { name: 'По пакетам' });
  expect(detailLink).toHaveAttribute('href', `#${mode.getAttribute('aria-controls')}`);
  await userEvent.setup().click(mode);
  expect(card.getByRole('table')).toBeVisible();
  expect(screen.getByRole('region', { name: 'Пакеты' })).toBeVisible();
});

it('prioritizes observed regressions and keeps ambiguous rows and unsupported severity changes out of that list', async () => {
  const [a, b] = await loadPair();

  if (!a.vuln || !b.vuln) {
    throw new Error('Expected CVE fixture');
  }

  const evidence: NonNullable<VulnRow['severityEvidence']> = {
    sources: ['npm'],
    advisoryState: 'unavailable',
    limited: false,
    bySource: new Map(),
  };
  const before = a.vuln.rows[1];
  const after = b.vuln.rows[0];
  before.severityEvidence = after.severityEvidence = evidence;
  after.severity = 'HIGH';
  b.vuln.rows[1].severity = 'CRITICAL';
  addFindings(a, { ...before, findingId: 'a-unranked', cveId: 'CVE-2099-2001', severityEvidence: undefined });
  addFindings(
    b,
    { ...after, findingId: 'b-unranked', cveId: 'CVE-2099-2001' },
    { ...after, findingId: 'b-unmatched-1', cveId: 'CVE-2099-2002' },
    { ...after, findingId: 'b-unmatched-2', cveId: 'CVE-2099-2002', installedVersion: '2.1.0' },
  );
  renderPair(a, b);

  const card = summary();
  const heading = card.getByRole('heading', { name: 'Подтверждённые приоритетные регрессии: 2' });
  const priorities = within(heading.parentElement!).getAllByRole('listitem');
  expect(priorities[0]).toHaveTextContent('CVE-2099-1003');
  expect(priorities[1]).toHaveTextContent('MEDIUM → HIGH');
  expect(card.queryByText('CVE-2099-2002')).not.toBeInTheDocument();
  expect(card.getByRole('row', { name: 'HIGH 1 4' })).toBeVisible();

  await userEvent.setup().click(card.getByText('Достоверность и ограничения'));
  expect(card.getByText(/неоднозначных групп \(1\)/)).toBeVisible();
  expect(card.getByText(/несопоставимых источников: 1/)).toBeVisible();
});

it('reports a verified USER regression in the selected A to B direction', async () => {
  const [a, b] = await loadPair();
  renderPair(b, a);
  expect(summary().getByText('A: ненулевой UID; B: root по умолчанию.')).toBeVisible();
  expect(summary().getByRole('heading', { name: 'Подтверждённые приоритетные регрессии: 2' })).toBeVisible();
});

it('keeps independently comparable SBOM evidence when the CVE releases differ', async () => {
  renderPair(...(await loadPair(ids.a, ids.reassessment)));
  const card = summary();
  expect(card.getByText('Причина: Проверки использовали разные релизы базы CVE.')).toBeVisible();
  expect(card.queryByRole('table')).not.toBeInTheDocument();
  expect(card.queryByRole('heading', { name: /Новые записи CVE в B/ })).not.toBeInTheDocument();
  expect(card.getByRole('heading', { name: 'Изменения версий по SBOM: 1' })).toBeVisible();
});

it('keeps the existing same-image reassessment separate from the version summary', async () => {
  renderPair(...(await loadPair(ids.b, ids.reassessment)), { reassessment: true });
  expect(screen.queryByRole('region', { name: summaryName })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Переоценка одной сборки (CVE)' })).toBeVisible();
});

it('scores comparable builds using complete severity counts at a common instant', async () => {
  const [a, b] = await loadPair();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-01T11:00:00Z'));
  try {
    renderPair(a, b);
    expect(summary().getByText('Индекс безопасности · A 47 → B 70 из 100')).toBeVisible();
  } finally {
    clock.mockRestore();
  }

  cleanup();
  renderPair(a, { ...b, status: { ...b.status, platform: 'linux/arm64' } });
  const card = summary();
  expect(card.queryByRole('table')).not.toBeInTheDocument();
  expect(card.getByRole('heading', { name: 'SBOM не сопоставлен' })).toBeVisible();
  expect(
    card.getByRole('heading', { name: 'Подтверждённые приоритетные регрессии: нет данных' }),
  ).toBeVisible();
  expect(card.queryByText(/Индекс безопасности/)).not.toBeInTheDocument();
});
