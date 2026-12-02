import { expect, test as base, type Page } from '@playwright/test';
import { REPORT_AUTOMATION_REVISION } from '../src/shared/api/preferences/reportPreferences';
import {
  meta,
  scanId,
  secretWire,
  status,
  vulnRows,
  vulnWire,
} from '../tests-vite/ui/scans/reportViewSynthetic';

const reportPath = `/scans/${scanId}`;
const apiPath = `/api/v1/browser${reportPath}`;
const binding = { scanId, digest: status.digest, platform: status.platform, reportVersion: 'b'.repeat(64) };
const owner = { id: 'report-tabs-fixture', email: 'report-tabs@example.invalid' };
const secret = {
  findingId: 'secret-0-1',
  ruleId: 'rule-0000000000000000',
  line: 1,
  evidenceRef: 'result-0-secret-1',
};
const secretCoverage = { ...status.perCheck!.secret, findingCount: 1 };
const summaryText = 'Сверьте синтетическую находку с отчётом.';
const chatText = 'Синтетический сохранённый ответ.';
const turnId = '10000000-0000-4000-8000-000000000003';
const epoch = '10000000-0000-4000-8000-000000000002';
const unavailable = { enabled: false, policyVersion: null, disclosure: null };
const node = { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' };
const os = { outcome: 'checked' };
const scannerVersion = '0.69.3';
const sourceLinkName = 'Открыть раздел «Возможные секреты»';
const originalAdvisory = 'Synthetic package advisory.';
const translationFinding: (typeof vulnRows)[number] = {
  ...vulnRows[0],
  findingId: `vuln-${'d'.repeat(64)}`,
  advisory: {
    schemaVersion: 1,
    state: 'available',
    conflicts: [],
    conflictState: 'none',
    limitations: [],
    references: [],
    assessments: [
      {
        source: 'nvd',
        provenanceRef: `target-${'e'.repeat(64)}`,
        language: 'en',
        title: { state: 'available', value: originalAdvisory, redacted: false },
        description: { state: 'available', value: 'Fixture only.', redacted: false },
        severity: 'CRITICAL',
        fixedVersion: '2.0',
        cvss: null,
      },
    ],
  },
};

const test = base.extend<{ failedCheck: boolean; translationDenied: boolean; reportReads: URL[] }>({
  failedCheck: [false, { option: true }],
  translationDenied: [false, { option: true }],
  reportReads: async ({ context, baseURL, failedCheck, translationDenied }, run) => {
    expect(baseURL).toMatch(/^http:\/\/127\.0\.0\.1:(?:4178|4189)$/);
    const origin = new URL(baseURL ?? '').origin;
    const reads: URL[] = [];
    const blocked: string[] = [];
    const visibleFindings = translationDenied ? [translationFinding, ...vulnRows.slice(1)] : vulnRows;
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const { pathname, searchParams: params } = url;
      const get = (json: unknown, status = 200) => route.fulfill({ json, status });
      const deny = () => {
        blocked.push(`${request.method()} ${url.origin === origin ? pathname : 'off-origin'}`);
        return route.abort();
      };
      if (url.origin !== origin || request.method() !== 'GET') return deny();
      if (!pathname.startsWith('/api/')) return route.continue();
      reads.push(url);
      if (pathname === '/api/v1/auth/me') return get(owner);
      if (pathname === '/api/v1/auth/report-preferences') {
        return get({
          subject: owner.id,
          language: translationDenied ? 'ru' : 'original',
          autoSummary: false,
          revision: translationDenied ? REPORT_AUTOMATION_REVISION : null,
        });
      }
      if (pathname === apiPath) {
        return get({
          ...status,
          result: null,
          state: failedCheck ? 'partial' : 'completed',
          checks: ['secret', 'vuln'],
          perCheck: {
            secret: secretCoverage,
            vuln: failedCheck
              ? { check: 'vuln', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_FAILED' }
              : {
                  ...status.perCheck!.vuln,
                  os,
                  node,
                  scannerVersion,
                  checksVersion: 'synthetic',
                  errorCode: null,
                },
          },
        });
      }
      const limit = Number(params.get('limit'));
      if (pathname === `${apiPath}/vuln`) {
        if (params.get('view') !== 'report-v1') {
          return get(
            vulnWire({ findings: visibleFindings, nextCursor: null, page: undefined, os, node, scannerVersion }),
          );
        }
        const cursor = params.get('cursor');
        const offset = cursor ? (JSON.parse(Buffer.from(cursor, 'base64url').toString()).o as number) : 0;
        if (failedCheck) {
          return get({
            outcome: 'failed',
            coverage: 'image',
            errorCode: 'SCAN_FAILED',
            reason: 'DB_UNAVAILABLE',
            findings: [],
            nextCursor: null,
            page: meta({ limit, returnedCount: 0, totalCount: null, matchedCount: null }),
          });
        }
        const findings = visibleFindings.slice(offset, offset + limit);
        const nextCursor =
          offset + limit < visibleFindings.length
            ? Buffer.from(
                JSON.stringify({ v: 1, q: 'b'.repeat(64), r: 'c'.repeat(64), o: offset + limit }),
              ).toString('base64url')
            : null;
        return get(
          vulnWire({
            os,
            node,
            scannerVersion,
            findings,
            nextCursor,
            page: meta({ limit, offset, returnedCount: findings.length }),
          }),
        );
      }
      if (pathname === `${apiPath}/results`) {
        return get(
          secretWire({
            findings: [secret],
            coverage: secretCoverage,
            nextCursor: null,
            page:
              params.get('view') === 'report-v1'
                ? {
                    ...meta({ limit, returnedCount: 1, totalCount: 1, matchedCount: 1 }),
                    sort: 'ruleId:asc',
                    filters: { ruleId: null, linePresence: null },
                  }
                : undefined,
          }),
        );
      }
      const translationApi = `${apiPath}/llm/translation`;
      if (translationDenied && (pathname === `${translationApi}/context` || pathname === `${translationApi}/readiness`)) {
        return get({}, 403);
      }
      if (pathname === `${apiPath}/llm/context`)
        return get({ ...binding, ...unavailable, summaryResultRead: true });
      if (pathname === `${apiPath}/llm/summary`) {
        return get({
          ...binding,
          hypotheses: [{ kind: 'hypothesis', text: summaryText, citations: [secret.findingId] }],
          scannerFacts: [{ check: 'secret', findingId: secret.findingId, severity: 'UNKNOWN' }],
        });
      }
      if (pathname === `${apiPath}/llm/chat/context`) {
        return get({
          ...binding,
          ...unavailable,
          epoch,
          revision: 2,
          pending: false,
          deliveryMode: 'completed-response',
          limits: { questionBytes: 2048, bodyBytes: 8192 },
        });
      }
      if (pathname === `${apiPath}/llm/chat/usage`) {
        return get({ ...binding, available: false, admission: { status: 'unavailable' } });
      }
      if (pathname === `${apiPath}/llm/history`) {
        return get({
          ...binding,
          epoch,
          revision: 2,
          pending: null,
          decisions: [],
          retention:
            'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
          turns: [
            {
              id: turnId,
              mutationId: turnId,
              state: 'completed',
              createdAt: 0,
              question: 'Как проверить синтетическую находку?',
              report: binding,
              reply: {
                ...binding,
                kind: 'hypothesis',
                text: chatText,
                sources: [{ ...binding, finding: { ...secret, check: 'secret', severity: 'UNKNOWN' } }],
              },
            },
          ],
        });
      }
      return deny();
    });
    await run(reads);
    expect(blocked, 'no mutations, provider requests, or unstubbed API calls').toEqual([]);
  },
});

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const findingsTab = (page: Page) => tab(page, 'Находки и исправления');
const coverageTab = (page: Page) => tab(page, 'Что проверено');
const summaryTab = (page: Page) => tab(page, 'Объяснение ИИ');
const chatDialog = (page: Page) => page.getByRole('dialog', { name: 'Ассистент отчёта' });

