import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { GitHubSourceReportView } from '@/pages/scans/GitHubSourceReportView/GitHubSourceReportView';
import * as scanSessionApi from '@/shared/api/auth/scanSession';
import {
  buildGitHubCycloneDx,
  buildGitHubSarif,
  downloadGitHubReport,
} from '@/shared/api/scans/githubReportExport';
import { createGitHubScanTransport, type GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { chooseScanSelect } from './scanSelectTestUtils';

const sha = 'a'.repeat(40);
const repositoryUrl = 'https://github.com/owner/commit';
const commitUrl = `${repositoryUrl}/commit/${sha}`;
const now = '2026-12-10T10:00:00.000Z';
const archiveSha256 = 'b'.repeat(64);
const npmLock = 'apps/web #1/package-lock.json';
const pnpmLock = 'pnpm-lock.yaml';
const secretRef = `git-file-${'c'.repeat(64)}`;
const configurationRef = `git-file-${'d'.repeat(64)}`;
const hiddenPath = 'private/hidden-source.txt';

const report: GitHubSourceReport = {
  version: 1,
  commitUrl,
  archiveSha256,
  checkedAt: now,
  trackedFiles: 50,
  inspectedFiles: 48,
  omittedFiles: 2,
  dependencies: {
    outcome: 'partial',
    lockfiles: [npmLock, pnpmLock],
    packages: [
      { manifest: npmLock, name: '@example/widget', version: '1.2.3+build' },
      { manifest: pnpmLock, name: '@example/widget', version: '1.2.3+build' },
      { manifest: pnpmLock, name: 'other', version: '2' },
    ],
  },
  vulnerabilities: {
    outcome: 'partial',
    dbUpdatedAt: now,
    findings: [
      {
        manifest: npmLock,
        id: 'cve-2026-1234',
        packageName: '@example/widget',
        installedVersion: '1.2.3+build',
        fixedVersion: '1.2.4',
        severity: 'CRITICAL',
      },
      {
        manifest: pnpmLock,
        id: 'ghsa-ABCD-EFGH-IJKL',
        packageName: 'other',
        installedVersion: '2',
        fixedVersion: null,
        severity: 'LOW',
      },
    ],
  },
  secrets: {
    outcome: 'partial',
    inspectedFiles: 32,
    findings: [
      { ruleId: 'github-token-format', path: secretRef, line: 42 },
      { ruleId: 'unrecognized-detector', path: hiddenPath, line: 19 },
    ],
  },
  configuration: {
    outcome: 'checked',
    inspectedFiles: 3,
    findings: [{ ruleId: 'compose-privileged', path: configurationRef, line: 7 }],
  },
};

const missing: GitHubSourceReport = {
  ...report,
  dependencies: { outcome: 'failed', lockfiles: [pnpmLock], packages: [] },
  vulnerabilities: { outcome: 'unsupported', dbUpdatedAt: null, findings: [] },
  secrets: { outcome: 'checked', inspectedFiles: 12, findings: [] },
  configuration: { outcome: 'partial', inspectedFiles: 0, findings: [] },
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opens a cited static finding on its own page and restores focus on repeated jumps', () => {
  const many = {
    ...report,
    secrets: {
      ...report.secrets,
      findings: Array.from({ length: 22 }, (_, i) => ({ ...report.secrets.findings[0], line: i + 1 })),
    },
  };
  const { rerender } = render(<GitHubSourceReportView report={many} />);
  const secrets = screen.getByRole('list', { name: 'Возможные секреты' });
  const jump = () =>
    rerender(<GitHubSourceReportView report={many} revealFinding={{ check: 'secrets', index: 21 }} />);
  jump();
  expect(secrets.children).toHaveLength(2);
  expect(secrets.children[1]).toContainElement(document.activeElement as HTMLElement);
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
  expect(secrets.children).toHaveLength(20);
  jump();
  expect(secrets.children[1]).toContainElement(document.activeElement as HTMLElement);
  rerender(<GitHubSourceReportView report={many} revealFinding={{ check: 'configuration', index: 0 }} />);
  expect(screen.getByRole('list', { name: 'Находки конфигурации' })).toContainElement(
    document.activeElement as HTMLElement,
  );
});

