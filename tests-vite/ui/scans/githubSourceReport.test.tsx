import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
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

function openTab(name: 'Сводка' | 'Зависимости' | 'Уязвимости' | 'Секреты' | 'Конфигурация') {
  fireEvent.mouseDown(screen.getByRole('tab', { name }));
}

it('shows a compact summary by default, only exposes problem or gap stages, and supports keyboard tabs', async () => {
  const user = userEvent.setup();
  const clean: GitHubSourceReport = {
    ...report,
    trackedFiles: 1,
    inspectedFiles: 1,
    omittedFiles: 0,
    dependencies: { outcome: 'checked', lockfiles: [], packages: [] },
    vulnerabilities: { outcome: 'checked', dbUpdatedAt: now, findings: [] },
    secrets: { outcome: 'checked', inspectedFiles: 1, findings: [] },
    configuration: { outcome: 'checked', inspectedFiles: 1, findings: [] },
  };
  const { unmount } = render(<GitHubSourceReportView report={report} />);
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
    'Сводка',
    'Зависимости',
    'Уязвимости',
    'Секреты',
    'Конфигурация',
  ]);
  const summaryTab = screen.getByRole('tab', { name: 'Сводка' });
  expect(summaryTab).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('region', { name: 'Охват проверки' })).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Возможные секреты' })).not.toBeInTheDocument();
  await user.click(summaryTab);
  await user.keyboard('{ArrowRight}');
  const dependenciesTab = screen.getByRole('tab', { name: 'Зависимости' });
  expect(dependenciesTab).toHaveFocus();
  expect(dependenciesTab).toHaveAttribute('aria-selected', 'false');
  expect(summaryTab).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{Enter}');
  expect(dependenciesTab).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('region', { name: 'Зависимости' })).toBeVisible();
  unmount();

  render(<GitHubSourceReportView report={clean} />);
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Сводка']);
  expect(screen.queryByRole('region', { name: 'Возможные секреты' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Сверить архив' })).not.toBeInTheDocument();
});

it('activates a stage from the URL fragment and keeps filters when switching tabs', async () => {
  const linked = render(
    <MemoryRouter initialEntries={['/scans/github/report#github-report-secrets']}>
      <GitHubSourceReportView report={report} />
    </MemoryRouter>,
  );
  expect(screen.getByRole('tab', { name: 'Секреты' })).toHaveAttribute('aria-selected', 'true');
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Возможные секреты' })).toHaveFocus());
  linked.unmount();

  render(<GitHubSourceReportView report={report} />);
  openTab('Уязвимости');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по уязвимостям' }), {
    target: { value: 'ghsa-abcd' },
  });
  openTab('Зависимости');
  openTab('Уязвимости');
  expect(screen.getByRole('searchbox', { name: 'Поиск по уязвимостям' })).toHaveValue('ghsa-abcd');
  expect(screen.getByRole('link', { name: 'GHSA-abcd-efgh-ijkl' })).toBeVisible();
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
  const jump = () =>
    rerender(<GitHubSourceReportView report={many} revealFinding={{ check: 'secrets', index: 21 }} />);
  jump();
  expect(screen.getByRole('tab', { name: 'Секреты' })).toHaveAttribute('aria-selected', 'true');
  const secrets = screen.getByRole('list', { name: 'Возможные секреты' });
  expect(secrets.children).toHaveLength(2);
  expect(secrets.children[1]).toContainElement(document.activeElement as HTMLElement);
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
  expect(secrets.children).toHaveLength(20);
  jump();
  expect(secrets.children[1]).toContainElement(document.activeElement as HTMLElement);
  rerender(<GitHubSourceReportView report={many} revealFinding={{ check: 'configuration', index: 0 }} />);
  expect(screen.getByRole('tab', { name: 'Конфигурация' })).toHaveAttribute('aria-selected', 'true');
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
  expect(outcome('Зависимости JavaScript')).toHaveTextContent('Проверка не выполнена');
  expect(outcome('Зависимости JavaScript')).toHaveTextContent('Lock-файлов: 1');
  expect(outcome('Зависимости JavaScript')).not.toHaveTextContent('Найдено: 0');
  expect(outcome('Уязвимости')).toHaveTextContent('Не поддерживается');
  expect(outcome('Возможные секреты')).toHaveTextContent('Найдено: 0');
  expect(outcome('Конфигурация (Dockerfile и Compose)')).toHaveTextContent(
    'Частично · проверенных файлов нет',
  );
  expect(within(coverage).getAllByText('Частично · проверенных файлов нет')).toHaveLength(1);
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

it('explains archive omissions separately from the checks on the retained files', () => {
  render(
    <GitHubSourceReportView
      report={{
        ...report,
        trackedFiles: 41,
        inspectedFiles: 25,
        omittedFiles: 16,
        secrets: { outcome: 'partial', inspectedFiles: 19, findings: [] },
        configuration: { outcome: 'unsupported', inspectedFiles: 0, findings: [] },
      }}
    />,
  );
  const coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  expect(coverage.getByText('Почему отчёт частичный')).toBeVisible();
  expect(coverage.getByText(/Файлов архива вне анализа: 16 из 41/)).toHaveTextContent(
    'Причины и имена не сохранены в этом отчёте',
  );
  expect(coverage.getByText(/Неполный результат:/)).toHaveTextContent(
    'Неполный результат: Зависимости, Уязвимости, Секреты, Конфигурация.',
  );
  expect(coverage.getByText('Доступно для анализа').nextElementSibling).toHaveTextContent('25');
  const secrets = coverage.getByText('Возможные секреты').nextElementSibling;
  expect(secrets).toHaveTextContent('Частично · итог проверенной части не сохранён');
  expect(secrets).toHaveTextContent('Проверено: 19 из 25 доступных · не проверено: 6');
  expect(secrets).toHaveTextContent('Причина и область этапа не сохранены в этом отчёте.');
  expect(secrets).not.toHaveTextContent('Найдено: 0');
  const configuration = coverage.getByText('Конфигурация (Dockerfile и Compose)').nextElementSibling;
  expect(configuration).toHaveTextContent(
    'Причина не сохранена: возможны отсутствие файлов, пропуск или неподдерживаемый формат.',
  );
  expect(configuration).not.toHaveTextContent('Найдено: 0');
  expect(coverage.getByRole('button', { name: 'Сверить архив' })).toBeVisible();
  expect(coverage.queryByText('Как локально определить пропущенные файлы')).not.toBeInTheDocument();
  expect(coverage.queryByText(/Следующий шаг/)).not.toBeInTheDocument();
});

it('explains new coverage diagnostics, saved zero and compact stage navigation', () => {
  const archiveReport: GitHubSourceReport = {
    ...report,
    trackedFiles: 41,
    inspectedFiles: 25,
    omittedFiles: 16,
    omissions: {
      nonRegular: 0,
      excludedDirectory: 0,
      unsupportedText: 12,
      perFileLimit: 4,
      totalTextLimit: 0,
    },
    secrets: {
      outcome: 'partial',
      inspectedFiles: 19,
      findings: [],
      findingsComplete: true,
      coverage: {
        inScope: 19,
        outOfScope: 6,
        invalidName: 0,
        tooLarge: 0,
        fileLimit: 0,
        totalBytesLimit: 0,
        unsupportedFormat: 0,
        archiveOmitted: 2,
      },
    },
    configuration: {
      outcome: 'unsupported',
      inspectedFiles: 0,
      findings: [],
      findingsComplete: true,
      coverage: {
        inScope: 0,
        outOfScope: 25,
        invalidName: 0,
        tooLarge: 0,
        fileLimit: 0,
        totalBytesLimit: 0,
        unsupportedFormat: 0,
        archiveOmitted: 0,
      },
    },
  };
  render(<GitHubSourceReportView report={archiveReport} />);
  const coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  const archiveReasons = within(coverage.getByRole('list', { name: 'Причины пропуска файлов' }));
  expect(archiveReasons.getByText('Двоичные или неподдерживаемый текст: 12')).toBeVisible();
  expect(archiveReasons.getByText('Превышен размер файла: 4')).toBeVisible();
  expect(coverage.getByRole('button', { name: 'Сверить архив' })).toBeVisible();

  const secrets = coverage.getByText('Возможные секреты').nextElementSibling;
  expect(secrets).toHaveTextContent('Частично · в проверенных файлах совпадений нет');
  expect(secrets).toHaveTextContent('Проверено: 19 из 25 доступных · в область: 19, вне области: 6');
  expect(secrets).toHaveTextContent('Вне области проверки (тип или имя файла): 6');
  expect(secrets).toHaveTextContent('Пропущено при отборе архива: 2');
  expect(secrets).not.toHaveTextContent('Найдено: 0');

  const configuration = coverage.getByText('Конфигурация (Dockerfile и Compose)').nextElementSibling;
  expect(configuration).toHaveTextContent('В доступных файлах снимка нет Dockerfile или Compose.');
  expect(configuration).not.toHaveTextContent('Найдено: 0');

  fireEvent.click(coverage.getByRole('link', { name: 'Открыть раздел «Возможные секреты»' }));
  expect(screen.getByRole('tab', { name: 'Секреты' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { name: 'Возможные секреты' })).toHaveFocus();
  const secretRegion = within(screen.getByRole('region', { name: 'Возможные секреты' }));
  expect(secretRegion.getByRole('status')).toHaveTextContent(
    'Частично · в проверенных файлах совпадений нет',
  );
  const secretReasons = secretRegion.getByRole('list', {
    name: 'Причины пропуска на этапе «Возможные секреты»',
  });
  expect(within(secretReasons).getByText('Вне области проверки (тип или имя файла): 6')).toBeVisible();
  expect(within(secretReasons).getByText('Пропущено при отборе архива: 2')).toBeVisible();
  expect(
    secretRegion.getByText('Проверено: 19 из 25 доступных · в область: 19, вне области: 6'),
  ).toBeVisible();
});

it('distinguishes legacy, confirmed zero, truncated and partial saved findings', () => {
  const legacy: GitHubSourceReport = {
    ...report,
    trackedFiles: 25,
    inspectedFiles: 25,
    omittedFiles: 0,
    secrets: { outcome: 'partial', inspectedFiles: 19, findings: [] },
  };
  const { rerender } = render(<GitHubSourceReportView report={legacy} />);
  let coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  const secretsText = () => coverage.getByText('Возможные секреты').nextElementSibling;
  expect(secretsText()).toHaveTextContent('Частично · итог проверенной части не сохранён');
  expect(secretsText()).not.toHaveTextContent('Найдено: 0');
  expect(secretsText()).not.toHaveTextContent('совпадений нет');
  expect(secretsText()).toHaveTextContent('Причина и область этапа не сохранены в этом отчёте.');

  const noFindings = { ruleId: 'github-token-format', path: secretRef, line: 4 };
  const newPartial = (
    findingsComplete: boolean,
    findings = [] as GitHubSourceReport['secrets']['findings'],
  ) => ({
    ...legacy,
    secrets: {
      outcome: 'partial' as const,
      inspectedFiles: 19,
      findings,
      findingsComplete,
      coverage: {
        inScope: 19,
        outOfScope: 6,
        invalidName: 0,
        tooLarge: 0,
        fileLimit: 0,
        totalBytesLimit: 0,
        unsupportedFormat: 0,
        archiveOmitted: 0,
      },
    },
  });
  rerender(<GitHubSourceReportView report={newPartial(true)} />);
  coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  expect(secretsText()).toHaveTextContent('Частично · в проверенных файлах совпадений нет');
  expect(secretsText()).not.toHaveTextContent('Найдено: 0');

  rerender(<GitHubSourceReportView report={newPartial(false)} />);
  coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  expect(secretsText()).toHaveTextContent('Частично · результат проверенной части не сохранён');
  expect(secretsText()).not.toHaveTextContent('Найдено: 0');
  expect(secretsText()).not.toHaveTextContent('совпадений нет');

  rerender(<GitHubSourceReportView report={newPartial(false, [noFindings])} />);
  coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  expect(secretsText()).toHaveTextContent('Частично · сохранено находок: 1 (список обрезан)');

  rerender(<GitHubSourceReportView report={newPartial(true, [noFindings])} />);
  coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  expect(secretsText()).toHaveTextContent('Частично · в проверенных файлах найдено: 1');
  openTab('Секреты');
  expect(
    within(screen.getByRole('region', { name: 'Возможные секреты' })).getByRole('list', {
      name: 'Возможные секреты',
    }),
  ).toHaveTextContent('github-token-format');
});

it('distinguishes unsupported configuration format, archive omission and missing legacy reason', () => {
  const base: GitHubSourceReport = {
    ...report,
    trackedFiles: 41,
    inspectedFiles: 25,
    omittedFiles: 16,
    secrets: { outcome: 'checked', inspectedFiles: 25, findings: [] },
    configuration: { outcome: 'unsupported', inspectedFiles: 0, findings: [] },
  };
  const { rerender } = render(<GitHubSourceReportView report={base} />);
  let coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  const configuration = () => coverage.getByText('Конфигурация (Dockerfile и Compose)').nextElementSibling;
  expect(configuration()).toHaveTextContent(
    'Причина не сохранена: возможны отсутствие файлов, пропуск или неподдерживаемый формат.',
  );

  const coverageObject = {
    inScope: 1,
    outOfScope: 24,
    invalidName: 0,
    tooLarge: 0,
    fileLimit: 0,
    totalBytesLimit: 0,
    unsupportedFormat: 1,
    archiveOmitted: 0,
  };
  rerender(
    <GitHubSourceReportView
      report={{
        ...base,
        configuration: {
          outcome: 'unsupported',
          inspectedFiles: 0,
          findings: [],
          findingsComplete: true,
          coverage: coverageObject,
        },
      }}
    />,
  );
  coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  expect(configuration()).toHaveTextContent('Неподдерживаемый формат или кодировка: 1');
  expect(configuration()).not.toHaveTextContent('нет Dockerfile');

  rerender(
    <GitHubSourceReportView
      report={{
        ...base,
        configuration: {
          outcome: 'partial',
          inspectedFiles: 0,
          findings: [],
          findingsComplete: true,
          coverage: {
            ...coverageObject,
            inScope: 0,
            outOfScope: 25,
            unsupportedFormat: 0,
            archiveOmitted: 1,
          },
        },
      }}
    />,
  );
  coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  expect(configuration()).toHaveTextContent('Пропущено при отборе архива: 1');
  expect(configuration()).not.toHaveTextContent('нет Dockerfile');
  openTab('Конфигурация');
  const configurationTab = within(screen.getByRole('region', { name: 'Конфигурация' }));
  expect(configurationTab.getByRole('status')).toHaveTextContent('Частично · проверенных файлов нет');
  expect(configurationTab.getByText('Пропущено при отборе архива: 1')).toBeVisible();
});

it('scrolls to the new range and focuses the vulnerability list after paging', () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  const scroll = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  try {
    const findings = Array.from({ length: 45 }, (_, index) => ({
      ...report.vulnerabilities.findings[0],
      id: `CVE-2026-${2000 + index}`,
    }));
    render(
      <GitHubSourceReportView
        report={{ ...report, vulnerabilities: { ...report.vulnerabilities, findings } }}
      />,
    );
    openTab('Уязвимости');
    const region = within(screen.getByRole('region', { name: 'Уязвимости зависимостей' }));
    expect(screen.getByRole('list', { name: 'Уязвимости' }).children).toHaveLength(20);
    scroll.mockClear();
    fireEvent.click(region.getByRole('button', { name: 'Далее' }));
    const range = region.getByText('Частично · в отчёте: 21–40 из 45');
    expect(range).toBeVisible();
    expect(region.getByRole('list', { name: 'Уязвимости' })).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(scroll.mock.contexts.at(-1)).toBe(range);
  } finally {
    if (original) {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', original);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  }
});

it('explains either a check gap or an archive gap on its own and leaves complete reports unmarked', () => {
  const complete: GitHubSourceReport = {
    ...report,
    trackedFiles: report.inspectedFiles,
    omittedFiles: 0,
    dependencies: { ...report.dependencies, outcome: 'checked' },
    vulnerabilities: { ...report.vulnerabilities, outcome: 'checked' },
    secrets: { ...report.secrets, outcome: 'checked' },
  };
  const { rerender } = render(<GitHubSourceReportView report={{ ...complete, secrets: report.secrets }} />);
  const coverage = within(screen.getByRole('region', { name: 'Охват проверки' }));
  expect(coverage.getByText('Почему отчёт частичный')).toBeVisible();
  expect(coverage.getByText(/Неполный результат: Секреты/)).toBeVisible();
  expect(coverage.queryByText(/Файлов архива вне анализа/)).not.toBeInTheDocument();

  rerender(
    <GitHubSourceReportView
      report={{ ...complete, trackedFiles: report.trackedFiles, omittedFiles: report.omittedFiles }}
    />,
  );
  expect(coverage.getByText('Почему отчёт частичный')).toBeVisible();
  expect(coverage.getByText(/Файлов архива вне анализа: 2 из 50/)).toBeVisible();
  expect(coverage.queryByText(/Неполный результат/)).not.toBeInTheDocument();
  expect(coverage.getByText('Возможные секреты').nextElementSibling).toHaveTextContent('Найдено: 2');

  rerender(<GitHubSourceReportView report={complete} />);
  expect(coverage.queryByText('Почему отчёт частичный')).not.toBeInTheDocument();
});

it('collapses only consecutive leading package prefixes in the displayed advisory summary', () => {
  const summary = 'cross-spawn: cross-spawn: Command injection on Windows when spawning batch files';
  const singlePrefix = 'cross-spawn: This advisory also mentions cross-spawn: see details';
  const otherPrefix = 'node-tar: node-tar: Scanner summary for cross-spawn';
  const findings = [summary, singlePrefix, otherPrefix].map((text, index) => ({
    ...report.vulnerabilities.findings[0],
    id: `CVE-2026-${2000 + index}`,
    packageName: 'cross-spawn',
    summary: text,
  }));
  render(
    <GitHubSourceReportView
      report={{ ...report, vulnerabilities: { ...report.vulnerabilities, findings } }}
    />,
  );
  openTab('Уязвимости');
  const advisories = within(screen.getByRole('list', { name: 'Уязвимости' }));
  expect(
    advisories.getByText('cross-spawn: Command injection on Windows when spawning batch files'),
  ).toBeVisible();
  expect(advisories.queryByText(summary)).not.toBeInTheDocument();
  expect(advisories.getByText(singlePrefix)).toBeVisible();
  expect(advisories.getByText('node-tar: Scanner summary for cross-spawn')).toBeVisible();
  expect(advisories.queryByText(otherPrefix)).not.toBeInTheDocument();
  expect(findings[0].summary).toBe(summary);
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
  openTab('Уязвимости');
  const advisories = within(screen.getByRole('region', { name: 'Уязвимости зависимостей' }));
  expect(advisories.getAllByRole('listitem')).toHaveLength(20);
  expect(advisories.getAllByRole('link')[0]).toHaveTextContent('CVE-2026-2043');
  openTab('Сводка');
  const summary = within(screen.getByRole('region', { name: 'Уязвимости по серьёзности' }));
  expect(summary.getByText('Средние')).toHaveTextContent('— Средние');
  expect(summary.queryByRole('button', { name: /Средние/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '43 Высокие' }));
  expect(screen.getByRole('tab', { name: 'Уязвимости' })).toHaveAttribute('aria-selected', 'true');
  expect(advisories.getByRole('heading')).toHaveFocus();
  const severity = advisories.getByRole('combobox', { name: 'Серьёзность' });
  expect(severity).toHaveTextContent('Высокие');
  fireEvent.click(advisories.getByRole('button', { name: 'Далее' }));
  expect(advisories.getByText('Частично · в отчёте: 21–40 из 43')).toBeVisible();
  const packageFilter = advisories.getByRole('searchbox', { name: 'Название пакета' });
  fireEvent.change(packageFilter, { target: { value: 'PKG-100' } });
  expect(advisories.getByRole('status')).toHaveTextContent('Частично · в отчёте: 1');
  expect(advisories.getByRole('status')).toBeVisible();
  expect(advisories.getByRole('link', { name: 'CVE-2026-2000' })).toHaveAttribute(
    'href',
    'https://nvd.nist.gov/vuln/detail/CVE-2026-2000',
  );
  expect(advisories.getByText('Версия с исправлением по данным сканера:')).toHaveTextContent(
    'Версия с исправлением по данным сканера: 1.2.4',
  );
  await chooseScanSelect(severity, 'Низкие');
  expect(severity).toHaveFocus();
  expect(advisories.getByText('Частично · По фильтрам ничего не найдено')).toBeVisible();
  fireEvent.click(advisories.getByRole('button', { name: 'Сбросить фильтры' }));
  expect(packageFilter).toHaveValue('');
  expect(severity).toHaveTextContent('Все уровни');
  expect(advisories.getByRole('searchbox', { name: 'Поиск по уязвимостям' })).toHaveFocus();
  expect(advisories.getAllByRole('listitem')).toHaveLength(20);
  openTab('Сводка');
  expect(
    within(screen.getByRole('region', { name: 'Охват проверки' })).getByText('Уязвимости').nextElementSibling,
  ).toHaveTextContent('Частично · в отчёте: 45');
  fireEvent.click(screen.getByRole('button', { name: 'Все уязвимости' }));
  expect(screen.getByRole('tab', { name: 'Уязвимости' })).toHaveAttribute('aria-selected', 'true');
  const search = advisories.getByRole('searchbox', { name: 'Поиск по уязвимостям' });
  fireEvent.change(search, { target: { value: 'ghsa-abcd' } });
  expect(advisories.getByRole('link', { name: 'GHSA-abcd-efgh-ijkl' })).toHaveAttribute(
    'href',
    'https://github.com/advisories/GHSA-abcd-efgh-ijkl',
  );
  expect(advisories.getByText('Версия с исправлением не указана')).toBeVisible();

  openTab('Зависимости');
  const inventory = within(screen.getByRole('region', { name: 'Зависимости' }));
  expect(within(inventory.getByRole('list', { name: 'Пакеты' })).getAllByRole('listitem')).toHaveLength(20);
  fireEvent.click(inventory.getByRole('button', { name: 'Далее' }));
  expect(inventory.getByText('Частично · в отчёте: 21–40 из 45')).toBeVisible();
  fireEvent.change(inventory.getByRole('searchbox', { name: 'Поиск по пакетам' }), {
    target: { value: '144' },
  });
  expect(inventory.getByText('inventory-144@1.2.3+build')).toBeVisible();
  expect(inventory.getByRole('status')).toHaveTextContent('Частично · в отчёте: 1');
  expect(inventory.getByRole('list', { name: 'Пакеты' })).toHaveAccessibleDescription(
    'Частично · в отчёте: 1',
  );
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
  openTab('Уязвимости');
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

it('displays verified omission counts and rejects inconsistent totals or unapproved fields', async () => {
  const scanId = '00000000-0000-4000-8000-000000000001';
  const session = { subject: 'github-report-fixture', generation: 1 };
  vi.spyOn(scanSessionApi, 'scanSession').mockReturnValue(session);
  const transport = createGitHubScanTransport(session);
  const omissions = {
    nonRegular: 0,
    excludedDirectory: 1,
    unsupportedText: 0,
    perFileLimit: 1,
    totalTextLimit: 0,
  };
  const read = (counts: unknown) => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        scanId,
        commitUrl,
        state: 'partial',
        createdAt: now,
        report: { ...report, omissions: counts },
      }),
    );

    return transport.get(scanId, new AbortController().signal);
  };
  const scan = await read(omissions);
  render(<GitHubSourceReportView report={scan.report!} />);
  const reasons = within(screen.getByRole('list', { name: 'Причины пропуска файлов' }));
  expect(reasons.getAllByRole('listitem')).toHaveLength(2);
  expect(reasons.getByText('Файлы в исключённых каталогах: 1')).toBeVisible();
  expect(reasons.getByText('Превышен размер файла: 1')).toBeVisible();
  await expect(read({ ...omissions, nonRegular: 1 })).rejects.toThrow();
  await expect(read({ ...omissions, path: 'hidden' })).rejects.toThrow();

  const coverage = {
    inScope: 32,
    outOfScope: 16,
    invalidName: 0,
    tooLarge: 0,
    fileLimit: 0,
    totalBytesLimit: 0,
    unsupportedFormat: 0,
    archiveOmitted: 2,
  };
  const readCoverage = (nextCoverage: unknown) => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        scanId,
        commitUrl,
        state: 'partial',
        createdAt: now,
        report: {
          ...report,
          omissions,
          secrets: {
            outcome: 'partial',
            inspectedFiles: 32,
            findings: [],
            findingsComplete: true,
            coverage: nextCoverage,
          },
        },
      }),
    );

    return transport.get(scanId, new AbortController().signal);
  };
  await expect(readCoverage(coverage)).resolves.toMatchObject({
    report: { secrets: { findingsComplete: true } },
  });
  // archiveOmitted cannot exceed the report's total omitted archive files (2).
  await expect(readCoverage({ ...coverage, archiveOmitted: 3 })).rejects.toThrow();
  await expect(readCoverage({ ...coverage, inScope: 31 })).rejects.toThrow();
  await expect(readCoverage({ ...coverage, archiveOmitted: -1 })).rejects.toThrow();
  await expect(readCoverage({ ...coverage, path: 'hidden' })).rejects.toThrow();
});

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

    if (!scan.report) {
      throw new Error('Expected a report from the API');
    }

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
  openTab('Уязвимости');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по уязвимостям' }), {
    target: { value: 'other' },
  });
  openTab('Зависимости');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по пакетам' }), {
    target: { value: 'other' },
  });
  openTab('Сводка');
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
