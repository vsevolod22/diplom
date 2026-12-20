// Standalone, synthetic-only browser review. No project config, backend, credentials or build.
// Run explicitly: node tests-e2e/completion-ui-acceptance.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react-swc';
import svgr from 'vite-plugin-svgr';
import { chromium, expect } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'test-results/completion20261111-browser');
const startedAt = new Date().toISOString();
const runId = startedAt.replace(/[:.]/g, '-');
const folder = join(output, runId);
const result = {
  startedAt,
  mode: 'isolated current-source Vite; built-in demo fixtures + anonymous auth401; NOT production E2E',
  source: {},
  scenarios: [],
  pageErrors: [],
  deniedRequests: [],
  blockedDevWebSockets: 0,
  escapedApiRequests: [],
  auth401Requests: 0,
  zoom: {
    status: 'unverified',
    method: 'chrome.tabs.setZoom / getZoom; not CSS zoom, pinch or viewport emulation',
  },
  limits: [
    'No manual screen reader, native phone keyboard, live SSE, authenticated account/chat, provider calls, bundle comparison or deployment acceptance.',
  ],
};

async function sourceManifest() {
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
    files[path] = createHash('sha256')
      .update(await readFile(join(root, path)))
      .digest('hex');
  }

  return { files, sha256: createHash('sha256').update(JSON.stringify(files)).digest('hex') };
}

async function allocateEphemeralPort() {
  // Vite treats configured port=0 as its default 5173, so allocate through the OS first.
  // strictPort prevents a bind race from silently selecting another listener.
  const probe = createTcpServer();
  try {
    await new Promise((resolve, reject) => {
      probe.once('error', reject);
      probe.listen(0, '127.0.0.1', resolve);
    });

    return probe.address().port;
  } finally {
    if (probe.listening) {
      await new Promise((resolve, reject) => probe.close((error) => (error ? reject(error) : resolve())));
    }
  }
}

const routes = [
  { name: 'home', path: '/', ready: '#home-title' },
  { name: 'list', path: '/demo/scans', ready: '.workbench-v2__record' },
  { name: 'create', path: '/demo/scans/new', ready: '#scan-launch-help', dialog: 'Ограничения проверки' },
  {
    name: 'partial',
    path: '/demo/scans/partial-demo',
    ready: '.report-v2__secret-findings',
    dialog: 'Данные проверки',
  },
  {
    name: 'running',
    path: '/demo/scans/running-demo',
    ready: '.scan-progress-panel',
    dialog: 'Данные проверки',
  },
  { name: 'empty', path: '/demo/scans/empty-demo', ready: '#finding-filter' },
  { name: 'unsupported', path: '/demo/scans/unsupported-demo', ready: '#finding-filter' },
  { name: 'account', path: '/account', ready: '#account-signin-title' },
  { name: 'login', path: '/login', ready: '#demo-auth-email' },
  { name: 'notfound', path: '/completion-review-not-a-route', ready: 'main h1' },
  { name: 'auth-gate', path: '/scans', ready: '#site-content > p[role="status"]', noMain: true },
];

