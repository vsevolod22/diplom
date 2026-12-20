// Compatibility rerun of ui-polish-acceptance.mjs with a fresh evidence destination only.
// Synthetic API only; never attaches to a live deployment.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react-swc';
import svgr from 'vite-plugin-svgr';
import { chromium, expect as baseExpect } from '@playwright/test';
import {
  owner,
  binding,
  rootPath,
  reportPath,
  dataset,
  status,
  contextFor,
  historyFor,
  disabledSummary,
  validateFixtures,
} from './release-ux.fixtures.mjs';

const expect = baseExpect.configure({ timeout: 7000 });
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'test-results/scan-polish-20261117/chat-account');
const startedAt = new Date().toISOString();
const folder = join(output, `run-${startedAt.replace(/[:.]/g, '-')}`);
const hash = (data) => createHash('sha256').update(data).digest('hex');
const draft = 'Черновик сохраняется при смене категории.';
const addedQuestionText = ' Alpha\nBeta';
const budget = {
  subject: owner,
  available: true,
  lifetimeBudget: {
    limitMicros: 10000000,
    usedMicros: 2000000,
    heldMicros: 1000000,
    remainingMicros: 7000000,
  },
};
const finance =
  /платн|платно|бесплатн|стоимост|бюджет|микро-USD|Последний ответ|на аккаунт за всё время|Оценка — не счёт|Учёт недоступен|квот|costMicros|requestBudgetUsd|\bUSD\b|₽|\$\s*\d/iu;
const result = {
  startedAt,
  mode: 'Actual composed app/report/chat/account; synthetic wire only; not live/provider/production build',
  widths: [],
  requests: [],
  denied: [],
  mockFailures: [],
  escapedApi: [],
  pageErrors: [],
  screenshots: [],
  socketsBlocked: 0,
  cleanup: {},
  limits: [
    'Headless desktop Chromium, not native phone/VoiceOver/NVDA or real OS IME.',
    'Viewport widths are not real browser zoom or before/after pixel parity.',
  ],
};
let server,
  browser,
  origin,
  chatContract,
  stopping = false;
const contexts = new Set(),
  releases = new Set();
async function manifest() {
  // Runtime-only inventory: new/parallel test files and generated evidence are intentionally excluded.
  const paths = ['index.html', 'package.json', 'pnpm-lock.yaml', 'vite.config.ts'];
  async function walk(path) {
    for (const entry of (await readdir(join(root, path), { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const next = `${path}/${entry.name}`;

      if (entry.isDirectory()) {
        await walk(next);
      } else if (entry.isFile()) {
        paths.push(next);
      }
    }
  }

  await walk('src');
  const files = {};
  for (const path of paths.sort()) {
    files[path] = hash(await readFile(join(root, path)));
  }

  return { files, sha256: hash(JSON.stringify(files)) };
}

async function ephemeralPort() {
  const probe = createTcpServer();
  try {
    await new Promise((done, fail) => {
      probe.once('error', fail);
      probe.listen(0, '127.0.0.1', done);
    });
    const value = probe.address().port;
    assert(![8080, 8081].includes(value));

    return value;
  } finally {
    if (probe.listening) {
      await new Promise((done, fail) => probe.close((error) => (error ? fail(error) : done())));
    }
  }
}

async function paint(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

async function ready(page, selector) {
  await expect(page.locator(selector).first()).toBeVisible();
  await expect(page.locator('.route-loading, .demo-auth__pending')).toHaveCount(0);
  await paint(page);
}

async function tabTo(page, target, maximum = 180) {
  for (let count = 0; count <= maximum; count++) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      return count;
    }

    await page.keyboard.press('Tab');
  }
  throw Error(`KEYBOARD_TARGET_NOT_REACHED: ${target}`);
}

async function geometry(page, selector = '#site-content') {
  const value = await page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();

    return {
      width: innerWidth,
      height: innerHeight,
      cssZoom: getComputedStyle(document.documentElement).zoom,
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
      x: rect.x,
      y: rect.y,
      right: rect.right,
      bottom: rect.bottom,
    };
  });
  assert(value.overflow <= 1, `PAGE_OVERFLOW: ${JSON.stringify(value)}`);

  if (selector !== '#site-content') {
    assert(
      value.x >= -1 && value.right <= value.width + 1 && value.y >= -1 && value.bottom <= value.height + 1,
      `CONTROL_CLIPPED: ${selector}`,
    );
  }

  return value;
}

