import { Buffer } from 'node:buffer';
import { expect, test, type Page, type Request, type Route } from '@playwright/test';

// Current actual-route UI with an independent synthetic report-v1 responder.
// No scanner/backend/provider is started; all non-local requests are blocked.
const id = '00000000-0000-4000-8000-000000000039';
const reportPath = `/scans/${id}`;
const reportApi = `/api/v1/browser/scans/${id}`;
const reportTabs = (page: Page) => page.getByRole('tablist', { name: 'Разделы отчёта' });
const notifications = (page: Page) => page.locator('[data-sonner-toast]');
const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/library/alpine@${digest}`;
const checkedAt = '2026-10-08T12:00:00.000Z';
const severityRank = { LOW: 1, HIGH: 3, CRITICAL: 4 };
const findings = Array.from({ length: 30 }, (_, index) => {
  const severity: keyof typeof severityRank = index < 10 ? 'CRITICAL' : index < 20 ? 'HIGH' : 'LOW';

  return {
    findingId: `review-${index}`,
    cveId: `CVE-2026-${1000 + index}`,
    ecosystem: 'apk',
    packageName: `package-${index}`,
    installedVersion: '1.0',
    fixedVersion: '9.0',
    severity,
  };
});
const components = Array.from({ length: 30 }, (_, index) => ({
  ecosystem: index < 15 ? 'apk' : 'npm',
  name: `package-${String(index).padStart(2, '0')}`,
  version: index === 7 ? '2.1-r7' : '1',
}));
const secrets = Array.from({ length: 30 }, (_, index) => ({
  findingId: `secret-${index}`,
  ruleId: index < 15 ? 'RULE_A' : 'RULE_B',
  line: index % 2 ? index : null,
  evidenceRef: `redacted:${index}`,
}));
const coverage = (check: string) => ({
  check,
  coverage: 'image',
  outcome: 'checked',
  scannerVersion: 'synthetic',
  checkedAt,
  ...(check === 'sbom' ? { componentCount: 30 } : { findingCount: 30 }),
  ...(check === 'secret' ? { errorCode: null } : {}),
});
const status = {
  scanId: id,
  digest,
  imageReference: image,
  platform: 'linux/amd64',
  state: 'completed',
  checks: ['secret', 'sbom', 'vuln'],
  perCheck: { secret: coverage('secret'), sbom: coverage('sbom'), vuln: coverage('vuln') },
  result: null,
};

function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { promise, release };
}

function reportJson(route: Route, json: unknown, status = 200) {
  return route.fulfill({ json, status });
}

function fulfillReportPage(route: Route, url: URL) {
  const kind = url.pathname.slice(reportApi.length + 1);

  if (!['vuln', 'sbom', 'results'].includes(kind)) {
    return reportJson(route, { errorCode: 'FIXTURE_ROUTE_ONLY' }, 404);
  }

  const params = url.searchParams;
  const limit = Number(params.get('limit'));
  const cursor = params.get('cursor');
  const cursorFor = (offset: number) =>
    Buffer.from(JSON.stringify({ v: 1, q: 'a'.repeat(64), r: 'b'.repeat(64), o: offset })).toString(
      'base64url',
    );
  const offset: number = cursor ? JSON.parse(Buffer.from(cursor, 'base64url').toString()).o : 0;

  if (cursor && (!Number.isInteger(offset) || offset <= 0 || cursor !== cursorFor(offset))) {
    return reportJson(route, { errorCode: 'INVALID_REPORT_CURSOR' }, 400);
  }

  if (params.get('view') !== 'report-v1') {
    return reportJson(route, { errorCode: 'INVALID_REPORT_QUERY' }, 400);
  }

  const sort = params.get('sort');
  const severity = params.get('severity')?.split(',') ?? null;
  const ecosystem = params.get('ecosystem');
  const name = params.get('name')?.toLowerCase() ?? null;
  const ruleId = params.get('ruleId');
  const linePresence = params.get('linePresence');
  const matchingFindings = findings.filter((row) => !severity || severity.includes(row.severity));

  if (kind === 'vuln') {
    const direction = sort === 'severity:desc' ? -1 : 1;
    matchingFindings.sort((a, b) => direction * (severityRank[a.severity] - severityRank[b.severity]));
  }

  const selected =
    kind === 'vuln'
      ? matchingFindings
      : kind === 'sbom'
        ? components.filter(
            (row) => (!ecosystem || row.ecosystem === ecosystem) && (!name || row.name.includes(name)),
          )
        : secrets.filter(
            (row) =>
              (!ruleId || row.ruleId === ruleId) &&
              (!linePresence || (linePresence === 'known') === (row.line !== null)),
          );
  const rows = selected.slice(offset, offset + limit);
  const page = {
    version: 1,
    limit,
    offset,
    returnedCount: rows.length,
    totalCount: 30,
    matchedCount: selected.length,
    sort,
    filters:
      kind === 'vuln' ? { severity } : kind === 'sbom' ? { ecosystem, name } : { ruleId, linePresence },
  };
  const nextCursor = offset + rows.length < selected.length ? cursorFor(offset + rows.length) : null;

  if (kind === 'results') {
    return reportJson(route, { findings: rows, nextCursor, coverage: coverage('secret'), page });
  }

  return reportJson(route, {
    outcome: 'checked',
    coverage: 'image',
    image,
    platform: 'linux/amd64',
    scannerVersion: 'synthetic',
    checkedAt,
    ...(kind === 'sbom'
      ? { componentCount: 30, components: rows, os: { name: 'alpine', version: '3.21' } }
      : { findingCount: 30, findings: rows }),
    nextCursor,
    page,
  });
}

test('legacy owner capability restores durable summary without stored consent or generation, including reload', async ({
  page,
  baseURL,
}) => {
  const paths: string[] = [],
    mutations: string[] = [],
    errors: string[] = [];
  const current = { scanId: id, digest, platform: 'linux/amd64', reportVersion: 'b'.repeat(64) };
  const original = {
    ...status,
    checks: ['secret'],
    perCheck: { secret: { ...coverage('secret'), findingCount: 1 } },
  };
  const finding = { findingId: 'secret-0-1', ruleId: 'RULE_A', line: 1, evidenceRef: 'redacted:1' };
  const restoredText = 'Сохранённый разбор прежнего отчёта: проверьте исходную находку.';
  const context = {
    ...current,
    summaryResultRead: true,
    enabled: true,
    policyVersion: 'c'.repeat(64),
    disclosure: {
      provider: 'OpenRouter',
      model: 'dots-studio/dots-3-note-preview:free',
      providers: ['atlas-cloud/fp8'],
      region: 'global',
      retention: 'no-training',
      operatorApprovedRouting: true,
      providerComplianceNotProvenByDeclaration: true,
      requestBudgetUsd: 0,
      freeOnly: true,
      maxPrice: { prompt: 0, completion: 0, request: 0 },
      data: 'Sanitized scanner findings, package names, installed and reported fixed versions, and coverage; no raw evidence or credentials.',
    },
  };
  const saved = {
    ...current,
    hypotheses: [{ kind: 'hypothesis', text: restoredText, citations: [finding.findingId] }],
    scannerFacts: [{ findingId: finding.findingId, check: 'secret', severity: 'UNKNOWN' }],
  };
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url());

    if (url.origin !== baseURL) {
      return route.abort();
    }

    if (!url.pathname.startsWith('/api/')) {
      return route.continue();
    }

    paths.push(url.pathname);

    if (request.method() !== 'GET') {
      mutations.push(url.pathname);

      return route.abort();
    }

    const json = (body: unknown, code = 200) =>
      route.fulfill({
        status: code,
        contentType: 'application/json',
        body: JSON.stringify(body),
        headers: { 'Cache-Control': 'no-store', 'X-LLM-Summary-Retention': 'durable-owner-scan' },
      });

    if (url.pathname === '/api/v1/auth/me') {
      return json({ id: 'legacy-summary-owner', email: 'legacy@example.invalid' });
    }

    if (url.pathname === '/api/v1/auth/report-preferences') {
      return json({
        subject: 'legacy-summary-owner',
        language: 'original',
        autoSummary: false,
        revision: null,
      });
    }

    if (url.pathname === `/api/v1/browser/scans/${id}`) {
      return json(original);
    }

    if (url.pathname.endsWith('/llm/context')) {
      return json(context);
    }

    if (url.pathname.endsWith('/llm/summary')) {
      return json(saved);
    }

    if (url.pathname.endsWith('/results')) {
      const limit = Number(url.searchParams.get('limit'));

      return json({
        findings: [finding],
        nextCursor: null,
        coverage: original.perCheck.secret,
        ...(url.searchParams.get('view') === 'report-v1'
          ? {
              page: {
                version: 1,
                limit,
                offset: 0,
                returnedCount: 1,
                totalCount: 1,
                matchedCount: 1,
                sort: 'ruleId:asc',
                filters: { ruleId: null, linePresence: null },
              },
            }
          : {}),
      });
    }

    return json({ errorCode: 'LLM_UNAVAILABLE' }, 503);
  });
  await page.goto(reportPath);
  const tabs = reportTabs(page);
  const findingsTab = tabs.getByRole('tab', { name: 'Находки и исправления', exact: true });
  const summaryTab = tabs.getByRole('tab', { name: 'Объяснение ИИ', exact: true });
  const summary = page.getByRole('tabpanel', { name: 'Объяснение ИИ', exact: true });
  const explanation = summary.getByText('Прочитать объяснение и проверить его источники', { exact: true });
  const restored = summary.getByText(restoredText, { exact: true });
  const secret = page.getByRole('region', { name: 'Возможные секреты', exact: true });
  const summaryReads = () => paths.filter((path) => path.endsWith('/llm/summary'));
  await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
  await expect(summary).toHaveCount(0);
  await summaryTab.click();
  await expect(page).toHaveURL(`${reportPath}#scan-tab-ai`);
  await explanation.click();
  await expect(restored).toBeVisible();
  await expect(summary.getByRole('button', { name: 'Включить авторазбор', exact: true })).toHaveCount(0);
  await expect(secret).toHaveCount(0);
  expect(summaryReads()).toHaveLength(1);

  const secretLink = page.getByRole('link', { name: 'Посмотреть возможные секреты', exact: true });
  await expect(secretLink).toHaveAttribute('href', '#scan-report-secrets');
  await secretLink.click();
  await expect(page).toHaveURL(`${reportPath}#scan-report-secrets`);
  await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
  await expect(secret.getByRole('heading', { name: 'Возможные ключи и пароли', exact: true })).toBeFocused();
  await expect(summary).toHaveCount(0);
  await secret.getByText('Подробности · правило и место находки', { exact: true }).click();
  await expect(secret.getByText(`ID: ${finding.findingId}`, { exact: true })).toBeVisible();
  await page.goBack();
  await expect(summaryTab).toHaveAttribute('aria-selected', 'true');
  await expect(restored).toBeVisible();
  expect(summaryReads()).toHaveLength(1);
  expect(
    await page.evaluate(() => localStorage.getItem('report-preferences:v1:legacy-summary-owner')),
  ).toBeNull();

  await page.reload();
  await expect(summaryTab).toHaveAttribute('aria-selected', 'true');
  await explanation.click();
  await expect(restored).toBeVisible();
  expect(summaryReads()).toHaveLength(2);
  expect(paths.some((path) => path.includes('/translation'))).toBe(false);
  expect(mutations).toEqual([]);
  expect(errors).toEqual([]);
  expect(original).not.toHaveProperty('profile');
});

