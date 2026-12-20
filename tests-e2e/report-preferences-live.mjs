// Run from the repository root: node tests-e2e/report-preferences-live.mjs
// Current UI + real Nest AuthModule, with disposable SQLite and no scan/provider/email routes.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const file = fileURLToPath(import.meta.url);
const root = resolve(dirname(file), '..');
const apiRoot = join(root, 'server/api');
const apiRequire = createRequire(join(apiRoot, 'package.json'));
const host = '127.0.0.1';
const authPath = '/api/v1/auth';
const preferencesPath = `${authPath}/report-preferences`;
const allowedApi = new Set([
  `POST ${authPath}/register`,
  `POST ${authPath}/login`,
  `POST ${authPath}/logout`,
  `GET ${authPath}/me`,
  `GET ${authPath}/ai-usage`,
  `GET ${preferencesPath}`,
  `PUT ${preferencesPath}`,
]);
const revision = 'report-automation-v4-remediation';
const defaults = { language: 'original', autoSummary: false, revision: null };
const saved = { language: 'ru', autoSummary: true, revision };
const viewports = [320, 375, 768, 1024, 1280, 1440].map((width) => ({ width, height: 900 }));
viewports.push({ width: 375, height: 568 }, { width: 568, height: 320 });
const modes = ['original', 'ru'].flatMap((language) =>
  [false, true].map((autoSummary) => ({ language, autoSummary })),
);

function loopback(server) {
  const { address, port } = server.address();
  assert.equal(address, host);
  assert.ok(port > 0 && port !== 8080 && port !== 8081, `Unexpected listener port: ${port}`);

  return `http://${host}:${port}`;
}

async function runAuthModule() {
  await import(apiRequire.resolve('reflect-metadata'));
  const { NestFactory } = await import(apiRequire.resolve('@nestjs/core'));
  const { AuthModule } = await import(pathToFileURL(join(apiRoot, 'src/auth/auth.module.ts')).href);
  const app = await NestFactory.create(AuthModule, { logger: false });
  const disconnected = once(process, 'disconnect');
  try {
    await app.listen(0, host);
    process.send(loopback(app.getHttpServer()));
    await disconnected;
  } finally {
    await app.close();
  }
}