it('exports exact CycloneDX 1.6 components with npm PURLs, lockfile provenance and incomplete composition', () => {
  const component = 'pkg:npm/%40example/widget@1.2.3%2Bbuild';
  expect(buildGitHubCycloneDx(report)).toEqual({
    $schema: 'http://cyclonedx.org/schema/bom-1.6.schema.json',
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    metadata: {
      timestamp: now,
      component: {
        type: 'application',
        'bom-ref': commitUrl,
        name: 'owner/commit',
        version: sha,
        externalReferences: [{ type: 'vcs', url: commitUrl }],
      },
      properties: [
        { name: 'diplom:github:scope', value: 'npm ecosystem lockfiles' },
        { name: 'diplom:github:reportVersion', value: '1' },
        { name: 'diplom:github:archiveSha256', value: archiveSha256 },
        { name: 'diplom:github:trackedFiles', value: '50' },
        { name: 'diplom:github:inspectedFiles', value: '48' },
        { name: 'diplom:github:omittedFiles', value: '2' },
        { name: 'diplom:github:dependencyOutcome', value: 'partial' },
        { name: 'diplom:github:partialEvidence', value: 'true' },
      ],
    },
    components: [
      {
        type: 'library',
        'bom-ref': component,
        name: 'widget',
        group: '@example',
        version: '1.2.3+build',
        purl: component,
        properties: [npmLock, pnpmLock].map((value) => ({ name: 'diplom:github:lockfile', value })),
      },
      {
        type: 'library',
        'bom-ref': 'pkg:npm/other@2',
        name: 'other',
        version: '2',
        purl: 'pkg:npm/other@2',
        properties: [{ name: 'diplom:github:lockfile', value: pnpmLock }],
      },
    ],
    compositions: [{ aggregate: 'incomplete', assemblies: [commitUrl] }],
  });
  expect(buildGitHubCycloneDx(missing)).toMatchObject({
    components: [],
    compositions: [{ aggregate: 'unknown', assemblies: [commitUrl] }],
  });
});

