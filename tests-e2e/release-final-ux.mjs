// Explicit standalone invocation only. Current-source mocked browser UX, not a live/production audit.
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
} from './release-final-ux.fixtures.mjs';

const expect = baseExpect.configure({ timeout: 6000 });
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'test-results/release-final-20261114');
const diagnostic320 = process.argv.includes('--320-chat-diagnostic');
assert(
  process.argv.slice(2).every((value) => value === '--320-chat-diagnostic'),
  'UNSUPPORTED_ARGUMENT',
);
const startedAt = new Date().toISOString();
const folder = join(output, `browser-ux-${startedAt.replace(/[:.]/g, '-')}`);
const result = {
  startedAt,
  mode: 'Current-source isolated Vite, synthetic API, fresh Chromium contexts; no backend/provider/live runtime',
  scenarios: [],
  apiRequests: [],
  denied: [],
  escapedApi: [],
  pageErrors: [],
  viteSocketsBlocked: 0,
  screenshots: [],
  cleanup: {},
  limits: [
    'Not a production build, deployment or public endpoint check.',
    'No VoiceOver/NVDA, native phone/keyboard popup, real browser zoom or pixel-baseline parity claim.',
    'No generation/send/scan/session mutation; no SSE/two tabs or SBOM pending-focus cases.',
  ],
};
const hash = (data) => createHash('sha256').update(data).digest('hex');
let server, browser, origin;
const contexts = new Set();
const releases = new Set();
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