for (const width of [375, 1280]) {
  test(`coverage warning ${width}px: checked is not safe, failed and unknown stay distinct`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const requests: string[] = [],
      errors: string[] = [];

    const partial = {
      ...status,
      state: 'partial',
      perCheck: {
        secret: { ...coverage('secret'), findingCount: 0 },
        sbom: null,
        vuln: {
          check: 'vuln',
          coverage: 'image',
          outcome: 'failed',
          errorCode: 'SCAN_FAILED',
          reason: 'DB_UNAVAILABLE',
          scannerVersion: '0.69.3',
          checksVersion: 'trivy-0.69.3-archive-v1',
          checkedAt,
        },
      },
    };
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());

      if (url.origin !== baseURL) {
        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      requests.push(request.method());
      const json = (body: unknown, code = 200) =>
        route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(body) });

      if (request.method() !== 'GET') {
        return route.abort();
      }

      if (url.pathname === '/api/v1/auth/me') {
        return json({ id: 'coverage-warning-fixture', email: 'coverage@example.invalid' });
      }

      if (url.pathname === `/api/v1/browser/scans/${id}`) {
        return json(partial);
      }

      return json({ errorCode: 'SYNTHETIC_UNAVAILABLE' }, 503);
    });
    await page.goto(reportPath);
    const region = page.getByRole('complementary', { name: 'Границы отчёта', exact: true });
    await expect(region).toBeVisible();
    const overview = page.getByRole('region', { name: 'Итоги проверки' });
    await expect(
      overview.getByText('Возможные секреты', { exact: true }).locator('..').getByRole('definition'),
    ).toHaveText('0 находок');
    const navigation = page.getByRole('navigation', { name: 'Разделы отчёта' });
    const coverageLink = navigation.getByRole('link', { name: 'Что проверено', exact: true });
    await expect(coverageLink).toHaveAttribute('href', '#scan-a1-coverage');
    await expect(page.getByRole('link').and(page.locator('a[href="#scan-a1-coverage"]'))).toHaveCount(2);
    await expect(reportTabs(page)).toHaveCount(0);
    const outcomes = region.getByRole('list', { name: 'Исходы проверок', exact: true });
    const coverageTile = (label: string) =>
      outcomes.getByRole('listitem').filter({ has: page.getByText(label, { exact: true }) });
    const secret = coverageTile('Поиск секретов');
    const failed = coverageTile('Уязвимости');
    await expect(secret).toHaveAttribute('data-outcome', 'checked');
    await expect(secret).toContainText('Выполнено');
    await expect(failed).toHaveAttribute('data-outcome', 'failed');
    await expect(failed).toContainText('Сбой · не проверено');
    await expect(failed).toContainText('База уязвимостей недоступна');
    await expect(outcomes.getByRole('listitem')).toHaveCount(2);
    await expect(coverageTile('Состав пакетов (SBOM)')).toHaveCount(0);
    await expect(
      region.getByRole('list', { name: 'Проверки без подтверждённого результата', exact: true }),
    ).toHaveText('Состав пакетов (SBOM): результат неизвестен');
    await expect(
      region.getByRole('button', { name: 'Что означает неполный отчёт?', exact: true }),
    ).toHaveCount(0);
    const coverageSummary = region.locator('#scan-a1-coverage');
    const technicalData = failed.getByText('checks trivy-0.69.3-archive-v1 · policy не предоставлена', {
      exact: true,
    });
    await expect(technicalData).toBeHidden();
    await coverageSummary.click();
    await expect(coverageSummary.locator('..')).not.toHaveAttribute('open');
    await coverageLink.click();
    await expect(page).toHaveURL(`${reportPath}#scan-a1-coverage`);
    await expect(failed).toBeVisible();
    const technical = failed.locator('summary');
    await technical.focus();
    await page.keyboard.press('Enter');
    await expect(technical).toBeFocused();
    await expect(technicalData).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((method) => method === 'GET')).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const width of [320, 375, 1024, 1280, 1440]) {
  test(`current report-v1 ${width}px: independent pagers, errors, filters, reload and revocation`, async ({
    page,
    baseURL,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const requests: { path: string; query: string; method: string }[] = [];
    const errors: string[] = [];
    const transientFailure = gate();
    let failNext = true;
    let revoked = false;
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());

      if (url.origin !== baseURL) {
        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      requests.push({ path: url.pathname, query: url.search, method: route.request().method() });
      const json = (body: unknown, code = 200) =>
        route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(body) });

      if (route.request().method() !== 'GET') {
        return route.abort();
      }

      if (url.pathname === '/api/v1/auth/me') {
        return json({ id: 'synthetic-review', email: 'review@example.invalid' });
      }

      if (url.pathname.includes('/llm/')) {
        return json({ errorCode: 'SUMMARY_DISABLED' }, 503);
      }

      if (url.pathname === reportApi) {
        return json(status);
      }

      if (revoked) {
        return json({ errorCode: 'SCAN_UNAVAILABLE' }, 403);
      }

      if (url.pathname === `${reportApi}/vuln` && url.searchParams.has('cursor') && failNext) {
        failNext = false;
        await transientFailure.promise;

        return json({ errorCode: 'SCAN_UNAVAILABLE' }, 503);
      }

      return fulfillReportPage(route, url);
    });
    await page.goto(reportPath);
    const tabs = reportTabs(page);
    const findingsTab = tabs.getByRole('tab', { name: 'Находки и исправления', exact: true });
    const coverageTab = tabs.getByRole('tab', { name: 'Что проверено', exact: true });
    const findingsPanel = page.getByRole('tabpanel', { name: 'Находки и исправления', exact: true });
    const cve = findingsPanel.getByRole('region', { name: 'Результаты Уязвимости', exact: true });
    const sbom = findingsPanel.getByRole('group', { name: 'Пакеты SBOM', exact: true });
    const secret = findingsPanel.getByRole('region', { name: 'Возможные секреты', exact: true });
    await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
    await expect(cve.getByText('CVE-2026-1000', { exact: true })).toBeVisible();
    await sbom.getByText('Пакеты образа (SBOM)', { exact: true }).click();
    await expect(sbom.getByText('package-00', { exact: true })).toBeVisible();
    await expect(secret.getByText('Возможный секрет. Проверьте исходники и Dockerfile.')).toHaveCount(1);
    const firstSecret = secret.getByRole('listitem').filter({ hasText: '№ 1 на этой странице' });
    await expect(firstSecret.getByText('Номер строки неизвестен')).toBeVisible();
    const firstSecretId = firstSecret.getByText('ID: secret-0', { exact: true });
    await expect(firstSecretId).toBeHidden();
    await firstSecret.getByText('Подробности · правило и место находки', { exact: true }).click();
    await expect(firstSecretId).toBeVisible();
    const top = cve.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху', exact: true });
    const next = top.getByRole('button', { name: 'Следующая страница', exact: true });
    await next.click();
    try {
      await expect(next).toBeDisabled();
    } finally {
      transientFailure.release();
    }
    await expect(notifications(page).getByText(/Не удалось загрузить страницу/)).toBeVisible();
    await expect(cve.getByText('Строки 1–7', { exact: true })).toBeVisible();
    await next.click();
    await expect(cve.getByText('Строки 8–14', { exact: true })).toBeVisible();
    await expect(top.getByRole('button', { name: 'Страница 2', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await top.getByRole('button', { name: 'Страница 5', exact: true }).click();
    await expect(cve.getByText('Строки 29–30', { exact: true })).toBeVisible();
    await expect(next).toBeDisabled();

    const beforeTabSwitch = requests.slice();
    await coverageTab.click();
    await expect(page).toHaveURL(`${reportPath}#scan-tab-coverage`);
    await expect(page.getByRole('tabpanel', { name: 'Что проверено', exact: true })).toBeVisible();
    await expect(findingsPanel).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Следующая страница', exact: true })).toHaveCount(0);
    await findingsTab.click();
    await expect(page).toHaveURL(`${reportPath}#scan-tab-findings`);
    await expect(cve.getByText('Строки 29–30', { exact: true })).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(sbom.getByText('Строки 1–25', { exact: true })).toBeVisible();
    await expect(secret.getByText('Строки 1–25', { exact: true })).toBeVisible();
    await expect(firstSecretId).toBeVisible();
    expect(requests).toEqual(beforeTabSwitch);
    await top.getByRole('button', { name: 'Предыдущая страница', exact: true }).click();
    await expect(cve.getByText('Строки 22–28', { exact: true })).toBeVisible();
    await top.getByRole('button', { name: 'Страница 1', exact: true }).click();
    await expect(cve.getByText('Строки 1–7', { exact: true })).toBeVisible();

    await sbom.getByText('Фильтры и сортировка · Пакеты', { exact: true }).click();
    const packageSearch = sbom.getByRole('combobox', { name: 'Название пакета', exact: true });
    const suggestions = sbom.getByRole('listbox', { name: 'Пакеты на текущей странице', exact: true });
    const countSbomReads = () => requests.filter(({ path }) => path.endsWith('/sbom')).length;
    const beforeSuggestions = countSbomReads();
    await packageSearch.click();
    await expect(suggestions.getByRole('option')).toHaveCount(25);
    await packageSearch.fill('2.1-r7');
    await expect(suggestions.getByRole('option')).toHaveCount(1);
    await expect(suggestions.getByRole('option')).toHaveText('package-07 · версия 2.1-r7 · apk');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await packageSearch.press('ArrowDown');
    await expect(suggestions.getByRole('option')).toHaveAttribute('aria-selected', 'true');
    await packageSearch.press('Enter');
    await expect(packageSearch).toHaveValue('package-07');
    await expect(packageSearch).toBeFocused();
    await expect(suggestions).toHaveCount(0);
    await expect(sbom.getByRole('status').filter({ hasText: 'Пакет на текущей странице:' })).toContainText(
      '2.1-r7',
    );
    expect(countSbomReads()).toBe(beforeSuggestions);
    for (const size of ['5', '10', '25', '50']) {
      await sbom.getByRole('combobox', { name: /Строк на странице · Пакеты/ }).click();
      await page.getByRole('option', { name: size, exact: true }).click();
      await expect(sbom.getByText(`Строки 1–${Math.min(Number(size), 30)}`, { exact: true })).toBeVisible();
      await expect(cve.getByText('Строки 1–7', { exact: true })).toBeVisible();
    }
    await cve.getByRole('button', { name: 'Высокие и критические', exact: true }).click();
    await expect(cve.getByText('Совпадений во всём отчёте Уязвимости: 20', { exact: true })).toBeVisible();
    await expect(cve.getByText('Полный итог Уязвимости: 30', { exact: true })).toBeVisible();
    await expect(top.getByRole('button', { name: 'Страница 5', exact: true })).toHaveCount(0);
    await cve.getByText('Фильтры и сортировка · Уязвимости', { exact: true }).click();
    await expect(cve.getByText('По 7 находок на странице', { exact: true })).toBeVisible();
    await cve.getByRole('combobox', { name: /Сортировка · Уязвимости/ }).click();
    await page.getByRole('option', { name: 'Сначала низкие', exact: true }).click();
    await expect(cve.locator('.scan-vuln-row').first()).toContainText('CVE-2026-1010');
    await expect(cve.getByText('CVE-2026-1029', { exact: true })).toHaveCount(0);
    await packageSearch.fill('PACKAGE-2');
    await sbom.getByRole('button', { name: 'Найти пакет', exact: true }).click();
    await expect(sbom.getByText('Совпадений во всём отчёте Пакеты: 10', { exact: true })).toBeVisible();
    await secret.getByText('Фильтры и сортировка · Возможные секреты', { exact: true }).click();
    await secret.getByLabel('Код правила', { exact: true }).fill('NO_MATCH');
    await secret.getByRole('button', { name: 'Найти по правилу', exact: true }).click();
    await expect(
      secret.getByText('Совпадений во всём отчёте Возможные секреты: 0', { exact: true }),
    ).toBeVisible();
    await expect(secret.getByRole('listitem')).toHaveCount(0);
    await expect(secret.getByText('Полный итог Возможные секреты: 30', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`report-${width}.png`), fullPage: true });
    await page.reload();
    await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
    await expect(cve.getByText('Строки 1–7', { exact: true })).toBeVisible();
    await expect(cve.getByText('Совпадений во всём отчёте Уязвимости: 30', { exact: true })).toBeVisible();
    await expect(cve.getByText('CVE-2026-1000', { exact: true })).toBeVisible();
    revoked = true;
    await next.click();
    await expect(notifications(page).getByText(/Доступ к отчёту утрачен/)).toBeVisible();
    await expect(cve.getByText('CVE-2026-1000', { exact: true })).toHaveCount(0);
    await expect(cve.getByRole('navigation')).toHaveCount(0);
    await expect(secret.getByText('Строки 1–25', { exact: true })).toBeVisible();
    await expect(sbom.getByText('package-00', { exact: true })).toHaveCount(1);
    expect(errors).toEqual([]);
    expect(requests.every((request) => request.method === 'GET')).toBe(true);
    await testInfo.attach('synthetic-requests', {
      body: JSON.stringify(requests),
      contentType: 'application/json',
    });
  });
}

