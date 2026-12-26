import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Locator, type Page, type Request } from '@playwright/test';
import {
  parseReleaseEvidence,
  serializeReleaseEvidence,
} from '../src/features/scans/comparison/model/releaseEvidenceFormat';
import {
  compareDemoIds,
  compareDemoRevision,
  comparisonFixture,
} from '../src/shared/api/scans/scanComparisonFixture';
import { acceptedSiteAgreement } from './acceptedSiteAgreement';

const list = '/api/v1/browser/scans';
const aId = '00000000-0000-4000-8000-0000000000a1';
const bId = '00000000-0000-4000-8000-0000000000b1';
const missing = '00000000-0000-4000-8000-0000000000f1';
const owner = { id: 'comparison-owner', email: 'comparison-owner@example.invalid' };
const a = comparisonFixture(compareDemoIds.a);
const b = comparisonFixture(compareDemoIds.b);
const extra = Array.from({ length: 50 }, (_, i) => ({
  findingId: `common-${i}`,
  cveId: `CVE-2099-${2000 + i}`,
  ecosystem: 'npm',
  packageName: `test-library-${i}`,
  installedVersion: '1.0.0',
  severity: 'CRITICAL',
  fixedVersion: null,
}));
const pair = (a: string, b: string, demo = false) => `${demo ? '/demo' : ''}/scans/compare?a=${a}&b=${b}`;
const choice = (page: Page, side: 'A' | 'B') =>
  page.getByRole('combobox', { name: side === 'A' ? 'A Исходная проверка' : 'B Повторная проверка' });
const scanOption = (listbox: Locator, id: string) =>
  listbox.getByRole('option', { name: new RegExp(` · ${id}$`) });

async function chooseScan(page: Page, side: 'A' | 'B', id: string) {
  const trigger = choice(page, side);
  await trigger.click();
  await scanOption(page.getByRole('listbox'), id).click();
  await expect(trigger).toBeFocused();
  await expect(trigger).toContainText(id);
}

function liveFixture(id: string) {
  const source = id === aId ? a : b;
  const findings = [
    ...extra,
    ...source.vuln.findings.map((finding) =>
      finding.cveId === 'CVE-2099-1002'
        ? {
            ...finding,
            severity: id === aId ? 'MEDIUM' : 'HIGH',
            severitySources: id === aId ? ['nvd'] : ['ghsa'],
          }
        : finding,
    ),
  ];
  const findingCount = findings.length;
  const identifierCounts = { cve: findingCount, debianTemp: 0 };

  return {
    ...source,
    status: {
      ...source.status,
      scanId: id,
      identifierCounts,
      perCheck: { ...source.status.perCheck, vuln: { ...source.status.perCheck.vuln, findingCount } },
    },
    vuln: { ...source.vuln, findings, findingCount, identifierCounts },
  };
}

