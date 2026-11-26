import { expect, test as base, type Locator, type Page, type Route } from '@playwright/test';

const scansPath = '/api/v1/browser/scans';
const eligibilityPath = `${scansPath}/images/eligibility`;
const reference = 'registry-1.docker.io/library/nginx:1.24';

type Reply = (route: Route) => Promise<void>;

const test = base.extend<{ replies: Map<string, Reply> }>({
  replies: async ({ context, page, baseURL }, run) => {
    const replies = new Map<string, Reply>();
    const unexpected: string[] = [];
    const pageErrors: string[] = [];
    if (baseURL !== 'http://127.0.0.1:4193')
      throw new Error('Lane B requires its isolated loopback frontend');
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', (route) => {
      const request = route.request();
      const { origin, pathname } = new URL(request.url());
      const method = request.method();
      if (origin === baseURL) {
        if (method === 'GET' && !/^\/api(?:\/|$)/.test(pathname)) return route.continue();
        if (method === 'GET' && pathname === '/api/v1/auth/me') {
          return route.fulfill({ json: { id: 'lane-b-ui-fixture', email: 'lane-b@example.invalid' } });
        }
        if (method === 'GET' && pathname.startsWith('/api/v1/browser/runtime/')) {
          return route.fulfill({ status: 503, json: { errorCode: 'RUNTIME_UNAVAILABLE' } });
        }
        const reply = replies.get(`${method} ${pathname}`);
        if (reply) return reply(route);
      }
      unexpected.push(`${method} ${origin}${pathname}`);
      return route.abort();
    });
    await run(replies);
    expect(unexpected, 'blocked unexpected requests (including catalog and launch)').toEqual([]);
    expect(pageErrors, 'uncaught browser errors').toEqual([]);
  },
});

test.use({ viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true });

