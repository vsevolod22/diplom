import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  checkedAt,
  scanId,
  sbomRows,
  sbomWire,
  secretRows,
  secretWire,
  status,
  vulnRows,
  vulnWire,
} from '../tests-vite/ui/scans/reportViewSynthetic';

const reportPath = `/scans/${scanId}`;
const apiPath = `/api/v1/browser${reportPath}`;
const node = { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' } as const;
const os = { outcome: 'checked' } as const;
const packages = sbomRows.map((item, index) => ({ ...item, version: index === 7 ? '2.1-r7' : item.version }));
const severities = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

async function mockReport(page: Page, baseURL: string | undefined, partial = false) {
  if (baseURL !== 'http://127.0.0.1:4317') {
    throw new Error('Requires the isolated ordinary-report fixture');
  }

  const requests: URL[] = [];
  const blocked: string[] = [];
  const errors: string[] = [];
  let failNextVulnPage = true;
  let pendingVulnRead: Promise<void> | undefined;
  function holdNextVulnRead() {
    const gate = Promise.withResolvers<void>();
    pendingVulnRead = gate.promise;

    return gate.resolve;
  }

  page.on('pageerror', (error) => errors.push(error.message));
  await page.routeWebSocket('**/*', (socket) => socket.close());
  await page.route('**/*', async (route) => {
    const { pathname, origin, searchParams: params } = new URL(route.request().url());
    const get = (json: unknown, code = 200) => route.fulfill({ json, status: code });

    if (origin !== baseURL || route.request().method() !== 'GET') {
      blocked.push(`${route.request().method()} ${origin === baseURL ? pathname : 'off-origin'}`);

      return route.abort();
    }

    if (!pathname.startsWith('/api/')) {
      return route.continue();
    }

    const owner = { id: 'ordinary-report-fixture', email: 'report@example.invalid' };

    if (pathname === '/api/v1/auth/me') {
      return get(owner);
    }

    if (pathname === '/api/v1/auth/report-preferences') {
      return get({ subject: owner.id, language: 'original', autoSummary: false, revision: null });
    }

    if (pathname === apiPath) {
      const checks = status.perCheck!;

      return get({
        ...status,
        result: null,
        state: partial ? 'partial' : status.state,
        perCheck: partial
          ? {
              vuln: { check: 'vuln', outcome: 'failed', coverage: 'image', errorCode: 'SCAN_FAILED' },
              secret: { ...checks.secret, findingCount: 0 },
              sbom: null,
            }
          : {
              ...checks,
              vuln: {
                ...checks.vuln,
                os,
                node,
                scannerVersion: '0.69.3',
                checksVersion: 'synthetic',
                errorCode: null,
                checkedAt,
              },
            },
      });
    }

    if (pathname.startsWith(`${apiPath}/llm/`)) {
      return get({ errorCode: 'LLM_DISABLED' }, 503);
    }

    if (![`${apiPath}/vuln`, `${apiPath}/sbom`, `${apiPath}/results`].includes(pathname)) {
      blocked.push(pathname);

      return route.abort();
    }

    requests.push(new URL(route.request().url()));
    const limit = Number(params.get('limit'));
    const cursor = params.get('cursor');
    const offset = cursor ? (JSON.parse(Buffer.from(cursor, 'base64url').toString()).o as number) : 0;
    const pageMeta = (totalCount: number | null, matchedCount: number | null, returnedCount = 0) => ({
      version: 1,
      limit,
      offset,
      returnedCount,
      totalCount,
      matchedCount,
      sort: params.get('sort'),
    });
    const next = (matches: unknown[]) =>
      offset + limit < matches.length
        ? Buffer.from(
            JSON.stringify({ v: 1, q: 'b'.repeat(64), r: 'c'.repeat(64), o: offset + limit }),
          ).toString('base64url')
        : null;

    if (pathname.endsWith('/vuln')) {
      const gate = pendingVulnRead;
      pendingVulnRead = undefined;

      if (gate) {
        await gate;
      }

      const severity = params.has('severity')
        ? severities.filter((value) => params.get('severity')?.split(',').includes(value))
        : null;

      if (partial) {
        return get({
          outcome: 'failed',
          coverage: 'image',
          errorCode: 'SCAN_FAILED',
          reason: 'DB_UNAVAILABLE',
          findings: [],
          nextCursor: null,
          page: { ...pageMeta(null, null), filters: { severity } },
        });
      }

      if (offset > 0 && failNextVulnPage) {
        failNextVulnPage = false;

        return get({ errorCode: 'SCAN_UNAVAILABLE' }, 503);
      }

      const matches = vulnRows.filter((item) => !severity || severity.includes(item.severity));
      const rows = matches.slice(offset, offset + limit);

      return get(
        vulnWire({
          os,
          node,
          scannerVersion: '0.69.3',
          findings: rows,
          nextCursor: next(matches),
          page: {
            ...pageMeta(vulnRows.length, matches.length, rows.length),
            filters: { severity },
          },
        }),
      );
    }

    if (pathname.endsWith('/sbom')) {
      const name = params.get('name');
      const ecosystem = params.get('ecosystem');
      const matches = packages.filter(
        (item) => (!name || item.name.includes(name)) && (!ecosystem || item.ecosystem === ecosystem),
      );
      const rows = matches.slice(offset, offset + limit);

      return get(
        sbomWire({
          components: rows,
          nextCursor: next(matches),
          page: {
            ...pageMeta(packages.length, matches.length, rows.length),
            filters: { ecosystem, name },
          },
        }),
      );
    }

    const ruleId = params.get('ruleId');
    const linePresence = params.get('linePresence');
    const secrets = partial ? [] : secretRows;
    const matches = secrets.filter(
      (item) =>
        (!ruleId || item.ruleId === ruleId) &&
        (!linePresence || (item.line !== null) === (linePresence === 'known')),
    );
    const rows = matches.slice(offset, offset + limit);

    return get(
      secretWire({
        coverage: { ...status.perCheck!.secret, findingCount: secrets.length },
        findings: rows,
        nextCursor: next(matches),
        page: {
          ...pageMeta(secrets.length, matches.length, rows.length),
          filters: { ruleId, linePresence },
        },
      }),
    );
  });
  await page.goto(reportPath);

  return { requests, blocked, errors, holdNextVulnRead };
}

const findingsPanel = (page: Page) =>
  page.getByRole('tabpanel', { name: 'Находки и исправления', exact: true });
const vulnSection = (findings: Locator) =>
  findings.getByRole('region', { name: 'Результаты Уязвимости', exact: true });
const secretSection = (findings: Locator) =>
  findings.getByRole('region', { name: 'Возможные секреты', exact: true });
const sbomSection = (findings: Locator) => findings.getByRole('group', { name: 'Пакеты SBOM', exact: true });
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
const openFilters = (section: Locator) => section.getByText(/^Фильтры и сортировка ·/).click();

for (const width of [320, 375, 1280]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: width < 600 });

    test('keeps category visibility, matched counts and pager failures separate', async ({
      page,
      baseURL,
    }) => {
      const { blocked, errors, holdNextVulnRead } = await mockReport(page, baseURL);
      const findings = findingsPanel(page);
      const vuln = vulnSection(findings);
      const secret = secretSection(findings);
      const overview = page.locator('.scan-report-overview');
      const pager = vuln.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' });
      await expect(vuln.getByText('Строки 1–7')).toBeVisible();
      const advance = pager.getByRole('button', { name: 'Следующая страница' });
      await advance.click();
      await expect(page.getByText('Уязвимости: Не удалось загрузить страницу.')).toBeVisible();
      await expect(vuln.getByRole('status')).toContainText('Показана предыдущая страница');
      await expect(vuln.getByText(vulnRows[0].cveId, { exact: true })).toBeVisible();
      await expect(vuln.getByText('Строки 1–7')).toBeVisible();
      await advance.click();
      await expect(vuln.getByText('Строки 8–14')).toBeVisible();

      const high = vuln.getByRole('button', { name: 'Высокие и критические' });
      await high.press('Enter');
      await expect(vuln.getByText('Совпадений во всём отчёте Уязвимости: 20')).toBeVisible();
      await expect(vuln.getByText('Полный итог Уязвимости: 30')).toBeVisible();
      await expect(vuln.getByText('Строки 1–7')).toBeVisible();
      await expect(high).toBeFocused();
      await expect(high).toHaveAttribute('aria-pressed', 'true');
      await expect(vuln.getByText(/Отчёт не подтверждает, что таких пакетов в образе нет/)).toBeVisible();
      await expect(overview.getByText('30', { exact: true })).toHaveCount(3);

      const category = findings.getByRole('combobox', { name: 'Показать находки', exact: true });
      const unknown = vuln.getByRole('button', { name: 'Опасность неизвестна' });
      const release = holdNextVulnRead();
      try {
        await unknown.press('Enter');
        await expect(unknown).toBeDisabled();
        await category.focus();
      } finally {
        release();
      }
      await expect(vuln.getByText('По фильтру «Опасность неизвестна» ничего не найдено.')).toBeVisible();
      await expect(category).toBeFocused();
      await expect(pager).toHaveCount(0);

      await category.click();
      await page.getByRole('option', { name: 'Возможные секреты' }).click();
      await expect(vuln).toBeHidden();
      await expect(secret).toBeVisible();
      await expect(sbomSection(findings)).toBeVisible();
      await openFilters(secret);
      const rule = secret.getByRole('textbox', { name: 'Код правила' });
      const rows = secret.locator('.report-v2__secret-findings > li');
      await expect(rows.first()).toBeVisible();
      await rule.fill('NO_MATCH');
      await rule.press('Enter');
      await expect(secret.getByText('Совпадений во всём отчёте Возможные секреты: 0')).toBeVisible();
      await expect(secret.getByText('Полный итог Возможные секреты: 30')).toBeVisible();
      await expect(rows).toHaveCount(0);
      await expect(rule).toBeFocused();
      await noOverflow(page);
      expect(blocked).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('keeps SBOM suggestions next to the input and separate from whole-report search', async ({
      page,
      baseURL,
    }) => {
      const { requests, blocked, errors } = await mockReport(page, baseURL);
      const sbom = sbomSection(findingsPanel(page));
      await sbom.locator(':scope > summary').click();
      await expect(sbom.getByText('Строки 1–25')).toBeVisible();
      await openFilters(sbom);
      const search = sbom.getByRole('combobox', { name: 'Название пакета', exact: true });
      const list = sbom.getByRole('listbox', { name: 'Пакеты на текущей странице' });
      const submit = sbom.getByRole('button', { name: 'Найти пакет' });
      const readCount = () => requests.filter((url) => url.pathname.endsWith('/sbom')).length;
      const before = readCount();
      await search.fill('2.1-r7');
      const option = list.getByRole('option', { name: /package-07 · версия 2.1-r7/ });
      await expect(option).toBeVisible();
      const gap = await search.evaluate((input) => {
        const popup = document.getElementById(input.getAttribute('aria-controls')!);

        return popup!.getBoundingClientRect().top - input.getBoundingClientRect().bottom;
      });
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(12);
      await search.press('ArrowDown');
      await expect(search).toHaveAttribute('aria-activedescendant', (await option.getAttribute('id'))!);
      await search.press('Escape');
      await expect(list).toBeHidden();
      await expect(search).toHaveValue('2.1-r7');
      await search.press('ArrowDown');

      if (width < 600) {
        await option.tap();
      } else {
        await search.press('Enter');
      }

      await expect(search).toHaveValue('package-07');
      await expect(list).toBeHidden();
      await expect(sbom.getByRole('status').filter({ hasText: 'Пакет на текущей странице:' })).toContainText(
        '2.1-r7',
      );
      expect(readCount()).toBe(before);

      await sbom.getByRole('button', { name: 'Далее · Пакеты · сверху' }).click();
      await expect(sbom.getByText('Строки 26–30')).toBeVisible();
      await search.click();
      await expect(sbom.getByText('На текущей странице нет совпадений.')).toBeVisible();
      await submit.click();
      await expect(sbom.getByText('Совпадений во всём отчёте Пакеты: 1')).toBeVisible();
      await expect(sbom.getByText('Полный итог Пакеты: 30')).toBeVisible();
      await expect(sbom.getByText('Страница 1', { exact: true })).toBeVisible();

      await search.click();
      await expect(list).toBeVisible();
      await submit.click();
      await expect.poll(readCount).toBe(before + 3);
      await expect(list).toBeHidden();
      await search.fill('missing-package');
      await search.press('Enter');
      await expect(sbom.getByText('По фильтрам пакеты не найдены.')).toBeVisible();
      await expect(sbom.getByText('Совпадений во всём отчёте Пакеты: 0')).toBeVisible();
      await expect(sbom.getByText('Полный итог Пакеты: 30')).toBeVisible();
      await noOverflow(page);
      expect(blocked).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('distinguishes failed, unpublished and checked-empty outcomes', async ({ page, baseURL }) => {
      const { blocked, errors, requests } = await mockReport(page, baseURL, true);
      const findings = page.getByRole('region', { name: 'Находки и исправления', exact: true });
      const vuln = vulnSection(findings);
      const secret = secretSection(findings);
      const sbom = sbomSection(findings);
      const overview = page.getByRole('region', { name: 'Итоги проверки', exact: true });
      const result = (label: string) =>
        overview
          .locator('dl > div')
          .filter({ has: page.getByText(label, { exact: true }) })
          .getByRole('definition');
      await expect(vuln.getByRole('status')).toHaveText('Сбой · не проверено');
      await expect(vuln.getByText(/База уязвимостей недоступна/)).toBeVisible();
      await expect(result('Уязвимости пакетов')).toContainText('Не удалось проверить');
      await expect(result('Возможные секреты')).toHaveText('0 находок');
      await expect(secret.getByText('Совпадений во всём отчёте Возможные секреты: 0')).toBeVisible();
      await expect(vuln.getByRole('button', { name: 'Все уровни' })).toHaveCount(0);
      await sbom.locator(':scope > summary').click();
      await expect(sbom.getByText('Состав пакетов пока недоступен.')).toBeVisible();
      await expect(result('Состав образа')).toHaveText('Результат неизвестен');
      await expect(sbom.getByText('Фильтры и сортировка · Пакеты')).toHaveCount(0);
      await overview.getByRole('link', { name: 'Что осталось непроверенным' }).click();
      const coverage = page.getByRole('complementary', { name: 'Границы отчёта', exact: true });
      await expect(coverage.locator('#scan-a1-coverage').locator('..')).toHaveAttribute('open');
      await expect(
        coverage.getByRole('list', { name: 'Проверки без подтверждённого результата' }),
      ).toContainText('Состав пакетов (SBOM)');
      expect(requests.some((url) => url.pathname.endsWith('/sbom'))).toBe(false);
      await noOverflow(page);
      expect(blocked).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}
