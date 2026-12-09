import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadScanComparison } from '@/features/scans/comparison/reports';
import { ScanComparisonResults, ScanConfigComparison } from '@/features/scans/comparison/presentation';
import {
  compareBulletinPackage,
  compareInventories,
  compareVulnerabilities,
  evaluateReleaseDecision,
  type ScanSnapshot,
} from '@/features/scans/comparison/analysis';
import type { SbomRow } from '@/features/saved-report';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { compareDemoIds as ids } from '@/shared/api/scans/scanComparisonFixture';
import type { ImageConfigReport } from '@/shared/api/scans/imageConfigReport';

type Root = ImageConfigReport['findings'][number]['classification'];
const loadPair = (a: string = ids.a, b: string = ids.b) =>
  loadScanComparison(fixtureScanTransport, a, b, new AbortController().signal);
const policy = (a: ScanSnapshot, b: ScanSnapshot, reevaluation = false) =>
  evaluateReleaseDecision([a, b], compareVulnerabilities(a, b), reevaluation);

function withUser(snapshot: ScanSnapshot, root?: Root): ScanSnapshot {
  const { status } = snapshot;
  const coverage = status.perCheck?.config;
  if (!status.config || !coverage || !status.digest) throw new Error('Expected a checked USER fixture');
  const findings: ImageConfigReport['findings'] = root
    ? [
        {
          findingId: `sha256:${'e'.repeat(64)}`,
          ruleId: 'IMGCFG_USER_ROOT',
          category: 'image-config',
          severity: 'MEDIUM',
          severitySource: 'image-config-user-v1',
          classification: root,
          message:
            root === 'DEFAULT_ROOT'
              ? 'Image metadata uses the default root user.'
              : 'Image metadata declares numeric UID 0.',
          recommendation: 'Set an explicit non-zero numeric image user; verify runtime identity separately.',
          location: '/config/User',
          manifestDigest: status.digest,
          configDigest: `sha256:${'f'.repeat(64)}`,
          platform: { os: 'linux', architecture: 'amd64' },
        },
      ]
    : [];
  return {
    ...snapshot,
    status: {
      ...status,
      config: { ...status.config, findings },
      perCheck: { ...status.perCheck, config: { ...coverage, findingCount: findings.length } },
    },
  };
}

const query: SbomRow = { ecosystem: 'npm', name: 'example-web', version: '1.0.0' };

function useSeveralVersions(a: ScanSnapshot, b: ScanSnapshot) {
  a.sbom?.rows.push({ ...query, version: '1.0.1' });
  b.sbom?.rows.push(
    { ...query, version: '3.0.0' },
    { ...query, ecosystem: 'deb' },
    { ...query, name: 'Example-web' },
  );
}

