import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';

const homeTitle = /^ПРОВЕРЬТЕ СВОЙ ОБРАЗ ДО ЗАПУСКА\.$/;
const notFoundTitle = 'Страница не найдена';
const demoReport = '/demo/scans/partial-demo';
const footer = (page: Page) => page.getByRole('navigation', { name: 'Навигация внизу страницы' });

async function expectNoPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()?.width);
}

async function expectKeyboardFocus(link: Locator, outlineWidth = '3px') {
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS('outline-style', 'solid');
  await expect(link).toHaveCSS('outline-width', outlineWidth);
  await expect(link).toBeInViewport({ ratio: 1 });
}

test.beforeEach(async ({ baseURL, context }) => {
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.origin !== baseURL || request.method() !== 'GET') {
      return route.abort();
    }

    if (url.pathname === '/api/v1/auth/me') {
      return route.fulfill({ status: 401 });
    }

    if (url.pathname.startsWith('/api/')) {
      return route.abort();
    }

    return route.continue();
  });
});

test.describe('first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('opens protected routes at login without a blocking agreement gate', async ({ page, baseURL }) => {
    let sessionReads = 0;
    await page.route(`${baseURL}/api/v1/auth/me`, (route) => {
      sessionReads += 1;

      return route.fulfill({ status: 401 });
    });

    await page.goto('/scans/new');
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Принять и продолжить' })).toHaveCount(0);
    expect(await page.evaluate(() => history.state?.usr?.returnTo)).toBe('/scans/new');
    expect(sessionReads).toBeGreaterThan(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
    await expect(page).toHaveURL('/login');

    await footer(page).getByRole('link', { name: 'Пользовательское соглашение' }).click();
    await expect(page).toHaveURL('/agreement');
    const agreement = page.getByRole('heading', { name: 'Пользовательское соглашение', level: 1 });
    await expect(agreement).toBeVisible();
    await expect(page.getByRole('button', { name: 'Принять и продолжить' })).toHaveCount(0);
    await expectNoPageOverflow(page);
    await page.getByRole('link', { name: 'Вернуться' }).click();
    await expect(page).toHaveURL('/login');
    expect(await page.evaluate(() => history.state?.usr?.returnTo)).toBe('/scans/new');
  });
});

test('keyboard can skip navigation, open the approach and use the footer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1, name: homeTitle });
  await expect(heading).toBeVisible();
  await expectNoPageOverflow(page);
  expect(
    await heading.evaluate((element) => {
      const text = document.createRange();
      text.selectNodeContents(element);
      const { left, right } = text.getBoundingClientRect();

      return left >= 0 && right <= document.documentElement.clientWidth;
    }),
  ).toBe(true);

  const skip = page.getByRole('link', { name: 'Перейти к содержимому' });
  const brand = page.getByRole('link', { name: 'OCI / VISION — на главную' });
  const approach = page.getByRole('link', { name: 'Что проверяем' }).last();
  for (const link of [brand, approach]) {
    const { width, height } = await link.evaluate((element) => {
      const { width, height } = element.getBoundingClientRect();

      return { width, height };
    });
    const label = (await link.getAttribute('aria-label')) ?? (await link.innerText());
    expect.soft(width, `${label} hit area width`).toBeGreaterThanOrEqual(44);
    expect.soft(height, `${label} hit area height`).toBeGreaterThanOrEqual(44);
  }

  await page.keyboard.press('Tab');
  await expectKeyboardFocus(skip);
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(brand);
  const nav = page.getByRole('navigation', { name: 'Основная навигация' });
  const about = nav.getByRole('link', { name: 'Что проверяем' });
  await page.keyboard.press('Tab');

  if (await about.isVisible()) {
    await expectKeyboardFocus(about);
    await page.keyboard.press('Tab');
  }

  await expectKeyboardFocus(nav.getByRole('link', { name: 'Мои проверки' }));
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(nav.getByRole('link', { name: 'Аккаунт' }));
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'Проверить образ' }).first());
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'Проверить код на GitHub' }).first());
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'Пример отчёта' }).first());
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(approach);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#approach$/);
  await expect(page.locator('#approach-title')).toBeInViewport();

  const backTop = page.getByRole('link', { name: 'Наверх ↑' });
  await backTop.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#home-top$/);
  await expect(heading).toBeInViewport();

  const home = footer(page).getByRole('link', { name: 'Главная' });
  const history = footer(page).getByRole('link', { name: 'Мои проверки' });
  const demo = footer(page).getByRole('link', { name: 'Примеры проверок' });
  await expect(home).toHaveAttribute('aria-current', 'page');
  await home.focus();
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(history, '2px');
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(demo, '2px');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/demo\/scans$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Примеры проверок' })).toBeVisible();
  await expect(demo).toHaveAttribute('aria-current', 'page');
});