async function capture(page, row, name) {
  await paint(page);
  const path = join(folder, `${row.width}-${name}.png`);
  await page.screenshot({ path, animations: 'disabled' });
  const bytes = await readFile(path);
  assert(bytes.length > 2000, 'SCREENSHOT_TOO_SMALL');
  result.screenshots.push({
    path: path.slice(root.length + 1),
    bytes: bytes.length,
    sha256: hash(bytes),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  });
}

async function check(page, row, name, action) {
  if (stopping) {
    throw Error('RUN_STOPPED_AT_BOUNDED_DEADLINE');
  }

  const item = { name, passed: false };
  row.checks.push(item);
  try {
    item.evidence = await action();
    item.passed = true;
  } catch (error) {
    item.error = String(error.stack ?? error).slice(0, 6000);
    item.focus = await page
      .evaluate(() => ({
        tag: document.activeElement?.tagName,
        role: document.activeElement?.getAttribute('role'),
        name: document.activeElement?.getAttribute('aria-label'),
        documentFocused: document.hasFocus(),
      }))
      .catch(() => null);
    await capture(page, row, `failure-${name}`).catch((captureError) => {
      item.captureError = String(captureError);
    });
    console.error(`FAIL ${row.width}/${name}: ${item.error}`);

    if (name.startsWith('category-') && !stopping) {
      try {
        if (await page.getByRole('listbox').count()) {
          await page.keyboard.press('Escape');
          await expect(page.getByRole('listbox')).toHaveCount(0);
          item.popupCleanup = 'Escape after preserved FAIL screenshot; original failure retained.';
        }
      } catch (cleanupError) {
        item.popupCleanupError = String(cleanupError);
      }
    }
  }
}

async function noFinance(locator) {
  const text = await locator.innerText();
  assert(!finance.test(text), `VISIBLE_FINANCIAL_COPY: ${text.match(finance)?.[0]}`);

  return { visibleFinanceAbsent: true };
}

async function chatReady(page) {
  const widget = page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true });
  const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
  await expect(widget).toBeVisible();
  await expect(editor).toBeVisible();
  await expect(editor).toHaveAttribute('contenteditable', 'true');
  await expect(editor).toHaveAttribute('aria-disabled', 'false');
  await expect(page.locator('.scan-chat-editor-skeleton')).toHaveCount(0);
  await expect(widget).toHaveAttribute('aria-hidden', 'false');
  assert.equal(await widget.evaluate((element) => element.inert), false);
  await expect(widget).toHaveCSS('opacity', '1');
  await expect(editor).toBeFocused();

  return { widget, editor };
}

function reportDataset(kind, url) {
  const value = dataset(kind, url);

  if (kind !== 'sbom' || url.searchParams.get('view') !== 'report-v1') {
    return value;
  }

  const name = url.searchParams.get('name'),
    ecosystem = url.searchParams.get('ecosystem'),
    sort = url.searchParams.get('sort');
  const rows = value.components.filter(
    (row) => (!name || row.name.includes(name.toLowerCase())) && (!ecosystem || row.ecosystem === ecosystem),
  );
  rows.sort((a, b) => a.name.localeCompare(b.name) * (sort === 'name:desc' ? -1 : 1));

  return {
    ...value,
    components: rows,
    nextCursor: null,
    page: {
      ...value.page,
      returnedCount: rows.length,
      matchedCount: rows.length,
      filters: { name, ecosystem },
    },
  };
}

