import { readFile } from 'node:fs/promises';
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { AnalystReview, AnalystReviewCommand } from '../src/shared/api/scans/analystReview';
import { REPORT_AUTOMATION_REVISION } from '../src/shared/api/preferences/reportPreferences';
import { REPORT_SEVERITIES } from '../src/shared/api/scans/reportView';
import {
  checkedAt,
  meta,
  sbomRows,
  sbomWire,
  scanId,
  secretWire,
  status,
  vulnRows,
  vulnWire,
} from '../tests-vite/ui/scans/reportViewSynthetic';

const reportPath = `/scans/${scanId}`;
async function readTriage(page: Page, vuln: Locator) {
  await vuln.getByRole('button', { name: 'Подробности проверки' }).click();
  const dialog = page.getByRole('dialog', { name: 'Проверки уязвимостей' });
  const triage = dialog.getByRole('region', { name: 'Приоритет разбора · текущая страница' });
  await expect(triage).toBeVisible();
  const counts = await triage.innerText();
  await dialog.getByRole('button', { name: 'Закрыть подробности' }).click();

  return counts;
}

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

const longPackage = `fixture-${'p'.repeat(120)}`;
const longInstalled = `1.${'a'.repeat(78)}`;
const longFixed = `2.${'b'.repeat(78)}`;
const longAdvisory = `Исходное описание. ${'s'.repeat(440)} Без изменений.`;
const longReason = `Пересмотреть после проверки зависимости.\n${'r'.repeat(420)}`;
const reviewClock = Date.parse('2026-03-01T23:59:30Z');
const reviewDate = '2026-03-02';
const reviewedFinding = {
  ...translationFinding,
  packageName: longPackage,
  installedVersion: longInstalled,
  fixedVersion: longFixed,
  advisory: {
    ...translationFinding.advisory!,
    assessments: translationFinding.advisory!.assessments.map((assessment) => ({
      ...assessment,
      language: 'ru',
      description: { ...assessment.description, value: longAdvisory },
    })),
  },
};
const otherFinding = { ...vulnRows[7], cveId: reviewedFinding.cveId, findingId: `vuln-${'e'.repeat(64)}` };
const reviewTarget = {
  scanId,
  findingId: reviewedFinding.findingId,
  snapshotKey: '1'.repeat(64),
  digest: status.digest!,
  platform: status.platform!,
  checkedAt,
};
const otherTarget = { ...reviewTarget, findingId: otherFinding.findingId, snapshotKey: '2'.repeat(64) };
const reviewPath = (findingId: string) => `${apiPath}/vuln/${findingId}/review`;
const inventory = [{ ...sbomRows[0], name: longPackage, version: longInstalled }, ...sbomRows.slice(1)];
const mockCursor = (offset: number) =>
  Buffer.from(JSON.stringify({ v: 1, q: 'b'.repeat(64), r: 'c'.repeat(64), o: offset })).toString(
    'base64url',
  );

function responseGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { release, ready };
}

type AuditState = {
  enabled: boolean;
  commands: AnalystReviewCommand[];
  reviewWrite: ReturnType<typeof responseGate>;
  sbomPaging: ReturnType<typeof responseGate>;
};

