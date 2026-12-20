// Post-rollout friendly UX: one bounded native account/scan; all LLM/cancel/logout POSTs denied.
// --start --ack-no-llm --ack-one-scan; then --status UUID / --diagnose UUID.
// Browser/cookies stay only in RAM until --finish UUID or the absolute six-minute TTL.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer, createConnection } from 'node:net';
import { chmod, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  ORIGIN,
  SCANS,
  CHECKS,
  TARGETS,
  BROWSER_ARGS,
  fixedUrl,
  safeReadRequest,
  safeMutationRequest,
  eligibilityReady,
  readLaunchForm,
  uiLaunchReady,
  awaitStableUiEligibility,
  loadContracts,
} from './public-product-live.mjs';
import { MutationGate, readAllowed } from './public-sse-recovery-live.mjs';
import { classifyRunnerFailure, observeRunnerTask } from './non-ai-runner-failure.mjs';
import { compareActiveObservation } from './non-ai-friendly-active-comparison.mjs';

export const TOTAL_MS = 420000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const terminal = new Set(['completed', 'partial', 'failed', 'cancelled']);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const socketPath = (id) => {
  assert.ok(UUID.test(id));

  return `tests-e2e/test-results/p-${id}.sock`;
};
export function postAllowedPath(path) {
  return (
    path === '/api/v1/auth/register' ||
    path === '/api/v1/auth/login' ||
    path === SCANS ||
    path === `${SCANS}/images/eligibility`
  );
}
export function readAllowedHere(input, ids, missing) {
  if (!fixedUrl(input)) {
    return false;
  }

  const url = new URL(input);

  if (['/login', '/demo/scans', `/audit-not-found-${missing}`].includes(url.pathname)) {
    return !url.search;
  }

  if (url.pathname === `/scans/${missing}` || url.pathname === `${SCANS}/${missing}`) {
    return !url.search;
  }

  return readAllowed(input, ids);
}
export class JourneyGate extends MutationGate {
  logins = 0;
  constructor(owner, active) {
    super(owner, active);
    this.ownCredentials = owner;
  }
  async admit(path, body) {
    assert.ok(postAllowedPath(path), 'POST_DENIED'); // LLM, preferences, logout, cancel and all unknown routes fail before permits.

    if (path === '/api/v1/auth/login') {
      assert.ok(
        this.active() &&
          this.accounts === 1 &&
          this.logins === 0 &&
          isDeepStrictEqual(body, this.ownCredentials),
      );
      this.logins++;

      return 'login';
    }

    return super.admit(path, body);
  }
}
async function bound(promise, ms = 15000) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('BOUNDED_TIMEOUT')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function tabTo(page, locator, limit = 100) {
  for (let step = 0; step < limit; step++) {
    if (await locator.evaluate((element) => element === document.activeElement)) {
      return step;
    }

    await page.keyboard.press('Tab');
  }
  throw new Error('KEYBOARD_UNREACHABLE');
}
async function layout(page) {
  return page.evaluate(() => {
    const width = innerWidth;
    const overflow = document.documentElement.scrollWidth - width;
    const offenders =
      overflow > 1
        ? [...document.querySelectorAll('main *')]
            .filter((element) => {
              const r = element.getBoundingClientRect();
              const s = getComputedStyle(element);

              return r.width > 0 && r.right > width + 1 && s.display !== 'none' && s.visibility !== 'hidden';
            })
            .slice(0, 5)
            .map((element) => {
              const r = element.getBoundingClientRect();

              return {
                tag: element.tagName,
                classes: [...element.classList].filter((v) => /^[a-zA-Z0-9_-]{1,60}$/.test(v)).slice(0, 3),
                left: Math.round(r.left),
                right: Math.round(r.right),
                width: Math.round(r.width),
              };
            })
        : [];

    return { viewport: width, overflow, offenders };
  });
}