it('exports exact SARIF 2.1 results and keeps static check evidence free of source paths', () => {
  const tokenMessage = { text: 'Text matches a supported GitHub token format.' };
  const unknownMessage = { text: 'A static check reported a finding with an unrecognized rule.' };
  const composeMessage = { text: 'A Compose service directly declares privileged: true.' };
  const sarif = buildGitHubSarif(report);
  expect(sarif).toEqual({
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'Diplom GitHub source report',
            rules: [
              {
                id: 'CVE-2026-1234',
                shortDescription: { text: 'Dependency advisory CVE-2026-1234' },
                helpUri: 'https://nvd.nist.gov/vuln/detail/CVE-2026-1234',
              },
              {
                id: 'GHSA-abcd-efgh-ijkl',
                shortDescription: { text: 'Dependency advisory GHSA-abcd-efgh-ijkl' },
                helpUri: 'https://github.com/advisories/GHSA-abcd-efgh-ijkl',
              },
              { id: 'github-token-format', shortDescription: tokenMessage },
              { id: 'secrets-unrecognized-rule', shortDescription: unknownMessage },
              { id: 'compose-privileged', shortDescription: composeMessage },
            ],
          },
        },
        versionControlProvenance: [{ repositoryUri: repositoryUrl, revisionId: sha }],
        properties: {
          reportVersion: 1,
          commitUrl,
          archiveSha256,
          checkedAt: now,
          trackedFiles: 50,
          inspectedFiles: 48,
          omittedFiles: 2,
          partialEvidence: true,
          coverage: {
            vulnerabilities: { outcome: 'partial', dbUpdatedAt: now },
            secrets: { outcome: 'partial', inspectedFiles: 32 },
            configuration: { outcome: 'checked', inspectedFiles: 3 },
          },
        },
        results: [
          {
            ruleId: 'CVE-2026-1234',
            level: 'error',
            message: {
              text: '@example/widget@1.2.3+build is affected by CVE-2026-1234. Fixed version: 1.2.4.',
            },
            locations: [
              { physicalLocation: { artifactLocation: { uri: 'apps/web%20%231/package-lock.json' } } },
            ],
            properties: {
              check: 'vulnerabilities',
              packageName: '@example/widget',
              installedVersion: '1.2.3+build',
              fixedVersion: '1.2.4',
              severity: 'CRITICAL',
            },
          },
          {
            ruleId: 'GHSA-abcd-efgh-ijkl',
            level: 'note',
            message: { text: 'other@2 is affected by GHSA-abcd-efgh-ijkl. No fixed version reported.' },
            locations: [{ physicalLocation: { artifactLocation: { uri: pnpmLock } } }],
            properties: {
              check: 'vulnerabilities',
              packageName: 'other',
              installedVersion: '2',
              fixedVersion: null,
              severity: 'LOW',
            },
          },
          {
            ruleId: 'github-token-format',
            level: 'warning',
            message: tokenMessage,
            properties: { check: 'secrets', locationRedacted: true },
          },
          {
            ruleId: 'secrets-unrecognized-rule',
            level: 'warning',
            message: unknownMessage,
            properties: { check: 'secrets', locationRedacted: true },
          },
          {
            ruleId: 'compose-privileged',
            level: 'warning',
            message: composeMessage,
            properties: {
              check: 'configuration',
              locationRedacted: true,
              fileReference: configurationRef,
              line: 7,
            },
          },
        ],
      },
    ],
  });
  expect(JSON.stringify(sarif)).not.toContain(secretRef);
  expect(JSON.stringify(sarif)).not.toContain(hiddenPath);
  expect(buildGitHubSarif(missing).runs[0]).toMatchObject({
    properties: { partialEvidence: true },
    results: [],
  });
});

it('marks each export partial when its own check or archive coverage is incomplete', () => {
  const checked: GitHubSourceReport = {
    ...report,
    trackedFiles: report.inspectedFiles,
    omittedFiles: 0,
    dependencies: { ...report.dependencies, outcome: 'checked' },
    vulnerabilities: { ...report.vulnerabilities, outcome: 'checked' },
    secrets: { ...report.secrets, outcome: 'checked' },
  };
  expect(buildGitHubCycloneDx(checked).compositions).toBeUndefined();
  expect(buildGitHubSarif(checked).runs[0].properties.partialEvidence).toBe(false);

  const staticPartial = { ...checked, secrets: report.secrets };
  expect(buildGitHubCycloneDx(staticPartial).compositions).toBeUndefined();
  expect(buildGitHubSarif(staticPartial).runs[0].properties.partialEvidence).toBe(true);

  const omitted = { ...checked, trackedFiles: report.trackedFiles, omittedFiles: report.omittedFiles };
  expect(buildGitHubCycloneDx(omitted).compositions).toEqual([
    { aggregate: 'incomplete', assemblies: [commitUrl] },
  ]);
  expect(buildGitHubSarif(omitted).runs[0].properties.partialEvidence).toBe(true);
});

