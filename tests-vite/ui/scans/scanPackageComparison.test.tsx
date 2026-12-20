import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { loadScanComparison } from '@/features/scans/comparison/reports';
import { ScanComparisonResults } from '@/features/scans/comparison/presentation';
import type { ScanSnapshot } from '@/features/scans/comparison/analysis';
import type { SbomRow } from '@/features/saved-report';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { countVulnerabilityIdentifiers } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { compareDemoIds as ids } from '@/shared/api/scans/scanComparisonFixture';

afterEach(cleanup);

const loadPair = (a: string = ids.a, b: string = ids.b) =>
  loadScanComparison(fixtureScanTransport, a, b, new AbortController().signal);

function checkedReports(snapshot: ScanSnapshot) {
  const { sbom, vuln } = snapshot;

  if (!sbom || !vuln) {
    throw new Error('Expected checked synthetic reports');
  }

  return { sbom, vuln };
}

function syncCveCounts({ status, vuln }: ScanSnapshot) {
  const coverage = status.perCheck?.vuln;

  if (!coverage || !vuln) {
    throw new Error('Expected a checked CVE fixture');
  }

  coverage.findingCount = vuln.metadata.findingCount = vuln.rows.length;
  status.identifierCounts = vuln.metadata.identifierCounts = countVulnerabilityIdentifiers(vuln.rows);
}

function addSbomRows({ status, sbom }: ScanSnapshot, ...rows: SbomRow[]) {
  const coverage = status.perCheck?.sbom;

  if (!coverage || !sbom) {
    throw new Error('Expected a checked SBOM fixture');
  }

  sbom.rows.push(...rows);
  coverage.componentCount = sbom.metadata.componentCount = sbom.rows.length;
}

function renderPair(a: ScanSnapshot, b: ScanSnapshot, reassessment = false) {
  render(
    <MemoryRouter>
      <ScanComparisonResults
        snapshots={[a, b]}
        listPath="/demo/scans"
        selectors={[undefined, undefined]}
        actions={null}
        reassessment={{ active: reassessment, toggleTo: '?' }}
      />
    </MemoryRouter>,
  );

  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;

async function showPackages(user: User) {
  await user.click(screen.getByRole('button', { name: 'По пакетам' }));

  return screen.getByRole('region', { name: 'Пакеты' });
}

async function openPackage(user: User, label: string) {
  const summary = screen.getByText(label, { selector: 'summary strong' });
  const item = summary.closest('details')!;
  expect(item).not.toHaveAttribute('open');
  await user.click(summary);
  const scope = within(item);
  await scope.findAllByRole('heading', { level: 3 });
  expect(item).toHaveAttribute('open');

  return scope;
}

function group(scope: ReturnType<typeof within>, heading: string, level = 4) {
  return within(scope.getByRole('heading', { name: heading, level }).parentElement!);
}

function expectSides(scope: ReturnType<typeof within>, before: string, after: string) {
  const sides = scope.getAllByRole('definition');
  expect(sides).toHaveLength(2);
  expect(sides[0]).toHaveTextContent(before);
  expect(sides[1]).toHaveTextContent(after);
}

it('defaults to categories and compares CVE sets per package even when the counts are equal', async () => {
  const [a, b] = await loadPair();
  const left = checkedReports(a);
  const right = checkedReports(b);
  right.vuln.rows[1] = { ...right.vuln.rows[1], packageName: 'example-web', installedVersion: '2.0.0' };
  const unchanged = { ...left.vuln.rows[0], cveId: 'CVE-2099-2001', installedVersion: '2.0.0' };
  left.vuln.rows.push({ ...unchanged, findingId: 'a-unchanged' });
  right.vuln.rows.push({ ...unchanged, findingId: 'b-unchanged' });
  syncCveCounts(a);
  syncCveCounts(b);
  expect(left.vuln.rows).toHaveLength(right.vuln.rows.length);

  const user = renderPair(a, b);
  const categories = screen.getByRole('button', { name: 'По категориям', pressed: true });
  const packages = screen.getByRole('button', { name: 'По пакетам', pressed: false });
  expect(screen.getByRole('region', { name: 'Состав пакетов (SBOM)' })).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Пакеты' })).not.toBeInTheDocument();

  categories.focus();
  await user.tab();
  expect(packages).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(packages).toHaveFocus();
  expect(packages).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('region', { name: 'Состав пакетов (SBOM)' })).not.toBeInTheDocument();

  const web = await openPackage(user, 'npm / example-web');
  expectSides(group(web, 'Версии пакета (SBOM)', 3), '1.0.0', '2.0.0');
  expect(group(web, 'Только в B').getByText('CVE-2099-1003')).toBeVisible();
  expect(group(web, 'Только в A').getByText('CVE-2099-1001')).toBeVisible();
  const retained = group(web, 'В обоих отчётах');
  const changed = within(retained.getByText('CVE-2099-1002').closest('li')!);
  expectSides(changed, '1.0.0 / MEDIUM', '2.0.0 / MEDIUM');
  expect(retained.getByText('CVE-2099-2001')).toBeVisible();

  await user.click(categories);
  expect(categories).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('region', { name: 'Пакеты' })).not.toBeInTheDocument();
});

