// Run with node tests-e2e/chat-composer-send-lifecycle.mjs. No backend or provider.
import assert from 'node:assert/strict';
import { createServer as createTcpServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium, expect as playwrightExpect } from '@playwright/test';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react-swc';
import { createServer } from 'vite';
import svgr from 'vite-plugin-svgr';
import {
  binding,
  contextFor,
  dataset,
  historyFor,
  owner,
  reportPath,
  rootPath,
  status,
  usage,
} from './release-ux.fixtures.mjs';

const expect = playwrightExpect.configure({ timeout: 7000 });
const root = fileURLToPath(new URL('../', import.meta.url));
const chatPath = `${rootPath}/llm/chat`;
const summaryPath = `${rootPath}/llm/summary`;
const summaryContext = {
  ...binding,
  enabled: true,
  summaryResultRead: true,
  policyVersion: 'e'.repeat(64),
  disclosure: {
    provider: 'OpenRouter',
    model: 'dots-studio/dots-3-note-preview:free',
    providers: ['atlas-cloud/fp8'],
    region: 'global',
    retention: 'no-training',
    operatorApprovedRouting: true,
    providerComplianceNotProvenByDeclaration: true,
    requestBudgetUsd: 0,
    freeOnly: true,
    maxPrice: { prompt: 0, completion: 0, request: 0 },
    data: 'Sanitized scanner findings, package names, installed and reported fixed versions, and coverage; no raw evidence or credentials.',
  },
};
const summarySource = historyFor(false).turns[0].reply.sources[0].finding;
const summaryText = 'Сверьте эту находку с исходным отчётом.';
const savedSummary = {
  ...binding,
  hypotheses: [{ kind: 'hypothesis', text: summaryText, citations: [summarySource.findingId] }],
  scannerFacts: [summarySource],
};
const lines = Array.from(
  { length: 27 },
  (_, index) =>
    `Line ${String(index + 1).padStart(2, '0')}: Check the package version against the synthetic report.`,
);

// Vite treats port 0 as its default port. Reserve an OS-selected loopback port instead.
const probe = createTcpServer();
await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
const { port } = probe.address();
await new Promise((resolve, reject) => probe.close((error) => (error ? reject(error) : resolve())));
assert.notEqual(port, 4178, 'must not use the shared browser port');
const origin = `http://127.0.0.1:${port}`;
const server = await createServer({
  root,
  configFile: false,
  envDir: false,
  envPrefix: [],
  logLevel: 'error',
  plugins: [tailwindcss(), react(), svgr()],
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  optimizeDeps: { entries: ['index.html'] },
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false, proxy: {}, open: false },
});
const escapedApi = [];
server.middlewares.use((request, response, next) => {
  if (!request.url?.startsWith('/api/')) {
    return next();
  }

  escapedApi.push(request.url);
  response.writeHead(503).end('NO_BACKEND');
});