const reportOwner = { id: 'report-session-fixture', email: 'report-session@example.invalid' };
const reportPassword = 'Fixture-password-2026';
const unauthorized = { errorCode: 'UNAUTHORIZED' };
const cveSection = (page: Page) => page.getByRole('region', { name: 'Результаты Уязвимости', exact: true });
const sbomSection = (page: Page) => page.getByRole('group', { name: 'Пакеты SBOM', exact: true });
const nextCvePage = (page: Page) =>
  cveSection(page)
    .getByRole('navigation', { name: 'Пагинация Уязвимости · сверху', exact: true })
    .getByRole('button', { name: 'Следующая страница', exact: true });
const isCveContinuation = (url: URL) =>
  url.pathname === `${reportApi}/vuln` && url.searchParams.has('cursor');
type ReportReply = (route: Route, url: URL, sessionIsCurrent: () => boolean) => Promise<void> | undefined;

async function mockReportSession(page: Page, baseURL: string | undefined, reply: ReportReply) {
  let session: symbol | null = Symbol();
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;

    if (url.origin !== baseURL) {
      return route.abort();
    }

    if (!path.startsWith('/api/')) {
      return route.continue();
    }

    if (request.method() === 'POST' && path === '/api/v1/auth/logout') {
      session = null;

      return route.fulfill({ status: 204 });
    }

    if (request.method() === 'POST' && path === '/api/v1/auth/login') {
      const { email, password } = request.postDataJSON();

      if (session || email !== reportOwner.email || password !== reportPassword) {
        return route.abort();
      }

      session = Symbol();

      return reportJson(route, reportOwner);
    }

    if (request.method() !== 'GET') {
      return route.abort();
    }

    if (!session) {
      return reportJson(route, unauthorized, 401);
    }

    if (path === '/api/v1/auth/me') {
      return reportJson(route, reportOwner);
    }

    if (path === '/api/v1/auth/report-preferences') {
      return reportJson(route, {
        subject: reportOwner.id,
        language: 'original',
        autoSummary: false,
        revision: null,
      });
    }

    if (path === reportApi) {
      return reportJson(route, status);
    }

    if (path.startsWith(`${reportApi}/`) && !path.includes('/llm/')) {
      const requestSession = session;

      return reply(route, url, () => session === requestSession) ?? fulfillReportPage(route, url);
    }

    return reportJson(route, { errorCode: 'FIXTURE_ROUTE_ONLY' }, 503);
  });

  return () => {
    session = null;
  };
}