async function serve(id) {
  process.umask(0o077);
  const path = socketPath(id);
  try {
    await access(path);
    throw new Error('ATTEMPT_EXISTS');
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
  const started = Date.now(),
    missing = randomUUID(),
    ids = new Set();
  const state = {
    attempt: id,
    phase: 'starting',
    finished: false,
    accounts: 0,
    launches: 0,
    cancelPosts: 0,
    llmPostsDispatched: 0,
    blocked: 0,
    pageErrors: 0,
    reads: 0,
    http: {
      apiGET: 0,
      assetGET: 0,
      llmGET: 0,
      sseGET: 0,
      registerPOST: 0,
      loginPOST: 0,
      eligibilityPOST: 0,
      scanPOST: 0,
    },
    cases: {},
    observations: {},
    browserClosed: false,
  };
  let browser,
    browserServer,
    context,
    page,
    scanId,
    stopped = false,
    fatal = false,
    decoder,
    creation = Promise.resolve(),
    busyDiagnosis = false;
  const active = () => !stopped && !fatal && Date.now() - started < TOTAL_MS - 5000;
  const owner = { email: `journey-${id}@example.invalid`, password: randomBytes(40).toString('base64url') };
  const gate = new JourneyGate(owner, active);
  const packet = () => ({
    ...state,
    accounts: gate.accounts,
    launches: gate.launches,
    remainingMs: Math.max(0, TOTAL_MS - (Date.now() - started)),
    ownSessionInMemory: !!context && !stopped,
    syntheticResponses: false,
    credentialsPersisted: false,
    screenshots: false,
    lifecycleOperations: 0,
  });
  const setCase = (name, status, extra = {}) => {
    state.cases[name] = { status, ...extra };
  };
  const recordAsyncFailure = (diagnostic) => {
    fatal = true;
    state.observations.asyncFailure = diagnostic;
  };
  async function step(name, action, budgetMs = 30000) {
    state.phase = name;

    if (!active()) {
      setCase(name, 'BLOCKED', { reason: 'SAFETY_STOP' });

      return false;
    }

    try {
      const info = await bound(action(), budgetMs);
      setCase(name, 'PASS', info ?? {});

      return true;
    } catch (error) {
      setCase(name, fatal ? 'BLOCKED' : 'FAIL', {
        reason: fatal ? 'REQUEST_GUARD' : 'ASSERTION_OR_TIMEOUT',
        diagnostic: classifyRunnerFailure(error, 'unhandled'),
      });

      return false;
    }
  }

  async function readJson(pathname) {
    assert.ok(active());

    return page.evaluate(async (pathname) => {
      const response = await fetch(pathname, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      const bytes = await response.arrayBuffer();

      if (bytes.byteLength > 4 * 1024 * 1024) {
        throw new Error('BODY_LIMIT');
      }

      return {
        status: response.status,
        value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
      };
    }, pathname);
  }

  async function ownStatus() {
    assert.ok(scanId && ids.has(scanId));
    const result = await readJson(`${SCANS}/${scanId}`);
    assert.equal(result.status, 200);
    const value = decoder.parseCurrentStatus(result.value);
    assert.equal(value.scanId, scanId);

    return value;
  }

  async function diagnose() {
    if (!page || stopped || busyDiagnosis) {
      return { available: false };
    }

    busyDiagnosis = true;
    try {
      const result = {
        available: true,
        layout: await layout(page),
        formCount: await page.getByRole('form', { name: 'Параметры скана', exact: true }).count(),
        alerts: await page.getByRole('alert').count(),
      };

      if (scanId && active()) {
        const value = await ownStatus();
        result.ownScan = {
          state: value.state,
          checks: value.checks,
          outcomes: Object.fromEntries(
            CHECKS.map((check) => [check, value.perCheck?.[check]?.outcome ?? null]),
          ),
        };
      }

      return result;
    } catch {
      return { available: false, reason: 'GET_OR_DOM_FAILED' };
    } finally {
      busyDiagnosis = false;
    }
  }

  let closing;
  async function close() {
    return (closing ??= (async () => {
      stopped = true;
      clearTimeout(deadline);
      try {
        await bound(browserServer?.close() ?? Promise.resolve(), 6000);
        state.browserClosed = !browser || !browser.isConnected();
      } catch {
        browserServer?.process()?.kill('SIGKILL');
        state.browserClosed = true;
      }
      ipc.close();
      setTimeout(() => process.exit(0), 100).unref();
    })());
  }

  const ipc = createServer((socket) => {
    let body = '';
    socket.on('data', (chunk) => {
      body += chunk.toString();

      if (body.length > 128) {
        return socket.destroy();
      }

      if (!body.includes('\n')) {
        return;
      }

      const command = body.trim();
      body = '';

      if (command === 'status') {
        socket.end(JSON.stringify(packet()) + '\n');
      } else if (command === 'diagnose') {
        void observeRunnerTask(
          diagnose().then((result) => {
            if (!socket.destroyed && !socket.writableEnded) {
              socket.end(JSON.stringify(result) + '\n');
            }
          }),
          'ipc-diagnose',
          recordAsyncFailure,
        );
      } else if (command === 'finish') {
        socket.end(JSON.stringify({ closing: true }) + '\n');
        void observeRunnerTask(close(), 'ipc-finish', recordAsyncFailure);
      } else {
        socket.end('{"denied":true}\n');
      }
    });
    socket.on('error', () => {});
  });
  await new Promise((resolve, reject) => {
    ipc.once('error', reject);
    ipc.listen(path, resolve);
  });
  await chmod(path, 0o600);
  const deadline = setTimeout(() => {
    state.phase = 'expired';
    void observeRunnerTask(close(), 'deadline-close', recordAsyncFailure);
  }, TOTAL_MS);
  process.on('unhandledRejection', (error) => {
    state.observations.unhandled = true;
    recordAsyncFailure(classifyRunnerFailure(error, 'unhandled'));
  });
  try {
    assert.ok(
      ![
        'DEBUG',
        'PWDEBUG',
        'NODE_DEBUG',
        'NODE_OPTIONS',
        'NODE_PATH',
        'PLAYWRIGHT_TRACE_DIR',
        'PLAYWRIGHT_BROWSERS_PATH',
      ].some((key) => process.env[key]),
    );
    const { chromium, expect } = await import('@playwright/test');
    ({ decoder } = await loadContracts());
    const env = Object.fromEntries(
      ['PATH', 'HOME', 'TMPDIR', 'LANG', 'TZ', 'SystemRoot']
        .filter((key) => process.env[key] !== undefined)
        .map((key) => [key, process.env[key]]),
    );
    browserServer = await chromium.launchServer({
      headless: true,
      timeout: 20000,
      env,
      args: [...BROWSER_ARGS],
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
    });
    browser = await chromium.connect(browserServer.wsEndpoint());
    context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      let approvedRead = false;
      const deny = async () => {
        state.blocked++;
        fatal = true;
        await route.abort('blockedbyclient').catch(() => {});
      };
      try {
        if (!fixedUrl(request.url())) {
          return await deny();
        }

        const url = new URL(request.url()),
          method = request.method();

        if (method === 'POST' && url.pathname.includes('/llm/')) {
          return await deny();
        }

        if (!active()) {
          return await route.abort();
        }

        const headers = await request.allHeaders();

        if (method === 'GET') {
          if (gate.launches && !scanId && !readAllowedHere(request.url(), ids, missing)) {
            await bound(creation, 10000);
          }

          approvedRead =
            safeReadRequest(request.url(), headers) && readAllowedHere(request.url(), ids, missing);
          assert.ok(approvedRead && ++state.reads <= 600);
          state.http[url.pathname.startsWith('/api/') ? 'apiGET' : 'assetGET']++;

          if (url.pathname.includes('/llm/')) {
            state.http.llmGET++;
          }

          if (url.pathname.endsWith('/events')) {
            state.http.sseGET++;
          }

          return await route.continue();
        }

        assert.equal(method, 'POST');
        assert.ok(safeMutationRequest(request.url(), headers));
        const body = request.postDataJSON();
        const kind = await gate.admit(url.pathname, body);

        if (kind === 'ignore-eligibility') {
          return await route.abort('blockedbyclient').catch(() => {});
        }

        if (kind === 'register') {
          state.http.registerPOST++;
        }

        if (kind === 'login') {
          state.http.loginPOST++;
        }

        if (kind === 'eligibility') {
          state.http.eligibilityPOST++;
          approvedRead = true;
          const sequence = gate.fence.start();
          gate.eligibilityPending = (async () => {
            await route.continue();
            const response = await request.response();
            assert.ok(response);
            const value = await response.json();

            if (active() && response.status() === 200) {
              gate.fence.accept(sequence, body, value, TARGETS[0]);
            }

            if (sequence === gate.fence.sequence) {
              gate.eligibilityResult = {
                sequence,
                httpStatus: response.status(),
                refused:
                  isDeepStrictEqual(body.checks, CHECKS) &&
                  (response.status() !== 200 || !eligibilityReady(value, TARGETS[0])),
              };
            }
          })();

          return await gate.eligibilityPending;
        }

        if (kind === 'scan') {
          assert.equal(state.http.scanPOST++, 0);
          creation = (async () => {
            await route.continue();
            const response = await request.response();
            assert.equal(response?.status(), 202);
            const value = await response.json();
            assert.ok(UUID.test(value.scanId));
            scanId = value.scanId;
            ids.add(scanId);
          })();

          return await creation;
        }

        await route.continue();
      } catch {
        if (approvedRead && request.failure()?.errorText === 'net::ERR_ABORTED') {
          await route.abort().catch(() => {});
        } else {
          await deny();
        }
      }
    });
    context.on('response', (response) => {
      if (!fixedUrl(response.url()) || (response.status() >= 300 && response.status() < 400)) {
        fatal = true;
        state.blocked++;
      }
    });
    await context.routeWebSocket('**/*', (socket) => {
      fatal = true;
      state.blocked++;
      socket.close();
    });
    page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.setDefaultNavigationTimeout(15000);
    page.on('pageerror', () => {
      state.pageErrors++;
    });
    for (const width of [375, 1280]) {
      await step(`public_landing_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${ORIGIN}/`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const info = await page.evaluate(() => ({
          title: document.title,
          lang: document.documentElement.lang,
          mains: document.querySelectorAll('main').length,
          footerElement: document.querySelectorAll('footer,[role="contentinfo"]').length,
          footerPresent: !!document.querySelector('.home__footer'),
          legalOrContactLinks: [...document.querySelectorAll('a')].filter((a) =>
            /privacy|terms|mailto:|контакт|поддержк|конфиденциаль|условия использован/i.test(
              (a.getAttribute('href') ?? '') + ' ' + a.textContent,
            ),
          ).length,
          skipLink: [...document.querySelectorAll('a')].some((a) =>
            /перейти к содерж|пропустить навиг|skip.*content/i.test(a.textContent ?? ''),
          ),
          brokenAnchorCount: [...document.querySelectorAll('a[href^="#"]')].filter(
            (a) => !document.getElementById(a.getAttribute('href').slice(1)),
          ).length,
          claimsBrowserScanUnavailable: document.body.innerText.includes(
            'Настоящий запуск скана из браузера сейчас недоступен',
          ),
          claimsAlpineSecretOnly: document.body.innerText.includes(
            'реальный запуск Alpine/secret доступен только',
          ),
        }));
        const demo = page.getByRole('link', { name: 'Смотреть демо', exact: true });
        await tabTo(page, demo);
        await expect(demo).toBeFocused();
        const focus = await demo.evaluate((el) => ({
          outline: getComputedStyle(el).outlineStyle,
          shadow: getComputedStyle(el).boxShadow !== 'none',
        }));
        const bounds = await layout(page);
        await page.locator('.home__footer').scrollIntoViewIfNeeded();
        await page.getByRole('link', { name: 'Наверх ↑', exact: true }).click();

        return { ...info, focus, overflow: bounds.overflow };
      });
      for (const mode of ['login', 'register']) {
        await step(`${mode}_validation_${width}`, async () => {
          await page.goto(`${ORIGIN}/${mode}`);
          const email = page.getByLabel('Email', { exact: true }),
            password = page.getByLabel('Пароль', { exact: true });
          await tabTo(page, email);
          await expect(email).toBeFocused();
          await email.fill('not-an-email');
          await password.fill('synthetic-long-password');
          const invalid = await email.evaluate((el) => !el.validity.valid && el.validity.typeMismatch);
          assert.ok(invalid);
          const postsBefore = state.http.registerPOST + state.http.loginPOST;
          await page
            .getByRole('button', { name: mode === 'register' ? 'Создать аккаунт' : 'Войти', exact: true })
            .click();
          assert.equal(state.http.registerPOST + state.http.loginPOST, postsBefore);
          await email.fill('validation-only@example.invalid');
          await password.fill('');
          await password.pressSequentially('short');
          const shortPasswordRejected = await password.evaluate(
            (el) => !el.validity.valid && el.validity.tooShort,
          );
          const bounds = await layout(page);

          return {
            invalidEmailBlockedWithoutPOST: true,
            shortPasswordRejected,
            inlineAlerts: await page.getByRole('alert').count(),
            recoveryLink: await page.getByRole('link', { name: /забыли|восстановить|сбросить/i }).count(),
            overflow: bounds.overflow,
          };
        });
      }
    }
    await step('public_demo_navigation', async () => {
      await page.goto(`${ORIGIN}/`);
      await page.getByRole('link', { name: 'Смотреть демо', exact: true }).click();
      await expect(page).toHaveURL(`${ORIGIN}/demo/scans`);

      return {
        publicDemoReachable: true,
        apiMutations: state.http.registerPOST + state.http.loginPOST + state.http.scanPOST,
      };
    });
    await step('unknown_public_route', async () => {
      await page.goto(`${ORIGIN}/audit-not-found-${missing}`);
      await expect(page).toHaveURL(`${ORIGIN}/scans`);

      return {
        redirectedToScansInsteadOfNotFound: true,
        explicit404Heading: await page.getByRole('heading', { name: /404|не найдена/i }).count(),
      };
    });
    const registered = await step('registration', async () => {
      await page.goto(`${ORIGIN}/register`);
      await page.getByLabel('Email', { exact: true }).fill(owner.email);
      await page.getByLabel('Пароль', { exact: true }).fill(owner.password);
      const receipt = page
        .waitForResponse(
          (r) => r.url() === `${ORIGIN}/api/v1/auth/register` && r.request().method() === 'POST',
          { timeout: 20000 },
        )
        .catch(() => null);
      await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
      assert.equal((await receipt)?.status(), 201);
      await expect(page.getByLabel('Язык исходных описаний уязвимостей', { exact: true })).toHaveValue(
        'original',
      );

      return { http201: true, freshContextNoAutomationConsent: true };
    });

    if (!registered) {
      return;
    }

    for (const width of [375, 1280]) {
      await step(`own_account_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${ORIGIN}/account`);
        await expect(page.getByRole('heading', { name: 'Вы вошли', exact: true })).toBeVisible();
        await expect(page.getByLabel('ИИ-разбор', { exact: true })).toHaveValue('off');

        return {
          ownAccountVisible: true,
          automationOff: true,
          technicalAccountIDPrompt: await page.getByText(/ID аккаунта для разрешения доступа/).count(),
          overflow: (await layout(page)).overflow,
        };
      });
    }
    await step('own_login', async () => {
      await page.goto(`${ORIGIN}/login`);
      await page.getByLabel('Email', { exact: true }).fill(owner.email);
      await page.getByLabel('Пароль', { exact: true }).fill(owner.password);
      const receipt = page
        .waitForResponse(
          (r) => r.url() === `${ORIGIN}/api/v1/auth/login` && r.request().method() === 'POST',
          { timeout: 20000 },
        )
        .catch(() => null);
      await page.getByRole('button', { name: 'Войти', exact: true }).click();
      assert.equal((await receipt)?.status(), 200);
      await expect(page.getByRole('heading', { name: 'Вы вошли', exact: true })).toBeVisible();

      return { ownLogin200: true };
    });
    for (const width of [375, 1280]) {
      await step(`own_empty_scans_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${ORIGIN}/scans`);
        await expect(
          page.getByText(
            'Проверок пока нет. Нажмите «Новая проверка», выберите образ и получите первый отчёт.',
            { exact: true },
          ),
        ).toBeVisible();
        const link = page.locator('a[href="/scans/new"]:visible').first();
        await tabTo(page, link);
        await expect(link).toBeFocused();

        return { ownEmptyList: true, createKeyboardReachable: true, overflow: (await layout(page)).overflow };
      });
    }
    gate.targetEnabled = true;
    for (const width of [375, 1280]) {
      await step(`create_invalid_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${ORIGIN}/scans/new`);
        const input = page.getByRole('textbox', { name: 'Адрес образа в Docker Hub', exact: true });
        await input.fill('https://not-allowed.invalid/image:tag');
        await input.press('Tab');
        await expect(page.getByRole('button', { name: 'Запустить проверку', exact: true })).toBeDisabled();
        const bounds = await layout(page);
        await input.fill('');

        return {
          unsafeTargetDisabled: true,
          noScanPOST: state.http.scanPOST === 0,
          overflow: bounds.overflow,
        };
      });
    }
    const launched = await step(
      'one_scan_launch',
      async () => {
        await page.goto(`${ORIGIN}/scans/new`);
        const form = page.getByRole('form', { name: 'Параметры скана', exact: true });
        await expect(form).toBeVisible();
        const after = gate.fence.sequence;
        await page
          .getByRole('textbox', { name: 'Адрес образа в Docker Hub', exact: true })
          .fill(TARGETS[0].reference);
        for (const check of CHECKS) {
          await page.locator(`input[name="checks"][value="${check}"]`).check();
        }
        await awaitStableUiEligibility(gate, after, () => readLaunchForm(form, TARGETS[0]), active);
        const consent = page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ });
        await tabTo(page, consent);
        await page.keyboard.press('Space');
        assert.ok(uiLaunchReady(await readLaunchForm(form, TARGETS[0]), true));
        gate.arm();
        const receipt = page
          .waitForResponse((r) => r.url() === `${ORIGIN}${SCANS}` && r.request().method() === 'POST', {
            timeout: 90000,
          })
          .catch(() => null);
        await page.getByRole('button', { name: 'Запустить проверку', exact: true }).click();
        assert.equal((await receipt)?.status(), 202);
        await creation;
        await expect(page).toHaveURL(`${ORIGIN}/scans/${scanId}`);
        await expect(page.locator('.scan-report-overview')).toBeVisible();

        return { receipt202: true, oneScan: true, freshEligibilityAndConsent: true };
      },
      120000,
    );

    // Never rearm/recreate after a selector, receipt or network failure.
    if (!launched && !scanId) {
      return;
    }

    const group = () => page.locator('.scan-progress-panel');
    const labels = ['Поиск секретов', 'Состав пакетов (SBOM)', 'Уязвимости', 'Конфигурация образа'];
    state.phase = 'waiting_terminal';
    let final,
      activeSamples = 0,
      resolvedObserved = 0,
      pendingDomAt = null;
    const until = Date.now() + 180000;
    while (active() && Date.now() < until) {
      const before = await ownStatus();

      if (terminal.has(before.state)) {
        final = before;
        break;
      }

      const dom = await group().evaluate((element) => ({
        state: element.getAttribute('data-state'),
        value: element.querySelector('progress')?.getAttribute('value') ?? null,
        hasBar: !!element.querySelector('progress'),
        fabricatedPercent: /≈\d+%|Выполнено: \d+(?:\.\d+)?%|100%/.test(element.textContent ?? ''),
        checks: [...element.querySelectorAll('.scan-progress-panel__check')].map((item) => ({
          label: item.querySelector('span')?.textContent,
          outcome: item.getAttribute('data-outcome'),
        })),
      }));
      const after = await ownStatus();
      const observation = compareActiveObservation(
        before,
        dom,
        after,
        CHECKS,
        labels,
        pendingDomAt === null ? 0 : Date.now() - pendingDomAt,
      );
      state.observations.activeComparison = observation;

      if (observation.kind === 'invalid') {
        assert.fail(observation.reason);
      }

      if (observation.kind === 'retry') {
        pendingDomAt = observation.reason === 'awaiting-ui-poll' ? (pendingDomAt ?? Date.now()) : null;
      } else {
        pendingDomAt = null;
        state.observations.activeAttempt = {
          serverState: before.state,
          domState: dom.state,
          wirePercentUnknown: before.percent === null,
          domIndeterminate: dom.value === null,
          barPresent: dom.hasBar,
          fabricatedPercent: dom.fabricatedPercent,
          requestedChecksMatch: isDeepStrictEqual(before.checks, CHECKS),
          displayedChecksMatch: isDeepStrictEqual(
            dom.checks.map((item) => item.label),
            labels,
          ),
        };

        activeSamples++;
        resolvedObserved = Math.max(resolvedObserved, before.progress?.resolvedChecks ?? 0);
      }

      if (terminal.has(after.state)) {
        final = after;
        break;
      }

      await pause(1500);
    }
    setCase('active_honest_progress', activeSamples ? 'PASS' : 'NOT_OBSERVED', {
      stableSamples: activeSamples,
      resolvedObserved,
      reason: activeSamples ? 'NATIVE_UNKNOWN_PERCENT_REAL_OUTCOMES' : 'NO_STABLE_ACTIVE_SNAPSHOT',
    });
    assert.ok(final && terminal.has(final.state), 'TERMINAL_DEADLINE');
    state.observations.terminal = {
      state: final.state,
      outcomes: Object.fromEntries(CHECKS.map((check) => [check, final.perCheck?.[check]?.outcome ?? null])),
    };
    const allChecksChecked = CHECKS.every((check) => final.perCheck?.[check]?.outcome === 'checked');
    setCase('normal_completed', final.state === 'completed' && allChecksChecked ? 'PASS' : 'FAIL', {
      state: final.state,
      allChecksChecked,
    });

    if (final.state !== 'completed') {
      return;
    }

    const counts = {
      vuln: final.perCheck?.vuln?.findingCount ?? null,
      secret: final.perCheck?.secret?.findingCount ?? null,
      config: final.perCheck?.config?.findingCount ?? null,
      sbom: final.perCheck?.sbom?.componentCount ?? null,
    };
    state.observations.publishedCounts = counts;
    const expectedCounts = [counts.vuln, counts.secret, counts.config, counts.sbom];
    const terminalSummary = () => page.getByText('Подробности · ход завершённой проверки', { exact: true });
    for (const width of [375, 1280]) {
      await step(`saved_report_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.reload();
        const overview = page.locator('.scan-report-overview');
        await expect(overview).toBeVisible();
        await expect(terminalSummary().locator('..')).not.toHaveAttribute('open');
        await page.evaluate(() => window.scrollTo(0, 0));
        const sample = await overview.evaluate((element) => {
          const heading = element.querySelector('h3').getBoundingClientRect(),
            cells = element.querySelector('dl').getBoundingClientRect();

          return {
            headingTop: Math.round(heading.top),
            countsTop: Math.round(cells.top),
            countsBottom: Math.round(cells.bottom),
            height: innerHeight,
            counts: [...element.querySelectorAll('dl > div')].map((item) => {
              const number = item.querySelector('dd strong')?.textContent;

              return number === undefined ? null : Number(number);
            }),
          };
        });
        const bounds = await layout(page);
        assert.ok(sample.headingTop >= 0 && sample.headingTop < 900 && sample.countsBottom <= 900);
        assert.ok(bounds.overflow <= 1);
        assert.deepEqual(sample.counts, expectedCounts);
        await terminalSummary().click();
        await expect(group()).toContainText('100% — проверка завершена.');
        await expect(group()).toHaveAttribute('data-state', 'completed');
        await terminalSummary().click();
        await expect(terminalSummary().locator('..')).not.toHaveAttribute('open');
        assert.deepEqual(await ownStatus(), final);

        return {
          ...sample,
          overflow: bounds.overflow,
          reloadSnapshotStable: true,
          terminal100OnlyInClosedByDefaultDetails: true,
        };
      });
    }
    await step('finding_why_action_and_source_versions', async () => {
      state.observations.sourceStage = 'http';
      const result = await readJson(`${SCANS}/${scanId}/vuln?view=report-v1&limit=25&sort=severity%3Adesc`);
      assert.equal(result.status, 200);
      state.observations.sourceStage = 'decode-report';
      const report = decoder.parseCurrentVuln(result.value, {
        view: 'report-v1',
        limit: 25,
        sort: 'severity:desc',
        severity: null,
      });
      assert.equal(report.outcome, 'checked');

      if (!report.findings.length) {
        return { finding: 'NOT_OBSERVED_NO_FINDINGS', whyAction: 'NOT_OBSERVED' };
      }

      state.observations.sourceStage = 'visible-card';
      const finding = report.findings[0],
        row = page.locator('.scan-vuln-row').first();
      await expect(row).toBeVisible();
      await expect(row.locator('.scan-vuln-row__headline')).toContainText(finding.packageName);
      await expect(row.getByText(/Почему важно\./)).toBeVisible();
      await expect(row.getByText(/Что сделать\./)).toBeVisible();
      await expect(
        row
          .locator('.scan-vuln-row__facts > div')
          .filter({ has: page.getByText('Установлено', { exact: true }) })
          .locator('dd'),
      ).toHaveText(finding.installedVersion);
      await expect(
        row
          .locator('.scan-vuln-row__facts > div')
          .filter({ has: page.getByText('Исправленная версия по отчёту', { exact: true }) })
          .locator('dd'),
      ).toHaveText(finding.fixedVersion ?? 'источник не указал');
      await expect(row.locator('details[open]')).toHaveCount(0);
      await row.locator(':scope > details > summary').click();
      await expect(row.getByText(`CVE ID: ${finding.cveId}`, { exact: true })).toBeVisible();
      state.observations.sourceStage = 'source-assessments';
      let assessments = 0;
      for (const assessment of finding.advisory?.assessments ?? []) {
        const source = row
          .getByLabel(`Источник ${assessment.source}`, { exact: true })
          .filter({ hasText: assessment.provenanceRef });
        await expect(source).toBeVisible();

        if (assessment.fixedVersion !== null) {
          await expect(source).toContainText(`исправление источника: ${assessment.fixedVersion}`);
        }

        assessments++;
      }
      await row.locator(':scope > details > summary').click();

      return {
        visibleWhyAndAction: true,
        installedAndReportedFixMatchServer: true,
        sourceAssessmentsCompared: assessments,
        rawSourceOnlyAfterDisclosure: true,
      };
    });
    for (const width of [375, 1280]) {
      await step(`own_populated_list_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${ORIGIN}/scans`);
        const link = page.locator(`a[href="/scans/${scanId}"]`);
        await expect(link).toHaveCount(1);
        await tabTo(page, link);
        await page.keyboard.press('Enter');
        await expect(page.locator('.scan-report-overview')).toBeVisible();

        return { ownRecordKeyboardOpen: true, overflow: (await layout(page)).overflow };
      });
    }
    await step('own_missing_report_error', async () => {
      await page.goto(`${ORIGIN}/scans/${missing}`);
      await expect(page.getByRole('alert')).toContainText('Его существование и доступность не подтверждены');
      assert.equal((await readJson(`${SCANS}/${missing}`)).status, 404);
      await expect(page.locator('.scan-report-overview')).toHaveCount(0);

      return {
        sanitized404: true,
        noPreviousReportLeak: true,
        homeOrListEscape: (await page.locator('a[href="/scans"]').count()) > 0,
      };
    });
    setCase('cancel', 'NOT_RUN', { reason: 'ONE_NORMAL_SCAN_RESERVED_FOR_COMPLETED_RELOAD_NO_SECOND_SCAN' });
  } catch (error) {
    setCase(state.phase, fatal ? 'BLOCKED' : 'FAIL', {
      reason: fatal ? 'REQUEST_GUARD' : 'RUNNER_OR_FLOW_ASSERTION',
      diagnostic: classifyRunnerFailure(error, 'unhandled'),
    });
  } finally {
    state.finished = true;
    state.phase = 'diagnosis_window';
    setCase('safety', !fatal && state.blocked === 0 && state.pageErrors === 0 ? 'PASS' : 'FAIL', {
      noLlmDispatch: true,
      noCancelDispatch: true,
    });
    state.observations.finalState = { ownSessionInMemory: true, extraGETDiagnosisNotDispatched: true };
    // No cookies, passwords, raw responses, DOM dumps, findings, HAR, trace or screenshots are persisted/output.
  }
}

async function control(id, command) {
  return new Promise((resolve, reject) => {
    const client = createConnection(socketPath(id));
    let value = '';
    client.setTimeout(15000, () => {
      client.destroy();
      reject(new Error('CONTROL_TIMEOUT'));
    });
    client.on('connect', () => client.write(command + '\n'));
    client.on('data', (bytes) => {
      value += bytes;

      if (value.length > 100000) {
        client.destroy();
      }
    });
    client.on('end', () => {
      try {
        resolve(JSON.parse(value));
      } catch {
        reject(new Error('CONTROL_INVALID'));
      }
    });
    client.on('error', reject);
  });
}

async function main(args) {
  if (isDeepStrictEqual(args, ['--start', '--ack-no-llm', '--ack-one-scan'])) {
    const id = randomUUID();
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--serve', id], {
      cwd: process.cwd(),
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    console.log(
      JSON.stringify({ session: id, maxMs: TOTAL_MS, starts: 1, maxAccounts: 1, maxScans: 1, llmPosts: 0 }),
    );

    return;
  }

  if (args.length === 2 && UUID.test(args[1])) {
    if (args[0] === '--serve') {
      return serve(args[1]);
    }

    const action = { '--status': 'status', '--diagnose': 'diagnose', '--finish': 'finish' }[args[0]];
    assert.ok(action);
    console.log(JSON.stringify(await control(args[1], action), null, 2));

    return;
  }

  throw new Error('INVALID_ARGUMENTS');
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === fileURLToPath(new URL(process.argv[1], 'file://' + process.cwd() + '/'))
) {
  main(process.argv.slice(2)).catch(() => {
    console.log('{"status":"BLOCKED","reason":"RUNNER_PREFLIGHT_OR_CONTROL"}');
    process.exitCode = 1;
  });
}