test('live comparison loads all pages, retains exact builds on reload, and conceals unavailable pairs', async ({
  page,
  context,
  baseURL,
}) => {
  const rejected: string[] = [];
  const reads: URL[] = [];
  const nextHistoryCursor = '2:2';
  const historyCursorsSince = (start: number) =>
    reads
      .slice(start)
      .filter((url) => url.pathname === list)
      .map((url) => url.searchParams.get('cursor'));
  const scanReadsSince = (start: number) =>
    reads
      .slice(start)
      .filter((url) => url.pathname.startsWith(`${list}/`))
      .map((url) => {
        const params = new URLSearchParams(url.search);
        params.sort();

        return params.size ? `${url.pathname}?${params}` : url.pathname;
      });
  let failNextHistoryPage = true;
  let failComparisonHistory = false;
  let failFirstPairRead = true;
  let missingCode = 404;
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;

    if (url.origin !== baseURL || request.method() !== 'GET') {
      rejected.push(`${request.method()} ${path}`);

      return route.abort();
    }

    if (!path.startsWith('/api/')) {
      return route.continue();
    }

    reads.push(url);

    if (path === '/api/v1/auth/me') {
      return route.fulfill({ json: owner });
    }

    if (path === '/api/v1/auth/report-preferences') {
      return route.fulfill({
        json: {
          subject: owner.id,
          language: 'ru',
          autoSummary: false,
          revision: 'comparison-fixture',
        },
      });
    }

    if (path === list) {
      const second = url.searchParams.get('cursor') === nextHistoryCursor;

      if (!second && failComparisonHistory) {
        failComparisonHistory = false;

        return route.fulfill({ status: 503, json: { errorCode: 'SCANNER_UNAVAILABLE' } });
      }

      if (second && failNextHistoryPage) {
        failNextHistoryPage = false;

        return route.fulfill({ status: 503, json: { errorCode: 'SCANNER_UNAVAILABLE' } });
      }

      const { status } = liveFixture(second ? bId : aId);

      return route.fulfill({
        json: {
          scans: [
            {
              scanId: status.scanId,
              state: status.state,
              platform: status.platform,
              digest: status.digest,
              targetLabel: status.imageReference,
            },
          ],
          nextCursor: second ? null : nextHistoryCursor,
        },
      });
    }

    if (path === `${list}/${missing}`) {
      return route.fulfill({ status: missingCode, json: {} });
    }

    const [, id, kind] = path.slice(list.length).split('/');

    if (path.startsWith(`${list}/`) && (id === aId || id === bId)) {
      const fixture = liveFixture(id);

      if (!kind) {
        if (id === aId && failFirstPairRead) {
          failFirstPairRead = false;

          return route.fulfill({ status: 503, json: { errorCode: 'SCANNER_UNAVAILABLE' } });
        }

        return route.fulfill({ json: fixture.status });
      }

      const cursor = url.searchParams.get('cursor');
      const limit = Number(url.searchParams.get('limit'));

      if (
        limit === 50 &&
        url.searchParams.get('view') === 'report-v1' &&
        (cursor === null || cursor === 'next/opaque')
      ) {
        if (kind === 'vuln') {
          const offset = cursor ? 50 : 0;
          const findings = fixture.vuln.findings.slice(offset, offset + limit);
          const count = fixture.vuln.findingCount;

          return route.fulfill({
            json: {
              ...fixture.vuln,
              findings,
              nextCursor: offset === 0 ? 'next/opaque' : null,
              page: {
                version: 1,
                limit,
                offset,
                returnedCount: findings.length,
                totalCount: count,
                matchedCount: count,
                sort: 'severity:desc',
                filters: { severity: null },
              },
            },
          });
        }

        if (kind === 'sbom' && cursor === null) {
          const count = fixture.sbom.componentCount;

          return route.fulfill({
            json: {
              ...fixture.sbom,
              page: {
                version: 1,
                limit,
                offset: 0,
                returnedCount: count,
                totalCount: count,
                matchedCount: count,
                sort: 'name:asc',
                filters: { ecosystem: null, name: null },
              },
            },
          });
        }
      }
    }

    rejected.push(path);

    return route.abort();
  });

  await page.goto('/scans?view=image-tools');
  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByRole('button', { name: 'Сверить образы релиза', exact: true }).click();
  const batch = page.getByRole('form', { name: 'Сверка образов релиза' });
  await batch
    .getByRole('textbox', { name: 'Образы и платформы' })
    .fill(
      `${a.sbom.image} ${a.sbom.platform}\n${a.sbom.image} linux/arm64\n${b.sbom.image} ${b.sbom.platform}`,
    );
  const verify = batch.getByRole('button', { name: 'Сверить', exact: true });
  await verify.focus();
  await page.keyboard.press('Enter');
  await expect(batch.getByRole('link', { name: 'Открыть отчёт — строка 1' })).toHaveAttribute(
    'href',
    `/scans/${aId}`,
  );
  await expect(batch.getByText('Отчёт для другой платформы:')).toBeVisible();
  await expect(batch.getByText('На загруженных страницах отчёта нет.')).toHaveCount(1);
  expect(reads.some((url) => url.searchParams.get('cursor') === nextHistoryCursor)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 760 });
  failComparisonHistory = true;
  const compareHistoryStart = reads.length;
  await page.getByRole('link', { name: 'Сравнить проверки' }).click();
  const more = page.getByRole('button', { name: 'Загрузить ещё проверки' });
  await more.focus();
  expect(historyCursorsSince(compareHistoryStart)).toEqual([null, null]);
  await expect(page.getByText('Не удалось загрузить историю.', { exact: true })).toHaveCount(0);
  const originalButton = await more.elementHandle();
  const continuationStart = reads.length;
  const expectUnappliedPair = async () => {
    await expect(page).toHaveURL('/scans/compare');
    expect(scanReadsSince(0)).toEqual([]);
  };

  await page.keyboard.press('Enter');
  const failure = page.getByText('Не удалось загрузить историю.', { exact: true });
  await expect(failure).toBeVisible();
  await expect(more).toBeFocused();
  expect(await more.evaluate((button, original) => button === original, originalButton)).toBe(true);
  expect(historyCursorsSince(continuationStart)).toEqual([nextHistoryCursor]);
  await expectUnappliedPair();

  await page.keyboard.press('Enter');
  const complete = page.getByRole('button', { name: 'Все проверки загружены' });
  await expect(complete).toBeFocused();
  expect(await complete.evaluate((button, original) => button === original, originalButton)).toBe(true);
  await expect(complete).toHaveAttribute('aria-disabled', 'true');
  await expect(failure).toHaveCount(0);
  expect(historyCursorsSince(continuationStart)).toEqual([nextHistoryCursor, nextHistoryCursor]);
  await expectUnappliedPair();

  await chooseScan(page, 'A', aId);
  await chooseScan(page, 'B', bId);
  await expectUnappliedPair();
  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  await expect(page).toHaveURL(pair(aId, bId));
  await expect(page.getByRole('heading', { name: 'Сборки A → B' })).toBeVisible();
  expect(reads.filter((url) => url.pathname === `${list}/${aId}`)).toHaveLength(2);
  await expect(page.getByText('Не удалось загрузить отчёты.', { exact: true })).toHaveCount(0);
  const before = page.getByRole('region', { name: 'Паспорт A' });
  const after = page.getByRole('region', { name: 'Паспорт B' });
  await expect(before.getByText(a.status.digest, { exact: true })).toBeVisible();
  await expect(after.getByText(b.status.digest, { exact: true })).toBeVisible();
  const cve = page.getByRole('region', { name: 'Уязвимости (CVE)' });
  await cve.getByText('Только в A', { exact: true }).click();
  await expect(cve.getByText('CVE-2099-1001', { exact: true })).toBeVisible();
  expect(reads.filter((url) => url.searchParams.get('cursor') === 'next/opaque')).toHaveLength(2);
  const note = page.getByRole('textbox', { name: 'Заметка к паре' });
  await note.fill('Обновил example-web');
  await page.getByRole('button', { name: 'Сохранить заметку' }).click();
  await expect(page.getByText('Заметка сохранена', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(pair(aId, bId));
  await page.reload();
  await expect(note).toHaveValue('Обновил example-web');
  const secondTab = await context.newPage();
  await secondTab.goto(pair(aId, bId));
  const secondNote = secondTab.getByRole('textbox', { name: 'Заметка к паре' });
  await expect(secondNote).toHaveValue('Обновил example-web');
  await secondNote.fill('Выпуск остановлен');
  await secondTab.getByRole('button', { name: 'Сохранить заметку' }).click();
  await expect(note).toHaveValue('Выпуск остановлен');
  await note.fill('Проверить новую сборку');
  await secondNote.fill('Ожидаем исправления');
  await secondTab.getByRole('button', { name: 'Сохранить заметку' }).click();
  await expect(note).toHaveValue('Проверить новую сборку');
  await secondTab.close();
  await page.reload();
  await expect(note).toHaveValue('Ожидаем исправления');
  await expect(before.getByText(a.status.digest, { exact: true })).toBeVisible();
  await expect(after.getByText(b.status.digest, { exact: true })).toBeVisible();
  await expect(choice(page, 'B')).toHaveText(`Проверка из ссылки · ${bId}`);
  await chooseScan(page, 'B', aId);
  await chooseScan(page, 'B', bId);
  await page.getByRole('button', { name: 'Поменять A и B' }).click();
  await expect(choice(page, 'A')).toHaveText(`Проверка из ссылки · ${bId}`);
  await expect(page).toHaveURL(pair(aId, bId));
  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  await expect(page).toHaveURL(pair(bId, aId));
  await expect(before.getByText(b.status.digest, { exact: true })).toBeVisible();
  await expect(note).toHaveValue('');
  await cve.getByText('Только в B', { exact: true }).click();
  await expect(cve.getByText('CVE-2099-1001', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'По пакетам' }).click();
  await page.locator('summary').filter({ hasText: 'npm / example-web' }).click();
  const change = page.getByRole('region', { name: 'Оценки по источникам: CVE-2099-1002' });
  await expect(change.getByText('Сохранённые источники: ghsa')).toBeVisible();
  await expect(change.getByText('Сохранённые источники: nvd')).toBeVisible();
  await expect(change.getByText(/Наборы источников различаются/)).toBeVisible();
  const vulnEvidence = `/scans/${aId}#scan-evidence?kind=vuln&id=a-CVE-2099-1001`;
  const vulnLink = page.getByRole('link', { name: 'Открыть CVE-2099-1001, example-web 1.0.0 в отчёте B' });
  await expect(vulnLink).toHaveAttribute('href', vulnEvidence);
  const expectedVulnReads = [
    `${list}/${aId}`,
    `${list}/${aId}/vuln?limit=50&sort=severity%3Adesc&view=report-v1`,
    `${list}/${aId}/vuln?cursor=next%2Fopaque&limit=50&sort=severity%3Adesc&view=report-v1`,
  ];
  const vulnStart = reads.length;
  await vulnLink.click();
  await expect(page).toHaveURL(vulnEvidence);
  const evidenceHeading = page.getByRole('heading', { name: 'Находка из отчёта CVE' });
  const selectedFinding = page.getByRole('list', { name: 'Выбранная находка' });
  await expect(evidenceHeading).toBeFocused();
  await expect(selectedFinding).toContainText('CVE-2099-1001');
  await expect(selectedFinding).not.toContainText('CVE-2099-1002');
  expect(scanReadsSince(vulnStart)).toEqual(expectedVulnReads);

  const reloadStart = reads.length;
  await page.reload();
  await expect(selectedFinding).toContainText('CVE-2099-1001');
  expect(scanReadsSince(reloadStart)).toEqual(expectedVulnReads);

  const sbomEvidence = `/scans/${bId}#scan-evidence?kind=sbom&ecosystem=npm&name=example-web`;
  const expectedSbomReads = [`${list}/${bId}`, `${list}/${bId}/sbom?limit=50&sort=name%3Aasc&view=report-v1`];
  const sbomRecord = page.getByRole('region', { name: 'Запись из SBOM' });
  const sbomStart = reads.length;
  await page.goto(`${sbomEvidence}&version=2.0.0`);
  await expect(sbomRecord.locator('dd')).toHaveText(['example-web · npm', '2.0.0']);
  expect(scanReadsSince(sbomStart)).toEqual(expectedSbomReads);

  const mismatchedStart = reads.length;
  await page.goto(`${sbomEvidence}&version=1.0.0`);
  await expect(sbomRecord.getByText('Запись отчёта недоступна.', { exact: true })).toBeVisible();
  await expect(sbomRecord.locator('dd')).toHaveCount(0);
  expect(scanReadsSince(mismatchedStart)).toEqual(expectedSbomReads);

  const malformedStart = reads.length;
  await page.goto(`/scans/${aId}#scan-evidence?kind=vuln`);
  await expect(page.getByRole('heading', { name: 'Запись из отчёта', exact: true })).toBeFocused();
  await expect(page.getByText('Запись отчёта недоступна.', { exact: true })).toBeVisible();
  await expect(selectedFinding).toHaveCount(0);
  expect(scanReadsSince(malformedStart)).toEqual([]);

  for (const code of [404, 403]) {
    missingCode = code;
    const count = reads.filter((url) => /\/(sbom|vuln)$/.test(url.pathname)).length;
    await page.goto(pair(aId, missing));
    await expect(page.getByText('Пара недоступна. Выберите две проверки из своей истории.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Сборки A → B' })).toHaveCount(0);
    await expect(page.getByText(a.status.digest, { exact: true })).toHaveCount(0);
    await expect(note).toHaveCount(0);
    expect(reads.filter((url) => /\/(sbom|vuln)$/.test(url.pathname))).toHaveLength(count);
    await page.goto(`/scans/${missing}#scan-evidence?kind=vuln&id=a-CVE-2099-1001`);
    await expect(page.getByText('Запись отчёта недоступна.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Выбранная находка' })).toHaveCount(0);
    expect(reads.filter((url) => /\/(sbom|vuln)$/.test(url.pathname))).toHaveLength(count);
  }
  expect(rejected).toEqual([]);
  expect(
    reads
      .filter((url) => /\/(sbom|vuln)$/.test(url.pathname))
      .every((url) =>
        [...url.searchParams.keys()].every((name) => ['view', 'sort', 'limit', 'cursor'].includes(name)),
      ),
  ).toBe(true);
});

