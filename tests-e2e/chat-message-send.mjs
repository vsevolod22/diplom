// Explicit current-source Chromium test with synthetic API only; never attaches to a live app.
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
  usage,
  disabledSummary,
  validateFixtures,
} from './release-ux.fixtures.mjs';

const expect = baseExpect.configure({ timeout: 6000 });
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const startedAt = new Date().toISOString();
const output = join(
  root,
  'test-results/chat-message-ui-20261114',
  'browser-' + startedAt.replace(/[:.]/g, '-'),
);
const result = {
  startedAt,
  cases: [],
  requests: [],
  denied: [],
  escapedApi: [],
  pageErrors: [],
  cleanup: {},
};
const hash = (data) => createHash('sha256').update(data).digest('hex');
let server, browser, origin;
const contexts = new Set(),
  releases = new Set();
async function manifest() {
  const files = {};
  async function walk(path) {
    for (const entry of (await readdir(join(root, path), { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const next = path + '/' + entry.name;

      if (entry.isDirectory()) {
        await walk(next);
      } else if (entry.isFile()) {
        files[next] = hash(await readFile(join(root, next)));
      }
    }
  }

  await walk('src');
  for (const path of ['tests-e2e/chat-message-send.mjs', 'tests-e2e/release-ux.fixtures.mjs']) {
    files[path] = hash(await readFile(join(root, path)));
  }

  return files;
}

async function port() {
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
      await new Promise((done) => probe.close(done));
    }
  }
}

async function tabTo(page, target, maximum = 150) {
  for (let count = 0; count <= maximum; count++) {
    if (await target.evaluate((node) => node === document.activeElement)) {
      return count;
    }

    await page.keyboard.press('Tab');
  }
  throw Error('KEYBOARD_TARGET_NOT_REACHED');
}

const financialCopy =
  /платн|платно|бесплатн|стоимост|бюджет|микро-USD|токен|Последний ответ|на аккаунт за всё время|Оценка — не счёт/i;
async function fixture(width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  contexts.add(context);
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.setDefaultNavigationTimeout(20000);
  page.on('pageerror', (error) => result.pageErrors.push(error.message));
  await context.routeWebSocket('**/*', (socket) => socket.close());
  let head = historyFor(false);
  head = {
    ...head,
    revision: head.revision + 1,
    decisions: [
      {
        id: randomUUID(),
        mutationId: randomUUID(),
        kind: 'user-decision',
        text: 'Previously persisted private note',
        report: binding,
        sources: [],
      },
    ],
  };
  const legacy = structuredClone(head.decisions),
    posts = [];
  let release;
  const gate = new Promise((done) => {
    release = done;
  });
  releases.add(release);
  await context.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const deny = (reason) => {
      result.denied.push({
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
      const body = request.postDataJSON();
      posts.push(body);
      assert.deepEqual(Object.keys(body).sort(), [
        'consent',
        'epoch',
        'mutationId',
        'question',
        'reportVersion',
        'revision',
      ]);
      assert.deepEqual(body.consent, { accepted: true, policyVersion: contextFor(false).policyVersion });
      assert.equal(body.epoch, head.epoch);
      assert.equal(body.revision, head.revision);
      assert.equal(body.reportVersion, binding.reportVersion);
      assert.equal(typeof body.question, 'string');
      assert(Buffer.byteLength(body.question) <= 2048);
      await gate;
      const turnId = randomUUID(),
        revision = head.revision + 2;
      const reply = {
        ...binding,
        kind: 'hypothesis',
        text: 'Синтетический ответ без обращения к провайдеру.',
        sources: [head.turns[0].reply.sources[0]],
      };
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

      return route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson; charset=utf-8',
        body: frames.map((frame) => JSON.stringify(frame) + '\n').join(''),
      });
    }

    if (request.method() !== 'GET') {
      return deny('non-GET-outside-synthetic-chat');
    }

    if (!url.pathname.startsWith('/api/')) {
      return route.continue();
    }

    result.requests.push(url.pathname + url.search);
    const json = (body, code = 200) =>
      route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(body) });

    if (url.pathname === '/api/v1/auth/me') {
      return json({ id: owner, email: 'fixture@example.invalid' });
    }

    if (url.pathname === '/api/v1/runtime') {
      return json({}, 404);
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
      return json(usage);
    }

    if (url.pathname === `${rootPath}/llm/chat/readiness`) {
      return json({}, 503);
    }

    const kind = ['results', 'vuln', 'sbom'].find((value) => url.pathname === `${rootPath}/${value}`);

    return kind ? json(dataset(kind, url)) : deny('unhandled-API');
  });
  await page.goto(origin + reportPath, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#scan-report-chat')).toHaveAttribute('aria-busy', 'false');
  await tabTo(page, page.getByRole('link', { name: 'Задать вопрос', exact: true }));
  await page.keyboard.press('Enter');
  const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
  const widget = page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true });
  await expect(editor).toBeFocused();
  await expect(widget.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(5);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  assert.equal(posts.length, 0, 'opening the question link must not send');

  return {
    page,
    editor,
    widget,
    posts,
    release,
    legacy,
    decisions: () => head.decisions,
    close: async () => {
      release();
      releases.delete(release);
      await context.close();
      contexts.delete(context);
    },
  };
}