const test = base.extend<{
  failedCheck: boolean;
  translationDenied: boolean;
  auditReport: boolean;
  audit: AuditState;
  reportReads: URL[];
}>({
  auditReport: [false, { option: true }],
  audit: async ({ auditReport }, run) => {
    const reviewWrite = responseGate();
    const sbomPaging = responseGate();
    try {
      await run({ enabled: auditReport, commands: [], reviewWrite, sbomPaging });
    } finally {
      reviewWrite.release();
      sbomPaging.release();
    }
  },
  failedCheck: [false, { option: true }],
  translationDenied: [false, { option: true }],
  reportReads: async ({ context, baseURL, failedCheck, translationDenied, audit }, run) => {
    const auditReport = audit.enabled;
    expect(baseURL).toMatch(/^http:\/\/127\.0\.0\.1:(?:4178|4189)$/);
    const origin = new URL(baseURL ?? '').origin;
    const reads: URL[] = [];
    const blocked: string[] = [];
    let history: AnalystReview['history'] = [];
    const visibleFindings = vulnRows.map((row, index) => {
      if (auditReport && index === 0) {
        return reviewedFinding;
      }

      if (auditReport && index === 7) {
        return otherFinding;
      }

      if (translationDenied && index === 0) {
        return translationFinding;
      }

      return index === 7 ? { ...row, fixedVersion: null } : row;
    });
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

      if (url.origin !== origin) {
        return deny();
      }

      if (
        auditReport &&
        !url.search &&
        pathname === reviewPath(reviewTarget.findingId) &&
        request.method() === 'POST'
      ) {
        const command = request.postDataJSON() as AnalystReviewCommand;
        audit.commands.push(command);
        await audit.reviewWrite.ready;
        const { decision, reason, reviewOn } = command;
        history = [{ decision, reason, reviewOn, revision: 1, recordedAt: reviewClock }];

        return get({
          target: reviewTarget,
          evaluatedAt: reviewClock,
          state: 'current',
          revision: 1,
          history,
        });
      }

      if (request.method() !== 'GET') {
        return deny();
      }

      if (!pathname.startsWith('/api/')) {
        return route.continue();
      }

      reads.push(url);

      if (auditReport && pathname === reviewPath(reviewTarget.findingId)) {
        const evaluatedAt = history.length ? Date.parse(`${reviewDate}T00:00:00Z`) : reviewClock;

        return get({
          target: reviewTarget,
          evaluatedAt,
          state: history.length ? 'due' : 'unreviewed',
          revision: history.length,
          history,
        });
      }

      if (auditReport && pathname === reviewPath(otherTarget.findingId)) {
        return get({
          target: otherTarget,
          evaluatedAt: reviewClock,
          state: 'unreviewed',
          revision: 0,
          history: [],
        });
      }

      if (pathname === '/api/v1/auth/me') {
        return get(owner);
      }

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
          checks: auditReport ? ['secret', 'sbom', 'vuln'] : ['secret', 'vuln'],
          ...(auditReport ? { analystReviewAvailable: true } : {}),
          perCheck: {
            ...(auditReport ? { sbom: status.perCheck!.sbom } : {}),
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
            vulnWire({
              findings: visibleFindings,
              nextCursor: null,
              page: undefined,
              os,
              node,
              scannerVersion,
            }),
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

        const selected = params.get('severity')?.split(',');
        const severity = selected ? REPORT_SEVERITIES.filter((level) => selected.includes(level)) : null;
        const matched = severity
          ? visibleFindings.filter((row) => severity.includes(row.severity))
          : visibleFindings;
        const findings = matched.slice(offset, offset + limit);
        const nextCursor = offset + limit < matched.length ? mockCursor(offset + limit) : null;
        const keys = [reviewTarget, otherTarget].filter((target) =>
          findings.some((row) => row.findingId === target.findingId),
        );

        return get(
          vulnWire({
            os,
            node,
            scannerVersion,
            findings,
            ...(auditReport
              ? {
                  analystReviewKeys: Object.fromEntries(
                    keys.map(({ findingId, snapshotKey }) => [findingId, snapshotKey]),
                  ),
                }
              : {}),
            nextCursor,
            page: meta({
              limit,
              offset,
              returnedCount: findings.length,
              matchedCount: matched.length,
              filters: { severity },
            }),
          }),
        );
      }

      if (auditReport && pathname === `${apiPath}/sbom`) {
        const name = params.get('name');
        const matched = name ? inventory.filter((item) => item.name.includes(name)) : inventory;

        if (params.get('view') !== 'report-v1') {
          return get(sbomWire({ components: inventory, nextCursor: null, page: undefined }));
        }

        const cursor = params.get('cursor');
        const offset = cursor ? (JSON.parse(Buffer.from(cursor, 'base64url').toString()).o as number) : 0;
        const components = matched.slice(offset, offset + limit);

        if (offset > 0) {
          await audit.sbomPaging.ready;
        }

        return get(
          sbomWire({
            components,
            nextCursor: offset + limit < matched.length ? mockCursor(offset + limit) : null,
            page: {
              ...meta({ limit, offset, returnedCount: components.length, matchedCount: matched.length }),
              sort: 'name:asc',
              filters: { ecosystem: null, name },
            },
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

      if (
        translationDenied &&
        (pathname === `${translationApi}/context` || pathname === `${translationApi}/readiness`)
      ) {
        return get({}, 403);
      }

      if (pathname === `${apiPath}/llm/context`) {
        return get({ ...binding, ...unavailable, summaryResultRead: true });
      }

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
    expect(blocked, 'no unstubbed API calls, off-origin requests, or unexpected mutations').toEqual([]);
  },
});

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const findingsTab = (page: Page) => tab(page, 'Находки и исправления');
const coverageTab = (page: Page) => tab(page, 'Что проверено');
const summaryTab = (page: Page) => tab(page, 'Объяснение ИИ');
const chatDialog = (page: Page) => page.getByRole('dialog', { name: 'Ассистент отчёта' });

test('downloads the saved image report with visible recommendations and sources at 320px', async ({
  page,
  reportReads,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(reportPath);
  const findings = page.getByRole('region', { name: 'Результаты Уязвимости' });
  const first = findings
    .getByRole('listitem')
    .filter({ has: page.getByText('CVE-2026-1000', { exact: true }) });
  await expect(first.getByText('Что сделать', { exact: true })).toBeVisible();
  await expect(first.getByText(/Сканер указал 2\.0 как версию с исправлением для package-0/)).toBeVisible();
  const source = first.getByRole('link', { name: 'CVE.org · открыть запись' });
  await expect(source).toHaveAttribute('href', 'https://www.cve.org/CVERecord?id=CVE-2026-1000');
  await expect(first.locator('details[open]')).toHaveCount(0);
  await expect(page.getByText('Строка 1', { exact: true })).toBeVisible();
  await expectNoOverflow(page.locator('html'));

  const before = reportReads.length;
  const opened = page.waitForEvent('download');
  const button = page.getByRole('button', { name: 'Скачать PDF', exact: true });
  await button.press('Enter');
  const saved = await opened;
  expect(saved.suggestedFilename()).toBe(`oci-report-${scanId}.pdf`);
  const path = testInfo.outputPath('image-report.pdf');
  await saved.saveAs(path);
  const content = await readFile(path, 'latin1');
  expect(content).toMatch(/^%PDF-/);
  expect(content).toContain('/URI (https://www.cve.org/CVERecord?id=CVE-2026-1029)');
  expect(content).not.toContain('result-0-secret-1');
  await expect(button).toBeFocused();
  const reads = reportReads.slice(before);
  expect(reads.filter((url) => url.pathname === apiPath)).toHaveLength(1);
  expect(
    reads.some(
      (url) =>
        url.pathname === `${apiPath}/vuln` &&
        url.searchParams.get('limit') === '50' &&
        !url.searchParams.has('severity'),
    ),
  ).toBe(true);
  expect(reads.some((url) => url.pathname.includes('/llm/'))).toBe(false);
});

test.describe('PDF of a partially completed scan', () => {
  test.use({ failedCheck: true });

  test('exports the confirmed findings without inventing CVE sources', async ({
    page,
    reportReads,
  }, testInfo) => {
    await page.goto(reportPath);
    await expect(page.getByText('Строка 1', { exact: true })).toBeVisible();
    const before = reportReads.length;
    const opened = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Скачать PDF', exact: true }).click();
    const saved = await opened;
    const path = testInfo.outputPath('partial-image-report.pdf');
    await saved.saveAs(path);
    const content = await readFile(path, 'latin1');
    expect(content).toMatch(/^%PDF-/);
    expect(content).not.toContain('CVERecord');
    expect(reportReads.slice(before).some((url) => url.pathname === `${apiPath}/vuln`)).toBe(false);
  });
});

test('does not deliver the PDF if the final saved-report read denies access', async ({
  page,
  reportReads,
}) => {
  await page.goto(reportPath);
  await expect(page.getByText('CVE-2026-1000', { exact: true })).toBeVisible();
  const button = page.getByRole('button', { name: 'Скачать PDF', exact: true });
  await expect(button).toBeEnabled();
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.route(
    (url) => url.pathname === apiPath && !url.search,
    (route) => {
      expect(route.request().method()).toBe('GET');

      return route.fulfill({ json: {}, status: 403 });
    },
  );
  await button.click();
  await expect(page.getByText('Доступ к отчёту утрачен.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Отчёт по образу', level: 1 })).toBeFocused();
  await expect(button).toHaveCount(0);
  expect(downloads).toBe(0);
  expect(
    reportReads.some((url) => url.pathname === `${apiPath}/vuln` && url.searchParams.get('limit') === '50'),
  ).toBe(true);
});

for (const width of [320, 1280]) {
  test(`vulnerability coverage stays visible when grouping by package at ${width}px`, async ({
    page,
    reportReads,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(reportPath);

    const coverage = page.getByRole('group', { name: 'Охват проверки уязвимостей' });
    const expectCoverage = async () => {
      await expect(coverage).toBeVisible();
      await expect(coverage).toContainText('Системные пакеты: проверены');
      await expect(coverage).toContainText('Состав пакетов Node.js не определён');
    };

    await expectCoverage();
    await page.getByRole('button', { name: 'По пакетам', exact: true }).click();
    await expectCoverage();
    await page.getByRole('button', { name: 'Список', exact: true }).click();
    await expectCoverage();
    expect(reportReads.some((url) => url.pathname === `${apiPath}/vuln`)).toBe(true);
  });
}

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
    await expect(page.getByRole('tabpanel', { name: 'Что проверено' })).toContainText(
      'Состав пакетов Node.js не определён',
    );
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
    const reportBounds = () =>
      tabs.evaluate((element) => {
        const { x, width } = element.getBoundingClientRect();

        return { x, width };
      });
    const fullWidth = await reportBounds();
    await page.getByRole('link', { name: 'Задать вопрос' }).click();
    await expect(chatDialog(page).getByText(chatText)).toBeVisible();
    expect(await reportBounds()).toEqual(fullWidth);
    await expect(chatDialog(page)).toHaveCSS('position', 'fixed');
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
    const composer = chatDialog(page).getByRole('textbox', { name: 'Вопрос чату' });
    await expect(composer).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(chatDialog(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Задать вопрос' })).toBeFocused();

    if (width === 320) {
      await page.getByRole('link', { name: 'Задать вопрос' }).click();
      // On phones the chat fills the screen except for the outer gutter.
      await expect(chatDialog(page)).toBeVisible();
      const bounds = await chatDialog(page).boundingBox();
      expect(bounds!.x).toBeGreaterThan(0);
      await page.mouse.click(bounds!.x / 2, bounds!.y + bounds!.height / 2);
      await expect(chatDialog(page)).toHaveCount(0);
    }

    expect(reportReads.map(String)).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

async function expectNoOverflow(container: Locator) {
  await expect(container).toBeVisible();
  const { clientWidth, scrollWidth } = await container.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect
    .soft(scrollWidth, await container.evaluate((element) => element.className || element.tagName))
    .toBeLessThanOrEqual(clientWidth);
}

test.describe('CVE, SBOM, and analyst review on a synthetic report', () => {
  test.use({ auditReport: true });

  test('keyboard focus survives SBOM loading and CVE/SBOM page boundaries', async ({
    page,
    reportReads,
    audit,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(reportPath);
    const sbom = page.getByLabel('Пакеты SBOM');
    await sbom.getByText('Пакеты образа (SBOM)', { exact: true }).click();
    const sbomPager = sbom.getByRole('navigation', { name: 'Пагинация Пакеты · сверху' });
    const sbomNext = sbomPager.getByRole('button', { name: 'Далее · Пакеты · сверху' });
    await expect(sbomNext).toBeEnabled();
    await sbomNext.press('Enter');
    await expect(sbom.getByText('Загружаем страницу…', { exact: true })).toBeVisible();
    await expect(sbom.getByText(longPackage, { exact: true })).toBeVisible();
    await expect(sbomNext).toBeDisabled();
    await expect(sbomNext, 'pending SBOM').toBeFocused();
    await page.keyboard.press('Space');
    audit.sbomPaging.release();
    await expect(sbom.getByText('Строки 26–30')).toBeVisible();
    await expect(sbomNext).toBeDisabled();
    await expect(sbomNext, 'last SBOM page').toBeFocused();
    await page.keyboard.press('Enter');
    expect(
      reportReads.filter((url) => url.pathname === `${apiPath}/sbom` && url.searchParams.has('cursor')),
    ).toHaveLength(1);

    const vuln = page.getByRole('region', { name: 'Результаты Уязвимости' });
    const cvePager = vuln.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' });
    await cvePager.getByRole('button', { name: 'Страница 5' }).press('Enter');
    await expect(vuln.getByText('Строки 29–30')).toBeVisible();
    const cvePrevious = cvePager.getByRole('button', { name: 'Предыдущая страница' });
    await cvePrevious.press('Enter');
    await expect(vuln.getByText('Строки 22–28')).toBeVisible();
    const cveNext = cvePager.getByRole('button', { name: 'Следующая страница' });
    await cveNext.press('Enter');
    await expect(vuln.getByText('Строки 29–30')).toBeVisible();
    await expect(cveNext).toBeDisabled();
    await expect(cveNext, 'last CVE page').toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(cvePager.getByRole('button', { name: 'Страница 5' })).toBeFocused();
    await expect(cveNext).toHaveAttribute('disabled', '');
  });

  for (const width of [320, 1280]) {
    test(`keeps original package and advisory text readable at ${width}px`, async ({ page, reportReads }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(reportPath);
      const vuln = page.getByRole('region', { name: 'Результаты Уязвимости' });
      const row = vuln.getByRole('listitem').filter({ hasText: longPackage });
      const advisorySummary = row.getByRole('button', { name: 'Подробности находки' });
      await expect(row.getByText(longInstalled, { exact: true })).toBeVisible();
      await expect(row.getByText(longFixed, { exact: true })).toBeVisible();
      await expectNoOverflow(row);
      for (const version of [longInstalled, longFixed]) {
        await expectNoOverflow(row.getByText(version, { exact: true }));
      }
      await advisorySummary.click();
      const dialog = page.getByRole('dialog', { name: /Подробности находки/ });
      const advisory = dialog.getByLabel('Источник nvd');
      await expect(advisory).toContainText(longAdvisory);
      await expectNoOverflow(advisory);
      await expectNoOverflow(dialog);
      await page.keyboard.press('Escape');
      await expect(advisorySummary).toBeFocused();

      const sbom = page.getByLabel('Пакеты SBOM');
      await sbom.getByText('Пакеты образа (SBOM)', { exact: true }).click();
      await expect(sbom.getByRole('listitem').filter({ hasText: longPackage })).toContainText(longInstalled);
      await sbom.getByText('Сведения о составе пакетов').click();
      await sbom.getByText('Фильтры и сортировка · Пакеты', { exact: true }).click();
      const search = sbom.getByRole('combobox', { name: 'Название пакета' });
      const option = sbom.getByRole('option', { name: new RegExp(longPackage) });
      await search.fill('fixture-');
      await search.press('ArrowDown');
      await expect(option).toHaveAttribute('aria-selected', 'true');
      await expectNoOverflow(sbom.getByRole('listbox', { name: 'Пакеты на текущей странице' }));
      await search.press('Enter');
      await expect(search).toHaveValue(longPackage);
      expect(
        reportReads.some((url) => url.pathname === `${apiPath}/sbom` && url.searchParams.has('name')),
      ).toBe(false);
      await sbom.getByRole('button', { name: 'Найти пакет' }).click();
      const appliedName = sbom.getByText(`Применённое название пакета: ${longPackage}`, { exact: true });
      await expect(appliedName).toBeVisible();
      await expect(sbom.getByRole('listitem').filter({ hasText: longPackage })).toContainText(longInstalled);
      expect(
        reportReads
          .filter((url) => url.pathname === `${apiPath}/sbom` && url.searchParams.has('name'))
          .map((url) => url.searchParams.get('name')),
      ).toEqual([longPackage]);
      await expectNoOverflow(sbom);
      await expectNoOverflow(appliedName);
      await expectNoOverflow(page.locator('html'));

      const download = page.waitForEvent('download');
      await sbom.getByRole('button', { name: 'Скачать полный SBOM (JSON)' }).click();
      const saved = await download;
      expect(saved.suggestedFilename()).toBe(`sbom-${scanId}.json`);
      expect(JSON.parse(await readFile(await saved.path(), 'utf8'))).toMatchObject({
        componentCount: inventory.length,
        components: inventory,
      });
    });

    test(`review stays bound to its finding across pending, expiry and pagination at ${width}px`, async ({
      page,
      reportReads,
      audit,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.clock.install({ time: new Date(reviewClock) });
      await page.goto(reportPath);
      const vuln = page.getByRole('region', { name: 'Результаты Уязвимости' });
      const review = vuln
        .getByRole('listitem')
        .filter({ hasText: longPackage })
        .locator('.finding-analyst-review');
      const originalFacts = vuln
        .getByRole('listitem')
        .filter({ hasText: longPackage })
        .locator('.scan-vuln-row__facts');
      await expect(originalFacts).toContainText(longInstalled);
      const facts = await originalFacts.innerText();
      const counts = await readTriage(page, vuln);
      expect(reportReads.some((url) => url.pathname.endsWith('/review'))).toBe(false);
      await review.locator('summary').press('Enter');
      await expect(review.getByRole('status')).toHaveText('Решение ещё не принято.');
      const decision = review.getByRole('combobox', { name: 'Решение', exact: true });
      await decision.press('Enter');
      await page.getByRole('option', { name: 'Временное исключение' }).click();
      await expect(decision).toContainText('Временное исключение');
      await expectNoOverflow(review);
      await expectNoOverflow(decision.locator(':scope > span').first());
      const reason = review.getByRole('textbox', { name: 'Причина' });
      const date = review.getByLabel('Дата пересмотра (UTC)');
      await reason.fill(longReason);
      await date.fill(reviewDate);
      const save = review.getByRole('button', { name: 'Сохранить решение' });
      await save.press('Enter');
      await expect(review.getByRole('status')).toHaveText('Сохраняем решение…');
      await expect(save).toBeDisabled();
      await expect(save).toBeFocused();
      await expect(reason).toHaveValue(longReason);
      await expect(reason).toHaveAttribute('readonly', '');
      await expect(date).toHaveValue(reviewDate);
      await save.press('Space');
      const refresh = review.getByRole('button', { name: 'Обновить историю' });
      await expect(refresh).toBeDisabled();
      await page.keyboard.press('Tab');
      await expect(refresh).toBeFocused();
      await page.keyboard.press('Enter');
      await expect
        .poll(() => audit.commands)
        .toEqual([
          {
            expectedRevision: 0,
            snapshotKey: reviewTarget.snapshotKey,
            decision: 'exception',
            reason: longReason,
            reviewOn: reviewDate,
          },
        ]);
      expect(reportReads.filter((url) => url.pathname === reviewPath(reviewTarget.findingId))).toHaveLength(
        1,
      );
      audit.reviewWrite.release();
      await expect(review.getByRole('status')).toContainText('Действует временное исключение.');
      await expect(refresh).toBeFocused();
      const history = review.getByRole('list', { name: 'История решений' });
      await expect(history.getByText(longReason, { exact: true })).toBeVisible();
      expect(await history.locator('.finding-analyst-review__reason').textContent()).toBe(longReason);
      await expectNoOverflow(history);
      await expectNoOverflow(review);
      await expectNoOverflow(page.locator('html'));
      await page.clock.fastForward(30_000);
      await expect(review.getByRole('status')).toContainText('Срок пересмотра наступил.');
      await expect(review.getByRole('status')).not.toContainText('Действует временное исключение.');
      await expect(history.getByText(longReason, { exact: true })).toBeVisible();
      expect(await originalFacts.innerText()).toBe(facts);
      expect(await readTriage(page, vuln)).toBe(counts);

      const pager = vuln.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' });
      await pager.getByRole('button', { name: 'Следующая страница' }).click();
      const other = vuln.getByRole('listitem').filter({ hasText: otherFinding.packageName });
      await expect(other).toContainText(reviewedFinding.cveId);
      const otherReview = other.locator('.finding-analyst-review');
      await otherReview.locator('summary').click();
      await expect(otherReview.getByRole('status')).toHaveText('Решение ещё не принято.');
      await expect(otherReview.getByRole('textbox', { name: 'Причина' })).toHaveValue('');
      await expect(otherReview.getByRole('list', { name: 'История решений' })).toHaveCount(0);
      await pager.getByRole('button', { name: 'Предыдущая страница' }).click();
      await review.locator('summary').click();
      await expect(review.getByRole('status')).toHaveText('Срок пересмотра наступил.');
      await expect(history.getByText(longReason, { exact: true })).toBeVisible();
      await expect(originalFacts).toContainText(longFixed);
      expect(
        reportReads.filter((url) => url.pathname.endsWith('/review')).map((url) => url.pathname),
      ).toEqual([
        reviewPath(reviewTarget.findingId),
        reviewPath(otherTarget.findingId),
        reviewPath(reviewTarget.findingId),
      ]);
      expect(audit.commands).toHaveLength(1);
    });
  }
});

test('CVE triage counts only the displayed page of the active filter', async ({ page, reportReads }) => {
  await page.goto(reportPath);
  const vuln = page.getByRole('region', { name: 'Результаты Уязвимости' });
  const triage = vuln.getByRole('region', { name: 'Приоритет разбора · текущая страница' });
  const pager = vuln.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' });
  const rows = vuln.getByRole('list', { name: 'Находки Уязвимости' }).getByRole('listitem');

  await expect(rows.first()).toContainText(vulnRows[0].cveId);
  await expect(triage).toHaveCount(0);
  const initialCounts = await readTriage(page, vuln);
  expect(initialCounts).toContain('Высокая или критическая оценка, версия сообщена: 7');
  expect(initialCounts).toContain('Уточнить версию или оценку: 0');
  const vulnReads = () => reportReads.filter((url) => url.pathname === `${apiPath}/vuln`);
  const otherReads = () =>
    vulnReads()
      .filter((url) => url.searchParams.get('view') !== 'report-v1')
      .map(String);
  const initialOtherReads = otherReads();
  await pager.getByRole('button', { name: 'Следующая страница' }).click();
  await expect(rows.first()).toContainText(vulnRows[7].cveId);
  const nextCounts = await readTriage(page, vuln);
  expect(nextCounts).toContain('Высокая или критическая оценка, версия сообщена: 6');
  expect(nextCounts).toContain('Уточнить версию или оценку: 1');
  await expect(rows.first().getByText('Версия с исправлением по данным сканера').locator('..')).toContainText(
    'Не указана',
  );

  await vuln.getByText('Фильтры и сортировка · Уязвимости').click();
  await vuln.getByRole('combobox', { name: 'Уровень опасности · Уязвимости' }).click();
  await page.getByRole('option', { name: 'Критический', exact: true }).click();
  await expect(rows.first()).toContainText(vulnRows[0].cveId);
  expect(await readTriage(page, vuln)).toContain('Высокая или критическая оценка, версия сообщена: 7');
  await pager.getByRole('button', { name: 'Следующая страница' }).click();
  await expect(rows).toHaveCount(1);
  const filteredCounts = await readTriage(page, vuln);
  expect(filteredCounts).toContain('Высокая или критическая оценка, версия сообщена: 0');
  expect(filteredCounts).toContain('Уточнить версию или оценку: 1');

  await vuln.getByRole('button', { name: 'Опасность неизвестна', exact: true }).click();
  await expect(vuln.getByText('Совпадений во всём отчёте Уязвимости: 0', { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(0);
  await expect(triage).toHaveCount(0);
  expect(otherReads()).toEqual(initialOtherReads);
  const pageReads = vulnReads().filter((url) => url.searchParams.get('view') === 'report-v1');
  expect(pageReads.map((url) => url.searchParams.get('severity'))).toEqual([
    null,
    null,
    'CRITICAL',
    'CRITICAL',
    'UNKNOWN',
  ]);
});

test('initial deep links, overview links, and Back/Forward reveal and focus the correct anchors', async ({
  page,
  reportReads,
}) => {
  await page.goto(`${reportPath}?fixture=1#scan-a1-coverage`);
  const coverage = page.locator('#scan-a1-coverage');
  const details = coverage.locator('..');
  const vuln = page.locator('#scan-report-vulnerabilities-heading');
  await expect(coverageTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(coverage).toBeFocused();
  await expect(coverage).toBeInViewport();
  await expect(details).toHaveJSProperty('open', true);
  await coverage.click();
  await expect(details).toHaveJSProperty('open', false);
  await page.getByRole('link', { name: 'Открыть пакеты и исправления' }).click();
  await expect(page).toHaveURL(`${reportPath}?fixture=1#scan-report-vulnerabilities`);
  await expect(vuln).toBeFocused();
  await expect(vuln).toBeInViewport();
  await expect(page.locator('#scan-report-secrets-heading')).toBeHidden();
  await page.goBack();
  await expect(coverageTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(coverage).toBeFocused();
  // Returning from an overview link preserves the reader's disclosure choice.
  await expect(details).toHaveJSProperty('open', false);
  await coverage.press('Enter');
  await expect(details).toHaveJSProperty('open', true);
  await page.goForward();
  await expect(vuln).toBeFocused();
  await page.getByRole('combobox', { name: 'Показать находки' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Открыть пакеты и исправления' })).toBeFocused();
  await expect(coverageTab(page)).toHaveAttribute('aria-selected', 'true');

  await expect(details).toHaveJSProperty('open', true);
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
  const opener = page.getByRole('link', { name: 'Открыть пакеты и исправления' });
  await opener.click();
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
  await expect(opener).toBeFocused();
  for (const next of [
    page.getByText('Сверить образ', { exact: true }),
    page.getByText('Как рассчитан индекс', { exact: true }),
    page.getByRole('button', { name: 'Показать план', exact: true }),
    coverage,
  ]) {
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
  }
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
    const contextReads = () =>
      reportReads.filter((url) => url.pathname === `${apiPath}/llm/translation/context`);
    await page.goto(`${reportPath}#scan-report-vulnerabilities`);
    const advisory = page.getByRole('button', { name: 'Подробности находки' }).first();
    const panel = page.getByRole('region', {
      name: `Перевод ${translationFinding.cveId}, источник nvd, оценка 1`,
    });
    const denied = page.locator('[data-sonner-toast][data-type="error"][data-removed="false"] [data-title]');
    const message = 'Доступ к переводу не подтверждён. Проверьте права на отчёт.';
    const refresh = panel.getByRole('button', { name: 'Обновить условия перевода' });
    await expect(advisory).toBeVisible();
    expect(contextReads()).toHaveLength(0);
    await advisory.focus();
    await page.keyboard.press('Enter');
    await expect(denied).toHaveText(message);
    // The first toast can still be leaving when the retry completes. Require a new one.
    const originalNotice = await denied.evaluateHandle((title) => title);
    await expect(panel).not.toContainText('Доступ к переводу не подтверждён');
    await expect(page.getByText(originalAdvisory, { exact: false })).toBeVisible();
    expect(contextReads()).toHaveLength(1);
    expect(Object.fromEntries(contextReads()[0].searchParams)).toEqual({
      findingId: translationFinding.findingId,
      assessmentIndex: '0',
    });
    await refresh.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => contextReads().length).toBe(2);
    await expect
      .poll(() =>
        denied.evaluateAll(
          (titles, previous) =>
            titles.filter((title) => title !== previous).map((title) => title.textContent),
          originalNotice,
        ),
      )
      .toEqual([message]);
    await originalNotice.dispose();
    expect(contextReads()).toHaveLength(2);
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
    await expect(page.getByRole('region', { name: 'Результаты Уязвимости' })).toContainText(
      'База уязвимостей недоступна',
    );
    await expect(page.getByRole('region', { name: 'Приоритет разбора · текущая страница' })).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Исходы проверок' })).toContainText('Сбой · не проверено');
    expect(reportReads.some((url) => url.pathname === `${apiPath}/llm/summary`)).toBe(false);
  });
});