async function ephemeralPort() {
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

async function ready(page, selector) {
  await expect(page.locator(selector).first()).toBeVisible();
  await expect(page.locator('.route-loading, .demo-auth__pending')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

async function tabTo(page, locator, maximum = 140, key = 'Tab') {
  const trace = [];
  for (let count = 0; count <= maximum; count++) {
    if (await locator.evaluate((element) => element === document.activeElement)) {
      return count;
    }

    trace.push(
      await page.evaluate(() => {
        const active = document.activeElement;

        return {
          tag: active?.tagName,
          role: active?.getAttribute('role'),
          name: active?.getAttribute('aria-label'),
          class: typeof active?.className === 'string' ? active.className.slice(0, 180) : null,
        };
      }),
    );
    await page.keyboard.press(key);
  }
  const error = new Error(
    `KEYBOARD_TARGET_NOT_REACHED: ${locator}; key=${key}; last=${JSON.stringify(trace.slice(-12))}`,
  );
  error.focusTrace = trace;
  throw error;
}

async function focusMeta(page, target) {
  return {
    ...(await page.evaluate(() => ({
      tag: document.activeElement?.tagName,
      disabled: document.activeElement?.matches(':disabled') ?? false,
      visible:
        document.activeElement?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ?? false,
    }))),
    matchesTarget: await target.evaluate((element) => element === document.activeElement),
  };
}

async function reflow(page, selector) {
  const value = await page.locator(selector).evaluate((element) => {
    const box = element.getBoundingClientRect();
    const clipped = [],
      scrollable = [],
      offScrollContent = [];
    for (const child of element.querySelectorAll(
      'button, input, select, [role="textbox"], h1, h2, h3, p, summary',
    )) {
      if (
        child.closest('[hidden], [aria-hidden="true"], .sr-only, .scan-chat-sr-only') ||
        !child.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      ) {
        continue;
      }

      const rect = child.getBoundingClientRect();

      // Closed disclosures and intentionally sr-only descriptions have no rendered box.
      if (!rect.width || !rect.height || rect.width <= 2 || rect.height <= 2) {
        continue;
      }

      const css = getComputedStyle(child);

      if (rect.left < -2 || rect.right > innerWidth + 2) {
        const ancestors = [];
        for (
          let parent = child.parentElement;
          parent && ancestors.length < 5;
          parent = parent.parentElement
        ) {
          const style = getComputedStyle(parent),
            bounds = parent.getBoundingClientRect();
          ancestors.push({
            tag: parent.tagName,
            class: parent.className,
            role: parent.getAttribute('role'),
            scrollWidth: parent.scrollWidth,
            clientWidth: parent.clientWidth,
            overflowX: style.overflowX,
            visibility: style.visibility,
            opacity: style.opacity,
            left: bounds.left,
            right: bounds.right,
            top: bounds.top,
            bottom: bounds.bottom,
          });
        }
        const detail = {
          selector: child.id
            ? `#${child.id}`
            : child.getAttribute('aria-label')
              ? `${child.tagName.toLowerCase()}[aria-label="${child.getAttribute('aria-label')}"]`
              : `${child.tagName.toLowerCase()}.${[...child.classList].join('.')}`,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          name: child.getAttribute('aria-label'),
          title: child.getAttribute('title'),
          tabIndex: child.tabIndex,
          ancestors,
        };
        // Scrollable toolbar content is not page overflow. Keep it in evidence;
        // the actual keyboard reveal is asserted separately, not silently waived.
        const scroller = ancestors.find(
          (parent) =>
            /auto|scroll/.test(parent.overflowX) &&
            parent.scrollWidth > parent.clientWidth + 2 &&
            parent.left >= 0 &&
            parent.right <= innerWidth,
        );

        if (scroller) {
          offScrollContent.push(detail);
        } else {
          clipped.push(detail);
        }
      }

      if (child.scrollWidth > child.clientWidth + 2 && /auto|scroll/.test(css.overflowX)) {
        scrollable.push(child.className);
      }

      if (
        child.scrollWidth > child.clientWidth + 2 &&
        /hidden|clip/.test(css.overflowX) &&
        css.textOverflow !== 'ellipsis'
      ) {
        clipped.push({
          selector: child.id ? `#${child.id}` : child.className,
          reason: 'horizontal content clipped',
          extra: child.scrollWidth - child.clientWidth,
        });
      }
    }

    return {
      width: innerWidth,
      height: innerHeight,
      cssZoom: getComputedStyle(document.documentElement).zoom,
      visualScale: visualViewport?.scale,
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      clipped,
      scrollable,
      offScrollContent,
    };
  });
  assert(value.overflow <= 1, `PAGE_OVERFLOW ${JSON.stringify(value)}`);
  assert.deepEqual(value.clipped, [], `VISIBLE_HORIZONTAL_CLIPPING ${selector}`);

  if (selector === '.scan-chat-widget' || selector === '.scan-info-dialog') {
    assert(value.box.x >= -1 && value.box.x + value.box.width <= value.width + 1, 'DIALOG_HORIZONTAL_BOUNDS');
    assert(value.box.y >= -1 && value.box.y + value.box.height <= value.height + 1, 'DIALOG_VERTICAL_BOUNDS');
  }

  return value;
}

async function capture(page, row, name, locator) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const path = join(folder, `${row.name}-${row.width}-${name}.png`);

  if (locator) {
    await locator.screenshot({ path, animations: 'disabled', timeout: 8000 });
  } else {
    await page.screenshot({ path, fullPage: false, animations: 'disabled', timeout: 8000 });
  }

  const bytes = await readFile(path);
  const image = {
    path: path.slice(root.length + 1),
    bytes: bytes.length,
    sha256: hash(bytes),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
  assert(image.width > 100 && image.height > 50 && image.bytes > 2000, 'CAPTURE_EMPTY_OR_TOO_SMALL');
  result.screenshots.push(image);
  row.screenshots.push(image.path);
}

async function observe(row, code, action) {
  const check = { code, pass: false };
  row.checks.push(check);
  try {
    check.evidence = await action();
    check.pass = true;
  } catch (error) {
    check.error = String(error.message).slice(0, 6000);

    if (error.focusTrace) {
      check.focusTrace = error.focusTrace;
    }

    if (row.onFailure) {
      await row.onFailure(code).catch((captureError) => {
        check.captureError = String(captureError);
      });
    }

    console.error(`FAIL ${row.name}/${row.width}/${code}: ${check.error}`);
  }
}

async function newPage(row, { empty = false, held = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: row.width, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  contexts.add(context);
  let release;
  const gate = new Promise((done) => {
    release = done;
  });
  releases.add(release);
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.setDefaultNavigationTimeout(20000);
  page.on('pageerror', (error) =>
    result.pageErrors.push({ scenario: row.name, width: row.width, message: error.message }),
  );
  await context.routeWebSocket('**/*', (socket) => {
    result.viteSocketsBlocked++;
    socket.close();
  });
  await context.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const deny = (reason) => {
      result.denied.push({
        reason,
        method: request.method(),
        path: url.origin === origin ? url.pathname : 'external-blocked',
      });

      return route.abort();
    };

    if (url.origin !== origin) {
      return deny('external');
    }

    if (request.method() !== 'GET') {
      return deny('non-GET');
    }

    if (!url.pathname.startsWith('/api/')) {
      return route.continue();
    }

    result.apiRequests.push({
      scenario: row.name,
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
      return json(contextFor(empty));
    }

    if (url.pathname === `${rootPath}/llm/history`) {
      if (held) {
        await gate;
      }

      return json(historyFor(empty));
    }

    if (url.pathname === `${rootPath}/llm/chat/usage`) {
      return json(usage);
    }

    if (url.pathname === `${rootPath}/llm/chat/readiness`) {
      return json({ errorCode: 'LLM_CONFIGURATION_UNAVAILABLE' }, 503);
    }

    const kind = ['results', 'vuln', 'sbom'].find((value) => url.pathname === `${rootPath}/${value}`);

    if (kind) {
      return json(dataset(kind, url));
    }

    return deny('unhandled-mock-API');
  });

  return {
    page,
    release,
    close: async () => {
      release();
      releases.delete(release);
      await context.close();
      contexts.delete(context);
    },
  };
}

async function journey(name, width, options, action) {
  const row = { name, width, url: null, checks: [], screenshots: [] };
  result.scenarios.push(row);
  const fixture = await newPage(row, options);
  row.onFailure = (code) => capture(fixture.page, row, `failure-${code}`);
  try {
    await action(fixture.page, row, fixture.release);
  } catch (error) {
    row.error = String(error.message).slice(0, 4000);
    console.error(`JOURNEY_FAIL ${name}/${width}: ${row.error}`);
  } finally {
    await fixture.close();
  }
}

async function navigate(page, row, path, selector) {
  row.url = `${origin}${path}`;
  await page.goto(row.url, { waitUntil: 'domcontentloaded' });
  await ready(page, selector);
}

async function skip(page) {
  await page.keyboard.press('Tab');
  await expect(page.locator('.site-skip-link')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main h1:not(.sr-only)')).toBeFocused();

  return focusMeta(page, page.locator('main h1:not(.sr-only)'));
}

async function modal(page, row, title) {
  const trigger = page.getByRole('button', { name: title, exact: true });
  const tabs = await tabTo(page, trigger);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: title, exact: true });
  await expect(dialog).toBeVisible();
  await ready(page, '.scan-info-dialog');
  const geometry = await reflow(page, '.scan-info-dialog');
  const trap = [];
  for (let index = 0; index < 12; index++) {
    await page.keyboard.press(index < 8 ? 'Tab' : 'Shift+Tab');
    const contained = await dialog.evaluate((element) => element.contains(document.activeElement));
    trap.push(contained);
    assert(contained, 'MODAL_TAB_ESCAPED');
  }
  await capture(page, row, 'info-modal', dialog);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole('button', { name: 'Закрыть', exact: true });
  await tabTo(page, close, 30);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  return { tabs, geometry, trap, escapeAndCloseRestored: true, restored: await focusMeta(page, trigger) };
}

async function chatOpen(page, row) {
  const link = page.getByRole('link', { name: 'Задать вопрос', exact: true });
  await expect(link).toHaveAttribute('href', '#scan-report-chat');
  const tabs = await tabTo(page, link);
  await page.keyboard.press('Enter');
  const widget = page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true });
  await expect(widget).toBeVisible();
  const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
  await expect(editor).toBeFocused();
  await expect(page.getByRole('button', { name: 'Открыть чат по отчёту', exact: true })).toBeHidden();
  row.open = { tabs, focus: await focusMeta(page, editor) };

  return { widget, editor };
}

