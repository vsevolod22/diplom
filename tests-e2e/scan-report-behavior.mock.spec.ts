import { createHash } from 'node:crypto';
import { expect, test as base } from '@playwright/test';

const binding = {
  scanId: '00000000-0000-4000-8000-000000000045',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  reportVersion: 'b'.repeat(64),
};
const reportPath = `/scans/${binding.scanId}`;
const apiPath = `/api/v1/browser${reportPath}`;
const preferencesPath = '/api/v1/auth/report-preferences';
const translationContextPath = `${apiPath}/llm/translation/context`;
const translationReadinessPath = `${apiPath}/llm/translation/readiness`;
const owner = { id: 'report-behavior-fixture', email: 'report-behavior@example.invalid' };
const image = `registry-1.docker.io/library/alpine@${binding.digest}`;
const coverage = {
  coverage: 'image',
  outcome: 'checked',
  scannerVersion: 'synthetic',
  checkedAt: '2026-11-02T00:00:00.000Z',
  findingCount: 1,
};

const assessment = (source: string, provenance: string, description: string) => ({
  source,
  provenanceRef: `target-${provenance.repeat(64)}`,
  title: { value: 'Synthetic package advisory', state: 'available', redacted: false },
  description: { value: description, state: 'available', redacted: false },
  language: 'en',
  severity: 'HIGH',
  fixedVersion: '2.0',
  cvss: null,
});
const assessments = [
  assessment('nvd', 'c', 'Original description from the vulnerability database.'),
  assessment('alpine', 'd', 'Original description from the package distributor.'),
];
const finding = {
  findingId: `vuln-${'e'.repeat(64)}`,
  cveId: 'CVE-2026-1000',
  ecosystem: 'apk',
  packageName: 'synthetic-library',
  installedVersion: '1.0',
  fixedVersion: '2.0',
  severity: 'HIGH',
  advisory: {
    schemaVersion: 1,
    state: 'available',
    assessments,
    conflicts: ['description'],
    conflictState: 'present',
    limitations: [],
    references: [],
  },
};

// Both sources get a valid context if requested, so an extra panel cannot pass by failing validation.
const translationContexts = assessments.map((item, assessmentIndex) => ({
  ...binding,
  findingId: finding.findingId,
  assessmentIndex,
  sourceVersion: createHash('sha256')
    .update(JSON.stringify(['selected-advisory-ru-v1', finding.cveId, item]))
    .digest('hex'),
  source: { source: item.source, provenanceRef: item.provenanceRef, language: item.language },
  targetLanguage: 'ru',
  enabled: false,
  policyVersion: null,
  disclosure: null,
}));
const translationReadiness = {
  ...binding,
  operation: 'translation',
  status: 'setup-required',
  localReady: false,
  blockers: ['configuration-required', 'public-key-required', 'provider-profile-unavailable'],
  credential: 'unconfigured',
  quota: 'available',
  history: 'available',
  provider: {
    name: 'OpenRouter',
    status: 'unverified-profile',
    checkedOn: '2026-10-21',
    liveVerified: false,
    zdrListed: false,
  },
  generationVerified: false,
  requiresConsent: true,
  acceptsCredentials: false,
  setupAction: 'operator-public-file-configuration',
};