const otherOwner = { id: 'comparison-other-owner', email: 'comparison-other-owner@example.invalid' };
const e4Password = 'synthetic-e4-password';
const authPath = '/api/v1/auth';
const reportPath = (id: string) => `/scans/${id}`;
const reportLink = (page: Page, id: string) =>
  page.getByRole('link', { name: new RegExp(`^Открыть отчёт: .*${id}$`) });
const sbomSection = (page: Page) => page.getByLabel('Пакеты SBOM', { exact: true });
const sbomExport = (page: Page) =>
  page.getByRole('button', { name: 'Скачать полный SBOM (JSON)', exact: true });
const unavailableReport = 'Не удалось загрузить статус проверки.';

async function mockPrivateReports(context: BrowserContext, baseURL: string | undefined) {
  expect(baseURL).toBe('http://127.0.0.1:4179');
  const accounts = {
    first: { user: owner, id: aId, report: a },
    second: { user: otherOwner, id: bId, report: b },
  };
  const session: { owner: keyof typeof accounts | null } = { owner: 'first' };
  const rejected: string[] = [];
  const requests: { method: string; path: string; owner: typeof session.owner }[] = [];
  let held:
    | { matches: (url: URL) => boolean; wait: Promise<void>; request?: Request; fulfilled?: boolean }
    | undefined;
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname;
    const sessionOwner = session.owner;
    const account = sessionOwner && accounts[sessionOwner];
    const json = (body: object, status = 200) =>
      route.fulfill({ json: body, status, headers: { 'cache-control': 'no-store' } });
    const deny = () => {
      rejected.push(`${method} ${url.origin === baseURL ? path : url.origin}`);

      return route.abort();
    };

    if (url.origin !== baseURL) {
      return deny();
    }

    if (!path.startsWith('/api/')) {
      return method === 'GET' ? route.continue() : deny();
    }

    requests.push({ method, path, owner: sessionOwner });

    if (method === 'POST' && path === `${authPath}/logout`) {
      session.owner = null;

      return route.fulfill({ status: 204 });
    }

    if (method === 'POST' && path === `${authPath}/login`) {
      const credentials = request.postDataJSON();

      if (account || credentials?.email !== otherOwner.email || credentials?.password !== e4Password) {
        return deny();
      }

      session.owner = 'second';

      return json(otherOwner);
    }

    if (method !== 'GET') {
      return deny();
    }

    if (path === `${authPath}/me`) {
      return account ? json(account.user) : json({}, 401);
    }

    if (path === `${authPath}/password-reset/status`) {
      return json({ available: false, reason: 'DELIVERY_NOT_CONFIGURED', action: 'CONTACT_OPERATOR' });
    }

    if (path === `${authPath}/report-preferences`) {
      return account
        ? json({ subject: account.user.id, language: 'original', autoSummary: false, revision: null })
        : json({}, 401);
    }

    if (path !== list && !path.startsWith(`${list}/`)) {
      return deny();
    }

    if (!account) {
      return json({}, 401);
    }

    const { id, report } = account;

    if (path === list) {
      const { state, platform, digest, imageReference } = report.status;

      return json({
        scans: [{ scanId: id, state, platform, digest, targetLabel: imageReference }],
        nextCursor: null,
      });
    }

    const [scanId, ...suffix] = path.slice(list.length + 1).split('/');

    if (scanId !== id) {
      return json({}, 404);
    }

    const kind = suffix.join('/');
    const params = url.searchParams;
    const limit = Number(params.get('limit'));
    const reply = (body: object) => {
      const pending = held;

      if (!pending || pending.request || !pending.matches(url)) {
        return json(body);
      }

      // Capture the authorized response at request time, not under the session at release time.
      pending.request = request;

      return pending.wait.then(async () => {
        await json(body);
        pending.fulfilled = true;
      });
    };

    if (!kind) {
      return reply({ ...report.status, scanId });
    }

    if (kind === 'llm/context' || kind === 'llm/readiness' || kind === 'llm/chat/context') {
      return json({}, 403);
    }

    if (params.get('view') !== 'report-v1' || params.has('cursor')) {
      return deny();
    }

    if (kind === 'vuln' && limit === 7) {
      const count = report.vuln.findingCount;

      return reply({
        ...report.vuln,
        page: {
          version: 1,
          limit,
          offset: 0,
          returnedCount: count,
          totalCount: count,
          matchedCount: count,
          sort: 'severity:desc',
          filters: { severity: null },
        },
      });
    }

    if (kind === 'sbom' && (limit === 25 || limit === 50)) {
      const count = report.sbom.componentCount;

      return reply({
        ...report.sbom,
        page: {
          version: 1,
          limit,
          offset: 0,
          returnedCount: count,
          totalCount: count,
          matchedCount: count,
          sort: 'name:asc',
          filters: { ecosystem: null, name: null },
        },
      });
    }

    return deny();
  });

  return {
    session,
    requests,
    rejected,
    holdNext(matches: (url: URL) => boolean) {
      let release!: () => void;
      const wait = new Promise<void>((resolve) => {
        release = resolve;
      });
      const pending: NonNullable<typeof held> = { matches, wait };
      held = pending;

      return { pending, release };
    },
  };
}