for (const width of [320, 1280]) {
  test(`accessible tabs keep pagination, summary, and chat mounted at ${width}px`, async ({
    page,
    reportReads,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(reportPath);
    const tabs = page.getByRole('tablist', { name: 'Разделы отчёта' });
    const findings = findingsTab(page);
    const coverage = coverageTab(page);
    const summary = summaryTab(page);
    await expect(tabs.getByRole('tab')).toHaveCount(3);
    await expect(findings).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
    const panel = page.getByRole('tabpanel', { name: 'Находки и исправления' });
    expect(await panel.getAttribute('id')).toBe(await findings.getAttribute('aria-controls'));
    expect(await panel.getAttribute('aria-labelledby')).toBe(await findings.getAttribute('id'));
    await expect(page.locator('#scan-a1-ai')).toBeHidden();
    await expect(page.locator('#scan-a1-coverage')).toBeHidden();

    await findings.focus();
    await page.keyboard.press('ArrowRight');
    await expect(coverage).toBeFocused();
    await expect(findings).toHaveAttribute('aria-selected', 'true');
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(findings).toHaveCSS('text-decoration-line', 'underline');
    await expect(coverage).not.toHaveCSS('text-decoration-line', 'underline');
    await page.keyboard.press('Enter');
    await expect(coverage).toHaveAttribute('aria-selected', 'true');
    await expect(coverage).toHaveCSS('text-decoration-line', 'underline');
    await page.emulateMedia({ forcedColors: 'none' });
    await expect(coverage).toBeFocused();
    await expect(page.getByRole('tabpanel', { name: 'Что проверено' })).toContainText('Не поддерживается');
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
    await page.goBack();
    await expect(findings).toHaveAttribute('aria-selected', 'true');

    const pager = panel.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' });
    await expect(panel.getByText('Строки 1–7')).toBeVisible();
    await pager.getByRole('button', { name: 'Следующая страница' }).click();
    await expect(panel.getByText('Строки 8–14')).toBeVisible();
    await summary.click();
    await page.getByText('Прочитать объяснение и проверить его источники', { exact: true }).click();
    await expect(page.getByText(summaryText, { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Задать вопрос' }).click();
    await expect(chatDialog(page).getByText(chatText)).toBeVisible();
    await chatDialog(page).getByRole('button', { name: 'Свернуть чат' }).click();
    await expect(page.getByRole('link', { name: 'Задать вопрос' })).toBeFocused();
    const before = reportReads.map(String);

    await coverage.click();
    await expect(panel).toBeHidden();
    await findings.click();
    await expect(panel.getByText('Строки 8–14')).toBeVisible();
    await summary.click();
    await expect(page.getByText(summaryText, { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Задать вопрос' }).click();
    await expect(chatDialog(page).getByText(chatText)).toBeVisible();
    await chatDialog(page).getByRole('button', { name: 'Свернуть чат' }).click();
    expect(reportReads.map(String)).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('initial deep links, overview links, and Back/Forward reveal and focus the correct anchors', async ({
  page,
  reportReads,
}) => {
  await page.goto(`${reportPath}?fixture=1#scan-a1-coverage`);
  const coverage = page.locator('#scan-a1-coverage');
  const vuln = page.locator('#scan-report-vulnerabilities-heading');
  await expect(coverageTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(coverage).toBeFocused();
  await expect(coverage).toBeInViewport();
  await coverage.click();
  await expect(coverage.locator('..')).not.toHaveAttribute('open');
  await page.getByRole('link', { name: 'Открыть пакеты и исправления' }).click();
  await expect(page).toHaveURL(`${reportPath}?fixture=1#scan-report-vulnerabilities`);
  await expect(vuln).toBeFocused();
  await expect(vuln).toBeInViewport();
  await expect(page.locator('#scan-report-secrets-heading')).toBeHidden();
  await page.goBack();
  await expect(coverageTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(coverage).toBeFocused();
  await expect(coverage.locator('..')).toHaveAttribute('open', '');
  await page.goForward();
  await expect(vuln).toBeFocused();
  await page.getByRole('combobox', { name: 'Показать находки' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(coverage).toBeFocused();

  const details = coverage.locator('..');
  await coverage.click();
  await expect(details).toHaveJSProperty('open', false);
  const closedDetails = await details.elementHandle();

  const findings = findingsTab(page);
  await findings.press('Enter');
  await expect(findings).toHaveAttribute('aria-selected', 'true');
  await expect(findings).toBeFocused();
  await expect(coverage).toBeHidden();

  const coverageTrigger = coverageTab(page);
  await coverageTrigger.press('Enter');
  await expect(page).toHaveURL(`${reportPath}?fixture=1#scan-tab-coverage`);
  await expect(coverageTrigger).toHaveAttribute('aria-selected', 'true');
  await expect(coverage).toBeVisible();
  await expect(details).toHaveJSProperty('open', false);
  expect(await details.evaluate((element, previous) => element === previous, closedDetails)).toBe(true);
  await expect(coverageTrigger).toBeFocused();

  await page.goto(`${reportPath}#scan-a1-ai`);
  await expect(summaryTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#scan-a1-ai')).toBeFocused();
  await page.goto(`${reportPath}#scan-report-chat`);
  await expect(chatDialog(page)).toBeVisible();
  expect(reportReads.some((url) => url.pathname === apiPath)).toBe(true);
});

test('Back from an open severity dropdown releases focus without changing the findings query', async ({
  page,
  reportReads,
}) => {
  await page.goto(reportPath);
  const vuln = page.getByRole('region', { name: 'Результаты Уязвимости' });
  const pager = vuln.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' });
  await expect(vuln.getByText('Строки 1–7')).toBeVisible();
  await pager.getByRole('button', { name: 'Следующая страница' }).click();
  await expect(vuln.getByText('Строки 8–14')).toBeVisible();
  const vulnReads = () =>
    reportReads
      .filter((url) => url.pathname === `${apiPath}/vuln` && url.searchParams.has('view'))
      .map(String);
  const before = vulnReads();

  const coverage = coverageTab(page);
  await coverage.click();
  await page.getByRole('link', { name: 'Открыть пакеты и исправления' }).click();
  await expect(page.locator('#scan-report-vulnerabilities-heading')).toBeFocused();
  await vuln.getByText('Фильтры и сортировка · Уязвимости').click();
  const severity = vuln.getByRole('combobox', { name: 'Уровень опасности · Уязвимости' });
  await severity.press('Enter');
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(listbox.getByRole('option', { name: 'Высокие и критические' })).toBeFocused();

  await page.goBack();
  await expect(page).toHaveURL(`${reportPath}#scan-tab-coverage`);
  await expect(listbox).toHaveCount(0);
  await expect(coverage).toHaveAttribute('aria-selected', 'true');
  await expect(coverage).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(coverage).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Задать вопрос' })).toBeFocused();
  expect(vulnReads()).toEqual(before);

  await page.goForward();
  await expect(page.locator('#scan-report-vulnerabilities-heading')).toBeFocused();
  await expect(severity).toHaveAttribute('aria-expanded', 'false');
  await expect(severity).toContainText('Все уровни опасности');
  await expect(vuln.getByText('Строки 8–14')).toBeVisible();
  expect(vulnReads()).toEqual(before);
});

test('saved AI and chat citations switch to findings and focus a previously filtered-out section', async ({
  page,
  reportReads,
}) => {
  await page.goto(`${reportPath}#scan-report-vulnerabilities`);
  const secretHeading = page.locator('#scan-report-secrets-heading');
  const overviewVuln = page.getByRole('link', { name: 'Открыть пакеты и исправления' });
  const jump = async () => {
    await expect(findingsTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(`${reportPath}#scan-report-secrets`);
    await expect(secretHeading).toBeFocused();
    await expect(secretHeading).toBeInViewport();
    await expect(page.locator('#scan-report-vulnerabilities-heading')).toBeHidden();
  };
  await expect(page.locator('#scan-report-vulnerabilities-heading')).toBeFocused();
  await expect(secretHeading).toBeHidden();
  await summaryTab(page).click();
  await page.getByText('Прочитать объяснение и проверить его источники', { exact: true }).click();
  await page
    .getByRole('tabpanel', { name: 'Объяснение ИИ' })
    .getByRole('link', { name: sourceLinkName })
    .click();
  await jump();
  await page.goBack();
  await expect(summaryTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(summaryText)).toBeVisible();
  await overviewVuln.click();
  await coverageTab(page).click();
  await page.getByRole('link', { name: 'Задать вопрос' }).click();
  const chat = chatDialog(page);
  await expect(chat.getByText(chatText)).toBeVisible();
  await chat.getByText('Источники (1)', { exact: true }).click();
  await chat.locator('.scan-chat-source > summary').click();
  await chat.getByRole('link', { name: sourceLinkName }).click();
  await expect(chat).toBeHidden();
  await jump();
  expect(reportReads.filter((url) => url.pathname === `${apiPath}/llm/summary`)).toHaveLength(1);
  expect(reportReads.filter((url) => url.pathname === `${apiPath}/llm/history`)).toHaveLength(1);
});

test.describe('advisory translation denied', () => {
  test.use({ translationDenied: true });
  test('keeps the original and only reads translation conditions after opening or retrying', async ({
    page,
    reportReads,
  }) => {
    const contextReads = () => reportReads.filter((url) => url.pathname === `${apiPath}/llm/translation/context`);
    await page.goto(`${reportPath}#scan-report-vulnerabilities`);
    const advisory = page.getByText('Подробности · описание уязвимости и источники', { exact: true }).first();
    const panel = page.getByRole('region', { name: `Перевод ${translationFinding.cveId}, источник nvd, оценка 1` });
    const denied = panel.getByRole('alert');
    const refresh = panel.getByRole('button', { name: 'Обновить условия перевода' });
    await expect(advisory).toBeVisible();
    expect(contextReads()).toHaveLength(0);
    await advisory.focus();
    await page.keyboard.press('Enter');
    await expect(denied).toContainText('Доступ к переводу этого отчёта не подтверждён');
    await expect(page.getByText(originalAdvisory, { exact: false })).toBeVisible();
    expect(contextReads()).toHaveLength(1);
    expect(Object.fromEntries(contextReads()[0].searchParams)).toEqual({
      findingId: translationFinding.findingId,
      assessmentIndex: '0',
    });
    await refresh.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => contextReads().length).toBe(2);
    await expect(denied).toContainText('Оригинал не изменён');
    await expect(panel.getByRole('button', { name: 'Перевести', exact: true })).toHaveCount(0);
    await expect(page.getByText(originalAdvisory, { exact: false })).toBeVisible();
  });
});

test.describe('partial report', () => {
  test.use({ failedCheck: true });
  test('keeps the flat failure and coverage view with its old anchors', async ({ page, reportReads }) => {
    await page.goto(`${reportPath}#scan-a1-coverage`);
    await expect(page.locator('#scan-a1-coverage')).toBeFocused();
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.getByRole('tabpanel')).toHaveCount(0);
    await expect(page.getByText('Не удалось проверить уязвимости', { exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Исходы проверок' })).toContainText('Сбой · не проверено');
    expect(reportReads.some((url) => url.pathname === `${apiPath}/llm/summary`)).toBe(false);
  });
});
