import { expect, test, type Locator } from '@playwright/test';

// Synthetic account/data and intercepted API only. No native scanner/provider/auth mutations.
const id = '00000000-0000-4000-8000-000000000044';
const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/library/alpine@${digest}`;
const owner = { id: 'synthetic-friendly-owner', email: 'synthetic@example.invalid' };
const checkedAt = '2026-11-02T00:00:00.000Z';
const secret = {
  check: 'secret',
  coverage: 'image',
  outcome: 'checked',
  scannerVersion: 'synthetic',
  checkedAt,
  findingCount: 2,
  errorCode: null,
};
const sbom = {
  check: 'sbom',
  coverage: 'image',
  outcome: 'checked',
  scannerVersion: 'synthetic',
  checkedAt,
  componentCount: 1,
};
const finding = {
  findingId: 'synthetic-friendly-finding',
  cveId: 'CVE-2026-1000',
  ecosystem: 'apk',
  packageName: 'synthetic-library',
  installedVersion: '1.0',
  fixedVersion: '2.0',
  severity: 'HIGH',
};

const findings = Array.from({ length: 8 }, (_, index) => ({
  ...finding,
  findingId: `${finding.findingId}-${index}`,
  cveId: `CVE-2026-${1000 + index}`,
  packageName: `${finding.packageName}-${index}`,
}));
const vuln = {
  check: 'vuln',
  coverage: 'image',
  outcome: 'checked',
  scannerVersion: 'synthetic',
  checkedAt,
  findingCount: findings.length,
};
const summaryContext = {
  scanId: id,
  digest,
  platform: 'linux/amd64',
  reportVersion: 'b'.repeat(64),
  enabled: true,
  policyVersion: 'c'.repeat(64),
  summaryResultRead: true,
  disclosure: {
    provider: 'OpenAI',
    model: 'gpt-5.4-mini-2026-03-17',
    retention: 'no-training',
    operatorApprovedRouting: true,
    providerComplianceNotProvenByDeclaration: true,
    zeroDataRetentionVerified: false,
    costBasis: 'server-estimated-configured-rates-not-invoice',
    estimatedPrice: { unit: 'microUSD-per-million-tokens', input: 750000, output: 4500000 },
    monetaryLimit: 'capped',
    requestBudgetMicros: 10000,
    userBudgetMicros: 100000,
    scanBudgetMicros: 50000,
    data: 'Sanitized scanner findings, package names, installed and reported fixed versions, and coverage; no raw evidence or credentials.',
  },
};
for (const width of [375, 1280]) {
  test(`friendly mocked report ${width}: honest progress, partial warning, visible why/action, collapsed technical detail`, async ({
    page,
    baseURL,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    let phase: 'running' | 'partial' | 'completed' = 'running';
    let foreignOwner = false;
    const mutations: string[] = [],
      unexpected: string[] = [],
      pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.name));
    await page.routeWebSocket('**/*', (socket) => socket.close());
    await page.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());

      if (url.origin !== baseURL) {
        unexpected.push('external');

        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      if (request.method() !== 'GET') {
        mutations.push(url.pathname.includes('/llm/') ? 'llm-post-denied' : 'mutation-denied');

        return route.abort();
      }

      const json = (value: unknown, status = 200) =>
        route.fulfill({
          status,
          contentType: 'application/json',
          headers: { 'Cache-Control': 'no-store' },
          body: JSON.stringify(value),
        });

      if (url.pathname === '/api/v1/auth/me') {
        return json(foreignOwner ? { ...owner, id: 'synthetic-other-owner' } : owner);
      }

      if (foreignOwner) {
        return json({ errorCode: 'SCAN_UNAVAILABLE' }, 403);
      }

      if (url.pathname === '/api/v1/auth/report-preferences') {
        return json({ subject: owner.id, language: 'original', autoSummary: false, revision: null });
      }

      if (url.pathname === `/api/v1/browser/scans/${id}`) {
        return json({
          scanId: id,
          state: phase,
          digest,
          imageReference: image,
          platform: 'linux/amd64',
          checks: ['secret', 'sbom', 'vuln'],
          result: null,
          perCheck:
            phase === 'running'
              ? { secret: null, sbom: null, vuln: null }
              : phase === 'partial'
                ? {
                    secret,
                    sbom: null,
                    vuln: { check: 'vuln', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_FAILED' },
                  }
                : { secret, sbom, vuln },
        });
      }

      if (url.pathname.endsWith('/events')) {
        return route.abort();
      }

      if (url.pathname.endsWith('/llm/context')) {
        return json(summaryContext);
      }

      if (url.pathname.endsWith('/llm/summary')) {
        return json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
      }

      if (url.pathname.includes('/llm/')) {
        return json({ errorCode: 'LLM_UNAVAILABLE' }, 503);
      }

      const kind = url.pathname.split('/').at(-1);
      const limit = Number(url.searchParams.get('limit') ?? 25);
      const sort = url.searchParams.get('sort');
      const cursor = url.searchParams.get('cursor');
      const offset = cursor ? (JSON.parse(Buffer.from(cursor, 'base64url').toString()).o as number) : 0;
      const pageMeta = (total: number, count: number, filters: object) => ({
        version: 1,
        limit,
        offset,
        returnedCount: count,
        totalCount: total,
        matchedCount: total,
        sort,
        filters,
      });

      if (kind === 'results') {
        return json({
          findings: [0, 1].map((index) => ({
            findingId: `synthetic-secret-${index}`,
            ruleId: 'SYNTHETIC_RULE',
            line: index + 1,
            evidenceRef: `redacted:${index}`,
          })),
          nextCursor: null,
          coverage: secret,
          page: pageMeta(2, 2, { ruleId: null, linePresence: null }),
        });
      }

      if (kind === 'sbom' || kind === 'vuln') {
        if (phase !== 'completed') {
          return json({ errorCode: 'SCAN_UNAVAILABLE' }, 503);
        }

        const nextCursor =
          kind === 'vuln' && offset + limit < findings.length
            ? Buffer.from(
                JSON.stringify({ v: 1, q: 'b'.repeat(64), r: 'c'.repeat(64), o: offset + limit }),
              ).toString('base64url')
            : null;
        const rows = findings.slice(offset, offset + limit);

        return json({
          coverage: 'image',
          image,
          platform: 'linux/amd64',
          outcome: 'checked',
          scannerVersion: 'synthetic',
          checkedAt,
          nextCursor,
          ...(kind === 'sbom'
            ? {
                os: { name: 'alpine', version: '3.21' },
                componentCount: 1,
                components: [{ ecosystem: 'apk', name: 'synthetic-library', version: '1.0' }],
                page: pageMeta(1, 1, { ecosystem: null, name: null }),
              }
            : {
                findingCount: findings.length,
                findings: rows,
                page: pageMeta(findings.length, rows.length, { severity: null }),
              }),
        });
      }

      unexpected.push(`unhandled-api-get ${url.pathname}`);

      return json({ errorCode: 'SYNTHETIC_ROUTE_ONLY' }, 404);
    });
    const progress = () => page.getByRole('group', { name: `Ход сканирования ${id}`, exact: true });
    const keyboardTo = async (locator: Locator) => {
      await expect(locator).toBeVisible();
      for (let index = 0; index < 100; index++) {
        if (await locator.evaluate((element) => element === document.activeElement)) {
          return;
        }

        await page.keyboard.press('Tab');
      }
      throw new Error('Synthetic control not keyboard reachable');
    };
    const noOverflow = async () => {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    };
    await page.goto(`/scans/${id}`);
    await expect(progress()).toBeVisible();
    await expect(progress().getByRole('progressbar')).not.toHaveAttribute('value');
    await expect(progress()).not.toContainText(/≈\d+%|100%/);
    await noOverflow();

    phase = 'partial';
    await page.reload();
    const terminalSummary = page.locator('summary').filter({ hasText: /^Ход проверки$/ });
    const overview = page.getByRole('region', { name: 'Итоги проверки', exact: true });
    await expect(overview.getByText(/Не удалось проверить/)).toBeVisible();
    await expect(overview.getByRole('link', { name: 'Что осталось непроверенным' })).toBeVisible();
    await expect(terminalSummary.locator('..')).not.toHaveAttribute('open');
    await terminalSummary.click();
    await expect(progress()).toHaveAttribute('data-state', 'partial');
    await expect(progress()).not.toContainText('100%');
    await terminalSummary.click();
    await expect(terminalSummary.locator('..')).not.toHaveAttribute('open');
    await noOverflow();

    phase = 'completed';
    await page.reload();
    await expect(terminalSummary.locator('..')).not.toHaveAttribute('open');
    const vulnCount = overview
      .locator('dl > div')
      .filter({ has: page.getByText('Уязвимости пакетов', { exact: true }) });
    await expect(vulnCount).toContainText(`${findings.length} находок`);
    await expect(
      overview.locator('dl > div').filter({ has: page.getByText('Возможные секреты', { exact: true }) }),
    ).toContainText('2 находки');
    const fold = await overview.evaluate((element) => {
      // A reload can restore the scroll position left by the partial progress disclosure.
      for (let container = element.parentElement; container; container = container.parentElement) {
        if (container.scrollTop) {
          container.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      const heading = element.querySelector('h2')!.getBoundingClientRect();
      const counts = element.querySelector('dl')!.getBoundingClientRect();

      return {
        viewportHeight: innerHeight,
        headingTop: Math.round(heading.top),
        countsTop: Math.round(counts.top),
        countsBottom: Math.round(counts.bottom),
      };
    });
    const screenshotPath = testInfo.outputPath(`synthetic-report-${width}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    console.log(JSON.stringify({ fixture: 'synthetic-not-native', viewport: width, fold, screenshotPath }));
    expect
      .soft(
        Math.min(fold.headingTop, fold.countsTop),
        'The heading and counts must not be scrolled offscreen',
      )
      .toBeGreaterThanOrEqual(0);
    expect
      .soft(fold.headingTop, 'Useful outcome heading must be on the first screen')
      .toBeLessThan(fold.viewportHeight);
    expect
      .soft(
        fold.countsBottom,
        'Whole-report known/unknown counts must be above the fold, not below the terminal progress wall',
      )
      .toBeLessThanOrEqual(fold.viewportHeight);

    await terminalSummary.click();
    await expect(progress()).toHaveAttribute('data-state', 'completed');
    await expect(progress()).toContainText('100%');
    await terminalSummary.click();
    await expect(terminalSummary.locator('..')).not.toHaveAttribute('open');
    const mainText = await page.getByRole('main').innerText();
    for (const technical of [id, digest, findings[0].findingId]) {
      expect(mainText).not.toContain(technical);
    }
    await expect(overview).not.toContainText(findings[0].cveId);

    const findingsPanel = page.getByRole('tabpanel', { name: 'Находки и исправления', exact: true });
    const secretsRegion = findingsPanel.getByRole('region', { name: 'Возможные секреты', exact: true });
    const vulnerabilities = findingsPanel.getByRole('region', { name: 'Результаты Уязвимости', exact: true });
    await overview.getByRole('link', { name: 'Посмотреть возможные секреты', exact: true }).click();
    await expect(secretsRegion).toBeVisible();
    await expect(vulnerabilities).toBeHidden();
    await overview.getByRole('link', { name: 'Открыть пакеты и исправления', exact: true }).click();
    await expect(vulnerabilities).toBeVisible();
    await expect(secretsRegion).toBeHidden();

    const row = vulnerabilities.locator('.scan-vuln-row').first();
    await expect(row).toBeVisible();
    await expect(row.getByText(/Оценка в отчёте: высокая/i)).toBeVisible();
    await expect(row.getByText(/Описание причины не сохранено/)).toBeVisible();
    await expect(
      row.getByText(/обновите|обновить|проверьте|замените|пересоберите|сверьте/i).first(),
    ).toBeVisible();
    await expect(row.locator('details[open]')).toHaveCount(0);
    await expect(row).not.toContainText(findings[0].findingId);
    const details = page.getByRole('dialog', { name: `Подробности находки · ${findings[0].packageName}` });
    await expect(details).toBeHidden();
    await row.getByRole('button', { name: 'Подробности находки' }).click();
    await expect(details.getByText(`ID находки: ${findings[0].findingId}`, { exact: true })).toBeVisible();
    await details.getByRole('button', { name: 'Закрыть' }).click();
    await expect(details).toBeHidden();
    await noOverflow();

    const filterSummary = vulnerabilities.getByText('Фильтры и сортировка · Уязвимости', { exact: true });
    await expect(filterSummary.locator('..')).not.toHaveAttribute('open');
    await filterSummary.click();
    await expect(vulnerabilities.locator('.scan-vuln-row')).toHaveCount(7);
    const nextPage = vulnerabilities
      .getByRole('navigation', { name: 'Пагинация Уязвимости · сверху', exact: true })
      .getByRole('button', { name: 'Следующая страница', exact: true });
    await keyboardTo(nextPage);
    await nextPage.press('Enter');
    await expect(vulnerabilities.locator('.scan-vuln-row')).toHaveCount(1);
    await expect(vulnerabilities.getByText('Страница 2', { exact: true })).toBeVisible();
    await expect(vulnCount).toContainText(`${findings.length} находок`);
    const sort = vulnerabilities.getByRole('combobox', { name: 'Сортировка · Уязвимости', exact: true });
    await keyboardTo(sort);
    const sortHandle = await sort.elementHandle();
    await sort.press('Enter');
    await page.getByRole('option', { name: 'Сначала низкие', exact: true }).click();
    await expect(sort).toHaveText('Сначала низкие');
    await expect(vulnerabilities.getByText('Страница 1', { exact: true })).toBeVisible();
    await expect(sort).toBeFocused();
    expect(await sort.evaluate((element, previous) => element === previous, sortHandle)).toBe(true);

    const ai = page.getByRole('tabpanel', { name: 'Объяснение ИИ', exact: true });
    await expect(ai).toBeHidden();
    await overview.getByRole('link', { name: 'Что осталось непроверенным', exact: true }).click();
    const coverage = page.getByRole('tabpanel', { name: 'Что проверено', exact: true });
    const coverageDetails = coverage.locator('#scan-a1-coverage').locator('..');
    await expect(coverageDetails).toHaveAttribute('open');
    await coverageDetails.locator(':scope > summary').click();

    await page
      .getByRole('tablist', { name: 'Разделы отчёта', exact: true })
      .getByRole('tab', { name: 'Объяснение ИИ', exact: true })
      .click();
    await expect(ai).toBeVisible();
    await expect(ai.getByRole('status')).toContainText('Сохранённого ИИ-разбора пока нет.');
    const consentName = 'Включить авторазбор OpenAI';
    const consent = ai.getByRole('button', { name: consentName, exact: true });
    const consentHelp = 'Платный запрос в OpenAI. Авторазбор применяется и к новым проверкам.';
    await expect(consent).toBeVisible();
    await expect(consent).toBeEnabled();
    await expect(ai.getByText(consentHelp)).toBeVisible();
    await ai.getByRole('button', { name: 'Условия запроса' }).click();
    const terms = page.getByRole('dialog', { name: 'Условия платного запроса · OpenAI' });
    await expect(terms.getByText('Расходы — оценка, не счёт.')).toBeVisible();
    await expect(
      terms.getByText(/Согласие действует только для указанных провайдера и версии условий/),
    ).toBeVisible();
    await terms.getByRole('button', { name: 'Закрыть' }).click();
    await keyboardTo(consent);
    await expect(consent).toBeFocused();
    await expect(consent).toHaveAccessibleDescription(consentHelp);
    await noOverflow();
    expect(mutations).toEqual([]);
    expect(unexpected).toEqual([]);
    expect(pageErrors).toEqual([]);
    foreignOwner = true;
    await page.reload();
    await expect(page.getByText('Не удалось загрузить отчёт.', { exact: true })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(findings[0].packageName);
    await expect(page.locator('.scan-report-overview')).toHaveCount(0);
    await expect(page.locator('.scan-vuln-row')).toHaveCount(0);
    await expect(page.getByRole('button', { name: consentName, exact: true })).toHaveCount(0);
    expect(mutations).toEqual([]);
    expect(unexpected).toEqual([]);
    expect(pageErrors).toEqual([]);
    console.log(
      JSON.stringify({
        fixture: 'synthetic-not-native',
        viewport: width,
        overflow: 0,
        phases: ['running', 'partial', 'completed'],
        mutations: 0,
        privateScreenshots: false,
      }),
    );
  });
}