async function expectPrivateCardAbsent(page: Page) {
  await expect(page.getByRole('tablist', { name: 'Разделы отчёта', includeHidden: true })).toHaveCount(0);
  await expect(sbomSection(page)).toHaveCount(0);
  await expect(page.getByText(a.status.digest, { exact: true })).toHaveCount(0);
  await expect(page.getByText('CVE-2099-1001', { exact: true })).toHaveCount(0);
  await expect(page.getByText('example-compat', { exact: true })).toHaveCount(0);
  await expect(sbomExport(page)).toHaveCount(0);
}

async function expectOwnReportAndDownload(
  page: Page,
  id: string,
  report: typeof a,
  cve: string,
  pkg: string,
) {
  await expect(page).toHaveURL(reportPath(id));
  await expect(page.getByRole('tab', { name: 'Находки и исправления' })).toBeVisible();
  await expect(page.getByText(cve, { exact: true })).toBeVisible();
  const inventory = sbomSection(page);
  await inventory.getByText('Пакеты образа (SBOM)', { exact: true }).click();
  await expect(inventory.getByText(pkg, { exact: true })).toBeVisible();
  const button = sbomExport(page);
  await expect(button).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(download.suggestedFilename()).toBe(`sbom-${id}.json`);
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toMatchObject({
    scanId: id,
    digest: report.status.digest,
    componentCount: report.sbom.componentCount,
    components: report.sbom.components,
  });
}

test('TM-02/E4: logout and Back hide the owner report and cancel an in-flight SBOM download', async ({
  page,
  context,
  baseURL,
}) => {
  const api = await mockPrivateReports(context, baseURL);
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  await page.goto('/scans');
  await expect(reportLink(page, aId)).toBeVisible();
  await expect(reportLink(page, bId)).toHaveCount(0);
  await reportLink(page, aId).click();
  await expectOwnReportAndDownload(page, aId, a, 'CVE-2099-1001', 'example-compat');
  expect(downloads).toEqual([`sbom-${aId}.json`]);

  const late = api.holdNext(
    (url) => url.pathname === `${list}/${aId}/sbom` && url.searchParams.get('limit') === '50',
  );
  try {
    await sbomExport(page).click();
    await expect(page.getByRole('button', { name: 'Готовим SBOM…', exact: true })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect.poll(() => !!late.pending.request).toBe(true);
    const beforeLogout = api.requests.length;
    await page.getByRole('button', { name: 'Выйти', exact: true }).click();
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible();
    await expectPrivateCardAbsent(page);

    await page.goBack();
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible();
    await expectPrivateCardAbsent(page);
    expect(api.requests.slice(beforeLogout).filter(({ path }) => path.startsWith(list))).toEqual([]);
    await expect.poll(() => late.pending.request?.failure()?.errorText).toBe('net::ERR_ABORTED');

    await page.getByLabel('Email', { exact: true }).fill(otherOwner.email);
    await page.getByLabel('Пароль', { exact: true }).fill(e4Password);
    const [foreignStatus] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === `${list}/${aId}`),
      page.getByRole('button', { name: 'Войти', exact: true }).click(),
    ]);
    expect(foreignStatus.status()).toBe(404);
    await expect(page).toHaveURL(reportPath(aId));
    const denied = page.getByText(unavailableReport, { exact: true });
    await expect(denied).toBeVisible();
    await expectPrivateCardAbsent(page);
    late.release();
    await expect.poll(() => late.pending.fulfilled).toBe(true);
    await expect(denied).toBeVisible();
    await expectPrivateCardAbsent(page);
    expect(
      api.requests.filter(({ owner, path }) => owner === 'second' && path.startsWith(`${list}/${aId}`)),
    ).toEqual([{ method: 'GET', owner: 'second', path: `${list}/${aId}` }]);
    expect(downloads).toEqual([`sbom-${aId}.json`]);
  } finally {
    late.release();
  }

  await page
    .getByRole('navigation', { name: 'Разделы сканирования' })
    .getByRole('link', { name: 'Мои проверки' })
    .click();
  await expect(reportLink(page, bId)).toBeVisible();
  await expect(reportLink(page, aId)).toHaveCount(0);
  await reportLink(page, bId).click();
  await expectOwnReportAndDownload(page, bId, b, 'CVE-2099-1003', 'example-parser');
  expect(downloads).toEqual([`sbom-${aId}.json`, `sbom-${bId}.json`]);
  expect(api.rejected).toEqual([]);
});

test('TM-02/E4: an in-place owner change cancels the previous owner’s report request', async ({
  page,
  context,
  baseURL,
}) => {
  const api = await mockPrivateReports(context, baseURL);
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  await page.clock.install();
  await page.goto('/scans');
  const late = api.holdNext((url) => url.pathname === `${list}/${aId}`);
  try {
    await reportLink(page, aId).click();
    await expect(page).toHaveURL(reportPath(aId));
    await expect(page.getByText('Загружаем отчёт…', { exact: true })).toBeVisible();
    await expect.poll(() => !!late.pending.request).toBe(true);

    // Simulate the session changing elsewhere; the page learns it through its normal /me refresh.
    api.session.owner = 'second';
    await page.clock.fastForward(30_001);
    await expect(page).toHaveURL(reportPath(aId));
    const denied = page.getByText(unavailableReport, { exact: true });
    await expect(denied).toBeVisible();
    await expectPrivateCardAbsent(page);
    await expect.poll(() => late.pending.request?.failure()?.errorText).toBe('net::ERR_ABORTED');
    late.release();
    await expect.poll(() => late.pending.fulfilled).toBe(true);
    await expect(denied).toBeVisible();
    await expectPrivateCardAbsent(page);
  } finally {
    late.release();
  }
  expect(api.requests.filter(({ path }) => path.startsWith(`${list}/${aId}`))).toEqual([
    { method: 'GET', owner: 'first', path: `${list}/${aId}` },
    { method: 'GET', owner: 'second', path: `${list}/${aId}` },
  ]);
  expect(downloads).toEqual([]);
  expect(api.rejected).toEqual([]);
});

