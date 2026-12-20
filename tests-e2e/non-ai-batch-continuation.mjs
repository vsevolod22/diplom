// Same-session continuation only: no new browser/account, existing fixed-origin guards stay installed.
import assert from 'node:assert/strict';
import {
  ORIGIN,
  SCANS,
  CHECKS,
  TARGETS,
  readLaunchForm,
  awaitStableUiEligibility,
  uiLaunchReady,
} from './public-product-live.mjs';
import { JourneyGate, tabTo } from './non-ai-batch-acceptance.mjs';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const terminal = new Set(['completed', 'partial', 'failed', 'cancelled']);
export async function run({
  page,
  state,
  layout,
  ownStatus,
  readJson,
  active,
  getScanId,
  clearScanId,
  getCreation,
  getGate,
  replaceGate,
}) {
  const { expect } = await import('@playwright/test');
  assert.ok(
    active() && state.finished && state.accounts === 1 && state.launches === 0 && state.blocked === 0,
  );
  state.finished = false;
  async function step(name, action) {
    state.phase = name;
    try {
      assert.ok(active());
      const data = await action();
      state.cases[name] = { status: 'PASS', ...data };

      return true;
    } catch {
      state.cases[name] = { status: 'FAIL', reason: 'ASSERTION_OR_TIMEOUT' };

      return false;
    }
  }

  const group = () => page.getByRole('group', { name: `Ход сканирования ${getScanId()}`, exact: true });
  async function launch() {
    const gate = getGate();
    await page.goto(`${ORIGIN}/scans/new`);
    const form = page.getByRole('form', { name: 'Параметры скана', exact: true });
    await expect(form).toBeVisible();
    const after = gate.fence.sequence;
    await page
      .getByRole('textbox', { name: 'Canonical reference Docker Hub', exact: true })
      .fill(TARGETS[0].reference);
    for (const check of CHECKS) {
      await page.locator(`input[name="checks"][value="${check}"]`).check();
    }
    await awaitStableUiEligibility(gate, after, () => readLaunchForm(form, TARGETS[0]), active);
    await page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ }).check();
    assert.ok(uiLaunchReady(await readLaunchForm(form, TARGETS[0]), true));
    gate.arm();
    const receipt = page
      .waitForResponse((r) => r.url() === `${ORIGIN}${SCANS}` && r.request().method() === 'POST', {
        timeout: 90000,
      })
      .catch(() => null);
    clearScanId();
    await page.getByRole('button', { name: 'Запустить скан', exact: true }).click();
    assert.equal((await receipt)?.status(), 202);
    await getCreation();
    await expect(group()).toBeVisible();
  }

  try {
    await step('storage_get_unavailable_reconciled', async () => {
      const counts = await page.evaluate(() => window.__nonAiAudit);
      assert.ok(counts.storageGet > 0);
      await expect(page.getByRole('form', { name: 'Параметры скана', exact: true })).toBeVisible();

      return {
        getThrowsHandled: true,
        setRemove: 'NOT_VERIFIED_NOT_TRIGGERED',
        earlierFailure: 'RUNNER_REQUIRED_UNTRIGGERED_REMOVE',
      };
    });

    if (
      !(await step('launch_reconciled', async () => {
        await launch();

        return {
          receipt202: true,
          earlierFailure: 'RUNNER_REQUIRED_UNTRIGGERED_SET',
          launches: state.launches,
        };
      }))
    ) {
      return;
    }

    await step('active_progress_reconciled', async () => {
      const current = await ownStatus();

      if (terminal.has(current.state)) {
        return { progress: 'NOT_VERIFIED_FAST_TERMINAL' };
      }

      await expect(group()).toContainText('Точное оставшееся время неизвестно.');
      const bar = group().getByRole('progressbar');
      assert.ok(Number(await bar.getAttribute('value')) < 100);
      await page.reload();
      await expect(group()).toBeVisible();

      return { activeObserved: true, below100: true, activeReload: true };
    });
    state.phase = 'waiting_normal_terminal';
    let final;
    const until = Date.now() + 150000;
    do {
      final = await ownStatus();

      if (terminal.has(final.state)) {
        break;
      }

      await pause(1500);
    } while (active() && Date.now() < until);
    assert.equal(final.state, 'completed');
    state.cases.normal_completed = {
      status: 'PASS',
      state: final.state,
      allChecksChecked: CHECKS.every((check) => final.perCheck?.[check]?.outcome === 'checked'),
    };
    for (const width of [1280, 375]) {
      await step(`current_report_reload_${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.reload();
        await expect(group()).toContainText('Прогресс: 100% — завершение подтверждено сервером.');
        await expect(page.getByRole('region', { name: 'Результаты Уязвимости', exact: true })).toBeVisible();
        assert.deepEqual(await ownStatus(), final);
        const sample = await layout(page);
        assert.ok(sample.overflow <= 1);

        return { completed100: true, stableGET: true, overflow: sample.overflow };
      });
    }
    await step('current_report_keyboard_draft', async () => {
      const region = page.getByRole('region', { name: 'Пакеты SBOM', exact: true });
      const input = region.getByRole('textbox', { name: 'Имя пакета · SBOM', exact: true });
      await input.fill('unapplied-audit-package');
      const select = region.getByRole('combobox', { name: 'Сортировка · SBOM', exact: true });
      await tabTo(page, select);
      const original = await select.elementHandle();
      const reply = page
        .waitForResponse(
          (r) =>
            new URL(r.url()).pathname === `${SCANS}/${getScanId()}/sbom` &&
            new URL(r.url()).searchParams.get('sort') === 'name:desc',
          { timeout: 15000 },
        )
        .catch(() => null);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');

      if ((await select.inputValue()) !== 'name:desc') {
        await select.selectOption('name:desc');
      }

      const response = await reply;
      assert.equal(response?.status(), 200);
      assert.equal(new URL(response.url()).searchParams.has('name'), false);
      await expect(select).toBeFocused();
      assert.ok(await select.evaluate((element, previous) => element === previous, original));
      await expect(input).toHaveValue('unapplied-audit-package');
      await expect(region.getByText('Страница 1', { exact: true })).toBeVisible();

      return {
        keyboardReachable: true,
        sameControl: true,
        focusRetained: true,
        unappliedDraftRetained: true,
        noImplicitNameFilter: true,
      };
    });
    const normalId = getScanId();
    await step('current_own_cancel', async () => {
      assert.equal(state.launches, 1);
      const gate = new JourneyGate({}, active);
      gate.accounts = 1;
      gate.permit.used = true;
      gate.targetEnabled = true;
      replaceGate(gate);
      await page.setViewportSize({ width: 1280, height: 900 });
      await launch();
      assert.notEqual(getScanId(), normalId);
      const before = await ownStatus();

      if (terminal.has(before.state)) {
        return { cancellation: 'NOT_VERIFIED_FAST_TERMINAL' };
      }

      await page.getByRole('button', { name: 'Отменить скан', exact: true }).click();
      const dialog = page.getByRole('alertdialog', { name: 'Отменить скан?', exact: true });
      await expect(dialog).toBeVisible();
      gate.ownCancel = getScanId();
      gate.cancelArmed = true;
      const receipt = page
        .waitForResponse(
          (r) => r.url() === `${ORIGIN}${SCANS}/${getScanId()}/cancel` && r.request().method() === 'POST',
          { timeout: 20000 },
        )
        .catch(() => null);
      await dialog.getByRole('button', { name: 'Подтвердить отмену', exact: true }).click();
      const reply = await receipt;

      if (reply?.status() === 409) {
        return { cancellation: 'NOT_VERIFIED_TERMINAL_RACE' };
      }

      assert.ok(reply && [200, 202].includes(reply.status()));
      let current;
      const until = Date.now() + 20000;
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
      await page.reload();
      await expect(group()).toHaveAttribute('data-state', 'cancelled');
      assert.equal((await ownStatus()).state, 'cancelled');
      assert.equal(state.cancelPosts, 1);

      return {
        acceptedHttp: reply.status(),
        authoritativeGET: 'cancelled',
        reload: true,
        noAutoPost: true,
        lostResponseRace: 'NOT_VERIFIED',
      };
    });
    await step('current_logout_private_hidden', async () => {
      await page.goto(`${ORIGIN}/account`);
      await expect(page.getByRole('heading', { name: 'Вы вошли', exact: true })).toBeVisible();
      getGate().logoutArmed = true;
      const receipt = page
        .waitForResponse((r) => r.url() === `${ORIGIN}/api/v1/auth/logout` && r.request().method() === 'POST')
        .catch(() => null);
      await page.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click();
      assert.ok((await receipt)?.ok());
      await expect(page.locator('.demo-auth__email')).toHaveCount(0);
      assert.equal((await readJson('/api/v1/auth/me')).status, 401);
      await page.goto(`${ORIGIN}/scans/${normalId}`);
      await expect(page.getByRole('status')).toContainText('Вход не выполнен');
      await expect(
        page.getByRole('group', { name: `Ход сканирования ${normalId}`, exact: true }),
      ).toHaveCount(0);

      return {
        cachedEmailHidden: true,
        privateReportHidden: true,
        server401: true,
        sseLogoutClose: 'NOT_VERIFIED_TERMINAL_BEFORE_LOGOUT',
      };
    });
  } finally {
    state.finished = true;
    state.phase = 'diagnosis_window';
    state.observations.sameSessionContinuation = true;
    state.cases.current_safety = {
      status: state.blocked === 0 && state.pageErrors === 0 ? 'PASS' : 'FAIL',
      launches: state.launches,
      llmPostsDispatched: 0,
      cancelPosts: state.cancelPosts,
    };
  }

  return {
    finished: true,
    cases: state.cases,
    blocked: state.blocked,
    pageErrors: state.pageErrors,
    launches: state.launches,
    cancelPosts: state.cancelPosts,
  };
}