test('public navigation uses ordinary links and opens real destinations with mocked auth', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: homeTitle })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Основная навигация' });
  const account = nav.getByRole('link', { name: 'Аккаунт' });
  const scans = nav.getByRole('link', { name: 'Мои проверки' });
  await expect(nav.getByRole('link', { name: 'Что проверяем' })).toHaveCount(
    page.viewportSize()!.width > 600 ? 1 : 0,
  );
  await expect(account).toHaveAttribute('href', '/account');
  await expect(scans).toHaveAttribute('href', '/scans');

  if (isMobile) {
    await scans.tap();
  } else {
    await scans.click();
  }

  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => history.state?.usr?.returnTo)).toBe('/scans');
  await page.goBack();
  await expect(page).toHaveURL('/');
  await account.click();
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { name: 'Вход', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => history.state?.usr?.returnTo)).toBe('/account');
  await footer(page).getByRole('link', { name: 'Главная' }).click();
  const example = page.getByRole('link', { name: 'Пример отчёта' }).first();
  await expect(example).toHaveAttribute('href', demoReport);
  await example.click();
  await expect(page).toHaveURL(demoReport);
  await expect(page.getByRole('heading', { level: 1, name: 'Отчёт по образу' })).toBeVisible();
  await expect(footer(page).getByRole('link', { name: 'Примеры проверок' })).toHaveAttribute(
    'aria-current',
    'location',
  );
});

test('report footer opens home at the top and Back and Forward restore scroll', async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1, name: homeTitle });
  await expect(heading).toBeVisible();
  await page.getByRole('link', { name: 'Пример отчёта' }).last().click();
  await expect(page).toHaveURL(demoReport);
  const reportHeading = page.getByRole('heading', { level: 1, name: 'Отчёт по образу' });
  await expect(reportHeading).toBeVisible();

  const home = footer(page).getByRole('link', { name: 'Главная' });
  const readScroll = () => page.evaluate(() => window.scrollY);
  await home.scrollIntoViewIfNeeded();
  const reportScroll = await readScroll();
  expect(reportScroll).toBeGreaterThan(0);

  if (isMobile) {
    await home.tap();
  } else {
    await home.click();
  }

  await expect(page).toHaveURL('/');
  await expect(heading).toBeInViewport();
  await expect.poll(readScroll).toBe(0);

  await page.locator('#approach-title').scrollIntoViewIfNeeded();
  const homeScroll = await readScroll();
  expect(homeScroll).toBeGreaterThan(0);
  await page.goBack();
  await expect(page).toHaveURL(demoReport);
  await expect(reportHeading).toBeVisible();
  await expect.poll(readScroll).toBe(reportScroll);
  await page.goForward();
  await expect(page).toHaveURL('/');
  await expect(heading).toBeVisible();
  await expect.poll(readScroll).toBe(homeScroll);
});

test('unknown route shows 404 and its links lead back to public pages', async ({ page }) => {
  const heading = page.getByRole('heading', { level: 1, name: notFoundTitle });
  for (const path of ['/unknown', '/scans/unknown/extra', '/demo/scans/unknown/extra']) {
    await page.goto(path);
    await expect(heading).toBeVisible();
    await expect(page).toHaveTitle('Страница не найдена — OCI / VISION');
    await expectNoPageOverflow(page);
    await expect.soft(footer(page).locator('[aria-current]'), path).toHaveCount(0);
  }

  const recovery = page.getByRole('navigation', { name: 'Разделы сайта' });
  const home = recovery.getByRole('link', { name: 'На главную' });
  await expect(home).toHaveAttribute('href', '/');
  await expect(recovery.getByRole('link', { name: 'Мои проверки' })).toHaveAttribute('href', '/scans');
  const demo = recovery.getByRole('link', { name: 'Демо', exact: true });
  await expect(demo).toHaveAttribute('href', '/demo/scans');

  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'Перейти к содержимому' }));
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(home);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1, name: homeTitle })).toBeInViewport();
  await page.goBack();
  await demo.click();
  await expect(page).toHaveURL('/demo/scans');
  await expect(page.getByRole('heading', { level: 1, name: 'Примеры проверок' })).toBeVisible();
});

test('a failed page chunk shows the recovery screen and Reload opens the page', async ({ page }) => {
  const homeChunk = /\/src\/pages\/home\/HomePage\.tsx(?:\?|$)/;
  await page.route(homeChunk, (route) => route.abort());
  await page.goto('/');

  const main = page.getByRole('main');
  const title = main.getByRole('heading', { name: 'Страница не загрузилась', level: 1 });
  const reload = main.getByRole('button', { name: 'Обновить страницу' });
  await expect(title).toBeFocused();
  await expect(reload).toBeInViewport({ ratio: 1 });
  await expect(footer(page)).toBeHidden();
  await expect(main.getByRole('link', { name: 'Мои проверки' })).toHaveAttribute('href', '/scans');
  await expectNoPageOverflow(page);
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(reload);

  await page.unroute(homeChunk);
  await page.keyboard.press('Enter');
  await expect(main.getByRole('heading', { name: homeTitle, level: 1 })).toBeVisible();
  await expect(title).toHaveCount(0);
});

