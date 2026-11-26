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
    if (origin.origin !== 'http://127.0.0.1:4178') {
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
      if (url.origin !== origin.origin || method !== 'GET') return block();
      if (!url.pathname.startsWith('/api/')) return route.continue();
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
    test('reaches coverage with the requested motion behavior', async ({ page, reportReads }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto(reportPath);
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(
        reducedMotion === 'reduce',
      );
      await expect(page.getByText(finding.packageName, { exact: true })).toBeVisible();
      expect(reportReads.some((url) => url.pathname === apiPath)).toBe(true);

      const navigation = page.getByRole('navigation', { name: 'Разделы отчёта' });
      const link = navigation.getByRole('link', { name: 'Что проверено', exact: true });
      const target = page.locator('#scan-a1-coverage');
      await expect(link).toHaveAttribute('href', '#scan-a1-coverage');
      const smooth = reducedMotion === 'no-preference';
      await expect(page.locator('html')).toHaveCSS('scroll-behavior', smooth ? 'smooth' : 'auto');
      await link.scrollIntoViewIfNeeded();
      await expect(target).not.toBeInViewport();

      // Sample the native anchor scroll from activation to scrollend, not Playwright's click auto-scroll.
      const trace = await link.evaluateHandle((element) => {
        const state = { start: 0, end: 0, positions: [] as number[], done: false };
        element.addEventListener(
          'click',
          () => {
            state.start = window.scrollY;
            const sample = () => state.positions.push(window.scrollY);
            document.addEventListener('scroll', sample);
            document.addEventListener(
              'scrollend',
              () => {
                document.removeEventListener('scroll', sample);
                state.end = window.scrollY;
                state.done = true;
              },
              { once: true },
            );
          },
          { once: true },
        );
        return state;
      });
      await link.click();
      await expect(page).toHaveURL(`${reportPath}#scan-a1-coverage`);
      await expect.poll(() => trace.evaluate((state) => state.done)).toBe(true);
      await expect(target).toBeInViewport();
      const { start, end, positions } = await trace.jsonValue();
      await trace.dispose();
      expect(end).toBeGreaterThan(start);
      expect(
        positions.some((y) => y > start && y < end),
        'intermediate scroll position',
      ).toBe(smooth);
    });
  });
}

test('shows one translation fallback for a finding with two eligible sources', async ({
  page,
  reportReads,
}) => {
  await page.goto(reportPath);
  const row = page.getByRole('listitem').filter({ hasText: finding.packageName });
  const translation = row.getByRole('region', { name: /^Перевод / });
  const fallback = page.getByRole('status').filter({ hasText: /^Перевод недоступен\. Показан оригинал\.$/ });
  await expect(row).toBeVisible();
  await expect(fallback).toHaveCount(0);
  await row.getByText('Подробности · описание уязвимости и источники', { exact: true }).click();

  for (const item of assessments) {
    const source = row.getByLabel(`Источник ${item.source}`, { exact: true });
    await expect(source).toContainText(item.description.value);
    await expect(source.getByText('Язык источника: en · оригинальный текст источника')).toBeVisible();
  }
  await expect(translation).toHaveCount(1);
  await expect(fallback).toHaveCount(1);
  await expect(fallback).toBeVisible();
  expect(reportReads.some((url) => url.pathname === preferencesPath)).toBe(true);
  expect(reportReads.some((url) => url.pathname === translationReadinessPath)).toBe(true);
  const requestedAssessments = reportReads
    .filter((url) => url.pathname === translationContextPath)
    .map((url) => url.searchParams.get('assessmentIndex'));
  expect([...new Set(requestedAssessments)]).toEqual(['0']);
});