async function stableReady(page, route) {
  await expect(page.locator(route.ready).first()).toBeVisible();
  await expect(page.locator('.route-loading, .demo-auth__pending')).toHaveCount(0);

  if (!route.noMain) {
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('main h1')).toBeVisible();
  }

  if (route.name === 'home') {
    for (const selector of ['#home-title', '.home__visual', '.home__hero-bottom']) {
      await expect(page.locator(selector)).toHaveCSS('opacity', '1');
    }
  }

  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function geometry(page) {
  return page.evaluate(() => {
    const clipped = [];
    const intentionalEllipsis = [];
    const walker = document.createTreeWalker(document.querySelector('#site-content'), NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;

      if (
        !node.textContent.trim() ||
        !parent ||
        parent.closest('script, style, [aria-hidden="true"], .sr-only')
      ) {
        continue;
      }

      if (!parent.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
        continue;
      }

      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);

      if (!rects.length) {
        continue;
      }

      const text = node.textContent.trim().slice(0, 100);
      const css = getComputedStyle(parent);

      if (css.textOverflow === 'ellipsis' && parent.scrollWidth > parent.clientWidth + 2) {
        intentionalEllipsis.push({ text, title: parent.getAttribute('title') });
        continue;
      }

      for (const rect of rects) {
        let reason = rect.left < -2 || rect.right > innerWidth + 2 ? 'outside horizontal viewport' : null;
        for (
          let ancestor = parent;
          !reason && ancestor && ancestor.id !== 'site-content';
          ancestor = ancestor.parentElement
        ) {
          const style = getComputedStyle(ancestor);
          const box = ancestor.getBoundingClientRect();
          const clipsX = /hidden|clip|auto|scroll/.test(style.overflowX);
          const clipsY = /hidden|clip/.test(style.overflowY);

          // An independently scrollable dialog body can reveal offscreen text by scrolling.
          if (clipsX && (rect.left < box.left - 2 || rect.right > box.right + 2)) {
            reason = `horizontal clip: ${ancestor.className}`;
          }

          if (clipsY && (rect.top < box.top - 2 || rect.bottom > box.bottom + 2)) {
            reason = `vertical clip: ${ancestor.className}`;
          }
        }

        if (reason) {
          clipped.push({ text, reason, left: rect.left, right: rect.right });
          break;
        }
      }
    }

    return {
      innerWidth,
      innerHeight,
      devicePixelRatio,
      visualViewportScale: visualViewport?.scale,
      cssZoom: getComputedStyle(document.documentElement).zoom,
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
      clipped: clipped.slice(0, 40),
      intentionalEllipsis,
      headingY: document.querySelector('main h1')?.getBoundingClientRect().y ?? null,
      listFirstRowY: document.querySelector('.workbench-v2__record')?.getBoundingClientRect().y ?? null,
    };
  });
}

async function sampleContrast(page) {
  return page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (color) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);

      return [...context.getImageData(0, 0, 1, 1).data].map((n, i) => (i === 3 ? n / 255 : n));
    };
    const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
    const luminance = (rgb) =>
      rgb
        .map((n) => n / 255)
        .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
        .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);

    return [
      'main h1',
      '.home__lead',
      '.workbench-v2__heading p',
      '.demo-auth__form-description',
      '.scan-shell__demo-note p',
    ].flatMap((selector) => {
      const el = document.querySelector(selector);

      if (!el || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
        return [];
      }

      const ancestors = [];
      for (let n = el; n; n = n.parentElement) {
        ancestors.unshift(n);
      }

      if (
        ancestors.some(
          (n) => getComputedStyle(n).backgroundImage !== 'none' || Number(getComputedStyle(n).opacity) !== 1,
        )
      ) {
        return [{ selector, status: 'unverified', reason: 'gradient/image/opacity: no flat-color claim' }];
      }

      let background = [255, 255, 255];
      for (const n of ancestors) {
        background = over(rgba(getComputedStyle(n).backgroundColor), background);
      }
      const style = getComputedStyle(el);
      const foreground = over(rgba(style.color), background);
      const a = luminance(foreground),
        b = luminance(background);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const threshold =
        parseFloat(style.fontSize) >= 24 ||
        (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700)
          ? 3
          : 4.5;

      return [{ selector, ratio, threshold, status: ratio >= threshold ? 'pass' : 'fail' }];
    });
  });
}

async function observe(row, name, action) {
  try {
    row.observations.push({ name, status: 'pass', evidence: (await action()) ?? null });
  } catch (error) {
    row.observations.push({ name, status: 'fail', error: String(error.message).slice(0, 2200) });
  }
}

async function keyboardTo(page, locator, maximum = 100) {
  for (let index = 0; index <= maximum; index++) {
    if (await locator.evaluate((el) => el === document.activeElement)) {
      return index;
    }

    await page.keyboard.press('Tab');
  }
  throw new Error(`Control not reachable within ${maximum} Tab presses`);
}