it('filters unchanged packages and keeps ambiguous ones explicitly marked', async () => {
  const [a, b] = await loadPair();
  const stable = { ecosystem: 'npm' as const, name: 'stable', version: '1.0.0' };
  addSbomRows(a, stable);
  addSbomRows(b, stable, { ecosystem: 'deb', name: 'base-files', version: '13.0.0' });
  const user = renderPair(a, b);
  const packages = within(await showPackages(user));
  const changes = packages.getByRole('checkbox', { name: 'Только изменения' });
  expect(changes).not.toBeChecked();
  expect(packages.getByText('npm / stable')).toBeVisible();

  changes.focus();
  await user.keyboard(' ');
  expect(changes).toHaveFocus();
  expect(changes).toBeChecked();
  expect(packages.queryByText('npm / stable')).not.toBeInTheDocument();
  expect(packages.getByText('deb / base-files').closest('summary')).toHaveTextContent(
    'Есть неоднозначные записи',
  );
  expect(packages.getByText('npm / example-web')).toBeVisible();
  expect(packages.getByRole('status')).toHaveTextContent('4 из 5');

  await user.click(changes);
  expect(packages.getByText('npm / stable')).toBeVisible();
});

it('links each present record by side and links an absent CVE to the section instead', async () => {
  const user = renderPair(...(await loadPair()));
  await showPackages(user);
  const web = await openPackage(user, 'npm / example-web');
  expect(web.getByRole('link', { name: 'Открыть example-web 2.0.0 в SBOM B' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.b}#scan-evidence?kind=sbom&ecosystem=npm&name=example-web&version=2.0.0`,
  );
  expect(
    web.getByRole('link', { name: 'Открыть CVE-2099-1001, example-web 1.0.0 в отчёте A' }),
  ).toHaveAttribute('href', `/demo/scans/${ids.a}#scan-evidence?kind=vuln&id=a-CVE-2099-1001`);
  expect(web.queryByRole('link', { name: /CVE-2099-1001.*отчёте B/ })).not.toBeInTheDocument();
  expect(web.getByRole('link', { name: 'Открыть результаты CVE в отчёте B' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.b}#scan-report-vulnerabilities`,
  );
});

it('keeps identical names and CVE IDs in different ecosystems separate', async () => {
  const [a, b] = await loadPair();
  const left = checkedReports(a);
  const right = checkedReports(b);
  addSbomRows(a, { name: 'example-web', ecosystem: 'deb', version: '11.1' });
  addSbomRows(b, { name: 'example-web', ecosystem: 'deb', version: '11.2' });
  right.vuln.rows.push({
    ...left.vuln.rows[0],
    findingId: 'b-deb-example',
    ecosystem: 'deb',
    installedVersion: '11.2',
  });
  syncCveCounts(b);

  const user = renderPair(a, b);
  await showPackages(user);
  const deb = await openPackage(user, 'deb / example-web');
  const npm = await openPackage(user, 'npm / example-web');
  expectSides(group(deb, 'Версии пакета (SBOM)', 3), '11.1', '11.2');
  expectSides(group(npm, 'Версии пакета (SBOM)', 3), '1.0.0', '2.0.0');
  expect(group(deb, 'Только в B').getByText('CVE-2099-1001')).toBeVisible();
  expect(group(npm, 'Только в A').getByText('CVE-2099-1001')).toBeVisible();
});

it('shows each ambiguous version and CVE record by side without assigning a CVE delta', async () => {
  const [a, b] = await loadPair();
  const left = checkedReports(a);
  const right = checkedReports(b);
  addSbomRows(a, { name: 'example-web', ecosystem: 'npm', version: '1.1.0' });
  left.vuln.rows.push({ ...left.vuln.rows[1], findingId: 'a-second-install', installedVersion: '1.1.0' });
  right.vuln.rows.push({ ...right.vuln.rows[0], findingId: 'b-second-install', installedVersion: '2.1.0' });
  syncCveCounts(a);
  syncCveCounts(b);

  const user = renderPair(a, b);
  await showPackages(user);
  const web = await openPackage(user, 'npm / example-web');
  const versions = group(web, 'Версии пакета (SBOM)', 3);
  expect(versions.getByText('Несколько записей SBOM.')).toBeVisible();
  const [sbomA, sbomB] = versions.getAllByRole('definition');
  expect(
    within(sbomA)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['1.0.0', '1.1.0']);
  expect(sbomB).toHaveTextContent('2.0.0');
  expect(versions.queryByText('2.1.0')).not.toBeInTheDocument();

  const unpaired = group(web, 'CVE не сопоставлены: несколько записей');
  expect(unpaired.getByText('CVE-2099-1002')).toBeVisible();
  const [cveA, cveB] = unpaired.getAllByRole('definition');
  expect(
    within(cveA)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['1.0.0 / MEDIUM', '1.1.0 / MEDIUM']);
  expect(
    within(cveB)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['2.0.0 / MEDIUM', '2.1.0 / MEDIUM']);
  expect(web.queryByRole('heading', { name: 'Только в B' })).not.toBeInTheDocument();
  expect(web.queryByRole('heading', { name: 'В обоих отчётах' })).not.toBeInTheDocument();
  expect(group(web, 'Только в A').queryByText('CVE-2099-1002')).not.toBeInTheDocument();
});

it.each([
  [ids.reassessment, 'Проверки использовали разные релизы базы CVE.'],
  [ids.partial, 'B: Не выполнено (DB_UNAVAILABLE).'],
])('compares SBOM without showing empty CVE groups for %s', async (rightId, reason) => {
  const [a, b] = await loadPair(ids.a, rightId);
  const user = renderPair(a, b);
  const region = await showPackages(user);
  expect(within(region).getByText(reason)).toBeVisible();
  const web = await openPackage(user, 'npm / example-web');
  expectSides(group(web, 'Версии пакета (SBOM)', 3), '1.0.0', '2.0.0');
  expect(within(region).getAllByText('CVE не сопоставимы.')).toHaveLength(1);
  expect(web.queryByRole('heading', { name: 'Уязвимости (CVE)' })).not.toBeInTheDocument();
  expect(web.queryByText(/CVE-2099-/)).not.toBeInTheDocument();
});

it('does not derive SBOM versions from CVE when the inventory report is incomplete', async () => {
  const [a, b] = await loadPair();
  b.invalidReports.push('sbom');
  const user = renderPair(a, b);
  const region = await showPackages(user);
  expect(within(region).getByText('B: не удалось подтвердить полный отчёт.')).toBeVisible();
  const web = await openPackage(user, 'npm / example-web');
  expect(within(region).getAllByText('SBOM не сопоставим.')).toHaveLength(1);
  expect(web.queryByRole('heading', { name: 'Версии пакета (SBOM)' })).not.toBeInTheDocument();
  expect(group(web, 'В обоих отчётах').getByText('CVE-2099-1002')).toBeVisible();
  expect(within(region).queryByText('deb / base-files')).not.toBeInTheDocument();
});

it('distinguishes confirmed empty CVE results from two unavailable categories', async () => {
  const [a, b] = await loadPair();
  for (const snapshot of [a, b]) {
    const { vuln } = checkedReports(snapshot);
    vuln.rows = [];
    syncCveCounts(snapshot);
  }
  const noSbom: ScanSnapshot = { ...b, sbom: undefined, invalidReports: ['sbom'] };
  const empty = 'В сопоставимых отчётах нет записей о пакетах.';
  const checked = within(await showPackages(renderPair(a, noSbom)));
  expect(checked.getByText('SBOM не сопоставим.')).toBeVisible();
  expect(checked.queryByText('CVE не сопоставимы.')).not.toBeInTheDocument();
  expect(checked.getByText(empty)).toBeVisible();

  cleanup();
  const missing = within(
    await showPackages(renderPair(a, { ...noSbom, vuln: undefined, invalidReports: ['sbom', 'vuln'] })),
  );
  expect(missing.getByText('SBOM не сопоставим.')).toBeVisible();
  expect(missing.getByText('CVE не сопоставимы.')).toBeVisible();
  expect(missing.queryByText(empty)).not.toBeInTheDocument();
});

it('shows SBOM absence only from comparable inventories, and keeps CVE-only packages', async () => {
  const [a, b] = await loadPair();
  const { vuln } = checkedReports(b);
  vuln.rows.push({ ...vuln.rows[1], findingId: 'b-cve-only', packageName: 'cve-only' });
  syncCveCounts(b);
  const user = renderPair(a, b);
  await showPackages(user);

  const base = await openPackage(user, 'deb / base-files');
  expectSides(group(base, 'Версии пакета (SBOM)', 3), '12.0', '12.0');
  expect(base.getByText('Нет записей CVE в A и B.')).toBeVisible();
  expect(base.queryByRole('heading', { level: 4 })).not.toBeInTheDocument();
  const parser = await openPackage(user, 'npm / example-parser');
  expectSides(group(parser, 'Версии пакета (SBOM)', 3), 'Нет записи в SBOM', '1.0.0');
  const cveOnly = await openPackage(user, 'npm / cve-only');
  expectSides(group(cveOnly, 'Версии пакета (SBOM)', 3), 'Нет записи в SBOM', 'Нет записи в SBOM');
  expect(group(cveOnly, 'Только в B').getByText('CVE-2099-1003')).toBeVisible();
});

it('keeps focus on the show-more control when all package rows have been shown', async () => {
  const [a, b] = await loadPair();
  addSbomRows(
    b,
    ...Array.from({ length: 20 }, (_, i) => ({
      ecosystem: 'npm' as const,
      name: `pkg-${String(i).padStart(2, '0')}`,
      version: '1.0.0',
    })),
  );
  const user = renderPair(a, b);
  const region = await showPackages(user);
  expect(within(region).getAllByRole('listitem')).toHaveLength(20);
  const more = within(region).getByRole('button', { name: 'Показать ещё пакеты' });
  await user.click(more);
  expect(within(region).getAllByRole('listitem')).toHaveLength(24);
  expect(more).toHaveFocus();
  expect(more).toHaveAttribute('aria-disabled', 'true');
  expect(more).toHaveAccessibleName('Все пакеты показаны');
});

it.each([false, true])(
  'keeps the result for one digest unchanged (reassessment: %s)',
  async (reassessment) => {
    const [a, b] = await loadPair(ids.b, ids.reassessment);
    renderPair(a, b, reassessment);
    expect(screen.queryByRole('button', { name: 'По пакетам' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Состав пакетов (SBOM)' })).toBeVisible();

    if (reassessment) {
      expect(screen.getByRole('region', { name: 'Переоценка одной сборки (CVE)' })).toBeVisible();
      expect(screen.getByText('Только в B')).toBeVisible();
      expect(screen.getByRole('link', { name: 'Обычное сравнение CVE' })).toBeVisible();
    } else {
      expect(screen.getByRole('link', { name: 'Посмотреть переоценку той же сборки' })).toBeVisible();
    }
  },
);