async function verifySend(view) {
  const { page, editor, posts } = view;
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter'); // Genuine repeated keydown, not a second explicit question.
  await page.keyboard.up('Enter');
  await expect.poll(() => posts.length).toBe(1);
  await expect(page.getByRole('button', { name: 'Отправить вопрос', exact: true })).toBeDisabled();
  view.release();
  await expect(view.widget.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(6);
  await expect(editor).toHaveText('');
  assert.equal(posts.length, 1, 'held/repeated Enter must not duplicate POST');
  assert.deepEqual(view.decisions(), view.legacy, 'persisted decisions must not be erased or rewritten');
  assert(!financialCopy.test(await view.widget.innerText()));

  return posts[0];
}

async function runCase(width, name, action) {
  const row = { width, name, passed: false };
  result.cases.push(row);
  let view;
  try {
    view = await fixture(width);
    row.evidence = await action(view);
    row.passed = true;
  } catch (error) {
    row.error = String(error.stack ?? error).slice(0, 5000);

    if (view) {
      row.editorHtml = await view.editor.innerHTML().catch(() => null);
      row.posts = view.posts;
      await view.page.screenshot({ path: join(output, `${width}-${name}-failure.png`) });
    }

    console.error(`FAIL ${width}/${name}: ${row.error}`);
  } finally {
    await view?.close();
  }
}

async function qualify() {
  result.sourceBefore = await manifest();
  const localPort = await port();
  origin = `http://127.0.0.1:${localPort}`;
  result.origin = origin;
  server = await createServer({
    root,
    configFile: false,
    envDir: false,
    envPrefix: [],
    clearScreen: false,
    cacheDir: join(output, 'vite-cache'),
    plugins: [tailwindcss(), react(), svgr()],
    resolve: { alias: { '@': join(root, 'src') } },
    optimizeDeps: { entries: ['index.html'] },
    server: { host: '127.0.0.1', port: localPort, strictPort: true, hmr: false, proxy: {}, open: false },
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
  result.fixtures = await validateFixtures(server);
  browser = await chromium.launch({
    headless: true,
    timeout: 20000,
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-domain-reliability',
      '--no-proxy-server',
    ],
  });
  result.browser = browser.version();
  for (const width of [320, 375, 1280]) {
    await runCase(width, 'plain-enter-privacy-hover', async (view) => {
      const { page, widget, editor, posts } = view;
      assert.equal(await widget.locator('.scan-chat-decisions').count(), 0);
      assert(!financialCopy.test(await widget.innerText()));
      assert((await widget.innerText()).includes('стороннему провайдеру'));
      const trigger = page.getByRole('button', { name: 'Данные и использование', exact: true });
      await tabTo(page, trigger);
      await page.keyboard.press('Enter');
      const info = page.getByRole('dialog', { name: 'Данные и использование', exact: true });
      await expect(info).toBeVisible();
      assert(!financialCopy.test(await info.innerText()));
      await expect(info).toContainText(contextFor(false).policyVersion);
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await tabTo(page, editor);
      await page.keyboard.type('Как проверить образ?');
      const send = page.getByRole('button', { name: 'Отправить вопрос', exact: true });
      await expect(send).toBeEnabled();
      const before = await send.boundingBox();
      await send.hover();
      await expect(send).toHaveCSS('background-color', 'rgb(216, 255, 122)');
      await expect(send).toHaveCSS('transition-duration', '0s');
      const hover = await send.evaluate((button) => ({
        transform: getComputedStyle(button).transform,
        iconTransform: getComputedStyle(button.querySelector('svg')).transform,
        background: getComputedStyle(button).backgroundColor,
      }));
      assert.equal(hover.transform, 'none');
      assert.equal(hover.iconTransform, 'none');
      const after = await send.boundingBox();
      assert(before.width >= 44 && before.height >= 44);
      assert.deepEqual(after, before);
      await page.screenshot({ path: join(output, `${width}-privacy-hover.png`) });
      assert.equal(posts.length, 0);
      const body = await verifySend(view);
      assert.equal(body.question.trim(), 'Как проверить образ?');

      return { body, hover, target: after, sentOnce: true, decisionsRetained: true };
    });
    await runCase(width, 'shift-enter-list-then-send', async (view) => {
      const { page, editor, posts } = view;
      await page.keyboard.type('- Parent');
      await expect(editor.locator('[data-content-type="bulletListItem"]')).toHaveCount(1);
      await page.keyboard.press('Shift+Enter');
      await page.keyboard.type('Child');
      await expect(editor.locator('[data-content-type="bulletListItem"]')).toHaveCount(1);
      await expect(editor.locator('[data-content-type="bulletListItem"]')).toHaveText('Parent\nChild', {
        useInnerText: true,
      });
      assert.equal(posts.length, 0, 'Shift+Enter must not send');
      const body = await verifySend(view);
      assert(
        body.question.includes('Parent') && body.question.includes('Child') && body.question.includes('\n'),
      );

      return { body, listSoftBreak: true, sentOnce: true };
    });
    await runCase(width, 'code-format-shift-enter-then-send', async (view) => {
      const { page, editor, posts } = view;
      await page.keyboard.press('Alt+F10');
      await expect(page.getByRole('button', { name: 'Жирный текст', exact: true })).toBeFocused();
      for (let index = 0; index < 6; index++) {
        await page.keyboard.press('Tab');
      }
      await expect(page.getByRole('button', { name: 'Блок кода', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(editor).toBeFocused();
      assert.equal(posts.length, 0, 'toolbar Enter formats instead of sending');
      await page.keyboard.type('sample()');
      await page.keyboard.press('Shift+Enter');
      await page.keyboard.type('next()');
      await expect(editor.locator('[data-content-type="codeBlock"]')).toContainText('sample()\nnext()', {
        useInnerText: true,
      });
      assert.equal(posts.length, 0);
      const body = await verifySend(view);
      assert(body.question.startsWith('```') && body.question.includes('sample()\nnext()'));

      return { body, codeSoftBreak: true, formattingShortcutPreserved: true, sentOnce: true };
    });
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

await mkdir(output, { recursive: true });
let timer;
try {
  await Promise.race([
    qualify(),
    new Promise((_, fail) => {
      timer = setTimeout(() => fail(Error('DEADLINE_180_SECONDS')), 180000);
    }),
  ]);
} catch (error) {
  result.fatal = String(error.stack ?? error).slice(0, 5000);
} finally {
  clearTimeout(timer);
  await cleanup();
  result.sourceAfter = await manifest();
  result.sourceChanges = [
    ...new Set([...Object.keys(result.sourceBefore ?? {}), ...Object.keys(result.sourceAfter)]),
  ].filter((path) => result.sourceBefore?.[path] !== result.sourceAfter[path]);
  result.finishedAt = new Date().toISOString();
  result.summary = {
    total: result.cases.length,
    passed: result.cases.filter((row) => row.passed).length,
    failed: result.cases.filter((row) => !row.passed).map((row) => `${row.width}/${row.name}`),
  };
  result.passed =
    !result.fatal &&
    result.summary.total === 9 &&
    !result.summary.failed.length &&
    !result.denied.length &&
    !result.escapedApi.length &&
    !result.pageErrors.length &&
    !result.sourceChanges.length;
  await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify(
      {
        output,
        passed: result.passed,
        summary: result.summary,
        browser: result.browser,
        fatal: result.fatal,
        denied: result.denied.length,
        escapedApi: result.escapedApi.length,
        pageErrors: result.pageErrors.length,
        sourceChanges: result.sourceChanges,
        cleanup: result.cleanup,
      },
      null,
      2,
    ),
  );
  process.exitCode = result.passed ? 0 : 1;
}