test('report-page 401 hides sibling data and aborts a pending SBOM export on session expiry', async ({
  page,
  baseURL,
}) => {
  const exportResponse = gate();
  let exportRequest: Request | undefined;
  let exportResponseSent = false;
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  const expireSession = await mockReportSession(page, baseURL, (route, url) => {
    if (url.pathname !== `${reportApi}/sbom` || url.searchParams.get('limit') !== '50') {
      return;
    }

    exportRequest = route.request();

    // This request was accepted while the session was valid; hold its successful response.
    return exportResponse.promise.then(async () => {
      await fulfillReportPage(route, url);
      exportResponseSent = true;
    });
  });

  try {
    await page.goto(reportPath);
    await expect(cveSection(page).getByText('CVE-2026-1000', { exact: true })).toBeVisible();
    const sbom = sbomSection(page);
    await sbom.getByText('Пакеты образа (SBOM)', { exact: true }).click();
    await expect(sbom.getByText('package-00', { exact: true })).toBeVisible();
    const secretRow = page.getByText('ID: secret-0', { exact: true });
    await expect(secretRow).toHaveCount(1);
    await sbom.getByRole('button', { name: 'Скачать полный SBOM (JSON)', exact: true }).click();
    await expect(sbom.getByRole('button', { name: 'Готовим SBOM…', exact: true })).toBeDisabled();
    await expect.poll(() => !!exportRequest).toBe(true);

    expireSession();
    const rejectedPage = page.waitForResponse(
      (response) => response.status() === 401 && isCveContinuation(new URL(response.url())),
    );
    await nextCvePage(page).click();
    await rejectedPage;
    await expect(page).toHaveURL('/login');
    expect(await page.evaluate(() => history.state?.usr?.returnTo)).toBe(reportPath);
    await expect(reportTabs(page)).toHaveCount(0);
    await expect(secretRow).toHaveCount(0);
    await expect(page.getByText('package-00', { exact: true })).toHaveCount(0);
    await expect(page.getByText('CVE-2026-1000', { exact: true })).toHaveCount(0);
    await expect.poll(() => exportRequest?.failure()?.errorText).toBe('net::ERR_ABORTED');
  } finally {
    exportResponse.release();
  }
  await expect.poll(() => exportResponseSent).toBe(true);
  expect(downloads).toEqual([]);
});