describe('read-only release policy', () => {
  it('returns FAIL for confirmed USER regression even when CVE coverage is unavailable', async () => {
    const [a, b] = await loadPair(ids.a, ids.partial);
    expect(policy(withUser(a), withUser(b, 'DEFAULT_ROOT'))).toMatchObject({
      outcome: 'FAIL',
      cve: { outcome: 'INDETERMINATE', reason: expect.stringContaining('DB_UNAVAILABLE') },
      user: { outcome: 'FAIL', reason: expect.stringContaining('DEFAULT_ROOT') },
      noLongerDetected: 0,
    });
  });

  it('passes both rules and does not treat changed severity as a new entry', async () => {
    const [a, b] = await loadPair();
    const retained = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1002');
    if (!retained) throw new Error('Missing retained CVE fixture');
    retained.severity = 'HIGH';
    expect(policy(withUser(a), withUser(b))).toMatchObject({
      outcome: 'PASS',
      cve: { outcome: 'PASS' },
      user: { outcome: 'PASS' },
    });
    expect(policy(withUser(a, 'DEFAULT_ROOT'), withUser(b, 'NUMERIC_ROOT'))?.user).toMatchObject({
      outcome: 'PASS',
      reason: expect.stringContaining('не новая регрессия'),
    });
  });

  it('distinguishes ambiguous HIGH, ambiguous LOW, a confirmed addition and an unknown new rating', async () => {
    const [a, b] = await loadPair();
    const original = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');
    if (!original || !b.vuln) throw new Error('Missing added CVE fixture');
    const second = { ...original, findingId: 'second-install', installedVersion: '2.0.0' };
    b.vuln.rows.push(second);
    expect(policy(a, b)?.cve.outcome).toBe('PASS');
    second.severity = 'HIGH';
    expect(policy(a, b)).toMatchObject({
      outcome: 'INDETERMINATE',
      cve: { outcome: 'INDETERMINATE', reason: expect.stringContaining('неоднозначные') },
    });
    const extra = {
      ...original,
      findingId: 'new-critical',
      cveId: 'CVE-2099-4567',
      severity: 'CRITICAL' as const,
    };
    b.vuln.rows.push(extra);
    expect(policy(a, b)?.cve).toMatchObject({ outcome: 'FAIL', example: extra });
    b.vuln.rows.pop();
    b.vuln.rows.pop();
    original.severity = 'UNKNOWN';
    expect(policy(a, b)?.cve).toMatchObject({
      outcome: 'INDETERMINATE',
      reason: expect.stringContaining('неизвестный'),
    });
  });

  it('does not treat missing or unbound USER evidence as a checked nonzero UID or root regression', async () => {
    const [a, b] = await loadPair();
    const root = withUser(b, 'NUMERIC_ROOT');
    root.status.config!.findings[0].manifestDigest = a.status.digest!;
    expect(policy(withUser(a), root)).toMatchObject({
      outcome: 'INDETERMINATE',
      user: {
        outcome: 'INDETERMINATE',
        reason: expect.stringContaining('не соответствует закреплённой цели'),
      },
    });
    root.status.config = undefined;
    expect(policy(withUser(a), root)?.user.outcome).toBe('INDETERMINATE');
  });

  it('rejects same-digest and reevaluation pairs, and never compares different CVE releases on two builds', async () => {
    const [b, reassessed] = await loadPair(ids.b, ids.reassessment);
    expect(b.status.digest).toBe(reassessed.status.digest);
    expect(policy(b, reassessed)).toBeNull();
    expect(policy(b, reassessed, true)).toBeNull();
    const [a] = await loadPair();
    expect(policy(a, reassessed, true)).toBeNull();
    expect(policy(a, reassessed)?.cve).toMatchObject({
      outcome: 'INDETERMINATE',
      reason: expect.stringContaining('разные релизы'),
    });
  });

  it('requires two different saved canonical builds of the same repository and platform', async () => {
    const [a, b] = await loadPair();
    for (const changes of [
      { state: 'running' as const },
      { scanId: a.status.scanId },
      { digest: undefined },
      { platform: undefined },
      { platform: 'linux/arm64' },
      { imageReference: b.status.imageReference?.replace('/example/', '/another/') },
    ]) {
      expect(policy(a, { ...b, status: { ...b.status, ...changes } })).toBeNull();
    }
  });

  it('confirms only exact SBOM presence, including multi-version groups, and withholds incomplete inventories', async () => {
    const [a, b] = await loadPair();
    useSeveralVersions(a, b);
    const comparePackage = () => compareBulletinPackage([a, b], compareInventories(a, b), query);
    expect(compareInventories(a, b).delta?.ambiguous.length).toBeGreaterThan(0);
    expect(comparePackage()).toEqual({
      kind: 'compared',
      before: { exact: true, otherVersions: true },
      after: { exact: false, otherVersions: true },
    });
    b.sbom?.rows.push(query);
    expect(comparePackage()).toMatchObject({ after: { exact: true, otherVersions: true } });
    b.invalidReports.push('sbom');
    expect(comparePackage()).toMatchObject({
      kind: 'unavailable',
      reason: expect.stringContaining('полный отчёт'),
    });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const title = 'Решение по релизу';
const copyName = 'Скопировать сводку проверки релиза';
const copyButton = () =>
  within(screen.getByRole('region', { name: title })).getByRole('button', { name: copyName });

function comparisonResults(a: ScanSnapshot, b: ScanSnapshot, active = false) {
  return (
    <MemoryRouter>
      <ScanComparisonResults
        snapshots={[a, b]}
        listPath="/demo/scans"
        canCopyReleaseSummary={() => true}
        selectors={[undefined, undefined]}
        actions={null}
        reassessment={{ active, toggleTo: '?' }}
        supplement={<ScanConfigComparison a={a} b={b} />}
      />
    </MemoryRouter>
  );
}

function renderResults(a: ScanSnapshot, b: ScanSnapshot, active = false) {
  return render(comparisonResults(a, b, active));
}

it('copies both rule outcomes and reasons in A → B order only on explicit action', async () => {
  const [a, b] = await loadPair(ids.a, ids.partial);
  const before = withUser(a);
  const after = withUser(b, 'DEFAULT_ROOT');
  const decision = policy(before, after);
  if (!decision) throw new Error('Expected a release decision');
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  renderResults(before, after);

  await user.click(screen.getByRole('button', { name: 'По пакетам' }));
  expect(writeText).not.toHaveBeenCalled();
  await user.click(copyButton());

  const origin = window.location.origin;
  expect(writeText).toHaveBeenCalledTimes(1);
  expect(writeText).toHaveBeenCalledWith(
    [
      '[ДЕМО] Сводка проверки релиза: FAIL',
      `A: ${a.status.digest} (${a.status.platform})`,
      `Отчёт A: ${origin}/demo/scans/${ids.a}`,
      `B: ${b.status.digest} (${b.status.platform})`,
      `Отчёт B: ${origin}/demo/scans/${ids.partial}`,
      '',
      `Новые CVE HIGH/CRITICAL: INDETERMINATE — ${decision.cve.reason}`,
      `Переход USER на root: FAIL — ${decision.user.reason}`,
      '',
      'Это сводка двух проверок, а не допуск релиза.',
    ].join('\n'),
  );
});

it('resets the failed copy action when the displayed pair changes', async () => {
  const [a, b] = await loadPair();
  const user = userEvent.setup();
  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockRejectedValueOnce(new Error('Clipboard unavailable'))
    .mockResolvedValue(undefined);
  const view = renderResults(a, b);
  const previous = copyButton();
  await user.click(previous);
  expect(writeText).toHaveBeenCalledTimes(1);

  view.rerender(comparisonResults(b, a));
  expect(previous).not.toBeInTheDocument();
  expect(writeText).toHaveBeenCalledTimes(1);
  await user.click(copyButton());
  expect(writeText).toHaveBeenCalledTimes(2);
  expect(writeText).toHaveBeenLastCalledWith(
    expect.stringContaining(
      [
        `A: ${b.status.digest} (${b.status.platform})`,
        `Отчёт A: ${window.location.origin}/demo/scans/${ids.b}`,
        `B: ${a.status.digest} (${a.status.platform})`,
        `Отчёт B: ${window.location.origin}/demo/scans/${ids.a}`,
      ].join('\n'),
    ),
  );
});

it('renders the preview first, reports opposite CVE/USER changes without input, and keeps evidence available in package mode', async () => {
  const [a, b] = await loadPair();
  renderResults(withUser(a), withUser(b, 'DEFAULT_ROOT'));
  const card = within(screen.getByRole('region', { name: title }));
  expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(title);
  expect(card.getAllByText('FAIL')).toHaveLength(2);
  expect(card.getByText('PASS')).toBeVisible();
  expect(card.getByText(/Записи «CVE × пакет» из A больше не обнаружены в B: 1/)).toBeVisible();
  expect(card.getByText(/не доказывает исправление CVE/)).toBeVisible();
  expect(card.getByRole('link', { name: 'CVE в B' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.b}#scan-report-vulnerabilities`,
  );
  await userEvent.setup().click(screen.getByRole('button', { name: 'По пакетам' }));
  const details = screen.getByRole('region', { name: 'Настройки образа: USER' });
  expect(card.getByRole('link', { name: 'Настройки USER в A и B' })).toHaveAttribute(
    'href',
    `#${details.id}`,
  );
});

it.each(['DEFAULT_ROOT', 'NUMERIC_ROOT'] as const)(
  'shows exact missing SBOM version alongside confirmed %s, independently of CVE coverage',
  async (root) => {
    const [a, b] = await loadPair(ids.a, ids.partial);
    useSeveralVersions(a, b);
    const user = userEvent.setup();
    renderResults(withUser(a), withUser(b, root));
    const card = within(screen.getByRole('region', { name: title }));
    expect(card.getByText('INDETERMINATE')).toBeVisible();
    expect(card.queryByText(/больше не обнаружены в B/)).not.toBeInTheDocument();
    await user.click(card.getByText('Проверить версию пакета из бюллетеня'));
    await user.click(card.getByRole('button', { name: 'Сверить с SBOM' }));
    expect(card.getByText(/укажите имя и точную версию/)).toBeVisible();
    await user.selectOptions(card.getByRole('combobox', { name: 'Экосистема' }), query.ecosystem);
    await user.type(card.getByRole('textbox', { name: 'Имя пакета' }), query.name);
    const version = card.getByRole('textbox', { name: 'Точная версия' });
    await user.type(version, `${query.version}{Enter}`);
    expect(version).toHaveFocus();
    const result = within(
      card.getByText('Точная версия есть в SBOM A и не найдена в SBOM B.').closest('[aria-live]')!,
    );
    expect(result.getByText(/Другие версии этого пакета есть в A и B/)).toBeVisible();
    expect(result.getByText('При этом USER ухудшился.')).toBeVisible();
    expect(result.getByText(new RegExp(root))).toBeVisible();
    expect(result.getByText(/не подтверждение устранения CVE или риска/)).toBeVisible();
    expect(result.getByRole('link', { name: 'Точная запись SBOM A' })).toHaveAttribute(
      'href',
      `/demo/scans/${ids.a}#scan-evidence?kind=sbom&ecosystem=npm&name=example-web&version=1.0.0`,
    );
    expect(result.getByRole('link', { name: 'Охват SBOM в B' })).toHaveAttribute(
      'href',
      `/demo/scans/${ids.partial}#report-coverage-heading`,
    );
    expect(result.getByRole('link', { name: 'Настройки USER в A и B' })).toHaveAttribute(
      'href',
      '#compare-user',
    );
    await user.clear(version);
    expect(card.queryByText('При этом USER ухудшился.')).not.toBeInTheDocument();
  },
);

it('links a confirmed new CVE in B even when both USER checks were not requested', async () => {
  const [a, b] = await loadPair();
  const added = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');
  if (!added) throw new Error('Missing added CVE fixture');
  added.severity = 'CRITICAL';
  a.status.checks = b.status.checks = ['vuln', 'sbom'];
  renderResults(a, b);

  const card = within(screen.getByRole('region', { name: title }));
  expect(card.getAllByText('FAIL')).toHaveLength(2);
  expect(card.getByText('INDETERMINATE')).toBeVisible();
  expect(card.getByRole('link', { name: 'Пример в B: CVE-2099-1003, example-parser' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.b}#scan-evidence?kind=vuln&id=b-CVE-2099-1003`,
  );
  expect(card.getByRole('link', { name: 'Охват USER в A' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.a}#report-coverage-heading`,
  );
  expect(screen.queryByRole('region', { name: 'Настройки образа: USER' })).not.toBeInTheDocument();
});

it.each([
  [ids.b, ids.reassessment, false],
  [ids.b, ids.reassessment, true],
  [ids.a, ids.b, true],
] as const)('omits the preview and copy for %s → %s (reevaluation=%s)', async (a, b, active) => {
  renderResults(...(await loadPair(a, b)), active);
  expect(screen.queryByRole('region', { name: title })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: copyName })).not.toBeInTheDocument();
});