it('consolidates file and check coverage and distinguishes a confirmed zero from an unknown total', () => {
  const { rerender } = render(<GitHubSourceReportView report={missing} />);
  expect(screen.queryByRole('region', { name: 'Уязвимости по серьёзности' })).not.toBeInTheDocument();
  const coverage = screen.getByRole('region', { name: 'Охват проверки' });
  const outcome = (label: string) => within(coverage).getByText(label).nextElementSibling;
  expect(outcome('Пропущено')).toHaveTextContent('2');
  expect(outcome('Зависимости JavaScript')).toHaveTextContent(/^Проверка не выполнена$/);
  expect(outcome('Уязвимости')).toHaveTextContent(/^Не поддерживается$/);
  expect(outcome('Возможные секреты')).toHaveTextContent('Найдено: 0');
  expect(outcome('Конфигурация (Dockerfile и Compose)')).toHaveTextContent(/^Частично · итог неизвестен$/);
  expect(screen.getAllByText('Частично · итог неизвестен')).toHaveLength(1);
  fireEvent.click(within(coverage).getByText('SHA-256 архива'));
  expect(within(coverage).getByText(archiveSha256)).toBeVisible();

  rerender(
    <GitHubSourceReportView
      report={{
        ...missing,
        vulnerabilities: { outcome: 'checked', dbUpdatedAt: now, findings: [] },
      }}
    />,
  );
  expect(outcome('Уязвимости')).toHaveTextContent('Найдено: 0');
  expect(screen.queryByRole('region', { name: 'Уязвимости по серьёзности' })).not.toBeInTheDocument();
});

it('opens severity details, combines filters and bounds rows in each inventory', async () => {
  const findings = Array.from({ length: 44 }, (_, index) => ({
    ...report.vulnerabilities.findings[0],
    id: `CVE-2026-${2000 + index}`,
    packageName: `pkg-${100 + index}`,
    severity: index < 43 ? ('HIGH' as const) : ('CRITICAL' as const),
  }));
  render(
    <GitHubSourceReportView
      report={{
        ...report,
        vulnerabilities: {
          ...report.vulnerabilities,
          findings: [...findings, report.vulnerabilities.findings[1]],
        },
        dependencies: {
          ...report.dependencies,
          packages: Array.from({ length: 45 }, (_, index) => ({
            ...report.dependencies.packages[0],
            name: `inventory-${100 + index}`,
          })),
        },
      }}
    />,
  );
  const advisories = within(screen.getByRole('region', { name: 'Уязвимости зависимостей' }));
  const summary = within(screen.getByRole('region', { name: 'Уязвимости по серьёзности' }));
  expect(summary.getByText('Средние')).toHaveTextContent('— Средние');
  expect(summary.queryByRole('button', { name: /Средние/ })).not.toBeInTheDocument();
  expect(advisories.getAllByRole('listitem')).toHaveLength(20);
  expect(advisories.getAllByRole('link')[0]).toHaveTextContent('CVE-2026-2043');
  fireEvent.click(screen.getByRole('button', { name: '43 Высокие' }));
  expect(advisories.getByRole('heading')).toHaveFocus();
  const severity = advisories.getByRole('combobox', { name: 'Серьёзность' });
  expect(severity).toHaveTextContent('Высокие');
  fireEvent.click(advisories.getByRole('button', { name: 'Далее' }));
  expect(advisories.getByText('21–40 из 43')).toBeVisible();
  const packageFilter = advisories.getByRole('searchbox', { name: 'Название пакета' });
  fireEvent.change(packageFilter, { target: { value: 'PKG-100' } });
  expect(advisories.getByRole('status')).toHaveTextContent('Найдено: 1');
  expect(advisories.getByRole('status')).toHaveClass('sr-only');
  expect(advisories.getByRole('link', { name: 'CVE-2026-2000' })).toHaveAttribute(
    'href',
    'https://nvd.nist.gov/vuln/detail/CVE-2026-2000',
  );
  expect(advisories.getByText('Версия по данным сканера:')).toHaveTextContent(
    'Версия по данным сканера: 1.2.4',
  );
  await chooseScanSelect(severity, 'Низкие');
  expect(severity).toHaveFocus();
  expect(advisories.getByText('Ничего не найдено.')).toBeVisible();
  expect(advisories.queryByText(/частично/i)).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('region', { name: 'Охват проверки' })).getByText('Уязвимости').nextElementSibling,
  ).toHaveTextContent('Частично · найдено: 45');
  fireEvent.click(screen.getByRole('button', { name: 'Все уязвимости' }));
  const search = advisories.getByRole('searchbox', { name: 'Поиск по уязвимостям' });
  fireEvent.change(search, { target: { value: 'ghsa-abcd' } });
  expect(advisories.getByRole('link', { name: 'GHSA-abcd-efgh-ijkl' })).toHaveAttribute(
    'href',
    'https://github.com/advisories/GHSA-abcd-efgh-ijkl',
  );
  expect(advisories.getByText('Версия с исправлением не указана')).toBeVisible();

  const inventory = within(screen.getByRole('region', { name: 'Зависимости' }));
  expect(within(inventory.getByRole('list', { name: 'Пакеты' })).getAllByRole('listitem')).toHaveLength(20);
  fireEvent.click(inventory.getByRole('button', { name: 'Далее' }));
  expect(inventory.getByText('21–40 из 45')).toBeVisible();
  fireEvent.change(inventory.getByRole('searchbox', { name: 'Поиск по пакетам' }), {
    target: { value: '144' },
  });
  expect(inventory.getByText('inventory-144@1.2.3+build')).toBeVisible();
  expect(inventory.getByRole('status')).toHaveTextContent('Найдено: 1');
});