test('demo is offline, has keyboard-operable detail and keeps independent SBOM at 320 px', async ({
  page,
  context,
  baseURL,
}) => {
  const rejected: string[] = [];
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());

    if (url.origin !== baseURL || url.pathname.startsWith('/api/') || route.request().method() !== 'GET') {
      rejected.push(url.pathname);

      return route.abort();
    }

    return route.continue();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writes: [] as string[],
        writeText(text: string) {
          this.writes.push(text);

          return Promise.reject(new Error('Clipboard unavailable'));
        },
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/demo/scans/compare');
  await expect(choice(page, 'A')).toBeEnabled();
  const link = page.getByRole('link', { name: 'Обновление пакета' });
  await link.focus();
  await page.keyboard.press('Enter');
  const cve = page.getByRole('region', { name: 'Уязвимости (CVE)' });
  const removed = cve.getByText('Только в A', { exact: true }).locator('..');
  await expect(removed).toBeVisible();
  await removed.focus();
  await page.keyboard.press('Enter');
  await expect(cve.getByText('CVE-2099-1001', { exact: true })).toBeVisible();
  await expect(page.getByText(compareDemoRevision)).toHaveCount(0);
  const copyLink = page.getByRole('button', { name: 'Скопировать ссылку', exact: true });
  await copyLink.press('Enter');
  const clipboardError = page.getByText('Не удалось скопировать ссылку. Скопируйте её из адресной строки.');
  await expect(clipboardError).toBeVisible();
  await expect(copyLink).toBeFocused();
  const byPackage = page.getByRole('button', { name: 'По пакетам' });
  await byPackage.focus();
  await page.keyboard.press('Enter');
  await expect(byPackage).toHaveAttribute('aria-pressed', 'true');
  const packages = page.getByRole('region', { name: 'Пакеты', exact: true });
  await packages.locator('summary').filter({ hasText: 'npm / example-web' }).click();
  await expect(packages.getByText('CVE-2099-1001', { exact: true })).toBeVisible();
  await expect(packages.getByText('CVE-2099-1002', { exact: true })).toBeVisible();
  const changesOnly = packages.getByRole('checkbox', { name: 'Только изменения' });
  await changesOnly.focus();
  await page.keyboard.press('Space');
  await expect(changesOnly).toBeChecked();
  await expect(packages.getByText('deb / base-files')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await packages.getByRole('link', { name: 'Открыть example-web 2.0.0 в SBOM B' }).click();
  await expect(page.getByRole('heading', { name: 'Запись из SBOM' })).toBeFocused();
  await expect(page.getByRole('region', { name: 'Запись из SBOM' })).toContainText('2.0.0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goBack();
  await expect(byPackage).toHaveAttribute('aria-pressed', 'true');
  await expect(changesOnly).toBeChecked();
  await packages.getByRole('link', { name: 'Открыть результаты CVE в отчёте B' }).click();
  await expect(page).toHaveURL(`/demo/scans/${compareDemoIds.b}#scan-report-vulnerabilities`);
  await expect(page.getByRole('heading', { name: 'Уязвимости', exact: true })).toBeFocused();
  await page.goBack();
  await page.getByRole('button', { name: 'По категориям' }).click();
  await expect(cve).toBeVisible();

  await page.getByRole('link', { name: 'Открыть отчёт A' }).click();
  await expect(page).toHaveURL(`/demo/scans/${compareDemoIds.a}`);
  await expect(page.getByText('CVE-2099-1001', { exact: false }).first()).toBeVisible();
  const reportModes = page.getByRole('group', { name: 'Представление уязвимостей' });
  const groupPackages = reportModes.getByRole('button', { name: 'По пакетам' });
  await groupPackages.focus();
  await page.keyboard.press('Enter');
  const grouped = page.getByRole('list', { name: 'Пакеты с находками' });
  const packageSummary = grouped.locator('summary').filter({ hasText: 'example-web' });
  await packageSummary.click();
  await expect(grouped.getByText(/Исправление указано: 1 · Исправление не указано: 1/)).toBeVisible();
  await expect(grouped.getByRole('link', { name: /Открыть находку CVE-2099-1001/ })).toBeVisible();
  const packageCopy = packageSummary.locator('..').getByRole('button', {
    name: 'Скопировать черновик задачи по пакету',
  });
  const manualCopy = page.getByRole('textbox', { name: 'Текст для ручного копирования' });
  await expect(manualCopy).toHaveCount(0);
  await packageCopy.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.locator('[data-sonner-toast]').filter({ hasText: 'браузер запретил доступ' }),
  ).toBeVisible();
  await expect(manualCopy).toHaveCount(0);
  const draft = await page.evaluate(
    () => (navigator.clipboard as Clipboard & { writes: string[] }).writes.at(-1)!,
  );
  expect(draft).toMatch(/^\[ДЕМО\] Черновик задачи по пакету\n/);
  const draftLines = draft.split('\n');
  expect(draftLines).toContain('Пакет: example-web');
  expect(draftLines.filter((line) => line.startsWith('Установленная версия:'))).toEqual([
    'Установленная версия: 1.0.0',
    'Установленная версия: 1.0.0',
  ]);
  for (const id of ['a-CVE-2099-1001', 'a-CVE-2099-1002']) {
    expect(draftLines).toContain(
      `Открыть находку: /demo/scans/${compareDemoIds.a}#scan-evidence?kind=vuln&id=${id}`,
    );
  }
  await expect(packageCopy).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await reportModes.getByRole('button', { name: 'Список' }).click();
  await expect(manualCopy).toHaveCount(0);
  const details = page.getByRole('button', { name: 'Подробности находки' }).first();
  await details.press('Enter');
  const layer = page.getByRole('dialog').getByRole('region', { name: 'Слой пакета' });
  await expect(layer).toContainText('Не сохранён в этом отчёте.');
  await page.keyboard.press('Escape');
  await expect(details).toBeFocused();
  await page.getByText('Сверить образ', { exact: true }).click();
  const verification = page.getByRole('form', { name: 'Сверка образа' });
  await verification
    .getByRole('textbox', { name: 'Ссылка на манифест указанной платформы' })
    .fill(a.sbom.image);
  const platform = verification.getByRole('textbox', { name: 'Платформа' });
  await platform.fill(a.sbom.platform);
  await platform.press('Enter');
  await expect(verification.getByRole('status')).toContainText('Совпали сохранённые идентификаторы.');
  await page.getByText('Сверить образ', { exact: true }).click();
  const taskCopy = page.getByRole('button', { name: /^Скопировать для задачи: CVE-2099-1001/ });
  await taskCopy.focus();
  await page.keyboard.press('Enter');
  const preview = page.getByRole('textbox', { name: 'Текст для задачи' });
  await expect(preview).toHaveValue(/Пакет: example-web\nУстановленная версия: 1\.0\.0/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await taskCopy.click();
  const pathButton = page.getByRole('button', { name: /^Путь зависимости: CVE-2099-1001/ });
  const path = page.getByRole('list', { name: 'Подтверждённый путь зависимостей' });
  await expect(path).toHaveCount(0);
  await pathButton.focus();
  await page.keyboard.press('Enter');
  await expect(pathButton).toBeFocused();
  await expect(path.getByRole('listitem')).toHaveText([/Образ/, /example-compat/, /example-web/]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goBack();
  await page.getByRole('link', { name: 'Неполная проверка' }).click();
  await expect(cve.getByText(/DB_UNAVAILABLE/)).toBeVisible();
  await expect(cve.getByText('Только в B', { exact: true })).toHaveCount(0);
  const sbom = page.getByRole('region', { name: 'Состав пакетов (SBOM)' });
  await sbom.getByText('Сменилась версия', { exact: true }).click();
  await expect(sbom.getByText('1.0.0 → 2.0.0')).toBeVisible();
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 760 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  expect(rejected).toEqual([]);
});

test('reports denied coverage copy without a manual field and retries only on request, offline', async ({
  context,
  page,
  baseURL,
}) => {
  const rejected: string[] = [];
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.origin === baseURL && !url.pathname.startsWith('/api/') && request.method() === 'GET') {
      return route.continue();
    }

    rejected.push(`${request.method()} ${url.pathname}`);

    return route.abort();
  });
  await page.addInitScript(() => {
    const writes: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writes,
        async writeText(text: string) {
          writes.push(text);

          if (writes.length === 1) {
            throw new DOMException('Denied', 'NotAllowedError');
          }
        },
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(`/demo/scans/${compareDemoIds.a}`);
  const openCoverage = page.getByRole('tab', { name: 'Что проверено' });
  const copy = page.getByRole('button', { name: 'Скопировать охват проверки' });
  await expect(openCoverage).toBeVisible();
  await expect(copy).toHaveCount(0);
  await openCoverage.press('Enter');
  await expect(copy).toBeVisible();
  await copy.press('Enter');
  const preview = page.getByRole('textbox', { name: 'Текст для ручного копирования' });
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toBeVisible();
  await expect(preview).toHaveCount(0);
  await expect(copy).toBeFocused();
  const writes = () => page.evaluate(() => (navigator.clipboard as Clipboard & { writes: string[] }).writes);
  const [text] = await writes();
  expect(await writes()).toHaveLength(1);
  expect(text).toMatch(/^\[ДЕМО\] Охват проверки · сохранённый отчёт\n/);
  expect(text).toContain(`Digest: ${a.status.digest}`);
  expect(text).toContain('Платформа: linux/amd64');
  expect(text).toContain('не гарантия безопасности');
  expect(text).not.toContain('CVE-2099-1001');
  await copy.press('Enter');
  await expect.poll(writes).toEqual([text, text]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('tab', { name: 'Находки и исправления' }).click();
  await expect(copy).toHaveCount(0);
  await expect(preview).toHaveCount(0);
  await openCoverage.click();
  await expect(copy).toBeVisible();
  await expect(preview).toHaveCount(0);
  expect(rejected).toEqual([]);
});

test('follows a selected CVE and navigates from the timeline to same-digest reassessment, offline', async ({
  page,
  context,
  baseURL,
}) => {
  const rejected: string[] = [];
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.origin === baseURL && !url.pathname.startsWith('/api/') && request.method() === 'GET') {
      return route.continue();
    }

    rejected.push(`${request.method()} ${url.pathname}`);

    return route.abort();
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(`/demo/scans/${compareDemoIds.a}`);
  const followupLink = page.getByRole('link', { name: /Сравнить находку CVE-2099-1001/ });
  await followupLink.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Выберите проверку B для этой находки.')).toBeVisible();
  await expect(choice(page, 'A')).toContainText(compareDemoIds.a);
  await chooseScan(page, 'B', compareDemoIds.b);
  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  const focus = page.getByRole('region', { name: 'Сравнение выбранной находки' });
  await expect(page).toHaveURL(`${pair(compareDemoIds.a, compareDemoIds.b, true)}&finding=a-CVE-2099-1001`);
  await expect(focus.getByText('CVE-2099-1001', { exact: true })).toBeVisible();
  await expect(focus.getByText('Только в отчёте A.', { exact: true })).toBeVisible();
  await expect(focus.getByText('2.0.0', { exact: true })).toBeVisible();
  const config = page.getByRole('region', { name: 'Настройки образа: USER' });
  await expect(config.getByText('DEFAULT_ROOT', { exact: true })).toBeVisible();
  await expect(config.getByText(/ненулевой числовой UID/i)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto('/demo/scans');
  await page.getByRole('link', { name: 'Хронология проверок' }).click();
  await expect(page.getByRole('heading', { name: 'Хронология проверок' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Сохранённые проверки' }).getByRole('status')).toHaveText(
    'Сборки: 2 · Проверки: 4',
  );
  for (const [name, value] of [
    ['Репозиторий', 'registry-1.docker.io/example/compare-demo'],
    ['Платформа', 'linux/amd64'],
  ]) {
    const filter = page.getByRole('combobox', { name });
    await filter.focus();
    await page.keyboard.press('ArrowDown');
    const menu = page.getByRole('listbox');
    await expect(menu.getByRole('option', { name: value, exact: true })).toBeFocused();
    await expect(menu).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(filter).toBeFocused();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page
    .getByRole('link', {
      name: `Сравнить проверки этой сборки: от ${compareDemoIds.b} к ${compareDemoIds.reassessment}`,
    })
    .click();
  const standardCve = page.getByRole('region', { name: 'Уязвимости (CVE)' });
  await expect(standardCve.getByText(/разные релизы базы CVE/)).toBeVisible();
  await expect(standardCve.getByText('Только в B', { exact: true })).toHaveCount(0);
  await standardCve.getByRole('link', { name: 'Посмотреть переоценку той же сборки' }).click();
  await expect(page).toHaveURL(`${pair(compareDemoIds.b, compareDemoIds.reassessment, true)}&mode=db`);
  const reassessment = page.getByRole('region', { name: 'Переоценка одной сборки (CVE)' });
  await reassessment.getByText('Только в B', { exact: true }).click();
  await expect(reassessment.getByText('CVE-2099-1004', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Состав пакетов (SBOM)' }).getByText('Без изменений: 3.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Поменять A и B' }).click();
  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  await expect(page).toHaveURL(`${pair(compareDemoIds.reassessment, compareDemoIds.b, true)}&mode=db`);
  await reassessment.getByText('Только в A', { exact: true }).click();
  await expect(reassessment.getByText('CVE-2099-1004', { exact: true })).toBeVisible();
  await reassessment.getByRole('link', { name: 'Обычное сравнение CVE' }).click();
  await expect(standardCve.getByText(/разные релизы базы CVE/)).toBeVisible();
  expect(rejected).toEqual([]);
});

test('swap hover keeps dark contrast and does not style a disabled action', async ({
  page,
  context,
  baseURL,
}) => {
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());

    return url.origin === baseURL && !url.pathname.startsWith('/api/') && route.request().method() === 'GET'
      ? route.continue()
      : route.abort();
  });
  await page.goto(pair(compareDemoIds.a, compareDemoIds.b, true));
  const swap = page.getByRole('button', { name: 'Поменять A и B' });
  await expect(swap).toHaveCSS('background-color', 'rgb(31, 32, 39)');
  await swap.hover();
  await expect(swap).toHaveCSS('background-color', 'rgb(50, 51, 61)');
  await expect(swap).toHaveCSS('color', 'rgb(247, 247, 244)');
  await page.getByRole('button', { name: 'Сравнить', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(swap).toBeFocused();
  await expect(swap).toHaveCSS('outline-style', 'solid');
  await expect(swap).toHaveCSS('outline-color', 'rgb(213, 251, 87)');
  await chooseScan(page, 'B', compareDemoIds.a);
  await expect(swap).toBeDisabled();
  await swap.hover();
  await expect(swap).toHaveCSS('background-color', 'rgb(31, 32, 39)');
});

test.describe('touch interaction', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 760 } });

  test('swap does not retain hover after a tap', async ({ page, context, baseURL }) => {
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());

      return url.origin === baseURL && !url.pathname.startsWith('/api/') && route.request().method() === 'GET'
        ? route.continue()
        : route.abort();
    });
    await page.goto(pair(compareDemoIds.a, compareDemoIds.b, true));
    const swap = page.getByRole('button', { name: 'Поменять A и B' });
    await swap.tap();
    await expect(choice(page, 'A')).toContainText(compareDemoIds.b);
    await expect(page).toHaveURL(pair(compareDemoIds.a, compareDemoIds.b, true));
    await expect(swap).toHaveCSS('background-color', 'rgb(31, 32, 39)');
  });
});

