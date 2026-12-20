import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';

// Synthetic account/catalog only. Every API request is intercepted before any proxy.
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
const catalog = (tag) => ({
  items: [
    {
      label: tag ? 'ReleaseCandidate' : 'acme/widget',
      reference: `registry-1.docker.io/acme/widget:${tag ? 'ReleaseCandidate' : 'latest'}`,
      kind: tag ? 'tag' : 'repository',
      tagConfirmed: tag,
      scannable: false,
      eligibility: 'public-hub-profile',
      reason: 'PUBLIC_HUB_REQUIRES_PREFLIGHT',
      checks: { secret: false, sbom: false, vuln: 'unsupported' },
    },
  ],
  nextCursor: null,
  state: 'terminal',
  loaded: 1,
  pages: 1,
  policy,
});
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
let stage = 'start';
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true });
  for (const width of [375, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors = [],
      blocked = [],
      requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await context.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());

      if (url.origin !== origin) {
        blocked.push('external');

        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      requests.push({ path: url.pathname, method: request.method(), query: url.search });
      const json = (body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

      if (url.pathname === '/api/v1/auth/me' && request.method() === 'GET') {
        return json({ id: 'task53-synthetic', email: 'synthetic@example.test' });
      }

      if (url.pathname === '/api/v1/browser/scans/images/eligibility' && request.method() === 'POST') {
        return json({
          imageReference: request.postDataJSON().imageReference,
          eligible: false,
          eligibility: 'unsupported',
          allowedCheckSets: [],
          reason: 'UNSUPPORTED_SCAN',
        });
      }

      if (request.method() !== 'GET') {
        blocked.push(url.pathname);

        return route.abort();
      }

      if (url.pathname === '/api/v1/browser/scans/images') {
        return json(catalog(url.searchParams.has('repository')));
      }

      if (url.pathname.startsWith('/api/v1/browser/runtime/')) {
        return json({ errorCode: 'RUNTIME_UNAVAILABLE' }, 503);
      }

      blocked.push(url.pathname);

      return route.abort();
    });
    const noOverflow = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    stage = `${width}:repository`;
    await page.goto(`${origin}/scans/new`);
    await page.getByRole('searchbox', { name: 'Репозиторий Docker Hub' }).fill('acme/widget');
    await page.getByRole('button', { name: /acme\/widget/ }).click();
    stage = `${width}:tags`;
    await expect(page.getByRole('searchbox', { name: 'Фильтр тегов' })).toBeFocused();
    await page.getByRole('button', { name: /ReleaseCandidate/ }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Выбранный адрес' })).toContainText(
      'registry-1.docker.io/acme/widget:ReleaseCandidate',
    );
    await expect(page.getByRole('status').filter({ hasText: 'Выбранный адрес' })).toContainText(
      'Запуск недоступен:',
    );
    await noOverflow();
    stage = `${width}:manual`;
    await page.getByText('Указать адрес вручную', { exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
    await input.fill('owner/image:Mixed_CASE');
    await page.getByRole('button', { name: 'Использовать адрес' }).click();
    await expect(input).toHaveValue('registry-1.docker.io/owner/image:Mixed_CASE');
    await expect(
      page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ }),
    ).not.toBeChecked();
    await noOverflow();
    stage = `${width}:presets/back`;
    const presets = page.getByRole('group', { name: 'Быстрый выбор · старые версии' });
    await expect(presets.getByRole('button')).toHaveCount(7);
    await expect(presets.getByRole('button').first()).toContainText(
      'Node 18.17.1 · сборка 2023 · только для тестов',
    );
    await expect(presets).toContainText('Число находок определяется проверкой');
    await presets.getByRole('button').first().click();
    await expect(page.getByRole('status').filter({ hasText: 'Выбранный адрес' })).toContainText(
      'registry-1.docker.io/library/node@sha256:abe13b25e07ccaedcc8797120c37781f0462a0f0682105cf2d8b8d6f99070d55',
    );
    await expect(
      page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ }),
    ).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Запустить проверку' })).toBeDisabled();
    await presets.getByRole('button', { name: /PostgreSQL/ }).click();
    await expect(page.getByRole('button', { name: 'Запустить проверку' })).toBeDisabled();
    await page.getByRole('button', { name: 'Назад к репозиториям' }).click();
    await expect(page.getByRole('searchbox', { name: 'Репозиторий Docker Hub' })).toBeFocused();
    await noOverflow();
    stage = `${width}:demo`;
    const before = requests.length;
    await page.goto(`${origin}/demo/scans/new`);
    await expect(page.getByRole('searchbox', { name: 'Репозиторий Docker Hub' })).toBeDisabled();
    await page.getByRole('button', { name: /Node 18-alpine/ }).click();
    await expect(page.getByRole('button', { name: 'Запуск недоступен' })).toBeDisabled();
    expect(requests.slice(before).filter((item) => item.path.includes('/scans/images'))).toEqual([]);
    await noOverflow();
    expect(errors).toEqual([]);
    expect(blocked).toEqual([]);
    expect(
      requests.filter((item) => item.method === 'POST' && !item.path.endsWith('/images/eligibility')),
    ).toEqual([]);
    console.log(
      JSON.stringify({
        width,
        result: 'PASS synthetic browser only',
        discovery: requests.filter((item) => item.path.endsWith('/images')).length,
        eligibility: requests.filter((item) => item.path.endsWith('/images/eligibility')).length,
        scanPOST: 0,
        providerPOST: 0,
        errors: errors.length,
      }),
    );
    await context.close();
  }
} catch (error) {
  console.error(`TASK53 stage=${stage}`);
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
