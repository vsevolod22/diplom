import { expect, test } from '@playwright/test';
import {
  compareDemoIds,
  compareDemoRevision,
  comparisonFixture,
} from '../src/shared/api/scans/scanComparisonFixture';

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

function liveFixture(id: string) {
  const source = id === aId ? a : b;
  const findings = [...extra, ...source.vuln.findings];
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
    if (!path.startsWith('/api/')) return route.continue();
    reads.push(url);
    if (path === '/api/v1/auth/me') return route.fulfill({ json: owner });
    if (path === '/api/v1/auth/report-preferences')
      return route.fulfill({
        json: {
          subject: owner.id,
          language: 'ru',
          autoSummary: false,
          revision: 'comparison-fixture',
        },
      });
    if (path === list) {
      const second = url.searchParams.get('cursor') === '2:2';
      const { status } = liveFixture(second ? bId : aId);
      return route.fulfill({
        json: {
          scans: [
            {
              scanId: status.scanId,
              state: status.state,
              platform: status.platform,
              digest: status.digest,
              targetLabel: 'registry-1.docker.io/example/compare-demo:demo',
            },
          ],
          nextCursor: second ? null : '2:2',
        },
      });
    }
    if (path === `${list}/${missing}`) return route.fulfill({ status: missingCode, json: {} });
    const [, id, kind] = path.slice(list.length).split('/');
    if (path.startsWith(`${list}/`) && (id === aId || id === bId)) {
      const fixture = liveFixture(id);
      if (!kind) return route.fulfill({ json: fixture.status });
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

  await page.goto('/scans');
  await page.getByRole('link', { name: 'Сравнить проверки' }).click();
  const more = page.getByRole('button', { name: 'Загрузить ещё проверки' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Все проверки загружены' })).toBeFocused();
  await page.getByLabel('A Исходная проверка').selectOption(aId);
  await page.getByLabel('B Повторная проверка').selectOption(bId);
  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  await expect(page).toHaveURL(pair(aId, bId));
  await expect(page.getByRole('heading', { name: 'Сборки A → B' })).toBeVisible();
  const before = page.getByRole('region', { name: 'Паспорт A' });
  const after = page.getByRole('region', { name: 'Паспорт B' });
  await expect(before.getByText(a.status.digest, { exact: true })).toBeVisible();
  await expect(after.getByText(b.status.digest, { exact: true })).toBeVisible();
  const cve = page.getByRole('region', { name: 'Уязвимости (CVE)' });
  await cve.getByText('Больше не обнаружено', { exact: true }).click();
  await expect(cve.getByText('CVE-2099-1001', { exact: true })).toBeVisible();
  expect(reads.filter((url) => url.searchParams.get('cursor') === 'next/opaque')).toHaveLength(2);
  const note = page.getByRole('textbox', { name: 'Что поменяли' });
  await note.fill('Обновил example-web');
  await page.getByRole('button', { name: 'Сохранить заметку' }).click();
  await expect(page.getByText('Заметка сохранена в этом браузере.')).toBeVisible();
  await expect(page).toHaveURL(pair(aId, bId));
  await page.reload();
  await expect(note).toHaveValue('Обновил example-web');
  await expect(before.getByText(a.status.digest, { exact: true })).toBeVisible();
  await expect(after.getByText(b.status.digest, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Поменять A и B' }).click();
  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  await expect(page).toHaveURL(pair(bId, aId));
  await expect(before.getByText(b.status.digest, { exact: true })).toBeVisible();
  await expect(note).toHaveValue('');
  await cve.getByText('Появилось', { exact: true }).click();
  await expect(cve.getByText('CVE-2099-1001', { exact: true })).toBeVisible();

  for (const code of [404, 403]) {
    missingCode = code;
    const count = reads.filter((url) => /\/(sbom|vuln)$/.test(url.pathname)).length;
    await page.goto(pair(aId, missing));
    await expect(page.getByText('Пара недоступна. Выберите две проверки из своей истории.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Сборки A → B' })).toHaveCount(0);
    await expect(page.getByText(a.status.digest, { exact: true })).toHaveCount(0);
    await expect(note).toHaveCount(0);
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
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/demo/scans/compare');
  await expect(page.getByLabel('A Исходная проверка')).toBeEnabled();
  const link = page.getByRole('link', { name: 'Демо: обновление пакета' });
  await link.focus();
  await page.keyboard.press('Enter');
  const cve = page.getByRole('region', { name: 'Уязвимости (CVE)' });
  const removed = cve.getByText('Больше не обнаружено', { exact: true }).locator('..');
  await expect(removed).toBeVisible();
  await removed.focus();
  await page.keyboard.press('Enter');
  await expect(cve.getByText('CVE-2099-1001', { exact: true })).toBeVisible();
  await expect(page.getByText(compareDemoRevision)).toBeVisible();
  await page.getByRole('link', { name: 'Открыть отчёт A' }).click();
  await expect(page.getByText('CVE-2099-1001', { exact: false }).first()).toBeVisible();
  const pathButton = page.getByRole('button', { name: /^Путь зависимости: CVE-2099-1001/ });
  const path = page.getByRole('list', { name: 'Подтверждённый путь зависимостей' });
  await expect(path).toHaveCount(0);
  await pathButton.focus();
  await page.keyboard.press('Enter');
  await expect(pathButton).toBeFocused();
  await expect(path.getByRole('listitem')).toHaveText([/Образ/, /example-compat/, /example-web/]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goBack();
  await page.getByRole('link', { name: 'Демо: неполная проверка' }).click();
  await expect(cve.getByText(/DB_UNAVAILABLE/)).toBeVisible();
  await expect(cve.getByText('Появилось', { exact: true })).toHaveCount(0);
  const sbom = page.getByRole('region', { name: 'Состав пакетов (SBOM)' });
  await sbom.getByText('Сменилась версия', { exact: true }).click();
  await expect(sbom.getByText('1.0.0 → 2.0.0')).toBeVisible();
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 760 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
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
    if (url.origin === baseURL && !url.pathname.startsWith('/api/') && request.method() === 'GET')
      return route.continue();
    rejected.push(`${request.method()} ${url.pathname}`);
    return route.abort();
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(`/demo/scans/${compareDemoIds.a}`);
  const followupLink = page.getByRole('link', { name: /Сравнить находку CVE-2099-1001/ });
  await followupLink.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Выберите повторную проверку B для выбранной находки.')).toBeVisible();
  await expect(page.getByLabel('A Исходная проверка')).toHaveValue(compareDemoIds.a);
  await page.getByLabel('B Повторная проверка').selectOption(compareDemoIds.b);
  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  const focus = page.getByRole('region', { name: 'Сравнение выбранной находки' });
  await expect(page).toHaveURL(`${pair(compareDemoIds.a, compareDemoIds.b, true)}&finding=a-CVE-2099-1001`);
  await expect(focus.getByText('CVE-2099-1001', { exact: true })).toBeVisible();
  await expect(focus.getByText('Не обнаружено в B при сопоставимой проверке.')).toBeVisible();
  await expect(focus.getByText('2.0.0', { exact: true })).toBeVisible();
  const config = page.getByRole('region', { name: 'Настройки образа: USER' });
  await expect(config.getByText('DEFAULT_ROOT', { exact: true })).toBeVisible();
  await expect(config.getByText(/ненулевой числовой UID/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto('/demo/scans');
  await page.getByRole('link', { name: 'Хронология проверок' }).click();
  await expect(page.getByRole('heading', { name: 'Хронология проверок' })).toBeVisible();
  await expect(page.getByText(/2 сборок, 4 проверок/)).toBeVisible();
  await page
    .getByRole('link', {
      name: `Сравнить проверки этой сборки: от ${compareDemoIds.b} к ${compareDemoIds.reassessment}`,
    })
    .click();
  const standardCve = page.getByRole('region', { name: 'Уязвимости (CVE)' });
  await expect(standardCve.getByText(/разные релизы базы CVE/)).toBeVisible();
  await expect(standardCve.getByText('Появилось', { exact: true })).toHaveCount(0);
  await standardCve.getByRole('link', { name: 'Посмотреть переоценку той же сборки' }).click();
  await expect(page).toHaveURL(`${pair(compareDemoIds.b, compareDemoIds.reassessment, true)}&mode=db`);
  const reassessment = page.getByRole('region', { name: 'Переоценка одной сборки (CVE)' });
  await reassessment.getByText('Только в B', { exact: true }).click();
  await expect(reassessment.getByText('CVE-2099-1004', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Состав пакетов (SBOM)' }).getByText('Без изменений: 3.'),
  ).toBeVisible();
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
  await expect(swap).toHaveCSS('background-color', 'rgb(41, 38, 60)');
  await swap.hover();
  await expect(swap).toHaveCSS('background-color', 'rgb(65, 64, 84)');
  await expect(swap).toHaveCSS('color', 'rgb(250, 248, 255)');
  await page.getByLabel('B Повторная проверка').selectOption(compareDemoIds.a);
  await expect(swap).toBeDisabled();
  await swap.hover();
  await expect(swap).toHaveCSS('background-color', 'rgb(41, 38, 60)');
});

test('measures local fixture replay, not scan duration', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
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