async function run() {
  const { chromium, expect: baseExpect } = await import('@playwright/test');
  const { createServer: createVite } = await import('vite');
  const { default: tailwindcss } = await import('@tailwindcss/vite');
  const { default: react } = await import('@vitejs/plugin-react-swc');
  const { default: svgr } = await import('vite-plugin-svgr');
  const { default: tsconfigPaths } = await import('vite-tsconfig-paths');
  const expect = baseExpect.configure({ timeout: 10_000 });
  const directory = await mkdtemp(join(tmpdir(), 'report-preferences-live-'));
  const dbPath = join(directory, 'auth.sqlite');
  const ledgerPath = join(directory, 'unused-ledger.sqlite');
  const evidence = {
    auth: [],
    reads: {},
    layout: [],
    writes: [],
    recoveries: {},
    apiOrigins: [],
    layoutIssues: [],
  };
  const denied = [],
    browserErrors = [],
    preferenceRequests = [],
    writeRequests = [],
    upstreamResponses = [];
  const browsers = [];
  let api, apiOrigin, vite;

  // Keep the UI origin fixed across Nest restarts without reserving or guessing a port.
  const web = createServer((req, res) => {
    if (!req.url.startsWith('/api/')) {
      return vite.middlewares(req, res);
    }

    const key = `${req.method} ${req.url}`;

    if (!allowedApi.has(key)) {
      denied.push(key);
      res.writeHead(403).end();

      return;
    }

    const upstream = request(
      `${apiOrigin}${req.url}`,
      { method: req.method, headers: req.headers },
      (reply) => {
        upstreamResponses.push(`${key} → ${reply.statusCode}`);
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  });

  async function startApi(origin) {
    const safeEnv = Object.fromEntries(
      ['PATH', 'HOME', 'TMPDIR', 'LANG', 'TZ', 'SystemRoot']
        .filter((key) => process.env[key] !== undefined)
        .map((key) => [key, process.env[key]]),
    );
    api = fork(file, ['--auth-child'], {
      cwd: apiRoot,
      execArgv: ['--import', apiRequire.resolve('tsx/esm')],
      env: {
        ...safeEnv,
        NODE_ENV: 'test',
        AUTH_ORIGIN: origin,
        AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
        AUTH_DB_PATH: dbPath,
        SCAN_LEDGER_PATH: ledgerPath,
      },
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    const [address] = await Promise.race([
      once(api, 'message', { signal: AbortSignal.timeout(15_000) }),
      once(api, 'exit').then(([code, signal]) => {
        throw new Error(`Nest exited before readiness: ${code ?? signal}`);
      }),
    ]);
    apiOrigin = address;
    evidence.apiOrigins.push(address);
  }

  async function stopApi() {
    if (!api) {
      return;
    }

    const child = api;
    api = undefined;

    if (child.exitCode !== null || child.signalCode !== null) {
      return;
    }

    const stop = setTimeout(() => child.kill('SIGKILL'), 5_000);
    try {
      const exited = once(child, 'exit');

      if (child.connected) {
        child.disconnect();
      }

      assert.deepEqual(await exited, [0, null], 'Nest must shut down cleanly');
    } finally {
      clearTimeout(stop);
    }
  }

  try {
    console.error('[preferences] Starting isolated loopback servers');
    const listening = once(web, 'listening');
    web.listen(0, host);
    await listening;
    const origin = (evidence.uiOrigin = loopback(web));
    await startApi(origin);
    console.error(`[preferences] UI ${origin}; Nest ${apiOrigin}`);
    vite = await createVite({
      root,
      configFile: false,
      envDir: false,
      cacheDir: join(directory, 'vite-cache'),
      plugins: [tailwindcss(), react(), svgr(), tsconfigPaths()],
      optimizeDeps: { entries: ['index.html'] },
      server: { host, port: web.address().port, middlewareMode: true, hmr: { server: web } },
    });
    async function launchBrowser() {
      const browser = await chromium.launch({ headless: true });
      browsers.push(browser);

      return browser;
    }

    const browser = await launchBrowser();
    evidence.chromium = browser.version();
    console.error(`[preferences] Chromium ${evidence.chromium}; checking register and save`);

    async function freshPage(browser, viewport) {
      const context = await browser.newContext({
        viewport,
        locale: 'ru-RU',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      assert.deepEqual(await context.storageState(), { cookies: [], origins: [] });
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url());

        if (url.origin === origin) {
          return route.continue();
        }

        denied.push(url.origin);

        return route.abort();
      });
      await context.routeWebSocket(
        (url) => url.origin !== origin.replace('http:', 'ws:'),
        (socket) => {
          denied.push(new URL(socket.url()).origin);

          return socket.close();
        },
      );
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      page.on('pageerror', (error) => browserErrors.push(error.message));

      page.on('request', (req) => {
        if (req.url() !== `${origin}${preferencesPath}`) {
          return;
        }

        preferenceRequests.push(req.method());

        if (req.method() === 'PUT') {
          writeRequests.push(req.postDataJSON());
        }
      });

      return page;
    }

    const reply = (page, path, method) =>
      page.waitForResponse((r) => r.url() === `${origin}${path}` && r.request().method() === method);
    async function authenticate(page, action, email) {
      if (page.url() !== `${origin}/${action}`) {
        await page.goto(`${origin}/${action}`);
      }

      await page.getByLabel('Email', { exact: true }).fill(email);
      await page.getByLabel('Пароль', { exact: true }).fill('synthetic-preferences-password-1234');
      const [response] = await Promise.all([
        reply(page, `${authPath}/${action}`, 'POST'),
        page
          .getByRole('button', { name: action === 'register' ? 'Создать аккаунт' : 'Войти', exact: true })
          .click(),
      ]);
      assert.equal(response.status(), action === 'register' ? 201 : 200);
      const { id, email: accountEmail } = await response.json();
      assert.equal(accountEmail, email);
      const cookie = (await page.context().cookies(origin)).find((item) => item.name === 'demo_session');
      assert.ok(cookie?.httpOnly, 'The browser must obtain a real HttpOnly auth cookie');
      await expect(page).toHaveURL(`${origin}/account`);
      await expect(
        page.getByRole('region', { name: 'Email аккаунта' }).getByText(email, { exact: true }),
      ).toBeVisible();
      evidence.auth.push({
        action: `POST ${authPath}/${action}`,
        status: response.status(),
        account: email,
        landed: '/account',
      });

      return { id, token: cookie.value };
    }

    async function open(page, keyboard = false) {
      const outer = page.getByRole('region', { name: 'Отчёты', exact: true });
      const trigger = outer.locator('summary').filter({ hasText: /^Настройки отчётов$/ });
      const panel = outer.getByRole('region', { name: 'Настройки отчётов', exact: true });
      await expect(panel).toBeHidden();

      if (keyboard) {
        await trigger.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        await expect(trigger).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(trigger).toBeFocused();
      } else {
        await trigger.click();
      }

      await expect(panel).toBeVisible();

      return {
        outer,
        trigger,
        panel,
        language: panel.getByLabel('Язык исходных описаний уязвимостей'),
        summary: panel.getByLabel('ИИ-разбор'),
        terms: panel.locator('summary').filter({ hasText: /^Условия ИИ-разбора и перевода$/ }),
        save: panel.locator('button[type="submit"]'),
        retry: panel.getByRole('button', { name: 'Загрузить снова' }),
        notice: panel.getByRole('status'),
      };
    }

    async function values(fields, language, autoSummary, enabled = true) {
      await expect(fields.language).toHaveValue(language);
      await expect(fields.summary).toHaveValue(autoSummary ? 'on' : 'off');
      for (const input of [fields.language, fields.summary, fields.save]) {
        if (enabled) {
          await expect(input).toBeEnabled();
        } else {
          await expect(input).toBeDisabled();
        }
      }
    }

    async function receipt(response, status, body) {
      assert.equal(response.status(), status);
      assert.equal(response.headers()['cache-control'], 'no-store');

      if (body === undefined) {
        return { status };
      }

      assert.deepEqual(await response.json(), body);

      return { status, body };
    }

    async function checkWhilePending(page, method, check) {
      const url = `${origin}${preferencesPath}`;
      const { promise, resolve: release } = Promise.withResolvers();
      let held = false;
      async function hold(route) {
        if (held || route.request().method() !== method) {
          return route.fallback();
        }

        held = true;
        await promise;
        await route.fallback();
      }

      await page.route(url, hold);
      try {
        const [response, assertions] = await Promise.allSettled([
          reply(page, preferencesPath, method),
          check().finally(release),
        ]);

        if (assertions.status === 'rejected') {
          throw assertions.reason;
        }

        if (response.status === 'rejected') {
          throw response.reason;
        }

        assert.ok(held, `${method} must be held before being forwarded to Nest`);

        return response.value;
      } finally {
        await page.unroute(url, hold);
      }
    }

    const activeElement = (page) =>
      page.evaluate(() => {
        const element = document.activeElement;

        if (element === document.body) {
          return 'body';
        }

        return element?.id || element?.textContent?.trim() || element?.tagName;
      });

    async function layout(page, fields, mode) {
      const terms = fields.panel.locator('details');

      if (await terms.evaluate((el) => el.open)) {
        await fields.terms.click();
      }

      await fields.language.selectOption(mode.language);
      await fields.summary.selectOption(mode.autoSummary ? 'on' : 'off');
      await values(fields, mode.language, mode.autoSummary);
      const measurements = { closed: await geometry(fields) };
      const focus = {};
      await fields.trigger.focus();
      await page.keyboard.press('Shift+Tab');
      for (const [name, target] of Object.entries({
        settings: fields.trigger,
        language: fields.language,
        autoSummary: fields.summary,
        terms: fields.terms,
        save: fields.save,
      })) {
        await page.keyboard.press('Tab');
        await expect(target).toBeFocused();
        focus[name] = await target.evaluate((el) => {
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();

          return {
            visible: el.matches(':focus-visible'),
            outline: style.outlineStyle,
            pixels: parseFloat(style.outlineWidth),
            inViewport:
              rect.top >= -1 &&
              rect.bottom <= innerHeight + 1 &&
              rect.left >= -1 &&
              rect.right <= innerWidth + 1,
          };
        });
        const state = focus[name];
        assert.ok(
          state.visible && state.outline !== 'none' && state.pixels > 0 && state.inViewport,
          `${name}: ${JSON.stringify(state)}`,
        );

        if (name === 'terms') {
          await page.keyboard.press('Space');
          await expect(terms).toHaveJSProperty('open', true);
        }
      }
      measurements.open = await geometry(fields);

      return { mode, ...measurements, focus };
    }

    async function geometry(fields) {
      const measurement = await fields.outer.evaluate((outer) => {
        const panel = outer.querySelector('.report-preferences');
        const dimensions = (el) => ({ client: el.clientWidth, scroll: el.scrollWidth });
        const limits = panel.getBoundingClientRect();

        return {
          width: innerWidth,
          height: innerHeight,
          document: dimensions(document.documentElement),
          outer: dimensions(outer),
          panel: dimensions(panel),
          controlsInsidePanel: [...panel.querySelectorAll('select, button, summary')].every((el) => {
            const { left, right } = el.getBoundingClientRect();

            return left >= limits.left - 1 && right <= limits.right + 1;
          }),
        };
      });
      for (const key of ['document', 'outer', 'panel']) {
        assert.ok(measurement[key].scroll <= measurement[key].client + 1, JSON.stringify(measurement));
      }
      assert.ok(measurement.controlsInsidePanel, JSON.stringify(measurement));

      return measurement;
    }

    const first = await freshPage(browser, viewports[1]);
    const firstRead = reply(first, preferencesPath, 'GET');
    const a = await authenticate(first, 'register', 'preferences-a@example.invalid');
    let fields = await open(first, true);
    evidence.reads.original = await receipt(await firstRead, 200, { subject: a.id, ...defaults });
    await values(fields, 'original', false);
    await fields.language.selectOption('ru');
    await fields.summary.selectOption('on');
    assert.equal(writeRequests.length, 0, 'Changing the draft must not send a PUT');
    const savedA = { subject: a.id, ...saved };
    const put = await checkWhilePending(first, 'PUT', async () => {
      await fields.save.focus();
      await first.keyboard.press('Enter');
      await expect(fields.save).toHaveText('Сохраняем…');
      await expect(fields.panel.locator('form')).toHaveAttribute('aria-busy', 'true');
      await expect.poll(() => writeRequests).toEqual([savedA]);
      await values(fields, 'ru', true, false);
      await expect(fields.notice).toHaveText('Сохраняем настройки…');
      await expect(fields.notice).toBeFocused();
      await expect(fields.notice).toHaveCSS('outline-style', 'solid');
      evidence.pendingSave = {
        language: await fields.language.inputValue(),
        summary: await fields.summary.inputValue(),
        focusAfterEnter: await activeElement(first),
      };
      await first.keyboard.press('Enter');
      await fields.save.scrollIntoViewIfNeeded();
      const box = await fields.save.boundingBox();
      assert.ok(box);
      await first.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
      assert.deepEqual(writeRequests, [savedA]);
      evidence.duplicateActivation = {
        initial: 'Enter',
        whilePending: ['Enter', 'double-click'],
        putCount: 1,
      };
      await fields.terms.click();
      await expect(fields.terms).toBeFocused();
    });
    assert.deepEqual(
      put.request().postDataJSON(),
      savedA,
      'Wire body must contain only the four shared preference fields',
    );
    evidence.writes.push({
      phase: 'save',
      method: 'PUT',
      path: preferencesPath,
      request: savedA,
      ...(await receipt(put, 200, savedA)),
    });
    await expect(fields.panel.getByRole('status')).toHaveText('Настройки сохранены.');
    await values(fields, 'ru', true);
    await expect(fields.terms).toBeFocused();
    evidence.saveFocus = { movedWhilePending: { after: await activeElement(first) } };
    await first.keyboard.press('Tab');
    await expect(fields.save).toBeFocused();
    evidence.saveFocus.movedWhilePending.nextTab = await activeElement(first);

    // Repeat the same explicit save without pointer input to isolate keyboard focus behavior.
    const keyboardPut = await checkWhilePending(first, 'PUT', async () => {
      await fields.save.focus();
      await first.keyboard.press('Enter');
      await values(fields, 'ru', true, false);
      await expect(fields.notice).toBeFocused();
    });
    assert.deepEqual(keyboardPut.request().postDataJSON(), savedA);
    evidence.writes.push({
      phase: 'keyboard-only-save',
      method: 'PUT',
      path: preferencesPath,
      request: savedA,
      ...(await receipt(keyboardPut, 200, savedA)),
    });
    await expect(fields.panel.getByRole('status')).toHaveText('Настройки сохранены.');
    await expect(fields.save).toBeFocused();
    evidence.saveFocus.keyboardOnly = { after: await activeElement(first) };
    await first.keyboard.press('Tab');
    await expect(first.getByRole('link', { name: 'Открыть демо' })).toBeFocused();
    evidence.saveFocus.keyboardOnly.nextTab = await activeElement(first);

    const [reloadRead] = await Promise.all([reply(first, preferencesPath, 'GET'), first.reload()]);
    fields = await open(first);
    evidence.reads.reload = await receipt(reloadRead, 200, savedA);
    await values(fields, 'ru', true);
    console.error('[preferences] Save and reload verified; restarting Nest');
    await first.context().close();
    await stopApi();
    await startApi(origin);

    const secondBrowser = await launchBrowser();
    assert.notEqual(secondBrowser, browser);
    const second = await freshPage(secondBrowser, viewports[4]);
    const secondRead = reply(second, preferencesPath, 'GET');
    const a2 = await authenticate(second, 'login', 'preferences-a@example.invalid');
    assert.equal(a2.id, a.id);
    assert.notEqual(a2.token, a.token);
    fields = await open(second);
    evidence.reads.afterRestartAndFreshLogin = await receipt(await secondRead, 200, savedA);
    await values(fields, 'ru', true);
    await expect(fields.panel.getByRole('link', { name: 'Условия ИИ-разбора' })).toHaveAttribute(
      'href',
      '/agreement#summary',
    );
    await expect(fields.panel).not.toContainText(/OpenAI|ModuleAPI/);

    const other = await freshPage(secondBrowser, viewports[4]);
    const otherRead = reply(other, preferencesPath, 'GET');
    const b = await authenticate(other, 'register', 'preferences-b@example.invalid');
    assert.notEqual(b.id, a.id);
    const otherFields = await open(other);
    evidence.reads.otherOwner = await receipt(await otherRead, 200, { subject: b.id, ...defaults });
    await values(otherFields, 'original', false);
    assert.deepEqual(writeRequests, [savedA, savedA]);
    evidence.normalPutCount = writeRequests.length;
    console.error(
      '[preferences] Fresh sessions verified; checking real SQLite fault and recovery at 568x320',
    );
    await second.setViewportSize(viewports.at(-1));

    async function recover(page, fields, key, expected, { moveFocus = false, httpStatus = 200 } = {}) {
      const start = preferenceRequests.length;
      let pendingFocus;
      const response = await checkWhilePending(page, 'GET', async () => {
        await fields.trigger.focus();
        await page.keyboard.press('Tab');
        await expect(fields.retry).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(fields.notice).toHaveText('Загружаем настройки…');
        await expect(fields.notice).toBeFocused();
        await expect(fields.notice).toHaveCSS('outline-style', 'solid');
        pendingFocus = await activeElement(page);
        await expect(fields.retry).toHaveCount(0);
        await values(fields, 'original', false, false);

        if (moveFocus) {
          await page.keyboard.press('Shift+Tab');
          await expect(fields.trigger).toBeFocused();
        }
      });
      const outcome = await receipt(response, httpStatus, expected);
      const failed = httpStatus !== 200;

      if (failed) {
        await expect(fields.panel.getByRole('alert')).toContainText('Не удалось загрузить настройки.');
        await values(fields, 'original', false, false);
      } else {
        await expect(fields.panel.getByRole('alert')).toBeHidden();
        await values(fields, expected.language, expected.autoSummary);
      }

      const methods = preferenceRequests.slice(start);
      assert.deepEqual(methods, ['GET'], `${key}: retry must read once and never replay a write`);
      await expect(failed ? fields.retry : moveFocus ? fields.trigger : fields.language).toBeFocused();
      const focusAfter = await activeElement(page);
      await page.keyboard.press('Tab');
      await expect(failed ? fields.terms : moveFocus ? fields.language : fields.summary).toBeFocused();
      evidence.recoveries[key] = {
        ...outcome,
        methods,
        pendingFocus,
        focusAfter,
        nextTab: await activeElement(page),
      };
    }

    const Database = apiRequire('better-sqlite3');
    const db = new Database(dbPath, { fileMustExist: true, timeout: 1_000 });

    async function withUnavailableTable(check) {
      // The 503s come from Nest against this disposable database, not Playwright.
      db.exec('ALTER TABLE account_report_preferences RENAME TO unavailable_preferences');
      try {
        await check();
      } finally {
        db.exec('ALTER TABLE unavailable_preferences RENAME TO account_report_preferences');
      }
    }

    try {
      await withUnavailableTable(async () => {
        await fields.summary.selectOption('off');
        const failedPut = await checkWhilePending(second, 'PUT', async () => {
          await fields.save.focus();
          await second.keyboard.press('Enter');
          await values(fields, 'ru', false, false);
          await expect(fields.notice).toBeFocused();
        });

        const attempted = { ...savedA, autoSummary: false };
        assert.deepEqual(failedPut.request().postDataJSON(), attempted);
        evidence.writes.push({
          phase: 'sqlite-error',
          method: 'PUT',
          path: preferencesPath,
          request: attempted,
          ...(await receipt(failedPut, 503)),
        });
        const failedSaveMessage = 'Не удалось подтвердить сохранение.';
        await expect(fields.panel.getByRole('alert')).toContainText(failedSaveMessage);
        await values(fields, 'original', false, false);
        await expect(fields.retry).toBeFocused();
        const focusAfter = await activeElement(second);
        await second.keyboard.press('Tab');
        await expect(fields.terms).toBeFocused();
        evidence.writes.at(-1).ui = {
          message: failedSaveMessage,
          language: 'original',
          autoSummary: false,
          disabled: true,
          focusAfter,
          nextTab: await activeElement(second),
        };
        assert.deepEqual(writeRequests, [savedA, savedA, attempted]);
        await recover(second, fields, 'retryStill503', undefined, { httpStatus: 503 });
      });
      await recover(second, fields, 'after503Save', savedA);

      await withUnavailableTable(async () => {
        const [failedGet] = await Promise.all([reply(second, preferencesPath, 'GET'), second.reload()]);
        fields = await open(second);
        const failedReadMessage = 'Не удалось загрузить настройки.';
        await expect(fields.panel.getByRole('alert')).toContainText(failedReadMessage);
        await values(fields, 'original', false, false);
        evidence.reads.unavailable = {
          ...(await receipt(failedGet, 503)),
          ui: { message: failedReadMessage, language: 'original', autoSummary: false, disabled: true },
        };
      });
      await recover(second, fields, 'after503Read', savedA);
      const rows = db
        .prepare('SELECT user_id, language, auto_summary, revision FROM account_report_preferences')
        .all();
      assert.deepEqual(rows, [{ user_id: a.id, language: 'ru', auto_summary: 1, revision }]);
      evidence.preferenceRows = rows.length;
    } finally {
      db.close();
    }

    async function invalidRead(key, body) {
      const url = `${origin}${preferencesPath}`;
      await second.route(
        url,
        (route) =>
          route.fulfill({
            status: 200,
            headers: { 'cache-control': 'no-store' },
            json: body,
          }),
        { times: 1 },
      );
      const [response] = await Promise.all([reply(second, preferencesPath, 'GET'), second.reload()]);
      assert.equal(response.status(), 200);
      fields = await open(second);
      await expect(fields.panel.getByRole('alert')).toContainText('Не удалось загрузить настройки.');
      await values(fields, 'original', false, false);
      evidence.reads[key] = {
        status: 200,
        injected: true,
        language: 'original',
        autoSummary: false,
        disabled: true,
      };
      await recover(second, fields, key, savedA, { moveFocus: key === 'invalidLanguage' });
    }

    console.error('[preferences] Checking invalid HTTP 200 responses and GET-only recovery');
    await invalidRead('invalidLanguage', { ...savedA, language: 'unsupported' });
    await invalidRead('foreignSubject', { ...savedA, subject: b.id });

    console.error('[preferences] Checking keyboard and geometry at eight viewports (four drafts each)');
    for (const viewport of viewports) {
      await second.setViewportSize(viewport);
      await fields.trigger.click();
      fields = await open(second, true);
      for (const mode of modes) {
        try {
          evidence.layout.push(await layout(second, fields, mode));
        } catch (error) {
          evidence.layoutIssues.push({ ...viewport, mode, message: error.message });
        }
      }
    }
    assert.equal(writeRequests.length, 3, 'None of the layout drafts may write');

    console.error('[preferences] Switching owners in the same page and browser context');
    const beforeLogout = preferenceRequests.length;
    const [logout] = await Promise.all([
      reply(second, `${authPath}/logout`, 'POST'),
      second.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click(),
    ]);
    assert.equal(logout.status(), 204);
    await expect(second).toHaveURL(`${origin}/login`);
    await expect(fields.panel).toHaveCount(0);
    assert.equal(preferenceRequests.length, beforeLogout, 'Logging out must not request preferences');
    const switchedRead = await checkWhilePending(second, 'GET', async () => {
      const switched = await authenticate(second, 'login', 'preferences-b@example.invalid');
      assert.equal(switched.id, b.id);
      assert.notEqual(switched.token, b.token);
      await expect(second.getByText('preferences-a@example.invalid', { exact: true })).toHaveCount(0);
      fields = await open(second, true);
      await expect(fields.notice).toHaveText('Загружаем настройки…');
      await values(fields, 'original', false, false);
      await expect(fields.trigger).toBeFocused();
    });
    await values(fields, 'original', false);
    await expect(fields.trigger).toBeFocused();
    evidence.reads.samePageOwnerSwitch = {
      ...(await receipt(switchedRead, 200, { subject: b.id, ...defaults })),
      loading: { language: 'original', autoSummary: false, disabled: true },
      focusAfter: await activeElement(second),
    };
    await expect(
      fields.panel.getByText('Для OpenAI или ModuleAPI отдельно подтвердите согласие в отчёте.', {
        exact: false,
      }),
    ).toHaveCount(0);

    const count = (entries) =>
      entries.reduce((totals, key) => ({ ...totals, [key]: (totals[key] ?? 0) + 1 }), {});
    const realPreferences = upstreamResponses.filter((entry) => entry.includes(` ${preferencesPath} → `));
    evidence.counts = {
      browserProcesses: browsers.length,
      browserPreferences: count(preferenceRequests),
      nestPreferences: count(realPreferences),
      layoutPassed: evidence.layout.length,
      layoutFailed: evidence.layoutIssues.length,
    };
    assert.deepEqual(evidence.counts.browserPreferences, { GET: 13, PUT: 3 });
    assert.deepEqual(evidence.counts.nestPreferences, {
      [`GET ${preferencesPath} → 200`]: 9,
      [`GET ${preferencesPath} → 503`]: 2,
      [`PUT ${preferencesPath} → 200`]: 2,
      [`PUT ${preferencesPath} → 503`]: 1,
    });
    assert.deepEqual(denied, []);
    assert.deepEqual(browserErrors, []);
    assert.equal(existsSync(ledgerPath), false);
    Object.assign(evidence, {
      deniedRequests: denied.length,
      browserErrors: browserErrors.length,
      scanLedgerCreated: false,
    });
  } finally {
    console.error('[preferences] Shutting down isolated test resources');
    try {
      await Promise.all(browsers.map((browser) => browser.close()));
    } finally {
      const closed = web.listening
        ? new Promise((done, fail) => web.close((error) => (error ? fail(error) : done())))
        : undefined;
      web.closeAllConnections();
      try {
        await Promise.all([closed, vite?.close(), stopApi()]);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    }
  }
  assert.equal(existsSync(directory), false);
  const { layout, ...summary } = evidence;
  const result = evidence.layoutIssues.length ? 'FAIL' : 'PASS';
  for (const measurement of layout) {
    console.log(`[preferences] Layout ${JSON.stringify(measurement)}`);
  }
  console.log(JSON.stringify({ result, ...summary, temporaryFilesRemoved: true }, null, 2));

  if (result === 'FAIL') {
    process.exitCode = 1;
  }
}

if (process.argv.includes('--auth-child')) {
  await runAuthModule();
} else {
  await run();
}
