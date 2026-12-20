// Bounded batch acceptance: one account, one normal + at most one own cancellation scan; zero LLM POSTs.
// --start --ack-no-llm --ack-one-scan; then --status UUID / --diagnose UUID.
// Browser/cookies stay in memory until --finish UUID or the absolute 8-minute TTL.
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

export const TOTAL_MS = 480000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const terminal = new Set(['completed', 'partial', 'failed', 'cancelled']);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const socketPath = (id) => {
  assert.ok(UUID.test(id));

  return `tests-e2e/test-results/j-${id}.sock`;
};
export function postAllowedPath(path) {
  return (
    path === '/api/v1/auth/register' ||
    path === SCANS ||
    path === `${SCANS}/images/eligibility` ||
    path === '/api/v1/auth/logout' ||
    new RegExp(`^${SCANS}/${UUID.source.slice(1, -1)}/cancel$`).test(path)
  );
}
export function readAllowedHere(input, ids, missing) {
  if (!fixedUrl(input)) {
    return false;
  }

  const url = new URL(input);

  if (url.pathname === `/scans/${missing}` || url.pathname === `${SCANS}/${missing}`) {
    return !url.search;
  }

  return readAllowed(input, ids);
}
export class JourneyGate extends MutationGate {
  ownCancel = null;
  cancelArmed = false;
  cancelSpent = false;
  logoutArmed = false;
  logoutSpent = false;
  async admit(path, body) {
    assert.ok(this.active() && postAllowedPath(path) && !path.includes('/llm/'), 'POST_DENIED');

    if (path.endsWith('/cancel')) {
      assert.ok(
        this.cancelArmed &&
          !this.cancelSpent &&
          path === `${SCANS}/${this.ownCancel}/cancel` &&
          isDeepStrictEqual(body, {}),
      );
      this.cancelSpent = true;
      this.cancelArmed = false;

      return 'cancel';
    }

    if (path === '/api/v1/auth/logout') {
      assert.ok(this.logoutArmed && !this.logoutSpent && isDeepStrictEqual(body, {}));
      this.logoutSpent = true;
      this.logoutArmed = false;

      return 'logout';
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
  let gate = new JourneyGate(owner, active);
  const packet = () => ({
    ...state,
    accounts: state.accounts,
    launches: state.launches,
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
  async function step(name, action, budgetMs = 45000) {
    state.phase = name;

    if (!active()) {
      setCase(name, 'BLOCKED', { reason: 'SAFETY_STOP' });

      return false;
    }

    try {
      const info = await bound(action(), budgetMs);
      setCase(name, 'PASS', info ?? {});

      return true;
    } catch {
      setCase(name, fatal ? 'BLOCKED' : 'FAIL', { reason: fatal ? 'REQUEST_GUARD' : 'ASSERTION_OR_TIMEOUT' });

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
          assert.ok(approvedRead && ++state.reads <= 900);

          return await route.continue();
        }

        assert.equal(method, 'POST');
        assert.ok(safeMutationRequest(request.url(), headers));
        const body = request.postDataJSON();
        const kind = await gate.admit(url.pathname, body);

        if (kind === 'ignore-eligibility') {
          return await route.abort('blockedbyclient').catch(() => {});
        }

        if (kind === 'eligibility') {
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

        if (kind === 'cancel') {
          assert.equal(state.launches, 2);
          assert.ok(ids.has(gate.ownCancel));
          assert.equal(++state.cancelPosts, 1);
        }

        if (kind === 'scan') {
          assert.ok(state.launches < 2);
          state.launches++;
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
    await context.addInitScript(() => {
      const counts = { storageGet: 0, storageSet: 0, storageRemove: 0, sseOpened: 0, sseClosed: 0 };
      window.__nonAiAudit = counts;
      for (const [method, counter] of [
        ['getItem', 'storageGet'],
        ['setItem', 'storageSet'],
        ['removeItem', 'storageRemove'],
      ]) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (key, ...args) {
          if (this === sessionStorage && String(key).startsWith('scan-target-v1:')) {
            counts[counter]++;
            throw new DOMException('Audit optional target storage unavailable', 'SecurityError');
          }

          return original.call(this, key, ...args);
        };
      }
      const Original = window.EventSource;
      window.EventSource = class extends Original {
        constructor(...args) {
          super(...args);
          counts.sseOpened++;
        }
        close() {
          counts.sseClosed++;

          return super.close();
        }
      };
    });
    page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(15000);
    page.on('pageerror', () => {
      state.pageErrors++;
    });
    const registered = await step('registration', async () => {
      await page.goto(`${ORIGIN}/register`);
      await page.getByLabel('Email', { exact: true }).fill(owner.email);
      await page.getByLabel('Пароль', { exact: true }).fill(owner.password);
      const button = page.getByRole('button', { name: 'Создать аккаунт', exact: true });
      await tabTo(page, button);
      const response = page.waitForResponse(
        (r) => r.url() === `${ORIGIN}/api/v1/auth/register` && r.request().method() === 'POST',
      );
      await page.keyboard.press('Enter');
      assert.equal((await response).status(), 201);
      await expect(page.getByLabel('Язык исходных описаний уязвимостей', { exact: true })).toHaveValue(
        'original',
      );
      state.accounts = 1;

      return { keyboardSubmit: true, automationOff: true };
    });

    if (!registered) {
      return;
    }

    for (const width of [1280, 375]) {
      await step(`list_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${ORIGIN}/scans`);
        await expect(page.getByText('Сканов нет (успешный ответ списка).', { exact: true })).toBeVisible();
        const sample = await layout(page);
        state.observations[`list_${width}`] = sample;
        assert.ok(sample.overflow <= 1);
        const next = page.locator('a[href="/scans/new"]:visible').first();
        await tabTo(page, next);
        await expect(next).toBeFocused();

        return { emptyOwnerList: true, keyboardReachable: true, overflow: sample.overflow };
      });
    }
    gate.targetEnabled = true;
    for (const width of [1280, 375]) {
      await step(`create_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        const next = page.locator('a[href="/scans/new"]:visible').first();
        await tabTo(page, next);
        await page.keyboard.press('Enter');
        const form = page.getByRole('form', { name: 'Параметры скана', exact: true });
        await expect(form).toBeVisible();
        const input = page.getByRole('textbox', { name: 'Canonical reference Docker Hub', exact: true });
        await tabTo(page, input);
        await expect(input).toBeFocused();
        await input.fill('https://not-allowed.invalid/image:tag');
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name: 'Запустить скан', exact: true })).toBeDisabled();
        const sample = await layout(page);
        state.observations[`create_${width}`] = sample;
        assert.ok(sample.overflow <= 1);
        await input.fill('');
        await page.goto(`${ORIGIN}/scans`);

        return {
          labelledInput: true,
          keyboardReachable: true,
          invalidTargetDisabled: true,
          overflow: sample.overflow,
        };
      });
    }
    await step('storage_unavailable_form', async () => {
      await page.goto(`${ORIGIN}/scans/new`);
      const input = page.getByRole('textbox', { name: 'Canonical reference Docker Hub', exact: true });
      await input.fill('invalid');
      await input.fill('');
      await expect(page.getByRole('form', { name: 'Параметры скана', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Запустить скан', exact: true })).toBeDisabled();
      const counts = await page.evaluate(() => window.__nonAiAudit);
      assert.ok(counts.storageGet > 0);

      return {
        getThrowsHandled: true,
        setRemove: 'NOT_VERIFIED_NOT_TRIGGERED',
        noLaunch: state.launches === 0,
      };
    });
    const launched = await step(
      'launch',
      async () => {
        await page.setViewportSize({ width: 1280, height: 900 });
        const after = gate.fence.sequence;
        await page.goto(`${ORIGIN}/scans/new`);
        const form = page.getByRole('form', { name: 'Параметры скана', exact: true });
        await expect(form).toBeVisible();
        await page
          .getByRole('textbox', { name: 'Canonical reference Docker Hub', exact: true })
          .fill(TARGETS[0].reference);
        for (const check of CHECKS) {
          await page.locator(`input[name="checks"][value="${check}"]`).check();
        }
        const stable = await awaitStableUiEligibility(
          gate,
          after,
          () => readLaunchForm(form, TARGETS[0]),
          () => active() && page.url() === `${ORIGIN}/scans/new`,
        );
        assert.ok(
          gate.fence.sequence === stable.sequence && uiLaunchReady(await readLaunchForm(form, TARGETS[0])),
        );
        const consent = page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ });
        await tabTo(page, consent);
        await page.keyboard.press('Space');
        const submit = page.getByRole('button', { name: 'Запустить скан', exact: true });
        await expect(submit).toBeEnabled();
        await tabTo(page, submit);
        assert.ok(uiLaunchReady(await readLaunchForm(form, TARGETS[0]), true));
        gate.arm();
        const receipt = page
          .waitForResponse((r) => r.url() === `${ORIGIN}${SCANS}` && r.request().method() === 'POST', {
            timeout: 90000,
          })
          .catch(() => null);
        await page.keyboard.press('Enter');
        assert.equal((await receipt)?.status(), 202);
        await creation;
        await expect(
          page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true }),
        ).toBeVisible();

        return { oneScan: true, keyboardConsentAndSubmit: true };
      },
      110000,
    );

    if (!launched && !scanId) {
      return;
    }

    await step('active_progress_and_cancel_dialog', async () => {
      const before = await ownStatus();

      if (terminal.has(before.state)) {
        setCase('cancel_dialog', 'NOT_OBSERVED', { reason: 'FAST_TERMINAL' });

        return { terminalAlready: true };
      }

      const group = page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true });
      await expect(group).toContainText('Точное оставшееся время неизвестно.');
      const bar = group.getByRole('progressbar');

      if (await bar.count()) {
        assert.ok(Number(await bar.getAttribute('value')) < 100);
      }

      const cancel = page.getByRole('button', { name: 'Отменить скан', exact: true });
      await tabTo(page, cancel);
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('alertdialog', { name: 'Отменить скан?', exact: true });
      await expect(dialog).toBeVisible();
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab');
        assert.ok(await dialog.evaluate((element) => element.contains(document.activeElement)));
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(cancel).toBeFocused();
      setCase('cancel_dialog', 'PASS', { keyboardTrapAndEscapeRestore: true, cancelPosts: 0 });
      await pause(2300);
      const after = await ownStatus();

      if (!terminal.has(after.state)) {
        await expect(cancel).toBeFocused();
      }

      return {
        activeObserved: true,
        noPremature100: true,
        focusStableWhileActive: !terminal.has(after.state),
      };
    });
    await step('mobile_active_detail', async () => {
      await page.setViewportSize({ width: 375, height: 900 });
      const sample = await layout(page);
      state.observations.mobile_active_detail = sample;
      assert.ok(sample.overflow <= 1);

      return { overflow: sample.overflow };
    });
    state.phase = 'waiting_terminal';
    const until = Date.now() + 180000;
    let final;
    while (active() && Date.now() < until) {
      final = await ownStatus();

      if (terminal.has(final.state)) {
        break;
      }

      await pause(2000);
    }
    assert.ok(final && terminal.has(final.state));
    state.observations.scan = {
      state: final.state,
      checks: final.checks,
      outcomes: Object.fromEntries(CHECKS.map((check) => [check, final.perCheck?.[check]?.outcome ?? null])),
    };
    setCase('scan_terminal', final.state === 'completed' ? 'PASS' : 'FAIL', { state: final.state });
    for (const width of [1280, 375]) {
      await step(`report_reload_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.reload();
        const group = page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true });
        await expect(group).toBeVisible();
        await expect(group).toContainText('Прогресс: 100% — завершение подтверждено сервером.');
        const coverage = page.getByRole('region', { name: 'Проверки', exact: true });
        await expect(coverage).toBeVisible();
        await expect(coverage).toContainText('не гарантию безопасности');
        await expect(page.getByRole('region', { name: 'Результаты Уязвимости', exact: true })).toBeVisible();
        const select = page.getByRole('combobox', { name: 'Строк на странице · Уязвимости', exact: true });

        if (await select.count()) {
          await tabTo(page, select);
          await expect(select).toBeFocused();
        }

        const sample = await layout(page);
        state.observations[`report_${width}`] = sample;
        assert.ok(sample.overflow <= 1);
        const after = await ownStatus();
        assert.deepEqual(after, final);
        await expect(page.getByRole('button', { name: 'Отменить скан', exact: true })).toHaveCount(0);

        return { snapshotPreserved: true, noActiveCancelOnTerminal: true, overflow: sample.overflow };
      });
    }
    await step('report_keyboard_focus_and_draft', async () => {
      const region = page.getByRole('region', { name: 'Пакеты SBOM', exact: true });
      const input = region.getByRole('textbox', { name: 'Имя пакета · SBOM', exact: true });
      await input.fill('unapplied-audit-package');
      const select = region.getByRole('combobox', { name: 'Сортировка · SBOM', exact: true });
      await tabTo(page, select);
      const original = await select.elementHandle();
      const reply = page
        .waitForResponse(
          (r) =>
            new URL(r.url()).pathname === `${SCANS}/${scanId}/sbom` &&
            new URL(r.url()).searchParams.get('sort') === 'name:desc',
          { timeout: 20000 },
        )
        .catch(() => null);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');

      // Preserve focus throughout the query reset; never refocus a remounted control.
      if ((await select.inputValue()) !== 'name:desc') {
        await select.selectOption('name:desc');
      }

      assert.equal((await reply)?.status(), 200);
      await expect(select).toBeFocused();
      assert.ok(await select.evaluate((element, previous) => element === previous, original));
      await expect(input).toHaveValue('unapplied-audit-package');
      await expect(region.getByText('Страница 1', { exact: true })).toBeVisible();

      return {
        sameControl: true,
        focusRetained: true,
        unappliedDraftRetained: true,
        queryResetFirstPage: true,
      };
    });
    await step('list_owns_one_record', async () => {
      await page.goto(`${ORIGIN}/scans`);
      const link = page.locator(`a[href="/scans/${scanId}"]`);
      await expect(link).toHaveCount(1);
      const result = await readJson(SCANS);
      assert.equal(result.status, 200);
      const items = Array.isArray(result.value) ? result.value : (result.value.scans ?? result.value.items);
      assert.ok(Array.isArray(items) && items.length === 1 && items[0].scanId === scanId);
      await tabTo(page, link);
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true }),
      ).toBeVisible();

