import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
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
import { countVulnerabilityIdentifiers } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { compareDemoIds as ids } from '@/shared/api/scans/scanComparisonFixture';
import type { ImageConfigReport } from '@/shared/api/scans/imageConfigReport';

type Root = ImageConfigReport['findings'][number]['classification'];
const loadPair = (a: string = ids.a, b: string = ids.b) =>
  loadScanComparison(fixtureScanTransport, a, b, new AbortController().signal);
const policy = (a: ScanSnapshot, b: ScanSnapshot, reevaluation = false) =>
  evaluateReleaseDecision([a, b], compareVulnerabilities(a, b), compareInventories(a, b), reevaluation);

function withUser(snapshot: ScanSnapshot, root?: Root): ScanSnapshot {
  const { status } = snapshot;
  const coverage = status.perCheck?.config;

  if (!status.config || !coverage || !status.digest) {
    throw new Error('Expected a checked USER fixture');
  }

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

const query: SbomRow = { ecosystem: 'npm', name: 'example-web', version: '1.0.0' };

function useSeveralVersions(a: ScanSnapshot, b: ScanSnapshot) {
  addSbomRows(a, { ...query, version: '1.0.1' });
  addSbomRows(
    b,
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
      coverage: { outcome: 'INDETERMINATE' },
      noLongerDetected: 0,
    });
  });

  it('passes all three rules and does not treat changed severity as a new entry', async () => {
    const [a, b] = await loadPair();
    const retained = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1002');

    if (!retained) {
      throw new Error('Missing retained CVE fixture');
    }

    retained.severity = 'HIGH';
    expect(policy(withUser(a), withUser(b))).toMatchObject({
      policyVersion: 'oci-release-v1',
      outcome: 'PASS',
      cve: { ruleId: 'new-high-critical', outcome: 'PASS' },
      user: { ruleId: 'user-root-regression', outcome: 'PASS' },
      coverage: { ruleId: 'required-coverage', outcome: 'PASS' },
    });
    expect(policy(withUser(a, 'DEFAULT_ROOT'), withUser(b, 'NUMERIC_ROOT'))?.user).toMatchObject({
      outcome: 'PASS',
      reason: expect.stringContaining('не новая регрессия'),
    });
  });

  it('reports both confirmed failures even when required coverage is indeterminate', async () => {
    const [a, b] = await loadPair();
    const added = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');

    if (!added) {
      throw new Error('Missing added CVE fixture');
    }

    b.invalidReports.push('sbom');
    expect(policy(withUser(a), withUser(b))).toMatchObject({
      outcome: 'INDETERMINATE',
      cve: { outcome: 'PASS' },
      user: { outcome: 'PASS' },
      coverage: { outcome: 'INDETERMINATE' },
    });

    added.severity = 'CRITICAL';
    expect(policy(withUser(a), withUser(b, 'DEFAULT_ROOT'))).toMatchObject({
      policyVersion: 'oci-release-v1',
      outcome: 'FAIL',
      cve: { ruleId: 'new-high-critical', outcome: 'FAIL', example: added },
      user: {
        ruleId: 'user-root-regression',
        outcome: 'FAIL',
        reason: expect.stringContaining('DEFAULT_ROOT'),
      },
      coverage: {
        ruleId: 'required-coverage',
        outcome: 'INDETERMINATE',
        reason: 'Не подтверждены обязательные данные для сравнения: SBOM.',
      },
    });
  });

  it('distinguishes new repeated HIGH or LOW keys, singleton additions and an unknown new rating', async () => {
    const [a, b] = await loadPair();
    const original = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');

    if (!original || !b.vuln) {
      throw new Error('Missing added CVE fixture');
    }

    const second = { ...original, findingId: 'second-install', installedVersion: '2.0.0' };
    b.vuln.rows.push(second);
    syncCveCounts(b);
    expect(policy(a, b)?.cve.outcome).toBe('PASS');
    second.severity = 'HIGH';
    expect(policy(a, b)).toMatchObject({
      outcome: 'FAIL',
      cve: { outcome: 'FAIL', example: second, facts: { addedHighCritical: 1 } },
    });
    const extra = {
      ...original,
      findingId: 'new-critical',
      cveId: 'CVE-2099-4567',
      severity: 'CRITICAL' as const,
    };
    b.vuln.rows.push(extra);
    syncCveCounts(b);
    expect(policy(a, b)?.cve).toMatchObject({
      outcome: 'FAIL',
      example: extra,
      facts: { addedHighCritical: 2 },
    });
    b.vuln.rows.pop();
    b.vuln.rows.pop();
    syncCveCounts(b);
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
    addSbomRows(b, query);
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
  vi.unstubAllGlobals();
});
const title = 'Сводка проверки релиза';
const copyName = 'Скопировать сводку проверки релиза';
const downloadName = 'Скачать JSON-паспорт';
const copyButton = () =>
  within(screen.getByRole('region', { name: title })).getByRole('button', { name: copyName });

