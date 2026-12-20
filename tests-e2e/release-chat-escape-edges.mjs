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
const output = join(root, 'test-results/release-20261114-final/browser');
const startedAt = new Date().toISOString();
const folder = join(output, `escape-edges-${startedAt.replace(/[:.]/g, '-')}`);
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
  requested: {
    widths: [320, 375, 1280],
    cases: ['controlled-menu-ownership', 'synthetic-composition-guard'],
  },
  readiness:
    'Actual visible editable textbox, aria-disabled=false, editor skeleton absent, confirmed history ready; fonts + two rAF. Focus assertion bounded10s; no fixed sleep or refocus inside readiness assertions. Controlled menu owner restores its own trigger as explicitly labelled.',
  diagnostics:
    'Controlled DOM menu-owner probe (not enabled product menu UI) and synthetic CompositionEvent/KeyboardEvent branch (not native IME). Menu fixture owner explicitly restores its trigger focus. No reopening recovery/reset.',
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
  const nativeRaf = window.requestAnimationFrame;
  window.requestAnimationFrame = function (callback) {
    const source = Function.prototype.toString.call(callback);

    if (/\.dom\.blur\s*\(/.test(source) && source.includes('removeAllRanges')) {
      record('editor-blur-raf-scheduled', {
        control: callback.__releaseRafControl === true,
        source: source.slice(0, 600),
        stack: new Error('blur rAF scheduling').stack?.slice(0, 1800),
      });
    }

    return Reflect.apply(nativeRaf, window, [callback]);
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
  for (const name of ['release-chat-escape-edges.mjs', 'release-ux.fixtures.mjs']) {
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
      const link = page.getByRole('link', { name: 'Задать вопрос', exact: true });
      await tabTo(page, link);
      await page.keyboard.press('Enter');
      row.initialOpen = {};
      await readyAndFocused(page, row.initialOpen, 'initial');
      row.rafProbeSchedules = await page.evaluate(async () => {
        const view = {
          dom: {
            blur() {
              throw Error('Unreachable diagnostic control');
            },
          },
        };
        const probe = () => {
          if (false) {
            view.dom.blur();
            window.getSelection()?.removeAllRanges();
          }
        };
        probe.__releaseRafControl = true;
        await new Promise((done) => {
          requestAnimationFrame(probe);
          requestAnimationFrame(done);
        });

        return window.__releaseReopenTrace.events.filter(
          (event) => event.kind === 'editor-blur-raf-scheduled' && event.control,
        ).length;
      });
      assert.equal(row.rafProbeSchedules, 1, 'RAF_SCHEDULING_INSTRUMENTATION_CONTROL_MUST_BE_SEEN');
      await page.keyboard.type(draft);
      await expect(editor).toHaveText(draft);
      await runCase(page, row, 'edge', 'controlled-menu-ownership', async (evidence) => {
        evidence.limit =
          'Synthetic visible menu node exercises menu ownership; not a real enabled BlockNote suggestion menu.';
        await page.evaluate(() => {
          const widget = document.querySelector('.scan-chat-widget');
          const editor = widget.querySelector('[role="textbox"][aria-label="Вопрос чату"]');
          const menu = document.createElement('div');
          menu.id = 'release-escape-menu-probe';
          menu.className = 'bn-suggestion-menu';
          menu.setAttribute('role', 'menu');
          Object.assign(menu.style, {
            position: 'absolute',
            top: '100px',
            left: '20px',
            zIndex: '100',
            background: '#201e30',
          });
          const item = document.createElement('button');
          item.type = 'button';
          item.setAttribute('role', 'menuitem');
          item.setAttribute('aria-label', 'Synthetic menu owner probe');
          item.textContent = 'Synthetic menu owner probe';
          item.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') {
              return;
            }

            // A controlled owner hides its menu and restores its own trigger without consuming bubbling/default.
            menu.style.display = 'none';
            editor.focus({ preventScroll: true });
            window.__releaseMenuOwner = {
              defaultPrevented: event.defaultPrevented,
              ownerRestoredFocus: document.activeElement === editor,
              trusted: event.isTrusted,
            };
          });
          menu.append(item);
          widget.append(menu);
        });
        const item = page.getByRole('menuitem', { name: 'Synthetic menu owner probe', exact: true });
        evidence.tabsToMenu = await tabTo(page, item);
        await expect(item).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(widget).toBeVisible();
        await expect(editor).toBeFocused();
        await expect(editor).toHaveText(draft);
        evidence.owner = await page.evaluate(() => window.__releaseMenuOwner);
        assert.equal(
          evidence.owner.defaultPrevented,
          false,
          'MENU_PROBE_MUST_EXERCISE_REMEMBERED_OWNERSHIP_NOT_DEFAULT_PREVENTION',
        );
        assert.equal(evidence.owner.ownerRestoredFocus, true);
        assert.equal(evidence.owner.trusted, true);
        await page.evaluate(() => document.getElementById('release-escape-menu-probe').remove());
        await screenshot(page, width, 'menu-owner-return');
        await page.keyboard.press('Escape');
        await expect(widget).toBeHidden();
        await expect(launcher).toBeFocused();
        await page.keyboard.press('Enter');
        await readyAndFocused(page, evidence, 'afterMenuBareReopen');
      });
      await runCase(page, row, 'edge', 'synthetic-composition-guard', async (evidence) => {
        evidence.limit =
          'Synthetic DOM composition lifecycle and isComposing Escape, not an OS-native IME session.';
        await expect(editor).toBeFocused();
        evidence.dispatch = await editor.evaluate((element) => {
          element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
          const event = new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            isComposing: true,
            bubbles: true,
            cancelable: true,
          });
          const returned = element.dispatchEvent(event);
          const value = {
            composing: event.isComposing,
            trusted: event.isTrusted,
            defaultPrevented: event.defaultPrevented,
            returned,
            widgetHiddenDuringEvent: element.closest('.scan-chat-widget').hidden,
          };
          element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' }));

          return value;
        });
        assert.equal(evidence.dispatch.composing, true);
        assert.equal(evidence.dispatch.trusted, false);
        assert.equal(evidence.dispatch.widgetHiddenDuringEvent, false, 'COMPOSING_ESCAPE_CLOSED_WIDGET');
        await readyAndFocused(page, evidence, 'afterComposition');
        await expect(editor).toHaveText(draft);
        await screenshot(page, width, 'composition-guard');
        await page.keyboard.press('Escape');
        await expect(widget).toBeHidden();
        await expect(launcher).toBeFocused();
        await page.keyboard.press('Enter');
        await readyAndFocused(page, evidence, 'afterCompositionBareReopen');
      });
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
    total: cases.length,
    passed: cases.filter((item) => item.pass).length,
    failed: cases.filter((item) => !item.pass).length,
    scheduledEditorBlurCallbacks: result.widths.reduce(
      (sum, row) =>
        sum +
        (row.trace?.events?.filter((event) => event.kind === 'editor-blur-raf-scheduled' && !event.control)
          .length ?? 0),
      0,
    ),
    schedulingProbeControls: result.widths.reduce((sum, row) => sum + (row.rafProbeSchedules ?? 0), 0),
    nativeEditorBlurCalls: result.widths.reduce(
      (sum, row) =>
        sum + (row.trace?.events?.filter((event) => event.kind === 'native-editor-blur-call').length ?? 0),
      0,
    ),
    traceDropped: result.widths.reduce((sum, row) => sum + (row.trace?.dropped ?? 0), 0),
  };
  result.passed =
    !result.fatal &&
    result.summary.passed === 6 &&
    !result.summary.failed &&
    !result.summary.nativeEditorBlurCalls &&
    !result.summary.scheduledEditorBlurCallbacks &&
    result.summary.schedulingProbeControls === 3 &&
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
          cases: row.cases.length,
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