      return { oneOwnedRecord: true, keyboardOpen: true };
    });
    await step('missing_scan_error', async () => {
      await page.goto(`${ORIGIN}/scans/${missing}`);
      await expect(page.getByRole('alert')).toContainText('Его существование и доступность не подтверждены');
      const result = await readJson(`${SCANS}/${missing}`);
      assert.equal(result.status, 404);
      assert.equal(
        await page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true }).count(),
        0,
      );
      await page.goto(`${ORIGIN}/scans/${scanId}`);
      await expect(
        page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true }),
      ).toBeVisible();

      return { actual404: true, noPreviousReportLeak: true, ownReportRecoverable: true };
    });
    const normalScanId = scanId;
    await step(
      'actual_cancel',
      async () => {
        assert.equal(state.launches, 1);
        gate = new JourneyGate(owner, active);
        gate.accounts = 1;
        gate.permit.used = true;
        gate.targetEnabled = true;
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto(`${ORIGIN}/scans/new`);
        const after = gate.fence.sequence;
        const form = page.getByRole('form', { name: 'Параметры скана', exact: true });
        await expect(form).toBeVisible();
        await page
          .getByRole('textbox', { name: 'Canonical reference Docker Hub', exact: true })
          .fill(TARGETS[0].reference);
        for (const check of CHECKS) {
          await page.locator(`input[name="checks"][value="${check}"]`).check();
        }
        await awaitStableUiEligibility(gate, after, () => readLaunchForm(form, TARGETS[0]), active);
        const consent = page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ });
        await consent.check();
        assert.ok(uiLaunchReady(await readLaunchForm(form, TARGETS[0]), true));
        gate.arm();
        const receipt = page
          .waitForResponse((r) => r.url() === `${ORIGIN}${SCANS}` && r.request().method() === 'POST', {
            timeout: 90000,
          })
          .catch(() => null);
        scanId = undefined;
        await page.getByRole('button', { name: 'Запустить скан', exact: true }).click();
        assert.equal((await receipt)?.status(), 202);
        await creation;
        assert.notEqual(scanId, normalScanId);
        const before = await ownStatus();

        if (terminal.has(before.state)) {
          return { cancellation: 'NOT_VERIFIED', reason: 'FAST_TERMINAL', cancelPosts: 0 };
        }

        const cancel = page.getByRole('button', { name: 'Отменить скан', exact: true });
        await cancel.click();
        const dialog = page.getByRole('alertdialog', { name: 'Отменить скан?', exact: true });
        await expect(dialog).toBeVisible();
        gate.ownCancel = scanId;
        gate.cancelArmed = true;
        const accepted = page
          .waitForResponse(
            (r) => r.url() === `${ORIGIN}${SCANS}/${scanId}/cancel` && r.request().method() === 'POST',
            { timeout: 30000 },
          )
          .catch(() => null);
        await dialog.getByRole('button', { name: 'Подтвердить отмену', exact: true }).click();
        const reply = await accepted;

        if (reply?.status() === 409) {
          return { cancellation: 'NOT_VERIFIED', reason: 'TERMINAL_RACE', cancelPosts: state.cancelPosts };
        }

        assert.ok(reply && [200, 202].includes(reply.status()));
        const until = Date.now() + 30000;
        let current;
        do {
          current = await ownStatus();

          if (current.state === 'cancelled') {
            break;
          }

          await pause(500);
        } while (active() && Date.now() < until);
        assert.equal(current.state, 'cancelled');
        await pause(2000);
        assert.equal(state.cancelPosts, 1);
        const confirmed = await ownStatus();
        assert.equal(confirmed.state, 'cancelled');
        await page.reload();
        await expect(
          page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true }),
        ).toHaveAttribute('data-state', 'cancelled');
        assert.equal(state.cancelPosts, 1);

        return {
          cancellation: 'VERIFIED',
          acceptedHttp: reply.status(),
          authoritativeGET: 'cancelled',
          noAutoPost: true,
          reload: true,
        };
      },
      150000,
    );
    await step('logout_hides_cached_private', async () => {
      await page.goto(`${ORIGIN}/account`);
      await expect(page.getByText(owner.email, { exact: true })).toBeVisible();
      gate.logoutArmed = true;
      const reply = page
        .waitForResponse((r) => r.url() === `${ORIGIN}/api/v1/auth/logout` && r.request().method() === 'POST')
        .catch(() => null);
      await page.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click();
      assert.ok((await reply)?.ok());
      await expect(page.getByText(owner.email, { exact: true })).toHaveCount(0);
      assert.equal((await readJson('/api/v1/auth/me')).status, 401);
      await page.goto(`${ORIGIN}/scans/${normalScanId}`);
      await expect(
        page.getByRole('group', { name: `Ход сканирования ${normalScanId}`, exact: true }),
      ).toHaveCount(0);
      const beforeReads = state.cancelPosts;
      await pause(1000);
      assert.equal(state.cancelPosts, beforeReads);
      const sse = await page.evaluate(() => window.__nonAiAudit);

      return {
        cachedEmailHidden: true,
        privateReportHidden: true,
        server401: true,
        sseClose: sse.sseOpened ? 'OBSERVED_COUNTS_ONLY' : 'NOT_OBSERVABLE_TERMINAL',
      };
    });
  } catch {
    setCase(state.phase, fatal ? 'BLOCKED' : 'FAIL', {
      reason: fatal ? 'REQUEST_GUARD' : 'RUNNER_OR_FLOW_ASSERTION',
    });
  } finally {
    state.finished = true;
    state.phase = 'diagnosis_window';
    setCase('safety', !fatal && state.blocked === 0 && state.pageErrors === 0 ? 'PASS' : 'FAIL', {
      noLlmDispatch: true,
      cancelPosts: state.cancelPosts,
    });
    state.observations.finalDiagnosis = await diagnose();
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
  if (isDeepStrictEqual(args, ['--start', '--ack-no-llm', '--ack-normal-and-own-cancel'])) {
    const id = randomUUID();
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--serve', id], {
      cwd: process.cwd(),
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    console.log(
      JSON.stringify({ session: id, maxMs: TOTAL_MS, starts: 1, maxAccounts: 1, maxScans: 2, llmPosts: 0 }),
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