it('jumps to the exact stored advisory on a new signal and preserves focus on ordinary updates', async () => {
  const duplicate = { ...report.vulnerabilities.findings[0], severity: 'LOW' as const };
  const jumpReport: GitHubSourceReport = {
    ...report,
    vulnerabilities: {
      ...report.vulnerabilities,
      findings: [
        duplicate,
        ...Array.from({ length: 41 }, (_, index) => ({
          ...duplicate,
          id: `CVE-2026-${2000 + index}`,
          severity: 'HIGH' as const,
        })),
        { ...duplicate, manifest: pnpmLock },
      ],
    },
  };
  const { rerender } = render(<GitHubSourceReportView report={jumpReport} />);
  const findings = within(screen.getByRole('region', { name: 'Уязвимости зависимостей' }));
  const search = findings.getByRole('searchbox', { name: 'Поиск по уязвимостям' });
  const severity = findings.getByRole('combobox', { name: 'Серьёзность' });
  const packageName = findings.getByRole('searchbox', { name: 'Название пакета' });
  await chooseScanSelect(severity, 'Высокие');
  fireEvent.change(packageName, { target: { value: 'other' } });
  expect(findings.queryByRole('link', { name: 'CVE-2026-1234' })).not.toBeInTheDocument();

  const reveal = { index: 0 };
  rerender(<GitHubSourceReportView report={jumpReport} revealFinding={reveal} />);
  expect(severity).toHaveTextContent('Все уровни');
  expect(packageName).toHaveValue('');
  expect(findings.getByText('Страница 3 из 3')).toBeVisible();
  const matches = findings.getAllByRole('link', { name: 'CVE-2026-1234' });
  expect(matches).toHaveLength(2);
  expect(document.activeElement?.closest('li')).toBe(matches[0].closest('li'));
  expect(document.activeElement).toHaveTextContent(npmLock);

  search.focus();
  fireEvent.change(search, { target: { value: 'CVE-2026-1234' } });
  rerender(<GitHubSourceReportView report={{ ...jumpReport }} revealFinding={reveal} />);
  expect(search).toHaveValue('CVE-2026-1234');
  expect(search).toHaveFocus();

  rerender(<GitHubSourceReportView report={jumpReport} revealFinding={{ index: 0 }} />);
  expect(search).toHaveValue('');
  expect(document.activeElement).toHaveTextContent(npmLock);
  rerender(<GitHubSourceReportView report={jumpReport} revealFinding={{ index: 42 }} />);
  expect(document.activeElement).toHaveTextContent(pnpmLock);

  search.focus();
  rerender(<GitHubSourceReportView report={jumpReport} revealFinding={{ index: 43 }} />);
  expect(search).toHaveFocus();
});

