import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { loadContracts, CHECKS } from './public-product-live.mjs';
import { compareActiveObservation } from './non-ai-friendly-active-comparison.mjs';

const labels = ['Поиск секретов', 'Состав пакетов (SBOM)', 'Уязвимости', 'Конфигурация образа'];
const { decoder } = await loadContracts();
test('stable independent GETs do not prove that the UI poll already saw their new checkpoint', () => {
  const before = decoder.parseCurrentStatus({
    scanId: 'synthetic-only',
    state: 'running',
    checks: [...CHECKS],
    result: null,
    perCheck: Object.fromEntries(CHECKS.map((check) => [check, null])),
    progress: {
      basis: 'durable-outcomes-v1',
      requestedChecks: [...CHECKS],
      outcomes: { secret: 'checked', sbom: null, vuln: null, config: null },
      resolvedChecks: 1,
      checkedChecks: 1,
    },
  });
  const after = structuredClone(before);
  const dom = {
    state: 'running',
    value: null,
    hasBar: true,
    fabricatedPercent: false,
    checks: labels.map((label) => ({ label, outcome: 'unknown' })),
  };
  // This was the old native-runner gate: both GETs are stable, so it immediately asserts equal DOM outcomes.
  assert.deepEqual(before.progress, after.progress);
  assert.throws(() =>
    assert.deepEqual(
      dom.checks.map((item) => item.outcome),
      CHECKS.map((check) => before.progress.outcomes[check] ?? 'unknown'),
    ),
  );
  assert.deepEqual(compareActiveObservation(before, dom, after, CHECKS, labels), {
    kind: 'retry',
    reason: 'awaiting-ui-poll',
  });
  assert.deepEqual(compareActiveObservation(before, dom, after, CHECKS, labels, 6001), {
    kind: 'invalid',
    reason: 'outcomes-did-not-catch-up',
  });
  assert.equal(
    compareActiveObservation(before, { ...dom, value: '4' }, after, CHECKS, labels).kind,
    'invalid',
  );
  const caughtUp = {
    ...dom,
    checks: dom.checks.map((item, index) => ({ ...item, outcome: index === 0 ? 'checked' : 'unknown' })),
  };
  assert.deepEqual(compareActiveObservation(before, caughtUp, after, CHECKS, labels), {
    kind: 'observed',
    reason: 'same-current-evidence',
  });
});

const finding = {
  findingId: 'synthetic-finding',
  cveId: 'CVE-2026-1000',
  ecosystem: 'apk',
  packageName: 'synthetic-library',
  installedVersion: '1.0',
  fixedVersion: '2.0',
  severity: 'HIGH',
};
test('the native decoder accepts the successful mocked report-v1 DTO shape; no evidence of a general DTO mismatch', () => {
  const value = {
    coverage: 'image',
    image: `registry-1.docker.io/library/alpine@sha256:${'a'.repeat(64)}`,
    platform: 'linux/amd64',
    outcome: 'checked',
    scannerVersion: 'synthetic',
    checkedAt: '2026-11-02T00:00:00.000Z',
    findingCount: 1,
    findings: [finding],
    nextCursor: null,
    page: {
      version: 1,
      limit: 25,
      offset: 0,
      returnedCount: 1,
      totalCount: 1,
      matchedCount: 1,
      sort: 'severity:desc',
      filters: { severity: null },
    },
  };
  const parsed = decoder.parseCurrentVuln(value, {
    view: 'report-v1',
    limit: 25,
    sort: 'severity:desc',
    severity: null,
  });
  assert.deepEqual(parsed.findings[0], finding);
});

test(
  'row-scoped has locator is incorrectly re-rooted inside each fact div; page-relative text matches the actual markup',
  { timeout: 20000 },
  async () => {
    const env = Object.fromEntries(
      ['PATH', 'HOME', 'TMPDIR', 'LANG']
        .filter((key) => process.env[key] !== undefined)
        .map((key) => [key, process.env[key]]),
    );
    const browser = await chromium.launch({
      headless: true,
      timeout: 10000,
      env,
      args: [
        '--disable-background-networking',
        '--disable-component-update',
        '--no-first-run',
        '--proxy-server=http://offline-denied.invalid:1',
        '--proxy-bypass-list=<-loopback>',
        '--host-resolver-rules=MAP * ~NOTFOUND',
      ],
    });
    try {
      const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
      let requests = 0;
      context.on('request', () => requests++);
      await context.route('**/*', (route) => route.abort());
      await context.setOffline(true);
      const page = await context.newPage();
      // Minimal synthetic copy of the actual VulnAdvisoryCard facts structure. No app/native URL is loaded.
      await page.setContent(
        '<ul><li class="scan-vuln-row"><dl class="scan-vuln-row__facts"><div><dt>Установлено</dt><dd>1.0</dd></div><div><dt>Исправленная версия по отчёту</dt><dd>2.0</dd></div></dl></li></ul>',
      );
      const row = page.locator('.scan-vuln-row').first();
      for (const [label, value] of [
        ['Установлено', '1.0'],
        ['Исправленная версия по отчёту', '2.0'],
      ]) {
        const original = row
          .locator('dl > div')
          .filter({ has: row.getByText(label, { exact: true }) })
          .locator('dd');
        const corrected = row
          .locator('.scan-vuln-row__facts > div')
          .filter({ has: page.getByText(label, { exact: true }) })
          .locator('dd');
        assert.equal(await original.count(), 0);
        assert.equal(await corrected.count(), 1);
        assert.equal(await corrected.textContent(), value);
      }
      assert.equal(requests, 0);
    } finally {
      await browser.close();
    }
  },
);
