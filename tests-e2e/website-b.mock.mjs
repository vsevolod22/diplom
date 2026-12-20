import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
const server = await createServer({ envDir: false, server: { host: '127.0.0.1', port: 0 } });
const id = '00000000-0000-4000-8000-000000000044';
const digest = `sha256:${'a'.repeat(64)}`,
  image = `registry-1.docker.io/library/alpine@${digest}`;
const scan = (n) => ({
  scanId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  state: 'completed',
  digest,
  platform: 'linux/amd64',
  targetLabel: 'library/alpine:3.21',
});
const text = (value) => ({ value, state: 'available', redacted: false });
const assessments = [
  {
    source: 'alpine',
    provenanceRef: `target-${'b'.repeat(64)}`,
    language: 'en',
    severity: 'LOW',
    fixedVersion: '1.3',
    title: text('First source assessment'),
    description: text('First exact description'),
    cvss: null,
  },
  {
    source: 'alpine',
    provenanceRef: `target-${'c'.repeat(64)}`,
    language: 'en',
    severity: 'HIGH',
    fixedVersion: '1.9',
    title: text('Second source assessment'),
    description: text('Second exact description'),
    cvss: null,
  },
];
const finding = {
  findingId: 'synthetic-b-finding',
  cveId: 'CVE-2026-1234',
  ecosystem: 'apk',
  packageName: 'synthetic-library',
  installedVersion: '1.0',
  fixedVersion: '1.3',
  severity: 'HIGH',
  severitySources: ['alpine'],
  provenanceRef: `target-${'b'.repeat(64)}`,
  advisory: {
    schemaVersion: 1,
    state: 'available',
    assessments,
    references: [],
    conflicts: ['severity', 'fixedVersion'],
    conflictState: 'present',
    limitations: [],
  },
};
let browser,
  stage = 'startup';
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
    const mutations = [],
      unexpected = [],
      errors = [],
      listGets = [];
    let failNext = true;
    page.on('pageerror', (error) => errors.push(error.name));
    await context.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());

      if (url.origin !== origin) {
        unexpected.push('external');

        return route.abort();
      }

      if (!url.pathname.startsWith('/api/')) {
        return route.continue();
      }

      const json = (body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

      if (url.pathname.endsWith('/images/eligibility') && request.method() === 'POST') {
        return json({
          imageReference: request.postDataJSON().imageReference,
          eligible: false,
          eligibility: 'public-hub-profile',
          allowedCheckSets: [['secret']],
          reason: 'SCANNER_UNAVAILABLE',
          failureDetail: { reason: 'RESOURCE_LIMIT', stage: 'archive', resource: 'expanded_bytes' },
        });
      }

      if (request.method() !== 'GET') {
        mutations.push(url.pathname);

        return route.abort();
      }

      if (url.pathname === '/api/v1/auth/me') {
        return json({ id: 'synthetic-b-owner', email: 'synthetic@example.test' });
      }

      if (url.pathname.startsWith('/api/v1/browser/runtime/')) {
        return json({ errorCode: 'RUNTIME_UNAVAILABLE' }, 404);
      }

      if (url.pathname === '/api/v1/browser/scans') {
        listGets.push(url.search);

        if (url.searchParams.has('cursor') && failNext) {
          failNext = false;

          return json({ errorCode: 'SCANNER_UNAVAILABLE' }, 503);
        }

        return json({
          scans: [scan(url.searchParams.has('cursor') ? 1 : 2)],
          nextCursor: url.searchParams.has('cursor') ? null : '100:90',
        });
      }

      if (url.pathname === `/api/v1/browser/scans/${id}`) {
        return json({
          scanId: id,
          state: 'completed',
          digest,
          imageReference: image,
          platform: 'linux/amd64',
          checks: ['vuln'],
          result: null,
          perCheck: {
            vuln: {
              check: 'vuln',
              coverage: 'image',
              outcome: 'checked',
              findingCount: 1,
              scannerVersion: 'synthetic',
              checkedAt: '2026-11-02T00:00:00.000Z',
            },
          },
        });
      }

      if (url.pathname.endsWith('/events')) {
        return route.abort();
      }

      if (url.pathname.endsWith('/vuln')) {
        return json({
          coverage: 'image',
          image,
          platform: 'linux/amd64',
          outcome: 'checked',
          scannerVersion: 'synthetic',
          checkedAt: '2026-11-02T00:00:00.000Z',
          findingCount: 1,
          findings: [finding],
          nextCursor: null,
          page: {
            version: 1,
            limit: Number(url.searchParams.get('limit')),
            offset: 0,
            returnedCount: 1,
            totalCount: 1,
            matchedCount: 1,
            sort: url.searchParams.get('sort'),
            filters: { severity: null },
          },
        });
      }

      if (url.pathname.includes('/llm/')) {
        return json({ errorCode: 'LLM_UNAVAILABLE' }, 503);
      }

      unexpected.push(url.pathname);

      return json({}, 404);
    });
    const noOverflow = async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    stage = `${width}:landing`;
    await page.goto(origin);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(
      'Настоящий запуск скана из браузера сейчас недоступен',
    );
    await expect(page.getByRole('contentinfo')).toContainText('не гарантирует безопасность');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Перейти к содержимому' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await noOverflow();
    stage = `${width}:404`;
    await page.goto(`${origin}/b-unknown`);
    await expect(page.getByRole('heading', { name: 'Здесь нет такой страницы' })).toBeVisible();
    await expect(page).toHaveTitle('Страница не найдена — OCI / VISION');
    await noOverflow();
    stage = `${width}:create`;
    await page.goto(`${origin}/scans/new`);
    await page.getByRole('button', { name: /Node 18-alpine/ }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Выбранный адрес' })).toContainText(
      'Содержимое образа после распаковки слишком велико.',
    );
    await expect(page.getByRole('button', { name: 'Запустить проверку' })).toBeDisabled();
    await noOverflow();
    stage = `${width}:list`;
    await page.goto(`${origin}/scans`);
    await expect(page.getByRole('link', { name: new RegExp(scan(2).scanId) })).toBeVisible();
    expect(listGets).toHaveLength(1);
    await expect(page.getByText('Подробности в отчёте.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Показать ещё', exact: true }).click();
    await expect(
      page.getByText('Не удалось загрузить страницу. Ранее загруженные проверки сохранены.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(scan(2).scanId) })).toBeVisible();
    await page.getByRole('button', { name: 'Повторить загрузку страницы' }).click();
    await expect(page.getByRole('link', { name: new RegExp(scan(1).scanId) })).toBeVisible();
    expect(listGets).toHaveLength(3);
    await noOverflow();
    stage = `${width}:report`;
    await page.goto(`${origin}/scans/${id}`);
    const row = page.locator('.scan-vuln-row');
    await expect(row.getByText('CVE-2026-1234', { exact: true })).toBeVisible();
    await row.getByText('Подробности · описание уязвимости и источники', { exact: true }).click();
    const sourceRows = row.locator('[aria-label="Источник alpine"]');
    await expect(sourceRows).toHaveCount(2);
    for (let index = 0; index < 2; index++) {
      const sourceRow = sourceRows.nth(index),
        assessment = assessments[index];
      await expect(sourceRow).toContainText(assessment.title.value);
      await expect(sourceRow).toContainText(assessment.description.value);
      await expect(sourceRow).toContainText(`исправление источника: ${assessment.fixedVersion}`);
      await expect(sourceRow).not.toContainText(assessments[1 - index].title.value);
    }
    stage = `${width}:chat-feedback`;
    const input = page.getByRole('textbox', { name: 'Вопрос чату' });
    await input.fill('я'.repeat(1025));
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveValue('я'.repeat(1025));
    await expect(page.locator('#scan-chat-input-error')).toContainText('Уберите 1 символ с конца.');
    await expect(page.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
    await noOverflow();
    expect(mutations).toEqual([]);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
    console.log(
      JSON.stringify({
        mode: 'synthetic-only',
        width,
        result: 'PASS',
        listGET: 3,
        forbiddenPOST: 0,
        overflow: 0,
        pageErrors: 0,
      }),
    );
    await context.close();
  }
} catch (error) {
  console.error(`website-b stage=${stage}`);
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