function comparisonResults(
  a: ScanSnapshot,
  b: ScanSnapshot,
  active = false,
  canCopy: (() => boolean) | null = () => true,
  listPath = '/demo/scans',
) {
  return (
    <MemoryRouter>
      <ScanComparisonResults
        snapshots={[a, b]}
        listPath={listPath}
        canCopyReleaseSummary={canCopy ?? undefined}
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

it('copies the policy version and all three rules in A → B order only on explicit action', async () => {
  const [a, b] = await loadPair(ids.a, ids.partial);
  const before = withUser(a);
  const after = withUser(b, 'DEFAULT_ROOT');
  const decision = policy(before, after);

  if (!decision) {
    throw new Error('Expected a release decision');
  }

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
      'Политика: oci-release-v1',
      `A: ${a.status.digest} (${a.status.platform})`,
      `Отчёт A: ${origin}/demo/scans/${ids.a}`,
      `B: ${b.status.digest} (${b.status.platform})`,
      `Отчёт B: ${origin}/demo/scans/${ids.partial}`,
      '',
      `Новые CVE HIGH/CRITICAL: INDETERMINATE — ${decision.cve.reason}`,
      `Переход USER на root: FAIL — ${decision.user.reason}`,
      `Обязательный охват: INDETERMINATE — ${decision.coverage.reason}`,
      '',
      'Это сводка трёх проверок, а не допуск релиза.',
    ].join('\n'),
  );
});

it('checks the copy guard at activation without writing a stale summary', async () => {
  const [a, b] = await loadPair();
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText');
  const notify = vi.spyOn(toast, 'error');
  const canCopy = vi.fn(() => true);
  render(comparisonResults(a, b, false, canCopy));
  expect(canCopy).not.toHaveBeenCalled();

  canCopy.mockReturnValue(false);
  await user.click(copyButton());
  expect(canCopy).toHaveBeenCalledTimes(1);
  expect(writeText).not.toHaveBeenCalled();
  expect(notify).toHaveBeenCalledWith(
    'Данные изменились. Откройте актуальный результат.',
    expect.any(Object),
  );
});

function stubDownload() {
  const create = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:release-evidence');
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  return { create, revoke, click };
}

it('refuses a stale JSON download before making a Blob and hands off keyboard focus', async () => {
  const [a, b] = await loadPair();
  const user = userEvent.setup();
  const { create, click } = stubDownload();
  const showError = vi.spyOn(toast, 'error');
  const canCopy = vi.fn(() => true);
  render(comparisonResults(a, b, false, canCopy));
  const button = screen.getByRole('button', { name: downloadName });
  button.focus();
  const blob = vi.fn();
  vi.stubGlobal('Blob', blob);

  canCopy.mockReturnValue(false);
  await user.keyboard('{Enter}');

  expect(canCopy).toHaveBeenCalledTimes(1);
  expect(blob).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(click).not.toHaveBeenCalled();
  expect(button).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: title })).toHaveFocus();
  expect(showError).toHaveBeenCalledWith('Данные изменились. Откройте актуальный результат.', {
    id: 'scan-release-download',
  });
});

it.each([false, true])('cleans up the JSON download URL when browser click fails=%s', async (fails) => {
  const [a, b] = await loadPair();
  const { create, revoke, click } = stubDownload();
  const showError = vi.spyOn(toast, 'error');

  if (fails) {
    click.mockImplementationOnce(() => {
      throw new Error('Internal browser error');
    });
  }

  renderResults(a, b);
  const button = screen.getByRole('button', { name: downloadName });
  button.focus();
  expect(create).not.toHaveBeenCalled();

  fireEvent.click(button);

  expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'application/json' }));
  const [link] = click.mock.contexts;
  expect(link).toHaveProperty('download', 'evidence-v1.json');
  expect(link).not.toBeInTheDocument();
  expect(button).toHaveFocus();

  if (fails) {
    expect(showError).toHaveBeenCalledWith('Не удалось скачать JSON-паспорт.', {
      id: 'scan-release-download',
    });
    expect(screen.queryByText('Internal browser error')).not.toBeInTheDocument();
  }

  await vi.waitFor(() => expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:release-evidence'));
});