async function fixture(row) {
  const context = await browser.newContext({
    viewport: { width: row.width, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  contexts.add(context);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(20000);
  page.on('pageerror', (error) => result.pageErrors.push({ width: row.width, message: error.message }));
  await context.routeWebSocket('**/*', (socket) => {
    result.socketsBlocked++;
    socket.close();
  });
  let head = historyFor(false);
  head = {
    ...head,
    revision: 11,
    decisions: [
      {
        id: randomUUID(),
        mutationId: randomUUID(),
        kind: 'user-decision',
        text: 'Синтетическая ранее сохранённая заметка.',
        report: binding,
        sources: [],
      },
    ],
  };
  const retainedDecisions = structuredClone(head.decisions);
  let release;
  const gate = new Promise((done) => {
    release = done;
  });
  releases.add(release);
  const data = {
    posts: [],
    armed: false,
    expectedQuestion: null,
    retainedDecisions,
    head: () => head,
    release,
    sbomBaseline: null,
  };
  row.posts = data.posts;
  await context.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const deny = (reason) => {
      result.denied.push({
        width: row.width,
        reason,
        method: request.method(),
        path: url.origin === origin ? url.pathname : 'external',
      });

      return route.abort();
    };

    if (url.origin !== origin) {
      return deny('external');
    }

    if (request.method() === 'POST' && url.pathname === `${rootPath}/llm/chat`) {
      try {
        assert(data.armed && data.posts.length === 0, 'UNARMED_OR_DUPLICATE_CHAT_POST');
        data.armed = false;
        const body = request.postDataJSON();
        assert.deepEqual(Object.keys(body).sort(), [
          'consent',
          'epoch',
          'mutationId',
          'question',
          'reportVersion',
          'revision',
        ]);
        assert.equal(request.headers().accept, 'application/x-ndjson');
        assert.deepEqual(body.consent, { accepted: true, policyVersion: contextFor(false).policyVersion });
        assert.equal(body.epoch, head.epoch);
        assert.equal(body.revision, head.revision);
        assert.equal(body.reportVersion, binding.reportVersion);
        // BlockNote represents a soft break as Markdown backslash+newline; compare decoded plain content, not wire syntax to innerText.
        assert.equal(typeof data.expectedQuestion, 'string');
        assert.equal(
          body.question.replace(/\\\n/g, '\n').replace(/\s+/g, ' ').trim(),
          data.expectedQuestion.replace(/\s+/g, ' ').trim(),
        );
        assert(body.question.includes('\n'), 'SENT_QUESTION_MUST_RETAIN_TYPED_SOFT_BREAK');
        assert(/^[a-f0-9-]{36}$/.test(body.mutationId));
        data.posts.push(body);
        await gate;
        const before = { ...contextFor(false), revision: head.revision };
        const turnId = randomUUID(),
          revision = head.revision + 2;
        const reply = {
          ...binding,
          kind: 'hypothesis',
          text: 'Синтетический ответ: провайдер не вызывался.',
          sources: [head.turns[0].reply.sources[0]],
        };
        const common = {
          ...binding,
          epoch: head.epoch,
          revision,
          mutationId: body.mutationId,
          turnId,
          v: 1,
          deliveryMode: 'validated-completed-reply',
          nativeProviderStream: false,
        };
        const frames = [
          {
            ...common,
            type: 'usage',
            seq: 0,
            usage: {
              input: 100,
              output: 10,
              costMicros: 0,
              source: 'server-validated-provider-reported-not-invoice',
            },
          },
          { ...common, type: 'citation', seq: 1, index: 0, source: reply.sources[0] },
          { ...common, type: 'delta', seq: 2, index: 0, text: reply.text },
          {
            ...common,
            type: 'done',
            seq: 3,
            outcome: 'completed',
            kind: 'hypothesis',
            textBytes: Buffer.byteLength(reply.text),
            citationCount: 1,
            deltaCount: 1,
          },
        ];
        const parser = chatContract.createChatFrameParser(before, body.mutationId);
        for (const frame of frames) {
          parser.accept(frame);
        }
        assert.deepEqual(parser.finish().reply, reply);
        head = {
          ...head,
          revision,
          turns: [
            ...head.turns,
            {
              id: turnId,
              mutationId: body.mutationId,
              state: 'completed',
              question: body.question,
              report: binding,
              createdAt: 0,
              reply,
            },
          ],
        };
        chatContract.chatHistorySchema.parse(head);
        assert.deepEqual(head.decisions, retainedDecisions);

        return route.fulfill({
          status: 200,
          contentType: 'application/x-ndjson; charset=utf-8',
          body: frames.map((frame) => JSON.stringify(frame) + '\n').join(''),
        });
      } catch (error) {
        result.mockFailures.push({ width: row.width, message: String(error.stack ?? error).slice(0, 4000) });

        return route.abort();
      }
    }

    if (request.method() !== 'GET') {
      return deny('nonGET-outside-armed-mocked-chat');
    }

    if (!url.pathname.startsWith('/api/')) {
      return route.continue();
    }

    result.requests.push({ width: row.width, path: url.pathname, search: url.search });
    const json = (body, code = 200) =>
      route.fulfill({
        status: code,
        contentType: 'application/json',
        body: JSON.stringify(body),
        headers: { 'Cache-Control': 'no-store' },
      });

    if (url.pathname === '/api/v1/auth/me') {
      return json({ id: owner, email: 'fixture@example.invalid' });
    }

    if (url.pathname === '/api/v1/auth/ai-usage') {
      return json(budget);
    }

    if (url.pathname === '/api/v1/runtime') {
      return json({ errorCode: 'FIXTURE_ROUTE_ONLY' }, 404);
    }

    if (url.pathname === rootPath) {
      return json(status);
    }

    if (url.pathname === `${rootPath}/llm/context`) {
      return json(disabledSummary);
    }

    if (url.pathname === `${rootPath}/llm/chat/context`) {
      return json({ ...contextFor(false), revision: head.revision });
    }

    if (url.pathname === `${rootPath}/llm/history`) {
      return json(head);
    }

    if (url.pathname === `${rootPath}/llm/chat/usage`) {
      return json({ ...binding, available: false, admission: { status: 'unavailable' } });
    }

    if (url.pathname === `${rootPath}/llm/chat/readiness`) {
      return json({ errorCode: 'LLM_CONFIGURATION_UNAVAILABLE' }, 503);
    }

    const kind = ['results', 'sbom', 'vuln'].find((value) => url.pathname === `${rootPath}/${value}`);

    return kind ? json(reportDataset(kind, url)) : deny('unhandled-API');
  });

  return {
    page,
    data,
    close: async () => {
      release();
      releases.delete(release);
      await context.close();
      contexts.delete(context);
    },
  };
}

async function qualify() {
  result.sourceBefore = await manifest();
  result.runnerSha256 = hash(await readFile(fileURLToPath(import.meta.url)));
  result.fixtureSha256 = hash(await readFile(join(root, 'tests-e2e/release-ux.fixtures.mjs')));
  const port = await ephemeralPort();
  origin = `http://127.0.0.1:${port}`;
  result.origin = origin;
  server = await createServer({
    root,
    configFile: false,
    envDir: false,
    envPrefix: [],
    clearScreen: false,
    cacheDir: join(folder, 'vite-cache'),
    plugins: [tailwindcss(), react(), svgr()],
    resolve: { alias: { '@': join(root, 'src') } },
    optimizeDeps: { entries: ['index.html'] },
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false, proxy: {}, open: false },
  });
  server.middlewares.use((request, response, next) => {
    if (request.url?.startsWith('/api/')) {
      result.escapedApi.push(request.url.split('?')[0]);
      response.writeHead(503);
      response.end('NO_BACKEND');
    } else {
      next();
    }
  });
  await server.listen();
  result.fixtureValidation = await validateFixtures(server);
  chatContract = await server.ssrLoadModule('/src/shared/api/scans/llmChatContract.ts');
  const accountContract = await server.ssrLoadModule('/src/features/auth/accountBudget.ts');
  accountContract.accountBudgetSchema.parse(budget);
  browser = await chromium.launch({
    headless: true,
    timeout: 20000,
    env: { ...process.env },
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-domain-reliability',
      '--no-proxy-server',
    ],
  });
  result.browser = browser.version();
  for (const width of [320, 375, 1280]) {
    if (stopping) {
      break;
    }

    const row = { width, checks: [], routes: [] };
    result.widths.push(row);
    const { page, data, close } = await fixture(row);
    const go = async (path, selector) => {
      row.routes.push(origin + path);
      await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
      await ready(page, selector);
    };
    try {
      await go('/', '#home-title');
      await check(page, row, 'landing-ready-no-finance', async () => {
        await expect(page.locator('#home-title')).toHaveCSS('opacity', '1');

        return noFinance(page.locator('body'));
      });
      await check(page, row, 'landing-reflow-reduced-raster', async () => {
        for (const selector of ['.home__preview', '.home__ticker-track', '.home__outro-sun']) {
          await expect(page.locator(selector)).toHaveCSS('animation-name', 'none');
        }
        await capture(page, row, 'landing');

        return geometry(page);
      });
      await go('/account', '#account-ai-limits');
      const account = page.locator('#account-ai-limits');
      await check(page, row, 'account-limit-approx1500', async () => {
        await expect(account).toHaveAttribute('aria-busy', 'false');
        await expect(account.locator('.demo-auth__budget-amount')).toHaveText(/≈\s*1\s*500\s*₽/);
        assert(result.requests.some((r) => r.width === width && r.path === '/api/v1/auth/ai-usage'));

        return { fixture: budget };
      });
      await check(page, row, 'account-retained-used-held-remaining', async () => {
        for (const [key, value] of [
          ['remaining', '1\\s*050'],
          ['used', '300'],
          ['held', '150'],
        ]) {
          await expect(account.locator(`[data-budget="${key}"] dd`)).toHaveText(
            new RegExp(`≈\\s*${value}\\s*₽`),
          );
        }
        await expect(account.getByRole('progressbar', { name: 'Остаток лимита ИИ' })).toHaveAttribute(
          'aria-valuenow',
          '70',
        );

        return { limitUsd: 10, usedUsd: 2, heldUsd: 1, remainingUsd: 7, remainingPercent: 70 };
      });
      await check(page, row, 'account-refresh-retains-snapshot', async () => {
        const before = result.requests.filter(
          (r) => r.width === width && r.path === '/api/v1/auth/ai-usage',
        ).length;
        const refresh = account.getByRole('button', { name: 'Обновить лимиты', exact: true });
        await tabTo(page, refresh);
        await page.keyboard.press('Enter');
        await expect
          .poll(
            () =>
              result.requests.filter((r) => r.width === width && r.path === '/api/v1/auth/ai-usage').length,
          )
          .toBe(before + 1);
        await expect(account).toHaveAttribute('aria-busy', 'false');
        await expect(account.locator('.demo-auth__budget-amount')).toHaveText(/≈\s*1\s*500\s*₽/);

        return { additionalGet: 1, snapshotUnchanged: true };
      });
      await check(page, row, 'account-profile-details-raster', async () => {
        const details = account.locator('summary');
        await tabTo(page, details);
        await page.keyboard.press('Enter');
        await expect(account.getByText('$10', { exact: true })).toBeVisible();
        await expect(account.getByText('$2', { exact: true })).toBeVisible();
        await expect(account.getByText('$1', { exact: true })).toBeVisible();
        await expect(account.getByText('$7', { exact: true })).toBeVisible();
        await expect(account).toContainText('не текущий валютный курс');
        await expect(account).toContainText('не сбрасывается');
        await account.scrollIntoViewIfNeeded();
        await capture(page, row, 'profile-budget');

        return geometry(page);
      });
      await go('/scans/new', '#scan-launch-help');
      await check(page, row, 'create-no-runtime-controls', async () => {
        assert(
          !/containerd|runtime|docker\.sock|Docker Engine|Режим выполнения/iu.test(
            await page.locator('main').innerText(),
          ),
        );
        await expect(page.locator('[name="runtime"], #runtime-select, [aria-label="Runtime"]')).toHaveCount(
          0,
        );
        assert.equal(data.posts.length, 0);

        return { runtimeControlsAbsent: true, scansStarted: 0 };
      });
      await check(page, row, 'create-reflow-raster', async () => {
        await capture(page, row, 'create');

        return geometry(page);
      });
      await go(reportPath, '.scan-vuln-row');
      await check(page, row, 'report-history-no-finance-no-decisions', async () => {
        await expect(page.locator('#scan-report-chat')).toHaveAttribute('aria-busy', 'false');
        await expect(page.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(5);
        await expect(page.locator('.scan-chat-decisions')).toHaveCount(0);

        return noFinance(page.locator('body'));
      });
      await check(page, row, 'report-seven-cve', async () => {
        await expect(page.locator('#scan-report-vulnerabilities .scan-vuln-row')).toHaveCount(7);

        return { rows: 7, geometry: await geometry(page) };
      });
      let sbom;
      await check(page, row, 'sbom-applied-query-plus-unapplied-draft', async () => {
        sbom = page.locator('details[aria-label="Пакеты SBOM"]');
        const summary = sbom.locator(':scope > summary');
        await tabTo(page, summary);
        await page.keyboard.press('Enter');
        const filters = sbom.getByText('Фильтры и сортировка · Пакеты', { exact: true });
        await tabTo(page, filters);
        await page.keyboard.press('Enter');
        const name = sbom.getByRole('textbox', { name: 'Название пакета', exact: true });
        await name.fill('synthetic-inventory-1');
        await sbom.getByRole('button', { name: 'Найти пакет', exact: true }).click();
        await expect(sbom.getByText('synthetic-inventory-1', { exact: true })).toBeVisible();
        await expect(name).toBeEnabled();
        await name.fill('draft-unapplied');
        data.sbomBaseline = result.requests.filter(
          (r) => r.width === width && r.path === `${rootPath}/sbom`,
        ).length;
        assert(
          result.requests.some(
            (r) =>
              r.width === width &&
              r.path === `${rootPath}/sbom` &&
              new URLSearchParams(r.search).get('name') === 'synthetic-inventory-1',
          ),
        );

        return {
          appliedName: 'synthetic-inventory-1',
          unappliedDraft: 'draft-unapplied',
          reads: data.sbomBaseline,
        };
      });
      const category = page.locator('#finding-filter');
      await check(page, row, 'category-keyboard-dark-options-selection', async () => {
        await tabTo(page, category);
        await page.keyboard.press('Enter');
        const list = page.getByRole('listbox');
        await expect(list).toBeVisible();
        await expect(list.getByRole('option')).toHaveCount(3);
        const colors = await list.evaluate((element) => ({
          bg: getComputedStyle(element).backgroundColor,
          fg: getComputedStyle(element).color,
        }));
        assert.equal(colors.bg, 'rgb(33, 31, 52)');
        const all = list.getByRole('option', { name: 'Все категории', exact: true });
        const vulnerabilities = list.getByRole('option', { name: 'Уязвимости пакетов', exact: true });
        await expect(all).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(vulnerabilities).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(category).toContainText('Уязвимости пакетов');
        await expect(category).toBeFocused();
        await expect(list).toHaveCount(0);

        return { colors, keyboardSelected: 'Уязвимости пакетов' };
      });
      await check(page, row, 'category-click-hover-preserves-sbom', async () => {
        await category.click();
        const list = page.getByRole('listbox');
        const selected = list.getByRole('option', { name: 'Уязвимости пакетов', exact: true });
        await expect(selected).toBeFocused();
        await expect(selected).toHaveAttribute('aria-selected', 'true');
        const secret = list.getByRole('option', { name: 'Возможные секреты', exact: true });
        await secret.hover();
        await expect(secret).toHaveAttribute('data-highlighted', '');
        const colors = await secret.evaluate((element) => ({
          bg: getComputedStyle(element).backgroundColor,
          fg: getComputedStyle(element).color,
        }));
        await capture(page, row, 'category-selected-hover');
        await geometry(page, '.scan-select__content');
        await secret.click();
        await expect(category).toContainText('Возможные секреты');
        await category.click();
        await page.getByRole('option', { name: 'Все категории', exact: true }).click();
        await expect(category).toContainText('Все категории');
        await expect(sbom.getByRole('textbox', { name: 'Название пакета', exact: true })).toHaveValue(
          'draft-unapplied',
        );
        await expect(sbom.getByText('synthetic-inventory-1', { exact: true })).toBeVisible();
        assert.equal(
          result.requests.filter((r) => r.width === width && r.path === `${rootPath}/sbom`).length,
          data.sbomBaseline,
          'CATEGORY_RESET_OR_REFETCHED_SBOM_QUERY',
        );

        return { hoverColors: colors, preservedAppliedQuery: true, preservedDraft: true, extraSbomGets: 0 };
      });
      await check(page, row, 'chat-entry-ready-draft', async () => {
        const link = page.getByRole('link', { name: 'Задать вопрос', exact: true });
        await tabTo(page, link);
        await page.keyboard.press('Enter');
        const { widget, editor } = await chatReady(page);
        await page.keyboard.type(draft);
        await expect(editor).toHaveText(draft);
        await expect(widget.locator('.scan-chat-decisions')).toHaveCount(0);
        await expect(widget.getByRole('button', { name: /Сохранить решение/ })).toHaveCount(0);
        await capture(page, row, 'chat-draft');

        return geometry(page, '.scan-chat-widget');
      });
      await check(page, row, 'chat-info-no-finance', async () => {
        const trigger = page.getByRole('button', { name: 'Данные и использование', exact: true });
        await tabTo(page, trigger);
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog', { name: 'Данные и использование', exact: true });
        await expect(dialog).toBeVisible();
        await noFinance(dialog);
        await expect(dialog).toContainText('стороннему провайдеру');
        await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
        const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
        await tabTo(page, editor);
        await expect(editor).toHaveText(draft);

        return noFinance(page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true }));
      });
      await check(page, row, 'shift-enter-newline-no-post', async () => {
        const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
        await expect(editor).toBeFocused();
        await expect(editor).toHaveText(draft);
        const selection = await editor.evaluate((element) => {
          const selected = getSelection();
          const offset = (node, position) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            range.setEnd(node, position);

            return range.toString().length;
          };

          return {
            inside: element.contains(selected.anchorNode) && element.contains(selected.focusNode),
            anchor: offset(selected.anchorNode, selected.anchorOffset),
            focus: offset(selected.focusNode, selected.focusOffset),
          };
        });
        assert(selection.inside, 'QUESTION_INSERTION_SELECTION_OUTSIDE_EDITOR');
        const from = Math.min(selection.anchor, selection.focus),
          to = Math.max(selection.anchor, selection.focus);
        data.expectedQuestion = draft.slice(0, from) + addedQuestionText + draft.slice(to);
        await page.keyboard.type(' Alpha');
        await page.keyboard.press('Shift+Enter');
        await page.keyboard.type('Beta');
        await expect(editor).toHaveText(data.expectedQuestion, { useInnerText: true });
        assert((await editor.innerText()).includes('Alpha\nBeta'), 'SOFT_BREAK_MISSING');
        assert.equal(data.posts.length, 0);

        return {
          newLine: true,
          posts: 0,
          initialSelection: selection,
          expectedPlainQuestion: data.expectedQuestion,
        };
      });

      await check(page, row, 'enter-single-bound-mocked-chat-mutation', async () => {
        const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
        await expect(editor).toBeFocused();
        assert.equal(typeof data.expectedQuestion, 'string');
        await expect(editor).toHaveText(data.expectedQuestion, { useInnerText: true });
        const send = page.getByRole('button', { name: 'Отправить вопрос', exact: true });
        await expect(send).toBeEnabled();
        data.armed = true;
        await page.keyboard.down('Enter');
        await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        await expect.poll(() => data.posts.length).toBe(1);
        await expect(send).toBeDisabled();
        data.release();
        await expect(page.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(6);
        await expect(editor).toHaveText('');
        assert.equal(data.posts.length, 1);
        assert.deepEqual(data.head().decisions, data.retainedDecisions);
        await noFinance(page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true }));

        return {
          posts: 1,
          question: data.posts[0].question,
          mutationId: data.posts[0].mutationId,
          revision: data.head().revision,
          retainedDecisionCount: data.retainedDecisions.length,
          validNdjsonAndDurableReread: true,
        };
      });
      await check(page, row, 'inert-immediate-exit-rapid-reopen-draft', async () => {
        const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
        await expect(editor).toHaveAttribute('aria-disabled', 'false');
        await tabTo(page, editor);
        await expect(editor).toHaveText('');
        await page.keyboard.type(draft);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const launcher = page.getByRole('button', { name: 'Открыть чат по отчёту', exact: true });
        let exit;
        try {
          if (await page.evaluate(() => CSS.supports('transition-behavior', 'allow-discrete'))) {
            await expect(page.locator('.scan-chat-widget')).toHaveCSS(
              'transition-duration',
              '0.18s, 0.22s, 0.22s',
            );
          }

          await page.keyboard.press('Escape');
          exit = await page.locator('.scan-chat-widget').evaluate((element) => ({
            hidden: element.hidden,
            inert: element.inert,
            ariaHidden: element.getAttribute('aria-hidden'),
            display: getComputedStyle(element).display,
            opacity: getComputedStyle(element).opacity,
            transitions: getComputedStyle(element).transitionDuration,
            discreteSupported: CSS.supports('transition-behavior', 'allow-discrete'),
          }));
          assert(
            exit.hidden && exit.inert && exit.ariaHidden === 'true',
            'EXIT_NOT_IMMEDIATELY_INERT_AND_AX_HIDDEN',
          );

          if (exit.discreteSupported) {
            assert.notEqual(exit.display, 'none', 'SUPPORTED_NORMAL_MOTION_EXIT_NOT_PAINTED');
          }

          await expect(launcher).toBeFocused();
          await page.keyboard.press('Enter');
          await chatReady(page);
          await expect(editor).toHaveText(draft);
        } finally {
          await page.emulateMedia({ reducedMotion: 'reduce' });
        }
        for (let cycle = 0; cycle < 5; cycle++) {
          await page.keyboard.press('Escape');
          await expect(launcher).toBeFocused();
          assert(
            await page
              .locator('.scan-chat-widget')
              .evaluate(
                (element) =>
                  element.hidden && element.inert && element.getAttribute('aria-hidden') === 'true',
              ),
          );
          await page.keyboard.press('Enter');
          await chatReady(page);
          await expect(editor).toHaveText(draft);
        }
        assert.equal(data.posts.length, 1);

        return {
          normalMotionExit: exit,
          immediateReopen: true,
          reducedMotionRapidCycles: 5,
          draftRetained: true,
        };
      });
      await check(page, row, 'send-hover-layout-reduced-raster', async () => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const send = page.getByRole('button', { name: 'Отправить вопрос', exact: true });
        const before = await send.boundingBox();
        await send.hover();
        const after = await send.boundingBox();
        assert(before.width >= 44 && before.height >= 44);
        assert.deepEqual(after, before, 'SEND_HOVER_LAYOUT_SHIFT');
        const hover = await send.evaluate((element) => ({
          bg: getComputedStyle(element).backgroundColor,
          color: getComputedStyle(element).color,
        }));
        await expect(page.locator('.scan-chat-widget')).toHaveCSS('transition-duration', '0s');
        await capture(page, row, 'send-hover-widget');

        return { hover, box: after, geometry: await geometry(page, '.scan-chat-widget') };
      });
      // Run synthetic composition last so its browser/model lifecycle cannot contaminate native-key send setup.
      await check(page, row, 'ime-and-229-enter-prevent-send', async () => {
        const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
        await tabTo(page, editor);
        await expect(editor).toBeFocused();
        const beforePosts = data.posts.length;
        const probe = await editor.evaluate((element) => {
          element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
          const ime = new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            isComposing: true,
            bubbles: true,
            cancelable: true,
          });
          element.dispatchEvent(ime);
          const legacy = new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            keyCode: 229,
            which: 229,
            bubbles: true,
            cancelable: true,
          });
          element.dispatchEvent(legacy);
          element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' }));

          return {
            synthetic: true,
            isComposing: ime.isComposing,
            legacy229: legacy.keyCode,
            trusted: ime.isTrusted,
          };
        });
        assert.equal(probe.isComposing, true);
        assert.equal(probe.legacy229, 229);
        assert.equal(data.posts.length, beforePosts);
        await expect(editor).toBeFocused();

        return {
          ...probe,
          beforePosts,
          afterPosts: data.posts.length,
          additionalPosts: 0,
          limit: 'Synthetic DOM IME guards, not native OS IME.',
        };
      });
      assert.equal(data.posts.length, 1, 'EXACTLY_ONE_SYNTHETIC_CHAT_POST_PER_WIDTH');
    } catch (error) {
      row.error = String(error.stack ?? error).slice(0, 5000);
    } finally {
      await close();
    }
  }
}