test('workspace uses shared selects and source links without a duplicate footer', async ({
  page,
  baseURL,
}) => {
  const historyRequests: string[] = [];
  await page.route(`${baseURL}/api/v1/auth/me`, (route) =>
    route.fulfill({ json: { id: 'shell-fixture', email: 'shell@example.test' } }),
  );
  await page.route(
    (url) => url.origin === baseURL && url.pathname === '/api/v1/browser/scan-history',
    (route) => {
      historyRequests.push(new URL(route.request().url()).search);

      return route.fulfill({ json: { scans: [], nextCursor: null } });
    },
  );
  await page.route(`${baseURL}/api/v1/browser/github-scans`, (route) =>
    route.fulfill({ json: { scans: [], nextCursor: null } }),
  );

  await page.goto('/scans');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Проверок пока нет' })).toBeVisible();
  await expect(footer(page)).toBeHidden();
  await expect(main).toHaveCSS('min-block-size', `${page.viewportSize()?.height}px`);
  const filters = main.getByRole('button', { name: 'Фильтры' });

  if (await filters.isVisible()) {
    await filters.click();
  }

  const source = main.getByRole('combobox', { name: 'Тип проверки' });
  await source.focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('listbox').getByRole('option', { name: 'Все типы' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('listbox').getByRole('option', { name: 'Коммит GitHub' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(source).toBeFocused();
  await expect(source).toHaveText('Коммит GitHub');
  expect(historyRequests).toEqual(['?source=all']);
  await source.press('Space');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(source).toBeFocused();
  await expectNoPageOverflow(page);
  await main.getByRole('button', { name: 'Применить' }).click();
  await expect(page).toHaveURL('/scans?source=github');
  await expect.poll(() => historyRequests).toEqual(['?source=all', '?source=github']);

  await main
    .getByRole('region', { name: 'Мои проверки' })
    .getByRole('link', { name: 'Новая проверка' })
    .click();
  const title = main.getByRole('heading', { name: 'Новая проверка', level: 1 });
  const sources = main.getByRole('navigation', { name: 'Источник проверки' });
  const docker = sources.getByRole('link', { name: 'Docker Hub' });
  const github = sources.getByRole('link', { name: 'Проверить коммит GitHub' });
  const expectSourceAfterTitle = async () => {
    await expect(title).toBeVisible();
    await expect(sources).toBeVisible();
    expect((await sources.boundingBox())!.y).toBeGreaterThan((await title.boundingBox())!.y);
    await expectNoPageOverflow(page);
  };
  await expectSourceAfterTitle();
  await expect(docker).toHaveAttribute('aria-current', 'page');
  await github.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/scans/github');
  await expect(github).toHaveAttribute('aria-current', 'page');
  await expectSourceAfterTitle();
  await expect(github).toHaveCSS('border-bottom-color', 'rgb(213, 251, 87)');
  await expect(footer(page)).toBeHidden();
  await page.goBack();
  await expect(docker).toHaveAttribute('aria-current', 'page');
});

for (const theme of ['dark', 'light'] as const) {
  test(`live scan timelines fit the viewport in the ${theme} theme`, async ({ page, baseURL }) => {
    test.setTimeout(60_000);
    const scanId = '00000000-0000-4000-8000-000000000001';
    const checks = ['secret', 'sbom', 'vuln', 'config'];
    const now = Date.now();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((value) => localStorage.setItem('oci-vision:theme', value), theme);
    await page.route(`${baseURL}/api/v1/auth/me`, (route) =>
      route.fulfill({ json: { id: 'timeline-fixture', email: 'timeline@example.test' } }),
    );
    await page.route(`${baseURL}/api/v1/browser/scans/${scanId}`, (route) =>
      route.fulfill({
        json: {
          scanId,
          state: 'running',
          checks,
          result: null,
          perCheck: Object.fromEntries(checks.map((check) => [check, null])),
          progress: {
            basis: 'durable-outcomes-v1',
            requestedChecks: checks,
            outcomes: { secret: 'failed' },
            resolvedChecks: 1,
            checkedChecks: 0,
          },
        },
      }),
    );
    await page.route(`${baseURL}/api/v1/browser/github-scans/${scanId}`, (route) =>
      route.fulfill({
        json: {
          scanId,
          state: 'running',
          stage: 'analysis',
          commitUrl: `https://github.com/timeline-example-owner/long-repository-name/commit/${'a'.repeat(40)}`,
          createdAt: new Date(now - 60_000).toISOString(),
          stageUpdatedAt: new Date(now - 5_000).toISOString(),
        },
      }),
    );

    await page.goto(`/scans/${scanId}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const dockerSteps = page.getByRole('list', { name: 'Результаты проверок' });
    await expect(dockerSteps.getByText('Ошибка проверки')).toHaveCSS(
      'color',
      theme === 'light' ? 'rgb(168, 35, 45)' : 'rgb(255, 196, 199)',
    );
    await expect(page.getByRole('progressbar')).not.toHaveAttribute('value');
    await expectNoPageOverflow(page);

    await page.goto(`/scans/github/${scanId}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const githubSteps = page.getByRole('list', { name: 'Этапы проверки' });
    const currentStep = githubSteps.locator('[aria-current="step"]');
    await expect(currentStep).toContainText('Анализ зависимостей', { timeout: 15_000 });
    await expect(currentStep.getByText('Анализ зависимостей').locator('..')).toHaveCSS(
      'background-color',
      theme === 'light' ? 'rgb(239, 249, 207)' : 'rgb(37, 43, 28)',
    );
    await expect(page.getByText('На этапе', { exact: true })).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expectNoPageOverflow(page);
  });
}

test('exports GitHub findings and links to the lock-file at the exact saved commit', async ({
  page,
  baseURL,
}, testInfo) => {
  const scanId = '00000000-0000-4000-8000-000000000001';
  const sha = 'a'.repeat(40);
  const checkedAt = '2026-12-10T09:00:00Z';
  const commitUrl = `https://github.com/owner/commit/commit/${sha}`;
  const file = 'app #1/package-lock.json';
  const fileUrl = `https://github.com/owner/commit/blob/${sha}/app%20%231/package-lock.json`;
  const detailApi = `${baseURL}/api/v1/browser/github-scans/${scanId}`;
  let detailReads = 0;
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') {
      writes.push(request.url());
    }
  });
  await page.route(`${baseURL}/api/v1/auth/me`, (route) =>
    route.fulfill({ json: { id: 'pdf-fixture', email: 'pdf@example.test' } }),
  );
  await page.route(detailApi, (route) => {
    expect(route.request().method()).toBe('GET');
    detailReads++;

    return route.fulfill({
      json: {
        scanId,
        state: 'partial',
        commitUrl,
        createdAt: checkedAt,
        report: {
          version: 1,
          commitUrl,
          archiveSha256: 'b'.repeat(64),
          checkedAt,
          trackedFiles: 5,
          inspectedFiles: 4,
          omittedFiles: 1,
          dependencies: { outcome: 'checked', lockfiles: [file], packages: [] },
          vulnerabilities: {
            outcome: 'partial',
            dbUpdatedAt: checkedAt,
            findings: [
              {
                id: 'GHSA-abcd-efgh-ijkl',
                packageName: 'example-widget',
                manifest: file,
                installedVersion: '1.2.3',
                fixedVersion: '1.2.4',
                severity: 'HIGH',
              },
            ],
          },
          secrets: {
            outcome: 'checked',
            inspectedFiles: 2,
            findings: [
              {
                ruleId: 'github-token-format',
                path: 'redacted-source-file.txt',
                line: 42,
              },
            ],
          },
          configuration: { outcome: 'unsupported', inspectedFiles: 0, findings: [] },
        },
      },
    });
  });
  await page.route(`${detailApi}/luna/advisory-all`, (route) =>
    route.fulfill({
      json: {
        scanId,
        findingId: 'advisory-all',
        reportVersion: 'pdf-fixture',
        policyVersion: null,
        admission: 'unavailable',
        estimateMicros: null,
        remainingMicros: null,
        explanation: null,
      },
    }),
  );

  await page.goto(`/scans/github/${scanId}`);
  await page.getByRole('tab', { name: 'Уязвимости' }).click();
  const result = page.getByRole('region', { name: 'Уязвимости зависимостей' });
  await expect(result).toContainText('В lock-файле: example-widget@1.2.3');
  await expect(result).toContainText('Версия с исправлением по данным сканера: 1.2.4');
  await expect(result.getByRole('link', { name: 'Открыть файл в проверенном коммите' })).toHaveAttribute(
    'href',
    fileUrl,
  );
  await page.getByRole('tab', { name: 'Секреты' }).click();
  await expect(page.getByText('Путь скрыт · строка 42', { exact: true })).toBeVisible();
  await expectNoPageOverflow(page);
  await page.getByRole('tab', { name: 'Сводка' }).click();
  const opened = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать PDF', exact: true }).click();
  const saved = await opened;
  expect(saved.suggestedFilename()).toBe(`oci-github-report-${sha.slice(0, 12)}.pdf`);
  const path = testInfo.outputPath('github-report.pdf');
  await saved.saveAs(path);
  const pdf = await readFile(path, 'latin1');
  expect(pdf).toMatch(/^%PDF-/);
  expect(pdf).toContain(`/URI (${fileUrl})`);
  expect(pdf).toContain('/URI (https://github.com/advisories/GHSA-abcd-efgh-ijkl)');
  expect(pdf).not.toContain('redacted-source-file.txt');
  expect(detailReads).toBe(2);
  expect(writes).toEqual([]);
});

test('history tools are keyboard tabs in one live workspace and keep existing URLs', async ({
  page,
  baseURL,
}) => {
  const reads: string[] = [];
  const writes: string[] = [];
  const historyUrl = '/scans?source=image&state=completed&q=alpine';
  const githubUrl = '/scans/github/compare?candidate=00000000-0000-4000-8000-000000000001';
  await page.route(`${baseURL}/api/v1/auth/me`, (route) =>
    route.fulfill({ json: { id: 'tab-fixture', email: 'tabs@example.test' } }),
  );
  await page.route(
    (url) => url.origin === baseURL && url.pathname.startsWith('/api/v1/browser/'),
    (route) => {
      const request = route.request();
      const { pathname, search } = new URL(request.url());

      if (request.method() !== 'GET') {
        writes.push(pathname);

        return route.abort();
      }

      reads.push(`${pathname}${search}`);

      return route.fulfill({ json: { scans: [], nextCursor: null } });
    },
  );

  await page.goto(historyUrl);
  const tabs = page.getByRole('tablist', { name: 'Разделы проверок' });
  const historyTab = tabs.getByRole('tab', { name: 'История', exact: true });
  const imageTools = tabs.getByRole('tab', { name: 'Инструменты образов' });
  const compareImages = tabs.getByRole('tab', { name: 'Сравнить образы' });
  const compareGitHub = tabs.getByRole('tab', { name: 'Сравнить коммиты GitHub' });
  const timeline = tabs.getByRole('tab', { name: 'Хронология образов' });
  const main = page.getByRole('main');
  const search = main.getByRole('searchbox', { name: 'Поиск по цели' });
  const filters = main.getByRole('button', { name: 'Фильтры' });
  async function revealFilters() {
    await expect(search.or(filters).first()).toBeVisible();

    if ((await filters.isVisible()) && (await filters.getAttribute('aria-expanded')) === 'false') {
      await filters.click();
    }
  }

  await revealFilters();
  await expect(search).toHaveValue('alpine');
  await expect(main.getByRole('heading', { name: 'По фильтрам ничего не найдено' })).toBeVisible();
  await tabs.evaluate((element) => {
    element.dataset.fixture = 'initial-tabs';
  });
  expect(reads).toEqual(['/api/v1/browser/scan-history?source=image&state=completed&q=alpine']);

  await historyTab.focus();
  await historyTab.press('ArrowRight');
  await expect(imageTools).toBeFocused();
  await expect(historyTab).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(historyUrl);
  expect(reads).toHaveLength(1);
  await imageTools.press('Enter');
  await expect(page).toHaveURL('/scans?view=image-tools');
  await expect(imageTools).toBeFocused();
  await expect(main.getByRole('tabpanel', { name: 'Инструменты образов' })).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Пока нет проверок образов' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'общей истории' })).toHaveAttribute('href', '/scans');
  await expect(main.getByRole('heading', { name: 'Лист перепроверки пакета' })).toHaveCount(0);

  await imageTools.press('ArrowRight');
  await compareImages.press('Space');
  await expect(page).toHaveURL('/scans/compare');
  await expect(main.getByRole('heading', { name: 'Сравнение проверок', level: 2 })).toBeVisible();
  await expect(main.getByText('Пока нет завершившихся проверок образов.')).toBeVisible();
  await expect(main.getByRole('link', { name: 'Запустить проверку образа' })).toHaveAttribute(
    'href',
    '/scans/new',
  );
  await compareImages.press('ArrowRight');
  await compareGitHub.press('Enter');
  await expect(page).toHaveURL('/scans/github/compare');
  await expect(main.getByRole('heading', { name: 'Сравнение коммитов GitHub', level: 2 })).toBeVisible();
  await compareGitHub.press('End');
  await expect(timeline).toBeFocused();
  await timeline.press('Enter');
  await expect(page).toHaveURL('/scans/timeline');
  await expect(main.getByRole('heading', { name: 'Хронология образов', level: 2 })).toBeVisible();
  await expect(main.getByText('Пока нет проверок образов.')).toBeVisible();
  await expect(tabs).toHaveAttribute('data-fixture', 'initial-tabs');
  await expect(main).toHaveCount(1);
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Мои проверки');
  await expect(main.getByRole('tabpanel')).toHaveCount(1);
  await expectNoPageOverflow(page);

  // Returning to a visited tab restores applied URL state. POP recovers panel focus.
  await timeline.press('Home');
  await historyTab.press('Enter');
  await expect(page).toHaveURL(historyUrl);
  await revealFilters();
  await expect(search).toHaveValue('alpine');
  await search.focus();
  await page.goBack();
  await expect(timeline).toHaveAttribute('aria-selected', 'true');
  await expect(timeline).toBeFocused();
  await page.goForward();
  await expect(historyTab).toHaveAttribute('aria-selected', 'true');
  await revealFilters();
  await expect(search).toHaveValue('alpine');

  const historyPanel = main.getByRole('tabpanel', { name: 'История' });
  await expect(historyPanel).toHaveAttribute('id', (await historyTab.getAttribute('aria-controls'))!);
  await historyPanel.focus();
  await page.goBack();
  await expect(timeline).toBeFocused();
  await page.goForward();
  await revealFilters();
  const source = historyPanel.getByRole('combobox', { name: 'Тип проверки' });
  await source.press('Space');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(timeline).toBeFocused();

  await page.goto(githubUrl);
  const secondReport = main.getByRole('combobox', { name: 'Стало — второй отчёт' });
  await expect(compareGitHub).toHaveAttribute('aria-selected', 'true');
  await expect(secondReport).toHaveText('Отчёт по ссылке · 00000000-0000-4000-8000-000000000001');
  await page.reload();
  await expect(page).toHaveURL(githubUrl);
  await expect(secondReport).toContainText('00000000-0000-4000-8000-000000000001');
  expect(reads.filter((url) => url.startsWith('/api/v1/browser/github-scans/'))).toEqual([]);
  expect(writes).toEqual([]);
});

test('GitHub comparison keeps the two reports editable and explains unmatched lockfiles', async ({
  page,
  baseURL,
  isMobile,
}) => {
  const api = `${baseURL}/api/v1/browser/github-scans`;
  const checkedAt = '2026-12-10T10:00:00.000Z';
  const firstScan = {
    scanId: '00000000-0000-4000-8000-000000000001',
    commitUrl: `https://github.com/example/comparison/commit/${'a'.repeat(40)}`,
    state: 'partial',
    createdAt: '2026-12-09T10:00:00.000Z',
  };
  const secondScan = {
    ...firstScan,
    scanId: '00000000-0000-4000-8000-000000000002',
    commitUrl: `https://github.com/example/comparison/commit/${'b'.repeat(40)}`,
    createdAt: isMobile ? firstScan.createdAt : checkedAt,
  };
  const report = (commitUrl: string, manifest: string) => ({
    version: 1,
    commitUrl,
    archiveSha256: 'c'.repeat(64),
    checkedAt,
    trackedFiles: 3,
    inspectedFiles: 2,
    omittedFiles: 1,
    dependencies: { outcome: 'checked', lockfiles: [manifest], packages: [] },
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: checkedAt,
      findings: [
        {
          manifest,
          id: 'CVE-2026-1001',
          packageName: 'example-widget',
          installedVersion: '1.0.0',
          fixedVersion: null,
          severity: 'MEDIUM',
        },
      ],
    },
    configuration: { outcome: 'unsupported', inspectedFiles: 0, findings: [] },
    secrets: { outcome: 'partial', inspectedFiles: 1, findings: [] },
  });
  await page.route(`${baseURL}/api/v1/auth/me`, (route) =>
    route.fulfill({ json: { id: 'github-compare-fixture', email: 'compare@example.test' } }),
  );
  await page.route(api, (route) =>
    route.fulfill({ json: { scans: [secondScan, firstScan], nextCursor: null } }),
  );
  await page.route(`${api}/${firstScan.scanId}`, (route) =>
    route.fulfill({
      json: { ...firstScan, report: report(firstScan.commitUrl, 'package-lock.json') },
    }),
  );
  await page.route(`${api}/${secondScan.scanId}`, (route) =>
    route.fulfill({
      json: { ...secondScan, report: report(secondScan.commitUrl, 'yarn.lock') },
    }),
  );

  await page.goto(`/scans/github/${secondScan.scanId}`);
  await page.getByRole('link', { name: 'Сравнить с другим коммитом' }).click();
  const baseline = page.getByRole('combobox', { name: 'Было — исходный отчёт' });
  const candidate = page.getByRole('combobox', { name: 'Стало — второй отчёт' });
  const swap = page.getByRole('button', { name: 'Поменять местами' });
  const result = page.getByRole('region', { name: 'Результаты сравнения' });
  for (const [field, scan] of [
    [baseline, firstScan],
    [candidate, secondScan],
  ] as const) {
    const sha = scan.commitUrl.slice(-40);
    await expect(field).toHaveText(`${sha.slice(0, 12)} · example/comparison`);
    const date = await page.evaluate(
      (value) =>
        new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value)),
      scan.createdAt,
    );
    await field.press('Space');
    const selected = page.getByRole('option', { selected: true });
    await expect(selected).toBeVisible();
    await expect(selected).toContainText(
      `${sha} · example/comparison · Частичный результат · проверка от ${date}`,
    );
    await page.keyboard.press('Escape');
    await expect(field).toBeFocused();
  }
  await expectNoPageOverflow(page);
  expect((await swap.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  if (isMobile) {
    await swap.tap();
  } else {
    await swap.press('Enter');
    await expect(swap).toBeFocused();
  }

  await expect(baseline).toContainText('bbbbbbbb');
  await expect(candidate).toContainText('aaaaaaaa');
  await swap.click();
  await expect(baseline).toContainText('aaaaaaaa');
  await expect(candidate).toContainText('bbbbbbbb');

  await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
  await expect(result.getByRole('link', { name: 'Было — исходный отчёт' })).toHaveAttribute(
    'href',
    `/scans/github/${firstScan.scanId}`,
  );
  await expect(result.getByText('В обоих отчётах · 0')).toBeVisible();
  await result.getByText('Общие ID уязвимостей без учёта пути и пакета · 1').click();
  await expect(result.getByText('CVE-2026-1001', { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(result.getByText(/Ноль общих групп не означает/)).toBeVisible();
  await expect(result.getByText('Исправления: недостаточно данных для подтверждения.')).toBeVisible();
  await expectNoPageOverflow(page);

  await baseline.click();
  await page.getByRole('option', { name: /bbbbbbbb.*поменять местами/ }).click();
  await expect(result).toHaveCount(0);
  await expect(baseline).toContainText('bbbbbbbb');
  await expect(candidate).toContainText('aaaaaaaa');
});

test('direct creation entry and reload work when the browser lacks randomUUID', async ({ page, baseURL }) => {
  const generations: Array<string | null> = [];
  const failed: string[] = [];
  page.on('pageerror', (error) => failed.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined });
  });
  await page.route(`${baseURL}/api/v1/auth/me`, (route) =>
    route.fulfill({ json: { id: 'direct-fixture', email: 'direct@example.test' } }),
  );
  await page.route(
    (url) => url.origin === baseURL && url.pathname === '/api/v1/browser/scans/images',
    (route) => {
      const { searchParams } = new URL(route.request().url());
      generations.push(searchParams.get('generation'));

      return route.fulfill({
        json: {
          items: [],
          nextCursor: null,
          state: 'terminal',
          loaded: 0,
          pages: 1,
          policy: {
            pageSize: 12,
            maxPages: 5,
            maxCandidates: 60,
            maxActivePerProcess: 8,
            maxActivePerSubject: 2,
            maxRequestsPerSubject: 30,
            rateWindowMs: 60_000,
            maxSessions: 1024,
            maxRateEntries: 1024,
            scope: 'process-local',
          },
        },
      });
    },
  );

  const title = page.getByRole('heading', { name: 'Новая проверка', level: 1 });
  const search = page.getByRole('combobox', { name: 'Репозиторий Docker Hub' });
  await page.goto('/scans/new');
  await expect(title).toBeVisible();
  await expect(page.getByRole('button', { name: 'Запустить проверку' })).toBeDisabled();
  await search.fill('nginx');
  await expect(page.getByText('Репозитории не найдены.')).toBeVisible();
  await page.reload();
  await expect(title).toBeVisible();
  await search.fill('alpine');
  await expect(page.getByText('Репозитории не найдены.')).toBeVisible();
  expect(generations).toHaveLength(2);
  for (const token of generations) {
    expect(token).toMatch(/^[a-f0-9]{32}$/);
  }
  expect(generations[0]).not.toBe(generations[1]);
  expect(failed).toEqual([]);
});

test('launch reuses the current image preview and a manual retry keeps the original key', async ({
  page,
  baseURL,
}) => {
  const imageReference = 'registry-1.docker.io/library/alpine:3.22';
  const eligibility: unknown[] = [];
  const launches: unknown[] = [];
  await page.route(`${baseURL}/api/v1/auth/me`, (route) =>
    route.fulfill({ json: { id: 'launch-fixture', email: 'launch@example.test' } }),
  );
  await page.route(`${baseURL}/api/v1/browser/scans/images/eligibility`, (route) => {
    expect(route.request().method()).toBe('POST');
    eligibility.push(route.request().postDataJSON());

    return route.fulfill({
      json: {
        imageReference,
        eligible: true,
        reason: 'READY',
        eligibility: 'public-hub-profile',
        allowedCheckSets: [['secret']],
      },
    });
  });
  await page.route(`${baseURL}/api/v1/browser/scans`, (route) => {
    expect(route.request().method()).toBe('POST');
    launches.push(route.request().postDataJSON());

    return route.fulfill({ status: 503, json: { errorCode: 'UNAVAILABLE' } });
  });
  await page.goto('/scans/new');
  await page.getByText('Указать адрес вручную', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }).fill(imageReference);
  await expect.poll(() => eligibility).toEqual([{ imageReference, checks: ['secret'] }]);
  await expect(page.getByRole('checkbox', { name: /Подтверждаю выбранный образ/ })).toHaveCount(0);
  const launch = page.getByRole('button', { name: 'Запустить проверку' });
  await expect(launch).toBeEnabled();
  expect(launches).toHaveLength(0);
  await launch.press('Enter');
  await expect(page.getByText('Запуск не подтверждён.', { exact: true })).toBeVisible();
  await expect(launch).toBeFocused();
  expect(eligibility).toHaveLength(1);
  expect(launches).toEqual([
    { imageReference, checks: ['secret'], scope: 'image', idempotencyKey: expect.any(String) },
  ]);
  await launch.press('Enter');
  await expect.poll(() => launches).toHaveLength(2);
  expect(eligibility).toHaveLength(2);
  expect(launches[1]).toEqual(launches[0]);
});