it.each([
  ['missing guard', null, '/demo/scans'],
  ['invalid evidence', () => true, '/preview/scans'],
] as const)('hides JSON download for %s and preserves report link focus', async (_, canCopy, path) => {
  const [a, b] = await loadPair();
  const view = renderResults(a, b);
  const button = screen.getByRole('button', { name: downloadName });
  const link = screen.getByRole('link', { name: 'Охват отчёта A' });
  link.focus();

  view.rerender(comparisonResults(a, b, false, canCopy, path));

  expect(button).not.toBeInTheDocument();
  expect(link).toHaveFocus();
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
  const before = withUser(a);
  const after = withUser(b, 'DEFAULT_ROOT');
  const decision = policy(before, after);

  if (!decision) {
    throw new Error('Expected a release decision');
  }

  renderResults(before, after);
  const summary = screen.getByRole('region', { name: title });
  const card = within(summary);
  expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(title);
  expect(summary).toHaveTextContent('Политика: oci-release-v1');
  const policyScope = card.getByText(/Сводка не выдаёт допуск к релизу/);
  expect(policyScope).not.toBeVisible();
  await userEvent.setup().click(card.getByText('Политика:', { selector: 'summary' }));
  expect(policyScope).toBeVisible();
  const rules = card.getAllByRole('listitem');
  expect(rules).toHaveLength(3);
  expect(rules[0]).toHaveTextContent('Новые CVE HIGH/CRITICAL');
  expect(within(rules[0]).getByText('PASS')).toBeVisible();
  expect(rules[1]).toHaveTextContent('Переход USER на root');
  expect(within(rules[1]).getByText('FAIL')).toBeVisible();
  expect(card.getAllByText('FAIL')).toHaveLength(2);
  const coverage = within(rules[2]);
  expect(coverage.getByText('Обязательный охват')).toBeVisible();
  expect(coverage.getByText('PASS')).toBeVisible();
  expect(coverage.getByText(decision.coverage.reason)).toBeVisible();
  expect(coverage.getByRole('link', { name: 'Охват отчёта A' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.a}#report-coverage-heading`,
  );
  expect(coverage.getByRole('link', { name: 'Охват отчёта B' })).toHaveAttribute(
    'href',
    `/demo/scans/${ids.b}#report-coverage-heading`,
  );
  expect(card.getByText('Записи «CVE × пакет» только в A: 1.')).toBeVisible();
  expect(card.getByRole('link', { name: 'USER перешёл на root' })).toBeVisible();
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
    const [cve, , coverage] = card.getAllByRole('listitem');
    expect(within(cve).getByText('INDETERMINATE')).toBeVisible();
    expect(within(coverage).getByText('INDETERMINATE')).toBeVisible();
    expect(card.queryByText(/Записи «CVE × пакет» только в A/)).not.toBeInTheDocument();
    expect(card.getByText(new RegExp(root))).toBeVisible();
    await user.click(card.getByText('Проверить версию пакета из бюллетеня'));
    await user.click(card.getByRole('button', { name: 'Сверить с SBOM' }));
    expect(card.getByRole('combobox', { name: 'Экосистема' })).toHaveFocus();
    expect(card.getByRole('textbox', { name: 'Имя пакета' })).toHaveAccessibleDescription(
      'Укажите имя пакета.',
    );
    expect(card.getByRole('textbox', { name: 'Точная версия' })).toHaveAccessibleDescription(
      'Укажите точную версию.',
    );
    await user.selectOptions(card.getByRole('combobox', { name: 'Экосистема' }), query.ecosystem);
    await user.type(card.getByRole('textbox', { name: 'Имя пакета' }), query.name);
    const version = card.getByRole('textbox', { name: 'Точная версия' });
    await user.type(version, `${query.version}{Enter}`);
    expect(version).toHaveFocus();
    const result = within(
      card.getByText(/^Точная версия в SBOM: A — найдена, B — не найдена\./).closest('[aria-live]')!,
    );
    expect(result.getByText(/Другие версии: в A и B/)).toBeVisible();
    expect(result.getByText('USER в B: root.')).toBeVisible();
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
    expect(card.queryByText('USER в B: root.')).not.toBeInTheDocument();
  },
);

it('links a confirmed new CVE in B even when both USER checks were not requested', async () => {
  const [a, b] = await loadPair();
  const added = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');

  if (!added) {
    throw new Error('Missing added CVE fixture');
  }

  added.severity = 'CRITICAL';
  a.status.checks = b.status.checks = ['vuln', 'sbom'];
  renderResults(a, b);

  const card = within(screen.getByRole('region', { name: title }));
  expect(card.getAllByText('FAIL')).toHaveLength(2);
  const [, user, coverage] = card.getAllByRole('listitem');
  expect(within(user).getByText('INDETERMINATE')).toBeVisible();
  expect(within(coverage).getByText('INDETERMINATE')).toBeVisible();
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
] as const)('omits the release actions for %s → %s (reevaluation=%s)', async (a, b, active) => {
  renderResults(...(await loadPair(a, b)), active);
  expect(screen.queryByRole('region', { name: title })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: copyName })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: downloadName })).not.toBeInTheDocument();
});