async function dialogReview(page, title, screenshot) {
  const trigger = page.getByRole('button', { name: title, exact: true });
  const tabsToTrigger = await keyboardTo(page, trigger);
  await expect(trigger).toBeFocused();
  const focusStyle = await trigger.evaluate((el) => {
    const s = getComputedStyle(el);

    return {
      visible: el.matches(':focus-visible'),
      outlineStyle: s.outlineStyle,
      outlineWidth: s.outlineWidth,
      boxShadow: s.boxShadow,
    };
  });
  assert(
    focusStyle.visible &&
      ((parseFloat(focusStyle.outlineWidth) > 0 && focusStyle.outlineStyle !== 'none') ||
        focusStyle.boxShadow !== 'none'),
    'No visible keyboard focus indicator',
  );
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: title, exact: true });
  await expect(dialog).toBeVisible();
  const bounds = await dialog.boundingBox();
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  assert(
    bounds &&
      bounds.x >= -1 &&
      bounds.y >= -1 &&
      bounds.x + bounds.width <= viewport.width + 1 &&
      bounds.y + bounds.height <= viewport.height + 1,
    'Dialog leaves viewport',
  );
  const trap = [];
  for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    const inside = await dialog.evaluate((el) => el.contains(document.activeElement));
    trap.push({ key, inside });
    assert(inside, 'Dialog focus escaped');
  }
  const body = dialog.locator('.scan-info-dialog__body');
  const scroll = await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight;

    return {
      top: el.scrollTop,
      height: el.scrollHeight,
      client: el.clientHeight,
      horizontalOverflow: el.scrollWidth - el.clientWidth,
    };
  });
  assert(scroll.horizontalOverflow <= 1, 'Dialog content overflows horizontally');
  const lastContent = body.locator('p, dd').last();
  await lastContent.scrollIntoViewIfNeeded();
  await expect(lastContent).toBeVisible();
  await page.screenshot({ path: screenshot });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole('button', { name: 'Закрыть', exact: true });
  await keyboardTo(page, close, 10);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  return { tabsToTrigger, focusStyle, bounds, trap, scroll, escapeRestore: true, closeRestore: true };
}