async function tabTo(page: Page, control: Locator) {
  await expect(control).toBeVisible();
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press('Tab');
    if (await control.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(control.and(page.locator(':focus-visible'))).toBeFocused();
  await expect(control).toHaveCSS('outline-style', 'solid');
}

async function expectNoOverflow(page: Page) {
  const widths = await page.evaluate(() => [
    document.documentElement.clientWidth,
    document.documentElement.scrollWidth,
  ]);
  expect(widths).toEqual([320, 320]);
}

test('history distinguishes a failed read from confirmed empty and offers the create route', async ({
  page,
  replies,
}) => {
  let reads = 0;
  replies.set(`GET ${scansPath}`, (route) =>
    ++reads === 1
      ? route.fulfill({ status: 503, json: { errorCode: 'TEST_UNAVAILABLE' } })
      : route.fulfill({ json: { scans: [], nextCursor: null } }),
  );
  await page.goto('/scans');
  const history = page.getByRole('main').getByRole('region', { name: 'Мои проверки', exact: true });
  const empty = history.getByRole('heading', { name: 'Проверок пока нет' });
  const failure = history.getByRole('alert');
  await expect(failure).toContainText('Список пока неизвестен');
  await expect(empty).toHaveCount(0);
  const retry = failure.getByRole('button', { name: 'Повторить загрузку' });
  await tabTo(page, retry);
  await page.keyboard.press('Enter');
  await expect(empty).toBeVisible();
  await expect(history.getByText(/Выберите «Новая проверка»/)).toBeVisible();
  await expect(failure).toHaveCount(0);
  expect(reads).toBe(2);
  const create = history.getByRole('link', { name: 'Новая проверка', exact: true });
  await tabTo(page, create);
  await expectNoOverflow(page);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/scans/new');
  await expect(page.getByRole('form', { name: 'Параметры скана' })).toBeVisible();
});

test('history rows expose distinct outcomes at one tab stop and wrap long image labels', async ({
  page,
  replies,
}) => {
  const targetLabel = `docker.io/synthetic/image:${'a'.repeat(120)}`;
  const identity = { digest: `sha256:${'a'.repeat(64)}`, platform: 'linux/amd64' };
  const failed = {
    ...identity,
    scanId: '11111111-2222-4333-8444-555555555555',
    targetLabel,
    state: 'failed',
  };
  const completed = {
    ...identity,
    scanId: '22222222-3333-4444-8555-666666666666',
    targetLabel: 'docker.io/synthetic/image:fixture',
    state: 'completed',
  };
  replies.set(`GET ${scansPath}`, (route) =>
    route.fulfill({ json: { scans: [failed, completed], nextCursor: null } }),
  );
  await page.goto('/scans');
  const failedRow = page.getByRole('link', { name: `Открыть отчёт: ${targetLabel}, ID ${failed.scanId}` });
  const completedRow = page.getByRole('link', { name: new RegExp(`ID ${completed.scanId}$`) });
  await tabTo(page, failedRow);
  const wrapsInsideRow = await failedRow.getByRole('heading').evaluate((heading) => {
    const row = heading.closest('a')!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(heading);
    const fragments = [...range.getClientRects()];
    return (
      new Set(fragments.map(({ top }) => top)).size > 1 &&
      fragments.every(({ left, right }) => left >= row.left && right <= row.right)
    );
  });
  expect(wrapsInsideRow).toBe(true);
  await expectNoOverflow(page);
  await expect(failedRow).toHaveAttribute('href', `/scans/${failed.scanId}`);
  await expect(failedRow).toHaveAccessibleDescription('Ошибка');
  await page.keyboard.press('Tab');
  await expect(completedRow).toBeFocused();
  await expect(completedRow).toHaveAccessibleDescription('Завершён');
});

test('eligibility retry stays focused while pending and never submits the create form', async ({
  page,
  replies,
}) => {
  let reads = 0;
  let release!: () => void;
  const response = new Promise<void>((resolve) => {
    release = resolve;
  });
  replies.set(`POST ${eligibilityPath}`, async (route) => {
    expect(route.request().postDataJSON()).toEqual({ imageReference: reference, checks: ['secret'] });
    if (++reads === 1) return route.fulfill({ status: 503, json: { errorCode: 'TEST_UNAVAILABLE' } });
    await response;
    return route.fulfill({
      json: {
        imageReference: reference,
        eligible: true,
        eligibility: 'public-hub-profile',
        allowedCheckSets: [['secret']],
        reason: 'READY',
      },
    });
  });
  try {
    await page.goto('/scans/new');
    const form = page.getByRole('form', { name: 'Параметры скана' });
    const manual = form.locator('summary').filter({ hasText: /^Указать адрес вручную$/ });
    await tabTo(page, manual);
    await page.keyboard.press('Enter');
    const input = form.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
    await expect(input).toBeVisible();
    await input.scrollIntoViewIfNeeded();
    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();
    await page.keyboard.insertText('nginx:1.24');
    await page.keyboard.press('Enter');
    await expect(form.getByRole('alert')).toContainText('Не удалось проверить доступность');
    const next = form.getByRole('button', { name: 'К подтверждению' });
    await tabTo(page, next);
    await page.keyboard.press('Enter');
    await expect(form.getByRole('heading', { name: '3 Подтверждение' })).toBeFocused();
    await page.keyboard.press('Tab');
    const consent = form.getByRole('checkbox', { name: /^Подтверждаю выбранную цель/ });
    await expect(consent).toBeFocused();
    const retry = form.getByRole('button', { name: 'Проверить доступность снова' });
    await tabTo(page, retry);
    await page.keyboard.press('Enter');
    await expect.poll(() => reads).toBe(2);
    await expect(retry).toBeDisabled();
    await expect(retry).toBeFocused();
    await page.keyboard.press('Enter');
    release();
    await expect(retry).toBeEnabled();
    await expect(retry).toBeFocused();
    await expect(form.getByRole('alert')).toHaveCount(0);
    await expect(form.getByRole('button', { name: 'Запустить проверку' })).toBeDisabled();
    await expect(consent).not.toBeChecked();
    const button = await retry.boundingBox();
    expect(button?.height).toBeGreaterThanOrEqual(44);
    await expectNoOverflow(page);
    expect(reads).toBe(2);
  } finally {
    release();
  }
});