test('a delayed report-page 401 cannot retire a reopened report after signing back in as the same owner', async ({
  page,
  baseURL,
}) => {
  const lateDenial = gate();
  let oldPageRequest: Request | undefined;
  let denialSent = false;
  await mockReportSession(page, baseURL, (route, url, sessionIsCurrent) => {
    if (oldPageRequest || !isCveContinuation(url)) {
      return;
    }

    oldPageRequest = route.request();

    return lateDenial.promise.then(async () => {
      expect(sessionIsCurrent()).toBe(false);
      await reportJson(route, unauthorized, 401);
      denialSent = true;
    });
  });

  try {
    await page.goto(reportPath);
    await nextCvePage(page).click();
    await expect.poll(() => !!oldPageRequest).toBe(true);
    await page.getByRole('button', { name: 'Выйти', exact: true }).click();
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
    expect(await page.evaluate(() => history.state?.usr?.returnTo)).toBe(reportPath);
    await expect(page.getByText('CVE-2026-1000', { exact: true })).toHaveCount(0);
    await expect.poll(() => oldPageRequest?.failure()?.errorText).toBe('net::ERR_ABORTED');

    await page.getByLabel('Email', { exact: true }).fill(reportOwner.email);
    await page.getByLabel('Пароль', { exact: true }).fill(reportPassword);
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(page).toHaveURL(reportPath);
    await expect(cveSection(page).getByText('CVE-2026-1000', { exact: true })).toBeVisible();
  } finally {
    lateDenial.release();
  }
  await expect.poll(() => denialSent).toBe(true);
  await nextCvePage(page).click();
  await expect(cveSection(page).getByText('Строки 8–14', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('report-page 404 clears only that pager and leaves sibling paging usable', async ({ page, baseURL }) => {
  await mockReportSession(page, baseURL, (route, url) =>
    isCveContinuation(url) ? reportJson(route, { errorCode: 'NOT_FOUND' }, 404) : undefined,
  );
  await page.goto(reportPath);
  await nextCvePage(page).click();
  const cve = cveSection(page);
  await expect(notifications(page).getByText(/Доступ к отчёту утрачен/)).toBeVisible();
  await expect(cve.getByText('CVE-2026-1000', { exact: true })).toHaveCount(0);
  await expect(cve.getByRole('navigation')).toHaveCount(0);

  const sbom = sbomSection(page);
  await sbom.getByText('Пакеты образа (SBOM)', { exact: true }).click();
  await sbom.getByRole('button', { name: 'Далее · Пакеты · сверху', exact: true }).click();
  await expect(sbom.getByText('package-25', { exact: true })).toBeVisible();
  await expect(page.getByText('ID: secret-0', { exact: true })).toHaveCount(1);
});

for (const width of [320, 375, 1280]) {
  const capacityFailure = width === 320;
  test(`synthetic summary ${width}px: ${capacityFailure ? 'skeleton and compact capacity failure' : 'honest phases, safe failure and explicit retry'}`, async ({
    page,
    baseURL,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const owner = 'summary-browser-proof';
    const tuple = { scanId: id, digest, platform: 'linux/amd64', reportVersion: 'b'.repeat(64) };
    const summaryContext = {
      ...tuple,
      enabled: true,
      policyVersion: 'c'.repeat(64),
      disclosure: {
        provider: 'OpenRouter',
        model: 'dots-studio/dots-3-note-preview:free',
        providers: ['atlas-cloud/fp8'],
        region: 'global',
        retention: 'no-training',
        operatorApprovedRouting: true,
        providerComplianceNotProvenByDeclaration: true,
        requestBudgetUsd: 0,
        freeOnly: true,
        maxPrice: { prompt: 0, completion: 0, request: 0 },
        data: 'Sanitized scanner findings, package names, installed and reported fixed versions, and coverage; no raw evidence or credentials.',
      },
    };
    const summaryReply = {
      ...tuple,
      hypotheses: [
        {
          kind: 'hypothesis',
          text: 'Синтетический разбор: проверьте исходную находку.',
          citations: ['secret-0-0'],
        },
      ],
      scannerFacts: [{ findingId: 'secret-0-0', check: 'secret', severity: 'UNKNOWN' }],
    };
    const counters = {
      limits: { input: 10000, output: 10000, costMicros: 0 },
      used: { input: 100, output: 10, costMicros: 0 },
      held: { input: 20, output: 20, costMicros: 0 },
      carried: { input: 30, output: 30, costMicros: 0 },
      remaining: { input: 9850, output: 9940, costMicros: 0 },
      warning: false,
      exhausted: false,
    };

    const statusRead = gate();
    const initial = gate();
    const recovery = gate();
    const savedCheck = gate();
    const generation = [gate(), gate()];
    const verification = gate();
    let contextReads = 0;
    let summaryReads = 0;
    let posts = 0;
    let sourceReads = 0;
    const errors: string[] = [];
    const unexpected: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());

      if (url.origin !== baseURL) {
        unexpected.push(url.origin);

        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      const json = (body: unknown, code = 200) =>
        route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(body) });

      if (url.pathname === '/api/v1/auth/me') {
        return json({ id: owner, email: 'summary@example.invalid' });
      }

      if (url.pathname === '/api/v1/auth/report-preferences' && route.request().method() === 'GET') {
        return json({
          subject: owner,
          language: 'original',
          autoSummary: true,
          revision: 'report-automation-v4-remediation',
        });
      }

      const root = `/api/v1/browser/scans/${id}`;
      const secretCoverage = {
        check: 'secret',
        coverage: 'image',
        outcome: 'checked',
        findingCount: 1,
        scannerVersion: 'synthetic',
        checkedAt,
        errorCode: null,
      };

      if (url.pathname === root) {
        await statusRead.promise;

        return json({
          ...tuple,
          profile: 'public-hub-amd64-v1',
          imageReference: image,
          state: 'completed',
          checks: ['secret'],
          perCheck: { secret: secretCoverage },
          result: null,
        });
      }

      if (url.pathname === `${root}/llm/context`) {
        if (++contextReads === 1) {
          await initial.promise;
        }

        return json(summaryContext);
      }

      if (url.pathname === `${root}/llm/summary`) {
        if (route.request().method() === 'GET') {
          const check = ++summaryReads;
          await (capacityFailure && check === 2 ? savedCheck.promise : recovery.promise);

          return json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
        }

        if (route.request().method() === 'POST') {
          const attempt = posts++;
          expect(route.request().postDataJSON()).toEqual({
            reportVersion: tuple.reportVersion,
            consent: { accepted: true, policyVersion: summaryContext.policyVersion },
          });

          if (attempt > 1) {
            unexpected.push('automatic replay');

            return route.abort();
          }

          await generation[attempt].promise;

          return attempt === 0
            ? json(
                {
                  errorCode: capacityFailure ? 'LLM_HISTORY_CAPACITY' : 'LLM_INVALID_RESPONSE',
                  message: 'private-provider-detail',
                },
                capacityFailure ? 503 : 502,
              )
            : json(summaryReply);
        }
      }

      if (url.pathname === `${root}/llm/usage`) {
        return json({
          ...tuple,
          available: true,
          reason: 'ready',
          integrationEnabled: true,
          quotaEnabled: true,
          admission: { status: 'fits', reserve: { input: 2048, output: 4096, costMicros: 0 }, signals: [] },
          window: { start: 0, end: 86400000 },
          signals: [],
          user: counters,
          scan: counters,
        });
      }

      if (url.pathname === `${root}/results`) {
        const rows = [
          {
            findingId: 'secret-0-0',
            ruleId: 'rule-0000000000000000',
            line: 1,
            evidenceRef: 'redacted:synthetic',
          },
        ];

        if (url.searchParams.get('view') === 'report-v1') {
          const limit = Number(url.searchParams.get('limit'));

          return json({
            findings: rows,
            nextCursor: null,
            coverage: secretCoverage,
            page: {
              version: 1,
              limit,
              offset: 0,
              returnedCount: 1,
              totalCount: 1,
              matchedCount: 1,
              sort: url.searchParams.get('sort'),
              filters: { ruleId: null, linePresence: null },
            },
          });
        }

        sourceReads++;
        await verification.promise;

        return json({ findings: rows, nextCursor: null, coverage: secretCoverage });
      }

      if (url.pathname === `${root}/llm/readiness` || url.pathname.includes('/chat/')) {
        return json({ errorCode: 'LLM_DISABLED' }, 503);
      }

      unexpected.push(`${route.request().method()} ${url.pathname}`);

      return json({ errorCode: 'FIXTURE_ONLY' }, 404);
    });
    await page.goto(reportPath);
    const reportSkeleton = page.locator('[data-report-loading]');
    await expect(reportSkeleton).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    statusRead.release();
    const tabs = reportTabs(page);
    const triggers = tabs.getByRole('tab');
    const labels = ['Находки и исправления', 'Что проверено', 'Объяснение ИИ'];
    const [findingsTab, coverageTab, summaryTab] = labels.map((name) =>
      tabs.getByRole('tab', { name, exact: true }),
    );
    const chatLink = page.getByRole('link', { name: 'Задать вопрос', exact: true });
    await expect(triggers).toHaveCount(labels.length);
    await expect(triggers).toHaveText(labels);
    await expect(chatLink).toHaveAttribute('href', '#scan-report-chat');
    await findingsTab.focus();
    for (const [index, tab] of [findingsTab, coverageTab, summaryTab].entries()) {
      await expect(tab).toBeVisible();
      await expect(tab).toBeFocused();
      await expect(tab).toHaveCSS('outline-style', 'solid');
      await expect(tab).toHaveAttribute('aria-selected', String(index === 0));
      const bounds = await tab.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const list = element.closest('[role="tablist"]')!.getBoundingClientRect();

        return {
          left: box.left,
          right: box.right,
          width: box.width,
          listLeft: list.left,
          listRight: list.right,
        };
      });
      expect(bounds.width).toBeGreaterThan(0);
      expect(bounds.left).toBeGreaterThanOrEqual(bounds.listLeft - 1);
      expect(bounds.right).toBeLessThanOrEqual(bounds.listRight + 1);
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width);

      if (index < labels.length - 1) {
        await page.keyboard.press('ArrowRight');
      }
    }
    await page.keyboard.press('Tab');
    await expect(chatLink).toBeFocused();
    await expect(chatLink).toHaveCSS('outline-style', 'solid');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    const panel = page.getByRole('tabpanel', { name: 'Объяснение ИИ', exact: true });
    await expect(panel).toHaveCount(0);
    await summaryTab.click();
    await expect(summaryTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(`${reportPath}#scan-tab-ai`);
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
    const errorToast = page.locator(
      '[data-sonner-toast][data-type="error"][data-removed="false"] [data-title]',
    );
    const assertPhase = async (phase: string, label: string) => {
      await expect(panel.locator('[data-phase]')).toHaveAttribute('data-phase', phase);
      await expect(panel.getByRole('status')).toHaveText(label);
      const progress = panel.getByRole('progressbar', { name: 'Подготовка ИИ-отчёта' });
      await expect(progress).toBeVisible();
      await expect(progress).not.toHaveAttribute('value');
      await expect(progress).not.toHaveAttribute('aria-valuenow');
      await expect(panel).not.toContainText(/\d+\s*%/);
      await expect(panel.getByText('ИИ-разбор готов')).toHaveCount(0);
      await expect(panel.getByText(summaryReply.hypotheses[0].text)).toHaveCount(0);
    };
    await assertPhase('context', 'Проверяем доступность разбора');
    const summarySkeleton = panel.locator('[data-summary-loading]');
    await expect(summarySkeleton).toBeVisible();
    await expect(summarySkeleton.locator('span').first()).toHaveCSS('height', '16px');
    await expect(errorToast).toHaveCount(0);
    expect(posts).toBe(0);
    initial.release();
    await assertPhase('recovery', 'Ищем сохранённый разбор');
    expect(posts).toBe(0);
    recovery.release();
    await assertPhase('generation', 'Модель готовит рекомендации');
    expect(posts).toBe(1);
    const readsDuringGeneration = contextReads;
    await coverageTab.click();
    await expect(coverageTab).toHaveAttribute('aria-selected', 'true');
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Отменить ожидание', exact: true })).toHaveCount(0);
    await summaryTab.click();
    await assertPhase('generation', 'Модель готовит рекомендации');
    expect(contextReads).toBe(readsDuringGeneration);
    expect(posts).toBe(1);
    await page.screenshot({ path: testInfo.outputPath(`summary-generation-${width}.png`), fullPage: true });
    generation[0].release();
    const failure = capacityFailure
      ? 'Хранилище ИИ-разборов заполнено. Обратитесь к оператору.'
      : 'Ответ ИИ не прошёл проверку.';
    await expect(errorToast).toHaveText(failure);
    await expect(panel).not.toContainText(failure);
    await expect(page.locator('body')).not.toContainText('private-provider-detail');
    await expect(panel.getByText('ИИ-разбор готов')).toHaveCount(0);
    await expect(panel.getByRole('progressbar')).toHaveCount(0);
    const retry = page.getByRole('button', { name: 'Создать ИИ-разбор', exact: true });
    await findingsTab.click();
    await expect(retry).toHaveCount(0);
    const secretResults = page.getByRole('region', { name: 'Возможные секреты', exact: true });
    await secretResults.getByText('Подробности · правило и место находки', { exact: true }).click();
    await expect(secretResults.getByText('ID: secret-0-0', { exact: true })).toBeVisible();
    await summaryTab.click();
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
    });

    if (capacityFailure) {
      await expect(retry).toBeHidden();
      const details = panel.locator('details.scan-summary-panel__diagnostics');
      await expect(details).not.toHaveAttribute('open', '');
      await details.locator('summary').click();
      await expect(retry).toHaveCount(0);
      await expect(details).toContainText('Запрос уже мог быть обработан.');
      await details.locator('summary').click();
      await panel.getByRole('button', { name: 'Проверить сохранённый разбор' }).click();
      await expect(summarySkeleton).toBeVisible();
      await expect(errorToast).toHaveCount(0);
      await expect.poll(() => summaryReads).toBe(2);
      expect(posts).toBe(1);
      savedCheck.release();
      await expect(panel.getByText(/Сохранённого ИИ-разбора пока нет/)).toBeVisible();
      await expect(panel.getByRole('button', { name: 'Проверить сохранённый разбор' })).toHaveCount(0);
      await panel.getByRole('button', { name: 'Создать ИИ-разбор', exact: true }).click();
    } else {
      await expect(retry).toBeEnabled();
      await expect(retry).toHaveAccessibleDescription(/может отправить новый запрос/);
      await expect(panel.getByRole('button', { name: 'Проверить сохранённый разбор' })).toHaveCount(0);
      expect(posts).toBe(1);
      await page.screenshot({ path: testInfo.outputPath(`summary-failure-${width}.png`), fullPage: true });
      await retry.click();
    }

    await assertPhase('generation', 'Модель готовит рекомендации');
    expect(posts).toBe(2);
    generation[1].release();
    await assertPhase('verification', 'Проверяем источники');
    await expect.poll(() => sourceReads).toBe(1);
    await page.screenshot({ path: testInfo.outputPath(`summary-verification-${width}.png`), fullPage: true });
    verification.release();
    await expect(panel.getByRole('status')).toHaveText('ИИ-разбор готов');
    await panel.getByRole('link', { name: 'К абзацу 1', exact: true }).click();
    await expect(panel.getByRole('heading', { name: '01 Абзац объяснения', exact: true })).toBeFocused();
    await expect(summaryTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(`${reportPath}#scan-summary-paragraph-1`);
    await expect(page.locator('#scan-summary-paragraph-1')).toBeFocused();
    await expect(panel.getByText(summaryReply.hypotheses[0].text)).toBeVisible();
    await expect(panel.getByRole('progressbar')).toHaveCount(0);
    expect(posts).toBe(2);
    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`summary-ready-${width}.png`), fullPage: true });
  });
}