async function interactions(page, route, row, prefix, reducedMotion) {
  if (!route.noMain) {
    await observe(row, 'first Tab skip-link / Enter focuses visible content heading', async () => {
      await page.keyboard.press('Tab');
      await expect(page.locator('.site-skip-link')).toBeFocused();
      await page.keyboard.press('Enter');
      row.skipFocus = await page.evaluate(() => {
        const target = document.querySelector('[data-page-focus], main h1:not(.sr-only), main h2');

        return {
          activeId: document.activeElement?.id,
          activeClass: document.activeElement?.className,
          legacyFirstCandidate: target?.id,
          legacyCandidateVisible: target?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
          activeVisible: document.activeElement?.checkVisibility({
            checkOpacity: true,
            checkVisibilityCSS: true,
          }),
        };
      });
      // Final parent fix explicitly prioritizes the visible page h1 over the earlier intro h2.
      // Keep the legacy DOM-order candidate above as evidence of the original responsive defect.
      await expect(page.locator('main h1:not(.sr-only)')).toBeFocused();
      assert.equal(row.skipFocus.activeVisible, true, 'Skip destination must be visible');

      return row.skipFocus;
    });
  }

  if (route.name === 'home') {
    await observe(row, 'accepted landing / HTML / keyboard tabs / reduced motion', async () => {
      await expect(page.locator('.home__hero .home__button--primary')).toHaveAttribute('href', '/scans/new');
      await expect(page.locator('.home__hero .home__button--outline')).toHaveAttribute(
        'href',
        '/demo/scans/partial-demo',
      );
      const tabs = page.getByRole('tablist', { name: 'Ракурсы исследования образа' });
      const image = tabs.getByRole('tab', { name: /Образ/ });
      const traversed = await keyboardTo(page, image);
      await page.keyboard.press('ArrowRight');
      await expect(tabs.getByRole('tab', { name: /Секреты/ })).toBeFocused();
      await expect(tabs.getByRole('tab', { name: /Секреты/ })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('tabpanel')).toContainText('Секретам не место в образе');
      await page.keyboard.press('ArrowRight');
      await expect(tabs.getByRole('tab', { name: /Покрытие/ })).toBeFocused();
      await expect(page.getByRole('tabpanel')).toContainText(
        'Отсутствие находок не гарантирует безопасность',
      );

      if (reducedMotion === 'reduce') {
        for (const selector of ['.home__preview', '.home__ticker-track', '.home__outro-sun']) {
          await expect(page.locator(selector)).toHaveCSS('animation-name', 'none');
        }
      }

      const disclosure = page.locator('.home__onboarding summary');
      await keyboardTo(page, disclosure);
      await page.keyboard.press('Enter');
      await expect(page.locator('.home__onboarding details')).toHaveAttribute('open', '');
      await expect(page.locator('.home__onboarding details')).toContainText('ИИ-разбор необязателен');

      return {
        traversed,
        motionPreference: reducedMotion,
        ctaHeight: (await page.locator('.home__button--primary').first().boundingBox()).height,
      };
    });
  }

  if (route.name === 'list') {
    await observe(row, 'fixture history / semantic links / no nested controls', async () => {
      await expect(page.locator('.workbench-v2__record')).toHaveCount(4);
      await expect(page.locator('.scan-shell__demo-note')).toContainText('вымышленные');
      assert.equal(
        await page
          .locator('.workbench-v2__record a, .workbench-v2__record button, .workbench-v2__record input')
          .count(),
        0,
      );
      const link = page.locator('.workbench-v2__record').first();
      await keyboardTo(page, link);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/demo\/scans\/partial-demo$/);
      await stableReady(
        page,
        routes.find((r) => r.name === 'partial'),
      );
      await expect(page.locator('#site-content')).toBeFocused();

      return { routeFocus: 'persistent content region', cards: 4 };
    });
  }

  if (route.name === 'create') {
    await observe(row, 'demo launch disabled / local long-reference normalization', async () => {
      await expect(page.getByRole('button', { name: 'Запуск недоступен', exact: true })).toBeDisabled();
      const manual = page.locator('.scan-image-selection__manual summary').first();
      await keyboardTo(page, manual);
      await page.keyboard.press('Enter');
      const input = page.getByLabel('Адрес образа в Docker Hub', { exact: true });
      await keyboardTo(page, input);
      // Non-secret, syntactically valid synthetic reference; no discovery/eligibility endpoint is allowed.
      await input.fill(`reviewowner/${'repository'.repeat(9)}:ReviewVersion`);
      await page.keyboard.press('Tab');
      await expect(input).toHaveValue(/^registry-1\.docker\.io\/reviewowner\//);
      const layout = await geometry(page);
      await page.screenshot({ path: `${prefix}-long-reference.png`, fullPage: true });
      assert(layout.overflow <= 1);
      assert.deepEqual(layout.clipped, []);

      return layout;
    });
  }

  if (route.name === 'partial') {
    await observe(
      row,
      'partial report / keyboard reach + programmatic selectOption / focus retention',
      async () => {
        await expect(page.locator('.scan-a1__summary')).toContainText('Частичный результат');
        const select = page.getByLabel('Показать находки', { exact: true });
        await keyboardTo(page, select);
        // macOS headless native popups did not commit ArrowDown/Enter in the initial run.
        // This is explicitly DOM selection, NOT proof of native popup keyboard operation.
        await select.selectOption('vulnerability');
        await expect(select).toHaveValue('vulnerability');
        await expect(select).toBeFocused();
        await select.selectOption('all');
        await expect(select).toHaveValue('all');
        await expect(select).toBeFocused();

        return { selectionMethod: 'Playwright selectOption', nativePopupKeyboard: 'unverified' };
      },
    );
  }

  if (route.name === 'partial') {
    await observe(row, 'coverage disclosure Enter / focus retention / HTML text', async () => {
      const coverage = page.locator('#scan-a1-coverage');
      await keyboardTo(page, coverage);
      const wasOpen = (await page.locator('.scan-a1__coverage-panel').getAttribute('open')) !== null;
      await page.keyboard.press('Enter');
      assert.equal((await page.locator('.scan-a1__coverage-panel').getAttribute('open')) !== null, !wasOpen);
      await expect(coverage).toBeFocused();

      if (wasOpen) {
        await page.keyboard.press('Enter');
      }

      await expect(page.locator('.scan-a1__coverage-panel')).toHaveAttribute('open', '');
      await expect(page.locator('.scan-a1__coverage-note')).toContainText('не гарантию безопасности');
      await expect(page.locator('canvas')).toHaveCount(0);

      return { filter: 'native select (accepted current composition, not Sheet)', focused: true };
    });
  }

  if (route.name === 'running') {
    await observe(row, 'unknown progress is indeterminate / semantic status', async () => {
      const progress = page.getByRole('progressbar');
      await expect(progress).toHaveCount(1);
      assert.equal(await progress.getAttribute('value'), null);
      assert.equal(await progress.getAttribute('aria-valuenow'), null);

      return {
        indeterminate: true,
        liveRegions: await page.locator('[aria-live], [role="status"]').allTextContents(),
      };
    });
  }

  if (route.name === 'account') {
    await observe(row, 'settled anonymous account / no private controls', async () => {
      await expect(page.locator('#account-signin-title')).toHaveText('Войдите в свой аккаунт');
      await expect(page.locator('.demo-auth__identity, #account-settings-title')).toHaveCount(0);
    });
  }

  if (route.name === 'login') {
    await observe(row, 'labelled credentials / keyboard order / no submission', async () => {
      const email = page.getByLabel('Email', { exact: true });
      await keyboardTo(page, email);
      await page.keyboard.press('Tab');
      await expect(page.getByLabel('Пароль', { exact: true })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeFocused();

      return { fieldsEmpty: (await email.inputValue()) === '' };
    });
  }

  if (route.name === 'auth-gate') {
    await observe(row, 'synthetic401 gate / no fixture substitution', async () => {
      await expect(page.locator('#site-content')).toContainText('Вход не выполнен или сессия истекла');
      await expect(page.locator('.workbench-v2__record')).toHaveCount(0);
    });
  }

  if (route.dialog) {
    await observe(row, 'informational modal / keyboard trap / Escape + close focus restore', () =>
      dialogReview(page, route.dialog, `${prefix}-dialog.png`),
    );
  }
}

let server;
let context;
let origin;
let watchdog;
try {
  await mkdir(folder, { recursive: true });
  result.source.before = await sourceManifest();
  // Extension uses Chromium's actual browser zoom API. It has no content script, host permission or network logic.
  const extension = join(folder, 'zoom-extension');
  await mkdir(extension);
  await writeFile(
    join(extension, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: 'Offline acceptance zoom',
      version: '1.0',
      permissions: ['tabs'],
      background: { service_worker: 'background.js' },
    }),
  );
  await writeFile(join(extension, 'background.js'), 'chrome.runtime.onInstalled.addListener(() => {});');
  const port = await allocateEphemeralPort();
  assert(![8080, 8081].includes(port));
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
  server.middlewares.use((req, res, next) => {
    if (req.url?.startsWith('/api/')) {
      result.escapedApiRequests.push(req.url.split('?')[0]);
      res.statusCode = 503;
      res.end('Synthetic-only runner: API forwarding forbidden');

      return;
    }

    next();
  });
  await server.listen();
  const address = server.httpServer.address();
  assert(address && typeof address !== 'string' && ![8080, 8081].includes(address.port));
  origin = `http://127.0.0.1:${address.port}`;
  assert.equal(address.port, port);
  result.server = {
    origin,
    portAllocation: 'OS ephemeral / strict Vite bind',
    configFile: false,
    envDir: false,
    envPrefix: [],
    proxy: false,
    build: false,
  };
  context = await chromium.launchPersistentContext(join(folder, 'profile'), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    acceptDownloads: false,
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--disable-background-networking',
      '--disable-component-update',
      '--no-default-browser-check',
    ],
  });
  context.setDefaultTimeout(5000);
  context.setDefaultNavigationTimeout(20000);
  await context.route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url());

    if (url.origin === origin && request.method() === 'GET' && url.pathname === '/api/v1/auth/me') {
      result.auth401Requests++;

      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: '{"errorCode":"UNAUTHORIZED"}',
      });
    }

    if (url.origin === origin && request.method() === 'GET' && !url.pathname.startsWith('/api/')) {
      return route.continue();
    }

    result.deniedRequests.push({
      origin: url.origin === origin ? 'isolated-local' : url.origin,
      path: url.pathname,
      method: request.method(),
    });

    return route.abort();
  });
  await context.routeWebSocket('**/*', (socket) => {
    const url = new URL(socket.url());

    if (url.origin === origin.replace('http:', 'ws:') && url.pathname === '/') {
      result.blockedDevWebSockets++;
    } else {
      result.deniedRequests.push({ method: 'WEBSOCKET', path: url.pathname });
    }

    // Vite dev-client probes are expected tooling noise, but never connect to the server.
    socket.close();
  });
  watchdog = setTimeout(() => {
    result.timedOut = true;
    void context.close();
  }, 210000);
  const initialPages = context.pages();
  for (const page of initialPages) {
    await page.close();
  }

  async function runRoute(route, width, reducedMotion = 'reduce', zoomFactor = 1, worker = null) {
    const row = {
      route: route.name,
      path: route.path,
      viewportWidth: width,
      reducedMotion,
      zoomFactor,
      observations: [],
    };
    result.scenarios.push(row);
    const page = await context.newPage();
    page.on('pageerror', (error) =>
      result.pageErrors.push({ route: route.name, width, message: error.message }),
    );
    const prefix = join(folder, `${route.name}-${width}-${reducedMotion}-zoom${zoomFactor}`);
    try {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion });
      await page.goto(origin + route.path, { waitUntil: 'domcontentloaded' });
      await stableReady(page, route);

      if (worker) {
        const receipt = await worker.evaluate(
          async ({ origin, factor }) => {
            const tabs = await chrome.tabs.query({});
            const tab = tabs.find((tab) => tab.url?.startsWith(origin));

            if (!tab) {
              throw new Error('Isolated origin tab not found');
            }

            await chrome.tabs.setZoomSettings(tab.id, { mode: 'automatic', scope: 'per-tab' });
            await chrome.tabs.setZoom(tab.id, factor);

            return { tabZoom: await chrome.tabs.getZoom(tab.id) };
          },
          { origin, factor: zoomFactor },
        );
        assert.equal(receipt.tabZoom, zoomFactor);
        await stableReady(page, route);
        row.browserZoomReceipt = receipt;
      }

      row.ready = true;
      await observe(row, 'ready screenshot / page overflow / semantic text clipping', async () => {
        row.geometry = await geometry(page);
        await page.screenshot({ path: `${prefix}.png` });
        await page.screenshot({ path: `${prefix}-full.png`, fullPage: true });
        assert(row.geometry.overflow <= 1, `Page horizontal overflow ${row.geometry.overflow}px`);
        assert.deepEqual(row.geometry.clipped, [], 'Semantic text clipped');

        if (zoomFactor === 2) {
          assert.equal(row.geometry.cssZoom, '1');
          assert(
            Math.abs(row.geometry.innerWidth - width / 2) <= 1,
            'Browser zoom did not halve CSS layout viewport',
          );
          assert.equal(row.geometry.visualViewportScale, 1, 'Pinch scale is not browser zoom');
          assert(Math.abs(row.geometry.devicePixelRatio - 2) <= 0.01, 'Expected browser zoom DPR=2');
        }

        return row.geometry;
      });
      await observe(row, 'limited flat-color contrast sample (not whole-page audit)', async () => {
        const samples = await sampleContrast(page);
        row.contrast = samples;
        assert(
          !samples.some((sample) => sample.status === 'fail'),
          'Sample text contrast below WCAG AA threshold',
        );

        return samples;
      });
      await interactions(page, route, row, prefix, reducedMotion);
      await page.screenshot({ path: `${prefix}-interacted.png`, fullPage: true });
    } catch (error) {
      row.observations.push({
        name: 'route readiness / setup',
        status: 'fail',
        error: String(error.message).slice(0, 2200),
      });

      if (!page.isClosed()) {
        await page.screenshot({ path: `${prefix}-failure.png` }).catch(() => {});
      }
    } finally {
      await page.close().catch(() => {});
    }
  }

  for (const width of [320, 375, 1280]) {
    for (const route of routes) {
      await runRoute(route, width);
    }
  }
  for (const width of [320, 375, 1280]) {
    await runRoute(routes[0], width, 'no-preference');
  }
  let worker;
  try {
    worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 5000 }));
  } catch {
    result.zoom.reason = 'Chromium extension worker unavailable; no CSS/pinch substitute used';
  }

  if (worker) {
    for (const route of routes.filter((route) =>
      ['home', 'list', 'create', 'partial', 'account', 'login'].includes(route.name),
    )) {
      await runRoute(route, 1280, 'reduce', 2, worker);
    }
    const zoomRows = result.scenarios.filter((row) => row.zoomFactor === 2);
    result.zoom.status = zoomRows.every(
      (row) =>
        row.browserZoomReceipt?.tabZoom === 2 &&
        row.geometry?.devicePixelRatio === 2 &&
        row.geometry?.innerWidth === 640,
    )
      ? 'verified'
      : 'unverified';
  }
} catch (error) {
  result.fatal = String(error.stack ?? error);
} finally {
  clearTimeout(watchdog);
  await context?.close().catch((error) => {
    result.contextCloseError = String(error);
  });
  await server?.close().catch((error) => {
    result.serverCloseError = String(error);
  });
  result.source.after = await sourceManifest();
  result.source.changedDuringRun = [
    ...new Set([
      ...Object.keys(result.source.before?.files ?? {}),
      ...Object.keys(result.source.after.files),
    ]),
  ].filter((path) => result.source.before?.files[path] !== result.source.after.files[path]);
  result.finishedAt = new Date().toISOString();
  const failed = result.scenarios.filter((row) =>
    row.observations.some((observation) => observation.status === 'fail'),
  );
  result.summary = {
    routeMotionZoomScenarios: result.scenarios.length,
    failedScenarios: failed.length,
    // Scenario groups are NOT independent test-case or assertion counts.
    readyScenarios: result.scenarios.filter((row) => row.ready).length,
    scenarioFailures: failed.map((row) => ({
      route: row.route,
      width: row.viewportWidth,
      motion: row.reducedMotion,
      zoom: row.zoomFactor,
      failures: row.observations.filter((observation) => observation.status === 'fail'),
    })),
  };
  result.passed =
    !result.fatal &&
    !result.timedOut &&
    !failed.length &&
    !result.pageErrors.length &&
    !result.deniedRequests.length &&
    !result.escapedApiRequests.length &&
    !result.source.changedDuringRun.length &&
    result.zoom.status === 'verified' &&
    !result.contextCloseError &&
    !result.serverCloseError;
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'result.json'), JSON.stringify(result, null, 2));
  await writeFile(
    join(output, 'latest.json'),
    JSON.stringify({ folder: folder.slice(root.length + 1), startedAt, passed: result.passed }),
  );
  console.log(
    JSON.stringify(
      {
        folder: folder.slice(root.length + 1),
        passed: result.passed,
        summary: result.summary,
        zoom: result.zoom,
        pageErrors: result.pageErrors,
        deniedRequests: result.deniedRequests,
        blockedDevWebSockets: result.blockedDevWebSockets,
        escapedApiRequests: result.escapedApiRequests,
        sourceChanged: result.source.changedDuringRun,
        fatal: result.fatal,
      },
      null,
      2,
    ),
  );
  process.exitCode = result.passed ? 0 : 1;
}