function readBlob(blob: Blob): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(JSON.parse(String(reader.result)));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

it('rejects minute-only report timestamps before download and preserves API fractional precision', async () => {
  const scanId = '00000000-0000-4000-8000-000000000001';
  const minuteOnly = '2026-12-10T10:00Z';
  const fractionalReport = {
    ...report,
    checkedAt: '2026-12-10T10:00:00.123456789Z',
    vulnerabilities: { ...report.vulnerabilities, dbUpdatedAt: '2026-12-10T09:00:00.1Z' },
  };
  const session = { subject: 'github-report-fixture', generation: 1 };
  vi.spyOn(scanSessionApi, 'scanSession').mockReturnValue(session);
  const transport = createGitHubScanTransport(session);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const create = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:github-report');
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  async function downloadFromApi(apiReport: GitHubSourceReport) {
    fetch.mockResolvedValueOnce(
      Response.json({ scanId, commitUrl, state: 'partial', createdAt: minuteOnly, report: apiReport }),
    );
    const scan = await transport.get(scanId, new AbortController().signal);
    if (!scan.report) throw new Error('Expected a report from the API');
    downloadGitHubReport(scan.report, 'cyclonedx');
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:github-report'));
    return scan;
  }

  for (const checkedAt of [minuteOnly, '2026-12-10T10:00:00.1234567890Z', '2026-02-30T10:00:00Z']) {
    await expect(downloadFromApi({ ...fractionalReport, checkedAt }), checkedAt).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: ['report', 'checkedAt'] })],
    });
  }
  await expect(
    downloadFromApi({
      ...fractionalReport,
      vulnerabilities: { ...fractionalReport.vulnerabilities, dbUpdatedAt: minuteOnly },
    }),
  ).rejects.toMatchObject({
    issues: [expect.objectContaining({ path: ['report', 'vulnerabilities', 'dbUpdatedAt'] })],
  });
  expect(create).not.toHaveBeenCalled();

  const scan = await downloadFromApi(fractionalReport);
  expect(scan.createdAt).toBe(minuteOnly);
  expect(scan.report).toEqual(fractionalReport);
  expect(click).toHaveBeenCalledOnce();
  expect(await readBlob(create.mock.calls[0][0])).toMatchObject({
    metadata: { timestamp: fractionalReport.checkedAt },
  });
});

it('downloads only on explicit actions and ignores display filters for both formats', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const create = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:github-report');
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  render(<GitHubSourceReportView report={report} />);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по уязвимостям' }), {
    target: { value: 'other' },
  });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по пакетам' }), {
    target: { value: 'other' },
  });
  expect(create).not.toHaveBeenCalled();
  expect(screen.queryByText(hiddenPath)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Список пакетов (CycloneDX)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Находки (SARIF)' }));
  expect(click).toHaveBeenCalledTimes(2);
  expect(click.mock.instances[0]).toHaveProperty('download', `github-sbom-${sha}.cdx.json`);
  expect(click.mock.instances[1]).toHaveProperty('download', `github-findings-${sha}.sarif`);
  expect(await readBlob(create.mock.calls[0][0])).toEqual(buildGitHubCycloneDx(report));
  expect(await readBlob(create.mock.calls[1][0])).toEqual(buildGitHubSarif(report));
  await waitFor(() => expect(revoke).toHaveBeenCalledTimes(2));
});

it('shows a download failure in a toast and leaves the same action available', () => {
  const errors = vi.spyOn(toast, 'error');
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL(): never {
        throw new Error('Blob unavailable');
      }
    },
  );
  render(<GitHubSourceReportView report={report} />);
  const download = screen.getByRole('button', { name: 'Находки (SARIF)' });
  fireEvent.click(download);
  expect(errors.mock.calls.map(([text]) => text)).toEqual(['Не удалось скачать файл.']);
  expect(download).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