test('a late launch receipt preserves the tag and prepares the exact build without launching it', async ({
  page,
  baseURL,
}) => {
  const imageReference = 'registry-1.docker.io/library/alpine:3.21';
  const digest = `sha256:${'a'.repeat(64)}`;
  const target = `registry-1.docker.io/library/alpine@${digest}`;
  const scanId = '12345678-0000-4000-8000-000000000001';
  const olderId = '87654321-0000-4000-8000-000000000002';
  const githubId = 'fedcba98-0000-4000-8000-000000000003';
  const githubRepeatId = 'fedcba98-0000-4000-8000-000000000004';
  const commit = 'https://github.com/owner/example/commit/abcdef0123456789abcdef0123456789abcdef01';
  const createdAt = '2026-12-13T22:35:20.000Z';
  const checks = ['secret', 'sbom'];
  let releaseReceipt!: () => void;
  const pendingReceipt = new Promise<void>((resolve) => {
    releaseReceipt = resolve;
  });
  const launches: unknown[] = [];

  await page.route(`${baseURL}/api/v1/auth/me`, (route) =>
    route.fulfill({ json: { id: 'tag-fixture', email: 'tag@example.test' } }),
  );
  await page.route(`${baseURL}/api/v1/browser/scans/images/eligibility`, (route) =>
    route.fulfill({
      json: {
        imageReference: route.request().postDataJSON().imageReference,
        eligible: true,
        reason: 'READY',
        eligibility: 'public-hub-profile',
        allowedCheckSets: [['secret'], checks],
      },
    }),
  );
  await page.route(`${baseURL}/api/v1/browser/scans`, async (route) => {
    expect(route.request().method()).toBe('POST');
    launches.push(route.request().postDataJSON());
    await pendingReceipt;

    return route.fulfill({ status: 202, json: { scanId } });
  });
  await page.route(`${baseURL}/api/v1/browser/scans/${scanId}`, (route) =>
    route.fulfill({
      json: {
        scanId,
        state: 'completed',
        imageReference: target,
        digest,
        platform: 'linux/amd64',
        checks,
        result: null,
      },
    }),
  );
  await page.route(`${baseURL}/api/v1/browser/scans?limit=50`, (route) =>
    route.fulfill({
      json: {
        scans: [
          { scanId, state: 'completed', targetLabel: target, digest, platform: 'linux/amd64', createdAt },
        ],
        nextCursor: null,
      },
    }),
  );
  await page.route(`${baseURL}/api/v1/browser/scan-history?source=all`, (route) =>
    route.fulfill({
      json: {
        scans: [
          { scanId, source: 'image', target, state: 'completed', createdAt },
          { scanId: olderId, source: 'image', target, state: 'completed', createdAt },
          { scanId: githubId, source: 'github', target: commit, state: 'partial', createdAt },
          { scanId: githubRepeatId, source: 'github', target: commit, state: 'partial', createdAt },
        ],
        nextCursor: null,
      },
    }),
  );

  await page.goto('/scans/new');
  await page.getByText('Указать адрес вручную', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }).fill(imageReference);
  await page.getByRole('checkbox', { name: /Состав образа/ }).check();
  const launch = page.getByRole('button', { name: 'Запустить проверку' });
  await expect(launch).toBeEnabled();
  expect(launches).toHaveLength(0);
  await launch.press('Enter');
  await expect
    .poll(() => launches)
    .toEqual([{ imageReference, scope: 'image', checks, idempotencyKey: expect.any(String) }]);
  await page.getByRole('link', { name: 'Мои проверки', exact: true }).first().click();
  await expect(page).toHaveURL('/scans');
  const row = page.getByRole('link', { name: new RegExp(`^Открыть отчёт: .*ID ${scanId}`) });
  const olderRow = page.getByRole('link', { name: new RegExp(`^Открыть отчёт: .*ID ${olderId}`) });
  await expect(row).not.toContainText(imageReference);
  releaseReceipt();
  await expect(row).toContainText(imageReference);
  await expect(olderRow).not.toContainText(imageReference);
  await expect(page).toHaveURL('/scans');

  await row.click();
  await expect(page).toHaveURL(`/scans/${scanId}`);
  const titleTarget = page.locator('.scan-a1__reference');
  await expect(titleTarget).toContainText(`${imageReference} · sha256:aaaaaaaaaaaa…`);
  const bell = page.getByRole('button', { name: /Уведомления, непрочитанных: 1/ });
  await bell.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Уведомления' });
  await expect(panel.getByRole('button', { name: 'Закрыть уведомления' })).toBeFocused();
  await expect(panel.getByRole('listitem')).toHaveCount(1);
  await expect(panel.getByRole('link', { name: 'Проверка завершена' })).toHaveAccessibleDescription(
    new RegExp(`${imageReference}.*ID 12345678`),
  );
  await expect(panel).toHaveAccessibleDescription('Непрочитанных: 1');
  await expect(page.getByRole('link', { name: 'Аккаунт' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bell).toBeFocused();
  await bell.press('Enter');
  await panel.getByRole('button', { name: 'Прочитать все' }).click();
  await expect(panel).toHaveAccessibleDescription('Все прочитаны');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(titleTarget).toContainText(imageReference);
  await page.getByRole('link', { name: 'Повторить проверку…' }).click();
  await expect(page).toHaveURL(`/scans/new?repeat=${scanId}`);
  await expect(page.getByText(`Выбранный адрес: ${target}`, { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Состав образа/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Подтверждаю выбранный образ/ })).toHaveCount(0);
  await expect(launch).toBeEnabled();
  expect(launches).toHaveLength(1);

  await page.getByRole('link', { name: 'Мои проверки', exact: true }).first().click();
  await expect(row).toContainText(imageReference);
  await expect(olderRow).not.toContainText(imageReference);
  await expect(row.locator('time')).toHaveText(/(?:GMT|UTC)/);
  const historyTime = await row.locator('time').innerText();
  await expect(page.getByText('Несколько запусков этого коммита')).toHaveCount(2);
  await page
    .getByRole('button', { name: new RegExp(`Добавить в избранное: GitHub, .*ID ${githubId}`) })
    .click();
  const favorites = page.getByRole('region', { name: /Избранное/ });
  await expect(favorites.getByRole('link')).toContainText('owner/example · SHA abcdef012345');
  await expect(favorites.getByRole('link')).toContainText('Частичный результат');
  await expect(favorites.locator('time')).toHaveAttribute('datetime', createdAt);
  await page.getByRole('tab', { name: 'Инструменты образов' }).click();
  const release = page.getByRole('button', { name: 'Сверить образы релиза' });
  await expect(release).toHaveAccessibleDescription(/Найти отчёты по списку образов/);
  await release.press('Enter');
  await expect(release).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('form', { name: 'Сверка образов релиза' })).toBeVisible();
  await page.getByRole('tab', { name: 'Сравнить образы' }).click();
  await expect(page.getByRole('combobox', { name: 'A Исходная проверка' })).toContainText('library/alpine');
  await expect(page.getByText('Доступен один отчёт по образу.', { exact: false })).toBeVisible();
  await page.getByRole('tab', { name: 'Хронология образов' }).click();
  const timeline = page.getByRole('list', { name: 'Сохранённые проверки' });
  await expect(timeline.locator('time')).toHaveText(historyTime);
  await expect(timeline.getByText(imageReference, { exact: true })).toBeVisible();
  await expectNoPageOverflow(page);
});

test('reduced motion removes landing effects without hiding content', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const beam = page.locator('.home__hero-scan');
  const ticker = page.locator('.home__ticker-swap');
  const rail = page.getByRole('region', { name: 'Шаги после проверки' });
  await expect(beam).toHaveCount(1);
  await expect(ticker.first()).toBeAttached();
  await expect(rail).toHaveCSS('scroll-behavior', 'smooth');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(beam).toHaveCount(0);
  await expect(ticker).toHaveCount(0);
  await expect(rail).toHaveCSS('scroll-behavior', 'auto');
  await expect(page.getByRole('heading', { level: 1, name: homeTitle })).toBeVisible();
  await expect(page.locator('#approach-title')).toBeVisible();
  await expectNoPageOverflow(page);
});