test('comparison picks distinct checks with the same digest at 320 px and submits only a complete pair', async ({
  page,
  context,
  baseURL,
}) => {
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());

    return url.origin === baseURL && !url.pathname.startsWith('/api/') && route.request().method() === 'GET'
      ? route.continue()
      : route.abort();
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/demo/scans/compare');
  const submit = page.getByRole('button', { name: 'Сравнить', exact: true });
  const aChoice = choice(page, 'A');
  const bChoice = choice(page, 'B');
  await submit.focus();
  await page.keyboard.press('Enter');
  const errorA = 'Выберите исходную проверку A.';
  const errorB = 'Выберите повторную проверку B.';
  await expect(page.getByRole('alert')).toHaveText([errorA, errorB]);
  await expect(aChoice).toBeFocused();
  await expect(aChoice).toHaveAccessibleDescription(errorA);
  await expect(aChoice).toHaveAttribute('aria-invalid', 'true');
  await expect(bChoice).toHaveAccessibleDescription(errorB);
  await expect(bChoice).toHaveAttribute('aria-invalid', 'true');

  await chooseScan(page, 'A', compareDemoIds.a);
  await submit.click();
  await expect(bChoice).toBeFocused();
  await expect(bChoice).toHaveAccessibleDescription(errorB);
  await expect(aChoice).not.toHaveAttribute('aria-invalid');

  await page.keyboard.press('Enter');
  const menu = page.getByRole('listbox');
  await expect(menu).toBeInViewport({ ratio: 1 });
  const placeholder = menu.getByRole('option', { name: 'Выберите проверку' });
  await expect(placeholder).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(scanOption(menu, compareDemoIds.partial)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(bChoice).toBeFocused();
  await expect(bChoice).toHaveText('Выберите проверку');

  await page.keyboard.press('ArrowDown');
  const shortDigest = b.status.digest?.slice(7, 15) ?? '';
  for (const id of [compareDemoIds.b, compareDemoIds.reassessment, compareDemoIds.partial]) {
    await expect(scanOption(menu, id)).toContainText(shortDigest);
  }
  await page.keyboard.press('ArrowDown');
  await expect(scanOption(menu, compareDemoIds.partial)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(scanOption(menu, compareDemoIds.reassessment)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(bChoice).toBeFocused();
  await expect(bChoice).toContainText(compareDemoIds.reassessment);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page).toHaveURL('/demo/scans/compare');

  await chooseScan(page, 'B', compareDemoIds.partial);
  await chooseScan(page, 'B', compareDemoIds.b);
  await expect(page).toHaveURL('/demo/scans/compare');
  await expect(page.getByRole('heading', { name: 'Сборки A → B' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await submit.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(pair(compareDemoIds.a, compareDemoIds.b, true));
  await expect(page.getByRole('heading', { name: 'Сборки A → B' })).toBeVisible();

  const reportB = page
    .getByRole('region', { name: 'Сборки A → B' })
    .getByRole('link', { name: 'Открыть отчёт B', exact: true });
  const expectComparison = async (appliedB: string, selectedB = appliedB) => {
    await expect(page).toHaveURL(pair(compareDemoIds.a, appliedB, true));
    await expect(aChoice).toContainText(compareDemoIds.a);
    await expect(bChoice).toContainText(selectedB);
    await expect(reportB).toHaveAttribute('href', `/demo/scans/${appliedB}`);
    await expect(reportB).toBeVisible();
  };

  await chooseScan(page, 'B', compareDemoIds.partial);
  await expectComparison(compareDemoIds.b, compareDemoIds.partial);
  await submit.click();
  await expectComparison(compareDemoIds.partial);
  await page.goBack();
  await expectComparison(compareDemoIds.b);
  await page.goForward();
  await expectComparison(compareDemoIds.partial);
});

test('checks a release package, hands it off for follow-up, and explains a USER regression offline', async ({
  page,
  context,
  baseURL,
}) => {
  const rejected: string[] = [];
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());

    if (url.origin === baseURL && !url.pathname.startsWith('/api/') && route.request().method() === 'GET') {
      return route.continue();
    }

    rejected.push(`${route.request().method()} ${url.pathname}`);

    return route.abort();
  });
  await page.addInitScript(() => {
    const writes: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writes,
        writeText: (text: string) => {
          writes.push(text);

          return Promise.resolve();
        },
      },
    });
  });
  const readClipboardWrites = () =>
    page.evaluate(() => (navigator.clipboard as Clipboard & { writes: string[] }).writes);
  await page.setViewportSize({ width: 320, height: 760 });
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const fillPackage = async (panel: Locator, version: string) => {
    await panel.getByRole('combobox', { name: 'Экосистема' }).selectOption('npm');
    await panel.getByRole('textbox', { name: 'Имя пакета' }).fill('example-web');
    await panel.getByRole('textbox', { name: 'Точная версия' }).fill(version);
  };

  await page.goto('/demo/scans');
  await expect(page.getByRole('button', { name: 'Проверить пакет в образах', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const impact = page.getByRole('form', { name: 'Проверить пакет в образах' });
  await impact.getByRole('radio', { name: 'Состав релиза' }).check();
  const unknownImage = `registry-1.docker.io/example/unknown@sha256:${'f'.repeat(64)}`;
  await impact
    .locator('textarea')
    .fill([a.sbom.image, b.sbom.image, unknownImage].map((image) => `${image} linux/amd64`).join('\n'));
  await fillPackage(impact, '1.0.0');
  await impact.getByRole('button', { name: 'Проверить пакет' }).press('Enter');
  const results = page.getByRole('region', { name: 'Результаты поиска пакета' });
  const expectImage = async (group: string, image: string) => {
    const row = results.getByRole('region', { name: group, exact: true }).getByTitle(image, { exact: true });
    await expect(row).toBeVisible();
    await expect(row).toContainText(`${image.split('@sha256:')[1].slice(0, 10)}…`);
  };
  await expectImage('Версия найдена (1)', a.sbom.image);
  await expectImage('Не найдена в проверенном SBOM (1)', b.sbom.image);
  await expectImage('Нет достоверного SBOM (1)', unknownImage);
  expect(await noOverflow()).toBe(true);

  await impact.getByRole('button', { name: 'Сохранить в лист проверки' }).click();
  const checklist = page.getByRole('region', { name: 'Лист перепроверки пакета' });
  await checklist.getByRole('button', { name: 'Сохранить черновик как лист' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Подтвердить сохранение' }).click();
  await checklist.getByRole('combobox', { name: 'Новый образ, строка 1', exact: true }).click();
  await page
    .getByRole('listbox')
    .getByRole('option', { name: new RegExp(`проверка ${compareDemoIds.b}$`) })
    .click();
  await checklist.getByRole('button', { name: 'Перепроверить SBOM' }).click();
  await expect(checklist.getByText('Обнаружена другая версия', { exact: true })).toBeVisible();
  await expect(checklist.getByText('Подтверждён состав образов: 1 из 3.')).toBeVisible();
  expect(await noOverflow()).toBe(true);

  await page.goto('/demo/scans/timeline');
  const history = page.getByRole('region', { name: 'История версии пакета' });
  await fillPackage(history, '1.0.0');
  await history.getByRole('button', { name: 'Найти версию' }).press('Enter');
  await expect(
    history.getByText('Версия впервые обнаружена среди проверенных в этой выборке.'),
  ).toBeVisible();
  await expect(history.getByText('Обнаружены другие версии:', { exact: false })).toContainText('2.0.0');
  expect(await noOverflow()).toBe(true);

  // This direction changes the synthetic USER from nonzero to default root.
  const appliedPair = pair(compareDemoIds.b, compareDemoIds.a, true);
  await page.goto(appliedPair);
  const decision = page.getByRole('region', { name: 'Сводка проверки релиза' });
  await expect(decision.getByText('FAIL', { exact: true }).first()).toBeVisible();
  await expect(decision.getByText('oci-release-v1', { exact: true })).toBeVisible();
  const coverageRule = decision.getByRole('listitem').filter({ hasText: 'Обязательный охват' });
  await expect(coverageRule.getByText('PASS', { exact: true })).toBeVisible();
  await decision.getByText('Проверить версию пакета из бюллетеня', { exact: true }).click();
  await fillPackage(decision, '2.0.0');
  await decision.getByRole('button', { name: 'Сверить с SBOM' }).press('Enter');
  await expect(decision.getByText(/^Точная версия в SBOM: A — найдена, B — не найдена\./)).toBeVisible();
  await decision.getByRole('link', { name: 'Точная запись SBOM A' }).click();
  await expect(page.getByRole('region', { name: 'Запись из SBOM' })).toContainText('2.0.0');
  await page.goBack();
  await expect(decision.getByRole('textbox', { name: 'Точная версия' })).toHaveValue('2.0.0');
  await expect(decision.getByRole('link', { name: 'Охват SBOM в B' })).toBeVisible();
  await expect(decision.getByText('USER в B: root.', { exact: true })).toBeVisible();
  const copySummary = decision.getByRole('button', { name: 'Скопировать сводку проверки релиза' });
  await expect(copySummary).toBeVisible();
  expect(await readClipboardWrites()).toEqual([]);
  await copySummary.press('Enter');
  await expect(decision.getByText('Текст скопирован.', { exact: true })).toBeVisible();
  const writes = await readClipboardWrites();
  expect(writes).toHaveLength(1);
  const origin = new URL(page.url()).origin;
  expect(writes[0]?.split('\n')).toEqual([
    '[ДЕМО] Сводка проверки релиза: FAIL',
    'Политика: oci-release-v1',
    `A: ${b.status.digest} (${b.status.platform})`,
    `Отчёт A: ${origin}/demo/scans/${compareDemoIds.b}`,
    `B: ${a.status.digest} (${a.status.platform})`,
    `Отчёт B: ${origin}/demo/scans/${compareDemoIds.a}`,
    '',
    expect.stringMatching(/^Новые CVE HIGH\/CRITICAL: (?:PASS|FAIL|INDETERMINATE) — .+$/),
    expect.stringMatching(/^Переход USER на root: FAIL — .+$/),
    expect.stringMatching(/^Обязательный охват: PASS — .+$/),
    '',
    'Это сводка трёх проверок, а не допуск релиза.',
  ]);
  const exportEvidence = decision.getByRole('button', { name: 'Скачать JSON-паспорт' });
  await expect(exportEvidence).toBeVisible();
  const downloadEvidence = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), exportEvidence.press('Enter')]);
    expect(download.suggestedFilename()).toBe('evidence-v1.json');
    const downloadPath = await download.path();
    expect(downloadPath).not.toBeNull();

    return readFile(downloadPath!, 'utf8');
  };
  const bytes = await downloadEvidence();
  const exported = parseReleaseEvidence(JSON.parse(bytes));
  expect(bytes).toBe(serializeReleaseEvidence(exported));
  expect(exported).toMatchObject({
    scope: 'demo',
    policyVersion: 'oci-release-v1',
    outcome: 'FAIL',
    snapshots: { A: { digest: b.status.digest }, B: { digest: a.status.digest } },
    rules: { user: { outcome: 'FAIL' }, coverage: { outcome: 'PASS' } },
  });
  expect(bytes).not.toContain(compareDemoIds.a);
  expect(bytes).not.toContain('example-web');
  expect(await noOverflow()).toBe(true);

  await chooseScan(page, 'B', compareDemoIds.reassessment);
  await expect(page).toHaveURL(appliedPair);
  await expect(decision.getByText('FAIL', { exact: true }).first()).toBeVisible();
  await expect(decision.getByText('USER в B: root.', { exact: true })).toBeVisible();
  expect(await readClipboardWrites()).toEqual(writes);
  // Until submission, both actions must still use the applied pair.
  await copySummary.press('Enter');
  expect(await readClipboardWrites()).toEqual([...writes, writes[0]]);
  expect(await downloadEvidence()).toBe(bytes);
  expect(await noOverflow()).toBe(true);

  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  await expect(page).toHaveURL(pair(compareDemoIds.b, compareDemoIds.reassessment, true));
  await expect(page.getByRole('link', { name: 'Посмотреть переоценку той же сборки' })).toBeVisible();
  await expect(decision).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Скопировать сводку проверки релиза' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Скачать JSON-паспорт' })).toHaveCount(0);

  await page.goto(pair(compareDemoIds.a, compareDemoIds.partial, true));
  await expect(coverageRule.getByText('INDETERMINATE', { exact: true })).toBeVisible();
  await expect(
    coverageRule.getByText(/Не подтверждены обязательные данные для сравнения: CVE/),
  ).toBeVisible();
  await expect(decision.locator('header').getByText('PASS', { exact: true })).toHaveCount(0);
  expect(await noOverflow()).toBe(true);
  expect(rejected).toEqual([]);
});

test('measures local fixture replay, not scan duration', async ({ browser, baseURL }) => {
  if (!baseURL) {
    throw new Error('Expected the comparison fixture origin');
  }

  const context = await browser.newContext({
    baseURL,
    storageState: acceptedSiteAgreement(baseURL),
    viewport: { width: 1280, height: 760 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  const samples: number[] = [];
  try {
    // Playwright routing disables the browser HTTP cache; reuse the same browser and running Vite server.
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());

      return url.origin === baseURL && !url.pathname.startsWith('/api/') && route.request().method() === 'GET'
        ? route.continue()
        : route.abort();
    });
    const page = await context.newPage();
    for (let run = 0; run < 3; run++) {
      const start = performance.now();
      await page.goto(pair(compareDemoIds.a, compareDemoIds.b, true), { waitUntil: 'commit' });
      await expect(page.getByText('Сменилась версия', { exact: true })).toBeVisible();
      samples.push(Math.round(performance.now() - start));
    }
    console.log(`Fixture replay (Chromium ${browser.version()}, ms): ${samples.join(', ')}`);
  } finally {
    await context.close();
  }
});