const test = base.extend<{ reportReads: URL[] }>({
  reportReads: async ({ baseURL, context }, run) => {
    const origin = new URL(baseURL ?? '');

    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin.origin)) {
      throw new Error('Run this fixture only against the local Playwright web server');
    }

    const reads: URL[] = [];
    const blocked: string[] = [];
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const block = () => {
        blocked.push(`${method} ${url.origin === origin.origin ? url.pathname : 'off-origin'}`);

        return route.abort();
      };

      if (url.origin !== origin.origin || method !== 'GET') {
        return block();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      reads.push(url);
      switch (url.pathname) {
        case '/api/v1/auth/me':
          return route.fulfill({ json: owner });
        case preferencesPath:
          return route.fulfill({
            json: {
              subject: owner.id,
              language: 'ru',
              autoSummary: false,
              revision: 'report-automation-v4-remediation',
            },
          });
        case apiPath:
          return route.fulfill({
            json: {
              ...binding,
              imageReference: image,
              state: 'completed',
              checks: ['vuln'],
              perCheck: { vuln: { check: 'vuln', ...coverage } },
              result: null,
            },
          });
        case `${apiPath}/vuln`:
          return route.fulfill({
            json: {
              ...coverage,
              image,
              platform: binding.platform,
              findings: [finding],
              nextCursor: null,
              page: {
                version: 1,
                limit: Number(url.searchParams.get('limit')),
                offset: 0,
                returnedCount: 1,
                totalCount: 1,
                matchedCount: 1,
                sort: url.searchParams.get('sort'),
                filters: { severity: null },
              },
            },
          });
        case `${apiPath}/llm/context`:
        case `${apiPath}/llm/chat/context`:
          return route.fulfill({ status: 503, json: { errorCode: 'LLM_DISABLED' } });
        case translationReadinessPath:
          return route.fulfill({ json: translationReadiness });
        case translationContextPath: {
          const selected = translationContexts.find(
            ({ assessmentIndex, findingId }) =>
              url.searchParams.get('findingId') === findingId &&
              url.searchParams.get('assessmentIndex') === String(assessmentIndex),
          );

          return selected ? route.fulfill({ json: selected }) : block();
        }
        default:
          return block();
      }
    });
    await run(reads);
    expect(blocked, 'unexpected requests intercepted before reaching a server').toEqual([]);
  },
});

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 700 } });

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test.describe(`report anchor with ${reducedMotion}`, () => {
    test('selects coverage and reveals its stable anchor without reloading the report', async ({
      page,
      reportReads,
    }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto(reportPath);
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(
        reducedMotion === 'reduce',
      );
      const tabs = page.getByRole('tablist', { name: 'Разделы отчёта' });
      const findingsTab = tabs.getByRole('tab', { name: 'Находки и исправления', exact: true });
      const coverageTab = tabs.getByRole('tab', { name: 'Что проверено', exact: true });
      const findings = page.getByRole('tabpanel', { name: 'Находки и исправления', exact: true });
      const packageName = findings.getByText(finding.packageName, { exact: true });
      const coverage = page.getByRole('tabpanel', { name: 'Что проверено', exact: true });
      const link = page.getByRole('link', { name: 'Что осталось непроверенным', exact: true });
      const target = page.locator('#scan-a1-coverage');
      await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
      await expect(packageName).toBeVisible();
      await expect(target).toBeHidden();
      await expect(link).toHaveAttribute('href', '#scan-a1-coverage');
      await expect(page.locator('html')).toHaveCSS(
        'scroll-behavior',
        reducedMotion === 'no-preference' ? 'smooth' : 'auto',
      );
      const resultReads = () =>
        reportReads.filter((url) => [apiPath, `${apiPath}/vuln`].includes(url.pathname));
      const beforeNavigation = resultReads().map(String);
      expect(beforeNavigation).toHaveLength(2);

      await coverageTab.click();
      await expect(page).toHaveURL(`${reportPath}#scan-tab-coverage`);
      await expect(coverage).toBeVisible();
      await expect(page.getByRole('tabpanel')).toHaveCount(1);
      await expect(page.getByRole('combobox', { name: 'Показать находки', exact: true })).toHaveCount(0);
      await target.click();
      await expect(target.locator('..')).not.toHaveAttribute('open');
      await findingsTab.click();
      await expect(packageName).toBeVisible();
      await expect(target).toBeHidden();

      // The completed report handles this legacy anchor in the router, not with a native hash scroll.
      await link.click();
      await expect(page).toHaveURL(`${reportPath}#scan-a1-coverage`);
      await expect(coverageTab).toHaveAttribute('aria-selected', 'true');
      await expect(target).toBeFocused();
      await expect(target).toBeInViewport();
      await expect(coverage.getByRole('list', { name: 'Исходы проверок', exact: true })).toBeVisible();
      await expect(findings).toHaveCount(0);
      await page.goBack();
      await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
      await expect(packageName).toBeVisible();
      await page.goForward();
      await expect(coverageTab).toHaveAttribute('aria-selected', 'true');
      await expect(target).toBeFocused();
      expect(resultReads().map(String)).toEqual(beforeNavigation);
    });
  });
}

test('shows one translation fallback for a finding with two eligible sources', async ({
  page,
  reportReads,
}) => {
  await page.goto(reportPath);
  const tabs = page.getByRole('tablist', { name: 'Разделы отчёта' });
  const findingsTab = tabs.getByRole('tab', { name: 'Находки и исправления', exact: true });
  const coverageTab = tabs.getByRole('tab', { name: 'Что проверено', exact: true });
  const findings = page.getByRole('tabpanel', { name: 'Находки и исправления', exact: true });
  const row = findings.getByRole('listitem').filter({ hasText: finding.packageName });
  const details = row.getByRole('button', { name: 'Подробности находки' });
  const dialog = page.getByRole('dialog', { name: /Подробности находки/ });
  const translation = dialog.getByRole('region', { name: /^Перевод / });
  const fallback = page.getByRole('status').filter({ hasText: /^Перевод недоступен$/ });
  await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
  await expect(row).toBeVisible();
  await expect(fallback).toHaveCount(0);
  await details.click();

  for (const item of assessments) {
    const source = dialog.getByLabel(`Источник ${item.source}`, { exact: true });
    await expect(source).toContainText(item.description.value);
    await expect(source.getByText('Язык источника: en', { exact: true })).toBeVisible();
  }
  await expect(translation).toHaveCount(1);
  await expect(fallback).toHaveCount(1);
  await expect(fallback).toBeVisible();
  await expect(translation.getByRole('status')).toHaveText('Перевод недоступен');
  await expect(translation.getByRole('button', { name: 'Перевести', exact: true })).toHaveCount(0);
  expect(reportReads.some((url) => url.pathname === preferencesPath)).toBe(true);
  expect(reportReads.some((url) => url.pathname === translationReadinessPath)).toBe(true);
  const translationReads = () =>
    reportReads.filter((url) => [translationReadinessPath, translationContextPath].includes(url.pathname));
  const beforeTabSwitch = translationReads();
  await page.keyboard.press('Escape');
  await expect(details).toBeFocused();
  await coverageTab.click();
  await expect(coverageTab).toHaveAttribute('aria-selected', 'true');
  await expect(fallback).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await findingsTab.click();
  await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
  expect(translationReads()).toEqual(beforeTabSwitch);
  await details.click();
  await expect(translation).toHaveCount(1);
  await expect(fallback).toHaveCount(1);
  await expect(fallback).toBeVisible();
  expect(translationReads().length).toBeLessThanOrEqual(beforeTabSwitch.length * 2);
  const requestedAssessments = translationReads()
    .filter((url) => url.pathname === translationContextPath)
    .map((url) => url.searchParams.get('assessmentIndex'));
  expect([...new Set(requestedAssessments)]).toEqual(['0']);
});