for (const action of ['keep', 'move', 'terminal'] as const) {
  test(`current discovery Chromium guarded pagination focus: ${action}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    const viteHost = new URL(baseURL!).host;
    let interacting = false;
    // Allow Vite's startup reloads, but don't let other workers' lazy routes erase in-progress input.
    await page.routeWebSocket(
      (url) => url.host === viteHost && url.pathname === '/' && url.searchParams.has('token'),
      (socket) => {
        const vite = socket.connectToServer();
        vite.onMessage((message) => {
          if (interacting && typeof message === 'string' && JSON.parse(message).type === 'full-reload') {
            return;
          }

          socket.send(message);
        });
      },
    );
    let release!: () => void;
    const pendingPage = new Promise<void>((resolve) => {
      release = resolve;
    });
    const cursors: string[] = [];
    const policy = {
      pageSize: 12,
      maxPages: 5,
      maxCandidates: 60,
      maxActivePerProcess: 8,
      maxActivePerSubject: 2,
      maxRequestsPerSubject: 30,
      rateWindowMs: 60000,
      maxSessions: 1024,
      maxRateEntries: 1024,
      scope: 'process-local',
    };
    const repository = {
      label: 'Alpine',
      reference: 'registry-1.docker.io/library/alpine:latest',
      scannable: false,
      eligibility: 'unsupported',
      reason: 'Repository only',
      kind: 'repository',
      tagConfirmed: false,
      checks: { secret: false, sbom: false, vuln: 'unsupported' },
    };
    const candidate = (index: number) => ({
      label: `Alpine · proof-${index}`,
      reference: `registry-1.docker.io/library/alpine:proof-${index}`,
      scannable: true,
      eligibility: 'alpine-only',
      reason: 'Synthetic tag only',
      kind: 'tag',
      tagConfirmed: true,
      checks: { secret: true, sbom: true, vuln: 'conditional' },
    });
    const unexpected: string[] = [];
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());

      if (url.origin !== baseURL) {
        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      const json = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

      if (url.pathname === '/api/v1/auth/me') {
        return json({ id: 'discovery-proof', email: 'proof@example.invalid' });
      }

      if (
        url.pathname === '/api/v1/browser/scans/images/eligibility' &&
        route.request().method() === 'POST'
      ) {
        return json({
          imageReference: route.request().postDataJSON().imageReference,
          eligible: false,
          eligibility: 'unsupported',
          allowedCheckSets: [],
          reason: 'UNSUPPORTED_SCAN',
        });
      }

      if (url.pathname !== '/api/v1/browser/scans/images' || route.request().method() !== 'GET') {
        unexpected.push(`${route.request().method()} ${url.pathname}`);

        return route.abort();
      }

      if (!url.searchParams.has('repository')) {
        expect(url.searchParams.get('q')).toBe('alpine');

        return json({
          items: [repository],
          loaded: 1,
          pages: 1,
          nextCursor: null,
          state: 'terminal',
          policy,
        });
      }

      expect(url.searchParams.get('repository')).toBe('library/alpine');
      expect(url.searchParams.get('q')).toBe('');
      const cursor = url.searchParams.get('cursor');
      const second = cursor !== null;

      if (second) {
        expect(cursor).toBe('a'.repeat(48));
        cursors.push(cursor);
        await pendingPage;
      }

      const terminal = second && action === 'terminal';

      return json({
        items: [candidate(second ? 2 : 1)],
        loaded: second ? 2 : 1,
        pages: second ? 2 : 1,
        nextCursor: terminal ? null : (second ? 'b' : 'a').repeat(48),
        state: terminal ? 'terminal' : 'more-available',
        policy,
      });
    });
    await page.goto('/scans/new');
    const repositorySearch = page.getByRole('combobox', { name: 'Репозиторий Docker Hub', exact: true });
    await expect(repositorySearch).toBeEditable();
    interacting = true;
    await repositorySearch.fill('alpine');
    const repositoryOption = page.getByRole('option', { name: 'library/alpine', exact: true });
    await expect(repositoryOption).toBeVisible();
    await expect(repositorySearch).toHaveValue('alpine');
    await repositoryOption.click();
    const search = page.getByRole('combobox', { name: 'Версия образа (тег)', exact: true });
    const selected = page.getByRole('option', { name: 'proof-1', exact: true });
    await selected.click();
    await expect(search).toHaveValue('proof-1');
    await expect(search).toBeFocused();
    const more = page.getByRole('button', { name: 'Показать ещё' });
    await more.focus();
    try {
      await page.keyboard.press('Enter');
      await expect(more).toHaveAttribute('aria-disabled', 'true');
      await expect(more).toHaveJSProperty('disabled', false);
      await expect(more).toBeFocused();
      await expect.poll(() => cursors.length).toBe(1);
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');

      if (action === 'move') {
        await search.focus();
      }
    } finally {
      release();
    }
    await expect(page.getByRole('option', { name: 'proof-2', exact: true })).toBeVisible();
    await expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(cursors).toEqual(['a'.repeat(48)]);

    if (action === 'keep') {
      await expect(more).toBeFocused();
    } else if (action === 'move') {
      await expect(search).toBeFocused();
    } else {
      await expect(more).toHaveCount(0);
      await expect(search).toBeFocused();
    }

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    expect(unexpected).toEqual([]);
  });
}