async function qualify() {
  result.sourceBefore = await manifest();
  result.runnerHashes = {};
  for (const name of ['release-final-ux.mjs', 'release-final-ux.fixtures.mjs']) {
    result.runnerHashes[`tests-e2e/${name}`] = hash(await readFile(join(root, 'tests-e2e', name)));
  }
  const port = await ephemeralPort();
  assert(![8080, 8081].includes(port));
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
    env: { ...process.env },
  });
  result.browser = browser.version();
  result.diagnostic320 = diagnostic320;
  for (const width of diagnostic320 ? [320] : [320, 375, 1280]) {
    if (!diagnostic320) {
      await journey('landing', width, {}, async (page, row) => {
        await navigate(page, row, '/', '#home-title');
        for (const selector of ['#home-title', '.home__visual', '.home__hero-bottom']) {
          await expect(page.locator(selector)).toHaveCSS('opacity', '1');
        }
        await observe(row, 'skip-visible-heading', () => skip(page));
        await observe(row, 'accepted-landing-tabs-and-reduced-motion', async () => {
          await expect(page.locator('.home__hero .home__button--primary')).toHaveAttribute(
            'href',
            '/scans/new',
          );
          await expect(page.locator('.home__hero .home__button--outline')).toHaveAttribute(
            'href',
            '/demo/scans/partial-demo',
          );
          const tabs = page.getByRole('tablist', { name: 'Ракурсы исследования образа' });
          const steps = await tabTo(page, tabs.getByRole('tab', { name: /Образ/ }));
          for (const [name, text] of [
            ['Секреты', 'Секретам не место в образе'],
            ['Покрытие', 'Отсутствие находок не гарантирует безопасность'],
          ]) {
            await page.keyboard.press('ArrowRight');
            await expect(tabs.getByRole('tab', { name: new RegExp(name) })).toBeFocused();
            await expect(tabs.getByRole('tab', { name: new RegExp(name) })).toHaveAttribute(
              'aria-selected',
              'true',
            );
            await expect(page.getByRole('tabpanel')).toContainText(text);
          }
          for (const selector of ['.home__preview', '.home__ticker-track', '.home__outro-sun']) {
            await expect(page.locator(selector)).toHaveCSS('animation-name', 'none');
          }

          return {
            tabsToFirst: steps,
            reducedMotion: await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
          };
        });
        await observe(row, 'landing-reflow-raster', async () => {
          const geometry = await reflow(page, '#site-content');
          await page.evaluate(() => scrollTo(0, 0));
          await capture(page, row, 'ready');

          return geometry;
        });
      });
    }

    if (!diagnostic320) {
      await journey('create', width, {}, async (page, row) => {
        await navigate(page, row, '/demo/scans/new', '#scan-launch-help');
        await observe(row, 'skip-visible-heading', () => skip(page));
        await observe(row, 'create-info-keyboard-modal', () => modal(page, row, 'Ограничения проверки'));
        await observe(row, 'create-reflow-raster', async () => {
          const geometry = await reflow(page, '#site-content');
          await capture(page, row, 'ready');

          return geometry;
        });
      });
    }

    await journey('report-history', width, {}, async (page, row) => {
      await navigate(page, row, reportPath, '.scan-vuln-row');
      await observe(row, 'skip-visible-heading', () => skip(page));
      await observe(row, 'five-history-preloaded-before-open', async () => {
        await expect(page.locator('#scan-report-chat')).toHaveAttribute('aria-busy', 'false');
        await expect(page.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(5);
        await expect(page.locator('.scan-chat-widget')).toBeHidden();

        return {
          incoming: 5,
          historyReads: result.apiRequests.filter(
            (request) =>
              request.scenario === row.name &&
              request.width === width &&
              request.path.endsWith('/llm/history'),
          ).length,
        };
      });
      await observe(row, 'cve-seven-numbered-page-one-two-keyboard-focus', async () => {
        const cve = page.locator('#scan-report-vulnerabilities');
        const nav = cve.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху', exact: true });
        await expect(cve.locator('.scan-vuln-row')).toHaveCount(7);
        await expect(cve.getByText('CVE-2026-1000', { exact: true })).toBeVisible();
        await expect(nav.getByRole('button', { name: 'Страница 1', exact: true })).toHaveAttribute(
          'aria-current',
          'page',
        );
        await capture(page, row, 'cve-page-one', cve);
        const pageTwo = nav.getByRole('button', { name: 'Страница 2', exact: true });
        const tabs = await tabTo(page, pageTwo);
        await page.keyboard.press('Enter');
        await expect(cve.getByText('CVE-2026-1007', { exact: true })).toBeVisible();
        await expect(cve.locator('.scan-vuln-row')).toHaveCount(7);
        await expect(cve.getByText('CVE-2026-1000', { exact: true })).toHaveCount(0);
        await expect(pageTwo).toHaveAttribute('aria-current', 'page');
        await expect(pageTwo).toBeFocused();
        for (const position of ['сверху', 'снизу']) {
          await expect(
            cve
              .getByRole('navigation', { name: `Пагинация Уязвимости · ${position}`, exact: true })
              .getByRole('button', { name: 'Страница 2', exact: true }),
          ).toHaveAttribute('aria-current', 'page');
        }
        const focus = await focusMeta(page, pageTwo);
        await capture(page, row, 'cve-page-two', cve);

        return { rowsPerPage: 7, tabsToPageTwo: tabs, focus, geometry: await reflow(page, '#site-content') };
      });
      await observe(row, 'actual-question-link-editor-draft-send-icon', async () => {
        const { widget, editor } = await chatOpen(page, row);
        await expect(
          widget.getByRole('button', {
            name: /Обновить историю|Остановить|Отменить ожидание|Повторить загрузку/,
          }),
        ).toHaveCount(0);
        const send = widget.getByRole('button', { name: 'Отправить вопрос', exact: true });
        await expect(send).toBeDisabled();
        await expect(send.locator('svg')).toHaveCount(1);
        const box = await send.boundingBox();
        assert(box.width >= 44 && box.height >= 44, 'SEND_TARGET_44PX');
        assert(
          await send.evaluate((element) => !!element.closest('.scan-chat-compose-field')),
          'SEND_INSIDE_COMPOSER',
        );
        await page.keyboard.type('Проверить сохранённый отчёт без отправки.');
        await expect(editor).toContainText('Проверить сохранённый отчёт без отправки.');
        await expect(send).toBeEnabled();
        await tabTo(page, send, 30);
        await expect(send).toBeFocused();
        const codeTool = widget.getByRole('button', { name: 'Блок кода', exact: true });
        const toolbarBefore = await codeTool.evaluate((element) => {
          const scroller = element.closest('.scan-chat-editor__tools');

          return {
            scrollLeft: scroller.scrollLeft,
            scrollWidth: scroller.scrollWidth,
            clientWidth: scroller.clientWidth,
          };
        });
        const reverseTabs = await tabTo(page, codeTool, 30, 'Shift+Tab');
        await expect(codeTool).toBeFocused();
        const toolbarAfter = await codeTool.evaluate((element) => {
          const scroller = element.closest('.scan-chat-editor__tools'),
            parent = scroller.getBoundingClientRect(),
            rect = element.getBoundingClientRect();

          return {
            scrollLeft: scroller.scrollLeft,
            left: rect.left,
            right: rect.right,
            parentLeft: parent.left,
            parentRight: parent.right,
            fullyRevealed:
              rect.left >= parent.left - 1 &&
              rect.right <= parent.right + 1 &&
              rect.left >= 0 &&
              rect.right <= innerWidth,
          };
        });
        assert(toolbarAfter.fullyRevealed, 'TOOLBAR_CODE_BUTTON_NOT_KEYBOARD_REVEALED');

        return {
          ...row.open,
          sendBox: box,
          toolbar: { reverseTabs, before: toolbarBefore, after: toolbarAfter },
          geometry: await reflow(page, '.scan-chat-widget'),
          noSend: true,
        };
      });
      await observe(row, 'chat-info-modal-trap-return-draft', async () => {
        const evidence = await modal(page, row, 'Данные и использование');
        await expect(page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true })).toBeVisible();
        await expect(page.getByRole('textbox', { name: 'Вопрос чату', exact: true })).toContainText(
          'Проверить сохранённый отчёт без отправки.',
        );

        return evidence;
      });
      await observe(row, 'widget-escape-launcher-return-draft-reopen', async () => {
        const widget = page.getByRole('dialog', { name: 'Ассистент отчёта', exact: true });
        const editor = page.getByRole('textbox', { name: 'Вопрос чату', exact: true });
        await tabTo(page, editor);
        await page.keyboard.press('Escape');
        await expect(widget).toBeHidden();
        const launcher = page.getByRole('button', { name: 'Открыть чат по отчёту', exact: true });
        await expect(launcher).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(editor).toBeFocused();
        await expect(editor).toContainText('Проверить сохранённый отчёт без отправки.');
        await expect(widget).toHaveCSS('animation-name', 'none');
        const geometry = await reflow(page, '.scan-chat-widget');
        await capture(page, row, 'chat-history-draft');

        return { editorEscapeAndLauncherEnter: true, geometry };
      });
    });

    if (!diagnostic320) {
      await journey('report-empty', width, { empty: true }, async (page, row) => {
        await navigate(page, row, reportPath, '.scan-vuln-row');
        await expect(page.locator('#scan-report-chat')).toHaveAttribute('aria-busy', 'false');
        await observe(row, 'empty-history-honest-state-icon-no-send', async () => {
          await chatOpen(page, row);
          await expect(
            page.getByRole('heading', { name: 'Напишите первое сообщение', exact: true }),
          ).toBeVisible();
          await expect(page.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(0);
          await expect(page.locator('.scan-chat-skeleton')).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Отправить вопрос', exact: true })).toBeDisabled();
          const geometry = await reflow(page, '.scan-chat-widget');
          await capture(page, row, 'chat-empty');

          return geometry;
        });
      });
    }

    if (!diagnostic320) {
      await journey('report-loading', width, { held: true }, async (page, row, release) => {
        await navigate(page, row, reportPath, '.scan-vuln-row');
        await observe(row, 'deferred-history-skeleton-not-empty-or-route-loader', async () => {
          await expect(page.locator('#scan-report-chat')).toHaveAttribute('aria-busy', 'true');
          await chatOpen(page, row);
          await expect(page.locator('.scan-chat-skeleton')).toBeVisible();
          await expect(page.locator('.scan-chat-skeleton')).toHaveAttribute('aria-hidden', 'true');
          await expect(
            page.getByRole('heading', { name: 'Напишите первое сообщение', exact: true }),
          ).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Отправить вопрос', exact: true })).toBeDisabled();
          await expect(page.locator('#scan-chat-connection')).toContainText('Новый вопрос не отправляется');
          const geometry = await reflow(page, '.scan-chat-widget');
          await capture(page, row, 'chat-loading');
          release();
          await expect(page.locator('#scan-report-chat')).toHaveAttribute('aria-busy', 'false');
          await expect(page.locator('.scan-chat-skeleton')).toHaveCount(0);
          await expect(page.locator('.scan-chat-conversation .cs-message--incoming')).toHaveCount(5);

          return { geometry, resolvedToFiveSavedAnswers: true };
        });
      });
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
let timeout;
const deadline = new Promise((_, fail) => {
  timeout = setTimeout(() => fail(new Error('RUN_DEADLINE_210_SECONDS')), 210000);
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
  result.fatal = String(error.stack ?? error).slice(0, 5000);
  console.error(result.fatal);
} finally {
  clearTimeout(timeout);
  await cleanup().catch((error) => {
    result.cleanup.error = String(error);
  });
  result.sourceAfter = await manifest();
  result.sourceChanges = [
    ...new Set([...Object.keys(result.sourceBefore?.files ?? {}), ...Object.keys(result.sourceAfter.files)]),
  ].filter((path) => result.sourceBefore?.files[path] !== result.sourceAfter.files[path]);
  result.finishedAt = new Date().toISOString();
  result.summary = {
    scenarios: result.scenarios.length,
    checks: result.scenarios.reduce((n, row) => n + row.checks.length, 0),
    failedChecks: result.scenarios.flatMap((row) =>
      row.checks.filter((check) => !check.pass).map((check) => `${row.name}/${row.width}/${check.code}`),
    ),
    failedJourneys: result.scenarios.filter((row) => row.error).map((row) => `${row.name}/${row.width}`),
  };
  result.passed =
    !result.fatal &&
    !result.summary.failedChecks.length &&
    !result.summary.failedJourneys.length &&
    !result.denied.length &&
    !result.escapedApi.length &&
    !result.pageErrors.length;
  await writeFile(join(folder, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify(
      {
        folder: folder.slice(root.length + 1),
        passed: result.passed,
        ...result.summary,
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