async function cleanup() {
  for (const release of releases) {
    release();
  }
  for (const context of contexts) {
    await context.close().catch(() => {});
  }
  contexts.clear();

  if (browser) {
    await browser.close();
    result.cleanup.browserClosed = true;
  }

  if (server) {
    await server.close();
    result.cleanup.serverClosed = true;
  }
}

await mkdir(folder, { recursive: true });
let timer;
const deadline = new Promise((_, fail) => {
  timer = setTimeout(() => {
    stopping = true;
    fail(Error('WHOLE_RUN_DEADLINE_210_SECONDS'));
  }, 210000);
});
const signal = () => {
  void cleanup().finally(() => {
    process.exitCode = 1;
  });
};
process.once('SIGTERM', signal);
process.once('SIGINT', signal);
try {
  await Promise.race([qualify(), deadline]);
} catch (error) {
  result.fatal = String(error.stack ?? error).slice(0, 6000);
} finally {
  clearTimeout(timer);
  await cleanup().catch((error) => {
    result.cleanup.error = String(error);
  });
  result.sourceAfter = await manifest();
  result.sourceChanges = [
    ...new Set([...Object.keys(result.sourceBefore?.files ?? {}), ...Object.keys(result.sourceAfter.files)]),
  ].filter((path) => result.sourceBefore?.files[path] !== result.sourceAfter.files[path]);
  result.sourceStable = result.sourceChanges.length === 0;
  const checks = result.widths.flatMap((row) => row.checks);
  result.summary = {
    total: checks.length,
    passed: checks.filter((item) => item.passed).length,
    failed: result.widths.flatMap((row) =>
      row.checks.filter((item) => !item.passed).map((item) => `${row.width}/${item.name}`),
    ),
    failedWidths: result.widths.filter((row) => row.error).map((row) => row.width),
    mockedChatPosts: result.widths.reduce((sum, row) => sum + row.posts.length, 0),
  };
  result.passed =
    !result.fatal &&
    result.summary.total === 60 &&
    result.summary.passed === 60 &&
    !result.summary.failedWidths.length &&
    result.summary.mockedChatPosts === 3 &&
    result.sourceStable &&
    !result.denied.length &&
    !result.mockFailures.length &&
    !result.escapedApi.length &&
    !result.pageErrors.length;
  result.finishedAt = new Date().toISOString();
  await writeFile(join(folder, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify(
      {
        folder: folder.slice(root.length + 1),
        passed: result.passed,
        summary: result.summary,
        sourceStable: result.sourceStable,
        sourceChanges: result.sourceChanges,
        denied: result.denied.length,
        mockFailures: result.mockFailures.length,
        escapedApi: result.escapedApi.length,
        pageErrors: result.pageErrors.length,
        cleanup: result.cleanup,
        fatal: result.fatal,
      },
      null,
      2,
    ),
  );
  process.exitCode = result.passed ? 0 : 1;
}
