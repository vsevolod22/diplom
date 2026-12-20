// Bounded, synthetic-only follow-up. No imports of executable live/full-suite runners.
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

const expect = baseExpect.configure({ timeout: 10000 });
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'test-results/release-20261114-final/browser-reopen');
const startedAt = new Date().toISOString();
const folder = join(output, `run-${startedAt.replace(/[:.]/g, '-')}`);
const hash = (data) => createHash('sha256').update(data).digest('hex');
const draft = 'Проверить сохранённый отчёт без отправки.';
const result = {
  startedAt,
  mode: 'Dedicated current-source mocked report/widget; no live/backend/provider',
  widths: [],
  apiRequests: [],
  denied: [],
  escapedApi: [],
  pageErrors: [],
  socketsBlocked: 0,
  screenshots: [],
  cleanup: {},
  requested: { widths: [320, 375, 1280], cyclesPerWidth: 15, separateSetupPhasesPerWidth: 3 },
  readiness:
    'Actual visible editable textbox, aria-disabled=false, editor skeleton absent, confirmed history ready; fonts + two rAF. Focus assertion bounded10s, no fixed sleeps or programmatic focus.',
  diagnostics:
    'Native HTMLElement.blur wrapper records editor-only call stack and delegates unchanged. Pointer minimize recovery after a preserved failure is separately recorded, never counted as a successful cycle.',
};
let server, browser, origin;
const contexts = new Set();
async function manifest() {
  const paths = ['index.html', 'package.json', 'pnpm-lock.yaml', 'vite.config.ts'];
  async function walk(directory) {
    for (const entry of (await readdir(join(root, directory), { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const path = `${directory}/${entry.name}`;

      if (entry.isDirectory()) {
        await walk(path);
      } else if (entry.isFile()) {
        paths.push(path);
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

async function port() {
  const probe = createTcpServer();
  try {
    await new Promise((done, fail) => {
      probe.once('error', fail);
      probe.listen(0, '127.0.0.1', done);
    });

    return probe.address().port;
  } finally {
    if (probe.listening) {
      await new Promise((done, fail) => probe.close((error) => (error ? fail(error) : done())));
    }
  }
}

function installTrace() {
  const events = [];
  let sequence = 0,
    dropped = 0,
    nextId = 0,
    lastState = '';
  const ids = new WeakMap();
  const metadata = (node) => {
    if (!(node instanceof Element)) {
      return null;
    }

    if (!ids.has(node)) {
      ids.set(node, ++nextId);
    }

    return {
      node: ids.get(node),
      tag: node.tagName,
      role: node.getAttribute('role'),
      name: node.getAttribute('aria-label'),
      connected: node.isConnected,
      disabled: node.matches(':disabled'),
      contenteditable: node.getAttribute('contenteditable'),
      ariaDisabled: node.getAttribute('aria-disabled'),
      hiddenAncestor: !!node.closest('[hidden], [aria-hidden="true"], [inert]'),
    };
  };
  const state = () => {
    const widget = document.querySelector('.scan-chat-widget');
    const editor = widget?.querySelector('[role="textbox"][aria-label="Вопрос чату"]');
    const modal = document.querySelector('.scan-info-dialog');

    return {
      active: metadata(document.activeElement),
      documentFocused: document.hasFocus(),
      visibility: document.visibilityState,
      widget: metadata(widget),
      widgetHidden: widget?.hidden ?? null,
      editor: metadata(editor),
      editorVisible: editor?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ?? false,
      editorSkeletons: document.querySelectorAll('.scan-chat-editor-skeleton').length,
      historyBusy: widget?.querySelector('#scan-report-chat')?.getAttribute('aria-busy') ?? null,
      modalPresent: !!modal,
    };
  };
  const record = (kind, detail = {}) => {
    sequence++;

    if (events.length >= 5000) {
      dropped++;

      return;
    }

    events.push({ sequence, ms: performance.now(), kind, ...detail, state: state() });
  };
  window.__releaseReopenTrace = {
    events,
    state,
    mark: (label) => record('marker', { label }),
    counters: () => ({ sequence, dropped }),
  };
  const nativeBlur = HTMLElement.prototype.blur;
  HTMLElement.prototype.blur = function (...args) {
    const editorCall = this.matches('[role="textbox"][aria-label="Вопрос чату"]');

    if (editorCall) {
      record('native-editor-blur-call', {
        target: metadata(this),
        stack: new Error('editor blur caller').stack?.slice(0, 2400),
      });
    }

    try {
      return Reflect.apply(nativeBlur, this, args);
    } finally {
      if (editorCall) {
        record('native-editor-blur-return', { target: metadata(this) });
      }
    }
  };
  for (const type of ['focusin', 'focusout']) {
    document.addEventListener(
      type,
      (event) => {
        record(type, {
          target: metadata(event.target),
          related: metadata(event.relatedTarget),
          trusted: event.isTrusted,
        });
      },
      true,
    );
  }
  for (const type of ['focus', 'blur']) {
    window.addEventListener(type, (event) => record(`window-${type}`, { trusted: event.isTrusted }));
  }
  document.addEventListener('visibilitychange', () => record('visibilitychange'));
  document.addEventListener(
    'pointerdown',
    (event) => record('pointerdown', { target: metadata(event.target), trusted: event.isTrusted }),
    true,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (!['Tab', 'Escape', 'Enter', 'F10'].includes(event.key)) {
        return;
      }

      const detail = {
        key: event.key,
        alt: event.altKey,
        shift: event.shiftKey,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        composing: event.isComposing,
        target: metadata(event.target),
        trusted: event.isTrusted,
      };
      record('keydown-capture', detail);
      queueMicrotask(() =>
        record('keydown-capture-microtask', { ...detail, prevented: event.defaultPrevented }),
      );
    },
    true,
  );
  new MutationObserver(() => {
    const signature = JSON.stringify(state());

    if (signature !== lastState) {
      lastState = signature;
      record('readiness-or-focus-mutation');
    }
  }).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      'hidden',
      'aria-hidden',
      'inert',
      'contenteditable',
      'aria-disabled',
      'aria-busy',
      'role',
      'aria-label',
    ],
  });
  record('trace-installed');
}

async function mark(page, label) {
  await page.evaluate((value) => window.__releaseReopenTrace.mark(value), label);
}

async function state(page) {
  return page.evaluate(() => window.__releaseReopenTrace.state());
}

async function tabTo(page, target, maximum = 180) {
  for (let count = 0; count <= maximum; count++) {
    if (await target.evaluate((element) => document.activeElement === element)) {
      return count;
    }

    await page.keyboard.press('Tab');
  }
  throw new Error(`KEYBOARD_TARGET_NOT_REACHED: ${target}`);
}

function controls(page) {
  return {
    widget: page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true }),
    editor: page.getByRole('textbox', { name: 'Вопрос чату', exact: true }),
    launcher: page.getByRole('button', { name: 'Открыть чат по отчёту', exact: true }),
  };
}

async function readyAndFocused(page, evidence, prefix) {
  const { widget, editor, launcher } = controls(page);
  evidence[`${prefix}AfterAction`] = await state(page);
  await expect(widget).toBeVisible();
  await expect(editor).toBeVisible();
  await expect(editor).toHaveAttribute('contenteditable', 'true');
  await expect(editor).toHaveAttribute('aria-disabled', 'false');
  await expect(page.locator('.scan-chat-editor-skeleton, .route-loading')).toHaveCount(0);
  await expect(page.locator('#scan-report-chat')).toHaveAttribute('aria-busy', 'false');
  evidence[`${prefix}EditorReady`] = await state(page);
  await mark(page, `${prefix}:editor-ready`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  // This waits on the actual ready editor, not a guessed module timeout or an early placeholder.
  await expect(editor).toBeFocused();
  await expect(launcher).toBeHidden();
  evidence[`${prefix}Focused`] = await state(page);
  await mark(page, `${prefix}:focus-confirmed`);
}

async function modalDraft(page, evidence) {
  const { widget, editor } = controls(page);
  const trigger = widget.getByRole('button', { name: 'Данные и использование', exact: true });
  evidence.tabsToModal = await tabTo(page, trigger);
  await page.keyboard.press('Enter');
  const modal = page.getByRole('dialog', { name: 'Данные и использование', exact: true });
  await expect(modal).toBeVisible();
  const close = modal.getByRole('button', { name: 'Закрыть', exact: true });
  await expect(close).toBeVisible();
  for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    assert(
      await modal.evaluate((element) => element.contains(document.activeElement)),
      'MODAL_FOCUS_ESCAPED',
    );
  }
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(widget).toBeVisible();
  await expect(editor).toHaveText(draft);
  await page.keyboard.press('Enter');
  await expect(modal).toBeVisible();
  await tabTo(page, close);
  await page.keyboard.press('Enter');
  await expect(modal).toBeHidden();
  await expect(trigger).toBeFocused();
  evidence.modalReturn = await state(page);
  evidence.tabsBackToEditor = await tabTo(page, editor);
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText(draft);
}

async function screenshot(page, width, name) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const path = join(folder, `${width}-${name}.png`);
  await page.screenshot({ path, animations: 'disabled' });
  const bytes = await readFile(path);
  result.screenshots.push({
    path: path.slice(root.length + 1),
    bytes: bytes.length,
    sha256: hash(bytes),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  });
}