async function verifySend(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: width <= 360 ? 600 : 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const denied = [];
  const posts = [];
  let summaryReads = 0;
  const pageErrors = [];
  let release, releaseSummary;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const heldSummary = new Promise((resolve) => {
    releaseSummary = resolve;
  });
  const result = { width, pageErrors, denied };
  try {
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const json = (body, status = 200) => route.fulfill({ json: body, status });

      if (url.origin === origin) {
        if (method === 'POST' && url.pathname === chatPath) {
          posts.push(request.postDataJSON());
          await held;

          return json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
        }

        if (method === 'GET') {
          if (!url.pathname.startsWith('/api/')) {
            return route.continue();
          }

          if (url.pathname === '/api/v1/auth/me') {
            return json({ id: owner, email: 'fixture@example.invalid' });
          }

          if (url.pathname === '/api/v1/auth/report-preferences') {
            return json({ subject: owner, language: 'original', autoSummary: false, revision: null });
          }

          if (url.pathname === '/api/v1/runtime') {
            return json({}, 404);
          }

          if (url.pathname === rootPath) {
            return json(status);
          }

          if (url.pathname === `${rootPath}/llm/context`) {
            return json(summaryContext);
          }

          if (url.pathname === summaryPath) {
            if (++summaryReads === 1) {
              await heldSummary;

              return json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
            }

            return json(savedSummary);
          }

          if (url.pathname === `${chatPath}/context`) {
            return json(contextFor(false));
          }

          if (url.pathname === `${chatPath}/usage`) {
            return json(usage);
          }

          if (url.pathname === `${chatPath}/readiness`) {
            return json({}, 503);
          }

          if (url.pathname === `${rootPath}/llm/history`) {
            return json(historyFor(false));
          }

          const kind = ['results', 'vuln', 'sbom'].find((value) => url.pathname === `${rootPath}/${value}`);

          if (kind) {
            return json(dataset(kind, url));
          }
        }
      }

      denied.push(`${method} ${url.origin}${url.pathname}`);

      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(error.stack ?? error.message));
    await page.goto(origin + reportPath, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Объяснение ИИ', exact: true }).click();
    const summary = page.getByRole('region', { name: 'Объяснение ИИ' });
    await expect(summary).toHaveAttribute('data-state', 'loading');
    await expect(summary.getByRole('status')).toContainText('Ищем сохранённый разбор');
    assert.equal(await summary.getByRole('progressbar').getAttribute('value'), null);
    await expect(summary.locator('[data-summary-loading]')).toBeVisible();
    await expect(summary.locator('.scan-summary-progress__indicator')).toHaveCount(0);
    releaseSummary();
    await expect(summary).toHaveAttribute('data-state', 'empty');
    await expect(summary.getByRole('status')).toHaveText(/Сохранённого ИИ-разбора пока нет/);
    await expect(summary.getByRole('button', { name: 'Проверить сохранённый разбор' })).toHaveCount(0);
    const enable = summary.getByRole('button', { name: 'Включить авторазбор' });
    await expect(enable).toHaveAccessibleDescription(/Условия OpenRouter · \$0/);
    await summary.getByText('Условия OpenRouter · $0', { exact: true }).click();
    await expect(enable).toHaveAccessibleDescription(/OpenRouter → atlas-cloud\/fp8.*хранение возможно/);
    assert.equal(summaryReads, 1);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => summaryReads).toBe(2);
    await expect(summary).toHaveAttribute('data-state', 'result');
    await expect(summary.getByRole('status')).toHaveText('ИИ-разбор готов');
    await expect(summary.getByRole('status')).toHaveCSS('color', 'rgb(213, 251, 87)');
    await expect(summary).toHaveCSS('background-color', 'rgb(20, 19, 26)');
    await expect(summary).toHaveCSS('background-image', 'none');
    const explanation = summary.locator('.scan-summary-explanation > summary');
    await expect(explanation).toHaveCSS('color', 'rgb(192, 170, 255)');
    await expect(summary.getByText(summaryText)).toBeHidden();
    await explanation.press('Enter');
    await expect(summary.getByText(summaryText)).toBeVisible();
    const sources = summary.getByLabel('Источники абзаца 1');
    await expect(sources.locator('[data-finding-id]')).toHaveAttribute(
      'data-finding-id',
      summarySource.findingId,
    );
    await expect(sources.getByRole('link', { name: 'Открыть раздел «Возможные секреты»' })).toBeVisible();
    result.summaryStates = ['loading', 'empty', 'result'];
    await expect(page.locator('#scan-report-chat')).toHaveAttribute('aria-busy', 'false');
    await page.getByRole('link', { name: 'Задать вопрос', exact: true }).press('Enter');
    const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
    const send = page.getByRole('button', { name: 'Отправить вопрос', exact: true });
    await expect(editor).toBeFocused();
    const notice = page.locator('#scan-chat-send-help');
    await expect(notice).toBeInViewport({ ratio: 1 });
    await expect(notice).toContainText('OpenRouter (novita/bf16)');
    await expect(notice).toContainText('Тариф провайдера — $0.');
    await expect(editor).toHaveAccessibleDescription(/OpenRouter.*очищенный вопрос.*хранения и обучения/);
    await expect(send).toHaveAccessibleDescription(/OpenRouter.*очищенный вопрос.*хранения и обучения/);
    await expect(send).toBeInViewport({ ratio: 1 });
    const emptyHeight = await editor.evaluate((element) => element.clientHeight);
    assert(emptyHeight <= 64, `empty editor is not compact: ${emptyHeight}px`);
    const widget = page.getByRole('dialog', { name: 'Ассистент отчёта' });
    assert.equal(await widget.evaluate((node) => getComputedStyle(node).transitionDuration), '0s');
    const tools = widget.getByRole('group', { name: 'Форматирование Markdown' }).getByRole('button');
    await expect(tools).toHaveCount(7);
    await page.keyboard.press('Alt+F10');
    await expect(tools.first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor).toBeFocused();
    assert.equal(posts.length, 0, 'reading the disclosure and using formatting controls do not send');
    for (const [index, line] of lines.entries()) {
      if (index) {
        await page.keyboard.press('Shift+Enter');
      }

      await page.keyboard.insertText(line);
    }
    const draft = lines.join('\n');
    await expect(editor).toHaveText(draft, { useInnerText: true });
    await expect(send).toBeEnabled();
    assert.equal(posts.length, 0, 'Shift+Enter must not submit');
    const draftGeometry = await editor.evaluate((element) => ({
      height: element.clientHeight,
      scrollHeight: element.scrollHeight,
      overflowY: getComputedStyle(element).overflowY,
    }));
    assert(
      draftGeometry.height > emptyHeight &&
        draftGeometry.height <= 144 &&
        draftGeometry.scrollHeight > draftGeometry.height &&
        draftGeometry.overflowY === 'auto',
      JSON.stringify(draftGeometry),
    );
    await expect(notice).toBeInViewport({ ratio: 1 });
    await expect(send).toBeInViewport({ ratio: 1 });
    const bounds = await editor.boundingBox(),
      sendBounds = await send.boundingBox();
    assert(bounds.x + bounds.width <= sendBounds.x && sendBounds.width >= 44 && sendBounds.height >= 44);
    await editor.evaluate((element) => {
      for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
        element.dispatchEvent(
          new KeyboardEvent('keydown', { ...init, key: 'Enter', bubbles: true, cancelable: true }),
        );
      }
    });
    await expect(editor).toHaveText(draft, { useInnerText: true });
    assert.equal(posts.length, 0, 'IME Enter must not send');
    result.editor = { emptyHeight, ...draftGeometry };
    const draftParagraph = editor.locator('p').filter({ hasText: lines[0] });
    const paragraph = await draftParagraph.elementHandle();
    const focusOut = await editor.evaluateHandle((element) => {
      const events = [];
      element.addEventListener('focusout', (event) => {
        events.push({
          relatedTarget: event.relatedTarget?.nodeName ?? null,
          hasTiptapView: Boolean(element.editor),
        });
      });

      return events;
    });

    const pendingResponse = page.waitForResponse(
      (response) => response.url() === origin + chatPath && response.request().method() === 'POST',
    );
    let responseStatus;
    void pendingResponse.then(
      (response) => {
        responseStatus = response.status();
      },
      () => {},
    );
    await page.keyboard.press('Enter');
    await expect.poll(() => posts.length).toBe(1);
    await expect(editor).toHaveAttribute('contenteditable', 'false');
    await expect(editor).toHaveAttribute('aria-disabled', 'true');
    await expect(send).toBeDisabled();
    assert.equal(responseStatus, undefined, 'editor must lock before the mock response');
    result.errorsBeforeResponse = pageErrors.length;
    result.focusOutBeforeResponse = await focusOut.jsonValue();
    // BlockNote remounts its view onto the same textbox div, so check a node owned by the view.
    result.sameParagraphWhileLocked = await draftParagraph.evaluate(
      (current, original) => current === original,
      paragraph,
    );
    const question = posts[0].question;
    result.questionBytes = Buffer.byteLength(question);
    assert(result.questionBytes > 1719 && result.questionBytes <= 2048);
    assert.deepEqual(
      question
        .trimEnd()
        .split('\n')
        .map((line) => line.replace(/(?:\\| +)$/, '')),
      lines,
    );
    result.lines = lines.length;

    release();
    result.responseStatus = (await pendingResponse).status();
    assert.equal(result.responseStatus, 502);
    await expect(
      page.getByText('Сервис ответов недоступен. Обновите историю перед повтором.', { exact: true }),
    ).toBeVisible();
    await expect(editor).toHaveAttribute('contenteditable', 'true');
    await expect(editor).toHaveAttribute('aria-disabled', 'false');
    await expect(editor).toHaveText(draft, { useInnerText: true });
    await expect(send).toBeDisabled(); // The unconfirmed failure requires a history refresh before another send.
    assert.equal(posts.length, 1, 'no automatic retry');
    result.draftRetained = true;
    result.sameParagraphAfter502 = await draftParagraph.evaluate(
      (current, original) => current === original,
      paragraph,
    );
  } catch (error) {
    result.failure = error.stack ?? String(error);
  } finally {
    result.posts = posts.length;
    result.summaryReads = summaryReads;
    releaseSummary();
    release();
    await context.close();
  }

  return result;
}

let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-domain-reliability',
      '--no-proxy-server',
    ],
  });
  const cases = [];
  for (const width of [320, 360, 1280]) {
    cases.push(await verifySend(browser, width));
  }
  console.log(JSON.stringify({ browser: browser.version(), reportPath, escapedApi, cases }, null, 2));
  assert(
    !escapedApi.length &&
      cases.every(
        (result) =>
          !result.failure &&
          !result.denied.length &&
          !result.pageErrors.length &&
          result.sameParagraphWhileLocked &&
          result.sameParagraphAfter502,
      ),
    'Expected read-only send and 502 recovery without remounting, browser exceptions, or unmocked requests',
  );
} finally {
  await browser?.close();
  await server.close();
}
