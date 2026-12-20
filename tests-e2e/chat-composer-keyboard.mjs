// Explicit isolated Chromium regression. Never attaches to a live application or sends a question.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

const expect = baseExpect.configure({ timeout: 4000 });
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const startedAt = new Date().toISOString();
const output = join(root, 'test-results/composer-keyboard-20261114', startedAt.replace(/[:.]/g, '-'));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const result = {
  startedAt,
  cases: [],
  requests: [],
  denied: [],
  escapedApi: [],
  pageErrors: [],
  cleanup: {},
};
let server, browser, origin;
const contexts = new Set();

async function manifest() {
  const files = {};
  async function walk(path) {
    for (const entry of (await readdir(join(root, path), { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const next = `${path}/${entry.name}`;

      if (entry.isDirectory()) {
        await walk(next);
      } else if (entry.isFile()) {
        files[next] = hash(await readFile(join(root, next)));
      }
    }
  }

  await walk('src');
  for (const name of ['chat-composer-keyboard.mjs', 'release-ux.fixtures.mjs']) {
    const path = `tests-e2e/${name}`;
    files[path] = hash(await readFile(join(root, path)));
  }

  return files;
}

async function ephemeralPort() {
  const probe = createTcpServer();
  try {
    await new Promise((done, fail) => {
      probe.once('error', fail);
      probe.listen(0, '127.0.0.1', done);
    });
    const port = probe.address().port;
    assert(![8080, 8081].includes(port));

    return port;
  } finally {
    if (probe.listening) {
      await new Promise((done) => probe.close(done));
    }
  }
}

async function tabTo(page, target, maximum = 150) {
  for (let count = 0; count <= maximum; count++) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      return count;
    }

    await page.keyboard.press('Tab');
  }
  throw Error('KEYBOARD_TARGET_NOT_REACHED');
}

async function fixture(width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  contexts.add(context);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(20000);
  page.on('pageerror', (error) => result.pageErrors.push(error.message));

  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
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

    if (url.origin !== origin || request.method() !== 'GET') {
      return deny('non-local-or-non-GET');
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
      return json(contextFor(false));
    }

    if (url.pathname === `${rootPath}/llm/history`) {
      return json(historyFor(false));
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
  const link = page.getByRole('link', { name: 'Задать вопрос', exact: true });
  await tabTo(page, link);
  await page.keyboard.press('Enter');
  const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
  const widget = page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true });
  await expect(editor).toBeFocused();
  await expect(widget.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(5);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const tools = page.locator('.scan-chat-editor__tools button');

  return {
    page,
    editor,
    widget,
    tools,
    close: async () => {
      await context.close();
      contexts.delete(context);
    },
  };
}

async function selectedWord(page) {
  await page.keyboard.type('Before selected after');
  for (let index = 0; index < 6; index++) {
    await page.keyboard.press('ArrowLeft');
  }
  for (let index = 0; index < 8; index++) {
    await page.keyboard.press('Shift+ArrowLeft');
  }
  assert.equal(await page.evaluate(() => getSelection()?.toString()), 'selected');
}

async function geometry(page) {
  return page.locator('.scan-chat-editor__toolbar').evaluate((toolbar) => {
    const box = toolbar.getBoundingClientRect();

    return {
      toolbar: box.toJSON(),
      overflow: document.documentElement.scrollWidth - innerWidth,
      tools: [...toolbar.querySelectorAll('button')].map((button) => {
        const rect = button.getBoundingClientRect();

        return {
          label: button.getAttribute('aria-label'),
          focused: button === document.activeElement,
          ...rect.toJSON(),
        };
      }),
    };
  });
}

async function runCase(width, name, action) {
  const row = { width, name, passed: false };
  result.cases.push(row);
  let view;
  try {
    view = await fixture(width);
    const reads = result.requests.length;
    row.evidence = await action(view);
    assert.equal(result.requests.length, reads, 'keyboard editing/navigation must not issue API requests');
    row.passed = true;
  } catch (error) {
    row.error = String(error.stack ?? error).slice(0, 5000);

    if (view) {
      row.geometry = await geometry(view.page).catch(() => null);
      row.active = await view.page.evaluate(() => document.activeElement?.outerHTML.slice(0, 500));
      await view.page.screenshot({ path: join(output, `${width}-${name}-failure.png`) });
    }

    console.error(`FAIL ${width}/${name}: ${row.error}`);
  } finally {
    await view?.close();
  }
}

async function qualify() {
  result.sourceBefore = await manifest();
  const port = await ephemeralPort();
  origin = `http://127.0.0.1:${port}`;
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
    await runCase(width, 'focused-last-tool', async ({ page, tools }) => {
      const last = page.getByRole('button', { name: 'Блок кода', exact: true });
      const tabs = await tabTo(page, last);
      await expect(last).toBeFocused();
      await expect(tools).toHaveCount(7);
      const bounds = await geometry(page);
      assert(bounds.overflow <= 1, 'PAGE_OVERFLOW');
      for (const tool of bounds.tools) {
        assert(tool.width >= 44 && tool.height >= 44, '44PX_TARGET');
        assert(
          tool.left - 3 >= bounds.toolbar.left &&
            tool.right + 3 <= bounds.toolbar.right &&
            tool.left >= 0 &&
            tool.right <= width,
          `FOCUSED_TOOL_CLIPPED: ${JSON.stringify(tool)}`,
        );
        assert(
          tool.top >= bounds.toolbar.top && tool.bottom <= bounds.toolbar.bottom,
          'TOOL_VERTICAL_CLIPPING',
        );
      }
      await page.screenshot({ path: join(output, `${width}-focused-last-tool.png`) });

      return { tabs, bounds };
    });
    await runCase(width, 'alt-f10-escape-draft', async ({ page, editor, widget, tools }) => {
      await selectedWord(page);
      const text = await editor.innerText();
      const scroll = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
      await page.keyboard.press('Alt+F10');
      await expect(tools.first()).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(tools.nth(1)).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(tools.first()).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(editor).toBeFocused();
      await expect(widget).toBeVisible();
      assert.equal(await editor.innerText(), text);
      assert.equal(await page.evaluate(() => getSelection()?.toString()), 'selected');
      assert(
        await page.evaluate(() => getSelection().anchorOffset > getSelection().focusOffset),
        'BACKWARD_SELECTION_RESTORED',
      );
      assert.deepEqual(await page.evaluate(() => ({ x: scrollX, y: scrollY })), scroll, 'NO_PAGE_FOCUS_JUMP');
      await page.keyboard.type('REPLACED');
      await expect(editor).toHaveText('Before REPLACED after');
      await page.keyboard.press('Escape');
      await expect(widget).toBeHidden();
      await expect(page.getByRole('button', { name: 'Открыть чат по отчёту', exact: true })).toBeFocused();
      // BlockNote's existing blur command completes on the next animation frame.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      await page.keyboard.press('Enter');
      await expect(editor).toBeFocused();
      await expect(editor).toHaveText('Before REPLACED after');

      return {
        shortcut: 'Alt+F10',
        escapeRestoresSelection: true,
        widgetEscapeUnchanged: true,
        draft: await editor.innerText(),
        scroll,
      };
    });
    await runCase(width, 'keyboard-format-selection', async ({ page, editor, tools }) => {
      await selectedWord(page);
      await page.keyboard.press('Alt+F10');
      await expect(tools.first()).toBeFocused();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Заголовок', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(editor).toBeFocused();
      await expect(editor.locator('h2')).toHaveText('Before selected after');
      await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe('selected');
      assert(
        await page.evaluate(() => getSelection().anchorOffset > getSelection().focusOffset),
        'BACKWARD_SELECTION_FORMATTED',
      );
      await page.keyboard.type('REPLACED');
      await expect(editor.locator('h2')).toHaveText('Before REPLACED after');

      return { selectedRangeFormatted: true, replacementAtOriginalRange: true };
    });
    await runCase(width, 'enter-shift-enter', async ({ page, editor }) => {
      await page.keyboard.type('Alpha');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Beta');
      const paragraphs = editor.locator('[data-content-type="paragraph"]');
      // BlockNote also retains a trailing empty paragraph; it is not a typed line.
      await expect(paragraphs.filter({ hasText: /\S/ })).toHaveText(['Alpha', 'Beta']);
      const blockCount = await paragraphs.count();
      await page.keyboard.press('Shift+Enter');
      await page.keyboard.type('soft');
      await expect(paragraphs).toHaveCount(blockCount);
      await expect(paragraphs.nth(1).locator('br')).toHaveCount(1);
      await expect(paragraphs.nth(1)).toHaveText('Beta\nsoft', { useInnerText: true });

      return { blockCount, typedParagraphs: 2, softBreakPreserved: true, noSubmit: true };
    });
    for (const [prefix, kind] of [
      ['- ', 'bulletListItem'],
      ['1. ', 'numberedListItem'],
    ]) {
      await runCase(width, kind + '-indent-unindent', async ({ page, editor, tools }) => {
        await page.keyboard.type(prefix + 'Parent');
        await page.keyboard.press('Enter');
        await page.keyboard.type('Child');
        const items = editor.locator(`[data-content-type="${kind}"]`);
        await expect(items).toHaveCount(2);
        const nested = () =>
          items
            .nth(1)
            .evaluate((item) =>
              Boolean(
                item
                  .closest('[data-node-type="blockContainer"]')
                  ?.parentElement?.closest('[data-node-type="blockContainer"]'),
              ),
            );
        await page.keyboard.press('Tab');
        await expect.poll(nested).toBe(true);
        await page.keyboard.press('Alt+F10');
        await expect(tools.first()).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(editor).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect.poll(nested).toBe(false);
        await expect(editor).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(editor).toBeFocused();
        await expect(items).toHaveCount(2);
        await expect(items.nth(1)).toHaveText('Child');
        await page.keyboard.type('!');
        await expect(items.nth(1)).toHaveText('Child!');

        return {
          nativeTabIndent: true,
          nativeShiftTabUnindent: true,
          rootShiftTabStillEditing: true,
          caretPreserved: true,
        };
      });
    }
  }
}

async function cleanup() {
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
    passedCases: result.cases.filter((row) => row.passed).length,
    failed: result.cases.filter((row) => !row.passed).map((row) => `${row.width}/${row.name}`),
  };
  result.passed =
    !result.fatal &&
    result.summary.total === 18 &&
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
        browser: result.browser,
        passed: result.passed,
        ...result.summary,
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