async function runCase(page, row, kind, name, action) {
  const item = { kind, name, pass: false, evidence: {} };
  row.cases.push(item);
  const start = await page.evaluate((label) => {
    window.__releaseReopenTrace.mark(`${label}:begin`);

    return window.__releaseReopenTrace.counters().sequence;
  }, name);
  try {
    await action(item.evidence);
    item.pass = true;
  } catch (error) {
    item.error = String(error.stack ?? error).slice(0, 6000);
    item.failureState = await state(page);
    await screenshot(page, row.width, `failure-${name}`).catch((captureError) => {
      item.captureError = String(captureError);
    });
    console.error(`FAIL ${row.width}/${name}: ${item.error}`);
  } finally {
    await mark(page, `${name}:${item.pass ? 'pass' : 'fail'}`);
    item.events = await page.evaluate(
      (sequence) => window.__releaseReopenTrace.events.filter((event) => event.sequence >= sequence),
      start,
    );
  }

  return item.pass;
}

async function newContext(row) {
  const context = await browser.newContext({
    viewport: { width: row.width, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  contexts.add(context);
  await context.addInitScript(installTrace);
  await context.routeWebSocket('**/*', (socket) => {
    result.socketsBlocked++;
    socket.close();
  });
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

    if (request.method() !== 'GET') {
      return deny('nonGET');
    }

    if (!url.pathname.startsWith('/api/')) {
      return route.continue();
    }

    result.apiRequests.push({
      width: row.width,
      method: request.method(),
      path: url.pathname,
      search: url.search,
    });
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
      return json(contextFor(false));
    }

    if (url.pathname === `${rootPath}/llm/history`) {
      return json(historyFor(false));
    }

    if (url.pathname === `${rootPath}/llm/chat/usage`) {
      return json(usage);
    }

    if (url.pathname === `${rootPath}/llm/chat/readiness`) {
      return json({ errorCode: 'LLM_CONFIGURATION_UNAVAILABLE' }, 503);
    }

    const kind = ['results', 'sbom', 'vuln'].find((value) => url.pathname === `${rootPath}/${value}`);

    return kind ? json(dataset(kind, url)) : deny('unknown-API');
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(20000);
  page.on('pageerror', (error) => result.pageErrors.push({ width: row.width, message: error.message }));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

  return { context, page };
}

async function qualify() {
  result.sourceBefore = await manifest();
  result.runnerHashes = {};
  for (const name of ['release-chat-reopen.mjs', 'release-ux.fixtures.mjs']) {
    result.runnerHashes[`tests-e2e/${name}`] = hash(await readFile(join(root, 'tests-e2e', name)));
  }
  const selectedPort = await port();
  assert(![8080, 8081].includes(selectedPort));
  origin = `http://127.0.0.1:${selectedPort}`;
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
    server: { host: '127.0.0.1', port: selectedPort, strictPort: true, hmr: false, proxy: {}, open: false },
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
    const row = { width, url: `${origin}${reportPath}`, cases: [] };
    result.widths.push(row);
    const { context, page } = await newContext(row);
    try {
      await page.goto(row.url, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.scan-vuln-row').first()).toBeVisible();
      const { widget, editor, launcher } = controls(page);
      const cold = await runCase(page, row, 'setup', 'cold-first-open', async (evidence) => {
        evidence.beforeOpen = await state(page);
        evidence.coldDefinition =
          'Fresh document/context, HTTP cache disabled; actual hidden editor presence recorded, not assumed cold lazy chunk.';
        const link = page.getByRole('link', { name: 'Задать вопрос', exact: true });
        evidence.tabsToQuestion = await tabTo(page, link);
        await page.keyboard.press('Enter');
        await readyAndFocused(page, evidence, 'cold');
        await expect(page.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(5);
        await screenshot(page, width, 'cold-open-ready');
      });

      if (!cold) {
        continue;
      }

      const setup = await runCase(page, row, 'setup', 'draft-modal-return', async (evidence) => {
        await page.keyboard.type(draft);
        await expect(editor).toHaveText(draft);
        await modalDraft(page, evidence);
      });

      if (!setup) {
        continue;
      }

      const minimized = await runCase(page, row, 'setup', 'keyboard-minimize-reopen', async (evidence) => {
        const minimize = widget.getByRole('button', { name: 'Свернуть чат', exact: true });
        evidence.tabsToMinimize = await tabTo(page, minimize);
        await page.keyboard.press('Enter');
        await expect(widget).toBeHidden();
        await expect(launcher).toBeFocused();
        evidence.minimizeReturn = await state(page);
        await page.keyboard.press('Enter');
        await readyAndFocused(page, evidence, 'minimizeReopen');
        await expect(editor).toHaveText(draft);
      });

      if (!minimized) {
        continue;
      }

      for (let cycle = 1; cycle <= 15; cycle++) {
        const pass = await runCase(
          page,
          row,
          'cycle',
          `escape-reopen-${String(cycle).padStart(2, '0')}`,
          async (evidence) => {
            if ([1, 6, 11].includes(cycle)) {
              await modalDraft(page, evidence);
            }

            await expect(editor).toBeFocused();
            await expect(editor).toHaveText(draft);
            await page.keyboard.press('Escape');
            await expect(widget).toBeHidden();
            await expect(launcher).toBeFocused();
            evidence.escapeReturn = await state(page);
            // Immediate user Enter after confirmed launcher focus: no arbitrary sleep hides a race.
            await page.keyboard.press('Enter');
            await readyAndFocused(page, evidence, 'reopen');
            await expect(editor).toHaveText(draft);

            if ([1, 15].includes(cycle)) {
              await screenshot(page, width, `cycle-${cycle}-ready`);
            }
          },
        );

        if (!pass) {
          // Recovery is a real pointer action after the failed10s receipt, not focus injection or a retry renamed PASS.
          const recovery = { afterCycle: cycle, pass: false, evidence: {} };
          row.recoveries ??= [];
          row.recoveries.push(recovery);
          await mark(page, `recovery-after-${cycle}:begin`);
          try {
            recovery.before = await state(page);
            await widget.getByRole('button', { name: 'Свернуть чат', exact: true }).click();
            await expect(widget).toBeHidden();
            await expect(launcher).toBeFocused();
            await page.keyboard.press('Enter');
            await readyAndFocused(page, recovery.evidence, 'recovery');
            await expect(editor).toHaveText(draft);
            recovery.pass = true;
          } catch (error) {
            recovery.error = String(error.stack ?? error).slice(0, 4000);
          }
          await mark(page, `recovery-after-${cycle}:${recovery.pass ? 'pass' : 'fail'}`);

          if (!recovery.pass) {
            break;
          }
        }
      }
    } catch (error) {
      row.error = String(error.stack ?? error).slice(0, 6000);
    } finally {
      row.trace = await page
        .evaluate(() => ({
          events: window.__releaseReopenTrace.events,
          ...window.__releaseReopenTrace.counters(),
        }))
        .catch((error) => ({ error: String(error) }));
      await context.close();
      contexts.delete(context);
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

await mkdir(folder, { recursive: true });
let timer;
const deadline = new Promise((_, fail) => {
  timer = setTimeout(() => fail(new Error('BOUNDED_DEADLINE_180_SECONDS')), 180000);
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
  const cases = result.widths.flatMap((row) => row.cases);
  result.summary = {
    setupPassed: cases.filter((item) => item.kind === 'setup' && item.pass).length,
    setupAttempted: cases.filter((item) => item.kind === 'setup').length,
    cyclesPassed: cases.filter((item) => item.kind === 'cycle' && item.pass).length,
    cyclesAttempted: cases.filter((item) => item.kind === 'cycle').length,
    failed: cases.filter((item) => !item.pass).length,
    traceDropped: result.widths.reduce((sum, row) => sum + (row.trace?.dropped ?? 0), 0),
  };
  result.passed =
    !result.fatal &&
    result.summary.setupPassed === 9 &&
    result.summary.cyclesPassed === 45 &&
    !result.summary.failed &&
    !result.widths.some((row) => row.error) &&
    !result.sourceChanges.length &&
    !result.denied.length &&
    !result.escapedApi.length &&
    !result.pageErrors.length &&
    !result.summary.traceDropped;
  result.finishedAt = new Date().toISOString();
  await writeFile(join(folder, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify(
      {
        folder: folder.slice(root.length + 1),
        passed: result.passed,
        summary: result.summary,
        widths: result.widths.map((row) => ({
          width: row.width,
          cycles: row.cases.filter((item) => item.kind === 'cycle').length,
          failures: row.cases.filter((item) => !item.pass).map((item) => item.name),
          error: row.error,
        })),
        sourceChanges: result.sourceChanges,
        denied: result.denied.length,
        escapedApi: result.escapedApi.length,
        pageErrors: result.pageErrors.length,
        cleanup: result.cleanup,
      },
      null,
      2,
    ),
  );
  process.exitCode = result.passed ? 0 : 1;
}
